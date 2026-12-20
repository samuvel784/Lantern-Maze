import { copyText } from './clipboard.ts';
import { PUBLIC_GAME_ORIGIN, isNativeApp } from './platform.ts';

/** Squad codes are exactly 6 uppercase letters/digits, matching the server. */
const ROOM_CODE_RE = /^[A-Z0-9]{6}$/;

/**
 * Origin used for links shared out of the app. Inside the Android shell the
 * page origin is https://localhost, which nobody else can open, so shared
 * links always point at the deployed browser game.
 */
function shareOrigin(): string {
  if (isNativeApp()) return PUBLIC_GAME_ORIGIN;
  return typeof window !== 'undefined' ? window.location.origin : '';
}

export function normalizeRoomCode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const clean = value.trim().toUpperCase();
  return ROOM_CODE_RE.test(clean) ? clean : null;
}

/** Reads `?room=CODE` (or `?code=CODE`) from a query string. */
export function readInviteCodeFromUrl(search?: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(search ?? window.location.search);
    return normalizeRoomCode(params.get('room') ?? params.get('code'));
  } catch {
    return null;
  }
}

/** Removes the invite parameter once the lobby has used it, so a reload does not re-join. */
export function clearInviteCodeFromUrl(): void {
  if (typeof window === 'undefined' || !window.history?.replaceState) return;
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('room') && !url.searchParams.has('code')) return;
    url.searchParams.delete('room');
    url.searchParams.delete('code');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // Ignore: the URL is only a convenience.
  }
}

export function buildInviteUrl(roomCode: string, origin?: string): string {
  const base = origin ?? shareOrigin();
  return `${base}/?room=${encodeURIComponent(roomCode)}`;
}

export type InviteShareResult = 'shared' | 'copied' | 'failed';

/**
 * Opens the native share sheet when available, otherwise copies the invite link.
 * Always resolves so the caller can show an honest status message.
 */
export async function shareInvite(
  roomCode: string,
  text = 'Join my Lantern Maze squad!',
): Promise<InviteShareResult> {
  const url = buildInviteUrl(roomCode);
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: 'Lantern Maze', text, url });
      return 'shared';
    } catch {
      // Share dismissed or blocked: fall through to copying.
    }
  }
  return (await copyText(url)) ? 'copied' : 'failed';
}

/** Shares the plain game address (no room), used after a first win. */
export async function shareGameLink(
  text = 'Play Lantern Maze with me!',
): Promise<InviteShareResult> {
  const url = `${shareOrigin()}/`;
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: 'Lantern Maze', text, url });
      return 'shared';
    } catch {
      // Fall through to copying.
    }
  }
  return (await copyText(url)) ? 'copied' : 'failed';
}
