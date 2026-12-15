import * as THREE from 'three';
import type { CharacterId } from '../../shared/characters.ts';

/**
 * Original character looks. Each one only supplies parts that attach to the avatar's existing skeleton
 * (torso, head, upper/lower arms, thighs/shins), so walking, running, bending the lantern arm and every
 * other animation keeps working for all characters. Parts are modelled facing +z and flipped to face -z.
 */
export interface SkinParts {
  torso: THREE.Object3D[];
  head: THREE.Object3D[];
  headScale: number;
  leftUpperArm: THREE.Object3D[];
  leftForearm: THREE.Object3D[];
  rightUpperArm: THREE.Object3D[];
  rightForearm: THREE.Object3D[];
  leftThigh: THREE.Object3D[];
  leftShin: THREE.Object3D[];
  rightThigh: THREE.Object3D[];
  rightShin: THREE.Object3D[];
  /** The character has no legs (a floating robe): the leg pivots stay empty. */
  noLegs?: boolean;
  /** Small idle flourishes (tail sway, flickering flame, ...). */
  animate?: (timeSec: number, moving: boolean) => void;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
}

type Maker = (tint: THREE.Color) => SkinParts;

class Kit {
  readonly geometries: THREE.BufferGeometry[] = [];
  readonly materials: THREE.Material[] = [];

  mat(color: THREE.ColorRepresentation, o: { rough?: number; metal?: number; emissive?: number; ei?: number; flat?: boolean } = {}) {
    const m = new THREE.MeshStandardMaterial({
      color,
      roughness: o.rough ?? 0.7,
      metalness: o.metal ?? 0,
      flatShading: o.flat ?? true,
      emissive: o.emissive ?? 0x000000,
      emissiveIntensity: o.ei ?? 0,
    });
    this.materials.push(m);
    return m;
  }

  geo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  mesh(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, opts: { s?: [number, number, number]; r?: [number, number, number] } = {}) {
    const mesh = new THREE.Mesh(this.geo(g), m);
    mesh.position.set(x, y, z);
    if (opts.s) mesh.scale.set(...opts.s);
    if (opts.r) mesh.rotation.set(...opts.r);
    mesh.castShadow = true;
    return mesh;
  }

  /** Wraps parts so a model built facing +z faces the avatar's forward direction (-z). */
  flip(...parts: THREE.Object3D[]): THREE.Object3D {
    const g = new THREE.Group();
    g.rotation.y = Math.PI;
    parts.forEach((p) => g.add(p));
    return g;
  }
}

const sphere = (r: number, w = 16, h = 12) => new THREE.SphereGeometry(r, w, h);
const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);
const capsule = (r: number, l: number) => new THREE.CapsuleGeometry(r, l, 5, 12);
const cyl = (rt: number, rb: number, h: number, s = 12) => new THREE.CylinderGeometry(rt, rb, h, s);
const cone = (r: number, h: number, s = 10) => new THREE.ConeGeometry(r, h, s);
const torus = (r: number, t: number, a = Math.PI * 2) => new THREE.TorusGeometry(r, t, 8, 24, a);

interface LimbStyle {
  sleeve: THREE.Material;
  skin: THREE.Material;
  pants: THREE.Material;
  boot: THREE.Material;
  boxy?: boolean;
  armR?: number;
  legR?: number;
}

/** Arms and legs sized to the avatar skeleton. */
function limbs(k: Kit, st: LimbStyle) {
  const aR = st.armR ?? 0.05;
  const lR = st.legR ?? 0.07;
  const upperArm = () =>
    st.boxy ? k.mesh(box(aR * 2, 0.3, aR * 2), st.sleeve, 0, -0.135, 0) : k.mesh(capsule(aR, 0.2), st.sleeve, 0, -0.135, 0);
  const forearm = () => {
    const g = new THREE.Group();
    g.add(st.boxy ? k.mesh(box(aR * 1.8, 0.26, aR * 1.8), st.sleeve, 0, -0.12, 0) : k.mesh(capsule(aR * 0.9, 0.17), st.sleeve, 0, -0.12, 0));
    g.add(k.mesh(sphere(aR * 1.05, 10, 8), st.skin, 0, -0.26, 0));
    return g;
  };
  const thigh = () =>
    st.boxy ? k.mesh(box(lR * 2, 0.45, lR * 2), st.pants, 0, -0.21, 0) : k.mesh(capsule(lR, 0.3), st.pants, 0, -0.21, 0);
  const shin = () => {
    const g = new THREE.Group();
    g.add(st.boxy ? k.mesh(box(lR * 1.8, 0.39, lR * 1.8), st.pants, 0, -0.19, 0) : k.mesh(capsule(lR * 0.9, 0.26), st.pants, 0, -0.19, 0));
    g.add(k.mesh(box(lR * 1.9, 0.07, lR * 3.1), st.boot, 0, -0.395, 0.045));
    return g;
  };
  return { upperArm, forearm, thigh, shin };
}

function finish(
  k: Kit,
  parts: Omit<SkinParts, 'geometries' | 'materials' | 'leftUpperArm' | 'leftForearm' | 'rightUpperArm' | 'rightForearm' | 'leftThigh' | 'leftShin' | 'rightThigh' | 'rightShin'>,
  l: ReturnType<typeof limbs> | null,
): SkinParts {
  const wrap = (make: (() => THREE.Object3D) | undefined) => (make ? [k.flip(make())] : []);
  return {
    ...parts,
    leftUpperArm: wrap(l?.upperArm),
    leftForearm: wrap(l?.forearm),
    rightUpperArm: wrap(l?.upperArm),
    rightForearm: wrap(l?.forearm),
    leftThigh: parts.noLegs ? [] : wrap(l?.thigh),
    leftShin: parts.noLegs ? [] : wrap(l?.shin),
    rightThigh: parts.noLegs ? [] : wrap(l?.thigh),
    rightShin: parts.noLegs ? [] : wrap(l?.shin),
    geometries: k.geometries,
    materials: k.materials,
  };
}

const foxScout: Maker = (tint) => {
  const k = new Kit();
  const fur = k.mat(0xe58a3c, { flat: false });
  const cream = k.mat(0xfff0da, { flat: false });
  const dark = k.mat(0x40302a);
  const tunic = k.mat(tint);
  const torso = k.flip(
    k.mesh(capsule(0.2, 0.3), tunic, 0, 0.26, 0, { s: [1, 1, 0.85] }),
    k.mesh(box(0.42, 0.06, 0.28), k.mat(0x5a3b25), 0, 0.02, 0),
    k.mesh(torus(0.2, 0.06), tunic, 0, 0.5, 0, { r: [Math.PI / 2, 0, 0] }),
    k.mesh(box(0.08, 0.26, 0.03), tunic, 0.1, 0.36, 0.2),
  );
  const tail = new THREE.Group();
  // The torso is flipped 180°, so +z here is behind the fox in world space.
  for (let i = 0; i < 5; i++) tail.add(k.mesh(sphere(0.1 - i * 0.008), i === 4 ? cream : fur, 0, 0.06 + i * 0.1, 0.03 + i * 0.04));
  tail.position.set(0, 0.04, 0.2);
  tail.rotation.x = 0.6;
  const head = k.flip(
    k.mesh(sphere(0.16), fur, 0, 0, 0, { s: [1.1, 0.96, 1] }),
    k.mesh(sphere(0.1), cream, 0, -0.04, 0.1, { s: [1.2, 0.8, 0.8] }),
    k.mesh(sphere(0.028), k.mat(0x1a1410), 0, -0.02, 0.2),
    k.mesh(sphere(0.03), k.mat(0xffffff, { flat: false }), -0.07, 0.04, 0.14),
    k.mesh(sphere(0.03), k.mat(0xffffff, { flat: false }), 0.07, 0.04, 0.14),
    k.mesh(sphere(0.016), k.mat(0x1a1410), -0.07, 0.04, 0.165),
    k.mesh(sphere(0.016), k.mat(0x1a1410), 0.07, 0.04, 0.165),
    k.mesh(cone(0.07, 0.2, 4), fur, -0.1, 0.19, 0, { r: [0, Math.PI / 4, 0.12] }),
    k.mesh(cone(0.07, 0.2, 4), fur, 0.1, 0.19, 0, { r: [0, Math.PI / 4, -0.12] }),
  );
  const l = limbs(k, { sleeve: tunic, skin: fur, pants: dark, boot: dark });
  const swayTail = (t: number, moving: boolean) => {
    tail.rotation.z = Math.sin(t * (moving ? 7 : 2.2)) * (moving ? 0.28 : 0.14);
  };
  return finish(k, { torso: [torso, tail], head: [head], headScale: 1.0, animate: swayTail }, l);
};

const brassBeetle: Maker = (tint) => {
  const k = new Kit();
  const suit = k.mat(tint);
  const brass = k.mat(0xc9953a, { metal: 0.55, rough: 0.35 });
  const dark = k.mat(0x3b2e25);
  const skin = k.mat(0xeed2ac, { flat: false });
  const tipMat = k.mat(0xffc24a, { emissive: 0xffa21a, ei: 1.2 });
  const tips: THREE.Mesh[] = [];
  const torso = k.flip(
    k.mesh(sphere(0.26), suit, 0, 0.26, 0, { s: [1, 1.05, 0.9] }),
    k.mesh(new THREE.SphereGeometry(0.31, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), brass, 0, 0.3, -0.12, { r: [-Math.PI / 2.4, 0, 0] }),
    k.mesh(box(0.025, 0.5, 0.02), dark, 0, 0.32, -0.38, { r: [0.35, 0, 0] }),
  );
  const head = k.flip(
    k.mesh(sphere(0.16), skin, 0, 0, 0),
    k.mesh(torus(0.165, 0.025), suit, 0, 0.07, 0, { r: [Math.PI / 2, 0, 0] }),
    k.mesh(torus(0.06, 0.018), brass, -0.075, 0.03, 0.14),
    k.mesh(torus(0.06, 0.018), brass, 0.075, 0.03, 0.14),
    k.mesh(sphere(0.052), k.mat(0x9fe0f0, { flat: false, emissive: 0x2a8fa8, ei: 0.35 }), -0.075, 0.03, 0.145, { s: [1, 1, 0.5] }),
    k.mesh(sphere(0.052), k.mat(0x9fe0f0, { flat: false, emissive: 0x2a8fa8, ei: 0.35 }), 0.075, 0.03, 0.145, { s: [1, 1, 0.5] }),
    k.mesh(sphere(0.02), dark, -0.075, 0.03, 0.17),
    k.mesh(sphere(0.02), dark, 0.075, 0.03, 0.17),
    k.mesh(cyl(0.008, 0.008, 0.22, 6), dark, -0.07, 0.25, 0, { r: [0, 0, 0.28] }),
    k.mesh(cyl(0.008, 0.008, 0.22, 6), dark, 0.07, 0.25, 0, { r: [0, 0, -0.28] }),
  );
  for (const x of [-0.115, 0.115]) {
    const tip = k.mesh(sphere(0.035), tipMat, x, 0.37, 0);
    tips.push(tip);
    head.add(tip);
  }
  const l = limbs(k, { sleeve: suit, skin, pants: dark, boot: k.mat(0x2a211b) });
  return finish(k, { torso: [torso], head: [head], headScale: 1.25, animate: (t) => tips.forEach((m, i) => m.scale.setScalar(1 + Math.sin(t * 5 + i) * 0.18)) }, l);
};

const lanternSprite: Maker = (tint) => {
  const k = new Kit();
  const cloak = k.mat(tint);
  const brass = k.mat(0xc9953a, { metal: 0.5, rough: 0.35 });
  const glow = k.mat(0xffd27a, { emissive: 0xffa43a, ei: 0.9, flat: false });
  const rib = k.mat(0x9a5b2b);
  // A long robe from the shoulders to the floor, so the legs stay hidden.
  const torso = k.flip(
    k.mesh(cone(0.33, 1.15, 16), cloak, 0, -0.1, 0),
    k.mesh(torus(0.18, 0.035), k.mat(0xffe3a8), 0, 0.42, 0, { r: [Math.PI / 2, 0, 0] }),
  );
  const head = k.flip(
    k.mesh(cyl(0.17, 0.145, 0.27, 16), glow, 0, 0.02, 0),
    k.mesh(cyl(0.14, 0.17, 0.05, 16), brass, 0, 0.165, 0),
    k.mesh(cyl(0.125, 0.15, 0.045, 16), brass, 0, -0.12, 0),
    k.mesh(torus(0.05, 0.012), brass, 0, 0.21, 0),
    k.mesh(sphere(0.024), k.mat(0x2a1a0e, { flat: false }), -0.055, 0.03, 0.155),
    k.mesh(sphere(0.024), k.mat(0x2a1a0e, { flat: false }), 0.055, 0.03, 0.155),
    k.mesh(torus(0.035, 0.008, Math.PI), k.mat(0x6b3b1d), 0, -0.03, 0.16, { r: [0, 0, Math.PI] }),
  );
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    head.add(k.mesh(box(0.012, 0.28, 0.012), rib, Math.cos(a) * 0.165, 0.02, Math.sin(a) * 0.165));
  }
  const l = limbs(k, { sleeve: cloak, skin: k.mat(0xf2dcc0, { flat: false }), pants: cloak, boot: cloak });
  return finish(k, { torso: [torso], head: [head], headScale: 1.35, noLegs: true, animate: (t) => (glow.emissiveIntensity = 0.85 + Math.sin(t * 6.3) * 0.12) }, l);
};

const mossGolem: Maker = (tint) => {
  const k = new Kit();
  const stone = k.mat(0x8d8a84, { rough: 0.9 });
  const stone2 = k.mat(0x77746e, { rough: 0.9 });
  const moss = k.mat(0x5f9a4a, { rough: 0.95 });
  const cloth = k.mat(tint);
  const rune = k.mat(0x9ff0ff, { emissive: 0x3ad0f0, ei: 1.3 });
  const torso = k.flip(
    k.mesh(box(0.46, 0.56, 0.34), stone, 0, 0.27, 0),
    k.mesh(box(0.5, 0.1, 0.38), cloth, 0, 0.02, 0),
    k.mesh(box(0.1, 0.28, 0.03), cloth, 0.1, -0.12, 0.19),
    k.mesh(sphere(0.12, 10, 7), moss, -0.2, 0.55, 0, { s: [1.4, 0.55, 1.1] }),
    k.mesh(sphere(0.12, 10, 7), moss, 0.2, 0.55, 0, { s: [1.4, 0.55, 1.1] }),
  );
  const head = k.flip(
    k.mesh(box(0.28, 0.24, 0.26), stone, 0, 0, 0),
    k.mesh(sphere(0.12, 10, 7), moss, -0.04, 0.12, -0.02, { s: [1.3, 0.5, 1] }),
    k.mesh(box(0.06, 0.06, 0.03), rune, -0.07, 0.02, 0.14),
    k.mesh(box(0.06, 0.06, 0.03), rune, 0.07, 0.02, 0.14),
    k.mesh(box(0.1, 0.02, 0.02), k.mat(0x4a4540), 0, -0.06, 0.14),
    k.mesh(cyl(0.01, 0.012, 0.13, 6), k.mat(0x4f8a3d), 0, 0.2, 0),
    k.mesh(sphere(0.05, 8, 6), k.mat(0x7ac05a), 0.05, 0.27, 0, { s: [1.5, 0.4, 1] }),
    k.mesh(sphere(0.05, 8, 6), k.mat(0x7ac05a), -0.05, 0.24, 0, { s: [1.5, 0.4, 1] }),
  );
  const l = limbs(k, { sleeve: stone, skin: stone2, pants: stone2, boot: stone, boxy: true, armR: 0.065, legR: 0.08 });
  return finish(k, { torso: [torso], head: [head], headScale: 1.2 }, l);
};

const clockworkPal: Maker = (tint) => {
  const k = new Kit();
  const metal = k.mat(0xb9c1c8, { metal: 0.7, rough: 0.35 });
  const dark = k.mat(0x4a5560, { metal: 0.5, rough: 0.5 });
  const brass = k.mat(0xc9953a, { metal: 0.6, rough: 0.35 });
  const panel = k.mat(tint);
  const eye = k.mat(0x8ff3ff, { emissive: 0x2ad4f0, ei: 1.3, flat: false });
  const bulb = k.mat(0xffe27a, { emissive: 0xffc83a, ei: 1.4 });
  const lights: THREE.Mesh[] = [];
  const key = new THREE.Group();
  key.add(k.mesh(box(0.03, 0.03, 0.14), brass, 0, 0, 0), k.mesh(torus(0.09, 0.02), brass, 0, 0, -0.14, { s: [1.6, 0.9, 1] }));
  key.position.set(0, 0.28, 0);
  const torso = k.flip(
    k.mesh(box(0.42, 0.54, 0.3), metal, 0, 0.26, 0),
    k.mesh(box(0.28, 0.2, 0.03), panel, 0, 0.28, 0.16),
    k.mesh(cyl(0.05, 0.05, 0.08, 8), dark, 0, 0.55, 0),
  );
  for (let i = 0; i < 3; i++) {
    const led = k.mesh(sphere(0.022, 8, 6), bulb, -0.08 + i * 0.08, 0.28, 0.18);
    lights.push(led);
    torso.add(led);
  }
  // No extra rotation: the torso is already flipped 180°, so the key's local -z
  // ends up on the avatar's back (forward is -z).
  torso.add(key);
  const head = k.flip(
    k.mesh(box(0.3, 0.25, 0.26), metal, 0, 0, 0),
    k.mesh(box(0.25, 0.14, 0.03), k.mat(0x15222b, { flat: false }), 0, 0.01, 0.14),
    k.mesh(cyl(0.04, 0.04, 0.025, 14), eye, -0.06, 0.01, 0.16, { r: [Math.PI / 2, 0, 0] }),
    k.mesh(cyl(0.04, 0.04, 0.025, 14), eye, 0.06, 0.01, 0.16, { r: [Math.PI / 2, 0, 0] }),
    k.mesh(cyl(0.012, 0.012, 0.16, 6), dark, 0.06, 0.2, 0),
    k.mesh(sphere(0.045, 10, 8), bulb, 0.06, 0.3, 0),
  );
  const l = limbs(k, { sleeve: metal, skin: brass, pants: dark, boot: metal, boxy: false, armR: 0.045, legR: 0.06 });
  return finish(k, { torso: [torso], head: [head], headScale: 1.2, animate: (t) => lights.forEach((m, i) => m.scale.setScalar(0.7 + 0.5 * Math.max(0, Math.sin(t * 4 - i * 0.8)))) }, l);
};

const mushroomWanderer: Maker = (tint) => {
  const k = new Kit();
  const skin = k.mat(0xf6e6cf, { flat: false });
  const brown = k.mat(0x6e4a2e);
  const torso = k.flip(
    k.mesh(capsule(0.23, 0.2), skin, 0, 0.24, 0, { s: [1, 1, 0.95] }),
    k.mesh(cyl(0.24, 0.25, 0.09, 14), k.mat(0x8a5a35), 0, 0.04, 0),
    k.mesh(box(0.28, 0.32, 0.14), brown, 0, 0.3, -0.24),
    k.mesh(cyl(0.06, 0.06, 0.3, 10), k.mat(0xc6a06a), 0, 0.5, -0.26, { r: [0, 0, Math.PI / 2] }),
  );
  const capMat = k.mat(tint, { flat: false, rough: 0.55 });
  const spotMat = k.mat(0xfff7e6, { flat: false });
  const head = k.flip(
    k.mesh(sphere(0.15), skin, 0, 0, 0),
    k.mesh(sphere(0.022), k.mat(0x1a1410), -0.055, 0.0, 0.14),
    k.mesh(sphere(0.022), k.mat(0x1a1410), 0.055, 0.0, 0.14),
    k.mesh(torus(0.04, 0.01, Math.PI), k.mat(0x6b3b1d), 0, -0.06, 0.145, { r: [0, 0, Math.PI] }),
    k.mesh(new THREE.SphereGeometry(0.4, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), capMat, 0, 0.07, 0, { s: [1, 0.72, 1] }),
    k.mesh(torus(0.4, 0.025), k.mat(0xf2e6d2, { flat: false }), 0, 0.07, 0, { r: [Math.PI / 2, 0, 0] }),
  );
  const spots: Array<[number, number, number, number]> = [
    [0, 0.37, 0.04, 0.07],
    [0.2, 0.28, 0.1, 0.05],
    [-0.2, 0.29, 0.08, 0.055],
    [0.1, 0.22, 0.32, 0.045],
    [-0.12, 0.23, 0.3, 0.05],
    [0.0, 0.27, -0.3, 0.05],
  ];
  for (const [x, y, z, r] of spots) head.add(k.mesh(sphere(r, 8, 6), spotMat, x, y, z, { s: [1, 0.32, 1] }));
  const l = limbs(k, { sleeve: skin, skin, pants: skin, boot: brown, armR: 0.045, legR: 0.07 });
  return finish(k, { torso: [torso], head: [head], headScale: 1.05 }, l);
};

const MAKERS: Partial<Record<CharacterId, Maker>> = {
  'fox-scout': foxScout,
  'brass-beetle': brassBeetle,
  'lantern-sprite': lanternSprite,
  'moss-golem': mossGolem,
  'clockwork-pal': clockworkPal,
  'mushroom-wanderer': mushroomWanderer,
};

/** Returns the skin for a character, or null for the classic explorer (which keeps the original model). */
export function buildCharacterSkin(id: CharacterId, tintHex: string): SkinParts | null {
  const make = MAKERS[id];
  return make ? make(new THREE.Color(tintHex)) : null;
}
