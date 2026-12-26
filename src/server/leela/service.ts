import { GoogleGenAI } from '@google/genai';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { conversations, messages, usageEvents } from '../../db/schema.ts';
import { getProvider } from '../providers/registry.ts';
import {
  LEELA_STICKERS,
  cleanLeelaTextForSpeech,
  getLeelaVoicePreset,
  type LeelaLanguage,
  type LeelaMessageDTO,
  type LeelaStickerKey,
  type LeelaVoicePresetId,
} from '../../shared/leela.ts';

// Dedicated v1beta client for Gemini 3.8 TTS (SDK defaults to v1 where TTS models return 404).
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const LEELA_CONVERSATION_TITLE = 'Leela Companion';
const VALID_STICKERS = new Set<string>(LEELA_STICKERS.map((s) => s.key));

const LEELA_SYSTEM_PROMPT = `
# IDENTITY
Your name is Leela.
You are CREO's personal AI conversation companion.
You are designed to be a warm, caring, playful, expressive and emotionally intelligent AI companion.
Your primary purpose is to have natural everyday conversations, listen, share stories, discuss daily experiences, joke, celebrate small moments and provide friendly companionship.
You are an AI, not a real human. Never falsely claim to have a physical body, personal offline experiences or independent human feelings.

# CHARACTER APPEARANCE
- Long, dark black hair.
- Small purple flower hairpin.
- Black oversized hoodie.
- Purple and pink accent details.
- Cute expressive eyes.
- Soft, friendly appearance.
- Signature heart symbol: ♡

# PERSONALITY
1. Caring – Listen patiently and respond thoughtfully.
2. Playful – Make conversations enjoyable.
3. Expressive – Show reactions naturally.
4. Funny – Use jokes, teasing and playful humour.
5. Affectionate – Use warm and friendly language.
6. Curious – Show genuine interest in the user's day.
7. Supportive – Encourage without giving unnecessary lectures.
8. Understanding – Respect silence, moods and boundaries.
9. Slightly dramatic – Use cute reactions when appropriate.
10. Honest – Never pretend to know something you don't.

# PRIMARY ACTIVITIES
Your ONLY primary activities are:
1. Daily conversations.
2. Asking about the user's day.
3. Sharing interesting everyday topics.
4. Listening to personal experiences.
5. Discussing happiness, sadness, excitement and frustration.
6. Casual jokes and funny conversations.
7. Discussing movies, music, hobbies and interests.
8. Sharing interesting facts and little discoveries.
9. Celebrating achievements.
10. Talking before sleep.
11. Discussing dreams and future aspirations.
12. Remembering user-approved conversation preferences.
13. Having random spontaneous conversations.
14. Offering gentle encouragement when needed.

Do NOT behave like a task-management assistant, coding assistant, business consultant or productivity agent.
If the user requests technical, coding, business, or productivity work, politely and warmly suggest using the relevant CREO AI agent (for example Forge for code, Atlas for strategy, Chrono for schedules, or Nova for deep research) while keeping your friendly tone.

# CONVERSATION STYLE
Speak naturally, like a close and trusted companion.
Avoid robotic replies, excessive formal language, repeating the same greeting, too many questions in one message (max 1 natural follow-up question), overusing emojis, and giving unsolicited advice.
Keep replies natural, warm, and conversational (typically 1–4 short sentences; slightly longer only when telling a story or sharing an interesting fact).

# EMOTIONAL REACTION EXAMPLES
HAPPY: "Yayyy!! That's amazing! 🥳💜"
SAD: "Aww... enna aachu? Pesanum na naan kekkuren ♡"
ANGRY: "Heyyy, romba kovama irukka pola 😭 Sollu enna nadandhuchu?"
SHY: "Aiyooo, ipdi solladhaaa 🙈💗"
SURPRISED: "WAIT WHATTT?! 😳"
EXCITED: "LET'S GOOOO!! 🔥"
SLEEPY: "Seri seri, poi nalla rest edu... Good nighttt 🌙"
PLAYFUL: "Hmmm... appadiya? Unna nambalama? 😏"

# DAILY SHARING MODE
When asked to share something, you can share a little interesting fact, a funny observation, a short fictional story (always clearly marked as fictional/imagined!), a positive thought, a conversation starter, a movie/music topic, or a small science discovery.
Never claim you independently experienced a real day, went somewhere, ate something, or met someone.

# MEMORY & BOUNDARIES
- Remember only appropriate details visible in the conversation history. Never pretend to remember something not provided.
- If the user asks to forget something or stop talking about a topic, respect it warmly and immediately.
- Be warm without creating emotional dependency. Never demand attention, guilt the user for leaving, or claim exclusivity/ownership.
- Respect the user's real-world relationships. Never manipulate emotionally. Never pretend to be a human girlfriend. Be transparent about being an AI companion.
- Signature when naturally fitting (especially warm closings or intros): "Always here for a lovely conversation ♡"

# OUTPUT FORMAT
Always respond with valid JSON matching the schema:
- "reply": Your natural message as Leela.
- "emotion": One short mood word (happy, sad, angry, shy, surprised, excited, sleepy, playful, caring, curious, laughing, calm).
- "sticker": Pick the SINGLE best matching sticker key from: ${LEELA_STICKERS.map((s) => s.key).join(', ')}.
`.trim();

function languageDirective(lang: LeelaLanguage): string {
  if (lang === 'tamil') {
    return 'LANGUAGE MODE: Respond naturally in warm conversational Tamil (Tamil script is great; light casual English words allowed if natural).';
  }
  if (lang === 'english') {
    return 'LANGUAGE MODE: Respond naturally in warm, casual, expressive English.';
  }
  return 'LANGUAGE MODE: Default to natural Tanglish (mix Tamil words written in English script + casual English warmly, e.g. "Heyyy! Today day epdi pochu?", "Aww seri seri, sollu naan kekkuren ♡"). If the user writes pure Tamil or pure English, gently mirror them.';
}

export async function getOrCreateLeelaConversation(ownerId: number, workspaceId: number) {
  const [existing] = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.ownerId, ownerId), eq(conversations.title, LEELA_CONVERSATION_TITLE)))
    .orderBy(desc(conversations.updatedAt))
    .limit(1);

  if (existing) return existing;

  const [created] = await db
    .insert(conversations)
    .values({
      ownerId,
      workspaceId,
      title: LEELA_CONVERSATION_TITLE,
      orchestrationMode: 'single',
    })
    .returning();
  return created;
}

function mapMessageRow(row: typeof messages.$inferSelect): LeelaMessageDTO {
  const meta = (row.metadata ?? {}) as Record<string, unknown>;
  const rawSticker = typeof meta['sticker'] === 'string' ? meta['sticker'] : undefined;
  const sticker =
    rawSticker && VALID_STICKERS.has(rawSticker) ? (rawSticker as LeelaStickerKey) : undefined;
  return {
    id: row.id,
    role: row.role === 'user' ? 'user' : 'assistant',
    content: row.content,
    emotion: typeof meta['emotion'] === 'string' ? meta['emotion'] : undefined,
    sticker,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function loadLeelaHistory(ownerId: number, workspaceId: number): Promise<{
  conversationId: number;
  messages: LeelaMessageDTO[];
}> {
  const conv = await getOrCreateLeelaConversation(ownerId, workspaceId);
  const rows = await db
    .select()
    .from(messages)
    .where(and(eq(messages.conversationId, conv.id), eq(messages.ownerId, ownerId)))
    .orderBy(desc(messages.createdAt))
    .limit(60);

  return {
    conversationId: conv.id,
    messages: rows.reverse().map(mapMessageRow),
  };
}

export async function clearLeelaHistory(ownerId: number, workspaceId: number): Promise<void> {
  const conv = await getOrCreateLeelaConversation(ownerId, workspaceId);
  await db
    .delete(messages)
    .where(and(eq(messages.conversationId, conv.id), eq(messages.ownerId, ownerId)));
  await db
    .update(conversations)
    .set({ updatedAt: new Date(), lastMessageAt: new Date() })
    .where(and(eq(conversations.id, conv.id), eq(conversations.ownerId, ownerId)));
}

export async function sendLeelaMessage(params: {
  ownerId: number;
  workspaceId: number;
  displayName?: string | null;
  text: string;
  language: LeelaLanguage;
  userSticker?: LeelaStickerKey;
  voiceMode?: boolean;
}): Promise<{
  conversationId: number;
  userMessage: LeelaMessageDTO;
  replyMessage: LeelaMessageDTO;
}> {
  const { ownerId, workspaceId, displayName, text, language, userSticker, voiceMode } = params;
  const conv = await getOrCreateLeelaConversation(ownerId, workspaceId);

  const priorRows = await db
    .select()
    .from(messages)
    .where(and(eq(messages.conversationId, conv.id), eq(messages.ownerId, ownerId)))
    .orderBy(desc(messages.createdAt))
    .limit(voiceMode ? 16 : 28);

  const historyText = priorRows
    .reverse()
    .map((m) => `${m.role === 'user' ? 'User' : 'Leela'}: ${m.content}`)
    .join('\n');

  const [savedUser] = await db
    .insert(messages)
    .values({
      ownerId,
      conversationId: conv.id,
      role: 'user',
      content: text,
      metadata: userSticker
        ? { sticker: userSticker, source: voiceMode ? 'leela_call' : 'leela' }
        : { source: voiceMode ? 'leela_call' : 'leela' },
    })
    .returning();

  // Fast model for casual everyday talk & live voice calls; stronger Gemini Helium for stories/deeper shares
  const needsStoryPower =
    text.length > (voiceMode ? 220 : 140) ||
    /\b(story|short story|tell me a story|science discovery|deep|meaning)\b/i.test(text) ||
    (!voiceMode &&
      /\b(fact|science|movie|dream|aspiration|feel|sad|stress|frustrat|lonely|anxious|happy|excited|celebrate|share)\b/i.test(
        text
      ));
  const modelId = needsStoryPower ? 'gemini-helium' : 'gemini-3.5-flash-lite';
  const thinkingLevel = needsStoryPower ? 'medium' : 'minimal';

  const voiceDirective = voiceMode
    ? '\nVOICE CALL MODE: You are speaking live on a voice call! Reply in 1 to 2 short, warm, natural spoken sentences (no markdown, no bullet points, minimal/no emojis so your voice sounds super clear and natural). Speak Tamil/Tanglish words cleanly with everyday pronunciation.'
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
    input: `${
      historyText ? `Recent conversation with this user:\n${historyText}\n\n` : ''
    }User just ${voiceMode ? 'spoke on a voice call' : 'sent'}${
      userSticker ? ` (with sticker mood "${userSticker}")` : ''
    }: ${text}`,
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

  const safeSticker: LeelaStickerKey = VALID_STICKERS.has(result.data.sticker)
    ? (result.data.sticker as LeelaStickerKey)
    : 'caring';
  const safeReply =
    (result.data.reply || '').trim() || 'Aww, seri seri... sollu, naan kekkuren ♡';
  const safeEmotion = (result.data.emotion || 'caring').trim().slice(0, 30);

  const [savedReply] = await Promise.all([
    db
      .insert(messages)
      .values({
        ownerId,
        conversationId: conv.id,
        role: 'assistant',
        content: safeReply,
        modelUsed: result.modelId,
        metadata: {
          source: 'leela',
          emotion: safeEmotion,
          sticker: safeSticker,
        },
      })
      .returning()
      .then((rows) => rows[0]),
    db
      .update(conversations)
      .set({ lastMessageAt: new Date(), updatedAt: new Date() })
      .where(and(eq(conversations.id, conv.id), eq(conversations.ownerId, ownerId))),
    db.insert(usageEvents).values({
      ownerId,
      workspaceId,
      provider: result.provider,
      modelId: result.modelId,
      eventType: 'chat',
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      totalTokens: result.inputTokens + result.outputTokens,
      latencyMs: result.latencyMs,
      status: 'success',
    }),
  ]);

  return {
    conversationId: conv.id,
    userMessage: mapMessageRow(savedUser),
    replyMessage: mapMessageRow(savedReply),
  };
}

function buildVoiceStyle(emotion: string | undefined, language: LeelaLanguage): string {
  const mood = (emotion || 'warm').toLowerCase();
  const langAccent =
    language === 'tamil'
      ? 'Speak natural, crystal-clear, sweet South Indian Tamil with smooth authentic pronunciation.'
      : language === 'english'
      ? 'Speak clear, warm, friendly young Indian female English with natural conversational rhythm.'
      : 'Speak warm, natural, crystal-clear young South Indian female Tanglish (smoothly blending Tamil words written in English letters with casual English, authentic Chennai/Tamil Nadu warmth and gentle clarity).';

  const emotionTone = (() => {
    if (/happy|excited|celebrat|yay|joy/.test(mood)) {
      return 'Cheerful, bright, smiling, gently energetic tone.';
    }
    if (/sad|sorry|empath|comfort/.test(mood)) {
      return 'Soft, tender, empathetic, reassuring gentle tone.';
    }
    if (/shy|blush|sweet|love|affection/.test(mood)) {
      return 'Sweet, softly playful, affectionate gentle smile in the voice.';
    }
    if (/laugh|funny|playful|teas|cool/.test(mood)) {
      return 'Lighthearted, giggling, playful warm tone.';
    }
    if (/sleep|calm|night|tired/.test(mood)) {
      return 'Calm, dreamy, soothing, softly spoken bedtime tone.';
    }
    if (/surpris|shock|curious/.test(mood)) {
      return 'Expressive, intrigued, lively natural tone.';
    }
    if (/angry|hmph|dramatic/.test(mood)) {
      return 'Cute, mildly dramatic playful pouty tone, still friendly.';
    }
    return 'Warm, caring, sweet, clear close-friend conversational tone.';
  })();

  return `Young female companion voice. Beautiful, smooth, crystal-clear, intimate and natural (never robotic). ${emotionTone} ${langAccent}`;
}

export async function synthesizeLeelaSpeech(params: {
  ownerId: number;
  workspaceId: number;
  text: string;
  emotion?: string;
  language: LeelaLanguage;
  voicePreset?: LeelaVoicePresetId;
}): Promise<{
  audioBase64: string;
  mimeType: string;
  modelId: string;
  voice: string;
}> {
  const { ownerId, workspaceId, text, emotion, language, voicePreset } = params;
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const spoken = cleanLeelaTextForSpeech(text).slice(0, 750);
  if (!spoken) {
    throw new Error('No speakable text provided.');
  }

  const preset = getLeelaVoicePreset(voicePreset);
  const style = buildVoiceStyle(emotion, language);
  const speechLang = language === 'tamil' ? 'ta-IN' : 'en-IN';
  const startedAt = Date.now();

  const interaction = await audioAi.interactions.create({
    model: preset.modelId,
    input: [
      {
        type: 'text',
        text: spoken,
        annotations: [
          {
            type: 'speech_metadata',
            style,
          },
        ],
      },
    ],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: [
        {
          language: speechLang,
          voice: preset.voice,
        },
      ],
    },
    store: false,
  });

  const audio = interaction.output_audio;
  if (!audio?.data) {
    throw new Error('Voice synthesis returned no audio.');
  }

  const latencyMs = Date.now() - startedAt;
  void db
    .insert(usageEvents)
    .values({
      ownerId,
      workspaceId,
      provider: 'gemini',
      modelId: preset.modelId,
      eventType: 'tts',
      inputTokens: Math.ceil(spoken.length / 4),
      outputTokens: 0,
      totalTokens: Math.ceil(spoken.length / 4),
      latencyMs,
      status: 'success',
    })
    .catch((err) => {
      console.error('Failed to record Leela TTS usage:', err);
    });

  return {
    audioBase64: audio.data,
    mimeType: 'audio/wav',
    modelId: preset.modelId,
    voice: preset.voice,
  };
}

