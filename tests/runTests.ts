import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { MiniIO } from '../server/runtime/MiniIO.ts';
import { attachNodeWebSocketServer } from '../server/runtime/nodeWsAdapter.ts';
import { GameSocket } from '../src/multiplayer/GameSocket.ts';
import {
  PLAYER_EYE_HEIGHT,
  PLAYER_RADIUS,
  countWallObstructions,
  getExitBoardObstacle,
  getExitPlazaBounds,
  getLobbyPlazaBounds,
  getStartBoardObstacle,
  gridToWorld,
  isAtExit,
  isInExitAlcove,
  isInStartingCourtyard,
  isInsideExitPlaza,
  isInsideLobbyPlaza,
  isWallTile,
  resolveCameraObstruction,
  resolveLobbyCollision,
  resolveMazeCollision,
  resolveStartPlazaCollision,
} from '../shared/collision.ts';
import { CELEBRATION_DURATION_SECONDS, MATCH_AUTO_RETURN_MS } from '../shared/celebration.ts';
import { CATALOG_MAZES, HERITAGE_MAZES, MAZES, getMazeById } from '../shared/mazeData/index.ts';
import {
  DEFAULT_MAZE_RULES,
  GATE_INTRO_MS,
  RANDOM_TIME_OF_DAY_OPTIONS,
  buildClosedGateCoordSet,
  createInitialWorldState,
  evaluateMedal,
  getGatesForRendering,
  getMazeFixedTimeOfDay,
  getRelicsForRendering,
  resolveAtmosphere,
} from '../shared/mazeMechanics.ts';
import {
  generateProceduralMaze,
  getDailyMazeParams,
  getWeeklyMazeParams,
} from '../shared/proceduralMaze.ts';
import { validateMazeCatalog, validateMazeDefinition } from '../shared/mazeValidator.ts';
import type {
  ChatMessage,
  ClientToServerEvents,
  MatchRoomSnapshot,
  MatchWorldState,
  MazeDefinition,
  QuickCalloutEvent,
  ServerToClientEvents,
  TrailMarkerItem,
  WorldPingItem,
} from '../shared/types.ts';
import {
  sanitizeChatMessage,
  sanitizeDisplayName,
  sanitizeProfileId,
  sanitizeRoomCode,
} from '../shared/validation.ts';
import {
  InMemoryReportStorage,
  MAX_STORED_REPORTS,
  REPORT_RETENTION_MS,
  ReportService,
  sanitizeReportReason,
} from '../server/moderation/ReportStore.ts';
import { verifyAdminAuthorization } from '../server/moderation/adminAuth.ts';
import {
  addBlockedPlayer,
  blockedEntryKey,
  getBlockedPlayerIds,
  isBlockedPlayer,
  loadBlockedPlayers,
  removeBlockedPlayer,
  removeBlockedPlayerForTarget,
  saveBlockedPlayers,
} from '../src/storage/BlockStorage.ts';
import { filterWorldStateForBlockedPlayers } from '../src/utils/blockedContent.ts';
import {
  MatchManager,
  MAX_PLAYERS_PER_MATCH,
  sanitizeClientSessionId,
  sanitizeProceduralParams,
} from '../server/matches/MatchManager.ts';
import { getSpawnWorldPosition } from '../shared/spawns.ts';
import { CHARACTER_IDS, isEmoteKind, sanitizeCharacterId } from '../shared/characters.ts';
import { hasAcceptedCurrentTerms, recordTermsAcceptance } from '../src/storage/TermsStorage.ts';
import {
  COACH_HINT_SEEN_KEYS,
  TUTORIAL_SEEN_KEY,
  consumeReturningPlayerHintState,
  hasSeenCoachHint,
  hasSeenTutorial,
  markCoachHintSeen,
  markTutorialSeen,
} from '../src/storage/HintStorage.ts';
import {
  consumeJustUpdatedBuild,
  isUpdateAvailable,
  parseBuildId,
} from '../src/utils/appUpdate.ts';
import {
  CONTACT_URL,
  DEVELOPER_NAME,
  GAME_VERSION,
  INITIAL_RELEASE_DATE_ISO,
  LEGAL_DOCS,
  RELEASE_DATE_ISO,
  RELEASES,
  SHORT_DESCRIPTION,
  TERMS_VERSION,
  WEBSITE_URL,
} from '../src/legal/legalContent.ts';import { OPEN_SOURCE_NOTICES } from '../src/legal/openSourceNotices.ts';
import { worldToGrid } from '../shared/collision.ts';
import { ROYALE_FINISH_WINDOW_MS, ROYALE_MAX_PLAYERS } from '../shared/mazeMechanics.ts';
import { registerSocketHandlers } from '../server/networking/socketHandlers.ts';
import {
  SlidingWindowRateLimiter,
  sanitizeIceCandidate,
  sanitizeSessionDescription,
} from '../server/validation/inputValidation.ts';
import {
  AudioManager,
  FIREWORKS_MASTER_GAIN,
  FIREWORKS_SOUND_DURATION_MS,
  FIREWORKS_SOUND_SCHEDULE,
  LOBBY_MUSIC_URL,
  MUSIC_TRACK_URL,
  VICTORY_MUSIC_URL,
  getFireworksSoundWindowMs,
  getMusicTrackUrl,
  isGeneratedScoreScene,
  isMusicTrackScene,
  type SpatialSoundOptions,
  type SurfaceType,
} from '../src/audio/AudioManager.ts';
import {
  JUMP_HEIGHT,
  JUMP_VELOCITY,
  createJumpState,
  queueJump,
  resetJumpState,
  stepJump,
} from '../shared/jumpPhysics.ts';
import { generateAmbientSceneryLayout } from '../src/rendering/AmbientScenery.ts';
import {
  STUN_ONLY_ICE_SERVERS,
  WebRTCManager,
  computeSpatialVoiceAttenuation,
} from '../src/communication/WebRTCManager.ts';
import type { NetworkClient } from '../src/multiplayer/NetworkClient.ts';
import {
  getCampaignStats,
  isCampaignMapUnlocked,
  loadCampaignProgress,
  recordCampaignCompletion,
  resetCampaignProgress,
} from '../src/storage/CampaignStorage.ts';
import {
  loadProfile,
  recordProfileMatchCompletion,
  resetProfileStats,
  updateProfileIdentity,
  type StorageLike,
} from '../src/storage/ProfileStorage.ts';

import {
  buildGhostKey,
  decodeGhostChallenge,
  encodeGhostChallenge,
  loadGhostTrace,
  loadSpawnGhostTrace,
  resetGhostTraces,
  sampleGhostAtTime,
  saveChallengeGhostTrace,
  saveGhostTraceIfPersonalBest,
} from '../src/storage/GhostStorage.ts';
import {
  EMPTY_WEEKLY_RECORD,
  applyWeeklyCompletion,
  isPreviousIsoWeek,
  loadProceduralCompletions,
  loadWeeklyChallenge,
  recordProceduralCompletion,
  saveWeeklyChallenge,
  type WeeklyChallengeRecord,
} from '../src/storage/ChallengeStorage.ts';
import { computeUnlocks } from '../src/storage/UnlockStorage.ts';
import { mazeOrderLabel, mazeRunLabel } from '../src/utils/mazeLabel.ts';
import { buildInviteUrl, normalizeRoomCode } from '../src/utils/invite.ts';
import {
  MAP_COLLECTION_TABS,
  getMapCollection,
  type MapCollectionTab,
} from '../src/utils/mapCollections.ts';
import {
  AUDIO_DEFAULT_VALUES,
  DEFAULT_HUD_LAYOUT,
  HUD_CONTROL_IDS,
  HUD_CONTROL_META,
  sanitizeHudLayout,
  DEFAULT_QUICK_CHAT_MACROS,
  DEFAULT_SETTINGS,
  FOOTSTEP_SOUND_OPTIONS,
  LANTERN_COLOR_PRESETS,
  LANTERN_DEFAULT_VALUES,
  QUICK_CHAT_PHRASE_OPTIONS,
  SETTINGS_STORAGE_KEY,
  SOUND_PRESETS,
  formatMacroKeyLabel,
  getFootstepSoundOption,
  getLanternColorPreset,
  isReservedGameKeyCode,
  isSupportedMacroKeyCode,
  sanitizeFootstepSound,
  sanitizeLanternColor,
  sanitizeQuickChatMacros,
} from '../src/storage/SettingsStorage.ts';
import {
  buildMazeBriefing,
  buildStartBoardText,
  getStartBoardText,
  LOBBY_WELCOME_BOARD_TEXT,
} from '../shared/storyLevels.ts';
import { hasProfanity, maskProfanity } from '../shared/profanity.ts';
import { buildPlayerReport } from '../src/ui/reportText.ts';
import {
  MAX_BACKUP_CHARS,
  createBackup,
  encodeBackupCode,
  importBackup,
  parseBackupInput,
  restoreBackup,
  serializeBackup,
} from '../src/storage/BackupStorage.ts';
import { loadSettings } from '../src/storage/SettingsStorage.ts';
import {
  QUICK_REF_CONTROL_GROUPS,
  matchesQuickRefQuery,
  popPageHistory,
  pushPageHistory,
  splitTextBySearchTokens,
} from '../src/ui/handbookQuickRef.ts';
import {
  FOOTPRINT_LIFETIME_SEC,
  MAX_FOOTPRINTS,
} from '../src/game/FootprintTrail.ts';
import {
  quickRefBadgeClass,
  renderQuickRefHighlightedText,
} from '../src/ui/handbook/handbookRender.tsx';
import {
  STAR_STORAGE_KEY,
  activeRelicTotalForMaze,
  loadStars,
  maxStarsForMaze,
  maxStarsForMazeDefinition,
  recordStars,
  resetStars,
  sanitizeStarMap,
  starCountForRun,
  starsForMaze,
  totalStars,
} from '../src/storage/StarStorage.ts';
import {
  getLanternColorRequirement,
  getUnlockedLanternColors,
  isLanternColorUnlocked,
  sanitizeEquippedLanternColor,
} from '../src/storage/UnlockStorage.ts';
import {
  HAPTIC_PATTERNS,
  HapticsController,
} from '../src/utils/haptics.ts';
import {
  ScreenWakeLockController,
  type WakeLockDocumentLike,
  type WakeLockLike,
  type WakeLockSentinelLike,
} from '../src/utils/wakeLock.ts';
import {
  DEFAULT_LANGUAGE,
  ENGLISH_STRINGS,
  SUPPORTED_LANGUAGES,
  TAMIL_STRINGS,
  getLanguage,
  sanitizeLanguage,
  setLanguage,
  t,
  translate,
} from '../src/i18n/index.ts';
import { TAMIL_HERITAGE_FACTS } from '../src/ui/handbook/HandbookPage7.tsx';

let passed = 0;
let failed = 0;

function createMemoryStorage(): Storage & StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    get length() {
      return store.size;
    },
    clear: () => {
      store.clear();
    },
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  };
}

async function test(name: string, fn: () => void | Promise<void>): Promise<void> {
  try {
    await fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed++;
    console.error(`FAIL: ${name}`);
    console.error(err);
  }
}

async function run(): Promise<void> {
  // 1. 30-level catalog integrity & strict BFS reachability/metrics validation
  await test('All 30 story mazes load cleanly with unique orders, valid BFS metrics, and tiered rules', () => {
    assert.equal(MAZES.length, 30, 'Expected exactly 30 story levels');
    const orders = MAZES.map((m) => m.order);
    assert.deepEqual(orders, Array.from({ length: 30 }, (_, i) => i + 1));
    assert.equal(new Set(MAZES.map((m) => m.id)).size, 30, 'unique ids');
    assert.equal(new Set(MAZES.map((m) => m.name)).size, 30, 'unique names');
    for (const maze of MAZES) {
      const story = maze.story!;
      assert.equal(story.level, maze.order);
      const expectedTier = maze.order <= 8 ? 'easy' : maze.order <= 16 ? 'medium' : maze.order <= 24 ? 'hard' : 'expert';
      assert.equal(story.tier, expectedTier, `${maze.id} tier`);
      assert.deepEqual(story.rules, {
        ghost: expectedTier !== 'easy',
        marble: expectedTier === 'hard' || expectedTier === 'expert',
        royale: expectedTier === 'expert',
      });
      if (story.objective === 'core_run') assert.equal(maze.relics?.length, 1, `${maze.id} has exactly one marble`);
      if (story.objective === 'center_out') assert.ok(maze.spawns.every((c) => c.z >= 0), `${maze.id} starts inside`);
    }
    const objectives = new Set(MAZES.map((m) => m.story!.objective));
    assert.deepEqual([...objectives].sort(), ['center_out', 'core_run', 'escape']);
    const styles = new Set(MAZES.map((m) => m.story!.style));
    assert.ok(['handcrafted', 'bushy', 'braid', 'rings', 'rooms', 'cave', 'classic'].every((x) => styles.has(x as never)), 'all maze styles present');
    const result = validateMazeCatalog([...MAZES]);
    assert.equal(result.valid, true, result.errors.join('; '));

    for (const maze of MAZES) {
      assert.ok(maze.metrics, `Missing metrics on ${maze.id}`);
      assert.ok(maze.metrics.shortestPathSteps > 5);
      assert.ok(maze.lightingProfile.directionalIntensity > 0);
    }
  });

  // 2. Reject unreachable exit & overlapping spawns
  await test('MazeValidator rejects unreachable exits and overlapping spawn coordinates', () => {
    const blocked: MazeDefinition = structuredClone(MAZES[0]);
    const barrierZ = Math.floor(blocked.height / 2);
    for (let x = 1; x < blocked.width - 1; x++) {
      blocked.layout[barrierZ][x] = 1;
    }
    const resBlocked = validateMazeDefinition(blocked);
    assert.equal(resBlocked.valid, false);
    assert.ok(resBlocked.errors.some((e) => e.toLowerCase().includes('unreachable')));

    const overlap: MazeDefinition = structuredClone(MAZES[0]);
    overlap.spawns[1] = { ...overlap.spawns[0] };
    const resOverlap = validateMazeDefinition(overlap);
    assert.equal(resOverlap.valid, false);
    assert.ok(resOverlap.errors.some((e) => e.toLowerCase().includes('overlapping')));
  });

  // 3. Open archway collision, wall blocking, sliding, and exit trigger
  await test('CollisionSystem allows open archway passage, blocks walls, and triggers exit cleanly', () => {
    const maze = getMazeById('maze_001')!;
    const gateWorld = gridToWorld(maze, maze.entranceGate);
    const halfH = (maze.height * maze.cellSize) / 2;

    // Open entrance archway allows walking unobstructed from courtyard into tile 0
    const openPush = resolveMazeCollision(maze, gateWorld.x, -halfH - 0.1, PLAYER_RADIUS);
    assert.equal(openPush.collided, false);

    // Interior wall clamping at corridor cell edge
    const interiorCell = gridToWorld(maze, { x: maze.entranceGate.x, z: 1 });
    const halfW = (maze.width * maze.cellSize) / 2;
    const westWallEdge = -halfW + maze.cellSize;
    const pushLeft = resolveMazeCollision(maze, westWallEdge - 0.1, interiorCell.z, PLAYER_RADIUS);
    assert.equal(pushLeft.collided, true);
    assert.ok(pushLeft.x >= westWallEdge + PLAYER_RADIUS - 1e-4);

    // Outdoor exit check (requires stepping past south exit door onto exterior plaza)
    const spawnWorld = gridToWorld(maze, maze.spawns[0]);
    const exitWorld = gridToWorld(maze, maze.exit);
    const exitGateWorld = gridToWorld(maze, maze.exitGate);
    assert.equal(isAtExit(maze, spawnWorld.x, spawnWorld.z), false);
    assert.equal(isAtExit(maze, exitGateWorld.x, exitGateWorld.z), false);
    assert.equal(isAtExit(maze, exitWorld.x, exitWorld.z), true);
    assert.equal(isAtExit(maze, exitGateWorld.x, halfH + 0.45), true);
  });

  // 4. Campaign progression, sequential unlock, replay PB preservation, reset & corruption recovery
  await test('CampaignStorage unlocks level 1 initially, advances sequentially through all 30 levels, and recovers from corrupt JSON', () => {
    const storage = createMemoryStorage();
    let camp = loadCampaignProgress(storage);
    assert.equal(isCampaignMapUnlocked(camp, 'maze_001'), true);
    assert.equal(isCampaignMapUnlocked(camp, MAZES[1].id), false);
    assert.equal(getCampaignStats(camp).completedCount, 0);

    // Complete level 1 in 45s -> unlocks maze_002 & records PB
    const c1 = recordCampaignCompletion(camp, 'maze_001', 45000, storage);
    camp = c1.progress;
    assert.equal(c1.isNewBest, true);
    assert.equal(c1.unlockedNextMaze?.id, MAZES[1].id);
    assert.equal(isCampaignMapUnlocked(camp, MAZES[1].id), true);

    // Replay slower (60s) preserves 45s PB; faster (39s) updates PB
    const slower = recordCampaignCompletion(camp, 'maze_001', 60000, storage);
    assert.equal(slower.isNewBest, false);
    assert.equal(slower.progress.bestTimesMs['maze_001'], 45000);

    const faster = recordCampaignCompletion(slower.progress, 'maze_001', 39000, storage);
    assert.equal(faster.isNewBest, true);
    assert.equal(faster.progress.bestTimesMs['maze_001'], 39000);
    camp = faster.progress;

    // Unlock remaining levels 2 -> 30
    for (let i = 1; i < MAZES.length; i++) {
      camp = recordCampaignCompletion(camp, MAZES[i].id, 30000 + i * 1000, storage).progress;
    }
    const finalStats = getCampaignStats(camp);
    assert.equal(finalStats.completedCount, 30);
    assert.equal(finalStats.percentage, 100);

    // Reset campaign
    const reset = resetCampaignProgress(storage);
    assert.equal(reset.completedMapIds.length, 0);
    assert.deepEqual(reset.unlockedMapIds, ['maze_001']);

    // Corrupt storage JSON recovers cleanly
    storage.setItem('labyrinth_brass_stone_campaign_v1', '{broken-json');
    const recovered = loadCampaignProgress(storage);
    assert.deepEqual(recovered.unlockedMapIds, ['maze_001']);
  });

  // 5. Local Explorer Profile storage, swatch updates, PB recording & recovery
  await test('ProfileStorage creates local ID, updates swatches/stats cleanly, and recovers corrupt JSON', () => {
    const storage = createMemoryStorage();
    let prof = loadProfile(storage, 'Ariadne');
    assert.ok(prof.playerId.startsWith('EXP-'));
    assert.equal(prof.displayName, 'Ariadne');

    const badName = updateProfileIdentity(prof, 'A', 3, storage);
    assert.equal(badName.ok, false);

    const updated = updateProfileIdentity(prof, 'Theseus', 5, storage);
    assert.equal(updated.ok, true);
    assert.equal(updated.profile.colorIndex, 5);

    const rec1 = recordProfileMatchCompletion(updated.profile, 'maze_003', 52000, storage);
    assert.equal(rec1.isNewBest, true);
    assert.equal(rec1.profile.matchesCompleted, 1);
    assert.equal(rec1.profile.personalBests['maze_003'], 52000);

    const reset = resetProfileStats(rec1.profile, storage);
    assert.equal(reset.matchesCompleted, 0);
    assert.equal(reset.mapsCompleted.length, 0);
    assert.equal(reset.playerId, updated.profile.playerId);

    storage.setItem('labyrinth_brass_stone_profile_v1', 'not json');
    const recovered = loadProfile(storage);
    assert.ok(recovered.playerId.startsWith('EXP-'));
  });

  // 6. MatchManager: 4-player cap, preferred quick join, canonical map checks, ready enforcement, host transfer
  await test('MatchManager enforces the 4-player cap, ready check, and map-change ready reset in private squad rooms', () => {
    const mm = new MatchManager();

    // Unknown map ID must be rejected
    const badMaze = mm.createPrivateMatch('p0', 'custom_invalid', 'Explorer0');
    assert.equal(badMaze.ok, false);
    assert.equal(badMaze.code, 'INVALID_MAZE');

    const r1 = mm.createPrivateMatch('p1', 'maze_001', 'Explorer1', 1);
    assert.ok(r1.ok && r1.data?.roomCode);
    const code = r1.data!.roomCode!;
    const r2 = mm.joinPrivateMatch('p2', code, 'Explorer2', 2);
    const r3 = mm.joinPrivateMatch('p3', code, 'Explorer3', 3);
    const r4 = mm.joinPrivateMatch('p4', code, 'Explorer4', 4);
    assert.ok(r2.ok && r3.ok && r4.ok);
    assert.equal(r4.data!.players.length, MAX_PLAYERS_PER_MATCH);
    assert.equal(r4.data!.players[0].colorIndex, 1);

    // 5th player cannot join a full squad
    const reject5th = mm.joinPrivateMatch('p5', code, 'Explorer5');
    assert.equal(reject5th.ok, false);
    assert.equal(reject5th.code, 'ROOM_FULL');

    // Server-side ready enforcement: host p1 cannot start until every guest is ready
    const unreadyStart = mm.startMatch('p1');
    assert.equal(unreadyStart.ok, false);
    assert.equal(unreadyStart.code, 'NOT_ALL_READY');

    for (const id of ['p2', 'p3', 'p4']) mm.setReady(id, true);
    // Changing map resets non-host readiness!
    const changedMap = mm.selectLobbyMaze('p1', 'maze_008');
    assert.ok(changedMap.ok);
    assert.equal(changedMap.data!.players.find((p) => p.id === 'p4')?.ready, false);

    // Re-ready everyone then start succeeds cleanly
    for (const id of ['p2', 'p3', 'p4']) mm.setReady(id, true);
    const started = mm.startMatch('p1');
    assert.ok(started.ok);
    assert.equal(started.data!.status, 'playing');

    // Host-only kickPlayer + ready-gating verification
    const priv = mm.createPrivateMatch('h1', 'maze_002', 'HostUser');
    assert.ok(priv.ok && priv.data?.roomCode);
    assert.equal(priv.data.roomCode.length, 6);
    mm.joinPrivateMatch('g1', priv.data.roomCode, 'ReadyGuest');
    mm.joinPrivateMatch('g2', priv.data.roomCode, 'UnreadyGuest');
    mm.setReady('g1', true);

    // Non-host cannot kick or start
    const guestKick = mm.kickPlayer('g1', 'g2');
    assert.equal(guestKick.ok, false);
    assert.equal(guestKick.code, 'NOT_HOST');
    const guestStart = mm.startMatch('g1');
    assert.equal(guestStart.ok, false);
    assert.equal(guestStart.code, 'NOT_HOST');

    // Host cannot self-kick or start while g2 is unready
    const selfKick = mm.kickPlayer('h1', 'h1');
    assert.equal(selfKick.ok, false);
    assert.equal(selfKick.code, 'INVALID_TARGET');
    const blockedStart = mm.startMatch('h1');
    assert.equal(blockedStart.ok, false);
    assert.equal(blockedStart.code, 'NOT_ALL_READY');

    // Host kicks unready g2 -> remaining teammate g1 is ready -> host can start
    const kicked = mm.kickPlayer('h1', 'g2');
    assert.equal(kicked.ok, true);
    assert.equal(kicked.data!.snapshot.players.length, 2);
    const rejoin = mm.joinPrivateMatch('g2', priv.data.roomCode, 'UnreadyGuest');
    assert.equal(rejoin.code, 'BANNED', 'a kicked socket cannot rejoin the same room');
    const readyAfterKick = mm.startMatch('h1');
    assert.equal(readyAfterKick.ok, true);

    // Leaving transfers host or cleans up
    const leaveHost = mm.leaveMatch('h1');
    assert.equal(leaveHost?.snapshot?.hostId, 'g1');
  });

  // 7. Sanitization & rate limiting
  await test('Sanitization blocks empty/HTML inputs and SlidingWindowRateLimiter throttles bursts', () => {
    assert.equal(sanitizeDisplayName('A').valid, false);
    assert.equal(sanitizeDisplayName('<script>alert(1)</script>').valid, false);
    assert.equal(sanitizeDisplayName('Ariadne_01').valid, true);

    assert.equal(sanitizeChatMessage('   ').valid, false);
    const sanitized = sanitizeChatMessage('<b>Turn left</b>');
    assert.equal(sanitized.valid, true);
    assert.equal(sanitized.value.includes('<'), false);

    assert.equal(sanitizeRoomCode(' ab12cd ').valid, true);
    assert.equal(sanitizeRoomCode(' ab12cd ').value, 'AB12CD');
    assert.equal(sanitizeRoomCode('123').valid, false);

    const limiter = new SlidingWindowRateLimiter(3, 1000);
    assert.equal(limiter.allow('u1', 100), true);
    assert.equal(limiter.allow('u1', 200), true);
    assert.equal(limiter.allow('u1', 300), true);
    assert.equal(limiter.allow('u1', 400), false);
    assert.equal(limiter.allow('u1', 1500), true);
  });

  // 7d. Customizable controls: per-control placement, essential controls locked, old saves migrate
  await test('Control layout sanitizes per-control placement, never hides the joystick, and migrates old three-group saves', () => {
    assert.equal(HUD_CONTROL_META.joystick.locked, true);
    const fresh = sanitizeHudLayout(undefined);
    assert.equal(fresh.customized, false);
    assert.deepEqual(Object.keys(fresh.controls).sort(), [...HUD_CONTROL_IDS].sort());

    const hacked = sanitizeHudLayout({
      customized: true,
      controls: {
        joystick: { x: 9, y: -4, scale: 9, hidden: true },
        flare: { x: 0.5, y: 0.5, scale: 1.2, hidden: true },
      },
    } as never);
    assert.equal(hacked.controls.joystick.hidden, false, 'essential controls can never be removed');
    assert.ok(hacked.controls.joystick.x <= 0.94 && hacked.controls.joystick.y >= 0.14, 'positions are clamped on screen');
    assert.ok(hacked.controls.joystick.scale <= 1.35, 'size is clamped');
    assert.equal(hacked.controls.flare.hidden, true, 'optional controls can be removed');
    assert.equal(hacked.controls.ping.hidden, false);

    const migrated = sanitizeHudLayout({
      customized: true,
      joystick: { x: 0.3, y: 0.6, scale: 1.1 },
      actions: { x: 0.8, y: 0.8, scale: 1 },
      comms: { x: 0.4, y: 0.85, scale: 1 },
    } as never);
    assert.equal(migrated.customized, true);
    assert.equal(migrated.controls.joystick.x, 0.3);
    assert.ok(migrated.controls.flare.x < migrated.controls.ping.x, 'flare and ping keep their order');
    assert.ok(HUD_CONTROL_IDS.every((id) => migrated.controls[id] !== undefined));
  });

  // 7e. Characters and emotes
  await test('Character choice is validated on the server, defaults safely, and reaches teammates', () => {
    const mm = new MatchManager();
    const room = mm.createPrivateMatch('h', 'maze_001', 'HostFox', 0, undefined, undefined, 'moss-golem');
    assert.ok(room.ok);
    assert.equal(room.data!.players[0].characterId, 'moss-golem');
    const joined = mm.joinPrivateMatch('g', room.data!.roomCode!, 'GuestOne', 1, '<script>alert(1)</script>');
    assert.ok(joined.ok);
    assert.equal(joined.data!.players.find((p) => p.id === 'g')!.characterId, 'fox-scout', 'unknown values fall back to the default');
    const noChoice = mm.joinPrivateMatch('k', room.data!.roomCode!, 'GuestTwo', 2);
    assert.equal(noChoice.data!.players.find((p) => p.id === 'k')!.characterId, 'fox-scout');
    assert.deepEqual(CHARACTER_IDS.length, 7);
    assert.ok(isEmoteKind('wave') && isEmoteKind('cheer') && isEmoteKind('dance'));
    assert.equal(isEmoteKind('<img>'), false);
    assert.equal(sanitizeCharacterId('explorer'), 'explorer');
  });

  // 7c. Legal pages and terms acceptance
  await test('Legal pages are complete, point to the real portfolio, and terms acceptance is remembered per version', () => {
    assert.equal(CONTACT_URL, 'https://portfolio-beta-sam.vercel.app');
    assert.equal(DEVELOPER_NAME, 'Samuvel K');
    const ids = LEGAL_DOCS.map((d) => d.id).sort();
    assert.deepEqual(ids, ['contact', 'copyright', 'ownership', 'privacy', 'safety', 'terms']);
    for (const doc of LEGAL_DOCS) {
      assert.ok(doc.sections.length > 0, `${doc.id} has sections`);
      const text = JSON.stringify(doc);
      assert.ok(!/REPLACE|TODO|lorem|example\.com/i.test(text), `${doc.id} has no placeholder text`);
    }
    assert.ok(OPEN_SOURCE_NOTICES.length >= 5);
    assert.ok(OPEN_SOURCE_NOTICES.every((n) => n.version && n.license));

    const storage = createMemoryStorage();
    assert.equal(hasAcceptedCurrentTerms(storage), false, 'new player must accept first');
    recordTermsAcceptance('13_17', storage);
    assert.equal(hasAcceptedCurrentTerms(storage), true);
    storage.setItem('lantern_terms_accepted_v1', JSON.stringify({ version: 'older', acceptedAt: 'x', ageGroup: '18_plus' }));
    assert.equal(hasAcceptedCurrentTerms(storage), false, 'a newer terms version asks again');
    storage.setItem('lantern_terms_accepted_v1', '{not json');
    assert.equal(hasAcceptedCurrentTerms(storage), false, 'corrupt record is ignored');
    assert.ok(TERMS_VERSION.length > 0);
  });

  // 7a. Players who leave a live match stay visible as "left"
  await test('A player who leaves a live match stays in the roster as left, and the match closes when everyone is gone', () => {
    const mm = new MatchManager();
    const room = mm.createPrivateMatch('a', 'maze_001', 'Alpha', 0, undefined, { relicHunt: false });
    assert.ok(room.ok);
    const code = room.data!.roomCode!;
    assert.ok(mm.joinPrivateMatch('b', code, 'Bravo', 1).ok);
    assert.ok(mm.joinPrivateMatch('c', code, 'Charlie', 2).ok);
    mm.setReady('b', true);
    mm.setReady('c', true);
    const started = mm.startMatch('a');
    assert.ok(started.ok);

    const left = mm.leaveMatch('b');
    assert.ok(left?.snapshot);
    const bravo = left!.snapshot!.players.find((p) => p.id === 'b');
    assert.ok(bravo, 'departed player is kept in the live roster');
    assert.equal(bravo!.connected, false);
    assert.equal(left!.snapshot!.status, 'playing');

    // Host leaves: host passes to a player who is still connected
    const hostLeft = mm.leaveMatch('a');
    assert.equal(hostLeft!.snapshot!.hostId, 'c');

    // Last connected player leaves: nothing left to play, so the match is cleaned up
    const lastLeft = mm.leaveMatch('c');
    assert.equal(lastLeft!.cleanedUp, true);
    assert.equal(mm.getActiveMatchCount(), 0);

    // In the waiting lobby, leaving still removes the player completely
    const lobby = new MatchManager();
    const r = lobby.createPrivateMatch('x', 'maze_001', 'Xavier');
    lobby.joinPrivateMatch('y', r.data!.roomCode!, 'Yara');
    const out = lobby.leaveMatch('y');
    assert.equal(out!.snapshot!.players.length, 1);
  });

  // 7b. Maze Royale: 4 players, safe spawns, placements, finish window, DNF
  await test('Maze Royale holds 4 players with safe unique spawns, ranks finishers, and ends after the finish window', async () => {
    assert.equal(ROYALE_MAX_PLAYERS, 4);
    for (const maze of MAZES) {
      const points = Array.from({ length: ROYALE_MAX_PLAYERS }, (_, i) =>
        getSpawnWorldPosition(maze, i, 0, ROYALE_MAX_PLAYERS),
      );
      for (let a = 0; a < points.length; a++) {
        const cell = worldToGrid(maze, points[a].x, points[a].z);
        if (maze.spawns[0].z >= 0) {
          assert.ok(maze.layout[cell.z]?.[cell.x] !== 1, `${maze.id} slot ${a} is on an open tile`);
        } else {
          assert.ok(isInStartingCourtyard(maze, cell.x, cell.z), `${maze.id} slot ${a} is inside the courtyard`);
        }
        for (let b = a + 1; b < points.length; b++) {
          const d = Math.hypot(points[a].x - points[b].x, points[a].z - points[b].z);
          assert.ok(d >= 0.9, `${maze.id} slots ${a} and ${b} must not overlap (${d.toFixed(2)}m)`);
        }
      }
      if (maze.spawns[0].z < 0) {
        const wallFaceZ = gridToWorld(maze, maze.entranceGate, 0).z - maze.cellSize / 2;
        const lineStart = getSpawnWorldPosition(maze, 0, 0, 4);
        const distance = Math.abs(lineStart.z - wallFaceZ);
        assert.ok(
          distance >= 5 && distance <= 7,
          `${maze.id} spawns 5-7m from the starting gate (${distance.toFixed(1)}m)`,
        );
      }
    }

    const mm = new MatchManager();
    const created = mm.createPrivateMatch('h', 'maze_001', 'Host', 0, undefined, { royale: true, relicHunt: false });
    assert.ok(created.ok);
    assert.equal(created.data!.maxPlayers, 4);
    const code = created.data!.roomCode!;
    for (let i = 1; i < 4; i++) {
      const joined = mm.joinPrivateMatch(`g${i}`, code, `Guest${i}`, i);
      assert.ok(joined.ok, `guest ${i} joins`);
    }
    const fifth = mm.joinPrivateMatch('g5', code, 'Guest5', 4);
    assert.equal(fifth.ok, false);
    assert.equal(fifth.code, 'ROOM_FULL');

    // With four players the room can still switch between co-op and Royale.
    const downgrade = mm.updateLobbyConfig('h', { rules: { royale: false } });
    assert.equal(downgrade.ok, true, downgrade.error);
    const upgrade = mm.updateLobbyConfig('h', { rules: { royale: true } });
    assert.equal(upgrade.ok, true, upgrade.error);

    for (let i = 1; i < 4; i++) assert.ok(mm.setReady(`g${i}`, true).ok);
    const started = mm.startMatch('h');
    assert.ok(started.ok);
    assert.equal(started.data!.finishInMs, undefined, 'no countdown before the first escape');

    // Escape: place players on the exit tile through the authoritative move path
    const maze = getMazeById('maze_001')!;
    const exitPos = gridToWorld(maze, maze.exit, 0);
    const internals = mm as unknown as {
      matches: Map<
        string,
        {
          startedAt: number;
          runStartedAt?: number;
          players: Map<string, { position: { x: number; y?: number; z: number }; lastMoveAt: number }>;
        }
      >;
    };
    const match = internals.matches.get(started.data!.matchId)!;
    // Skip the starting-gate intro for this movement test.
    match.startedAt = Date.now() - 1000;
    assert.equal(
      mm.getMatchSnapshot(started.data!.matchId)!.runStartedAt,
      undefined,
      'the Royale clock waits for the first racer to enter the maze',
    );
    const inside = gridToWorld(maze, { x: maze.entranceGate.x, z: 1 }, 0);
    // Place the racer on the first interior row, then send a valid move there.
    match.players.get('g1')!.position = { x: inside.x, y: 0, z: inside.z };
    match.players.get('g1')!.lastMoveAt = Date.now() - 300;
    const entry = mm.updatePlayerMovement('g1', {
      seq: 1,
      x: inside.x,
      y: 0,
      z: inside.z,
      yaw: 0,
      pitch: 0,
      moving: true,
      sprinting: false,
    });
    assert.ok(entry, 'first racer can enter the maze');
    assert.equal(entry!.player.reachedExit, false);
    const startedSnap = mm.getMatchSnapshot(started.data!.matchId)!;
    assert.ok(typeof startedSnap.runStartedAt === 'number', 'first entry starts the shared Royale clock');
    // Pretend the first racer entered five seconds ago so finish times are distinguishable.
    match.runStartedAt = Date.now() - 5000;

    const escape = (id: string, seq: number) => {
      const pl = match.players.get(id)!;
      pl.position.x = exitPos.x;
      pl.position.z = exitPos.z - 0.1;
      pl.lastMoveAt = Date.now() - 300;
      return mm.updatePlayerMovement(id, { seq, x: exitPos.x, y: 0, z: exitPos.z, yaw: 0, pitch: 0, moving: true, sprinting: false });
    };
    const first = escape('g3', 1);
    assert.ok(first?.playerExited, 'first escape is recorded');
    const firstExitMs = first!.player.exitTimeMs!;
    assert.ok(firstExitMs >= 4900, 'first racer keeps their own escape time');
    const afterFirst = mm.getMatchSnapshot(started.data!.matchId)!;
    assert.equal(afterFirst.players.find((p) => p.id === 'g3')!.placement, 1);
    assert.ok(
      afterFirst.finishInMs !== undefined && afterFirst.finishInMs <= ROYALE_FINISH_WINDOW_MS && afterFirst.finishInMs > 0,
      'finish countdown starts at the first escape',
    );
    await new Promise((r) => setTimeout(r, 25));
    escape('g2', 1);
    const afterSecond = mm.getMatchSnapshot(started.data!.matchId)!;
    assert.equal(afterSecond.players.find((p) => p.id === 'g2')!.placement, 2);
    assert.equal(afterSecond.status, 'playing');
    const g3 = afterSecond.players.find((p) => p.id === 'g3')!;
    const g2 = afterSecond.players.find((p) => p.id === 'g2')!;
    assert.equal(g3.exitTimeMs, firstExitMs, 'an earlier racer’s time is not overwritten by later finishers');
    assert.ok(
      typeof g2.exitTimeMs === 'number' && g2.exitTimeMs > firstExitMs,
      'Maze Royale keeps individual race finish times',
    );

    // Nothing ends early, then the window expires and the rest are DNF
    assert.equal(mm.expireFinishDeadlines(Date.now() + 5_000).length, 0);
    const ended = mm.expireFinishDeadlines(Date.now() + ROYALE_FINISH_WINDOW_MS + 1_000);
    assert.equal(ended.length, 1);
    assert.equal(ended[0].status, 'completed');
    const dnf = ended[0].players.filter((p) => !p.reachedExit);
    assert.equal(dnf.length, 2);
    assert.ok(dnf.every((p) => p.placement === undefined));
    assert.equal(ended[0].winnerName, 'Guest3');

    // Royale needs at least two players; co-op default is unaffected
    const solo = new MatchManager();
    const soloRoom = solo.createPrivateMatch('s', 'maze_001', 'Solo', 0, undefined, { royale: true });
    assert.ok(soloRoom.ok);
    const soloStart = solo.startMatch('s');
    assert.equal(soloStart.ok, false);
    assert.equal(soloStart.code, 'NOT_ENOUGH_PLAYERS');
  });

  // 8. Live Socket.IO 4-session co-op, ready sync, callouts, WebRTC signalling scoping, and exit victory guard
  await test('Real 4-session Socket.IO match sync, chat & callout isolation, WebRTC STUN signalling isolation, and speed clamp', async () => {
    const server = http.createServer();
    const io = new MiniIO<ClientToServerEvents, ServerToClientEvents>();
    attachNodeWebSocketServer(io, server, '/ws');
    const mm = new MatchManager();
    registerSocketHandlers(io, mm);

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const url = `ws://127.0.0.1:${port}/ws`;

    const clients: GameSocket<ServerToClientEvents, ClientToServerEvents>[] = [];
    try {
      for (let i = 0; i < 4; i++) {
        const c = new GameSocket<ServerToClientEvents, ClientToServerEvents>(url);
        await new Promise<void>((resolve) => c.on('connect', resolve));
        clients.push(c);
      }

      const [c1, c2, c3, c4] = clients;

      // Private squad for c1, c2, c3 on maze_001; separate private squad for c4 on maze_002
      const squadCode = await new Promise<string>((resolve) => {
        c1.emit(
          'lobby:createPrivate',
          { mazeId: 'maze_001', displayName: 'PlayerOne', colorIndex: 0 },
          (res) => {
            assert.equal(res.ok, true);
            resolve(res.data!.roomCode!);
          },
        );
      });
      await Promise.all([
        new Promise<void>((resolve) =>
          c2.emit(
            'lobby:joinPrivate',
            { roomCode: squadCode, displayName: 'PlayerTwo', colorIndex: 1 },
            (res) => {
              assert.equal(res.ok, true);
              resolve();
            },
          ),
        ),
        new Promise<void>((resolve) =>
          c3.emit(
            'lobby:joinPrivate',
            { roomCode: squadCode, displayName: 'PlayerThree', colorIndex: 2 },
            (res) => {
              assert.equal(res.ok, true);
              resolve();
            },
          ),
        ),
        new Promise<void>((resolve) =>
          c4.emit(
            'lobby:createPrivate',
            { mazeId: 'maze_002', displayName: 'OtherMatch', colorIndex: 3 },
            (res) => {
              assert.equal(res.ok, true);
              resolve();
            },
          ),
        ),
      ]);

      // Team Chat & Callout isolation
      const c2ChatPromise = new Promise<ChatMessage>((resolve) => c2.once('chat:message', resolve));
      let c4GotChat = false;
      let c4GotCallout = false;
      c4.on('chat:message', () => {
        c4GotChat = true;
      });
      c4.on('match:callout', () => {
        c4GotCallout = true;
      });

      await new Promise<void>((resolve) =>
        c1.emit('chat:send', { text: 'Heading east!' }, (res) => {
          assert.equal(res?.ok, true);
          resolve();
        }),
      );
      assert.equal((await c2ChatPromise).text, 'Heading east!');

      const c2CalloutPromise = new Promise<QuickCalloutEvent>((resolve) =>
        c2.once('match:callout', resolve),
      );
      await new Promise<void>((resolve) =>
        c1.emit('callout:send', { calloutId: 'look_here' }, (res) => {
          assert.equal(res?.ok, true);
          assert.equal(res?.data?.label, 'Look here!');
          resolve();
        }),
      );
      assert.equal((await c2CalloutPromise).calloutId, 'look_here');

      await new Promise((r) => setTimeout(r, 60));
      assert.equal(c4GotChat, false, 'Cross-match chat must never leak');
      assert.equal(c4GotCallout, false, 'Cross-match callout must never leak');

      // WebRTC signalling isolation: c1 -> c4 blocked; c1 -> c2 delivered
      let c4GotOffer = false;
      c4.on('webrtc:offer', () => {
        c4GotOffer = true;
      });
      const c2OfferPromise = new Promise<{ fromId: string }>((resolve) =>
        c2.once('webrtc:offer', resolve),
      );

      c1.emit('webrtc:offer', { targetId: c4.id!, sdp: { type: 'offer', sdp: 'cross-match' } });
      c1.emit('webrtc:offer', { targetId: c2.id!, sdp: { type: 'offer', sdp: 'same-match' } });
      assert.equal((await c2OfferPromise).fromId, c1.id);
      await new Promise((r) => setTimeout(r, 50));
      assert.equal(c4GotOffer, false, 'Cross-match WebRTC offer must be dropped');

      // Host cannot start while c2 & c3 are unready
      await new Promise<void>((resolve) =>
        c1.emit('lobby:startMatch', (res) => {
          assert.equal(res?.ok, false);
          assert.equal(res?.code, 'NOT_ALL_READY');
          resolve();
        }),
      );

      // c2 & c3 ready up -> host switches map -> readiness resets!
      await Promise.all([
        new Promise<void>((r) => c2.emit('lobby:setReady', { ready: true }, () => r())),
        new Promise<void>((r) => c3.emit('lobby:setReady', { ready: true }, () => r())),
      ]);
      await new Promise<void>((resolve) =>
        c1.emit('lobby:selectMaze', { mazeId: 'maze_001' }, (res) => {
          assert.equal(res?.ok, true);
          assert.equal(res?.data?.players.find((p) => p.id === c2.id)?.ready, false);
          resolve();
        }),
      );

      // c2 readies up, c3 stays unready -> non-host kick denied, host kicks c3 -> c3 gets lobby:kicked & cannot chat in room -> host starts cleanly
      await new Promise<void>((r) => c2.emit('lobby:setReady', { ready: true }, () => r()));
      await new Promise<void>((resolve) =>
        c2.emit('lobby:kickPlayer', { targetPlayerId: c3.id! }, (res) => {
          assert.equal(res?.ok, false);
          assert.equal(res?.code, 'NOT_HOST');
          resolve();
        }),
      );

      const c3KickedPromise = new Promise<{ matchId: string; reason: string }>((resolve) =>
        c3.once('lobby:kicked', resolve),
      );
      const c2KickStatePromise = new Promise<MatchRoomSnapshot>((resolve) =>
        c2.once('match:state', resolve),
      );
      const c2KickNoticePromise = new Promise<{ matchId: string; text: string }>((resolve) =>
        c2.once('lobby:notice', resolve),
      );
      await new Promise<void>((resolve) =>
        c1.emit('lobby:kickPlayer', { targetPlayerId: c3.id! }, (res) => {
          assert.equal(res?.ok, true);
          assert.equal(res?.data?.players.length, 2);
          resolve();
        }),
      );
      const kickedNotice = await c3KickedPromise;
      assert.ok(kickedNotice.reason.toLowerCase().includes('host'));
      const updatedAfterKick = await c2KickStatePromise;
      assert.equal(updatedAfterKick.players.some((p) => p.id === c3.id), false);
      const kickRoomNotice = await c2KickNoticePromise;
      assert.equal(kickRoomNotice.text, 'PlayerOne kicked PlayerThree');
      assert.equal(kickRoomNotice.matchId, updatedAfterKick.matchId);

      await new Promise<void>((resolve) =>
        c3.emit('chat:send', { text: 'Should be blocked' }, (res) => {
          assert.equal(res?.ok, false);
          assert.equal(res?.code, 'NOT_IN_MATCH');
          resolve();
        }),
      );

      const startedPromise = new Promise<MatchRoomSnapshot>((resolve) =>
        c2.once('match:started', resolve),
      );
      await new Promise<void>((resolve) =>
        c1.emit('lobby:startMatch', (res) => {
          assert.equal(res?.ok, true);
          resolve();
        }),
      );
      const started = await startedPromise;
      assert.equal(started.status, 'playing');

      // Instant exit spoof must be rejected by speed clamp
      let prematureVictory = false;
      c1.once('match:victory', () => {
        prematureVictory = true;
      });
      const maze1 = getMazeById('maze_001')!;
      const exitWorld = gridToWorld(maze1, maze1.exit);
      c1.emit('player:move', {
        x: exitWorld.x,
        y: 1.68,
        z: exitWorld.z,
        yaw: 0,
        pitch: 0,
        moving: true,
        sprinting: true,
        seq: 1,
      });
      await new Promise((r) => setTimeout(r, 80));
      assert.equal(prematureVictory, false, 'Authoritative server must clamp instant exit teleport');
    } finally {
      clients.forEach((c) => c.disconnect());
      server.close();
    }
  });

  // 9. AudioManager surface footsteps & spatial wall occlusion
  await test('AudioManager reports surface-aware footsteps and wall occlusion attenuation', async () => {
    const audio = new AudioManager();
    const calls: { sprinting: boolean; speedRatio: number; surface: SurfaceType }[] = [];
    audio.playFootstep = (sprinting, speedRatio = 0.65, surface = 'flagstone') => {
      calls.push({ sprinting, speedRatio, surface });
    };

    audio.reportPlayerMovement({
      isPlaying: false,
      isMoving: true,
      isSprinting: true,
      speed: 7.1,
      maxSpeed: 7.1,
      distanceMoved: 1.5,
      surface: 'courtyard_cobble',
    });
    assert.equal(calls.length, 0);

    audio.reportPlayerMovement({
      isPlaying: true,
      isMoving: true,
      isSprinting: false,
      speed: 4.6,
      maxSpeed: 7.1,
      distanceMoved: 0.6,
      surface: 'brass_threshold',
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].surface, 'brass_threshold');

    const maze = getMazeById('maze_001')!;
    const courtyardPos = gridToWorld(maze, { x: maze.entranceGate.x, z: -1 });
    const insideEntrance = gridToWorld(maze, { x: maze.entranceGate.x, z: 1 });
    const openRay = countWallObstructions(
      maze,
      courtyardPos.x,
      courtyardPos.z,
      insideEntrance.x,
      insideEntrance.z,
    );
    assert.equal(openRay.occluded, false);

    const clear = audio.computeSpatialAttenuation({
      sourcePos: { x: 4, z: 0 },
      listenerPos: { x: 0, z: 0 },
      listenerYaw: 0,
      wallCount: 0,
      maxDistance: 24,
    });
    const twoWalls = audio.computeSpatialAttenuation({
      sourcePos: { x: 4, z: 0 },
      listenerPos: { x: 0, z: 0 },
      listenerYaw: 0,
      wallCount: 2,
      maxDistance: 24,
    });
    assert.ok(clear.gainScale > twoWalls.gainScale);
    assert.ok(clear.lowpassCutoffHz > twoWalls.lowpassCutoffHz);

    const spatialCalls: SpatialSoundOptions[] = [];
    audio.playFootstep = (_sprinting, _speedRatio, _surface, spatial) => {
      if (spatial) spatialCalls.push(spatial);
    };
    audio.reportRemotePlayerMovement('teammate-1', {
      isPlaying: true,
      isMoving: true,
      isSprinting: false,
      speed: 4.4,
      maxSpeed: 7.1,
      distanceMoved: 1.8,
      surface: 'flagstone',
      spatial: {
        sourcePos: insideEntrance,
        listenerPos: courtyardPos,
        listenerYaw: Math.PI,
        wallCount: 1,
        maxDistance: 24,
      },
    });
    assert.equal(spatialCalls.length, 1);

    audio.setWeather('storm', 'night');
    assert.equal(audio.getWeather(), 'storm');

    audio.applySettings({
      masterVolume: 0.8,
      musicVolume: 0.35,
      ambientVolume: 0.6,
      torchCrackleVolume: 0.25,
      sfxVolume: 0.95,
      uiSounds: true,
      muted: false,
    });
    assert.deepEqual(audio.getVolumeSnapshot(), {
      masterVolume: 0.8,
      musicVolume: 0.35,
      ambientVolume: 0.6,
      torchCrackleVolume: 0.25,
      sfxVolume: 0.95,
      muted: false,
    });

    // Adjusting musicVolume independently preserves sfxVolume and masterVolume
    audio.applySettings({
      masterVolume: 0.8,
      musicVolume: 0,
      ambientVolume: 0.6,
      torchCrackleVolume: 0.25,
      sfxVolume: 0.95,
      uiSounds: true,
      muted: false,
    });
    assert.equal(audio.getVolumeSnapshot().musicVolume, 0);
    assert.equal(audio.getVolumeSnapshot().sfxVolume, 0.95);
    assert.equal(audio.getVolumeSnapshot().masterVolume, 0.8);

    // Sound presets and baseline reset values stay in valid [0, 1] bounds
    const presetLabels = SOUND_PRESETS.map((p) => p.label);
    assert.ok(presetLabels.includes('Cinematic'));
    assert.ok(presetLabels.includes('Clear'));
    assert.ok(presetLabels.includes('Night Mode'));
    for (const preset of SOUND_PRESETS) {
      assert.ok(preset.masterVolume > 0 && preset.masterVolume <= 1);
      assert.ok(preset.musicVolume >= 0 && preset.musicVolume <= 1);
      assert.ok(preset.sfxVolume > 0 && preset.sfxVolume <= 1);
      audio.applySettings({
        masterVolume: preset.masterVolume,
        musicVolume: preset.musicVolume,
        ambientVolume: preset.ambientVolume,
        torchCrackleVolume: preset.torchCrackleVolume,
        sfxVolume: preset.sfxVolume,
        uiSounds: true,
        muted: false,
      });
      assert.equal(audio.getVolumeSnapshot().masterVolume, preset.masterVolume);
      assert.equal(audio.getVolumeSnapshot().musicVolume, preset.musicVolume);
      assert.equal(audio.getVolumeSnapshot().sfxVolume, preset.sfxVolume);
    }

    audio.applySettings(AUDIO_DEFAULT_VALUES);
    assert.equal(audio.getVolumeSnapshot().masterVolume, DEFAULT_SETTINGS.masterVolume);
    assert.equal(audio.getVolumeSnapshot().musicVolume, DEFAULT_SETTINGS.musicVolume);
    assert.equal(audio.getVolumeSnapshot().sfxVolume, DEFAULT_SETTINGS.sfxVolume);
  });

  // 10. WebRTCManager STUN-only config, 3D spatial attenuation utility, ICE gathering/RTT telemetry, and resetVoiceSession
  await test('WebRTCManager uses free STUN-only ICE, computes 3D client-side spatial attenuation, tracks ICE/RTT telemetry, and resets sessions cleanly', async () => {
    // Strictly STUN-only ICE — zero TURN servers
    assert.ok(STUN_ONLY_ICE_SERVERS.length >= 2);
    for (const server of STUN_ONLY_ICE_SERVERS) {
      const urls = Array.isArray(server.urls) ? server.urls : [server.urls];
      for (const u of urls) {
        assert.ok(u.startsWith('stun:'), `Expected stun: URI only, got ${u}`);
      }
      assert.equal((server as RTCIceServer).credential, undefined);
    }

    // Pure client-side 3D spatial attenuation utility checks (including Y axis!)
    const zeroDist = computeSpatialVoiceAttenuation({
      sourcePos: { x: 2, y: 1.68, z: 3 },
      listenerPos: { x: 2, y: 1.68, z: 3 },
      listenerYaw: 0,
      wallCount: 0,
    });
    assert.equal(zeroDist.distance, 0);
    assert.equal(zeroDist.volume, 1);
    assert.equal(zeroDist.occluded, false);

    const verticalSeparated = computeSpatialVoiceAttenuation({
      sourcePos: { x: 2, y: 18.68, z: 3 },
      listenerPos: { x: 2, y: 1.68, z: 3 },
      listenerYaw: 0,
      wallCount: 0,
    });
    assert.equal(verticalSeparated.distance, 17);
    assert.ok(verticalSeparated.volume < 0.5 && verticalSeparated.volume > 0.1);

    const rightSide = computeSpatialVoiceAttenuation({
      sourcePos: { x: 6, y: 1.68, z: 0 },
      listenerPos: { x: 0, y: 1.68, z: 0 },
      listenerYaw: 0,
      wallCount: 1,
    });
    assert.ok(rightSide.pan > 0.7);
    assert.equal(rightSide.occluded, true);
    assert.ok(rightSide.lowpassCutoffHz < 3000);

    const audio = new AudioManager();
    const voiceStatePushes: Array<{ micEnabled: boolean; muted: boolean; speakerEnabled?: boolean }> =
      [];
    const offersSent: Array<{ targetId: string }> = [];
    const fakeNetwork = {
      getSocketId: () => 'self-peer',
      sendVoiceState: (micEnabled: boolean, muted: boolean, speakerEnabled?: boolean) => {
        voiceStatePushes.push({ micEnabled, muted, speakerEnabled });
      },
      sendIceCandidate: () => {},
      sendOffer: (targetId: string) => {
        offersSent.push({ targetId });
      },
      sendAnswer: () => {},
    } as unknown as NetworkClient;

    const webrtc = new WebRTCManager(fakeNetwork, audio, () => {});
    assert.equal(webrtc.getStatus().stunOnly, true);
    assert.equal(webrtc.getStatus().micStatus, 'off');
    assert.equal(webrtc.getStatus().speakerEnabled, true);

    const elA = { volume: 1, muted: false } as unknown as HTMLAudioElement;
    audio.attachPeerVoiceStream('peer-a', {} as MediaStream, elA);

    const sameSpotVol = webrtc.updatePeerProximity('peer-a', {
      sourcePos: { x: 0, y: 1.68, z: 0 },
      listenerPos: { x: 0, y: 1.68, z: 0 },
      listenerYaw: 0,
      wallCount: 0,
    });
    const nearVol = webrtc.updatePeerProximity('peer-a', {
      sourcePos: { x: 1.5, y: 1.68, z: 0 },
      listenerPos: { x: 0, y: 1.68, z: 0 },
      listenerYaw: 0,
      wallCount: 0,
    });
    const farVol = webrtc.updatePeerProximity('peer-a', {
      sourcePos: { x: 24, y: 1.68, z: 0 },
      listenerPos: { x: 0, y: 1.68, z: 0 },
      listenerYaw: 0,
      wallCount: 0,
    });
    const walledVol = webrtc.updatePeerProximity('peer-a', {
      sourcePos: { x: 24, y: 1.68, z: 0 },
      listenerPos: { x: 0, y: 1.68, z: 0 },
      listenerYaw: 0,
      wallCount: 2,
    });

    assert.equal(sameSpotVol, 1);
    assert.ok(nearVol > 0.85 && farVol < nearVol && farVol > walledVol);

    // Individual local voice mute (Mic icon) mutes peer-a voice without muting game footsteps
    const isNowMuted = webrtc.togglePeerVoiceMute('peer-a');
    assert.equal(isNowMuted, true);
    assert.equal(webrtc.isPeerVoiceMuted('peer-a'), true);
    assert.equal(webrtc.isPeerAllAudioMuted('peer-a'), false);
    assert.equal(audio.isPeerAllAudioMuted('peer-a'), false);
    assert.equal(webrtc.getPeerVolume('peer-a'), 0);

    // Unmute voice and test per-peer Speaker toggle (all audio muted including remote footsteps)
    webrtc.togglePeerVoiceMute('peer-a');
    assert.equal(webrtc.isPeerVoiceMuted('peer-a'), false);
    assert.equal(webrtc.togglePeerAllAudioMute('peer-a'), true);
    assert.equal(webrtc.isPeerAllAudioMuted('peer-a'), true);
    assert.equal(audio.isPeerAllAudioMuted('peer-a'), true);
    assert.equal(webrtc.getPeerVolume('peer-a'), 0);

    const mutedFootsteps: SpatialSoundOptions[] = [];
    audio.playFootstep = (_sprinting, _speedRatio, _surface, spatial) => {
      if (spatial) mutedFootsteps.push(spatial);
    };
    audio.reportRemotePlayerMovement('peer-a', {
      isPlaying: true,
      isMoving: true,
      isSprinting: false,
      speed: 4.5,
      maxSpeed: 7.1,
      distanceMoved: 2.0,
      surface: 'flagstone',
      spatial: {
        sourcePos: { x: 1, z: 0 },
        listenerPos: { x: 0, z: 0 },
        listenerYaw: 0,
        wallCount: 0,
        maxDistance: 24,
      },
    });
    assert.equal(mutedFootsteps.length, 0, 'Speaker-muted teammate footsteps must be silenced');

    // Unmute peer-a all audio and test global Speaker ON/OFF control
    webrtc.setPeerAllAudioMute('peer-a', false);
    assert.equal(audio.isPeerAllAudioMuted('peer-a'), false);
    assert.equal(webrtc.toggleSpeaker(), false);
    assert.equal(webrtc.getStatus().speakerEnabled, false);
    assert.equal(webrtc.getPeerVolume('peer-a'), 0);
    const mutedBySpeakerVol = webrtc.updatePeerProximity('peer-a', {
      sourcePos: { x: 1.5, y: 1.68, z: 0 },
      listenerPos: { x: 0, y: 1.68, z: 0 },
      listenerYaw: 0,
      wallCount: 0,
    });
    assert.equal(mutedBySpeakerVol, 0);

    assert.equal(webrtc.toggleSpeaker(), true);
    assert.equal(webrtc.getStatus().speakerEnabled, true);
    assert.ok(webrtc.getPeerVolume('peer-a') > 0.85);

    // Separate voice-chat output level applies on top of proximity attenuation.
    assert.equal(webrtc.getVoiceVolume(), 1);
    webrtc.setVoiceVolume(0.5);
    assert.equal(webrtc.getVoiceVolume(), 0.5);
    webrtc.setVoiceVolume(4);
    assert.equal(webrtc.getVoiceVolume(), 1, 'voice volume clamps to 1');
    webrtc.setVoiceVolume(-2);
    assert.equal(webrtc.getVoiceVolume(), 0, 'voice volume clamps to 0');
    webrtc.setVoiceVolume(1);

    // Disable proximity -> restores 1.0 volume
    webrtc.setProximityEnabled(false);
    assert.equal(webrtc.getPeerVolume('peer-a'), 1);

    // Test RTCPeerConnection ICE gathering state, STUN RTT telemetry & resetVoiceSession using local shims
    const prevRTC = (globalThis as Record<string, unknown>).RTCPeerConnection;
    const prevDoc = (globalThis as Record<string, unknown>).document;
    const createdPcs: Array<{
      iceServers: RTCIceServer[];
      iceGatheringState: RTCIceGatheringState;
      iceConnectionState: RTCIceConnectionState;
      connectionState: RTCPeerConnectionState;
      closed: boolean;
      triggerGathering: (s: RTCIceGatheringState) => void;
      triggerConnected: () => void;
    }> = [];

    class MockRTCPeerConnection {
      iceGatheringState: RTCIceGatheringState = 'new';
      iceConnectionState: RTCIceConnectionState = 'new';
      connectionState: RTCPeerConnectionState = 'new';
      signalingState: RTCSignalingState = 'stable';
      localDescription: RTCSessionDescriptionInit | null = null;
      remoteDescription: RTCSessionDescriptionInit | null = null;
      onicecandidate: ((ev: unknown) => void) | null = null;
      onicegatheringstatechange: (() => void) | null = null;
      ontrack: ((ev: unknown) => void) | null = null;
      oniceconnectionstatechange: (() => void) | null = null;
      onconnectionstatechange: (() => void) | null = null;
      onnegotiationneeded: (() => void) | null = null;
      private readonly record: (typeof createdPcs)[number];

      constructor(cfg: { iceServers?: RTCIceServer[] }) {
        this.record = {
          iceServers: cfg.iceServers ?? [],
          iceGatheringState: 'new',
          iceConnectionState: 'new',
          connectionState: 'new',
          closed: false,
          triggerGathering: (s: RTCIceGatheringState) => {
            this.iceGatheringState = s;
            this.record.iceGatheringState = s;
            this.onicegatheringstatechange?.();
          },
          triggerConnected: () => {
            this.iceConnectionState = 'connected';
            this.connectionState = 'connected';
            this.record.iceConnectionState = 'connected';
            this.record.connectionState = 'connected';
            this.onconnectionstatechange?.();
          },
        };
        createdPcs.push(this.record);
      }

      addTransceiver() {
        return { sender: { track: null, replaceTrack: async () => {} }, receiver: { track: null } };
      }
      addTrack() {
        return { track: null, replaceTrack: async () => {} };
      }
      getTransceivers() {
        return [];
      }
      async createOffer() {
        return {
          type: 'offer' as const,
          sdp: 'v=0',
          toJSON: () => ({ type: 'offer' as const, sdp: 'v=0' }),
        };
      }
      async setLocalDescription(desc: RTCSessionDescriptionInit) {
        this.localDescription = {
          ...desc,
          toJSON: () => ({ type: desc.type, sdp: desc.sdp }),
        } as RTCSessionDescriptionInit;
      }
      async getStats() {
        const reports = [
          { type: 'transport', id: 'tr-1', selectedCandidatePairId: 'cp-1' },
          {
            type: 'candidate-pair',
            id: 'cp-1',
            state: 'succeeded',
            nominated: true,
            currentRoundTripTime: 0.028,
          },
        ];
        return {
          forEach: (cb: (r: unknown) => void) => reports.forEach(cb),
        };
      }
      close() {
        this.record.closed = true;
        this.connectionState = 'closed';
        this.signalingState = 'closed';
      }
    }

    (globalThis as Record<string, unknown>).RTCPeerConnection = MockRTCPeerConnection;
    (globalThis as Record<string, unknown>).document = {
      getElementById: () => ({ appendChild: () => {} }),
      createElement: () => ({
        autoplay: false,
        volume: 1,
        muted: false,
        dataset: {},
        srcObject: null,
        setAttribute: () => {},
        play: async () => {},
        remove: () => {},
      }),
    };

    try {
      const meshRtc = new WebRTCManager(fakeNetwork, audio, () => {});
      // Sync 2 peers (peer-z > self-peer -> initiates offer cleanly, peer-b < self-peer -> polite)
      meshRtc.syncPeers('a-self', ['peer-z'], 'match-rtc-1');
      meshRtc.updatePeerVoiceMeta('peer-z', true, false);
      meshRtc.setPeerLocalMute('peer-z', true);

      assert.equal(createdPcs.length, 1);
      assert.equal(
        createdPcs[0].iceServers.every((s) =>
          (Array.isArray(s.urls) ? s.urls : [s.urls]).every((u) => u.startsWith('stun:')),
        ),
        true,
      );
      assert.equal(meshRtc.getStatus().peers['peer-z'].iceGatheringState, 'new');

      createdPcs[0].triggerGathering('gathering');
      assert.equal(meshRtc.getStatus().peers['peer-z'].iceGatheringState, 'gathering');

      createdPcs[0].triggerGathering('complete');
      createdPcs[0].triggerConnected();
      await new Promise((r) => setTimeout(r, 10));

      const connectedSnap = meshRtc.getStatus();
      assert.equal(connectedSnap.connectedPeerCount, 1);
      assert.equal(connectedSnap.peers['peer-z'].iceGatheringState, 'complete');
      assert.equal(connectedSnap.peers['peer-z'].rttMs, 28);

      // Reset voice session tears down old PC and rebuilds fresh STUN peer preserving localMute & voice meta
      await meshRtc.resetVoiceSession();
      assert.equal(createdPcs[0].closed, true);
      assert.equal(createdPcs.length, 2);
      const resetSnap = meshRtc.getStatus();
      assert.equal(resetSnap.peerCount, 1);
      assert.equal(resetSnap.peers['peer-z'].localMuted, true);
      assert.equal(resetSnap.peers['peer-z'].remoteMicEnabled, true);
      assert.equal(resetSnap.peers['peer-z'].connectionState, 'connecting');
      assert.equal(resetSnap.peers['peer-z'].rttMs, null);

      meshRtc.cleanupAll();
      assert.equal(createdPcs[1].closed, true);
      assert.ok(voiceStatePushes.length >= 1);
      assert.ok(offersSent.length >= 1);
    } finally {
      (globalThis as Record<string, unknown>).RTCPeerConnection = prevRTC;
      (globalThis as Record<string, unknown>).document = prevDoc;
    }
  });

  // 11. Procedural & Daily Seeded Maze Generation
  await test('Procedural & Daily maze generator is deterministic across sizes and satisfies validator & mechanics enrichment', () => {
    const fixedDate = new Date(Date.UTC(2026, 11, 2, 15, 30, 0));
    const dailyA = getDailyMazeParams(fixedDate);
    const dailyB = getDailyMazeParams(fixedDate);
    assert.deepEqual(dailyA, dailyB);
    assert.equal(dailyA.seed, 'DAILY-20261202');
    assert.equal(dailyA.isDaily, true);

    const sizes = ['compact', 'standard', 'grand'] as const;
    for (const size of sizes) {
      const m1 = generateProceduralMaze({
        seed: 'CHRONO-77',
        difficulty: 'Hard',
        size,
        materialTheme: 'basalt',
        weather: 'rain',
      });
      const m2 = generateProceduralMaze({
        seed: 'chrono-77',
        difficulty: 'Hard',
        size,
        materialTheme: 'basalt',
        weather: 'rain',
      });
      assert.deepEqual(m1.layout, m2.layout);
      assert.equal(m1.isProcedural, true);
      assert.equal(validateMazeDefinition(m1).valid, true);
      assert.ok((m1.relics?.length ?? 0) >= 2);
      assert.ok((m1.gates?.length ?? 0) >= 1);
      assert.ok(m1.parTimesMs && m1.parTimesMs.gold < m1.parTimesMs.silver);
    }
  });

  // 12. Closed Gate Collision & Relic Hunt Seal
  await test('Closed exit seal blocks passage while relics remain and opens once exitUnlocked is true', () => {
    const maze = getMazeById('maze_001')!;
    const lockedState = createInitialWorldState(maze, { ...DEFAULT_MAZE_RULES, relicHunt: true });
    assert.equal(lockedState.exitUnlocked, false);

    const closedCoords = buildClosedGateCoordSet(maze, lockedState, true);
    const exitGateKey = `${maze.exitGate.x},${maze.exitGate.z}`;
    assert.equal(closedCoords.has(exitGateKey), true);
    assert.equal(isWallTile(maze, maze.exitGate.x, maze.exitGate.z, closedCoords), true);

    // Attempt to push through closed exitGate from interior tile right before exitGate
    const exitGateWorld = gridToWorld(maze, maze.exitGate, 0);
    const pushRes = resolveMazeCollision(
      maze,
      exitGateWorld.x,
      exitGateWorld.z - maze.cellSize * 0.45,
      PLAYER_RADIUS,
      closedCoords,
    );
    assert.equal(pushRes.collided, true);
    assert.ok(pushRes.z <= exitGateWorld.z - maze.cellSize / 2 - PLAYER_RADIUS + 1e-4);

    // Once unlocked, exitGate passes freely
    const openState = { ...lockedState, exitUnlocked: true };
    const openCoords = buildClosedGateCoordSet(maze, openState, true);
    assert.equal(openCoords.has(exitGateKey), false);
    const freeRes = resolveMazeCollision(
      maze,
      exitGateWorld.x,
      exitGateWorld.z,
      PLAYER_RADIUS,
      openCoords,
    );
    assert.equal(freeRes.collided, false);
  });

  // 13. MatchManager Co-op World Mechanics (Relics, Switch, Markers, Pings, Procedural Config)
  await test('MatchManager syncs lobby rules, procedural maps, relic collection, switches, trail markers, and world pings', async () => {
    const mm = new MatchManager();
    const procParams = {
      seed: 'SQUAD-TEST',
      difficulty: 'Medium' as const,
      size: 'compact' as const,
      materialTheme: 'limestone' as const,
      weather: 'clear' as const,
    };

    const created = mm.createPrivateMatch('host-1', 'proc_SQUAD-TEST', 'HostRunner', 0, procParams, {
      relicHunt: true,
      timeOfDay: 'night',
      weatherOverride: 'rain',
      ghostEnabled: false,
    });
    assert.equal(created.ok, true);
    // Sky/weather requests are normalized: every maze keeps its own atmosphere.
    assert.equal(created.data!.rules?.timeOfDay, 'preset');
    assert.equal(created.data!.rules?.weatherOverride, 'preset');
    assert.equal(created.data!.mazeDefinition?.isProcedural, true);

    // Host updates rules before start
    const cfgUpdate = mm.updateLobbyConfig('host-1', {
      rules: { timeOfDay: 'sunset', relicHunt: true },
    });
    assert.equal(cfgUpdate.ok, true);
    assert.equal(cfgUpdate.data!.rules?.timeOfDay, 'preset');

    const started = mm.startMatch('host-1');
    assert.equal(started.ok, true);
    // Skip the starting-gate intro for this movement test.
    (
      mm as unknown as { matches: Map<string, { startedAt: number }> }
    ).matches.get(started.data!.matchId)!.startedAt = Date.now() - 1000;
    const maze = started.data!.mazeDefinition!;
    assert.equal(started.data!.worldState?.exitUnlocked, false);

    // Helper: BFS across walkable tiles to move host cleanly step-by-step to any grid target
    const findGridPath = (fromX: number, fromZ: number, toX: number, toZ: number) => {
      const key = (x: number, z: number) => `${x},${z}`;
      const q: Array<{ x: number; z: number }> = [{ x: fromX, z: fromZ }];
      const prev = new Map<string, { x: number; z: number } | null>([[key(fromX, fromZ), null]]);
      while (q.length > 0) {
        const cur = q.shift()!;
        if (cur.x === toX && cur.z === toZ) {
          const out: Array<{ x: number; z: number }> = [];
          let p: { x: number; z: number } | null = cur;
          while (p) {
            out.push(p);
            p = prev.get(key(p.x, p.z)) ?? null;
          }
          return out.reverse();
        }
        for (const [dx, dz] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const nx = cur.x + dx;
          const nz = cur.z + dz;
          const k = key(nx, nz);
          if (prev.has(k)) continue;
          const inBounds =
            (nx >= 0 && nx < maze.width && nz >= 0 && nz < maze.height) ||
            isInStartingCourtyard(maze, nx, nz) ||
            isInExitAlcove(maze, nx, nz);
          if (!inBounds) continue;
          if (isWallTile(maze, nx, nz)) continue;
          prev.set(k, cur);
          q.push({ x: nx, z: nz });
        }
      }
      return [];
    };

    let seq = 1;
    let curGrid = { ...maze.spawns[0] };
    let curPos = gridToWorld(maze, curGrid, PLAYER_EYE_HEIGHT);

    const walkToGrid = async (target: { x: number; z: number }) => {
      const path = findGridPath(curGrid.x, curGrid.z, target.x, target.z);
      assert.ok(path.length > 0, `Expected path from ${curGrid.x},${curGrid.z} to ${target.x},${target.z}`);
      let lastRes: ReturnType<MatchManager['updatePlayerMovement']> = null;
      for (let i = 1; i < path.length; i++) {
        const wp = gridToWorld(maze, path[i], PLAYER_EYE_HEIGHT);
        const dist = Math.hypot(wp.x - curPos.x, wp.z - curPos.z);
        const substeps = Math.max(1, Math.ceil(dist / 0.45));
        for (let s = 1; s <= substeps; s++) {
          const tx = curPos.x + ((wp.x - curPos.x) * s) / substeps;
          const tz = curPos.z + ((wp.z - curPos.z) * s) / substeps;
          // The server now enforces a wall-clock travel budget, so a fast
          // test client must let the budget refill between small steps.
          for (let attempt = 0; attempt < 40; attempt++) {
            lastRes = mm.updatePlayerMovement('host-1', {
              x: tx,
              y: PLAYER_EYE_HEIGHT,
              z: tz,
              yaw: 0,
              pitch: 0,
              moving: true,
              sprinting: true,
              seq: seq++,
            });
            const p = lastRes?.player;
            if (p && Math.hypot(p.position.x - tx, p.position.z - tz) < 0.06) break;
            await new Promise((r) => setTimeout(r, 40));
          }
        }
        curPos = { ...wp };
        curGrid = { ...path[i] };
      }
      return lastRes;
    };

    // Walk to every relic and verify exitUnlocked flips true when all relics collected
    const relics = maze.relics ?? [];
    assert.ok(relics.length >= 2);
    for (const relic of relics) {
      await walkToGrid(relic.coord);
    }
    const snapAfterRelics = mm.getMatchSnapshot(started.data!.matchId)!;
    assert.equal(snapAfterRelics.worldState?.collectedRelicIds.length, relics.length);
    assert.equal(snapAfterRelics.worldState?.exitUnlocked, true);

    // If a switch exists, walk to it and pull it
    const sw = (maze.plates ?? []).find((p) => p.kind === 'switch');
    if (sw) {
      await walkToGrid(sw.coord);
      const swRes = mm.activateSwitch('host-1', sw.id);
      assert.equal(swRes.ok, true);
      assert.ok(swRes.data!.worldState.activeSwitchIds.includes(sw.id));
      assert.ok(swRes.data!.worldState.openGateIds.includes(sw.targetGateId));
    }

    // Trail marker & 3D World Ping
    const markerRes = mm.placeTrailMarker('host-1', 'flare', { x: curPos.x, y: 0.1, z: curPos.z }, { x: 0, y: 1, z: 0 });
    assert.equal(markerRes.ok, true);
    assert.equal(markerRes.data!.worldState.markers.length, 1);

    const pingRes = mm.sendWorldPing('host-1', {
      position: { x: curPos.x, y: 1.5, z: curPos.z },
      normal: { x: 0, y: 0, z: 1 },
      label: 'Check Gate',
      targetKind: 'gate',
    });
    assert.equal(pingRes.ok, true);
    assert.equal(pingRes.data!.ping.label, 'Check Gate');
  });

  // 14. Speedrun Medals & PB Ghost Trace Storage/Interpolation
  await test('evaluateMedal grades gold/silver/bronze/none and GhostStorage saves faster PBs and interpolates cleanly', () => {
    const par = { gold: 40_000, silver: 60_000, bronze: 90_000 };
    assert.equal(evaluateMedal(35_000, par), 'gold');
    assert.equal(evaluateMedal(55_000, par), 'silver');
    assert.equal(evaluateMedal(80_000, par), 'bronze');
    assert.equal(evaluateMedal(110_000, par), 'none');

    const storage = createMemoryStorage();
    assert.equal(buildGhostKey('maze_001', true), 'maze_001::relic');
    assert.equal(loadGhostTrace('maze_001', true, storage), null);

    const samples1 = [
      { t: 0, x: 0, z: -10, yaw: Math.PI },
      { t: 500, x: 0, z: -5, yaw: Math.PI },
      { t: 1000, x: 0, z: 0, yaw: Math.PI },
    ];
    const firstSave = saveGhostTraceIfPersonalBest('maze_001', true, 48_000, 'silver', samples1, undefined, storage);
    assert.equal(firstSave.saved, true);

    // Slower run must not overwrite existing PB
    const slowerSave = saveGhostTraceIfPersonalBest('maze_001', true, 55_000, 'silver', samples1, undefined, storage);
    assert.equal(slowerSave.saved, false);

    // Faster run overwrites PB
    const fasterSamples = [
      { t: 0, x: 0, z: -10, yaw: 0, moving: true, sprinting: false },
      { t: 500, x: 2, z: -8, yaw: 0, moving: true, sprinting: true },
      { t: 1000, x: 4, z: -6, yaw: 0, moving: true, sprinting: true },
    ];
    const fasterSave = saveGhostTraceIfPersonalBest('maze_001', true, 36_000, 'gold', fasterSamples, { exit: 36_000 }, storage);
    assert.equal(fasterSave.saved, true);
    assert.equal(fasterSave.previousBestMs, 48_000);

    const loaded = loadGhostTrace('maze_001', true, storage);
    assert.ok(loaded);
    assert.equal(loaded.bestTimeMs, 36_000);

    const mid = sampleGhostAtTime(loaded, 500);
    assert.ok(mid);
    assert.ok(Math.abs(mid.x - 2) < 1e-6);
    assert.ok(Math.abs(mid.z - -8) < 1e-6);
    assert.equal(mid.moving, true);
    assert.equal(mid.sprinting, true);
    assert.equal(mid.finished, false);

    const early = sampleGhostAtTime(loaded, 100);
    assert.ok(early);
    assert.equal(early.moving, true);
    assert.equal(early.sprinting, false);

    const end = sampleGhostAtTime(loaded, 1500);
    assert.ok(end);
    assert.equal(end.finished, true);
    assert.equal(end.moving, false);
    assert.equal(end.sprinting, false);

    // “Reset Local Progress” must also clear the PB ghost store.
    resetGhostTraces(storage);
    assert.equal(loadGhostTrace('maze_001', true, storage), null);
  });

  // 15. Fixed Sky & Weather per maze
  await test('Each maze has one fixed sky and weather, resolved deterministically', () => {
    assert.equal(DEFAULT_MAZE_RULES.timeOfDay, 'preset');
    assert.equal(DEFAULT_MAZE_RULES.weatherOverride, 'preset');

    const maze = getMazeById('maze_001')!;
    const a = resolveAtmosphere(maze, DEFAULT_MAZE_RULES);
    const b = resolveAtmosphere(maze, DEFAULT_MAZE_RULES);
    assert.deepEqual(a, b);
    assert.equal(a.timeOfDay, getMazeFixedTimeOfDay(maze));
    assert.ok(
      RANDOM_TIME_OF_DAY_OPTIONS.includes(
        a.timeOfDay as (typeof RANDOM_TIME_OF_DAY_OPTIONS)[number],
      ),
    );
    assert.equal(a.weather, maze.weather);

    // A seed must not reroll the maze atmosphere any more.
    assert.deepEqual(
      resolveAtmosphere(maze, DEFAULT_MAZE_RULES, 'seed-x'),
      resolveAtmosphere(maze, DEFAULT_MAZE_RULES, 'seed-y'),
    );

    // Different mazes can have different fixed skies.
    const other = getMazeById('maze_002')!;
    assert.ok(RANDOM_TIME_OF_DAY_OPTIONS.includes(getMazeFixedTimeOfDay(other)));

    const manual = resolveAtmosphere(maze, {
      timeOfDay: 'sunset',
      weatherOverride: 'snow',
    });
    assert.equal(manual.timeOfDay, 'sunset');
    assert.equal(manual.weather, 'snow');

    const mm = new MatchManager();
    const room = mm.createPrivateMatch('host-rand', 'maze_001', 'SkyExplorer', 0);
    assert.equal(room.ok, true);
    assert.equal(room.data!.rules?.timeOfDay, 'preset');
    assert.equal(room.data!.rules?.weatherOverride, 'preset');

    // Even an old client or a hand-crafted request cannot change the atmosphere.
    const manualRoom = mm.createPrivateMatch(
      'host-manual',
      'maze_001',
      'ManualSky',
      0,
      undefined,
      { timeOfDay: 'night', weatherOverride: 'rain' },
    );
    assert.equal(manualRoom.data!.rules.timeOfDay, 'preset');
    assert.equal(manualRoom.data!.rules.weatherOverride, 'preset');

    // Saved manual preferences are normalized back to the maze's own look.
    const memory = createMemoryStorage();
    memory.setItem(
      'labyrinth_brass_stone_settings_v4',
      JSON.stringify({ preferredTimeOfDay: 'night', preferredWeatherOverride: 'rain' }),
    );
    const loaded = loadSettings(memory);
    assert.equal(loaded.preferredTimeOfDay, 'preset');
    assert.equal(loaded.preferredWeatherOverride, 'preset');

    // A procedural seed keeps one weather forever.
    const seedParams = {
      seed: 'FIXED-WEATHER',
      difficulty: 'Medium' as const,
      size: 'compact' as const,
      materialTheme: 'limestone' as const,
    };
    assert.equal(generateProceduralMaze(seedParams).weather, generateProceduralMaze(seedParams).weather);
  });

  // 16. Staged Co-op Exit (waits for last player, one shared squad timer, allows re-entry to help, shifted joystick layout)
  await test('MatchManager waits for last co-op player to exit, shares one squad timer, allows re-entry plate help, and shifts default joystick', async () => {
    // Shifted joystick default (further right & higher than old 0.11, 0.78)
    assert.ok(DEFAULT_HUD_LAYOUT.controls.joystick.x > 0.12);
    assert.ok(DEFAULT_HUD_LAYOUT.controls.joystick.y < 0.76);

    const mm = new MatchManager();
    const maze = getMazeById('maze_001')!;
    const room = mm.createPrivateMatch('p1', maze.id, 'RunnerOne', 0, undefined, {
      relicHunt: false,
    });
    assert.equal(room.ok, true);
    const code = room.data!.roomCode!;
    const join = mm.joinPrivateMatch('p2', code, 'RunnerTwo', 1);
    assert.equal(join.ok, true);
    mm.setReady('p2', true);
    const started = mm.startMatch('p1');
    assert.equal(started.ok, true);

    const cs = maze.cellSize;
    const halfH = (maze.height * cs) / 2;
    const exitGateWorld = gridToWorld(maze, maze.exitGate, 0);

    // Step p1 just inside exit gate then through outside door using small valid steps
    let seq = 1;
    const stepPlayerTo = (playerId: string, tx: number, tz: number) => {
      for (let i = 0; i < 60; i++) {
        const snap = mm.getMatchSnapshot(room.data!.matchId)!;
        const p = snap.players.find((pl) => pl.id === playerId)!;
        const dx = tx - p.position.x;
        const dz = tz - p.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.08) break;
        const step = Math.min(dist, 0.35);
        const nx = p.position.x + (dx / dist) * step;
        const nz = p.position.z + (dz / dist) * step;
        const res = mm.updatePlayerMovement(playerId, {
          x: nx,
          y: PLAYER_EYE_HEIGHT,
          z: nz,
          yaw: 0,
          pitch: 0,
          moving: true,
          sprinting: true,
          seq: seq++,
        });
        if (res?.victorySnapshot || res?.playerExited) {
          return res;
        }
      }
      return null;
    };

    // Place p1 near south exit tile inside internal state via valid collision-free path or check direct short step from threshold
    const matchInternal = (mm as unknown as { matches: Map<string, { startedAt: number; runStartedAt?: number; players: Map<string, { position: { x: number; y: number; z: number } }> }> }).matches.get(room.data!.matchId)!;
    // Skip the starting-gate intro for this movement test; shared clock already running.
    matchInternal.startedAt = Date.now() - 1000;
    matchInternal.runStartedAt = Date.now() - 5000;
    matchInternal.players.get('p1')!.position = {
      x: exitGateWorld.x,
      y: PLAYER_EYE_HEIGHT,
      z: halfH + 0.1,
    };

    const p1ExitRes = stepPlayerTo('p1', exitGateWorld.x, halfH + 0.55);
    assert.ok(p1ExitRes?.playerExited, 'First player stepping outside should record exit');
    assert.equal(p1ExitRes?.victorySnapshot, undefined, 'Match must wait until last player finishes');
    const p1ExitAtMs = p1ExitRes!.playerExited!.elapsedMs;
    assert.ok(p1ExitAtMs >= 4900, 'exit notification uses the elapsed squad clock at that moment');
    assert.equal(
      p1ExitRes!.player.exitTimeMs,
      undefined,
      'co-op finisher has no frozen personal time while the squad timer keeps running',
    );
    assert.equal(p1ExitRes!.updatedSnapshot?.status, 'playing');

    await new Promise((r) => setTimeout(r, 25));

    // Finished p1 walks back INSIDE the maze to help teammate — movement must succeed and the shared clock keeps running
    const plate = maze.plates?.find((pl) => pl.kind === 'plate');
    if (plate) {
      const plateWorld = gridToWorld(maze, plate.coord, 0);
      matchInternal.players.get('p1')!.position = {
        x: plateWorld.x,
        y: PLAYER_EYE_HEIGHT,
        z: plateWorld.z - 0.15,
      };
      const helpRes = mm.updatePlayerMovement('p1', {
        x: plateWorld.x,
        y: PLAYER_EYE_HEIGHT,
        z: plateWorld.z,
        yaw: 0,
        pitch: 0,
        moving: true,
        sprinting: false,
        seq: seq++,
      });
      assert.ok(helpRes, 'Finished player must still be able to move inside maze to help');
      assert.equal(helpRes!.player.reachedExit, true);
      assert.equal(
        helpRes!.player.exitTimeMs,
        undefined,
        'Finisher exitTimeMs is only finalized when the last runner exits',
      );
      assert.ok(helpRes!.worldState?.activePlateIds.includes(plate.id), 'Finished helper must activate pressure plate for teammate');
    }

    // Now p2 steps outside -> triggers final victorySnapshot!
    matchInternal.players.get('p2')!.position = {
      x: exitGateWorld.x,
      y: PLAYER_EYE_HEIGHT,
      z: halfH + 0.1,
    };
    const p2ExitRes = stepPlayerTo('p2', exitGateWorld.x, halfH + 0.55);
    assert.ok(p2ExitRes?.playerExited);
    assert.ok(p2ExitRes?.victorySnapshot, 'Match victory triggers when the final runner exits');
    const finalSnap = p2ExitRes!.victorySnapshot!;
    assert.equal(finalSnap.status, 'completed');
    assert.ok(finalSnap.players.every((p) => p.reachedExit));
    const sharedTimes = new Set(finalSnap.players.map((p) => p.exitTimeMs));
    assert.equal(sharedTimes.size, 1, 'all co-op members receive the same final squad time');
    const sharedMs = [...sharedTimes][0]!;
    assert.ok(typeof sharedMs === 'number' && sharedMs > p1ExitAtMs, 'squad clock runs until the last member exits');
    assert.equal(finalSnap.winnerName, 'RunnerOne', 'first to exit still leads the squad');
    assert.equal(finalSnap.players.find((p) => p.id === 'p1')!.placement, 1);
    assert.equal(finalSnap.players.find((p) => p.id === 'p2')!.placement, 2);
  });

  // 17. Customizable Quick-Chat Macros validation, sanitization & key label formatting
  await test('Quick-chat macros sanitize bindings, reject reserved game keys, deduplicate keys, and format labels', () => {
    assert.ok(QUICK_CHAT_PHRASE_OPTIONS.includes('Need help at exit'));
    assert.ok(QUICK_CHAT_PHRASE_OPTIONS.includes('Found relic'));
    assert.equal(DEFAULT_QUICK_CHAT_MACROS.length, 6);

    // Reserved game keys are blocked from macro binding
    for (const reserved of ['KeyW', 'KeyR', 'KeyF', 'KeyG', 'KeyQ', 'KeyP', 'KeyV', 'KeyE', 'KeyC', 'KeyT', 'Space', 'Escape']) {
      assert.equal(isReservedGameKeyCode(reserved), true);
      assert.equal(isSupportedMacroKeyCode(reserved), false);
    }

    // Supported macro keys and formatted labels
    assert.equal(isSupportedMacroKeyCode('Digit7'), true);
    assert.equal(isSupportedMacroKeyCode('KeyZ'), true);
    assert.equal(isSupportedMacroKeyCode('F4'), true);
    assert.equal(formatMacroKeyLabel('Digit7'), '7');
    assert.equal(formatMacroKeyLabel('KeyZ'), 'Z');
    assert.equal(formatMacroKeyLabel('Numpad3'), 'Num 3');
    assert.equal(formatMacroKeyLabel(''), 'Unbound');

    // Sanitizer enforces uniqueness, preserves explicit unbound '', strips reserved keys, and keeps custom phrases
    const sanitized = sanitizeQuickChatMacros([
      { id: 'macro_1', keyCode: 'KeyZ', phrase: 'Need help at exit' },
      { id: 'macro_2', keyCode: 'KeyZ', phrase: 'Found relic' }, // duplicate KeyZ should be cleared
      { id: 'macro_3', keyCode: 'KeyW', phrase: 'Follow me' }, // reserved KeyW falls back to Digit3
      { id: 'macro_4', keyCode: '', phrase: 'Dead end' }, // intentionally unbound
      { id: 'macro_5', keyCode: 'Digit9', phrase: 'Opening gate now' },
      { id: 'macro_6', keyCode: 'Digit0', phrase: 'Wait up' },
    ]);
    assert.equal(sanitized[0].keyCode, 'KeyZ');
    assert.equal(sanitized[0].phrase, 'Need help at exit');
    assert.equal(sanitized[1].keyCode, '');
    assert.equal(sanitized[2].keyCode, 'Digit3');
    assert.equal(sanitized[3].keyCode, '');
    assert.equal(sanitized[4].keyCode, 'Digit9');
    assert.equal(sanitized[5].keyCode, 'Digit0');
  });

  // 18. Lantern Color palette presets & sanitization
  await test('Lantern color presets cover warm, natural, and cool tints and sanitize cleanly', () => {
    const tones = new Set(LANTERN_COLOR_PRESETS.map((p) => p.tone));
    assert.equal(tones.has('Warm'), true);
    assert.equal(tones.has('Natural'), true);
    assert.equal(tones.has('Cool'), true);
    assert.equal(DEFAULT_SETTINGS.lanternColor, 'warm');

    for (const preset of LANTERN_COLOR_PRESETS) {
      assert.match(preset.hex, /^#[0-9a-f]{6}$/i);
      assert.match(preset.spotHex, /^#[0-9a-f]{6}$/i);
      assert.match(preset.ambientHex, /^#[0-9a-f]{6}$/i);
      assert.ok(preset.kelvin >= 2000 && preset.kelvin <= 9000);
      assert.equal(sanitizeLanternColor(preset.id), preset.id);
      assert.deepEqual(getLanternColorPreset(preset.id), preset);
    }

    const warmMaxKelvin = Math.max(
      ...LANTERN_COLOR_PRESETS.filter((p) => p.tone === 'Warm').map((p) => p.kelvin),
    );
    const naturalKelvin = LANTERN_COLOR_PRESETS.find((p) => p.tone === 'Natural')!.kelvin;
    const coolMinKelvin = Math.min(
      ...LANTERN_COLOR_PRESETS.filter((p) => p.tone === 'Cool').map((p) => p.kelvin),
    );
    assert.ok(warmMaxKelvin < naturalKelvin && naturalKelvin < coolMinKelvin);

    assert.equal(sanitizeLanternColor('invalid_color'), 'warm');
    assert.equal(sanitizeLanternColor(undefined), 'warm');
  });

  // 19. Scoped Lantern Controls & Audio Settings page resets preserve unrelated settings
  await test('Lantern and Audio page reset defaults restore only their scoped settings', () => {
    const customSettings = {
      ...DEFAULT_SETTINGS,
      lanternColor: 'frost' as const,
      defaultLanternMode: 'spot' as const,
      torchBrightness: 1.5,
      torchFlicker: 'off' as const,
      masterVolume: 0.2,
      ambientVolume: 0.15,
      muted: true,
      showCompass: false,
      quickChatMacros: [{ id: 'macro_1', keyCode: 'KeyZ', phrase: 'Custom phrase' }],
    };

    // Resetting Lantern Controls preserves Audio, HUD compass, and macros
    const afterLanternReset = { ...customSettings, ...LANTERN_DEFAULT_VALUES };
    assert.equal(afterLanternReset.lanternColor, DEFAULT_SETTINGS.lanternColor);
    assert.equal(afterLanternReset.defaultLanternMode, DEFAULT_SETTINGS.defaultLanternMode);
    assert.equal(afterLanternReset.torchBrightness, DEFAULT_SETTINGS.torchBrightness);
    assert.equal(afterLanternReset.torchFlicker, DEFAULT_SETTINGS.torchFlicker);
    assert.equal(afterLanternReset.ambientVolume, 0.15);
    assert.equal(afterLanternReset.muted, true);
    assert.equal(afterLanternReset.showCompass, false);
    assert.equal(afterLanternReset.quickChatMacros[0].keyCode, 'KeyZ');

    // Resetting Audio Settings preserves Lantern, HUD compass, and macros
    const afterAudioReset = { ...customSettings, ...AUDIO_DEFAULT_VALUES };
    assert.equal(afterAudioReset.masterVolume, DEFAULT_SETTINGS.masterVolume);
    assert.equal(afterAudioReset.ambientVolume, DEFAULT_SETTINGS.ambientVolume);
    assert.equal(afterAudioReset.muted, DEFAULT_SETTINGS.muted);
    assert.equal(afterAudioReset.lanternColor, 'frost');
    assert.equal(afterAudioReset.defaultLanternMode, 'spot');
    assert.equal(afterAudioReset.showCompass, false);
    assert.equal(afterAudioReset.quickChatMacros[0].keyCode, 'KeyZ');
  });

  // 20. Footstep Sound style profiles, sanitization, AudioManager state, and Audio default reset
  await test('Footstep Sound options cover soft leather, hard boots, and quiet phantom cleanly', () => {
    const ids = FOOTSTEP_SOUND_OPTIONS.map((o) => o.id);
    assert.deepEqual(ids, ['soft_leather', 'hard_boots', 'quiet_phantom']);
    assert.equal(DEFAULT_SETTINGS.footstepSound, 'soft_leather');
    assert.equal(AUDIO_DEFAULT_VALUES.footstepSound, 'soft_leather');

    const phantom = getFootstepSoundOption('quiet_phantom');
    const leather = getFootstepSoundOption('soft_leather');
    const boots = getFootstepSoundOption('hard_boots');
    assert.ok(phantom.thumpMultiplier < leather.thumpMultiplier && leather.thumpMultiplier < boots.thumpMultiplier);
    assert.ok(phantom.tapMultiplier < leather.tapMultiplier && leather.tapMultiplier < boots.tapMultiplier);
    assert.ok(phantom.echoMultiplier < leather.echoMultiplier && leather.echoMultiplier < boots.echoMultiplier);

    assert.equal(sanitizeFootstepSound('hard_boots'), 'hard_boots');
    assert.equal(sanitizeFootstepSound('quiet_phantom'), 'quiet_phantom');
    assert.equal(sanitizeFootstepSound('unknown_style'), 'soft_leather');

    const audio = new AudioManager();
    assert.equal(audio.getFootstepSound(), 'soft_leather');
    audio.applySettings({
      ...DEFAULT_SETTINGS,
      footstepSound: 'quiet_phantom',
    });
    assert.equal(audio.getFootstepSound(), 'quiet_phantom');
    audio.setFootstepSound('hard_boots');
    assert.equal(audio.getFootstepSound(), 'hard_boots');
  });

  // 21. Quick-Ref keyword filtering and Handbook Back/breadcrumb page history
  await test('Quick-Ref keyword search filters controls accurately and page history navigates Back cleanly', () => {
    const allItems = QUICK_REF_CONTROL_GROUPS.flatMap((g) => g.items);
    assert.ok(allItems.length >= 12);
    const lanternItem = allItems.find((item) => item.id === 'lantern-toggle');
    assert.ok(lanternItem, 'Quick-Ref lists the lantern toggle');
    assert.match(lanternItem!.label, /starts OFF/i);
    assert.match(lanternItem!.label, /toggle ON \/ OFF/i);
    const mouseLookItem = allItems.find((item) => item.id === 'toggle-mouse-look');
    assert.ok(mouseLookItem && /double-click/i.test(mouseLookItem.label));
    const fullscreenItem = allItems.find((item) => item.id === 'toggle-fullscreen');
    assert.ok(fullscreenItem && fullscreenItem.label === 'Fullscreen ON / OFF');

    const lanternMatches = allItems.filter((item) =>
      matchesQuickRefQuery('lantern toggle', item.label, item.keyLabel, item.keywords),
    );
    assert.ok(lanternMatches.some((i) => i.id === 'lantern-toggle'));
    assert.equal(lanternMatches.some((i) => i.id === 'walk-strafe'), false);

    const sprintMatches = allItems.filter((item) =>
      matchesQuickRefQuery('shift', item.label, item.keyLabel, item.keywords),
    );
    assert.deepEqual(
      sprintMatches.map((i) => i.id),
      ['run-sprint'],
    );

    const noMatches = allItems.filter((item) =>
      matchesQuickRefQuery('nonexistent-xyz', item.label, item.keyLabel, item.keywords),
    );
    assert.equal(noMatches.length, 0);

    // Page history avoids self-push and consecutive duplicates, and pops cleanly
    let history: number[] = [];
    history = pushPageHistory(history, 0, 0);
    assert.deepEqual(history, []);
    history = pushPageHistory(history, 0, 5);
    history = pushPageHistory(history, 5, 6);
    assert.deepEqual(history, [0, 5]);
    const pop1 = popPageHistory(history);
    assert.equal(pop1.targetPage, 5);
    assert.deepEqual(pop1.nextHistory, [0]);
    const pop2 = popPageHistory(pop1.nextHistory);
    assert.equal(pop2.targetPage, 0);
    assert.deepEqual(pop2.nextHistory, []);
    const popEmpty = popPageHistory(pop2.nextHistory);
    assert.equal(popEmpty.targetPage, null);
  });

  // 22. Quick-Ref live search-term highlighting segmentation
  await test('splitTextBySearchTokens highlights matched tokens safely including special regex chars', () => {
    const emptySegs = splitTextBySearchTokens('Flashlight ON / OFF (16m)', '');
    assert.deepEqual(emptySegs, [{ text: 'Flashlight ON / OFF (16m)', highlighted: false }]);

    const multiSegs = splitTextBySearchTokens('Flashlight ON / OFF (16m)', 'light (16m)');
    assert.deepEqual(
      multiSegs.filter((s) => s.highlighted).map((s) => s.text),
      ['light', '(16m)'],
    );
    assert.equal(multiSegs.map((s) => s.text).join(''), 'Flashlight ON / OFF (16m)');

    const macroSegs = splitTextBySearchTokens('Need help at exit', 'EXIT');
    assert.deepEqual(macroSegs, [
      { text: 'Need help at ', highlighted: false },
      { text: 'exit', highlighted: true },
    ]);
  });

  // 29. Start board text never leaks the exit or hidden item locations
  await test('Start board text has no coordinates or hidden-location hints', () => {
    assert.equal(LOBBY_WELCOME_BOARD_TEXT.title, 'Welcome to Lantern Maze');
    assert.equal(
      LOBBY_WELCOME_BOARD_TEXT.goal,
      'Enjoy the game with your friends! Voice chat works best on a stable connection, so keep your network strong. The game is still growing with new mazes and features — thank you for playing and supporting us!',
    );
    assert.equal(LOBBY_WELCOME_BOARD_TEXT.rules.length, 0);
    assert.ok(LOBBY_WELCOME_BOARD_TEXT.goal.length <= 260, 'welcome message fits the board at body size');
    const ruleSets = [
      { ghost: false, marble: false, royale: false },
      { ghost: true, marble: true, royale: true },
    ];
    for (const maze of MAZES) {
      for (const rules of ruleSets) {
        for (const mode of ['solo', 'squad'] as const) {
          const ctx = { mode, rules };
          const board = buildStartBoardText(maze, ctx);
          assert.deepEqual(
            getStartBoardText(maze, ctx, true),
            LOBBY_WELCOME_BOARD_TEXT,
            `${maze.id} lobby board shows the static welcome message`,
          );
          assert.deepEqual(
            getStartBoardText(maze, ctx, false),
            board,
            `${maze.id} run board keeps the maze briefing`,
          );
          const full = [board.title, board.goal, ...board.rules].join(' ');
          const descriptive = [board.goal, ...board.rules].join(' ');
          assert.ok(board.title.length > 0, `${maze.id} has a title`);
          assert.ok(board.goal.length > 0, `${maze.id} has a goal`);
          assert.ok(
            !/\(\s*\d+\s*,\s*\d+\s*\)/.test(full) && !/\b\d+\s*[,;]\s*\d+\b/.test(full),
            `${maze.id} must not print grid coordinates`,
          );
          assert.ok(
            !/\b(north|south|east|west|left|right|behind you|straight ahead)\b/i.test(descriptive),
            `${maze.id} must not point toward a hidden location`,
          );
          if (rules.marble) {
            assert.ok(
              board.rules.some((r) => /marble/i.test(r)),
              `${maze.id} lists the marble rule when active`,
            );
          }
          if (rules.royale) {
            assert.ok(
              board.rules.some((r) => /royale|rival/i.test(r)),
              `${maze.id} lists the race rule when active`,
            );
          }
        }
      }
    }
  });

  // 30. Abuse filter: plain, leet and elided forms, clean text untouched
  await test('Profanity filter masks plain, leet and elided abuse and leaves clean text alone', () => {
    assert.equal(maskProfanity('Hello explorer, nice maze'), 'Hello explorer, nice maze');
    assert.equal(hasProfanity('Hello explorer'), false);
    assert.equal(maskProfanity('what the fuck'), 'what the f***');
    assert.equal(maskProfanity('sh1t happens'), 's*** happens');
    assert.equal(maskProfanity('f*ck this wall'), 'f*** this wall');
    assert.equal(maskProfanity('classic corridor'), 'classic corridor');
    assert.equal(hasProfanity('what the fuck'), true);

    const name = sanitizeDisplayName('fuck');
    assert.equal(name.valid, true);
    assert.equal(name.value, 'f***');
    assert.equal(sanitizeChatMessage('you shit').value, 'you s***');
  });

  // 31. Player report text is sanitized, complete and copy-only (no server storage)
  await test('Player report text is sanitized and includes room, explorer and time', () => {
    const report = buildPlayerReport({
      playerName: 'Mallory\n<script>',
      roomCode: 'ABC123',
      reason: 'spam\nmore',
      at: new Date('2026-01-02T03:04:05Z'),
    });
    assert.ok(report.includes('Explorer: Mallory script'));
    assert.ok(report.includes('Room code: ABC123'));
    assert.ok(report.includes('2026-01-02T03:04:05.000Z'));
    assert.ok(report.includes('Reason: spam more'));
    assert.ok(!report.includes('<script>'));
    assert.ok(report.includes('stored for up to 30 days'));
    assert.ok(report.includes(CONTACT_URL));
    assert.ok(!report.includes('Reports are not stored'));

    const fallback = buildPlayerReport({ playerName: '', roomCode: undefined });
    assert.ok(fallback.includes('Explorer: Unknown explorer'));
    assert.ok(fallback.includes('Room code: solo / no room'));
  });

  // 32. Progress backup round-trips and rejects/sanitizes bad input
  await test('Progress backup round-trips and sanitizes corrupt or malicious input', () => {
    const storage = createMemoryStorage();
    const profile = loadProfile(storage, 'Ariadne');
    const campaign = recordCampaignCompletion(
      loadCampaignProgress(storage),
      'maze_001',
      45000,
      storage,
    ).progress;
    const settings = loadSettings(storage);

    const backup = createBackup(profile, campaign, settings);
    const fromCode = importBackup(encodeBackupCode(backup));
    assert.equal(fromCode.profile.displayName, 'Ariadne');
    assert.ok(fromCode.campaign.completedMapIds.includes('maze_001'));
    assert.equal(fromCode.campaign.bestTimesMs['maze_001'], 45000);
    assert.equal(typeof fromCode.settings.graphicsQuality, 'string');

    const fromJson = importBackup(serializeBackup(backup));
    assert.deepEqual(fromJson.campaign.completedMapIds, fromCode.campaign.completedMapIds);
    assert.equal(fromJson.hadStars, true);

    // Corrupt, truncated, wrong-version and oversized inputs are rejected.
    assert.throws(() => importBackup('not a backup at all'));
    assert.throws(() => importBackup('{"format":"lantern-maze-backup"}'));
    assert.throws(() =>
      parseBackupInput(
        JSON.stringify({ format: 'lantern-maze-backup', version: 999, profile: {}, campaign: {}, settings: {} }),
      ),
    );
    assert.throws(() => importBackup('x'.repeat(MAX_BACKUP_CHARS + 1)));

    // Malicious fields are sanitized by the normal storage loaders.
    const malicious = JSON.parse(serializeBackup(backup)) as typeof backup;
    malicious.profile.displayName = '<script>alert(1)</script>';
    malicious.profile.colorIndex = 999;
    malicious.profile.characterId = 'not-a-character' as typeof backup.profile.characterId;
    malicious.profile.personalBests = { '../../etc/passwd': 1234, maze_001: -5 };
    malicious.campaign.bestTimesMs = { '../evil': 1, maze_002: -10 };
    malicious.settings.hudLayout.controls.joystick.x = 99;
    const safe = restoreBackup(malicious);
    assert.ok(!safe.profile.displayName.includes('<'));
    assert.equal(safe.profile.colorIndex, 7);
    assert.equal(safe.profile.characterId, 'fox-scout');
    assert.equal(safe.profile.personalBests['../../etc/passwd'], undefined);
    assert.equal(safe.profile.personalBests['maze_001'], undefined);
    assert.equal(safe.campaign.bestTimesMs['../evil'], undefined);
    assert.ok(safe.settings.hudLayout.controls.joystick.x <= 0.94);
  });

  // 33. Starting gate holds the closed gate line for GATE_INTRO_MS while players roam the plaza,
  // then the run clock starts only on maze entry
  await test('Starting gate blocks the closed gate for 10 seconds while plaza movement works, and the run clock starts only on maze entry', () => {
    assert.equal(GATE_INTRO_MS, 10_000);
    const mm = new MatchManager();
    const room = mm.createPrivateMatch('gate-1', 'maze_001', 'GateRunner', 0, undefined, {
      relicHunt: false,
    });
    assert.ok(room.ok);
    const started = mm.startMatch('gate-1');
    assert.ok(started.ok);
    const startedAt = started.data!.startedAt!;
    assert.ok(startedAt > Date.now(), 'gate opening time is in the future during the intro');
    assert.ok(startedAt - Date.now() > GATE_INTRO_MS - 250, 'the intro lasts 10 seconds');
    assert.ok(startedAt - Date.now() <= GATE_INTRO_MS + 100);
    assert.equal(started.data!.runStartedAt, undefined, 'the run clock is not running during the gate intro');

    const maze = getMazeById('maze_001')!;
    const gatePos = gridToWorld(maze, maze.entranceGate, PLAYER_EYE_HEIGHT);
    const plaza = getLobbyPlazaBounds(maze);
    const plazaMove = mm.updatePlayerMovement('gate-1', {
      x: gatePos.x,
      y: PLAYER_EYE_HEIGHT,
      z: gatePos.z - maze.cellSize * 2.5,
      yaw: 0,
      pitch: 0,
      moving: true,
      sprinting: false,
      seq: 1,
    });
    assert.ok(plazaMove, 'movement works in the starting plaza during the countdown');
    assert.equal(plazaMove!.updatedSnapshot, undefined, 'countdown movement is not reported as an error');
    assert.ok(
      plazaMove!.player?.position.z <= plaza.gateLockZ,
      'plaza movement during the countdown stays in front of the locked gate line',
    );

    const blocked = mm.updatePlayerMovement('gate-1', {
      x: gatePos.x,
      y: PLAYER_EYE_HEIGHT,
      z: gatePos.z + 1,
      yaw: 0,
      pitch: 0,
      moving: true,
      sprinting: false,
      seq: 2,
    });
    assert.ok(blocked, 'movement is processed during the countdown');
    assert.ok(
      blocked!.player!.position.z <= plaza.gateLockZ,
      'the closed starting gate still blocks entry into the maze during the countdown',
    );
    assert.equal(
      mm.getMatchSnapshot(room.data!.matchId)!.runStartedAt,
      undefined,
      'the run clock is still untouched while the gate is closed',
    );

    (
      mm as unknown as { matches: Map<string, { startedAt: number }> }
    ).matches.get(room.data!.matchId)!.startedAt = Date.now() - 1;
    const allowed = mm.updatePlayerMovement('gate-1', {
      x: gatePos.x,
      y: PLAYER_EYE_HEIGHT,
      z: gatePos.z + 1,
      yaw: 0,
      pitch: 0,
      moving: true,
      sprinting: false,
      seq: 3,
    });
    assert.ok(allowed, 'movement works after the gate opens');
    assert.equal(
      mm.getMatchSnapshot(room.data!.matchId)!.runStartedAt,
      undefined,
      'the gate opening alone does not start the run clock',
    );

    // Move the runner fully inside, then confirm the clock starts and the gate seals behind them.
    const internal = (
      mm as unknown as {
        matches: Map<
          string,
          {
            players: Map<
              string,
              { position: { x: number; y: number; z: number }; lastMoveAt: number }
            >;
          }
        >;
      }
    ).matches.get(room.data!.matchId)!;
    const inside = gridToWorld(maze, { x: maze.entranceGate.x, z: 1 }, PLAYER_EYE_HEIGHT);
    const runner = internal.players.get('gate-1')!;
    runner.position = { x: inside.x, y: PLAYER_EYE_HEIGHT, z: inside.z };
    runner.lastMoveAt = Date.now() - 300;
    const entryMoveAt = Date.now();
    const entered = mm.updatePlayerMovement('gate-1', {
      x: inside.x,
      y: PLAYER_EYE_HEIGHT,
      z: inside.z,
      yaw: 0,
      pitch: 0,
      moving: true,
      sprinting: false,
      seq: 4,
    });
    assert.ok(entered);
    const enteredSnap = mm.getMatchSnapshot(room.data!.matchId)!;
    assert.ok(
      typeof enteredSnap.runStartedAt === 'number' &&
        enteredSnap.runStartedAt >= entryMoveAt &&
        enteredSnap.runStartedAt <= Date.now(),
      'entering the maze starts the run clock',
    );
    assert.equal(entered!.updatedSnapshot?.runStartedAt, enteredSnap.runStartedAt);
    const sealed = enteredSnap;
    assert.ok(sealed.startGateClosedAt, 'the start gate seals once everyone is inside');

    const courtyard = gridToWorld(maze, { x: maze.entranceGate.x, z: -1 }, PLAYER_EYE_HEIGHT);
    runner.lastMoveAt = Date.now() - 300;
    mm.updatePlayerMovement('gate-1', {
      x: courtyard.x,
      y: PLAYER_EYE_HEIGHT,
      z: courtyard.z,
      yaw: 0,
      pitch: 0,
      moving: true,
      sprinting: true,
      seq: 5,
    });
    const after = mm.getMatchSnapshot(room.data!.matchId)!;
    const pos = after.players.find((p) => p.id === 'gate-1')!.position;
    assert.ok(
      pos.z > -((maze.height * maze.cellSize) / 2),
      'the sealed start gate blocks leaving the maze',
    );
  });

  await test('Weekly challenge is deterministic per ISO week and grows a consecutive streak', () => {
    const monday = getWeeklyMazeParams(new Date('2026-12-14T10:00:00Z'));
    const friday = getWeeklyMazeParams(new Date('2026-12-18T22:00:00Z'));
    assert.equal(monday.seed, friday.seed);
    assert.equal(monday.weeklyWeekKey, friday.weeklyWeekKey);
    assert.equal(monday.isWeekly, true);
    assert.equal(monday.isDaily, undefined);

    const nextWeek = getWeeklyMazeParams(new Date('2026-12-21T10:00:00Z'));
    assert.notEqual(monday.seed, nextWeek.seed);
    assert.ok(isPreviousIsoWeek(monday.weeklyWeekKey!, nextWeek.weeklyWeekKey!));

    let record: WeeklyChallengeRecord = { lastWeekKey: null, streak: 0, bestMs: null };
    record = applyWeeklyCompletion(record, monday.weeklyWeekKey!, 90_000).record;
    assert.equal(record.streak, 1);
    record = applyWeeklyCompletion(record, nextWeek.weeklyWeekKey!, 80_000).record;
    assert.equal(record.streak, 2);
    // Replaying the same week does not inflate the streak, but a faster time updates the best.
    record = applyWeeklyCompletion(record, nextWeek.weeklyWeekKey!, 70_000).record;
    assert.equal(record.streak, 2);
    assert.equal(record.bestMs, 70_000);
    // Missing a week starts over.
    const later = getWeeklyMazeParams(new Date('2027-01-11T10:00:00Z'));
    record = applyWeeklyCompletion(record, later.weeklyWeekKey!, 60_000).record;
    assert.equal(record.streak, 1);
  });

  await test('Procedural Daily/Weekly completions persist locally and stay deduped', () => {
    const storage = createMemoryStorage();
    assert.deepEqual(loadProceduralCompletions(storage), []);

    const first = recordProceduralCompletion('daily_20261215', storage);
    assert.deepEqual(first, ['daily_20261215']);
    const second = recordProceduralCompletion('weekly_2026W51', storage);
    assert.deepEqual(second, ['daily_20261215', 'weekly_2026W51']);

    // Replaying an already completed run does not duplicate it.
    const repeated = recordProceduralCompletion('daily_20261215', storage);
    assert.deepEqual(repeated, ['daily_20261215', 'weekly_2026W51']);

    // A corrupt store fails closed instead of losing the rest of the game.
    storage.setItem('labyrinth_procedural_completions_v1', '{broken');
    assert.deepEqual(loadProceduralCompletions(storage), []);
  });

  await test('Device Mode defaults to Mobile and migrates old touch-control values', () => {
    assert.equal(DEFAULT_SETTINGS.touchControls, 'mobile');
    const storage = createMemoryStorage();
    const cases: [string, 'mobile' | 'pc'][] = [
      ['off', 'pc'],
      ['auto', 'mobile'],
      ['on', 'mobile'],
      ['mobile', 'mobile'],
      ['pc', 'pc'],
      ['unexpected', 'mobile'],
    ];
    for (const [saved, expected] of cases) {
      storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ touchControls: saved }));
      assert.equal(loadSettings(storage).touchControls, expected, `migrate "${saved}"`);
    }
  });

  await test('Ghost challenge codes round-trip and reject tampered input', async () => {
    const trace = {
      key: buildGhostKey('maze_001', false),
      mazeId: 'maze_001',
      bestTimeMs: 42_000,
      medal: 'silver' as const,
      updatedAt: Date.now(),
      samples: [
        { t: 0, x: 1, z: 2, yaw: 0, moving: true, sprinting: false },
        { t: 1000, x: 5, z: 6, yaw: 0.5, moving: true, sprinting: true },
      ],
    };
    const code = await encodeGhostChallenge(trace, false);
    assert.ok(code.startsWith('LMG1.'));
    const decoded = await decodeGhostChallenge(code);
    assert.ok(decoded);
    assert.equal(decoded!.trace.mazeId, 'maze_001');
    assert.equal(decoded!.trace.samples.length, 2);
    assert.equal(decoded!.relicHunt, false);
    assert.equal(await decodeGhostChallenge('LMG1.not-valid'), null);
    assert.equal(await decodeGhostChallenge('garbage'), null);
  });

  await test('Earnable badges unlock only from real progress', () => {
    const storage = createMemoryStorage();
    const profile = loadProfile(storage);
    const campaign = loadCampaignProgress(storage);
    assert.equal(computeUnlocks({ profile, campaign, weeklyStreak: 0 }).filter((b) => b.unlocked).length, 0);

    campaign.completedMapIds = MAZES.slice(0, 8).map((m) => m.id);
    profile.matchesCompleted = 3;
    const badges = computeUnlocks({ profile, campaign, weeklyStreak: 1 });
    const byId = new Map(badges.map((b) => [b.id, b.unlocked]));
    assert.equal(byId.get('first-light'), true);
    assert.equal(byId.get('pathfinder'), true);
    assert.equal(byId.get('deep-diver'), false);
    assert.equal(byId.get('weekly-spark'), true);
    assert.equal(byId.get('weekly-regular'), false);
  });

  await test('Invite links normalize and reject unsafe room codes', () => {
    assert.equal(normalizeRoomCode(' a9v9u5 '), 'A9V9U5');
    assert.equal(normalizeRoomCode('ab'), null);
    assert.equal(normalizeRoomCode('ABCDEFG'), null);
    assert.equal(normalizeRoomCode('<script>'), null);
    assert.equal(normalizeRoomCode(42), null);
    assert.equal(buildInviteUrl('A9V9U5', 'https://play.test'), 'https://play.test/?room=A9V9U5');
  });

  await test('Squad renames sync to the roster and return-to-room reopens the same room', () => {
    const mm = new MatchManager();
    const maze = getMazeById('maze_001')!;
    const room = mm.createPrivateMatch('host', maze.id, 'Host', 0, undefined, {
      relicHunt: false,
    });
    assert.ok(room.ok && room.data?.roomCode);
    const code = room.data!.roomCode!;
    const matchId = room.data!.matchId;
    assert.ok(mm.joinPrivateMatch('guest', code, 'Guest', 1).ok);

    // Rename + restyle while the room is waiting reaches everyone through the roster.
    const newCharacter = CHARACTER_IDS[1];
    const renamed = mm.updatePlayerIdentity('guest', {
      displayName: '  Renamed Guest  ',
      colorIndex: 5,
      characterId: newCharacter,
    });
    assert.ok(renamed.ok && renamed.data);
    const renamedGuest = renamed.data!.players.find((p) => p.id === 'guest')!;
    assert.equal(renamedGuest.displayName, 'Renamed Guest');
    assert.equal(renamedGuest.colorIndex, 5);
    assert.equal(renamedGuest.characterId, newCharacter);

    // Invalid names/colours are rejected, and mid-run renames wait for the next room.
    assert.equal(mm.updatePlayerIdentity('guest', { displayName: 'bad!name' }).code, 'INVALID_NAME');
    assert.equal(mm.updatePlayerIdentity('guest', { displayName: 'Fine', colorIndex: 9 }).code, 'INVALID_COLOR');
    assert.equal(mm.updatePlayerIdentity('stranger', { displayName: 'Fine' }).code, 'NOT_IN_MATCH');

    mm.setReady('guest', true);
    assert.ok(mm.startMatch('host').ok);
    assert.equal(
      mm.updatePlayerIdentity('guest', { displayName: 'During Run' }).code,
      'MATCH_IN_PROGRESS',
    );

    // Finish both runners so the match reaches 'completed'.
    const internal = (
      mm as unknown as {
        matches: Map<
          string,
          {
            startedAt: number;
            players: Map<string, { position: { x: number; y: number; z: number } }>;
          }
        >;
      }
    ).matches.get(matchId)!;
    internal.startedAt = Date.now() - 5000;

    const cs = maze.cellSize;
    const halfH = (maze.height * cs) / 2;
    const exitGateWorld = gridToWorld(maze, maze.exitGate, 0);
    let seq = 1;
    const stepOutside = (playerId: string) => {
      internal.players.get(playerId)!.position = {
        x: exitGateWorld.x,
        y: PLAYER_EYE_HEIGHT,
        z: halfH + 0.1,
      };
      for (let i = 0; i < 20; i++) {
        const snap = mm.getMatchSnapshot(matchId)!;
        const p = snap.players.find((pl) => pl.id === playerId)!;
        const dz = halfH + 0.55 - p.position.z;
        const step = Math.min(Math.abs(dz), 0.35) * Math.sign(dz);
        if (Math.abs(dz) < 0.05) break;
        const res = mm.updatePlayerMovement(playerId, {
          x: p.position.x,
          y: PLAYER_EYE_HEIGHT,
          z: p.position.z + step,
          yaw: 0,
          pitch: 0,
          moving: true,
          sprinting: true,
          seq: seq++,
        });
        if (res?.playerExited || res?.victorySnapshot) return res;
      }
      return null;
    };
    assert.ok(stepOutside('host')?.playerExited);
    const finalExit = stepOutside('guest');
    assert.ok(finalExit?.victorySnapshot, 'last runner completes the match');
    assert.equal(finalExit!.victorySnapshot!.status, 'completed');

    // A completed room is a dead end for newcomers...
    assert.equal(mm.joinPrivateMatch('late', code, 'Late').code, 'MATCH_IN_PROGRESS');

    // ...until any member sends the party back to the room.
    const back = mm.returnToRoom('guest');
    assert.ok(back.ok && back.data);
    assert.equal(back.data!.matchId, matchId);
    assert.equal(back.data!.roomCode, code);
    assert.equal(back.data!.mazeId, maze.id);
    assert.equal(back.data!.status, 'waiting');
    assert.equal(back.data!.winnerId, undefined);
    assert.equal(back.data!.completedAt, undefined);
    assert.equal(back.data!.startedAt, undefined);
    assert.equal(back.data!.runStartedAt, undefined);
    for (const p of back.data!.players) {
      assert.equal(p.reachedExit, false, 'run progress cleared');
      assert.equal(p.exitTimeMs, undefined);
      assert.equal(p.ready, false, 'everyone must ready up again');
      const spawn = getSpawnWorldPosition(maze, p.spawnIndex, PLAYER_EYE_HEIGHT);
      assert.ok(Math.abs(p.position.x - spawn.x) < 0.001);
      assert.ok(Math.abs(p.position.z - spawn.z) < 0.001);
    }
    // The same room now accepts newcomers again.
    const rejoin = mm.joinPrivateMatch('late', code, 'Late');
    assert.ok(rejoin.ok);
    assert.equal(rejoin.data!.players.length, 3);

    // Repeated calls are safe.
    assert.ok(mm.returnToRoom('host').ok);
  });

  await test('World pings are sanitized and markers/pings stay near the player', () => {
    const mm = new MatchManager();
    const maze = getMazeById('maze_001')!;
    const room = mm.createPrivateMatch('pinger', maze.id, 'Pinger', 0);
    assert.ok(room.ok && room.data);
    const matchId = room.data!.matchId;
    assert.ok(mm.startMatch('pinger').ok);
    const spawn = mm.getMatchSnapshot(matchId)!.players[0].position;

    // Control characters and angle brackets are stripped and whitespace collapsed.
    const ping = mm.sendWorldPing('pinger', {
      position: { x: spawn.x, y: 1.2, z: spawn.z },
      normal: { x: 0, y: 1, z: 0 },
      label: '  <b>Look\nHere</b>  ',
      targetKind: 'wall',
    });
    assert.ok(ping.ok);
    assert.equal(ping.data!.ping.label, 'bLookHere/b');

    // A non-text label falls back instead of producing an empty marker.
    const blank = mm.sendWorldPing('pinger', {
      position: { x: spawn.x, y: 1.2, z: spawn.z },
      normal: { x: 0, y: 1, z: 0 },
      label: '   ',
      targetKind: 'floor',
    });
    assert.equal(blank.data!.ping.label, 'Look Here');

    // Pings and markers dropped far from the player's body are rejected outright.
    const farPing = mm.sendWorldPing('pinger', {
      position: { x: spawn.x + 120, y: 1.2, z: spawn.z },
      normal: { x: 0, y: 1, z: 0 },
      label: 'Exit Door',
      targetKind: 'exit',
    });
    assert.equal(farPing.code, 'TOO_FAR');
    const farMarker = mm.placeTrailMarker(
      'pinger',
      'flare',
      { x: spawn.x + 30, y: 0.1, z: spawn.z },
      { x: 0, y: 1, z: 0 },
    );
    assert.equal(farMarker.code, 'TOO_FAR');
    // Nearby markers still work.
    const nearMarker = mm.placeTrailMarker(
      'pinger',
      'chalk',
      { x: spawn.x + 1, y: 0.1, z: spawn.z },
      { x: 0, y: 1, z: 0 },
    );
    assert.ok(nearMarker.ok);
  });

  await test('Rematch rejects one connected racer and rolls the room back to the victory screen', () => {
    const mm = new MatchManager();
    const maze = getMazeById('maze_001')!;
    const room = mm.createPrivateMatch('host', maze.id, 'Host', 0, undefined, {
      royale: true,
    });
    const matchId = room.data!.matchId;
    const code = room.data!.roomCode!;
    assert.ok(mm.joinPrivateMatch('guest', code, 'Guest', 1).ok);
    mm.setReady('guest', true);
    assert.ok(mm.startMatch('host').ok);

    const internal = (
      mm as unknown as {
        matches: Map<
          string,
          {
            status: string;
            players: Map<string, { connected: boolean; ready: boolean }>;
          }
        >;
      }
    ).matches.get(matchId)!;
    // Simulate the run ending after the guest dropped: the room is completed,
    // but only one connected racer remains.
    internal.status = 'completed';
    internal.players.get('guest')!.connected = false;
    internal.players.get('host')!.ready = false;

    const rematch = mm.rematch('host');
    assert.equal(rematch.code, 'NOT_ENOUGH_PLAYERS');
    assert.equal(internal.status, 'completed', 'failed rematch must not half-reset the room');
    assert.equal(internal.players.get('host')!.ready, false, 'ready flags are restored');
  });

  // 39b. Reconnect/rejoin, kick integrity, rule-change position reset and co-op PB guard.
  await test('Voice volume setting defaults safely, migrates old saves and clamps bad values', () => {
    const storage = createMemoryStorage();
    assert.equal(loadSettings(storage).voiceVolume, 0.85);
    storage.setItem(
      'labyrinth_brass_stone_settings_v4',
      JSON.stringify({ displayName: 'OldSave', masterVolume: 0.6 }),
    );
    assert.equal(loadSettings(storage).voiceVolume, 0.85, 'missing voiceVolume migrates to the default');
    storage.setItem(
      'labyrinth_brass_stone_settings_v4',
      JSON.stringify({ voiceVolume: 9 }),
    );
    assert.equal(loadSettings(storage).voiceVolume, 1, 'out-of-range voiceVolume is clamped');
  });

  await test('A reconnecting player reclaims their live seat by session id; kicks are locked during a run and bans survive a socket change', () => {
    const mm = new MatchManager();
    const room = mm.createPrivateMatch(
      'host',
      'maze_001',
      'Host',
      0,
      undefined,
      { relicHunt: false },
      undefined,
      'session-host-0001',
    );
    assert.ok(room.ok && room.data?.roomCode);
    const code = room.data!.roomCode!;
    const joined = mm.joinPrivateMatch(
      'guest',
      code,
      'Guest',
      1,
      undefined,
      'session-guest-0001',
    );
    assert.ok(joined.ok);
    mm.setReady('guest', true);
    assert.ok(mm.startMatch('host').ok);

    // Simulate a disconnect/refresh: the socket id disappears from the room.
    const left = mm.leaveMatch('guest');
    assert.equal(left?.snapshot?.status, 'playing');
    assert.equal(
      left!.snapshot!.players.find((p) => p.id === 'guest')!.connected,
      false,
      'seat is held while the player is disconnected',
    );

    // The new socket reclaims the same seat with a new socket id.
    const rejoined = mm.rejoinMatch('guest-new-socket', code, 'session-guest-0001');
    assert.equal(rejoined.ok, true, rejoined.error);
    assert.equal(rejoined.data!.status, 'playing');
    const reclaimed = rejoined.data!.players.find((p) => p.id === 'guest-new-socket');
    assert.ok(reclaimed, 'seat is rebound to the new socket id');
    assert.equal(reclaimed!.connected, true);
    assert.equal(rejoined.data!.players.length, 2, 'no duplicate player created');

    // A wrong session id cannot steal a seat.
    const hijack = mm.rejoinMatch('intruder', code, 'session-wrong-0001');
    assert.equal(hijack.ok, false);
    assert.equal(hijack.code, 'REJOIN_FAILED');

    // Host cannot kick a teammate once the run is live (winner/roster integrity).
    const liveKick = mm.kickPlayer('host', 'guest-new-socket');
    assert.equal(liveKick.ok, false);
    assert.equal(liveKick.code, 'MATCH_IN_PROGRESS');

    // In the waiting room the ban follows the client session, not just the socket id.
    const lobby = new MatchManager();
    const lroom = lobby.createPrivateMatch(
      'h',
      'maze_001',
      'Host',
      0,
      undefined,
      undefined,
      undefined,
      'session-host-0002',
    );
    const lcode = lroom.data!.roomCode!;
    assert.ok(lobby.joinPrivateMatch('g', lcode, 'Guest', 1, undefined, 'session-guest-0002').ok);
    assert.ok(lobby.kickPlayer('h', 'g').ok);
    const banBypass = lobby.joinPrivateMatch(
      'g-reconnected',
      lcode,
      'Guest',
      1,
      undefined,
      'session-guest-0002',
    );
    assert.equal(banBypass.ok, false);
    assert.equal(banBypass.code, 'BANNED', 'reconnecting with a new socket id does not clear the ban');

    assert.ok(/^[A-Za-z0-9_-]{8,64}$/.test(sanitizeClientSessionId('session-ok-1234')));
    assert.notEqual(sanitizeClientSessionId('<bad>'), '<bad>', 'invalid session ids are replaced');
  });

  await test('Changing lobby rules resets positions out of newly closed gates; waiting-room rematch starts the run', () => {
    const mm = new MatchManager();
    const room = mm.createPrivateMatch('host', 'maze_001', 'Host', 0, undefined, {
      relicHunt: false,
    });
    const code = room.data!.roomCode!;
    assert.ok(mm.joinPrivateMatch('guest', code, 'Guest', 1).ok);
    const maze = getMazeById('maze_001')!;
    const internal = (
      mm as unknown as {
        matches: Map<string, { players: Map<string, { position: { x: number; y: number; z: number } }> }>;
      }
    ).matches.get(room.data!.matchId)!;
    // Move the guest away from spawn, then toggle Relic Hunt (closes gates).
    internal.players.get('guest')!.position = { x: 999, y: 1.6, z: 999 };
    const changed = mm.updateLobbyConfig('host', { rules: { relicHunt: true } });
    assert.ok(changed.ok);
    const guest = changed.data!.players.find((p) => p.id === 'guest')!;
    const spawn = getSpawnWorldPosition(maze, guest.spawnIndex, PLAYER_EYE_HEIGHT);
    assert.ok(Math.abs(guest.position.x - spawn.x) < 0.001, 'guest returned to spawn after rule change');
    assert.ok(Math.abs(guest.position.z - spawn.z) < 0.001);

    // Rematch on a room that already auto-returned to waiting still starts a run.
    const waitingRematch = mm.rematch('host');
    assert.equal(waitingRematch.ok, true, waitingRematch.error);
    assert.equal(waitingRematch.data!.status, 'playing');
  });

  await test('Co-op shared squad time never overwrites personal or campaign bests', () => {
    const storage = createMemoryStorage();
    const profile = loadProfile(storage, 'CoopRunner');
    const rec = recordProfileMatchCompletion(profile, 'maze_001', 95000, storage, {
      recordPersonalBest: false,
    });
    assert.equal(rec.isNewBest, false);
    assert.equal(rec.profile.matchesCompleted, 1, 'completion still counts');
    assert.equal(rec.profile.personalBests['maze_001'], undefined, 'no personal best from shared time');

    let campaign = loadCampaignProgress(storage);
    const camp = recordCampaignCompletion(campaign, 'maze_001', 95000, storage, {
      recordPersonalBest: false,
    });
    campaign = camp.progress;
    assert.equal(camp.isNewBest, false);
    assert.equal(campaign.bestTimesMs['maze_001'], undefined);
    assert.ok(campaign.completedMapIds.includes('maze_001'), 'completion still unlocks the next level');
  });

  // 40-44. Security hardening: invisible-character stripping, procedural whitelist,
  // WebRTC payload caps, per-IP attach limits and the ghost decompression cap.
  await test('Sanitizers strip bidi/zero-width spoofing and mask names normally', () => {
    const spoof = sanitizeDisplayName('Host\u202Eevil\u200Bname');
    assert.equal(spoof.valid, true);
    assert.ok(!/[\u202A-\u202E\u200B-\u200F\uFEFF]/.test(spoof.value), 'invisible characters removed');
    const chat = sanitizeChatMessage('Hello\u2066there\u2069');
    assert.equal(chat.valid, true);
    assert.ok(!/[\u2066-\u2069]/.test(chat.value));
    assert.equal(sanitizeDisplayName('\u202E\u202D\u202C').valid, false, 'invisible-only names are rejected');
  });

  await test('Procedural maze requests are whitelisted before generation', () => {
    const good = sanitizeProceduralParams({
      seed: 'DAILY-2026',
      difficulty: 'Hard',
      size: 'standard',
      materialTheme: 'stone',
    });
    // 'stone' is not a material theme, so the whitelist rejects the whole request.
    assert.equal(good, null);
    const valid = sanitizeProceduralParams({
      seed: 'DAILY-2026',
      difficulty: 'Hard',
      size: 'standard',
      materialTheme: 'limestone',
    });
    assert.ok(valid);
    assert.equal(sanitizeProceduralParams({
      seed: 'x'.repeat(33),
      difficulty: 'Hard',
      size: 'standard',
      materialTheme: 'limestone',
    }), null, 'oversized seeds rejected');
    assert.equal(sanitizeProceduralParams({
      seed: 'ok',
      difficulty: 'Impossible',
      size: 'standard',
      materialTheme: 'limestone',
    }), null, 'unknown difficulty rejected');
  });

  await test('WebRTC signalling payloads are type-checked and size-capped', () => {
    assert.ok(sanitizeSessionDescription({ type: 'offer', sdp: 'v=0' }));
    assert.equal(sanitizeSessionDescription({ type: 'offer', sdp: 'x'.repeat(12_001) }), null);
    assert.equal(sanitizeSessionDescription({ type: 'nope', sdp: 'v=0' }), null);
    assert.equal(sanitizeSessionDescription({ type: 'offer', sdp: 42 }), null);
    assert.ok(sanitizeIceCandidate({ candidate: 'candidate:1 1 UDP 1 1.2.3.4 1 typ host' }));
    assert.equal(sanitizeIceCandidate({ candidate: 'x'.repeat(1_001) }), null);
    assert.equal(sanitizeIceCandidate({ candidate: { nested: true } }), null);
    assert.ok(sanitizeIceCandidate({ candidate: '', sdpMid: 'audio', sdpMLineIndex: 0 }));
  });

  await test('Per-IP connection caps and upgrade budgets are enforced by MiniIO', () => {
    const io = new MiniIO<ClientToServerEvents, ServerToClientEvents>();
    const transport = { send: () => undefined, close: () => undefined };
    const limits = { maxPerIp: 2, maxUpgradesPerMinute: 5 };
    const a = io.attach(transport, { ip: '203.0.113.4' }, limits);
    const b = io.attach(transport, { ip: '203.0.113.4' }, limits);
    const c = io.attach(transport, { ip: '203.0.113.4' }, limits);
    assert.ok(a && b);
    assert.equal(c, null, 'third concurrent socket from one IP is refused');
    io.handleClose(a!);
    const d = io.attach(transport, { ip: '203.0.113.4' }, limits);
    assert.ok(d, 'closing a socket frees its IP slot');
    assert.equal(io.connectionCountForIp('203.0.113.4'), 2);
    io.handleClose(b!);
    io.handleClose(d!);
    assert.equal(io.connectionCountForIp('203.0.113.4'), 0);
  });

  await test('A gzip ghost bomb is refused instead of exhausting memory', async () => {
    const payload = 'A'.repeat(3_000_000);
    const stream = new Blob([payload]).stream().pipeThrough(new CompressionStream('gzip'));
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    const code = `LMG1.GZ${btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
    assert.equal(await decodeGhostChallenge(code), null);
  });

  await test('Every maze has relics and a sealed exit only while Relic Hunt is enabled', () => {
    const daily = generateProceduralMaze(getDailyMazeParams(new Date('2026-12-16T12:00:00Z')));
    const weekly = generateProceduralMaze(getWeeklyMazeParams(new Date('2026-12-16T12:00:00Z')));

    for (const maze of [...MAZES, daily, weekly]) {
      assert.ok((maze.relics?.length ?? 0) > 0, `${maze.id} has relics`);
      assert.ok(
        (maze.gates ?? []).some((gate) => gate.kind === 'relic_exit'),
        `${maze.id} has a relic exit seal`,
      );

      // Rendering inputs: enabled builds relic visuals + seal, disabled builds neither.
      assert.equal(
        getRelicsForRendering(maze, true).length,
        maze.relics!.length,
        `${maze.id} renders all relics when enabled`,
      );
      assert.equal(getRelicsForRendering(maze, false).length, 0, `${maze.id} renders no relics when disabled`);
      assert.ok(
        getGatesForRendering(maze, true).some((gate) => gate.kind === 'relic_exit'),
        `${maze.id} builds the relic seal when enabled`,
      );
      assert.ok(
        getGatesForRendering(maze, false).every((gate) => gate.kind !== 'relic_exit'),
        `${maze.id} builds no relic seal when disabled`,
      );

      const enabledState = createInitialWorldState(maze, { ...DEFAULT_MAZE_RULES, relicHunt: true });
      const disabledState = createInitialWorldState(maze, { ...DEFAULT_MAZE_RULES, relicHunt: false });
      assert.equal(enabledState.exitUnlocked, false, `${maze.id} starts sealed when enabled`);
      assert.equal(disabledState.exitUnlocked, true, `${maze.id} starts unlocked when disabled`);

      const exitGateKey = `${maze.exitGate.x},${maze.exitGate.z}`;
      assert.equal(
        buildClosedGateCoordSet(maze, enabledState, true).has(exitGateKey),
        true,
        `${maze.id} blocks the exit while relics remain`,
      );
      assert.equal(
        buildClosedGateCoordSet(maze, disabledState, false).has(exitGateKey),
        false,
        `${maze.id} leaves the exit open when disabled`,
      );
    }
  });

  await test('Ghost traces load for solo runs only when Ghost is enabled and match the relic mode', () => {
    const storage = createMemoryStorage();
    const samples = [
      { t: 0, x: 0, z: -10, yaw: Math.PI },
      { t: 1000, x: 0, z: 0, yaw: Math.PI },
    ];
    saveGhostTraceIfPersonalBest('maze_001', true, 40_000, 'gold', samples, undefined, storage);
    saveGhostTraceIfPersonalBest('maze_001', false, 30_000, 'gold', samples, undefined, storage);

    assert.equal(
      loadSpawnGhostTrace({ isSolo: true, ghostEnabled: false, mazeId: 'maze_001', relicHunt: true, storage }),
      null,
      'disabled Ghost never loads even with a stored PB',
    );
    assert.equal(
      loadSpawnGhostTrace({ isSolo: false, ghostEnabled: true, mazeId: 'maze_001', relicHunt: true, storage }),
      null,
      'multiplayer never loads a solo ghost',
    );
    assert.equal(
      loadSpawnGhostTrace({ isSolo: true, ghostEnabled: true, mazeId: 'maze_001', relicHunt: true, storage })?.bestTimeMs,
      40_000,
    );
    assert.equal(
      loadSpawnGhostTrace({ isSolo: true, ghostEnabled: true, mazeId: 'maze_001', relicHunt: false, storage })?.bestTimeMs,
      30_000,
      'sprint mode uses its own ghost key, not the relic-run ghost',
    );

    const importedTrace = {
      key: buildGhostKey('maze_001', true),
      mazeId: 'maze_001',
      bestTimeMs: 25_000,
      medal: 'gold' as const,
      updatedAt: Date.now(),
      samples,
    };
    saveChallengeGhostTrace(importedTrace, storage);
    assert.equal(
      loadSpawnGhostTrace({ isSolo: true, ghostEnabled: true, mazeId: 'maze_001', relicHunt: true, storage })?.bestTimeMs,
      25_000,
      'imported friend ghost takes priority when enabled',
    );
    assert.equal(
      loadSpawnGhostTrace({ isSolo: true, ghostEnabled: false, mazeId: 'maze_001', relicHunt: true, storage }),
      null,
      'disabled Ghost ignores imported ghosts too',
    );
  });

  await test('Map collection tabs isolate Daily/Weekly and keep them at the bottom of normal collections', () => {
    const daily = generateProceduralMaze(getDailyMazeParams(new Date('2026-12-16T12:00:00Z')));
    const weekly = generateProceduralMaze(getWeeklyMazeParams(new Date('2026-12-16T12:00:00Z')));
    const collection = [...MAZES, daily, weekly];

    assert.deepEqual(MAP_COLLECTION_TABS.slice(-2), ['Daily', 'Weekly']);
    const all = getMapCollection(collection, 'All');
    assert.deepEqual(
      all.map((maze) => maze.id),
      [...MAZES.map((maze) => maze.id), daily.id, weekly.id],
      'campaign worlds stay first and Daily/Weekly sit at the bottom',
    );
    assert.deepEqual(getMapCollection(collection, 'Daily').map((maze) => maze.id), [daily.id]);
    assert.deepEqual(getMapCollection(collection, 'Weekly').map((maze) => maze.id), [weekly.id]);

    for (const tab of ['Easy', 'Medium', 'Hard', 'Expert', 'Nightmare'] as MapCollectionTab[]) {
      const viewed = getMapCollection(collection, tab);
      const expectedCampaign = MAZES.filter((maze) => maze.difficulty === tab).map((maze) => maze.id);
      assert.deepEqual(
        viewed.slice(0, expectedCampaign.length).map((maze) => maze.id),
        expectedCampaign,
        `${tab} keeps its campaign maps in order`,
      );
      assert.ok(viewed.every((maze) => maze.difficulty === tab), `${tab} only shows matching difficulty`);
      for (const maze of viewed) {
        if (maze.id === daily.id || maze.id === weekly.id) {
          assert.ok(viewed.indexOf(maze) >= expectedCampaign.length, `${maze.id} is below campaign maps in ${tab}`);
        }
      }
    }

    // A future map appended to the catalog stays after the existing campaign maps.
    const future = {
      ...structuredClone(MAZES[0]),
      id: 'proc_future_test',
      order: 31,
      isProcedural: true,
      story: undefined,
    };
    const withFuture = getMapCollection([...collection, future], 'All');
    assert.ok(
      withFuture.findIndex((maze) => maze.id === future.id) > withFuture.findIndex((maze) => maze.id === MAZES[29].id),
      'new maps append below the existing collection',
    );
  });

  await test('Jump physics is cosmetic, grounded-only, buffered and frame-rate independent', () => {
    const state = createJumpState();
    assert.equal(state.grounded, true);
    assert.equal(state.offset, 0);

    queueJump(state);
    const takeoff = stepJump(state, 1 / 120);
    assert.equal(takeoff.jumped, true, 'a queued press leaves the ground once');
    assert.equal(takeoff.landed, false);
    assert.equal(state.grounded, false);
    assert.ok(state.offset > 0);

    let apex = 0;
    let landing: { landed: boolean; impactSpeed: number } | null = null;
    for (let i = 0; i < 2000 && !state.grounded; i++) {
      const step = stepJump(state, 1 / 120);
      apex = Math.max(apex, state.offset);
      if (step.landed) landing = step;
    }
    assert.equal(state.grounded, true, 'jump always lands');
    assert.equal(state.offset, 0);
    assert.ok(landing?.landed, 'landing event is reported once');
    assert.ok(
      Math.abs(apex - JUMP_HEIGHT) < 0.03,
      `apex ${apex.toFixed(3)} stays near JUMP_HEIGHT ${JUMP_HEIGHT.toFixed(3)}`,
    );
    assert.ok(
      (landing?.impactSpeed ?? 0) > JUMP_VELOCITY * 0.85,
      'landing reports a realistic downward impact speed',
    );

    // Frame-rate independence: a 30 Hz step reaches essentially the same apex.
    const coarse = createJumpState();
    queueJump(coarse);
    let coarseApex = 0;
    for (let i = 0; i < 600; i++) {
      stepJump(coarse, 1 / 30);
      coarseApex = Math.max(coarseApex, coarse.offset);
      if (coarse.grounded) break;
    }
    assert.ok(Math.abs(coarseApex - apex) < 0.04, 'apex is stable across frame rates');

    // No double jump: pressing again mid-air cannot reset upward velocity.
    const mid = createJumpState();
    queueJump(mid);
    stepJump(mid, 1 / 60);
    const velocityBefore = mid.velocity;
    queueJump(mid);
    const midStep = stepJump(mid, 1 / 60);
    assert.equal(midStep.jumped, false, 'airborne presses cannot jump again');
    assert.ok(mid.velocity < velocityBefore, 'gravity keeps acting instead of restarting a jump');

    // Pressing just before touchdown is remembered briefly and fires on landing.
    const buffered = createJumpState();
    queueJump(buffered);
    stepJump(buffered, 1 / 240);
    let queuedLate = false;
    for (let i = 0; i < 2000 && !buffered.grounded; i++) {
      if (!queuedLate && buffered.offset < 0.2 && buffered.velocity < 0) {
        queueJump(buffered);
        queuedLate = true;
      }
      stepJump(buffered, 1 / 240);
    }
    assert.equal(buffered.grounded, true);
    assert.equal(stepJump(buffered, 1 / 240).jumped, true, 'late press buffers into a landing jump');

    // Frozen movement blocks jumps and discards stale queued input.
    const blocked = createJumpState();
    queueJump(blocked);
    assert.equal(stepJump(blocked, 1 / 60, false).jumped, false);
    assert.equal(blocked.buffered, 0);
    assert.equal(stepJump(blocked, 1 / 60, true).jumped, false);
    assert.equal(blocked.grounded, true);

    resetJumpState(buffered);
    assert.equal(buffered.offset, 0);
    assert.equal(buffered.velocity, 0);
    assert.equal(buffered.grounded, true);
    assert.equal(buffered.buffered, 0);
  });

  await test('Lobby plaza gives wide free-roam bounds, locks the gate line and leaves maze collision untouched', () => {
    for (const maze of MAZES) {
      const cs = maze.cellSize;
      const gate = gridToWorld(maze, maze.entranceGate, 0);
      const plaza = getLobbyPlazaBounds(maze);
      const halfH = (maze.height * cs) / 2;

      assert.ok(plaza.width >= 28 && plaza.width <= 40, `${maze.id} plaza width`);
      assert.ok(plaza.depth >= 16 && plaza.depth <= 24, `${maze.id} plaza depth`);
      assert.ok(Math.abs(plaza.centerX - gate.x) < 1e-9, `${maze.id} plaza centred on gate`);
      assert.ok(
        Math.abs(plaza.gateLockZ - (gate.z - cs * 0.52 - 0.35)) < 1e-9,
        `${maze.id} keeps the original locked gate line`,
      );
      assert.equal(plaza.maxZ, plaza.gateLockZ);
      assert.ok(plaza.width > cs * 3 && plaza.depth > cs * 2, 'plaza is larger than the old 3x2 courtyard');
      assert.ok(plaza.minZ < -halfH - cs * 2, 'plaza reaches further in front of the maze');

      const lobbyStartX = gate.x;
      const lobbyStartZ = gate.z - cs * 1.5;
      assert.equal(isInsideLobbyPlaza(maze, lobbyStartX, lobbyStartZ), true, `${maze.id} lobby start inside plaza`);
      assert.deepEqual(getLobbyPlazaBounds(maze), plaza, 'bounds are deterministic');

      const inside = resolveLobbyCollision(maze, lobbyStartX, lobbyStartZ, 0.5);
      assert.equal(inside.collided, false);
      assert.ok(Math.abs(inside.x - lobbyStartX) < 1e-9 && Math.abs(inside.z - lobbyStartZ) < 1e-9);

      const low = resolveLobbyCollision(maze, plaza.minX - 50, plaza.minZ - 50, 0.5);
      assert.equal(low.collided, true);
      assert.ok(Math.abs(low.x - (plaza.minX + 0.5)) < 1e-9);
      assert.ok(Math.abs(low.z - (plaza.minZ + 0.5)) < 1e-9);

      const high = resolveLobbyCollision(maze, plaza.maxX + 50, plaza.maxZ + 50, 0.5);
      assert.equal(high.collided, true);
      assert.ok(Math.abs(high.x - (plaza.maxX - 0.5)) < 1e-9);
      assert.ok(high.z <= plaza.gateLockZ, 'lobby movement can never cross the maze gate line');
      assert.equal(high.z, plaza.gateLockZ);

      // The gameplay collision resolver keeps its original hard safety bounds.
      const oldBound = resolveMazeCollision(maze, gate.x, -9999, PLAYER_RADIUS);
      assert.equal(oldBound.collided, true);
      assert.ok(Math.abs(oldBound.z - (-halfH - cs * 2 + PLAYER_RADIUS)) < 1e-9);
    }
  });

  await test('Exit plaza mirrors the lobby plaza, stays walkable, and keeps the exit trigger and maze walls intact', () => {
    for (const maze of MAZES) {
      const cs = maze.cellSize;
      const halfH = (maze.height * cs) / 2;
      const gate = gridToWorld(maze, maze.exitGate, 0);
      const plaza = getExitPlazaBounds(maze);
      const lobby = getLobbyPlazaBounds(maze);

      assert.ok(plaza.width >= 28 && plaza.width <= 40, `${maze.id} exit plaza width`);
      assert.ok(plaza.depth >= 16 && plaza.depth <= 24, `${maze.id} exit plaza depth`);
      assert.ok(Math.abs(plaza.centerX - gate.x) < 1e-9, `${maze.id} exit plaza centred on exit gate`);
      assert.ok(Math.abs(plaza.minZ - halfH) < 1e-9, `${maze.id} exit plaza meets the south wall`);
      assert.ok(plaza.maxZ > halfH + cs * 2, `${maze.id} exit plaza extends well south of the maze`);
      assert.ok(
        plaza.minZ > lobby.maxZ,
        `${maze.id} exit plaza stays separate from the lobby plaza`,
      );
      assert.deepEqual(getExitPlazaBounds(maze), plaza, 'exit plaza bounds are deterministic');
      assert.equal(isInsideExitPlaza(maze, plaza.centerX, plaza.centerZ), true);
      assert.equal(isInsideExitPlaza(maze, plaza.centerX, plaza.minZ - 1), false);

      // Interior corners are freely walkable in normal sealed-gate gameplay.
      for (const [x, z] of [
        [plaza.minX + 0.6, plaza.minZ + 0.6],
        [plaza.maxX - 0.6, plaza.minZ + 0.6],
        [plaza.minX + 0.6, plaza.maxZ - 0.6],
        [plaza.maxX - 0.6, plaza.maxZ - 0.6],
      ]) {
        const free = resolveStartPlazaCollision(maze, x, z, 0.5, { gateSealed: true });
        assert.equal(free.collided, false, `${maze.id} exit plaza corner is walkable`);
        assert.ok(Math.abs(free.x - x) < 1e-9 && Math.abs(free.z - z) < 1e-9);
        const direct = resolveMazeCollision(maze, x, z, 0.5);
        assert.equal(direct.collided, false, `${maze.id} exit plaza free in maze resolver`);
      }

      // Plaza edges clamp like the lobby plaza.
      const low = resolveMazeCollision(maze, plaza.minX - 50, plaza.minZ + 1, 0.5);
      assert.equal(low.collided, true);
      assert.ok(Math.abs(low.x - (plaza.minX + 0.5)) < 1e-9);
      const far = resolveMazeCollision(maze, plaza.centerX, plaza.maxZ + 50, 0.5);
      assert.equal(far.collided, true);
      assert.ok(Math.abs(far.z - (plaza.maxZ - 0.5)) < 1e-9);

      // Exit gate mouth opens directly into the plaza; adjacent south wall stays solid.
      const justOutsideGate = resolveMazeCollision(
        maze,
        gate.x,
        halfH + PLAYER_RADIUS + 0.1,
        PLAYER_RADIUS,
      );
      assert.equal(justOutsideGate.collided, false, `${maze.id} exit gate opens into plaza`);
      let southWallX = maze.exitGate.x + 1 < maze.width ? maze.exitGate.x + 1 : maze.exitGate.x - 1;
      for (let pass = 0; pass < 2; pass++) {
        let found = false;
        for (let gx = 0; gx < maze.width; gx++) {
          if (
            gx !== maze.exitGate.x &&
            isWallTile(maze, gx, maze.height - 1) &&
            (pass === 1 || !isWallTile(maze, gx, maze.height - 2))
          ) {
            southWallX = gx;
            found = true;
            break;
          }
        }
        if (found) break;
      }
      const wallWorld = gridToWorld(maze, { x: southWallX, z: maze.height - 1 }, 0);
      const wallNorthEdge = halfH - cs;
      const steppedIn = resolveMazeCollision(
        maze,
        wallWorld.x,
        wallNorthEdge + 0.1,
        PLAYER_RADIUS,
      );
      assert.equal(steppedIn.collided, true, `${maze.id} south wall blocks bypass into exit plaza`);
      assert.ok(
        steppedIn.z <= wallNorthEdge - PLAYER_RADIUS + 1e-6,
        `${maze.id} player cannot slip through the south wall into the plaza`,
      );

      // Exit trigger keeps its original compact archway footprint.
      assert.equal(isAtExit(maze, gate.x, halfH + 0.5), true);
      assert.equal(isAtExit(maze, plaza.centerX, plaza.maxZ - 0.5), false, 'plaza corners do not re-trigger exit');
      assert.equal(isAtExit(maze, plaza.centerX, halfH + cs * 2.5), false);
    }
  });

  await test('Ambient scenery is deterministic, sits outside walkable areas and ignores hidden maze data', () => {
    const base = MAZES[0];
    const atmosphere = { timeOfDay: 'night' as const, weather: 'heavy_fog' as const };
    const high = generateAmbientSceneryLayout(base, 'high', atmosphere);
    const medium = generateAmbientSceneryLayout(base, 'medium', atmosphere);
    const low = generateAmbientSceneryLayout(base, 'low', atmosphere);
    assert.ok(high.props.length > medium.props.length && medium.props.length > low.props.length);
    assert.ok(high.motes.length > medium.motes.length && medium.motes.length > low.motes.length);
    assert.ok(high.mist.length > 0 && medium.mist.length > 0);
    assert.equal(low.mist.length, 0, 'low graphics skips the mist layer');
    assert.deepEqual(high, generateAmbientSceneryLayout(base, 'high', atmosphere), 'seeded layout is stable');

    for (const maze of MAZES) {
      const cs = maze.cellSize;
      const halfW = (maze.width * cs) / 2;
      const halfH = (maze.height * cs) / 2;
      const layout = generateAmbientSceneryLayout(maze, 'medium', {
        timeOfDay: 'sunset',
        weather: 'clear',
      });
      assert.ok(layout.props.length > 0, `${maze.id} has scenery props`);
      assert.ok(layout.motes.length > 0, `${maze.id} has ambient motes`);
      for (const point of [...layout.props, ...layout.motes, ...layout.mist]) {
        assert.equal(
          isInsideLobbyPlaza(maze, point.x, point.z),
          false,
          `${maze.id} scenery stays out of the lobby plaza`,
        );
        assert.equal(
          isInsideExitPlaza(maze, point.x, point.z),
          false,
          `${maze.id} scenery stays out of the exit plaza`,
        );
        assert.ok(
          Math.abs(point.x) > halfW + cs * 0.5 || Math.abs(point.z) > halfH + cs * 0.5,
          `${maze.id} scenery stays outside the maze walls`,
        );
      }

      // Changing hidden layout, exits, relics, plates and gates must not move scenery.
      const clone = structuredClone(maze);
      clone.layout = [...clone.layout].reverse();
      clone.exit = { x: 0, z: 0 };
      clone.exitGate = { x: 1, z: 0 };
      clone.relics = [];
      clone.plates = [];
      clone.gates = [];
      assert.deepEqual(
        generateAmbientSceneryLayout(clone, 'medium', { timeOfDay: 'sunset', weather: 'clear' }),
        layout,
        `${maze.id} scenery placement never reads hidden maze data`,
      );
    }

    const ice = structuredClone(base);
    ice.materialTheme = 'ice';
    assert.equal(generateAmbientSceneryLayout(ice, 'low').style, 'crystal');
    const wood = structuredClone(base);
    wood.materialTheme = 'wood';
    assert.equal(generateAmbientSceneryLayout(wood, 'low').style, 'foliage');
    const steel = structuredClone(base);
    steel.materialTheme = 'steel';
    assert.equal(generateAmbientSceneryLayout(steel, 'low').style, 'banner');
  });

  await test('Lobby and victory use the bundled MP3 track while maze runs keep the generated score', () => {
    assert.equal(MUSIC_TRACK_URL, '/audio/the-perimeter-breach.mp3');
    assert.equal(LOBBY_MUSIC_URL, '/audio/the-perimeter-breach.mp3');
    assert.equal(VICTORY_MUSIC_URL, '/audio/victory.mp3');
    assert.equal(getMusicTrackUrl('lobby'), LOBBY_MUSIC_URL);
    assert.equal(getMusicTrackUrl('victory'), VICTORY_MUSIC_URL);
    assert.notEqual(getMusicTrackUrl('victory'), getMusicTrackUrl('lobby'));
    assert.equal(getMusicTrackUrl('match'), null);
    assert.equal(getMusicTrackUrl('royale'), null);
    assert.equal(isMusicTrackScene('lobby'), true);
    assert.equal(isMusicTrackScene('victory'), true);
    assert.equal(isMusicTrackScene('match'), false);
    assert.equal(isMusicTrackScene('royale'), false);
    // Generated pad score must only be scheduled for maze runs / Royale, never lobby or victory.
    assert.equal(isGeneratedScoreScene('lobby'), false);
    assert.equal(isGeneratedScoreScene('victory'), false);
    assert.equal(isGeneratedScoreScene('match'), true);
    assert.equal(isGeneratedScoreScene('royale'), true);
    const audioSource = readFileSync(new URL('../src/audio/AudioManager.ts', import.meta.url), 'utf8');
    assert.ok(
      audioSource.includes('if (!isGeneratedScoreScene(this.musicScene)) return;'),
      'pad scheduler guard excludes lobby and victory',
    );
    assert.ok(
      !/this\.musicScene === 'lobby' \|\| this\.musicScene === 'victory'/.test(audioSource),
      'no generated pad branch targets lobby/victory',
    );

    const audio = new AudioManager();
    assert.equal(audio.getMusicScene(), 'lobby');
    audio.setMusicScene('match');
    assert.equal(audio.getMusicScene(), 'match');
    audio.setMusicScene('royale');
    assert.equal(audio.getMusicScene(), 'royale');
    audio.setMusicScene('victory');
    assert.equal(audio.getMusicScene(), 'victory');
    audio.setMusicScene('lobby');
    assert.equal(audio.getMusicScene(), 'lobby');

    const mp3 = readFileSync(new URL('../public/audio/the-perimeter-breach.mp3', import.meta.url));
    assert.ok(mp3.length > 500_000, 'the lobby music asset is bundled');
    const victoryMp3 = readFileSync(new URL('../public/audio/victory.mp3', import.meta.url));
    assert.ok(victoryMp3.length > 500_000, 'the victory music asset is bundled');
    assert.ok(
      !victoryMp3.equals(mp3),
      'victory music is a separate track from the lobby loop',
    );
    const headers = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
    const cspHeader = headers.split(/\r?\n/).find((line) => line.includes('Content-Security-Policy'));
    assert.ok(cspHeader && cspHeader.includes("media-src 'self' blob:"), 'hosted CSP allows same-origin audio');
    const serverSource = readFileSync(new URL('../server.ts', import.meta.url), 'utf8');
    assert.ok(serverSource.includes("media-src 'self' blob:"), 'self-hosted CSP allows same-origin audio');

    // Fireworks sound show is one-shot, non-looping in structure, and capped at 3 seconds.
    assert.equal(FIREWORKS_SOUND_DURATION_MS, 3000);
    assert.ok(FIREWORKS_SOUND_SCHEDULE.length > 0);
    for (const cue of FIREWORKS_SOUND_SCHEDULE) {
      assert.ok(cue.startMs >= 0 && cue.durationMs > 0, 'fireworks cue timing is positive');
      assert.ok(
        cue.startMs + cue.durationMs <= FIREWORKS_SOUND_DURATION_MS,
        `fireworks ${cue.kind} cue ends inside the 3s window`,
      );
    }
    assert.equal(getFireworksSoundWindowMs(), 3000);
    assert.ok(
      FIREWORKS_MASTER_GAIN > 0.2 && FIREWORKS_MASTER_GAIN < 0.6,
      'fireworks audio sits quietly behind Victory.mp3',
    );
    assert.ok(
      audioSource.includes('FIREWORKS_MASTER_GAIN'),
      'fireworks bus uses the lowered gain constant',
    );
    assert.ok(
      new Set(FIREWORKS_SOUND_SCHEDULE.map((cue) => cue.kind)).size >= 2,
      'fireworks show has distinct launch/boom/crackle cues',
    );
    // Retire the old synthesized victory theme from the victory triggers so it
    // cannot clash with Victory.mp3.
    const appSource = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
    const engineSource = readFileSync(new URL('../src/game/GameEngine.ts', import.meta.url), 'utf8');
    assert.ok(!appSource.includes('playVictoryTheme'), 'App does not play the synthesized victory theme');
    assert.ok(
      !engineSource.includes('playVictoryTheme'),
      'GameEngine does not play the synthesized victory theme',
    );
    assert.ok(
      appSource.includes("audioRef.current?.setMusicScene('victory')") &&
        appSource.includes('playFireworksShow()') &&
        appSource.includes('startExitCelebration()'),
      'celebration start triggers victory music, fireworks audio, and visual fireworks',
    );
    assert.ok(
      audioSource.includes('FIREWORKS_SOUND_DURATION_MS') &&
        audioSource.includes('stopFireworksShow'),
      'fireworks audio has an explicit 3s cleanup path',
    );

    const quickRef = QUICK_REF_CONTROL_GROUPS.flatMap((group) => group.items);
    const jumpItem = quickRef.find((item) => item.id === 'jump');
    const leverItem = quickRef.find((item) => item.id === 'lever-plate');
    assert.ok(jumpItem && /Space/.test(jumpItem.keyLabel), 'Quick-Ref lists Space for jumping');
    assert.ok(leverItem && !/Space/.test(leverItem.keyLabel), 'switch levers are E-only');
  });

  await test('Start-plaza collision matches the visual plaza, keeps the gate closed, opens the union, and re-seals', () => {
    for (const maze of MAZES) {
      const cs = maze.cellSize;
      const plaza = getLobbyPlazaBounds(maze);

      // Closed gate (countdown): full visual plaza is walkable, the gate line blocks.
      const insidePlaza = resolveStartPlazaCollision(
        maze,
        plaza.minX + 0.6,
        plaza.minZ + 0.6,
        0.5,
        { gateOpen: false },
      );
      assert.equal(insidePlaza.collided, false, `${maze.id} can reach the plaza corners while the gate is closed`);
      const pushedOut = resolveStartPlazaCollision(
        maze,
        plaza.maxX + 20,
        plaza.maxZ + 20,
        0.5,
        { gateOpen: false },
      );
      assert.equal(pushedOut.collided, true);
      assert.ok(pushedOut.x <= plaza.maxX - 0.5 + 1e-9);
      assert.ok(pushedOut.z <= plaza.gateLockZ + 1e-9, `${maze.id} closed gate locks the gate line`);

      // Open gate: can walk from the plaza through the entrance archway and back.
      const gateInside = gridToWorld(maze, maze.entranceGate, 0);
      const throughGate = resolveStartPlazaCollision(maze, gateInside.x, gateInside.z, PLAYER_RADIUS, {
        gateOpen: true,
      });
      assert.equal(throughGate.collided, false, `${maze.id} entrance archway is passable once the gate opens`);
      assert.ok(
        Math.abs(throughGate.x - gateInside.x) < 1e-9 && Math.abs(throughGate.z - gateInside.z) < 1e-9,
        `${maze.id} player can stand in the open entrance`,
      );
      const plazaWing = resolveStartPlazaCollision(maze, plaza.minX + 0.6, plaza.minZ + 0.6, 0.5, {
        gateOpen: true,
      });
      assert.equal(plazaWing.collided, false, `${maze.id} plaza corners stay open when the gate is open`);
      // Maze wall collision still applies once inside.
      let wall = maze.entranceGate;
      for (let gz = 0; gz < maze.height && wall === maze.entranceGate; gz++) {
        for (let gx = 0; gx < maze.width; gx++) {
          if (isWallTile(maze, gx, gz)) {
            wall = { x: gx, z: gz };
            break;
          }
        }
      }
      const wallTarget = gridToWorld(maze, wall, 0);
      const openWall = resolveStartPlazaCollision(maze, wallTarget.x, wallTarget.z, PLAYER_RADIUS, {
        gateOpen: true,
      });
      assert.equal(openWall.collided, true, `${maze.id} open-gate resolver collides with maze walls`);
      assert.ok(
        Math.abs(openWall.x - wallTarget.x) > 1e-6 || Math.abs(openWall.z - wallTarget.z) > 1e-6,
        `${maze.id} open-gate resolver pushes the player out of a maze wall`,
      );

      // Sealed gate: a move from just inside the maze into the gate tile is
      // pushed back into the maze, so the entrance stays blocked.
      const sealedBlocked = resolveStartPlazaCollision(
        maze,
        gateInside.x,
        gateInside.z + cs * 0.2,
        PLAYER_RADIUS,
        {
          gateSealed: true,
          closedGateCoords: new Set([`${maze.entranceGate.x},${maze.entranceGate.z}`]),
        },
      );
      assert.equal(sealedBlocked.collided, true, `${maze.id} sealed gate blocks the entrance`);
      assert.ok(
        sealedBlocked.z >= gateInside.z + cs / 2 + PLAYER_RADIUS - 1e-6,
        `${maze.id} sealed player cannot slip into the courtyard`,
      );
    }
  });

  await test('Tutorial & Coach Hints setting defaults ON, persists OFF, and migrating old settings keeps it ON', () => {
    assert.equal(DEFAULT_SETTINGS.tutorialEnabled, true);
    const store = new Map<string, string>();
    const memory = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    };
    assert.equal(loadSettings(memory).tutorialEnabled, true, 'legacy settings migrate to tutorial ON');
    store.set(SETTINGS_STORAGE_KEY, JSON.stringify({ tutorialEnabled: false }));
    assert.equal(loadSettings(memory).tutorialEnabled, false, 'OFF is persisted');
    store.set(SETTINGS_STORAGE_KEY, JSON.stringify({ tutorialEnabled: 'nope' }));
    assert.equal(loadSettings(memory).tutorialEnabled, true, 'invalid values fall back to ON');
  });

  await test('Guided tutorial and coach hints persist as one-time new-player hints', () => {
    const makeStorage = (initial: Record<string, string> = {}) => {
      const store = new Map<string, string>(Object.entries(initial));
      return {
        store,
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
          store.set(key, value);
        },
      };
    };

    // Brand-new explorer: hints are eligible until explicitly seen.
    const fresh = makeStorage();
    assert.equal(consumeReturningPlayerHintState(fresh), false, 'new explorer gets the tour');
    assert.equal(hasSeenTutorial(fresh), false);
    assert.equal(hasSeenCoachHint('lobby', fresh), false);
    assert.equal(hasSeenCoachHint('game', fresh), false);
    markTutorialSeen(fresh);
    markCoachHintSeen('lobby', fresh);
    markCoachHintSeen('game', fresh);
    assert.equal(hasSeenTutorial(fresh), true, 'dismissed tutorial stays seen');
    assert.equal(hasSeenCoachHint('lobby', fresh), true, 'lobby hint stays seen');
    assert.equal(hasSeenCoachHint('game', fresh), true, 'game hint stays seen');
    assert.equal(consumeReturningPlayerHintState(fresh), true, 'returning explorer skips the tour');

    // Existing player from before hint persistence: migrated to "already seen".
    const legacy = makeStorage({
      labyrinth_intro_seen_v1: 'true',
      labyrinth_onboarding_done_v1: 'true',
    });
    assert.equal(
      consumeReturningPlayerHintState(legacy),
      true,
      'existing players are not treated as brand new',
    );
    assert.equal(legacy.getItem(TUTORIAL_SEEN_KEY), 'true');
    assert.equal(legacy.getItem(COACH_HINT_SEEN_KEYS.lobby), 'true');
    assert.equal(legacy.getItem(COACH_HINT_SEEN_KEYS.game), 'true');

    // Mid-onboarding new player still gets the tour after finishing onboarding.
    const onboarding = makeStorage({ labyrinth_intro_seen_v1: 'true' });
    assert.equal(
      consumeReturningPlayerHintState(onboarding),
      false,
      'intro alone does not mark the tour as seen',
    );

    const appSource = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
    const hudSource = readFileSync(new URL('../src/ui/GameHUD.tsx', import.meta.url), 'utf8');
    const lobbySource = readFileSync(new URL('../src/ui/LobbyHub.tsx', import.meta.url), 'utf8');
    assert.ok(
      appSource.includes('consumeReturningPlayerHintState') &&
        appSource.includes('markTutorialSeen') &&
        hudSource.includes("hasSeenCoachHint('game')") &&
        hudSource.includes("markCoachHintSeen('game')") &&
        lobbySource.includes("hasSeenCoachHint('lobby')") &&
        lobbySource.includes("markCoachHintSeen('lobby')"),
      'App, lobby and HUD wire the persisted one-time hint state',
    );
  });

  await test('Boards block players in lobby, start plaza and exit plaza, and the camera never passes through walls or boards', () => {
    for (const maze of MAZES) {
      const lobbyBoard = getStartBoardObstacle(maze, 'lobby');
      const blockedLobby = resolveLobbyCollision(maze, lobbyBoard.x, lobbyBoard.z, PLAYER_RADIUS);
      assert.equal(blockedLobby.collided, true, `${maze.id} lobby welcome board is solid`);
      const distAfter = Math.hypot(blockedLobby.x - lobbyBoard.x, blockedLobby.z - lobbyBoard.z);
      assert.ok(distAfter > 0.1, `${maze.id} player is pushed off the lobby board`);

      const runBoard = getStartBoardObstacle(maze, 'run');
      const blockedStart = resolveStartPlazaCollision(maze, runBoard.x, runBoard.z, PLAYER_RADIUS, {
        gateOpen: false,
      });
      assert.equal(blockedStart.collided, true, `${maze.id} start board is solid in the plaza`);
      const blockedOpen = resolveStartPlazaCollision(maze, runBoard.x, runBoard.z, PLAYER_RADIUS, {
        gateOpen: true,
      });
      assert.equal(blockedOpen.collided, true, `${maze.id} start board stays solid once the gate opens`);

      const exitBoard = getExitBoardObstacle(maze);
      const blockedExit = resolveMazeCollision(maze, exitBoard.x, exitBoard.z, PLAYER_RADIUS);
      assert.equal(blockedExit.collided, true, `${maze.id} exit results board is solid`);
      const exitDist = Math.hypot(blockedExit.x - exitBoard.x, blockedExit.z - exitBoard.z);
      assert.ok(exitDist > 0.1, `${maze.id} player is pushed off the exit board`);

      // Find a wall tile with walkable cells on both sides: the camera boom
      // from one side to the other must be pulled in front of the wall.
      let checkedWall = false;
      for (let gz = 1; gz < maze.height - 1 && !checkedWall; gz++) {
        for (let gx = 1; gx < maze.width - 1 && !checkedWall; gx++) {
          if (!isWallTile(maze, gx, gz)) continue;
          if (isWallTile(maze, gx - 1, gz) || isWallTile(maze, gx + 1, gz)) continue;
          const focus = gridToWorld(maze, { x: gx - 1, z: gz }, 1.5);
          const desired = gridToWorld(maze, { x: gx + 1, z: gz }, 1.5);
          const safe = resolveCameraObstruction(maze, focus, desired);
          assert.equal(safe.blocked, true, `${maze.id} camera detects the wall`);
          assert.ok(
            Math.hypot(safe.x - focus.x, safe.z - focus.z) <
              Math.hypot(desired.x - focus.x, desired.z - focus.z),
            `${maze.id} camera clamps in front of the wall`,
          );
          checkedWall = true;
        }
      }
      assert.ok(checkedWall, `${maze.id} has a testable wall crossing`);

      const focus = { x: exitBoard.x + 1.4, y: 1.3, z: exitBoard.z };
      const desired = { x: exitBoard.x - 1.4, y: 1.3, z: exitBoard.z };
      const safeBoard = resolveCameraObstruction(maze, focus, desired, [exitBoard]);
      assert.equal(safeBoard.blocked, true, `${maze.id} camera detects the exit board`);
      assert.ok(
        Math.hypot(safeBoard.x - focus.x, safeBoard.z - focus.z) <
          Math.hypot(desired.x - focus.x, desired.z - focus.z),
        `${maze.id} camera clamps in front of the board`,
      );
    }
  });

  // Auto-return keeps the squad together in the same waiting room after the
  // full celebration timeout.
  await test('Squad rooms auto-return to the same waiting room after the full celebration timeout', () => {
    assert.equal(CELEBRATION_DURATION_SECONDS, 60);
    assert.equal(MATCH_AUTO_RETURN_MS, 60_000);
    const mm = new MatchManager();
    const maze = getMazeById('maze_001')!;
    const room = mm.createPrivateMatch('host', maze.id, 'Host', 0, undefined, { relicHunt: false });
    assert.ok(room.ok);
    const code = room.data!.roomCode!;
    assert.ok(mm.joinPrivateMatch('guest', code, 'Guest', 1).ok);
    mm.setReady('guest', true);
    assert.ok(mm.startMatch('host').ok);
    const internal = (
      mm as unknown as {
        matches: Map<string, { status: string; completedAt?: number; autoReturnAt?: number }>;
      }
    ).matches.get(room.data!.matchId)!;
    internal.status = 'completed';
    internal.completedAt = Date.now();
    internal.autoReturnAt = internal.completedAt + MATCH_AUTO_RETURN_MS;

    assert.equal(mm.expireAutoReturns(internal.autoReturnAt - 1).length, 0, 'stays celebrating before timeout');
    const returned = mm.expireAutoReturns(internal.autoReturnAt);
    assert.equal(returned.length, 1, 'auto-return fires once at timeout');
    assert.equal(returned[0].status, 'waiting');
    assert.equal(returned[0].roomCode, code, 'squad stays in the same room');
    assert.equal(returned[0].players.length, 2, 'all squad members return together');
    assert.equal(mm.expireAutoReturns(internal.autoReturnAt + 1).length, 0, 'auto-return is idempotent');
  });

  await test('Coach hints sit at the top-centre and auto-hide; tutorial boxes place and fall back safely', () => {
    const hudSource = readFileSync(new URL('../src/ui/GameHUD.tsx', import.meta.url), 'utf8');
    const lobbySource = readFileSync(new URL('../src/ui/LobbyHub.tsx', import.meta.url), 'utf8');
    const tutorialSource = readFileSync(new URL('../src/ui/TutorialOverlay.tsx', import.meta.url), 'utf8');
    const appSource = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');

    assert.ok(
      !hudSource.includes('absolute inset-0 z-40 flex items-center justify-center'),
      'start-plaza coach hint no longer sits at the exact screen centre',
    );
    assert.ok(hudSource.includes('coachHintVisible') && hudSource.includes('setTimeout'), 'game coach hint auto-hides');
    assert.ok(
      lobbySource.includes('coachHintVisible') &&
        !lobbySource.includes('hidden max-w-[min(94vw,62rem)]') &&
        lobbySource.includes('touchControlsMode'),
      'lobby coach hint is always visible on every breakpoint and device',
    );
    assert.ok(
      tutorialSource.includes('ResizeObserver') &&
        tutorialSource.includes('getComputedStyle') &&
        tutorialSource.includes('cardHeight') &&
        tutorialSource.includes("style.display === 'none'"),
      'tutorial overlay measures its card and detects missing/hidden targets',
    );
    assert.ok(
      appSource.includes('finishCelebrationAutoReturn') &&
        appSource.includes('finishCelebrationAutoReturn()') &&
        appSource.includes('transitionCelebrationToVictory') &&
        appSource.includes('returnToRoom()'),
      'celebration keeps running while Continue opens results and auto-returns at timeout',
    );
    const serverSource = readFileSync(new URL('../server/networking/socketHandlers.ts', import.meta.url), 'utf8');
    assert.ok(
      serverSource.includes('expireAutoReturns') && serverSource.includes("emit('match:state'"),
      'server broadcasts the auto-returned waiting room to the whole squad',
    );
  });

  await test('Phone Phase 1: tutorial pauses under panels, age choice is explicit, and touch copy has no keyboard keys', () => {
    const appSource = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
    const hudSource = readFileSync(new URL('../src/ui/GameHUD.tsx', import.meta.url), 'utf8');
    const tutorialSource = readFileSync(new URL('../src/ui/TutorialOverlay.tsx', import.meta.url), 'utf8');
    const onboardingSource = readFileSync(new URL('../src/ui/OnboardingModal.tsx', import.meta.url), 'utf8');
    const introSource = readFileSync(new URL('../src/ui/IntroScreen.tsx', import.meta.url), 'utf8');

    // Tutorial stays mounted with a paused flag while another panel is open.
    assert.ok(
      tutorialSource.includes('paused = false') && tutorialSource.includes('if (paused) return null;'),
      'tutorial overlay hides itself while paused without unmounting',
    );
    assert.ok(
      appSource.includes('const tutorialPaused =') &&
        appSource.includes('paused={tutorialPaused}') &&
        appSource.includes('Boolean(briefing)') &&
        appSource.includes('Boolean(featureTip)') &&
        appSource.includes('Boolean(reportTarget)'),
      'App pauses the tutorial under briefing, feature tips, reports and other panels',
    );
    assert.ok(
      appSource.includes("touch: tutorialDevice === 'touch'"),
      'briefing receives the active input type',
    );

    // Gate countdown and coach hint are laid out in flow, not absolute overlays.
    assert.ok(
      !hudSource.includes('absolute inset-x-0 top-0 z-40 flex justify-center') &&
        !hudSource.includes("top: 'calc(max(0.5rem, env(safe-area-inset-top)) + 2.75rem)'"),
      'gate countdown and coach hint no longer float over the timer and compass',
    );
    assert.ok(
      hudSource.includes("{touchActive ? 'Callout' : 'Callouts (C)'}") &&
        hudSource.includes("{touchActive ? 'Chat' : 'Team Chat (T)'}") &&
        hudSource.includes("{touchActive ? 'Flare' : 'Flare (Q)'}") &&
        hudSource.includes("{touchActive ? 'Ping' : 'Ping (V)'}") &&
        hudSource.includes('!touchActive && (') &&
        !hudSource.includes('G / B Lantern'),
      'HUD labels and switch prompts drop keyboard keys on touch devices',
    );

    // Age group starts unselected and must be chosen before continuing.
    assert.ok(
      onboardingSource.includes('useState<AgeGroup | null>(null)') &&
        !onboardingSource.includes("useState<AgeGroup>('under_13')") &&
        onboardingSource.includes('AGE_GROUP_ERROR') &&
        onboardingSource.includes('if (!ageGroup)'),
      'onboarding does not preselect an age group',
    );
    assert.ok(
      onboardingSource.includes('agreementText(ageGroup)') &&
        onboardingSource.includes("return `${base}.`;"),
      'agreement copy handles no age selection',
    );
    assert.ok(
      introSource.length < 4000 && introSource.includes('onSkip') && introSource.includes('onContinue'),
      'intro stays short while keeping skip and continue actions',
    );

    // Briefing tips adapt to touch input.
    const maze = MAZES[0];
    const rules = { ghost: false, marble: false, royale: false };
    const touchBriefing = buildMazeBriefing(maze, { mode: 'solo', rules, touch: true });
    const desktopBriefing = buildMazeBriefing(maze, { mode: 'solo', rules });
    assert.ok(touchBriefing.tips.some((tip) => tip.includes('Tap')), 'touch briefing uses tap wording');
    assert.ok(
      !touchBriefing.tips.some((tip) => /\bPress\b|\[[A-Z]\]/.test(tip)),
      'touch briefing has no keyboard shortcuts',
    );
    assert.ok(desktopBriefing.tips.some((tip) => tip.includes('Press')), 'desktop briefing keeps keyboard tips');
  });

  await test('App updates bypass stale caches and are detected automatically', () => {
    assert.equal(parseBuildId({buildId: ' build-1 '}), 'build-1');
    assert.equal(parseBuildId({buildId: ''}), null);
    assert.equal(parseBuildId(null), null);
    assert.equal(isUpdateAvailable('build-1', 'build-2'), true);
    assert.equal(isUpdateAvailable('build-1', 'build-1'), false);
    assert.equal(isUpdateAvailable('build-1', null), false);
    assert.equal(isUpdateAvailable('dev', 'build-2'), false, 'dev never reloads');

    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    };
    assert.equal(consumeJustUpdatedBuild('build-1', storage), false, 'first visit is not an update');
    assert.equal(consumeJustUpdatedBuild('build-1', storage), false, 'same build is not an update');
    assert.equal(consumeJustUpdatedBuild('build-2', storage), true, 'new build shows update notice once');
    assert.equal(consumeJustUpdatedBuild('build-2', storage), false, 'notice is consumed once');

    const viteSource = readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8');
    const headersSource = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
    const workerSource = readFileSync(new URL('../worker/src/index.ts', import.meta.url), 'utf8');
    const mainSource = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8');
    const appSource = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
    const updateSource = readFileSync(new URL('../src/utils/appUpdate.ts', import.meta.url), 'utf8');

    assert.ok(
      viteSource.includes("globPatterns: ['**/*.{js,css,ico,png,svg,woff,woff2}']") &&
        !viteSource.includes('js,css,html'),
      'index.html is not precached by the service worker',
    );
    assert.ok(
      viteSource.includes('navigateFallback: null') &&
        viteSource.includes("handler: 'NetworkFirst'") &&
        viteSource.includes('version.json') &&
        viteSource.includes('__BUILD_ID__') &&
        viteSource.includes('skipWaiting: true') &&
        viteSource.includes('clientsClaim: true'),
      'service worker uses NetworkFirst navigation and emits a build version manifest',
    );
    assert.ok(
      headersSource.includes('/index.html') &&
        headersSource.includes('/version.json') &&
        headersSource.includes('/sw.js') &&
        headersSource.includes('no-store'),
      'HTML shell, service worker and version manifest are never cached',
    );
    assert.ok(
      workerSource.includes('noStoreAsset') &&
        workerSource.includes('noCacheShell') &&
        workerSource.includes("'Cache-Control'"),
      'Cloudflare worker forces revalidation for shell/version responses',
    );
    assert.ok(
      updateSource.includes('/version.json') &&
        updateSource.includes("cache: 'no-store'") &&
        updateSource.includes("addEventListener('visibilitychange'") &&
        updateSource.includes('registration.update()'),
      'client polls version.json on startup, resume, focus, online and interval',
    );
    assert.ok(
      mainSource.includes('controllerchange') &&
        mainSource.includes('notifyServiceWorkerUpdate') &&
        !mainSource.includes('forceReloadForUpdate'),
      'new service worker activation announces the update instead of reloading mid-match',
    );
    assert.ok(
      updateSource.includes('notifyServiceWorkerUpdate') &&
        updateSource.includes('workerUpdatePending'),
      'a service-worker update stays pending until the app subscribes and applies it safely',
    );
    assert.ok(
      appSource.includes('startAppUpdateWatcher') &&
        appSource.includes('applyAppUpdate') &&
        appSource.includes('New update ready') &&
        appSource.includes('consumeJustUpdatedBuild'),
      'App shows an update banner/notice and auto-applies updates when safe',
    );
  });

  await test('Game metadata matches package.json and the static HTML shell', () => {
    const pkg = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    ) as { version: string };
    assert.equal(GAME_VERSION, pkg.version, 'version must match package.json');
    const androidGradle = readFileSync(
      new URL('../android/app/build.gradle', import.meta.url),
      'utf8',
    );
    const versionName = androidGradle.match(/versionName\s+"([^"]+)"/)?.[1];
    const versionCode = androidGradle.match(/versionCode\s+(\d+)/)?.[1];
    assert.equal(versionName, pkg.version, 'Android versionName must match package.json');
    assert.ok(versionCode && Number(versionCode) > 0, 'Android versionCode is a positive integer');
    const androidVariables = readFileSync(
      new URL('../android/variables.gradle', import.meta.url),
      'utf8',
    );
    assert.match(androidVariables, /minSdkVersion\s*=\s*26\b/);
    assert.ok(
      Number(androidVariables.match(/targetSdkVersion\s*=\s*(\d+)/)?.[1]) >= 36,
      'Android targetSdk must satisfy the Play API 36+ requirement',
    );
    assert.match(RELEASE_DATE_ISO, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(SHORT_DESCRIPTION.length <= 80, 'Play Store short description fits 80 chars');
    assert.ok(SHORT_DESCRIPTION.length > 20);

    // Release history: newest first, current version first, initial release preserved.
    assert.equal(RELEASES[0].version, GAME_VERSION);
    assert.equal(RELEASES[0].date, RELEASE_DATE_ISO);
    assert.equal(RELEASES[1].version, '1.0.0');
    assert.equal(RELEASES[1].date, INITIAL_RELEASE_DATE_ISO);
    assert.equal(INITIAL_RELEASE_DATE_ISO, '2026-12-10');
    assert.ok(RELEASES[0].date > RELEASES[1].date, 'release dates are newest first');

    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    assert.ok(html.includes(`"version": "${GAME_VERSION}"`), 'JSON-LD version matches');
    assert.ok(
      html.includes(`"datePublished": "${INITIAL_RELEASE_DATE_ISO}"`),
      'JSON-LD first-published date matches',
    );
    assert.ok(
      html.includes(`"dateModified": "${RELEASE_DATE_ISO}"`),
      'JSON-LD modified date matches',
    );
    assert.ok(html.includes(WEBSITE_URL), 'canonical/og URL matches');
    assert.ok(html.includes('/og-image.png'), 'social image is referenced');
    assert.ok(
      readFileSync(new URL('../public/og-image.png', import.meta.url)).length > 20_000,
      'social image exists',
    );
  });

  await test('Android APK download is published and offered in the install modal', () => {
    const pkg = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    ) as { version: string };
    const apkBytes = readFileSync(
      new URL(`../public/downloads/lantern-maze-${pkg.version}.apk`, import.meta.url),
    );
    assert.ok(apkBytes.length > 1_000_000, 'published APK is a full app package');
    assert.equal(apkBytes[0], 0x50, 'published file starts with ZIP signature P');
    assert.equal(apkBytes[1], 0x4b, 'published file starts with ZIP signature K');

    const installModal = readFileSync(
      new URL('../src/ui/PWAInstallButton.tsx', import.meta.url),
      'utf8',
    );
    assert.ok(installModal.includes('Download this game (APK)'));
    assert.ok(installModal.includes('lantern-maze-${GAME_VERSION}.apk'));
    assert.ok(installModal.includes('download={apkDownloadName}'));
    assert.ok(
      installModal.includes('handleShareUrl') && installModal.includes('<span>Share</span>'),
      'share button remains in the download modal',
    );

    const headers = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
    assert.ok(headers.includes('/downloads/*'));
    assert.ok(headers.includes('application/vnd.android.package-archive'));
    assert.ok(headers.includes('Content-Disposition: attachment'));

    const syncScript = readFileSync(
      new URL('../scripts/androidSync.mjs', import.meta.url),
      'utf8',
    );
    assert.ok(
      syncScript.includes("rmSync(path.join(assets, 'downloads')"),
      'Android sync excludes the downloadable APK from the app bundle',
    );
  });

  // Phase 2: server-side reports, moderation auth, persistent local blocks.
  await test('ReportService stores sanitized reports, validates statuses and expires them after 30 days', async () => {
    let now = 1_700_000_000_000;
    const service = new ReportService(new InMemoryReportStorage(), () => now);

    assert.equal(sanitizeReportReason(123).valid, false);
    assert.equal(sanitizeReportReason('a'.repeat(400)).value.length, 300);
    assert.ok(!sanitizeReportReason('bad\u202E<script>\ntext').value.includes('<'));
    assert.ok(!sanitizeReportReason('bad\u202E<script>\ntext').value.includes('\u202E'));

    const create = await service.createReport({
      matchId: 'match-1',
      roomCode: 'ABC123',
      reason: '  spam\n<script> alert(1)  ',
      reporter: { profileId: 'exp-1111aaaa', displayName: 'Reporter' },
      target: { profileId: 'EXP-2222BBBB', displayName: 'Target' },
    });
    assert.equal(create.ok, true);
    assert.ok(create.data?.reportId.startsWith('rep_'));
    assert.equal(create.data?.createdAt, now);
    assert.equal(create.data?.expiresAt, now + REPORT_RETENTION_MS);

    const stored = await service.getReport(create.data!.reportId);
    assert.ok(stored);
    assert.equal(stored!.status, 'open');
    assert.equal(stored!.reason, 'spam script alert(1)');
    assert.equal(stored!.reporter.profileId, 'EXP-1111AAAA');
    assert.equal(stored!.target.profileId, 'EXP-2222BBBB');
    assert.equal(stored!.target.displayName, 'Target');
    const recordKeys = [
      ...Object.keys(stored!),
      ...Object.keys(stored!.reporter),
      ...Object.keys(stored!.target),
    ];
    assert.ok(
      !recordKeys.some((k) => /(^|_)(ip|socket|voice)/i.test(k)),
      'no IP, socket id or voice fields in a report',
    );
    assert.ok(!('ip' in (stored! as unknown as Record<string, unknown>)));
    assert.ok(!('socketId' in (stored! as unknown as Record<string, unknown>)));

    const badStatus = await service.updateReport(create.data!.reportId, { status: 'deleted' });
    assert.equal(badStatus.ok, false);
    assert.equal(badStatus.code, 'INVALID_STATUS');
    assert.equal((await service.updateReport('rep_missing', { status: 'reviewed' })).code, 'NOT_FOUND');
    assert.equal(await service.getReport('../../other'), null);

    const updated = await service.updateReport(create.data!.reportId, {
      status: 'actioned',
      moderatorNote: 'Confirmed <spam>',
    });
    assert.equal(updated.ok, true);
    assert.equal(updated.data?.status, 'actioned');
    assert.equal(updated.data?.moderatorNote, 'Confirmed spam');
    assert.equal(updated.data?.reviewedAt, now);
    assert.equal(updated.data?.updatedAt, now);

    const listed = await service.listReports({ status: 'actioned' });
    assert.equal(listed.data?.length, 1);
    assert.equal((await service.listReports({ status: 'open' })).data?.length, 0);
    assert.equal((await service.listReports({ status: 'bogus' })).ok, false);

    now += REPORT_RETENTION_MS + 1;
    assert.equal(await service.getReport(create.data!.reportId), null);
    assert.equal((await service.listReports()).data?.length, 0);
    assert.equal(await service.deleteReport(create.data!.reportId), false);
  });

  await test('Report queue is capped at 200 and drops the oldest report first', async () => {
    let now = 1_700_000_000_000;
    const service = new ReportService(new InMemoryReportStorage(), () => now);
    const ids: string[] = [];
    for (let i = 0; i < MAX_STORED_REPORTS + 3; i += 1) {
      now += 1;
      const res = await service.createReport({
        matchId: `m-${i}`,
        reason: `report ${i}`,
        reporter: { displayName: 'Reporter' },
        target: { displayName: 'Target' },
      });
      assert.equal(res.ok, true);
      ids.push(res.data!.reportId);
    }
    const all = await service.listReports({ limit: 500 });
    assert.equal(all.data?.length, MAX_STORED_REPORTS);
    assert.equal(await service.getReport(ids[0]), null, 'oldest report evicted');
    assert.equal(await service.getReport(ids[1]), null, 'second oldest evicted');
    assert.equal(await service.getReport(ids[2]), null, 'third oldest evicted');
    assert.ok(await service.getReport(ids[3]), 'newer reports kept');
    assert.ok(await service.getReport(ids[ids.length - 1]), 'newest report kept');
    assert.equal(all.data![0].matchId, `m-${ids.length - 1}`, 'newest first');
  });

  await test('MatchManager sanitizes profile ids and report context comes from the same room', () => {
    const mm = new MatchManager();
    assert.equal(sanitizeProfileId('exp-1234abcd'), 'EXP-1234ABCD');
    assert.equal(sanitizeProfileId('not-an-id'), undefined);
    assert.equal(sanitizeProfileId('<script>'), undefined);

    const room = mm.createPrivateMatch(
      'host',
      'maze_001',
      'HostOne',
      0,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      'exp-aaaa1111',
    );
    assert.ok(room.ok);
    assert.equal(room.data!.players[0].profileId, 'EXP-AAAA1111');
    const code = room.data!.roomCode!;
    const joined = mm.joinPrivateMatch(
      'guest',
      code,
      'GuestTwo',
      1,
      undefined,
      undefined,
      'exp-bbbb2222',
    );
    assert.ok(joined.ok);
    assert.equal(joined.data!.players.find((p) => p.id === 'guest')!.profileId, 'EXP-BBBB2222');

    // Invalid ids are omitted, never stored raw.
    const badJoin = mm.joinPrivateMatch('guest2', code, 'GuestThree', 2, undefined, undefined, 'bad id');
    assert.ok(badJoin.ok);
    assert.equal(badJoin.data!.players.find((p) => p.id === 'guest2')!.profileId, undefined);

    const ctx = mm.getReportContext('host', 'guest');
    assert.equal(ctx.ok, true);
    assert.equal(ctx.data?.roomCode, code);
    assert.equal(ctx.data?.reporter.displayName, 'HostOne');
    assert.equal(ctx.data?.reporter.profileId, 'EXP-AAAA1111');
    assert.equal(ctx.data?.target.displayName, 'GuestTwo');
    assert.equal(ctx.data?.target.profileId, 'EXP-BBBB2222');

    assert.equal(mm.getReportContext('host', 'host').ok, false);
    assert.equal(mm.getReportContext('host', 'nobody').code, 'PLAYER_NOT_FOUND');
    assert.equal(mm.getReportContext('outsider', 'guest').code, 'NOT_IN_MATCH');
    assert.equal(mm.getReportContext('host', '').ok, false);
  });

  await test('Socket report handler saves a same-room report and rate-limits abuse', async () => {
    const server = http.createServer();
    const io = new MiniIO<ClientToServerEvents, ServerToClientEvents>();
    attachNodeWebSocketServer(io, server, '/ws');
    const mm = new MatchManager();
    const reports = new ReportService(new InMemoryReportStorage());
    registerSocketHandlers(io, mm, reports);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const url = `ws://127.0.0.1:${port}/ws`;
    const clients: GameSocket<ServerToClientEvents, ClientToServerEvents>[] = [];
    try {
      for (let i = 0; i < 2; i += 1) {
        const c = new GameSocket<ServerToClientEvents, ClientToServerEvents>(url);
        await new Promise<void>((resolve) => c.on('connect', resolve));
        clients.push(c);
      }
      const [host, guest] = clients;
      const createAck = await new Promise<{ ok: boolean; data?: MatchRoomSnapshot }>((resolve) =>
        host.emit(
          'lobby:createPrivate',
          {
            mazeId: 'maze_001',
            displayName: 'HostOne',
            colorIndex: 0,
            profileId: 'EXP-HOST1111',
          },
          (res) => resolve(res),
        ),
      );
      assert.equal(createAck.ok, true);
      const code = createAck.data!.roomCode!;
      const joinAck = await new Promise<{ ok: boolean }>((resolve) =>
        guest.emit(
          'lobby:joinPrivate',
          {
            roomCode: code,
            displayName: 'GuestTwo',
            colorIndex: 1,
            profileId: 'EXP-GUEST22',
          },
          (res) => resolve(res),
        ),
      );
      assert.equal(joinAck.ok, true);
      const guestId = guest.id!;

      const send = (targetPlayerId: string, reason?: string) =>
        new Promise<{ ok: boolean; code?: string; data?: { reportId: string } }>((resolve) =>
          host.emit('moderation:reportPlayer', { targetPlayerId, reason }, (res) => resolve(res)),
        );

      const okRes = await send(guestId, 'rude\n<script>');
      assert.equal(okRes.ok, true);
      assert.ok(okRes.data?.reportId.startsWith('rep_'));
      const saved = await reports.getReport(okRes.data!.reportId);
      assert.ok(saved);
      assert.equal(saved!.reporter.displayName, 'HostOne');
      assert.equal(saved!.reporter.profileId, 'EXP-HOST1111');
      assert.equal(saved!.target.displayName, 'GuestTwo');
      assert.equal(saved!.target.profileId, 'EXP-GUEST22');
      assert.equal(saved!.roomCode, code);
      assert.equal(saved!.reason, 'rude script');

      const selfReport = await send(host.id!, 'me');
      assert.equal(selfReport.ok, false);
      assert.equal(selfReport.code, 'INVALID_TARGET');
      const missing = await send('not-in-room', 'x');
      assert.equal(missing.ok, false);
      assert.equal(missing.code, 'PLAYER_NOT_FOUND');

      // Every report request counts toward the 4/minute budget, including the
      // rejected self/missing targets above; one more valid report fits.
      assert.equal((await send(guestId, 'again 0')).ok, true);
      const limited = await send(guestId, 'one too many');
      const limitedAgain = await send(guestId, 'another too many');
      assert.equal(limited.ok, false);
      assert.equal(limited.code, 'RATE_LIMITED');
      assert.equal(limitedAgain.code, 'RATE_LIMITED');
    } finally {
      clients.forEach((c) => c.disconnect());
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  await test('Moderation admin bearer auth is constant-time and fails closed when unset', async () => {
    assert.equal(await verifyAdminAuthorization('Bearer s3cret-token', 's3cret-token'), 'ok');
    assert.equal(await verifyAdminAuthorization('bearer s3cret-token', 's3cret-token'), 'ok');
    assert.equal(await verifyAdminAuthorization('Bearer wrong', 's3cret-token'), 'unauthorized');
    assert.equal(await verifyAdminAuthorization('Bearer ', 's3cret-token'), 'unauthorized');
    assert.equal(await verifyAdminAuthorization(null, 's3cret-token'), 'unauthorized');
    assert.equal(await verifyAdminAuthorization('Basic abc', 's3cret-token'), 'unauthorized');
    assert.equal(await verifyAdminAuthorization('Bearer s3cret-token', ''), 'unconfigured');
    assert.equal(await verifyAdminAuthorization('Bearer s3cret-token', undefined), 'unconfigured');

    const workerSource = readFileSync(new URL('../worker/src/index.ts', import.meta.url), 'utf8');
    assert.ok(workerSource.includes("'/moderation/reports'"));
    assert.ok(workerSource.includes('REPORT_ADMIN_TOKEN'));
    assert.ok(workerSource.includes('verifyAdminAuthorization'));
    assert.ok(workerSource.includes("'Cache-Control', 'no-store'") || workerSource.includes("'Cache-Control': 'no-store'"));
    const wrangler = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
    assert.ok(wrangler.includes('"/moderation/*"'), 'moderation routes are handled by the Worker');
    assert.ok(wrangler.includes('new_sqlite_classes = ["GameHub"]'), 'DO stays on the free SQLite backend');
  });

  await test('Persistent block list matches by profile id with name fallback and survives storage round-trips', () => {
    const storage = createMemoryStorage();
    let entries = loadBlockedPlayers(storage);
    assert.equal(entries.length, 0);

    entries = addBlockedPlayer(entries, { profileId: 'exp-aaaa1111', displayName: 'Mallory' }, 100);
    assert.equal(entries.length, 1);
    assert.equal(blockedEntryKey(entries[0]), 'id:EXP-AAAA1111');
    assert.equal(isBlockedPlayer(entries, { profileId: 'EXP-AAAA1111', displayName: 'Renamed' }), true);
    assert.equal(
      isBlockedPlayer(entries, { profileId: 'EXP-OTHER999', displayName: 'Mallory' }),
      false,
      'a different profile id with the same name is not hidden',
    );
    assert.equal(isBlockedPlayer(entries, { displayName: 'Mallory' }), true, 'name fallback');
    assert.equal(isBlockedPlayer(entries, { displayName: 'mallory' }), true, 'case-insensitive fallback');
    assert.equal(
      isBlockedPlayer(entries, { profileId: 'EXP-AAAA1111', displayName: 'Mallory' }, { selfProfileId: 'EXP-AAAA1111' }),
      false,
      'your own profile is never blocked',
    );

    // Name-only blocks hide by name until the profile id is known.
    let nameOnly = addBlockedPlayer([], { displayName: 'Eve' }, 200);
    assert.equal(blockedEntryKey(nameOnly[0]), 'name:eve');
    assert.equal(isBlockedPlayer(nameOnly, { displayName: 'EVE' }), true);
    assert.equal(isBlockedPlayer(nameOnly, { profileId: 'EXP-EVE12345', displayName: 'Eve' }), true);

    // A later profile-id block replaces the old name-only entry for that name.
    entries = addBlockedPlayer(entries, { profileId: 'EXP-EVE12345', displayName: 'Eve' }, 300);
    assert.equal(entries.length, 2);
    entries = addBlockedPlayer(entries, { profileId: 'EXP-EVE12345', displayName: 'EveRenamed' }, 301);
    assert.equal(entries.length, 2, 're-blocking updates in place');
    assert.equal(isBlockedPlayer(entries, { profileId: 'EXP-EVE12345', displayName: 'whatever' }), true);

    saveBlockedPlayers(entries, storage);
    const loaded = loadBlockedPlayers(storage);
    assert.deepEqual(loaded, entries);

    // Unblocking a target removes whichever form matched it.
    const withoutEve = removeBlockedPlayerForTarget(loaded, {
      profileId: 'EXP-EVE12345',
      displayName: 'EveRenamed',
    });
    assert.equal(withoutEve.length, 1);
    assert.equal(isBlockedPlayer(withoutEve, { profileId: 'EXP-EVE12345', displayName: 'Eve' }), false);
    assert.equal(removeBlockedPlayer(withoutEve, blockedEntryKey(withoutEve[0])).length, 0);

    // Room helper maps blocked entries to player ids.
    const players = [
      { id: 'p1', profileId: 'EXP-AAAA1111', displayName: 'Mallory' },
      { id: 'p2', profileId: 'EXP-SAFE9999', displayName: 'Mallory' },
      { id: 'p3', displayName: 'Mallory' },
      { id: 'p4', profileId: 'EXP-SELF0000', displayName: 'Me' },
    ];
    assert.deepEqual(
      getBlockedPlayerIds(players, [entries[0]], 'EXP-SELF0000'),
      ['p1', 'p3'],
    );

    // Malformed or hostile stored data is ignored safely.
    storage.setItem('labyrinth_blocked_players_v1', '{broken');
    assert.deepEqual(loadBlockedPlayers(storage), []);
    storage.setItem(
      'labyrinth_blocked_players_v1',
      JSON.stringify([
        null,
        { profileId: 'bad id', displayName: '<script>\nBob', blockedAt: 'x' },
        { displayName: '' },
        { profileId: 'exp-1234abcd', displayName: 'Ok', blockedAt: 5 },
      ]),
    );
    const cleaned = loadBlockedPlayers(storage);
    assert.equal(cleaned.length, 2);
    assert.ok(cleaned.every((e) => !e.displayName.includes('<')));
    assert.equal(cleaned.find((e) => e.profileId === 'EXP-1234ABCD')?.displayName, 'Ok');

    // Cap never grows without bound.
    let many: ReturnType<typeof loadBlockedPlayers> = [];
    for (let i = 0; i < 120; i += 1) {
      many = addBlockedPlayer(many, { profileId: `EXP-${String(i).padStart(8, '0')}`, displayName: `P${i}` }, i);
    }
    assert.equal(many.length, 100);
    assert.equal(isBlockedPlayer(many, { profileId: 'EXP-00000000' }), false);
    assert.equal(isBlockedPlayer(many, { profileId: 'EXP-00000119' }), true);

    // WebRTC manager refuses to create/accept connections to blocked peers.
    const rtc = new WebRTCManager(
      { sendVoiceState: () => undefined } as unknown as NetworkClient,
      null,
      () => undefined,
    );
    rtc.setBlockedPeers(['peer-a']);
    assert.equal(rtc.isPeerBlocked('peer-a'), true);
    assert.equal(rtc.isPeerBlocked('peer-b'), false);
    rtc.setBlockedPeers([]);
    assert.equal(rtc.isPeerBlocked('peer-a'), false);
  });

  await test('Blocked players cannot draw attention through world pings or trail markers', () => {
    const marker = (ownerId: string): TrailMarkerItem => ({
      id: `marker-${ownerId}`,
      ownerId,
      ownerName: ownerId,
      colorIndex: 0,
      kind: 'flare',
      position: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: 0, z: 1 },
      createdAt: 1,
      expiresAt: 2,
    });
    const ping = (ownerId: string): WorldPingItem => ({
      id: `ping-${ownerId}`,
      ownerId,
      ownerName: ownerId,
      colorIndex: 0,
      position: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: 0, z: 1 },
      label: 'Look here',
      targetKind: 'wall',
      createdAt: 1,
      expiresAt: 2,
    });
    const state: MatchWorldState = {
      collectedRelicIds: [],
      relicCollectors: {},
      activePlateIds: [],
      activeSwitchIds: [],
      openGateIds: [],
      exitUnlocked: false,
      markers: [marker('p1'), marker('p2')],
      pings: [ping('p1'), ping('p3')],
    };
    const filtered = filterWorldStateForBlockedPlayers(state, ['p1']);
    assert.deepEqual(filtered.markers.map((m) => m.ownerId), ['p2']);
    assert.deepEqual(filtered.pings.map((p) => p.ownerId), ['p3']);
    assert.equal(filtered.exitUnlocked, false);
    assert.equal(
      filterWorldStateForBlockedPlayers(state, []),
      state,
      'no blocked players returns the same state',
    );
  });

  await test('Legal copy discloses report storage, profile ids and persistent blocks', () => {
    const privacy = LEGAL_DOCS.find((d) => d.id === 'privacy')!;
    const safety = LEGAL_DOCS.find((d) => d.id === 'safety')!;
    const terms = LEGAL_DOCS.find((d) => d.id === 'terms')!;
    const privacyText = JSON.stringify(privacy);
    const safetyText = JSON.stringify(safety);
    const termsText = JSON.stringify(terms);
    assert.ok(privacyText.includes('Reports and moderation'));
    assert.ok(privacyText.includes('up to 30 days'));
    assert.ok(privacyText.includes('200 reports'));
    assert.ok(privacyText.includes('blocked players list'));
    assert.ok(privacyText.includes('random local player ID'));
    assert.ok(!/never stored|not sent to or stored/i.test(privacyText));
    assert.ok(safetyText.includes('block them'));
    assert.ok(safetyText.includes('up to 30 days'));
    assert.ok(safetyText.includes('Blocked players are saved only on your device'));
    assert.ok(termsText.includes('review player reports'));
    assert.ok(TERMS_VERSION >= '2026-12-18');
  });

  await test('Phase 3 split keeps heavy engine modules and handbook pages in lazy chunks', () => {
    const appSource = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
    for (const [modulePath, binding] of [
      ['audio/AudioManager.ts', 'AudioManager'],
      ['communication/WebRTCManager.ts', 'WebRTCManager'],
      ['game/GameEngine.ts', 'GameEngine'],
      ['multiplayer/NetworkClient.ts', 'NetworkClient'],
    ]) {
      assert.ok(
        appSource.includes(`import('./${modulePath}')`),
        `App lazily imports ${modulePath}`,
      );
      assert.ok(
        !appSource.includes(`import { ${binding}`),
        `App keeps ${binding} out of the main chunk`,
      );
    }

    const handbookSource = readFileSync(
      new URL('../src/ui/SurvivalHandbookModal.tsx', import.meta.url),
      'utf8',
    );
    for (let page = 0; page < 8; page += 1) {
      assert.ok(
        handbookSource.includes(`import('./handbook/HandbookPage${page}.tsx')`),
        `handbook page ${page} is a dynamic import`,
      );
      assert.ok(
        handbookSource.includes(`lazy(loadHandbookPage${page})`),
        `handbook page ${page} uses React.lazy`,
      );
      const pageSource = readFileSync(
        new URL(`../src/ui/handbook/HandbookPage${page}.tsx`, import.meta.url),
        'utf8',
      );
      assert.ok(
        pageSource.includes('export default function HandbookPage'),
        `handbook page ${page} has its own default component`,
      );
    }
    assert.ok(handbookSource.includes('HANDBOOK_PAGE_LOADERS'));
    assert.ok(
      !handbookSource.includes('Expedition Pack & Gear Slots') &&
        !handbookSource.includes('Field Manual: Movement & Key Controls') &&
        !handbookSource.includes('Quick-Reference Control Sheet'),
      'page bodies are no longer inlined in the handbook shell',
    );

    const engineSource = readFileSync(
      new URL('../src/game/GameEngine.ts', import.meta.url),
      'utf8',
    );
    assert.ok(engineSource.includes("import { FootprintTrail } from './FootprintTrail.ts'"));
    assert.ok(engineSource.includes('this.footprintTrail.update(dt, this.paused)'));
    assert.equal(MAX_FOOTPRINTS, 140);
    assert.equal(FOOTPRINT_LIFETIME_SEC, 12);

    const viteSource = readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8');
    assert.ok(viteSource.includes("if (path.includes('/node_modules/three/')) return 'three'"));
    assert.ok(
      viteSource.includes('/node_modules/react/') &&
        viteSource.includes("return 'react';"),
      'vendor chunks stay split from app code',
    );
  });

  await test('Handbook render helpers map quick-ref accents and highlight text safely', () => {
    const gold = quickRefBadgeClass('gold');
    const ember = quickRefBadgeClass('ember');
    const fallback = quickRefBadgeClass();
    assert.notEqual(gold, ember);
    assert.notEqual(gold, fallback);
    assert.notEqual(ember, fallback);
    assert.ok(gold.includes('text-[#f4c55b]'));
    assert.ok(ember.includes('text-[#f7b08a]'));
    assert.ok(fallback.includes('text-[#f2ece1]'));

    assert.equal(renderQuickRefHighlightedText('Walk / Strafe', ''), 'Walk / Strafe');
    const highlighted = renderQuickRefHighlightedText('Run / Sprint (7.1 m/s)', 'sprint');
    assert.ok(Array.isArray(highlighted), 'non-empty query returns highlight segments');
    assert.ok(highlighted.length > 1, 'matched token is split from surrounding text');
  });

  await test('Phase 4 settings sanitize language, vibration and wake-lock defaults', () => {
    assert.equal(DEFAULT_SETTINGS.language, 'en');
    assert.equal(DEFAULT_SETTINGS.vibration, true);
    assert.equal(DEFAULT_SETTINGS.keepScreenAwake, true);

    const storage = createMemoryStorage();
    storage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({ vibration: 'yes', keepScreenAwake: 0, language: 'fr', lanternColor: 'moss' }),
    );
    const cleaned = loadSettings(storage);
    assert.equal(cleaned.vibration, true);
    assert.equal(cleaned.keepScreenAwake, true);
    assert.equal(cleaned.language, 'en');
    assert.equal(cleaned.lanternColor, 'moss');

    storage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({ vibration: false, keepScreenAwake: false, language: 'ta' }),
    );
    const chosen = loadSettings(storage);
    assert.equal(chosen.vibration, false);
    assert.equal(chosen.keepScreenAwake, false);
    assert.equal(chosen.language, 'ta');
  });

  await test('Star ratings: escape + par time + relic, bounded by relic presence', () => {
    assert.equal(maxStarsForMaze(0), 2);
    assert.equal(maxStarsForMaze(1), 3);
    assert.equal(starCountForRun(-1, undefined), 0);
    assert.equal(starCountForRun(1000, undefined), 1);
    const par = { gold: 30_000, silver: 45_000, bronze: 60_000 };

    // No relic in the level: maximum is 2 stars (escape + beat par).
    assert.equal(starCountForRun(20_000, par, 0, 0), 2);
    assert.equal(starCountForRun(30_000, par, 0, 0), 2);
    assert.equal(starCountForRun(30_001, par, 0, 0), 1);
    assert.equal(starCountForRun(45_000, par, 0, 0), 1);

    // Relic present but missed: escape alone (1★) or escape + par (2★).
    assert.equal(starCountForRun(20_000, par, 2, 0), 2);
    assert.equal(starCountForRun(30_001, par, 2, 0), 1);
    assert.equal(starCountForRun(20_000, par, 2, 1), 2);
    assert.equal(starCountForRun(30_001, par, 2, 1), 1);

    // Relic collected on top of escape + par earns the third star.
    assert.equal(starCountForRun(20_000, par, 2, 2), 3);
    assert.equal(starCountForRun(30_000, par, 2, 2), 3);
    assert.equal(starCountForRun(30_001, par, 2, 2), 2);
    assert.equal(starCountForRun(45_000, par, 2, 2), 2);
    assert.equal(starCountForRun(Number.NaN, par, 2, 2), 0);

    const storage = createMemoryStorage();
    const relicMaze = MAZES.find((maze) => maze.story?.rules.marble)!;
    const relicCount = activeRelicTotalForMaze(relicMaze);
    assert.ok(relicCount > 0, 'a marble-rule story level has active relics');
    assert.equal(maxStarsForMazeDefinition(relicMaze), 3);
    const goldTime = relicMaze.parTimesMs!.gold;

    const first = recordStars({}, relicMaze.id, goldTime, storage, {
      relicCollected: relicCount,
    });
    assert.equal(first.earned, 3);
    assert.equal(first.improved, true);
    assert.equal(first.stars[relicMaze.id], 3);
    assert.deepEqual(loadStars(storage), { [relicMaze.id]: 3 });

    // Slower later run never removes the best rating, but reflects the new rule.
    const slower = recordStars(first.stars, relicMaze.id, goldTime + 400_000, storage, {
      relicCollected: relicCount,
    });
    assert.equal(slower.improved, false);
    assert.equal(slower.earned, 2);
    assert.equal(slower.stars[relicMaze.id], 3);
    assert.equal(starsForMaze(loadStars(storage), relicMaze.id), 3);
    assert.equal(totalStars(loadStars(storage)), 3);

    // Relic-less story levels cap at 2 stars, even if old data claimed 3.
    const noRelicMaze = MAZES.find((maze) => !maze.story?.rules.marble)!;
    assert.equal(activeRelicTotalForMaze(noRelicMaze), 0);
    assert.equal(maxStarsForMazeDefinition(noRelicMaze), 2);
    const noRelicBest = recordStars(
      {},
      noRelicMaze.id,
      noRelicMaze.parTimesMs!.gold - 1,
      storage,
      { relicCollected: noRelicMaze.relics?.length ?? 0 },
    );
    assert.equal(noRelicBest.earned, 2);
    assert.deepEqual(
      sanitizeStarMap({ [noRelicMaze.id]: 3, [relicMaze.id]: 3 }),
      { [noRelicMaze.id]: 2, [relicMaze.id]: 3 },
      'legacy 3-star values on relic-less levels are clamped to 2',
    );

    // Heritage levels have active relics, so 3 stars are possible there.
    const heritage = HERITAGE_MAZES[0];
    const heritageRelics = activeRelicTotalForMaze(heritage);
    assert.ok(heritageRelics > 0);
    assert.equal(maxStarsForMazeDefinition(heritage), 3);
    const heritageRun = recordStars({}, heritage.id, heritage.parTimesMs!.gold - 1, storage, {
      relicCollected: heritageRelics,
    });
    assert.equal(heritageRun.earned, 3);
    assert.equal(starsForMaze(loadStars(storage), heritage.id), 3);

    // Unknown/procedural ids are ignored; stored junk is sanitized.
    const unknown = recordStars(first.stars, 'daily_not_a_maze', 1000, storage);
    assert.equal(unknown.earned, 0);
    assert.equal(unknown.improved, false);
    assert.deepEqual(sanitizeStarMap({ [relicMaze.id]: 9, '../evil': 3, other: 2 }), {});
    storage.setItem(STAR_STORAGE_KEY, '{broken json');
    assert.deepEqual(loadStars(storage), {});
    assert.deepEqual(resetStars(storage), {});
  });

  await test('Tamil Heritage collection: playable catalog, tab, labels and star rules', () => {
    assert.equal(HERITAGE_MAZES.length, 3);
    assert.equal(MAZES.length, 30, 'story campaign stays exactly 30 levels');
    assert.equal(CATALOG_MAZES.length, 33);
    const result = validateMazeCatalog([...CATALOG_MAZES]);
    assert.equal(result.valid, true, result.errors.join('; '));
    for (const maze of HERITAGE_MAZES) {
      assert.equal(maze.region, 'Tamil Heritage');
      assert.equal(maze.story, undefined);
      assert.ok((maze.relics?.length ?? 0) > 0, `${maze.id} has active relics`);
      assert.ok((maze.parTimesMs?.gold ?? 0) > 0, `${maze.id} has par times`);
      assert.equal(getMazeById(maze.id)?.id, maze.id);
      assert.ok(validateMazeCatalog([...CATALOG_MAZES]) && validateMazeDefinition(maze).valid);
    }
    assert.equal(mazeOrderLabel(HERITAGE_MAZES[0]), 'Heritage 01');
    assert.equal(mazeRunLabel(HERITAGE_MAZES[0]), 'Tamil Heritage');

    const daily = generateProceduralMaze(getDailyMazeParams(new Date('2026-12-16T12:00:00Z')));
    const weekly = generateProceduralMaze(getWeeklyMazeParams(new Date('2026-12-16T12:00:00Z')));
    const collection = [...CATALOG_MAZES, daily, weekly];
    const heritageTab = getMapCollection(collection, 'Heritage');
    assert.deepEqual(
      heritageTab.map((maze) => maze.id),
      HERITAGE_MAZES.map((maze) => maze.id),
    );
    const all = getMapCollection(collection, 'All');
    assert.ok(all.some((maze) => maze.id === HERITAGE_MAZES[0].id));
    const easy = getMapCollection(collection, 'Easy');
    assert.ok(
      !easy.some((maze) => maze.id === HERITAGE_MAZES[0].id),
      'Heritage maps stay out of story difficulty tabs',
    );
    assert.ok(MAP_COLLECTION_TABS.includes('Heritage'));
    assert.deepEqual(MAP_COLLECTION_TABS.slice(-2), ['Daily', 'Weekly']);
  });

  await test('Earned lantern tints unlock from badges, block locked picks and survive backup', () => {
    const storage = createMemoryStorage();
    const baseProfile = loadProfile(storage, 'Tamil Explorer');
    const baseCampaign = loadCampaignProgress(storage);

    const freshBadges = computeUnlocks({ profile: baseProfile, campaign: baseCampaign, weeklyStreak: 0 });
    assert.deepEqual(getUnlockedLanternColors(freshBadges), ['warm', 'ember', 'natural', 'cool', 'frost']);
    assert.equal(isLanternColorUnlocked('moss', freshBadges), false);
    assert.equal(isLanternColorUnlocked('royal', freshBadges), false);
    assert.equal(isLanternColorUnlocked('starlight', freshBadges), false);
    assert.equal(getLanternColorRequirement('moss', freshBadges), 'Complete Chapter 1 (8 mazes).');
    assert.equal(sanitizeEquippedLanternColor('royal', freshBadges), 'warm');
    assert.equal(sanitizeEquippedLanternColor('frost', freshBadges), 'frost');

    const chapterOneIds = MAZES.slice(0, 8).map((m) => m.id);
    const chapterOneCampaign = { ...baseCampaign, completedMapIds: chapterOneIds };
    const chapterOneBadges = computeUnlocks({
      profile: baseProfile,
      campaign: chapterOneCampaign,
      weeklyStreak: 0,
    });
    assert.equal(isLanternColorUnlocked('moss', chapterOneBadges), true);
    assert.equal(sanitizeEquippedLanternColor('moss', chapterOneBadges), 'moss');
    assert.equal(isLanternColorUnlocked('royal', chapterOneBadges), false);

    const goldProfile = {
      ...baseProfile,
      personalBests: Object.fromEntries(
        MAZES.slice(0, 10).map((m) => [m.id, m.parTimesMs!.gold - 1]),
      ),
    };
    const collectorBadges = computeUnlocks({
      profile: goldProfile,
      campaign: chapterOneCampaign,
      weeklyStreak: 0,
    });
    assert.equal(isLanternColorUnlocked('royal', collectorBadges), true);

    const masterProfile = {
      ...baseProfile,
      personalBests: Object.fromEntries(MAZES.map((m) => [m.id, m.parTimesMs!.gold - 1])),
    };
    const masterCampaign = { ...baseCampaign, completedMapIds: MAZES.map((m) => m.id) };
    const masterBadges = computeUnlocks({
      profile: masterProfile,
      campaign: masterCampaign,
      weeklyStreak: 0,
    });
    assert.deepEqual(getUnlockedLanternColors(masterBadges), [
      'warm',
      'ember',
      'natural',
      'cool',
      'frost',
      'moss',
      'royal',
      'starlight',
    ]);
    assert.equal(sanitizeEquippedLanternColor('starlight', masterBadges), 'starlight');

    // Backup round-trip preserves stars, weekly challenge and settings; older backups without stars load empty.
    const settings = loadSettings(storage);
    const stars = { [MAZES[0].id]: 2 as const, [MAZES[1].id]: 1 as const };
    const weekly: WeeklyChallengeRecord = {
      lastWeekKey: '2026-W50',
      streak: 4,
      bestMs: 45_000,
    };
    const backup = createBackup(masterProfile, masterCampaign, settings, stars, weekly);
    const restored = importBackup(encodeBackupCode(backup));
    assert.deepEqual(restored.stars, stars);
    assert.equal(restored.hadStars, true);
    assert.deepEqual(restored.weeklyChallenge, weekly);
    const oldBackup = JSON.parse(serializeBackup(backup));
    delete oldBackup.stars;
    delete oldBackup.weeklyChallenge;
    const fromOld = parseBackupInput(JSON.stringify(oldBackup));
    assert.equal(fromOld.stars, undefined);
    assert.equal(fromOld.weeklyChallenge, undefined);
    const restoredOld = restoreBackup(fromOld);
    assert.deepEqual(restoredOld.stars, {});
    assert.equal(restoredOld.hadStars, false);
    assert.equal(
      restoredOld.weeklyChallenge,
      undefined,
      'older backups do not reset a local weekly streak',
    );
    const badStars = JSON.parse(serializeBackup(backup));
    badStars.stars = { [MAZES[0].id]: 99, '../evil': 3 };
    badStars.weeklyChallenge = { lastWeekKey: 'not-a-week', streak: -5, bestMs: 'oops' };
    const sanitized = restoreBackup(parseBackupInput(JSON.stringify(badStars)));
    assert.deepEqual(sanitized.stars, {});
    assert.deepEqual(sanitized.weeklyChallenge, EMPTY_WEEKLY_RECORD);

    // Restoring an earned tint onto a fresh profile clamps it at the restore layer.
    const freshProfile = loadProfile(storage, 'Fresh Explorer');
    const freshCampaign = loadCampaignProgress(storage);
    const lockedBackup = createBackup(
      freshProfile,
      freshCampaign,
      { ...settings, lanternColor: 'royal' },
      {},
      { ...EMPTY_WEEKLY_RECORD },
    );
    const restoredLocked = restoreBackup(parseBackupInput(serializeBackup(lockedBackup)));
    assert.equal(restoredLocked.settings.lanternColor, 'warm');
    const monthly = restoreBackup(
      parseBackupInput(
        serializeBackup({
          ...lockedBackup,
          weeklyChallenge: { lastWeekKey: '2026-W50', streak: 4, bestMs: 30_000 },
        }),
      ),
    );
    assert.equal(monthly.weeklyChallenge?.streak, 4);
    assert.equal(loadWeeklyChallenge(createMemoryStorage()).streak, 0);
    const weeklyStorage = createMemoryStorage();
    saveWeeklyChallenge(monthly.weeklyChallenge!, weeklyStorage);
    assert.equal(loadWeeklyChallenge(weeklyStorage).streak, 4);
  });

  await test('Haptics controller patterns, throttling and disabled/unsupported paths work', () => {
    const firstPattern = HAPTIC_PATTERNS.success;
    assert.ok(typeof firstPattern === 'number' ? firstPattern > 0 : firstPattern.length > 0);
    for (const [kind, pattern] of Object.entries(HAPTIC_PATTERNS)) {
      if (typeof pattern === 'number') assert.ok(pattern > 0, kind);
      else assert.ok(pattern.length > 0 && pattern.every((n) => n > 0), kind);
    }

    const calls: Array<number | number[]> = [];
    const controller = new HapticsController({
      target: { vibrate: (pattern) => { calls.push(pattern); return true; } },
      now: () => 1000,
    });
    assert.equal(controller.isSupported(), true);
    assert.equal(controller.trigger('selection', false), false);
    assert.equal(calls.length, 0);
    assert.equal(controller.trigger('selection', true), true);
    assert.equal(calls.length, 1);
    assert.equal(controller.trigger('selection', true), false, 'same cue is throttled');
    controller.cancel();
    assert.equal(calls[calls.length - 1], 0);

    // A second controller with advancing clock can send again.
    let clock = 0;
    const throttled = new HapticsController({
      target: { vibrate: () => true },
      now: () => clock,
      repeatGapMs: 100,
      minGapMs: 20,
    });
    assert.equal(throttled.trigger('light', true), true);
    clock = 50;
    assert.equal(throttled.trigger('light', true), false);
    clock = 120;
    assert.equal(throttled.trigger('light', true), true);
    const unsupported = new HapticsController({ target: null });
    assert.equal(unsupported.isSupported(), false);
    assert.equal(unsupported.trigger('success', true), false);
  });

  await test('Screen wake lock acquires only while wanted and visible, and releases on stop', async () => {
    let sentinelCount = 0;
    const sentinels: Array<WakeLockSentinelLike & { released: boolean }> = [];
    const wakeLock: WakeLockLike = {
      request: async () => {
        sentinelCount += 1;
        const listeners: Array<() => void> = [];
        const sentinel = {
          released: false,
          release: async () => {
            sentinel.released = true;
            for (const listener of listeners) listener();
          },
          addEventListener: (_type: 'release', listener: () => void) => listeners.push(listener),
          removeEventListener: (_type: 'release', listener: () => void) => {
            const index = listeners.indexOf(listener);
            if (index >= 0) listeners.splice(index, 1);
          },
        };
        sentinels.push(sentinel);
        return sentinel;
      },
    };
    let visibility: DocumentVisibilityState = 'visible';
    const visibilityListeners: Array<() => void> = [];
    const doc: WakeLockDocumentLike = {
      get visibilityState() { return visibility; },
      addEventListener: (_type: 'visibilitychange', listener: () => void) => visibilityListeners.push(listener),
      removeEventListener: (_type: 'visibilitychange', listener: () => void) => {
        const index = visibilityListeners.indexOf(listener);
        if (index >= 0) visibilityListeners.splice(index, 1);
      },
    };
    const controller = new ScreenWakeLockController({ wakeLock, targetDocument: doc });
    assert.equal(controller.isSupported(), true);
    await controller.setActive(true);
    assert.equal(sentinelCount, 1);
    assert.equal(controller.isHeld(), true);
    assert.equal(sentinels[0].released, false);

    // Hidden tab: platform releases the lock; returning visible re-acquires.
    visibility = 'hidden';
    for (const listener of [...visibilityListeners]) listener();
    await Promise.resolve();
    assert.equal(controller.isHeld(), false);
    visibility = 'visible';
    for (const listener of [...visibilityListeners]) listener();
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(sentinelCount, 2);
    assert.equal(controller.isHeld(), true);

    await controller.setActive(false);
    assert.equal(controller.isHeld(), false);
    assert.equal(sentinels[1].released, true);

    // Hidden before activation: do not request until visible again.
    visibility = 'hidden';
    await controller.setActive(true);
    assert.equal(sentinelCount, 2);
    visibility = 'visible';
    for (const listener of [...visibilityListeners]) listener();
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(sentinelCount, 3);
    controller.dispose();
    assert.equal(visibilityListeners.length, 0);
    assert.equal(sentinels[2].released, true);

    const noApi = new ScreenWakeLockController({ wakeLock: undefined, targetDocument: doc });
    assert.equal(noApi.isSupported(), false);
    await noApi.setActive(true);
    noApi.dispose();
  });

  await test('English and Tamil string lists stay in sync, interpolate safely and fall back', () => {
    const englishKeys = Object.keys(ENGLISH_STRINGS).sort();
    const tamilKeys = Object.keys(TAMIL_STRINGS).sort();
    assert.deepEqual(tamilKeys, englishKeys, 'Tamil dictionary covers every English key');
    for (const key of englishKeys) {
      assert.ok(ENGLISH_STRINGS[key as keyof typeof ENGLISH_STRINGS].length > 0, key);
      assert.ok(TAMIL_STRINGS[key as keyof typeof TAMIL_STRINGS].length > 0, key);
    }
    assert.equal(SUPPORTED_LANGUAGES.length, 2);
    assert.deepEqual(SUPPORTED_LANGUAGES.map((l) => l.id), ['en', 'ta']);
    assert.notEqual(TAMIL_STRINGS['settings.title'], ENGLISH_STRINGS['settings.title']);
    assert.equal(/[\u0B80-\u0BFF]/.test(TAMIL_STRINGS['settings.haptics']), true);
    assert.match(TAMIL_STRINGS['heritage.title'], /[\u0B80-\u0BFF]/);

    assert.equal(sanitizeLanguage('ta'), 'ta');
    assert.equal(sanitizeLanguage('en'), 'en');
    assert.equal(sanitizeLanguage('fr'), DEFAULT_LANGUAGE);
    assert.equal(sanitizeLanguage(undefined), 'en');
    assert.equal(translate('en', 'settings.lanternLocked', { requirement: 'Reach it' }), 'Locked - Reach it');
    assert.equal(
      translate('ta', 'settings.lanternLocked', { requirement: 'Reach it' }),
      TAMIL_STRINGS['settings.lanternLocked'].replace('{requirement}', 'Reach it'),
    );
    assert.equal(translate('en', 'settings.lanternLocked'), 'Locked - {requirement}');

    setLanguage('ta');
    assert.equal(getLanguage(), 'ta');
    assert.equal(t('settings.title'), TAMIL_STRINGS['settings.title']);
    setLanguage('en');
    assert.equal(t('settings.title'), 'Settings');
  });

  await test('Tamil heritage chapter cites verifiable bilingual facts and stays lazy', () => {
    assert.ok(TAMIL_HERITAGE_FACTS.length >= 5);
    const ids = new Set<string>();
    const allowedHosts = new Set(['www.britannica.com', 'whc.unesco.org']);
    for (const fact of TAMIL_HERITAGE_FACTS) {
      assert.ok(fact.id.length > 0 && !ids.has(fact.id));
      ids.add(fact.id);
      assert.ok(fact.englishTitle.length > 0 && fact.tamilTitle.length > 0);
      assert.ok(fact.body.length > 40 && fact.tamil.length > 20);
      assert.match(fact.tamil, /[\u0B80-\u0BFF]/, fact.id);
      const url = new URL(fact.source.url);
      assert.equal(url.protocol, 'https:');
      assert.ok(allowedHosts.has(url.hostname), fact.source.url);
      assert.ok(fact.source.label.length > 0);
    }
    const titles = TAMIL_HERITAGE_FACTS.map((fact) => fact.englishTitle).join(' ');
    for (const expected of ['Tamil', 'Sangam', 'Thirukkural', 'Chola', 'Mamallapuram', 'Pongal']) {
      assert.ok(titles.includes(expected), expected);
    }

    const handbookSource = readFileSync(
      new URL('../src/ui/SurvivalHandbookModal.tsx', import.meta.url),
      'utf8',
    );
    assert.ok(handbookSource.includes('const TOTAL_PAGES = 8'));
    assert.ok(handbookSource.includes("import('./handbook/HandbookPage7.tsx')"));
    assert.ok(handbookSource.includes('lazy(loadHandbookPage7)'));

    const pageSource = readFileSync(
      new URL('../src/ui/handbook/HandbookPage7.tsx', import.meta.url),
      'utf8',
    );
    assert.ok(pageSource.includes('lang="ta"'));
    assert.ok(pageSource.includes('SOURCES'));
    assert.ok(pageSource.includes('rel="noopener noreferrer"'));
  });

  await test('Phase 4 features are wired into the app lifecycle without source regressions', () => {
    const appSource = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
    assert.ok(appSource.includes('new ScreenWakeLockController()'));
    assert.ok(appSource.includes("screen === 'playing' && !paused && settings.keepScreenAwake"));
    assert.ok(appSource.includes('new HapticsController()'));
    assert.ok(appSource.includes('recordStars(starsRef.current, mazeId, ms, undefined'));
    assert.ok(appSource.includes('relicTotal: options?.relicTotal'));
    assert.ok(appSource.includes('relicCollected: options?.relicCollected'));
    assert.ok(appSource.includes('snapshot.worldState?.collectedRelicIds'));
    assert.ok(appSource.includes('relicTotal={victoryInfo.relicTotal}'));
    assert.ok(appSource.includes("setLanguage(loaded.language)"));
    assert.ok(appSource.includes('sanitizeEquippedLanternColor'));
    assert.ok(appSource.includes('saveStars(restored.stars)'));
    assert.ok(appSource.includes('if (restored.hadStars)'));
    assert.ok(appSource.includes('saveWeeklyChallenge(restored.weeklyChallenge)'));
    assert.ok(appSource.includes('unlockBadges={unlockBadges}'));
    assert.ok(appSource.includes('backupStars={stars}'));

    const settingsSource = readFileSync(new URL('../src/ui/SettingsScreen.tsx', import.meta.url), 'utf8');
    assert.ok(settingsSource.includes("updateField('language'"));
    assert.ok(settingsSource.includes("updateField('vibration'"));
    assert.ok(settingsSource.includes("updateField('keepScreenAwake'"));
    assert.ok(settingsSource.includes('LANTERN_COLOR_PRESETS'));
    assert.ok(settingsSource.includes('createBackup(backupProfile, backupCampaign, settings, backupStars)'));

    const victorySource = readFileSync(new URL('../src/ui/VictoryScreen.tsx', import.meta.url), 'utf8');
    assert.ok(
      victorySource.includes('starCountForRun(elapsedMs, maze.parTimesMs, relicTotal, relicCollected)'),
    );
    assert.ok(victorySource.includes('maxStarsForMaze(relicTotal)'));
    const mapSource = readFileSync(new URL('../src/ui/MapSelectorDrawer.tsx', import.meta.url), 'utf8');
    assert.ok(mapSource.includes('stars?: StarMap'));
    assert.ok(mapSource.includes('stars[maze.id]'));
    assert.ok(mapSource.includes('maxStarsForMazeDefinition(maze)'));
    const gameSource = readFileSync(new URL('../src/game/GameEngine.ts', import.meta.url), 'utf8');
    assert.ok(gameSource.includes('relicTotal'));
    assert.ok(gameSource.includes('relicCollected'));

    // Existing campaign catalogue stays untouched at 30 story mazes / 8 handbook pages.
    assert.equal(MAZES.length, 30);
    assert.equal(HERITAGE_MAZES.length, 3);
  });

  await test('Project text files are BOM-free valid UTF-8 with no replacement/control corruption', () => {
    const skipDirs = new Set(['node_modules', '.git', 'dist', '.wrangler', 'coverage', '.vite']);
    const textExt = new Set([
      '.ts', '.tsx', '.js', '.mjs', '.cjs', '.json', '.md', '.css', '.html', '.toml', '.txt',
      '.webmanifest', '.svg',
    ]);
    const root = new URL('../', import.meta.url);
    const broken: string[] = [];
    const bom: string[] = [];
    let checked = 0;
    const walk = (url: URL, relative: string) => {
      for (const entry of readdirSync(url, { withFileTypes: true })) {
        if (skipDirs.has(entry.name)) continue;
        const childUrl = new URL(entry.name + (entry.isDirectory() ? '/' : ''), url);
        const childRelative = relative ? `${relative}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          walk(childUrl, childRelative);
          continue;
        }
        const dot = entry.name.lastIndexOf('.');
        const ext = dot >= 0 ? entry.name.slice(dot).toLowerCase() : '';
        if (!textExt.has(ext)) continue;
        checked += 1;
        const bytes = readFileSync(childUrl);
        if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
          bom.push(childRelative);
        }
        try {
          const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
          if (text.includes('\uFFFD') || text.includes('\0') || /[\u0080-\u009F]/.test(text)) {
            broken.push(childRelative);
          }
        } catch {
          broken.push(childRelative);
        }
      }
    };
    walk(root, '');
    assert.ok(checked > 100, `scanned ${checked} text files`);
    assert.deepEqual(bom, [], 'UTF-8 BOMs must be stripped');
    assert.deepEqual(broken, [], 'invalid UTF-8 / replacement / control characters');
  });

  console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) {
    process.exitCode = 1;
  }
}

void run();
