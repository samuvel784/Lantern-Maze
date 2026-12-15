import { TERMS_VERSION } from '../legal/legalContent.ts';

const TERMS_KEY = 'lantern_terms_accepted_v1';

interface TermsStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const browserStorage = (): TermsStorageLike => window.localStorage;

interface TermsRecord {
  version: string;
  acceptedAt: string;
  ageGroup: string;
}

/** True only when the player accepted the current version of the terms on this device. */
export function hasAcceptedCurrentTerms(storage?: TermsStorageLike): boolean {
  try {
    const raw = (storage ?? browserStorage()).getItem(TERMS_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<TermsRecord>;
    return parsed.version === TERMS_VERSION;
  } catch {
    return false;
  }
}

export function recordTermsAcceptance(ageGroup: string, storage?: TermsStorageLike): void {
  try {
    const record: TermsRecord = { version: TERMS_VERSION, acceptedAt: new Date().toISOString(), ageGroup };
    (storage ?? browserStorage()).setItem(TERMS_KEY, JSON.stringify(record));
  } catch {
    // Storage may be unavailable (private mode); the player is simply asked again next time.
  }
}
