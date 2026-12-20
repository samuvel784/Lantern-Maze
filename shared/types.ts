export type MazeDifficulty = 'Easy' | 'Medium' | 'Hard' | 'Expert' | 'Nightmare';

export type CellType = 0 | 1 | 2 | 3; // 0 = corridor, 1 = wall, 2 = checkpoint brazier, 3 = exit

export type MaterialThemeId =
  | 'limestone'
  | 'sandstone'
  | 'basalt'
  | 'obsidian'
  | 'concrete'
  | 'steel'
  | 'rusted_steel'
  | 'wood'
  | 'tree_bark'
  | 'hedge_foliage'
  | 'ice'
  | 'wet_stone'
  | 'futuristic_metal';

export type WeatherType =
  | 'clear'
  | 'light_mist'
  | 'heavy_fog'
  | 'rain'
  | 'snow'
  | 'dust'
  | 'ash'
  | 'storm';

export type AmbientSoundProfile =
  | 'ruins_wind'
  | 'temple_hum'
  | 'catacombs_drip'
  | 'forest_rain'
  | 'foundry_machinery'
  | 'bunker_vent'
  | 'timber_storm'
  | 'desert_gale'
  | 'glacier_wind'
  | 'sewer_flow'
  | 'volcanic_rumble'
  | 'facility_pulse';

export interface GridCoord {
  x: number;
  z: number;
}

export interface MazeEnvironmentConfig {
  fogColor: string;
  fogDensity: number;
  ambientIntensity: number;
  torchColor: string;
  exitColor: string;
  skyColor: string;
  accentColor: string;
}

export interface MazeLightingProfile {
  hemisphereSkyColor: string;
  hemisphereGroundColor: string;
  directionalColor: string;
  directionalIntensity: number;
  localLightColor: string;
  emissiveAccentColor: string;
  emissiveIntensity: number;
}

export interface MazeDifficultyMetrics {
  shortestPathSteps: number;
  intersections: number;
  deadEnds: number;
  alternateRoutes: number;
  decisionPoints: number;
  corridorCells: number;
}

export type TimeOfDayPreset =
  | 'random'
  | 'preset'
  | 'dawn'
  | 'morning'
  | 'midday'
  | 'afternoon'
  | 'sunset'
  | 'night';

export type WeatherOverride = 'random' | 'preset' | WeatherType;

export type LanternMode = 'wide' | 'spot';

export type MedalTier = 'gold' | 'silver' | 'bronze' | 'none';

export type ProceduralSizePreset = 'compact' | 'standard' | 'grand';

export interface ProceduralMazeParams {
  seed: string;
  difficulty: MazeDifficulty;
  size: ProceduralSizePreset;
  materialTheme: MaterialThemeId;
  weather?: WeatherType;
  isDaily?: boolean;
  dailyDateKey?: string;
  /** Weekly community challenge: same seed and rules for everyone that ISO week. */
  isWeekly?: boolean;
  weeklyWeekKey?: string;
}

/** Post-finish recap: only the cells the player actually explored. Packed as x*1000+z. */
export interface RunRecap {
  width: number;
  height: number;
  explored: number[];
}

export interface MazeRuleConfig {
  relicHunt: boolean;
  timeOfDay: TimeOfDayPreset;
  weatherOverride: WeatherOverride;
  ghostEnabled: boolean;
  /** Maze Royale: up to 4 players race the same maze; first to escape wins, the rest are ranked. */
  royale: boolean;
}

export interface RelicDefinition {
  id: string;
  label: string;
  coord: GridCoord;
  color: string;
}

export interface PlateOrSwitchDefinition {
  id: string;
  kind: 'plate' | 'switch';
  coord: GridCoord;
  targetGateId: string;
  coopPair?: boolean;
  latchSeconds?: number;
  label: string;
}

export interface MazeGateDefinition {
  id: string;
  kind: 'relic_exit' | 'plate_shortcut';
  coord: GridCoord;
  label: string;
  requiredRelics?: number;
}

export interface ParTimesMs {
  gold: number;
  silver: number;
  bronze: number;
}

export type StoryTier = 'easy' | 'medium' | 'hard' | 'expert';
export type MazeStyleId = 'handcrafted' | 'classic' | 'bushy' | 'braid' | 'rings' | 'rooms' | 'cave';
export type MazeObjectiveId = 'escape' | 'center_out' | 'core_run';

/** Fixed rules for a campaign (story) level. Each tier turns on more features. */
export interface StoryLevelInfo {
  level: number;
  chapter: number;
  tier: StoryTier;
  objective: MazeObjectiveId;
  style: MazeStyleId;
  /** ghost: race your best run. marble: collect the hidden marbles. royale: race rival runners. */
  rules: { ghost: boolean; marble: boolean; royale: boolean };
}

export interface MazeDefinition {
  id: string;
  order: number;
  name: string;
  description: string;
  region: string;
  difficulty: MazeDifficulty;
  width: number;
  height: number;
  cellSize: number;
  wallHeight: number;
  layout: number[][];
  entranceGate: GridCoord;
  exitGate: GridCoord;
  spawns: GridCoord[];
  exit: GridCoord;
  checkpoints?: GridCoord[];
  materialTheme: MaterialThemeId;
  floorTheme: MaterialThemeId;
  ceilingTheme: MaterialThemeId;
  weather: WeatherType;
  /** Optional authored fixed sky. When absent a stable per-maze value is derived. */
  timeOfDay?: TimeOfDayPreset;
  ambientProfile: AmbientSoundProfile;
  lightingProfile: MazeLightingProfile;
  environment: MazeEnvironmentConfig;
  metrics?: MazeDifficultyMetrics;
  isProcedural?: boolean;
  seed?: string;
  isDaily?: boolean;
  dailyDateKey?: string;
  relics?: RelicDefinition[];
  plates?: PlateOrSwitchDefinition[];
  gates?: MazeGateDefinition[];
  parTimesMs?: ParTimesMs;
  /** Set for the 30 campaign levels. */
  story?: StoryLevelInfo;
}

export interface MazeSummary {
  id: string;
  order: number;
  name: string;
  description: string;
  region: string;
  difficulty: MazeDifficulty;
  width: number;
  height: number;
  maxPlayers: number;
  entranceGate: GridCoord;
  exitGate: GridCoord;
  materialTheme: MaterialThemeId;
  weather: WeatherType;
  metrics?: MazeDifficultyMetrics;
  parTimesMs?: ParTimesMs;
  relicCount?: number;
  story?: StoryLevelInfo;
  isProcedural?: boolean;
}

export type MatchMode = 'private' | 'solo';
export type MatchStatus = 'waiting' | 'playing' | 'completed';
export type GraphicsQuality = 'low' | 'medium' | 'high';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface TrailMarkerItem {
  id: string;
  ownerId: string;
  ownerName: string;
  colorIndex: number;
  kind: 'flare' | 'chalk';
  position: Vec3;
  normal: Vec3;
  createdAt: number;
  expiresAt: number;
}

export interface WorldPingItem {
  id: string;
  ownerId: string;
  ownerName: string;
  colorIndex: number;
  position: Vec3;
  normal: Vec3;
  label: string;
  targetKind: 'wall' | 'floor' | 'relic' | 'gate' | 'exit';
  createdAt: number;
  expiresAt: number;
}

export interface MatchWorldState {
  collectedRelicIds: string[];
  relicCollectors: Record<string, string>;
  activePlateIds: string[];
  activeSwitchIds: string[];
  openGateIds: string[];
  exitUnlocked: boolean;
  markers: TrailMarkerItem[];
  pings: WorldPingItem[];
}

export interface SplitTelemetryItem {
  id: string;
  label: string;
  kind: 'relic' | 'checkpoint' | 'exit';
  timeMs: number;
  deltaMs?: number;
}

export interface GhostSample {
  t: number;
  x: number;
  z: number;
  yaw: number;
  moving?: boolean;
  sprinting?: boolean;
}

export interface GhostTrace {
  key: string;
  mazeId: string;
  bestTimeMs: number;
  medal: MedalTier;
  updatedAt: number;
  splits?: Record<string, number>;
  samples: GhostSample[];
}

export interface PlayerState {
  id: string;
  displayName: string;
  colorIndex: number;
  /** Which character model this player uses (see shared/characters.ts). */
  characterId?: string;
  /**
   * Random device-generated local profile id (for example EXP-1A2B3C4D).
   * Used on the client to apply its persistent block list; it is not an account.
   */
  profileId?: string;
  spawnIndex: number;
  position: Vec3;
  yaw: number;
  pitch: number;
  moving: boolean;
  sprinting: boolean;
  ready: boolean;
  connected: boolean;
  reachedExit: boolean;
  exitTimeMs?: number;
  /** 1-based finishing position (set when the player escapes). */
  placement?: number;
}

export interface MatchRoomSnapshot {
  matchId: string;
  roomCode?: string;
  mazeId: string;
  mode: 'private';
  status: MatchStatus;
  hostId: string;
  maxPlayers: number;
  players: PlayerState[];
  createdAt: number;
  /** Server epoch ms when the starting gate fully opens. */
  startedAt?: number;
  /**
   * Server epoch ms when the run clock actually started: the first player
   * entered the maze. Separate from `startedAt`, which is only the gate opening.
   */
  runStartedAt?: number;
  completedAt?: number;
  winnerId?: string;
  winnerName?: string;
  proceduralParams?: ProceduralMazeParams;
  mazeDefinition?: MazeDefinition;
  rules: MazeRuleConfig;
  worldState?: MatchWorldState;
  /** Maze Royale: milliseconds left (at the time this snapshot was made) before unfinished players are DNF. */
  finishInMs?: number;
  /** Set once every connected player is inside and the starting gate has shut behind them. */
  startGateClosedAt?: number;
}

export interface ChatMessage {
  id: string;
  matchId: string;
  senderId: string;
  senderName: string;
  senderColorIndex: number;
  text: string;
  timestamp: number;
  isCallout?: boolean;
}

export type QuickCalloutId =
  | 'follow_me'
  | 'found_exit'
  | 'look_here'
  | 'dead_end'
  | 'need_help'
  | 'wait_up';

export interface QuickCalloutEvent {
  id: string;
  matchId: string;
  senderId: string;
  senderName: string;
  senderColorIndex: number;
  calloutId: QuickCalloutId;
  label: string;
  position: Vec3;
  timestamp: number;
}

export interface ActionAck<T = undefined> {
  ok: boolean;
  error?: string;
  code?: string;
  data?: T;
}

export type PlayerReportStatus = 'open' | 'reviewed' | 'actioned' | 'dismissed';

/** Returned to the reporter after a report is saved. Deliberately contains no moderator data. */
export interface PlayerReportReceipt {
  reportId: string;
  createdAt: number;
  expiresAt: number;
}

/** One stored player report. Contains no IP addresses, socket ids, chat history or voice audio. */
export interface PlayerReportRecord {
  id: string;
  createdAt: number;
  updatedAt: number;
  expiresAt: number;
  status: PlayerReportStatus;
  reason: string;
  matchId: string;
  roomCode?: string;
  reporter: {
    profileId?: string;
    displayName: string;
  };
  target: {
    profileId?: string;
    displayName: string;
  };
  reviewedAt?: number;
  moderatorNote?: string;
}

export interface ClientToServerEvents {
  'lobby:createPrivate': (
    payload: {
      mazeId: string;
      displayName: string;
      colorIndex?: number;
      characterId?: string;
      proceduralParams?: ProceduralMazeParams;
      rules?: Partial<MazeRuleConfig>;
      /** Opaque per-tab session id used to reclaim this seat after a reconnect or refresh. */
      clientSessionId?: string;
      /** Random local profile id (EXP-XXXXXXXX), used for persistent client-side blocks and reports. */
      profileId?: string;
    },
    ack: (res: ActionAck<MatchRoomSnapshot>) => void,
  ) => void;
  'lobby:joinPrivate': (
    payload: {
      roomCode: string;
      displayName: string;
      colorIndex?: number;
      characterId?: string;
      clientSessionId?: string;
      profileId?: string;
    },
    ack: (res: ActionAck<MatchRoomSnapshot>) => void,
  ) => void;
  'lobby:rejoin': (
    payload: { roomCode: string; clientSessionId: string },
    ack: (res: ActionAck<MatchRoomSnapshot>) => void,
  ) => void;
  'lobby:selectMaze': (
    payload: { mazeId: string; proceduralParams?: ProceduralMazeParams | null },
    ack?: (res: ActionAck<MatchRoomSnapshot>) => void,
  ) => void;
  'lobby:updateConfig': (
    payload: {
      mazeId?: string;
      proceduralParams?: ProceduralMazeParams | null;
      rules?: Partial<MazeRuleConfig>;
    },
    ack?: (res: ActionAck<MatchRoomSnapshot>) => void,
  ) => void;
  'lobby:setReady': (
    payload: { ready: boolean },
    ack?: (res: ActionAck) => void,
  ) => void;
  'lobby:startMatch': (ack?: (res: ActionAck) => void) => void;
  'lobby:rematch': (ack?: (res: ActionAck) => void) => void;
  'lobby:returnToRoom': (ack?: (res: ActionAck) => void) => void;
  'lobby:updateIdentity': (
    payload: { displayName: string; colorIndex?: number; characterId?: string },
    ack?: (res: ActionAck<MatchRoomSnapshot>) => void,
  ) => void;
  'lobby:kickPlayer': (
    payload: { targetPlayerId: string },
    ack?: (res: ActionAck<MatchRoomSnapshot>) => void,
  ) => void;
  'lobby:leaveMatch': (ack?: (res: ActionAck) => void) => void;
  'player:move': (payload: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    moving: boolean;
    sprinting: boolean;
    seq: number;
  }) => void;
  'world:placeMarker': (
    payload: { kind: 'flare' | 'chalk'; position: Vec3; normal: Vec3 },
    ack?: (res: ActionAck<TrailMarkerItem>) => void,
  ) => void;
  'world:sendPing': (
    payload: {
      position: Vec3;
      normal: Vec3;
      label: string;
      targetKind: WorldPingItem['targetKind'];
    },
    ack?: (res: ActionAck<WorldPingItem>) => void,
  ) => void;
  'world:activateSwitch': (
    payload: { switchId: string },
    ack?: (res: ActionAck<MatchWorldState>) => void,
  ) => void;
  'chat:send': (
    payload: { text: string },
    ack?: (res: ActionAck<ChatMessage>) => void,
  ) => void;
  'emote:send': (payload: { kind: string }) => void;
  'callout:send': (
    payload: { calloutId: QuickCalloutId },
    ack?: (res: ActionAck<QuickCalloutEvent>) => void,
  ) => void;
  'moderation:reportPlayer': (
    payload: { targetPlayerId: string; reason?: string },
    ack: (res: ActionAck<PlayerReportReceipt>) => void,
  ) => void;
  'webrtc:offer': (payload: { targetId: string; sdp: RTCSessionDescriptionInit }) => void;
  'webrtc:answer': (payload: { targetId: string; sdp: RTCSessionDescriptionInit }) => void;
  'webrtc:ice': (payload: { targetId: string; candidate: RTCIceCandidateInit }) => void;
  'webrtc:voiceState': (payload: {
    micEnabled: boolean;
    muted: boolean;
    speakerEnabled?: boolean;
  }) => void;
}

export interface ServerToClientEvents {
  'match:state': (snapshot: MatchRoomSnapshot) => void;
  'match:started': (snapshot: MatchRoomSnapshot) => void;
  'match:worldState': (worldState: MatchWorldState) => void;
  'match:markerPlaced': (marker: TrailMarkerItem) => void;
  'match:ping': (ping: WorldPingItem) => void;
  'match:playerMoved': (payload: {
    playerId: string;
    position: Vec3;
    yaw: number;
    pitch: number;
    moving: boolean;
    sprinting: boolean;
  }) => void;
  'match:playerExited': (payload: {
    playerId: string;
    displayName: string;
    elapsedMs: number;
  }) => void;
  'match:victory': (snapshot: MatchRoomSnapshot) => void;
  'match:closed': (payload: { reason: string }) => void;
  'lobby:kicked': (payload: { matchId: string; reason: string }) => void;
  'lobby:notice': (payload: { matchId: string; text: string }) => void;
  'match:callout': (callout: QuickCalloutEvent) => void;
  'chat:message': (message: ChatMessage) => void;
  'emote:played': (payload: { playerId: string; kind: string }) => void;
  'webrtc:offer': (payload: { fromId: string; sdp: RTCSessionDescriptionInit }) => void;
  'webrtc:answer': (payload: { fromId: string; sdp: RTCSessionDescriptionInit }) => void;
  'webrtc:ice': (payload: { fromId: string; candidate: RTCIceCandidateInit }) => void;
  'webrtc:peerVoiceState': (payload: {
    playerId: string;
    micEnabled: boolean;
    muted: boolean;
    speakerEnabled?: boolean;
  }) => void;
}

