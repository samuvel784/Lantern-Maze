import {
  Compass,
  Eye,
  Flashlight,
  Footprints,
  Ghost,
  Lock,
  Mic,
  MicOff,
  Palette,
  RotateCcw,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import type { LanternMode, MazeRuleConfig } from '../../../shared/types.ts';
import {
  FOOTSTEP_SOUND_OPTIONS,
  LANTERN_COLOR_PRESETS,
  getFootstepSoundOption,
  getLanternColorPreset,
  type FootstepSoundStyle,
  type LanternColorId,
} from '../../storage/SettingsStorage.ts';
import {
  getLanternColorRequirement,
  isLanternColorUnlocked,
  type UnlockBadge,
} from '../../storage/UnlockStorage.ts';

type ResetSection = 'lantern' | 'audio';

interface HandbookPage5Props {
  lanternMode: LanternMode;
  lanternColor: LanternColorId;
  footstepSound: FootstepSoundStyle;
  ambientVolume: number;
  showCompass: boolean;
  rules: MazeRuleConfig;
  micActive: boolean;
  speakerEnabled: boolean;
  touchMode: boolean;
  highlightedSectionId: string | null;
  justResetSection: ResetSection | null;
  unlockBadges?: readonly UnlockBadge[];
  onToggleLanternMode?: () => void;
  onSelectLanternColor?: (color: LanternColorId) => void;
  onChangeAmbientVolume?: (volume: number) => void;
  onSelectFootstepSound?: (style: FootstepSoundStyle) => void;
  onToggleShowCompass?: () => void;
  onChangeRules?: (rules: MazeRuleConfig) => void;
  onToggleMic?: () => void;
  onToggleSpeaker?: () => void;
  onResetLanternSettings?: () => void;
  onResetAudioSettings?: () => void;
  triggerSectionResetFeedback: (section: ResetSection) => void;
}

export default function HandbookPage5({
  lanternMode,
  lanternColor,
  footstepSound,
  ambientVolume,
  showCompass,
  rules,
  micActive,
  speakerEnabled,
  touchMode,
  highlightedSectionId,
  justResetSection,
  unlockBadges,
  onToggleLanternMode,
  onSelectLanternColor,
  onChangeAmbientVolume,
  onSelectFootstepSound,
  onToggleShowCompass,
  onChangeRules,
  onToggleMic,
  onToggleSpeaker,
  onResetLanternSettings,
  onResetAudioSettings,
  triggerSectionResetFeedback,
}: HandbookPage5Props) {
  const activeColorPreset = getLanternColorPreset(lanternColor);
  const activeFootstepOption = getFootstepSoundOption(footstepSound);
  return (
    <div className="space-y-5">
      <div className="border-b border-[#d4a037]/25 pb-2">
        <h3 className="text-base font-bold text-[#f4c55b]">
          Interactive Feature Toggles
        </h3>
        <p className="text-xs text-[#b8a88a]">
          Directly toggle game mechanisms, equipment, and accessibility preferences.
        </p>
      </div>

      {/* Lantern Controls Section */}
      <div
        id="handbook-section-lantern"
        className={`space-y-2.5 rounded-xl transition-all duration-300 ${
          highlightedSectionId === 'handbook-section-lantern'
            ? 'ring-2 ring-[#f4c55b]/80 bg-[#261c11]/65 p-2.5 -m-2.5'
            : ''
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#d4a037]">
            <Flashlight className="h-3.5 w-3.5" />
            <span>Lantern Controls</span>
          </div>
          {onResetLanternSettings && (
            <div className="flex items-center gap-2">
              {justResetSection === 'lantern' && (
                <span className="text-[10px] font-semibold text-[#4ad295]">
                  Defaults restored
                </span>
              )}
              <button
                type="button"
                onClick={() => {
                  onResetLanternSettings();
                  triggerSectionResetFeedback('lantern');
                }}
                aria-label="Reset Lantern Controls page to defaults"
                className="inline-flex items-center gap-1 rounded-md border border-[#d4a037]/40 bg-[#251a10] px-2 py-1 text-[11px] font-semibold text-[#f4c55b] hover:border-[#f4c55b] hover:bg-[#322313] transition-colors"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset Page</span>
              </button>
            </div>
          )}
        </div>

        {/* Lantern light cycle toggle */}
        {onToggleLanternMode && (
          <div className="flex items-center justify-between rounded-xl border border-[#d4a037]/35 bg-[#1f170f] px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <Flashlight className="h-4 w-4 text-[#f4c55b]" />
              <div>
                <span className="text-xs font-bold text-[#f2ece1]">{touchMode ? 'Lantern Light' : 'Lantern Light [G]'}</span>
                <p className="text-[10px] text-[#b8a88a]">
                  Starts OFF - toggle ON / OFF with your configured Wide or Spot beam
                </p>
              </div>
            </div>
            <span className="rounded-lg border border-[#d4a037]/50 bg-[#291e12] px-3 py-1 text-xs font-bold text-[#f4c55b]">
              {lanternMode === 'wide' ? 'Wide (16m)' : 'Spot (30m)'}
            </span>
          </div>
        )}

        {/* Lantern Color tint palette */}
        {onSelectLanternColor && (
          <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] px-3.5 py-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Palette className="h-4 w-4 text-[#f4c55b]" />
                <div>
                  <span className="text-xs font-bold text-[#f2ece1]">Lantern Color</span>
                  <p className="text-[10px] text-[#b8a88a]">
                    Tint applied to your wide floodlight and focused spot beam
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-md border border-[#d4a037]/35 bg-[#16100a] px-2 py-0.5 text-[11px] font-semibold text-[#f4c55b]">
                <span
                  className="h-2.5 w-2.5 rounded-full border border-white/30"
                  style={{ backgroundColor: activeColorPreset.hex }}
                />
                {activeColorPreset.label} · {activeColorPreset.tone}
              </span>
            </div>

            <div
              role="radiogroup"
              aria-label="Lantern Color"
              className="grid grid-cols-2 sm:grid-cols-5 gap-2"
            >
              {LANTERN_COLOR_PRESETS.map((preset) => {
                const active = lanternColor === preset.id;
                const unlocked = !unlockBadges || isLanternColorUnlocked(preset.id, unlockBadges);
                const requirement = unlockBadges
                  ? getLanternColorRequirement(preset.id, unlockBadges)
                  : null;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    role="radio"
                    disabled={!unlocked}
                    aria-checked={active}
                    title={
                      unlocked
                        ? `${preset.label} (${preset.tone})`
                        : `${preset.label} - Locked: ${requirement ?? 'Earn the matching badge'}`
                    }
                    onClick={() => onSelectLanternColor(preset.id)}
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-all ${
                      active
                        ? 'border-[#d4a037] bg-[#2f2214] text-[#f4c55b] shadow-sm'
                        : unlocked
                          ? 'border-white/10 bg-[#15100a] text-[#dcd6cb] hover:border-[#d4a037]/50 hover:bg-[#221910]'
                          : 'cursor-not-allowed border-white/5 bg-[#100d09] text-[#786b58] opacity-55'
                    }`}
                  >
                    <span
                      className="h-4 w-4 shrink-0 rounded-full border border-white/30 shadow-inner"
                      style={{
                        backgroundColor: preset.hex,
                        boxShadow: active ? `0 0 8px ${preset.hex}80` : undefined,
                      }}
                    />
                    {!unlocked && <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />}
                    <span className="min-w-0 leading-tight">
                      <span className="block truncate text-[11px] font-bold">
                        {preset.label}
                      </span>
                      <span className="block text-[9px] uppercase tracking-wide text-[#a39480]">
                        {preset.tone}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Audio Settings Section */}
      {(onToggleMic ||
        onToggleSpeaker ||
        onChangeAmbientVolume ||
        onSelectFootstepSound ||
        onResetAudioSettings) && (
        <div
          id="handbook-section-audio"
          className={`space-y-2.5 rounded-xl transition-all duration-300 ${
            highlightedSectionId === 'handbook-section-audio'
              ? 'ring-2 ring-[#f4c55b]/80 bg-[#261c11]/65 p-2.5 -m-2.5'
              : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#d4a037]">
              <Volume2 className="h-3.5 w-3.5" />
              <span>Audio Settings</span>
            </div>
            {onResetAudioSettings && (
              <div className="flex items-center gap-2">
                {justResetSection === 'audio' && (
                  <span className="text-[10px] font-semibold text-[#4ad295]">
                    Defaults restored
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onResetAudioSettings();
                    triggerSectionResetFeedback('audio');
                  }}
                  aria-label="Reset Audio Settings page to defaults"
                  className="inline-flex items-center gap-1 rounded-md border border-[#d4a037]/40 bg-[#251a10] px-2 py-1 text-[11px] font-semibold text-[#f4c55b] hover:border-[#f4c55b] hover:bg-[#322313] transition-colors"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Reset Page</span>
                </button>
              </div>
            )}
          </div>

          {/* Microphone toggle */}
          {onToggleMic && (
            <div className="flex items-center justify-between rounded-xl border border-[#d4a037]/35 bg-[#1f170f] px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                {micActive ? (
                  <Mic className="h-4 w-4 text-[#4ad295]" />
                ) : (
                  <MicOff className="h-4 w-4 text-[#9ca3af]" />
                )}
                <div>
                  <span className="text-xs font-bold text-[#f2ece1]">Team Voice Microphone</span>
                  <p className="text-[10px] text-[#b8a88a]">Spatial voice channel</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onToggleMic}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                  micActive
                    ? 'border border-[#4ad295]/60 bg-[#0d2117] text-[#4ad295]'
                    : 'border border-white/20 bg-[#16120d] text-[#9ca3af]'
                }`}
              >
                {micActive ? 'Mic Active' : 'Mic Muted'}
              </button>
            </div>
          )}

          {/* Speaker audio toggle */}
          {onToggleSpeaker && (
            <div className="flex items-center justify-between rounded-xl border border-[#d4a037]/35 bg-[#1f170f] px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                {speakerEnabled ? (
                  <Volume2 className="h-4 w-4 text-[#4ad295]" />
                ) : (
                  <VolumeX className="h-4 w-4 text-[#9ca3af]" />
                )}
                <div>
                  <span className="text-xs font-bold text-[#f2ece1]">Master Speaker Sound</span>
                  <p className="text-[10px] text-[#b8a88a]">Game atmosphere & teammates</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onToggleSpeaker}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                  speakerEnabled
                    ? 'border border-[#4ad295]/60 bg-[#0d2117] text-[#4ad295]'
                    : 'border border-white/20 bg-[#16120d] text-[#9ca3af]'
                }`}
              >
                {speakerEnabled ? 'Sound ON' : 'Muted'}
              </button>
            </div>
          )}

          {/* Ambient Maze Soundscape Volume Slider */}
          {onChangeAmbientVolume && (
            <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] px-3.5 py-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Wind className="h-4 w-4 text-[#f4c55b]" />
                  <div>
                    <span className="text-xs font-bold text-[#f2ece1]">
                      Ambient Maze Soundscape
                    </span>
                    <p className="text-[10px] text-[#b8a88a]">
                      Balance wind &amp; weather ambience separately from footsteps and voice chat
                    </p>
                  </div>
                </div>
                <span className="font-mono text-xs font-bold text-[#f4c55b] bg-[#16100a] border border-[#d4a037]/35 px-2 py-0.5 rounded-md">
                  {Math.round(ambientVolume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={ambientVolume}
                aria-label="Ambient Maze Soundscape Volume"
                onChange={(e) => onChangeAmbientVolume(Number(e.target.value))}
                className="w-full accent-[#d4a037] cursor-pointer"
              />
            </div>
          )}

          {/* Footstep Sound Selector */}
          {onSelectFootstepSound && (
            <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] px-3.5 py-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Footprints className="h-4 w-4 text-[#f4c55b]" />
                  <div>
                    <span className="text-xs font-bold text-[#f2ece1]">
                      Footstep Sound
                    </span>
                    <p className="text-[10px] text-[#b8a88a]">
                      Choose stride weight for stealth or corridor atmosphere
                    </p>
                  </div>
                </div>
                <span className="rounded-md border border-[#d4a037]/35 bg-[#16100a] px-2 py-0.5 text-[11px] font-semibold text-[#f4c55b]">
                  {activeFootstepOption.label}
                </span>
              </div>

              <div
                role="radiogroup"
                aria-label="Footstep Sound"
                className="grid grid-cols-1 sm:grid-cols-3 gap-2"
              >
                {FOOTSTEP_SOUND_OPTIONS.map((option) => {
                  const selected = footstepSound === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => onSelectFootstepSound(option.id)}
                      className={`flex flex-col items-start rounded-lg border px-2.5 py-2 text-left transition-all ${
                        selected
                          ? 'border-[#d4a037] bg-[#2f2214] text-[#f4c55b] shadow-sm'
                          : 'border-white/10 bg-[#15100a] text-[#dcd6cb] hover:border-[#d4a037]/50 hover:bg-[#221910]'
                      }`}
                    >
                      <span className="text-[11px] font-bold leading-tight">
                        {option.label}
                      </span>
                      <span className="mt-0.5 text-[10px] leading-snug text-[#a39480]">
                        {option.description}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* HUD & Gameplay Rules Section */}
      {(onToggleShowCompass || onChangeRules) && (
        <div
          id="handbook-section-hud"
          className={`space-y-2.5 rounded-xl transition-all duration-300 ${
            highlightedSectionId === 'handbook-section-hud'
              ? 'ring-2 ring-[#f4c55b]/80 bg-[#261c11]/65 p-2.5 -m-2.5'
              : ''
          }`}
        >
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#d4a037]">
            <Compass className="h-3.5 w-3.5" />
            <span>HUD &amp; Gameplay Rules</span>
          </div>

          {/* Persistent HUD Compass Bar Toggle */}
          {onToggleShowCompass && (
            <div className="flex items-center justify-between rounded-xl border border-[#d4a037]/35 bg-[#1f170f] px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <Compass className="h-4 w-4 text-[#f4c55b]" />
                <div>
                  <span className="text-xs font-bold text-[#f2ece1]">Show Compass</span>
                  <p className="text-[10px] text-[#b8a88a]">
                    Persistent top HUD directional compass bar during exploration
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-pressed={showCompass}
                onClick={onToggleShowCompass}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                  showCompass
                    ? 'border border-[#4ad295]/60 bg-[#0d2117] text-[#4ad295]'
                    : 'border border-white/20 bg-[#16120d] text-[#9ca3af]'
                }`}
              >
                {showCompass ? 'ON' : 'OFF'}
              </button>
            </div>
          )}

          {/* Ghost PB Racer */}
          {onChangeRules && (
            <div className="flex items-center justify-between rounded-xl border border-[#d4a037]/35 bg-[#1f170f] px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <Ghost className="h-4 w-4 text-[#f7b08a]" />
                <div>
                  <span className="text-xs font-bold text-[#f2ece1]">Personal Best Ghost</span>
                  <p className="text-[10px] text-[#b8a88a]">Translucent runner shadow</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onChangeRules({ ...rules, ghostEnabled: !rules.ghostEnabled })
                }
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                  rules.ghostEnabled
                    ? 'border border-[#4ad295]/60 bg-[#0d2117] text-[#4ad295]'
                    : 'border border-white/20 bg-[#16120d] text-[#9ca3af]'
                }`}
              >
                {rules.ghostEnabled ? 'Enabled' : 'Disabled'}
              </button>
            </div>
          )}

          {/* Relic Hunt Mode rule */}
          {onChangeRules && (
            <div className="flex items-center justify-between rounded-xl border border-[#d4a037]/35 bg-[#1f170f] px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <Eye className="h-4 w-4 text-[#f4c55b]" />
                <div>
                  <span className="text-xs font-bold text-[#f2ece1]">Relic Collection Rule</span>
                  <p className="text-[10px] text-[#b8a88a]">Exit locked until all relics gathered</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onChangeRules({ ...rules, relicHunt: !rules.relicHunt })
                }
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                  rules.relicHunt
                    ? 'border border-[#4ad295]/60 bg-[#0d2117] text-[#4ad295]'
                    : 'border border-white/20 bg-[#16120d] text-[#9ca3af]'
                }`}
              >
                {rules.relicHunt ? 'Relic Hunt' : 'Standard'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
