import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronRight,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Film,
  Loader2,
  Plus,
  Send,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  ExtractedPin,
  sanitizeDownloadFilename,
} from '../utils/pinterestParser';
import {
  AIProviderChoice,
  AIProviderStatus,
  PinSearchResult,
  QueueItem,
} from '../types/studio';
import { AutoSeoDraft } from '../App';

interface DiscoverDownloadViewProps {
  currentPin: ExtractedPin | null;
  history: ExtractedPin[];
  aiStatus: AIProviderStatus | null;
  aiProvider: AIProviderChoice;
  providerConfigured: boolean;
  seoDraft: AutoSeoDraft;
  onUpdateSeoDraft: (draft: AutoSeoDraft) => void;
  onPinExtracted: (pin: ExtractedPin) => void;
  onRemoveHistoryPin: (id: string) => void;
  onOpenStudio: (pin?: ExtractedPin, draft?: AutoSeoDraft) => void;
  onSendToChat: (pin: ExtractedPin) => void;
  onAddQueueItems: (items: QueueItem[]) => void;
  onOpenPublish: () => void;
  onNotify: (title: string, message: string) => void;
}

const QUICK_TOPICS = [
  { label: 'Roblox funny videos', iconColor: '#5433eb' },
  { label: 'AI 3D animations', iconColor: '#000000' },
  { label: 'Minimalist desk setup', iconColor: '#787574' },
  { label: 'Minecraft shaders', iconColor: '#332f2d' },
];

const STEPS = [
  { num: 1, title: 'Search', desc: 'Type topic & count' },
  { num: 2, title: 'Scrape JSON', desc: 'Real video links' },
  { num: 3, title: 'Auto SEO', desc: 'Per-video tags' },
  { num: 4, title: 'Embed MP4', desc: 'Clean metadata' },
  { num: 5, title: 'Publish', desc: 'Send to queue' },
];

const CONSOLE_EXTRACTOR_SCRIPT = `(() => {
  const urls = [...new Set(
    performance.getEntriesByType('resource')
      .map(r => r.name)
      .filter(u => u.includes('v1.pinimg.com/videos') && (u.endsWith('.m3u8') || u.endsWith('.mp4')))
  )];
  const out = urls.map((videoUrl, i) => ({
    id: 'console_' + (i + 1),
    title: document.title.replace(/ - Pinterest$/i, '') + ' #' + (i + 1),
    pinUrl: location.href,
    videoUrl,
  }));
  console.log(JSON.stringify({ results: out }, null, 2));
  copy?.(JSON.stringify({ results: out }, null, 2));
  return out;
})();`;

function formatDuration(ms?: number): string {
  if (!ms || !Number.isFinite(ms)) return '';
  const totalSec = Math.max(1, Math.round(ms / 1000));
  if (totalSec < 60) return `${totalSec}s`;
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function looksLikeUrl(raw: string): boolean {
  const s = raw.trim();
  return /^https?:\/\//i.test(s) || /^(?:www\.)?(?:pinterest\.|pin\.it\/|v1\.pinimg\.com|i\.pinimg\.com)/i.test(s);
}

export const DiscoverDownloadView: React.FC<DiscoverDownloadViewProps> = ({
  history,
  aiStatus,
  aiProvider,
  onPinExtracted,
  onRemoveHistoryPin,
  onOpenStudio,
  onAddQueueItems,
  onOpenPublish,
  onNotify,
}) => {
  const [queryInput, setQueryInput] = useState('');
  const [resultLimit, setResultLimit] = useState<number>(10);
  const [stage, setStage] = useState<'idle' | 'scraping' | 'generating' | 'downloading' | 'ready'>('idle');
  const [searchError, setSearchError] = useState<string | null>(null);
  const [seoNotice, setSeoNotice] = useState<string | null>(null);
  const [pinResults, setPinResults] = useState<PinSearchResult[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [brandHandle, setBrandHandle] = useState('');
  const [showRawJson, setShowRawJson] = useState(false);
  const [showConsoleImport, setShowConsoleImport] = useState(false);
  const [consoleRaw, setConsoleRaw] = useState('');
  const [importingJson, setImportingJson] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const isBusy = stage === 'scraping' || stage === 'generating' || importingJson;

  const currentStep = useMemo(() => {
    if (stage === 'scraping') return 2;
    if (stage === 'generating') return 3;
    if (stage === 'downloading') return 4;
    if (pinResults.some((p) => p.downloaded)) return 5;
    if (pinResults.some((p) => p.seoGenerated)) return 4;
    if (pinResults.length > 0) return 3;
    return 1;
  }, [stage, pinResults]);

  const rawJsonPayload = useMemo(
    () =>
      JSON.stringify(
        {
          query: queryInput.trim(),
          count: pinResults.length,
          exportedAt: new Date().toISOString(),
          videos: pinResults.map((p) => ({
            id: p.id,
            originalTitle: p.title,
            creator: p.creator || undefined,
            pinUrl: p.pinUrl,
            videoUrl: p.videoUrl,
            thumbnailUrl: p.thumbnailUrl,
            resolution: p.width && p.height ? `${p.width}x${p.height}` : undefined,
            durationSec: p.durationMs ? Math.round(p.durationMs / 1000) : undefined,
            seo: {
              title: p.seoTitle || p.title,
              description: p.seoDescription || p.description || '',
              hashtags: p.seoTags || '',
              category: p.seoCategory || 'Entertainment',
              artist: brandHandle.trim() || undefined,
            },
          })),
        },
        null,
        2,
      ),
    [queryInput, pinResults, brandHandle],
  );

  const copyText = (text: string, key: string, label = 'Copied') => {
    navigator.clipboard?.writeText(text).then(
      () => {
        setCopiedKey(key);
        onNotify(label, 'Saved to your clipboard.');
        window.setTimeout(() => setCopiedKey((p) => (p === key ? null : p)), 1600);
      },
      () => onNotify('Copy failed', 'Select text to copy manually.'),
    );
  };

  const downloadJsonFile = () => {
    const blob = new Blob([rawJsonPayload], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = sanitizeDownloadFilename(queryInput || 'syncflow-batch', 'json');
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    onNotify('JSON exported', `Saved ${pinResults.length} videos as raw JSON.`);
  };

  const generateBatchSeo = async (videos: PinSearchResult[], topic: string) => {
    if (videos.length === 0) return;
    setStage('generating');
    setSeoNotice(null);
    try {
      const resp = await fetch('/api/ai/batch-metadata', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: topic || 'Trending Video',
          provider: aiProvider,
          videos: videos.map((v) => ({
            id: v.id,
            title: v.title,
            description: v.description || '',
            altText: v.altText || '',
          })),
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !Array.isArray(data.items)) {
        throw new Error(data.error || 'Could not generate metadata.');
      }
      const map = new Map<string, { seoTitle: string; seoDescription: string; seoTags: string; seoCategory: string }>();
      for (const item of data.items) {
        if (item?.id) map.set(item.id, item);
      }
      setPinResults((prev) =>
        prev.map((p) => {
          const seo = map.get(p.id);
          if (!seo) return p;
          return {
            ...p,
            seoTitle: seo.seoTitle,
            seoDescription: seo.seoDescription,
            seoTags: seo.seoTags,
            seoCategory: seo.seoCategory,
            seoGenerated: true,
          };
        }),
      );
      if (data.warning) {
        setSeoNotice(data.warning);
      }
      onNotify(
        'Metadata ready',
        `Generated fresh title, description, tags & category for ${videos.length} video${videos.length === 1 ? '' : 's'}.`,
      );
    } catch (err) {
      setSeoNotice(err instanceof Error ? err.message : 'Auto-metadata failed.');
    } finally {
      setStage('ready');
    }
  };

  const runAutomatedPipeline = async (rawOverride?: string) => {
    const trimmed = (rawOverride ?? queryInput).trim();
    if (!trimmed) {
      onNotify('Enter a topic', 'Type e.g. "Roblox funny videos" to find real videos automatically.');
      return;
    }

    setSearchError(null);
    setSeoNotice(null);
    setStage('scraping');
    setPinResults([]);
    setSelectedIds(new Set());
    setShowRawJson(false);

    // Direct pasted Pinterest URL support
    if (looksLikeUrl(trimmed)) {
      const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      try {
        const resp = await fetch('/api/pinterest/extract', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: normalized }),
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || 'Could not extract that link.');
        const stream = Array.isArray(data.variants)
          ? data.variants.find((v: { kind?: string; url?: string }) => v.kind === 'video')?.url
          : undefined;
        const singlePin: PinSearchResult = {
          id: `pin_${Date.now()}`,
          title: data.title || 'Pinterest Video',
          description: data.description || '',
          thumbnailUrl: data.thumbnailUrl,
          pinUrl: data.finalUrl || normalized,
          videoUrl: stream,
          source: 'pinterest_public',
        };
        setPinResults([singlePin]);
        setSelectedIds(new Set([singlePin.id]));
        await generateBatchSeo([singlePin], singlePin.title);
      } catch (err) {
        setSearchError(err instanceof Error ? err.message : 'Could not extract link.');
        setStage('idle');
      }
      return;
    }

    // Topic mode: Live built-in keyless Pinterest JSON scrape!
    try {
      const resp = await fetch(`/api/pinterest/search?q=${encodeURIComponent(trimmed)}&limit=${resultLimit}`);
      const data = await resp.json();
      if (!resp.ok || !data.success) {
        throw new Error(data.error || 'Pinterest search failed.');
      }
      const list: PinSearchResult[] = Array.isArray(data.results) ? data.results : [];
      if (list.length === 0) {
        setSearchError('No video pins returned for that topic. Try a broader keyword.');
        setStage('idle');
        return;
      }

      setPinResults(list);
      setSelectedIds(new Set(list.map((p) => p.id)));
      onNotify('Scraped live JSON', `Found ${list.length} real video links — generating fresh metadata now...`);
      await generateBatchSeo(list, trimmed);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Could not fetch Pinterest videos.');
      setStage('idle');
    }
  };

  const handleImportConsoleJson = async () => {
    const raw = consoleRaw.trim();
    if (!raw) {
      onNotify('Paste JSON first', 'Paste raw Pinterest JSON or v1.pinimg.com video URLs.');
      return;
    }
    setImportingJson(true);
    setSearchError(null);
    try {
      const resp = await fetch('/api/pinterest/import-json', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ raw, limit: resultLimit }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.success) throw new Error(data.error || 'Invalid JSON.');
      const list: PinSearchResult[] = Array.isArray(data.results) ? data.results : [];
      setPinResults(list);
      setSelectedIds(new Set(list.map((p) => p.id)));
      setShowConsoleImport(false);
      setConsoleRaw('');
      onNotify('Imported console JSON', `Loaded ${list.length} video links — auto-generating SEO...`);
      await generateBatchSeo(list, queryInput || list[0]?.title || 'Video');
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Failed to parse raw JSON.');
    } finally {
      setImportingJson(false);
    }
  };

  const updateVideoField = (id: string, patch: Partial<PinSearchResult>) => {
    setPinResults((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const downloadCleanMp4 = async (pin: PinSearchResult): Promise<boolean> => {
    if (!pin.videoUrl) {
      onNotify('No video stream', 'This item does not include a direct v1.pinimg.com video URL.');
      return false;
    }
    setDownloadingId(pin.id);
    const outTitle = (pin.seoTitle || pin.title || 'clean-video').trim();
    const isHls = /\.m3u8(?:\?|$)/i.test(pin.videoUrl);
    try {
      let blob: Blob;
      if (isHls) {
        const resp = await fetch('/api/pinterest/convert-hls', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: pin.videoUrl,
            title: outTitle,
            metadata: {
              title: outTitle,
              description: (pin.seoDescription || pin.description || '').trim(),
              tags: (pin.seoTags || '').trim(),
              artist: brandHandle.trim(),
              genre: (pin.seoCategory || 'Entertainment').trim(),
            },
          }),
        });
        if (!resp.ok) {
          const errData = await resp.json().catch(() => ({ error: 'MP4 conversion failed.' }));
          throw new Error(errData.error || 'MP4 conversion failed.');
        }
        blob = await resp.blob();
      } else {
        const resp = await fetch(
          `/api/pinterest/download?url=${encodeURIComponent(pin.videoUrl)}&filename=${encodeURIComponent(sanitizeDownloadFilename(outTitle, 'mp4'))}`,
        );
        if (!resp.ok) throw new Error('Direct MP4 download failed.');
        blob = await resp.blob();
      }

      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = sanitizeDownloadFilename(outTitle, 'mp4');
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
      updateVideoField(pin.id, { downloaded: true });
      return true;
    } catch (err) {
      onNotify('Download failed', err instanceof Error ? err.message : 'Could not download MP4.');
      return false;
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDownloadSelectedBatch = async () => {
    const picked = pinResults.filter((p) => selectedIds.has(p.id) && p.videoUrl);
    if (picked.length === 0) {
      onNotify('Select videos', 'Check at least one video to download.');
      return;
    }
    setStage('downloading');
    setBatchProgress({ done: 0, total: picked.length });
    let okCount = 0;
    for (let i = 0; i < picked.length; i++) {
      const ok = await downloadCleanMp4(picked[i]);
      if (ok) okCount++;
      setBatchProgress({ done: i + 1, total: picked.length });
    }
    setBatchProgress(null);
    setStage('ready');
    onNotify(
      'Batch complete',
      `Downloaded ${okCount} of ${picked.length} MP4 files with your new embedded metadata.`,
    );
  };

  const handleQueueSelected = () => {
    const picked = pinResults.filter((p) => selectedIds.has(p.id));
    if (picked.length === 0) {
      onNotify('Select videos', 'Check at least one video to queue.');
      return;
    }
    const baseMs = Date.now() + 60 * 60 * 1000;
    const items: QueueItem[] = picked.map((p, idx) => {
      const dt = new Date(baseMs + idx * 3 * 60 * 60 * 1000);
      const localIso = new Date(dt.getTime() - dt.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      return {
        id: `q_${Date.now()}_${idx}`,
        title: (p.seoTitle || p.title).trim(),
        sourceUrl: p.pinUrl,
        streamUrl: p.videoUrl,
        thumbnailUrl: p.thumbnailUrl,
        tags: (p.seoTags || '').trim(),
        description: (p.seoDescription || p.description || '').trim(),
        category: (p.seoCategory || 'Entertainment').trim(),
        platforms: ['youtube', 'tiktok', 'instagram', 'facebook', 'pinterest'],
        scheduledFor: localIso,
        status: 'ready',
        createdAt: new Date().toISOString(),
      };
    });
    onAddQueueItems(items);
  };

  const sendPinToStudio = (pin: PinSearchResult) => {
    const extracted: ExtractedPin = {
      id: pin.id,
      sourceUrl: pin.pinUrl,
      finalUrl: pin.pinUrl,
      title: pin.seoTitle || pin.title,
      description: pin.seoDescription || pin.description || '',
      mediaType: 'video',
      thumbnailUrl: pin.thumbnailUrl,
      variants: pin.videoUrl
        ? [
            {
              id: `v_${pin.id}`,
              kind: 'video',
              format: /\.m3u8/i.test(pin.videoUrl) ? 'm3u8' : 'mp4',
              qualityLabel: pin.width && pin.height ? `${pin.width}×${pin.height}` : 'HD Video',
              widthScore: pin.width || 720,
              source: 'html',
              url: pin.videoUrl,
            },
          ]
        : [],
      extractedAt: new Date().toISOString(),
      blocked: false,
    };
    onPinExtracted(extracted);
    onOpenStudio(extracted, {
      title: pin.seoTitle || pin.title,
      description: pin.seoDescription || pin.description || '',
      tags: pin.seoTags || '',
      category: pin.seoCategory || 'Entertainment',
    });
  };

  return (
    <div className="space-y-10 sm:space-y-12">
      {/* Shop-Style Hero Search Constellation */}
      <section className="flex flex-col items-center pt-4 sm:pt-10 text-center">
        <div className="text-[40px] sm:text-[52px] font-semibold tracking-[-0.06em] leading-none text-black">
          syncflow<span className="text-[#5433eb]">.</span>
        </div>
        <p className="mt-3 max-w-xl text-[15px] sm:text-[16px] leading-[1.42] tracking-[-0.03em] text-[#787574]">
          Type any topic. Pull real video links straight as raw JSON—no Pinterest login or API key needed—auto-write fresh SEO metadata, embed it into clean MP4s, and send to publish.
        </p>

        {/* Pill Search Shell with Circular Shop Violet Submit */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runAutomatedPipeline();
          }}
          className="shop-search-shell mt-7 flex w-full max-w-[660px] items-center p-1 pl-5"
        >
          <input
            type="text"
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            placeholder="e.g. Roblox funny videos"
            aria-label="Search topic or paste Pinterest link"
            className="flex-1 bg-transparent py-2.5 text-[16px] tracking-[-0.031em] text-black placeholder:text-[#787574] focus:outline-none min-w-0"
          />
          <button
            type="submit"
            disabled={isBusy}
            aria-label="Scrape videos and generate metadata"
            className="shop-violet-btn flex h-12 w-12 shrink-0 items-center justify-center rounded-full transition-transform active:scale-95 disabled:opacity-60 cursor-pointer"
          >
            {isBusy ? <Loader2 className="h-5 w-5 animate-spin" /> : <ArrowRight className="h-5 w-5" />}
          </button>
        </form>

        {/* Quick-Access Topic Pills + Count Selector */}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {QUICK_TOPICS.map((pill) => (
            <button
              key={pill.label}
              type="button"
              onClick={() => {
                setQueryInput(pill.label);
                runAutomatedPipeline(pill.label);
              }}
              className="shop-pill inline-flex items-center gap-2 py-1.5 pl-2.5 pr-4 text-[13px] tracking-[-0.02em] text-black hover:bg-[#fafafa] transition-colors cursor-pointer"
            >
              <span
                className="h-3 w-3 rounded-full shrink-0"
                style={{ backgroundColor: pill.iconColor }}
                aria-hidden="true"
              />
              {pill.label}
            </button>
          ))}
        </div>

        {/* Clean Utility Row: Video Count + Console JSON Push */}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-[12px] text-[#787574]">
          <div className="inline-flex items-center gap-1.5">
            <span>Videos:</span>
            {[5, 10, 20, 30].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setResultLimit(n)}
                className={`rounded-full px-2.5 py-0.5 text-[12px] tabular-nums transition-colors cursor-pointer ${
                  resultLimit === n ? 'bg-black text-white' : 'bg-white text-black border border-[#ebebeb]'
                }`}
              >
                {n}
              </button>
            ))}
          </div>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => setShowConsoleImport((s) => !s)}
            className="inline-flex items-center gap-1 hover:text-black transition-colors cursor-pointer"
          >
            <Code2 className="h-3.5 w-3.5" />
            {showConsoleImport ? 'Hide console JSON' : 'Paste raw console JSON'}
          </button>
          <span aria-hidden="true">·</span>
          <span>
            AI: {aiStatus?.groqConfigured ? 'Groq' : aiStatus?.geminiConfigured ? 'Gemini' : 'Local SEO'}
          </span>
        </div>

        {/* Optional Raw Console JSON Push Panel */}
        {showConsoleImport && (
          <div className="shop-card mt-5 w-full max-w-[760px] p-5 text-left space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[14px] font-medium text-black">
                Push raw console JSON or v1.pinimg.com links
              </div>
              <button
                type="button"
                onClick={() => copyText(CONSOLE_EXTRACTOR_SCRIPT, 'console_script', 'Console script copied')}
                className="shop-pill inline-flex items-center gap-1.5 px-3 py-1 text-[12px] text-black cursor-pointer"
              >
                {copiedKey === 'console_script' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                Copy console script
              </button>
            </div>
            <textarea
              rows={4}
              value={consoleRaw}
              onChange={(e) => setConsoleRaw(e.target.value)}
              placeholder='Paste raw Pinterest BaseSearchResource JSON, {"results":[...]}, or https://v1.pinimg.com/videos/...m3u8 URLs here'
              className="w-full rounded-[16px] bg-[#f2f4f5] p-3.5 font-mono text-[12px] text-black focus:outline-none focus:ring-2 focus:ring-[#5433eb]/30"
            />
            <div className="flex justify-end">
              <button
                type="button"
                disabled={importingJson}
                onClick={handleImportConsoleJson}
                className="shop-violet-btn inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-[13px] font-medium cursor-pointer disabled:opacity-60"
              >
                {importingJson ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                Load &amp; auto-fill SEO
              </button>
            </div>
          </div>
        )}

        {searchError && (
          <p className="mt-4 max-w-xl rounded-[18px] bg-white border border-[#ebebeb] px-5 py-3 text-[13px] text-black">
            {searchError}
          </p>
        )}
      </section>

      {/* 5-Step Automated Pipeline Strip */}
      <section aria-label="Automated workflow steps" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {STEPS.map((step, i) => {
          const active = currentStep === step.num;
          const done = currentStep > step.num;
          return (
            <div
              key={step.num}
              className={`shop-card flex items-center gap-3 px-4 py-3.5 ${
                i === STEPS.length - 1 ? 'col-span-2 sm:col-span-1' : ''
              }`}
              style={{ opacity: active || done ? 1 : 0.7 }}
            >
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-medium tabular-nums ${
                  active
                    ? 'bg-[#5433eb] text-white'
                    : done
                      ? 'bg-black text-white'
                      : 'bg-[#f2f4f5] text-[#787574]'
                }`}
              >
                {done ? <Check className="h-3.5 w-3.5" /> : step.num}
              </span>
              <div className="min-w-0">
                <div className="text-[13px] font-medium tracking-[-0.02em] text-black truncate">
                  {step.title}
                </div>
                <div className="text-[11px] text-[#787574] truncate">{step.desc}</div>
              </div>
            </div>
          );
        })}
      </section>

      {/* Loading Skeletons while Scraping */}
      {stage === 'scraping' && (
        <section className="space-y-4">
          <h2 className="inline-flex items-center gap-2 text-[20px] font-medium tracking-[-0.05em] text-black">
            <Loader2 className="h-4 w-4 animate-spin text-[#5433eb]" />
            Scraping live video JSON...
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="shop-card flex gap-4 p-4 animate-pulse">
                <div className="h-36 w-28 shrink-0 rounded-[18px] bg-[#f2f4f5]" />
                <div className="flex-1 space-y-2.5 py-1">
                  <div className="h-4 w-3/4 rounded-full bg-[#f2f4f5]" />
                  <div className="h-3 w-full rounded-full bg-[#f2f4f5]" />
                  <div className="h-3 w-2/3 rounded-full bg-[#f2f4f5]" />
                  <div className="h-8 w-36 rounded-full bg-[#f2f4f5] mt-4" />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Scraped Videos + Auto-Generated Per-Video Metadata + Batch Download */}
      {pinResults.length > 0 && (
        <section className="space-y-5">
          {/* Batch Control Bar */}
          <div className="shop-card flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-5">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-[20px] font-medium tracking-[-0.05em] text-black">
                  {pinResults.length} scraped videos
                </h2>
                <span className="text-[12px] text-[#787574] tabular-nums">
                  {selectedIds.size} selected
                </span>
                {stage === 'generating' && (
                  <span className="inline-flex items-center gap-1 text-[12px] text-[#5433eb] font-medium">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Writing SEO...
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2.5 text-[12px] text-[#787574]">
                <input
                  type="text"
                  value={brandHandle}
                  onChange={(e) => setBrandHandle(e.target.value)}
                  placeholder="@yourhandle (for MP4)"
                  aria-label="Creator handle to embed"
                  className="rounded-full bg-[#f2f4f5] px-3.5 py-1 text-[12px] text-black placeholder:text-[#787574] focus:outline-none w-52"
                />
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set(pinResults.map((p) => p.id)))}
                  className="hover:text-black cursor-pointer"
                >
                  Select all
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="hover:text-black cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowRawJson((s) => !s)}
                className="shop-pill inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-black cursor-pointer whitespace-nowrap"
              >
                <Code2 className="h-3.5 w-3.5" />
                {showRawJson ? 'Hide JSON' : 'Raw JSON'}
              </button>
              <button
                type="button"
                disabled={selectedIds.size === 0}
                onClick={handleQueueSelected}
                className="inline-flex items-center gap-1.5 rounded-full bg-black px-4 py-2 text-[13px] font-medium text-white disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <Send className="h-3.5 w-3.5" />
                Queue {selectedIds.size}
              </button>
              <button
                type="button"
                disabled={stage === 'downloading' || selectedIds.size === 0}
                onClick={handleDownloadSelectedBatch}
                className="shop-violet-btn inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-[13px] font-medium disabled:opacity-45 cursor-pointer whitespace-nowrap"
              >
                {stage === 'downloading' ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Downloading {batchProgress ? `${batchProgress.done}/${batchProgress.total}` : '...'}
                  </>
                ) : (
                  <>
                    <Download className="h-3.5 w-3.5" />
                    Download {selectedIds.size} clean MP4s
                  </>
                )}
              </button>
            </div>
          </div>

          {seoNotice && (
            <p className="rounded-[16px] bg-white border border-[#ebebeb] px-4 py-2.5 text-[12px] text-[#787574]">
              {seoNotice}
            </p>
          )}

          {/* Raw Scraped JSON Inspector */}
          {showRawJson && (
            <div className="shop-card overflow-hidden bg-black text-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-5 py-3">
                <span className="font-mono text-[12px] text-white/80">
                  raw-scraped-batch.json ({pinResults.length} videos)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => copyText(rawJsonPayload, 'raw_json', 'Raw JSON copied')}
                    className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-[12px] text-white hover:bg-white/20 cursor-pointer"
                  >
                    {copiedKey === 'raw_json' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    Copy JSON
                  </button>
                  <button
                    type="button"
                    onClick={downloadJsonFile}
                    className="inline-flex items-center gap-1 rounded-full bg-[#5433eb] px-3 py-1 text-[12px] text-white cursor-pointer"
                  >
                    <Download className="h-3 w-3" />
                    Save .json
                  </button>
                </div>
              </div>
              <pre className="max-h-96 overflow-auto p-5 font-mono text-[11px] leading-relaxed text-white/90">
                {rawJsonPayload}
              </pre>
            </div>
          )}

          {/* Video Cards with Inline Editable Auto-Generated Metadata */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {pinResults.map((pin, idx) => {
              const selected = selectedIds.has(pin.id);
              const isDownloading = downloadingId === pin.id;
              const dur = formatDuration(pin.durationMs);
              return (
                <article
                  key={pin.id}
                  className="shop-card flex flex-col sm:flex-row gap-4 p-4 transition-transform"
                  style={{ opacity: selected ? 1 : 0.78 }}
                >
                  {/* Thumbnail + Select Toggle */}
                  <div className="relative sm:w-36 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleSelect(pin.id)}
                      aria-label={`Select video ${idx + 1}`}
                      aria-pressed={selected}
                      className="block w-full aspect-[9/12] sm:h-full overflow-hidden rounded-[18px] bg-[#f2f4f5] cursor-pointer"
                    >
                      {pin.thumbnailUrl ? (
                        <img
                          src={pin.thumbnailUrl}
                          alt={pin.title}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full min-h-[140px] w-full items-center justify-center text-[#787574]">
                          <Film className="h-6 w-6" />
                        </div>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleSelect(pin.id)}
                      aria-label={selected ? 'Deselect video' : 'Select video'}
                      className={`absolute top-2.5 left-2.5 flex h-6 w-6 items-center justify-center rounded-full cursor-pointer ${
                        selected ? 'bg-[#5433eb] text-white' : 'bg-white/95 text-black'
                      }`}
                      style={{ boxShadow: 'rgba(0,0,0,0.16) 0 2px 8px' }}
                    >
                      {selected ? <Check className="h-3.5 w-3.5" /> : <span className="text-[10px] font-medium">{idx + 1}</span>}
                    </button>
                    {(dur || pin.width) && (
                      <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-1 text-[10px] font-medium text-white pointer-events-none">
                        <span className="rounded-full bg-black/70 px-2 py-0.5 tabular-nums">
                          {dur || 'Video'}
                        </span>
                        {pin.width && pin.height && (
                          <span className="rounded-full bg-black/70 px-2 py-0.5 tabular-nums">
                            {pin.width}×{pin.height}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Per-Video Editable Fresh SEO Metadata */}
                  <div className="flex flex-1 flex-col gap-2.5 min-w-0">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#787574]">
                      <span className="truncate">
                        {pin.creator ? `@${pin.creator}` : `Clip #${idx + 1}`}
                        {pin.downloaded && (
                          <span className="ml-2 text-[#5433eb] font-medium">Downloaded ✓</span>
                        )}
                      </span>
                      <a
                        href={pin.pinUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 hover:text-black shrink-0"
                      >
                        Pin
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={pin.seoTitle ?? pin.title}
                        onChange={(e) => updateVideoField(pin.id, { seoTitle: e.target.value })}
                        aria-label={`SEO title for video ${idx + 1}`}
                        placeholder="Fresh SEO title"
                        className="col-span-2 rounded-[12px] bg-[#f2f4f5] px-3 py-1.5 text-[13px] font-medium text-black focus:outline-none focus:ring-2 focus:ring-[#5433eb]/30"
                      />
                      <input
                        type="text"
                        value={pin.seoCategory ?? 'Entertainment'}
                        onChange={(e) => updateVideoField(pin.id, { seoCategory: e.target.value })}
                        aria-label={`Category for video ${idx + 1}`}
                        placeholder="Category"
                        className="rounded-[12px] bg-[#f2f4f5] px-2.5 py-1.5 text-[12px] text-black focus:outline-none focus:ring-2 focus:ring-[#5433eb]/30"
                      />
                    </div>

                    <textarea
                      rows={3}
                      value={pin.seoDescription ?? pin.description ?? ''}
                      onChange={(e) => updateVideoField(pin.id, { seoDescription: e.target.value })}
                      aria-label={`Description for video ${idx + 1}`}
                      placeholder="Auto-generated description..."
                      className="w-full rounded-[12px] bg-[#f2f4f5] px-3 py-2 text-[12px] leading-snug text-black focus:outline-none focus:ring-2 focus:ring-[#5433eb]/30"
                    />

                    <input
                      type="text"
                      value={pin.seoTags ?? ''}
                      onChange={(e) => updateVideoField(pin.id, { seoTags: e.target.value })}
                      aria-label={`Hashtags for video ${idx + 1}`}
                      placeholder="#hashtags #shorts #viral"
                      className="w-full rounded-[12px] bg-[#f2f4f5] px-3 py-1.5 font-mono text-[11px] text-black focus:outline-none focus:ring-2 focus:ring-[#5433eb]/30"
                    />

                    <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => sendPinToStudio(pin)}
                        className="shop-pill inline-flex items-center gap-1 px-3 py-1.5 text-[12px] text-black cursor-pointer"
                      >
                        <SlidersHorizontal className="h-3 w-3" />
                        Studio
                      </button>

                      <button
                        type="button"
                        disabled={isDownloading || !pin.videoUrl}
                        onClick={() => downloadCleanMp4(pin)}
                        className="shop-violet-btn inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[12px] font-medium disabled:opacity-50 cursor-pointer"
                      >
                        {isDownloading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Download className="h-3.5 w-3.5" />
                        )}
                        {pin.downloaded ? 'Download again' : 'Download MP4'}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          <div className="flex justify-center pt-2">
            <button
              type="button"
              onClick={onOpenPublish}
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#787574] hover:text-black cursor-pointer"
            >
              Connect social accounts &amp; publish queue
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </section>
      )}

      {/* Recent Saved Studio Items */}
      {history.length > 0 && pinResults.length === 0 && (
        <section className="space-y-4">
          <h2 className="inline-flex items-center gap-1.5 text-[20px] font-medium tracking-[-0.05em] text-black">
            Recent items
            <ChevronRight className="h-4 w-4 text-black" />
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {history.map((item) => (
              <div key={item.id} className="shop-card flex items-center justify-between gap-3 p-4">
                <button
                  type="button"
                  onClick={() => onOpenStudio(item)}
                  className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                >
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-[#f2f4f5] overflow-hidden">
                    {item.thumbnailUrl ? (
                      <img src={item.thumbnailUrl} alt={item.title} referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                    ) : (
                      <Film className="h-5 w-5 text-[#787574]" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-medium text-black">{item.title}</div>
                    <div className="text-[12px] text-[#787574] capitalize">{item.mediaType}</div>
                  </div>
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${item.title}`}
                  onClick={() => onRemoveHistoryPin(item.id)}
                  className="text-[#787574] hover:text-black cursor-pointer shrink-0"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
