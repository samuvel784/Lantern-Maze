import type { GridCoord, MazeDefinition, Vec3 } from './types.ts';

export const PLAYER_RADIUS = 0.48;
export const PLAYER_EYE_HEIGHT = 1.68;
export const WALK_SPEED = 4.6;
export const SPRINT_SPEED = 7.1;
export const EXIT_TRIGGER_RADIUS = 1.65;

export function gridToWorld(maze: MazeDefinition, coord: GridCoord, y = 0): Vec3 {
  const halfW = (maze.width * maze.cellSize) / 2;
  const halfH = (maze.height * maze.cellSize) / 2;
  return {
    x: coord.x * maze.cellSize + maze.cellSize / 2 - halfW,
    y,
    z: coord.z * maze.cellSize + maze.cellSize / 2 - halfH,
  };
}

export function worldToGrid(maze: MazeDefinition, x: number, z: number): GridCoord {
  const halfW = (maze.width * maze.cellSize) / 2;
  const halfH = (maze.height * maze.cellSize) / 2;
  return {
    x: Math.floor((x + halfW) / maze.cellSize),
    z: Math.floor((z + halfH) / maze.cellSize),
  };
}

export function isInStartingCourtyard(maze: MazeDefinition, gx: number, gz: number): boolean {
  const ex = maze.entranceGate?.x ?? 1;
  return gz >= -2 && gz <= -1 && gx >= Math.max(0, ex - 1) && gx <= Math.min(maze.width - 1, ex + 1);
}

export function isInExitAlcove(maze: MazeDefinition, gx: number, gz: number): boolean {
  const ex = maze.exitGate?.x ?? maze.width - 2;
  return (
    gz >= maze.height &&
    gz <= maze.height + 1 &&
    gx >= Math.max(0, ex - 1) &&
    gx <= Math.min(maze.width - 1, ex + 1)
  );
}

/**
 * Returns true if (gx, gz) is a solid wall tile.
 * Entrances and exits are open unless listed in closedGateCoords (e.g. sealed Relic Hunt gate).
 */
export function isWallTile(
  maze: MazeDefinition,
  gx: number,
  gz: number,
  closedGateCoords?: ReadonlySet<string>,
): boolean {
  if (closedGateCoords && closedGateCoords.has(`${gx},${gz}`)) {
    return true;
  }
  if (maze.entranceGate && gx === maze.entranceGate.x && gz === maze.entranceGate.z) {
    return false;
  }
  if (maze.exitGate && gx === maze.exitGate.x && gz === maze.exitGate.z) {
    return false;
  }
  if (isInStartingCourtyard(maze, gx, gz) || isInExitAlcove(maze, gx, gz)) {
    return false;
  }
  if (gx < 0 || gx >= maze.width || gz < 0 || gz >= maze.height) {
    return true;
  }
  return maze.layout[gz][gx] === 1;
}

/**
 * Resolves circle-vs-grid AABB collisions across the exterior Starting Courtyard,
 * open Entrance/Exit archways, interior maze walls, and Exit Sanctuary Alcove.
 */
export function resolveMazeCollision(
  maze: MazeDefinition,
  targetX: number,
  targetZ: number,
  radius: number = PLAYER_RADIUS,
  closedGateCoords?: ReadonlySet<string>,
): { x: number; z: number; collided: boolean } {
  const cs = maze.cellSize;
  const halfW = (maze.width * cs) / 2;
  const halfH = (maze.height * cs) / 2;

  let x = targetX;
  let z = targetZ;
  let collided = false;

  // Hard outer safety bounds enclosing courtyard (-2..height+1)
  const minX = -halfW + radius;
  const maxX = halfW - radius;
  const minZ = -halfH - cs * 2 + radius;
  const maxZ = halfH + cs * 2 - radius;

  if (x < minX) {
    x = minX;
    collided = true;
  } else if (x > maxX) {
    x = maxX;
    collided = true;
  }
  if (z < minZ) {
    z = minZ;
    collided = true;
  } else if (z > maxZ) {
    z = maxZ;
    collided = true;
  }

  // Run two passes to prevent corner tunneling when sliding diagonally into two orthogonal walls
  for (let pass = 0; pass < 2; pass++) {
    const centerGrid = worldToGrid(maze, x, z);

    for (let gz = centerGrid.z - 1; gz <= centerGrid.z + 1; gz++) {
      for (let gx = centerGrid.x - 1; gx <= centerGrid.x + 1; gx++) {
        if (!isWallTile(maze, gx, gz, closedGateCoords)) continue;

        const tileMinX = gx * cs - halfW;
        const tileMaxX = tileMinX + cs;
        const tileMinZ = gz * cs - halfH;
        const tileMaxZ = tileMinZ + cs;

        const closestX = Math.max(tileMinX, Math.min(x, tileMaxX));
        const closestZ = Math.max(tileMinZ, Math.min(z, tileMaxZ));

        const dx = x - closestX;
        const dz = z - closestZ;
        const distSq = dx * dx + dz * dz;

        if (distSq < radius * radius) {
          collided = true;
          const dist = Math.sqrt(distSq);
          if (dist > 1e-6) {
            const overlap = radius - dist;
            x += (dx / dist) * overlap;
            z += (dz / dist) * overlap;
          } else {
            const penLeft = Math.abs(x - tileMinX);
            const penRight = Math.abs(tileMaxX - x);
            const penTop = Math.abs(z - tileMinZ);
            const penBottom = Math.abs(tileMaxZ - z);
            const minPen = Math.min(penLeft, penRight, penTop, penBottom);
            if (minPen === penLeft) x = tileMinX - radius;
            else if (minPen === penRight) x = tileMaxX + radius;
            else if (minPen === penTop) z = tileMinZ - radius;
            else z = tileMaxZ + radius;
          }
        }
      }
    }
  }

  return { x, z, collided };
}

export function distanceToExit(maze: MazeDefinition, x: number, z: number): number {
  const cs = maze.cellSize;
  const halfH = (maze.height * cs) / 2;
  const gateWorld = gridToWorld(maze, maze.exitGate, 0);
  const thresholdZ = halfH + 0.35;
  if (isAtExit(maze, x, z)) {
    return 0;
  }
  const dx = x - gateWorld.x;
  const dz = z - thresholdZ;
  return Math.hypot(dx, dz);
}

export function isAtExit(maze: MazeDefinition, x: number, z: number): boolean {
  const cs = maze.cellSize;
  const halfH = (maze.height * cs) / 2;
  const gateWorld = gridToWorld(maze, maze.exitGate, 0);
  // Trigger completion the moment the explorer walks outside the south exit archway onto the outdoor plaza
  return (
    z >= halfH + 0.35 &&
    z <= halfH + cs * 2.25 &&
    Math.abs(x - gateWorld.x) <= cs * 1.65
  );
}

export interface OcclusionRayResult {
  occluded: boolean;
  wallCount: number;
  distance: number;
}

/**
 * Casts a horizontal ray across the maze grid from (ax, az) to (bx, bz) and
 * counts distinct solid wall tiles obstructing the line of sight.
 */
export function countWallObstructions(
  maze: MazeDefinition,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): OcclusionRayResult {
  const dx = bx - ax;
  const dz = bz - az;
  const distance = Math.hypot(dx, dz);
  if (distance < 0.05) {
    return { occluded: false, wallCount: 0, distance };
  }

  const stepSize = Math.max(0.2, Math.min(0.45, maze.cellSize * 0.12));
  const steps = Math.max(1, Math.ceil(distance / stepSize));
  const hitWalls = new Set<string>();

  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const sx = ax + dx * t;
    const sz = az + dz * t;
    const tile = worldToGrid(maze, sx, sz);
    if (isWallTile(maze, tile.x, tile.z)) {
      hitWalls.add(`${tile.x},${tile.z}`);
    }
  }

  const wallCount = hitWalls.size;
  return {
    occluded: wallCount > 0,
    wallCount,
    distance,
  };
}
