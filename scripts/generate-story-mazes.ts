// Builds the 18 generated story mazes once and saves them as plain data files, like the handcrafted ones.
// Run after changing the plan or the generator: npm run mazes
import fs from 'node:fs';
import { generateStyledMaze } from '../shared/mazeStyles.ts';
import { STORY_PLAN, targetStepsFor, tierForLevel } from '../shared/storyLevels.ts';
import type { MazeDifficulty, StoryTier } from '../shared/types.ts';

const DIFFICULTY: Record<StoryTier, MazeDifficulty> = { easy: 'Easy', medium: 'Medium', hard: 'Hard', expert: 'Expert' };

STORY_PLAN.forEach((entry, index) => {
  if (!('fresh' in entry)) return;
  const level = index + 1;
  const tier = tierForLevel(level);
  const spec = entry.fresh;
  const maze = generateStyledMaze({
    id: spec.id,
    order: level,
    name: spec.name,
    description: spec.description,
    style: spec.style,
    objective: spec.objective,
    size: spec.size,
    seed: `LANTERN-${spec.id.toUpperCase()}`,
    theme: spec.theme,
    difficulty: DIFFICULTY[tier],
    targetSteps: targetStepsFor(spec.size, tier),
  });
  fs.writeFileSync(`shared/mazeData/${spec.id}.json`, JSON.stringify(maze));
  console.log(`level ${String(level).padStart(2)} ${spec.id} ${tier.padEnd(6)} ${spec.style.padEnd(7)} ${spec.objective.padEnd(10)} ${maze.width}x${maze.height} route target ${targetStepsFor(spec.size, tier)}`);
});
