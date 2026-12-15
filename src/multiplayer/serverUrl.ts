/**
 * Where the realtime server lives.
 * - Normally the same site: wss://<your-site>/ws (the Cloudflare Worker serves both the game and /ws).
 * - Optional override: set VITE_WS_URL at build time to point at a different server.
 */
function envWsUrl(): string | undefined {
  const raw = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_WS_URL?.trim();
  return raw || undefined;
}

export function resolveGameServerUrl(): string {
  const configured = envWsUrl();
  if (configured) return configured;
  const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${window.location.host}/ws`;
}

export function resolveHealthUrl(): string {
  const configured = envWsUrl();
  if (!configured) return '/health';
  try {
    const u = new URL(configured);
    u.protocol = u.protocol === 'wss:' ? 'https:' : 'http:';
    u.pathname = '/health';
    u.search = '';
    return u.toString();
  } catch {
    return '/health';
  }
}
