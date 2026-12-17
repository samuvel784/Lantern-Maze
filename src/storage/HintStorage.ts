/**
 * Persisted one-time hint state. Guided tutorial and coach hints are for new
 * explorers only: once dismissed/seen they stay hidden on later visits unless
 * the player explicitly replays the tutorial from Settings.
 */

export type CoachHintContext = 'lobby' | 'game';

export interface HintStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const TUTORIAL_SEEN_KEY = 'labyrinth_tutorial_seen_v1';
export const COACH_HINT_SEEN_KEYS: Record<CoachHintContext, string> = {
  lobby: 'labyrinth_coach_hint_lobby_seen_v1',
  game: 'labyrinth_coach_hint_game_seen_v1',
};

const INTRO_SEEN_KEY = 'labyrinth_intro_seen_v1';
const ONBOARDING_DONE_KEY = 'labyrinth_onboarding_done_v1';

function getDefaultStorage(): HintStorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function readFlag(storage: HintStorageLike | null, key: string): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(key) === 'true';
  } catch {
    return false;
  }
}

function writeFlag(storage: HintStorageLike | null, key: string): void {
  if (!storage) return;
  try {
    storage.setItem(key, 'true');
  } catch {
    // Ignore private-mode / quota failures; hints simply stay eligible.
  }
}

/**
 * Returns true when the guided lobby tour should stay hidden for this player.
 *
 * Players who already finished the intro + onboarding before the tutorial flag
 * existed are treated as returning explorers, so this update does not show
 * them the new-player tour (or coach hints) again.
 */
export function consumeReturningPlayerHintState(
  storage: HintStorageLike | null = getDefaultStorage(),
): boolean {
  if (!storage) return false;
  if (readFlag(storage, TUTORIAL_SEEN_KEY)) return true;
  if (readFlag(storage, INTRO_SEEN_KEY) && readFlag(storage, ONBOARDING_DONE_KEY)) {
    writeFlag(storage, TUTORIAL_SEEN_KEY);
    writeFlag(storage, COACH_HINT_SEEN_KEYS.lobby);
    writeFlag(storage, COACH_HINT_SEEN_KEYS.game);
    return true;
  }
  return false;
}

export function hasSeenTutorial(
  storage: HintStorageLike | null = getDefaultStorage(),
): boolean {
  return readFlag(storage, TUTORIAL_SEEN_KEY);
}

export function markTutorialSeen(
  storage: HintStorageLike | null = getDefaultStorage(),
): void {
  writeFlag(storage, TUTORIAL_SEEN_KEY);
}

export function hasSeenCoachHint(
  context: CoachHintContext,
  storage: HintStorageLike | null = getDefaultStorage(),
): boolean {
  return readFlag(storage, COACH_HINT_SEEN_KEYS[context]);
}

export function markCoachHintSeen(
  context: CoachHintContext,
  storage: HintStorageLike | null = getDefaultStorage(),
): void {
  writeFlag(storage, COACH_HINT_SEEN_KEYS[context]);
}
