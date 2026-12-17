import * as THREE from 'three';
import {
  EXIT_PLAZA_MAX_DEPTH,
  getLobbyPlazaBounds,
  isInsideLobbyPlaza,
} from '../../shared/collision.ts';
import type {
  GraphicsQuality,
  MaterialThemeId,
  MazeDefinition,
  TimeOfDayPreset,
  WeatherType,
} from '../../shared/types.ts';

export interface AmbientAtmosphere {
  timeOfDay?: TimeOfDayPreset;
  weather?: WeatherType;
}

export interface AmbientPropPlacement {
  x: number;
  z: number;
  rotation: number;
  scale: number;
  tint: number;
}

export interface AmbientMotePlacement {
  x: number;
  y: number;
  z: number;
  phase: number;
  speed: number;
  amplitude: number;
  tint: number;
}

export interface AmbientSceneryLayout {
  style: 'foliage' | 'banner' | 'crystal';
  props: AmbientPropPlacement[];
  motes: AmbientMotePlacement[];
  mist: AmbientMotePlacement[];
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickStyle(theme: MaterialThemeId): AmbientSceneryLayout['style'] {
  if (theme === 'hedge_foliage' || theme === 'tree_bark' || theme === 'wood') return 'foliage';
  if (theme === 'ice') return 'crystal';
  return 'banner';
}

function resolveTints(
  theme: MaterialThemeId,
  atmosphere: AmbientAtmosphere,
): { moteTints: number[]; propTints: number[] } {
  const weather = atmosphere.weather;
  const time = atmosphere.timeOfDay;
  const nightLike = time === 'night' || time === 'dawn' || time === 'sunset';

  if (weather === 'ash') {
    return {
      moteTints: [0xff8a3d, 0xffb357, 0xffd27a],
      propTints: [0xf1e6d2, 0xd9a066, 0xb87648],
    };
  }
  if (weather === 'snow' || theme === 'ice') {
    return {
      moteTints: [0xd9f0ff, 0x9fd0ff, 0xffffff],
      propTints: [0xdcefff, 0xb7d9f5, 0xf4fbff],
    };
  }
  if (theme === 'sandstone' || weather === 'dust') {
    return {
      moteTints: [0xffe0a8, 0xf2c078, 0xfff0cc],
      propTints: [0xf4e3c2, 0xd9a441, 0xc4874a],
    };
  }
  if (nightLike) {
    return {
      moteTints: [0xd7ff9c, 0xffe7a0, 0xc9f2ff],
      propTints: [0x9be06c, 0xf4c55b, 0xd8c3a5],
    };
  }
  if (
    theme === 'basalt' ||
    theme === 'obsidian' ||
    theme === 'rusted_steel' ||
    theme === 'steel' ||
    theme === 'futuristic_metal'
  ) {
    return {
      moteTints: [0xffc46b, 0xffd9a0, 0xa9d8ff],
      propTints: [0x9fb4c7, 0xf4c55b, 0xe07a3c],
    };
  }
  return {
    moteTints: [0xffe7b0, 0xfff5d6, 0xb7e3ff],
    propTints: [0x8fce6a, 0xf4c55b, 0xd45d5d],
  };
}

/**
 * Deterministic scenery layout (seeded only from the maze's stable public
 * fields: id, dimensions, theme and atmosphere). It never reads the maze
 * layout, relics or gates, and every prop/mote base point sits outside the
 * walkable maze and lobby plaza (and beyond the deepest possible exit-plaza
 * envelope on the south side, without reading the hidden exit gate) so hidden
 * locations can never be highlighted.
 */
export function generateAmbientSceneryLayout(
  maze: MazeDefinition,
  quality: GraphicsQuality,
  atmosphere: AmbientAtmosphere = {},
): AmbientSceneryLayout {
  const cs = maze.cellSize;
  const gridW = maze.width * cs;
  const gridH = maze.height * cs;
  const halfW = gridW / 2;
  const halfH = gridH / 2;
  const plaza = getLobbyPlazaBounds(maze);
  const rand = mulberry32(
    hashString(
      `${maze.id}|${maze.materialTheme}|${maze.width}x${maze.height}|${atmosphere.timeOfDay ?? ''}|${atmosphere.weather ?? ''}`,
    ),
  );
  const { moteTints, propTints } = resolveTints(maze.materialTheme, atmosphere);

  const propCount = quality === 'high' ? 30 : quality === 'medium' ? 22 : 14;
  const moteCount = quality === 'high' ? 84 : quality === 'medium' ? 62 : 36;
  const weather = atmosphere.weather;
  const mistPossible =
    quality !== 'low' &&
    (weather === 'light_mist' ||
      weather === 'heavy_fog' ||
      weather === 'rain' ||
      weather === 'storm' ||
      atmosphere.timeOfDay === 'dawn' ||
      atmosphere.timeOfDay === 'night');
  const mistCount = mistPossible ? (quality === 'high' ? 18 : 12) : 0;

  const placeRing = (frontOnly = false): { x: number; z: number } => {
    for (let attempt = 0; attempt < 12; attempt++) {
      const roll = rand();
      let x: number;
      let z: number;
      if (frontOnly) {
        x = plaza.minX - cs * 2 + rand() * (plaza.width + cs * 4);
        z = plaza.minZ - cs * (0.9 + rand() * 3.8);
      } else if (roll < 0.36) {
        // Left flank
        x = -(halfW + cs * (2.3 + rand() * 4.8));
        z = -halfH - cs * (0.4 + rand() * (maze.height + 2.2));
      } else if (roll < 0.72) {
        // Right flank
        x = halfW + cs * (2.3 + rand() * 4.8);
        z = -halfH - cs * (0.4 + rand() * (maze.height + 2.2));
      } else {
        // Rear of the maze, starting beyond the deepest possible exit-plaza
        // envelope so no placement can depend on the hidden exit gate.
        x = -(halfW + cs * 2) + rand() * (gridW + cs * 4);
        z = halfH + EXIT_PLAZA_MAX_DEPTH + cs * (0.9 + rand() * 4.8);
      }
      // Never decorate inside the lobby plaza or right beside the gate corridor.
      if (isInsideLobbyPlaza(maze, x, z, cs * 0.9)) continue;
      if (Math.abs(x) <= halfW + cs * 1.1 && Math.abs(z) <= halfH + cs * 1.1) continue;
      return { x, z };
    }
    return {
      x: plaza.minX - cs * 2,
      z: plaza.minZ - cs * 2,
    };
  };

  const props: AmbientPropPlacement[] = [];
  for (let i = 0; i < propCount; i++) {
    const point = placeRing(i % 4 === 0);
    props.push({
      x: point.x,
      z: point.z,
      rotation: rand() * Math.PI * 2,
      scale: 0.8 + rand() * 0.55,
      tint: propTints[Math.floor(rand() * propTints.length) % propTints.length],
    });
  }

  const motes: AmbientMotePlacement[] = [];
  for (let i = 0; i < moteCount; i++) {
    const point = placeRing(false);
    motes.push({
      x: point.x,
      y: 0.5 + rand() * 3.6,
      z: point.z,
      phase: rand() * Math.PI * 2,
      speed: 0.45 + rand() * 0.9,
      amplitude: 0.45 + rand() * 1.1,
      tint: moteTints[Math.floor(rand() * moteTints.length) % moteTints.length],
    });
  }

  const mist: AmbientMotePlacement[] = [];
  for (let i = 0; i < mistCount; i++) {
    const point = placeRing(true);
    mist.push({
      x: point.x,
      y: 0.35 + rand() * 0.7,
      z: point.z,
      phase: rand() * Math.PI * 2,
      speed: 0.1 + rand() * 0.16,
      amplitude: 1.4 + rand() * 2.2,
      tint: 0xcddbe8,
    });
  }

  return { style: pickStyle(maze.materialTheme), props, motes, mist };
}

function createGlowTexture(inner: string, mid: string, size = 64): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, inner);
  grad.addColorStop(0.35, mid);
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

type SwayMode = 'height' | 'flag';

function applySwayShader(
  material: THREE.Material,
  timeUniform: { value: number },
  mode: SwayMode,
  amount: number,
  cacheKey: string,
): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSwayTime = timeUniform;
    shader.uniforms.uSwayAmount = { value: amount };
    shader.vertexShader =
      'uniform float uSwayTime;\nuniform float uSwayAmount;\n' + shader.vertexShader;
    const injection =
      mode === 'flag'
        ? `
        #include <begin_vertex>
        #ifdef USE_INSTANCING
          float swayPhase = uSwayTime * 2.1 + instanceMatrix[3].x * 0.55 + instanceMatrix[3].z * 0.4;
          float reach = max(0.0, position.x);
          transformed.z += sin(swayPhase + position.x * 5.2) * reach * uSwayAmount;
          transformed.y += cos(swayPhase * 0.8 + position.x * 3.8) * reach * uSwayAmount * 0.28;
        #endif
        `
        : `
        #include <begin_vertex>
        #ifdef USE_INSTANCING
          float swayPhase = uSwayTime * 1.15 + instanceMatrix[3].x * 0.34 + instanceMatrix[3].z * 0.27;
          float bend = max(0.0, position.y + 1.0) * uSwayAmount;
          transformed.x += sin(swayPhase) * bend;
          transformed.z += cos(swayPhase * 0.83) * bend * 0.55;
        #endif
        `;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', injection);
  };
  material.customProgramCacheKey = () => cacheKey;
  material.needsUpdate = true;
}

/**
 * Low-cost ambient life around the maze: a seeded ring of gently swaying
 * theme props (trees / banners / ice crystals), drifting glow motes and an
 * optional soft mist layer. At most four draw calls, zero shadows.
 */
export class AmbientScenery {
  public readonly group = new THREE.Group();
  private readonly layout: AmbientSceneryLayout;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];
  private readonly swayUniform = { value: 0 };
  private motesGeometry: THREE.BufferGeometry | null = null;
  private motesBase: Float32Array | null = null;
  private mistGeometry: THREE.BufferGeometry | null = null;
  private mistBase: Float32Array | null = null;
  private elapsed = 0;

  constructor(maze: MazeDefinition, quality: GraphicsQuality, atmosphere: AmbientAtmosphere = {}) {
    this.layout = generateAmbientSceneryLayout(maze, quality, atmosphere);
    this.group.name = 'ambient-scenery';
    this.buildProps();
    this.buildMotes(quality, atmosphere);
    this.buildMist();
  }

  private track<T extends THREE.BufferGeometry>(geo: T): T {
    this.geometries.push(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.materials.push(mat);
    return mat;
  }

  private buildProps(): void {
    const { props, style } = this.layout;
    if (props.length === 0) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    if (style === 'foliage') {
      const trunkGeo = this.track(new THREE.CylinderGeometry(0.16, 0.26, 2.3, 6));
      trunkGeo.translate(0, 1.15, 0);
      const canopyGeo = this.track(new THREE.IcosahedronGeometry(1.05, 0));
      canopyGeo.translate(0, 3.1, 0);

      const trunkMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x4a3423, roughness: 0.92, flatShading: true }),
      );
      const canopyMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, flatShading: true }),
      );
      applySwayShader(canopyMat, this.swayUniform, 'height', 0.05, 'ambient-sway-foliage');

      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, props.length);
      const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, props.length);
      props.forEach((p, i) => {
        dummy.position.set(p.x, 0, p.z);
        dummy.rotation.set(0, p.rotation, 0);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        trunks.setMatrixAt(i, dummy.matrix);

        dummy.position.set(p.x, 0, p.z);
        dummy.scale.set(p.scale, p.scale * (0.86 + (i % 3) * 0.1), p.scale);
        dummy.updateMatrix();
        canopies.setMatrixAt(i, dummy.matrix);
        canopies.setColorAt(i, color.setHex(p.tint).multiplyScalar(0.72));
      });
      trunks.instanceMatrix.needsUpdate = true;
      canopies.instanceMatrix.needsUpdate = true;
      if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
      trunks.castShadow = false;
      canopies.castShadow = false;
      trunks.receiveShadow = false;
      canopies.receiveShadow = false;
      this.group.add(trunks, canopies);
      return;
    }

    if (style === 'crystal') {
      const crystalGeo = this.track(new THREE.ConeGeometry(0.42, 3.2, 5));
      crystalGeo.translate(0, 1.6, 0);
      const crystalMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.22,
          metalness: 0.18,
          flatShading: true,
          emissive: new THREE.Color(0x2b5c7a),
          emissiveIntensity: 0.35,
        }),
      );
      applySwayShader(crystalMat, this.swayUniform, 'height', 0.018, 'ambient-sway-crystal');
      const crystals = new THREE.InstancedMesh(crystalGeo, crystalMat, props.length);
      props.forEach((p, i) => {
        dummy.position.set(p.x, 0, p.z);
        dummy.rotation.set(0, p.rotation, (i % 3 - 1) * 0.06);
        dummy.scale.set(p.scale * 0.9, p.scale * (1 + (i % 4) * 0.16), p.scale * 0.9);
        dummy.updateMatrix();
        crystals.setMatrixAt(i, dummy.matrix);
        crystals.setColorAt(i, color.setHex(p.tint));
      });
      crystals.instanceMatrix.needsUpdate = true;
      if (crystals.instanceColor) crystals.instanceColor.needsUpdate = true;
      crystals.castShadow = false;
      this.group.add(crystals);
      return;
    }

    // Default: banner poles with softly waving pennants.
    const poleGeo = this.track(new THREE.CylinderGeometry(0.055, 0.07, 2.7, 5));
    poleGeo.translate(0, 1.35, 0);
    const flagGeo = this.track(new THREE.PlaneGeometry(1.05, 0.62, 1, 2));
    flagGeo.translate(0.525, 0, 0);

    const poleMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x3a2d22, roughness: 0.7, metalness: 0.25 }),
    );
    const flagMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.82,
        side: THREE.DoubleSide,
      }),
    );
    applySwayShader(flagMat, this.swayUniform, 'flag', 0.16, 'ambient-sway-flag');

    const poles = new THREE.InstancedMesh(poleGeo, poleMat, props.length);
    const flags = new THREE.InstancedMesh(flagGeo, flagMat, props.length);
    const flagY = 2.3;
    props.forEach((p, i) => {
      dummy.position.set(p.x, 0, p.z);
      dummy.rotation.set(0, p.rotation, 0);
      dummy.scale.setScalar(p.scale);
      dummy.updateMatrix();
      poles.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x, flagY * p.scale, p.z);
      dummy.updateMatrix();
      flags.setMatrixAt(i, dummy.matrix);
      flags.setColorAt(i, color.setHex(p.tint).multiplyScalar(0.92));
    });
    poles.instanceMatrix.needsUpdate = true;
    flags.instanceMatrix.needsUpdate = true;
    if (flags.instanceColor) flags.instanceColor.needsUpdate = true;
    poles.castShadow = false;
    flags.castShadow = false;
    this.group.add(poles, flags);
  }

  private buildMotes(quality: GraphicsQuality, atmosphere: AmbientAtmosphere): void {
    const count = this.layout.motes.length;
    if (count === 0) return;
    const base = new Float32Array(count * 3);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const color = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const m = this.layout.motes[i];
      base[i * 3] = m.x;
      base[i * 3 + 1] = m.y;
      base[i * 3 + 2] = m.z;
      positions[i * 3] = m.x;
      positions[i * 3 + 1] = m.y;
      positions[i * 3 + 2] = m.z;
      color.setHex(m.tint);
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const isAsh = atmosphere.weather === 'ash';
    const isSnow = atmosphere.weather === 'snow';
    const texture = createGlowTexture(
      'rgba(255, 255, 255, 0.95)',
      isAsh ? 'rgba(255, 150, 70, 0.55)' : isSnow ? 'rgba(190, 225, 255, 0.5)' : 'rgba(255, 220, 150, 0.5)',
    );
    this.textures.push(texture);
    const material = this.trackMat(
      new THREE.PointsMaterial({
        size: quality === 'low' ? 0.36 : 0.46,
        map: texture,
        vertexColors: true,
        transparent: true,
        opacity: isSnow ? 0.7 : 0.78,
        depthWrite: false,
        blending: isAsh ? THREE.AdditiveBlending : THREE.NormalBlending,
        sizeAttenuation: true,
        fog: true,
      }),
    );
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 2;
    this.motesBase = base;
    this.motesGeometry = geometry;
    this.group.add(points);
  }

  private buildMist(): void {
    const count = this.layout.mist.length;
    if (count === 0) return;
    const base = new Float32Array(count * 3);
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const m = this.layout.mist[i];
      base[i * 3] = m.x;
      base[i * 3 + 1] = m.y;
      base[i * 3 + 2] = m.z;
      positions[i * 3] = m.x;
      positions[i * 3 + 1] = m.y;
      positions[i * 3 + 2] = m.z;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const texture = createGlowTexture(
      'rgba(255, 255, 255, 0.42)',
      'rgba(220, 232, 244, 0.22)',
      96,
    );
    this.textures.push(texture);
    const material = this.trackMat(
      new THREE.PointsMaterial({
        size: 6.5,
        map: texture,
        color: 0xcddbe8,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        sizeAttenuation: true,
        fog: true,
      }),
    );
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 1;
    this.mistBase = base;
    this.mistGeometry = geometry;
    this.group.add(points);
  }

  update(elapsed: number, dt: number): void {
    void elapsed;
    const reducedMotion =
      typeof document !== 'undefined' &&
      document.documentElement.classList.contains('reduce-motion');
    const motionScale = reducedMotion ? 0.18 : 1;
    this.elapsed += dt * motionScale;
    const t = this.elapsed;

    this.swayUniform.value = t;

    if (this.motesGeometry && this.motesBase) {
      const attr = this.motesGeometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      const motes = this.layout.motes;
      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        const idx = i * 3;
        const phase = m.phase + t * m.speed;
        arr[idx] = this.motesBase[idx] + Math.sin(phase * 0.9) * m.amplitude;
        arr[idx + 1] =
          this.motesBase[idx + 1] + Math.sin(phase * 1.35 + 1.7) * (0.35 + m.amplitude * 0.22);
        arr[idx + 2] = this.motesBase[idx + 2] + Math.cos(phase * 0.75) * m.amplitude * 0.85;
      }
      attr.needsUpdate = true;
    }

    if (this.mistGeometry && this.mistBase) {
      const attr = this.mistGeometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      const mist = this.layout.mist;
      for (let i = 0; i < mist.length; i++) {
        const m = mist[i];
        const idx = i * 3;
        const phase = m.phase + t * m.speed;
        arr[idx] = this.mistBase[idx] + Math.sin(phase) * m.amplitude;
        arr[idx + 1] = this.mistBase[idx + 1] + Math.sin(phase * 0.6 + 0.8) * 0.18;
        arr[idx + 2] = this.mistBase[idx + 2] + Math.cos(phase * 0.8) * m.amplitude * 0.6;
      }
      attr.needsUpdate = true;
    }
  }

  dispose(): void {
    this.geometries.forEach((g) => g.dispose());
    this.geometries.length = 0;
    this.materials.forEach((m) => m.dispose());
    this.materials.length = 0;
    this.textures.forEach((t) => t.dispose());
    this.textures.length = 0;
    this.motesGeometry = null;
    this.motesBase = null;
    this.mistGeometry = null;
    this.mistBase = null;
  }
}
