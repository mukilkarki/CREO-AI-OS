import type { LaunchTarget } from './appLauncher.ts';

export type LeelaStickerKey =
  | 'intro'
  | 'thumbsup'
  | 'caring'
  | 'bored'
  | 'surprised'
  | 'angry'
  | 'cool'
  | 'love'
  | 'laughing'
  | 'sleepy'
  | 'shy'
  | 'thankyou'
  | 'boba'
  | 'curious'
  | 'you'
  | 'missyou'
  | 'peeking'
  | 'nya'
  | 'hmph'
  | 'sorry'
  | 'excited'
  | 'goodnight'
  | 'coffee'
  | 'kiss';

export type LeelaLanguage = 'tanglish' | 'tamil' | 'english';

export interface LeelaStickerDef {
  key: LeelaStickerKey;
  label: string;
  src: string;
  hint: string;
}

export const LEELA_STICKERS: readonly LeelaStickerDef[] = [
  { key: 'intro', label: "I'm Leela", src: '/assets/leela/intro.png', hint: 'Hi! I am Leela ♡' },
  { key: 'caring', label: 'Caring', src: '/assets/leela/caring.png', hint: 'Sending a warm hug!' },
  { key: 'excited', label: 'Yay!!', src: '/assets/leela/excited.png', hint: 'Yayyy!!' },
  { key: 'laughing', label: 'Haha!', src: '/assets/leela/laughing.png', hint: 'Haha, that is funny!' },
  { key: 'love', label: 'Love', src: '/assets/leela/love.png', hint: 'Love that!' },
  { key: 'shy', label: 'Shy', src: '/assets/leela/shy.png', hint: 'Aiyooo, shy ah irukku!' },
  { key: 'surprised', label: 'Wait What?!', src: '/assets/leela/surprised.png', hint: 'WAIT WHATTT?!' },
  { key: 'angry', label: 'Kovam!', src: '/assets/leela/angry.png', hint: 'Romba kovam!' },
  { key: 'hmph', label: 'Hmph!', src: '/assets/leela/hmph.png', hint: 'Hmph!' },
  { key: 'sorry', label: 'Sorry...', src: '/assets/leela/sorry.png', hint: "I'm sorry..." },
  { key: 'sleepy', label: 'Sleepy', src: '/assets/leela/sleepy.png', hint: 'Feeling sleepy...' },
  { key: 'goodnight', label: 'Good Night', src: '/assets/leela/goodnight.png', hint: 'Good nighttt 🌙' },
  { key: 'curious', label: 'Curious?', src: '/assets/leela/curious.png', hint: 'Hmm? Tell me more!' },
  { key: 'bored', label: 'Hmm...', src: '/assets/leela/bored.png', hint: 'Konjam boring ah irukku...' },
  { key: 'cool', label: 'Playful', src: '/assets/leela/cool.png', hint: 'Ohhh appadiya? 😎' },
  { key: 'thumbsup', label: 'Nice!', src: '/assets/leela/thumbsup.png', hint: 'Super ah irukku!' },
  { key: 'thankyou', label: 'Thank you!', src: '/assets/leela/thankyou.png', hint: 'Thank you so much!' },
  { key: 'boba', label: 'Boba', src: '/assets/leela/boba.png', hint: 'Chill time!' },
  { key: 'coffee', label: 'Coffee?', src: '/assets/leela/coffee.png', hint: 'Coffee break?' },
  { key: 'you', label: 'You!', src: '/assets/leela/you.png', hint: 'You! ♥' },
  { key: 'missyou', label: 'Miss you', src: '/assets/leela/missyou.png', hint: 'Missed chatting!' },
  { key: 'peeking', label: 'Peek...', src: '/assets/leela/peeking.png', hint: 'Peeking in!' },
  { key: 'nya', label: 'Nya~', src: '/assets/leela/nya.png', hint: 'Nya~' },
  { key: 'kiss', label: 'Hearts', src: '/assets/leela/kiss.png', hint: 'Lots of good vibes ♡' },
] as const;

export const LEELA_STICKER_MAP = new Map<string, LeelaStickerDef>(
  LEELA_STICKERS.map((s) => [s.key, s])
);

export function getLeelaSticker(key?: string | null): LeelaStickerDef {
  return LEELA_STICKER_MAP.get(key || '') ?? LEELA_STICKERS[0];
}

export interface LeelaSharingPrompt {
  id: string;
  label: string;
  sticker: LeelaStickerKey;
  prompt: string;
}

export const LEELA_SHARING_PROMPTS: readonly LeelaSharingPrompt[] = [
  {
    id: 'day',
    label: 'About my day',
    sticker: 'curious',
    prompt: 'Hey Leela, en day epdi pochu nu kekkuriya? Pesalam!',
  },
  {
    id: 'fact',
    label: 'Fun fact',
    sticker: 'excited',
    prompt: 'Leela, share a super interesting little fact or science discovery!',
  },
  {
    id: 'story',
    label: 'Short story',
    sticker: 'caring',
    prompt: 'Leela, tell me a cozy short fictional story to brighten my mood!',
  },
  {
    id: 'joke',
    label: 'Make me laugh',
    sticker: 'laughing',
    prompt: 'Leela, tell me a funny observation or cute joke!',
  },
  {
    id: 'media',
    label: 'Movie / Music',
    sticker: 'coffee',
    prompt: 'Leela, suggest a fun movie or music topic we can chat about!',
  },
  {
    id: 'sleep',
    label: 'Before sleep',
    sticker: 'goodnight',
    prompt: 'Leela, konjam sleep varudhu... calm ah night chat pannalam.',
  },
];

export interface LeelaMessageDTO {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  emotion?: string;
  sticker?: LeelaStickerKey;
  launchTarget?: LaunchTarget;
  createdAt: string;
}

export type LeelaVoicePresetId = 'sweet' | 'warm' | 'expressive';

export interface LeelaVoicePreset {
  id: LeelaVoicePresetId;
  label: string;
  description: string;
  voice: string;
  modelId: 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts';
}

export const LEELA_VOICE_PRESETS: readonly LeelaVoicePreset[] = [
  {
    id: 'sweet',
    label: 'Sweet',
    description: 'Bright, cute & fast natural female voice',
    voice: 'Zephyr',
    modelId: 'gemini-3.8-flash-lite-tts',
  },
  {
    id: 'warm',
    label: 'Warm',
    description: 'Soft, clear & caring female voice',
    voice: 'Kore',
    modelId: 'gemini-3.8-flash-lite-tts',
  },
  {
    id: 'expressive',
    label: 'Expressive',
    description: 'Richly emotional female companion voice',
    voice: 'Zephyr',
    modelId: 'gemini-3.8-flash-tts',
  },
] as const;

export function getLeelaVoicePreset(id?: string | null): LeelaVoicePreset {
  return LEELA_VOICE_PRESETS.find((p) => p.id === id) ?? LEELA_VOICE_PRESETS[0];
}

export function cleanLeelaTextForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}♡♥]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

