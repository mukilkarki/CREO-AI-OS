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

