import { WIRE_HELLO, WIRE_PING, WIRE_PONG } from '../../shared/wire.ts';

type AnyFn = (...args: any[]) => void;

export interface GameSocketOptions {
  reconnectionAttempts?: number;
  reconnectionDelayMs?: number;
}

const HEARTBEAT_MS = 10_000;
const DEAD_AFTER_MS = 30_000;

/**
 * Minimal WebSocket client with the event/ack API the game already uses.
 * `S` = events the server sends, `C` = events the client sends.
 */
export class GameSocket<S extends { [K in keyof S]: AnyFn }, C extends { [K in keyof C]: AnyFn }> {
  id: string | undefined;
  connected = false;

  private ws: WebSocket | null = null;
  private readonly listeners = new Map<string, Set<AnyFn>>();
  private readonly acks = new Map<number, { fn: AnyFn; at: number }>();
  private nextAckId = 1;
  private attempts = 0;
  private manualClose = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private lastHeardAt = 0;
  private readonly maxAttempts: number;
  private readonly baseDelay: number;

  constructor(
    private readonly url: string,
    opts: GameSocketOptions = {},
  ) {
    this.maxAttempts = opts.reconnectionAttempts ?? 8;
    this.baseDelay = opts.reconnectionDelayMs ?? 800;
    this.open();
  }

  on<K extends keyof S & string>(event: K, fn: S[K]): this;
  on(event: 'connect', fn: () => void): this;
  on(event: 'disconnect', fn: (reason: string) => void): this;
  on(event: 'connect_error', fn: (err: Error) => void): this;
  on(event: string, fn: AnyFn): this {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(fn);
    return this;
  }

  once(event: 'disconnect', fn: (reason: string) => void): this;
  once<K extends keyof S & string>(event: K, fn: S[K]): this;
  once(event: string, fn: AnyFn): this {
    const wrapper: AnyFn = (...args) => {
      this.off(event, wrapper);
      fn(...args);
    };
    (wrapper as any).__orig = fn;
    return this.on(event as any, wrapper as any);
  }

  off(event: string, fn?: AnyFn): this {
    const set = this.listeners.get(event);
    if (!set) return this;
    if (!fn) {
      set.clear();
      return this;
    }
    for (const l of [...set]) {
      if (l === fn || (l as any).__orig === fn) set.delete(l);
    }
    return this;
  }

  emit<K extends keyof C & string>(event: K, ...args: Parameters<C[K]>): this {
    if (!this.connected || !this.ws || this.ws.readyState !== WebSocket.OPEN) return this;
    const list = [...args] as unknown[];
    const frame: { e: string; a: unknown[]; i?: number } = { e: event, a: list };
    const last = list[list.length - 1];
    if (typeof last === 'function') {
      list.pop();
      const ackId = this.nextAckId++;
      // Drop acks that will never be answered (timed-out requests) so the map
      // cannot grow for the whole session.
      const cutoff = Date.now() - 30_000;
      for (const [id, entry] of this.acks) {
        if (entry.at < cutoff) this.acks.delete(id);
      }
      this.acks.set(ackId, { fn: last as AnyFn, at: Date.now() });
      frame.i = ackId;
    }
    this.ws.send(JSON.stringify(frame));
    return this;
  }

  connect(): this {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return this;
    }
    this.manualClose = false;
    this.attempts = 0;
    // Cancel a pending reconnect so we never open a second socket.
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.open();
    return this;
  }

  disconnect(): this {
    this.manualClose = true;
    this.clearTimers();
    const wasConnected = this.connected;
    const ws = this.ws;
    this.ws = null;
    this.connected = false;
    this.id = undefined;
    this.acks.clear();
    try {
      ws?.close(1000, 'client disconnect');
    } catch {
      // ignore
    }
    if (wasConnected) this.fire('disconnect', 'io client disconnect');
    return this;
  }

  private fire(event: string, ...args: unknown[]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of [...set]) {
      try {
        fn(...args);
      } catch (err) {
        console.error(`[GameSocket] listener for "${event}" failed:`, err);
      }
    }
  }

  private open(): void {
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url);
    } catch {
      this.fire('connect_error', new Error('Unable to reach game server.'));
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;
    let helloSeen = false;

    ws.onmessage = (ev: MessageEvent) => {
      this.lastHeardAt = Date.now();
      if (typeof ev.data !== 'string') return;
      let frame: any;
      try {
        frame = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (!frame || typeof frame !== 'object' || !Array.isArray(frame.a)) return;

      if (typeof frame.i === 'number') {
        const cb = this.acks.get(frame.i);
        if (cb) {
          this.acks.delete(frame.i);
          try {
            cb.fn(...frame.a);
          } catch (err) {
            console.error('[GameSocket] ack callback failed:', err);
          }
        }
        return;
      }
      if (frame.e === WIRE_PONG) return;
      if (frame.e === WIRE_HELLO) {
        helloSeen = true;
        this.id = String(frame.a[0]);
        this.connected = true;
        this.attempts = 0;
        this.startHeartbeat();
        this.fire('connect');
        return;
      }
      if (typeof frame.e === 'string' && !frame.e.startsWith('__')) this.fire(frame.e, ...frame.a);
    };

    const onGone = () => {
      if (this.ws !== ws) return; // stale socket
      const wasConnected = this.connected;
      this.ws = null;
      this.connected = false;
      this.id = undefined;
      this.acks.clear();
      this.clearTimers();
      if (this.manualClose) return;
      if (wasConnected) this.fire('disconnect', 'transport close');
      else if (!helloSeen) this.fire('connect_error', new Error('Unable to reach game server.'));
      this.scheduleReconnect();
    };
    ws.onclose = onGone;
    ws.onerror = () => {
      // `close` always follows `error`; handled there.
    };
  }

  private scheduleReconnect(): void {
    if (this.manualClose || this.reconnectTimer) return;
    if (this.attempts >= this.maxAttempts) return;
    this.attempts += 1;
    const delay = Math.min(8000, this.baseDelay * 1.6 ** (this.attempts - 1)) * (0.8 + Math.random() * 0.4);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.manualClose) this.open();
    }, delay);
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.lastHeardAt = Date.now();
    this.heartbeatTimer = setInterval(() => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      if (Date.now() - this.lastHeardAt > DEAD_AFTER_MS) {
        this.ws.close(4000, 'heartbeat timeout');
        return;
      }
      this.ws.send(JSON.stringify({ e: WIRE_PING, a: [] }));
    }, HEARTBEAT_MS);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = null;
  }

  private clearTimers(): void {
    this.stopHeartbeat();
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }
}
