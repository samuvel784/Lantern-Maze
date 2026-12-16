import * as THREE from 'three';
import { DEFAULT_CHARACTER_ID, type CharacterId, type EmoteKind } from '../../shared/characters.ts';
import { buildCharacterSkin } from './CharacterSkins.ts';
import { PLAYER_COLORS } from '../game/GameConfig.ts';

const NAMEPLATE_FADE_START = 85.0;
const NAMEPLATE_MAX_DISTANCE = 160.0;

function createWovenFabricTexture(baseHex: string, weaveAlpha = 0.08): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 128, 128);

  for (let y = 0; y < 128; y += 2) {
    ctx.fillStyle = y % 4 === 0 ? `rgba(255,255,255,${weaveAlpha})` : `rgba(0,0,0,${weaveAlpha * 1.25})`;
    ctx.fillRect(0, y, 128, 1);
  }
  for (let x = 0; x < 128; x += 2) {
    ctx.fillStyle = x % 4 === 0 ? `rgba(255,255,255,${weaveAlpha * 0.7})` : `rgba(0,0,0,${weaveAlpha * 0.9})`;
    ctx.fillRect(x, 0, 1, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSkinTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#ddb090');
  grad.addColorStop(0.55, '#d5a17f');
  grad.addColorStop(1, '#c48d6c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  // Subtle natural skin tonal variation
  for (let i = 0; i < 240; i++) {
    const x = Math.random() * 128;
    const y = Math.random() * 128;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,220,195,0.06)' : 'rgba(140,85,60,0.05)';
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let sharedAvatarTextures: {
  fleeceTex: THREE.CanvasTexture;
  ribKnitTex: THREE.CanvasTexture;
  skinTex: THREE.CanvasTexture;
} | null = null;

function getSharedAvatarTextures() {
  if (!sharedAvatarTextures) {
    sharedAvatarTextures = {
      fleeceTex: createWovenFabricTexture('#232733', 0.042),
      ribKnitTex: createWovenFabricTexture('#171a22', 0.055),
      skinTex: createSkinTexture(),
    };
  }
  return sharedAvatarTextures;
}

export class ExplorerAvatar {
  public readonly group = new THREE.Group();
  private readonly targetPos = new THREE.Vector3();
  private targetYaw = 0;
  private currentYaw = 0;
  private targetPitch = 0;
  private currentPitch = 0;
  private isMoving = false;
  private isSprinting = false;
  private walkPhase = 0;
  private idlePhase = Math.random() * Math.PI * 2;
  /** Cosmetic jump height (lobby / local preview); remote avatars stay grounded. */
  private targetAirOffset = 0;
  private currentAirOffset = 0;
  private airBlend = 0;

  private readonly bodyGroup = new THREE.Group();
  private readonly torsoGroup = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly leftArmPivot = new THREE.Group();
  private readonly leftForearmPivot = new THREE.Group();
  private readonly rightArmPivot = new THREE.Group();
  private readonly rightForearmPivot = new THREE.Group();
  private readonly leftLegPivot = new THREE.Group();
  private readonly leftShinPivot = new THREE.Group();
  private readonly rightLegPivot = new THREE.Group();
  private readonly rightShinPivot = new THREE.Group();
  private readonly lanternPivot = new THREE.Group();

  private readonly nameSprite: THREE.Sprite;
  private readonly nameMaterial: THREE.SpriteMaterial;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];
  private nameTexture: THREE.CanvasTexture | null = null;
  private readonly lanternFlameMat: THREE.MeshStandardMaterial;
  private readonly lanternGlassMat: THREE.MeshStandardMaterial;
  private readonly lanternCoreColorTarget = new THREE.Color(0xffcf70);
  private readonly lanternEmissiveTarget = new THREE.Color(0xff9a2e);
  private lanternPulseMul = 1;
  private readonly displayNameStr: string;
  private readonly playerHexColor: string;
  private readonly isLocalPlayer: boolean;
  private readonly isGhost: boolean;
  private lastMeterText = '';
  private shadowDiscRef: THREE.Mesh | null = null;
  private skinAnimate: ((timeSec: number, moving: boolean) => void) | null = null;
  private emoteKind: EmoteKind | null = null;
  private emoteStartedAt = 0;
  /** Reused per-frame result so the engine does not allocate an object per avatar per frame. */
  private readonly stepState = {
    x: 0,
    z: 0,
    movedDistance: 0,
    speed: 0,
    isMoving: false,
    isSprinting: false,
  };
  /** Level of detail: the detailed body is hidden for very distant avatars. */
  private bodyLodVisible = true;
  private avatarCastShadow = true;
  readonly characterId: CharacterId;

  constructor(
    displayName: string,
    colorIndex: number,
    isLocalPlayer = false,
    isGhost = false,
    characterId: CharacterId = DEFAULT_CHARACTER_ID,
  ) {
    this.characterId = characterId;
    this.displayNameStr = displayName;
    this.isLocalPlayer = isLocalPlayer;
    this.isGhost = isGhost;
    const safeIdx =
      ((Math.floor(colorIndex) % PLAYER_COLORS.length) + PLAYER_COLORS.length) %
      PLAYER_COLORS.length;
    const palette = isGhost ? { hex: '#38bdf8', name: 'Ghost' } : PLAYER_COLORS[safeIdx];
    this.playerHexColor = palette.hex;
    const accentHex = new THREE.Color(palette.hex);

    const { fleeceTex, ribKnitTex, skinTex } = getSharedAvatarTextures();

    // Full-body pullover hoodie (hood down behind shoulders), matching joggers, sneakers & neat side-parted hair
    const hoodieMat = new THREE.MeshStandardMaterial({
      map: fleeceTex,
      roughness: 0.78,
      metalness: 0.03,
    });
    const hoodieInnerMat = new THREE.MeshStandardMaterial({
      color: 0x161922,
      roughness: 0.88,
      metalness: 0.02,
    });
    const accentTrimMat = new THREE.MeshStandardMaterial({
      color: accentHex,
      roughness: 0.45,
      metalness: 0.14,
    });
    const ribCuffMat = new THREE.MeshStandardMaterial({
      map: ribKnitTex,
      roughness: 0.84,
      metalness: 0.02,
    });
    const cordMat = new THREE.MeshStandardMaterial({
      color: 0xe6e8ee,
      roughness: 0.65,
      metalness: 0.02,
    });
    const sneakerUpperMat = new THREE.MeshStandardMaterial({
      color: 0x1c2029,
      roughness: 0.56,
      metalness: 0.08,
    });
    const sneakerSoleMat = new THREE.MeshStandardMaterial({
      color: 0xe8eaef,
      roughness: 0.48,
      metalness: 0.04,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      map: skinTex,
      roughness: 0.58,
      metalness: 0.02,
    });
    const hairSideMat = new THREE.MeshStandardMaterial({
      color: 0x1c1512,
      roughness: 0.78,
      metalness: 0.04,
    });
    const hairCrownMat = new THREE.MeshStandardMaterial({
      color: 0x2a201b,
      roughness: 0.66,
      metalness: 0.07,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd4a037,
      roughness: 0.25,
      metalness: 0.88,
    });
    const flameMat = new THREE.MeshStandardMaterial({
      color: 0xffcf70,
      emissive: new THREE.Color(0xff9a2e),
      emissiveIntensity: 1.85,
      roughness: 0.18,
      metalness: 0.05,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xfff0cc,
      emissive: new THREE.Color(0xffa947),
      emissiveIntensity: 0.65,
      transparent: true,
      opacity: 0.78,
      roughness: 0.15,
      metalness: 0.1,
    });
    this.lanternFlameMat = flameMat;
    this.lanternGlassMat = glassMat;
    const scleraMat = new THREE.MeshStandardMaterial({
      color: 0xf4f2ee,
      roughness: 0.25,
      metalness: 0.0,
    });
    const irisMat = new THREE.MeshStandardMaterial({
      color: 0x3b4d5e,
      roughness: 0.2,
      metalness: 0.1,
    });
    const pupilMat = new THREE.MeshStandardMaterial({
      color: 0x0c0d10,
      roughness: 0.1,
      metalness: 0.0,
    });
    const backpackLeatherMat = new THREE.MeshStandardMaterial({
      color: 0x3d271d,
      roughness: 0.65,
      metalness: 0.08,
    });
    const backpackPocketMat = new THREE.MeshStandardMaterial({
      color: 0x2b1c15,
      roughness: 0.72,
      metalness: 0.05,
    });
    const backpackStrapMat = new THREE.MeshStandardMaterial({
      color: 0x1f140f,
      roughness: 0.55,
      metalness: 0.12,
    });
    const survivalBookCoverMat = new THREE.MeshStandardMaterial({
      color: 0x85261d,
      roughness: 0.52,
      metalness: 0.16,
    });
    const survivalBookPageMat = new THREE.MeshStandardMaterial({
      color: 0xf5eedb,
      roughness: 0.8,
      metalness: 0.0,
    });
    const flashlightMetalMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.35,
      metalness: 0.82,
    });
    const flashlightLensMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: new THREE.Color(0xffe066),
      emissiveIntensity: 0.75,
      roughness: 0.1,
      metalness: 0.2,
    });
    const bedrollCanvasMat = new THREE.MeshStandardMaterial({
      color: 0x475240,
      roughness: 0.82,
      metalness: 0.02,
    });

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.geometries.push(g);
      return g;
    };

    // --- FULL-BODY PULLOVER HOODIE TORSO + HOOD DOWN BEHIND SHOULDERS (pelvis at y = 0.88) ---
    this.torsoGroup.position.set(0, 0.88, 0);

    // Matching fleece jogger pelvis / hip waistband
    const pelvisGeo = trackGeo(new THREE.CylinderGeometry(0.168, 0.178, 0.19, 18));
    const pelvis = new THREE.Mesh(pelvisGeo, hoodieMat);
    pelvis.scale.set(1.14, 1, 0.86);
    pelvis.position.y = 0.018;
    pelvis.castShadow = true;
    pelvis.receiveShadow = true;

    // Full-coverage fleece pullover hoodie body
    const hoodieBodyGeo = trackGeo(new THREE.CylinderGeometry(0.205, 0.178, 0.47, 20));
    const hoodieBody = new THREE.Mesh(hoodieBodyGeo, hoodieMat);
    hoodieBody.scale.set(1.16, 1, 0.88);
    hoodieBody.position.y = 0.315;
    hoodieBody.castShadow = true;
    hoodieBody.receiveShadow = true;

    // Rounded fleece shoulder yoke so silhouette reads soft and cozy
    const shoulderYokeGeo = trackGeo(new THREE.SphereGeometry(0.21, 20, 14));
    const shoulderYoke = new THREE.Mesh(shoulderYokeGeo, hoodieMat);
    shoulderYoke.scale.set(1.18, 0.42, 0.86);
    shoulderYoke.position.set(0, 0.505, 0.005);
    shoulderYoke.castShadow = true;

    // Ribbed knit waist hem at bottom of pullover hoodie
    const ribHemGeo = trackGeo(new THREE.CylinderGeometry(0.181, 0.179, 0.072, 20));
    const ribHem = new THREE.Mesh(ribHemGeo, ribCuffMat);
    ribHem.scale.set(1.16, 1, 0.88);
    ribHem.position.y = 0.088;
    ribHem.castShadow = true;

    // Front kangaroo pocket (center pouch + subtle slanted hand-entry trim)
    const pocketBodyGeo = trackGeo(new THREE.BoxGeometry(0.22, 0.145, 0.042));
    const pocketBody = new THREE.Mesh(pocketBodyGeo, hoodieMat);
    pocketBody.position.set(0, 0.195, -0.156);
    pocketBody.rotation.x = 0.05;
    pocketBody.castShadow = true;

    const pocketRimGeo = trackGeo(new THREE.BoxGeometry(0.215, 0.016, 0.014));
    const pocketTopSeam = new THREE.Mesh(pocketRimGeo, hoodieInnerMat);
    pocketTopSeam.position.set(0, 0.264, -0.172);

    const pocketEntryGeo = trackGeo(new THREE.BoxGeometry(0.018, 0.115, 0.018));
    const pocketEntryL = new THREE.Mesh(pocketEntryGeo, ribCuffMat);
    pocketEntryL.position.set(-0.106, 0.19, -0.165);
    pocketEntryL.rotation.z = -0.22;
    const pocketEntryR = new THREE.Mesh(pocketEntryGeo, ribCuffMat);
    pocketEntryR.position.set(0.106, 0.19, -0.165);
    pocketEntryR.rotation.z = 0.22;

    // Subtle team-color chest bar & tiny chest crest on hoodie front
    const chestStripeGeo = trackGeo(new THREE.BoxGeometry(0.19, 0.022, 0.014));
    const chestStripe = new THREE.Mesh(chestStripeGeo, accentTrimMat);
    chestStripe.position.set(0, 0.375, -0.167);

    const chestBadgeGeo = trackGeo(new THREE.BoxGeometry(0.042, 0.024, 0.016));
    const chestBadge = new THREE.Mesh(chestBadgeGeo, accentTrimMat);
    chestBadge.position.set(0.072, 0.425, -0.164);

    // Front hoodie neckline collar + twin drawstrings with brass tips
    const neckCollarGeo = trackGeo(new THREE.TorusGeometry(0.095, 0.026, 10, 22));
    neckCollarGeo.rotateX(Math.PI / 2 - 0.18);
    const neckCollar = new THREE.Mesh(neckCollarGeo, hoodieMat);
    neckCollar.position.set(0, 0.542, -0.012);
    neckCollar.castShadow = true;

    const cordGeo = trackGeo(new THREE.CylinderGeometry(0.0065, 0.0065, 0.145, 8));
    const drawstringL = new THREE.Mesh(cordGeo, cordMat);
    drawstringL.position.set(-0.042, 0.465, -0.155);
    drawstringL.rotation.set(-0.18, 0, -0.06);
    const drawstringR = new THREE.Mesh(cordGeo, cordMat);
    drawstringR.position.set(0.042, 0.465, -0.155);
    drawstringR.rotation.set(-0.18, 0, 0.06);

    const agletGeo = trackGeo(new THREE.CylinderGeometry(0.0085, 0.0085, 0.022, 8));
    const agletL = new THREE.Mesh(agletGeo, brassMat);
    agletL.position.set(-0.047, 0.39, -0.17);
    agletL.rotation.set(-0.18, 0, -0.06);
    const agletR = new THREE.Mesh(agletGeo, brassMat);
    agletR.position.set(0.047, 0.39, -0.17);
    agletR.rotation.set(-0.18, 0, 0.06);

    // Folded resting hood (hood down) tucked neatly behind neck & upper back so hair stays clear
    const hoodFoldBackGeo = trackGeo(
      new THREE.CylinderGeometry(0.145, 0.168, 0.145, 18, 1, false, -Math.PI * 0.42, Math.PI * 0.84),
    );
    const hoodFoldBack = new THREE.Mesh(hoodFoldBackGeo, hoodieMat);
    hoodFoldBack.scale.set(1.12, 1, 0.92);
    hoodFoldBack.position.set(0, 0.515, 0.088);
    hoodFoldBack.rotation.x = 0.55;
    hoodFoldBack.castShadow = true;

    const hoodCowlRollGeo = trackGeo(new THREE.TorusGeometry(0.125, 0.036, 10, 20, Math.PI * 1.15));
    const hoodCowlRoll = new THREE.Mesh(hoodCowlRollGeo, hoodieMat);
    hoodCowlRoll.rotation.set(Math.PI / 2 + 0.35, 0, -Math.PI * 0.075);
    hoodCowlRoll.position.set(0, 0.545, 0.055);
    hoodCowlRoll.castShadow = true;

    const hoodInnerFoldGeo = trackGeo(
      new THREE.CylinderGeometry(0.122, 0.14, 0.11, 14, 1, false, -Math.PI * 0.36, Math.PI * 0.72),
    );
    const hoodInnerFold = new THREE.Mesh(hoodInnerFoldGeo, hoodieInnerMat);
    hoodInnerFold.position.set(0, 0.525, 0.072);
    hoodInnerFold.rotation.x = 0.52;

    // --- ADVENTURER'S EXPEDITION BACKPACK ON BACK (+Z axis) ---
    const backpackGroup = new THREE.Group();
    backpackGroup.position.set(0, 0.33, 0.138);

    // Main rucksack pouch
    const bpBodyGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.31, 0.12));
    const bpBody = new THREE.Mesh(bpBodyGeo, backpackLeatherMat);
    bpBody.castShadow = true;
    bpBody.receiveShadow = true;

    // Top leather flap
    const bpFlapGeo = trackGeo(new THREE.BoxGeometry(0.246, 0.09, 0.13));
    const bpFlap = new THREE.Mesh(bpFlapGeo, backpackPocketMat);
    bpFlap.position.set(0, 0.12, 0.005);
    bpFlap.castShadow = true;

    // Rear utility pouch
    const bpPocketGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.14, 0.052));
    const bpPocket = new THREE.Mesh(bpPocketGeo, backpackPocketMat);
    bpPocket.position.set(0, -0.065, 0.075);
    bpPocket.castShadow = true;

    // Vertical leather cinch straps + brass buckles
    const bpStrapGeo = trackGeo(new THREE.BoxGeometry(0.018, 0.28, 0.012));
    const bpStrapL = new THREE.Mesh(bpStrapGeo, backpackStrapMat);
    bpStrapL.position.set(-0.065, -0.01, 0.066);
    const bpStrapR = new THREE.Mesh(bpStrapGeo, backpackStrapMat);
    bpStrapR.position.set(0.065, -0.01, 0.066);

    const bpBuckleGeo = trackGeo(new THREE.BoxGeometry(0.026, 0.016, 0.016));
    const bpBuckleL = new THREE.Mesh(bpBuckleGeo, brassMat);
    bpBuckleL.position.set(-0.065, 0.02, 0.072);
    const bpBuckleR = new THREE.Mesh(bpBuckleGeo, brassMat);
    bpBuckleR.position.set(0.065, 0.02, 0.072);

    // Expedition bedroll strapped across top of backpack
    const bedrollGeo = trackGeo(new THREE.CylinderGeometry(0.038, 0.038, 0.27, 14));
    bedrollGeo.rotateZ(Math.PI / 2);
    const bedroll = new THREE.Mesh(bedrollGeo, bedrollCanvasMat);
    bedroll.position.set(0, 0.185, 0.005);
    bedroll.castShadow = true;

    const rollStrapGeo = trackGeo(new THREE.CylinderGeometry(0.041, 0.041, 0.018, 14));
    rollStrapGeo.rotateZ(Math.PI / 2);
    const rollStrapL = new THREE.Mesh(rollStrapGeo, backpackStrapMat);
    rollStrapL.position.set(-0.082, 0.185, 0.005);
    const rollStrapR = new THREE.Mesh(rollStrapGeo, backpackStrapMat);
    rollStrapR.position.set(0.082, 0.185, 0.005);

    // Survival Handbook in side holster (right flank)
    const bookHolster = new THREE.Group();
    bookHolster.position.set(0.134, -0.01, 0.01);
    bookHolster.rotation.z = -0.12;

    const bookCoverGeo = trackGeo(new THREE.BoxGeometry(0.032, 0.145, 0.105));
    const bookCover = new THREE.Mesh(bookCoverGeo, survivalBookCoverMat);
    bookCover.castShadow = true;

    const bookPagesGeo = trackGeo(new THREE.BoxGeometry(0.025, 0.132, 0.095));
    const bookPages = new THREE.Mesh(bookPagesGeo, survivalBookPageMat);
    bookPages.position.set(-0.002, 0, 0.004);

    const bookGoldGeo = trackGeo(new THREE.BoxGeometry(0.034, 0.014, 0.016));
    const bookGold = new THREE.Mesh(bookGoldGeo, brassMat);
    bookGold.position.set(0, 0.05, 0.035);

    const bookRetentionStrapGeo = trackGeo(new THREE.BoxGeometry(0.036, 0.022, 0.11));
    const bookRetentionStrap = new THREE.Mesh(bookRetentionStrapGeo, backpackStrapMat);

    bookHolster.add(bookCover, bookPages, bookGold, bookRetentionStrap);

    // Expedition Flashlight / Torch in left holster
    const lightHolster = new THREE.Group();
    lightHolster.position.set(-0.134, 0.02, 0.01);
    lightHolster.rotation.z = 0.1;

    const flTubeGeo = trackGeo(new THREE.CylinderGeometry(0.017, 0.017, 0.14, 12));
    const flTube = new THREE.Mesh(flTubeGeo, flashlightMetalMat);
    flTube.castShadow = true;

    const flHeadGeo = trackGeo(new THREE.CylinderGeometry(0.025, 0.017, 0.036, 12));
    const flHead = new THREE.Mesh(flHeadGeo, flashlightMetalMat);
    flHead.position.y = 0.08;

    const flLensGeo = trackGeo(new THREE.CylinderGeometry(0.021, 0.021, 0.006, 12));
    const flLens = new THREE.Mesh(flLensGeo, flashlightLensMat);
    flLens.position.y = 0.098;

    const flGripGeo = trackGeo(new THREE.CylinderGeometry(0.021, 0.021, 0.055, 12));
    const flGrip = new THREE.Mesh(flGripGeo, backpackStrapMat);
    flGrip.position.y = -0.01;

    lightHolster.add(flTube, flHead, flLens, flGrip);

    backpackGroup.add(
      bpBody,
      bpFlap,
      bpPocket,
      bpStrapL,
      bpStrapR,
      bpBuckleL,
      bpBuckleR,
      bedroll,
      rollStrapL,
      rollStrapR,
      bookHolster,
      lightHolster,
    );

    // Front shoulder harness straps connecting backpack over shoulders to chest
    const harnessLGeo = trackGeo(new THREE.BoxGeometry(0.032, 0.38, 0.018));
    const harnessL = new THREE.Mesh(harnessLGeo, backpackStrapMat);
    harnessL.position.set(-0.11, 0.35, -0.06);
    harnessL.rotation.set(-0.25, 0, 0.04);
    harnessL.castShadow = true;

    const harnessRGeo = trackGeo(new THREE.BoxGeometry(0.032, 0.38, 0.018));
    const harnessR = new THREE.Mesh(harnessRGeo, backpackStrapMat);
    harnessR.position.set(0.11, 0.35, -0.06);
    harnessR.rotation.set(-0.25, 0, -0.04);
    harnessR.castShadow = true;

    this.torsoGroup.add(
      pelvis,
      hoodieBody,
      shoulderYoke,
      ribHem,
      pocketBody,
      pocketTopSeam,
      pocketEntryL,
      pocketEntryR,
      chestStripe,
      chestBadge,
      neckCollar,
      drawstringL,
      drawstringR,
      agletL,
      agletR,
      hoodFoldBack,
      hoodCowlRoll,
      hoodInnerFold,
      backpackGroup,
      harnessL,
      harnessR,
    );

    // --- CLEAN FACE + NEAT CLASSIC SIDE-PARTED CROP HAIRSTYLE (local -Z is forward) ---
    this.headGroup.position.set(0, 0.56, 0);

    const neckGeo = trackGeo(new THREE.CylinderGeometry(0.056, 0.068, 0.11, 14));
    const neck = new THREE.Mesh(neckGeo, skinMat);
    neck.position.y = 0.04;

    const craniumGeo = trackGeo(new THREE.SphereGeometry(0.118, 22, 18));
    const cranium = new THREE.Mesh(craniumGeo, skinMat);
    cranium.scale.set(0.92, 1.07, 1.0);
    cranium.position.set(0, 0.19, 0);
    cranium.castShadow = true;

    const jawGeo = trackGeo(new THREE.CylinderGeometry(0.095, 0.068, 0.1, 16));
    const jaw = new THREE.Mesh(jawGeo, skinMat);
    jaw.scale.set(0.92, 1, 0.96);
    jaw.position.set(0, 0.125, -0.015);

    const noseGeo = trackGeo(new THREE.ConeGeometry(0.018, 0.046, 8));
    const nose = new THREE.Mesh(noseGeo, skinMat);
    nose.rotation.x = -Math.PI / 2 + 0.35;
    nose.position.set(0, 0.175, -0.121);

    const earGeo = trackGeo(new THREE.SphereGeometry(0.025, 10, 8));
    const earL = new THREE.Mesh(earGeo, skinMat);
    earL.scale.set(0.45, 1.12, 0.75);
    earL.position.set(-0.108, 0.185, 0.005);
    const earR = new THREE.Mesh(earGeo, skinMat);
    earR.scale.set(0.45, 1.12, 0.75);
    earR.position.set(0.108, 0.185, 0.005);

    const eyeScleraGeo = trackGeo(new THREE.SphereGeometry(0.019, 12, 10));
    const irisGeo = trackGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.005, 12));
    const pupilGeo = trackGeo(new THREE.CylinderGeometry(0.0055, 0.0055, 0.006, 10));
    const browGeo = trackGeo(new THREE.BoxGeometry(0.036, 0.008, 0.012));

    const buildEye = (side: -1 | 1) => {
      const eyeGroup = new THREE.Group();
      eyeGroup.position.set(side * 0.041, 0.198, -0.104);

      const sclera = new THREE.Mesh(eyeScleraGeo, scleraMat);
      sclera.scale.set(1.05, 0.8, 0.65);

      const iris = new THREE.Mesh(irisGeo, irisMat);
      iris.rotation.x = Math.PI / 2;
      iris.position.set(0, 0, -0.011);

      const pupil = new THREE.Mesh(pupilGeo, pupilMat);
      pupil.rotation.x = Math.PI / 2;
      pupil.position.set(0, 0, -0.012);

      const brow = new THREE.Mesh(browGeo, hairSideMat);
      brow.position.set(0, 0.024, -0.006);
      brow.rotation.z = side * -0.05;

      eyeGroup.add(sclera, iris, pupil, brow);
      return eyeGroup;
    };

    const mouthGeo = trackGeo(new THREE.BoxGeometry(0.044, 0.007, 0.012));
    const mouthMat = new THREE.MeshStandardMaterial({ color: 0x9c5c4e, roughness: 0.6 });
    this.materials.push(mouthMat);
    const mouth = new THREE.Mesh(mouthGeo, mouthMat);
    mouth.position.set(0, 0.132, -0.106);

    // Neat Classic Side-Parted Crop: smooth tapered back/sides + clean side-parted rounded top crown
    const backTaperGeo = trackGeo(
      new THREE.CylinderGeometry(0.114, 0.098, 0.105, 20, 1, false, -Math.PI * 0.56, Math.PI * 1.12),
    );
    const backTaper = new THREE.Mesh(backTaperGeo, hairSideMat);
    backTaper.scale.set(0.95, 1, 1.03);
    backTaper.position.set(0, 0.195, 0.012);

    const occiputCapGeo = trackGeo(new THREE.SphereGeometry(0.116, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.54));
    const occiputCap = new THREE.Mesh(occiputCapGeo, hairSideMat);
    occiputCap.scale.set(0.93, 0.92, 1.01);
    occiputCap.position.set(0, 0.215, 0.008);
    occiputCap.rotation.x = 0.22;

    const sideTaperGeo = trackGeo(new THREE.BoxGeometry(0.018, 0.055, 0.068));
    const sideTaperL = new THREE.Mesh(sideTaperGeo, hairSideMat);
    sideTaperL.position.set(-0.102, 0.215, -0.018);
    const sideTaperR = new THREE.Mesh(sideTaperGeo, hairSideMat);
    sideTaperR.position.set(0.102, 0.215, -0.018);

    const sideburnGeo = trackGeo(new THREE.BoxGeometry(0.014, 0.036, 0.02));
    const sideburnL = new THREE.Mesh(sideburnGeo, hairSideMat);
    sideburnL.position.set(-0.101, 0.185, -0.036);
    const sideburnR = new THREE.Mesh(sideburnGeo, hairSideMat);
    sideburnR.position.set(0.101, 0.185, -0.036);

    // Classic side-parted top crown: major right-swept lobe + minor left lobe leaving a subtle crisp part line
    const majorSweepGeo = trackGeo(new THREE.SphereGeometry(0.095, 18, 14));
    const majorSweep = new THREE.Mesh(majorSweepGeo, hairCrownMat);
    majorSweep.scale.set(0.86, 0.44, 1.18);
    majorSweep.position.set(0.028, 0.285, -0.008);
    majorSweep.rotation.set(-0.14, 0.06, -0.16);
    majorSweep.castShadow = true;

    const minorSweepGeo = trackGeo(new THREE.SphereGeometry(0.072, 16, 12));
    const minorSweep = new THREE.Mesh(minorSweepGeo, hairCrownMat);
    minorSweep.scale.set(0.62, 0.38, 1.24);
    minorSweep.position.set(-0.076, 0.266, -0.004);
    minorSweep.rotation.set(-0.12, -0.05, 0.34);
    minorSweep.castShadow = true;

    // Smooth combed front fringe aligned cleanly with the side part (no spikes or sharp cones)
    const neatFringeGeo = trackGeo(new THREE.SphereGeometry(0.068, 16, 10));
    const neatFringe = new THREE.Mesh(neatFringeGeo, hairCrownMat);
    neatFringe.scale.set(1.12, 0.34, 0.72);
    neatFringe.position.set(0.024, 0.275, -0.072);
    neatFringe.rotation.set(0.28, -0.08, -0.1);
    neatFringe.castShadow = true;

    this.headGroup.add(
      neck,
      cranium,
      jaw,
      nose,
      earL,
      earR,
      buildEye(-1),
      buildEye(1),
      mouth,
      backTaper,
      occiputCap,
      sideTaperL,
      sideTaperR,
      sideburnL,
      sideburnR,
      majorSweep,
      minorSweep,
      neatFringe,
    );
    this.torsoGroup.add(this.headGroup);

    // --- MATCHING FULL-SLEEVE HOODIE ARMS & RIBBED CUFFS ---
    const upperArmGeo = trackGeo(new THREE.CylinderGeometry(0.064, 0.058, 0.27, 14));
    const forearmGeo = trackGeo(new THREE.CylinderGeometry(0.056, 0.046, 0.24, 14));
    const sleeveCuffGeo = trackGeo(new THREE.CylinderGeometry(0.046, 0.042, 0.04, 14));
    const sleeveStripeGeo = trackGeo(new THREE.BoxGeometry(0.014, 0.21, 0.018));
    const handGeo = trackGeo(new THREE.SphereGeometry(0.04, 10, 8));

    // Left Arm
    this.leftArmPivot.position.set(-0.246, 0.49, 0);
    const lUpper = new THREE.Mesh(upperArmGeo, hoodieMat);
    lUpper.position.y = -0.135;
    lUpper.castShadow = true;
    const lStripe = new THREE.Mesh(sleeveStripeGeo, accentTrimMat);
    lStripe.position.set(-0.057, -0.135, 0);

    this.leftForearmPivot.position.set(0, -0.27, 0);
    const lForearm = new THREE.Mesh(forearmGeo, hoodieMat);
    lForearm.position.y = -0.12;
    const lCuff = new THREE.Mesh(sleeveCuffGeo, ribCuffMat);
    lCuff.position.y = -0.236;
    const lHand = new THREE.Mesh(handGeo, skinMat);
    lHand.scale.set(0.85, 1.15, 0.8);
    lHand.position.y = -0.265;

    this.leftForearmPivot.add(lForearm, lCuff, lHand);
    this.leftArmPivot.add(lUpper, lStripe, this.leftForearmPivot);

    // Right Arm (holds refined brass carriage lantern)
    this.rightArmPivot.position.set(0.246, 0.49, 0);
    const rUpper = new THREE.Mesh(upperArmGeo, hoodieMat);
    rUpper.position.y = -0.135;
    rUpper.castShadow = true;
    const rStripe = new THREE.Mesh(sleeveStripeGeo, accentTrimMat);
    rStripe.position.set(0.057, -0.135, 0);

    this.rightForearmPivot.position.set(0, -0.27, 0);
    const rForearm = new THREE.Mesh(forearmGeo, hoodieMat);
    rForearm.position.y = -0.12;
    const rCuff = new THREE.Mesh(sleeveCuffGeo, ribCuffMat);
    rCuff.position.y = -0.236;
    const rHand = new THREE.Mesh(handGeo, skinMat);
    rHand.scale.set(0.85, 1.15, 0.8);
    rHand.position.y = -0.265;

    // Polished Brass Lantern
    const handleGeo = trackGeo(new THREE.TorusGeometry(0.042, 0.007, 6, 12, Math.PI));
    const lanternCapGeo = trackGeo(new THREE.ConeGeometry(0.07, 0.05, 8));
    const lanternGlassGeo = trackGeo(new THREE.CylinderGeometry(0.054, 0.046, 0.11, 8));
    const lanternBaseGeo = trackGeo(new THREE.CylinderGeometry(0.056, 0.064, 0.028, 8));
    const flameCoreGeo = trackGeo(new THREE.ConeGeometry(0.022, 0.055, 6));

    const lHandle = new THREE.Mesh(handleGeo, brassMat);
    lHandle.position.y = -0.02;
    const lCap = new THREE.Mesh(lanternCapGeo, brassMat);
    lCap.position.y = -0.065;
    const lGlass = new THREE.Mesh(lanternGlassGeo, glassMat);
    lGlass.position.y = -0.14;
    const lCore = new THREE.Mesh(flameCoreGeo, flameMat);
    lCore.position.y = -0.145;
    const lBase = new THREE.Mesh(lanternBaseGeo, brassMat);
    lBase.position.y = -0.21;

    this.lanternPivot.position.set(0, -0.275, -0.02);
    this.lanternPivot.add(lHandle, lCap, lGlass, lCore, lBase);

    this.rightForearmPivot.add(rForearm, rCuff, rHand, this.lanternPivot);
    this.rightArmPivot.add(rUpper, rStripe, this.rightForearmPivot);

    this.torsoGroup.add(this.leftArmPivot, this.rightArmPivot);

    // --- MATCHING FLEECE JOGGERS (FLUSH SIDE TRIM & CUFFS) & SNEAKERS ---
    const thighGeo = trackGeo(new THREE.CylinderGeometry(0.088, 0.075, 0.42, 14));
    const joggerStripeGeo = trackGeo(new THREE.BoxGeometry(0.012, 0.34, 0.018));
    const shinGeo = trackGeo(new THREE.CylinderGeometry(0.071, 0.054, 0.37, 14));
    const ankleCuffGeo = trackGeo(new THREE.CylinderGeometry(0.056, 0.051, 0.042, 14));
    const sneakerUpperGeo = trackGeo(new THREE.BoxGeometry(0.098, 0.06, 0.185));
    const sneakerSoleGeo = trackGeo(new THREE.BoxGeometry(0.104, 0.028, 0.195));
    const sneakerTabGeo = trackGeo(new THREE.BoxGeometry(0.088, 0.028, 0.04));

    const buildLeg = (side: -1 | 1, hipPivot: THREE.Group, shinPivot: THREE.Group) => {
      hipPivot.position.set(side * 0.105, 0.86, 0);
      const thigh = new THREE.Mesh(thighGeo, hoodieMat);
      thigh.position.y = -0.21;
      thigh.castShadow = true;

      const legStripe = new THREE.Mesh(joggerStripeGeo, accentTrimMat);
      legStripe.position.set(side * 0.078, -0.22, 0);

      shinPivot.position.set(0, -0.42, 0);
      const shin = new THREE.Mesh(shinGeo, hoodieMat);
      shin.position.y = -0.185;
      shin.castShadow = true;

      const ankleCuff = new THREE.Mesh(ankleCuffGeo, ribCuffMat);
      ankleCuff.position.y = -0.355;

      const sneakerUpper = new THREE.Mesh(sneakerUpperGeo, sneakerUpperMat);
      sneakerUpper.position.set(0, -0.39, -0.036);
      sneakerUpper.castShadow = true;

      const sneakerSole = new THREE.Mesh(sneakerSoleGeo, sneakerSoleMat);
      sneakerSole.position.set(0, -0.424, -0.036);
      sneakerSole.castShadow = true;

      const heelTab = new THREE.Mesh(sneakerTabGeo, accentTrimMat);
      heelTab.position.set(0, -0.372, 0.038);

      shinPivot.add(shin, ankleCuff, sneakerUpper, sneakerSole, heelTab);
      hipPivot.add(thigh, legStripe, shinPivot);
    };

    buildLeg(-1, this.leftLegPivot, this.leftShinPivot);
    buildLeg(1, this.rightLegPivot, this.rightShinPivot);

    // Ground contact shadow disc
    const shadowGeo = trackGeo(new THREE.CircleGeometry(0.46, 20));
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x050608,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
    this.shadowDiscRef = shadowDisc;
    shadowDisc.position.y = 0.015;

    // Floating Nameplate Sprite above head (no background box, visible through walls)
    const { sprite: nameSprite, material: nameMaterial } = this.createNameplate(
      displayName,
      palette.hex,
    );
    this.nameSprite = nameSprite;
    this.nameMaterial = nameMaterial;
    this.nameSprite.position.y = 2.08;

    this.bodyGroup.add(this.torsoGroup, this.leftLegPivot, this.rightLegPivot);
    this.group.add(this.bodyGroup, shadowDisc, this.nameSprite);
    this.applySkin(characterId);

    this.materials.push(
      hoodieMat,
      hoodieInnerMat,
      accentTrimMat,
      ribCuffMat,
      cordMat,
      sneakerUpperMat,
      sneakerSoleMat,
      skinMat,
      hairSideMat,
      hairCrownMat,
      brassMat,
      flameMat,
      glassMat,
      scleraMat,
      irisMat,
      pupilMat,
      backpackLeatherMat,
      backpackPocketMat,
      backpackStrapMat,
      survivalBookCoverMat,
      survivalBookPageMat,
      flashlightMetalMat,
      flashlightLensMat,
      bedrollCanvasMat,
      shadowMat,
    );

    if (this.isGhost) {
      shadowDisc.visible = false;
      this.group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = false;
          obj.receiveShadow = false;
          obj.renderOrder = 4;
        }
      });
      for (const m of this.materials) {
        if (m instanceof THREE.MeshStandardMaterial) {
          m.transparent = true;
          m.opacity = 0.44;
          m.depthWrite = false;
          m.color.lerp(new THREE.Color(0x38bdf8), 0.55);
          m.emissive = new THREE.Color(0x0ea5e9);
          m.emissiveIntensity = 0.48;
          m.needsUpdate = true;
        }
      }
    }
  }

  private renderNameText(ctx: CanvasRenderingContext2D, text: string, hexColor: string): void {
    ctx.clearRect(0, 0, 256, 64);
    ctx.font = 'bold 22px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.9)';
    ctx.lineWidth = 4.5;
    ctx.strokeText(text.slice(0, 24), 128, 33);
    ctx.fillStyle = hexColor;
    ctx.fillText(text.slice(0, 24), 128, 33);
  }

  private createNameplate(
    name: string,
    hexColor: string,
  ): { sprite: THREE.Sprite; material: THREE.SpriteMaterial } {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;

    const initialText = this.isLocalPlayer ? name : `${name} [0m]`;
    this.renderNameText(ctx, initialText, hexColor);
    this.lastMeterText = initialText;

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.nameTexture = tex;

    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.materials.push(mat);
    const sprite = new THREE.Sprite(mat);
    sprite.renderOrder = 9999;
    sprite.scale.set(1.42, 0.35, 1);
    return { sprite, material: mat };
  }

  setImmediateTransform(x: number, z: number, yaw: number, pitch = 0): void {
    this.targetPos.set(x, 0, z);
    this.group.position.set(x, 0, z);
    this.targetYaw = yaw;
    this.currentYaw = yaw;
    this.targetPitch = pitch;
    this.currentPitch = pitch;
    this.bodyGroup.rotation.y = yaw;
    this.targetAirOffset = 0;
    this.currentAirOffset = 0;
    this.airBlend = 0;
  }

  pushRemoteState(
    x: number,
    z: number,
    yaw: number,
    moving: boolean,
    sprinting: boolean,
    pitch = 0,
    airOffset = 0,
  ): void {
    this.targetPos.set(x, 0, z);
    this.targetYaw = yaw;
    this.targetPitch = pitch;
    this.isMoving = moving;
    this.isSprinting = sprinting;
    this.targetAirOffset = Math.max(0, airOffset);
  }

  getCurrentYaw(): number {
    return this.currentYaw;
  }

  getCurrentPitch(): number {
    return this.currentPitch;
  }

  update(
    dt: number,
    observerX?: number,
    observerZ?: number,
  ): {
    x: number;
    z: number;
    movedDistance: number;
    speed: number;
    isMoving: boolean;
    isSprinting: boolean;
  } {
    const prevX = this.group.position.x;
    const prevZ = this.group.position.z;
    const alpha = 1 - Math.exp(-14 * dt);
    this.group.position.x = THREE.MathUtils.lerp(prevX, this.targetPos.x, alpha);
    this.group.position.z = THREE.MathUtils.lerp(prevZ, this.targetPos.z, alpha);

    // Cosmetic jump height: lift the body, keep the contact shadow on the ground.
    const airAlpha = 1 - Math.exp(-22 * dt);
    this.currentAirOffset = THREE.MathUtils.lerp(
      this.currentAirOffset,
      this.targetAirOffset,
      airAlpha,
    );
    if (this.targetAirOffset <= 0.001 && this.currentAirOffset < 0.012) {
      this.currentAirOffset = 0;
    }
    this.group.position.y = this.currentAirOffset;
    if (this.shadowDiscRef) {
      this.shadowDiscRef.position.y = 0.015 - this.currentAirOffset;
      const shrink = 1 - Math.min(0.45, this.currentAirOffset * 0.36);
      this.shadowDiscRef.scale.set(shrink, 1, shrink);
    }

    const movedDistance = Math.hypot(
      this.group.position.x - prevX,
      this.group.position.z - prevZ,
    );
    const speed = dt > 1e-4 ? movedDistance / dt : 0;

    let observerDistance: number | undefined;
    if (observerX !== undefined && observerZ !== undefined) {
      observerDistance = Math.hypot(
        this.group.position.x - observerX,
        this.group.position.z - observerZ,
      );
      this.applyDistanceLod(observerDistance);
    }

    // Shortest-angle yaw interpolation
    let diff = this.targetYaw - this.currentYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.currentYaw += diff * alpha;
    this.currentPitch = THREE.MathUtils.lerp(this.currentPitch, this.targetPitch, alpha);
    this.bodyGroup.rotation.y = this.currentYaw;

    if (this.bodyGroup.visible) {
      this.idlePhase += dt * 1.9;

      // Subtle organic handheld lantern flame & glass flicker
      const colorAlpha = 1 - Math.exp(-8 * dt);
      this.lanternFlameMat.color.lerp(this.lanternCoreColorTarget, colorAlpha);
      this.lanternFlameMat.emissive.lerp(this.lanternEmissiveTarget, colorAlpha);
      this.lanternGlassMat.color.lerp(this.lanternCoreColorTarget, colorAlpha);
      this.lanternGlassMat.emissive.lerp(this.lanternEmissiveTarget, colorAlpha);
      const lanternFlicker =
        1 +
        Math.sin(this.idlePhase * 2.9) * 0.09 +
        Math.sin(this.idlePhase * 7.1 + 1.3) * 0.045;
      this.lanternFlameMat.emissiveIntensity = 1.85 * lanternFlicker * this.lanternPulseMul;
      this.lanternGlassMat.emissiveIntensity = 0.65 * lanternFlicker * this.lanternPulseMul;

      if (this.isMoving) {
        const animSpeed = this.isSprinting ? 11.8 : 7.8;
        const swingAmp = this.isSprinting ? 0.72 : 0.48;
        this.walkPhase += dt * animSpeed;
        const s = Math.sin(this.walkPhase);
        const c = Math.cos(this.walkPhase);

        // Leg stride + natural backward knee flexion (-Y limb rotated by -X swings shin toward +Z)
        this.leftLegPivot.rotation.x = s * swingAmp;
        this.rightLegPivot.rotation.x = -s * swingAmp;
        this.leftShinPivot.rotation.x = -Math.max(0, -c) * (this.isSprinting ? 0.85 : 0.52);
        this.rightShinPivot.rotation.x = -Math.max(0, c) * (this.isSprinting ? 0.85 : 0.52);

        // Opposite arm swing (right arm holds lantern poised forward; +X bends elbow forward toward -Z)
        this.leftArmPivot.rotation.x = -s * swingAmp * 0.85;
        this.leftArmPivot.rotation.z = 0;
        this.leftForearmPivot.rotation.x = 0.24 + Math.max(0, s) * 0.35;

        this.rightArmPivot.rotation.x = 0.32 + s * swingAmp * 0.4;
        this.rightArmPivot.rotation.z = 0;
        this.rightForearmPivot.rotation.x = 0.62;
        this.lanternPivot.rotation.x = -0.94 - s * 0.14;

        // Natural torso bob & slight sprint forward lean
        this.bodyGroup.position.y = Math.abs(c) * (this.isSprinting ? 0.052 : 0.032);
        this.torsoGroup.rotation.x = this.isSprinting ? -0.14 : -0.05;
        this.torsoGroup.rotation.y = s * 0.06;
        this.headGroup.rotation.y = -s * 0.05;
      } else {
        const idleBlend = 1 - Math.exp(-10 * dt);
        const breath = Math.sin(this.idlePhase);
        const headScan = Math.sin(this.idlePhase * 0.42) * 0.08;

        this.leftLegPivot.rotation.x = THREE.MathUtils.lerp(this.leftLegPivot.rotation.x, 0, idleBlend);
        this.rightLegPivot.rotation.x = THREE.MathUtils.lerp(this.rightLegPivot.rotation.x, 0, idleBlend);
        this.leftShinPivot.rotation.x = THREE.MathUtils.lerp(this.leftShinPivot.rotation.x, -0.04, idleBlend);
        this.rightShinPivot.rotation.x = THREE.MathUtils.lerp(this.rightShinPivot.rotation.x, -0.04, idleBlend);

        this.leftArmPivot.rotation.x = THREE.MathUtils.lerp(
          this.leftArmPivot.rotation.x,
          0.04 + breath * 0.025,
          idleBlend,
        );
        this.leftArmPivot.rotation.z = THREE.MathUtils.lerp(this.leftArmPivot.rotation.z, 0.06, idleBlend);
        this.leftForearmPivot.rotation.x = THREE.MathUtils.lerp(this.leftForearmPivot.rotation.x, 0.16, idleBlend);

        // Right hand holds lantern poised naturally beside hip/front
        this.rightArmPivot.rotation.x = THREE.MathUtils.lerp(this.rightArmPivot.rotation.x, 0.22, idleBlend);
        this.rightArmPivot.rotation.z = THREE.MathUtils.lerp(this.rightArmPivot.rotation.z, -0.06, idleBlend);
        this.rightForearmPivot.rotation.x = THREE.MathUtils.lerp(this.rightForearmPivot.rotation.x, 0.68, idleBlend);
        this.lanternPivot.rotation.x = THREE.MathUtils.lerp(
          this.lanternPivot.rotation.x,
          -0.9 + Math.sin(this.idlePhase * 1.1) * 0.05,
          idleBlend,
        );

        this.bodyGroup.position.y = THREE.MathUtils.lerp(
          this.bodyGroup.position.y,
          breath * 0.008,
          idleBlend,
        );
        this.torsoGroup.rotation.x = THREE.MathUtils.lerp(
          this.torsoGroup.rotation.x,
          breath * 0.015,
          idleBlend,
        );
        this.torsoGroup.rotation.y = THREE.MathUtils.lerp(this.torsoGroup.rotation.y, 0, idleBlend);
        this.headGroup.rotation.y = THREE.MathUtils.lerp(this.headGroup.rotation.y, headScan, idleBlend);
      }

      // Airborne jump pose: tucked legs, lifted arms and a trailing lantern.
      const airborne = this.currentAirOffset > 0.035 || this.targetAirOffset > 0.035;
      this.airBlend = THREE.MathUtils.lerp(
        this.airBlend,
        airborne ? 1 : 0,
        1 - Math.exp(-16 * dt),
      );
      if (this.airBlend > 0.01) {
        const t = this.airBlend;
        const blendPose = (cur: number, target: number) =>
          THREE.MathUtils.lerp(cur, target, t);
        this.leftLegPivot.rotation.x = blendPose(this.leftLegPivot.rotation.x, -0.46);
        this.rightLegPivot.rotation.x = blendPose(this.rightLegPivot.rotation.x, 0.26);
        this.leftShinPivot.rotation.x = blendPose(this.leftShinPivot.rotation.x, 0.95);
        this.rightShinPivot.rotation.x = blendPose(this.rightShinPivot.rotation.x, 0.58);
        this.leftArmPivot.rotation.x = blendPose(this.leftArmPivot.rotation.x, -0.55);
        this.leftArmPivot.rotation.z = blendPose(this.leftArmPivot.rotation.z, 0.34);
        this.leftForearmPivot.rotation.x = blendPose(this.leftForearmPivot.rotation.x, 0.5);
        this.rightArmPivot.rotation.x = blendPose(this.rightArmPivot.rotation.x, 0.08);
        this.rightArmPivot.rotation.z = blendPose(this.rightArmPivot.rotation.z, -0.08);
        this.rightForearmPivot.rotation.x = blendPose(this.rightForearmPivot.rotation.x, 0.56);
        this.lanternPivot.rotation.x = blendPose(this.lanternPivot.rotation.x, -0.58);
        this.torsoGroup.rotation.x = blendPose(this.torsoGroup.rotation.x, -0.04);
        this.torsoGroup.rotation.y = blendPose(this.torsoGroup.rotation.y, 0);
      }

      this.skinAnimate?.(performance.now() / 1000, this.isMoving);
      this.applyEmotePose();
    }

    // Distance-gated floating nameplate visibility, proximity fade & distance in meters
    if (observerDistance !== undefined) {
      const dist = observerDistance;
      const roundedMeters = Math.round(dist);
      const label = this.isLocalPlayer
        ? this.displayNameStr
        : `${this.displayNameStr} [${roundedMeters}m]`;
      if (label !== this.lastMeterText && this.nameTexture && this.nameTexture.image) {
        this.lastMeterText = label;
        const canvas = this.nameTexture.image as HTMLCanvasElement;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          this.renderNameText(ctx, label, this.playerHexColor);
          this.nameTexture.needsUpdate = true;
        }
      }

      // Teammate names are always visible. Far away they stay readable by growing with distance
      // (so they look about the same size on screen) and fade only slightly, never to nothing.
      this.nameSprite.visible = true;
      const sizeBoost = THREE.MathUtils.clamp(dist / 8, 1, 9);
      this.nameSprite.scale.set(1.42 * sizeBoost, 0.35 * sizeBoost, 1);
      const targetOpacity =
        dist <= NAMEPLATE_FADE_START
          ? 1
          : Math.max(0.78, 1 - (dist - NAMEPLATE_FADE_START) / (NAMEPLATE_MAX_DISTANCE * 4));
      this.nameMaterial.opacity = THREE.MathUtils.lerp(
        this.nameMaterial.opacity,
        targetOpacity,
        1 - Math.exp(-12 * dt),
      );
      this.nameSprite.position.y = 2.08 + this.bodyGroup.position.y * 0.5;
    }

    this.stepState.x = this.group.position.x;
    this.stepState.z = this.group.position.z;
    this.stepState.movedDistance = movedDistance;
    this.stepState.speed = speed;
    this.stepState.isMoving = this.isMoving;
    this.stepState.isSprinting = this.isSprinting;
    return this.stepState;
  }

  /**
   * Hides the detailed body and stops its shadow work for distant avatars while
   * keeping the nameplate visible. This is the main saving when a Royale room
   * holds several players spread across a large maze.
   */
  private applyDistanceLod(distance: number): void {
    const bodyVisible = distance <= 60;
    if (bodyVisible !== this.bodyLodVisible) {
      this.bodyLodVisible = bodyVisible;
      this.bodyGroup.visible = bodyVisible;
      if (this.shadowDiscRef && !this.isGhost) {
        this.shadowDiscRef.visible = bodyVisible;
      }
    }

    if (this.isGhost) return;
    const castShadow = bodyVisible && distance <= 34;
    if (castShadow !== this.avatarCastShadow) {
      this.avatarCastShadow = castShadow;
      this.group.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj !== this.shadowDiscRef) {
          obj.castShadow = castShadow;
        }
      });
    }
  }

  private isInside(obj: THREE.Object3D, ancestor: THREE.Object3D): boolean {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (cur === ancestor) return true;
      cur = cur.parent;
    }
    return false;
  }

  /** Swaps the default explorer model for one of the original characters. The lantern stays in hand. */
  private applySkin(id: CharacterId): void {
    const skin = buildCharacterSkin(id, this.playerHexColor);
    if (!skin) return; // 'explorer' keeps the original model

    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh && o !== this.shadowDiscRef && !this.isInside(o, this.lanternPivot)) {
        o.visible = false;
      }
    });
    const add = (target: THREE.Object3D, parts: THREE.Object3D[]) => parts.forEach((p) => target.add(p));
    add(this.torsoGroup, skin.torso);
    add(this.headGroup, skin.head);
    this.headGroup.scale.setScalar(skin.headScale);
    add(this.leftArmPivot, skin.leftUpperArm);
    add(this.leftForearmPivot, skin.leftForearm);
    add(this.rightArmPivot, skin.rightUpperArm);
    add(this.rightForearmPivot, skin.rightForearm);
    add(this.leftLegPivot, skin.leftThigh);
    add(this.leftShinPivot, skin.leftShin);
    add(this.rightLegPivot, skin.rightThigh);
    add(this.rightShinPivot, skin.rightShin);
    this.geometries.push(...skin.geometries);
    this.materials.push(...skin.materials);
    this.skinAnimate = skin.animate ?? null;
  }

  /** Plays a short emote (wave, cheer or dance). Walking cancels it. */
  playEmote(kind: EmoteKind): void {
    this.emoteKind = kind;
    this.emoteStartedAt = performance.now();
  }

  private applyEmotePose(): void {
    if (!this.emoteKind) return;
    const t = (performance.now() - this.emoteStartedAt) / 1000;
    if (this.isMoving || t > 2.8) {
      this.emoteKind = null;
      this.bodyGroup.position.y = 0;
      // Clear sideways emote rotations so a cancelled wave/cheer does not leave
      // an arm stuck out until the avatar idles.
      this.leftArmPivot.rotation.z = 0;
      this.rightArmPivot.rotation.z = 0;
      return;
    }
    const fade = Math.min(1, t / 0.2) * Math.min(1, (2.8 - t) / 0.3);
    switch (this.emoteKind) {
      case 'wave':
        this.leftArmPivot.rotation.x = 0;
        this.leftArmPivot.rotation.z = (2.4 + Math.sin(t * 10) * 0.35) * fade;
        break;
      case 'cheer':
        this.leftArmPivot.rotation.z = 2.7 * fade;
        this.rightArmPivot.rotation.z = -2.7 * fade;
        this.bodyGroup.position.y = Math.abs(Math.sin(t * 8)) * 0.14 * fade;
        break;
      case 'dance':
        this.torsoGroup.rotation.y = Math.sin(t * 6) * 0.55 * fade;
        this.leftArmPivot.rotation.x = Math.sin(t * 6) * 1.0 * fade;
        this.rightArmPivot.rotation.x = -Math.sin(t * 6) * 0.9 * fade;
        this.bodyGroup.position.y = Math.abs(Math.sin(t * 6)) * 0.07 * fade;
        break;
    }
  }

  setLanternTint(hex: string, spotHex: string, pulseMul = 1): void {
    this.lanternEmissiveTarget.set(hex);
    this.lanternCoreColorTarget.set(spotHex);
    this.lanternPulseMul = pulseMul;
  }

  dispose(): void {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
    this.textures.forEach((t) => t.dispose());
    this.nameTexture?.dispose();
  }
}
