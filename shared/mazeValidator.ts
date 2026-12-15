import { PLAYER_RADIUS, isInExitAlcove, isInStartingCourtyard } from './collision.ts';
import type {
  AmbientSoundProfile,
  GridCoord,
  MaterialThemeId,
  MazeDefinition,
  MazeDifficulty,
  MazeDifficultyMetrics,
  WeatherType,
} from './types.ts';

export interface MazeValidationResult {
  valid: boolean;
  errors: string[];
  metrics?: MazeDifficultyMetrics;
}

const VALID_DIFFICULTIES = new Set<MazeDifficulty>([
  'Easy',
  'Medium',
  'Hard',
  'Expert',
  'Nightmare',
]);

const VALID_MATERIAL_THEMES = new Set<MaterialThemeId>([
  'limestone',
  'sandstone',
  'basalt',
  'obsidian',
  'concrete',
  'steel',
  'rusted_steel',
  'wood',
  'tree_bark',
  'hedge_foliage',
  'ice',
  'wet_stone',
  'futuristic_metal',
]);

const VALID_WEATHERS = new Set<WeatherType>([
  'clear',
  'light_mist',
  'heavy_fog',
  'rain',
  'snow',
  'dust',
  'ash',
  'storm',
]);

const VALID_AMBIENT_PROFILES = new Set<AmbientSoundProfile>([
  'ruins_wind',
  'temple_hum',
  'catacombs_drip',
  'forest_rain',
  'foundry_machinery',
  'bunker_vent',
  'timber_storm',
  'desert_gale',
  'glacier_wind',
  'sewer_flow',
  'volcanic_rumble',
  'facility_pulse',
]);

function coordKey(c: GridCoord): string {
  return `${c.x},${c.z}`;
}

function isWalkableCell(maze: MazeDefinition, x: number, z: number): boolean {
  if (isInStartingCourtyard(maze, x, z) || isInExitAlcove(maze, x, z)) {
    return true;
  }
  const row = maze.layout[z];
  if (!row) return false;
  const cell = row[x];
  return cell === 0 || cell === 2 || cell === 3;
}

export function computeMazeMetrics(maze: MazeDefinition): MazeDifficultyMetrics {
  const entranceKey = coordKey(maze.entranceGate);
  const exitGateKey = coordKey(maze.exitGate);
  const exitKey = coordKey(maze.exit);

  // BFS shortest path from spawns[0] to exit
  const start = maze.spawns[0];
  const distMap = new Map<string, number>([[coordKey(start), 0]]);
  const queue: GridCoord[] = [start];
  let shortestPathSteps = -1;

  while (queue.length > 0) {
    const curr = queue.shift()!;
    const currKey = coordKey(curr);
    const d = distMap.get(currKey) ?? 0;
    if (currKey === exitKey) {
      shortestPathSteps = d;
      break;
    }
    const neighbors: GridCoord[] = [
      { x: curr.x + 1, z: curr.z },
      { x: curr.x - 1, z: curr.z },
      { x: curr.x, z: curr.z + 1 },
      { x: curr.x, z: curr.z - 1 },
    ];
    for (const next of neighbors) {
      const nKey = coordKey(next);
      if (distMap.has(nKey)) continue;
      const inInterior =
        next.x > 0 && next.x < maze.width - 1 && next.z > 0 && next.z < maze.height - 1;
      const isGate = nKey === entranceKey || nKey === exitGateKey;
      const inOutside =
        isInStartingCourtyard(maze, next.x, next.z) || isInExitAlcove(maze, next.x, next.z);
      if ((inInterior || isGate || inOutside) && isWalkableCell(maze, next.x, next.z)) {
        distMap.set(nKey, d + 1);
        queue.push(next);
      }
    }
  }

  let corridorCells = 0;
  let intersections = 0;
  let deadEnds = 0;
  let decisionPoints = 0;
  let totalEdgeSum = 0;

  for (let z = 1; z < maze.height - 1; z++) {
    for (let x = 1; x < maze.width - 1; x++) {
      if (!isWalkableCell(maze, x, z)) continue;
      corridorCells++;
      let deg = 0;
      if (isWalkableCell(maze, x + 1, z) && (x + 1 < maze.width - 1 || `${x + 1},${z}` === exitGateKey)) deg++;
      if (isWalkableCell(maze, x - 1, z) && (x - 1 > 0 || `${x - 1},${z}` === entranceKey)) deg++;
      if (isWalkableCell(maze, x, z + 1) && (z + 1 < maze.height - 1 || `${x},${z + 1}` === exitGateKey)) deg++;
      if (isWalkableCell(maze, x, z - 1) && (z - 1 > 0 || `${x},${z - 1}` === entranceKey)) deg++;

      // Count interior neighbors only for graph cyclomatic alternateRoutes
      let interiorDeg = 0;
      if (x + 1 < maze.width - 1 && isWalkableCell(maze, x + 1, z)) interiorDeg++;
      if (x - 1 > 0 && isWalkableCell(maze, x - 1, z)) interiorDeg++;
      if (z + 1 < maze.height - 1 && isWalkableCell(maze, x, z + 1)) interiorDeg++;
      if (z - 1 > 0 && isWalkableCell(maze, x, z - 1)) interiorDeg++;
      totalEdgeSum += interiorDeg;

      if (deg >= 3) {
        intersections++;
        decisionPoints++;
      } else if (deg === 1) {
        deadEnds++;
      }
    }
  }

  const interiorEdges = Math.floor(totalEdgeSum / 2);
  const alternateRoutes = Math.max(0, interiorEdges - corridorCells + 1);

  return {
    shortestPathSteps: Math.max(0, shortestPathSteps),
    intersections,
    deadEnds,
    alternateRoutes,
    decisionPoints,
    corridorCells,
  };
}

export function validateMazeDefinition(maze: MazeDefinition): MazeValidationResult {
  const errors: string[] = [];

  if (!maze || typeof maze !== 'object') {
    return { valid: false, errors: ['Maze definition must be an object.'] };
  }

  if (!maze.id || typeof maze.id !== 'string' || !/^[a-zA-Z0-9_-]{3,48}$/.test(maze.id)) {
    errors.push(`Invalid maze id: "${String(maze.id)}"`);
  }

  if (!Number.isInteger(maze.order) || maze.order < 1 || maze.order > 99) {
    errors.push(`Invalid campaign order: ${String(maze.order)}`);
  }

  if (!maze.name || typeof maze.name !== 'string' || maze.name.trim().length < 2) {
    errors.push('Maze name must be at least 2 characters.');
  }

  if (!maze.description || typeof maze.description !== 'string' || maze.description.trim().length < 8) {
    errors.push('Maze description must be at least 8 characters.');
  }

  if (!maze.region || typeof maze.region !== 'string' || maze.region.trim().length < 2) {
    errors.push('Maze region is required.');
  }

  if (!VALID_DIFFICULTIES.has(maze.difficulty)) {
    errors.push(`Invalid difficulty "${String(maze.difficulty)}".`);
  }

  if (!VALID_MATERIAL_THEMES.has(maze.materialTheme)) {
    errors.push(`Invalid materialTheme "${String(maze.materialTheme)}".`);
  }
  if (!VALID_MATERIAL_THEMES.has(maze.floorTheme)) {
    errors.push(`Invalid floorTheme "${String(maze.floorTheme)}".`);
  }
  if (!VALID_MATERIAL_THEMES.has(maze.ceilingTheme)) {
    errors.push(`Invalid ceilingTheme "${String(maze.ceilingTheme)}".`);
  }
  if (!VALID_WEATHERS.has(maze.weather)) {
    errors.push(`Invalid weather "${String(maze.weather)}".`);
  }
  if (!VALID_AMBIENT_PROFILES.has(maze.ambientProfile)) {
    errors.push(`Invalid ambientProfile "${String(maze.ambientProfile)}".`);
  }
  if (!maze.lightingProfile || !maze.environment) {
    errors.push('Maze lightingProfile and environment configuration are required.');
  }

  if (!Number.isInteger(maze.width) || maze.width < 5 || maze.width > 61) {
    errors.push(`Invalid width: ${maze.width}`);
  }

  if (!Number.isInteger(maze.height) || maze.height < 5 || maze.height > 61) {
    errors.push(`Invalid height: ${maze.height}`);
  }

  const minWalkableWidth = PLAYER_RADIUS * 2.8;
  if (typeof maze.cellSize !== 'number' || maze.cellSize < minWalkableWidth || maze.cellSize > 12) {
    errors.push(
      `Invalid cellSize (${maze.cellSize}): corridor width must be >= ${minWalkableWidth.toFixed(2)}m for player collision radius.`,
    );
  }

  if (typeof maze.wallHeight !== 'number' || maze.wallHeight < 2.5 || maze.wallHeight > 12) {
    errors.push(`Invalid wallHeight: ${maze.wallHeight}`);
  }

  if (!Array.isArray(maze.layout) || maze.layout.length !== maze.height) {
    errors.push(
      `Layout row count (${Array.isArray(maze.layout) ? maze.layout.length : 0}) must match height (${maze.height}).`,
    );
    return { valid: false, errors };
  }

  if (
    !maze.entranceGate ||
    !Number.isInteger(maze.entranceGate.x) ||
    !Number.isInteger(maze.entranceGate.z) ||
    maze.entranceGate.z !== 0 ||
    maze.entranceGate.x <= 0 ||
    maze.entranceGate.x >= maze.width - 1
  ) {
    errors.push('Maze must define entranceGate on the north outer perimeter (z = 0).');
  }

  if (
    !maze.exitGate ||
    !Number.isInteger(maze.exitGate.x) ||
    !Number.isInteger(maze.exitGate.z) ||
    maze.exitGate.z !== maze.height - 1 ||
    maze.exitGate.x <= 0 ||
    maze.exitGate.x >= maze.width - 1
  ) {
    errors.push('Maze must define exitGate on the south outer perimeter (z = height - 1).');
  }

  const entranceKey = maze.entranceGate ? coordKey(maze.entranceGate) : '';
  const exitGateKey = maze.exitGate ? coordKey(maze.exitGate) : '';

  for (let z = 0; z < maze.height; z++) {
    const row = maze.layout[z];
    if (!Array.isArray(row) || row.length !== maze.width) {
      errors.push(`Row ${z} length must match width (${maze.width}).`);
      continue;
    }
    for (let x = 0; x < maze.width; x++) {
      const cell = row[x];
      if (cell !== 0 && cell !== 1 && cell !== 2 && cell !== 3) {
        errors.push(`Invalid cell value "${cell}" at (${x}, ${z}).`);
      }
      const isGate = `${x},${z}` === entranceKey || `${x},${z}` === exitGateKey;
      const isPerimeter = x === 0 || z === 0 || x === maze.width - 1 || z === maze.height - 1;
      if (isPerimeter && !isGate && cell !== 1) {
        errors.push(`Outer perimeter cell at (${x}, ${z}) must be a wall (1).`);
      }
      if (isGate && cell !== 0) {
        errors.push(`Gate opening at (${x}, ${z}) must be a corridor cell (0).`);
      }
    }
  }

  if (!Array.isArray(maze.spawns) || maze.spawns.length < 4) {
    errors.push('Maze must define at least 4 spawn coordinates for up to 4 players.');
  } else {
    const seenSpawns = new Set<string>();
    maze.spawns.forEach((spawn, idx) => {
      if (!spawn || !Number.isInteger(spawn.x) || !Number.isInteger(spawn.z)) {
        errors.push(`Spawn ${idx} must have integer x and z.`);
        return;
      }
      const inCourtyard = isInStartingCourtyard(maze, spawn.x, spawn.z);
      const inInterior =
        spawn.x > 0 && spawn.x < maze.width - 1 && spawn.z > 0 && spawn.z < maze.height - 1;
      if (!inCourtyard && !inInterior) {
        errors.push(`Spawn ${idx} (${spawn.x}, ${spawn.z}) is outside courtyard and interior.`);
      } else if (!isWalkableCell(maze, spawn.x, spawn.z)) {
        errors.push(`Spawn ${idx} (${spawn.x}, ${spawn.z}) is placed on a wall.`);
      }
      const key = coordKey(spawn);
      if (seenSpawns.has(key)) {
        errors.push(`Duplicate overlapping spawn at (${spawn.x}, ${spawn.z}).`);
      }
      seenSpawns.add(key);
    });
  }

  if (!maze.exit || !Number.isInteger(maze.exit.x) || !Number.isInteger(maze.exit.z)) {
    errors.push('Maze exit must have integer x and z.');
  } else {
    if (!isWalkableCell(maze, maze.exit.x, maze.exit.z)) {
      errors.push(`Exit (${maze.exit.x}, ${maze.exit.z}) is placed on a wall.`);
    }
    if (
      Array.isArray(maze.spawns) &&
      maze.spawns.some((s) => s.x === maze.exit.x && s.z === maze.exit.z)
    ) {
      errors.push('Exit cannot overlap a spawn position.');
    }
  }

  if (maze.checkpoints) {
    if (!Array.isArray(maze.checkpoints)) {
      errors.push('Checkpoints must be an array if provided.');
    } else {
      for (const cp of maze.checkpoints) {
        if (!isWalkableCell(maze, cp.x, cp.z)) {
          errors.push(`Checkpoint (${cp.x}, ${cp.z}) is placed on a wall.`);
        }
      }
    }
  }

  if (errors.length === 0 && maze.exit && Array.isArray(maze.spawns)) {
    const exitKey = coordKey(maze.exit);
    const checkpointKeys = new Set((maze.checkpoints ?? []).map(coordKey));

    for (let i = 0; i < maze.spawns.length; i++) {
      const start = maze.spawns[i];
      const visited = new Set<string>([coordKey(start)]);
      const queue: GridCoord[] = [start];

      while (queue.length > 0) {
        const curr = queue.shift()!;
        const neighbors: GridCoord[] = [
          { x: curr.x + 1, z: curr.z },
          { x: curr.x - 1, z: curr.z },
          { x: curr.x, z: curr.z + 1 },
          { x: curr.x, z: curr.z - 1 },
        ];
        for (const next of neighbors) {
          const nKey = coordKey(next);
          if (visited.has(nKey)) continue;
          const inInterior =
            next.x > 0 && next.x < maze.width - 1 && next.z > 0 && next.z < maze.height - 1;
          const isGate = nKey === entranceKey || nKey === exitGateKey;
          const inOutside =
            isInStartingCourtyard(maze, next.x, next.z) || isInExitAlcove(maze, next.x, next.z);
          if ((inInterior || isGate || inOutside) && isWalkableCell(maze, next.x, next.z)) {
            visited.add(nKey);
            queue.push(next);
          }
        }
      }

      if (!visited.has(exitKey)) {
        errors.push(
          `Exit (${maze.exit.x}, ${maze.exit.z}) is unreachable from spawn ${i} (${start.x}, ${start.z}).`,
        );
      }

      if (i === 0) {
        for (const cpKey of checkpointKeys) {
          if (!visited.has(cpKey)) {
            errors.push(`Checkpoint (${cpKey}) is unreachable from spawn 0.`);
          }
        }
      }
    }
  }

  const metrics = errors.length === 0 ? computeMazeMetrics(maze) : undefined;
  return {
    valid: errors.length === 0,
    errors,
    metrics,
  };
}

export function validateMazeCatalog(mazes: MazeDefinition[]): MazeValidationResult {
  const errors: string[] = [];
  const seenIds = new Set<string>();
  const seenOrders = new Set<number>();

  for (const maze of mazes) {
    if (seenIds.has(maze.id)) {
      errors.push(`Duplicate maze ID detected: "${maze.id}"`);
    }
    seenIds.add(maze.id);
    if (seenOrders.has(maze.order)) {
      errors.push(`Duplicate campaign order detected: ${maze.order}`);
    }
    seenOrders.add(maze.order);
    const res = validateMazeDefinition(maze);
    if (!res.valid) {
      errors.push(`[${maze.id}] ${res.errors.join('; ')}`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
