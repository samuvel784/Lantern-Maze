interface HandbookPage4Props {
  touchMode: boolean;
}

export default function HandbookPage4({ touchMode }: HandbookPage4Props) {
  return (
    <div className="space-y-4">
      <div className="border-b border-[#d4a037]/25 pb-2">
        <h3 className="text-base font-bold text-[#f4c55b]">
          Labyrinth Mechanisms & Navigation Secrets
        </h3>
        <p className="text-xs text-[#b8a88a]">
          Ancient devices engineered into the floor and walls of each ruin.
        </p>
      </div>

      <div className="space-y-3 text-xs">
        <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3 space-y-1.5">
          <h4 className="font-bold text-[#f4c55b]">Pressure Plates (Golden Glyphs)</h4>
          <p className="text-[#b8a88a] text-[11px] leading-relaxed">
            Stepping on a golden pressure plate lowers heavy stone shortcut gates. Once you
            step off, an 18-second latch countdown begins before the gate slides closed again.
            In co-op, teammates can hold plates for each other.
          </p>
        </div>

        <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3 space-y-1.5">
          <h4 className="font-bold text-[#f4c55b]">Lever Switches</h4>
          <p className="text-[#b8a88a] text-[11px] leading-relaxed">
            {touchMode
              ? 'Mounted on stone pillars. Approach within 3 meters and tap the on-screen prompt to throw the lever. Activates a 24-second gate mechanism.'
              : 'Mounted on stone pillars. Approach within 3 meters and press [E] to throw the lever. Activates a 24-second gate mechanism.'}
          </p>
        </div>

        <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3 space-y-1.5">
          <h4 className="font-bold text-[#f4c55b]">Celestial Exit Proximity Chime</h4>
          <p className="text-[#b8a88a] text-[11px] leading-relaxed">
            Listen to the ambient audio! A celestial harmonic chime rings with increasing
            frequency and pitch whenever you are within 9.5 meters of the exit gateway. Follow
            the melody when lost.
          </p>
        </div>

        <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3 space-y-1.5">
          <h4 className="font-bold text-[#f4c55b]">Wall Collisions & Sound Cues</h4>
          <p className="text-[#b8a88a] text-[11px] leading-relaxed">
            Bumping into walls at sprint speed dampens momentum with a soft stone thud. Footstep
            audio reflects ground materials: wet stone splashes, limestone echoes, and metallic
            grates.
          </p>
        </div>
      </div>
    </div>
  );
}
