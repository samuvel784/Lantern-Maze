import { computeParTimesMs, enrichMazeMechanics } from './mazeMechanics.ts';
import { computeMazeMetrics, validateMazeDefinition } from './mazeValidator.ts';
import { THEME_PRESETS, hashSeedString, mulberry32 } from './proceduralMaze.ts';
import type {
  GridCoord,
  MaterialThemeId,
  MazeDefinition,
  MazeDifficulty,
  MazeGateDefinition,
  WeatherType,
} from './types.ts';

/** How the corridors are shaped. */
export type MazeStyle = 'classic' | 'bushy' | 'braid' | 'rings' | 'rooms' | 'cave';

/**
 * What the player has to do:
 * - escape: walk from the entrance end to the far end (edge to edge)
 * - center_out: you start in the middle and must find your way out
 * - core_run: from outside to the hidden marble, then back out to the gate
 */
export type MazeObjective = 'escape' | 'center_out' | 'core_run';

export interface StyledMazeSpec {
  id: string;
  order: number;
  name: string;
  description: string;
  style: MazeStyle;
  objective: MazeObjective;
  /** Odd number. Rings need (size - 1) / 2 to be even: 17, 21, 25, 29, 33. */
  size: number;
  seed: string;
  theme: MaterialThemeId;
  difficulty: MazeDifficulty;
  weather?: WeatherType;
  /** Aim for a solution about this many steps long (the best of several variations is kept). */
  targetSteps?: number;
}

type Rng = () => number;
type Grid = number[][];

const DIRS4: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

function blankGrid(w: number, h: number, value = 1): Grid {
  return Array.from({ length: h }, () => Array.from({ length: w }, () => value));
}

function shuffle<T>(arr: T[], rng: Rng): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const inInterior = (x: number, z: number, w: number, h: number) => x > 0 && x < w - 1 && z > 0 && z < h - 1;

// ---------------------------------------------------------------------------------------------
// Layout generators
// ---------------------------------------------------------------------------------------------

/** Long winding corridors (recursive backtracker). */
function genClassic(w: number, h: number, rng: Rng): Grid {
  const L = blankGrid(w, h);
  L[1][1] = 0;
  const stack: GridCoord[] = [{ x: 1, z: 1 }];
  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const dirs = shuffle([[2, 0], [-2, 0], [0, 2], [0, -2]] as [number, number][], rng);
    let carved = false;
    for (const [dx, dz] of dirs) {
      const nx = cur.x + dx;
      const nz = cur.z + dz;
      if (inInterior(nx, nz, w, h) && L[nz][nx] === 1) {
        L[cur.z + dz / 2][cur.x + dx / 2] = 0;
        L[nz][nx] = 0;
        stack.push({ x: nx, z: nz });
        carved = true;
        break;
      }
    }
    if (!carved) stack.pop();
  }
  return L;
}

/** Many short branches and dead ends (randomized Prim). */
function genBushy(w: number, h: number, rng: Rng): Grid {
  const L = blankGrid(w, h);
  L[1][1] = 0;
  const frontier: Array<[number, number, number, number]> = [];
  const pushNeighbors = (x: number, z: number) => {
    for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2]] as [number, number][]) {
      const nx = x + dx;
      const nz = z + dz;
      if (inInterior(nx, nz, w, h) && L[nz][nx] === 1) frontier.push([nx, nz, x + dx / 2, z + dz / 2]);
    }
  };
  pushNeighbors(1, 1);
  while (frontier.length > 0) {
    const idx = Math.floor(rng() * frontier.length);
    const [nx, nz, wx, wz] = frontier[idx];
    frontier[idx] = frontier[frontier.length - 1];
    frontier.pop();
    if (L[nz][nx] === 0) continue;
    L[wz][wx] = 0;
    L[nz][nx] = 0;
    pushNeighbors(nx, nz);
  }
  return L;
}

/** Turns dead ends into loops, so there are fewer dead ends and more route choices. */
function braidDeadEnds(L: Grid, w: number, h: number, rng: Rng, rate: number): void {
  for (let z = 1; z < h - 1; z += 2) {
    for (let x = 1; x < w - 1; x += 2) {
      if (L[z][x] !== 0) continue;
      let open = 0;
      const walls: Array<[number, number]> = [];
      for (const [dx, dz] of DIRS4) {
        const wx = x + dx;
        const wz = z + dz;
        const ox = x + dx * 2;
        const oz = z + dz * 2;
        if (!inInterior(ox, oz, w, h)) continue;
        if (L[wz][wx] === 0) open++;
        else if (L[oz][ox] === 0) walls.push([wx, wz]);
      }
      if (open === 1 && walls.length > 0 && rng() < rate) {
        const [wx, wz] = walls[Math.floor(rng() * walls.length)];
        L[wz][wx] = 0;
      }
    }
  }
}

function labelRegions(L: Grid, w: number, h: number): { id: number[][]; sizes: number[] } {
  const id = Array.from({ length: h }, () => Array.from({ length: w }, () => -1));
  const sizes: number[] = [];
  for (let z = 1; z < h - 1; z++) {
    for (let x = 1; x < w - 1; x++) {
      if (L[z][x] === 1 || id[z][x] !== -1) continue;
      const label = sizes.length;
      let size = 0;
      const queue: Array<[number, number]> = [[x, z]];
      id[z][x] = label;
      while (queue.length > 0) {
        const [cx, cz] = queue.pop()!;
        size++;
        for (const [dx, dz] of DIRS4) {
          const nx = cx + dx;
          const nz = cz + dz;
          if (inInterior(nx, nz, w, h) && L[nz][nx] !== 1 && id[nz][nx] === -1) {
            id[nz][nx] = label;
            queue.push([nx, nz]);
          }
        }
      }
      sizes.push(size);
    }
  }
  return { id, sizes };
}

/** Joins separate open regions by carving the shortest tunnel from the smallest one to any other. */
function connectAllRegions(L: Grid, w: number, h: number): void {
  for (let guard = 0; guard < 200; guard++) {
    const { id, sizes } = labelRegions(L, w, h);
    if (sizes.length <= 1) return;
    let smallest = 0;
    for (let i = 1; i < sizes.length; i++) if (sizes[i] < sizes[smallest]) smallest = i;

    const parent = new Map<number, number>();
    const queue: Array<[number, number]> = [];
    for (let z = 1; z < h - 1; z++) {
      for (let x = 1; x < w - 1; x++) {
        if (id[z][x] === smallest) {
          queue.push([x, z]);
          parent.set(z * w + x, -1);
        }
      }
    }
    let found = -1;
    for (let qi = 0; qi < queue.length && found < 0; qi++) {
      const [cx, cz] = queue[qi];
      for (const [dx, dz] of DIRS4) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (!inInterior(nx, nz, w, h)) continue;
        const key = nz * w + nx;
        if (parent.has(key)) continue;
        parent.set(key, cz * w + cx);
        if (id[nz][nx] !== -1 && id[nz][nx] !== smallest) {
          found = key;
          break;
        }
        queue.push([nx, nz]);
      }
    }
    if (found < 0) return;
    let cur = found;
    while (cur !== -1) {
      L[Math.floor(cur / w)][cur % w] = 0;
      cur = parent.get(cur) ?? -1;
    }
  }
}

/** Concentric square rings joined by random gaps, with a chamber in the middle. Needs square, (size-1)/2 even. */
function genRings(w: number, h: number, rng: Rng): Grid {
  const L = blankGrid(w, h);
  const m = Math.floor((Math.min(w, h) - 1) / 2);
  const insetOf = (x: number, z: number) => Math.min(x, z, w - 1 - x, h - 1 - z);
  const ringInsets: number[] = [];
  for (let r = 1; r <= m - 3; r += 2) ringInsets.push(r);

  for (let z = 1; z < h - 1; z++) {
    for (let x = 1; x < w - 1; x++) {
      const ins = insetOf(x, z);
      if (ringInsets.includes(ins) || ins >= m - 1) L[z][x] = 0;
    }
  }

  // Cut every ring into arcs with a few plugs.
  for (const r of ringInsets) {
    const cells: Array<[number, number]> = [];
    for (let x = r; x <= w - 1 - r; x++) cells.push([x, r]);
    for (let z = r + 1; z <= h - 1 - r; z++) cells.push([w - 1 - r, z]);
    for (let x = w - 2 - r; x >= r; x--) cells.push([x, h - 1 - r]);
    for (let z = h - 2 - r; z > r; z--) cells.push([r, z]);
    const plugCount = 3 + Math.floor(rng() * 3);
    const step = Math.floor(cells.length / plugCount);
    for (let p = 0; p < plugCount; p++) {
      const base = p * step + Math.floor(rng() * Math.max(1, step - 2)) + 1;
      const [px, pz] = cells[base % cells.length];
      L[pz][px] = 1;
    }
  }

  // Link neighbouring arcs through the wall between rings (random spanning tree, plus a few extra loops).
  const { id, sizes } = labelRegions(L, w, h);
  const uf = Array.from({ length: sizes.length }, (_, i) => i);
  const find = (a: number): number => (uf[a] === a ? a : (uf[a] = find(uf[a])));

  const candidates: Array<{ x: number; z: number; a: number; b: number }> = [];
  for (const r of ringInsets) {
    const wallIns = r + 1;
    for (let z = wallIns; z <= h - 1 - wallIns; z++) {
      for (let x = wallIns; x <= w - 1 - wallIns; x++) {
        if (insetOf(x, z) !== wallIns) continue;
        let outer: [number, number] | null = null;
        let inner: [number, number] | null = null;
        if (z === wallIns && x > wallIns && x < w - 1 - wallIns) {
          outer = [x, z - 1];
          inner = [x, z + 1];
        } else if (z === h - 1 - wallIns && x > wallIns && x < w - 1 - wallIns) {
          outer = [x, z + 1];
          inner = [x, z - 1];
        } else if (x === wallIns && z > wallIns && z < h - 1 - wallIns) {
          outer = [x - 1, z];
          inner = [x + 1, z];
        } else if (x === w - 1 - wallIns && z > wallIns && z < h - 1 - wallIns) {
          outer = [x + 1, z];
          inner = [x - 1, z];
        }
        if (!outer || !inner) continue;
        const a = id[outer[1]][outer[0]];
        const b = id[inner[1]][inner[0]];
        if (a >= 0 && b >= 0) candidates.push({ x, z, a, b });
      }
    }
  }
  shuffle(candidates, rng);
  for (const c of candidates) {
    const ra = find(c.a);
    const rb = find(c.b);
    if (ra !== rb) {
      L[c.z][c.x] = 0;
      uf[ra] = rb;
    } else if (rng() < 0.08) {
      L[c.z][c.x] = 0;
    }
  }
  connectAllRegions(L, w, h);
  return L;
}

/** Rectangular halls joined by narrow corridors, like a castle or dungeon. */
function genRooms(w: number, h: number, rng: Rng): Grid {
  const L = blankGrid(w, h);
  interface Room {
    x: number;
    z: number;
    rw: number;
    rh: number;
  }
  const rooms: Room[] = [];
  const target = Math.max(6, Math.floor((w * h) / 42));
  for (let attempt = 0; attempt < 240 && rooms.length < target; attempt++) {
    const rw = rng() < 0.7 ? 3 : 5;
    const rh = rng() < 0.7 ? 3 : 5;
    const x = 1 + 2 * Math.floor((rng() * (w - rw - 1)) / 2);
    const z = 1 + 2 * Math.floor((rng() * (h - rh - 1)) / 2);
    if (x + rw > w - 1 || z + rh > h - 1) continue;
    const overlaps = rooms.some(
      (r) => x < r.x + r.rw + 2 && x + rw + 2 > r.x && z < r.z + r.rh + 2 && z + rh + 2 > r.z,
    );
    if (overlaps) continue;
    rooms.push({ x, z, rw, rh });
    for (let zz = z; zz < z + rh; zz++) for (let xx = x; xx < x + rw; xx++) L[zz][xx] = 0;
    if (rw === 5 && rh === 5) L[z + 2][x + 2] = 1; // a pillar in the middle of big halls
  }
  const centers = rooms.map((r) => ({ x: r.x + Math.floor(r.rw / 2), z: r.z + Math.floor(r.rh / 2) }));
  const carve = (a: GridCoord, b: GridCoord) => {
    let { x, z } = a;
    const horizontalFirst = rng() < 0.5;
    const stepX = () => {
      while (x !== b.x) {
        x += Math.sign(b.x - x);
        if (inInterior(x, z, w, h)) L[z][x] = 0;
      }
    };
    const stepZ = () => {
      while (z !== b.z) {
        z += Math.sign(b.z - z);
        if (inInterior(x, z, w, h)) L[z][x] = 0;
      }
    };
    if (horizontalFirst) {
      stepX();
      stepZ();
    } else {
      stepZ();
      stepX();
    }
  };
  const joined = new Set<number>([0]);
  while (joined.size < centers.length) {
    let best: [number, number] | null = null;
    let bestDist = Infinity;
    for (const a of joined) {
      for (let b = 0; b < centers.length; b++) {
        if (joined.has(b)) continue;
        const d = Math.abs(centers[a].x - centers[b].x) + Math.abs(centers[a].z - centers[b].z);
        if (d < bestDist) {
          bestDist = d;
          best = [a, b];
        }
      }
    }
    if (!best) break;
    carve(centers[best[0]], centers[best[1]]);
    joined.add(best[1]);
  }
  for (let extra = 0; extra < Math.max(1, Math.floor(centers.length / 4)); extra++) {
    const a = Math.floor(rng() * centers.length);
    const b = Math.floor(rng() * centers.length);
    if (a !== b) carve(centers[a], centers[b]);
  }
  addDeadEndSpurs(L, w, h, rng, Math.floor((w * h) / 30));
  connectAllRegions(L, w, h);
  return L;
}

/** Carves short blind corridors off existing passages, so there are wrong turns to explore. */
function addDeadEndSpurs(L: Grid, w: number, h: number, rng: Rng, count: number): void {
  for (let i = 0; i < count; i++) {
    const x = 2 + Math.floor(rng() * (w - 4));
    const z = 2 + Math.floor(rng() * (h - 4));
    if (L[z][x] !== 0) continue;
    const [dx, dz] = DIRS4[Math.floor(rng() * 4)];
    const length = 2 + Math.floor(rng() * 4);
    let cx = x;
    let cz = z;
    for (let step = 0; step < length; step++) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (!inInterior(nx, nz, w, h) || L[nz][nx] !== 1) break;
      // Do not break into another passage: the cells beside and ahead must be walls.
      const aheadX = nx + dx;
      const aheadZ = nz + dz;
      if (inInterior(aheadX, aheadZ, w, h) && L[aheadZ][aheadX] !== 1) break;
      if (L[nz + dz][nx + dx] !== 1 || L[nz - dz][nx - dx] !== 1) break;
      L[nz][nx] = 0;
      cx = nx;
      cz = nz;
    }
  }
}

/** Natural caverns with winding, uneven passages (cellular automata). */
function genCave(w: number, h: number, rng: Rng): Grid {
  for (let attempt = 0; attempt < 14; attempt++) {
    let L = blankGrid(w, h);
    for (let z = 1; z < h - 1; z++) for (let x = 1; x < w - 1; x++) L[z][x] = rng() < 0.56 ? 1 : 0;
    for (let iter = 0; iter < 4; iter++) {
      const next = blankGrid(w, h);
      for (let z = 1; z < h - 1; z++) {
        for (let x = 1; x < w - 1; x++) {
          let walls = 0;
          for (let dz = -1; dz <= 1; dz++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dz === 0) continue;
              if (L[z + dz][x + dx] === 1) walls++;
            }
          }
          next[z][x] = walls >= 5 ? 1 : 0;
        }
      }
      L = next;
    }
    const { id, sizes } = labelRegions(L, w, h);
    if (sizes.length === 0) continue;
    let biggest = 0;
    for (let i = 1; i < sizes.length; i++) if (sizes[i] > sizes[biggest]) biggest = i;
    const interior = (w - 2) * (h - 2);
    if (sizes[biggest] < interior * 0.26) continue;
    for (let z = 1; z < h - 1; z++) for (let x = 1; x < w - 1; x++) if (id[z][x] !== biggest) L[z][x] = 1;
    addDeadEndSpurs(L, w, h, rng, Math.floor((w * h) / 40));
    return L;
  }
  // Fallback: a winding maze is always valid.
  return genClassic(w, h, rng);
}

function carveChamber(L: Grid, w: number, h: number): GridCoord {
  const cx = Math.floor(w / 2);
  const cz = Math.floor(h / 2);
  for (let z = cz - 1; z <= cz + 1; z++) for (let x = cx - 1; x <= cx + 1; x++) L[z][x] = 0;
  return { x: cx, z: cz };
}

// ---------------------------------------------------------------------------------------------
// Assembly
// ---------------------------------------------------------------------------------------------

function buildOnce(spec: StyledMazeSpec, seed: string): MazeDefinition {
  const w = spec.size;
  const h = spec.size;
  const rng = mulberry32(hashSeedString(`${seed}:${spec.style}:${spec.objective}:${w}`));

  let L: Grid;
  switch (spec.style) {
    case 'bushy':
      L = genBushy(w, h, rng);
      break;
    case 'braid':
      L = genClassic(w, h, rng);
      braidDeadEnds(L, w, h, rng, 0.9);
      break;
    case 'rings':
      L = genRings(w, h, rng);
      break;
    case 'rooms':
      L = genRooms(w, h, rng);
      break;
    case 'cave':
      L = genCave(w, h, rng);
      break;
    case 'classic':
    default:
      L = genClassic(w, h, rng);
      braidDeadEnds(L, w, h, rng, 0.2);
      break;
  }

  const chamber = carveChamber(L, w, h); // every style gets a central chamber (start room or marble room)
  connectAllRegions(L, w, h);

  // Pick the entrance (north) and exit (south) gates: exit as far across as possible.
  const oddXs: number[] = [];
  for (let x = 1; x < w - 1; x += 2) oddXs.push(x);
  const openTop = oddXs.filter((x) => L[1][x] === 0);
  const entranceX = (openTop.length > 0 ? openTop : oddXs)[Math.floor(rng() * (openTop.length > 0 ? openTop.length : oddXs.length))];
  const openBottom = oddXs.filter((x) => L[h - 2][x] === 0);
  const exitPool = (openBottom.length > 0 ? openBottom : oddXs).slice().sort(
    (a, b) => Math.abs(b - entranceX) - Math.abs(a - entranceX),
  );
  const exitX = exitPool[Math.floor(rng() * Math.min(3, exitPool.length))];

  const entranceGate: GridCoord = { x: entranceX, z: 0 };
  const exitGate: GridCoord = { x: exitX, z: h - 1 };
  L[0][entranceX] = 0;
  L[1][entranceX] = 0;
  L[h - 1][exitX] = 0;
  L[h - 2][exitX] = 0;
  connectAllRegions(L, w, h);

  // Checkpoints: three braziers on open interior tiles away from the chamber.
  const walkables: GridCoord[] = [];
  for (let z = 2; z < h - 2; z++) {
    for (let x = 2; x < w - 2; x++) {
      if (L[z][x] !== 0) continue;
      if (Math.abs(x - chamber.x) <= 2 && Math.abs(z - chamber.z) <= 2) continue;
      walkables.push({ x, z });
    }
  }
  const checkpoints: GridCoord[] = [];
  const cpCount = Math.min(3, Math.floor(walkables.length / 8));
  for (let i = 0; i < cpCount; i++) {
    const cp = walkables[Math.min(walkables.length - 1, Math.floor(((i + 1) / (cpCount + 1)) * walkables.length))];
    if (cp && L[cp.z][cp.x] === 0) {
      L[cp.z][cp.x] = 2;
      checkpoints.push(cp);
    }
  }

  // Spawns: a courtyard outside the north gate, or the central chamber for "start in the middle".
  let spawns: GridCoord[];
  if (spec.objective === 'center_out') {
    spawns = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) spawns.push({ x: chamber.x + dx, z: chamber.z + dz });
    spawns = spawns.slice(0, 7);
  } else {
    spawns = [
      { x: entranceX, z: -1 },
      { x: entranceX + 1, z: -1 },
      { x: entranceX - 1, z: -2 },
      { x: entranceX + 1, z: -2 },
    ];
  }
  const exit: GridCoord = { x: exitX, z: h + 1 };

  const theme = THEME_PRESETS[spec.theme] ?? THEME_PRESETS.limestone;
  const raw: MazeDefinition = {
    id: spec.id,
    order: spec.order,
    name: spec.name,
    description: spec.description,
    region: theme.region.replace('Procedural ', ''),
    difficulty: spec.difficulty,
    width: w,
    height: h,
    cellSize: 4,
    wallHeight: spec.difficulty === 'Nightmare' ? 9.0 : 8.0,
    layout: L,
    entranceGate,
    exitGate,
    spawns,
    exit,
    checkpoints,
    materialTheme: spec.theme,
    floorTheme: theme.floorTheme,
    ceilingTheme: spec.theme,
    weather: spec.weather ?? theme.defaultWeather,
    ambientProfile: theme.ambientProfile,
    lightingProfile: theme.lightingProfile,
    environment: theme.environment,
  };
  raw.metrics = computeMazeMetrics(raw);

  if (spec.objective === 'core_run') {
    // One marble in the chamber; the gate stays sealed until it is found.
    const gates: MazeGateDefinition[] = [
      {
        id: 'gate_exit_seal',
        kind: 'relic_exit',
        coord: { ...exitGate },
        label: 'Sanctuary Exit Seal',
        requiredRelics: 1,
      },
    ];
    return {
      ...raw,
      relics: [{ id: 'relic_1', label: 'The Hidden Marble', coord: chamber, color: '#f4c55b' }],
      plates: [],
      gates,
      parTimesMs: computeParTimesMs(raw, 1),
    };
  }
  return enrichMazeMechanics(raw);
}

function walkSteps(maze: MazeDefinition, from: GridCoord, to: GridCoord): number {
  const key = (x: number, z: number) => z * maze.width + x;
  const seen = new Map<number, number>([[key(from.x, from.z), 0]]);
  const queue: GridCoord[] = [from];
  for (let qi = 0; qi < queue.length; qi++) {
    const cur = queue[qi];
    const d = seen.get(key(cur.x, cur.z))!;
    if (cur.x === to.x && cur.z === to.z) return d;
    for (const [dx, dz] of DIRS4) {
      const nx = cur.x + dx;
      const nz = cur.z + dz;
      if (nx < 0 || nz < 0 || nx >= maze.width || nz >= maze.height) continue;
      if (maze.layout[nz][nx] === 1 || seen.has(key(nx, nz))) continue;
      seen.set(key(nx, nz), d + 1);
      queue.push({ x: nx, z: nz });
    }
  }
  return Infinity;
}

/** How many steps a player needs for the intended route, given the objective. */
export function solutionSteps(maze: MazeDefinition, objective: MazeObjective): number {
  const center = { x: Math.floor(maze.width / 2), z: Math.floor(maze.height / 2) };
  if (objective === 'center_out') return walkSteps(maze, center, maze.exitGate);
  if (objective === 'core_run') {
    return walkSteps(maze, maze.entranceGate, center) + walkSteps(maze, center, maze.exitGate);
  }
  return walkSteps(maze, maze.entranceGate, maze.exitGate);
}

/**
 * Builds one deterministic maze. Several variations of the seed are tried; the one whose route length
 * is closest to the target difficulty wins. Every candidate is validated first, so the result is always playable.
 */
export function generateStyledMaze(spec: StyledMazeSpec): MazeDefinition {
  const tries = spec.targetSteps ? 14 : 1;
  let best: MazeDefinition | null = null;
  let bestGap = Infinity;
  let lastErrors: string[] = [];
  for (let attempt = 0; attempt < tries + 8 && (best === null || attempt < tries); attempt++) {
    const maze = buildOnce(spec, attempt === 0 ? spec.seed : `${spec.seed}#${attempt}`);
    const result = validateMazeDefinition(maze);
    if (!result.valid) {
      lastErrors = result.errors;
      continue;
    }
    const steps = solutionSteps(maze, spec.objective);
    const gap = spec.targetSteps ? Math.abs(steps - spec.targetSteps) : 0;
    if (gap < bestGap) {
      best = maze;
      bestGap = gap;
    }
  }
  if (!best) throw new Error(`Maze ${spec.id} could not be generated: ${lastErrors.slice(0, 3).join('; ')}`);
  return best;
}
