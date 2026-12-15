import { gridToWorld } from './collision.ts';
import type { GridCoord, MazeDefinition, Vec3 } from './types.ts';

/** Offset (metres) used when two players must share one courtyard cell. */
const SHARED_CELL_OFFSET = 1.15;

function courtyardCells(maze: MazeDefinition): GridCoord[] {
  const ex = maze.entranceGate?.x ?? 1;
  const cells: GridCoord[] = [];
  for (let z = -1; z >= -2; z--) {
    for (let x = Math.max(0, ex - 1); x <= Math.min(maze.width - 1, ex + 1); x++) {
      cells.push({ x, z });
    }
  }
  return cells;
}

/**
 * World position for the player with the given spawn slot. The first slots use the maze's own spawn cells;
 * extra slots (Maze Royale supports 7 players) use the remaining free courtyard cells, then share a cell
 * with a small offset, so nobody ever spawns inside a wall or on top of another player.
 */
export function getSpawnWorldPosition(
  maze: MazeDefinition,
  slot: number,
  y = 0,
  lineupCount = 4,
): Vec3 {
  const base = maze.spawns;

  // Courtyard starts: stand in one horizontal line, centred on and facing the
  // starting gate, so nobody is tucked off to the side of it.
  if ((base[0]?.z ?? -1) < 0) {
    const entranceX = maze.entranceGate?.x ?? base[0]?.x ?? 1;
    // The back courtyard row keeps a comfortable distance from the massive gate.
    const anchor = gridToWorld(maze, { x: entranceX, z: -2 }, y);
    const spacing = 1.1;
    const offset = (slot - (Math.max(1, lineupCount) - 1) / 2) * spacing;
    return { x: anchor.x + offset, y, z: anchor.z };
  }

  if (slot < base.length) return gridToWorld(maze, base[slot], y);

  // "Start in the middle" mazes: extra players take the nearest free open tiles around the first spawn.
  if (base[0].z >= 0) {
    const used = new Set(base.map((c) => `${c.x},${c.z}`));
    const order: GridCoord[] = [];
    const seen = new Set<string>([`${base[0].x},${base[0].z}`]);
    const queue: GridCoord[] = [base[0]];
    for (let qi = 0; qi < queue.length && order.length < 16; qi++) {
      const cur = queue[qi];
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cur.x + dx;
        const nz = cur.z + dz;
        const key = `${nx},${nz}`;
        if (nx < 1 || nz < 1 || nx >= maze.width - 1 || nz >= maze.height - 1 || seen.has(key)) continue;
        seen.add(key);
        if (maze.layout[nz][nx] === 1) continue;
        queue.push({ x: nx, z: nz });
        if (!used.has(key)) order.push({ x: nx, z: nz });
      }
    }
    const pick = order[(slot - base.length) % Math.max(1, order.length)] ?? base[0];
    return gridToWorld(maze, pick, y);
  }

  const taken = new Set(base.map((c) => `${c.x},${c.z}`));
  const cells = courtyardCells(maze);
  const free = cells.filter((c) => !taken.has(`${c.x},${c.z}`));
  const extra = slot - base.length;
  if (extra < free.length) return gridToWorld(maze, free[extra], y);

  const shared = extra - free.length;
  const cell = cells[shared % cells.length];
  const pos = gridToWorld(maze, cell, y);
  return { x: pos.x + SHARED_CELL_OFFSET, y: pos.y, z: pos.z };
}
