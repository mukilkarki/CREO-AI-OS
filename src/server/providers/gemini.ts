import { GoogleGenAI } from '@google/genai';
import type { ModelCatalogItem, ThinkingLevel } from '../../shared/types.ts';
import {
  estimateTokens,
  type AIModelProvider,
  type GenerateJsonRequest,
  type GenerateTextRequest,
  type GenerateTextResponse,
} from './types.ts';

let client: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY']?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets. Please check Settings > Secrets.');
  }
  if (!client) {
    client = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return client;
}

const GEMINI_FREE_SAFE_MODELS = new Set(['gemini-helium', 'gemini-3.5-flash-lite']);

function resolveModel(modelId: string): string {
  if (GEMINI_FREE_SAFE_MODELS.has(modelId)) return modelId;
  // Never silently switch to paid models; enforce configured free-tier default
  return 'gemini-helium';
}

function normalizeThinkingLevel(modelId: string, level?: ThinkingLevel): ThinkingLevel | undefined {
  if (!level) return undefined;
  if (modelId === 'gemini-3.5-flash-lite') return 'minimal';
  return level;
}

function buildConversationInput(req: GenerateTextRequest): string {
  if (!req.history || req.history.length === 0) {
    return req.input;
  }
  const transcript = req.history
    .slice(-40)
    .map((t) => `${t.role === 'user' ? 'User' : 'Assistant'}: ${t.content}`)
    .join('\n\n');
  return `Conversation history:\n${transcript}\n\nCurrent user request:\n${req.input}`;
}

function mapGeminiError(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED') || message.includes('403')) {
    return new Error('AI provider authorization failed. Verify GEMINI_API_KEY in Settings > Secrets.');
  }
  if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
    return new Error('AI provider rate limit reached. Please wait a moment and try again.');
  }
  return new Error(`AI provider error: ${message}`);
}

export class GeminiProvider implements AIModelProvider {
  readonly id = 'gemini' as const;

  isConfigured(): boolean {
    return Boolean(process.env['GEMINI_API_KEY']?.trim());
  }

  listModels(): ModelCatalogItem[] {
    const available = this.isConfigured();
    return [
      {
        id: 'gemini-helium',
        provider: 'gemini',
        label: 'Gemini Helium',
        tier: 'free_default',
        available,
        description: 'Fast, capable default model for orchestration, planning, analysis, and multi-agent turns.',
        supportsThinking: true,
      },
      {
        id: 'gemini-3.5-flash-lite',
        provider: 'gemini',
        label: 'Gemini Flash Lite',
        tier: 'free_default',
        available,
        description: 'Ultra-low-latency model for quick classification, memory extraction, and short replies.',
        supportsThinking: false,
      },
    ];
  }

  async generateText(req: GenerateTextRequest): Promise<GenerateTextResponse> {
    const ai = getGeminiClient();
    const model = resolveModel(req.modelId);
    const thinkingLevel = normalizeThinkingLevel(model, req.thinkingLevel);
    const promptInput = buildConversationInput(req);
    const started = Date.now();

    try {
      const interaction = await ai.interactions.create({
        model,
        input: promptInput,
        system_instruction: req.systemInstruction,
        generation_config: thinkingLevel ? { thinking_level: thinkingLevel } : undefined,
        store: false,
      });

      const text = interaction.output_text ?? '';
      return {
        text,
        modelId: model,
        provider: 'gemini',
        interactionId: interaction.id,
        inputTokens: estimateTokens(req.systemInstruction + promptInput),
        outputTokens: estimateTokens(text),
        latencyMs: Date.now() - started,
      };
    } catch (error) {
      throw mapGeminiError(error);
    }
  }

  async streamText(
    req: GenerateTextRequest,
    onDelta: (chunk: string) => void
  ): Promise<GenerateTextResponse> {
    const ai = getGeminiClient();
    const model = resolveModel(req.modelId);
    const thinkingLevel = normalizeThinkingLevel(model, req.thinkingLevel);
    const promptInput = buildConversationInput(req);
    const started = Date.now();

    try {
      const stream = await ai.interactions.create({
        model,
        input: promptInput,
        system_instruction: req.systemInstruction,
        generation_config: thinkingLevel ? { thinking_level: thinkingLevel } : undefined,
        stream: true,
        store: false,
      });

      let fullText = '';
      let interactionId: string | undefined;

      for await (const event of stream) {
        if (event.event_type === 'interaction.created' || event.event_type === 'interaction.completed') {
          if (event.interaction?.id) {
            interactionId = event.interaction.id;
          }
        } else if (
          event.event_type === 'step.delta' &&
          event.delta?.type === 'text' &&
          event.delta.text
        ) {
          fullText += event.delta.text;
          onDelta(event.delta.text);
        }
      }

      if (!fullText) {
        // Guard against unexpected empty stream payloads by running a standard non-stream interaction
        const fallback = await ai.interactions.create({
          model,
          input: promptInput,
          system_instruction: req.systemInstruction,
          generation_config: thinkingLevel ? { thinking_level: thinkingLevel } : undefined,
          store: false,
        });
        fullText = fallback.output_text ?? '';
        interactionId = fallback.id ?? interactionId;
        if (fullText) {
          onDelta(fullText);
        }
      }

      return {
        text: fullText,
        modelId: model,
        provider: 'gemini',
        interactionId,
        inputTokens: estimateTokens(req.systemInstruction + promptInput),
        outputTokens: estimateTokens(fullText),
        latencyMs: Date.now() - started,
      };
    } catch (error) {
      throw mapGeminiError(error);
    }
  }

  async generateJson<T>(req: GenerateJsonRequest<Record<string, unknown>>): Promise<{
    data: T;
    modelId: string;
    provider: 'gemini';
    inputTokens: number;
    outputTokens: number;
    latencyMs: number;
  }> {
    const ai = getGeminiClient();
    const model = resolveModel(req.modelId);
    const thinkingLevel = normalizeThinkingLevel(model, req.thinkingLevel);
    const started = Date.now();

    try {
      const interaction = await ai.interactions.create({
        model,
        input: req.input,
        system_instruction: req.systemInstruction,
        generation_config: thinkingLevel ? { thinking_level: thinkingLevel } : undefined,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: req.schema,
        },
        store: false,
      });

      const raw = (interaction.output_text ?? '{}').trim();
      const parsed = JSON.parse(raw) as T;
      return {
        data: parsed,
        modelId: model,
        provider: 'gemini',
        inputTokens: estimateTokens(req.systemInstruction + req.input),
        outputTokens: estimateTokens(raw),
        latencyMs: Date.now() - started,
      };
    } catch (error) {
      throw mapGeminiError(error);
    }
  }
}
