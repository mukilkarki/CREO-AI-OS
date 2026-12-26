import type { Auth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';
import { INTEGRATION_MAP } from '../shared/integrationCatalog.ts';
import type { LaunchTarget } from '../shared/appLauncher.ts';
import type { LeelaMessageDTO, LeelaStickerKey } from '../shared/leela.ts';
import { LEELA_STICKERS } from '../shared/leela.ts';
import type {
  AgentDTO,
  IntegrationDTO,
  MemoryDTO,
  OrchestrationMode,
} from '../shared/types.ts';
import {
  bootstrapUserData,
  clearConversations,
  clearLeelaConversationMessages,
  createAgent,
  createAgentRunDoc,
  createApprovalDoc,
  createAutomation,
  createConversation,
  createDocument,
  createMemory,
  createMessageDoc,
  createTask,
  createWorkspace,
  decideApproval,
  deleteAgent,
  deleteAutomation,
  deleteConversationCascade,
  deleteDocument,
  deleteMemory,
  deleteTask,
  ensureUserProfile,
  getApprovalById,
  getConversationDetails,
  getGmailManagerConfig,
  getOrCreateLeelaConversation,
  getUsageSummary,
  listAgentRuns,
  listAgents,
  listApprovals,
  listAutomations,
  listConversations,
  listDocuments,
  listMemories,
  listTasks,
  listWorkspaces,
  markApprovalExecuted,
  recordUsageEvent,
  saveGmailManagerConfig,
  updateAgent,
  updateAutomation,
  updateConversationMeta,
  updateDocument,
  updateMemory,
  updateProfileDoc,
  updateTask,
  updateWorkspace,
} from './firestoreRepo.ts';

const VALID_LEELA_STICKERS = new Set<string>(LEELA_STICKERS.map((s) => s.key));

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function parseJsonBody(body: BodyInit | null | undefined): Record<string, unknown> {
  if (!body) return {};
  if (typeof body === 'string') {
    try {
      const parsed = JSON.parse(body);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return {};
}

function parseNumId(raw: string | undefined | null): number | null {
  if (!raw) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function mapServerLeelaRow(m: {
  id: number;
  role: string;
  content: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}): LeelaMessageDTO {
  const meta = m.metadata ?? {};
  const rawSticker = typeof meta['sticker'] === 'string' ? meta['sticker'] : undefined;
  return {
    id: m.id,
    role: m.role === 'user' ? 'user' : 'assistant',
    content: m.content,
    emotion: typeof meta['emotion'] === 'string' ? meta['emotion'] : undefined,
    sticker:
      rawSticker && VALID_LEELA_STICKERS.has(rawSticker)
        ? (rawSticker as LeelaStickerKey)
        : undefined,
    ...(meta['launchTarget'] && typeof meta['launchTarget'] === 'object'
      ? { launchTarget: meta['launchTarget'] as LaunchTarget }
      : {}),
    createdAt: m.createdAt,
  };
}

function scoreLocalRelevance(query: string, text: string): number {
  const words = query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  if (words.length === 0) return 0;
  const hay = text.toLowerCase();
  let score = 0;
  for (const w of words) {
    if (hay.includes(w)) score += 1;
  }
  return score;
}

async function rawServerFetch(
  auth: Auth,
  workspaceAccessToken: string | null,
  input: string,
  init: RequestInit = {}
): Promise<Response> {
  const user = auth.currentUser;
  if (!user) throw new Error('User must be signed in.');
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (workspaceAccessToken && !headers.has('X-Workspace-Token')) {
    headers.set('X-Workspace-Token', workspaceAccessToken);
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}

function enrichIntegrations(
  rows: IntegrationDTO[],
  serverStatuses: Record<string, { status: string; configuredInEnv: boolean }>
): IntegrationDTO[] {
  return rows.map((i) => {
    const meta = INTEGRATION_MAP.get(i.provider);
    const srv = serverStatuses[i.provider];
    return {
      ...i,
      status: (srv?.status ?? i.status) as IntegrationDTO['status'],
      configuredInEnv: srv?.configuredInEnv ?? false,
      mainAgent: meta?.mainAgent ?? 'General Agent',
      authKind: meta?.authKind ?? 'env_key',
      envVar: meta?.envVar,
    };
  });
}

export async function handleAuthenticatedApiRequest(
  db: Firestore,
  auth: Auth,
  workspaceAccessToken: string | null,
  input: string,
  init: RequestInit = {}
): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('User must be signed in.');
  }

  const url = new URL(input, window.location.origin);
  const path = url.pathname;
  const method = (init.method || 'GET').toUpperCase();

  try {
    // ---- Bootstrap ----
    if (path === '/api/bootstrap' && method === 'GET') {
      const [boot, metaRes] = await Promise.all([
        bootstrapUserData(db, auth),
        rawServerFetch(auth, workspaceAccessToken, '/api/models').catch(() => null),
      ]);
      let models: unknown[] = [];
      let integrationStatuses: Record<string, { status: string; configuredInEnv: boolean }> = {};
      if (metaRes && metaRes.ok) {
        const metaData = await metaRes.json().catch(() => ({}));
        models = Array.isArray(metaData.models) ? metaData.models : [];
        integrationStatuses =
          metaData.integrationStatuses && typeof metaData.integrationStatuses === 'object'
            ? metaData.integrationStatuses
            : {};
      }
      return jsonResponse({
        profile: boot.profile,
        workspaces: boot.workspaces,
        agents: boot.agents,
        integrations: enrichIntegrations(boot.integrations, integrationStatuses),
        models,
        usageToday: boot.usageToday,
        pendingApprovalsCount: boot.pendingApprovalsCount,
      });
    }

    // ---- Profile ----
    if (path === '/api/profile' && method === 'PATCH') {
      const body = parseJsonBody(init.body);
      const patch: Record<string, unknown> = {};
      if (typeof body['displayName'] === 'string') patch['displayName'] = body['displayName'];
      if (body['avatarUrl'] !== undefined) {
        patch['avatarUrl'] = body['avatarUrl'] === '' ? null : body['avatarUrl'];
      }
      if (body['defaultWorkspaceMode'] === 'personal' || body['defaultWorkspaceMode'] === 'business') {
        patch['defaultWorkspaceMode'] = body['defaultWorkspaceMode'];
      }
      if (typeof body['dailyTokenLimit'] === 'number') {
        patch['dailyTokenLimit'] = body['dailyTokenLimit'];
      }
      if (typeof body['timezone'] === 'string') patch['timezone'] = body['timezone'];
      const profile = await updateProfileDoc(db, auth, patch);
      return jsonResponse({ profile });
    }

    // ---- Workspaces ----
    if (path === '/api/workspaces' && method === 'GET') {
      return jsonResponse({ workspaces: await listWorkspaces(db, auth) });
    }
    if (path === '/api/workspaces' && method === 'POST') {
      const body = parseJsonBody(init.body);
      const ws = await createWorkspace(db, auth, {
        name: String(body['name'] ?? 'New Workspace'),
        mode: body['mode'] === 'personal' ? 'personal' : 'business',
        description: typeof body['description'] === 'string' ? body['description'] : '',
        defaultModel: typeof body['defaultModel'] === 'string' ? body['defaultModel'] : 'gemini-helium',
      });
      return jsonResponse({ workspace: ws }, 201);
    }
    const wsMatch = path.match(/^\/api\/workspaces\/(\d+)$/);
    if (wsMatch && method === 'PATCH') {
      const id = parseNumId(wsMatch[1]);
      if (!id) return jsonResponse({ error: 'Invalid workspace ID.' }, 400);
      const body = parseJsonBody(init.body);
      const updated = await updateWorkspace(db, auth, id, body);
      if (!updated) return jsonResponse({ error: 'Workspace not found.' }, 404);
      return jsonResponse({ workspace: updated });
    }

    // ---- Agents ----
    if (path === '/api/agents' && method === 'GET') {
      return jsonResponse({ agents: await listAgents(db, auth) });
    }
    if (path === '/api/agents' && method === 'POST') {
      const body = parseJsonBody(init.body);
      const created = await createAgent(db, auth, body);
      return jsonResponse({ agent: created }, 201);
    }
    const agentMatch = path.match(/^\/api\/agents\/(\d+)$/);
    if (agentMatch) {
      const id = parseNumId(agentMatch[1]);
      if (!id) return jsonResponse({ error: 'Invalid agent ID.' }, 400);
      if (method === 'PATCH') {
        const body = parseJsonBody(init.body);
        const updated = await updateAgent(db, auth, id, body);
        if (!updated) return jsonResponse({ error: 'Agent not found.' }, 404);
        return jsonResponse({ agent: updated });
      }
      if (method === 'DELETE') {
        const ok = await deleteAgent(db, auth, id);
        if (!ok) return jsonResponse({ error: 'Agent not found.' }, 404);
        return jsonResponse({ deleted: true });
      }
    }

    // ---- Conversations ----
    if (path === '/api/conversations' && method === 'GET') {
      const wsId = parseNumId(url.searchParams.get('workspaceId'));
      return jsonResponse({ conversations: await listConversations(db, auth, wsId, false) });
    }
    if (path === '/api/conversations' && method === 'POST') {
      const body = parseJsonBody(init.body);
      const wsId = Number(body['workspaceId']);
      if (!Number.isInteger(wsId) || wsId <= 0) {
        return jsonResponse({ error: 'Invalid workspaceId.' }, 400);
      }
      const created = await createConversation(db, auth, {
        workspaceId: wsId,
        title: typeof body['title'] === 'string' ? body['title'] : 'New Session',
        orchestrationMode: (body['orchestrationMode'] as OrchestrationMode) || 'auto',
        activeAgentId: typeof body['activeAgentId'] === 'number' ? body['activeAgentId'] : null,
      });
      return jsonResponse({ conversation: created }, 201);
    }
    if (path === '/api/conversations' && method === 'DELETE') {
      const wsId = parseNumId(url.searchParams.get('workspaceId'));
      const count = await clearConversations(db, auth, wsId);
      return jsonResponse({ deleted: true, count });
    }
    const convMsgMatch = path.match(/^\/api\/conversations\/(\d+)\/messages$/);
    if (convMsgMatch && method === 'GET') {
      const id = parseNumId(convMsgMatch[1]);
      if (!id) return jsonResponse({ error: 'Invalid conversation ID.' }, 400);
      const data = await getConversationDetails(db, auth, id);
      if (!data) return jsonResponse({ error: 'Conversation not found.' }, 404);
      return jsonResponse(data);
    }
    const convDelMatch = path.match(/^\/api\/conversations\/(\d+)$/);
    if (convDelMatch && method === 'DELETE') {
      const id = parseNumId(convDelMatch[1]);
      if (!id) return jsonResponse({ error: 'Invalid conversation ID.' }, 400);
      const ok = await deleteConversationCascade(db, auth, id);
      if (!ok) return jsonResponse({ error: 'Conversation not found.' }, 404);
      return jsonResponse({ deleted: true, id });
    }
    const convExtractMatch = path.match(/^\/api\/conversations\/(\d+)\/extract-memory$/);
    if (convExtractMatch && method === 'POST') {
      const id = parseNumId(convExtractMatch[1]);
      if (!id) return jsonResponse({ error: 'Invalid conversation ID.' }, 400);
      const details = await getConversationDetails(db, auth, id);
      if (!details) return jsonResponse({ error: 'Conversation not found.' }, 404);
      const transcript = details.messages.map((m) => `${m.role}: ${m.content}`).join('\n\n');
      if (!transcript.trim()) return jsonResponse({ memories: [] });
      const [wsList, existingMems] = await Promise.all([
        listWorkspaces(db, auth),
        listMemories(db, auth),
      ]);
      const ws = wsList.find((w) => w.id === details.conversation.workspaceId);
      const res = await rawServerFetch(auth, workspaceAccessToken, path, {
        method: 'POST',
        body: JSON.stringify({
          workspaceId: details.conversation.workspaceId,
          workspaceMode: ws?.mode === 'personal' ? 'personal' : 'business',
          transcript,
          existingTitles: existingMems.slice(0, 120).map((m) => m.title.trim().toLowerCase()),
        }),
      });
      if (!res.ok) return res;
      const data = await res.json();
      if (data.usageEvent) {
        void recordUsageEvent(db, auth, {
          ...data.usageEvent,
          workspaceId: details.conversation.workspaceId,
          status: 'success',
        }).catch(() => {});
      }
      const saved: MemoryDTO[] = [];
      for (const item of Array.isArray(data.items) ? data.items : []) {
        const mem = await createMemory(db, auth, {
          workspaceId: item.scope === 'universal' ? null : details.conversation.workspaceId,
          scope: item.scope,
          category: item.category,
          title: item.title,
          content: item.content,
          source: 'conversation',
          confidence: 90,
        });
        saved.push(mem);
      }
      return jsonResponse({ memories: saved });
    }

    // ---- Streaming Orchestration (hybrid: context from Firestore, LLM on server, persist events to Firestore) ----
    if (path === '/api/chat/stream' && method === 'POST') {
      const body = parseJsonBody(init.body);
      const workspaceId = Number(body['workspaceId']);
      const prompt = String(body['prompt'] ?? '').trim();
      const mode = (body['mode'] as OrchestrationMode) || 'auto';
      const meetupContext =
        body['meetupContext'] && typeof body['meetupContext'] === 'object'
          ? (body['meetupContext'] as Record<string, unknown>)
          : undefined;
      const shouldSaveUserMsg = meetupContext?.['saveUserMessage'] !== false;

      const [profile, wsList, allAgents, allMemories, allDocs, usageSummary] = await Promise.all([
        ensureUserProfile(db, auth),
        listWorkspaces(db, auth),
        listAgents(db, auth),
        listMemories(db, auth),
        listDocuments(db, auth, workspaceId),
        getUsageSummary(db, auth),
      ]);

      const workspace = wsList.find((w) => w.id === workspaceId);
      if (!workspace) return jsonResponse({ error: 'Workspace not found.' }, 404);
      const enabledAgents = allAgents.filter((a) => a.isEnabled);
      if (enabledAgents.length === 0) {
        return jsonResponse({ error: 'No enabled agents found in this account.' }, 400);
      }

      let conversationId = parseNumId(
        body['conversationId'] !== undefined ? String(body['conversationId']) : null
      );
      let priorMessages: Array<{ role: 'user' | 'assistant'; content: string }> = [];
      let isNewFirstMsg = false;

      if (conversationId) {
        const details = await getConversationDetails(db, auth, conversationId);
        if (!details) return jsonResponse({ error: 'Conversation not found.' }, 404);
        priorMessages = details.messages.slice(-40).map((m) => ({
          role: m.role === 'user' ? 'user' : 'assistant',
          content: m.content,
        }));
        isNewFirstMsg = details.messages.length === 0;
      } else {
        const conv = await createConversation(db, auth, {
          workspaceId,
          title: prompt.slice(0, 60) || 'New Session',
          orchestrationMode: mode,
          activeAgentId: typeof body['selectedAgentId'] === 'number' ? body['selectedAgentId'] : null,
        });
        conversationId = conv.id;
        isNewFirstMsg = true;
      }

      if (shouldSaveUserMsg) {
        await createMessageDoc(db, auth, {
          conversationId,
          role: 'user',
          content: prompt,
        });
      }
      await updateConversationMeta(db, auth, conversationId, {
        ...(isNewFirstMsg
          ? { title: prompt.replace(/\s+/g, ' ').trim().slice(0, 60) || 'New Session' }
          : {}),
      });

      // Rank relevant memories & docs locally
      const activeMems = allMemories.filter(
        (m) =>
          m.isActive &&
          (m.scope === 'universal' || m.scope === workspace.mode || m.workspaceId === workspaceId || m.workspaceId === null)
      );
      const pinned = activeMems.filter((m) => m.isPinned);
      const unpinned = activeMems
        .filter((m) => !m.isPinned)
        .sort((a, b) => scoreLocalRelevance(prompt, `${b.title} ${b.content}`) - scoreLocalRelevance(prompt, `${a.title} ${a.content}`))
        .slice(0, Math.max(4, 24 - pinned.length));
      const rankedMems = [...pinned, ...unpinned].slice(0, Math.max(24, pinned.length));
      const rankedDocs = allDocs
        .sort((a, b) => scoreLocalRelevance(prompt, `${b.title} ${b.summary}`) - scoreLocalRelevance(prompt, `${a.title} ${a.summary}`))
        .slice(0, 8);

      const serverRes = await rawServerFetch(auth, workspaceAccessToken, '/api/chat/stream', {
        method: 'POST',
        signal: init.signal,
        body: JSON.stringify({
          ...body,
          conversationId,
          dailyTokenLimit: profile.dailyTokenLimit,
          usageTodayTokens: usageSummary.todayTokens,
          workspace,
          agents: enabledAgents,
          history: priorMessages,
          memories: rankedMems.map((m) => ({
            scope: m.scope,
            category: m.category,
            title: m.title,
            content: m.content,
          })),
          documents: rankedDocs.map((d) => ({
            title: d.title,
            docType: d.docType,
            summary: d.summary,
            content: d.content.slice(0, 1200),
          })),
        }),
      });

      if (!serverRes.ok || !serverRes.body) return serverRes;

      const convIdFinal = conversationId;
      const wsMode = workspace.mode;
      let activeReader: ReadableStreamDefaultReader<Uint8Array> | null = null;
      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          const reader = serverRes.body!.getReader();
          activeReader = reader;
          const decoder = new TextDecoder();
          const encoder = new TextEncoder();
          let buffer = '';
          let lastAssistantText = '';
          let lastLaunchTarget: LaunchTarget | null = null;

          const processEvent = async (evt: Record<string, unknown>) => {
            const type = evt['type'];
            if (type === 'launch_target' && evt['target'] && typeof evt['target'] === 'object') {
              lastLaunchTarget = evt['target'] as LaunchTarget;
            } else if (type === 'agent_done') {
              const content = String(evt['content'] ?? '');
              const agentId = Number(evt['agentId'] ?? 0);
              const agentName = String(evt['agentName'] ?? 'Agent');
              const latencyMs = Number(evt['latencyMs'] ?? 0);
              const totalTokens = Number(evt['totalTokens'] ?? 0);
              const modelId = String(evt['modelId'] ?? 'gemini-helium');
              const execMode = String(evt['executionMode'] ?? mode);
              lastAssistantText = content;
              try {
                await Promise.all([
                  createMessageDoc(db, auth, {
                    conversationId: convIdFinal,
                    agentId: agentId || null,
                    role: 'assistant',
                    content,
                    modelUsed: modelId,
                    metadata: {
                      executionMode: execMode,
                      agentName,
                      ...(body['voiceMode'] ? { voiceCall: true } : {}),
                      ...(lastLaunchTarget ? { launchTarget: lastLaunchTarget } : {}),
                    },
                  }),
                  createAgentRunDoc(db, auth, {
                    workspaceId,
                    conversationId: convIdFinal,
                    agentId: agentId || enabledAgents[0].id,
                    agentName,
                    executionMode: execMode,
                    status: 'completed',
                    inputSummary: prompt.slice(0, 300),
                    outputSummary: content.slice(0, 500),
                    modelId,
                    latencyMs,
                    tokenEstimate: totalTokens,
                  }),
                  recordUsageEvent(db, auth, {
                    workspaceId,
                    agentId: agentId || null,
                    provider: 'gemini',
                    modelId,
                    eventType: execMode === 'single' ? 'chat' : 'orchestration',
                    inputTokens: Number(evt['inputTokens'] ?? Math.round(totalTokens * 0.6)),
                    outputTokens: Number(evt['outputTokens'] ?? Math.round(totalTokens * 0.4)),
                    totalTokens,
                    latencyMs,
                    status: 'success',
                  }),
                ]);
              } catch (persistErr) {
                console.warn('Firestore persist after agent_done failed:', persistErr);
              }
            } else if (type === 'approval_created' && evt['approval'] && typeof evt['approval'] === 'object') {
              try {
                const rawAp = evt['approval'] as Record<string, unknown>;
                const savedAp = await createApprovalDoc(db, auth, {
                  workspaceId,
                  agentId: typeof rawAp['agentId'] === 'number' ? rawAp['agentId'] : null,
                  actionType: String(rawAp['actionType'] ?? 'external_action'),
                  title: String(rawAp['title'] ?? 'Approval requested'),
                  description: String(rawAp['description'] ?? ''),
                  payload: (rawAp['payload'] as Record<string, unknown>) ?? {},
                  riskLevel:
                    rawAp['riskLevel'] === 'high' || rawAp['riskLevel'] === 'low'
                      ? rawAp['riskLevel']
                      : 'medium',
                });
                evt['approval'] = savedAp;
              } catch (e) {
                console.warn('Failed to persist approval:', e);
              }
            } else if (type === 'action_executed' && evt['actionType'] === 'task_created') {
              try {
                const createdTask = await createTask(db, auth, {
                  workspaceId,
                  assignedAgentId:
                    typeof evt['agentId'] === 'number' ? evt['agentId'] : enabledAgents[0].id,
                  sourceConversationId: convIdFinal,
                  title: String(evt['taskTitle'] ?? evt['summary'] ?? 'Task').replace(/^Added task:\s*"?|"$/g, ''),
                  description: String(evt['taskDescription'] ?? 'Created from chat.'),
                  status: 'todo',
                  priority: 'medium',
                  tags: [meetupContext ? 'meetup' : body['voiceMode'] ? 'voice' : 'chat'],
                });
                evt['taskId'] = createdTask.id;
              } catch (e) {
                console.warn('Failed to persist auto task:', e);
              }
            } else if (type === 'usage_event' && evt['usage']) {
              const u = evt['usage'] as Record<string, unknown>;
              void recordUsageEvent(db, auth, {
                workspaceId,
                agentId: typeof u['agentId'] === 'number' ? u['agentId'] : null,
                provider: String(u['provider'] ?? 'gemini'),
                modelId: String(u['modelId'] ?? 'gemini-3.5-flash-lite'),
                eventType: String(u['eventType'] ?? 'orchestration'),
                inputTokens: Number(u['inputTokens'] ?? 0),
                outputTokens: Number(u['outputTokens'] ?? 0),
                totalTokens: Number(u['totalTokens'] ?? 0),
                latencyMs: Number(u['latencyMs'] ?? 0),
                status: 'success',
              }).catch(() => {});
            } else if (type === 'done' && shouldSaveUserMsg && lastAssistantText) {
              // Lightweight background auto-memory capture check
              const signal = /\b(i am|i'm|my name|i prefer|always|never|remember|my goal|i work|i live|my project|deadline|i want to|i use|i like|favorite)\b/i;
              if (signal.test(prompt)) {
                void rawServerFetch(auth, workspaceAccessToken, `/api/conversations/${convIdFinal}/extract-memory`, {
                  method: 'POST',
                  body: JSON.stringify({
                    workspaceId,
                    workspaceMode: wsMode,
                    transcript: `User: ${prompt}\nAssistant: ${lastAssistantText}`,
                    maxItems: 2,
                    existingTitles: allMemories.slice(0, 100).map((m) => m.title.toLowerCase()),
                  }),
                })
                  .then((r) => (r.ok ? r.json() : null))
                  .then(async (d) => {
                    if (d && Array.isArray(d.items)) {
                      for (const item of d.items.slice(0, 2)) {
                        await createMemory(db, auth, {
                          workspaceId: item.scope === 'universal' ? null : workspaceId,
                          scope: item.scope,
                          category: item.category,
                          title: item.title,
                          content: item.content,
                          source: 'conversation',
                          confidence: 90,
                        });
                      }
                    }
                  })
                  .catch(() => {});
              }
            }
          };

          try {
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });
              const chunks = buffer.split('\n\n');
              buffer = chunks.pop() ?? '';
              for (const chunk of chunks) {
                const line = chunk.trim();
                if (!line.startsWith('data:')) {
                  controller.enqueue(encoder.encode(`${chunk}\n\n`));
                  continue;
                }
                const payloadStr = line.slice(5).trim();
                try {
                  const evt = JSON.parse(payloadStr) as Record<string, unknown>;
                  await processEvent(evt);
                  if (evt['type'] === 'usage_event') continue;
                  controller.enqueue(encoder.encode(`data: ${JSON.stringify(evt)}\n\n`));
                } catch {
                  controller.enqueue(encoder.encode(`${chunk}\n\n`));
                }
              }
            }
            controller.close();
          } catch (err) {
            if (init.signal?.aborted || (err as Error)?.name === 'AbortError') {
              try {
                controller.close();
              } catch {
                // already closed
              }
              return;
            }
            controller.error(err);
          } finally {
            activeReader = null;
          }
        },
        cancel() {
          activeReader?.cancel().catch(() => {});
          activeReader = null;
        },
      });

      return new Response(stream, {
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
        },
      });
    }

    // ---- Meetup Router ----
    if (path === '/api/meetup/route' && method === 'POST') {
      const body = parseJsonBody(init.body);
      const enabled = (await listAgents(db, auth)).filter((a) => a.isEnabled);
      const res = await rawServerFetch(auth, workspaceAccessToken, path, {
        method: 'POST',
        body: JSON.stringify({ ...body, agents: enabled }),
      });
      if (!res.ok) return res;
      const data = await res.json();
      if (data.usageEvent) {
        void recordUsageEvent(db, auth, {
          ...data.usageEvent,
          workspaceId: Number(body['workspaceId']) || null,
          status: 'success',
        }).catch(() => {});
      }
      return jsonResponse(data);
    }

    // ---- Agent Runs ----
    if (path === '/api/agent-runs' && method === 'GET') {
      return jsonResponse({ runs: await listAgentRuns(db, auth) });
    }

    // ---- Tasks ----
    if (path === '/api/tasks' && method === 'GET') {
      const wsId = parseNumId(url.searchParams.get('workspaceId'));
      return jsonResponse({ tasks: await listTasks(db, auth, wsId) });
    }
    if (path === '/api/tasks' && method === 'POST') {
      const body = parseJsonBody(init.body);
      const created = await createTask(db, auth, body);
      return jsonResponse({ task: created }, 201);
    }
    const taskMatch = path.match(/^\/api\/tasks\/(\d+)$/);
    if (taskMatch) {
      const id = parseNumId(taskMatch[1]);
      if (!id) return jsonResponse({ error: 'Invalid task ID.' }, 400);
      if (method === 'PATCH') {
        const updated = await updateTask(db, auth, id, parseJsonBody(init.body));
        if (!updated) return jsonResponse({ error: 'Task not found.' }, 404);
        return jsonResponse({ task: updated });
      }
      if (method === 'DELETE') {
        await deleteTask(db, auth, id);
        return jsonResponse({ deleted: true });
      }
    }

    // ---- Memories ----
    if (path === '/api/memories' && method === 'GET') {
      return jsonResponse({ memories: await listMemories(db, auth) });
    }
    if (path === '/api/memories' && method === 'POST') {
      const created = await createMemory(db, auth, parseJsonBody(init.body));
      return jsonResponse({ memory: created }, 201);
    }
    const memMatch = path.match(/^\/api\/memories\/(\d+)$/);
    if (memMatch) {
      const id = parseNumId(memMatch[1]);
      if (!id) return jsonResponse({ error: 'Invalid memory ID.' }, 400);
      if (method === 'PATCH') {
        const updated = await updateMemory(db, auth, id, parseJsonBody(init.body));
        if (!updated) return jsonResponse({ error: 'Memory not found.' }, 404);
        return jsonResponse({ memory: updated });
      }
      if (method === 'DELETE') {
        await deleteMemory(db, auth, id);
        return jsonResponse({ deleted: true });
      }
    }

    // ---- Documents ----
    if (path === '/api/documents' && method === 'GET') {
      const wsId = parseNumId(url.searchParams.get('workspaceId'));
      return jsonResponse({ documents: await listDocuments(db, auth, wsId) });
    }
    if (path === '/api/documents' && method === 'POST') {
      const created = await createDocument(db, auth, parseJsonBody(init.body));
      return jsonResponse({ document: created }, 201);
    }
    const docMatch = path.match(/^\/api\/documents\/(\d+)$/);
    if (docMatch) {
      const id = parseNumId(docMatch[1]);
      if (!id) return jsonResponse({ error: 'Invalid document ID.' }, 400);
      if (method === 'PATCH') {
        const updated = await updateDocument(db, auth, id, parseJsonBody(init.body));
        if (!updated) return jsonResponse({ error: 'Document not found.' }, 404);
        return jsonResponse({ document: updated });
      }
      if (method === 'DELETE') {
        await deleteDocument(db, auth, id);
        return jsonResponse({ deleted: true });
      }
    }

    // ---- Approvals ----
    if (path === '/api/approvals' && method === 'GET') {
      return jsonResponse({ approvals: await listApprovals(db, auth) });
    }
    const apMatch = path.match(/^\/api\/approvals\/(\d+)\/decide$/);
    if (apMatch && method === 'POST') {
      const id = parseNumId(apMatch[1]);
      if (!id) return jsonResponse({ error: 'Invalid approval ID.' }, 400);
      const body = parseJsonBody(init.body);
      const decision = body['decision'] === 'approved' ? 'approved' : 'rejected';
      const updated = await decideApproval(
        db,
        auth,
        id,
        decision,
        typeof body['note'] === 'string' ? body['note'] : null
      );
      if (!updated) return jsonResponse({ error: 'Approval record not found.' }, 404);
      return jsonResponse({ approval: updated });
    }

    // ---- Automations ----
    if (path === '/api/automations' && method === 'GET') {
      return jsonResponse({ automations: await listAutomations(db, auth) });
    }
    if (path === '/api/automations' && method === 'POST') {
      const created = await createAutomation(db, auth, parseJsonBody(init.body));
      return jsonResponse({ automation: created }, 201);
    }
    const autoMatch = path.match(/^\/api\/automations\/(\d+)$/);
    if (autoMatch) {
      const id = parseNumId(autoMatch[1]);
      if (!id) return jsonResponse({ error: 'Invalid automation ID.' }, 400);
      if (method === 'PATCH') {
        const updated = await updateAutomation(db, auth, id, parseJsonBody(init.body));
        if (!updated) return jsonResponse({ error: 'Automation not found.' }, 404);
        return jsonResponse({ automation: updated });
      }
      if (method === 'DELETE') {
        await deleteAutomation(db, auth, id);
        return jsonResponse({ deleted: true });
      }
    }

    // ---- Usage ----
    if (path === '/api/usage' && method === 'GET') {
      return jsonResponse(await getUsageSummary(db, auth));
    }

    // ---- Integrations list ----
    if (path === '/api/integrations' && method === 'GET') {
      const [boot, srvRes] = await Promise.all([
        bootstrapUserData(db, auth),
        rawServerFetch(auth, workspaceAccessToken, '/api/models').catch(() => null),
      ]);
      let integrationStatuses: Record<string, { status: string; configuredInEnv: boolean }> = {};
      if (srvRes && srvRes.ok) {
        const d = await srvRes.json().catch(() => ({}));
        if (d.integrationStatuses && typeof d.integrationStatuses === 'object') {
          integrationStatuses = d.integrationStatuses;
        }
      }
      return jsonResponse({
        integrations: enrichIntegrations(boot.integrations, integrationStatuses),
      });
    }

    // ---- Approval-gated Gmail send & Calendar create ----
    if (path === '/api/integrations/gmail/send' && method === 'POST') {
      const body = parseJsonBody(init.body);
      const approvalId = parseNumId(String(body['approvalId'] ?? ''));
      if (!approvalId) return jsonResponse({ error: 'Missing approval ID.' }, 400);
      const approval = await getApprovalById(db, auth, approvalId);
      if (!approval || approval.status !== 'approved') {
        return jsonResponse(
          { error: 'Explicit approved permission record required before sending email.' },
          403
        );
      }
      const res = await rawServerFetch(auth, workspaceAccessToken, path, init);
      if (res.ok) {
        await markApprovalExecuted(db, auth, approvalId);
      }
      return res;
    }
    if (path === '/api/integrations/calendar/events' && method === 'POST') {
      const body = parseJsonBody(init.body);
      const approvalId = parseNumId(String(body['approvalId'] ?? ''));
      if (!approvalId) return jsonResponse({ error: 'Missing approval ID.' }, 400);
      const approval = await getApprovalById(db, auth, approvalId);
      if (!approval || approval.status !== 'approved') {
        return jsonResponse(
          { error: 'Explicit approved permission record required before creating event.' },
          403
        );
      }
      const res = await rawServerFetch(auth, workspaceAccessToken, path, init);
      if (res.ok) {
        await markApprovalExecuted(db, auth, approvalId);
      }
      return res;
    }

    // ---- Gmail Manager ----
    if (path === '/api/gmail-manager/config' && method === 'GET') {
      const config = await getGmailManagerConfig(db, auth);
      return jsonResponse({ config });
    }
    if (path === '/api/gmail-manager/config' && method === 'PUT') {
      const body = parseJsonBody(init.body);
      const current = await getGmailManagerConfig(db, auth);
      const formatChanged =
        (body['format'] === 'sheet' || body['format'] === 'doc') && body['format'] !== current.format;
      const next = await saveGmailManagerConfig(db, auth, {
        ...current,
        ...(typeof body['enabled'] === 'boolean' ? { enabled: body['enabled'] } : {}),
        ...(body['format'] === 'sheet' || body['format'] === 'doc' ? { format: body['format'] } : {}),
        ...(typeof body['fileName'] === 'string' && body['fileName'].trim()
          ? { fileName: body['fileName'].trim().slice(0, 120) }
          : {}),
        ...(Array.isArray(body['scheduleTimes']) ? { scheduleTimes: body['scheduleTimes'] as string[] } : {}),
        ...(typeof body['timezone'] === 'string' ? { timezone: body['timezone'] } : {}),
        ...(typeof body['createGoogleTaskReminder'] === 'boolean'
          ? { createGoogleTaskReminder: body['createGoogleTaskReminder'] }
          : {}),
        fileId: formatChanged ? null : current.fileId,
        fileUrl: formatChanged ? null : current.fileUrl,
      });
      return jsonResponse({ config: next });
    }
    if (
      path === '/api/gmail-manager/run' ||
      path === '/api/gmail-manager/rows' ||
      path.startsWith('/api/gmail-manager/rows/') ||
      path === '/api/gmail-manager/file'
    ) {
      const currentConfig = await getGmailManagerConfig(db, auth);
      const body = parseJsonBody(init.body);
      const res = await rawServerFetch(auth, workspaceAccessToken, path, {
        ...init,
        body: method === 'DELETE' ? JSON.stringify({ currentConfig }) : JSON.stringify({ ...body, currentConfig }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.config) {
        await saveGmailManagerConfig(db, auth, data.config);
        if (data.reminderTask && typeof data.reminderTask === 'object') {
          const t = await createTask(db, auth, data.reminderTask).catch(() => null);
          if (t) data.inAppTaskId = t.id;
        }
      }
      return jsonResponse(data, res.status);
    }

    // ---- Leela Companion ----
    if (path === '/api/leela/history' && method === 'GET') {
      const wsId = parseNumId(url.searchParams.get('workspaceId'));
      if (!wsId) return jsonResponse({ error: 'Valid workspaceId is required.' }, 400);
      const conv = await getOrCreateLeelaConversation(db, auth, wsId);
      const details = await getConversationDetails(db, auth, conv.id);
      return jsonResponse({
        conversationId: conv.id,
        messages: (details?.messages ?? []).slice(-60).map(mapServerLeelaRow),
      });
    }
    if (path === '/api/leela/history' && method === 'DELETE') {
      const wsId = parseNumId(url.searchParams.get('workspaceId'));
      if (!wsId) return jsonResponse({ error: 'Valid workspaceId is required.' }, 400);
      await clearLeelaConversationMessages(db, auth, wsId);
      return jsonResponse({ ok: true });
    }
    if (path === '/api/leela/chat' && method === 'POST') {
      const body = parseJsonBody(init.body);
      const wsId = Number(body['workspaceId']);
      if (!Number.isInteger(wsId) || wsId <= 0) {
        return jsonResponse({ error: 'Valid workspaceId is required.' }, 400);
      }
      const [profile, conv] = await Promise.all([
        ensureUserProfile(db, auth),
        getOrCreateLeelaConversation(db, auth, wsId),
      ]);
      const details = await getConversationDetails(db, auth, conv.id);
      const priorMsgs = (details?.messages ?? []).slice(body['voiceMode'] ? -16 : -28);

      const savedUser = await createMessageDoc(db, auth, {
        conversationId: conv.id,
        role: 'user',
        content: String(body['text'] ?? ''),
        metadata: body['userSticker']
          ? { sticker: body['userSticker'], source: body['voiceMode'] ? 'leela_call' : 'leela' }
          : { source: body['voiceMode'] ? 'leela_call' : 'leela' },
      });

      const res = await rawServerFetch(auth, workspaceAccessToken, path, {
        method: 'POST',
        signal: init.signal,
        body: JSON.stringify({
          ...body,
          displayName: profile.displayName,
          history: priorMsgs.map((m) => ({
            role: m.role === 'user' ? 'user' : 'assistant',
            content: m.content,
          })),
        }),
      });
      if (!res.ok) return res;
      if (init.signal?.aborted) {
        return jsonResponse({ aborted: true }, 499);
      }
      const data = await res.json();
      if (init.signal?.aborted) {
        return jsonResponse({ aborted: true }, 499);
      }

      const launchTarget =
        data.launchTarget && typeof data.launchTarget === 'object'
          ? (data.launchTarget as LaunchTarget)
          : undefined;
      const savedReply = await createMessageDoc(db, auth, {
        conversationId: conv.id,
        role: 'assistant',
        content: String(data.reply ?? ''),
        modelUsed: String(data.modelId ?? 'gemini-3.5-flash-lite'),
        metadata: {
          source: 'leela',
          emotion: data.emotion ?? 'caring',
          sticker: data.sticker ?? 'caring',
          ...(launchTarget ? { launchTarget } : {}),
        },
      });
      await updateConversationMeta(db, auth, conv.id, {});
      if (data.usageEvent) {
        void recordUsageEvent(db, auth, {
          ...data.usageEvent,
          workspaceId: wsId,
          status: 'success',
        }).catch(() => {});
      }

      return jsonResponse({
        conversationId: conv.id,
        userMessage: mapServerLeelaRow(savedUser),
        replyMessage: mapServerLeelaRow(savedReply),
        ...(launchTarget ? { launchTarget } : {}),
      });
    }
    if (path === '/api/leela/tts' && method === 'POST') {
      const body = parseJsonBody(init.body);
      const res = await rawServerFetch(auth, workspaceAccessToken, path, init);
      if (!res.ok) return res;
      const data = await res.json();
      if (data.usageEvent) {
        void recordUsageEvent(db, auth, {
          ...data.usageEvent,
          workspaceId: Number(body['workspaceId']) || null,
          status: 'success',
        }).catch(() => {});
      }
      return jsonResponse(data);
    }

    // ---- Default: stateless backend proxy (public APIs, Google Workspace read-only) ----
    return await rawServerFetch(auth, workspaceAccessToken, input, init);
  } catch (err) {
    console.error('Firestore API adapter error:', err);
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Database request failed.' },
      500
    );
  }
}

export type _UnusedAgentDTO = AgentDTO;
