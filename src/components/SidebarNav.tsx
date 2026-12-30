import React from 'react';
import {
  BarChart3,
  CalendarDays,
  Film,
  LayoutDashboard,
  Link2,
  ListChecks,
  Settings,
  Workflow,
  X,
} from 'lucide-react';
import { NavSection } from '../types';

export const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'accounts', label: 'Social Accounts', shortLabel: 'Accounts', icon: Link2 },
  { id: 'library', label: 'Video Library', shortLabel: 'Videos', icon: Film },
  { id: 'queue', label: 'Publishing Queue', shortLabel: 'Queue', icon: ListChecks },
  { id: 'scheduler', label: 'Calendar & Schedule', shortLabel: 'Schedule', icon: CalendarDays },
  { id: 'pipeline', label: 'Automation Pipeline', shortLabel: 'Pipeline', icon: Workflow },
  { id: 'analytics', label: 'Analytics & Export', shortLabel: 'Analytics', icon: BarChart3 },
  { id: 'settings', label: 'Branding & Settings', shortLabel: 'Settings', icon: Settings },
];

interface SidebarNavProps {
  active: NavSection;
  onSelect: (section: NavSection) => void;
  brandName: string;
  queueBadge: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  automationRunning: boolean;
}

export const SidebarNav: React.FC<SidebarNavProps> = ({
  active,
  onSelect,
  brandName,
  queueBadge,
  mobileOpen,
  onCloseMobile,
  automationRunning,
}) => {
  const navContent = (
    <div className="flex h-full flex-col justify-between">
      <div>
        <div className="flex h-16 items-center justify-between px-5 border-b border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => {
              onSelect('overview');
              onCloseMobile();
            }}
            className="text-left cursor-pointer"
          >
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
              {brandName}
            </span>
          </button>
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={onCloseMobile}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 lg:hidden cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="mt-4 space-y-1 px-3" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = active === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelect(item.id);
                  onCloseMobile();
                }}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'queue' && queueBadge > 0 && (
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      isActive ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {queueBadge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="p-4 border-t border-slate-200 dark:border-slate-800">
        <div className="text-xs text-slate-500 dark:text-slate-400">
          <div className="font-medium text-slate-900 dark:text-slate-100">
            {automationRunning ? 'Automation active' : 'Automation paused'}
          </div>
          <div className="mt-0.5">4K (2160p) download priority</div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-64 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        {navContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 w-72 max-w-[85vw] border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            {navContent}
          </aside>
        </div>
      )}

      {/* Mobile compact bottom tab bar (<= 60px so combined sticky height stays well under 15%) */}
      <nav
        aria-label="Mobile quick navigation"
        className="fixed inset-x-0 bottom-0 z-30 flex h-14 items-center justify-around border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur lg:hidden"
      >
        {NAV_ITEMS.filter((i) =>
          ['overview', 'accounts', 'library', 'queue', 'analytics'].includes(i.id),
        ).map((item) => {
          const Icon = item.icon;
          const isActive = active === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              className={`flex flex-1 flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-medium cursor-pointer ${
                isActive
                  ? 'text-blue-600 dark:text-blue-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
};
