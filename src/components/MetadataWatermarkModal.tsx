import React, { useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import {
  PlatformMetadata,
  SocialPlatform,
  VideoAsset,
  WatermarkSettings,
} from '../types';
import { PLATFORM_LABELS } from '../utils/publishingEngine';
import { PlatformIcon } from './PlatformIcon';
import { ImageWithFallback } from './ImageWithFallback';

interface MetadataWatermarkModalProps {
  video: VideoAsset;
  brandName: string;
  watermark: WatermarkSettings;
  onClose: () => void;
  onSave: (videoId: string, updated: Partial<VideoAsset>) => void;
  onNotify: (title: string, message: string, severity: 'info' | 'success' | 'warning' | 'error') => void;
}

const PLATFORMS: SocialPlatform[] = ['youtube', 'tiktok', 'instagram', 'facebook', 'pinterest'];

export const MetadataWatermarkModal: React.FC<MetadataWatermarkModalProps> = ({
  video,
  brandName,
  watermark,
  onClose,
  onSave,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<SocialPlatform>('youtube');
  const [metadata, setMetadata] = useState<PlatformMetadata>(video.metadata);
  const [applyWatermark, setApplyWatermark] = useState(video.watermarkApplied);
  const [generating, setGenerating] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const handleGenerateAI = async () => {
    setGenerating(true);
    setAiError(null);
    try {
      const resp = await fetch('/api/ai/metadata', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: video.title,
          niche: video.niche,
          brandName,
          notes: `Vertical ${video.durationSec}s video captured in ${video.resolution}.`,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.metadata) {
        throw new Error(data.error || 'Gemini metadata generation failed');
      }
      setMetadata(data.metadata);
      onNotify('AI metadata ready', `Generated optimized copy for all 5 platforms using ${data.model}.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to generate AI metadata.';
      setAiError(msg);
      onNotify('AI generation error', msg, 'error');
    } finally {
      setGenerating(false);
    }
  };

  const posClass =
    watermark.position === 'top-left'
      ? 'top-3 left-3'
      : watermark.position === 'top-right'
        ? 'top-3 right-3'
        : watermark.position === 'bottom-left'
          ? 'bottom-3 left-3'
          : watermark.position === 'center'
            ? 'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2'
            : 'bottom-3 right-3';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="meta-modal-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="min-w-0">
            <h2 id="meta-modal-title" className="truncate text-lg font-semibold text-slate-900 dark:text-slate-100">
              {video.title}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {video.resolution === '2160p' ? '4K Ultra HD (2160p)' : `${video.resolution} HD`} · {video.durationSec}s · Customize per-platform copy &amp; watermark
            </p>
          </div>
          <button
            type="button"
            aria-label="Close metadata editor"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="grid flex-1 grid-cols-1 lg:grid-cols-12 overflow-y-auto">
          {/* Left: Live 9:16 watermark preview */}
          <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 p-5 bg-slate-50 dark:bg-slate-950/60 flex flex-col items-center">
            <div className="relative aspect-[9/16] w-full max-w-[230px] overflow-hidden rounded-xl bg-slate-900 border border-slate-300 dark:border-slate-700">
              <ImageWithFallback src={video.thumbnailUrl} alt={video.title} />
              {applyWatermark && watermark.enabled && (
                <div
                  className={`absolute ${posClass} pointer-events-none select-none`}
                  style={{ opacity: watermark.opacity, transform: `scale(${watermark.scale})` }}
                >
                  {watermark.imageDataUrl ? (
                    <img
                      src={watermark.imageDataUrl}
                      alt="Watermark preview"
                      className="max-h-10 max-w-[110px] object-contain"
                    />
                  ) : (
                    <span className="font-display text-xs font-semibold tracking-wide text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
                      {watermark.text || brandName}
                    </span>
                  )}
                </div>
              )}
            </div>

            <label className="mt-4 flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={applyWatermark}
                onChange={(e) => setApplyWatermark(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              Apply transparent watermark ({Math.round(watermark.opacity * 100)}% opacity)
            </label>
          </div>

          {/* Right: Platform Metadata Tabs */}
          <div className="lg:col-span-8 p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Platform metadata tabs">
                {PLATFORMS.map((p) => {
                  const active = activeTab === p;
                  return (
                    <button
                      key={p}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActiveTab(p)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      <PlatformIcon platform={p} className="h-3.5 w-3.5" />
                      {PLATFORM_LABELS[p].split(' ')[0]}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={generating}
                onClick={handleGenerateAI}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 px-3.5 py-2 text-xs font-medium text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {generating ? 'Generating...' : 'Regenerate All with AI'}
              </button>
            </div>

            {aiError && (
              <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200">
                {aiError}
              </div>
            )}

            {activeTab === 'youtube' && (
              <div className="space-y-3">
                <Field label="SEO Title" value={metadata.youtube.title} onChange={(v) => setMetadata({ ...metadata, youtube: { ...metadata.youtube, title: v } })} />
                <TextArea label="Description" value={metadata.youtube.description} onChange={(v) => setMetadata({ ...metadata, youtube: { ...metadata.youtube, description: v } })} />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label="Category" value={metadata.youtube.category} onChange={(v) => setMetadata({ ...metadata, youtube: { ...metadata.youtube, category: v } })} />
                  <Field label="Hashtags" value={metadata.youtube.hashtags.join(' ')} onChange={(v) => setMetadata({ ...metadata, youtube: { ...metadata.youtube, hashtags: v.split(/\s+/).filter(Boolean) } })} />
                </div>
                <Field label="Keywords (comma separated)" value={metadata.youtube.keywords.join(', ')} onChange={(v) => setMetadata({ ...metadata, youtube: { ...metadata.youtube, keywords: v.split(',').map((s) => s.trim()).filter(Boolean) } })} />
              </div>
            )}

            {activeTab === 'tiktok' && (
              <div className="space-y-3">
                <TextArea label="Engaging Caption" value={metadata.tiktok.caption} onChange={(v) => setMetadata({ ...metadata, tiktok: { ...metadata.tiktok, caption: v } })} />
                <Field label="Short Description" value={metadata.tiktok.shortDescription} onChange={(v) => setMetadata({ ...metadata, tiktok: { ...metadata.tiktok, shortDescription: v } })} />
                <Field label="Trending Hashtags" value={metadata.tiktok.hashtags.join(' ')} onChange={(v) => setMetadata({ ...metadata, tiktok: { ...metadata.tiktok, hashtags: v.split(/\s+/).filter(Boolean) } })} />
              </div>
            )}

            {activeTab === 'instagram' && (
              <div className="space-y-3">
                <TextArea label="Reels Caption" value={metadata.instagram.caption} onChange={(v) => setMetadata({ ...metadata, instagram: { ...metadata.instagram, caption: v } })} />
                <Field label="Hashtags" value={metadata.instagram.hashtags.join(' ')} onChange={(v) => setMetadata({ ...metadata, instagram: { ...metadata.instagram, hashtags: v.split(/\s+/).filter(Boolean) } })} />
                <Field label="Cover Image Suggestion" value={metadata.instagram.coverSuggestion} onChange={(v) => setMetadata({ ...metadata, instagram: { ...metadata.instagram, coverSuggestion: v } })} />
              </div>
            )}

            {activeTab === 'facebook' && (
              <div className="space-y-3">
                <TextArea label="Optimized Description" value={metadata.facebook.description} onChange={(v) => setMetadata({ ...metadata, facebook: { ...metadata.facebook, description: v } })} />
                <Field label="Hashtags" value={metadata.facebook.hashtags.join(' ')} onChange={(v) => setMetadata({ ...metadata, facebook: { ...metadata.facebook, hashtags: v.split(/\s+/).filter(Boolean) } })} />
              </div>
            )}

            {activeTab === 'pinterest' && (
              <div className="space-y-3">
                <Field label="SEO Pin Title" value={metadata.pinterest.title} onChange={(v) => setMetadata({ ...metadata, pinterest: { ...metadata.pinterest, title: v } })} />
                <TextArea label="Keyword-Rich Description" value={metadata.pinterest.description} onChange={(v) => setMetadata({ ...metadata, pinterest: { ...metadata.pinterest, description: v } })} />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label="Board Selection" value={metadata.pinterest.board} onChange={(v) => setMetadata({ ...metadata, pinterest: { ...metadata.pinterest, board: v } })} />
                  <Field label="Destination Link" value={metadata.pinterest.destinationLink} onChange={(v) => setMetadata({ ...metadata, pinterest: { ...metadata.pinterest, destinationLink: v } })} />
                </div>
                <Field label="Pinterest Topics (comma separated)" value={metadata.pinterest.topics.join(', ')} onChange={(v) => setMetadata({ ...metadata, pinterest: { ...metadata.pinterest, topics: v.split(',').map((s) => s.trim()).filter(Boolean) } })} />
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 border-t border-slate-200 dark:border-slate-800 px-5 py-3.5 bg-slate-50 dark:bg-slate-950/60">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onSave(video.id, { metadata, watermarkApplied: applyWatermark });
              onClose();
            }}
            className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
          >
            Save Metadata &amp; Watermark
          </button>
        </div>
      </div>
    </div>
  );
};

const Field: React.FC<{ label: string; value: string; onChange: (v: string) => void }> = ({ label, value, onChange }) => (
  <label className="block">
    <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">{label}</span>
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
    />
  </label>
);

const TextArea: React.FC<{ label: string; value: string; onChange: (v: string) => void }> = ({ label, value, onChange }) => (
  <label className="block">
    <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">{label}</span>
    <textarea
      rows={3}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
    />
  </label>
);
