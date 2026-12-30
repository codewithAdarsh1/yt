import React, { useState } from 'react';
import {
  Check,
  Download,
  ExternalLink,
  Info,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Stamp,
} from 'lucide-react';
import { DownloadPreference, SocialPlatform, VideoAsset } from '../types';
import { PLATFORM_LABELS, selectPreferredStreamQuality } from '../utils/publishingEngine';
import { PlatformIcon } from '../components/PlatformIcon';
import { ImageWithFallback } from '../components/ImageWithFallback';

interface VideoLibraryViewProps {
  videos: VideoAsset[];
  downloadQuality: DownloadPreference;
  onChangeDownloadQuality: (q: DownloadPreference) => void;
  onAddVideo: (video: VideoAsset) => void;
  onEditVideo: (video: VideoAsset) => void;
  onQueueSelected: (videoIds: string[], platforms: SocialPlatform[]) => void;
  onNotify: (title: string, message: string, severity: 'info' | 'success' | 'warning' | 'error') => void;
}

const ALL_PLATFORMS: SocialPlatform[] = ['youtube', 'tiktok', 'instagram', 'facebook', 'pinterest'];

export const VideoLibraryView: React.FC<VideoLibraryViewProps> = ({
  videos,
  downloadQuality,
  onChangeDownloadQuality,
  onAddVideo,
  onEditVideo,
  onQueueSelected,
  onNotify,
}) => {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [targetPlatforms, setTargetPlatforms] = useState<SocialPlatform[]>(['youtube', 'tiktok', 'instagram']);
  const [discoveryUrl, setDiscoveryUrl] = useState('');
  const [discoveryTitle, setDiscoveryTitle] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [probing, setProbing] = useState(false);

  // Live Gemini Google Search discovery (no Pinterest API key needed)
  const [aiQuery, setAiQuery] = useState('');
  const [discovering, setDiscovering] = useState(false);
  const [discoverError, setDiscoverError] = useState<string | null>(null);
  const [discoverSummary, setDiscoverSummary] = useState<string | null>(null);
  const [discoverResults, setDiscoverResults] = useState<
    Array<{ url: string; title: string; domain: string; isPinterest: boolean }>
  >([]);

  const filteredVideos = videos.filter(
    (v) =>
      v.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      v.niche.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (selectedIds.size === filteredVideos.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredVideos.map((v) => v.id)));
    }
  };

  const togglePlatform = (p: SocialPlatform) => {
    setTargetPlatforms((prev) =>
      prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p],
    );
  };

  const handleDiscoverAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = discoveryUrl.trim();
    const title = discoveryTitle.trim();
    if (!url || !title) {
      onNotify('Missing fields', 'Enter both a Pinterest/source URL and a video title.', 'warning');
      return;
    }

    setProbing(true);
    try {
      const resp = await fetch('/api/media/probe-4k', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sourceUrl: url, requestedQuality: downloadQuality }),
      });
      const probe = resp.ok
        ? await resp.json()
        : {
            availableQualities: ['1080p'],
            ...selectPreferredStreamQuality(['1080p'], downloadQuality),
            extracted: false,
            extractedMeta: {},
            directDownloadSupported: false,
            note: 'Link saved as reference; automated third-party downloading is not available inside this workspace.',
          };

      const resolvedTitle = probe.extractedMeta?.title || title;
      const id = `vid_${Date.now()}`;
      const newVideo: VideoAsset = {
        id,
        title: resolvedTitle,
        niche: probe.extracted ? 'Public Pin Metadata' : 'Link Reference',
        sourceUrl: url,
        sourcePlatform: 'pinterest',
        thumbnailUrl:
          probe.extractedMeta?.imageUrl || '/src/assets/images/reel_coastal_drone_1798606538503.jpg',
        durationSec: 32,
        availableQualities: probe.availableQualities,
        resolution: probe.selectedQuality,
        requestedQuality: downloadQuality,
        fallbackApplied: probe.fallbackApplied,
        fileSizeMb: probe.selectedQuality === '2160p' ? 98.4 : 42.1,
        downloadStatus: probe.directDownloadSupported ? 'completed' : 'fallback',
        downloadProgress: 100,
        watermarkApplied: false,
        approvalStatus: 'pending',
        selectedPlatforms: targetPlatforms.length ? targetPlatforms : ['youtube', 'tiktok'],
        createdAt: new Date().toISOString(),
        metadata: {
          youtube: {
            title: resolvedTitle,
            description: probe.extractedMeta?.description || `${resolvedTitle} — saved link reference.`,
            hashtags: ['#Shorts', '#4K'],
            keywords: [resolvedTitle],
            category: 'People & Blogs',
          },
          tiktok: { caption: resolvedTitle, hashtags: ['#fyp', '#reels'], shortDescription: resolvedTitle },
          instagram: {
            caption: resolvedTitle,
            hashtags: ['#reels', '#creator'],
            coverSuggestion: 'Opening high-contrast frame',
          },
          facebook: { description: resolvedTitle, hashtags: ['#Reels'] },
          pinterest: {
            title: resolvedTitle,
            description: probe.extractedMeta?.description || `${resolvedTitle} vertical video pin.`,
            topics: ['Design', 'Inspiration'],
            board: 'Saved Reels',
            destinationLink: url,
          },
        },
      };
      onAddVideo(newVideo);
      setDiscoveryUrl('');
      setDiscoveryTitle('');
      onNotify(
        probe.directDownloadSupported ? 'Link inspected' : 'Added as reference',
        probe.note || `Saved "${resolvedTitle}" to your library.`,
        probe.directDownloadSupported ? 'success' : 'info',
      );
    } catch {
      onNotify('Inspection failed', 'Could not inspect that link. Check connection and try again.', 'error');
    } finally {
      setProbing(false);
    }
  };

  const handleAiDiscover = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = aiQuery.trim();
    if (!q) {
      onNotify('Enter a topic', 'Type a niche or topic like "minimal desk setup" to search.', 'warning');
      return;
    }
    setDiscovering(true);
    setDiscoverError(null);
    setDiscoverSummary(null);
    setDiscoverResults([]);
    try {
      const resp = await fetch('/api/ai/discover-pinterest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'AI discovery request failed.');
      }
      setDiscoverSummary(data.summary || '');
      setDiscoverResults(Array.isArray(data.results) ? data.results : []);
      if ((data.results || []).length === 0) {
        onNotify('No links returned', 'Try a broader keyword to locate public Pinterest video pins.', 'info');
      } else {
        onNotify('Live AI search complete', `Found ${data.results.length} grounded web link(s) without a Pinterest API key.`, 'success');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to run AI web discovery.';
      setDiscoverError(msg);
      onNotify('Search failed', msg, 'error');
    } finally {
      setDiscovering(false);
    }
  };

  const handleImportGroundedLink = (item: { url: string; title: string; domain: string }) => {
    const id = `vid_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const cleanTitle = item.title.replace(/\s*[-|]\s*Pinterest.*$/i, '').trim() || `Discovered Pin (${item.domain})`;
    const newVideo: VideoAsset = {
      id,
      title: cleanTitle.slice(0, 120),
      niche: 'AI Discovered',
      sourceUrl: item.url,
      sourcePlatform: 'pinterest',
      thumbnailUrl: '/src/assets/images/reel_desk_setup_1798606538572.jpg',
      durationSec: 30,
      availableQualities: ['1080p'],
      resolution: '1080p',
      requestedQuality: downloadQuality,
      fallbackApplied: downloadQuality === '2160p',
      fileSizeMb: 38.5,
      downloadStatus: 'fallback',
      downloadProgress: 100,
      watermarkApplied: false,
      approvalStatus: 'pending',
      selectedPlatforms: targetPlatforms.length ? targetPlatforms : ['youtube', 'tiktok'],
      createdAt: new Date().toISOString(),
      metadata: {
        youtube: {
          title: cleanTitle.slice(0, 95),
          description: `Source link discovered via live AI search: ${item.url}`,
          hashtags: ['#Shorts', '#Inspiration'],
          keywords: [cleanTitle],
          category: 'People & Blogs',
        },
        tiktok: { caption: cleanTitle, hashtags: ['#fyp', '#ideas'], shortDescription: cleanTitle },
        instagram: { caption: cleanTitle, hashtags: ['#reels', '#creator'], coverSuggestion: 'Opening frame' },
        facebook: { description: cleanTitle, hashtags: ['#Reels'] },
        pinterest: {
          title: cleanTitle,
          description: `Discovered public pin reference for ${aiQuery || 'your niche'}.`,
          topics: ['Inspiration'],
          board: 'Saved Reels',
          destinationLink: item.url,
        },
      },
    };
    onAddVideo(newVideo);
    onNotify('Imported to library', `Added "${newVideo.title}". Open Metadata & Edit to run AI optimization.`, 'success');
  };

  const handleBulkQueue = () => {
    if (selectedIds.size === 0) {
      onNotify('No videos selected', 'Select one or more videos to add to the publishing queue.', 'warning');
      return;
    }
    if (targetPlatforms.length === 0) {
      onNotify('Select platforms', 'Choose at least one destination platform.', 'warning');
      return;
    }
    onQueueSelected(Array.from(selectedIds), targetPlatforms);
    setSelectedIds(new Set());
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Video Library &amp; 4K Discovery
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Always attempts 4K Ultra HD (2160p) stream downloads first, falling back gracefully when sources cap at 1080p.
          </p>
        </div>

        <label className="flex items-center gap-2.5 text-xs font-medium text-slate-600 dark:text-slate-300">
          <span>Download Quality</span>
          <select
            value={downloadQuality}
            onChange={(e) => onChangeDownloadQuality(e.target.value as DownloadPreference)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="2160p">4K Ultra HD (2160p Preferred)</option>
            <option value="1440p">2K QHD (1440p)</option>
            <option value="1080p">Full HD (1080p)</option>
          </select>
        </label>
      </div>

      {/* Honest live vs preview disclosure */}
      <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-900/80 px-4 py-3 text-xs text-slate-700 dark:text-slate-300">
        <Info className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400 mt-0.5" />
        <p>
          <span className="font-semibold text-slate-900 dark:text-slate-100">Live AI discovery works without a Pinterest API key.</span>{' '}
          Starter cards below are sample preview assets so you can test scheduling and watermarks. Automated MP4 downloading from third-party Pinterest pages is restricted by platforms and requires authorized source files or an external media worker.
        </p>
      </div>

      {/* Live AI Auto-Discover (No Pinterest API Key Required) */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            AI Auto-Discover (No Pinterest App ID Required)
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Searches the live web for public Pinterest video pin links using AI Search Grounding—no Pinterest OAuth needed just to discover ideas and links.
          </p>
        </div>

        <form onSubmit={handleAiDiscover} className="flex flex-col gap-2.5 sm:flex-row">
          <input
            type="text"
            value={aiQuery}
            onChange={(e) => setAiQuery(e.target.value)}
            placeholder="e.g., cozy desk setup reel, iced matcha recipe, coastal drone"
            aria-label="Topic for AI Pinterest discovery"
            className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <button
            type="submit"
            disabled={discovering}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-sm font-medium text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            {discovering ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {discovering ? 'Searching Web...' : 'Search with AI'}
          </button>
        </form>

        {discoverError && (
          <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
            {discoverError}
          </div>
        )}

        {(discoverSummary || discoverResults.length > 0) && (
          <div className="space-y-3 border-t border-slate-100 dark:border-slate-800 pt-4">
            {discoverSummary && (
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300 whitespace-pre-line">
                {discoverSummary}
              </p>
            )}
            {discoverResults.length > 0 && (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
                {discoverResults.map((item) => (
                  <li
                    key={item.url}
                    className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline max-w-full"
                      >
                        <span className="truncate">{item.title}</span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                      <div className="mt-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                        {item.domain}
                        {item.isPinterest ? ' · Pinterest Link' : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleImportGroundedLink(item)}
                      className="shrink-0 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                    >
                      Import Reference
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* Paste URL Link Inspector */}
      <form
        onSubmit={handleDiscoverAdd}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5"
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
          <div className="flex-1">
            <label htmlFor="pin-title" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Video Title / Concept
            </label>
            <input
              id="pin-title"
              type="text"
              value={discoveryTitle}
              onChange={(e) => setDiscoveryTitle(e.target.value)}
              placeholder="e.g., Kyoto Rain Street Reflections 4K"
              className="mt-1.5 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div className="flex-1">
            <label htmlFor="pin-url" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Pinterest Pin or Authorized Video URL
            </label>
            <input
              id="pin-url"
              type="url"
              value={discoveryUrl}
              onChange={(e) => setDiscoveryUrl(e.target.value)}
              placeholder="https://www.pinterest.com/pin/..."
              className="mt-1.5 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <button
            type="submit"
            disabled={probing}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            {probing ? <Download className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {probing ? 'Inspecting...' : 'Inspect & Add Link'}
          </button>
        </div>
      </form>

      {/* Bulk Toolbar & Search */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter videos..."
              aria-label="Filter videos"
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <button
            type="button"
            onClick={toggleAll}
            className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
          >
            {selectedIds.size === filteredVideos.length && filteredVideos.length > 0
              ? 'Clear selection'
              : `Select all (${filteredVideos.length})`}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5" role="group" aria-label="Target platforms for bulk queue">
            {ALL_PLATFORMS.map((p) => {
              const active = targetPlatforms.includes(p);
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => togglePlatform(p)}
                  title={PLATFORM_LABELS[p]}
                  aria-label={`Toggle ${PLATFORM_LABELS[p]}`}
                  aria-pressed={active}
                  className={`rounded-lg border p-1.5 transition-colors cursor-pointer ${
                    active
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50'
                      : 'border-slate-200 dark:border-slate-700 opacity-50 hover:opacity-85'
                  }`}
                >
                  <PlatformIcon platform={p} className="h-4 w-4" />
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={handleBulkQueue}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 dark:bg-slate-100 px-3.5 py-2 text-xs font-medium text-white dark:text-slate-900 hover:opacity-90 whitespace-nowrap cursor-pointer"
          >
            Add {selectedIds.size > 0 ? `${selectedIds.size} ` : ''}to Queue
          </button>
        </div>
      </div>

      {/* Video Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
        {filteredVideos.map((video) => {
          const isSelected = selectedIds.has(video.id);
          return (
            <article
              key={video.id}
              className={`group overflow-hidden rounded-xl border bg-white dark:bg-slate-900 transition-colors ${
                isSelected
                  ? 'border-blue-600 ring-1 ring-blue-600'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="relative aspect-[9/11] w-full overflow-hidden bg-slate-200 dark:bg-slate-800">
                <ImageWithFallback src={video.thumbnailUrl} alt={video.title} />
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/25 pointer-events-none" />

                <button
                  type="button"
                  onClick={() => toggleSelect(video.id)}
                  aria-label={`Select ${video.title}`}
                  className={`absolute left-3 top-3 flex h-6 w-6 items-center justify-center rounded-md border transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-blue-500 bg-blue-600 text-white'
                      : 'border-white/70 bg-black/35 text-transparent hover:border-white'
                  }`}
                >
                  <Check className="h-3.5 w-3.5" />
                </button>

                <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between text-xs text-white">
                  <span className="font-mono font-semibold tabular-nums">
                    {video.resolution === '2160p' ? '4K 2160p' : `${video.resolution} HD`}
                  </span>
                  <span className="font-mono tabular-nums text-white/90">
                    {video.durationSec}s · {video.fileSizeMb.toFixed(0)} MB
                  </span>
                </div>
              </div>

              <div className="p-4 space-y-3">
                <div>
                  <h2 className="line-clamp-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {video.title}
                  </h2>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>{video.niche}</span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{video.approvalStatus}</span>
                    {video.fallbackApplied && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-700 dark:text-amber-400 font-medium">
                          1080p source max
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                  <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <Stamp className="h-3.5 w-3.5" />
                    {video.watermarkApplied ? 'Watermarked' : 'Raw'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onEditVideo(video)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Metadata &amp; Edit
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
