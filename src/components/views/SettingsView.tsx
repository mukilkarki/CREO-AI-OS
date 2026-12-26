import React, { useEffect, useRef, useState } from 'react';
import { Camera, Loader2, LogOut, RotateCcw, Save, Trash2 } from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import { PRESET_USER_DP_URL, processAvatarFileToDataUrl } from '../../lib/avatar.ts';
import type { ProfileDTO, UsageSummaryDTO, WorkspaceMode } from '../../shared/types.ts';
import { PWAInstallButton } from '../PWAWidgets.tsx';
import { MobileControlPanel } from '../MobileControlPanel.tsx';

interface SettingsViewProps {
  profile: ProfileDTO;
  onProfileUpdated: (profile: ProfileDTO) => void;
  onSignOut: () => void;
  focusMobilePanel?: 'phone' | 'local-ai' | 'guide' | null;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  profile,
  onProfileUpdated,
  onSignOut,
  focusMobilePanel = null,
}) => {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [defaultWorkspaceMode, setDefaultWorkspaceMode] = useState<WorkspaceMode>(
    profile.defaultWorkspaceMode
  );
  const [dailyTokenLimit, setDailyTokenLimit] = useState(profile.dailyTokenLimit);
  const [timezone, setTimezone] = useState(profile.timezone || 'UTC');
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [usage, setUsage] = useState<UsageSummaryDTO | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const persistAvatar = async (nextAvatarUrl: string | null, noticeText: string) => {
    setUploadingAvatar(true);
    setSavedNotice(null);
    setError(null);
    try {
      const res = await authFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ avatarUrl: nextAvatarUrl }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update profile photo.');
      onProfileUpdated(data.profile);
      setSavedNotice(noticeText);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update profile photo.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingAvatar(true);
    setSavedNotice(null);
    setError(null);
    try {
      const dataUrl = await processAvatarFileToDataUrl(file);
      await persistAvatar(dataUrl, 'Profile photo updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read image.');
      setUploadingAvatar(false);
    }
  };

  useEffect(() => {
    void (async () => {
      try {
        const res = await authFetch('/api/usage');
        if (res.ok) {
          setUsage(await res.json());
        }
      } catch (err) {
        console.error('Failed to load usage:', err);
      }
    })();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(null);
    setError(null);
    try {
      const res = await authFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName: displayName.trim(),
          defaultWorkspaceMode,
          dailyTokenLimit: Number(dailyTokenLimit),
          timezone: timezone.trim() || 'UTC',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update settings.');
      onProfileUpdated(data.profile);
      setSavedNotice('Settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const pct = usage
    ? Math.min(100, Math.round((usage.todayTokens / Math.max(1, usage.dailyLimit)) * 100))
    : 0;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-50">
            Settings & Usage
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Manage profile defaults, mobile app install, Termux phone control, offline AI, and usage limits.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PWAInstallButton />
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-2 rounded-lg border border-[#2C3A32] px-3.5 py-2 text-xs font-medium text-slate-300 hover:border-rose-500/40 hover:text-rose-200"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>
      </div>

      {/* Mobile Control, Offline Local AI & Self-Host Setup */}
      <MobileControlPanel defaultTab={focusMobilePanel ?? 'phone'} />

      {/* Profile Form */}
      <form
        onSubmit={(e) => void handleSave(e)}
        className="rounded-xl border border-[#25312B]/80 bg-[#18201C] p-6 space-y-5 max-w-3xl"
      >
        <div className="flex flex-wrap items-center gap-5 pb-5 border-b border-[#222D27]">
          <div className="h-20 w-20 rounded-full overflow-hidden border-2 border-[#2E3F35] bg-[#21382B] shrink-0 flex items-center justify-center">
            {profile.avatarUrl ? (
              <img
                src={profile.avatarUrl}
                alt={profile.displayName || 'Profile'}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="font-display text-2xl font-semibold text-[#D7F2DE]">
                {(profile.displayName || profile.email || 'U').charAt(0).toUpperCase()}
              </span>
            )}
          </div>
          <div className="space-y-2">
            <div>
              <div className="text-sm font-medium text-[#EBF2EE]">Profile Photo (DP)</div>
              <div className="text-xs text-[#8FA097]">
                Shown across your Hub, sidebar, and AI Meetup host tile.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#D7F2DE] px-3.5 py-1.5 text-xs font-semibold text-[#0C1A12] hover:bg-[#C3E9CE] disabled:opacity-50"
              >
                {uploadingAvatar ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Camera className="w-3.5 h-3.5" />
                )}
                <span>Upload Photo</span>
              </button>
              <button
                type="button"
                disabled={uploadingAvatar || profile.avatarUrl === PRESET_USER_DP_URL}
                onClick={() => void persistAvatar(PRESET_USER_DP_URL, 'Default profile photo restored.')}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#2C3A32] px-3 py-1.5 text-xs text-[#CBDAD1] hover:border-[#4ADE80]/40 disabled:opacity-45"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Use Default</span>
              </button>
              {profile.avatarUrl && (
                <button
                  type="button"
                  disabled={uploadingAvatar}
                  onClick={() => void persistAvatar(null, 'Profile photo removed.')}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#2C3A32] px-3 py-1.5 text-xs text-slate-400 hover:border-rose-500/40 hover:text-rose-200 disabled:opacity-45"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Remove</span>
                </button>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={(e) => void handleFileChange(e)}
                className="hidden"
              />
            </div>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Display Name</label>
            <input
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-lg border border-[#2C3A32] bg-[#0F1512] px-3 py-2 text-sm text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Account Email</label>
            <input
              disabled
              value={profile.email}
              className="w-full rounded-lg border border-[#25312B] bg-[#111714] px-3 py-2 text-sm text-slate-500"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Default Mode</label>
            <select
              value={defaultWorkspaceMode}
              onChange={(e) => setDefaultWorkspaceMode(e.target.value as WorkspaceMode)}
              className="w-full rounded-lg border border-[#2C3A32] bg-[#0F1512] px-3 py-2 text-sm text-slate-100"
            >
              <option value="business">Business</option>
              <option value="personal">Personal</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Daily Token Limit</label>
            <input
              type="number"
              min={1000}
              max={5000000}
              step={1000}
              value={dailyTokenLimit}
              onChange={(e) => setDailyTokenLimit(Number(e.target.value))}
              className="w-full rounded-lg border border-[#2C3A32] bg-[#0F1512] px-3 py-2 text-sm font-mono text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Timezone</label>
            <input
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full rounded-lg border border-[#2C3A32] bg-[#0F1512] px-3 py-2 text-sm text-slate-100"
            />
          </div>
        </div>

        {savedNotice && <p className="text-xs text-emerald-300">{savedNotice}</p>}
        {error && <p className="text-xs text-rose-300">{error}</p>}

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-lg bg-[#D7F2DE] px-4 py-2 text-xs font-semibold text-[#0C1A12] hover:bg-[#C3E9CE] disabled:opacity-50"
        >
          <Save className="w-3.5 h-3.5" />
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </form>

      {/* Usage Monitoring */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-semibold text-slate-100">
          Usage Monitoring & Limits
        </h2>
        {usage ? (
          <>
            <div className="rounded-xl border border-[#25312B]/80 bg-[#18201C] p-5 space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                <span className="text-slate-300">Daily Token Budget</span>
                <span className="font-mono tabular-nums text-slate-100">
                  {usage.todayTokens.toLocaleString()} / {usage.dailyLimit.toLocaleString()} ({pct}%)
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full transition-all ${pct > 85 ? 'bg-amber-400' : 'bg-sky-400'}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="grid grid-cols-3 gap-4 pt-2 text-xs text-slate-400">
                <div>
                  Calls Today: <span className="font-mono tabular-nums text-slate-200">{usage.totalCallsToday}</span>
                </div>
                <div>
                  Total Agent Runs: <span className="font-mono tabular-nums text-slate-200">{usage.totalRuns}</span>
                </div>
                <div>
                  30-Day Tokens: <span className="font-mono tabular-nums text-slate-200">{usage.totalTokens30d.toLocaleString()}</span>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-[#25312B]/80 bg-[#18201C] overflow-hidden">
              <div className="border-b border-[#25312B]/80 px-5 py-3.5 text-sm font-medium text-slate-200">
                Recent Usage Events
              </div>
              {usage.recentEvents.length === 0 ? (
                <div className="p-6 text-sm text-slate-400">No usage events recorded yet.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#25312B]/70 text-slate-500">
                      <tr>
                        <th className="px-5 py-2.5 font-medium">Event</th>
                        <th className="px-4 py-2.5 font-medium">Model</th>
                        <th className="px-4 py-2.5 font-medium">Status</th>
                        <th className="px-4 py-2.5 font-medium text-right">Tokens</th>
                        <th className="px-5 py-2.5 font-medium text-right">Latency</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#222D27]/60">
                      {usage.recentEvents.map((ev) => (
                        <tr key={ev.id}>
                          <td className="px-5 py-2.5 capitalize text-slate-300">{ev.eventType.replace('_', ' ')}</td>
                          <td className="px-4 py-2.5 font-mono text-slate-400">{ev.modelId}</td>
                          <td className="px-4 py-2.5">
                            <span className={ev.status === 'success' ? 'text-emerald-300' : 'text-rose-300'}>
                              {ev.status}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-200">
                            {ev.totalTokens.toLocaleString()}
                          </td>
                          <td className="px-5 py-2.5 text-right font-mono tabular-nums text-slate-400">
                            {ev.latencyMs}ms
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="h-28 rounded-xl bg-slate-800/30 animate-pulse" />
        )}
      </section>
    </div>
  );
};
