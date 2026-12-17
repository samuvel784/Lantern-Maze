import { isInExitAlcove, isInStartingCourtyard } from './collision.ts';
import type {
  GridCoord,
  MatchWorldState,
  MazeDefinition,
  MazeGateDefinition,
  MazeRuleConfig,
  MedalTier,
  ParTimesMs,
  PlateOrSwitchDefinition,
  RelicDefinition,
  TimeOfDayPreset,
  WeatherType,
} from './types.ts';

export const DEFAULT_MAZE_RULES: MazeRuleConfig = {
  relicHunt: true,
  // Every maze has its own fixed sky and weather; nothing is rerolled per run.
  timeOfDay: 'preset',
  weatherOverride: 'preset',
  ghostEnabled: true,
  royale: false,
};

/** Every room, including Maze Royale, holds at most 4 players. */
export const COOP_MAX_PLAYERS = 4;
export const ROYALE_MAX_PLAYERS = 4;
/** After the first player escapes in Maze Royale, everyone else has this long to finish. */
export const ROYALE_FINISH_WINDOW_MS = 60_000;
/**
 * Time the massive starting gate takes to open. The run clock does not start
 * here: it starts when the first player actually enters the maze.
 */
export const GATE_INTRO_MS = 10_000;

export type ConcreteTimeOfDay = Exclude<TimeOfDayPreset, 'random'>;

export const RANDOM_TIME_OF_DAY_OPTIONS: readonly Exclude<TimeOfDayPreset, 'random' | 'preset'>[] = [
  'dawn',
  'morning',
  'midday',
  'afternoon',
  'sunset',
  'night',
];

export const RANDOM_WEATHER_OPTIONS: readonly WeatherType[] = [
  'clear',
  'light_mist',
  'heavy_fog',
  'rain',
  'snow',
  'dust',
  'ash',
  'storm',
];

export function pickRandomTimeOfDay(
  seed?: string,
): Exclude<TimeOfDayPreset, 'random' | 'preset'> {
  const idx = seed
    ? hashId(`${seed}:tod`) % RANDOM_TIME_OF_DAY_OPTIONS.length
    : Math.floor(Math.random() * RANDOM_TIME_OF_DAY_OPTIONS.length);
  return RANDOM_TIME_OF_DAY_OPTIONS[idx];
}

export function pickRandomWeather(seed?: string): WeatherType {
  const idx = seed
    ? hashId(`${seed}:weather`) % RANDOM_WEATHER_OPTIONS.length
    : Math.floor(Math.random() * RANDOM_WEATHER_OPTIONS.length);
  return RANDOM_WEATHER_OPTIONS[idx];
}

/**
 * The fixed sky of a maze. Uses an explicit authored value when present, otherwise
 * a stable hash of the maze id (always the same for the same maze, never rerolled).
 */
export function getMazeFixedTimeOfDay(
  maze: Pick<MazeDefinition, 'id' | 'order' | 'timeOfDay'>,
): Exclude<TimeOfDayPreset, 'random' | 'preset'> {
  if (maze.timeOfDay && maze.timeOfDay !== 'random' && maze.timeOfDay !== 'preset') {
    return maze.timeOfDay;
  }
  const idx = hashId(`fixed-tod:${maze.id}:${maze.order}`) % RANDOM_TIME_OF_DAY_OPTIONS.length;
  return RANDOM_TIME_OF_DAY_OPTIONS[idx];
}

export function resolveAtmosphere(
  maze: Pick<MazeDefinition, 'id' | 'order' | 'timeOfDay' | 'weather'>,
  rules: Pick<MazeRuleConfig, 'timeOfDay' | 'weatherOverride'>,
  seed?: string,
): { timeOfDay: Exclude<TimeOfDayPreset, 'random'>; weather: WeatherType } {
  const timeOfDay: Exclude<TimeOfDayPreset, 'random'> =
    rules.timeOfDay === 'random'
      ? pickRandomTimeOfDay(seed)
      : rules.timeOfDay === 'preset'
        ? getMazeFixedTimeOfDay(maze)
        : rules.timeOfDay;
  const weather: WeatherType =
    rules.weatherOverride === 'random'
      ? pickRandomWeather(seed)
      : rules.weatherOverride === 'preset'
        ? maze.weather
        : rules.weatherOverride;
  return { timeOfDay, weather };
}

const RELIC_TITLES = [
  'Amber Suncrest',
  'Gilded Astrolabe',
  'Verdant Seal',
  'Cobalt Compass',
];

const RELIC_COLORS = ['#fbbf24', '#38bdf8', '#34d399', '#f472b6'];

function keyOf(x: number, z: number): string {
  return `${x},${z}`;
}

function hashId(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function isInteriorWalkable(maze: MazeDefinition, x: number, z: number): boolean {
  if (x <= 0 || x >= maze.width - 1 || z <= 0 || z >= maze.height - 1) return false;
  const row = maze.layout[z];
  if (!row) return false;
  return row[x] === 0 || row[x] === 2 || row[x] === 3;
}

function bfsDistancesFromStart(
  maze: MazeDefinition,
  blockedCoordKey?: string,
): { dist: Map<string, number>; parent: Map<string, string> } {
  const start = maze.entranceGate ?? maze.spawns[0];
  const dist = new Map<string, number>([[keyOf(start.x, start.z), 0]]);
  const parent = new Map<string, string>();
  const queue: GridCoord[] = [start];
  const entranceKey = keyOf(maze.entranceGate.x, maze.entranceGate.z);
  const exitGateKey = keyOf(maze.exitGate.x, maze.exitGate.z);

  while (queue.length > 0) {
    const curr = queue.shift()!;
    const currKey = keyOf(curr.x, curr.z);
    const d = dist.get(currKey) ?? 0;

    const dirs: GridCoord[] = [
      { x: curr.x + 1, z: curr.z },
      { x: curr.x - 1, z: curr.z },
      { x: curr.x, z: curr.z + 1 },
      { x: curr.x, z: curr.z - 1 },
    ];

    for (const next of dirs) {
      const nKey = keyOf(next.x, next.z);
      if (blockedCoordKey && nKey === blockedCoordKey) continue;
      if (dist.has(nKey)) continue;

      const inInterior =
        next.x > 0 && next.x < maze.width - 1 && next.z > 0 && next.z < maze.height - 1;
      const isGate = nKey === entranceKey || nKey === exitGateKey;
      const inOutside =
        isInStartingCourtyard(maze, next.x, next.z) || isInExitAlcove(maze, next.x, next.z);

      if (!inInterior && !isGate && !inOutside) continue;

      const walkable =
        isGate || inOutside || isInteriorWalkable(maze, next.x, next.z);
      if (!walkable) continue;

      dist.set(nKey, d + 1);
      parent.set(nKey, currKey);
      queue.push(next);
    }
  }

  return { dist, parent };
}

function extractMainPathSet(maze: MazeDefinition, parent: Map<string, string>): Set<string> {
  const pathSet = new Set<string>();
  let curr: string | undefined = keyOf(maze.exit.x, maze.exit.z);
  let guard = 0;
  while (curr && guard++ < 4000) {
    pathSet.add(curr);
    curr = parent.get(curr);
  }
  return pathSet;
}

export function computeParTimesMs(maze: MazeDefinition, relicCount: number): ParTimesMs {
  const steps = Math.max(12, maze.metrics?.shortestPathSteps ?? Math.round((maze.width + maze.height) * 1.3));
  const avgDistMeters = steps * maze.cellSize;
  // Base sprint+walk pace (~5.6 m/s) plus relic branch detour allowance
  const detourFactor = relicCount > 0 ? 1 + relicCount * 0.28 : 1;
  const diffBuffer =
    maze.difficulty === 'Easy'
      ? 1.15
      : maze.difficulty === 'Medium'
        ? 1.25
        : maze.difficulty === 'Hard'
          ? 1.35
          : maze.difficulty === 'Expert'
            ? 1.45
            : 1.55;

  const goldSec = Math.max(24, Math.round((avgDistMeters / 5.4) * detourFactor * diffBuffer));
  const silverSec = Math.round(goldSec * 1.45);
  const bronzeSec = Math.round(goldSec * 2.1);

  return {
    gold: goldSec * 1000,
    silver: silverSec * 1000,
    bronze: bronzeSec * 1000,
  };
}

/**
 * Deterministically enriches any validated MazeDefinition (canonical or procedural)
 * with Key Relics, a sealed Relic Exit Gate, optional loop Shortcut Gate + Plate/Switch,
 * and Gold/Silver/Bronze par times without ever breaking shortest-path solvability.
 */
export function enrichMazeMechanics(rawMaze: MazeDefinition): MazeDefinition {
  if (rawMaze.relics && rawMaze.gates && rawMaze.parTimesMs) {
    return rawMaze;
  }

  const { dist, parent } = bfsDistancesFromStart(rawMaze);
  const mainPath = extractMainPathSet(rawMaze, parent);
  const forbidden = new Set<string>([
    keyOf(rawMaze.entranceGate.x, rawMaze.entranceGate.z),
    keyOf(rawMaze.exitGate.x, rawMaze.exitGate.z),
    keyOf(rawMaze.exit.x, rawMaze.exit.z),
    ...rawMaze.spawns.map((s) => keyOf(s.x, s.z)),
    ...(rawMaze.checkpoints ?? []).map((c) => keyOf(c.x, c.z)),
  ]);

  // Collect candidate interior corridor tiles sorted by off-path priority and spread
  interface CandidateTile {
    coord: GridCoord;
    d: number;
    deg: number;
    onMain: boolean;
  }
  const candidates: CandidateTile[] = [];

  for (let z = 1; z < rawMaze.height - 1; z++) {
    for (let x = 1; x < rawMaze.width - 1; x++) {
      if (!isInteriorWalkable(rawMaze, x, z)) continue;
      const k = keyOf(x, z);
      if (forbidden.has(k)) continue;
      const d = dist.get(k);
      if (d === undefined || d < 4) continue;

      let deg = 0;
      if (isInteriorWalkable(rawMaze, x + 1, z)) deg++;
      if (isInteriorWalkable(rawMaze, x - 1, z)) deg++;
      if (isInteriorWalkable(rawMaze, x, z + 1)) deg++;
      if (isInteriorWalkable(rawMaze, x, z - 1)) deg++;

      candidates.push({
        coord: { x, z },
        d,
        deg,
        onMain: mainPath.has(k),
      });
    }
  }

  // Prefer off-path dead-ends (deg === 1), then off-path corridors, then well-spaced tiles
  candidates.sort((a, b) => {
    const scoreA = (a.onMain ? 0 : 100) + (a.deg === 1 ? 45 : 0) + a.d * 0.4;
    const scoreB = (b.onMain ? 0 : 100) + (b.deg === 1 ? 45 : 0) + b.d * 0.4;
    if (scoreB !== scoreA) return scoreB - scoreA;
    return a.coord.x + a.coord.z - (b.coord.x + b.coord.z);
  });

  const desiredRelics =
    rawMaze.difficulty === 'Easy' || rawMaze.width <= 15
      ? 2
      : rawMaze.difficulty === 'Medium'
        ? 2
        : 3;

  const relics: RelicDefinition[] = [];
  const chosenKeys = new Set<string>();
  const minSpacing = Math.max(4, Math.floor(Math.min(rawMaze.width, rawMaze.height) * 0.24));

  for (const cand of candidates) {
    if (relics.length >= desiredRelics) break;
    const tooClose = relics.some(
      (r) =>
        Math.abs(r.coord.x - cand.coord.x) + Math.abs(r.coord.z - cand.coord.z) < minSpacing,
    );
    if (tooClose) continue;
    const idx = relics.length;
    const seedShift = (hashId(rawMaze.id) + idx) % RELIC_TITLES.length;
    relics.push({
      id: `relic_${idx + 1}`,
      label: RELIC_TITLES[seedShift],
      coord: cand.coord,
      color: RELIC_COLORS[idx % RELIC_COLORS.length],
    });
    chosenKeys.add(keyOf(cand.coord.x, cand.coord.z));
  }

  // Fallback if tight spacing yielded fewer than desired
  if (relics.length < desiredRelics) {
    for (const cand of candidates) {
      if (relics.length >= desiredRelics) break;
      const k = keyOf(cand.coord.x, cand.coord.z);
      if (chosenKeys.has(k)) continue;
      const idx = relics.length;
      const seedShift = (hashId(rawMaze.id) + idx) % RELIC_TITLES.length;
      relics.push({
        id: `relic_${idx + 1}`,
        label: RELIC_TITLES[seedShift],
        coord: cand.coord,
        color: RELIC_COLORS[idx % RELIC_COLORS.length],
      });
      chosenKeys.add(k);
    }
  }

  // Always add the Relic Exit Seal gate at exitGate
  const gates: MazeGateDefinition[] = [
    {
      id: 'gate_exit_seal',
      kind: 'relic_exit',
      coord: { ...rawMaze.exitGate },
      label: 'Sanctuary Exit Seal',
      requiredRelics: relics.length,
    },
  ];
  const plates: PlateOrSwitchDefinition[] = [];

  // Look for a safe loop corridor tile (deg === 2 opposite walls, not blocking exit or any relic)
  // so blocking that shortcut gate NEVER softlocks solo or multiplayer progression.
  const exitKey = keyOf(rawMaze.exit.x, rawMaze.exit.z);
  for (const cand of candidates) {
    const k = keyOf(cand.coord.x, cand.coord.z);
    if (chosenKeys.has(k) || cand.deg !== 2) continue;
    const { x, z } = cand.coord;
    const horizCorridor =
      isInteriorWalkable(rawMaze, x - 1, z) &&
      isInteriorWalkable(rawMaze, x + 1, z) &&
      !isInteriorWalkable(rawMaze, x, z - 1) &&
      !isInteriorWalkable(rawMaze, x, z + 1);
    const vertCorridor =
      isInteriorWalkable(rawMaze, x, z - 1) &&
      isInteriorWalkable(rawMaze, x, z + 1) &&
      !isInteriorWalkable(rawMaze, x - 1, z) &&
      !isInteriorWalkable(rawMaze, x + 1, z);

    if (!horizCorridor && !vertCorridor) continue;

    // Verify blocking k still allows reaching exit and every relic from entrance
    const testBfs = bfsDistancesFromStart(rawMaze, k);
    if (!testBfs.dist.has(exitKey)) continue;
    if (relics.some((r) => !testBfs.dist.has(keyOf(r.coord.x, r.coord.z)))) continue;

    // Find nearby accessible plate & switch coordinates from testBfs (not at k or relic)
    const nearbyWalkables = candidates
      .filter((other) => {
        const okKey = keyOf(other.coord.x, other.coord.z);
        if (okKey === k || chosenKeys.has(okKey)) return false;
        if (!testBfs.dist.has(okKey)) return false;
        const manhattan =
          Math.abs(other.coord.x - x) + Math.abs(other.coord.z - z);
        return manhattan >= 2 && manhattan <= 6;
      })
      .sort(
        (a, b) =>
          Math.abs(a.coord.x - x) +
          Math.abs(a.coord.z - z) -
          (Math.abs(b.coord.x - x) + Math.abs(b.coord.z - z)),
      );

    if (nearbyWalkables.length >= 1) {
      const gateId = 'gate_shortcut_1';
      gates.push({
        id: gateId,
        kind: 'plate_shortcut',
        coord: cand.coord,
        label: 'East Vault Shortcut',
      });

      const plateCoord = nearbyWalkables[0].coord;
      plates.push({
        id: 'plate_1',
        kind: 'plate',
        coord: plateCoord,
        targetGateId: gateId,
        latchSeconds: 18,
        label: 'Stone Pressure Plate',
      });

      if (nearbyWalkables.length >= 2) {
        plates.push({
          id: 'switch_1',
          kind: 'switch',
          coord: nearbyWalkables[1].coord,
          targetGateId: gateId,
          latchSeconds: 24,
          label: 'Vault Wall Lever',
        });
      }
      break;
    }
  }

  return {
    ...rawMaze,
    relics,
    plates,
    gates,
    parTimesMs: computeParTimesMs(rawMaze, relics.length),
  };
}

export function createInitialWorldState(
  maze: MazeDefinition,
  rules: MazeRuleConfig,
): MatchWorldState {
  const requiredRelics = maze.relics?.length ?? 0;
  return {
    collectedRelicIds: [],
    relicCollectors: {},
    activePlateIds: [],
    activeSwitchIds: [],
    openGateIds: [],
    exitUnlocked: !rules.relicHunt || requiredRelics === 0,
    markers: [],
    pings: [],
  };
}

/**
 * Returns the Set of `"gx,gz"` gate coordinates that are currently solid/closed.
 */
export function buildClosedGateCoordSet(
  maze: MazeDefinition,
  worldState: MatchWorldState | undefined,
  relicHuntEnabled: boolean,
  /** Optional reusable set, so per-frame callers do not allocate. */
  target?: Set<string>,
): Set<string> {
  const closed = target ?? new Set<string>();
  closed.clear();
  const gates = maze.gates ?? [];
  const openSet = new Set(worldState?.openGateIds ?? []);
  const exitUnlocked = worldState?.exitUnlocked ?? !relicHuntEnabled;

  for (const gate of gates) {
    if (gate.kind === 'relic_exit') {
      if (relicHuntEnabled && !exitUnlocked) {
        closed.add(keyOf(gate.coord.x, gate.coord.z));
      }
    } else if (!openSet.has(gate.id)) {
      closed.add(keyOf(gate.coord.x, gate.coord.z));
    }
  }

  return closed;
}

/**
 * Relics that may be built into the 3D scene for this run. When Relic Hunt is
 * off, no relic objects (pedestals, cores or rings) may be created at all.
 */
export function getRelicsForRendering(
  maze: MazeDefinition,
  relicHuntEnabled: boolean,
): readonly RelicDefinition[] {
  return relicHuntEnabled && maze.relics ? maze.relics : [];
}

/**
 * Gates that may be built into the 3D scene for this run. The relic-sealed exit
 * gate is part of Relic Hunt and is never spawned when the rule is off.
 */
export function getGatesForRendering(
  maze: MazeDefinition,
  relicHuntEnabled: boolean,
): MazeGateDefinition[] {
  return (maze.gates ?? []).filter(
    (gate) => gate.kind !== 'relic_exit' || relicHuntEnabled,
  );
}

export function evaluateMedal(elapsedMs: number, parTimes?: ParTimesMs): MedalTier {
  if (!parTimes || elapsedMs <= 0) return 'none';
  if (elapsedMs <= parTimes.gold) return 'gold';
  if (elapsedMs <= parTimes.silver) return 'silver';
  if (elapsedMs <= parTimes.bronze) return 'bronze';
  return 'none';
}

export function formatStopwatch(ms: number): string {
  const clamped = Math.max(0, ms);
  const totalSec = Math.floor(clamped / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const tenths = Math.floor((clamped % 1000) / 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function formatSplitDelta(deltaMs: number): string {
  const sign = deltaMs <= 0 ? '-' : '+';
  const absSec = Math.abs(deltaMs) / 1000;
  return `${sign}${absSec.toFixed(1)}s`;
}
