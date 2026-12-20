import { CATALOG_MAZES, getMazeById } from '../../shared/mazeData/index.ts';
import { sanitizeDisplayName } from '../../shared/validation.ts';

import { DEFAULT_CHARACTER_ID, sanitizeCharacterId, type CharacterId } from '../../shared/characters.ts';

export interface LocalProfile {
  playerId: string;
  displayName: string;
  colorIndex: number;
  characterId: CharacterId;
  matchesCompleted: number;
  mapsCompleted: string[];
  personalBests: Record<string, number>;
  createdAt: number;
  updatedAt: number;
}

export const PROFILE_STORAGE_KEY = 'labyrinth_brass_stone_profile_v1';

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem?: (key: string) => void;
}

function getDefaultStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function generateLocalPlayerId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `EXP-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  }
  const part = Math.random().toString(36).slice(2, 10).toUpperCase();
  return `EXP-${part.padEnd(8, '0')}`;
}

export function createDefaultProfile(initialName = 'Explorer'): LocalProfile {
  const checked = sanitizeDisplayName(initialName);
  const now = Date.now();
  return {
    playerId: generateLocalPlayerId(),
    displayName: checked.valid ? checked.value : 'Explorer',
    colorIndex: 0,
    characterId: DEFAULT_CHARACTER_ID,
    matchesCompleted: 0,
    mapsCompleted: [],
    personalBests: {},
    createdAt: now,
    updatedAt: now,
  };
}

export function loadProfile(
  storage: StorageLike | null = getDefaultStorage(),
  fallbackName = '',
): LocalProfile {
  const defaultName = fallbackName.trim().length >= 2 ? fallbackName.trim() : 'Explorer';
  if (!storage) {
    return createDefaultProfile(defaultName);
  }
  try {
    const raw = storage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) {
      const fresh = createDefaultProfile(defaultName);
      saveProfile(fresh, storage);
      return fresh;
    }
    const parsed = JSON.parse(raw) as Partial<LocalProfile>;
    if (!parsed || typeof parsed !== 'object') {
      const fresh = createDefaultProfile(defaultName);
      saveProfile(fresh, storage);
      return fresh;
    }

    const nameCheck = sanitizeDisplayName(parsed.displayName ?? defaultName);
    const validIds = new Set(CATALOG_MAZES.map((m) => m.id));

    const mapsCompleted = Array.isArray(parsed.mapsCompleted)
      ? Array.from(
          new Set(
            parsed.mapsCompleted.filter((id): id is string => typeof id === 'string' && validIds.has(id)),
          ),
        )
      : [];

    const personalBests: Record<string, number> = {};
    if (parsed.personalBests && typeof parsed.personalBests === 'object') {
      for (const [k, v] of Object.entries(parsed.personalBests)) {
        if (validIds.has(k) && typeof v === 'number' && Number.isFinite(v) && v > 0) {
          personalBests[k] = Math.round(v);
        }
      }
    }

    const playerId =
      typeof parsed.playerId === 'string' && /^EXP-[A-Z0-9]{4,16}$/.test(parsed.playerId)
        ? parsed.playerId
        : generateLocalPlayerId();

    const colorIndex =
      typeof parsed.colorIndex === 'number' && Number.isInteger(parsed.colorIndex)
        ? Math.max(0, Math.min(7, parsed.colorIndex))
        : 0;

    const matchesCompleted =
      typeof parsed.matchesCompleted === 'number' &&
      Number.isInteger(parsed.matchesCompleted) &&
      parsed.matchesCompleted >= 0
        ? parsed.matchesCompleted
        : 0;

    return {
      playerId,
      displayName: nameCheck.valid ? nameCheck.value : defaultName,
      colorIndex,
      characterId: sanitizeCharacterId(parsed.characterId),
      matchesCompleted: Math.max(matchesCompleted, mapsCompleted.length),
      mapsCompleted,
      personalBests,
      createdAt:
        typeof parsed.createdAt === 'number' && Number.isFinite(parsed.createdAt)
          ? parsed.createdAt
          : Date.now(),
      updatedAt:
        typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt)
          ? parsed.updatedAt
          : Date.now(),
    };
  } catch {
    const recovered = createDefaultProfile(defaultName);
    saveProfile(recovered, storage);
    return recovered;
  }
}

export function saveProfile(
  profile: LocalProfile,
  storage: StorageLike | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

export function updateProfileIdentity(
  profile: LocalProfile,
  displayName: string,
  colorIndex: number,
  storage: StorageLike | null = getDefaultStorage(),
  characterId?: CharacterId,
): { ok: boolean; error?: string; profile: LocalProfile } {
  const check = sanitizeDisplayName(displayName);
  if (!check.valid) {
    return { ok: false, error: check.error, profile };
  }
  const safeColor = Number.isFinite(colorIndex)
    ? Math.max(0, Math.min(7, Math.floor(colorIndex)))
    : profile.colorIndex;
  const next: LocalProfile = {
    ...profile,
    displayName: check.value,
    colorIndex: safeColor,
    characterId: characterId ? sanitizeCharacterId(characterId) : profile.characterId,
    updatedAt: Date.now(),
  };
  saveProfile(next, storage);
  return { ok: true, profile: next };
}

export function recordProfileMatchCompletion(
  profile: LocalProfile,
  mazeId: string,
  elapsedMs: number,
  storage: StorageLike | null = getDefaultStorage(),
  options: { recordPersonalBest?: boolean } = {},
): { profile: LocalProfile; isNewBest: boolean; previousBestMs?: number } {
  if (!getMazeById(mazeId) || !Number.isFinite(elapsedMs) || elapsedMs <= 0) {
    return { profile, isNewBest: false };
  }

  const rounded = Math.round(elapsedMs);
  const previousBestMs = profile.personalBests[mazeId];
  // Co-op runs share one squad clock, so a carried player's time is not a
  // personal best; the completion still counts.
  const allowBest = options.recordPersonalBest !== false;
  const isNewBest = allowBest && (previousBestMs === undefined || rounded < previousBestMs);
  const mapsCompleted = profile.mapsCompleted.includes(mazeId)
    ? profile.mapsCompleted
    : [...profile.mapsCompleted, mazeId];

  const next: LocalProfile = {
    ...profile,
    matchesCompleted: profile.matchesCompleted + 1,
    mapsCompleted,
    personalBests: isNewBest
      ? {
          ...profile.personalBests,
          [mazeId]: rounded,
        }
      : profile.personalBests,
    updatedAt: Date.now(),
  };
  saveProfile(next, storage);
  return { profile: next, isNewBest, previousBestMs: isNewBest ? previousBestMs : undefined };
}

export function resetProfileStats(
  profile: LocalProfile,
  storage: StorageLike | null = getDefaultStorage(),
): LocalProfile {
  const next: LocalProfile = {
    ...profile,
    matchesCompleted: 0,
    mapsCompleted: [],
    personalBests: {},
    updatedAt: Date.now(),
  };
  saveProfile(next, storage);
  return next;
}
