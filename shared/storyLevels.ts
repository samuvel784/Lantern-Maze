import type { MazeStyle } from './mazeStyles.ts';
import type { MazeObjectiveId, MazeDefinition, StoryLevelInfo, StoryTier } from './types.ts';

export const TOTAL_STORY_LEVELS = 30;

export const STORY_CHAPTERS: ReadonlyArray<{ chapter: number; name: string; tagline: string }> = [
  { chapter: 1, name: 'First Steps', tagline: 'Learn to find your way.' },
  { chapter: 2, name: 'Winding Ways', tagline: 'The paths begin to trick you.' },
  { chapter: 3, name: 'Hidden Depths', tagline: 'Something is waiting in the dark.' },
  { chapter: 4, name: 'Trials of Stone', tagline: 'Only the sharp-eyed escape.' },
  { chapter: 5, name: 'The Final Labyrinth', tagline: 'Everything you learned, all at once.' },
];

/** Levels 1-8 are plain mazes; 9-16 add a ghost; 17-24 add marbles; 25-30 add rival runners too. */
export function tierForLevel(level: number): StoryTier {
  if (level <= 8) return 'easy';
  if (level <= 16) return 'medium';
  if (level <= 24) return 'hard';
  return 'expert';
}

export function rulesForTier(tier: StoryTier): StoryLevelInfo['rules'] {
  switch (tier) {
    case 'easy':
      return { ghost: false, marble: false, royale: false };
    case 'medium':
      return { ghost: true, marble: false, royale: false };
    case 'hard':
      return { ghost: true, marble: true, royale: false };
    case 'expert':
    default:
      return { ghost: true, marble: true, royale: true };
  }
}

export function chapterForLevel(level: number): number {
  return Math.min(5, Math.floor((level - 1) / 6) + 1);
}

export const TIER_LABELS: Record<StoryTier, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
  expert: 'Expert',
};

export interface NewLevelSpec {
  id: string;
  name: string;
  description: string;
  style: MazeStyle;
  objective: MazeObjectiveId;
  size: number;
  theme: import('./types.ts').MaterialThemeId;
}

/**
 * The story order. Existing handcrafted mazes are referenced by id; new ones carry their own recipe.
 * Position in this list is the level number (1-30).
 */
export const STORY_PLAN: ReadonlyArray<{ existing: string } | { fresh: NewLevelSpec }> = [
  { existing: 'maze_001' },
  { fresh: { id: 'maze_013', name: 'Hedge Garden Walk', description: 'A gentle garden of tall green hedges with many short side paths.', style: 'bushy', objective: 'escape', size: 15, theme: 'hedge_foliage' } },
  { existing: 'maze_004' },
  { fresh: { id: 'maze_014', name: 'The Ring Court', description: 'Round walls circle round walls. Follow the gaps that lead you onward.', style: 'rings', objective: 'escape', size: 17, theme: 'limestone' } },
  { fresh: { id: 'maze_015', name: 'Sandstone Halls', description: 'Old halls and narrow passages carved from warm sandstone.', style: 'rooms', objective: 'escape', size: 19, theme: 'sandstone' } },
  { fresh: { id: 'maze_016', name: 'Mossy Caverns', description: 'Damp natural caves where the stone bends in every direction.', style: 'cave', objective: 'escape', size: 19, theme: 'wet_stone' } },
  { fresh: { id: 'maze_017', name: 'Braided Barrow', description: 'Looping tunnels under old roots, with almost no dead ends.', style: 'braid', objective: 'escape', size: 19, theme: 'tree_bark' } },
  { fresh: { id: 'maze_018', name: 'Starlit Courtyard', description: 'An open-sky courtyard maze with a branch around every corner.', style: 'bushy', objective: 'escape', size: 21, theme: 'limestone' } },
  { existing: 'maze_005' },
  { fresh: { id: 'maze_019', name: 'Sunken Rings', description: 'Stone circles sunk into the earth, joined by hidden openings.', style: 'rings', objective: 'escape', size: 21, theme: 'basalt' } },
  { fresh: { id: 'maze_020', name: 'Bunker Heart', description: 'You wake in the middle of a concrete bunker and must find the way out.', style: 'classic', objective: 'center_out', size: 21, theme: 'concrete' } },
  { existing: 'maze_006' },
  { fresh: { id: 'maze_021', name: 'Rusted Crossing', description: 'Rusty halls and crossing corridors of an abandoned works.', style: 'rooms', objective: 'escape', size: 23, theme: 'rusted_steel' } },
  { existing: 'maze_002' },
  { fresh: { id: 'maze_022', name: 'Barkwood Maze', description: 'You begin deep inside a hollow tree-maze. Find the way out.', style: 'bushy', objective: 'center_out', size: 25, theme: 'tree_bark' } },
  { fresh: { id: 'maze_023', name: 'Quarry Caves', description: 'Winding quarry caves with pillars, pockets and false trails.', style: 'cave', objective: 'escape', size: 25, theme: 'sandstone' } },
  { existing: 'maze_007' },
  { fresh: { id: 'maze_024', name: 'Core of the Rings', description: 'Circle within circle. Something precious is hidden inside.', style: 'rings', objective: 'core_run', size: 25, theme: 'limestone' } },
  { existing: 'maze_008' },
  { fresh: { id: 'maze_025', name: 'Ember Halls', description: 'Dark volcanic halls where every doorway looks the same.', style: 'rooms', objective: 'escape', size: 33, theme: 'obsidian' } },
  { fresh: { id: 'maze_026', name: 'The Sunken Heart', description: 'A flooded labyrinth that hides one treasure, and a long way back.', style: 'classic', objective: 'core_run', size: 27, theme: 'wet_stone' } },
  { existing: 'maze_003' },
  { fresh: { id: 'maze_027', name: 'Frostbound Rings', description: 'Rings of ice and wind. The cold makes every wrong turn longer.', style: 'rings', objective: 'escape', size: 29, theme: 'ice' } },
  { fresh: { id: 'maze_028', name: 'Steel Labyrinth', description: 'You start in the heart of a vast steel maze full of loops.', style: 'braid', objective: 'center_out', size: 33, theme: 'steel' } },
  { existing: 'maze_009' },
  { existing: 'maze_010' },
  { fresh: { id: 'maze_029', name: 'Obsidian Core', description: 'Black glass rings guard a single prize deep inside.', style: 'rings', objective: 'core_run', size: 29, theme: 'obsidian' } },
  { existing: 'maze_011' },
  { fresh: { id: 'maze_030', name: 'Deep Cavern', description: 'You start in the deepest cavern of a vast cave. Climb out.', style: 'cave', objective: 'center_out', size: 41, theme: 'basalt' } },
  { existing: 'maze_012' },
];

export interface MazeBriefingFeature {
  key: 'ghost' | 'marble' | 'royale' | 'team';
  title: string;
  text: string;
}

export interface MazeBriefing {
  title: string;
  /** The objective. It never says where anything is hidden. */
  goal: string;
  features: MazeBriefingFeature[];
  tips: string[];
  chapterLabel?: string;
  tierLabel?: string;
}

export interface BriefingContext {
  mode: 'solo' | 'squad';
  /** Rules in force (story level rules, or the room's rules). */
  rules: { ghost: boolean; marble: boolean; royale: boolean };
  hasBestRun?: boolean;
  /** Touch devices get tap-based tips instead of keyboard shortcuts. */
  touch?: boolean;
}

export interface StartBoardText {
  title: string;
  goal: string;
  /** Names of the active special rules (never their locations). */
  rules: string[];
}

/** Static welcome shown on the lobby board before a match starts. */
export const LOBBY_WELCOME_BOARD_TEXT: StartBoardText = {
  title: 'Welcome to Lantern Maze',
  goal: 'Enjoy the game with your friends! Voice chat works best on a stable connection, so keep your network strong. The game is still growing with new mazes and features — thank you for playing and supporting us!',
  rules: [],
};

/**
 * Board text for the current screen: a welcome message in the lobby, and the
 * maze goal / active rules once a run begins.
 */
export function getStartBoardText(
  maze: MazeDefinition,
  ctx: BriefingContext,
  inLobby: boolean,
): StartBoardText {
  return inLobby ? LOBBY_WELCOME_BOARD_TEXT : buildStartBoardText(maze, ctx);
}

/**
 * Short, location-free text for the in-world start board. It reuses the same
 * briefing the pre-run popup uses, so the two can never disagree.
 */
export function buildStartBoardText(
  maze: MazeDefinition,
  ctx: BriefingContext,
  maxGoalChars = 210,
): StartBoardText {
  const briefing = buildMazeBriefing(maze, ctx);
  const goal =
    briefing.goal.length > maxGoalChars
      ? `${briefing.goal.slice(0, maxGoalChars - 1).trimEnd()}…`
      : briefing.goal;
  return {
    title: briefing.title,
    goal,
    rules: briefing.features.map((feature) => feature.title),
  };
}

export function buildMazeBriefing(maze: MazeDefinition, ctx: BriefingContext): MazeBriefing {
  const objective = maze.story?.objective ?? 'escape';
  const marbleCount = maze.relics?.length ?? 0;

  let goal: string;
  if (ctx.rules.marble && objective === 'core_run') {
    goal =
      'Find the hidden marble, then reach the exit gate. The gate stays sealed until you hold it.';
  } else if (ctx.rules.marble) {
    goal = `Find the ${marbleCount} glowing marbles, then reach the exit gate. The gate stays sealed until you have them all.`;
  } else if (objective === 'center_out') {
    goal = 'You start in the middle of the maze. Find the exit gate and escape.';
  } else {
    goal = 'Find the exit gate on the far side of the maze. Explore, and remember your turns.';
  }
  if (ctx.rules.marble && objective === 'center_out') {
    goal = `You start in the middle of the maze. Find the ${marbleCount} glowing marbles, then reach the exit gate.`;
  }

  const features: MazeBriefingFeature[] = [];
  if (ctx.rules.marble) {
    features.push({
      key: 'marble',
      title: objective === 'core_run' ? 'Find the marble' : 'Find the marbles',
      text: 'Walk up to a marble to collect it. The gate opens only after you have them all.',
    });
  }
  if (ctx.rules.ghost) {
    features.push({
      key: 'ghost',
      title: 'Ghost race',
      text: ctx.hasBestRun
        ? 'A ghost of your fastest run races you. Try to beat it.'
        : 'Finish once and a ghost of your best run will race you next time.',
    });
  }
  if (ctx.rules.royale) {
    features.push({
      key: 'royale',
      title: ctx.mode === 'solo' ? 'Rival runners' : 'Maze Royale',
      text:
        ctx.mode === 'solo'
          ? 'Three rival runners race you to the gate. Finish ahead of them.'
          : 'Everyone races. The first player out wins, and the rest have 60 seconds after that.',
    });
  }
  if (ctx.mode === 'squad' && !ctx.rules.royale) {
    features.push({
      key: 'team',
      title: 'Team up',
      text: 'Explore together. Players who finish first can walk back in and help the others.',
    });
  }

  const tips = ctx.touch
    ? [
        'Tap Flare to mark paths you have already tried.',
        ctx.mode === 'squad'
          ? 'Tap Ping to mark a spot for teammates, and Callouts for quick messages.'
          : 'Tap the lantern button to switch light, and use the joystick to run.',
      ]
    : [
        'Press Q to drop a flare and mark paths you have already tried.',
        ctx.mode === 'squad'
          ? 'Press V to ping a spot for your teammates, and C for quick callouts.'
          : 'Press G to cycle your lantern light, and R to run.',
      ];

  const story = maze.story;
  return {
    title: maze.name,
    goal,
    features,
    tips,
    chapterLabel: story ? `Level ${story.level} of ${TOTAL_STORY_LEVELS}` : undefined,
    tierLabel: story ? TIER_LABELS[story.tier] : undefined,
  };
}

/** Target solution length (in steps) for a generated level, so later tiers are really longer. */
export function targetStepsFor(size: number, tier: StoryTier): number {
  const factor = { easy: 0.075, medium: 0.1, hard: 0.13, expert: 0.17 }[tier];
  return Math.max(18, Math.round(size * size * factor));
}

export function storyIdAt(level: number): string {
  const entry = STORY_PLAN[level - 1];
  return 'existing' in entry ? entry.existing : entry.fresh.id;
}
