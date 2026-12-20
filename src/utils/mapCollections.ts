import type { MazeDefinition, MazeDifficulty } from '../../shared/types.ts';
import { isDailyMaze, isHeritageMaze, isWeeklyMaze } from './mazeLabel.ts';

export type MapCollectionTab = 'All' | MazeDifficulty | 'Heritage' | 'Daily' | 'Weekly';

/** Filter order in the atlas: story collections first, then Heritage, Daily and Weekly. */
export const MAP_COLLECTION_TABS: readonly MapCollectionTab[] = [
  'All',
  'Easy',
  'Medium',
  'Hard',
  'Expert',
  'Nightmare',
  'Heritage',
  'Daily',
  'Weekly',
];

function isDaily(maze: MazeDefinition): boolean {
  return Boolean(maze.isDaily) || isDailyMaze(maze);
}

function isWeekly(maze: MazeDefinition): boolean {
  return isWeeklyMaze(maze);
}

function isHeritage(maze: MazeDefinition): boolean {
  return isHeritageMaze(maze);
}

/**
 * Applies an atlas filter. Heritage, Daily and Weekly tabs contain only their
 * own maps. Normal tabs keep story campaign worlds in catalog order and append
 * matching Heritage / Daily / Weekly maps at the bottom, so newly added maps
 * never jump ahead of the existing campaign collection.
 */
export function getMapCollection(
  mazes: readonly MazeDefinition[],
  tab: MapCollectionTab,
): MazeDefinition[] {
  if (tab === 'Daily') return mazes.filter((maze) => isDaily(maze));
  if (tab === 'Weekly') return mazes.filter((maze) => isWeekly(maze));
  if (tab === 'Heritage') return mazes.filter((maze) => isHeritage(maze));

  const matchesDifficulty = (maze: MazeDefinition): boolean =>
    tab === 'All' || maze.difficulty === tab;
  const matchesNormal = (maze: MazeDefinition): boolean =>
    matchesDifficulty(maze) && !isDaily(maze) && !isWeekly(maze) && !isHeritage(maze);
  const matchesHeritage = (maze: MazeDefinition): boolean => tab === 'All' && isHeritage(maze);
  const matchesChallenge = (maze: MazeDefinition): boolean =>
    matchesDifficulty(maze) && (isDaily(maze) || isWeekly(maze));

  return [
    ...mazes.filter(matchesNormal),
    ...mazes.filter(matchesHeritage),
    ...mazes.filter((maze) => matchesChallenge(maze) && isDaily(maze)),
    ...mazes.filter((maze) => matchesChallenge(maze) && isWeekly(maze)),
  ];
}
