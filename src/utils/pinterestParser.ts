export type MediaKind = 'video' | 'gif' | 'image';

export interface MediaVariant {
  id: string;
  url: string;
  kind: MediaKind;
  format: 'mp4' | 'm3u8' | 'gif' | 'jpg' | 'png' | 'webp';
  qualityLabel: string;
  widthScore: number; // Higher sorts first (e.g., 2160, 1080, 720, 480, 360)
  source: 'html' | 'pasted';
}

export interface ExtractedPin {
  id: string;
  sourceUrl: string;
  finalUrl: string;
  title: string;
  description: string;
  mediaType: MediaKind;
  thumbnailUrl?: string;
  variants: MediaVariant[];
  extractedAt: string;
  blocked?: boolean;
  message?: string;
}

const PINTEREST_HOST_PATTERN =
  /^(?:www\.|[a-z]{2,3}\.)?pinterest\.(?:com|co\.uk|ca|de|fr|es|it|jp|com\.au|com\.mx|at|ch|nl|se|dk|no|fi|pl|pt|ie|nz|cl|co|ru|kr)$/;

const PINIMG_HOST_PATTERN = /^(?:[a-z0-9-]+\.)?pinimg\.com$/;

export function isAllowedPinterestPageUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (parsed.port && parsed.port !== '443') return null;
    const host = parsed.hostname.toLowerCase();
    if (host === 'pin.it' || PINTEREST_HOST_PATTERN.test(host)) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function isAllowedPinimgMediaUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (parsed.port && parsed.port !== '443') return null;
    const host = parsed.hostname.toLowerCase();
    if (PINIMG_HOST_PATTERN.test(host)) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function isAllowedPinimgHlsUrl(rawUrl: string): URL | null {
  const parsed = isAllowedPinimgMediaUrl(rawUrl);
  if (!parsed) return null;
  return parsed.pathname.toLowerCase().endsWith('.m3u8') ? parsed : null;
}

export function sanitizeDownloadFilename(rawTitle: string, ext: string): string {
  const cleanBase = rawTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  const safeExt = ext.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6) || 'mp4';
  return `${cleanBase || 'pinterest-media'}.${safeExt}`;
}

function unescapeEmbeddedUrl(raw: string): string {
  return raw
    .replace(/\\u002F/gi, '/')
    .replace(/\\\//g, '/')
    .replace(/&amp;/g, '&')
    .replace(/["'<>\\]+$/g, '')
    .trim();
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

function detectFormat(pathname: string): MediaVariant['format'] | null {
  const lower = pathname.toLowerCase();
  if (lower.endsWith('.mp4')) return 'mp4';
  if (lower.endsWith('.m3u8')) return 'm3u8';
  if (lower.endsWith('.gif')) return 'gif';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'jpg';
  if (lower.endsWith('.png')) return 'png';
  if (lower.endsWith('.webp')) return 'webp';
  return null;
}

export function inferQualityFromUrl(url: string, format: MediaVariant['format']): {
  qualityLabel: string;
  widthScore: number;
} {
  const lower = url.toLowerCase();

  // Matches Pinterest HLS/MP4 style like _1080w.m3u8, _720w.m3u8, _360w.m3u8
  const wMatch = lower.match(/_(\d{3,4})w\.(?:m3u8|mp4)/);
  if (wMatch) {
    const score = Number(wMatch[1]);
    return {
      qualityLabel: score >= 2160 ? `4K (${score}w)` : score >= 1080 ? `HD (${score}w)` : `${score}w`,
      widthScore: score,
    };
  }

  // Matches Pinterest path hints like /720p/, /1080p/, /2160p/, _720p.mp4
  const pMatch = lower.match(/[_/-](2160|1440|1080|720|540|480|360|240)p/);
  if (pMatch) {
    const score = Number(pMatch[1]);
    return {
      qualityLabel: score >= 2160 ? '4K (2160p)' : `${score}p`,
      widthScore: score,
    };
  }

  if (format === 'mp4') {
    if (lower.includes('exp7') || lower.includes('1080')) return { qualityLabel: 'HD MP4', widthScore: 1080 };
    if (lower.includes('720')) return { qualityLabel: '720p MP4', widthScore: 720 };
    return { qualityLabel: 'Original MP4', widthScore: 700 };
  }

  if (format === 'm3u8') {
    if (lower.includes('hlsv4') || lower.includes('master')) return { qualityLabel: 'Auto Master HLS', widthScore: 999 };
    return { qualityLabel: 'HLS Stream', widthScore: 500 };
  }

  if (lower.includes('/originals/')) return { qualityLabel: 'Original HD', widthScore: 2000 };
  const xMatch = lower.match(/\/(\d{3,4})x\//);
  if (xMatch) {
    const score = Number(xMatch[1]);
    return { qualityLabel: `${score}px`, widthScore: score };
  }
  return { qualityLabel: format.toUpperCase(), widthScore: 300 };
}

function buildVariant(rawUrl: string, source: 'html' | 'pasted'): MediaVariant | null {
  const cleaned = unescapeEmbeddedUrl(rawUrl);
  const parsed = isAllowedPinimgMediaUrl(cleaned);
  if (!parsed) return null;
  const format = detectFormat(parsed.pathname);
  if (!format) return null;

  // Skip tiny UI thumbnails like 30x30 or 60x60 avatars
  if (/\/(?:30x30|50x50|60x60|75x75|140x140|170x|236x)\//i.test(parsed.pathname)) {
    return null;
  }

  const kind: MediaKind = format === 'mp4' || format === 'm3u8' ? 'video' : format === 'gif' ? 'gif' : 'image';
  const { qualityLabel, widthScore } = inferQualityFromUrl(parsed.toString(), format);
  return {
    id: `${format}_${widthScore}_${parsed.pathname.slice(-16).replace(/[^a-zA-Z0-9]/g, '')}`,
    url: parsed.toString(),
    kind,
    format,
    qualityLabel,
    widthScore,
    source,
  };
}

export function sortMediaVariants(variants: MediaVariant[]): MediaVariant[] {
  const kindOrder: Record<MediaKind, number> = { video: 3, gif: 2, image: 1 };
  const formatBonus: Record<MediaVariant['format'], number> = {
    mp4: 10,
    m3u8: 5,
    gif: 4,
    png: 3,
    jpg: 2,
    webp: 1,
  };
  return [...variants].sort((a, b) => {
    if (kindOrder[b.kind] !== kindOrder[a.kind]) return kindOrder[b.kind] - kindOrder[a.kind];
    if (b.widthScore !== a.widthScore) return b.widthScore - a.widthScore;
    return formatBonus[b.format] - formatBonus[a.format];
  });
}

function findMetaTag(html: string, key: string): string | undefined {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const a = new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']{1,600})["'][^>]*>`, 'i');
  const b = new RegExp(`<meta[^>]+content=["']([^"']{1,600})["'][^>]+(?:property|name)=["']${escaped}["'][^>]*>`, 'i');
  const match = a.exec(html) || b.exec(html);
  return match?.[1] ? decodeHtmlEntities(match[1]) : undefined;
}

export function parsePinterestMediaFromHtml(html: string, finalUrl: string): {
  title: string;
  description: string;
  thumbnailUrl?: string;
  mediaType: MediaKind;
  variants: MediaVariant[];
} {
  const slice = html.slice(0, 2_500_000);
  const title =
    findMetaTag(slice, 'og:title')?.replace(/\s*[-|]\s*Pinterest.*$/i, '').trim() ||
    'Pinterest Pin';
  const description = findMetaTag(slice, 'og:description') || '';
  const ogImage = findMetaTag(slice, 'og:image');
  const ogVideo = findMetaTag(slice, 'og:video:secure_url') || findMetaTag(slice, 'og:video');

  const seen = new Set<string>();
  const variants: MediaVariant[] = [];

  const pushUrl = (raw: string | undefined) => {
    if (!raw) return;
    const v = buildVariant(raw, 'html');
    if (!v || seen.has(v.url)) return;
    seen.add(v.url);
    variants.push(v);
  };

  pushUrl(ogVideo);
  pushUrl(ogImage);

  // Extract all pinimg video (.mp4 / .m3u8) and original/HD image/gif URLs (handles JSON-escaped slashes too)
  const videoRegex = /https:(?:\\\/\\\/|\\u002F\\u002F|\/\/)v1?\.pinimg\.com(?:\\\/|\\u002F|\/)videos[^\s"'<>\\)]*?\.(?:mp4|m3u8)/gi;
  for (const match of slice.matchAll(videoRegex)) {
    pushUrl(match[0]);
  }

  // Fallback for escaped slashes inside JSON props
  const looseVideoRegex = /https:[^"'\s<>]{0,12}v1?\.pinimg\.com[^"'\s<>]{0,220}\.(?:mp4|m3u8)/gi;
  for (const match of slice.matchAll(looseVideoRegex)) {
    pushUrl(match[0]);
  }

  const imgRegex = /https:(?:\\\/\\\/|\\u002F\\u002F|\/\/)i\.pinimg\.com(?:\\\/|\\u002F|\/)(?:originals|736x|1200x|564x)[^\s"'<>)]*?\.(?:jpg|jpeg|png|gif|webp)/gi;
  for (const match of slice.matchAll(imgRegex)) {
    pushUrl(match[0]);
  }

  const sorted = sortMediaVariants(variants);
  const mediaType: MediaKind = sorted.some((v) => v.kind === 'video')
    ? 'video'
    : sorted.some((v) => v.kind === 'gif')
      ? 'gif'
      : 'image';

  const thumb =
    sorted.find((v) => v.kind === 'image')?.url ||
    (ogImage && isAllowedPinimgMediaUrl(ogImage)?.toString()) ||
    undefined;

  // Dedupe id collisions cleanly
  const uniqueVariants = sorted.map((v, idx) => ({ ...v, id: `${v.format}_${v.widthScore}_${idx}` }));

  void finalUrl;
  return {
    title: title.slice(0, 160),
    description: description.slice(0, 400),
    thumbnailUrl: thumb,
    mediaType,
    variants: uniqueVariants.slice(0, 24),
  };
}

/**
 * Parses pasted text containing Pinterest CDN URLs, DevTools console.table output,
 * or JSON arrays returned by getHDVideoLinks().
 */
export function parsePastedStreamUrls(rawText: string): MediaVariant[] {
  const cleanedInput = rawText.trim();
  if (!cleanedInput) return [];
  const urlMatches = cleanedInput.match(/https:\/\/[a-z0-9-]*\.?pinimg\.com\/[^\s"'<>),;\]}]+/gi) ?? [];
  const seen = new Set<string>();
  const variants: MediaVariant[] = [];

  for (const raw of urlMatches) {
    const sanitized = raw.replace(/[.,;]+$/, '');
    const v = buildVariant(sanitized, 'pasted');
    if (!v || seen.has(v.url)) continue;
    seen.add(v.url);
    variants.push(v);
  }

  return sortMediaVariants(variants).map((v, idx) => ({
    ...v,
    id: `pasted_${v.format}_${v.widthScore}_${idx}`,
  }));
}

export function buildFfmpegCommand(streamUrl: string, title = 'pinterest-video', tags = ''): string {
  const filename = sanitizeDownloadFilename(title, 'mp4');
  // Single-quote shell-safe escaping for copy-paste convenience
  const safeUrl = streamUrl.replace(/'/g, "'\\''");
  const safeTitle = title.replace(/'/g, "'\\''").slice(0, 120);
  const safeTags = tags.replace(/'/g, "'\\''").slice(0, 240);
  const metaFlags = `-map_metadata -1 -metadata title='${safeTitle}'${safeTags ? ` -metadata comment='${safeTags}'` : ''}`;
  return `ffmpeg -headers $'Referer: https://www.pinterest.com/\\r\\n' -i '${safeUrl}' ${metaFlags} -c copy -bsf:a aac_adtstoasc -movflags +faststart '${filename}'`;
}

export interface CustomVideoMetadata {
  title?: string;
  description?: string;
  tags?: string;
  artist?: string;
  genre?: string;
}

/**
 * Builds strict shell-free ffmpeg args that strip ALL original container metadata
 * (-map_metadata -1) and write the user's custom SEO metadata into the MP4 output.
 */
export function buildMetadataScrubFfmpegArgs(params: {
  input: string;
  outputPath: string;
  isRemoteUrl: boolean;
  metadata?: CustomVideoMetadata;
}): string[] {
  const clean = (val: string | undefined, max = 300) =>
    (val || '').replace(/[\r\n\0]+/g, ' ').trim().slice(0, max);

  const title = clean(params.metadata?.title, 160);
  const description = clean(params.metadata?.description, 500);
  const tags = clean(params.metadata?.tags, 320);
  const artist = clean(params.metadata?.artist, 100);
  const genre = clean(params.metadata?.genre, 60);

  const args: string[] = ['-nostdin', '-y', '-loglevel', 'error'];
  if (params.isRemoteUrl) {
    args.push(
      '-headers',
      'Referer: https://www.pinterest.com/\r\n',
      '-protocol_whitelist',
      'https,httpproxy,tls,tcp',
    );
  }
  args.push('-i', params.input, '-map_metadata', '-1');

  if (title) args.push('-metadata', `title=${title}`);
  if (description) args.push('-metadata', `description=${description}`, '-metadata', `synopsis=${description}`);
  if (tags) args.push('-metadata', `comment=${tags}`, '-metadata', `keywords=${tags}`);
  if (artist) args.push('-metadata', `artist=${artist}`, '-metadata', `author=${artist}`);
  if (genre) args.push('-metadata', `genre=${genre}`);
  args.push('-metadata', `date=${new Date().toISOString().slice(0, 10)}`);

  args.push('-c', 'copy', '-movflags', '+faststart', params.outputPath);
  return args;
}

export function buildSmartPinterestSearchUrl(query: string): string {
  const q = query.trim();
  return `https://www.pinterest.com/search/videos/?q=${encodeURIComponent(q)}&rs=typed`;
}

/**
 * Predicts Pinterest audio stream URL for split .cmfv/.cmfa HLS playlists when needed.
 */
export function inferPinterestAudioUrl(videoStreamUrl: string): string | null {
  if (!isAllowedPinimgMediaUrl(videoStreamUrl)) return null;
  if (!/_\d{3,4}w\.(?:m3u8|cmfv)$/i.test(videoStreamUrl)) return null;
  return videoStreamUrl.replace(/_\d{3,4}w\.(?:m3u8|cmfv)$/i, '_audio.cmfa');
}

export function buildKeywordScraperSnippet(rawKeywords: string): string {
  const keywords = rawKeywords
    .split(/[,;\n]+/)
    .map((k) => k.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 12);
  const serializedKeywords = JSON.stringify(keywords);
  return `(() => {
  const keywords = ${serializedKeywords}; // Empty [] collects ALL videos on the page
  const seen = new Set();
  const results = [];

  // 1. Collect all v1.pinimg.com HLS (.m3u8) & MP4 video streams recorded by Pinterest player
  const videoResources = performance.getEntriesByType('resource')
    .filter(r => r.name.includes('v1.pinimg.com/videos') && (r.name.endsWith('.m3u8') || r.name.endsWith('.mp4')));

  for (const r of videoResources) {
    if (seen.has(r.name)) continue;
    seen.add(r.name);
    const match = r.name.match(/_(\\d+w)\\.(?:m3u8|mp4)$/);
    const quality = match ? match[1] : (r.name.endsWith('.mp4') ? 'mp4' : 'master');
    results.push({
      quality,
      url: r.name,
      source: 'network',
      score: parseInt(quality) || (quality === 'mp4' ? 900 : 800)
    });
  }

  // 2. Also scan DOM pins matching your keywords for <video> tags
  document.querySelectorAll('[data-test-id="pin"], [data-test-id="visual-content-container"]').forEach(pin => {
    const text = (pin.innerText || '').toLowerCase();
    const matches = keywords.length === 0 || keywords.some(k => text.includes(k));
    if (!matches) return;
    const video = pin.querySelector('video');
    const src = video?.currentSrc || video?.src || video?.querySelector('source')?.src;
    if (src && src.startsWith('https://') && src.includes('pinimg.com') && !seen.has(src)) {
      seen.add(src);
      results.push({ quality: 'dom', url: src, source: 'keyword-match', score: 950 });
    }
  });

  // Sort highest quality first (e.g., 1080w > 720w > 360w)
  results.sort((a, b) => b.score - a.score);
  console.table(results);

  const text = results.map(r => r.url).join('\\n');
  if (text && navigator.clipboard) {
    navigator.clipboard.writeText(text).then(() => console.log('Copied', results.length, 'HD Pinterest video URL(s) to clipboard!'));
  }
  return results;
})();`;
}

export const BROWSER_STREAM_SNIPPET = buildKeywordScraperSnippet('roblox, ai, viral, trending');


