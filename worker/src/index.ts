import { DurableObject } from 'cloudflare:workers';
import { MAZES } from '../../shared/mazeData/index.ts';
import type { ClientToServerEvents, ServerToClientEvents } from '../../shared/types.ts';
import { MatchManager } from '../../server/matches/MatchManager.ts';
import { verifyAdminAuthorization } from '../../server/moderation/adminAuth.ts';
import {
  ReportService,
  type ReportStorageAdapter,
} from '../../server/moderation/ReportStore.ts';
import { registerSocketHandlers } from '../../server/networking/socketHandlers.ts';
import { MiniIO, normalizeClientIp } from '../../server/runtime/MiniIO.ts';

const MODERATION_PATH = '/moderation/reports';

function moderationJson(
  data: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders,
    },
  });
}

/** Durable Object storage is SQLite-backed on the free plan and survives restarts. */
function durableReportStorage(storage: DurableObjectStorage): ReportStorageAdapter {
  return {
    async get<T>(key: string): Promise<T | undefined> {
      return (await storage.get<T>(key)) ?? undefined;
    },
    async put<T>(key: string, value: T): Promise<void> {
      await storage.put(key, value);
    },
    async delete(key: string): Promise<boolean> {
      return storage.delete(key);
    },
    async list<T>(prefix: string): Promise<Array<{ key: string; value: T }>> {
      const entries = await storage.list<T>({ prefix });
      return Array.from(entries.entries()).map(([key, value]) => ({ key, value }));
    },
  };
}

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
  /** Secret bearer token for /moderation/reports. Set with `wrangler secret put REPORT_ADMIN_TOKEN`. */
  REPORT_ADMIN_TOKEN?: string;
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
  private readonly reports: ReportService;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.reports = new ReportService(durableReportStorage(ctx.storage));
    registerSocketHandlers(this.io, this.matches, this.reports);
  }

  private async handleModeration(request: Request, url: URL): Promise<Response> {
    const method = request.method.toUpperCase();

    if (url.pathname === MODERATION_PATH) {
      if (method !== 'GET') {
        return moderationJson({ error: 'Method not allowed.' }, 405, { Allow: 'GET' });
      }
      const result = await this.reports.listReports({
        status: url.searchParams.get('status') ?? undefined,
        limit: url.searchParams.get('limit') ?? undefined,
      });
      if (!result.ok) {
        return moderationJson({ error: result.error, code: result.code }, 400);
      }
      return moderationJson({ reports: result.data ?? [] });
    }

    const rest = url.pathname.slice(MODERATION_PATH.length + 1);
    if (!rest || rest.includes('/')) return moderationJson({ error: 'Not found.' }, 404);
    let id: string;
    try {
      id = decodeURIComponent(rest);
    } catch {
      return moderationJson({ error: 'Not found.' }, 404);
    }

    if (method === 'GET') {
      const report = await this.reports.getReport(id);
      if (!report) return moderationJson({ error: 'Report not found.' }, 404);
      return moderationJson({ report });
    }

    if (method === 'POST' || method === 'PATCH') {
      const raw = await request.text();
      if (raw.length > 4096) {
        return moderationJson({ error: 'Request body too large.' }, 413);
      }
      let body: unknown = {};
      try {
        body = raw ? JSON.parse(raw) : {};
      } catch {
        return moderationJson({ error: 'Invalid JSON body.' }, 400);
      }
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return moderationJson({ error: 'Invalid request body.' }, 400);
      }
      const payload = body as { status?: unknown; note?: unknown; moderatorNote?: unknown };
      const result = await this.reports.updateReport(id, {
        status: payload.status,
        moderatorNote:
          payload.moderatorNote !== undefined ? payload.moderatorNote : payload.note,
      });
      if (!result.ok) {
        return moderationJson(
          { error: result.error, code: result.code },
          result.code === 'NOT_FOUND' ? 404 : 400,
        );
      }
      return moderationJson({ report: result.data });
    }

    if (method === 'DELETE') {
      const deleted = await this.reports.deleteReport(id);
      if (!deleted) return moderationJson({ error: 'Report not found.' }, 404);
      return moderationJson({ deleted: true, id });
    }

    return moderationJson({ error: 'Method not allowed.' }, 405, {
      Allow: 'GET, POST, DELETE',
    });
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === MODERATION_PATH || url.pathname.startsWith(`${MODERATION_PATH}/`)) {
      try {
        return await this.handleModeration(request, url);
      } catch {
        return moderationJson({ error: 'Moderation storage is unavailable.' }, 500);
      }
    }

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

    if (
      url.pathname === MODERATION_PATH ||
      url.pathname.startsWith(`${MODERATION_PATH}/`)
    ) {
      const auth = await verifyAdminAuthorization(
        request.headers.get('Authorization'),
        env.REPORT_ADMIN_TOKEN,
      );
      if (auth === 'unconfigured') {
        return moderationJson(
          { error: 'Moderation endpoint is not configured on this server.' },
          503,
        );
      }
      if (auth !== 'ok') {
        return moderationJson({ error: 'Unauthorized.' }, 401, {
          'WWW-Authenticate': 'Bearer',
        });
      }
      const res = await env.GAME_HUB.getByName('global').fetch(request);
      const out = new Response(res.body, res);
      out.headers.set('Cache-Control', 'no-store');
      out.headers.set('X-Content-Type-Options', 'nosniff');
      return out;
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
