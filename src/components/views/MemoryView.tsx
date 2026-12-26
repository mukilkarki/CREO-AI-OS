import React, { useEffect, useState } from 'react';
import { Plus, Pin, Trash2, Search } from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import type { MemoryDTO, WorkspaceDTO } from '../../shared/types.ts';

interface MemoryViewProps {
  activeWorkspace: WorkspaceDTO;
}

export const MemoryView: React.FC<MemoryViewProps> = ({ activeWorkspace }) => {
  const [memories, setMemories] = useState<MemoryDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [scopeFilter, setScopeFilter] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    title: '',
    content: '',
    scope: 'universal' as MemoryDTO['scope'],
    category: 'preference' as MemoryDTO['category'],
    isPinned: false,
  });
  const [error, setError] = useState<string | null>(null);

  const loadMemories = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/memories');
      if (!res.ok) throw new Error('Failed to load memories.');
      const data = await res.json();
      setMemories(data.memories ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch memories.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadMemories();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await authFetch('/api/memories', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          workspaceId: form.scope === 'universal' ? null : activeWorkspace.id,
        }),
      });
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || 'Failed to save memory.');
      }
      setForm({ title: '', content: '', scope: 'universal', category: 'preference', isPinned: false });
      setShowForm(false);
      await loadMemories();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save memory.');
    }
  };

  const handleTogglePin = async (m: MemoryDTO) => {
    await authFetch(`/api/memories/${m.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isPinned: !m.isPinned }),
    });
    await loadMemories();
  };

  const handleDelete = async (id: number) => {
    await authFetch(`/api/memories/${id}`, { method: 'DELETE' });
    setMemories((prev) => prev.filter((m) => m.id !== id));
  };

  const filtered = memories.filter((m) => {
    if (scopeFilter !== 'all' && m.scope !== scopeFilter) return false;
    if (query.trim()) {
      const q = query.toLowerCase();
      return `${m.title} ${m.content} ${m.category}`.toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-50">
            Universal Memory
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Persistent facts, preferences, and decisions injected into CREO Core and specialist prompts.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 transition-colors"
        >
          <Plus className="w-4 h-4" />
          Add Memory
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={(e) => void handleCreate(e)}
          className="rounded-xl border border-slate-700/80 bg-[#0B1120] p-5 space-y-4"
        >
          <div className="grid gap-4 sm:grid-cols-3">
            <input
              required
              placeholder="Short memory title"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="sm:col-span-1 rounded-lg border border-slate-700 bg-[#060A13] px-3 py-2 text-sm text-slate-100"
            />
            <select
              value={form.scope}
              onChange={(e) => setForm({ ...form, scope: e.target.value as MemoryDTO['scope'] })}
              className="rounded-lg border border-slate-700 bg-[#060A13] px-3 py-2 text-sm text-slate-100"
            >
              <option value="universal">Universal scope</option>
              <option value="business">Business scope</option>
              <option value="personal">Personal scope</option>
              <option value="agent">Agent scope</option>
            </select>
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value as MemoryDTO['category'] })}
              className="rounded-lg border border-slate-700 bg-[#060A13] px-3 py-2 text-sm text-slate-100"
            >
              <option value="preference">Preference</option>
              <option value="fact">Fact</option>
              <option value="decision">Decision</option>
              <option value="goal">Goal</option>
              <option value="constraint">Constraint</option>
              <option value="workflow">Workflow</option>
            </select>
          </div>
          <textarea
            required
            rows={3}
            placeholder="Describe the preference, constraint, decision, or recurring fact..."
            value={form.content}
            onChange={(e) => setForm({ ...form, content: e.target.value })}
            className="w-full rounded-lg border border-slate-700 bg-[#060A13] px-3 py-2 text-sm text-slate-100"
          />
          <div className="flex items-center justify-between">
            <label className="inline-flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={form.isPinned}
                onChange={(e) => setForm({ ...form, isPinned: e.target.checked })}
                className="rounded border-slate-600"
              />
              Pin to always prioritize in context
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-lg border border-slate-700 px-3.5 py-1.5 text-xs text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-sky-500 px-4 py-1.5 text-xs font-semibold text-slate-950"
              >
                Save Memory
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg bg-[#060A13] p-1 border border-slate-800/80">
          {['all', 'universal', 'business', 'personal'].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setScopeFilter(s)}
              className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
                scopeFilter === s ? 'bg-slate-800 text-sky-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search memory..."
            className="w-full rounded-lg border border-slate-800 bg-[#0B1120] pl-9 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
          />
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-200">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="h-28 rounded-xl bg-slate-800/30 animate-pulse" />
          <div className="h-28 rounded-xl bg-slate-800/30 animate-pulse" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-800/80 bg-[#0B1120] p-8 text-center">
          <p className="text-sm text-slate-400">
            No memories saved yet. Add preferences manually or click Extract Memory inside any Messenger conversation.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((m) => (
            <div
              key={m.id}
              className="rounded-xl border border-slate-800/80 bg-[#0B1120] p-5 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="text-xs text-slate-500 capitalize">
                    {m.scope} · {m.category} · {m.source}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleTogglePin(m)}
                      className={`p-1 rounded transition-colors ${
                        m.isPinned ? 'text-sky-400' : 'text-slate-600 hover:text-slate-300'
                      }`}
                      aria-label={m.isPinned ? 'Unpin memory' : 'Pin memory'}
                    >
                      <Pin className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(m.id)}
                      className="p-1 text-slate-600 hover:text-rose-400"
                      aria-label="Delete memory"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <h3 className="mt-1.5 font-display text-[15px] font-semibold text-slate-100">
                  {m.title}
                </h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-slate-400">{m.content}</p>
              </div>
              <div className="mt-3 text-[11px] font-mono text-slate-600">
                Updated {new Date(m.updatedAt).toLocaleDateString()}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
