import type {
  AgentDTO,
  OrchestrationMode,
  ProviderId,
  ThinkingLevel,
  WorkspaceDTO,
} from '../../shared/types.ts';
import { getProvider } from '../providers/registry.ts';
import {
  checkTokenBudget,
  classifyActionRisk,
  classifyTaskComplexity,
  enforceAgentBound,
  type ApprovalActionType,
} from './guardrails.ts';
import {
  listDriveFiles,
  listDriveFilesByMime,
  listGoogleTasks,
  listRecentGmailMessages,
  listUpcomingCalendarEvents,
} from '../integrations/googleWorkspace.ts';
import {
  getFrankfurterRates,
  getOpenMeteoWeather,
  listGitHubRepos,
  lookupDictionaryWord,
  searchArxiv,
  searchDevToArticles,
  searchHackerNews,
  searchHuggingFaceModels,
  searchNpmPackages,
  searchOpenAlex,
  searchOpenLibrary,
  searchPublicGitHubRepos,
  searchStackOverflow,
  searchWikidata,
  searchWikipedia,
} from '../integrations/publicApis.ts';

import { detectLaunchCommand, type LaunchTarget } from '../../shared/appLauncher.ts';
import {
  getTamilSystemDirective,
  shouldReplyInTamil,
  type SpeechLanguagePref,
} from '../../shared/tamilSpeech.ts';

export type StatelessSseEvent =
  | { type: 'meta'; conversationId: number; mode: OrchestrationMode }
  | { type: 'plan'; strategy: 'single' | 'sequential' | 'parallel'; reasoning: string; agentSlugs: string[] }
  | { type: 'agent_start'; agentId: number; agentName: string; agentSlug: string; roleTitle: string; runId: number; mode: string }
  | { type: 'agent_delta'; agentId: number; runId: number; text: string }
  | {
      type: 'agent_done';
      agentId: number;
      agentName: string;
      runId: number;
      latencyMs: number;
      totalTokens: number;
      inputTokens: number;
      outputTokens: number;
      executionMode: string;
      content: string;
      modelId: string;
    }
  | { type: 'agent_error'; agentId: number; agentName: string; runId: number; error: string }
  | { type: 'integration_used'; provider: string; label: string }
  | {
      type: 'action_executed';
      actionType: string;
      summary: string;
      agentId?: number;
      taskTitle?: string;
      taskDescription?: string;
    }
  | { type: 'launch_target'; target: LaunchTarget }
  | { type: 'approval_created'; approval: Record<string, unknown> }
  | { type: 'usage_event'; usage: Record<string, unknown> }
  | { type: 'done'; messagesSaved: number }
  | { type: 'error'; message: string };

function extractWeatherCity(prompt: string): string | null {
  const m = prompt.match(
    /(?:weather|forecast|temperature|rain|humidity|wind)\s+(?:in|for|at|around)\s+([a-zA-Z][a-zA-Z\s-]{1,36}?)(?:[?.!,]|$|\s+(?:today|tomorrow|now|this week|please))/i
  );
  if (m?.[1]) return m[1].trim();
  const m2 = prompt.match(
    /(?:what(?:'s| is)\s+the\s+)?([a-zA-Z][a-zA-Z\s-]{1,28})\s+(?:weather|forecast|temperature)/i
  );
  if (m2?.[1] && !/^(the|my|current|today|tomorrow|local|live|this|next)$/i.test(m2[1].trim())) {
    return m2[1].trim();
  }
  return null;
}

function extractWikiQuery(prompt: string): string | null {
  const clean = prompt.trim();
  const explicit = clean.match(
    /(?:wikipedia|wiki|look up|search(?:\s+for|\s+about)?)\s+([a-zA-Z0-9][a-zA-Z0-9\s\-']{1,60}?)(?:[?.!,]|$|\s+please)/i
  );
  if (explicit?.[1]) return explicit[1].trim();
  const question = clean.match(
    /(?:^|\b)(?:who is|what is|tell me about)\s+(?:the\s+|a\s+|an\s+)?([a-zA-Z0-9][a-zA-Z0-9\s\-']{2,50}?)(?:[?.!,]|$)/i
  );
  if (question?.[1]) {
    const q = question[1].trim();
    if (/^(my|our|your|this|that|it|the weather|time|date|day|news)$/i.test(q)) return null;
    if (/(weather|forecast|email|gmail|calendar|schedule|task|file|drive|doc|sheet|repo|meeting)/i.test(q)) {
      return null;
    }
    return q;
  }
  return null;
}

function extractDirectTaskTitle(prompt: string): string | null {
  const m = prompt.match(
    /^\s*(?:please\s+|hey\s+[a-z]+\s*,?\s*|can you\s+|could you\s+)?(?:add|create|make|new)\s+(?:a\s+)?(?:task|to-?do|reminder)\s*(?:to|:|for)?\s+(.{3,120})/i
  );
  if (m?.[1]) return m[1].replace(/[.!]+$/, '').trim();
  const rem = prompt.match(/^\s*(?:please\s+)?remind\s+me\s+to\s+(.{3,120})/i);
  if (rem?.[1]) return rem[1].replace(/[.!]+$/, '').trim();
  return null;
}

function extractResearchQuery(prompt: string, stripPattern: RegExp): string {
  const cleaned = prompt
    .replace(stripPattern, ' ')
    .replace(/\b(please|find|search|look up|show|give|me|for|about|on|the|a|an|recent|latest|best|top|some|any|related|to)\b/gi, ' ')
    .replace(/[?.!,;:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return (cleaned || prompt.replace(/\s+/g, ' ').trim()).slice(0, 60);
}

interface RoutePlan {
  strategy: 'single' | 'sequential' | 'parallel';
  agentSlugs: string[];
  reasoning: string;
  proposedAction?: {
    needed: boolean;
    actionType: ApprovalActionType;
    title: string;
    description: string;
    recipientOrTarget: string;
    subject?: string;
    body?: string;
    startIso?: string;
    endIso?: string;
  };
}

function formatContextBlock(
  workspaceName: string,
  workspaceMode: string,
  memRows: Array<{ scope: string; category: string; title: string; content: string }>,
  docRows: Array<{ title: string; docType: string; summary: string; content: string }>
): string {
  const sections: string[] = [`Active Workspace: ${workspaceName} (${workspaceMode} mode)`];
  if (memRows.length > 0) {
    sections.push(
      'Relevant Universal & Workspace Memories:\n' +
        memRows.map((m) => `- [${m.scope}/${m.category}] ${m.title}: ${m.content}`).join('\n')
    );
  }
  if (docRows.length > 0) {
    sections.push(
      'Relevant Workspace Knowledge:\n' +
        docRows
          .map((d) => `- ${d.title} (${d.docType}): ${(d.summary || d.content).slice(0, 400)}`)
          .join('\n')
    );
  }
  return sections.join('\n\n');
}

export async function runStatelessOrchestration(params: {
  workspace: WorkspaceDTO;
  agents: AgentDTO[];
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  memories: Array<{ scope: string; category: string; title: string; content: string }>;
  documents: Array<{ title: string; docType: string; summary: string; content: string }>;
  conversationId: number;
  dailyTokenLimit: number;
  usageTodayTokens: number;
  prompt: string;
  mode: OrchestrationMode;
  selectedAgentId?: number | null;
  selectedAgentIds?: number[];
  workspaceToken?: string | null;
  voiceMode?: boolean;
  preferredLanguage?: SpeechLanguagePref;
  meetupContext?: {
    topic?: string;
    otherAgents?: string[];
    previousSpeaker?: string;
    previousPoint?: string;
    saveUserMessage?: boolean;
  };
  emit: (event: StatelessSseEvent) => void;
}): Promise<void> {
  const {
    workspace,
    agents: availableAgents,
    history,
    memories,
    documents,
    conversationId,
    dailyTokenLimit,
    usageTodayTokens,
    prompt,
    mode,
    selectedAgentId,
    selectedAgentIds,
    workspaceToken,
    voiceMode = false,
    preferredLanguage = 'auto',
    meetupContext,
    emit,
  } = params;

  const budget = checkTokenBudget(usageTodayTokens, dailyTokenLimit);
  if (!budget.allowed) {
    emit({
      type: 'error',
      message: `Daily token limit reached (${usageTodayTokens.toLocaleString()} / ${dailyTokenLimit.toLocaleString()}). Raise your limit in Settings to continue.`,
    });
    return;
  }

  if (availableAgents.length === 0) {
    emit({ type: 'error', message: 'No enabled agents found in this account.' });
    return;
  }

  const coreAgent = availableAgents.find((a) => a.slug === 'creo-core') ?? availableAgents[0];
  emit({ type: 'meta', conversationId, mode });

  let contextBlock = formatContextBlock(workspace.name, workspace.mode, memories, documents);
  const shouldSaveUserMsg = meetupContext?.saveUserMessage !== false;

  const launchTarget = shouldSaveUserMsg ? detectLaunchCommand(prompt) : null;
  if (launchTarget) {
    emit({ type: 'launch_target', target: launchTarget });
    contextBlock += `\n\nDIRECT ACTION COMPLETED: You are opening ${launchTarget.kind === 'app' ? 'the app' : 'the website'} "${launchTarget.name}" (${launchTarget.url}) for the user right now. A clickable "Open" button is shown alongside your reply. Confirm this briefly and naturally in the user's language (if Tamil, confirm warmly in natural Tamil script).`;
  }

  const replyInTamil = shouldReplyInTamil(prompt, preferredLanguage);

  const directTaskTitle = !launchTarget && shouldSaveUserMsg ? extractDirectTaskTitle(prompt) : null;
  if (directTaskTitle) {
    emit({
      type: 'action_executed',
      actionType: 'task_created',
      summary: `Added task: "${directTaskTitle}"`,
      agentId: selectedAgentId ?? coreAgent.id,
      taskTitle: directTaskTitle,
      taskDescription: `Created directly from ${meetupContext ? 'AI Meetup' : voiceMode ? 'Voice Call' : 'Messenger'}.`,
    });
    contextBlock += `\n\nDIRECT ACTION COMPLETED: You already created a task titled "${directTaskTitle}" in the user's Tasks list. Confirm this naturally right away.`;
  }

  const lowerPrompt = prompt.toLowerCase();
  const integrationTasks: Array<Promise<{ provider: string; label: string; text: string } | null>> = [];

  const weatherCity = extractWeatherCity(prompt);
  if (weatherCity) {
    integrationTasks.push(
      getOpenMeteoWeather(weatherCity)
        .then((w) => ({
          provider: 'open_meteo',
          label: `Weather · ${w.city}`,
          text: `Live Open-Meteo Weather (${w.city}, ${w.country}): ${w.temperatureC}°C, wind ${w.windSpeedKmh} km/h. Next days: ${w.daily
            .slice(0, 3)
            .map((d) => `${d.date}: ${d.minC}–${d.maxC}°C (${d.precipitationMm}mm rain)`)
            .join('; ')}`,
        }))
        .catch(() => null)
    );
  }

  const wikiQuery = extractWikiQuery(prompt);
  if (wikiQuery) {
    integrationTasks.push(
      searchWikipedia(wikiQuery, 3)
        .then((rows) =>
          rows.length === 0
            ? null
            : {
                provider: 'wikipedia',
                label: `Wikipedia · ${wikiQuery}`,
                text: 'Live Wikipedia results:\n' + rows.map((r) => `- ${r.title}: ${r.snippet.slice(0, 220)} (${r.url})`).join('\n'),
              }
        )
        .catch(() => null)
    );
  }

  const githubToken = process.env['GITHUB_TOKEN']?.trim();
  if (githubToken && /\b(github|repo|repos|repository|repositories|codebase)\b/.test(lowerPrompt)) {
    integrationTasks.push(
      listGitHubRepos(githubToken, 6)
        .then((repos) =>
          repos.length === 0
            ? null
            : {
                provider: 'github',
                label: 'GitHub Repos',
                text: 'Live GitHub repositories:\n' + repos.map((r) => `- ${r.fullName} (${r.language || 'n/a'}): ${r.description || 'No description'}`).join('\n'),
              }
        )
        .catch(() => null)
    );
  }

  if (/\b(arxiv|preprint|paper|papers|research paper)\b/i.test(prompt)) {
    const q = extractResearchQuery(prompt, /\b(arxiv|preprint|preprints|research\s+papers?|papers?)\b/gi);
    integrationTasks.push(
      searchArxiv(q, 3)
        .then((papers) =>
          papers.length === 0
            ? null
            : {
                provider: 'arxiv',
                label: `arXiv · ${q}`,
                text: 'Live arXiv papers:\n' + papers.map((p) => `- ${p.title} (${p.published}): ${p.summary.slice(0, 180)} (${p.url})`).join('\n'),
              }
        )
        .catch(() => null)
    );
  }

  if (/\b(openalex|citation|citations|journal|scholarly|study|studies)\b/i.test(prompt)) {
    const q = extractResearchQuery(prompt, /\b(openalex|citations?|journal|scholarly|stud(?:y|ies))\b/gi);
    integrationTasks.push(
      searchOpenAlex(q, 3)
        .then((works) =>
          works.length === 0
            ? null
            : {
                provider: 'openalex',
                label: `OpenAlex · ${q}`,
                text: 'Live OpenAlex scholarly works:\n' + works.map((w) => `- ${w.title} (${w.publicationYear ?? 'n/a'}, cited by ${w.citedByCount}) (${w.url})`).join('\n'),
              }
        )
        .catch(() => null)
    );
  }

  if (/\b(wikidata|entity|q-?id|knowledge graph)\b/i.test(prompt)) {
    const q = extractResearchQuery(prompt, /\b(wikidata|entit(?:y|ies)|q-?id|knowledge\s+graph)\b/gi);
    integrationTasks.push(
      searchWikidata(q, 4)
        .then((entities) =>
          entities.length === 0
            ? null
            : {
                provider: 'wikidata',
                label: `Wikidata · ${q}`,
                text: 'Live Wikidata entities:\n' + entities.map((e) => `- ${e.id} ${e.label}: ${e.description} (${e.url})`).join('\n'),
              }
        )
        .catch(() => null)
    );
  }

  if (/\b(hugging\s*face|hf|open[\s-]?source model|llm model|quantiz|checkpoint|whisper|llama|qwen|mistral)\b/i.test(prompt)) {
    const q = extractResearchQuery(prompt, /\b(hugging\s*face|hf|open[\s-]?source\s+models?|llm\s+models?|models?|checkpoints?)\b/gi);
    integrationTasks.push(
      searchHuggingFaceModels(q, 4, process.env['HF_TOKEN'])
        .then((models) =>
          models.length === 0
            ? null
            : {
                provider: 'huggingface',
                label: `Hugging Face · ${q}`,
                text: 'Live Hugging Face Hub models:\n' + models.map((m) => `- ${m.id} (${m.pipelineTag || 'general'}, ${m.downloads.toLocaleString()} downloads) ${m.url}`).join('\n'),
              }
        )
        .catch(() => null)
    );
  }

  if (/\b(hacker\s*news|hn\b|tech news|ai news|y\s*combinator)\b/i.test(prompt)) {
    const q = extractResearchQuery(prompt, /\b(hacker\s*news|hn|tech\s+news|ai\s+news|y\s*combinator|news|digest|radar)\b/gi) || 'AI';
    integrationTasks.push(
      searchHackerNews(q, 5)
        .then((stories) =>
          stories.length === 0
            ? null
            : {
                provider: 'hacker_news',
                label: `Hacker News · ${q}`,
                text: 'Live Hacker News stories:\n' + stories.map((s) => `- ${s.title} (${s.points} pts, ${s.numComments} comments, ${s.createdAt}) ${s.url}`).join('\n'),
              }
        )
        .catch(() => null)
    );
  }

  if (/\b(open[\s-]?source repo|github repo|github search|starter repo|public repo|verilog repo|repositories)\b/i.test(prompt)) {
    const q = extractResearchQuery(prompt, /\b(open[\s-]?source|github|repos?|repositories|starter|public|search|scout)\b/gi) || 'ai agent';
    integrationTasks.push(
      searchPublicGitHubRepos(q, 4)
        .then((repos) =>
          repos.length === 0
            ? null
            : {
                provider: 'github_public',
                label: `GitHub Public · ${q}`,
                text: 'Live GitHub public repositories:\n' + repos.map((r) => `- ${r.fullName} (${r.language || 'code'}, ★${r.stars.toLocaleString()}): ${r.description || 'No description'} ${r.htmlUrl}`).join('\n'),
              }
        )
        .catch(() => null)
    );
  }

  if (/\b(dev\.to|devto|tutorial|tutorials|coding guide|blog post)\b/i.test(prompt)) {
    const q = extractResearchQuery(prompt, /\b(dev\.to|devto|tutorials?|coding\s+guides?|blog\s+posts?|curator)\b/gi) || 'ai';
    integrationTasks.push(
      searchDevToArticles(q.split(/\s+/)[0] || 'ai', 4)
        .then((articles) =>
          articles.length === 0
            ? null
            : {
                provider: 'devto',
                label: `Dev.to · ${q.split(/\s+/)[0] || 'ai'}`,
                text: 'Live Dev.to articles:\n' + articles.map((a) => `- ${a.title} by ${a.author} (${a.readingTimeMin} min, ${a.reactions} reactions) ${a.url}`).join('\n'),
              }
        )
        .catch(() => null)
    );
  }

  if (/\b(stack\s*overflow|stackoverflow|stack\s*trace|syntax error|runtime error|typeerror|referenceerror|fix error)\b/i.test(prompt)) {
    const q = extractResearchQuery(prompt, /\b(stack\s*overflow|stackoverflow|fix|finder|answer|error|bug)\b/gi) || 'typescript';
    integrationTasks.push(
      searchStackOverflow(q, 4)
        .then((items) =>
          items.length === 0
            ? null
            : {
                provider: 'stackexchange',
                label: `Stack Overflow · ${q}`,
                text: 'Live Stack Overflow Q&A:\n' + items.map((i) => `- ${i.title} (score ${i.score}, ${i.answerCount} answers${i.isAnswered ? ', answered' : ''}) ${i.url}`).join('\n'),
              }
        )
        .catch(() => null)
    );
  }

  if (/\b(npm|package|packages|library|libraries|dependency|dependencies)\b/i.test(prompt)) {
    const q = extractResearchQuery(prompt, /\b(npm|packages?|librar(?:y|ies)|dependenc(?:y|ies)|registry|auditor|install)\b/gi) || 'react';
    integrationTasks.push(
      searchNpmPackages(q, 4)
        .then((pkgs) =>
          pkgs.length === 0
            ? null
            : {
                provider: 'npm_registry',
                label: `npm · ${q}`,
                text: 'Live npm Registry packages:\n' + pkgs.map((p) => `- ${p.name}@${p.version} (score ${p.weeklyScore}): ${p.description} ${p.url}`).join('\n'),
              }
        )
        .catch(() => null)
    );
  }

  if (/\b(open\s*library|textbook|textbooks|book|books|reading list|literature review)\b/i.test(prompt)) {
    const q = extractResearchQuery(prompt, /\b(open\s*library|textbooks?|books?|reading\s+list|literature\s+review|finder)\b/gi) || 'electronics';
    integrationTasks.push(
      searchOpenLibrary(q, 4)
        .then((books) =>
          books.length === 0
            ? null
            : {
                provider: 'open_library',
                label: `Open Library · ${q}`,
                text: 'Live Open Library books:\n' + books.map((b) => `- ${b.title} (${b.firstPublishYear ?? 'n/a'}) by ${b.authors.join(', ') || 'Unknown'} ${b.url}`).join('\n'),
              }
        )
        .catch(() => null)
    );
  }

  const fxMatch = prompt.match(/\b(\d+(?:\.\d+)?)\s*(usd|inr|eur|gbp|jpy|sgd|aud|cad)\b/i);
  if (fxMatch || /\b(exchange rate|currency|fx rate|usd to inr|inr to usd|eur to inr|quote builder|pricing converter)\b/i.test(prompt)) {
    const amount = fxMatch ? Number(fxMatch[1]) : 1;
    const base = fxMatch ? fxMatch[2].toUpperCase() : /\binr to usd\b/i.test(prompt) ? 'INR' : 'USD';
    integrationTasks.push(
      getFrankfurterRates(base, amount, ['INR', 'USD', 'EUR', 'GBP', 'SGD'])
        .then((fx) => ({
          provider: 'frankfurter',
          label: `Frankfurter FX · ${fx.amount} ${fx.base}`,
          text: `Live Frankfurter FX Rates (${fx.date}) for ${fx.amount} ${fx.base}: ${fx.rates
            .map((r) => `${r.value} ${r.currency}`)
            .join(', ')}`,
        }))
        .catch(() => null)
    );
  }

  const dictMatch = prompt.match(/\b(?:define|meaning of|dictionary|definition of)\s+["']?([a-zA-Z-]{2,32})["']?/i);
  if (dictMatch?.[1]) {
    const word = dictMatch[1].trim();
    integrationTasks.push(
      lookupDictionaryWord(word)
        .then((entry) => ({
          provider: 'dictionary',
          label: `Dictionary · ${entry.word}`,
          text: `Live Dictionary entry for "${entry.word}"${entry.phonetic ? ` (${entry.phonetic})` : ''}:\n${entry.meanings
            .map((m) => `- (${m.partOfSpeech}) ${m.definition}${m.example ? ` — e.g. "${m.example}"` : ''}`)
            .join('\n')}`,
        }))
        .catch(() => null)
    );
  }

  if (workspaceToken) {
    if (/\b(email|gmail|inbox|mail|reply|draft)\b/.test(lowerPrompt)) {
      integrationTasks.push(
        listRecentGmailMessages(workspaceToken, 5)
          .then((recent) =>
            recent.length === 0
              ? null
              : {
                  provider: 'gmail',
                  label: 'Gmail Inbox',
                  text: 'Live Gmail Inbox (recent 5):\n' + recent.map((m) => `- From: ${m.from} | Subject: ${m.subject} | Snippet: ${m.snippet}`).join('\n'),
                }
          )
          .catch(() => null)
      );
    }
    if (/\b(calendar|schedule|meeting|event|appointment|agenda|tomorrow|today)\b/.test(lowerPrompt)) {
      integrationTasks.push(
        listUpcomingCalendarEvents(workspaceToken, 5)
          .then((upcoming) =>
            upcoming.length === 0
              ? null
              : {
                  provider: 'google_calendar',
                  label: 'Google Calendar',
                  text: 'Live Google Calendar (next 5):\n' + upcoming.map((ev) => `- ${ev.summary} | ${ev.start} to ${ev.end}`).join('\n'),
                }
          )
          .catch(() => null)
      );
    }
    if (/\b(drive|file|files|folder)\b/.test(lowerPrompt)) {
      integrationTasks.push(
        listDriveFiles(workspaceToken, 5)
          .then((driveFiles) =>
            driveFiles.length === 0
              ? null
              : {
                  provider: 'google_drive',
                  label: 'Google Drive',
                  text: 'Live Google Drive (recent 5):\n' + driveFiles.map((f) => `- ${f.name} (${f.mimeType})`).join('\n'),
                }
          )
          .catch(() => null)
      );
    }
    if (/\b(google doc|google docs|\bdocs?\b|document|documents)\b/.test(lowerPrompt)) {
      integrationTasks.push(
        listDriveFilesByMime(workspaceToken, 'application/vnd.google-apps.document', 5)
          .then((docs) =>
            docs.length === 0
              ? null
              : { provider: 'google_docs', label: 'Google Docs', text: 'Live Google Docs (recent 5):\n' + docs.map((d) => `- ${d.name}`).join('\n') }
          )
          .catch(() => null)
      );
    }
    if (/\b(google sheet|google sheets|\bsheets?\b|spreadsheet|spreadsheets)\b/.test(lowerPrompt)) {
      integrationTasks.push(
        listDriveFilesByMime(workspaceToken, 'application/vnd.google-apps.spreadsheet', 5)
          .then((sheets) =>
            sheets.length === 0
              ? null
              : { provider: 'google_sheets', label: 'Google Sheets', text: 'Live Google Sheets (recent 5):\n' + sheets.map((s) => `- ${s.name}`).join('\n') }
          )
          .catch(() => null)
      );
    }
    if (/\b(google task|google tasks|task list|to-?do)\b/.test(lowerPrompt)) {
      integrationTasks.push(
        listGoogleTasks(workspaceToken, 8)
          .then((gTasks) =>
            gTasks.length === 0
              ? null
              : { provider: 'google_tasks', label: 'Google Tasks', text: 'Live Google Tasks (open):\n' + gTasks.map((t) => `- ${t.title}${t.due ? ` | Due: ${t.due}` : ''}`).join('\n') }
          )
          .catch(() => null)
      );
    }
  }

  let hasLiveIntegrationData = false;
  if (integrationTasks.length > 0) {
    const settled = await Promise.allSettled(integrationTasks);
    for (const item of settled) {
      if (item.status === 'fulfilled' && item.value) {
        hasLiveIntegrationData = true;
        contextBlock += `\n\n${item.value.text}`;
        emit({ type: 'integration_used', provider: item.value.provider, label: item.value.label });
      }
    }
  }

  let strategy: 'single' | 'sequential' | 'parallel' = 'single';
  let chosenAgents = [coreAgent];
  let planReasoning = 'Direct specialist response.';

  if (voiceMode || mode === 'single') {
    const target = availableAgents.find((a) => a.id === selectedAgentId) ?? coreAgent;
    chosenAgents = [target];
    strategy = 'single';
    planReasoning = voiceMode
      ? `Live voice call direct route to ${target.name}.`
      : `Directly routed to ${target.name} (${target.roleTitle}).`;
  } else if (mode === 'sequential' || mode === 'parallel') {
    const explicit =
      selectedAgentIds && selectedAgentIds.length > 0
        ? availableAgents.filter((a) => selectedAgentIds.includes(a.id)).slice(0, 3)
        : availableAgents.filter((a) => a.slug !== 'creo-core').slice(0, 2);
    chosenAgents = explicit.length > 0 ? explicit : [coreAgent];
    strategy = chosenAgents.length > 1 ? mode : 'single';
    planReasoning =
      strategy === 'parallel'
        ? `Bounded parallel execution across ${chosenAgents.map((a) => a.name).join(', ')}, followed by CREO Core synthesis.`
        : `Sequential handoff across ${chosenAgents.map((a) => a.name).join(' → ')}.`;
  } else {
    const routerProvider = getProvider('gemini');
    try {
      const roster = availableAgents
        .map((a) => `- ${a.slug}: ${a.name} (${a.roleTitle}) — ${a.specialty}`)
        .join('\n');

      const routeRes = await routerProvider.generateJson<RoutePlan>({
        modelId: 'gemini-3.5-flash-lite',
        thinkingLevel: 'minimal',
        systemInstruction:
          'You are the CREO Core router. Pick the best execution strategy and 1 to 3 agent slugs from the roster. Use "single" for focused questions, "sequential" when step 2 builds on step 1, and "parallel" when independent specialists should evaluate from different angles. Set proposedAction.needed=true whenever the user asks to send an email, create/schedule/update a calendar event, or delete a task. Fill recipientOrTarget (email address if mentioned), subject, body, startIso (ISO 8601), and endIso (ISO 8601) when applicable.',
        input: `Current UTC time: ${new Date().toISOString()}\nRoster:\n${roster}\n\nWorkspace: ${workspace.mode}\nUser prompt: ${prompt}`,
        schema: {
          type: 'object',
          properties: {
            strategy: { type: 'string', enum: ['single', 'sequential', 'parallel'] },
            agentSlugs: { type: 'array', items: { type: 'string' } },
            reasoning: { type: 'string' },
            proposedAction: {
              type: 'object',
              properties: {
                needed: { type: 'boolean' },
                actionType: {
                  type: 'string',
                  enum: ['send_email', 'create_calendar_event', 'update_calendar_event', 'delete_task', 'external_action'],
                },
                title: { type: 'string' },
                description: { type: 'string' },
                recipientOrTarget: { type: 'string' },
                subject: { type: 'string' },
                body: { type: 'string' },
                startIso: { type: 'string' },
                endIso: { type: 'string' },
              },
              required: ['needed'],
            },
          },
          required: ['strategy', 'agentSlugs', 'reasoning'],
        },
      });

      emit({
        type: 'usage_event',
        usage: {
          agentId: coreAgent.id,
          provider: routeRes.provider,
          modelId: routeRes.modelId,
          eventType: 'orchestration',
          inputTokens: routeRes.inputTokens,
          outputTokens: routeRes.outputTokens,
          totalTokens: routeRes.inputTokens + routeRes.outputTokens,
          latencyMs: routeRes.latencyMs,
        },
      });

      const boundedSlugs = enforceAgentBound(routeRes.data.agentSlugs ?? []);
      const resolved = boundedSlugs
        .map((s) => availableAgents.find((a) => a.slug === s))
        .filter((a): a is AgentDTO => Boolean(a));

      if (resolved.length > 0) {
        chosenAgents = resolved;
        strategy = resolved.length === 1 ? 'single' : routeRes.data.strategy;
        planReasoning = routeRes.data.reasoning || 'Intent routed by CREO Core.';
      }

      if (routeRes.data.proposedAction?.needed && routeRes.data.proposedAction.actionType) {
        const actionType = routeRes.data.proposedAction.actionType;
        emit({
          type: 'approval_created',
          approval: {
            workspaceId: workspace.id,
            agentId: chosenAgents[0]?.id ?? coreAgent.id,
            actionType,
            title: routeRes.data.proposedAction.title || `Approval requested: ${actionType}`,
            description:
              routeRes.data.proposedAction.description ||
              `Proposed consequential action triggered from Messenger: "${prompt.slice(0, 140)}"`,
            payload: {
              target: routeRes.data.proposedAction.recipientOrTarget || '',
              subject: routeRes.data.proposedAction.subject || '',
              body: routeRes.data.proposedAction.body || '',
              startIso: routeRes.data.proposedAction.startIso || '',
              endIso: routeRes.data.proposedAction.endIso || '',
              sourcePrompt: prompt,
              conversationId,
            },
            riskLevel: classifyActionRisk(actionType),
            status: 'pending',
          },
        });
      }
    } catch (routerErr) {
      console.error('CREO Core auto-routing fallback to single core agent:', routerErr);
      chosenAgents = [coreAgent];
      strategy = 'single';
      planReasoning = 'Routed directly to CREO Core.';
    }
  }

  emit({
    type: 'plan',
    strategy,
    reasoning: planReasoning,
    agentSlugs: chosenAgents.map((a) => a.slug),
  });

  let savedCount = 0;
  let runSeq = Date.now();

  async function executeSingleAgent(
    agent: AgentDTO,
    inputPrompt: string,
    execMode: 'single' | 'sequential' | 'parallel',
    streamToClient: boolean
  ): Promise<{ agent: AgentDTO; text: string }> {
    const runId = ++runSeq;
    emit({
      type: 'agent_start',
      agentId: agent.id,
      agentName: agent.name,
      agentSlug: agent.slug,
      roleTitle: agent.roleTitle,
      runId,
      mode: execMode,
    });

    const provider = getProvider((agent.provider as ProviderId) || 'gemini');
    const taskComplexity = classifyTaskComplexity(prompt, {
      hasLiveContext: hasLiveIntegrationData,
      isMultiAgent: execMode !== 'single' || strategy !== 'single',
    });
    const isGemini = !agent.provider || agent.provider === 'gemini';
    let effectiveModelId = agent.modelId;
    let effectiveThinkingLevel: ThinkingLevel = (agent.thinkingLevel as ThinkingLevel) || 'medium';

    if (isGemini) {
      if (taskComplexity === 'deep') {
        effectiveModelId = 'gemini-helium';
        effectiveThinkingLevel = 'high';
      } else if (taskComplexity === 'quick' || voiceMode) {
        effectiveModelId = 'gemini-3.5-flash-lite';
        effectiveThinkingLevel = 'minimal';
      }
    }

    const meetupSuffix = meetupContext
      ? `\n\nLIVE GROUP VOICE MEETUP: You are in a live voice roundtable with the user${
          meetupContext.otherAgents?.length
            ? ` and these AI teammates: ${meetupContext.otherAgents.slice(0, 12).join(', ')}`
            : ''
        }.${meetupContext.topic ? ` Topic: "${meetupContext.topic}".` : ''}${
          meetupContext.previousSpeaker && meetupContext.previousPoint
            ? ` ${meetupContext.previousSpeaker} just said: "${meetupContext.previousPoint.slice(0, 320)}". React briefly and add your unique specialist angle without repeating them.`
            : ''
        }${
          taskComplexity === 'deep'
            ? ' This is a real work task—give a sharp, thorough, high-value answer (3 to 5 crisp sentences or concrete action steps, plain text without heavy markdown).'
            : ' Speak in 1 to 2 short, crisp, human sentences (under 30 words). No markdown or bullet lists.'
        }`
      : '';
    const voiceStyleSuffix =
      voiceMode && !meetupContext
        ? taskComplexity === 'deep'
          ? '\n\nLIVE VOICE CALL (DEEP WORK MODE): Give a sharp, accurate, high-value spoken answer with concrete specifics and next steps (up to 4 to 6 crisp natural sentences). Avoid markdown symbols or robotic filler.'
          : '\n\nLIVE VOICE CALL STYLE: Respond like a warm, sharp real person on a phone call. Use 1 to 2 short, natural spoken sentences (under 30 words). Use contractions. Never use markdown, bullet lists, headings, emojis, or robotic filler. Jump straight into the answer.'
        : '';
    const tamilSuffix = replyInTamil ? `\n\n${getTamilSystemDirective(voiceMode)}` : '';
    const systemInstruction = `${agent.systemInstruction}\n\n${contextBlock}\n\nSafety guardrail: You must never claim to have sent emails, deleted tasks, or modified external calendars directly. Always present drafts or plans for human approval.${voiceStyleSuffix}${meetupSuffix}${tamilSuffix}`;

    try {
      const response = streamToClient
        ? await provider.streamText(
            {
              modelId: effectiveModelId,
              systemInstruction,
              input: inputPrompt,
              history,
              thinkingLevel: effectiveThinkingLevel,
            },
            (chunk) => {
              emit({ type: 'agent_delta', agentId: agent.id, runId, text: chunk });
            }
          )
        : await provider.generateText({
            modelId: effectiveModelId,
            systemInstruction,
            input: inputPrompt,
            history,
            thinkingLevel: effectiveThinkingLevel,
          });

      const totalTokens = response.inputTokens + response.outputTokens;
      savedCount += 1;

      emit({
        type: 'agent_done',
        agentId: agent.id,
        agentName: agent.name,
        runId,
        latencyMs: response.latencyMs,
        totalTokens,
        inputTokens: response.inputTokens,
        outputTokens: response.outputTokens,
        executionMode: execMode,
        content: response.text,
        modelId: response.modelId,
      });

      return { agent, text: response.text };
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Agent execution failed';
      emit({ type: 'agent_error', agentId: agent.id, agentName: agent.name, runId, error: errorMsg });
      throw err;
    }
  }

  try {
    if (strategy === 'single') {
      await executeSingleAgent(chosenAgents[0], prompt, 'single', true);
    } else if (strategy === 'sequential') {
      let priorSummary = '';
      for (let i = 0; i < chosenAgents.length; i++) {
        const agent = chosenAgents[i];
        const stepPrompt =
          i === 0
            ? prompt
            : `Original user request:\n${prompt}\n\nPrior agent output (${chosenAgents[i - 1].name}):\n${priorSummary}\n\nBuild upon this output from your perspective as ${agent.roleTitle}. Do not repeat verbatim—add concrete value.`;
        const result = await executeSingleAgent(agent, stepPrompt, 'sequential', true);
        priorSummary = result.text;
      }
    } else {
      const settled = await Promise.allSettled(
        chosenAgents.map((agent) => executeSingleAgent(agent, prompt, 'parallel', false))
      );
      const successes = settled
        .filter((r): r is PromiseFulfilledResult<{ agent: AgentDTO; text: string }> => r.status === 'fulfilled')
        .map((r) => r.value);
      if (successes.length === 0) {
        emit({ type: 'error', message: 'All specialist agents failed to respond.' });
        return;
      }
      if (successes.length > 1) {
        const synthesisPrompt = `User request:\n${prompt}\n\nSpecialist inputs received in parallel:\n\n${successes
          .map((s) => `### ${s.agent.name} (${s.agent.roleTitle})\n${s.text}`)
          .join('\n\n')}\n\nSynthesize these viewpoints into one concise, unified executive recommendation with clear next actions.`;
        await executeSingleAgent(coreAgent, synthesisPrompt, 'sequential', true);
      }
    }
    emit({ type: 'done', messagesSaved: savedCount });
  } catch (err) {
    emit({ type: 'error', message: err instanceof Error ? err.message : 'Orchestration failed' });
  }
}
