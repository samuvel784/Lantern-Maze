import { DurableObject } from 'cloudflare:workers';
import { MAZES } from '../../shared/mazeData/index.ts';
import type { ClientToServerEvents, ServerToClientEvents } from '../../shared/types.ts';
import { MatchManager } from '../../server/matches/MatchManager.ts';
import { registerSocketHandlers } from '../../server/networking/socketHandlers.ts';
import { MiniIO, normalizeClientIp } from '../../server/runtime/MiniIO.ts';

interface Env {
  GAME_HUB: DurableObjectNamespace<GameHub>;
  /** Static game files (the Vite build). */
  ASSETS: Fetcher;
  /** Extra site origins (comma-separated) allowed to open a WebSocket. Your own site is always allowed. */
  EXTRA_ALLOWED_ORIGINS?: string;
  /** Safety cap so one noisy day cannot burn the whole free quota. */
  MAX_CONNECTIONS?: string;
  /** Per-IP concurrent connection cap (default 8). */
  MAX_CONNECTIONS_PER_IP?: string;
  /** Per-IP WebSocket upgrades per minute (default 30). */
  MAX_UPGRADES_PER_MINUTE?: string;
}

function envNumber(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}


function originAllowed(request: Request, env: Env): boolean {
  const origin = request.headers.get('Origin');
  if (!origin) return true; // same-origin GETs and non-browser clients send no Origin; browsers always do for WebSockets
  if (origin === new URL(request.url).origin) return true; // our own site
  return (env.EXTRA_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean)
    .includes(origin);
}

/**
 * One Durable Object holds every lobby and match in memory, exactly like the old Node server did.
 * It is created on first connection and lives while players are connected.
 */
export class GameHub extends DurableObject<Env> {
  private readonly io = new MiniIO<ClientToServerEvents, ServerToClientEvents>();
  private readonly matches = new MatchManager();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    registerSocketHandlers(this.io, this.matches);
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/health') {
      return Response.json({
        status: 'ok',
        activeMatches: this.matches.getActiveMatchCount(),
        connections: this.io.connectionCount,
        mazeCount: MAZES.length,
        traffic: this.io.getStats(),
      });
    }

    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected a WebSocket connection.', { status: 426 });
    }

    const max = envNumber(this.env.MAX_CONNECTIONS, 80);
    if (this.io.connectionCount >= max) {
      return new Response('Server is full. Please try again in a few minutes.', { status: 503 });
    }

    const ip = normalizeClientIp(request.headers.get('CF-Connecting-IP'));
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();

    const socket = this.io.attach(
      {
        send: (data) => server.send(data),
        close: (code, reason) => server.close(code ?? 1000, reason),
      },
      { ip },
      {
        maxPerIp: envNumber(this.env.MAX_CONNECTIONS_PER_IP, 8),
        maxUpgradesPerMinute: envNumber(this.env.MAX_UPGRADES_PER_MINUTE, 30),
      },
    );
    if (!socket) {
      try {
        server.close(1013, 'Too many connections from this address.');
      } catch {
        // socket already closing
      }
      return new Response('Too many connections from this address.', { status: 429 });
    }
    server.addEventListener('message', (event) => {
      this.io.handleMessage(socket, typeof event.data === 'string' ? event.data : '');
    });
    server.addEventListener('close', () => this.io.handleClose(socket));
    server.addEventListener('error', () => this.io.handleClose(socket));

    return new Response(null, { status: 101, webSocket: client });
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // Small well-known files: answer here so browsers and crawlers never hit the
    // SPA fallback (which used to produce 404s in analytics).
    if (url.pathname === '/favicon.ico') {
      return new Response(null, {
        status: 204,
        headers: { 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' },
      });
    }
    if (url.pathname === '/robots.txt') {
      return new Response('User-agent: *\nAllow: /\n', {
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'public, max-age=86400',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }
    // Chrome DevTools probes this path on its own; an empty 204 keeps logs clean.
    if (url.pathname === '/.well-known/appspecific/com.chrome.devtools.json') {
      return new Response(null, { status: 204 });
    }

    if (url.pathname === '/ws' || url.pathname === '/health') {
      if (!originAllowed(request, env)) {
        return new Response('Origin not allowed.', { status: 403 });
      }
      const res = await env.GAME_HUB.getByName('global').fetch(request);
      if (url.pathname === '/health') {
        const out = new Response(res.body, res);
        out.headers.set('Cache-Control', 'no-store');
        return out;
      }
      return res;
    }

    const noStoreAsset =
      url.pathname === '/sw.js' || url.pathname === '/version.json';
    const acceptsHtml = request.headers.get('Accept')?.includes('text/html') ?? false;
    const isSpaNavigation =
      request.method === 'GET' &&
      acceptsHtml &&
      !/\.[a-z0-9]+$/i.test(url.pathname);
    const noCacheShell =
      url.pathname === '/' ||
      url.pathname === '/index.html' ||
      url.pathname === '/manifest.webmanifest' ||
      isSpaNavigation;
    if (noStoreAsset || noCacheShell) {
      const res = await env.ASSETS.fetch(request);
      const out = new Response(res.body, res);
      out.headers.set(
        'Cache-Control',
        noStoreAsset ? 'no-store' : 'no-cache, must-revalidate',
      );
      if (noStoreAsset) out.headers.set('Pragma', 'no-cache');
      return out;
    }

    // Everything else is the game itself.
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
