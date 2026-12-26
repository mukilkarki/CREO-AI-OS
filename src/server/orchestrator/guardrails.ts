export const ORCHESTRATION_LIMITS = {
  MAX_DEPTH: 2,
  MAX_AGENTS_PER_TURN: 3,
  MAX_STEP_TIMEOUT_MS: 45000,
  MIN_DAILY_LIMIT: 1000,
} as const;

export function enforceAgentBound(slugs: string[], max = ORCHESTRATION_LIMITS.MAX_AGENTS_PER_TURN): string[] {
  const unique: string[] = [];
  for (const raw of slugs) {
    const slug = raw.trim();
    if (slug && !unique.includes(slug)) {
      unique.push(slug);
    }
    if (unique.length >= max) break;
  }
  return unique;
}

export function enforceDepthBound(depth: number): void {
  if (depth > ORCHESTRATION_LIMITS.MAX_DEPTH) {
    throw new Error(
      `Orchestration depth limit exceeded (${depth} > ${ORCHESTRATION_LIMITS.MAX_DEPTH}). Recursive agent execution halted.`
    );
  }
}

export function checkTokenBudget(usedToday: number, dailyLimit: number): { allowed: boolean; remaining: number } {
  const safeLimit = Math.max(ORCHESTRATION_LIMITS.MIN_DAILY_LIMIT, dailyLimit);
  const remaining = Math.max(0, safeLimit - usedToday);
  return {
    allowed: usedToday < safeLimit,
    remaining,
  };
}

export function scoreMemoryRelevance(
  query: string,
  text: string,
  isPinned: boolean,
  memoryScope: string,
  workspaceMode: string
): number {
  let score = isPinned ? 5 : 0;
  if (memoryScope === 'universal') score += 2;
  if (memoryScope === workspaceMode) score += 2;

  const tokens = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);
  if (tokens.length === 0) return score;

  const haystack = text.toLowerCase();
  const seen = new Set<string>();
  for (const token of tokens) {
    if (seen.has(token)) continue;
    seen.add(token);
    if (haystack.includes(token)) {
      score += 3;
    }
  }
  return score;
}

export type ApprovalActionType =
  | 'send_email'
  | 'create_calendar_event'
  | 'update_calendar_event'
  | 'delete_task'
  | 'external_action';

export function classifyActionRisk(actionType: ApprovalActionType): 'low' | 'medium' | 'high' {
  if (actionType === 'send_email' || actionType === 'delete_task') return 'high';
  if (actionType === 'create_calendar_event' || actionType === 'update_calendar_event') return 'medium';
  return 'medium';
}

export function sanitizeCsvCell(value: unknown): string {
  return String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
}

export type TaskComplexity = 'quick' | 'standard' | 'deep';

const SIMPLE_TALK_PATTERN =
  /^(?:hi|hey|hello|yo|sup|hiya|good\s+(?:morning|afternoon|evening|night)|how\s+are\s+you|what'?s\s+up|thanks?|thank\s+you|thx|ok|okay|cool|nice|great|awesome|got\s+it|sounds\s+good|sure|yes|yeah|yep|no|nope|nah|bye|goodbye|see\s+ya|cheers|welcome|who\s+are\s+you|what\s+can\s+you\s+do|introduce\s+yourself|say\s+hi|tell\s+me\s+a\s+joke|ping|test|testing|are\s+you\s+there|can\s+you\s+hear\s+me)[\s!.?,]*$/i;

const DEEP_WORK_PATTERN =
  /\b(analy[sz]e|analysis|architect|architecture|audit|benchmark|build|code|compare|comparison|comprehensive|debug|deep\s+dive|design|detailed|diagnos|draft\s+(?:a|an|the)?\s*(?:full|complete|detailed|email|report|proposal|contract|plan|doc)|essay|evaluate|explain\s+in\s+detail|financial|forecast|framework|implement|in-depth|investigate|math|optimize|plan\s+(?:a|my|our)|portfolio|program|proposal|refactor|report|research|review|roadmap|schema|security|script|solve|sql|step-by-step|strateg|study|summari[sz]e|synthesis|synthesize|thesis|troubleshoot|workflow|write\s+(?:a|an|the)?\s*(?:code|function|app|component|report|proposal|essay|article|blog|email|script|plan|spec))\b/i;

/**
 * Classifies a prompt so simple talk replies instantaneously (Flash Lite + minimal thinking)
 * while real work/complex tasks automatically use the strongest model (Helium + high thinking).
 */
export function classifyTaskComplexity(
  prompt: string,
  options?: { hasLiveContext?: boolean; isMultiAgent?: boolean }
): TaskComplexity {
  const clean = prompt.trim();
  const words = clean.split(/\s+/).filter(Boolean);

  if (options?.isMultiAgent) return 'deep';
  if (SIMPLE_TALK_PATTERN.test(clean)) return 'quick';

  if (
    clean.length > 220 ||
    words.length >= 32 ||
    DEEP_WORK_PATTERN.test(clean) ||
    clean.includes('```') ||
    options?.hasLiveContext
  ) {
    return 'deep';
  }

  // Short casual questions / talk without deep work verbs stay instant
  if (words.length <= 10 && clean.length <= 70) {
    return 'quick';
  }

  return 'standard';
}
