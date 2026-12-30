import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Film,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  BROWSER_STREAM_SNIPPET,
  buildFfmpegCommand,
  ExtractedPin,
  MediaVariant,
  sanitizeDownloadFilename,
} from '../utils/pinterestParser';

interface DownloaderViewProps {
  currentPin: ExtractedPin | null;
  history: ExtractedPin[];
  onPinExtracted: (pin: ExtractedPin) => void;
  onSelectHistoryPin: (pin: ExtractedPin) => void;
  onRemoveHistoryPin: (id: string) => void;
  onSendToChat: (pin: ExtractedPin) => void;
  onSendToCaptions: (pin: ExtractedPin) => void;
  onNotify: (title: string, message: string, severity?: 'info' | 'success' | 'warning' | 'error') => void;
}

export const DownloaderView: React.FC<DownloaderViewProps> = ({
  currentPin,
  history,
  onPinExtracted,
  onSelectHistoryPin,
  onRemoveHistoryPin,
  onSendToChat,
  onSendToCaptions,
  onNotify,
}) => {
  const [urlInput, setUrlInput] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);

  const [helperOpen, setHelperOpen] = useState(false);
  const [pastedStreams, setPastedStreams] = useState('');
  const [pastedTitle, setPastedTitle] = useState('');
  const [parsingPaste, setParsingPaste] = useState(false);
  const [convertingId, setConvertingId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyText = (text: string, key: string, label = 'Copied') => {
    navigator.clipboard?.writeText(text).then(
      () => {
        setCopiedKey(key);
        onNotify(label, 'Copied to clipboard.', 'success');
        window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
      },
      () => onNotify('Copy failed', 'Select the text and copy manually.', 'warning'),
    );
  };

  const handleExtract = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed) {
      onNotify('Paste a link', 'Enter a Pinterest pin URL or direct pinimg.com stream URL.', 'warning');
      return;
    }

    setExtracting(true);
    setExtractError(null);
    try {
      const resp = await fetch('/api/pinterest/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmed }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Could not inspect that link.');
      }

      const pin: ExtractedPin = {
        id: `pin_${Date.now()}`,
        sourceUrl: data.sourceUrl || trimmed,
        finalUrl: data.finalUrl || trimmed,
        title: data.title || 'Pinterest Pin',
        description: data.description || '',
        mediaType: data.mediaType || 'video',
        thumbnailUrl: data.thumbnailUrl,
        variants: Array.isArray(data.variants) ? data.variants : [],
        extractedAt: new Date().toISOString(),
        blocked: Boolean(data.blocked),
        message: data.message,
      };

      onPinExtracted(pin);

      if (pin.blocked || pin.variants.length === 0) {
        setHelperOpen(true);
        onNotify(
          'Browser extractor ready',
          'Pinterest blocked direct server fetching. Use the 1-click DevTools script below.',
          'warning',
        );
      } else {
        onNotify(
          'Media ready',
          `Found ${pin.variants.length} stream/file option(s) sorted highest quality first.`,
          'success',
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Extraction failed.';
      setExtractError(msg);
      onNotify('Error', msg, 'error');
    } finally {
      setExtracting(false);
    }
  };

  const handleParsePasted = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pastedStreams.trim()) {
      onNotify('Nothing pasted', 'Paste the URLs or console output from getHDVideoLinks().', 'warning');
      return;
    }

    setParsingPaste(true);
    try {
      const resp = await fetch('/api/pinterest/parse-streams', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: pastedStreams }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'No valid Pinterest media URLs found.');
      }

      const title = pastedTitle.trim() || currentPin?.title || 'Pinterest HD Video';
      const mergedPin: ExtractedPin = {
        id: `pin_${Date.now()}`,
        sourceUrl: currentPin?.sourceUrl || data.variants[0]?.url || '',
        finalUrl: currentPin?.finalUrl || data.variants[0]?.url || '',
        title,
        description: currentPin?.description || 'Extracted directly from browser network streams.',
        mediaType: data.mediaType || 'video',
        thumbnailUrl: data.thumbnailUrl || currentPin?.thumbnailUrl,
        variants: data.variants,
        extractedAt: new Date().toISOString(),
        blocked: false,
        message: 'Sorted highest quality first. Click Download MP4 to convert cleanly via ffmpeg.',
      };

      onPinExtracted(mergedPin);
      setPastedStreams('');
      setPastedTitle('');
      setHelperOpen(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      onNotify('Streams ready', `Detected ${data.variants.length} quality option(s).`, 'success');
    } catch (err) {
      onNotify('Parse error', err instanceof Error ? err.message : 'Could not parse links.', 'error');
    } finally {
      setParsingPaste(false);
    }
  };

  const handleConvertHls = async (variant: MediaVariant, pinTitle: string) => {
    setConvertingId(variant.id);
    onNotify('Converting to MP4', `Packaging ${variant.qualityLabel} stream via ffmpeg...`, 'info');
    try {
      const resp = await fetch('/api/pinterest/convert-hls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: variant.url, title: pinTitle }),
      });
      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({ error: 'Conversion failed.' }));
        throw new Error(errData.error || 'Conversion failed.');
      }

      const blob = await resp.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = sanitizeDownloadFilename(pinTitle, 'mp4');
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
      onNotify('Download started', `Clean watermark-free MP4 (${variant.qualityLabel}) ready.`, 'success');
    } catch (err) {
      onNotify(
        'Server convert failed',
        err instanceof Error ? err.message : 'Copy the ffmpeg command to download locally.',
        'error',
      );
    } finally {
      setConvertingId(null);
    }
  };

  const getDirectDownloadHref = (variant: MediaVariant, title: string) => {
    const filename = sanitizeDownloadFilename(title, variant.format);
    return `/api/pinterest/download?url=${encodeURIComponent(variant.url)}&filename=${encodeURIComponent(filename)}`;
  };

  const directMp4 = currentPin?.variants.find((v) => v.format === 'mp4');

  return (
    <div className="space-y-8">
      {/* Hero Input */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8">
        <div className="max-w-2xl">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Pinterest Media Downloader
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Paste any Pinterest link or <span className="font-mono text-xs">v1.pinimg.com</span> stream URL to grab clean, watermark-free MP4 videos, GIFs, and original HD images. No login or Pinterest API key required.
          </p>
        </div>

        <form onSubmit={handleExtract} className="mt-6 flex flex-col gap-3 sm:flex-row">
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://www.pinterest.com/pin/... or https://pin.it/... or .m3u8 URL"
            aria-label="Pinterest URL or stream link"
            className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <button
            type="submit"
            disabled={extracting}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            {extracting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            {extracting ? 'Extracting...' : 'Extract Media'}
          </button>
        </form>

        {extractError && (
          <div className="mt-4 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
            {extractError}
          </div>
        )}

        {/* Compact 3-Step Guide */}
        <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-slate-100 dark:border-slate-800 pt-5 text-xs text-slate-600 dark:text-slate-400">
          <div>
            <span className="font-semibold text-slate-900 dark:text-slate-100">1. Copy Link</span>
            <p className="mt-0.5">Copy the pin URL from Pinterest or use the stream extractor script.</p>
          </div>
          <div>
            <span className="font-semibold text-slate-900 dark:text-slate-100">2. Paste &amp; Process</span>
            <p className="mt-0.5">Detects MP4, HLS (.m3u8), GIF, or original HD image sorted highest first.</p>
          </div>
          <div>
            <span className="font-semibold text-slate-900 dark:text-slate-100">3. Download Instantly</span>
            <p className="mt-0.5">Clean, watermark-free files. HLS streams remux to MP4 via server ffmpeg.</p>
          </div>
        </div>
      </section>

      {/* Extracted Results */}
      {currentPin && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-12">
            {/* Preview Column */}
            <div className="lg:col-span-5 bg-slate-100 dark:bg-slate-950 p-5 flex flex-col items-center justify-center border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800">
              {directMp4 ? (
                <video
                  src={getDirectDownloadHref(directMp4, currentPin.title)}
                  controls
                  playsInline
                  poster={currentPin.thumbnailUrl}
                  className="max-h-[420px] w-auto rounded-xl bg-black"
                />
              ) : currentPin.thumbnailUrl ? (
                <img
                  src={currentPin.thumbnailUrl}
                  alt={currentPin.title}
                  className="max-h-[420px] w-auto rounded-xl object-contain"
                />
              ) : (
                <div className="flex flex-col items-center justify-center py-14 text-slate-400">
                  {currentPin.mediaType === 'video' ? (
                    <Film className="h-10 w-10 mb-2" />
                  ) : (
                    <ImageIcon className="h-10 w-10 mb-2" />
                  )}
                  <span className="text-xs">No thumbnail preview available</span>
                </div>
              )}
            </div>

            {/* Variants & Actions Column */}
            <div className="lg:col-span-7 p-6 space-y-5">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">
                    {currentPin.mediaType} · {currentPin.variants.length} option{currentPin.variants.length === 1 ? '' : 's'}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSendToChat(currentPin)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      Ask AI
                    </button>
                    <button
                      type="button"
                      onClick={() => onSendToCaptions(currentPin)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 px-3 py-1.5 text-xs font-medium text-white dark:text-slate-900 hover:opacity-90 cursor-pointer"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Write Captions
                    </button>
                  </div>
                </div>
                <h2 className="mt-2 text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {currentPin.title}
                </h2>
                {currentPin.message && (
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {currentPin.message}
                  </p>
                )}
              </div>

              {currentPin.variants.length > 0 ? (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                  {currentPin.variants.map((variant) => {
                    const isHls = variant.format === 'm3u8';
                    const isConverting = convertingId === variant.id;
                    const ffmpegCmd = buildFfmpegCommand(variant.url, currentPin.title);

                    return (
                      <div
                        key={variant.id}
                        className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between px-4 py-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {variant.qualityLabel}
                            </span>
                            <span className="font-mono text-xs uppercase text-slate-500 dark:text-slate-400">
                              .{variant.format}
                            </span>
                          </div>
                          <div className="mt-0.5 truncate font-mono text-[11px] text-slate-400 max-w-md">
                            {variant.url}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {isHls ? (
                            <>
                              <button
                                type="button"
                                disabled={isConverting}
                                onClick={() => handleConvertHls(variant, currentPin.title)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                              >
                                {isConverting ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Download className="h-3.5 w-3.5" />
                                )}
                                {isConverting ? 'Converting...' : 'Download MP4'}
                              </button>
                              <button
                                type="button"
                                onClick={() => copyText(ffmpegCmd, `ff_${variant.id}`, 'FFmpeg command copied')}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                              >
                                {copiedKey === `ff_${variant.id}` ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                                ) : (
                                  <Code2 className="h-3.5 w-3.5" />
                                )}
                                FFmpeg
                              </button>
                            </>
                          ) : (
                            <a
                              href={getDirectDownloadHref(variant, currentPin.title)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
                            >
                              <Download className="h-3.5 w-3.5" />
                              Download Instantly
                            </a>
                          )}

                          <button
                            type="button"
                            aria-label="Copy stream URL"
                            onClick={() => copyText(variant.url, `u_${variant.id}`, 'Stream URL copied')}
                            className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            {copiedKey === `u_${variant.id}` ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 p-4 text-xs text-amber-900 dark:text-amber-200">
                  Pinterest did not return direct media links to the server. Open the Browser Stream Extractor right below, run the 1-click script on the pin tab in your browser, and paste the copied links to download the real MP4.
                </div>
              )}

              {currentPin.finalUrl && (
                <a
                  href={currentPin.finalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open source link
                </a>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Browser Stream Extractor (getHDVideoLinks workflow) */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <button
          type="button"
          onClick={() => setHelperOpen((o) => !o)}
          className="w-full flex items-center justify-between gap-4 px-6 py-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
        >
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Browser Stream Extractor (When Pinterest Blocks Server Fetch)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Run <span className="font-mono">getHDVideoLinks()</span> in DevTools on any Pinterest video tab, then paste the URLs to convert &amp; download HD MP4.
            </p>
          </div>
          {helperOpen ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
          )}
        </button>

        {helperOpen && (
          <div className="border-t border-slate-200 dark:border-slate-800 p-6 space-y-5">
            <div>
              <div className="flex items-center justify-between gap-3 mb-2">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Step 1 — Open the Pinterest pin, press F12 → Console, and run this script:
                </span>
                <button
                  type="button"
                  onClick={() => copyText(BROWSER_STREAM_SNIPPET, 'snippet', 'Console script copied')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                >
                  {copiedKey === 'snippet' ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  Copy Script
                </button>
              </div>
              <pre className="overflow-x-auto rounded-xl bg-slate-950 p-4 font-mono text-[11px] leading-relaxed text-slate-200">
                {BROWSER_STREAM_SNIPPET}
              </pre>
            </div>

            <form onSubmit={handleParsePasted} className="space-y-3">
              <div>
                <label htmlFor="paste-title" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Optional filename / title
                </label>
                <input
                  id="paste-title"
                  type="text"
                  value={pastedTitle}
                  onChange={(e) => setPastedTitle(e.target.value)}
                  placeholder="e.g., minimalist-desk-setup"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label htmlFor="paste-streams" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Step 2 — Paste the copied <span className="font-mono">.m3u8</span> / <span className="font-mono">.mp4</span> / console table output here:
                </label>
                <textarea
                  id="paste-streams"
                  rows={4}
                  value={pastedStreams}
                  onChange={(e) => setPastedStreams(e.target.value)}
                  placeholder="https://v1.pinimg.com/videos/mc/hls/.../clip_1080w.m3u8"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 font-mono text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <button
                type="submit"
                disabled={parsingPaste}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-semibold text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-60 cursor-pointer"
              >
                {parsingPaste ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                Parse &amp; Sort HD Streams
              </button>
            </form>
          </div>
        )}
      </section>

      {/* Real Saved History (LocalStorage only — starts empty, zero fake items) */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Your Recent Extractions ({history.length})
        </h2>
        {history.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No items saved yet. Paste a Pinterest link or stream URL above to extract your first video, GIF, or HD image.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {history.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  {item.thumbnailUrl ? (
                    <img
                      src={item.thumbnailUrl}
                      alt={item.title}
                      className="h-14 w-12 shrink-0 rounded-lg object-cover bg-slate-100 dark:bg-slate-800"
                    />
                  ) : (
                    <div className="flex h-14 w-12 shrink-0 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-400">
                      <Film className="h-5 w-5" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                      {item.title}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400 uppercase">
                      {item.mediaType} · {item.variants.length} file{item.variants.length === 1 ? '' : 's'}
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between border-t border-slate-100 dark:border-slate-800 pt-2.5">
                  <button
                    type="button"
                    onClick={() => onSelectHistoryPin(item)}
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Open
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${item.title}`}
                    onClick={() => onRemoveHistoryPin(item.id)}
                    className="rounded p-1 text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
