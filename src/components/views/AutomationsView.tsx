import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Play,
  Trash2,
  Search,
  LayoutGrid,
  Sparkles,
  Mail,
  Pencil,
  Copy,
  Pause,
  Check,
  X,
  ArrowRight,
  ChevronLeft,
  FolderPlus,
} from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import { AutomationIcon } from '../../lib/automationIcons.tsx';
import { GmailManagerPanel } from '../GmailManagerPanel.tsx';
import {
  AUTOMATION_APPS,
  AUTOMATION_APP_MAP,
  AUTOMATION_TEMPLATES,
  GROUP_LABELS,
  STARTER_PACK_IDS,
  encodeAppDescription,
  inferAppIdForAutomation,
  parseAppTag,
  stripAppTag,
  type AppId,
  type AutomationAppMeta,
  type AutomationTemplateItem,
} from '../../shared/automationCatalog.ts';
import type { GmailReportFormat } from '../../shared/gmailManager.ts';
import type { AgentDTO, AutomationDTO, OrchestrationMode, WorkspaceDTO } from '../../shared/types.ts';

interface AutomationsViewProps {
  activeWorkspace: WorkspaceDTO;
  agents: AgentDTO[];
  onRunAutomation: (prompt: string, mode: OrchestrationMode) => void;
  onGmailReportCreated?: (payload: {
    reminderText: string;
    fileUrl: string;
    format: GmailReportFormat;
  }) => void;
  onTasksChanged?: () => void;
  initialTab?: ViewTab;
}

type ViewTab = 'apps' | 'mine' | 'gmail_manager';

const TRIGGER_LABELS: Record<AutomationDTO['triggerType'], string> = {
  manual: 'Manual',
  daily_brief: 'Daily brief',
  weekly_review: 'Weekly review',
  approval_gated: 'Approval-gated',
};

const EMPTY_FORM = {
  name: '',
  appId: 'gmail' as AppId,
  description: '',
  triggerType: 'manual' as AutomationDTO['triggerType'],
  executionMode: 'auto' as OrchestrationMode,
  promptTemplate: '',
  requiresApproval: true,
  agentId: '',
};

export const AutomationsView: React.FC<AutomationsViewProps> = ({
  activeWorkspace,
  agents,
  onRunAutomation,
  onGmailReportCreated,
  onTasksChanged,
  initialTab,
}) => {
  const [tab, setTab] = useState<ViewTab>(initialTab ?? 'apps');
  const [selectedApp, setSelectedApp] = useState<AppId | 'all'>('all');

  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab]);

  const [search, setSearch] = useState('');
  const [items, setItems] = useState<AutomationDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedNoticeId, setSavedNoticeId] = useState<string | null>(null);
  const [installingKey, setInstallingKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/automations');
      if (!res.ok) throw new Error('Failed to load automations.');
      const data = await res.json();
      setItems(data.automations ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch automations.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((cur) => (cur === msg ? null : cur));
    }, 3500);
  };

  const resetForm = () => {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setShowForm(false);
  };

  const handleOpenNew = (defaultApp?: AppId) => {
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      appId: defaultApp ?? (selectedApp !== 'all' ? selectedApp : 'gmail'),
    });
    setShowForm(true);
  };

  const handleStartEdit = (item: AutomationDTO) => {
    setEditingId(item.id);
    setForm({
      name: item.name,
      appId: parseAppTag(item.description) ?? inferAppIdForAutomation(item),
      description: stripAppTag(item.description),
      triggerType: item.triggerType,
      executionMode: item.executionMode,
      promptTemplate: item.promptTemplate,
      requiresApproval: item.requiresApproval,
      agentId: item.agentId ? String(item.agentId) : '',
    });
    setShowForm(true);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const payload = {
        workspaceId: activeWorkspace.id,
        name: form.name.trim(),
        description: encodeAppDescription(form.appId, form.description),
        triggerType: form.triggerType,
        executionMode: form.executionMode,
        promptTemplate: form.promptTemplate.trim(),
        requiresApproval: form.requiresApproval,
        agentId: form.agentId ? Number(form.agentId) : null,
      };
      const res = editingId
        ? await authFetch(`/api/automations/${editingId}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          })
        : await authFetch('/api/automations', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
      if (!res.ok) {
        throw new Error(editingId ? 'Failed to update automation.' : 'Failed to save automation.');
      }
      resetForm();
      setTab('mine');
      await load();
      flashNotice(editingId ? 'Automation updated.' : 'Automation saved to My Automations.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save automation.');
    }
  };

  const handleSaveTemplate = async (tpl: AutomationTemplateItem) => {
    setSavingId(tpl.id);
    setError(null);
    try {
      const res = await authFetch('/api/automations', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId: activeWorkspace.id,
          name: tpl.title,
          description: encodeAppDescription(tpl.app, tpl.description),
          triggerType: tpl.triggerType,
          executionMode: tpl.mode,
          promptTemplate: tpl.prompt,
          requiresApproval: tpl.triggerType === 'approval_gated',
          agentId: null,
        }),
      });
      if (!res.ok) throw new Error('Could not save template.');
      await load();
      setSavedNoticeId(tpl.id);
      window.setTimeout(() => {
        setSavedNoticeId((cur) => (cur === tpl.id ? null : cur));
      }, 2200);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save template.');
    } finally {
      setSavingId(null);
    }
  };

  const handleInstallBatch = async (
    key: string,
    targets: AutomationTemplateItem[],
    successLabel: string,
    switchToMine = false
  ) => {
    setInstallingKey(key);
    setError(null);
    try {
      const existingNames = new Set(items.map((i) => i.name.trim().toLowerCase()));
      const missing = targets.filter((t) => !existingNames.has(t.title.trim().toLowerCase()));
      if (missing.length === 0) {
        flashNotice(`All ${successLabel} automations are already saved.`);
        return;
      }
      for (const tpl of missing) {
        const res = await authFetch('/api/automations', {
          method: 'POST',
          body: JSON.stringify({
            workspaceId: activeWorkspace.id,
            name: tpl.title,
            description: encodeAppDescription(tpl.app, tpl.description),
            triggerType: tpl.triggerType,
            executionMode: tpl.mode,
            promptTemplate: tpl.prompt,
            requiresApproval: tpl.triggerType === 'approval_gated',
            agentId: null,
          }),
        });
        if (!res.ok) throw new Error(`Could not save ${successLabel} automations.`);
      }
      await load();
      if (switchToMine) setTab('mine');
      flashNotice(`Added ${missing.length} ${successLabel} automation${missing.length === 1 ? '' : 's'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to install automations.');
    } finally {
      setInstallingKey(null);
    }
  };

  const handleInstallStarterPack = () => {
    const starter = AUTOMATION_TEMPLATES.filter((t) => STARTER_PACK_IDS.includes(t.id));
    return handleInstallBatch('starter', starter, 'starter pack', true);
  };

  const handleInstallAppPack = (app: AutomationAppMeta) => {
    const appTemplates = AUTOMATION_TEMPLATES.filter((t) => t.app === app.id);
    return handleInstallBatch(`app:${app.id}`, appTemplates, app.name, false);
  };

  const handleToggleEnabled = async (item: AutomationDTO) => {
    setError(null);
    try {
      const res = await authFetch(`/api/automations/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isEnabled: !item.isEnabled }),
      });
      if (!res.ok) throw new Error('Failed to update automation status.');
      const data = await res.json();
      setItems((prev) => prev.map((a) => (a.id === item.id ? data.automation : a)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update automation.');
    }
  };

  const handleDuplicate = async (item: AutomationDTO) => {
    setError(null);
    try {
      const res = await authFetch('/api/automations', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId: item.workspaceId,
          name: `${item.name} (Copy)`,
          description: item.description,
          triggerType: item.triggerType,
          executionMode: item.executionMode,
          promptTemplate: item.promptTemplate,
          requiresApproval: item.requiresApproval,
          agentId: item.agentId,
        }),
      });
      if (!res.ok) throw new Error('Could not duplicate automation.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not duplicate automation.');
    }
  };

  const handleDelete = async (id: number) => {
    setError(null);
    try {
      const res = await authFetch(`/api/automations/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Failed to delete automation.');
      setItems((prev) => prev.filter((a) => a.id !== id));
      setConfirmDeleteId((cur) => (cur === id ? null : cur));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete automation.');
    }
  };

  const savedTitlesLower = useMemo(
    () => new Set(items.map((i) => i.name.trim().toLowerCase())),
    [items]
  );

  const appCounts = useMemo(() => {
    const counts = new Map<AppId, number>();
    for (const tpl of AUTOMATION_TEMPLATES) {
      counts.set(tpl.app, (counts.get(tpl.app) ?? 0) + 1);
    }
    return counts;
  }, []);

  const q = search.trim().toLowerCase();

  const groupedTemplates = useMemo(() => {
    const appsToShow =
      q.length > 0 || selectedApp === 'all'
        ? AUTOMATION_APPS
        : AUTOMATION_APPS.filter((a) => a.id === selectedApp);

    return appsToShow
      .map((app) => {
        const templates = AUTOMATION_TEMPLATES.filter((t) => {
          if (t.app !== app.id) return false;
          if (!q) return true;
          return (
            t.title.toLowerCase().includes(q) ||
            t.description.toLowerCase().includes(q) ||
            (t.tag || '').toLowerCase().includes(q) ||
            app.name.toLowerCase().includes(q) ||
            app.tagline.toLowerCase().includes(q) ||
            GROUP_LABELS[t.group].toLowerCase().includes(q) ||
            String(t.number) === q
          );
        });
        return { app, templates };
      })
      .filter((section) => section.templates.length > 0);
  }, [q, selectedApp]);

  const totalMatchedTemplates = useMemo(
    () => groupedTemplates.reduce((acc, s) => acc + s.templates.length, 0),
    [groupedTemplates]
  );

  const groupedMine = useMemo(() => {
    const filtered = items.filter((i) => {
      if (!q) return true;
      const appMeta = AUTOMATION_APP_MAP.get(inferAppIdForAutomation(i));
      return (
        i.name.toLowerCase().includes(q) ||
        stripAppTag(i.description).toLowerCase().includes(q) ||
        i.promptTemplate.toLowerCase().includes(q) ||
        (appMeta?.name.toLowerCase().includes(q) ?? false)
      );
    });

    const buckets = new Map<AppId, AutomationDTO[]>();
    for (const item of filtered) {
      const appId = inferAppIdForAutomation(item);
      const list = buckets.get(appId) ?? [];
      list.push(item);
      buckets.set(appId, list);
    }

    return AUTOMATION_APPS.filter((a) => (buckets.get(a.id)?.length ?? 0) > 0).map((app) => ({
      app,
      items: buckets.get(app.id) ?? [],
    }));
  }, [items, q]);

  const primaryTabs: Array<{ id: ViewTab; label: string; icon: React.ReactNode }> = [
    {
      id: 'apps',
      label: `By Apps (${AUTOMATION_APPS.length})`,
      icon: <LayoutGrid className="w-3.5 h-3.5" />,
    },
    {
      id: 'mine',
      label: `My Automations (${items.length})`,
      icon: <Sparkles className="w-3.5 h-3.5" />,
    },
    {
      id: 'gmail_manager',
      label: 'Gmail Manager (12pm & 6pm)',
      icon: <Mail className="w-3.5 h-3.5" />,
    },
  ];

  return (
    <div className="p-6 sm:p-8 space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <h1 className="font-display text-lg font-semibold text-[#EBF2EE] pb-1.5 border-b-2 border-[#5BE49B]">
            Automations
          </h1>
          <span className="text-xs text-[#7F9187] font-mono tabular-nums">
            {AUTOMATION_TEMPLATES.length} templates · {AUTOMATION_APPS.length} apps
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#7F9187] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search YouTube, GitHub, Gmail..."
              className="w-56 sm:w-64 rounded-full border border-[#28352E] bg-[#171F1B] pl-9 pr-4 py-2 text-xs text-[#EBF2EE] placeholder:text-[#788A80] focus:border-[#4ADE80]/50 focus:outline-none"
            />
          </div>
          <button
            type="button"
            disabled={installingKey === 'starter'}
            onClick={() => void handleInstallStarterPack()}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#2E4638] bg-[#18261E] px-3.5 py-2 text-xs font-medium text-[#7EEBA9] hover:bg-[#203328] disabled:opacity-50 whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {installingKey === 'starter' ? 'Adding...' : 'Add Starter Pack'}
          </button>
          <button
            type="button"
            onClick={() => (showForm ? resetForm() : handleOpenNew())}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#D7F2DE] px-4 py-2 text-xs font-semibold text-[#0C1A12] hover:bg-[#C3E9CE] whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New
          </button>
        </div>
      </div>

      {/* Primary Mode Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#1E2A23] pb-3">
        {primaryTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === t.id
                ? 'bg-[#2C3A32] text-[#EBF2EE]'
                : 'text-[#96A79D] hover:bg-[#1A241E] hover:text-[#EBF2EE]'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {/* App Selector Rail (visible in By Apps tab) */}
      {tab === 'apps' && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin">
          <button
            type="button"
            onClick={() => setSelectedApp('all')}
            className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              selectedApp === 'all' && !q
                ? 'border-[#3E5C4B] bg-[#1F2E26] text-[#EBF2EE]'
                : 'border-[#222E27] bg-[#141B17] text-[#8FA097] hover:border-[#304238] hover:text-[#EBF2EE]'
            }`}
          >
            All Apps
            <span className="font-mono text-[10px] opacity-75">{AUTOMATION_TEMPLATES.length}</span>
          </button>
          {AUTOMATION_APPS.map((app) => {
            const active = selectedApp === app.id && !q;
            const count = appCounts.get(app.id) ?? 0;
            return (
              <button
                key={app.id}
                type="button"
                onClick={() => {
                  setSelectedApp(app.id);
                  if (search) setSearch('');
                }}
                className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? `${app.accentBorder} ${app.accentBg} ${app.accentText}`
                    : 'border-[#222E27] bg-[#141B17] text-[#9EB0A6] hover:border-[#32423A] hover:text-[#EBF2EE]'
                }`}
              >
                <AutomationIcon
                  name={app.icon}
                  className={`w-3.5 h-3.5 ${active ? app.accentText : app.accentText + ' opacity-85'}`}
                />
                <span>{app.shortName}</span>
                <span className="font-mono text-[10px] opacity-70">{count}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Create / Edit Form */}
      {showForm && (
        <form
          onSubmit={(e) => void handleSubmitForm(e)}
          className="rounded-2xl border border-[#2C3B33] bg-[#18201C] p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-[#EBF2EE]">
              {editingId ? 'Edit Automation' : 'New Automation'}
            </h2>
            <button
              type="button"
              onClick={resetForm}
              className="text-[#7F9187] hover:text-white"
              aria-label="Close form"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <input
              required
              placeholder="Workflow name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="rounded-xl border border-[#2A3830] bg-[#101613] px-3 py-2 text-sm text-[#EBF2EE]"
            />
            <select
              value={form.appId}
              onChange={(e) => setForm({ ...form, appId: e.target.value as AppId })}
              className="rounded-xl border border-[#2A3830] bg-[#101613] px-3 py-2 text-sm text-[#EBF2EE]"
              aria-label="App"
            >
              {AUTOMATION_APPS.map((a) => (
                <option key={a.id} value={a.id}>
                  App: {a.name}
                </option>
              ))}
            </select>
            <select
              value={form.triggerType}
              onChange={(e) =>
                setForm({ ...form, triggerType: e.target.value as AutomationDTO['triggerType'] })
              }
              className="rounded-xl border border-[#2A3830] bg-[#101613] px-3 py-2 text-sm text-[#EBF2EE]"
            >
              <option value="manual">Manual run</option>
              <option value="daily_brief">Daily brief</option>
              <option value="weekly_review">Weekly review</option>
              <option value="approval_gated">Approval-gated</option>
            </select>
            <select
              value={form.executionMode}
              onChange={(e) =>
                setForm({ ...form, executionMode: e.target.value as OrchestrationMode })
              }
              className="rounded-xl border border-[#2A3830] bg-[#101613] px-3 py-2 text-sm text-[#EBF2EE]"
            >
              <option value="auto">Auto routing</option>
              <option value="sequential">Sequential team</option>
              <option value="parallel">Parallel team</option>
              <option value="single">Single agent</option>
            </select>
            <select
              value={form.agentId}
              onChange={(e) => setForm({ ...form, agentId: e.target.value })}
              className="rounded-xl border border-[#2A3830] bg-[#101613] px-3 py-2 text-sm text-[#EBF2EE]"
            >
              <option value="">CREO Core default</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
          <input
            placeholder="Short description"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="w-full rounded-xl border border-[#2A3830] bg-[#101613] px-3 py-2 text-sm text-[#EBF2EE]"
          />
          <textarea
            required
            rows={3}
            placeholder="Prompt template executed when this automation runs..."
            value={form.promptTemplate}
            onChange={(e) => setForm({ ...form, promptTemplate: e.target.value })}
            className="w-full rounded-xl border border-[#2A3830] bg-[#101613] px-3 py-2 text-sm text-[#EBF2EE]"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-[#B6C7BD]">
              <input
                type="checkbox"
                checked={form.requiresApproval}
                onChange={(e) => setForm({ ...form, requiresApproval: e.target.checked })}
              />
              Pause external actions for approval
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={resetForm}
                className="rounded-full border border-[#2B3931] px-4 py-1.5 text-xs text-[#CBDAD1]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-full bg-[#D7F2DE] px-4 py-1.5 text-xs font-semibold text-[#0C1A12]"
              >
                {editingId ? 'Save Changes' : 'Save Workflow'}
              </button>
            </div>
          </div>
        </form>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-200">
          {error}
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-[#2E4638] bg-[#18261E] px-4 py-2.5 text-xs text-[#9EEAB9]">
          {notice}
        </div>
      )}

      {/* Main Content Area */}
      {tab === 'gmail_manager' ? (
        <GmailManagerPanel
          activeWorkspace={activeWorkspace}
          onReportCreated={onGmailReportCreated}
          onTasksChanged={onTasksChanged}
        />
      ) : tab === 'mine' ? (
        loading ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <div className="h-36 rounded-2xl bg-[#18201C] animate-pulse" />
            <div className="h-36 rounded-2xl bg-[#18201C] animate-pulse" />
            <div className="h-36 rounded-2xl bg-[#18201C] animate-pulse" />
          </div>
        ) : groupedMine.length === 0 ? (
          <div className="rounded-2xl border border-[#25312B] bg-[#151C18] p-10 text-center space-y-4">
            <p className="text-sm text-[#8FA097]">
              {q
                ? 'No saved automations match your search.'
                : 'No saved automations yet. Add the Starter Pack across Gmail, YouTube, LinkedIn, GitHub, and free live tools in one click.'}
            </p>
            {!q && (
              <button
                type="button"
                disabled={installingKey === 'starter'}
                onClick={() => void handleInstallStarterPack()}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#D7F2DE] px-4 py-2 text-xs font-semibold text-[#0C1A12] hover:bg-[#C3E9CE] disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {installingKey === 'starter'
                  ? 'Adding Starter Pack...'
                  : `Add Starter Pack (${STARTER_PACK_IDS.length} workflows)`}
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-8">
            {groupedMine.map(({ app, items: appItems }, sectionIdx) => (
              <section
                key={app.id}
                className={sectionIdx > 0 ? 'pt-7 border-t border-[#1E2A23] space-y-4' : 'space-y-4'}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span
                      className={`flex h-9 w-9 items-center justify-center rounded-xl border ${app.accentBg} ${app.accentBorder} ${app.accentText}`}
                    >
                      <AutomationIcon name={app.icon} className="w-4 h-4" />
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="font-display text-sm font-semibold text-[#EBF2EE]">
                          {app.name}
                        </h2>
                        <span className="font-mono text-[11px] text-[#7F9187]">
                          {appItems.length} saved
                        </span>
                      </div>
                      <p className="text-[11px] text-[#7F9187]">{app.tagline}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleOpenNew(app.id)}
                    className="inline-flex items-center gap-1 rounded-full border border-[#2A3830] px-3 py-1.5 text-[11px] text-[#B8C9BF] hover:bg-[#1C2721] hover:text-[#EBF2EE]"
                  >
                    <Plus className="w-3 h-3" />
                    Add to {app.shortName}
                  </button>
                </div>

                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {appItems.map((item) => {
                    const confirming = confirmDeleteId === item.id;
                    const cleanDesc = stripAppTag(item.description);
                    return (
                      <div
                        key={item.id}
                        className={`flex flex-col justify-between rounded-2xl border p-5 transition-colors ${
                          item.isEnabled
                            ? 'border-[#25312B] bg-[#18201C]'
                            : 'border-[#212A25] bg-[#141916] opacity-70'
                        }`}
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <span
                              className={`flex h-8 w-8 items-center justify-center rounded-lg border ${app.accentBg} ${app.accentBorder} ${app.accentText}`}
                            >
                              <AutomationIcon name={app.icon} className="w-4 h-4" />
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleToggleEnabled(item)}
                                title={item.isEnabled ? 'Pause automation' : 'Enable automation'}
                                aria-label={item.isEnabled ? 'Pause automation' : 'Enable automation'}
                                className="p-1.5 rounded-lg text-[#7D9186] hover:bg-[#24322B] hover:text-[#EBF2EE]"
                              >
                                {item.isEnabled ? (
                                  <Pause className="w-3.5 h-3.5" />
                                ) : (
                                  <Play className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleStartEdit(item)}
                                title="Edit automation"
                                aria-label="Edit automation"
                                className="p-1.5 rounded-lg text-[#7D9186] hover:bg-[#24322B] hover:text-[#EBF2EE]"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDuplicate(item)}
                                title="Duplicate automation"
                                aria-label="Duplicate automation"
                                className="p-1.5 rounded-lg text-[#7D9186] hover:bg-[#24322B] hover:text-[#EBF2EE]"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              {confirming ? (
                                <div className="flex items-center gap-1 ml-1">
                                  <button
                                    type="button"
                                    onClick={() => void handleDelete(item.id)}
                                    aria-label="Confirm delete automation"
                                    className="flex h-6 w-6 items-center justify-center rounded-full bg-rose-500 text-white"
                                  >
                                    <Check className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    aria-label="Cancel delete"
                                    className="flex h-6 w-6 items-center justify-center rounded-full bg-[#24322B] text-[#CFE0D6]"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(item.id)}
                                  className="p-1.5 rounded-lg text-[#7D9186] hover:bg-rose-500/15 hover:text-rose-400"
                                  aria-label="Delete automation"
                                  title="Delete automation"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                          <h3 className="mt-4 font-display text-[15px] font-semibold text-[#EBF2EE]">
                            {item.name}
                          </h3>
                          <p className="mt-1 text-xs text-[#95A69C] line-clamp-2">
                            {cleanDesc || item.promptTemplate}
                          </p>
                        </div>
                        <div className="mt-5 pt-3 border-t border-[#222D27] flex items-center justify-between gap-2">
                          <span className="text-[11px] text-[#7F9187]">
                            {TRIGGER_LABELS[item.triggerType] ?? item.triggerType} ·{' '}
                            <span className="capitalize">{item.executionMode}</span>
                          </span>
                          <button
                            type="button"
                            disabled={!item.isEnabled}
                            onClick={() => onRunAutomation(item.promptTemplate, item.executionMode)}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5BE49B] hover:text-[#86EFAC] disabled:opacity-40"
                          >
                            <Play className="w-3.5 h-3.5" />
                            Run
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )
      ) : (
        /* By Apps View — separated cleanly into per-app sections */
        <div className="space-y-8">
          {q && (
            <p className="text-xs text-[#8FA097]">
              Showing {totalMatchedTemplates} matching automation
              {totalMatchedTemplates === 1 ? '' : 's'} across {groupedTemplates.length} app
              {groupedTemplates.length === 1 ? '' : 's'}
            </p>
          )}

          {groupedTemplates.length === 0 ? (
            <div className="rounded-2xl border border-[#25312B] bg-[#151C18] p-8 text-center text-sm text-[#8FA097]">
              No matching automations found.
            </div>
          ) : (
            groupedTemplates.map(({ app, templates }, sectionIdx) => {
              const allSavedForApp = templates.every((t) =>
                savedTitlesLower.has(t.title.trim().toLowerCase())
              );
              const isFocused = selectedApp === app.id && !q;
              const isInstallingApp = installingKey === `app:${app.id}`;

              return (
                <section
                  key={app.id}
                  className={
                    sectionIdx > 0 ? 'pt-8 border-t border-[#1E2A23] space-y-4' : 'space-y-4'
                  }
                >
                  {/* App Section Header */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`shrink-0 flex h-10 w-10 items-center justify-center rounded-xl border ${app.accentBg} ${app.accentBorder} ${app.accentText}`}
                      >
                        <AutomationIcon name={app.icon} className="w-5 h-5" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="font-display text-base font-semibold text-[#EBF2EE]">
                            {app.name}
                          </h2>
                          <span className="text-[11px] font-medium text-[#7F9187]">
                            {app.badgeText}
                          </span>
                          <span className="font-mono text-[11px] text-[#66786E]">
                            · {templates.length}
                          </span>
                        </div>
                        <p className="text-xs text-[#8FA097] truncate">{app.tagline}</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {app.id === 'gmail' && (
                        <button
                          type="button"
                          onClick={() => setTab('gmail_manager')}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#5D2E32] bg-[#3A1F21] px-3 py-1.5 text-[11px] font-medium text-[#FCA5A5] hover:bg-[#49272A]"
                        >
                          <Mail className="w-3 h-3" />
                          12pm &amp; 6pm Manager
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isInstallingApp || allSavedForApp}
                        onClick={() => void handleInstallAppPack(app)}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-medium transition-colors disabled:opacity-60 ${
                          allSavedForApp
                            ? 'border-[#2E4638] bg-[#18261E] text-[#7EEBA9]'
                            : 'border-[#28352E] bg-[#161D19] text-[#CBDAD1] hover:border-[#394E42] hover:text-white'
                        }`}
                      >
                        {allSavedForApp ? (
                          <>
                            <Check className="w-3 h-3" />
                            All saved
                          </>
                        ) : (
                          <>
                            <FolderPlus className="w-3 h-3" />
                            {isInstallingApp ? 'Adding...' : `Add all ${app.shortName}`}
                          </>
                        )}
                      </button>
                      {isFocused ? (
                        <button
                          type="button"
                          onClick={() => setSelectedApp('all')}
                          className="inline-flex items-center gap-1 rounded-full border border-[#28352E] px-3 py-1.5 text-[11px] text-[#96A79D] hover:bg-[#1B2520] hover:text-[#EBF2EE]"
                        >
                          <ChevronLeft className="w-3 h-3" />
                          All apps
                        </button>
                      ) : !q ? (
                        <button
                          type="button"
                          onClick={() => setSelectedApp(app.id)}
                          className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] text-[#7F9187] hover:bg-[#1A241E] hover:text-[#EBF2EE]"
                        >
                          Focus
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {/* App Automations Grid */}
                  <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {templates.map((tpl) => {
                      const justSaved = savedNoticeId === tpl.id;
                      const alreadySaved = savedTitlesLower.has(tpl.title.trim().toLowerCase());
                      return (
                        <div
                          key={tpl.id}
                          className={`group flex flex-col justify-between rounded-2xl border p-5 transition-colors hover:border-[#394E42] hover:bg-[#1C2621] ${
                            tpl.priority
                              ? 'border-[#2E4036] bg-[#18221D]'
                              : 'border-[#25312B] bg-[#18201C]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => onRunAutomation(tpl.prompt, tpl.mode)}
                            className="text-left"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`flex h-9 w-9 items-center justify-center rounded-xl border ${app.accentBg} ${app.accentBorder} ${app.accentText}`}
                              >
                                <AutomationIcon name={tpl.icon} className="w-4 h-4" />
                              </span>
                              <span className="flex items-center gap-2 text-[10px] font-medium text-[#8FA097] truncate">
                                <span className="truncate">{TRIGGER_LABELS[tpl.triggerType]}</span>
                                <span className="font-mono text-[#6F8277]">#{tpl.number}</span>
                              </span>
                            </div>
                            <h3 className="mt-4 font-display text-[15px] font-semibold text-[#EBF2EE]">
                              {tpl.title}
                            </h3>
                            <p className="mt-1 text-xs leading-relaxed text-[#95A69C]">
                              {tpl.description}
                            </p>
                          </button>

                          <div className="mt-4 pt-3 border-t border-[#222D27] flex items-center justify-between text-xs">
                            <button
                              type="button"
                              onClick={() => void handleSaveTemplate(tpl)}
                              disabled={savingId === tpl.id || alreadySaved}
                              className={`inline-flex items-center gap-1 transition-colors disabled:opacity-75 ${
                                justSaved || alreadySaved
                                  ? 'text-[#5BE49B] font-medium'
                                  : 'text-[#8FA097] hover:text-[#EBF2EE]'
                              }`}
                            >
                              {justSaved || alreadySaved ? (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  Saved
                                </>
                              ) : savingId === tpl.id ? (
                                'Saving...'
                              ) : (
                                'Save to mine'
                              )}
                            </button>
                            <div className="flex items-center gap-3">
                              <span className="text-[11px] text-[#6F8277] capitalize">
                                {tpl.mode}
                              </span>
                              <button
                                type="button"
                                onClick={() => onRunAutomation(tpl.prompt, tpl.mode)}
                                className="inline-flex items-center gap-1 font-medium text-[#5BE49B] hover:text-[#86EFAC]"
                              >
                                <Play className="w-3.5 h-3.5" />
                                Run
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
