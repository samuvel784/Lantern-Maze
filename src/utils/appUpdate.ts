import { GAME_VERSION } from '../legal/legalContent.ts';

declare const __BUILD_ID__: string | undefined;
declare const __APP_VERSION__: string | undefined;

export interface VersionPayload {
  version?: string;
  buildId?: string;
  builtAt?: string;
}

export interface UpdateStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const APP_BUILD_ID =
  typeof __BUILD_ID__ === 'string' && __BUILD_ID__.trim().length > 0
    ? __BUILD_ID__.trim()
    : 'dev';

export const APP_VERSION =
  typeof __APP_VERSION__ === 'string' && __APP_VERSION__.trim().length > 0
    ? __APP_VERSION__.trim()
    : GAME_VERSION;

export const LAST_SEEN_BUILD_KEY = 'labyrinth_last_seen_build_v1';
const UPDATE_AVAILABLE_EVENT = 'lantern:app-update-available';
const RELOAD_GUARD_KEY = 'labyrinth_update_reload_at_v1';
const UPDATE_CHECK_INTERVAL_MS = 60_000;

function getLocalStorage(): UpdateStorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function parseBuildId(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const buildId = (payload as VersionPayload).buildId;
  return typeof buildId === 'string' && buildId.trim().length > 0 ? buildId.trim() : null;
}

export function isUpdateAvailable(
  currentBuildId: string,
  remoteBuildId: string | null,
): boolean {
  if (!remoteBuildId) return false;
  // Dev builds have no version manifest and should never try to reload.
  if (currentBuildId === 'dev') return false;
  return remoteBuildId !== currentBuildId;
}

/**
 * Returns true once after the app has reloaded into a different build, then
 * records the current build so the "Updated" notice is shown only once.
 */
export function consumeJustUpdatedBuild(
  currentBuildId: string = APP_BUILD_ID,
  storage: UpdateStorageLike | null = getLocalStorage(),
): boolean {
  if (!storage || currentBuildId === 'dev') return false;
  try {
    const previous = storage.getItem(LAST_SEEN_BUILD_KEY);
    storage.setItem(LAST_SEEN_BUILD_KEY, currentBuildId);
    return Boolean(previous && previous !== currentBuildId);
  } catch {
    return false;
  }
}

let workerUpdatePending = false;

export function subscribeToAppUpdate(handler: (buildId: string) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<{ buildId?: string }>).detail;
    handler(detail?.buildId ?? '');
  };
  window.addEventListener(UPDATE_AVAILABLE_EVENT, listener);
  if (workerUpdatePending) handler('');
  return () => window.removeEventListener(UPDATE_AVAILABLE_EVENT, listener);
}

function notifyUpdateAvailable(buildId: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(UPDATE_AVAILABLE_EVENT, { detail: { buildId } }),
  );
}

/**
 * Called when a new service worker takes control of an already-open page.
 * Never reloads directly: the app decides whether it is safe to apply now or
 * should wait behind the "New update ready" banner.
 */
export function notifyServiceWorkerUpdate(): void {
  workerUpdatePending = true;
  notifyUpdateAvailable('');
}

async function refreshServiceWorkers(): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(
      registrations.map((registration) => registration.update().catch(() => undefined)),
    );
  } catch {
    // Ignore unsupported/blocked service worker updates.
  }
}

/** Fetches the current deploy's build ID and announces an update when it differs. */
export async function checkForAppUpdate(): Promise<boolean> {
  if (typeof window === 'undefined' || APP_BUILD_ID === 'dev') return false;
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache' },
    });
    if (!res.ok) return false;
    const payload: unknown = await res.json();
    const remoteBuildId = parseBuildId(payload);
    if (!isUpdateAvailable(APP_BUILD_ID, remoteBuildId)) return false;
    notifyUpdateAvailable(remoteBuildId!);
    await refreshServiceWorkers();
    return true;
  } catch {
    return false;
  }
}

let applyingUpdate = false;
let reloadRequested = false;

/** Reloads into the new build once, guarding against reload loops. */
export function forceReloadForUpdate(): void {
  if (typeof window === 'undefined' || reloadRequested) return;
  reloadRequested = true;
  try {
    const lastReload = Number(window.sessionStorage.getItem(RELOAD_GUARD_KEY) || '0');
    if (Number.isFinite(lastReload) && Date.now() - lastReload < 15_000) {
      reloadRequested = false;
      return;
    }
    window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
  } catch {
    // sessionStorage unavailable: still allow the reload.
  }
  window.location.reload();
}

/**
 * Requests a fresh service worker, then reloads. A controllerchange from the
 * new worker only announces the update; the app applies it when safe.
 */
export async function applyAppUpdate(): Promise<void> {
  if (typeof window === 'undefined' || applyingUpdate) return;
  applyingUpdate = true;
  await refreshServiceWorkers();
  window.setTimeout(() => forceReloadForUpdate(), 1200);
}

/**
 * Polls for a new deploy on startup, on app resume/focus/online, and every
 * minute while the app stays open. Returns a cleanup function.
 */
export function startAppUpdateWatcher(): () => void {
  if (typeof window === 'undefined' || APP_BUILD_ID === 'dev') return () => {};
  const check = () => {
    void checkForAppUpdate();
  };
  check();
  const interval = window.setInterval(check, UPDATE_CHECK_INTERVAL_MS);
  const onVisibility = () => {
    if (document.visibilityState === 'visible') check();
  };
  window.addEventListener('focus', check);
  window.addEventListener('online', check);
  window.addEventListener('pageshow', check);
  document.addEventListener('visibilitychange', onVisibility);
  return () => {
    window.clearInterval(interval);
    window.removeEventListener('focus', check);
    window.removeEventListener('online', check);
    window.removeEventListener('pageshow', check);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}
