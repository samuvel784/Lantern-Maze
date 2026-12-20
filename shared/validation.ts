import { maskProfanity } from './profanity.ts';

/**
 * Removes invisible text controls that let a modified client spoof names or
 * reverse text (bidi overrides, zero-width characters, BOM, soft hyphen).
 */
export function stripInvisibleText(raw: string): string {
  return raw
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, '')
    .replace(/[\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF]/g, '');
}

export function sanitizeDisplayName(raw: unknown): {
  valid: boolean;
  value: string;
  error?: string;
} {
  if (typeof raw !== 'string') {
    return { valid: false, value: '', error: 'Display name must be text.' };
  }
  // Strip control characters, invisible formatting and angle brackets
  const cleaned = maskProfanity(
    stripInvisibleText(raw)
      .replace(/[<>]/g, '')
      .normalize('NFKC')
      .replace(/\s+/g, ' ')
      .trim(),
  );

  if (cleaned.length < 2) {
    return {
      valid: false,
      value: cleaned,
      error: 'Display name must be at least 2 characters.',
    };
  }
  if (cleaned.length > 18) {
    return {
      valid: false,
      value: cleaned.slice(0, 18),
      error: 'Display name cannot exceed 18 characters.',
    };
  }
  // `*` is allowed because the abuse filter masks bad words in place.
  if (!/^[\p{L}\p{N} _.*-]+$/u.test(cleaned)) {
    return {
      valid: false,
      value: cleaned,
      error: 'Display name may only contain letters, numbers, spaces, hyphens, underscores, dots, and asterisks.',
    };
  }

  return { valid: true, value: cleaned };
}

export function sanitizeChatMessage(raw: unknown): {
  valid: boolean;
  value: string;
  error?: string;
} {
  if (typeof raw !== 'string') {
    return { valid: false, value: '', error: 'Message must be text.' };
  }
  const cleaned = maskProfanity(
    stripInvisibleText(raw)
      .replace(/[<>]/g, '')
      .normalize('NFKC')
      .trim(),
  );

  if (cleaned.length === 0) {
    return { valid: false, value: '', error: 'Cannot send an empty message.' };
  }
  if (cleaned.length > 240) {
    return {
      valid: false,
      value: cleaned.slice(0, 240),
      error: 'Message cannot exceed 240 characters.',
    };
  }

  return { valid: true, value: cleaned };
}

export function sanitizeRoomCode(raw: unknown): {
  valid: boolean;
  value: string;
  error?: string;
} {
  if (typeof raw !== 'string') {
    return { valid: false, value: '', error: 'Room code must be text.' };
  }
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleaned.length !== 6) {
    return { valid: false, value: cleaned, error: 'Room code must be 6 characters.' };
  }
  return { valid: true, value: cleaned };
}

const PROFILE_ID_PATTERN = /^EXP-[A-Z0-9]{4,16}$/;

/** Random local profile id (EXP-XXXXXXXX). Invalid or missing values are omitted. */
export function sanitizeProfileId(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().toUpperCase();
  return PROFILE_ID_PATTERN.test(trimmed) ? trimmed : undefined;
}

/**
 * Short free-form label used by world pings. Strips control characters and angle
 * brackets and masks profanity so a modified client cannot inject markup or abuse.
 */
export function sanitizePingLabel(raw: unknown, fallback = 'Look Here'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = maskProfanity(
    stripInvisibleText(raw)
      .replace(/[<>]/g, '')
      .normalize('NFKC')
      .replace(/\s+/g, ' ')
      .trim(),
  ).slice(0, 28);
  return cleaned.length > 0 ? cleaned : fallback;
}
