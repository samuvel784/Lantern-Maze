import { readDeviceProfile } from '../utils/deviceProfile.ts';
import { sanitizeLanguage, type Language } from '../i18n/index.ts';
import type { StorageLike } from './ProfileStorage.ts';
import type {
  GraphicsQuality,
  LanternMode,
  TimeOfDayPreset,
  WeatherOverride,
} from '../../shared/types.ts';

export type SprintMode = 'hold' | 'toggle';
export type TorchFlickerMode = 'off' | 'subtle' | 'natural';
/** Device mode: Mobile always shows on-screen controllers; PC/Laptop hides them for keyboard & mouse. */
export type TouchControlsMode = 'mobile' | 'pc';
export type ResolutionScale = 0.65 | 0.8 | 1.0 | 1.25;
export type TargetFps = 30 | 60 | 0; // 0 = Native
export type ShadowDistanceMode = 'off' | 'near' | 'wide';
export type AgeGroupSetting = 'under_13' | '13_17' | '18_plus';
export type LanternColorId =
  | 'warm'
  | 'ember'
  | 'natural'
  | 'cool'
  | 'frost'
  | 'moss'
  | 'royal'
  | 'starlight';

export interface LanternColorPreset {
  id: LanternColorId;
  label: string;
  tone: 'Warm' | 'Natural' | 'Cool';
  kelvin: number;
  hex: string;
  spotHex: string;
  ambientHex: string;
  /** Earned tint: requires this badge from UnlockStorage to be unlocked. */
  unlockBadgeId?: string;
}

export const LANTERN_COLOR_PRESETS: readonly LanternColorPreset[] = [
  {
    id: 'warm',
    label: 'Amber',
    tone: 'Warm',
    kelvin: 2900,
    hex: '#ffaa4c',
    spotHex: '#ffd79e',
    ambientHex: '#f5b873',
  },
  {
    id: 'ember',
    label: 'Hearth',
    tone: 'Warm',
    kelvin: 2300,
    hex: '#ff7b3d',
    spotHex: '#ffb98c',
    ambientHex: '#e88b5a',
  },
  {
    id: 'natural',
    label: 'Natural',
    tone: 'Natural',
    kelvin: 4800,
    hex: '#fff1d6',
    spotHex: '#fff9eb',
    ambientHex: '#efe8da',
  },
  {
    id: 'cool',
    label: 'Moonlit',
    tone: 'Cool',
    kelvin: 6800,
    hex: '#9ad0ff',
    spotHex: '#cfe9ff',
    ambientHex: '#8cbde8',
  },
  {
    id: 'frost',
    label: 'Glacier',
    tone: 'Cool',
    kelvin: 8200,
    hex: '#7ee3cf',
    spotHex: '#bdf5ea',
    ambientHex: '#7ad1c0',
  },
  {
    id: 'moss',
    label: 'Mossfire',
    tone: 'Natural',
    kelvin: 4500,
    hex: '#b9e06a',
    spotHex: '#e2f5b4',
    ambientHex: '#9cc45c',
    unlockBadgeId: 'pathfinder',
  },
  {
    id: 'royal',
    label: 'Amethyst',
    tone: 'Cool',
    kelvin: 7500,
    hex: '#b07cff',
    spotHex: '#d9c2ff',
    ambientHex: '#9a72e0',
    unlockBadgeId: 'gold-collector',
  },
  {
    id: 'starlight',
    label: 'Starlight',
    tone: 'Cool',
    kelvin: 9000,
    hex: '#d6e4ff',
    spotHex: '#f0f6ff',
    ambientHex: '#bcd0f5',
    unlockBadgeId: 'labyrinth-master',
  },
];

export function sanitizeLanternColor(value: unknown): LanternColorId {
  if (
    value === 'warm' ||
    value === 'ember' ||
    value === 'natural' ||
    value === 'cool' ||
    value === 'frost' ||
    value === 'moss' ||
    value === 'royal' ||
    value === 'starlight'
  ) {
    return value;
  }
  return 'warm';
}

export function getLanternColorPreset(id: LanternColorId): LanternColorPreset {
  return LANTERN_COLOR_PRESETS.find((preset) => preset.id === id) ?? LANTERN_COLOR_PRESETS[0];
}

export type FootstepSoundStyle = 'soft_leather' | 'hard_boots' | 'quiet_phantom';

export interface FootstepSoundOption {
  id: FootstepSoundStyle;
  label: string;
  description: string;
  thumpMultiplier: number;
  tapMultiplier: number;
  echoMultiplier: number;
  cutoffScale: number;
  freqShift: number;
  attackMs: number;
}

export const FOOTSTEP_SOUND_OPTIONS: readonly FootstepSoundOption[] = [
  {
    id: 'soft_leather',
    label: 'Soft Leather',
    description: 'Balanced padded sole & muted tap',
    thumpMultiplier: 0.92,
    tapMultiplier: 0.78,
    echoMultiplier: 0.75,
    cutoffScale: 0.88,
    freqShift: 0.94,
    attackMs: 8,
  },
  {
    id: 'hard_boots',
    label: 'Hard Boots',
    description: 'Crisp heavy heel & stone echo',
    thumpMultiplier: 1.28,
    tapMultiplier: 1.35,
    echoMultiplier: 1.45,
    cutoffScale: 1.32,
    freqShift: 1.12,
    attackMs: 4,
  },
  {
    id: 'quiet_phantom',
    label: 'Quiet Phantom',
    description: 'Whisper-soft stealth steps',
    thumpMultiplier: 0.32,
    tapMultiplier: 0.28,
    echoMultiplier: 0.15,
    cutoffScale: 0.62,
    freqShift: 0.82,
    attackMs: 14,
  },
];

export function sanitizeFootstepSound(value: unknown): FootstepSoundStyle {
  if (value === 'soft_leather' || value === 'hard_boots' || value === 'quiet_phantom') {
    return value;
  }
  return 'soft_leather';
}

export function getFootstepSoundOption(id: FootstepSoundStyle): FootstepSoundOption {
  return FOOTSTEP_SOUND_OPTIONS.find((option) => option.id === id) ?? FOOTSTEP_SOUND_OPTIONS[0];
}

/** Every on-screen control a player can place. The joystick (with its Run button) can move and resize but never be removed. */
export type HudControlId = 'joystick' | 'flare' | 'ping' | 'emote' | 'comms' | 'squad';

export const HUD_CONTROL_IDS: readonly HudControlId[] = ['joystick', 'flare', 'ping', 'emote', 'comms', 'squad'];

export const HUD_CONTROL_META: Record<HudControlId, { label: string; locked: boolean }> = {
  joystick: { label: 'Joystick & Run', locked: true },
  flare: { label: 'Flare', locked: false },
  ping: { label: 'Ping', locked: false },
  emote: { label: 'Emote', locked: false },
  comms: { label: 'Callouts & Chat', locked: false },
  squad: { label: 'Teammates', locked: false },
};

export interface HudControlPlacement {
  x: number;
  y: number;
  scale: number;
  /** Removed from the screen by the player (never true for locked controls). */
  hidden?: boolean;
}

export interface CustomHudLayout {
  customized: boolean;
  controls: Record<HudControlId, HudControlPlacement>;
}

export const DEFAULT_HUD_LAYOUT: CustomHudLayout = {
  customized: false,
  controls: {
    joystick: { x: 0.145, y: 0.72, scale: 1 },
    flare: { x: 0.8, y: 0.88, scale: 1 },
    ping: { x: 0.92, y: 0.88, scale: 1 },
    emote: { x: 0.69, y: 0.88, scale: 1 },
    comms: { x: 0.34, y: 0.87, scale: 1 },
    squad: { x: 0.84, y: 0.34, scale: 1 },
  },
};

export function cloneDefaultHudLayout(): CustomHudLayout {
  const controls = {} as Record<HudControlId, HudControlPlacement>;
  for (const id of HUD_CONTROL_IDS) controls[id] = { ...DEFAULT_HUD_LAYOUT.controls[id] };
  return { customized: DEFAULT_HUD_LAYOUT.customized, controls };
}

export interface QuickChatMacro {
  id: string;
  keyCode: string;
  phrase: string;
}

export const QUICK_CHAT_PHRASE_OPTIONS: readonly string[] = [
  'Need help at exit',
  'Found relic',
  'Follow me',
  'Need help',
  'Found the exit!',
  'Dead end',
  'Opening gate now',
  'Check pressure plate',
  'Wait up',
  'Look here!',
  'Regroup at courtyard',
];

export const DEFAULT_QUICK_CHAT_MACROS: readonly QuickChatMacro[] = [
  { id: 'macro_1', keyCode: 'Digit1', phrase: 'Need help at exit' },
  { id: 'macro_2', keyCode: 'Digit2', phrase: 'Found relic' },
  { id: 'macro_3', keyCode: 'Digit3', phrase: 'Follow me' },
  { id: 'macro_4', keyCode: 'Digit4', phrase: 'Dead end' },
  { id: 'macro_5', keyCode: 'Digit5', phrase: 'Opening gate now' },
  { id: 'macro_6', keyCode: 'Digit6', phrase: 'Wait up' },
];

export function cloneDefaultQuickChatMacros(): QuickChatMacro[] {
  return DEFAULT_QUICK_CHAT_MACROS.map((m) => ({ ...m }));
}

const RESERVED_GAME_KEY_CODES = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ShiftLeft',
  'ShiftRight',
  'KeyR',
  'KeyF',
  'KeyG',
  'KeyQ',
  'KeyP',
  'KeyV',
  'KeyE',
  'KeyC',
  'KeyT',
  'Space',
  'Escape',
  'Tab',
  'Enter',
  'NumpadEnter',
]);

export function isReservedGameKeyCode(code: string): boolean {
  return RESERVED_GAME_KEY_CODES.has(code);
}

export function isSupportedMacroKeyCode(code: string): boolean {
  if (code === '') return true;
  if (isReservedGameKeyCode(code)) return false;
  return (
    /^Digit[0-9]$/.test(code) ||
    /^Key[A-Z]$/.test(code) ||
    /^F([1-9]|1[0-2])$/.test(code) ||
    /^Numpad[0-9]$/.test(code) ||
    code === 'Minus' ||
    code === 'Equal' ||
    code === 'BracketLeft' ||
    code === 'BracketRight' ||
    code === 'Backquote' ||
    code === 'Semicolon' ||
    code === 'Quote' ||
    code === 'Comma' ||
    code === 'Period' ||
    code === 'Slash'
  );
}

export function formatMacroKeyLabel(code: string): string {
  if (!code) return 'Unbound';
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  const symbols: Record<string, string> = {
    Minus: '-',
    Equal: '=',
    BracketLeft: '[',
    BracketRight: ']',
    Backquote: '`',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Slash: '/',
  };
  return symbols[code] ?? code;
}

export interface PlayerSettings {
  displayName: string;
  ageGroup: AgeGroupSetting;
  graphicsQuality: GraphicsQuality;
  resolutionScale: ResolutionScale;
  targetFps: TargetFps;
  shadowDistance: ShadowDistanceMode;
  autoTuneEnabled: boolean;
  fov: number;
  torchBrightness: number;
  torchFlicker: TorchFlickerMode;
  defaultLanternMode: LanternMode;
  lanternColor: LanternColorId;
  preferredTimeOfDay: TimeOfDayPreset;
  preferredWeatherOverride: WeatherOverride;
  preferredRelicHunt: boolean;
  preferredGhostEnabled: boolean;
  masterVolume: number;
  musicVolume: number;
  ambientVolume: number;
  torchCrackleVolume: number;
  sfxVolume: number;
  /** Loudness of teammates' peer-to-peer voice chat (separate from game SFX). */
  voiceVolume: number;
  footstepSound: FootstepSoundStyle;
  uiSounds: boolean;
  muted: boolean;
  mouseSensitivity: number;
  lookSmoothing: boolean;
  invertY: boolean;
  sprintMode: SprintMode;
  headBob: boolean;
  touchControls: TouchControlsMode;
  showCompass: boolean;
  showFps: boolean;
  /** Enter fullscreen automatically when the player starts or readies up for a game. */
  autoFullscreen: boolean;
  /** Fewer animations and no victory particles (also useful for motion sensitivity). */
  reducedMotion: boolean;
  /** Guided spotlight tour and first-time coach hints shown for new players. */
  tutorialEnabled: boolean;
  proximityVoice: boolean;
  /** Haptic feedback for touch devices (Vibration API). */
  vibration: boolean;
  /** Keep the screen awake while actively exploring (Screen Wake Lock API). */
  keepScreenAwake: boolean;
  /** UI language. English is the default and always available as fallback. */
  language: Language;
  hudLayout: CustomHudLayout;
  quickChatMacros: QuickChatMacro[];
}

const STORAGE_KEY = 'labyrinth_brass_stone_settings_v4';
export const SETTINGS_STORAGE_KEY = STORAGE_KEY;

function getDefaultStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export const DEFAULT_SETTINGS: PlayerSettings = {
  displayName: '',
  ageGroup: '18_plus',
  graphicsQuality: 'medium',
  resolutionScale: 1.0,
  targetFps: 60,
  shadowDistance: 'near',
  autoTuneEnabled: true,
  fov: 72,
  torchBrightness: 1.0,
  torchFlicker: 'natural',
  defaultLanternMode: 'wide',
  lanternColor: 'warm',
  preferredTimeOfDay: 'preset',
  preferredWeatherOverride: 'preset',
  preferredRelicHunt: true,
  preferredGhostEnabled: true,
  masterVolume: 0.75,
  musicVolume: 0.55,
  ambientVolume: 0.55,
  torchCrackleVolume: 0.4,
  sfxVolume: 0.9,
  voiceVolume: 0.85,
  footstepSound: 'soft_leather',
  uiSounds: true,
  muted: false,
  mouseSensitivity: 1.0,
  lookSmoothing: true,
  invertY: false,
  sprintMode: 'hold',
  headBob: true,
  touchControls: 'mobile',
  showCompass: true,
  showFps: false,
  autoFullscreen: true,
  reducedMotion: false,
  tutorialEnabled: true,
  proximityVoice: true,
  vibration: true,
  keepScreenAwake: true,
  language: 'en',
  hudLayout: cloneDefaultHudLayout(),
  quickChatMacros: cloneDefaultQuickChatMacros(),
};

export type AudioPresetId = 'cinematic' | 'clear' | 'night';

export interface AudioPresetDefinition {
  id: AudioPresetId;
  label: string;
  description: string;
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  ambientVolume: number;
  torchCrackleVolume: number;
}

export const SOUND_PRESETS: readonly AudioPresetDefinition[] = [
  {
    id: 'cinematic',
    label: 'Cinematic',
    description: 'Rich score & weather',
    masterVolume: 0.85,
    musicVolume: 0.75,
    sfxVolume: 0.9,
    ambientVolume: 0.7,
    torchCrackleVolume: 0.5,
  },
  {
    id: 'clear',
    label: 'Clear',
    description: 'Crisp footsteps & cues',
    masterVolume: 0.8,
    musicVolume: 0.25,
    sfxVolume: 1.0,
    ambientVolume: 0.3,
    torchCrackleVolume: 0.25,
  },
  {
    id: 'night',
    label: 'Night Mode',
    description: 'Soft late-night balance',
    masterVolume: 0.45,
    musicVolume: 0.35,
    sfxVolume: 0.65,
    ambientVolume: 0.35,
    torchCrackleVolume: 0.2,
  },
];

export const AUDIO_DEFAULT_VALUES = {
  masterVolume: DEFAULT_SETTINGS.masterVolume,
  musicVolume: DEFAULT_SETTINGS.musicVolume,
  sfxVolume: DEFAULT_SETTINGS.sfxVolume,
  ambientVolume: DEFAULT_SETTINGS.ambientVolume,
  torchCrackleVolume: DEFAULT_SETTINGS.torchCrackleVolume,
  footstepSound: DEFAULT_SETTINGS.footstepSound,
  uiSounds: DEFAULT_SETTINGS.uiSounds,
  muted: DEFAULT_SETTINGS.muted,
} as const;

export const LANTERN_DEFAULT_VALUES = {
  torchBrightness: DEFAULT_SETTINGS.torchBrightness,
  torchFlicker: DEFAULT_SETTINGS.torchFlicker,
  defaultLanternMode: DEFAULT_SETTINGS.defaultLanternMode,
  lanternColor: DEFAULT_SETTINGS.lanternColor,
} as const;

export interface DeviceCapabilitySummary {
  tier: GraphicsQuality;
  resolutionScale: ResolutionScale;
  targetFps: TargetFps;
  shadowDistance: ShadowDistanceMode;
  reason: string;
}

/** OS-level motion preference, used until the player saves an explicit choice. */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function detectRecommendedDeviceSettings(): DeviceCapabilitySummary {
  if (typeof window === 'undefined') {
    return {
      tier: 'medium',
      resolutionScale: 1.0,
      targetFps: 60,
      shadowDistance: 'near',
      reason: 'Balanced default preset',
    };
  }

  const { cores, memoryGb, coarsePointer: coarse, gpuClass, gpu } = readDeviceProfile();
  const mem = memoryGb ?? 8;
  const gpuNote = gpu ? ` · GPU ${gpu}` : '';

  if (coarse) {
    // Phones and tablets: start safe, the adaptive scaler can raise quality later if there is headroom.
    if (gpuClass === 'strong' && cores >= 8 && mem >= 6) {
      return {
        tier: 'medium',
        resolutionScale: 1.0,
        targetFps: 60,
        shadowDistance: 'near',
        reason: `Powerful phone/tablet detected${gpuNote}`,
      };
    }
    if (gpuClass === 'mid' && mem >= 4) {
      return {
        tier: 'low',
        resolutionScale: 0.8,
        targetFps: 60,
        shadowDistance: 'off',
        reason: `Mid-range phone detected${gpuNote}`,
      };
    }
    return {
      tier: 'low',
      resolutionScale: 0.65,
      targetFps: 30,
      shadowDistance: 'off',
      reason: `Battery-friendly settings for this phone (${cores} threads)${gpuNote}`,
    };
  }

  if (gpuClass === 'weak' || cores <= 4 || mem <= 4) {
    return {
      tier: 'low',
      resolutionScale: 0.8,
      targetFps: 30,
      shadowDistance: 'off',
      reason: `Light settings for a compact device (${cores} threads)${gpuNote}`,
    };
  }

  if (gpuClass === 'strong' && cores >= 8 && mem >= 8) {
    return {
      tier: 'high',
      resolutionScale: 1.0,
      targetFps: 0,
      shadowDistance: 'wide',
      reason: `High-capability desktop (${cores} threads)${gpuNote}`,
    };
  }

  return {
    tier: 'medium',
    resolutionScale: 1.0,
    targetFps: 60,
    shadowDistance: 'near',
    reason: `Balanced preset (${cores} threads)${gpuNote}`,
  };
}

export function loadSettings(
  storage: StorageLike | null = getDefaultStorage(),
): PlayerSettings {
  if (!storage) {
    return {
      ...DEFAULT_SETTINGS,
      hudLayout: cloneDefaultHudLayout(),
      quickChatMacros: cloneDefaultQuickChatMacros(),
    };
  }
  try {
    const rawV4 = storage.getItem(STORAGE_KEY);
    const raw =
      rawV4 ??
      storage.getItem('labyrinth_brass_stone_settings_v3') ??
      storage.getItem('labyrinth_brass_stone_settings_v2') ??
      storage.getItem('labyrinth_brass_stone_settings_v1');

    if (!raw) {
      const rec = detectRecommendedDeviceSettings();
      return {
        ...DEFAULT_SETTINGS,
        graphicsQuality: rec.tier,
        resolutionScale: rec.resolutionScale,
        targetFps: rec.targetFps,
        shadowDistance: rec.shadowDistance,
        reducedMotion: prefersReducedMotion(),
        hudLayout: cloneDefaultHudLayout(),
        quickChatMacros: cloneDefaultQuickChatMacros(),
      };
    }

    const parsed = JSON.parse(raw) as Partial<PlayerSettings>;
    return {
      displayName: typeof parsed.displayName === 'string' ? parsed.displayName.slice(0, 18) : '',
      ageGroup:
        parsed.ageGroup === 'under_13' ||
        parsed.ageGroup === '13_17' ||
        parsed.ageGroup === '18_plus'
          ? parsed.ageGroup
          : DEFAULT_SETTINGS.ageGroup,
      graphicsQuality:
        parsed.graphicsQuality === 'low' ||
        parsed.graphicsQuality === 'medium' ||
        parsed.graphicsQuality === 'high'
          ? parsed.graphicsQuality
          : DEFAULT_SETTINGS.graphicsQuality,
      resolutionScale:
        parsed.resolutionScale === 0.65 ||
        parsed.resolutionScale === 0.8 ||
        parsed.resolutionScale === 1.0 ||
        parsed.resolutionScale === 1.25
          ? parsed.resolutionScale
          : DEFAULT_SETTINGS.resolutionScale,
      targetFps:
        parsed.targetFps === 30 || parsed.targetFps === 60 || parsed.targetFps === 0
          ? parsed.targetFps
          : DEFAULT_SETTINGS.targetFps,
      shadowDistance:
        parsed.shadowDistance === 'off' ||
        parsed.shadowDistance === 'near' ||
        parsed.shadowDistance === 'wide'
          ? parsed.shadowDistance
          : DEFAULT_SETTINGS.shadowDistance,
      autoTuneEnabled:
        typeof parsed.autoTuneEnabled === 'boolean'
          ? parsed.autoTuneEnabled
          : DEFAULT_SETTINGS.autoTuneEnabled,
      fov: clampRange(parsed.fov, 60, 90, DEFAULT_SETTINGS.fov),
      torchBrightness: clampRange(
        parsed.torchBrightness,
        0.5,
        1.6,
        DEFAULT_SETTINGS.torchBrightness,
      ),
      torchFlicker:
        parsed.torchFlicker === 'off' ||
        parsed.torchFlicker === 'subtle' ||
        parsed.torchFlicker === 'natural'
          ? parsed.torchFlicker
          : DEFAULT_SETTINGS.torchFlicker,
      defaultLanternMode:
        parsed.defaultLanternMode === 'wide' || parsed.defaultLanternMode === 'spot'
          ? parsed.defaultLanternMode
          : DEFAULT_SETTINGS.defaultLanternMode,
      lanternColor: sanitizeLanternColor(parsed.lanternColor),
      // Sky/weather are no longer a player preference: each maze owns its look.
      preferredTimeOfDay: 'preset',
      preferredWeatherOverride: 'preset',
      preferredRelicHunt:
        typeof parsed.preferredRelicHunt === 'boolean'
          ? parsed.preferredRelicHunt
          : DEFAULT_SETTINGS.preferredRelicHunt,
      preferredGhostEnabled:
        typeof parsed.preferredGhostEnabled === 'boolean'
          ? parsed.preferredGhostEnabled
          : DEFAULT_SETTINGS.preferredGhostEnabled,
      masterVolume: clampUnit(parsed.masterVolume, DEFAULT_SETTINGS.masterVolume),
      musicVolume: clampUnit(parsed.musicVolume, DEFAULT_SETTINGS.musicVolume),
      ambientVolume: clampUnit(parsed.ambientVolume, DEFAULT_SETTINGS.ambientVolume),
      torchCrackleVolume: clampUnit(
        parsed.torchCrackleVolume,
        DEFAULT_SETTINGS.torchCrackleVolume,
      ),
      sfxVolume: clampUnit(parsed.sfxVolume, DEFAULT_SETTINGS.sfxVolume),
      voiceVolume: clampUnit(parsed.voiceVolume, DEFAULT_SETTINGS.voiceVolume),
      footstepSound: sanitizeFootstepSound(parsed.footstepSound),
      uiSounds: typeof parsed.uiSounds === 'boolean' ? parsed.uiSounds : DEFAULT_SETTINGS.uiSounds,
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : DEFAULT_SETTINGS.muted,
      mouseSensitivity: clampRange(
        parsed.mouseSensitivity,
        0.3,
        2.5,
        DEFAULT_SETTINGS.mouseSensitivity,
      ),
      lookSmoothing:
        typeof parsed.lookSmoothing === 'boolean'
          ? parsed.lookSmoothing
          : DEFAULT_SETTINGS.lookSmoothing,
      invertY: typeof parsed.invertY === 'boolean' ? parsed.invertY : DEFAULT_SETTINGS.invertY,
      sprintMode:
        parsed.sprintMode === 'hold' || parsed.sprintMode === 'toggle'
          ? parsed.sprintMode
          : DEFAULT_SETTINGS.sprintMode,
      headBob: typeof parsed.headBob === 'boolean' ? parsed.headBob : DEFAULT_SETTINGS.headBob,
      touchControls:
        parsed.touchControls === 'mobile' || parsed.touchControls === 'pc'
          ? parsed.touchControls
          : parsed.touchControls === 'off'
            ? 'pc'
            : DEFAULT_SETTINGS.touchControls,
      showCompass:
        typeof parsed.showCompass === 'boolean' ? parsed.showCompass : DEFAULT_SETTINGS.showCompass,
      showFps: typeof parsed.showFps === 'boolean' ? parsed.showFps : DEFAULT_SETTINGS.showFps,
      autoFullscreen:
        typeof parsed.autoFullscreen === 'boolean' ? parsed.autoFullscreen : DEFAULT_SETTINGS.autoFullscreen,
      reducedMotion:
        typeof parsed.reducedMotion === 'boolean'
          ? parsed.reducedMotion
          : prefersReducedMotion(),
      tutorialEnabled:
        typeof parsed.tutorialEnabled === 'boolean'
          ? parsed.tutorialEnabled
          : DEFAULT_SETTINGS.tutorialEnabled,
      proximityVoice:
        typeof parsed.proximityVoice === 'boolean'
          ? parsed.proximityVoice
          : DEFAULT_SETTINGS.proximityVoice,
      vibration:
        typeof parsed.vibration === 'boolean'
          ? parsed.vibration
          : DEFAULT_SETTINGS.vibration,
      keepScreenAwake:
        typeof parsed.keepScreenAwake === 'boolean'
          ? parsed.keepScreenAwake
          : DEFAULT_SETTINGS.keepScreenAwake,
      language: sanitizeLanguage(parsed.language),
      hudLayout: sanitizeHudLayout(parsed.hudLayout),
      quickChatMacros: sanitizeQuickChatMacros(parsed.quickChatMacros),
    };
  } catch {
    return {
      ...DEFAULT_SETTINGS,
      hudLayout: cloneDefaultHudLayout(),
      quickChatMacros: cloneDefaultQuickChatMacros(),
    };
  }
}

export function saveSettings(
  settings: PlayerSettings,
  storage: StorageLike | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

function clampUnit(val: unknown, fallback: number): number {
  return clampRange(val, 0, 1, fallback);
}

function clampRange(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function sanitizePlacement(
  raw: Partial<HudControlPlacement> | undefined,
  fallback: HudControlPlacement,
): HudControlPlacement {
  return {
    x: clampRange(raw?.x, 0.06, 0.94, fallback.x),
    y: clampRange(raw?.y, 0.14, 0.91, fallback.y),
    scale: clampRange(raw?.scale, 0.75, 1.35, fallback.scale),
  };
}

export function sanitizeHudLayout(raw: unknown): CustomHudLayout {
  const layout = cloneDefaultHudLayout();
  if (!raw || typeof raw !== 'object') return layout;
  const r = raw as {
    customized?: unknown;
    controls?: Partial<Record<HudControlId, Partial<HudControlPlacement>>>;
    joystick?: Partial<HudControlPlacement>;
    actions?: Partial<HudControlPlacement>;
    comms?: Partial<HudControlPlacement>;
  };
  layout.customized = Boolean(r.customized);

  if (r.controls && typeof r.controls === 'object') {
    for (const id of HUD_CONTROL_IDS) {
      const placement = sanitizePlacement(r.controls[id], DEFAULT_HUD_LAYOUT.controls[id]);
      layout.controls[id] = { ...placement, hidden: !HUD_CONTROL_META[id].locked && Boolean(r.controls[id]?.hidden) };
    }
    return layout;
  }

  // Older saves had three groups: joystick, actions (flare + ping) and comms.
  layout.controls.joystick = sanitizePlacement(r.joystick, DEFAULT_HUD_LAYOUT.controls.joystick);
  layout.controls.comms = sanitizePlacement(r.comms, DEFAULT_HUD_LAYOUT.controls.comms);
  const actions = sanitizePlacement(r.actions, { x: 0.87, y: 0.87, scale: 1 });
  layout.controls.flare = sanitizePlacement({ x: actions.x - 0.07, y: actions.y, scale: actions.scale }, DEFAULT_HUD_LAYOUT.controls.flare);
  layout.controls.ping = sanitizePlacement({ x: actions.x + 0.05, y: actions.y, scale: actions.scale }, DEFAULT_HUD_LAYOUT.controls.ping);
  layout.controls.emote = sanitizePlacement({ x: actions.x - 0.18, y: actions.y, scale: actions.scale }, DEFAULT_HUD_LAYOUT.controls.emote);
  return layout;
}

export function sanitizeQuickChatMacros(raw: unknown): QuickChatMacro[] {
  const defaults = cloneDefaultQuickChatMacros();
  if (!Array.isArray(raw)) {
    return defaults;
  }

  const usedKeys = new Set<string>();
  return defaults.map((fallback, idx) => {
    const candidate = raw[idx] as Partial<QuickChatMacro> | undefined;
    if (!candidate || typeof candidate !== 'object') {
      if (fallback.keyCode && !usedKeys.has(fallback.keyCode)) {
        usedKeys.add(fallback.keyCode);
        return fallback;
      }
      return { ...fallback, keyCode: '' };
    }

    const rawPhrase = typeof candidate.phrase === 'string' ? candidate.phrase.trim().slice(0, 80) : '';
    const phrase = rawPhrase.length > 0 ? rawPhrase : fallback.phrase;

    let keyCode = '';
    if (typeof candidate.keyCode === 'string' && isSupportedMacroKeyCode(candidate.keyCode)) {
      if (candidate.keyCode === '' || !usedKeys.has(candidate.keyCode)) {
        keyCode = candidate.keyCode;
      }
    } else if (fallback.keyCode && !usedKeys.has(fallback.keyCode)) {
      keyCode = fallback.keyCode;
    }

    if (keyCode) {
      usedKeys.add(keyCode);
    }

    return {
      id: fallback.id,
      keyCode,
      phrase,
    };
  });
}
