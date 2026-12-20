import { App as CapacitorApp } from '@capacitor/app';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type PointerEvent as ReactPointerEvent,
  type TouchEvent as ReactTouchEvent,
} from 'react';
import { QUICK_CALLOUT_MAP } from '../shared/callouts.ts';
import { CATALOG_MAZES, HERITAGE_MAZES, MAZES, getMazeById, getNextCampaignMaze } from '../shared/mazeData/index.ts';
import { DEFAULT_MAZE_RULES, evaluateMedal, formatStopwatch } from '../shared/mazeMechanics.ts';
import { validateMazeCatalog } from '../shared/mazeValidator.ts';
import { generateProceduralMaze, getDailyMazeParams, getWeeklyMazeParams } from '../shared/proceduralMaze.ts';
import type {
  ChatMessage,
  LanternMode,
  MatchRoomSnapshot,
  MatchWorldState,
  MazeDefinition,
  MazeRuleConfig,
  MazeSummary,
  MedalTier,
  ProceduralMazeParams,
  QuickCalloutId,
  RunRecap,
  SplitTelemetryItem,
} from '../shared/types.ts';
import type { AudioManager } from './audio/AudioManager.ts';
import type { WebRTCManager, VoiceStatusSnapshot } from './communication/WebRTCManager.ts';
import type {
  GameEngine,
  SoloVictorySummary,
  SwitchPromptInfo,
} from './game/GameEngine.ts';
import type { NetworkClient, NetworkCallbacks } from './multiplayer/NetworkClient.ts';
import {
  getCampaignStats,
  loadCampaignProgress,
  recordCampaignCompletion,
  resetCampaignProgress,
  saveCampaignProgress,
  type CampaignProgress,
} from './storage/CampaignStorage.ts';
import {
  loadProfile,
  recordProfileMatchCompletion,
  resetProfileStats,
  saveProfile,
  updateProfileIdentity,
  type LocalProfile,
} from './storage/ProfileStorage.ts';
import {
  addBlockedPlayer,
  getBlockedPlayerIds,
  isBlockedPlayer,
  loadBlockedPlayers,
  removeBlockedPlayer,
  removeBlockedPlayerForTarget,
  saveBlockedPlayers,
  type BlockedPlayerEntry,
} from './storage/BlockStorage.ts';
import {
  computeUnlocks,
  isLanternColorUnlocked,
  sanitizeEquippedLanternColor,
} from './storage/UnlockStorage.ts';
import {
  loadStars,
  recordStars,
  resetStars,
  saveStars,
  type StarMap,
} from './storage/StarStorage.ts';
import { HapticsController, type HapticKind } from './utils/haptics.ts';
import { ScreenWakeLockController } from './utils/wakeLock.ts';
import { filterWorldStateForBlockedPlayers, isBlockedAuthor } from './utils/blockedContent.ts';
import { setLanguage } from './i18n/index.ts';
import {
  AUDIO_DEFAULT_VALUES,
  LANTERN_DEFAULT_VALUES,
  formatMacroKeyLabel,
  loadSettings,
  saveSettings,
  type FootstepSoundStyle,
  type LanternColorId,
  type PlayerSettings,
} from './storage/SettingsStorage.ts';
import { ConnectionErrorScreen } from './ui/ConnectionErrorScreen.tsx';
import { IntroScreen } from './ui/IntroScreen.tsx';
import { GameHUD } from './ui/GameHUD.tsx';
import { LobbyHub, type LobbyQueueMode } from './ui/LobbyHub.tsx';
import { MatchLoadingScreen } from './ui/MatchLoadingScreen.tsx';
import { PauseMenu } from './ui/PauseMenu.tsx';
import { PlayerIdentityModal } from './ui/PlayerIdentityModal.tsx';
import { PlayerReportModal } from './ui/PlayerReportModal.tsx';
import { LegalPageRoute, legalRouteFromPath } from './ui/LegalPageRoute.tsx';
import { RotateLandscapeOverlay } from './ui/RotateLandscapeOverlay.tsx';
import { TutorialOverlay, type TutorialContext } from './ui/TutorialOverlay.tsx';
import { useFullscreenBackGuard } from './utils/useFullscreenBackGuard.ts';
import { isNativeApp } from './utils/platform.ts';
import { MazeBriefingModal } from './ui/MazeBriefingModal.tsx';
import { clearInviteCodeFromUrl, readInviteCodeFromUrl } from './utils/invite.ts';
import { isEmoteKind, type EmoteKind } from '../shared/characters.ts';
import { buildMazeBriefing } from '../shared/storyLevels.ts';
import { CELEBRATION_DURATION_SECONDS } from '../shared/celebration.ts';
import { loadGhostTrace, resetGhostTraces } from './storage/GhostStorage.ts';
import {
  loadProceduralCompletions,
  loadWeeklyChallenge,
  recordProceduralCompletion,
  recordWeeklyCompletion,
  saveWeeklyChallenge,
  weeklyWeekKeyFromMazeId,
} from './storage/ChallengeStorage.ts';
import { hasAcceptedCurrentTerms, recordTermsAcceptance } from './storage/TermsStorage.ts';
import {
  consumeReturningPlayerHintState,
  markTutorialSeen,
} from './storage/HintStorage.ts';
import {
  APP_VERSION,
  applyAppUpdate,
  consumeJustUpdatedBuild,
  startAppUpdateWatcher,
  subscribeToAppUpdate,
} from './utils/appUpdate.ts';
import { SplashLoadingScreen } from './ui/SplashLoadingScreen.tsx';
import { VictoryCelebrationBanner } from './ui/VictoryCelebrationBanner.tsx';
import {
  enterLandscapeFullscreen,
  exitLandscapeFullscreen,
  isFullscreenActive,
  useLandscapeState,
} from './utils/orientationLock.ts';

// Heavy, rarely-opened screens load on demand to keep the first download small.
const SurvivalHandbookModal = lazy(() => import('./ui/SurvivalHandbookModal.tsx').then((m) => ({ default: m.SurvivalHandbookModal })));
const SettingsScreen = lazy(() => import('./ui/SettingsScreen.tsx').then((m) => ({ default: m.SettingsScreen })));
const HudLayoutEditor = lazy(() => import('./ui/HudLayoutEditor.tsx').then((m) => ({ default: m.HudLayoutEditor })));
const EndlessGeneratorModal = lazy(() => import('./ui/EndlessGeneratorModal.tsx').then((m) => ({ default: m.EndlessGeneratorModal })));
const MapSelectorDrawer = lazy(() => import('./ui/MapSelectorDrawer.tsx').then((m) => ({ default: m.MapSelectorDrawer })));
const OnboardingModal = lazy(() => import('./ui/OnboardingModal.tsx').then((m) => ({ default: m.OnboardingModal })));
const VictoryScreen = lazy(() => import('./ui/VictoryScreen.tsx').then((m) => ({ default: m.VictoryScreen })));

type AppScreen = 'splash' | 'lobby' | 'loadingMatch' | 'playing' | 'victory';

interface PendingMatchLaunch {
  isSolo: boolean;
  maze: MazeDefinition;
  snapshot?: MatchRoomSnapshot;
  selfId?: string;
}

interface VictoryState {
  maze: MazeDefinition;
  isSolo: boolean;
  elapsedMs: number;
  winnerName: string;
  isNewBest: boolean;
  previousBestMs?: number;
  unlockedNextMazeName?: string;
  medal?: MedalTier;
  splits?: SplitTelemetryItem[];
  isNewGhostPb?: boolean;
  rivalStandings?: { name: string; timeMs: number; isPlayer?: boolean }[];
  recap?: RunRecap;
  /** Each squad member's own explored route, keyed by player id. */
  playerRecaps?: Record<string, RunRecap>;
  firstWin?: boolean;
  /** Relics active in this run and how many were collected, for star display. */
  relicTotal?: number;
  relicCollected?: number;
}

const DEFAULT_MAZE = MAZES[0];
const FEATURE_TIP_KEY = 'labyrinth_feature_tip_v1';

/** localStorage can throw in private mode; these fall back to a safe default. */
function readStoredFlag(key: string, expected = 'true'): boolean {
  try {
    return window.localStorage.getItem(key) === expected;
  } catch {
    return false;
  }
}

function writeStoredFlag(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage unavailable: the choice still applies for this session.
  }
}

type FeatureTipKey = 'ghost' | 'relic' | 'royale' | 'daily' | 'weekly' | 'endless' | 'mic' | 'speaker';

/** First-time explanations, shown in the lobby when a feature is selected. */
const FEATURE_TIPS: Record<FeatureTipKey, { title: string; text: string }> = {
  ghost: {
    title: 'Ghost Race',
    text: 'Your fastest run is replayed beside you as a translucent ghost. It is a pace guide only — it cannot block you.',
  },
  relic: {
    title: 'Relic Hunt',
    text: 'Glowing marbles are hidden in the maze. The exit seal opens only after you collect them all.',
  },
  royale: {
    title: 'Maze Royale',
    text: 'Up to 4 players race the same maze. The first escape starts a 60-second window for everyone else.',
  },
  daily: {
    title: 'Daily Challenge',
    text: 'One seeded maze per day, the same for everyone. The seed comes from the UTC date, it resets at 00:00 UTC, and it does not change campaign progress.',
  },
  weekly: {
    title: 'Weekly Challenge',
    text: 'The same seeded maze for everyone this ISO week (resets Monday 00:00 UTC). Finish it to grow your streak, then share your time with friends.',
  },
  endless: {
    title: 'Endless Mode',
    text: 'A seeded procedural maze you can replay. The same seed always builds the same maze, so you can share it. Pick a size, difficulty and theme.',
  },
  mic: {
    title: 'Voice Chat — Microphone',
    text: 'Voice chat is how you talk to your teammates. Your browser will ask to use the microphone — press Allow. You can mute yourself, mute a teammate, or turn voice off at any time.',
  },
  speaker: {
    title: 'Voice Chat — Speaker',
    text: 'Squad voice plays through your speaker. Turn it on to hear your teammates; you can mute individual players or all audio at any time.',
  },
};

const INITIAL_VOICE_STATUS: VoiceStatusSnapshot = {
  micStatus: 'off',
  muted: false,
  speakerEnabled: true,
  peerCount: 0,
  connectedPeerCount: 0,
  failedPeerCount: 0,
  stunOnly: true,
  errorNotice: null,
  peers: {},
};

function toMazeSummary(maze: MazeDefinition): MazeSummary {
  return {
    id: maze.id,
    order: maze.order,
    name: maze.name,
    description: maze.description,
    region: maze.region,
    difficulty: maze.difficulty,
    width: maze.width,
    height: maze.height,
    maxPlayers: 4,
    entranceGate: maze.entranceGate,
    exitGate: maze.exitGate,
    materialTheme: maze.materialTheme,
    weather: maze.weather,
    metrics: maze.metrics,
    parTimesMs: maze.parTimesMs,
    relicCount: maze.relics?.length ?? 0,
    isProcedural: maze.isProcedural,
  };
}

export default function App() {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<AudioManager | null>(null);
  const networkRef = useRef<NetworkClient | null>(null);
  const webrtcRef = useRef<WebRTCManager | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [settings, setSettings] = useState<PlayerSettings>(() => {
    const loaded = loadSettings();
    setLanguage(loaded.language);
    return loaded;
  });
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const [profile, setProfile] = useState<LocalProfile>(() =>
    loadProfile(undefined, settingsRef.current.displayName),
  );
  const profileRef = useRef(profile);
  profileRef.current = profile;

  const [campaign, setCampaign] = useState<CampaignProgress>(() => loadCampaignProgress());
  const campaignRef = useRef(campaign);
  campaignRef.current = campaign;

  const [stars, setStars] = useState<StarMap>(() => loadStars());
  const starsRef = useRef(stars);
  starsRef.current = stars;

  const hapticsRef = useRef<HapticsController | null>(null);
  const triggerHaptic = useCallback((kind: HapticKind) => {
    if (!hapticsRef.current) hapticsRef.current = new HapticsController();
    hapticsRef.current.trigger(kind, settingsRef.current.vibration);
  }, []);

  const [screen, setScreen] = useState<AppScreen>('splash');
  const screenRef = useRef<AppScreen>(screen);
  screenRef.current = screen;

  // Direct legal links (/privacy, /terms) render a standalone page for the Play Store.
  const [legalRoute, setLegalRoute] = useState(() =>
    typeof window !== 'undefined' ? legalRouteFromPath(window.location.pathname) : null,
  );
  useEffect(() => {
    const onPopState = () => setLegalRoute(legalRouteFromPath(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const [queueMode, setQueueMode] = useState<LobbyQueueMode>('campaign');
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [weeklyStreak, setWeeklyStreak] = useState(() => loadWeeklyChallenge().streak);
  const weeklyRunWeekRef = useRef<string | null>(null);

  // ?room=CODE from an invite link: switch to the squad room and prefill the code.
  useEffect(() => {
    const code = readInviteCodeFromUrl();
    if (!code) return;
    setInviteCode(code);
    setQueueMode('private');
    clearInviteCodeFromUrl();
  }, []);

  const [collectionRefreshTick, setCollectionRefreshTick] = useState(() => Date.now());
  const [proceduralCompletions, setProceduralCompletions] = useState<string[]>(() =>
    loadProceduralCompletions(),
  );
  const [selectedMazeId, setSelectedMazeId] = useState<string>(() => {
    const active = MAZES.find((m) => m.order === campaignRef.current.currentLevelOrder);
    return active?.id ?? DEFAULT_MAZE.id;
  });
  const initialMazeRef = useRef<MazeDefinition>(
    MAZES.find((m) => m.order === campaignRef.current.currentLevelOrder) ?? DEFAULT_MAZE,
  );
  const [proceduralParams, setProceduralParams] = useState<ProceduralMazeParams | null>(null);
  const [proceduralMazeDef, setProceduralMazeDef] = useState<MazeDefinition | null>(null);
  const [rules, setRules] = useState<MazeRuleConfig>(() => ({
    relicHunt: settingsRef.current.preferredRelicHunt ?? DEFAULT_MAZE_RULES.relicHunt,
    timeOfDay: settingsRef.current.preferredTimeOfDay ?? DEFAULT_MAZE_RULES.timeOfDay,
    weatherOverride:
      settingsRef.current.preferredWeatherOverride ?? DEFAULT_MAZE_RULES.weatherOverride,
    ghostEnabled: settingsRef.current.preferredGhostEnabled ?? DEFAULT_MAZE_RULES.ghostEnabled,
    royale: DEFAULT_MAZE_RULES.royale,
  }));
  const rulesRef = useRef(rules);
  rulesRef.current = rules;

  const [showMapDrawer, setShowMapDrawer] = useState(false);
  const [showEndlessModal, setShowEndlessModal] = useState(false);
  const [showIdentityModal, setShowIdentityModal] = useState(false);
  const [showHandbook, setShowHandbook] = useState(false);
  const [showIntro, setShowIntro] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return !readStoredFlag('labyrinth_intro_seen_v1');
  });
  const [showOnboarding, setShowOnboarding] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return !readStoredFlag('labyrinth_onboarding_done_v1') || !hasAcceptedCurrentTerms();
  });
  const pendingActionRef = useRef<(() => void) | null>(null);
  const pendingMatchRef = useRef<PendingMatchLaunch | null>(null);
  const [loadingMaze, setLoadingMaze] = useState<MazeDefinition>(DEFAULT_MAZE);

  const [showSettings, setShowSettings] = useState(false);
  const [showHudEditor, setShowHudEditor] = useState(false);
  // New-player guided tour: shown once automatically to brand-new explorers,
  // dismissed with Skip/Finish (persisted), or re-opened from Settings >
  // Replay tutorial while Tutorial & Coach Hints is ON.
  const [tutorialDismissedLobby, setTutorialDismissedLobby] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return consumeReturningPlayerHintState();
  });
  const [tutorialDismissedGame, setTutorialDismissedGame] = useState(false);
  const [tutorialManualContext, setTutorialManualContext] = useState<TutorialContext | null>(null);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const unlockBadges = useMemo(
    () => computeUnlocks({ profile, campaign, weeklyStreak }),
    [profile, campaign, weeklyStreak],
  );

  // Language + active-run wake lock lifecycle.
  useEffect(() => {
    setLanguage(settings.language);
    document.documentElement.lang = settings.language;
  }, [settings.language]);

  const wakeLockRef = useRef<ScreenWakeLockController | null>(null);
  useEffect(() => {
    const controller = new ScreenWakeLockController();
    wakeLockRef.current = controller;
    return () => {
      controller.dispose();
      wakeLockRef.current = null;
    };
  }, []);
  useEffect(() => {
    const runActive = screen === 'playing' && !paused && settings.keepScreenAwake;
    void wakeLockRef.current?.setActive(runActive);
  }, [screen, paused, settings.keepScreenAwake]);

  const [isSolo, setIsSolo] = useState(true);
  const isSoloRef = useRef(isSolo);
  isSoloRef.current = isSolo;

  const [connected, setConnected] = useState(false);
  const [connectionError, setConnectionError] = useState<{
    title: string;
    message: string;
  } | null>(null);
  const [webglLost, setWebglLost] = useState(false);

  const [isSearching, setIsSearching] = useState(false);
  const [lobbyError, setLobbyError] = useState<string | null>(null);
  useEffect(() => {
    if (!lobbyError) return;
    const timer = window.setTimeout(() => {
      setLobbyError(null);
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [lobbyError]);
  const [lobbyNotice, setLobbyNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!lobbyNotice) return;
    const timer = window.setTimeout(() => {
      setLobbyNotice(null);
    }, 3600);
    return () => window.clearTimeout(timer);
  }, [lobbyNotice]);
  const [match, setMatch] = useState<MatchRoomSnapshot | null>(null);
  // Maze Royale: convert the server's "ms left" into a local deadline each time a fresh snapshot arrives.
  const royaleDeadlineAt = useMemo(
    () => (match?.finishInMs !== undefined ? Date.now() + match.finishInMs : undefined),
    [match],
  );
  const matchRef = useRef(match);
  matchRef.current = match;
  const [localPlayerId, setLocalPlayerId] = useState('');
  const [spectate, setSpectate] = useState<{ active: boolean; targetName: string | null }>({
    active: false,
    targetName: null,
  });
  const [gateCountdown, setGateCountdown] = useState<number | null>(null);
  // Text-chat mute is local and remembered for the current room session only.
  const [mutedChatPlayerIds, setMutedChatPlayerIds] = useState<string[]>([]);
  const [reportTarget, setReportTarget] = useState<{ id: string; name: string } | null>(null);
  // Persistent local block list: hidden across rooms, stored only on this device.
  const [blockedPlayers, setBlockedPlayers] = useState<BlockedPlayerEntry[]>(() =>
    loadBlockedPlayers(),
  );
  const blockedPlayersRef = useRef(blockedPlayers);
  blockedPlayersRef.current = blockedPlayers;
  const blockedNoticeKeyRef = useRef('');

  const [elapsedMs, setElapsedMs] = useState(0);
  const playStartTimestampRef = useRef(0);
  // Anchors the shared run clock to the local monotonic clock once a snapshot
  // reports `runStartedAt`, so client/server clock skew cannot offset the HUD.
  const runClockAnchorRef = useRef<{ serverRunStartedAt: number; localStartedAt: number } | null>(null);
  const [fps, setFps] = useState(60);
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [lanternMode, setLanternMode] = useState<LanternMode>(
    () => settingsRef.current.defaultLanternMode ?? 'wide',
  );
  const [worldState, setWorldState] = useState<MatchWorldState | undefined>(undefined);
  const [markerCharges, setMarkerCharges] = useState(4);
  const [maxMarkerCharges, setMaxMarkerCharges] = useState(4);
  const [switchPrompt, setSwitchPrompt] = useState<SwitchPromptInfo | null>(null);
  const [latestSplit, setLatestSplit] = useState<SplitTelemetryItem | null>(null);
  const latestSplitTimerRef = useRef<number | null>(null);
  const [ghostTargetMs, setGhostTargetMs] = useState<number | null>(null);
  const [victoryInfo, setVictoryInfo] = useState<VictoryState | null>(null);
  const [victoryActionError, setVictoryActionError] = useState<string | null>(null);
  const [celebrationSecondsLeft, setCelebrationSecondsLeft] = useState<number | null>(null);
  const celebrationIntervalRef = useRef<number | null>(null);

  const [pointerLocked, setPointerLocked] = useState(false);
  const [pointerLockFallback, setPointerLockFallback] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatError, setChatError] = useState<string | null>(null);

  const [voiceStatus, setVoiceStatus] = useState<VoiceStatusSnapshot>(INITIAL_VOICE_STATUS);
  const [peerVoiceStates, setPeerVoiceStates] = useState<
    Record<string, { micEnabled: boolean; muted: boolean; speakerEnabled?: boolean }>
  >({});

  const [hudNotice, setHudNotice] = useState<string | null>(null);
  const hudNoticeTimerRef = useRef<number | null>(null);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [updatedNotice, setUpdatedNotice] = useState<string | null>(null);
  const updatedNoticeTimerRef = useRef<number | null>(null);
  const [calloutAlert, setCalloutAlert] = useState<{
    id: string;
    senderName: string;
    colorIndex: number;
    label: string;
    distanceMeters?: number;
    directionLabel?: string;
    isOwn?: boolean;
  } | null>(null);
  const calloutAlertTimerRef = useRef<number | null>(null);
  const calloutWheelOpenRef = useRef(false);
  const lastMacroSentAtRef = useRef(0);

  const landscape = useLandscapeState();

  const maybeShowFeatureTip = useCallback((key: FeatureTipKey, allowInMatch = false) => {
    if (!settingsRef.current.tutorialEnabled) return;
    if (!allowInMatch && screenRef.current !== 'lobby') return;
    let seen = false;
    try {
      const storageKey = `${FEATURE_TIP_KEY}_${key}`;
      seen = window.localStorage.getItem(storageKey) === '1';
      window.localStorage.setItem(storageKey, '1');
    } catch {
      // Storage unavailable: show it anyway, it is harmless.
    }
    if (!seen) setFeatureTip(FEATURE_TIPS[key]);
  }, []);

  // Keep the app current without asking players to clear cache: poll for a new
  // deploy, show an update banner in-game, and auto-apply when safely idle.
  useEffect(() => {
    const unsubscribe = subscribeToAppUpdate(() => setUpdateAvailable(true));
    const stopWatcher = startAppUpdateWatcher();
    if (consumeJustUpdatedBuild()) {
      setUpdatedNotice(`Updated to v${APP_VERSION}`);
      updatedNoticeTimerRef.current = window.setTimeout(() => {
        setUpdatedNotice(null);
        updatedNoticeTimerRef.current = null;
      }, 6000);
    }
    return () => {
      unsubscribe();
      stopWatcher();
      if (updatedNoticeTimerRef.current !== null) {
        window.clearTimeout(updatedNoticeTimerRef.current);
        updatedNoticeTimerRef.current = null;
      }
    };
  }, []);

  const pushNotice = useCallback((msg: string, durationMs = 2400) => {
    setHudNotice(msg);
    if (hudNoticeTimerRef.current !== null) {
      window.clearTimeout(hudNoticeTimerRef.current);
    }
    hudNoticeTimerRef.current = window.setTimeout(() => {
      setHudNotice(null);
      hudNoticeTimerRef.current = null;
    }, durationMs);
  }, []);

  // Applies the persistent local block list to voice connections for a room
  // snapshot and warns once when a blocked player is present.
  const syncRoomVoice = useCallback(
    (selfId: string, snapshot: MatchRoomSnapshot) => {
      const blockedIds = getBlockedPlayerIds(
        snapshot.players,
        blockedPlayersRef.current,
        profileRef.current.playerId,
      );
      webrtcRef.current?.setBlockedPeers(blockedIds);
      webrtcRef.current?.syncPeers(
        selfId,
        snapshot.players.map((p) => p.id),
        snapshot.matchId,
      );
      const key = blockedIds.length
        ? `${snapshot.matchId}:${[...blockedIds].sort().join(',')}`
        : '';
      if (key && blockedNoticeKeyRef.current !== key) {
        blockedNoticeKeyRef.current = key;
        const text =
          'A blocked player is in this room. Their chat, callouts and voice are hidden on this device.';
        if (screenRef.current === 'playing') pushNotice(text, 3600);
        else setLobbyNotice(text);
      } else if (!key) {
        blockedNoticeKeyRef.current = '';
      }
    },
    [pushNotice],
  );

  const applyBlockedPlayers = useCallback((next: BlockedPlayerEntry[]) => {
    blockedPlayersRef.current = next;
    setBlockedPlayers(next);
    saveBlockedPlayers(next);
    const snapshot = matchRef.current;
    const selfId = networkRef.current?.getSocketId() || '';
    if (snapshot && selfId) {
      const blockedIds = getBlockedPlayerIds(
        snapshot.players,
        next,
        profileRef.current.playerId,
      );
      webrtcRef.current?.setBlockedPeers(blockedIds);
      webrtcRef.current?.syncPeers(
        selfId,
        snapshot.players.map((p) => p.id),
        snapshot.matchId,
      );
    } else {
      webrtcRef.current?.setBlockedPeers([]);
    }
  }, []);

  const selectedMazeDef = useMemo(() => {
    if (match?.mazeDefinition) return match.mazeDefinition;
    if (match?.proceduralParams) return generateProceduralMaze(match.proceduralParams);
    if (proceduralMazeDef && selectedMazeId === proceduralMazeDef.id) {
      return proceduralMazeDef;
    }
    const targetId = match?.mazeId ?? selectedMazeId;
    return getMazeById(targetId) ?? DEFAULT_MAZE;
  }, [match?.mazeDefinition, match?.proceduralParams, match?.mazeId, proceduralMazeDef, selectedMazeId]);

  // Current Daily & Weekly mazes sit at the bottom of the map collection.
  const dailyChallengeParams = useMemo(() => getDailyMazeParams(), [collectionRefreshTick]);
  const weeklyChallengeParams = useMemo(() => getWeeklyMazeParams(), [collectionRefreshTick]);
  const dailyChallengeMaze = useMemo(
    () => generateProceduralMaze(dailyChallengeParams),
    [dailyChallengeParams],
  );
  const weeklyChallengeMaze = useMemo(
    () => generateProceduralMaze(weeklyChallengeParams),
    [weeklyChallengeParams],
  );
  const collectionMazes = useMemo(
    () => [...MAZES, ...HERITAGE_MAZES, dailyChallengeMaze, weeklyChallengeMaze],
    [dailyChallengeMaze, weeklyChallengeMaze],
  );

  useEffect(() => {
    if (screen !== 'lobby') return;
    const timer = window.setInterval(() => setCollectionRefreshTick(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [screen]);

  // Story levels have fixed rules (ghost / marbles / rivals); these apply while a story level is being played solo.
  const [storyRuleOverride, setStoryRuleOverride] = useState<MazeRuleConfig | null>(null);
  const soloRulesRef = useRef<MazeRuleConfig>(rules);
  const [briefing, setBriefing] = useState<{
    maze: MazeDefinition;
    mode: 'solo' | 'squad';
    rules: MazeRuleConfig;
  } | null>(null);
  const [featureTip, setFeatureTip] = useState<{ title: string; text: string } | null>(null);

  const updateAutoApplySafe =
    updateAvailable &&
    (screen === 'splash' ||
      (screen === 'victory' && isSolo) ||
      (screen === 'lobby' &&
        !match &&
        !isSearching &&
        voiceStatus.micStatus === 'off' &&
        !showIntro &&
        !showOnboarding &&
        !showSettings &&
        !showHudEditor &&
        !showIdentityModal &&
        !showHandbook &&
        !showMapDrawer &&
        !showEndlessModal &&
        !featureTip &&
        !reportTarget &&
        !briefing));

  useEffect(() => {
    if (!updateAutoApplySafe) return;
    const timer = window.setTimeout(() => {
      void applyAppUpdate();
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [updateAutoApplySafe]);

  useEffect(() => {
    if (!featureTip) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFeatureTip(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [featureTip]);
  const queueModeRef = useRef(queueMode);
  queueModeRef.current = queueMode;

  const effectiveRules = useMemo(
    () => match?.rules ?? storyRuleOverride ?? rules,
    [match?.rules, storyRuleOverride, rules],
  );

  const activeMazeSummary = useMemo(() => toMazeSummary(selectedMazeDef), [selectedMazeDef]);
  const campaignStats = useMemo(() => getCampaignStats(campaign), [campaign]);

  const blockedPlayerIds = useMemo(
    () =>
      match
        ? getBlockedPlayerIds(match.players, blockedPlayers, profileRef.current.playerId)
        : [],
    [match, blockedPlayers],
  );
  const blockedPlayerIdsRef = useRef<string[]>([]);
  blockedPlayerIdsRef.current = blockedPlayerIds;

  const isBlockedSender = useCallback((senderId: string, senderName?: string) => {
    if (!senderId || senderId === networkRef.current?.getSocketId()) return false;
    const selfProfileId = profileRef.current.playerId;
    const roomPlayer = matchRef.current?.players.find((p) => p.id === senderId);
    if (roomPlayer) {
      return isBlockedPlayer(blockedPlayersRef.current, roomPlayer, { selfProfileId });
    }
    if (blockedPlayerIdsRef.current.includes(senderId)) return true;
    return isBlockedPlayer(
      blockedPlayersRef.current,
      { displayName: senderName ?? '' },
      { selfProfileId },
    );
  }, []);

  const visibleMessages = useMemo(() => {
    const selfProfileId = profileRef.current.playerId;
    return messages.filter((m) => {
      if (m.senderId === localPlayerId) return true;
      if (mutedChatPlayerIds.includes(m.senderId)) return false;
      const roomPlayer = match?.players.find((p) => p.id === m.senderId);
      if (roomPlayer) {
        return !isBlockedPlayer(blockedPlayers, roomPlayer, { selfProfileId });
      }
      return !isBlockedPlayer(blockedPlayers, { displayName: m.senderName }, { selfProfileId });
    });
  }, [messages, mutedChatPlayerIds, blockedPlayers, match?.players, localPlayerId]);

  const toggleTextMute = useCallback((playerId: string) => {
    setMutedChatPlayerIds((prev) =>
      prev.includes(playerId) ? prev.filter((id) => id !== playerId) : [...prev, playerId],
    );
  }, []);

  // A new room session starts with a clean mute/report slate.
  useEffect(() => {
    setMutedChatPlayerIds([]);
    setReportTarget(null);
  }, [match?.matchId]);

  const clearCelebrationTimer = useCallback(() => {
    if (celebrationIntervalRef.current !== null) {
      window.clearInterval(celebrationIntervalRef.current);
      celebrationIntervalRef.current = null;
    }
    setCelebrationSecondsLeft(null);
  }, []);

  useEffect(() => {
    return () => {
      if (celebrationIntervalRef.current !== null) {
        window.clearInterval(celebrationIntervalRef.current);
        celebrationIntervalRef.current = null;
      }
    };
  }, []);

  // Continue opens the detailed results early; the celebration timeout keeps
  // running so the party still auto-returns to the squad room on schedule.
  const transitionCelebrationToVictory = useCallback(() => {
    engineRef.current?.stopExitCelebration();
    engineRef.current?.unlockPointerForOverlay();
    engineRef.current?.setPaused(true);
    setPaused(false);
    setShowSettings(false);
    setScreen('victory');
  }, []);

  // At the end of the celebration timeout everyone returns to the main lobby.
  // Solo cleans up locally; multiplayer asks the server (which also has its own
  // authoritative auto-return timer) and switches once the room broadcasts waiting.
  const finishCelebrationAutoReturn = useCallback(() => {
    clearCelebrationTimer();
    audioRef.current?.stopFireworksShow();
    engineRef.current?.stopSpectating();
    engineRef.current?.stopExitCelebration();
    setVictoryActionError(null);
    setVictoryInfo(null);
    setPaused(false);
    setShowSettings(false);
    setShowMapDrawer(false);
    setHudNotice(null);
    setCalloutAlert(null);
    setLatestSplit(null);
    if (isSoloRef.current) {
      pendingMatchRef.current = null;
      setStoryRuleOverride(null);
      setBriefing(null);
      setMatch(null);
      setMessages([]);
      setPeerVoiceStates({});
      setScreen('lobby');
      return;
    }
    void (async () => {
      const res = await networkRef.current?.returnToRoom();
      if (!res?.ok && res?.error && screenRef.current !== 'lobby') {
        pushNotice(res.error, 2800);
      }
    })();
  }, [clearCelebrationTimer, pushNotice]);

  const beginOutdoorCelebration = useCallback(() => {
    clearCelebrationTimer();
    // Celebration starts the moment the last player escapes: visual fireworks,
    // victory music and the one-shot three-second fireworks sound all begin here.
    engineRef.current?.startExitCelebration();
    audioRef.current?.setMusicScene('victory');
    audioRef.current?.playFireworksShow();
    setCelebrationSecondsLeft(CELEBRATION_DURATION_SECONDS);
    let remaining = CELEBRATION_DURATION_SECONDS;
    celebrationIntervalRef.current = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        finishCelebrationAutoReturn();
      } else {
        setCelebrationSecondsLeft(remaining);
      }
    }, 1000);
  }, [clearCelebrationTimer, finishCelebrationAutoReturn]);

  const recordMatchVictoryStats = useCallback(
    (
      mazeId: string,
      ms: number,
      options?: {
        recordPersonalBest?: boolean;
        relicTotal?: number;
        relicCollected?: number;
      },
    ) => {
      const profRes = recordProfileMatchCompletion(
        profileRef.current,
        mazeId,
        ms,
        undefined,
        options,
      );
      setProfile(profRes.profile);
      const campRes = recordCampaignCompletion(
        campaignRef.current,
        mazeId,
        ms,
        undefined,
        options,
      );
      setCampaign(campRes.progress);
      const starRes =
        options?.recordPersonalBest === false
          ? null
          : recordStars(starsRef.current, mazeId, ms, undefined, {
              relicTotal: options?.relicTotal,
              relicCollected: options?.relicCollected,
            });
      if (starRes) setStars(starRes.stars);
      return {
        isNewBest: profRes.isNewBest,
        previousBestMs: profRes.previousBestMs,
        unlockedNextMazeName: campRes.unlockedNextMaze?.name,
        starsEarned: starRes?.earned ?? 0,
      };
    },
    [],
  );

  const buildNetworkCallbacks = useCallback((): NetworkCallbacks => {
    return {
      onConnectionChange: (isConn, reason) => {
        setConnected(isConn);
        if (isConn) {
          setLocalPlayerId(networkRef.current?.getSocketId() || '');
          setConnectionError(null);
        } else if (
          (screenRef.current === 'lobby' && Boolean(matchRef.current)) ||
          ((screenRef.current === 'loadingMatch' || screenRef.current === 'playing') &&
            !isSoloRef.current)
        ) {
          setConnectionError({
            title: 'Connection Interrupted',
            message:
              reason ||
              'Lost connection to the multiplayer server. Attempt to reconnect or continue offline in Campaign.',
          });
        }
      },
      onMatchState: (snapshot) => {
        setMatch(snapshot);
        const selfId = networkRef.current?.getSocketId() || '';
        setLocalPlayerId(selfId);
        setSelectedMazeId(snapshot.mazeId);
        engineRef.current?.updateSpectateTargets(
          snapshot.players
            .filter((p) => p.connected && !p.reachedExit)
            .map((p) => ({ id: p.id, name: p.displayName })),
        );
        engineRef.current?.applyStartGateSnapshot(snapshot.startGateClosedAt);
        if (snapshot.proceduralParams) {
          setProceduralParams(snapshot.proceduralParams);
          if (snapshot.mazeDefinition) setProceduralMazeDef(snapshot.mazeDefinition);
        }
        if (snapshot.rules) {
          const lobbySeed =
            snapshot.status === 'waiting'
              ? `${snapshot.matchId}:${snapshot.mazeId}:lobby`
              : undefined;
          engineRef.current?.setAtmosphereRules(snapshot.rules, lobbySeed);
        }
        if (snapshot.worldState) {
          setWorldState(snapshot.worldState);
          if (snapshot.status === 'playing' && screenRef.current === 'playing') {
            engineRef.current?.applyServerWorldState(snapshot.worldState);
          }
        }

        if (selfId) {
          syncRoomVoice(selfId, snapshot);
        }

        if (
          (snapshot.status === 'playing' || snapshot.status === 'completed') &&
          screenRef.current === 'playing'
        ) {
          engineRef.current?.syncRemotePlayers(snapshot.players, selfId);
          engineRef.current?.syncExitLeaderboard(
            snapshot.players.map((p) => ({
              displayName: p.displayName,
              colorIndex: p.colorIndex,
              finished: Boolean(p.reachedExit),
              timeMs: p.exitTimeMs,
            })),
          );
        } else if (
          snapshot.status === 'playing' &&
          screenRef.current === 'loadingMatch' &&
          pendingMatchRef.current &&
          !pendingMatchRef.current.isSolo
        ) {
          pendingMatchRef.current.snapshot = snapshot;
          engineRef.current?.syncRemotePlayers(snapshot.players, selfId);
        }

        // Server-authoritative auto-return after the win celebration: the room
        // resets to waiting with the same code, so every squad member lands
        // back in the same room together.
        if (
          snapshot.status === 'waiting' &&
          (screenRef.current === 'playing' || screenRef.current === 'victory')
        ) {
          clearCelebrationTimer();
          audioRef.current?.stopFireworksShow();
          engineRef.current?.stopSpectating();
          engineRef.current?.stopExitCelebration();
          setVictoryActionError(null);
          setVictoryInfo(null);
          setPaused(false);
          setShowSettings(false);
          setShowMapDrawer(false);
          setHudNotice(null);
          setCalloutAlert(null);
          setLatestSplit(null);
          setScreen('lobby');
        }
      },
      onMatchStarted: (snapshot) => {
        const maze =
          snapshot.mazeDefinition ??
          (snapshot.proceduralParams
            ? generateProceduralMaze(snapshot.proceduralParams)
            : getMazeById(snapshot.mazeId) ?? DEFAULT_MAZE);
        const selfId = networkRef.current?.getSocketId() || '';
        setMatch(snapshot);
        setLocalPlayerId(selfId);
        setSelectedMazeId(maze.id);
        engineRef.current?.updateSpectateTargets(
          snapshot.players
            .filter((p) => p.connected && !p.reachedExit)
            .map((p) => ({ id: p.id, name: p.displayName })),
        );
        engineRef.current?.applyStartGateSnapshot(snapshot.startGateClosedAt);
        setIsSolo(false);
        setPaused(false);
        setShowMapDrawer(false);
        setShowEndlessModal(false);
        setMessages([]);
        setChatError(null);
        setVictoryInfo(null);
        setVictoryActionError(null);
        setHudNotice(null);
        setCalloutAlert(null);
        setLatestSplit(null);
        setWorldState(snapshot.worldState);

        if (selfId) {
          syncRoomVoice(selfId, snapshot);
        }

        pendingMatchRef.current = {
          isSolo: false,
          maze,
          snapshot,
          selfId,
        };
        setLoadingMaze(maze);
        setScreen('loadingMatch');
      },
      onWorldState: (ws) => {
        const safe = filterWorldStateForBlockedPlayers(ws, blockedPlayerIdsRef.current);
        setWorldState(safe);
        engineRef.current?.applyServerWorldState(safe);
      },
      onMarkerPlaced: (marker) => {
        if (isBlockedAuthor(marker.ownerId, blockedPlayerIdsRef.current)) return;
        engineRef.current?.applyServerMarker(marker);
      },
      onWorldPing: (ping) => {
        if (isBlockedAuthor(ping.ownerId, blockedPlayerIdsRef.current)) return;
        engineRef.current?.applyServerPing(ping);
      },
      onPlayerMoved: (payload) => {
        engineRef.current?.pushRemoteMovement(payload);
      },
      onPlayerExited: ({ playerId, displayName, elapsedMs: playerMs }) => {
        audioRef.current?.playExitDiscovered();
        const selfId = networkRef.current?.getSocketId() || '';
        const isRoyale = Boolean(matchRef.current?.rules.royale);
        if (playerId === selfId) {
          if (isRoyale) setElapsedMs(playerMs);
          pushNotice(
            isRoyale
              ? `You escaped in ${formatStopwatch(playerMs)}! Waiting for the other racers...`
              : `You reached the exit at ${formatStopwatch(playerMs)}! Squad timer keeps running until everyone exits.`,
            4200,
          );
        } else {
          pushNotice(
            isRoyale
              ? `${displayName} escaped in ${formatStopwatch(playerMs)}!`
              : `${displayName} reached the exit at ${formatStopwatch(playerMs)}!`,
            3200,
          );
        }
      },
      onVictory: (snapshot) => {
        setMatch(snapshot);
        engineRef.current?.updateSpectateTargets(
          snapshot.players
            .filter((p) => p.connected && !p.reachedExit)
            .map((p) => ({ id: p.id, name: p.displayName })),
        );
        const maze =
          snapshot.mazeDefinition ??
          (snapshot.proceduralParams
            ? generateProceduralMaze(snapshot.proceduralParams)
            : getMazeById(snapshot.mazeId) ?? selectedMazeDef);
        const selfId = networkRef.current?.getSocketId() || '';
        const selfPlayer = snapshot.players.find((p) => p.id === selfId);
        const totalMs =
          snapshot.completedAt && snapshot.runStartedAt !== undefined
            ? Math.max(0, snapshot.completedAt - snapshot.runStartedAt)
            : (selfPlayer?.exitTimeMs ?? Math.max(0, performance.now() - playStartTimestampRef.current));
        const localDisplayElapsed = selfPlayer?.exitTimeMs ?? totalMs;
        setElapsedMs(localDisplayElapsed);

        // Maze Royale is a race: record the player's own time, and nothing at all for a DNF.
        const isRoyale = snapshot.rules.royale;
        // Record the local player's own finish time (a Royale DNF records nothing);
        // only fall back to the squad total when no personal time was reported.
        const recordedMs = isRoyale ? selfPlayer?.exitTimeMs : (selfPlayer?.exitTimeMs ?? totalMs);
        const weeklyKey = weeklyWeekKeyFromMazeId(maze.id);
        if (weeklyKey && recordedMs !== undefined) {
          setWeeklyStreak(recordWeeklyCompletion(weeklyKey, recordedMs).record.streak);
        }
        const wasFirstWin = profileRef.current.matchesCompleted === 0;
        const activeRelics = snapshot.rules.relicHunt ? maze.relics ?? [] : [];
        const relicTotal = activeRelics.length;
        const collectedRelicIds = snapshot.worldState?.collectedRelicIds ?? [];
        const relicCollected = activeRelics.filter((relic) =>
          collectedRelicIds.includes(relic.id),
        ).length;
        const statsOutcome =
          maze.isProcedural || recordedMs === undefined
            ? { isNewBest: false, previousBestMs: undefined, unlockedNextMazeName: undefined }
            : recordMatchVictoryStats(maze.id, recordedMs, {
                // Co-op uses one shared squad clock; only a race (Royale) has
                // an individual finish time that can count as a personal best.
                recordPersonalBest: isRoyale,
                relicTotal,
                relicCollected,
              });
        setVictoryActionError(null);
        if (maze.isProcedural) {
          setProceduralCompletions(recordProceduralCompletion(maze.id));
        }
        triggerHaptic('success');
        setVictoryInfo({
          maze,
          isSolo: false,
          elapsedMs: recordedMs ?? totalMs,
          winnerName: snapshot.winnerName || 'Your Squad',
          isNewBest: statsOutcome.isNewBest,
          previousBestMs: statsOutcome.previousBestMs,
          unlockedNextMazeName: statsOutcome.unlockedNextMazeName,
          medal: recordedMs === undefined ? undefined : evaluateMedal(recordedMs, maze.parTimesMs),
          recap: engineRef.current?.getRecapData() ?? undefined,
          playerRecaps: engineRef.current?.getSquadRecapData() ?? undefined,
          firstWin: wasFirstWin,
          relicTotal,
          relicCollected,
        });
        setPaused(false);
        setShowSettings(false);
        engineRef.current?.syncExitLeaderboard(
          snapshot.players.map((p) => ({
            displayName: p.displayName,
            colorIndex: p.colorIndex,
            finished: Boolean(p.reachedExit),
            timeMs: p.exitTimeMs,
          })),
        );
        beginOutdoorCelebration();
      },
      onMatchClosed: ({ reason }) => {
        clearCelebrationTimer();
        audioRef.current?.stopFireworksShow();
        engineRef.current?.stopSpectating();
        webrtcRef.current?.cleanupAll();
        pendingMatchRef.current = null;
        setMatch(null);
        setMessages([]);
        setPeerVoiceStates({});
        setPaused(false);
        setShowMapDrawer(false);
        setLobbyError(reason || 'The squad room was closed.');
        setScreen('lobby');
      },
      onLobbyKicked: ({ reason }) => {
        clearCelebrationTimer();
        audioRef.current?.stopFireworksShow();
        engineRef.current?.stopSpectating();
        webrtcRef.current?.cleanupAll();
        pendingMatchRef.current = null;
        setMatch(null);
        setMessages([]);
        setPeerVoiceStates({});
        setPaused(false);
        setShowMapDrawer(false);
        setVictoryInfo(null);
        setHudNotice(null);
        setLobbyNotice(null);
        setLobbyError(reason || 'You were removed from the squad by the host.');
        setScreen('lobby');
      },
      onLobbyNotice: ({ text }) => {
        setLobbyNotice(text);
        pushNotice(text, 3200);
      },
      onQuickCallout: (callout) => {
        if (isBlockedSender(callout.senderId, callout.senderName)) return;
        const selfId = networkRef.current?.getSocketId() || '';
        const isOwn = callout.senderId === selfId;
        const preset = QUICK_CALLOUT_MAP[callout.calloutId];
        if (preset) {
          engineRef.current?.playQuickCalloutCue(
            preset.tone,
            isOwn,
            callout.position,
            callout.senderId,
          );
        }
        const bearing =
          !isOwn && engineRef.current
            ? engineRef.current.getRelativeBearingInfo(callout.position)
            : undefined;
        setCalloutAlert({
          id: callout.id,
          senderName: callout.senderName,
          colorIndex: callout.senderColorIndex,
          label: callout.label,
          distanceMeters: bearing?.distanceMeters,
          directionLabel: bearing?.directionLabel,
          isOwn,
        });
        if (calloutAlertTimerRef.current !== null) {
          window.clearTimeout(calloutAlertTimerRef.current);
        }
        calloutAlertTimerRef.current = window.setTimeout(() => {
          setCalloutAlert(null);
          calloutAlertTimerRef.current = null;
        }, 3600);

        setMessages((prev) => [
          ...prev.slice(-79),
          {
            id: callout.id,
            matchId: callout.matchId,
            senderId: callout.senderId,
            senderName: callout.senderName,
            senderColorIndex: callout.senderColorIndex,
            text: callout.label,
            timestamp: callout.timestamp,
            isCallout: true,
          },
        ]);
      },
      onEmote: (p) => {
        if (blockedPlayerIdsRef.current.includes(p.playerId)) return;
        if (isEmoteKind(p.kind)) engineRef.current?.playEmote(p.playerId, p.kind);
      },
      onChatMessage: (msg) => {
        if (isBlockedSender(msg.senderId, msg.senderName)) return;
        setMessages((prev) => [...prev.slice(-79), msg]);
      },
      onWebRTCOffer: ({ fromId, sdp }) => {
        if (blockedPlayerIdsRef.current.includes(fromId)) return;
        void webrtcRef.current?.handleOffer(fromId, sdp);
      },
      onWebRTCAnswer: ({ fromId, sdp }) => {
        if (blockedPlayerIdsRef.current.includes(fromId)) return;
        void webrtcRef.current?.handleAnswer(fromId, sdp);
      },
      onWebRTCIce: ({ fromId, candidate }) => {
        if (blockedPlayerIdsRef.current.includes(fromId)) return;
        void webrtcRef.current?.handleIceCandidate(fromId, candidate);
      },
      onPeerVoiceState: ({ playerId, micEnabled, muted, speakerEnabled }) => {
        if (blockedPlayerIdsRef.current.includes(playerId)) return;
        setPeerVoiceStates((prev) => ({
          ...prev,
          [playerId]: { micEnabled, muted, speakerEnabled: speakerEnabled !== false },
        }));
        webrtcRef.current?.updatePeerVoiceMeta(
          playerId,
          micEnabled,
          muted,
          speakerEnabled !== false,
        );
      },
    };
  }, [
    beginOutdoorCelebration,
    clearCelebrationTimer,
    isBlockedSender,
    pushNotice,
    recordMatchVictoryStats,
    selectedMazeDef,
  ]);

  const callbacksRef = useRef(buildNetworkCallbacks);
  callbacksRef.current = buildNetworkCallbacks;

  // Unlock ambient Web Audio automatically on first user gesture
  useEffect(() => {
    const unlockOnce = () => {
      audioRef.current?.unlockAndStartAmbient();
    };
    window.addEventListener('pointerdown', unlockOnce, { once: true, passive: true });
    window.addEventListener('keydown', unlockOnce, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
  }, []);

  // Initialize persistent Audio, Network, WebRTC, and isolated Three.js GameEngine once.
  // Loaded asynchronously so the intro/splash shell does not carry the 3D engine in the main chunk.
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    let cancelled = false;
    let cleanup: (() => void) | null = null;

    const boot = async () => {
      const modules = await Promise.all([
        import('./audio/AudioManager.ts'),
        import('./communication/WebRTCManager.ts'),
        import('./game/GameEngine.ts'),
        import('./multiplayer/NetworkClient.ts'),
      ]).catch(() => null);
      if (!modules || cancelled) return;
      const [{ AudioManager }, { WebRTCManager }, { GameEngine }, { NetworkClient }] = modules;

    const audio = new AudioManager();
    audio.applySettings(settingsRef.current);
    audioRef.current = audio;

    const network = new NetworkClient();
    networkRef.current = network;

    const webrtc = new WebRTCManager(network, audio, (status) => {
      setVoiceStatus(status);
    });
    webrtc.setProximityEnabled(settingsRef.current.proximityVoice);
    webrtc.setVoiceVolume(settingsRef.current.voiceVolume);
    webrtcRef.current = webrtc;

    const engine = new GameEngine(
      host,
      audio,
      network,
      {
        onPointerLockChange: (locked, fallback) => {
          setPointerLocked(locked);
          setPointerLockFallback(fallback);
        },
        onPauseRequested: () => {
          if (screenRef.current === 'playing') {
            setPaused(true);
            engineRef.current?.setPaused(true);
          }
        },
        onSpectateChange: (active, targetName) => {
          setSpectate({ active, targetName });
        },
        onGateCountdownChange: (secondsLeft) => {
          setGateCountdown(secondsLeft);
        },
        onRivalFinished: (name, timeMs) => {
          pushNotice(`${name} escaped in ${formatStopwatch(timeMs)}!`, 3400);
        },
        onSoloVictory: (ms, summary?: SoloVictorySummary) => {
          const finishedMaze =
            pendingMatchRef.current?.maze ?? getMazeById(selectedMazeId) ?? DEFAULT_MAZE;
          setElapsedMs(ms);
          setPaused(false);
          setShowSettings(false);
          const weeklyKey = weeklyRunWeekRef.current;
          if (weeklyKey) {
            weeklyRunWeekRef.current = null;
            setWeeklyStreak(recordWeeklyCompletion(weeklyKey, ms).record.streak);
          }
          const wasFirstWin = profileRef.current.matchesCompleted === 0;
          const relicTotal = summary?.relicTotal ?? 0;
          const relicCollected = summary?.relicCollected ?? 0;
          const outcome = finishedMaze.isProcedural
            ? { isNewBest: Boolean(summary?.isNewGhostPb), previousBestMs: undefined, unlockedNextMazeName: undefined }
            : recordMatchVictoryStats(finishedMaze.id, ms, { relicTotal, relicCollected });
          if (finishedMaze.isProcedural) {
            setProceduralCompletions(recordProceduralCompletion(finishedMaze.id));
          }
          triggerHaptic(outcome.isNewBest ? 'success' : 'medium');
          setVictoryActionError(null);
          setVictoryInfo({
            maze: finishedMaze,
            isSolo: true,
            elapsedMs: ms,
            winnerName: profileRef.current.displayName || 'Solo Explorer',
            isNewBest: outcome.isNewBest,
            previousBestMs: outcome.previousBestMs,
            unlockedNextMazeName: outcome.unlockedNextMazeName,
            medal: summary?.medal ?? evaluateMedal(ms, finishedMaze.parTimesMs),
            splits: summary?.splits,
            isNewGhostPb: summary?.isNewGhostPb,
            rivalStandings: summary?.rivalStandings,
            recap: engineRef.current?.getRecapData() ?? undefined,
            firstWin: wasFirstWin,
            relicTotal,
            relicCollected,
          });
          beginOutdoorCelebration();
        },
        onContextLost: (lost) => {
          setWebglLost(lost);
        },
        onFpsUpdate: (measuredFps) => {
          if (settingsRef.current.showFps && screenRef.current === 'playing') {
            setFps(measuredFps);
          }
        },
        onTorchStateChange: (enabled) => {
          setTorchEnabled(enabled);
        },
        onLanternModeChange: (mode) => {
          setLanternMode(mode);
        },
        onWorldStateChange: (ws) => {
          setWorldState(ws);
        },
        onMarkerChargesChange: (charges, max) => {
          setMarkerCharges(charges);
          setMaxMarkerCharges(max);
        },
        onSwitchPromptChange: (prompt) => {
          setSwitchPrompt(prompt);
        },
        onSplitRecorded: (split) => {
          triggerHaptic('light');
          setLatestSplit(split);
          if (latestSplitTimerRef.current !== null) {
            window.clearTimeout(latestSplitTimerRef.current);
          }
          latestSplitTimerRef.current = window.setTimeout(() => {
            setLatestSplit(null);
            latestSplitTimerRef.current = null;
          }, 3600);
        },
        onHudHint: (msg) => {
          pushNotice(msg, 2800);
        },
        onGhostStatusChange: (targetMs) => {
          setGhostTargetMs(targetMs);
        },
      },
      settingsRef.current,
      webrtc,
    );
    engineRef.current = engine;
    engine.setRenderPaused(true);
    engine.enterBackdropMode(
      initialMazeRef.current,
      settingsRef.current.graphicsQuality,
      rulesRef.current,
    );

    network.connect({
      onConnectionChange: (isConn, reason) =>
        callbacksRef.current().onConnectionChange(isConn, reason),
      onMatchState: (s) => callbacksRef.current().onMatchState(s),
      onMatchStarted: (s) => callbacksRef.current().onMatchStarted(s),
      onWorldState: (ws) => callbacksRef.current().onWorldState?.(ws),
      onMarkerPlaced: (m) => callbacksRef.current().onMarkerPlaced?.(m),
      onWorldPing: (p) => callbacksRef.current().onWorldPing?.(p),
      onPlayerMoved: (p) => callbacksRef.current().onPlayerMoved(p),
      onPlayerExited: (p) => callbacksRef.current().onPlayerExited(p),
      onVictory: (s) => callbacksRef.current().onVictory(s),
      onMatchClosed: (p) => callbacksRef.current().onMatchClosed?.(p),
      onLobbyKicked: (p) => callbacksRef.current().onLobbyKicked?.(p),
      onLobbyNotice: (p) => callbacksRef.current().onLobbyNotice?.(p),
      onQuickCallout: (c) => callbacksRef.current().onQuickCallout?.(c),
      onChatMessage: (m) => callbacksRef.current().onChatMessage(m),
      onEmote: (p) => callbacksRef.current().onEmote?.(p),
      onWebRTCOffer: (p) => callbacksRef.current().onWebRTCOffer(p),
      onWebRTCAnswer: (p) => callbacksRef.current().onWebRTCAnswer(p),
      onWebRTCIce: (p) => callbacksRef.current().onWebRTCIce(p),
      onPeerVoiceState: (p) => callbacksRef.current().onPeerVoiceState(p),
    });

    cleanup = () => {
      if (hudNoticeTimerRef.current !== null) {
        window.clearTimeout(hudNoticeTimerRef.current);
      }
      if (latestSplitTimerRef.current !== null) {
        window.clearTimeout(latestSplitTimerRef.current);
      }
      if (calloutAlertTimerRef.current !== null) {
        window.clearTimeout(calloutAlertTimerRef.current);
      }
      if (celebrationIntervalRef.current !== null) {
        window.clearInterval(celebrationIntervalRef.current);
      }
      webrtc.cleanupAll();
      network.disconnect();
      engine.dispose();
      audio.dispose();
    };
    };

    void boot();

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [beginOutdoorCelebration, pushNotice, recordMatchVictoryStats, triggerHaptic]);

  // Honour the in-app Reduce Motion setting for CSS animations and the victory particles.
  useEffect(() => {
    document.documentElement.classList.toggle('reduce-motion', settings.reducedMotion);
  }, [settings.reducedMotion]);

  // Music mood follows the screen: separate lobby loop, one match loop, Royale tension, victory sting.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (screen === 'victory') audio.setMusicScene('victory');
    else if (screen === 'playing') audio.setMusicScene(match?.rules.royale ? 'royale' : 'match');
    else audio.setMusicScene('lobby');
  }, [screen, match?.rules.royale]);

  // The chosen character colours the local footstep timbre (the sprite hovers instead).
  useEffect(() => {
    audioRef.current?.setLocalCharacter(profile.characterId);
  }, [profile.characterId]);

  // Synchronize 3D courtyard showcase diorama when in the lobby
  const effectiveLobbyColorIndex = useMemo(() => {
    const p = match?.players.find((pl) => pl.id === localPlayerId);
    return p?.colorIndex ?? profile.colorIndex;
  }, [match, localPlayerId, profile.colorIndex]);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setRenderPaused(screen === 'splash' || screen === 'loadingMatch');
    if (screen === 'lobby') {
      const lobbySeed = match ? `${match.matchId}:${selectedMazeDef.id}:lobby` : undefined;
      engine.enterLobbyDiorama(
        selectedMazeDef,
        match?.players ?? [],
        profile.displayName,
        effectiveLobbyColorIndex,
        settings.graphicsQuality,
        effectiveRules,
        lobbySeed,
        profile.characterId,
      );
    }
  }, [screen, selectedMazeDef.id, settings.graphicsQuality, effectiveRules, match?.matchId]);

  useEffect(() => {
    if (screen !== 'lobby') return;
    engineRef.current?.syncLobbyDioramaSquad(
      match?.players ?? [],
      profile.displayName,
      effectiveLobbyColorIndex,
      profile.characterId,
    );
  }, [screen, match?.players, profile.displayName, effectiveLobbyColorIndex, profile.characterId]);

  useEffect(() => {
    const overlayBlockingKeys =
      showSettings ||
      showHandbook ||
      showMapDrawer ||
      showIdentityModal ||
      showHudEditor ||
      showEndlessModal;
    engineRef.current?.setActionKeysSuppressed(overlayBlockingKeys);
  }, [
    showSettings,
    showHandbook,
    showMapDrawer,
    showIdentityModal,
    showHudEditor,
    showEndlessModal,
  ]);

  // Live elapsed time while exploring: starts once the maze is entered.
  // Solo freezes on pause/exit; co-op runs until the last connected teammate exits;
  // Maze Royale freezes each racer's own timer at their exit.
  // The HUD's stopwatch polls this itself, so the app does not re-render ten times a second.
  const getLiveElapsedMs = useCallback((): number => {
    if (isSoloRef.current && engineRef.current) {
      return engineRef.current.getActiveSoloElapsedMs();
    }
    const snap = matchRef.current;
    const selfId = networkRef.current?.getSocketId() || '';
    const selfPlayer = snap?.players.find((p) => p.id === selfId);
    // Royale: own finish time stays frozen. Co-op: after the match completes, the
    // server has written the shared final squad time onto every finisher.
    if (selfPlayer?.reachedExit && typeof selfPlayer.exitTimeMs === 'number') {
      return selfPlayer.exitTimeMs;
    }
    if (!snap || typeof snap.runStartedAt !== 'number') {
      return 0;
    }
    if (snap.status === 'completed' && snap.completedAt) {
      return Math.max(0, snap.completedAt - snap.runStartedAt);
    }
    const anchor = runClockAnchorRef.current;
    if (anchor && anchor.serverRunStartedAt === snap.runStartedAt) {
      return Math.max(0, performance.now() - anchor.localStartedAt);
    }
    // First snapshot carrying this run start: start a local monotonic anchor,
    // allowing up to 1.5 s for the packet to arrive.
    const arrivedAfterMs = Math.min(Math.max(0, Date.now() - snap.runStartedAt), 1500);
    const localStartedAt = performance.now() - arrivedAfterMs;
    runClockAnchorRef.current = { serverRunStartedAt: snap.runStartedAt, localStartedAt };
    return arrivedAfterMs;
  }, []);

  // Shared shell Back/Escape handling. Closes the topmost panel or toggles the
  // pause state in a run; returns true when it handled the request. Escape must
  // stay browser-owned when nothing is open (it is how pointer lock exits).
  const handleBackNavigation = useCallback(
    (openPauseIfRunning: boolean): boolean => {
      if (showHudEditor) {
        setShowHudEditor(false);
        setShowSettings(true);
        return true;
      }
      if (showSettings) {
        setShowSettings(false);
        return true;
      }
      if (showHandbook) {
        setShowHandbook(false);
        return true;
      }
      if (showMapDrawer) {
        setShowMapDrawer(false);
        return true;
      }
      if (showIdentityModal) {
        pendingActionRef.current = null;
        setShowIdentityModal(false);
        return true;
      }
      if (reportTarget) {
        setReportTarget(null);
        return true;
      }
      if (featureTip) {
        setFeatureTip(null);
        return true;
      }
      if (screenRef.current === 'playing') {
        if (pausedRef.current) {
          setPaused(false);
          engineRef.current?.setPaused(false);
          if (!landscape.isTouchDevice && !pointerLockFallback) {
            engineRef.current?.requestPointerLock();
          }
          return true;
        }
        if (openPauseIfRunning) {
          setPaused(true);
          engineRef.current?.setPaused(true);
          return true;
        }
      }
      return false;
    },
    [
      showHudEditor,
      showSettings,
      showHandbook,
      showMapDrawer,
      showIdentityModal,
      reportTarget,
      featureTip,
      landscape.isTouchDevice,
      pointerLockFallback,
    ],
  );

  // Global Escape handling for Settings, Handbook, Map Drawer, Profile Modal & Pause Menu
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (!handleBackNavigation(false)) return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleBackNavigation]);

  // Android hardware/predictive back: same shell behavior as Escape, but it
  // opens the pause menu instead of dropping the player out of a live run.
  useEffect(() => {
    if (!isNativeApp()) return;
    let disposed = false;
    let handle: { remove: () => Promise<void> } | undefined;
    void CapacitorApp.addListener('backButton', ({ canGoBack }) => {
      if (handleBackNavigation(true)) return;
      if (canGoBack) {
        window.history.back();
        return;
      }
      void CapacitorApp.exitApp();
    }).then((registered) => {
      if (disposed) void registered.remove();
      else handle = registered;
    });
    return () => {
      disposed = true;
      void handle?.remove();
    };
  }, [handleBackNavigation]);

  // Global fullscreen toggle: F enters/exits fullscreen. Esc stays browser-owned.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'KeyF' || e.repeat || e.defaultPrevented) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (screenRef.current !== 'playing') return;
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
      if (!landscape.fullscreenSupported) return;
      e.preventDefault();
      if (isFullscreenActive()) {
        void exitLandscapeFullscreen();
      } else {
        void enterLandscapeFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [landscape.fullscreenSupported]);

  const handleUpdateSettings = useCallback((next: PlayerSettings) => {
    // Turning Tutorial & Coach Hints back ON replays the guided tour.
    if (next.tutorialEnabled && !settingsRef.current.tutorialEnabled) {
      setTutorialDismissedLobby(false);
      setTutorialDismissedGame(false);
    }
    setLanguage(next.language);
    setSettings(next);
    saveSettings(next);
    audioRef.current?.applySettings(next);
    webrtcRef.current?.setProximityEnabled(next.proximityVoice);
    webrtcRef.current?.setVoiceVolume(next.voiceVolume);
    engineRef.current?.applySettings(next);
  }, []);

  // A restored or reset profile may no longer qualify for an earned tint.
  useEffect(() => {
    const safe = sanitizeEquippedLanternColor(settingsRef.current.lanternColor, unlockBadges);
    if (safe !== settingsRef.current.lanternColor) {
      handleUpdateSettings({ ...settingsRef.current, lanternColor: safe });
    }
  }, [unlockBadges, handleUpdateSettings]);

  const handleToggleAudioMute = useCallback(() => {
    audioRef.current?.playUIClick();
    handleUpdateSettings({ ...settingsRef.current, muted: !settingsRef.current.muted });
  }, [handleUpdateSettings]);

  const ensureIdentityThen = useCallback((action: () => void) => {
    if (profileRef.current.displayName.trim().length >= 2) {
      action();
    } else {
      pendingActionRef.current = action;
      setShowIdentityModal(true);
    }
  }, []);

  const handleChangeRules = useCallback(
    (nextRules: MazeRuleConfig) => {
      audioRef.current?.playUIClick();
      const previousRules = rulesRef.current;
      const previousSettings = settingsRef.current;

      // Explain a feature the first time it is switched on, in the lobby only.
      if (nextRules.ghostEnabled && !previousRules.ghostEnabled) maybeShowFeatureTip('ghost');
      if (nextRules.relicHunt && !previousRules.relicHunt) maybeShowFeatureTip('relic');
      if (nextRules.royale && !previousRules.royale) maybeShowFeatureTip('royale');
      setRules(nextRules);
      handleUpdateSettings({
        ...settingsRef.current,
        preferredRelicHunt: nextRules.relicHunt,
        preferredTimeOfDay: nextRules.timeOfDay,
        preferredWeatherOverride: nextRules.weatherOverride,
        preferredGhostEnabled: nextRules.ghostEnabled,
      });
      engineRef.current?.setAtmosphereRules(nextRules);

      if (matchRef.current && matchRef.current.hostId === localPlayerId) {
        void networkRef.current?.updateLobbyConfig({ rules: nextRules }).then((res) => {
          if (!res.ok) {
            // The server rejected the change: roll the UI back to what it had.
            setRules(previousRules);
            handleUpdateSettings(previousSettings);
            engineRef.current?.setAtmosphereRules(previousRules);
            setLobbyError(res.error || 'Could not update squad rules.');
          } else if (res.data) {
            setMatch(res.data);
          }
        });
      }
    },
    [handleUpdateSettings, localPlayerId, maybeShowFeatureTip],
  );

  const handleSelectMazeFromDrawer = useCallback(
    (maze: MazeDefinition) => {
      audioRef.current?.playUIClick();
      let params: ProceduralMazeParams | null = null;
      if (maze.isProcedural) {
        if (maze.id === dailyChallengeMaze.id) params = dailyChallengeParams;
        else if (maze.id === weeklyChallengeMaze.id) params = weeklyChallengeParams;
        if (!params) return;
        setProceduralParams(params);
        setProceduralMazeDef(maze);
        setSelectedMazeId(maze.id);
        maybeShowFeatureTip(params.isWeekly ? 'weekly' : params.isDaily ? 'daily' : 'endless');
        if (matchRef.current && matchRef.current.hostId === localPlayerId) {
          const selectedParams = params;
          const selectedMazeIdToSync = maze.id;
          void networkRef.current
            ?.updateLobbyConfig({ mazeId: selectedMazeIdToSync, proceduralParams: selectedParams })
            .then((res) => {
              if (!res.ok) {
                setLobbyError(res.error || 'Could not update squad map.');
              } else if (res.data) {
                setMatch(res.data);
              }
            });
        }
        return;
      }
      setProceduralParams(null);
      setProceduralMazeDef(null);
      setSelectedMazeId(maze.id);

      if (matchRef.current && matchRef.current.hostId === localPlayerId) {
        void networkRef.current?.selectLobbyMaze(maze.id, null).then((res) => {
          if (!res.ok) {
            setLobbyError(res.error || 'Could not update squad map.');
          } else if (res.data) {
            setMatch(res.data);
          }
        });
      }
    },
    [
      dailyChallengeMaze.id,
      dailyChallengeParams,
      localPlayerId,
      maybeShowFeatureTip,
      weeklyChallengeMaze.id,
      weeklyChallengeParams,
    ],
  );

  /** Rules for a solo launch: story levels use their own fixed rules, everything else uses the player's choices. */
  const soloRulesFor = useCallback((maze: MazeDefinition): MazeRuleConfig => {
    const base = rulesRef.current;
    const story = maze.story;
    if (story && queueModeRef.current === 'campaign') {
      return { ...base, relicHunt: story.rules.marble, ghostEnabled: story.rules.ghost, royale: story.rules.royale };
    }
    return { ...base };
  }, []);

  const beginSoloRun = useCallback(
    (maze: MazeDefinition, launchRules: MazeRuleConfig) => {
      clearCelebrationTimer();
      audioRef.current?.stopFireworksShow();
      audioRef.current?.unlockAndStartAmbient();
      audioRef.current?.playUIClick();
      soloRulesRef.current = launchRules;
      weeklyRunWeekRef.current = weeklyWeekKeyFromMazeId(maze.id);
      setStoryRuleOverride(maze.story && queueModeRef.current === 'campaign' ? launchRules : null);
      setBriefing(null);
      setSelectedMazeId(maze.id);
      setIsSolo(true);
      setPaused(false);
      setShowMapDrawer(false);
      setShowEndlessModal(false);
      setLatestSplit(null);
      setVictoryInfo(null);
      setHudNotice(null);
      pendingMatchRef.current = { isSolo: true, maze };
      setLoadingMaze(maze);
      setScreen('loadingMatch');
    },
    [clearCelebrationTimer],
  );

  const handleStartSoloRun = useCallback(
    (maze: MazeDefinition, options?: { skipBriefing?: boolean }) => {
      const launchRules = soloRulesFor(maze);
      if (options?.skipBriefing) {
        beginSoloRun(maze, launchRules);
        return;
      }
      audioRef.current?.playUIClick();
      setBriefing({ maze, mode: 'solo', rules: launchRules });
    },
    [beginSoloRun, soloRulesFor],
  );

  const handleSelectProcedural = useCallback(
    (params: ProceduralMazeParams, launchImmediately: boolean) => {
      audioRef.current?.playUIClick();
      maybeShowFeatureTip(params.isWeekly ? 'weekly' : params.isDaily ? 'daily' : 'endless');
      const maze = generateProceduralMaze(params);
      setProceduralParams(params);
      setProceduralMazeDef(maze);
      setSelectedMazeId(maze.id);
      setShowEndlessModal(false);
      setShowMapDrawer(false);

      if (matchRef.current && matchRef.current.hostId === localPlayerId) {
        void networkRef.current
          ?.updateLobbyConfig({ mazeId: maze.id, proceduralParams: params })
          .then((res) => {
            if (!res.ok) {
              setLobbyError(res.error || 'Could not set procedural map.');
            } else if (res.data) {
              setMatch(res.data);
            }
          });
      } else if (launchImmediately && !matchRef.current) {
        handleStartSoloRun(maze);
      }
    },
    [handleStartSoloRun, localPlayerId, maybeShowFeatureTip],
  );

  const handleSelectDailyTrial = useCallback(() => {
    const daily = getDailyMazeParams();
    handleSelectProcedural(daily, false);
  }, [handleSelectProcedural]);

  const handleSelectWeeklyTrial = useCallback(() => {
    const weekly = getWeeklyMazeParams();
    handleSelectProcedural(weekly, false);
  }, [handleSelectProcedural]);

  const handleCreateTeamCode = useCallback(() => {
    audioRef.current?.unlockAndStartAmbient();
    audioRef.current?.playUIClick();
    setLobbyError(null);
    setQueueMode('private');
    ensureIdentityThen(async () => {
      const { displayName, colorIndex, characterId, playerId } = profileRef.current;
      setIsSearching(true);
      const res = await networkRef.current!.createPrivateRoom(
        selectedMazeDef.id,
        displayName,
        colorIndex,
        selectedMazeDef.isProcedural ? proceduralParams ?? undefined : undefined,
        rulesRef.current,
        characterId,
        playerId,
      );
      setIsSearching(false);
      if (!res.ok || !res.data) {
        setLobbyError(res.error || 'Could not create squad code.');
        return;
      }
      const selfId = networkRef.current?.getSocketId() || '';
      setSelectedMazeId(res.data.mazeId);
      setMatch(res.data);
      setLocalPlayerId(selfId);
      setPeerVoiceStates({});
      setMessages([]);
      if (selfId) {
        syncRoomVoice(selfId, res.data);
      }
    });
  }, [selectedMazeDef.id, selectedMazeDef.isProcedural, proceduralParams, ensureIdentityThen]);

  const handleLaunchAction = useCallback(() => {
    requestAutoFullscreen();
    audioRef.current?.unlockAndStartAmbient();
    audioRef.current?.playUIClick();
    setLobbyError(null);

    if (matchRef.current) {
      if (matchRef.current.hostId === localPlayerId) {
        void networkRef.current?.startMatch().then((res) => {
          if (!res.ok) {
            setLobbyError(res.error || 'Unable to start match.');
          }
        });
      }
      return;
    }

    if (queueMode === 'campaign') {
      handleStartSoloRun(selectedMazeDef);
      return;
    }

    ensureIdentityThen(async () => {
      const { displayName, colorIndex } = profileRef.current;
      setIsSearching(true);

      const procArg = selectedMazeDef.isProcedural ? proceduralParams ?? undefined : undefined;
      // Squad rooms are private: the host creates a room and shares its code with friends.
      const res = await networkRef.current!.createPrivateRoom(
        selectedMazeDef.id,
        displayName,
        colorIndex,
        procArg,
        rulesRef.current,
        profileRef.current.characterId,
        profileRef.current.playerId,
      );

      setIsSearching(false);
      if (!res.ok || !res.data) {
        setLobbyError(res.error || 'Could not enter squad room.');
        return;
      }

      const selfId = networkRef.current?.getSocketId() || '';
      setSelectedMazeId(res.data.mazeId);
      setMatch(res.data);
      setLocalPlayerId(selfId);
      setPeerVoiceStates({});
      setMessages([]);
      if (selfId) {
        syncRoomVoice(selfId, res.data);
      }
    });
  }, [localPlayerId, queueMode, selectedMazeDef, handleStartSoloRun, ensureIdentityThen]);

  const handleJoinPrivateCode = useCallback(
    (roomCode: string) => {
      ensureIdentityThen(async () => {
        audioRef.current?.unlockAndStartAmbient();
        audioRef.current?.playUIClick();
        setLobbyError(null);
        setIsSearching(true);
        const { displayName, colorIndex, characterId, playerId } = profileRef.current;
        const res = await networkRef.current!.joinPrivateRoom(
          roomCode,
          displayName,
          colorIndex,
          characterId,
          playerId,
        );
        setIsSearching(false);
        if (!res.ok || !res.data) {
          setLobbyError(res.error || 'Could not join squad code.');
          return;
        }
        const selfId = networkRef.current?.getSocketId() || '';
        setQueueMode('private');
        setSelectedMazeId(res.data.mazeId);
        setMatch(res.data);
        setLocalPlayerId(selfId);
        setPeerVoiceStates({});
        setMessages([]);
        if (selfId) {
          syncRoomVoice(selfId, res.data);
        }
      });
    },
    [ensureIdentityThen],
  );

  const verifyCoreAppResources = useCallback(
    async (onStep: (label: string, pct: number) => void) => {
      onStep('Loading Game...', 20);
      const catalog = validateMazeCatalog([...CATALOG_MAZES]);
      if (!catalog.valid) {
        throw new Error(catalog.errors[0] || 'Unable to load game mazes.');
      }

      // The engine now arrives in its own async chunk, so allow slow mobile
      // connections more time than the old in-main-bundle initialization needed.
      let waitedMs = 0;
      while (!engineRef.current && waitedMs < 15000) {
        await new Promise((r) => window.setTimeout(r, 16));
        waitedMs += 16;
      }
      if (!engineRef.current) {
        throw new Error('3D graphics engine failed to initialize.');
      }

      await engineRef.current.verifyCoreResources(onStep, {
        maze: initialMazeRef.current,
        localName: profileRef.current.displayName,
        localColorIndex: profileRef.current.colorIndex,
        quality: settingsRef.current.graphicsQuality,
        rules: rulesRef.current,
      });

      onStep('Loading Game...', 88);
      if (typeof document !== 'undefined' && document.fonts?.ready) {
        await Promise.race([
          document.fonts.ready,
          new Promise<void>((resolve) => window.setTimeout(resolve, 600)),
        ]);
      }

      onStep('Loading Game...', 95);
      audioRef.current?.prepareResources();
      onStep('Loading Game...', 100);
    },
    [],
  );

  const prepareMatchLaunchResources = useCallback(
    async (onStep: (label: string, pct: number) => void) => {
      const engine = engineRef.current;
      if (!engine) {
        throw new Error('3D engine unavailable.');
      }
      const launch = pendingMatchRef.current;
      const targetMaze = launch?.maze ?? selectedMazeDef;
      const snap = launch?.snapshot;
      const isSoloLaunch = !launch || launch.isSolo || !snap;
      const atmosphereSeed =
        !isSoloLaunch && snap
          ? `${snap.matchId}:${snap.mazeId}:${snap.startedAt ?? 0}`
          : undefined;

      await engine.prepareMatchResources(
        {
          isSolo: isSoloLaunch,
          maze: targetMaze,
          players: snap?.players,
          localPlayerId: launch?.selfId || networkRef.current?.getSocketId() || '',
          quality: settingsRef.current.graphicsQuality,
          rules: snap?.rules ?? soloRulesRef.current,
          initialWorldState: snap?.worldState,
          atmosphereSeed,
        },
        onStep,
      );
    },
    [selectedMazeDef],
  );

  const handleMatchLoadingComplete = useCallback(() => {
    const launch = pendingMatchRef.current;
    const targetMaze = launch?.maze ?? selectedMazeDef;

    playStartTimestampRef.current = performance.now();
    runClockAnchorRef.current = null;
    setElapsedMs(0);
    setScreen('playing');

    const engine = engineRef.current;
    if (!engine) return;

    if (!launch || launch.isSolo || !launch.snapshot) {
      engine.spawnPreparedMatch({
        isSolo: true,
        maze: targetMaze,
        localDisplayName: profileRef.current.displayName,
        localColorIndex: profileRef.current.colorIndex,
        quality: settingsRef.current.graphicsQuality,
        rules: soloRulesRef.current,
      });
    } else {
      const snap = launch.snapshot;
      engine.spawnPreparedMatch({
        isSolo: false,
        maze: targetMaze,
        players: snap.players,
        localPlayerId: launch.selfId || networkRef.current?.getSocketId() || '',
        localDisplayName: profileRef.current.displayName,
        localColorIndex: effectiveLobbyColorIndex,
        quality: settingsRef.current.graphicsQuality,
        rules: snap.rules,
        initialWorldState: snap.worldState,
        atmosphereSeed: `${snap.matchId}:${snap.mazeId}:${snap.startedAt ?? 0}`,
      });
      // The server forces the starting gate open after its intro; the run clock
      // itself starts only when the first player enters the maze (runStartedAt).
      const gateRemainingMs = Math.max(0, (snap.startedAt ?? Date.now()) - Date.now());
      engine.beginGateIntro(gateRemainingMs);
      playStartTimestampRef.current = performance.now() + gateRemainingMs;
      // No post-spawn briefing: feature explanations live in the lobby only.
    }

  }, [selectedMazeDef, effectiveLobbyColorIndex]);

  const handleLeaveToLobby = useCallback(async () => {
    clearCelebrationTimer();
    audioRef.current?.stopFireworksShow();
    engineRef.current?.stopSpectating();
    engineRef.current?.stopExitCelebration();
    audioRef.current?.playUIClick();
    webrtcRef.current?.cleanupAll();
    await networkRef.current?.leaveMatch();
    pendingMatchRef.current = null;
    setStoryRuleOverride(null);
    setBriefing(null);
    setMatch(null);
    setMessages([]);
    setPeerVoiceStates({});
    setPaused(false);
    setVictoryInfo(null);
    setVictoryActionError(null);
    setLobbyError(null);
    setConnectionError(null);
    setHudNotice(null);
    setLobbyNotice(null);
    setScreen('lobby');
  }, [clearCelebrationTimer]);

  // Host-only: the server resets the room and broadcasts a fresh match start.
  const handleRematch = useCallback(async () => {
    audioRef.current?.playUIClick();
    setVictoryActionError(null);
    const res = await networkRef.current?.rematch();
    if (!res?.ok) {
      const message = res?.error ?? 'Could not start the rematch.';
      setVictoryActionError(message);
      setHudNotice(message);
    }
  }, []);

  // Any squad member can bring the finished room back to its waiting state.
  // The party and voice session stay alive; only the run state is reset.
  const handleReturnToSquadRoom = useCallback(async () => {
    clearCelebrationTimer();
    audioRef.current?.stopFireworksShow();
    engineRef.current?.stopSpectating();
    engineRef.current?.stopExitCelebration();
    audioRef.current?.playUIClick();
    setVictoryActionError(null);
    const res = await networkRef.current?.returnToRoom();
    if (!res?.ok) {
      const message = res?.error ?? 'Could not return to the squad room.';
      setVictoryActionError(message);
      setHudNotice(message);
      return;
    }
    setVictoryActionError(null);
    setPaused(false);
    setShowMapDrawer(false);
    setVictoryInfo(null);
    setHudNotice(null);
    setCalloutAlert(null);
    setLatestSplit(null);
    setScreen('lobby');
  }, [clearCelebrationTimer]);

  const handleResume = useCallback(() => {
    audioRef.current?.playUIClick();
    setPaused(false);
    engineRef.current?.setPaused(false);
    engineRef.current?.requestPointerLock();
  }, []);

  const handleRestartSolo = useCallback(() => {
    const activeMaze = pendingMatchRef.current?.maze ?? selectedMazeDef;
    setPaused(false);
    handleStartSoloRun(activeMaze, { skipBriefing: true });
  }, [handleStartSoloRun, selectedMazeDef]);

  const handleSendChat = useCallback(async (text: string) => {
    setChatError(null);
    const res = await networkRef.current!.sendChat(text);
    if (!res.ok) {
      setChatError(res.error || 'Message could not be sent.');
    }
  }, []);

  const handleSendCallout = useCallback(
    async (calloutId: QuickCalloutId) => {
      const res = await networkRef.current?.sendQuickCallout(calloutId);
      if (res && !res.ok && res.error) {
        pushNotice(res.error, 1800);
      }
    },
    [pushNotice],
  );

  const handleCalloutWheelOpenChange = useCallback((open: boolean) => {
    calloutWheelOpenRef.current = open;
    engineRef.current?.setActionKeysSuppressed(open);
  }, []);

  // In-game customizable quick-chat macro keyboard shortcut execution
  useEffect(() => {
    const onMacroKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (screenRef.current !== 'playing' || pausedRef.current) return;
      if (
        showSettings ||
        showHandbook ||
        showMapDrawer ||
        showIdentityModal ||
        showHudEditor ||
        showEndlessModal ||
        calloutWheelOpenRef.current
      ) {
        return;
      }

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

      const macro = settingsRef.current.quickChatMacros.find(
        (m) => m.keyCode && m.keyCode === e.code && m.phrase.trim().length > 0,
      );
      if (!macro) return;

      const now = performance.now();
      if (now - lastMacroSentAtRef.current < 700) return;
      lastMacroSentAtRef.current = now;

      e.preventDefault();
      audioRef.current?.playUIClick();
      const keyLabel = formatMacroKeyLabel(macro.keyCode);

      if (isSoloRef.current) {
        pushNotice(`Quick-Chat [${keyLabel}]: ${macro.phrase}`, 2200);
      } else if (settingsRef.current.ageGroup === 'under_13') {
        pushNotice('Team chat is disabled in Under 13 safety mode.', 2200);
      } else {
        void handleSendChat(macro.phrase);
        pushNotice(`Team Chat [${keyLabel}]: ${macro.phrase}`, 2200);
      }
    };

    window.addEventListener('keydown', onMacroKeyDown);
    return () => window.removeEventListener('keydown', onMacroKeyDown);
  }, [
    handleSendChat,
    pushNotice,
    showEndlessModal,
    showHandbook,
    showHudEditor,
    showIdentityModal,
    showMapDrawer,
    showSettings,
  ]);

  const handleVirtualJoystick = useCallback((x: number, y: number) => {
    engineRef.current?.setVirtualJoystick(x, y);
  }, []);

  const handleTouchLook = useCallback((dx: number, dy: number) => {
    engineRef.current?.applyTouchLook(dx, dy);
  }, []);

  const handleTouchSprint = useCallback((active: boolean) => {
    engineRef.current?.setTouchSprint(active);
  }, []);

  const handleOpenHandbook = useCallback(() => {
    audioRef.current?.playUIClick();
    audioRef.current?.playPageTurn();
    if (screenRef.current === 'playing') {
      engineRef.current?.releasePointerLock(true);
    }
    setShowHandbook(true);
  }, []);

  const handleCloseHandbook = useCallback(() => {
    audioRef.current?.playUIClick();
    setShowHandbook(false);
  }, []);

  const handleToggleLanternMode = useCallback(() => {
    engineRef.current?.toggleLanternMode();
  }, []);

  const handleSelectLanternColor = useCallback(
    (lanternColor: LanternColorId) => {
      if (!isLanternColorUnlocked(lanternColor, unlockBadges)) return;
      audioRef.current?.playUIClick();
      handleUpdateSettings({ ...settingsRef.current, lanternColor });
    },
    [handleUpdateSettings, unlockBadges],
  );

  const handleChangeAmbientVolume = useCallback(
    (ambientVolume: number) => {
      handleUpdateSettings({ ...settingsRef.current, ambientVolume });
    },
    [handleUpdateSettings],
  );

  const handleSelectFootstepSound = useCallback(
    (footstepSound: FootstepSoundStyle) => {
      audioRef.current?.playUIClick();
      handleUpdateSettings({ ...settingsRef.current, footstepSound });
      audioRef.current?.playFootstep(false, 0.72, 'flagstone');
    },
    [handleUpdateSettings],
  );

  const handleToggleShowCompass = useCallback(() => {
    audioRef.current?.playUIClick();
    handleUpdateSettings({
      ...settingsRef.current,
      showCompass: !settingsRef.current.showCompass,
    });
  }, [handleUpdateSettings]);

  const handleResetLanternSettings = useCallback(() => {
    audioRef.current?.playUIClick();
    handleUpdateSettings({
      ...settingsRef.current,
      ...LANTERN_DEFAULT_VALUES,
    });
    engineRef.current?.setTorch(false);
    engineRef.current?.setLanternMode(LANTERN_DEFAULT_VALUES.defaultLanternMode);
    setTorchEnabled(false);
    setLanternMode(LANTERN_DEFAULT_VALUES.defaultLanternMode);
  }, [handleUpdateSettings]);

  const handleResetAudioSettings = useCallback(() => {
    audioRef.current?.playUIClick();
    handleUpdateSettings({
      ...settingsRef.current,
      ...AUDIO_DEFAULT_VALUES,
    });
    webrtcRef.current?.setSpeakerEnabled(true);
    webrtcRef.current?.setMuted(false);
  }, [handleUpdateSettings]);

  const handleDeployMarker = useCallback(() => {
    triggerHaptic('selection');
    engineRef.current?.deployTrailMarker();
  }, [triggerHaptic]);

  const handleSendPing = useCallback(() => {
    triggerHaptic('selection');
    engineRef.current?.sendCenterPing();
  }, [triggerHaptic]);

  const handleActivateSwitch = useCallback(() => {
    engineRef.current?.activateNearestSwitch();
  }, []);

  const handleEnableMic = useCallback(() => {
    maybeShowFeatureTip('mic', true);
    audioRef.current?.unlockAndStartAmbient();
    void webrtcRef.current?.enableMicrophone();
  }, [maybeShowFeatureTip]);

  const handleDisableMic = useCallback(() => {
    audioRef.current?.playUIClick();
    webrtcRef.current?.disableMicrophone();
  }, []);

  const handleToggleVoiceMute = useCallback(() => {
    audioRef.current?.unlockAndStartAmbient();
    webrtcRef.current?.toggleMute();
  }, []);

  const handleToggleSpeaker = useCallback(() => {
    maybeShowFeatureTip('speaker', true);
    audioRef.current?.unlockAndStartAmbient();
    audioRef.current?.playUIClick();
    webrtcRef.current?.toggleSpeaker();
  }, [maybeShowFeatureTip]);

  const handleKickPlayer = useCallback(async (targetPlayerId: string) => {
    audioRef.current?.playUIClick();
    setLobbyError(null);
    const res = await networkRef.current?.kickPlayer(targetPlayerId);
    if (res && !res.ok) {
      setLobbyError(res.error || 'Could not remove teammate.');
    } else if (res?.ok && res.data) {
      setMatch(res.data);
    }
  }, []);

  const handleTogglePeerLocalMute = useCallback((peerId: string) => {
    audioRef.current?.playUIClick();
    webrtcRef.current?.togglePeerLocalMute(peerId);
  }, []);

  const handleTogglePeerVoiceMute = useCallback((peerId: string) => {
    audioRef.current?.playUIClick();
    webrtcRef.current?.togglePeerVoiceMute(peerId);
  }, []);

  const handleTogglePeerAllAudioMute = useCallback((peerId: string) => {
    audioRef.current?.playUIClick();
    webrtcRef.current?.togglePeerAllAudioMute(peerId);
  }, []);

  const handleToggleBlockPlayer = useCallback(
    (playerId: string) => {
      const snapshot = matchRef.current;
      const selfId = networkRef.current?.getSocketId() || '';
      const target = snapshot?.players.find((p) => p.id === playerId);
      if (!snapshot || !target || target.id === selfId) return;
      audioRef.current?.playUIClick();
      const currentlyBlocked = isBlockedPlayer(blockedPlayersRef.current, target, {
        selfProfileId: profileRef.current.playerId,
      });
      const next = currentlyBlocked
        ? removeBlockedPlayerForTarget(blockedPlayersRef.current, target)
        : addBlockedPlayer(blockedPlayersRef.current, target);
      applyBlockedPlayers(next);
      setLobbyNotice(
        currentlyBlocked
          ? `Unblocked ${target.displayName}.`
          : `Blocked ${target.displayName}. Their chat, callouts and voice are hidden on this device.`,
      );
      if (!currentlyBlocked) {
        setReportTarget((prev) => (prev && prev.id === playerId ? null : prev));
      }
    },
    [applyBlockedPlayers],
  );

  const handleUnblockPlayer = useCallback(
    (key: string) => {
      audioRef.current?.playUIClick();
      const next = removeBlockedPlayer(blockedPlayersRef.current, key);
      applyBlockedPlayers(next);
      setLobbyNotice('Player unblocked.');
    },
    [applyBlockedPlayers],
  );

  const handleClearBlockedPlayers = useCallback(() => {
    if (blockedPlayersRef.current.length === 0) return;
    audioRef.current?.playUIClick();
    applyBlockedPlayers([]);
    setLobbyNotice('All players unblocked.');
  }, [applyBlockedPlayers]);

  const handleReconnectVoice = useCallback(() => {
    audioRef.current?.unlockAndStartAmbient();
    void webrtcRef.current?.reconnectFailedPeers();
  }, []);

  const handleResetVoiceSession = useCallback(() => {
    audioRef.current?.unlockAndStartAmbient();
    void webrtcRef.current?.resetVoiceSession();
  }, []);

  // Landscape-only play: freeze the engine while a touch device is held in portrait,
  // and resume automatically (unless the player paused manually) once rotated back.
  const showRotateOverlay = landscape.isTouchDevice && landscape.isPortrait;
  const portraitFrozenRef = useRef(false);
  useEffect(() => {
    if (showRotateOverlay && screen === 'playing' && !pausedRef.current) {
      portraitFrozenRef.current = true;
      engineRef.current?.setPaused(true);
    } else if (!showRotateOverlay && portraitFrozenRef.current) {
      portraitFrozenRef.current = false;
      if (screenRef.current === 'playing' && !pausedRef.current) {
        engineRef.current?.setPaused(false);
      }
    }
  }, [showRotateOverlay, screen]);

  // Called from button presses (a user gesture, which browsers require) when the player starts or readies up.
  const requestAutoFullscreen = useCallback(() => {
    if (!settingsRef.current.autoFullscreen) return;
    if (isFullscreenActive()) return;
    if (window.matchMedia?.('(display-mode: standalone)').matches) return; // installed apps have no browser bars
    void enterLandscapeFullscreen();
  }, []);

  useFullscreenBackGuard(landscape.isFullscreen && screen === 'playing', (message) => pushNotice(message, 1800));

  const handleEmote = useCallback((kind: EmoteKind) => {
    audioRef.current?.playUIClick();
    if (networkRef.current && matchRef.current) {
      networkRef.current.sendEmote(kind); // the server echoes it back to everyone in the room, including you
    } else {
      engineRef.current?.playLocalEmote(kind);
    }
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    audioRef.current?.playUIClick();
    if (landscape.isFullscreen) {
      void exitLandscapeFullscreen();
    } else {
      void enterLandscapeFullscreen();
    }
  }, [landscape.isFullscreen]);

  const getCameraYaw = useCallback(() => {
    return engineRef.current?.getCameraYaw() ?? 0;
  }, []);

  const handleLobbyDragStart = useCallback((e: ReactDragEvent<HTMLDivElement>) => {
    e.preventDefault();
  }, []);

  const handleLobbyPointerDownCapture = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    const target = e.target instanceof HTMLElement ? e.target : null;
    const isTextField = Boolean(
      target?.closest('input, textarea, select, [contenteditable="true"]'),
    );
    engineRef.current?.setActionKeysSuppressed(isTextField);
    if (!isTextField && target?.closest('[data-lobby-draggable="true"]') && e.pointerType === 'mouse') {
      e.preventDefault();
    }
  }, []);

  const handleLobbyTouchMoveCapture = useCallback((e: ReactTouchEvent<HTMLDivElement>) => {
    const target = e.target instanceof HTMLElement ? e.target : null;
    const isTextField = Boolean(
      target?.closest('input, textarea, select, [contenteditable="true"]'),
    );
    if (!isTextField && target?.closest('[data-lobby-draggable="true"]')) {
      e.preventDefault();
    }
  }, []);

  const canEditLobbyMap = !match || match.hostId === localPlayerId;
  const victorySummary = useMemo(
    () => (victoryInfo ? toMazeSummary(victoryInfo.maze) : activeMazeSummary),
    [victoryInfo, activeMazeSummary],
  );
  const nextVictoryMaze = useMemo(
    () =>
      victoryInfo?.isSolo && victoryInfo.maze.story
        ? getNextCampaignMaze(victoryInfo.maze.id)
        : undefined,
    [victoryInfo],
  );

  if (legalRoute) {
    return <LegalPageRoute docId={legalRoute} />;
  }

  // Guided tour context is resolved once per render so the HUD and lobby can
  // hide their one-time coach hints while the tour is covering the screen.
  const tutorialDevice: 'desktop' | 'touch' =
    settings.touchControls === 'mobile' ||
    (typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches)
      ? 'touch'
      : 'desktop';
  let tutorialContext: TutorialContext | null = null;
  if (settings.tutorialEnabled) {
    const manualVisible =
      (tutorialManualContext === 'lobby' &&
        screen === 'lobby' &&
        !showIntro &&
        !showOnboarding) ||
      (tutorialManualContext === 'game' && screen === 'playing');
    if (manualVisible && tutorialManualContext) {
      tutorialContext = tutorialManualContext;
    } else if (
      screen === 'lobby' &&
      !showIntro &&
      !showOnboarding &&
      !match &&
      !tutorialDismissedLobby
    ) {
      tutorialContext = 'lobby';
    } else if (
      screen === 'playing' &&
      !tutorialDismissedLobby &&
      !tutorialDismissedGame
    ) {
      tutorialContext = 'game';
    }
  }
  // The tour stays mounted while another panel covers it, so the current step
  // is preserved and resumes when the panel closes.
  const tutorialPaused =
    showSettings ||
    showMapDrawer ||
    showEndlessModal ||
    showIdentityModal ||
    showHandbook ||
    showHudEditor ||
    Boolean(briefing) ||
    Boolean(featureTip) ||
    Boolean(reportTarget) ||
    paused ||
    showRotateOverlay;
  const lobbyCoachHintsEnabled =
    settings.tutorialEnabled &&
    !showIntro &&
    !showOnboarding &&
    tutorialContext !== 'lobby';
  const gameCoachHintsEnabled =
    settings.tutorialEnabled && tutorialContext !== 'game';

  return (
    <div className="flex h-dvh w-screen items-center justify-center overflow-hidden bg-[#06070a]">
      <div className="landscape-stage relative overflow-hidden bg-[#0e1014]">
        <Suspense fallback={null}>
        {/* Dedicated Isolated WebGL2 Canvas Mount */}
        <div
          ref={canvasHostRef}
          className="absolute inset-0 h-full w-full"
          aria-label="3D Lantern Maze Viewport"
        />

        {screen === 'splash' && (
          <SplashLoadingScreen
            verifyResources={verifyCoreAppResources}
            onReady={() => setScreen('lobby')}
          />
        )}

        {screen === 'lobby' && showIntro && (
          <IntroScreen
            onContinue={() => {
              audioRef.current?.playUIClick();
              writeStoredFlag('labyrinth_intro_seen_v1', 'true');
              setShowIntro(false);
            }}
            onSkip={() => {
              audioRef.current?.playUIClick();
              writeStoredFlag('labyrinth_intro_seen_v1', 'true');
              setShowIntro(false);
            }}
          />
        )}

        {screen === 'lobby' && !showIntro && showOnboarding && (
          <OnboardingModal
            profile={profile}
            onComplete={(name, colorIndex, ageGroup, characterId) => {
              audioRef.current?.playUIClick();
              const res = updateProfileIdentity(profileRef.current, name, colorIndex, undefined, characterId);
              if (res.ok) {
                setProfile(res.profile);
              }
              handleUpdateSettings({
                ...settingsRef.current,
                displayName: res.ok ? res.profile.displayName : settingsRef.current.displayName,
                ageGroup,
              });
              if (ageGroup === 'under_13') {
                setQueueMode('campaign');
              }
              writeStoredFlag('labyrinth_onboarding_done_v1', 'true');
              recordTermsAcceptance(ageGroup);
              setShowOnboarding(false);
            }}
          />
        )}

        {screen === 'lobby' && (
          <div
            className="pointer-events-none absolute inset-0 z-10"
            onDragStart={handleLobbyDragStart}
            onPointerDownCapture={handleLobbyPointerDownCapture}
            onTouchMoveCapture={handleLobbyTouchMoveCapture}
          >
            <LobbyHub
              profile={profile}
              campaign={campaign}
              connected={connected}
              muted={settings.muted}
              selectedMaze={selectedMazeDef}
              rules={effectiveRules}
              queueMode={queueMode}
              match={match}
              localPlayerId={localPlayerId}
              isSearching={isSearching}
              errorMessage={lobbyError}
              noticeMessage={lobbyNotice}
              voiceStatus={voiceStatus}
              peerVoiceStates={peerVoiceStates}
              messages={visibleMessages}
              mutedChatPlayerIds={mutedChatPlayerIds}
              onToggleTextMute={toggleTextMute}
              onReportPlayer={(_id, name) => setReportTarget({ id: _id, name })}
              blockedPlayerIds={blockedPlayerIds}
              onToggleBlockPlayer={handleToggleBlockPlayer}
              onSelectMode={(m) => {
                audioRef.current?.playUIClick();
                setLobbyError(null);
                setQueueMode(m);
                if (m === 'campaign') {
                  const currentCampMaze =
                    MAZES.find((mz) => mz.order === campaignRef.current.currentLevelOrder) ??
                    MAZES[0];
                  if (!matchRef.current) {
                    setProceduralParams(null);
                    setProceduralMazeDef(null);
                    setSelectedMazeId(currentCampMaze.id);
                  }
                }
              }}
              onChangeRules={handleChangeRules}
              onOpenEndlessGenerator={() => {
                audioRef.current?.playUIClick();
                maybeShowFeatureTip('endless');
                setShowEndlessModal(true);
              }}
              onSelectDailyTrial={handleSelectDailyTrial}
              onSelectWeeklyTrial={handleSelectWeeklyTrial}
              weeklyStreak={weeklyStreak}
              inviteCode={inviteCode}
              onOpenMapDrawer={() => {
                audioRef.current?.playUIClick();
                setCollectionRefreshTick(Date.now());
                setShowMapDrawer(true);
              }}
              onEditProfile={() => {
                audioRef.current?.playUIClick();
                pendingActionRef.current = null;
                setShowIdentityModal(true);
              }}
              showCoachHints={lobbyCoachHintsEnabled}
              onOpenSettings={() => {
                audioRef.current?.playUIClick();
                setShowSettings(true);
              }}
              onToggleMute={handleToggleAudioMute}
              onRotateDiorama={(dx, dy) => engineRef.current?.rotateLobbyDiorama(dx, dy)}
              onResetDioramaView={() => engineRef.current?.resetLobbyDioramaView()}
              onCreateTeamCode={handleCreateTeamCode}
              onLaunchAction={handleLaunchAction}
              onJoinPrivateCode={handleJoinPrivateCode}
              onToggleReady={(ready) => {
                if (ready) requestAutoFullscreen();
                void networkRef.current?.setReady(ready);
              }}
              onKickPlayer={(playerId) => void handleKickPlayer(playerId)}
              onLeaveRoom={() => void handleLeaveToLobby()}
              onEnableMic={handleEnableMic}
              onDisableMic={handleDisableMic}
              onToggleVoiceMute={handleToggleVoiceMute}
              onToggleSpeaker={handleToggleSpeaker}
              onTogglePeerVoiceMute={handleTogglePeerVoiceMute}
              onTogglePeerAllAudioMute={handleTogglePeerAllAudioMute}
              onReconnectVoice={handleReconnectVoice}
              onResetVoiceSession={handleResetVoiceSession}
              onSendChat={(txt) => void handleSendChat(txt)}
              onSetVirtualJoystick={(x, y) => engineRef.current?.setVirtualJoystick(x, y)}
              onSetTouchSprint={(active) => engineRef.current?.setTouchSprint(active)}
              onJump={() => engineRef.current?.requestJump()}
              onLobbyDragStateChange={(active) => engineRef.current?.setActionKeysSuppressed(active)}
              hudLayout={settings.hudLayout}
              touchControlsMode={settings.touchControls}
              under13Restricted={settings.ageGroup === 'under_13'}
              onOpenHandbook={handleOpenHandbook}
            />
          </div>
        )}

        {screen === 'lobby' && showMapDrawer && (
          <MapSelectorDrawer
            mazes={collectionMazes}
            selectedMaze={selectedMazeDef}
            campaign={campaign}
            stars={stars}
            completedProceduralIds={proceduralCompletions}
            allUnlocked={Boolean(matchRef.current) || queueMode === 'private'}
            canEdit={canEditLobbyMap}
            onSelectMaze={handleSelectMazeFromDrawer}
            onOpenEndlessGenerator={() => {
              audioRef.current?.playUIClick();
              maybeShowFeatureTip('endless');
              setShowMapDrawer(false);
              setShowEndlessModal(true);
            }}
            onLaunchMaze={
              !match && queueMode === 'campaign'
                ? (maze) => {
                    setShowMapDrawer(false);
                    handleStartSoloRun(maze);
                  }
                : undefined
            }
            onClose={() => {
              audioRef.current?.playUIClick();
              setShowMapDrawer(false);
            }}
          />
        )}

        {screen === 'lobby' && showEndlessModal && (
          <EndlessGeneratorModal
            initialParams={proceduralParams}
            canLaunchSolo={!match && queueMode === 'campaign'}
            onSelectProcedural={handleSelectProcedural}
            onClose={() => {
              audioRef.current?.playUIClick();
              setShowEndlessModal(false);
            }}
          />
        )}

        {showHandbook && (
          <SurvivalHandbookModal
            lanternMode={lanternMode}
            lanternColor={settings.lanternColor}
            ambientVolume={settings.ambientVolume}
            footstepSound={settings.footstepSound}
            showCompass={settings.showCompass}
            rules={effectiveRules}
            micActive={voiceStatus.micStatus === 'active' && !voiceStatus.muted}
            speakerEnabled={voiceStatus.speakerEnabled}
            quickChatMacros={settings.quickChatMacros}
            touchControlsMode={settings.touchControls}
            unlockBadges={unlockBadges}
            onToggleLanternMode={handleToggleLanternMode}
            onSelectLanternColor={handleSelectLanternColor}
            onChangeAmbientVolume={handleChangeAmbientVolume}
            onSelectFootstepSound={handleSelectFootstepSound}
            onToggleShowCompass={handleToggleShowCompass}
            onChangeRules={handleChangeRules}
            onToggleMic={handleToggleVoiceMute}
            onToggleSpeaker={handleToggleSpeaker}
            onResetLanternSettings={handleResetLanternSettings}
            onResetAudioSettings={handleResetAudioSettings}
            onPlayPageTurn={() => audioRef.current?.playPageTurn()}
            onClose={handleCloseHandbook}
          />
        )}

        {screen === 'loadingMatch' && (
          <MatchLoadingScreen
            maze={loadingMaze}
            prepareResources={prepareMatchLaunchResources}
            onComplete={handleMatchLoadingComplete}
            onCancel={() => void handleLeaveToLobby()}
          />
        )}

        {screen === 'playing' && (
          <>
            <GameHUD
              maze={activeMazeSummary}
              isSolo={isSolo}
              elapsedMs={elapsedMs}
              getElapsedMs={getLiveElapsedMs}
              players={match?.players ?? []}
              maxPlayers={match?.maxPlayers}
              royale={Boolean(match?.rules.royale)}
              royaleDeadlineAt={royaleDeadlineAt}
              localPlayerId={localPlayerId}
              pointerLocked={pointerLocked}
              pointerLockFallback={pointerLockFallback}
              messages={visibleMessages}
              chatError={chatError}
              voiceStatus={voiceStatus}
              peerVoiceStates={peerVoiceStates}
              audioMuted={settings.muted}
              torchEnabled={torchEnabled}
              lanternMode={lanternMode}
              rules={effectiveRules}
              worldState={worldState}
              markerCharges={markerCharges}
              maxMarkerCharges={maxMarkerCharges}
              switchPrompt={switchPrompt}
              latestSplit={latestSplit}
              ghostTargetMs={ghostTargetMs}
              touchControlsMode={settings.touchControls}
              hudLayout={settings.hudLayout}
              paused={paused}
              showCompass={settings.showCompass}
              showFps={settings.showFps}
              fps={fps}
              isFullscreen={landscape.isFullscreen}
              isStandalone={landscape.isStandalone}
              fullscreenSupported={landscape.fullscreenSupported}
              calloutAlert={calloutAlert}
              hudNotice={hudNotice}
              getCameraYaw={getCameraYaw}
              onVirtualJoystick={handleVirtualJoystick}
              onTouchLook={handleTouchLook}
              onTouchSprint={handleTouchSprint}
              onJump={() => engineRef.current?.requestJump()}
              onToggleLanternMode={handleToggleLanternMode}
              onDeployMarker={handleDeployMarker}
              onEmote={handleEmote}
              onSendPing={handleSendPing}
              onActivateSwitch={handleActivateSwitch}
              onToggleFullscreen={handleToggleFullscreen}
              onRequestPointerLock={() => engineRef.current?.requestPointerLock()}
              onUnlockPointerForOverlay={() => engineRef.current?.unlockPointerForOverlay()}
              onOpenPause={() => {
                setPaused(true);
                engineRef.current?.setPaused(true);
              }}
              onToggleAudioMute={handleToggleAudioMute}
              onEnableMic={handleEnableMic}
              onDisableMic={handleDisableMic}
              onToggleVoiceMute={handleToggleVoiceMute}
              onToggleSpeaker={handleToggleSpeaker}
              onTogglePeerLocalMute={handleTogglePeerLocalMute}
              onReconnectVoice={handleReconnectVoice}
              onSendChat={(txt) => void handleSendChat(txt)}
              onSendCallout={(id) => void handleSendCallout(id)}
              onCalloutWheelOpenChange={handleCalloutWheelOpenChange}
              celebrating={celebrationSecondsLeft !== null}
              gateCountdown={gateCountdown}
              showCoachHints={gameCoachHintsEnabled}
              onOpenHandbook={handleOpenHandbook}
              spectating={spectate.active}
              spectateTargetName={spectate.targetName}
              onToggleSpectate={() => {
                if (spectate.active) engineRef.current?.stopSpectating();
                else engineRef.current?.startSpectating();
              }}
              onPrevSpectate={() => engineRef.current?.cycleSpectating(-1)}
              onNextSpectate={() => engineRef.current?.cycleSpectating(1)}
            />
          </>
        )}

        {screen === 'playing' &&
          celebrationSecondsLeft !== null &&
          victoryInfo && (
            <VictoryCelebrationBanner
              isSolo={victoryInfo.isSolo}
              elapsedMs={victoryInfo.elapsedMs}
              winnerName={victoryInfo.winnerName}
              players={match?.players ?? []}
              medal={victoryInfo.medal}
              onContinue={transitionCelebrationToVictory}
            />
          )}

        {screen === 'playing' && paused && (
          <PauseMenu
            isSolo={isSolo}
            onResume={handleResume}
            onRestartSolo={isSolo ? handleRestartSolo : undefined}
            onOpenSettings={() => setShowSettings(true)}
            onLeaveMatch={() => void handleLeaveToLobby()}
          />
        )}

        {screen === 'victory' && victoryInfo && (
          <VictoryScreen
            maze={victorySummary}
            isSolo={victoryInfo.isSolo}
            elapsedMs={victoryInfo.elapsedMs}
            winnerName={victoryInfo.winnerName}
            players={match?.players ?? []}
            royale={Boolean(match?.rules.royale)}
            isNewBest={victoryInfo.isNewBest}
            previousBestMs={victoryInfo.previousBestMs}
            medal={victoryInfo.medal}
            splits={victoryInfo.splits}
            recap={victoryInfo.recap}
            playerRecaps={victoryInfo.playerRecaps}
            firstWin={victoryInfo.firstWin}
            relicTotal={victoryInfo.relicTotal}
            relicCollected={victoryInfo.relicCollected}
            actionError={victoryActionError}
            isNewGhostPb={victoryInfo.isNewGhostPb}
            rivalStandings={victoryInfo.rivalStandings}
            campaignStats={campaignStats}
            roomCode={match?.roomCode}
            unlockedNextMazeName={victoryInfo.unlockedNextMazeName}
            hasNextLevel={Boolean(nextVictoryMaze)}
            nextMazeName={nextVictoryMaze?.name}
            onNextLevel={
              nextVictoryMaze
                ? () => {
                    // The victory screen is still mounted, so skip the lobby briefing.
                    handleStartSoloRun(nextVictoryMaze, { skipBriefing: true });
                  }
                : undefined
            }
            onPlayAgain={() => {
              if (victoryInfo.isSolo) {
                // The victory screen is still mounted, so a lobby briefing would
                // never render: restart straight into the run.
                handleStartSoloRun(victoryInfo.maze, { skipBriefing: true });
              } else {
                // Full cleanup (celebration, fireworks, voice, notices) so no
                // stale victory state leaks into the lobby.
                void handleLeaveToLobby();
              }
            }}
            onRematch={
              !victoryInfo.isSolo &&
              match?.status === 'completed' &&
              match.hostId === localPlayerId
                ? () => void handleRematch()
                : undefined
            }
            onReturnToSquadRoom={
              !victoryInfo.isSolo ? () => void handleReturnToSquadRoom() : undefined
            }
            onReturnToLobby={() => void handleLeaveToLobby()}
          />
        )}

        {tutorialContext && (
          <TutorialOverlay
            device={tutorialDevice}
            context={tutorialContext}
            paused={tutorialPaused}
            onClose={() => {
              audioRef.current?.playUIClick();
              markTutorialSeen();
              setTutorialManualContext(null);
              if (tutorialContext === 'game') setTutorialDismissedGame(true);
              else setTutorialDismissedLobby(true);
            }}
          />
        )}

        {featureTip && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={featureTip.title}
            className="absolute inset-0 z-[85] flex items-center justify-center bg-[#07090d]/80 p-4"
          >
            <div className="w-full max-w-sm rounded-2xl border border-[#d4a037]/40 bg-[#12151c] p-5 shadow-2xl">
              <h2 className="font-display text-lg font-bold text-[#f4c55b]">{featureTip.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-[#d2cec5]">{featureTip.text}</p>
              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  onClick={() => setFeatureTip(null)}
                  className="rounded-lg bg-[#d4a037] px-4 py-2 text-xs font-bold text-[#0e1014] hover:bg-[#e2b046]"
                >
                  Got it
                </button>
              </div>
            </div>
          </div>
        )}

        {reportTarget && (
          <PlayerReportModal
            playerName={reportTarget.name}
            roomCode={match?.roomCode}
            onSubmit={(reason) =>
              networkRef.current?.reportPlayer(reportTarget.id, reason) ??
              Promise.resolve({ ok: false, error: 'Not connected to multiplayer server.' })
            }
            onClose={() => setReportTarget(null)}
          />
        )}

        {showIdentityModal && (
          <PlayerIdentityModal
            profile={profile}
            campaign={campaign}
            canCancel={true}
            onSave={(name, colorIndex, characterId) => {
              const res = updateProfileIdentity(profileRef.current, name, colorIndex, undefined, characterId);
              if (res.ok) {
                setProfile(res.profile);
                handleUpdateSettings({ ...settingsRef.current, displayName: res.profile.displayName });
                // Teammates read names from the server roster, so push the change
                // while the room is still waiting. Mid-run renames wait for the next room.
                if (matchRef.current?.status === 'waiting') {
                  void networkRef.current?.updateIdentity(name, colorIndex, characterId).then((ack) => {
                    if (!ack.ok) {
                      setHudNotice(ack.error ?? 'Could not update your name in the squad room.');
                    }
                  });
                }
              }
              setShowIdentityModal(false);
              const next = pendingActionRef.current;
              pendingActionRef.current = null;
              next?.();
            }}
            onResetStats={() => {
              const resetProf = resetProfileStats(profileRef.current);
              const resetCamp = resetCampaignProgress();
              // Ghost traces are a separate PB store: reset them too, or the
              // old ghost keeps racing after "Reset Local Progress".
              resetGhostTraces();
              setGhostTargetMs(null);
              setProfile(resetProf);
              setCampaign(resetCamp);
              setStars(resetStars());
              if (!matchRef.current) {
                setSelectedMazeId(MAZES[0].id);
              }
            }}
            onCancel={() => {
              pendingActionRef.current = null;
              setShowIdentityModal(false);
            }}
          />
        )}

        {showSettings && (
          <SettingsScreen
            settings={settings}
            isPlaying={screen === 'playing' && !paused}
            onUpdate={handleUpdateSettings}
            onTestMasterVolume={() => audioRef.current?.playMasterTestChime()}
            onOpenHudEditor={() => {
              audioRef.current?.playUIClick();
              setShowSettings(false);
              setShowHudEditor(true);
            }}
            onReplayTutorial={() => {
              audioRef.current?.playUIClick();
              setTutorialDismissedLobby(false);
              setTutorialDismissedGame(false);
              setTutorialManualContext(screen === 'playing' ? 'game' : 'lobby');
              setShowSettings(false);
            }}
            onClose={() => setShowSettings(false)}
            backupProfile={profile}
            backupCampaign={campaign}
            backupStars={stars}
            unlockBadges={unlockBadges}
            blockedPlayers={blockedPlayers}
            onUnblockPlayer={handleUnblockPlayer}
            onClearBlockedPlayers={handleClearBlockedPlayers}
            onRestoreBackup={(restored) => {
              // Persist first, then mirror into React state and the 3D engine.
              saveProfile(restored.profile);
              saveCampaignProgress(restored.campaign);
              // Older backups have no stars section; leave local stars alone then.
              if (restored.hadStars) {
                saveStars(restored.stars);
                setStars(restored.stars);
              }
              setProfile(restored.profile);
              setCampaign(restored.campaign);
              // Older backups have no weekly section; leave the local streak alone then.
              if (restored.weeklyChallenge) {
                saveWeeklyChallenge(restored.weeklyChallenge);
                setWeeklyStreak(restored.weeklyChallenge.streak);
              }
              // A restored profile replaces the personal bests, so the old
              // ghost trace must not keep racing against the new progress.
              resetGhostTraces();
              setGhostTargetMs(null);
              handleUpdateSettings(restored.settings);
              setSelectedMazeId((prev) =>
                MAZES.find((m) => m.order === restored.campaign.currentLevelOrder)?.id ?? prev,
              );
            }}
          />
        )}

        {showHudEditor && (
          <HudLayoutEditor
            initialLayout={settings.hudLayout}
            onSave={(nextLayout) => {
              audioRef.current?.playUIClick();
              handleUpdateSettings({ ...settingsRef.current, hudLayout: nextLayout });
              setShowHudEditor(false);
              setShowSettings(true);
            }}
            onCancel={() => {
              audioRef.current?.playUIClick();
              setShowHudEditor(false);
              setShowSettings(true);
            }}
          />
        )}

        {(connectionError || webglLost) && (
          <ConnectionErrorScreen
            title={webglLost ? 'Graphics Context Interrupted' : connectionError!.title}
            message={
              webglLost
                ? 'The browser temporarily suspended the WebGL2 3D context. Reload or return to the lobby to restore rendering.'
                : connectionError!.message
            }
            onRetry={() => {
              if (webglLost) {
                window.location.reload();
                return;
              }
              setConnectionError(null);
              networkRef.current?.connect(callbacksRef.current());
            }}
            onReturnHome={() => void handleLeaveToLobby()}
          />
        )}

        {briefing && (briefing.mode === 'solo' ? screen === 'lobby' : screen === 'playing') && (
          <MazeBriefingModal
            mode={briefing.mode}
            briefing={buildMazeBriefing(briefing.maze, {
              mode: briefing.mode,
              rules: {
                ghost: briefing.rules.ghostEnabled,
                marble: briefing.rules.relicHunt && (briefing.maze.relics?.length ?? 0) > 0,
                royale: briefing.rules.royale,
              },
              hasBestRun: Boolean(loadGhostTrace(briefing.maze.id, briefing.rules.relicHunt)),
              touch: tutorialDevice === 'touch',
            })}
            autoCloseMs={briefing.mode === 'squad' ? 12000 : undefined}
            onStart={() => {
              if (briefing.mode === 'solo') beginSoloRun(briefing.maze, briefing.rules);
              else {
                setBriefing(null);
                engineRef.current?.requestPointerLock();
              }
            }}
            onCancel={briefing.mode === 'solo' ? () => setBriefing(null) : undefined}
          />
        )}

        {showRotateOverlay && (
          <RotateLandscapeOverlay
            isPlaying={screen === 'playing'}
            fullscreenSupported={landscape.fullscreenSupported}
            onLockLandscape={() => void enterLandscapeFullscreen()}
          />
        )}

        {(updateAvailable || updatedNotice) && (
          <div className="pointer-events-none absolute bottom-3 right-3 z-[120] flex max-w-[calc(100%-1.5rem)] flex-col items-end gap-2">
            {updateAvailable && !updateAutoApplySafe && (
              <div
                role="status"
                aria-live="polite"
                className="pointer-events-auto flex items-center gap-2 rounded-xl border border-[#d4a037]/50 bg-[#0e1014]/95 px-3 py-2 text-xs text-[#f2ece1] shadow-2xl"
              >
                <span>New update ready</span>
                <button
                  type="button"
                  onClick={() => {
                    audioRef.current?.playUIClick();
                    const midRun =
                      screenRef.current === 'playing' || screenRef.current === 'loadingMatch';
                    if (
                      midRun &&
                      !window.confirm(
                        'Refreshing now leaves the current run. Refresh anyway?',
                      )
                    ) {
                      return;
                    }
                    void applyAppUpdate();
                  }}
                  className="rounded-lg bg-[#d4a037] px-2.5 py-1 text-[11px] font-bold text-[#0e1014] hover:bg-[#e2b046]"
                >
                  Refresh
                </button>
              </div>
            )}
            {updatedNotice && (
              <div
                role="status"
                aria-live="polite"
                className="pointer-events-none rounded-xl border border-[#d4a037]/40 bg-[#0e1014]/95 px-3 py-2 text-xs font-semibold text-[#f4c55b] shadow-xl"
              >
                {updatedNotice}
              </div>
            )}
          </div>
        )}
        </Suspense>
      </div>
    </div>
  );
}
