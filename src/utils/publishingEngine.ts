import {
  AnalyticsRecord,
  DownloadPreference,
  JobDeliveryMode,
  PublishJob,
  ScheduleConfig,
  SocialPlatform,
  VideoAsset,
  VideoQuality,
} from '../types';

const QUALITY_RANK: Record<VideoQuality, number> = {
  '2160p': 4,
  '1440p': 3,
  '1080p': 2,
  '720p': 1,
};

export const PLATFORM_LABELS: Record<SocialPlatform, string> = {
  youtube: 'YouTube Shorts',
  tiktok: 'TikTok',
  instagram: 'Instagram Reels',
  facebook: 'Facebook Reels',
  pinterest: 'Pinterest Video Pins',
};

export function selectPreferredStreamQuality(
  availableQualities: VideoQuality[],
  preferred: DownloadPreference = '2160p',
): { selectedQuality: VideoQuality; fallbackApplied: boolean } {
  if (availableQualities.length === 0) {
    return { selectedQuality: '1080p', fallbackApplied: preferred === '2160p' };
  }
  const sorted = [...availableQualities].sort((a, b) => QUALITY_RANK[b] - QUALITY_RANK[a]);
  const exact = sorted.find((q) => q === preferred);
  if (exact) {
    return { selectedQuality: exact, fallbackApplied: false };
  }
  const preferredRank = QUALITY_RANK[preferred];
  const highestAllowed = sorted.find((q) => QUALITY_RANK[q] <= preferredRank) ?? sorted[0];
  return {
    selectedQuality: highestAllowed,
    fallbackApplied: QUALITY_RANK[highestAllowed] < preferredRank,
  };
}

export function buildIdempotencyKey(
  videoId: string,
  platform: SocialPlatform,
  scheduledDateKey: string,
): string {
  const cleanVid = videoId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  const cleanDate = scheduledDateKey.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
  return `${cleanVid}_${platform}_${cleanDate}`;
}

export function computeExponentialBackoffMs(
  attempt: number,
  baseMs = 5000,
  maxMs = 30 * 60 * 1000,
): number {
  const safeAttempt = Math.max(1, Math.floor(attempt));
  return Math.min(maxMs, baseMs * Math.pow(2, safeAttempt - 1));
}

export function resolveDeliveryMode(
  platform: SocialPlatform,
  tiktokAudited: boolean,
  requestedDirect = true,
): { mode: JobDeliveryMode; reason?: string } {
  if (!requestedDirect) {
    return { mode: 'manual', reason: 'Manual publishing selected by creator' };
  }
  if (platform === 'tiktok' && !tiktokAudited) {
    return {
      mode: 'draft',
      reason: 'TikTok app audit pending: routed to Draft Upload to comply with public visibility rules.',
    };
  }
  return { mode: 'direct' };
}

export function generateScheduleSlots(params: {
  videos: VideoAsset[];
  platforms: SocialPlatform[];
  config: ScheduleConfig;
  existingKeys: Set<string>;
  startDateIso: string;
  publishingMode: 'automatic' | 'manual';
  tiktokAudited: boolean;
}): { jobs: PublishJob[]; skippedDuplicates: number } {
  const { videos, platforms, config, existingKeys, startDateIso, publishingMode, tiktokAudited } = params;
  const jobs: PublishJob[] = [];
  let skippedDuplicates = 0;

  if (videos.length === 0 || platforms.length === 0 || config.daysOfWeek.length === 0) {
    return { jobs, skippedDuplicates };
  }

  const baseDate = new Date(startDateIso);
  const times = config.preferredTimes.length > 0 ? config.preferredTimes : ['09:00', '14:00', '19:00'];
  const effectivePerDay = Math.max(1, Math.min(config.videosPerDay, config.dailyLimit));
  const dailyCounts = new Map<string, number>();
  const platformDayCounts = new Map<string, number>();
  const seenKeys = new Set(existingKeys);

  let dayOffset = 0;
  let totalScheduled = 0;
  let slotInDay = 0;

  for (const video of videos) {
    if (totalScheduled >= config.weeklyLimit) break;

    // Advance to next allowed weekday with capacity
    while (dayOffset < 60) {
      const candidate = new Date(baseDate);
      candidate.setUTCDate(baseDate.getUTCDate() + dayOffset);
      const dayOfWeek = candidate.getUTCDay();
      const dateStr = candidate.toISOString().slice(0, 10);
      const usedToday = dailyCounts.get(dateStr) ?? 0;
      if (config.daysOfWeek.includes(dayOfWeek) && usedToday < effectivePerDay) {
        break;
      }
      dayOffset += 1;
      slotInDay = 0;
    }

    const slotDate = new Date(baseDate);
    slotDate.setUTCDate(baseDate.getUTCDate() + dayOffset);
    const dateKey = slotDate.toISOString().slice(0, 10);
    const timeStr = times[slotInDay % times.length] || '12:00';
    const [hh, mm] = timeStr.split(':').map((v) => Number(v) || 0);
    slotDate.setUTCHours(hh, mm, 0, 0);
    const scheduledIso = slotDate.toISOString();

    let addedForVideo = 0;
    for (const platform of platforms) {
      const platDayKey = `${dateKey}_${platform}`;
      const platLimit = config.platformFrequency[platform] ?? effectivePerDay;
      if ((platformDayCounts.get(platDayKey) ?? 0) >= platLimit) continue;

      const idempotencyKey = buildIdempotencyKey(video.id, platform, dateKey);
      if (config.duplicateGuard && seenKeys.has(idempotencyKey)) {
        skippedDuplicates += 1;
        continue;
      }

      const delivery = resolveDeliveryMode(platform, tiktokAudited, true);
      const initialStatus =
        publishingMode === 'manual' && video.approvalStatus !== 'approved'
          ? 'awaiting_approval'
          : 'queued';

      jobs.push({
        id: `job_${idempotencyKey}`,
        idempotencyKey,
        videoId: video.id,
        videoTitle: video.title,
        thumbnailUrl: video.thumbnailUrl,
        platform,
        mode: delivery.mode,
        status: initialStatus,
        progress: 0,
        scheduledFor: scheduledIso,
        attempts: 0,
        maxAttempts: 3,
        errorMessage: delivery.reason,
        updatedAt: new Date().toISOString(),
      });

      seenKeys.add(idempotencyKey);
      platformDayCounts.set(platDayKey, (platformDayCounts.get(platDayKey) ?? 0) + 1);
      addedForVideo += 1;
    }

    if (addedForVideo > 0) {
      dailyCounts.set(dateKey, (dailyCounts.get(dateKey) ?? 0) + 1);
      slotInDay += 1;
      totalScheduled += 1;
      if ((dailyCounts.get(dateKey) ?? 0) >= effectivePerDay) {
        dayOffset += 1;
        slotInDay = 0;
      }
    }
  }

  return { jobs, skippedDuplicates };
}

export function computeAnalyticsTotals(records: AnalyticsRecord[]) {
  const totals = records.reduce(
    (acc, r) => {
      acc.views += r.views;
      acc.likes += r.likes;
      acc.comments += r.comments;
      acc.shares += r.shares;
      acc.reach += r.reach;
      acc.followersGained += r.followersGained;
      return acc;
    },
    { views: 0, likes: 0, comments: 0, shares: 0, reach: 0, followersGained: 0 },
  );

  const interactions = totals.likes + totals.comments + totals.shares;
  const engagementRate = totals.views > 0 ? Number(((interactions / totals.views) * 100).toFixed(2)) : 0;

  return {
    ...totals,
    engagementRate,
    postCount: records.length,
  };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  // Mitigate spreadsheet formula injection
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function formatAnalyticsCsv(records: AnalyticsRecord[]): string {
  const header = [
    'Published Date',
    'Platform',
    'Video Title',
    'Views',
    'Likes',
    'Comments',
    'Shares',
    'Engagement Rate (%)',
    'Reach',
    'Followers Gained',
    'Video URL',
  ];
  const rows = records.map((r) => [
    r.publishedDate,
    PLATFORM_LABELS[r.platform],
    r.videoTitle,
    r.views,
    r.likes,
    r.comments,
    r.shares,
    r.engagementRate,
    r.reach,
    r.followersGained,
    r.videoUrl,
  ]);
  return [header, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
}

export function formatCompactNumber(num: number): string {
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return num.toLocaleString();
}

const PINTEREST_HOST_PATTERN = /^(?:www\.|[a-z]{2,3}\.)?pinterest\.(?:com|co\.uk|ca|de|fr|es|it|jp|com\.au|com\.mx|at|ch|nl|se|dk|no|fi|pl|pt|ie|nz|cl|co|ru|kr)$/;

export function isAllowedPinterestUrl(rawUrl: string): URL | null {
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

export interface ExtractedPinMeta {
  title?: string;
  description?: string;
  imageUrl?: string;
  directVideoUrl?: string;
}

function decodeBasicEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

function safeHttpsUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  try {
    const decoded = decodeBasicEntities(raw);
    const parsed = new URL(decoded);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password
      ? parsed.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

function findMetaTagContent(html: string, key: string): string | undefined {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patternA = new RegExp(
    `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']{1,600})["'][^>]*>`,
    'i',
  );
  const patternB = new RegExp(
    `<meta[^>]+content=["']([^"']{1,600})["'][^>]+(?:property|name)=["']${escaped}["'][^>]*>`,
    'i',
  );
  const match = patternA.exec(html) || patternB.exec(html);
  return match?.[1] ? decodeBasicEntities(match[1]) : undefined;
}

export function extractOpenGraphMeta(html: string): ExtractedPinMeta {
  const slice = html.slice(0, 250_000);
  const title = findMetaTagContent(slice, 'og:title');
  const description = findMetaTagContent(slice, 'og:description');
  const imageUrl = safeHttpsUrl(findMetaTagContent(slice, 'og:image'));
  const directVideoUrl = safeHttpsUrl(
    findMetaTagContent(slice, 'og:video:secure_url') || findMetaTagContent(slice, 'og:video'),
  );
  return {
    ...(title ? { title: title.slice(0, 180) } : {}),
    ...(description ? { description: description.slice(0, 320) } : {}),
    ...(imageUrl ? { imageUrl } : {}),
    ...(directVideoUrl ? { directVideoUrl } : {}),
  };
}

