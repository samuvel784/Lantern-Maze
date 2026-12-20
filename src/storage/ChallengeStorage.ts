import type { StorageLike } from './ProfileStorage.ts';

export const WEEKLY_STORAGE_KEY = 'labyrinth_weekly_challenge_v1';

export interface WeeklyChallengeRecord {
  lastWeekKey: string | null;
  /** Consecutive ISO weeks the player completed the Weekly Challenge. */
  streak: number;
  bestMs: number | null;
}

export const EMPTY_WEEKLY_RECORD: WeeklyChallengeRecord = {
  lastWeekKey: null,
  streak: 0,
  bestMs: null,
};

function getDefaultStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function parseWeekKey(key: string): { year: number; week: number } | null {
  const match = /^(\d{4})-W(\d{2})$/.exec(key);
  if (!match) return null;
  const year = Number(match[1]);
  const week = Number(match[2]);
  if (week < 1 || week > 53) return null;
  return { year, week };
}

/** UTC midnight of the Monday that starts an ISO week. */
export function weekKeyStartMs(key: string): number | null {
  const parsed = parseWeekKey(key);
  if (!parsed) return null;
  // ISO week 1 is the week containing January 4.
  const jan4 = Date.UTC(parsed.year, 0, 4);
  const jan4Day = new Date(jan4).getUTCDay() || 7; // Monday = 1 ... Sunday = 7
  const week1Monday = jan4 - (jan4Day - 1) * 86400000;
  return week1Monday + (parsed.week - 1) * 7 * 86400000;
}

/** Weekly maze ids look like `weekly_2026W50`; turn one back into `2026-W50`. */
export function weeklyWeekKeyFromMazeId(mazeId: string): string | null {
  const match = /^weekly_(\d{4})W(\d{2})$/.exec(mazeId);
  return match ? `${match[1]}-W${match[2]}` : null;
}

export function isPreviousIsoWeek(previous: string | null, current: string): boolean {
  if (!previous) return false;
  const prevStart = weekKeyStartMs(previous);
  const curStart = weekKeyStartMs(current);
  if (prevStart === null || curStart === null) return false;
  return curStart - prevStart === 7 * 86400000;
}

/** Validates untrusted weekly-challenge records (backups, old localStorage). */
export function sanitizeWeeklyChallenge(raw: unknown): WeeklyChallengeRecord {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...EMPTY_WEEKLY_RECORD };
  }
  const parsed = raw as Partial<WeeklyChallengeRecord>;
  const lastWeekKey =
    typeof parsed.lastWeekKey === 'string' && parseWeekKey(parsed.lastWeekKey) !== null
      ? parsed.lastWeekKey
      : null;
  return {
    lastWeekKey,
    streak:
      typeof parsed.streak === 'number' && Number.isFinite(parsed.streak)
        ? Math.max(0, Math.floor(parsed.streak))
        : 0,
    bestMs:
      typeof parsed.bestMs === 'number' && Number.isFinite(parsed.bestMs) && parsed.bestMs > 0
        ? Math.round(parsed.bestMs)
        : null,
  };
}

export function loadWeeklyChallenge(storage?: StorageLike | null): WeeklyChallengeRecord {
  const store = storage === undefined ? getDefaultStorage() : storage;
  if (!store) return { ...EMPTY_WEEKLY_RECORD };
  try {
    const raw = store.getItem(WEEKLY_STORAGE_KEY);
    if (!raw) return { ...EMPTY_WEEKLY_RECORD };
    return sanitizeWeeklyChallenge(JSON.parse(raw));
  } catch {
    return { ...EMPTY_WEEKLY_RECORD };
  }
}

export function saveWeeklyChallenge(
  record: WeeklyChallengeRecord,
  storage?: StorageLike | null,
): void {
  const store = storage === undefined ? getDefaultStorage() : storage;
  try {
    store?.setItem(WEEKLY_STORAGE_KEY, JSON.stringify(sanitizeWeeklyChallenge(record)));
  } catch {
    // Ignore storage quota/restriction errors.
  }
}

/** Pure update so the streak logic is easy to test. */
export function applyWeeklyCompletion(
  record: WeeklyChallengeRecord,
  weekKey: string,
  elapsedMs: number,
): { record: WeeklyChallengeRecord; improved: boolean; isNewWeek: boolean } {
  if (parseWeekKey(weekKey) === null) {
    return { record, improved: false, isNewWeek: false };
  }
  const safeMs =
    Number.isFinite(elapsedMs) && elapsedMs > 0 ? Math.round(elapsedMs) : null;
  const isNewWeek = record.lastWeekKey !== weekKey;
  const streak = isNewWeek
    ? isPreviousIsoWeek(record.lastWeekKey, weekKey)
      ? record.streak + 1
      : 1
    : Math.max(1, record.streak);
  const bestMs =
    safeMs === null
      ? record.bestMs
      : record.bestMs === null
        ? safeMs
        : Math.min(record.bestMs, safeMs);
  const improved = safeMs !== null && (record.bestMs === null || safeMs < record.bestMs);
  return {
    record: { lastWeekKey: weekKey, streak, bestMs },
    improved,
    isNewWeek,
  };
}

export function recordWeeklyCompletion(
  weekKey: string,
  elapsedMs: number,
  storage?: StorageLike | null,
): { record: WeeklyChallengeRecord; improved: boolean; isNewWeek: boolean } {
  const result = applyWeeklyCompletion(loadWeeklyChallenge(storage), weekKey, elapsedMs);
  saveWeeklyChallenge(result.record, storage);
  return result;
}

const PROCEDURAL_COMPLETIONS_KEY = 'labyrinth_procedural_completions_v1';

/** Locally remembered Daily / Weekly / Endless maze ids the player has finished. */
export function loadProceduralCompletions(storage?: StorageLike | null): string[] {
  const store = storage === undefined ? getDefaultStorage() : storage;
  if (!store) return [];
  try {
    const raw = store.getItem(PROCEDURAL_COMPLETIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return Array.from(
      new Set(parsed.filter((id): id is string => typeof id === 'string' && id.length > 0)),
    );
  } catch {
    return [];
  }
}

export function recordProceduralCompletion(
  mazeId: string,
  storage?: StorageLike | null,
): string[] {
  const current = loadProceduralCompletions(storage);
  if (current.includes(mazeId)) return current;
  const next = [...current, mazeId].slice(-400);
  const store = storage === undefined ? getDefaultStorage() : storage;
  try {
    store?.setItem(PROCEDURAL_COMPLETIONS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage restrictions.
  }
  return next;
}
