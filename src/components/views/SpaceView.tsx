import React, { useEffect, useState } from 'react';
import {
  Plus,
  Search,
  Home,
  FileText,
  BookOpen,
  ClipboardList,
  MessageSquare,
  Globe,
  Pin,
  Trash2,
  LayoutGrid,
  List,
  X,
  Brain,
} from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import type { DocumentDTO, MemoryDTO, WorkspaceDTO } from '../../shared/types.ts';

interface SpaceViewProps {
  activeWorkspace: WorkspaceDTO;
  initialMode?: 'artifact' | 'memory';
}

const ARTIFACT_CATEGORIES: Array<{
  id: 'all' | DocumentDTO['docType'];
  label: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { id: 'all', label: 'All Work', Icon: Home },
  { id: 'note', label: 'Notes', Icon: FileText },
  { id: 'sop', label: 'SOPs', Icon: ClipboardList },
  { id: 'brief', label: 'Briefs', Icon: BookOpen },
  { id: 'reference', label: 'References', Icon: Globe },
  { id: 'transcript', label: 'Meetings', Icon: MessageSquare },
];

const MEMORY_CATEGORIES = [
  { id: 'all', label: 'All Memories' },
  { id: 'pinned', label: 'Pinned' },
  { id: 'universal', label: 'Universal' },
  { id: 'workspace', label: 'This Workspace' },
] as const;

export const SpaceView: React.FC<SpaceViewProps> = ({
  activeWorkspace,
  initialMode = 'artifact',
}) => {
  const [spaceMode, setSpaceMode] = useState<'artifact' | 'memory'>(initialMode);
  const [search, setSearch] = useState('');
  const [layout, setLayout] = useState<'grid' | 'list'>('grid');

  // Artifacts (Knowledge Docs)
  const [docs, setDocs] = useState<DocumentDTO[]>([]);
  const [docCategory, setDocCategory] = useState<'all' | DocumentDTO['docType']>('all');
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [selectedDoc, setSelectedDoc] = useState<DocumentDTO | null>(null);
  const [creatingDoc, setCreatingDoc] = useState(false);
  const [docForm, setDocForm] = useState({
    title: '',
    docType: 'note' as DocumentDTO['docType'],
    content: '',
  });

  // Memories
  const [memories, setMemories] = useState<MemoryDTO[]>([]);
  const [memFilter, setMemFilter] = useState<'all' | 'pinned' | 'universal' | 'workspace'>('all');
  const [loadingMems, setLoadingMems] = useState(true);
  const [creatingMem, setCreatingMem] = useState(false);
  const [memForm, setMemForm] = useState({
    title: '',
    content: '',
    scope: 'universal' as MemoryDTO['scope'],
    category: 'fact' as MemoryDTO['category'],
    isPinned: false,
  });

  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSpaceMode(initialMode);
  }, [initialMode]);

  const loadDocs = async () => {
    setLoadingDocs(true);
    try {
      const res = await authFetch(`/api/documents?workspaceId=${activeWorkspace.id}`);
      if (!res.ok) throw new Error('Failed to load artifacts.');
      const data = await res.json();
      setDocs((data.documents ?? []) as DocumentDTO[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Space artifacts.');
    } finally {
      setLoadingDocs(false);
    }
  };

  const loadMemories = async () => {
    setLoadingMems(true);
    try {
      const res = await authFetch(`/api/memories?workspaceId=${activeWorkspace.id}`);
      if (!res.ok) throw new Error('Failed to load memories.');
      const data = await res.json();
      setMemories((data.memories ?? []) as MemoryDTO[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load memories.');
    } finally {
      setLoadingMems(false);
    }
  };

  useEffect(() => {
    void loadDocs();
    void loadMemories();
  }, [activeWorkspace.id]);

  const handleSaveDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await authFetch('/api/documents', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId: activeWorkspace.id,
          ...docForm,
        }),
      });
      if (!res.ok) throw new Error('Failed to save artifact.');
      const data = await res.json();
      setDocForm({ title: '', docType: 'note', content: '' });
      setCreatingDoc(false);
      await loadDocs();
      if (data.document) setSelectedDoc(data.document as DocumentDTO);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save artifact.');
    }
  };

  const handleDeleteDoc = async (id: number) => {
    await authFetch(`/api/documents/${id}`, { method: 'DELETE' });
    setDocs((prev) => prev.filter((d) => d.id !== id));
    if (selectedDoc?.id === id) setSelectedDoc(null);
  };

  const handleSaveMem = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await authFetch('/api/memories', {
        method: 'POST',
        body: JSON.stringify({
          ...memForm,
          workspaceId: memForm.scope === 'universal' ? null : activeWorkspace.id,
        }),
      });
      if (!res.ok) throw new Error('Failed to save memory.');
      setMemForm({ title: '', content: '', scope: 'universal', category: 'fact', isPinned: false });
      setCreatingMem(false);
      await loadMemories();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save memory.');
    }
  };

  const handleTogglePin = async (mem: MemoryDTO) => {
    await authFetch(`/api/memories/${mem.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isPinned: !mem.isPinned }),
    });
    setMemories((prev) => prev.map((m) => (m.id === mem.id ? { ...m, isPinned: !m.isPinned } : m)));
  };

  const handleDeleteMem = async (id: number) => {
    await authFetch(`/api/memories/${id}`, { method: 'DELETE' });
    setMemories((prev) => prev.filter((m) => m.id !== id));
  };

  const q = search.trim().toLowerCase();
  const filteredDocs = docs.filter((d) => {
    const matchCat = docCategory === 'all' || d.docType === docCategory;
    const matchQ =
      !q || d.title.toLowerCase().includes(q) || d.content.toLowerCase().includes(q);
    return matchCat && matchQ;
  });

  const filteredMems = memories.filter((m) => {
    const matchFilter =
      memFilter === 'all' ||
      (memFilter === 'pinned' && m.isPinned) ||
      (memFilter === 'universal' && m.scope === 'universal') ||
      (memFilter === 'workspace' && m.scope === activeWorkspace.mode);
    const matchQ =
      !q || m.title.toLowerCase().includes(q) || m.content.toLowerCase().includes(q);
    return matchFilter && matchQ;
  });

  const previewTone = (docType: DocumentDTO['docType']) => {
    switch (docType) {
      case 'brief':
        return 'bg-[#172822] text-[#9BE8BA]';
      case 'sop':
        return 'bg-[#1E242E] text-[#B7D4F5]';
      case 'reference':
        return 'bg-[#26221B] text-[#EBD6A7]';
      case 'transcript':
        return 'bg-[#251E26] text-[#DFC4E8]';
      default:
        return 'bg-[#1B2620] text-[#CFE5D8]';
    }
  };

  return (
    <div className="grid h-full min-h-[calc(100vh-1.5rem)] lg:grid-cols-12">
      {/* Left Space Sub-Sidebar (Screenshot 5) */}
      <aside className="lg:col-span-3 xl:col-span-2 border-b lg:border-b-0 lg:border-r border-[#222D27] bg-[#111714] p-4 flex flex-col gap-4">
        <div className="font-display text-lg font-semibold text-[#EBF2EE] px-1">Space</div>

        {/* Segmented toggle: Artifact | Memory */}
        <div className="grid grid-cols-2 rounded-full bg-[#171F1B] p-1 border border-[#25312B]">
          <button
            type="button"
            onClick={() => setSpaceMode('artifact')}
            className={`rounded-full py-1.5 text-xs font-medium transition-colors ${
              spaceMode === 'artifact'
                ? 'bg-[#2C3A32] text-[#EBF2EE]'
                : 'text-[#8FA097] hover:text-[#CFE0D6]'
            }`}
          >
            Artifact
          </button>
          <button
            type="button"
            onClick={() => setSpaceMode('memory')}
            className={`rounded-full py-1.5 text-xs font-medium transition-colors ${
              spaceMode === 'memory'
                ? 'bg-[#2C3A32] text-[#EBF2EE]'
                : 'text-[#8FA097] hover:text-[#CFE0D6]'
            }`}
          >
            Memory
          </button>
        </div>

        {/* Mint + New Button */}
        <button
          type="button"
          onClick={() => {
            if (spaceMode === 'artifact') {
              setCreatingDoc(true);
            } else {
              setCreatingMem(true);
            }
          }}
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-full bg-[#D7F2DE] py-2.5 text-xs font-semibold text-[#0C1A12] hover:bg-[#C3E9CE] transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          New {spaceMode === 'artifact' ? 'Artifact' : 'Memory'}
        </button>

        {/* Search */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#7F9187] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search"
            className="w-full rounded-full border border-[#26332C] bg-[#171F1B] pl-8 pr-3 py-1.5 text-xs text-[#EBF2EE] placeholder:text-[#788A80] focus:border-[#4ADE80]/50 focus:outline-none"
          />
        </div>

        {/* Category Links */}
        <div className="space-y-1">
          {spaceMode === 'artifact'
            ? ARTIFACT_CATEGORIES.map(({ id, label, Icon }) => {
                const active = docCategory === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setDocCategory(id)}
                    className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-[#21382B] text-[#EBF5EF]'
                        : 'text-[#96A79D] hover:bg-[#19231E] hover:text-[#EBF2EE]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0 opacity-85" />
                    <span>{label}</span>
                  </button>
                );
              })
            : MEMORY_CATEGORIES.map((cat) => {
                const active = memFilter === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setMemFilter(cat.id)}
                    className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-[#21382B] text-[#EBF5EF]'
                        : 'text-[#96A79D] hover:bg-[#19231E] hover:text-[#EBF2EE]'
                    }`}
                  >
                    <Brain className="w-4 h-4 shrink-0 opacity-85" />
                    <span>{cat.label}</span>
                  </button>
                );
              })}
        </div>
      </aside>

      {/* Right Main Canvas */}
      <section className="lg:col-span-9 xl:col-span-10 p-6 sm:p-8 flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="text-sm text-[#8FA097]">
            <span className="font-display font-semibold text-[#EBF2EE]">
              {spaceMode === 'artifact' ? 'Workspace Artifacts' : 'Universal Memory'}
            </span>
            <span className="mx-2 text-[#3B4C42]">·</span>
            <span>{activeWorkspace.name}</span>
          </div>

          <div className="flex items-center gap-1 rounded-full border border-[#26332C] bg-[#171F1B] p-1">
            <button
              type="button"
              onClick={() => setLayout('grid')}
              aria-label="Grid view"
              className={`rounded-full p-1.5 transition-colors ${
                layout === 'grid' ? 'bg-[#2C3A32] text-[#EBF2EE]' : 'text-[#8FA097] hover:text-white'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setLayout('list')}
              aria-label="List view"
              className={`rounded-full p-1.5 transition-colors ${
                layout === 'list' ? 'bg-[#2C3A32] text-[#EBF2EE]' : 'text-[#8FA097] hover:text-white'
              }`}
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-200">
            {error}
          </div>
        )}

        {spaceMode === 'artifact' ? (
          loadingDocs ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              <div className="h-52 rounded-2xl bg-[#18201C] animate-pulse" />
              <div className="h-52 rounded-2xl bg-[#18201C] animate-pulse" />
            </div>
          ) : filteredDocs.length === 0 ? (
            <div className="rounded-2xl border border-[#25312B] bg-[#151C18] p-12 text-center">
              <FileText className="w-8 h-8 text-[#46594E] mx-auto mb-3" />
              <p className="text-sm text-[#95A69C]">
                No artifacts saved here yet. Add notes, SOPs, briefs, or meeting transcripts so your agents stay grounded.
              </p>
              <button
                type="button"
                onClick={() => setCreatingDoc(true)}
                className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[#D7F2DE] px-4 py-2 text-xs font-semibold text-[#0C1A12]"
              >
                <Plus className="w-3.5 h-3.5" />
                Create first artifact
              </button>
            </div>
          ) : layout === 'grid' ? (
            <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
              {filteredDocs.map((doc) => (
                <div
                  key={doc.id}
                  className="group flex flex-col rounded-2xl border border-[#25312B] bg-[#18201C] overflow-hidden transition-colors hover:border-[#394E42]"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedDoc(doc)}
                    className="text-left flex-1 flex flex-col"
                  >
                    <div
                      className={`h-32 px-5 py-4 flex flex-col justify-between ${previewTone(
                        doc.docType
                      )}`}
                    >
                      <span className="text-[11px] font-mono uppercase tracking-wider opacity-80">
                        {doc.docType}
                      </span>
                      <p className="text-xs leading-relaxed opacity-85 line-clamp-3">
                        {doc.content}
                      </p>
                    </div>
                    <div className="p-4 flex-1">
                      <h3 className="font-display text-[15px] font-semibold text-[#EBF2EE] truncate">
                        {doc.title}
                      </h3>
                      <div className="mt-1.5 text-xs text-[#7F9187]">
                        Updated {new Date(doc.updatedAt).toLocaleDateString()} ·{' '}
                        <span className="font-mono tabular-nums">{doc.wordCount}</span> words
                      </div>
                    </div>
                  </button>
                  <div className="px-4 pb-3 flex justify-end">
                    <button
                      type="button"
                      onClick={() => void handleDeleteDoc(doc.id)}
                      className="text-[#6F8277] hover:text-rose-400"
                      aria-label={`Delete ${doc.title}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="divide-y divide-[#222D27] rounded-2xl border border-[#25312B] bg-[#18201C]">
              {filteredDocs.map((doc) => (
                <div
                  key={doc.id}
                  className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-[#1E2823]"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedDoc(doc)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="text-sm font-semibold text-[#EBF2EE] truncate">{doc.title}</div>
                    <div className="text-xs text-[#7F9187] mt-0.5 capitalize">
                      {doc.docType} · <span className="font-mono tabular-nums">{doc.wordCount}</span> words ·{' '}
                      {new Date(doc.updatedAt).toLocaleDateString()}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteDoc(doc.id)}
                    className="text-[#6F8277] hover:text-rose-400"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )
        ) : loadingMems ? (
          <div className="grid gap-4 md:grid-cols-2">
            <div className="h-28 rounded-2xl bg-[#18201C] animate-pulse" />
            <div className="h-28 rounded-2xl bg-[#18201C] animate-pulse" />
          </div>
        ) : filteredMems.length === 0 ? (
          <div className="rounded-2xl border border-[#25312B] bg-[#151C18] p-12 text-center">
            <Brain className="w-8 h-8 text-[#46594E] mx-auto mb-3" />
            <p className="text-sm text-[#95A69C]">
              No saved memories yet. Save facts manually or click “Save to Memory” inside any Messenger chat.
            </p>
            <button
              type="button"
              onClick={() => setCreatingMem(true)}
              className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[#D7F2DE] px-4 py-2 text-xs font-semibold text-[#0C1A12]"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Memory
            </button>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredMems.map((mem) => (
              <div
                key={mem.id}
                className="flex flex-col justify-between rounded-2xl border border-[#25312B] bg-[#18201C] p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[11px] text-[#7F9187] capitalize">
                      {mem.scope} · {mem.category}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleTogglePin(mem)}
                        className={mem.isPinned ? 'text-[#5BE49B]' : 'text-[#6F8277] hover:text-white'}
                        aria-label="Pin memory"
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteMem(mem.id)}
                        className="text-[#6F8277] hover:text-rose-400"
                        aria-label="Delete memory"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <h3 className="mt-2 font-display text-[15px] font-semibold text-[#EBF2EE]">
                    {mem.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#95A69C]">{mem.content}</p>
                </div>
                <div className="mt-4 pt-3 border-t border-[#222D27] text-[11px] text-[#6F8277] font-mono">
                  {new Date(mem.updatedAt).toLocaleDateString()}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Artifact Reader Modal */}
      {selectedDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
          <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl border border-[#2D3B33] bg-[#141B17] p-6">
            <div className="flex items-start justify-between gap-4 border-b border-[#25312B] pb-4">
              <div>
                <div className="text-xs text-[#7F9187] capitalize">
                  {selectedDoc.docType} · <span className="font-mono tabular-nums">{selectedDoc.wordCount}</span> words
                </div>
                <h2 className="mt-1 font-display text-xl font-semibold text-[#EBF2EE]">
                  {selectedDoc.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDoc(null)}
                className="text-[#8FA097] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="mt-5 whitespace-pre-wrap text-sm leading-relaxed text-[#D7E3DC]">
              {selectedDoc.content}
            </div>
          </div>
        </div>
      )}

      {/* New Artifact Modal */}
      {creatingDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
          <form
            onSubmit={(e) => void handleSaveDoc(e)}
            className="w-full max-w-xl rounded-2xl border border-[#2D3B33] bg-[#141B17] p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#25312B] pb-3">
              <h2 className="font-display text-lg font-semibold text-[#EBF2EE]">New Artifact</h2>
              <button
                type="button"
                onClick={() => setCreatingDoc(false)}
                className="text-[#8FA097] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <input
                required
                placeholder="Title"
                value={docForm.title}
                onChange={(e) => setDocForm({ ...docForm, title: e.target.value })}
                className="sm:col-span-2 rounded-xl border border-[#2A3830] bg-[#0F1412] px-3 py-2 text-sm text-[#EBF2EE]"
              />
              <select
                value={docForm.docType}
                onChange={(e) =>
                  setDocForm({ ...docForm, docType: e.target.value as DocumentDTO['docType'] })
                }
                className="rounded-xl border border-[#2A3830] bg-[#0F1412] px-3 py-2 text-sm text-[#EBF2EE]"
              >
                <option value="note">Note</option>
                <option value="sop">SOP</option>
                <option value="brief">Brief</option>
                <option value="reference">Reference</option>
                <option value="transcript">Meeting</option>
              </select>
            </div>
            <textarea
              required
              rows={9}
              placeholder="Write or paste notes, playbooks, or reference material..."
              value={docForm.content}
              onChange={(e) => setDocForm({ ...docForm, content: e.target.value })}
              className="w-full rounded-xl border border-[#2A3830] bg-[#0F1412] px-4 py-3 text-sm text-[#EBF2EE]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreatingDoc(false)}
                className="rounded-full border border-[#2B3931] px-4 py-2 text-xs text-[#CBDAD1]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-full bg-[#D7F2DE] px-5 py-2 text-xs font-semibold text-[#0C1A12]"
              >
                Save Artifact
              </button>
            </div>
          </form>
        </div>
      )}

      {/* New Memory Modal */}
      {creatingMem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
          <form
            onSubmit={(e) => void handleSaveMem(e)}
            className="w-full max-w-xl rounded-2xl border border-[#2D3B33] bg-[#141B17] p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#25312B] pb-3">
              <h2 className="font-display text-lg font-semibold text-[#EBF2EE]">Add Memory</h2>
              <button
                type="button"
                onClick={() => setCreatingMem(false)}
                className="text-[#8FA097] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              required
              placeholder="Memory title"
              value={memForm.title}
              onChange={(e) => setMemForm({ ...memForm, title: e.target.value })}
              className="w-full rounded-xl border border-[#2A3830] bg-[#0F1412] px-3 py-2 text-sm text-[#EBF2EE]"
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <select
                value={memForm.scope}
                onChange={(e) =>
                  setMemForm({ ...memForm, scope: e.target.value as MemoryDTO['scope'] })
                }
                className="rounded-xl border border-[#2A3830] bg-[#0F1412] px-3 py-2 text-sm text-[#EBF2EE]"
              >
                <option value="universal">Universal (all workspaces)</option>
                <option value={activeWorkspace.mode}>Only {activeWorkspace.name}</option>
              </select>
              <select
                value={memForm.category}
                onChange={(e) =>
                  setMemForm({ ...memForm, category: e.target.value as MemoryDTO['category'] })
                }
                className="rounded-xl border border-[#2A3830] bg-[#0F1412] px-3 py-2 text-sm text-[#EBF2EE]"
              >
                <option value="fact">Fact</option>
                <option value="preference">Preference</option>
                <option value="goal">Goal</option>
                <option value="decision">Decision</option>
                <option value="constraint">Constraint</option>
              </select>
            </div>
            <textarea
              required
              rows={4}
              placeholder="Durable fact, preference, or decision your agents should remember..."
              value={memForm.content}
              onChange={(e) => setMemForm({ ...memForm, content: e.target.value })}
              className="w-full rounded-xl border border-[#2A3830] bg-[#0F1412] px-4 py-3 text-sm text-[#EBF2EE]"
            />
            <label className="inline-flex items-center gap-2 text-xs text-[#CBDAD1]">
              <input
                type="checkbox"
                checked={memForm.isPinned}
                onChange={(e) => setMemForm({ ...memForm, isPinned: e.target.checked })}
              />
              Pin so agents always prioritize this memory
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreatingMem(false)}
                className="rounded-full border border-[#2B3931] px-4 py-2 text-xs text-[#CBDAD1]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-full bg-[#D7F2DE] px-5 py-2 text-xs font-semibold text-[#0C1A12]"
              >
                Save Memory
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
