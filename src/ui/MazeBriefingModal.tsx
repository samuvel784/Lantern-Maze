import { Flag, Gem, Ghost, Lightbulb, Users } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { MazeBriefing } from '../../shared/storyLevels.ts';

interface MazeBriefingModalProps {
  briefing: MazeBriefing;
  /** Solo: the player starts the run. Squad: it just closes (the match is already running). */
  mode: 'solo' | 'squad';
  onStart: () => void;
  onCancel?: () => void;
  /** Squad briefings close by themselves after this many milliseconds. */
  autoCloseMs?: number;
}

const FEATURE_ICON = {
  ghost: Ghost,
  marble: Gem,
  royale: Flag,
  team: Users,
} as const;

const FEATURE_COLOR = {
  ghost: 'text-[#93c5fd] border-[#60a5fa]/40',
  marble: 'text-[#fcd34d] border-[#fbbf24]/40',
  royale: 'text-[#fdba74] border-[#f97316]/40',
  team: 'text-[#86efac] border-[#34d399]/40',
} as const;

/** Shown before a maze: what to do and which special rules are on. It never says where anything is hidden. */
export function MazeBriefingModal({ briefing, mode, onStart, onCancel, autoCloseMs }: MazeBriefingModalProps) {
  const [secondsLeft, setSecondsLeft] = useState(autoCloseMs ? Math.ceil(autoCloseMs / 1000) : null);
  // Keep the callback in a ref: depending on the inline onStart prop would restart
  // the countdown on every parent re-render.
  const onStartRef = useRef(onStart);
  onStartRef.current = onStart;

  useEffect(() => {
    if (!autoCloseMs) return;
    const startedAt = Date.now();
    const id = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((autoCloseMs - (Date.now() - startedAt)) / 1000));
      setSecondsLeft(left);
      if (left <= 0) {
        window.clearInterval(id);
        onStartRef.current();
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [autoCloseMs]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`How to play ${briefing.title}`}
      className="safe-area-hud absolute inset-0 z-[70] flex items-center justify-center bg-[#07090d]/85 p-2 sm:p-4"
    >
      <div className="flex max-h-full w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#d4a037]/45 bg-[#12151c] shadow-2xl">
        <div className="shrink-0 border-b border-white/10 px-5 py-3">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-wider">
            {briefing.chapterLabel && <span className="text-[#d4a037]">{briefing.chapterLabel}</span>}
            {briefing.tierLabel && (
              <span className="rounded border border-white/15 px-1.5 py-0.5 text-[#c6c1b8]">{briefing.tierLabel}</span>
            )}
            {!briefing.chapterLabel && <span className="text-[#d4a037]">Mission briefing</span>}
          </div>
          <h2 className="mt-1 font-display text-xl text-[#f2ece1] sm:text-2xl">{briefing.title}</h2>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-3 text-sm text-[#d2cec5]">
          <p className="leading-relaxed">{briefing.goal}</p>

          {briefing.features.length > 0 && (
            <ul className="space-y-1.5">
              {briefing.features.map((f) => {
                const Icon = FEATURE_ICON[f.key];
                return (
                  <li
                    key={f.key}
                    className={`flex items-start gap-2.5 rounded-lg border bg-[#0d1016] px-3 py-2 ${FEATURE_COLOR[f.key]}`}
                  >
                    <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="text-xs">
                      <span className="font-bold">{f.title}.</span>{' '}
                      <span className="text-[#c6c1b8]">{f.text}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}

          <ul className="space-y-1 text-xs text-[#9ca3af]">
            {briefing.tips.map((tip) => (
              <li key={tip} className="flex items-start gap-2">
                <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#d4a037]" aria-hidden="true" />
                <span>{tip}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-white/10 px-5 py-3">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border border-white/15 px-4 py-2 text-xs font-semibold text-[#c6c1b8] hover:bg-white/5"
            >
              Back
            </button>
          )}
          <button
            type="button"
            onClick={onStart}
            autoFocus
            className="rounded-xl bg-[#d4a037] px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-[#0e1014] hover:bg-[#e2b046]"
          >
            {mode === 'solo' ? 'Enter the maze' : secondsLeft !== null ? `Got it (${secondsLeft})` : 'Got it'}
          </button>
        </div>
      </div>
    </div>
  );
}
