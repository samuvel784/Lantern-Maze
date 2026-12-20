import { t } from '../i18n/index.ts';
import { Play, Sparkles } from 'lucide-react';

interface IntroScreenProps {
  onContinue: () => void;
  onSkip: () => void;
}

/** Short first-run welcome. The full world-building is discovered in the mazes themselves. */
export function IntroScreen({ onContinue, onSkip }: IntroScreenProps) {
  return (
    <div className="safe-area-hud absolute inset-0 z-50 flex items-center justify-center bg-[#06070a]/96 p-3 sm:p-6 overflow-y-auto">
      <div className="flex max-h-full w-full max-w-xl flex-col rounded-2xl border border-[#d4a037]/40 bg-[#0e1014] p-4 sm:p-6 shadow-2xl">
        {/* Header */}
        <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-5 w-5 text-[#d4a037]" />
            <h1 className="font-display text-lg sm:text-2xl font-bold tracking-wider text-[#f4c55b]">
              LANTERN MAZE
            </h1>
          </div>
          <button
            type="button"
            onClick={onSkip}
            className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-[#9ca3af] hover:border-white/30 hover:text-[#f2ece1]"
          >
            {t('intro.skip')}
          </button>
        </div>

        {/* Short welcome copy */}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto space-y-3 pr-1 text-sm sm:text-base leading-relaxed text-[#dcd6cb]">
          <p className="font-serif italic text-[#f2ece1]">
            {t('intro.tagline1')}
          </p>
          <p>
            Every maze is designed by hand, and every passage has a purpose. Explore alone or with
            teammates, remember your route, and find the exit gate.
          </p>
          <div className="rounded-xl border border-[#d4a037]/30 bg-[#16140d] p-3 text-center">
            <p className="font-display text-xs sm:text-sm font-bold tracking-widest text-[#f4c55b]">
              THE MAZE IS OPEN.
            </p>
            <p className="font-display text-xs sm:text-sm font-bold tracking-widest text-[#4ad295] mt-1">
              {t('intro.tagline2')}
            </p>
          </div>
        </div>

        {/* Footer CTA */}
        <div className="mt-4 flex items-center justify-end border-t border-white/10 pt-3">
          <button
            type="button"
            onClick={onContinue}
            className="flex items-center gap-2 rounded-xl bg-[#d4a037] px-6 py-2.5 text-sm font-bold uppercase tracking-wider text-[#0e1014] shadow-lg hover:bg-[#e2b046]"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>{t('intro.enter')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
