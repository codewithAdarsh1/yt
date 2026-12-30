import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronRight,
  Copy,
  Download,
  Loader2,
  Plus,
  Upload,
} from 'lucide-react';
import { ExtractedPin, sanitizeDownloadFilename } from '../utils/pinterestParser';
import { PlatformMetadata, SocialPlatform } from '../types';
import { AIProviderChoice, QueueItem } from '../types/studio';
import { PlatformIcon } from '../components/PlatformIcon';
import { AutoSeoDraft } from '../App';

interface MetadataStudioViewProps {
  activePin: ExtractedPin | null;
  seoDraft: AutoSeoDraft;
  onUpdateSeoDraft: (draft: AutoSeoDraft) => void;
  history: ExtractedPin[];
  aiProvider: AIProviderChoice;
  onSelectPin: (pin: ExtractedPin) => void;
  onAddToQueue: (item: QueueItem) => void;
  onNotify: (title: string, message: string) => void;
}

const EMPTY_META: PlatformMetadata = {
  youtube: { title: '', description: '', hashtags: ['#Shorts'], keywords: [], category: 'Entertainment' },
  tiktok: { caption: '', hashtags: ['#fyp', '#viral'], shortDescription: '' },
  instagram: { caption: '', hashtags: ['#reels'], coverSuggestion: '' },
  facebook: { description: '', hashtags: ['#Reels'] },
  pinterest: { title: '', description: '', topics: [], board: 'Trending Videos', destinationLink: '' },
};

const ALL_PLATFORMS: SocialPlatform[] = ['youtube', 'tiktok', 'instagram', 'facebook', 'pinterest'];

export const MetadataStudioView: React.FC<MetadataStudioViewProps> = ({
  activePin,
  seoDraft,
  onUpdateSeoDraft,
  history,
  aiProvider,
  onSelectPin,
  onAddToQueue,
  onNotify,
}) => {
  const [author, setAuthor] = useState('');
  const [localFile, setLocalFile] = useState<File | null>(null);
  const [selectedPlatforms, setSelectedPlatforms] = useState<SocialPlatform[]>([
    'youtube',
    'tiktok',
    'instagram',
    'pinterest',
  ]);
  const [watermarkOn, setWatermarkOn] = useState(false);
  const [watermarkText, setWatermarkText] = useState('');
  const [meta, setMeta] = useState<PlatformMetadata>(EMPTY_META);
  const [scrubbing, setScrubbing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (activePin?.sourceUrl) {
      setMeta((prev) => ({
        ...prev,
        pinterest: { ...prev.pinterest, destinationLink: activePin.sourceUrl },
      }));
    }
  }, [activePin]);

  const activeHls = activePin?.variants.find((v) => v.format === 'm3u8');

  const togglePlatform = (p: SocialPlatform) => {
    setSelectedPlatforms((prev) =>
      prev.includes(p) ? prev.filter((item) => item !== p) : [...prev, p],
    );
  };

  const handleGenerateAllCopy = async () => {
    if (!seoDraft.title.trim()) {
      onNotify('Title required', 'Enter a video topic or title first.');
      return;
    }
    setGenerating(true);
    setErrorMsg(null);
    try {
      const resp = await fetch('/api/ai/metadata', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: seoDraft.title.trim(),
          niche: seoDraft.category.trim(),
          notes: `${seoDraft.description.trim()} ${seoDraft.tags.trim()}`.trim(),
          brandName: author.trim() || 'Creator',
          provider: aiProvider,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not generate copy.');
      if (data.metadata) {
        setMeta(data.metadata);
        const ytTags = Array.isArray(data.metadata.youtube?.hashtags)
          ? data.metadata.youtube.hashtags.join(' ')
          : '';
        onUpdateSeoDraft({
          ...seoDraft,
          tags: ytTags || seoDraft.tags,
          description: seoDraft.description.trim() || data.metadata.youtube?.description || '',
        });
      }
      onNotify('Copy auto-filled', `Generated captions for all 5 platforms via ${data.provider || 'AI'}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const handleScrubAndDownload = async () => {
    setErrorMsg(null);
    const outTitle = seoDraft.title.trim() || localFile?.name.replace(/\.mp4$/i, '') || 'clean-video';

    if (localFile) {
      if (localFile.size > 60 * 1024 * 1024) {
        setErrorMsg('Local MP4 exceeds the 60 MB upload limit.');
        return;
      }
      setScrubbing(true);
      try {
        const resp = await fetch('/api/video/scrub-metadata', {
          method: 'POST',
          headers: {
            'Content-Type': 'video/mp4',
            'X-Meta-Title': encodeURIComponent(outTitle),
            'X-Meta-Description': encodeURIComponent(seoDraft.description.trim()),
            'X-Meta-Tags': encodeURIComponent(seoDraft.tags.trim()),
            'X-Meta-Artist': encodeURIComponent(author.trim()),
            'X-Meta-Genre': encodeURIComponent(seoDraft.category.trim()),
          },
          body: localFile,
        });
        if (!resp.ok) {
          const errData = await resp.json().catch(() => ({ error: 'Processing failed.' }));
          throw new Error(errData.error || 'Processing failed.');
        }
        const blob = await resp.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = sanitizeDownloadFilename(outTitle, 'mp4');
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 5000);
        onNotify('Clean MP4 ready', 'Old metadata stripped and your new SEO tags embedded.');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to process MP4.');
      } finally {
        setScrubbing(false);
      }
      return;
    }

    if (activeHls) {
      setScrubbing(true);
      try {
        const resp = await fetch('/api/pinterest/convert-hls', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: activeHls.url,
            title: outTitle,
            metadata: {
              title: outTitle,
              description: seoDraft.description.trim(),
              tags: seoDraft.tags.trim(),
              artist: author.trim(),
              genre: seoDraft.category.trim(),
            },
          }),
        });
        if (!resp.ok) {
          const errData = await resp.json().catch(() => ({ error: 'Conversion failed.' }));
          throw new Error(errData.error || 'Conversion failed.');
        }
        const blob = await resp.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = sanitizeDownloadFilename(outTitle, 'mp4');
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 5000);
        onNotify('Clean MP4 ready', 'Converted stream with fresh container metadata.');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Stream conversion failed.');
      } finally {
        setScrubbing(false);
      }
      return;
    }

    setErrorMsg('Upload a local .mp4 file or select a loaded HLS stream first.');
  };

  const handleSaveToQueue = () => {
    if (!seoDraft.title.trim()) {
      onNotify('Title required', 'Add a title before adding to your queue.');
      return;
    }
    const dt = new Date(Date.now() + 60 * 60 * 1000);
    const localIso = new Date(dt.getTime() - dt.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    onAddToQueue({
      id: `q_${Date.now()}`,
      title: seoDraft.title.trim(),
      sourceUrl: activePin?.sourceUrl || '',
      streamUrl: activeHls?.url,
      thumbnailUrl: activePin?.thumbnailUrl,
      tags: seoDraft.tags.trim(),
      description: seoDraft.description.trim(),
      category: seoDraft.category.trim(),
      platforms: selectedPlatforms.length > 0 ? selectedPlatforms : ['youtube'],
      scheduledFor: localIso,
      status: 'ready',
      platformCopy: meta,
      createdAt: new Date().toISOString(),
    });
  };

  const copyAll = () => {
    const bundle = [
      `YOUTUBE SHORTS\n${meta.youtube.title || seoDraft.title}\n${meta.youtube.description || seoDraft.description}\n${meta.youtube.hashtags.join(' ') || seoDraft.tags}`,
      `TIKTOK\n${meta.tiktok.caption || seoDraft.description}\n${meta.tiktok.hashtags.join(' ') || seoDraft.tags}`,
      `INSTAGRAM REELS\n${meta.instagram.caption || seoDraft.description}\n${meta.instagram.hashtags.join(' ') || seoDraft.tags}`,
      `FACEBOOK REELS\n${meta.facebook.description || seoDraft.description}\n${meta.facebook.hashtags.join(' ') || seoDraft.tags}`,
      `PINTEREST\n${meta.pinterest.title || seoDraft.title}\n${meta.pinterest.description || seoDraft.description}`,
    ].join('\n\n---\n\n');
    navigator.clipboard?.writeText(bundle).then(
      () => {
        setCopiedKey('all');
        onNotify('Copied', 'All 5 platform captions copied.');
        window.setTimeout(() => setCopiedKey(null), 1600);
      },
      () => onNotify('Copy failed', 'Select text to copy manually.'),
    );
  };

  return (
    <div className="space-y-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] sm:text-[32px] font-semibold tracking-[-0.05em] text-black leading-tight">
            Metadata studio
          </h1>
          <p className="mt-1.5 text-[15px] tracking-[-0.025em] text-[#787574]">
            Strip original container tags, auto-write platform SEO, and download a clean MP4 ready for publishing.
          </p>
        </div>
        <div className="flex flex-wrap sm:flex-nowrap shrink-0 gap-2.5">
          <button
            type="button"
            disabled={generating}
            onClick={handleGenerateAllCopy}
            className="shop-pill px-4 py-2 text-[13px] font-medium text-black whitespace-nowrap disabled:opacity-60 cursor-pointer"
          >
            {generating ? 'Writing...' : 'Auto-write all 5'}
          </button>
          <button
            type="button"
            onClick={handleSaveToQueue}
            className="inline-flex items-center gap-1.5 rounded-full bg-black px-5 py-2 text-[13px] font-medium text-white whitespace-nowrap cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Save to queue
          </button>
        </div>
      </div>

      {/* Main Processing Card */}
      <section className="shop-card p-6 sm:p-8 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="flex items-center gap-3.5 rounded-[20px] bg-[#f2f4f5] p-5 cursor-pointer hover:bg-[#eaedef] transition-colors">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-black">
              <Upload className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="truncate text-[14px] font-medium text-black">
                {localFile ? localFile.name : 'Upload local MP4 (up to 60 MB)'}
              </div>
              <div className="text-[12px] text-[#787574]">
                {localFile
                  ? `${(localFile.size / (1024 * 1024)).toFixed(2)} MB selected`
                  : 'Or use your loaded stream on the right'}
              </div>
            </div>
            <input
              type="file"
              accept="video/mp4"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0] || null;
                setLocalFile(f);
                if (f && !seoDraft.title.trim()) {
                  onUpdateSeoDraft({
                    ...seoDraft,
                    title: f.name.replace(/\.mp4$/i, '').replace(/[-_]+/g, ' '),
                  });
                }
              }}
            />
          </label>

          <div className="rounded-[20px] bg-[#f2f4f5] p-5 flex flex-col justify-center gap-2">
            <div className="text-[13px] font-medium text-black">Active stream source</div>
            {history.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {history.slice(0, 4).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setLocalFile(null);
                      onSelectPin(item);
                    }}
                    className={`rounded-full px-3 py-1 text-[12px] truncate max-w-[180px] cursor-pointer ${
                      !localFile && activePin?.id === item.id
                        ? 'bg-black text-white'
                        : 'bg-white text-black'
                    }`}
                  >
                    {item.title}
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-[12px] text-[#787574]">
                No extracted stream yet. Upload an MP4 or discover a video first.
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="st-title" className="block text-[12px] font-medium text-[#787574] mb-1.5">
              SEO Title
            </label>
            <input
              id="st-title"
              type="text"
              value={seoDraft.title}
              onChange={(e) => onUpdateSeoDraft({ ...seoDraft, title: e.target.value })}
              placeholder="Auto-filled from Discover"
              className="w-full rounded-[16px] bg-[#f2f4f5] px-4 py-2.5 text-[14px] text-black focus:outline-none focus:ring-2 focus:ring-[#5433eb]/30"
            />
          </div>
          <div>
            <label htmlFor="st-author" className="block text-[12px] font-medium text-[#787574] mb-1.5">
              Creator / Brand Handle
            </label>
            <input
              id="st-author"
              type="text"
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              placeholder="@yourhandle"
              className="w-full rounded-[16px] bg-[#f2f4f5] px-4 py-2.5 text-[14px] text-black focus:outline-none focus:ring-2 focus:ring-[#5433eb]/30"
            />
          </div>
          <div className="md:col-span-2">
            <label htmlFor="st-desc" className="block text-[12px] font-medium text-[#787574] mb-1.5">
              Description
            </label>
            <textarea
              id="st-desc"
              rows={2}
              value={seoDraft.description}
              onChange={(e) => onUpdateSeoDraft({ ...seoDraft, description: e.target.value })}
              placeholder="Embedded directly into MP4 container metadata"
              className="w-full rounded-[16px] bg-[#f2f4f5] px-4 py-2.5 text-[14px] text-black focus:outline-none focus:ring-2 focus:ring-[#5433eb]/30"
            />
          </div>
          <div>
            <label htmlFor="st-tags" className="block text-[12px] font-medium text-[#787574] mb-1.5">
              Keywords &amp; Hashtags
            </label>
            <input
              id="st-tags"
              type="text"
              value={seoDraft.tags}
              onChange={(e) => onUpdateSeoDraft({ ...seoDraft, tags: e.target.value })}
              placeholder="#roblox #trending #shorts"
              className="w-full rounded-[16px] bg-[#f2f4f5] px-4 py-2.5 font-mono text-[12px] text-black focus:outline-none focus:ring-2 focus:ring-[#5433eb]/30"
            />
          </div>
          <div>
            <label htmlFor="st-cat" className="block text-[12px] font-medium text-[#787574] mb-1.5">
              Category
            </label>
            <input
              id="st-cat"
              type="text"
              value={seoDraft.category}
              onChange={(e) => onUpdateSeoDraft({ ...seoDraft, category: e.target.value })}
              placeholder="Gaming"
              className="w-full rounded-[16px] bg-[#f2f4f5] px-4 py-2.5 text-[14px] text-black focus:outline-none focus:ring-2 focus:ring-[#5433eb]/30"
            />
          </div>
        </div>

        {/* Optional Brand Watermark Toggle (preview only — ffmpeg metadata copy stays lossless & fast) */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#ebebeb] pt-5">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-[13px] text-black cursor-pointer">
              <input
                type="checkbox"
                checked={watermarkOn}
                onChange={(e) => setWatermarkOn(e.target.checked)}
                className="accent-[#5433eb] h-4 w-4"
              />
              Add watermark tag to preview
            </label>
            {watermarkOn && (
              <input
                type="text"
                value={watermarkText}
                onChange={(e) => setWatermarkText(e.target.value)}
                placeholder="@yourbrand"
                className="rounded-full bg-[#f2f4f5] px-3.5 py-1.5 text-[12px] text-black focus:outline-none"
              />
            )}
          </div>

          <button
            type="button"
            disabled={scrubbing || (!localFile && !activeHls)}
            onClick={handleScrubAndDownload}
            className="shop-violet-btn inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-[14px] font-medium disabled:opacity-45 cursor-pointer whitespace-nowrap"
          >
            {scrubbing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            {scrubbing ? 'Scrubbing...' : 'Scrub & download MP4'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[12px] text-[#787574] mr-1">Target platforms:</span>
          {ALL_PLATFORMS.map((p) => {
            const active = selectedPlatforms.includes(p);
            const label =
              p === 'youtube'
                ? 'YouTube'
                : p === 'tiktok'
                  ? 'TikTok'
                  : p === 'instagram'
                    ? 'Instagram'
                    : p === 'facebook'
                      ? 'Facebook'
                      : 'Pinterest';
            return (
              <button
                key={p}
                type="button"
                onClick={() => togglePlatform(p)}
                aria-pressed={active}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] cursor-pointer transition-colors ${
                  active ? 'bg-black text-white' : 'bg-[#f2f4f5] text-[#787574]'
                }`}
              >
                <PlatformIcon platform={p} className="h-3.5 w-3.5" />
                {label}
              </button>
            );
          })}
        </div>

        {errorMsg && (
          <p className="rounded-[16px] bg-[#f2f4f5] px-4 py-3 text-[13px] text-black">
            {errorMsg}
          </p>
        )}
      </section>

      {/* 5-Platform Editable Copy */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="inline-flex items-center gap-1.5 text-[20px] font-medium tracking-[-0.05em] text-black">
            Platform captions
            <ChevronRight className="h-4 w-4 text-black" />
          </h2>
          <button
            type="button"
            onClick={copyAll}
            className="shop-pill inline-flex items-center gap-1.5 px-4 py-1.5 text-[12px] font-medium text-black cursor-pointer"
          >
            {copiedKey === 'all' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            Copy all
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <article className="shop-card p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-[14px] font-medium text-black">
              <PlatformIcon platform="youtube" className="h-4 w-4" />
              YouTube Shorts
            </div>
            <input
              type="text"
              value={meta.youtube.title}
              onChange={(e) => setMeta((m) => ({ ...m, youtube: { ...m.youtube, title: e.target.value } }))}
              placeholder={seoDraft.title || 'SEO title'}
              className="w-full rounded-[14px] bg-[#f2f4f5] px-3.5 py-2 text-[13px] focus:outline-none"
            />
            <textarea
              rows={2}
              value={meta.youtube.description}
              onChange={(e) => setMeta((m) => ({ ...m, youtube: { ...m.youtube, description: e.target.value } }))}
              placeholder={seoDraft.description || 'Description'}
              className="w-full rounded-[14px] bg-[#f2f4f5] px-3.5 py-2 text-[13px] focus:outline-none"
            />
          </article>

          <article className="shop-card p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-[14px] font-medium text-black">
              <PlatformIcon platform="tiktok" className="h-4 w-4" />
              TikTok
            </div>
            <textarea
              rows={3}
              value={meta.tiktok.caption}
              onChange={(e) => setMeta((m) => ({ ...m, tiktok: { ...m.tiktok, caption: e.target.value } }))}
              placeholder={seoDraft.description || 'Caption'}
              className="w-full rounded-[14px] bg-[#f2f4f5] px-3.5 py-2 text-[13px] focus:outline-none"
            />
          </article>

          <article className="shop-card p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-[14px] font-medium text-black">
              <PlatformIcon platform="instagram" className="h-4 w-4" />
              Instagram Reels
            </div>
            <textarea
              rows={3}
              value={meta.instagram.caption}
              onChange={(e) => setMeta((m) => ({ ...m, instagram: { ...m.instagram, caption: e.target.value } }))}
              placeholder={seoDraft.description || 'Reels caption'}
              className="w-full rounded-[14px] bg-[#f2f4f5] px-3.5 py-2 text-[13px] focus:outline-none"
            />
          </article>

          <article className="shop-card p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-[14px] font-medium text-black">
              <PlatformIcon platform="facebook" className="h-4 w-4" />
              Facebook Reels
            </div>
            <textarea
              rows={2}
              value={meta.facebook.description}
              onChange={(e) => setMeta((m) => ({ ...m, facebook: { ...m.facebook, description: e.target.value } }))}
              placeholder={seoDraft.description || 'Description'}
              className="w-full rounded-[14px] bg-[#f2f4f5] px-3.5 py-2 text-[13px] focus:outline-none"
            />
          </article>

          <article className="md:col-span-2 shop-card p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-[14px] font-medium text-black">
              <PlatformIcon platform="pinterest" className="h-4 w-4" />
              Pinterest Video Pin
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={meta.pinterest.title}
                onChange={(e) => setMeta((m) => ({ ...m, pinterest: { ...m.pinterest, title: e.target.value } }))}
                placeholder={seoDraft.title || 'Pin title'}
                className="w-full rounded-[14px] bg-[#f2f4f5] px-3.5 py-2 text-[13px] focus:outline-none"
              />
              <input
                type="text"
                value={meta.pinterest.board}
                onChange={(e) => setMeta((m) => ({ ...m, pinterest: { ...m.pinterest, board: e.target.value } }))}
                placeholder="Board name"
                className="w-full rounded-[14px] bg-[#f2f4f5] px-3.5 py-2 text-[13px] focus:outline-none"
              />
            </div>
          </article>
        </div>
      </section>
    </div>
  );
};
