import React, { useEffect, useState } from 'react';
import { Plus, Trash2, Edit3, X, Search, Users, Phone } from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import { AgentAvatar } from '../../lib/agentVisuals.tsx';
import type {
  AgentDTO,
  AgentRunDTO,
  ModelCatalogItem,
  OrchestrationMode,
  ThinkingLevel,
} from '../../shared/types.ts';

interface AgentTeamsViewProps {
  agents: AgentDTO[];
  models: ModelCatalogItem[];
  onRefreshAgents: () => Promise<void>;
  onChatWithAgent: (agent: AgentDTO) => void;
  onCallAgent?: (agent: AgentDTO) => void;
  onLaunchTeam: (agentIds: number[], mode: OrchestrationMode) => void;
}

const DEFAULT_FORM = {
  name: '',
  roleTitle: '',
  specialty: '',
  category: 'operations',
  systemInstruction: '',
  provider: 'gemini' as 'gemini' | 'openrouter',
  modelId: 'gemini-helium',
  thinkingLevel: 'medium' as ThinkingLevel,
  toolPermissionsText: 'memory.read, tasks.read',
  requiresApprovalText: 'send_email, create_calendar_event',
  maxSteps: 4,
};

type TeamCategory = 'all' | 'personal' | 'dev' | 'creovisia' | 'college' | 'hackathon' | 'creo';

interface TeamPreset {
  name: string;
  category: Exclude<TeamCategory, 'all'>;
  categoryLabel: string;
  description: string;
  slugs: string[];
  mode: 'parallel' | 'sequential';
}

const TEAM_CATEGORIES: Array<{ id: TeamCategory; label: string }> = [
  { id: 'all', label: 'All Teams' },
  { id: 'personal', label: 'Personal' },
  { id: 'dev', label: 'Dev & AI' },
  { id: 'creovisia', label: 'Creovisia' },
  { id: 'college', label: 'College & ECE' },
  { id: 'hackathon', label: 'Hackathon & Career' },
  { id: 'creo', label: 'CREO Ecosystem' },
];

const TEAM_PRESETS: TeamPreset[] = [
  {
    name: 'Strategy & Risk Review',
    category: 'creovisia',
    categoryLabel: 'Creovisia',
    description: 'Pair Atlas and Pulse in parallel to stress-test ideas, trade-offs, and hidden costs.',
    slugs: ['atlas-strategy', 'pulse-finance'],
    mode: 'parallel',
  },
  {
    name: 'Research to Executive Brief',
    category: 'creovisia',
    categoryLabel: 'Creovisia',
    description: 'Have Nova gather insights first, then Kora distill them into crisp executive writing.',
    slugs: ['nova-research', 'kora-comms'],
    mode: 'sequential',
  },
  {
    name: 'Build & Plan Squad',
    category: 'dev',
    categoryLabel: 'Dev & AI',
    description: 'Coordinate Forge, Atlas, and Chrono to architect, sequence, and schedule a project.',
    slugs: ['forge-builder', 'atlas-strategy', 'chrono-schedule'],
    mode: 'sequential',
  },
  {
    name: 'Personal Daily Command',
    category: 'personal',
    categoryLabel: 'Personal',
    description: 'Start and close each day with briefings, time-blocking, weather checks, and captured notes.',
    slugs: ['creo-core', 'chrono-schedule', 'meet-scribe', 'skye-weather'],
    mode: 'sequential',
  },
  {
    name: 'Habit & Life Review Duo',
    category: 'personal',
    categoryLabel: 'Personal',
    description: 'Reflect on wins, missed goals, energy trends, and next week’s priority stack.',
    slugs: ['atlas-strategy', 'chrono-schedule', 'meet-scribe'],
    mode: 'sequential',
  },
  {
    name: 'AI Engineering & Review Crew',
    category: 'dev',
    categoryLabel: 'Dev & AI',
    description: 'Review code, inspect security vulnerabilities, and evaluate open-source models together.',
    slugs: ['forge-builder', 'shield-security', 'hub-models'],
    mode: 'sequential',
  },
  {
    name: 'Autonomous Workflow Architects',
    category: 'dev',
    categoryLabel: 'Dev & AI',
    description: 'Design resilient multi-agent pipelines for LangChain, CrewAI, Dify, and n8n.',
    slugs: ['flow-architect', 'forge-builder', 'hub-models', 'shield-security'],
    mode: 'parallel',
  },
  {
    name: 'Creovisia Growth & Sales Desk',
    category: 'creovisia',
    categoryLabel: 'Creovisia',
    description: 'Run lead outreach, social content calendars, brand visuals, and revenue tracking in parallel.',
    slugs: ['echo-growth', 'kora-comms', 'pixel-design', 'pulse-finance'],
    mode: 'parallel',
  },
  {
    name: 'Client Delivery & Ops',
    category: 'creovisia',
    categoryLabel: 'Creovisia',
    description: 'Turn client requests into proposals, project milestones, meeting recaps, and organized Drive archives.',
    slugs: ['atlas-strategy', 'kora-comms', 'meet-scribe', 'vault-storage'],
    mode: 'sequential',
  },
  {
    name: 'ECE & Academic Research Lab',
    category: 'college',
    categoryLabel: 'College & ECE',
    description: 'Pull arXiv & OpenAlex papers, structure ECE/VLSI concepts, and turn them into concise study guides.',
    slugs: ['sage-scholar', 'lex-knowledge', 'nova-research'],
    mode: 'sequential',
  },
  {
    name: 'Exam & Study Coach Squad',
    category: 'college',
    categoryLabel: 'College & ECE',
    description: 'Build personalized revision timetables, notes-to-quiz drills, and deadline trackers.',
    slugs: ['chrono-schedule', 'sage-scholar', 'lex-knowledge'],
    mode: 'sequential',
  },
  {
    name: 'Hackathon War Room',
    category: 'hackathon',
    categoryLabel: 'Hackathon & Career',
    description: 'Validate ideas, architect the MVP, polish UI/UX, and craft a sharp pitch deck in parallel.',
    slugs: ['atlas-strategy', 'forge-builder', 'pixel-design', 'echo-growth'],
    mode: 'parallel',
  },
  {
    name: 'Career & Internship Launchpad',
    category: 'hackathon',
    categoryLabel: 'Hackathon & Career',
    description: 'Upgrade resumes, scout internships, research target teams, and draft standout LinkedIn posts.',
    slugs: ['nova-research', 'kora-comms', 'echo-growth', 'atlas-strategy'],
    mode: 'sequential',
  },
  {
    name: 'CREO Full Command Council',
    category: 'creo',
    categoryLabel: 'CREO Ecosystem',
    description: 'Run daily standups, resolve conflicting proposals, and generate unified OS activity reports.',
    slugs: ['creo-core', 'atlas-strategy', 'forge-builder', 'nova-research', 'pulse-finance'],
    mode: 'parallel',
  },
  {
    name: 'Memory & Governance Guardrails',
    category: 'creo',
    categoryLabel: 'CREO Ecosystem',
    description: 'Curate long-term memory, enforce human approval gates, audit security, and safeguard backups.',
    slugs: ['creo-core', 'lex-knowledge', 'shield-security', 'vault-storage'],
    mode: 'sequential',
  },
];

export const AgentTeamsView: React.FC<AgentTeamsViewProps> = ({
  agents,
  models,
  onRefreshAgents,
  onChatWithAgent,
  onCallAgent,
  onLaunchTeam,
}) => {
  const [tab, setTab] = useState<'agents' | 'teams' | 'runs'>('agents');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [teamFilter, setTeamFilter] = useState<TeamCategory>('all');
  const [runs, setRuns] = useState<AgentRunDTO[]>([]);
  const [loadingRuns, setLoadingRuns] = useState(false);
  const [editing, setEditing] = useState<AgentDTO | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(DEFAULT_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadRuns = async () => {
    setLoadingRuns(true);
    try {
      const res = await authFetch('/api/agent-runs');
      if (res.ok) {
        const data = await res.json();
        setRuns(data.runs ?? []);
      }
    } finally {
      setLoadingRuns(false);
    }
  };

  useEffect(() => {
    if (tab === 'runs') void loadRuns();
  }, [tab]);

  const categories = ['all', ...Array.from(new Set(agents.map((a) => a.category.toLowerCase())))];

  const filteredAgents = agents.filter((a) => {
    const matchCat = categoryFilter === 'all' || a.category.toLowerCase() === categoryFilter;
    const q = search.trim().toLowerCase();
    const matchQ =
      !q ||
      a.name.toLowerCase().includes(q) ||
      a.roleTitle.toLowerCase().includes(q) ||
      a.specialty.toLowerCase().includes(q);
    return matchCat && matchQ;
  });

  const openCreate = () => {
    setEditing(null);
    setForm(DEFAULT_FORM);
    setCreating(true);
    setError(null);
  };

  const openEdit = (agent: AgentDTO) => {
    setCreating(false);
    setEditing(agent);
    setForm({
      name: agent.name,
      roleTitle: agent.roleTitle,
      specialty: agent.specialty,
      category: agent.category,
      systemInstruction: agent.systemInstruction,
      provider: agent.provider,
      modelId: agent.modelId,
      thinkingLevel: agent.thinkingLevel,
      toolPermissionsText: (agent.toolPermissions ?? []).join(', '),
      requiresApprovalText: (agent.requiresApprovalFor ?? []).join(', '),
      maxSteps: agent.maxSteps,
    });
    setError(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const payload = {
      name: form.name.trim(),
      roleTitle: form.roleTitle.trim(),
      specialty: form.specialty.trim(),
      category: form.category.trim(),
      systemInstruction: form.systemInstruction.trim(),
      provider: form.provider,
      modelId: form.modelId,
      thinkingLevel: form.thinkingLevel,
      toolPermissions: form.toolPermissionsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      requiresApprovalFor: form.requiresApprovalText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      maxSteps: Number(form.maxSteps),
    };

    try {
      const res = editing
        ? await authFetch(`/api/agents/${editing.id}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          })
        : await authFetch('/api/agents', { method: 'POST', body: JSON.stringify(payload) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save agent.');
      await onRefreshAgents();
      setCreating(false);
      setEditing(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save agent.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEnabled = async (agent: AgentDTO) => {
    try {
      await authFetch(`/api/agents/${agent.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isEnabled: !agent.isEnabled }),
      });
      await onRefreshAgents();
    } catch (err) {
      console.error('Toggle failed:', err);
    }
  };

  const handleDelete = async (agent: AgentDTO) => {
    try {
      const res = await authFetch(`/api/agents/${agent.id}`, { method: 'DELETE' });
      if (!res.ok) {
        const d = await res.json();
        setError(d.error || 'Could not delete agent.');
        return;
      }
      await onRefreshAgents();
    } catch (err) {
      console.error('Delete agent failed:', err);
    }
  };

  const showModal = creating || editing !== null;

  return (
    <div className="p-6 sm:p-8 space-y-6">
      {/* Top Bar matching Screenshot 3 */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-6 border-b border-transparent">
          {(
            [
              { id: 'agents', label: 'Agents' },
              { id: 'teams', label: 'Agent Teams' },
              { id: 'runs', label: 'Traces' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`pb-2 text-sm font-semibold transition-colors whitespace-nowrap border-b-2 ${
                tab === t.id
                  ? 'border-[#5BE49B] text-[#EBF2EE]'
                  : 'border-transparent text-[#8FA097] hover:text-[#EBF2EE]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {tab === 'agents' && (
            <div className="relative">
              <Search className="w-4 h-4 text-[#7F9187] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search agents..."
                className="w-56 sm:w-64 rounded-full border border-[#28352E] bg-[#171F1B] pl-9 pr-4 py-2 text-xs text-[#EBF2EE] placeholder:text-[#788A80] focus:border-[#4ADE80]/50 focus:outline-none"
              />
            </div>
          )}
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#D7F2DE] px-4 py-2 text-xs font-semibold text-[#0C1A12] hover:bg-[#C3E9CE] transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Create My Own Agent
          </button>
        </div>
      </div>

      {/* Category Filter Row */}
      {tab === 'agents' && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                categoryFilter === cat
                  ? 'bg-[#2C3A32] text-[#EBF2EE]'
                  : 'text-[#96A79D] hover:bg-[#1A241E] hover:text-[#EBF2EE]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-200">
          {error}
        </div>
      )}

      {tab === 'agents' && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredAgents.map((agent) => (
            <div
              key={agent.id}
              className="group flex flex-col justify-between rounded-2xl border border-[#25312B] bg-[#18201C] p-5 transition-colors hover:border-[#394E42]"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3.5 min-w-0">
                  <AgentAvatar agent={agent} size="lg" />
                  <div className="min-w-0">
                    <h3 className="font-display text-[15px] font-semibold text-[#EBF2EE] truncate">
                      {agent.name}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-[#95A69C] line-clamp-2">
                      {agent.specialty}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {onCallAgent && (
                    <button
                      type="button"
                      onClick={() => onCallAgent(agent)}
                      title={`Call ${agent.name}`}
                      aria-label={`Voice call with ${agent.name}`}
                      className="flex h-8 w-8 items-center justify-center rounded-full border border-[#2B3931] bg-[#202B25] text-[#5BE49B] hover:border-[#4ADE80]/50 hover:bg-[#243B2E] transition-colors"
                    >
                      <Phone className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onChatWithAgent(agent)}
                    className="shrink-0 rounded-full bg-[#24302A] px-3.5 py-1.5 text-xs font-semibold text-[#EBF2EE] hover:bg-[#2F4839] hover:text-[#5BE49B] transition-colors"
                  >
                    Chat
                  </button>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-[#222D27] flex items-center justify-between gap-2 text-xs">
                <span className="text-[#7F9187] font-mono truncate">{agent.modelId}</span>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleToggleEnabled(agent)}
                    className={`font-medium ${
                      agent.isEnabled ? 'text-[#5BE49B]' : 'text-[#7F9187]'
                    }`}
                  >
                    {agent.isEnabled ? 'Active' : 'Paused'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(agent)}
                    className="inline-flex items-center gap-1 text-[#A2B3A9] hover:text-white"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  {!agent.isBuiltIn && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(agent)}
                      className="text-[#7F9187] hover:text-rose-400"
                      aria-label={`Delete ${agent.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'teams' && (
        <div className="space-y-5">
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {TEAM_CATEGORIES.map((cat) => {
              const count =
                cat.id === 'all'
                  ? TEAM_PRESETS.length
                  : TEAM_PRESETS.filter((p) => p.category === cat.id).length;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setTeamFilter(cat.id)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    teamFilter === cat.id
                      ? 'bg-[#2C3A32] text-[#EBF2EE]'
                      : 'text-[#96A79D] hover:bg-[#1A241E] hover:text-[#EBF2EE]'
                  }`}
                >
                  {cat.label} ({count})
                </button>
              );
            })}
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {TEAM_PRESETS.filter((p) => teamFilter === 'all' || p.category === teamFilter).map(
              (preset) => {
                const members = preset.slugs
                  .map((slug) => agents.find((a) => a.slug === slug))
                  .filter((a): a is AgentDTO => Boolean(a));
                return (
                  <div
                    key={preset.name}
                    className="flex flex-col justify-between rounded-2xl border border-[#25312B] bg-[#18201C] p-5 transition-colors hover:border-[#394E42]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-4">
                        <div className="flex items-center -space-x-2">
                          {members.map((m) => (
                            <AgentAvatar
                              key={m.id}
                              agent={m}
                              size="sm"
                              className="ring-2 ring-[#18201C]"
                            />
                          ))}
                        </div>
                        <span className="text-[10px] font-medium text-[#8FA097]">
                          {preset.categoryLabel}
                        </span>
                      </div>
                      <h3 className="font-display text-base font-semibold text-[#EBF2EE]">
                        {preset.name}
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#95A69C]">
                        {preset.description}
                      </p>
                      <p className="mt-2.5 text-[11px] text-[#7F9187]">
                        {members.map((m) => m.name).join(' · ')}
                      </p>
                    </div>
                    <div className="mt-5 pt-3 border-t border-[#222D27] flex items-center justify-between gap-2">
                      <span className="text-xs text-[#7F9187] capitalize">
                        {preset.mode} · {members.length} agents
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onLaunchTeam(
                            members.map((m) => m.id),
                            preset.mode
                          )
                        }
                        disabled={members.length === 0}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#243B2E] px-3.5 py-1.5 text-xs font-semibold text-[#5BE49B] hover:bg-[#2F4C3C] disabled:opacity-40"
                      >
                        <Users className="w-3.5 h-3.5" />
                        Start Team Chat
                      </button>
                    </div>
                  </div>
                );
              }
            )}
          </div>
        </div>
      )}

      {tab === 'runs' && (
        <div className="rounded-2xl border border-[#25312B] bg-[#18201C] overflow-hidden">
          {loadingRuns ? (
            <div className="p-6 text-sm text-[#8FA097]">Loading execution traces...</div>
          ) : runs.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#8FA097]">
              No execution traces recorded yet. Start a conversation in Messenger to inspect runs.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="border-b border-[#25312B] text-xs text-[#7F9187]">
                  <tr>
                    <th className="px-5 py-3 font-medium">Agent</th>
                    <th className="px-4 py-3 font-medium">Mode</th>
                    <th className="px-4 py-3 font-medium">Depth</th>
                    <th className="px-4 py-3 font-medium">Model</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Tokens</th>
                    <th className="px-5 py-3 font-medium text-right">Latency</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#222D27]">
                  {runs.map((run) => (
                    <tr key={run.id} className="hover:bg-[#1E2823]">
                      <td className="px-5 py-3 font-medium text-[#EBF2EE] whitespace-nowrap">
                        {run.agentName || 'CREO Core'}
                      </td>
                      <td className="px-4 py-3 text-[#95A69C] capitalize">{run.executionMode}</td>
                      <td className="px-4 py-3 font-mono tabular-nums text-[#8FA097]">{run.depth}</td>
                      <td className="px-4 py-3 font-mono text-xs text-[#8FA097]">{run.modelId}</td>
                      <td className="px-4 py-3">
                        <span
                          className={
                            run.status === 'completed'
                              ? 'text-[#5BE49B]'
                              : run.status === 'failed'
                              ? 'text-rose-300'
                              : 'text-amber-300'
                          }
                        >
                          {run.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#CFE0D6]">
                        {run.tokenEstimate.toLocaleString()}
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-[#8FA097]">
                        {run.latencyMs}ms
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#2D3B33] bg-[#141B17] p-6">
            <div className="flex items-center justify-between border-b border-[#25312B] pb-4">
              <h2 className="font-display text-lg font-semibold text-[#EBF2EE]">
                {editing ? `Configure ${editing.name}` : 'Create Custom Agent'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setCreating(false);
                  setEditing(null);
                }}
                className="text-[#8FA097] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSave(e)} className="mt-5 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs text-[#8FA097] mb-1.5">Name</label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full rounded-xl border border-[#2A3830] bg-[#0F1412] px-3 py-2 text-sm text-[#EBF2EE]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#8FA097] mb-1.5">Role Title</label>
                  <input
                    required
                    value={form.roleTitle}
                    onChange={(e) => setForm({ ...form, roleTitle: e.target.value })}
                    className="w-full rounded-xl border border-[#2A3830] bg-[#0F1412] px-3 py-2 text-sm text-[#EBF2EE]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#8FA097] mb-1.5">Specialty Summary</label>
                <input
                  required
                  value={form.specialty}
                  onChange={(e) => setForm({ ...form, specialty: e.target.value })}
                  className="w-full rounded-xl border border-[#2A3830] bg-[#0F1412] px-3 py-2 text-sm text-[#EBF2EE]"
                />
              </div>

              <div>
                <label className="block text-xs text-[#8FA097] mb-1.5">System Instructions</label>
                <textarea
                  required
                  rows={4}
                  value={form.systemInstruction}
                  onChange={(e) => setForm({ ...form, systemInstruction: e.target.value })}
                  className="w-full rounded-xl border border-[#2A3830] bg-[#0F1412] px-3 py-2 text-sm text-[#EBF2EE]"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs text-[#8FA097] mb-1.5">Model</label>
                  <select
                    value={`${form.provider}::${form.modelId}`}
                    onChange={(e) => {
                      const [prov, mod] = e.target.value.split('::');
                      setForm({ ...form, provider: prov as 'gemini' | 'openrouter', modelId: mod });
                    }}
                    className="w-full rounded-xl border border-[#2A3830] bg-[#0F1412] px-3 py-2 text-sm text-[#EBF2EE]"
                  >
                    {models.map((m) => (
                      <option key={`${m.provider}::${m.id}`} value={`${m.provider}::${m.id}`}>
                        {m.label}
                        {!m.available ? ' (Unconfigured)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[#8FA097] mb-1.5">Reasoning Level</label>
                  <select
                    value={form.thinkingLevel}
                    onChange={(e) =>
                      setForm({ ...form, thinkingLevel: e.target.value as ThinkingLevel })
                    }
                    className="w-full rounded-xl border border-[#2A3830] bg-[#0F1412] px-3 py-2 text-sm text-[#EBF2EE]"
                  >
                    <option value="minimal">Minimal</option>
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[#8FA097] mb-1.5">Max Steps</label>
                  <input
                    type="number"
                    min={1}
                    max={6}
                    value={form.maxSteps}
                    onChange={(e) => setForm({ ...form, maxSteps: Number(e.target.value) })}
                    className="w-full rounded-xl border border-[#2A3830] bg-[#0F1412] px-3 py-2 text-sm text-[#EBF2EE] font-mono"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs text-[#8FA097] mb-1.5">Tool Permissions</label>
                  <input
                    value={form.toolPermissionsText}
                    onChange={(e) => setForm({ ...form, toolPermissionsText: e.target.value })}
                    className="w-full rounded-xl border border-[#2A3830] bg-[#0F1412] px-3 py-2 text-xs font-mono text-[#CFE0D6]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#8FA097] mb-1.5">Requires Approval For</label>
                  <input
                    value={form.requiresApprovalText}
                    onChange={(e) => setForm({ ...form, requiresApprovalText: e.target.value })}
                    className="w-full rounded-xl border border-[#2A3830] bg-[#0F1412] px-3 py-2 text-xs font-mono text-[#CFE0D6]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-[#25312B]">
                <button
                  type="button"
                  onClick={() => {
                    setCreating(false);
                    setEditing(null);
                  }}
                  className="rounded-full border border-[#2B3931] px-4 py-2 text-xs text-[#CBDAD1] hover:bg-[#1E2823]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-full bg-[#D7F2DE] px-5 py-2 text-xs font-semibold text-[#0C1A12] hover:bg-[#C3E9CE] disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Agent'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
