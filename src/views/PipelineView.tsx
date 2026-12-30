import React from 'react';
import { ArrowDown, Pause, Play, Power } from 'lucide-react';
import { PipelineStage } from '../types';

interface PipelineViewProps {
  stages: PipelineStage[];
  automationRunning: boolean;
  onToggleAutomation: () => void;
  onUpdateStage: (stageId: string, patch: Partial<PipelineStage>) => void;
}

export const PipelineView: React.FC<PipelineViewProps> = ({
  stages,
  automationRunning,
  onToggleAutomation,
  onUpdateStage,
}) => {
  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Intelligent Automation Pipeline
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Pause, resume, or disable any stage from Pinterest discovery and 4K download through multi-platform publishing and AI insights.
          </p>
        </div>

        <button
          type="button"
          onClick={onToggleAutomation}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
            automationRunning
              ? 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900'
              : 'bg-blue-600 text-white hover:bg-blue-700'
          }`}
        >
          {automationRunning ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          {automationRunning ? 'Pause All Stages' : 'Start Automation'}
        </button>
      </div>

      <div className="max-w-4xl space-y-2">
        {stages.map((stage, idx) => (
          <React.Fragment key={stage.id}>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-4 min-w-0">
                <div className="font-mono text-xs font-semibold text-slate-400 dark:text-slate-500 pt-0.5 tabular-nums">
                  {String(stage.order).padStart(2, '0')}.
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {stage.label}
                    </h2>
                    <span
                      className={`text-xs font-medium ${
                        !stage.enabled
                          ? 'text-slate-400 dark:text-slate-500'
                          : stage.status === 'active'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {!stage.enabled ? 'Disabled' : stage.status === 'active' ? 'Running' : 'Paused'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {stage.description}
                  </p>
                  <div className="mt-1.5 font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {stage.processedCount} items processed · Last run {stage.lastRunAt}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {stage.enabled && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateStage(stage.id, {
                        status: stage.status === 'active' ? 'paused' : 'active',
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                  >
                    {stage.status === 'active' ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    {stage.status === 'active' ? 'Pause' : 'Resume'}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() =>
                    onUpdateStage(stage.id, {
                      enabled: !stage.enabled,
                      status: !stage.enabled ? 'active' : 'disabled',
                    })
                  }
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                    stage.enabled
                      ? 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      : 'border-blue-600 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40'
                  }`}
                >
                  <Power className="h-3.5 w-3.5" />
                  {stage.enabled ? 'Disable' : 'Enable'}
                </button>
              </div>
            </div>

            {idx < stages.length - 1 && (
              <div className="flex justify-center py-0.5 text-slate-300 dark:text-slate-700" aria-hidden="true">
                <ArrowDown className="h-4 w-4" />
              </div>
            )}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
};
