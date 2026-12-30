import crypto from 'node:crypto';

export type SocialPlatform = 'youtube' | 'tiktok' | 'instagram' | 'facebook' | 'pinterest';

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_SESSIONS = 5000;

interface PendingStateEntry {
  nonceHash: string;
  platform: SocialPlatform;
  expiresAt: number;
}

export interface PlatformTokenRecord {
  platform: SocialPlatform;
  accessToken: string;
  refreshToken?: string;
  accountName: string;
  handle: string;
  expiresAt?: number;
  connectedAt: string;
  permissionsStatus: string;
}

interface SessionEntry {
  tokens: Partial<Record<SocialPlatform, PlatformTokenRecord>>;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __syncflowPendingStates?: Map<string, PendingStateEntry>;
  __syncflowSessions?: Map<string, SessionEntry>;
};

const pendingStates = (globalStore.__syncflowPendingStates ??= new Map());
const sessions = (globalStore.__syncflowSessions ??= new Map());

export const STATE_COOKIE_NAME = 'syncflow_oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'syncflow_oauth_session';

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  return Boolean(originHeader && originHeader === getExpectedOrigin());
}

export function getRedirectUri(callbackPath = '/auth/callback'): string {
  return `${getAppUrl()}${callbackPath}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createOAuthState(platform: SocialPlatform): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    platform,
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
): SocialPlatform | null {
  if (!incomingState || !cookieNonce) return null;
  const entry = pendingStates.get(incomingState);
  if (!entry) return null;
  pendingStates.delete(incomingState);
  if (entry.expiresAt <= Date.now()) return null;

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  const valid =
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf);
  return valid ? entry.platform : null;
}

export function savePlatformToken(sessionId: string, record: PlatformTokenRecord): void {
  const now = Date.now();
  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
  const existing = sessions.get(sessionId) ?? { tokens: {}, expiresAt: now + SESSION_TTL_MS };
  existing.tokens[record.platform] = record;
  existing.expiresAt = now + SESSION_TTL_MS;
  sessions.set(sessionId, existing);
}

export function getSessionPlatforms(sessionId: string | undefined): Array<{
  platform: SocialPlatform;
  accountName: string;
  handle: string;
  connectedAt: string;
  expiresAt?: number;
  permissionsStatus: string;
}> {
  if (!sessionId) return [];
  const entry = sessions.get(sessionId);
  if (!entry) return [];
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return [];
  }
  return Object.values(entry.tokens)
    .filter((v): v is PlatformTokenRecord => Boolean(v))
    .map(({ accessToken: _a, refreshToken: _r, ...safe }) => safe);
}

export function removePlatformToken(sessionId: string | undefined, platform: SocialPlatform): void {
  if (!sessionId) return;
  const entry = sessions.get(sessionId);
  if (!entry) return;
  delete entry.tokens[platform];
}

export function renderOAuthCallbackHtml(
  success: boolean,
  platform?: string,
  errorMessage?: string,
): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS', platform }
    : { type: 'OAUTH_AUTH_ERROR', platform, error: errorMessage || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Authentication successful. This window will close automatically.'
    : 'Authentication failed. You can close this window and try again.';

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>OAuth Callback</title></head>
  <body style="font-family:system-ui,sans-serif;padding:24px;color:#0f172a;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
