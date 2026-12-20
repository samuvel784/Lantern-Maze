// Web Crypto is available in Node 20+, browsers and Cloudflare Workers.
const randomUUID = (): string => crypto.randomUUID();
const randomBytes = (n: number): Uint8Array => crypto.getRandomValues(new Uint8Array(n));
import {
  PLAYER_EYE_HEIGHT,
  PLAYER_RADIUS,
  SPRINT_SPEED,
  gridToWorld,
  isAtExit,
  resolveStartPlazaCollision,
  worldToGrid,
} from '../../shared/collision.ts';
import { QUICK_CALLOUT_MAP, isValidQuickCalloutId } from '../../shared/callouts.ts';
import { getMazeById } from '../../shared/mazeData/index.ts';
import {
  DEFAULT_MAZE_RULES,
  GATE_INTRO_MS,
  ROYALE_FINISH_WINDOW_MS,
  ROYALE_MAX_PLAYERS,
  buildClosedGateCoordSet,
  createInitialWorldState,
} from '../../shared/mazeMechanics.ts';
import { getSpawnWorldPosition } from '../../shared/spawns.ts';
import { MATCH_AUTO_RETURN_MS } from '../../shared/celebration.ts';
import { sanitizeCharacterId } from '../../shared/characters.ts';
import { generateProceduralMaze } from '../../shared/proceduralMaze.ts';
import type {
  ActionAck,
  ChatMessage,
  MatchRoomSnapshot,
  MatchWorldState,
  MaterialThemeId,
  MazeDefinition,
  MazeDifficulty,
  MazeRuleConfig,
  PlayerState,
  ProceduralMazeParams,
  ProceduralSizePreset,
  QuickCalloutEvent,
  TrailMarkerItem,
  Vec3,
  WeatherType,
  WorldPingItem,
} from '../../shared/types.ts';
import {
  sanitizeChatMessage,
  sanitizeDisplayName,
  sanitizePingLabel,
  sanitizeProfileId,
  sanitizeRoomCode,
} from '../validation/inputValidation.ts';

export { sanitizeProfileId } from '../../shared/validation.ts';

export const MAX_PLAYERS_PER_MATCH = 4;

/** Free-tier safety rails: keep one noisy client from exhausting the daily quota. */
const MAX_ACTIVE_ROOMS = 100;
const ROOM_CREATE_WINDOW_MS = 60_000;
const MAX_ROOM_CREATES_PER_WINDOW = 30;
const MAZE_GEN_WINDOW_MS = 1_000;
const MAX_MAZE_GENERATIONS_PER_WINDOW = 8;
const MAX_MAZE_GENERATIONS_PER_PLAYER = 3;
const PROCEDURAL_CACHE_LIMIT = 12;
const SEED_PATTERN = /^[A-Za-z0-9 _.-]{1,32}$/;
const DATE_KEY_PATTERN = /^[A-Za-z0-9-]{1,16}$/;

const VALID_SIZES = new Set<ProceduralSizePreset>(['compact', 'standard', 'grand']);
const VALID_DIFFICULTIES = new Set<MazeDifficulty>(['Easy', 'Medium', 'Hard', 'Expert', 'Nightmare']);
const VALID_THEMES = new Set<MaterialThemeId>([
  'limestone',
  'sandstone',
  'basalt',
  'obsidian',
  'concrete',
  'steel',
  'rusted_steel',
  'wood',
  'tree_bark',
  'hedge_foliage',
  'ice',
  'wet_stone',
  'futuristic_metal',
]);
const VALID_WEATHERS = new Set<WeatherType>([
  'clear',
  'light_mist',
  'heavy_fog',
  'rain',
  'snow',
  'dust',
  'ash',
  'storm',
]);

/** Whitelists every procedural field so a modified client cannot request huge or malformed mazes. */
export function sanitizeProceduralParams(raw: unknown): ProceduralMazeParams | null {
  if (!raw || typeof raw !== 'object') return null;
  const input = raw as Partial<ProceduralMazeParams>;
  const seed = typeof input.seed === 'string' ? input.seed.trim() : '';
  if (!SEED_PATTERN.test(seed)) return null;
  if (!VALID_SIZES.has(input.size as ProceduralSizePreset)) return null;
  if (!VALID_DIFFICULTIES.has(input.difficulty as MazeDifficulty)) return null;
  if (!VALID_THEMES.has(input.materialTheme as MaterialThemeId)) return null;
  if (input.weather !== undefined && !VALID_WEATHERS.has(input.weather as WeatherType)) return null;
  if (
    input.dailyDateKey !== undefined &&
    (typeof input.dailyDateKey !== 'string' || !DATE_KEY_PATTERN.test(input.dailyDateKey))
  ) {
    return null;
  }
  if (
    input.weeklyWeekKey !== undefined &&
    (typeof input.weeklyWeekKey !== 'string' || !DATE_KEY_PATTERN.test(input.weeklyWeekKey))
  ) {
    return null;
  }
  return {
    seed,
    size: input.size as ProceduralSizePreset,
    difficulty: input.difficulty as MazeDifficulty,
    materialTheme: input.materialTheme as MaterialThemeId,
    ...(input.weather ? { weather: input.weather as WeatherType } : {}),
    ...(input.isDaily === true ? { isDaily: true } : {}),
    ...(input.isWeekly === true ? { isWeekly: true } : {}),
    ...(typeof input.dailyDateKey === 'string' ? { dailyDateKey: input.dailyDateKey } : {}),
    ...(typeof input.weeklyWeekKey === 'string' ? { weeklyWeekKey: input.weeklyWeekKey } : {}),
  };
}

const proceduralCache = new Map<string, MazeDefinition>();
let mazeGenerationWindowStart = 0;
let mazeGenerationCount = 0;
const playerGenerationWindow = new Map<string, { windowStart: number; count: number }>();

function proceduralCacheKey(params: ProceduralMazeParams): string {
  return [
    params.seed,
    params.size,
    params.difficulty,
    params.materialTheme,
    params.weather ?? '',
    params.isDaily ? 'daily' : '',
    params.dailyDateKey ?? '',
    params.isWeekly ? 'weekly' : '',
    params.weeklyWeekKey ?? '',
  ].join('|');
}

function withinGenerationBudget(playerId?: string): boolean {
  const now = Date.now();
  if (now - mazeGenerationWindowStart >= MAZE_GEN_WINDOW_MS) {
    mazeGenerationWindowStart = now;
    mazeGenerationCount = 0;
  }
  if (mazeGenerationCount >= MAX_MAZE_GENERATIONS_PER_WINDOW) return false;
  if (playerGenerationWindow.size > 5_000) {
    for (const [key, entry] of playerGenerationWindow) {
      if (now - entry.windowStart >= MAZE_GEN_WINDOW_MS) playerGenerationWindow.delete(key);
    }
  }
  if (playerId) {
    const entry = playerGenerationWindow.get(playerId);
    if (!entry || now - entry.windowStart >= MAZE_GEN_WINDOW_MS) {
      playerGenerationWindow.set(playerId, { windowStart: now, count: 0 });
    }
    const current = playerGenerationWindow.get(playerId)!;
    if (current.count >= MAX_MAZE_GENERATIONS_PER_PLAYER) return false;
    current.count += 1;
  }
  mazeGenerationCount += 1;
  return true;
}

function resolveMazeTarget(
  mazeId: string,
  proceduralParams?: ProceduralMazeParams,
  playerId?: string,
): MazeDefinition | null {
  if (proceduralParams) {
    const key = proceduralCacheKey(proceduralParams);
    const cached = proceduralCache.get(key);
    if (cached) return cached;
    if (!withinGenerationBudget(playerId)) return null;
    try {
      const maze = generateProceduralMaze(proceduralParams);
      proceduralCache.set(key, maze);
      if (proceduralCache.size > PROCEDURAL_CACHE_LIMIT) {
        const oldest = proceduralCache.keys().next().value;
        if (oldest !== undefined) proceduralCache.delete(oldest);
      }
      return maze;
    } catch {
      return null;
    }
  }
  return getMazeById(mazeId) ?? null;
}

const ROOM_CREATE_BUCKET_LIMIT = 2_000;
const roomCreateBuckets = new Map<string, { windowStart: number; count: number }>();

/** Per-client room-creation budget so one noisy player cannot exhaust the cap for everyone. */
function withinRoomCreateBudget(key: string): boolean {
  const now = Date.now();
  if (roomCreateBuckets.size > ROOM_CREATE_BUCKET_LIMIT) {
    for (const [bucketKey, entry] of roomCreateBuckets) {
      if (now - entry.windowStart >= ROOM_CREATE_WINDOW_MS) roomCreateBuckets.delete(bucketKey);
    }
  }
  let entry = roomCreateBuckets.get(key);
  if (!entry || now - entry.windowStart >= ROOM_CREATE_WINDOW_MS) {
    entry = { windowStart: now, count: 0 };
    roomCreateBuckets.set(key, entry);
  }
  if (entry.count >= MAX_ROOM_CREATES_PER_WINDOW) return false;
  entry.count += 1;
  return true;
}

const CLIENT_SESSION_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

/** Accepts an opaque client-generated session id, or mints one for older clients/tests. */
export function sanitizeClientSessionId(raw: unknown): string {
  return typeof raw === 'string' && CLIENT_SESSION_PATTERN.test(raw.trim())
    ? raw.trim()
    : randomUUID();
}

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function sanitizeRules(
  partial?: Partial<MazeRuleConfig>,
  base: MazeRuleConfig = DEFAULT_MAZE_RULES,
): MazeRuleConfig {
  return {
    relicHunt: typeof partial?.relicHunt === 'boolean' ? partial.relicHunt : base.relicHunt,
    // Sky and weather are fixed per maze: ignore any client-sent override.
    timeOfDay: 'preset',
    weatherOverride: 'preset',
    ghostEnabled:
      typeof partial?.ghostEnabled === 'boolean' ? partial.ghostEnabled : base.ghostEnabled,
    royale: typeof partial?.royale === 'boolean' ? partial.royale : base.royale,
  };
}


interface InternalPlayer extends PlayerState {
  /** Opaque per-tab session id; lets a reconnecting socket reclaim this seat. */
  clientSessionId: string;
  lastMoveAt: number;
  lastSeq: number;
  /** Metres of movement the player may still spend (a sliding-window speed budget). */
  travelBudget: number;
  /** When the travel budget was last refilled. */
  budgetUpdatedAt: number;
}

interface InternalMatch {
  matchId: string;
  roomCode?: string;
  maze: MazeDefinition;
  proceduralParams?: ProceduralMazeParams;
  rules: MazeRuleConfig;
  worldState: MatchWorldState;
  plateLatches: Map<string, number>;
  switchLatches: Map<string, number>;
  mode: 'private';
  status: 'waiting' | 'playing' | 'completed';
  hostId: string;
  players: Map<string, InternalPlayer>;
  createdAt: number;
  /** Server epoch ms when the starting gate fully opens (players may move). */
  startedAt?: number;
  /** Server epoch ms when the first player actually entered the maze (run clock start). */
  runStartedAt?: number;
  completedAt?: number;
  winnerId?: string;
  winnerName?: string;
  finishDeadlineAt?: number;
  /** Server epoch ms when the post-win celebration auto-returns everyone to the squad room. */
  autoReturnAt?: number;
  /** Set once every connected player is inside: the start gate is shut and solid. */
  startGateSealed?: boolean;
  startGateClosedAt?: number;
  /** Socket ids removed by the host; blocks an instant rejoin from the same socket. */
  bannedPlayerIds: Set<string>;
  /** Client session ids removed by the host; survives reconnects that change the socket id. */
  bannedClientSessions: Set<string>;
}

export class MatchManager {
  private readonly matches = new Map<string, InternalMatch>();
  private readonly playerToMatch = new Map<string, string>();
  private readonly roomCodeToMatch = new Map<string, string>();

  private capacityOf(match: InternalMatch): number {
    return match.rules.royale ? ROYALE_MAX_PLAYERS : MAX_PLAYERS_PER_MATCH;
  }

  private generateRoomCode(): string {
    for (let attempt = 0; attempt < 32; attempt++) {
      const bytes = randomBytes(6);
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
      }
      if (!this.roomCodeToMatch.has(code)) {
        return code;
      }
    }
    return randomUUID().slice(0, 6).toUpperCase();
  }

  private pruneAndCloneWorldState(match: InternalMatch, now = Date.now()): MatchWorldState {
    match.worldState.markers = match.worldState.markers.filter((m) => m.expiresAt > now);
    match.worldState.pings = match.worldState.pings.filter((p) => p.expiresAt > now);
    return {
      collectedRelicIds: [...match.worldState.collectedRelicIds],
      relicCollectors: { ...match.worldState.relicCollectors },
      activePlateIds: [...match.worldState.activePlateIds],
      activeSwitchIds: [...match.worldState.activeSwitchIds],
      openGateIds: [...match.worldState.openGateIds],
      exitUnlocked: match.worldState.exitUnlocked,
      markers: match.worldState.markers.map((m) => ({
        ...m,
        position: { ...m.position },
        normal: { ...m.normal },
      })),
      pings: match.worldState.pings.map((p) => ({
        ...p,
        position: { ...p.position },
        normal: { ...p.normal },
      })),
    };
  }

  private toSnapshot(match: InternalMatch): MatchRoomSnapshot {
    return {
      matchId: match.matchId,
      roomCode: match.roomCode,
      mazeId: match.maze.id,
      mode: match.mode,
      status: match.status,
      hostId: match.hostId,
      maxPlayers: this.capacityOf(match),
      players: Array.from(match.players.values()).map((p) => ({
        id: p.id,
        displayName: p.displayName,
        colorIndex: p.colorIndex,
        characterId: p.characterId,
        profileId: p.profileId,
        spawnIndex: p.spawnIndex,
        position: { ...p.position },
        yaw: p.yaw,
        pitch: p.pitch,
        moving: p.moving,
        sprinting: p.sprinting,
        ready: p.ready,
        connected: p.connected,
        reachedExit: p.reachedExit,
        exitTimeMs: p.exitTimeMs,
        placement: p.placement,
      })),
      createdAt: match.createdAt,
      startedAt: match.startedAt,
      runStartedAt: match.runStartedAt,
      completedAt: match.completedAt,
      winnerId: match.winnerId,
      winnerName: match.winnerName,
      proceduralParams: match.proceduralParams ? { ...match.proceduralParams } : undefined,
      mazeDefinition: match.maze.isProcedural ? match.maze : undefined,
      rules: { ...match.rules },
      worldState: this.pruneAndCloneWorldState(match),
      finishInMs:
        match.status === 'playing' && match.finishDeadlineAt
          ? Math.max(0, match.finishDeadlineAt - Date.now())
          : undefined,
      startGateClosedAt: match.startGateClosedAt,
    };
  }

  private getRemainingRunners(match: InternalMatch): InternalPlayer[] {
    const runners: InternalPlayer[] = [];
    for (const p of match.players.values()) {
      if (p.connected && !p.reachedExit) {
        runners.push(p);
      }
    }
    return runners;
  }

  private createPlayer(
    playerId: string,
    displayName: string,
    maze: MazeDefinition,
    spawnIndex: number,
    colorIndex?: number,
    characterId?: string,
    lineupCount = MAX_PLAYERS_PER_MATCH,
    clientSessionId?: string,
    profileId?: string,
  ): InternalPlayer {
    const worldPos = getSpawnWorldPosition(maze, spawnIndex, PLAYER_EYE_HEIGHT, lineupCount);
    const safeColor =
      typeof colorIndex === 'number' && Number.isInteger(colorIndex) && colorIndex >= 0
        ? colorIndex % 8
        : spawnIndex % 8;
    return {
      id: playerId,
      clientSessionId: sanitizeClientSessionId(clientSessionId),
      profileId: sanitizeProfileId(profileId),
      displayName,
      colorIndex: safeColor,
      characterId: sanitizeCharacterId(characterId),
      spawnIndex,
      position: worldPos,
      yaw: Math.PI,
      pitch: 0,
      moving: false,
      sprinting: false,
      ready: false,
      connected: true,
      reachedExit: false,
      lastMoveAt: Date.now(),
      lastSeq: -1,
      travelBudget: 1.6,
      budgetUpdatedAt: Date.now(),
    };
  }

  private nextAvailableSpawnIndex(match: InternalMatch): number {
    const used = new Set<number>();
    for (const p of match.players.values()) {
      used.add(p.spawnIndex);
    }
    for (let i = 0; i < ROYALE_MAX_PLAYERS; i++) {
      if (!used.has(i)) return i;
    }
    return 0;
  }

  createPrivateMatch(
    playerId: string,
    mazeId: string,
    rawName: string,
    colorIndex?: number,
    proceduralParams?: ProceduralMazeParams,
    rawRules?: Partial<MazeRuleConfig>,
    characterId?: string,
    clientSessionId?: string,
    clientIp?: string,
    profileId?: string,
  ): ActionAck<MatchRoomSnapshot> {
    const nameCheck = sanitizeDisplayName(rawName);
    if (!nameCheck.valid) {
      return { ok: false, error: nameCheck.error, code: 'INVALID_NAME' };
    }

    const safeProcedural =
      proceduralParams === undefined
        ? undefined
        : sanitizeProceduralParams(proceduralParams) ?? undefined;
    if (proceduralParams !== undefined && !safeProcedural) {
      return { ok: false, error: 'Selected maze settings are not valid.', code: 'INVALID_MAZE' };
    }

    if (this.matches.size >= MAX_ACTIVE_ROOMS) {
      return {
        ok: false,
        error: 'The server is hosting too many rooms right now. Please try again shortly.',
        code: 'SERVER_BUSY',
      };
    }
    if (!withinRoomCreateBudget(clientIp || playerId)) {
      return {
        ok: false,
        error: 'Too many rooms are being created right now. Please try again shortly.',
        code: 'RATE_LIMITED',
      };
    }

    const maze = resolveMazeTarget(mazeId, safeProcedural, playerId);
    if (!maze) {
      return { ok: false, error: 'Selected maze does not exist.', code: 'INVALID_MAZE' };
    }

    const rules = sanitizeRules(rawRules);
    this.leaveMatch(playerId);

    const matchId = randomUUID();
    const roomCode = this.generateRoomCode();
    const match: InternalMatch = {
      matchId,
      roomCode,
      maze,
      proceduralParams: safeProcedural ? { ...safeProcedural } : undefined,
      rules,
      worldState: createInitialWorldState(maze, rules),
      plateLatches: new Map(),
      switchLatches: new Map(),
      mode: 'private',
      status: 'waiting',
      hostId: playerId,
      players: new Map(),
      createdAt: Date.now(),
      bannedPlayerIds: new Set(),
      bannedClientSessions: new Set(),
    };
    const player = this.createPlayer(
      playerId,
      nameCheck.value,
      maze,
      0,
      colorIndex,
      characterId,
      this.capacityOf(match),
      clientSessionId,
      profileId,
    );
    match.players.set(playerId, player);

    this.matches.set(matchId, match);
    this.roomCodeToMatch.set(roomCode, matchId);
    this.playerToMatch.set(playerId, matchId);

    return { ok: true, data: this.toSnapshot(match) };
  }

  joinPrivateMatch(
    playerId: string,
    rawCode: string,
    rawName: string,
    colorIndex?: number,
    characterId?: string,
    clientSessionId?: string,
    profileId?: string,
  ): ActionAck<MatchRoomSnapshot> {
    const nameCheck = sanitizeDisplayName(rawName);
    if (!nameCheck.valid) {
      return { ok: false, error: nameCheck.error, code: 'INVALID_NAME' };
    }

    const codeCheck = sanitizeRoomCode(rawCode);
    if (!codeCheck.valid) {
      return { ok: false, error: codeCheck.error, code: 'INVALID_CODE' };
    }

    const matchId = this.roomCodeToMatch.get(codeCheck.value);
    if (!matchId) {
      return { ok: false, error: 'No room found with that code.', code: 'ROOM_NOT_FOUND' };
    }

    const match = this.matches.get(matchId);
    if (!match) {
      this.roomCodeToMatch.delete(codeCheck.value);
      return { ok: false, error: 'Room is no longer active.', code: 'ROOM_NOT_FOUND' };
    }

    if (match.status !== 'waiting') {
      return { ok: false, error: 'That match has already started.', code: 'MATCH_IN_PROGRESS' };
    }

    const sessionId =
      typeof clientSessionId === 'string' && CLIENT_SESSION_PATTERN.test(clientSessionId.trim())
        ? clientSessionId.trim()
        : undefined;
    if (
      match.bannedPlayerIds.has(playerId) ||
      (sessionId !== undefined && match.bannedClientSessions.has(sessionId))
    ) {
      return {
        ok: false,
        error: 'You were removed from this squad. Ask the host for a new room code.',
        code: 'BANNED',
      };
    }

    if (match.players.size >= this.capacityOf(match)) {
      return {
        ok: false,
        error: `Room is full (maximum ${this.capacityOf(match)} players).`,
        code: 'ROOM_FULL',
      };
    }

    this.leaveMatch(playerId);

    const spawnIndex = this.nextAvailableSpawnIndex(match);
    const player = this.createPlayer(
      playerId,
      nameCheck.value,
      match.maze,
      spawnIndex,
      colorIndex,
      characterId,
      this.capacityOf(match),
      clientSessionId,
      profileId,
    );
    match.players.set(playerId, player);
    this.playerToMatch.set(playerId, matchId);

    return { ok: true, data: this.toSnapshot(match) };
  }

  /**
   * Reclaims an existing seat after a reconnect or page refresh. The socket id
   * changes on every connection, so the seat is matched by its opaque
   * clientSessionId instead. Works in waiting, playing and completed states.
   */
  rejoinMatch(
    playerId: string,
    rawCode: string,
    rawSessionId: string,
  ): ActionAck<MatchRoomSnapshot> {
    const codeCheck = sanitizeRoomCode(rawCode);
    if (!codeCheck.valid) {
      return { ok: false, error: codeCheck.error, code: 'INVALID_CODE' };
    }
    const sessionId =
      typeof rawSessionId === 'string' && CLIENT_SESSION_PATTERN.test(rawSessionId.trim())
        ? rawSessionId.trim()
        : '';
    if (!sessionId) {
      return { ok: false, error: 'Missing session details for reconnect.', code: 'BAD_PAYLOAD' };
    }
    const matchId = this.roomCodeToMatch.get(codeCheck.value);
    const match = matchId ? this.matches.get(matchId) : undefined;
    if (!match) {
      return { ok: false, error: 'No room found with that code.', code: 'ROOM_NOT_FOUND' };
    }
    if (match.bannedClientSessions.has(sessionId)) {
      return {
        ok: false,
        error: 'You were removed from this squad. Ask the host for a new room code.',
        code: 'BANNED',
      };
    }

    const existing = Array.from(match.players.values()).find(
      (p) => p.clientSessionId === sessionId,
    );
    if (!existing) {
      return { ok: false, error: 'No seat found to reconnect to.', code: 'REJOIN_FAILED' };
    }

    const now = Date.now();
    const oldId = existing.id;
    if (oldId !== playerId) {
      // Re-key the roster entry without changing its ordering.
      const reordered = new Map<string, InternalPlayer>();
      for (const [id, p] of match.players) {
        if (id === oldId) {
          existing.id = playerId;
          reordered.set(playerId, existing);
        } else {
          reordered.set(id, p);
        }
      }
      match.players = reordered;
      this.playerToMatch.delete(oldId);
      if (match.hostId === oldId) match.hostId = playerId;
      if (match.winnerId === oldId) match.winnerId = playerId;
    }
    this.playerToMatch.set(playerId, match.matchId);
    existing.connected = true;
    existing.moving = false;
    existing.sprinting = false;
    existing.lastMoveAt = now;
    existing.lastSeq = -1;
    existing.travelBudget = 1.6;
    existing.budgetUpdatedAt = now;

    return { ok: true, data: this.toSnapshot(match) };
  }

  setReady(playerId: string, ready: boolean): ActionAck<MatchRoomSnapshot> {
    const match = this.getMatchForPlayer(playerId);
    if (!match) {
      return { ok: false, error: 'Not in a match.', code: 'NOT_IN_MATCH' };
    }
    if (match.status !== 'waiting') {
      return { ok: false, error: 'Match already started.', code: 'MATCH_IN_PROGRESS' };
    }
    const player = match.players.get(playerId);
    if (!player) {
      return { ok: false, error: 'Player not found.', code: 'NOT_IN_MATCH' };
    }
    player.ready = Boolean(ready);
    return { ok: true, data: this.toSnapshot(match) };
  }

  selectLobbyMaze(
    playerId: string,
    mazeId: string,
    proceduralParams?: ProceduralMazeParams | null,
  ): ActionAck<MatchRoomSnapshot> {
    return this.updateLobbyConfig(playerId, {
      mazeId,
      proceduralParams,
      resetReady: true,
    });
  }

  updateLobbyConfig(
    playerId: string,
    payload: {
      mazeId?: string;
      proceduralParams?: ProceduralMazeParams | null;
      rules?: Partial<MazeRuleConfig>;
      resetReady?: boolean;
    },
  ): ActionAck<MatchRoomSnapshot> {
    const match = this.getMatchForPlayer(playerId);
    if (!match) {
      return { ok: false, error: 'Not in a match.', code: 'NOT_IN_MATCH' };
    }
    if (match.hostId !== playerId) {
      return { ok: false, error: 'Only the squad leader can change match settings.', code: 'NOT_HOST' };
    }
    if (match.status !== 'waiting') {
      return { ok: false, error: 'Cannot change configuration after launch.', code: 'MATCH_IN_PROGRESS' };
    }

    let mazeChanged = false;
    if (payload.proceduralParams !== undefined || payload.mazeId !== undefined) {
      let nextProcedural: ProceduralMazeParams | undefined;
      if (payload.proceduralParams === null) {
        nextProcedural = undefined;
      } else if (payload.proceduralParams !== undefined) {
        const safe = sanitizeProceduralParams(payload.proceduralParams);
        if (!safe) {
          return { ok: false, error: 'Selected maze settings are not valid.', code: 'INVALID_MAZE' };
        }
        nextProcedural = safe;
      } else {
        nextProcedural = match.proceduralParams;
      }
      const targetMazeId = payload.mazeId ?? match.maze.id;
      const nextMaze = nextProcedural
        ? resolveMazeTarget(targetMazeId, nextProcedural, playerId)
        : getMazeById(targetMazeId) ?? null;

      if (!nextMaze) {
        return { ok: false, error: 'Selected maze does not exist.', code: 'INVALID_MAZE' };
      }

      mazeChanged = nextMaze.id !== match.maze.id || payload.proceduralParams !== undefined;
      match.maze = nextMaze;
      match.proceduralParams = nextProcedural ? { ...nextProcedural } : undefined;
    }

    let rulesChanged = false;
    if (payload.rules) {
      const nextRules = sanitizeRules(payload.rules, match.rules);
      if (!nextRules.royale && match.players.size > MAX_PLAYERS_PER_MATCH) {
        return {
          ok: false,
          error: `Co-op squads hold ${MAX_PLAYERS_PER_MATCH} players. Remove players before turning Maze Royale off.`,
          code: 'TOO_MANY_PLAYERS',
        };
      }
      rulesChanged =
        nextRules.relicHunt !== match.rules.relicHunt ||
        nextRules.ghostEnabled !== match.rules.ghostEnabled ||
        nextRules.royale !== match.rules.royale;
      match.rules = nextRules;
    }

    match.worldState = createInitialWorldState(match.maze, match.rules);

    // Rules can close/open gate tiles, so any change resets players to the spawn
    // line instead of leaving someone embedded inside newly solid geometry.
    if (mazeChanged || payload.resetReady || rulesChanged) {
      for (const p of match.players.values()) {
        p.position = getSpawnWorldPosition(match.maze, p.spawnIndex, PLAYER_EYE_HEIGHT);
        p.yaw = Math.PI;
        p.pitch = 0;
        if (p.id !== match.hostId) {
          p.ready = false;
        }
      }
    }

    return { ok: true, data: this.toSnapshot(match) };
  }

  startMatch(playerId: string): ActionAck<MatchRoomSnapshot> {
    const match = this.getMatchForPlayer(playerId);
    if (!match) {
      return { ok: false, error: 'Not in a match.', code: 'NOT_IN_MATCH' };
    }
    if (match.hostId !== playerId) {
      return { ok: false, error: 'Only the host can start the match.', code: 'NOT_HOST' };
    }
    if (match.status !== 'waiting') {
      return { ok: false, error: 'Match already started.', code: 'MATCH_IN_PROGRESS' };
    }

    // Server-side validation: all connected non-host squadmates must be ready
    for (const p of match.players.values()) {
      if (p.id !== match.hostId && p.connected && !p.ready) {
        return {
          ok: false,
          error: `${p.displayName} is not ready yet.`,
          code: 'NOT_ALL_READY',
        };
      }
    }

    // Count only players who are still connected: a player who dropped mid-run
    // lingers in the roster until the room resets and must not count as a racer.
    const connectedCount = Array.from(match.players.values()).filter((p) => p.connected).length;
    if (match.rules.royale && connectedCount < 2) {
      return {
        ok: false,
        error: 'Maze Royale needs at least 2 players.',
        code: 'NOT_ENOUGH_PLAYERS',
      };
    }

    this.resetForNextRun(match);

    match.status = 'playing';
    // The gate takes GATE_INTRO_MS to open; the run clock only starts once the
    // first connected player actually enters the maze (see updatePlayerMovement).
    match.startedAt = Date.now() + GATE_INTRO_MS;
    match.runStartedAt = undefined;

    return { ok: true, data: this.toSnapshot(match) };
  }

  /**
   * Co-op squads share one clock: when the last runner exits, every finishing
   * member receives the same final squad time. Royale keeps each racer's own
   * finish time because it is a race.
   */
  private finalizeSharedSquadTime(match: InternalMatch, completedAt: number): void {
    if (match.rules.royale || match.runStartedAt === undefined) return;
    const finalMs = Math.max(0, completedAt - match.runStartedAt);
    for (const p of match.players.values()) {
      if (p.reachedExit) p.exitTimeMs = finalMs;
    }
  }

  /**
   * Puts every player back on the start line and clears all run progress.
   * Shared by `startMatch` and `returnToRoom` so the two can never drift apart.
   */
  private resetForNextRun(match: InternalMatch): void {
    const now = Date.now();
    for (const p of match.players.values()) {
      p.position = getSpawnWorldPosition(match.maze, p.spawnIndex, PLAYER_EYE_HEIGHT);
      p.yaw = Math.PI;
      p.pitch = 0;
      p.moving = false;
      p.sprinting = false;
      p.reachedExit = false;
      p.exitTimeMs = undefined;
      p.placement = undefined;
      p.ready = false;
      p.lastMoveAt = now;
      p.lastSeq = -1;
      p.travelBudget = 1.6;
      p.budgetUpdatedAt = now;
    }

    match.status = 'waiting';
    match.startedAt = undefined;
    match.runStartedAt = undefined;
    match.completedAt = undefined;
    match.winnerId = undefined;
    match.winnerName = undefined;
    match.finishDeadlineAt = undefined;
    match.autoReturnAt = undefined;
    match.startGateSealed = false;
    match.startGateClosedAt = undefined;
    match.plateLatches.clear();
    match.switchLatches.clear();
    match.worldState = createInitialWorldState(match.maze, match.rules);
  }

  /**
   * Ends the post-match screen for the whole party: the room returns to its
   * waiting state with the same code, maze and rules, so the squad can pick
   * another world together. Any member may trigger it; repeated calls are safe.
   */
  returnToRoom(playerId: string): ActionAck<MatchRoomSnapshot> {
    const match = this.getMatchForPlayer(playerId);
    if (!match) {
      return { ok: false, error: 'Not in a match.', code: 'NOT_IN_MATCH' };
    }
    if (match.status === 'waiting') {
      return { ok: true, data: this.toSnapshot(match) };
    }
    if (match.status !== 'completed') {
      return { ok: false, error: 'Finish the run first.', code: 'MATCH_IN_PROGRESS' };
    }

    // Players who left during the run are still listed as disconnected; drop them.
    for (const [id, p] of match.players) {
      if (!p.connected) match.players.delete(id);
    }
    if (!match.players.has(match.hostId)) {
      const nextHost = Array.from(match.players.values()).find((p) => p.connected);
      if (nextHost) match.hostId = nextHost.id;
    }

    this.resetForNextRun(match);
    return { ok: true, data: this.toSnapshot(match) };
  }

  /** Lets a player rename or restyle themselves while the room is waiting. */
  updatePlayerIdentity(
    playerId: string,
    payload: { displayName?: unknown; colorIndex?: unknown; characterId?: unknown },
  ): ActionAck<MatchRoomSnapshot> {
    const match = this.getMatchForPlayer(playerId);
    if (!match) {
      return { ok: false, error: 'Not in a match.', code: 'NOT_IN_MATCH' };
    }
    if (match.status !== 'waiting') {
      return {
        ok: false,
        error: 'Names can only be changed in the squad room.',
        code: 'MATCH_IN_PROGRESS',
      };
    }
    const player = match.players.get(playerId);
    if (!player) {
      return { ok: false, error: 'Not in a match.', code: 'NOT_IN_MATCH' };
    }

    const nameCheck = sanitizeDisplayName(payload?.displayName);
    if (!nameCheck.valid) {
      return { ok: false, error: nameCheck.error, code: 'INVALID_NAME' };
    }
    if (
      payload.colorIndex !== undefined &&
      (typeof payload.colorIndex !== 'number' ||
        !Number.isInteger(payload.colorIndex) ||
        payload.colorIndex < 0 ||
        payload.colorIndex > 7)
    ) {
      return { ok: false, error: 'Invalid colour choice.', code: 'INVALID_COLOR' };
    }
    const nextColor = payload.colorIndex as number | undefined;

    player.displayName = nameCheck.value;
    if (nextColor !== undefined) player.colorIndex = nextColor;
    if (payload.characterId !== undefined) {
      player.characterId = sanitizeCharacterId(payload.characterId);
    }

    return { ok: true, data: this.toSnapshot(match) };
  }

  /** Host sends the room straight into another run after a finished match. */
  rematch(playerId: string): ActionAck<MatchRoomSnapshot> {
    const match = this.getMatchForPlayer(playerId);
    if (!match) {
      return { ok: false, error: 'Not in a match.', code: 'NOT_IN_MATCH' };
    }
    if (match.hostId !== playerId) {
      return { ok: false, error: 'Only the host can start a rematch.', code: 'NOT_HOST' };
    }
    // The 60 s auto-return may have flipped the room back to waiting a moment
    // before the host clicked Rematch. Treat that as a rematch too instead of
    // answering "Wait for the match to finish."
    const autoReturned = match.status === 'waiting';
    if (match.status !== 'completed' && !autoReturned) {
      return { ok: false, error: 'Wait for the match to finish.', code: 'MATCH_IN_PROGRESS' };
    }
    // Reuse startMatch so every counter, latch and gate is reset in one place.
    // Snapshot first: if startMatch rejects (e.g. only one racer left for Royale)
    // the room must stay on its completed victory screen, not half-reset.
    const previousStatus = match.status;
    const previousReady = new Map(
      Array.from(match.players.values(), (p) => [p.id, p.ready] as const),
    );
    match.status = 'waiting';
    for (const p of match.players.values()) p.ready = true;
    const result = this.startMatch(playerId);
    if (!result.ok) {
      match.status = previousStatus;
      for (const [id, ready] of previousReady) {
        const p = match.players.get(id);
        if (p) p.ready = ready;
      }
    }
    return result;
  }

  kickPlayer(
    hostId: string,
    targetPlayerId: string,
  ): ActionAck<{
    matchId: string;
    kickedPlayerId: string;
    kickedPlayerName: string;
    hostName: string;
    snapshot: MatchRoomSnapshot;
    victorySnapshot?: MatchRoomSnapshot;
  }> {
    const match = this.getMatchForPlayer(hostId);
    if (!match) {
      return { ok: false, error: 'Not in a match.', code: 'NOT_IN_MATCH' };
    }
    if (match.hostId !== hostId) {
      return { ok: false, error: 'Only the host can kick teammates.', code: 'NOT_HOST' };
    }
    if (!targetPlayerId || targetPlayerId === hostId) {
      return {
        ok: false,
        error: 'Select a teammate to remove from the squad.',
        code: 'INVALID_TARGET',
      };
    }
    if (match.status === 'completed') {
      return {
        ok: false,
        error: 'Cannot remove teammates after the match is completed.',
        code: 'MATCH_COMPLETED',
      };
    }
    if (match.status !== 'waiting') {
      return {
        ok: false,
        error: 'Teammates can only be removed in the squad room before the run starts.',
        code: 'MATCH_IN_PROGRESS',
      };
    }
    const targetPlayer = match.players.get(targetPlayerId);
    if (!targetPlayer) {
      return { ok: false, error: 'Player is not in this squad.', code: 'PLAYER_NOT_FOUND' };
    }
    const hostPlayer = match.players.get(hostId);
    const kickedPlayerName = targetPlayer.displayName;
    const hostName = hostPlayer?.displayName ?? 'Host';

    match.bannedPlayerIds.add(targetPlayerId);
    if (targetPlayer.clientSessionId) {
      match.bannedClientSessions.add(targetPlayer.clientSessionId);
    }
    match.players.delete(targetPlayerId);
    this.playerToMatch.delete(targetPlayerId);

    return {
      ok: true,
      data: {
        matchId: match.matchId,
        kickedPlayerId: targetPlayerId,
        kickedPlayerName,
        hostName,
        snapshot: this.toSnapshot(match),
      },
    };
  }

  private recomputeMechanismStates(match: InternalMatch, now: number): boolean {
    const plates = match.maze.plates ?? [];
    const activePlateIds: string[] = [];
    const activeSwitchIds: string[] = [];
    const openGateSet = new Set<string>();

    const activePlayers = Array.from(match.players.values()).filter(
      (p) => p.connected,
    );

    for (const mech of plates) {
      const worldCenter = gridToWorld(match.maze, mech.coord, 0);
      if (mech.kind === 'plate') {
        const occupied = activePlayers.some(
          (p) => Math.hypot(p.position.x - worldCenter.x, p.position.z - worldCenter.z) <= 1.45,
        );
        if (occupied) {
          const latchMs = (mech.latchSeconds ?? 18) * 1000;
          match.plateLatches.set(mech.id, now + latchMs);
        }
        const latchUntil = match.plateLatches.get(mech.id) ?? 0;
        if (occupied || latchUntil > now) {
          activePlateIds.push(mech.id);
          openGateSet.add(mech.targetGateId);
        }
      } else {
        const switchUntil = match.switchLatches.get(mech.id) ?? 0;
        if (switchUntil > now) {
          activeSwitchIds.push(mech.id);
          openGateSet.add(mech.targetGateId);
        }
      }
    }

    const prevKey =
      match.worldState.activePlateIds.join(',') +
      '|' +
      match.worldState.activeSwitchIds.join(',') +
      '|' +
      match.worldState.openGateIds.join(',');

    const openGateIds = Array.from(openGateSet).sort();
    const nextKey =
      activePlateIds.join(',') + '|' + activeSwitchIds.join(',') + '|' + openGateIds.join(',');

    match.worldState.activePlateIds = activePlateIds;
    match.worldState.activeSwitchIds = activeSwitchIds;
    match.worldState.openGateIds = openGateIds;
    return prevKey !== nextKey;
  }

  updatePlayerMovement(
    playerId: string,
    payload: {
      x: number;
      y: number;
      z: number;
      yaw: number;
      pitch: number;
      moving: boolean;
      sprinting: boolean;
      seq: number;
    },
  ): {
    matchId: string;
    player: PlayerState;
    worldState?: MatchWorldState;
    victorySnapshot?: MatchRoomSnapshot;
    updatedSnapshot?: MatchRoomSnapshot;
    playerExited?: { playerId: string; displayName: string; elapsedMs: number };
  } | null {
    const match = this.getMatchForPlayer(playerId);
    if (!match || match.status !== 'playing') return null;

    const player = match.players.get(playerId);
    if (!player) return null;

    // During the countdown players may freely roam the starting plaza; the
    // gate-aware resolver keeps the closed gate line (and the sealed gate
    // after everyone enters) blocking. Do not reject movement here.
    if (
      !Number.isFinite(payload.x) ||
      !Number.isFinite(payload.z) ||
      !Number.isFinite(payload.yaw) ||
      !Number.isFinite(payload.pitch) ||
      !Number.isFinite(payload.seq)
    ) {
      return null;
    }

    if (
      payload.seq <= player.lastSeq ||
      payload.seq - player.lastSeq > 1000
    ) {
      return null;
    }
    player.lastSeq = payload.seq;

    const now = Date.now();
    player.lastMoveAt = now;

    // Authoritative speed cap against previous position. A per-player travel
    // budget refills at a little above sprint speed, so a client that floods
    // small moves cannot multiply its speed by sending more packets.
    const prevX = player.position.x;
    const prevZ = player.position.z;
    const budgetElapsed = Math.min(
      Math.max((now - player.budgetUpdatedAt) / 1000, 0),
      1,
    );
    player.budgetUpdatedAt = now;
    player.travelBudget = Math.min(
      player.travelBudget + SPRINT_SPEED * 1.25 * budgetElapsed,
      1.6,
    );

    const dx = payload.x - prevX;
    const dz = payload.z - prevZ;
    const dist = Math.hypot(dx, dz);
    const maxAllowedStep = player.travelBudget;

    let targetX = payload.x;
    let targetZ = payload.z;
    if (dist > maxAllowedStep && dist > 0.001) {
      const scale = maxAllowedStep / dist;
      targetX = prevX + dx * scale;
      targetZ = prevZ + dz * scale;
    }

    const closedGates = buildClosedGateCoordSet(
      match.maze,
      match.worldState,
      match.rules.relicHunt,
    );
    if (match.startGateSealed && match.maze.entranceGate) {
      closedGates.add(`${match.maze.entranceGate.x},${match.maze.entranceGate.z}`);
    }
    const gateOpen = !match.startedAt || now >= match.startedAt;
    const resolved = resolveStartPlazaCollision(
      match.maze,
      targetX,
      targetZ,
      PLAYER_RADIUS,
      {
        gateOpen,
        gateSealed: Boolean(match.startGateSealed),
        closedGateCoords: closedGates,
      },
    );
    player.position.x = resolved.x;
    player.position.y = PLAYER_EYE_HEIGHT;
    player.position.z = resolved.z;
    // Charge the budget for the distance actually travelled (collision may
    // have blocked part of the requested step).
    const actualDist = Math.hypot(player.position.x - prevX, player.position.z - prevZ);
    player.travelBudget = Math.max(0, player.travelBudget - actualDist);
    player.yaw = payload.yaw;
    player.pitch = Math.max(-Math.PI / 2 + 0.05, Math.min(Math.PI / 2 - 0.05, payload.pitch));
    player.moving = Boolean(payload.moving);
    player.sprinting = Boolean(payload.sprinting);

    // The shared run clock starts when the first connected player actually
    // enters the maze interior (past the entrance archway row).
    let runClockStarted = false;
    if (
      match.status === 'playing' &&
      match.runStartedAt === undefined &&
      player.connected &&
      worldToGrid(match.maze, player.position.x, player.position.z).z >= 1
    ) {
      match.runStartedAt = now;
      runClockStarted = true;
    }

    let worldStateChanged = false;

    // Check Relic collection
    if (match.rules.relicHunt && match.maze.relics && match.maze.relics.length > 0) {
      for (const relic of match.maze.relics) {
        if (match.worldState.collectedRelicIds.includes(relic.id)) continue;
        const relicPos = gridToWorld(match.maze, relic.coord, 0);
        if (Math.hypot(player.position.x - relicPos.x, player.position.z - relicPos.z) <= 1.55) {
          match.worldState.collectedRelicIds.push(relic.id);
          match.worldState.relicCollectors[relic.id] = player.displayName;
          worldStateChanged = true;
        }
      }
      const nextUnlocked =
        match.worldState.collectedRelicIds.length >= match.maze.relics.length;
      if (nextUnlocked !== match.worldState.exitUnlocked) {
        match.worldState.exitUnlocked = nextUnlocked;
        worldStateChanged = true;
      }
    }

    if (this.recomputeMechanismStates(match, now)) {
      worldStateChanged = true;
    }

    let playerExited: { playerId: string; displayName: string; elapsedMs: number } | undefined;
    let victorySnapshot: MatchRoomSnapshot | undefined;
    let updatedSnapshot: MatchRoomSnapshot | undefined;

    // Shut the starting gate behind the group once every connected player is
    // inside the maze. From then on the entrance is solid.
    if (!match.startGateSealed) {
      const connected = Array.from(match.players.values()).filter((p) => p.connected);
      if (
        connected.length > 0 &&
        connected.every(
          (p) => worldToGrid(match.maze, p.position.x, p.position.z).z >= 1,
        )
      ) {
        match.startGateSealed = true;
        match.startGateClosedAt = now;
        updatedSnapshot = this.toSnapshot(match);
      }
    }

    const exitPermitted = !match.rules.relicHunt || match.worldState.exitUnlocked;
    if (
      match.status === 'playing' &&
      exitPermitted &&
      !player.reachedExit &&
      isAtExit(match.maze, player.position.x, player.position.z)
    ) {
      const elapsedMs = match.runStartedAt !== undefined ? Math.max(0, now - match.runStartedAt) : 0;
      player.reachedExit = true;
      player.placement = Array.from(match.players.values()).filter((p) => p.reachedExit).length;
      if (match.rules.royale) {
        // Maze Royale is a race: each racer keeps their own finish time.
        player.exitTimeMs = elapsedMs;
        if (!match.finishDeadlineAt) {
          match.finishDeadlineAt = now + ROYALE_FINISH_WINDOW_MS;
        }
      }
      playerExited = {
        playerId: player.id,
        displayName: player.displayName,
        elapsedMs,
      };

      if (!match.winnerId) {
        match.winnerId = player.id;
        match.winnerName = player.displayName;
      }

      if (this.getRemainingRunners(match).length === 0) {
        match.status = 'completed';
        match.completedAt = now;
        match.autoReturnAt = now + MATCH_AUTO_RETURN_MS;
        this.finalizeSharedSquadTime(match, now);
        victorySnapshot = this.toSnapshot(match);
        updatedSnapshot = undefined;
      } else {
        updatedSnapshot = this.toSnapshot(match);
      }
    } else if (runClockStarted && !updatedSnapshot) {
      // Broadcast the shared clock start so every client's HUD starts together.
      updatedSnapshot = this.toSnapshot(match);
    }

    return {
      matchId: match.matchId,
      player: {
        ...player,
        position: { ...player.position },
      },
      worldState: worldStateChanged ? this.pruneAndCloneWorldState(match, now) : undefined,
      playerExited,
      updatedSnapshot,
      victorySnapshot,
    };
  }

  placeTrailMarker(
    playerId: string,
    kind: 'flare' | 'chalk',
    position: Vec3,
    normal: Vec3,
  ): ActionAck<{ matchId: string; marker: TrailMarkerItem; worldState: MatchWorldState }> {
    const match = this.getMatchForPlayer(playerId);
    if (!match || match.status !== 'playing') {
      return { ok: false, error: 'Markers can only be placed during an active run.', code: 'NOT_PLAYING' };
    }
    const player = match.players.get(playerId);
    if (!player) {
      return { ok: false, error: 'Player not found.', code: 'NOT_IN_MATCH' };
    }
    if (
      !position ||
      !normal ||
      !Number.isFinite(position.x) ||
      !Number.isFinite(position.y) ||
      !Number.isFinite(position.z)
    ) {
      return { ok: false, error: 'Invalid marker coordinates.', code: 'BAD_PAYLOAD' };
    }

    const now = Date.now();
    this.pruneAndCloneWorldState(match, now);

    const markerPosition = {
      x: Math.max(-250, Math.min(250, position.x)),
      y: Math.max(0, Math.min(20, position.y)),
      z: Math.max(-250, Math.min(250, position.z)),
    };
    // Markers are placed on what the player can reach; reject anything far away
    // so a modified client cannot tag the exit or hidden objects from afar.
    const markerDistance = Math.hypot(
      markerPosition.x - player.position.x,
      markerPosition.z - player.position.z,
    );
    if (markerDistance > 8) {
      return { ok: false, error: 'Move closer to place a marker.', code: 'TOO_FAR' };
    }

    // Keep max 4 active markers per player
    const ownMarkers = match.worldState.markers.filter((m) => m.ownerId === playerId);
    if (ownMarkers.length >= 4) {
      const oldestId = ownMarkers[0].id;
      match.worldState.markers = match.worldState.markers.filter((m) => m.id !== oldestId);
    }

    const marker: TrailMarkerItem = {
      id: randomUUID(),
      ownerId: player.id,
      ownerName: player.displayName,
      colorIndex: player.colorIndex,
      kind: kind === 'chalk' ? 'chalk' : 'flare',
      position: markerPosition,
      normal: {
        x: Number.isFinite(normal.x) ? normal.x : 0,
        y: Number.isFinite(normal.y) ? normal.y : 1,
        z: Number.isFinite(normal.z) ? normal.z : 0,
      },
      createdAt: now,
      expiresAt: now + 120_000,
    };

    match.worldState.markers.push(marker);
    return {
      ok: true,
      data: {
        matchId: match.matchId,
        marker,
        worldState: this.pruneAndCloneWorldState(match, now),
      },
    };
  }

  sendWorldPing(
    playerId: string,
    payload: {
      position: Vec3;
      normal: Vec3;
      label: string;
      targetKind: WorldPingItem['targetKind'];
    },
  ): ActionAck<{ matchId: string; ping: WorldPingItem }> {
    const match = this.getMatchForPlayer(playerId);
    if (!match || match.status !== 'playing') {
      return { ok: false, error: 'Pings are active during runs.', code: 'NOT_PLAYING' };
    }
    const player = match.players.get(playerId);
    if (!player) {
      return { ok: false, error: 'Player not found.', code: 'NOT_IN_MATCH' };
    }
    if (
      !payload?.position ||
      !Number.isFinite(payload.position.x) ||
      !Number.isFinite(payload.position.y) ||
      !Number.isFinite(payload.position.z)
    ) {
      return { ok: false, error: 'Invalid ping coordinates.', code: 'BAD_PAYLOAD' };
    }

    const now = Date.now();
    this.pruneAndCloneWorldState(match, now);
    // Keep at most 1 active ping per player so walls stay readable
    match.worldState.pings = match.worldState.pings.filter((p) => p.ownerId !== playerId);

    const safeLabel = sanitizePingLabel(payload.label);
    const allowedKinds = new Set<WorldPingItem['targetKind']>([
      'wall',
      'floor',
      'relic',
      'gate',
      'exit',
    ]);
    const targetKind = allowedKinds.has(payload.targetKind) ? payload.targetKind : 'floor';

    const safePosition = {
      x: Math.max(-250, Math.min(250, payload.position.x)),
      y: Math.max(0, Math.min(20, payload.position.y)),
      z: Math.max(-250, Math.min(250, payload.position.z)),
    };
    // A ping marks what the player can see, so it must stay near their body.
    // This stops a modified client from dropping markers anywhere on the map.
    const pingDistance = Math.hypot(
      safePosition.x - player.position.x,
      safePosition.z - player.position.z,
    );
    if (pingDistance > 45) {
      return { ok: false, error: 'Ping is too far away.', code: 'TOO_FAR' };
    }

    const ping: WorldPingItem = {
      id: randomUUID(),
      ownerId: player.id,
      ownerName: player.displayName,
      colorIndex: player.colorIndex,
      position: safePosition,
      normal: {
        x: Number.isFinite(payload.normal?.x) ? payload.normal.x : 0,
        y: Number.isFinite(payload.normal?.y) ? payload.normal.y : 1,
        z: Number.isFinite(payload.normal?.z) ? payload.normal.z : 0,
      },
      label: safeLabel,
      targetKind,
      createdAt: now,
      expiresAt: now + 10_000,
    };

    match.worldState.pings.push(ping);
    return {
      ok: true,
      data: { matchId: match.matchId, ping },
    };
  }

  activateSwitch(
    playerId: string,
    switchId: string,
  ): ActionAck<{ matchId: string; worldState: MatchWorldState }> {
    const match = this.getMatchForPlayer(playerId);
    if (!match || match.status !== 'playing') {
      return { ok: false, error: 'Switches are active during runs.', code: 'NOT_PLAYING' };
    }
    const player = match.players.get(playerId);
    if (!player) {
      return { ok: false, error: 'Player not found.', code: 'NOT_IN_MATCH' };
    }
    const targetSwitch = (match.maze.plates ?? []).find(
      (p) => p.id === switchId && p.kind === 'switch',
    );
    if (!targetSwitch) {
      return { ok: false, error: 'Switch not found.', code: 'NOT_FOUND' };
    }
    const swWorld = gridToWorld(match.maze, targetSwitch.coord, 0);
    const dist = Math.hypot(player.position.x - swWorld.x, player.position.z - swWorld.z);
    if (dist > 3.1) {
      return { ok: false, error: 'Move closer to pull this lever.', code: 'TOO_FAR' };
    }

    const now = Date.now();
    const latchMs = (targetSwitch.latchSeconds ?? 24) * 1000;
    match.switchLatches.set(targetSwitch.id, now + latchMs);
    this.recomputeMechanismStates(match, now);

    return {
      ok: true,
      data: {
        matchId: match.matchId,
        worldState: this.pruneAndCloneWorldState(match, now),
      },
    };
  }

  createChatMessage(playerId: string, rawText: string): ActionAck<ChatMessage> {
    const match = this.getMatchForPlayer(playerId);
    if (!match) {
      return { ok: false, error: 'You are not in an active match.', code: 'NOT_IN_MATCH' };
    }

    const player = match.players.get(playerId);
    if (!player) {
      return { ok: false, error: 'Player not found in match.', code: 'NOT_IN_MATCH' };
    }

    const textCheck = sanitizeChatMessage(rawText);
    if (!textCheck.valid) {
      return { ok: false, error: textCheck.error, code: 'INVALID_CHAT' };
    }

    const msg: ChatMessage = {
      id: randomUUID(),
      matchId: match.matchId,
      senderId: player.id,
      senderName: player.displayName,
      senderColorIndex: player.colorIndex,
      text: textCheck.value,
      timestamp: Date.now(),
    };

    return { ok: true, data: msg };
  }

  createQuickCallout(playerId: string, rawCalloutId: unknown): ActionAck<QuickCalloutEvent> {
    const match = this.getMatchForPlayer(playerId);
    if (!match) {
      return { ok: false, error: 'You are not in an active match.', code: 'NOT_IN_MATCH' };
    }

    const player = match.players.get(playerId);
    if (!player) {
      return { ok: false, error: 'Player not found in match.', code: 'NOT_IN_MATCH' };
    }

    if (!isValidQuickCalloutId(rawCalloutId)) {
      return { ok: false, error: 'Invalid quick callout.', code: 'INVALID_CALLOUT' };
    }

    const preset = QUICK_CALLOUT_MAP[rawCalloutId];
    const callout: QuickCalloutEvent = {
      id: randomUUID(),
      matchId: match.matchId,
      senderId: player.id,
      senderName: player.displayName,
      senderColorIndex: player.colorIndex,
      calloutId: preset.id,
      label: preset.label,
      position: { ...player.position },
      timestamp: Date.now(),
    };

    return { ok: true, data: callout };
  }

  canRelayWebRTC(fromId: string, targetId: string): string | null {
    if (!fromId || !targetId || fromId === targetId) return null;
    const fromMatchId = this.playerToMatch.get(fromId);
    const targetMatchId = this.playerToMatch.get(targetId);
    if (!fromMatchId || !targetMatchId || fromMatchId !== targetMatchId) {
      return null;
    }
    const match = this.matches.get(fromMatchId);
    if (!match || !match.players.has(fromId) || !match.players.has(targetId)) {
      return null;
    }
    return fromMatchId;
  }

  leaveMatch(playerId: string): {
    matchId: string;
    snapshot: MatchRoomSnapshot | null;
    victorySnapshot?: MatchRoomSnapshot;
    cleanedUp: boolean;
  } | null {
    const matchId = this.playerToMatch.get(playerId);
    if (!matchId) return null;

    this.playerToMatch.delete(playerId);
    const match = this.matches.get(matchId);
    if (!match) return null;

    const leaving = match.players.get(playerId);
    if (match.status === 'playing' && leaving) {
      // Keep players who leave a live match in the roster as "left" so teammates see a marker for them.
      leaving.connected = false;
      leaving.moving = false;
      leaving.sprinting = false;
    } else {
      match.players.delete(playerId);
    }

    const stillConnected = Array.from(match.players.values()).filter((p) => p.connected);
    if (stillConnected.length === 0) {
      this.cleanupMatch(matchId);
      return { matchId, snapshot: null, cleanedUp: true };
    }

    if (match.hostId === playerId) {
      match.hostId = stillConnected[0].id;
    }

    let victorySnapshot: MatchRoomSnapshot | undefined;
    if (
      match.status === 'playing' &&
      match.winnerId &&
      this.getRemainingRunners(match).length === 0
    ) {
      const completedAt = Date.now();
      match.status = 'completed';
      match.completedAt = completedAt;
      match.autoReturnAt = completedAt + MATCH_AUTO_RETURN_MS;
      this.finalizeSharedSquadTime(match, completedAt);
      victorySnapshot = this.toSnapshot(match);
    }

    return {
      matchId,
      snapshot: this.toSnapshot(match),
      victorySnapshot,
      cleanedUp: false,
    };
  }

  /**
   * Maze Royale: once the first player escapes, stragglers get a fixed window. Called lazily by the
   * network layer; returns a final snapshot for every match that just ended this way.
   */
  expireFinishDeadlines(now = Date.now()): MatchRoomSnapshot[] {
    const ended: MatchRoomSnapshot[] = [];
    for (const match of this.matches.values()) {
      if (
        match.status === 'playing' &&
        match.rules.royale &&
        match.finishDeadlineAt !== undefined &&
        now >= match.finishDeadlineAt
      ) {
        match.status = 'completed';
        match.completedAt = now;
        match.autoReturnAt = now + MATCH_AUTO_RETURN_MS;
        this.finalizeSharedSquadTime(match, now);
        ended.push(this.toSnapshot(match));
      }
    }
    return ended;
  }

  /**
   * Returns completed rooms to their waiting squad-room state once the post-win
   * celebration timeout has elapsed. Called by the network tick for all players
   * at once; safe to call repeatedly.
   */
  expireAutoReturns(now = Date.now()): MatchRoomSnapshot[] {
    const returned: MatchRoomSnapshot[] = [];
    for (const match of this.matches.values()) {
      if (
        match.status !== 'completed' ||
        match.autoReturnAt === undefined ||
        now < match.autoReturnAt
      ) {
        continue;
      }
      for (const [id, p] of match.players) {
        if (!p.connected) match.players.delete(id);
      }
      if (!match.players.has(match.hostId)) {
        const nextHost = Array.from(match.players.values()).find((p) => p.connected);
        if (nextHost) match.hostId = nextHost.id;
      }
      if (match.players.size === 0) {
        this.cleanupMatch(match.matchId);
        continue;
      }
      this.resetForNextRun(match);
      returned.push(this.toSnapshot(match));
    }
    return returned;
  }

  cleanupMatch(matchId: string): void {
    const match = this.matches.get(matchId);
    if (!match) return;
    if (match.roomCode) {
      this.roomCodeToMatch.delete(match.roomCode);
    }
    for (const pId of match.players.keys()) {
      this.playerToMatch.delete(pId);
    }
    match.players.clear();
    this.matches.delete(matchId);
  }

  getMatchIdForPlayer(playerId: string): string | undefined {
    return this.playerToMatch.get(playerId);
  }

  private getMatchForPlayer(playerId: string): InternalMatch | undefined {
    const matchId = this.playerToMatch.get(playerId);
    if (!matchId) return undefined;
    return this.matches.get(matchId);
  }

  getMatchSnapshot(matchId: string): MatchRoomSnapshot | undefined {
    const match = this.matches.get(matchId);
    return match ? this.toSnapshot(match) : undefined;
  }

  /**
   * Server-derived facts for a player report. The reporter and target must both
   * be in the same active room; names and profile ids never come from the
   * reporting client. Socket ids and IP addresses are intentionally not returned.
   */
  getReportContext(
    reporterId: string,
    targetPlayerId: unknown,
  ): ActionAck<{
    matchId: string;
    roomCode?: string;
    reporter: { profileId?: string; displayName: string };
    target: { profileId?: string; displayName: string };
  }> {
    const match = this.getMatchForPlayer(reporterId);
    if (!match) {
      return { ok: false, error: 'You are not in an active room.', code: 'NOT_IN_MATCH' };
    }
    if (typeof targetPlayerId !== 'string' || !targetPlayerId.trim()) {
      return { ok: false, error: 'Select a player to report.', code: 'BAD_PAYLOAD' };
    }
    if (targetPlayerId === reporterId) {
      return { ok: false, error: 'You cannot report yourself.', code: 'INVALID_TARGET' };
    }
    const reporter = match.players.get(reporterId);
    const target = match.players.get(targetPlayerId);
    if (!reporter) {
      return { ok: false, error: 'You are not in an active room.', code: 'NOT_IN_MATCH' };
    }
    if (!target) {
      return {
        ok: false,
        error: 'That player is no longer in this room.',
        code: 'PLAYER_NOT_FOUND',
      };
    }
    return {
      ok: true,
      data: {
        matchId: match.matchId,
        roomCode: match.roomCode,
        reporter: { profileId: reporter.profileId, displayName: reporter.displayName },
        target: { profileId: target.profileId, displayName: target.displayName },
      },
    };
  }

  getActiveMatchCount(): number {
    return this.matches.size;
  }
}
