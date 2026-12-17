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
  boardView: StartBoardView = 'lobby',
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
  const board = resolveObstacles(x, z, radius, [getStartBoardObstacle(maze, boardView)]);
  if (board.collided) {
    x = board.x;
    z = board.z;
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

/** A solid, rotated box obstacle on the ground plane (signboards, props). */
export interface OrientedObstacle {
  x: number;
  z: number;
  halfWidth: number;
  halfDepth: number;
  /** Three.js Y rotation, matching the rendered mesh group. */
  yaw: number;
}

export type StartBoardView = 'lobby' | 'run';

/** Solid footprint of the welcome / maze-briefing board, matching MazeRenderer. */
export function getStartBoardObstacle(
  maze: MazeDefinition,
  view: StartBoardView = 'run',
): OrientedObstacle {
  const cs = maze.cellSize;
  const centerStart = (maze.spawns[0]?.z ?? -1) >= 0;
  const anchor = centerStart
    ? gridToWorld(maze, { x: Math.floor(maze.width / 2), z: Math.floor(maze.height / 2) }, 0)
    : gridToWorld(maze, maze.entranceGate, 0);
  if (view === 'lobby') {
    const gate = gridToWorld(maze, maze.entranceGate, 0);
    const x = gate.x + cs * 1.45;
    const z = gate.z - cs * 1.65;
    const viewerZ = gate.z - cs * 1.5 + 3.4;
    return {
      x,
      z,
      halfWidth: 1.56,
      halfDepth: 0.26,
      yaw: Math.atan2(gate.x - x, viewerZ - z),
    };
  }
  if (centerStart) {
    return {
      x: anchor.x + cs * 0.95,
      z: anchor.z,
      halfWidth: 1.56,
      halfDepth: 0.26,
      yaw: -Math.PI / 2,
    };
  }
  return {
    x: anchor.x + cs * 0.95,
    z: anchor.z - cs * 1.15,
    halfWidth: 1.56,
    halfDepth: 0.26,
    yaw: Math.PI,
  };
}

/** Solid footprint of the exit leaderboard board, matching MazeRenderer. */
export function getExitBoardObstacle(maze: MazeDefinition): OrientedObstacle {
  const cs = maze.cellSize;
  const plaza = getExitPlazaBounds(maze);
  const gateWorld = gridToWorld(maze, maze.exitGate, 0);
  return {
    x: gateWorld.x + Math.min(plaza.width * 0.28, cs * 2.6),
    z: plaza.minZ + Math.min(plaza.depth * 0.34, cs * 2.4),
    halfWidth: 1.58,
    halfDepth: 0.32,
    yaw: Math.PI - 0.36,
  };
}

/** Pushes a player circle out of one rotated box obstacle. */
export function resolveObstacleCollision(
  targetX: number,
  targetZ: number,
  radius: number,
  obstacle: OrientedObstacle,
): { x: number; z: number; collided: boolean } {
  const cos = Math.cos(obstacle.yaw);
  const sin = Math.sin(obstacle.yaw);
  const dx = targetX - obstacle.x;
  const dz = targetZ - obstacle.z;
  // World -> local (inverse of Three.js Y rotation).
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  const hw = obstacle.halfWidth;
  const hd = obstacle.halfDepth;
  const closestX = Math.max(-hw, Math.min(lx, hw));
  const closestZ = Math.max(-hd, Math.min(lz, hd));
  let ox = lx - closestX;
  let oz = lz - closestZ;
  let distSq = ox * ox + oz * oz;
  if (distSq >= radius * radius) {
    return { x: targetX, z: targetZ, collided: false };
  }

  let pushX: number;
  let pushZ: number;
  if (distSq > 1e-9) {
    const dist = Math.sqrt(distSq);
    const overlap = radius - dist;
    pushX = (ox / dist) * overlap;
    pushZ = (oz / dist) * overlap;
  } else {
    // Centre is inside the box: escape through the nearest face.
    const penLeft = lx + hw;
    const penRight = hw - lx;
    const penTop = lz + hd;
    const penBottom = hd - lz;
    const minPen = Math.min(penLeft, penRight, penTop, penBottom);
    if (minPen === penLeft) {
      pushX = -(penLeft + radius);
      pushZ = 0;
    } else if (minPen === penRight) {
      pushX = penRight + radius;
      pushZ = 0;
    } else if (minPen === penTop) {
      pushX = 0;
      pushZ = -(penTop + radius);
    } else {
      pushX = 0;
      pushZ = penBottom + radius;
    }
  }
  // Local -> world.
  const wx = pushX * cos + pushZ * sin;
  const wz = -pushX * sin + pushZ * cos;
  return { x: targetX + wx, z: targetZ + wz, collided: true };
}

export function resolveObstacles(
  targetX: number,
  targetZ: number,
  radius: number,
  obstacles: readonly OrientedObstacle[],
): { x: number; z: number; collided: boolean } {
  let x = targetX;
  let z = targetZ;
  let collided = false;
  for (let pass = 0; pass < 2; pass++) {
    for (const obstacle of obstacles) {
      const res = resolveObstacleCollision(x, z, radius, obstacle);
      if (res.collided) {
        x = res.x;
        z = res.z;
        collided = true;
      }
    }
  }
  return { x, z, collided };
}

/**
 * Clamps a third-person / orbit camera candidate so the horizontal line from
 * the focus point never passes through solid maze walls, perimeter bounds or
 * board obstacles. Returns the safe position along the focus -> desired boom.
 */
export function resolveCameraObstruction(
  maze: MazeDefinition,
  focus: Vec3,
  desired: Vec3,
  obstacles: readonly OrientedObstacle[] = [],
  radius = 0.28,
): Vec3 & { blocked: boolean } {
  const dx = desired.x - focus.x;
  const dz = desired.z - focus.z;
  const horizontalDist = Math.hypot(dx, dz);
  if (horizontalDist < 1e-4) {
    return { ...desired, blocked: false };
  }
  const cs = maze.cellSize;
  const halfW = (maze.width * cs) / 2;
  const halfH = (maze.height * cs) / 2;
  const steps = Math.max(1, Math.ceil(horizontalDist / 0.14));
  const blockedAt = (x: number, z: number): boolean => {
    // Lobby / exit plazas are open walkable ground without wall tiles.
    const gx = Math.floor((x + halfW) / cs);
    const gz = Math.floor((z + halfH) / cs);
    const insideMazeGrid = gx >= 0 && gx < maze.width && gz >= 0 && gz < maze.height;
    if (insideMazeGrid) {
      const tileMinX = gx * cs - halfW;
      const tileMinZ = gz * cs - halfH;
      const closestX = Math.max(tileMinX, Math.min(x, tileMinX + cs));
      const closestZ = Math.max(tileMinZ, Math.min(z, tileMinZ + cs));
      const ddx = x - closestX;
      const ddz = z - closestZ;
      if (ddx * ddx + ddz * ddz < radius * radius && isWallTile(maze, gx, gz)) {
        return true;
      }
    }
    for (const obstacle of obstacles) {
      const cos = Math.cos(obstacle.yaw);
      const sin = Math.sin(obstacle.yaw);
      const ox = x - obstacle.x;
      const oz = z - obstacle.z;
      const lx = ox * cos - oz * sin;
      const lz = ox * sin + oz * cos;
      const cx = Math.max(-obstacle.halfWidth, Math.min(lx, obstacle.halfWidth));
      const cz = Math.max(-obstacle.halfDepth, Math.min(lz, obstacle.halfDepth));
      const ddx = lx - cx;
      const ddz = lz - cz;
      if (ddx * ddx + ddz * ddz < radius * radius) return true;
    }
    return false;
  };

  // March along the whole boom, not just the endpoint: the camera can end in
  // open space on the far side of a wall or board.
  let firstBlocked = -1;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    if (blockedAt(focus.x + dx * t, focus.z + dz * t)) {
      firstBlocked = t;
      break;
    }
  }
  if (firstBlocked < 0) {
    return { ...desired, blocked: false };
  }
  const pulledIn = (firstBlocked * horizontalDist - 0.14) / horizontalDist;
  const t = Math.max(0.02, Math.min(firstBlocked - 0.04, pulledIn));
  return {
    x: focus.x + dx * t,
    y: focus.y + (desired.y - focus.y) * t,
    z: focus.z + dz * t,
    blocked: true,
  };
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
    const board = resolveObstacles(x, z, radius, [getExitBoardObstacle(maze)]);
    if (board.collided) {
      x = board.x;
      z = board.z;
      collided = true;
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

  const board = resolveObstacles(x, z, radius, [getStartBoardObstacle(maze, 'run')]);
  if (board.collided) {
    x = board.x;
    z = board.z;
    collided = true;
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
    return resolveLobbyCollision(maze, targetX, targetZ, radius, 'run');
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
  const boards = resolveObstacles(x, z, radius, [
    getStartBoardObstacle(maze, 'run'),
    getExitBoardObstacle(maze),
  ]);
  if (boards.collided) {
    x = boards.x;
    z = boards.z;
    collided = true;
  }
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
