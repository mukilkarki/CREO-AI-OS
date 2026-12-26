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
  Flame,
  GitBranch,
  Newspaper,
  HelpCircle,
  Package,
  Library,
  Coins,
  SpellCheck,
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

interface HnStoryResult {
  id: string;
  title: string;
  author: string;
  points: number;
  numComments: number;
  createdAt: string;
  url: string;
}

interface PublicGitHubRepoResult {
  id: number;
  fullName: string;
  description: string | null;
  htmlUrl: string;
  language: string | null;
  stars: number;
  forks: number;
  updatedAt: string;
}

interface DevToArticleResult {
  id: number;
  title: string;
  description: string;
  author: string;
  reactions: number;
  readingTimeMin: number;
  publishedAt: string;
  tags: string[];
  url: string;
}

interface StackOverflowResultItem {
  questionId: number;
  title: string;
  score: number;
  answerCount: number;
  isAnswered: boolean;
  tags: string[];
  url: string;
}

interface NpmPackageItem {
  name: string;
  version: string;
  description: string;
  date: string;
  weeklyScore: number;
  url: string;
}

interface OpenLibraryBookItem {
  key: string;
  title: string;
  authors: string[];
  firstPublishYear: number | null;
  editionCount: number;
  url: string;
}

interface FxRateData {
  amount: number;
  base: string;
  date: string;
  rates: Array<{ currency: string; value: number }>;
}

interface DictionaryEntryData {
  word: string;
  phonetic: string | null;
  meanings: Array<{
    partOfSpeech: string;
    definition: string;
    example: string | null;
    synonyms: string[];
  }>;
  sourceUrl: string | null;
}

interface GoogleDocDetail {
  documentId: string;
  title: string;
  text: string;
  url: string;
}

interface GoogleSheetDetail {
  spreadsheetId: string;
  title: string;
  sheetNames: string[];
  activeSheet: string;
  values: string[][];
  url: string;
}

interface GooglePresentationDetail {
  presentationId: string;
  title: string;
  slideCount: number;
  slides: Array<{ objectId: string; text: string }>;
  url: string;
}

interface GoogleFormDetail {
  formId: string;
  title: string;
  description: string;
  responderUri: string;
  editUrl: string;
  questions: Array<{ id: string; title: string }>;
}

interface GoogleFormResponseSummary {
  responseId: string;
  lastSubmittedTime?: string;
  answers: Array<{ questionId: string; text: string }>;
}

type PendingConfirm =
  | { type: 'create_meet' }
  | { type: 'create_task'; title: string; notes: string; due: string }
  | { type: 'create_doc'; title: string; bodyText: string }
  | { type: 'create_sheet'; title: string }
  | { type: 'create_slide'; title: string }
  | { type: 'create_form'; title: string };

type FilterTab = 'all' | 'live' | 'free' | 'google' | 'env';

const DESCRIPTIONS: Record<string, string> = {
  gemini: 'Core intelligence powered server-side via Gemini API free tier (GEMINI_API_KEY).',
  openrouter: 'Optional multi-model router for free-tier open-weight models via OPENROUTER_API_KEY.',
  gmail: 'Read recent messages for context and send replies only after explicit chat approval.',
  google_calendar: 'Check upcoming events and schedule new ones behind the chat approval popup.',
  google_drive: 'Browse recently modified Drive files for live document context.',
  google_docs: 'Browse, read, and create Google Docs using your connected Google Workspace account.',
  google_sheets: 'Browse, preview tab data, and create Google Sheets spreadsheets via Google Workspace.',
  google_slides: 'Browse, inspect slide text, and create Google Slides decks via Google Workspace.',
  google_forms: 'Browse forms, view questions & responses, and create Google Forms via Google Workspace.',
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
  hacker_news: 'Live free Hacker News AI & tech stories via Algolia with zero API key required.',
  github_public: 'Live free public GitHub repository search sorted by stars — no token needed.',
  devto: 'Live free Dev.to developer tutorials and guides by tag with zero API key required.',
  stackexchange: 'Live free Stack Overflow Q&A search for bugs and solutions with zero API key required.',
  npm_registry: 'Live free npm package search, versions, and quality scores with zero API key required.',
  open_library: 'Live free Open Library search across textbooks, classics, and study references.',
  frankfurter: 'Live free European Central Bank FX currency conversion for global quotes and pricing.',
  dictionary: 'Live free English dictionary definitions, phonetics, examples, and synonyms.',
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
  'hacker_news',
  'github_public',
  'stackexchange',
  'devto',
  'npm_registry',
  'frankfurter',
  'open_library',
  'dictionary',
  'huggingface',
  'arxiv',
  'openalex',
  'wikidata',
  'wikipedia',
  'open_meteo',
  'openrouter',
  'gmail',
  'google_calendar',
  'google_drive',
  'google_docs',
  'google_sheets',
  'google_slides',
  'google_forms',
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
  const [slidesFiles, setSlidesFiles] = useState<DriveFile[]>([]);
  const [formsFiles, setFormsFiles] = useState<DriveFile[]>([]);
  const [activeDocPreview, setActiveDocPreview] = useState<GoogleDocDetail | null>(null);
  const [activeSheetPreview, setActiveSheetPreview] = useState<GoogleSheetDetail | null>(null);
  const [activeSlidePreview, setActiveSlidePreview] = useState<GooglePresentationDetail | null>(null);
  const [activeFormPreview, setActiveFormPreview] = useState<{
    form: GoogleFormDetail;
    responses: GoogleFormResponseSummary[];
  } | null>(null);
  const [createFileKind, setCreateFileKind] = useState<'doc' | 'sheet' | 'slide' | 'form' | null>(null);
  const [createFileTitle, setCreateFileTitle] = useState('');
  const [createDocBody, setCreateDocBody] = useState('');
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
  const [hnQuery, setHnQuery] = useState('');
  const [hnResults, setHnResults] = useState<HnStoryResult[]>([]);
  const [ghPubQuery, setGhPubQuery] = useState('');
  const [ghPubResults, setGhPubResults] = useState<PublicGitHubRepoResult[]>([]);
  const [devtoQuery, setDevtoQuery] = useState('');
  const [devtoResults, setDevtoResults] = useState<DevToArticleResult[]>([]);
  const [soQuery, setSoQuery] = useState('');
  const [soResults, setSoResults] = useState<StackOverflowResultItem[]>([]);
  const [npmQuery, setNpmQuery] = useState('');
  const [npmResults, setNpmResults] = useState<NpmPackageItem[]>([]);
  const [bookQuery, setBookQuery] = useState('');
  const [bookResults, setBookResults] = useState<OpenLibraryBookItem[]>([]);
  const [fxAmount, setFxAmount] = useState('100');
  const [fxBase, setFxBase] = useState('USD');
  const [fxData, setFxData] = useState<FxRateData | null>(null);
  const [dictWord, setDictWord] = useState('');
  const [dictEntry, setDictEntry] = useState<DictionaryEntryData | null>(null);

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
    setSlidesFiles([]);
    setFormsFiles([]);
    setActiveDocPreview(null);
    setActiveSheetPreview(null);
    setActiveSlidePreview(null);
    setActiveFormPreview(null);
    setCreateFileKind(null);
    setCreateFileTitle('');
    setCreateDocBody('');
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

  const testSlides = () =>
    runFetch('slides', async () => {
      const res = await authFetch('/api/integrations/slides');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Google Slides not connected.');
      setSlidesFiles(data.files ?? []);
      setNotice(`Loaded ${(data.files ?? []).length} recent Google Slides deck(s).`);
    });

  const testForms = () =>
    runFetch('forms', async () => {
      const res = await authFetch('/api/integrations/forms');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Google Forms not connected.');
      setFormsFiles(data.files ?? []);
      setNotice(`Loaded ${(data.files ?? []).length} recent Google Form(s).`);
    });

  const previewWorkspaceFile = (kind: 'doc' | 'sheet' | 'slide' | 'form', id: string) =>
    runFetch(`${kind}_read:${id}`, async () => {
      const endpoint =
        kind === 'doc'
          ? `/api/integrations/docs/${encodeURIComponent(id)}`
          : kind === 'sheet'
          ? `/api/integrations/sheets/${encodeURIComponent(id)}`
          : kind === 'slide'
          ? `/api/integrations/slides/${encodeURIComponent(id)}`
          : `/api/integrations/forms/${encodeURIComponent(id)}`;
      const res = await authFetch(endpoint);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Could not read Google ${kind}.`);
      if (kind === 'doc') setActiveDocPreview(data.doc as GoogleDocDetail);
      if (kind === 'sheet') setActiveSheetPreview(data.sheet as GoogleSheetDetail);
      if (kind === 'slide') setActiveSlidePreview(data.presentation as GooglePresentationDetail);
      if (kind === 'form') {
        setActiveFormPreview({
          form: data.form as GoogleFormDetail,
          responses: (data.responses ?? []) as GoogleFormResponseSummary[],
        });
      }
    });

  const executeCreateWorkspaceFile = async (
    payload:
      | { type: 'create_doc'; title: string; bodyText: string }
      | { type: 'create_sheet'; title: string }
      | { type: 'create_slide'; title: string }
      | { type: 'create_form'; title: string }
  ) => {
    setPendingConfirm(null);
    await runFetch(`${payload.type}`, async () => {
      const endpoint =
        payload.type === 'create_doc'
          ? '/api/integrations/docs'
          : payload.type === 'create_sheet'
          ? '/api/integrations/sheets'
          : payload.type === 'create_slide'
          ? '/api/integrations/slides'
          : '/api/integrations/forms';
      const body =
        payload.type === 'create_doc'
          ? { title: payload.title, bodyText: payload.bodyText || undefined, confirmed: true }
          : { title: payload.title, confirmed: true };
      const res = await authFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create file in Google Workspace.');
      setCreateFileKind(null);
      setCreateFileTitle('');
      setCreateDocBody('');
      if (payload.type === 'create_doc') {
        setActiveDocPreview(data.doc as GoogleDocDetail);
        setNotice(`Created Google Doc "${payload.title}".`);
        void testDocs();
      } else if (payload.type === 'create_sheet') {
        setNotice(`Created Google Sheet "${payload.title}".`);
        void testSheets();
      } else if (payload.type === 'create_slide') {
        setNotice(`Created Google Slides deck "${payload.title}".`);
        void testSlides();
      } else {
        setNotice(`Created Google Form "${payload.title}".`);
        void testForms();
      }
    });
  };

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

  const searchHnHandler = (e: React.FormEvent) => {
    e.preventDefault();
    const q = hnQuery.trim() || 'AI';
    void runFetch('hacker_news', async () => {
      const res = await authFetch(`/api/integrations/hn/search?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Hacker News lookup failed.');
      setHnResults(data.results ?? []);
      setNotice(`Found ${(data.results ?? []).length} Hacker News story(ies) for "${q}".`);
    });
  };

  const searchGhPubHandler = (e: React.FormEvent) => {
    e.preventDefault();
    const q = ghPubQuery.trim();
    if (!q) return;
    void runFetch('github_public', async () => {
      const res = await authFetch(`/api/integrations/github-public/search?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'GitHub public search failed.');
      setGhPubResults(data.results ?? []);
      setNotice(`Found ${(data.results ?? []).length} public GitHub repo(s) for "${q}".`);
    });
  };

  const searchDevtoHandler = (e: React.FormEvent) => {
    e.preventDefault();
    const q = devtoQuery.trim();
    void runFetch('devto', async () => {
      const res = await authFetch(`/api/integrations/devto/search?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Dev.to lookup failed.');
      setDevtoResults(data.results ?? []);
      setNotice(`Loaded ${(data.results ?? []).length} Dev.to article(s).`);
    });
  };

  const searchSoHandler = (e: React.FormEvent) => {
    e.preventDefault();
    const q = soQuery.trim();
    if (!q) return;
    void runFetch('stackexchange', async () => {
      const res = await authFetch(`/api/integrations/stackoverflow/search?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Stack Overflow lookup failed.');
      setSoResults(data.results ?? []);
      setNotice(`Found ${(data.results ?? []).length} Stack Overflow thread(s) for "${q}".`);
    });
  };

  const searchNpmHandler = (e: React.FormEvent) => {
    e.preventDefault();
    const q = npmQuery.trim();
    if (!q) return;
    void runFetch('npm_registry', async () => {
      const res = await authFetch(`/api/integrations/npm/search?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'npm lookup failed.');
      setNpmResults(data.results ?? []);
      setNotice(`Found ${(data.results ?? []).length} npm package(s) for "${q}".`);
    });
  };

  const searchBookHandler = (e: React.FormEvent) => {
    e.preventDefault();
    const q = bookQuery.trim();
    if (!q) return;
    void runFetch('open_library', async () => {
      const res = await authFetch(`/api/integrations/openlibrary/search?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Open Library lookup failed.');
      setBookResults(data.results ?? []);
      setNotice(`Found ${(data.results ?? []).length} Open Library book(s) for "${q}".`);
    });
  };

  const lookupFxHandler = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(fxAmount) || 1;
    void runFetch('frankfurter', async () => {
      const res = await authFetch(
        `/api/integrations/fx?base=${encodeURIComponent(fxBase)}&amount=${encodeURIComponent(String(amt))}`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Currency lookup failed.');
      setFxData(data.rates as FxRateData);
      setNotice(`Loaded live FX rates for ${amt} ${fxBase}.`);
    });
  };

  const lookupDictHandler = (e: React.FormEvent) => {
    e.preventDefault();
    const w = dictWord.trim();
    if (!w) return;
    void runFetch('dictionary', async () => {
      const res = await authFetch(`/api/integrations/dictionary?word=${encodeURIComponent(w)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Dictionary lookup failed.');
      setDictEntry(data.entry as DictionaryEntryData);
      setNotice(`Loaded definition for "${w}".`);
    });
  };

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
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void testDocs()}
                        disabled={checking === 'docs' || !hasToken}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#2C3A32] px-3 py-1.5 text-xs text-[#DCE9E1] hover:border-[#4ADE80]/40 disabled:opacity-45"
                      >
                        <RefreshCw className={`w-3 h-3 ${checking === 'docs' ? 'animate-spin' : ''}`} />
                        Fetch Docs
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCreateFileKind((cur) => (cur === 'doc' ? null : 'doc'));
                          setCreateFileTitle('');
                          setCreateDocBody('');
                        }}
                        disabled={!hasToken}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#21382B] px-3 py-1.5 text-xs text-[#7EEBA9] hover:bg-[#2B4837] disabled:opacity-45"
                      >
                        <Plus className="w-3 h-3" />
                        New Doc
                      </button>
                    </div>
                  )}
                  {item.provider === 'google_sheets' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void testSheets()}
                        disabled={checking === 'sheets' || !hasToken}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#2C3A32] px-3 py-1.5 text-xs text-[#DCE9E1] hover:border-[#4ADE80]/40 disabled:opacity-45"
                      >
                        <RefreshCw className={`w-3 h-3 ${checking === 'sheets' ? 'animate-spin' : ''}`} />
                        Fetch Sheets
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCreateFileKind((cur) => (cur === 'sheet' ? null : 'sheet'));
                          setCreateFileTitle('');
                        }}
                        disabled={!hasToken}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#21382B] px-3 py-1.5 text-xs text-[#7EEBA9] hover:bg-[#2B4837] disabled:opacity-45"
                      >
                        <Plus className="w-3 h-3" />
                        New Sheet
                      </button>
                    </div>
                  )}
                  {item.provider === 'google_slides' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void testSlides()}
                        disabled={checking === 'slides' || !hasToken}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#2C3A32] px-3 py-1.5 text-xs text-[#DCE9E1] hover:border-[#4ADE80]/40 disabled:opacity-45"
                      >
                        <RefreshCw className={`w-3 h-3 ${checking === 'slides' ? 'animate-spin' : ''}`} />
                        Fetch Slides
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCreateFileKind((cur) => (cur === 'slide' ? null : 'slide'));
                          setCreateFileTitle('');
                        }}
                        disabled={!hasToken}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#21382B] px-3 py-1.5 text-xs text-[#7EEBA9] hover:bg-[#2B4837] disabled:opacity-45"
                      >
                        <Plus className="w-3 h-3" />
                        New Deck
                      </button>
                    </div>
                  )}
                  {item.provider === 'google_forms' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void testForms()}
                        disabled={checking === 'forms' || !hasToken}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#2C3A32] px-3 py-1.5 text-xs text-[#DCE9E1] hover:border-[#4ADE80]/40 disabled:opacity-45"
                      >
                        <RefreshCw className={`w-3 h-3 ${checking === 'forms' ? 'animate-spin' : ''}`} />
                        Fetch Forms
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCreateFileKind((cur) => (cur === 'form' ? null : 'form'));
                          setCreateFileTitle('');
                        }}
                        disabled={!hasToken}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#21382B] px-3 py-1.5 text-xs text-[#7EEBA9] hover:bg-[#2B4837] disabled:opacity-45"
                      >
                        <Plus className="w-3 h-3" />
                        New Form
                      </button>
                    </div>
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
                  {item.provider === 'hacker_news' && (
                    <form onSubmit={searchHnHandler} className="flex items-center gap-2">
                      <input
                        value={hnQuery}
                        onChange={(e) => setHnQuery(e.target.value)}
                        placeholder="AI, startup, rust..."
                        className="min-w-0 flex-1 rounded-full border border-[#2C3A32] bg-[#101613] px-3 py-1.5 text-xs text-[#EBF2EE] placeholder:text-[#788A80]"
                      />
                      <button
                        type="submit"
                        disabled={checking === 'hacker_news'}
                        className="inline-flex items-center gap-1 rounded-full bg-[#D7F2DE] px-3 py-1.5 text-xs font-semibold text-[#0C1A12] disabled:opacity-45"
                      >
                        <Flame className="w-3 h-3" />
                        Go
                      </button>
                    </form>
                  )}
                  {item.provider === 'github_public' && (
                    <form onSubmit={searchGhPubHandler} className="flex items-center gap-2">
                      <input
                        value={ghPubQuery}
                        onChange={(e) => setGhPubQuery(e.target.value)}
                        placeholder="Search repos..."
                        className="min-w-0 flex-1 rounded-full border border-[#2C3A32] bg-[#101613] px-3 py-1.5 text-xs text-[#EBF2EE] placeholder:text-[#788A80]"
                      />
                      <button
                        type="submit"
                        disabled={checking === 'github_public' || !ghPubQuery.trim()}
                        className="inline-flex items-center gap-1 rounded-full bg-[#D7F2DE] px-3 py-1.5 text-xs font-semibold text-[#0C1A12] disabled:opacity-45"
                      >
                        <GitBranch className="w-3 h-3" />
                        Go
                      </button>
                    </form>
                  )}
                  {item.provider === 'devto' && (
                    <form onSubmit={searchDevtoHandler} className="flex items-center gap-2">
                      <input
                        value={devtoQuery}
                        onChange={(e) => setDevtoQuery(e.target.value)}
                        placeholder="Tag: react, ai..."
                        className="min-w-0 flex-1 rounded-full border border-[#2C3A32] bg-[#101613] px-3 py-1.5 text-xs text-[#EBF2EE] placeholder:text-[#788A80]"
                      />
                      <button
                        type="submit"
                        disabled={checking === 'devto'}
                        className="inline-flex items-center gap-1 rounded-full bg-[#D7F2DE] px-3 py-1.5 text-xs font-semibold text-[#0C1A12] disabled:opacity-45"
                      >
                        <Newspaper className="w-3 h-3" />
                        Go
                      </button>
                    </form>
                  )}
                  {item.provider === 'stackexchange' && (
                    <form onSubmit={searchSoHandler} className="flex items-center gap-2">
                      <input
                        value={soQuery}
                        onChange={(e) => setSoQuery(e.target.value)}
                        placeholder="Error or question..."
                        className="min-w-0 flex-1 rounded-full border border-[#2C3A32] bg-[#101613] px-3 py-1.5 text-xs text-[#EBF2EE] placeholder:text-[#788A80]"
                      />
                      <button
                        type="submit"
                        disabled={checking === 'stackexchange' || !soQuery.trim()}
                        className="inline-flex items-center gap-1 rounded-full bg-[#D7F2DE] px-3 py-1.5 text-xs font-semibold text-[#0C1A12] disabled:opacity-45"
                      >
                        <HelpCircle className="w-3 h-3" />
                        Go
                      </button>
                    </form>
                  )}
                  {item.provider === 'npm_registry' && (
                    <form onSubmit={searchNpmHandler} className="flex items-center gap-2">
                      <input
                        value={npmQuery}
                        onChange={(e) => setNpmQuery(e.target.value)}
                        placeholder="Package name..."
                        className="min-w-0 flex-1 rounded-full border border-[#2C3A32] bg-[#101613] px-3 py-1.5 text-xs text-[#EBF2EE] placeholder:text-[#788A80]"
                      />
                      <button
                        type="submit"
                        disabled={checking === 'npm_registry' || !npmQuery.trim()}
                        className="inline-flex items-center gap-1 rounded-full bg-[#D7F2DE] px-3 py-1.5 text-xs font-semibold text-[#0C1A12] disabled:opacity-45"
                      >
                        <Package className="w-3 h-3" />
                        Go
                      </button>
                    </form>
                  )}
                  {item.provider === 'open_library' && (
                    <form onSubmit={searchBookHandler} className="flex items-center gap-2">
                      <input
                        value={bookQuery}
                        onChange={(e) => setBookQuery(e.target.value)}
                        placeholder="Book or topic..."
                        className="min-w-0 flex-1 rounded-full border border-[#2C3A32] bg-[#101613] px-3 py-1.5 text-xs text-[#EBF2EE] placeholder:text-[#788A80]"
                      />
                      <button
                        type="submit"
                        disabled={checking === 'open_library' || !bookQuery.trim()}
                        className="inline-flex items-center gap-1 rounded-full bg-[#D7F2DE] px-3 py-1.5 text-xs font-semibold text-[#0C1A12] disabled:opacity-45"
                      >
                        <Library className="w-3 h-3" />
                        Go
                      </button>
                    </form>
                  )}
                  {item.provider === 'frankfurter' && (
                    <form onSubmit={lookupFxHandler} className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min="0.01"
                        step="any"
                        value={fxAmount}
                        onChange={(e) => setFxAmount(e.target.value)}
                        className="w-20 rounded-full border border-[#2C3A32] bg-[#101613] px-2.5 py-1.5 text-xs text-[#EBF2EE]"
                      />
                      <select
                        value={fxBase}
                        onChange={(e) => setFxBase(e.target.value)}
                        className="rounded-full border border-[#2C3A32] bg-[#101613] px-2.5 py-1.5 text-xs text-[#EBF2EE]"
                      >
                        <option value="USD">USD</option>
                        <option value="INR">INR</option>
                        <option value="EUR">EUR</option>
                        <option value="GBP">GBP</option>
                        <option value="SGD">SGD</option>
                      </select>
                      <button
                        type="submit"
                        disabled={checking === 'frankfurter'}
                        className="ml-auto inline-flex items-center gap-1 rounded-full bg-[#D7F2DE] px-3 py-1.5 text-xs font-semibold text-[#0C1A12] disabled:opacity-45"
                      >
                        <Coins className="w-3 h-3" />
                        Convert
                      </button>
                    </form>
                  )}
                  {item.provider === 'dictionary' && (
                    <form onSubmit={lookupDictHandler} className="flex items-center gap-2">
                      <input
                        value={dictWord}
                        onChange={(e) => setDictWord(e.target.value)}
                        placeholder="English word..."
                        className="min-w-0 flex-1 rounded-full border border-[#2C3A32] bg-[#101613] px-3 py-1.5 text-xs text-[#EBF2EE] placeholder:text-[#788A80]"
                      />
                      <button
                        type="submit"
                        disabled={checking === 'dictionary' || !dictWord.trim()}
                        className="inline-flex items-center gap-1 rounded-full bg-[#D7F2DE] px-3 py-1.5 text-xs font-semibold text-[#0C1A12] disabled:opacity-45"
                      >
                        <SpellCheck className="w-3 h-3" />
                        Define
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

      {fxData && (
        <div className="rounded-2xl border border-[#25312B] bg-[#18201C] p-5 space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <div className="text-xs text-[#8FA097]">Frankfurter FX · Live ECB Rates ({fxData.date})</div>
              <h3 className="font-display text-lg font-semibold text-[#EBF2EE]">
                {fxData.amount.toLocaleString()} {fxData.base}
              </h3>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {fxData.rates.map((r) => (
              <div key={r.currency} className="rounded-xl bg-[#121815] border border-[#222D27] p-3">
                <div className="font-mono text-xs text-[#8FA097]">{r.currency}</div>
                <div className="mt-1 font-mono text-base font-semibold tabular-nums text-[#5BE49B]">
                  {r.value.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {dictEntry && (
        <div className="rounded-2xl border border-[#25312B] bg-[#18201C] p-5 space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <div className="text-xs text-[#8FA097]">Free Dictionary</div>
              <h3 className="font-display text-lg font-semibold text-[#EBF2EE]">
                {dictEntry.word}{' '}
                {dictEntry.phonetic && (
                  <span className="font-mono text-xs font-normal text-[#8FA097]">{dictEntry.phonetic}</span>
                )}
              </h3>
            </div>
            {dictEntry.sourceUrl && (
              <a
                href={dictEntry.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-[#5BE49B] inline-flex items-center gap-1"
              >
                Source <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
          <div className="space-y-2.5">
            {dictEntry.meanings.map((m, idx) => (
              <div key={idx} className="text-xs space-y-0.5">
                <span className="font-mono text-[#5BE49B]">{m.partOfSpeech}</span>{' '}
                <span className="text-[#EBF2EE]">{m.definition}</span>
                {m.example && <p className="text-[#8FA097] italic">&ldquo;{m.example}&rdquo;</p>}
                {m.synonyms.length > 0 && (
                  <p className="text-[#7F9187]">Synonyms: {m.synonyms.join(', ')}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {hnResults.length > 0 && (
        <div className="rounded-2xl border border-[#25312B] bg-[#18201C] divide-y divide-[#222D27]">
          <div className="px-5 py-2.5 text-xs font-medium text-[#8FA097]">Hacker News Stories</div>
          {hnResults.map((s) => (
            <div key={s.id} className="px-5 py-3.5 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-[#EBF2EE]">{s.title}</div>
                <div className="text-xs font-mono text-[#7F9187] mt-0.5">
                  {s.points} pts · {s.numComments} comments · {s.author} · {s.createdAt}
                </div>
              </div>
              <a
                href={s.url}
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

      {ghPubResults.length > 0 && (
        <div className="rounded-2xl border border-[#25312B] bg-[#18201C] divide-y divide-[#222D27]">
          <div className="px-5 py-2.5 text-xs font-medium text-[#8FA097]">GitHub Public Repositories</div>
          {ghPubResults.map((repo) => (
            <div key={repo.id} className="px-5 py-3.5 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-[#EBF2EE] truncate">{repo.fullName}</div>
                <div className="text-xs font-mono text-[#7F9187] mt-0.5">
                  {repo.language || 'Code'} · ★ {repo.stars.toLocaleString()} · {repo.forks.toLocaleString()} forks · {repo.updatedAt}
                </div>
                {repo.description && <p className="text-xs text-[#95A69C] mt-1">{repo.description}</p>}
              </div>
              <a
                href={repo.htmlUrl}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-[#5BE49B] inline-flex items-center gap-1 shrink-0"
              >
                Repo <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          ))}
        </div>
      )}

      {devtoResults.length > 0 && (
        <div className="rounded-2xl border border-[#25312B] bg-[#18201C] divide-y divide-[#222D27]">
          <div className="px-5 py-2.5 text-xs font-medium text-[#8FA097]">Dev.to Articles</div>
          {devtoResults.map((a) => (
            <div key={a.id} className="px-5 py-3.5 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-[#EBF2EE]">{a.title}</div>
                <div className="text-xs font-mono text-[#7F9187] mt-0.5">
                  {a.author} · {a.readingTimeMin} min · {a.reactions} reactions · {a.publishedAt}
                </div>
                {a.description && <p className="text-xs text-[#95A69C] mt-1">{a.description}</p>}
              </div>
              <a
                href={a.url}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-[#5BE49B] inline-flex items-center gap-1 shrink-0"
              >
                Article <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          ))}
        </div>
      )}

      {soResults.length > 0 && (
        <div className="rounded-2xl border border-[#25312B] bg-[#18201C] divide-y divide-[#222D27]">
          <div className="px-5 py-2.5 text-xs font-medium text-[#8FA097]">Stack Overflow Threads</div>
          {soResults.map((qItem) => (
            <div key={qItem.questionId} className="px-5 py-3.5 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-[#EBF2EE]">{qItem.title}</div>
                <div className="text-xs font-mono text-[#7F9187] mt-0.5">
                  score {qItem.score} · {qItem.answerCount} answers{qItem.isAnswered ? ' · answered' : ''}
                  {qItem.tags.length ? ` · ${qItem.tags.join(', ')}` : ''}
                </div>
              </div>
              <a
                href={qItem.url}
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

      {npmResults.length > 0 && (
        <div className="rounded-2xl border border-[#25312B] bg-[#18201C] divide-y divide-[#222D27]">
          <div className="px-5 py-2.5 text-xs font-medium text-[#8FA097]">npm Registry Packages</div>
          {npmResults.map((pkg) => (
            <div key={pkg.name} className="px-5 py-3.5 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-[#EBF2EE]">
                  {pkg.name}{' '}
                  <span className="font-mono text-xs text-[#7F9187]">v{pkg.version}</span>
                </div>
                <div className="text-xs font-mono text-[#7F9187] mt-0.5">
                  score {pkg.weeklyScore} · updated {pkg.date}
                </div>
                {pkg.description && <p className="text-xs text-[#95A69C] mt-1">{pkg.description}</p>}
              </div>
              <a
                href={pkg.url}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-[#5BE49B] inline-flex items-center gap-1 shrink-0"
              >
                npm <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          ))}
        </div>
      )}

      {bookResults.length > 0 && (
        <div className="rounded-2xl border border-[#25312B] bg-[#18201C] divide-y divide-[#222D27]">
          <div className="px-5 py-2.5 text-xs font-medium text-[#8FA097]">Open Library Books</div>
          {bookResults.map((b) => (
            <div key={b.key} className="px-5 py-3.5 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-[#EBF2EE]">{b.title}</div>
                <div className="text-xs font-mono text-[#7F9187] mt-0.5">
                  {b.firstPublishYear ?? 'n/a'} · {b.editionCount} edition(s)
                  {b.authors.length ? ` · ${b.authors.join(', ')}` : ''}
                </div>
              </div>
              <a
                href={b.url}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-[#5BE49B] inline-flex items-center gap-1 shrink-0"
              >
                Book <ExternalLink className="w-3 h-3" />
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

      {createFileKind && hasToken && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const title = createFileTitle.trim();
            if (!title) return;
            if (createFileKind === 'doc') {
              setPendingConfirm({ type: 'create_doc', title, bodyText: createDocBody.trim() });
            } else if (createFileKind === 'sheet') {
              setPendingConfirm({ type: 'create_sheet', title });
            } else if (createFileKind === 'slide') {
              setPendingConfirm({ type: 'create_slide', title });
            } else {
              setPendingConfirm({ type: 'create_form', title });
            }
          }}
          className="rounded-2xl border border-[#2C3B33] bg-[#18201C] p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-[#EBF2EE]">
              {createFileKind === 'doc'
                ? 'New Google Doc'
                : createFileKind === 'sheet'
                ? 'New Google Sheet'
                : createFileKind === 'slide'
                ? 'New Google Slides Deck'
                : 'New Google Form'}
            </h3>
            <button
              type="button"
              onClick={() => setCreateFileKind(null)}
              className="text-[#7F9187] hover:text-white"
              aria-label="Close form"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <input
            required
            value={createFileTitle}
            onChange={(e) => setCreateFileTitle(e.target.value)}
            placeholder={
              createFileKind === 'doc'
                ? 'Document title'
                : createFileKind === 'sheet'
                ? 'Spreadsheet title'
                : createFileKind === 'slide'
                ? 'Presentation title'
                : 'Form title'
            }
            className="w-full rounded-xl border border-[#2C3A32] bg-[#0F1512] px-3 py-2 text-sm text-[#EBF2EE]"
          />
          {createFileKind === 'doc' && (
            <textarea
              rows={3}
              value={createDocBody}
              onChange={(e) => setCreateDocBody(e.target.value)}
              placeholder="Optional initial body text..."
              className="w-full rounded-xl border border-[#2C3A32] bg-[#0F1512] px-3 py-2 text-sm text-[#EBF2EE]"
            />
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateFileKind(null)}
              className="rounded-full border border-[#2C3A32] px-3.5 py-1.5 text-xs text-[#CBDAD1]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-full bg-[#D7F2DE] px-4 py-1.5 text-xs font-semibold text-[#0C1A12]"
            >
              Review &amp; Create
            </button>
          </div>
        </form>
      )}

      {[
        { label: 'Google Drive', list: driveFiles, previewKind: null as null },
        { label: 'Google Docs', list: docsFiles, previewKind: 'doc' as const },
        { label: 'Google Sheets', list: sheetsFiles, previewKind: 'sheet' as const },
        { label: 'Google Slides', list: slidesFiles, previewKind: 'slide' as const },
        { label: 'Google Forms', list: formsFiles, previewKind: 'form' as const },
      ].map(
        ({ label, list, previewKind }) =>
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
                  <div className="flex items-center gap-3 shrink-0">
                    {previewKind && (
                      <button
                        type="button"
                        disabled={checking === `${previewKind}_read:${file.id}`}
                        onClick={() => void previewWorkspaceFile(previewKind, file.id)}
                        className="text-xs font-medium text-[#9EEAB9] hover:text-white disabled:opacity-50"
                      >
                        {checking === `${previewKind}_read:${file.id}` ? 'Loading...' : 'Preview'}
                      </button>
                    )}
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
                </div>
              ))}
            </div>
          )
      )}

      {activeDocPreview && (
        <div className="rounded-2xl border border-[#2E4638] bg-[#18201C] p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[11px] text-[#5BE49B] font-medium">Google Doc Preview</div>
              <h3 className="text-sm font-semibold text-[#EBF2EE]">{activeDocPreview.title}</h3>
            </div>
            <div className="flex items-center gap-3">
              <a
                href={activeDocPreview.url}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-[#5BE49B] inline-flex items-center gap-1"
              >
                Open <ExternalLink className="w-3 h-3" />
              </a>
              <button
                type="button"
                onClick={() => setActiveDocPreview(null)}
                className="text-[#8FA097] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          <pre className="whitespace-pre-wrap text-xs leading-relaxed text-[#CBDAD1] max-h-64 overflow-y-auto rounded-xl bg-[#0F1512] p-3.5 border border-[#222D27]">
            {activeDocPreview.text || '(Empty document)'}
          </pre>
        </div>
      )}

      {activeSheetPreview && (
        <div className="rounded-2xl border border-[#2E4638] bg-[#18201C] p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[11px] text-[#5BE49B] font-medium">
                Google Sheet · Tab: {activeSheetPreview.activeSheet}
                {activeSheetPreview.sheetNames.length > 1
                  ? ` (${activeSheetPreview.sheetNames.length} tabs)`
                  : ''}
              </div>
              <h3 className="text-sm font-semibold text-[#EBF2EE]">{activeSheetPreview.title}</h3>
            </div>
            <div className="flex items-center gap-3">
              <a
                href={activeSheetPreview.url}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-[#5BE49B] inline-flex items-center gap-1"
              >
                Open <ExternalLink className="w-3 h-3" />
              </a>
              <button
                type="button"
                onClick={() => setActiveSheetPreview(null)}
                className="text-[#8FA097] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          {activeSheetPreview.values.length === 0 ? (
            <p className="text-xs text-[#8FA097]">No cell values found in range A1:J30.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-[#222D27] bg-[#0F1512]">
              <table className="w-full text-left text-xs text-[#CBDAD1]">
                <tbody>
                  {activeSheetPreview.values.map((row, rIdx) => (
                    <tr key={rIdx} className="border-b border-[#1E2822] last:border-b-0">
                      {row.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className={`px-3 py-1.5 whitespace-nowrap ${
                            rIdx === 0 ? 'font-semibold text-[#EBF2EE] bg-[#161F1A]' : ''
                          }`}
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeSlidePreview && (
        <div className="rounded-2xl border border-[#2E4638] bg-[#18201C] p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[11px] text-[#5BE49B] font-medium">
                Google Slides · {activeSlidePreview.slideCount} slide
                {activeSlidePreview.slideCount === 1 ? '' : 's'}
              </div>
              <h3 className="text-sm font-semibold text-[#EBF2EE]">{activeSlidePreview.title}</h3>
            </div>
            <div className="flex items-center gap-3">
              <a
                href={activeSlidePreview.url}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-[#5BE49B] inline-flex items-center gap-1"
              >
                Open <ExternalLink className="w-3 h-3" />
              </a>
              <button
                type="button"
                onClick={() => setActiveSlidePreview(null)}
                className="text-[#8FA097] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {activeSlidePreview.slides.map((s, idx) => (
              <div
                key={s.objectId}
                className="rounded-xl border border-[#222D27] bg-[#0F1512] px-3.5 py-2.5 text-xs text-[#CBDAD1]"
              >
                <span className="font-mono text-[#6F8277] mr-2">Slide {idx + 1}</span>
                {s.text}
              </div>
            ))}
          </div>
        </div>
      )}

      {activeFormPreview && (
        <div className="rounded-2xl border border-[#2E4638] bg-[#18201C] p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[11px] text-[#5BE49B] font-medium">
                Google Form · {activeFormPreview.form.questions.length} question
                {activeFormPreview.form.questions.length === 1 ? '' : 's'} ·{' '}
                {activeFormPreview.responses.length} response
                {activeFormPreview.responses.length === 1 ? '' : 's'}
              </div>
              <h3 className="text-sm font-semibold text-[#EBF2EE]">{activeFormPreview.form.title}</h3>
            </div>
            <div className="flex items-center gap-3">
              <a
                href={activeFormPreview.form.editUrl}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-[#5BE49B] inline-flex items-center gap-1"
              >
                Edit <ExternalLink className="w-3 h-3" />
              </a>
              <button
                type="button"
                onClick={() => setActiveFormPreview(null)}
                className="text-[#8FA097] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          {activeFormPreview.form.description && (
            <p className="text-xs text-[#95A69C]">{activeFormPreview.form.description}</p>
          )}
          <div className="space-y-1.5 max-h-56 overflow-y-auto">
            {activeFormPreview.form.questions.length === 0 ? (
              <p className="text-xs text-[#8FA097]">No questions added to this form yet.</p>
            ) : (
              activeFormPreview.form.questions.map((q, idx) => (
                <div
                  key={q.id}
                  className="rounded-xl border border-[#222D27] bg-[#0F1512] px-3.5 py-2 text-xs text-[#CBDAD1]"
                >
                  <span className="font-mono text-[#6F8277] mr-2">Q{idx + 1}</span>
                  {q.title}
                </div>
              ))
            )}
          </div>
        </div>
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
                    : pendingConfirm.type === 'create_task'
                    ? 'Confirm new Google Task'
                    : pendingConfirm.type === 'create_doc'
                    ? 'Confirm new Google Doc'
                    : pendingConfirm.type === 'create_sheet'
                    ? 'Confirm new Google Sheet'
                    : pendingConfirm.type === 'create_slide'
                    ? 'Confirm new Google Slides Deck'
                    : 'Confirm new Google Form'}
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
            ) : pendingConfirm.type === 'create_task' ? (
              <div className="rounded-xl border border-[#25312B] bg-[#0F1512] p-3.5 text-sm space-y-1">
                <div className="font-medium text-[#EBF2EE]">{pendingConfirm.title}</div>
                {pendingConfirm.due && (
                  <div className="text-xs font-mono text-[#8FA097]">Due: {pendingConfirm.due}</div>
                )}
                {pendingConfirm.notes && (
                  <div className="text-xs text-[#95A69C]">{pendingConfirm.notes}</div>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-[#25312B] bg-[#0F1512] p-3.5 text-sm space-y-1">
                <div className="font-medium text-[#EBF2EE]">{pendingConfirm.title}</div>
                {pendingConfirm.type === 'create_doc' && pendingConfirm.bodyText && (
                  <p className="text-xs text-[#95A69C] line-clamp-3">{pendingConfirm.bodyText}</p>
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
                  } else if (pendingConfirm.type === 'create_task') {
                    void executeCreateTask({
                      title: pendingConfirm.title,
                      notes: pendingConfirm.notes,
                      due: pendingConfirm.due,
                    });
                  } else {
                    void executeCreateWorkspaceFile(pendingConfirm);
                  }
                }}
                className="rounded-full bg-[#D7F2DE] px-4 py-2 text-xs font-semibold text-[#0C1A12]"
              >
                Approve &amp; Execute
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
