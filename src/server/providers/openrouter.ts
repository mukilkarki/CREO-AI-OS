import type { ModelCatalogItem } from '../../shared/types.ts';
import {
  estimateTokens,
  type AIModelProvider,
  type GenerateJsonRequest,
  type GenerateTextRequest,
  type GenerateTextResponse,
} from './types.ts';

// Strictly allow only explicitly configured free-tier OpenRouter models unless user opts in on server.
const FREE_OPENROUTER_MODELS = [
  'meta-llama/llama-3.3-70b-instruct:free',
  'google/gemma-2-9b-it:free',
];

export class OpenRouterProvider implements AIModelProvider {
  readonly id = 'openrouter' as const;

  isConfigured(): boolean {
    return Boolean(process.env['OPENROUTER_API_KEY']?.trim());
  }

  listModels(): ModelCatalogItem[] {
    const available = this.isConfigured();
    return FREE_OPENROUTER_MODELS.map((id) => ({
      id,
      provider: 'openrouter',
      label: id.split('/')[1]?.replace(':free', ' (Free)') ?? id,
      tier: 'optional_byok',
      available,
      description: available
        ? 'Connected via server-side OPENROUTER_API_KEY (free model route).'
        : 'Requires OPENROUTER_API_KEY in server environment secrets.',
      supportsThinking: false,
    }));
  }

  private getApiKey(): string {
    const key = process.env['OPENROUTER_API_KEY']?.trim();
    if (!key) {
      throw new Error(
        'OpenRouter is not configured. Add OPENROUTER_API_KEY to server environment secrets or switch this agent to Gemini Helium.'
      );
    }
    return key;
  }

  async generateText(req: GenerateTextRequest): Promise<GenerateTextResponse> {
    const apiKey = this.getApiKey();
    const started = Date.now();
    const messages = [
      { role: 'system', content: req.systemInstruction },
      ...(req.history ?? []).slice(-10),
      { role: 'user', content: req.input },
    ];

    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': process.env['APP_URL'] || 'https://creo-ai-os.local',
        'X-Title': 'CREO AI OS',
      },
      body: JSON.stringify({
        model: req.modelId,
        messages,
      }),
    });

    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`OpenRouter request failed (${res.status}): ${errBody.slice(0, 200)}`);
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const text = json.choices?.[0]?.message?.content ?? '';
    return {
      text,
      modelId: req.modelId,
      provider: 'openrouter',
      inputTokens: json.usage?.prompt_tokens ?? estimateTokens(req.systemInstruction + req.input),
      outputTokens: json.usage?.completion_tokens ?? estimateTokens(text),
      latencyMs: Date.now() - started,
    };
  }

  async streamText(
    req: GenerateTextRequest,
    onDelta: (chunk: string) => void
  ): Promise<GenerateTextResponse> {
    const result = await this.generateText(req);
    if (result.text) {
      onDelta(result.text);
    }
    return result;
  }

  async generateJson<T>(req: GenerateJsonRequest<Record<string, unknown>>) {
    const res = await this.generateText({
      modelId: req.modelId,
      systemInstruction: `${req.systemInstruction}\nRespond strictly with valid JSON matching the requested schema.`,
      input: req.input,
    });
    const cleaned = res.text.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
    const data = JSON.parse(cleaned) as T;
    return {
      data,
      modelId: res.modelId,
      provider: 'openrouter' as const,
      inputTokens: res.inputTokens,
      outputTokens: res.outputTokens,
      latencyMs: res.latencyMs,
    };
  }
}
