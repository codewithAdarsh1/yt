import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Play,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { PublishingMode, PublishJob, SocialPlatform } from '../types';
import { computeExponentialBackoffMs, PLATFORM_LABELS } from '../utils/publishingEngine';
import { PlatformIcon } from '../components/PlatformIcon';
import { ImageWithFallback } from '../components/ImageWithFallback';

interface QueueViewProps {
  queue: PublishJob[];
  publishingMode: PublishingMode;
  onSetPublishingMode: (mode: PublishingMode) => void;
  onApproveJob: (jobId: string) => void;
  onPublishNow: (jobId: string) => void;
  onRetryJob: (jobId: string) => void;
  onRemoveJob: (jobId: string) => void;
  onBulkApproveAll: () => void;
  onBulkAddPreset: (count: 10 | 50 | 100) => void;
}

const FILTER_OPTIONS: Array<{ id: 'all' | SocialPlatform; label: string }> = [
  { id: 'all', label: 'All Platforms' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'tiktok', label: 'TikTok' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'facebook', label: 'Facebook' },
  { id: 'pinterest', label: 'Pinterest' },
];

export const QueueView: React.FC<QueueViewProps> = ({
  queue,
  publishingMode,
  onSetPublishingMode,
  onApproveJob,
  onPublishNow,
  onRetryJob,
  onRemoveJob,
  onBulkApproveAll,
  onBulkAddPreset,
}) => {
  const [platformFilter, setPlatformFilter] = useState<'all' | SocialPlatform>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const filtered = queue.filter((j) => {
    const platOk = platformFilter === 'all' || j.platform === platformFilter;
    const statusOk = statusFilter === 'all' || j.status === statusFilter;
    return platOk && statusOk;
  });

  const pendingApprovals = queue.filter((j) => j.status === 'awaiting_approval').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Publishing Queue
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Idempotent per-platform jobs with retry backoff and approval controls. Actions run as preview simulations until live platform OAuth APIs are connected.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap sm:flex-nowrap">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1 shrink-0">
            <button
              type="button"
              onClick={() => onSetPublishingMode('automatic')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                publishingMode === 'automatic'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Automatic
            </button>
            <button
              type="button"
              onClick={() => onSetPublishingMode('manual')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                publishingMode === 'manual'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Manual Approval
            </button>
          </div>
          {pendingApprovals > 0 && (
            <button
              type="button"
              onClick={onBulkApproveAll}
              className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Approve All ({pendingApprovals})
            </button>
          )}
        </div>
      </div>

      {/* Bulk batch presets + Filters */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter queue by platform">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setPlatformFilter(opt.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                platformFilter === opt.id
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter queue by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200"
          >
            <option value="all">All statuses</option>
            <option value="awaiting_approval">Awaiting approval</option>
            <option value="queued">Queued</option>
            <option value="uploading">Uploading</option>
            <option value="retry_scheduled">Retry scheduled</option>
            <option value="draft_saved">Draft saved</option>
            <option value="published">Published</option>
            <option value="failed">Failed</option>
          </select>

          <span className="text-xs text-slate-400 hidden sm:inline">Bulk add:</span>
          {([10, 50, 100] as const).map((cnt) => (
            <button
              key={cnt}
              type="button"
              onClick={() => onBulkAddPreset(cnt)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer tabular-nums"
            >
              +{cnt}
            </button>
          ))}
        </div>
      </div>

      {/* Queue Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No publishing jobs match the current filter. Select videos in the Video Library or use bulk batch presets above.
          </div>
        ) : (
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="px-3.5 py-3">Video &amp; Job ID</th>
                <th className="px-3 py-3">Platform</th>
                <th className="px-3 py-3">Delivery</th>
                <th className="px-3 py-3">Scheduled</th>
                <th className="px-3 py-3">Status &amp; Progress</th>
                <th className="px-3.5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filtered.map((job) => {
                const backoffSec = Math.round(computeExponentialBackoffMs(Math.max(1, job.attempts)) / 1000);
                return (
                  <tr key={job.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-3.5 py-3">
                      <div className="flex items-center gap-3">
                        <div className="h-12 w-8 shrink-0 overflow-hidden rounded bg-slate-200 dark:bg-slate-800">
                          <ImageWithFallback src={job.thumbnailUrl} alt={job.videoTitle} />
                        </div>
                        <div className="min-w-0">
                          <div className="max-w-[205px] truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                            {job.videoTitle}
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-slate-400 dark:text-slate-500 truncate max-w-[205px]">
                            ID: {job.idempotencyKey}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 dark:text-slate-200">
                        <PlatformIcon platform={job.platform} className="h-4 w-4" />
                        {PLATFORM_LABELS[job.platform]}
                      </span>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-xs capitalize text-slate-600 dark:text-slate-300">
                      {job.mode === 'draft' ? 'Draft Fallback' : job.mode}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                      {new Date(job.scheduledFor).toLocaleString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="px-3 py-3">
                      <div className="space-y-1">
                        {job.status === 'published' && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Published
                          </span>
                        )}
                        {job.status === 'draft_saved' && (
                          <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                            Saved as Draft
                          </span>
                        )}
                        {job.status === 'awaiting_approval' && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                            <Clock className="h-3.5 w-3.5" />
                            Awaiting Approval
                          </span>
                        )}
                        {job.status === 'queued' && (
                          <span className="text-xs font-medium text-blue-700 dark:text-blue-400">
                            Queued
                          </span>
                        )}
                        {job.status === 'uploading' && (
                          <div className="w-28 space-y-1">
                            <div className="font-mono text-xs tabular-nums text-blue-700 dark:text-blue-400">
                              Uploading {job.progress}%
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                              <div
                                className="h-full bg-blue-600 transition-all"
                                style={{ width: `${job.progress}%` }}
                              />
                            </div>
                          </div>
                        )}
                        {job.status === 'retry_scheduled' && (
                          <div className="text-xs text-rose-700 dark:text-rose-400">
                            Retry #{job.attempts + 1} (backoff {backoffSec}s)
                          </div>
                        )}
                        {job.status === 'failed' && (
                          <span className="text-xs font-medium text-rose-700 dark:text-rose-400">
                            Failed
                          </span>
                        )}
                        {job.errorMessage && (
                          <div className="max-w-[220px] truncate text-[11px] text-slate-500 dark:text-slate-400" title={job.errorMessage}>
                            {job.errorMessage}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="px-3.5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {job.status === 'awaiting_approval' && (
                          <button
                            type="button"
                            onClick={() => onApproveJob(job.id)}
                            className="rounded-md bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
                          >
                            Approve
                          </button>
                        )}
                        {(job.status === 'queued' || job.status === 'retry_scheduled') && (
                          <button
                            type="button"
                            onClick={() => (job.status === 'retry_scheduled' ? onRetryJob(job.id) : onPublishNow(job.id))}
                            aria-label={job.status === 'retry_scheduled' ? `Retry ${job.videoTitle}` : `Publish ${job.videoTitle} now`}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            {job.status === 'retry_scheduled' ? (
                              <>
                                <RefreshCw className="h-3 w-3" />
                                Retry
                              </>
                            ) : (
                              <>
                                <Play className="h-3 w-3" />
                                Simulate
                              </>
                            )}
                          </button>
                        )}
                        {job.status !== 'published' && (
                          <button
                            type="button"
                            aria-label={`Remove ${job.videoTitle} from queue`}
                            onClick={() => onRemoveJob(job.id)}
                            className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
