import type { QuickCalloutTone } from '../../shared/callouts.ts';
import type { CharacterId } from '../../shared/characters.ts';
import type { AmbientSoundProfile, TimeOfDayPreset, Vec3, WeatherType } from '../../shared/types.ts';
import {
  getFootstepSoundOption,
  sanitizeFootstepSound,
  type FootstepSoundStyle,
  type PlayerSettings,
} from '../storage/SettingsStorage.ts';

export type SurfaceType =
  | 'flagstone'
  | 'dusty_mortar'
  | 'cobble_grit'
  | 'sandstone_tile'
  | 'courtyard_cobble'
  | 'brass_threshold'
  | 'sanctuary_marble';

export type StoneSurfaceCue = SurfaceType;

export interface SpatialSoundOptions {
  sourcePos?: Pick<Vec3, 'x' | 'z'>;
  listenerPos?: Pick<Vec3, 'x' | 'z'>;
  listenerYaw?: number;
  wallCount?: number;
  occlusion?: number;
  maxDistance?: number;
  minOcclusionGain?: number;
}

export interface SpatialAttenuation {
  distance: number;
  gainScale: number;
  lowpassCutoffHz: number;
  pan: number;
  wallCount: number;
  occlusion: number;
  occluded: boolean;
}

/** Music mood for the current screen. */
export type MusicScene = 'lobby' | 'match' | 'royale' | 'victory';

/** Same-origin looped lobby track. Kept as the legacy named export for callers/tests. */
export const LOBBY_MUSIC_URL = '/audio/the-perimeter-breach.mp3';
/** Same-origin looped victory track played once the last player escapes. */
export const VICTORY_MUSIC_URL = '/audio/victory.mp3';
export const MUSIC_TRACK_URL = LOBBY_MUSIC_URL;

/** Lobby and victory use dedicated MP3s; maze runs and Royale keep the generated score. */
export function getMusicTrackUrl(scene: MusicScene): string | null {
  if (scene === 'lobby') return LOBBY_MUSIC_URL;
  if (scene === 'victory') return VICTORY_MUSIC_URL;
  return null;
}

export function isMusicTrackScene(scene: MusicScene): boolean {
  return getMusicTrackUrl(scene) !== null;
}

/** In-maze runs and Royale use the generated pad score instead of an MP3 track. */
export function isGeneratedScoreScene(scene: MusicScene): boolean {
  return !isMusicTrackScene(scene);
}

/** Length of the one-shot celebratory fireworks sound show (visuals keep going). */
export const FIREWORKS_SOUND_DURATION_MS = 3000;
/** Quiet background mix for fireworks so Victory.mp3 stays the main music bed. */
export const FIREWORKS_MASTER_GAIN = 0.35;

export type FireworksCueKind = 'launch' | 'boom' | 'crackle';

export interface FireworksSoundCue {
  kind: FireworksCueKind;
  /** Offset from show start, in milliseconds. */
  startMs: number;
  /** Total cue length in milliseconds; startMs + durationMs must stay within the 3 s window. */
  durationMs: number;
  /** Relative level, pitch/rate multiplier and stereo spread. */
  gain: number;
  pitch: number;
  pan: number;
}

/**
 * Deterministic three-second fireworks show: rising launches followed by low
 * booms and crackling tails. Every cue ends inside FIREWORKS_SOUND_DURATION_MS.
 */
export const FIREWORKS_SOUND_SCHEDULE: readonly FireworksSoundCue[] = Object.freeze([
  { kind: 'launch', startMs: 0, durationMs: 380, gain: 0.16, pitch: 0.92, pan: -0.45 },
  { kind: 'boom', startMs: 250, durationMs: 880, gain: 0.3, pitch: 0.95, pan: -0.45 },
  { kind: 'crackle', startMs: 470, durationMs: 720, gain: 0.15, pitch: 1.05, pan: -0.4 },
  { kind: 'launch', startMs: 560, durationMs: 400, gain: 0.15, pitch: 1.08, pan: 0.4 },
  { kind: 'boom', startMs: 830, durationMs: 900, gain: 0.28, pitch: 1.08, pan: 0.4 },
  { kind: 'crackle', startMs: 1040, durationMs: 680, gain: 0.14, pitch: 0.92, pan: 0.35 },
  { kind: 'launch', startMs: 1160, durationMs: 420, gain: 0.16, pitch: 1.0, pan: -0.12 },
  { kind: 'boom', startMs: 1440, durationMs: 980, gain: 0.32, pitch: 0.9, pan: -0.1 },
  { kind: 'crackle', startMs: 1680, durationMs: 760, gain: 0.16, pitch: 1.12, pan: -0.08 },
  { kind: 'launch', startMs: 1750, durationMs: 360, gain: 0.14, pitch: 1.15, pan: 0.28 },
  { kind: 'boom', startMs: 2000, durationMs: 920, gain: 0.29, pitch: 1.04, pan: 0.26 },
  { kind: 'crackle', startMs: 2190, durationMs: 640, gain: 0.15, pitch: 0.98, pan: 0.22 },
  { kind: 'launch', startMs: 2220, durationMs: 340, gain: 0.13, pitch: 0.98, pan: -0.2 },
  { kind: 'boom', startMs: 2440, durationMs: 560, gain: 0.27, pitch: 0.86, pan: -0.22 },
]);

/** Latest sample end of a fireworks schedule (3000 ms for the bundled show). */
export function getFireworksSoundWindowMs(
  schedule: readonly FireworksSoundCue[] = FIREWORKS_SOUND_SCHEDULE,
): number {
  return schedule.reduce((max, cue) => Math.max(max, cue.startMs + cue.durationMs), 0);
}

interface MusicTrackPlayer {
  el: HTMLAudioElement;
  source: MediaElementAudioSourceNode | null;
  gain: GainNode | null;
  usesElementVolume: boolean;
}

type MusicTrackKey = 'lobby' | 'victory';

function musicTrackKeyFor(scene: MusicScene): MusicTrackKey | null {
  if (scene === 'lobby' || scene === 'victory') return scene;
  return null;
}

export interface MovementAudioState {
  isPlaying: boolean;
  isMoving: boolean;
  isSprinting: boolean;
  speed: number;
  maxSpeed: number;
  distanceMoved: number;
  surface: SurfaceType;
}

export interface RemoteMovementAudioState extends MovementAudioState {
  spatial: SpatialSoundOptions;
}

interface SurfaceAcousticProfile {
  bodyCutoff: number;
  tapFreq: number;
  tapGain: number;
  thumpScale: number;
  echoGain: number;
  echoCutoff: number;
  metallicRingFreq: number;
  metallicRingGain: number;
}

const SURFACE_PROFILES: Record<SurfaceType, SurfaceAcousticProfile> = {
  flagstone: {
    bodyCutoff: 640,
    tapFreq: 420,
    tapGain: 0.14,
    thumpScale: 1.0,
    echoGain: 0.045,
    echoCutoff: 420,
    metallicRingFreq: 0,
    metallicRingGain: 0,
  },
  dusty_mortar: {
    bodyCutoff: 520,
    tapFreq: 340,
    tapGain: 0.12,
    thumpScale: 0.88,
    echoGain: 0.035,
    echoCutoff: 360,
    metallicRingFreq: 0,
    metallicRingGain: 0,
  },
  cobble_grit: {
    bodyCutoff: 700,
    tapFreq: 480,
    tapGain: 0.15,
    thumpScale: 0.96,
    echoGain: 0.038,
    echoCutoff: 440,
    metallicRingFreq: 0,
    metallicRingGain: 0,
  },
  sandstone_tile: {
    bodyCutoff: 740,
    tapFreq: 520,
    tapGain: 0.14,
    thumpScale: 0.92,
    echoGain: 0.048,
    echoCutoff: 480,
    metallicRingFreq: 0,
    metallicRingGain: 0,
  },
  courtyard_cobble: {
    bodyCutoff: 680,
    tapFreq: 460,
    tapGain: 0.14,
    thumpScale: 0.95,
    echoGain: 0.015,
    echoCutoff: 480,
    metallicRingFreq: 0,
    metallicRingGain: 0,
  },
  brass_threshold: {
    bodyCutoff: 860,
    tapFreq: 590,
    tapGain: 0.15,
    thumpScale: 1.08,
    echoGain: 0.05,
    echoCutoff: 580,
    metallicRingFreq: 540,
    metallicRingGain: 0.038,
  },
  sanctuary_marble: {
    bodyCutoff: 880,
    tapFreq: 620,
    tapGain: 0.13,
    thumpScale: 0.9,
    echoGain: 0.068,
    echoCutoff: 640,
    metallicRingFreq: 760,
    metallicRingGain: 0.025,
  },
};

/** Per-character footstep colouring: pitch, weight and metallic ring. */
const CHARACTER_FOOTSTEP_TIMBRE: Record<
  CharacterId,
  { pitch: number; thump: number; tap: number; ring: number }
> = {
  'fox-scout': { pitch: 1.14, thump: 0.72, tap: 0.9, ring: 0 },
  'brass-beetle': { pitch: 1.22, thump: 0.55, tap: 1.25, ring: 1.9 },
  'lantern-sprite': { pitch: 1.5, thump: 0.1, tap: 0.35, ring: 0 }, // uses the hover chime instead
  'moss-golem': { pitch: 0.72, thump: 1.7, tap: 0.62, ring: 0 },
  'clockwork-pal': { pitch: 1.3, thump: 0.7, tap: 1.12, ring: 1.35 },
  'mushroom-wanderer': { pitch: 0.86, thump: 1.18, tap: 0.58, ring: 0 },
  explorer: { pitch: 1, thump: 1, tap: 1, ring: 0 },
};

export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private ambientGain: GainNode | null = null;
  private crackleGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambientStarted = false;
  private musicTimerId: number | null = null;
  private musicStepIdx = 0;
  private musicScene: MusicScene = 'lobby';
  // Lobby / victory background tracks (separate same-origin MP3s, routed through musicGain).
  private readonly musicTracks = new Map<MusicTrackKey, MusicTrackPlayer>();
  private trackUnlocked = false;
  private localCharacterId: CharacterId = 'explorer';
  private lastHoverAtMs = 0;

  // Weather & atmospheric bed nodes (pure filtered organic air/rain, zero synth buzz or scratch)
  private windSource: AudioBufferSourceNode | null = null;
  private windLowpass: BiquadFilterNode | null = null;
  private windBandpass: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private windLfoOsc: OscillatorNode | null = null;
  private windLfoGain: GainNode | null = null;

  private rainSource: AudioBufferSourceNode | null = null;
  private rainHighpass: BiquadFilterNode | null = null;
  private rainLowpass: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;

  private flameSource: AudioBufferSourceNode | null = null;
  private flameLfoOsc: OscillatorNode | null = null;

  private brownNoiseBuffer: AudioBuffer | null = null;
  private rainNoiseBuffer: AudioBuffer | null = null;
  private stoneSurfaceBuffers: AudioBuffer[] = [];

  private activeAmbientProfile: AmbientSoundProfile = 'ruins_wind';
  private activeWeather: WeatherType = 'clear';
  private activeTimeOfDay: TimeOfDayPreset = 'preset';

  private masterVol = 0.75;
  private musicVol = 0.55;
  private ambientVol = 0.55;
  private crackleVol = 0.45;
  private sfxVol = 0.85;
  private footstepSound: FootstepSoundStyle = 'soft_leather';
  private uiSoundsEnabled = true;
  private muted = false;
  private torchLit = true;

  // One-shot 3-second fireworks show (separate gain bus under sfxGain).
  private fireworksGain: GainNode | null = null;
  private fireworksSources: AudioScheduledSourceNode[] = [];
  private fireworksCleanupTimer: number | null = null;

  private lastBumpAt = 0;
  private lastBeaconAt = 0;
  private lastVolumeTestAt = 0;
  private lastStepBufferIdx = -1;
  private stepParity = 0;
  private strideAccumulator = 0;
  private wasMoving = false;
  private lastFootstepMs = 0;

  private readonly remoteStrides = new Map<
    string,
    { stride: number; wasMoving: boolean; lastStepMs: number }
  >();
  private readonly allAudioMutedPeers = new Set<string>();
  private readonly peerVoiceChannels = new Map<
    string,
    {
      stream: MediaStream;
      audioEl: HTMLAudioElement;
      source: MediaStreamAudioSourceNode | null;
      filter: BiquadFilterNode | null;
      gain: GainNode | null;
      panner: StereoPannerNode | null;
      lastAttenuation: { volume: number; lowpassCutoffHz: number; pan: number } | null;
    }
  >();

  setPeerAllAudioMuted(peerId: string, muted: boolean): void {
    if (!peerId) return;
    if (muted) {
      this.allAudioMutedPeers.add(peerId);
    } else {
      this.allAudioMutedPeers.delete(peerId);
    }
  }

  isPeerAllAudioMuted(peerId: string): boolean {
    return this.allAudioMutedPeers.has(peerId);
  }

  clearPeerAllAudioMutes(): void {
    this.allAudioMutedPeers.clear();
  }

  applySettings(
    settings: Pick<
      PlayerSettings,
      'masterVolume' | 'ambientVolume' | 'torchCrackleVolume' | 'sfxVolume' | 'uiSounds' | 'muted'
    > & { musicVolume?: number; footstepSound?: FootstepSoundStyle },
  ): void {
    this.masterVol = Math.max(0, Math.min(1, settings.masterVolume));
    if (typeof settings.musicVolume === 'number' && Number.isFinite(settings.musicVolume)) {
      this.musicVol = Math.max(0, Math.min(1, settings.musicVolume));
    }
    this.ambientVol = Math.max(0, Math.min(1, settings.ambientVolume));
    this.crackleVol = Math.max(0, Math.min(1, settings.torchCrackleVolume));
    this.sfxVol = Math.max(0, Math.min(1, settings.sfxVolume));
    if (settings.footstepSound !== undefined) {
      this.footstepSound = sanitizeFootstepSound(settings.footstepSound);
    }
    this.uiSoundsEnabled = settings.uiSounds;
    this.muted = settings.muted;
    this.syncGains();
  }

  setFootstepSound(style: FootstepSoundStyle): void {
    this.footstepSound = sanitizeFootstepSound(style);
  }

  getFootstepSound(): FootstepSoundStyle {
    return this.footstepSound;
  }

  getVolumeSnapshot(): {
    masterVolume: number;
    musicVolume: number;
    ambientVolume: number;
    torchCrackleVolume: number;
    sfxVolume: number;
    muted: boolean;
  } {
    return {
      masterVolume: this.masterVol,
      musicVolume: this.musicVol,
      ambientVolume: this.ambientVol,
      torchCrackleVolume: this.crackleVol,
      sfxVolume: this.sfxVol,
      muted: this.muted,
    };
  }

  setTorchActive(active: boolean): void {
    this.torchLit = active;
    this.syncGains();
  }

  setAmbientProfile(profile: AmbientSoundProfile): void {
    this.activeAmbientProfile = profile;
    this.applyAmbientProfileParameters();
  }

  setWeather(weather: WeatherType, timeOfDay: TimeOfDayPreset = this.activeTimeOfDay): void {
    this.activeWeather = weather;
    this.activeTimeOfDay = timeOfDay;
    this.applyAmbientProfileParameters();
  }

  getWeather(): WeatherType {
    return this.activeWeather;
  }

  private applyAmbientProfileParameters(): void {
    if (!this.ctx || !this.ambientStarted) return;
    const now = this.ctx.currentTime;

    // Base acoustic tone per maze setting
    const profilePresets: Record<
      AmbientSoundProfile,
      { windBand: number; windGain: number; windLowpass: number; baseFlowGain: number; flowCutoff: number }
    > = {
      ruins_wind: { windBand: 230, windGain: 0.14, windLowpass: 440, baseFlowGain: 0, flowCutoff: 1200 },
      temple_hum: { windBand: 190, windGain: 0.11, windLowpass: 360, baseFlowGain: 0, flowCutoff: 1100 },
      catacombs_drip: { windBand: 170, windGain: 0.12, windLowpass: 320, baseFlowGain: 0, flowCutoff: 1000 },
      forest_rain: { windBand: 280, windGain: 0.16, windLowpass: 520, baseFlowGain: 0.1, flowCutoff: 1550 },
      foundry_machinery: { windBand: 155, windGain: 0.16, windLowpass: 340, baseFlowGain: 0, flowCutoff: 950 },
      bunker_vent: { windBand: 210, windGain: 0.14, windLowpass: 380, baseFlowGain: 0, flowCutoff: 1000 },
      timber_storm: { windBand: 320, windGain: 0.22, windLowpass: 620, baseFlowGain: 0.14, flowCutoff: 1700 },
      desert_gale: { windBand: 380, windGain: 0.24, windLowpass: 720, baseFlowGain: 0, flowCutoff: 1100 },
      glacier_wind: { windBand: 340, windGain: 0.21, windLowpass: 650, baseFlowGain: 0, flowCutoff: 1200 },
      sewer_flow: { windBand: 220, windGain: 0.12, windLowpass: 420, baseFlowGain: 0.12, flowCutoff: 1050 },
      volcanic_rumble: { windBand: 135, windGain: 0.2, windLowpass: 290, baseFlowGain: 0, flowCutoff: 900 },
      facility_pulse: { windBand: 205, windGain: 0.11, windLowpass: 360, baseFlowGain: 0, flowCutoff: 1000 },
    };

    const base = profilePresets[this.activeAmbientProfile] ?? profilePresets.ruins_wind;

    // Weather-driven atmospheric overrides so selected weather immediately shapes the world audio
    let windBand = base.windBand;
    let windLowpass = base.windLowpass;
    let windGain = base.windGain;
    let windLfoDepth = 0.03;
    let rainGain = base.baseFlowGain;
    let rainCutoff = base.flowCutoff;
    let rainHp = 320;

    switch (this.activeWeather) {
      case 'clear':
        windBand = Math.min(base.windBand, 250);
        windLowpass = 420;
        windGain = Math.min(base.windGain, 0.12);
        windLfoDepth = 0.025;
        rainGain = this.activeAmbientProfile === 'sewer_flow' ? 0.11 : 0;
        break;
      case 'light_mist':
        windBand = 195;
        windLowpass = 350;
        windGain = 0.13;
        windLfoDepth = 0.025;
        rainGain = this.activeAmbientProfile === 'sewer_flow' ? 0.1 : 0;
        break;
      case 'heavy_fog':
        windBand = 155;
        windLowpass = 280;
        windGain = 0.15;
        windLfoDepth = 0.02;
        rainGain = 0;
        break;
      case 'rain':
        windBand = 295;
        windLowpass = 580;
        windGain = 0.17;
        windLfoDepth = 0.04;
        rainHp = 340;
        rainCutoff = 1950;
        rainGain = 0.24;
        break;
      case 'storm':
        windBand = 355;
        windLowpass = 720;
        windGain = 0.27;
        windLfoDepth = 0.085;
        rainHp = 320;
        rainCutoff = 2350;
        rainGain = 0.34;
        break;
      case 'snow':
        windBand = 365;
        windLowpass = 520;
        windGain = 0.18;
        windLfoDepth = 0.055;
        rainGain = 0;
        break;
      case 'dust':
        windBand = 415;
        windLowpass = 680;
        windGain = 0.25;
        windLfoDepth = 0.075;
        rainGain = 0;
        break;
      case 'ash':
        windBand = 140;
        windLowpass = 300;
        windGain = 0.21;
        windLfoDepth = 0.05;
        rainGain = 0;
        break;
    }

    // Gentle night/dawn hush
    if (this.activeTimeOfDay === 'night' || this.activeTimeOfDay === 'dawn') {
      windGain *= 0.85;
      windLowpass *= 0.88;
    }

    this.windBandpass?.frequency.setTargetAtTime(windBand, now, 0.4);
    this.windLowpass?.frequency.setTargetAtTime(windLowpass, now, 0.4);
    this.windGain?.gain.setTargetAtTime(windGain, now, 0.4);
    this.windLfoGain?.gain.setTargetAtTime(windLfoDepth, now, 0.4);

    this.rainHighpass?.frequency.setTargetAtTime(rainHp, now, 0.35);
    this.rainLowpass?.frequency.setTargetAtTime(rainCutoff, now, 0.35);
    this.rainGain?.gain.setTargetAtTime(rainGain, now, 0.35);
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.musicFilter = this.ctx.createBiquadFilter();
      this.musicFilter.type = 'lowpass';
      this.musicFilter.frequency.value = 920;
      this.musicFilter.Q.value = 0.65;
      this.ambientGain = this.ctx.createGain();
      this.crackleGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();

      this.musicFilter.connect(this.musicGain);
      this.musicGain.connect(this.masterGain);
      this.ambientGain.connect(this.masterGain);
      this.crackleGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.buildNoiseAndFootstepBuffers(this.ctx);
      this.syncGains();
      this.wirePendingPeerVoiceStreams();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  prepareResources(): {
    supported: boolean;
    buffersPrepared: number;
    unlocked: boolean;
  } {
    if (typeof window === 'undefined') {
      return { supported: false, buffersPrepared: 0, unlocked: false };
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      return { supported: false, buffersPrepared: 0, unlocked: false };
    }
    if (this.ctx && this.stoneSurfaceBuffers.length === 0) {
      this.buildNoiseAndFootstepBuffers(this.ctx);
    }
    // Kick off both lobby and victory track downloads during the loading screen.
    this.ensureMusicTrack('lobby');
    this.ensureMusicTrack('victory');
    return {
      supported: true,
      buffersPrepared: this.stoneSurfaceBuffers.length,
      unlocked: this.ctx?.state === 'running',
    };
  }

  /**
   * Computes volume, low-pass frequency cutoff, and stereo panning from distance
   * and wall obstruction count (0 = clear sightline, 1+ = obstructed by maze walls).
   */
  computeSpatialAttenuation(options: SpatialSoundOptions): SpatialAttenuation {
    const maxDist = Math.max(2, options.maxDistance ?? 24);
    let dx = 0;
    let dz = 0;
    let distance = 0;

    if (options.sourcePos && options.listenerPos) {
      dx = options.sourcePos.x - options.listenerPos.x;
      dz = options.sourcePos.z - options.listenerPos.z;
      distance = Math.hypot(dx, dz);
    }

    const distanceScale =
      distance >= maxDist ? 0 : Math.pow(Math.max(0, 1 - distance / maxDist), 1.35);

    const wallCount = Math.max(0, Math.round(options.wallCount ?? 0));
    const occlusion =
      options.occlusion !== undefined
        ? Math.max(0, Math.min(1, options.occlusion))
        : wallCount === 0
          ? 0
          : 1 - Math.pow(0.42, wallCount);

    const minGain = Math.max(0.05, Math.min(0.6, options.minOcclusionGain ?? 0.14));
    const occlusionGain = 1 - occlusion * (1 - minGain);
    const gainScale = Math.max(0, Math.min(1, distanceScale * occlusionGain));

    const lowpassCutoffHz = Math.round(360 + Math.pow(1 - occlusion, 3) * (16000 - 360));

    let pan = 0;
    if (distance > 0.05 && options.listenerYaw !== undefined) {
      const rightX = Math.cos(options.listenerYaw);
      const rightZ = -Math.sin(options.listenerYaw);
      const rightDot = (dx * rightX + dz * rightZ) / Math.max(0.6, distance);
      pan = Math.max(-0.85, Math.min(0.85, rightDot));
    }

    return {
      distance,
      gainScale,
      lowpassCutoffHz,
      pan,
      wallCount,
      occlusion,
      occluded: occlusion > 0.02,
    };
  }

  private resolveSpatialDestination(
    ctx: AudioContext,
    spatial?: SpatialSoundOptions,
    panFallback = 0,
  ): { destination: AudioNode; attenuation: SpatialAttenuation | null; cleanup: () => void } {
    if (!this.sfxGain) {
      throw new Error('sfxGain unavailable');
    }
    const noop = () => {};

    if (!spatial) {
      if (Math.abs(panFallback) > 0.005 && typeof ctx.createStereoPanner === 'function') {
        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(panFallback, ctx.currentTime);
        panner.connect(this.sfxGain);
        return {
          destination: panner,
          attenuation: null,
          cleanup: () => {
            try {
              panner.disconnect();
            } catch {
              // Already disconnected.
            }
          },
        };
      }
      return { destination: this.sfxGain, attenuation: null, cleanup: noop };
    }

    const attenuation = this.computeSpatialAttenuation(spatial);
    const now = ctx.currentTime;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(attenuation.lowpassCutoffHz, now);
    filter.Q.value = 0.7;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(attenuation.gainScale, now);

    const chain: AudioNode[] = [filter, gain];
    filter.connect(gain);
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(attenuation.pan, now);
      gain.connect(panner);
      panner.connect(this.sfxGain);
      chain.push(panner);
    } else {
      gain.connect(this.sfxGain);
    }

    // The per-sound filter/gain/panner chain is temporary. Without this the graph
    // stays wired to sfxGain forever and grows with every footstep.
    const cleanup = () => {
      for (const node of chain) {
        try {
          node.disconnect();
        } catch {
          // Already disconnected.
        }
      }
    };

    return { destination: filter, attenuation, cleanup };
  }

  /**
   * Builds seamless cross-faded brown wind noise, smooth pink rain noise,
   * and clean low-passed boot-step impact buffers (zero harsh static/grit spikes).
   */
  private buildNoiseAndFootstepBuffers(ctx: AudioContext): void {
    // 1. Seamless 4s warm brown noise buffer (wind, thunder, lantern warmth)
    const brownLen = Math.floor(ctx.sampleRate * 4);
    const brownBuf = ctx.createBuffer(1, brownLen, ctx.sampleRate);
    const brownData = brownBuf.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < brownLen; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.025 * white) / 1.025;
      brownData[i] = Math.max(-1, Math.min(1, lastOut * 2.6));
    }
    const fadeSamples = Math.floor(ctx.sampleRate * 0.15);
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      const tailIdx = brownLen - fadeSamples + i;
      const blended = brownData[tailIdx] * (1 - t) + brownData[i] * t;
      brownData[i] = blended;
      brownData[tailIdx] = blended;
    }
    this.brownNoiseBuffer = brownBuf;

    // 2. Seamless 3.5s soft pink-noise rain wash buffer (Voss-McCartney style 3-stage smooth pink filter)
    const rainLen = Math.floor(ctx.sampleRate * 3.5);
    const rainBuf = ctx.createBuffer(1, rainLen, ctx.sampleRate);
    const rainData = rainBuf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let smooth = 0;
    for (let i = 0; i < rainLen; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + w * 0.029;
      b1 = 0.985 * b1 + w * 0.032;
      b2 = 0.950 * b2 + w * 0.048;
      const pink = (b0 + b1 + b2 + w * 0.06) * 0.85;
      smooth = smooth * 0.42 + pink * 0.58;
      rainData[i] = Math.max(-1, Math.min(1, smooth));
    }
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      const tailIdx = rainLen - fadeSamples + i;
      const blended = rainData[tailIdx] * (1 - t) + rainData[i] * t;
      rainData[i] = blended;
      rainData[tailIdx] = blended;
    }
    this.rainNoiseBuffer = rainBuf;

    // 3. Clean warm boot-on-stone impact buffers (zero single-sample spikes or high-freq scratch)
    const variants = 6;
    const stepLen = Math.floor(ctx.sampleRate * 0.09);
    this.stoneSurfaceBuffers = [];

    for (let v = 0; v < variants; v++) {
      const buf = ctx.createBuffer(1, stepLen, ctx.sampleRate);
      const data = buf.getChannelData(0);
      const decayTau = stepLen * (0.2 + (v % 3) * 0.04);
      let lp1 = 0;
      let lp2 = 0;
      for (let i = 0; i < stepLen; i++) {
        const attack = Math.min(1, i / 90);
        const env = attack * Math.exp(-i / decayTau);
        const white = Math.random() * 2 - 1;
        lp1 = lp1 * 0.72 + white * 0.28;
        lp2 = lp2 * 0.86 + lp1 * 0.14;
        const sample = (lp1 * 0.45 + lp2 * 0.55) * env;
        data[i] = Math.max(-1, Math.min(1, sample));
      }
      this.stoneSurfaceBuffers.push(buf);
    }
  }

  private syncGains(): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      !this.musicGain ||
      !this.ambientGain ||
      !this.crackleGain ||
      !this.sfxGain
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    const effectiveMaster = this.muted ? 0 : this.masterVol;
    this.masterGain.gain.setTargetAtTime(effectiveMaster, now, 0.04);
    this.musicGain.gain.setTargetAtTime(this.musicVol * 0.45, now, 0.08);
    this.ambientGain.gain.setTargetAtTime(this.ambientVol * 0.42, now, 0.08);
    // Gentle warm lantern flame breath (low volume, zero static crackle)
    this.crackleGain.gain.setTargetAtTime(
      this.torchLit ? this.crackleVol * 0.14 : 0,
      now,
      0.08,
    );
    this.sfxGain.gain.setTargetAtTime(this.sfxVol, now, 0.04);
    const effectiveTrack = this.muted
      ? 0
      : Math.max(0, Math.min(1, this.masterVol * this.musicVol * 0.68));
    for (const player of this.musicTracks.values()) {
      if (player.usesElementVolume) {
        player.el.volume = effectiveTrack;
      }
    }
  }

  /**
   * Creates (once per track) a looped lobby/victory music element. Routing
   * through a MediaElementSource lets the Music Volume slider and mute switch
   * control it; falls back to element volume when Web Audio routing fails.
   */
  private ensureMusicTrack(key: MusicTrackKey): HTMLAudioElement | null {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
    const url = getMusicTrackUrl(key);
    if (!url) return null;
    let player = this.musicTracks.get(key);
    if (!player) {
      const el = new Audio(url);
      el.loop = true;
      el.preload = 'auto';
      player = { el, source: null, gain: null, usesElementVolume: false };
      this.musicTracks.set(key, player);
    }

    if (!player.source && this.ctx && this.musicGain) {
      try {
        const source = this.ctx.createMediaElementSource(player.el);
        const gain = this.ctx.createGain();
        // Compensate for the synth music bus attenuation so the track sits at a
        // comfortable level under the Music Volume slider.
        gain.gain.value = 1.5;
        source.connect(gain);
        gain.connect(this.musicGain);
        player.source = source;
        player.gain = gain;
        player.usesElementVolume = false;
      } catch {
        player.usesElementVolume = true;
      }
    }
    if (player.usesElementVolume) {
      player.el.volume = this.muted
        ? 0
        : Math.max(0, Math.min(1, this.masterVol * this.musicVol * 0.68));
    }
    return player.el;
  }

  private syncMusicTrack(): void {
    if (typeof window === 'undefined') return;
    const activeKey = this.trackUnlocked ? musicTrackKeyFor(this.musicScene) : null;
    for (const [key, player] of this.musicTracks) {
      if (key !== activeKey) {
        if (!player.el.paused) player.el.pause();
      }
    }
    if (!activeKey) return;
    const el = this.ensureMusicTrack(activeKey);
    if (!el) return;
    if (el.paused) {
      const playResult = el.play() as unknown as Promise<void> | undefined;
      if (playResult && typeof playResult.catch === 'function') {
        playResult.catch(() => {
          // Autoplay was blocked; the next user gesture calls unlock again.
        });
      }
    }
  }

  unlockAndStartAmbient(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.ambientGain || !this.crackleGain) return;
    // Every user gesture retries the lobby/victory track (autoplay may have been
    // blocked on an earlier attempt) before the one-time ambient bed starts.
    this.trackUnlocked = true;
    this.syncMusicTrack();
    if (this.ambientStarted) return;

    if (!this.brownNoiseBuffer || !this.rainNoiseBuffer) {
      this.buildNoiseAndFootstepBuffers(ctx);
    }

    // 1. Weather Wind & Cavern Draft Bed (smooth brown noise with slow organic gust LFO)
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = this.brownNoiseBuffer;
    windSrc.loop = true;

    const windBp = ctx.createBiquadFilter();
    windBp.type = 'bandpass';
    windBp.frequency.value = 230;
    windBp.Q.value = 0.85;
    this.windBandpass = windBp;

    const windLp = ctx.createBiquadFilter();
    windLp.type = 'lowpass';
    windLp.frequency.value = 440;
    this.windLowpass = windLp;

    const windGain = ctx.createGain();
    windGain.gain.value = 0.14;
    this.windGain = windGain;

    const windLfo = ctx.createOscillator();
    windLfo.type = 'sine';
    windLfo.frequency.value = 0.14;
    const windLfoGain = ctx.createGain();
    windLfoGain.gain.value = 0.03;
    windLfo.connect(windLfoGain);
    windLfoGain.connect(windGain.gain);
    windLfo.start();
    this.windLfoOsc = windLfo;
    this.windLfoGain = windLfoGain;

    windSrc.connect(windBp);
    windBp.connect(windLp);
    windLp.connect(windGain);
    windGain.connect(this.ambientGain);
    windSrc.start();
    this.windSource = windSrc;

    // 2. Weather Rainfall / Drizzle Bed (smooth pink wash, active during rain / storm / sewer)
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = this.rainNoiseBuffer;
    rainSrc.loop = true;

    const rainHp = ctx.createBiquadFilter();
    rainHp.type = 'highpass';
    rainHp.frequency.value = 320;
    this.rainHighpass = rainHp;

    const rainLp = ctx.createBiquadFilter();
    rainLp.type = 'lowpass';
    rainLp.frequency.value = 1800;
    this.rainLowpass = rainLp;

    const rainGain = ctx.createGain();
    rainGain.gain.value = 0;
    this.rainGain = rainGain;

    rainSrc.connect(rainHp);
    rainHp.connect(rainLp);
    rainLp.connect(rainGain);
    rainGain.connect(this.ambientGain);
    rainSrc.start();
    this.rainSource = rainSrc;

    // 3. Soft Warm Torch / Lantern Flame Breath (smooth lowpassed brown air, zero scratch/static!)
    const flameSrc = ctx.createBufferSource();
    flameSrc.buffer = this.brownNoiseBuffer;
    flameSrc.loop = true;
    flameSrc.playbackRate.value = 1.12;

    const flameLp = ctx.createBiquadFilter();
    flameLp.type = 'lowpass';
    flameLp.frequency.value = 300;

    const flameInnerGain = ctx.createGain();
    flameInnerGain.gain.value = 0.35;

    const flameLfo = ctx.createOscillator();
    flameLfo.type = 'sine';
    flameLfo.frequency.value = 2.1;
    const flameLfoGain = ctx.createGain();
    flameLfoGain.gain.value = 0.06;
    flameLfo.connect(flameLfoGain);
    flameLfoGain.connect(flameInnerGain.gain);
    flameLfo.start();
    this.flameLfoOsc = flameLfo;

    flameSrc.connect(flameLp);
    flameLp.connect(flameInnerGain);
    flameInnerGain.connect(this.crackleGain);
    flameSrc.start();
    this.flameSource = flameSrc;

    this.applyAmbientProfileParameters();
    // Mark started only after every node was built: a throw above must not
    // permanently disable ambience for this manager.
    this.ambientStarted = true;
    this.startAmbientMusicLoop();
  }

  private startAmbientMusicLoop(): void {
    if (this.musicTimerId !== null || typeof window === 'undefined') return;
    this.scheduleNextMusicNote();
    this.musicTimerId = window.setInterval(() => {
      this.scheduleNextMusicNote();
    }, 2800);
  }

  /** Switches the score between lobby/victory (MP3 tracks) and maze runs (generated pads). */
  setMusicScene(scene: MusicScene): void {
    if (this.musicScene === scene) return;
    this.musicScene = scene;
    this.musicStepIdx = 0;
    const activeKey = musicTrackKeyFor(scene);
    for (const [key, player] of this.musicTracks) {
      if (key !== activeKey) {
        if (!player.el.paused) player.el.pause();
        try {
          player.el.currentTime = 0;
        } catch {
          // Ignore reset failures on not-yet-loaded audio.
        }
      }
    }
    if (scene === 'victory') {
      const victoryPlayer = this.musicTracks.get('victory');
      if (victoryPlayer) {
        try {
          victoryPlayer.el.currentTime = 0;
        } catch {
          // Element may not have loaded metadata yet; it will play from the start.
        }
      }
    }
    this.syncMusicTrack();
  }

  getMusicScene(): MusicScene {
    return this.musicScene;
  }

  /** The player's chosen character colours the local footstep timbre. */
  setLocalCharacter(characterId: CharacterId): void {
    this.localCharacterId = characterId;
  }

  private scheduleNextMusicNote(): void {
    if (!this.ctx || !this.musicFilter || !this.ambientStarted) return;
    // Lobby and victory screens play the dedicated MP3 track; the generated
    // pad score is reserved for in-maze runs and Royale races.
    if (!isGeneratedScoreScene(this.musicScene)) return;
    if (this.ctx.state !== 'running' || this.muted || this.masterVol <= 0.001 || this.musicVol <= 0.001) {
      return;
    }

    const nocturnalOrStorm =
      this.activeTimeOfDay === 'night' ||
      this.activeTimeOfDay === 'dawn' ||
      this.activeWeather === 'heavy_fog' ||
      this.activeWeather === 'storm' ||
      this.activeWeather === 'ash';

    // Warm D Dorian / D Minor atmospheric exploration tones (zero harsh dissonance)
    const brightScale = [146.83, 220.0, 261.63, 293.66, 329.63, 392.0, 440.0];
    const deepScale = [146.83, 174.61, 220.0, 261.63, 329.63, 349.23];
    const royaleScale = [110.0, 130.81, 146.83, 164.81, 220.0, 261.63];

    let scale = nocturnalOrStorm ? deepScale : brightScale;
    let pattern = [0, 2, 4, 3, 1, 5, 2, 4];
    let padPeak = 0.12;
    let padDuration = 3.6;
    if (this.musicScene === 'royale') {
      scale = royaleScale;
      pattern = [0, 1, 0, 3, 0, 4, 2, 3];
      padPeak = 0.1;
      padDuration = 1.5;
    }

    const step = pattern[this.musicStepIdx % pattern.length];
    this.musicStepIdx += 1;

    const rootFreq = scale[step % scale.length];
    const fifthFreq = scale[(step + 2) % scale.length];
    const now = this.ctx.currentTime;

    const playPadVoice = (freq: number, startAt: number, peak: number, duration: number, panVal: number) => {
      if (!this.ctx || !this.musicFilter) return;
      const fund = this.ctx.createOscillator();
      fund.type = 'sine';
      fund.frequency.setValueAtTime(freq, startAt);

      const overtone = this.ctx.createOscillator();
      overtone.type = 'triangle';
      overtone.frequency.setValueAtTime(freq * 2, startAt);

      const overtoneGain = this.ctx.createGain();
      overtoneGain.gain.value = 0.14;

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, startAt);
      env.gain.linearRampToValueAtTime(peak, startAt + 0.75);
      env.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

      fund.connect(env);
      overtone.connect(overtoneGain);
      overtoneGain.connect(env);

      if (typeof this.ctx.createStereoPanner === 'function') {
        const panner = this.ctx.createStereoPanner();
        panner.pan.setValueAtTime(panVal, startAt);
        env.connect(panner);
        panner.connect(this.musicFilter);
      } else {
        env.connect(this.musicFilter);
      }

      fund.start(startAt);
      overtone.start(startAt);
      fund.stop(startAt + duration + 0.05);
      overtone.stop(startAt + duration + 0.05);
    };

    const panA = ((this.musicStepIdx % 3) - 1) * 0.22;
    playPadVoice(rootFreq, now, padPeak, padDuration, panA);
    if (this.musicStepIdx % 2 === 0) {
      playPadVoice(fifthFreq, now + 0.42, padPeak * 0.62, padDuration * 0.9, -panA);
    }
    if (this.musicScene === 'royale') {
      // Low heartbeat pulse under the race countdown.
      playPadVoice(scale[0] / 2, now, 0.08, 0.7, 0);
    }
  }

  /** Soft floating chime used by the legless Lantern Sprite instead of footsteps. */
  private playSpriteHover(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || this.muted) return;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastHoverAtMs < 520) return;
    this.lastHoverAtMs = nowMs;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880 + Math.random() * 120, t);
    osc.frequency.exponentialRampToValueAtTime(1320 + Math.random() * 160, t + 0.18);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.018, t + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.32);
  }

  resetFootstepCadence(): void {
    this.strideAccumulator = 0;
    this.wasMoving = false;
  }

  clearRemoteAudioState(): void {
    this.remoteStrides.clear();
  }

  private wirePendingPeerVoiceStreams(): void {
    if (!this.ctx || !this.masterGain) return;
    for (const entry of this.peerVoiceChannels.values()) {
      if (entry.source) continue;
      this.connectPeerVoiceNodes(entry);
    }
  }

  private connectPeerVoiceNodes(entry: {
    stream: MediaStream;
    audioEl: HTMLAudioElement;
    source: MediaStreamAudioSourceNode | null;
    filter: BiquadFilterNode | null;
    gain: GainNode | null;
    panner: StereoPannerNode | null;
    lastAttenuation: { volume: number; lowpassCutoffHz: number; pan: number } | null;
  }): void {
    if (!this.ctx || !this.masterGain) return;
    try {
      const source = this.ctx.createMediaStreamSource(entry.stream);
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = entry.lastAttenuation?.lowpassCutoffHz ?? 16000;
      filter.Q.value = 0.7;

      const gain = this.ctx.createGain();
      gain.gain.value = entry.lastAttenuation?.volume ?? 1.0;

      source.connect(filter);
      filter.connect(gain);

      let panner: StereoPannerNode | null = null;
      if (typeof this.ctx.createStereoPanner === 'function') {
        panner = this.ctx.createStereoPanner();
        panner.pan.value = entry.lastAttenuation?.pan ?? 0;
        gain.connect(panner);
        panner.connect(this.masterGain);
      } else {
        gain.connect(this.masterGain);
      }

      entry.source = source;
      entry.filter = filter;
      entry.gain = gain;
      entry.panner = panner;
      entry.audioEl.muted = true;
    } catch {
      // Fall back safely to native <audio> playback: keep it audible.
      entry.audioEl.muted = false;
    }
  }

  attachPeerVoiceStream(peerId: string, stream: MediaStream, audioEl: HTMLAudioElement): void {
    this.detachPeerVoiceStream(peerId);
    const entry = {
      stream,
      audioEl,
      source: null as MediaStreamAudioSourceNode | null,
      filter: null as BiquadFilterNode | null,
      gain: null as GainNode | null,
      panner: null as StereoPannerNode | null,
      lastAttenuation: null as { volume: number; lowpassCutoffHz: number; pan: number } | null,
    };
    this.peerVoiceChannels.set(peerId, entry);
    if (this.ctx && this.masterGain) {
      this.connectPeerVoiceNodes(entry);
    }
  }

  applyPeerVoiceAttenuation(
    peerId: string,
    attenuation: { volume: number; lowpassCutoffHz: number; pan: number },
  ): void {
    const clampedVol = Math.max(0, Math.min(1, attenuation.volume));
    const clampedCutoff = Math.max(180, Math.min(20000, attenuation.lowpassCutoffHz));
    const clampedPan = Math.max(-1, Math.min(1, attenuation.pan));

    const entry = this.peerVoiceChannels.get(peerId);
    if (!entry) return;
    entry.lastAttenuation = {
      volume: clampedVol,
      lowpassCutoffHz: clampedCutoff,
      pan: clampedPan,
    };

    if (this.ctx && entry.filter && entry.gain) {
      const now = this.ctx.currentTime;
      entry.filter.frequency.setTargetAtTime(clampedCutoff, now, 0.05);
      entry.gain.gain.setTargetAtTime(clampedVol, now, 0.05);
      if (entry.panner) {
        entry.panner.pan.setTargetAtTime(clampedPan, now, 0.05);
      }
    } else {
      entry.audioEl.volume = clampedVol;
    }
  }

  updatePeerSpatialAudio(peerId: string, spatial: SpatialSoundOptions): void {
    const att = this.computeSpatialAttenuation({
      maxDistance: 36,
      minOcclusionGain: 0.2,
      ...spatial,
    });
    this.applyPeerVoiceAttenuation(peerId, {
      volume: Math.max(0.06, att.gainScale),
      lowpassCutoffHz: att.lowpassCutoffHz,
      pan: att.pan,
    });
  }

  detachPeerVoiceStream(peerId: string): void {
    this.remoteStrides.delete(peerId);
    const entry = this.peerVoiceChannels.get(peerId);
    if (!entry) return;
    try {
      entry.source?.disconnect();
      entry.filter?.disconnect();
      entry.gain?.disconnect();
      entry.panner?.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    // The element may be reused by the native fallback path.
    entry.audioEl.muted = false;
    this.peerVoiceChannels.delete(peerId);
  }

  /**
   * Called each simulation step by GameEngine while moving.
   * Triggers clean surface- and weather-appropriate footsteps without sprint-stop scratch.
   */
  reportPlayerMovement(report: MovementAudioState): void {
    if (!report.isPlaying) {
      this.resetFootstepCadence();
      return;
    }

    const active = report.isMoving && report.distanceMoved > 0.001 && report.speed > 0.25;
    if (!active) {
      this.resetFootstepCadence();
      return;
    }

    const maxSpeed = Math.max(0.5, report.maxSpeed);
    const speedRatio = Math.max(0.18, Math.min(1.15, report.speed / maxSpeed));
    const strideLen = 1.4 + (1.9 - 1.4) * Math.min(1, speedRatio);

    if (!this.wasMoving) {
      this.strideAccumulator = Math.max(this.strideAccumulator, strideLen * 0.72);
    }

    this.strideAccumulator += report.distanceMoved;
    if (this.strideAccumulator >= strideLen) {
      this.strideAccumulator = this.strideAccumulator % strideLen;
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (nowMs - this.lastFootstepMs >= 145) {
        this.lastFootstepMs = nowMs;
        this.playFootstep(report.isSprinting, speedRatio, report.surface, undefined, this.localCharacterId);
      }
    }

    this.wasMoving = true;
  }

  reportRemotePlayerMovement(playerId: string, report: RemoteMovementAudioState): void {
    let state = this.remoteStrides.get(playerId);
    if (!state) {
      state = { stride: 0, wasMoving: false, lastStepMs: 0 };
      this.remoteStrides.set(playerId, state);
    }

    if (!report.isPlaying || this.allAudioMutedPeers.has(playerId)) {
      state.stride = 0;
      state.wasMoving = false;
      return;
    }

    const active = report.isMoving && report.distanceMoved > 0.001 && report.speed > 0.25;
    if (!active) {
      state.stride = 0;
      state.wasMoving = false;
      return;
    }

    const maxSpeed = Math.max(0.5, report.maxSpeed);
    const speedRatio = Math.max(0.18, Math.min(1.15, report.speed / maxSpeed));
    const strideLen = 1.4 + (1.9 - 1.4) * Math.min(1, speedRatio);

    if (!state.wasMoving) {
      state.stride = Math.max(state.stride, strideLen * 0.72);
    }

    state.stride += report.distanceMoved;
    if (state.stride >= strideLen) {
      state.stride = state.stride % strideLen;
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (nowMs - state.lastStepMs >= 155) {
        state.lastStepMs = nowMs;
        this.playFootstep(report.isSprinting, speedRatio, report.surface, report.spatial);
      }
    }

    state.wasMoving = true;
  }

  playFootstep(
    sprinting: boolean,
    speedRatio = sprinting ? 1 : 0.65,
    surface: SurfaceType = 'flagstone',
    spatial?: SpatialSoundOptions,
    characterId: CharacterId = 'explorer',
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted) return;

    // The floating Lantern Sprite has no legs: give it a soft hover chime.
    if (characterId === 'lantern-sprite') {
      this.playSpriteHover();
      return;
    }
    const timbre = CHARACTER_FOOTSTEP_TIMBRE[characterId] ?? CHARACTER_FOOTSTEP_TIMBRE.explorer;

    if (spatial) {
      const check = this.computeSpatialAttenuation(spatial);
      if (check.gainScale <= 0.015) return;
    }

    if (this.stoneSurfaceBuffers.length === 0) {
      this.buildNoiseAndFootstepBuffers(ctx);
    }

    const profile = SURFACE_PROFILES[surface] ?? SURFACE_PROFILES.flagstone;
    const stepStyle = getFootstepSoundOption(spatial ? 'soft_leather' : this.footstepSound);
    const attackSec = stepStyle.attackMs / 1000;
    const now = ctx.currentTime;
    const clampedSpeed = Math.max(0.18, Math.min(1.15, speedRatio));
    const leftRightSign = this.stepParity === 0 ? -1 : 1;
    this.stepParity = (this.stepParity + 1) % 2;

    const isWet = this.activeWeather === 'rain' || this.activeWeather === 'storm';
    const isSnow = this.activeWeather === 'snow' && surface === 'courtyard_cobble';

    let bufIdx = Math.floor(Math.random() * this.stoneSurfaceBuffers.length);
    if (this.stoneSurfaceBuffers.length > 1 && bufIdx === this.lastStepBufferIdx) {
      bufIdx =
        (bufIdx + 1 + Math.floor(Math.random() * (this.stoneSurfaceBuffers.length - 1))) %
        this.stoneSurfaceBuffers.length;
    }
    this.lastStepBufferIdx = bufIdx;

    const { destination: outputTarget, cleanup: cleanupSpatial } = this.resolveSpatialDestination(
      ctx,
      spatial,
      leftRightSign * (0.08 + Math.random() * 0.04),
    );
    // Release the temporary spatial node chain once the step's tail has decayed.
    setTimeout(cleanupSpatial, 800);

    // 1. Clean warm sole/boot-heel thump
    const thumpOsc = ctx.createOscillator();
    thumpOsc.type = 'sine';
    const baseFreq =
      ((sprinting ? 112 : 90) +
        clampedSpeed * 12 +
        leftRightSign * 4 +
        (Math.random() - 0.5) * 10) *
      stepStyle.freqShift *
      timbre.pitch;
    thumpOsc.frequency.setValueAtTime(baseFreq, now);
    thumpOsc.frequency.exponentialRampToValueAtTime(
      Math.max(28, (42 + Math.random() * 8) * stepStyle.freqShift),
      now + 0.065,
    );

    const thumpGain = ctx.createGain();
    const thumpAmp = Math.max(
      0.005,
      (sprinting ? 0.22 : 0.13) *
        clampedSpeed *
        profile.thumpScale *
        (isSnow ? 0.78 : 1) *
        stepStyle.thumpMultiplier *
        timbre.thump,
    );
    thumpGain.gain.setValueAtTime(0.001, now);
    thumpGain.gain.linearRampToValueAtTime(thumpAmp, now + attackSec);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    thumpOsc.connect(thumpGain);
    thumpGain.connect(outputTarget);
    thumpOsc.start(now);
    thumpOsc.stop(now + 0.08);

    // 2. Smooth low-passed surface tap (no high-frequency scratch)
    const stoneSrc = ctx.createBufferSource();
    stoneSrc.buffer = this.stoneSurfaceBuffers[bufIdx];
    stoneSrc.playbackRate.value =
      ((isSnow ? 0.72 : 0.88) + clampedSpeed * 0.12 + Math.random() * 0.12) *
      (0.85 + 0.15 * stepStyle.freqShift);

    const stoneBand = ctx.createBiquadFilter();
    stoneBand.type = 'bandpass';
    stoneBand.frequency.value = Math.max(
      180,
      (isSnow
        ? 310 + Math.random() * 70
        : profile.tapFreq + (sprinting ? 90 : 0) + Math.random() * 110) * stepStyle.freqShift,
    );
    stoneBand.Q.value = isSnow ? 0.75 : stepStyle.id === 'hard_boots' ? 1.25 : 1.05;

    const stoneLp = ctx.createBiquadFilter();
    stoneLp.type = 'lowpass';
    stoneLp.frequency.value = Math.max(
      220,
      (isSnow ? 480 : profile.bodyCutoff) * stepStyle.cutoffScale,
    );

    const stoneGain = ctx.createGain();
    const tapAmp = Math.max(
      0.004,
      profile.tapGain *
        (sprinting ? 1.25 : 0.85) *
        clampedSpeed *
        (0.88 + Math.random() * 0.22) *
        stepStyle.tapMultiplier *
        timbre.tap,
    );
    stoneGain.gain.setValueAtTime(0.001, now);
    stoneGain.gain.linearRampToValueAtTime(tapAmp, now + attackSec);
    stoneGain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

    stoneSrc.connect(stoneBand);
    stoneBand.connect(stoneLp);
    stoneLp.connect(stoneGain);
    stoneGain.connect(outputTarget);
    stoneSrc.start(now);

    // 3. Weather-aware wet puddle sheen on rainy/stormy stone
    if (isWet && (surface === 'courtyard_cobble' || surface === 'flagstone' || surface === 'cobble_grit')) {
      const wetSrc = ctx.createBufferSource();
      wetSrc.buffer = this.stoneSurfaceBuffers[(bufIdx + 1) % this.stoneSurfaceBuffers.length];
      wetSrc.playbackRate.value = 1.05 + Math.random() * 0.15;

      const wetFilter = ctx.createBiquadFilter();
      wetFilter.type = 'bandpass';
      wetFilter.frequency.value = (680 + Math.random() * 220) * stepStyle.freqShift;
      wetFilter.Q.value = 1.8;

      const wetGain = ctx.createGain();
      wetGain.gain.setValueAtTime(0.001, now + 0.01);
      wetGain.gain.linearRampToValueAtTime(
        Math.max(0.003, 0.045 * clampedSpeed * stepStyle.tapMultiplier),
        now + 0.02,
      );
      wetGain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

      wetSrc.connect(wetFilter);
      wetFilter.connect(wetGain);
      wetGain.connect(outputTarget);
      wetSrc.start(now + 0.01);
    }

    // 4. Optional brass-threshold / sanctuary marble warm harmonic tap
    if (profile.metallicRingFreq > 0 && stepStyle.tapMultiplier > 0.35 && timbre.ring > 0) {
      const ringOsc = ctx.createOscillator();
      ringOsc.type = 'sine';
      ringOsc.frequency.setValueAtTime(
        profile.metallicRingFreq * (0.97 + Math.random() * 0.06) * stepStyle.freqShift,
        now,
      );
      const ringGain = ctx.createGain();
      ringGain.gain.setValueAtTime(0.001, now);
      ringGain.gain.linearRampToValueAtTime(
        profile.metallicRingGain * clampedSpeed * stepStyle.tapMultiplier * timbre.ring,
        now + attackSec,
      );
      ringGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      ringOsc.connect(ringGain);
      ringGain.connect(outputTarget);
      ringOsc.start(now);
      ringOsc.stop(now + 0.12);
    }

    // 5. Soft corridor stone reflection tail
    const scaledEchoGain = profile.echoGain * clampedSpeed * stepStyle.echoMultiplier;
    if (scaledEchoGain > 0.004 && !isSnow) {
      const echoSrc = ctx.createBufferSource();
      echoSrc.buffer = this.stoneSurfaceBuffers[bufIdx];
      echoSrc.playbackRate.value = 0.8 * (0.9 + 0.1 * stepStyle.freqShift);

      const echoFilter = ctx.createBiquadFilter();
      echoFilter.type = 'lowpass';
      echoFilter.frequency.value = Math.max(200, profile.echoCutoff * stepStyle.cutoffScale);

      const echoGain = ctx.createGain();
      const echoTime = now + 0.05 + Math.random() * 0.018;
      echoGain.gain.setValueAtTime(scaledEchoGain, echoTime);
      echoGain.gain.exponentialRampToValueAtTime(0.001, echoTime + 0.085);

      echoSrc.connect(echoFilter);
      echoFilter.connect(echoGain);
      echoGain.connect(outputTarget);
      echoSrc.start(echoTime);
    }
  }

  /** Soft boot scuff on jump takeoff. */
  playJump(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted) return;
    const now = ctx.currentTime;

    // Cloth/sole scuff: short filtered noise, very restrained.
    if (this.stoneSurfaceBuffers.length > 0) {
      const scuff = ctx.createBufferSource();
      scuff.buffer = this.stoneSurfaceBuffers[0];
      scuff.playbackRate.value = 1.55;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1100;
      bp.Q.value = 0.8;
      const scuffGain = ctx.createGain();
      scuffGain.gain.setValueAtTime(0.001, now);
      scuffGain.gain.linearRampToValueAtTime(0.05, now + 0.012);
      scuffGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      scuff.connect(bp);
      bp.connect(scuffGain);
      scuffGain.connect(this.sfxGain);
      scuff.start(now);
    }

    const body = ctx.createOscillator();
    body.type = 'sine';
    body.frequency.setValueAtTime(150, now);
    body.frequency.exponentialRampToValueAtTime(220, now + 0.09);
    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.001, now);
    bodyGain.gain.linearRampToValueAtTime(0.035, now + 0.015);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    body.connect(bodyGain);
    bodyGain.connect(this.sfxGain);
    body.start(now);
    body.stop(now + 0.12);
  }

  /** Muted boot landing thump; impactSpeed is the downward speed at touch-down. */
  playLand(impactSpeed = 6): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted) return;
    const impact = Math.max(0, Math.min(1, impactSpeed / 8));
    const now = ctx.currentTime;

    const thump = ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(88, now);
    thump.frequency.exponentialRampToValueAtTime(46, now + 0.09);
    const thumpGain = ctx.createGain();
    thumpGain.gain.setValueAtTime(0.001, now);
    thumpGain.gain.linearRampToValueAtTime(0.05 + impact * 0.07, now + 0.008);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    thump.connect(thumpGain);
    thumpGain.connect(this.sfxGain);
    thump.start(now);
    thump.stop(now + 0.14);

    if (this.stoneSurfaceBuffers.length > 0) {
      const tap = ctx.createBufferSource();
      tap.buffer = this.stoneSurfaceBuffers[1 % this.stoneSurfaceBuffers.length];
      tap.playbackRate.value = 0.85;
      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 720;
      const tapGain = ctx.createGain();
      tapGain.gain.setValueAtTime(0.001, now);
      tapGain.gain.linearRampToValueAtTime(0.035 + impact * 0.035, now + 0.006);
      tapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      tap.connect(lowpass);
      lowpass.connect(tapGain);
      tapGain.connect(this.sfxGain);
      tap.start(now);
    }
  }

  playWallBump(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastBumpAt < 420) return;
    this.lastBumpAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(94, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.1);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  playExitProximityChime(distanceRatio: number): void {
    const nowMs = performance.now();
    const interval = Math.max(900, distanceRatio * 2600);
    if (nowMs - this.lastBeaconAt < interval) return;
    this.lastBeaconAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(523.25, now);
    osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.35);

    const gain = ctx.createGain();
    const vol = Math.max(0.04, (1 - distanceRatio) * 0.13);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.48);
  }

  playExitDiscovered(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted) return;
    const now = ctx.currentTime;
    const notes = [392.0, 493.88, 587.33, 783.99];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      const t = now + idx * 0.08;
      osc.frequency.setValueAtTime(freq, t);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.16, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.6);
    });
  }

  /**
   * Plays the one-shot celebratory fireworks sound show. Every cue is scheduled
   * inside FIREWORKS_SOUND_DURATION_MS; visual fireworks continue silently
   * afterward. Safe to call repeatedly (previous show is cancelled first).
   */
  playFireworksShow(): void {
    this.stopFireworksShow();
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted) return;
    if (this.masterVol <= 0.001 || this.sfxVol <= 0.001) return;
    const now = ctx.currentTime;
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(FIREWORKS_MASTER_GAIN, now);
    bus.connect(this.sfxGain);
    this.fireworksGain = bus;

    if (!this.brownNoiseBuffer) {
      this.buildNoiseAndFootstepBuffers(ctx);
    }

    const track = (node: AudioScheduledSourceNode) => {
      this.fireworksSources.push(node);
    };

    for (const cue of FIREWORKS_SOUND_SCHEDULE) {
      const at = now + cue.startMs / 1000;
      const dur = cue.durationMs / 1000;
      const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      if (pan) pan.pan.setValueAtTime(Math.max(-1, Math.min(1, cue.pan)), at);
      const output: AudioNode = pan ?? bus;
      if (pan) {
        pan.connect(bus);
      }

      if (cue.kind === 'launch') {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(520 * cue.pitch, at);
        osc.frequency.exponentialRampToValueAtTime(1650 * cue.pitch, at + dur * 0.85);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.linearRampToValueAtTime(cue.gain, at + dur * 0.25);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
        osc.connect(gain);
        gain.connect(output);
        osc.start(at);
        osc.stop(at + dur + 0.01);
        track(osc);
      } else if (cue.kind === 'boom') {
        const thump = ctx.createOscillator();
        thump.type = 'sine';
        thump.frequency.setValueAtTime(190 * cue.pitch, at);
        thump.frequency.exponentialRampToValueAtTime(42 * cue.pitch, at + dur * 0.55);
        const thumpGain = ctx.createGain();
        thumpGain.gain.setValueAtTime(0.0001, at);
        thumpGain.gain.linearRampToValueAtTime(cue.gain * 0.9, at + 0.018);
        thumpGain.gain.exponentialRampToValueAtTime(0.0001, at + dur * 0.75);
        thump.connect(thumpGain);
        thumpGain.connect(output);
        thump.start(at);
        thump.stop(at + dur + 0.01);
        track(thump);

        if (this.brownNoiseBuffer) {
          const noise = ctx.createBufferSource();
          noise.buffer = this.brownNoiseBuffer;
          noise.playbackRate.value = 1.4 * cue.pitch;
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(2400 * cue.pitch, at);
          lp.frequency.exponentialRampToValueAtTime(320, at + dur * 0.8);
          const noiseGain = ctx.createGain();
          noiseGain.gain.setValueAtTime(0.0001, at);
          noiseGain.gain.linearRampToValueAtTime(cue.gain, at + 0.03);
          noiseGain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
          noise.connect(lp);
          lp.connect(noiseGain);
          noiseGain.connect(output);
          noise.start(at);
          noise.stop(at + dur + 0.01);
          track(noise);
        }
      } else {
        // crackle: shimmering filtered noise tail
        if (this.brownNoiseBuffer) {
          const noise = ctx.createBufferSource();
          noise.buffer = this.brownNoiseBuffer;
          noise.playbackRate.value = 2.6 * cue.pitch;
          const hp = ctx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.setValueAtTime(1400, at);
          const crackleGain = ctx.createGain();
          crackleGain.gain.setValueAtTime(0.0001, at);
          crackleGain.gain.linearRampToValueAtTime(cue.gain, at + 0.05);
          crackleGain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
          noise.connect(hp);
          hp.connect(crackleGain);
          crackleGain.connect(output);
          noise.start(at);
          noise.stop(at + dur + 0.01);
          track(noise);
        }
      }
    }

    if (typeof window !== 'undefined') {
      this.fireworksCleanupTimer = window.setTimeout(() => {
        this.stopFireworksShow();
      }, FIREWORKS_SOUND_DURATION_MS);
    }
  }

  /** Cancels the fireworks show early (leaving results, rematch, dispose). */
  stopFireworksShow(): void {
    if (this.fireworksCleanupTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.fireworksCleanupTimer);
    }
    this.fireworksCleanupTimer = null;
    for (const source of this.fireworksSources) {
      try {
        source.stop();
      } catch {
        // Already stopped or never started.
      }
      try {
        source.disconnect();
      } catch {
        // Ignore disconnect errors.
      }
    }
    this.fireworksSources = [];
    try {
      this.fireworksGain?.disconnect();
    } catch {
      // Ignore disconnect errors.
    }
    this.fireworksGain = null;
  }

  /** Full victory theme (~4.5 s): a rising brass-like melody over a warm closing chord. */
  playVictoryTheme(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted) return;
    const now = ctx.currentTime;

    const melody: Array<[number, number, number]> = [
      [392.0, 0, 0.32],
      [523.25, 0.3, 0.32],
      [659.25, 0.6, 0.45],
      [783.99, 1.0, 0.55],
      [659.25, 1.55, 0.3],
      [783.99, 1.85, 0.3],
      [1046.5, 2.15, 0.85],
    ];
    for (const [freq, start, duration] of melody) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      const at = now + start;
      osc.frequency.setValueAtTime(freq, at);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, at);
      gain.gain.linearRampToValueAtTime(0.13, at + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, at + duration);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(at);
      osc.stop(at + duration + 0.05);
    }

    // Warm closing chord under the final note.
    [261.63, 329.63, 392.0, 523.25].forEach((freq, index) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const at = now + 2.1 + index * 0.03;
      osc.frequency.setValueAtTime(freq, at);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, at);
      gain.gain.linearRampToValueAtTime(0.055, at + 0.25);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 2.4);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(at);
      osc.stop(at + 2.45);
    });
  }

  playVictoryFanfare(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted) return;
    const now = ctx.currentTime;
    const chord = [261.63, 329.63, 392.0, 523.25, 659.25];
    chord.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      const start = now + idx * 0.09;
      osc.frequency.setValueAtTime(freq, start);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.15, start + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 1.25);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(start);
      osc.stop(start + 1.3);
    });
  }

  playUIClick(): void {
    if (!this.uiSoundsEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.045);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.075, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  playPageTurn(): void {
    if (!this.uiSoundsEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted) return;
    const now = ctx.currentTime;

    const bufferSize = Math.floor(ctx.sampleRate * 0.12);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.35));
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(700, now + 0.11);
    filter.Q.value = 1.2;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);

    noise.start(now);
    noise.stop(now + 0.12);
  }

  playMasterTestChime(): void {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastVolumeTestAt < 130) return;
    this.lastVolumeTestAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted || this.masterVol <= 0.001) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(523.25, now);
    osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.09);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  playTorchToggle(on: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted) return;
    const now = ctx.currentTime;

    // Brass latch click
    const clickOsc = ctx.createOscillator();
    clickOsc.type = 'triangle';
    clickOsc.frequency.setValueAtTime(on ? 540 : 390, now);
    clickOsc.frequency.exponentialRampToValueAtTime(on ? 760 : 220, now + 0.045);

    const clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(0.1, now);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    clickOsc.connect(clickGain);
    clickGain.connect(this.sfxGain);
    clickOsc.start(now);
    clickOsc.stop(now + 0.06);

    // Smooth low-passed warm flame swell / snuff puff (zero scratchy static)
    if (!this.brownNoiseBuffer) {
      this.buildNoiseAndFootstepBuffers(ctx);
    }
    if (this.brownNoiseBuffer) {
      const puff = ctx.createBufferSource();
      puff.buffer = this.brownNoiseBuffer;
      puff.playbackRate.value = on ? 1.25 : 0.85;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(on ? 680 : 340, now + 0.01);
      lp.frequency.exponentialRampToValueAtTime(on ? 260 : 120, now + 0.18);

      const puffGain = ctx.createGain();
      puffGain.gain.setValueAtTime(0.001, now + 0.01);
      puffGain.gain.linearRampToValueAtTime(on ? 0.14 : 0.09, now + 0.04);
      puffGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

      puff.connect(lp);
      lp.connect(puffGain);
      puffGain.connect(this.sfxGain);
      puff.start(now + 0.01);
      puff.stop(now + 0.22);
    }
  }

  playLanternModeSwitch(mode: 'wide' | 'spot'): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(mode === 'spot' ? 480 : 720, now);
    osc.frequency.exponentialRampToValueAtTime(mode === 'spot' ? 840 : 450, now + 0.065);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.095, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  playQuickCallout(
    tone: QuickCalloutTone,
    isOwn: boolean,
    spatial?: SpatialSoundOptions,
    senderId?: string,
  ): void {
    if (!isOwn && senderId && this.allAudioMutedPeers.has(senderId)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted) return;
    const now = ctx.currentTime;
    const { destination, cleanup } = this.resolveSpatialDestination(ctx, spatial);
    // The callout pattern is short; drop its spatial chain afterwards.
    setTimeout(cleanup, 900);

    const patterns: Record<QuickCalloutTone, { freqs: number[]; step: number; type: OscillatorType }> = {
      exit: { freqs: [587.33, 739.99, 880.0], step: 0.065, type: 'triangle' },
      alert: { freqs: [523.25, 392.0], step: 0.09, type: 'triangle' },
      guide: { freqs: [493.88, 659.25], step: 0.07, type: 'sine' },
      support: { freqs: [440.0, 523.25], step: 0.08, type: 'sine' },
    };

    const pattern = patterns[tone] ?? patterns.guide;
    const peak = isOwn ? 0.08 : 0.14;

    pattern.freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = pattern.type;
      const start = now + idx * pattern.step;
      osc.frequency.setValueAtTime(freq, start);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(peak, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.26);

      osc.connect(gain);
      gain.connect(destination);
      osc.start(start);
      osc.stop(start + 0.28);
    });
  }

  playRelicPickup(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const t = now + idx * 0.055;
      osc.frequency.setValueAtTime(freq, t);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  playPlateSwitch(active: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted) return;
    const now = ctx.currentTime;

    // Deep stone slab shift
    const slab = ctx.createOscillator();
    slab.type = 'sine';
    slab.frequency.setValueAtTime(active ? 145 : 175, now);
    slab.frequency.exponentialRampToValueAtTime(active ? 92 : 78, now + 0.13);
    const slabGain = ctx.createGain();
    slabGain.gain.setValueAtTime(0.001, now);
    slabGain.gain.linearRampToValueAtTime(0.15, now + 0.01);
    slabGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    slab.connect(slabGain);
    slabGain.connect(this.sfxGain);
    slab.start(now);
    slab.stop(now + 0.16);

    // Crisp mechanical brass latch click
    const latch = ctx.createOscillator();
    latch.type = 'triangle';
    latch.frequency.setValueAtTime(active ? 440 : 320, now + 0.035);
    latch.frequency.exponentialRampToValueAtTime(active ? 640 : 210, now + 0.095);
    const latchGain = ctx.createGain();
    latchGain.gain.setValueAtTime(0.001, now + 0.035);
    latchGain.gain.linearRampToValueAtTime(0.085, now + 0.045);
    latchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    latch.connect(latchGain);
    latchGain.connect(this.sfxGain);
    latch.start(now + 0.035);
    latch.stop(now + 0.13);
  }

  playGateUnlock(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted) return;
    const now = ctx.currentTime;

    // Clean deep stone-door rumble (sine + brown noise, zero buzzy sawtooth)
    const subOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(98, now);
    subOsc.frequency.exponentialRampToValueAtTime(52, now + 0.45);
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.18, now + 0.035);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    subOsc.connect(subGain);
    subGain.connect(this.sfxGain);
    subOsc.start(now);
    subOsc.stop(now + 0.5);

    if (!this.brownNoiseBuffer) {
      this.buildNoiseAndFootstepBuffers(ctx);
    }
    if (this.brownNoiseBuffer) {
      const grind = ctx.createBufferSource();
      grind.buffer = this.brownNoiseBuffer;
      grind.playbackRate.value = 0.72;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 185;
      const grindGain = ctx.createGain();
      grindGain.gain.setValueAtTime(0.001, now);
      grindGain.gain.linearRampToValueAtTime(0.18, now + 0.06);
      grindGain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
      grind.connect(lp);
      lp.connect(grindGain);
      grindGain.connect(this.sfxGain);
      grind.start(now);
      grind.stop(now + 0.54);
    }

    const chime = ctx.createOscillator();
    chime.type = 'sine';
    chime.frequency.setValueAtTime(587.33, now + 0.1);
    chime.frequency.exponentialRampToValueAtTime(880, now + 0.38);
    const chimeGain = ctx.createGain();
    chimeGain.gain.setValueAtTime(0.001, now + 0.1);
    chimeGain.gain.linearRampToValueAtTime(0.12, now + 0.14);
    chimeGain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    chime.connect(chimeGain);
    chimeGain.connect(this.sfxGain);
    chime.start(now + 0.1);
    chime.stop(now + 0.58);
  }

  /** Heavy starting gate swinging open: stone rumble, then a metal clank. */
  playGateOpen(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted) return;
    const now = ctx.currentTime;

    const rumble = ctx.createOscillator();
    rumble.type = 'triangle';
    rumble.frequency.setValueAtTime(52, now);
    rumble.frequency.exponentialRampToValueAtTime(30, now + 1.2);
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 200;
    const rumbleGain = ctx.createGain();
    rumbleGain.gain.setValueAtTime(0.001, now);
    rumbleGain.gain.linearRampToValueAtTime(0.16, now + 0.12);
    rumbleGain.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
    rumble.connect(lowpass);
    lowpass.connect(rumbleGain);
    rumbleGain.connect(this.sfxGain);
    rumble.start(now);
    rumble.stop(now + 1.3);

    [196, 294, 392].forEach((freq, index) => {
      const at = now + 0.95 + index * 0.04;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, at);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, at);
      gain.gain.linearRampToValueAtTime(0.05 / (index + 1), at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.5);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(at);
      osc.stop(at + 0.55);
    });
  }

  /** Gate thudding shut with a metal latch. */
  playGateClose(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted) return;
    const now = ctx.currentTime;

    const thud = ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(90, now);
    thud.frequency.exponentialRampToValueAtTime(34, now + 0.35);
    const thudGain = ctx.createGain();
    thudGain.gain.setValueAtTime(0.001, now);
    thudGain.gain.linearRampToValueAtTime(0.22, now + 0.02);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
    thud.connect(thudGain);
    thudGain.connect(this.sfxGain);
    thud.start(now);
    thud.stop(now + 0.45);

    const latch = ctx.createOscillator();
    latch.type = 'square';
    latch.frequency.setValueAtTime(320, now + 0.28);
    latch.frequency.exponentialRampToValueAtTime(120, now + 0.42);
    const latchGain = ctx.createGain();
    latchGain.gain.setValueAtTime(0.001, now + 0.28);
    latchGain.gain.linearRampToValueAtTime(0.035, now + 0.3);
    latchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    latch.connect(latchGain);
    latchGain.connect(this.sfxGain);
    latch.start(now + 0.28);
    latch.stop(now + 0.5);
  }

  playMarkerDeploy(kind: 'flare' | 'chalk' = 'flare'): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted) return;
    const now = ctx.currentTime;

    if (kind === 'chalk') {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(760, now);
      osc.frequency.exponentialRampToValueAtTime(340, now + 0.045);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.095, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.06);
      return;
    }

    // Warm flare ignition chime + gentle air swell
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(860, now + 0.11);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.1, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  playPingCue(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(784, now);
    osc.frequency.exponentialRampToValueAtTime(1046.5, now + 0.08);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.1, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  playThunderCrack(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted) return;
    if (!this.brownNoiseBuffer) {
      this.buildNoiseAndFootstepBuffers(ctx);
    }
    const now = ctx.currentTime;

    // 1. Initial sharp distant storm crack (filtered brown noise burst, zero sawtooth buzz)
    if (this.brownNoiseBuffer) {
      const crackSrc = ctx.createBufferSource();
      crackSrc.buffer = this.brownNoiseBuffer;
      crackSrc.playbackRate.value = 1.65;
      const crackLp = ctx.createBiquadFilter();
      crackLp.type = 'lowpass';
      crackLp.frequency.setValueAtTime(460, now);
      crackLp.frequency.exponentialRampToValueAtTime(140, now + 0.45);
      const crackGain = ctx.createGain();
      crackGain.gain.setValueAtTime(0.001, now);
      crackGain.gain.linearRampToValueAtTime(0.26, now + 0.03);
      crackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
      crackSrc.connect(crackLp);
      crackLp.connect(crackGain);
      crackGain.connect(this.sfxGain);
      crackSrc.start(now);
      crackSrc.stop(now + 0.6);

      // 2. Deep rolling thunder tail swelling and fading over ~2 seconds
      const rollSrc = ctx.createBufferSource();
      rollSrc.buffer = this.brownNoiseBuffer;
      rollSrc.playbackRate.value = 0.68;
      const rollLp = ctx.createBiquadFilter();
      rollLp.type = 'lowpass';
      rollLp.frequency.setValueAtTime(145, now + 0.08);
      rollLp.frequency.exponentialRampToValueAtTime(65, now + 2.1);
      const rollGain = ctx.createGain();
      rollGain.gain.setValueAtTime(0.001, now + 0.05);
      rollGain.gain.linearRampToValueAtTime(0.32, now + 0.25);
      rollGain.gain.linearRampToValueAtTime(0.18, now + 0.9);
      rollGain.gain.exponentialRampToValueAtTime(0.001, now + 2.2);
      rollSrc.connect(rollLp);
      rollLp.connect(rollGain);
      rollGain.connect(this.sfxGain);
      rollSrc.start(now + 0.05);
      rollSrc.stop(now + 2.25);
    }
  }

  dispose(): void {
    try {
      if (this.musicTimerId !== null && typeof window !== 'undefined') {
        window.clearInterval(this.musicTimerId);
        this.musicTimerId = null;
      }
      for (const peerId of Array.from(this.peerVoiceChannels.keys())) {
        this.detachPeerVoiceStream(peerId);
      }
      this.remoteStrides.clear();
      this.allAudioMutedPeers.clear();
      this.windSource?.stop();
      this.windLfoOsc?.stop();
      this.rainSource?.stop();
      this.flameSource?.stop();
      this.flameLfoOsc?.stop();
      try {
        this.stopFireworksShow();
        for (const player of this.musicTracks.values()) {
          player.el.pause();
          player.source?.disconnect();
          player.gain?.disconnect();
        }
      } catch {
        // Ignore music track teardown errors
      }
      this.musicTracks.clear();
      this.trackUnlocked = false;
      if (this.ctx && this.ctx.state !== 'closed') {
        void this.ctx.close();
      }
    } catch {
      // Ignore audio teardown errors
    }
    this.ambientStarted = false;
    this.ctx = null;
  }
}
