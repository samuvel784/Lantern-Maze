import {
  WIRE_HELLO,
  WIRE_MAX_FRAME_CHARS,
  WIRE_PING,
  WIRE_PONG,
  type WireClientFrame,
} from '../../shared/wire.ts';

type AnyFn = (...args: any[]) => void;

/** Anything that can push text frames to one connected client (browser WebSocket, `ws`, Cloudflare). */
export interface WireTransport {
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

const MAX_FRAMES_PER_SECOND = 80;
const MAX_IDLE_MS = 35_000;
const SWEEP_EVERY_MS = 15_000;
/** Circuit breaker: beyond this the Durable Object sheds abusive sockets instead of melting down. */
const GLOBAL_MAX_FRAMES_PER_SECOND = 6000;
const GLOBAL_MAX_BYTES_PER_SECOND = 4 * 1024 * 1024;
const UPGRADE_WINDOW_MS = 60_000;

export interface SocketMeta {
  /** Best-effort client IP (Cloudflare header or Node remote address). Used only for abuse limits. */
  ip?: string;
}

export interface UpgradeLimits {
  maxPerIp?: number;
  maxUpgradesPerMinute?: number;
}

export interface TrafficStats {
  connections: number;
  uniqueIps: number;
  framesThisSecond: number;
  bytesThisSecond: number;
  floodCloses: number;
  circuitBreakerTrips: number;
}

/** Normalises IPv4-mapped IPv6 addresses so one client cannot count as two. */
export function normalizeClientIp(value: string | null | undefined): string {
  if (!value) return '';
  const trimmed = value.trim();
  if (trimmed.startsWith('::ffff:')) return trimmed.slice(7);
  return trimmed.slice(0, 64);
}

export class MiniSocket<C extends { [K in keyof C]: AnyFn }, S extends { [K in keyof S]: AnyFn }> {
  readonly id: string;
  readonly ip: string;
  lastSeenAt = Date.now();
  closed = false;
  private readonly handlers = new Map<string, AnyFn[]>();
  private readonly disconnectHandlers: Array<(reason: string) => void> = [];
  private frameWindowStart = Date.now();
  private frameCount = 0;

  constructor(
    private readonly io: MiniIO<C, S>,
    id: string,
    private readonly transport: WireTransport,
    ip = '',
  ) {
    this.id = id;
    this.ip = ip;
  }

  on<K extends keyof C & string>(event: K, handler: C[K]): this;
  on(event: 'disconnect', handler: (reason: string) => void): this;
  on(event: string, handler: AnyFn): this {
    if (event === 'disconnect') {
      this.disconnectHandlers.push(handler);
    } else {
      const list = this.handlers.get(event) ?? [];
      list.push(handler);
      this.handlers.set(event, list);
    }
    return this;
  }

  emit<K extends keyof S & string>(event: K, ...args: Parameters<S[K]>): void {
    this.sendRaw(JSON.stringify({ e: event, a: args }));
  }

  join(room: string): void {
    this.io.addToRoom(room, this.id);
  }

  leave(room: string): void {
    this.io.removeFromRoom(room, this.id);
  }

  /** Broadcast to everyone in a room except this socket. */
  to(room: string): { emit: <K extends keyof S & string>(event: K, ...args: Parameters<S[K]>) => void } {
    return {
      emit: (event, ...args) => this.io.broadcast(room, JSON.stringify({ e: event, a: args }), this.id),
    };
  }

  disconnect(): void {
    this.io.closeSocket(this, 'server disconnect', true);
  }

  /** @internal */
  sendRaw(frame: string): void {
    if (this.closed) return;
    try {
      this.transport.send(frame);
    } catch {
      // Transport already gone; the close handler will clean up.
    }
  }

  /** @internal */
  closeTransport(code?: number, reason?: string): void {
    try {
      this.transport.close(code, reason);
    } catch {
      // ignore
    }
  }

  /** @internal */
  receive(raw: string): void {
    const now = Date.now();
    this.lastSeenAt = now;
    const size = typeof raw === 'string' ? raw.length : 0;
    if (!this.io.noteTraffic(size, now)) {
      this.io.closeSocket(this, 'traffic limit', true, 4009);
      return;
    }
    if (now - this.frameWindowStart >= 1000) {
      this.frameWindowStart = now;
      this.frameCount = 0;
    }
    if (++this.frameCount > MAX_FRAMES_PER_SECOND) {
      this.io.closeSocket(this, 'flood', true, 4008);
      return;
    }
    if (typeof raw !== 'string' || raw.length > WIRE_MAX_FRAME_CHARS) return;

    let frame: WireClientFrame;
    try {
      frame = JSON.parse(raw) as WireClientFrame;
    } catch {
      return;
    }
    if (!frame || typeof frame.e !== 'string' || frame.e.length > 64 || !Array.isArray(frame.a) || frame.a.length > 6) {
      return;
    }
    if (frame.e === WIRE_PING) {
      this.sendRaw(JSON.stringify({ e: WIRE_PONG, a: [] }));
      return;
    }
    // Clients may never trigger internal/lifecycle events.
    if (frame.e.startsWith('__') || frame.e === 'disconnect' || frame.e === 'connection') return;

    const list = this.handlers.get(frame.e);
    if (!list || list.length === 0) return;

    const args: unknown[] = [...frame.a];
    if (typeof frame.i === 'number' && Number.isSafeInteger(frame.i)) {
      const ackId = frame.i;
      let acked = false;
      args.push((...res: unknown[]) => {
        if (acked) return;
        acked = true;
        this.sendRaw(JSON.stringify({ i: ackId, a: res }));
      });
    }
    for (const handler of list) {
      try {
        handler(...args);
      } catch (err) {
        console.error(`[MiniIO] handler for "${frame.e}" failed:`, err);
      }
    }
  }

  /** @internal */
  runDisconnectHandlers(reason: string): void {
    for (const h of this.disconnectHandlers) {
      try {
        h(reason);
      } catch (err) {
        console.error('[MiniIO] disconnect handler failed:', err);
      }
    }
  }
}

export class MiniIO<C extends { [K in keyof C]: AnyFn }, S extends { [K in keyof S]: AnyFn }> {
  readonly sockets = { sockets: new Map<string, MiniSocket<C, S>>() };
  private readonly rooms = new Map<string, Set<string>>();
  private readonly connectionHandlers: Array<(socket: MiniSocket<C, S>) => void> = [];
  private lastSweepAt = Date.now();
  private lastTickAt = 0;
  private tickHandler: (() => void) | null = null;
  private readonly ipConnections = new Map<string, number>();
  private readonly upgradeAttempts = new Map<string, { windowStart: number; count: number }>();
  private trafficWindowStart = Date.now();
  private trafficFrames = 0;
  private trafficBytes = 0;
  private floodCloses = 0;
  private circuitBreakerTrips = 0;

  /** Runs at most once per second, piggy-backed on incoming traffic (no timers, so it works while a Durable Object is busy). */
  setTickHandler(handler: () => void): void {
    this.tickHandler = handler;
  }

  on(event: 'connection', handler: (socket: MiniSocket<C, S>) => void): this {
    if (event === 'connection') this.connectionHandlers.push(handler);
    return this;
  }

  /** Register a freshly accepted connection. Returns null when the per-IP upgrade budget is spent. */
  attach(
    transport: WireTransport,
    meta: SocketMeta = {},
    limits: UpgradeLimits = {},
  ): MiniSocket<C, S> | null {
    const ip = normalizeClientIp(meta.ip);
    if (ip && !this.allowUpgrade(ip, limits)) return null;
    const id = crypto.randomUUID();
    const socket = new MiniSocket<C, S>(this, id, transport, ip);
    this.sockets.sockets.set(id, socket);
    if (ip) this.ipConnections.set(ip, (this.ipConnections.get(ip) ?? 0) + 1);
    // Like Socket.IO: every socket is in a private room named after its id, so io.to(socketId) targets one client.
    this.addToRoom(id, id);
    for (const h of this.connectionHandlers) h(socket);
    socket.sendRaw(JSON.stringify({ e: WIRE_HELLO, a: [id] }));
    return socket;
  }

  /** @internal Checks the per-IP concurrent connection cap and upgrade rate. */
  private allowUpgrade(ip: string, limits: UpgradeLimits): boolean {
    const maxPerIp = limits.maxPerIp ?? 0;
    if (maxPerIp > 0 && (this.ipConnections.get(ip) ?? 0) >= maxPerIp) return false;

    const maxPerMinute = limits.maxUpgradesPerMinute ?? 0;
    if (maxPerMinute <= 0) return true;
    const now = Date.now();
    if (this.upgradeAttempts.size > 5_000) {
      for (const [key, value] of this.upgradeAttempts) {
        if (now - value.windowStart >= UPGRADE_WINDOW_MS) this.upgradeAttempts.delete(key);
      }
    }
    let entry = this.upgradeAttempts.get(ip);
    if (!entry || now - entry.windowStart >= UPGRADE_WINDOW_MS) {
      entry = { windowStart: now, count: 0 };
      this.upgradeAttempts.set(ip, entry);
    }
    entry.count += 1;
    return entry.count <= maxPerMinute;
  }

  /** @internal Global traffic accounting and circuit breaker. Returns false when the socket should be dropped. */
  noteTraffic(bytes: number, now = Date.now()): boolean {
    if (now - this.trafficWindowStart >= 1000) {
      this.trafficWindowStart = now;
      this.trafficFrames = 0;
      this.trafficBytes = 0;
    }
    this.trafficFrames += 1;
    this.trafficBytes += bytes;
    if (
      this.trafficFrames > GLOBAL_MAX_FRAMES_PER_SECOND ||
      this.trafficBytes > GLOBAL_MAX_BYTES_PER_SECOND
    ) {
      this.circuitBreakerTrips += 1;
      return false;
    }
    return true;
  }

  connectionCountForIp(ip: string): number {
    return this.ipConnections.get(normalizeClientIp(ip)) ?? 0;
  }

  getStats(): TrafficStats {
    return {
      connections: this.sockets.sockets.size,
      uniqueIps: this.ipConnections.size,
      framesThisSecond: this.trafficFrames,
      bytesThisSecond: this.trafficBytes,
      floodCloses: this.floodCloses,
      circuitBreakerTrips: this.circuitBreakerTrips,
    };
  }

  handleMessage(socket: MiniSocket<C, S>, raw: string): void {
    socket.receive(raw);
    this.sweepIdle();
    const now = Date.now();
    if (this.tickHandler && now - this.lastTickAt >= 1000) {
      this.lastTickAt = now;
      try {
        this.tickHandler();
      } catch (err) {
        console.error('[MiniIO] tick handler failed:', err);
      }
    }
  }

  handleClose(socket: MiniSocket<C, S>, reason = 'transport close'): void {
    this.closeSocket(socket, reason, false);
  }

  to(room: string): { emit: <K extends keyof S & string>(event: K, ...args: Parameters<S[K]>) => void } {
    return {
      emit: (event, ...args) => this.broadcast(room, JSON.stringify({ e: event, a: args })),
    };
  }

  get connectionCount(): number {
    return this.sockets.sockets.size;
  }

  /** Drop connections that stopped sending heartbeats (half-open mobile connections). Cheap, runs lazily. */
  sweepIdle(now = Date.now()): void {
    if (now - this.lastSweepAt < SWEEP_EVERY_MS) return;
    this.lastSweepAt = now;
    for (const socket of [...this.sockets.sockets.values()]) {
      if (now - socket.lastSeenAt > MAX_IDLE_MS) this.closeSocket(socket, 'ping timeout', true);
    }
  }

  /** @internal */
  addToRoom(room: string, id: string): void {
    let set = this.rooms.get(room);
    if (!set) {
      set = new Set();
      this.rooms.set(room, set);
    }
    set.add(id);
  }

  /** @internal */
  removeFromRoom(room: string, id: string): void {
    const set = this.rooms.get(room);
    if (!set) return;
    set.delete(id);
    if (set.size === 0) this.rooms.delete(room);
  }

  /** @internal */
  broadcast(room: string, frame: string, exceptId?: string): void {
    const set = this.rooms.get(room);
    if (!set) return;
    for (const id of set) {
      if (id === exceptId) continue;
      this.sockets.sockets.get(id)?.sendRaw(frame);
    }
  }

  /** @internal */
  closeSocket(socket: MiniSocket<C, S>, reason: string, closeTransport: boolean, code?: number): void {
    if (socket.closed) return;
    socket.closed = true;
    if (reason === 'flood') this.floodCloses += 1;
    if (socket.ip) {
      const left = (this.ipConnections.get(socket.ip) ?? 1) - 1;
      if (left > 0) this.ipConnections.set(socket.ip, left);
      else this.ipConnections.delete(socket.ip);
    }
    this.sockets.sockets.delete(socket.id);
    socket.runDisconnectHandlers(reason);
    for (const [room, set] of this.rooms) {
      if (set.delete(socket.id) && set.size === 0) this.rooms.delete(room);
    }
    if (closeTransport) socket.closeTransport(code, reason.slice(0, 100));
  }
}
