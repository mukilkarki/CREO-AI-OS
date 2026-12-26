import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  ChevronRight,
  Loader2,
  Plug,
  Settings,
  Briefcase,
  XCircle,
} from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import { processAvatarFileToDataUrl } from '../../lib/avatar.ts';
import { AgentAvatar } from '../../lib/agentVisuals.tsx';
import type {
  AgentDTO,
  AgentRunDTO,
  ApprovalDTO,
  NavSection,
  OrchestrationMode,
  ProfileDTO,
  TaskDTO,
  WorkspaceDTO,
} from '../../shared/types.ts';

interface HomeViewProps {
  profile: ProfileDTO;
  workspaces: WorkspaceDTO[];
  activeWorkspace: WorkspaceDTO;
  agents: AgentDTO[];
  usageToday: { totalTokens: number; dailyLimit: number; calls: number };
  onNavigate: (nav: NavSection) => void;
  onSwitchWorkspace: (id: number) => void;
  onLaunchPrompt: (
    prompt: string,
    mode?: OrchestrationMode,
    options?: { agentId?: number; agentIds?: number[] }
  ) => void;
  onApprovalsChanged: () => void;
  onProfileUpdated: (profile: ProfileDTO) => void;
}

const QUICK_WORKFLOWS = [
  {
    title: 'Prioritize this week',
    detail: 'Rank high-leverage goals and protect deep-work blocks.',
    mode: 'sequential' as const,
    prompt:
      'Help me prioritize my top 3 objectives for this week, outline clear milestones, and suggest a focused daily schedule.',
  },
  {
    title: 'Stress-test a decision',
    detail: 'Run Strategy and Risk specialists in parallel with synthesis.',
    mode: 'parallel' as const,
    prompt:
      'Evaluate the upside, hidden costs, and reversibility of my next big personal or project decision. Ask 3 clarifying questions first.',
  },
  {
    title: 'Draft a reply',
    detail: 'Compose a clear message paused behind your approval popup.',
    mode: 'auto' as const,
    prompt:
      'Draft a crisp weekly progress update covering completed wins, blockers, and next priorities. Queue it for review.',
  },
];

export const HomeView: React.FC<HomeViewProps> = ({
  profile,
  workspaces,
  activeWorkspace,
  agents,
  usageToday,
  onNavigate,
  onSwitchWorkspace,
  onLaunchPrompt,
  onApprovalsChanged,
  onProfileUpdated,
}) => {
  const [tab, setTab] = useState<'overview' | 'approvals' | 'runs'>('overview');
  const [tasks, setTasks] = useState<TaskDTO[]>([]);
  const [runs, setRuns] = useState<AgentRunDTO[]>([]);
  const [approvals, setApprovals] = useState<ApprovalDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingAvatar(true);
    setError(null);
    try {
      const dataUrl = await processAvatarFileToDataUrl(file);
      const res = await authFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ avatarUrl: dataUrl }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update profile photo.');
      onProfileUpdated(data.profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload profile photo.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const loadHub = async () => {
    setLoading(true);
    setError(null);
    try {
      const [tasksRes, runsRes, appRes] = await Promise.all([
        authFetch(`/api/tasks?workspaceId=${activeWorkspace.id}`),
        authFetch('/api/agent-runs'),
        authFetch('/api/approvals'),
      ]);
      if (!tasksRes.ok || !runsRes.ok || !appRes.ok) {
        throw new Error('Failed to load your personal hub.');
      }
      const [tasksJson, runsJson, appJson] = await Promise.all([
        tasksRes.json(),
        runsRes.json(),
        appRes.json(),
      ]);
      setTasks(tasksJson.tasks ?? []);
      setRuns(runsJson.runs ?? []);
      setApprovals((appJson.approvals ?? []).filter((a: ApprovalDTO) => a.status === 'pending'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadHub();
  }, [activeWorkspace.id]);

  const handleDecision = async (id: number, decision: 'approved' | 'rejected') => {
    try {
      const res = await authFetch(`/api/approvals/${id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      if (res.ok) {
        setApprovals((prev) => prev.filter((a) => a.id !== id));
        onApprovalsChanged();
      }
    } catch (err) {
      console.error('Approval decision failed:', err);
    }
  };

  const openTasks = tasks.filter((t) => t.status !== 'completed');
  const enabledAgents = agents.filter((a) => a.isEnabled);
  const initial = (profile.displayName || profile.email || 'U').charAt(0).toUpperCase();
  const budgetPct = Math.min(
    100,
    Math.round((usageToday.totalTokens / Math.max(1, usageToday.dailyLimit)) * 100)
  );
  const otherWorkspace = workspaces.find((w) => w.id !== activeWorkspace.id);

  return (
    <div className="grid h-full min-h-[calc(100vh-1.5rem)] lg:grid-cols-12">
      {/* Left Main Personal Profile / Hub Canvas */}
      <div className="lg:col-span-8 xl:col-span-9 flex flex-col border-b lg:border-b-0 lg:border-r border-[#222D27]">
        {/* Header Profile Banner (Screenshot 1 layout, 100% personal stats) */}
        <div className="px-6 pt-8 pb-0 sm:px-10 bg-gradient-to-b from-[#17211C] to-[#121815]">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-5">
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                disabled={uploadingAvatar}
                title="Change profile photo"
                aria-label="Change profile photo"
                className="group relative h-20 w-20 sm:h-24 sm:w-24 rounded-full overflow-hidden border-2 border-[#2E3F35] bg-[#21382B] shrink-0 flex items-center justify-center hover:border-[#5BE49B] transition-colors cursor-pointer"
              >
                {profile.avatarUrl ? (
                  <img
                    src={profile.avatarUrl}
                    alt={profile.displayName || 'Profile'}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span className="font-display text-3xl font-semibold text-[#D7F2DE]">
                    {initial}
                  </span>
                )}
                <span className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity">
                  {uploadingAvatar ? (
                    <Loader2 className="w-5 h-5 text-[#EBF2EE] animate-spin" />
                  ) : (
                    <Camera className="w-5 h-5 text-[#EBF2EE]" />
                  )}
                </span>
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={(e) => void handleAvatarSelected(e)}
                className="hidden"
              />
              <div className="min-w-0">
                <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#EBF2EE] truncate">
                  {profile.displayName || 'Personal Hub'}
                </h1>
                <p className="mt-1 text-sm text-[#8FA097] truncate">
                  {profile.email} · {activeWorkspace.mode === 'personal' ? 'Personal' : 'Business'} ({activeWorkspace.name})
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {otherWorkspace && (
                <button
                  type="button"
                  onClick={() => onSwitchWorkspace(otherWorkspace.id)}
                  title={`Switch to ${otherWorkspace.name}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#2B3931] bg-[#18201C] px-3.5 py-2 text-xs font-medium text-[#CFE0D6] hover:border-[#4ADE80]/40 hover:text-white whitespace-nowrap"
                >
                  <Briefcase className="w-3.5 h-3.5" />
                  <span>{otherWorkspace.mode === 'personal' ? 'Personal' : 'Business'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('integrations')}
                title="Integrations"
                aria-label="Integrations"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[#2B3931] bg-[#18201C] text-[#A2B3A9] hover:border-[#4ADE80]/40 hover:text-[#EBF2EE]"
              >
                <Plug className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                title="Settings"
                aria-label="Settings"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[#2B3931] bg-[#18201C] text-[#A2B3A9] hover:border-[#4ADE80]/40 hover:text-[#EBF2EE]"
              >
                <Settings className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Personal KPI Numbers (replacing public social stats with real workspace metrics) */}
          <div className="mt-7 flex flex-wrap items-center gap-8 sm:gap-12">
            <div>
              <div className="font-mono text-xl font-semibold tabular-nums text-[#EBF2EE]">
                {enabledAgents.length}
              </div>
              <div className="text-xs text-[#8FA097]">Active Agents</div>
            </div>
            <div>
              <div className="font-mono text-xl font-semibold tabular-nums text-[#EBF2EE]">
                {loading ? '—' : openTasks.length}
              </div>
              <div className="text-xs text-[#8FA097]">Open Tasks</div>
            </div>
            <div>
              <div
                className={`font-mono text-xl font-semibold tabular-nums ${
                  approvals.length > 0 ? 'text-[#5BE49B]' : 'text-[#EBF2EE]'
                }`}
              >
                {loading ? '—' : approvals.length}
              </div>
              <div className="text-xs text-[#8FA097]">Approvals Waiting</div>
            </div>
            <div>
              <div className="font-mono text-xl font-semibold tabular-nums text-[#EBF2EE]">
                {budgetPct}%
              </div>
              <div className="text-xs text-[#8FA097]">Daily Token Limit</div>
            </div>
          </div>

          {/* Underline Tabs */}
          <div className="mt-7 flex items-center gap-7 border-b border-[#222D27]">
            {(
              [
                { id: 'overview', label: 'Overview' },
                { id: 'approvals', label: `Approvals${approvals.length > 0 ? ` (${approvals.length})` : ''}` },
                { id: 'runs', label: 'Recent Runs' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`pb-3 text-sm font-medium transition-colors whitespace-nowrap border-b-2 -mb-px ${
                  tab === t.id
                    ? 'border-[#5BE49B] text-[#EBF2EE]'
                    : 'border-transparent text-[#8FA097] hover:text-[#CFE0D6]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Main Tab Content */}
        <div className="flex-1 p-6 sm:p-10 space-y-6">
          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
              {error}
            </div>
          )}

          {tab === 'overview' && (
            <>
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h2 className="font-display text-base font-semibold text-[#EBF2EE]">
                    Quick Workflows
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('automations')}
                    className="text-xs text-[#5BE49B] hover:text-[#86EFAC]"
                  >
                    Browse automations
                  </button>
                </div>
                <div className="grid gap-4 md:grid-cols-3">
                  {QUICK_WORKFLOWS.map((item) => (
                    <button
                      key={item.title}
                      type="button"
                      onClick={() => onLaunchPrompt(item.prompt, item.mode)}
                      className="group flex flex-col justify-between rounded-2xl border border-[#25312B] bg-[#171F1B] p-5 text-left transition-colors hover:border-[#3D5548] hover:bg-[#1B2520]"
                    >
                      <div>
                        <div className="text-xs text-[#7F9187] capitalize">{item.mode} mode</div>
                        <h3 className="mt-1.5 font-display text-[15px] font-semibold text-[#EBF2EE]">
                          {item.title}
                        </h3>
                        <p className="mt-1.5 text-[13px] leading-relaxed text-[#95A69C]">
                          {item.detail}
                        </p>
                      </div>
                      <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-[#5BE49B]">
                        <span>Start in Messenger</span>
                        <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="font-display text-base font-semibold text-[#EBF2EE]">
                    Open Tasks
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('tasks')}
                    className="text-xs text-[#8FA097] hover:text-[#EBF2EE]"
                  >
                    Open Tasks
                  </button>
                </div>
                {loading ? (
                  <div className="h-24 rounded-2xl bg-[#171F1B] animate-pulse" />
                ) : openTasks.length === 0 ? (
                  <div className="rounded-2xl border border-[#25312B] bg-[#151C18] px-6 py-8 text-center text-sm text-[#8FA097]">
                    No open tasks in {activeWorkspace.name}. Create one in Tasks or ask CREO Core to break down a project.
                  </div>
                ) : (
                  <div className="divide-y divide-[#222D27] rounded-2xl border border-[#25312B] bg-[#171F1B]">
                    {openTasks.slice(0, 5).map((task) => (
                      <div
                        key={task.id}
                        className="flex items-center justify-between gap-4 px-5 py-3.5 text-sm"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium text-[#EBF2EE]">{task.title}</div>
                          <div className="mt-0.5 text-xs text-[#7F9187] capitalize">
                            {task.priority} priority · {task.status.replace('_', ' ')}
                          </div>
                        </div>
                        {task.dueDate && (
                          <span className="font-mono text-xs tabular-nums text-[#8FA097] shrink-0">
                            {new Date(task.dueDate).toLocaleDateString()}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {tab === 'approvals' && (
            <div className="space-y-3">
              {approvals.length === 0 ? (
                <div className="rounded-2xl border border-[#25312B] bg-[#151C18] px-6 py-10 text-center text-sm text-[#8FA097]">
                  Nothing waiting for approval. Consequential actions proposed by your agents will pause here for review.
                </div>
              ) : (
                approvals.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-[#25312B] bg-[#171F1B] p-5"
                  >
                    <div className="text-xs text-[#5BE49B] capitalize">
                      {item.actionType.replace(/_/g, ' ')} · {item.riskLevel} risk
                    </div>
                    <div className="mt-1 text-base font-semibold text-[#EBF2EE]">{item.title}</div>
                    <p className="mt-1 text-sm text-[#95A69C]">{item.description}</p>
                    <div className="mt-4 flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => void handleDecision(item.id, 'approved')}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#D7F2DE] px-4 py-1.5 text-xs font-semibold text-[#0C1A12] hover:bg-[#C3E9CE]"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDecision(item.id, 'rejected')}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#2D3B33] bg-[#1E2823] px-4 py-1.5 text-xs font-medium text-[#CBDAD1] hover:text-white"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'runs' && (
            <div className="rounded-2xl border border-[#25312B] bg-[#171F1B] overflow-hidden">
              {runs.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#8FA097]">
                  No agent runs yet. Start a conversation in Messenger to see live traces here.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[13px]">
                    <thead className="border-b border-[#25312B] text-xs text-[#7F9187]">
                      <tr>
                        <th className="px-5 py-3 font-medium">Agent</th>
                        <th className="px-4 py-3 font-medium">Mode</th>
                        <th className="px-4 py-3 font-medium">Status</th>
                        <th className="px-4 py-3 font-medium text-right">Tokens</th>
                        <th className="px-5 py-3 font-medium text-right">Latency</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#222D27]">
                      {runs.slice(0, 12).map((run) => (
                        <tr key={run.id} className="hover:bg-[#1D2722]">
                          <td className="px-5 py-3 font-medium text-[#EBF2EE] whitespace-nowrap">
                            {run.agentName || 'CREO Core'}
                          </td>
                          <td className="px-4 py-3 text-[#95A69C] capitalize">{run.executionMode}</td>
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
        </div>
      </div>

      {/* Right Column: Quick-Launch Specialist Agents (Screenshot 1) */}
      <aside className="lg:col-span-4 xl:col-span-3 p-6 sm:p-8 flex flex-col">
        <h2 className="font-display text-lg font-semibold text-[#EBF2EE] mb-5">Agents</h2>
        <div className="space-y-2">
          {enabledAgents.slice(0, 7).map((agent) => (
            <button
              key={agent.id}
              type="button"
              onClick={() =>
                onLaunchPrompt(`Hi ${agent.name}, how can you help me today?`, 'single', {
                  agentId: agent.id,
                })
              }
              className="group w-full flex items-center gap-3.5 rounded-xl px-2.5 py-2.5 text-left transition-colors hover:bg-[#1A241E]"
            >
              <AgentAvatar agent={agent} size="md" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold text-[#EBF2EE] group-hover:text-[#5BE49B] transition-colors">
                  {agent.name}
                </div>
                <div className="truncate text-xs text-[#7F9187]">{agent.roleTitle}</div>
              </div>
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => onNavigate('agents')}
          className="mt-6 inline-flex items-center justify-center gap-1 text-xs font-medium text-[#A2B3A9] hover:text-[#EBF2EE]"
        >
          <span>Show all</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </aside>
    </div>
  );
};
