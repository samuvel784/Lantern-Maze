import * as THREE from 'three';

/** Footprints are a capped instanced ring buffer so long runs stay cheap on phones. */
interface FootprintEntry {
  x: number;
  z: number;
  yaw: number;
  spawnedAt: number;
  active: boolean;
}

export const MAX_FOOTPRINTS = 140;
export const FOOTPRINT_LIFETIME_SEC = 12;

function createFootprintTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 64, 128);
  ctx.fillStyle = 'rgba(18, 16, 14, 0.58)';
  // Boot sole + heel
  ctx.beginPath();
  ctx.ellipse(32, 42, 16, 28, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(18, 78, 28, 26, 8);
  ctx.fill();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Local and remote explorer footprints rendered as one InstancedMesh.
 * The lifetime clock advances only while gameplay is not paused.
 */
export class FootprintTrail {
  private readonly texture: THREE.CanvasTexture;
  private readonly geometry: THREE.PlaneGeometry;
  private readonly material: THREE.MeshBasicMaterial;
  private readonly mesh: THREE.InstancedMesh;
  private readonly entries: FootprintEntry[] = Array.from({ length: MAX_FOOTPRINTS }, () => ({
    x: 0,
    z: 0,
    yaw: 0,
    spawnedAt: 0,
    active: false,
  }));
  private readonly dummy = new THREE.Object3D();
  private cursor = 0;
  private elapsedSec = 0;
  private sideFlip = false;

  constructor(private readonly scene: THREE.Scene) {
    this.texture = createFootprintTexture();
    this.geometry = new THREE.PlaneGeometry(0.22, 0.38);
    this.geometry.rotateX(-Math.PI / 2);
    this.material = new THREE.MeshBasicMaterial({
      map: this.texture,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, MAX_FOOTPRINTS);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  clear(): void {
    for (const entry of this.entries) {
      entry.active = false;
    }
    this.cursor = 0;
    this.mesh.count = 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  spawn(x: number, z: number, yaw: number): void {
    this.sideFlip = !this.sideFlip;
    const latOffset = this.sideFlip ? 0.13 : -0.13;
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);

    const entry = this.entries[this.cursor];
    entry.x = x + rightX * latOffset;
    entry.z = z + rightZ * latOffset;
    entry.yaw = yaw;
    entry.spawnedAt = this.elapsedSec;
    entry.active = true;
    this.cursor = (this.cursor + 1) % MAX_FOOTPRINTS;
  }

  update(dt: number, paused: boolean): void {
    if (!paused) this.elapsedSec += dt;
    const elapsed = this.elapsedSec;
    let activeCount = 0;
    for (let i = 0; i < MAX_FOOTPRINTS; i++) {
      const fp = this.entries[i];
      if (!fp.active) continue;
      const age = elapsed - fp.spawnedAt;
      if (age >= FOOTPRINT_LIFETIME_SEC) {
        fp.active = false;
        continue;
      }
      const lifeRatio = 1 - age / FOOTPRINT_LIFETIME_SEC;
      const scale = lifeRatio < 0.35 ? Math.max(0.05, lifeRatio / 0.35) : 1;
      this.dummy.position.set(fp.x, 0.015, fp.z);
      this.dummy.rotation.set(0, fp.yaw, 0);
      this.dummy.scale.set(scale, scale, scale);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(activeCount, this.dummy.matrix);
      activeCount++;
    }
    const prevCount = this.mesh.count;
    this.mesh.count = activeCount;
    if (activeCount > 0 || prevCount > 0) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    this.scene.remove(this.mesh);
    this.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
  }
}
