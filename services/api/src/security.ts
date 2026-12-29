import crypto from 'node:crypto';
import type http from 'node:http';

export const DEFAULT_PRODUCTION_ORIGINS = ['https://formflowweb.netlify.app'] as const;

export interface SecurityConfig {
  isProduction: boolean;
  allowedOrigins: Set<string>;
  authToken: string | null;
  devFixturesAllowed: boolean;
}

function normalizeOrigin(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function isLocalhostOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    return parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  } catch {
    return false;
  }
}

export function resolveSecurityConfig(overrides?: {
  nodeEnv?: string;
  webOrigin?: string;
  authToken?: string | null;
  allowDevFixtures?: boolean;
  allowedExtensionIds?: string;
}): SecurityConfig {
  const isProduction = (overrides?.nodeEnv ?? process.env.NODE_ENV) === 'production';
  const allowedOrigins = new Set<string>(DEFAULT_PRODUCTION_ORIGINS);

  const rawOrigins = overrides?.webOrigin ?? process.env.WEB_ORIGIN ?? '';
  for (const part of rawOrigins.split(',')) {
    const trimmed = part.trim();
    if (!trimmed || trimmed === '*') {
      continue;
    }
    const normalized = normalizeOrigin(trimmed);
    if (!normalized) {
      continue;
    }
    // Reject localhost origins in production even if accidentally listed in WEB_ORIGIN
    if (isProduction && isLocalhostOrigin(normalized)) {
      continue;
    }
    allowedOrigins.add(normalized);
  }

  // Optional explicit Chrome Extension ID allowlist (never allow wildcard chrome-extension://*)
  const rawExtIds = overrides?.allowedExtensionIds ?? process.env.ALLOWED_EXTENSION_IDS ?? '';
  for (const id of rawExtIds.split(',')) {
    const cleanId = id.trim();
    if (/^[a-p]{32}$/.test(cleanId)) {
      allowedOrigins.add(`chrome-extension://${cleanId}`);
    }
  }

  const rawToken =
    overrides?.authToken !== undefined ? overrides.authToken : (process.env.API_AUTH_TOKEN ?? '');
  const authToken = rawToken && rawToken.trim().length > 0 ? rawToken.trim() : null;

  const devFixturesFlag =
    overrides?.allowDevFixtures !== undefined
      ? overrides.allowDevFixtures
      : process.env.ENABLE_DEV_FIXTURES === 'true';

  return {
    isProduction,
    allowedOrigins,
    authToken,
    devFixturesAllowed: !isProduction && devFixturesFlag
  };
}

export function isOriginAllowed(origin: string | undefined, config: SecurityConfig): boolean {
  // Non-browser requests (no Origin header, e.g., health checks, curl, server-to-server)
  // are allowed to reach auth/routing checks. CORS never grants authentication.
  if (!origin) {
    return true;
  }
  const normalized = normalizeOrigin(origin);
  if (!normalized) {
    return false;
  }
  if (config.allowedOrigins.has(normalized)) {
    return true;
  }
  if (!config.isProduction && isLocalhostOrigin(normalized)) {
    return true;
  }
  return false;
}

export function applySecurityHeaders(res: http.ServerResponse): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Vary', 'Origin');
}

export function applyCorsHeaders(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  config: SecurityConfig
): boolean {
  const origin = req.headers.origin;
  if (!origin) {
    return true;
  }
  if (!isOriginAllowed(origin, config)) {
    return false;
  }
  const normalized = normalizeOrigin(origin)!;
  res.setHeader('Access-Control-Allow-Origin', normalized);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Max-Age', '86400');
  return true;
}

function timingSafeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export type AuthCheckResult =
  | { ok: true }
  | { ok: false; status: 401 | 503; code: string; message: string };

/**
 * Verifies API authentication using timing-safe Bearer token comparison.
 *
 * Fail-closed policy:
 * - In production (NODE_ENV=production), missing API_AUTH_TOKEN returns 503 and blocks all /api/* access.
 * - Whenever API_AUTH_TOKEN is set (any environment), a valid Authorization: Bearer <token> header is required.
 * - In non-production only (development/test) when API_AUTH_TOKEN is unset, access is permitted for local tests.
 */
export function verifyApiAuth(
  req: http.IncomingMessage,
  config: SecurityConfig
): AuthCheckResult {
  if (!config.authToken) {
    if (config.isProduction) {
      return {
        ok: false,
        status: 503,
        code: 'AUTH_NOT_CONFIGURED',
        message: 'API authentication is not configured on the server'
      };
    }
    return { ok: true };
  }

  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'Authentication required'
    };
  }

  const provided = header.slice('Bearer '.length).trim();
  if (!provided || !timingSafeEquals(provided, config.authToken)) {
    return {
      ok: false,
      status: 401,
      code: 'INVALID_TOKEN',
      message: 'Invalid authentication credentials'
    };
  }

  return { ok: true };
}

/**
 * Redacts connection strings, tokens, and potential PII from logged error messages.
 */
export function sanitizeErrorCode(err: unknown): string {
  if (!(err instanceof Error)) {
    return 'INTERNAL_ERROR';
  }
  const pgCode = (err as { code?: unknown }).code;
  if (typeof pgCode === 'string' && pgCode.length > 0 && pgCode.length <= 32) {
    return pgCode;
  }
  const known = [
    'STUDENT_NOT_FOUND',
    'NO_PAGES_ATTACHED',
    'PAGE_FILES_MISSING',
    'PAYLOAD_TOO_LARGE',
    'INVALID_JSON',
    'DATABASE_UNAVAILABLE',
    'DATABASE_NOT_CONFIGURED',
    'STORAGE_NOT_CONFIGURED',
    'EADDRINUSE',
    'ECONNREFUSED',
    'ETIMEDOUT'
  ];
  for (const code of known) {
    if (err.message.includes(code)) {
      return code;
    }
  }
  if (err.message.startsWith('CONSENT_REQUIRED:')) {
    return 'CONSENT_REQUIRED';
  }
  return err.name || 'INTERNAL_ERROR';
}
