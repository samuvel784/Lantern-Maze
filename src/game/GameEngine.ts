import * as THREE from 'three';
import {
  PLAYER_EYE_HEIGHT,
  SPRINT_SPEED,
  countWallObstructions,
  gridToWorld,
  isAtExit,
  isInExitAlcove,
  isInStartingCourtyard,
  getExitBoardObstacle,
  getStartBoardObstacle,
  isInsideExitPlaza,
  resolveCameraObstruction,
  resolveLobbyCollision,
  worldToGrid,
} from '../../shared/collision.ts';
import { MAZES } from '../../shared/mazeData/index.ts';
import {
  type ConcreteTimeOfDay,
  DEFAULT_MAZE_RULES,
  buildClosedGateCoordSet,
  createInitialWorldState,
  evaluateMedal,
  getMazeFixedTimeOfDay,
  GATE_INTRO_MS,
  pickRandomTimeOfDay,
  pickRandomWeather,
} from '../../shared/mazeMechanics.ts';
import { validateMazeDefinition } from '../../shared/mazeValidator.ts';
import { getStartBoardText } from '../../shared/storyLevels.ts';
import { getSpawnWorldPosition } from '../../shared/spawns.ts';
import type { QuickCalloutTone } from '../../shared/callouts.ts';
import type {
  GhostSample,
  GhostTrace,
  GraphicsQuality,
  LanternMode,
  MatchWorldState,
  MazeDefinition,
  MazeRuleConfig,
  MedalTier,
  ParTimesMs,
  PlayerState,
  RunRecap,
  SplitTelemetryItem,
  TimeOfDayPreset,
  TrailMarkerItem,
  Vec3,
  WeatherType,
  WorldPingItem,
} from '../../shared/types.ts';
import type {
  AudioManager,
  SpatialSoundOptions,
  SurfaceType,
} from '../audio/AudioManager.ts';
import type { WebRTCManager } from '../communication/WebRTCManager.ts';
import type { NetworkClient } from '../multiplayer/NetworkClient.ts';
import { PlayerController } from '../player/PlayerController.ts';
import { RivalRunners, type RivalStanding } from './RivalRunners.ts';
import { DEFAULT_CHARACTER_ID, sanitizeCharacterId, type CharacterId, type EmoteKind } from '../../shared/characters.ts';
import { ExplorerAvatar } from '../rendering/ExplorerAvatar.ts';
import { createLabyrinthMaterials, type LabyrinthMaterials } from '../rendering/Materials.ts';
import { MazeRenderer, type ExitBoardEntry } from '../rendering/MazeRenderer.ts';
import { SceneManager } from '../rendering/SceneManager.ts';
import { WeatherSystem } from '../rendering/WeatherSystem.ts';
import {
  loadSpawnGhostTrace,
  sampleGhostAtTime,
  saveGhostTraceIfPersonalBest,
} from '../storage/GhostStorage.ts';
import {
  getLanternColorPreset,
  type LanternColorId,
  type PlayerSettings,
  type ShadowDistanceMode,
  type TargetFps,
  type TorchFlickerMode,
} from '../storage/SettingsStorage.ts';
import { NETWORK_SYNC_INTERVAL_MS } from './GameConfig.ts';

export interface SoloVictorySummary {
  elapsedMs: number;
  medal: MedalTier;
  parTimesMs?: ParTimesMs;
  splits: SplitTelemetryItem[];
  isNewGhostPb: boolean;
  /** Solo Royale levels: the final standings against the three rival runners. */
  rivalStandings?: RivalStanding[];
}

export interface SwitchPromptInfo {
  id: string;
  label: string;
  active: boolean;
}

export interface GameEngineCallbacks {
  onPointerLockChange: (locked: boolean, fallbackNotice: boolean) => void;
  onPauseRequested: () => void;
  /** Optional spectator state for players who already finished (multiplayer only). */
  onSpectateChange?: (spectating: boolean, targetName: string | null) => void;
  onSoloVictory: (elapsedMs: number, summary?: SoloVictorySummary) => void;
  onContextLost: (lost: boolean) => void;
  onFpsUpdate?: (fps: number) => void;
  onTorchStateChange?: (enabled: boolean) => void;
  onLanternModeChange?: (mode: LanternMode) => void;
  onWorldStateChange?: (worldState: MatchWorldState) => void;
  onMarkerChargesChange?: (charges: number, maxCharges: number) => void;
  onSwitchPromptChange?: (prompt: SwitchPromptInfo | null) => void;
  onSplitRecorded?: (split: SplitTelemetryItem) => void;
  onGhostStatusChange?: (targetMs: number | null) => void;
  onHudHint?: (message: string) => void;
  /** Countdown seconds while the starting gate opens; null when it is open. */
  onGateCountdownChange?: (secondsLeft: number | null) => void;
  onRivalFinished?: (name: string, timeMs: number) => void;
}

interface FootprintEntry {
  x: number;
  z: number;
  yaw: number;
  spawnedAt: number;
  active: boolean;
}

const MAX_FOOTPRINTS = 140;
const FOOTPRINT_LIFETIME_SEC = 12;
const MAX_MARKER_CHARGES = 4;
const MARKER_RECHARGE_MS = 18000;

function createFootprintTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 64, 128);
  ctx.fillStyle = 'rgba(18, 16, 14, 0.58)';
  // Boot sole + heel
  ctx.beginPath();
  ctx.ellipse(32, 42, 16, 28, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(18, 78, 28, 26, 8);
  ctx.fill();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class GameEngine {
  private readonly sceneManager: SceneManager;
  private readonly playerController: PlayerController;
  public readonly playerTorch: THREE.PointLight;
  private readonly playerSpotLight: THREE.SpotLight;
  private readonly playerSpotTarget: THREE.Object3D;
  private readonly playerBeamGeo: THREE.CylinderGeometry;
  private readonly playerBeamMat: THREE.ShaderMaterial;
  private readonly playerBeamMesh: THREE.Mesh;
  private readonly currentBeamColor = new THREE.Color('#ffaa4c');
  private readonly targetBeamColor = new THREE.Color('#ffaa4c');
  private readonly currentSpotColor = new THREE.Color('#ffd79e');
  private readonly targetSpotColor = new THREE.Color('#ffd79e');
  private readonly currentLobbyKeyColor = new THREE.Color('#ffe7c4');
  private readonly targetLobbyKeyColor = new THREE.Color('#ffe7c4');
  private readonly baseLobbyKeyColor = new THREE.Color('#ffe7c4');
  private readonly scratchWarmShift = new THREE.Color('#ff7b3d');
  private readonly scratchBeamTint = new THREE.Color();
  private readonly timer = new THREE.Timer();

  private materials: LabyrinthMaterials | null = null;
  private mazeRenderer: MazeRenderer | null = null;
  private weatherSystem: WeatherSystem | null = null;
  private activeMaze: MazeDefinition | null = null;
  private activeQuality: GraphicsQuality = 'medium';
  private activeRules: MazeRuleConfig = { ...DEFAULT_MAZE_RULES };
  private resolvedRandomTimeOfDay: Exclude<TimeOfDayPreset, 'random' | 'preset'> =
    pickRandomTimeOfDay();
  private resolvedRandomWeather: WeatherType = pickRandomWeather();

  private readonly remoteAvatars = new Map<string, ExplorerAvatar>();
  private rivals: RivalRunners | null = null;
  private readonly remoteStepStates = new Map<string, ReturnType<ExplorerAvatar['update']>>();
  /** Packed `x * 1000 + z` of every cell walked through this run, for the post-finish recap map. */
  private readonly exploredCells = new Set<number>();
  /** Per-squad-member explored cells, keyed by player id (never includes unseen cells). */
  private readonly remoteExploredCells = new Map<string, Set<number>>();
  private localPlayerId = 'local';
  private readonly remoteYPositions = new Map<string, number>();
  private readonly remoteFootprintDist = new Map<string, number>();
  private readonly dioramaAvatars = new Map<string, ExplorerAvatar>();
  private readonly listenerPosScratch = { x: 0, y: PLAYER_EYE_HEIGHT, z: 0 };

  private mode: 'backdrop' | 'lobbyDiorama' | 'preparing' | 'solo' | 'multiplayer' = 'backdrop';
  private paused = false;
  private readonly padPrevButtons: boolean[] = [];
  private lastPadPollMs = 0;
  private padIndex: number | null = null;
  private readonly closedGatesScratch = new Set<string>();
  private readonly entranceGateWorld = new THREE.Vector3();
  private gateIntroRemainingMs = 0;
  private gateIntroActive = false;
  private gateCountdownLast: number | null = null;
  private startGateSealed = false;
  private spectating = false;
  private spectateTargets: Array<{ id: string; name: string }> = [];
  private spectateTargetId: string | null = null;
  private soloCompleted = false;
  private soloFinishedElapsedMs: number | null = null;
  /** Solo run clock starts only once the player actually steps inside the maze. */
  private soloTimerStarted = false;
  private localDisplayName = 'Explorer';
  private localColorIndex = 0;
  private matchStartTime = 0;
  private soloPausedAccumulatedMs = 0;
  private soloPauseStartedAt: number | null = null;
  private lastNetworkEmitAt = 0;
  private moveSeq = 0;
  private frameId = 0;
  private frameTimeoutId = 0;
  private disposed = false;
  private actionKeysSuppressed = false;
  /** Relic rule the current MazeRenderer visuals were built with. */
  private renderedRelicHunt = false;

  // Lobby 3D diorama turntable orbit state + studio front key light
  private dioramaOrbitYaw = 0;
  private dioramaTargetYaw = 0;
  private dioramaOrbitPitch = 0.14;
  private dioramaTargetPitch = 0.14;
  private readonly lobbyFrontLight: THREE.PointLight;
  private lobbyPlayerX = 0;
  private lobbyPlayerZ = 0;
  private lobbyPlayerYaw = Math.PI;
  private localLobbyAvatar: ExplorerAvatar | null = null;
  private lobbyEntranceBarrier: THREE.Group | null = null;

  private baseFov = 72;
  private smoothedBaseFov = 72;
  private torchBrightness = 1.0;
  private torchFlicker: TorchFlickerMode = 'natural';
  private shadowDistance: ShadowDistanceMode = 'near';
  private targetFps: TargetFps = 60;
  private autoTuneEnabled = true;
  private dynamicPerfScale = 1.0;
  private dynamicPerfShadows = true;
  private lowFpsStreak = 0;
  private highFpsStreak = 0;
  private adaptiveSampleFrames = 0;
  private adaptiveSampleMs = 0;
  private lastProximitySyncMs = 0;
  private lastRenderMs = 0;
  private torchNoiseCurrent = 0;
  private torchNoiseTarget = 0;
  private nextTorchSampleAt = 0;
  private torchEnabled = false;
  private lastReportedTorchEnabled = false;
  private lanternMode: LanternMode = 'wide';
  private lanternColor: LanternColorId = 'warm';
  private resizeObserver: ResizeObserver | null = null;
  private pendingResizeRaf = 0;
  private renderPaused = false;
  private perfWarmupUntilMs = 0;
  private lastDioramaSquadKey = '';
  private fpsFrames = 0;
  private fpsWindowMs = 0;

  // Mechanics, world state, markers, pings & ghost racing
  private localWorldState: MatchWorldState = createInitialWorldState(MAZES[0], DEFAULT_MAZE_RULES);
  private readonly soloPlateTimers = new Map<string, number>();
  private markerCharges = MAX_MARKER_CHARGES;
  private markerRechargeProgressMs = 0;
  private lastPingAtMs = 0;
  private nearestSwitchKey: string | null = null;

  // Footprints instanced ring buffer
  private readonly footprintTex: THREE.CanvasTexture;
  private readonly footprintGeo: THREE.PlaneGeometry;
  private readonly footprintMat: THREE.MeshBasicMaterial;
  private readonly footprintMesh: THREE.InstancedMesh;
  private readonly footprints: FootprintEntry[] = Array.from({ length: MAX_FOOTPRINTS }, () => ({
    x: 0,
    z: 0,
    yaw: 0,
    spawnedAt: 0,
    active: false,
  }));
  private footprintCursor = 0;
  /** Footprint lifetime clock: advances only while gameplay is not paused. */
  private footprintElapsedSec = 0;
  private localFootprintAccum = 0;
  private footprintSideFlip = false;
  private readonly fpDummy = new THREE.Object3D();
  // Reused per-frame buffers so mechanism checks do not allocate on low-end phones.
  private readonly scratchPlateIds: string[] = [];
  private readonly scratchSwitchIds: string[] = [];
  private readonly scratchOpenGateIds: string[] = [];

  // Raycaster scratch
  private readonly raycaster = new THREE.Raycaster();
  private readonly centerNdc = new THREE.Vector2(0, 0);

  // Solo Ghost & Speedrun Splits
  private pbGhostTrace: GhostTrace | null = null;
  private ghostAvatar: ExplorerAvatar | null = null;
  private ghostSamples: GhostSample[] = [];
  private nextGhostSampleAtMs = 0;
  private ghostSampleIntervalMs = 100;
  private recordedSplits: SplitTelemetryItem[] = [];
  private readonly recordedSplitIds = new Set<string>();
  private readonly splitTimesMap: Record<string, number> = {};

  constructor(
    private readonly container: HTMLElement,
    private readonly audio: AudioManager,
    private readonly network: NetworkClient,
    private readonly callbacks: GameEngineCallbacks,
    initialSettings: PlayerSettings,
    private readonly webrtc?: WebRTCManager,
  ) {
    this.activeQuality = initialSettings.graphicsQuality;
    this.lanternMode = initialSettings.defaultLanternMode ?? 'wide';
    this.lanternColor = initialSettings.lanternColor ?? 'warm';
    this.activeRules = {
      relicHunt: initialSettings.preferredRelicHunt ?? true,
      timeOfDay: initialSettings.preferredTimeOfDay ?? 'preset',
      weatherOverride: initialSettings.preferredWeatherOverride ?? 'preset',
      ghostEnabled: initialSettings.preferredGhostEnabled ?? true,
      royale: false,
    };

    this.sceneManager = new SceneManager(container, initialSettings.graphicsQuality);
    this.timer.connect(document);

    // Wide Lantern PointLight attached to camera
    this.playerTorch = new THREE.PointLight(0xffb25c, 3.6, 16.5, 1.5);
    this.playerTorch.position.set(0.2, -0.22, -0.26);
    this.playerTorch.shadow.camera.near = 0.2;
    this.playerTorch.shadow.camera.far = 16.5;
    this.playerTorch.shadow.bias = -0.0025;
    this.playerTorch.shadow.normalBias = 0.035;
    this.playerTorch.shadow.radius = 2.5;
    this.sceneManager.camera.add(this.playerTorch);
    this.sceneManager.registerShadowLight(this.playerTorch);

    // Focused Beam SpotLight attached to camera
    this.playerSpotLight = new THREE.SpotLight(0xffe0b2, 9.5, 30, 0.44, 0.46, 1.35);
    this.playerSpotLight.position.set(0.18, -0.18, -0.22);
    this.playerSpotTarget = new THREE.Object3D();
    this.playerSpotTarget.position.set(0, -0.08, -10);
    this.sceneManager.camera.add(this.playerSpotTarget);
    this.playerSpotLight.target = this.playerSpotTarget;
    this.playerSpotLight.visible = false;
    this.sceneManager.camera.add(this.playerSpotLight);

    // Volumetric atmospheric lantern beam cone geometry attached to camera
    this.playerBeamGeo = new THREE.CylinderGeometry(0.055, 1.35, 1.0, 24, 1, true);
    this.playerBeamGeo.rotateX(Math.PI / 2);
    this.playerBeamGeo.translate(0, 0, -0.5);
    this.playerBeamMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color('#ffaa4c') },
        uOpacity: { value: 0.06 },
        uSoftness: { value: 1.65 },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vViewNormal;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        uniform float uSoftness;
        varying vec2 vUv;
        varying vec3 vViewNormal;
        varying vec3 vViewDir;
        void main() {
          float distFrac = 1.0 - vUv.y;
          float nearFade = smoothstep(0.02, 0.18, distFrac);
          float farFade = pow(clamp(vUv.y, 0.0, 1.0), 1.85);
          float edge = pow(abs(dot(normalize(vViewNormal), normalize(vViewDir))), uSoftness);
          float alpha = uOpacity * nearFade * farFade * edge;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    this.playerBeamMesh = new THREE.Mesh(this.playerBeamGeo, this.playerBeamMat);
    this.playerBeamMesh.position.set(0.18, -0.2, -0.24);
    this.playerBeamMesh.rotation.set(0.014, -0.02, 0);
    this.playerBeamMesh.frustumCulled = false;
    this.playerBeamMesh.renderOrder = 2;
    this.playerBeamMesh.visible = false;
    this.sceneManager.camera.add(this.playerBeamMesh);

    // Warm key fill light active in the Lobby Courtyard showcase
    this.lobbyFrontLight = new THREE.PointLight(0xffe7c4, 3.2, 16, 1.35);
    this.lobbyFrontLight.visible = false;
    this.sceneManager.scene.add(this.lobbyFrontLight);
    this.applyLanternColor(true);

    // Footprint decal instanced ring buffer
    this.footprintTex = createFootprintTexture();
    this.footprintGeo = new THREE.PlaneGeometry(0.22, 0.38);
    this.footprintGeo.rotateX(-Math.PI / 2);
    this.footprintMat = new THREE.MeshBasicMaterial({
      map: this.footprintTex,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    this.footprintMesh = new THREE.InstancedMesh(
      this.footprintGeo,
      this.footprintMat,
      MAX_FOOTPRINTS,
    );
    this.footprintMesh.count = 0;
    this.footprintMesh.frustumCulled = false;
    this.sceneManager.scene.add(this.footprintMesh);

    this.playerController = new PlayerController(
      this.sceneManager.camera,
      this.sceneManager.renderer.domElement,
      audio,
      callbacks.onPointerLockChange,
    );
    if ((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV) {
      // Development only: lets automated checks inspect the renderer. Stripped from production builds.
      (window as unknown as { __lanternEngine?: GameEngine }).__lanternEngine = this;
    }
    this.playerController.onRunLatchChange = (on) => {
      callbacks.onHudHint?.(on ? 'Run ON (press R to stop)' : 'Run OFF');
    };

    const canvas = this.sceneManager.renderer.domElement;
    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
    canvas.addEventListener('auxclick', this.handleAuxClick);
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleOrientationResize);
    document.addEventListener('fullscreenchange', this.handleOrientationResize);
    window.addEventListener('keydown', this.handleActionKeyDown);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.scheduleResize());
      this.resizeObserver.observe(this.container);
    }

    this.applySettings(initialSettings);
    this.perfWarmupUntilMs = performance.now() + 1800;
    this.startLoop();
  }

  private readonly handleContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onContextLost(true);
  };

  private readonly handleContextRestored = () => {
    this.callbacks.onContextLost(false);
  };

  private readonly scheduleResize = () => {
    if (this.pendingResizeRaf) return;
    this.pendingResizeRaf = requestAnimationFrame(() => {
      this.pendingResizeRaf = 0;
      if (!this.disposed) {
        this.handleResize();
      }
    });
  };

  private readonly handleResize = () => {
    const changed = this.sceneManager.resize(
      this.container.clientWidth || window.innerWidth,
      this.container.clientHeight || window.innerHeight,
    );
    if (changed && !this.renderPaused && this.mode !== 'backdrop' && this.mode !== 'preparing') {
      this.sceneManager.render();
    }
  };

  private readonly handleOrientationResize = () => {
    this.handleResize();
    window.setTimeout(() => {
      if (!this.disposed) {
        this.handleResize();
      }
    }, 120);
  };

  private readonly handleAuxClick = (e: MouseEvent) => {
    if (e.button !== 1) return;
    if (this.mode !== 'solo' && this.mode !== 'multiplayer') return;
    if (this.paused || this.actionKeysSuppressed) return;
    e.preventDefault();
    this.sendCenterPing();
  };

  private readonly handleActionKeyDown = (e: KeyboardEvent) => {
    if (e.repeat) return;
    if (this.mode !== 'solo' && this.mode !== 'multiplayer') return;
    if (this.paused || this.actionKeysSuppressed) return;
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }
    if (e.code === 'KeyG') {
      this.toggleLanternMode();
    } else if (e.code === 'KeyP') {
      // Toggle mouse look; Esc stays reserved for the browser-level exit.
      this.togglePointerLock();
    } else if (e.code === 'KeyQ') {
      this.deployTrailMarker();
    } else if (e.code === 'KeyV') {
      this.sendCenterPing();
    } else if (e.code === 'KeyE') {
      this.activateNearestSwitch();
    }
  };

  private resetTorchState(): void {
    // Every run starts with the lantern OFF; one tap of G (or the HUD button,
    // gamepad B / D-pad up) turns it on using the configured Wide/Spot beam.
    this.torchEnabled = false;
    this.audio.setTorchActive(false);
    this.emitTorchState(true);
    this.callbacks.onLanternModeChange?.(this.lanternMode);
  }

  private emitTorchState(force = false): void {
    if (force || this.torchEnabled !== this.lastReportedTorchEnabled) {
      this.lastReportedTorchEnabled = this.torchEnabled;
      this.callbacks.onTorchStateChange?.(this.torchEnabled);
    }
  }

  /** Triggers the local cosmetic jump (Space, touch Jump button or gamepad). */
  requestJump(): void {
    if (this.mode !== 'solo' && this.mode !== 'multiplayer' && this.mode !== 'lobbyDiorama') {
      return;
    }
    this.playerController.requestJump();
  }

  setTorch(enabled: boolean): void {
    if ((this.mode !== 'solo' && this.mode !== 'multiplayer') || this.paused) return;
    if (this.torchEnabled === enabled) return;
    this.torchEnabled = enabled;
    this.audio.setTorchActive(this.torchEnabled);
    this.audio.playTorchToggle(this.torchEnabled);
    this.emitTorchState(true);
  }

  toggleTorch(): void {
    if ((this.mode !== 'solo' && this.mode !== 'multiplayer') || this.paused) return;
    this.torchEnabled = !this.torchEnabled;
    this.audio.setTorchActive(this.torchEnabled);
    this.audio.playTorchToggle(this.torchEnabled);
    this.emitTorchState(true);
  }

  /**
   * One control toggles the lantern OFF and ON. Turning it on uses the
   * player's configured beam (Wide or Spot from Settings).
   */
  toggleLanternMode(): void {
    if ((this.mode !== 'solo' && this.mode !== 'multiplayer') || this.paused) return;
    if (this.torchEnabled) {
      this.torchEnabled = false;
      this.audio.setTorchActive(false);
      this.audio.playTorchToggle(false);
    } else {
      this.torchEnabled = true;
      this.audio.setTorchActive(true);
      this.audio.playTorchToggle(true);
    }
    this.emitTorchState(true);
    this.callbacks.onLanternModeChange?.(this.lanternMode);
  }

  setLanternMode(mode: LanternMode): void {
    if (this.lanternMode === mode) return;
    this.lanternMode = mode;
    this.callbacks.onLanternModeChange?.(this.lanternMode);
  }

  getLanternMode(): LanternMode {
    return this.lanternMode;
  }

  private applyLanternColor(immediate = false): void {
    const preset = getLanternColorPreset(this.lanternColor);
    this.targetBeamColor.set(preset.hex);
    this.targetSpotColor.set(preset.spotHex);
    this.targetLobbyKeyColor.copy(this.baseLobbyKeyColor).lerp(this.targetBeamColor, 0.34);

    if (immediate) {
      this.currentBeamColor.copy(this.targetBeamColor);
      this.currentSpotColor.copy(this.targetSpotColor);
      this.currentLobbyKeyColor.copy(this.targetLobbyKeyColor);
      this.playerTorch.color.copy(this.currentBeamColor);
      this.playerSpotLight.color.copy(this.currentSpotColor);
      this.lobbyFrontLight.color.copy(this.currentLobbyKeyColor);
      this.playerBeamMat.uniforms.uColor.value.copy(this.currentSpotColor);
    }

    const ambientMix =
      this.mode === 'lobbyDiorama'
        ? 0.16
        : this.torchEnabled && (this.mode === 'solo' || this.mode === 'multiplayer')
          ? THREE.MathUtils.clamp(0.18 + (this.torchBrightness - 1) * 0.08, 0.12, 0.28)
          : 0;
    this.sceneManager.setLanternAmbientTint(preset.ambientHex, ambientMix, 1);
    this.localLobbyAvatar?.setLanternTint(preset.hex, preset.spotHex, 1);
  }

  private rerollRandomAtmosphere(
    seed?: string,
    rerollTod = true,
    rerollWeather = true,
  ): void {
    if (rerollTod) {
      this.resolvedRandomTimeOfDay = pickRandomTimeOfDay(seed);
    }
    if (rerollWeather) {
      this.resolvedRandomWeather = pickRandomWeather(seed);
    }
  }

  private getConcreteAtmosphere(
    maze: MazeDefinition,
    rules: MazeRuleConfig,
  ): { timeOfDay: ConcreteTimeOfDay; weather: WeatherType } {
    return {
      timeOfDay:
        rules.timeOfDay === 'random'
          ? this.resolvedRandomTimeOfDay
          : rules.timeOfDay === 'preset'
            ? getMazeFixedTimeOfDay(maze)
            : rules.timeOfDay,
      weather:
        rules.weatherOverride === 'random'
          ? this.resolvedRandomWeather
          : rules.weatherOverride === 'preset'
            ? maze.weather
            : rules.weatherOverride,
    };
  }

  setAtmosphereRules(rules: MazeRuleConfig, atmosphereSeed?: string): void {
    const prevRules = this.activeRules;
    if (atmosphereSeed) {
      this.rerollRandomAtmosphere(
        atmosphereSeed,
        rules.timeOfDay === 'random',
        rules.weatherOverride === 'random',
      );
    } else {
      if (rules.timeOfDay === 'random' && prevRules.timeOfDay !== 'random') {
        this.rerollRandomAtmosphere(undefined, true, false);
      }
      if (rules.weatherOverride === 'random' && prevRules.weatherOverride !== 'random') {
        this.rerollRandomAtmosphere(undefined, false, true);
      }
    }
    this.activeRules = { ...rules };
    if (!this.activeMaze) return;
    const { timeOfDay, weather } = this.getConcreteAtmosphere(this.activeMaze, this.activeRules);
    this.sceneManager.applyEnvironment(this.activeMaze, timeOfDay, weather);
    this.weatherSystem?.setWeather(weather, this.activeQuality);
    this.materials?.setWetness(weather === 'rain' || weather === 'storm');
    this.audio.setWeather(weather, timeOfDay);
    this.refreshStartBoard();
  }

  /** Keeps the in-world start board in sync with the screen, maze and active rules. */
  private refreshStartBoard(): void {
    if (!this.mazeRenderer || !this.activeMaze) return;
    this.mazeRenderer.setStartBoardText(
      getStartBoardText(
        this.activeMaze,
        {
          mode: this.mode === 'multiplayer' ? 'squad' : 'solo',
          rules: {
            ghost: this.activeRules.ghostEnabled,
            marble: this.activeRules.relicHunt && (this.activeMaze.relics?.length ?? 0) > 0,
            royale: this.activeRules.royale,
          },
        },
        this.mode === 'lobbyDiorama',
      ),
    );
  }

  applySettings(settings: PlayerSettings): void {
    this.baseFov = settings.fov;
    this.smoothedBaseFov = settings.fov;
    this.torchBrightness = settings.torchBrightness;
    this.torchFlicker = settings.torchFlicker;
    this.lanternColor = settings.lanternColor ?? 'warm';
    this.applyLanternColor();
    const configuredLanternMode = settings.defaultLanternMode ?? this.lanternMode;
    if (configuredLanternMode !== this.lanternMode) {
      this.lanternMode = configuredLanternMode;
      this.callbacks.onLanternModeChange?.(this.lanternMode);
    }
    this.shadowDistance = settings.shadowDistance;
    this.targetFps = settings.targetFps;
    this.autoTuneEnabled = settings.autoTuneEnabled;

    this.dynamicPerfScale = 1.0;
    this.dynamicPerfShadows = true;
    this.lowFpsStreak = 0;
    this.highFpsStreak = 0;
    this.adaptiveSampleFrames = 0;
    this.adaptiveSampleMs = 0;
    this.sceneManager.setDynamicPerformanceScale(1.0, true);

    const qualityChanged = this.activeQuality !== settings.graphicsQuality;
    this.activeQuality = settings.graphicsQuality;

    this.sceneManager.applyQuality(
      settings.graphicsQuality,
      settings.resolutionScale,
      settings.shadowDistance !== 'off',
    );
    this.mazeRenderer?.setQuality(settings.graphicsQuality, settings.shadowDistance);
    this.weatherSystem?.applyQuality(settings.graphicsQuality);
    this.webrtc?.setProximityEnabled(settings.proximityVoice);
    this.playerController.setSettings(
      settings.mouseSensitivity,
      settings.invertY,
      settings.lookSmoothing,
      settings.sprintMode,
      settings.headBob,
    );

    this.sceneManager.setBaseFov(this.baseFov);

    if (this.activeMaze) {
      if (qualityChanged && this.mode !== 'preparing') {
        this.loadMazeScene(this.activeMaze, settings.graphicsQuality, this.activeRules);
        if (this.mode === 'lobbyDiorama') {
          this.lobbyFrontLight.visible = true;
          this.mazeRenderer?.setStartBoardLobbyView(true);
        }
      } else {
        this.setAtmosphereRules(this.activeRules);
      }
    }
  }

  private clearFootprints(): void {
    for (const fp of this.footprints) {
      fp.active = false;
    }
    this.footprintCursor = 0;
    this.footprintMesh.count = 0;
    this.footprintMesh.instanceMatrix.needsUpdate = true;
  }

  private spawnFootprint(x: number, z: number, yaw: number): void {
    this.footprintSideFlip = !this.footprintSideFlip;
    const latOffset = this.footprintSideFlip ? 0.13 : -0.13;
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);

    const entry = this.footprints[this.footprintCursor];
    entry.x = x + rightX * latOffset;
    entry.z = z + rightZ * latOffset;
    entry.yaw = yaw;
    entry.spawnedAt = this.footprintElapsedSec;
    entry.active = true;
    this.footprintCursor = (this.footprintCursor + 1) % MAX_FOOTPRINTS;
  }

  private updateFootprints(dt: number): void {
    // Use a gameplay clock so footprints do not fade while the game is paused.
    if (!this.paused) this.footprintElapsedSec += dt;
    const elapsed = this.footprintElapsedSec;
    let activeCount = 0;
    for (let i = 0; i < MAX_FOOTPRINTS; i++) {
      const fp = this.footprints[i];
      if (!fp.active) continue;
      const age = elapsed - fp.spawnedAt;
      if (age >= FOOTPRINT_LIFETIME_SEC) {
        fp.active = false;
        continue;
      }
      const lifeRatio = 1 - age / FOOTPRINT_LIFETIME_SEC;
      const scale = lifeRatio < 0.35 ? Math.max(0.05, lifeRatio / 0.35) : 1;
      this.fpDummy.position.set(fp.x, 0.015, fp.z);
      this.fpDummy.rotation.set(0, fp.yaw, 0);
      this.fpDummy.scale.set(scale, scale, scale);
      this.fpDummy.updateMatrix();
      this.footprintMesh.setMatrixAt(activeCount, this.fpDummy.matrix);
      activeCount++;
    }
    const prevCount = this.footprintMesh.count;
    this.footprintMesh.count = activeCount;
    if (activeCount > 0 || prevCount > 0) {
      this.footprintMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private clearGhostAvatar(): void {
    if (this.ghostAvatar) {
      this.sceneManager.scene.remove(this.ghostAvatar.group);
      this.ghostAvatar.dispose();
      this.ghostAvatar = null;
    }
  }

  private disposeMazeVisuals(): void {
    this.removeLobbyEntranceBarrier();
    this.clearGhostAvatar();
    this.clearFootprints();
    if (this.weatherSystem) {
      this.sceneManager.scene.remove(this.weatherSystem.points);
      this.weatherSystem.dispose();
      this.weatherSystem = null;
    }
    if (this.mazeRenderer) {
      this.sceneManager.scene.remove(this.mazeRenderer.group);
      this.mazeRenderer.dispose();
      this.mazeRenderer = null;
    }
    if (this.materials) {
      this.materials.dispose();
      this.materials = null;
    }
  }

  private loadMazeScene(
    maze: MazeDefinition,
    quality: GraphicsQuality,
    rules: MazeRuleConfig = this.activeRules,
  ): void {
    this.disposeMazeVisuals();
    this.clearRemoteAvatars();
    this.clearDioramaAvatars();

    this.activeMaze = maze;
    this.activeQuality = quality;
    this.activeRules = { ...rules };
    this.renderedRelicHunt = rules.relicHunt;
    this.exploredCells.clear();
    this.remoteExploredCells.clear();
    this.trackExploredCell(this.playerController.position.x, this.playerController.position.z);
    const entranceWorld = gridToWorld(maze, maze.entranceGate, 0);
    this.entranceGateWorld.set(entranceWorld.x, 0, entranceWorld.z);

    const { timeOfDay: effectiveTimeOfDay, weather: effectiveWeather } =
      this.getConcreteAtmosphere(maze, this.activeRules);

    this.materials = createLabyrinthMaterials(this.sceneManager.renderer, maze, quality);
    this.materials.setWetness(effectiveWeather === 'rain' || effectiveWeather === 'storm');

    this.mazeRenderer = new MazeRenderer(
      maze,
      this.materials,
      quality,
      this.shadowDistance,
      this.activeRules.relicHunt,
      { timeOfDay: effectiveTimeOfDay, weather: effectiveWeather },
    );
    this.mazeRenderer.onCastleGateOpening = () => this.audio.playGateUnlock();
    this.sceneManager.scene.add(this.mazeRenderer.group);
    this.refreshStartBoard();

    this.weatherSystem = new WeatherSystem(effectiveWeather, quality);
    this.sceneManager.scene.add(this.weatherSystem.points);

    this.sceneManager.applyEnvironment(maze, effectiveTimeOfDay, effectiveWeather);
    this.applyLanternColor();
    this.audio.setAmbientProfile(maze.ambientProfile);
    this.audio.setWeather(effectiveWeather, effectiveTimeOfDay);

    if (!this.sceneManager.isSoftwareGl) {
      this.sceneManager.renderer.compile(this.sceneManager.scene, this.sceneManager.camera);
    }
    this.timer.update();
    this.perfWarmupUntilMs = performance.now() + 1800;
    this.adaptiveSampleFrames = 0;
    this.adaptiveSampleMs = 0;
  }

  enterBackdropMode(
    maze: MazeDefinition,
    quality: GraphicsQuality,
    rules: MazeRuleConfig = this.activeRules,
  ): void {
    const mazeChanged = !this.activeMaze || this.activeMaze.id !== maze.id;
    this.mode = 'backdrop';
    this.resetGateIntro();
    this.paused = false;
    this.soloCompleted = false;
    this.soloFinishedElapsedMs = null;
    this.soloTimerStarted = false;
    this.soloPauseStartedAt = null;
    this.mazeRenderer?.stopCelebration();
    this.lobbyFrontLight.visible = false;
    this.playerBeamMesh.visible = false;
    this.sceneManager.setLanternAmbientTint(getLanternColorPreset(this.lanternColor).ambientHex, 0, 1);
    this.removeLobbyEntranceBarrier();
    this.localLobbyAvatar = null;
    this.clearGhostAvatar();
    this.clearFootprints();
    this.resetTorchState();
    this.audio.resetFootstepCadence();
    this.webrtc?.resetAllPeerProximity();
    this.playerController.setEnabled(false);
    this.clearRemoteAvatars();
    this.clearDioramaAvatars();
    this.callbacks.onSwitchPromptChange?.(null);

    if (mazeChanged) {
      this.rerollRandomAtmosphere(
        undefined,
        rules.timeOfDay === 'random',
        rules.weatherOverride === 'random',
      );
    }

    if (
      mazeChanged ||
      this.activeQuality !== quality ||
      this.renderedRelicHunt !== rules.relicHunt
    ) {
      this.loadMazeScene(maze, quality, rules);
    } else {
      this.setAtmosphereRules(rules);
      this.audio.setAmbientProfile(maze.ambientProfile);
    }
    this.mazeRenderer?.setStartBoardLobbyView(false);
  }

  enterLobbyDiorama(
    maze: MazeDefinition,
    squadPlayers: PlayerState[],
    localName: string,
    localColorIndex: number,
    quality: GraphicsQuality,
    rules: MazeRuleConfig = this.activeRules,
    atmosphereSeed?: string,
    localCharacterId: CharacterId = DEFAULT_CHARACTER_ID,
  ): void {
    const wasLobby = this.mode === 'lobbyDiorama';
    const wasInRun = this.mode === 'solo' || this.mode === 'multiplayer';
    const mazeChanged = !this.activeMaze || this.activeMaze.id !== maze.id;
    this.mode = 'lobbyDiorama';
    this.resetGateIntro();
    if (wasInRun) this.audio.playGateClose();
    this.paused = false;
    this.soloCompleted = false;
    this.soloFinishedElapsedMs = null;
    this.soloTimerStarted = false;
    this.soloPauseStartedAt = null;
    this.mazeRenderer?.stopCelebration();
    this.dioramaOrbitYaw = 0;
    this.dioramaTargetYaw = 0;
    this.dioramaOrbitPitch = 0.14;
    this.dioramaTargetPitch = 0.14;
    this.lobbyFrontLight.visible = true;
    this.audio.resetFootstepCadence();
    this.webrtc?.resetAllPeerProximity();
    this.playerController.setCameraOverride(false);
    this.playerController.setLobbyMode(true);
    this.clearRemoteAvatars();
    this.clearGhostAvatar();
    this.clearFootprints();
    this.callbacks.onGhostStatusChange?.(null);
    this.callbacks.onSwitchPromptChange?.(null);

    if (
      wasLobby &&
      !mazeChanged &&
      this.activeQuality === quality &&
      this.lobbyEntranceBarrier &&
      !atmosphereSeed &&
      this.activeRules.timeOfDay === rules.timeOfDay &&
      this.activeRules.weatherOverride === rules.weatherOverride &&
      this.renderedRelicHunt === rules.relicHunt &&
      this.activeRules.ghostEnabled === rules.ghostEnabled
    ) {
      this.syncLobbyDioramaSquad(squadPlayers, localName, localColorIndex, localCharacterId);
      this.mazeRenderer?.setStartBoardLobbyView(true);
      return;
    }

    if (atmosphereSeed || !wasLobby || mazeChanged) {
      this.rerollRandomAtmosphere(
        atmosphereSeed,
        rules.timeOfDay === 'random',
        rules.weatherOverride === 'random',
      );
    }

    if (
      mazeChanged ||
      this.activeQuality !== quality ||
      this.renderedRelicHunt !== rules.relicHunt
    ) {
      this.loadMazeScene(maze, quality, rules);
    } else {
      this.setAtmosphereRules(rules, atmosphereSeed);
      this.audio.setAmbientProfile(maze.ambientProfile);
    }

    const gateWorld = gridToWorld(maze, maze.entranceGate, 0);
    const cs = maze.cellSize;
    this.lobbyPlayerX = gateWorld.x;
    this.lobbyPlayerZ = gateWorld.z - cs * 1.5;
    this.lobbyPlayerYaw = Math.PI;

    this.createLobbyEntranceBarrier(maze);
    this.mazeRenderer?.setStartBoardLobbyView(true);
    this.syncLobbyDioramaSquad(squadPlayers, localName, localColorIndex, localCharacterId);
  }

  /** Plays an emote on a player's avatar (in the lobby preview or in the maze). */
  playEmote(playerId: string, kind: EmoteKind): void {
    (this.remoteAvatars.get(playerId) ?? this.dioramaAvatars.get(playerId))?.playEmote(kind);
  }

  /** Plays an emote on your own lobby avatar (solo preview or squad room). */
  playLocalEmote(kind: EmoteKind): void {
    this.localLobbyAvatar?.playEmote(kind);
  }

  syncLobbyDioramaSquad(
    squadPlayers: PlayerState[],
    localName: string,
    localColorIndex: number,
    localCharacterId: CharacterId = DEFAULT_CHARACTER_ID,
  ): void {
    if (!this.activeMaze || this.mode !== 'lobbyDiorama') return;

    const gateWorld = gridToWorld(this.activeMaze, this.activeMaze.entranceGate, 0);
    const cs = this.activeMaze.cellSize;
    const courtyardCenterX = gateWorld.x;
    const courtyardCenterZ = gateWorld.z - cs * 1.6;

    const teammateSlots: { dx: number; dz: number; yaw: number }[] = [
      { dx: -1.75, dz: -0.35, yaw: Math.PI - 0.16 },
      { dx: 1.75, dz: -0.35, yaw: Math.PI + 0.16 },
      { dx: -2.85, dz: -0.85, yaw: Math.PI - 0.28 },
      { dx: 2.85, dz: -0.85, yaw: Math.PI + 0.28 },
      { dx: -0.9, dz: -1.35, yaw: Math.PI - 0.08 },
      { dx: 0.9, dz: -1.35, yaw: Math.PI + 0.08 },
      { dx: 0, dz: -2.0, yaw: Math.PI },
    ];

    const localId = this.network.getSocketId() || '';
    const hasLocalMatch = localId.length > 0 && squadPlayers.some((p) => p.id === localId);
    const entries =
      squadPlayers.length > 0
        ? squadPlayers.slice(0, 7).map((p, idx) => ({
            id: p.id,
            name: p.displayName,
            colorIndex: p.colorIndex,
            characterId: sanitizeCharacterId(p.characterId),
            isSelf: hasLocalMatch ? p.id === localId : idx === 0,
          }))
        : [
            {
              id: 'local-preview',
              name: localName.trim() || 'Explorer',
              colorIndex: localColorIndex,
              characterId: localCharacterId,
              isSelf: true,
            },
          ];

    const nextSquadKey = `${this.activeMaze.id}|${entries
      .map((e) => `${e.id}:${e.name}:${e.colorIndex}:${e.characterId}:${e.isSelf ? 1 : 0}`)
      .join(',')}`;
    if (nextSquadKey === this.lastDioramaSquadKey && this.dioramaAvatars.size === entries.length) {
      return;
    }

    this.clearDioramaAvatars();
    this.localLobbyAvatar = null;
    this.lastDioramaSquadKey = nextSquadKey;

    let teammateIdx = 0;
    entries.forEach((entry) => {
      const avatar = new ExplorerAvatar(entry.name, entry.colorIndex, entry.isSelf, false, entry.characterId);
      if (entry.isSelf) {
        avatar.setImmediateTransform(this.lobbyPlayerX, this.lobbyPlayerZ, this.lobbyPlayerYaw);
        const preset = getLanternColorPreset(this.lanternColor);
        avatar.setLanternTint(preset.hex, preset.spotHex, 1);
        this.localLobbyAvatar = avatar;
      } else {
        const slot = teammateSlots[teammateIdx % teammateSlots.length];
        teammateIdx += 1;
        avatar.setImmediateTransform(
          courtyardCenterX + slot.dx,
          courtyardCenterZ + slot.dz,
          slot.yaw,
        );
      }
      this.dioramaAvatars.set(entry.id, avatar);
      this.sceneManager.scene.add(avatar.group);
    });
  }

  private createLobbyEntranceBarrier(maze: MazeDefinition): void {
    this.removeLobbyEntranceBarrier();
    const gateWorld = gridToWorld(maze, maze.entranceGate, 0);
    const cs = maze.cellSize;
    const group = new THREE.Group();
    group.position.set(gateWorld.x, 0, gateWorld.z - cs * 0.46);

    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd4a037,
      roughness: 0.28,
      metalness: 0.86,
    });
    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x22262e,
      roughness: 0.6,
      metalness: 0.7,
    });
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0xffb25c,
      emissive: new THREE.Color(0xe86a28),
      emissiveIntensity: 1.4,
      roughness: 0.2,
      metalness: 0.3,
    });

    const postGeo = new THREE.CylinderGeometry(0.18, 0.22, 4.2, 12);
    const postL = new THREE.Mesh(postGeo, ironMat);
    postL.position.set(-cs * 0.46, 2.1, 0);
    const postR = new THREE.Mesh(postGeo, ironMat);
    postR.position.set(cs * 0.46, 2.1, 0);

    const finialGeo = new THREE.SphereGeometry(0.24, 12, 10);
    const finialL = new THREE.Mesh(finialGeo, brassMat);
    finialL.position.set(-cs * 0.46, 4.35, 0);
    const finialR = new THREE.Mesh(finialGeo, brassMat);
    finialR.position.set(cs * 0.46, 4.35, 0);

    const barGeo = new THREE.CylinderGeometry(0.045, 0.045, cs * 0.96, 10);
    barGeo.rotateZ(Math.PI / 2);
    [0.75, 1.45, 2.15, 2.85].forEach((y) => {
      const bar = new THREE.Mesh(barGeo, brassMat);
      bar.position.set(0, y, 0);
      group.add(bar);
    });

    const grateGeo = new THREE.CylinderGeometry(0.028, 0.028, 2.8, 8);
    const count = 7;
    for (let i = 0; i < count; i++) {
      const gx = -cs * 0.4 + (cs * 0.8 * (i + 0.5)) / count;
      const grate = new THREE.Mesh(grateGeo, ironMat);
      grate.position.set(gx, 1.8, 0);
      group.add(grate);
    }

    const sealGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.08, 16);
    sealGeo.rotateX(Math.PI / 2);
    const seal = new THREE.Mesh(sealGeo, glowMat);
    seal.position.set(0, 1.8, 0.04);

    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'rgba(10, 12, 18, 0.9)';
    ctx.roundRect(6, 6, 1012, 116, 20);
    ctx.fill();
    ctx.strokeStyle = '#d4a037';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.fillStyle = '#f4c55b';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('MAZE LOCKED · START GAME TO ENTER', 512, 64);

    const bannerTex = new THREE.CanvasTexture(canvas);
    bannerTex.colorSpace = THREE.SRGBColorSpace;
    bannerTex.anisotropy = this.sceneManager.renderer.capabilities.getMaxAnisotropy();
    const bannerMat = new THREE.SpriteMaterial({
      map: bannerTex,
      transparent: true,
      // Always readable, even when the massive gate is in front of it.
      depthTest: false,
    });
    const bannerSprite = new THREE.Sprite(bannerMat);
    // Above the gate lintel, on the courtyard side.
    bannerSprite.position.set(0, Math.min(maze.wallHeight, 7.2) + 0.8, -1.3);
    bannerSprite.scale.set(6.2, 0.78, 1);
    bannerSprite.renderOrder = 9999;

    group.add(postL, postR, finialL, finialR, seal, bannerSprite);
    this.lobbyEntranceBarrier = group;
    this.sceneManager.scene.add(group);
  }

  private removeLobbyEntranceBarrier(): void {
    if (this.lobbyEntranceBarrier) {
      this.sceneManager.scene.remove(this.lobbyEntranceBarrier);
      this.lobbyEntranceBarrier.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.geometry.dispose();
          if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
          else child.material.dispose();
        } else if (child instanceof THREE.Sprite) {
          child.material.map?.dispose();
          child.material.dispose();
        }
      });
      this.lobbyEntranceBarrier = null;
    }
  }

  rotateLobbyDiorama(deltaX: number, deltaY = 0): void {
    this.dioramaTargetYaw -= deltaX * 0.0085;
    this.dioramaTargetPitch = Math.max(
      -0.85,
      Math.min(1.22, this.dioramaTargetPitch + deltaY * 0.0075),
    );
  }

  /** Safe lobby orbit camera position, clamped in front of walls and the board. */
  private computeLobbyCameraPosition(dist: number, elapsed = 0): { x: number; y: number; z: number } {
    const clampedPitch = Math.max(-0.28, this.dioramaOrbitPitch);
    const cosPitch = Math.cos(clampedPitch);
    const focus = { x: this.lobbyPlayerX, y: 1.25, z: this.lobbyPlayerZ };
    const desired = {
      x: this.lobbyPlayerX + Math.sin(this.dioramaOrbitYaw) * cosPitch * dist,
      y: Math.max(
        0.35,
        1.32 + Math.sin(clampedPitch) * dist + Math.sin(elapsed * 0.7) * 0.015,
      ),
      z: this.lobbyPlayerZ + Math.cos(this.dioramaOrbitYaw) * cosPitch * dist,
    };
    if (!this.activeMaze) return desired;
    const safe = resolveCameraObstruction(this.activeMaze, focus, desired, [
      getStartBoardObstacle(this.activeMaze, 'lobby'),
      getExitBoardObstacle(this.activeMaze),
    ]);
    return { x: safe.x, y: safe.y, z: safe.z };
  }

  resetLobbyDioramaView(): void {
    this.dioramaTargetYaw = 0;
    this.dioramaTargetPitch = 0.14;
  }

  private yieldGpuFrame(): Promise<void> {
    if (this.sceneManager.isSoftwareGl) {
      return new Promise((resolve) => window.setTimeout(resolve, 18));
    }
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve();
      };
      requestAnimationFrame(finish);
      window.setTimeout(finish, 60);
    });
  }

  setRenderPaused(paused: boolean): void {
    this.renderPaused = paused;
    if (!paused && !this.disposed && this.mode !== 'backdrop' && this.mode !== 'preparing') {
      this.timer.update();
      this.perfWarmupUntilMs = Math.max(this.perfWarmupUntilMs, performance.now() + 1400);
    }
  }

  async verifyCoreResources(
    onProgress?: (stageLabel: string, pct: number) => void,
    lobbyWarmup?: {
      maze: MazeDefinition;
      localName: string;
      localColorIndex: number;
      quality: GraphicsQuality;
      rules: MazeRuleConfig;
    },
  ): Promise<void> {
    const gl = this.sceneManager.renderer.getContext();
    if (!gl || gl.isContextLost()) {
      throw new Error('WebGL2 3D rendering context is unavailable or lost.');
    }

    onProgress?.('Loading Game...', 36);
    await this.yieldGpuFrame();

    const targetMaze = lobbyWarmup?.maze ?? this.activeMaze ?? MAZES[0];
    const targetQuality = lobbyWarmup?.quality ?? this.activeQuality;
    const targetRules = lobbyWarmup?.rules ?? this.activeRules;

    if (!this.activeMaze || !this.mazeRenderer || !this.materials || this.activeMaze.id !== targetMaze.id) {
      this.loadMazeScene(targetMaze, targetQuality, targetRules);
    }

    onProgress?.('Loading Game...', 62);
    await this.yieldGpuFrame();

    if (lobbyWarmup) {
      this.enterLobbyDiorama(
        targetMaze,
        [],
        lobbyWarmup.localName,
        lobbyWarmup.localColorIndex,
        targetQuality,
        targetRules,
      );
      const camAspect = this.sceneManager.camera.aspect || 1;
      const dist = camAspect < 0.9 ? Math.min(4.4, 3.35 / Math.max(0.76, camAspect)) : 3.35;
      const camPos = this.computeLobbyCameraPosition(dist);
      this.sceneManager.camera.position.set(camPos.x, camPos.y, camPos.z);
      this.sceneManager.camera.lookAt(this.lobbyPlayerX, 1.25, this.lobbyPlayerZ);
      this.lobbyFrontLight.visible = true;
      this.lobbyFrontLight.position.set(
        this.lobbyPlayerX + Math.sin(this.dioramaOrbitYaw + 0.25) * 2.2,
        2.5,
        this.lobbyPlayerZ + Math.cos(this.dioramaOrbitYaw + 0.25) * 2.2,
      );
    }

    onProgress?.('Loading Game...', 82);
    if (!this.sceneManager.isSoftwareGl) {
      this.sceneManager.renderer.compile(this.sceneManager.scene, this.sceneManager.camera);
    }
    this.sceneManager.render();
    this.timer.update();
    this.perfWarmupUntilMs = performance.now() + 1800;
    await this.yieldGpuFrame();

    if (gl.isContextLost()) {
      throw new Error('WebGL2 context was interrupted during shader compilation.');
    }
  }

  async prepareMatchResources(
    opts: {
      isSolo: boolean;
      maze: MazeDefinition;
      players?: PlayerState[];
      localPlayerId?: string;
      quality: GraphicsQuality;
      rules?: MazeRuleConfig;
      initialWorldState?: MatchWorldState;
      atmosphereSeed?: string;
    },
    onProgress?: (stageLabel: string, pct: number) => void,
  ): Promise<void> {
    const gl = this.sceneManager.renderer.getContext();
    if (!gl || gl.isContextLost()) {
      throw new Error('WebGL2 context unavailable.');
    }

    const rules = opts.rules ?? this.activeRules;
    this.rerollRandomAtmosphere(
      opts.atmosphereSeed,
      rules.timeOfDay === 'random',
      rules.weatherOverride === 'random',
    );
    this.mode = 'preparing';
    this.paused = true;
    this.removeLobbyEntranceBarrier();
    this.localLobbyAvatar = null;
    this.playerController.setPaused(true);
    this.playerController.setEnabled(false);
    this.lobbyFrontLight.visible = false;
    this.actionKeysSuppressed = false;

    onProgress?.('Loading Game...', 22);
    const validation = validateMazeDefinition(opts.maze);
    if (!validation.valid) {
      throw new Error(validation.errors[0] || 'Invalid maze configuration.');
    }
    await this.yieldGpuFrame();

    onProgress?.('Loading Game...', 48);
    this.loadMazeScene(opts.maze, opts.quality, rules);
    this.localWorldState = opts.initialWorldState
      ? structuredClone(opts.initialWorldState)
      : createInitialWorldState(opts.maze, rules);
    this.mazeRenderer?.syncWorldState(this.localWorldState, rules.relicHunt);
    await this.yieldGpuFrame();

    onProgress?.('Loading Game...', 74);
    const players = opts.players ?? [];
    const localId = opts.localPlayerId ?? '';
    const localPlayer = players.find((p) => p.id === localId);
    const spawnPos = localPlayer
      ? localPlayer.position
      : getSpawnWorldPosition(
          opts.maze,
          0,
          PLAYER_EYE_HEIGHT,
          rules.royale ? 7 : 4,
        );
    this.playerController.setPose(spawnPos.x, spawnPos.z, Math.PI, 0);

    if (!opts.isSolo) {
      this.syncRemotePlayers(players, localId);
    }
    await this.yieldGpuFrame();

    onProgress?.('Loading Game...', 92);
    if (!this.sceneManager.isSoftwareGl) {
      this.sceneManager.renderer.compile(this.sceneManager.scene, this.sceneManager.camera);
    }
    this.audio.prepareResources();
    this.mazeRenderer?.update(0, spawnPos.x, spawnPos.z, 0.016);
    this.weatherSystem?.update(0.016, 0, spawnPos.x, spawnPos.z);
    this.sceneManager.render();
    await this.yieldGpuFrame();

    if (gl.isContextLost()) {
      throw new Error('WebGL2 context lost during match resource warm-up.');
    }
    onProgress?.('Loading Game...', 100);
  }

  spawnPreparedMatch(opts: {
    isSolo: boolean;
    maze: MazeDefinition;
    players?: PlayerState[];
    localPlayerId?: string;
    localDisplayName?: string;
    localColorIndex?: number;
    quality: GraphicsQuality;
    rules?: MazeRuleConfig;
    initialWorldState?: MatchWorldState;
    atmosphereSeed?: string;
  }): void {
    const rules = opts.rules ?? this.activeRules;
    if (opts.atmosphereSeed) {
      this.rerollRandomAtmosphere(
        opts.atmosphereSeed,
        rules.timeOfDay === 'random',
        rules.weatherOverride === 'random',
      );
    }
    if (
      !this.activeMaze ||
      this.activeMaze.id !== opts.maze.id ||
      this.activeQuality !== opts.quality ||
      this.renderedRelicHunt !== rules.relicHunt
    ) {
      this.loadMazeScene(opts.maze, opts.quality, rules);
    } else {
      this.setAtmosphereRules(rules, opts.atmosphereSeed);
    }
    this.removeLobbyEntranceBarrier();
    this.localLobbyAvatar = null;
    this.lobbyFrontLight.visible = false;
    this.actionKeysSuppressed = false;
    this.clearFootprints();
    this.clearGhostAvatar();

    // Reset mechanics, splits, and marker charges
    this.soloPlateTimers.clear();
    this.markerCharges = MAX_MARKER_CHARGES;
    this.markerRechargeProgressMs = 0;
    this.callbacks.onMarkerChargesChange?.(this.markerCharges, MAX_MARKER_CHARGES);
    this.nearestSwitchKey = null;
    this.callbacks.onSwitchPromptChange?.(null);

    this.recordedSplits = [];
    this.recordedSplitIds.clear();
    Object.keys(this.splitTimesMap).forEach((k) => delete this.splitTimesMap[k]);
    this.ghostSamples = [];
    this.nextGhostSampleAtMs = 100;
    this.ghostSampleIntervalMs = 100;

    this.localWorldState = opts.initialWorldState
      ? structuredClone(opts.initialWorldState)
      : createInitialWorldState(opts.maze, rules);
    this.mazeRenderer?.syncWorldState(this.localWorldState, rules.relicHunt);
    this.callbacks.onWorldStateChange?.(this.localWorldState);

    const players = opts.players ?? [];
    const localId = opts.localPlayerId ?? '';
    const localPlayer = players.find((p) => p.id === localId);
    const spawnPos = localPlayer
      ? localPlayer.position
      : getSpawnWorldPosition(
          opts.maze,
          0,
          PLAYER_EYE_HEIGHT,
          rules.royale ? 7 : 4,
        );

    if (this.mode !== 'preparing') {
      this.playerController.setPose(spawnPos.x, spawnPos.z, Math.PI, 0);
    }

    this.mode = opts.isSolo ? 'solo' : 'multiplayer';
    this.mazeRenderer?.setStartBoardLobbyView(false);
    this.paused = false;
    this.playerController.setEnabled(true);
    this.playerController.setPaused(false);
    this.soloCompleted = false;
    this.soloFinishedElapsedMs = null;
    this.soloTimerStarted = false;
    this.startGateSealed = false;
    this.localDisplayName = opts.localDisplayName?.trim() || 'Explorer';
    this.localColorIndex = opts.localColorIndex ?? 0;
    this.localPlayerId = opts.localPlayerId ?? (opts.isSolo ? 'local' : '');
    this.mazeRenderer?.stopCelebration();
    this.matchStartTime = performance.now();
    if (opts.isSolo) this.beginGateIntro(GATE_INTRO_MS);
    this.soloPausedAccumulatedMs = 0;
    this.soloPauseStartedAt = null;
    this.moveSeq = 0;
    this.resetTorchState();

    if (opts.isSolo) {
      this.syncExitLeaderboard([
        {
          displayName: this.localDisplayName,
          colorIndex: this.localColorIndex,
          finished: false,
        },
      ]);
    } else if (opts.players) {
      this.syncExitLeaderboard(
        opts.players.map((p) => ({
          displayName: p.displayName,
          colorIndex: p.colorIndex,
          finished: Boolean(p.reachedExit),
          timeMs: p.exitTimeMs,
        })),
      );
    }

    if (opts.isSolo) {
      this.ghostSamples.push({
        t: 0,
        x: Number(spawnPos.x.toFixed(2)),
        z: Number(spawnPos.z.toFixed(2)),
        yaw: Math.PI,
        moving: false,
        sprinting: false,
      });
    }

    // Load PB Ghost trace in Solo if enabled. An imported friend challenge
    // ghost takes priority so you can race it even without your own PB.
    this.pbGhostTrace = loadSpawnGhostTrace({
      isSolo: opts.isSolo,
      ghostEnabled: rules.ghostEnabled,
      mazeId: opts.maze.id,
      relicHunt: rules.relicHunt,
    });
    if (this.pbGhostTrace && this.pbGhostTrace.samples.length > 0) {
      const ghost = new ExplorerAvatar('PB Ghost', 2, false, true);
      const first = this.pbGhostTrace.samples[0];
      ghost.setImmediateTransform(first.x, first.z, first.yaw);
      this.ghostAvatar = ghost;
      this.sceneManager.scene.add(ghost.group);
    }
    this.callbacks.onGhostStatusChange?.(
      opts.isSolo && this.pbGhostTrace ? this.pbGhostTrace.bestTimeMs : null,
    );

    this.rivals?.dispose();
    this.rivals = null;
    if (opts.isSolo && rules.royale) {
      // Solo Royale: three rival runners race the player to the gate.
      this.rivals = new RivalRunners(opts.maze, this.sceneManager.scene, opts.localColorIndex ?? 0);
    }

    if (opts.isSolo) {
      this.webrtc?.resetAllPeerProximity();
    } else {
      this.syncRemotePlayers(players, localId);
      if (this.webrtc && this.activeMaze) {
        for (const p of players) {
          if (p.id === localId) continue;
          const spatial = this.buildSpatialOptions(p.position, 34);
          this.webrtc.updatePeerProximity(p.id, {
            sourcePos: {
              x: p.position.x,
              y: Number.isFinite(p.position.y) ? p.position.y : PLAYER_EYE_HEIGHT,
              z: p.position.z,
            },
            listenerPos: {
              x: this.playerController.position.x,
              y: this.playerController.position.y,
              z: this.playerController.position.z,
            },
            listenerYaw: this.playerController.yaw,
            wallCount: spatial?.wallCount ?? 0,
          });
        }
      }
    }
    this.refreshStartBoard();
    this.audio.unlockAndStartAmbient();
  }

  startSoloMatch(
    maze: MazeDefinition,
    quality: GraphicsQuality,
    rules: MazeRuleConfig = this.activeRules,
  ): void {
    this.loadMazeScene(maze, quality, rules);
    this.spawnPreparedMatch({ isSolo: true, maze, quality, rules });
  }

  applyServerWorldState(nextState: MatchWorldState): void {
    const prevRelics = this.localWorldState.collectedRelicIds.length;
    const prevOpenCount = this.localWorldState.openGateIds.length;
    const prevUnlocked = this.localWorldState.exitUnlocked;

    this.localWorldState = structuredClone(nextState);
    this.mazeRenderer?.syncWorldState(this.localWorldState, this.activeRules.relicHunt);
    this.callbacks.onWorldStateChange?.(this.localWorldState);

    if (nextState.collectedRelicIds.length > prevRelics) {
      this.audio.playRelicPickup();
      const newlyCollectedId =
        nextState.collectedRelicIds[nextState.collectedRelicIds.length - 1];
      const relicDef = this.activeMaze?.relics?.find((r) => r.id === newlyCollectedId);
      if (relicDef) {
        this.recordSplit(`relic_${relicDef.id}`, relicDef.label, 'relic');
      }
    }
    if (
      nextState.openGateIds.length > prevOpenCount ||
      (!prevUnlocked && nextState.exitUnlocked)
    ) {
      this.audio.playGateUnlock();
      if (!prevUnlocked && nextState.exitUnlocked) {
        this.callbacks.onHudHint?.('All Relics Gathered · Sanctuary Exit Seal Opened!');
      }
    }
  }

  applyServerMarker(marker: TrailMarkerItem): void {
    const exists = this.localWorldState.markers.some((m) => m.id === marker.id);
    if (!exists) {
      this.localWorldState = {
        ...this.localWorldState,
        markers: [...this.localWorldState.markers.slice(-39), marker],
      };
      this.mazeRenderer?.syncMarkers(this.localWorldState.markers);
      this.callbacks.onWorldStateChange?.(this.localWorldState);
      if (marker.ownerId !== this.network.getSocketId()) {
        this.audio.playMarkerDeploy();
      }
    }
  }

  applyServerPing(ping: WorldPingItem): void {
    const exists = this.localWorldState.pings.some((p) => p.id === ping.id);
    if (!exists) {
      const now = Date.now();
      this.localWorldState = {
        ...this.localWorldState,
        pings: [
          ...this.localWorldState.pings.filter((p) => p.expiresAt > now).slice(-11),
          ping,
        ],
      };
      this.mazeRenderer?.syncPings(this.localWorldState.pings);
      this.callbacks.onWorldStateChange?.(this.localWorldState);
      if (ping.ownerId !== this.network.getSocketId()) {
        this.audio.playPingCue();
      }
    }
  }

  private recordSplit(
    id: string,
    label: string,
    kind: SplitTelemetryItem['kind'],
  ): void {
    if (this.recordedSplitIds.has(id)) return;
    this.recordedSplitIds.add(id);
    const timeMs = this.getActiveRunElapsedMs();
    const pbSplitTime = this.pbGhostTrace?.splits?.[id];
    const deltaMs = pbSplitTime !== undefined ? timeMs - pbSplitTime : undefined;
    const item: SplitTelemetryItem = { id, label, kind, timeMs, deltaMs };
    this.splitTimesMap[id] = timeMs;
    this.recordedSplits.push(item);
    this.callbacks.onSplitRecorded?.(item);
  }

  deployTrailMarker(): void {
    if ((this.mode !== 'solo' && this.mode !== 'multiplayer') || this.paused || !this.activeMaze) {
      return;
    }
    if (this.markerCharges <= 0) {
      this.callbacks.onHudHint?.('No marker charges left — recharging...');
      return;
    }

    this.markerCharges -= 1;
    this.callbacks.onMarkerChargesChange?.(this.markerCharges, MAX_MARKER_CHARGES);

    let kind: 'flare' | 'chalk' = 'flare';
    let pos: Vec3 = {
      x: this.playerController.position.x,
      y: 0.02,
      z: this.playerController.position.z,
    };
    let normal: Vec3 = { x: 0, y: 1, z: 0 };

    if (this.mazeRenderer) {
      this.raycaster.setFromCamera(this.centerNdc, this.sceneManager.camera);
      this.raycaster.far = 5.2;
      const hits = this.raycaster.intersectObjects(this.mazeRenderer.getRaycastTargets(), false);
      const hit = hits[0];
      if (hit && hit.face) {
        const worldNormal = hit.face.normal
          .clone()
          .transformDirection(hit.object.matrixWorld)
          .normalize();
        if (Math.abs(worldNormal.y) < 0.45) {
          kind = 'chalk';
          pos = { x: hit.point.x, y: hit.point.y, z: hit.point.z };
          normal = { x: worldNormal.x, y: worldNormal.y, z: worldNormal.z };
        } else {
          pos = { x: hit.point.x, y: 0.02, z: hit.point.z };
        }
      }
    }

    this.audio.playMarkerDeploy(kind);

    if (this.mode === 'solo') {
      const now = Date.now();
      const marker: TrailMarkerItem = {
        id: `m-${now}-${Math.random().toString(36).slice(2, 6)}`,
        ownerId: 'solo',
        ownerName: 'Explorer',
        colorIndex: 0,
        kind,
        position: pos,
        normal,
        createdAt: now,
        expiresAt: now + 180000,
      };
      this.localWorldState = {
        ...this.localWorldState,
        markers: [...this.localWorldState.markers.slice(-39), marker],
      };
      this.mazeRenderer?.syncMarkers(this.localWorldState.markers);
      this.callbacks.onWorldStateChange?.(this.localWorldState);
    } else {
      void this.network.placeMarker(kind, pos, normal);
    }
  }

  sendCenterPing(): void {
    if ((this.mode !== 'solo' && this.mode !== 'multiplayer') || this.paused || !this.activeMaze) {
      return;
    }
    const now = performance.now();
    if (now - this.lastPingAtMs < 1100) return;
    this.lastPingAtMs = now;

    this.raycaster.setFromCamera(this.centerNdc, this.sceneManager.camera);
    this.raycaster.far = 36;
    const dir = this.raycaster.ray.direction;

    let pos: Vec3 = {
      x: this.playerController.position.x + dir.x * 8,
      y: 0.15,
      z: this.playerController.position.z + dir.z * 8,
    };
    let normal: Vec3 = { x: 0, y: 1, z: 0 };
    let targetKind: WorldPingItem['targetKind'] = 'floor';
    let label = 'Look Here';

    if (this.mazeRenderer) {
      const hits = this.raycaster.intersectObjects(this.mazeRenderer.getRaycastTargets(), false);
      if (hits.length > 0) {
        const hit = hits[0];
        pos = { x: hit.point.x, y: Math.max(0.15, hit.point.y), z: hit.point.z };
        if (hit.face) {
          const wn = hit.face.normal
            .clone()
            .transformDirection(hit.object.matrixWorld)
            .normalize();
          normal = { x: wn.x, y: wn.y, z: wn.z };
          if (Math.abs(wn.y) < 0.45) {
            targetKind = 'wall';
            label = 'Wall Route';
          } else {
            targetKind = 'floor';
            label = 'Corridor';
          }
        }
      }
    }

    // Check semantic proximity of ping point to relics, gates, or exit
    if (this.activeRules.relicHunt && this.activeMaze.relics) {
      for (const r of this.activeMaze.relics) {
        if (this.localWorldState.collectedRelicIds.includes(r.id)) continue;
        const rw = gridToWorld(this.activeMaze, r.coord, 1.2);
        if (Math.hypot(rw.x - pos.x, rw.z - pos.z) < 3.2) {
          pos = { x: rw.x, y: 1.2, z: rw.z };
          targetKind = 'relic';
          label = 'Relic';
          break;
        }
      }
    }
    if (targetKind !== 'relic' && this.activeMaze.gates) {
      for (const g of this.activeMaze.gates) {
        const gw = gridToWorld(this.activeMaze, g.coord, 1.2);
        if (Math.hypot(gw.x - pos.x, gw.z - pos.z) < 3.4) {
          pos = { x: gw.x, y: 1.2, z: gw.z };
          targetKind = 'gate';
          label = g.kind === 'relic_exit' ? 'Sealed Exit' : 'Shortcut Gate';
          break;
        }
      }
    }
    const exitWorld = gridToWorld(this.activeMaze, this.activeMaze.exit, 1.4);
    if (Math.hypot(exitWorld.x - pos.x, exitWorld.z - pos.z) < 4.5) {
      pos = { x: exitWorld.x, y: 1.4, z: exitWorld.z };
      targetKind = 'exit';
      label = 'Exit Door';
    }

    this.audio.playPingCue();

    if (this.mode === 'solo') {
      const ts = Date.now();
      const ping: WorldPingItem = {
        id: `p-${ts}-${Math.random().toString(36).slice(2, 6)}`,
        ownerId: 'solo',
        ownerName: 'Explorer',
        colorIndex: 0,
        position: pos,
        normal,
        label,
        targetKind,
        createdAt: ts,
        expiresAt: ts + 10_000,
      };
      this.localWorldState = {
        ...this.localWorldState,
        pings: [
          ...this.localWorldState.pings.filter((p) => p.expiresAt > ts).slice(-11),
          ping,
        ],
      };
      this.mazeRenderer?.syncPings(this.localWorldState.pings);
      this.callbacks.onWorldStateChange?.(this.localWorldState);
    } else {
      void this.network.sendWorldPing(pos, normal, label, targetKind);
    }
  }

  activateNearestSwitch(): void {
    if ((this.mode !== 'solo' && this.mode !== 'multiplayer') || this.paused || !this.activeMaze) {
      return;
    }
    const px = this.playerController.position.x;
    const pz = this.playerController.position.z;
    const sw = (this.activeMaze.plates ?? []).find((p) => {
      if (p.kind !== 'switch') return false;
      const w = gridToWorld(this.activeMaze!, p.coord, 0);
      return Math.hypot(w.x - px, w.z - pz) <= 2.7;
    });
    if (!sw) return;

    this.audio.playPlateSwitch(true);
    if (this.mode === 'solo') {
      const now = Date.now();
      this.soloPlateTimers.set(sw.id, now + (sw.latchSeconds ?? 24) * 1000);
      this.recomputeSoloMechanisms(now);
    } else {
      void this.network.activateSwitch(sw.id).then((res) => {
        if (res.ok && res.data) {
          this.applyServerWorldState(res.data);
        }
      });
    }
  }

  private recomputeSoloMechanisms(nowMs: number): void {
    if (!this.activeMaze) return;
    const plates = this.activeMaze.plates;
    const activePlateIds = this.scratchPlateIds;
    const activeSwitchIds = this.scratchSwitchIds;
    const openGateIds = this.scratchOpenGateIds;
    activePlateIds.length = 0;
    activeSwitchIds.length = 0;
    openGateIds.length = 0;

    if (plates) {
      for (const mech of plates) {
        const exp = this.soloPlateTimers.get(mech.id) ?? 0;
        if (exp > nowMs) {
          if (mech.kind === 'plate') activePlateIds.push(mech.id);
          else activeSwitchIds.push(mech.id);
        } else {
          this.soloPlateTimers.delete(mech.id);
        }
      }
    }

    const gates = this.activeMaze.gates;
    if (plates && gates) {
      for (const gate of gates) {
        if (gate.kind !== 'plate_shortcut') continue;
        let anyActive = false;
        for (const p of plates) {
          if (p.targetGateId !== gate.id) continue;
          if (activePlateIds.includes(p.id) || activeSwitchIds.includes(p.id)) {
            anyActive = true;
            break;
          }
        }
        if (anyActive) openGateIds.push(gate.id);
      }
    }

    const prevPlateIds = this.localWorldState.activePlateIds;
    const prevSwitchIds = this.localWorldState.activeSwitchIds;
    const prevOpen = this.localWorldState.openGateIds;
    let changed =
      prevPlateIds.length !== activePlateIds.length ||
      prevSwitchIds.length !== activeSwitchIds.length ||
      prevOpen.length !== openGateIds.length;
    if (!changed) {
      for (let i = 0; i < activePlateIds.length; i++) {
        if (prevPlateIds[i] !== activePlateIds[i]) {
          changed = true;
          break;
        }
      }
    }
    if (!changed) {
      for (let i = 0; i < activeSwitchIds.length; i++) {
        if (prevSwitchIds[i] !== activeSwitchIds[i]) {
          changed = true;
          break;
        }
      }
    }
    if (!changed) {
      for (let i = 0; i < openGateIds.length; i++) {
        if (prevOpen[i] !== openGateIds[i]) {
          changed = true;
          break;
        }
      }
    }
    if (!changed) return;

    let newlyOpened = false;
    for (const id of openGateIds) {
      if (!prevOpen.includes(id)) {
        newlyOpened = true;
        break;
      }
    }

    if (changed) {
      this.localWorldState = {
        ...this.localWorldState,
        activePlateIds: activePlateIds.slice(),
        activeSwitchIds: activeSwitchIds.slice(),
        openGateIds: openGateIds.slice(),
      };
      this.mazeRenderer?.syncWorldState(this.localWorldState, this.activeRules.relicHunt);
      this.callbacks.onWorldStateChange?.(this.localWorldState);
      if (newlyOpened) {
        this.audio.playGateUnlock();
        this.callbacks.onHudHint?.('Vault Shortcut Gate Opened!');
      }
    }
  }

  private updateSoloWorldTick(maze: MazeDefinition, px: number, pz: number): void {
    const now = Date.now();
    let changed = false;

    // 1. Collect Key Relics
    if (this.activeRules.relicHunt && maze.relics) {
      for (const relic of maze.relics) {
        if (this.localWorldState.collectedRelicIds.includes(relic.id)) continue;
        const w = gridToWorld(maze, relic.coord, 0);
        if (Math.hypot(w.x - px, w.z - pz) <= 1.65) {
          const nextCollected = [...this.localWorldState.collectedRelicIds, relic.id];
          const allCollected = nextCollected.length >= maze.relics.length;
          this.localWorldState = {
            ...this.localWorldState,
            collectedRelicIds: nextCollected,
            relicCollectors: { ...this.localWorldState.relicCollectors, [relic.id]: 'Explorer' },
            exitUnlocked: allCollected,
          };
          changed = true;
          this.audio.playRelicPickup();
          this.recordSplit(`relic_${relic.id}`, relic.label, 'relic');
          if (allCollected) {
            this.audio.playGateUnlock();
            this.callbacks.onHudHint?.('All Relics Found · Sanctuary Exit Seal Unlocked!');
          } else {
            this.callbacks.onHudHint?.(
              `Collected ${relic.label} (${nextCollected.length}/${maze.relics.length})`,
            );
          }
        }
      }
    }

    // 2. Pressure Plate stepping latches
    const plates = maze.plates;
    if (plates) {
      for (const mech of plates) {
        if (mech.kind !== 'plate') continue;
        const w = gridToWorld(maze, mech.coord, 0);
        if (Math.hypot(w.x - px, w.z - pz) <= 1.45) {
          const wasActive = (this.soloPlateTimers.get(mech.id) ?? 0) > now;
          this.soloPlateTimers.set(mech.id, now + (mech.latchSeconds ?? 18) * 1000);
          if (!wasActive) {
            this.audio.playPlateSwitch(true);
          }
        }
      }
    }

    // 3. Recompute active plates/switches & open gates
    this.recomputeSoloMechanisms(now);

    // 4. Prune expired pings
    if (this.pruneExpiredPings(now)) changed = true;

    if (changed) {
      this.mazeRenderer?.syncWorldState(this.localWorldState, this.activeRules.relicHunt);
      this.callbacks.onWorldStateChange?.(this.localWorldState);
    }
  }

  /**
   * Drops expired pings only when one has actually expired, so the common
   * frame (no pings, none expired) allocates nothing.
   */
  private pruneExpiredPings(now: number): boolean {
    const pings = this.localWorldState.pings;
    let hasExpired = false;
    for (const p of pings) {
      if (p.expiresAt <= now) {
        hasExpired = true;
        break;
      }
    }
    if (!hasExpired) return false;
    const validPings = pings.filter((p) => p.expiresAt > now);
    this.localWorldState = { ...this.localWorldState, pings: validPings };
    this.mazeRenderer?.syncPings(validPings);
    return true;
  }

  private updateSharedProximityAndPrompts(maze: MazeDefinition, px: number, pz: number): void {
    // Checkpoint splits (Solo & Co-op telemetry)
    if (maze.checkpoints) {
      maze.checkpoints.forEach((cp, idx) => {
        const splitId = `cp_${idx + 1}`;
        if (this.recordedSplitIds.has(splitId)) return;
        const w = gridToWorld(maze, cp, 0);
        if (Math.hypot(w.x - px, w.z - pz) <= 2.2) {
          this.recordSplit(splitId, `Brazier ${idx + 1}`, 'checkpoint');
        }
      });
    }

    // Nearest interactive wall lever switch prompt
    const sw = maze.plates?.find((p) => {
      if (p.kind !== 'switch') return false;
      const w = gridToWorld(maze, p.coord, 0);
      return Math.hypot(w.x - px, w.z - pz) <= 2.7;
    });
    const nextKey = sw ? `${sw.id}:${this.localWorldState.activeSwitchIds.includes(sw.id)}` : null;
    if (nextKey !== this.nearestSwitchKey) {
      this.nearestSwitchKey = nextKey;
      this.callbacks.onSwitchPromptChange?.(
        sw
          ? {
              id: sw.id,
              label: sw.label,
              active: this.localWorldState.activeSwitchIds.includes(sw.id),
            }
          : null,
      );
    }

    // Prune expired pings locally too in multiplayer display
    if (this.pruneExpiredPings(Date.now())) {
      this.callbacks.onWorldStateChange?.(this.localWorldState);
    }
  }

  syncRemotePlayers(players: PlayerState[], localPlayerId: string): void {
    const activeIds = new Set<string>();
    for (const p of players) {
      if (p.id === localPlayerId || !p.connected) continue; // players who left have no avatar any more
      activeIds.add(p.id);
      this.trackExploredCellFor(p.id, p.position.x, p.position.z);
      this.remoteYPositions.set(
        p.id,
        Number.isFinite(p.position.y) ? p.position.y : PLAYER_EYE_HEIGHT,
      );
      let avatar = this.remoteAvatars.get(p.id);
      if (!avatar) {
        avatar = new ExplorerAvatar(p.displayName, p.colorIndex, false, false, sanitizeCharacterId(p.characterId));
        avatar.setImmediateTransform(p.position.x, p.position.z, p.yaw, p.pitch);
        this.remoteAvatars.set(p.id, avatar);
        this.sceneManager.scene.add(avatar.group);
      } else {
        avatar.pushRemoteState(p.position.x, p.position.z, p.yaw, p.moving, p.sprinting, p.pitch);
      }
    }

    for (const [id, avatar] of this.remoteAvatars.entries()) {
      if (!activeIds.has(id)) {
        this.sceneManager.scene.remove(avatar.group);
        avatar.dispose();
        this.remoteAvatars.delete(id);
        this.remoteYPositions.delete(id);
        this.remoteFootprintDist.delete(id);
      }
    }
  }

  pushRemoteMovement(payload: {
    playerId: string;
    position: Vec3;
    yaw: number;
    pitch?: number;
    moving: boolean;
    sprinting: boolean;
  }): void {
    this.trackExploredCellFor(payload.playerId, payload.position.x, payload.position.z);
    const avatar = this.remoteAvatars.get(payload.playerId);
    if (!avatar) return;
    this.remoteYPositions.set(
      payload.playerId,
      Number.isFinite(payload.position.y) ? payload.position.y : PLAYER_EYE_HEIGHT,
    );
    avatar.pushRemoteState(
      payload.position.x,
      payload.position.z,
      payload.yaw,
      payload.moving,
      payload.sprinting,
      payload.pitch ?? 0,
    );
  }

  /**
   * Holds everyone behind the massive starting gate for `remainingMs`.
   * Players may freely walk, run and jump around the starting plaza while the
   * gate stays closed (both solo and multiplayer). The run clock does not start
   * here: it starts when the first player actually enters the maze.
   */
  beginGateIntro(remainingMs: number): void {
    const remaining = Math.max(0, remainingMs);
    this.gateIntroRemainingMs = remaining;
    this.gateIntroActive = remaining > 0;
    this.playerController.setMovementFrozen(false);
    this.mazeRenderer?.setStartingGateOpen(!this.gateIntroActive, true);
    this.emitGateCountdown(remaining > 0 ? Math.ceil(remaining / 1000) : null);
    if (!this.gateIntroActive) this.onStartingGateOpened();
  }

  private emitGateCountdown(seconds: number | null): void {
    if (this.gateCountdownLast === seconds) return;
    this.gateCountdownLast = seconds;
    this.callbacks.onGateCountdownChange?.(seconds);
  }

  private onStartingGateOpened(): void {
    this.gateIntroActive = false;
    this.gateIntroRemainingMs = 0;
    this.playerController.setMovementFrozen(false);
    this.mazeRenderer?.setStartingGateOpen(true);
    this.audio.playGateOpen();
    this.emitGateCountdown(null);
    this.callbacks.onHudHint?.('The starting gate is open — enter the maze to start the timer!');
  }

  /** Applies the server's “everyone is inside, the gate is sealed” state. */
  applyStartGateSnapshot(closedAt?: number): void {
    if (!closedAt || this.startGateSealed) return;
    this.startGateSealed = true;
    this.mazeRenderer?.setStartingGateOpen(false);
    this.audio.playGateClose();
  }

  private sealStartingGate(): void {
    if (this.startGateSealed) return;
    this.startGateSealed = true;
    this.mazeRenderer?.setStartingGateOpen(false);
    this.audio.playGateClose();
  }

  private resetGateIntro(): void {
    this.gateIntroActive = false;
    this.gateIntroRemainingMs = 0;
    this.startGateSealed = false;
    this.playerController.setMovementFrozen(false);
    this.mazeRenderer?.setStartingGateOpen(false, true);
    this.emitGateCountdown(null);
  }

  /** Polls the first connected gamepad: sticks move/look, face buttons trigger actions. */
  private pollGamepad(): void {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return;
    // Without a controller, only scan getGamepads() at 10 Hz to save phone work.
    // Once a pad is connected, poll every frame so quick button taps are not lost.
    const nowMs = performance.now();
    let pad: Gamepad | null = null;
    if (this.padIndex !== null) {
      pad = navigator.getGamepads()[this.padIndex] ?? null;
      if (!pad) this.padIndex = null;
    }
    if (!pad) {
      if (nowMs - this.lastPadPollMs < 100) return;
      this.lastPadPollMs = nowMs;
      const pads = navigator.getGamepads();
      for (let i = 0; i < pads.length; i++) {
        const candidate = pads[i];
        if (candidate) {
          pad = candidate;
          this.padIndex = candidate.index;
          break;
        }
      }
    }
    if (!pad) {
      this.padPrevButtons.length = 0;
      this.playerController.setGamepadInput(0, 0, 0, 0, false);
      return;
    }
    const dead = (v: number): number => {
      const a = Math.abs(v);
      if (a < 0.18) return 0;
      return (Math.sign(v) * (a - 0.18)) / 0.82;
    };
    const moveX = dead(pad.axes[0] ?? 0);
    const moveY = -dead(pad.axes[1] ?? 0); // stick up = forward
    const lookX = dead(pad.axes[2] ?? 0);
    const lookY = dead(pad.axes[3] ?? 0);
    const pressed = (i: number) => Boolean(pad!.buttons[i]?.pressed);

    this.playerController.setGamepadInput(
      moveX,
      moveY,
      lookX,
      lookY,
      pressed(7) || pressed(6), // RT / LT = sprint
    );

    const edge = (i: number) => pressed(i) && !this.padPrevButtons[i];
    if ((this.mode === 'solo' || this.mode === 'multiplayer' || this.mode === 'lobbyDiorama') && !this.paused) {
      // Jump: RB or L3 (works in maze runs and the free-roam lobby).
      if (edge(5) || edge(10)) this.requestJump();
    }
    const inRun = this.mode === 'solo' || this.mode === 'multiplayer';
    if (inRun && !this.paused) {
      if (edge(0)) this.activateNearestSwitch(); // A
      if (edge(1)) this.toggleLanternMode(); // B
      if (edge(2)) this.deployTrailMarker(); // X
      if (edge(3)) this.sendCenterPing(); // Y
      if (edge(12)) this.toggleLanternMode(); // D-pad up
      if (edge(9)) this.callbacks.onPauseRequested?.(); // Start
    }

    this.padPrevButtons.length = pad.buttons.length;
    for (let i = 0; i < pad.buttons.length; i++) this.padPrevButtons[i] = pressed(i);
  }

  /** Remaining racers/runners the spectator camera can follow. */
  updateSpectateTargets(targets: Array<{ id: string; name: string }>): void {
    this.spectateTargets = targets;
    if (this.spectateTargetId && !targets.some((t) => t.id === this.spectateTargetId)) {
      if (targets.length > 0) {
        this.spectateTargetId = targets[0].id;
        this.emitSpectate();
      } else {
        this.stopSpectating();
      }
    }
  }

  startSpectating(): boolean {
    if (this.mode !== 'multiplayer' || this.spectateTargets.length === 0) return false;
    this.spectating = true;
    this.spectateTargetId = this.spectateTargets[0].id;
    this.playerController.setCameraOverride(true);
    this.emitSpectate();
    return true;
  }

  stopSpectating(): void {
    if (!this.spectating) return;
    this.spectating = false;
    this.spectateTargetId = null;
    this.playerController.setCameraOverride(false);
    this.playerController.setPose(
      this.playerController.position.x,
      this.playerController.position.z,
      this.playerController.yaw,
      this.playerController.pitch,
    );
    this.emitSpectate();
  }

  cycleSpectating(direction: number): void {
    if (!this.spectating || this.spectateTargets.length === 0) return;
    const index = Math.max(
      0,
      this.spectateTargets.findIndex((t) => t.id === this.spectateTargetId),
    );
    const next =
      (index + direction + this.spectateTargets.length) % this.spectateTargets.length;
    this.spectateTargetId = this.spectateTargets[next].id;
    this.emitSpectate();
  }

  private emitSpectate(): void {
    const name = this.spectateTargetId
      ? (this.spectateTargets.find((t) => t.id === this.spectateTargetId)?.name ?? null)
      : null;
    this.callbacks.onSpectateChange?.(this.spectating, name);
  }

  private updateSpectatorCamera(dt: number): void {
    if (!this.spectating) return;
    const target = this.spectateTargetId
      ? this.remoteAvatars.get(this.spectateTargetId)
      : undefined;
    if (!target) {
      this.cycleSpectating(1);
      return;
    }
    const pos = target.group.position;
    const yaw = target.group.rotation.y;
    // Sit behind and above the followed player (forward is -z).
    const desiredX = pos.x + Math.sin(yaw) * 3.1;
    const desiredZ = pos.z + Math.cos(yaw) * 3.1;
    const desiredY = pos.y + 2.0;
    const camera = this.sceneManager.camera;
    const blend = 1 - Math.exp(-9 * dt);
    const candidate = {
      x: camera.position.x + (desiredX - camera.position.x) * blend,
      y: camera.position.y + (desiredY - camera.position.y) * blend,
      z: camera.position.z + (desiredZ - camera.position.z) * blend,
    };
    const focus = { x: pos.x, y: pos.y + 1.1, z: pos.z };
    const safe = this.activeMaze
      ? resolveCameraObstruction(this.activeMaze, focus, candidate, [
          getStartBoardObstacle(this.activeMaze, 'run'),
          getExitBoardObstacle(this.activeMaze),
        ])
      : candidate;
    camera.position.set(safe.x, safe.y, safe.z);
    camera.lookAt(pos.x, pos.y + 1.1, pos.z);
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    this.playerController.setPaused(paused);
    if (paused) {
      this.audio.resetFootstepCadence();
      if (this.mode === 'solo' && this.soloTimerStarted && this.soloPauseStartedAt === null) {
        this.soloPauseStartedAt = performance.now();
      }
    } else if (this.mode === 'solo' && this.soloPauseStartedAt !== null) {
      this.soloPausedAccumulatedMs += performance.now() - this.soloPauseStartedAt;
      this.soloPauseStartedAt = null;
    }
  }

  getActiveSoloElapsedMs(): number {
    if (this.soloFinishedElapsedMs !== null) {
      return this.soloFinishedElapsedMs;
    }
    if (!this.soloTimerStarted || this.gateIntroActive) return 0;
    const now = performance.now();
    const pendingPause = this.soloPauseStartedAt !== null ? now - this.soloPauseStartedAt : 0;
    return Math.max(0, now - this.matchStartTime - this.soloPausedAccumulatedMs - pendingPause);
  }

  syncExitLeaderboard(entries: ExitBoardEntry[]): void {
    this.mazeRenderer?.updateExitLeaderboard(entries);
  }

  startExitCelebration(): void {
    this.mazeRenderer?.startCelebration();
  }

  stopExitCelebration(): void {
    this.mazeRenderer?.stopCelebration();
  }

  private getActiveRunElapsedMs(): number {
    if (this.mode === 'solo') return this.getActiveSoloElapsedMs();
    return Math.max(0, performance.now() - this.matchStartTime);
  }

  requestPointerLock(): void {
    this.playerController.requestPointerLock();
  }

  /** Toggles mouse look: locked -> release, unlocked -> request the lock again. */
  togglePointerLock(): void {
    if ((this.mode !== 'solo' && this.mode !== 'multiplayer') || this.paused) return;
    if (this.playerController.isPointerLocked) {
      this.playerController.releasePointerLock(true);
    } else {
      this.playerController.requestPointerLock();
    }
  }

  unlockPointerForOverlay(): void {
    this.playerController.releasePointerLock(true);
  }

  releasePointerLock(suppressPause = true): void {
    this.playerController.releasePointerLock(suppressPause);
  }

  setVirtualJoystick(x: number, y: number): void {
    this.playerController.setVirtualJoystick(x, y);
  }

  setTouchSprint(active: boolean): void {
    this.playerController.setTouchSprint(active);
  }

  applyTouchLook(dx: number, dy: number): void {
    this.audio.unlockAndStartAmbient();
    this.playerController.applyTouchLook(dx, dy);
  }

  getCameraYaw(): number {
    return this.playerController.yaw;
  }

  getPlayerPosition(): Vec3 {
    const pos = this.playerController.position;
    return { x: pos.x, y: pos.y, z: pos.z };
  }

  private updatePlayerTorchFlicker(dt: number, elapsed: number): void {
    const preset = getLanternColorPreset(this.lanternColor);
    const colorAlpha = 1 - Math.exp(-8.5 * Math.max(dt, 0.001));
    this.currentBeamColor.lerp(this.targetBeamColor, colorAlpha);
    this.currentSpotColor.lerp(this.targetSpotColor, colorAlpha);
    this.currentLobbyKeyColor.lerp(this.targetLobbyKeyColor, colorAlpha);

    const isFirstPerson = this.mode === 'solo' || this.mode === 'multiplayer';
    const isDiorama = this.mode === 'lobbyDiorama';

    if (!this.torchEnabled && isFirstPerson) {
      this.playerTorch.visible = false;
      this.playerTorch.intensity = 0;
      this.playerSpotLight.visible = false;
      this.playerSpotLight.intensity = 0;
      this.playerBeamMesh.visible = false;
      this.sceneManager.setLanternAmbientTint(preset.ambientHex, 0, 1);
      return;
    }

    const brightness = this.torchBrightness;

    // Layered organic handheld lantern breathing + irregular draft flicker
    const breathWave =
      Math.sin(elapsed * 2.15) * 0.042 +
      Math.sin(elapsed * 5.2 + 1.1) * 0.022 +
      Math.sin(elapsed * 11.4 + 2.3) * 0.011;

    let draftDelta = 0;
    if (this.torchFlicker !== 'off') {
      if (elapsed >= this.nextTorchSampleAt) {
        const motionDraft = this.playerController.isSprinting
          ? 0.045
          : this.playerController.isMoving
            ? 0.065
            : 0.085;
        this.nextTorchSampleAt = elapsed + 0.05 + Math.random() * motionDraft;
        this.torchNoiseTarget = (Math.random() - 0.5) * 0.24;
      }

      this.torchNoiseCurrent = THREE.MathUtils.damp(
        this.torchNoiseCurrent,
        this.torchNoiseTarget,
        14,
        dt,
      );

      const motionMul = this.playerController.isSprinting
        ? 1.38
        : this.playerController.isMoving
          ? 1.16
          : 1.0;
      const scale = (this.torchFlicker === 'subtle' ? 0.45 : 1.0) * motionMul;
      draftDelta = (this.torchNoiseCurrent + breathWave * 1.15) * scale;
    } else {
      draftDelta = breathWave * 0.65;
    }

    const pulseFactor = THREE.MathUtils.clamp(1 + draftDelta, 0.82, 1.18);

    // Subtle color-temperature micro-shift when flame dips (warmer during troughs)
    const dipWarmth = THREE.MathUtils.clamp((1 - pulseFactor) * 0.35, 0, 0.08);
    this.scratchBeamTint.copy(this.currentBeamColor).lerp(this.scratchWarmShift, dipWarmth);
    this.playerTorch.color.copy(this.scratchBeamTint);
    this.playerSpotLight.color.copy(this.currentSpotColor);
    this.lobbyFrontLight.color.copy(this.currentLobbyKeyColor);
    this.playerBeamMat.uniforms.uColor.value.copy(this.currentSpotColor);

    const swayY = Math.sin(elapsed * 2.6) * 0.004;
    this.playerTorch.position.y = -0.22 + swayY;
    this.playerSpotLight.position.y = -0.18 + swayY;
    this.playerBeamMesh.position.y = -0.2 + swayY;

    if (isDiorama) {
      this.playerBeamMesh.visible = false;
      this.lobbyFrontLight.intensity = 3.2 * (0.94 + 0.06 * pulseFactor);
      this.localLobbyAvatar?.setLanternTint(preset.hex, preset.spotHex, pulseFactor);
      this.sceneManager.setLanternAmbientTint(preset.ambientHex, 0.16, pulseFactor);
      return;
    }

    const ambientMix = THREE.MathUtils.clamp(0.18 + (brightness - 1) * 0.08, 0.12, 0.28);
    this.sceneManager.setLanternAmbientTint(preset.ambientHex, ambientMix, pulseFactor);

    if (this.lanternMode === 'wide') {
      this.playerTorch.visible = true;
      this.playerTorch.intensity =
        THREE.MathUtils.clamp(3.6 * pulseFactor, 2.8, 4.5) * brightness;
      this.playerTorch.distance = (16.5 + draftDelta * 1.6) * (0.85 + 0.15 * brightness);

      this.playerSpotLight.visible = false;
      this.playerSpotLight.intensity = 0;

      this.playerBeamMesh.visible = true;
      const wideRadius = 1.24 + (pulseFactor - 1) * 0.18;
      this.playerBeamMesh.scale.set(wideRadius, wideRadius, 4.1);
      this.playerBeamMat.uniforms.uOpacity.value = 0.045 * brightness * pulseFactor;
      this.playerBeamMat.uniforms.uSoftness.value = 1.95;
    } else {
      // Focused spot beam + gentle close-range warm fill around explorer
      this.playerTorch.visible = true;
      this.playerTorch.intensity = 0.85 * brightness * (0.92 + 0.08 * pulseFactor);
      this.playerTorch.distance = 6.5;

      this.playerSpotLight.visible = true;
      this.playerSpotLight.intensity =
        THREE.MathUtils.clamp(9.6 * (0.95 + draftDelta * 0.72), 7.5, 11.6) * brightness;
      this.playerSpotLight.distance = (30 + draftDelta * 2.2) * (0.85 + 0.15 * brightness);
      this.playerSpotLight.penumbra = THREE.MathUtils.clamp(
        0.46 + (1 - pulseFactor) * 0.06,
        0.4,
        0.54,
      );

      this.playerBeamMesh.visible = true;
      const spotRadius = 0.92 + (pulseFactor - 1) * 0.12;
      this.playerBeamMesh.scale.set(spotRadius, spotRadius, 9.2);
      this.playerBeamMat.uniforms.uOpacity.value = 0.088 * brightness * pulseFactor;
      this.playerBeamMat.uniforms.uSoftness.value = 1.45;
    }
  }

  private clearRemoteAvatars(): void {
    for (const avatar of this.remoteAvatars.values()) {
      this.sceneManager.scene.remove(avatar.group);
      avatar.dispose();
    }
    this.rivals?.dispose();
    this.rivals = null;
    this.remoteAvatars.clear();
    this.remoteYPositions.clear();
    this.remoteFootprintDist.clear();
    this.audio.clearRemoteAudioState();
  }

  private clearDioramaAvatars(): void {
    for (const avatar of this.dioramaAvatars.values()) {
      this.sceneManager.scene.remove(avatar.group);
      avatar.dispose();
    }
    this.dioramaAvatars.clear();
    this.lastDioramaSquadKey = '';
  }

  private evaluateAdaptivePerformance(rawDtMs: number): void {
    if (
      !this.autoTuneEnabled ||
      this.sceneManager.isSoftwareGl ||
      this.renderPaused ||
      this.mode === 'preparing' ||
      this.mode === 'backdrop' ||
      this.paused ||
      performance.now() < this.perfWarmupUntilMs
    ) {
      return;
    }

    this.adaptiveSampleFrames += 1;
    this.adaptiveSampleMs += Math.min(rawDtMs, 100);
    if (this.adaptiveSampleMs < 1200) return;

    const sampleFps = (this.adaptiveSampleFrames * 1000) / this.adaptiveSampleMs;
    this.adaptiveSampleFrames = 0;
    this.adaptiveSampleMs = 0;

    const lowThreshold = this.targetFps === 30 ? 23 : 42;
    const highThreshold = this.targetFps === 30 ? 28 : 54;

    if (sampleFps < lowThreshold) {
      this.highFpsStreak = 0;
      this.lowFpsStreak += 1;
      if (this.lowFpsStreak >= 2) {
        this.lowFpsStreak = 0;
        if (this.dynamicPerfScale > 0.56) {
          // Step the render resolution down in small stages (down to 55%) until the frame rate recovers.
          this.dynamicPerfScale = Math.max(0.55, Number((this.dynamicPerfScale - 0.1).toFixed(2)));
          this.sceneManager.setDynamicPerformanceScale(this.dynamicPerfScale, this.dynamicPerfShadows);
        } else if (this.dynamicPerfShadows) {
          this.dynamicPerfShadows = false;
          this.sceneManager.setDynamicPerformanceScale(this.dynamicPerfScale, false);
          this.mazeRenderer?.setQuality(this.activeQuality, 'off');
        }
      }
    } else if (sampleFps >= highThreshold) {
      this.lowFpsStreak = 0;
      if (this.dynamicPerfScale < 0.99 || !this.dynamicPerfShadows) {
        this.highFpsStreak += 1;
        if (this.highFpsStreak >= 4) {
          this.highFpsStreak = 0;
          if (!this.dynamicPerfShadows) {
            this.dynamicPerfShadows = true;
            this.sceneManager.setDynamicPerformanceScale(this.dynamicPerfScale, true);
            this.mazeRenderer?.setQuality(this.activeQuality, this.shadowDistance);
          } else {
            this.dynamicPerfScale = Math.min(1.0, Number((this.dynamicPerfScale + 0.1).toFixed(2)));
            this.sceneManager.setDynamicPerformanceScale(this.dynamicPerfScale, true);
          }
        }
      }
    } else {
      this.lowFpsStreak = 0;
      this.highFpsStreak = 0;
    }
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;

      if (
        (typeof document !== 'undefined' && document.hidden) ||
        this.renderPaused ||
        this.mode === 'backdrop' ||
        this.mode === 'preparing'
      ) {
        this.timer.update();
        this.lastRenderMs = performance.now();
        this.frameTimeoutId = window.setTimeout(tick, 120);
        return;
      }

      const nowMs = performance.now();
      if (this.targetFps > 0 && !this.sceneManager.isSoftwareGl) {
        const minInterval = 1000 / this.targetFps;
        if (nowMs - this.lastRenderMs < minInterval - 1.5) {
          this.frameId = requestAnimationFrame(tick);
          return;
        }
      }
      this.lastRenderMs = nowMs;

      this.timer.update(nowMs);
      const rawDt = this.timer.getDelta();
      const dt = Math.min(rawDt, 0.05);
      const elapsed = this.timer.getElapsed();
      const rawDtMs = rawDt * 1000;
      this.pollGamepad();

      if (this.gateIntroActive && !this.paused) {
        this.gateIntroRemainingMs -= dt * 1000;
        if (this.gateIntroRemainingMs <= 0) {
          this.onStartingGateOpened();
        } else {
          this.emitGateCountdown(Math.ceil(this.gateIntroRemainingMs / 1000));
        }
      }

      this.fpsFrames += 1;
      this.fpsWindowMs += rawDtMs;
      if (this.fpsWindowMs >= 500) {
        const fps = Math.round((this.fpsFrames * 1000) / this.fpsWindowMs);
        this.callbacks.onFpsUpdate?.(fps);
        this.fpsFrames = 0;
        this.fpsWindowMs = 0;
      }
      this.evaluateAdaptivePerformance(rawDtMs);

      const thunder = this.sceneManager.updateAtmosphere(dt, 1, 1);
      if (thunder) {
        this.audio.playThunderCrack();
      }

      if (this.mode === 'lobbyDiorama' && this.activeMaze) {
        const { moveForward, moveRight, isSprinting } = this.playerController.getMovementInput();
        const isMoving = Math.abs(moveForward) > 0.05 || Math.abs(moveRight) > 0.05;
        // Local-only hop in the lobby; physics also advances while standing still.
        this.playerController.updateLobbyJump(dt);
        const lobbyAirOffset = this.playerController.getJumpOffset();

        if (isMoving) {
          const speed = isSprinting ? 6.4 : 4.2;
          const angle = this.dioramaOrbitYaw;
          const fX = -Math.sin(angle);
          const fZ = -Math.cos(angle);
          const rX = Math.cos(angle);
          const rZ = -Math.sin(angle);

          const len = Math.hypot(moveForward, moveRight) || 1;
          const normF = moveForward / len;
          const normR = moveRight / len;

          const dx = (fX * normF + rX * normR) * speed * dt;
          const dz = (fZ * normF + rZ * normR) * speed * dt;

          // Free roam across the large lobby plaza; only the maze gate stays locked.
          const resolved = resolveLobbyCollision(
            this.activeMaze,
            this.lobbyPlayerX + dx,
            this.lobbyPlayerZ + dz,
            0.5,
          );
          this.lobbyPlayerX = resolved.x;
          this.lobbyPlayerZ = resolved.z;

          const targetYaw = Math.atan2(dx, dz) + Math.PI;
          let yawDiff = targetYaw - this.lobbyPlayerYaw;
          while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
          while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
          this.lobbyPlayerYaw += yawDiff * (1 - Math.exp(-14 * dt));

          this.audio.reportPlayerMovement({
            isPlaying: true,
            isMoving: true,
            isSprinting,
            speed: isSprinting ? 6.4 : 4.2,
            maxSpeed: 7.1,
            distanceMoved: lobbyAirOffset > 0.03 ? 0 : (isSprinting ? 6.4 : 4.2) * dt,
            surface: 'courtyard_cobble',
          });
        } else {
          this.audio.resetFootstepCadence();
        }

        if (this.localLobbyAvatar) {
          this.localLobbyAvatar.pushRemoteState(
            this.lobbyPlayerX,
            this.lobbyPlayerZ,
            this.lobbyPlayerYaw,
            isMoving,
            isSprinting,
            0,
            lobbyAirOffset,
          );
        }

        const { turnX, lookY } = this.playerController.getLookKeyInput();
        if (turnX !== 0 || lookY !== 0) {
          this.rotateLobbyDiorama(turnX * 260 * dt, -lookY * 220 * dt);
        }

        this.dioramaOrbitYaw = THREE.MathUtils.damp(
          this.dioramaOrbitYaw,
          this.dioramaTargetYaw,
          8,
          dt,
        );
        this.dioramaOrbitPitch = THREE.MathUtils.damp(
          this.dioramaOrbitPitch,
          this.dioramaTargetPitch,
          8,
          dt,
        );
        const aspect = this.sceneManager.camera.aspect || 1;
        const dist = aspect < 0.9 ? Math.min(4.4, 3.35 / Math.max(0.76, aspect)) : 3.35;
        const camPos = this.computeLobbyCameraPosition(dist, elapsed);
        const camX = camPos.x;
        const camZ = camPos.z;
        const skyLookBoost = Math.max(0, -this.dioramaOrbitPitch - 0.22) * 4.4;
        this.sceneManager.camera.position.set(camPos.x, camPos.y, camPos.z);
        this.sceneManager.camera.lookAt(
          this.lobbyPlayerX,
          1.25 + skyLookBoost,
          this.lobbyPlayerZ,
        );

        this.lobbyFrontLight.visible = true;
        this.lobbyFrontLight.position.set(
          this.lobbyPlayerX + Math.sin(this.dioramaOrbitYaw + 0.25) * 2.2,
          2.5,
          this.lobbyPlayerZ + Math.cos(this.dioramaOrbitYaw + 0.25) * 2.2,
        );

        this.updatePlayerTorchFlicker(dt, elapsed);
        this.mazeRenderer?.update(elapsed, camX, camZ, dt);
        this.weatherSystem?.update(dt, elapsed, this.lobbyPlayerX, this.lobbyPlayerZ);
        for (const avatar of this.dioramaAvatars.values()) {
          avatar.update(dt, this.lobbyPlayerX, this.lobbyPlayerZ);
        }
      } else if ((this.mode === 'solo' || this.mode === 'multiplayer') && this.activeMaze) {
        if (!this.paused && !this.spectating) {
          // Recharge deployable marker charges
          if (this.markerCharges < MAX_MARKER_CHARGES) {
            this.markerRechargeProgressMs += dt * 1000;
            if (this.markerRechargeProgressMs >= MARKER_RECHARGE_MS) {
              this.markerRechargeProgressMs -= MARKER_RECHARGE_MS;
              this.markerCharges = Math.min(MAX_MARKER_CHARGES, this.markerCharges + 1);
              this.callbacks.onMarkerChargesChange?.(this.markerCharges, MAX_MARKER_CHARGES);
            }
          }

          const closedGates = buildClosedGateCoordSet(
            this.activeMaze,
            this.localWorldState,
            this.activeRules.relicHunt,
            this.closedGatesScratch,
          );
          // Once everyone is inside, the starting gate is sealed shut.
          if (this.startGateSealed && this.activeMaze.entranceGate) {
            closedGates.add(
              `${this.activeMaze.entranceGate.x},${this.activeMaze.entranceGate.z}`,
            );
          }
          const move = this.playerController.update(dt, this.activeMaze, closedGates, {
            open: !this.gateIntroActive,
            sealed: this.startGateSealed,
          });

          if (this.mode === 'solo' && !this.startGateSealed && !this.gateIntroActive) {
            const cell = worldToGrid(
              this.activeMaze,
              this.playerController.position.x,
              this.playerController.position.z,
            );
            if (cell.z >= 1) {
              // The solo clock starts the moment the explorer actually enters the maze.
              if (!this.soloTimerStarted) {
                this.soloTimerStarted = true;
                this.matchStartTime = performance.now();
                this.soloPausedAccumulatedMs = 0;
                this.soloPauseStartedAt = null;
              }
              this.sealStartingGate();
            }
          }

          // Spawn local explorer footprints (not while hopping through the air)
          if (!move.isAirborne) {
            this.localFootprintAccum += move.movedDistance;
          }
          this.trackExploredCell(
            this.playerController.position.x,
            this.playerController.position.z,
          );
          if (!move.isAirborne && this.localFootprintAccum >= 0.72) {
            this.localFootprintAccum = 0;
            this.spawnFootprint(
              this.playerController.position.x,
              this.playerController.position.z,
              this.playerController.yaw,
            );
          }

          const surface = this.resolveFloorSurface(
            this.activeMaze,
            this.playerController.position.x,
            this.playerController.position.z,
          );
          this.audio.reportPlayerMovement({
            isPlaying: true,
            isMoving: move.isMoving && !move.isAirborne,
            isSprinting: move.isSprinting,
            speed: move.speed,
            maxSpeed: SPRINT_SPEED,
            distanceMoved: move.isAirborne ? 0 : move.movedDistance,
            surface,
          });

          const targetFov = this.playerController.isSprinting ? this.baseFov + 4 : this.baseFov;
          if (Math.abs(this.smoothedBaseFov - targetFov) > 0.02) {
            this.smoothedBaseFov = THREE.MathUtils.lerp(
              this.smoothedBaseFov,
              targetFov,
              1 - Math.exp(-10 * dt),
            );
            this.sceneManager.setBaseFov(this.smoothedBaseFov);
          }

          if (this.mode === 'solo') {
            this.updateSoloWorldTick(
              this.activeMaze,
              this.playerController.position.x,
              this.playerController.position.z,
            );
          }
          this.updateSharedProximityAndPrompts(
            this.activeMaze,
            this.playerController.position.x,
            this.playerController.position.z,
          );

          // Record PB Ghost sample (~10 Hz) & animate PB Ghost runner
          if (this.mode === 'solo' && !this.soloCompleted) {
            const soloElapsed = this.getActiveSoloElapsedMs();
            this.rivals?.update(
              dt,
              soloElapsed,
              this.playerController.position.x,
              this.playerController.position.z,
              (name, timeMs) => this.callbacks.onRivalFinished?.(name, timeMs),
            );
            if (this.activeRules.ghostEnabled && soloElapsed >= this.nextGhostSampleAtMs) {
              // Keep the ghost going on very long runs by halving the stored
              // resolution instead of silently stopping the recording at 12 min.
              if (this.ghostSamples.length >= 7200) {
                this.ghostSamples = this.ghostSamples.filter((_, index) => index % 2 === 0);
                this.ghostSampleIntervalMs = Math.min(2000, this.ghostSampleIntervalMs * 2);
              }
              this.nextGhostSampleAtMs = soloElapsed + this.ghostSampleIntervalMs;
              this.ghostSamples.push({
                t: Math.round(soloElapsed),
                x: Number(this.playerController.position.x.toFixed(2)),
                z: Number(this.playerController.position.z.toFixed(2)),
                yaw: Number(this.playerController.yaw.toFixed(3)),
                moving: this.playerController.isMoving,
                sprinting: this.playerController.isSprinting,
              });
            }
            if (this.ghostAvatar && this.pbGhostTrace) {
              const sample = sampleGhostAtTime(this.pbGhostTrace, soloElapsed);
              if (sample) {
                this.ghostAvatar.pushRemoteState(
                  sample.x,
                  sample.z,
                  sample.yaw,
                  sample.moving && !sample.finished,
                  sample.sprinting && !sample.finished,
                  0,
                );
                this.ghostAvatar.update(
                  dt,
                  this.playerController.position.x,
                  this.playerController.position.z,
                );
              }
            }
          }

          // Solo Exit Completion (Stepped outside through exit door)
          if (
            this.mode === 'solo' &&
            !this.soloCompleted &&
            (!this.activeRules.relicHunt || this.localWorldState.exitUnlocked) &&
            isAtExit(
              this.activeMaze,
              this.playerController.position.x,
              this.playerController.position.z,
            )
          ) {
            this.recordSplit('exit', 'Exit Door', 'exit');
            const finalMs = this.getActiveSoloElapsedMs();
            this.soloCompleted = true;
            this.soloFinishedElapsedMs = finalMs;
            const medal = evaluateMedal(finalMs, this.activeMaze.parTimesMs);
            const saveRes = this.activeRules.ghostEnabled
              ? (() => {
                  this.ghostSamples.push({
                    t: Math.round(finalMs),
                    x: Number(this.playerController.position.x.toFixed(2)),
                    z: Number(this.playerController.position.z.toFixed(2)),
                    yaw: Number(this.playerController.yaw.toFixed(3)),
                    moving: false,
                    sprinting: false,
                  });
                  return saveGhostTraceIfPersonalBest(
                    this.activeMaze.id,
                    this.activeRules.relicHunt,
                    finalMs,
                    medal,
                    this.ghostSamples,
                    { ...this.splitTimesMap },
                  );
                })()
              : { saved: false };
            this.syncExitLeaderboard([
              {
                displayName: this.localDisplayName,
                colorIndex: this.localColorIndex,
                finished: true,
                timeMs: finalMs,
              },
            ]);
            this.callbacks.onSoloVictory(finalMs, {
              elapsedMs: finalMs,
              medal,
              parTimesMs: this.activeMaze.parTimesMs,
              splits: [...this.recordedSplits],
              isNewGhostPb: saveRes.saved,
              rivalStandings: this.rivals?.standings(finalMs, this.localDisplayName || 'You'),
            });
          }

          if (this.mode === 'multiplayer') {
            const now = performance.now();
            if (now - this.lastNetworkEmitAt >= NETWORK_SYNC_INTERVAL_MS) {
              this.lastNetworkEmitAt = now;
              this.moveSeq += 1;
              this.network.sendMove({
                x: this.playerController.position.x,
                y: this.playerController.position.y,
                z: this.playerController.position.z,
                yaw: this.playerController.yaw,
                pitch: this.playerController.pitch,
                moving: this.playerController.isMoving,
                sprinting: this.playerController.isSprinting,
                seq: this.moveSeq,
              });
            }
          }
        }

        const listenerX = this.playerController.position.x;
        const listenerZ = this.playerController.position.z;
        const listenerYaw = this.playerController.yaw;

        this.remoteStepStates.clear();
        for (const [peerId, avatar] of this.remoteAvatars.entries()) {
          const rState = avatar.update(dt, listenerX, listenerZ);
          this.remoteStepStates.set(peerId, rState);
          if (!this.paused) {
            const accum = (this.remoteFootprintDist.get(peerId) ?? 0) + rState.movedDistance;
            if (accum >= 0.75) {
              this.remoteFootprintDist.set(peerId, 0);
              this.spawnFootprint(rState.x, rState.z, avatar.group.rotation.y);
            } else {
              this.remoteFootprintDist.set(peerId, accum);
            }
          }
        }

        this.updateFootprints(dt);
        this.updatePlayerTorchFlicker(dt, elapsed);
        this.mazeRenderer?.update(elapsed, listenerX, listenerZ, dt);
        if (!(this.mode === 'solo' && this.paused)) {
          this.weatherSystem?.update(dt, elapsed, listenerX, listenerZ);
        }

        this.listenerPosScratch.x = listenerX;
        this.listenerPosScratch.y = this.playerController.position.y;
        this.listenerPosScratch.z = listenerZ;

        const syncVoiceSpatial = nowMs - this.lastProximitySyncMs >= 85;
        if (syncVoiceSpatial && this.remoteStepStates.size > 0) {
          this.lastProximitySyncMs = nowMs;
        }

        for (const [peerId, remoteState] of this.remoteStepStates.entries()) {
          if (this.mode === 'multiplayer' && this.activeMaze) {
            const spatial = this.buildSpatialOptions(
              { x: remoteState.x, z: remoteState.z },
              24,
              this.listenerPosScratch,
              listenerYaw,
            );
            if (!this.paused && spatial) {
              this.audio.reportRemotePlayerMovement(peerId, {
                isPlaying: true,
                isMoving: remoteState.isMoving,
                isSprinting: remoteState.isSprinting,
                speed: remoteState.speed,
                maxSpeed: SPRINT_SPEED,
                distanceMoved: remoteState.movedDistance,
                surface: this.resolveFloorSurface(
                  this.activeMaze,
                  remoteState.x,
                  remoteState.z,
                ),
                spatial,
              });
            }
            if (syncVoiceSpatial) {
              if (this.webrtc) {
                this.webrtc.updatePeerProximity(peerId, {
                  sourcePos: {
                    x: remoteState.x,
                    y: this.remoteYPositions.get(peerId) ?? PLAYER_EYE_HEIGHT,
                    z: remoteState.z,
                  },
                  listenerPos: this.listenerPosScratch,
                  listenerYaw,
                  wallCount: spatial?.wallCount ?? 0,
                });
              } else if (spatial) {
                this.audio.updatePeerSpatialAudio(peerId, { ...spatial, maxDistance: 36 });
              }
            }
          }
        }
      }

      if (this.spectating) this.updateSpectatorCamera(dt);

      this.sceneManager.render();

      if (this.sceneManager.isSoftwareGl) {
        this.scheduleAfterSoftwareDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.sceneManager.isSoftwareGl) {
      this.frameTimeoutId = window.setTimeout(tick, 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private scheduleAfterSoftwareDraw(cb: () => void): void {
    const gl = this.sceneManager.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (!sync) {
      this.frameTimeoutId = window.setTimeout(cb, 80);
      return;
    }
    const poll = () => {
      if (this.disposed) return;
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameTimeoutId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.frameTimeoutId = window.setTimeout(cb, 80);
      }
    };
    this.frameTimeoutId = window.setTimeout(poll, 5);
  }

  private buildSpatialOptions(
    sourcePos: { x: number; z: number },
    maxDistance = 24,
    listenerPosOverride?: { x: number; z: number },
    listenerYawOverride?: number,
  ): SpatialSoundOptions | undefined {
    if (!this.activeMaze) return undefined;
    const listenerPos = listenerPosOverride ?? this.playerController.position;
    const listenerYaw = listenerYawOverride ?? this.playerController.yaw;
    const ray = countWallObstructions(
      this.activeMaze,
      listenerPos.x,
      listenerPos.z,
      sourcePos.x,
      sourcePos.z,
    );
    return {
      sourcePos,
      listenerPos: { x: listenerPos.x, z: listenerPos.z },
      listenerYaw,
      wallCount: ray.wallCount,
      maxDistance,
    };
  }

  setActionKeysSuppressed(suppressed: boolean): void {
    this.actionKeysSuppressed = suppressed;
  }

  playQuickCalloutCue(
    tone: QuickCalloutTone,
    isOwn: boolean,
    sourcePos?: Pick<Vec3, 'x' | 'z'>,
    senderId?: string,
  ): void {
    if (isOwn || !sourcePos) {
      this.audio.playQuickCallout(tone, isOwn, undefined, senderId);
      return;
    }
    const baseSpatial = this.buildSpatialOptions(sourcePos, 48);
    if (!baseSpatial) {
      this.audio.playQuickCallout(tone, false, undefined, senderId);
      return;
    }
    this.audio.playQuickCallout(
      tone,
      false,
      {
        ...baseSpatial,
        minOcclusionGain: 0.24,
      },
      senderId,
    );
  }

  getRelativeBearingInfo(sourcePos: Pick<Vec3, 'x' | 'z'>): {
    distanceMeters: number;
    directionLabel: string;
  } {
    const listener = this.playerController.position;
    const dx = sourcePos.x - listener.x;
    const dz = sourcePos.z - listener.z;
    const distanceMeters = Math.hypot(dx, dz);
    if (distanceMeters < 0.75) {
      return { distanceMeters, directionLabel: 'Right next to you' };
    }
    const yaw = this.playerController.yaw;
    const fwdX = -Math.sin(yaw);
    const fwdZ = -Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    const forwardDot = (dx * fwdX + dz * fwdZ) / distanceMeters;
    const rightDot = (dx * rightX + dz * rightZ) / distanceMeters;
    const angleDeg = (Math.atan2(rightDot, forwardDot) * 180) / Math.PI;

    const labels = [
      'Ahead',
      'Ahead Right',
      'Right',
      'Behind Right',
      'Behind',
      'Behind Left',
      'Left',
      'Ahead Left',
    ] as const;
    const idx = Math.round(((angleDeg + 360) % 360) / 45) % 8;
    return { distanceMeters, directionLabel: labels[idx] };
  }

  private resolveFloorSurface(maze: MazeDefinition, x: number, z: number): SurfaceType {
    const tile = worldToGrid(maze, x, z);
    if (isInsideExitPlaza(maze, x, z)) {
      return 'sanctuary_marble';
    }
    if (isInStartingCourtyard(maze, tile.x, tile.z)) {
      return 'courtyard_cobble';
    }
    if (
      (maze.entranceGate && tile.x === maze.entranceGate.x && tile.z === maze.entranceGate.z) ||
      (maze.exitGate && tile.x === maze.exitGate.x && tile.z === maze.exitGate.z)
    ) {
      return 'brass_threshold';
    }
    if (isInExitAlcove(maze, tile.x, tile.z)) {
      return 'sanctuary_marble';
    }
    const row = maze.layout[tile.z];
    const cell = row ? row[tile.x] : 0;
    if (cell === 3) return 'sanctuary_marble';
    if (cell === 2) return 'sandstone_tile';

    const interiorSurfaces: readonly SurfaceType[] = [
      'flagstone',
      'dusty_mortar',
      'cobble_grit',
      'sandstone_tile',
    ];
    const hash = Math.abs(tile.x * 7 + tile.z * 13);
    return interiorSurfaces[hash % interiorSurfaces.length];
  }

  private trackExploredCell(x: number, z: number): void {
    const maze = this.activeMaze;
    if (!maze) return;
    const cell = worldToGrid(maze, x, z);
    if (cell.x < 0 || cell.z < 0 || cell.x >= maze.width || cell.z >= maze.height) return;
    this.exploredCells.add(cell.x * 1000 + cell.z);
  }

  private trackExploredCellFor(playerId: string, x: number, z: number): void {
    if (!playerId || playerId === this.localPlayerId) return;
    const maze = this.activeMaze;
    if (!maze) return;
    const cell = worldToGrid(maze, x, z);
    if (cell.x < 0 || cell.z < 0 || cell.x >= maze.width || cell.z >= maze.height) return;
    let cells = this.remoteExploredCells.get(playerId);
    if (!cells) {
      cells = new Set<number>();
      this.remoteExploredCells.set(playerId, cells);
    }
    cells.add(cell.x * 1000 + cell.z);
  }

  /** Explored route for the post-finish recap (never includes unseen cells). */
  getRecapData(): RunRecap | null {
    if (!this.activeMaze) return null;
    return {
      width: this.activeMaze.width,
      height: this.activeMaze.height,
      explored: Array.from(this.exploredCells),
    };
  }

  /** Every squad member's own explored route, keyed by player id. */
  getSquadRecapData(): Record<string, RunRecap> {
    if (!this.activeMaze) return {};
    const { width, height } = this.activeMaze;
    const result: Record<string, RunRecap> = {};
    if (this.localPlayerId) {
      result[this.localPlayerId] = {
        width,
        height,
        explored: Array.from(this.exploredCells),
      };
    }
    for (const [playerId, cells] of this.remoteExploredCells) {
      result[playerId] = { width, height, explored: Array.from(cells) };
    }
    return result;
  }

  dispose(): void {
    this.disposed = true;    cancelAnimationFrame(this.frameId);
    cancelAnimationFrame(this.pendingResizeRaf);
    window.clearTimeout(this.frameTimeoutId);
    const canvas = this.sceneManager.renderer.domElement;
    canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    canvas.removeEventListener('auxclick', this.handleAuxClick);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleOrientationResize);
    document.removeEventListener('fullscreenchange', this.handleOrientationResize);
    window.removeEventListener('keydown', this.handleActionKeyDown);
    this.resizeObserver?.disconnect();
    this.timer.disconnect();

    this.playerController.dispose();
    this.clearRemoteAvatars();
    this.clearDioramaAvatars();
    this.clearGhostAvatar();
    this.disposeMazeVisuals();

    this.sceneManager.scene.remove(this.footprintMesh);
    this.footprintGeo.dispose();
    this.footprintMat.dispose();
    this.footprintTex.dispose();

    this.sceneManager.camera.remove(this.playerBeamMesh);
    this.playerBeamGeo.dispose();
    this.playerBeamMat.dispose();

    this.sceneManager.dispose();
  }
}
