import { eq, and, or, isNull, desc, ne, ilike } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { conversations, documents, memories, messages, usageEvents } from '../../db/schema.ts';
import { getProvider } from '../providers/registry.ts';
import { scoreMemoryRelevance } from '../orchestrator/guardrails.ts';

export interface CrossThreadMemoryHit {
  conversationTitle: string;
  role: string;
  content: string;
  createdAt: string;
}

function extractSearchTerms(query: string): string[] {
  const stop = new Set([
    'about', 'after', 'again', 'could', 'doing', 'every', 'from', 'have', 'here',
    'just', 'like', 'make', 'more', 'need', 'please', 'remember', 'said', 'show',
    'some', 'tell', 'that', 'them', 'then', 'there', 'they', 'this', 'time', 'want',
    'what', 'when', 'where', 'which', 'with', 'would', 'your', 'earlier', 'before',
  ]);
  return Array.from(
    new Set(
      query
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 4 && !stop.has(w))
    )
  ).slice(0, 4);
}

/**
 * Large long-term memory retrieval:
 * - Always keeps ALL pinned memories
 * - Scores up to 200 active memories and returns top 24 (or custom limit)
 * - Scores up to 40 Space docs and returns top 8
 * - Searches past conversation threads in PostgreSQL for cross-thread long-term recall
 */
export async function retrieveRelevantContext(params: {
  ownerId: number;
  workspaceId: number;
  workspaceMode: 'personal' | 'business';
  query: string;
  currentConversationId?: number;
  limitMemories?: number;
  limitDocs?: number;
}) {
  const {
    ownerId,
    workspaceId,
    workspaceMode,
    query,
    currentConversationId,
    limitMemories = 24,
    limitDocs = 8,
  } = params;

  const [activeMemories, workspaceDocs] = await Promise.all([
    db
      .select()
      .from(memories)
      .where(
        and(
          eq(memories.ownerId, ownerId),
          eq(memories.isActive, true),
          or(
            eq(memories.scope, 'universal'),
            eq(memories.scope, workspaceMode),
            eq(memories.workspaceId, workspaceId),
            isNull(memories.workspaceId)
          )
        )
      )
      .orderBy(desc(memories.isPinned), desc(memories.updatedAt))
      .limit(200),
    db
      .select()
      .from(documents)
      .where(and(eq(documents.ownerId, ownerId), eq(documents.workspaceId, workspaceId)))
      .orderBy(desc(documents.updatedAt))
      .limit(40),
  ]);

  const pinnedMemories = activeMemories.filter((m) => m.isPinned);
  const unpinnedRanked = activeMemories
    .filter((m) => !m.isPinned)
    .map((m) => ({
      memory: m,
      score: scoreMemoryRelevance(
        query,
        `${m.title} ${m.content} ${m.category}`,
        false,
        m.scope,
        workspaceMode
      ),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(4, limitMemories - pinnedMemories.length))
    .map((x) => x.memory);

  const rankedMemories = [...pinnedMemories, ...unpinnedRanked].slice(0, Math.max(limitMemories, pinnedMemories.length));

  const rankedDocs = workspaceDocs
    .map((d) => ({
      doc: d,
      score: scoreMemoryRelevance(
        query,
        `${d.title} ${d.summary} ${d.content.slice(0, 800)}`,
        false,
        workspaceMode,
        workspaceMode
      ),
    }))
    .filter((x) => x.score > 0 || workspaceDocs.length <= limitDocs)
    .sort((a, b) => b.score - a.score)
    .slice(0, limitDocs)
    .map((x) => x.doc);

  // Cross-conversation long-term chat recall (search older threads in PostgreSQL)
  let pastThreadHits: CrossThreadMemoryHit[] = [];
  const terms = extractSearchTerms(query);
  if (terms.length > 0) {
    try {
      const patternConditions = terms.map((term) => ilike(messages.content, `%${term}%`));
      const rows = await db
        .select({
          conversationId: messages.conversationId,
          conversationTitle: conversations.title,
          role: messages.role,
          content: messages.content,
          createdAt: messages.createdAt,
        })
        .from(messages)
        .innerJoin(conversations, eq(messages.conversationId, conversations.id))
        .where(
          and(
            eq(messages.ownerId, ownerId),
            eq(conversations.workspaceId, workspaceId),
            currentConversationId ? ne(messages.conversationId, currentConversationId) : undefined,
            or(...patternConditions)
          )
        )
        .orderBy(desc(messages.createdAt))
        .limit(6);

      pastThreadHits = rows.map((r) => ({
        conversationTitle: r.conversationTitle,
        role: r.role,
        content: r.content.replace(/\s+/g, ' ').trim().slice(0, 260),
        createdAt: r.createdAt.toISOString().slice(0, 10),
      }));
    } catch (e) {
      console.warn('Cross-thread memory recall skipped:', e instanceof Error ? e.message : e);
    }
  }

  return { memories: rankedMemories, documents: rankedDocs, pastThreadHits };
}

export async function extractMemoriesFromText(params: {
  ownerId: number;
  workspaceId: number;
  workspaceMode: 'personal' | 'business';
  text: string;
  maxItems?: number;
}) {
  const provider = getProvider('gemini');
  if (!provider.isConfigured()) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }

  const maxItems = Math.min(Math.max(params.maxItems ?? 6, 1), 8);

  const result = await provider.generateJson<{
    items: Array<{
      title: string;
      content: string;
      scope: 'universal' | 'personal' | 'business';
      category: 'preference' | 'fact' | 'decision' | 'goal' | 'constraint' | 'workflow';
    }>;
  }>({
    modelId: 'gemini-3.5-flash-lite',
    thinkingLevel: 'minimal',
    systemInstruction: `Extract up to ${maxItems} durable, high-value long-term memories (preferences, personal facts, decisions, goals, constraints, projects, or workflows) from the conversation. Ignore greetings or ephemeral chatter. Only extract facts explicitly stated by the user.`,
    input: `Workspace mode: ${params.workspaceMode}\n\nConversation:\n${params.text.slice(0, 12000)}`,
    schema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              content: { type: 'string' },
              scope: { type: 'string', enum: ['universal', 'personal', 'business'] },
              category: {
                type: 'string',
                enum: ['preference', 'fact', 'decision', 'goal', 'constraint', 'workflow'],
              },
            },
            required: ['title', 'content', 'scope', 'category'],
          },
        },
      },
      required: ['items'],
    },
  });

  await db.insert(usageEvents).values({
    ownerId: params.ownerId,
    workspaceId: params.workspaceId,
    provider: result.provider,
    modelId: result.modelId,
    eventType: 'memory_extract',
    inputTokens: result.inputTokens,
    outputTokens: result.outputTokens,
    totalTokens: result.inputTokens + result.outputTokens,
    latencyMs: result.latencyMs,
    status: 'success',
  });

  // Load recent titles to avoid storing duplicate memories on repeated auto-extractions
  const existingRows = await db
    .select({ title: memories.title })
    .from(memories)
    .where(and(eq(memories.ownerId, params.ownerId), eq(memories.isActive, true)))
    .orderBy(desc(memories.updatedAt))
    .limit(120);
  const existingTitles = new Set(existingRows.map((r) => r.title.trim().toLowerCase()));

  const saved = [];
  for (const item of (result.data.items ?? []).slice(0, maxItems)) {
    const cleanTitle = item.title.trim().slice(0, 120);
    if (!cleanTitle || existingTitles.has(cleanTitle.toLowerCase())) continue;
    existingTitles.add(cleanTitle.toLowerCase());
    const [row] = await db
      .insert(memories)
      .values({
        ownerId: params.ownerId,
        workspaceId: item.scope === 'universal' ? null : params.workspaceId,
        scope: item.scope,
        category: item.category,
        title: cleanTitle,
        content: item.content.slice(0, 1500),
        source: 'conversation',
        confidence: 90,
      })
      .returning();
    saved.push(row);
  }
  return saved;
}

/**
 * Non-blocking background long-term memory capture called after chat turns.
 * Only triggers when the user message looks substantive enough to contain durable info.
 */
export async function autoCaptureMemoryFromTurn(params: {
  ownerId: number;
  workspaceId: number;
  workspaceMode: 'personal' | 'business';
  userPrompt: string;
  assistantReply: string;
}) {
  const signal = /\b(i am|i'm|my name|i prefer|always|never|remember|my goal|i work|i live|my project|deadline|i want to|i use|i like|my email|favorite)\b/i;
  if (params.userPrompt.length < 28 && !signal.test(params.userPrompt)) {
    return;
  }
  if (!signal.test(params.userPrompt)) {
    return;
  }
  try {
    await extractMemoriesFromText({
      ownerId: params.ownerId,
      workspaceId: params.workspaceId,
      workspaceMode: params.workspaceMode,
      text: `User: ${params.userPrompt}\nAssistant: ${params.assistantReply}`,
      maxItems: 2,
    });
  } catch (e) {
    console.warn('Auto long-term memory capture skipped:', e instanceof Error ? e.message : e);
  }
}
