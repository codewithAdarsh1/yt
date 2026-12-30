export type PinResult = {
  id: string;
  title: string;
  description?: string;
  altText?: string;
  creator?: string;
  thumbnailUrl?: string;
  pinUrl: string;
  videoUrl?: string;
  width?: number;
  height?: number;
  durationMs?: number;
  source?: 'pinterest_public' | 'provider' | 'console_json';
};

export interface PinterestProvider {
  search(query: string, limit: number): Promise<PinResult[]>;
}

const PRIVATE_HOST_PATTERN =
  /^(?:localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[0-1])\.\d+\.\d+|169\.254\.\d+\.\d+|0\.0\.0\.0|\[::1?\]|::1)$/i;

function cleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\x00-\x1F\x7F]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

export function isSafeHttpUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return undefined;
    if (parsed.username || parsed.password) return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export function isSafePinimgUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return undefined;
    if (parsed.username || parsed.password) return undefined;
    const host = parsed.hostname.toLowerCase();
    if (host !== 'pinimg.com' && !host.endsWith('.pinimg.com')) return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export function isSafeProviderEndpoint(raw: unknown): URL | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (PRIVATE_HOST_PATTERN.test(parsed.hostname)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clampSearchLimit(raw: unknown, fallback = 10): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(Math.max(Math.round(num), 1), 50);
}

function pickBestVideoEntry(rawPin: Record<string, unknown>): {
  videoUrl?: string;
  width?: number;
  height?: number;
  durationMs?: number;
} {
  const tryVideoList = (container: unknown) => {
    if (!container || typeof container !== 'object') return null;
    const list = (container as Record<string, unknown>)['video_list'];
    if (!list || typeof list !== 'object') return null;
    const entries = Object.entries(list as Record<string, Record<string, unknown>>);
    // Prefer HLS V4 -> MP4 -> V_720P -> mobile HLS
    const rank = (key: string, url: string) => {
      let score = 0;
      if (key === 'V_HLSV4') score += 100;
      else if (key === 'V_720P') score += 90;
      else if (key.includes('HLSV4')) score += 80;
      else if (url.endsWith('.m3u8')) score += 70;
      else if (url.endsWith('.mp4')) score += 60;
      return score;
    };
    let best: { videoUrl: string; width?: number; height?: number; durationMs?: number; score: number } | null = null;
    for (const [key, val] of entries) {
      if (!val || typeof val !== 'object') continue;
      const url = isSafePinimgUrl(val['url']);
      if (!url) continue;
      const width = typeof val['width'] === 'number' && Number.isFinite(val['width']) ? val['width'] : undefined;
      const height = typeof val['height'] === 'number' && Number.isFinite(val['height']) ? val['height'] : undefined;
      const durationMs =
        typeof val['duration'] === 'number' && Number.isFinite(val['duration']) ? val['duration'] : undefined;
      const score = rank(key, url) + (width ? Math.min(width, 1920) / 100 : 0);
      if (!best || score > best.score) {
        best = { videoUrl: url, width, height, durationMs, score };
      }
    }
    return best ? { videoUrl: best.videoUrl, width: best.width, height: best.height, durationMs: best.durationMs } : null;
  };

  const direct = tryVideoList(rawPin['videos']);
  if (direct) return direct;

  const story = rawPin['story_pin_data'];
  if (story && typeof story === 'object') {
    const pages = (story as Record<string, unknown>)['pages'];
    if (Array.isArray(pages)) {
      for (const page of pages) {
        const blocks = (page as Record<string, unknown>)?.['blocks'];
        if (!Array.isArray(blocks)) continue;
        for (const block of blocks) {
          const nested = tryVideoList((block as Record<string, unknown>)?.['video']);
          if (nested) return nested;
        }
      }
    }
  }

  return {};
}

function pickBestThumbnail(rawPin: Record<string, unknown>): string | undefined {
  const images = rawPin['images'];
  if (images && typeof images === 'object') {
    const imgMap = images as Record<string, Record<string, unknown>>;
    for (const key of ['736x', '474x', 'orig', '564x', '236x']) {
      const candidate = isSafePinimgUrl(imgMap[key]?.['url']);
      if (candidate) return candidate;
    }
  }
  return isSafePinimgUrl(rawPin['thumbnailUrl'] ?? rawPin['thumbnail_url'] ?? rawPin['image']);
}

export function mapPinterestBaseSearchResults(payload: unknown, limit: number, fallbackQuery = 'Video'): PinResult[] {
  const root = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
  const rr =
    root['resource_response'] && typeof root['resource_response'] === 'object'
      ? (root['resource_response'] as Record<string, unknown>)
      : root;
  const dataObj =
    rr['data'] && typeof rr['data'] === 'object' && !Array.isArray(rr['data'])
      ? (rr['data'] as Record<string, unknown>)
      : rr;
  const list = Array.isArray(dataObj['results'])
    ? dataObj['results']
    : Array.isArray(rr['data'])
      ? rr['data']
      : Array.isArray(root['results'])
        ? root['results']
        : [];

  const mapped: PinResult[] = [];
  const seenUrls = new Set<string>();

  for (let i = 0; i < list.length && mapped.length < limit; i++) {
    const item = list[i];
    if (!item || typeof item !== 'object') continue;
    const pin = item as Record<string, unknown>;
    const videoInfo = pickBestVideoEntry(pin);
    if (!videoInfo.videoUrl) continue;
    if (seenUrls.has(videoInfo.videoUrl)) continue;
    seenUrls.add(videoInfo.videoUrl);

    const rawId = cleanText(String(pin['id'] ?? ''), 120);
    const id = rawId || `pin_${mapped.length + 1}`;
    const isNumericId = /^\d+$/.test(rawId);
    const fallbackPinUrl = isNumericId
      ? `https://www.pinterest.com/pin/${rawId}/`
      : `https://www.pinterest.com/search/videos/?q=${encodeURIComponent(fallbackQuery)}`;
    const safeLink = isSafeHttpUrl(pin['link']);
    const pinUrl =
      safeLink && /(?:^|\.)pinterest\./i.test(new URL(safeLink).hostname) ? safeLink : fallbackPinUrl;

    const pinner = pin['pinner'] && typeof pin['pinner'] === 'object' ? (pin['pinner'] as Record<string, unknown>) : {};
    const title =
      cleanText(pin['title'], 160) ||
      cleanText(pin['grid_title'], 160) ||
      cleanText(pin['description'], 90) ||
      cleanText(pin['seo_alt_text'], 90) ||
      `${fallbackQuery} Clip ${mapped.length + 1}`;

    mapped.push({
      id,
      title,
      description: cleanText(pin['description'], 400),
      altText: cleanText(pin['seo_alt_text'] ?? pin['auto_alt_text'], 300),
      creator: cleanText(pinner['username'] ?? pinner['full_name'], 80),
      thumbnailUrl: pickBestThumbnail(pin),
      pinUrl,
      videoUrl: videoInfo.videoUrl,
      width: videoInfo.width,
      height: videoInfo.height,
      durationMs: videoInfo.durationMs,
      source: 'pinterest_public',
    });
  }

  return mapped;
}

export function mapProviderResults(payload: unknown, limit: number): PinResult[] {
  const obj = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
  const list = Array.isArray(obj['results'])
    ? obj['results']
    : Array.isArray(obj['items'])
      ? obj['items']
      : Array.isArray(obj['data'])
        ? obj['data']
        : Array.isArray(payload)
          ? payload
          : [];

  const mapped: PinResult[] = [];
  for (let i = 0; i < list.length && mapped.length < limit; i++) {
    const item = list[i] as Record<string, unknown>;
    if (!item || typeof item !== 'object') continue;
    const rawVideo = isSafePinimgUrl(item['video_url'] ?? item['videoUrl'] ?? item['url']);
    const pinUrl =
      isSafeHttpUrl(item['pin_url'] ?? item['pinUrl'] ?? item['sourceUrl']) ||
      rawVideo ||
      isSafeHttpUrl(item['url']);
    if (!pinUrl) continue;
    const thumbnailUrl = isSafeHttpUrl(item['thumbnail_url'] ?? item['thumbnailUrl'] ?? item['image']);
    const videoUrl = isSafeHttpUrl(item['video_url'] ?? item['videoUrl']);
    mapped.push({
      id: cleanText(String(item['id'] ?? `pin_${i + 1}`), 120),
      title: cleanText(item['title'], 200) || `Video Clip ${mapped.length + 1}`,
      description: cleanText(item['description'], 400),
      altText: cleanText(item['altText'] ?? item['seo_alt_text'], 300),
      creator: cleanText(item['creator'], 80),
      thumbnailUrl,
      pinUrl,
      videoUrl: videoUrl || rawVideo,
      width: typeof item['width'] === 'number' ? item['width'] : undefined,
      height: typeof item['height'] === 'number' ? item['height'] : undefined,
      durationMs: typeof item['durationMs'] === 'number' ? item['durationMs'] : undefined,
      source: 'provider',
    });
  }
  return mapped;
}

export function parseRawConsoleJson(rawInput: string, limit = 30): PinResult[] {
  const trimmed = rawInput.trim().slice(0, 500_000);
  if (!trimmed) return [];

  // Attempt JSON parsing first (supports BaseSearchResource payload, arrays, or custom objects)
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    const fromBase = mapPinterestBaseSearchResults(parsed, limit, 'Scraped Video');
    if (fromBase.length > 0) {
      return fromBase.map((p) => ({ ...p, source: 'console_json' as const }));
    }
    const fromGeneric = mapProviderResults(parsed, limit);
    if (fromGeneric.length > 0) {
      return fromGeneric.map((p) => ({ ...p, source: 'console_json' as const }));
    }
  } catch {
    // Fallback below: extract direct https://v1.pinimg.com/videos/... URLs from raw console text
  }

  const normalizedText = trimmed.replace(/\\u002F/gi, '/').replace(/\\\//g, '/');
  const matches = normalizedText.match(/https:\/\/v1\.pinimg\.com\/videos\/[^\s"'<>\\)]+\.(?:m3u8|mp4)(?:\?[^\s"'<>\\)]*)?/gi) || [];
  const seen = new Set<string>();
  const results: PinResult[] = [];
  for (const raw of matches) {
    if (results.length >= limit) break;
    const safeUrl = isSafePinimgUrl(raw);
    if (!safeUrl || seen.has(safeUrl)) continue;
    seen.add(safeUrl);
    results.push({
      id: `console_${results.length + 1}`,
      title: `Pinterest Video ${results.length + 1}`,
      description: '',
      pinUrl: safeUrl,
      videoUrl: safeUrl,
      source: 'console_json',
    });
  }
  return results;
}

export function getPinterestProviderStatus(): {
  configured: boolean;
  mode: 'builtin_public' | 'custom_provider';
} {
  const endpoint = isSafeProviderEndpoint(process.env['PINTEREST_PROVIDER_URL']);
  const apiKey = Boolean(process.env['PINTEREST_PROVIDER_KEY']?.trim());
  if (endpoint && apiKey) {
    return { configured: true, mode: 'custom_provider' };
  }
  return { configured: true, mode: 'builtin_public' };
}

async function fetchBuiltinPublicPinterestVideos(query: string, limit: number): Promise<PinResult[]> {
  const results: PinResult[] = [];
  const seen = new Set<string>();
  let bookmark: string | undefined;
  const maxPages = 3;

  for (let page = 0; page < maxPages && results.length < limit; page++) {
    const sourceUrl = `/search/videos/?q=${encodeURIComponent(query)}`;
    const options: Record<string, unknown> = {
      query,
      scope: 'videos',
      page_size: Math.min(Math.max(limit, 10), 25),
    };
    if (bookmark) {
      options['bookmarks'] = [bookmark];
    }
    const target = new URL('https://www.pinterest.com/resource/BaseSearchResource/get/');
    target.searchParams.set('source_url', sourceUrl);
    target.searchParams.set('data', JSON.stringify({ options }));

    const response = await fetch(target.toString(), {
      method: 'GET',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        'X-Pinterest-AppState': 'active',
        'X-Pinterest-Source-Url': sourceUrl,
        'X-Pinterest-PWS-Handler': 'www/search/[scope].js',
        Referer: `https://www.pinterest.com${sourceUrl}`,
      },
      signal: AbortSignal.timeout(12_000),
    });

    if (!response.ok) {
      throw new Error(`Pinterest public search returned HTTP ${response.status}.`);
    }

    const payload = (await response.json()) as {
      resource_response?: { bookmark?: string };
    };
    const batch = mapPinterestBaseSearchResults(payload, limit - results.length + 10, query);
    for (const item of batch) {
      if (results.length >= limit) break;
      const key = item.videoUrl || item.id;
      if (seen.has(key)) continue;
      seen.add(key);
      results.push(item);
    }

    const nextBookmark = payload?.resource_response?.bookmark;
    if (!nextBookmark || nextBookmark === '-end-' || nextBookmark === bookmark) break;
    bookmark = nextBookmark;
  }

  return results;
}

const provider: PinterestProvider = {
  async search(query: string, limit: number): Promise<PinResult[]> {
    const endpoint = isSafeProviderEndpoint(process.env['PINTEREST_PROVIDER_URL']);
    const apiKey = process.env['PINTEREST_PROVIDER_KEY']?.trim();

    if (endpoint && apiKey) {
      const target = new URL(endpoint.toString());
      target.searchParams.set('q', query);
      target.searchParams.set('limit', String(limit));

      const response = await fetch(target.toString(), {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(12_000),
      });

      if (!response.ok) {
        throw new Error(`Discovery provider returned ${response.status}`);
      }

      const data = await response.json();
      return mapProviderResults(data, limit);
    }

    // Built-in keyless Pinterest public video JSON search
    return fetchBuiltinPublicPinterestVideos(query, limit);
  },
};

export async function searchPinterest(query: string, limit = 10): Promise<PinResult[]> {
  const cleanQuery = cleanText(query, 200);
  if (!cleanQuery) throw new Error('Search query is required');
  const safeLimit = clampSearchLimit(limit, 10);
  return provider.search(cleanQuery, safeLimit);
}
