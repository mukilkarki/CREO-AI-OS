import React, { useEffect, useState } from 'react';
import { Plus, Trash2, FileText } from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import type { DocumentDTO, WorkspaceDTO } from '../../shared/types.ts';

interface KnowledgeViewProps {
  activeWorkspace: WorkspaceDTO;
}

export const KnowledgeView: React.FC<KnowledgeViewProps> = ({ activeWorkspace }) => {
  const [docs, setDocs] = useState<DocumentDTO[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    title: '',
    docType: 'note' as DocumentDTO['docType'],
    content: '',
  });
  const [error, setError] = useState<string | null>(null);

  const loadDocs = async () => {
    setLoading(true);
    try {
      const res = await authFetch(`/api/documents?workspaceId=${activeWorkspace.id}`);
      if (!res.ok) throw new Error('Failed to load documents.');
      const data = await res.json();
      const rows = (data.documents ?? []) as DocumentDTO[];
      setDocs(rows);
      if (!selectedId || !rows.some((d) => d.id === selectedId)) {
        setSelectedId(rows[0]?.id ?? null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch documents.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDocs();
  }, [activeWorkspace.id]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await authFetch('/api/documents', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId: activeWorkspace.id,
          ...form,
        }),
      });
      if (!res.ok) throw new Error('Failed to save document.');
      const data = await res.json();
      setForm({ title: '', docType: 'note', content: '' });
      setCreating(false);
      await loadDocs();
      if (data.document?.id) setSelectedId(data.document.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save document.');
    }
  };

  const handleDelete = async (id: number) => {
    await authFetch(`/api/documents/${id}`, { method: 'DELETE' });
    const next = docs.filter((d) => d.id !== id);
    setDocs(next);
    if (selectedId === id) setSelectedId(next[0]?.id ?? null);
  };

  const activeDoc = docs.find((d) => d.id === selectedId) ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-50">
            Knowledge Base
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Store briefs, SOPs, and reference notes automatically grounded into {activeWorkspace.name} sessions.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
        >
          <Plus className="w-4 h-4" />
          New Document
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-200">
          {error}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-12 min-h-[460px]">
        <aside className="lg:col-span-4 rounded-xl border border-slate-800/80 bg-[#0B1120] overflow-hidden flex flex-col">
          <div className="border-b border-slate-800/80 px-4 py-3 text-xs font-medium text-slate-400">
            Documents ({docs.length})
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-slate-800/60">
            {loading ? (
              <div className="p-4 text-xs text-slate-500">Loading documents...</div>
            ) : docs.length === 0 ? (
              <div className="p-5 text-xs text-slate-500">
                No documents added to this workspace yet.
              </div>
            ) : (
              docs.map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => {
                    setCreating(false);
                    setSelectedId(doc.id);
                  }}
                  className={`w-full px-4 py-3 text-left transition-colors ${
                    !creating && selectedId === doc.id ? 'bg-slate-800/60' : 'hover:bg-slate-800/30'
                  }`}
                >
                  <div className="text-sm font-medium text-slate-100 truncate">{doc.title}</div>
                  <div className="mt-1 text-xs text-slate-500 capitalize">
                    {doc.docType} · <span className="font-mono tabular-nums">{doc.wordCount}</span> words
                  </div>
                </button>
              ))
            )}
          </div>
        </aside>

        <section className="lg:col-span-8 rounded-xl border border-slate-800/80 bg-[#0B1120] p-6">
          {creating ? (
            <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <input
                  required
                  placeholder="Document title"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="sm:col-span-2 rounded-lg border border-slate-700 bg-[#060A13] px-3 py-2 text-sm text-slate-100"
                />
                <select
                  value={form.docType}
                  onChange={(e) => setForm({ ...form, docType: e.target.value as DocumentDTO['docType'] })}
                  className="rounded-lg border border-slate-700 bg-[#060A13] px-3 py-2 text-sm text-slate-100"
                >
                  <option value="note">Note</option>
                  <option value="sop">SOP</option>
                  <option value="brief">Brief</option>
                  <option value="reference">Reference</option>
                  <option value="transcript">Transcript</option>
                </select>
              </div>
              <textarea
                required
                rows={12}
                placeholder="Write or paste operational context, product specs, playbooks, or meeting notes..."
                value={form.content}
                onChange={(e) => setForm({ ...form, content: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-[#060A13] px-4 py-3 text-sm text-slate-100 leading-relaxed"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreating(false)}
                  className="rounded-lg border border-slate-700 px-4 py-2 text-xs text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-sky-500 px-5 py-2 text-xs font-semibold text-slate-950"
                >
                  Save Document
                </button>
              </div>
            </form>
          ) : activeDoc ? (
            <div>
              <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
                <div>
                  <div className="text-xs text-slate-500 capitalize">
                    {activeDoc.docType} · <span className="font-mono tabular-nums">{activeDoc.wordCount}</span> words · Updated {new Date(activeDoc.updatedAt).toLocaleDateString()}
                  </div>
                  <h2 className="mt-1 font-display text-xl font-semibold text-slate-100">
                    {activeDoc.title}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDelete(activeDoc.id)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 px-3 py-1.5 text-xs text-slate-400 hover:text-rose-300 hover:border-rose-500/40"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              </div>
              <div className="mt-5 whitespace-pre-wrap text-[14px] leading-relaxed text-slate-300">
                {activeDoc.content}
              </div>
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center text-center py-12">
              <FileText className="w-8 h-8 text-slate-700 mb-3" />
              <p className="text-sm text-slate-400">
                Select a document or create a new one to ground your agents with workspace knowledge.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
