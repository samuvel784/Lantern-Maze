import { ArrowRight, Award, Crown, Sparkles, Trophy } from 'lucide-react';
import { formatStopwatch } from '../../shared/mazeMechanics.ts';
import type { MedalTier, PlayerState } from '../../shared/types.ts';
import { PLAYER_COLORS } from '../game/GameConfig.ts';
import { VictoryParticles } from './VictoryParticles.tsx';

interface VictoryCelebrationBannerProps {
  isSolo: boolean;
  elapsedMs: number;
  winnerName: string;
  players: PlayerState[];
  medal?: MedalTier;
  onContinue: () => void;
}

export function VictoryCelebrationBanner({
  isSolo,
  elapsedMs,
  winnerName,
  players,
  medal,
  onContinue,
}: VictoryCelebrationBannerProps) {
  const sortedFinishers = [...players]
    .filter((p) => p.reachedExit)
    .sort((a, b) => {
      if (a.placement && b.placement) return a.placement - b.placement;
      if (a.placement) return -1;
      if (b.placement) return 1;
      return (a.exitTimeMs ?? 0) - (b.exitTimeMs ?? 0);
    });

  return (
    <div className="safe-area-hud pointer-events-none fixed inset-0 z-30 flex flex-col items-center justify-between py-6 sm:py-8">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <VictoryParticles />
      </div>

      {/* Top Dramatic Hero Banner (PUBG / Free Fire Victory Style) */}
      <div className="relative z-10 mt-2 flex flex-col items-center text-center px-4">
        <div className="relative overflow-hidden rounded-2xl border-2 border-[#f4c55b]/80 bg-gradient-to-b from-[#231b0b]/94 via-[#14110b]/94 to-[#0d0f15]/94 px-7 py-4 sm:px-12 sm:py-5 shadow-[0_0_55px_rgba(244,197,91,0.35)]">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-[#f4c55b] to-transparent" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-gradient-to-r from-transparent via-[#d4a037] to-transparent" />

          <div className="mb-1 flex items-center justify-center gap-2 text-[11px] sm:text-xs font-bold uppercase tracking-[0.28em] text-[#f4c55b]">
            <Sparkles className="h-3.5 w-3.5 text-[#f4c55b] animate-pulse" />
            <span>{isSolo ? 'Maze Escaped' : 'Squad Escaped'}</span>
            <Sparkles className="h-3.5 w-3.5 text-[#f4c55b] animate-pulse" />
          </div>

          <div className="flex items-center justify-center gap-3">
            <Trophy className="h-7 w-7 sm:h-9 sm:w-9 text-[#f4c55b] drop-shadow-[0_0_12px_rgba(244,197,91,0.7)]" />
            <h1 className="font-display text-4xl sm:text-5xl font-black uppercase tracking-[0.16em] text-transparent bg-clip-text bg-gradient-to-b from-[#fff5cf] via-[#f4c55b] to-[#c2831d] drop-shadow-[0_4px_16px_rgba(0,0,0,0.85)]">
              VICTORY
            </h1>
            <Crown className="h-7 w-7 sm:h-9 sm:w-9 text-[#f4c55b] drop-shadow-[0_0_12px_rgba(244,197,91,0.7)]" />
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-center gap-2.5 text-xs sm:text-sm">
            <span className="font-semibold text-[#f2ece1]">
              {isSolo ? 'Escaped in' : `Led by ${winnerName} ·`}
            </span>
            <span className="rounded-md border border-[#f4c55b]/45 bg-[#1d1609] px-2.5 py-0.5 font-mono-tabular font-bold text-[#f4c55b]">
              {formatStopwatch(elapsedMs)}
            </span>
            {medal && medal !== 'none' && (
              <span className="inline-flex items-center gap-1 rounded-md border border-[#4ad295]/45 bg-[#0d1d16] px-2 py-0.5 text-[11px] font-bold uppercase text-[#4ad295]">
                <Award className="h-3 w-3" />
                {medal}
              </span>
            )}
          </div>

          {!isSolo && sortedFinishers.length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5">
              {sortedFinishers.map((p, idx) => {
                const c = PLAYER_COLORS[p.colorIndex % PLAYER_COLORS.length];
                return (
                  <span
                    key={p.id}
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/12 bg-[#141720]/90 px-2 py-0.5 text-[11px] text-[#f2ece1]"
                  >
                    <span className="font-mono-tabular font-bold text-[#f4c55b]">
                      #{idx + 1}
                    </span>
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: c.css }}
                    />
                    <span className="max-w-[90px] truncate">{p.displayName}</span>
                    <span className="font-mono-tabular text-[#4ad295]">
                      {formatStopwatch(p.exitTimeMs ?? elapsedMs)}
                    </span>
                  </span>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Continue Button anchored to the bottom-right corner (no timer shown) */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex justify-end p-3 sm:p-6">
        <button
          type="button"
          onClick={onContinue}
          className="pointer-events-auto flex items-center gap-1.5 rounded-lg bg-[#d4a037] px-5 py-2.5 text-sm font-bold text-[#0e1014] shadow-lg hover:bg-[#e2b046] active:scale-95"
        >
          <span>Continue</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
