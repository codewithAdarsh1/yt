import { useCallback, useEffect, useState } from 'react';
import {
  MessageSquare,
  Search,
  Send,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { ExtractedPin } from './utils/pinterestParser';
import { AIProviderChoice, AIProviderStatus, QueueItem } from './types/studio';
import { DiscoverDownloadView } from './views/DiscoverDownloadView';
import { MetadataStudioView } from './views/MetadataStudioView';
import { AiChatView, ChatMessage } from './views/AiChatView';
import { SocialHubView } from './views/SocialHubView';

type TabId = 'find' | 'studio' | 'chat' | 'publish';

const STORAGE_KEY = 'syncflow_shop_v4';

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed[key] !== undefined ? parsed[key] : fallback;
  } catch {
    return fallback;
  }
}

export interface AutoSeoDraft {
  title: string;
  description: string;
  tags: string;
  category: string;
}

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: typeof Search }> = [
  { id: 'find', label: 'Discover', icon: Search },
  { id: 'studio', label: 'Studio', icon: SlidersHorizontal },
  { id: 'chat', label: 'AI Chat', icon: MessageSquare },
  { id: 'publish', label: 'Publish', icon: Send },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('find');
  const [aiProvider, setAiProvider] = useState<AIProviderChoice>(() => readStorage('aiProvider', 'auto'));
  const [aiStatus, setAiStatus] = useState<AIProviderStatus | null>(null);
  const [providerConfigured, setProviderConfigured] = useState<boolean>(true);
  const [history, setHistory] = useState<ExtractedPin[]>(() => readStorage('history', []));
  const [currentPin, setCurrentPin] = useState<ExtractedPin | null>(() => {
    const saved = readStorage<ExtractedPin[]>('history', []);
    return saved[0] ?? null;
  });
  const [seoDraft, setSeoDraft] = useState<AutoSeoDraft>(() =>
    readStorage('seoDraft', { title: '', description: '', tags: '', category: 'Entertainment' }),
  );
  const [queue, setQueue] = useState<QueueItem[]>(() => readStorage('queue', []));
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(() =>
    readStorage('chatMessages', []),
  );
  const [toast, setToast] = useState<{
    title: string;
    message: string;
  } | null>(null);

  const notify = useCallback(
    (title: string, message: string, _severity?: 'info' | 'success' | 'warning' | 'error') => {
      setToast({ title, message });
    },
    [],
  );

  const refreshServerStatuses = useCallback(() => {
    fetch('/api/ai/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setAiStatus(data);
      })
      .catch(() => undefined);

    fetch('/api/pinterest/provider-status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && typeof data.configured === 'boolean') {
          setProviderConfigured(data.configured);
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    refreshServerStatuses();
  }, [refreshServerStatuses]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3800);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          aiProvider,
          history: history.slice(0, 20),
          seoDraft,
          queue: queue.slice(0, 100),
          chatMessages: chatMessages.slice(-40),
        }),
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [aiProvider, history, seoDraft, queue, chatMessages]);

  const handlePinExtracted = (pin: ExtractedPin) => {
    setCurrentPin(pin);
    setHistory((prev) => {
      const deduped = prev.filter((item) => item.sourceUrl !== pin.sourceUrl || item.title !== pin.title);
      return [pin, ...deduped].slice(0, 20);
    });
  };

  const handleAddQueueItems = (items: QueueItem[]) => {
    if (items.length === 0) return;
    setQueue((prev) => [...items, ...prev].slice(0, 100));
    notify(
      items.length === 1 ? 'Added to Publish queue' : `Added ${items.length} videos to queue`,
      'Open Publish whenever you are ready to schedule or export.',
    );
  };

  return (
    <div className="min-h-screen bg-[#f2f4f5] text-black flex">
      {/* Persistent 64px Left Icon Sidebar Rail (Shop Style) */}
      <aside
        aria-label="Sidebar navigation"
        className="hidden md:flex fixed inset-y-0 left-0 z-30 w-16 flex-col items-center justify-between bg-white py-5"
      >
        <div className="flex flex-col items-center gap-6">
          <button
            type="button"
            onClick={() => setActiveTab('find')}
            aria-label="SyncFlow Home"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[18px] font-semibold tracking-[-0.06em] text-black cursor-pointer"
          >
            S<span className="text-[#5433eb]">.</span>
          </button>

          <nav aria-label="Primary navigation" className="flex flex-col items-center gap-2">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  aria-label={item.label}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setActiveTab(item.id)}
                  className={`relative flex h-12 w-12 items-center justify-center rounded-[20px] transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#f2f4f5] text-black'
                      : 'text-[#787574] hover:bg-[#f2f4f5]/60 hover:text-black'
                  }`}
                >
                  <Icon className="h-5 w-5" strokeWidth={active ? 2 : 1.75} />
                  {item.id === 'publish' && queue.length > 0 && (
                    <span className="absolute top-2.5 right-2.5 h-2 w-2 rounded-full bg-[#5433eb]" />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <button
          type="button"
          onClick={() => setActiveTab('publish')}
          aria-label="Open connections and status"
          title="Connections & Status"
          className="flex h-8 w-8 items-center justify-center rounded-full border border-[#ebebeb] bg-[#f2f4f5] text-[11px] font-medium text-black cursor-pointer"
        >
          SF
        </button>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 md:pl-16 min-w-0 flex flex-col">
        {/* Compact Mobile Top Brand Bar */}
        <header className="md:hidden sticky top-0 z-20 flex h-14 items-center justify-between bg-white/95 backdrop-blur px-5 border-b border-[#ebebeb]">
          <button
            type="button"
            onClick={() => setActiveTab('find')}
            className="text-[18px] font-semibold tracking-[-0.05em] text-black cursor-pointer"
          >
            syncflow<span className="text-[#5433eb]">.</span>
          </button>
          <span className="text-[12px] text-[#787574]">
            {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
          </span>
        </header>

        <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 sm:px-8 pt-6 sm:pt-10 pb-28 md:pb-16">
          {activeTab === 'find' && (
            <DiscoverDownloadView
              currentPin={currentPin}
              history={history}
              aiStatus={aiStatus}
              aiProvider={aiProvider}
              providerConfigured={providerConfigured}
              seoDraft={seoDraft}
              onUpdateSeoDraft={setSeoDraft}
              onPinExtracted={handlePinExtracted}
              onRemoveHistoryPin={(id) => {
                setHistory((prev) => prev.filter((p) => p.id !== id));
                if (currentPin?.id === id) setCurrentPin(null);
              }}
              onOpenStudio={(pin, draft) => {
                if (pin) setCurrentPin(pin);
                if (draft) setSeoDraft(draft);
                setActiveTab('studio');
              }}
              onSendToChat={(pin) => {
                setCurrentPin(pin);
                setActiveTab('chat');
              }}
              onAddQueueItems={handleAddQueueItems}
              onOpenPublish={() => setActiveTab('publish')}
              onNotify={notify}
            />
          )}

          {activeTab === 'studio' && (
            <MetadataStudioView
              activePin={currentPin}
              seoDraft={seoDraft}
              onUpdateSeoDraft={setSeoDraft}
              history={history}
              aiProvider={aiProvider}
              onSelectPin={setCurrentPin}
              onAddToQueue={(item) => handleAddQueueItems([item])}
              onNotify={notify}
            />
          )}

          {activeTab === 'chat' && (
            <AiChatView
              messages={chatMessages}
              activePin={currentPin}
              aiStatus={aiStatus}
              aiProvider={aiProvider}
              onChangeProvider={setAiProvider}
              onChangeMessages={setChatMessages}
              onDetachPin={() => setCurrentPin(null)}
              onNotify={notify}
            />
          )}

          {activeTab === 'publish' && (
            <SocialHubView
              queue={queue}
              aiStatus={aiStatus}
              providerConfigured={providerConfigured}
              onRefreshStatuses={refreshServerStatuses}
              onUpdateQueueItem={(id, patch) =>
                setQueue((prev) => prev.map((q) => (q.id === id ? { ...q, ...patch } : q)))
              }
              onRemoveQueueItem={(id) => setQueue((prev) => prev.filter((q) => q.id !== id))}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 grid grid-cols-4 bg-white/95 backdrop-blur border-t border-[#ebebeb] px-2 py-1.5"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center gap-0.5 rounded-[16px] py-2 text-[11px] font-medium cursor-pointer ${
                active ? 'text-[#5433eb]' : 'text-[#787574]'
              }`}
            >
              <Icon className="h-4 w-4" strokeWidth={active ? 2 : 1.75} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Soft Floating Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-6 right-5 z-50 max-w-xs rounded-[20px] bg-white px-5 py-3.5"
          style={{ boxShadow: 'rgba(0, 0, 0, 0.12) 0px 4px 24px 0px' }}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[13px] font-medium text-black">{toast.title}</div>
              <div className="mt-0.5 text-[12px] text-[#787574] leading-snug">{toast.message}</div>
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setToast(null)}
              className="text-[#787574] hover:text-black cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
