import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAZES, getMazeById, getMazeSummaries } from './shared/mazeData/index.ts';
import type { ClientToServerEvents, ServerToClientEvents } from './shared/types.ts';
import { MatchManager } from './server/matches/MatchManager.ts';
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
  registerSocketHandlers(io, matchManager);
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
