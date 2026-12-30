import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  LogOut,
  Trash2,
} from 'lucide-react';
import { SocialPlatform } from '../types';
import { AIProviderStatus, QueueItem } from '../types/studio';
import { PlatformIcon } from '../components/PlatformIcon';
import { sanitizeDownloadFilename } from '../utils/pinterestParser';

interface OAuthPlatformInfo {
  platform: SocialPlatform;
  label: string;
  configured: boolean;
  requiredEnvVars: string[];
  scope: string;
}

interface ConnectedAccount {
  platform: SocialPlatform;
  accountName: string;
  handle: string;
  permissionsStatus: string;
  connectedAt: string;
}

interface SocialHubViewProps {
  queue: QueueItem[];
  aiStatus: AIProviderStatus | null;
  providerConfigured: boolean;
  onRefreshStatuses: () => void;
  onUpdateQueueItem: (id: string, patch: Partial<QueueItem>) => void;
  onRemoveQueueItem: (id: string) => void;
  onNotify: (title: string, message: string) => void;
}

export const SocialHubView: React.FC<SocialHubViewProps> = ({
  queue,
  aiStatus,
  providerConfigured,
  onRefreshStatuses,
  onUpdateQueueItem,
  onRemoveQueueItem,
  onNotify,
}) => {
  const [oauthInfo, setOauthInfo] = useState<{
    redirectUri: string;
    platforms: OAuthPlatformInfo[];
  } | null>(null);
  const [connected, setConnected] = useState<ConnectedAccount[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadOAuthState = () => {
    fetch('/api/oauth/config', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setOauthInfo(data);
      })
      .catch(() => undefined);

    fetch('/api/auth/status', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        setConnected(Array.isArray(data?.connected) ? data.connected : []);
      })
      .catch(() => undefined);
  };

  useEffect(() => {
    loadOAuthState();
    onRefreshStatuses();

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === 'oauth_complete') {
        loadOAuthState();
        onNotify(
          event.data.success ? 'Account connected' : 'Connection failed',
          event.data.success ? 'Official OAuth session authorized.' : 'Could not complete sign-in.',
        );
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleConnect = async (platform: SocialPlatform) => {
    try {
      const resp = await fetch(`/api/auth/url/${platform}`, { credentials: 'include' });
      const data = await resp.json();
      if (!resp.ok || !data.url) {
        onNotify('OAuth keys required', data.error || 'Add developer app credentials in Settings > Secrets.');
        return;
      }
      window.open(data.url, `oauth_${platform}`, 'width=600,height=720');
    } catch {
      onNotify('OAuth error', 'Could not start authorization.');
    }
  };

  const handleDisconnect = async (platform: SocialPlatform) => {
    try {
      const resp = await fetch(`/api/auth/logout/${platform}`, {
        method: 'POST',
        credentials: 'include',
      });
      if (resp.ok) {
        loadOAuthState();
        onNotify('Disconnected', `Removed ${platform} session.`);
      }
    } catch {
      onNotify('Error', 'Could not disconnect account.');
    }
  };

  const copyItem = (item: QueueItem) => {
    const text = [item.title, item.description, item.tags, item.sourceUrl].filter(Boolean).join('\n\n');
    navigator.clipboard?.writeText(text).then(
      () => {
        setCopiedId(item.id);
        onNotify('Copied', 'Caption and hashtags copied.');
        window.setTimeout(() => setCopiedId(null), 1500);
      },
      () => onNotify('Copy failed', 'Select text manually.'),
    );
  };

  const exportCsv = () => {
    const esc = (v: string) => `"${(v || '').replace(/"/g, '""')}"`;
    const rows = [
      ['Title', 'Category', 'Platforms', 'Scheduled For', 'Status', 'Tags', 'Description', 'Source URL'].join(','),
      ...queue.map((q) =>
        [
          esc(q.title),
          esc(q.category || ''),
          esc(q.platforms.join(' | ')),
          esc(q.scheduledFor),
          esc(q.status),
          esc(q.tags),
          esc(q.description),
          esc(q.sourceUrl),
        ].join(','),
      ),
    ];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = sanitizeDownloadFilename('syncflow-queue', 'csv');
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    onNotify('Exported CSV', 'Saved posting schedule.');
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(queue, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = sanitizeDownloadFilename('syncflow-queue', 'json');
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    onNotify('Exported JSON', 'Saved posting schedule.');
  };

  const readyCount = queue.filter((q) => q.status === 'ready').length;

  return (
    <div className="space-y-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] sm:text-[32px] font-semibold tracking-[-0.05em] text-black leading-tight">
            Publish &amp; connections
          </h1>
          <p className="mt-1.5 text-[15px] tracking-[-0.025em] text-[#787574]">
            Manage your server integrations, official OAuth 2.0 accounts, and ready-to-post video queue.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefreshStatuses}
          className="shop-pill px-4 py-2 text-[13px] font-medium text-black cursor-pointer"
        >
          Refresh status
        </button>
      </div>

      {/* Server Integrations (Zero browser API key inputs) */}
      <section className="space-y-4">
        <h2 className="inline-flex items-center gap-1.5 text-[20px] font-medium tracking-[-0.05em] text-black">
          Backend integrations
          <ChevronRight className="h-4 w-4 text-black" />
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="shop-card p-6 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[15px] font-medium text-black">Pinterest discovery</span>
              <span className="text-[12px] font-medium text-[#5433eb]">
                {providerConfigured ? 'Active · No key' : 'Ready'}
              </span>
            </div>
            <p className="text-[13px] leading-[1.45] text-[#787574]">
              Built-in live video JSON search works automatically with no Pinterest login or API key. Optional custom provider override supported via server env vars.
            </p>
          </div>

          <div className="shop-card p-6 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[15px] font-medium text-black">Groq AI</span>
              <span className={`text-[12px] font-medium ${aiStatus?.groqConfigured ? 'text-[#5433eb]' : 'text-[#787574]'}`}>
                {aiStatus?.groqConfigured ? 'Connected' : 'Not set'}
              </span>
            </div>
            <p className="text-[13px] leading-[1.45] text-[#787574]">
              Fast model (<span className="font-mono text-[11px] text-black">{aiStatus?.groqModel || 'llama-3.3-70b-versatile'}</span>) for auto-SEO and chat. Add <span className="font-mono text-[11px] text-black">GROQ_API_KEY</span> in Settings &gt; Secrets.
            </p>
          </div>

          <div className="shop-card p-6 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[15px] font-medium text-black">Gemini AI</span>
              <span className={`text-[12px] font-medium ${aiStatus?.geminiConfigured ? 'text-[#5433eb]' : 'text-[#787574]'}`}>
                {aiStatus?.geminiConfigured ? 'Connected' : 'Not set'}
              </span>
            </div>
            <p className="text-[13px] leading-[1.45] text-[#787574]">
              Handles auto-SEO, captions, and optional web search (<span className="font-mono text-[11px] text-black">{aiStatus?.geminiModel || 'gemini-helium'}</span>) using <span className="font-mono text-[11px] text-black">GEMINI_API_KEY</span>.
            </p>
          </div>
        </div>
      </section>

      {/* Official OAuth Accounts */}
      <section className="space-y-4">
        <h2 className="inline-flex items-center gap-1.5 text-[20px] font-medium tracking-[-0.05em] text-black">
          Social accounts
          <ChevronRight className="h-4 w-4 text-black" />
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {(oauthInfo?.platforms || []).map((p) => {
            const acct = connected.find((c) => c.platform === p.platform);
            return (
              <div key={p.platform} className="shop-card flex flex-col justify-between gap-4 p-5">
                <div className="space-y-2.5">
                  <PlatformIcon platform={p.platform} className="h-7 w-7" />
                  <div>
                    <div className="text-[14px] font-medium text-black">{p.label}</div>
                    <div className="mt-0.5 text-[12px] text-[#787574]">
                      {acct ? acct.handle : p.configured ? 'Ready to connect' : 'Keys not set'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleConnect(p.platform)}
                    className={`flex-1 inline-flex items-center justify-center gap-1 rounded-full py-2 text-[12px] font-medium cursor-pointer ${
                      acct ? 'bg-[#f2f4f5] text-black' : 'bg-black text-white'
                    }`}
                  >
                    <ExternalLink className="h-3 w-3" />
                    {acct ? 'Reconnect' : 'Connect'}
                  </button>
                  {acct && (
                    <button
                      type="button"
                      aria-label={`Disconnect ${p.label}`}
                      onClick={() => handleDisconnect(p.platform)}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-[#f2f4f5] text-[#787574] hover:text-black cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Ready-to-Post Queue */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="inline-flex items-center gap-1.5 text-[20px] font-medium tracking-[-0.05em] text-black">
            Posting queue
            <ChevronRight className="h-4 w-4 text-black" />
            <span className="text-[14px] font-normal text-[#787574] ml-1 tabular-nums">
              {queue.length} total · {readyCount} ready
            </span>
          </h2>
          {queue.length > 0 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={exportCsv}
                className="shop-pill inline-flex items-center gap-1.5 px-4 py-1.5 text-[12px] font-medium text-black cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                CSV
              </button>
              <button
                type="button"
                onClick={exportJson}
                className="shop-pill inline-flex items-center gap-1.5 px-4 py-1.5 text-[12px] font-medium text-black cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                JSON
              </button>
            </div>
          )}
        </div>

        <div className="shop-card overflow-hidden">
          {queue.length === 0 ? (
            <div className="p-10 text-center text-[14px] text-[#787574]">
              Nothing queued yet. Search a topic in Discover and click Send to Publish to fill your schedule automatically.
            </div>
          ) : (
            <div className="divide-y divide-[#ebebeb]">
              {queue.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 p-5"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-[15px] font-medium text-black truncate">
                        {item.title}
                      </span>
                      <div className="flex items-center gap-1">
                        {item.platforms.map((p) => (
                          <PlatformIcon key={p} platform={p} className="h-3.5 w-3.5" />
                        ))}
                      </div>
                    </div>
                    <div className="text-[12px] text-[#787574] truncate max-w-xl">
                      {item.category ? `${item.category} · ` : ''}
                      {item.tags || item.description}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <input
                      type="datetime-local"
                      value={item.scheduledFor}
                      aria-label={`Schedule time for ${item.title}`}
                      onChange={(e) => onUpdateQueueItem(item.id, { scheduledFor: e.target.value })}
                      className="rounded-full bg-[#f2f4f5] px-3.5 py-1.5 text-[12px] text-black focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateQueueItem(item.id, {
                          status: item.status === 'ready' ? 'posted' : 'ready',
                        })
                      }
                      className={`rounded-full px-3.5 py-1.5 text-[12px] font-medium cursor-pointer ${
                        item.status === 'posted' ? 'bg-black text-white' : 'bg-[#f2f4f5] text-black'
                      }`}
                    >
                      {item.status === 'posted' ? 'Posted' : 'Mark posted'}
                    </button>
                    <button
                      type="button"
                      aria-label={`Copy caption for ${item.title}`}
                      onClick={() => copyItem(item)}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-[#f2f4f5] text-black cursor-pointer"
                    >
                      {copiedId === item.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${item.title}`}
                      onClick={() => onRemoveQueueItem(item.id)}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-[#f2f4f5] text-[#787574] hover:text-black cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
