import { GoogleGenAI } from '@google/genai';

export type AIProviderChoice = 'auto' | 'groq' | 'gemini';

export interface AIProviderStatus {
  groqConfigured: boolean;
  groqModel: string;
  geminiConfigured: boolean;
  geminiModel: string;
  activeDefault: 'groq' | 'gemini' | 'none';
}

export interface AIChatCitation {
  url: string;
  title: string;
}

export interface AIResult {
  text: string;
  provider: 'groq' | 'gemini';
  model: string;
  citations: AIChatCitation[];
}

const DEFAULT_GROQ_MODEL = 'llama-3.3-70b-versatile';
const DEFAULT_GEMINI_MODEL = 'gemini-helium';

let cachedGemini: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI {
  if (!cachedGemini) {
    cachedGemini = new GoogleGenAI({
      apiKey: process.env['GEMINI_API_KEY'],
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedGemini;
}

export function getAIProviderStatus(): AIProviderStatus {
  const groqConfigured = Boolean(process.env['GROQ_API_KEY']?.trim());
  const geminiConfigured = Boolean(process.env['GEMINI_API_KEY']?.trim());
  return {
    groqConfigured,
    groqModel: (process.env['GROQ_MODEL'] || DEFAULT_GROQ_MODEL).trim(),
    geminiConfigured,
    geminiModel: DEFAULT_GEMINI_MODEL,
    activeDefault: groqConfigured ? 'groq' : geminiConfigured ? 'gemini' : 'none',
  };
}

async function callGroq(params: {
  system: string;
  prompt: string;
  jsonMode?: boolean;
  maxTokens?: number;
}): Promise<AIResult> {
  const apiKey = process.env['GROQ_API_KEY']?.trim();
  if (!apiKey) {
    throw new Error('GROQ_API_KEY is not configured in Settings > Secrets.');
  }
  const model = (process.env['GROQ_MODEL'] || DEFAULT_GROQ_MODEL).trim();

  const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: params.system },
        { role: 'user', content: params.prompt },
      ],
      temperature: 0.6,
      max_tokens: params.maxTokens ?? 1200,
      ...(params.jsonMode ? { response_format: { type: 'json_object' } } : {}),
    }),
    signal: AbortSignal.timeout(25_000),
  });

  const data = (await resp.json().catch(() => ({}))) as {
    choices?: Array<{ message?: { content?: string } }>;
    error?: { message?: string };
  };

  if (!resp.ok) {
    throw new Error(data.error?.message || `Groq API error (${resp.status})`);
  }

  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) {
    throw new Error('Empty response from Groq.');
  }

  return { text, provider: 'groq', model, citations: [] };
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s.`)), ms);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

async function callGemini(params: {
  system: string;
  prompt: string;
  useSearch?: boolean;
  jsonSchema?: Record<string, unknown>;
  timeoutMs?: number;
}): Promise<AIResult> {
  const apiKey = process.env['GEMINI_API_KEY']?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }

  const ai = getGeminiClient();
  const interaction = await withTimeout(
    ai.interactions.create({
      model: DEFAULT_GEMINI_MODEL,
      system_instruction: params.system,
      input: params.prompt,
      store: false,
      ...(params.useSearch && !params.jsonSchema ? { tools: [{ type: 'google_search' }] } : {}),
      ...(params.jsonSchema
        ? {
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: params.jsonSchema,
            },
          }
        : {}),
    }),
    params.timeoutMs ?? 20_000,
    'Gemini request',
  );

  const text = (interaction.output_text || '').trim();
  if (!text) {
    throw new Error('Empty response from Gemini.');
  }

  const citations: AIChatCitation[] = [];
  const seen = new Set<string>();
  const steps =
    (
      interaction as {
        steps?: Array<{
          type?: string;
          content?: Array<{
            type?: string;
            annotations?: Array<{ type?: string; url?: string; title?: string }>;
          }>;
        }>;
      }
    ).steps ?? [];

  for (const step of steps) {
    if (step?.type !== 'model_output') continue;
    for (const block of step.content ?? []) {
      if (block?.type !== 'text') continue;
      for (const ann of block.annotations ?? []) {
        if (ann?.type !== 'url_citation' || !ann.url) continue;
        try {
          const parsed = new URL(ann.url);
          if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') continue;
          const norm = parsed.toString();
          if (seen.has(norm)) continue;
          seen.add(norm);
          citations.push({ url: norm, title: (ann.title || parsed.hostname).slice(0, 120) });
        } catch {
          continue;
        }
      }
    }
  }

  return {
    text,
    provider: 'gemini',
    model: DEFAULT_GEMINI_MODEL,
    citations: citations.slice(0, 10),
  };
}

export async function runAI(params: {
  provider?: AIProviderChoice;
  system: string;
  prompt: string;
  useSearch?: boolean;
  jsonMode?: boolean;
  jsonSchema?: Record<string, unknown>;
  maxTokens?: number;
  timeoutMs?: number;
}): Promise<AIResult> {
  const status = getAIProviderStatus();
  const choice: AIProviderChoice = params.provider ?? 'auto';

  // If Google Search grounding is explicitly requested and Gemini is configured, try Gemini first
  const order: Array<'groq' | 'gemini'> =
    choice === 'groq'
      ? ['groq']
      : choice === 'gemini'
        ? ['gemini']
        : params.useSearch
          ? ['gemini', 'groq']
          : ['groq', 'gemini'];

  const errors: string[] = [];
  for (const p of order) {
    if (p === 'groq' && !status.groqConfigured) {
      if (choice === 'groq') errors.push('GROQ_API_KEY is not configured in Settings > Secrets.');
      continue;
    }
    if (p === 'gemini' && !status.geminiConfigured) {
      if (choice === 'gemini') errors.push('GEMINI_API_KEY is not configured in Settings > Secrets.');
      continue;
    }

    try {
      if (p === 'groq') {
        return await callGroq({
          system: params.system,
          prompt: params.prompt,
          jsonMode: params.jsonMode || Boolean(params.jsonSchema),
          maxTokens: params.maxTokens,
        });
      }
      return await callGemini({
        system: params.system,
        prompt: params.prompt,
        useSearch: params.useSearch,
        jsonSchema: params.jsonSchema,
        timeoutMs: params.timeoutMs,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${p.toUpperCase()}: ${msg}`);
    }
  }

  if (errors.length === 0) {
    throw new Error('No AI provider key configured. Add GROQ_API_KEY or GEMINI_API_KEY in Settings > Secrets.');
  }
  throw new Error(errors.join(' | '));
}

export function extractJsonObject<T>(raw: string): T {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  const slice = start >= 0 && end > start ? candidate.slice(start, end + 1) : candidate;
  return JSON.parse(slice) as T;
}
