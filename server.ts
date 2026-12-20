import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAZES, getMazeById, getMazeSummaries } from './shared/mazeData/index.ts';
import type { ClientToServerEvents, ServerToClientEvents } from './shared/types.ts';
import { MatchManager } from './server/matches/MatchManager.ts';
import { verifyAdminAuthorization } from './server/moderation/adminAuth.ts';
import {
  InMemoryReportStorage,
  ReportService,
  isPlayerReportStatus,
} from './server/moderation/ReportStore.ts';
import { registerSocketHandlers } from './server/networking/socketHandlers.ts';
import { MiniIO } from './server/runtime/MiniIO.ts';
import { attachNodeWebSocketServer } from './server/runtime/nodeWsAdapter.ts';

/**
 * LOCAL DEVELOPMENT SERVER ONLY.
 * Production multiplayer runs on Cloudflare (see worker/). This file serves the Vite dev client plus the
 * very same game server logic over a local WebSocket at /ws so you can test multiplayer on your laptop.
 */
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const IS_PROD =
  process.env.NODE_ENV === 'production' || process.argv.includes('--prod');

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  const server = http.createServer(app);
  const io = new MiniIO<ClientToServerEvents, ServerToClientEvents>();
  const matchManager = new MatchManager();
  const reportService = new ReportService(new InMemoryReportStorage());
  registerSocketHandlers(io, matchManager, reportService);
  attachNodeWebSocketServer(io, server, '/ws');

  app.get('/favicon.ico', (_req, res) => {
    res.status(204).set('Cache-Control', 'public, max-age=86400').end();
  });

  app.get('/robots.txt', (_req, res) => {
    res
      .type('text/plain')
      .set('Cache-Control', 'public, max-age=86400')
      .send('User-agent: *\nAllow: /\n');
  });

  app.get(['/health', '/api/health'], (_req, res) => {
    res.json({
      status: 'ok',
      activeMatches: matchManager.getActiveMatchCount(),
      connections: io.connectionCount,
      mazeCount: MAZES.length,
      traffic: io.getStats(),
    });
  });

  app.get('/api/mazes', (_req, res) => {
    res.json({ mazes: getMazeSummaries() });
  });

  app.get('/api/mazes/:id', (req, res) => {
    const maze = getMazeById(req.params.id);
    if (!maze) {
      res.status(404).json({ error: 'Maze not found.' });
      return;
    }
    res.json({ maze });
  });

  // Local-only moderation queue for manual testing. Production uses the same
  // storage/service inside the GameHub Durable Object and requires the
  // REPORT_ADMIN_TOKEN Worker secret.
  const adminToken = process.env.REPORT_ADMIN_TOKEN;
  const requireAdmin = async (
    req: express.Request,
    res: express.Response,
  ): Promise<boolean> => {
    const auth = await verifyAdminAuthorization(req.headers.authorization, adminToken);
    if (auth === 'unconfigured') {
      res.status(503).set('Cache-Control', 'no-store').json({ error: 'Moderation endpoint is not configured on this server.' });
      return false;
    }
    if (auth !== 'ok') {
      res.status(401).set('Cache-Control', 'no-store').set('WWW-Authenticate', 'Bearer').json({ error: 'Unauthorized.' });
      return false;
    }
    return true;
  };

  const asyncRoute =
    (fn: (req: express.Request, res: express.Response) => Promise<void>) =>
    (req: express.Request, res: express.Response): void => {
      void fn(req, res).catch(() => {
        if (!res.headersSent) res.status(500).json({ error: 'Moderation queue unavailable.' });
      });
    };

  app.get(
    '/moderation/reports',
    asyncRoute(async (req, res) => {
      if (!(await requireAdmin(req, res))) return;
      const result = await reportService.listReports({
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
        limit: typeof req.query.limit === 'string' ? req.query.limit : undefined,
      });
      if (!result.ok) {
        res.status(400).json({ error: result.error, code: result.code });
        return;
      }
      res.set('Cache-Control', 'no-store').json({ reports: result.data ?? [] });
    }),
  );

  app.get(
    '/moderation/reports/:id',
    asyncRoute(async (req, res) => {
      if (!(await requireAdmin(req, res))) return;
      const report = await reportService.getReport(req.params.id);
      if (!report) {
        res.status(404).json({ error: 'Report not found.' });
        return;
      }
      res.set('Cache-Control', 'no-store').json({ report });
    }),
  );

  const updateReport = async (req: express.Request, res: express.Response) => {
    if (!(await requireAdmin(req, res))) return;
    const body = (req.body ?? {}) as { status?: unknown; note?: unknown; moderatorNote?: unknown };
    if (body.status !== undefined && !isPlayerReportStatus(body.status)) {
      res.status(400).json({ error: 'Status must be open, reviewed, actioned or dismissed.' });
      return;
    }
    const result = await reportService.updateReport(req.params.id, {
      status: body.status,
      moderatorNote: body.moderatorNote !== undefined ? body.moderatorNote : body.note,
    });
    if (!result.ok) {
      res.status(result.code === 'NOT_FOUND' ? 404 : 400).json({
        error: result.error,
        code: result.code,
      });
      return;
    }
    res.set('Cache-Control', 'no-store').json({ report: result.data });
  };
  app.post('/moderation/reports/:id', asyncRoute(updateReport));
  app.patch('/moderation/reports/:id', asyncRoute(updateReport));

  app.delete(
    '/moderation/reports/:id',
    asyncRoute(async (req, res) => {
      if (!(await requireAdmin(req, res))) return;
      const deleted = await reportService.deleteReport(req.params.id);
      if (!deleted) {
        res.status(404).json({ error: 'Report not found.' });
        return;
      }
      res.set('Cache-Control', 'no-store').json({ deleted: true, id: req.params.id });
    }),
  );

  if (!IS_PROD) {
    // If a production/preview service worker was previously registered on this
    // origin, serve a one-time kill switch so dev never keeps serving stale
    // hashed assets. It clears caches, unregisters itself and refreshes clients.
    app.get('/sw.js', (_req, res) => {
      res
        .type('application/javascript')
        .set('Cache-Control', 'no-store')
        .send(
          "self.addEventListener('install',()=>self.skipWaiting());" +
            "self.addEventListener('activate',(event)=>{event.waitUntil((async()=>{" +
            "for(const key of await caches.keys())await caches.delete(key);" +
            'await self.registration.unregister();' +
            "const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});" +
            'for(const client of clients)client.navigate(client.url);' +
            '})());});',
        );
    });
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  } else {
    // Mirror public/_headers so self-hosted builds get the same hardening as Cloudflare Pages.
    const distDir = path.resolve(__dirname, 'dist');
    app.use((_req, res, next) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
      res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
      res.setHeader('X-Frame-Options', 'DENY');
      res.setHeader(
        'Permissions-Policy',
        'microphone=(self), fullscreen=(self), camera=(), geolocation=(), payment=(), usb=()',
      );
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; " +
          "form-action 'self'; script-src 'self' https://static.cloudflareinsights.com; " +
          "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; " +
          "media-src 'self' blob:; connect-src 'self' https://cloudflareinsights.com; " +
          "worker-src 'self' blob:; manifest-src 'self'",
      );
      next();
    });
    // Never let the shell, worker or version manifest be cached long-term.
    app.use((req, res, next) => {
      if (
        req.path === '/' ||
        req.path === '/index.html' ||
        req.path === '/sw.js' ||
        req.path === '/version.json' ||
        req.path === '/manifest.webmanifest'
      ) {
        res.setHeader(
          'Cache-Control',
          req.path === '/manifest.webmanifest' ? 'no-cache, must-revalidate' : 'no-store',
        );
      }
      next();
    });
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[Lantern Maze] http://localhost:${PORT} (${IS_PROD ? 'production' : 'development'}), WebSocket at /ws`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
