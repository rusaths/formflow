/**
 * Resolves the API base URL.
 * - On Netlify (or when VITE_DEPLOY_TARGET=netlify / VITE_API_BASE_URL=""),
 *   returns "" so requests go to same-origin /api/* and /health.
 * - In local development when VITE_API_BASE_URL is explicitly set, uses that URL.
 */
export function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL;
  if (typeof configured === 'string') {
    return configured.replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') {
      return 'http://localhost:4000';
    }
    return '';
  }
  return '';
}

/**
 * Returns the WebSocket URL only when a real WebSocket server is configured.
 * Returns null on serverless hosts like Netlify where HTTPS polling/upload is used.
 */
export function getConfiguredWsUrl(): string | null {
  const configured = import.meta.env.VITE_WS_URL;
  if (typeof configured === 'string' && configured.trim().length > 0) {
    return configured.trim();
  }
  return null;
}

export function isServerlessHttpMode(): boolean {
  return import.meta.env.VITE_DEPLOY_TARGET === 'netlify' || getConfiguredWsUrl() === null;
}
