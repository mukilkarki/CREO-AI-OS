import React, { useEffect, useState } from 'react';
import {
  RefreshCw,
  ExternalLink,
  Link2,
  Unlink,
  Video,
  Plus,
  Check,
  Copy,
  ShieldAlert,
  X,
  Search,
  CloudSun,
  BookOpen,
  FileText,
  Database,
  GraduationCap,
  Boxes,
} from 'lucide-react';
import {
  authFetch,
  connectGoogleWorkspace,
  getWorkspaceAccessToken,
  setWorkspaceAccessToken,
  subscribeWorkspaceToken,
} from '../../lib/firebase.ts';
import type { IntegrationDTO } from '../../shared/types.ts';

interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  webViewLink?: string;
}

interface MeetSpace {
  name: string;
  meetingUri: string;
  meetingCode: string;
}

interface MeetConference {
  name: string;
  startTime?: string;
  endTime?: string;
}

interface GoogleTaskItem {
  id: string;
  title: string;
  status: string;
  due?: string;
  notes?: string;
}

interface WikiResult {
  pageid: number;
  title: string;
  snippet: string;
  url: string;
}

interface ArxivPaperResult {
  id: string;
  title: string;
  summary: string;
  authors: string[];
  published: string;
  url: string;
}

interface WikidataEntityResult {
  id: string;
  label: string;
  description: string;
  url: string;
}

interface OpenAlexWorkResult {
  id: string;
  title: string;
  publicationYear: number | null;
  citedByCount: number;
  authors: string[];
  url: string;
}

interface HuggingFaceModelResult {
  id: string;
  pipelineTag: string | null;
  downloads: number;
  likes: number;
  url: string;
}

interface WeatherData {
  city: string;
  country: string;
  temperatureC: number;
  windSpeedKmh: number;
  time: string;
  daily: Array<{
    date: string;
    maxC: number;
    minC: number;
    precipitationMm: number;
  }>;
}

interface GitHubRepo {
  id: number;
  fullName: string;
  description: string | null;
  htmlUrl: string;
  language: string | null;
  updatedAt: string;
  isPrivate: boolean;
}

type PendingConfirm =
  | { type: 'create_meet' }
  | { type: 'create_task'; title: string; notes: string; due: string };

type FilterTab = 'all' | 'live' | 'free' | 'google' | 'env';

const DESCRIPTIONS: Record<string, string> = {
  gemini: 'Core intelligence powered server-side via Gemini API free tier (GEMINI_API_KEY).',
  openrouter: 'Optional multi-model router for free-tier open-weight models via OPENROUTER_API_KEY.',
  gmail: 'Read recent messages for context and send replies only after explicit chat approval.',
  google_calendar: 'Check upcoming events and schedule new ones behind the chat approval popup.',
  google_drive: 'Browse recently modified Drive files for live document context.',
  google_docs: 'List your Google Docs directly using your connected Google Workspace session.',
  google_sheets: 'List your Google Sheets spreadsheets using your connected Google Workspace session.',
  github: 'Inspect repositories and engineering context when GITHUB_TOKEN is configured.',
  vercel: 'Track deployments and project status when VERCEL_TOKEN is configured.',
  supabase: 'Connect an external Supabase PostgreSQL project via SUPABASE_URL.',
  neon: 'Connect a serverless Neon PostgreSQL database via NEON_API_KEY.',
  notion: 'Sync pages and databases when NOTION_API_KEY is set in server secrets.',
  telegram: 'Connect a Telegram bot for personal notifications via TELEGRAM_BOT_TOKEN.',
  discord: 'Connect a Discord bot channel when DISCORD_BOT_TOKEN is configured.',
  n8n: 'Trigger custom personal workflows via a server-side N8N_WEBHOOK_URL.',
  cloudinary: 'Manage media uploads and transformations via CLOUDINARY_URL.',
  youtube: 'Research video transcripts and metadata via YOUTUBE_API_KEY.',
  wikipedia: 'Live free encyclopedia search with zero API key required.',
  open_meteo: 'Live free current conditions and 5-day forecast with zero API key required.',
  arxiv: 'Live free search across research preprints and papers with zero API key required.',
  wikidata: 'Live free structured knowledge graph entity search with zero API key required.',
  openalex: 'Live free scholarly works and citation search with zero API key required.',
  huggingface: 'Live free open-source model hub search (optional HF_TOKEN in server secrets).',
  langchain: 'Orchestrate LangChain / LangSmith traces when LANGCHAIN_API_KEY is configured.',
  crewai: 'Connect CrewAI multi-agent workflows when CREWAI_API_KEY is configured.',
  dify: 'Run Dify app pipelines when DIFY_API_KEY is set in server secrets.',
  dropbox: 'Access personal cloud files when DROPBOX_ACCESS_TOKEN is configured.',
  sentry: 'Track runtime errors and alerts when SENTRY_AUTH_TOKEN is configured.',
  google_meet: 'View recent conference records and create meeting spaces with confirmation.',
  google_tasks: 'Read open items and add new tasks behind explicit confirmation.',
  google_keep: 'Requires enterprise Google Workspace Admin domain-wide delegation. Use Space Memory or Notes for personal notes.',
};

const PRIORITY_ORDER = [
  'gemini',
  'openrouter',
  'huggingface',
  'arxiv',
  'openalex',
  'wikidata',
  'wikipedia',
  'open_meteo',
  'gmail',
  'google_calendar',
  'google_drive',
  'google_docs',
  'google_sheets',
  'google_meet',
  'google_tasks',
  'dropbox',
  'notion',
  'github',
  'vercel',
  'supabase',
  'neon',
  'langchain',
  'crewai',
  'dify',
  'n8n',
  'telegram',
  'discord',
  'cloudinary',
  'youtube',
  'sentry',
  'google_keep',
];

export const IntegrationsView: React.FC = () => {
  const [integrations, setIntegrations] = useState<IntegrationDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterTab>('all');
  const [search, setSearch] = useState('');
  const [hasToken, setHasToken] = useState(Boolean(getWorkspaceAccessToken()));
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);

  const [gmailMessages, setGmailMessages] = useState<
    Array<{ id: string; subject: string; from: string; date: string; snippet: string }>
  >([]);
  const [calendarEvents, setCalendarEvents] = useState<
    Array<{ id: string; summary: string; start: string; end: string; htmlLink?: string }>
  >([]);
  const [driveFiles, setDriveFiles] = useState<DriveFile[]>([]);
  const [docsFiles, setDocsFiles] = useState<DriveFile[]>([]);
  const [sheetsFiles, setSheetsFiles] = useState<DriveFile[]>([]);
  const [meetConferences, setMeetConferences] = useState<MeetConference[]>([]);
  const [createdSpace, setCreatedSpace] = useState<MeetSpace | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [googleTasks, setGoogleTasks] = useState<GoogleTaskItem[]>([]);
  const [wikiQuery, setWikiQuery] = useState('');
  const [wikiResults, setWikiResults] = useState<WikiResult[]>([]);
  const [arxivQuery, setArxivQuery] = useState('');
  const [arxivResults, setArxivResults] = useState<ArxivPaperResult[]>([]);
  const [wikidataQuery, setWikidataQuery] = useState('');
  const [wikidataResults, setWikidataResults] = useState<WikidataEntityResult[]>([]);
  const [openAlexQuery, setOpenAlexQuery] = useState('');
  const [openAlexResults, setOpenAlexResults] = useState<OpenAlexWorkResult[]>([]);
  const [hfQuery, setHfQuery] = useState('');
  const [hfResults, setHfResults] = useState<HuggingFaceModelResult[]>([]);
  const [weatherCity, setWeatherCity] = useState('');
  const [weatherData, setWeatherData] = useState<WeatherData | null>(null);
  const [githubRepos, setGithubRepos] = useState<GitHubRepo[]>([]);

  const [taskTitle, setTaskTitle] = useState('');
  const [taskNotes, setTaskNotes] = useState('');
  const [taskDue, setTaskDue] = useState('');
  const [showTaskForm, setShowTaskForm] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [checking, setChecking] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/integrations');
      if (res.ok) {
        const data = await res.json();
        const rows = (data.integrations ?? []) as IntegrationDTO[];
        rows.sort(
          (a, b) =>
            (PRIORITY_ORDER.indexOf(a.provider) === -1 ? 99 : PRIORITY_ORDER.indexOf(a.provider)) -
            (PRIORITY_ORDER.indexOf(b.provider) === -1 ? 99 : PRIORITY_ORDER.indexOf(b.provider))
        );
        setIntegrations(rows);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    return subscribeWorkspaceToken((active) => {
      setHasToken(active);
      void load();
    });
  }, []);

  const handleConnectWorkspace = async () => {
    setConnecting(true);
    setConnectError(null);
    setNotice(null);
    try {
      await connectGoogleWorkspace();
      await load();
    } catch (err) {
      setConnectError(
        err instanceof Error
          ? err.message
          : 'Google authorization was cancelled or blocked. Allow pop-ups and try again.'
      );
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnectWorkspace = () => {
    setWorkspaceAccessToken(null);
    setGmailMessages([]);
    setCalendarEvents([]);
    setDriveFiles([]);
    setDocsFiles([]);
    setSheetsFiles([]);
    setMeetConferences([]);
    setCreatedSpace(null);
    setGoogleTasks([]);
    setShowTaskForm(false);
    setNotice(null);
  };

  const runFetch = async (key: string, fn: () => Promise<void>) => {
    setChecking(key);
    setNotice(null);
    try {
      await fn();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setChecking(null);
    }
  };

  const testGmail = () =>
    runFetch('gmail', async () => {
      const res = await authFetch('/api/integrations/gmail/messages');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gmail not connected.');
      setGmailMessages(data.messages ?? []);
      setNotice(`Loaded ${(data.messages ?? []).length} live Gmail message(s).`);
    });

  const testCalendar = () =>
    runFetch('calendar', async () => {
      const res = await authFetch('/api/integrations/calendar/events');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Calendar not connected.');
      setCalendarEvents(data.events ?? []);
      setNotice(`Loaded ${(data.events ?? []).length} upcoming Calendar event(s).`);
    });

  const testDrive = () =>
    runFetch('drive', async () => {
      const res = await authFetch('/api/integrations/drive/files');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Drive not connected.');
      setDriveFiles(data.files ?? []);
      setNotice(`Loaded ${(data.files ?? []).length} recent Drive file(s).`);
    });

  const testDocs = () =>
    runFetch('docs', async () => {
      const res = await authFetch('/api/integrations/docs');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Google Docs not connected.');
      setDocsFiles(data.files ?? []);
      setNotice(`Loaded ${(data.files ?? []).length} recent Google Doc(s).`);
    });

  const testSheets = () =>
    runFetch('sheets', async () => {
      const res = await authFetch('/api/integrations/sheets');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Google Sheets not connected.');
      setSheetsFiles(data.files ?? []);
      setNotice(`Loaded ${(data.files ?? []).length} recent Google Sheet(s).`);
    });

  const testMeetConferences = () =>
    runFetch('meet', async () => {
      const res = await authFetch('/api/integrations/meet/conferences');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Meet not connected.');
      setMeetConferences(data.conferences ?? []);
      setNotice(`Loaded ${(data.conferences ?? []).length} Meet conference record(s).`);
    });

  const executeCreateMeetSpace = async () => {
    setPendingConfirm(null);
    await runFetch('meet_create', async () => {
      const res = await authFetch('/api/integrations/meet/spaces', {
        method: 'POST',
        body: JSON.stringify({ confirmed: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create Meet space.');
      setCreatedSpace(data.space as MeetSpace);
      setNotice('Created a live Google Meet space.');
    });
  };

  const fetchGoogleTasks = () =>
    runFetch('tasks', async () => {
      const res = await authFetch('/api/integrations/tasks');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Tasks not connected.');
      setGoogleTasks(data.tasks ?? []);
      setNotice(`Loaded ${(data.tasks ?? []).length} open Google Task(s).`);
    });

  const executeCreateTask = async (payload: { title: string; notes: string; due: string }) => {
    setPendingConfirm(null);
    await runFetch('tasks_create', async () => {
      const dueIso = payload.due ? new Date(`${payload.due}T12:00:00Z`).toISOString() : undefined;
      const res = await authFetch('/api/integrations/tasks', {
        method: 'POST',
        body: JSON.stringify({
          title: payload.title,
          notes: payload.notes || undefined,
          due: dueIso,
          confirmed: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create Google Task.');
      setGoogleTasks((prev) => [data.task as GoogleTaskItem, ...prev]);
      setTaskTitle('');
      setTaskNotes('');
      setTaskDue('');
      setShowTaskForm(false);
      setNotice(`Created Google Task "${payload.title}".`);
    });
  };

  const searchWiki = (e: React.FormEvent) => {
    e.preventDefault();
    const q = wikiQuery.trim();
    if (!q) return;
    void runFetch('wikipedia', async () => {
      const res = await authFetch(`/api/integrations/wikipedia/search?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Wikipedia lookup failed.');
      setWikiResults(data.results ?? []);
      setNotice(`Found ${(data.results ?? []).length} Wikipedia result(s) for "${q}".`);
    });
  };

  const searchArxivHandler = (e: React.FormEvent) => {
    e.preventDefault();
    const q = arxivQuery.trim();
    if (!q) return;
    void runFetch('arxiv', async () => {
      const res = await authFetch(`/api/integrations/arxiv/search?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'arXiv lookup failed.');
      setArxivResults(data.results ?? []);
      setNotice(`Found ${(data.results ?? []).length} arXiv paper(s) for "${q}".`);
    });
  };

  const searchWikidataHandler = (e: React.FormEvent) => {
    e.preventDefault();
    const q = wikidataQuery.trim();
    if (!q) return;
    void runFetch('wikidata', async () => {
      const res = await authFetch(`/api/integrations/wikidata/search?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Wikidata lookup failed.');
      setWikidataResults(data.results ?? []);
      setNotice(`Found ${(data.results ?? []).length} Wikidata entity(ies) for "${q}".`);
    });
  };

  const searchOpenAlexHandler = (e: React.FormEvent) => {
    e.preventDefault();
    const q = openAlexQuery.trim();
    if (!q) return;
    void runFetch('openalex', async () => {
      const res = await authFetch(`/api/integrations/openalex/search?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'OpenAlex lookup failed.');
      setOpenAlexResults(data.results ?? []);
      setNotice(`Found ${(data.results ?? []).length} OpenAlex work(s) for "${q}".`);
    });
  };

  const searchHuggingFaceHandler = (e: React.FormEvent) => {
    e.preventDefault();
    const q = hfQuery.trim();
    if (!q) return;
    void runFetch('huggingface', async () => {
      const res = await authFetch(`/api/integrations/huggingface/search?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Hugging Face lookup failed.');
      setHfResults(data.results ?? []);
      setNotice(`Found ${(data.results ?? []).length} Hugging Face model(s) for "${q}".`);
    });
  };

  const lookupWeather = (e: React.FormEvent) => {
    e.preventDefault();
    const c = weatherCity.trim();
    if (!c) return;
    void runFetch('weather', async () => {
      const res = await authFetch(`/api/integrations/weather?city=${encodeURIComponent(c)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Weather lookup failed.');
      setWeatherData(data.forecast as WeatherData);
      setNotice(`Loaded live forecast for ${data.forecast.city}.`);
    });
  };

  const fetchGitHubRepos = () =>
    runFetch('github', async () => {
      const res = await authFetch('/api/integrations/github/repos');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'GitHub request failed.');
      setGithubRepos(data.repos ?? []);
      setNotice(`Loaded ${(data.repos ?? []).length} GitHub repo(s).`);
    });

  const handleCopyMeetLink = async (uri: string) => {
    try {
      await navigator.clipboard.writeText(uri);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      setNotice('Could not copy automatically. Use the Open Meet link directly.');
    }
  };

  const isConnectedItem = (item: IntegrationDTO) => {
    if (item.authKind === 'enterprise_only') return false;
    if (item.authKind === 'google_workspace') return hasToken;
    return item.status === 'connected' || Boolean(item.configuredInEnv);
  };

  const q = search.trim().toLowerCase();
  const visible = integrations.filter((item) => {
    const matchFilter =
      filter === 'all' ||
      (filter === 'live' && isConnectedItem(item)) ||
      (filter === 'free' && (item.authKind === 'free_api' || item.authKind === 'builtin')) ||
      (filter === 'google' && item.authKind === 'google_workspace') ||
      (filter === 'env' && item.authKind === 'env_key');
    const matchQ =
      !q ||
      item.displayName.toLowerCase().includes(q) ||
      (item.mainAgent || '').toLowerCase().includes(q) ||
      (item.envVar || '').toLowerCase().includes(q);
    return matchFilter && matchQ;
  });

  const connectedCount = integrations.filter(isConnectedItem).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#EBF2EE]">
            App Integrations
          </h1>
          <p className="mt-1 text-sm text-[#95A69C]">
            {connectedCount} of {integrations.length} apps connected · mapped to their main agent. Keys stay strictly server-side.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {hasToken && (
            <button
              type="button"
              onClick={handleDisconnectWorkspace}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#2C3A32] bg-[#171F1B] px-3.5 py-2 text-xs font-medium text-[#CBDAD1] hover:border-rose-500/40 hover:text-rose-200"
            >
              <Unlink className="w-3.5 h-3.5" />
              Disconnect Google
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleConnectWorkspace()}
            disabled={connecting}
            className="inline-flex items-center gap-2 rounded-full bg-[#D7F2DE] px-4 py-2 text-xs font-semibold text-[#0C1A12] hover:bg-[#C3E9CE] disabled:opacity-60 whitespace-nowrap"
          >
            <Link2 className="w-3.5 h-3.5" />
            {connecting
              ? 'Connecting...'
              : hasToken
              ? 'Reconnect Google Workspace'
              : 'Connect Google Workspace'}
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: `All (${integrations.length})` },
              { id: 'live', label: `Connected (${connectedCount})` },
              { id: 'free', label: 'Built-in & Free' },
              { id: 'google', label: 'Google Workspace' },
              { id: 'env', label: 'Server Key' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilter(t.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                filter === t.id
                  ? 'bg-[#2C3A32] text-[#EBF2EE]'
                  : 'text-[#96A79D] hover:bg-[#1A241E] hover:text-[#EBF2EE]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#7F9187] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search app or agent..."
            className="w-56 rounded-full border border-[#28352E] bg-[#171F1B] pl-8 pr-3 py-1.5 text-xs text-[#EBF2EE] placeholder:text-[#788A80] focus:border-[#4ADE80]/50 focus:outline-none"
          />
        </div>
      </div>

      {connectError && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {connectError}
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-[#2D3B33] bg-[#18201C] px-4 py-2.5 text-xs text-[#C7F5D8]">
          {notice}
        </div>
      )}

      {/* Integration Cards Grid */}
      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-40 rounded-2xl bg-[#18201C] animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visible.map((item) => {
            const connected = isConnectedItem(item);
            const isKeep = item.authKind === 'enterprise_only';
            const statusText = isKeep
              ? 'Enterprise only'
              : connected
              ? item.authKind === 'free_api'
                ? 'Live · Free'
                : 'Connected'
              : item.authKind === 'google_workspace'
              ? 'Connect Google'
              : 'Not configured';

            const statusColor = isKeep
              ? 'text-[#7F9187]'
              : connected
              ? 'text-[#5BE49B]'
              : 'text-amber-300';

            return (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-2xl border border-[#25312B] bg-[#18201C] p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="font-display text-base font-semibold text-[#EBF2EE]">
                        {item.displayName}
                      </h2>
                      <div className="mt-0.5 text-xs text-[#8FA097]">
                        {item.mainAgent || 'General Agent'}
                      </div>
                    </div>
                    <span className={`text-[11px] font-medium whitespace-nowrap ${statusColor}`}>
                      {statusText}
                    </span>
                  </div>

                  <p className="mt-3 text-xs leading-relaxed text-[#95A69C]">
                    {DESCRIPTIONS[item.provider] || ''}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-[#222D27]">
                  {item.provider === 'gmail' && (
                    <button
                      type="button"
                      onClick={() => void testGmail()}
                      disabled={checking === 'gmail' || !hasToken}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#2C3A32] px-3 py-1.5 text-xs text-[#DCE9E1] hover:border-[#4ADE80]/40 disabled:opacity-45"
                    >
                      <RefreshCw className={`w-3 h-3 ${checking === 'gmail' ? 'animate-spin' : ''}`} />
                      Fetch messages
                    </button>
                  )}
                  {item.provider === 'google_calendar' && (
                    <button
                      type="button"
                      onClick={() => void testCalendar()}
                      disabled={checking === 'calendar' || !hasToken}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#2C3A32] px-3 py-1.5 text-xs text-[#DCE9E1] hover:border-[#4ADE80]/40 disabled:opacity-45"
                    >
                      <RefreshCw className={`w-3 h-3 ${checking === 'calendar' ? 'animate-spin' : ''}`} />
                      Fetch events
                    </button>
                  )}
                  {item.provider === 'google_drive' && (
                    <button
                      type="button"
                      onClick={() => void testDrive()}
                      disabled={checking === 'drive' || !hasToken}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#2C3A32] px-3 py-1.5 text-xs text-[#DCE9E1] hover:border-[#4ADE80]/40 disabled:opacity-45"
                    >
                      <RefreshCw className={`w-3 h-3 ${checking === 'drive' ? 'animate-spin' : ''}`} />
                      Fetch files
                    </button>
                  )}
                  {item.provider === 'google_docs' && (
                    <button
                      type="button"
                      onClick={() => void testDocs()}
                      disabled={checking === 'docs' || !hasToken}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#2C3A32] px-3 py-1.5 text-xs text-[#DCE9E1] hover:border-[#4ADE80]/40 disabled:opacity-45"
                    >
                      <RefreshCw className={`w-3 h-3 ${checking === 'docs' ? 'animate-spin' : ''}`} />
                      Fetch Docs
                    </button>
                  )}
                  {item.provider === 'google_sheets' && (
                    <button
                      type="button"
                      onClick={() => void testSheets()}
                      disabled={checking === 'sheets' || !hasToken}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#2C3A32] px-3 py-1.5 text-xs text-[#DCE9E1] hover:border-[#4ADE80]/40 disabled:opacity-45"
                    >
                      <RefreshCw className={`w-3 h-3 ${checking === 'sheets' ? 'animate-spin' : ''}`} />
                      Fetch Sheets
                    </button>
                  )}
                  {item.provider === 'google_meet' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void testMeetConferences()}
                        disabled={checking === 'meet' || !hasToken}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#2C3A32] px-3 py-1.5 text-xs text-[#DCE9E1] hover:border-[#4ADE80]/40 disabled:opacity-45"
                      >
                        <RefreshCw className={`w-3 h-3 ${checking === 'meet' ? 'animate-spin' : ''}`} />
                        Conferences
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingConfirm({ type: 'create_meet' })}
                        disabled={checking === 'meet_create' || !hasToken}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#21382B] px-3 py-1.5 text-xs text-[#7EEBA9] hover:bg-[#2B4837] disabled:opacity-45"
                      >
                        <Video className="w-3 h-3" />
                        New Meet
                      </button>
                    </div>
                  )}
                  {item.provider === 'google_tasks' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void fetchGoogleTasks()}
                        disabled={checking === 'tasks' || !hasToken}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#2C3A32] px-3 py-1.5 text-xs text-[#DCE9E1] hover:border-[#4ADE80]/40 disabled:opacity-45"
                      >
                        <RefreshCw className={`w-3 h-3 ${checking === 'tasks' ? 'animate-spin' : ''}`} />
                        Fetch Tasks
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowTaskForm((v) => !v)}
                        disabled={!hasToken}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#21382B] px-3 py-1.5 text-xs text-[#7EEBA9] hover:bg-[#2B4837] disabled:opacity-45"
                      >
                        <Plus className="w-3 h-3" />
                        Add
                      </button>
                    </div>
                  )}
                  {item.provider === 'wikipedia' && (
                    <form onSubmit={searchWiki} className="flex items-center gap-2">
                      <input
                        value={wikiQuery}
                        onChange={(e) => setWikiQuery(e.target.value)}
                        placeholder="Search topic..."
                        className="min-w-0 flex-1 rounded-full border border-[#2C3A32] bg-[#101613] px-3 py-1.5 text-xs text-[#EBF2EE] placeholder:text-[#788A80]"
                      />
                      <button
                        type="submit"
                        disabled={checking === 'wikipedia' || !wikiQuery.trim()}
                        className="inline-flex items-center gap-1 rounded-full bg-[#D7F2DE] px-3 py-1.5 text-xs font-semibold text-[#0C1A12] disabled:opacity-45"
                      >
                        <BookOpen className="w-3 h-3" />
                        Go
                      </button>
                    </form>
                  )}
                  {item.provider === 'arxiv' && (
                    <form onSubmit={searchArxivHandler} className="flex items-center gap-2">
                      <input
                        value={arxivQuery}
                        onChange={(e) => setArxivQuery(e.target.value)}
                        placeholder="Search papers..."
                        className="min-w-0 flex-1 rounded-full border border-[#2C3A32] bg-[#101613] px-3 py-1.5 text-xs text-[#EBF2EE] placeholder:text-[#788A80]"
                      />
                      <button
                        type="submit"
                        disabled={checking === 'arxiv' || !arxivQuery.trim()}
                        className="inline-flex items-center gap-1 rounded-full bg-[#D7F2DE] px-3 py-1.5 text-xs font-semibold text-[#0C1A12] disabled:opacity-45"
                      >
                        <FileText className="w-3 h-3" />
                        Go
                      </button>
                    </form>
                  )}
                  {item.provider === 'wikidata' && (
                    <form onSubmit={searchWikidataHandler} className="flex items-center gap-2">
                      <input
                        value={wikidataQuery}
                        onChange={(e) => setWikidataQuery(e.target.value)}
                        placeholder="Search entity..."
                        className="min-w-0 flex-1 rounded-full border border-[#2C3A32] bg-[#101613] px-3 py-1.5 text-xs text-[#EBF2EE] placeholder:text-[#788A80]"
                      />
                      <button
                        type="submit"
                        disabled={checking === 'wikidata' || !wikidataQuery.trim()}
                        className="inline-flex items-center gap-1 rounded-full bg-[#D7F2DE] px-3 py-1.5 text-xs font-semibold text-[#0C1A12] disabled:opacity-45"
                      >
                        <Database className="w-3 h-3" />
                        Go
                      </button>
                    </form>
                  )}
                  {item.provider === 'openalex' && (
                    <form onSubmit={searchOpenAlexHandler} className="flex items-center gap-2">
                      <input
                        value={openAlexQuery}
                        onChange={(e) => setOpenAlexQuery(e.target.value)}
                        placeholder="Scholarly topic..."
                        className="min-w-0 flex-1 rounded-full border border-[#2C3A32] bg-[#101613] px-3 py-1.5 text-xs text-[#EBF2EE] placeholder:text-[#788A80]"
                      />
                      <button
                        type="submit"
                        disabled={checking === 'openalex' || !openAlexQuery.trim()}
                        className="inline-flex items-center gap-1 rounded-full bg-[#D7F2DE] px-3 py-1.5 text-xs font-semibold text-[#0C1A12] disabled:opacity-45"
                      >
                        <GraduationCap className="w-3 h-3" />
                        Go
                      </button>
                    </form>
                  )}
                  {item.provider === 'huggingface' && (
                    <form onSubmit={searchHuggingFaceHandler} className="flex items-center gap-2">
                      <input
                        value={hfQuery}
                        onChange={(e) => setHfQuery(e.target.value)}
                        placeholder="Search models..."
                        className="min-w-0 flex-1 rounded-full border border-[#2C3A32] bg-[#101613] px-3 py-1.5 text-xs text-[#EBF2EE] placeholder:text-[#788A80]"
                      />
                      <button
                        type="submit"
                        disabled={checking === 'huggingface' || !hfQuery.trim()}
                        className="inline-flex items-center gap-1 rounded-full bg-[#D7F2DE] px-3 py-1.5 text-xs font-semibold text-[#0C1A12] disabled:opacity-45"
                      >
                        <Boxes className="w-3 h-3" />
                        Go
                      </button>
                    </form>
                  )}
                  {item.provider === 'open_meteo' && (
                    <form onSubmit={lookupWeather} className="flex items-center gap-2">
                      <input
                        value={weatherCity}
                        onChange={(e) => setWeatherCity(e.target.value)}
                        placeholder="City name..."
                        className="min-w-0 flex-1 rounded-full border border-[#2C3A32] bg-[#101613] px-3 py-1.5 text-xs text-[#EBF2EE] placeholder:text-[#788A80]"
                      />
                      <button
                        type="submit"
                        disabled={checking === 'weather' || !weatherCity.trim()}
                        className="inline-flex items-center gap-1 rounded-full bg-[#D7F2DE] px-3 py-1.5 text-xs font-semibold text-[#0C1A12] disabled:opacity-45"
                      >
                        <CloudSun className="w-3 h-3" />
                        Check
                      </button>
                    </form>
                  )}
                  {item.provider === 'github' && connected && (
                    <button
                      type="button"
                      onClick={() => void fetchGitHubRepos()}
                      disabled={checking === 'github'}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#2C3A32] px-3 py-1.5 text-xs text-[#DCE9E1] hover:border-[#4ADE80]/40 disabled:opacity-45"
                    >
                      <RefreshCw className={`w-3 h-3 ${checking === 'github' ? 'animate-spin' : ''}`} />
                      Fetch repos
                    </button>
                  )}
                  {item.provider === 'gemini' && (
                    <p className="text-[11px] text-[#7F9187] font-mono">
                      {connected ? 'Active via GEMINI_API_KEY' : 'Set GEMINI_API_KEY in server secrets'}
                    </p>
                  )}
                  {item.authKind === 'env_key' && !(item.provider === 'github' && connected) && (
                    <p className="text-[11px] text-[#7F9187] font-mono">
                      {connected
                        ? `Configured (${item.envVar})`
                        : `Set ${item.envVar} in server secrets`}
                    </p>
                  )}
                  {isKeep && (
                    <p className="inline-flex items-center gap-1.5 text-[11px] text-[#7F9187]">
                      <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                      Enterprise Admin only — use Space instead.
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Inline Add Google Task Form */}
      {showTaskForm && hasToken && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!taskTitle.trim()) return;
            setPendingConfirm({
              type: 'create_task',
              title: taskTitle.trim(),
              notes: taskNotes.trim(),
              due: taskDue.trim(),
            });
          }}
          className="rounded-2xl border border-[#2C3B33] bg-[#18201C] p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-[#EBF2EE]">New Google Task</h3>
            <button
              type="button"
              onClick={() => setShowTaskForm(false)}
              className="text-[#7F9187] hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <input
              required
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="Task title"
              className="rounded-xl border border-[#2C3A32] bg-[#0F1512] px-3 py-2 text-sm text-[#EBF2EE]"
            />
            <input
              type="date"
              value={taskDue}
              onChange={(e) => setTaskDue(e.target.value)}
              className="rounded-xl border border-[#2C3A32] bg-[#0F1512] px-3 py-2 text-sm text-[#EBF2EE]"
            />
          </div>
          <textarea
            rows={2}
            value={taskNotes}
            onChange={(e) => setTaskNotes(e.target.value)}
            placeholder="Optional notes"
            className="w-full rounded-xl border border-[#2C3A32] bg-[#0F1512] px-3 py-2 text-sm text-[#EBF2EE]"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowTaskForm(false)}
              className="rounded-full border border-[#2C3A32] px-3.5 py-1.5 text-xs text-[#CBDAD1]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-full bg-[#D7F2DE] px-4 py-1.5 text-xs font-semibold text-[#0C1A12]"
            >
              Review & Create
            </button>
          </div>
        </form>
      )}

      {/* Live Output Panels */}
      {weatherData && (
        <div className="rounded-2xl border border-[#25312B] bg-[#18201C] p-5 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <div className="text-xs text-[#8FA097]">Open-Meteo · Live Forecast</div>
              <h3 className="font-display text-lg font-semibold text-[#EBF2EE]">
                {weatherData.city}{weatherData.country ? `, ${weatherData.country}` : ''}
              </h3>
            </div>
            <div className="font-mono text-2xl font-semibold text-[#5BE49B] tabular-nums">
              {weatherData.temperatureC}°C
              <span className="ml-2 text-xs font-normal text-[#8FA097]">
                Wind {weatherData.windSpeedKmh} km/h
              </span>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {weatherData.daily.map((d) => (
              <div key={d.date} className="rounded-xl bg-[#121815] border border-[#222D27] p-3 text-xs">
                <div className="font-mono text-[#8FA097]">{d.date}</div>
                <div className="mt-1 font-mono tabular-nums text-[#EBF2EE]">
                  {d.maxC}° / {d.minC}°
                </div>
                <div className="mt-0.5 text-[#7F9187]">{d.precipitationMm} mm</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {wikiResults.length > 0 && (
        <div className="rounded-2xl border border-[#25312B] bg-[#18201C] divide-y divide-[#222D27]">
          <div className="px-5 py-2.5 text-xs font-medium text-[#8FA097]">Wikipedia</div>
          {wikiResults.map((w) => (
            <div key={w.pageid} className="px-5 py-3.5 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-[#EBF2EE]">{w.title}</div>
                <p className="text-xs text-[#95A69C] mt-1">{w.snippet}...</p>
              </div>
              <a
                href={w.url}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-[#5BE49B] inline-flex items-center gap-1 shrink-0"
              >
                Read <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          ))}
        </div>
      )}

      {arxivResults.length > 0 && (
        <div className="rounded-2xl border border-[#25312B] bg-[#18201C] divide-y divide-[#222D27]">
          <div className="px-5 py-2.5 text-xs font-medium text-[#8FA097]">arXiv Papers</div>
          {arxivResults.map((p) => (
            <div key={p.id} className="px-5 py-3.5 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-[#EBF2EE]">{p.title}</div>
                <div className="text-xs font-mono text-[#7F9187] mt-0.5">
                  {p.published}{p.authors.length ? ` · ${p.authors.join(', ')}` : ''}
                </div>
                <p className="text-xs text-[#95A69C] mt-1">{p.summary}...</p>
              </div>
              <a
                href={p.url}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-[#5BE49B] inline-flex items-center gap-1 shrink-0"
              >
                Paper <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          ))}
        </div>
      )}

      {openAlexResults.length > 0 && (
        <div className="rounded-2xl border border-[#25312B] bg-[#18201C] divide-y divide-[#222D27]">
          <div className="px-5 py-2.5 text-xs font-medium text-[#8FA097]">OpenAlex Scholarly Works</div>
          {openAlexResults.map((w) => (
            <div key={w.id} className="px-5 py-3.5 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-[#EBF2EE]">{w.title}</div>
                <div className="text-xs font-mono text-[#7F9187] mt-0.5">
                  {w.publicationYear ?? 'n/a'} · Cited by {w.citedByCount.toLocaleString()}
                  {w.authors.length ? ` · ${w.authors.join(', ')}` : ''}
                </div>
              </div>
              <a
                href={w.url}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-[#5BE49B] inline-flex items-center gap-1 shrink-0"
              >
                Open <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          ))}
        </div>
      )}

      {wikidataResults.length > 0 && (
        <div className="rounded-2xl border border-[#25312B] bg-[#18201C] divide-y divide-[#222D27]">
          <div className="px-5 py-2.5 text-xs font-medium text-[#8FA097]">Wikidata Entities</div>
          {wikidataResults.map((e) => (
            <div key={e.id} className="px-5 py-3.5 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-[#EBF2EE]">
                  {e.label}{' '}
                  <span className="font-mono text-xs text-[#7F9187]">{e.id}</span>
                </div>
                <p className="text-xs text-[#95A69C] mt-0.5">{e.description}</p>
              </div>
              <a
                href={e.url}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-[#5BE49B] inline-flex items-center gap-1 shrink-0"
              >
                View <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          ))}
        </div>
      )}

      {hfResults.length > 0 && (
        <div className="rounded-2xl border border-[#25312B] bg-[#18201C] divide-y divide-[#222D27]">
          <div className="px-5 py-2.5 text-xs font-medium text-[#8FA097]">Hugging Face Models</div>
          {hfResults.map((m) => (
            <div key={m.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-[#EBF2EE] truncate">{m.id}</div>
                <div className="text-xs font-mono text-[#7F9187] mt-0.5">
                  {m.pipelineTag || 'general'} · {m.downloads.toLocaleString()} downloads · {m.likes} likes
                </div>
              </div>
              <a
                href={m.url}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-[#5BE49B] inline-flex items-center gap-1 shrink-0"
              >
                Model <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          ))}
        </div>
      )}

      {githubRepos.length > 0 && (
        <div className="rounded-2xl border border-[#25312B] bg-[#18201C] divide-y divide-[#222D27]">
          {githubRepos.map((repo) => (
            <div key={repo.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-[#EBF2EE] truncate">{repo.fullName}</div>
                <div className="text-xs text-[#8FA097] mt-0.5">
                  {repo.language || 'Code'} · {repo.isPrivate ? 'Private' : 'Public'}
                </div>
              </div>
              <a
                href={repo.htmlUrl}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-[#5BE49B] inline-flex items-center gap-1 shrink-0"
              >
                Open <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          ))}
        </div>
      )}

      {gmailMessages.length > 0 && (
        <div className="rounded-2xl border border-[#25312B] bg-[#18201C] divide-y divide-[#222D27]">
          {gmailMessages.map((m) => (
            <div key={m.id} className="px-5 py-3.5">
              <div className="text-sm font-medium text-[#EBF2EE]">{m.subject}</div>
              <div className="text-xs text-[#7F9187] mt-0.5">{m.from} · {m.date}</div>
              <p className="text-xs text-[#95A69C] mt-1">{m.snippet}</p>
            </div>
          ))}
        </div>
      )}

      {calendarEvents.length > 0 && (
        <div className="rounded-2xl border border-[#25312B] bg-[#18201C] divide-y divide-[#222D27]">
          {calendarEvents.map((ev) => (
            <div key={ev.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-medium text-[#EBF2EE]">{ev.summary}</div>
                <div className="text-xs font-mono text-[#7F9187] mt-0.5">{ev.start}</div>
              </div>
              {ev.htmlLink && (
                <a
                  href={ev.htmlLink}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-[#5BE49B] inline-flex items-center gap-1"
                >
                  Open <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          ))}
        </div>
      )}

      {[
        { label: 'Google Drive', list: driveFiles },
        { label: 'Google Docs', list: docsFiles },
        { label: 'Google Sheets', list: sheetsFiles },
      ].map(
        ({ label, list }) =>
          list.length > 0 && (
            <div key={label} className="rounded-2xl border border-[#25312B] bg-[#18201C] divide-y divide-[#222D27]">
              <div className="px-5 py-2.5 text-xs font-medium text-[#8FA097]">{label}</div>
              {list.map((file) => (
                <div key={file.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[#EBF2EE] truncate">{file.name}</div>
                    {file.modifiedTime && (
                      <div className="text-xs font-mono text-[#7F9187] mt-0.5">
                        {new Date(file.modifiedTime).toLocaleString()}
                      </div>
                    )}
                  </div>
                  {file.webViewLink && (
                    <a
                      href={file.webViewLink}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs text-[#5BE49B] inline-flex items-center gap-1 shrink-0"
                    >
                      Open <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          )
      )}

      {createdSpace && (
        <div className="rounded-2xl border border-[#4ADE80]/30 bg-[#18201C] px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs text-[#5BE49B] font-medium">New Google Meet space ready</div>
            <div className="text-sm font-mono text-[#EBF2EE] mt-1">
              {createdSpace.meetingCode || createdSpace.name}
            </div>
          </div>
          {createdSpace.meetingUri && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyMeetLink(createdSpace.meetingUri)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#2C3A32] px-3 py-1.5 text-xs text-[#DCE9E1]"
              >
                {copiedCode ? <Check className="w-3.5 h-3.5 text-[#5BE49B]" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedCode ? 'Copied' : 'Copy link'}
              </button>
              <a
                href={createdSpace.meetingUri}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full bg-[#D7F2DE] px-3.5 py-1.5 text-xs font-semibold text-[#0C1A12]"
              >
                Open Meet <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          )}
        </div>
      )}

      {meetConferences.length > 0 && (
        <div className="rounded-2xl border border-[#25312B] bg-[#18201C] divide-y divide-[#222D27]">
          {meetConferences.map((conf) => (
            <div key={conf.name} className="px-5 py-3.5">
              <div className="text-sm font-medium text-[#EBF2EE] font-mono">
                {conf.name.split('/').pop() || conf.name}
              </div>
              <div className="text-xs text-[#7F9187] mt-0.5">
                {conf.startTime ? `Started ${new Date(conf.startTime).toLocaleString()}` : 'Start time unavailable'}
              </div>
            </div>
          ))}
        </div>
      )}

      {googleTasks.length > 0 && (
        <div className="rounded-2xl border border-[#25312B] bg-[#18201C] divide-y divide-[#222D27]">
          {googleTasks.map((t) => (
            <div key={t.id} className="px-5 py-3.5">
              <div className="flex items-center justify-between gap-4">
                <div className="text-sm font-medium text-[#EBF2EE]">{t.title}</div>
                {t.due && (
                  <div className="text-xs font-mono text-[#7F9187] shrink-0">
                    Due {new Date(t.due).toLocaleDateString()}
                  </div>
                )}
              </div>
              {t.notes && <p className="text-xs text-[#95A69C] mt-1">{t.notes}</p>}
            </div>
          ))}
        </div>
      )}

      {/* Confirmation Dialog for Mutating Workspace Actions */}
      {pendingConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#2D3B33] bg-[#141B17] p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-semibold text-[#EBF2EE]">
                  {pendingConfirm.type === 'create_meet'
                    ? 'Confirm Google Meet creation'
                    : 'Confirm new Google Task'}
                </h3>
                <p className="mt-1 text-xs text-[#8FA097]">
                  Explicit approval is required before modifying your Google account.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="text-[#8FA097] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {pendingConfirm.type === 'create_meet' ? (
              <p className="text-sm text-[#CBDAD1]">
                Create a new live Google Meet space?
              </p>
            ) : (
              <div className="rounded-xl border border-[#25312B] bg-[#0F1512] p-3.5 text-sm space-y-1">
                <div className="font-medium text-[#EBF2EE]">{pendingConfirm.title}</div>
                {pendingConfirm.due && (
                  <div className="text-xs font-mono text-[#8FA097]">Due: {pendingConfirm.due}</div>
                )}
                {pendingConfirm.notes && (
                  <div className="text-xs text-[#95A69C]">{pendingConfirm.notes}</div>
                )}
              </div>
            )}
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="rounded-full border border-[#2C3A32] px-4 py-2 text-xs font-medium text-[#CBDAD1]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (pendingConfirm.type === 'create_meet') {
                    void executeCreateMeetSpace();
                  } else {
                    void executeCreateTask({
                      title: pendingConfirm.title,
                      notes: pendingConfirm.notes,
                      due: pendingConfirm.due,
                    });
                  }
                }}
                className="rounded-full bg-[#D7F2DE] px-4 py-2 text-xs font-semibold text-[#0C1A12]"
              >
                Approve & Execute
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
