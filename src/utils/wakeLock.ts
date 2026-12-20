/**
 * Screen Wake Lock helper for active runs.
 *
 * Requested only while the player is actually exploring and has the setting on.
 * Browsers without the Screen Wake Lock API ignore the request, and the lock is
 * automatically re-acquired when the tab becomes visible again (the platform
 * releases wake locks whenever a page is hidden).
 */

export interface WakeLockSentinelLike {
  readonly released: boolean;
  release(): Promise<void>;
  addEventListener?(type: 'release', listener: () => void): void;
  removeEventListener?(type: 'release', listener: () => void): void;
}

export interface WakeLockLike {
  request(type: 'screen'): Promise<WakeLockSentinelLike>;
}

export interface WakeLockDocumentLike {
  readonly visibilityState: DocumentVisibilityState;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  removeEventListener(type: 'visibilitychange', listener: () => void): void;
}

export interface WakeLockEnv {
  wakeLock?: WakeLockLike;
  targetDocument?: WakeLockDocumentLike;
}

export function resolveWakeLockEnv(): WakeLockEnv {
  const env: WakeLockEnv = {};
  if (typeof navigator !== 'undefined') {
    const nav = navigator as Navigator & { wakeLock?: WakeLockLike };
    if (nav.wakeLock && typeof nav.wakeLock.request === 'function') {
      env.wakeLock = nav.wakeLock;
    }
  }
  if (typeof document !== 'undefined') {
    env.targetDocument = document;
  }
  return env;
}

export function isWakeLockSupported(env: WakeLockEnv = resolveWakeLockEnv()): boolean {
  return typeof env.wakeLock?.request === 'function';
}

export class ScreenWakeLockController {
  private readonly env: WakeLockEnv;
  private readonly onVisibilityChange = () => {
    if (this.disposed || !this.wanted) return;
    if (this.env.targetDocument?.visibilityState === 'hidden') {
      // The platform releases the sentinel itself; drop our stale reference.
      this.sentinel = null;
      return;
    }
    void this.acquire();
  };
  private sentinel: WakeLockSentinelLike | null = null;
  private wanted = false;
  private disposed = false;

  constructor(env: WakeLockEnv = resolveWakeLockEnv()) {
    this.env = env;
    this.env.targetDocument?.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  isSupported(): boolean {
    return typeof this.env.wakeLock?.request === 'function';
  }

  /** Whether a sentinel is currently held by this controller. */
  isHeld(): boolean {
    return Boolean(this.sentinel && !this.sentinel.released);
  }

  /** Call whenever the app enters/leaves an active run or pauses. */
  async setActive(active: boolean): Promise<void> {
    if (this.disposed) return;
    this.wanted = active;
    if (!active) {
      await this.release();
      return;
    }
    await this.acquire();
  }

  private isHidden(): boolean {
    return this.env.targetDocument?.visibilityState === 'hidden';
  }

  private async acquire(): Promise<void> {
    if (this.disposed || !this.wanted || this.isHidden()) return;
    if (this.sentinel && !this.sentinel.released) return;
    this.sentinel = null;
    const wakeLock = this.env.wakeLock;
    if (!wakeLock) return;
    let sentinel: WakeLockSentinelLike;
    try {
      sentinel = await wakeLock.request('screen');
    } catch {
      // Denied, missing user activation, or unsupported by the platform.
      return;
    }
    if (this.disposed || !this.wanted || this.isHidden()) {
      try {
        await sentinel.release();
      } catch {
        // Ignore double-release errors.
      }
      return;
    }
    this.sentinel = sentinel;
    sentinel.addEventListener?.('release', () => {
      if (this.sentinel === sentinel) this.sentinel = null;
    });
  }

  async release(): Promise<void> {
    const sentinel = this.sentinel;
    this.sentinel = null;
    if (!sentinel || sentinel.released) return;
    try {
      await sentinel.release();
    } catch {
      // Ignore browsers that reject a release after the page was hidden.
    }
  }

  dispose(): void {
    this.disposed = true;
    this.wanted = false;
    this.env.targetDocument?.removeEventListener('visibilitychange', this.onVisibilityChange);
    void this.release();
  }
}
