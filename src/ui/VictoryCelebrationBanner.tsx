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
  secondsRemaining: number;
  totalSeconds: number;
  onContinue: () => void;
}

export function VictoryCelebrationBanner({
  isSolo,
  elapsedMs,
  winnerName,
  players,
  medal,
  secondsRemaining,
  totalSeconds,
  onContinue,
}: VictoryCelebrationBannerProps) {
  const pct = Math.max(0, Math.min(100, (secondsRemaining / totalSeconds) * 100));
  const sortedFinishers = [...players]
    .filter((p) => p.reachedExit)
    .sort((a, b) => (a.exitTimeMs ?? 0) - (b.exitTimeMs ?? 0));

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

      {/* Bottom Countdown & Optional Continue Button */}
      <div className="pointer-events-auto relative z-10 flex flex-col items-center gap-2 px-4">
        <div className="flex items-center gap-3 rounded-xl border border-[#d4a037]/50 bg-[#0e1015]/92 px-4 py-2.5 shadow-2xl">
          <div className="flex flex-col">
            <span className="text-[11px] font-medium text-[#e5dec9]">
              Celebrating outside · Results in{' '}
              <span className="font-mono-tabular font-bold text-[#f4c55b]">
                {secondsRemaining}s
              </span>
            </span>
            <div className="mt-1.5 h-1.5 w-44 sm:w-56 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#b88628] via-[#f4c55b] to-[#4ad295] transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={onContinue}
            className="flex items-center gap-1.5 rounded-lg bg-[#d4a037] px-4 py-2 text-xs sm:text-sm font-bold text-[#0e1014] shadow-lg hover:bg-[#e2b046] active:scale-95"
          >
            <span>Continue</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
