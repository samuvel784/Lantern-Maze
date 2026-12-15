import type http from 'node:http';
import { WebSocketServer } from 'ws';
import type { MiniIO } from './MiniIO.ts';

/** Serves the game protocol over `ws` for local development and tests. Cloudflare uses its own adapter. */
export function attachNodeWebSocketServer(
  io: MiniIO<any, any>,
  server: http.Server,
  path = '/ws',
): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 100_000 });

  server.on('upgrade', (req, socket, head) => {
    let pathname = '';
    try {
      pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
    } catch {
      // ignore malformed URLs
    }
    if (pathname !== path) return; // leave other upgrades (e.g. Vite HMR) alone
    wss.handleUpgrade(req, socket, head, (ws) => {
      const miniSocket = io.attach({
        send: (data) => {
          if (ws.readyState === ws.OPEN) ws.send(data);
        },
        close: (code, reason) => ws.close(code, reason),
      });
      ws.on('message', (data) => io.handleMessage(miniSocket, data.toString()));
      ws.on('close', () => io.handleClose(miniSocket));
      ws.on('error', () => io.handleClose(miniSocket));
    });
  });

  return wss;
}
