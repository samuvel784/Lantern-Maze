import { useEffect, useRef, useState } from 'react';
import { estimateSpeedTier, probeNetworkAndSpeed } from '../utils/networkCheck.ts';
import { DesignedLoadingBar } from './DesignedLoadingBar.tsx';

interface SplashLoadingScreenProps {
  verifyResources: (onStep: (label: string, pct: number) => void) => Promise<void>;
  onReady: () => void;
}

export function SplashLoadingScreen({ verifyResources, onReady }: SplashLoadingScreenProps) {
  const [progress, setProgress] = useState(6);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  const verifyRef = useRef(verifyResources);
  verifyRef.current = verifyResources;
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  useEffect(() => {
    let cancelled = false;
    let rafId = 0;
    const abortController = new AbortController();

    setErrorMessage(null);
    setProgress(6);

    const startTime = performance.now();
    let targetDurationMs = estimateSpeedTier(90).minFillDurationMs;
    let resourcePct = 10;
    let resourcesDone = false;
    let networkVerified = false;
    let failed = false;

    const failWith = (msg: string) => {
      if (cancelled || failed) return;
      failed = true;
      abortController.abort();
      window.cancelAnimationFrame(rafId);
      setErrorMessage(msg);
    };

    const tickProgress = () => {
      if (cancelled || failed) return;
      const elapsed = performance.now() - startTime;
      const timeFraction = Math.min(1, elapsed / Math.max(400, targetDurationMs));
      const easedTimePct = 6 + (1 - Math.pow(1 - timeFraction, 2)) * 90;

      if (resourcesDone && networkVerified && elapsed >= targetDurationMs) {
        setProgress(100);
        window.setTimeout(() => {
          if (!cancelled && !failed) {
            onReadyRef.current();
          }
        }, 160);
        return;
      }

      const maxReadyPct = resourcesDone && networkVerified ? 97 : Math.min(92, resourcePct);
      const nextPct = Math.min(maxReadyPct, Math.max(8, Math.round(easedTimePct)));
      setProgress((prev) => Math.max(prev, nextPct));
      rafId = window.requestAnimationFrame(tickProgress);
    };

    rafId = window.requestAnimationFrame(tickProgress);

    const run = async () => {
      try {
        const netPromise = probeNetworkAndSpeed(abortController.signal)
          .then((probe) => {
            if (cancelled || failed) return;
            targetDurationMs = probe.minFillDurationMs;
          })
          .catch(() => {
            // Offline or the status endpoint is unreachable: the game itself is
            // local and can still start (solo/campaign), so do not block on it.
          })
          .finally(() => {
            if (!cancelled) networkVerified = true;
          });

        const resPromise = verifyRef.current((_label, pct) => {
          if (cancelled || failed) return;
          resourcePct = Math.max(resourcePct, Math.min(98, Math.round(pct)));
        }).then(() => {
          resourcesDone = true;
          resourcePct = 100;
        });

        await Promise.all([netPromise, resPromise]);
      } catch (err) {
        if (cancelled) return;
        failWith(
          err instanceof Error
            ? err.message
            : 'Connection failed. Unable to load game resources.',
        );
      }
    };

    void run();

    return () => {
      cancelled = true;
      abortController.abort();
      window.cancelAnimationFrame(rafId);
    };
  }, [retryToken]);

  return (
    <DesignedLoadingBar
      title="Lantern Maze"
      progress={progress}
      errorMessage={errorMessage}
      onRetry={() => setRetryToken((t) => t + 1)}
    />
  );
}
