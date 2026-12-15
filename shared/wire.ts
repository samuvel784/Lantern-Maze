/**
 * Tiny WebSocket wire protocol shared by the browser client, the Node dev server
 * and the Cloudflare Durable Object. One JSON object per WebSocket text message.
 */
export const WIRE_MAX_FRAME_CHARS = 100_000;
export const WIRE_HELLO = '__hello';
export const WIRE_PING = '__ping';
export const WIRE_PONG = '__pong';

/** Client -> server. `i` is present when the client expects an acknowledgement. */
export interface WireClientFrame {
  e: string;
  a: unknown[];
  i?: number;
}

/** Server -> client: either an event (`e`) or an acknowledgement (`i`). */
export type WireServerFrame = { e: string; a: unknown[] } | { i: number; a: unknown[] };
