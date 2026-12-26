import type { Auth } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { BUILT_IN_AGENTS } from '../shared/builtInAgents.ts';
import { INTEGRATION_CATALOG } from '../shared/integrationCatalog.ts';
import { normalizeGmailManagerConfig, type GmailManagerConfig } from '../shared/gmailManager.ts';
import type {
  AgentDTO,
  AgentRunDTO,
  ApprovalDTO,
  AutomationDTO,
  ConversationDTO,
  DocumentDTO,
  IntegrationDTO,
  MemoryDTO,
  MessageDTO,
  OrchestrationMode,
  ProfileDTO,
  TaskDTO,
  UsageSummaryDTO,
  WorkspaceDTO,
} from '../shared/types.ts';
import { handleFirestoreError, OperationType } from './firestoreError.ts';

let _idSeed = 0;
export function nextNumericId(): number {
  const now = Date.now();
  _idSeed = (_idSeed + 1) % 1000;
  // Positive safe integer (< Number.MAX_SAFE_INTEGER = 9e15; Date.now()*1000 is ~1.8e15)
  return now * 1000 + _idSeed;
}

function toIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string' && val.length > 0) return val;
  return new Date().toISOString();
}

function toOptIso(val: unknown): string | null {
  if (val === null || val === undefined || val === '') return null;
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string') return val;
  return null;
}

function clip(val: unknown, max: number, fallback = ''): string {
  const s = typeof val === 'string' ? val : fallback;
  return s.length > max ? s.slice(0, max) : s;
}

function clipList(val: unknown, max: number): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .filter((x): x is string => typeof x === 'string' && x.length > 0)
    .slice(0, max);
}

function sanitizeSlug(raw: string, fallback: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  return cleaned || fallback;
}

function userCol(db: Firestore, uid: string, name: string) {
  return collection(db, 'users', uid, name);
}

function userDoc(db: Firestore, uid: string, name: string, id: number | string) {
  return doc(db, 'users', uid, name, String(id));
}

function mapProfile(data: Record<string, unknown>): ProfileDTO {
  return {
    id: Number(data['id'] ?? 1),
    uid: String(data['uid'] ?? ''),
    email: String(data['email'] ?? ''),
    displayName: String(data['displayName'] ?? 'Operator'),
    avatarUrl: typeof data['avatarUrl'] === 'string' ? data['avatarUrl'] : null,
    role: String(data['role'] ?? 'owner'),
    defaultWorkspaceMode: data['defaultWorkspaceMode'] === 'personal' ? 'personal' : 'business',
    dailyTokenLimit: Number(data['dailyTokenLimit'] ?? 150000),
    timezone: String(data['timezone'] ?? 'UTC'),
    preferences:
      data['preferences'] && typeof data['preferences'] === 'object'
        ? (data['preferences'] as Record<string, unknown>)
        : {},
  };
}

function mapWorkspace(data: Record<string, unknown>): WorkspaceDTO {
  return {
    id: Number(data['id']),
    name: String(data['name'] ?? ''),
    slug: String(data['slug'] ?? ''),
    mode: data['mode'] === 'personal' ? 'personal' : 'business',
    description: String(data['description'] ?? ''),
    defaultModel: String(data['defaultModel'] ?? 'gemini-helium'),
    settings:
      data['settings'] && typeof data['settings'] === 'object'
        ? (data['settings'] as Record<string, unknown>)
        : {},
    createdAt: toIso(data['createdAt']),
    updatedAt: toIso(data['updatedAt']),
  };
}

function mapAgent(data: Record<string, unknown>): AgentDTO {
  return {
    id: Number(data['id']),
    workspaceId: typeof data['workspaceId'] === 'number' ? data['workspaceId'] : null,
    slug: String(data['slug'] ?? ''),
    name: String(data['name'] ?? ''),
    roleTitle: String(data['roleTitle'] ?? ''),
    specialty: String(data['specialty'] ?? ''),
    category: String(data['category'] ?? 'operations'),
    systemInstruction: String(data['systemInstruction'] ?? ''),
    provider: data['provider'] === 'openrouter' ? 'openrouter' : 'gemini',
    modelId: String(data['modelId'] ?? 'gemini-helium'),
    thinkingLevel: (['minimal', 'low', 'medium', 'high'].includes(String(data['thinkingLevel']))
      ? data['thinkingLevel']
      : 'medium') as AgentDTO['thinkingLevel'],
    toolPermissions: clipList(data['toolPermissions'], 20),
    requiresApprovalFor: clipList(data['requiresApprovalFor'], 20),
    maxSteps: Number(data['maxSteps'] ?? 4),
    isBuiltIn: Boolean(data['isBuiltIn']),
    isEnabled: data['isEnabled'] !== false,
  };
}

function mapConversation(data: Record<string, unknown>): ConversationDTO {
  return {
    id: Number(data['id']),
    workspaceId: Number(data['workspaceId']),
    title: String(data['title'] ?? 'New Session'),
    orchestrationMode: (['single', 'sequential', 'parallel', 'auto'].includes(
      String(data['orchestrationMode'])
    )
      ? data['orchestrationMode']
      : 'auto') as OrchestrationMode,
    activeAgentId: typeof data['activeAgentId'] === 'number' ? data['activeAgentId'] : null,
    lastMessageAt: toIso(data['lastMessageAt']),
    createdAt: toIso(data['createdAt']),
  };
}

function mapMessage(data: Record<string, unknown>): MessageDTO {
  return {
    id: Number(data['id']),
    conversationId: Number(data['conversationId']),
    agentId: typeof data['agentId'] === 'number' ? data['agentId'] : null,
    role: (['user', 'assistant', 'system', 'orchestrator'].includes(String(data['role']))
      ? data['role']
      : 'assistant') as MessageDTO['role'],
    content: String(data['content'] ?? ''),
    modelUsed: typeof data['modelUsed'] === 'string' ? data['modelUsed'] : null,
    metadata:
      data['metadata'] && typeof data['metadata'] === 'object'
        ? (data['metadata'] as Record<string, unknown>)
        : {},
    createdAt: toIso(data['createdAt']),
  };
}

function mapAgentRun(data: Record<string, unknown>): AgentRunDTO {
  return {
    id: Number(data['id']),
    workspaceId: Number(data['workspaceId']),
    conversationId: typeof data['conversationId'] === 'number' ? data['conversationId'] : null,
    parentRunId: typeof data['parentRunId'] === 'number' ? data['parentRunId'] : null,
    agentId: Number(data['agentId']),
    agentName: typeof data['agentName'] === 'string' ? data['agentName'] : undefined,
    executionMode: String(data['executionMode'] ?? 'single'),
    depth: Number(data['depth'] ?? 0),
    status: String(data['status'] ?? 'completed'),
    inputSummary: String(data['inputSummary'] ?? ''),
    outputSummary: String(data['outputSummary'] ?? ''),
    modelId: String(data['modelId'] ?? 'gemini-helium'),
    latencyMs: Number(data['latencyMs'] ?? 0),
    tokenEstimate: Number(data['tokenEstimate'] ?? 0),
    errorMessage: typeof data['errorMessage'] === 'string' ? data['errorMessage'] : null,
    startedAt: toOptIso(data['startedAt']),
    completedAt: toOptIso(data['completedAt']),
    createdAt: toIso(data['createdAt']),
  };
}

function mapTask(data: Record<string, unknown>): TaskDTO {
  return {
    id: Number(data['id']),
    workspaceId: Number(data['workspaceId']),
    assignedAgentId: typeof data['assignedAgentId'] === 'number' ? data['assignedAgentId'] : null,
    sourceConversationId:
      typeof data['sourceConversationId'] === 'number' ? data['sourceConversationId'] : null,
    title: String(data['title'] ?? ''),
    description: String(data['description'] ?? ''),
    status: (['todo', 'in_progress', 'blocked', 'completed'].includes(String(data['status']))
      ? data['status']
      : 'todo') as TaskDTO['status'],
    priority: (['low', 'medium', 'high', 'urgent'].includes(String(data['priority']))
      ? data['priority']
      : 'medium') as TaskDTO['priority'],
    dueDate: typeof data['dueDate'] === 'string' ? data['dueDate'] : null,
    tags: clipList(data['tags'], 10),
    resultSummary: typeof data['resultSummary'] === 'string' ? data['resultSummary'] : null,
    createdAt: toIso(data['createdAt']),
    updatedAt: toIso(data['updatedAt']),
  };
}

function mapMemory(data: Record<string, unknown>): MemoryDTO {
  return {
    id: Number(data['id']),
    workspaceId: typeof data['workspaceId'] === 'number' ? data['workspaceId'] : null,
    scope: (['universal', 'personal', 'business', 'agent'].includes(String(data['scope']))
      ? data['scope']
      : 'universal') as MemoryDTO['scope'],
    category: (['preference', 'fact', 'decision', 'goal', 'constraint', 'workflow'].includes(
      String(data['category'])
    )
      ? data['category']
      : 'fact') as MemoryDTO['category'],
    title: String(data['title'] ?? ''),
    content: String(data['content'] ?? ''),
    source: (['manual', 'conversation', 'document'].includes(String(data['source']))
      ? data['source']
      : 'manual') as MemoryDTO['source'],
    confidence: Number(data['confidence'] ?? 100),
    isPinned: Boolean(data['isPinned']),
    isActive: data['isActive'] !== false,
    createdAt: toIso(data['createdAt']),
    updatedAt: toIso(data['updatedAt']),
  };
}

function mapDocument(data: Record<string, unknown>): DocumentDTO {
  return {
    id: Number(data['id']),
    workspaceId: Number(data['workspaceId']),
    title: String(data['title'] ?? ''),
    docType: (['note', 'sop', 'brief', 'reference', 'transcript'].includes(String(data['docType']))
      ? data['docType']
      : 'note') as DocumentDTO['docType'],
    content: String(data['content'] ?? ''),
    summary: String(data['summary'] ?? ''),
    wordCount: Number(data['wordCount'] ?? 0),
    tags: clipList(data['tags'], 10),
    createdAt: toIso(data['createdAt']),
    updatedAt: toIso(data['updatedAt']),
  };
}

function mapIntegration(data: Record<string, unknown>): IntegrationDTO {
  return {
    id: Number(data['id']),
    provider: String(data['provider']) as IntegrationDTO['provider'],
    displayName: String(data['displayName'] ?? ''),
    status: (['not_configured', 'connected', 'error', 'disconnected'].includes(
      String(data['status'])
    )
      ? data['status']
      : 'not_configured') as IntegrationDTO['status'],
    scopes: clipList(data['scopes'], 20),
    accountEmail: typeof data['accountEmail'] === 'string' ? data['accountEmail'] : null,
    config:
      data['config'] && typeof data['config'] === 'object'
        ? (data['config'] as Record<string, unknown>)
        : {},
    lastSyncAt: toOptIso(data['lastSyncAt']),
  };
}

function mapApproval(data: Record<string, unknown>): ApprovalDTO {
  return {
    id: Number(data['id']),
    workspaceId: Number(data['workspaceId']),
    agentId: typeof data['agentId'] === 'number' ? data['agentId'] : null,
    agentRunId: typeof data['agentRunId'] === 'number' ? data['agentRunId'] : null,
    actionType: String(data['actionType'] ?? ''),
    title: String(data['title'] ?? ''),
    description: String(data['description'] ?? ''),
    payload:
      data['payload'] && typeof data['payload'] === 'object'
        ? (data['payload'] as Record<string, unknown>)
        : {},
    riskLevel: (['low', 'medium', 'high'].includes(String(data['riskLevel']))
      ? data['riskLevel']
      : 'medium') as ApprovalDTO['riskLevel'],
    status: (['pending', 'approved', 'rejected', 'executed'].includes(String(data['status']))
      ? data['status']
      : 'pending') as ApprovalDTO['status'],
    decisionNote: typeof data['decisionNote'] === 'string' ? data['decisionNote'] : null,
    decidedAt: toOptIso(data['decidedAt']),
    executedAt: toOptIso(data['executedAt']),
    createdAt: toIso(data['createdAt']),
  };
}

function mapAutomation(data: Record<string, unknown>): AutomationDTO {
  return {
    id: Number(data['id']),
    workspaceId: Number(data['workspaceId']),
    agentId: typeof data['agentId'] === 'number' ? data['agentId'] : null,
    name: String(data['name'] ?? ''),
    description: String(data['description'] ?? ''),
    triggerType: (['manual', 'daily_brief', 'weekly_review', 'approval_gated'].includes(
      String(data['triggerType'])
    )
      ? data['triggerType']
      : 'manual') as AutomationDTO['triggerType'],
    promptTemplate: String(data['promptTemplate'] ?? ''),
    executionMode: (['single', 'sequential', 'parallel', 'auto'].includes(
      String(data['executionMode'])
    )
      ? data['executionMode']
      : 'auto') as OrchestrationMode,
    requiresApproval: data['requiresApproval'] !== false,
    isEnabled: data['isEnabled'] !== false,
    lastRunAt: toOptIso(data['lastRunAt']),
    createdAt: toIso(data['createdAt']),
  };
}

async function listUserCol(
  db: Firestore,
  auth: Auth,
  uid: string,
  colName: string,
  maxItems = 200
): Promise<Array<Record<string, unknown>>> {
  const path = `users/${uid}/${colName}`;
  try {
    const q = query(
      userCol(db, uid, colName),
      where('ownerUid', '==', uid),
      limit(maxItems)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(auth, err, OperationType.LIST, path);
  }
}

export async function ensureUserProfile(
  db: Firestore,
  auth: Auth
): Promise<ProfileDTO> {
  const user = auth.currentUser;
  if (!user) throw new Error('User must be signed in.');
  const uid = user.uid;
  const profilePath = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return mapProfile(snap.data() as Record<string, unknown>);
    }

    const email = user.email ?? '';
    const displayName = clip(
      (user.displayName?.trim() || email.split('@')[0] || 'Operator'),
      80,
      'Operator'
    );
    const payload = {
      id: 1,
      uid,
      email: clip(email, 254),
      displayName,
      avatarUrl: user.photoURL ? clip(user.photoURL, 600000) : null,
      role: 'owner',
      defaultWorkspaceMode: 'business',
      dailyTokenLimit: 150000,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone?.slice(0, 60) || 'UTC',
      preferences: {},
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    const created = await getDoc(ref);
    return mapProfile(created.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(auth, err, OperationType.WRITE, profilePath);
  }
}

export async function bootstrapUserData(db: Firestore, auth: Auth) {
  const user = auth.currentUser;
  if (!user) throw new Error('User must be signed in.');
  const uid = user.uid;

  // Step 1: Ensure parent /users/{uid} exists FIRST (Master Gate invariant)
  const profile = await ensureUserProfile(db, auth);

  // Step 2: Load existing collections in parallel
  const [wsRaw, agentRaw, intRaw, approvalRaw, usageRaw] = await Promise.all([
    listUserCol(db, auth, uid, 'workspaces', 50),
    listUserCol(db, auth, uid, 'agents', 100),
    listUserCol(db, auth, uid, 'integrations', 100),
    listUserCol(db, auth, uid, 'approvals', 100),
    listUserCol(db, auth, uid, 'usageEvents', 200),
  ]);

  // Step 3: Seed default workspaces if missing
  const wsSlugs = new Set(wsRaw.map((w) => String(w['slug'] ?? '')));
  const batch = writeBatch(db);
  let hasBatchWrites = false;

  if (!wsSlugs.has('business')) {
    const id = nextNumericId();
    const docData = {
      id,
      ownerUid: uid,
      name: 'Business Command',
      slug: 'business',
      mode: 'business',
      description: 'Strategy, execution, client communications, and operational knowledge.',
      defaultModel: 'gemini-helium',
      settings: {},
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    batch.set(userDoc(db, uid, 'workspaces', id), docData);
    wsRaw.push({ ...docData, createdAt: new Date(), updatedAt: new Date() });
    hasBatchWrites = true;
  }

  if (!wsSlugs.has('personal')) {
    const id = nextNumericId();
    const docData = {
      id,
      ownerUid: uid,
      name: 'Personal Studio',
      slug: 'personal',
      mode: 'personal',
      description: 'Personal goals, routines, learning notes, and private planning.',
      defaultModel: 'gemini-helium',
      settings: {},
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    batch.set(userDoc(db, uid, 'workspaces', id), docData);
    wsRaw.push({ ...docData, createdAt: new Date(), updatedAt: new Date() });
    hasBatchWrites = true;
  }

  // Step 4: Seed built-in agents idempotently (strictly missing slugs)
  const agentSlugs = new Set(agentRaw.map((a) => String(a['slug'] ?? '')));
  for (const def of BUILT_IN_AGENTS) {
    if (!agentSlugs.has(def.slug)) {
      const id = nextNumericId();
      const docData = {
        id,
        ownerUid: uid,
        workspaceId: null,
        slug: def.slug,
        name: clip(def.name, 60),
        roleTitle: clip(def.roleTitle, 80),
        specialty: clip(def.specialty, 400),
        category: clip(def.category, 40),
        systemInstruction: clip(def.systemInstruction, 4000),
        provider: 'gemini',
        modelId: def.modelId,
        thinkingLevel: def.thinkingLevel,
        toolPermissions: [...def.toolPermissions].slice(0, 20),
        requiresApprovalFor: [...def.requiresApprovalFor].slice(0, 20),
        maxSteps: def.maxSteps,
        isBuiltIn: true,
        isEnabled: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      batch.set(userDoc(db, uid, 'agents', id), docData);
      agentRaw.push({ ...docData, createdAt: new Date(), updatedAt: new Date() });
      hasBatchWrites = true;
    }
  }

  // Step 5: Seed integrations idempotently (bounded small catalog)
  const intProviders = new Set(intRaw.map((i) => String(i['provider'] ?? '')));
  for (const def of INTEGRATION_CATALOG) {
    if (!intProviders.has(def.provider)) {
      const id = nextNumericId();
      const docData = {
        id,
        ownerUid: uid,
        provider: def.provider,
        displayName: clip(def.displayName, 100),
        status: def.authKind === 'free_api' || def.authKind === 'builtin' ? 'connected' : 'not_configured',
        scopes: [...def.scopes].slice(0, 20),
        accountEmail: null,
        config: {},
        lastSyncAt: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      batch.set(userDoc(db, uid, 'integrations', id), docData);
      intRaw.push({ ...docData, createdAt: new Date(), updatedAt: new Date() });
      hasBatchWrites = true;
    }
  }

  if (hasBatchWrites) {
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(auth, err, OperationType.WRITE, `users/${uid}/bootstrap`);
    }
  }

  const workspaces = wsRaw.map(mapWorkspace).sort((a, b) => a.id - b.id);
  const agents = agentRaw.map(mapAgent).sort((a, b) => Number(a.isBuiltIn) - Number(b.isBuiltIn) || a.id - b.id);
  const integrations = intRaw.map(mapIntegration).sort((a, b) => a.id - b.id);
  const approvals = approvalRaw.map(mapApproval);
  const pendingApprovalsCount = approvals.filter((a) => a.status === 'pending').length;

  const startOfDayMs = new Date().setUTCHours(0, 0, 0, 0);
  let todayTokens = 0;
  let callsToday = 0;
  for (const ev of usageRaw) {
    const ts = new Date(toIso(ev['createdAt'])).getTime();
    if (ts >= startOfDayMs) {
      todayTokens += Number(ev['totalTokens'] ?? 0);
      callsToday += 1;
    }
  }

  return {
    profile,
    workspaces,
    agents,
    integrations,
    pendingApprovalsCount,
    usageToday: {
      totalTokens: todayTokens,
      dailyLimit: profile.dailyTokenLimit,
      calls: callsToday,
    },
  };
}

export async function updateProfileDoc(
  db: Firestore,
  auth: Auth,
  patch: Partial<{
    displayName: string;
    avatarUrl: string | null;
    defaultWorkspaceMode: 'personal' | 'business';
    dailyTokenLimit: number;
    timezone: string;
    preferences: Record<string, unknown>;
  }>
): Promise<ProfileDTO> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in.');
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const updatePayload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.displayName !== undefined) updatePayload['displayName'] = clip(patch.displayName.trim(), 80, 'Operator');
    if (patch.avatarUrl !== undefined) updatePayload['avatarUrl'] = patch.avatarUrl ? clip(patch.avatarUrl, 600000) : null;
    if (patch.defaultWorkspaceMode !== undefined) updatePayload['defaultWorkspaceMode'] = patch.defaultWorkspaceMode;
    if (patch.dailyTokenLimit !== undefined) updatePayload['dailyTokenLimit'] = Math.max(1000, Math.min(5000000, Math.round(patch.dailyTokenLimit)));
    if (patch.timezone !== undefined) updatePayload['timezone'] = clip(patch.timezone.trim(), 60, 'UTC');
    if (patch.preferences !== undefined) updatePayload['preferences'] = patch.preferences;
    await updateDoc(ref, updatePayload);
    const snap = await getDoc(ref);
    return mapProfile(snap.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(auth, err, OperationType.UPDATE, path);
  }
}

export async function listWorkspaces(db: Firestore, auth: Auth): Promise<WorkspaceDTO[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const raw = await listUserCol(db, auth, uid, 'workspaces', 50);
  return raw.map(mapWorkspace).sort((a, b) => a.id - b.id);
}

export async function createWorkspace(
  db: Firestore,
  auth: Auth,
  input: { name: string; mode: 'personal' | 'business'; description?: string; defaultModel?: string }
): Promise<WorkspaceDTO> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in.');
  const id = nextNumericId();
  const slug = `${sanitizeSlug(input.name, 'workspace')}-${Date.now().toString(36).slice(-4)}`;
  const path = `users/${uid}/workspaces/${id}`;
  try {
    await setDoc(userDoc(db, uid, 'workspaces', id), {
      id,
      ownerUid: uid,
      name: clip(input.name.trim(), 80, 'Workspace'),
      slug,
      mode: input.mode,
      description: clip(input.description ?? '', 400),
      defaultModel: clip(input.defaultModel ?? 'gemini-helium', 120),
      settings: {},
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const snap = await getDoc(userDoc(db, uid, 'workspaces', id));
    return mapWorkspace(snap.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(auth, err, OperationType.CREATE, path);
  }
}

export async function updateWorkspace(
  db: Firestore,
  auth: Auth,
  id: number,
  patch: Partial<{ name: string; mode: 'personal' | 'business'; description: string; defaultModel: string }>
): Promise<WorkspaceDTO | null> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in.');
  const path = `users/${uid}/workspaces/${id}`;
  try {
    const ref = userDoc(db, uid, 'workspaces', id);
    const existing = await getDoc(ref);
    if (!existing.exists()) return null;
    const upd: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.name !== undefined) upd['name'] = clip(patch.name.trim(), 80, 'Workspace');
    if (patch.mode !== undefined) upd['mode'] = patch.mode;
    if (patch.description !== undefined) upd['description'] = clip(patch.description, 400);
    if (patch.defaultModel !== undefined) upd['defaultModel'] = clip(patch.defaultModel, 120);
    await updateDoc(ref, upd);
    const after = await getDoc(ref);
    return mapWorkspace(after.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(auth, err, OperationType.UPDATE, path);
  }
}

export async function listAgents(db: Firestore, auth: Auth): Promise<AgentDTO[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const raw = await listUserCol(db, auth, uid, 'agents', 100);
  return raw.map(mapAgent).sort((a, b) => Number(b.isBuiltIn) - Number(a.isBuiltIn) || a.id - b.id);
}

export async function createAgent(
  db: Firestore,
  auth: Auth,
  input: Record<string, unknown>
): Promise<AgentDTO> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in.');
  const id = nextNumericId();
  const name = clip(String(input['name'] ?? 'Agent').trim(), 60, 'Agent');
  const slug = `${sanitizeSlug(name, 'agent')}-${Date.now().toString(36).slice(-4)}`;
  const path = `users/${uid}/agents/${id}`;
  try {
    await setDoc(userDoc(db, uid, 'agents', id), {
      id,
      ownerUid: uid,
      workspaceId: typeof input['workspaceId'] === 'number' ? input['workspaceId'] : null,
      slug,
      name,
      roleTitle: clip(String(input['roleTitle'] ?? 'Specialist').trim(), 80, 'Specialist'),
      specialty: clip(String(input['specialty'] ?? 'General assistance').trim(), 400, 'General assistance'),
      category: clip(String(input['category'] ?? 'operations').trim(), 40, 'operations'),
      systemInstruction: clip(String(input['systemInstruction'] ?? 'You are a helpful AI specialist.'), 4000),
      provider: input['provider'] === 'openrouter' ? 'openrouter' : 'gemini',
      modelId: clip(String(input['modelId'] ?? 'gemini-helium'), 120),
      thinkingLevel: ['minimal', 'low', 'medium', 'high'].includes(String(input['thinkingLevel']))
        ? input['thinkingLevel']
        : 'medium',
      toolPermissions: clipList(input['toolPermissions'], 20),
      requiresApprovalFor: clipList(input['requiresApprovalFor'], 20),
      maxSteps: Math.max(1, Math.min(6, Number(input['maxSteps'] ?? 4))),
      isBuiltIn: false,
      isEnabled: input['isEnabled'] !== false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const snap = await getDoc(userDoc(db, uid, 'agents', id));
    return mapAgent(snap.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(auth, err, OperationType.CREATE, path);
  }
}

export async function updateAgent(
  db: Firestore,
  auth: Auth,
  id: number,
  input: Record<string, unknown>
): Promise<AgentDTO | null> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in.');
  const path = `users/${uid}/agents/${id}`;
  try {
    const ref = userDoc(db, uid, 'agents', id);
    const existing = await getDoc(ref);
    if (!existing.exists()) return null;
    const upd: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (typeof input['name'] === 'string') upd['name'] = clip(input['name'].trim(), 60, 'Agent');
    if (typeof input['roleTitle'] === 'string') upd['roleTitle'] = clip(input['roleTitle'].trim(), 80);
    if (typeof input['specialty'] === 'string') upd['specialty'] = clip(input['specialty'].trim(), 400);
    if (typeof input['category'] === 'string') upd['category'] = clip(input['category'].trim(), 40);
    if (typeof input['systemInstruction'] === 'string') upd['systemInstruction'] = clip(input['systemInstruction'].trim(), 4000);
    if (input['provider'] === 'gemini' || input['provider'] === 'openrouter') upd['provider'] = input['provider'];
    if (typeof input['modelId'] === 'string') upd['modelId'] = clip(input['modelId'].trim(), 120);
    if (['minimal', 'low', 'medium', 'high'].includes(String(input['thinkingLevel']))) upd['thinkingLevel'] = input['thinkingLevel'];
    if (Array.isArray(input['toolPermissions'])) upd['toolPermissions'] = clipList(input['toolPermissions'], 20);
    if (Array.isArray(input['requiresApprovalFor'])) upd['requiresApprovalFor'] = clipList(input['requiresApprovalFor'], 20);
    if (typeof input['maxSteps'] === 'number') upd['maxSteps'] = Math.max(1, Math.min(6, Math.round(input['maxSteps'])));
    if (typeof input['isEnabled'] === 'boolean') upd['isEnabled'] = input['isEnabled'];
    await updateDoc(ref, upd);
    const after = await getDoc(ref);
    return mapAgent(after.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(auth, err, OperationType.UPDATE, path);
  }
}

export async function deleteAgent(db: Firestore, auth: Auth, id: number): Promise<boolean> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in.');
  const path = `users/${uid}/agents/${id}`;
  try {
    const ref = userDoc(db, uid, 'agents', id);
    const snap = await getDoc(ref);
    if (!snap.exists()) return false;
    if (snap.data()?.['isBuiltIn'] === true) {
      throw new Error('Built-in system agents cannot be deleted. You can disable them instead.');
    }
    await deleteDoc(ref);
    return true;
  } catch (err) {
    handleFirestoreError(auth, err, OperationType.DELETE, path);
  }
}

export async function listConversations(
  db: Firestore,
  auth: Auth,
  workspaceId?: number | null,
  includeLeela = false
): Promise<ConversationDTO[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const raw = await listUserCol(db, auth, uid, 'conversations', 100);
  return raw
    .map(mapConversation)
    .filter((c) => (includeLeela ? true : c.title !== 'Leela Companion'))
    .filter((c) => (workspaceId ? c.workspaceId === workspaceId : true))
    .sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime())
    .slice(0, 50);
}

export async function createConversation(
  db: Firestore,
  auth: Auth,
  input: {
    workspaceId: number;
    title?: string;
    orchestrationMode?: OrchestrationMode;
    activeAgentId?: number | null;
  }
): Promise<ConversationDTO> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in.');
  const id = nextNumericId();
  const path = `users/${uid}/conversations/${id}`;
  try {
    await setDoc(userDoc(db, uid, 'conversations', id), {
      id,
      ownerUid: uid,
      workspaceId: input.workspaceId,
      title: clip((input.title ?? 'New Session').trim(), 120, 'New Session'),
      orchestrationMode: input.orchestrationMode ?? 'auto',
      activeAgentId: input.activeAgentId ?? null,
      lastMessageAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const snap = await getDoc(userDoc(db, uid, 'conversations', id));
    return mapConversation(snap.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(auth, err, OperationType.CREATE, path);
  }
}

export async function updateConversationMeta(
  db: Firestore,
  auth: Auth,
  id: number,
  patch: { title?: string; orchestrationMode?: OrchestrationMode; activeAgentId?: number | null }
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const path = `users/${uid}/conversations/${id}`;
  try {
    const upd: Record<string, unknown> = {
      lastMessageAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (patch.title) upd['title'] = clip(patch.title.trim(), 120, 'New Session');
    if (patch.orchestrationMode) upd['orchestrationMode'] = patch.orchestrationMode;
    if (patch.activeAgentId !== undefined) upd['activeAgentId'] = patch.activeAgentId;
    await updateDoc(userDoc(db, uid, 'conversations', id), upd);
  } catch (err) {
    handleFirestoreError(auth, err, OperationType.UPDATE, path);
  }
}

export async function getConversationDetails(db: Firestore, auth: Auth, conversationId: number) {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in.');
  const convRef = userDoc(db, uid, 'conversations', conversationId);
  try {
    const convSnap = await getDoc(convRef);
    if (!convSnap.exists()) return null;
    const [msgRaw, runRaw] = await Promise.all([
      getDocs(
        query(
          userCol(db, uid, 'messages'),
          where('ownerUid', '==', uid),
          where('conversationId', '==', conversationId),
          limit(120)
        )
      ),
      getDocs(
        query(
          userCol(db, uid, 'agentRuns'),
          where('ownerUid', '==', uid),
          where('conversationId', '==', conversationId),
          limit(50)
        )
      ),
    ]);
    const msgs = msgRaw.docs
      .map((d) => mapMessage(d.data() as Record<string, unknown>))
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() || a.id - b.id);
    const runs = runRaw.docs
      .map((d) => mapAgentRun(d.data() as Record<string, unknown>))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 30);
    return {
      conversation: mapConversation(convSnap.data() as Record<string, unknown>),
      messages: msgs,
      runs,
    };
  } catch (err) {
    handleFirestoreError(auth, err, OperationType.GET, `users/${uid}/conversations/${conversationId}`);
  }
}

export async function deleteConversationCascade(db: Firestore, auth: Auth, id: number): Promise<boolean> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in.');
  const path = `users/${uid}/conversations/${id}`;
  try {
    const convRef = userDoc(db, uid, 'conversations', id);
    const convSnap = await getDoc(convRef);
    if (!convSnap.exists()) return false;
    const msgSnap = await getDocs(
      query(
        userCol(db, uid, 'messages'),
        where('ownerUid', '==', uid),
        where('conversationId', '==', id),
        limit(200)
      )
    );
    const batch = writeBatch(db);
    for (const d of msgSnap.docs) batch.delete(d.ref);
    batch.delete(convRef);
    await batch.commit();
    return true;
  } catch (err) {
    handleFirestoreError(auth, err, OperationType.DELETE, path);
  }
}

export async function clearConversations(
  db: Firestore,
  auth: Auth,
  workspaceId?: number | null
): Promise<number> {
  const convs = await listConversations(db, auth, workspaceId, false);
  for (const c of convs) {
    await deleteConversationCascade(db, auth, c.id);
  }
  return convs.length;
}

export async function createMessageDoc(
  db: Firestore,
  auth: Auth,
  input: {
    conversationId: number;
    agentId?: number | null;
    role: MessageDTO['role'];
    content: string;
    modelUsed?: string | null;
    interactionId?: string | null;
    metadata?: Record<string, unknown>;
  }
): Promise<MessageDTO> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in.');
  const id = nextNumericId();
  const path = `users/${uid}/messages/${id}`;
  try {
    await setDoc(userDoc(db, uid, 'messages', id), {
      id,
      ownerUid: uid,
      conversationId: input.conversationId,
      agentId: input.agentId ?? null,
      role: input.role,
      content: clip(input.content, 100000),
      modelUsed: input.modelUsed ? clip(input.modelUsed, 120) : null,
      interactionId: input.interactionId ? clip(input.interactionId, 200) : null,
      metadata: input.metadata ?? {},
      createdAt: serverTimestamp(),
    });
    const snap = await getDoc(userDoc(db, uid, 'messages', id));
    return mapMessage(snap.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(auth, err, OperationType.CREATE, path);
  }
}

export async function listAgentRuns(db: Firestore, auth: Auth): Promise<AgentRunDTO[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const raw = await listUserCol(db, auth, uid, 'agentRuns', 100);
  return raw
    .map(mapAgentRun)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 50);
}

export async function createAgentRunDoc(
  db: Firestore,
  auth: Auth,
  input: {
    workspaceId: number;
    conversationId?: number | null;
    agentId: number;
    agentName?: string;
    executionMode: string;
    depth?: number;
    status: string;
    inputSummary: string;
    outputSummary?: string;
    modelId: string;
    latencyMs?: number;
    tokenEstimate?: number;
    errorMessage?: string | null;
  }
): Promise<AgentRunDTO> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in.');
  const id = nextNumericId();
  const path = `users/${uid}/agentRuns/${id}`;
  const nowIso = new Date().toISOString();
  try {
    await setDoc(userDoc(db, uid, 'agentRuns', id), {
      id,
      ownerUid: uid,
      workspaceId: input.workspaceId,
      conversationId: input.conversationId ?? null,
      parentRunId: null,
      agentId: input.agentId,
      agentName: input.agentName ? clip(input.agentName, 80) : null,
      executionMode: clip(input.executionMode, 40, 'single'),
      depth: input.depth ?? 0,
      status: ['queued', 'running', 'completed', 'failed', 'awaiting_approval', 'cancelled'].includes(
        input.status
      )
        ? input.status
        : 'completed',
      inputSummary: clip(input.inputSummary, 500),
      outputSummary: clip(input.outputSummary ?? '', 1000),
      modelId: clip(input.modelId, 120, 'gemini-helium'),
      latencyMs: Math.max(0, Math.round(input.latencyMs ?? 0)),
      tokenEstimate: Math.max(0, Math.round(input.tokenEstimate ?? 0)),
      errorMessage: input.errorMessage ? clip(input.errorMessage, 1000) : null,
      startedAt: nowIso,
      completedAt: input.status === 'running' ? null : nowIso,
      createdAt: serverTimestamp(),
    });
    const snap = await getDoc(userDoc(db, uid, 'agentRuns', id));
    return mapAgentRun(snap.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(auth, err, OperationType.CREATE, path);
  }
}

export async function listTasks(
  db: Firestore,
  auth: Auth,
  workspaceId?: number | null
): Promise<TaskDTO[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const raw = await listUserCol(db, auth, uid, 'tasks', 200);
  return raw
    .map(mapTask)
    .filter((t) => (workspaceId ? t.workspaceId === workspaceId : true))
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
}

export async function createTask(
  db: Firestore,
  auth: Auth,
  input: Record<string, unknown>
): Promise<TaskDTO> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in.');
  const id = nextNumericId();
  const path = `users/${uid}/tasks/${id}`;
  try {
    await setDoc(userDoc(db, uid, 'tasks', id), {
      id,
      ownerUid: uid,
      workspaceId: Number(input['workspaceId']),
      assignedAgentId: typeof input['assignedAgentId'] === 'number' ? input['assignedAgentId'] : null,
      sourceConversationId:
        typeof input['sourceConversationId'] === 'number' ? input['sourceConversationId'] : null,
      title: clip(String(input['title'] ?? 'Untitled task').trim(), 160, 'Untitled task'),
      description: clip(String(input['description'] ?? ''), 2000),
      status: ['todo', 'in_progress', 'blocked', 'completed'].includes(String(input['status']))
        ? input['status']
        : 'todo',
      priority: ['low', 'medium', 'high', 'urgent'].includes(String(input['priority']))
        ? input['priority']
        : 'medium',
      dueDate: typeof input['dueDate'] === 'string' && input['dueDate'] ? clip(input['dueDate'], 30) : null,
      tags: clipList(input['tags'], 10),
      resultSummary: typeof input['resultSummary'] === 'string' ? clip(input['resultSummary'], 2000) : null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const snap = await getDoc(userDoc(db, uid, 'tasks', id));
    return mapTask(snap.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(auth, err, OperationType.CREATE, path);
  }
}

export async function updateTask(
  db: Firestore,
  auth: Auth,
  id: number,
  input: Record<string, unknown>
): Promise<TaskDTO | null> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in.');
  const path = `users/${uid}/tasks/${id}`;
  try {
    const ref = userDoc(db, uid, 'tasks', id);
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const upd: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (typeof input['workspaceId'] === 'number') upd['workspaceId'] = input['workspaceId'];
    if (input['assignedAgentId'] !== undefined) upd['assignedAgentId'] = input['assignedAgentId'];
    if (typeof input['title'] === 'string') upd['title'] = clip(input['title'].trim(), 160, 'Task');
    if (typeof input['description'] === 'string') upd['description'] = clip(input['description'], 2000);
    if (['todo', 'in_progress', 'blocked', 'completed'].includes(String(input['status']))) upd['status'] = input['status'];
    if (['low', 'medium', 'high', 'urgent'].includes(String(input['priority']))) upd['priority'] = input['priority'];
    if (input['dueDate'] !== undefined) upd['dueDate'] = typeof input['dueDate'] === 'string' && input['dueDate'] ? clip(input['dueDate'], 30) : null;
    if (Array.isArray(input['tags'])) upd['tags'] = clipList(input['tags'], 10);
    if (input['resultSummary'] !== undefined) upd['resultSummary'] = typeof input['resultSummary'] === 'string' ? clip(input['resultSummary'], 2000) : null;
    await updateDoc(ref, upd);
    const after = await getDoc(ref);
    return mapTask(after.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(auth, err, OperationType.UPDATE, path);
  }
}

export async function deleteTask(db: Firestore, auth: Auth, id: number): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in.');
  const path = `users/${uid}/tasks/${id}`;
  try {
    await deleteDoc(userDoc(db, uid, 'tasks', id));
  } catch (err) {
    handleFirestoreError(auth, err, OperationType.DELETE, path);
  }
}

export async function listMemories(db: Firestore, auth: Auth): Promise<MemoryDTO[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const raw = await listUserCol(db, auth, uid, 'memories', 200);
  return raw
    .map(mapMemory)
    .sort((a, b) => Number(b.isPinned) - Number(a.isPinned) || new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
}

export async function createMemory(
  db: Firestore,
  auth: Auth,
  input: Record<string, unknown>
): Promise<MemoryDTO> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in.');
  const id = nextNumericId();
  const path = `users/${uid}/memories/${id}`;
  try {
    await setDoc(userDoc(db, uid, 'memories', id), {
      id,
      ownerUid: uid,
      workspaceId: typeof input['workspaceId'] === 'number' ? input['workspaceId'] : null,
      scope: ['universal', 'personal', 'business', 'agent'].includes(String(input['scope']))
        ? input['scope']
        : 'universal',
      category: ['preference', 'fact', 'decision', 'goal', 'constraint', 'workflow'].includes(
        String(input['category'])
      )
        ? input['category']
        : 'fact',
      title: clip(String(input['title'] ?? 'Memory').trim(), 140, 'Memory'),
      content: clip(String(input['content'] ?? '').trim(), 2000, '-'),
      source: ['manual', 'conversation', 'document'].includes(String(input['source']))
        ? input['source']
        : 'manual',
      confidence: Math.max(0, Math.min(100, Number(input['confidence'] ?? 100))),
      isPinned: Boolean(input['isPinned']),
      isActive: input['isActive'] !== false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const snap = await getDoc(userDoc(db, uid, 'memories', id));
    return mapMemory(snap.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(auth, err, OperationType.CREATE, path);
  }
}

export async function updateMemory(
  db: Firestore,
  auth: Auth,
  id: number,
  input: Record<string, unknown>
): Promise<MemoryDTO | null> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in.');
  const path = `users/${uid}/memories/${id}`;
  try {
    const ref = userDoc(db, uid, 'memories', id);
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const upd: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (input['workspaceId'] !== undefined) upd['workspaceId'] = input['workspaceId'];
    if (['universal', 'personal', 'business', 'agent'].includes(String(input['scope']))) upd['scope'] = input['scope'];
    if (['preference', 'fact', 'decision', 'goal', 'constraint', 'workflow'].includes(String(input['category']))) upd['category'] = input['category'];
    if (typeof input['title'] === 'string') upd['title'] = clip(input['title'].trim(), 140, 'Memory');
    if (typeof input['content'] === 'string') upd['content'] = clip(input['content'].trim(), 2000, '-');
    if (typeof input['isPinned'] === 'boolean') upd['isPinned'] = input['isPinned'];
    if (typeof input['isActive'] === 'boolean') upd['isActive'] = input['isActive'];
    await updateDoc(ref, upd);
    const after = await getDoc(ref);
    return mapMemory(after.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(auth, err, OperationType.UPDATE, path);
  }
}

export async function deleteMemory(db: Firestore, auth: Auth, id: number): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in.');
  const path = `users/${uid}/memories/${id}`;
  try {
    await deleteDoc(userDoc(db, uid, 'memories', id));
  } catch (err) {
    handleFirestoreError(auth, err, OperationType.DELETE, path);
  }
}

export async function listDocuments(
  db: Firestore,
  auth: Auth,
  workspaceId?: number | null
): Promise<DocumentDTO[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const raw = await listUserCol(db, auth, uid, 'documents', 100);
  return raw
    .map(mapDocument)
    .filter((d) => (workspaceId ? d.workspaceId === workspaceId : true))
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
}

export async function createDocument(
  db: Firestore,
  auth: Auth,
  input: Record<string, unknown>
): Promise<DocumentDTO> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in.');
  const id = nextNumericId();
  const content = clip(String(input['content'] ?? '').trim(), 40000, '-');
  const wordCount = content.split(/\s+/).filter(Boolean).length;
  const summary = clip(String(input['summary'] || content.slice(0, 220)), 1000);
  const path = `users/${uid}/documents/${id}`;
  try {
    await setDoc(userDoc(db, uid, 'documents', id), {
      id,
      ownerUid: uid,
      workspaceId: Number(input['workspaceId']),
      title: clip(String(input['title'] ?? 'Untitled').trim(), 160, 'Untitled'),
      docType: ['note', 'sop', 'brief', 'reference', 'transcript'].includes(String(input['docType']))
        ? input['docType']
        : 'note',
      content,
      summary,
      wordCount,
      tags: clipList(input['tags'], 10),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const snap = await getDoc(userDoc(db, uid, 'documents', id));
    return mapDocument(snap.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(auth, err, OperationType.CREATE, path);
  }
}

export async function updateDocument(
  db: Firestore,
  auth: Auth,
  id: number,
  input: Record<string, unknown>
): Promise<DocumentDTO | null> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in.');
  const path = `users/${uid}/documents/${id}`;
  try {
    const ref = userDoc(db, uid, 'documents', id);
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const upd: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (typeof input['title'] === 'string') upd['title'] = clip(input['title'].trim(), 160, 'Untitled');
    if (['note', 'sop', 'brief', 'reference', 'transcript'].includes(String(input['docType']))) upd['docType'] = input['docType'];
    if (typeof input['content'] === 'string') {
      const content = clip(input['content'].trim(), 40000, '-');
      upd['content'] = content;
      upd['wordCount'] = content.split(/\s+/).filter(Boolean).length;
    }
    if (typeof input['summary'] === 'string') upd['summary'] = clip(input['summary'], 1000);
    if (Array.isArray(input['tags'])) upd['tags'] = clipList(input['tags'], 10);
    await updateDoc(ref, upd);
    const after = await getDoc(ref);
    return mapDocument(after.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(auth, err, OperationType.UPDATE, path);
  }
}

export async function deleteDocument(db: Firestore, auth: Auth, id: number): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in.');
  const path = `users/${uid}/documents/${id}`;
  try {
    await deleteDoc(userDoc(db, uid, 'documents', id));
  } catch (err) {
    handleFirestoreError(auth, err, OperationType.DELETE, path);
  }
}

export async function listApprovals(db: Firestore, auth: Auth): Promise<ApprovalDTO[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const raw = await listUserCol(db, auth, uid, 'approvals', 100);
  return raw
    .map(mapApproval)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function createApprovalDoc(
  db: Firestore,
  auth: Auth,
  input: {
    workspaceId: number;
    agentId?: number | null;
    actionType: string;
    title: string;
    description: string;
    payload: Record<string, unknown>;
    riskLevel: 'low' | 'medium' | 'high';
  }
): Promise<ApprovalDTO> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in.');
  const id = nextNumericId();
  const path = `users/${uid}/approvals/${id}`;
  try {
    await setDoc(userDoc(db, uid, 'approvals', id), {
      id,
      ownerUid: uid,
      workspaceId: input.workspaceId,
      agentId: input.agentId ?? null,
      agentRunId: null,
      actionType: clip(input.actionType, 60),
      title: clip(input.title, 200),
      description: clip(input.description, 2000),
      payload: input.payload ?? {},
      riskLevel: input.riskLevel,
      status: 'pending',
      decisionNote: null,
      decidedAt: null,
      executedAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const snap = await getDoc(userDoc(db, uid, 'approvals', id));
    return mapApproval(snap.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(auth, err, OperationType.CREATE, path);
  }
}

export async function decideApproval(
  db: Firestore,
  auth: Auth,
  id: number,
  decision: 'approved' | 'rejected',
  note?: string | null
): Promise<ApprovalDTO | null> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in.');
  const path = `users/${uid}/approvals/${id}`;
  try {
    const ref = userDoc(db, uid, 'approvals', id);
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    await updateDoc(ref, {
      status: decision,
      decisionNote: note ? clip(note, 500) : null,
      decidedAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
    const after = await getDoc(ref);
    return mapApproval(after.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(auth, err, OperationType.UPDATE, path);
  }
}

export async function markApprovalExecuted(
  db: Firestore,
  auth: Auth,
  id: number
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const path = `users/${uid}/approvals/${id}`;
  try {
    await updateDoc(userDoc(db, uid, 'approvals', id), {
      status: 'executed',
      executedAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(auth, err, OperationType.UPDATE, path);
  }
}

export async function getApprovalById(
  db: Firestore,
  auth: Auth,
  id: number
): Promise<ApprovalDTO | null> {
  const uid = auth.currentUser?.uid;
  if (!uid) return null;
  const path = `users/${uid}/approvals/${id}`;
  try {
    const snap = await getDoc(userDoc(db, uid, 'approvals', id));
    return snap.exists() ? mapApproval(snap.data() as Record<string, unknown>) : null;
  } catch (err) {
    handleFirestoreError(auth, err, OperationType.GET, path);
  }
}

export async function listAutomations(db: Firestore, auth: Auth): Promise<AutomationDTO[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const raw = await listUserCol(db, auth, uid, 'automations', 100);
  return raw
    .map(mapAutomation)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function createAutomation(
  db: Firestore,
  auth: Auth,
  input: Record<string, unknown>
): Promise<AutomationDTO> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in.');
  const id = nextNumericId();
  const path = `users/${uid}/automations/${id}`;
  try {
    await setDoc(userDoc(db, uid, 'automations', id), {
      id,
      ownerUid: uid,
      workspaceId: Number(input['workspaceId']),
      agentId: typeof input['agentId'] === 'number' ? input['agentId'] : null,
      name: clip(String(input['name'] ?? 'Automation').trim(), 120, 'Automation'),
      description: clip(String(input['description'] ?? ''), 400),
      triggerType: ['manual', 'daily_brief', 'weekly_review', 'approval_gated'].includes(
        String(input['triggerType'])
      )
        ? input['triggerType']
        : 'manual',
      promptTemplate: clip(String(input['promptTemplate'] ?? 'Summarize today'), 3000),
      executionMode: ['single', 'sequential', 'parallel', 'auto'].includes(
        String(input['executionMode'])
      )
        ? input['executionMode']
        : 'auto',
      requiresApproval: input['requiresApproval'] !== false,
      isEnabled: input['isEnabled'] !== false,
      lastRunAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const snap = await getDoc(userDoc(db, uid, 'automations', id));
    return mapAutomation(snap.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(auth, err, OperationType.CREATE, path);
  }
}

export async function updateAutomation(
  db: Firestore,
  auth: Auth,
  id: number,
  input: Record<string, unknown>
): Promise<AutomationDTO | null> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in.');
  const path = `users/${uid}/automations/${id}`;
  try {
    const ref = userDoc(db, uid, 'automations', id);
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const upd: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (typeof input['workspaceId'] === 'number') upd['workspaceId'] = input['workspaceId'];
    if (input['agentId'] !== undefined) upd['agentId'] = input['agentId'];
    if (typeof input['name'] === 'string') upd['name'] = clip(input['name'].trim(), 120, 'Automation');
    if (typeof input['description'] === 'string') upd['description'] = clip(input['description'], 400);
    if (['manual', 'daily_brief', 'weekly_review', 'approval_gated'].includes(String(input['triggerType']))) upd['triggerType'] = input['triggerType'];
    if (typeof input['promptTemplate'] === 'string') upd['promptTemplate'] = clip(input['promptTemplate'], 3000);
    if (['single', 'sequential', 'parallel', 'auto'].includes(String(input['executionMode']))) upd['executionMode'] = input['executionMode'];
    if (typeof input['requiresApproval'] === 'boolean') upd['requiresApproval'] = input['requiresApproval'];
    if (typeof input['isEnabled'] === 'boolean') upd['isEnabled'] = input['isEnabled'];
    await updateDoc(ref, upd);
    const after = await getDoc(ref);
    return mapAutomation(after.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(auth, err, OperationType.UPDATE, path);
  }
}

export async function deleteAutomation(db: Firestore, auth: Auth, id: number): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in.');
  const path = `users/${uid}/automations/${id}`;
  try {
    await deleteDoc(userDoc(db, uid, 'automations', id));
  } catch (err) {
    handleFirestoreError(auth, err, OperationType.DELETE, path);
  }
}

export async function recordUsageEvent(
  db: Firestore,
  auth: Auth,
  input: {
    workspaceId?: number | null;
    agentId?: number | null;
    agentRunId?: number | null;
    provider: string;
    modelId: string;
    eventType: string;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    latencyMs: number;
    status: 'success' | 'error' | 'blocked_limit';
  }
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const id = nextNumericId();
  const path = `users/${uid}/usageEvents/${id}`;
  try {
    await setDoc(userDoc(db, uid, 'usageEvents', id), {
      id,
      ownerUid: uid,
      workspaceId: input.workspaceId ?? null,
      agentId: input.agentId ?? null,
      agentRunId: input.agentRunId ?? null,
      provider: clip(input.provider, 40, 'gemini'),
      modelId: clip(input.modelId, 120, 'gemini-helium'),
      eventType: clip(input.eventType, 40, 'chat'),
      inputTokens: Math.max(0, Math.round(input.inputTokens)),
      outputTokens: Math.max(0, Math.round(input.outputTokens)),
      totalTokens: Math.max(0, Math.round(input.totalTokens)),
      latencyMs: Math.max(0, Math.round(input.latencyMs)),
      status: input.status,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(auth, err, OperationType.CREATE, path);
  }
}

export async function getUsageSummary(db: Firestore, auth: Auth): Promise<UsageSummaryDTO> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    return {
      todayTokens: 0,
      dailyLimit: 150000,
      totalCallsToday: 0,
      totalRuns: 0,
      totalTokens30d: 0,
      byModel: [],
      byAgent: [],
      recentEvents: [],
    };
  }
  const [profile, rawUsage, rawRuns, rawAgents] = await Promise.all([
    ensureUserProfile(db, auth),
    listUserCol(db, auth, uid, 'usageEvents', 200),
    listUserCol(db, auth, uid, 'agentRuns', 200),
    listUserCol(db, auth, uid, 'agents', 100),
  ]);
  const agentNames = new Map(rawAgents.map((a) => [Number(a['id']), String(a['name'] ?? 'Agent')]));
  const startOfDayMs = new Date().setUTCHours(0, 0, 0, 0);
  const thirtyDaysAgoMs = Date.now() - 30 * 24 * 60 * 60 * 1000;

  let todayTokens = 0;
  let totalCallsToday = 0;
  let totalTokens30d = 0;
  const byModelMap = new Map<string, { modelId: string; totalTokens: number; calls: number }>();
  const byAgentMap = new Map<number | null, { agentId: number | null; agentName: string; totalTokens: number; calls: number }>();

  const events = rawUsage
    .map((ev) => ({
      id: Number(ev['id']),
      agentId: typeof ev['agentId'] === 'number' ? ev['agentId'] : null,
      provider: String(ev['provider'] ?? 'gemini'),
      modelId: String(ev['modelId'] ?? 'gemini-helium'),
      eventType: String(ev['eventType'] ?? 'chat'),
      totalTokens: Number(ev['totalTokens'] ?? 0),
      latencyMs: Number(ev['latencyMs'] ?? 0),
      status: String(ev['status'] ?? 'success'),
      createdAt: toIso(ev['createdAt']),
    }))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  for (const ev of events) {
    const ms = new Date(ev.createdAt).getTime();
    if (ms >= startOfDayMs) {
      todayTokens += ev.totalTokens;
      totalCallsToday += 1;
    }
    if (ms >= thirtyDaysAgoMs) {
      totalTokens30d += ev.totalTokens;
      const m = byModelMap.get(ev.modelId) ?? { modelId: ev.modelId, totalTokens: 0, calls: 0 };
      m.totalTokens += ev.totalTokens;
      m.calls += 1;
      byModelMap.set(ev.modelId, m);

      const agName = ev.agentId ? agentNames.get(ev.agentId) ?? 'CREO Agent' : 'CREO Core Router';
      const a = byAgentMap.get(ev.agentId) ?? { agentId: ev.agentId, agentName: agName, totalTokens: 0, calls: 0 };
      a.totalTokens += ev.totalTokens;
      a.calls += 1;
      byAgentMap.set(ev.agentId, a);
    }
  }

  return {
    todayTokens,
    dailyLimit: profile.dailyTokenLimit,
    totalCallsToday,
    totalRuns: rawRuns.length,
    totalTokens30d,
    byModel: Array.from(byModelMap.values()),
    byAgent: Array.from(byAgentMap.values()),
    recentEvents: events.slice(0, 20),
  };
}

export async function getGmailManagerConfig(db: Firestore, auth: Auth): Promise<GmailManagerConfig> {
  const profile = await ensureUserProfile(db, auth);
  return normalizeGmailManagerConfig(profile.preferences['gmailManager']);
}

export async function saveGmailManagerConfig(
  db: Firestore,
  auth: Auth,
  nextConfig: GmailManagerConfig
): Promise<GmailManagerConfig> {
  const profile = await ensureUserProfile(db, auth);
  await updateProfileDoc(db, auth, {
    preferences: { ...profile.preferences, gmailManager: nextConfig },
  });
  return nextConfig;
}

export async function getOrCreateLeelaConversation(
  db: Firestore,
  auth: Auth,
  workspaceId: number
): Promise<ConversationDTO> {
  const all = await listConversations(db, auth, null, true);
  const existing = all.find((c) => c.title === 'Leela Companion');
  if (existing) return existing;
  return createConversation(db, auth, {
    workspaceId,
    title: 'Leela Companion',
    orchestrationMode: 'single',
  });
}

export async function clearLeelaConversationMessages(
  db: Firestore,
  auth: Auth,
  workspaceId: number
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const conv = await getOrCreateLeelaConversation(db, auth, workspaceId);
  const msgSnap = await getDocs(
    query(
      userCol(db, uid, 'messages'),
      where('ownerUid', '==', uid),
      where('conversationId', '==', conv.id),
      limit(200)
    )
  );
  const batch = writeBatch(db);
  for (const d of msgSnap.docs) batch.delete(d.ref);
  await batch.commit();
  await updateConversationMeta(db, auth, conv.id, {});
}
