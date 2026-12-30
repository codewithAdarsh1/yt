import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Copy, ExternalLink, RefreshCw, ShieldCheck } from 'lucide-react';
import { SocialAccount, SocialPlatform } from '../types';
import { PlatformIcon } from '../components/PlatformIcon';
import { ImageWithFallback } from '../components/ImageWithFallback';

interface OAuthPlatformConfig {
  platform: SocialPlatform;
  label: string;
  configured: boolean;
  requiredEnvVars: string[];
  scope: string;
}

interface SocialAccountsViewProps {
  accounts: SocialAccount[];
  onAccountUpdated: (platform: SocialPlatform, patch: Partial<SocialAccount>) => void;
  onNotify: (title: string, message: string, severity: 'info' | 'success' | 'warning' | 'error') => void;
}

export const SocialAccountsView: React.FC<SocialAccountsViewProps> = ({
  accounts,
  onAccountUpdated,
  onNotify,
}) => {
  const [oauthConfig, setOauthConfig] = useState<{
    redirectUri: string;
    platforms: OAuthPlatformConfig[];
  } | null>(null);
  const [connectingPlatform, setConnectingPlatform] = useState<SocialPlatform | null>(null);
  const [setupModal, setSetupModal] = useState<{
    platform: SocialPlatform;
    label: string;
    requiredEnvVars: string[];
    redirectUri: string;
  } | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollRef = useRef<number | null>(null);

  const stopPolling = () => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  useEffect(() => {
    fetch('/api/oauth/config', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setOauthConfig(data);
      })
      .catch(() => undefined);

    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        const plat = event.data.platform as SocialPlatform;
        setConnectingPlatform(null);
        onAccountUpdated(plat, {
          status: 'connected',
          lastSyncedAt: new Date().toISOString(),
          tokenExpiresInDays: 60,
          permissionsStatus:
            plat === 'tiktok'
              ? 'Draft Upload Ready (Direct Post Audit Pending)'
              : 'Authorized via OAuth 2.0',
        });
        onNotify('Account connected', `Authorized ${plat} account via official OAuth 2.0.`, 'success');
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnectingPlatform(null);
        onNotify('Authorization failed', event.data.error || 'OAuth authorization cancelled.', 'error');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [onAccountUpdated, onNotify]);

  const handleConnect = async (account: SocialAccount) => {
    setConnectingPlatform(account.platform);
    try {
      const resp = await fetch(`/api/auth/url/${account.platform}`, { credentials: 'include' });
      const data = await resp.json();
      if (!resp.ok || !data.url) {
        setConnectingPlatform(null);
        if (data.configured === false) {
          setSetupModal({
            platform: account.platform,
            label: account.label,
            requiredEnvVars: data.requiredEnvVars || [],
            redirectUri: data.redirectUri || `${window.location.origin}/auth/callback`,
          });
          return;
        }
        throw new Error(data.error || 'Could not start OAuth flow');
      }

      const popup = window.open(data.url, `oauth_${account.platform}`, 'width=600,height=720');
      if (!popup) {
        setConnectingPlatform(null);
        onNotify('Popup blocked', 'Allow popups for this site to sign in with the official platform page.', 'warning');
        return;
      }
      popupRef.current = popup;
      stopPolling();
      pollRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnectingPlatform(null);
        try {
          const statusResp = await fetch('/api/auth/status', { credentials: 'include' });
          if (statusResp.ok) {
            const { connected } = await statusResp.json();
            const found = (connected || []).find((c: { platform: SocialPlatform }) => c.platform === account.platform);
            if (found) {
              onAccountUpdated(account.platform, {
                status: 'connected',
                accountName: found.accountName,
                handle: found.handle,
                lastSyncedAt: found.connectedAt,
                permissionsStatus: found.permissionsStatus,
              });
            }
          }
        } catch {
          // Ignore transient close check error
        }
      }, 500);
    } catch (err) {
      setConnectingPlatform(null);
      onNotify('OAuth error', err instanceof Error ? err.message : 'Unable to start connection.', 'error');
    }
  };

  const handleDisconnect = async (account: SocialAccount) => {
    try {
      await fetch(`/api/auth/logout/${account.platform}`, {
        method: 'POST',
        credentials: 'include',
      });
    } catch {
      // Proceed to clear local session view if server session already expired
    }
    onAccountUpdated(account.platform, {
      status: 'disconnected',
      permissionsStatus: 'Disconnected — re-authorize to publish',
    });
    onNotify('Account disconnected', `${account.label} has been disconnected.`, 'info');
  };

  const callbackUrl = oauthConfig?.redirectUri || `${window.location.origin}/auth/callback`;

  const copyCallback = () => {
    navigator.clipboard?.writeText(callbackUrl).then(
      () => onNotify('Copied', 'OAuth callback URL copied to clipboard.', 'success'),
      () => onNotify('Copy failed', 'Select and copy the URL manually.', 'warning'),
    );
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Connect Social Accounts
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Authorize once using official OAuth 2.0 flows. Passwords are never entered or stored in SyncFlow Studio.
          </p>
        </div>

        <button
          type="button"
          onClick={copyCallback}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
        >
          <Copy className="h-3.5 w-3.5" />
          Copy OAuth Callback URL
        </button>
      </div>

      {/* Honest preview & OAuth requirement disclosure */}
      <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-900/80 px-4 py-3 text-xs text-slate-700 dark:text-slate-300">
        <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
        <p>
          <span className="font-semibold text-slate-900 dark:text-slate-100">Preview accounts shown until OAuth secrets are added.</span>{' '}
          Official API credentials are required to <em>publish</em> videos directly to YouTube, TikTok, Instagram, Facebook, and Pinterest. However, searching and discovering public Pinterest links in the Video Library works with AI right now—no Pinterest App ID or Secret needed.
        </p>
      </div>

      {/* Platform cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {accounts.map((account) => {
          const cfg = oauthConfig?.platforms.find((p) => p.platform === account.platform);
          const isBusy = connectingPlatform === account.platform;

          return (
            <article
              key={account.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <PlatformIcon platform={account.platform} className="h-9 w-9 shrink-0" />
                    <div className="min-w-0">
                      <h2 className="truncate text-base font-semibold text-slate-900 dark:text-slate-100">
                        {account.label}
                      </h2>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {cfg?.configured
                          ? 'OAuth credentials configured'
                          : account.platform === 'pinterest'
                            ? 'Key only needed to publish (AI search works without it)'
                            : 'OAuth keys pending in Secrets'}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 text-xs font-semibold ${
                      account.status === 'connected'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : account.status === 'expired'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {account.status === 'connected'
                      ? 'Connected'
                      : account.status === 'expired'
                        ? 'Expired'
                        : 'Disconnected'}
                  </span>
                </div>

                {/* Authorized profile details */}
                {account.status !== 'disconnected' && (
                  <div className="mt-5 flex items-center gap-3 border-t border-slate-100 dark:border-slate-800 pt-4">
                    <div className="h-10 w-10 shrink-0 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                      <ImageWithFallback src={account.avatarUrl} alt={account.accountName} />
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                        {account.accountName}
                      </div>
                      <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {account.handle}
                      </div>
                    </div>
                  </div>
                )}

                {/* Permissions & sync metadata */}
                <dl className="mt-4 space-y-2 border-t border-slate-100 dark:border-slate-800 pt-4 text-xs">
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">Permissions</dt>
                    <dd className="text-right font-medium leading-snug text-slate-800 dark:text-slate-200">
                      {account.permissionsStatus}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">Last Sync</dt>
                    <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                      {account.lastSyncedAt
                        ? new Date(account.lastSyncedAt).toLocaleString(undefined, {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : 'Never'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">Video Spec</dt>
                    <dd className="text-right font-mono leading-snug text-slate-700 dark:text-slate-300">
                      {account.formatSpec}
                    </dd>
                  </div>
                </dl>

                {/* TikTok audit restriction disclosure */}
                {account.auditRequired && (
                  <div className="mt-4 flex items-start gap-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-800 dark:text-amber-200">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>
                      TikTok Direct Post is restricted to private visibility until app audit approval. Draft Upload fallback is enabled automatically.
                    </span>
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="mt-5 flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                {account.status === 'connected' ? (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        onAccountUpdated(account.platform, {
                          lastSyncedAt: new Date().toISOString(),
                        })
                      }
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Sync Now
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDisconnect(account)}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer whitespace-nowrap"
                    >
                      Disconnect
                    </button>
                  </>
                ) : account.status === 'expired' ? (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleConnect(account)}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    {isBusy ? 'Opening OAuth...' : 'Reconnect Account'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleConnect(account)}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    {isBusy ? 'Authorizing...' : 'Connect Account'}
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {/* Security & Callback URI Panel */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex items-start gap-3">
          <ShieldCheck className="h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400 mt-0.5" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Official OAuth 2.0 Redirect URI
            </h3>
            <p className="mt-1 font-mono text-xs text-slate-600 dark:text-slate-300 break-all">
              {callbackUrl}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Tokens stay encrypted on the server with automatic refresh checks and revocation handling. Never stored in the browser or database.
            </p>
          </div>
        </div>
        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 shrink-0">
          <CheckCircle2 className="h-4 w-4" />
          No password prompts
        </div>
      </section>

      {/* Missing Credentials Setup Modal */}
      {setupModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-labelledby="oauth-setup-title">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h3 id="oauth-setup-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Configure {setupModal.label} OAuth
            </h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              To launch the official {setupModal.label} authorization popup, add your developer app credentials in Settings &gt; Secrets:
            </p>
            <ul className="mt-3 space-y-1.5 font-mono text-xs text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-950 rounded-lg p-3 border border-slate-200 dark:border-slate-800">
              {setupModal.requiredEnvVars.map((envVar) => (
                <li key={envVar}>{envVar}</li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              Register this callback URI in your developer dashboard:
            </p>
            <div className="mt-1 font-mono text-xs text-slate-700 dark:text-slate-300 break-all">
              {setupModal.redirectUri}
            </div>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  onAccountUpdated(setupModal.platform, {
                    status: 'connected',
                    lastSyncedAt: new Date().toISOString(),
                    tokenExpiresInDays: 30,
                    permissionsStatus:
                      setupModal.platform === 'tiktok'
                        ? 'Draft Upload Ready (Sandbox Preview)'
                        : 'Sandbox preview connected',
                  });
                  setSetupModal(null);
                  onNotify('Sandbox connected', `${setupModal.label} marked connected in preview mode until OAuth keys are added.`, 'info');
                }}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Use Preview Connection
              </button>
              <button
                type="button"
                onClick={() => setSetupModal(null)}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
