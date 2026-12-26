import { eq, and, gte, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  agents,
  agentRuns,
  approvals,
  conversations,
  messages,
  tasks,
  usageEvents,
  workspaces,
} from '../../db/schema.ts';
import type { OrchestrationMode, ProviderId, ThinkingLevel } from '../../shared/types.ts';
import { getProvider } from '../providers/registry.ts';
import { autoCaptureMemoryFromTurn, retrieveRelevantContext } from '../memory/service.ts';
import {
  checkTokenBudget,
  classifyActionRisk,
  classifyTaskComplexity,
  enforceAgentBound,
  enforceDepthBound,
  type ApprovalActionType,
} from './guardrails.ts';
import {
  listDriveFiles,
  listDriveFilesByMime,
  listGoogleTasks,
  listRecentGmailMessages,
  listUpcomingCalendarEvents,
} from '../integrations/googleWorkspace.ts';
import {
  getOpenMeteoWeather,
  listGitHubRepos,
  searchArxiv,
  searchHuggingFaceModels,
  searchOpenAlex,
  searchWikidata,
  searchWikipedia,
} from '../integrations/publicApis.ts';

export type SseEvent =
  | { type: 'meta'; conversationId: number; mode: OrchestrationMode }
  | { type: 'plan'; strategy: 'single' | 'sequential' | 'parallel'; reasoning: string; agentSlugs: string[] }
  | { type: 'agent_start'; agentId: number; agentName: string; agentSlug: string; roleTitle: string; runId: number; mode: string }
  | { type: 'agent_delta'; agentId: number; runId: number; text: string }
  | { type: 'agent_done'; agentId: number; agentName: string; runId: number; latencyMs: number; totalTokens: number; content: string; modelId: string }
  | { type: 'agent_error'; agentId: number; agentName: string; runId: number; error: string }
  | { type: 'integration_used'; provider: string; label: string }
  | { type: 'action_executed'; actionType: string; summary: string; taskId?: number }
  | { type: 'approval_created'; approval: Record<string, unknown> }
  | { type: 'done'; messagesSaved: number }
  | { type: 'error'; message: string };

function extractWeatherCity(prompt: string): string | null {
  const m = prompt.match(
    /(?:weather|forecast|temperature|rain|humidity|wind)\s+(?:in|for|at|around)\s+([a-zA-Z][a-zA-Z\s-]{1,36}?)(?:[?.!,]|$|\s+(?:today|tomorrow|now|this week|please))/i
  );
  if (m?.[1]) return m[1].trim();
  const m2 = prompt.match(
    /(?:what(?:'s| is)\s+the\s+)?([a-zA-Z][a-zA-Z\s-]{1,28})\s+(?:weather|forecast|temperature)/i
  );
  if (m2?.[1] && !/^(the|my|current|today|tomorrow|local|live|this|next)$/i.test(m2[1].trim())) {
    return m2[1].trim();
  }
  return null;
}

function extractWikiQuery(prompt: string): string | null {
  const clean = prompt.trim();
  const explicit = clean.match(
    /(?:wikipedia|wiki|look up|search(?:\s+for|\s+about)?)\s+([a-zA-Z0-9][a-zA-Z0-9\s\-']{1,60}?)(?:[?.!,]|$|\s+please)/i
  );
  if (explicit?.[1]) return explicit[1].trim();
  const question = clean.match(
    /(?:^|\b)(?:who is|what is|tell me about)\s+(?:the\s+|a\s+|an\s+)?([a-zA-Z0-9][a-zA-Z0-9\s\-']{2,50}?)(?:[?.!,]|$)/i
  );
  if (question?.[1]) {
    const q = question[1].trim();
    if (/^(my|our|your|this|that|it|the weather|time|date|day|news)$/i.test(q)) return null;
    if (/(weather|forecast|email|gmail|calendar|schedule|task|file|drive|doc|sheet|repo|meeting)/i.test(q)) {
      return null;
    }
    return q;
  }
  return null;
}

function extractDirectTaskTitle(prompt: string): string | null {
  const m = prompt.match(
    /^\s*(?:please\s+|hey\s+[a-z]+\s*,?\s*|can you\s+|could you\s+)?(?:add|create|make|new)\s+(?:a\s+)?(?:task|to-?do|reminder)\s*(?:to|:|for)?\s+(.{3,120})/i
  );
  if (m?.[1]) {
    return m[1].replace(/[.!]+$/, '').trim();
  }
  const rem = prompt.match(/^\s*(?:please\s+)?remind\s+me\s+to\s+(.{3,120})/i);
  if (rem?.[1]) {
    return rem[1].replace(/[.!]+$/, '').trim();
  }
  return null;
}

function extractResearchQuery(prompt: string, stripPattern: RegExp): string {
  const cleaned = prompt
    .replace(stripPattern, ' ')
    .replace(/\b(please|find|search|look up|show|give|me|for|about|on|the|a|an|recent|latest|best|top|some|any|related|to)\b/gi, ' ')
    .replace(/[?.!,;:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return (cleaned || prompt.replace(/\s+/g, ' ').trim()).slice(0, 60);
}

interface RoutePlan {
  strategy: 'single' | 'sequential' | 'parallel';
  agentSlugs: string[];
  reasoning: string;
  proposedAction?: {
    needed: boolean;
    actionType: ApprovalActionType;
    title: string;
    description: string;
    recipientOrTarget: string;
    subject?: string;
    body?: string;
    startIso?: string;
    endIso?: string;
  };
}

function formatContextBlock(
  workspaceName: string,
  workspaceMode: string,
  memRows: Array<{ scope: string; category: string; title: string; content: string }>,
  docRows: Array<{ title: string; docType: string; summary: string; content: string }>,
  pastThreadHits: Array<{ conversationTitle: string; role: string; content: string; createdAt: string }> = []
): string {
  const sections: string[] = [`Active Workspace: ${workspaceName} (${workspaceMode} mode)`];
  if (memRows.length > 0) {
    sections.push(
      'Relevant Universal & Workspace Memories:\n' +
        memRows.map((m) => `- [${m.scope}/${m.category}] ${m.title}: ${m.content}`).join('\n')
    );
  }
  if (docRows.length > 0) {
    sections.push(
      'Relevant Workspace Knowledge:\n' +
        docRows
          .map((d) => `- ${d.title} (${d.docType}): ${(d.summary || d.content).slice(0, 400)}`)
          .join('\n')
    );
  }
  if (pastThreadHits.length > 0) {
    sections.push(
      'Recalled Excerpts from Earlier Conversations:\n' +
        pastThreadHits
          .map((h) => `- [${h.createdAt} · "${h.conversationTitle}" · ${h.role}] ${h.content}`)
          .join('\n')
    );
  }
  return sections.join('\n\n');
}

export async function getTodayTokenUsage(ownerId: number): Promise<{ totalTokens: number; calls: number }> {
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);

  const [row] = await db
    .select({
      totalTokens: sql<number>`COALESCE(SUM(${usageEvents.totalTokens}), 0)::int`,
      calls: sql<number>`COUNT(*)::int`,
    })
    .from(usageEvents)
    .where(and(eq(usageEvents.ownerId, ownerId), gte(usageEvents.createdAt, startOfDay)));

  return {
    totalTokens: Number(row?.totalTokens ?? 0),
    calls: Number(row?.calls ?? 0),
  };
}

export async function runOrchestration(params: {
  ownerId: number;
  dailyTokenLimit: number;
  workspaceId: number;
  conversationId: number;
  prompt: string;
  mode: OrchestrationMode;
  selectedAgentId?: number | null;
  selectedAgentIds?: number[];
  workspaceToken?: string | null;
  voiceMode?: boolean;
  meetupContext?: {
    topic?: string;
    otherAgents?: string[];
    previousSpeaker?: string;
    previousPoint?: string;
    saveUserMessage?: boolean;
  };
  depth?: number;
  emit: (event: SseEvent) => void;
}): Promise<void> {
  const {
    ownerId,
    dailyTokenLimit,
    workspaceId,
    conversationId,
    prompt,
    mode,
    selectedAgentId,
    selectedAgentIds,
    workspaceToken,
    voiceMode = false,
    meetupContext,
    depth = 0,
    emit,
  } = params;

  enforceDepthBound(depth);

  // Batch independent DB lookups in parallel to cut round-trip latency significantly
  const [usageToday, workspaceRows, availableAgents, priorMessages] = await Promise.all([
    getTodayTokenUsage(ownerId),
    db
      .select()
      .from(workspaces)
      .where(and(eq(workspaces.id, workspaceId), eq(workspaces.ownerId, ownerId))),
    db
      .select()
      .from(agents)
      .where(and(eq(agents.ownerId, ownerId), eq(agents.isEnabled, true))),
    db
      .select()
      .from(messages)
      .where(and(eq(messages.conversationId, conversationId), eq(messages.ownerId, ownerId)))
      .orderBy(sql`${messages.createdAt} DESC`)
      .limit(voiceMode ? 12 : 40),
  ]);

  // Check daily token budget before executing any model calls
  const budget = checkTokenBudget(usageToday.totalTokens, dailyTokenLimit);
  if (!budget.allowed) {
    await db.insert(usageEvents).values({
      ownerId,
      workspaceId,
      provider: 'gemini',
      modelId: 'gemini-helium',
      eventType: 'orchestration',
      status: 'blocked_limit',
    });
    emit({
      type: 'error',
      message: `Daily token limit reached (${usageToday.totalTokens.toLocaleString()} / ${dailyTokenLimit.toLocaleString()}). Raise your limit in Settings to continue.`,
    });
    return;
  }

  const workspace = workspaceRows[0];
  if (!workspace) {
    emit({ type: 'error', message: 'Workspace not found.' });
    return;
  }

  if (availableAgents.length === 0) {
    emit({ type: 'error', message: 'No enabled agents found in this account.' });
    return;
  }

  const coreAgent =
    availableAgents.find((a) => a.slug === 'creo-core') ?? availableAgents[0];

  const history = priorMessages
    .reverse()
    .map((m) => ({
      role: (m.role === 'user' ? 'user' : 'assistant') as 'user' | 'assistant',
      content: m.content,
    }));

  // Emit conversation metadata immediately so the client has conversationId ASAP
  emit({ type: 'meta', conversationId, mode });

  // Persist user message, update conversation timestamp, and retrieve context in parallel
  const convUpdate =
    priorMessages.length === 0
      ? {
          title: prompt.replace(/\s+/g, ' ').trim().slice(0, 60) || 'New Session',
          lastMessageAt: new Date(),
          updatedAt: new Date(),
        }
      : { lastMessageAt: new Date(), updatedAt: new Date() };

  const shouldSaveUserMsg = meetupContext?.saveUserMessage !== false;

  const [, , context] = await Promise.all([
    shouldSaveUserMsg
      ? db.insert(messages).values({
          ownerId,
          conversationId,
          role: 'user',
          content: prompt,
        })
      : Promise.resolve(),
    db
      .update(conversations)
      .set(convUpdate)
      .where(and(eq(conversations.id, conversationId), eq(conversations.ownerId, ownerId))),
    retrieveRelevantContext({
      ownerId,
      workspaceId,
      workspaceMode: workspace.mode === 'personal' ? 'personal' : 'business',
      query: prompt,
      currentConversationId: conversationId,
    }),
  ]);
  let contextBlock = formatContextBlock(
    workspace.name,
    workspace.mode,
    context.memories,
    context.documents,
    context.pastThreadHits
  );

  // Direct safe local task creation when the user clearly asks to add a task/reminder
  const directTaskTitle = shouldSaveUserMsg ? extractDirectTaskTitle(prompt) : null;
  if (directTaskTitle) {
    try {
      const [createdTask] = await db
        .insert(tasks)
        .values({
          ownerId,
          workspaceId,
          assignedAgentId: selectedAgentId ?? coreAgent.id,
          title: directTaskTitle,
          description: `Created directly from ${meetupContext ? 'AI Meetup' : voiceMode ? 'Voice Call' : 'Messenger'}.`,
          status: 'todo',
          priority: 'medium',
          tags: [meetupContext ? 'meetup' : voiceMode ? 'voice' : 'chat'],
        })
        .returning();
      emit({
        type: 'action_executed',
        actionType: 'task_created',
        summary: `Added task: "${createdTask.title}"`,
        taskId: createdTask.id,
      });
      contextBlock += `\n\nDIRECT ACTION COMPLETED: You already created a task titled "${createdTask.title}" in the user's Tasks list. Confirm this naturally right away.`;
    } catch (e) {
      console.warn('Direct task creation skipped:', e instanceof Error ? e.message : e);
    }
  }

  // Run all matching live direct integrations concurrently (free APIs + connected Google Workspace + optional GitHub)
  const lowerPrompt = prompt.toLowerCase();
  const integrationTasks: Array<Promise<{ provider: string; label: string; text: string } | null>> = [];

  // Free live Open-Meteo Weather (no key required)
  const weatherCity = extractWeatherCity(prompt);
  if (weatherCity) {
    integrationTasks.push(
      getOpenMeteoWeather(weatherCity)
        .then((w) => ({
          provider: 'open_meteo',
          label: `Weather · ${w.city}`,
          text: `Live Open-Meteo Weather (${w.city}, ${w.country}): ${w.temperatureC}°C, wind ${w.windSpeedKmh} km/h. Next days: ${w.daily
            .slice(0, 3)
            .map((d) => `${d.date}: ${d.minC}–${d.maxC}°C (${d.precipitationMm}mm rain)`)
            .join('; ')}`,
        }))
        .catch(() => null)
    );
  }

  // Free live Wikipedia lookup (no key required)
  const wikiQuery = extractWikiQuery(prompt);
  if (wikiQuery) {
    integrationTasks.push(
      searchWikipedia(wikiQuery, 3)
        .then((rows) => {
          if (rows.length === 0) return null;
          return {
            provider: 'wikipedia',
            label: `Wikipedia · ${wikiQuery}`,
            text:
              'Live Wikipedia results:\n' +
              rows.map((r) => `- ${r.title}: ${r.snippet.slice(0, 220)} (${r.url})`).join('\n'),
          };
        })
        .catch(() => null)
    );
  }

  // Optional GitHub repositories (server env GITHUB_TOKEN)
  const githubToken = process.env['GITHUB_TOKEN']?.trim();
  if (githubToken && /\b(github|repo|repos|repository|repositories|codebase)\b/.test(lowerPrompt)) {
    integrationTasks.push(
      listGitHubRepos(githubToken, 6)
        .then((repos) => {
          if (repos.length === 0) return null;
          return {
            provider: 'github',
            label: 'GitHub Repos',
            text:
              'Live GitHub repositories:\n' +
              repos
                .map((r) => `- ${r.fullName} (${r.language || 'n/a'}): ${r.description || 'No description'}`)
                .join('\n'),
          };
        })
        .catch(() => null)
    );
  }

  // Free live arXiv preprints (no key required)
  if (/\b(arxiv|preprint|paper|papers|research paper)\b/i.test(prompt)) {
    const q = extractResearchQuery(prompt, /\b(arxiv|preprint|preprints|research\s+papers?|papers?)\b/gi);
    integrationTasks.push(
      searchArxiv(q, 3)
        .then((papers) => {
          if (papers.length === 0) return null;
          return {
            provider: 'arxiv',
            label: `arXiv · ${q}`,
            text:
              'Live arXiv papers:\n' +
              papers
                .map((p) => `- ${p.title} (${p.published}, ${p.authors.join(', ') || 'n/a'}): ${p.summary.slice(0, 180)} (${p.url})`)
                .join('\n'),
          };
        })
        .catch(() => null)
    );
  }

  // Free live OpenAlex scholarly works (no key required)
  if (/\b(openalex|citation|citations|journal|scholarly|study|studies)\b/i.test(prompt)) {
    const q = extractResearchQuery(prompt, /\b(openalex|citations?|journal|scholarly|stud(?:y|ies))\b/gi);
    integrationTasks.push(
      searchOpenAlex(q, 3)
        .then((works) => {
          if (works.length === 0) return null;
          return {
            provider: 'openalex',
            label: `OpenAlex · ${q}`,
            text:
              'Live OpenAlex scholarly works:\n' +
              works
                .map(
                  (w) =>
                    `- ${w.title} (${w.publicationYear ?? 'n/a'}, cited by ${w.citedByCount}): ${w.authors.join(', ') || 'n/a'} (${w.url})`
                )
                .join('\n'),
          };
        })
        .catch(() => null)
    );
  }

  // Free live Wikidata entity lookup (no key required)
  if (/\b(wikidata|entity|q-?id|knowledge graph)\b/i.test(prompt)) {
    const q = extractResearchQuery(prompt, /\b(wikidata|entit(?:y|ies)|q-?id|knowledge\s+graph)\b/gi);
    integrationTasks.push(
      searchWikidata(q, 4)
        .then((entities) => {
          if (entities.length === 0) return null;
          return {
            provider: 'wikidata',
            label: `Wikidata · ${q}`,
            text:
              'Live Wikidata entities:\n' +
              entities.map((e) => `- ${e.id} ${e.label}: ${e.description} (${e.url})`).join('\n'),
          };
        })
        .catch(() => null)
    );
  }

  // Free live Hugging Face Hub model search (optional server env HF_TOKEN)
  if (/\b(hugging\s*face|hf|open[\s-]?source model|llm model|quantiz|checkpoint|whisper|llama|qwen|mistral)\b/i.test(prompt)) {
    const q = extractResearchQuery(
      prompt,
      /\b(hugging\s*face|hf|open[\s-]?source\s+models?|llm\s+models?|models?|checkpoints?)\b/gi
    );
    integrationTasks.push(
      searchHuggingFaceModels(q, 4, process.env['HF_TOKEN'])
        .then((models) => {
          if (models.length === 0) return null;
          return {
            provider: 'huggingface',
            label: `Hugging Face · ${q}`,
            text:
              'Live Hugging Face Hub models:\n' +
              models
                .map(
                  (m) =>
                    `- ${m.id} (${m.pipelineTag || 'general'}, ${m.downloads.toLocaleString()} downloads, ${m.likes} likes) ${m.url}`
                )
                .join('\n'),
          };
        })
        .catch(() => null)
    );
  }

  // Connected Google Workspace integrations (passed via session X-Workspace-Token header)
  if (workspaceToken) {
    if (/\b(email|gmail|inbox|mail|reply|draft)\b/.test(lowerPrompt)) {
      integrationTasks.push(
        listRecentGmailMessages(workspaceToken, 5)
          .then((recent) => {
            if (recent.length === 0) return null;
            return {
              provider: 'gmail',
              label: 'Gmail Inbox',
              text:
                'Live Gmail Inbox (recent 5):\n' +
                recent
                  .map((m) => `- From: ${m.from} | Subject: ${m.subject} | Snippet: ${m.snippet}`)
                  .join('\n'),
            };
          })
          .catch(() => null)
      );
    }
    if (/\b(calendar|schedule|meeting|event|appointment|agenda|tomorrow|today)\b/.test(lowerPrompt)) {
      integrationTasks.push(
        listUpcomingCalendarEvents(workspaceToken, 5)
          .then((upcoming) => {
            if (upcoming.length === 0) return null;
            return {
              provider: 'google_calendar',
              label: 'Google Calendar',
              text:
                'Live Google Calendar (next 5):\n' +
                upcoming.map((ev) => `- ${ev.summary} | ${ev.start} to ${ev.end}`).join('\n'),
            };
          })
          .catch(() => null)
      );
    }
    if (/\b(drive|file|files|folder)\b/.test(lowerPrompt)) {
      integrationTasks.push(
        listDriveFiles(workspaceToken, 5)
          .then((driveFiles) => {
            if (driveFiles.length === 0) return null;
            return {
              provider: 'google_drive',
              label: 'Google Drive',
              text:
                'Live Google Drive (recent 5):\n' +
                driveFiles.map((f) => `- ${f.name} (${f.mimeType})`).join('\n'),
            };
          })
          .catch(() => null)
      );
    }
    if (/\b(google doc|google docs|\bdocs?\b|document|documents)\b/.test(lowerPrompt)) {
      integrationTasks.push(
        listDriveFilesByMime(workspaceToken, 'application/vnd.google-apps.document', 5)
          .then((docs) => {
            if (docs.length === 0) return null;
            return {
              provider: 'google_docs',
              label: 'Google Docs',
              text: 'Live Google Docs (recent 5):\n' + docs.map((d) => `- ${d.name}`).join('\n'),
            };
          })
          .catch(() => null)
      );
    }
    if (/\b(google sheet|google sheets|\bsheets?\b|spreadsheet|spreadsheets)\b/.test(lowerPrompt)) {
      integrationTasks.push(
        listDriveFilesByMime(workspaceToken, 'application/vnd.google-apps.spreadsheet', 5)
          .then((sheets) => {
            if (sheets.length === 0) return null;
            return {
              provider: 'google_sheets',
              label: 'Google Sheets',
              text: 'Live Google Sheets (recent 5):\n' + sheets.map((s) => `- ${s.name}`).join('\n'),
            };
          })
          .catch(() => null)
      );
    }
    if (/\b(google task|google tasks|task list|to-?do)\b/.test(lowerPrompt)) {
      integrationTasks.push(
        listGoogleTasks(workspaceToken, 8)
          .then((gTasks) => {
            if (gTasks.length === 0) return null;
            return {
              provider: 'google_tasks',
              label: 'Google Tasks',
              text:
                'Live Google Tasks (open):\n' +
                gTasks
                  .map((t) => `- ${t.title}${t.due ? ` | Due: ${t.due}` : ''}`)
                  .join('\n'),
            };
          })
          .catch(() => null)
      );
    }
  }

  let hasLiveIntegrationData = false;
  if (integrationTasks.length > 0) {
    const settled = await Promise.allSettled(integrationTasks);
    for (const item of settled) {
      if (item.status === 'fulfilled' && item.value) {
        hasLiveIntegrationData = true;
        contextBlock += `\n\n${item.value.text}`;
        emit({
          type: 'integration_used',
          provider: item.value.provider,
          label: item.value.label,
        });
      }
    }
  }

  let strategy: 'single' | 'sequential' | 'parallel' = 'single';
  let chosenAgents = [coreAgent];
  let planReasoning = 'Direct specialist response.';

  if (voiceMode || mode === 'single') {
    const target = availableAgents.find((a) => a.id === selectedAgentId) ?? coreAgent;
    chosenAgents = [target];
    strategy = 'single';
    planReasoning = voiceMode
      ? `Live voice call direct route to ${target.name}.`
      : `Directly routed to ${target.name} (${target.roleTitle}).`;
  } else if (mode === 'sequential' || mode === 'parallel') {
    const explicit =
      selectedAgentIds && selectedAgentIds.length > 0
        ? availableAgents.filter((a) => selectedAgentIds.includes(a.id)).slice(0, 3)
        : availableAgents.filter((a) => a.slug !== 'creo-core').slice(0, 2);
    chosenAgents = explicit.length > 0 ? explicit : [coreAgent];
    strategy = chosenAgents.length > 1 ? mode : 'single';
    planReasoning =
      strategy === 'parallel'
        ? `Bounded parallel execution across ${chosenAgents.map((a) => a.name).join(', ')}, followed by CREO Core synthesis.`
        : `Sequential handoff across ${chosenAgents.map((a) => a.name).join(' → ')}.`;
  } else {
    // Auto mode: CREO Core classifies intent, picks up to 3 bounded agents, and flags external approval actions
    const routerProvider = getProvider('gemini');
    try {
      const roster = availableAgents
        .map((a) => `- ${a.slug}: ${a.name} (${a.roleTitle}) — ${a.specialty}`)
        .join('\n');

      const routeRes = await routerProvider.generateJson<RoutePlan>({
        modelId: 'gemini-3.5-flash-lite',
        thinkingLevel: 'minimal',
        systemInstruction:
          'You are the CREO Core router. Pick the best execution strategy and 1 to 3 agent slugs from the roster. Use "single" for focused questions, "sequential" when step 2 builds on step 1, and "parallel" when independent specialists should evaluate from different angles. Set proposedAction.needed=true whenever the user asks to send an email, create/schedule/update a calendar event, or delete a task. Fill recipientOrTarget (email address if mentioned), subject, body, startIso (ISO 8601), and endIso (ISO 8601) when applicable.',
        input: `Current UTC time: ${new Date().toISOString()}\nRoster:\n${roster}\n\nWorkspace: ${workspace.mode}\nUser prompt: ${prompt}`,
        schema: {
          type: 'object',
          properties: {
            strategy: { type: 'string', enum: ['single', 'sequential', 'parallel'] },
            agentSlugs: { type: 'array', items: { type: 'string' } },
            reasoning: { type: 'string' },
            proposedAction: {
              type: 'object',
              properties: {
                needed: { type: 'boolean' },
                actionType: {
                  type: 'string',
                  enum: [
                    'send_email',
                    'create_calendar_event',
                    'update_calendar_event',
                    'delete_task',
                    'external_action',
                  ],
                },
                title: { type: 'string' },
                description: { type: 'string' },
                recipientOrTarget: { type: 'string' },
                subject: { type: 'string' },
                body: { type: 'string' },
                startIso: { type: 'string' },
                endIso: { type: 'string' },
              },
              required: ['needed'],
            },
          },
          required: ['strategy', 'agentSlugs', 'reasoning'],
        },
      });

      await db.insert(usageEvents).values({
        ownerId,
        workspaceId,
        agentId: coreAgent.id,
        provider: routeRes.provider,
        modelId: routeRes.modelId,
        eventType: 'orchestration',
        inputTokens: routeRes.inputTokens,
        outputTokens: routeRes.outputTokens,
        totalTokens: routeRes.inputTokens + routeRes.outputTokens,
        latencyMs: routeRes.latencyMs,
        status: 'success',
      });

      const boundedSlugs = enforceAgentBound(routeRes.data.agentSlugs ?? []);
      const resolved = boundedSlugs
        .map((s) => availableAgents.find((a) => a.slug === s))
        .filter((a): a is (typeof availableAgents)[number] => Boolean(a));

      if (resolved.length > 0) {
        chosenAgents = resolved;
        strategy = resolved.length === 1 ? 'single' : routeRes.data.strategy;
        planReasoning = routeRes.data.reasoning || 'Intent routed by CREO Core.';
      }

      // Create human-in-the-loop approval record for consequential external actions
      if (routeRes.data.proposedAction?.needed && routeRes.data.proposedAction.actionType) {
        const actionType = routeRes.data.proposedAction.actionType;
        const [approvalRow] = await db
          .insert(approvals)
          .values({
            ownerId,
            workspaceId,
            agentId: chosenAgents[0]?.id ?? coreAgent.id,
            actionType,
            title: routeRes.data.proposedAction.title || `Approval requested: ${actionType}`,
            description:
              routeRes.data.proposedAction.description ||
              `Proposed consequential action triggered from Messenger: "${prompt.slice(0, 140)}"`,
            payload: {
              target: routeRes.data.proposedAction.recipientOrTarget || '',
              subject: routeRes.data.proposedAction.subject || '',
              body: routeRes.data.proposedAction.body || '',
              startIso: routeRes.data.proposedAction.startIso || '',
              endIso: routeRes.data.proposedAction.endIso || '',
              sourcePrompt: prompt,
              conversationId,
            },
            riskLevel: classifyActionRisk(actionType),
            status: 'pending',
          })
          .returning();

        emit({ type: 'approval_created', approval: approvalRow });
      }
    } catch (routerErr) {
      console.error('CREO Core auto-routing fallback to single core agent:', routerErr);
      chosenAgents = [coreAgent];
      strategy = 'single';
      planReasoning = 'Routed directly to CREO Core.';
    }
  }

  emit({
    type: 'plan',
    strategy,
    reasoning: planReasoning,
    agentSlugs: chosenAgents.map((a) => a.slug),
  });

  let savedCount = 0;

  async function executeSingleAgent(
    agent: (typeof availableAgents)[number],
    inputPrompt: string,
    execMode: 'single' | 'sequential' | 'parallel',
    stepDepth: number,
    streamToClient: boolean
  ): Promise<{ agent: (typeof availableAgents)[number]; text: string; runId: number; modelId: string }> {
    const startedAt = new Date();
    const [runRow] = await db
      .insert(agentRuns)
      .values({
        ownerId,
        workspaceId,
        conversationId,
        agentId: agent.id,
        executionMode: execMode,
        depth: stepDepth,
        status: 'running',
        inputSummary: inputPrompt.slice(0, 300),
        modelId: agent.modelId,
        startedAt,
      })
      .returning();

    emit({
      type: 'agent_start',
      agentId: agent.id,
      agentName: agent.name,
      agentSlug: agent.slug,
      roleTitle: agent.roleTitle,
      runId: runRow.id,
      mode: execMode,
    });

    const provider = getProvider((agent.provider as ProviderId) || 'gemini');
    // Adaptive speed/power routing:
    // - Simple talk -> ultra-fast gemini-3.5-flash-lite (minimal thinking)
    // - Serious tasks / real work / multi-agent / live data -> most powerful gemini-helium (high thinking)
    const taskComplexity = classifyTaskComplexity(prompt, {
      hasLiveContext: hasLiveIntegrationData,
      isMultiAgent: execMode !== 'single' || strategy !== 'single',
    });
    const isGemini = !agent.provider || agent.provider === 'gemini';
    let effectiveModelId = agent.modelId;
    let effectiveThinkingLevel: ThinkingLevel = (agent.thinkingLevel as ThinkingLevel) || 'medium';

    if (isGemini) {
      if (taskComplexity === 'deep') {
        effectiveModelId = 'gemini-helium';
        effectiveThinkingLevel = 'high';
      } else if (taskComplexity === 'quick' || voiceMode) {
        effectiveModelId = 'gemini-3.5-flash-lite';
        effectiveThinkingLevel = 'minimal';
      }
    }

    const meetupSuffix = meetupContext
      ? `\n\nLIVE GROUP VOICE MEETUP: You are in a live voice roundtable with the user${
          meetupContext.otherAgents?.length
            ? ` and these AI teammates: ${meetupContext.otherAgents.slice(0, 12).join(', ')}${
                meetupContext.otherAgents.length > 12
                  ? ` (+${meetupContext.otherAgents.length - 12} more)`
                  : ''
              }`
            : ''
        }.${meetupContext.topic ? ` Topic: "${meetupContext.topic}".` : ''}${
          meetupContext.previousSpeaker && meetupContext.previousPoint
            ? ` ${meetupContext.previousSpeaker} just said: "${meetupContext.previousPoint.slice(
                0,
                320
              )}". React briefly and add your unique specialist angle without repeating them.`
            : ''
        }${
          taskComplexity === 'deep'
            ? ' This is a real work task—give a sharp, thorough, high-value answer (3 to 5 crisp sentences or concrete action steps, plain text without heavy markdown).'
            : ' Speak in 1 to 2 short, crisp, human sentences (under 30 words). No markdown or bullet lists.'
        }`
      : '';
    const voiceStyleSuffix =
      voiceMode && !meetupContext
        ? taskComplexity === 'deep'
          ? '\n\nLIVE VOICE CALL (DEEP WORK MODE): Give a sharp, accurate, high-value spoken answer with concrete specifics and next steps (up to 4 to 6 crisp natural sentences). Avoid markdown symbols or robotic filler.'
          : '\n\nLIVE VOICE CALL STYLE: Respond like a warm, sharp real person on a phone call. Use 1 to 2 short, natural spoken sentences (under 30 words). Use contractions (I\'m, you\'re, that\'s). Never use markdown, bullet lists, headings, emojis, or robotic filler like "Certainly!" or "As an AI". Jump straight into the answer.'
        : '';
    const systemInstruction = `${agent.systemInstruction}\n\n${contextBlock}\n\nSafety guardrail: You must never claim to have sent emails, deleted tasks, or modified external calendars directly. Always present drafts or plans for human approval.${voiceStyleSuffix}${meetupSuffix}`;

    try {
      const response = streamToClient
        ? await provider.streamText(
            {
              modelId: effectiveModelId,
              systemInstruction,
              input: inputPrompt,
              history,
              thinkingLevel: effectiveThinkingLevel,
            },
            (chunk) => {
              emit({ type: 'agent_delta', agentId: agent.id, runId: runRow.id, text: chunk });
            }
          )
        : await provider.generateText({
            modelId: effectiveModelId,
            systemInstruction,
            input: inputPrompt,
            history,
            thinkingLevel: effectiveThinkingLevel,
          });

      const totalTokens = response.inputTokens + response.outputTokens;
      await Promise.all([
        db
          .update(agentRuns)
          .set({
            status: 'completed',
            outputSummary: response.text.slice(0, 500),
            modelId: response.modelId,
            latencyMs: response.latencyMs,
            tokenEstimate: totalTokens,
            completedAt: new Date(),
          })
          .where(eq(agentRuns.id, runRow.id)),
        db.insert(usageEvents).values({
          ownerId,
          workspaceId,
          agentId: agent.id,
          agentRunId: runRow.id,
          provider: response.provider,
          modelId: response.modelId,
          eventType: execMode === 'single' ? 'chat' : 'orchestration',
          inputTokens: response.inputTokens,
          outputTokens: response.outputTokens,
          totalTokens,
          latencyMs: response.latencyMs,
          status: 'success',
        }),
        db.insert(messages).values({
          ownerId,
          conversationId,
          agentId: agent.id,
          role: 'assistant',
          content: response.text,
          modelUsed: response.modelId,
          interactionId: response.interactionId ?? null,
          metadata: {
            runId: runRow.id,
            executionMode: execMode,
            agentName: agent.name,
            roleTitle: agent.roleTitle,
            ...(voiceMode ? { voiceCall: true } : {}),
          },
        }),
      ]);
      savedCount += 1;

      emit({
        type: 'agent_done',
        agentId: agent.id,
        agentName: agent.name,
        runId: runRow.id,
        latencyMs: response.latencyMs,
        totalTokens,
        content: response.text,
        modelId: response.modelId,
      });

      if (shouldSaveUserMsg) {
        void autoCaptureMemoryFromTurn({
          ownerId,
          workspaceId,
          workspaceMode: workspace.mode === 'personal' ? 'personal' : 'business',
          userPrompt: prompt,
          assistantReply: response.text,
        });
      }

      return { agent, text: response.text, runId: runRow.id, modelId: response.modelId };
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Agent execution failed';
      await db
        .update(agentRuns)
        .set({
          status: 'failed',
          errorMessage: errorMsg,
          completedAt: new Date(),
        })
        .where(eq(agentRuns.id, runRow.id));

      await db.insert(usageEvents).values({
        ownerId,
        workspaceId,
        agentId: agent.id,
        agentRunId: runRow.id,
        provider: (agent.provider as ProviderId) || 'gemini',
        modelId: agent.modelId,
        eventType: 'orchestration',
        status: 'error',
      });

      emit({ type: 'agent_error', agentId: agent.id, agentName: agent.name, runId: runRow.id, error: errorMsg });
      throw err;
    }
  }

  try {
    if (strategy === 'single') {
      await executeSingleAgent(chosenAgents[0], prompt, 'single', depth, true);
    } else if (strategy === 'sequential') {
      let priorSummary = '';
      for (let i = 0; i < chosenAgents.length; i++) {
        const agent = chosenAgents[i];
        const stepPrompt =
          i === 0
            ? prompt
            : `Original user request:\n${prompt}\n\nPrior agent output (${chosenAgents[i - 1].name}):\n${priorSummary}\n\nBuild upon this output from your perspective as ${agent.roleTitle}. Do not repeat verbatim—add concrete value.`;
        const result = await executeSingleAgent(agent, stepPrompt, 'sequential', depth + 1, true);
        priorSummary = result.text;
      }
    } else {
      // Bounded parallel execution across up to 3 specialists + CREO Core synthesis
      const settled = await Promise.allSettled(
        chosenAgents.map((agent) => executeSingleAgent(agent, prompt, 'parallel', depth + 1, false))
      );

      const successes = settled
        .filter((r): r is PromiseFulfilledResult<{ agent: (typeof availableAgents)[number]; text: string; runId: number; modelId: string }> => r.status === 'fulfilled')
        .map((r) => r.value);

      if (successes.length === 0) {
        emit({ type: 'error', message: 'All specialist agents failed to respond.' });
        return;
      }

      if (successes.length > 1) {
        const synthesisPrompt = `User request:\n${prompt}\n\nSpecialist inputs received in parallel:\n\n${successes
          .map((s) => `### ${s.agent.name} (${s.agent.roleTitle})\n${s.text}`)
          .join('\n\n')}\n\nSynthesize these viewpoints into one concise, unified executive recommendation with clear next actions.`;
        await executeSingleAgent(coreAgent, synthesisPrompt, 'sequential', depth + 1, true);
      }
    }

    emit({ type: 'done', messagesSaved: savedCount });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Orchestration failed';
    emit({ type: 'error', message });
  }
}
