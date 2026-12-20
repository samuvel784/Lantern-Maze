import { PUBLIC_GAME_WS_URL, isNativeApp } from '../utils/platform.ts';

/**
 * Where the realtime server lives.
 * - Normally the same site: wss://<your-site>/ws (the Cloudflare Worker serves both the game and /ws).
 * - In the Android app the page is served from https://localhost, so same-origin
 *   would point at the WebView itself: native builds use the deployed Worker.
 * - Optional override: set VITE_WS_URL at build time to point at a different server.
 */
function envWsUrl(): string | undefined {
  const raw = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_WS_URL?.trim();
  return raw || undefined;
}

export function resolveGameServerUrl(): string {
  const configured = envWsUrl();
  if (configured) return configured;
  if (isNativeApp()) return PUBLIC_GAME_WS_URL;
  const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${window.location.host}/ws`;
}

export function resolveHealthUrl(): string {
  const configured = envWsUrl();
  if (!configured && !isNativeApp()) return '/health';
  try {
    const u = new URL(configured ?? PUBLIC_GAME_WS_URL);
    u.protocol = u.protocol === 'wss:' ? 'https:' : 'http:';
    u.pathname = '/health';
    u.search = '';
    return u.toString();
  } catch {
    return '/health';
  }
}
