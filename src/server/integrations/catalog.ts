import type { IntegrationProvider } from '../../shared/types.ts';

export interface IntegrationCatalogDef {
  provider: IntegrationProvider;
  displayName: string;
  mainAgent: string;
  authKind: 'builtin' | 'free_api' | 'google_workspace' | 'env_key' | 'enterprise_only';
  envVar?: string;
  scopes: string[];
}

export const INTEGRATION_CATALOG: readonly IntegrationCatalogDef[] = [
  {
    provider: 'gemini',
    displayName: 'Gemini',
    mainAgent: 'Intelligence Agent',
    authKind: 'builtin',
    envVar: 'GEMINI_API_KEY',
    scopes: [],
  },
  {
    provider: 'openrouter',
    displayName: 'OpenRouter',
    mainAgent: 'Model Router Agent',
    authKind: 'env_key',
    envVar: 'OPENROUTER_API_KEY',
    scopes: [],
  },
  {
    provider: 'gmail',
    displayName: 'Gmail',
    mainAgent: 'Email Agent',
    authKind: 'google_workspace',
    scopes: [
      'https://www.googleapis.com/auth/gmail.readonly',
      'https://www.googleapis.com/auth/gmail.send',
    ],
  },
  {
    provider: 'google_calendar',
    displayName: 'Google Calendar',
    mainAgent: 'Scheduling Agent',
    authKind: 'google_workspace',
    scopes: ['https://www.googleapis.com/auth/calendar.events'],
  },
  {
    provider: 'google_drive',
    displayName: 'Google Drive',
    mainAgent: 'File Agent',
    authKind: 'google_workspace',
    scopes: [
      'https://www.googleapis.com/auth/drive',
      'https://www.googleapis.com/auth/drive.readonly',
      'https://www.googleapis.com/auth/drive.file',
    ],
  },
  {
    provider: 'google_docs',
    displayName: 'Google Docs',
    mainAgent: 'Document Agent',
    authKind: 'google_workspace',
    scopes: [
      'https://www.googleapis.com/auth/documents',
      'https://www.googleapis.com/auth/documents.readonly',
      'https://www.googleapis.com/auth/drive.readonly',
    ],
  },
  {
    provider: 'google_sheets',
    displayName: 'Google Sheets',
    mainAgent: 'Data Agent',
    authKind: 'google_workspace',
    scopes: [
      'https://www.googleapis.com/auth/spreadsheets',
      'https://www.googleapis.com/auth/spreadsheets.readonly',
      'https://www.googleapis.com/auth/drive.readonly',
    ],
  },
  {
    provider: 'google_slides',
    displayName: 'Google Slides',
    mainAgent: 'Presentation Agent',
    authKind: 'google_workspace',
    scopes: [
      'https://www.googleapis.com/auth/presentations',
      'https://www.googleapis.com/auth/presentations.readonly',
      'https://www.googleapis.com/auth/drive.readonly',
    ],
  },
  {
    provider: 'google_forms',
    displayName: 'Google Forms',
    mainAgent: 'Survey Agent',
    authKind: 'google_workspace',
    scopes: [
      'https://www.googleapis.com/auth/forms.body',
      'https://www.googleapis.com/auth/forms.body.readonly',
      'https://www.googleapis.com/auth/forms.responses.readonly',
      'https://www.googleapis.com/auth/drive.readonly',
    ],
  },
  {
    provider: 'github',
    displayName: 'GitHub',
    mainAgent: 'Developer Agent',
    authKind: 'env_key',
    envVar: 'GITHUB_TOKEN',
    scopes: [],
  },
  {
    provider: 'vercel',
    displayName: 'Vercel',
    mainAgent: 'Deployment Agent',
    authKind: 'env_key',
    envVar: 'VERCEL_TOKEN',
    scopes: [],
  },
  {
    provider: 'supabase',
    displayName: 'Supabase',
    mainAgent: 'Database Agent',
    authKind: 'env_key',
    envVar: 'SUPABASE_URL',
    scopes: [],
  },
  {
    provider: 'neon',
    displayName: 'Neon',
    mainAgent: 'Database Agent',
    authKind: 'env_key',
    envVar: 'NEON_API_KEY',
    scopes: [],
  },
  {
    provider: 'notion',
    displayName: 'Notion',
    mainAgent: 'Knowledge Agent',
    authKind: 'env_key',
    envVar: 'NOTION_API_KEY',
    scopes: [],
  },
  {
    provider: 'telegram',
    displayName: 'Telegram',
    mainAgent: 'Communication Agent',
    authKind: 'env_key',
    envVar: 'TELEGRAM_BOT_TOKEN',
    scopes: [],
  },
  {
    provider: 'discord',
    displayName: 'Discord',
    mainAgent: 'Communication Agent',
    authKind: 'env_key',
    envVar: 'DISCORD_BOT_TOKEN',
    scopes: [],
  },
  {
    provider: 'n8n',
    displayName: 'n8n',
    mainAgent: 'Automation Agent',
    authKind: 'env_key',
    envVar: 'N8N_WEBHOOK_URL',
    scopes: [],
  },
  {
    provider: 'cloudinary',
    displayName: 'Cloudinary',
    mainAgent: 'Media Agent',
    authKind: 'env_key',
    envVar: 'CLOUDINARY_URL',
    scopes: [],
  },
  {
    provider: 'youtube',
    displayName: 'YouTube',
    mainAgent: 'Research Agent',
    authKind: 'env_key',
    envVar: 'YOUTUBE_API_KEY',
    scopes: [],
  },
  {
    provider: 'wikipedia',
    displayName: 'Wikipedia',
    mainAgent: 'Research Agent',
    authKind: 'free_api',
    scopes: [],
  },
  {
    provider: 'open_meteo',
    displayName: 'Open-Meteo',
    mainAgent: 'Weather Agent',
    authKind: 'free_api',
    scopes: [],
  },
  {
    provider: 'sentry',
    displayName: 'Sentry',
    mainAgent: 'Monitoring Agent',
    authKind: 'env_key',
    envVar: 'SENTRY_AUTH_TOKEN',
    scopes: [],
  },
  {
    provider: 'google_meet',
    displayName: 'Google Meet',
    mainAgent: 'Scheduling Agent',
    authKind: 'google_workspace',
    scopes: [
      'https://www.googleapis.com/auth/meetings.space.created',
      'https://www.googleapis.com/auth/meetings.space.readonly',
    ],
  },
  {
    provider: 'google_tasks',
    displayName: 'Google Tasks',
    mainAgent: 'Scheduling Agent',
    authKind: 'google_workspace',
    scopes: [
      'https://www.googleapis.com/auth/tasks',
      'https://www.googleapis.com/auth/tasks.readonly',
    ],
  },
  {
    provider: 'google_keep',
    displayName: 'Google Keep',
    mainAgent: 'Knowledge Agent',
    authKind: 'enterprise_only',
    scopes: [],
  },
  {
    provider: 'huggingface',
    displayName: 'Hugging Face',
    mainAgent: 'Hub Models',
    authKind: 'free_api',
    envVar: 'HF_TOKEN',
    scopes: [],
  },
  {
    provider: 'arxiv',
    displayName: 'arXiv',
    mainAgent: 'Sage Scholar',
    authKind: 'free_api',
    scopes: [],
  },
  {
    provider: 'wikidata',
    displayName: 'Wikidata',
    mainAgent: 'Lex Knowledge',
    authKind: 'free_api',
    scopes: [],
  },
  {
    provider: 'openalex',
    displayName: 'OpenAlex',
    mainAgent: 'Sage Scholar',
    authKind: 'free_api',
    scopes: [],
  },
  {
    provider: 'langchain',
    displayName: 'LangChain',
    mainAgent: 'Flow Architect',
    authKind: 'env_key',
    envVar: 'LANGCHAIN_API_KEY',
    scopes: [],
  },
  {
    provider: 'crewai',
    displayName: 'CrewAI',
    mainAgent: 'Flow Architect',
    authKind: 'env_key',
    envVar: 'CREWAI_API_KEY',
    scopes: [],
  },
  {
    provider: 'dify',
    displayName: 'Dify',
    mainAgent: 'Flow Architect',
    authKind: 'env_key',
    envVar: 'DIFY_API_KEY',
    scopes: [],
  },
  {
    provider: 'dropbox',
    displayName: 'Dropbox',
    mainAgent: 'Vault Storage',
    authKind: 'env_key',
    envVar: 'DROPBOX_ACCESS_TOKEN',
    scopes: [],
  },
  {
    provider: 'hacker_news',
    displayName: 'Hacker News',
    mainAgent: 'Echo Growth',
    authKind: 'free_api',
    scopes: [],
  },
  {
    provider: 'github_public',
    displayName: 'GitHub Public',
    mainAgent: 'Forge',
    authKind: 'free_api',
    scopes: [],
  },
  {
    provider: 'devto',
    displayName: 'Dev.to',
    mainAgent: 'Forge',
    authKind: 'free_api',
    scopes: [],
  },
  {
    provider: 'stackexchange',
    displayName: 'Stack Overflow',
    mainAgent: 'Forge',
    authKind: 'free_api',
    scopes: [],
  },
  {
    provider: 'npm_registry',
    displayName: 'npm Registry',
    mainAgent: 'Forge',
    authKind: 'free_api',
    scopes: [],
  },
  {
    provider: 'open_library',
    displayName: 'Open Library',
    mainAgent: 'Sage Scholar',
    authKind: 'free_api',
    scopes: [],
  },
  {
    provider: 'frankfurter',
    displayName: 'Frankfurter FX',
    mainAgent: 'Pulse',
    authKind: 'free_api',
    scopes: [],
  },
  {
    provider: 'dictionary',
    displayName: 'Free Dictionary',
    mainAgent: 'Lex Knowledge',
    authKind: 'free_api',
    scopes: [],
  },
];

export const INTEGRATION_MAP = new Map<string, IntegrationCatalogDef>(
  INTEGRATION_CATALOG.map((item) => [item.provider, item])
);

export function resolveIntegrationStatus(
  provider: string,
  hasWorkspaceToken: boolean
): { status: 'connected' | 'disconnected' | 'not_configured'; configuredInEnv: boolean } {
  const def = INTEGRATION_MAP.get(provider);
  if (!def) {
    return { status: 'not_configured', configuredInEnv: false };
  }
  if (def.authKind === 'free_api') {
    return { status: 'connected', configuredInEnv: true };
  }
  if (def.authKind === 'builtin') {
    const hasKey = def.envVar ? Boolean(process.env[def.envVar]?.trim()) : true;
    return { status: hasKey ? 'connected' : 'not_configured', configuredInEnv: hasKey };
  }
  if (def.authKind === 'env_key') {
    const hasKey = def.envVar ? Boolean(process.env[def.envVar]?.trim()) : false;
    return { status: hasKey ? 'connected' : 'not_configured', configuredInEnv: hasKey };
  }
  if (def.authKind === 'google_workspace') {
    return { status: hasWorkspaceToken ? 'connected' : 'disconnected', configuredInEnv: false };
  }
  return { status: 'not_configured', configuredInEnv: false };
}
