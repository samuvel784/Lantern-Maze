import { EmoteButton } from './EmoteButton.tsx';
import type { EmoteKind } from '../../shared/characters.ts';
import { hasSeenCoachHint, markCoachHintSeen } from '../storage/HintStorage.ts';
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  Ban,
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  Copy,
  Crown,
  Dices,
  Ghost,
  KeyRound,
  LogOut,
  Flag,
  MessageSquare,
  MessageSquareOff,
  Mic,
  MicOff,
  Play,
  RefreshCw,
  Send,
  Settings,

  Trophy,
  UserCheck,
  UserPlus,
  UserX,
  Users,
  Volume2,
  VolumeX,
  Share2,
} from 'lucide-react';
import type {
  ChatMessage,
  MatchRoomSnapshot,
  MazeDefinition,
  MazeRuleConfig,
} from '../../shared/types.ts';
import type { VoiceStatusSnapshot } from '../communication/WebRTCManager.ts';
import { PLAYER_COLORS } from '../game/GameConfig.ts';
import type { CampaignProgress } from '../storage/CampaignStorage.ts';
import type { LocalProfile } from '../storage/ProfileStorage.ts';
import type { CustomHudLayout, TouchControlsMode } from '../storage/SettingsStorage.ts';
import { copyText } from '../utils/clipboard.ts';
import { mazeOrderLabel } from '../utils/mazeLabel.ts';
import { InviteModal } from './InviteModal.tsx';
import { GhostChallengeModal } from './GhostChallengeModal.tsx';
import { VirtualSprintJoystick } from './VirtualSprintJoystick.tsx';

export type LobbyQueueMode = 'campaign' | 'private';

interface LobbyHubProps {
  profile: LocalProfile;
  campaign: CampaignProgress;
  connected: boolean;
  muted: boolean;
  selectedMaze: MazeDefinition;
  rules: MazeRuleConfig;
  queueMode: LobbyQueueMode;
  match: MatchRoomSnapshot | null;
  localPlayerId: string;
  isSearching: boolean;
  errorMessage: string | null;
  /** Neutral room activity notice (teammate kicked / left). */
  noticeMessage?: string | null;
  voiceStatus: VoiceStatusSnapshot;
  peerVoiceStates: Record<string, { micEnabled: boolean; muted: boolean; speakerEnabled?: boolean }>;
  messages: ChatMessage[];
  onSelectMode: (mode: LobbyQueueMode) => void;
  onChangeRules: (rules: MazeRuleConfig) => void;
  onOpenEndlessGenerator: () => void;
  onSelectDailyTrial: () => void;
  onSelectWeeklyTrial?: () => void;
  weeklyStreak?: number;
  onOpenMapDrawer: () => void;
  onEditProfile: () => void;
  onOpenSettings: () => void;
  onEmote?: (kind: EmoteKind) => void;
  onToggleMute: () => void;
  onRotateDiorama: (deltaX: number, deltaY?: number) => void;
  onResetDioramaView?: () => void;
  onCreateTeamCode: () => void;
  onLaunchAction: () => void;
  onJoinPrivateCode: (code: string) => void;
  onToggleReady: (ready: boolean) => void;
  onKickPlayer: (playerId: string) => void;
  onLeaveRoom: () => void;
  onEnableMic: () => void;
  onDisableMic: () => void;
  onToggleVoiceMute: () => void;
  onToggleSpeaker: () => void;
  onTogglePeerVoiceMute: (peerId: string) => void;
  onTogglePeerAllAudioMute: (peerId: string) => void;
  onReconnectVoice: () => void;
  onResetVoiceSession: () => void;
  onSendChat: (text: string) => void;
  onSetVirtualJoystick?: (x: number, y: number) => void;
  onSetTouchSprint?: (active: boolean) => void;
  onJump?: () => void;
  onLobbyDragStateChange?: (dragging: boolean) => void;
  hudLayout?: CustomHudLayout;
  touchControlsMode?: TouchControlsMode;
  under13Restricted?: boolean;
  onOpenHandbook?: () => void;
  /** When off (Settings > Tutorial & Coach Hints), hide coach hints in the lobby. */
  showCoachHints?: boolean;
  /** Room code from an invite link, prefilled into the join box. */
  inviteCode?: string | null;
  /** Players whose text chat is hidden locally (remembered for this room session). */
  mutedChatPlayerIds?: string[];
  onToggleTextMute?: (playerId: string) => void;
  onReportPlayer?: (playerId: string, playerName: string) => void;
  /** Room players hidden by the persistent local block list. */
  blockedPlayerIds?: string[];
  onToggleBlockPlayer?: (playerId: string) => void;
}

const MODE_OPTIONS: {
  id: LobbyQueueMode;
  label: string;
  sub: string;
  icon: typeof Trophy;
  onlineOnly?: boolean;
}[] = [
  { id: 'campaign', label: 'Campaign', sub: '30-Level Story', icon: Trophy },
  { id: 'private', label: 'Squad Room', sub: 'Friends · Room Code', icon: Users, onlineOnly: true },
];

function LobbyWorldEmblem({ maze }: { maze: MazeDefinition }) {
  return (
    <div
      className="flex h-10 w-10 sm:h-12 sm:w-12 shrink-0 flex-col items-center justify-center rounded-lg border border-[#d4a037]/35 bg-[#12151d]"
      aria-hidden="true"
    >
      <Compass className="h-4 w-4 text-[#d4a037]" />
      <span className="font-mono-tabular text-[9px] font-bold uppercase text-[#f2ece1]">
        {mazeOrderLabel(maze)}
      </span>
    </div>
  );
}

export function LobbyHub({
  profile,
  connected,
  muted,
  selectedMaze,
  rules,
  queueMode,
  match,
  localPlayerId,
  isSearching,
  errorMessage,
  noticeMessage,
  voiceStatus,
  peerVoiceStates,
  messages,
  onSelectMode,
  onChangeRules,
  onOpenEndlessGenerator,
  onSelectDailyTrial,
  onSelectWeeklyTrial,
  weeklyStreak = 0,
  onOpenMapDrawer,
  onEditProfile,
  onOpenSettings,
  onEmote,
  onToggleMute,
  onRotateDiorama,
  onCreateTeamCode,
  onLaunchAction,
  onJoinPrivateCode,
  onToggleReady,
  onKickPlayer,
  onLeaveRoom,
  onEnableMic,
  onDisableMic,
  onToggleVoiceMute,
  onToggleSpeaker,
  onTogglePeerVoiceMute,
  onTogglePeerAllAudioMute,
  onReconnectVoice,
  onSendChat,
  onSetVirtualJoystick,
  onSetTouchSprint,
  onJump,
  onLobbyDragStateChange,
  hudLayout,
  touchControlsMode = 'mobile',
  under13Restricted = false,
  onOpenHandbook,
  showCoachHints = true,
  inviteCode = null,
  mutedChatPlayerIds = [],
  onToggleTextMute,
  onReportPlayer,
  blockedPlayerIds = [],
  onToggleBlockPlayer,
}: LobbyHubProps) {
  const [codeInput, setCodeInput] = useState(inviteCode ?? '');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [ghostChallengeOpen, setGhostChallengeOpen] = useState(false);
  const [prepOpen, setPrepOpen] = useState(false);
  const [coachHintVisible, setCoachHintVisible] = useState(true);
  // An invite link should land with the join box already open and filled.
  useEffect(() => {
    if (!inviteCode) return;
    setCodeInput(inviteCode);
    setPrepOpen(true);
  }, [inviteCode]);

  // One-time lobby hint for new explorers: shows briefly at the top-centre,
  // remembers that it was seen, and never returns for returning players.
  useEffect(() => {
    if (!showCoachHints || hasSeenCoachHint('lobby')) {
      setCoachHintVisible(false);
      return;
    }
    setCoachHintVisible(true);
    markCoachHintSeen('lobby');
    const timer = window.setTimeout(() => setCoachHintVisible(false), 8000);
    return () => window.clearTimeout(timer);
  }, [showCoachHints]);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatDraft, setChatDraft] = useState('');
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [isDraggingPrep, setIsDraggingPrep] = useState(false);
  const [teamCodePressed, setTeamCodePressed] = useState(false);

  const prepDragStartYRef = useRef<number | null>(null);
  const prepDragMovedRef = useRef(false);
  const prepDragCleanupRef = useRef<(() => void) | null>(null);
  const copiedCodeTimerRef = useRef<number | null>(null);
  const prepOpenRef = useRef(prepOpen);
  prepOpenRef.current = prepOpen;

  // A drag that is still active when the lobby unmounts must not leave window
  // listeners (and their closures) behind.
  useEffect(() => {
    return () => {
      prepDragCleanupRef.current?.();
      prepDragCleanupRef.current = null;
      if (copiedCodeTimerRef.current !== null) window.clearTimeout(copiedCodeTimerRef.current);
    };
  }, []);

  const isTextInputTarget = (target: EventTarget | null): boolean => {
    if (!(target instanceof HTMLElement)) return false;
    return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
  };

  const isInteractiveTarget = (target: EventTarget | null): boolean => {
    if (!(target instanceof HTMLElement)) return false;
    return Boolean(target.closest('button, input, textarea, select, a, label'));
  };

  const handlePrepDragStart = (
    e: ReactPointerEvent<HTMLElement>,
    allowButtonOrigin = false,
  ) => {
    if (isTextInputTarget(e.target)) return;
    if (!allowButtonOrigin && isInteractiveTarget(e.target)) return;

    if (e.pointerType === 'mouse') {
      e.preventDefault();
    }

    const pointerId = e.pointerId;
    const startY = e.clientY;
    prepDragStartYRef.current = startY;
    prepDragMovedRef.current = false;
    setDragOffsetY(0);

    const handleWindowMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId || prepDragStartYRef.current === null) return;
      const diff = ev.clientY - startY;
      if (Math.abs(diff) > 6 && !prepDragMovedRef.current) {
        prepDragMovedRef.current = true;
        setIsDraggingPrep(true);
        onLobbyDragStateChange?.(true);
      }
      if (prepDragMovedRef.current) {
        if (prepOpenRef.current) {
          setDragOffsetY(Math.max(-28, Math.min(180, diff)));
        } else {
          setDragOffsetY(Math.max(-96, Math.min(12, diff)));
        }
      }
    };

    const handleWindowUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      window.removeEventListener('pointermove', handleWindowMove);
      window.removeEventListener('pointerup', handleWindowUp);
      window.removeEventListener('pointercancel', handleWindowUp);
      prepDragCleanupRef.current = null;

      if (prepDragStartYRef.current !== null) {
        const diff = ev.clientY - startY;
        if (prepDragMovedRef.current) {
          if (diff < -20) {
            setPrepOpen(true);
          } else if (diff > 20) {
            setPrepOpen(false);
          }
          window.setTimeout(() => {
            prepDragMovedRef.current = false;
          }, 0);
        }
      }

      prepDragStartYRef.current = null;
      setDragOffsetY(0);
      setIsDraggingPrep(false);
      setTeamCodePressed(false);
      onLobbyDragStateChange?.(false);
    };

    window.addEventListener('pointermove', handleWindowMove);
    window.addEventListener('pointerup', handleWindowUp);
    window.addEventListener('pointercancel', handleWindowUp);
    prepDragCleanupRef.current = () => {
      window.removeEventListener('pointermove', handleWindowMove);
      window.removeEventListener('pointerup', handleWindowUp);
      window.removeEventListener('pointercancel', handleWindowUp);
    };
  };

  const handlePrepToggleClick = () => {
    if (prepDragMovedRef.current) {
      prepDragMovedRef.current = false;
      return;
    }
    setPrepOpen((v) => !v);
  };

  const draggingRef = useRef(false);
  const lastXRef = useRef(0);
  const lastYRef = useRef(0);

  const inSquadRoom = Boolean(match);
  const isHost = !match || match.hostId === localPlayerId;
  const localPlayer = match?.players.find((p) => p.id === localPlayerId);
  const allGuestsReady =
    !match || match.players.every((p) => p.id === match.hostId || !p.connected || p.ready);
  const unreadyCount = match
    ? match.players.filter((p) => p.id !== match.hostId && p.connected && !p.ready).length
    : 0;
  const profileColor = PLAYER_COLORS[profile.colorIndex % PLAYER_COLORS.length];

  useEffect(() => {
    if (!inSquadRoom) {
      setChatOpen(false);
    }
  }, [inSquadRoom]);

  const handleOrbitDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    draggingRef.current = true;
    lastXRef.current = e.clientX;
    lastYRef.current = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleOrbitMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const dx = e.clientX - lastXRef.current;
    const dy = e.clientY - lastYRef.current;
    lastXRef.current = e.clientX;
    lastYRef.current = e.clientY;
    onRotateDiorama(dx, dy);
  };

  const handleOrbitUp = () => {
    draggingRef.current = false;
  };

  const handleCopyCode = async () => {
    const code = match?.roomCode;
    if (!code) return;

    const copied = await copyText(code);

    setCopiedCode(copied);
    setCopyError(!copied);
    if (copiedCodeTimerRef.current !== null) window.clearTimeout(copiedCodeTimerRef.current);
    copiedCodeTimerRef.current = window.setTimeout(() => {
      setCopiedCode(false);
      setCopyError(false);
      copiedCodeTimerRef.current = null;
    }, copied ? 1800 : 4000);
  };

  const handleJoinCode = (e: FormEvent) => {
    e.preventDefault();
    const clean = codeInput.trim().toUpperCase();
    if (clean.length !== 6) return;
    onJoinPrivateCode(clean);
  };

  const handleChatSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = chatDraft.trim();
    if (!clean) return;
    onSendChat(clean);
    setChatDraft('');
  };

  const ctaLabel = (() => {
    if (isSearching) return 'Connecting...';
    if (inSquadRoom) {
      if (isHost) {
        return allGuestsReady ? 'Enter Maze' : `Waiting (${unreadyCount} Unready)`;
      }
      return localPlayer?.ready ? 'Cancel Ready' : 'Ready Up';
    }
    if (queueMode === 'campaign') return 'Enter Maze';
    return 'Create Squad Code';
  })();

  const ctaDisabled =
    isSearching ||
    (inSquadRoom && isHost && !allGuestsReady) ||
    (!inSquadRoom &&
      queueMode !== 'campaign' &&
      (!connected || under13Restricted));

  const handlePrimaryPress = () => {
    if (inSquadRoom && !isHost) {
      onToggleReady(!localPlayer?.ready);
      return;
    }
    onLaunchAction();
  };

  return (
    <div className="safe-area-hud pointer-events-none absolute inset-0 z-10 flex flex-col justify-between p-3 sm:p-4">
      {/* 3D Scene Viewport Orbit Overlay */}
      <div
        className="pointer-events-auto absolute inset-0 z-0 cursor-grab active:cursor-grabbing"
        style={{ touchAction: 'none' }}
        onPointerDown={handleOrbitDown}
        onPointerMove={handleOrbitMove}
        onPointerUp={handleOrbitUp}
        onPointerCancel={handleOrbitUp}
        aria-label="Orbit Viewport"
      />

      {/* TOP HEADER: Brand Title Left + Profile, Settings, Audio Icons Right */}
      <header className="relative z-10 flex items-center justify-between gap-2">
        {/* Left: Lantern Maze Branding */}
        <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-white/10 bg-[#0e1014]/92 px-3 py-1.5 shadow-lg">
          <Compass className="h-4 w-4 text-[#d4a037]" />
          <span className="font-display text-xs sm:text-sm font-bold tracking-wide text-[#f2ece1] whitespace-nowrap">
            Lantern Maze
          </span>
        </div>

        {/* Right: Handbook/Bag, Profile, Settings & Audio Controls */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          {onOpenHandbook && (
            <button
              type="button"
              onClick={onOpenHandbook}
              aria-label="Survival Handbook & Field Bag"
              title="Explorer's Survival Handbook (Field Bag, Controls & Lore)"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#d4a037]/50 bg-[#1b150f]/95 text-[#f4c55b] hover:border-[#d4a037] hover:bg-[#281c11] shadow-lg transition-all"
            >
              <BookOpen className="h-4 w-4 text-[#f4c55b]" />
            </button>
          )}

          <button
            type="button"
            onClick={onEditProfile}
            aria-label={`Profile (${profile.displayName})`}
            title={`Profile: ${profile.displayName}`}
            className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-[#0e1014]/92 text-[#f2ece1] hover:border-[#d4a037]/60 shadow-lg"
          >
            <UserCheck className="h-4 w-4 text-[#d4a037]" />
            <span
              className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full ring-2 ring-[#0e1014]"
              style={{ backgroundColor: profileColor.css }}
            />
          </button>

          {onEmote && <EmoteButton onEmote={onEmote} direction="down" />}

          <button
            type="button"
            onClick={onOpenSettings}
            data-tutorial="settings"
            aria-label="Settings"
            title="Settings"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-[#0e1014]/92 text-[#f2ece1] hover:border-[#d4a037]/60 shadow-lg"
          >
            <Settings className="h-4 w-4 text-[#d4a037]" />
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute' : 'Mute'}
            title={muted ? 'Unmute Audio' : 'Mute Audio'}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-[#0e1014]/92 text-[#f2ece1] hover:border-[#d4a037]/60 shadow-lg"
          >
            {muted ? (
              <VolumeX className="h-4 w-4 text-[#e86a28]" />
            ) : (
              <Volume2 className="h-4 w-4 text-[#d4a037]" />
            )}
          </button>
        </div>
      </header>

      {/* Non-blocking device-aware control hint pinned below the header */}
      {showCoachHints && coachHintVisible && (
        <div
          className="pointer-events-none absolute inset-x-0 z-20 flex justify-center px-3"
          style={{ top: 'calc(max(0.75rem, env(safe-area-inset-top)) + 3.25rem)' }}
        >
          <div className="flex max-w-[min(94vw,46rem)] flex-col items-center gap-0.5 rounded-xl border border-white/10 bg-[#0e1014]/85 px-3 py-1.5 text-center text-[10px] leading-snug text-[#c6c1b8] shadow-lg sm:text-[11px]">
            {touchControlsMode === 'mobile' ? (
              <>
                <span>
                  <span className="font-semibold text-[#f4c55b]">Joystick</span> moves ·{' '}
                  <span className="font-semibold text-[#f4c55b]">Drag</span> to orbit the view ·{' '}
                  <span className="font-semibold text-[#f4c55b]">Jump</span> hops
                </span>
                <span>Tap the top-bar buttons for Handbook, Settings and Fullscreen</span>
              </>
            ) : (
              <>
                <span>
                  <span className="font-semibold text-[#f4c55b]">WASD / Arrows</span> move around
                  the plaza · <span className="font-semibold text-[#f4c55b]">Space</span> jump ·{' '}
                  <span className="font-semibold text-[#f4c55b]">Drag</span> to orbit the view
                </span>
                <span>
                  F Fullscreen ON/OFF · P Mouse Look · Esc Exit Fullscreen · Double-click in a run
                  toggles Mouse Look
                </span>
              </>
            )}
          </div>
        </div>
      )}

      {/* Error / room notice toast */}
      {errorMessage ? (
        <div className="pointer-events-auto mx-auto max-w-sm rounded-xl border border-[#e86a28]/50 bg-[#1f120e] px-3.5 py-2 text-xs text-[#f7b08a] shadow-xl">
          {errorMessage}
        </div>
      ) : noticeMessage ? (
        <div className="pointer-events-auto mx-auto max-w-sm rounded-xl border border-[#d4a037]/45 bg-[#14110b] px-3.5 py-2 text-xs text-[#f4c55b] shadow-xl">
          {noticeMessage}
        </div>
      ) : null}

      {/* Custom-Positioned Joystick Overlay (when customized in Settings) */}
      {touchControlsMode === 'mobile' && hudLayout?.customized && (
        <div
          style={{
            left: `${hudLayout.controls.joystick.x * 100}%`,
            top: `${hudLayout.controls.joystick.y * 100}%`,
            transform: `translate(-50%, -50%) scale(${hudLayout.controls.joystick.scale})`,
          }}
          className="pointer-events-auto absolute z-10"
        >
          <VirtualSprintJoystick
            variant="lobby"
            onMove={onSetVirtualJoystick}
            onSprintLockChange={onSetTouchSprint}
            onJump={onJump}
          />
        </div>
      )}

      {/* BOTTOM BAR: Virtual Joystick + Sprint Lock, Map Box & Stacked Prep + Enter Maze */}
      <footer className="relative z-10 flex items-end justify-between gap-2 sm:gap-3">
        {/* Left: Unified Virtual Joystick & Drag-Up Sprint Lock (Default Position shifted slightly right & up) */}
        <div className="pointer-events-auto flex items-end">
          {touchControlsMode === 'mobile' && !hudLayout?.customized && (
            <div
              data-tutorial="joystick"
              className="origin-bottom-left scale-[0.84] sm:scale-100 pl-2 pb-2 sm:pl-6 sm:pb-5"
            >
              <VirtualSprintJoystick
                variant="lobby"
                onMove={onSetVirtualJoystick}
                onSprintLockChange={onSetTouchSprint}
                onJump={onJump}
              />
            </div>
          )}
        </div>

        {/* Right: World Card + Stacked Solo/Squad Prep & Enter Maze CTA */}
        <div className="pointer-events-auto relative flex flex-col sm:flex-row items-end gap-1.5 sm:gap-2">
          {/* Flexible Zero-Scrollbar Upward Prep Popover */}
          {prepOpen && (
            <div
              data-lobby-draggable="true"
              onDragStart={(e) => e.preventDefault()}
              onPointerDown={(e) => handlePrepDragStart(e, false)}
              style={{
                touchAction: 'none',
                transform: dragOffsetY !== 0 ? `translateY(${dragOffsetY}px)` : undefined,
                transition: isDraggingPrep
                  ? 'border-color 150ms ease-out, box-shadow 150ms ease-out'
                  : 'transform 200ms ease-out, border-color 200ms ease-out, box-shadow 200ms ease-out',
              }}
              className={`absolute bottom-full right-0 z-30 mb-2 w-[min(calc(100vw-1.25rem),460px)] max-h-[calc(100dvh-7.5rem)] overflow-y-auto rounded-2xl border bg-[#0e1014]/96 p-2.5 sm:p-3.5 shadow-2xl ${
                isDraggingPrep
                  ? 'border-[#d4a037]/65 shadow-[0_14px_32px_rgba(0,0,0,0.65)]'
                  : 'border-white/15'
              }`}
            >
              {/* Popover Header */}
              <div
                data-lobby-draggable="true"
                style={{ touchAction: 'none' }}
                className="mb-2 flex items-center justify-between border-b border-white/8 pb-1.5 cursor-grab active:cursor-grabbing"
              >
                <div className="flex items-center gap-2">
                  <Users className="h-3.5 w-3.5 text-[#d4a037]" />
                  <span className="text-xs font-bold text-[#f2ece1]">
                    {inSquadRoom
                      ? `Squad Preparation (${match!.players.length}/${match!.maxPlayers})`
                      : queueMode === 'private'
                        ? `Squad Preparation${rules.royale ? ' · Royale' : ''}`
                        : 'Solo Preparation'}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {inSquadRoom && (
                    <button
                      type="button"
                      onClick={onLeaveRoom}
                      className="flex items-center gap-1 text-[11px] font-semibold text-[#e86a28] hover:underline"
                    >
                      <LogOut className="h-3 w-3" />
                      <span>Leave</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setPrepOpen(false)}
                    aria-label="Close Solo / Squad Prep"
                    className="rounded-md p-1 text-[#9ca3af] hover:bg-white/5 hover:text-[#f4c55b]"
                  >
                    <ChevronDown className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Compact 3-Mode Row */}
              {!inSquadRoom && (
                <div className="mb-2 grid grid-cols-2 gap-1.5">
                  {MODE_OPTIONS.map((m) => {
                    const active = queueMode === m.id;
                    const blocked = Boolean(m.onlineOnly && (!connected || under13Restricted));
                    const IconComponent = m.icon;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        disabled={blocked}
                        onClick={() => onSelectMode(m.id)}
                        className={`flex flex-col items-center justify-center rounded-xl border px-1 py-1.5 text-center transition-all ${
                          active
                            ? 'border-[#d4a037] bg-[#1a160d] text-[#f4c55b] shadow-md'
                            : blocked
                              ? 'border-white/5 bg-[#0a0c10] text-[#6b7280] opacity-45 cursor-not-allowed'
                              : 'border-white/10 bg-[#14171f] text-[#c6c1b8] hover:border-white/25'
                        }`}
                      >
                        <IconComponent className="h-3.5 w-3.5 mb-0.5 text-[#d4a037]" />
                        <div className="text-[11px] font-semibold leading-tight">{m.label}</div>
                        <div className="hidden sm:block text-[9px] text-[#9ca3af] leading-tight">
                          {m.sub}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Compact 2x2 Squad Member Slots (Zero Scrollbar) — Squad Room only */}
              {(inSquadRoom || queueMode === 'private') && !(inSquadRoom && chatOpen) && (
                <div className="grid grid-cols-2 gap-1.5">
                  {Array.from(
                    // Before a room exists there is no snapshot: preview the cap
                    // the current rules will actually use.
                    { length: match?.maxPlayers ?? 4 },
                    (_, idx) => {
                    const player = match
                      ? match.players[idx]
                      : idx === 0
                        ? {
                            id: 'local',
                            displayName: profile.displayName,
                            colorIndex: profile.colorIndex,
                            ready: true,
                          }
                        : null;

                    if (!player) {
                      return (
                        <div
                          key={`slot-empty-${idx}`}
                          className="flex h-7 items-center rounded-lg border border-dashed border-white/10 px-2 text-[10px] text-[#6b7280]"
                        >
                          Open Squad Slot
                        </div>
                      );
                    }

                    const color = PLAYER_COLORS[player.colorIndex % PLAYER_COLORS.length];
                    const isRoomHost = Boolean(match && match.hostId === player.id);
                    const isSelf = !match || player.id === localPlayerId;
                    const textMuted = mutedChatPlayerIds.includes(player.id);
                    const isBlocked = blockedPlayerIds.includes(player.id);
                    const peerVoice = voiceStatus.peers[player.id];
                    const remoteMeta = peerVoiceStates[player.id];
                    const localVoiceMuted = peerVoice?.localVoiceMuted ?? false;
                    const localAllAudioMuted = peerVoice?.localAllAudioMuted ?? false;
                    const selfMicOn = voiceStatus.micStatus === 'active' && !voiceStatus.muted;
                    const remoteVoiceLive = Boolean(remoteMeta?.micEnabled && !remoteMeta?.muted);

                    return (
                      <div
                        key={player.id}
                        className="flex h-7 min-w-0 items-center justify-between gap-1 rounded-lg border border-white/10 bg-[#14171f] px-1.5 text-[11px]"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-1">
                          <span
                            className="h-2 w-2 rounded-full shrink-0"
                            style={{ backgroundColor: color.css }}
                          />
                          <span
                            className={`truncate font-medium ${
                              isBlocked ? 'text-[#9ca3af] line-through' : 'text-[#f2ece1]'
                            }`}
                          >
                            {player.displayName}
                          </span>
                          {isRoomHost && <Crown className="h-3 w-3 shrink-0 text-[#f4c55b]" />}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {inSquadRoom && !isRoomHost && (
                            <span
                              className={`text-[9px] font-bold leading-none ${
                                player.ready ? 'text-[#4ad295]' : 'text-[#9ca3af]'
                              }`}
                            >
                              {player.ready ? 'Ready' : 'Wait'}
                            </span>
                          )}

                          {inSquadRoom && !isSelf && (
                            <>
                              <button
                                type="button"
                                onClick={() => onToggleTextMute?.(player.id)}
                                aria-label={
                                  textMuted
                                    ? `Show text chat from ${player.displayName}`
                                    : `Hide text chat from ${player.displayName}`
                                }
                                title={textMuted ? 'Unmute their text chat' : 'Mute their text chat (local)'}
                                className={`flex h-5 w-5 items-center justify-center rounded border ${
                                  textMuted
                                    ? 'border-[#e86a28]/50 bg-[#1a1210] text-[#f7b08a]'
                                    : 'border-white/10 bg-[#0d1016] text-[#9ca3af] hover:border-[#d4a037]/50 hover:text-[#f4c55b]'
                                }`}
                              >
                                {textMuted ? (
                                  <MessageSquareOff className="h-2.5 w-2.5" />
                                ) : (
                                  <MessageSquare className="h-2.5 w-2.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => onReportPlayer?.(player.id, player.displayName)}
                                aria-label={`Report ${player.displayName}`}
                                title={`Report ${player.displayName}`}
                                className="flex h-5 w-5 items-center justify-center rounded border border-white/10 bg-[#0d1016] text-[#9ca3af] hover:border-[#e86a28]/60 hover:text-[#f7b08a]"
                              >
                                <Flag className="h-2.5 w-2.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onToggleBlockPlayer?.(player.id)}
                                aria-pressed={isBlocked}
                                aria-label={
                                  isBlocked
                                    ? `Unblock ${player.displayName}`
                                    : `Block ${player.displayName}`
                                }
                                title={
                                  isBlocked
                                    ? `Unblock ${player.displayName}`
                                    : `Block ${player.displayName} (hides their chat, callouts and voice on this device)`
                                }
                                className={`flex h-5 w-5 items-center justify-center rounded border ${
                                  isBlocked
                                    ? 'border-[#e86a28]/60 bg-[#1a1210] text-[#f7b08a]'
                                    : 'border-white/10 bg-[#0d1016] text-[#9ca3af] hover:border-[#e86a28]/60 hover:text-[#f7b08a]'
                                }`}
                              >
                                <Ban className="h-2.5 w-2.5" />
                              </button>
                            </>
                          )}

                          {inSquadRoom && isHost && !isSelf && (
                            <button
                              type="button"
                              onClick={() => onKickPlayer(player.id)}
                              title={`Kick ${player.displayName}`}
                              className="flex h-5 w-5 items-center justify-center rounded border border-[#e86a28]/40 bg-[#1a1210] text-[#f7b08a]"
                            >
                              <UserX className="h-2.5 w-2.5" />
                            </button>
                          )}

                          {inSquadRoom && isSelf && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  if (voiceStatus.micStatus === 'active') {
                                    onToggleVoiceMute();
                                  } else if (voiceStatus.micStatus !== 'requesting') {
                                    onEnableMic();
                                  }
                                }}
                                aria-label={
                                  selfMicOn ? 'Mute your microphone' : 'Turn on or unmute your microphone'
                                }
                                title={
                                  selfMicOn
                                    ? 'Mic ON (click to mute)'
                                    : voiceStatus.micStatus === 'active'
                                      ? 'Mic muted (click to unmute)'
                                      : 'Enable microphone'
                                }
                                className={`flex h-5 w-5 items-center justify-center rounded border transition-colors ${
                                  selfMicOn
                                    ? 'border-[#4ad295]/45 bg-[#0d1c16] text-[#4ad295]'
                                    : voiceStatus.micStatus === 'active'
                                      ? 'border-[#e86a28]/50 bg-[#1a1210] text-[#f7b08a]'
                                      : 'border-white/10 bg-[#0d1016] text-[#9ca3af] hover:border-[#d4a037]/50 hover:text-[#f4c55b]'
                                }`}
                              >
                                {selfMicOn ? (
                                  <Mic className="h-2.5 w-2.5" />
                                ) : (
                                  <MicOff className="h-2.5 w-2.5" />
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={onToggleSpeaker}
                                aria-label={
                                  voiceStatus.speakerEnabled
                                    ? 'Turn off squad voice speaker'
                                    : 'Turn on squad voice speaker'
                                }
                                title={
                                  voiceStatus.speakerEnabled
                                    ? 'Speaker ON (click to mute voice)'
                                    : 'Speaker OFF (click to enable)'
                                }
                                className={`flex h-5 w-5 items-center justify-center rounded border transition-colors ${
                                  voiceStatus.speakerEnabled
                                    ? 'border-[#4ad295]/45 bg-[#0d1c16] text-[#4ad295]'
                                    : 'border-[#e86a28]/50 bg-[#1a1210] text-[#f7b08a]'
                                }`}
                              >
                                {voiceStatus.speakerEnabled ? (
                                  <Volume2 className="h-2.5 w-2.5" />
                                ) : (
                                  <VolumeX className="h-2.5 w-2.5" />
                                )}
                              </button>
                            </>
                          )}

                          {inSquadRoom && !isSelf && (
                            <>
                              <button
                                type="button"
                                onClick={() => onTogglePeerVoiceMute(player.id)}
                                aria-pressed={localVoiceMuted}
                                aria-label={
                                  localVoiceMuted
                                    ? `Unmute ${player.displayName}'s incoming voice`
                                    : `Mute ${player.displayName}'s incoming voice`
                                }
                                title={
                                  localVoiceMuted
                                    ? `${player.displayName} Mic OFF locally (click to turn ON)`
                                    : remoteVoiceLive
                                      ? `${player.displayName} Mic ON (click to mute voice)`
                                      : `Mute ${player.displayName}'s voice`
                                }
                                className={`flex h-5 w-5 items-center justify-center rounded border transition-colors ${
                                  localVoiceMuted
                                    ? 'border-[#e86a28]/55 bg-[#1a1210] text-[#f7b08a]'
                                    : remoteVoiceLive
                                      ? 'border-[#4ad295]/45 bg-[#0d1c16] text-[#4ad295]'
                                      : 'border-white/10 bg-[#0d1016] text-[#c6c1b8] hover:border-white/30'
                                }`}
                              >
                                {localVoiceMuted ? (
                                  <MicOff className="h-2.5 w-2.5" />
                                ) : (
                                  <Mic className="h-2.5 w-2.5" />
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() => onTogglePeerAllAudioMute(player.id)}
                                aria-pressed={localAllAudioMuted}
                                aria-label={
                                  localAllAudioMuted
                                    ? `Turn on all audio from ${player.displayName}`
                                    : `Turn off all audio from ${player.displayName}`
                                }
                                title={
                                  localAllAudioMuted
                                    ? `${player.displayName} Speaker OFF (all audio muted — click to unmute)`
                                    : `${player.displayName} Speaker ON (click to mute all their audio)`
                                }
                                className={`flex h-5 w-5 items-center justify-center rounded border transition-colors ${
                                  localAllAudioMuted
                                    ? 'border-[#e86a28]/55 bg-[#1a1210] text-[#f7b08a]'
                                    : 'border-[#4ad295]/45 bg-[#0d1c16] text-[#4ad295]'
                                }`}
                              >
                                {localAllAudioMuted ? (
                                  <VolumeX className="h-2.5 w-2.5" />
                                ) : (
                                  <Volume2 className="h-2.5 w-2.5" />
                                )}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Squad / Team Code Row */}
              {match?.roomCode ? (
                <div
                  data-lobby-draggable="true"
                  onDragStart={(e) => e.preventDefault()}
                  onPointerDown={(e) => {
                    if (!isTextInputTarget(e.target)) {
                      setTeamCodePressed(true);
                    }
                    handlePrepDragStart(e, true);
                  }}
                  onPointerUp={() => setTeamCodePressed(false)}
                  onPointerLeave={() => setTeamCodePressed(false)}
                  style={{ touchAction: 'none' }}
                  className={`mt-2 flex items-center justify-between rounded-xl border px-3 py-1.5 cursor-grab active:cursor-grabbing transition-all ${
                    copiedCode
                      ? 'border-[#4ad295]/70 bg-[#0f1d17]'
                      : isDraggingPrep || teamCodePressed
                        ? 'scale-[0.985] border-[#d4a037]/80 bg-[#1e180e]'
                        : 'border-[#d4a037]/40 bg-[#18140d]'
                  }`}
                >
                  <span className="select-all font-mono-tabular text-xs font-bold tracking-widest text-[#f4c55b]">
                    {match.roomCode}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (prepDragMovedRef.current) return;
                        setInviteOpen(true);
                      }}
                      title="Invite friends with a link or QR code"
                      className="flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold text-[#f2ece1] hover:text-[#f4c55b]"
                    >
                      <Share2 className="h-3 w-3" />
                      <span>Invite</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (prepDragMovedRef.current) return;
                        void handleCopyCode();
                      }}
                      title={copyError ? 'Clipboard blocked: long-press the code to copy it' : 'Copy room code'}
                      className={`flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                        copiedCode
                          ? 'bg-[#4ad295]/15 text-[#4ad295]'
                          : copyError
                            ? 'bg-[#e86a28]/15 text-[#f7b08a]'
                            : 'text-[#f2ece1] hover:text-[#f4c55b]'
                      }`}
                    >
                      {copiedCode ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      <span>{copiedCode ? 'Copied' : copyError ? 'Select code' : 'Copy Code'}</span>
                    </button>
                  </div>
                </div>
              ) : null}

              {queueMode === 'private' && !inSquadRoom ? (
                <div
                  data-lobby-draggable="true"
                  onDragStart={(e) => e.preventDefault()}
                  onPointerDown={(e) => {
                    if (!isTextInputTarget(e.target)) {
                      setTeamCodePressed(true);
                    }
                    handlePrepDragStart(e, true);
                  }}
                  onPointerUp={() => setTeamCodePressed(false)}
                  onPointerLeave={() => setTeamCodePressed(false)}
                  style={{ touchAction: 'none' }}
                  className={`mt-2 flex gap-1.5 rounded-xl border p-1.5 cursor-grab active:cursor-grabbing transition-all ${
                    isDraggingPrep || teamCodePressed
                      ? 'scale-[0.985] border-[#d4a037]/70 bg-[#181a22]'
                      : 'border-white/10 bg-[#12151c]'
                  }`}
                >
                  <button
                    type="button"
                    disabled={isSearching || !connected || under13Restricted}
                    onClick={() => {
                      if (prepDragMovedRef.current) return;
                      onCreateTeamCode();
                    }}
                    className="flex h-7 flex-1 items-center justify-center gap-1 rounded-lg border border-[#d4a037]/45 bg-[#1a160d] px-2 text-[11px] font-semibold text-[#f4c55b] hover:border-[#d4a037] disabled:opacity-45 whitespace-nowrap"
                  >
                    <UserPlus className="h-3 w-3" />
                    <span>
                      {under13Restricted
                        ? 'Solo Only'
                        : connected
                          ? 'Create Code'
                          : 'Offline'}
                    </span>
                  </button>
                  <form
                    onSubmit={(e) => {
                      if (prepDragMovedRef.current) {
                        e.preventDefault();
                        return;
                      }
                      handleJoinCode(e);
                    }}
                    className="flex gap-1 flex-1"
                  >
                    <div className="relative flex-1">
                      <KeyRound className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-[#6b7280]" />
                      <input
                        type="text"
                        maxLength={6}
                        disabled={!connected || under13Restricted}
                        value={codeInput}
                        onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                        onFocus={() => onLobbyDragStateChange?.(true)}
                        onBlur={() => onLobbyDragStateChange?.(false)}
                        placeholder={under13Restricted ? 'Solo' : 'Team code...'}
                        style={{ touchAction: 'auto' }}
                        className="h-7 w-full rounded-lg border border-white/10 bg-[#14171f] pl-6 pr-2 font-mono-tabular text-[11px] text-[#f2ece1] focus:border-[#d4a037] focus:outline-none disabled:opacity-45"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={!connected || under13Restricted || codeInput.trim().length !== 6 || isSearching}
                      className="h-7 rounded-lg border border-white/15 bg-[#1a1d26] px-2.5 text-[11px] font-semibold text-[#f2ece1] hover:border-[#d4a037] disabled:opacity-45"
                    >
                      Join
                    </button>
                  </form>
                </div>
              ) : null}

              {/* In-Room Voice & Chat Controls */}
              {inSquadRoom && (
                <div className="mt-2 space-y-1.5 border-t border-white/8 pt-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <div className="flex items-center gap-1">
                      {voiceStatus.micStatus === 'off' ||
                      voiceStatus.micStatus === 'denied' ||
                      voiceStatus.micStatus === 'unavailable' ? (
                        <button
                          type="button"
                          onClick={onEnableMic}
                          className="flex h-7 items-center gap-1 rounded-lg border border-[#d4a037]/40 bg-[#1a160d] px-2 text-[11px] font-semibold text-[#f4c55b]"
                        >
                          <MicOff className="h-3 w-3" />
                          <span>{voiceStatus.micStatus === 'denied' ? 'Retry Mic' : 'Mic Off'}</span>
                        </button>
                      ) : voiceStatus.micStatus === 'requesting' ? (
                        <div className="flex h-7 items-center rounded-lg border border-white/10 bg-[#14171f] px-2 text-[11px] text-[#c6c1b8]">
                          Mic...
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={onToggleVoiceMute}
                            className={`flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold ${
                              !voiceStatus.muted
                                ? 'border-[#4ad295]/45 bg-[#0d1c16] text-[#4ad295]'
                                : 'border-[#e86a28]/45 bg-[#1a1210] text-[#f7b08a]'
                            }`}
                          >
                            {!voiceStatus.muted ? (
                              <>
                                <Mic className="h-3 w-3" />
                                <span>Mic On</span>
                              </>
                            ) : (
                              <>
                                <MicOff className="h-3 w-3" />
                                <span>Muted</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={onDisableMic}
                            className="h-7 rounded-lg border border-white/10 bg-[#14171f] px-1.5 text-[10px] font-medium text-[#9ca3af]"
                          >
                            Off
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={onToggleSpeaker}
                        className={`flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold ${
                          voiceStatus.speakerEnabled
                            ? 'border-[#4ad295]/45 bg-[#0d1c16] text-[#4ad295]'
                            : 'border-[#e86a28]/45 bg-[#1a1210] text-[#f7b08a]'
                        }`}
                      >
                        {voiceStatus.speakerEnabled ? (
                          <>
                            <Volume2 className="h-3 w-3" />
                            <span>Speaker</span>
                          </>
                        ) : (
                          <>
                            <VolumeX className="h-3 w-3" />
                            <span>Muted</span>
                          </>
                        )}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setChatOpen((v) => !v)}
                      className={`flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium ${
                        chatOpen
                          ? 'border-[#d4a037] bg-[#1a160d] text-[#f4c55b]'
                          : 'border-white/15 bg-[#14171f] text-[#f2ece1]'
                      }`}
                    >
                      <MessageSquare className="h-3 w-3 text-[#d4a037]" />
                      <span>{chatOpen ? 'Squad Slots' : `Chat${messages.length > 0 ? ` (${messages.length})` : ''}`}</span>
                    </button>
                  </div>

                  {(voiceStatus.failedPeerCount > 0 || voiceStatus.errorNotice) && (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-[#e86a28]/45 bg-[#1a1210] px-2 py-1 text-[10px] text-[#f7b08a]">
                      <span className="truncate">{voiceStatus.errorNotice}</span>
                      {voiceStatus.failedPeerCount > 0 && (
                        <button
                          type="button"
                          onClick={onReconnectVoice}
                          className="inline-flex shrink-0 items-center gap-1 rounded bg-[#d4a037] px-1.5 py-0.5 text-[10px] font-semibold text-[#0e1014]"
                        >
                          <RefreshCw className="h-2.5 w-2.5" />
                          <span>Retry</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Squad Chat Box (swapped cleanly in place of slots so zero scrollbar is needed) */}
              {inSquadRoom && chatOpen && (
                <div className="mt-2 rounded-xl border border-white/10 bg-[#0b0d12] p-2">
                  <div className="space-y-1 text-[11px]">
                    {messages.length === 0 ? (
                      <p className="text-[#6b7280]">Coordinate with squad...</p>
                    ) : (
                      messages.slice(-4).map((m) => (
                        <div key={m.id} className="truncate">
                          <span
                            className="font-bold mr-1"
                            style={{
                              color: PLAYER_COLORS[m.senderColorIndex % PLAYER_COLORS.length].css,
                            }}
                          >
                            {m.senderName}:
                          </span>
                          <span className="text-[#f2ece1]">{m.text}</span>
                        </div>
                      ))
                    )}
                  </div>
                  <form onSubmit={handleChatSubmit} className="mt-1.5 flex gap-1">
                    <input
                      type="text"
                      value={chatDraft}
                      onChange={(e) => setChatDraft(e.target.value)}
                      maxLength={240}
                      placeholder="Squad message..."
                      className="h-7 flex-1 rounded-lg border border-white/10 bg-[#14171f] px-2 text-xs text-[#f2ece1] focus:border-[#d4a037] focus:outline-none"
                    />
                    <button
                      type="submit"
                      aria-label="Send message"
                      className="flex h-7 w-8 items-center justify-center rounded-lg bg-[#d4a037] text-[#0e1014]"
                    >
                      <Send className="h-3.5 w-3.5" />
                    </button>
                  </form>
                </div>
              )}

              {/* Rules Row: sky and weather are fixed per maze and not editable */}
              <div className="mt-2 border-t border-white/8 pt-2 space-y-1.5">
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    disabled={!isHost}
                    onClick={() => onChangeRules({ ...rules, relicHunt: !rules.relicHunt })}
                    className={`flex h-7 flex-1 items-center justify-center gap-1 rounded-lg border px-1.5 text-[10px] font-semibold transition-colors disabled:opacity-60 ${
                      rules.relicHunt
                        ? 'border-[#d4a037]/55 bg-[#1b160d] text-[#f4c55b]'
                        : 'border-white/10 bg-[#14171f] text-[#9ca3af]'
                    }`}
                  >
                    <KeyRound className="h-3 w-3" />
                    <span>Relics</span>
                  </button>

                  <button
                    type="button"
                    disabled={!isHost}
                    onClick={() => onChangeRules({ ...rules, royale: !rules.royale })}
                    title="Maze Royale: in a squad room, up to 4 players race the same maze. First to escape wins; everyone else has 60 seconds. In a solo run, three rival runners race you."
                    className={`flex h-7 flex-1 items-center justify-center gap-1 rounded-lg border px-1.5 text-[10px] font-semibold transition-colors disabled:opacity-60 ${
                      rules.royale
                        ? 'border-[#f97316]/60 bg-[#1f120a] text-[#fdba74]'
                        : 'border-white/10 bg-[#14171f] text-[#9ca3af]'
                    }`}
                  >
                    <Trophy className="h-3 w-3" />
                    <span>Royale</span>
                  </button>

                  {!inSquadRoom && (
                    <button
                      type="button"
                      onClick={() => onChangeRules({ ...rules, ghostEnabled: !rules.ghostEnabled })}
                      className={`flex h-7 flex-1 items-center justify-center gap-1 rounded-lg border px-1.5 text-[10px] font-semibold transition-colors ${
                        rules.ghostEnabled
                          ? 'border-[#38bdf8]/50 bg-[#0d1822] text-[#7dd3fc]'
                          : 'border-white/10 bg-[#14171f] text-[#9ca3af]'
                      }`}
                    >
                      <Ghost className="h-3 w-3" />
                      <span>Ghost</span>
                    </button>
                  )}

                  {!inSquadRoom && (
                    <button
                      type="button"
                      onClick={() => setGhostChallengeOpen(true)}
                      title="Share your ghost with a friend or race theirs"
                      className="flex h-7 items-center justify-center gap-1 rounded-lg border border-[#38bdf8]/25 bg-[#0d141c] px-2 text-[10px] font-semibold text-[#7dd3fc] hover:border-[#38bdf8]/60"
                    >
                      <Ghost className="h-3 w-3" />
                      <span>Challenge</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={!isHost}
                    onClick={onSelectDailyTrial}
                    className="flex h-7 items-center justify-center gap-1 rounded-lg border border-white/12 bg-[#14171f] px-2 text-[10px] font-semibold text-[#f2ece1] hover:border-[#d4a037]/60 disabled:opacity-55"
                  >
                    <Calendar className="h-3 w-3 text-[#d4a037]" />
                    <span>Daily</span>
                  </button>

                  {onSelectWeeklyTrial && (
                    <button
                      type="button"
                      disabled={!isHost}
                      onClick={onSelectWeeklyTrial}
                      title="Weekly Challenge: the same maze for everyone this week. Finish it to keep your streak."
                      className="flex h-7 items-center justify-center gap-1 rounded-lg border border-[#d4a037]/35 bg-[#171307] px-2 text-[10px] font-semibold text-[#f4c55b] hover:border-[#d4a037]/70 disabled:opacity-55"
                    >
                      <Calendar className="h-3 w-3" />
                      <span>Weekly{weeklyStreak > 0 ? ` · ${weeklyStreak}` : ''}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={!isHost}
                    onClick={onOpenEndlessGenerator}
                    className="flex h-7 items-center justify-center gap-1 rounded-lg border border-white/12 bg-[#14171f] px-2 text-[10px] font-semibold text-[#f2ece1] hover:border-[#d4a037]/60 disabled:opacity-55"
                  >
                    <Dices className="h-3 w-3 text-[#d4a037]" />
                    <span>Endless</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* World Selector Card (no maze layout preview) */}
          <button
            type="button"
            onClick={onOpenMapDrawer}
            data-tutorial="map"
            aria-label={`Select world: ${selectedMaze.name}`}
            className="flex items-center gap-2 sm:gap-2.5 rounded-xl border border-white/12 bg-[#0e1014]/94 p-1.5 sm:p-2.5 text-left hover:border-[#d4a037]/65 transition-all shadow-xl group"
          >
            <LobbyWorldEmblem maze={selectedMaze} />
            <div className="min-w-0 pr-0.5 sm:pr-1">
              <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#d4a037]">
                <Compass className="h-3 w-3 shrink-0" />
                <span>
                  {mazeOrderLabel(selectedMaze)} · {selectedMaze.difficulty}
                </span>
              </div>
              <div className="truncate text-xs sm:text-sm font-bold text-[#f2ece1] max-w-[105px] sm:max-w-[160px]">
                {selectedMaze.name}
              </div>
              <div className="text-[10px] text-[#9ca3af] group-hover:text-[#f4c55b] transition-colors">
                Select World
              </div>
            </div>
          </button>

          {/* Stacked Action Column: Solo/Squad Prep directly above Enter Maze */}
          <div className="flex flex-col items-stretch gap-1.5">
            <button
              type="button"
              data-lobby-draggable="true"
              data-tutorial="maze-rules"
              onDragStart={(e) => e.preventDefault()}
              onPointerDown={(e) => handlePrepDragStart(e, true)}
              onClick={handlePrepToggleClick}
              style={{ touchAction: 'none' }}
              className={`flex h-9 items-center justify-between gap-1.5 sm:gap-2 rounded-xl border px-2.5 sm:px-3 text-xs font-semibold shadow-xl transition-all duration-150 ${
                prepOpen
                  ? 'border-[#f4c55b] bg-[#1a160d] text-[#f4c55b]'
                  : 'border-white/15 bg-[#0e1014]/94 text-[#f2ece1] hover:border-[#d4a037]/65'
              }`}
            >
              <span className="flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-[#d4a037]" />
                <span className="whitespace-nowrap">
                  {inSquadRoom ? `Squad (${match!.players.length}/${match!.maxPlayers})` : 'Solo / Squad Prep'}
                </span>
              </span>
              <span className="flex items-center gap-1">
                {match?.roomCode && (
                  <span className="rounded bg-[#18140d] border border-[#d4a037]/40 px-1 py-0.5 font-mono-tabular text-[10px] font-bold text-[#f4c55b]">
                    {match.roomCode}
                  </span>
                )}
                {prepOpen ? (
                  <ChevronDown className="h-3.5 w-3.5 text-[#d4a037]" />
                ) : (
                  <ChevronUp className="h-3.5 w-3.5 text-[#d4a037]" />
                )}
              </span>
            </button>

            <button
              type="button"
              disabled={ctaDisabled}
              onClick={handlePrimaryPress}
              className="flex h-11 sm:h-13 items-center justify-center gap-2 rounded-xl bg-[#d4a037] px-4 sm:px-7 text-xs sm:text-sm font-bold uppercase tracking-wider text-[#0e1014] shadow-2xl hover:bg-[#e2b046] active:scale-98 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
            >
              <Play className="h-4 w-4 sm:h-5 sm:w-5 fill-current shrink-0" />
              <span>{ctaLabel}</span>
            </button>
          </div>
        </div>
      </footer>
      {inviteOpen && match?.roomCode && (
        <InviteModal roomCode={match.roomCode} onClose={() => setInviteOpen(false)} />
      )}
      {ghostChallengeOpen && (
        <GhostChallengeModal
          mazeId={selectedMaze.id}
          mazeName={selectedMaze.name}
          relicHunt={rules.relicHunt}
          onClose={() => setGhostChallengeOpen(false)}
        />
      )}
    </div>
  );
}
