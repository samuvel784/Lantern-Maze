export const CHARACTER_IDS = [
  'fox-scout',
  'brass-beetle',
  'lantern-sprite',
  'moss-golem',
  'clockwork-pal',
  'mushroom-wanderer',
  'explorer',
] as const;

export type CharacterId = (typeof CHARACTER_IDS)[number];

export const DEFAULT_CHARACTER_ID: CharacterId = 'fox-scout';

export interface CharacterInfo {
  id: CharacterId;
  name: string;
  mood: string;
  blurb: string;
}

export const CHARACTERS: readonly CharacterInfo[] = [
  { id: 'fox-scout', name: 'Fox Scout', mood: 'Decent', blurb: 'Fox-eared scout with a scarf and a fluffy tail.' },
  { id: 'brass-beetle', name: 'Brass Beetle', mood: 'Funny', blurb: 'Goggles, a shiny shell pack and glowing antennae.' },
  { id: 'lantern-sprite', name: 'Lantern Sprite', mood: 'Cute', blurb: 'A floating spirit with a paper lantern for a head.' },
  { id: 'moss-golem', name: 'Moss Golem', mood: 'Funny', blurb: 'Gentle stone giant with moss and a tiny sprout.' },
  { id: 'clockwork-pal', name: 'Clockwork Pal', mood: 'Funny', blurb: 'Wind-up robot with screen eyes and a bulb antenna.' },
  { id: 'mushroom-wanderer', name: 'Mushroom Wanderer', mood: 'Cute', blurb: 'Stout traveller under an oversized spotted cap.' },
  { id: 'explorer', name: 'Classic Explorer', mood: 'Normal', blurb: 'The original hooded explorer.' },
];

export function isCharacterId(value: unknown): value is CharacterId {
  return typeof value === 'string' && (CHARACTER_IDS as readonly string[]).includes(value);
}

export function sanitizeCharacterId(value: unknown): CharacterId {
  return isCharacterId(value) ? value : DEFAULT_CHARACTER_ID;
}

export const EMOTE_KINDS = ['wave', 'cheer', 'dance'] as const;
export type EmoteKind = (typeof EMOTE_KINDS)[number];

export function isEmoteKind(value: unknown): value is EmoteKind {
  return typeof value === 'string' && (EMOTE_KINDS as readonly string[]).includes(value);
}
