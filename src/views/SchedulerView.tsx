import React from 'react';
import { CalendarDays, ShieldCheck } from 'lucide-react';
import { PublishJob, ScheduleConfig, SocialPlatform } from '../types';
import { PLATFORM_LABELS } from '../utils/publishingEngine';
import { PlatformIcon } from '../components/PlatformIcon';

interface SchedulerViewProps {
  schedule: ScheduleConfig;
  queue: PublishJob[];
  onChangeSchedule: (next: ScheduleConfig) => void;
  onAutoSchedule: () => void;
}

const PRESETS: Array<{ id: ScheduleConfig['preset']; label: string; value: number }> = [
  { id: '1', label: '1 / day', value: 1 },
  { id: '2', label: '2 / day', value: 2 },
  { id: '3', label: '3 / day', value: 3 },
  { id: '5', label: '5 / day', value: 5 },
  { id: '10', label: '10 / day', value: 10 },
  { id: 'custom', label: 'Custom', value: 4 },
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TIMEZONES = [
  'America/Los_Angeles',
  'America/New_York',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Kolkata',
  'Asia/Tokyo',
  'UTC',
];
const PLATFORMS: SocialPlatform[] = ['youtube', 'tiktok', 'instagram', 'facebook', 'pinterest'];

export const SchedulerView: React.FC<SchedulerViewProps> = ({
  schedule,
  queue,
  onChangeSchedule,
  onAutoSchedule,
}) => {
  const toggleDay = (day: number) => {
    const exists = schedule.daysOfWeek.includes(day);
    const next = exists
      ? schedule.daysOfWeek.filter((d) => d !== day)
      : [...schedule.daysOfWeek, day].sort((a, b) => a - b);
    if (next.length === 0) return;
    onChangeSchedule({ ...schedule, daysOfWeek: next });
  };

  // Build upcoming 7-day calendar columns anchored to 2026-12-29
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date('2026-12-29T12:00:00Z');
    d.setUTCDate(d.getUTCDate() + i);
    const dateKey = d.toISOString().slice(0, 10);
    const matching = queue.filter((j) => j.scheduledFor.slice(0, 10) === dateKey);
    return {
      dateKey,
      weekday: WEEKDAYS[d.getUTCDay()],
      dayNum: d.getUTCDate(),
      enabled: schedule.daysOfWeek.includes(d.getUTCDay()),
      jobs: matching,
    };
  });

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Smart Publishing Scheduler
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Configure daily volume, platform frequency limits, time zone, and duplicate prevention rules.
          </p>
        </div>

        <button
          type="button"
          onClick={onAutoSchedule}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 whitespace-nowrap cursor-pointer"
        >
          <CalendarDays className="h-4 w-4" />
          Auto-Distribute Library
        </button>
      </div>

      {/* Config Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-6">
          <div>
            <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Videos Per Day Preset
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {PRESETS.map((p) => {
                const active = schedule.preset === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() =>
                      onChangeSchedule({
                        ...schedule,
                        preset: p.id,
                        videosPerDay: p.id === 'custom' ? schedule.videosPerDay : p.value,
                      })
                    }
                    className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
            {schedule.preset === 'custom' && (
              <label className="mt-3 inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <span>Custom count:</span>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={schedule.videosPerDay}
                  onChange={(e) =>
                    onChangeSchedule({
                      ...schedule,
                      videosPerDay: Math.max(1, Math.min(50, Number(e.target.value) || 1)),
                    })
                  }
                  className="w-20 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1 font-mono text-xs text-slate-900 dark:text-slate-100"
                />
              </label>
            )}
          </div>

          <div>
            <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Publishing Days
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {WEEKDAYS.map((day, idx) => {
                const active = schedule.daysOfWeek.includes(idx);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleDay(idx)}
                    aria-pressed={active}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="block">
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">Time Zone</span>
              <select
                value={schedule.timezone}
                onChange={(e) => onChangeSchedule({ ...schedule, timezone: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                {TIMEZONES.map((tz) => (
                  <option key={tz} value={tz}>{tz}</option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">Daily Limit</span>
              <input
                type="number"
                min={1}
                max={100}
                value={schedule.dailyLimit}
                onChange={(e) => onChangeSchedule({ ...schedule, dailyLimit: Math.max(1, Number(e.target.value) || 1) })}
                className="mt-1.5 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
              />
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">Weekly Limit</span>
              <input
                type="number"
                min={1}
                max={500}
                value={schedule.weeklyLimit}
                onChange={(e) => onChangeSchedule({ ...schedule, weeklyLimit: Math.max(1, Number(e.target.value) || 1) })}
                className="mt-1.5 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
              />
            </label>
          </div>

          <label className="flex items-center justify-between gap-4 border-t border-slate-100 dark:border-slate-800 pt-4 cursor-pointer">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                Prevent duplicate publishing using unique job idempotency keys
              </span>
            </div>
            <input
              type="checkbox"
              checked={schedule.duplicateGuard}
              onChange={(e) => onChangeSchedule({ ...schedule, duplicateGuard: e.target.checked })}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
          </label>
        </div>

        {/* Platform Frequency Caps */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Daily Cap by Platform
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Control maximum daily posts per connected channel.
          </p>
          <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {PLATFORMS.map((p) => (
              <div key={p} className="flex items-center justify-between py-2.5">
                <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 dark:text-slate-200">
                  <PlatformIcon platform={p} className="h-4 w-4" />
                  {PLATFORM_LABELS[p].split(' ')[0]}
                </span>
                <input
                  type="number"
                  min={0}
                  max={20}
                  aria-label={`${PLATFORM_LABELS[p]} daily cap`}
                  value={schedule.platformFrequency[p]}
                  onChange={(e) =>
                    onChangeSchedule({
                      ...schedule,
                      platformFrequency: {
                        ...schedule.platformFrequency,
                        [p]: Math.max(0, Math.min(20, Number(e.target.value) || 0)),
                      },
                    })
                  }
                  className="w-16 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-1 text-right font-mono text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
            ))}
          </div>

          <div className="mt-4 border-t border-slate-100 dark:border-slate-800 pt-3">
            <div className="text-xs font-medium text-slate-600 dark:text-slate-400">Preferred Slots (comma separated)</div>
            <input
              type="text"
              aria-label="Preferred publishing times"
              value={schedule.preferredTimes.join(', ')}
              onChange={(e) =>
                onChangeSchedule({
                  ...schedule,
                  preferredTimes: e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
              className="mt-1.5 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 font-mono text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>
      </div>

      {/* 7-Day Calendar Grid */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Upcoming 7-Day Publishing Calendar
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
          {days.map((day) => (
            <div
              key={day.dateKey}
              className={`rounded-xl border p-3 min-h-[160px] flex flex-col ${
                day.enabled
                  ? 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                  : 'border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 opacity-65'
              }`}
            >
              <div className="flex items-baseline justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{day.weekday}</span>
                <span className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {day.dayNum}
                </span>
              </div>

              <div className="mt-2.5 space-y-2 flex-1">
                {day.jobs.length === 0 ? (
                  <div className="text-[11px] text-slate-400 dark:text-slate-500">
                    {day.enabled ? 'Open slot' : 'Paused day'}
                  </div>
                ) : (
                  day.jobs.slice(0, 4).map((job) => (
                    <div
                      key={job.id}
                      className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2 text-[11px]"
                    >
                      <div className="flex items-center gap-1.5 font-medium text-slate-900 dark:text-slate-100 truncate">
                        <PlatformIcon platform={job.platform} className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{job.videoTitle}</span>
                      </div>
                      <div className="mt-1 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                        {new Date(job.scheduledFor).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
                        {' · '}
                        {job.status.replace('_', ' ')}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
