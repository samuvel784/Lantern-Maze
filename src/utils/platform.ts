import { Capacitor } from '@capacitor/core';

/**
 * Canonical public address of the deployed browser game. Used when a link is
 * shared from the Android app, where `window.location.origin` would be the
 * useless `https://localhost`. Update this if the game moves to another domain.
 */
export const PUBLIC_GAME_ORIGIN = 'https://play.lantern-maze.workers.dev';

/** Realtime endpoint of the same deployed Cloudflare Worker. */
export const PUBLIC_GAME_WS_URL = 'wss://play.lantern-maze.workers.dev/ws';

/**
 * True inside the Capacitor Android shell, false in a browser or installed
 * PWA. Shared code uses this to pick native-aware defaults without forking
 * the app into a second implementation.
 */
export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}
