export type WorkspaceMode = 'personal' | 'business';
export type OrchestrationMode = 'single' | 'sequential' | 'parallel' | 'auto';
export type ThinkingLevel = 'minimal' | 'low' | 'medium' | 'high';
export type ProviderId = 'gemini' | 'openrouter';

export interface ProfileDTO {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  role: string;
  defaultWorkspaceMode: WorkspaceMode;
  dailyTokenLimit: number;
  timezone: string;
  preferences: Record<string, unknown>;
}

export interface WorkspaceDTO {
  id: number;
  name: string;
  slug: string;
  mode: WorkspaceMode;
  description: string;
  defaultModel: string;
  settings: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface AgentDTO {
  id: number;
  workspaceId: number | null;
  slug: string;
  name: string;
  roleTitle: string;
  specialty: string;
  category: string;
  systemInstruction: string;
  provider: ProviderId;
  modelId: string;
  thinkingLevel: ThinkingLevel;
  toolPermissions: string[];
  requiresApprovalFor: string[];
  maxSteps: number;
  isBuiltIn: boolean;
  isEnabled: boolean;
}

export interface ConversationDTO {
  id: number;
  workspaceId: number;
  title: string;
  orchestrationMode: OrchestrationMode;
  activeAgentId: number | null;
  lastMessageAt: string;
  createdAt: string;
}

export interface MessageDTO {
  id: number;
  conversationId: number;
  agentId: number | null;
  role: 'user' | 'assistant' | 'system' | 'orchestrator';
  content: string;
  modelUsed: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface AgentRunDTO {
  id: number;
  workspaceId: number;
  conversationId: number | null;
  parentRunId: number | null;
  agentId: number;
  agentName?: string;
  executionMode: string;
  depth: number;
  status: string;
  inputSummary: string;
  outputSummary: string;
  modelId: string;
  latencyMs: number;
  tokenEstimate: number;
  errorMessage: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface TaskDTO {
  id: number;
  workspaceId: number;
  assignedAgentId: number | null;
  sourceConversationId: number | null;
  title: string;
  description: string;
  status: 'todo' | 'in_progress' | 'blocked' | 'completed';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  dueDate: string | null;
  tags: string[];
  resultSummary: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MemoryDTO {
  id: number;
  workspaceId: number | null;
  scope: 'universal' | 'personal' | 'business' | 'agent';
  category: 'preference' | 'fact' | 'decision' | 'goal' | 'constraint' | 'workflow';
  title: string;
  content: string;
  source: 'manual' | 'conversation' | 'document';
  confidence: number;
  isPinned: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentDTO {
  id: number;
  workspaceId: number;
  title: string;
  docType: 'note' | 'sop' | 'brief' | 'reference' | 'transcript';
  content: string;
  summary: string;
  wordCount: number;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export type IntegrationProvider =
  | 'gemini'
  | 'openrouter'
  | 'gmail'
  | 'google_calendar'
  | 'google_drive'
  | 'google_docs'
  | 'google_sheets'
  | 'google_slides'
  | 'google_forms'
  | 'google_meet'
  | 'google_tasks'
  | 'google_keep'
  | 'github'
  | 'vercel'
  | 'supabase'
  | 'neon'
  | 'notion'
  | 'telegram'
  | 'discord'
  | 'n8n'
  | 'cloudinary'
  | 'youtube'
  | 'wikipedia'
  | 'open_meteo'
  | 'sentry'
  | 'huggingface'
  | 'langchain'
  | 'crewai'
  | 'dify'
  | 'dropbox'
  | 'arxiv'
  | 'wikidata'
  | 'openalex'
  | 'hacker_news'
  | 'github_public'
  | 'devto'
  | 'stackexchange'
  | 'npm_registry'
  | 'open_library'
  | 'frankfurter'
  | 'dictionary';

export interface IntegrationDTO {
  id: number;
  provider: IntegrationProvider;
  displayName: string;
  status: 'not_configured' | 'connected' | 'error' | 'disconnected';
  scopes: string[];
  accountEmail: string | null;
  config: Record<string, unknown>;
  lastSyncAt: string | null;
  configuredInEnv?: boolean;
  mainAgent?: string;
  authKind?: 'builtin' | 'free_api' | 'google_workspace' | 'env_key' | 'enterprise_only';
  envVar?: string;
}

export interface ApprovalDTO {
  id: number;
  workspaceId: number;
  agentId: number | null;
  agentRunId: number | null;
  actionType: string;
  title: string;
  description: string;
  payload: Record<string, unknown>;
  riskLevel: 'low' | 'medium' | 'high';
  status: 'pending' | 'approved' | 'rejected' | 'executed';
  decisionNote: string | null;
  decidedAt: string | null;
  executedAt: string | null;
  createdAt: string;
}

export interface AutomationDTO {
  id: number;
  workspaceId: number;
  agentId: number | null;
  name: string;
  description: string;
  triggerType: 'manual' | 'daily_brief' | 'weekly_review' | 'approval_gated';
  promptTemplate: string;
  executionMode: OrchestrationMode;
  requiresApproval: boolean;
  isEnabled: boolean;
  lastRunAt: string | null;
  createdAt: string;
}

export interface ModelCatalogItem {
  id: string;
  provider: ProviderId;
  label: string;
  tier: 'free_default' | 'optional_byok';
  available: boolean;
  description: string;
  supportsThinking: boolean;
}

export interface UsageSummaryDTO {
  todayTokens: number;
  dailyLimit: number;
  totalCallsToday: number;
  totalRuns: number;
  totalTokens30d: number;
  byModel: Array<{ modelId: string; totalTokens: number; calls: number }>;
  byAgent: Array<{ agentId: number | null; agentName: string; totalTokens: number; calls: number }>;
  recentEvents: Array<{
    id: number;
    provider: string;
    modelId: string;
    eventType: string;
    totalTokens: number;
    latencyMs: number;
    status: string;
    createdAt: string;
  }>;
}

export type NavSection =
  | 'home'
  | 'messenger'
  | 'agents'
  | 'meetup'
  | 'leela'
  | 'memory'
  | 'tasks'
  | 'workspace'
  | 'knowledge'
  | 'integrations'
  | 'automations'
  | 'settings';
