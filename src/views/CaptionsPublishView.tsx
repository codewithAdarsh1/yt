import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { ExtractedPin, sanitizeDownloadFilename } from '../utils/pinterestParser';
import { PlatformMetadata, SocialPlatform } from '../types';
import { PlatformIcon } from '../components/PlatformIcon';

interface OAuthPlatformInfo {
  platform: SocialPlatform;
  label: string;
  configured: boolean;
  requiredEnvVars: string[];
  scope: string;
}

interface CaptionsPublishViewProps {
  activePin: ExtractedPin | null;
  history: ExtractedPin[];
  onSelectPin: (pin: ExtractedPin) => void;
  onNotify: (title: string, message: string, severity?: 'info' | 'success' | 'warning' | 'error') => void;
}

const EMPTY_META: PlatformMetadata = {
  youtube: { title: '', description: '', hashtags: ['#Shorts'], keywords: [], category: 'People & Blogs' },
  tiktok: { caption: '', hashtags: ['#fyp'], shortDescription: '' },
  instagram: { caption: '', hashtags: ['#reels'], coverSuggestion: '' },
  facebook: { description: '', hashtags: ['#Reels'] },
  pinterest: { title: '', description: '', topics: [], board: 'Saved Reels', destinationLink: '' },
};

export const CaptionsPublishView: React.FC<CaptionsPublishViewProps> = ({
  activePin,
  history,
  onSelectPin,
  onNotify,
}) => {
  const [title, setTitle] = useState(activePin?.title || '');
  const [niche, setNiche] = useState('Lifestyle & Creator');
  const [notes, setNotes] = useState('');
  const [meta, setMeta] = useState<PlatformMetadata>(EMPTY_META);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Optional Watermark overlay (defaults to OFF = clean, watermark-free!)
  const [watermarkEnabled, setWatermarkEnabled] = useState(false);
  const [watermarkText, setWatermarkText] = useState('@yourhandle');
  const [watermarkOpacity, setWatermarkOpacity] = useState(0.75);

  // Real OAuth status from backend
  const [oauthInfo, setOauthInfo] = useState<{
    redirectUri: string;
    platforms: OAuthPlatformInfo[];
  } | null>(null);
  const [connectedIds, setConnectedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (activePin?.title) {
      setTitle(activePin.title);
      setMeta((prev) => ({
        ...prev,
        pinterest: { ...prev.pinterest, destinationLink: activePin.sourceUrl },
      }));
    }
  }, [activePin]);

  useEffect(() => {
    fetch('/api/oauth/config', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setOauthInfo(data);
      })
      .catch(() => undefined);

    fetch('/api/auth/status', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const list: Array<{ platform: string }> = data?.connected || [];
        setConnectedIds(new Set(list.map((c) => c.platform)));
      })
      .catch(() => undefined);
  }, []);

  const handleGenerate = async () => {
    if (!title.trim()) {
      onNotify('Title required', 'Enter a video title or pick an extracted pin first.', 'warning');
      return;
    }
    setGenerating(true);
    setGenError(null);
    try {
      const resp = await fetch('/api/ai/metadata', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          niche: niche.trim(),
          notes: notes.trim() || activePin?.description || '',
          brandName: watermarkEnabled ? watermarkText : 'Creator',
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Failed to generate captions.');
      setMeta(data.metadata);
      onNotify('Captions generated', 'Editable metadata prepared for all 5 platforms.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Generation failed.';
      setGenError(msg);
      onNotify('AI error', msg, 'error');
    } finally {
      setGenerating(false);
    }
  };

  const copyAll = () => {
    const bundle = [
      `YOUTUBE SHORTS\nTitle: ${meta.youtube.title}\n${meta.youtube.description}\n${meta.youtube.hashtags.join(' ')}`,
      `TIKTOK\n${meta.tiktok.caption}\n${meta.tiktok.hashtags.join(' ')}`,
      `INSTAGRAM REELS\n${meta.instagram.caption}\n${meta.instagram.hashtags.join(' ')}`,
      `FACEBOOK REELS\n${meta.facebook.description}\n${meta.facebook.hashtags.join(' ')}`,
      `PINTEREST\nTitle: ${meta.pinterest.title}\n${meta.pinterest.description}\nLink: ${meta.pinterest.destinationLink}`,
    ].join('\n\n---\n\n');

    navigator.clipboard?.writeText(bundle).then(
      () => {
        setCopiedKey('all');
        onNotify('Copied', 'All 5 platform captions copied to clipboard.', 'success');
        window.setTimeout(() => setCopiedKey(null), 1800);
      },
      () => onNotify('Copy failed', 'Select text to copy manually.', 'warning'),
    );
  };

  const exportJson = () => {
    const payload = {
      title,
      niche,
      sourceUrl: activePin?.sourceUrl || '',
      metadata: meta,
      exportedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = sanitizeDownloadFilename(title || 'captions', 'json');
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    onNotify('Exported JSON', 'Saved caption bundle to your device.', 'success');
  };

  const handleConnectPlatform = async (platform: SocialPlatform) => {
    try {
      const resp = await fetch(`/api/auth/url/${platform}`, { credentials: 'include' });
      const data = await resp.json();
      if (!resp.ok || !data.url) {
        onNotify('OAuth keys missing', data.error || 'Add developer app credentials in Settings > Secrets.', 'warning');
        return;
      }
      window.open(data.url, `oauth_${platform}`, 'width=600,height=720');
    } catch {
      onNotify('OAuth error', 'Could not start platform authorization.', 'error');
    }
  };

  const previewImageUrl = activePin?.thumbnailUrl
    ? `/api/pinterest/download?url=${encodeURIComponent(activePin.thumbnailUrl)}&filename=cover.jpg`
    : null;

  return (
    <div className="space-y-8">
      {/* Header & Generator Bar */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Captions &amp; Export
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Prepare clean titles, descriptions, and hashtags for YouTube Shorts, TikTok, Instagram Reels, Facebook Reels, and Pinterest.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={copyAll}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              {copiedKey === 'all' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              Copy All
            </button>
            <button
              type="button"
              onClick={exportJson}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Export JSON
            </button>
          </div>
        </div>

        {history.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500">Pick extracted item:</span>
            {history.slice(0, 5).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectPin(item)}
                className={`rounded-lg border px-2.5 py-1 text-xs cursor-pointer truncate max-w-[180px] ${
                  activePin?.id === item.id
                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {item.title}
              </button>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Video title or concept"
            aria-label="Video title"
            className="md:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <input
            type="text"
            value={niche}
            onChange={(e) => setNiche(e.target.value)}
            placeholder="Niche (e.g., Desk Setup)"
            aria-label="Niche"
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional context (tone, CTA, target audience)..."
            aria-label="Optional context"
            className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <button
            type="button"
            disabled={generating}
            onClick={handleGenerate}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {generating ? 'Generating...' : 'Generate with AI'}
          </button>
        </div>

        {genError && (
          <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
            {genError}
          </div>
        )}
      </section>

      {/* Editable Platform Cards + Clean/Watermark Frame Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 grid grid-cols-1 md:grid-cols-2 gap-4">
          <article className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <PlatformIcon platform="youtube" className="h-4 w-4" />
              YouTube Shorts
            </div>
            <input
              type="text"
              value={meta.youtube.title}
              onChange={(e) => setMeta((m) => ({ ...m, youtube: { ...m.youtube, title: e.target.value } }))}
              placeholder="SEO-friendly title"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
            />
            <textarea
              rows={3}
              value={meta.youtube.description}
              onChange={(e) => setMeta((m) => ({ ...m, youtube: { ...m.youtube, description: e.target.value } }))}
              placeholder="Description"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
            />
            <input
              type="text"
              value={meta.youtube.hashtags.join(' ')}
              onChange={(e) => setMeta((m) => ({ ...m, youtube: { ...m.youtube, hashtags: e.target.value.split(/\s+/).filter(Boolean) } }))}
              placeholder="#Shorts #Trending"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 font-mono text-[11px]"
            />
          </article>

          <article className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <PlatformIcon platform="tiktok" className="h-4 w-4" />
              TikTok
            </div>
            <textarea
              rows={4}
              value={meta.tiktok.caption}
              onChange={(e) => setMeta((m) => ({ ...m, tiktok: { ...m.tiktok, caption: e.target.value } }))}
              placeholder="Engaging caption"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
            />
            <input
              type="text"
              value={meta.tiktok.hashtags.join(' ')}
              onChange={(e) => setMeta((m) => ({ ...m, tiktok: { ...m.tiktok, hashtags: e.target.value.split(/\s+/).filter(Boolean) } }))}
              placeholder="#fyp #viral"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 font-mono text-[11px]"
            />
          </article>

          <article className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <PlatformIcon platform="instagram" className="h-4 w-4" />
              Instagram Reels
            </div>
            <textarea
              rows={4}
              value={meta.instagram.caption}
              onChange={(e) => setMeta((m) => ({ ...m, instagram: { ...m.instagram, caption: e.target.value } }))}
              placeholder="Reels caption"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
            />
            <input
              type="text"
              value={meta.instagram.hashtags.join(' ')}
              onChange={(e) => setMeta((m) => ({ ...m, instagram: { ...m.instagram, hashtags: e.target.value.split(/\s+/).filter(Boolean) } }))}
              placeholder="#reels #creator"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 font-mono text-[11px]"
            />
          </article>

          <article className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <PlatformIcon platform="pinterest" className="h-4 w-4" />
              Pinterest &amp; Facebook
            </div>
            <input
              type="text"
              value={meta.pinterest.title}
              onChange={(e) => setMeta((m) => ({ ...m, pinterest: { ...m.pinterest, title: e.target.value } }))}
              placeholder="Pin title"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
            />
            <textarea
              rows={3}
              value={meta.facebook.description}
              onChange={(e) =>
                setMeta((m) => ({
                  ...m,
                  facebook: { ...m.facebook, description: e.target.value },
                  pinterest: { ...m.pinterest, description: e.target.value },
                }))
              }
              placeholder="Description"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
            />
          </article>
        </div>

        {/* Clean / Optional Watermark Preview */}
        <aside className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Cover Preview
            </h2>
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={watermarkEnabled}
                onChange={(e) => setWatermarkEnabled(e.target.checked)}
                className="accent-blue-600"
              />
              Add watermark
            </label>
          </div>

          <div className="relative aspect-[9/14] w-full overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-950 flex items-center justify-center">
            {previewImageUrl ? (
              <img src={previewImageUrl} alt="Cover preview" className="h-full w-full object-cover" />
            ) : (
              <span className="px-4 text-center text-xs text-slate-400">
                Extract a Pinterest link to preview its cover frame here.
              </span>
            )}
            {watermarkEnabled && watermarkText.trim() && (
              <span
                style={{ opacity: watermarkOpacity }}
                className="pointer-events-none absolute bottom-4 right-4 rounded bg-black/40 px-2.5 py-1 text-xs font-semibold text-white"
              >
                {watermarkText}
              </span>
            )}
          </div>

          {watermarkEnabled && (
            <div className="space-y-2">
              <input
                type="text"
                value={watermarkText}
                onChange={(e) => setWatermarkText(e.target.value)}
                placeholder="@yourhandle"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
              />
              <label className="block text-[11px] text-slate-500">
                Opacity: {Math.round(watermarkOpacity * 100)}%
                <input
                  type="range"
                  min={0.2}
                  max={1}
                  step={0.05}
                  value={watermarkOpacity}
                  onChange={(e) => setWatermarkOpacity(Number(e.target.value))}
                  className="mt-1 w-full accent-blue-600"
                />
              </label>
            </div>
          )}
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Downloads on the main Downloader tab are always clean and watermark-free unless you choose to add branding.
          </p>
        </aside>
      </div>

      {/* Real OAuth Publishing Status (Zero fake connected profiles) */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400 mt-0.5" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Official Social Account Connections (Optional)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Pinterest downloading and AI chat need <strong>zero</strong> OAuth keys. Only configure developer keys in <span className="font-mono">Settings &gt; Secrets</span> if you want one-click publishing via official APIs.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {(oauthInfo?.platforms || []).map((p) => {
            const isConnected = connectedIds.has(p.platform);
            return (
              <div
                key={p.platform}
                className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5"
              >
                <div className="flex items-center gap-2.5">
                  <PlatformIcon platform={p.platform} className="h-6 w-6 shrink-0" />
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {p.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isConnected
                        ? 'Connected'
                        : p.configured
                          ? 'Ready to connect'
                          : 'Keys not set'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleConnectPlatform(p.platform)}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <ExternalLink className="h-3 w-3" />
                  {isConnected ? 'Reconnect' : 'Connect'}
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
