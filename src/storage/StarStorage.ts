import { getMazeById } from '../../shared/mazeData/index.ts';
import type { MazeDefinition, ParTimesMs } from '../../shared/types.ts';
import type { StorageLike } from './ProfileStorage.ts';

/**
 * Per-maze star ratings (1-3), stored locally alongside campaign progress.
 *
 * Original rule:
 * 1 star  = escape the maze
 * +1 star = beat the par time (the maze's published gold par time)
 * +1 star = collect every relic, only when the maze contains at least one relic
 *
 * A relic-less maze therefore has a 2-star maximum; a maze with relics has 3.
 */
export type StarCount = 1 | 2 | 3;
export type StarMap = Record<string, StarCount>;

export const STAR_STORAGE_KEY = 'labyrinth_brass_stone_stars_v1';
export const MAX_STARS_PER_MAZE = 3;

/** Maximum stars a maze can award: 3 when it contains a relic, otherwise 2. */
export function maxStarsForMaze(relicTotal: number): 2 | 3 {
  return relicTotal > 0 ? 3 : 2;
}

/**
 * Relic count that actually affects a maze's star rating. Story levels only
 * run their relic rule once the level tier enables it.
 */
export function activeRelicTotalForMaze(maze: MazeDefinition): number {
  const relics = maze.relics?.length ?? 0;
  if (maze.story && !maze.story.rules.marble) return 0;
  return relics;
}

export function maxStarsForMazeDefinition(maze: MazeDefinition): 2 | 3 {
  return maxStarsForMaze(activeRelicTotalForMaze(maze));
}

function getDefaultStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Stars earned by a single completed run.
 *
 * 1 for escaping, +1 for finishing at or under the maze's par time (gold),
 * and +1 for collecting every relic when the maze has at least one relic.
 * `relicTotal` 0 means the maze has no relic, so its maximum is 2 stars.
 */
export function starCountForRun(
  elapsedMs: number,
  parTimes?: ParTimesMs,
  relicTotal = 0,
  relicCollected = 0,
): 0 | StarCount {
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 0;
  let stars = 1;
  if (parTimes && Number.isFinite(parTimes.gold) && elapsedMs <= parTimes.gold) {
    stars += 1;
  }
  const safeTotal = Number.isFinite(relicTotal) ? Math.max(0, Math.floor(relicTotal)) : 0;
  const safeCollected = Number.isFinite(relicCollected) ? Math.max(0, Math.floor(relicCollected)) : 0;
  if (safeTotal > 0 && safeCollected >= safeTotal) {
    stars += 1;
  }
  return Math.min(stars, maxStarsForMaze(safeTotal)) as StarCount;
}

export function sanitizeStarCount(value: unknown): StarCount | null {
  if (value === 1 || value === 2 || value === 3) return value;
  return null;
}

export function sanitizeStarMap(raw: unknown): StarMap {
  const result: StarMap = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return result;
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    const maze = getMazeById(id);
    if (!maze) continue;
    const count = sanitizeStarCount(value);
    if (count) {
      // Older builds could store 3 stars on relic-less levels; clamp to the
      // maximum the maze itself can award.
      result[id] = Math.min(count, maxStarsForMazeDefinition(maze)) as StarCount;
    }
  }
  return result;
}

export function loadStars(storage: StorageLike | null = getDefaultStorage()): StarMap {
  if (!storage) return {};
  try {
    const raw = storage.getItem(STAR_STORAGE_KEY);
    if (!raw) return {};
    return sanitizeStarMap(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function saveStars(
  stars: StarMap,
  storage: StorageLike | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(STAR_STORAGE_KEY, JSON.stringify(sanitizeStarMap(stars)));
  } catch {
    // Ignore storage quota errors.
  }
}

export interface RecordStarsResult {
  stars: StarMap;
  /** Stars earned by this run (0 if the run was not recorded). */
  earned: 0 | StarCount;
  /** Best star rating before this run. */
  previousBest: 0 | StarCount;
  improved: boolean;
}

/**
 * Records the stars from a finished run, keeping the best rating per maze.
 * Unknown/procedural maze ids are ignored (no local star record is created).
 */
export interface RecordStarsOptions {
  /** Overrides the maze's stored par times (unit tests). */
  parTimesOverride?: ParTimesMs;
  /** Relics present in the maze; defaults to the maze definition. */
  relicTotal?: number;
  /** Relics collected during this run. */
  relicCollected?: number;
}

export function recordStars(
  stars: StarMap,
  mazeId: string,
  elapsedMs: number,
  storage: StorageLike | null = getDefaultStorage(),
  options: RecordStarsOptions = {},
): RecordStarsResult {
  const maze = getMazeById(mazeId);
  const relicTotal = options.relicTotal ?? (maze ? activeRelicTotalForMaze(maze) : 0);
  const relicCollected = options.relicCollected ?? 0;
  const earned = maze
    ? starCountForRun(
        elapsedMs,
        options.parTimesOverride ?? maze.parTimesMs,
        relicTotal,
        relicCollected,
      )
    : 0;
  const previousBest = stars[mazeId] ?? 0;
  if (!maze || earned === 0 || earned <= previousBest) {
    return { stars, earned, previousBest, improved: false };
  }
  const next: StarMap = { ...stars, [mazeId]: earned };
  saveStars(next, storage);
  return { stars: next, earned, previousBest, improved: true };
}

export function starsForMaze(stars: StarMap, mazeId: string): 0 | StarCount {
  return stars[mazeId] ?? 0;
}

export function totalStars(stars: StarMap): number {
  return Object.values(stars).reduce((sum, count) => sum + count, 0);
}

export function resetStars(storage: StorageLike | null = getDefaultStorage()): StarMap {
  saveStars({}, storage);
  return {};
}
