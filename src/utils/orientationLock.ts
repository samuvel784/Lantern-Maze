import { useEffect, useState } from 'react';

interface OrientationLike {
  lock?: (orientation: 'landscape' | 'landscape-primary' | 'any') => Promise<void>;
  unlock?: () => void;
}

export async function tryLockLandscape(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    const orientation = (window.screen?.orientation ?? null) as OrientationLike | null;
    if (orientation?.lock) {
      await orientation.lock('landscape');
      return true;
    }
  } catch {
    // Browsers may reject orientation.lock outside fullscreen or installed PWA mode
  }
  return false;
}

export function isFullscreenActive(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as Document & {
    webkitFullscreenElement?: Element | null;
  };
  return Boolean(document.fullscreenElement || doc.webkitFullscreenElement);
}

export async function enterLandscapeFullscreen(): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  const root = document.documentElement as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };

  try {
    if (!isFullscreenActive()) {
      if (root.requestFullscreen) {
        await root.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
      } else if (root.webkitRequestFullscreen) {
        await root.webkitRequestFullscreen();
      }
    }
  } catch {
    // Fullscreen rejected or unsupported in embedded frame
  }

  await tryLockLandscape();
  return isFullscreenActive();
}

export async function exitLandscapeFullscreen(): Promise<void> {
  if (typeof document === 'undefined') return;
  const doc = document as Document & {
    webkitExitFullscreen?: () => Promise<void> | void;
  };
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else if (doc.webkitExitFullscreen) {
      await doc.webkitExitFullscreen();
    }
  } catch {
    // Ignore exit errors
  }
}

export interface LandscapeViewportState {
  isPortrait: boolean;
  isTouchDevice: boolean;
  isFullscreen: boolean;
  isStandalone: boolean;
  fullscreenSupported: boolean;
}

function measureLandscapeState(): LandscapeViewportState {
  if (typeof window === 'undefined') {
    return {
      isPortrait: false,
      isTouchDevice: false,
      isFullscreen: false,
      isStandalone: false,
      fullscreenSupported: false,
    };
  }

  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const anyCoarse = window.matchMedia?.('(any-pointer: coarse)').matches ?? false;
  const isTouchDevice = coarse || (anyCoarse && ('ontouchstart' in window || navigator.maxTouchPoints > 0));
  const mqPortrait = window.matchMedia?.('(orientation: portrait)').matches ?? false;
  const isPortrait = window.innerHeight > window.innerWidth || (isTouchDevice && mqPortrait);
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: fullscreen)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;

  const root = document.documentElement as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };
  const fullscreenSupported = Boolean(
    document.fullscreenEnabled !== false &&
      (root.requestFullscreen || root.webkitRequestFullscreen),
  );

  return {
    isPortrait,
    isTouchDevice,
    isFullscreen: isFullscreenActive(),
    isStandalone,
    fullscreenSupported,
  };
}

export function useLandscapeState(): LandscapeViewportState {
  const [state, setState] = useState<LandscapeViewportState>(() => measureLandscapeState());

  useEffect(() => {
    const sync = () => setState(measureLandscapeState());
    sync();

    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', sync);
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('webkitfullscreenchange', sync as EventListener);

    const screenOri = window.screen?.orientation;
    screenOri?.addEventListener?.('change', sync);

    const mqOrientation = window.matchMedia?.('(orientation: portrait)');
    mqOrientation?.addEventListener?.('change', sync);
    const mqPointer = window.matchMedia?.('(pointer: coarse)');
    mqPointer?.addEventListener?.('change', sync);

    return () => {
      window.removeEventListener('resize', sync);
      window.removeEventListener('orientationchange', sync);
      document.removeEventListener('fullscreenchange', sync);
      document.removeEventListener('webkitfullscreenchange', sync as EventListener);
      screenOri?.removeEventListener?.('change', sync);
      mqOrientation?.removeEventListener?.('change', sync);
      mqPointer?.removeEventListener?.('change', sync);
    };
  }, []);

  return state;
}
