import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Menu,
  Mic,
  MicOff,
  PhoneOff,
  Volume2,
  VolumeX,
  ArrowUpRight,
  Bell,
  ExternalLink,
  X,
  MessageCircle,
  Video,
  Heart,
  Smartphone,
} from 'lucide-react';
import { useOnlineStatus } from './hooks/usePWA.ts';
import { OfflineIndicator, PWAInstallButton } from './components/PWAWidgets.tsx';
import { MobileControlPanel } from './components/MobileControlPanel.tsx';
import { loadOfflineSnapshot, saveOfflineSnapshot } from './lib/localOfflineAi.ts';
import {
  auth,
  authFetch,
  completeRedirectSignIn,
  formatFirebaseAuthError,
  getWorkspaceAccessToken,
  isTopLevelWindow,
  logOut,
  signInWithGoogle,
  signInWithGoogleRedirect,
} from './lib/firebase.ts';
import type { GmailManagerConfig, GmailReportFormat } from './shared/gmailManager.ts';
import type {
  AgentDTO,
  ModelCatalogItem,
  NavSection,
  OrchestrationMode,
  ProfileDTO,
  WorkspaceDTO,
} from './shared/types.ts';
import { SignedOutScreen } from './components/SignedOutScreen.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { HomeView } from './components/views/HomeView.tsx';
import { MessengerView } from './components/views/MessengerView.tsx';
import { AgentTeamsView } from './components/views/AgentTeamsView.tsx';
import { TasksView } from './components/views/TasksView.tsx';
import { WorkspaceView } from './components/views/WorkspaceView.tsx';
import { SpaceView } from './components/views/SpaceView.tsx';
import { IntegrationsView } from './components/views/IntegrationsView.tsx';
import { AutomationsView } from './components/views/AutomationsView.tsx';
import { MeetupView, type MeetupCallStatus } from './components/views/MeetupView.tsx';
import { LeelaView } from './components/views/LeelaView.tsx';
import { SettingsView } from './components/views/SettingsView.tsx';

function formatCallTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [bootstrapping, setBootstrapping] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  const [profile, setProfile] = useState<ProfileDTO | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceDTO[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<number | null>(null);
  const [agents, setAgents] = useState<AgentDTO[]>([]);
  const [models, setModels] = useState<ModelCatalogItem[]>([]);
  const [usageToday, setUsageToday] = useState({ totalTokens: 0, dailyLimit: 150000, calls: 0 });
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState(0);

  const isOnline = useOnlineStatus();
  const [activeNav, setActiveNav] = useState<NavSection>('messenger');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [settingsMobileTab, setSettingsMobileTab] = useState<'phone' | 'local-ai' | 'guide' | null>(null);
  const [offlinePanelOpen, setOfflinePanelOpen] = useState(false);
  const [pendingPrompt, setPendingPrompt] = useState<{
    prompt: string;
    mode?: OrchestrationMode;
    agentId?: number;
    agentIds?: number[];
  } | null>(null);
  const [autoStartVoice, setAutoStartVoice] = useState<{ agentId?: number } | null>(null);
  const [meetupStatus, setMeetupStatus] = useState<MeetupCallStatus>({
    inMeeting: false,
    topic: 'All-Hands AI Meetup',
    micMuted: false,
    speakerMuted: false,
    cameraOn: false,
    elapsedSec: 0,
    speakingAgentName: null,
    thinkingAgentName: null,
    isAssembling: false,
    lineCount: 0,
  });
  const [meetupEndSignal, setMeetupEndSignal] = useState(0);
  const [meetupMicSignal, setMeetupMicSignal] = useState(0);
  const [meetupSpeakerSignal, setMeetupSpeakerSignal] = useState(0);
  const [gmailReminder, setGmailReminder] = useState<{
    reminderText: string;
    fileUrl: string;
    format: GmailReportFormat;
  } | null>(null);
  const gmailSchedulerBusyRef = useRef(false);

  const handleMeetupStatusChange = useCallback((status: MeetupCallStatus) => {
    setMeetupStatus(status);
  }, []);

  const showGmailReportReminder = useCallback(
    (payload: { reminderText: string; fileUrl: string; format: GmailReportFormat }) => {
      setGmailReminder(payload);
      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        try {
          new Notification('CREO Gmail Manager Report Ready', {
            body: payload.reminderText,
          });
        } catch {
          // ignore notification errors in restricted iframes
        }
      }
    },
    []
  );

  const loadBootstrap = async () => {
    setBootstrapping(true);
    setBootError(null);
    try {
      const res = await authFetch('/api/bootstrap');
      if (res.status === 401) {
        const err = await res.json().catch(() => ({}));
        await logOut().catch(() => {});
        setProfile(null);
        setWorkspaces([]);
        setAgents([]);
        setActiveWorkspaceId(null);
        setBootError(null);
        setAuthError(
          err.error || 'Your previous session expired or mismatched. Please sign in again.'
        );
        return;
      }
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to initialize CREO AI OS.');
      }
      const data = await res.json();
      setProfile(data.profile);
      const wsList = (data.workspaces ?? []) as WorkspaceDTO[];
      setWorkspaces(wsList);
      setAgents(data.agents ?? []);
      setModels(data.models ?? []);
      setUsageToday(data.usageToday ?? { totalTokens: 0, dailyLimit: 150000, calls: 0 });
      setPendingApprovalsCount(data.pendingApprovalsCount ?? 0);

      saveOfflineSnapshot({
        profile: data.profile ?? null,
        workspaces: wsList,
        agents: (data.agents ?? []) as AgentDTO[],
      });

      setActiveWorkspaceId((current) => {
        if (current && wsList.some((w) => w.id === current)) return current;
        const preferred =
          wsList.find((w) => w.mode === (data.profile?.defaultWorkspaceMode || 'personal')) ??
          wsList.find((w) => w.mode === 'personal') ??
          wsList[0];
        return preferred?.id ?? null;
      });
    } catch (err) {
      setBootError(err instanceof Error ? err.message : 'Unable to connect to CREO AI OS.');
    } finally {
      setBootstrapping(false);
    }
  };

  useEffect(() => {
    void completeRedirectSignIn().catch((err) => {
      console.warn('Google redirect sign-in failed:', err);
      setAuthError(formatFirebaseAuthError(err));
    });

    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser) {
        setBootError(null);
        void loadBootstrap();
      } else {
        setProfile(null);
        setWorkspaces([]);
        setAgents([]);
        setActiveWorkspaceId(null);
        setBootError(null);
      }
    });
    return unsub;
  }, []);

  // Background daily 12:00 PM & 6:00 PM Gmail Manager scheduler (runs whenever app is open & Google connected)
  useEffect(() => {
    if (!user || !profile || !activeWorkspaceId) return;

    const checkAndRunSchedule = async () => {
      if (gmailSchedulerBusyRef.current) return;
      const wsToken = getWorkspaceAccessToken();
      if (!wsToken) return;

      gmailSchedulerBusyRef.current = true;
      try {
        const cfgRes = await authFetch('/api/gmail-manager/config');
        if (!cfgRes.ok) return;
        const { config } = (await cfgRes.json()) as { config: GmailManagerConfig };
        if (!config.enabled || !Array.isArray(config.scheduleTimes)) return;

        const now = new Date();
        const yyyy = now.getFullYear();
        const mm = String(now.getMonth() + 1).padStart(2, '0');
        const dd = String(now.getDate()).padStart(2, '0');
        const today = `${yyyy}-${mm}-${dd}`;
        const curMinutes = now.getHours() * 60 + now.getMinutes();

        for (const timeStr of config.scheduleTimes) {
          const [hStr, mStr] = timeStr.split(':');
          const slotMinutes = Number(hStr) * 60 + Number(mStr);
          if (!Number.isFinite(slotMinutes)) continue;
          const diff = curMinutes - slotMinutes;
          const slotKey = `${today}@${timeStr}`;

          // Trigger within a 15-minute window once per day per scheduled slot
          if (diff >= 0 && diff <= 15 && config.lastRunSlot !== slotKey) {
            const runRes = await authFetch('/api/gmail-manager/run', {
              method: 'POST',
              body: JSON.stringify({
                workspaceId: activeWorkspaceId,
                slot: slotKey,
              }),
            });
            if (runRes.ok) {
              const result = (await runRes.json()) as {
                reminderText: string;
                fileUrl: string;
                config: GmailManagerConfig;
              };
              showGmailReportReminder({
                reminderText: result.reminderText,
                fileUrl: result.fileUrl,
                format: result.config.format,
              });
            }
            break;
          }
        }
      } catch {
        // silent retry on next tick
      } finally {
        gmailSchedulerBusyRef.current = false;
      }
    };

    void checkAndRunSchedule();
    const timer = window.setInterval(() => {
      void checkAndRunSchedule();
    }, 30000);
    return () => window.clearInterval(timer);
  }, [user, profile, activeWorkspaceId, showGmailReportReminder]);

  const handleSignIn = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request'
      ) {
        console.warn('Google sign-in interrupted:', code);
      } else {
        console.error('Google sign-in failed:', err);
      }
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignInRedirect = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogleRedirect();
    } catch (err) {
      console.warn('Google redirect sign-in failed:', err);
      setAuthError(formatFirebaseAuthError(err));
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    setMeetupEndSignal((n) => n + 1);
    await logOut();
    setActiveNav('messenger');
  };

  const refreshAgents = async () => {
    const res = await authFetch('/api/agents');
    if (res.ok) {
      const data = await res.json();
      setAgents(data.agents ?? []);
    }
  };

  const refreshWorkspaces = async () => {
    const res = await authFetch('/api/workspaces');
    if (res.ok) {
      const data = await res.json();
      setWorkspaces(data.workspaces ?? []);
    }
  };

  const launchPrompt = (
    prompt: string,
    mode: OrchestrationMode = 'auto',
    options?: { agentId?: number; agentIds?: number[] }
  ) => {
    setPendingPrompt({
      prompt,
      mode,
      agentId: options?.agentId,
      agentIds: options?.agentIds,
    });
    setActiveNav('messenger');
  };

  if (!authReady) {
    return (
      <div className="min-h-[100dvh] bg-[#0C110F] flex flex-col items-center justify-center gap-4 p-4 text-sm text-[#8FA097]">
        <span>Loading your personal AI workspace...</span>
        {!isOnline && (
          <button
            type="button"
            onClick={() => setOfflinePanelOpen(true)}
            className="rounded-full bg-[#4ADE80] px-4 py-2 text-xs font-semibold text-[#08150D]"
          >
            Open Offline Local AI & Phone Control
          </button>
        )}
        {offlinePanelOpen && (
          <div className="w-full max-w-3xl text-left">
            <MobileControlPanel defaultTab="local-ai" />
          </div>
        )}
      </div>
    );
  }

  if (!user) {
    if (!isOnline || offlinePanelOpen) {
      const snap = loadOfflineSnapshot();
      return (
        <div className="min-h-[100dvh] bg-[#0C110F] text-[#EBF2EE] p-3 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="font-display text-lg font-semibold">CREO AI OS · Offline Workspace</h1>
              <p className="text-xs text-[#8FA097]">
                {snap
                  ? `Cached ${snap.agents.length} agents locally (${new Date(snap.savedAt).toLocaleDateString()})`
                  : 'Running offline with Termux phone control and local AI.'}
              </p>
            </div>
            {isOnline && (
              <button
                type="button"
                onClick={() => setOfflinePanelOpen(false)}
                className="rounded-full border border-[#2C3A32] px-3 py-1.5 text-xs text-[#CFE0D6]"
              >
                Back to Sign In
              </button>
            )}
          </div>
          <MobileControlPanel defaultTab="local-ai" />
        </div>
      );
    }
    return (
      <SignedOutScreen
        onSignIn={() => void handleSignIn()}
        onSignInRedirect={isTopLevelWindow() ? () => void handleSignInRedirect() : undefined}
        isSigningIn={isSigningIn}
        error={authError}
      />
    );
  }

  const activeWorkspace = workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0] ?? null;

  const openMobileTools = (tab: 'phone' | 'local-ai' | 'guide' = 'phone') => {
    setSettingsMobileTab(tab);
    setActiveNav('settings');
    window.setTimeout(() => {
      document.getElementById('mobile-offline-panel')?.scrollIntoView({ behavior: 'smooth' });
    }, 80);
  };

  return (
    <div className="min-h-[100dvh] bg-[#0C110F] text-[#EBF2EE] flex">
      <Sidebar
        activeNav={activeNav}
        onSelectNav={setActiveNav}
        workspaces={workspaces}
        activeWorkspace={activeWorkspace}
        onSwitchWorkspace={(id) => setActiveWorkspaceId(id)}
        profile={profile}
        pendingApprovalsCount={pendingApprovalsCount}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        meetupLive={meetupStatus.inMeeting}
      />

      <div className="flex-1 flex flex-col min-w-0 p-2 pb-20 sm:p-3 sm:pb-24 lg:p-3 lg:pl-0 lg:pb-3">
        {/* Mobile Minimal Header */}
        <div className="lg:hidden pt-safe flex items-center justify-between gap-2 px-1.5 pb-2">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="inline-flex items-center gap-2 rounded-full border border-[#25312B] bg-[#141B17] px-3 py-1.5 text-xs font-medium text-[#EBF2EE]"
          >
            <Menu className="w-4 h-4" />
            <span>Menu</span>
          </button>
          <span className="font-display text-sm font-semibold text-[#EBF2EE]">CREO AI OS</span>
          <PWAInstallButton compact />
        </div>

        {/* Offline Banner */}
        {!isOnline && <OfflineIndicator onOpenOfflineTools={() => openMobileTools('local-ai')} />}

        {/* Gmail Manager Report Ready Reminder Banner */}
        {gmailReminder && (
          <div
            role="status"
            className="mb-2 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#4ADE80]/40 bg-[#14241B] px-4 py-2.5 shadow-[0_8px_28px_rgba(0,0,0,0.45)]"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Bell className="w-4 h-4 text-[#5BE49B] shrink-0" />
              <span className="text-xs text-[#EBF5EF] truncate sm:whitespace-normal">
                {gmailReminder.reminderText}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <a
                href={gmailReminder.fileUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-full bg-[#4ADE80] px-3 py-1 text-xs font-semibold text-[#08150D] hover:bg-[#62EA94]"
              >
                <ExternalLink className="w-3 h-3" />
                Open {gmailReminder.format === 'doc' ? 'Doc' : 'Sheet'}
              </a>
              <button
                type="button"
                onClick={() => setActiveNav('automations')}
                className="rounded-full border border-[#2C4236] px-3 py-1 text-xs text-[#CFE0D6] hover:bg-[#1E3127]"
              >
                Manage
              </button>
              <button
                type="button"
                onClick={() => setGmailReminder(null)}
                aria-label="Dismiss reminder"
                className="p-1 text-[#8FA097] hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Active Background Call Bar (only shown while on another view during a live call) */}
        {meetupStatus.inMeeting && activeNav !== 'meetup' && (
          <div
            role="region"
            aria-label="Live AI Meetup call"
            className="mb-2 flex items-center justify-between gap-3 rounded-2xl border border-[#4ADE80]/35 bg-[#121D17] px-3.5 py-2 shadow-[0_6px_24px_rgba(0,0,0,0.4)]"
          >
            <button
              type="button"
              onClick={() => setActiveNav('meetup')}
              className="flex items-center gap-2.5 min-w-0 text-left group"
              title="Return to AI Meetup"
            >
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#4ADE80] opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#4ADE80]" />
              </span>
              <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                <span className="text-xs font-semibold text-[#EBF2EE] truncate max-w-[160px] sm:max-w-[240px]">
                  {meetupStatus.topic}
                </span>
                <span className="font-mono text-[11px] font-medium tabular-nums text-[#5BE49B] shrink-0">
                  {formatCallTimer(meetupStatus.elapsedSec)}
                </span>
                <span className="hidden sm:inline text-[11px] text-[#8FA097] truncate">
                  ·{' '}
                  {meetupStatus.isAssembling
                    ? 'Agents assembling...'
                    : meetupStatus.speakingAgentName
                    ? `${meetupStatus.speakingAgentName} speaking...`
                    : meetupStatus.thinkingAgentName
                    ? `${meetupStatus.thinkingAgentName} thinking...`
                    : meetupStatus.micMuted
                    ? 'Mic muted · background'
                    : 'Listening in background'}
                </span>
              </span>
              <ArrowUpRight className="w-3.5 h-3.5 text-[#7F9187] group-hover:text-[#5BE49B] shrink-0 hidden sm:block" />
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setMeetupMicSignal((n) => n + 1)}
                title={meetupStatus.micMuted ? 'Unmute mic' : 'Mute mic'}
                aria-label={meetupStatus.micMuted ? 'Unmute mic' : 'Mute mic'}
                className={`flex h-8 w-8 items-center justify-center rounded-full border transition-colors ${
                  meetupStatus.micMuted
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                    : 'border-[#2C3A32] bg-[#1A241E] text-[#EBF2EE] hover:bg-[#233229]'
                }`}
              >
                {meetupStatus.micMuted ? (
                  <MicOff className="w-3.5 h-3.5" />
                ) : (
                  <Mic className="w-3.5 h-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setMeetupSpeakerSignal((n) => n + 1)}
                title={meetupStatus.speakerMuted ? 'Unmute speaker' : 'Mute speaker'}
                aria-label={meetupStatus.speakerMuted ? 'Unmute speaker' : 'Mute speaker'}
                className={`flex h-8 w-8 items-center justify-center rounded-full border transition-colors ${
                  meetupStatus.speakerMuted
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                    : 'border-[#2C3A32] bg-[#1A241E] text-[#EBF2EE] hover:bg-[#233229]'
                }`}
              >
                {meetupStatus.speakerMuted ? (
                  <VolumeX className="w-3.5 h-3.5" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setMeetupEndSignal((n) => n + 1)}
                title="Cut call"
                aria-label="Cut call"
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-rose-500 px-3 text-xs font-semibold text-white hover:bg-rose-400 transition-colors"
              >
                <PhoneOff className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Cut Call</span>
              </button>
            </div>
          </div>
        )}

        {/* Floating Rounded Main Panel (Teamily.ai style) */}
        <main className="flex-1 rounded-2xl border border-[#202B25] bg-[#121815] overflow-hidden min-h-[calc(100dvh-8rem)] lg:min-h-[calc(100dvh-1.5rem)]">
          {bootstrapping && !profile ? (
            <div className="p-6 sm:p-8 space-y-4">
              <div className="h-44 rounded-2xl bg-[#18201C] animate-pulse" />
              <div className="h-24 rounded-2xl bg-[#18201C] animate-pulse" />
            </div>
          ) : bootError ? (
            <div className="p-4 sm:p-6 space-y-4">
              <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 sm:p-6 text-sm text-rose-200 flex flex-wrap items-center justify-between gap-4">
                <span>{bootError}</span>
                <button
                  type="button"
                  onClick={() => void loadBootstrap()}
                  className="rounded-full bg-rose-500/20 px-4 py-1.5 text-xs font-medium text-rose-100"
                >
                  Retry
                </button>
              </div>
              <MobileControlPanel defaultTab={isOnline ? 'phone' : 'local-ai'} />
            </div>
          ) : profile && activeWorkspace ? (
            <>
              {activeNav === 'home' && (
                <HomeView
                  profile={profile}
                  workspaces={workspaces}
                  activeWorkspace={activeWorkspace}
                  agents={agents}
                  usageToday={usageToday}
                  onNavigate={setActiveNav}
                  onSwitchWorkspace={(id) => setActiveWorkspaceId(id)}
                  onLaunchPrompt={launchPrompt}
                  onApprovalsChanged={() => void loadBootstrap()}
                  onProfileUpdated={(updated) => setProfile(updated)}
                />
              )}
              {activeNav === 'messenger' && (
                <MessengerView
                  activeWorkspace={activeWorkspace}
                  agents={agents}
                  initialPrompt={pendingPrompt}
                  onConsumeInitialPrompt={() => setPendingPrompt(null)}
                  autoStartVoice={autoStartVoice}
                  onConsumeAutoStartVoice={() => setAutoStartVoice(null)}
                  onActivityCompleted={() => void loadBootstrap()}
                />
              )}
              {activeNav === 'agents' && (
                <AgentTeamsView
                  agents={agents}
                  models={models}
                  onRefreshAgents={refreshAgents}
                  onChatWithAgent={(agent) =>
                    launchPrompt(`Hi ${agent.name}, ready to work together?`, 'single', {
                      agentId: agent.id,
                    })
                  }
                  onCallAgent={(agent) => {
                    setAutoStartVoice({ agentId: agent.id });
                    setActiveNav('messenger');
                  }}
                  onLaunchTeam={(agentIds, mode) =>
                    launchPrompt(
                      'Introduce your roles briefly and ask what we should tackle together first.',
                      mode,
                      { agentIds }
                    )
                  }
                />
              )}
              <div className={activeNav === 'meetup' ? 'block h-full' : 'hidden'}>
                <MeetupView
                  profile={profile}
                  activeWorkspace={activeWorkspace}
                  agents={agents}
                  onActivityCompleted={() => void loadBootstrap()}
                  isActiveView={activeNav === 'meetup'}
                  onCallStatusChange={handleMeetupStatusChange}
                  endCallSignal={meetupEndSignal}
                  toggleMicSignal={meetupMicSignal}
                  toggleSpeakerSignal={meetupSpeakerSignal}
                />
              </div>
              {activeNav === 'leela' && (
                <LeelaView profile={profile} activeWorkspace={activeWorkspace} />
              )}
              {(activeNav === 'knowledge' || activeNav === 'memory') && (
                <SpaceView
                  activeWorkspace={activeWorkspace}
                  initialMode={activeNav === 'memory' ? 'memory' : 'artifact'}
                />
              )}
              {activeNav === 'tasks' && (
                <div className="p-6 sm:p-8">
                  <TasksView activeWorkspace={activeWorkspace} agents={agents} />
                </div>
              )}
              {activeNav === 'workspace' && (
                <div className="p-6 sm:p-8">
                  <WorkspaceView
                    workspaces={workspaces}
                    activeWorkspace={activeWorkspace}
                    onSelectWorkspace={(id) => setActiveWorkspaceId(id)}
                    onRefreshWorkspaces={refreshWorkspaces}
                    onApprovalsChanged={() => void loadBootstrap()}
                  />
                </div>
              )}
              {activeNav === 'integrations' && (
                <div className="p-6 sm:p-8">
                  <IntegrationsView />
                </div>
              )}
              {activeNav === 'automations' && (
                <AutomationsView
                  activeWorkspace={activeWorkspace}
                  agents={agents}
                  onRunAutomation={(prompt, mode) => launchPrompt(prompt, mode)}
                  onGmailReportCreated={showGmailReportReminder}
                  onTasksChanged={() => void loadBootstrap()}
                />
              )}
              {activeNav === 'settings' && (
                <div className="p-4 sm:p-8">
                  <SettingsView
                    profile={profile}
                    onProfileUpdated={(updated) => setProfile(updated)}
                    onSignOut={() => void handleSignOut()}
                    focusMobilePanel={settingsMobileTab}
                  />
                </div>
              )}
            </>
          ) : null}
        </main>
      </div>

      {/* Thumb-friendly Fixed Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile quick navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-[#202B25] bg-[#0E1411]/95 backdrop-blur-md px-2 pt-1.5 bottom-nav-safe"
      >
        <div className="grid grid-cols-5 gap-1 max-w-md mx-auto">
          <button
            type="button"
            onClick={() => setActiveNav('messenger')}
            className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-medium transition-colors ${
              activeNav === 'messenger' ? 'text-[#5BE49B] bg-[#1C2D23]' : 'text-[#8FA097]'
            }`}
          >
            <MessageCircle className="w-4 h-4" />
            <span>Chat</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveNav('meetup')}
            className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-medium transition-colors ${
              activeNav === 'meetup' ? 'text-[#5BE49B] bg-[#1C2D23]' : 'text-[#8FA097]'
            }`}
          >
            <Video className="w-4 h-4" />
            <span>Meet</span>
            {meetupStatus.inMeeting && (
              <span className="absolute right-4 top-1 h-2 w-2 rounded-full bg-[#4ADE80] animate-pulse" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveNav('leela')}
            className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-medium transition-colors ${
              activeNav === 'leela' ? 'text-pink-300 bg-pink-500/15' : 'text-[#8FA097]'
            }`}
          >
            <Heart className="w-4 h-4" />
            <span>Leela</span>
          </button>
          <button
            type="button"
            onClick={() => openMobileTools(isOnline ? 'phone' : 'local-ai')}
            className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-medium transition-colors ${
              activeNav === 'settings' ? 'text-[#5BE49B] bg-[#1C2D23]' : 'text-[#8FA097]'
            }`}
          >
            <Smartphone className="w-4 h-4" />
            <span>Phone</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-medium text-[#8FA097] hover:text-[#EBF2EE]"
          >
            <Menu className="w-4 h-4" />
            <span>More</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
