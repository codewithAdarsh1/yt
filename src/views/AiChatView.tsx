import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  Trash2,
  X,
} from 'lucide-react';
import { ExtractedPin } from '../utils/pinterestParser';
import { AIProviderChoice, AIProviderStatus } from '../types/studio';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: Array<{ url: string; title: string }>;
  provider?: 'groq' | 'gemini';
  model?: string;
  isError?: boolean;
  createdAt: string;
}

interface AiChatViewProps {
  messages: ChatMessage[];
  activePin: ExtractedPin | null;
  aiStatus: AIProviderStatus | null;
  aiProvider: AIProviderChoice;
  onChangeProvider: (provider: AIProviderChoice) => void;
  onChangeMessages: (next: ChatMessage[]) => void;
  onDetachPin: () => void;
  onNotify: (title: string, message: string) => void;
}

const STARTER_PROMPTS = [
  'Give me 5 viral Roblox funny video concepts',
  'Write high-reach captions for Shorts, TikTok, and Reels',
  'Give me an ffmpeg command that strips old metadata',
  'Plan a 7-day posting schedule across 5 platforms',
];

function renderSafeContent(text: string, onCopy: (code: string) => void) {
  const parts = text.split(/(```[\s\S]*?```)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('```') && part.endsWith('```')) {
      const inner = part.slice(3, -3).replace(/^[a-zA-Z0-9_-]*\n/, '').trim();
      return (
        <div key={idx} className="my-2.5 overflow-hidden rounded-[16px] bg-black text-white">
          <div className="flex items-center justify-end border-b border-white/10 px-3.5 py-1.5">
            <button
              type="button"
              onClick={() => onCopy(inner)}
              className="inline-flex items-center gap-1 text-[11px] text-white/75 hover:text-white cursor-pointer"
            >
              <Copy className="h-3 w-3" />
              Copy
            </button>
          </div>
          <pre className="overflow-x-auto p-3.5 font-mono text-[12px] whitespace-pre-wrap">{inner}</pre>
        </div>
      );
    }
    return (
      <span key={idx} className="whitespace-pre-wrap leading-relaxed">
        {part}
      </span>
    );
  });
}

export const AiChatView: React.FC<AiChatViewProps> = ({
  messages,
  activePin,
  aiStatus,
  aiProvider,
  onChangeProvider,
  onChangeMessages,
  onDetachPin,
  onNotify,
}) => {
  const [input, setInput] = useState('');
  const [useSearch, setUseSearch] = useState(false);
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  const copyText = (text: string, id?: string) => {
    navigator.clipboard?.writeText(text).then(
      () => {
        if (id) {
          setCopiedId(id);
          window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
        }
        onNotify('Copied', 'Saved to clipboard.');
      },
      () => onNotify('Copy failed', 'Select text to copy manually.'),
    );
  };

  const buildContextString = () => {
    if (!activePin) return '';
    return `Title: ${activePin.title}\nType: ${activePin.mediaType}\nSource: ${activePin.sourceUrl}`;
  };

  const sendMessage = async (textOverride?: string) => {
    const content = (textOverride ?? input).trim();
    if (!content || sending) return;

    const userMsg: ChatMessage = {
      id: `m_${Date.now()}_u`,
      role: 'user',
      content,
      createdAt: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg];
    onChangeMessages(nextHistory);
    setInput('');
    setSending(true);

    try {
      const resp = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextHistory
            .filter((m) => !m.isError)
            .slice(-10)
            .map((m) => ({ role: m.role, content: m.content })),
          context: buildContextString(),
          useSearch,
          provider: aiProvider,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'AI request failed.');

      onChangeMessages([
        ...nextHistory,
        {
          id: `m_${Date.now()}_a`,
          role: 'assistant',
          content: data.reply,
          citations: Array.isArray(data.citations) ? data.citations : [],
          provider: data.provider,
          model: data.model,
          createdAt: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach AI provider.';
      onChangeMessages([
        ...nextHistory,
        {
          id: `m_${Date.now()}_e`,
          role: 'assistant',
          content: msg,
          isError: true,
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-8rem)] min-h-[540px] gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[28px] sm:text-[32px] font-semibold tracking-[-0.05em] text-black leading-tight">
            AI chat
          </h1>
          <p className="text-[14px] text-[#787574]">
            Plan video concepts, hooks, metadata, and schedules with Groq or Gemini.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <select
              value={aiProvider}
              onChange={(e) => onChangeProvider(e.target.value as AIProviderChoice)}
              aria-label="AI Provider"
              className="shop-pill appearance-none pl-4 pr-8 py-2 text-[12px] font-medium text-black focus:outline-none cursor-pointer"
            >
              <option value="auto">
                Auto ({aiStatus?.groqConfigured ? 'Groq first' : aiStatus?.geminiConfigured ? 'Gemini' : 'No key'})
              </option>
              <option value="groq">Groq {aiStatus?.groqConfigured ? '✓' : '(add key)'}</option>
              <option value="gemini">Gemini {aiStatus?.geminiConfigured ? '✓' : '(add key)'}</option>
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#787574]" />
          </div>

          <button
            type="button"
            onClick={() => setUseSearch((s) => !s)}
            aria-pressed={useSearch}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[12px] font-medium cursor-pointer transition-colors ${
              useSearch ? 'bg-black text-white' : 'shop-pill text-black'
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            Web {useSearch ? 'on' : 'off'}
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => onChangeMessages([])}
              className="shop-pill inline-flex items-center gap-1 px-3.5 py-2 text-[12px] text-[#787574] hover:text-black cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="shop-card flex-1 flex flex-col overflow-hidden">
        {activePin && (
          <div className="flex items-center justify-between gap-3 border-b border-[#ebebeb] px-6 py-2.5 text-[12px]">
            <span className="truncate text-[#787574]">
              Context: <span className="font-medium text-black">{activePin.title}</span>
            </span>
            <button
              type="button"
              aria-label="Detach context"
              onClick={onDetachPin}
              className="text-[#787574] hover:text-black cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-4">
          {messages.length === 0 ? (
            <div className="mx-auto flex h-full max-w-xl flex-col items-center justify-center py-6 text-center space-y-6">
              <h2 className="text-[20px] font-medium tracking-[-0.04em] text-black">
                Ask anything about your next video
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => sendMessage(prompt)}
                    className="rounded-[20px] bg-[#f2f4f5] p-4 text-[13px] text-black hover:bg-[#e8ebee] transition-colors cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[82%] rounded-[22px] px-4 py-3 text-[14px] ${
                    msg.role === 'user'
                      ? 'bg-[#5433eb] text-white'
                      : msg.isError
                        ? 'bg-[#f2f4f5] border border-[#ebebeb] text-black'
                        : 'bg-[#f2f4f5] text-black'
                  }`}
                >
                  {renderSafeContent(msg.content, (c) => copyText(c))}

                  {msg.citations && msg.citations.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5 pt-2 border-t border-black/10">
                      {msg.citations.map((c) => (
                        <a
                          key={c.url}
                          href={c.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] text-black hover:underline"
                        >
                          <span className="max-w-[160px] truncate">{c.title}</span>
                          <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                        </a>
                      ))}
                    </div>
                  )}

                  {msg.role === 'assistant' && !msg.isError && (
                    <div className="mt-2 flex items-center justify-between gap-3 text-[11px] text-[#787574]">
                      <span>{msg.provider ? `${msg.provider}` : ''}</span>
                      <button
                        type="button"
                        onClick={() => copyText(msg.content, msg.id)}
                        className="inline-flex items-center gap-1 hover:text-black cursor-pointer"
                      >
                        {copiedId === msg.id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        Copy
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
          {sending && (
            <div className="flex justify-start">
              <div className="inline-flex items-center gap-2 rounded-[20px] bg-[#f2f4f5] px-4 py-3 text-[13px] text-[#787574]">
                <Loader2 className="h-4 w-4 animate-spin" />
                Thinking...
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>

        {/* Pill Composer */}
        <div className="p-4 pt-0">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="shop-search-shell flex items-center p-1 pl-5"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask AI anything..."
              aria-label="Message AI assistant"
              className="flex-1 bg-transparent py-2 text-[15px] text-black placeholder:text-[#787574] focus:outline-none min-w-0"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label="Send message"
              className="shop-violet-btn flex h-11 w-11 shrink-0 items-center justify-center rounded-full disabled:opacity-45 cursor-pointer"
            >
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
