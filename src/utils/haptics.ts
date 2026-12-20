/**
 * Optional haptic feedback for touch devices.
 *
 * Uses the standard Vibration API only; browsers/devices without it (or with
 * the player's setting off) silently ignore every trigger. No permission prompt
 * or extra library is required.
 */

export type HapticKind =
  | 'selection'
  | 'light'
  | 'medium'
  | 'heavy'
  | 'success'
  | 'warning'
  | 'error';

export const HAPTIC_PATTERNS: Readonly<Record<HapticKind, number | readonly number[]>> = {
  selection: 10,
  light: 18,
  medium: 35,
  heavy: 60,
  success: [30, 40, 60],
  warning: [45, 30, 45],
  error: [80, 50, 80],
};

export interface VibrationTarget {
  vibrate(pattern: number | number[]): boolean;
}

export interface HapticsOptions {
  target?: VibrationTarget | null;
  now?: () => number;
  /** Minimum gap before repeating the same kind of cue. */
  repeatGapMs?: number;
  /** Minimum gap between any two cues so rapid events do not buzz continuously. */
  minGapMs?: number;
}

export function resolveVibrationTarget(): VibrationTarget | null {
  if (typeof navigator === 'undefined') return null;
  const candidate = navigator as Navigator & {
    vibrate?: (pattern: number | number[]) => boolean;
  };
  if (typeof candidate.vibrate !== 'function') return null;
  return {
    vibrate: (pattern) => {
      try {
        return candidate.vibrate!(pattern as number | number[]);
      } catch {
        return false;
      }
    },
  };
}

export function isVibrationSupported(): boolean {
  return resolveVibrationTarget() !== null;
}

export class HapticsController {
  private readonly target: VibrationTarget | null;
  private readonly now: () => number;
  private readonly repeatGapMs: number;
  private readonly minGapMs: number;
  private lastAt = Number.NEGATIVE_INFINITY;
  private lastKind: HapticKind | null = null;

  constructor(options: HapticsOptions = {}) {
    this.target = options.target === undefined ? resolveVibrationTarget() : options.target;
    this.now = options.now ?? (() => Date.now());
    this.repeatGapMs = options.repeatGapMs ?? 90;
    this.minGapMs = options.minGapMs ?? 25;
  }

  isSupported(): boolean {
    return this.target !== null;
  }

  /** Returns true only when a pattern was actually sent to the device. */
  trigger(kind: HapticKind, enabled: boolean): boolean {
    if (!enabled || !this.target) return false;
    const stamp = this.now();
    if (kind === this.lastKind && stamp - this.lastAt < this.repeatGapMs) return false;
    if (stamp - this.lastAt < this.minGapMs) return false;
    try {
      const accepted = this.target.vibrate(
        HAPTIC_PATTERNS[kind] as number | number[],
      );
      if (!accepted) return false;
    } catch {
      return false;
    }
    this.lastAt = stamp;
    this.lastKind = kind;
    return true;
  }

  cancel(): void {
    try {
      this.target?.vibrate(0);
    } catch {
      // Ignore browsers that refuse cancellation.
    }
  }
}
