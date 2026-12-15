export {
  sanitizeChatMessage,
  sanitizeDisplayName,
  sanitizePingLabel,
  sanitizeRoomCode,
} from '../../shared/validation.ts';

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
