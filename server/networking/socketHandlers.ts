import type { MiniIO, MiniSocket } from '../runtime/MiniIO.ts';
import type { ClientToServerEvents, ServerToClientEvents } from '../../shared/types.ts';
import { MatchManager } from '../matches/MatchManager.ts';
import {
  InMemoryReportStorage,
  ReportService,
} from '../moderation/ReportStore.ts';
import {
  SlidingWindowRateLimiter,
  sanitizeIceCandidate,
  sanitizeSessionDescription,
} from '../validation/inputValidation.ts';
import { isEmoteKind } from '../../shared/characters.ts';

type TypedIO = MiniIO<ClientToServerEvents, ServerToClientEvents>;
type TypedSocket = MiniSocket<ClientToServerEvents, ServerToClientEvents>;

export function registerSocketHandlers(
  io: TypedIO,
  matchManager: MatchManager,
  reportService: ReportService = new ReportService(new InMemoryReportStorage()),
): void {
  const chatLimiter = new SlidingWindowRateLimiter(6, 5000);
  const calloutLimiter = new SlidingWindowRateLimiter(6, 5000);
  const emoteLimiter = new SlidingWindowRateLimiter(4, 6000);
  const lobbyLimiter = new SlidingWindowRateLimiter(16, 10000);
  const moveLimiter = new SlidingWindowRateLimiter(60, 1000);
  const signalLimiter = new SlidingWindowRateLimiter(80, 5000);
  const voiceLimiter = new SlidingWindowRateLimiter(4, 1000);
  const reportLimiter = new SlidingWindowRateLimiter(4, 60_000);

  // Abuse limits are keyed by client address, not by socket id: a reconnect
  // gets a fresh socket id and must not reset the budget.
  const rateKey = (socket: TypedSocket): string => socket.ip || socket.id;

  // Per-IP join guessing guard: failures are counted per address, not per socket,
  // so reconnecting cannot reset the budget.
  const JOIN_FAILURE_WINDOW_MS = 60_000;
  const MAX_JOIN_FAILURES = 10;
  const JOIN_LOCKOUT_MS = 5 * 60_000;
  const joinFailures = new Map<
    string,
    { windowStart: number; count: number; blockedUntil: number }
  >();

  function joinLockActive(ip: string, now: number): boolean {
    if (!ip) return false;
    const entry = joinFailures.get(ip);
    return Boolean(entry && entry.blockedUntil > now);
  }

  function noteJoinFailure(ip: string, now: number): void {
    if (!ip) return;
    if (joinFailures.size > 5_000) {
      for (const [key, entry] of joinFailures) {
        if (entry.blockedUntil <= now && now - entry.windowStart >= JOIN_FAILURE_WINDOW_MS) {
          joinFailures.delete(key);
        }
      }
    }
    let entry = joinFailures.get(ip);
    if (!entry || now - entry.windowStart >= JOIN_FAILURE_WINDOW_MS) {
      entry = { windowStart: now, count: 0, blockedUntil: 0 };
      joinFailures.set(ip, entry);
    }
    entry.count += 1;
    if (entry.count >= MAX_JOIN_FAILURES) {
      entry.blockedUntil = now + JOIN_LOCKOUT_MS;
      entry.count = 0;
      entry.windowStart = now;
    }
  }

  function clearJoinFailures(ip: string): void {
    if (ip) joinFailures.delete(ip);
  }

  function leaveCurrentRoom(socket: TypedSocket): void {
    const prevMatchId = matchManager.getMatchIdForPlayer(socket.id);
    const prevSnapshot = prevMatchId ? matchManager.getMatchSnapshot(prevMatchId) : undefined;
    const leavingName = prevSnapshot?.players.find((p) => p.id === socket.id)?.displayName;
    if (prevMatchId) {
      socket.leave(prevMatchId);
    }
    const result = matchManager.leaveMatch(socket.id);
    if (result && !result.cleanedUp && result.snapshot) {
      if (leavingName) {
        io.to(result.matchId).emit('lobby:notice', {
          matchId: result.matchId,
          text: `${leavingName} left the room`,
        });
      }
      io.to(result.matchId).emit('match:state', result.snapshot);
      if (result.victorySnapshot) {
        io.to(result.matchId).emit('match:victory', result.victorySnapshot);
      }
    }
  }

  // Maze Royale: end races whose finish window ran out (checked about once a second while anyone is connected).
  io.setTickHandler(() => {
    for (const snapshot of matchManager.expireFinishDeadlines()) {
      io.to(snapshot.matchId).emit('match:victory', snapshot);
    }
    for (const snapshot of matchManager.expireAutoReturns()) {
      io.to(snapshot.matchId).emit('match:state', snapshot);
    }
  });

  io.on('connection', (socket: TypedSocket) => {
    socket.on('lobby:createPrivate', (payload, ack) => {
      if (!lobbyLimiter.allow(rateKey(socket))) {
        ack?.({ ok: false, error: 'Too many room requests. Please wait.', code: 'RATE_LIMITED' });
        return;
      }
      if (!payload || typeof payload.mazeId !== 'string' || typeof payload.displayName !== 'string') {
        ack?.({ ok: false, error: 'Invalid room creation request.', code: 'BAD_PAYLOAD' });
        return;
      }

      leaveCurrentRoom(socket);
      const res = matchManager.createPrivateMatch(
        socket.id,
        payload.mazeId,
        payload.displayName,
        payload.colorIndex,
        payload.proceduralParams,
        payload.rules,
        payload.characterId,
        payload.clientSessionId,
        socket.ip,
        payload.profileId,
      );
      if (res.ok && res.data) {
        socket.join(res.data.matchId);
        io.to(res.data.matchId).emit('match:state', res.data);
      }
      ack?.(res);
    });

    socket.on('lobby:joinPrivate', (payload, ack) => {
      if (!lobbyLimiter.allow(rateKey(socket))) {
        ack?.({ ok: false, error: 'Too many join attempts. Please wait.', code: 'RATE_LIMITED' });
        return;
      }
      if (!payload || typeof payload.roomCode !== 'string' || typeof payload.displayName !== 'string') {
        ack?.({ ok: false, error: 'Invalid join request.', code: 'BAD_PAYLOAD' });
        return;
      }
      if (joinLockActive(socket.ip, Date.now())) {
        ack?.({
          ok: false,
          error: 'Too many failed room codes. Please wait a few minutes and try again.',
          code: 'RATE_LIMITED',
        });
        return;
      }

      const prevMatchId = matchManager.getMatchIdForPlayer(socket.id);
      const prevSnap =
        prevMatchId ? matchManager.getMatchSnapshot(prevMatchId) : undefined;
      const prevName = prevSnap?.players.find((p) => p.id === socket.id)?.displayName;
      const res = matchManager.joinPrivateMatch(
        socket.id,
        payload.roomCode,
        payload.displayName,
        payload.colorIndex,
        payload.characterId,
        payload.clientSessionId,
        payload.profileId,
      );
      if (res.ok) {
        clearJoinFailures(socket.ip);
      } else if (res.code === 'ROOM_NOT_FOUND' || res.code === 'INVALID_CODE') {
        noteJoinFailure(socket.ip, Date.now());
      }
      if (res.ok && res.data) {
        if (prevMatchId && prevMatchId !== res.data.matchId) {
          socket.leave(prevMatchId);
          const postSnap = matchManager.getMatchSnapshot(prevMatchId);
          if (prevName && postSnap) {
            io.to(prevMatchId).emit('lobby:notice', {
              matchId: prevMatchId,
              text: `${prevName} left the room`,
            });
          }
          if (postSnap) {
            io.to(prevMatchId).emit('match:state', postSnap);
          }
        }
        socket.join(res.data.matchId);
        io.to(res.data.matchId).emit('match:state', res.data);
      }
      ack?.(res);
    });

    socket.on('lobby:rejoin', (payload, ack) => {
      if (!lobbyLimiter.allow(rateKey(socket))) {
        ack?.({ ok: false, error: 'Too many requests. Please wait.', code: 'RATE_LIMITED' });
        return;
      }
      if (
        !payload ||
        typeof payload.roomCode !== 'string' ||
        typeof payload.clientSessionId !== 'string'
      ) {
        ack?.({ ok: false, error: 'Invalid reconnect request.', code: 'BAD_PAYLOAD' });
        return;
      }
      if (joinLockActive(socket.ip, Date.now())) {
        ack?.({
          ok: false,
          error: 'Too many failed room codes. Please wait a few minutes and try again.',
          code: 'RATE_LIMITED',
        });
        return;
      }

      const prevMatchId = matchManager.getMatchIdForPlayer(socket.id);
      const prevSnap =
        prevMatchId ? matchManager.getMatchSnapshot(prevMatchId) : undefined;
      const prevName = prevSnap?.players.find((p) => p.id === socket.id)?.displayName;
      const res = matchManager.rejoinMatch(
        socket.id,
        payload.roomCode,
        payload.clientSessionId,
      );
      if (res.ok && res.data) {
        const matchId = res.data.matchId;
        if (prevMatchId && prevMatchId !== matchId) {
          socket.leave(prevMatchId);
          const postSnap = matchManager.getMatchSnapshot(prevMatchId);
          if (prevName && postSnap) {
            io.to(prevMatchId).emit('lobby:notice', {
              matchId: prevMatchId,
              text: `${prevName} left the room`,
            });
          }
          if (postSnap) {
            io.to(prevMatchId).emit('match:state', postSnap);
          }
        }
        socket.join(matchId);
        io.to(matchId).emit('match:state', res.data);
        if (res.data.status === 'playing') {
          socket.emit('match:started', res.data);
        } else if (res.data.status === 'completed') {
          socket.emit('match:victory', res.data);
        }
      }
      ack?.(res);
    });

    socket.on('lobby:selectMaze', (payload, ack) => {
      if (!lobbyLimiter.allow(rateKey(socket))) {
        ack?.({ ok: false, error: 'Too many requests. Please wait.', code: 'RATE_LIMITED' });
        return;
      }
      if (!payload || typeof payload.mazeId !== 'string') {
        ack?.({ ok: false, error: 'Invalid maze selection.', code: 'BAD_PAYLOAD' });
        return;
      }
      const res = matchManager.selectLobbyMaze(
        socket.id,
        payload.mazeId,
        payload.proceduralParams,
      );
      if (res.ok && res.data) {
        io.to(res.data.matchId).emit('match:state', res.data);
      }
      ack?.(res);
    });

    socket.on('lobby:updateConfig', (payload, ack) => {
      if (!lobbyLimiter.allow(rateKey(socket))) {
        ack?.({ ok: false, error: 'Too many requests. Please wait.', code: 'RATE_LIMITED' });
        return;
      }
      if (!payload || typeof payload !== 'object') {
        ack?.({ ok: false, error: 'Invalid configuration update.', code: 'BAD_PAYLOAD' });
        return;
      }
      const res = matchManager.updateLobbyConfig(socket.id, payload);
      if (res.ok && res.data) {
        io.to(res.data.matchId).emit('match:state', res.data);
      }
      ack?.(res);
    });

    socket.on('lobby:setReady', (payload, ack) => {
      if (!lobbyLimiter.allow(rateKey(socket))) {
        ack?.({ ok: false, error: 'Too many requests. Please wait.', code: 'RATE_LIMITED' });
        return;
      }
      const res = matchManager.setReady(socket.id, Boolean(payload?.ready));
      if (res.ok && res.data) {
        io.to(res.data.matchId).emit('match:state', res.data);
      }
      ack?.({ ok: res.ok, error: res.error, code: res.code });
    });

    socket.on('lobby:startMatch', (ack) => {
      if (!lobbyLimiter.allow(rateKey(socket))) {
        ack?.({ ok: false, error: 'Too many requests. Please wait.', code: 'RATE_LIMITED' });
        return;
      }
      const res = matchManager.startMatch(socket.id);
      if (res.ok && res.data) {
        io.to(res.data.matchId).emit('match:started', res.data);
      }
      ack?.({ ok: res.ok, error: res.error, code: res.code });
    });

    socket.on('lobby:rematch', (ack) => {
      if (!lobbyLimiter.allow(rateKey(socket))) {
        ack?.({ ok: false, error: 'Too many requests. Please wait.', code: 'RATE_LIMITED' });
        return;
      }
      const res = matchManager.rematch(socket.id);
      if (res.ok && res.data) {
        io.to(res.data.matchId).emit('match:started', res.data);
      }
      ack?.({ ok: res.ok, error: res.error, code: res.code });
    });

    socket.on('lobby:returnToRoom', (ack) => {
      if (!lobbyLimiter.allow(rateKey(socket))) {
        ack?.({ ok: false, error: 'Too many requests. Please wait.', code: 'RATE_LIMITED' });
        return;
      }
      const res = matchManager.returnToRoom(socket.id);
      if (res.ok && res.data) {
        io.to(res.data.matchId).emit('match:state', res.data);
      }
      ack?.({ ok: res.ok, error: res.error, code: res.code });
    });

    socket.on('lobby:updateIdentity', (payload, ack) => {
      if (!lobbyLimiter.allow(rateKey(socket))) {
        ack?.({ ok: false, error: 'Too many requests. Please wait.', code: 'RATE_LIMITED' });
        return;
      }
      if (!payload || typeof payload !== 'object') {
        ack?.({ ok: false, error: 'Invalid identity update.', code: 'BAD_PAYLOAD' });
        return;
      }
      const res = matchManager.updatePlayerIdentity(socket.id, payload);
      if (res.ok && res.data) {
        io.to(res.data.matchId).emit('match:state', res.data);
      }
      ack?.({ ok: res.ok, error: res.error, code: res.code });
    });

    socket.on('lobby:kickPlayer', (payload, ack) => {
      if (!lobbyLimiter.allow(rateKey(socket))) {
        ack?.({ ok: false, error: 'Too many requests. Please wait.', code: 'RATE_LIMITED' });
        return;
      }
      if (!payload || typeof payload.targetPlayerId !== 'string') {
        ack?.({ ok: false, error: 'Invalid kick request.', code: 'BAD_PAYLOAD' });
        return;
      }
      const res = matchManager.kickPlayer(socket.id, payload.targetPlayerId);
      if (!res.ok || !res.data) {
        ack?.({ ok: false, error: res.error, code: res.code });
        return;
      }

      const kickedSocket = io.sockets.sockets.get(res.data.kickedPlayerId);
      if (kickedSocket) {
        kickedSocket.leave(res.data.matchId);
        kickedSocket.emit('lobby:kicked', {
          matchId: res.data.matchId,
          reason: 'You were removed from the squad by the host.',
        });
      }

      io.to(res.data.matchId).emit('lobby:notice', {
        matchId: res.data.matchId,
        text: `${res.data.hostName} kicked ${res.data.kickedPlayerName}`,
      });
      io.to(res.data.matchId).emit('match:state', res.data.snapshot);
      if (res.data.victorySnapshot) {
        io.to(res.data.matchId).emit('match:victory', res.data.victorySnapshot);
      }
      ack?.({ ok: true, data: res.data.snapshot });
    });

    socket.on('lobby:leaveMatch', (ack) => {
      leaveCurrentRoom(socket);
      ack?.({ ok: true });
    });

    socket.on('player:move', (payload) => {
      if (!moveLimiter.allow(rateKey(socket))) return;
      if (!payload || typeof payload !== 'object') return;

      const update = matchManager.updatePlayerMovement(socket.id, payload);
      if (!update) return;

      socket.to(update.matchId).emit('match:playerMoved', {
        playerId: update.player.id,
        position: update.player.position,
        yaw: update.player.yaw,
        pitch: update.player.pitch,
        moving: update.player.moving,
        sprinting: update.player.sprinting,
      });

      if (update.worldState) {
        io.to(update.matchId).emit('match:worldState', update.worldState);
      }

      if (update.playerExited) {
        io.to(update.matchId).emit('match:playerExited', update.playerExited);
      }

      if (update.updatedSnapshot) {
        io.to(update.matchId).emit('match:state', update.updatedSnapshot);
      }

      if (update.victorySnapshot) {
        io.to(update.matchId).emit('match:victory', update.victorySnapshot);
      }
    });

    socket.on('world:placeMarker', (payload, ack) => {
      if (!calloutLimiter.allow(rateKey(socket))) {
        ack?.({ ok: false, error: 'Marker cooldown active.', code: 'RATE_LIMITED' });
        return;
      }
      const res = matchManager.placeTrailMarker(
        socket.id,
        payload?.kind ?? 'flare',
        payload?.position,
        payload?.normal,
      );
      if (res.ok && res.data) {
        io.to(res.data.matchId).emit('match:markerPlaced', res.data.marker);
        io.to(res.data.matchId).emit('match:worldState', res.data.worldState);
        ack?.({ ok: true, data: res.data.marker });
      } else {
        ack?.({ ok: false, error: res.error, code: res.code });
      }
    });

    socket.on('world:sendPing', (payload, ack) => {
      if (!calloutLimiter.allow(rateKey(socket))) {
        ack?.({ ok: false, error: 'Ping cooldown active.', code: 'RATE_LIMITED' });
        return;
      }
      const res = matchManager.sendWorldPing(socket.id, payload);
      if (res.ok && res.data) {
        io.to(res.data.matchId).emit('match:ping', res.data.ping);
        ack?.({ ok: true, data: res.data.ping });
      } else {
        ack?.({ ok: false, error: res.error, code: res.code });
      }
    });

    socket.on('world:activateSwitch', (payload, ack) => {
      if (!calloutLimiter.allow(rateKey(socket))) {
        ack?.({ ok: false, error: 'Please wait a moment.', code: 'RATE_LIMITED' });
        return;
      }
      const res = matchManager.activateSwitch(socket.id, payload?.switchId);
      if (res.ok && res.data) {
        io.to(res.data.matchId).emit('match:worldState', res.data.worldState);
        ack?.({ ok: true, data: res.data.worldState });
      } else {
        ack?.({ ok: false, error: res.error, code: res.code });
      }
    });

    socket.on('chat:send', (payload, ack) => {
      if (!chatLimiter.allow(rateKey(socket))) {
        ack?.({ ok: false, error: 'You are sending messages too quickly.', code: 'RATE_LIMITED' });
        return;
      }
      const res = matchManager.createChatMessage(socket.id, payload?.text);
      if (res.ok && res.data) {
        io.to(res.data.matchId).emit('chat:message', res.data);
      }
      ack?.(res);
    });

    socket.on('emote:send', (payload) => {
      if (!emoteLimiter.allow(rateKey(socket))) return;
      if (!payload || !isEmoteKind(payload.kind)) return;
      const matchId = matchManager.getMatchIdForPlayer(socket.id);
      if (matchId) io.to(matchId).emit('emote:played', { playerId: socket.id, kind: payload.kind });
    });

    socket.on('callout:send', (payload, ack) => {
      if (!calloutLimiter.allow(rateKey(socket))) {
        ack?.({ ok: false, error: 'Callout cooldown active.', code: 'RATE_LIMITED' });
        return;
      }
      const res = matchManager.createQuickCallout(socket.id, payload?.calloutId);
      if (res.ok && res.data) {
        io.to(res.data.matchId).emit('match:callout', res.data);
      }
      ack?.(res);
    });

    socket.on('moderation:reportPlayer', (payload, ack) => {
      if (!reportLimiter.allow(rateKey(socket))) {
        ack?.({
          ok: false,
          error: 'Too many reports. Please wait a minute before reporting again.',
          code: 'RATE_LIMITED',
        });
        return;
      }
      if (!payload || typeof payload !== 'object' || typeof payload.targetPlayerId !== 'string') {
        ack?.({ ok: false, error: 'Invalid report request.', code: 'BAD_PAYLOAD' });
        return;
      }
      const context = matchManager.getReportContext(socket.id, payload.targetPlayerId);
      if (!context.ok || !context.data) {
        ack?.({ ok: false, error: context.error, code: context.code });
        return;
      }
      void reportService
        .createReport({
          matchId: context.data.matchId,
          roomCode: context.data.roomCode,
          reason: payload.reason,
          reporter: context.data.reporter,
          target: context.data.target,
        })
        .then((res) => ack?.(res))
        .catch(() => {
          ack?.({
            ok: false,
            error: 'Could not save the report right now. Please try again or use the contact page.',
            code: 'REPORT_FAILED',
          });
        });
    });

    socket.on('webrtc:offer', (payload) => {
      if (!signalLimiter.allow(rateKey(socket))) return;
      if (!payload || typeof payload.targetId !== 'string') return;
      const sdp = sanitizeSessionDescription(payload.sdp);
      if (!sdp) return;
      const matchId = matchManager.canRelayWebRTC(socket.id, payload.targetId);
      if (!matchId) return;
      io.to(payload.targetId).emit('webrtc:offer', {
        fromId: socket.id,
        sdp,
      });
    });

    socket.on('webrtc:answer', (payload) => {
      if (!signalLimiter.allow(rateKey(socket))) return;
      if (!payload || typeof payload.targetId !== 'string') return;
      const sdp = sanitizeSessionDescription(payload.sdp);
      if (!sdp) return;
      const matchId = matchManager.canRelayWebRTC(socket.id, payload.targetId);
      if (!matchId) return;
      io.to(payload.targetId).emit('webrtc:answer', {
        fromId: socket.id,
        sdp,
      });
    });

    socket.on('webrtc:ice', (payload) => {
      if (!signalLimiter.allow(rateKey(socket))) return;
      if (!payload || typeof payload.targetId !== 'string') return;
      const candidate = sanitizeIceCandidate(payload.candidate);
      if (!candidate) return;
      const matchId = matchManager.canRelayWebRTC(socket.id, payload.targetId);
      if (!matchId) return;
      io.to(payload.targetId).emit('webrtc:ice', {
        fromId: socket.id,
        candidate,
      });
    });

    socket.on('webrtc:voiceState', (payload) => {
      if (!voiceLimiter.allow(rateKey(socket))) return;
      const matchId = matchManager.getMatchIdForPlayer(socket.id);
      if (!matchId) return;
      socket.to(matchId).emit('webrtc:peerVoiceState', {
        playerId: socket.id,
        micEnabled: Boolean(payload?.micEnabled),
        muted: Boolean(payload?.muted),
        speakerEnabled: payload?.speakerEnabled !== false,
      });
    });

    socket.on('disconnect', () => {
      leaveCurrentRoom(socket);
    });
  });
}
