import { PlatformMetadata, SocialPlatform } from '../types';

export type AIProviderChoice = 'auto' | 'groq' | 'gemini';

export interface AIProviderStatus {
  groqConfigured: boolean;
  groqModel: string;
  geminiConfigured: boolean;
  geminiModel: string;
  activeDefault: 'groq' | 'gemini' | 'none';
}

export interface PinSearchResult {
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
  // Auto-generated fresh SEO metadata per video
  seoTitle?: string;
  seoDescription?: string;
  seoTags?: string;
  seoCategory?: string;
  seoGenerated?: boolean;
  downloaded?: boolean;
}

export interface AISearchResult {
  query: string;
  pinterestSearchUrl: string;
  searchSuggestions: Array<{ label: string; url: string }>;
  scraperKeywords: string[];
  tags: string[];
  description: string;
  category: string;
  viralHooks: string[];
  suggestedTitle: string;
  citations: Array<{ url: string; title: string }>;
  provider: 'groq' | 'gemini' | null;
  model: string | null;
  aiWarning: string | null;
}

export interface QueueItem {
  id: string;
  title: string;
  sourceUrl: string;
  streamUrl?: string;
  thumbnailUrl?: string;
  tags: string;
  description: string;
  category?: string;
  platforms: SocialPlatform[];
  scheduledFor: string;
  status: 'ready' | 'posted';
  platformCopy?: PlatformMetadata;
  createdAt: string;
}
