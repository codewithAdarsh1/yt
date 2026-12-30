import React from 'react';
import { Cloud, CloudOff, Moon, Sun, Upload } from 'lucide-react';
import { BrandingSettings, DownloadPreference, WatermarkSettings } from '../types';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { ImageWithFallback } from '../components/ImageWithFallback';

interface SettingsViewProps {
  branding: BrandingSettings;
  darkMode: boolean;
  isOnline: boolean;
  cloudUserEmail: string | null;
  cloudSyncing: boolean;
  onToggleDarkMode: () => void;
  onChangeBranding: (next: BrandingSettings) => void;
  onSignInCloud: () => void;
  onSignOutCloud: () => void;
  onSyncNow: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  branding,
  darkMode,
  isOnline,
  cloudUserEmail,
  cloudSyncing,
  onToggleDarkMode,
  onChangeBranding,
  onSignInCloud,
  onSignOutCloud,
  onSyncNow,
}) => {
  const wm = branding.watermark;
  const updateWm = (patch: Partial<WatermarkSettings>) => {
    onChangeBranding({ ...branding, watermark: { ...wm, ...patch } });
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateWm({ imageDataUrl: reader.result, enabled: true });
      }
    };
    reader.readAsDataURL(file);
  };

  const posClass =
    wm.position === 'top-left'
      ? 'top-3 left-3'
      : wm.position === 'top-right'
        ? 'top-3 right-3'
        : wm.position === 'bottom-left'
          ? 'bottom-3 left-3'
          : wm.position === 'center'
            ? 'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2'
            : 'bottom-3 right-3';

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Branding &amp; Studio Settings
        </h1>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
          Customize transparent video watermarks, 4K download defaults, theme, cloud synchronization, and mobile app install.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Watermark Studio */}
        <section className="xl:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Custom Branding &amp; Transparent Watermark
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
            <div className="md:col-span-7 space-y-4">
              <label className="block">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Workspace Brand Name</span>
                <input
                  type="text"
                  value={branding.brandName}
                  onChange={(e) => onChangeBranding({ ...branding, brandName: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Watermark Text / Handle</span>
                <input
                  type="text"
                  value={wm.text}
                  onChange={(e) => updateWm({ text: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </label>

              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                  <Upload className="h-3.5 w-3.5" />
                  Upload Transparent PNG Logo
                  <input type="file" accept="image/png,image/svg+xml,image/webp" onChange={handleLogoUpload} className="hidden" />
                </label>
                {wm.imageDataUrl && (
                  <button
                    type="button"
                    onClick={() => updateWm({ imageDataUrl: null })}
                    className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                  >
                    Remove logo
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Opacity ({Math.round(wm.opacity * 100)}%)
                  </span>
                  <input
                    type="range"
                    min={0.15}
                    max={1}
                    step={0.05}
                    value={wm.opacity}
                    onChange={(e) => updateWm({ opacity: Number(e.target.value) })}
                    className="mt-2 w-full accent-blue-600"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Scale ({wm.scale.toFixed(1)}×)
                  </span>
                  <input
                    type="range"
                    min={0.6}
                    max={1.6}
                    step={0.1}
                    value={wm.scale}
                    onChange={(e) => updateWm({ scale: Number(e.target.value) })}
                    className="mt-2 w-full accent-blue-600"
                  />
                </label>
              </div>

              <label className="block">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Position</span>
                <select
                  value={wm.position}
                  onChange={(e) => updateWm({ position: e.target.value as WatermarkSettings['position'] })}
                  className="mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="bottom-right">Bottom Right</option>
                  <option value="bottom-left">Bottom Left</option>
                  <option value="top-right">Top Right</option>
                  <option value="top-left">Top Left</option>
                  <option value="center">Center</option>
                </select>
              </label>
            </div>

            <div className="md:col-span-5 flex flex-col items-center">
              <div className="relative aspect-[9/16] w-full max-w-[190px] overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-900">
                <ImageWithFallback
                  src="/src/assets/images/reel_coffee_craft_1798606538426.jpg"
                  alt="Live watermark preview frame"
                />
                {wm.enabled && (
                  <div
                    className={`absolute ${posClass} pointer-events-none select-none`}
                    style={{ opacity: wm.opacity, transform: `scale(${wm.scale})` }}
                  >
                    {wm.imageDataUrl ? (
                      <img src={wm.imageDataUrl} alt="Brand watermark" className="max-h-9 max-w-[96px] object-contain" />
                    ) : (
                      <span className="font-display text-xs font-semibold text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                        {wm.text || branding.brandName}
                      </span>
                    )}
                  </div>
                )}
              </div>
              <label className="mt-3 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={wm.enabled}
                  onChange={(e) => updateWm({ enabled: e.target.checked })}
                  className="rounded border-slate-300 text-blue-600"
                />
                Watermark enabled by default
              </label>
            </div>
          </div>
        </section>

        {/* System Controls */}
        <div className="space-y-5">
          {/* Cloud Sync */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Cloud Sync &amp; Offline Mode
              </h2>
              {isOnline ? (
                <Cloud className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <CloudOff className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {cloudUserEmail
                ? `Signed in as ${cloudUserEmail}. Settings sync to Firebase Firestore with local offline caching.`
                : 'Sign in with Google to synchronize preferences, schedules, and workspace state across devices.'}
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              {cloudUserEmail ? (
                <>
                  <button
                    type="button"
                    disabled={cloudSyncing}
                    onClick={onSyncNow}
                    className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
                  >
                    {cloudSyncing ? 'Syncing...' : 'Sync Now'}
                  </button>
                  <button
                    type="button"
                    onClick={onSignOutCloud}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Sign Out
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={onSignInCloud}
                  className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
                >
                  Connect Cloud Sync (Google)
                </button>
              )}
            </div>
          </section>

          {/* Appearance & 4K Default */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Appearance &amp; Downloads
            </h2>

            <button
              type="button"
              onClick={onToggleDarkMode}
              className="flex w-full items-center justify-between rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <span>Theme Mode</span>
              <span className="inline-flex items-center gap-1.5">
                {darkMode ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
                {darkMode ? 'Dark' : 'Light'}
              </span>
            </button>

            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Default Video Download Quality</span>
              <select
                value={branding.defaultDownloadQuality}
                onChange={(e) =>
                  onChangeBranding({
                    ...branding,
                    defaultDownloadQuality: e.target.value as DownloadPreference,
                  })
                }
                className="mt-1.5 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="2160p">Always try 4K Ultra HD (2160p)</option>
                <option value="1440p">2K QHD (1440p)</option>
                <option value="1080p">Full HD (1080p)</option>
              </select>
            </label>

            <label className="flex items-center justify-between gap-3 pt-1 cursor-pointer">
              <span className="text-xs text-slate-700 dark:text-slate-300">
                TikTok app audit completed (enable public direct post)
              </span>
              <input
                type="checkbox"
                checked={branding.tiktokAudited}
                onChange={(e) => onChangeBranding({ ...branding, tiktokAudited: e.target.checked })}
                className="rounded border-slate-300 text-blue-600"
              />
            </label>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="mb-2 text-xs font-medium text-slate-600 dark:text-slate-400">
                Web &amp; Mobile App
              </div>
              <PWAInstallButton />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
