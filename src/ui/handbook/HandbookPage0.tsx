import { Flame, Flashlight, Lock, MapPin, Radio } from 'lucide-react';
import type { LanternMode } from '../../../shared/types.ts';
import {
  LANTERN_COLOR_PRESETS,
  type LanternColorId,
} from '../../storage/SettingsStorage.ts';
import {
  getLanternColorRequirement,
  isLanternColorUnlocked,
  type UnlockBadge,
} from '../../storage/UnlockStorage.ts';

interface HandbookPage0Props {
  lanternMode: LanternMode;
  lanternColor: LanternColorId;
  touchMode: boolean;
  micActive: boolean;
  unlockBadges?: readonly UnlockBadge[];
  onToggleLanternMode?: () => void;
  onSelectLanternColor?: (color: LanternColorId) => void;
  onToggleMic?: () => void;
}

export default function HandbookPage0({
  lanternMode,
  lanternColor,
  touchMode,
  micActive,
  unlockBadges,
  onToggleLanternMode,
  onSelectLanternColor,
  onToggleMic,
}: HandbookPage0Props) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between border-b border-[#d4a037]/25 pb-2">
        <div>
          <h3 className="text-base font-bold text-[#f4c55b]">
            Expedition Pack & Gear Slots
          </h3>
          <p className="text-xs text-[#b8a88a]">
            The explorer carries a leather rucksack equipped for survival in dark labyrinths.
          </p>
        </div>
        <div className="rounded-lg border border-[#d4a037]/40 bg-[#251a10] px-2.5 py-1 text-center">
          <span className="text-[10px] uppercase font-bold text-[#f4c55b]">Pack Weight</span>
          <p className="text-xs font-mono font-bold text-[#f2ece1]">Light (Full Sprint)</p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Lantern item card */}
        <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#332213] text-[#f4c55b]">
                <Flashlight className="h-4 w-4" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-[#f2ece1]">Expedition Lantern</h4>
                <span className="text-[10px] text-[#4ad295] font-semibold">
                  Wide 16m · Focused 30m
                </span>
              </div>
            </div>
            {onToggleLanternMode && (
              <button
                type="button"
                onClick={onToggleLanternMode}
                className="rounded-md border border-[#d4a037]/50 bg-[#291e12] px-2.5 py-1 text-xs font-bold text-[#f4c55b] transition-colors hover:border-[#f4c55b]"
              >
                {lanternMode === 'wide' ? (touchMode ? 'Wide Flood (16m)' : 'Wide Flood (16m) [G]') : (touchMode ? 'Focused Spot (30m)' : 'Focused Spot (30m) [G]')}
              </button>
            )}
          </div>
          <p className="text-[11px] text-[#b8a88a] leading-relaxed">
            {touchMode ? 'Every run starts with the lantern OFF. Tap the HUD light button to toggle it ON and OFF. Choose Wide Flood (16m) or Focused Spot Beam (30m) in Settings. Switch it off to navigate stealthily with natural ambient sight.' : 'Every run starts with the lantern OFF. Press G (or gamepad B / D-pad Up, or the HUD light button) to toggle it ON and OFF. Choose Wide Flood (16m) or Focused Spot Beam (30m) in Settings. Switch it off to navigate stealthily with natural ambient sight.'}
          </p>
          {onSelectLanternColor && (
            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/5 text-[11px]">
              <span className="text-[#a39480]">Beam Tint:</span>
              <div className="flex items-center gap-1.5">
                {LANTERN_COLOR_PRESETS.map((preset) => {
                  const selected = lanternColor === preset.id;
                  const unlocked = !unlockBadges || isLanternColorUnlocked(preset.id, unlockBadges);
                  const requirement = unlockBadges
                    ? getLanternColorRequirement(preset.id, unlockBadges)
                    : null;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={!unlocked}
                      onClick={() => onSelectLanternColor(preset.id)}
                      title={
                        unlocked
                          ? `${preset.label} (${preset.tone})`
                          : `${preset.label} - Locked: ${requirement ?? 'Earn the matching badge'}`
                      }
                      aria-label={
                        unlocked
                          ? `Set lantern color to ${preset.label} (${preset.tone})`
                          : `${preset.label} lantern color locked: ${requirement ?? 'earn the matching badge'}`
                      }
                      aria-pressed={selected}
                      className={`relative flex h-4 w-4 items-center justify-center rounded-full border transition-transform ${
                        selected
                          ? 'scale-110 border-[#f4c55b] ring-2 ring-[#f4c55b]/45'
                          : unlocked
                            ? 'border-white/25 hover:scale-105'
                            : 'cursor-not-allowed border-white/15 opacity-45'
                      }`}
                      style={{ backgroundColor: preset.hex }}
                    >
                      {!unlocked && (
                        <Lock className="h-2 w-2 text-[#0e1014]" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Trail Markers card */}
        <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3.5 space-y-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#332213] text-[#f4c55b]">
              <Flame className="h-4 w-4" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-[#f2ece1]">Trail Markers & Flares</h4>
              <span className="text-[10px] text-[#f4c55b]">4 Charges (Recharges Over Time)</span>
            </div>
          </div>
          <p className="text-[11px] text-[#b8a88a] leading-relaxed">
            {touchMode
              ? 'Tap the Flare button while facing a wall to scribe chalk marks, or aim ahead in corridors to drop a glowing flare visible through fog.'
              : 'Press [Q] while facing a wall to scribe chalk marks, or aim ahead in corridors to drop a glowing flare visible through fog.'}
          </p>
          <div className="flex gap-2 text-[10px] font-mono text-[#c7b99c] pt-1 border-t border-white/5">
            <span>{touchMode ? 'Chalk / Flare' : '[Q] Chalk / Flare'}</span>
            <span>·</span>
            <span>{touchMode ? '3D Ping' : '[V] 3D Ping'}</span>
          </div>
        </div>

        {/* Spatial Radar & Pings */}
        <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3.5 space-y-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#332213] text-[#f4c55b]">
              <MapPin className="h-4 w-4" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-[#f2ece1]">Spatial Echo Pings</h4>
              <span className="text-[10px] text-[#4ad295]">Wall & Gate Highlighting</span>
            </div>
          </div>
          <p className="text-[11px] text-[#b8a88a] leading-relaxed">
            {touchMode
              ? 'Tap the Ping button while looking at walls, gates, pressure plates, or relics. Sends a 3D acoustic ping that alerts all squadmates with precise distance.'
              : 'Press [V] or Middle Mouse Click while looking at walls, gates, pressure plates, or relics. Sends a 3D acoustic ping that alerts all squadmates with precise distance.'}
          </p>
        </div>

        {/* Field Radio & Comms */}
        <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#332213] text-[#f4c55b]">
                <Radio className="h-4 w-4" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-[#f2ece1]">Field Voice Radio</h4>
                <span className="text-[10px] text-[#c7b99c]">Spatial WebRTC Audio</span>
              </div>
            </div>
            {onToggleMic && (
              <button
                type="button"
                onClick={onToggleMic}
                className={`px-2.5 py-1 rounded-md text-xs font-bold transition-all ${
                  micActive
                    ? 'border border-[#4ad295]/60 bg-[#0d2117] text-[#4ad295]'
                    : 'border border-white/20 bg-[#16120d] text-[#9ca3af]'
                }`}
              >
                {micActive ? 'Mic ON' : 'Mic Muted'}
              </button>
            )}
          </div>
          <p className="text-[11px] text-[#b8a88a] leading-relaxed">
            Hands-free peer-to-peer voice channel with realistic 3D acoustic falloff. Teammates
            sound closer as you approach and muffled behind thick labyrinth walls.
          </p>
        </div>
      </div>
    </div>
  );
}
