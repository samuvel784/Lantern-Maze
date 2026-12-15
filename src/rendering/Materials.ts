import * as THREE from 'three';
import type { GraphicsQuality, MaterialThemeId, MazeDefinition } from '../../shared/types.ts';

export interface LabyrinthMaterials {
  wallStone: THREE.MeshStandardMaterial;
  pilasterStone: THREE.MeshStandardMaterial;
  floorStone: THREE.MeshStandardMaterial;
  ceilingStone: THREE.MeshStandardMaterial;
  trimAccent: THREE.MeshStandardMaterial;
  darkIron: THREE.MeshStandardMaterial;
  torchEmber: THREE.MeshBasicMaterial;
  exitCrystal: THREE.MeshStandardMaterial;
  exitBeam: THREE.MeshBasicMaterial;
  setWetness: (wet: boolean) => void;
  dispose: () => void;
}

interface ThemeStyleSpec {
  baseRgb: [number, number, number];
  mortarRgb: [number, number, number];
  accentRgb: [number, number, number];
  emissiveHex?: number;
  emissiveIntensity?: number;
  roughness: number;
  metalness: number;
  bumpScale: number;
  pattern:
    | 'blocks'
    | 'strata'
    | 'cracked'
    | 'panels'
    | 'planks'
    | 'bark'
    | 'foliage'
    | 'ice'
    | 'wet';
}

const THEME_SPECS: Record<MaterialThemeId, ThemeStyleSpec> = {
  limestone: {
    baseRgb: [132, 124, 108],
    mortarRgb: [62, 58, 50],
    accentRgb: [204, 188, 156],
    roughness: 0.86,
    metalness: 0.05,
    bumpScale: 0.048,
    pattern: 'blocks',
  },
  sandstone: {
    baseRgb: [176, 134, 84],
    mortarRgb: [110, 79, 45],
    accentRgb: [224, 186, 128],
    roughness: 0.9,
    metalness: 0.04,
    bumpScale: 0.045,
    pattern: 'strata',
  },
  basalt: {
    baseRgb: [54, 50, 52],
    mortarRgb: [26, 20, 22],
    accentRgb: [232, 92, 40],
    emissiveHex: 0x3b1208,
    emissiveIntensity: 0.4,
    roughness: 0.88,
    metalness: 0.14,
    bumpScale: 0.06,
    pattern: 'cracked',
  },
  obsidian: {
    baseRgb: [32, 34, 44],
    mortarRgb: [14, 15, 22],
    accentRgb: [195, 148, 58],
    roughness: 0.42,
    metalness: 0.35,
    bumpScale: 0.04,
    pattern: 'blocks',
  },
  concrete: {
    baseRgb: [106, 112, 118],
    mortarRgb: [58, 63, 68],
    accentRgb: [152, 160, 166],
    roughness: 0.91,
    metalness: 0.06,
    bumpScale: 0.042,
    pattern: 'cracked',
  },
  steel: {
    baseRgb: [92, 102, 114],
    mortarRgb: [40, 46, 54],
    accentRgb: [184, 198, 212],
    roughness: 0.44,
    metalness: 0.78,
    bumpScale: 0.035,
    pattern: 'panels',
  },
  rusted_steel: {
    baseRgb: [104, 68, 50],
    mortarRgb: [46, 30, 24],
    accentRgb: [164, 96, 56],
    roughness: 0.72,
    metalness: 0.56,
    bumpScale: 0.05,
    pattern: 'panels',
  },
  wood: {
    baseRgb: [112, 76, 46],
    mortarRgb: [52, 33, 18],
    accentRgb: [152, 108, 68],
    roughness: 0.84,
    metalness: 0.04,
    bumpScale: 0.045,
    pattern: 'planks',
  },
  tree_bark: {
    baseRgb: [72, 54, 40],
    mortarRgb: [32, 24, 18],
    accentRgb: [86, 112, 68],
    roughness: 0.94,
    metalness: 0.02,
    bumpScale: 0.065,
    pattern: 'bark',
  },
  hedge_foliage: {
    baseRgb: [48, 84, 46],
    mortarRgb: [22, 44, 24],
    accentRgb: [96, 144, 72],
    roughness: 0.92,
    metalness: 0.02,
    bumpScale: 0.07,
    pattern: 'foliage',
  },
  ice: {
    baseRgb: [148, 206, 236],
    mortarRgb: [78, 136, 178],
    accentRgb: [225, 246, 255],
    emissiveHex: 0x163d54,
    emissiveIntensity: 0.35,
    roughness: 0.2,
    metalness: 0.12,
    bumpScale: 0.036,
    pattern: 'ice',
  },
  wet_stone: {
    baseRgb: [66, 82, 84],
    mortarRgb: [28, 38, 40],
    accentRgb: [112, 152, 142],
    roughness: 0.32,
    metalness: 0.16,
    bumpScale: 0.046,
    pattern: 'wet',
  },
  futuristic_metal: {
    baseRgb: [64, 76, 94],
    mortarRgb: [26, 33, 44],
    accentRgb: [68, 198, 255],
    emissiveHex: 0x0e3a56,
    emissiveIntensity: 0.45,
    roughness: 0.34,
    metalness: 0.82,
    bumpScale: 0.03,
    pattern: 'panels',
  },
};

function createThemeTexturePair(
  theme: MaterialThemeId,
  size: number,
  anisotropy: number,
  repeatsX: number,
  repeatsY: number,
  isFloor: boolean,
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const spec = THEME_SPECS[theme];
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  let seed = 1777 + theme.split('').reduce((acc, ch) => acc + ch.charCodeAt(0) * 19, 0) + (isFloor ? 97 : 0);
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const [br, bg, bb] = spec.baseRgb;
  const [mr, mg, mb] = spec.mortarRgb;
  const [ar, ag, ab] = spec.accentRgb;

  cCtx.fillStyle = `rgb(${mr}, ${mg}, ${mb})`;
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#2a2a2a';
  bCtx.fillRect(0, 0, size, size);

  if (spec.pattern === 'blocks' || spec.pattern === 'wet') {
    const rows = isFloor ? 4 : 6;
    const cols = isFloor ? 4 : 4;
    const rowH = size / rows;
    const colW = size / cols;
    for (let r = 0; r < rows; r++) {
      const offset = isFloor ? 0 : (r % 2) * (colW * 0.5);
      for (let c = -1; c <= cols; c++) {
        const x = c * colW + offset + 3;
        const y = r * rowH + 3;
        const w = colW - 6;
        const h = rowH - 6;
        const delta = Math.floor((rand() - 0.5) * 24);
        cCtx.fillStyle = `rgb(${clampByte(br + delta)}, ${clampByte(bg + delta)}, ${clampByte(bb + delta)})`;
        cCtx.fillRect(x, y, w, h);

        cCtx.fillStyle = `rgba(${ar}, ${ag}, ${ab}, 0.14)`;
        cCtx.fillRect(x, y, w, Math.max(2, Math.floor(size * 0.008)));

        const bVal = 148 + Math.floor(rand() * 72);
        bCtx.fillStyle = `rgb(${bVal}, ${bVal}, ${bVal})`;
        bCtx.fillRect(x, y, w, h);
      }
    }
    if (spec.pattern === 'wet') {
      for (let i = 0; i < 14; i++) {
        const px = rand() * size;
        const py = rand() * size;
        const rad = size * (0.06 + rand() * 0.12);
        cCtx.fillStyle = 'rgba(20, 44, 48, 0.25)';
        cCtx.beginPath();
        cCtx.arc(px, py, rad, 0, Math.PI * 2);
        cCtx.fill();
      }
    }
  } else if (spec.pattern === 'strata') {
    const bands = 14;
    const bandH = size / bands;
    for (let i = 0; i < bands; i++) {
      const d = Math.floor((rand() - 0.5) * 28);
      cCtx.fillStyle = `rgb(${clampByte(br + d)}, ${clampByte(bg + d * 0.8)}, ${clampByte(bb + d * 0.5)})`;
      cCtx.fillRect(0, i * bandH, size, bandH + 1);
      const bVal = 145 + Math.floor(rand() * 75);
      bCtx.fillStyle = `rgb(${bVal}, ${bVal}, ${bVal})`;
      bCtx.fillRect(0, i * bandH + 1, size, bandH - 2);
    }
  } else if (spec.pattern === 'panels') {
    const cells = 2;
    const step = size / cells;
    for (let gy = 0; gy < cells; gy++) {
      for (let gx = 0; gx < cells; gx++) {
        const x = gx * step + 4;
        const y = gy * step + 4;
        const w = step - 8;
        const h = step - 8;
        const d = Math.floor((rand() - 0.5) * 18);
        cCtx.fillStyle = `rgb(${clampByte(br + d)}, ${clampByte(bg + d)}, ${clampByte(bb + d)})`;
        cCtx.fillRect(x, y, w, h);

        // Panel bevel & rivets/emissive trim
        cCtx.strokeStyle = `rgba(${ar}, ${ag}, ${ab}, ${theme === 'futuristic_metal' ? 0.55 : 0.25})`;
        cCtx.lineWidth = Math.max(2, Math.floor(size * 0.01));
        cCtx.strokeRect(x + 6, y + 6, w - 12, h - 12);

        const rSize = Math.max(3, Math.floor(size * 0.02));
        cCtx.fillStyle = `rgb(${ar}, ${ag}, ${ab})`;
        for (const [rx, ry] of [
          [x + 12, y + 12],
          [x + w - 12 - rSize, y + 12],
          [x + 12, y + h - 12 - rSize],
          [x + w - 12 - rSize, y + h - 12 - rSize],
        ]) {
          cCtx.fillRect(rx, ry, rSize, rSize);
        }

        const bVal = 170 + Math.floor(rand() * 40);
        bCtx.fillStyle = `rgb(${bVal}, ${bVal}, ${bVal})`;
        bCtx.fillRect(x, y, w, h);
      }
    }
  } else if (spec.pattern === 'planks') {
    const planks = 6;
    const pH = size / planks;
    for (let i = 0; i < planks; i++) {
      const y = i * pH + 2;
      const d = Math.floor((rand() - 0.5) * 26);
      cCtx.fillStyle = `rgb(${clampByte(br + d)}, ${clampByte(bg + d * 0.8)}, ${clampByte(bb + d * 0.6)})`;
      cCtx.fillRect(0, y, size, pH - 4);
      // Grain lines
      cCtx.fillStyle = `rgba(${mr}, ${mg}, ${mb}, 0.28)`;
      for (let g = 0; g < 5; g++) {
        cCtx.fillRect(0, y + 4 + rand() * (pH - 10), size, 2);
      }
      bCtx.fillStyle = `rgb(${160 + Math.floor(rand() * 55)}, ${160 + Math.floor(rand() * 55)}, ${160 + Math.floor(rand() * 55)})`;
      bCtx.fillRect(0, y, size, pH - 4);
    }
  } else if (spec.pattern === 'bark') {
    const strips = 16;
    const sW = size / strips;
    for (let i = 0; i < strips; i++) {
      const d = Math.floor((rand() - 0.5) * 26);
      cCtx.fillStyle = `rgb(${clampByte(br + d)}, ${clampByte(bg + d)}, ${clampByte(bb + d)})`;
      cCtx.fillRect(i * sW + 1, 0, sW - 2, size);
      const bVal = 110 + Math.floor(rand() * 120);
      bCtx.fillStyle = `rgb(${bVal}, ${bVal}, ${bVal})`;
      bCtx.fillRect(i * sW + 2, 0, sW - 4, size);
    }
    // Moss patches
    for (let i = 0; i < 18; i++) {
      cCtx.fillStyle = `rgba(${ar}, ${ag}, ${ab}, 0.35)`;
      cCtx.fillRect(rand() * size, rand() * size, size * 0.08, size * 0.14);
    }
  } else if (spec.pattern === 'foliage') {
    cCtx.fillStyle = `rgb(${br}, ${bg}, ${bb})`;
    cCtx.fillRect(0, 0, size, size);
    for (let i = 0; i < 420; i++) {
      const lx = rand() * size;
      const ly = rand() * size;
      const lr = size * (0.018 + rand() * 0.036);
      const pick = rand();
      cCtx.fillStyle =
        pick > 0.65
          ? `rgba(${ar}, ${ag}, ${ab}, 0.72)`
          : pick > 0.3
            ? `rgba(${br}, ${bg}, ${bb}, 0.85)`
            : `rgba(${mr}, ${mg}, ${mb}, 0.85)`;
      cCtx.beginPath();
      cCtx.arc(lx, ly, lr, 0, Math.PI * 2);
      cCtx.fill();

      const bVal = 90 + Math.floor(rand() * 150);
      bCtx.fillStyle = `rgb(${bVal}, ${bVal}, ${bVal})`;
      bCtx.beginPath();
      bCtx.arc(lx, ly, lr, 0, Math.PI * 2);
      bCtx.fill();
    }
  } else if (spec.pattern === 'ice') {
    cCtx.fillStyle = `rgb(${br}, ${bg}, ${bb})`;
    cCtx.fillRect(0, 0, size, size);
    for (let i = 0; i < 28; i++) {
      const x1 = rand() * size;
      const y1 = rand() * size;
      const x2 = x1 + (rand() - 0.5) * size * 0.55;
      const y2 = y1 + (rand() - 0.5) * size * 0.55;
      cCtx.strokeStyle = rand() > 0.4 ? `rgba(${ar}, ${ag}, ${ab}, 0.55)` : `rgba(${mr}, ${mg}, ${mb}, 0.45)`;
      cCtx.lineWidth = 2 + rand() * 3;
      cCtx.beginPath();
      cCtx.moveTo(x1, y1);
      cCtx.lineTo(x2, y2);
      cCtx.stroke();

      bCtx.strokeStyle = '#e5e5e5';
      bCtx.lineWidth = 2;
      bCtx.beginPath();
      bCtx.moveTo(x1, y1);
      bCtx.lineTo(x2, y2);
      bCtx.stroke();
    }
  } else {
    // 'cracked' concrete / basalt
    cCtx.fillStyle = `rgb(${br}, ${bg}, ${bb})`;
    cCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#a0a0a0';
    bCtx.fillRect(0, 0, size, size);
    for (let i = 0; i < 24; i++) {
      let cx = rand() * size;
      let cy = rand() * size;
      const isEmber = theme === 'basalt' && i % 3 === 0;
      cCtx.strokeStyle = isEmber ? `rgba(${ar}, ${ag}, ${ab}, 0.7)` : `rgba(${mr}, ${mg}, ${mb}, 0.72)`;
      cCtx.lineWidth = isEmber ? 2.4 : 1.6;
      cCtx.beginPath();
      cCtx.moveTo(cx, cy);
      bCtx.strokeStyle = '#303030';
      bCtx.lineWidth = 2;
      bCtx.beginPath();
      bCtx.moveTo(cx, cy);
      for (let seg = 0; seg < 4; seg++) {
        cx += (rand() - 0.5) * size * 0.24;
        cy += (rand() - 0.5) * size * 0.24;
        cCtx.lineTo(cx, cy);
        bCtx.lineTo(cx, cy);
      }
      cCtx.stroke();
      bCtx.stroke();
    }
  }

  // Fine surface grain across all materials so walls never feel plastic/flat
  const grainCount = Math.floor(size * 2.5);
  for (let i = 0; i < grainCount; i++) {
    const px = Math.floor(rand() * size);
    const py = Math.floor(rand() * size);
    const alpha = 0.04 + rand() * 0.06;
    cCtx.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
    cCtx.fillRect(px, py, 2, 2);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeatsX, repeatsY);
  map.anisotropy = anisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(repeatsX, repeatsY);
  bumpMap.anisotropy = anisotropy;

  return { map, bumpMap };
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function createLabyrinthMaterials(
  renderer: THREE.WebGLRenderer,
  maze: MazeDefinition,
  quality: GraphicsQuality = 'medium',
): LabyrinthMaterials {
  // Low tier: simple diffuse-only surfaces (no PBR specular or bump maps). Much cheaper per pixel on phones.
  const lowEnd = quality === 'low';
  const surface = (params: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial => {
    if (!lowEnd) return new THREE.MeshStandardMaterial(params);
    const keep: Record<string, unknown> = {};
    for (const key of ['map', 'color', 'emissive', 'emissiveIntensity', 'transparent', 'opacity', 'side', 'depthWrite'] as const) {
      if (params[key] !== undefined) keep[key] = params[key];
    }
    return new THREE.MeshLambertMaterial(keep) as unknown as THREE.MeshStandardMaterial;
  };

  const maxAniso = quality === 'low' ? 1 : Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const texSize = quality === 'low' ? 256 : 512;
  const mazeGridSpan = Math.max(maze.width, maze.height);

  const wallSpec = THEME_SPECS[maze.materialTheme];
  const floorSpec = THEME_SPECS[maze.floorTheme];
  const ceilSpec = THEME_SPECS[maze.ceilingTheme];

  const wallTex = createThemeTexturePair(maze.materialTheme, texSize, maxAniso, 1, 1, false);
  const floorTex = createThemeTexturePair(
    maze.floorTheme,
    texSize,
    maxAniso,
    mazeGridSpan,
    mazeGridSpan,
    true,
  );
  const ceilTex = createThemeTexturePair(
    maze.ceilingTheme,
    texSize,
    maxAniso,
    Math.max(4, Math.floor(mazeGridSpan * 0.65)),
    Math.max(4, Math.floor(mazeGridSpan * 0.65)),
    true,
  );

  const wallStone = surface({
    map: wallTex.map,
    bumpMap: wallTex.bumpMap,
    bumpScale: wallSpec.bumpScale,
    roughness: wallSpec.roughness,
    metalness: wallSpec.metalness,
    ...(wallSpec.emissiveHex
      ? {
          emissive: wallSpec.emissiveHex,
          emissiveIntensity: wallSpec.emissiveIntensity ?? 0.3,
        }
      : {}),
  });

  const pilasterStone = surface({
    color: new THREE.Color(
      `rgb(${wallSpec.mortarRgb[0]}, ${wallSpec.mortarRgb[1]}, ${wallSpec.mortarRgb[2]})`,
    ).lerp(new THREE.Color(0x555555), 0.35),
    bumpMap: wallTex.bumpMap,
    bumpScale: wallSpec.bumpScale * 0.7,
    roughness: Math.max(0.28, wallSpec.roughness - 0.08),
    metalness: Math.min(0.9, wallSpec.metalness + 0.1),
  });

  const floorStone = surface({
    map: floorTex.map,
    bumpMap: floorTex.bumpMap,
    bumpScale: floorSpec.bumpScale * 0.85,
    roughness: floorSpec.roughness,
    metalness: floorSpec.metalness,
  });

  const ceilingStone = surface({
    map: ceilTex.map,
    bumpMap: ceilTex.bumpMap,
    bumpScale: ceilSpec.bumpScale * 0.6,
    roughness: Math.min(0.96, ceilSpec.roughness + 0.08),
    metalness: ceilSpec.metalness,
  });

  const trimAccent = surface({
    color: new THREE.Color(maze.environment.accentColor),
    roughness: maze.materialTheme === 'hedge_foliage' ? 0.82 : 0.34,
    metalness:
      maze.materialTheme === 'hedge_foliage' || maze.materialTheme === 'wood' ? 0.12 : 0.78,
    ...(maze.lightingProfile.emissiveIntensity > 0.85
      ? {
          emissive: new THREE.Color(maze.lightingProfile.emissiveAccentColor),
          emissiveIntensity: 0.28,
        }
      : {}),
  });

  const darkIron = surface({
    color: 0x262a33,
    roughness: 0.54,
    metalness: 0.76,
  });

  const torchEmber = new THREE.MeshBasicMaterial({
    color: new THREE.Color(maze.environment.torchColor),
  });

  const exitCrystal = surface({
    color: new THREE.Color(maze.environment.exitColor),
    emissive: new THREE.Color(maze.environment.exitColor),
    emissiveIntensity: 1.35,
    roughness: 0.18,
    metalness: 0.38,
  });

  const exitBeam = new THREE.MeshBasicMaterial({
    color: new THREE.Color(maze.environment.exitColor),
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const baseFloorRoughness = floorSpec.roughness;
  const baseWallRoughness = wallSpec.roughness;

  return {
    wallStone,
    pilasterStone,
    floorStone,
    ceilingStone,
    trimAccent,
    darkIron,
    torchEmber,
    exitCrystal,
    exitBeam,
    setWetness: (wet: boolean) => {
      floorStone.roughness = wet ? Math.min(baseFloorRoughness, 0.24) : baseFloorRoughness;
      wallStone.roughness = wet ? Math.max(0.28, baseWallRoughness - 0.16) : baseWallRoughness;
    },
    dispose: () => {
      wallTex.map.dispose();
      wallTex.bumpMap.dispose();
      floorTex.map.dispose();
      floorTex.bumpMap.dispose();
      ceilTex.map.dispose();
      ceilTex.bumpMap.dispose();
      wallStone.dispose();
      pilasterStone.dispose();
      floorStone.dispose();
      ceilingStone.dispose();
      trimAccent.dispose();
      darkIron.dispose();
      torchEmber.dispose();
      exitCrystal.dispose();
      exitBeam.dispose();
    },
  };
}
