import type * as THREE from 'three';
import { gridToWorld } from '../../shared/collision.ts';
import { getSpawnWorldPosition } from '../../shared/spawns.ts';
import type { GridCoord, MazeDefinition } from '../../shared/types.ts';
import { ExplorerAvatar } from '../rendering/ExplorerAvatar.ts';

export interface RivalStanding {
  name: string;
  timeMs: number;
  isPlayer?: boolean;
}

const RIVAL_NAMES = ['Rival Ember', 'Rival Frost', 'Rival Moss'];
/** Each rival's finishing time as a multiple of the gold par time. The fastest rival is a little slower than gold. */
const PACE_VS_GOLD = [1.2, 1.5, 1.9];
const RIVAL_COLOR_OFFSETS = [1, 3, 5];

interface RivalPath {
  points: Array<{ x: number; z: number }>;
  cumulative: number[];
  total: number;
  finishMs: number;
  finished: boolean;
  lateral: number;
}

function bfsCells(maze: MazeDefinition, from: GridCoord, to: GridCoord): GridCoord[] {
  const key = (c: GridCoord) => c.z * maze.width + c.x;
  const parent = new Map<number, GridCoord | null>([[key(from), null]]);
  const queue: GridCoord[] = [from];
  for (let qi = 0; qi < queue.length; qi++) {
    const cur = queue[qi];
    if (cur.x === to.x && cur.z === to.z) break;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = { x: cur.x + dx, z: cur.z + dz };
      if (n.x < 0 || n.z < 0 || n.x >= maze.width || n.z >= maze.height) continue;
      if (maze.layout[n.z][n.x] === 1 || parent.has(key(n))) continue;
      parent.set(key(n), cur);
      queue.push(n);
    }
  }
  // Unreachable target: keep the rival at its start instead of drawing a
  // straight line through walls.
  if (!parent.has(key(to))) return [from];
  const path: GridCoord[] = [];
  let cur: GridCoord | null | undefined = to;
  while (cur) {
    path.push(cur);
    cur = parent.get(key(cur));
  }
  return path.reverse();
}

/**
 * Three computer-controlled runners for solo Royale levels. They know the way, and each finishes at a fixed
 * pace relative to the level's gold time, so beating them takes a good run. Positions depend only on the
 * run's elapsed time, so pausing the game pauses them too.
 */
export class RivalRunners {
  private readonly avatars: ExplorerAvatar[] = [];
  private readonly paths: RivalPath[] = [];
  private readonly names: string[] = [];

  constructor(
    maze: MazeDefinition,
    private readonly scene: THREE.Scene,
    playerColorIndex: number,
  ) {
    const objective = maze.story?.objective ?? 'escape';
    const center = { x: Math.floor(maze.width / 2), z: Math.floor(maze.height / 2) };
    const startCell = objective === 'center_out' ? center : maze.entranceGate;
    let cells: GridCoord[];
    if (objective === 'core_run') {
      cells = [...bfsCells(maze, startCell, center), ...bfsCells(maze, center, maze.exitGate).slice(1)];
    } else {
      cells = bfsCells(maze, startCell, maze.exitGate);
    }
    const exitWorld = gridToWorld(maze, maze.exit, 0);
    const goldMs = maze.parTimesMs?.gold ?? 60000;

    for (let i = 0; i < RIVAL_NAMES.length; i++) {
      const spawn = getSpawnWorldPosition(maze, i + 1, 0);
      const points: Array<{ x: number; z: number }> = [{ x: spawn.x, z: spawn.z }];
      for (const c of cells) {
        const w = gridToWorld(maze, c, 0);
        points.push({ x: w.x, z: w.z });
      }
      points.push({ x: exitWorld.x, z: exitWorld.z });

      const cumulative = [0];
      for (let p = 1; p < points.length; p++) {
        cumulative.push(cumulative[p - 1] + Math.hypot(points[p].x - points[p - 1].x, points[p].z - points[p - 1].z));
      }
      const total = cumulative[cumulative.length - 1];
      this.paths.push({
        points,
        cumulative,
        total,
        finishMs: Math.round(goldMs * PACE_VS_GOLD[i]),
        finished: false,
        lateral: (i - 1) * 0.55,
      });
      this.names.push(RIVAL_NAMES[i]);

      let colorIndex = (playerColorIndex + RIVAL_COLOR_OFFSETS[i]) % 8;
      if (colorIndex === playerColorIndex) colorIndex = (colorIndex + 1) % 8;
      const avatar = new ExplorerAvatar(RIVAL_NAMES[i], colorIndex);
      avatar.setImmediateTransform(spawn.x, spawn.z, Math.PI, 0);
      this.avatars.push(avatar);
      this.scene.add(avatar.group);
    }
  }

  update(
    dt: number,
    elapsedMs: number,
    camX: number,
    camZ: number,
    onFinished?: (name: string, timeMs: number) => void,
  ): void {
    for (let i = 0; i < this.paths.length; i++) {
      const path = this.paths[i];
      const speed = path.total / path.finishMs; // metres per millisecond
      const dist = Math.min(path.total, Math.max(0, elapsedMs) * speed);

      let seg = 1;
      while (seg < path.cumulative.length - 1 && path.cumulative[seg] < dist) seg++;
      const a = path.points[seg - 1];
      const b = path.points[seg];
      const segLen = Math.max(0.0001, path.cumulative[seg] - path.cumulative[seg - 1]);
      const t = Math.min(1, Math.max(0, (dist - path.cumulative[seg - 1]) / segLen));
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.max(0.0001, Math.hypot(dx, dz));
      // Slightly off the centre line so the rivals do not run on top of each other.
      const x = a.x + dx * t + (-dz / len) * path.lateral;
      const z = a.z + dz * t + (dx / len) * path.lateral;
      const yaw = Math.atan2(-dx, -dz);

      const running = dist < path.total;
      const metresPerSecond = speed * 1000;
      this.avatars[i].pushRemoteState(x, z, yaw, running, metresPerSecond > 6.2, 0);
      this.avatars[i].update(dt, camX, camZ);

      if (!path.finished && dist >= path.total) {
        path.finished = true;
        onFinished?.(this.names[i], path.finishMs);
      }
    }
  }

  /** Where the player would place, with every rival's (fixed) finishing time. */
  standings(playerTimeMs: number, playerName: string): RivalStanding[] {
    const list: RivalStanding[] = this.paths
      .map((p, i) => ({ path: p, name: this.names[i] }))
      .filter((entry) => entry.path.finished)
      .map((entry) => ({ name: entry.name, timeMs: entry.path.finishMs }));
    list.push({ name: playerName, timeMs: playerTimeMs, isPlayer: true });
    return list.sort((x, y) => x.timeMs - y.timeMs);
  }

  dispose(): void {
    for (const avatar of this.avatars) {
      this.scene.remove(avatar.group);
      avatar.dispose();
    }
    this.avatars.length = 0;
    this.paths.length = 0;
  }
}
