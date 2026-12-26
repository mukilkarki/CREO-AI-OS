import type { ModelCatalogItem, ProviderId, ThinkingLevel } from '../../shared/types.ts';

export interface ProviderTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface GenerateTextRequest {
  modelId: string;
  systemInstruction: string;
  input: string;
  history?: ProviderTurn[];
  thinkingLevel?: ThinkingLevel;
  timeoutMs?: number;
}

export interface GenerateTextResponse {
  text: string;
  modelId: string;
  provider: ProviderId;
  interactionId?: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
}

export interface GenerateJsonRequest<TSchema extends Record<string, unknown>> {
  modelId: string;
  systemInstruction: string;
  input: string;
  schema: TSchema;
  thinkingLevel?: ThinkingLevel;
  timeoutMs?: number;
}

export interface AIModelProvider {
  readonly id: ProviderId;
  isConfigured(): boolean;
  listModels(): ModelCatalogItem[];
  generateText(req: GenerateTextRequest): Promise<GenerateTextResponse>;
  streamText(req: GenerateTextRequest, onDelta: (chunk: string) => void): Promise<GenerateTextResponse>;
  generateJson<T>(req: GenerateJsonRequest<Record<string, unknown>>): Promise<{
    data: T;
    modelId: string;
    provider: ProviderId;
    inputTokens: number;
    outputTokens: number;
    latencyMs: number;
  }>;
}

export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}
