export interface LaunchTarget {
  id: string;
  name: string;
  kind: 'app' | 'website' | 'search';
  url: string;
  androidPackage?: string;
  searchQuery?: string;
  hostname: string;
}

interface CatalogEntry {
  id: string;
  name: string;
  kind: 'app' | 'website';
  url: string;
  androidPackage?: string;
  aliases: string[];
  searchUrl?: (q: string) => string;
}

const APP_CATALOG: CatalogEntry[] = [
  {
    id: 'youtube',
    name: 'YouTube',
    kind: 'app',
    url: 'https://www.youtube.com',
    androidPackage: 'com.google.android.youtube',
    aliases: ['youtube', 'you tube', 'yt', 'யூடியூப்', 'யுடியூப்', 'யூட்யூப்'],
    searchUrl: (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
  },
  {
    id: 'whatsapp',
    name: 'WhatsApp',
    kind: 'app',
    url: 'https://web.whatsapp.com',
    androidPackage: 'com.whatsapp',
    aliases: ['whatsapp', 'whats app', 'wa', 'வாட்ஸ்அப்', 'வாட்சப்', 'வாட்ஸ் ஆப்'],
  },
  {
    id: 'instagram',
    name: 'Instagram',
    kind: 'app',
    url: 'https://www.instagram.com',
    androidPackage: 'com.instagram.android',
    aliases: ['instagram', 'insta', 'ig', 'இன்ஸ்டாகிராம்', 'இன்ஸ்டா'],
  },
  {
    id: 'gmail',
    name: 'Gmail',
    kind: 'app',
    url: 'https://mail.google.com',
    androidPackage: 'com.google.android.gm',
    aliases: ['gmail', 'g mail', 'email', 'mail', 'ஜிமெயில்', 'மெயில்', 'இமெயில்'],
  },
  {
    id: 'google',
    name: 'Google',
    kind: 'website',
    url: 'https://www.google.com',
    androidPackage: 'com.google.android.googlequicksearchbox',
    aliases: ['google', 'கூகுள்', 'கூகிள்'],
    searchUrl: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`,
  },
  {
    id: 'chrome',
    name: 'Chrome',
    kind: 'app',
    url: 'https://www.google.com',
    androidPackage: 'com.android.chrome',
    aliases: ['chrome', 'browser', 'குரோம்', 'பிரவுசர்'],
  },
  {
    id: 'maps',
    name: 'Google Maps',
    kind: 'app',
    url: 'https://maps.google.com',
    androidPackage: 'com.google.android.apps.maps',
    aliases: ['google maps', 'maps', 'map', 'மேப்ஸ்', 'மேப்', 'கூகுள் மேப்ஸ்', 'வரைபடம்'],
    searchUrl: (q) => `https://www.google.com/maps/search/${encodeURIComponent(q)}`,
  },
  {
    id: 'spotify',
    name: 'Spotify',
    kind: 'app',
    url: 'https://open.spotify.com',
    androidPackage: 'com.spotify.music',
    aliases: ['spotify', 'ஸ்பாட்டிபை', 'ஸ்பாட்டிஃபை'],
    searchUrl: (q) => `https://open.spotify.com/search/${encodeURIComponent(q)}`,
  },
  {
    id: 'calendar',
    name: 'Google Calendar',
    kind: 'app',
    url: 'https://calendar.google.com',
    androidPackage: 'com.google.android.calendar',
    aliases: ['google calendar', 'calendar', 'காலெண்டர்', 'கேலண்டர்'],
  },
  {
    id: 'drive',
    name: 'Google Drive',
    kind: 'app',
    url: 'https://drive.google.com',
    androidPackage: 'com.google.android.apps.docs',
    aliases: ['google drive', 'drive', 'டிரைவ்', 'கூகுள் டிரைவ்'],
  },
  {
    id: 'docs',
    name: 'Google Docs',
    kind: 'app',
    url: 'https://docs.google.com',
    androidPackage: 'com.google.android.apps.docs.editors.docs',
    aliases: ['google docs', 'docs', 'டாக்ஸ்', 'கூகுள் டாக்ஸ்'],
  },
  {
    id: 'sheets',
    name: 'Google Sheets',
    kind: 'app',
    url: 'https://sheets.google.com',
    androidPackage: 'com.google.android.apps.docs.editors.sheets',
    aliases: ['google sheets', 'sheets', 'ஷீட்ஸ்', 'கூகுள் ஷீட்ஸ்'],
  },
  {
    id: 'slides',
    name: 'Google Slides',
    kind: 'app',
    url: 'https://slides.google.com',
    androidPackage: 'com.google.android.apps.docs.editors.slides',
    aliases: ['google slides', 'slides', 'ஸ்லைட்ஸ்', 'கூகுள் ஸ்லைட்ஸ்'],
  },
  {
    id: 'forms',
    name: 'Google Forms',
    kind: 'website',
    url: 'https://forms.google.com',
    aliases: ['google forms', 'forms', 'ஃபார்ம்ஸ்', 'கூகுள் ஃபார்ம்ஸ்'],
  },
  {
    id: 'meet',
    name: 'Google Meet',
    kind: 'app',
    url: 'https://meet.google.com',
    androidPackage: 'com.google.android.apps.meetings',
    aliases: ['google meet', 'meet', 'மீட்', 'கூகுள் மீட்'],
  },
  {
    id: 'github',
    name: 'GitHub',
    kind: 'website',
    url: 'https://github.com',
    androidPackage: 'com.github.android',
    aliases: ['github', 'git hub', 'கிட்ஹப்'],
  },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    kind: 'app',
    url: 'https://www.linkedin.com',
    androidPackage: 'com.linkedin.android',
    aliases: ['linkedin', 'linked in', 'லிங்க்ட்இன்'],
  },
  {
    id: 'telegram',
    name: 'Telegram',
    kind: 'app',
    url: 'https://web.telegram.org',
    androidPackage: 'org.telegram.messenger',
    aliases: ['telegram', 'டெலிகிராம்'],
  },
  {
    id: 'discord',
    name: 'Discord',
    kind: 'app',
    url: 'https://discord.com/app',
    androidPackage: 'com.discord',
    aliases: ['discord', 'டிஸ்கார்ட்'],
  },
  {
    id: 'notion',
    name: 'Notion',
    kind: 'app',
    url: 'https://www.notion.so',
    androidPackage: 'notion.id',
    aliases: ['notion', 'நோஷன்'],
  },
  {
    id: 'x',
    name: 'X (Twitter)',
    kind: 'app',
    url: 'https://x.com',
    androidPackage: 'com.twitter.android',
    aliases: ['twitter', 'x.com', 'ட்விட்டர்', 'எக்ஸ்'],
  },
  {
    id: 'facebook',
    name: 'Facebook',
    kind: 'app',
    url: 'https://www.facebook.com',
    androidPackage: 'com.facebook.katana',
    aliases: ['facebook', 'fb', 'ஃபேஸ்புக்', 'பேஸ்புக்'],
  },
  {
    id: 'netflix',
    name: 'Netflix',
    kind: 'app',
    url: 'https://www.netflix.com',
    androidPackage: 'com.netflix.mediaclient',
    aliases: ['netflix', 'நெட்ஃபிலிக்ஸ்', 'நெட்ஃப்ளிக்ஸ்'],
  },
  {
    id: 'amazon',
    name: 'Amazon',
    kind: 'app',
    url: 'https://www.amazon.in',
    androidPackage: 'in.amazon.mShop.android.shopping',
    aliases: ['amazon', 'அமேசான்'],
    searchUrl: (q) => `https://www.amazon.in/s?k=${encodeURIComponent(q)}`,
  },
  {
    id: 'flipkart',
    name: 'Flipkart',
    kind: 'app',
    url: 'https://www.flipkart.com',
    androidPackage: 'com.flipkart.android',
    aliases: ['flipkart', 'ஃப்ளிப்கார்ட்', 'பிளிப்கார்ட்'],
    searchUrl: (q) => `https://www.flipkart.com/search?q=${encodeURIComponent(q)}`,
  },
  {
    id: 'reddit',
    name: 'Reddit',
    kind: 'website',
    url: 'https://www.reddit.com',
    androidPackage: 'com.reddit.frontpage',
    aliases: ['reddit', 'ரெட்டிட்'],
  },
  {
    id: 'stackoverflow',
    name: 'Stack Overflow',
    kind: 'website',
    url: 'https://stackoverflow.com',
    aliases: ['stack overflow', 'stackoverflow', 'ஸ்டாக் ஓவர்ஃப்ளோ'],
  },
  {
    id: 'wikipedia',
    name: 'Wikipedia',
    kind: 'website',
    url: 'https://en.wikipedia.org',
    aliases: ['wikipedia', 'wiki', 'விக்கிபீடியா'],
    searchUrl: (q) => `https://en.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(q)}`,
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    kind: 'app',
    url: 'https://chatgpt.com',
    androidPackage: 'com.openai.chatgpt',
    aliases: ['chatgpt', 'chat gpt', 'சாட்ஜிபிடி'],
  },
  {
    id: 'gemini',
    name: 'Gemini',
    kind: 'app',
    url: 'https://gemini.google.com',
    androidPackage: 'com.google.android.apps.bard',
    aliases: ['gemini', 'ஜெமினி'],
  },
  {
    id: 'translate',
    name: 'Google Translate',
    kind: 'app',
    url: 'https://translate.google.com',
    androidPackage: 'com.google.android.apps.translate',
    aliases: ['google translate', 'translate', 'டிரான்ஸ்லேட்', 'மொழிபெயர்ப்பு'],
  },
  {
    id: 'photos',
    name: 'Google Photos',
    kind: 'app',
    url: 'https://photos.google.com',
    androidPackage: 'com.google.android.apps.photos',
    aliases: ['google photos', 'photos', 'ஃபோட்டோஸ்', 'போட்டோஸ்'],
  },
  {
    id: 'settings',
    name: 'Settings',
    kind: 'app',
    url: 'intent://settings#Intent;action=android.settings.SETTINGS;end',
    androidPackage: 'com.android.settings',
    aliases: ['settings', 'phone settings', 'செட்டிங்ஸ்', 'அமைப்புகள்'],
  },
  {
    id: 'camera',
    name: 'Camera',
    kind: 'app',
    url: 'intent://camera#Intent;action=android.media.action.IMAGE_CAPTURE;end',
    androidPackage: 'com.android.camera2',
    aliases: ['camera', 'கேமரா'],
  },
  {
    id: 'termux',
    name: 'Termux',
    kind: 'app',
    url: 'intent://termux#Intent;package=com.termux;end',
    androidPackage: 'com.termux',
    aliases: ['termux', 'டெர்மக்ஸ்'],
  },
];

// Avoid matching conversational English words unless there is an explicit open/launch verb
const OPEN_VERB_EN_RE =
  /\b(?:open|launch|start|visit|go\s+to|navigate\s+to|browse|load|take\s+me\s+to)\b/i;
const OPEN_VERB_TA_RE =
  /(?:திற|திறக்கவும்|திறந்து|ஓபன்|போ|செல்லவும்|தொடு|\bopen\s+pannu|\bopen\s+pannunga|\bopen\s+pannungga|\bthira|\bthirakka|\bku\s+po|\bla\s+open)/i;

const SEARCH_YOUTUBE_EN_RE =
  /\b(?:search|play|find|look\s+up|watch)\s+(?:on\s+|in\s+)?youtube\s+(?:for\s+)?(.{2,90})/i;
const SEARCH_YOUTUBE_FOR_RE =
  /\b(?:youtube)\s+(?:search|play|la|ல)\s+(.{2,90}?)(?:\s+(?:play|open|pannu|pannungga|தேடு|பாடு))?$/i;
const SEARCH_GOOGLE_EN_RE =
  /\b(?:search|google|look\s+up)\s+(?:google\s+)?(?:for\s+|on\s+google\s+)?(.{2,90})/i;

function safeHostname(url: string): string {
  try {
    if (url.startsWith('intent://')) return 'Android App';
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function isSafeLaunchUrl(url: string): boolean {
  try {
    if (url.startsWith('intent://')) {
      return /package=com\.|action=android\./i.test(url);
    }
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildTargetFromCatalog(entry: CatalogEntry, searchQuery?: string): LaunchTarget {
  const url = searchQuery && entry.searchUrl ? entry.searchUrl(searchQuery) : entry.url;
  return {
    id: searchQuery ? `${entry.id}-search` : entry.id,
    name: searchQuery ? `${entry.name}: ${searchQuery}` : entry.name,
    kind: searchQuery ? 'search' : entry.kind,
    url,
    androidPackage: entry.androidPackage,
    searchQuery,
    hostname: safeHostname(url),
  };
}

function matchCatalogAlias(text: string): CatalogEntry | null {
  const lower = text.toLowerCase();
  const candidates = APP_CATALOG.flatMap((entry) =>
    entry.aliases.map((alias) => ({ entry, alias }))
  ).sort((a, b) => b.alias.length - a.alias.length);

  for (const { entry, alias } of candidates) {
    const isTamilAlias = /[\u0B80-\u0BFF]/.test(alias);
    if (isTamilAlias) {
      if (text.includes(alias)) return entry;
    } else {
      const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(alias)}(?:$|[^a-z0-9])`, 'i');
      if (re.test(lower)) return entry;
    }
  }
  return null;
}

function extractExplicitUrlOrDomain(text: string): string | null {
  const fullUrl = text.match(/https?:\/\/[^\s"'<>]+/i);
  if (fullUrl?.[0]) {
    const cleaned = fullUrl[0].replace(/[.,;!?)]+$/, '');
    if (isSafeLaunchUrl(cleaned)) return cleaned;
  }

  const domainMatch = text.match(
    /\b([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.(?:com|org|net|io|dev|ai|in|co|edu|gov|app|me|tv|gg|so|xyz)(?:\/[^\s"'<>]*)?)\b/i
  );
  if (domainMatch?.[1]) {
    const candidate = `https://${domainMatch[1].replace(/[.,;!?)]+$/, '')}`;
    if (isSafeLaunchUrl(candidate)) return candidate;
  }

  return null;
}

export function detectLaunchCommand(rawPrompt: string): LaunchTarget | null {
  const prompt = rawPrompt.trim();
  if (!prompt || prompt.length > 260) return null;

  const hasOpenVerb = OPEN_VERB_EN_RE.test(prompt) || OPEN_VERB_TA_RE.test(prompt);

  // 1) Explicit "search youtube for ..." / "play ... on youtube"
  const ytMatch = prompt.match(SEARCH_YOUTUBE_EN_RE) || prompt.match(SEARCH_YOUTUBE_FOR_RE);
  if (ytMatch?.[1]) {
    const query = ytMatch[1]
      .replace(/\b(?:please|now|on youtube|in youtube|in tamil|பண்ணு|திற)\b/gi, '')
      .replace(/[.!?,]+$/, '')
      .trim();
    if (query.length >= 2 && query.length <= 80) {
      const yt = APP_CATALOG.find((c) => c.id === 'youtube')!;
      return buildTargetFromCatalog(yt, query);
    }
  }

  // 2) "play X on spotify"
  const spMatch = prompt.match(/\b(?:play|search|open)\s+(.{2,60}?)\s+(?:on|in)\s+spotify\b/i);
  if (spMatch?.[1]) {
    const query = spMatch[1].replace(/[.!?,]+$/, '').trim();
    const sp = APP_CATALOG.find((c) => c.id === 'spotify')!;
    return buildTargetFromCatalog(sp, query);
  }

  // Only treat remaining patterns as launch commands when the user clearly says open/launch/thira/etc.
  if (!hasOpenVerb) return null;

  // Avoid stealing CREO Google Workspace integration read/create questions
  if (
    /\b(?:recent|latest|check|read|list|summarize|send|draft|create|write|add|show my|find my)\b/i.test(prompt) &&
    /\b(?:emails?|inbox|messages?|calendar|events?|docs?|sheets?|slides?|forms?|tasks?|files?)\b/i.test(prompt)
  ) {
    return null;
  }

  // 3) Explicit URL or domain ("open github.com", "go to https://react.dev", "openai.com திற")
  const explicitUrl = extractExplicitUrlOrDomain(prompt);
  if (explicitUrl) {
    const host = safeHostname(explicitUrl);
    return {
      id: `url-${host}`,
      name: host,
      kind: 'website',
      url: explicitUrl,
      hostname: host,
    };
  }

  // 4) Known app / website catalog match (supports English, Tamil script, & Tanglish!)
  const matched = matchCatalogAlias(prompt);
  if (matched) {
    // Check if the user also requested a search on Google Maps / Amazon / etc.
    if (matched.id === 'google') {
      const gSearch = prompt.match(SEARCH_GOOGLE_EN_RE);
      if (gSearch?.[1] && !/^google$/i.test(gSearch[1].trim())) {
        return buildTargetFromCatalog(matched, gSearch[1].trim());
      }
    }
    return buildTargetFromCatalog(matched);
  }

  return null;
}

/**
 * Safely opens an external website or app link without calling window.open/alert.
 * Always returns whether a navigation click was dispatched so the UI can also
 * show a persistent clickable button (essential when iframes or mobile browsers
 * block automatic popups).
 */
export function tryOpenLaunchTarget(target: LaunchTarget): boolean {
  if (typeof document === 'undefined' || !isSafeLaunchUrl(target.url)) return false;
  try {
    const anchor = document.createElement('a');
    anchor.href = target.url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    return true;
  } catch {
    return false;
  }
}
