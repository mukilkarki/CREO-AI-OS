import React from 'react';
import {
  MessageCircle,
  Bot,
  Video,
  ListChecks,
  CheckSquare,
  Layers,
  Plug,
  Briefcase,
  Settings,
  Heart,
  X,
} from 'lucide-react';
import type { NavSection, ProfileDTO, WorkspaceDTO } from '../shared/types.ts';

interface SidebarProps {
  activeNav: NavSection;
  onSelectNav: (nav: NavSection) => void;
  workspaces: WorkspaceDTO[];
  activeWorkspace: WorkspaceDTO | null;
  onSwitchWorkspace: (id: number) => void;
  profile: ProfileDTO | null;
  pendingApprovalsCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  meetupLive?: boolean;
}

const PRIMARY_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: React.FC<{ className?: string }>;
  matchIds?: NavSection[];
}> = [
  { id: 'messenger', label: 'Messenger', icon: MessageCircle },
  { id: 'agents', label: 'Agents', icon: Bot },
  { id: 'meetup', label: 'AI Meetup', icon: Video },
  { id: 'leela', label: 'Leela', icon: Heart },
  { id: 'automations', label: 'Automations', icon: ListChecks },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare },
  { id: 'knowledge', label: 'Space', icon: Layers, matchIds: ['knowledge', 'memory'] },
];

const UTILITY_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'workspace', label: 'Workspace', icon: Briefcase },
  { id: 'integrations', label: 'Integrations', icon: Plug },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeNav,
  onSelectNav,
  profile,
  pendingApprovalsCount,
  mobileOpen,
  onCloseMobile,
  meetupLive = false,
}) => {
  const initial = (profile?.displayName || profile?.email || 'U').charAt(0).toUpperCase();

  const isActive = (item: (typeof PRIMARY_ITEMS)[number]) =>
    item.matchIds ? item.matchIds.includes(activeNav) : activeNav === item.id;

  const BrandMark = () => (
    <button
      type="button"
      onClick={() => {
        onSelectNav('home');
        onCloseMobile();
      }}
      title="Personal Hub"
      aria-label="Go to Personal Hub"
      className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#4ADE80] text-[#08150D] transition-transform hover:scale-[1.04] active:scale-[0.98]"
    >
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M5 7C5 5.895 5.895 5 7 5H17C18.105 5 19 5.895 19 7V11.5C19 12.605 18.105 13.5 17 13.5H13.5V19H10.5V13.5H7C5.895 13.5 5 12.605 5 11.5V7Z"
          fill="#08150D"
        />
        <circle cx="9.25" cy="9.25" r="1.4" fill="#4ADE80" />
        <circle cx="14.75" cy="9.25" r="1.4" fill="#4ADE80" />
      </svg>
    </button>
  );

  return (
    <>
      {/* Desktop Slim Icon Rail (Teamily.ai style) */}
      <aside className="hidden lg:flex lg:w-[68px] lg:shrink-0 h-screen sticky top-0 flex-col items-center justify-between py-4 bg-[#0C110F]">
        <div className="flex flex-col items-center gap-5">
          <BrandMark />

          <nav className="flex flex-col items-center gap-2" aria-label="Primary">
            {PRIMARY_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = isActive(item);
              return (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  aria-label={item.label}
                  onClick={() => onSelectNav(item.id)}
                  className={`group relative flex h-11 w-11 items-center justify-center rounded-full transition-colors ${
                    active
                      ? item.id === 'leela'
                        ? 'bg-pink-500/20 text-pink-300'
                        : 'bg-[#21382B] text-[#5BE49B]'
                      : item.id === 'leela'
                      ? 'text-pink-300/75 hover:bg-purple-500/15 hover:text-pink-200'
                      : 'text-[#8FA097] hover:bg-[#18201C] hover:text-[#EBF2EE]'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  {item.id === 'meetup' && meetupLive && (
                    <span
                      className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-[#4ADE80] ring-2 ring-[#0C110F] animate-pulse"
                      aria-label="Live call in background"
                    />
                  )}
                  <span className="pointer-events-none absolute left-14 z-50 whitespace-nowrap rounded-lg border border-[#2A3831] bg-[#18201C] px-2.5 py-1 text-xs font-medium text-[#EBF2EE] opacity-0 shadow-lg transition-opacity group-hover:opacity-100">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col items-center gap-2">
          {UTILITY_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={item.label}
                aria-label={item.label}
                onClick={() => onSelectNav(item.id)}
                className={`group relative flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
                  active
                    ? 'bg-[#21382B] text-[#5BE49B]'
                    : 'text-[#7F9187] hover:bg-[#18201C] hover:text-[#EBF2EE]'
                }`}
              >
                <Icon className="w-[18px] h-[18px]" />
                {item.id === 'workspace' && pendingApprovalsCount > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#4ADE80] px-1 font-mono text-[10px] font-semibold text-[#08150D]">
                    {pendingApprovalsCount}
                  </span>
                )}
                <span className="pointer-events-none absolute left-14 z-50 whitespace-nowrap rounded-lg border border-[#2A3831] bg-[#18201C] px-2.5 py-1 text-xs font-medium text-[#EBF2EE] opacity-0 shadow-lg transition-opacity group-hover:opacity-100">
                  {item.label}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            title="Profile & Hub"
            aria-label="Profile & Hub"
            onClick={() => onSelectNav('home')}
            className={`mt-1 flex h-9 w-9 overflow-hidden items-center justify-center rounded-full border-2 transition-colors ${
              activeNav === 'home'
                ? 'border-[#5BE49B]'
                : 'border-[#25312B] hover:border-[#4A6154]'
            }`}
          >
            {profile?.avatarUrl ? (
              <img
                src={profile.avatarUrl}
                alt={profile.displayName || 'User'}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="flex h-full w-full items-center justify-center bg-[#21382B] text-xs font-semibold text-[#D7F2DE]">
                {initial}
              </span>
            )}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 max-w-[82vw] h-full bg-[#0E1411] border-r border-[#25312B] flex flex-col p-4">
            <div className="flex items-center justify-between pb-4 border-b border-[#25312B]">
              <div className="flex items-center gap-3">
                <BrandMark />
                <span className="font-display text-base font-semibold text-[#EBF2EE]">
                  CREO AI OS
                </span>
              </div>
              <button
                type="button"
                onClick={onCloseMobile}
                className="p-1.5 text-[#8FA097] hover:text-white"
                aria-label="Close navigation menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto py-4 space-y-1">
              {[...PRIMARY_ITEMS, { id: 'home' as NavSection, label: 'Personal Hub', icon: Settings }, ...UTILITY_ITEMS].map(
                (item) => {
                  if (item.label === 'Personal Hub') return null;
                  const Icon = item.icon;
                  const active = isActive(item as (typeof PRIMARY_ITEMS)[number]);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectNav(item.id);
                        onCloseMobile();
                      }}
                      className={`w-full flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                        active
                          ? 'bg-[#21382B] text-[#5BE49B]'
                          : 'text-[#9FB0A6] hover:bg-[#18201C] hover:text-[#EBF2EE]'
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{item.label}</span>
                      </span>
                      {item.id === 'workspace' && pendingApprovalsCount > 0 && (
                        <span className="font-mono text-xs text-[#5BE49B]">{pendingApprovalsCount}</span>
                      )}
                      {item.id === 'meetup' && meetupLive && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#4ADE80]/15 px-2 py-0.5 text-[10px] font-semibold text-[#5BE49B]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#4ADE80] animate-pulse" />
                          Live
                        </span>
                      )}
                    </button>
                  );
                }
              )}
            </nav>

            <button
              type="button"
              onClick={() => {
                onSelectNav('home');
                onCloseMobile();
              }}
              className="flex items-center gap-3 rounded-xl border border-[#25312B] bg-[#141B17] p-3 text-left"
            >
              <span className="flex h-8 w-8 overflow-hidden items-center justify-center rounded-full bg-[#21382B] text-xs font-semibold text-[#D7F2DE] shrink-0">
                {profile?.avatarUrl ? (
                  <img
                    src={profile.avatarUrl}
                    alt={profile.displayName || 'User'}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  initial
                )}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-[#EBF2EE]">
                  {profile?.displayName || 'My Hub'}
                </span>
                <span className="block truncate text-xs text-[#7F9187]">Personal Hub</span>
              </span>
            </button>
          </aside>
        </div>
      )}
    </>
  );
};
