import {
  CAMPAIGN_STORAGE_KEY,
  loadCampaignProgress,
  type CampaignProgress,
} from './CampaignStorage.ts';
import {
  PROFILE_STORAGE_KEY,
  loadProfile,
  type LocalProfile,
  type StorageLike,
} from './ProfileStorage.ts';
import {
  SETTINGS_STORAGE_KEY,
  loadSettings,
  type PlayerSettings,
} from './SettingsStorage.ts';
import {
  WEEKLY_STORAGE_KEY,
  loadWeeklyChallenge,
  sanitizeWeeklyChallenge,
  type WeeklyChallengeRecord,
} from './ChallengeStorage.ts';
import {
  STAR_STORAGE_KEY,
  loadStars,
  sanitizeStarMap,
  type StarMap,
} from './StarStorage.ts';
import { computeUnlocks, sanitizeEquippedLanternColor } from './UnlockStorage.ts';

export const BACKUP_FORMAT = 'lantern-maze-backup';
export const BACKUP_VERSION = 1;
/** Hard cap for imported text: a backup is small, anything larger is rejected. */
export const MAX_BACKUP_CHARS = 200_000;

export interface ProgressBackup {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  exportedAt: number;
  profile: LocalProfile;
  campaign: CampaignProgress;
  settings: PlayerSettings;
  /** Optional on older v1 files; when missing the caller keeps local stars. */
  stars?: StarMap;
  /** Optional on older v1 files; weekly streak/best used by weekly badges. */
  weeklyChallenge?: WeeklyChallengeRecord;
}

export interface RestoredProgress {
  profile: LocalProfile;
  campaign: CampaignProgress;
  settings: PlayerSettings;
  stars: StarMap;
  /** False for older v1 backups without a star map, so the caller keeps local stars. */
  hadStars: boolean;
  /** Absent on older backups so restoring one does not wipe a local streak. */
  weeklyChallenge?: WeeklyChallengeRecord;
}

function createMemoryStorage(): StorageLike {
  const store = new Map<string, string>();
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
    removeItem: (key) => {
      store.delete(key);
    },
  };
}

export function createBackup(
  profile: LocalProfile,
  campaign: CampaignProgress,
  settings: PlayerSettings,
  stars?: StarMap,
  weeklyChallenge: WeeklyChallengeRecord = loadWeeklyChallenge(),
): ProgressBackup {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: Date.now(),
    profile,
    campaign,
    settings,
    stars: sanitizeStarMap(stars ?? {}),
    weeklyChallenge: sanitizeWeeklyChallenge(weeklyChallenge),
  };
}

export function serializeBackup(backup: ProgressBackup): string {
  return JSON.stringify(backup, null, 2);
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(code: string): string {
  const padded =
    code.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((code.length + 3) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** Short copyable backup code (base64url of the same JSON). */
export function encodeBackupCode(backup: ProgressBackup): string {
  return toBase64Url(serializeBackup(backup));
}

function assertBackupShape(value: unknown): asserts value is ProgressBackup {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('That backup is not a valid Lantern Maze file.');
  }
  const backup = value as Partial<ProgressBackup>;
  if (backup.format !== BACKUP_FORMAT) {
    throw new Error('That file is not a Lantern Maze backup.');
  }
  if (backup.version !== BACKUP_VERSION) {
    throw new Error(
      `Unsupported backup version (${String(backup.version)}). This game reads version ${BACKUP_VERSION}.`,
    );
  }
  if (
    !backup.profile ||
    typeof backup.profile !== 'object' ||
    !backup.campaign ||
    typeof backup.campaign !== 'object' ||
    !backup.settings ||
    typeof backup.settings !== 'object'
  ) {
    throw new Error('The backup is missing its profile, campaign or settings section.');
  }
}

/** Parses either the JSON file contents or the short backup code. */
export function parseBackupInput(raw: string): ProgressBackup {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    throw new Error('Paste a backup code or choose a backup file first.');
  }
  if (raw.length > MAX_BACKUP_CHARS) {
    throw new Error('That backup is too large to be a Lantern Maze backup.');
  }
  const trimmed = raw.trim();
  let json = trimmed;
  if (!trimmed.startsWith('{')) {
    try {
      json = fromBase64Url(trimmed);
    } catch {
      throw new Error('That backup code is damaged or incomplete.');
    }
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error('That backup is not readable JSON.');
  }
  assertBackupShape(parsed);
  return parsed;
}

/**
 * Re-imports through the normal storage loaders, so every field goes through the
 * same validation/sanitization as data read from localStorage at startup.
 */
export function restoreBackup(backup: ProgressBackup): RestoredProgress {
  const memory = createMemoryStorage();
  memory.setItem(PROFILE_STORAGE_KEY, JSON.stringify(backup.profile));
  memory.setItem(CAMPAIGN_STORAGE_KEY, JSON.stringify(backup.campaign));
  memory.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(backup.settings));
  const hasStars = backup.stars !== undefined;
  if (hasStars) {
    memory.setItem(STAR_STORAGE_KEY, JSON.stringify(backup.stars));
  }
  const hasWeekly = backup.weeklyChallenge !== undefined;
  if (hasWeekly) {
    memory.setItem(WEEKLY_STORAGE_KEY, JSON.stringify(backup.weeklyChallenge));
  }

  const profile = loadProfile(memory);
  const campaign = loadCampaignProgress(memory);
  const stars = loadStars(memory);
  const weeklyChallenge = hasWeekly ? loadWeeklyChallenge(memory) : undefined;
  const restoredSettings = loadSettings(memory);
  // A backup can come from a profile that earned a tint this profile has not:
  // clamp the equipped tint against the badges the restored progress unlocks.
  const badges = computeUnlocks({
    profile,
    campaign,
    weeklyStreak: weeklyChallenge?.streak ?? 0,
  });
  const settings: PlayerSettings = {
    ...restoredSettings,
    lanternColor: sanitizeEquippedLanternColor(restoredSettings.lanternColor, badges),
  };
  return {
    profile,
    campaign,
    settings,
    stars,
    hadStars: hasStars,
    ...(weeklyChallenge ? { weeklyChallenge } : {}),
  };
}

/** One call for the UI: parse untrusted input, sanitize it, return safe progress. */
export function importBackup(raw: string): RestoredProgress {
  return restoreBackup(parseBackupInput(raw));
}
