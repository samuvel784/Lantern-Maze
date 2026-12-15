import { Flag, Timer, Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatStopwatch } from '../../shared/mazeMechanics.ts';
import type { PlayerState } from '../../shared/types.ts';
import { PLAYER_COLORS } from '../game/GameConfig.ts';

interface RoyaleBannerProps {
  players: PlayerState[];
  deadlineAt?: number;
}

const PLACE_STYLE = ['#f4c55b', '#cbd5e1', '#d98a4b'];

/** Top-centre Maze Royale status: who is still racing, the finishing order, and the final-countdown timer. */
export function RoyaleBanner({ players, deadlineAt }: RoyaleBannerProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!deadlineAt) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [deadlineAt]);

  const racing = players.filter((p) => p.connected && !p.reachedExit).length;
  const finished = players
    .filter((p) => p.reachedExit && p.placement)
    .sort((a, b) => (a.placement ?? 0) - (b.placement ?? 0));
  const secondsLeft = deadlineAt ? Math.max(0, Math.ceil((deadlineAt - now) / 1000)) : null;
  const urgent = secondsLeft !== null && secondsLeft <= 10;

  return (
    <div className="royale-banner-in pointer-events-none absolute left-1/2 top-2 z-30 flex -translate-x-1/2 flex-col items-center gap-1">
      <div
        className={`flex items-center gap-2 rounded-full border px-3.5 py-1 text-[11px] font-bold tracking-wide shadow-lg backdrop-blur ${
          urgent
            ? 'royale-urgent border-red-400/70 bg-[#2a0d0d]/90 text-red-200'
            : 'border-[#f97316]/50 bg-[#1b1008]/85 text-[#fdba74]'
        }`}
      >
        {secondsLeft === null ? (
          <>
            <Trophy className="h-3.5 w-3.5" />
            <span>MAZE ROYALE</span>
            <span className="font-mono-tabular text-[#f2ece1]">{racing} racing</span>
          </>
        ) : (
          <>
            <Timer className="h-3.5 w-3.5" />
            <span>FINAL COUNTDOWN</span>
            <span className="font-mono-tabular text-sm text-[#f2ece1]">
              0:{String(secondsLeft).padStart(2, '0')}
            </span>
            <span className="text-[#f2ece1]/80">{racing} still racing</span>
          </>
        )}
      </div>

      {finished.length > 0 && (
        <ul className="flex max-w-[70vw] flex-wrap justify-center gap-1">
          {finished.map((p) => {
            const color = PLAYER_COLORS[p.colorIndex % PLAYER_COLORS.length];
            const place = p.placement ?? 0;
            return (
              <li
                key={p.id}
                className="royale-pop flex items-center gap-1 rounded-md border border-white/10 bg-[#0e1015]/85 px-2 py-0.5 text-[10px] text-[#f2ece1]"
              >
                {place === 1 ? (
                  <Flag className="h-3 w-3" style={{ color: PLACE_STYLE[0] }} />
                ) : null}
                <span className="font-bold" style={{ color: PLACE_STYLE[place - 1] ?? '#9ca3af' }}>
                  #{place}
                </span>
                <span className="h-2 w-2 rounded-xs" style={{ backgroundColor: color.css }} />
                <span className="max-w-[9ch] truncate">{p.displayName}</span>
                <span className="font-mono-tabular text-[#9ca3af]">{formatStopwatch(p.exitTimeMs ?? 0)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
