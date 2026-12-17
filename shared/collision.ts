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

/**
 * Free-roam lobby plaza in front of the maze. The lobby is a separate,
 * generous paved area; solo/multiplayer collisions and spawn rules keep using
 * the original starting courtyard above so timing and validation never change.
 */
export interface LobbyPlazaBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  width: number;
  depth: number;
  centerX: number;
  centerZ: number;
  /** Maze-facing locked entrance line the player may not cross in the lobby. */
  gateLockZ: number;
}

export const LOBBY_PLAZA_MIN_WIDTH = 28;
export const LOBBY_PLAZA_MAX_WIDTH = 40;
export const LOBBY_PLAZA_MIN_DEPTH = 16;
export const LOBBY_PLAZA_MAX_DEPTH = 24;

/** Deterministic plaza rectangle centred on the maze entrance gate. */
export function getLobbyPlazaBounds(maze: MazeDefinition): LobbyPlazaBounds {
  const cs = maze.cellSize;
  const gate = gridToWorld(maze, maze.entranceGate, 0);
  const gridW = maze.width * cs;
  const width = Math.max(
    LOBBY_PLAZA_MIN_WIDTH,
    Math.min(LOBBY_PLAZA_MAX_WIDTH, gridW * 0.72),
  );
  const depth = Math.max(
    LOBBY_PLAZA_MIN_DEPTH,
    Math.min(LOBBY_PLAZA_MAX_DEPTH, gridW * 0.42),
  );
  // Same locked gate line the lobby diorama has always used.
  const gateLockZ = gate.z - cs * 0.52 - 0.35;
  const minZ = gateLockZ - depth;
  const minX = gate.x - width / 2;
  return {
    minX,
    maxX: minX + width,
    minZ,
    maxZ: gateLockZ,
    width,
    depth,
    centerX: gate.x,
    centerZ: (minZ + gateLockZ) / 2,
    gateLockZ,
  };
}

/** Clamps free-roam lobby movement to the plaza and keeps the maze gate locked. */
export function resolveLobbyCollision(
  maze: MazeDefinition,
  targetX: number,
  targetZ: number,
  radius: number = PLAYER_RADIUS,
): { x: number; z: number; collided: boolean } {
  const plaza = getLobbyPlazaBounds(maze);
  const minX = plaza.minX + radius;
  const maxX = plaza.maxX - radius;
  const minZ = plaza.minZ + radius;
  const maxZ = plaza.maxZ;
  let x = targetX;
  let z = targetZ;
  let collided = false;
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
  return { x, z, collided };
}

export function isInsideLobbyPlaza(
  maze: MazeDefinition,
  x: number,
  z: number,
  padding = 0,
): boolean {
  const plaza = getLobbyPlazaBounds(maze);
  return (
    x >= plaza.minX - padding &&
    x <= plaza.maxX + padding &&
    z >= plaza.minZ - padding &&
    z <= plaza.maxZ + padding
  );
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
 * Free-roam victory plaza outside the exit archway. It mirrors the lobby
 * plaza rules (same width/depth envelope) and sits entirely south of the maze
 * south wall, so it never overlaps maze wall tiles.
 */
export interface ExitPlazaBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  width: number;
  depth: number;
  centerX: number;
  centerZ: number;
  /** Maze-side edge of the plaza (the south wall line). */
  mazeSideZ: number;
}

export const EXIT_PLAZA_MIN_WIDTH = 28;
export const EXIT_PLAZA_MAX_WIDTH = 40;
export const EXIT_PLAZA_MIN_DEPTH = 16;
export const EXIT_PLAZA_MAX_DEPTH = 24;

/** Deterministic plaza rectangle centred on the maze exit gate, extending south. */
export function getExitPlazaBounds(maze: MazeDefinition): ExitPlazaBounds {
  const cs = maze.cellSize;
  const gate = gridToWorld(maze, maze.exitGate, 0);
  const gridW = maze.width * cs;
  const halfH = (maze.height * cs) / 2;
  const width = Math.max(
    EXIT_PLAZA_MIN_WIDTH,
    Math.min(EXIT_PLAZA_MAX_WIDTH, gridW * 0.72),
  );
  const depth = Math.max(
    EXIT_PLAZA_MIN_DEPTH,
    Math.min(EXIT_PLAZA_MAX_DEPTH, gridW * 0.42),
  );
  const minZ = halfH;
  const maxZ = minZ + depth;
  const minX = gate.x - width / 2;
  return {
    minX,
    maxX: minX + width,
    minZ,
    maxZ,
    width,
    depth,
    centerX: gate.x,
    centerZ: (minZ + maxZ) / 2,
    mazeSideZ: minZ,
  };
}

export function isInsideExitPlaza(
  maze: MazeDefinition,
  x: number,
  z: number,
  padding = 0,
): boolean {
  const plaza = getExitPlazaBounds(maze);
  return (
    x >= plaza.minX - padding &&
    x <= plaza.maxX + padding &&
    z >= plaza.minZ - padding &&
    z <= plaza.maxZ + padding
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

  // South of the maze's south wall line, movement lives in the large exit
  // plaza rectangle. No maze wall tiles exist there, only the open gate mouth
  // (which still respects a sealed relic-exit gate on the maze side).
  const exitPlaza = getExitPlazaBounds(maze);
  if (z >= exitPlaza.minZ) {
    const plazaMinX = exitPlaza.minX + radius;
    const plazaMaxX = exitPlaza.maxX - radius;
    const plazaMinZ = exitPlaza.minZ + radius;
    const plazaMaxZ = exitPlaza.maxZ - radius;
    if (x < plazaMinX) {
      x = plazaMinX;
      collided = true;
    } else if (x > plazaMaxX) {
      x = plazaMaxX;
      collided = true;
    }
    if (z < plazaMinZ) {
      z = plazaMinZ;
      collided = true;
    } else if (z > plazaMaxZ) {
      z = plazaMaxZ;
      collided = true;
    }

    const exitGate = maze.exitGate;
    if (exitGate && closedGateCoords?.has(`${exitGate.x},${exitGate.z}`)) {
      const gateWorld = gridToWorld(maze, exitGate, 0);
      const tileMinX = gateWorld.x - cs / 2;
      const tileMaxX = gateWorld.x + cs / 2;
      const closestX = Math.max(tileMinX, Math.min(x, tileMaxX));
      const dx = x - closestX;
      const dz = z - exitPlaza.minZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        collided = true;
        const dist = Math.sqrt(distSq);
        if (dist > 1e-6) {
          const overlap = radius - dist;
          x += (dx / dist) * overlap;
          z += (dz / dist) * overlap;
        } else {
          z = exitPlaza.minZ + radius;
        }
      }
    }
    return { x, z, collided };
  }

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

/**
 * Resolves circle-vs-grid wall collisions only (no outer bounds clamping).
 * Shared by the standard maze resolver and the gate-aware start resolver.
 */
function resolveTileCollisions(
  maze: MazeDefinition,
  targetX: number,
  targetZ: number,
  radius: number,
  closedGateCoords?: ReadonlySet<string>,
  minTileGz?: number,
): { x: number; z: number; collided: boolean } {
  const cs = maze.cellSize;
  const halfW = (maze.width * cs) / 2;
  const halfH = (maze.height * cs) / 2;
  let x = targetX;
  let z = targetZ;
  let collided = false;

  // Run two passes to prevent corner tunneling when sliding diagonally into two orthogonal walls
  for (let pass = 0; pass < 2; pass++) {
    const centerGrid = worldToGrid(maze, x, z);

    for (let gz = centerGrid.z - 1; gz <= centerGrid.z + 1; gz++) {
      if (minTileGz !== undefined && gz < minTileGz) continue;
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

export interface StartPlazaCollisionOptions {
  /** True once the starting gate has finished opening. */
  gateOpen?: boolean;
  /** True once everyone is inside and the starting gate is sealed. */
  gateSealed?: boolean;
  closedGateCoords?: ReadonlySet<string>;
}

/**
 * Gate-aware collision for an active run:
 * - Closed gate (countdown): player roams the full visual plaza up to the low
 *   perimeter walls and the locked gate line.
 * - Open gate: plaza and maze walkable area form one union, so players can walk
 *   from any plaza corner through the entrance archway and back before sealing.
 * - Sealed gate: normal maze collision (with the entrance listed as closed).
 */
export function resolveStartPlazaCollision(
  maze: MazeDefinition,
  targetX: number,
  targetZ: number,
  radius: number = PLAYER_RADIUS,
  options: StartPlazaCollisionOptions = {},
): { x: number; z: number; collided: boolean } {
  if (options.gateSealed) {
    return resolveMazeCollision(maze, targetX, targetZ, radius, options.closedGateCoords);
  }
  if (!options.gateOpen) {
    return resolveLobbyCollision(maze, targetX, targetZ, radius);
  }

  const plaza = getLobbyPlazaBounds(maze);
  const cs = maze.cellSize;
  const halfW = (maze.width * cs) / 2;
  const halfH = (maze.height * cs) / 2;
  // Union of the full visual plaza and the normal maze envelope. Rows north of
  // the maze (gz < 0, including the old exterior courtyard) are open plaza once
  // the gate is open, so only tiles from the maze grid onward can collide.
  const minX = Math.min(-halfW, plaza.minX) + radius;
  const maxX = Math.max(halfW, plaza.maxX) - radius;
  const minZ = Math.min(-halfH - cs * 2, plaza.minZ) + radius;
  const maxZ = halfH + cs * 2 - radius;

  let x = targetX;
  let z = targetZ;
  let collided = false;

  const clampOuter = () => {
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
  };

  clampOuter();
  const tiles = resolveTileCollisions(maze, x, z, radius, options.closedGateCoords, 0);
  x = tiles.x;
  z = tiles.z;
  collided = collided || tiles.collided;
  clampOuter();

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
    // The open exit plaza is an exterior walkable rectangle, not maze walls.
    if (isInsideExitPlaza(maze, sx, sz)) continue;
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
