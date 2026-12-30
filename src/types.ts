export type SocialPlatform = 'youtube' | 'tiktok' | 'instagram' | 'facebook' | 'pinterest';

export type VideoQuality = '2160p' | '1440p' | '1080p' | '720p';

export type DownloadPreference = '2160p' | '1440p' | '1080p';

export type AccountStatus = 'connected' | 'disconnected' | 'expired';

export type PublishingMode = 'automatic' | 'manual';

export type JobDeliveryMode = 'direct' | 'draft' | 'manual';

export type PublishJobStatus =
  | 'awaiting_approval'
  | 'queued'
  | 'uploading'
  | 'retry_scheduled'
  | 'draft_saved'
  | 'published'
  | 'failed';

export type NavSection =
  | 'overview'
  | 'accounts'
  | 'library'
  | 'queue'
  | 'scheduler'
  | 'pipeline'
  | 'analytics'
  | 'settings';

export interface PlatformMetadata {
  youtube: {
    title: string;
    description: string;
    hashtags: string[];
    keywords: string[];
    category: string;
  };
  tiktok: {
    caption: string;
    hashtags: string[];
    shortDescription: string;
  };
  instagram: {
    caption: string;
    hashtags: string[];
    coverSuggestion: string;
  };
  facebook: {
    description: string;
    hashtags: string[];
  };
  pinterest: {
    title: string;
    description: string;
    topics: string[];
    board: string;
    destinationLink: string;
  };
}

export interface SocialAccount {
  id: string;
  platform: SocialPlatform;
  label: string;
  accountName: string;
  handle: string;
  avatarUrl: string;
  status: AccountStatus;
  permissionsStatus: string;
  lastSyncedAt: string;
  tokenExpiresInDays: number;
  supportsDirectPublish: boolean;
  auditRequired?: boolean;
  draftOnlyFallback: boolean;
  maxDurationSec: number;
  maxFileSizeMb: number;
  formatSpec: string;
}

export interface VideoAsset {
  id: string;
  title: string;
  niche: string;
  sourceUrl: string;
  sourcePlatform: 'pinterest' | 'upload' | 'authorized_feed';
  thumbnailUrl: string;
  durationSec: number;
  availableQualities: VideoQuality[];
  resolution: VideoQuality;
  requestedQuality: DownloadPreference;
  fallbackApplied: boolean;
  fileSizeMb: number;
  downloadStatus: 'queued' | 'downloading' | 'completed' | 'fallback' | 'failed';
  downloadProgress: number;
  watermarkApplied: boolean;
  approvalStatus: 'pending' | 'approved' | 'rejected' | 'published';
  selectedPlatforms: SocialPlatform[];
  metadata: PlatformMetadata;
  createdAt: string;
}

export interface PublishJob {
  id: string;
  idempotencyKey: string;
  videoId: string;
  videoTitle: string;
  thumbnailUrl: string;
  platform: SocialPlatform;
  mode: JobDeliveryMode;
  status: PublishJobStatus;
  progress: number;
  scheduledFor: string;
  attempts: number;
  maxAttempts: number;
  nextRetryAt?: string;
  errorMessage?: string;
  publishedUrl?: string;
  updatedAt: string;
}

export interface ScheduleConfig {
  videosPerDay: number;
  preset: '1' | '2' | '3' | '5' | '10' | 'custom';
  daysOfWeek: number[]; // 0=Sun..6=Sat
  preferredTimes: string[]; // ['09:00', '13:30', '19:00']
  timezone: string;
  dailyLimit: number;
  weeklyLimit: number;
  duplicateGuard: boolean;
  platformFrequency: Record<SocialPlatform, number>; // max posts/day per platform
}

export interface PipelineStage {
  id: string;
  order: number;
  stageKey:
    | 'discovery'
    | 'download_4k'
    | 'batch_process'
    | 'watermark'
    | 'ai_metadata'
    | 'platform_prep'
    | 'queue'
    | 'auto_publish'
    | 'analytics'
    | 'ai_recommendations';
  label: string;
  description: string;
  enabled: boolean;
  status: 'active' | 'paused' | 'disabled' | 'completed';
  processedCount: number;
  lastRunAt: string;
}

export interface AnalyticsRecord {
  id: string;
  videoId: string;
  videoTitle: string;
  thumbnailUrl: string;
  platform: SocialPlatform;
  publishedDate: string; // YYYY-MM-DD
  videoUrl: string;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  reach: number;
  followersGained: number;
  engagementRate: number;
}

export interface AIRecommendation {
  title: string;
  platform: string;
  impact: string;
  action: string;
}

export interface WatermarkSettings {
  enabled: boolean;
  text: string;
  imageDataUrl: string | null;
  opacity: number; // 0.1 - 1.0
  scale: number; // 0.5 - 2.0
  position: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'center';
}

export interface BrandingSettings {
  brandName: string;
  tagline: string;
  accentHex: string;
  watermark: WatermarkSettings;
  defaultDownloadQuality: DownloadPreference;
  tiktokAudited: boolean;
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  severity: 'info' | 'success' | 'warning' | 'error';
  timestamp: string;
  read: boolean;
}
