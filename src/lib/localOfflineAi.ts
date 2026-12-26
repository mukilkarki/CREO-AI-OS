import type { AgentDTO, ProfileDTO, WorkspaceDTO } from '../shared/types.ts';

export interface TermuxBridgeConfig {
  bridgeUrl: string;
  token: string;
}

export interface LocalModelConfig {
  endpointUrl: string;
  model: string;
  systemPrompt: string;
  autoFallbackOffline: boolean;
}

export interface TermuxStatusResponse {
  ok: boolean;
  service?: string;
  battery?: {
    percentage?: number;
    status?: string;
    temperature?: number;
    plugged?: string;
  } | null;
  wifi?: {
    ssid?: string | null;
    ip?: string | null;
    supplicant_state?: string | null;
  } | null;
  error?: string;
}

export interface TermuxActionResult {
  ok: boolean;
  message?: string;
  method?: string;
  error?: string;
}

export interface OfflineWorkspaceSnapshot {
  savedAt: string;
  profile: Pick<ProfileDTO, 'displayName' | 'email' | 'defaultWorkspaceMode'> | null;
  workspaces: Array<Pick<WorkspaceDTO, 'id' | 'name' | 'mode'>>;
  agents: Array<Pick<AgentDTO, 'id' | 'name' | 'roleTitle' | 'specialty' | 'category' | 'isEnabled'>>;
}

const LOCAL_MODEL_KEY = 'creo_local_model_config_v1';
const OFFLINE_SNAPSHOT_KEY = 'creo_offline_snapshot_v1';
const TERMUX_URL_KEY = 'creo_termux_bridge_url_v1';

export const RECOMMENDED_LOCAL_MODELS = [
  { id: 'qwen2.5:1.5b', label: 'Qwen 2.5 1.5B (~1 GB)', note: 'Best speed & quality balance for 4–6 GB RAM phones' },
  { id: 'llama3.2:1b', label: 'Llama 3.2 1B (~1.3 GB)', note: 'Very fast offline assistant for everyday tasks' },
  { id: 'gemma2:2b', label: 'Gemma 2 2B (~1.6 GB)', note: 'Strong reasoning & writing for 6–8 GB RAM phones' },
  { id: 'phi3:mini', label: 'Phi-3 Mini (~2.2 GB)', note: 'Great coding/ECE help for 8+ GB RAM phones' },
];

export const DEFAULT_LOCAL_MODEL_CONFIG: LocalModelConfig = {
  endpointUrl: 'http://127.0.0.1:11434/v1/chat/completions',
  model: 'qwen2.5:1.5b',
  systemPrompt:
    'You are CREO AI OS running locally and offline on the user Android phone via Termux. Be concise, practical, and helpful.',
  autoFallbackOffline: true,
};

export function loadLocalModelConfig(): LocalModelConfig {
  try {
    const raw = localStorage.getItem(LOCAL_MODEL_KEY);
    if (!raw) return DEFAULT_LOCAL_MODEL_CONFIG;
    const parsed = JSON.parse(raw) as Partial<LocalModelConfig>;
    return {
      endpointUrl: parsed.endpointUrl || DEFAULT_LOCAL_MODEL_CONFIG.endpointUrl,
      model: parsed.model || DEFAULT_LOCAL_MODEL_CONFIG.model,
      systemPrompt: parsed.systemPrompt || DEFAULT_LOCAL_MODEL_CONFIG.systemPrompt,
      autoFallbackOffline: parsed.autoFallbackOffline ?? true,
    };
  } catch {
    return DEFAULT_LOCAL_MODEL_CONFIG;
  }
}

export function saveLocalModelConfig(config: LocalModelConfig): void {
  try {
    localStorage.setItem(LOCAL_MODEL_KEY, JSON.stringify(config));
  } catch {
    // ignore storage quota errors
  }
}

export function loadSavedBridgeUrl(): string {
  try {
    return localStorage.getItem(TERMUX_URL_KEY) || 'http://127.0.0.1:8787';
  } catch {
    return 'http://127.0.0.1:8787';
  }
}

export function saveBridgeUrl(url: string): void {
  try {
    const clean = url.trim().replace(/\/+$/, '');
    if (clean.startsWith('http://127.0.0.1') || clean.startsWith('http://localhost')) {
      localStorage.setItem(TERMUX_URL_KEY, clean);
    }
  } catch {
    // ignore
  }
}

export function isLocalhostUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
    );
  } catch {
    return false;
  }
}

export function saveOfflineSnapshot(data: {
  profile: ProfileDTO | null;
  workspaces: WorkspaceDTO[];
  agents: AgentDTO[];
}): void {
  try {
    const snapshot: OfflineWorkspaceSnapshot = {
      savedAt: new Date().toISOString(),
      profile: data.profile
        ? {
            displayName: data.profile.displayName,
            email: data.profile.email,
            defaultWorkspaceMode: data.profile.defaultWorkspaceMode,
          }
        : null,
      workspaces: data.workspaces.map((w) => ({ id: w.id, name: w.name, mode: w.mode })),
      agents: data.agents.map((a) => ({
        id: a.id,
        name: a.name,
        roleTitle: a.roleTitle,
        specialty: a.specialty,
        category: a.category,
        isEnabled: a.isEnabled,
      })),
    };
    localStorage.setItem(OFFLINE_SNAPSHOT_KEY, JSON.stringify(snapshot));
  } catch {
    // ignore storage errors
  }
}

export function loadOfflineSnapshot(): OfflineWorkspaceSnapshot | null {
  try {
    const raw = localStorage.getItem(OFFLINE_SNAPSHOT_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as OfflineWorkspaceSnapshot;
  } catch {
    return null;
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    globalThis.clearTimeout(timer);
  }
}

function formatBridgeHttpError(status: number, serverError?: string): string {
  if (status === 401) {
    return 'Token mismatch (HTTP 401). Copy the exact CREO_BRIDGE_TOKEN printed in Termux.';
  }
  if (status === 403) {
    return (
      serverError ||
      'Origin blocked by Termux bridge (HTTP 403). Update termux_bridge.py or export CREO_ALLOWED_ORIGIN to match this app URL.'
    );
  }
  return serverError || `Bridge returned HTTP ${status}`;
}

export async function fetchTermuxStatus(
  config: TermuxBridgeConfig
): Promise<TermuxStatusResponse> {
  const base = config.bridgeUrl.trim().replace(/\/+$/, '');
  if (!isLocalhostUrl(base)) {
    return {
      ok: false,
      error: 'Bridge URL must use http://127.0.0.1 or http://localhost for security.',
    };
  }
  if (!config.token.trim()) {
    return {
      ok: false,
      error: 'Enter your CREO_BRIDGE_TOKEN from Termux before connecting.',
    };
  }
  try {
    const res = await fetchWithTimeout(
      `${base}/status`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${config.token.trim()}`,
        },
      },
      8000
    );
    const data = (await res.json().catch(() => ({}))) as TermuxStatusResponse;
    if (!res.ok) {
      return { ok: false, error: formatBridgeHttpError(res.status, data.error) };
    }
    return data;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return {
        ok: false,
        error:
          'Connection timed out after 8s. Replace your old termux_bridge.py with the updated download and restart `python termux_bridge.py`.',
      };
    }
    return {
      ok: false,
      error:
        'Could not reach Termux bridge on localhost. Update & restart `python termux_bridge.py` in Termux (and allow Local Network access if Chrome asks).',
    };
  }
}

export async function sendTermuxAction(
  config: TermuxBridgeConfig,
  action: string,
  payload: Record<string, unknown> = {}
): Promise<TermuxActionResult> {
  const base = config.bridgeUrl.trim().replace(/\/+$/, '');
  if (!isLocalhostUrl(base)) {
    return {
      ok: false,
      error: 'Bridge URL must use http://127.0.0.1 or http://localhost for security.',
    };
  }
  if (!config.token.trim()) {
    return {
      ok: false,
      error: 'Enter your CREO_BRIDGE_TOKEN to authenticate with Termux.',
    };
  }
  try {
    const res = await fetchWithTimeout(
      `${base}/action`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.token.trim()}`,
        },
        body: JSON.stringify({ action, payload }),
      },
      15000
    );
    const data = (await res.json().catch(() => ({}))) as TermuxActionResult;
    if (!res.ok) {
      return { ok: false, error: formatBridgeHttpError(res.status, data.error) };
    }
    return data;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return {
        ok: false,
        error:
          'Termux action timed out after 15s. Check that Termux is active and Termux:API permissions are granted.',
      };
    }
    return {
      ok: false,
      error:
        'Termux bridge is not reachable on localhost. Check Termux is running, updated, and port matches.',
    };
  }
}

export interface LocalChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export async function testLocalModelEndpoint(config: LocalModelConfig): Promise<{
  ok: boolean;
  message: string;
}> {
  if (!isLocalhostUrl(config.endpointUrl)) {
    return {
      ok: false,
      message: 'Local model URL must point to 127.0.0.1 or localhost.',
    };
  }
  try {
    const res = await fetch(config.endpointUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: config.model,
        messages: [{ role: 'user', content: 'Reply with: OK' }],
        max_tokens: 12,
        stream: false,
      }),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      return {
        ok: false,
        message: `Local model returned HTTP ${res.status}. ${text.slice(0, 120)}`,
      };
    }
    return {
      ok: true,
      message: `Connected to ${config.model} on localhost (ready offline).`,
    };
  } catch {
    return {
      ok: false,
      message:
        'Local model server unreachable. Start Ollama (`OLLAMA_ORIGINS="*" ollama serve`) or llama.cpp (`--cors`) in Termux.',
    };
  }
}

export async function chatWithLocalModel(
  config: LocalModelConfig,
  history: LocalChatMessage[],
  userText: string
): Promise<string> {
  if (!isLocalhostUrl(config.endpointUrl)) {
    throw new Error('Local model URL must point to 127.0.0.1 or localhost.');
  }
  const messages: LocalChatMessage[] = [
    { role: 'system', content: config.systemPrompt },
    ...history.slice(-10),
    { role: 'user', content: userText },
  ];

  const res = await fetch(config.endpointUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: config.model,
      messages,
      temperature: 0.6,
      stream: false,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Local model error (${res.status}): ${errText.slice(0, 180) || 'Check model name in Ollama/llama.cpp.'}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    message?: { content?: string };
    response?: string;
  };
  const reply =
    data.choices?.[0]?.message?.content ??
    data.message?.content ??
    data.response ??
    '';
  if (!reply.trim()) {
    throw new Error('Local model returned an empty response.');
  }
  return reply.trim();
}

export function buildTermuxSetupCommands(appOrigin?: string): string {
  const origin =
    appOrigin ||
    (typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://YOUR-CREO-DOMAIN');
  return `# 1. Install dependencies in Termux (from F-Droid)
pkg update && pkg install -y python termux-api

# 2. Generate a strong secret token (copy this into CREO AI OS)
export CREO_BRIDGE_TOKEN="$(python -c 'import secrets; print(secrets.token_urlsafe(24))')"
echo "Your Token: $CREO_BRIDGE_TOKEN"

# 3. Allow this CREO app URL (recommended for strictest security)
export CREO_ALLOWED_ORIGIN="${origin}"

# 4. Run the updated localhost bridge (replace any older termux_bridge.py)
python termux_bridge.py`;
}

export const TERMUX_SETUP_COMMANDS = buildTermuxSetupCommands();

export const OLLAMA_SETUP_COMMANDS = `# Option A: Ollama (easiest free offline local LLM in Termux)
pkg install -y ollama
OLLAMA_ORIGINS="*" ollama serve &
ollama pull qwen2.5:1.5b      # ~1 GB, fast on 4-6 GB RAM phones
# Other free choices: llama3.2:1b | gemma2:2b | phi3:mini

# Option B: llama.cpp server (OpenAI-compatible)
# ./llama-server -m model.gguf --host 127.0.0.1 --port 8080 --cors`;
