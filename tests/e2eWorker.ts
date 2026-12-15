/**
 * Optional end-to-end check against a running Worker (local `npm run cf:dev` or your deployed URL).
 *   WS_URL=ws://127.0.0.1:8787/ws npx tsx tests/e2eWorker.ts
 */
import assert from 'node:assert/strict';
import { GameSocket } from '../src/multiplayer/GameSocket.ts';
import type {
  ActionAck,
  ChatMessage,
  ClientToServerEvents,
  MatchRoomSnapshot,
  ServerToClientEvents,
} from '../shared/types.ts';

const WS_URL = process.env.WS_URL ?? 'ws://127.0.0.1:8787/ws';
const HEALTH_URL = WS_URL.replace(/^ws/, 'http').replace(/\/ws$/, '/health');
type Client = GameSocket<ServerToClientEvents, ClientToServerEvents>;

async function connect(): Promise<Client> {
  const c: Client = new GameSocket<ServerToClientEvents, ClientToServerEvents>(WS_URL, { reconnectionAttempts: 0 });
  await new Promise<void>((resolve, reject) => {
    c.on('connect', resolve);
    c.on('connect_error', (e) => reject(e));
  });
  return c;
}

const health = async () => (await fetch(HEALTH_URL)).json() as Promise<{ connections: number; activeMatches: number }>;

const base = await health();
const [a, b, c] = [await connect(), await connect(), await connect()];
try {
  assert.ok(a.id && b.id && c.id && a.id !== b.id, 'each client gets its own id');

  const code = await new Promise<string>((resolve) =>
    a.emit('lobby:createPrivate', { mazeId: 'maze_001', displayName: 'Alpha', colorIndex: 0, characterId: 'clockwork-pal' }, (res) => { assert.equal(res.data!.players[0].characterId, 'clockwork-pal'); resolve(res.data!.roomCode!); }),
  );
  await Promise.all(
    [b, c].map(
      (cl, i) =>
        new Promise<void>((resolve) =>
          cl.emit('lobby:joinPrivate', { roomCode: code, displayName: `Guest${i}`, colorIndex: i + 1 }, (res) => {
            assert.equal(res.ok, true);
            resolve();
          }),
        ),
    ),
  );

  // Emotes reach everyone in the room (including the sender) with the sender's id
  const gotEmote = new Promise<{ playerId: string; kind: string }>((resolve) => b.once('emote:played', resolve));
  a.emit('emote:send', { kind: 'cheer' });
  const emote = await gotEmote;
  assert.equal(emote.kind, 'cheer');
  assert.equal(emote.playerId, a.id);

  const gotChat = new Promise<ChatMessage>((resolve) => b.once('chat:message', resolve));
  a.emit('chat:send', { text: 'hello from edge' }, () => undefined);
  assert.equal((await gotChat).text, 'hello from edge');

  const gotOffer = new Promise<{ fromId: string }>((resolve) => c.once('webrtc:offer', resolve));
  a.emit('webrtc:offer', { targetId: c.id!, sdp: { type: 'offer', sdp: 'x' } });
  assert.equal((await gotOffer).fromId, a.id);

  // Renames reach the shared roster, and a waiting room can be re-opened in place.
  const renamedState = new Promise<MatchRoomSnapshot>((resolve) => b.once('match:state', resolve));
  const renameAck = await new Promise<ActionAck<MatchRoomSnapshot>>((resolve) =>
    a.emit('lobby:updateIdentity', { displayName: 'AlphaTwo', colorIndex: 4 }, resolve),
  );
  assert.equal(renameAck.ok, true);
  const renamed = await renamedState;
  assert.equal(renamed.players.find((p) => p.id === a.id)?.displayName, 'AlphaTwo');
  assert.equal(renamed.players.find((p) => p.id === a.id)?.colorIndex, 4);

  const waitingState = new Promise<MatchRoomSnapshot>((resolve) => c.once('match:state', resolve));
  const roomAck = await new Promise<ActionAck>((resolve) => b.emit('lobby:returnToRoom', resolve));
  assert.equal(roomAck.ok, true);
  const waiting = await waitingState;
  assert.equal(waiting.status, 'waiting');
  assert.equal(waiting.roomCode, code);
  assert.equal(waiting.players.length, 3);

  const mid = await health();
  assert.equal(mid.connections - base.connections, 3);
  assert.ok(mid.activeMatches >= 1);

  a.disconnect();
  b.disconnect();
  c.disconnect();
  await new Promise((r) => setTimeout(r, 300));
  const end = await health();
  assert.equal(end.connections, base.connections, 'server cleans up closed connections');
  // Maze Royale: 7 players fit, an 8th is refused
  const racers: Client[] = [];
  const host = await connect();
  racers.push(host);
  const royaleCode = await new Promise<string>((resolve) =>
    host.emit(
      'lobby:createPrivate',
      { mazeId: 'maze_002', displayName: 'RoyaleHost', colorIndex: 0, rules: { royale: true } },
      (res) => {
        assert.equal(res.data!.maxPlayers, 7);
        resolve(res.data!.roomCode!);
      },
    ),
  );
  for (let i = 1; i < 7; i++) {
    const g = await connect();
    racers.push(g);
    await new Promise<void>((resolve) =>
      g.emit('lobby:joinPrivate', { roomCode: royaleCode, displayName: `Racer${i}`, colorIndex: i }, (res) => {
        assert.equal(res.ok, true, `racer ${i} joins`);
        resolve();
      }),
    );
  }
  const extra = await connect();
  racers.push(extra);
  const refused = await new Promise<{ ok: boolean; code?: string }>((resolve) =>
    extra.emit('lobby:joinPrivate', { roomCode: royaleCode, displayName: 'Late', colorIndex: 7 }, (res) => resolve(res)),
  );
  assert.equal(refused.ok, false);
  assert.equal(refused.code, 'ROOM_FULL');
  racers.forEach((r) => r.disconnect());

  console.log('PASS: Worker end-to-end: connect, private squad, chat relay, WebRTC relay, rename sync, room reset, 7-player Royale room, cleanup');
  process.exit(0);
} catch (err) {
  console.error('FAIL:', err);
  process.exit(1);
}
