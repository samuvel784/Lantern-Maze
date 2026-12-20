export {
  sanitizeChatMessage,
  sanitizeDisplayName,
  sanitizePingLabel,
  sanitizeProfileId,
  sanitizeRoomCode,
} from '../../shared/validation.ts';

const MAX_SDP_CHARS = 12_000;
const MAX_ICE_CANDIDATE_CHARS = 1_000;
const VALID_SDP_TYPES = new Set(['offer', 'answer', 'pranswer', 'rollback']);
export type SafeSdpType = 'offer' | 'answer' | 'pranswer' | 'rollback';

export interface SafeSessionDescription {
  type: SafeSdpType;
  sdp: string;
}

/** Whitelists the small WebRTC offer/answer payload so it cannot carry arbitrary blobs. */
export function sanitizeSessionDescription(raw: unknown): SafeSessionDescription | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as { type?: unknown; sdp?: unknown };
  if (typeof value.type !== 'string' || !VALID_SDP_TYPES.has(value.type)) return null;
  if (
    typeof value.sdp !== 'string' ||
    value.sdp.length === 0 ||
    value.sdp.length > MAX_SDP_CHARS
  ) {
    return null;
  }
  return { type: value.type as SafeSdpType, sdp: value.sdp };
}

export interface SafeIceCandidate {
  candidate: string;
  sdpMid?: string;
  sdpMLineIndex?: number;
  usernameFragment?: string;
}

/** Whitelists an ICE candidate and caps every field a modified client can send. */
export function sanitizeIceCandidate(raw: unknown): SafeIceCandidate | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  if (typeof value.candidate !== 'string' || value.candidate.length > MAX_ICE_CANDIDATE_CHARS) {
    return null;
  }
  const out: SafeIceCandidate = { candidate: value.candidate };
  if (typeof value.sdpMid === 'string' && value.sdpMid.length <= 64) {
    out.sdpMid = value.sdpMid;
  }
  if (
    typeof value.sdpMLineIndex === 'number' &&
    Number.isInteger(value.sdpMLineIndex) &&
    value.sdpMLineIndex >= 0 &&
    value.sdpMLineIndex <= 255
  ) {
    out.sdpMLineIndex = value.sdpMLineIndex;
  }
  if (typeof value.usernameFragment === 'string' && value.usernameFragment.length <= 256) {
    out.usernameFragment = value.usernameFragment;
  }
  return out;
}

export class SlidingWindowRateLimiter {
  private readonly timestamps = new Map<string, number[]>();

  constructor(
    private readonly maxEvents: number,
    private readonly windowMs: number,
  ) {}

  allow(key: string, now: number = Date.now()): boolean {
    const list = this.timestamps.get(key) ?? [];
    const cutoff = now - this.windowMs;
    const recent = list.filter((t) => t > cutoff);
    if (recent.length >= this.maxEvents) {
      this.timestamps.set(key, recent);
      return false;
    }
    recent.push(now);
    this.timestamps.set(key, recent);
    return true;
  }

  clear(key: string): void {
    this.timestamps.delete(key);
  }
}
