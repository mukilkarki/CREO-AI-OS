import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { getModelCatalog, getProvider } from './src/server/providers/registry.ts';
import { runStatelessOrchestration } from './src/server/orchestrator/stateless.ts';
import {
  generateLeelaReply,
  synthesizeLeelaSpeechStateless,
  synthesizeVoiceSpeechStateless,
} from './src/server/leela/stateless.ts';
import {
  createCalendarEvent,
  createGoogleDoc,
  createGoogleForm,
  createGooglePresentation,
  createGoogleSheet,
  createGoogleTask,
  createMeetSpace,
  listDriveFiles,
  listDriveFilesByMime,
  listGoogleFormResponses,
  listGoogleTasks,
  listMeetConferences,
  listRecentGmailMessages,
  listUpcomingCalendarEvents,
  readGoogleDoc,
  readGoogleForm,
  readGooglePresentation,
  readGoogleSheet,
  sendGmailMessage,
} from './src/server/integrations/googleWorkspace.ts';
import { INTEGRATION_CATALOG, resolveIntegrationStatus } from './src/server/integrations/catalog.ts';
import {
  deleteReportFileStateless,
  runGmailManagerSyncStateless,
  syncRowsStateless,
} from './src/server/integrations/gmailManagerStateless.ts';
import { normalizeGmailManagerConfig } from './src/shared/gmailManager.ts';
import {
  getFrankfurterRates,
  getOpenMeteoWeather,
  listGitHubRepos,
  lookupDictionaryWord,
  searchArxiv,
  searchDevToArticles,
  searchHackerNews,
  searchHuggingFaceModels,
  searchNpmPackages,
  searchOpenAlex,
  searchOpenLibrary,
  searchPublicGitHubRepos,
  searchStackOverflow,
  searchWikidata,
  searchWikipedia,
} from './src/server/integrations/publicApis.ts';
import type { AgentDTO, WorkspaceDTO } from './src/shared/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '4mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'creo-ai-os' });
});

// Model catalog & server env integration status (no secrets leaked)
app.get('/api/models', requireAuth, (req: AuthRequest, res) => {
  const hasWorkspaceToken = Boolean(req.header('X-Workspace-Token')?.trim());
  const integrationStatuses: Record<string, { status: string; configuredInEnv: boolean }> = {};
  for (const item of INTEGRATION_CATALOG) {
    integrationStatuses[item.provider] = resolveIntegrationStatus(item.provider, hasWorkspaceToken);
  }
  res.json({
    models: getModelCatalog(),
    integrationStatuses,
  });
});

// Streaming SSE orchestration endpoint (stateless; client persists via Firestore SDK)
const chatStreamSchema = z.object({
  workspaceId: z.number().int().positive(),
  conversationId: z.number().int().positive(),
  prompt: z.string().trim().min(1).max(8000),
  mode: z.enum(['single', 'sequential', 'parallel', 'auto']).default('auto'),
  selectedAgentId: z.number().int().positive().nullable().optional(),
  selectedAgentIds: z.array(z.number().int().positive()).max(3).optional(),
  voiceMode: z.boolean().optional(),
  preferredLanguage: z.enum(['auto', 'tamil', 'english']).optional(),
  dailyTokenLimit: z.number().int().min(1000).max(5000000).default(150000),
  usageTodayTokens: z.number().int().min(0).default(0),
  workspace: z.object({
    id: z.number().int().positive(),
    name: z.string(),
    slug: z.string(),
    mode: z.enum(['personal', 'business']),
    description: z.string(),
    defaultModel: z.string(),
    settings: z.record(z.string(), z.unknown()).default({}),
    createdAt: z.string(),
    updatedAt: z.string(),
  }),
  agents: z.array(z.record(z.string(), z.unknown())).min(1).max(100),
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(40000) }))
    .max(60)
    .default([]),
  memories: z
    .array(
      z.object({
        scope: z.string(),
        category: z.string(),
        title: z.string(),
        content: z.string(),
      })
    )
    .max(40)
    .default([]),
  documents: z
    .array(
      z.object({
        title: z.string(),
        docType: z.string(),
        summary: z.string(),
        content: z.string(),
      })
    )
    .max(12)
    .default([]),
  meetupContext: z
    .object({
      topic: z.string().max(240).optional(),
      otherAgents: z.array(z.string().max(120)).max(60).optional(),
      previousSpeaker: z.string().max(120).optional(),
      previousPoint: z.string().max(2000).optional(),
      saveUserMessage: z.boolean().optional(),
    })
    .optional(),
});

app.post('/api/chat/stream', requireAuth, async (req: AuthRequest, res) => {
  const parsed = chatStreamSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid chat request.' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  let closed = false;
  res.on('close', () => {
    if (!res.writableEnded) closed = true;
  });

  const emit = (event: unknown) => {
    if (closed || res.writableEnded) return;
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  };

  try {
    await runStatelessOrchestration({
      workspace: parsed.data.workspace as WorkspaceDTO,
      agents: parsed.data.agents as unknown as AgentDTO[],
      history: parsed.data.history,
      memories: parsed.data.memories,
      documents: parsed.data.documents,
      conversationId: parsed.data.conversationId,
      dailyTokenLimit: parsed.data.dailyTokenLimit,
      usageTodayTokens: parsed.data.usageTodayTokens,
      prompt: parsed.data.prompt,
      mode: parsed.data.mode,
      selectedAgentId: parsed.data.selectedAgentId,
      selectedAgentIds: parsed.data.selectedAgentIds,
      workspaceToken: req.header('X-Workspace-Token')?.trim() || null,
      voiceMode: parsed.data.voiceMode,
      preferredLanguage: parsed.data.preferredLanguage,
      meetupContext: parsed.data.meetupContext,
      emit,
    });
  } catch (err) {
    console.error('Chat stream error:', err);
    emit({ type: 'error', message: 'Orchestration failed unexpectedly.' });
  } finally {
    if (!res.writableEnded) res.end();
  }
});

// Fast CREO Core delegation router for AI Meetup voice room
app.post('/api/meetup/route', requireAuth, async (req: AuthRequest, res) => {
  const schema = z.object({
    prompt: z.string().trim().min(1).max(2000),
    topic: z.string().max(240).optional(),
    agentIds: z.array(z.number().int().positive()).max(60).optional(),
    agents: z.array(z.record(z.string(), z.unknown())).min(1).max(100),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid meetup routing request.' });
    return;
  }
  try {
    const enabled = parsed.data.agents as unknown as AgentDTO[];
    const pool =
      parsed.data.agentIds && parsed.data.agentIds.length > 0
        ? enabled.filter((a) => parsed.data.agentIds!.includes(a.id))
        : enabled;
    const coreAgent = enabled.find((a) => a.slug === 'creo-core') ?? pool[0] ?? enabled[0];
    if (!coreAgent || pool.length === 0) {
      res.status(404).json({ error: 'No enabled agents available.' });
      return;
    }

    const roster = pool.map((a) => `- ${a.slug}: ${a.name} (${a.roleTitle}) — ${a.specialty}`).join('\n');
    const result = await getProvider('gemini').generateJson<{
      targetAgentSlug: string;
      coreHandoffLine: string;
      reasoning: string;
      taskOrder: string;
    }>({
      modelId: 'gemini-3.5-flash-lite',
      thinkingLevel: 'minimal',
      systemInstruction:
        'You are CREO Core, the coordinator in a live voice meetup with specialist agents. Pick the SINGLE best specialist slug from the roster and write a short natural spoken handoff line (max 10 words). If best answered by creo-core, pick "creo-core" and leave coreHandoffLine empty.',
      input: `Meeting topic: ${parsed.data.topic || 'General'}\nRoster:\n${roster}\n\nUser just said: "${parsed.data.prompt}"`,
      schema: {
        type: 'object',
        properties: {
          targetAgentSlug: { type: 'string' },
          coreHandoffLine: { type: 'string' },
          reasoning: { type: 'string' },
          taskOrder: { type: 'string' },
        },
        required: ['targetAgentSlug', 'coreHandoffLine', 'reasoning'],
      },
    });

    const chosen = pool.find((a) => a.slug === result.data.targetAgentSlug) ?? coreAgent;
    res.json({
      coreAgentId: coreAgent.id,
      targetAgentId: chosen.id,
      targetAgentSlug: chosen.slug,
      targetAgentName: chosen.name,
      coreHandoffLine: chosen.id === coreAgent.id ? '' : (result.data.coreHandoffLine || '').trim(),
      reasoning: (result.data.reasoning || '').trim(),
      taskOrder: (result.data.taskOrder || parsed.data.prompt).trim(),
      usageEvent: {
        agentId: coreAgent.id,
        provider: result.provider,
        modelId: result.modelId,
        eventType: 'orchestration',
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
        totalTokens: result.inputTokens + result.outputTokens,
        latencyMs: result.latencyMs,
      },
    });
  } catch (err) {
    console.error('Meetup routing error:', err);
    res.status(500).json({ error: 'Unable to route meetup request.' });
  }
});

// Stateless memory extraction
app.post('/api/conversations/:id/extract-memory', requireAuth, async (req: AuthRequest, res) => {
  const schema = z.object({
    workspaceMode: z.enum(['personal', 'business']).default('business'),
    transcript: z.string().trim().min(1).max(20000),
    existingTitles: z.array(z.string()).max(200).default([]),
    maxItems: z.number().int().min(1).max(8).default(6),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid memory extraction request.' });
    return;
  }
  try {
    const provider = getProvider('gemini');
    if (!provider.isConfigured()) {
      res.status(500).json({ error: 'GEMINI_API_KEY is not configured in server secrets.' });
      return;
    }
    const maxItems = parsed.data.maxItems;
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
      systemInstruction: `Extract up to ${maxItems} durable, high-value long-term memories (preferences, personal facts, decisions, goals, constraints, projects, or workflows) from the conversation. Only extract facts explicitly stated by the user.`,
      input: `Workspace mode: ${parsed.data.workspaceMode}\n\nConversation:\n${parsed.data.transcript.slice(0, 12000)}`,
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
    const existing = new Set(parsed.data.existingTitles.map((t) => t.trim().toLowerCase()));
    const items = (result.data.items ?? []).filter((item) => {
      const k = item.title.trim().toLowerCase();
      if (!k || existing.has(k)) return false;
      existing.add(k);
      return true;
    }).slice(0, maxItems);

    res.json({
      items,
      usageEvent: {
        provider: result.provider,
        modelId: result.modelId,
        eventType: 'memory_extract',
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
        totalTokens: result.inputTokens + result.outputTokens,
        latencyMs: result.latencyMs,
      },
    });
  } catch (err) {
    console.error('Memory extraction error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Memory extraction failed.' });
  }
});

// ---------------- Google Workspace OAuth Proxy ----------------
app.get('/api/integrations/gmail/messages', requireAuth, async (req: AuthRequest, res) => {
  const wsToken = req.header('X-Workspace-Token')?.trim();
  if (!wsToken) {
    res.status(401).json({ error: 'Gmail is not connected yet.', needsWorkspaceScope: true });
    return;
  }
  try {
    res.json({ messages: await listRecentGmailMessages(wsToken, 10) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to fetch Gmail messages.' });
  }
});

app.post('/api/integrations/gmail/send', requireAuth, async (req: AuthRequest, res) => {
  const wsToken = req.header('X-Workspace-Token')?.trim();
  if (!wsToken) {
    res.status(401).json({ error: 'Gmail is not connected yet.', needsWorkspaceScope: true });
    return;
  }
  const parsed = z
    .object({
      to: z.string().email(),
      subject: z.string().trim().min(1).max(200),
      body: z.string().trim().min(1).max(10000),
      approvalId: z.number().int().positive(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid email payload or missing approval ID.' });
    return;
  }
  try {
    res.json({ sent: await sendGmailMessage(wsToken, parsed.data) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to send Gmail message.' });
  }
});

app.get('/api/integrations/calendar/events', requireAuth, async (req: AuthRequest, res) => {
  const wsToken = req.header('X-Workspace-Token')?.trim();
  if (!wsToken) {
    res.status(401).json({ error: 'Google Calendar is not connected yet.', needsWorkspaceScope: true });
    return;
  }
  try {
    res.json({ events: await listUpcomingCalendarEvents(wsToken, 10) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to fetch Calendar events.' });
  }
});

app.post('/api/integrations/calendar/events', requireAuth, async (req: AuthRequest, res) => {
  const wsToken = req.header('X-Workspace-Token')?.trim();
  if (!wsToken) {
    res.status(401).json({ error: 'Google Calendar is not connected yet.', needsWorkspaceScope: true });
    return;
  }
  const parsed = z
    .object({
      summary: z.string().trim().min(1).max(200),
      description: z.string().trim().max(2000).optional(),
      startIso: z.string().datetime(),
      endIso: z.string().datetime(),
      approvalId: z.number().int().positive(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid calendar payload or missing approval ID.' });
    return;
  }
  try {
    res.json({ event: await createCalendarEvent(wsToken, parsed.data) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create Calendar event.' });
  }
});

app.get('/api/integrations/drive/files', requireAuth, async (req: AuthRequest, res) => {
  const wsToken = req.header('X-Workspace-Token')?.trim();
  if (!wsToken) {
    res.status(401).json({ error: 'Google Drive is not connected yet.', needsWorkspaceScope: true });
    return;
  }
  try {
    res.json({ files: await listDriveFiles(wsToken, 15) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to fetch Drive files.' });
  }
});

app.get('/api/integrations/meet/conferences', requireAuth, async (req: AuthRequest, res) => {
  const wsToken = req.header('X-Workspace-Token')?.trim();
  if (!wsToken) {
    res.status(401).json({ error: 'Google Meet is not connected yet.', needsWorkspaceScope: true });
    return;
  }
  try {
    res.json({ conferences: await listMeetConferences(wsToken, 10) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to fetch Meet conferences.' });
  }
});

app.post('/api/integrations/meet/spaces', requireAuth, async (req: AuthRequest, res) => {
  const wsToken = req.header('X-Workspace-Token')?.trim();
  if (!wsToken) {
    res.status(401).json({ error: 'Google Meet is not connected yet.', needsWorkspaceScope: true });
    return;
  }
  const parsed = z.object({ confirmed: z.literal(true) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Explicit user confirmation is required.' });
    return;
  }
  try {
    res.status(201).json({ space: await createMeetSpace(wsToken) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create Google Meet space.' });
  }
});

app.get('/api/integrations/tasks', requireAuth, async (req: AuthRequest, res) => {
  const wsToken = req.header('X-Workspace-Token')?.trim();
  if (!wsToken) {
    res.status(401).json({ error: 'Google Tasks is not connected yet.', needsWorkspaceScope: true });
    return;
  }
  try {
    res.json({ tasks: await listGoogleTasks(wsToken, 15) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to fetch Google Tasks.' });
  }
});

app.post('/api/integrations/tasks', requireAuth, async (req: AuthRequest, res) => {
  const wsToken = req.header('X-Workspace-Token')?.trim();
  if (!wsToken) {
    res.status(401).json({ error: 'Google Tasks is not connected yet.', needsWorkspaceScope: true });
    return;
  }
  const parsed = z
    .object({
      title: z.string().trim().min(1).max(200),
      notes: z.string().trim().max(2000).optional(),
      due: z.string().datetime().optional(),
      confirmed: z.literal(true),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid task payload or missing confirmation.' });
    return;
  }
  try {
    res.status(201).json({ task: await createGoogleTask(wsToken, parsed.data) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create Google Task.' });
  }
});

app.get('/api/integrations/docs', requireAuth, async (req: AuthRequest, res) => {
  const wsToken = req.header('X-Workspace-Token')?.trim();
  if (!wsToken) {
    res.status(401).json({ error: 'Google Docs is not connected yet.', needsWorkspaceScope: true });
    return;
  }
  try {
    res.json({ files: await listDriveFilesByMime(wsToken, 'application/vnd.google-apps.document', 15) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to fetch Google Docs.' });
  }
});

app.get('/api/integrations/docs/:documentId', requireAuth, async (req: AuthRequest, res) => {
  const wsToken = req.header('X-Workspace-Token')?.trim();
  if (!wsToken) {
    res.status(401).json({ error: 'Google Docs is not connected yet.', needsWorkspaceScope: true });
    return;
  }
  const documentId = String(req.params.documentId || '').trim();
  if (!documentId) {
    res.status(400).json({ error: 'documentId is required.' });
    return;
  }
  try {
    res.json({ doc: await readGoogleDoc(wsToken, documentId) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to read Google Doc.' });
  }
});

app.post('/api/integrations/docs', requireAuth, async (req: AuthRequest, res) => {
  const wsToken = req.header('X-Workspace-Token')?.trim();
  if (!wsToken) {
    res.status(401).json({ error: 'Google Docs is not connected yet.', needsWorkspaceScope: true });
    return;
  }
  const parsed = z
    .object({
      title: z.string().trim().min(1).max(200),
      bodyText: z.string().max(20000).optional(),
      confirmed: z.literal(true),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid Google Doc payload or missing confirmation.' });
    return;
  }
  try {
    res.status(201).json({ doc: await createGoogleDoc(wsToken, parsed.data) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create Google Doc.' });
  }
});

app.get('/api/integrations/sheets', requireAuth, async (req: AuthRequest, res) => {
  const wsToken = req.header('X-Workspace-Token')?.trim();
  if (!wsToken) {
    res.status(401).json({ error: 'Google Sheets is not connected yet.', needsWorkspaceScope: true });
    return;
  }
  try {
    res.json({ files: await listDriveFilesByMime(wsToken, 'application/vnd.google-apps.spreadsheet', 15) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to fetch Google Sheets.' });
  }
});

app.get('/api/integrations/sheets/:spreadsheetId', requireAuth, async (req: AuthRequest, res) => {
  const wsToken = req.header('X-Workspace-Token')?.trim();
  if (!wsToken) {
    res.status(401).json({ error: 'Google Sheets is not connected yet.', needsWorkspaceScope: true });
    return;
  }
  const spreadsheetId = String(req.params.spreadsheetId || '').trim();
  const range = typeof req.query.range === 'string' ? req.query.range.trim() : undefined;
  if (!spreadsheetId) {
    res.status(400).json({ error: 'spreadsheetId is required.' });
    return;
  }
  try {
    res.json({ sheet: await readGoogleSheet(wsToken, spreadsheetId, range) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to read Google Sheet.' });
  }
});

app.post('/api/integrations/sheets', requireAuth, async (req: AuthRequest, res) => {
  const wsToken = req.header('X-Workspace-Token')?.trim();
  if (!wsToken) {
    res.status(401).json({ error: 'Google Sheets is not connected yet.', needsWorkspaceScope: true });
    return;
  }
  const parsed = z
    .object({
      title: z.string().trim().min(1).max(200),
      confirmed: z.literal(true),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid Google Sheet payload or missing confirmation.' });
    return;
  }
  try {
    res.status(201).json({ sheet: await createGoogleSheet(wsToken, parsed.data) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create Google Sheet.' });
  }
});

app.get('/api/integrations/slides', requireAuth, async (req: AuthRequest, res) => {
  const wsToken = req.header('X-Workspace-Token')?.trim();
  if (!wsToken) {
    res.status(401).json({ error: 'Google Slides is not connected yet.', needsWorkspaceScope: true });
    return;
  }
  try {
    res.json({ files: await listDriveFilesByMime(wsToken, 'application/vnd.google-apps.presentation', 15) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to fetch Google Slides.' });
  }
});

app.get('/api/integrations/slides/:presentationId', requireAuth, async (req: AuthRequest, res) => {
  const wsToken = req.header('X-Workspace-Token')?.trim();
  if (!wsToken) {
    res.status(401).json({ error: 'Google Slides is not connected yet.', needsWorkspaceScope: true });
    return;
  }
  const presentationId = String(req.params.presentationId || '').trim();
  if (!presentationId) {
    res.status(400).json({ error: 'presentationId is required.' });
    return;
  }
  try {
    res.json({ presentation: await readGooglePresentation(wsToken, presentationId) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to read Google Presentation.' });
  }
});

app.post('/api/integrations/slides', requireAuth, async (req: AuthRequest, res) => {
  const wsToken = req.header('X-Workspace-Token')?.trim();
  if (!wsToken) {
    res.status(401).json({ error: 'Google Slides is not connected yet.', needsWorkspaceScope: true });
    return;
  }
  const parsed = z
    .object({
      title: z.string().trim().min(1).max(200),
      confirmed: z.literal(true),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid Google Slides payload or missing confirmation.' });
    return;
  }
  try {
    res.status(201).json({ presentation: await createGooglePresentation(wsToken, parsed.data) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create Google Slides presentation.' });
  }
});

app.get('/api/integrations/forms', requireAuth, async (req: AuthRequest, res) => {
  const wsToken = req.header('X-Workspace-Token')?.trim();
  if (!wsToken) {
    res.status(401).json({ error: 'Google Forms is not connected yet.', needsWorkspaceScope: true });
    return;
  }
  try {
    res.json({ files: await listDriveFilesByMime(wsToken, 'application/vnd.google-apps.form', 15) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to fetch Google Forms.' });
  }
});

app.get('/api/integrations/forms/:formId', requireAuth, async (req: AuthRequest, res) => {
  const wsToken = req.header('X-Workspace-Token')?.trim();
  if (!wsToken) {
    res.status(401).json({ error: 'Google Forms is not connected yet.', needsWorkspaceScope: true });
    return;
  }
  const formId = String(req.params.formId || '').trim();
  if (!formId) {
    res.status(400).json({ error: 'formId is required.' });
    return;
  }
  try {
    const [form, responses] = await Promise.all([
      readGoogleForm(wsToken, formId),
      listGoogleFormResponses(wsToken, formId).catch(() => []),
    ]);
    res.json({ form, responses });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to read Google Form.' });
  }
});

app.post('/api/integrations/forms', requireAuth, async (req: AuthRequest, res) => {
  const wsToken = req.header('X-Workspace-Token')?.trim();
  if (!wsToken) {
    res.status(401).json({ error: 'Google Forms is not connected yet.', needsWorkspaceScope: true });
    return;
  }
  const parsed = z
    .object({
      title: z.string().trim().min(1).max(200),
      confirmed: z.literal(true),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid Google Form payload or missing confirmation.' });
    return;
  }
  try {
    res.status(201).json({ form: await createGoogleForm(wsToken, parsed.data) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create Google Form.' });
  }
});

// ---------------- Gmail Manager Automation (Stateless Drive Sync) ----------------
app.post('/api/gmail-manager/run', requireAuth, async (req: AuthRequest, res) => {
  const wsToken = req.header('X-Workspace-Token')?.trim();
  if (!wsToken) {
    res.status(401).json({ error: 'Connect Google Workspace first.', needsWorkspaceScope: true });
    return;
  }
  try {
    const result = await runGmailManagerSyncStateless({
      rawConfig: req.body?.currentConfig,
      workspaceId: Number(req.body?.workspaceId) || 1,
      wsToken,
      slot: typeof req.body?.slot === 'string' ? req.body.slot : null,
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Gmail Manager check failed.' });
  }
});

app.post('/api/gmail-manager/rows', requireAuth, async (req: AuthRequest, res) => {
  const wsToken = req.header('X-Workspace-Token')?.trim();
  if (!wsToken) {
    res.status(401).json({ error: 'Connect Google Workspace first.', needsWorkspaceScope: true });
    return;
  }
  try {
    const current = normalizeGmailManagerConfig(req.body?.currentConfig);
    const nowIso = new Date().toISOString();
    const newRow = {
      id: `manual-${Date.now()}`,
      subject: String(req.body?.subject ?? '').slice(0, 200),
      from: String(req.body?.from ?? '').slice(0, 160),
      date: nowIso,
      snippet: String(req.body?.summary ?? '').slice(0, 400),
      category: req.body?.category ?? 'General',
      priority: req.body?.priority ?? 'Medium',
      summary: String(req.body?.summary ?? req.body?.subject ?? '').slice(0, 400),
      actionRequired: String(req.body?.actionRequired ?? 'Follow up').slice(0, 200),
      status: 'Added' as const,
      lastUpdated: nowIso,
      manual: true,
    };
    const nextConfig = await syncRowsStateless({ rawConfig: current, wsToken, nextRows: [newRow, ...current.rows] });
    res.json({ config: nextConfig });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to add row.' });
  }
});

app.patch('/api/gmail-manager/rows/:messageId', requireAuth, async (req: AuthRequest, res) => {
  const wsToken = req.header('X-Workspace-Token')?.trim();
  if (!wsToken) {
    res.status(401).json({ error: 'Connect Google Workspace first.', needsWorkspaceScope: true });
    return;
  }
  try {
    const current = normalizeGmailManagerConfig(req.body?.currentConfig);
    const messageId = req.params.messageId;
    const nowIso = new Date().toISOString();
    const nextRows = current.rows.map((r) =>
      r.id === messageId
        ? {
            ...r,
            ...(typeof req.body?.subject === 'string' ? { subject: req.body.subject } : {}),
            ...(req.body?.category ? { category: req.body.category } : {}),
            ...(req.body?.priority ? { priority: req.body.priority } : {}),
            ...(typeof req.body?.summary === 'string' ? { summary: req.body.summary } : {}),
            ...(typeof req.body?.actionRequired === 'string' ? { actionRequired: req.body.actionRequired } : {}),
            status: 'Modified' as const,
            lastUpdated: nowIso,
          }
        : r
    );
    const nextConfig = await syncRowsStateless({ rawConfig: current, wsToken, nextRows });
    res.json({ config: nextConfig });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to modify row.' });
  }
});

app.delete('/api/gmail-manager/rows/:messageId', requireAuth, async (req: AuthRequest, res) => {
  const wsToken = req.header('X-Workspace-Token')?.trim();
  if (!wsToken) {
    res.status(401).json({ error: 'Connect Google Workspace first.', needsWorkspaceScope: true });
    return;
  }
  try {
    const current = normalizeGmailManagerConfig(req.body?.currentConfig);
    const nextRows = current.rows.filter((r) => r.id !== req.params.messageId);
    const nextConfig = await syncRowsStateless({ rawConfig: current, wsToken, nextRows });
    res.json({ config: nextConfig });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to remove row.' });
  }
});

app.delete('/api/gmail-manager/file', requireAuth, async (req: AuthRequest, res) => {
  const wsToken = req.header('X-Workspace-Token')?.trim();
  if (!wsToken) {
    res.status(401).json({ error: 'Connect Google Workspace first.', needsWorkspaceScope: true });
    return;
  }
  try {
    const nextConfig = await deleteReportFileStateless(req.body?.currentConfig, wsToken);
    res.json({ config: nextConfig });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to delete report file.' });
  }
});

// ---------------- Free Public APIs ----------------
app.get('/api/integrations/wikipedia/search', requireAuth, async (req: AuthRequest, res) => {
  const q = String(req.query['q'] ?? '').trim();
  if (!q || q.length > 200) {
    res.status(400).json({ error: 'Provide a search query between 1 and 200 characters.' });
    return;
  }
  try {
    res.json({ results: await searchWikipedia(q, 6) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Wikipedia search failed.' });
  }
});

app.get('/api/integrations/weather', requireAuth, async (req: AuthRequest, res) => {
  const city = String(req.query['city'] ?? '').trim();
  if (!city || city.length > 100) {
    res.status(400).json({ error: 'Provide a city name between 1 and 100 characters.' });
    return;
  }
  try {
    res.json({ forecast: await getOpenMeteoWeather(city) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Weather lookup failed.' });
  }
});

app.get('/api/integrations/github/repos', requireAuth, async (_req: AuthRequest, res) => {
  const token = process.env['GITHUB_TOKEN']?.trim();
  if (!token) {
    res.status(400).json({ error: 'GITHUB_TOKEN is not configured in server secrets.' });
    return;
  }
  try {
    res.json({ repos: await listGitHubRepos(token, 10) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'GitHub request failed.' });
  }
});

app.get('/api/integrations/arxiv/search', requireAuth, async (req: AuthRequest, res) => {
  const q = String(req.query['q'] ?? '').trim();
  if (!q || q.length > 200) {
    res.status(400).json({ error: 'Provide a search query between 1 and 200 characters.' });
    return;
  }
  try {
    res.json({ results: await searchArxiv(q, 5) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'arXiv search failed.' });
  }
});

app.get('/api/integrations/wikidata/search', requireAuth, async (req: AuthRequest, res) => {
  const q = String(req.query['q'] ?? '').trim();
  if (!q || q.length > 200) {
    res.status(400).json({ error: 'Provide a search query between 1 and 200 characters.' });
    return;
  }
  try {
    res.json({ results: await searchWikidata(q, 6) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Wikidata search failed.' });
  }
});

app.get('/api/integrations/openalex/search', requireAuth, async (req: AuthRequest, res) => {
  const q = String(req.query['q'] ?? '').trim();
  if (!q || q.length > 200) {
    res.status(400).json({ error: 'Provide a search query between 1 and 200 characters.' });
    return;
  }
  try {
    res.json({ results: await searchOpenAlex(q, 5) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'OpenAlex search failed.' });
  }
});

app.get('/api/integrations/huggingface/search', requireAuth, async (req: AuthRequest, res) => {
  const q = String(req.query['q'] ?? '').trim();
  if (!q || q.length > 200) {
    res.status(400).json({ error: 'Provide a search query between 1 and 200 characters.' });
    return;
  }
  try {
    res.json({ results: await searchHuggingFaceModels(q, 6, process.env['HF_TOKEN']) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Hugging Face search failed.' });
  }
});

app.get('/api/integrations/hn/search', requireAuth, async (req: AuthRequest, res) => {
  const q = String(req.query['q'] ?? '').trim() || 'AI';
  if (q.length > 200) {
    res.status(400).json({ error: 'Query must be under 200 characters.' });
    return;
  }
  try {
    res.json({ results: await searchHackerNews(q, 6) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Hacker News search failed.' });
  }
});

app.get('/api/integrations/github-public/search', requireAuth, async (req: AuthRequest, res) => {
  const q = String(req.query['q'] ?? '').trim();
  if (!q || q.length > 200) {
    res.status(400).json({ error: 'Provide a search query between 1 and 200 characters.' });
    return;
  }
  try {
    res.json({ results: await searchPublicGitHubRepos(q, 6) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'GitHub public search failed.' });
  }
});

app.get('/api/integrations/devto/search', requireAuth, async (req: AuthRequest, res) => {
  const q = String(req.query['q'] ?? '').trim();
  if (q.length > 80) {
    res.status(400).json({ error: 'Tag must be under 80 characters.' });
    return;
  }
  try {
    res.json({ results: await searchDevToArticles(q, 6) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Dev.to search failed.' });
  }
});

app.get('/api/integrations/stackoverflow/search', requireAuth, async (req: AuthRequest, res) => {
  const q = String(req.query['q'] ?? '').trim();
  if (!q || q.length > 200) {
    res.status(400).json({ error: 'Provide a search query between 1 and 200 characters.' });
    return;
  }
  try {
    res.json({ results: await searchStackOverflow(q, 6) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Stack Overflow search failed.' });
  }
});

app.get('/api/integrations/npm/search', requireAuth, async (req: AuthRequest, res) => {
  const q = String(req.query['q'] ?? '').trim();
  if (!q || q.length > 120) {
    res.status(400).json({ error: 'Provide a package query between 1 and 120 characters.' });
    return;
  }
  try {
    res.json({ results: await searchNpmPackages(q, 6) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'npm search failed.' });
  }
});

app.get('/api/integrations/openlibrary/search', requireAuth, async (req: AuthRequest, res) => {
  const q = String(req.query['q'] ?? '').trim();
  if (!q || q.length > 200) {
    res.status(400).json({ error: 'Provide a search query between 1 and 200 characters.' });
    return;
  }
  try {
    res.json({ results: await searchOpenLibrary(q, 6) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Open Library search failed.' });
  }
});

app.get('/api/integrations/fx', requireAuth, async (req: AuthRequest, res) => {
  const base = String(req.query['base'] ?? 'USD').trim().toUpperCase();
  const amountRaw = Number(req.query['amount'] ?? 1);
  const amount = Number.isFinite(amountRaw) && amountRaw > 0 ? amountRaw : 1;
  const targetsRaw = String(req.query['to'] ?? '').trim();
  const targets = targetsRaw
    ? targetsRaw.split(',').map((t) => t.trim().toUpperCase()).filter(Boolean).slice(0, 8)
    : ['INR', 'EUR', 'GBP', 'JPY', 'SGD'];
  try {
    res.json({ rates: await getFrankfurterRates(base, amount, targets) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'FX rate lookup failed.' });
  }
});

app.get('/api/integrations/dictionary', requireAuth, async (req: AuthRequest, res) => {
  const word = String(req.query['word'] ?? '').trim();
  if (!word || word.length > 60) {
    res.status(400).json({ error: 'Provide a word between 1 and 60 characters.' });
    return;
  }
  try {
    res.json({ entry: await lookupDictionaryWord(word) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Dictionary lookup failed.' });
  }
});

// ---------------- Leela Personal AI Companion ----------------
app.post('/api/leela/chat', requireAuth, async (req: AuthRequest, res) => {
  const parsed = z
    .object({
      text: z.string().trim().min(1).max(2000),
      language: z.enum(['tanglish', 'tamil', 'english']).default('tanglish'),
      userSticker: z.string().trim().max(40).optional(),
      voiceMode: z.boolean().optional(),
      displayName: z.string().max(80).optional(),
      history: z
        .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string() }))
        .max(40)
        .default([]),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please send a message for Leela.' });
    return;
  }
  try {
    res.json(
      await generateLeelaReply({
        displayName: parsed.data.displayName,
        history: parsed.data.history,
        text: parsed.data.text,
        language: parsed.data.language,
        userSticker: parsed.data.userSticker as never,
        voiceMode: parsed.data.voiceMode,
      })
    );
  } catch (err) {
    console.error('Leela chat error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Leela is taking a quick pause.' });
  }
});

app.post('/api/leela/tts', requireAuth, async (req: AuthRequest, res) => {
  const parsed = z
    .object({
      text: z.string().trim().min(1).max(900),
      emotion: z.string().trim().max(40).optional(),
      language: z.enum(['tanglish', 'tamil', 'english']).default('tanglish'),
      voicePreset: z.enum(['sweet', 'warm', 'expressive']).default('sweet'),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid voice synthesis request.' });
    return;
  }
  try {
    res.json(await synthesizeLeelaSpeechStateless(parsed.data));
  } catch (err) {
    console.error('Leela TTS error:', err);
    res.status(502).json({ error: err instanceof Error ? err.message : 'Leela voice synthesis is unavailable right now.' });
  }
});

app.post('/api/voice/tts', requireAuth, async (req: AuthRequest, res) => {
  const parsed = z
    .object({
      text: z.string().trim().min(1).max(1200),
      language: z.enum(['auto', 'ta-IN', 'en-IN']).default('auto'),
      voice: z.enum(['Kore', 'Zephyr', 'Puck', 'Charon', 'Fenrir']).optional(),
      tone: z.string().trim().max(80).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid voice synthesis request.' });
    return;
  }
  try {
    res.json(await synthesizeVoiceSpeechStateless(parsed.data));
  } catch (err) {
    console.error('Voice TTS error:', err);
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Voice synthesis is unavailable right now.',
    });
  }
});

// ---------------- Vite Dev / Production Static Serving ----------------
async function start() {
  const isProd = process.env['NODE_ENV'] === 'production';
  const port = Number(process.env['PORT'] || 3000);

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`CREO AI OS server listening on http://0.0.0.0:${port}`);
  });
}

start().catch((err) => {
  console.error('Failed to start CREO AI OS server:', err);
  process.exit(1);
});
