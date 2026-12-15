import type http from 'node:http';
import { WebSocketServer } from 'ws';
import type { MiniIO } from './MiniIO.ts';
import { normalizeClientIp } from './MiniIO.ts';
import { WIRE_MAX_FRAME_CHARS } from '../../shared/wire.ts';

/** Serves the game protocol over `ws` for local development and tests. Cloudflare uses its own adapter. */
export function attachNodeWebSocketServer(
  io: MiniIO<any, any>,
  server: http.Server,
  path = '/ws',
): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true, maxPayload: WIRE_MAX_FRAME_CHARS });

  server.on('upgrade', (req, socket, head) => {
    let pathname = '';
    try {
      pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
    } catch {
      // ignore malformed URLs
    }
    if (pathname !== path) return; // leave other upgrades (e.g. Vite HMR) alone
    wss.handleUpgrade(req, socket, head, (ws) => {
      const miniSocket = io.attach(
        {
          send: (data) => {
            if (ws.readyState === ws.OPEN) ws.send(data);
          },
          close: (code, reason) => ws.close(code, reason),
        },
        { ip: normalizeClientIp(req.socket.remoteAddress) },
        { maxPerIp: 8, maxUpgradesPerMinute: 30 },
      );
      if (!miniSocket) {
        ws.close(1013, 'Too many connections from this address.');
        return;
      }
      ws.on('message', (data) => io.handleMessage(miniSocket, data.toString()));
      ws.on('close', () => io.handleClose(miniSocket));
      ws.on('error', () => io.handleClose(miniSocket));
    });
  });

  return wss;
}
