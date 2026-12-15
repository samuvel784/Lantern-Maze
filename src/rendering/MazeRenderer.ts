import * as THREE from 'three';
import { CastleGate } from './CastleGate.ts';
import { gridToWorld, worldToGrid } from '../../shared/collision.ts';
import type {
  GraphicsQuality,
  MatchWorldState,
  MazeDefinition,
  TrailMarkerItem,
  WorldPingItem,
} from '../../shared/types.ts';
import { GRAPHICS_PRESETS, PLAYER_COLORS } from '../game/GameConfig.ts';
import type { ShadowDistanceMode } from '../storage/SettingsStorage.ts';
import type { LabyrinthMaterials } from './Materials.ts';
import type { StartBoardText } from '../../shared/storyLevels.ts';

interface TorchSpot {
  x: number;
  y: number;
  z: number;
}

interface WallEntry {
  gx: number;
  gz: number;
  matrix: THREE.Matrix4;
}

interface RelicVisual {
  id: string;
  group: THREE.Group;
  core: THREE.Mesh;
  ring: THREE.Mesh;
  collected: boolean;
}

interface PlateVisual {
  id: string;
  kind: 'plate' | 'switch';
  padOrLever: THREE.Mesh;
  indicatorMat: THREE.MeshStandardMaterial;
  active: boolean;
}

interface GateVisual {
  id: string;
  kind: 'relic_exit' | 'plate_shortcut';
  barGroup: THREE.Group;
  closedY: number;
  openY: number;
  isOpen: boolean;
  lockBarMat: THREE.MeshStandardMaterial;
}

interface PingVisualEntry {
  item: WorldPingItem;
  group: THREE.Group;
  beam: THREE.Mesh;
  ring: THREE.Mesh;
  sprite: THREE.Sprite;
  spriteMat: THREE.SpriteMaterial;
  texture: THREE.CanvasTexture;
  lastMeterText: string;
}

export interface ExitBoardEntry {
  displayName: string;
  colorIndex: number;
  finished: boolean;
  timeMs?: number;
}

interface FireworkParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  colorHex: number;
}

/** Greedy word wrap for canvas text. */
function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Truncates with an ellipsis so a long title always fits the board. */
function fitCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return `${cut.trimEnd()}…`;
}

const MAX_SHADOW_CELL_RADIUS = 3;
const MAX_LOCAL_SHADOW_WALLS =
  (MAX_SHADOW_CELL_RADIUS * 2 + 1) * (MAX_SHADOW_CELL_RADIUS * 2 + 1);
const MAX_CELEBRATION_SPARKS = 96;

export class MazeRenderer {
  public readonly group = new THREE.Group();
  private readonly maze: MazeDefinition;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly ownMaterials: THREE.Material[] = [];
  private readonly wallEntries: WallEntry[] = [];
  private readonly floorMesh: THREE.Mesh;
  private readonly localShadowWallInstanced: THREE.InstancedMesh;
  private readonly distantWallInstanced: THREE.InstancedMesh;
  private readonly localMaxCount: number;
  private shadowCellRadius: number;
  private lastShadowGridX = Number.NaN;
  private lastShadowGridZ = Number.NaN;

  private readonly torchPositions: TorchSpot[] = [];
  private readonly torchDistances: { idx: number; distSq: number }[] = [];
  private readonly dynamicTorchLights: THREE.PointLight[] = [];
  private activeTorchLightsCount: number;
  private readonly torchColorHex: string;

  private exitBoardCanvas: HTMLCanvasElement | null = null;
  private exitBoardTexture: THREE.CanvasTexture | null = null;
  private exitBoardLight: THREE.PointLight | null = null;
  private startBoardCanvas: HTMLCanvasElement | null = null;
  private startBoardTexture: THREE.CanvasTexture | null = null;
  private startBoardDigest = '';
  private castleGate: CastleGate | null = null;
  private startingGate: CastleGate | null = null;
  /** Called when the castle gate doors start to open for the local player. */
  onCastleGateOpening: (() => void) | null = null;
  private lastBoardDigest = '';

  private celebrationActive = false;
  private celebrationBurstTimer = 0;
  private readonly celebrationSparks: FireworkParticle[] = [];
  private celebrationInstanced: THREE.InstancedMesh | null = null;
  private readonly celebrationColorScratch = new THREE.Color();

  private readonly relicVisuals: RelicVisual[] = [];
  private readonly plateVisuals: PlateVisual[] = [];
  private readonly gateVisuals: GateVisual[] = [];
  private readonly markerGroup = new THREE.Group();
  private readonly pingGroup = new THREE.Group();
  private readonly markerVisuals = new Map<string, THREE.Group>();
  private readonly pingVisuals = new Map<string, PingVisualEntry>();

  private readonly torchFlamesInstanced: THREE.InstancedMesh | null = null;
  private readonly baseFlameMatrices: THREE.Matrix4[] = [];
  private readonly scratchMat = new THREE.Matrix4();
  private readonly scratchPos = new THREE.Vector3();
  private readonly scratchQuat = new THREE.Quaternion();
  private readonly scratchScale = new THREE.Vector3();
  private readonly scratchEuler = new THREE.Euler();
  private flamesAnimated = true;
  private lastFlameUpdateElapsed = -1;
  private lastTorchSortX = Number.NaN;
  private lastTorchSortZ = Number.NaN;

  constructor(
    maze: MazeDefinition,
    materials: LabyrinthMaterials,
    quality: GraphicsQuality,
    shadowDistance: ShadowDistanceMode = 'near',
  ) {
    this.maze = maze;
    this.torchColorHex = maze.environment.torchColor;
    this.activeTorchLightsCount = GRAPHICS_PRESETS[quality].maxTorchLights;
    this.flamesAnimated = GRAPHICS_PRESETS[quality].torchParticles;
    this.shadowCellRadius = this.resolveShadowRadius(quality, shadowDistance);
    const cs = maze.cellSize;
    const wh = maze.wallHeight;
    const gridW = maze.width * cs;
    const gridH = maze.height * cs;
    const totalW = gridW + 6 * cs;
    const totalH = gridH + 8 * cs;
    const halfW = gridW / 2;
    const halfH = gridH / 2;

    // 1. Floor spanning open start ground, maze, and open exit ground
    const floorGeo = new THREE.PlaneGeometry(totalW, totalH);
    floorGeo.rotateX(-Math.PI / 2);
    this.geometries.push(floorGeo);
    const floorMesh = new THREE.Mesh(floorGeo, materials.floorStone);
    floorMesh.position.set(0, 0.002, 2 * cs);
    floorMesh.receiveShadow = true;
    this.floorMesh = floorMesh;
    this.group.add(floorMesh);

    // 2. Open Sky ceiling removed for outdoor open-air environment

    // Collect wall tiles
    const wallCoords: { gx: number; gz: number; wx: number; wz: number }[] = [];
    for (let gz = 0; gz < maze.height; gz++) {
      for (let gx = 0; gx < maze.width; gx++) {
        if (maze.layout[gz][gx] === 1) {
          wallCoords.push({
            gx,
            gz,
            wx: gx * cs + cs / 2 - halfW,
            wz: gz * cs + cs / 2 - halfH,
          });
        }
      }
    }

    // 3. Instanced Walls partitioned into near shadow-casters + distant walls
    const wallGeo = new THREE.BoxGeometry(cs, wh, cs);
    this.geometries.push(wallGeo);

    this.localMaxCount = Math.min(wallCoords.length, MAX_LOCAL_SHADOW_WALLS);
    this.localShadowWallInstanced = new THREE.InstancedMesh(
      wallGeo,
      materials.wallStone,
      Math.max(1, this.localMaxCount),
    );
    this.localShadowWallInstanced.castShadow = true;
    this.localShadowWallInstanced.receiveShadow = true;
    this.localShadowWallInstanced.frustumCulled = false;

    this.distantWallInstanced = new THREE.InstancedMesh(
      wallGeo,
      materials.wallStone,
      Math.max(1, wallCoords.length),
    );
    this.distantWallInstanced.castShadow = false;
    this.distantWallInstanced.receiveShadow = true;
    this.distantWallInstanced.frustumCulled = false;

    // Baseboard plinth around walls
    const plinthGeo = new THREE.BoxGeometry(cs + 0.08, 0.22, cs + 0.08);
    this.geometries.push(plinthGeo);
    const plinthInstanced = new THREE.InstancedMesh(
      plinthGeo,
      materials.trimAccent,
      Math.max(1, wallCoords.length),
    );
    plinthInstanced.castShadow = false;
    plinthInstanced.receiveShadow = true;

    const dummy = new THREE.Object3D();
    wallCoords.forEach((w, i) => {
      dummy.position.set(w.wx, wh / 2, w.wz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      this.wallEntries.push({
        gx: w.gx,
        gz: w.gz,
        matrix: dummy.matrix.clone(),
      });

      dummy.position.set(w.wx, 0.11, w.wz);
      dummy.updateMatrix();
      plinthInstanced.setMatrixAt(i, dummy.matrix);
    });
    plinthInstanced.count = wallCoords.length;
    plinthInstanced.instanceMatrix.needsUpdate = true;

    this.updateShadowPartition(0, 0);
    this.group.add(this.localShadowWallInstanced);
    this.group.add(this.distantWallInstanced);
    this.group.add(plinthInstanced);

    // 4. Non-blocking instanced theme props on wall tops / corners
    this.buildThemeDecorativeProps(maze, wallCoords, materials, quality);

    // 5. Open Starting Courtyard, Open Entrance Archway, Open Exit Alcove & Archway
    this.buildStartingCourtyard(maze, materials);
    this.buildExitAlcove(maze, materials);
    this.buildStartingGate(maze, materials);
    this.buildStartBoard(maze, materials);
    this.buildCastleGate(maze, materials);

    // 6. Corridor-facing wall lamps / torches
    const torchTransforms: { pos: THREE.Vector3; rotY: number }[] = [];
    for (let gz = 1; gz < maze.height - 1; gz++) {
      for (let gx = 1; gx < maze.width - 1; gx++) {
        if (maze.layout[gz][gx] !== 1) continue;
        if ((gx + gz) % 3 !== 0) continue;

        const wx = gx * cs + cs / 2 - halfW;
        const wz = gz * cs + cs / 2 - halfH;
        const faceOffset = cs / 2 + 0.14;

        if (maze.layout[gz][gx + 1] !== 1) {
          torchTransforms.push({ pos: new THREE.Vector3(wx + faceOffset, 2.25, wz), rotY: Math.PI / 2 });
        } else if (maze.layout[gz][gx - 1] !== 1) {
          torchTransforms.push({ pos: new THREE.Vector3(wx - faceOffset, 2.25, wz), rotY: -Math.PI / 2 });
        } else if (maze.layout[gz + 1][gx] !== 1) {
          torchTransforms.push({ pos: new THREE.Vector3(wx, 2.25, wz + faceOffset), rotY: 0 });
        } else if (maze.layout[gz - 1][gx] !== 1) {
          torchTransforms.push({ pos: new THREE.Vector3(wx, 2.25, wz - faceOffset), rotY: Math.PI });
        }
      }
    }

    if (torchTransforms.length > 0) {
      const bracketGeo = new THREE.CylinderGeometry(0.06, 0.04, 0.42, 8);
      const flameGeo = new THREE.ConeGeometry(0.11, 0.28, 7);
      this.geometries.push(bracketGeo, flameGeo);

      const bracketMesh = new THREE.InstancedMesh(
        bracketGeo,
        materials.trimAccent,
        torchTransforms.length,
      );
      const flameMesh = new THREE.InstancedMesh(
        flameGeo,
        materials.torchEmber,
        torchTransforms.length,
      );

      torchTransforms.forEach((t, idx) => {
        dummy.position.copy(t.pos);
        dummy.rotation.set(0.28, t.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        bracketMesh.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(t.pos.x, t.pos.y + 0.26, t.pos.z);
        dummy.rotation.set(0, t.rotY, 0);
        dummy.updateMatrix();
        flameMesh.setMatrixAt(idx, dummy.matrix);
        this.baseFlameMatrices.push(dummy.matrix.clone());

        this.torchPositions.push({
          x: t.pos.x,
          y: t.pos.y + 0.35,
          z: t.pos.z,
        });
        this.torchDistances.push({ idx, distSq: 0 });
      });

      bracketMesh.instanceMatrix.needsUpdate = true;
      bracketMesh.computeBoundingSphere();
      flameMesh.instanceMatrix.needsUpdate = true;
      flameMesh.computeBoundingSphere();
      this.group.add(bracketMesh);
      this.group.add(flameMesh);
      this.torchFlamesInstanced = flameMesh;
    }

    // Pool of dynamic torch PointLights reassigned to nearest torches each frame
    const maxLights = GRAPHICS_PRESETS[quality].maxTorchLights;
    for (let i = 0; i < maxLights; i++) {
      const light = new THREE.PointLight(maze.environment.torchColor, 2.1, 13, 1.6);
      light.position.set(0, -50, 0);
      this.dynamicTorchLights.push(light);
      this.group.add(light);
    }

    // 7. Landmark Checkpoint Braziers / Beacons
    if (maze.checkpoints && maze.checkpoints.length > 0) {
      this.addLandmarks(maze.checkpoints, maze, materials);
    }

    // 8. Outdoor Exit Results Board & Celebratory Fireworks Pool
    this.buildExitResultsBoard(maze, materials);
    this.buildCelebrationFireworks();

    // 9. Key Relics, Pressure Plates, Switches, Dynamic Gates, Markers & Pings
    this.buildMechanicsVisuals(maze, materials);
    this.group.add(this.markerGroup, this.pingGroup);
  }

  private buildThemeDecorativeProps(
    maze: MazeDefinition,
    wallCoords: { gx: number; gz: number; wx: number; wz: number }[],
    materials: LabyrinthMaterials,
    quality: GraphicsQuality,
  ): void {
    const stride = quality === 'low' ? 6 : 4;
    const selectedWalls = wallCoords.filter((_, i) => i % stride === 0);
    if (selectedWalls.length === 0) return;

    const cs = maze.cellSize;
    const wh = maze.wallHeight;
    const dummy = new THREE.Object3D();

    if (maze.materialTheme === 'hedge_foliage') {
      // Tree trunks rising from hedge intersections + dark green canopy caps
      const trunkGeo = new THREE.CylinderGeometry(0.28, 0.38, wh + 1.8, 7);
      const canopyGeo = new THREE.DodecahedronGeometry(cs * 0.48, 0);
      this.geometries.push(trunkGeo, canopyGeo);
      const trunks = new THREE.InstancedMesh(trunkGeo, materials.ceilingStone, selectedWalls.length);
      const canopies = new THREE.InstancedMesh(canopyGeo, materials.wallStone, selectedWalls.length);
      selectedWalls.forEach((w, i) => {
        dummy.position.set(w.wx, (wh + 1.8) / 2, w.wz);
        dummy.rotation.set(0, (w.gx * 1.1 + w.gz) % 6, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        trunks.setMatrixAt(i, dummy.matrix);

        dummy.position.set(w.wx, wh + 1.55, w.wz);
        dummy.updateMatrix();
        canopies.setMatrixAt(i, dummy.matrix);
      });
      trunks.instanceMatrix.needsUpdate = true;
      canopies.instanceMatrix.needsUpdate = true;
      this.group.add(trunks, canopies);
    } else if (
      maze.materialTheme === 'steel' ||
      maze.materialTheme === 'rusted_steel' ||
      maze.materialTheme === 'futuristic_metal'
    ) {
      // Overhead metallic conduits / pipes spanning upper wall crowns
      const pipeGeo = new THREE.CylinderGeometry(0.14, 0.14, cs * 0.96, 8);
      pipeGeo.rotateZ(Math.PI / 2);
      this.geometries.push(pipeGeo);
      const pipes = new THREE.InstancedMesh(pipeGeo, materials.trimAccent, selectedWalls.length);
      selectedWalls.forEach((w, i) => {
        dummy.position.set(w.wx, wh - 0.18, w.wz);
        dummy.rotation.set(0, (i % 2) * (Math.PI / 2), 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        pipes.setMatrixAt(i, dummy.matrix);
      });
      pipes.instanceMatrix.needsUpdate = true;
      this.group.add(pipes);
    } else if (maze.materialTheme === 'ice') {
      // Crystalline glacier spires along wall crowns
      const spireGeo = new THREE.ConeGeometry(cs * 0.24, 1.35, 5);
      this.geometries.push(spireGeo);
      const spires = new THREE.InstancedMesh(spireGeo, materials.trimAccent, selectedWalls.length);
      selectedWalls.forEach((w, i) => {
        dummy.position.set(w.wx, wh - 0.1, w.wz);
        dummy.rotation.set(0, (i * 0.7) % Math.PI, 0);
        dummy.scale.set(1, 0.8 + (i % 3) * 0.25, 1);
        dummy.updateMatrix();
        spires.setMatrixAt(i, dummy.matrix);
      });
      spires.instanceMatrix.needsUpdate = true;
      this.group.add(spires);
    } else {
      // Stone / wood / sandstone cornice cap trim atop select walls
      const capGeo = new THREE.BoxGeometry(cs + 0.14, 0.2, cs + 0.14);
      this.geometries.push(capGeo);
      const caps = new THREE.InstancedMesh(capGeo, materials.pilasterStone, selectedWalls.length);
      selectedWalls.forEach((w, i) => {
        dummy.position.set(w.wx, wh - 0.08, w.wz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        caps.setMatrixAt(i, dummy.matrix);
      });
      caps.instanceMatrix.needsUpdate = true;
      this.group.add(caps);
    }
  }

  private addLandmarks(
    coords: { x: number; z: number }[],
    maze: MazeDefinition,
    materials: LabyrinthMaterials,
  ): void {
    const pedGeo = new THREE.CylinderGeometry(0.3, 0.4, 0.68, 10);
    const bowlGeo = new THREE.CylinderGeometry(0.42, 0.24, 0.22, 12);
    const emberGeo = new THREE.SphereGeometry(0.2, 10, 8);
    this.geometries.push(pedGeo, bowlGeo, emberGeo);

    for (const cp of coords) {
      const w = gridToWorld(maze, cp, 0);
      const brazier = new THREE.Group();
      brazier.position.set(w.x, 0, w.z);

      const ped = new THREE.Mesh(pedGeo, materials.pilasterStone);
      ped.position.y = 0.34;
      ped.receiveShadow = true;
      const bowl = new THREE.Mesh(bowlGeo, materials.trimAccent);
      bowl.position.y = 0.78;
      bowl.receiveShadow = true;
      const ember = new THREE.Mesh(emberGeo, materials.torchEmber);
      ember.position.y = 0.92;

      brazier.add(ped, bowl, ember);
      this.group.add(brazier);
    }
  }

  private buildStartingCourtyard(maze: MazeDefinition, materials: LabyrinthMaterials): void {
    const cs = maze.cellSize;
    const gateWorld = gridToWorld(maze, maze.entranceGate, 0);
    const courtW = cs * 3;
    const courtD = cs * 2;
    const courtCenterX = gateWorld.x;
    const courtCenterZ = gateWorld.z - cs * 1.5;

    const patioGeo = new THREE.PlaneGeometry(courtW, courtD);
    patioGeo.rotateX(-Math.PI / 2);
    this.geometries.push(patioGeo);
    const patio = new THREE.Mesh(patioGeo, materials.floorStone);
    patio.position.set(courtCenterX, 0.005, courtCenterZ);
    patio.receiveShadow = true;
    this.group.add(patio);

    this.torchPositions.push(
      { x: gateWorld.x - cs * 0.75, y: 1.55, z: gateWorld.z - cs * 0.75 },
      { x: gateWorld.x + cs * 0.75, y: 1.55, z: gateWorld.z - cs * 0.75 },
    );
    this.torchDistances.push(
      { idx: this.torchPositions.length - 2, distSq: 0 },
      { idx: this.torchPositions.length - 1, distSq: 0 },
    );
    this.addLandmarks(
      [
        { x: maze.entranceGate.x - 1, z: -1 },
        { x: maze.entranceGate.x + 1, z: -1 },
      ],
      maze,
      materials,
    );
  }

  private buildExitAlcove(maze: MazeDefinition, materials: LabyrinthMaterials): void {
    const cs = maze.cellSize;
    const gateWorld = gridToWorld(maze, maze.exitGate, 0);
    const alcoveW = cs * 4;
    const alcoveD = cs * 3;
    const cx = gateWorld.x;
    const cz = gateWorld.z + cs * 1.5;

    const floorGeo = new THREE.PlaneGeometry(alcoveW, alcoveD);
    floorGeo.rotateX(-Math.PI / 2);
    this.geometries.push(floorGeo);

    const floor = new THREE.Mesh(floorGeo, materials.floorStone);
    floor.position.set(cx, 0.005, cz);
    floor.receiveShadow = true;

    this.group.add(floor);
  }

  /**
   * The start gate uses the same massive king's-palace design as the exit, but
   * in the maze's own colours and swinging inward on command.
   */
  private buildStartingGate(maze: MazeDefinition, materials: LabyrinthMaterials): void {
    const cs = maze.cellSize;
    const gatePos = gridToWorld(maze, maze.entranceGate, 0);
    const wallFaceZ = gatePos.z - cs / 2;
    const gate = new CastleGate({
      cellSize: cs,
      wallHeight: maze.wallHeight,
      // Mirrored: the gate's front (local +z) faces the courtyard.
      position: { x: gatePos.x, z: wallFaceZ + 0.8 },
      stone: materials.pilasterStone,
      doorMaterial: materials.wallStone,
      doorTrimMaterial: materials.trimAccent,
      autoOpen: false,
      swingInward: true,
      showBeam: false,
    });
    gate.group.rotation.y = Math.PI;
    this.startingGate = gate;
    this.group.add(gate.group);
  }

  /** Targets the start gate open/closed. `immediate` skips the swing animation. */
  setStartingGateOpen(open: boolean, immediate = false): void {
    this.startingGate?.setManualOpen(open, immediate);
  }

  private buildCastleGate(maze: MazeDefinition, materials: LabyrinthMaterials): void {
    const gatePos = gridToWorld(maze, maze.exitGate, 0);
    const gate = new CastleGate({
      cellSize: maze.cellSize,
      wallHeight: maze.wallHeight,
      position: { x: gatePos.x, z: gatePos.z },
      stone: materials.pilasterStone,
    });
    gate.onOpening = () => this.onCastleGateOpening?.();
    this.castleGate = gate;
    this.group.add(gate.group);
  }

  private resolveShadowRadius(quality: GraphicsQuality, shadowDistance: ShadowDistanceMode): number {
    if (shadowDistance === 'off') return 0;
    if (shadowDistance === 'wide' || quality === 'high') return 3;
    return 2;
  }

  setQuality(quality: GraphicsQuality, shadowDistance: ShadowDistanceMode = 'near'): void {
    const nextRadius = this.resolveShadowRadius(quality, shadowDistance);
    if (nextRadius !== this.shadowCellRadius) {
      this.shadowCellRadius = nextRadius;
      this.lastShadowGridX = Number.NaN;
      this.lastShadowGridZ = Number.NaN;
    }

    const nextLights = GRAPHICS_PRESETS[quality].maxTorchLights;
    this.activeTorchLightsCount = nextLights;
    this.flamesAnimated = GRAPHICS_PRESETS[quality].torchParticles;
    this.lastTorchSortX = Number.NaN;
    this.lastTorchSortZ = Number.NaN;
    // Actually remove surplus lights: keeping zero-intensity lights in the scene
    // still makes three.js compile and evaluate every one of them.
    while (this.dynamicTorchLights.length > nextLights) {
      const light = this.dynamicTorchLights.pop();
      if (light) {
        this.group.remove(light);
        light.dispose();
      }
    }
    while (this.dynamicTorchLights.length < nextLights) {
      const light = new THREE.PointLight(this.torchColorHex, 0, 13, 1.6);
      light.position.set(0, -50, 0);
      this.dynamicTorchLights.push(light);
      this.group.add(light);
    }
  }

  private updateShadowPartition(playerX: number, playerZ: number): void {
    const cell = worldToGrid(this.maze, playerX, playerZ);
    if (cell.x === this.lastShadowGridX && cell.z === this.lastShadowGridZ) {
      return;
    }
    this.lastShadowGridX = cell.x;
    this.lastShadowGridZ = cell.z;

    let localCount = 0;
    let distantCount = 0;
    const r = this.shadowCellRadius;

    for (let i = 0; i < this.wallEntries.length; i++) {
      const entry = this.wallEntries[i];
      const isLocal =
        r > 0 && Math.abs(entry.gx - cell.x) <= r && Math.abs(entry.gz - cell.z) <= r;

      if (isLocal && localCount < this.localMaxCount) {
        this.localShadowWallInstanced.setMatrixAt(localCount, entry.matrix);
        localCount++;
      } else {
        this.distantWallInstanced.setMatrixAt(distantCount, entry.matrix);
        distantCount++;
      }
    }

    this.localShadowWallInstanced.count = localCount;
    this.localShadowWallInstanced.instanceMatrix.needsUpdate = true;

    this.distantWallInstanced.count = distantCount;
    this.distantWallInstanced.instanceMatrix.needsUpdate = true;
  }

  private formatBoardDuration(ms: number): string {
    const safeMs = Math.max(0, ms);
    const totalSec = safeMs / 1000;
    if (totalSec < 60) {
      return `${totalSec.toFixed(1)}s`;
    }
    const mins = Math.floor(totalSec / 60);
    const remSec = totalSec - mins * 60;
    return `${mins}m ${remSec.toFixed(1)}s`;
  }

  private drawExitBoardCanvas(entries: ExitBoardEntry[]): void {
    const canvas = this.exitBoardCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Dark obsidian slate backing
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#0f131b');
    bg.addColorStop(1, '#090b10');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Brass inset border
    ctx.strokeStyle = '#d4a037';
    ctx.lineWidth = 10;
    ctx.strokeRect(18, 18, w - 36, h - 36);

    ctx.strokeStyle = 'rgba(244, 197, 91, 0.25)';
    ctx.lineWidth = 2;
    ctx.strokeRect(32, 32, w - 64, h - 64);

    // Header Title
    ctx.fillStyle = '#f4c55b';
    ctx.font = 'bold 42px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('FINISH BOARD', w / 2, 86);

    ctx.fillStyle = '#c6c1b8';
    ctx.font = '600 24px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.fillText(this.maze.name.slice(0, 30), w / 2, 130);

    // Divider line
    ctx.fillStyle = 'rgba(212, 160, 55, 0.45)';
    ctx.fillRect(64, 162, w - 128, 3);

    const sorted = [...entries].sort((a, b) => {
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      if (a.finished && b.finished) {
        return (a.timeMs ?? 0) - (b.timeMs ?? 0);
      }
      return 0;
    });

    const displayList = sorted.slice(0, 4);
    if (displayList.length === 0) {
      ctx.fillStyle = '#9ca3af';
      ctx.font = '500 28px system-ui, -apple-system, "Segoe UI", sans-serif';
      ctx.fillText('Exit outside through the door to record your time', w / 2, h / 2 + 20);
    } else {
      let finishedRank = 0;
      displayList.forEach((entry, idx) => {
        const rowY = 205 + idx * 124;
        ctx.fillStyle = entry.finished ? 'rgba(20, 32, 26, 0.9)' : 'rgba(22, 26, 36, 0.85)';
        ctx.beginPath();
        ctx.roundRect(58, rowY, w - 116, 102, 16);
        ctx.fill();

        ctx.strokeStyle = entry.finished ? 'rgba(74, 210, 149, 0.45)' : 'rgba(255, 255, 255, 0.12)';
        ctx.lineWidth = 2;
        ctx.stroke();

        const palette =
          PLAYER_COLORS[
            ((Math.floor(entry.colorIndex) % PLAYER_COLORS.length) + PLAYER_COLORS.length) %
              PLAYER_COLORS.length
          ];

        // Rank badge
        ctx.textAlign = 'left';
        if (entry.finished) {
          finishedRank += 1;
          ctx.fillStyle = finishedRank === 1 ? '#f4c55b' : '#4ad295';
          ctx.font = 'bold 34px system-ui, -apple-system, "Segoe UI", sans-serif';
          ctx.fillText(`#${finishedRank}`, 84, rowY + 52);
        } else {
          ctx.fillStyle = '#6b7280';
          ctx.font = 'bold 28px system-ui, -apple-system, "Segoe UI", sans-serif';
          ctx.fillText('—', 92, rowY + 52);
        }

        // Player swatch circle
        ctx.fillStyle = palette.hex;
        ctx.beginPath();
        ctx.arc(168, rowY + 51, 13, 0, Math.PI * 2);
        ctx.fill();

        // Explorer name
        ctx.fillStyle = '#f2ece1';
        ctx.font = 'bold 31px system-ui, -apple-system, "Segoe UI", sans-serif';
        ctx.fillText(entry.displayName.slice(0, 16), 198, rowY + 52);

        // Completion time (seconds/minutes) or inside status
        ctx.textAlign = 'right';
        if (entry.finished && typeof entry.timeMs === 'number') {
          ctx.fillStyle = finishedRank === 1 ? '#f4c55b' : '#4ad295';
          ctx.font = 'bold 34px monospace';
          ctx.fillText(this.formatBoardDuration(entry.timeMs), w - 84, rowY + 52);
        } else {
          ctx.fillStyle = '#9ca3af';
          ctx.font = '600 24px system-ui, -apple-system, "Segoe UI", sans-serif';
          ctx.fillText('Inside Maze...', w - 84, rowY + 52);
        }
      });
    }

    if (this.exitBoardTexture) {
      this.exitBoardTexture.needsUpdate = true;
    }
  }

  updateExitLeaderboard(entries: ExitBoardEntry[]): void {
    const digest = JSON.stringify(
      entries.map((e) => [e.displayName, e.colorIndex, e.finished, e.timeMs ?? null]),
    );
    if (digest === this.lastBoardDigest) return;
    this.lastBoardDigest = digest;
    this.drawExitBoardCanvas(entries);
  }

  private buildExitResultsBoard(maze: MazeDefinition, materials: LabyrinthMaterials): void {
    const cs = maze.cellSize;
    const halfH = (maze.height * cs) / 2;
    const gateWorld = gridToWorld(maze, maze.exitGate, 0);

    // Outdoor board stands on the right side of the exterior exit plaza facing back toward the exit archway
    const boardGroup = new THREE.Group();
    boardGroup.position.set(gateWorld.x + cs * 0.92, 0, halfH + cs * 1.48);
    boardGroup.rotation.y = Math.PI - 0.36;

    const postGeo = new THREE.CylinderGeometry(0.085, 0.1, 2.75, 10);
    const finialGeo = new THREE.SphereGeometry(0.125, 10, 8);
    const frameGeo = new THREE.BoxGeometry(2.85, 2.08, 0.16);
    const panelGeo = new THREE.PlaneGeometry(2.62, 1.9);
    const basePlinthGeo = new THREE.BoxGeometry(3.15, 0.24, 0.56);

    this.geometries.push(postGeo, finialGeo, frameGeo, panelGeo, basePlinthGeo);

    const plinth = new THREE.Mesh(basePlinthGeo, materials.pilasterStone);
    plinth.position.y = 0.12;
    plinth.receiveShadow = true;

    const postL = new THREE.Mesh(postGeo, materials.pilasterStone);
    postL.position.set(-1.38, 1.38, 0);
    postL.castShadow = true;
    const postR = new THREE.Mesh(postGeo, materials.pilasterStone);
    postR.position.set(1.38, 1.38, 0);
    postR.castShadow = true;

    const finL = new THREE.Mesh(finialGeo, materials.trimAccent);
    finL.position.set(-1.38, 2.82, 0);
    const finR = new THREE.Mesh(finialGeo, materials.trimAccent);
    finR.position.set(1.38, 2.82, 0);

    const frame = new THREE.Mesh(frameGeo, materials.trimAccent);
    frame.position.set(0, 1.72, 0);
    frame.castShadow = true;

    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 768;
    this.exitBoardCanvas = canvas;

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.exitBoardTexture = tex;

    const boardMat = new THREE.MeshBasicMaterial({ map: tex });
    this.ownMaterials.push(boardMat);

    const frontFace = new THREE.Mesh(panelGeo, boardMat);
    frontFace.position.set(0, 1.72, 0.086);

    const backFace = new THREE.Mesh(panelGeo, boardMat);
    backFace.position.set(0, 1.72, -0.086);
    backFace.rotation.y = Math.PI;

    const boardLight = new THREE.PointLight(0xf4c55b, 2.4, 9.5, 1.5);
    boardLight.position.set(0, 2.95, 1.0);
    this.exitBoardLight = boardLight;

    boardGroup.add(plinth, postL, postR, finL, finR, frame, frontFace, backFace, boardLight);
    this.group.add(boardGroup);

    this.drawExitBoardCanvas([]);
  }

  /** A small signboard in the start courtyard (or centre chamber) with the goal and active rules. */
  private buildStartBoard(maze: MazeDefinition, materials: LabyrinthMaterials): void {
    const cs = maze.cellSize;
    const centerStart = (maze.spawns[0]?.z ?? -1) >= 0;
    const anchor = centerStart
      ? gridToWorld(maze, { x: Math.floor(maze.width / 2), z: Math.floor(maze.height / 2) }, 0)
      : gridToWorld(maze, maze.entranceGate, 0);

    const group = new THREE.Group();
    if (centerStart) {
      group.position.set(anchor.x + cs * 0.95, 0, anchor.z);
      group.rotation.y = -Math.PI / 2;
    } else {
      group.position.set(anchor.x + cs * 0.95, 0, anchor.z - cs * 1.15);
      group.rotation.y = Math.PI;
    }

    const postGeo = new THREE.CylinderGeometry(0.07, 0.09, 2.1, 8);
    const frameGeo = new THREE.BoxGeometry(3.1, 1.75, 0.1);
    const panelGeo = new THREE.PlaneGeometry(2.9, 1.56);
    this.geometries.push(postGeo, frameGeo, panelGeo);

    const postL = new THREE.Mesh(postGeo, materials.pilasterStone);
    postL.position.set(-1.35, 1.05, 0);
    const postR = new THREE.Mesh(postGeo, materials.pilasterStone);
    postR.position.set(1.35, 1.05, 0);
    const frame = new THREE.Mesh(frameGeo, materials.trimAccent);
    frame.position.set(0, 1.55, -0.02);

    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 560;
    this.startBoardCanvas = canvas;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    this.startBoardTexture = texture;
    const panelMat = new THREE.MeshBasicMaterial({ map: texture });
    this.ownMaterials.push(panelMat);
    const panel = new THREE.Mesh(panelGeo, panelMat);
    panel.position.set(0, 1.55, 0.05);

    group.add(postL, postR, frame, panel);
    this.group.add(group);
    this.drawStartBoard({ title: maze.name, goal: '', rules: [] });
  }

  /** Updates the start board text (only redraws when the content actually changes). */
  setStartBoardText(text: StartBoardText): void {
    const digest = `${text.title}|${text.goal}|${text.rules.join('|')}`;
    if (digest === this.startBoardDigest) return;
    this.startBoardDigest = digest;
    this.drawStartBoard(text);
    if (this.startBoardTexture) this.startBoardTexture.needsUpdate = true;
  }

  private drawStartBoard(text: StartBoardText): void {
    const canvas = this.startBoardCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#12151c');
    bg.addColorStop(1, '#090b10');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#d4a037';
    ctx.lineWidth = 9;
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.strokeStyle = 'rgba(244, 197, 91, 0.25)';
    ctx.lineWidth = 2;
    ctx.strokeRect(30, 30, w - 60, h - 60);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';

    ctx.fillStyle = '#f4c55b';
    ctx.font = 'bold 54px Georgia, serif';
    ctx.fillText(fitCanvasText(ctx, text.title, w - 120), w / 2, 104);

    ctx.strokeStyle = 'rgba(212, 160, 55, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(80, 132);
    ctx.lineTo(w - 80, 132);
    ctx.stroke();

    ctx.fillStyle = '#e8e2d6';
    ctx.font = '30px system-ui, sans-serif';
    const goalLines = wrapCanvasText(ctx, text.goal || 'Find the castle gate and escape.', w - 130);
    let y = 188;
    for (const line of goalLines.slice(0, 6)) {
      ctx.fillText(line, w / 2, y);
      y += 40;
    }

    if (text.rules.length > 0) {
      ctx.fillStyle = '#fdba74';
      ctx.font = 'bold 27px system-ui, sans-serif';
      ctx.fillText(
        fitCanvasText(ctx, `Active: ${text.rules.join(' · ')}`, w - 120),
        w / 2,
        Math.min(h - 82, Math.max(y + 26, h - 108)),
      );
    }

    ctx.fillStyle = '#c6c1b8';
    ctx.font = 'italic 26px Georgia, serif';
    ctx.fillText('Enjoy your Journey', w / 2, h - 30);
  }

  private buildCelebrationFireworks(): void {
    const sparkGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
    });
    this.geometries.push(sparkGeo);
    this.ownMaterials.push(sparkMat);

    const mesh = new THREE.InstancedMesh(sparkGeo, sparkMat, MAX_CELEBRATION_SPARKS);
    mesh.count = 0;
    mesh.frustumCulled = false;
    this.celebrationInstanced = mesh;
    this.group.add(mesh);

    for (let i = 0; i < MAX_CELEBRATION_SPARKS; i++) {
      this.celebrationSparks.push({
        x: 0,
        y: -20,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        colorHex: 0xf4c55b,
      });
    }
  }

  startCelebration(): void {
    this.celebrationActive = true;
    this.spawnCelebrationBurst();
    // Set the timer after the first burst, otherwise the next update spawns a
    // second burst in the very next frame.
    this.celebrationBurstTimer = 0.65 + Math.random() * 0.45;
  }

  stopCelebration(): void {
    this.celebrationActive = false;
    // Kill live sparks too, otherwise the next update writes them back and the
    // fireworks keep running for another ~2 seconds after stopping.
    for (const spark of this.celebrationSparks) {
      spark.life = 0;
    }
    if (this.celebrationInstanced) {
      this.celebrationInstanced.count = 0;
      this.celebrationInstanced.instanceMatrix.needsUpdate = true;
    }
  }

  private spawnCelebrationBurst(): void {
    const cs = this.maze.cellSize;
    const halfH = (this.maze.height * cs) / 2;
    const gateWorld = gridToWorld(this.maze, this.maze.exitGate, 0);
    const burstColors = [0xf4c55b, 0x4ad295, 0x38bdf8, 0xfb923c, 0xf472b6];

    const originX = gateWorld.x + (Math.random() - 0.5) * cs * 2.2;
    const originY = 2.8 + Math.random() * 1.8;
    const originZ = halfH + cs * (0.8 + Math.random() * 0.9);

    let spawned = 0;
    for (let i = 0; i < this.celebrationSparks.length && spawned < 32; i++) {
      const p = this.celebrationSparks[i];
      if (p.life > 0) continue;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.72;
      const speed = 2.6 + Math.random() * 3.8;
      p.x = originX;
      p.y = originY;
      p.z = originZ;
      p.vx = Math.cos(theta) * Math.sin(phi) * speed;
      p.vy = Math.cos(phi) * speed * 0.9 + 1.8;
      p.vz = Math.sin(theta) * Math.sin(phi) * speed;
      p.maxLife = 1.2 + Math.random() * 0.85;
      p.life = p.maxLife;
      p.colorHex = burstColors[(spawned + Math.floor(Math.random() * 5)) % burstColors.length];
      spawned++;
    }
  }

  private updateCelebrationFireworks(dt: number): void {
    if (!this.celebrationInstanced) return;

    if (this.celebrationActive) {
      this.celebrationBurstTimer -= dt;
      if (this.celebrationBurstTimer <= 0) {
        this.spawnCelebrationBurst();
        this.celebrationBurstTimer = 0.65 + Math.random() * 0.45;
      }
    }

    let activeCount = 0;
    for (let i = 0; i < this.celebrationSparks.length; i++) {
      const p = this.celebrationSparks[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) continue;

      p.vy -= 5.2 * dt;
      p.x += p.vx * dt;
      p.y = Math.max(0.08, p.y + p.vy * dt);
      p.z += p.vz * dt;

      const ratio = Math.max(0.08, p.life / p.maxLife);
      this.scratchPos.set(p.x, p.y, p.z);
      this.scratchEuler.set(p.life * 6, p.life * 4, p.life * 5);
      this.scratchQuat.setFromEuler(this.scratchEuler);
      this.scratchScale.set(ratio, ratio * 1.4, ratio);
      this.scratchMat.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
      this.celebrationInstanced.setMatrixAt(activeCount, this.scratchMat);
      this.celebrationColorScratch.setHex(p.colorHex);
      this.celebrationInstanced.setColorAt(activeCount, this.celebrationColorScratch);
      activeCount++;
    }

    const prevCount = this.celebrationInstanced.count;
    this.celebrationInstanced.count = activeCount;
    if (activeCount > 0 || prevCount > 0) {
      this.celebrationInstanced.instanceMatrix.needsUpdate = true;
      if (this.celebrationInstanced.instanceColor) {
        this.celebrationInstanced.instanceColor.needsUpdate = true;
      }
    }
  }

  private buildMechanicsVisuals(maze: MazeDefinition, materials: LabyrinthMaterials): void {
    const cs = maze.cellSize;
    const wh = maze.wallHeight;

    // 1. Key Relics
    if (maze.relics && maze.relics.length > 0) {
      const pedGeo = new THREE.CylinderGeometry(0.28, 0.36, 0.42, 12);
      const coreGeo = new THREE.OctahedronGeometry(0.26, 0);
      const ringGeo = new THREE.TorusGeometry(0.36, 0.032, 8, 24);
      this.geometries.push(pedGeo, coreGeo, ringGeo);

      for (const relic of maze.relics) {
        const w = gridToWorld(maze, relic.coord, 0);
        const rGroup = new THREE.Group();
        rGroup.position.set(w.x, 0, w.z);

        const ped = new THREE.Mesh(pedGeo, materials.pilasterStone);
        ped.position.y = 0.21;
        ped.receiveShadow = true;

        const coreMat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(relic.color),
          emissive: new THREE.Color(relic.color),
          emissiveIntensity: 1.45,
          roughness: 0.16,
          metalness: 0.55,
        });
        this.ownMaterials.push(coreMat);

        const core = new THREE.Mesh(coreGeo, coreMat);
        core.position.y = 1.25;

        const ring = new THREE.Mesh(ringGeo, materials.trimAccent);
        ring.position.y = 1.25;

        rGroup.add(ped, core, ring);
        this.group.add(rGroup);
        this.relicVisuals.push({
          id: relic.id,
          group: rGroup,
          core,
          ring,
          collected: false,
        });
      }
    }

    // 2. Pressure Plates & Wall Lever Switches
    if (maze.plates && maze.plates.length > 0) {
      const plateFrameGeo = new THREE.BoxGeometry(1.42, 0.08, 1.42);
      const platePadGeo = new THREE.BoxGeometry(1.16, 0.09, 1.16);
      const postGeo = new THREE.CylinderGeometry(0.14, 0.18, 1.15, 10);
      const leverGeo = new THREE.CylinderGeometry(0.035, 0.045, 0.62, 8);
      leverGeo.translate(0, 0.26, 0);
      this.geometries.push(plateFrameGeo, platePadGeo, postGeo, leverGeo);

      for (const mech of maze.plates) {
        const w = gridToWorld(maze, mech.coord, 0);
        const indicatorMat = new THREE.MeshStandardMaterial({
          color: 0xd97706,
          emissive: new THREE.Color(0xb45309),
          emissiveIntensity: 0.85,
          roughness: 0.35,
          metalness: 0.45,
        });
        this.ownMaterials.push(indicatorMat);

        if (mech.kind === 'plate') {
          const frame = new THREE.Mesh(plateFrameGeo, materials.darkIron);
          frame.position.set(w.x, 0.04, w.z);
          frame.receiveShadow = true;

          const pad = new THREE.Mesh(platePadGeo, indicatorMat);
          pad.position.set(w.x, 0.095, w.z);
          this.group.add(frame, pad);
          this.plateVisuals.push({
            id: mech.id,
            kind: 'plate',
            padOrLever: pad,
            indicatorMat,
            active: false,
          });
        } else {
          const post = new THREE.Mesh(postGeo, materials.pilasterStone);
          post.position.set(w.x, 0.575, w.z);
          post.receiveShadow = true;

          const lever = new THREE.Mesh(leverGeo, indicatorMat);
          lever.position.set(w.x, 1.1, w.z);
          lever.rotation.z = -0.52;
          this.group.add(post, lever);
          this.plateVisuals.push({
            id: mech.id,
            kind: 'switch',
            padOrLever: lever,
            indicatorMat,
            active: false,
          });
        }
      }
    }

    // 3. Sealed Relic Exit Gate & Shortcut Gates
    if (maze.gates && maze.gates.length > 0) {
      const barGeo = new THREE.CylinderGeometry(0.075, 0.075, wh * 0.72, 10);
      const crossGeo = new THREE.BoxGeometry(cs * 0.94, 0.16, 0.2);
      this.geometries.push(barGeo, crossGeo);

      for (const gate of maze.gates) {
        const w = gridToWorld(maze, gate.coord, 0);
        const horizontalCorridor =
          gate.coord.x > 0 &&
          gate.coord.x < maze.width - 1 &&
          gate.coord.z > 0 &&
          gate.coord.z < maze.height - 1 &&
          maze.layout[gate.coord.z][gate.coord.x - 1] !== 1 &&
          maze.layout[gate.coord.z][gate.coord.x + 1] !== 1;

        const gateRoot = new THREE.Group();
        gateRoot.position.set(w.x, 0, w.z);
        if (horizontalCorridor) {
          gateRoot.rotation.y = Math.PI / 2;
        }

        const lockBarMat = new THREE.MeshStandardMaterial({
          color: gate.kind === 'relic_exit' ? 0xf59e0b : 0x38bdf8,
          emissive: new THREE.Color(gate.kind === 'relic_exit' ? 0xd97706 : 0x0284c7),
          emissiveIntensity: 1.0,
          roughness: 0.28,
          metalness: 0.55,
        });
        this.ownMaterials.push(lockBarMat);

        const barGroup = new THREE.Group();
        const bars = 5;
        const span = cs * 0.78;
        for (let i = 0; i < bars; i++) {
          const bx = -span / 2 + (span / (bars - 1)) * i;
          const bar = new THREE.Mesh(barGeo, materials.darkIron);
          bar.position.set(bx, (wh * 0.72) / 2, 0);
          barGroup.add(bar);
        }

        const runeCross = new THREE.Mesh(crossGeo, lockBarMat);
        runeCross.position.set(0, 1.45, 0);
        barGroup.add(runeCross);

        const topCross = new THREE.Mesh(crossGeo, materials.trimAccent);
        topCross.position.set(0, wh * 0.7, 0);
        barGroup.add(topCross);

        gateRoot.add(barGroup);
        this.group.add(gateRoot);
        this.gateVisuals.push({
          id: gate.id,
          kind: gate.kind,
          barGroup,
          closedY: 0,
          openY: -wh * 0.74,
          isOpen: false,
          lockBarMat,
        });
      }
    }
  }

  getRaycastTargets(): THREE.Object3D[] {
    return [this.localShadowWallInstanced, this.distantWallInstanced, this.floorMesh];
  }

  private renderPingText(
    ctx: CanvasRenderingContext2D,
    label: string,
    meters: number,
    hexColor: string,
  ): void {
    ctx.clearRect(0, 0, 256, 64);
    ctx.font = 'bold 20px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.92)';
    ctx.lineWidth = 4.5;
    const text = `${label} · ${meters}m`;
    ctx.strokeText(text, 128, 32);
    ctx.fillStyle = hexColor;
    ctx.fillText(text, 128, 32);
  }

  syncWorldState(worldState: MatchWorldState, relicHuntEnabled: boolean): void {
    const collectedSet = new Set(worldState.collectedRelicIds);
    for (const rv of this.relicVisuals) {
      rv.collected = collectedSet.has(rv.id);
      rv.group.visible = relicHuntEnabled && !rv.collected;
    }

    const activePlateSet = new Set(worldState.activePlateIds);
    const activeSwitchSet = new Set(worldState.activeSwitchIds);
    for (const pv of this.plateVisuals) {
      const active =
        pv.kind === 'plate' ? activePlateSet.has(pv.id) : activeSwitchSet.has(pv.id);
      pv.active = active;
      pv.indicatorMat.color.setHex(active ? 0x10b981 : 0xd97706);
      pv.indicatorMat.emissive.setHex(active ? 0x059669 : 0xb45309);
      pv.indicatorMat.emissiveIntensity = active ? 1.35 : 0.85;
    }

    const openGateSet = new Set(worldState.openGateIds);
    for (const gv of this.gateVisuals) {
      gv.isOpen =
        gv.kind === 'relic_exit'
          ? !relicHuntEnabled || worldState.exitUnlocked
          : openGateSet.has(gv.id);
      gv.lockBarMat.color.setHex(
        gv.isOpen ? 0x34d399 : gv.kind === 'relic_exit' ? 0xf59e0b : 0x38bdf8,
      );
      gv.lockBarMat.emissive.setHex(
        gv.isOpen ? 0x059669 : gv.kind === 'relic_exit' ? 0xd97706 : 0x0284c7,
      );
    }

    this.syncMarkers(worldState.markers);
    this.syncPings(worldState.pings);
  }

  /**
   * Disposes a short-lived visual's geometry/material and removes them from the
   * teardown lists, so expired markers/pings do not accumulate GPU resources.
   */
  private disposeVisualGroup(group: THREE.Object3D): void {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    group.traverse((child) => {
      const withGeometry = child as THREE.Mesh;
      if (withGeometry.geometry) geometries.add(withGeometry.geometry);
      const material = withGeometry.material;
      if (Array.isArray(material)) material.forEach((m) => materials.add(m));
      else if (material) materials.add(material);
    });
    for (const geometry of geometries) {
      geometry.dispose();
      const index = this.geometries.indexOf(geometry);
      if (index >= 0) this.geometries.splice(index, 1);
    }
    for (const material of materials) {
      material.dispose();
      const index = this.ownMaterials.indexOf(material);
      if (index >= 0) this.ownMaterials.splice(index, 1);
    }
  }

  syncMarkers(markers: TrailMarkerItem[]): void {
    const keepIds = new Set(markers.map((m) => m.id));
    for (const [id, meshGroup] of this.markerVisuals.entries()) {
      if (!keepIds.has(id)) {
        this.markerGroup.remove(meshGroup);
        this.disposeVisualGroup(meshGroup);
        this.markerVisuals.delete(id);
      }
    }

    for (const m of markers) {
      if (this.markerVisuals.has(m.id)) continue;
      const palette =
        PLAYER_COLORS[
          ((Math.floor(m.colorIndex) % PLAYER_COLORS.length) + PLAYER_COLORS.length) %
            PLAYER_COLORS.length
        ];
      const grp = new THREE.Group();
      grp.position.set(
        m.position.x + m.normal.x * 0.04,
        m.position.y + m.normal.y * 0.04,
        m.position.z + m.normal.z * 0.04,
      );

      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(palette.hex),
        emissive: new THREE.Color(palette.hex),
        emissiveIntensity: 1.55,
        roughness: 0.25,
      });
      this.ownMaterials.push(mat);

      if (m.kind === 'flare') {
        const stickGeo = new THREE.CylinderGeometry(0.032, 0.038, 0.26, 8);
        const haloGeo = new THREE.SphereGeometry(0.11, 10, 8);
        this.geometries.push(stickGeo, haloGeo);
        const stick = new THREE.Mesh(stickGeo, mat);
        stick.position.y = 0.08;
        stick.rotation.z = 0.25;
        const halo = new THREE.Mesh(haloGeo, mat);
        halo.position.y = 0.19;
        grp.add(stick, halo);
      } else {
        const ringGeo = new THREE.RingGeometry(0.14, 0.24, 16);
        this.geometries.push(ringGeo);
        const disc = new THREE.Mesh(ringGeo, mat);
        const quat = new THREE.Quaternion().setFromUnitVectors(
          new THREE.Vector3(0, 0, 1),
          new THREE.Vector3(m.normal.x, m.normal.y, m.normal.z).normalize(),
        );
        disc.quaternion.copy(quat);
        grp.add(disc);
      }

      this.markerGroup.add(grp);
      this.markerVisuals.set(m.id, grp);
    }
  }

  syncPings(pings: WorldPingItem[]): void {
    const keepIds = new Set(pings.map((p) => p.id));
    for (const [id, entry] of this.pingVisuals.entries()) {
      if (!keepIds.has(id)) {
        this.pingGroup.remove(entry.group);
        this.disposeVisualGroup(entry.group);
        entry.texture.dispose();
        this.pingVisuals.delete(id);
      }
    }

    for (const p of pings) {
      if (this.pingVisuals.has(p.id)) continue;
      const palette =
        PLAYER_COLORS[
          ((Math.floor(p.colorIndex) % PLAYER_COLORS.length) + PLAYER_COLORS.length) %
            PLAYER_COLORS.length
        ];
      const grp = new THREE.Group();
      grp.position.set(p.position.x, p.position.y, p.position.z);

      const beamGeo = new THREE.CylinderGeometry(0.06, 0.14, 4.5, 10, 1, true);
      const ringGeo = new THREE.RingGeometry(0.24, 0.34, 24);
      ringGeo.rotateX(-Math.PI / 2);
      this.geometries.push(beamGeo, ringGeo);

      const beamMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(palette.hex),
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
        depthTest: false,
        side: THREE.DoubleSide,
      });
      this.ownMaterials.push(beamMat);

      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.y = 2.25;
      beam.renderOrder = 9996;

      const ring = new THREE.Mesh(ringGeo, beamMat);
      ring.position.y = 0.08;
      ring.renderOrder = 9996;

      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 64;
      const ctx = canvas.getContext('2d')!;
      this.renderPingText(ctx, p.label, 0, palette.hex);
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      const spriteMat = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(spriteMat);
      sprite.position.y = 1.6;
      sprite.scale.set(1.65, 0.42, 1);
      sprite.renderOrder = 9998;

      grp.add(beam, ring, sprite);
      this.pingGroup.add(grp);
      this.pingVisuals.set(p.id, {
        item: p,
        group: grp,
        beam,
        ring,
        sprite,
        spriteMat,
        texture,
        lastMeterText: '',
      });
    }
  }

  update(elapsedTime: number, playerX: number, playerZ: number, dt = 0.016): void {
    this.updateShadowPartition(playerX, playerZ);
    this.updateCelebrationFireworks(dt);
    this.castleGate?.update(playerX, playerZ, dt, elapsedTime);
    this.startingGate?.update(playerX, playerZ, dt, elapsedTime);

    if (this.exitBoardLight) {
      this.exitBoardLight.intensity = 2.2 + Math.sin(elapsedTime * 2.4) * 0.25;
    }

    // Animate Key Relics
    for (let i = 0; i < this.relicVisuals.length; i++) {
      const rv = this.relicVisuals[i];
      if (!rv.group.visible) continue;
      rv.core.rotation.y = elapsedTime * 1.7 + i;
      rv.core.position.y = 1.25 + Math.sin(elapsedTime * 2.5 + i) * 0.12;
      rv.ring.rotation.x = elapsedTime * 1.1 + i;
      rv.ring.rotation.y = elapsedTime * 0.8;
    }

    // Animate Pressure Plates & Lever Switches
    const animBlend = 1 - Math.exp(-12 * dt);
    for (const pv of this.plateVisuals) {
      if (pv.kind === 'plate') {
        const targetY = pv.active ? 0.042 : 0.095;
        pv.padOrLever.position.y = THREE.MathUtils.lerp(pv.padOrLever.position.y, targetY, animBlend);
      } else {
        const targetRot = pv.active ? 0.52 : -0.52;
        pv.padOrLever.rotation.z = THREE.MathUtils.lerp(
          pv.padOrLever.rotation.z,
          targetRot,
          animBlend,
        );
      }
    }

    // Animate Sealed Exit Gate & Shortcut Gates
    for (const gv of this.gateVisuals) {
      const targetY = gv.isOpen ? gv.openY : gv.closedY;
      gv.barGroup.position.y = THREE.MathUtils.lerp(gv.barGroup.position.y, targetY, animBlend);
      gv.barGroup.visible = gv.barGroup.position.y > gv.openY + 0.05;
    }

    // Animate Pings + distance meters
    for (const pv of this.pingVisuals.values()) {
      const dist = Math.round(Math.hypot(pv.item.position.x - playerX, pv.item.position.z - playerZ));
      const nextText = `${pv.item.label}:${dist}`;
      if (nextText !== pv.lastMeterText && pv.texture.image) {
        pv.lastMeterText = nextText;
        const ctx = (pv.texture.image as HTMLCanvasElement).getContext('2d');
        if (ctx) {
          const palette =
            PLAYER_COLORS[
              ((Math.floor(pv.item.colorIndex) % PLAYER_COLORS.length) + PLAYER_COLORS.length) %
                PLAYER_COLORS.length
            ];
          this.renderPingText(ctx, pv.item.label, dist, palette.hex);
          pv.texture.needsUpdate = true;
        }
      }
      const pulse = 1 + Math.sin(elapsedTime * 5.2) * 0.25;
      pv.ring.scale.set(pulse, pulse, pulse);
    }

    if (
      this.flamesAnimated &&
      this.torchFlamesInstanced &&
      this.baseFlameMatrices.length > 0 &&
      (this.lastFlameUpdateElapsed < 0 || elapsedTime - this.lastFlameUpdateElapsed >= 0.04)
    ) {
      this.lastFlameUpdateElapsed = elapsedTime;
      for (let i = 0; i < this.baseFlameMatrices.length; i++) {
        this.baseFlameMatrices[i].decompose(this.scratchPos, this.scratchQuat, this.scratchScale);
        const f = 0.88 + Math.sin(elapsedTime * 11 + i * 2.1) * 0.14;
        this.scratchScale.set(1, Math.max(0.1, f), 1);
        this.scratchMat.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
        this.torchFlamesInstanced.setMatrixAt(i, this.scratchMat);
      }
      this.torchFlamesInstanced.instanceMatrix.needsUpdate = true;
    }

    if (this.dynamicTorchLights.length > 0 && this.torchPositions.length > 0) {
      const movedSq =
        Number.isNaN(this.lastTorchSortX) || Number.isNaN(this.lastTorchSortZ)
          ? Number.POSITIVE_INFINITY
          : (playerX - this.lastTorchSortX) ** 2 + (playerZ - this.lastTorchSortZ) ** 2;

      if (movedSq > 0.12) {
        this.lastTorchSortX = playerX;
        this.lastTorchSortZ = playerZ;
        for (let i = 0; i < this.torchPositions.length; i++) {
          const t = this.torchPositions[i];
          const dx = t.x - playerX;
          const dz = t.z - playerZ;
          this.torchDistances[i].idx = i;
          this.torchDistances[i].distSq = dx * dx + dz * dz;
        }
        this.torchDistances.sort((a, b) => a.distSq - b.distSq);
      }

      for (let i = 0; i < this.dynamicTorchLights.length; i++) {
        const light = this.dynamicTorchLights[i];
        const entry = this.torchDistances[i];
        if (i < this.activeTorchLightsCount && entry && entry.distSq < 28 * 28) {
          const spot = this.torchPositions[entry.idx];
          light.position.set(spot.x, spot.y, spot.z);
          light.intensity = 2.0 + Math.sin(elapsedTime * 8.5 + i * 1.7) * 0.24;
        } else {
          light.intensity = 0;
        }
      }
    }
  }

  dispose(): void {
    this.geometries.forEach((g) => g.dispose());
    this.geometries.length = 0;
    this.ownMaterials.forEach((m) => m.dispose());
    this.ownMaterials.length = 0;
    for (const entry of this.pingVisuals.values()) {
      entry.texture.dispose();
      entry.spriteMat.dispose();
    }
    this.pingVisuals.clear();
    this.markerVisuals.clear();
    this.castleGate?.dispose();
    this.castleGate = null;
    this.startingGate?.dispose();
    this.startingGate = null;
    this.exitBoardTexture?.dispose();
    this.exitBoardTexture = null;
    this.exitBoardCanvas = null;
    this.exitBoardLight = null;
    this.startBoardTexture?.dispose();
    this.startBoardTexture = null;
    this.startBoardCanvas = null;
    this.startBoardDigest = '';
    this.celebrationInstanced = null;
  }
}
