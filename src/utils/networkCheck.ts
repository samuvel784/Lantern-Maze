import { resolveHealthUrl } from '../multiplayer/serverUrl.ts';
export type NetworkSpeedTier = 'fast' | 'medium' | 'slow';

export interface NetworkProbeResult {
  online: boolean;
  rttMs: number;
  speedTier: NetworkSpeedTier;
  minFillDurationMs: number;
  effectiveType?: string;
}

interface NavigatorConnectionLike {
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
  saveData?: boolean;
}

export class NetworkConnectionError extends Error {
  constructor(message = 'Connection failed. Check your network and try again.') {
    super(message);
    this.name = 'NetworkConnectionError';
  }
}

function getNavigatorConnection(): NavigatorConnectionLike | undefined {
  if (typeof navigator === 'undefined') return undefined;
  const nav = navigator as Navigator & {
    connection?: NavigatorConnectionLike;
    mozConnection?: NavigatorConnectionLike;
    webkitConnection?: NavigatorConnectionLike;
  };
  return nav.connection ?? nav.mozConnection ?? nav.webkitConnection;
}

export function estimateSpeedTier(rttMs: number): {
  speedTier: NetworkSpeedTier;
  minFillDurationMs: number;
  effectiveType?: string;
} {
  const conn = getNavigatorConnection();
  const effectiveType = conn?.effectiveType;
  const downlink = typeof conn?.downlink === 'number' ? conn.downlink : undefined;
  const connRtt = typeof conn?.rtt === 'number' && conn.rtt > 0 ? conn.rtt : 0;
  const worstRtt = Math.max(rttMs, connRtt);

  if (
    effectiveType === 'slow-2g' ||
    effectiveType === '2g' ||
    conn?.saveData ||
    (downlink !== undefined && downlink > 0 && downlink < 0.8) ||
    worstRtt >= 420
  ) {
    return {
      speedTier: 'slow',
      minFillDurationMs: Math.min(4200, Math.max(2600, 1800 + worstRtt * 2.2)),
      effectiveType,
    };
  }

  if (
    effectiveType === '3g' ||
    (downlink !== undefined && downlink > 0 && downlink < 3.0) ||
    worstRtt >= 150
  ) {
    return {
      speedTier: 'medium',
      minFillDurationMs: Math.min(2400, Math.max(1500, 1100 + worstRtt * 2.0)),
      effectiveType,
    };
  }

  return {
    speedTier: 'fast',
    minFillDurationMs: Math.min(1350, Math.max(850, 750 + worstRtt * 1.6)),
    effectiveType,
  };
}

export async function probeNetworkAndSpeed(
  signal?: AbortSignal,
): Promise<NetworkProbeResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new NetworkConnectionError(
      'Connection failed. No network connection detected.',
    );
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 5000);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });

  const start = performance.now();
  try {
    const res = await fetch(`${resolveHealthUrl()}?t=${Date.now()}`, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new NetworkConnectionError(
        `Connection failed (server returned ${res.status}).`,
      );
    }
    const rttMs = Math.max(1, Math.round(performance.now() - start));
    const tier = estimateSpeedTier(rttMs);
    return {
      online: true,
      rttMs,
      ...tier,
    };
  } catch (err) {
    if (signal?.aborted) {
      throw err;
    }
    if (err instanceof NetworkConnectionError) {
      throw err;
    }
    throw new NetworkConnectionError(
      'Connection failed. Unable to reach the game server.',
    );
  } finally {
    window.clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onAbort);
  }
}
