import type { StorageLike } from './ProfileStorage.ts';

/**
 * A player blocked on this device. The random local profile id (EXP-XXXXXXXX)
 * lets the block follow that player between rooms; the display name is kept as
 * a fallback for older clients or players who joined without a profile id.
 */
export interface BlockedPlayerEntry {
  profileId?: string;
  displayName: string;
  blockedAt: number;
}

export const BLOCKED_PLAYERS_STORAGE_KEY = 'labyrinth_blocked_players_v1';
export const MAX_BLOCKED_PLAYERS = 100;
const PROFILE_ID_PATTERN = /^EXP-[A-Z0-9]{4,16}$/;

function getDefaultStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function normalizeBlockedName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F-\u009F<>]/g, '')
    .normalize('NFKC')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
}

function normalizeBlockedProfileId(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().toUpperCase();
  return PROFILE_ID_PATTERN.test(trimmed) ? trimmed : undefined;
}

function normalizeKeyPart(raw: string): string {
  return normalizeBlockedName(raw).toLocaleLowerCase('en-US');
}

/** Stable list key: profile id when known, otherwise the normalised name. */
export function blockedEntryKey(entry: Pick<BlockedPlayerEntry, 'profileId' | 'displayName'>): string {
  const profileId = normalizeBlockedProfileId(entry.profileId);
  if (profileId) return `id:${profileId}`;
  return `name:${normalizeKeyPart(entry.displayName)}`;
}

export function loadBlockedPlayers(
  storage: StorageLike | null = getDefaultStorage(),
): BlockedPlayerEntry[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(BLOCKED_PLAYERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const byKey = new Map<string, BlockedPlayerEntry>();
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const record = item as Partial<BlockedPlayerEntry>;
      const displayName = normalizeBlockedName(record.displayName);
      const profileId = normalizeBlockedProfileId(record.profileId);
      if (!profileId && !displayName) continue;
      const entry: BlockedPlayerEntry = {
        ...(profileId ? { profileId } : {}),
        displayName: displayName || 'Blocked explorer',
        blockedAt:
          typeof record.blockedAt === 'number' && Number.isFinite(record.blockedAt)
            ? record.blockedAt
            : 0,
      };
      byKey.set(blockedEntryKey(entry), entry);
    }
    return Array.from(byKey.values())
      .sort((a, b) => a.blockedAt - b.blockedAt)
      .slice(-MAX_BLOCKED_PLAYERS);
  } catch {
    return [];
  }
}

export function saveBlockedPlayers(
  entries: BlockedPlayerEntry[],
  storage: StorageLike | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(
      BLOCKED_PLAYERS_STORAGE_KEY,
      JSON.stringify(entries.slice(-MAX_BLOCKED_PLAYERS)),
    );
  } catch {
    // Storage unavailable or full: the block list still applies for this session.
  }
}

/**
 * True when `target` matches any blocked entry on this device.
 * - If both sides have a profile id, only the ids are compared (so a different
 *   player who copies a blocked name is not hidden).
 * - Otherwise the display name is compared case-insensitively.
 * - Your own profile id / name is never treated as blocked.
 */
export function isBlockedPlayer(
  entries: readonly BlockedPlayerEntry[],
  target: { profileId?: string; displayName?: string },
  options: { selfProfileId?: string } = {},
): boolean {
  const targetId = normalizeBlockedProfileId(target.profileId);
  const selfId = normalizeBlockedProfileId(options.selfProfileId);
  if (targetId && selfId && targetId === selfId) return false;
  const targetName = normalizeKeyPart(target.displayName ?? '');
  for (const entry of entries) {
    const entryId = normalizeBlockedProfileId(entry.profileId);
    if (entryId && targetId) {
      if (entryId === targetId) return true;
      continue;
    }
    if (targetName && targetName === normalizeKeyPart(entry.displayName)) return true;
  }
  return false;
}

/** Ids (socket/player ids) of room players hidden by the local block list. */
export function getBlockedPlayerIds(
  players: readonly { id: string; profileId?: string; displayName: string }[],
  entries: readonly BlockedPlayerEntry[],
  selfProfileId?: string,
): string[] {
  const blocked: string[] = [];
  for (const player of players) {
    if (isBlockedPlayer(entries, player, { selfProfileId })) blocked.push(player.id);
  }
  return blocked;
}

export function addBlockedPlayer(
  entries: readonly BlockedPlayerEntry[],
  target: { profileId?: string; displayName: string },
  now: number = Date.now(),
): BlockedPlayerEntry[] {
  const displayName = normalizeBlockedName(target.displayName) || 'Blocked explorer';
  const profileId = normalizeBlockedProfileId(target.profileId);
  const next: BlockedPlayerEntry = {
    ...(profileId ? { profileId } : {}),
    displayName,
    blockedAt: now,
  };
  const nextKey = blockedEntryKey(next);
  const nextName = normalizeKeyPart(displayName);
  const filtered = entries.filter((entry) => {
    if (blockedEntryKey(entry) === nextKey) return false;
    // A fresh profile-id block replaces an older name-only entry for the same name.
    if (profileId && !normalizeBlockedProfileId(entry.profileId)) {
      if (normalizeKeyPart(entry.displayName) === nextName) return false;
    }
    return true;
  });
  return [...filtered, next].slice(-MAX_BLOCKED_PLAYERS);
}

export function removeBlockedPlayer(
  entries: readonly BlockedPlayerEntry[],
  key: string,
): BlockedPlayerEntry[] {
  return entries.filter((entry) => blockedEntryKey(entry) !== key);
}

/** Removes every entry that currently hides `target` (id match or name fallback). */
export function removeBlockedPlayerForTarget(
  entries: readonly BlockedPlayerEntry[],
  target: { profileId?: string; displayName?: string },
): BlockedPlayerEntry[] {
  return entries.filter((entry) => !isBlockedPlayer([entry], target));
}
