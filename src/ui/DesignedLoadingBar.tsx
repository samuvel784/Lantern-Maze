import { Compass, RotateCcw, WifiOff } from 'lucide-react';
import type { ReactNode } from 'react';

interface DesignedLoadingBarProps {
  title: string;
  progress: number;
  errorMessage: string | null;
  onRetry: () => void;
  secondaryAction?: ReactNode;
}

const SEGMENT_TICKS = [12.5, 25, 37.5, 50, 62.5, 75, 87.5];

export function DesignedLoadingBar({
  title,
  progress,
  errorMessage,
  onRetry,
  secondaryAction,
}: DesignedLoadingBarProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(progress)));
  const isError = Boolean(errorMessage);

  return (
    <div className="safe-area-hud absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#090b10] px-5">
      <div className="flex w-full max-w-xl flex-col items-center text-center">
        {/* Emblem */}
        <div
          className={`mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border shadow-2xl transition-colors duration-200 ${
            isError
              ? 'border-[#e86a28]/60 bg-[#1c110e]'
              : 'border-[#d4a037]/50 bg-[#14171f]'
          }`}
        >
          {isError ? (
            <WifiOff className="h-8 w-8 text-[#e86a28]" />
          ) : (
            <Compass className="h-8 w-8 text-[#f4c55b]" />
          )}
        </div>

        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-[#f2ece1]">
          {isError ? 'Connection Failed' : title}
        </h1>

        {/* Longer Ornamental Brass & Stone Loading Bar */}
        <div className="mt-7 w-full">
          <div className="mb-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm">
            <span className={isError ? 'font-medium text-[#f7b08a]' : 'text-[#c6c1b8]'}>
              {isError ? 'Network Disconnected' : 'Loading Game...'}
            </span>
            <span
              className={`font-mono-tabular font-semibold shrink-0 ${
                isError ? 'text-[#e86a28]' : 'text-[#f4c55b]'
              }`}
            >
              {clamped}%
            </span>
          </div>

          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={clamped}
            aria-label="Loading Game"
            className={`relative h-5 w-full overflow-hidden rounded-full border p-[3px] shadow-2xl transition-colors duration-200 ${
              isError
                ? 'border-[#e86a28]/55 bg-[#19100e]'
                : 'border-[#d4a037]/45 bg-[#11141c]'
            }`}
          >
            {/* Inner recessed track */}
            <div className="relative h-full w-full overflow-hidden rounded-full bg-[#090b10]">
              {/* Engraved stone/brass tick marks */}
              <div className="pointer-events-none absolute inset-0 z-10">
                {SEGMENT_TICKS.map((pos) => (
                  <span
                    key={pos}
                    aria-hidden="true"
                    style={{ left: `${pos}%` }}
                    className="absolute top-0 bottom-0 w-px bg-white/12"
                  />
                ))}
              </div>

              {/* Active progress fill with metallic highlight & leading tip */}
              <div
                className={`relative h-full rounded-full ${
                  isError
                    ? 'bg-gradient-to-r from-[#7f2b16] via-[#c74f24] to-[#e86a28]'
                    : 'bg-gradient-to-r from-[#7c5514] via-[#d4a037] to-[#f7d87c]'
                }`}
                style={{ width: `${clamped}%` }}
              >
                {/* Top specular bevel */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-[45%] rounded-t-full bg-white/25"
                />
                {/* Glowing leading edge flare */}
                {!isError && clamped > 2 && clamped < 100 && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute right-0 top-0 bottom-0 w-2 rounded-full bg-[#fff5d1] shadow-[0_0_12px_rgba(244,197,91,0.9)]"
                  />
                )}
              </div>
            </div>
          </div>

          {/* Ornamental flanking brass end-caps */}
          <div className="mt-2 flex items-center justify-between px-1" aria-hidden="true">
            <span className="h-1 w-6 rounded-full bg-[#d4a037]/30" />
            <span className="h-1 w-14 rounded-full bg-[#d4a037]/20" />
            <span className="h-1 w-6 rounded-full bg-[#d4a037]/30" />
          </div>
        </div>

        {/* Connection Failed Error Box */}
        {errorMessage && (
          <div className="mt-6 w-full max-w-md rounded-xl border border-[#e86a28]/50 bg-[#1a1210] p-4 text-xs sm:text-sm text-[#f7b08a] shadow-xl">
            <p>{errorMessage}</p>
            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#d4a037] px-5 py-2 text-xs font-semibold text-[#0e1014] hover:bg-[#e2b046]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Retry Connection</span>
              </button>
              {secondaryAction}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
