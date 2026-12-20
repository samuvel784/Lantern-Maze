import type {
  ActionAck,
  PlayerReportReceipt,
  PlayerReportRecord,
  PlayerReportStatus,
} from '../../shared/types.ts';
import { sanitizeProfileId, stripInvisibleText } from '../../shared/validation.ts';

/** Reports are kept for 30 days, then deleted the next time the queue is touched. */
export const REPORT_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
/** Hard cap so a free-plan Durable Object can never grow without bound. */
export const MAX_STORED_REPORTS = 200;
export const MAX_REPORT_REASON_LENGTH = 300;
export const MAX_MODERATOR_NOTE_LENGTH = 500;
export const REPORT_STATUSES: readonly PlayerReportStatus[] = [
  'open',
  'reviewed',
  'actioned',
  'dismissed',
];

const REPORT_KEY_PREFIX = 'report:';
const REPORT_ID_PATTERN = /^rep_[0-9a-f-]{36}$/i;

/** Small storage seam: in-memory for tests/local dev, Durable Object storage in production. */
export interface ReportStorageAdapter {
  get<T>(key: string): Promise<T | undefined>;
  put<T>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<boolean>;
  list<T>(prefix: string): Promise<Array<{ key: string; value: T }>>;
}

export class InMemoryReportStorage implements ReportStorageAdapter {
  private readonly entries = new Map<string, unknown>();

  async get<T>(key: string): Promise<T | undefined> {
    const value = this.entries.get(key);
    return value === undefined ? undefined : (structuredClone(value) as T);
  }

  async put<T>(key: string, value: T): Promise<void> {
    this.entries.set(key, structuredClone(value));
  }

  async delete(key: string): Promise<boolean> {
    return this.entries.delete(key);
  }

  async list<T>(prefix: string): Promise<Array<{ key: string; value: T }>> {
    const out: Array<{ key: string; value: T }> = [];
    for (const [key, value] of this.entries) {
      if (key.startsWith(prefix)) out.push({ key, value: structuredClone(value) as T });
    }
    return out;
  }
}

export function isPlayerReportStatus(raw: unknown): raw is PlayerReportStatus {
  return typeof raw === 'string' && (REPORT_STATUSES as readonly string[]).includes(raw);
}

export function sanitizeReportReason(raw: unknown): {
  valid: boolean;
  value: string;
  error?: string;
} {
  if (raw === undefined || raw === null) return { valid: true, value: '' };
  if (typeof raw !== 'string') {
    return { valid: false, value: '', error: 'Report details must be text.' };
  }
  // Keep the reporter's wording intact for moderators, but remove controls,
  // invisible characters and angle brackets, and cap the size.
  const cleaned = stripInvisibleText(raw)
    .replace(/[<>]/g, ' ')
    .normalize('NFKC')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_REPORT_REASON_LENGTH);
  return { valid: true, value: cleaned };
}

export function sanitizeModeratorNote(raw: unknown): {
  valid: boolean;
  value: string;
  error?: string;
} {
  if (raw === undefined || raw === null) return { valid: true, value: '' };
  if (typeof raw !== 'string') {
    return { valid: false, value: '', error: 'Moderator note must be text.' };
  }
  const cleaned = stripInvisibleText(raw)
    .replace(/[<>]/g, ' ')
    .normalize('NFKC')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_MODERATOR_NOTE_LENGTH);
  return { valid: true, value: cleaned };
}

function cloneRecord(record: PlayerReportRecord): PlayerReportRecord {
  return {
    ...record,
    reporter: { ...record.reporter },
    target: { ...record.target },
  };
}

function looksLikeStoredReport(value: unknown): value is PlayerReportRecord {
  if (!value || typeof value !== 'object') return false;
  const rec = value as Partial<PlayerReportRecord>;
  return (
    typeof rec.id === 'string' &&
    typeof rec.createdAt === 'number' &&
    typeof rec.expiresAt === 'number' &&
    typeof rec.matchId === 'string' &&
    Boolean(rec.reporter && typeof rec.reporter === 'object') &&
    Boolean(rec.target && typeof rec.target === 'object') &&
    isPlayerReportStatus(rec.status)
  );
}

export interface CreateReportInput {
  matchId: string;
  roomCode?: string;
  reason?: unknown;
  reporter: { profileId?: string; displayName: string };
  target: { profileId?: string; displayName: string };
}

export interface UpdateReportInput {
  status?: unknown;
  moderatorNote?: unknown;
}

export interface ListReportsOptions {
  status?: unknown;
  limit?: unknown;
}

export class ReportService {
  constructor(
    private readonly storage: ReportStorageAdapter,
    private readonly now: () => number = Date.now,
  ) {}

  private keyFor(id: string): string {
    return `${REPORT_KEY_PREFIX}${id}`;
  }

  private async loadActiveReports(now: number): Promise<PlayerReportRecord[]> {
    const entries = await this.storage.list<PlayerReportRecord>(REPORT_KEY_PREFIX);
    const active: PlayerReportRecord[] = [];
    for (const entry of entries) {
      if (!looksLikeStoredReport(entry.value) || entry.value.expiresAt <= now) {
        await this.storage.delete(entry.key);
        continue;
      }
      active.push(entry.value);
    }
    return active;
  }

  /** Deletes expired/corrupt records. Returns how many entries were removed. */
  async pruneExpired(now: number = this.now()): Promise<number> {
    const entries = await this.storage.list<PlayerReportRecord>(REPORT_KEY_PREFIX);
    let removed = 0;
    for (const entry of entries) {
      if (!looksLikeStoredReport(entry.value) || entry.value.expiresAt <= now) {
        if (await this.storage.delete(entry.key)) removed += 1;
      }
    }
    return removed;
  }

  async createReport(input: CreateReportInput): Promise<ActionAck<PlayerReportReceipt>> {
    if (!input || typeof input.matchId !== 'string' || !input.matchId) {
      return { ok: false, error: 'Report context is missing.', code: 'BAD_PAYLOAD' };
    }
    const reason = sanitizeReportReason(input.reason);
    if (!reason.valid) {
      return { ok: false, error: reason.error, code: 'INVALID_REPORT' };
    }

    const now = this.now();
    const active = await this.loadActiveReports(now);

    // Keep the queue bounded: if it is full, drop the oldest report(s) first.
    if (active.length >= MAX_STORED_REPORTS) {
      active.sort((a, b) => a.createdAt - b.createdAt);
      while (active.length >= MAX_STORED_REPORTS) {
        const oldest = active.shift();
        if (!oldest) break;
        await this.storage.delete(this.keyFor(oldest.id));
      }
    }

    const id = `rep_${crypto.randomUUID()}`;
    const record: PlayerReportRecord = {
      id,
      createdAt: now,
      updatedAt: now,
      expiresAt: now + REPORT_RETENTION_MS,
      status: 'open',
      reason: reason.value,
      matchId: input.matchId,
      roomCode: input.roomCode,
      reporter: {
        profileId: sanitizeProfileId(input.reporter?.profileId),
        displayName: String(input.reporter?.displayName ?? 'Unknown explorer').slice(0, 24),
      },
      target: {
        profileId: sanitizeProfileId(input.target?.profileId),
        displayName: String(input.target?.displayName ?? 'Unknown explorer').slice(0, 24),
      },
    };
    await this.storage.put(this.keyFor(id), record);

    return {
      ok: true,
      data: { reportId: id, createdAt: record.createdAt, expiresAt: record.expiresAt },
    };
  }

  async listReports(
    options: ListReportsOptions = {},
  ): Promise<ActionAck<PlayerReportRecord[]>> {
    const status = options.status;
    if (status !== undefined && status !== '' && status !== 'all') {
      if (!isPlayerReportStatus(status)) {
        return {
          ok: false,
          error: 'Status must be open, reviewed, actioned or dismissed.',
          code: 'INVALID_STATUS',
        };
      }
    }
    const rawLimit =
      typeof options.limit === 'string' ? Number(options.limit) : options.limit;
    const limit =
      typeof rawLimit === 'number' && Number.isInteger(rawLimit) && rawLimit > 0
        ? Math.min(rawLimit, MAX_STORED_REPORTS)
        : 50;

    const active = await this.loadActiveReports(this.now());
    let filtered = active.sort((a, b) => b.createdAt - a.createdAt);
    if (isPlayerReportStatus(status)) {
      filtered = filtered.filter((r) => r.status === status);
    }
    return { ok: true, data: filtered.slice(0, limit).map(cloneRecord) };
  }

  async getReport(id: string): Promise<PlayerReportRecord | null> {
    if (typeof id !== 'string' || !REPORT_ID_PATTERN.test(id)) return null;
    const key = this.keyFor(id);
    const record = await this.storage.get<PlayerReportRecord>(key);
    if (!record || !looksLikeStoredReport(record)) return null;
    if (record.expiresAt <= this.now()) {
      await this.storage.delete(key);
      return null;
    }
    return cloneRecord(record);
  }

  async updateReport(
    id: string,
    input: UpdateReportInput,
  ): Promise<ActionAck<PlayerReportRecord>> {
    if (typeof id !== 'string' || !REPORT_ID_PATTERN.test(id)) {
      return { ok: false, error: 'Report not found.', code: 'NOT_FOUND' };
    }
    const key = this.keyFor(id);
    const existing = await this.storage.get<PlayerReportRecord>(key);
    if (!existing || !looksLikeStoredReport(existing) || existing.expiresAt <= this.now()) {
      if (existing) await this.storage.delete(key);
      return { ok: false, error: 'Report not found.', code: 'NOT_FOUND' };
    }
    if (!isPlayerReportStatus(input?.status)) {
      return {
        ok: false,
        error: 'Status must be open, reviewed, actioned or dismissed.',
        code: 'INVALID_STATUS',
      };
    }

    let moderatorNote = existing.moderatorNote;
    if (input.moderatorNote !== undefined) {
      const note = sanitizeModeratorNote(input.moderatorNote);
      if (!note.valid) {
        return { ok: false, error: note.error, code: 'INVALID_NOTE' };
      }
      moderatorNote = note.value || undefined;
    }

    const now = this.now();
    const updated: PlayerReportRecord = {
      ...existing,
      status: input.status,
      moderatorNote,
      updatedAt: now,
      reviewedAt: input.status === 'open' ? undefined : existing.reviewedAt ?? now,
    };
    await this.storage.put(key, updated);
    return { ok: true, data: cloneRecord(updated) };
  }

  async deleteReport(id: string): Promise<boolean> {
    if (typeof id !== 'string' || !REPORT_ID_PATTERN.test(id)) return false;
    return this.storage.delete(this.keyFor(id));
  }
}
