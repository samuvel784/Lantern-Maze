import { maskProfanity } from './profanity.ts';

export function sanitizeDisplayName(raw: unknown): {
  valid: boolean;
  value: string;
  error?: string;
} {
  if (typeof raw !== 'string') {
    return { valid: false, value: '', error: 'Display name must be text.' };
  }
  // Strip control characters and angle brackets
  const cleaned = maskProfanity(
    raw
      .replace(/[\u0000-\u001F\u007F<>]/g, '')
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
    raw
      .replace(/[\u0000-\u001F\u007F]/g, '')
      .replace(/[<>]/g, '')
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

/**
 * Short free-form label used by world pings. Strips control characters and angle
 * brackets and masks profanity so a modified client cannot inject markup or abuse.
 */
export function sanitizePingLabel(raw: unknown, fallback = 'Look Here'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = maskProfanity(
    raw
      .replace(/[\u0000-\u001F\u007F<>]/g, '')
      .replace(/\s+/g, ' ')
      .trim(),
  ).slice(0, 28);
  return cleaned.length > 0 ? cleaned : fallback;
}
