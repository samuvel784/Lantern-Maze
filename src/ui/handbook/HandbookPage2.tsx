import { Layers, Trophy, Zap } from 'lucide-react';

export default function HandbookPage2() {
  return (
    <div className="space-y-4">
      <div className="border-b border-[#d4a037]/25 pb-2">
        <h3 className="text-base font-bold text-[#f4c55b]">
          Core Game Modes & Labyrinth Progression
        </h3>
        <p className="text-xs text-[#b8a88a]">
          Explore solo or in squads across ancient architectures and procedural ruins.
        </p>
      </div>

      <div className="space-y-3 text-xs">
        <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3 space-y-1.5">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-[#f4c55b]" />
            <h4 className="font-bold text-[#f2ece1]">1. Campaign Mode (30 Mazes)</h4>
          </div>
          <p className="text-[#b8a88a] leading-relaxed text-[11px]">
            Progress through 30 hand-designed ancient labyrinths: The Sunken Vestibule,
            Desert Relics, Ashen Depths, Obsidian Core, Concrete Bunker, and Steel Labyrinth.
            Escape each level to unlock the next. Earn Gold, Silver, or Bronze medals against
            strict par times.
          </p>
        </div>

        <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3 space-y-1.5">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-[#f4c55b]" />
            <h4 className="font-bold text-[#f2ece1]">2. Squad Rooms (Co-op)</h4>
          </div>
          <p className="text-[#b8a88a] leading-relaxed text-[11px]">
            Create a private room, share its 6-letter code with friends and explore together
            (up to 4 players). Teammates can stand on timed pressure plates to open shortcut
            gates for one another. Anyone who finishes first can walk back in to guide the rest.
          </p>
        </div>

        <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3 space-y-1.5">
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-[#f7b08a]" />
            <h4 className="font-bold text-[#f2ece1]">3. Maze Royale (up to 4 players)</h4>
          </div>
          <p className="text-[#b8a88a] leading-relaxed text-[11px]">
            The host turns on Royale in the lobby. Everyone starts together and races to the
            hidden exit. The first player out wins, then everyone else has 60 seconds to
            escape before the standings are shown.
          </p>
        </div>
      </div>
    </div>
  );
}
