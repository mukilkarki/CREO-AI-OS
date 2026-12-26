export type SpeechLanguagePref = 'auto' | 'tamil' | 'english';
export type DetectedLanguage = 'tamil' | 'tanglish' | 'english';

const TAMIL_SCRIPT_RE = /[\u0B80-\u0BFF]/;

/**
 * Common everyday spoken Tamil words written in English letters (Tanglish).
 * Matching 2+ distinct words or 1 unmistakable Tamil verb/greeting lets us
 * recognize when a user is speaking/typing Tamil even via Latin STT.
 */
const TANGLISH_WORDS = new Set([
  'vanakkam', 'nandri', 'ennaku', 'enakku', 'unakku', 'epdi', 'eppadi', 'eppo',
  'eppothu', 'enna', 'ennada', 'ennapa', 'ennaachi', 'ennachu', 'irukka', 'iruku',
  'irukku', 'irukken', 'irukanga', 'irukkom', 'irundhuchu', 'sollu', 'sollunga',
  'solla', 'solren', 'sollaam', 'pannu', 'pannunga', 'pannungga', 'panna', 'panren',
  'venum', 'vendaam', 'vendam', 'seri', 'sari', 'nalla', 'nallaa', 'romba', 'konjam',
  'thira', 'thirakka', 'thirandhu', 'thiranga', 'vanga', 'vaanga', 'ponga', 'illa',
  'illai', 'aama', 'aamaam', 'saaptiya', 'saptiya', 'paakkalam', 'pakkalam', 'paaru',
  'paarunga', 'inga', 'anga', 'naan', 'neenga', 'idhu', 'adhu', 'yaar', 'enga',
  'engayavadhu', 'mudiyum', 'mudiyala', 'kettu', 'podhu', 'podhum', 'aachu',
  'theriyum', 'theriyala', 'theriyadhu', 'kovam', 'sandhosham', 'santhosham', 'nillu',
  'kekkuren', 'pesalam', 'pesu', 'pesunga', 'intha', 'andha', 'indha', 'evvalavu',
  'evlo', 'kaalai', 'maalai', 'iravu', 'thambi', 'anna', 'akka', 'machan', 'machi',
  'dei', 'paattu', 'paatu', 'padam', 'saapadu', 'veetla', 'office', 'kaasu', 'neram',
  'innaiku', 'innaikki', 'nalaiku', 'nalaikki', 'nethu', 'kalaila', 'seekiram', 'medhuva',
]);

const STRONG_TANGLISH_CUES =
  /\b(vanakkam|nandri|epdi\s+iruk|eppadi\s+iruk|enna\s+panr|enna\s+achu|open\s+pannu|thira|thirakka|sollunga|pannunga|sollu\s+da|saaptiya|saptiya|pesalam|theriyuma|theriyala|mudiyuma|mudiyala|venuma|enaku|enakku|unakku|neenga)\b/i;

export function containsTamilScript(text: string): boolean {
  return TAMIL_SCRIPT_RE.test(text);
}

export function detectLanguageFromText(text: string): DetectedLanguage {
  const clean = text.trim();
  if (!clean) return 'english';
  if (TAMIL_SCRIPT_RE.test(clean)) return 'tamil';
  if (STRONG_TANGLISH_CUES.test(clean)) return 'tanglish';

  const words = clean
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  let hits = 0;
  const seen = new Set<string>();
  for (const w of words) {
    if (TANGLISH_WORDS.has(w) && !seen.has(w)) {
      seen.add(w);
      hits += 1;
      if (hits >= 2) return 'tanglish';
    }
  }
  return 'english';
}

export function shouldReplyInTamil(
  text: string,
  preference: SpeechLanguagePref = 'auto'
): boolean {
  if (preference === 'tamil') return true;
  if (preference === 'english') return containsTamilScript(text);
  const detected = detectLanguageFromText(text);
  return detected === 'tamil' || detected === 'tanglish';
}

export function getTamilSystemDirective(voiceMode: boolean): string {
  if (voiceMode) {
    return [
      'TAMIL VOICE REPLY MODE (CRITICAL):',
      '- The user is speaking or asking in Tamil. Respond completely in clear, natural, everyday spoken Tamil using Tamil script (பொதுவான பேச்சுத் தமிழ் — like a warm, helpful Tamil friend/assistant speaking naturally, NOT stiff archaic textbook Tamil).',
      '- Keep English words only for brand/app names or technical terms that sound most natural in English (e.g., YouTube, WhatsApp, Gmail, GitHub, AI).',
      '- Use 1 to 2 short, crisp, natural sentences with clear commas and full stops so Tamil text-to-speech sounds smooth, natural, and effortless.',
      '- Do NOT use markdown, bullet points, headings, or emojis.',
    ].join('\n');
  }
  return [
    'TAMIL REPLY MODE:',
    '- The user is communicating in Tamil. Reply in clear, natural, everyday conversational Tamil using Tamil script (warm, friendly spoken Tamil — avoid overly stiff formal textbook phrasing).',
    '- Keep brand/app names, URLs, code, and technical terms in English where natural.',
    '- Write clearly with natural punctuation so the reply reads and sounds great aloud.',
  ].join('\n');
}

export function buildNaturalTtsStyle(params: {
  language: 'ta-IN' | 'en-IN';
  tone?: string;
}): string {
  if (params.language === 'ta-IN') {
    const mood = (params.tone || 'warm').toLowerCase();
    const moodHint = /happy|excited|cheer/.test(mood)
      ? 'Bright, cheerful, smiling everyday tone.'
      : /sad|sorry|comfort|gentle/.test(mood)
      ? 'Gentle, empathetic, reassuring soft tone.'
      : 'Warm, friendly, calm, reassuring tone.';
    return `Natural, crystal-clear everyday South Indian Tamil voice (authentic Tamil Nadu conversational accent and smooth natural rhythm, never robotic, never overly stiff or literary). Crisp pronunciation of every Tamil syllable with natural pauses. ${moodHint}`;
  }
  return `Clear, warm, natural Indian English conversational voice (friendly, articulate, smooth rhythm, never robotic). Tone: ${params.tone || 'helpful and warm'}.`;
}

export function base64ToAudioBlobUrl(base64: string, mimeType = 'audio/wav'): string {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return URL.createObjectURL(new Blob([bytes], { type: mimeType }));
}

export function pickBestBrowserVoice(
  voices: SpeechSynthesisVoice[],
  lang: 'ta-IN' | 'en-IN'
): SpeechSynthesisVoice | undefined {
  if (lang === 'ta-IN') {
    return (
      voices.find((v) => /ta[-_]IN/i.test(v.lang) && /natural|neural|google|valluvar|pallavi/i.test(v.name)) ??
      voices.find((v) => /ta[-_]IN/i.test(v.lang)) ??
      voices.find((v) => /^ta/i.test(v.lang))
    );
  }
  return (
    voices.find((v) => /en[-_]IN/i.test(v.lang) && /natural|neural|neerja|heera|veena|google/i.test(v.name)) ??
    voices.find((v) => /^en/i.test(v.lang) && v.localService && /samantha|ava|aria|jenny|natural|neural/i.test(v.name)) ??
    voices.find((v) => /^en/i.test(v.lang) && v.localService) ??
    voices.find((v) => /^en/i.test(v.lang)) ??
    voices[0]
  );
}
