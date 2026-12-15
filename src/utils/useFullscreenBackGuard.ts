import { useEffect, useRef } from 'react';
import { exitLandscapeFullscreen } from './orientationLock.ts';

/** Back-navigations we trigger ourselves (to drop our spare history entry) and must not treat as a player press. */
let programmaticBackPending = 0;

/**
 * While fullscreen is active, the first Back press shows a hint and the second Back press (within ~2s)
 * leaves fullscreen. Desktop players can simply press Esc.
 */
export function useFullscreenBackGuard(active: boolean, onHint: (message: string) => void): void {
  const hintRef = useRef(onHint);
  hintRef.current = onHint;

  useEffect(() => {
    if (!active || typeof window === 'undefined') return;
    let lastBackAt = 0;
    let armed = false;

    const arm = () => {
      try {
        window.history.pushState({ lanternFullscreenGuard: true }, '');
        armed = true;
      } catch {
        armed = false;
      }
    };

    const onPop = () => {
      if (programmaticBackPending > 0) {
        programmaticBackPending -= 1;
        return;
      }
      armed = false;
      const now = Date.now();
      if (now - lastBackAt < 2000) {
        void exitLandscapeFullscreen();
        return;
      }
      lastBackAt = now;
      hintRef.current('Press back again to exit fullscreen');
      arm();
    };

    arm();
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      const state = window.history.state as { lanternFullscreenGuard?: boolean } | null;
      if (armed && state?.lanternFullscreenGuard) {
        // Drop the spare history entry we added. The pop fires after this effect is
        // gone, so settle the counter ourselves instead of leaving it stuck forever
        // (which would swallow the player's next Back press).
        programmaticBackPending += 1;
        let settled = false;
        const settle = () => {
          if (settled) return;
          settled = true;
          window.removeEventListener('popstate', settle);
          window.clearTimeout(fallback);
          programmaticBackPending = Math.max(0, programmaticBackPending - 1);
        };
        window.addEventListener('popstate', settle);
        const fallback = window.setTimeout(settle, 500);
        try {
          window.history.back();
        } catch {
          settle();
        }
      }
    };
  }, [active]);
}
