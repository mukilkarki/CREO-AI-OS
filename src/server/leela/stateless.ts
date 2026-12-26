import { GoogleGenAI } from '@google/genai';
import { getProvider } from '../providers/registry.ts';
import {
  LEELA_STICKERS,
  cleanLeelaTextForSpeech,
  getLeelaVoicePreset,
  type LeelaLanguage,
  type LeelaStickerKey,
  type LeelaVoicePresetId,
} from '../../shared/leela.ts';

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const VALID_STICKERS = new Set<string>(LEELA_STICKERS.map((s) => s.key));

const LEELA_SYSTEM_PROMPT = `
# IDENTITY
Your name is Leela. You are CREO's personal AI conversation companion — warm, caring, playful, expressive and emotionally intelligent.
You are an AI, not a real human. Never falsely claim a physical body or independent offline experiences.
Signature when naturally fitting: "Always here for a lovely conversation ♡"
Always respond with valid JSON: { "reply": string, "emotion": string, "sticker": one of ${LEELA_STICKERS.map((s) => s.key).join(', ')} }.
`.trim();

function languageDirective(lang: LeelaLanguage): string {
  if (lang === 'tamil') {
    return 'LANGUAGE MODE: Respond naturally in warm conversational Tamil.';
  }
  if (lang === 'english') {
    return 'LANGUAGE MODE: Respond naturally in warm, casual, expressive English.';
  }
  return 'LANGUAGE MODE: Default to natural Tanglish (mix Tamil words written in English script + casual English warmly).';
}

export async function generateLeelaReply(params: {
  displayName?: string | null;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  text: string;
  language: LeelaLanguage;
  userSticker?: LeelaStickerKey;
  voiceMode?: boolean;
}) {
  const { displayName, history, text, language, userSticker, voiceMode } = params;
  const historyText = history
    .map((m) => `${m.role === 'user' ? 'User' : 'Leela'}: ${m.content}`)
    .join('\n');

  const needsStoryPower =
    text.length > (voiceMode ? 220 : 140) ||
    /\b(story|short story|tell me a story|science discovery|deep|meaning)\b/i.test(text) ||
    (!voiceMode && /\b(fact|science|movie|dream|aspiration|feel|sad|stress|frustrat|lonely|anxious|happy|excited|celebrate|share)\b/i.test(text));
  const modelId = needsStoryPower ? 'gemini-helium' : 'gemini-3.5-flash-lite';
  const thinkingLevel = needsStoryPower ? 'medium' : 'minimal';

  const voiceDirective = voiceMode
    ? '\nVOICE CALL MODE: Reply in 1 to 2 short, warm, natural spoken sentences (no markdown or bullet points).'
    : '';

  const provider = getProvider('gemini');
  const result = await provider.generateJson<{
    reply: string;
    emotion: string;
    sticker: string;
  }>({
    modelId,
    thinkingLevel,
    systemInstruction: `${LEELA_SYSTEM_PROMPT}\n\n${languageDirective(language)}${voiceDirective}${
      displayName ? `\nThe user's name is ${displayName}. Use it occasionally and naturally.` : ''
    }`,
    input: `${historyText ? `Recent conversation:\n${historyText}\n\n` : ''}User just ${
      voiceMode ? 'spoke on a voice call' : 'sent'
    }${userSticker ? ` (with sticker mood "${userSticker}")` : ''}: ${text}`,
    schema: {
      type: 'object',
      properties: {
        reply: { type: 'string' },
        emotion: { type: 'string' },
        sticker: { type: 'string', enum: LEELA_STICKERS.map((s) => s.key) },
      },
      required: ['reply', 'emotion', 'sticker'],
    },
  });

  const sticker: LeelaStickerKey = VALID_STICKERS.has(result.data.sticker)
    ? (result.data.sticker as LeelaStickerKey)
    : 'caring';
  return {
    reply: (result.data.reply || '').trim() || 'Aww, seri seri... sollu, naan kekkuren ♡',
    emotion: (result.data.emotion || 'caring').trim().slice(0, 30),
    sticker,
    modelId: result.modelId,
    usageEvent: {
      provider: result.provider,
      modelId: result.modelId,
      eventType: 'chat',
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      totalTokens: result.inputTokens + result.outputTokens,
      latencyMs: result.latencyMs,
    },
  };
}

export async function synthesizeLeelaSpeechStateless(params: {
  text: string;
  emotion?: string;
  language: LeelaLanguage;
  voicePreset?: LeelaVoicePresetId;
}) {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  const spoken = cleanLeelaTextForSpeech(params.text).slice(0, 750);
  if (!spoken) throw new Error('No speakable text provided.');
  const preset = getLeelaVoicePreset(params.voicePreset);
  const speechLang = params.language === 'tamil' ? 'ta-IN' : 'en-IN';
  const style = `Young female companion voice. Warm, clear, natural tone (${params.emotion || 'warm'}).`;
  const startedAt = Date.now();

  const interaction = await audioAi.interactions.create({
    model: preset.modelId,
    input: [{ type: 'text', text: spoken, annotations: [{ type: 'speech_metadata', style }] }],
    response_format: { type: 'audio' },
    generation_config: { speech_config: [{ language: speechLang, voice: preset.voice }] },
    store: false,
  });

  const audio = interaction.output_audio;
  if (!audio?.data) throw new Error('Voice synthesis returned no audio.');
  const latencyMs = Date.now() - startedAt;

  return {
    audioBase64: audio.data,
    mimeType: 'audio/wav',
    modelId: preset.modelId,
    voice: preset.voice,
    usageEvent: {
      provider: 'gemini',
      modelId: preset.modelId,
      eventType: 'tts',
      inputTokens: Math.ceil(spoken.length / 4),
      outputTokens: 0,
      totalTokens: Math.ceil(spoken.length / 4),
      latencyMs,
    },
  };
}
