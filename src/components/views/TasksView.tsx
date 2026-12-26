import React, { useEffect, useState } from 'react';
import { Plus, Trash2, CheckSquare, Square } from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import type { AgentDTO, TaskDTO, WorkspaceDTO } from '../../shared/types.ts';

interface TasksViewProps {
  activeWorkspace: WorkspaceDTO;
  agents: AgentDTO[];
}

export const TasksView: React.FC<TasksViewProps> = ({ activeWorkspace, agents }) => {
  const [tasks, setTasks] = useState<TaskDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | TaskDTO['status']>('all');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    title: '',
    description: '',
    priority: 'medium' as TaskDTO['priority'],
    assignedAgentId: '',
    dueDate: '',
  });
  const [error, setError] = useState<string | null>(null);

  const loadTasks = async () => {
    setLoading(true);
    try {
      const res = await authFetch(`/api/tasks?workspaceId=${activeWorkspace.id}`);
      if (!res.ok) throw new Error('Failed to fetch tasks.');
      const data = await res.json();
      setTasks(data.tasks ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load tasks.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadTasks();
  }, [activeWorkspace.id]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await authFetch('/api/tasks', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId: activeWorkspace.id,
          title: form.title.trim(),
          description: form.description.trim(),
          priority: form.priority,
          assignedAgentId: form.assignedAgentId ? Number(form.assignedAgentId) : null,
          dueDate: form.dueDate || null,
        }),
      });
      if (!res.ok) throw new Error('Failed to create task.');
      setForm({ title: '', description: '', priority: 'medium', assignedAgentId: '', dueDate: '' });
      setShowForm(false);
      await loadTasks();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create task.');
    }
  };

  const handleStatusChange = async (task: TaskDTO, status: TaskDTO['status']) => {
    await authFetch(`/api/tasks/${task.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, status } : t)));
  };

  const handleDelete = async (id: number) => {
    await authFetch(`/api/tasks/${id}`, { method: 'DELETE' });
    setTasks((prev) => prev.filter((t) => t.id !== id));
  };

  const visible = filter === 'all' ? tasks : tasks.filter((t) => t.status === filter);
  const agentName = (id: number | null) => agents.find((a) => a.id === id)?.name ?? 'Unassigned';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-50">
            Tasks
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Track execution across {activeWorkspace.name} and assign specialists.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#D7F2DE] px-3.5 py-2 text-xs font-semibold text-[#0C1A12] hover:bg-[#C3E9CE] transition-colors"
        >
          <Plus className="w-4 h-4" />
          New Task
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={(e) => void handleCreate(e)}
          className="rounded-xl border border-[#2C3A32]/80 bg-[#18201C] p-5 space-y-4"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <input
              required
              placeholder="Task title"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="rounded-lg border border-[#2C3A32] bg-[#0F1512] px-3 py-2 text-sm text-slate-100"
            />
            <div className="grid grid-cols-3 gap-2">
              <select
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value as TaskDTO['priority'] })}
                className="rounded-lg border border-[#2C3A32] bg-[#0F1512] px-2.5 py-2 text-xs text-slate-100"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
              <select
                value={form.assignedAgentId}
                onChange={(e) => setForm({ ...form, assignedAgentId: e.target.value })}
                className="rounded-lg border border-[#2C3A32] bg-[#0F1512] px-2.5 py-2 text-xs text-slate-100"
              >
                <option value="">No agent</option>
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
              <input
                type="date"
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                className="rounded-lg border border-[#2C3A32] bg-[#0F1512] px-2 py-2 text-xs text-slate-100"
              />
            </div>
          </div>
          <textarea
            rows={2}
            placeholder="Optional context or acceptance criteria..."
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="w-full rounded-lg border border-[#2C3A32] bg-[#0F1512] px-3 py-2 text-sm text-slate-100"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg border border-[#2C3A32] px-3.5 py-1.5 text-xs text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#D7F2DE] px-4 py-1.5 text-xs font-semibold text-[#0C1A12]"
            >
              Create Task
            </button>
          </div>
        </form>
      )}

      <div className="flex items-center gap-1 rounded-lg bg-[#0F1512] p-1 border border-[#25312B]/80 w-fit overflow-x-auto">
        {(['all', 'todo', 'in_progress', 'blocked', 'completed'] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setFilter(s)}
            className={`px-3 py-1 text-xs font-medium rounded-md capitalize whitespace-nowrap transition-colors ${
              filter === s ? 'bg-slate-800 text-[#7EEBA9]' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {s.replace('_', ' ')}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-200">
          {error}
        </div>
      )}

      <div className="rounded-xl border border-[#25312B]/80 bg-[#18201C] overflow-hidden">
        {loading ? (
          <div className="p-6 text-sm text-slate-400">Loading tasks...</div>
        ) : visible.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            No tasks match this view. Create your first task above.
          </div>
        ) : (
          <div className="divide-y divide-[#222D27]/70">
            {visible.map((task) => {
              const done = task.status === 'completed';
              return (
                <div
                  key={task.id}
                  className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 hover:bg-slate-800/20"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => void handleStatusChange(task, done ? 'todo' : 'completed')}
                      className="mt-0.5 text-slate-400 hover:text-[#5BE49B] shrink-0"
                      aria-label={done ? 'Mark incomplete' : 'Mark complete'}
                    >
                      {done ? (
                        <CheckSquare className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>
                    <div className="min-w-0">
                      <div
                        className={`text-sm font-medium ${
                          done ? 'line-through text-slate-500' : 'text-slate-100'
                        }`}
                      >
                        {task.title}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        <span className="capitalize">{task.priority}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>{agentName(task.assignedAgentId)}</span>
                        {task.dueDate && (
                          <>
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{task.dueDate}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      value={task.status}
                      onChange={(e) =>
                        void handleStatusChange(task, e.target.value as TaskDTO['status'])
                      }
                      className="rounded-md border border-[#2C3A32]/80 bg-[#0F1512] px-2 py-1 text-xs text-slate-300"
                    >
                      <option value="todo">Todo</option>
                      <option value="in_progress">In progress</option>
                      <option value="blocked">Blocked</option>
                      <option value="completed">Completed</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => void handleDelete(task.id)}
                      className="p-1.5 text-slate-600 hover:text-rose-400"
                      aria-label="Delete task"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
