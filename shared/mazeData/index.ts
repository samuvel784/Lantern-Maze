import { enrichMazeMechanics } from '../mazeMechanics.ts';
import { STORY_PLAN, chapterForLevel, rulesForTier, tierForLevel } from '../storyLevels.ts';
import type { MazeDefinition, MazeSummary, StoryLevelInfo } from '../types.ts';
import maze001 from './maze_001.json';
import maze002 from './maze_002.json';
import maze003 from './maze_003.json';
import maze004 from './maze_004.json';
import maze005 from './maze_005.json';
import maze006 from './maze_006.json';
import maze007 from './maze_007.json';
import maze008 from './maze_008.json';
import maze009 from './maze_009.json';
import maze010 from './maze_010.json';
import maze011 from './maze_011.json';
import maze012 from './maze_012.json';
import maze013 from './maze_013.json';
import maze014 from './maze_014.json';
import maze015 from './maze_015.json';
import maze016 from './maze_016.json';
import maze017 from './maze_017.json';
import maze018 from './maze_018.json';
import maze019 from './maze_019.json';
import maze020 from './maze_020.json';
import maze021 from './maze_021.json';
import maze022 from './maze_022.json';
import maze023 from './maze_023.json';
import maze024 from './maze_024.json';
import maze025 from './maze_025.json';
import maze026 from './maze_026.json';
import maze027 from './maze_027.json';
import maze028 from './maze_028.json';
import maze029 from './maze_029.json';
import maze030 from './maze_030.json';
import tamil001 from './tamil_001.json';
import tamil002 from './tamil_002.json';
import tamil003 from './tamil_003.json';

const ALL_BASE_MAZES: MazeDefinition[] = [
  maze001 as MazeDefinition,
  maze002 as MazeDefinition,
  maze003 as MazeDefinition,
  maze004 as MazeDefinition,
  maze005 as MazeDefinition,
  maze006 as MazeDefinition,
  maze007 as MazeDefinition,
  maze008 as MazeDefinition,
  maze009 as MazeDefinition,
  maze010 as MazeDefinition,
  maze011 as MazeDefinition,
  maze012 as MazeDefinition,
  maze013 as MazeDefinition,
  maze014 as MazeDefinition,
  maze015 as MazeDefinition,
  maze016 as MazeDefinition,
  maze017 as MazeDefinition,
  maze018 as MazeDefinition,
  maze019 as MazeDefinition,
  maze020 as MazeDefinition,
  maze021 as MazeDefinition,
  maze022 as MazeDefinition,
  maze023 as MazeDefinition,
  maze024 as MazeDefinition,
  maze025 as MazeDefinition,
  maze026 as MazeDefinition,
  maze027 as MazeDefinition,
  maze028 as MazeDefinition,
  maze029 as MazeDefinition,
  maze030 as MazeDefinition,
];

/** Attaches the fixed story rules and the level number to the 30 mazes, in story order. */
function buildStoryCatalog(): MazeDefinition[] {
  const byId = new Map(ALL_BASE_MAZES.map((m) => [m.id, m]));
  return STORY_PLAN.map((entry, index) => {
    const level = index + 1;
    const tier = tierForLevel(level);
    const id = 'existing' in entry ? entry.existing : entry.fresh.id;
    const base = byId.get(id);
    if (!base) throw new Error(`Story plan refers to a missing maze: ${id}`);
    const fresh = 'fresh' in entry ? entry.fresh : null;
    const story: StoryLevelInfo = {
      level,
      chapter: chapterForLevel(level),
      tier,
      objective: fresh?.objective ?? 'escape',
      style: fresh?.style ?? 'handcrafted',
      rules: rulesForTier(tier),
    };
    return { ...base, order: level, difficulty: base.difficulty, story };
  });
}

const RAW_MAZES: MazeDefinition[] = buildStoryCatalog().sort((a, b) => a.order - b.order);

// The full catalog check (every maze reachable, valid gates and spawns) runs in the test suite, not at startup,
// so the game and the multiplayer server start quickly.

const ENRICHED_MAZES: MazeDefinition[] = RAW_MAZES.map((m) => enrichMazeMechanics(m));

export const MAZES: readonly MazeDefinition[] = ENRICHED_MAZES;

/**
 * Playable Tamil Heritage collection. Kept separate from the 30-level story
 * campaign so existing campaign progress, unlocks and order never change.
 * Layouts are handcrafted, temple-inspired mazes built from the same engine.
 */
const HERITAGE_BASE: MazeDefinition[] = [
  tamil001 as MazeDefinition,
  tamil002 as MazeDefinition,
  tamil003 as MazeDefinition,
];

export const HERITAGE_MAZES: readonly MazeDefinition[] = HERITAGE_BASE.map((maze) =>
  enrichMazeMechanics(maze),
);

/** Every handcrafted playable maze: 30 story levels plus the Heritage collection. */
export const CATALOG_MAZES: readonly MazeDefinition[] = [...MAZES, ...HERITAGE_MAZES];

export const MAZE_BY_ID: ReadonlyMap<string, MazeDefinition> = new Map(
  CATALOG_MAZES.map((m) => [m.id, m]),
);

export function isHeritageMazeId(id: string): boolean {
  return id.startsWith('tamil_');
}

export function getMazeById(id: string): MazeDefinition | undefined {
  return MAZE_BY_ID.get(id);
}

export function getNextCampaignMaze(currentMazeId: string): MazeDefinition | undefined {
  const current = getMazeById(currentMazeId);
  if (!current) return undefined;
  return MAZES.find((m) => m.order === current.order + 1);
}

export function getMazeSummaries(): MazeSummary[] {
  return CATALOG_MAZES.map((m) => ({
    id: m.id,
    order: m.order,
    name: m.name,
    description: m.description,
    region: m.region,
    difficulty: m.difficulty,
    width: m.width,
    height: m.height,
    maxPlayers: 4,
    entranceGate: m.entranceGate,
    exitGate: m.exitGate,
    materialTheme: m.materialTheme,
    weather: m.weather,
    metrics: m.metrics,
    parTimesMs: m.parTimesMs,
    relicCount: m.relics?.length ?? 0,
    story: m.story,
  }));
}

