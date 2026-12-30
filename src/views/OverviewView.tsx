import React from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Pause,
  Play,
  RefreshCw,
} from 'lucide-react';
import {
  AnalyticsRecord,
  NavSection,
  PublishingMode,
  PublishJob,
  ScheduleConfig,
  SocialAccount,
  VideoAsset,
} from '../types';
import { computeAnalyticsTotals, formatCompactNumber, PLATFORM_LABELS } from '../utils/publishingEngine';
import { PlatformIcon } from '../components/PlatformIcon';
import { ImageWithFallback } from '../components/ImageWithFallback';

interface OverviewViewProps {
  accounts: SocialAccount[];
  videos: VideoAsset[];
  queue: PublishJob[];
  analytics: AnalyticsRecord[];
  schedule: ScheduleConfig;
  publishingMode: PublishingMode;
  automationRunning: boolean;
  onToggleAutomation: () => void;
  onNavigate: (section: NavSection) => void;
  onSetPublishingMode: (mode: PublishingMode) => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  accounts,
  videos,
  queue,
  analytics,
  schedule,
  publishingMode,
  automationRunning,
  onToggleAutomation,
  onNavigate,
  onSetPublishingMode,
}) => {
  const totals = computeAnalyticsTotals(analytics);
  const connectedCount = accounts.filter((a) => a.status === 'connected').length;
  const expiredCount = accounts.filter((a) => a.status === 'expired').length;
  const uhdReadyCount = videos.filter((v) => v.resolution === '2160p').length;
  const activeQueue = queue.filter((j) =>
    ['queued', 'uploading', 'awaiting_approval', 'retry_scheduled'].includes(j.status),
  );

  return (
    <div className="space-y-8">
      {/* Header action strip */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-xl">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Central Publishing Desk
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Automate 4K vertical videos across YouTube Shorts, TikTok, Instagram Reels, Facebook Reels, and Pinterest.
          </p>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 shrink-0">
          <div
            className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1 shrink-0"
            role="group"
            aria-label="Publishing approval mode"
          >
            <button
              type="button"
              onClick={() => onSetPublishingMode('automatic')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                publishingMode === 'automatic'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Automatic Mode
            </button>
            <button
              type="button"
              onClick={() => onSetPublishingMode('manual')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                publishingMode === 'manual'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Manual Approval
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleAutomation}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              automationRunning
                ? 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white'
                : 'bg-blue-600 text-white hover:bg-blue-700'
            }`}
          >
            {automationRunning ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            {automationRunning ? 'Pause Automation' : 'Start Automation'}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
        <div className="p-5 border-b border-r lg:border-b-0 border-slate-200 dark:border-slate-800">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Cross-Platform Views</div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {formatCompactNumber(totals.views)}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {totals.engagementRate}% avg. engagement
          </div>
        </div>

        <div className="p-5 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Connected Accounts</div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {connectedCount} / {accounts.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {expiredCount > 0 ? `${expiredCount} token needs reconnect` : 'All tokens healthy'}
          </div>
        </div>

        <div className="p-5 border-r border-slate-200 dark:border-slate-800">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">4K Master Library</div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {uhdReadyCount} / {videos.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            2160p priority active
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Active Queue Jobs</div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {activeQueue.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {schedule.videosPerDay} videos/day cadence
          </div>
        </div>
      </div>

      {/* Two-column operational grid */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-stretch">
        {/* Upcoming Queue */}
        <section className="xl:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Upcoming Publishing Queue
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('queue')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
            >
              Manage Queue
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 flex-1">
            {queue.slice(0, 5).map((job) => (
              <div key={job.id} className="flex items-center gap-4 px-5 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                <div className="h-14 w-10 shrink-0 overflow-hidden rounded-md bg-slate-200 dark:bg-slate-800">
                  <ImageWithFallback src={job.thumbnailUrl} alt={job.videoTitle} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                    {job.videoTitle}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <PlatformIcon platform={job.platform} className="h-3.5 w-3.5" />
                      {PLATFORM_LABELS[job.platform]}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {new Date(job.scheduledFor).toLocaleString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{job.mode} mode</span>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  {job.status === 'published' && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Published
                    </span>
                  )}
                  {job.status === 'draft_saved' && (
                    <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                      TikTok Draft
                    </span>
                  )}
                  {job.status === 'awaiting_approval' && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                      <Clock className="h-3.5 w-3.5" />
                      Needs Approval
                    </span>
                  )}
                  {job.status === 'retry_scheduled' && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 dark:text-rose-400">
                      <RefreshCw className="h-3.5 w-3.5" />
                      Retry Scheduled
                    </span>
                  )}
                  {job.status === 'queued' && (
                    <span className="text-xs font-medium text-blue-700 dark:text-blue-400">
                      Queued
                    </span>
                  )}
                  {job.status === 'uploading' && (
                    <span className="font-mono text-xs font-medium text-blue-700 dark:text-blue-400 tabular-nums">
                      {job.progress}%
                    </span>
                  )}
                  {job.status === 'failed' && (
                    <span className="text-xs font-medium text-rose-700 dark:text-rose-400">
                      Failed
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Connected Channels Summary */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Platform Connections
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('accounts')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
            >
              Connect
            </button>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 flex-1">
            {accounts.map((acc) => (
              <div key={acc.id} className="flex items-center justify-between px-5 py-3.5">
                <div className="flex items-center gap-3 min-w-0">
                  <PlatformIcon platform={acc.platform} className="h-6 w-6 shrink-0" />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                      {acc.label}
                    </div>
                    <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {acc.status === 'disconnected' ? 'Not connected' : acc.handle}
                    </div>
                  </div>
                </div>
                <span
                  className={`shrink-0 text-xs font-medium ${
                    acc.status === 'connected'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : acc.status === 'expired'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {acc.status === 'connected'
                    ? acc.draftOnlyFallback
                      ? 'Draft Ready'
                      : 'Connected'
                    : acc.status === 'expired'
                      ? 'Expired'
                      : 'Disconnected'}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Quick Start Workflow */}
      <section className="border-t border-slate-200 dark:border-slate-800 pt-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {[
            { num: '01', title: 'Connect accounts once', desc: 'Authorize YouTube, TikTok, Instagram, Facebook, and Pinterest via official OAuth 2.0.', action: 'accounts' as NavSection, cta: 'Open accounts' },
            { num: '02', title: 'Discover 4K videos', desc: 'Batch import Pinterest video pins with 2160p Ultra HD download priority and fallback.', action: 'library' as NavSection, cta: 'Open library' },
            { num: '03', title: 'Watermark & AI metadata', desc: 'Apply transparent brand watermarks and generate tailored captions with Gemini AI.', action: 'settings' as NavSection, cta: 'Configure brand' },
            { num: '04', title: 'Schedule & monitor', desc: 'Pick daily volume (1–10+ videos/day), start automation, and export analytics.', action: 'scheduler' as NavSection, cta: 'Open calendar' },
          ].map((step) => (
            <div key={step.num} className="space-y-2">
              <div className="font-mono text-xs text-slate-400 dark:text-slate-500">{step.num}.</div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{step.title}</h3>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">{step.desc}</p>
              <button
                type="button"
                onClick={() => onNavigate(step.action)}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                {step.cta}
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
