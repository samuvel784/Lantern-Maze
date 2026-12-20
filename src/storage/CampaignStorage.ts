import { MAZES, getMazeById, getNextCampaignMaze } from '../../shared/mazeData/index.ts';
import { STORY_CHAPTERS, chapterForLevel } from '../../shared/storyLevels.ts';
import type { MazeDefinition } from '../../shared/types.ts';
import type { StorageLike } from './ProfileStorage.ts';

export interface CampaignProgress {
  completedMapIds: string[];
  unlockedMapIds: string[];
  bestTimesMs: Record<string, number>;
  currentLevelOrder: number;
  updatedAt: number;
}

export interface CampaignStats {
  completedCount: number;
  totalCount: number;
  percentage: number;
  currentOrder: number;
  currentChapterName: string;
}

export const CAMPAIGN_STORAGE_KEY = 'labyrinth_brass_stone_campaign_v1';

function getDefaultStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function createInitialCampaignProgress(): CampaignProgress {
  const firstId = MAZES[0]?.id ?? 'maze_001';
  return {
    completedMapIds: [],
    unlockedMapIds: [firstId],
    bestTimesMs: {},
    currentLevelOrder: 1,
    updatedAt: Date.now(),
  };
}

export function loadCampaignProgress(
  storage: StorageLike | null = getDefaultStorage(),
): CampaignProgress {
  if (!storage) return createInitialCampaignProgress();
  try {
    const raw = storage.getItem(CAMPAIGN_STORAGE_KEY);
    if (!raw) {
      const fresh = createInitialCampaignProgress();
      saveCampaignProgress(fresh, storage);
      return fresh;
    }
    const parsed = JSON.parse(raw) as Partial<CampaignProgress>;
    if (!parsed || typeof parsed !== 'object') {
      const recovered = createInitialCampaignProgress();
      saveCampaignProgress(recovered, storage);
      return recovered;
    }

    const validIds = new Set(MAZES.map((m) => m.id));
    const completedSet = new Set(
      Array.isArray(parsed.completedMapIds)
        ? parsed.completedMapIds.filter((id): id is string => typeof id === 'string' && validIds.has(id))
        : [],
    );

    const unlockedSet = new Set<string>([MAZES[0].id]);
    if (Array.isArray(parsed.unlockedMapIds)) {
      for (const id of parsed.unlockedMapIds) {
        if (typeof id === 'string' && validIds.has(id)) {
          unlockedSet.add(id);
        }
      }
    }
    // Guarantee every completed map unlocks the next ordered campaign level
    for (const completedId of completedSet) {
      unlockedSet.add(completedId);
      const next = getNextCampaignMaze(completedId);
      if (next) {
        unlockedSet.add(next.id);
      }
    }

    const bestTimesMs: Record<string, number> = {};
    if (parsed.bestTimesMs && typeof parsed.bestTimesMs === 'object') {
      for (const [k, v] of Object.entries(parsed.bestTimesMs)) {
        if (validIds.has(k) && typeof v === 'number' && Number.isFinite(v) && v > 0) {
          bestTimesMs[k] = Math.round(v);
        }
      }
    }

    const orderedUnlocked = MAZES.filter((m) => unlockedSet.has(m.id)).map((m) => m.id);
    const orderedCompleted = MAZES.filter((m) => completedSet.has(m.id)).map((m) => m.id);
    const nextUnfinished = MAZES.find((m) => unlockedSet.has(m.id) && !completedSet.has(m.id));
    const currentLevelOrder = nextUnfinished?.order ?? MAZES[MAZES.length - 1]?.order ?? 1;

    return {
      completedMapIds: orderedCompleted,
      unlockedMapIds: orderedUnlocked,
      bestTimesMs,
      currentLevelOrder,
      updatedAt:
        typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt)
          ? parsed.updatedAt
          : Date.now(),
    };
  } catch {
    const recovered = createInitialCampaignProgress();
    saveCampaignProgress(recovered, storage);
    return recovered;
  }
}

export function saveCampaignProgress(
  progress: CampaignProgress,
  storage: StorageLike | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(CAMPAIGN_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota errors
  }
}

export function recordCampaignCompletion(
  progress: CampaignProgress,
  mazeId: string,
  elapsedMs: number,
  storage: StorageLike | null = getDefaultStorage(),
  options: { recordPersonalBest?: boolean } = {},
): {
  progress: CampaignProgress;
  unlockedNextMaze?: MazeDefinition;
  isNewBest: boolean;
  previousBestMs?: number;
} {
  const isStoryMaze = MAZES.some((maze) => maze.id === mazeId);
  const target = isStoryMaze ? getMazeById(mazeId) : undefined;
  if (!target || !Number.isFinite(elapsedMs) || elapsedMs <= 0) {
    return { progress, isNewBest: false };
  }

  const rounded = Math.round(elapsedMs);
  const previousBestMs = progress.bestTimesMs[mazeId];
  // Co-op shared squad time must not overwrite a personal campaign best.
  const allowBest = options.recordPersonalBest !== false;
  const isNewBest = allowBest && (previousBestMs === undefined || rounded < previousBestMs);

  const completedSet = new Set(progress.completedMapIds);
  completedSet.add(mazeId);

  const unlockedSet = new Set(progress.unlockedMapIds);
  unlockedSet.add(MAZES[0].id);
  unlockedSet.add(mazeId);

  const nextMaze = getNextCampaignMaze(mazeId);
  const newlyUnlocked = nextMaze && !unlockedSet.has(nextMaze.id) ? nextMaze : undefined;
  if (nextMaze) {
    unlockedSet.add(nextMaze.id);
  }

  const nextUnfinished = MAZES.find((m) => unlockedSet.has(m.id) && !completedSet.has(m.id));
  const next: CampaignProgress = {
    completedMapIds: MAZES.filter((m) => completedSet.has(m.id)).map((m) => m.id),
    unlockedMapIds: MAZES.filter((m) => unlockedSet.has(m.id)).map((m) => m.id),
    bestTimesMs: isNewBest
      ? {
          ...progress.bestTimesMs,
          [mazeId]: rounded,
        }
      : progress.bestTimesMs,
    currentLevelOrder: nextUnfinished?.order ?? MAZES[MAZES.length - 1].order,
    updatedAt: Date.now(),
  };

  saveCampaignProgress(next, storage);
  return {
    progress: next,
    unlockedNextMaze: newlyUnlocked,
    isNewBest,
    previousBestMs,
  };
}

export function isCampaignMapUnlocked(progress: CampaignProgress, mazeId: string): boolean {
  return progress.unlockedMapIds.includes(mazeId) || mazeId === MAZES[0]?.id;
}

export function getCampaignStats(progress: CampaignProgress): CampaignStats {
  const totalCount = MAZES.length;
  const completedCount = progress.completedMapIds.length;
  const percentage = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
  const activeMaze =
    MAZES.find((m) => m.order === progress.currentLevelOrder) ?? MAZES[MAZES.length - 1];

  // Use the same five-chapter structure as the story itself, so the lobby
  // label always agrees with the level list and briefing.
  const chapter = STORY_CHAPTERS[chapterForLevel(activeMaze.order) - 1] ?? STORY_CHAPTERS[0];
  const roman = ['I', 'II', 'III', 'IV', 'V'][chapter.chapter - 1] ?? String(chapter.chapter);
  const currentChapterName = `Chapter ${roman} · ${chapter.name}`;

  return {
    completedCount,
    totalCount,
    percentage,
    currentOrder: activeMaze.order,
    currentChapterName,
  };
}

export function resetCampaignProgress(
  storage: StorageLike | null = getDefaultStorage(),
): CampaignProgress {
  const fresh = createInitialCampaignProgress();
  saveCampaignProgress(fresh, storage);
  return fresh;
}
