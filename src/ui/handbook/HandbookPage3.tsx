import { Eye, Ghost, Layers, Sparkles } from 'lucide-react';

export default function HandbookPage3() {
  return (
    <div className="space-y-4">
      <div className="border-b border-[#d4a037]/25 pb-2">
        <h3 className="text-base font-bold text-[#f4c55b]">
          Special Challenges & Secret Trials
        </h3>
        <p className="text-xs text-[#b8a88a]">
          Push your spatial navigation skills with daily challenges and dynamic rules.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3.5 space-y-2">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#332213] text-[#f4c55b]">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h4 className="font-bold text-[#f2ece1]">Daily Trial</h4>
              <span className="text-[10px] text-[#4ad295]">Shared Global Seed</span>
            </div>
          </div>
          <p className="text-[11px] text-[#b8a88a] leading-relaxed">
            A deterministic procedural maze updated every midnight (UTC). All players
            worldwide face the exact same layout, weather, and par time for that date.
            Compete for the day's record! It does not change campaign progress.
          </p>
        </div>

        <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3.5 space-y-2">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#332213] text-[#f4c55b]">
              <Layers className="h-4 w-4" />
            </div>
            <div>
              <h4 className="font-bold text-[#f2ece1]">Endless Generator</h4>
              <span className="text-[10px] text-[#f4c55b]">Infinite Variations</span>
            </div>
          </div>
          <p className="text-[11px] text-[#b8a88a] leading-relaxed">
            Generate infinite labyrinths by picking your preferred size (Compact, Standard,
            Grand), difficulty tier, material theme and weather. The seed code is
            shareable: the same seed always builds the same maze, and each seed keeps its
            own best time and ghost.
          </p>
        </div>

        <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3.5 space-y-2">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#332213] text-[#f7b08a]">
              <Ghost className="h-4 w-4" />
            </div>
            <div>
              <h4 className="font-bold text-[#f2ece1]">Ghost Racing (PB)</h4>
              <span className="text-[10px] text-[#c7b99c]">Race Your Own Shadow</span>
            </div>
          </div>
          <p className="text-[11px] text-[#b8a88a] leading-relaxed">
            Your personal best run is recorded as a path (about ten samples per second).
            When replaying a maze, your translucent ghost runs beside you so you can shave
            seconds off your record. It is a pace guide only and never blocks you.
          </p>
        </div>

        <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3.5 space-y-2">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#332213] text-[#f4c55b]">
              <Eye className="h-4 w-4" />
            </div>
            <div>
              <h4 className="font-bold text-[#f2ece1]">Relic Hunt Mode</h4>
              <span className="text-[10px] text-[#4ad295]">Sealed Exit Portals</span>
            </div>
          </div>
          <p className="text-[11px] text-[#b8a88a] leading-relaxed">
            Ancient glowing relics are scattered throughout the corridors. The exit archway
            remains sealed by heavy stone runes until every relic has been collected!
          </p>
        </div>
      </div>
    </div>
  );
}
