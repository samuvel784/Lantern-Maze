import type { MazeDefinition, MazeDifficulty } from '../../shared/types.ts';
import { isDailyMaze, isWeeklyMaze } from './mazeLabel.ts';

export type MapCollectionTab = 'All' | MazeDifficulty | 'Daily' | 'Weekly';

/** Filter order in the atlas: normal collections first, then Daily and Weekly. */
export const MAP_COLLECTION_TABS: readonly MapCollectionTab[] = [
  'All',
  'Easy',
  'Medium',
  'Hard',
  'Expert',
  'Nightmare',
  'Daily',
  'Weekly',
];

function isDaily(maze: MazeDefinition): boolean {
  return Boolean(maze.isDaily) || isDailyMaze(maze);
}

function isWeekly(maze: MazeDefinition): boolean {
  return isWeeklyMaze(maze);
}

/**
 * Applies an atlas filter. Daily and Weekly tabs contain only those challenge
 * maps. Normal tabs keep campaign worlds in catalog order and append matching
 * Daily/Weekly challenges at the bottom, so newly added maps never jump ahead
 * of the existing collection.
 */
export function getMapCollection(
  mazes: readonly MazeDefinition[],
  tab: MapCollectionTab,
): MazeDefinition[] {
  if (tab === 'Daily') return mazes.filter((maze) => isDaily(maze));
  if (tab === 'Weekly') return mazes.filter((maze) => isWeekly(maze));

  const matchesDifficulty = (maze: MazeDefinition): boolean =>
    tab === 'All' || maze.difficulty === tab;
  const matchesNormal = (maze: MazeDefinition): boolean =>
    matchesDifficulty(maze) && !isDaily(maze) && !isWeekly(maze);
  const matchesChallenge = (maze: MazeDefinition): boolean =>
    matchesDifficulty(maze) && (isDaily(maze) || isWeekly(maze));

  return [
    ...mazes.filter(matchesNormal),
    ...mazes.filter((maze) => matchesChallenge(maze) && isDaily(maze)),
    ...mazes.filter((maze) => matchesChallenge(maze) && isWeekly(maze)),
  ];
}
