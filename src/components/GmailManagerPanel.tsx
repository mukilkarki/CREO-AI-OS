import React, { useEffect, useState } from 'react';
import {
  Mail,
  FileSpreadsheet,
  FileText,
  ExternalLink,
  RefreshCw,
  Bell,
  Plus,
  Pencil,
  Trash2,
  Check,
  X,
  Clock,
  AlertCircle,
  Loader2,
  Plug,
} from 'lucide-react';
import {
  authFetch,
  connectGoogleWorkspace,
  getWorkspaceAccessToken,
  subscribeWorkspaceToken,
} from '../lib/firebase.ts';
import type {
  GmailCategory,
  GmailManagerConfig,
  GmailPriority,
  GmailReportFormat,
  GmailReportRow,
} from '../shared/gmailManager.ts';
import type { WorkspaceDTO } from '../shared/types.ts';

interface GmailManagerPanelProps {
  activeWorkspace: WorkspaceDTO;
  onReportCreated?: (payload: { reminderText: string; fileUrl: string; format: GmailReportFormat }) => void;
  onTasksChanged?: () => void;
}

const CATEGORIES: GmailCategory[] = [
  'Urgent',
  'Client',
  'College',
  'Finance',
  'Dev',
  'Newsletter',
  'General',
];
const PRIORITIES: GmailPriority[] = ['High', 'Medium', 'Low'];

function formatTime12h(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  if (!Number.isFinite(h)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${mStr || '00'} ${suffix}`;
}

export const GmailManagerPanel: React.FC<GmailManagerPanelProps> = ({
  activeWorkspace,
  onReportCreated,
  onTasksChanged,
}) => {
  const [config, setConfig] = useState<GmailManagerConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [hasToken, setHasToken] = useState(Boolean(getWorkspaceAccessToken()));
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [fileNameDraft, setFileNameDraft] = useState('CREO Gmail Manager Report');
  const [newTimeDraft, setNewTimeDraft] = useState('09:00');
  const [notifPerm, setNotifPerm] = useState<string>(
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );

  // Add manual row modal/inline form
  const [showAddRow, setShowAddRow] = useState(false);
  const [newRow, setNewRow] = useState({
    subject: '',
    from: '',
    category: 'General' as GmailCategory,
    priority: 'Medium' as GmailPriority,
    summary: '',
    actionRequired: 'Follow up',
  });

  // Inline edit row
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState({
    category: 'General' as GmailCategory,
    priority: 'Medium' as GmailPriority,
    summary: '',
    actionRequired: '',
  });

  // Explicit confirmations for mutating/deleting Drive file & rows
  const [confirmDeleteRowId, setConfirmDeleteRowId] = useState<string | null>(null);
  const [confirmDeleteFile, setConfirmDeleteFile] = useState(false);
  const [pendingFormatSwitch, setPendingFormatSwitch] = useState<GmailReportFormat | null>(null);
  const [mutatingRowId, setMutatingRowId] = useState<string | null>(null);

  useEffect(() => {
    return subscribeWorkspaceToken((connected) => setHasToken(connected));
  }, []);

  const loadConfig = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/gmail-manager/config');
      if (!res.ok) throw new Error('Could not load Gmail Manager settings.');
      const data = (await res.json()) as { config: GmailManagerConfig };
      setConfig(data.config);
      setFileNameDraft(data.config.fileName);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load settings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadConfig();
  }, []);

  const saveConfigPatch = async (patch: Partial<GmailManagerConfig>, msg?: string) => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      const res = await authFetch('/api/gmail-manager/config', {
        method: 'PUT',
        body: JSON.stringify({ timezone: tz, ...patch }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save settings.');
      setConfig(data.config as GmailManagerConfig);
      setFileNameDraft((data.config as GmailManagerConfig).fileName);
      if (msg) setNotice(msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleConnectGoogle = async () => {
    setConnecting(true);
    setError(null);
    try {
      await connectGoogleWorkspace();
      setHasToken(true);
      setNotice('Google Workspace connected. Ready to check Gmail and update your single report file.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google connection was cancelled.');
    } finally {
      setConnecting(false);
    }
  };

  const handleRequestNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const perm = await Notification.requestPermission();
      setNotifPerm(perm);
      if (perm === 'granted') {
        setNotice('Browser reminder notifications enabled.');
      }
    } catch {
      // ignore
    }
  };

  const handleRunNow = async () => {
    if (!hasToken) {
      setError('Connect Google Workspace first so Gmail Manager can read your mail and update your report.');
      return;
    }
    setRunning(true);
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch('/api/gmail-manager/run', {
        method: 'POST',
        body: JSON.stringify({ workspaceId: activeWorkspace.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to run Gmail Manager.');
      setConfig(data.config as GmailManagerConfig);
      setNotice(
        `${data.createdNewFile ? 'Created' : 'Updated'} your single ${
          (data.config as GmailManagerConfig).format === 'doc' ? 'Google Doc' : 'Google Sheet'
        } report${data.googleTaskCreated ? ' and added a Google Task reminder.' : ' and saved an in-app reminder task.'}`
      );
      if (onReportCreated) {
        onReportCreated({
          reminderText: data.reminderText,
          fileUrl: data.fileUrl,
          format: (data.config as GmailManagerConfig).format,
        });
      }
      if (onTasksChanged) onTasksChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gmail Manager check failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleAddRow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasToken) {
      setError('Connect Google Workspace first to add this row directly to your report file.');
      return;
    }
    setMutatingRowId('new');
    setError(null);
    try {
      const res = await authFetch('/api/gmail-manager/rows', {
        method: 'POST',
        body: JSON.stringify(newRow),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not add row.');
      setConfig(data.config as GmailManagerConfig);
      setNewRow({
        subject: '',
        from: '',
        category: 'General',
        priority: 'Medium',
        summary: '',
        actionRequired: 'Follow up',
      });
      setShowAddRow(false);
      setNotice('Row added and synced to your single Google report file.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add row.');
    } finally {
      setMutatingRowId(null);
    }
  };

  const startEditRow = (row: GmailReportRow) => {
    setEditingRowId(row.id);
    setEditDraft({
      category: row.category,
      priority: row.priority,
      summary: row.summary,
      actionRequired: row.actionRequired,
    });
  };

  const handleSaveRowEdit = async (rowId: string) => {
    if (!hasToken) {
      setError('Connect Google Workspace first to save changes to your report file.');
      return;
    }
    setMutatingRowId(rowId);
    setError(null);
    try {
      const res = await authFetch(`/api/gmail-manager/rows/${encodeURIComponent(rowId)}`, {
        method: 'PATCH',
        body: JSON.stringify(editDraft),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not modify row.');
      setConfig(data.config as GmailManagerConfig);
      setEditingRowId(null);
      setNotice('Row updated and synced to your Google report file.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not modify row.');
    } finally {
      setMutatingRowId(null);
    }
  };

  const handleDeleteRow = async (rowId: string) => {
    if (!hasToken) {
      setError('Connect Google Workspace first to remove this row from your report file.');
      return;
    }
    setMutatingRowId(rowId);
    setError(null);
    try {
      const res = await authFetch(`/api/gmail-manager/rows/${encodeURIComponent(rowId)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not remove row.');
      setConfig(data.config as GmailManagerConfig);
      setConfirmDeleteRowId(null);
      setNotice('Row removed and synced to your Google report file.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove row.');
    } finally {
      setMutatingRowId(null);
    }
  };

  const handleDeleteFileConfirmed = async () => {
    if (!hasToken) {
      setError('Connect Google Workspace first to delete the file from Google Drive.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await authFetch('/api/gmail-manager/file', { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not delete report file.');
      setConfig(data.config as GmailManagerConfig);
      setConfirmDeleteFile(false);
      setNotice('Report file deleted from Google Drive and tracking reset.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete report file.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddTime = () => {
    if (!config || !/^\d{2}:\d{2}$/.test(newTimeDraft)) return;
    if (config.scheduleTimes.includes(newTimeDraft)) return;
    const next = [...config.scheduleTimes, newTimeDraft].sort();
    void saveConfigPatch({ scheduleTimes: next }, `Scheduled ${formatTime12h(newTimeDraft)}.`);
  };

  const handleRemoveTime = (t: string) => {
    if (!config || config.scheduleTimes.length <= 1) return;
    const next = config.scheduleTimes.filter((x) => x !== t);
    void saveConfigPatch({ scheduleTimes: next });
  };

  const handleSelectFormat = (fmt: GmailReportFormat) => {
    if (!config || config.format === fmt) return;
    if (config.fileId) {
      setPendingFormatSwitch(fmt);
    } else {
      void saveConfigPatch({ format: fmt }, `Report format set to Google ${fmt === 'doc' ? 'Doc' : 'Sheet'}.`);
    }
  };

  if (loading || !config) {
    return (
      <div className="space-y-4">
        <div className="h-32 rounded-2xl bg-[#18201C] animate-pulse" />
        <div className="h-48 rounded-2xl bg-[#18201C] animate-pulse" />
      </div>
    );
  }

  const summary = config.lastRunSummary;

  return (
    <div className="space-y-5">
      {/* Top Status & Controls Card */}
      <div className="rounded-2xl border border-[#2C3E34] bg-[#16201B] p-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#243B2E] text-[#5BE49B]">
              <Mail className="w-5 h-5" />
            </span>
            <div>
              <h2 className="font-display text-base font-semibold text-[#EBF2EE]">
                Gmail Manager — 12 PM &amp; 6 PM Single-File Report
              </h2>
              <p className="mt-0.5 text-xs text-[#8FA097] max-w-2xl">
                Checks your inbox automatically at your scheduled times, tracks added, modified, and removed emails inside <strong className="text-[#CFE0D6]">one</strong> Google Sheet or Google Doc file, and reminds you to review it right after.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!hasToken && (
              <button
                type="button"
                onClick={() => void handleConnectGoogle()}
                disabled={connecting}
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
              >
                {connecting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plug className="w-3.5 h-3.5" />}
                Connect Google
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleRunNow()}
              disabled={running}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#D7F2DE] px-4 py-2 text-xs font-semibold text-[#0C1A12] hover:bg-[#C3E9CE] disabled:opacity-50"
            >
              {running ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              {running ? 'Checking Gmail...' : 'Run Check Now'}
            </button>
          </div>
        </div>

        {/* Single File + Schedule Settings Grid */}
        <div className="grid gap-4 lg:grid-cols-3 pt-4 border-t border-[#223029]">
          {/* Single Report File Format & Name */}
          <div className="space-y-2.5">
            <label className="block text-[11px] font-medium uppercase tracking-wider text-[#7F9187]">
              Single Report File
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => handleSelectFormat('sheet')}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
                  config.format === 'sheet'
                    ? 'border-[#4ADE80]/60 bg-[#21382B] text-[#5BE49B]'
                    : 'border-[#28352E] bg-[#101613] text-[#9FB0A6] hover:text-white'
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Google Sheet
              </button>
              <button
                type="button"
                onClick={() => handleSelectFormat('doc')}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
                  config.format === 'doc'
                    ? 'border-[#4ADE80]/60 bg-[#21382B] text-[#5BE49B]'
                    : 'border-[#28352E] bg-[#101613] text-[#9FB0A6] hover:text-white'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                Google Doc
              </button>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={fileNameDraft}
                onChange={(e) => setFileNameDraft(e.target.value)}
                placeholder="Report file name"
                className="flex-1 min-w-0 rounded-xl border border-[#28352E] bg-[#101613] px-3 py-1.5 text-xs text-[#EBF2EE] focus:border-[#4ADE80]/50 focus:outline-none"
              />
              <button
                type="button"
                disabled={saving || !fileNameDraft.trim() || fileNameDraft.trim() === config.fileName}
                onClick={() =>
                  void saveConfigPatch({ fileName: fileNameDraft.trim() }, 'Report file name saved.')
                }
                className="rounded-xl bg-[#24322B] px-3 py-1.5 text-xs font-medium text-[#CFE0D6] hover:bg-[#2E4237] disabled:opacity-40"
              >
                Save
              </button>
            </div>
          </div>

          {/* Daily Schedule (12 PM & 6 PM) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-medium uppercase tracking-wider text-[#7F9187]">
                Daily Schedule
              </label>
              <button
                type="button"
                onClick={() =>
                  void saveConfigPatch(
                    { enabled: !config.enabled },
                    config.enabled ? 'Auto-check paused.' : 'Daily auto-check enabled.'
                  )
                }
                className={`text-[11px] font-semibold ${
                  config.enabled ? 'text-[#5BE49B]' : 'text-[#7F9187]'
                }`}
              >
                {config.enabled ? 'Active' : 'Paused'}
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {config.scheduleTimes.map((t) => (
                <span
                  key={t}
                  className="inline-flex items-center gap-1 rounded-full border border-[#2B3B32] bg-[#101613] px-2.5 py-1 text-xs font-mono text-[#D7F2DE]"
                >
                  <Clock className="w-3 h-3 text-[#5BE49B]" />
                  {formatTime12h(t)}
                  {config.scheduleTimes.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveTime(t)}
                      aria-label={`Remove ${t}`}
                      className="text-[#7F9187] hover:text-rose-400"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="time"
                value={newTimeDraft}
                onChange={(e) => setNewTimeDraft(e.target.value)}
                className="rounded-xl border border-[#28352E] bg-[#101613] px-2.5 py-1 text-xs font-mono text-[#EBF2EE]"
              />
              <button
                type="button"
                onClick={handleAddTime}
                disabled={saving}
                className="inline-flex items-center gap-1 rounded-xl bg-[#24322B] px-3 py-1 text-xs text-[#CFE0D6] hover:bg-[#2E4237]"
              >
                <Plus className="w-3 h-3" />
                Add Time
              </button>
            </div>
          </div>

          {/* Reminders & Single File Link */}
          <div className="space-y-2.5">
            <label className="block text-[11px] font-medium uppercase tracking-wider text-[#7F9187]">
              Reminders &amp; Output
            </label>
            <label className="flex items-center gap-2 text-xs text-[#CFE0D6] cursor-pointer">
              <input
                type="checkbox"
                checked={config.createGoogleTaskReminder}
                onChange={(e) =>
                  void saveConfigPatch({ createGoogleTaskReminder: e.target.checked })
                }
              />
              Create Google Task reminder after each report
            </label>
            {notifPerm === 'default' && (
              <button
                type="button"
                onClick={() => void handleRequestNotifications()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#2B3B32] bg-[#101613] px-3 py-1.5 text-xs text-[#5BE49B] hover:bg-[#1C2822]"
              >
                <Bell className="w-3.5 h-3.5" />
                Enable browser reminder popup
              </button>
            )}
            {notifPerm === 'granted' && (
              <p className="inline-flex items-center gap-1.5 text-[11px] text-[#5BE49B]">
                <Bell className="w-3.5 h-3.5" />
                Browser notifications enabled
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {config.fileUrl ? (
                <>
                  <a
                    href={config.fileUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#243B2E] px-3.5 py-1.5 text-xs font-semibold text-[#5BE49B] hover:bg-[#2E4C3B]"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open {config.format === 'doc' ? 'Google Doc' : 'Google Sheet'}
                  </a>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteFile(true)}
                    className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 px-3 py-1.5 text-xs text-rose-300 hover:bg-rose-500/15"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete File
                  </button>
                </>
              ) : (
                <span className="text-[11px] text-[#7F9187]">
                  File will be created on your first check.
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Last Run Summary Strip */}
        {(config.lastRunAt || config.lastReminderText) && (
          <div className="rounded-xl border border-[#24322B] bg-[#101613] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="space-y-0.5 min-w-0">
              <p className="text-[#CFE0D6] truncate">
                {config.lastReminderText ||
                  `Last checked ${config.lastRunAt ? new Date(config.lastRunAt).toLocaleString() : ''}`}
              </p>
              {config.lastRunAt && (
                <p className="text-[11px] text-[#7F9187]">
                  Updated {new Date(config.lastRunAt).toLocaleString()}
                </p>
              )}
            </div>
            {summary && (
              <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] shrink-0">
                <span className="text-[#5BE49B]">+{summary.added} added</span>
                <span className="text-amber-300">~{summary.modified} modified</span>
                <span className="text-rose-300">−{summary.removed} removed</span>
                <span className="text-[#9FB0A6]">{summary.total} total</span>
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div className="flex items-start gap-2 rounded-xl border border-[#4ADE80]/35 bg-[#1B3124] px-3.5 py-2.5 text-xs text-[#C8F7D8]">
            <Check className="w-4 h-4 shrink-0 mt-0.5 text-[#5BE49B]" />
            <span>{notice}</span>
          </div>
        )}

        <p className="text-[11px] text-[#788A80]">
          Automatic 12:00 PM &amp; 6:00 PM checks run while this app is open with Google Workspace connected. Your Google access token stays strictly in memory.
        </p>
      </div>

      {/* Confirm Format Switch Modal */}
      {pendingFormatSwitch && (
        <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-100">
          <span>
            Switch report output to{' '}
            <strong>{pendingFormatSwitch === 'doc' ? 'Google Doc' : 'Google Sheet'}</strong>? A new single{' '}
            {pendingFormatSwitch === 'doc' ? 'document' : 'spreadsheet'} will be created on your next check while keeping your tracked rows.
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPendingFormatSwitch(null)}
              className="rounded-full border border-white/20 px-3 py-1.5 text-xs text-white/90"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                const fmt = pendingFormatSwitch;
                setPendingFormatSwitch(null);
                void saveConfigPatch({ format: fmt }, `Switched to Google ${fmt === 'doc' ? 'Doc' : 'Sheet'}.`);
              }}
              className="rounded-full bg-amber-400 px-3.5 py-1.5 text-xs font-semibold text-[#171206]"
            >
              Confirm Switch
            </button>
          </div>
        </div>
      )}

      {/* Confirm Delete Drive File Banner */}
      {confirmDeleteFile && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-100">
          <span>
            Delete <strong>{config.fileName}</strong> from Google Drive and clear {config.rows.length} tracked rows? This cannot be undone.
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setConfirmDeleteFile(false)}
              className="rounded-full border border-white/20 px-3 py-1.5 text-xs text-white/90"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleDeleteFileConfirmed()}
              className="rounded-full bg-rose-500 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-400 disabled:opacity-50"
            >
              {saving ? 'Deleting...' : 'Confirm Delete'}
            </button>
          </div>
        </div>
      )}

      {/* Report Rows Table (Add / Modify / Remove synced to the single Google file) */}
      <div className="rounded-2xl border border-[#25312B] bg-[#18201C] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#222D27] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-[#EBF2EE]">
              Report Entries ({config.rows.length})
            </h3>
            <p className="text-[11px] text-[#7F9187]">
              Add, modify, or remove any entry here to immediately update your single Google {config.format === 'doc' ? 'Doc' : 'Sheet'}.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddRow((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#24322B] px-3.5 py-1.5 text-xs font-medium text-[#EBF2EE] hover:bg-[#2F4238]"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Entry
          </button>
        </div>

        {showAddRow && (
          <form
            onSubmit={(e) => void handleAddRow(e)}
            className="p-4 border-b border-[#222D27] bg-[#121815] space-y-3"
          >
            <div className="grid gap-2.5 sm:grid-cols-4">
              <input
                required
                placeholder="Subject / Title"
                value={newRow.subject}
                onChange={(e) => setNewRow({ ...newRow, subject: e.target.value })}
                className="rounded-xl border border-[#2A3830] bg-[#18201C] px-3 py-1.5 text-xs text-[#EBF2EE]"
              />
              <input
                required
                placeholder="From / Source"
                value={newRow.from}
                onChange={(e) => setNewRow({ ...newRow, from: e.target.value })}
                className="rounded-xl border border-[#2A3830] bg-[#18201C] px-3 py-1.5 text-xs text-[#EBF2EE]"
              />
              <select
                value={newRow.category}
                onChange={(e) => setNewRow({ ...newRow, category: e.target.value as GmailCategory })}
                className="rounded-xl border border-[#2A3830] bg-[#18201C] px-3 py-1.5 text-xs text-[#EBF2EE]"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <select
                value={newRow.priority}
                onChange={(e) => setNewRow({ ...newRow, priority: e.target.value as GmailPriority })}
                className="rounded-xl border border-[#2A3830] bg-[#18201C] px-3 py-1.5 text-xs text-[#EBF2EE]"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <input
                placeholder="Short summary"
                value={newRow.summary}
                onChange={(e) => setNewRow({ ...newRow, summary: e.target.value })}
                className="rounded-xl border border-[#2A3830] bg-[#18201C] px-3 py-1.5 text-xs text-[#EBF2EE]"
              />
              <input
                placeholder="Action required"
                value={newRow.actionRequired}
                onChange={(e) => setNewRow({ ...newRow, actionRequired: e.target.value })}
                className="rounded-xl border border-[#2A3830] bg-[#18201C] px-3 py-1.5 text-xs text-[#EBF2EE]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddRow(false)}
                className="rounded-full border border-[#2A3830] px-3 py-1 text-xs text-[#B6C7BD]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={mutatingRowId === 'new'}
                className="rounded-full bg-[#D7F2DE] px-3.5 py-1 text-xs font-semibold text-[#0C1A12] disabled:opacity-50"
              >
                {mutatingRowId === 'new' ? 'Syncing...' : 'Add & Sync'}
              </button>
            </div>
          </form>
        )}

        {config.rows.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#8FA097]">
            No report entries yet. Click <strong className="text-[#CFE0D6]">Run Check Now</strong> to read your Gmail inbox and generate your single Google {config.format === 'doc' ? 'Doc' : 'Sheet'} report.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#25312B] text-[11px] text-[#7F9187] bg-[#141B17]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-3 py-2.5 font-medium">Category</th>
                  <th className="px-3 py-2.5 font-medium">Priority</th>
                  <th className="px-3 py-2.5 font-medium">Email / Summary</th>
                  <th className="px-3 py-2.5 font-medium">Action</th>
                  <th className="px-4 py-2.5 font-medium text-right">Edit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222D27]">
                {config.rows.map((row) => {
                  const isEditing = editingRowId === row.id;
                  const isConfirmingDel = confirmDeleteRowId === row.id;
                  const statusTone =
                    row.status === 'Added'
                      ? 'text-[#5BE49B]'
                      : row.status === 'Modified'
                      ? 'text-amber-300'
                      : row.status === 'Removed'
                      ? 'text-rose-300'
                      : 'text-[#9FB0A6]';
                  return (
                    <tr key={row.id} className="hover:bg-[#1C2621] align-top">
                      <td className={`px-4 py-3 font-medium whitespace-nowrap ${statusTone}`}>
                        {row.status}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        {isEditing ? (
                          <select
                            value={editDraft.category}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, category: e.target.value as GmailCategory })
                            }
                            className="rounded-lg border border-[#2A3830] bg-[#101613] px-2 py-1 text-xs text-[#EBF2EE]"
                          >
                            {CATEGORIES.map((c) => (
                              <option key={c} value={c}>{c}</option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-[#CFE0D6]">{row.category}</span>
                        )}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        {isEditing ? (
                          <select
                            value={editDraft.priority}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, priority: e.target.value as GmailPriority })
                            }
                            className="rounded-lg border border-[#2A3830] bg-[#101613] px-2 py-1 text-xs text-[#EBF2EE]"
                          >
                            {PRIORITIES.map((p) => (
                              <option key={p} value={p}>{p}</option>
                            ))}
                          </select>
                        ) : (
                          <span
                            className={
                              row.priority === 'High'
                                ? 'text-rose-300 font-medium'
                                : row.priority === 'Low'
                                ? 'text-[#7F9187]'
                                : 'text-amber-200'
                            }
                          >
                            {row.priority}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 min-w-[220px] max-w-md">
                        <div className="font-medium text-[#EBF2EE] truncate">{row.subject}</div>
                        <div className="text-[11px] text-[#7F9187] truncate">{row.from}</div>
                        {isEditing ? (
                          <input
                            value={editDraft.summary}
                            onChange={(e) => setEditDraft({ ...editDraft, summary: e.target.value })}
                            className="mt-1.5 w-full rounded-lg border border-[#2A3830] bg-[#101613] px-2 py-1 text-xs text-[#EBF2EE]"
                          />
                        ) : (
                          <p className="mt-1 text-[11px] text-[#95A69C] line-clamp-2">{row.summary}</p>
                        )}
                      </td>
                      <td className="px-3 py-3 min-w-[140px]">
                        {isEditing ? (
                          <input
                            value={editDraft.actionRequired}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, actionRequired: e.target.value })
                            }
                            className="w-full rounded-lg border border-[#2A3830] bg-[#101613] px-2 py-1 text-xs text-[#EBF2EE]"
                          />
                        ) : (
                          <span className="text-[#B6C7BD]">{row.actionRequired}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={mutatingRowId === row.id}
                              onClick={() => void handleSaveRowEdit(row.id)}
                              aria-label="Save row changes"
                              className="flex h-7 w-7 items-center justify-center rounded-full bg-[#4ADE80] text-[#08150D]"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingRowId(null)}
                              aria-label="Cancel edit"
                              className="flex h-7 w-7 items-center justify-center rounded-full bg-[#24322B] text-[#CFE0D6]"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : isConfirmingDel ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={mutatingRowId === row.id}
                              onClick={() => void handleDeleteRow(row.id)}
                              aria-label="Confirm remove row"
                              className="flex h-7 w-7 items-center justify-center rounded-full bg-rose-500 text-white"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteRowId(null)}
                              aria-label="Cancel remove"
                              className="flex h-7 w-7 items-center justify-center rounded-full bg-[#24322B] text-[#CFE0D6]"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEditRow(row)}
                              title="Modify row"
                              aria-label="Modify row"
                              className="p-1.5 rounded-lg text-[#8FA097] hover:bg-[#24322B] hover:text-white"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteRowId(row.id)}
                              title="Remove row from report"
                              aria-label="Remove row from report"
                              className="p-1.5 rounded-lg text-[#8FA097] hover:bg-rose-500/15 hover:text-rose-400"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
