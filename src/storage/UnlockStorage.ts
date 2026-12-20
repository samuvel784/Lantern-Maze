import { MAZES } from '../../shared/mazeData/index.ts';
import {
  LANTERN_COLOR_PRESETS,
  sanitizeLanternColor,
  type LanternColorId,
} from './SettingsStorage.ts';
import type { CampaignProgress } from './CampaignStorage.ts';
import { loadWeeklyChallenge } from './ChallengeStorage.ts';
import type { LocalProfile } from './ProfileStorage.ts';

export interface UnlockBadge {
  id: string;
  label: string;
  description: string;
  unlocked: boolean;
}

export interface UnlockInput {
  profile: LocalProfile;
  campaign: CampaignProgress;
  weeklyStreak: number;
}

function countGoldMedals(profile: LocalProfile): number {
  let gold = 0;
  for (const maze of MAZES) {
    const best = profile.personalBests[maze.id];
    const par = maze.parTimesMs?.gold;
    if (typeof best === 'number' && typeof par === 'number' && best <= par) gold += 1;
  }
  return gold;
}

/** Earnable-only cosmetics (titles/badges). No purchases, no loot boxes. */
export function computeUnlocks(input: UnlockInput): UnlockBadge[] {
  const completed = input.campaign.completedMapIds.length;
  const matches = input.profile.matchesCompleted;
  const gold = countGoldMedals(input.profile);
  const streak = input.weeklyStreak;

  const badges: UnlockBadge[] = [
    {
      id: 'first-light',
      label: 'First Light',
      description: 'Complete your first maze.',
      unlocked: completed >= 1,
    },
    {
      id: 'pathfinder',
      label: 'Pathfinder',
      description: 'Complete Chapter 1 (8 mazes).',
      unlocked: completed >= 8,
    },
    {
      id: 'deep-diver',
      label: 'Deep Diver',
      description: 'Complete 15 mazes.',
      unlocked: completed >= 15,
    },
    {
      id: 'labyrinth-master',
      label: 'Labyrinth Master',
      description: 'Complete all 30 story mazes.',
      unlocked: completed >= MAZES.length,
    },
    {
      id: 'gold-runner',
      label: 'Gold Runner',
      description: 'Earn a Gold medal time on any maze.',
      unlocked: gold >= 1,
    },
    {
      id: 'gold-collector',
      label: 'Gold Collector',
      description: 'Earn Gold on 10 different mazes.',
      unlocked: gold >= 10,
    },
    {
      id: 'weekly-spark',
      label: 'Weekly Spark',
      description: 'Finish one Weekly Challenge.',
      unlocked: streak >= 1,
    },
    {
      id: 'weekly-regular',
      label: 'Weekly Regular',
      description: 'Reach a 4-week streak.',
      unlocked: streak >= 4,
    },
    {
      id: 'weekly-devotee',
      label: 'Weekly Devotee',
      description: 'Reach a 12-week streak.',
      unlocked: streak >= 12,
    },
    {
      id: 'veteran',
      label: 'Maze Veteran',
      description: 'Finish 25 runs (any mode).',
      unlocked: matches >= 25,
    },
  ];
  return badges;
}

export function computeUnlocksFromStorage(
  profile: LocalProfile,
  campaign: CampaignProgress,
): UnlockBadge[] {
  return computeUnlocks({ profile, campaign, weeklyStreak: loadWeeklyChallenge().streak });
}

/** The most advanced unlocked badge, used as an automatic title. */
export function getTopBadge(badges: UnlockBadge[]): UnlockBadge | null {
  let top: UnlockBadge | null = null;
  for (const badge of badges) {
    if (badge.unlocked) top = badge;
  }
  return top;
}

/** Standard lantern tints plus earned tints whose badge is unlocked. */
export function getUnlockedLanternColors(badges: readonly UnlockBadge[]): LanternColorId[] {
  const unlockedIds = new Set(badges.filter((badge) => badge.unlocked).map((badge) => badge.id));
  return LANTERN_COLOR_PRESETS.filter(
    (preset) => !preset.unlockBadgeId || unlockedIds.has(preset.unlockBadgeId),
  ).map((preset) => preset.id);
}

export function isLanternColorUnlocked(
  color: LanternColorId,
  badges: readonly UnlockBadge[],
): boolean {
  const preset = LANTERN_COLOR_PRESETS.find((candidate) => candidate.id === color);
  if (!preset?.unlockBadgeId) return true;
  return badges.some((badge) => badge.id === preset.unlockBadgeId && badge.unlocked);
}

/** Description of the badge that unlocks a tint, or null when already unlocked. */
export function getLanternColorRequirement(
  color: LanternColorId,
  badges: readonly UnlockBadge[],
): string | null {
  const preset = LANTERN_COLOR_PRESETS.find((candidate) => candidate.id === color);
  if (!preset?.unlockBadgeId) return null;
  const badge = badges.find((candidate) => candidate.id === preset.unlockBadgeId);
  if (!badge || badge.unlocked) return null;
  return badge.description;
}

/** Visible default when a saved/restored tint is still locked for this profile. */
export function sanitizeEquippedLanternColor(
  color: unknown,
  badges: readonly UnlockBadge[],
): LanternColorId {
  const safe = sanitizeLanternColor(color);
  return isLanternColorUnlocked(safe, badges) ? safe : 'warm';
}
