import type { GhostSample, GhostTrace, MedalTier } from '../../shared/types.ts';

const GHOST_STORAGE_KEY = 'labyrinth_pb_ghosts_v1';
const GHOST_CHALLENGE_KEY = 'labyrinth_ghost_challenge_v1';
const CHALLENGE_PREFIX = 'LMG1.';
const MAX_CHALLENGE_CHARS = 300_000;
/** Shared with the import UI so a huge paste/file is refused before decoding. */
export const MAX_GHOST_CHALLENGE_CHARS = MAX_CHALLENGE_CHARS;
const MAX_STORED_GHOSTS = 24;

interface GhostStoreMap {
  [key: string]: GhostTrace;
}

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore storage access restrictions
  }
  return null;
}

export function buildGhostKey(mazeId: string, relicHunt: boolean): string {
  return `${mazeId}::${relicHunt ? 'relic' : 'sprint'}`;
}

export function loadAllGhostTraces(storage?: Storage): GhostStoreMap {
  const store = storage ?? getStorage();
  if (!store) return {};
  try {
    const raw = store.getItem(GHOST_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as GhostStoreMap;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    // Ignore corrupt entries so one bad record cannot break loading or pruning.
    const clean: GhostStoreMap = {};
    for (const [key, value] of Object.entries(parsed)) {
      const trace = value as GhostTrace | undefined;
      if (
        trace &&
        typeof trace === 'object' &&
        typeof trace.bestTimeMs === 'number' &&
        Number.isFinite(trace.bestTimeMs) &&
        Array.isArray(trace.samples)
      ) {
        clean[key] = trace;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

/** Clears every stored PB ghost (used by “Reset Local Progress”). */
export function resetGhostTraces(storage?: Storage): void {
  const store = storage ?? getStorage();
  try {
    store?.removeItem(GHOST_STORAGE_KEY);
  } catch {
    // Ignore storage restrictions.
  }
}

export function loadGhostTrace(
  mazeId: string,
  relicHunt: boolean,
  storage?: Storage,
): GhostTrace | null {
  const key = buildGhostKey(mazeId, relicHunt);
  const all = loadAllGhostTraces(storage);
  const trace = all[key];
  if (!trace || !Array.isArray(trace.samples) || trace.samples.length === 0) {
    return null;
  }
  return trace;
}

/**
 * Downsamples ghost samples cleanly (~10 Hz max, capped at 2,400 samples ~4 minutes)
 * and persists if strictly faster than any existing PB for that maze+mode key.
 */
export function saveGhostTraceIfPersonalBest(
  mazeId: string,
  relicHunt: boolean,
  elapsedMs: number,
  medal: MedalTier,
  samples: GhostSample[],
  splits?: Record<string, number>,
  storage?: Storage,
): { saved: boolean; previousBestMs?: number; trace: GhostTrace } {
  const store = storage ?? getStorage();
  const key = buildGhostKey(mazeId, relicHunt);
  const all = loadAllGhostTraces(store ?? undefined);
  const existing = all[key];

  if (existing && existing.bestTimeMs <= elapsedMs) {
    return {
      saved: false,
      previousBestMs: existing.bestTimeMs,
      trace: existing,
    };
  }

  const trimmedSamples: GhostSample[] = [];
  let lastT = -1000;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const isLast = i === samples.length - 1;
    if (s.t - lastT >= 95 || trimmedSamples.length === 0 || (isLast && s.t > lastT)) {
      trimmedSamples.push({
        t: Math.round(s.t),
        x: Math.round(s.x * 100) / 100,
        z: Math.round(s.z * 100) / 100,
        yaw: Math.round(s.yaw * 1000) / 1000,
        ...(s.moving !== undefined ? { moving: s.moving } : {}),
        ...(s.sprinting !== undefined ? { sprinting: s.sprinting } : {}),
      });
      lastT = s.t;
    }
    if (trimmedSamples.length >= 2400 && !isLast) break;
  }

  const nextTrace: GhostTrace = {
    key,
    mazeId,
    bestTimeMs: Math.round(elapsedMs),
    medal,
    updatedAt: Date.now(),
    splits,
    samples: trimmedSamples,
  };

  all[key] = nextTrace;

  // Prune oldest traces if over cap (key by the map key, not the entry field,
  // so a legacy/corrupt record can never collapse entries into "undefined").
  const entries = Object.entries(all).sort(
    ([, a], [, b]) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0),
  );
  const pruned: GhostStoreMap = {};
  for (const [key, entry] of entries.slice(0, MAX_STORED_GHOSTS)) {
    pruned[key] = entry;
  }

  try {
    store?.setItem(GHOST_STORAGE_KEY, JSON.stringify(pruned));
  } catch {
    // Ignore storage quota errors
  }

  return {
    saved: true,
    previousBestMs: existing?.bestTimeMs,
    trace: nextTrace,
  };
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export function sampleGhostAtTime(
  trace: GhostTrace | null,
  elapsedMs: number,
): {
  x: number;
  z: number;
  yaw: number;
  moving: boolean;
  sprinting: boolean;
  finished: boolean;
} | null {
  if (!trace || trace.samples.length === 0) return null;
  const samples = trace.samples;

  if (elapsedMs <= samples[0].t) {
    return {
      x: samples[0].x,
      z: samples[0].z,
      yaw: samples[0].yaw,
      moving: Boolean(samples[0].moving),
      sprinting: Boolean(samples[0].sprinting),
      finished: false,
    };
  }
  const last = samples[samples.length - 1];
  if (elapsedMs >= last.t) {
    return {
      x: last.x,
      z: last.z,
      yaw: last.yaw,
      moving: false,
      sprinting: false,
      finished: true,
    };
  }

  let lo = 0;
  let hi = samples.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].t <= elapsedMs) lo = mid;
    else hi = mid;
  }

  const a = samples[lo];
  const b = samples[hi];
  const span = Math.max(1, b.t - a.t);
  const alpha = Math.max(0, Math.min(1, (elapsedMs - a.t) / span));
  const segSpeed = (Math.hypot(b.x - a.x, b.z - a.z) * 1000) / span;
  const nearSample = alpha >= 0.5 ? b : a;
  const moving = nearSample.moving ?? segSpeed > 0.35;
  const sprinting = nearSample.sprinting ?? segSpeed > 5.4;

  return {
    x: a.x + (b.x - a.x) * alpha,
    z: a.z + (b.z - a.z) * alpha,
    yaw: lerpAngle(a.yaw, b.yaw, alpha),
    moving,
    sprinting,
    finished: false,
  };
}

// ---------------------------------------------------------------------------
// Ghost challenges: share one PB ghost with a friend as a compact code/file.
// ---------------------------------------------------------------------------

export interface GhostChallengeEnvelope {
  format: 'lantern-maze-ghost';
  version: 1;
  relicHunt: boolean;
  exportedAt: number;
  trace: GhostTrace;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(text: string): Uint8Array {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

async function packText(text: string): Promise<string> {
  if (typeof CompressionStream === 'undefined') {
    return `RAW${bytesToBase64Url(new TextEncoder().encode(text))}`;
  }
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  const buffer = await new Response(stream).arrayBuffer();
  return `GZ${bytesToBase64Url(new Uint8Array(buffer))}`;
}

const MAX_DECOMPRESSED_BYTES = 2_000_000;

/** Reads a stream into text but aborts once it passes the cap, so a gzip bomb cannot freeze the tab. */
async function readTextCapped(
  stream: ReadableStream<Uint8Array>,
  maxBytes: number,
): Promise<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new Error('Ghost code expands to too much data.');
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return text;
  } finally {
    reader.releaseLock();
  }
}

async function unpackText(code: string): Promise<string> {
  const isGzip = code.startsWith('GZ');
  const raw = base64UrlToBytes(code.slice(2));
  if (!isGzip) {
    if (raw.length > MAX_DECOMPRESSED_BYTES) throw new Error('Ghost code is too large.');
    return new TextDecoder().decode(raw);
  }
  if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot open compressed ghost codes.');
  const bytes = new Uint8Array(raw.length);
  bytes.set(raw);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return readTextCapped(stream, MAX_DECOMPRESSED_BYTES);
}

/** Encodes one ghost trace as a shareable `LMG1.…` code (gzip + base64url when supported). */
export async function encodeGhostChallenge(trace: GhostTrace, relicHunt: boolean): Promise<string> {
  const envelope: GhostChallengeEnvelope = {
    format: 'lantern-maze-ghost',
    version: 1,
    relicHunt,
    exportedAt: Date.now(),
    trace: {
      ...trace,
      samples: trace.samples.slice(0, 2400).map((s) => ({
        t: Math.round(s.t),
        x: Math.round(s.x * 100) / 100,
        z: Math.round(s.z * 100) / 100,
        yaw: Math.round(s.yaw * 1000) / 1000,
        ...(s.moving !== undefined ? { moving: s.moving } : {}),
        ...(s.sprinting !== undefined ? { sprinting: s.sprinting } : {}),
      })),
    },
  };
  return CHALLENGE_PREFIX + (await packText(JSON.stringify(envelope)));
}

function sanitizeChallengeTrace(raw: unknown, relicHunt: boolean): GhostTrace | null {
  if (!raw || typeof raw !== 'object') return null;
  const t = raw as Partial<GhostTrace>;
  if (typeof t.mazeId !== 'string' || t.mazeId.length === 0 || t.mazeId.length > 120) return null;
  if (typeof t.bestTimeMs !== 'number' || !Number.isFinite(t.bestTimeMs) || t.bestTimeMs <= 0) return null;
  if (!Array.isArray(t.samples) || t.samples.length === 0 || t.samples.length > 2400) return null;
  const medal: MedalTier = t.medal === 'gold' || t.medal === 'silver' || t.medal === 'bronze' ? t.medal : 'none';
  const samples: GhostSample[] = [];
  let lastT = -1;
  for (const s of t.samples) {
    if (!s || typeof s !== 'object') return null;
    const { t: time, x, z, yaw } = s as GhostSample;
    if (![time, x, z, yaw].every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
    if (time < lastT) return null;
    lastT = time;
    samples.push({
      t: time,
      x,
      z,
      yaw,
      ...(typeof s.moving === 'boolean' ? { moving: s.moving } : {}),
      ...(typeof s.sprinting === 'boolean' ? { sprinting: s.sprinting } : {}),
    });
  }
  return {
    key: buildGhostKey(t.mazeId, relicHunt),
    mazeId: t.mazeId,
    bestTimeMs: Math.round(t.bestTimeMs),
    medal,
    updatedAt: Date.now(),
    samples,
  };
}

/** Decodes and validates a challenge code. Returns null for anything malformed. */
export async function decodeGhostChallenge(code: string): Promise<{ trace: GhostTrace; relicHunt: boolean } | null> {
  const trimmed = code.trim();
  if (!trimmed.startsWith(CHALLENGE_PREFIX) || trimmed.length > MAX_CHALLENGE_CHARS) return null;
  try {
    const json = await unpackText(trimmed.slice(CHALLENGE_PREFIX.length));
    const parsed = JSON.parse(json) as Partial<GhostChallengeEnvelope>;
    if (parsed.format !== 'lantern-maze-ghost' || parsed.version !== 1) return null;
    const relicHunt = Boolean(parsed.relicHunt);
    const trace = sanitizeChallengeTrace(parsed.trace, relicHunt);
    return trace ? { trace, relicHunt } : null;
  } catch {
    return null;
  }
}

function loadChallengeMap(storage?: Storage): Record<string, GhostTrace> {
  const store = storage ?? getStorage();
  if (!store) return {};
  try {
    const raw = store.getItem(GHOST_CHALLENGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, GhostTrace>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean: Record<string, GhostTrace> = {};
    for (const [key, trace] of Object.entries(parsed)) {
      if (trace && typeof trace === 'object' && Array.isArray(trace.samples) && trace.samples.length > 0) {
        clean[key] = trace;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

/** An imported friend ghost for this maze, if any. It takes priority over the local PB. */
export function loadChallengeGhostTrace(
  mazeId: string,
  relicHunt: boolean,
  storage?: Storage,
): GhostTrace | null {
  const trace = loadChallengeMap(storage)[buildGhostKey(mazeId, relicHunt)];
  return trace && trace.samples.length > 0 ? trace : null;
}

export function saveChallengeGhostTrace(trace: GhostTrace, storage?: Storage): void {
  const store = storage ?? getStorage();
  if (!store) return;
  const map = loadChallengeMap(store);
  map[trace.key] = trace;
  const entries = Object.entries(map).sort(([, a], [, b]) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  const pruned: Record<string, GhostTrace> = {};
  for (const [key, entry] of entries.slice(0, MAX_STORED_GHOSTS)) pruned[key] = entry;
  try {
    store.setItem(GHOST_CHALLENGE_KEY, JSON.stringify(pruned));
  } catch {
    // Ignore quota errors.
  }
}

export function clearChallengeGhostTrace(mazeId: string, relicHunt: boolean, storage?: Storage): void {
  const store = storage ?? getStorage();
  if (!store) return;
  const map = loadChallengeMap(store);
  delete map[buildGhostKey(mazeId, relicHunt)];
  try {
    store.setItem(GHOST_CHALLENGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore.
  }
}

/**
 * Picks the ghost trace to race at the start of a run. Ghost mode must be on
 * and the run must be solo; otherwise no stored PB or imported ghost is used.
 * An imported friend ghost still takes priority over the local PB.
 */
export function loadSpawnGhostTrace(opts: {
  isSolo: boolean;
  ghostEnabled: boolean;
  mazeId: string;
  relicHunt: boolean;
  storage?: Storage;
}): GhostTrace | null {
  if (!opts.isSolo || !opts.ghostEnabled) return null;
  return (
    loadChallengeGhostTrace(opts.mazeId, opts.relicHunt, opts.storage) ??
    loadGhostTrace(opts.mazeId, opts.relicHunt, opts.storage)
  );
}

export function hasChallengeGhostTrace(mazeId: string, relicHunt: boolean, storage?: Storage): boolean {
  return loadChallengeGhostTrace(mazeId, relicHunt, storage) !== null;
}
