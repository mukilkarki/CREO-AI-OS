// Real public & optional-key API integrations (zero mock data).
// Wikipedia and Open-Meteo are 100% free and require no API key.

export interface WikipediaResult {
  pageid: number;
  title: string;
  snippet: string;
  url: string;
}

export async function searchWikipedia(query: string, limit = 6): Promise<WikipediaResult[]> {
  const safeLimit = Math.min(Math.max(limit, 1), 10);
  const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    query
  )}&srlimit=${safeLimit}&format=json&origin=*`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'CREO-AI-OS/1.0 (personal-workspace)' },
  });
  if (!res.ok) {
    throw new Error(`Wikipedia API error (${res.status}).`);
  }
  const data = (await res.json()) as {
    query?: { search?: Array<{ pageid: number; title: string; snippet?: string }> };
  };
  return (data.query?.search ?? []).map((item) => ({
    pageid: item.pageid,
    title: item.title,
    snippet: (item.snippet ?? '').replace(/<[^>]+>/g, ''),
    url: `https://en.wikipedia.org/?curid=${item.pageid}`,
  }));
}

export interface WeatherForecast {
  city: string;
  country: string;
  latitude: number;
  longitude: number;
  temperatureC: number;
  windSpeedKmh: number;
  weatherCode: number;
  time: string;
  daily: Array<{
    date: string;
    maxC: number;
    minC: number;
    precipitationMm: number;
  }>;
}

export async function getOpenMeteoWeather(city: string): Promise<WeatherForecast> {
  const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
    city
  )}&count=1&language=en&format=json`;
  const geoRes = await fetch(geoUrl);
  if (!geoRes.ok) {
    throw new Error(`Open-Meteo geocoding error (${geoRes.status}).`);
  }
  const geoData = (await geoRes.json()) as {
    results?: Array<{ name: string; country?: string; latitude: number; longitude: number }>;
  };
  const place = geoData.results?.[0];
  if (!place) {
    throw new Error(`City "${city}" not found on Open-Meteo.`);
  }

  const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,wind_speed_10m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&forecast_days=5&timezone=auto`;
  const wRes = await fetch(weatherUrl);
  if (!wRes.ok) {
    throw new Error(`Open-Meteo forecast error (${wRes.status}).`);
  }
  const wData = (await wRes.json()) as {
    current?: {
      temperature_2m: number;
      wind_speed_10m: number;
      weather_code: number;
      time: string;
    };
    daily?: {
      time: string[];
      temperature_2m_max: number[];
      temperature_2m_min: number[];
      precipitation_sum: number[];
    };
  };

  const daily = (wData.daily?.time ?? []).map((date, idx) => ({
    date,
    maxC: wData.daily?.temperature_2m_max?.[idx] ?? 0,
    minC: wData.daily?.temperature_2m_min?.[idx] ?? 0,
    precipitationMm: wData.daily?.precipitation_sum?.[idx] ?? 0,
  }));

  return {
    city: place.name,
    country: place.country ?? '',
    latitude: place.latitude,
    longitude: place.longitude,
    temperatureC: wData.current?.temperature_2m ?? 0,
    windSpeedKmh: wData.current?.wind_speed_10m ?? 0,
    weatherCode: wData.current?.weather_code ?? 0,
    time: wData.current?.time ?? '',
    daily,
  };
}

export interface GitHubRepoSummary {
  id: number;
  fullName: string;
  description: string | null;
  htmlUrl: string;
  language: string | null;
  updatedAt: string;
  isPrivate: boolean;
}

export async function listGitHubRepos(token: string, limit = 10): Promise<GitHubRepoSummary[]> {
  const res = await fetch(
    `https://api.github.com/user/repos?sort=updated&per_page=${Math.min(limit, 20)}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'CREO-AI-OS',
      },
    }
  );
  if (!res.ok) {
    throw new Error(`GitHub API error (${res.status}). Check GITHUB_TOKEN.`);
  }
  const data = (await res.json()) as Array<{
    id: number;
    full_name: string;
    description: string | null;
    html_url: string;
    language: string | null;
    updated_at: string;
    private: boolean;
  }>;
  return data.map((r) => ({
    id: r.id,
    fullName: r.full_name,
    description: r.description,
    htmlUrl: r.html_url,
    language: r.language,
    updatedAt: r.updated_at,
    isPrivate: r.private,
  }));
}

// ---------------- arXiv (100% Free, No API Key) ----------------
export interface ArxivPaper {
  id: string;
  title: string;
  summary: string;
  authors: string[];
  published: string;
  url: string;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

export async function searchArxiv(query: string, limit = 5): Promise<ArxivPaper[]> {
  const safeLimit = Math.min(Math.max(limit, 1), 10);
  const url = `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(
    query
  )}&start=0&max_results=${safeLimit}&sortBy=relevance`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'CREO-AI-OS/1.0 (personal-workspace)' },
  });
  if (!res.ok) {
    throw new Error(`arXiv API error (${res.status}).`);
  }
  const xml = await res.text();
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) ?? [];
  return entries.map((entry) => {
    const id = entry.match(/<id>([\s\S]*?)<\/id>/)?.[1]?.trim() ?? '';
    const title = decodeXmlEntities(
      (entry.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '').replace(/\s+/g, ' ').trim()
    );
    const summary = decodeXmlEntities(
      (entry.match(/<summary>([\s\S]*?)<\/summary>/)?.[1] ?? '').replace(/\s+/g, ' ').trim()
    );
    const published = entry.match(/<published>([\s\S]*?)<\/published>/)?.[1]?.trim() ?? '';
    const authorMatches = entry.match(/<name>([\s\S]*?)<\/name>/g) ?? [];
    const authors = authorMatches
      .map((a) => decodeXmlEntities(a.replace(/<\/?name>/g, '').trim()))
      .slice(0, 4);
    return {
      id,
      title,
      summary: summary.slice(0, 320),
      authors,
      published: published.slice(0, 10),
      url: id,
    };
  });
}

// ---------------- Wikidata (100% Free, No API Key) ----------------
export interface WikidataEntity {
  id: string;
  label: string;
  description: string;
  url: string;
}

export async function searchWikidata(query: string, limit = 6): Promise<WikidataEntity[]> {
  const safeLimit = Math.min(Math.max(limit, 1), 10);
  const url = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(
    query
  )}&language=en&format=json&limit=${safeLimit}&origin=*`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'CREO-AI-OS/1.0 (personal-workspace)' },
  });
  if (!res.ok) {
    throw new Error(`Wikidata API error (${res.status}).`);
  }
  const data = (await res.json()) as {
    search?: Array<{ id: string; label?: string; description?: string; concepturi?: string }>;
  };
  return (data.search ?? []).map((item) => ({
    id: item.id,
    label: item.label || item.id,
    description: item.description || 'Structured entity on Wikidata',
    url: item.concepturi || `https://www.wikidata.org/wiki/${item.id}`,
  }));
}

// ---------------- OpenAlex (100% Free, No API Key) ----------------
export interface OpenAlexWork {
  id: string;
  title: string;
  publicationYear: number | null;
  citedByCount: number;
  authors: string[];
  url: string;
}

export async function searchOpenAlex(query: string, limit = 5): Promise<OpenAlexWork[]> {
  const safeLimit = Math.min(Math.max(limit, 1), 10);
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(
    query
  )}&per-page=${safeLimit}&select=id,title,publication_year,cited_by_count,authorships,doi`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'CREO-AI-OS/1.0 (personal-workspace)' },
  });
  if (!res.ok) {
    throw new Error(`OpenAlex API error (${res.status}).`);
  }
  const data = (await res.json()) as {
    results?: Array<{
      id: string;
      title?: string;
      publication_year?: number | null;
      cited_by_count?: number;
      doi?: string | null;
      authorships?: Array<{ author?: { display_name?: string } }>;
    }>;
  };
  return (data.results ?? []).map((w) => ({
    id: w.id,
    title: w.title || 'Untitled work',
    publicationYear: w.publication_year ?? null,
    citedByCount: w.cited_by_count ?? 0,
    authors: (w.authorships ?? [])
      .map((a) => a.author?.display_name || '')
      .filter(Boolean)
      .slice(0, 4),
    url: w.doi || w.id,
  }));
}

// ---------------- Hugging Face Model Hub (Free Public Search, Optional HF_TOKEN) ----------------
export interface HuggingFaceModel {
  id: string;
  pipelineTag: string | null;
  downloads: number;
  likes: number;
  url: string;
}

export async function searchHuggingFaceModels(
  query: string,
  limit = 6,
  token?: string
): Promise<HuggingFaceModel[]> {
  const safeLimit = Math.min(Math.max(limit, 1), 12);
  const url = `https://huggingface.co/api/models?search=${encodeURIComponent(
    query
  )}&sort=downloads&direction=-1&limit=${safeLimit}`;
  const headers: Record<string, string> = { 'User-Agent': 'CREO-AI-OS/1.0' };
  if (token?.trim()) {
    headers['Authorization'] = `Bearer ${token.trim()}`;
  }
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(`Hugging Face API error (${res.status}).`);
  }
  const data = (await res.json()) as Array<{
    id: string;
    pipeline_tag?: string | null;
    downloads?: number;
    likes?: number;
  }>;
  return data.map((m) => ({
    id: m.id,
    pipelineTag: m.pipeline_tag ?? null,
    downloads: m.downloads ?? 0,
    likes: m.likes ?? 0,
    url: `https://huggingface.co/${m.id}`,
  }));
}

// ---------------- Hacker News / Algolia (100% Free, No API Key) ----------------
export interface HackerNewsStory {
  id: string;
  title: string;
  author: string;
  points: number;
  numComments: number;
  createdAt: string;
  url: string;
}

export async function searchHackerNews(query: string, limit = 6): Promise<HackerNewsStory[]> {
  const safeLimit = Math.min(Math.max(limit, 1), 12);
  const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(
    query
  )}&tags=story&hitsPerPage=${safeLimit}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'CREO-AI-OS/1.0' },
  });
  if (!res.ok) {
    throw new Error(`Hacker News API error (${res.status}).`);
  }
  const data = (await res.json()) as {
    hits?: Array<{
      objectID: string;
      title?: string;
      author?: string;
      points?: number;
      num_comments?: number;
      created_at?: string;
      url?: string | null;
    }>;
  };
  return (data.hits ?? []).map((h) => ({
    id: h.objectID,
    title: h.title || 'Untitled story',
    author: h.author || 'unknown',
    points: h.points ?? 0,
    numComments: h.num_comments ?? 0,
    createdAt: (h.created_at ?? '').slice(0, 10),
    url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
  }));
}

// ---------------- GitHub Public Repo Search (100% Free, No Token Needed) ----------------
export interface PublicGitHubRepo {
  id: number;
  fullName: string;
  description: string | null;
  htmlUrl: string;
  language: string | null;
  stars: number;
  forks: number;
  updatedAt: string;
}

export async function searchPublicGitHubRepos(
  query: string,
  limit = 6
): Promise<PublicGitHubRepo[]> {
  const safeLimit = Math.min(Math.max(limit, 1), 10);
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(
    query
  )}&sort=stars&order=desc&per_page=${safeLimit}`;
  const res = await fetch(url, {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'CREO-AI-OS/1.0',
    },
  });
  if (!res.ok) {
    throw new Error(`GitHub public search error (${res.status}).`);
  }
  const data = (await res.json()) as {
    items?: Array<{
      id: number;
      full_name: string;
      description: string | null;
      html_url: string;
      language: string | null;
      stargazers_count?: number;
      forks_count?: number;
      updated_at: string;
    }>;
  };
  return (data.items ?? []).map((r) => ({
    id: r.id,
    fullName: r.full_name,
    description: r.description,
    htmlUrl: r.html_url,
    language: r.language,
    stars: r.stargazers_count ?? 0,
    forks: r.forks_count ?? 0,
    updatedAt: r.updated_at.slice(0, 10),
  }));
}

// ---------------- Dev.to Articles (100% Free, No API Key) ----------------
export interface DevToArticle {
  id: number;
  title: string;
  description: string;
  author: string;
  reactions: number;
  readingTimeMin: number;
  publishedAt: string;
  tags: string[];
  url: string;
}

export async function searchDevToArticles(tagOrQuery: string, limit = 6): Promise<DevToArticle[]> {
  const safeLimit = Math.min(Math.max(limit, 1), 10);
  const tag = tagOrQuery
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 32);
  const url = tag
    ? `https://dev.to/api/articles?tag=${encodeURIComponent(tag)}&per_page=${safeLimit}&top=30`
    : `https://dev.to/api/articles?per_page=${safeLimit}&top=7`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'CREO-AI-OS/1.0' },
  });
  if (!res.ok) {
    throw new Error(`Dev.to API error (${res.status}).`);
  }
  let data = (await res.json()) as Array<{
    id: number;
    title: string;
    description?: string;
    user?: { name?: string };
    positive_reactions_count?: number;
    reading_time_minutes?: number;
    published_at?: string;
    tag_list?: string[];
    url: string;
  }>;
  // Fallback to top recent articles if a specific tag returns nothing
  if (data.length === 0 && tag) {
    const fb = await fetch(`https://dev.to/api/articles?per_page=${safeLimit}&top=7`, {
      headers: { 'User-Agent': 'CREO-AI-OS/1.0' },
    });
    if (fb.ok) {
      data = (await fb.json()) as typeof data;
    }
  }
  return data.map((a) => ({
    id: a.id,
    title: a.title,
    description: (a.description ?? '').slice(0, 220),
    author: a.user?.name || 'Dev.to author',
    reactions: a.positive_reactions_count ?? 0,
    readingTimeMin: a.reading_time_minutes ?? 1,
    publishedAt: (a.published_at ?? '').slice(0, 10),
    tags: Array.isArray(a.tag_list) ? a.tag_list.slice(0, 4) : [],
    url: a.url,
  }));
}

// ---------------- Stack Overflow via Stack Exchange (100% Free, No API Key) ----------------
export interface StackOverflowResult {
  questionId: number;
  title: string;
  score: number;
  answerCount: number;
  isAnswered: boolean;
  tags: string[];
  url: string;
}

export async function searchStackOverflow(
  query: string,
  limit = 6
): Promise<StackOverflowResult[]> {
  const safeLimit = Math.min(Math.max(limit, 1), 10);
  const url = `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&q=${encodeURIComponent(
    query
  )}&site=stackoverflow&pagesize=${safeLimit}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'CREO-AI-OS/1.0' },
  });
  if (!res.ok) {
    throw new Error(`Stack Overflow API error (${res.status}).`);
  }
  const data = (await res.json()) as {
    items?: Array<{
      question_id: number;
      title?: string;
      score?: number;
      answer_count?: number;
      is_answered?: boolean;
      tags?: string[];
      link?: string;
    }>;
  };
  return (data.items ?? []).map((item) => ({
    questionId: item.question_id,
    title: decodeXmlEntities(item.title || 'Untitled question'),
    score: item.score ?? 0,
    answerCount: item.answer_count ?? 0,
    isAnswered: Boolean(item.is_answered),
    tags: Array.isArray(item.tags) ? item.tags.slice(0, 4) : [],
    url: item.link || `https://stackoverflow.com/questions/${item.question_id}`,
  }));
}

// ---------------- npm Registry (100% Free, No API Key) ----------------
export interface NpmPackageResult {
  name: string;
  version: string;
  description: string;
  date: string;
  weeklyScore: number;
  url: string;
}

export async function searchNpmPackages(query: string, limit = 6): Promise<NpmPackageResult[]> {
  const safeLimit = Math.min(Math.max(limit, 1), 10);
  const url = `https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(
    query
  )}&size=${safeLimit}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'CREO-AI-OS/1.0' },
  });
  if (!res.ok) {
    throw new Error(`npm Registry error (${res.status}).`);
  }
  const data = (await res.json()) as {
    objects?: Array<{
      package?: {
        name: string;
        version?: string;
        description?: string;
        date?: string;
        links?: { npm?: string };
      };
      score?: { final?: number };
    }>;
  };
  return (data.objects ?? [])
    .filter((o) => o.package?.name)
    .map((o) => ({
      name: o.package!.name,
      version: o.package!.version || 'latest',
      description: (o.package!.description ?? '').slice(0, 180),
      date: (o.package!.date ?? '').slice(0, 10),
      weeklyScore: Math.round((o.score?.final ?? 0) * 100),
      url: o.package!.links?.npm || `https://www.npmjs.com/package/${o.package!.name}`,
    }));
}

// ---------------- Open Library (100% Free, No API Key) ----------------
export interface OpenLibraryBook {
  key: string;
  title: string;
  authors: string[];
  firstPublishYear: number | null;
  editionCount: number;
  url: string;
}

export async function searchOpenLibrary(query: string, limit = 6): Promise<OpenLibraryBook[]> {
  const safeLimit = Math.min(Math.max(limit, 1), 10);
  const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(
    query
  )}&limit=${safeLimit}&fields=key,title,author_name,first_publish_year,edition_count`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'CREO-AI-OS/1.0 (personal-workspace)' },
  });
  if (!res.ok) {
    throw new Error(`Open Library API error (${res.status}).`);
  }
  const data = (await res.json()) as {
    docs?: Array<{
      key: string;
      title?: string;
      author_name?: string[];
      first_publish_year?: number;
      edition_count?: number;
    }>;
  };
  return (data.docs ?? []).map((b) => ({
    key: b.key,
    title: b.title || 'Untitled book',
    authors: (b.author_name ?? []).slice(0, 3),
    firstPublishYear: b.first_publish_year ?? null,
    editionCount: b.edition_count ?? 1,
    url: `https://openlibrary.org${b.key}`,
  }));
}

// ---------------- Frankfurter FX Currency Rates (100% Free, No API Key) ----------------
export interface FxRateResult {
  amount: number;
  base: string;
  date: string;
  rates: Array<{ currency: string; value: number }>;
}

export async function getFrankfurterRates(
  base = 'USD',
  amount = 1,
  targets = ['INR', 'EUR', 'GBP', 'JPY', 'SGD']
): Promise<FxRateResult> {
  const safeBase = base.trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3) || 'USD';
  const safeAmount = Number.isFinite(amount) && amount > 0 && amount <= 1_000_000_000 ? amount : 1;
  const safeTargets = targets
    .map((t) => t.trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3))
    .filter((t) => t.length === 3 && t !== safeBase);
  const queryTargets = safeTargets.length > 0 ? `&to=${safeTargets.join(',')}` : '';
  const url = `https://api.frankfurter.app/latest?amount=${safeAmount}&from=${safeBase}${queryTargets}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'CREO-AI-OS/1.0' },
  });
  if (!res.ok) {
    throw new Error(`Frankfurter FX API error (${res.status}). Check currency code (e.g. USD, INR, EUR).`);
  }
  const data = (await res.json()) as {
    amount?: number;
    base?: string;
    date?: string;
    rates?: Record<string, number>;
  };
  return {
    amount: data.amount ?? safeAmount,
    base: data.base ?? safeBase,
    date: data.date ?? new Date().toISOString().slice(0, 10),
    rates: Object.entries(data.rates ?? {}).map(([currency, value]) => ({
      currency,
      value,
    })),
  };
}

// ---------------- Free Dictionary API (100% Free, No API Key) ----------------
export interface DictionaryEntry {
  word: string;
  phonetic: string | null;
  meanings: Array<{
    partOfSpeech: string;
    definition: string;
    example: string | null;
    synonyms: string[];
  }>;
  sourceUrl: string | null;
}

export async function lookupDictionaryWord(word: string): Promise<DictionaryEntry> {
  const clean = word.trim().toLowerCase().replace(/[^a-z\s-]/g, '').slice(0, 60);
  if (!clean) {
    throw new Error('Provide a valid English word to look up.');
  }
  const url = `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(clean)}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'CREO-AI-OS/1.0' },
  });
  if (!res.ok) {
    throw new Error(`No dictionary entry found for "${clean}".`);
  }
  const data = (await res.json()) as Array<{
    word?: string;
    phonetic?: string;
    phonetics?: Array<{ text?: string }>;
    meanings?: Array<{
      partOfSpeech?: string;
      definitions?: Array<{ definition?: string; example?: string }>;
      synonyms?: string[];
    }>;
    sourceUrls?: string[];
  }>;
  const first = data[0];
  if (!first) {
    throw new Error(`No dictionary entry found for "${clean}".`);
  }
  return {
    word: first.word || clean,
    phonetic: first.phonetic || first.phonetics?.find((p) => p.text)?.text || null,
    meanings: (first.meanings ?? []).slice(0, 4).map((m) => ({
      partOfSpeech: m.partOfSpeech || 'term',
      definition: m.definitions?.[0]?.definition || '',
      example: m.definitions?.[0]?.example || null,
      synonyms: (m.synonyms ?? []).slice(0, 5),
    })),
    sourceUrl: first.sourceUrls?.[0] || null,
  };
}


