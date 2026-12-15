import * as THREE from 'three';

export interface CastleGateOptions {
  cellSize: number;
  wallHeight: number;
  /** World position of the centre of the gate tile. */
  position: { x: number; z: number };
  stone: THREE.Material;
  /** Door face materials. Defaults to the golden exit look. */
  doorMaterial?: THREE.Material;
  doorTrimMaterial?: THREE.Material;
  /** Open when the player is near (exit gate). Default true. */
  autoOpen?: boolean;
  /** Swing the leaves into the maze instead of outward. */
  swingInward?: boolean;
  /** Show the warm light plane behind the doors. Default true. */
  showBeam?: boolean;
}

const OPEN_DISTANCE = 9;
const CLOSE_DISTANCE = 13;
const GLOW_FAR = 18;
const GLOW_NEAR = 8;

const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * A massive king's-castle gate: two oak doors with iron bands and studs between stone pillars, under a heavy
 * stone header. The doors swing outward by themselves when a player comes close, with light spilling through.
 * It glows only when you are nearly there, so the exit stays hidden until you find it.
 */
export class CastleGate {
  readonly group = new THREE.Group();
  /** Called once each time the doors begin to open (for the rumble sound). */
  onOpening: (() => void) | null = null;

  private readonly leftPivot = new THREE.Group();
  private readonly rightPivot = new THREE.Group();
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly flames: THREE.Mesh[] = [];
  private readonly keystoneMaterial: THREE.MeshStandardMaterial;
  private readonly beamMaterial: THREE.MeshBasicMaterial;
  private readonly beamTexture: THREE.CanvasTexture;
  private readonly center: { x: number; z: number };
  private open = 0;
  private target = 0;
  private announcedOpen = false;
  private readonly autoOpen: boolean;
  private readonly swingInward: boolean;
  private readonly showBeam: boolean;

  constructor(opts: CastleGateOptions) {
    const {
      cellSize: cs,
      wallHeight: wh,
      position,
      stone,
      doorMaterial,
      doorTrimMaterial,
      autoOpen = true,
      swingInward = false,
      showBeam = true,
    } = opts;
    this.center = position;
    this.autoOpen = autoOpen;
    this.swingInward = swingInward;
    this.showBeam = showBeam;
    this.group.position.set(position.x, 0, position.z);

    // Golden exit doors by default; the start gate passes the maze's own materials.
    const gold =
      doorMaterial ??
      this.track(
        new THREE.MeshStandardMaterial({
          color: 0xd4a037,
          emissive: 0x7a4b05,
          emissiveIntensity: 0.45,
          metalness: 0.72,
          roughness: 0.28,
        }),
      );
    const goldDark =
      doorTrimMaterial ??
      this.track(
        new THREE.MeshStandardMaterial({
          color: 0x9a6f18,
          emissive: 0x4a2c02,
          emissiveIntensity: 0.3,
          metalness: 0.6,
          roughness: 0.4,
        }),
      );
    const iron = this.track(new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.5, metalness: 0.6 }));
    const banner = this.track(new THREE.MeshStandardMaterial({ color: 0x7a1f26, roughness: 0.95, side: THREE.DoubleSide }));
    this.keystoneMaterial = this.track(
      new THREE.MeshStandardMaterial({ color: 0xd4a037, emissive: 0xc27b10, emissiveIntensity: 0.15, roughness: 0.4, metalness: 0.5 }),
    );
    const flameMat = this.track(new THREE.MeshBasicMaterial({ color: 0xffa23a }));

    const doorW = cs / 2 - 0.05; // each leaf is just under half the opening
    const doorH = Math.max(2, Math.min(5.8, wh - 0.6));
    const doorZ = 0.8;

    // --- the two door leaves, hinged at the outer edges so they swing outward ---
    const leafGeo = this.geo(new THREE.BoxGeometry(doorW, doorH, 0.34));
    const plankGeo = this.geo(new THREE.BoxGeometry(0.05, doorH - 0.2, 0.4));
    const bandGeo = this.geo(new THREE.BoxGeometry(doorW, 0.22, 0.4));
    const studGeo = this.geo(new THREE.SphereGeometry(0.075, 8, 6));
    const ringGeo = this.geo(new THREE.TorusGeometry(0.24, 0.04, 8, 20));
    const bandYs = [doorH * 0.16, doorH * 0.5, doorH * 0.84];

    const buildLeaf = (pivot: THREE.Group, hingeX: number, dir: 1 | -1) => {
      pivot.position.set(hingeX, 0, doorZ);
      const leaf = new THREE.Mesh(leafGeo, gold);
      leaf.position.set(dir * (doorW / 2), doorH / 2, 0);
      leaf.castShadow = true;
      pivot.add(leaf);
      for (let i = 1; i < 4; i++) {
        const plank = new THREE.Mesh(plankGeo, goldDark);
        plank.position.set(dir * ((doorW / 4) * i), doorH / 2, 0);
        pivot.add(plank);
      }
      for (const y of bandYs) {
        const band = new THREE.Mesh(bandGeo, iron);
        band.position.set(dir * (doorW / 2), y, 0);
        pivot.add(band);
      }
      const studs = new THREE.InstancedMesh(studGeo, iron, bandYs.length * 6);
      const m = new THREE.Matrix4();
      let n = 0;
      for (const y of bandYs) {
        for (let i = 0; i < 6; i++) {
          m.setPosition(dir * (0.15 + (i * (doorW - 0.3)) / 5), y, 0.2);
          studs.setMatrixAt(n++, m);
        }
      }
      studs.instanceMatrix.needsUpdate = true;
      pivot.add(studs);
      const ring = new THREE.Mesh(ringGeo, iron);
      ring.position.set(dir * (doorW - 0.3), doorH * 0.42, 0.22);
      pivot.add(ring);
      this.group.add(pivot);
    };
    buildLeaf(this.leftPivot, -cs / 2 + 0.025, 1);
    buildLeaf(this.rightPivot, cs / 2 - 0.025, -1);

    // --- stone pillars with a battlement top and a brazier ---
    const pillarGeo = this.geo(new THREE.BoxGeometry(1.1, wh + 1.2, 1.5));
    const capGeo = this.geo(new THREE.BoxGeometry(1.45, 0.5, 1.85));
    const merlonGeo = this.geo(new THREE.BoxGeometry(0.34, 0.55, 0.34));
    const bowlGeo = this.geo(new THREE.CylinderGeometry(0.3, 0.18, 0.28, 10));
    const flameGeo = this.geo(new THREE.SphereGeometry(0.2, 8, 6));
    for (const side of [-1, 1] as const) {
      const x = side * (cs / 2 + 0.55);
      const pillar = new THREE.Mesh(pillarGeo, stone);
      pillar.position.set(x, (wh + 1.2) / 2, 0.55);
      pillar.castShadow = true;
      const cap = new THREE.Mesh(capGeo, stone);
      cap.position.set(x, wh + 1.45, 0.55);
      this.group.add(pillar, cap);
      for (const mx of [-0.5, 0, 0.5]) {
        const merlon = new THREE.Mesh(merlonGeo, stone);
        merlon.position.set(x + mx, wh + 1.95, 1.2);
        this.group.add(merlon);
      }
      const bowl = new THREE.Mesh(bowlGeo, iron);
      bowl.position.set(x, 3.2, 1.45);
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(x, 3.55, 1.45);
      flame.scale.set(1, 1.5, 1);
      this.flames.push(flame);
      this.group.add(bowl, flame);
    }

    // --- heavy stone header with a golden keystone and two banners ---
    // wallHeight may be as low as 2.5 in a valid custom maze; never build an
    // inverted header when the doors are taller than the wall.
    const headerHeight = Math.max(0.1, wh - doorH - 0.1);
    const headerGeo = this.geo(new THREE.BoxGeometry(cs + 2.2, headerHeight, 1.5));
    const header = new THREE.Mesh(headerGeo, stone);
    header.position.set(0, doorH + 0.05 + headerHeight / 2, 0.55);
    header.castShadow = true;
    const keystoneGeo = this.geo(new THREE.BoxGeometry(0.7, 0.9, 0.3));
    const keystone = new THREE.Mesh(keystoneGeo, this.keystoneMaterial);
    keystone.position.set(0, doorH + 0.5, 1.35);
    this.group.add(header, keystone);
    const bannerGeo = this.geo(new THREE.PlaneGeometry(0.8, 1.9));
    for (const side of [-1, 1] as const) {
      const b = new THREE.Mesh(bannerGeo, banner);
      b.position.set(side * 1.45, doorH + 0.95, 1.36);
      this.group.add(b);
    }

    // --- light spilling through the open doors (additive glow plane just outside) ---
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, 0, 128);
      grad.addColorStop(0, 'rgba(255,226,160,0)');
      grad.addColorStop(0.55, 'rgba(255,214,140,0.65)');
      grad.addColorStop(1, 'rgba(255,200,120,0.95)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 128);
    }
    this.beamTexture = new THREE.CanvasTexture(canvas);
    this.beamMaterial = this.track(
      new THREE.MeshBasicMaterial({
        map: this.beamTexture,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const beamGeo = this.geo(new THREE.PlaneGeometry(cs - 0.4, doorH));
    const beam = new THREE.Mesh(beamGeo, this.beamMaterial);
    beam.position.set(0, doorH / 2, doorZ + 1.2);
    beam.renderOrder = 5;
    this.group.add(beam);
  }

  private geo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private track<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  /** Directly opens/closes a gate that is not proximity-driven (the start gate). */
  setManualOpen(open: boolean, immediate = false): void {
    this.target = open ? 1 : 0;
    if (immediate) this.open = this.target;
  }

  /** Opens for a player who comes close (exit gate), or follows the manual target (start gate). */
  update(playerX: number, playerZ: number, dt: number, elapsed: number): void {
    const dist = Math.hypot(playerX - this.center.x, playerZ - this.center.z);

    if (this.autoOpen) {
      if (dist < OPEN_DISTANCE) this.target = 1;
      else if (dist > CLOSE_DISTANCE) this.target = 0;
    }

    if (this.target > 0.5 && !this.announcedOpen) {
      this.announcedOpen = true;
      this.onOpening?.();
    } else if (this.target === 0 && this.open < 0.05) {
      this.announcedOpen = false;
    }

    this.open += (this.target - this.open) * (1 - Math.exp(-4.2 * dt));
    const t = THREE.MathUtils.clamp(this.open, 0, 1);
    const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    const angle = eased * Math.PI * 0.5 * 0.94;
    const swing = this.swingInward ? -1 : 1;
    this.leftPivot.rotation.y = -angle * swing;
    this.rightPivot.rotation.y = angle * swing;
    this.beamMaterial.opacity = this.showBeam ? t * t * 0.5 : 0;

    // Only a faint glow when you are close, so the exit still has to be found.
    const glow = smoothstep(GLOW_FAR, GLOW_NEAR, dist);
    this.keystoneMaterial.emissiveIntensity = 0.15 + glow * 1.5 + Math.sin(elapsed * 3) * 0.12 * glow;
    if (dist < 40) {
      for (let i = 0; i < this.flames.length; i++) {
        this.flames[i].scale.y = 1.5 + Math.sin(elapsed * 9 + i * 1.7) * 0.25;
      }
    }
  }

  dispose(): void {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
    this.beamTexture.dispose();
  }
}
