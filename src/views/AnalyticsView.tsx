import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, ExternalLink, Sparkles } from 'lucide-react';
import { AIRecommendation, AnalyticsRecord, SocialPlatform } from '../types';
import {
  computeAnalyticsTotals,
  formatAnalyticsCsv,
  formatCompactNumber,
  PLATFORM_LABELS,
} from '../utils/publishingEngine';
import { PlatformIcon } from '../components/PlatformIcon';

interface AnalyticsViewProps {
  analytics: AnalyticsRecord[];
  onNotify: (title: string, message: string, severity: 'info' | 'success' | 'warning' | 'error') => void;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ analytics, onNotify }) => {
  const [platformFilter, setPlatformFilter] = useState<'all' | SocialPlatform>('all');
  const [rangeDays, setRangeDays] = useState<'7' | '30' | '90'>('30');
  const [recommendations, setRecommendations] = useState<AIRecommendation[]>([]);
  const [loadingAI, setLoadingAI] = useState(false);

  const filtered = useMemo(() => {
    const cutoff = new Date('2026-12-29T23:59:59Z');
    cutoff.setUTCDate(cutoff.getUTCDate() - Number(rangeDays));
    return analytics.filter((r) => {
      const platOk = platformFilter === 'all' || r.platform === platformFilter;
      const dateOk = new Date(r.publishedDate) >= cutoff;
      return platOk && dateOk;
    });
  }, [analytics, platformFilter, rangeDays]);

  const totals = useMemo(() => computeAnalyticsTotals(filtered), [filtered]);

  const chartData = useMemo(() => {
    const map = new Map<SocialPlatform, { platform: string; views: number; reach: number }>();
    for (const r of filtered) {
      const curr = map.get(r.platform) ?? { platform: PLATFORM_LABELS[r.platform].split(' ')[0], views: 0, reach: 0 };
      curr.views += r.views;
      curr.reach += r.reach;
      map.set(r.platform, curr);
    }
    return Array.from(map.values());
  }, [filtered]);

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = () => {
    downloadFile(formatAnalyticsCsv(filtered), `syncflow-analytics-${rangeDays}d.csv`, 'text/csv;charset=utf-8;');
    onNotify('Exported CSV', `Downloaded ${filtered.length} rows of analytics data.`, 'success');
  };

  const handleExportJson = () => {
    downloadFile(JSON.stringify({ rangeDays, totals, records: filtered }, null, 2), `syncflow-analytics-${rangeDays}d.json`, 'application/json');
    onNotify('Exported JSON', `Downloaded structured analytics report (${filtered.length} items).`, 'success');
  };

  const handleGenerateRecommendations = async () => {
    setLoadingAI(true);
    try {
      const resp = await fetch('/api/ai/recommendations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          summary: {
            totals,
            byPlatform: chartData,
            topVideos: filtered.slice(0, 5).map((r) => ({
              title: r.videoTitle,
              platform: r.platform,
              views: r.views,
              engagementRate: r.engagementRate,
              followersGained: r.followersGained,
            })),
          },
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !Array.isArray(data.recommendations)) {
        throw new Error(data.error || 'Could not generate AI recommendations');
      }
      setRecommendations(data.recommendations);
      onNotify('Recommendations ready', 'Generated fresh insights from your performance metrics.', 'success');
    } catch (err) {
      onNotify('AI insights error', err instanceof Error ? err.message : 'Unable to reach Gemini API.', 'error');
    } finally {
      setLoadingAI(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Analytics &amp; Export
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Cross-platform performance tracking across published videos with CSV and JSON export.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </button>
          <button
            type="button"
            disabled={loadingAI}
            onClick={handleGenerateRecommendations}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {loadingAI ? 'Analyzing...' : 'AI Insights'}
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'youtube', 'tiktok', 'instagram', 'facebook', 'pinterest'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPlatformFilter(p)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                platformFilter === p
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {p === 'all' ? 'All Platforms' : PLATFORM_LABELS[p].split(' ')[0]}
            </button>
          ))}
        </div>

        <select
          aria-label="Date range filter"
          value={rangeDays}
          onChange={(e) => setRangeDays(e.target.value as '7' | '30' | '90')}
          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200"
        >
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
          <option value="90">Last 90 days</option>
        </select>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        {[
          { label: 'Views', value: formatCompactNumber(totals.views) },
          { label: 'Reach', value: formatCompactNumber(totals.reach) },
          { label: 'Likes', value: formatCompactNumber(totals.likes) },
          { label: 'Comments', value: formatCompactNumber(totals.comments) },
          { label: 'Shares', value: formatCompactNumber(totals.shares) },
          { label: 'Followers +', value: `+${formatCompactNumber(totals.followersGained)}` },
        ].map((kpi, idx) => (
          <div
            key={kpi.label}
            className={`p-4 border-slate-200 dark:border-slate-800 ${
              idx < 4 ? 'border-b lg:border-b-0' : ''
            } ${idx % 2 === 0 ? 'border-r' : 'md:border-r'} ${idx === 5 ? 'lg:border-r-0' : 'lg:border-r'}`}
          >
            <div className="text-xs text-slate-500 dark:text-slate-400">{kpi.label}</div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {kpi.value}
            </div>
          </div>
        ))}
      </div>

      {/* Chart */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Views &amp; Reach by Platform ({rangeDays}d)
        </h2>
        <div className="mt-4 h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
              <XAxis dataKey="platform" tick={{ fill: '#64748b', fontSize: 12 }} />
              <YAxis
                tickFormatter={(val: number) => formatCompactNumber(val)}
                tick={{ fill: '#64748b', fontSize: 12 }}
              />
              <Tooltip
                formatter={(val: unknown) => (typeof val === 'number' ? val.toLocaleString() : String(val))}
                contentStyle={{
                  backgroundColor: '#0f172a',
                  border: '1px solid #334155',
                  borderRadius: '8px',
                  color: '#f8fafc',
                  fontSize: '12px',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
              <Bar dataKey="views" name="Views" fill="#2563EB" radius={[4, 4, 0, 0]} />
              <Bar dataKey="reach" name="Reach" fill="#64748B" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* AI Recommendations Output */}
      {recommendations.length > 0 && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            AI Performance Recommendations
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {recommendations.map((rec, i) => (
              <div key={i} className="rounded-lg bg-slate-50 dark:bg-slate-950 p-4 border border-slate-200 dark:border-slate-800">
                <div className="text-xs font-medium text-blue-600 dark:text-blue-400">
                  {rec.platform} · {rec.impact}
                </div>
                <h3 className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {rec.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {rec.action}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Performance Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <table className="w-full min-w-[820px] text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 font-medium text-slate-500 dark:text-slate-400">
              <th className="px-4 py-3">Video</th>
              <th className="px-4 py-3">Platform</th>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3 text-right">Views</th>
              <th className="px-4 py-3 text-right">Likes</th>
              <th className="px-4 py-3 text-right">Comments</th>
              <th className="px-4 py-3 text-right">Shares</th>
              <th className="px-4 py-3 text-right">Eng. Rate</th>
              <th className="px-4 py-3 text-right">Followers</th>
              <th className="px-4 py-3 text-right">Link</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {filtered.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100 max-w-[240px] truncate">
                  {r.videoTitle}
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                    <PlatformIcon platform={r.platform} className="h-3.5 w-3.5" />
                    {PLATFORM_LABELS[r.platform].split(' ')[0]}
                  </span>
                </td>
                <td className="px-4 py-3 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {r.publishedDate}
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">{r.views.toLocaleString()}</td>
                <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">{r.likes.toLocaleString()}</td>
                <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">{r.comments.toLocaleString()}</td>
                <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">{r.shares.toLocaleString()}</td>
                <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-emerald-700 dark:text-emerald-400">{r.engagementRate}%</td>
                <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">+{r.followersGained}</td>
                <td className="px-4 py-3 text-right">
                  <a
                    href={r.videoUrl}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Open ${r.videoTitle} on ${PLATFORM_LABELS[r.platform]}`}
                    className="inline-flex items-center text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
