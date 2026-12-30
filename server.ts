import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import express from 'express';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import {
  AIProviderChoice,
  extractJsonObject,
  getAIProviderStatus,
  runAI,
} from './server/aiProvider.ts';
import {
  clampSearchLimit,
  getPinterestProviderStatus,
  parseRawConsoleJson,
  searchPinterest,
} from './server/pinterestSearch.ts';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  SocialPlatform,
  consumeOAuthState,
  createOAuthState,
  getRedirectUri,
  getSessionPlatforms,
  isAllowedRequestOrigin,
  removePlatformToken,
  renderOAuthCallbackHtml,
  savePlatformToken,
} from './server/oauthHelpers.ts';
import {
  CustomVideoMetadata,
  buildMetadataScrubFfmpegArgs,
  buildSmartPinterestSearchUrl,
  isAllowedPinimgHlsUrl,
  isAllowedPinimgMediaUrl,
  isAllowedPinterestPageUrl,
  parsePastedStreamUrls,
  parsePinterestMediaFromHtml,
  sanitizeDownloadFilename,
} from './src/utils/pinterestParser.ts';

dotenv.config();

const VALID_PLATFORMS = new Set<SocialPlatform>([
  'youtube',
  'tiktok',
  'instagram',
  'facebook',
  'pinterest',
]);

interface ProviderConfig {
  label: string;
  clientIdEnv: string;
  clientSecretEnv: string;
  authorizeUrl: string;
  tokenUrl: string;
  scope: string;
  usesClientKey?: boolean;
  defaultHandlePrefix: string;
  permissionsLabel: string;
}

const PROVIDERS: Record<SocialPlatform, ProviderConfig> = {
  youtube: {
    label: 'YouTube Shorts',
    clientIdEnv: 'GOOGLE_CLIENT_ID',
    clientSecretEnv: 'GOOGLE_CLIENT_SECRET',
    authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    scope: 'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly',
    defaultHandlePrefix: '@',
    permissionsLabel: 'Upload Shorts & Read Analytics',
  },
  tiktok: {
    label: 'TikTok',
    clientIdEnv: 'TIKTOK_CLIENT_KEY',
    clientSecretEnv: 'TIKTOK_CLIENT_SECRET',
    authorizeUrl: 'https://www.tiktok.com/v2/auth/authorize/',
    tokenUrl: 'https://open.tiktokapis.com/v2/oauth/token/',
    scope: 'user.info.basic,video.upload,video.publish',
    usesClientKey: true,
    defaultHandlePrefix: '@',
    permissionsLabel: 'Draft Upload & Direct Post (Audit gated)',
  },
  instagram: {
    label: 'Instagram Reels',
    clientIdEnv: 'META_APP_ID',
    clientSecretEnv: 'META_APP_SECRET',
    authorizeUrl: 'https://www.facebook.com/v21.0/dialog/oauth',
    tokenUrl: 'https://graph.facebook.com/v21.0/oauth/access_token',
    scope: 'instagram_basic,instagram_content_publish,pages_show_list',
    defaultHandlePrefix: '@',
    permissionsLabel: 'Reels Publishing & Insights',
  },
  facebook: {
    label: 'Facebook Reels',
    clientIdEnv: 'META_APP_ID',
    clientSecretEnv: 'META_APP_SECRET',
    authorizeUrl: 'https://www.facebook.com/v21.0/dialog/oauth',
    tokenUrl: 'https://graph.facebook.com/v21.0/oauth/access_token',
    scope: 'pages_show_list,pages_manage_posts,pages_read_engagement',
    defaultHandlePrefix: '',
    permissionsLabel: 'Page Reels & Engagement API',
  },
  pinterest: {
    label: 'Pinterest Video Pins',
    clientIdEnv: 'PINTEREST_APP_ID',
    clientSecretEnv: 'PINTEREST_APP_SECRET',
    authorizeUrl: 'https://www.pinterest.com/oauth/',
    tokenUrl: 'https://api.pinterest.com/v5/oauth/token',
    scope: 'boards:read,pins:read,pins:write,user_accounts:read',
    defaultHandlePrefix: '@',
    permissionsLabel: 'Boards & Video Pins Read/Write',
  },
};

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

const app = express();
// Trust Nginx reverse proxy so Secure cookies emit reliably over X-Forwarded-Proto: https
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

// 1. OAuth configuration summary (booleans only, never secrets)
app.get('/api/oauth/config', (_req, res) => {
  const redirectUri = getRedirectUri('/auth/callback');
  const platforms = (Object.keys(PROVIDERS) as SocialPlatform[]).map((platform) => {
    const cfg = PROVIDERS[platform];
    return {
      platform,
      label: cfg.label,
      configured: Boolean(process.env[cfg.clientIdEnv] && process.env[cfg.clientSecretEnv]),
      requiredEnvVars: [cfg.clientIdEnv, cfg.clientSecretEnv],
      scope: cfg.scope,
    };
  });
  res.json({ redirectUri, platforms });
});

// 2. Get provider OAuth authorization URL
app.get('/api/auth/url/:platform', (req, res) => {
  const platform = req.params['platform'] as SocialPlatform;
  if (!VALID_PLATFORMS.has(platform)) {
    res.status(400).json({ error: 'Unsupported platform' });
    return;
  }

  const cfg = PROVIDERS[platform];
  const clientId = process.env[cfg.clientIdEnv];
  const clientSecret = process.env[cfg.clientSecretEnv];
  const redirectUri = getRedirectUri('/auth/callback');

  if (!clientId || !clientSecret) {
    res.status(400).json({
      configured: false,
      error: `${cfg.label} OAuth credentials (${cfg.clientIdEnv}, ${cfg.clientSecretEnv}) are not yet configured in Settings > Secrets.`,
      requiredEnvVars: [cfg.clientIdEnv, cfg.clientSecretEnv],
      redirectUri,
    });
    return;
  }

  const { state, nonce } = createOAuthState(platform);
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_BASE,
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: cfg.scope,
    state,
  });
  if (cfg.usesClientKey) {
    params.set('client_key', clientId);
  } else {
    params.set('client_id', clientId);
  }
  if (platform === 'youtube') {
    params.set('access_type', 'offline');
    params.set('prompt', 'consent');
  }

  res.json({ configured: true, url: `${cfg.authorizeUrl}?${params.toString()}` });
});

// 3. Shared OAuth callback (register with and without trailing slash)
app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

  const platform = consumeOAuthState(state, stateNonce);
  if (error || !code || !platform) {
    res.status(400).type('html').send(renderOAuthCallbackHtml(false, platform ?? undefined, error || 'Invalid or expired OAuth state'));
    return;
  }

  const cfg = PROVIDERS[platform];
  const clientId = process.env[cfg.clientIdEnv] || '';
  const clientSecret = process.env[cfg.clientSecretEnv] || '';
  const redirectUri = getRedirectUri('/auth/callback');

  try {
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
    });
    if (cfg.usesClientKey) {
      body.set('client_key', clientId);
      body.set('client_secret', clientSecret);
    } else if (platform !== 'pinterest') {
      body.set('client_id', clientId);
      body.set('client_secret', clientSecret);
    }

    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
    };
    if (platform === 'pinterest') {
      headers['Authorization'] = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`;
    }

    const tokenResp = await fetch(cfg.tokenUrl, { method: 'POST', headers, body });
    const tokenData = (await tokenResp.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };

    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || 'Token exchange failed');
    }

    const existingSid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const sessionId = existingSid || crypto.randomBytes(32).toString('hex');

    savePlatformToken(sessionId, {
      platform,
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      accountName: `${cfg.label} Connected Account`,
      handle: `${cfg.defaultHandlePrefix}authorized_${platform}`,
      expiresAt: tokenData.expires_in ? Date.now() + tokenData.expires_in * 1000 : undefined,
      connectedAt: new Date().toISOString(),
      permissionsStatus: cfg.permissionsLabel,
    });

    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.type('html').send(renderOAuthCallbackHtml(true, platform));
  } catch (err) {
    console.error(`OAuth callback error (${platform}):`, err);
    res.status(500).type('html').send(renderOAuthCallbackHtml(false, platform, 'Token exchange failed'));
  }
});

// 4. Current connected session accounts
app.get('/api/auth/status', (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  res.json({ connected: getSessionPlatforms(sid) });
});

// 5. Disconnect platform (Origin-checked CSRF guard)
app.post('/api/auth/logout/:platform', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const platform = req.params['platform'] as SocialPlatform;
  if (!VALID_PLATFORMS.has(platform)) {
    res.status(400).json({ error: 'Unsupported platform' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  removePlatformToken(sid, platform);
  res.json({ ok: true, platform });
});

function parseProviderChoice(raw: unknown): AIProviderChoice {
  if (raw === 'groq' || raw === 'gemini' || raw === 'auto') return raw;
  return 'auto';
}

function safeDecodeHeader(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  try {
    return decodeURIComponent(val).replace(/[\r\n\0]+/g, ' ').trim().slice(0, maxLen);
  } catch {
    return val.replace(/[\r\n\0]+/g, ' ').trim().slice(0, maxLen);
  }
}

function sanitizeCustomMetadata(raw: unknown): CustomVideoMetadata {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const clip = (v: unknown, max: number) =>
    typeof v === 'string' ? v.replace(/[\r\n\0]+/g, ' ').trim().slice(0, max) : '';
  return {
    title: clip(obj['title'], 160),
    description: clip(obj['description'], 500),
    tags: clip(obj['tags'], 320),
    artist: clip(obj['artist'], 100),
    genre: clip(obj['genre'], 60),
  };
}

// 5b. AI provider availability (booleans only, never exposes secrets)
app.get('/api/ai/status', (_req, res) => {
  res.json(getAIProviderStatus());
});

// 6. AI Platform-Specific Metadata Generator (Groq or Gemini)
app.post('/api/ai/metadata', async (req, res) => {
  try {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 200) : '';
    const niche = typeof req.body?.niche === 'string' ? req.body.niche.trim().slice(0, 80) : 'Lifestyle & Creator';
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 400) : '';
    const brandName = typeof req.body?.brandName === 'string' ? req.body.brandName.trim().slice(0, 80) : 'Creator';
    const provider = parseProviderChoice(req.body?.provider);

    if (!title) {
      res.status(400).json({ error: 'Video title is required' });
      return;
    }

    const schema = {
      type: 'object',
      properties: {
        youtube: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            description: { type: 'string' },
            hashtags: { type: 'array', items: { type: 'string' } },
            keywords: { type: 'array', items: { type: 'string' } },
            category: { type: 'string' },
          },
          required: ['title', 'description', 'hashtags', 'keywords', 'category'],
        },
        tiktok: {
          type: 'object',
          properties: {
            caption: { type: 'string' },
            hashtags: { type: 'array', items: { type: 'string' } },
            shortDescription: { type: 'string' },
          },
          required: ['caption', 'hashtags', 'shortDescription'],
        },
        instagram: {
          type: 'object',
          properties: {
            caption: { type: 'string' },
            hashtags: { type: 'array', items: { type: 'string' } },
            coverSuggestion: { type: 'string' },
          },
          required: ['caption', 'hashtags', 'coverSuggestion'],
        },
        facebook: {
          type: 'object',
          properties: {
            description: { type: 'string' },
            hashtags: { type: 'array', items: { type: 'string' } },
          },
          required: ['description', 'hashtags'],
        },
        pinterest: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            description: { type: 'string' },
            topics: { type: 'array', items: { type: 'string' } },
            board: { type: 'string' },
            destinationLink: { type: 'string' },
          },
          required: ['title', 'description', 'topics', 'board', 'destinationLink'],
        },
      },
      required: ['youtube', 'tiktok', 'instagram', 'facebook', 'pinterest'],
    };

    const result = await runAI({
      provider,
      system:
        'You are an expert short-form social media strategist. Generate concise, authentic, high-reach, platform-native metadata without buzzword stuffing. Always respond with valid JSON matching the requested object shape.',
      prompt: `Generate platform-specific publishing metadata for a vertical short video.
Title/Concept: ${title}
Niche: ${niche}
Brand/Author: ${brandName}
Extra context: ${notes || 'High-retention vertical short video optimized for discovery.'}
Return strict JSON with keys:
- youtube: { title, description, hashtags: string[], keywords: string[], category }
- tiktok: { caption, hashtags: string[], shortDescription }
- instagram: { caption, hashtags: string[], coverSuggestion }
- facebook: { description, hashtags: string[] }
- pinterest: { title, description, topics: string[], board, destinationLink }`,
      jsonMode: true,
      jsonSchema: schema,
      maxTokens: 1400,
    });

    const parsed = extractJsonObject(result.text);
    res.json({ metadata: parsed, provider: result.provider, model: result.model });
  } catch (err) {
    console.error('AI metadata error:', err);
    const msg = err instanceof Error ? err.message : 'Failed to generate AI metadata';
    res.status(err instanceof Error && msg.includes('not configured') ? 503 : 500).json({ error: msg });
  }
});

// 6b. Smart AI Discovery Search (expands trending tags/hooks, direct Pinterest video search URL, optional grounded links)
app.post('/api/ai/search', async (req, res) => {
  const query = typeof req.body?.query === 'string' ? req.body.query.trim().slice(0, 200) : '';
  const provider = parseProviderChoice(req.body?.provider);
  if (!query) {
    res.status(400).json({ error: 'Enter a topic or niche to search (for example: "trending AI Roblox obby video").' });
    return;
  }

  const pinterestSearchUrl = buildSmartPinterestSearchUrl(query);
  const fallbackKeywords = query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w: string) => w.length > 1)
    .slice(0, 8);

  const searchSuggestions = [
    {
      label: query,
      url: pinterestSearchUrl,
    },
    {
      label: `${query} viral`,
      url: buildSmartPinterestSearchUrl(`${query} viral`),
    },
    {
      label: `${query} shorts edit`,
      url: buildSmartPinterestSearchUrl(`${query} shorts edit`),
    },
  ];

  const status = getAIProviderStatus();
  if (!status.groqConfigured && !status.geminiConfigured) {
    res.json({
      ok: true,
      query,
      pinterestSearchUrl,
      searchSuggestions,
      scraperKeywords: fallbackKeywords,
      tags: fallbackKeywords.map((k: string) => `#${k}`),
      description: `Discover and watch the best ${query} clips curated for vertical short-form feeds.`,
      category: 'Entertainment',
      viralHooks: [],
      suggestedTitle: query,
      citations: [],
      provider: null,
      model: null,
      aiWarning: 'No AI key configured yet. Add GROQ_API_KEY or GEMINI_API_KEY in Settings > Secrets for live AI auto-fill.',
    });
    return;
  }

  let citations: Array<{ url: string; title: string }> = [];
  let aiWarning: string | null = null;
  let usedProvider: 'groq' | 'gemini' | null = null;
  let usedModel: string | null = null;

  // Run optional live grounded web search and structured SEO expansion in parallel with tight timeouts
  const groundedPromise =
    status.geminiConfigured && provider !== 'groq'
      ? runAI({
          provider: 'gemini',
          useSearch: true,
          timeoutMs: 8_000,
          system:
            'You help creators discover real trending Pinterest videos. Only reference real links returned by web search. Never invent pin IDs or fake URLs.',
          prompt: `Find popular, recent, or viral Pinterest video pages or trend references for: "${query}". Summarize the top visual angles and hooks in 3 short bullet points.`,
        })
      : Promise.resolve(null);

  const planPromise = runAI({
    provider: provider === 'auto' ? (status.groqConfigured ? 'groq' : 'gemini') : provider,
    jsonMode: true,
    timeoutMs: 12_000,
    system:
      'You are a short-form viral content researcher for Pinterest, YouTube Shorts, TikTok, and Reels. Return strictly valid JSON with no markdown commentary.',
    prompt: `Topic: "${query}"
Return strict JSON with:
{
  "suggestedTitle": "catchy clean SEO title under 70 chars",
  "description": "compelling 2-sentence SEO description for short-form video feeds",
  "category": "single best platform category e.g. Gaming, Lifestyle, Design, Entertainment, Education",
  "searchQueries": ["3-4 sharper Pinterest video search queries"],
  "scraperKeywords": ["4-8 single lowercase keywords"],
  "hashtags": ["8-10 high-reach hashtags starting with #"],
  "viralHooks": ["3 punchy first-2-second video hooks"]
}`,
    maxTokens: 750,
  });

  const [groundedOutcome, planOutcome] = await Promise.allSettled([groundedPromise, planPromise]);

  if (groundedOutcome.status === 'fulfilled' && groundedOutcome.value) {
    citations = groundedOutcome.value.citations;
    usedProvider = groundedOutcome.value.provider;
    usedModel = groundedOutcome.value.model;
  } else if (groundedOutcome.status === 'rejected') {
    const err = groundedOutcome.reason;
    aiWarning = `Live web search unavailable: ${err instanceof Error ? err.message : 'rate limited'}`;
  }

  try {
    if (planOutcome.status === 'rejected') {
      throw planOutcome.reason;
    }
    const plan = planOutcome.value;
    usedProvider = plan.provider;
    usedModel = plan.model;
    const parsed = extractJsonObject<{
      suggestedTitle?: string;
      description?: string;
      category?: string;
      searchQueries?: string[];
      scraperKeywords?: string[];
      hashtags?: string[];
      viralHooks?: string[];
    }>(plan.text);

    const queries = Array.isArray(parsed.searchQueries)
      ? parsed.searchQueries.filter((q): q is string => typeof q === 'string' && q.trim().length > 0).slice(0, 5)
      : [];
    const mergedSuggestions = [
      { label: query, url: pinterestSearchUrl },
      ...queries.map((q) => ({ label: q.trim(), url: buildSmartPinterestSearchUrl(q) })),
    ].filter((item, idx, arr) => arr.findIndex((x) => x.url === item.url) === idx);

    res.json({
      ok: true,
      query,
      pinterestSearchUrl,
      searchSuggestions: mergedSuggestions,
      scraperKeywords:
        Array.isArray(parsed.scraperKeywords) && parsed.scraperKeywords.length > 0
          ? parsed.scraperKeywords.filter((k): k is string => typeof k === 'string').map((k) => k.trim().toLowerCase()).slice(0, 10)
          : fallbackKeywords,
      tags: Array.isArray(parsed.hashtags)
        ? parsed.hashtags.filter((t): t is string => typeof t === 'string').slice(0, 12)
        : fallbackKeywords.map((k: string) => `#${k}`),
      description:
        typeof parsed.description === 'string' && parsed.description.trim()
          ? parsed.description.trim().slice(0, 400)
          : `Watch the best ${query} highlights curated for high retention and shares.`,
      category:
        typeof parsed.category === 'string' && parsed.category.trim()
          ? parsed.category.trim().slice(0, 60)
          : 'Entertainment',
      viralHooks: Array.isArray(parsed.viralHooks)
        ? parsed.viralHooks.filter((h): h is string => typeof h === 'string').slice(0, 5)
        : [],
      suggestedTitle: typeof parsed.suggestedTitle === 'string' && parsed.suggestedTitle.trim() ? parsed.suggestedTitle.trim() : query,
      citations,
      provider: usedProvider,
      model: usedModel,
      aiWarning,
    });
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'AI expansion failed.';
    res.json({
      ok: true,
      query,
      pinterestSearchUrl,
      searchSuggestions,
      scraperKeywords: fallbackKeywords,
      tags: fallbackKeywords.map((k: string) => `#${k}`),
      description: `Watch the best ${query} highlights curated for high retention and shares.`,
      category: 'Entertainment',
      viralHooks: [],
      suggestedTitle: query,
      citations,
      provider: usedProvider,
      model: usedModel,
      aiWarning: aiWarning ? `${aiWarning} | ${errMsg}` : errMsg,
    });
  }
});

// 6c. Built-in Keyless Pinterest Video JSON Search + Optional Custom Provider + Raw Console JSON Import
app.get('/api/pinterest/provider-status', (_req, res) => {
  res.json(getPinterestProviderStatus());
});

app.get('/api/pinterest/search', async (req, res) => {
  const query = typeof req.query['q'] === 'string' ? req.query['q'].trim().slice(0, 200) : '';
  const limit = clampSearchLimit(req.query['limit'], 10);

  if (!query) {
    res.status(400).json({ success: false, error: 'Please enter a search keyword.' });
    return;
  }

  const providerStatus = getPinterestProviderStatus();
  try {
    const results = await searchPinterest(query, limit);
    res.json({
      success: true,
      configured: true,
      mode: providerStatus.mode,
      query,
      count: results.length,
      results,
    });
  } catch (err) {
    console.error('Pinterest search failed:', err);
    res.status(502).json({
      success: false,
      configured: true,
      mode: providerStatus.mode,
      count: 0,
      results: [],
      error:
        err instanceof Error
          ? `${err.message} You can also paste raw JSON from your browser console below.`
          : 'Pinterest search is temporarily unavailable. Paste raw console JSON below instead.',
    });
  }
});

app.post('/api/pinterest/import-json', (req, res) => {
  const raw = typeof req.body?.raw === 'string' ? req.body.raw : JSON.stringify(req.body?.raw ?? '');
  const limit = clampSearchLimit(req.body?.limit, 30);
  if (!raw || raw.trim().length < 5) {
    res.status(400).json({ success: false, error: 'Paste raw Pinterest JSON or v1.pinimg.com video URLs first.' });
    return;
  }
  const results = parseRawConsoleJson(raw, limit);
  if (results.length === 0) {
    res.status(400).json({
      success: false,
      error: 'No valid https://*.pinimg.com video URLs found in the pasted JSON or console output.',
    });
    return;
  }
  res.json({
    success: true,
    mode: 'console_json',
    count: results.length,
    results,
  });
});

// 6d. Batch Per-Video AI Metadata Generator (unique title, description, hashtags, category per scraped video)
function buildFallbackVideoSeo(topic: string, item: { title?: string; description?: string; altText?: string }, index: number) {
  const cleanTopic = topic.trim() || 'Trending';
  const rawTitle = (item.title || item.altText || `${cleanTopic} Clip ${index + 1}`).replace(/#\S+/g, '').replace(/\s+/g, ' ').trim();
  const shortTitle = rawTitle.length > 62 ? `${rawTitle.slice(0, 59).trim()}...` : rawTitle || `${cleanTopic} Clip ${index + 1}`;
  const topicWords = `${cleanTopic} ${rawTitle}`
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !['the', 'and', 'for', 'with', 'from', 'clip', 'video', 'videos'].includes(w));
  const uniqueTags = Array.from(new Set([...topicWords.slice(0, 5), 'shorts', 'viral', 'trending', 'reels'])).slice(0, 8);
  const guessCategory = /roblox|minecraft|game|gaming|obby|fortnite|valorant/i.test(`${cleanTopic} ${rawTitle}`)
    ? 'Gaming'
    : /desk|room|decor|setup|interior|aesthetic/i.test(`${cleanTopic} ${rawTitle}`)
      ? 'Lifestyle'
      : /tutorial|tips|how to|guide|learn/i.test(`${cleanTopic} ${rawTitle}`)
        ? 'Education'
        : /3d|animation|art|design|render/i.test(`${cleanTopic} ${rawTitle}`)
          ? 'Design'
          : 'Entertainment';

  return {
    seoTitle: shortTitle,
    seoDescription: `${shortTitle}. Curated ${cleanTopic} highlight prepared for vertical feeds with clean container metadata. Watch till the end and follow for more!`,
    seoTags: uniqueTags.map((t) => `#${t}`).join(' '),
    seoCategory: guessCategory,
  };
}

app.post('/api/ai/batch-metadata', async (req, res) => {
  const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim().slice(0, 120) : 'Trending Video';
  const provider = parseProviderChoice(req.body?.provider);
  const rawVideos = Array.isArray(req.body?.videos) ? req.body.videos.slice(0, 30) : [];

  if (rawVideos.length === 0) {
    res.status(400).json({ error: 'No videos provided for metadata generation.' });
    return;
  }

  const normalized: Array<{ id: string; title: string; description: string; altText: string }> = rawVideos.map(
    (v: Record<string, unknown>, idx: number) => ({
      id: typeof v?.['id'] === 'string' ? v['id'].slice(0, 120) : `v_${idx + 1}`,
      title: typeof v?.['title'] === 'string' ? v['title'].slice(0, 160) : '',
      description: typeof v?.['description'] === 'string' ? v['description'].slice(0, 220) : '',
      altText: typeof v?.['altText'] === 'string' ? v['altText'].slice(0, 180) : '',
    }),
  );

  const fallbackItems = normalized.map((item, idx) => ({
    id: item.id,
    ...buildFallbackVideoSeo(topic, item, idx),
  }));

  const status = getAIProviderStatus();
  if (!status.groqConfigured && !status.geminiConfigured) {
    res.json({
      ok: true,
      items: fallbackItems,
      provider: null,
      warning: 'Generated smart metadata locally (add GROQ_API_KEY or GEMINI_API_KEY for AI rewriting).',
    });
    return;
  }

  try {
    const promptLines = normalized.map(
      (v, i) => `${i + 1}. id="${v.id}" | title="${v.title}" | alt="${v.altText}" | desc="${v.description}"`,
    );
    const result = await runAI({
      provider: provider === 'auto' ? (status.groqConfigured ? 'groq' : 'gemini') : provider,
      jsonMode: true,
      timeoutMs: 12_000,
      maxTokens: 1600,
      system:
        'You write unique, original, high-reach short-form SEO metadata for each video so every clip feels fresh. Return strictly valid JSON only.',
      prompt: `Topic: "${topic}"
For EVERY video below, write a distinct, catchy SEO title (max 65 chars), a fresh 2-sentence description, 6-8 relevant hashtags starting with #, and 1 category (Gaming, Entertainment, Lifestyle, Design, Education, Music, Sports, Tech).

Videos:
${promptLines.join('\n')}

Return strict JSON:
{
  "items": [
    {
      "id": "exact id from list",
      "seoTitle": "fresh title",
      "seoDescription": "fresh 2-sentence description",
      "seoTags": "#tag1 #tag2 #tag3 #shorts #viral",
      "seoCategory": "Gaming"
    }
  ]
}`,
    });

    const parsed = extractJsonObject<{ items?: Array<Record<string, unknown>> }>(result.text);
    const aiMap = new Map<string, Record<string, unknown>>();
    if (Array.isArray(parsed.items)) {
      for (const row of parsed.items) {
        if (row && typeof row['id'] === 'string') {
          aiMap.set(row['id'], row);
        }
      }
    }

    const merged = normalized.map((item, idx) => {
      const aiRow = aiMap.get(item.id);
      const fb = fallbackItems[idx];
      if (!aiRow) return fb;
      const tagsRaw = aiRow['seoTags'];
      const tagsStr = Array.isArray(tagsRaw)
        ? tagsRaw.filter((t): t is string => typeof t === 'string').join(' ')
        : typeof tagsRaw === 'string'
          ? tagsRaw
          : fb.seoTags;
      return {
        id: item.id,
        seoTitle: typeof aiRow['seoTitle'] === 'string' && aiRow['seoTitle'].trim() ? aiRow['seoTitle'].trim().slice(0, 120) : fb.seoTitle,
        seoDescription:
          typeof aiRow['seoDescription'] === 'string' && aiRow['seoDescription'].trim()
            ? aiRow['seoDescription'].trim().slice(0, 400)
            : fb.seoDescription,
        seoTags: tagsStr.trim().slice(0, 260) || fb.seoTags,
        seoCategory:
          typeof aiRow['seoCategory'] === 'string' && aiRow['seoCategory'].trim()
            ? aiRow['seoCategory'].trim().slice(0, 60)
            : fb.seoCategory,
      };
    });

    res.json({
      ok: true,
      items: merged,
      provider: result.provider,
      model: result.model,
      warning: null,
    });
  } catch (err) {
    res.json({
      ok: true,
      items: fallbackItems,
      provider: null,
      warning: `Used fast local SEO generator (${err instanceof Error ? err.message : 'AI timeout'}). You can edit any field before downloading.`,
    });
  }
});

// 7. AI Performance Recommendations (Groq or Gemini)
app.post('/api/ai/recommendations', async (req, res) => {
  try {
    const summary = req.body?.summary;
    const provider = parseProviderChoice(req.body?.provider);
    if (!summary) {
      res.status(400).json({ error: 'Analytics summary is required' });
      return;
    }

    const result = await runAI({
      provider,
      jsonMode: true,
      system:
        'You are a quantitative social media growth analyst. Provide 4 concise, actionable recommendations tied directly to the provided numbers. Return strict JSON.',
      prompt: `Analyze this multi-platform short-form video performance snapshot and return JSON {"recommendations":[{"title":"","platform":"","impact":"","action":""}]}:\n${JSON.stringify(summary).slice(0, 4000)}`,
      jsonSchema: {
        type: 'object',
        properties: {
          recommendations: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                platform: { type: 'string' },
                impact: { type: 'string' },
                action: { type: 'string' },
              },
              required: ['title', 'platform', 'impact', 'action'],
            },
          },
        },
        required: ['recommendations'],
      },
    });

    res.json({ ...extractJsonObject<Record<string, unknown>>(result.text), provider: result.provider, model: result.model });
  } catch (err) {
    console.error('AI recommendations error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to generate recommendations' });
  }
});

// 8. Real Pinterest Media Extractor (HTML + JSON + v1.pinimg.com MP4/HLS/Original Images)
async function fetchAllowedHtml(
  initialUrl: URL,
  validator: (raw: string) => URL | null,
  maxBytes = 2_500_000,
): Promise<{ html: string; finalUrl: string } | null> {
  let current = initialUrl;
  for (let hops = 0; hops < 5; hops++) {
    const resp = await fetch(current.toString(), {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(8000),
    });

    if (resp.status >= 300 && resp.status < 400) {
      const location = resp.headers.get('location');
      if (!location) return null;
      let nextUrl: URL;
      try {
        nextUrl = new URL(location, current);
      } catch {
        return null;
      }
      const allowed = validator(nextUrl.toString());
      if (!allowed) return null;
      current = allowed;
      continue;
    }

    if (!resp.ok) return null;
    const contentType = resp.headers.get('content-type') || '';
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) return null;

    const reader = resp.body?.getReader();
    if (!reader) return null;
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        chunks.push(value.subarray(0, Math.max(0, maxBytes - (totalBytes - value.byteLength))));
        await reader.cancel();
        break;
      }
      chunks.push(value);
    }
    return { html: Buffer.concat(chunks).toString('utf-8'), finalUrl: current.toString() };
  }
  return null;
}

app.post('/api/pinterest/extract', async (req, res) => {
  const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim().slice(0, 600) : '';
  if (!rawUrl) {
    res.status(400).json({ error: 'Paste a Pinterest link (pinterest.com/pin/... or pin.it/...) or stream URL.' });
    return;
  }

  // Allow direct paste of a v1.pinimg.com / i.pinimg.com media URL right into the main box!
  if (isAllowedPinimgMediaUrl(rawUrl)) {
    const variants = parsePastedStreamUrls(rawUrl);
    const primary = variants[0];
    res.json({
      ok: true,
      sourceUrl: rawUrl,
      finalUrl: rawUrl,
      blocked: false,
      title: primary?.kind === 'video' ? 'Pinterest Video Stream' : 'Pinterest HD Media',
      description: 'Direct Pinterest CDN link detected and ready.',
      mediaType: primary?.kind || 'video',
      thumbnailUrl: primary?.kind === 'image' ? primary.url : undefined,
      variants,
      message:
        primary?.format === 'm3u8'
          ? 'HLS stream detected. Click Download MP4 to convert cleanly via ffmpeg.'
          : 'Direct media link ready to download.',
    });
    return;
  }

  const allowedPage = isAllowedPinterestPageUrl(rawUrl);
  if (!allowedPage) {
    res.status(400).json({
      error: 'Only HTTPS Pinterest links (pinterest.com, pin.it) or pinimg.com media URLs are supported.',
    });
    return;
  }

  try {
    const fetched = await fetchAllowedHtml(allowedPage, isAllowedPinterestPageUrl);
    if (!fetched) {
      res.json({
        ok: false,
        sourceUrl: rawUrl,
        finalUrl: rawUrl,
        blocked: true,
        title: 'Pinterest Pin',
        description: '',
        mediaType: 'video',
        variants: [],
        message:
          'Pinterest blocked automated fetching from this server IP. Use the Browser Stream Extractor below (copy the getHDVideoLinks snippet into DevTools on the pin page and paste the URLs here) to download the real HD MP4 immediately.',
      });
      return;
    }

    const parsed = parsePinterestMediaFromHtml(fetched.html, fetched.finalUrl);
    const hasVideo = parsed.variants.some((v) => v.kind === 'video');
    res.json({
      ok: parsed.variants.length > 0,
      sourceUrl: rawUrl,
      finalUrl: fetched.finalUrl,
      blocked: parsed.variants.length === 0,
      title: parsed.title,
      description: parsed.description,
      mediaType: parsed.mediaType,
      thumbnailUrl: parsed.thumbnailUrl,
      variants: parsed.variants,
      message: hasVideo
        ? 'Detected video streams sorted highest quality first. Click Download to save your clean MP4.'
        : parsed.variants.length > 0
          ? 'Detected watermark-free HD images/GIFs ready to save.'
          : 'No direct media streams appeared in public HTML (Pinterest may require your browser session). Use the Browser Stream Extractor below.',
    });
  } catch (err) {
    console.error('Pinterest extract error:', err);
    res.json({
      ok: false,
      sourceUrl: rawUrl,
      finalUrl: rawUrl,
      blocked: true,
      title: 'Pinterest Pin',
      description: '',
      mediaType: 'video',
      variants: [],
      message:
        'Could not reach Pinterest directly from this server. Use the Browser Stream Extractor below to pull the exact HD streams from your browser.',
    });
  }
});

// 9. Parse pasted DevTools console / getHDVideoLinks() output or raw pinimg URLs
app.post('/api/pinterest/parse-streams', (req, res) => {
  const rawText = typeof req.body?.text === 'string' ? req.body.text.slice(0, 50_000) : '';
  const variants = parsePastedStreamUrls(rawText);
  if (variants.length === 0) {
    res.status(400).json({
      error: 'No valid https://*.pinimg.com video (.m3u8/.mp4) or image links found in the pasted text.',
    });
    return;
  }
  const mediaType = variants.some((v) => v.kind === 'video')
    ? 'video'
    : variants.some((v) => v.kind === 'gif')
      ? 'gif'
      : 'image';
  res.json({
    ok: true,
    mediaType,
    variants,
    thumbnailUrl: variants.find((v) => v.kind === 'image')?.url,
  });
});

// 10. Real Streaming Download Proxy (strictly allowlisted *.pinimg.com HTTPS)
const ALLOWED_MEDIA_CONTENT_TYPES = [
  'video/mp4',
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'application/vnd.apple.mpegurl',
  'application/x-mpegurl',
  'audio/mpegurl',
  'application/octet-stream',
];

app.get('/api/pinterest/download', async (req, res) => {
  const rawUrl = typeof req.query['url'] === 'string' ? req.query['url'].trim() : '';
  const rawFilename = typeof req.query['filename'] === 'string' ? req.query['filename'].trim() : 'pinterest-media';
  let current = isAllowedPinimgMediaUrl(rawUrl);
  if (!current) {
    res.status(400).json({ error: 'Only HTTPS *.pinimg.com media URLs are allowed.' });
    return;
  }

  try {
    let upstream: Response | null = null;
    for (let hops = 0; hops < 4; hops++) {
      const resp = await fetch(current.toString(), {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; SyncFlowStudio/1.0)',
          Referer: 'https://www.pinterest.com/',
        },
        signal: AbortSignal.timeout(25_000),
      });
      if (resp.status >= 300 && resp.status < 400) {
        const loc = resp.headers.get('location');
        if (!loc) break;
        const nextUrl = isAllowedPinimgMediaUrl(new URL(loc, current).toString());
        if (!nextUrl) {
          res.status(403).json({ error: 'Redirect target outside allowed media host.' });
          return;
        }
        current = nextUrl;
        continue;
      }
      upstream = resp;
      break;
    }

    if (!upstream || !upstream.ok || !upstream.body) {
      res.status(502).json({ error: 'Could not download media from Pinterest CDN.' });
      return;
    }

    const contentType = (upstream.headers.get('content-type') || 'application/octet-stream')
      .split(';')[0]
      .trim()
      .toLowerCase();
    if (!ALLOWED_MEDIA_CONTENT_TYPES.includes(contentType)) {
      res.status(415).json({ error: `Unsupported media content type: ${contentType}` });
      return;
    }

    const contentLength = Number(upstream.headers.get('content-length') || '0');
    const MAX_DOWNLOAD_BYTES = 100 * 1024 * 1024;
    if (contentLength > MAX_DOWNLOAD_BYTES) {
      res.status(413).json({ error: 'File exceeds the 100 MB safety limit.' });
      return;
    }

    const extFromPath = path.extname(current.pathname).replace('.', '') || 'mp4';
    const filename = sanitizeDownloadFilename(rawFilename.replace(/\.[^.]+$/, ''), extFromPath);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');

    const reader = upstream.body.getReader();
    let sentBytes = 0;
    req.on('close', () => {
      reader.cancel().catch(() => undefined);
    });
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      sentBytes += value.byteLength;
      if (sentBytes > MAX_DOWNLOAD_BYTES) {
        await reader.cancel();
        res.destroy();
        return;
      }
      if (!res.write(value)) {
        await new Promise<void>((resolve) => res.once('drain', resolve));
      }
    }
    res.end();
  } catch (err) {
    console.error('Download proxy error:', err);
    if (!res.headersSent) {
      res.status(502).json({ error: 'Media download failed or timed out.' });
    } else {
      res.end();
    }
  }
});

// 11. Real Server-Side FFmpeg HLS (.m3u8) -> Clean Metadata-Scrubbed MP4 Converter
app.post('/api/pinterest/convert-hls', (req, res) => {
  const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
  const rawTitle = typeof req.body?.title === 'string' ? req.body.title.trim() : 'pinterest-video';
  const customMeta = sanitizeCustomMetadata(req.body?.metadata);
  if (!customMeta.title && rawTitle) {
    customMeta.title = rawTitle.replace(/[\r\n\0]+/g, ' ').slice(0, 160);
  }
  const validUrl = isAllowedPinimgHlsUrl(rawUrl);

  if (!validUrl) {
    res.status(400).json({ error: 'Only HTTPS *.pinimg.com/*.m3u8 HLS stream URLs are allowed.' });
    return;
  }

  const filename = sanitizeDownloadFilename(customMeta.title || rawTitle, 'mp4');
  const tmpRoot = path.resolve(os.tmpdir());
  const tempPath = path.resolve(tmpRoot, `syncflow_${crypto.randomUUID()}.mp4`);
  if (!tempPath.startsWith(tmpRoot + path.sep)) {
    res.status(500).json({ error: 'Invalid temporary output path.' });
    return;
  }

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    fs.unlink(tempPath, () => undefined);
  };

  const ffmpegArgs = buildMetadataScrubFfmpegArgs({
    input: validUrl.toString(),
    outputPath: tempPath,
    isRemoteUrl: true,
    metadata: customMeta,
  });

  const proc = spawn('/usr/bin/ffmpeg', ffmpegArgs, { shell: false });
  let stderr = '';
  let killedForTimeout = false;

  const timer = setTimeout(() => {
    killedForTimeout = true;
    proc.kill('SIGKILL');
  }, 90_000);

  res.on('close', () => {
    if (!res.writableEnded) {
      proc.kill('SIGKILL');
      cleanup();
    }
  });

  proc.stderr.on('data', (chunk) => {
    if (stderr.length < 2000) {
      stderr += String(chunk);
    }
  });

  proc.on('error', (err) => {
    clearTimeout(timer);
    cleanup();
    console.error('ffmpeg spawn error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Video converter (ffmpeg) could not start on the server.' });
    }
  });

  proc.on('close', (code) => {
    clearTimeout(timer);
    if (killedForTimeout) {
      cleanup();
      if (!res.headersSent) res.status(504).json({ error: 'Video conversion timed out after 90 seconds.' });
      return;
    }
    if (code !== 0 || !fs.existsSync(tempPath)) {
      cleanup();
      console.error('ffmpeg exit error:', code, stderr.slice(0, 400));
      if (!res.headersSent) {
        res.status(502).json({
          error:
            'Could not convert this .m3u8 stream on the server (the link may have expired or blocked server requests). Copy the ffmpeg command to run it locally.',
        });
      }
      return;
    }

    const stat = fs.statSync(tempPath);
    if (stat.size === 0 || stat.size > 120 * 1024 * 1024) {
      cleanup();
      if (!res.headersSent) {
        res.status(stat.size === 0 ? 502 : 413).json({
          error: stat.size === 0 ? 'Converted MP4 was empty.' : 'Converted MP4 exceeds 120 MB limit.',
        });
      }
      return;
    }

    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Content-Length', String(stat.size));
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');

    const stream = fs.createReadStream(tempPath);
    stream.on('close', cleanup);
    stream.on('error', () => {
      cleanup();
      res.destroy();
    });
    stream.pipe(res);
  });
});

// 11b. Real Server-Side Local MP4 Metadata Scrubber & Re-tagger (raw binary up to 60 MB)
app.post(
  '/api/video/scrub-metadata',
  express.raw({ type: ['video/mp4', 'application/octet-stream'], limit: '60mb' }),
  (req, res) => {
    const body = req.body as Buffer;
    if (!Buffer.isBuffer(body) || body.length < 16) {
      res.status(400).json({ error: 'Upload a valid MP4 video file.' });
      return;
    }
    // Check ISO BMFF 'ftyp' box signature to reject arbitrary non-MP4 payloads
    const boxType = body.subarray(4, 8).toString('ascii');
    if (boxType !== 'ftyp') {
      res.status(400).json({ error: 'Only valid MP4 video files are supported.' });
      return;
    }

    const customMeta: CustomVideoMetadata = {
      title: safeDecodeHeader(req.headers['x-meta-title'], 160),
      description: safeDecodeHeader(req.headers['x-meta-description'], 500),
      tags: safeDecodeHeader(req.headers['x-meta-tags'], 320),
      artist: safeDecodeHeader(req.headers['x-meta-artist'], 100),
      genre: safeDecodeHeader(req.headers['x-meta-genre'], 60),
    };
    const filename = sanitizeDownloadFilename(customMeta.title || 'clean-video', 'mp4');

    const tmpRoot = path.resolve(os.tmpdir());
    const id = crypto.randomUUID();
    const tempIn = path.resolve(tmpRoot, `syncflow_in_${id}.mp4`);
    const tempOut = path.resolve(tmpRoot, `syncflow_out_${id}.mp4`);
    if (!tempIn.startsWith(tmpRoot + path.sep) || !tempOut.startsWith(tmpRoot + path.sep)) {
      res.status(500).json({ error: 'Invalid temporary file path.' });
      return;
    }

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      fs.unlink(tempIn, () => undefined);
      fs.unlink(tempOut, () => undefined);
    };

    try {
      fs.writeFileSync(tempIn, body);
    } catch (err) {
      cleanup();
      console.error('Temp write error:', err);
      res.status(500).json({ error: 'Could not buffer uploaded video.' });
      return;
    }

    const ffmpegArgs = buildMetadataScrubFfmpegArgs({
      input: tempIn,
      outputPath: tempOut,
      isRemoteUrl: false,
      metadata: customMeta,
    });

    const proc = spawn('/usr/bin/ffmpeg', ffmpegArgs, { shell: false });
    let stderr = '';
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      proc.kill('SIGKILL');
    }, 60_000);

    res.on('close', () => {
      if (!res.writableEnded) {
        proc.kill('SIGKILL');
        cleanup();
      }
    });

    proc.stderr.on('data', (chunk) => {
      if (stderr.length < 2000) stderr += String(chunk);
    });

    proc.on('error', (err) => {
      clearTimeout(timer);
      cleanup();
      console.error('ffmpeg scrub spawn error:', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Metadata processor (ffmpeg) could not start.' });
      }
    });

    proc.on('close', (code) => {
      clearTimeout(timer);
      if (timedOut) {
        cleanup();
        if (!res.headersSent) res.status(504).json({ error: 'Metadata processing timed out.' });
        return;
      }
      if (code !== 0 || !fs.existsSync(tempOut)) {
        cleanup();
        console.error('ffmpeg scrub error:', code, stderr.slice(0, 400));
        if (!res.headersSent) {
          res.status(400).json({ error: 'Could not process this MP4 file. Ensure it is a valid, uncorrupted MP4.' });
        }
        return;
      }

      const stat = fs.statSync(tempOut);
      if (stat.size === 0 || stat.size > 100 * 1024 * 1024) {
        cleanup();
        if (!res.headersSent) {
          res.status(stat.size === 0 ? 502 : 413).json({
            error: stat.size === 0 ? 'Processed MP4 was empty.' : 'Processed MP4 exceeds size limit.',
          });
        }
        return;
      }

      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Length', String(stat.size));
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');

      const stream = fs.createReadStream(tempOut);
      stream.on('close', cleanup);
      stream.on('error', () => {
        cleanup();
        res.destroy();
      });
      stream.pipe(res);
    });
  },
);

// 12. Real Context-Aware AI Chat Assistant (Groq or Gemini, optional Google Search grounding)
app.post('/api/ai/chat', async (req, res) => {
  try {
    const rawMessages = Array.isArray(req.body?.messages) ? req.body.messages : [];
    const context = typeof req.body?.context === 'string' ? req.body.context.trim().slice(0, 2000) : '';
    const useSearch = Boolean(req.body?.useSearch);
    const provider = parseProviderChoice(req.body?.provider);

    const trimmedHistory = rawMessages
      .slice(-10)
      .map((m: { role?: string; content?: string }) => ({
        role: m?.role === 'assistant' ? 'Assistant' : 'User',
        content: typeof m?.content === 'string' ? m.content.trim().slice(0, 2000) : '',
      }))
      .filter((m: { role: string; content: string }) => Boolean(m.content));

    if (trimmedHistory.length === 0) {
      res.status(400).json({ error: 'Enter a message to chat with the AI assistant.' });
      return;
    }

    const transcript = trimmedHistory
      .map((m: { role: string; content: string }) => `${m.role}: ${m.content}`)
      .join('\n\n');

    const prompt = context
      ? `Active video/media context:\n${context}\n\nConversation:\n${transcript}\n\nRespond clearly and practically.`
      : `Conversation:\n${transcript}\n\nRespond clearly and practically.`;

    const result = await runAI({
      provider,
      useSearch,
      system:
        'You are SyncFlow Assistant, a direct, practical helper for finding trending Pinterest videos, extracting HD HLS (.m3u8) streams, stripping/re-tagging MP4 metadata with ffmpeg, writing viral hooks/captions/hashtags for YouTube Shorts, TikTok, Instagram Reels, Facebook Reels, and Pinterest, and managing real creator workflows. Be concise, honest, and actionable.',
      prompt,
      maxTokens: 1200,
    });

    res.json({
      reply: result.text,
      citations: result.citations,
      provider: result.provider,
      model: result.model,
    });
  } catch (err) {
    console.error('AI chat error:', err);
    const msg = err instanceof Error ? err.message : 'AI chat request failed.';
    res.status(msg.includes('not configured') ? 503 : 500).json({ error: msg });
  }
});

async function startServer() {
  const port = Number(process.env['PORT'] || 3000);
  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      plugins: [
        {
          name: 'disable-vite-hmr-websocket-connect',
          transform(code, id) {
            if (!id.includes('vite/dist/client/client.mjs')) return null;
            return code
              .replaceAll(
                'await wsTransport.connect(handlers);',
                'return; // WebSocket disabled when HMR is off in middleware mode',
              )
              .replace(
                'wsTransport.send(data);',
                'return; // WebSocket send disabled when HMR is off in middleware mode',
              );
          },
        },
      ],
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }
  app.listen(port, '0.0.0.0', () => {
    console.log(`SyncFlow Studio server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
