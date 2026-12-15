/**
 * English-only abuse filter used for chat text and display names.
 * Keep this list modest and easy to edit. Matching tolerates simple
 * obfuscation (leetspeak, punctuation/spacing inside a word, repeated letters)
 * and masks with asterisks instead of rejecting the whole message.
 *
 * This is a basic deterrent, not a moderation system: reports are still needed.
 */
const BLOCKED_WORDS: readonly string[] = [
  'asshole',
  'bastard',
  'bitch',
  'bullshit',
  'cunt',
  'dickhead',
  'faggot',
  'fuck',
  'motherfucker',
  'nigga',
  'nigger',
  'pussy',
  'retard',
  'shit',
  'slut',
  'whore',
];

const LEET_MAP: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '8': 'b',
  '@': 'a',
  $: 's',
  '!': 'i',
  '|': 'i',
};

/** Lower-cases, undoes simple leetspeak and drops every non-alphanumeric character. */
function normalizeChunk(chunk: string): string {
  let out = '';
  for (const char of chunk.toLowerCase()) {
    const mapped = LEET_MAP[char];
    if (mapped) out += mapped;
    else if (/[a-z0-9]/.test(char)) out += char;
  }
  // "fuuuck" -> "fuck"
  return out.replace(/(.)\1{2,}/g, '$1$1');
}

/** Vowel-free form catches "f*ck"/"fck" style elisions without matching most real words. */
function skeleton(value: string): string {
  return value.replace(/[aeiou]/g, '');
}

const BLOCKED_NORMALIZED = BLOCKED_WORDS.map(normalizeChunk);
const BLOCKED_SKELETONS = BLOCKED_NORMALIZED.filter((word) => word.length >= 4).map(skeleton);

function isAbusiveChunk(normalized: string): boolean {
  if (!normalized) return false;
  for (const word of BLOCKED_NORMALIZED) {
    if (normalized.includes(word)) return true;
  }
  if (normalized.length <= 12) {
    const sk = skeleton(normalized);
    for (const wordSk of BLOCKED_SKELETONS) {
      if (wordSk.length >= 3 && sk.includes(wordSk)) return true;
    }
  }
  return false;
}

/** Masks abusive words as "f***" while leaving the rest of the text untouched. */
export function maskProfanity(text: string): string {
  if (typeof text !== 'string' || text.length === 0) return text;
  return text.replace(/\S+/g, (chunk) => {
    if (!isAbusiveChunk(normalizeChunk(chunk))) return chunk;
    let keptFirst = false;
    return Array.from(chunk)
      .map((char) => {
        if (!/[\p{L}\p{N}]/u.test(char)) return char;
        if (!keptFirst) {
          keptFirst = true;
          return char;
        }
        return '*';
      })
      .join('');
  });
}

/** Exposed for tests and for the editable list's documentation. */
export function hasProfanity(text: string): boolean {
  return maskProfanity(text) !== text;
}
