import { GameSocket } from './GameSocket.ts';
import { resolveGameServerUrl } from './serverUrl.ts';
import type {
  ActionAck,
  ChatMessage,
  ClientToServerEvents,
  MatchRoomSnapshot,
  MatchWorldState,
  MazeRuleConfig,
  ProceduralMazeParams,
  PlayerReportReceipt,
  QuickCalloutEvent,
  QuickCalloutId,
  ServerToClientEvents,
  TrailMarkerItem,
  Vec3,
  WorldPingItem,
} from '../../shared/types.ts';

export type TypedClientSocket = GameSocket<ServerToClientEvents, ClientToServerEvents>;

const CLIENT_SESSION_KEY = 'labyrinth_mp_session_v1';
const RESUME_ROOM_KEY = 'labyrinth_mp_resume_v1';

function readSessionStorage(key: string): string | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function writeSessionStorage(key: string, value: string | null): void {
  try {
    if (typeof window === 'undefined') return;
    if (value === null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, value);
  } catch {
    // Storage unavailable: rejoin simply falls back to an in-memory session id.
  }
}

let memorySessionId: string | null = null;

/** Stable per-tab id that survives refreshes, used to reclaim a squad seat. */
export function getClientSessionId(): string {
  const stored = readSessionStorage(CLIENT_SESSION_KEY);
  if (stored && /^[A-Za-z0-9_-]{8,64}$/.test(stored)) return stored;
  let next = memorySessionId;
  if (!next) {
    next =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `sess-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    memorySessionId = next;
  }
  writeSessionStorage(CLIENT_SESSION_KEY, next);
  return next;
}

interface SavedRoom {
  roomCode: string;
  clientSessionId: string;
}

function loadSavedRoom(): SavedRoom | null {
  const raw = readSessionStorage(RESUME_ROOM_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SavedRoom>;
    if (
      typeof parsed.roomCode === 'string' &&
      typeof parsed.clientSessionId === 'string' &&
      /^[A-Za-z0-9_-]{8,64}$/.test(parsed.clientSessionId)
    ) {
      return { roomCode: parsed.roomCode, clientSessionId: parsed.clientSessionId };
    }
  } catch {
    // Corrupt resume entry: drop it.
  }
  return null;
}

export interface NetworkCallbacks {
  onConnectionChange: (connected: boolean, reason?: string) => void;
  onMatchState: (snapshot: MatchRoomSnapshot) => void;
  onMatchStarted: (snapshot: MatchRoomSnapshot) => void;
  onWorldState?: (worldState: MatchWorldState) => void;
  onMarkerPlaced?: (marker: TrailMarkerItem) => void;
  onWorldPing?: (ping: WorldPingItem) => void;
  onEmote?: (payload: { playerId: string; kind: string }) => void;
  onPlayerMoved: (payload: {
    playerId: string;
    position: Vec3;
    yaw: number;
    pitch: number;
    moving: boolean;
    sprinting: boolean;
  }) => void;
  onPlayerExited: (payload: { playerId: string; displayName: string; elapsedMs: number }) => void;
  onVictory: (snapshot: MatchRoomSnapshot) => void;
  onMatchClosed?: (payload: { reason: string }) => void;
  onLobbyKicked?: (payload: { matchId: string; reason: string }) => void;
  onLobbyNotice?: (payload: { matchId: string; text: string }) => void;
  onQuickCallout?: (callout: QuickCalloutEvent) => void;
  onChatMessage: (message: ChatMessage) => void;
  onWebRTCOffer: (payload: { fromId: string; sdp: RTCSessionDescriptionInit }) => void;
  onWebRTCAnswer: (payload: { fromId: string; sdp: RTCSessionDescriptionInit }) => void;
  onWebRTCIce: (payload: { fromId: string; candidate: RTCIceCandidateInit }) => void;
  onPeerVoiceState: (payload: {
    playerId: string;
    micEnabled: boolean;
    muted: boolean;
    speakerEnabled?: boolean;
  }) => void;
}

export class NetworkClient {
  private socket: TypedClientSocket | null = null;
  private callbacks: NetworkCallbacks | null = null;

  connect(callbacks: NetworkCallbacks): TypedClientSocket {
    this.callbacks = callbacks;
    if (this.socket) {
      if (!this.socket.connected) {
        this.socket.connect();
      }
      return this.socket;
    }

    const socket: TypedClientSocket = new GameSocket<ServerToClientEvents, ClientToServerEvents>(
      resolveGameServerUrl(),
      { reconnectionAttempts: 8, reconnectionDelayMs: 800 },
    );

    socket.on('connect', () => {
      this.callbacks?.onConnectionChange(true);
      // A refresh or network blip gives us a new socket id; reclaim the squad
      // seat (waiting room, live run or victory screen) if we still have one.
      void this.tryRejoinSavedRoom();
    });

    socket.on('disconnect', (reason) => {
      this.callbacks?.onConnectionChange(false, reason);
    });

    socket.on('connect_error', (err) => {
      this.callbacks?.onConnectionChange(false, err.message || 'Unable to reach game server.');
    });

    socket.on('match:state', (snapshot) => this.callbacks?.onMatchState(snapshot));
    socket.on('match:started', (snapshot) => this.callbacks?.onMatchStarted(snapshot));
    socket.on('match:worldState', (worldState) => this.callbacks?.onWorldState?.(worldState));
    socket.on('match:markerPlaced', (marker) => this.callbacks?.onMarkerPlaced?.(marker));
    socket.on('match:ping', (ping) => this.callbacks?.onWorldPing?.(ping));
    socket.on('match:playerMoved', (payload) => this.callbacks?.onPlayerMoved(payload));
    socket.on('match:playerExited', (payload) => this.callbacks?.onPlayerExited(payload));
    socket.on('match:victory', (snapshot) => this.callbacks?.onVictory(snapshot));
    socket.on('match:closed', (payload) => {
      this.clearSavedRoom();
      this.callbacks?.onMatchClosed?.(payload);
    });
    socket.on('lobby:kicked', (payload) => {
      this.clearSavedRoom();
      this.callbacks?.onLobbyKicked?.(payload);
    });
    socket.on('lobby:notice', (payload) => this.callbacks?.onLobbyNotice?.(payload));
    socket.on('match:callout', (callout) => this.callbacks?.onQuickCallout?.(callout));
    socket.on('chat:message', (msg) => this.callbacks?.onChatMessage(msg));
    socket.on('emote:played', (p) => this.callbacks?.onEmote?.(p));
    socket.on('webrtc:offer', (p) => this.callbacks?.onWebRTCOffer(p));
    socket.on('webrtc:answer', (p) => this.callbacks?.onWebRTCAnswer(p));
    socket.on('webrtc:ice', (p) => this.callbacks?.onWebRTCIce(p));
    socket.on('webrtc:peerVoiceState', (p) => this.callbacks?.onPeerVoiceState(p));

    this.socket = socket;
    return socket;
  }

  getSocketId(): string | undefined {
    return this.socket?.id;
  }

  isConnected(): boolean {
    return Boolean(this.socket?.connected);
  }

  private saveRoom(roomCode: string | undefined): void {
    if (!roomCode) return;
    const entry: SavedRoom = { roomCode, clientSessionId: getClientSessionId() };
    writeSessionStorage(RESUME_ROOM_KEY, JSON.stringify(entry));
  }

  clearSavedRoom(): void {
    writeSessionStorage(RESUME_ROOM_KEY, null);
  }

  private async tryRejoinSavedRoom(): Promise<void> {
    const saved = loadSavedRoom();
    if (!saved) return;
    const res = await this.emitWithTimeout<MatchRoomSnapshot>((done) => {
      this.socket?.emit(
        'lobby:rejoin',
        { roomCode: saved.roomCode, clientSessionId: saved.clientSessionId },
        (reply) => done(reply ?? { ok: false, error: 'No server response.' }),
      );
    }, 6000);
    if (!res.ok) {
      if (
        res.code === 'ROOM_NOT_FOUND' ||
        res.code === 'REJOIN_FAILED' ||
        res.code === 'BANNED' ||
        res.code === 'INVALID_CODE' ||
        res.code === 'BAD_PAYLOAD'
      ) {
        this.clearSavedRoom();
      }
    }
  }

  private emitWithTimeout<T>(
    invoke: (done: (res: ActionAck<T>) => void) => void,
    timeoutMs = 8000,
    timeoutMsg = 'Server request timed out. Check your connection.',
  ): Promise<ActionAck<T>> {
    return new Promise((resolve) => {
      const socket = this.socket;
      if (!socket || !socket.connected) {
        resolve({ ok: false, error: 'Not connected to multiplayer server.', code: 'DISCONNECTED' });
        return;
      }

      let settled = false;
      const finish = (res: ActionAck<T>) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        socket.off('disconnect', onDisconnect);
        resolve(res);
      };

      const onDisconnect = () => {
        finish({ ok: false, error: 'Disconnected from multiplayer server.', code: 'DISCONNECTED' });
      };

      const timer = window.setTimeout(() => {
        finish({ ok: false, error: timeoutMsg, code: 'TIMEOUT' });
      }, timeoutMs);

      socket.once('disconnect', onDisconnect);
      invoke((res) => finish(res ?? { ok: false, error: 'No server response.' }));
    });
  }

  sendEmote(kind: string): void {
    this.socket?.emit('emote:send', { kind });
  }

  createPrivateRoom(
    mazeId: string,
    displayName: string,
    colorIndex?: number,
    proceduralParams?: ProceduralMazeParams,
    rules?: Partial<MazeRuleConfig>,
    characterId?: string,
    profileId?: string,
  ): Promise<ActionAck<MatchRoomSnapshot>> {
    const clientSessionId = getClientSessionId();
    return this.emitWithTimeout((done) => {
      this.socket?.emit(
        'lobby:createPrivate',
        {
          mazeId,
          displayName,
          colorIndex,
          characterId,
          proceduralParams,
          rules,
          clientSessionId,
          profileId,
        },
        (res) => {
          if (res?.ok && res.data?.roomCode) this.saveRoom(res.data.roomCode);
          done(res ?? { ok: false, error: 'No server response.' });
        },
      );
    });
  }

  joinPrivateRoom(
    roomCode: string,
    displayName: string,
    colorIndex?: number,
    characterId?: string,
    profileId?: string,
  ): Promise<ActionAck<MatchRoomSnapshot>> {
    const clientSessionId = getClientSessionId();
    return this.emitWithTimeout((done) => {
      this.socket?.emit(
        'lobby:joinPrivate',
        { roomCode, displayName, colorIndex, characterId, clientSessionId, profileId },
        (res) => {
          if (res?.ok && res.data?.roomCode) this.saveRoom(res.data.roomCode);
          done(res ?? { ok: false, error: 'No server response.' });
        },
      );
    });
  }

  reportPlayer(
    targetPlayerId: string,
    reason?: string,
  ): Promise<ActionAck<PlayerReportReceipt>> {
    return this.emitWithTimeout<PlayerReportReceipt>((done) => {
      this.socket?.emit(
        'moderation:reportPlayer',
        { targetPlayerId, reason },
        (res) => done(res ?? { ok: false, error: 'No server response.' }),
      );
    });
  }

  selectLobbyMaze(
    mazeId: string,
    proceduralParams?: ProceduralMazeParams | null,
  ): Promise<ActionAck<MatchRoomSnapshot>> {
    return this.emitWithTimeout((done) => {
      this.socket?.emit('lobby:selectMaze', { mazeId, proceduralParams }, done);
    });
  }

  updateLobbyConfig(payload: {
    mazeId?: string;
    proceduralParams?: ProceduralMazeParams | null;
    rules?: Partial<MazeRuleConfig>;
  }): Promise<ActionAck<MatchRoomSnapshot>> {
    return this.emitWithTimeout((done) => {
      this.socket?.emit('lobby:updateConfig', payload, done);
    });
  }

  setReady(ready: boolean): Promise<ActionAck> {
    return this.emitWithTimeout((done) => {
      this.socket?.emit('lobby:setReady', { ready }, (res) => done(res ?? { ok: true }));
    });
  }

  startMatch(): Promise<ActionAck> {
    return this.emitWithTimeout((done) => {
      this.socket?.emit('lobby:startMatch', (res) => done(res ?? { ok: true }));
    });
  }

  rematch(): Promise<ActionAck> {
    return this.emitWithTimeout((done) => {
      this.socket?.emit('lobby:rematch', (res) => done(res ?? { ok: false, error: 'No server response.' }));
    });
  }

  returnToRoom(): Promise<ActionAck> {
    return this.emitWithTimeout((done) => {
      this.socket?.emit('lobby:returnToRoom', (res) => done(res ?? { ok: false, error: 'No server response.' }));
    });
  }

  updateIdentity(
    displayName: string,
    colorIndex?: number,
    characterId?: string,
  ): Promise<ActionAck<MatchRoomSnapshot>> {
    return this.emitWithTimeout<MatchRoomSnapshot>((done) => {
      this.socket?.emit('lobby:updateIdentity', { displayName, colorIndex, characterId }, (res) =>
        done(res ?? { ok: false, error: 'No server response.' }),
      );
    });
  }

  kickPlayer(targetPlayerId: string): Promise<ActionAck<MatchRoomSnapshot>> {
    return this.emitWithTimeout((done) => {
      this.socket?.emit('lobby:kickPlayer', { targetPlayerId }, (res) =>
        done(res ?? { ok: false, error: 'No server response.' }),
      );
    });
  }

  leaveMatch(): Promise<void> {
    // Leaving on purpose must not trigger an auto-rejoin on the next connect.
    this.clearSavedRoom();
    return new Promise((resolve) => {
      const socket = this.socket;
      if (!socket || !socket.connected) {
        resolve();
        return;
      }
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        socket.off('disconnect', done);
        resolve();
      };
      const timer = window.setTimeout(done, 1500);
      socket.once('disconnect', done);
      socket.emit('lobby:leaveMatch', done);
    });
  }

  sendMove(payload: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    moving: boolean;
    sprinting: boolean;
    seq: number;
  }): void {
    if (!this.socket?.connected) return;
    this.socket.emit('player:move', payload);
  }

  placeMarker(
    kind: 'flare' | 'chalk',
    position: Vec3,
    normal: Vec3,
  ): Promise<ActionAck<TrailMarkerItem>> {
    return this.emitWithTimeout((done) => {
      this.socket?.emit('world:placeMarker', { kind, position, normal }, done);
    }, 5000);
  }

  sendWorldPing(
    position: Vec3,
    normal: Vec3,
    label: string,
    targetKind: WorldPingItem['targetKind'],
  ): Promise<ActionAck<WorldPingItem>> {
    return this.emitWithTimeout((done) => {
      this.socket?.emit('world:sendPing', { position, normal, label, targetKind }, done);
    }, 5000);
  }

  activateSwitch(switchId: string): Promise<ActionAck<MatchWorldState>> {
    return this.emitWithTimeout((done) => {
      this.socket?.emit('world:activateSwitch', { switchId }, done);
    }, 5000);
  }

  sendChat(text: string): Promise<ActionAck<ChatMessage>> {
    return this.emitWithTimeout((done) => {
      this.socket?.emit('chat:send', { text }, done);
    }, 5000);
  }

  sendQuickCallout(calloutId: QuickCalloutId): Promise<ActionAck<QuickCalloutEvent>> {
    return this.emitWithTimeout((done) => {
      this.socket?.emit('callout:send', { calloutId }, done);
    }, 5000);
  }

  sendOffer(targetId: string, sdp: RTCSessionDescriptionInit): void {
    this.socket?.emit('webrtc:offer', { targetId, sdp });
  }

  sendAnswer(targetId: string, sdp: RTCSessionDescriptionInit): void {
    this.socket?.emit('webrtc:answer', { targetId, sdp });
  }

  sendIceCandidate(targetId: string, candidate: RTCIceCandidateInit): void {
    this.socket?.emit('webrtc:ice', { targetId, candidate });
  }

  sendVoiceState(micEnabled: boolean, muted: boolean, speakerEnabled = true): void {
    this.socket?.emit('webrtc:voiceState', { micEnabled, muted, speakerEnabled });
  }

  disconnect(): void {
    this.socket?.disconnect();
    this.socket = null;
  }
}
