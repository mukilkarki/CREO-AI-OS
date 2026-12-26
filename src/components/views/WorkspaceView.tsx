import React, { useEffect, useState } from 'react';
import { Plus, CheckCircle2, XCircle } from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import type { ApprovalDTO, WorkspaceDTO, WorkspaceMode } from '../../shared/types.ts';

interface WorkspaceViewProps {
  workspaces: WorkspaceDTO[];
  activeWorkspace: WorkspaceDTO;
  onSelectWorkspace: (id: number) => void;
  onRefreshWorkspaces: () => Promise<void>;
  onApprovalsChanged: () => void;
}

export const WorkspaceView: React.FC<WorkspaceViewProps> = ({
  workspaces,
  activeWorkspace,
  onSelectWorkspace,
  onRefreshWorkspaces,
  onApprovalsChanged,
}) => {
  const [tab, setTab] = useState<'workspaces' | 'approvals'>('workspaces');
  const [approvals, setApprovals] = useState<ApprovalDTO[]>([]);
  const [loadingApprovals, setLoadingApprovals] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ name: '', mode: 'business' as WorkspaceMode, description: '' });
  const [error, setError] = useState<string | null>(null);

  const loadApprovals = async () => {
    setLoadingApprovals(true);
    try {
      const res = await authFetch('/api/approvals');
      if (res.ok) {
        const data = await res.json();
        setApprovals(data.approvals ?? []);
      }
    } finally {
      setLoadingApprovals(false);
    }
  };

  useEffect(() => {
    void loadApprovals();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await authFetch('/api/workspaces', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      if (!res.ok) throw new Error('Failed to create workspace.');
      setForm({ name: '', mode: 'business', description: '' });
      setShowCreate(false);
      await onRefreshWorkspaces();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create workspace.');
    }
  };

  const handleDecision = async (id: number, decision: 'approved' | 'rejected') => {
    const res = await authFetch(`/api/approvals/${id}/decide`, {
      method: 'POST',
      body: JSON.stringify({ decision }),
    });
    if (res.ok) {
      await loadApprovals();
      onApprovalsChanged();
    }
  };

  const pendingCount = approvals.filter((a) => a.status === 'pending').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-50">
            Workspace
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Separate Personal and Business contexts and control consequential external actions.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 rounded-lg bg-[#0F1512] p-1 border border-[#25312B]/80">
            <button
              type="button"
              onClick={() => setTab('workspaces')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                tab === 'workspaces' ? 'bg-slate-800 text-[#7EEBA9]' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Workspaces ({workspaces.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('approvals')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                tab === 'approvals' ? 'bg-slate-800 text-[#7EEBA9]' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Approvals ({pendingCount})
            </button>
          </div>
          {tab === 'workspaces' && (
            <button
              type="button"
              onClick={() => setShowCreate((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#D7F2DE] px-3.5 py-2 text-xs font-semibold text-[#0C1A12] hover:bg-[#C3E9CE]"
            >
              <Plus className="w-4 h-4" />
              New Workspace
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-200">
          {error}
        </div>
      )}

      {tab === 'workspaces' ? (
        <div className="space-y-5">
          {showCreate && (
            <form
              onSubmit={(e) => void handleCreate(e)}
              className="rounded-xl border border-[#2C3A32]/80 bg-[#18201C] p-5 space-y-4"
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <input
                  required
                  placeholder="Workspace name"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="rounded-lg border border-[#2C3A32] bg-[#0F1512] px-3 py-2 text-sm text-slate-100"
                />
                <select
                  value={form.mode}
                  onChange={(e) => setForm({ ...form, mode: e.target.value as WorkspaceMode })}
                  className="rounded-lg border border-[#2C3A32] bg-[#0F1512] px-3 py-2 text-sm text-slate-100"
                >
                  <option value="business">Business mode</option>
                  <option value="personal">Personal mode</option>
                </select>
              </div>
              <input
                placeholder="Short description"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="w-full rounded-lg border border-[#2C3A32] bg-[#0F1512] px-3 py-2 text-sm text-slate-100"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-lg border border-[#2C3A32] px-3.5 py-1.5 text-xs text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#D7F2DE] px-4 py-1.5 text-xs font-semibold text-[#0C1A12]"
                >
                  Create Workspace
                </button>
              </div>
            </form>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            {workspaces.map((ws) => {
              const isActive = ws.id === activeWorkspace.id;
              return (
                <div
                  key={ws.id}
                  className={`rounded-xl border p-5 bg-[#18201C] ${
                    isActive ? 'border-[#4ADE80]/50' : 'border-[#25312B]/80'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs text-slate-500 capitalize">
                        {ws.mode} mode · {ws.defaultModel}
                      </div>
                      <h3 className="mt-1 font-display text-lg font-semibold text-slate-100">
                        {ws.name}
                      </h3>
                    </div>
                    {isActive ? (
                      <span className="text-xs font-medium text-[#5BE49B]">Active</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSelectWorkspace(ws.id)}
                        className="rounded-md border border-[#2C3A32] px-3 py-1 text-xs text-slate-300 hover:border-[#4ADE80]/40 hover:text-[#C7F5D8]"
                      >
                        Switch
                      </button>
                    )}
                  </div>
                  <p className="mt-2.5 text-sm text-slate-400 leading-relaxed">
                    {ws.description || 'Isolated tasks, conversations, documents, and scoped memory.'}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-[#25312B]/80 bg-[#18201C] overflow-hidden">
          {loadingApprovals ? (
            <div className="p-6 text-sm text-slate-400">Loading approval records...</div>
          ) : approvals.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              No approval requests recorded yet. When an agent proposes sending an email or creating a calendar event, it will pause here for explicit authorization.
            </div>
          ) : (
            <div className="divide-y divide-[#222D27]/70">
              {approvals.map((a) => (
                <div key={a.id} className="p-5 flex flex-wrap items-start justify-between gap-4">
                  <div className="max-w-2xl">
                    <div className="text-xs text-slate-400 capitalize">
                      {a.actionType.replace(/_/g, ' ')} · {a.riskLevel} risk ·{' '}
                      <span
                        className={
                          a.status === 'pending'
                            ? 'text-amber-300'
                            : a.status === 'approved' || a.status === 'executed'
                            ? 'text-emerald-300'
                            : 'text-rose-300'
                        }
                      >
                        {a.status}
                      </span>
                    </div>
                    <h3 className="mt-1 font-display text-[15px] font-semibold text-slate-100">
                      {a.title}
                    </h3>
                    <p className="mt-1 text-sm text-slate-400">{a.description}</p>
                    <div className="mt-2 font-mono text-[11px] text-slate-500">
                      Requested {new Date(a.createdAt).toLocaleString()}
                    </div>
                  </div>
                  {a.status === 'pending' && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleDecision(a.id, 'approved')}
                        className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDecision(a.id, 'rejected')}
                        className="inline-flex items-center gap-1.5 rounded-md bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-700"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
