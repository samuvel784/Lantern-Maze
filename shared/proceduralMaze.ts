import { enrichMazeMechanics, pickRandomWeather } from './mazeMechanics.ts';
import { computeMazeMetrics, validateMazeDefinition } from './mazeValidator.ts';
import type {
  AmbientSoundProfile,
  GridCoord,
  MaterialThemeId,
  MazeDefinition,
  MazeDifficulty,
  MazeEnvironmentConfig,
  MazeLightingProfile,
  ProceduralMazeParams,
  ProceduralSizePreset,
  WeatherType,
} from './types.ts';

export function hashSeedString(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getDailyUtcDateKey(date: Date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDailySeedString(date: Date = new Date()): string {
  return `DAILY-${getDailyUtcDateKey(date).replace(/-/g, '')}`;
}

const DAILY_THEMES: MaterialThemeId[] = [
  'limestone',
  'sandstone',
  'basalt',
  'hedge_foliage',
  'ice',
  'obsidian',
  'wet_stone',
  'futuristic_metal',
];

const DAILY_WEATHERS: WeatherType[] = [
  'clear',
  'light_mist',
  'rain',
  'snow',
  'dust',
  'storm',
];

const DAILY_DIFFICULTIES: MazeDifficulty[] = ['Medium', 'Hard', 'Expert'];

export function getDailyMazeParams(date: Date = new Date()): ProceduralMazeParams {
  const dateKey = getDailyUtcDateKey(date);
  const seed = getDailySeedString(date);
  const rng = mulberry32(hashSeedString(seed));
  const difficulty = DAILY_DIFFICULTIES[Math.floor(rng() * DAILY_DIFFICULTIES.length)];
  const materialTheme = DAILY_THEMES[Math.floor(rng() * DAILY_THEMES.length)];
  const weather = DAILY_WEATHERS[Math.floor(rng() * DAILY_WEATHERS.length)];

  return {
    seed,
    difficulty,
    size: 'standard',
    materialTheme,
    weather,
    isDaily: true,
    dailyDateKey: dateKey,
  };
}

/** ISO week key like `2026-W50`, in UTC, used to keep everyone on the same weekly seed. */
export function getWeeklyWeekKey(date: Date = new Date()): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export function getWeeklySeedString(date: Date = new Date()): string {
  return `WEEKLY-${getWeeklyWeekKey(date)}`;
}

/** The Weekly Challenge: one deterministic maze and rule set shared by everyone that week. */
export function getWeeklyMazeParams(date: Date = new Date()): ProceduralMazeParams {
  const weekKey = getWeeklyWeekKey(date);
  const seed = getWeeklySeedString(date);
  const rng = mulberry32(hashSeedString(seed));
  const difficulty = DAILY_DIFFICULTIES[Math.floor(rng() * DAILY_DIFFICULTIES.length)];
  const materialTheme = DAILY_THEMES[Math.floor(rng() * DAILY_THEMES.length)];
  const weather = DAILY_WEATHERS[Math.floor(rng() * DAILY_WEATHERS.length)];
  return {
    seed,
    difficulty,
    size: 'standard',
    materialTheme,
    weather,
    isWeekly: true,
    weeklyWeekKey: weekKey,
  };
}

export function createRandomSeedCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'EXP-';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function getDimensionsForSize(size: ProceduralSizePreset): { width: number; height: number } {
  switch (size) {
    case 'compact':
      return { width: 15, height: 15 };
    case 'grand':
      return { width: 25, height: 25 };
    case 'standard':
    default:
      return { width: 19, height: 19 };
  }
}

export interface ThemeVisualPreset {
  region: string;
  floorTheme: MaterialThemeId;
  defaultWeather: WeatherType;
  ambientProfile: AmbientSoundProfile;
  environment: MazeEnvironmentConfig;
  lightingProfile: MazeLightingProfile;
}

export const THEME_PRESETS: Record<MaterialThemeId, ThemeVisualPreset> = {
  limestone: {
    region: 'Procedural Ruins',
    floorTheme: 'limestone',
    defaultWeather: 'clear',
    ambientProfile: 'ruins_wind',
    environment: {
      fogColor: '#13161c',
      fogDensity: 0.02,
      ambientIntensity: 0.56,
      torchColor: '#ffaa55',
      exitColor: '#f4c55b',
      skyColor: '#1d2430',
      accentColor: '#d4a037',
    },
    lightingProfile: {
      hemisphereSkyColor: '#c9d7e8',
      hemisphereGroundColor: '#4c453a',
      directionalColor: '#ffe7c2',
      directionalIntensity: 0.72,
      localLightColor: '#ffaa55',
      emissiveAccentColor: '#d4a037',
      emissiveIntensity: 0.75,
    },
  },
  sandstone: {
    region: 'Sunlit Dune Citadel',
    floorTheme: 'sandstone',
    defaultWeather: 'dust',
    ambientProfile: 'desert_gale',
    environment: {
      fogColor: '#231b12',
      fogDensity: 0.024,
      ambientIntensity: 0.62,
      torchColor: '#ffb347',
      exitColor: '#fde047',
      skyColor: '#362719',
      accentColor: '#f59e0b',
    },
    lightingProfile: {
      hemisphereSkyColor: '#fde68a',
      hemisphereGroundColor: '#5c4028',
      directionalColor: '#ffd99e',
      directionalIntensity: 0.85,
      localLightColor: '#ffb347',
      emissiveAccentColor: '#f59e0b',
      emissiveIntensity: 0.8,
    },
  },
  basalt: {
    region: 'Basalt Watch',
    floorTheme: 'basalt',
    defaultWeather: 'light_mist',
    ambientProfile: 'catacombs_drip',
    environment: {
      fogColor: '#11161e',
      fogDensity: 0.025,
      ambientIntensity: 0.5,
      torchColor: '#fb923c',
      exitColor: '#38bdf8',
      skyColor: '#17202d',
      accentColor: '#38bdf8',
    },
    lightingProfile: {
      hemisphereSkyColor: '#9fb4c8',
      hemisphereGroundColor: '#2a2e38',
      directionalColor: '#dbeafe',
      directionalIntensity: 0.66,
      localLightColor: '#fb923c',
      emissiveAccentColor: '#38bdf8',
      emissiveIntensity: 0.85,
    },
  },
  obsidian: {
    region: 'Obsidian Spire',
    floorTheme: 'obsidian',
    defaultWeather: 'ash',
    ambientProfile: 'volcanic_rumble',
    environment: {
      fogColor: '#1a1110',
      fogDensity: 0.028,
      ambientIntensity: 0.48,
      torchColor: '#ff7847',
      exitColor: '#fb923c',
      skyColor: '#261412',
      accentColor: '#f97316',
    },
    lightingProfile: {
      hemisphereSkyColor: '#fca5a5',
      hemisphereGroundColor: '#241414',
      directionalColor: '#fed7aa',
      directionalIntensity: 0.62,
      localLightColor: '#ff7847',
      emissiveAccentColor: '#f97316',
      emissiveIntensity: 0.9,
    },
  },
  concrete: {
    region: 'Perimeter Sector',
    floorTheme: 'concrete',
    defaultWeather: 'heavy_fog',
    ambientProfile: 'bunker_vent',
    environment: {
      fogColor: '#161b20',
      fogDensity: 0.026,
      ambientIntensity: 0.54,
      torchColor: '#fde68a',
      exitColor: '#34d399',
      skyColor: '#202830',
      accentColor: '#34d399',
    },
    lightingProfile: {
      hemisphereSkyColor: '#cbd5e1',
      hemisphereGroundColor: '#334155',
      directionalColor: '#e2e8f0',
      directionalIntensity: 0.68,
      localLightColor: '#fde68a',
      emissiveAccentColor: '#34d399',
      emissiveIntensity: 0.82,
    },
  },
  steel: {
    region: 'Foundry Yard',
    floorTheme: 'steel',
    defaultWeather: 'storm',
    ambientProfile: 'foundry_machinery',
    environment: {
      fogColor: '#131822',
      fogDensity: 0.025,
      ambientIntensity: 0.52,
      torchColor: '#facc15',
      exitColor: '#38bdf8',
      skyColor: '#1b2333',
      accentColor: '#38bdf8',
    },
    lightingProfile: {
      hemisphereSkyColor: '#bae6fd',
      hemisphereGroundColor: '#1e293b',
      directionalColor: '#e0f2fe',
      directionalIntensity: 0.7,
      localLightColor: '#facc15',
      emissiveAccentColor: '#38bdf8',
      emissiveIntensity: 0.85,
    },
  },
  rusted_steel: {
    region: 'Ironworks Labyrinth',
    floorTheme: 'concrete',
    defaultWeather: 'rain',
    ambientProfile: 'foundry_machinery',
    environment: {
      fogColor: '#17171a',
      fogDensity: 0.026,
      ambientIntensity: 0.52,
      torchColor: '#fb923c',
      exitColor: '#fbbf24',
      skyColor: '#221f24',
      accentColor: '#f59e0b',
    },
    lightingProfile: {
      hemisphereSkyColor: '#cbd5e1',
      hemisphereGroundColor: '#382c26',
      directionalColor: '#fde68a',
      directionalIntensity: 0.65,
      localLightColor: '#fb923c',
      emissiveAccentColor: '#f59e0b',
      emissiveIntensity: 0.8,
    },
  },
  wood: {
    region: 'Timber Palisade',
    floorTheme: 'wood',
    defaultWeather: 'rain',
    ambientProfile: 'timber_storm',
    environment: {
      fogColor: '#171411',
      fogDensity: 0.022,
      ambientIntensity: 0.55,
      torchColor: '#ffad5c',
      exitColor: '#fbbf24',
      skyColor: '#222126',
      accentColor: '#d97706',
    },
    lightingProfile: {
      hemisphereSkyColor: '#e2d8c8',
      hemisphereGroundColor: '#3f3021',
      directionalColor: '#ffedd5',
      directionalIntensity: 0.72,
      localLightColor: '#ffad5c',
      emissiveAccentColor: '#d97706',
      emissiveIntensity: 0.78,
    },
  },
  tree_bark: {
    region: 'Briarwood Canopy',
    floorTheme: 'wet_stone',
    defaultWeather: 'rain',
    ambientProfile: 'forest_rain',
    environment: {
      fogColor: '#101916',
      fogDensity: 0.024,
      ambientIntensity: 0.52,
      torchColor: '#facc15',
      exitColor: '#6ee7b7',
      skyColor: '#182822',
      accentColor: '#10b981',
    },
    lightingProfile: {
      hemisphereSkyColor: '#bbf7d0',
      hemisphereGroundColor: '#1f3327',
      directionalColor: '#dcfce7',
      directionalIntensity: 0.68,
      localLightColor: '#facc15',
      emissiveAccentColor: '#10b981',
      emissiveIntensity: 0.8,
    },
  },
  hedge_foliage: {
    region: 'Royal Hedge Gardens',
    floorTheme: 'limestone',
    defaultWeather: 'light_mist',
    ambientProfile: 'forest_rain',
    environment: {
      fogColor: '#121b17',
      fogDensity: 0.02,
      ambientIntensity: 0.58,
      torchColor: '#fde68a',
      exitColor: '#6ee7b7',
      skyColor: '#1b2b24',
      accentColor: '#34d399',
    },
    lightingProfile: {
      hemisphereSkyColor: '#d1fae5',
      hemisphereGroundColor: '#283c30',
      directionalColor: '#fef3c7',
      directionalIntensity: 0.78,
      localLightColor: '#fde68a',
      emissiveAccentColor: '#34d399',
      emissiveIntensity: 0.78,
    },
  },
  ice: {
    region: 'Glacial Expanse',
    floorTheme: 'ice',
    defaultWeather: 'snow',
    ambientProfile: 'glacier_wind',
    environment: {
      fogColor: '#162230',
      fogDensity: 0.021,
      ambientIntensity: 0.64,
      torchColor: '#fef08a',
      exitColor: '#67e8f9',
      skyColor: '#1d3247',
      accentColor: '#38bdf8',
    },
    lightingProfile: {
      hemisphereSkyColor: '#e0f2fe',
      hemisphereGroundColor: '#334e68',
      directionalColor: '#f0f9ff',
      directionalIntensity: 0.82,
      localLightColor: '#fef08a',
      emissiveAccentColor: '#38bdf8',
      emissiveIntensity: 0.86,
    },
  },
  wet_stone: {
    region: 'Sunken Aqueduct',
    floorTheme: 'wet_stone',
    defaultWeather: 'rain',
    ambientProfile: 'sewer_flow',
    environment: {
      fogColor: '#101820',
      fogDensity: 0.025,
      ambientIntensity: 0.52,
      torchColor: '#fbbf24',
      exitColor: '#34d399',
      skyColor: '#16232e',
      accentColor: '#2dd4bf',
    },
    lightingProfile: {
      hemisphereSkyColor: '#bae6fd',
      hemisphereGroundColor: '#1f2933',
      directionalColor: '#e0f2fe',
      directionalIntensity: 0.68,
      localLightColor: '#fbbf24',
      emissiveAccentColor: '#2dd4bf',
      emissiveIntensity: 0.85,
    },
  },
  futuristic_metal: {
    region: 'Chrono Array',
    floorTheme: 'futuristic_metal',
    defaultWeather: 'clear',
    ambientProfile: 'facility_pulse',
    environment: {
      fogColor: '#0e1622',
      fogDensity: 0.02,
      ambientIntensity: 0.58,
      torchColor: '#67e8f9',
      exitColor: '#f4c55b',
      skyColor: '#132033',
      accentColor: '#22d3ee',
    },
    lightingProfile: {
      hemisphereSkyColor: '#cffafe',
      hemisphereGroundColor: '#1e293b',
      directionalColor: '#e0f2fe',
      directionalIntensity: 0.74,
      localLightColor: '#67e8f9',
      emissiveAccentColor: '#22d3ee',
      emissiveIntensity: 0.92,
    },
  },
};

export function generateProceduralMaze(params: ProceduralMazeParams): MazeDefinition {
  const normalizedSeed = (params.seed || 'MAZE-THREE').trim().toUpperCase();
  const rng = mulberry32(hashSeedString(`${normalizedSeed}:${params.size}:${params.difficulty}`));
  const { width, height } = getDimensionsForSize(params.size);
  const theme = THEME_PRESETS[params.materialTheme] ?? THEME_PRESETS.limestone;

  const layout: number[][] = Array.from({ length: height }, () =>
    Array.from({ length: width }, () => 1),
  );

  // Carve spanning tree across odd cells
  const startCell: GridCoord = { x: 1, z: 1 };
  layout[startCell.z][startCell.x] = 0;
  const stack: GridCoord[] = [startCell];

  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const dirs: GridCoord[] = [
      { x: 2, z: 0 },
      { x: -2, z: 0 },
      { x: 0, z: 2 },
      { x: 0, z: -2 },
    ];

    // Fisher-Yates shuffle with deterministic rng
    for (let i = dirs.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [dirs[i], dirs[j]] = [dirs[j], dirs[i]];
    }

    let carved = false;
    for (const d of dirs) {
      const nx = current.x + d.x;
      const nz = current.z + d.z;
      if (nx > 0 && nx < width - 1 && nz > 0 && nz < height - 1 && layout[nz][nx] === 1) {
        layout[current.z + d.z / 2][current.x + d.x / 2] = 0;
        layout[nz][nx] = 0;
        stack.push({ x: nx, z: nz });
        carved = true;
        break;
      }
    }

    if (!carved) {
      stack.pop();
    }
  }

  // Braided loop openings: convert some dead-ends into tactical loops based on difficulty
  const braidRate =
    params.difficulty === 'Easy'
      ? 0.34
      : params.difficulty === 'Medium'
        ? 0.25
        : params.difficulty === 'Hard'
          ? 0.18
          : 0.12;

  for (let z = 1; z < height - 1; z += 2) {
    for (let x = 1; x < width - 1; x += 2) {
      if (layout[z][x] !== 0) continue;
      const openNeighbors: GridCoord[] = [];
      const wallNeighbors: { wall: GridCoord; dest: GridCoord }[] = [];
      const cardinals: GridCoord[] = [
        { x: 1, z: 0 },
        { x: -1, z: 0 },
        { x: 0, z: 1 },
        { x: 0, z: -1 },
      ];
      for (const c of cardinals) {
        const wx = x + c.x;
        const wz = z + c.z;
        const dx = x + c.x * 2;
        const dz = z + c.z * 2;
        if (dx <= 0 || dx >= width - 1 || dz <= 0 || dz >= height - 1) continue;
        if (layout[wz][wx] === 0) {
          openNeighbors.push({ x: wx, z: wz });
        } else if (layout[dz][dx] === 0) {
          wallNeighbors.push({ wall: { x: wx, z: wz }, dest: { x: dx, z: dz } });
        }
      }

      if (openNeighbors.length === 1 && wallNeighbors.length > 0 && rng() < braidRate) {
        const pick = wallNeighbors[Math.floor(rng() * wallNeighbors.length)];
        layout[pick.wall.z][pick.wall.x] = 0;
      }
    }
  }

  // Open north entrance & south exit gates on valid odd perimeter tiles
  const entranceGate: GridCoord = { x: 1, z: 0 };
  const exitGate: GridCoord = { x: width - 2, z: height - 1 };
  layout[entranceGate.z][entranceGate.x] = 0;
  layout[1][entranceGate.x] = 0;
  layout[exitGate.z][exitGate.x] = 0;
  layout[height - 2][exitGate.x] = 0;

  // Place 3 checkpoints along interior open tiles
  const interiorWalkables: GridCoord[] = [];
  for (let z = 2; z < height - 2; z++) {
    for (let x = 2; x < width - 2; x++) {
      if (layout[z][x] === 0) {
        interiorWalkables.push({ x, z });
      }
    }
  }

  const checkpoints: GridCoord[] = [];
  const cpCount = Math.min(3, Math.floor(interiorWalkables.length / 8));
  for (let i = 0; i < cpCount; i++) {
    const idx = Math.floor(((i + 1) / (cpCount + 1)) * interiorWalkables.length);
    const cp = interiorWalkables[Math.min(interiorWalkables.length - 1, idx)];
    if (cp && layout[cp.z][cp.x] === 0) {
      layout[cp.z][cp.x] = 2;
      checkpoints.push(cp);
    }
  }

  const spawns: GridCoord[] = [
    { x: 1, z: -1 },
    { x: 2, z: -1 },
    { x: 0, z: -2 },
    { x: 2, z: -2 },
  ];
  const exit: GridCoord = { x: exitGate.x, z: height + 1 };

  const safeIdSuffix = normalizedSeed.replace(/[^A-Z0-9_-]/g, '').slice(0, 18) || 'SEED';
  const id = params.isDaily
    ? `daily_${(params.dailyDateKey || getDailyUtcDateKey()).replace(/-/g, '')}`
    : params.isWeekly
      ? `weekly_${(params.weeklyWeekKey || getWeeklyWeekKey()).replace(/[^0-9A-Za-z]/g, '')}`
      : `proc_${safeIdSuffix}`;

  const rawMaze: MazeDefinition = {
    id,
    order: 99,
    name: params.isDaily
      ? `Daily Trial · ${params.dailyDateKey || getDailyUtcDateKey()}`
      : params.isWeekly
        ? `Weekly Challenge · ${params.weeklyWeekKey || getWeeklyWeekKey()}`
        : `Endless · ${normalizedSeed}`,
    description: params.isDaily
      ? `Today's deterministic ${width}x${height} ${params.materialTheme.replace(/_/g, ' ')} daily challenge seed.`
      : params.isWeekly
        ? `This week's shared ${width}x${height} ${params.materialTheme.replace(/_/g, ' ')} challenge. Everyone gets the same maze.`
        : `Seeded ${width}x${height} procedural ${params.materialTheme.replace(/_/g, ' ')} labyrinth (${normalizedSeed}).`,
    region: theme.region,
    difficulty: params.difficulty,
    width,
    height,
    cellSize: 4,
    wallHeight: params.difficulty === 'Nightmare' ? 9.0 : 8.0,
    layout,
    entranceGate,
    exitGate,
    spawns,
    exit,
    checkpoints,
    materialTheme: params.materialTheme,
    floorTheme: theme.floorTheme,
    ceilingTheme: params.materialTheme,
    // No player weather choice: a seed always keeps the same weather.
    weather: params.weather ?? pickRandomWeather(normalizedSeed),
    ambientProfile: theme.ambientProfile,
    lightingProfile: theme.lightingProfile,
    environment: theme.environment,
    isProcedural: true,
    seed: normalizedSeed,
    isDaily: Boolean(params.isDaily),
    dailyDateKey: params.dailyDateKey,
  };

  rawMaze.metrics = computeMazeMetrics(rawMaze);

  const validation = validateMazeDefinition(rawMaze);
  if (!validation.valid) {
    throw new Error(`Generated procedural maze failed validation: ${validation.errors.join('; ')}`);
  }

  return enrichMazeMechanics(rawMaze);
}
