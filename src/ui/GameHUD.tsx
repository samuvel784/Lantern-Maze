import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  BookOpen,
  Compass,
  Crosshair,
  Flame,
  Flashlight,
  Headphones,
  KeyRound,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  Pause,
  Radio,
  RefreshCw,
  Send,
  Skull,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { QUICK_CALLOUT_PRESETS } from '../../shared/callouts.ts';
import { formatSplitDelta, formatStopwatch } from '../../shared/mazeMechanics.ts';
import { hasSeenCoachHint, markCoachHintSeen } from '../storage/HintStorage.ts';
import type {
  ChatMessage,
  LanternMode,
  MatchWorldState,
  MazeRuleConfig,
  MazeSummary,
  PlayerState,
  QuickCalloutId,
  SplitTelemetryItem,
} from '../../shared/types.ts';
import type { VoiceStatusSnapshot } from '../communication/WebRTCManager.ts';
import { PLAYER_COLORS } from '../game/GameConfig.ts';
import type { SwitchPromptInfo } from '../game/GameEngine.ts';
import type { CustomHudLayout, TouchControlsMode } from '../storage/SettingsStorage.ts';
import { mazeOrderLabel } from '../utils/mazeLabel.ts';
import { QuickCalloutWheel } from './QuickCalloutWheel.tsx';
import { EmoteButton } from './EmoteButton.tsx';
import type { EmoteKind } from '../../shared/characters.ts';
import { LiveStopwatch } from './LiveStopwatch.tsx';
import { RoyaleBanner } from './RoyaleBanner.tsx';
import { VirtualSprintJoystick } from './VirtualSprintJoystick.tsx';

interface GameHUDProps {
  maze: MazeSummary;
  isSolo: boolean;
  elapsedMs: number;
  /** Reads the live elapsed time; the stopwatch ticks by itself without re-rendering the HUD. */
  getElapsedMs: () => number;
  players: PlayerState[];
  maxPlayers?: number;
  royale?: boolean;
  /** Local epoch ms when unfinished Maze Royale players are timed out (undefined until someone escapes). */
  royaleDeadlineAt?: number;
  localPlayerId: string;
  pointerLocked: boolean;
  pointerLockFallback: boolean;
  messages: ChatMessage[];
  chatError: string | null;
  voiceStatus: VoiceStatusSnapshot;
  peerVoiceStates: Record<string, { micEnabled: boolean; muted: boolean; speakerEnabled?: boolean }>;
  audioMuted: boolean;
  torchEnabled: boolean;
  lanternMode: LanternMode;
  rules: MazeRuleConfig;
  worldState?: MatchWorldState;
  markerCharges: number;
  maxMarkerCharges: number;
  switchPrompt: SwitchPromptInfo | null;
  latestSplit: SplitTelemetryItem | null;
  ghostTargetMs?: number | null;
  touchControlsMode: TouchControlsMode;
  hudLayout?: CustomHudLayout;
  paused?: boolean;
  showCompass: boolean;
  showFps: boolean;
  fps: number;
  isFullscreen: boolean;
  isStandalone: boolean;
  fullscreenSupported: boolean;
  calloutAlert: {
    id: string;
    senderName: string;
    colorIndex: number;
    label: string;
    distanceMeters?: number;
    directionLabel?: string;
    isOwn?: boolean;
  } | null;
  hudNotice: string | null;
  getCameraYaw: () => number;
  onVirtualJoystick: (x: number, y: number) => void;
  onTouchLook: (dx: number, dy: number) => void;
  onTouchSprint: (active: boolean) => void;
  onJump?: () => void;
  onToggleLanternMode: () => void;
  onDeployMarker: () => void;
  onEmote?: (kind: EmoteKind) => void;
  onSendPing: () => void;
  onActivateSwitch: () => void;
  onToggleFullscreen: () => void;
  onRequestPointerLock: () => void;
  onUnlockPointerForOverlay: () => void;
  onOpenPause: () => void;
  onToggleAudioMute: () => void;
  onEnableMic: () => void;
  onDisableMic: () => void;
  onToggleVoiceMute: () => void;
  onToggleSpeaker: () => void;
  onTogglePeerLocalMute: (peerId: string) => void;
  onReconnectVoice: () => void;
  onSendChat: (text: string) => void;
  onSendCallout: (calloutId: QuickCalloutId) => void;
  onCalloutWheelOpenChange?: (open: boolean) => void;
  celebrating?: boolean;
  /** Countdown seconds while the starting gate opens; null once it is open. */
  gateCountdown?: number | null;
  onOpenHandbook?: () => void;
  /** When off (Settings > Tutorial & Coach Hints), hide coach hints while keeping core controls. */
  showCoachHints?: boolean;
  /** Finished multiplayer players may optionally follow the remaining runners. */
  spectating?: boolean;
  spectateTargetName?: string | null;
  onToggleSpectate?: () => void;
  onPrevSpectate?: () => void;
  onNextSpectate?: () => void;
}

export { formatElapsedTime } from '../utils/format.ts';

const CARDINAL_LABELS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

export function GameHUD({
  maze,
  isSolo,
  elapsedMs,
  getElapsedMs,
  players,
  maxPlayers = 4,
  royale = false,
  royaleDeadlineAt,
  localPlayerId,
  pointerLocked,
  pointerLockFallback,
  messages,
  chatError,
  voiceStatus,
  peerVoiceStates,
  audioMuted,
  torchEnabled,
  lanternMode,
  rules,
  worldState,
  markerCharges,
  maxMarkerCharges,
  switchPrompt,
  latestSplit,
  ghostTargetMs,
  touchControlsMode,
  hudLayout,
  paused = false,
  showCompass,
  showFps,
  fps,
  isFullscreen,
  isStandalone,
  fullscreenSupported,
  calloutAlert,
  hudNotice,
  getCameraYaw,
  onVirtualJoystick,
  onTouchLook,
  onTouchSprint,
  onJump,
  onToggleLanternMode,
  onDeployMarker,
  onEmote,
  onSendPing,
  onActivateSwitch,
  onToggleFullscreen,
  onRequestPointerLock,
  onUnlockPointerForOverlay,
  onOpenPause,
  onToggleAudioMute,
  onEnableMic,
  onDisableMic,
  onToggleVoiceMute,
  onToggleSpeaker,
  onTogglePeerLocalMute,
  onReconnectVoice,
  onSendChat,
  onSendCallout,
  onCalloutWheelOpenChange,
  celebrating = false,
  gateCountdown = null,
  onOpenHandbook,
  showCoachHints = true,
  spectating = false,
  spectateTargetName = null,
  onToggleSpectate,
  onPrevSpectate,
  onNextSpectate,
}: GameHUDProps) {
  const [chatOpen, setChatOpen] = useState(false);
  const [calloutWheelOpen, setCalloutWheelOpen] = useState(false);
  const [coachHintVisible, setCoachHintVisible] = useState(true);
  const [draft, setDraft] = useState('');

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const compassTextRef = useRef<HTMLSpanElement | null>(null);

  const lookPointerIdRef = useRef<number | null>(null);
  const lookPointerTypeRef = useRef<string>('touch');
  const lookTravelPxRef = useRef(0);
  const lastLookPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const focusTimerRef = useRef<number | null>(null);
  const focusChatInputSoon = () => {
    if (focusTimerRef.current !== null) window.clearTimeout(focusTimerRef.current);
    focusTimerRef.current = window.setTimeout(() => {
      inputRef.current?.focus();
      focusTimerRef.current = null;
    }, 30);
  };

  const touchActive = touchControlsMode === 'mobile';
  const joystickVisible = touchActive;
  const customLayout = hudLayout?.customized ? hudLayout : null;
  const localMatchPlayer = !isSolo ? players.find((p) => p.id === localPlayerId) : undefined;
  const remainingRunnersCount = !isSolo
    ? players.filter((p) => p.connected && !p.reachedExit).length
    : 0;

  useEffect(() => {
    if (!joystickVisible) {
      onVirtualJoystick(0, 0);
      onTouchSprint(false);
    }
  }, [joystickVisible, onVirtualJoystick, onTouchSprint]);

  // One-time start-plaza hint for new explorers: sits at the top, hides after
  // a short welcome window, and is remembered so later runs stay clean.
  const gateIntroActive = gateCountdown !== null;
  useEffect(() => {
    if (!gateIntroActive || !showCoachHints || hasSeenCoachHint('game')) {
      setCoachHintVisible(false);
      return;
    }
    setCoachHintVisible(true);
    markCoachHintSeen('game');
    const timer = window.setTimeout(() => setCoachHintVisible(false), 8000);
    return () => window.clearTimeout(timer);
  }, [gateIntroActive, showCoachHints]);

  // If the look surface disappears mid-drag (pointer lock, pause, touch mode
  // change), its pointer-up never fires; without this, touch look stays dead.
  useEffect(() => {
    if (pointerLocked || !touchActive) lookPointerIdRef.current = null;
  }, [pointerLocked, touchActive]);
  useEffect(() => {
    return () => {
      lookPointerIdRef.current = null;
      if (focusTimerRef.current !== null) window.clearTimeout(focusTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!showCompass) return;
    let raf = 0;
    const updateCompass = () => {
      const yaw = getCameraYaw();
      const deg = (((-yaw * 180) / Math.PI) % 360 + 360) % 360;
      const idx = Math.round(deg / 45) % 8;
      if (compassTextRef.current) {
        compassTextRef.current.textContent = `${CARDINAL_LABELS[idx]} · ${String(Math.round(deg)).padStart(3, '0')}°`;
      }
      raf = requestAnimationFrame(updateCompass);
    };
    raf = requestAnimationFrame(updateCompass);
    return () => cancelAnimationFrame(raf);
  }, [showCompass, getCameraYaw]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, chatOpen]);

  useEffect(() => {
    onCalloutWheelOpenChange?.(calloutWheelOpen);
  }, [calloutWheelOpen, onCalloutWheelOpenChange]);

  // The wheel is hidden in solo mode; make sure its key-suppression state closes too.
  useEffect(() => {
    if (isSolo && calloutWheelOpen) setCalloutWheelOpen(false);
  }, [isSolo, calloutWheelOpen]);

  useEffect(() => {
    return () => {
      onCalloutWheelOpenChange?.(false);
    };
  }, [onCalloutWheelOpenChange]);

  const handleSelectCalloutFromWheel = (calloutId: QuickCalloutId) => {
    setCalloutWheelOpen(false);
    onSendCallout(calloutId);
    if (!touchActive) {
      onRequestPointerLock();
    }
  };

  const toggleCalloutWheel = () => {
    setCalloutWheelOpen((prev) => {
      const next = !prev;
      if (next) {
        onUnlockPointerForOverlay();
      } else if (!touchActive) {
        onRequestPointerLock();
      }
      return next;
    });
  };

  useEffect(() => {
    if (isSolo) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          setChatOpen(false);
          target.blur();
        }
        return;
      }

      if (chatOpen && e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setChatOpen(false);
        return;
      }

      if (calloutWheelOpen) {
        if (e.key === 'Escape' || e.code === 'KeyC') {
          e.preventDefault();
          e.stopPropagation();
          setCalloutWheelOpen(false);
          if (!touchActive) onRequestPointerLock();
          return;
        }
        const digitMatch = /^Digit([1-6])$/.exec(e.code);
        if (digitMatch) {
          const idx = Number(digitMatch[1]) - 1;
          const preset = QUICK_CALLOUT_PRESETS[idx];
          if (preset) {
            e.preventDefault();
            e.stopPropagation();
            setCalloutWheelOpen(false);
            onSendCallout(preset.id);
            if (!touchActive) onRequestPointerLock();
          }
          return;
        }
      }

      if (e.code === 'KeyC' && !e.repeat) {
        e.preventDefault();
        setChatOpen(false);
        setCalloutWheelOpen((prev) => {
          const next = !prev;
          if (next) {
            onUnlockPointerForOverlay();
          }
          return next;
        });
        return;
      }

      if (e.code === 'KeyT') {
        e.preventDefault();
        setCalloutWheelOpen(false);
        onUnlockPointerForOverlay();
        setChatOpen(true);
        focusChatInputSoon();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [
    isSolo,
    chatOpen,
    calloutWheelOpen,
    touchActive,
    onRequestPointerLock,
    onUnlockPointerForOverlay,
    onSendCallout,
  ]);

  const handleChatSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    onSendChat(trimmed);
    setDraft('');
  };

  // Touch & Hybrid-Mouse Look Drag Layer Handlers
  const handleTouchLookDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!touchActive || pointerLocked) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (lookPointerIdRef.current !== null) return;
    lookPointerIdRef.current = e.pointerId;
    lookPointerTypeRef.current = e.pointerType;
    lookTravelPxRef.current = 0;
    lastLookPosRef.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleTouchLookMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (lookPointerIdRef.current !== e.pointerId) return;
    const dx = e.clientX - lastLookPosRef.current.x;
    const dy = e.clientY - lastLookPosRef.current.y;
    lastLookPosRef.current = { x: e.clientX, y: e.clientY };
    lookTravelPxRef.current += Math.hypot(dx, dy);
    if (lookPointerTypeRef.current === 'mouse') {
      onTouchLook(-dx * 0.45, dy * 0.45);
    } else {
      onTouchLook(dx, dy);
    }
  };

  const handleTouchLookEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (lookPointerIdRef.current !== e.pointerId) return;
    const wasMouseClick =
      lookPointerTypeRef.current === 'mouse' && lookTravelPxRef.current < 5;
    lookPointerIdRef.current = null;
    lookTravelPxRef.current = 0;
    if (wasMouseClick && !pointerLocked && !pointerLockFallback) {
      onRequestPointerLock();
    }
  };

  const handleMicPrimaryClick = () => {
    if (voiceStatus.micStatus === 'active') {
      onToggleVoiceMute();
    } else {
      onEnableMic();
    }
  };

  const commsControlNode = !isSolo ? (
    <div className="pointer-events-auto w-full max-w-[235px] sm:max-w-xs md:max-w-sm">
      {chatOpen ? (
        <div className="flex flex-col rounded-xl border border-white/15 bg-[#0e1014]/92 shadow-xl">
          <div className="flex items-center justify-between border-b border-white/10 px-3 py-1.5">
            <span className="text-[11px] sm:text-xs font-semibold text-[#d4a037]">
              Team Chat
            </span>
            <button
              type="button"
              onClick={() => setChatOpen(false)}
              aria-label="Collapse chat"
              className="rounded p-1 text-[#9ca3af] hover:text-[#f2ece1]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="h-24 sm:h-32 overflow-y-auto px-3 py-1.5 space-y-1 text-[11px] sm:text-xs">
            {messages.length === 0 ? (
              <p className="text-[#6b7280]">No messages yet.</p>
            ) : (
              messages.map((m) => {
                const c = PLAYER_COLORS[m.senderColorIndex % PLAYER_COLORS.length];
                const timeStr = new Date(m.timestamp).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                });
                return (
                  <div key={m.id} className="leading-snug break-words">
                    <span className="font-mono-tabular text-[10px] text-[#6b7280] mr-1">
                      {timeStr}
                    </span>
                    <span className="font-semibold mr-1" style={{ color: c.css }}>
                      {m.senderName}:
                    </span>
                    {m.isCallout && (
                      <span className="text-[#d4a037] mr-1">Callout ·</span>
                    )}
                    <span className="text-[#f2ece1]">{m.text}</span>
                  </div>
                );
              })
            )}
            <div ref={chatEndRef} />
          </div>

          {chatError && (
            <p className="px-3 pb-1 text-[11px] text-[#e86a28]">{chatError}</p>
          )}

          <form
            onSubmit={handleChatSubmit}
            className="flex gap-1.5 border-t border-white/10 p-1.5"
          >
            <input
              ref={inputRef}
              type="text"
              maxLength={240}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Message teammates..."
              className="w-full rounded-md border border-white/10 bg-[#151821] px-2 py-1 text-xs text-[#f2ece1] placeholder-[#6b7280] focus:border-[#d4a037] focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Send message"
              className="flex items-center justify-center rounded-md bg-[#d4a037] px-2.5 py-1 text-[#0e1014] hover:bg-[#e2b046]"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={toggleCalloutWheel}
            aria-label={touchActive ? 'Open quick callout wheel' : 'Open quick callout wheel (C)'}
            aria-expanded={calloutWheelOpen}
            className={`flex min-h-[40px] sm:min-h-[44px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 sm:px-3 sm:py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              calloutWheelOpen
                ? 'border-[#f4c55b] bg-[#1a160d]/95 text-[#f4c55b]'
                : 'border-white/15 bg-[#0e1014]/88 text-[#f2ece1] hover:border-[#d4a037]/60'
            }`}
          >
            <Radio className="h-4 w-4 text-[#d4a037]" />
            <span className={touchActive ? 'inline' : 'hidden sm:inline'}>
              {touchActive ? 'Callout' : 'Callouts (C)'}
            </span>
            {!touchActive && <span className="sm:hidden">Callout</span>}
          </button>

          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => {
              setCalloutWheelOpen(false);
              setChatOpen(true);
              focusChatInputSoon();
            }}
            className="flex min-h-[40px] sm:min-h-[44px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#0e1014]/88 px-2.5 py-1.5 sm:px-3.5 sm:py-2 text-xs font-medium text-[#f2ece1] hover:border-[#d4a037]/60 whitespace-nowrap shrink-0"
          >
            <MessageSquare className="h-4 w-4 text-[#d4a037]" />
            <span className={touchActive ? 'inline' : 'hidden sm:inline'}>
              {touchActive ? 'Chat' : 'Team Chat (T)'}
            </span>
            {!touchActive && <span className="sm:hidden">Chat</span>}
            {messages.length > 0 && (
              <span className="font-mono-tabular text-[#d4a037]">· {messages.length}</span>
            )}
          </button>
        </div>
      )}
    </div>
  ) : null;

  const emoteNode = !isSolo && onEmote ? <EmoteButton onEmote={onEmote} direction="up" /> : null;

  const flareNode = (
    <button
      type="button"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onDeployMarker}
      title={touchActive ? 'Drop Flare / Wall Chalk Marker' : 'Drop Flare / Wall Chalk Marker (Q)'}
      aria-label={touchActive ? 'Drop Flare or Wall Chalk Marker' : 'Drop Flare or Wall Chalk Marker (Q)'}
      className="pointer-events-auto flex h-10 items-center gap-1.5 rounded-lg border border-white/15 bg-[#0e1014]/88 px-2.5 text-xs font-medium text-[#f2ece1] hover:border-[#d4a037]/60"
    >
      <Flame className="h-3.5 w-3.5 text-[#fb923c]" />
      <span className="hidden sm:inline">{touchActive ? 'Flare' : 'Flare (Q)'}</span>
      <span className="font-mono-tabular text-[11px] text-[#f4c55b]">
        {markerCharges}/{maxMarkerCharges}
      </span>
    </button>
  );

  const pingNode = (
    <button
      type="button"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onSendPing}
      title={touchActive ? 'Send 3D World Ping' : 'Send 3D World Ping (V or Middle-Click)'}
      aria-label={touchActive ? 'Send 3D World Ping' : 'Send 3D World Ping (V or Middle-Click)'}
      className="pointer-events-auto flex h-10 items-center gap-1.5 rounded-lg border border-white/15 bg-[#0e1014]/88 px-2.5 text-xs font-medium text-[#f2ece1] hover:border-[#d4a037]/60"
    >
      <Crosshair className="h-3.5 w-3.5 text-[#38bdf8]" />
      <span className="hidden sm:inline">{touchActive ? 'Ping' : 'Ping (V)'}</span>
    </button>
  );

  const actionButtonsNode = (
    <div className="pointer-events-auto flex items-center gap-1.5">
      {emoteNode}
      {flareNode}
      {pingNode}
    </div>
  );

  const squadNode = !isSolo && players.length > 0 ? (
<div className="rounded-xl border border-white/10 bg-[#0e1014]/88 px-2 py-1 sm:px-2.5 sm:py-1.5 text-[11px] sm:text-xs min-w-[146px] sm:min-w-[215px]">
              <div className="mb-1 flex items-center justify-between gap-2 text-[10px] sm:text-[11px] font-medium text-[#9ca3af]">
                <span>Squad ({players.filter((pl) => pl.connected).length}/{maxPlayers})</span>
                {voiceStatus.micStatus === 'active' && (
                  <button
                    type="button"
                    onClick={onDisableMic}
                    className="rounded border border-white/10 bg-[#14171f] px-1.5 py-0.5 text-[10px] text-[#c6c1b8] hover:text-[#f2ece1]"
                  >
                    Mic Off
                  </button>
                )}
              </div>

              <ul className="space-y-1">
                {players.map((p) => {
                  const color = PLAYER_COLORS[p.colorIndex % PLAYER_COLORS.length];
                  const isSelf = p.id === localPlayerId;
                  const voice = isSelf
                    ? {
                        micEnabled: voiceStatus.micStatus === 'active',
                        muted: voiceStatus.muted,
                      }
                    : peerVoiceStates[p.id] ?? { micEnabled: false, muted: false };
                  const peerStatus = voiceStatus.peers[p.id];
                  const localMuted = peerStatus?.localMuted ?? false;
                  const peerConn = peerStatus?.connectionState;

                  if (!p.connected) {
                    // Teammate left the game: red skull, no voice controls.
                    return (
                      <li key={p.id} className="flex items-center justify-between gap-2 opacity-90">
                        <span className="flex items-center gap-1.5 min-w-0 text-[#9ca3af]">
                          <Skull className="h-3.5 w-3.5 shrink-0 text-[#ef4444]" aria-hidden="true" />
                          <span className="max-w-[85px] sm:max-w-[115px] truncate line-through decoration-[#ef4444]/60">
                            {p.displayName}
                          </span>
                        </span>
                        <span className="rounded border border-[#ef4444]/45 bg-[#1f0d0d] px-1.5 py-0.5 text-[9px] font-semibold leading-none text-[#f87171]">
                          {p.reachedExit ? 'Finished · Left' : 'Left game'}
                        </span>
                      </li>
                    );
                  }

                  return (
                    <li key={p.id} className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 min-w-0 text-[#f2ece1]">
                        <span
                          className="h-2 w-2 rounded-xs shrink-0"
                          style={{ backgroundColor: color.css }}
                          aria-hidden="true"
                        />
                        <span className="max-w-[85px] sm:max-w-[115px] truncate">
                          {p.displayName}
                        </span>
                        {!isSelf && peerConn && (
                          <span
                            title={`P2P Voice: ${peerConn}`}
                            className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                              peerConn === 'connected'
                                ? 'bg-[#4ad295]'
                                : peerConn === 'failed'
                                  ? 'bg-[#e86a28]'
                                  : 'bg-[#f4c55b]'
                            }`}
                          />
                        )}
                      </span>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {p.reachedExit && (
                          <span className="rounded border border-[#4ad295]/40 bg-[#0d1c16] px-1.5 py-0.5 text-[9px] font-semibold leading-none text-[#4ad295]">
                            Exited
                          </span>
                        )}

                        {voice.micEnabled && !voice.muted ? (
                          <Mic className="h-3 w-3 text-[#4ad295]" />
                        ) : (
                          <MicOff className="h-3 w-3 text-[#6b7280]" />
                        )}

                        {!isSelf && (
                          <button
                            type="button"
                            onClick={() => onTogglePeerLocalMute(p.id)}
                            aria-label={
                              localMuted
                                ? `Unmute ${p.displayName} locally`
                                : `Mute ${p.displayName} locally`
                            }
                            title={localMuted ? 'Unmute teammate' : 'Mute teammate'}
                            className={`rounded border px-1 py-0.5 text-[9px] font-medium ${
                              localMuted
                                ? 'border-[#e86a28]/50 bg-[#1a1210] text-[#f7b08a]'
                                : 'border-white/10 bg-[#14171f] text-[#9ca3af] hover:text-[#f2ece1]'
                            }`}
                          >
                            {localMuted ? 'Muted' : 'Mute'}
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>

              {(voiceStatus.failedPeerCount > 0 || voiceStatus.errorNotice) && (
                <div className="mt-1.5 rounded-lg border border-[#e86a28]/40 bg-[#1a1210]/95 p-1.5 text-[10px] text-[#f7b08a]">
                  <p className="leading-snug">
                    {voiceStatus.errorNotice ||
                      'STUN P2P voice failed behind strict NAT/firewall. Team text chat remains active.'}
                  </p>
                  {voiceStatus.failedPeerCount > 0 && (
                    <button
                      type="button"
                      onClick={onReconnectVoice}
                      className="mt-1 inline-flex items-center gap-1 rounded border border-[#d4a037]/50 bg-[#19150d] px-2 py-0.5 text-[10px] font-semibold text-[#f4c55b] hover:bg-[#d4a037]/20"
                    >
                      <RefreshCw className="h-2.5 w-2.5" />
                      <span>Reconnect Voice</span>
                    </button>
                  )}
                </div>
              )}
            </div>
  ) : null;

  if (celebrating) return null;

  return (
    <div className="safe-area-hud pointer-events-none absolute inset-0 z-20 flex flex-col justify-between select-none">
      {royale && !isSolo && <RoyaleBanner players={players} deadlineAt={royaleDeadlineAt} />}
      {!isSolo && players.length > 1 && localMatchPlayer?.reachedExit && onToggleSpectate && (
        <div className="pointer-events-auto absolute right-2 top-1/2 z-30 flex w-36 -translate-y-1/2 flex-col gap-1 rounded-xl border border-[#d4a037]/40 bg-[#0e1014]/92 p-2 text-center shadow-lg">
          <p className="text-[10px] font-bold uppercase tracking-wide text-[#f4c55b]">Finished</p>
          <button
            type="button"
            onClick={onToggleSpectate}
            className="rounded-lg bg-[#d4a037] px-2 py-1 text-[11px] font-bold text-[#0e1014] hover:bg-[#e2b046]"
          >
            {spectating ? 'Stop Spectating' : 'Spectate'}
          </button>
          {spectating ? (
            <div className="flex items-center justify-between gap-1">
              <button
                type="button"
                onClick={onPrevSpectate}
                aria-label="Previous player"
                className="rounded px-1 text-xs text-[#f2ece1] hover:bg-white/10"
              >
                ΓÇ╣
              </button>
              <span className="min-w-0 flex-1 truncate text-[10px] text-[#c6c1b8]">
                {spectateTargetName ?? 'Teammate'}
              </span>
              <button
                type="button"
                onClick={onNextSpectate}
                aria-label="Next player"
                className="rounded px-1 text-xs text-[#f2ece1] hover:bg-white/10"
              >
                ΓÇ║
              </button>
            </div>
          ) : (
            !royale && (
              <p className="text-[9px] leading-tight text-[#9ca3af]">
                {royale
                  ? 'Or walk back in to help. Your race time stays frozen.'
                  : 'Or walk back in to help. The squad timer keeps running.'}
              </p>
            )
          )}
        </div>
      )}
      {/* Full-viewport Touch & Drag Look Surface behind HUD controls */}
      {touchActive && !pointerLocked && (
        <div
          className="pointer-events-auto absolute inset-0 z-0"
          style={{ touchAction: 'none' }}
          onPointerDown={handleTouchLookDown}
          onPointerMove={handleTouchLookMove}
          onPointerUp={handleTouchLookEnd}
          onPointerCancel={handleTouchLookEnd}
          aria-hidden="true"
        />
      )}
      <div className="relative z-10">
      {/* Top Perimeter */}
      <div className="flex items-start justify-between gap-1.5 sm:gap-3">
        {/* Top-Left: Map Title, Difficulty, Mode, Timer & Optional FPS */}
        <div className="pointer-events-auto max-w-[36vw] sm:max-w-none rounded-xl border border-white/10 bg-[#0e1014]/88 px-2 py-1 sm:px-3.5 sm:py-2">
          <div className="flex items-center gap-1 sm:gap-2 text-[10px] sm:text-xs text-[#d4a037]">
            <span className="font-mono-tabular font-semibold">
              {mazeOrderLabel(maze)}
            </span>
            <span className="font-semibold max-w-[82px] sm:max-w-[200px] truncate text-[#f2ece1]">
              {maze.name}
            </span>
            <span className="hidden sm:inline text-[#9ca3af]">· {maze.difficulty}</span>
          </div>
          <div className="mt-0.5 flex flex-wrap items-baseline gap-1.5 sm:gap-2">
            <span className="font-mono-tabular text-sm sm:text-lg font-semibold text-[#f4c55b]">
              <LiveStopwatch getElapsedMs={getElapsedMs} paused={paused} />
            </span>
            {latestSplit?.deltaMs !== undefined && (
              <span
                className={`font-mono-tabular text-[11px] sm:text-xs font-bold ${
                  latestSplit.deltaMs <= 0 ? 'text-[#4ad295]' : 'text-[#f7b08a]'
                }`}
              >
                {formatSplitDelta(latestSplit.deltaMs)}
              </span>
            )}
            <span className="text-[10px] text-[#9ca3af]">{isSolo ? 'Solo' : 'Co-op'}</span>
            {showFps && (
              <span className="font-mono-tabular text-[10px] sm:text-[11px] text-[#9ca3af]">
                {fps} FPS
              </span>
            )}
          </div>
          {maze.parTimesMs && (
            <div className="mt-0.5 hidden sm:block font-mono-tabular text-[10px] text-[#9ca3af]">
              Gold Par {formatStopwatch(maze.parTimesMs.gold)}
            </div>
          )}
          {isSolo && rules.ghostEnabled && (
            <div className="mt-0.5 truncate font-mono-tabular text-[10px] text-[#7dd3fc]">
              {typeof ghostTargetMs === 'number'
                ? `PB ${formatStopwatch(ghostTargetMs)}`
                : 'PB Ghost'}
            </div>
          )}
        </div>

        {/* Top-Center: Objective, Relic Counter, Brass Compass & Proximity / Switch / Callout Alerts */}
        <div className="flex flex-col items-center gap-1.5 max-w-[35%] sm:max-w-[44%]">
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {rules.relicHunt && (maze.relicCount ?? 0) > 0 ? (
              <div
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                  worldState?.exitUnlocked
                    ? 'border-[#4ad295]/50 bg-[#0d1d16]/90 text-[#4ad295]'
                    : 'border-[#d4a037]/40 bg-[#0e1014]/88 text-[#f4c55b]'
                }`}
              >
                <KeyRound className="h-3.5 w-3.5 shrink-0" />
                <span className="font-mono-tabular">
                  {worldState?.exitUnlocked
                    ? 'Exit Open'
                    : `Relics ${worldState?.collectedRelicIds.length ?? 0}/${maze.relicCount}`}
                </span>
              </div>
            ) : (
              <div className="hidden sm:flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0e1014]/86 px-2.5 py-1 text-[11px] text-[#c6c1b8]">
                <Sparkles className="h-3.5 w-3.5 text-[#d4a037]" />
                <span>Find the Castle Gate</span>
              </div>
            )}

            {showCompass && (
              <div className="flex items-center gap-1.5 rounded-lg border border-[#d4a037]/30 bg-[#0e1014]/88 px-2.5 py-1 text-[11px] sm:text-xs text-[#f2ece1]">
                <Compass className="h-3.5 w-3.5 text-[#d4a037]" />
                <span ref={compassTextRef} className="font-mono-tabular font-medium">
                  N · 000°
                </span>
              </div>
            )}
          </div>

          {switchPrompt && (
            <button
              type="button"
              onClick={onActivateSwitch}
              className="pointer-events-auto flex items-center gap-1.5 rounded-lg border border-[#38bdf8]/60 bg-[#0d1924]/95 px-3 py-1 text-xs font-semibold text-[#7dd3fc] shadow-lg hover:bg-[#132535]"
            >
              {!touchActive && (
                <span className="font-mono-tabular rounded bg-[#38bdf8]/20 px-1.5 py-0.5 text-[10px]">
                  E
                </span>
              )}
              <span>
                {switchPrompt.active ? 'Reset' : 'Pull'} {switchPrompt.label}
              </span>
            </button>
          )}

          {!isSolo && !celebrating && localMatchPlayer?.reachedExit && remainingRunnersCount > 0 && (
            <div className="rounded-lg border border-[#4ad295]/55 bg-[#0d1c16]/94 px-3 py-1 sm:px-3.5 sm:py-1.5 text-center shadow-lg">
              <div className="text-[11px] sm:text-xs font-semibold text-[#4ad295]">
                {royale
                  ? `Finished in ${formatStopwatch(localMatchPlayer.exitTimeMs ?? elapsedMs)} · ${remainingRunnersCount} still inside`
                  : `You escaped — squad timer keeps running · ${remainingRunnersCount} teammate${remainingRunnersCount === 1 ? '' : 's'} still inside`}
              </div>
              <p className="hidden sm:block text-[10px] text-[#c6f6d5]">
                {royale
                  ? 'Your race timer is stopped — wait for the other racers to finish.'
                  : 'Final squad time stops when everyone exits — feel free to head back inside and help teammates!'}
              </p>
            </div>
          )}

          {calloutAlert && (
            <div className="flex items-center gap-2 rounded-lg border border-[#d4a037]/50 bg-[#12151c]/95 px-3 py-1 text-[11px] sm:text-xs text-[#f2ece1] shadow-lg">
              <Radio
                className="h-3.5 w-3.5 shrink-0"
                style={{
                  color: PLAYER_COLORS[calloutAlert.colorIndex % PLAYER_COLORS.length].css,
                }}
              />
              <span>
                <strong>{calloutAlert.senderName}</strong>: “{calloutAlert.label}”
              </span>
              {!calloutAlert.isOwn &&
                typeof calloutAlert.distanceMeters === 'number' &&
                calloutAlert.directionLabel && (
                  <span className="font-mono-tabular text-[10px] sm:text-[11px] text-[#d4a037]">
                    · {Math.round(calloutAlert.distanceMeters)}m {calloutAlert.directionLabel}
                  </span>
                )}
            </div>
          )}

          {hudNotice && (
            <div className="rounded-lg border border-[#d4a037]/45 bg-[#12151c]/94 px-3 py-1 text-[11px] sm:text-xs text-[#f2ece1] shadow-md">
              {hudNotice}
            </div>
          )}
        </div>

        {/* Top-Right: Lantern Cycle, Voice Mic, Audio Mute, Fullscreen, Pause & Squad Roster */}
        <div className="pointer-events-auto flex max-w-[42vw] sm:max-w-none flex-col items-end gap-1.5 sm:gap-2">
          <div className="flex flex-wrap items-center justify-end gap-1 sm:gap-2">
            {onOpenHandbook && (
              <button
                type="button"
                onClick={onOpenHandbook}
                aria-label="Open Survival Handbook & Field Bag"
                title="Survival Handbook & Field Bag (Controls, Modes & Equipment)"
                className="flex h-9 sm:h-11 items-center gap-1.5 rounded-lg border border-white/10 bg-[#0e1014]/88 px-2.5 sm:px-3 text-xs font-medium text-[#f2ece1] hover:border-[#d4a037]/60 transition-colors"
              >
                <BookOpen className="h-4 w-4 text-[#c6c1b8]" />
                <span className="hidden md:inline">Handbook & Bag</span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleLanternMode}
              data-tutorial="lantern"
              aria-label={
                touchActive
                  ? torchEnabled
                    ? `Turn lantern OFF. Current beam: ${lanternMode === 'spot' ? 'Focused Spot' : 'Wide Flood'}`
                    : `Turn lantern ON. Starts OFF; will use ${lanternMode === 'spot' ? 'Focused Spot' : 'Wide Flood'} beam`
                  : torchEnabled
                    ? `Turn lantern OFF (G). Current beam: ${lanternMode === 'spot' ? 'Focused Spot' : 'Wide Flood'}`
                    : `Turn lantern ON (G). Starts OFF; will use ${lanternMode === 'spot' ? 'Focused Spot' : 'Wide Flood'} beam`
              }
              title={
                touchActive
                  ? torchEnabled
                    ? `Lantern ON (${lanternMode === 'spot' ? 'Focused Spot' : 'Wide Flood'}) - tap to turn OFF`
                    : 'Lantern OFF (every run starts OFF) - tap this button to turn ON'
                  : torchEnabled
                    ? `Lantern ON (${lanternMode === 'spot' ? 'Focused Spot' : 'Wide Flood'}) - press G, gamepad B or D-pad Up to turn OFF`
                    : 'Lantern OFF (every run starts OFF) - press G, gamepad B, D-pad Up or this button to turn ON'
              }
              className={`flex h-9 sm:h-11 items-center gap-1.5 rounded-lg border px-2.5 sm:px-3 text-xs font-medium transition-colors ${
                !torchEnabled
                  ? 'border-white/10 bg-[#0e1014]/88 text-[#9ca3af]'
                  : lanternMode === 'spot'
                    ? 'border-[#38bdf8]/55 bg-[#0e1924]/92 text-[#7dd3fc]'
                    : 'border-[#d4a037]/55 bg-[#19150d]/92 text-[#f4c55b]'
              }`}
            >
              <Flashlight className="h-4 w-4" />
              <span className="hidden sm:inline">
                {!torchEnabled
                  ? touchActive ? 'Lantern Off' : 'Lantern Off (G)'
                  : lanternMode === 'spot'
                    ? touchActive ? 'Beam On' : 'Beam On (G)'
                    : touchActive ? 'Wide On' : 'Wide On (G)'}
              </span>
            </button>

            {!isSolo && (
              <>
                <button
                  type="button"
                  onClick={handleMicPrimaryClick}
                  aria-label={
                    voiceStatus.micStatus !== 'active'
                      ? 'Turn voice microphone on'
                      : voiceStatus.muted
                        ? 'Unmute microphone'
                        : 'Mute microphone'
                  }
                  className={`flex h-9 sm:h-11 items-center gap-1.5 rounded-lg border px-2.5 sm:px-3 text-xs font-medium transition-colors ${
                    voiceStatus.micStatus === 'active' && !voiceStatus.muted
                      ? 'border-[#4ad295]/50 bg-[#0d1c16]/90 text-[#4ad295]'
                      : voiceStatus.micStatus === 'denied' || voiceStatus.micStatus === 'unavailable'
                        ? 'border-[#e86a28]/45 bg-[#1a1210]/90 text-[#f7b08a]'
                        : 'border-white/10 bg-[#0e1014]/88 text-[#f2ece1] hover:border-[#d4a037]/60'
                  }`}
                >
                  {voiceStatus.micStatus === 'active' && !voiceStatus.muted ? (
                    <>
                      <Mic className="h-4 w-4" />
                      <span className="hidden lg:inline">Mic On</span>
                    </>
                  ) : (
                    <>
                      <MicOff className="h-4 w-4" />
                      <span className="hidden lg:inline">
                        {voiceStatus.micStatus === 'active'
                          ? 'Mic Muted'
                          : voiceStatus.micStatus === 'requesting'
                            ? 'Requesting...'
                            : voiceStatus.micStatus === 'denied'
                              ? 'Mic Denied'
                              : 'Mic Off'}
                      </span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={onToggleSpeaker}
                  aria-label={
                    voiceStatus.speakerEnabled ? 'Turn voice speaker off' : 'Turn voice speaker on'
                  }
                  title={
                    voiceStatus.speakerEnabled ? 'Team Voice Speaker ON' : 'Team Voice Speaker OFF'
                  }
                  className={`flex h-9 sm:h-11 items-center gap-1.5 rounded-lg border px-2.5 sm:px-3 text-xs font-medium transition-colors ${
                    voiceStatus.speakerEnabled
                      ? 'border-[#4ad295]/50 bg-[#0d1c16]/90 text-[#4ad295]'
                      : 'border-[#e86a28]/50 bg-[#1a1210]/90 text-[#f7b08a]'
                  }`}
                >
                  {voiceStatus.speakerEnabled ? (
                    <>
                      <Headphones className="h-4 w-4" />
                      <span className="hidden lg:inline">Speaker On</span>
                    </>
                  ) : (
                    <>
                      <VolumeX className="h-4 w-4" />
                      <span className="hidden lg:inline">Speaker Off</span>
                    </>
                  )}
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onToggleAudioMute}
              aria-label={audioMuted ? 'Unmute game sound' : 'Mute game sound'}
              className="flex h-9 w-9 sm:h-11 sm:w-11 items-center justify-center rounded-lg border border-white/10 bg-[#0e1014]/88 text-[#f2ece1] hover:border-[#d4a037]/60"
            >
              {audioMuted ? (
                <VolumeX className="h-4 w-4 text-[#e86a28]" />
              ) : (
                <Volume2 className="h-4 w-4 text-[#d4a037]" />
              )}
            </button>

            {fullscreenSupported && !isStandalone && (
              <button
                type="button"
                onClick={onToggleFullscreen}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Lock landscape fullscreen'}
                className="flex h-9 w-9 sm:h-11 sm:w-11 items-center justify-center rounded-lg border border-white/10 bg-[#0e1014]/88 text-[#f2ece1] hover:border-[#d4a037]/60"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-4 w-4 text-[#d4a037]" />
                ) : (
                  <Maximize2 className="h-4 w-4 text-[#d4a037]" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onOpenPause}
              aria-label="Pause menu"
              className="flex h-9 sm:h-11 items-center gap-1.5 rounded-lg border border-white/10 bg-[#0e1014]/88 px-2.5 sm:px-3 text-xs font-medium text-[#f2ece1] hover:border-[#d4a037]/60"
            >
              <Pause className="h-4 w-4 text-[#d4a037]" />
              <span className="hidden md:inline">Pause</span>
            </button>
          </div>

          {!customLayout && squadNode}
        </div>
      </div>
      {(gateCountdown !== null || (showCoachHints && coachHintVisible)) && (
        <div className="pointer-events-none absolute inset-x-0 top-full z-40 mt-1 flex flex-col items-center gap-1">
          {gateCountdown !== null && (
            <div className="flex items-center gap-2 rounded-lg border border-[#d4a037]/35 bg-[#0e1014]/82 px-2.5 py-1 shadow-lg backdrop-blur-[2px]">
              <span
                key={gateCountdown}
                className="royale-pop font-display text-xl font-black leading-none text-[#f4c55b] drop-shadow-[0_0_10px_rgba(244,197,91,0.45)] sm:text-2xl"
              >
                {gateCountdown}
              </span>
              <span className="text-[9px] font-semibold uppercase leading-tight tracking-[0.2em] text-[#c6c1b8] sm:text-[10px]">
                Gate opens in
              </span>
            </div>
          )}
          {showCoachHints && coachHintVisible && (
            <div className="flex w-full justify-center pl-[10.5rem] pr-3 sm:pl-[10.75rem]">
            <div className="max-w-[min(100%,34rem)] rounded-xl border border-[#d4a037]/25 bg-[#0e1014]/88 px-3 py-1.5 text-center text-[11px] leading-relaxed text-[#d2cec5] shadow-lg sm:text-xs">
              {touchActive ? (
                <>
                  Roam the starting plaza now - the gate stays closed until 0. Use the
                  joystick to move, drag the view to look, and the Jump button to hop. The
                  run clock starts when you enter the maze.
                </>
              ) : (
                <>
                  Walk, run and jump around the starting plaza now - the gate stays closed
                  until 0. <span className="font-semibold text-[#f4c55b]">WASD / Arrows</span> move
                  {' · '}<span className="font-semibold text-[#f4c55b]">Space</span> jump
                  {' · '}<span className="font-semibold text-[#f4c55b]">R / Shift</span> run
                  {' · '}Drag to look. The run clock starts when you enter the maze.
                  <span className="mt-1 block text-[10px] text-[#b9b4a8] sm:text-[11px]">
                    F Fullscreen ON/OFF · P Mouse Look · Esc Exit Fullscreen · Double-click viewport also toggles Mouse Look
                  </span>
                </>
              )}
            </div>
            </div>
          )}
        </div>
      )}
      </div>
      {/* Center Reticle & Desktop Pointer Lock Guidance */}
      <div className="relative z-10 flex flex-col items-center justify-center">
        {pointerLocked || touchActive ? (
          <div className="h-1.5 w-1.5 rounded-full bg-[#f4c55b]/80" aria-hidden="true" />
        ) : (
          <button
            type="button"
            onClick={onRequestPointerLock}
            className="pointer-events-auto rounded-lg border border-[#d4a037]/40 bg-[#0e1014]/88 px-4 py-2 text-xs text-[#f2ece1] hover:border-[#d4a037]"
          >
            {pointerLockFallback
              ? 'Drag or Arrow keys to look · P Mouse Look · F Fullscreen ON/OFF · Esc Exit Fullscreen'
              : 'Click or double-click to toggle mouse look · P Mouse Look · F Fullscreen ON/OFF · Esc Exit Fullscreen'}
          </button>
        )}
      </div>

      {/* Custom-Positioned Controllers Overlay (when customized in Settings) */}
      {customLayout && (
        <div className="pointer-events-none absolute inset-0 z-10">
          {(
            [
              {
                id: 'joystick' as const,
                node: joystickVisible ? (
                  <VirtualSprintJoystick
                    variant="hud"
                    paused={paused}
                    onMove={onVirtualJoystick}
                    onSprintLockChange={onTouchSprint}
                    onJump={onJump}
                  />
                ) : null,
              },
              { id: 'comms' as const, node: commsControlNode },
              { id: 'flare' as const, node: flareNode },
              { id: 'ping' as const, node: pingNode },
              { id: 'emote' as const, node: emoteNode },
              { id: 'squad' as const, node: squadNode },
            ] as const
          ).map(({ id, node }) => {
            const placement = customLayout.controls[id];
            if (!node || placement.hidden) return null;
            return (
              <div
                key={id}
                style={{
                  left: `${placement.x * 100}%`,
                  top: `${placement.y * 100}%`,
                  transform: `translate(-50%, -50%) scale(${placement.scale})`,
                }}
                className="pointer-events-auto absolute"
              >
                {node}
              </div>
            );
          })}
        </div>
      )}

      {/* Bottom Perimeter: Default Layout when not customized */}
      <div className="relative z-10 flex items-end justify-between gap-2 sm:gap-3">
        <div className="flex items-end gap-2 sm:gap-3">
          {!customLayout && joystickVisible && (
            <div
              data-tutorial="joystick"
              className="origin-bottom-left scale-[0.84] sm:scale-100 pl-8 pb-3 sm:pl-12 [@media(min-height:420px)]:pb-8 [@media(min-height:560px)]:pb-14"
            >
              <VirtualSprintJoystick
                variant="hud"
                paused={paused}
                onMove={onVirtualJoystick}
                onSprintLockChange={onTouchSprint}
                onJump={onJump}
              />
            </div>
          )}

          {!customLayout && (
            <div className="origin-bottom-left scale-[0.9] sm:scale-100">
              {commsControlNode}
            </div>
          )}
        </div>

        {/* Bottom-Right: Tools (Flare Q, Ping V) & Compact Desktop Shortcuts */}
        <div className="pointer-events-auto origin-bottom-right scale-[0.9] sm:scale-100 flex items-end gap-2">
          {!customLayout && actionButtonsNode}

          {!touchActive && showCoachHints && (
            <div className="hidden lg:flex flex-col items-end gap-0.5 rounded-md border border-white/10 bg-[#0e1014]/80 px-3 py-2 text-right font-mono-tabular text-[10px] leading-snug text-[#b9b4a8] xl:text-[11px]">
              <span className="text-[#e6dfd1]">
                F Fullscreen ON/OFF · P Mouse Look · Esc Exit Fullscreen
              </span>
              <span>Double-click viewport also toggles Mouse Look</span>
              <span className="hidden xl:inline">
                {isSolo
                  ? 'WASD Move · R/Shift Run · Space Jump · G Lantern ON/OFF · Q Flare · V Ping'
                  : 'WASD Move · R/Shift Run · Space Jump · G Lantern ON/OFF · Q Flare · V Ping · C Callouts · T Chat'}
              </span>
            </div>
          )}
          {touchActive && showCoachHints && (
            <p className="hidden lg:block rounded-md border border-white/10 bg-[#0e1014]/80 px-2.5 py-1.5 text-right text-[10px] leading-snug text-[#d2cec5]">
              Joystick Move · Drag screen Look · Jump button · Lantern button ON/OFF
            </p>
          )}
        </div>
      </div>

      {!isSolo && calloutWheelOpen && (
        <QuickCalloutWheel
          touchActive={touchActive}
          onSelectCallout={handleSelectCalloutFromWheel}
          onClose={() => {
            setCalloutWheelOpen(false);
            if (!touchActive) {
              onRequestPointerLock();
            }
          }}
        />
      )}
    </div>
  );
}
