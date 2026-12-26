import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

export const profiles = pgTable(
  'profiles',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull(),
    displayName: text('display_name').notNull().default(''),
    avatarUrl: text('avatar_url'),
    role: text('role').notNull().default('owner'), // 'owner' | 'member'
    defaultWorkspaceMode: text('default_workspace_mode').notNull().default('business'), // 'personal' | 'business'
    dailyTokenLimit: integer('daily_token_limit').notNull().default(150000),
    timezone: text('timezone').notNull().default('UTC'),
    preferences: jsonb('preferences').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('profiles_uid_idx').on(table.uid)]
);

export const workspaces = pgTable(
  'workspaces',
  {
    id: serial('id').primaryKey(),
    ownerId: integer('owner_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    mode: text('mode').notNull().default('business'), // 'personal' | 'business'
    description: text('description').notNull().default(''),
    defaultModel: text('default_model').notNull().default('gemini-helium'),
    settings: jsonb('settings').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('workspaces_owner_slug_idx').on(table.ownerId, table.slug),
    index('workspaces_owner_mode_idx').on(table.ownerId, table.mode),
  ]
);

export const agents = pgTable(
  'agents',
  {
    id: serial('id').primaryKey(),
    ownerId: integer('owner_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    workspaceId: integer('workspace_id').references(() => workspaces.id, { onDelete: 'set null' }),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    roleTitle: text('role_title').notNull(),
    specialty: text('specialty').notNull(),
    category: text('category').notNull().default('operations'),
    systemInstruction: text('system_instruction').notNull(),
    provider: text('provider').notNull().default('gemini'), // 'gemini' | 'openrouter'
    modelId: text('model_id').notNull().default('gemini-helium'),
    thinkingLevel: text('thinking_level').notNull().default('medium'), // 'minimal' | 'low' | 'medium' | 'high'
    toolPermissions: jsonb('tool_permissions').$type<string[]>().notNull().default([]),
    requiresApprovalFor: jsonb('requires_approval_for').$type<string[]>().notNull().default([]),
    maxSteps: integer('max_steps').notNull().default(4),
    isBuiltIn: boolean('is_built_in').notNull().default(false),
    isEnabled: boolean('is_enabled').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('agents_owner_slug_idx').on(table.ownerId, table.slug),
    index('agents_owner_enabled_idx').on(table.ownerId, table.isEnabled),
  ]
);

export const conversations = pgTable(
  'conversations',
  {
    id: serial('id').primaryKey(),
    ownerId: integer('owner_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull().default('New Session'),
    orchestrationMode: text('orchestration_mode').notNull().default('auto'), // 'single' | 'sequential' | 'parallel' | 'auto'
    activeAgentId: integer('active_agent_id').references(() => agents.id, { onDelete: 'set null' }),
    lastMessageAt: timestamp('last_message_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('conversations_owner_workspace_idx').on(table.ownerId, table.workspaceId),
    index('conversations_last_msg_idx').on(table.ownerId, table.lastMessageAt),
  ]
);

export const messages = pgTable(
  'messages',
  {
    id: serial('id').primaryKey(),
    ownerId: integer('owner_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    conversationId: integer('conversation_id')
      .references(() => conversations.id, { onDelete: 'cascade' })
      .notNull(),
    agentId: integer('agent_id').references(() => agents.id, { onDelete: 'set null' }),
    role: text('role').notNull(), // 'user' | 'assistant' | 'system' | 'orchestrator'
    content: text('content').notNull(),
    modelUsed: text('model_used'),
    interactionId: text('interaction_id'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('messages_conversation_idx').on(table.conversationId, table.createdAt)]
);

export const agentRuns = pgTable(
  'agent_runs',
  {
    id: serial('id').primaryKey(),
    ownerId: integer('owner_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    conversationId: integer('conversation_id').references(() => conversations.id, { onDelete: 'set null' }),
    parentRunId: integer('parent_run_id'),
    agentId: integer('agent_id')
      .references(() => agents.id, { onDelete: 'cascade' })
      .notNull(),
    executionMode: text('execution_mode').notNull().default('single'), // 'single' | 'sequential' | 'parallel'
    depth: integer('depth').notNull().default(0),
    status: text('status').notNull().default('queued'), // 'queued' | 'running' | 'completed' | 'failed' | 'awaiting_approval' | 'cancelled'
    inputSummary: text('input_summary').notNull().default(''),
    outputSummary: text('output_summary').notNull().default(''),
    modelId: text('model_id').notNull().default('gemini-helium'),
    latencyMs: integer('latency_ms').notNull().default(0),
    tokenEstimate: integer('token_estimate').notNull().default(0),
    errorMessage: text('error_message'),
    startedAt: timestamp('started_at'),
    completedAt: timestamp('completed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('agent_runs_owner_idx').on(table.ownerId, table.createdAt),
    index('agent_runs_conv_idx').on(table.conversationId),
  ]
);

export const tasks = pgTable(
  'tasks',
  {
    id: serial('id').primaryKey(),
    ownerId: integer('owner_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    assignedAgentId: integer('assigned_agent_id').references(() => agents.id, { onDelete: 'set null' }),
    sourceConversationId: integer('source_conversation_id').references(() => conversations.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    status: text('status').notNull().default('todo'), // 'todo' | 'in_progress' | 'blocked' | 'completed'
    priority: text('priority').notNull().default('medium'), // 'low' | 'medium' | 'high' | 'urgent'
    dueDate: text('due_date'),
    tags: jsonb('tags').$type<string[]>().notNull().default([]),
    resultSummary: text('result_summary'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('tasks_owner_workspace_idx').on(table.ownerId, table.workspaceId),
    index('tasks_owner_status_idx').on(table.ownerId, table.status),
  ]
);

export const memories = pgTable(
  'memories',
  {
    id: serial('id').primaryKey(),
    ownerId: integer('owner_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    workspaceId: integer('workspace_id').references(() => workspaces.id, { onDelete: 'set null' }),
    scope: text('scope').notNull().default('universal'), // 'universal' | 'personal' | 'business' | 'agent'
    category: text('category').notNull().default('fact'), // 'preference' | 'fact' | 'decision' | 'goal' | 'constraint' | 'workflow'
    title: text('title').notNull(),
    content: text('content').notNull(),
    source: text('source').notNull().default('manual'), // 'manual' | 'conversation' | 'document'
    confidence: integer('confidence').notNull().default(100),
    embeddingJson: jsonb('embedding_json').$type<number[] | null>().default(null),
    isPinned: boolean('is_pinned').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('memories_owner_scope_idx').on(table.ownerId, table.scope, table.isActive),
    index('memories_owner_workspace_idx').on(table.ownerId, table.workspaceId),
  ]
);

export const documents = pgTable(
  'documents',
  {
    id: serial('id').primaryKey(),
    ownerId: integer('owner_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    docType: text('doc_type').notNull().default('note'), // 'note' | 'sop' | 'brief' | 'reference' | 'transcript'
    content: text('content').notNull(),
    summary: text('summary').notNull().default(''),
    wordCount: integer('word_count').notNull().default(0),
    tags: jsonb('tags').$type<string[]>().notNull().default([]),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('documents_owner_workspace_idx').on(table.ownerId, table.workspaceId)]
);

export const integrations = pgTable(
  'integrations',
  {
    id: serial('id').primaryKey(),
    ownerId: integer('owner_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    provider: text('provider').notNull(), // 'gmail' | 'google_calendar' | 'openrouter'
    displayName: text('display_name').notNull(),
    status: text('status').notNull().default('not_configured'), // 'not_configured' | 'connected' | 'error' | 'disconnected'
    scopes: jsonb('scopes').$type<string[]>().notNull().default([]),
    accountEmail: text('account_email'),
    config: jsonb('config').$type<Record<string, unknown>>().notNull().default({}),
    lastSyncAt: timestamp('last_sync_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('integrations_owner_provider_idx').on(table.ownerId, table.provider)]
);

export const approvals = pgTable(
  'approvals',
  {
    id: serial('id').primaryKey(),
    ownerId: integer('owner_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    agentId: integer('agent_id').references(() => agents.id, { onDelete: 'set null' }),
    agentRunId: integer('agent_run_id').references(() => agentRuns.id, { onDelete: 'set null' }),
    actionType: text('action_type').notNull(), // 'send_email' | 'create_calendar_event' | 'update_calendar_event' | 'delete_task' | 'external_action'
    title: text('title').notNull(),
    description: text('description').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    riskLevel: text('risk_level').notNull().default('medium'), // 'low' | 'medium' | 'high'
    status: text('status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected' | 'executed'
    decisionNote: text('decision_note'),
    decidedAt: timestamp('decided_at'),
    executedAt: timestamp('executed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('approvals_owner_status_idx').on(table.ownerId, table.status)]
);

export const usageEvents = pgTable(
  'usage_events',
  {
    id: serial('id').primaryKey(),
    ownerId: integer('owner_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    workspaceId: integer('workspace_id').references(() => workspaces.id, { onDelete: 'set null' }),
    agentId: integer('agent_id').references(() => agents.id, { onDelete: 'set null' }),
    agentRunId: integer('agent_run_id').references(() => agentRuns.id, { onDelete: 'set null' }),
    provider: text('provider').notNull().default('gemini'),
    modelId: text('model_id').notNull().default('gemini-helium'),
    eventType: text('event_type').notNull().default('chat'), // 'chat' | 'orchestration' | 'memory_extract' | 'embedding' | 'summarization'
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    totalTokens: integer('total_tokens').notNull().default(0),
    latencyMs: integer('latency_ms').notNull().default(0),
    status: text('status').notNull().default('success'), // 'success' | 'error' | 'blocked_limit'
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('usage_events_owner_date_idx').on(table.ownerId, table.createdAt)]
);

export const automations = pgTable(
  'automations',
  {
    id: serial('id').primaryKey(),
    ownerId: integer('owner_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    agentId: integer('agent_id').references(() => agents.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    triggerType: text('trigger_type').notNull().default('manual'), // 'manual' | 'daily_brief' | 'weekly_review' | 'approval_gated'
    promptTemplate: text('prompt_template').notNull(),
    executionMode: text('execution_mode').notNull().default('auto'), // 'single' | 'sequential' | 'parallel' | 'auto'
    requiresApproval: boolean('requires_approval').notNull().default(true),
    isEnabled: boolean('is_enabled').notNull().default(true),
    lastRunAt: timestamp('last_run_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('automations_owner_workspace_idx').on(table.ownerId, table.workspaceId)]
);

// Relations
export const profilesRelations = relations(profiles, ({ many }) => ({
  workspaces: many(workspaces),
  agents: many(agents),
  conversations: many(conversations),
  tasks: many(tasks),
  memories: many(memories),
  documents: many(documents),
  integrations: many(integrations),
  approvals: many(approvals),
  usageEvents: many(usageEvents),
  automations: many(automations),
}));

export const workspacesRelations = relations(workspaces, ({ one, many }) => ({
  owner: one(profiles, { fields: [workspaces.ownerId], references: [profiles.id] }),
  conversations: many(conversations),
  tasks: many(tasks),
  documents: many(documents),
  automations: many(automations),
}));

export const conversationsRelations = relations(conversations, ({ one, many }) => ({
  owner: one(profiles, { fields: [conversations.ownerId], references: [profiles.id] }),
  workspace: one(workspaces, { fields: [conversations.workspaceId], references: [workspaces.id] }),
  activeAgent: one(agents, { fields: [conversations.activeAgentId], references: [agents.id] }),
  messages: many(messages),
  agentRuns: many(agentRuns),
}));

export const messagesRelations = relations(messages, ({ one }) => ({
  conversation: one(conversations, { fields: [messages.conversationId], references: [conversations.id] }),
  agent: one(agents, { fields: [messages.agentId], references: [agents.id] }),
}));
