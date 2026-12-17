import { Play, Sparkles } from 'lucide-react';

interface IntroScreenProps {
  onContinue: () => void;
  onSkip: () => void;
}

export function IntroScreen({ onContinue, onSkip }: IntroScreenProps) {
  return (
    <div className="safe-area-hud absolute inset-0 z-50 flex items-center justify-center bg-[#06070a]/96 p-4 sm:p-6 overflow-y-auto">
      <div className="flex max-h-full w-full max-w-3xl flex-col rounded-2xl border border-[#d4a037]/40 bg-[#0e1014] p-6 sm:p-8 shadow-2xl">
        {/* Header */}
        <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-4">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-6 w-6 text-[#d4a037]" />
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-wider text-[#f4c55b]">
              LANTERN MAZE
            </h1>
          </div>
          <button
            type="button"
            onClick={onSkip}
            className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-[#9ca3af] hover:border-white/30 hover:text-[#f2ece1]"
          >
            Skip Intro
          </button>
        </div>

        {/* Cinematic Scroll Content */}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto space-y-4 pr-1 text-sm sm:text-base leading-relaxed text-[#dcd6cb]">
          <p className="font-serif italic text-[#f2ece1]">
            Beyond the familiar roads lie vast labyrinths built across forgotten landscapes.
          </p>

          <p>
            Towering walls divide ancient stone fields, dense forests, frozen plains, desert ruins
            and strange abandoned places.
          </p>

          <p className="font-semibold text-[#f4c55b]">
            There are no roofs above you. Only the open sky.
          </p>

          <p>
            The sun rises, darkness falls, rain washes across the walls, fog hides distant paths and snow
            transforms the frozen regions.
          </p>

          <p>
            Every maze has been designed. Every passage has a purpose. But the way to the exit is
            yours to discover.
          </p>

          <p>
            Enter alone or explore with your teammates. Choose your environment. Study your
            surroundings. Remember your route.
          </p>

          <p>
            A wrong turn may lead to another dead end. The only way out is to keep exploring.
          </p>

          <div className="rounded-xl border border-[#d4a037]/30 bg-[#16140d] p-4 text-center">
            <p className="font-display text-sm font-bold tracking-widest text-[#f4c55b]">
              THE MAZE IS OPEN.
            </p>
            <p className="font-display text-sm font-bold tracking-widest text-[#4ad295] mt-1">
              THE EXIT IS YOUR OBJECTIVE.
            </p>
          </div>
        </div>

        {/* Footer CTA */}
        <div className="mt-6 flex items-center justify-end border-t border-white/10 pt-4">
          <button
            type="button"
            onClick={onContinue}
            className="flex items-center gap-2 rounded-xl bg-[#d4a037] px-8 py-3 text-sm font-bold uppercase tracking-wider text-[#0e1014] shadow-lg hover:bg-[#e2b046]"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>Enter Lantern Maze</span>
          </button>
        </div>
      </div>
    </div>
  );
}
