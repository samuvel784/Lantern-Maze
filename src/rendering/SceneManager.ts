import * as THREE from 'three';
import type {
  GraphicsQuality,
  MazeDefinition,
  TimeOfDayPreset,
  WeatherOverride,
  WeatherType,
} from '../../shared/types.ts';
import { GRAPHICS_PRESETS } from '../game/GameConfig.ts';

export function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

interface TimeOfDayTuning {
  zenith: string;
  horizon: string;
  sunDir: [number, number, number];
  sunColor: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  ambientBoost: number;
  starVisibility: number;
}

const TOD_TUNINGS: Record<Exclude<TimeOfDayPreset, 'preset' | 'random'>, TimeOfDayTuning> = {
  dawn: {
    zenith: '#1e2c48',
    horizon: '#df8a68',
    sunDir: [28, 12, 16],
    sunColor: '#ffb578',
    sunIntensity: 0.85,
    hemiSky: '#f4b08e',
    hemiGround: '#3d332d',
    ambientBoost: 0.92,
    starVisibility: 0.35,
  },
  morning: {
    zenith: '#386ea8',
    horizon: '#b8d7f0',
    sunDir: [22, 26, 18],
    sunColor: '#fff1d6',
    sunIntensity: 1.15,
    hemiSky: '#cfe5fa',
    hemiGround: '#544a3c',
    ambientBoost: 1.12,
    starVisibility: 0.0,
  },
  midday: {
    zenith: '#2560a8',
    horizon: '#c5e2f8',
    sunDir: [6, 42, 10],
    sunColor: '#fff8ec',
    sunIntensity: 1.28,
    hemiSky: '#dff0ff',
    hemiGround: '#5e5546',
    ambientBoost: 1.2,
    starVisibility: 0.0,
  },
  afternoon: {
    zenith: '#2f5b92',
    horizon: '#e4c99e',
    sunDir: [-24, 22, 14],
    sunColor: '#ffe0ab',
    sunIntensity: 1.05,
    hemiSky: '#e8d7bd',
    hemiGround: '#4d4133',
    ambientBoost: 1.04,
    starVisibility: 0.0,
  },
  sunset: {
    zenith: '#1d1e3b',
    horizon: '#e06c48',
    sunDir: [-32, 9, -12],
    sunColor: '#ff874d',
    sunIntensity: 0.88,
    hemiSky: '#e88b68',
    hemiGround: '#352625',
    ambientBoost: 0.86,
    starVisibility: 0.4,
  },
  night: {
    zenith: '#060a14',
    horizon: '#162238',
    sunDir: [-14, 28, -18],
    sunColor: '#a6c4f0',
    sunIntensity: 0.42,
    hemiSky: '#5874a0',
    hemiGround: '#1a1b22',
    ambientBoost: 0.62,
    starVisibility: 1.0,
  },
};

export class SceneManager {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly isSoftwareGl: boolean;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private shadowLight: THREE.PointLight | null = null;
  private skyDome: THREE.Mesh;
  private skyMaterial: THREE.ShaderMaterial;
  private quality: GraphicsQuality = 'medium';
  private resolutionScale = 1.0;
  private dynamicScale = 1.0;
  private shadowsAllowed = true;
  private dynamicShadowsAllowed = true;
  private baseFov = 72;
  private baseFogDensity = 0.028;
  private baseAmbientIntensity = 0.48;
  private baseKeyIntensity = 0.65;
  private fogMultiplier = 1;
  private ambientMultiplier = 1;
  private lanternOnlyLighting = false;
  private activeWeather: WeatherType = 'clear';
  private stormFlashIntensity = 0;
  private nextStormFlashIn = 6;
  private readonly isCoarsePointer: boolean;
  private lastCanvasWidth = 0;
  private lastCanvasHeight = 0;
  private lastPixelRatio = 0;
  private lastProjectionFov = 0;
  private lastProjectionAspect = 0;
  private readonly baseHemiSky = new THREE.Color('#9eb4cc');
  private readonly baseHemiGround = new THREE.Color('#3a332b');
  private readonly lanternAmbientTarget = new THREE.Color('#f5b873');
  private readonly lanternAmbientCurrent = new THREE.Color('#f5b873');
  private readonly workHemiSky = new THREE.Color();
  private readonly workHemiGround = new THREE.Color();
  private lanternTintTargetMix = 0;
  private lanternTintCurrentMix = 0;
  private lanternPulseFactor = 1;

  constructor(container: HTMLElement, quality: GraphicsQuality) {
    this.isSoftwareGl = detectSoftwareWebGL();
    this.quality = quality;
    this.isCoarsePointer =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(pointer: coarse)').matches);

    const width = Math.max(1, Math.floor(container.clientWidth || window.innerWidth));
    const height = Math.max(1, Math.floor(container.clientHeight || window.innerHeight));

    this.renderer = new THREE.WebGLRenderer({
      antialias:
        !this.isSoftwareGl &&
        quality !== 'low' &&
        !(window.matchMedia?.('(pointer: coarse)').matches ?? false),
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    // Keep the browser from scrolling / pull-to-refreshing the 3D view on phones.
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.setSize(width, height, false);
    this.lastCanvasWidth = width;
    this.lastCanvasHeight = height;
    this.lastPixelRatio = this.renderer.getPixelRatio();
    // PCFSoftShadowMap was removed in three r187 (it logs a deprecation warning).
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0c0e13');
    this.scene.fog = new THREE.FogExp2('#0c0e13', 0.028);

    // Open-air procedural sky dome (strictly open-air, never a ceiling)
    this.skyMaterial = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenith: { value: new THREE.Color('#131b2b') },
        uHorizon: { value: new THREE.Color('#273347') },
        uSunDir: { value: new THREE.Vector3(0.4, 0.6, 0.3).normalize() },
        uSunColor: { value: new THREE.Color('#ffe0ad') },
        uStars: { value: 0.45 },
        uFlash: { value: 0.0 },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uStars;
        uniform float uFlash;
        varying vec3 vWorldDir;

        float hash31(vec3 p) {
          p = fract(p * vec3(443.897, 441.423, 437.195));
          p += dot(p, p.yzx + 19.19);
          return fract((p.x + p.y) * p.z);
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y * 0.9 + 0.12, 0.0, 1.0);
          vec3 sky = mix(uHorizon, uZenith, pow(h, 0.68));

          float sunDot = max(0.0, dot(dir, normalize(uSunDir)));
          sky += uSunColor * (pow(sunDot, 14.0) * 0.28 + pow(sunDot, 220.0) * 0.95);

          if (uStars > 0.02 && dir.y > 0.05) {
            vec3 cell = floor(dir * 165.0);
            float n = hash31(cell);
            if (n > 0.992) {
              float tw = (n - 0.992) / 0.008;
              sky += vec3(0.85, 0.92, 1.0) * tw * uStars * smoothstep(0.05, 0.35, dir.y);
            }
          }

          sky += vec3(0.75, 0.85, 1.0) * uFlash * 0.55;
          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(118, 24, 16), this.skyMaterial);
    this.skyDome.frustumCulled = false;
    this.skyDome.renderOrder = -100;
    this.scene.add(this.skyDome);

    // Lightweight procedural environment cubemap without dynamic addons dependency bloat
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x202632);
    const envLight1 = new THREE.DirectionalLight(0xffe0ad, 2.0);
    envLight1.position.set(1, 2, 1);
    const envLight2 = new THREE.DirectionalLight(0x88b4e6, 1.2);
    envLight2.position.set(-1, -1, -1);
    envScene.add(envLight1, envLight2);
    this.envRenderTarget = pmrem.fromScene(envScene, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(72, width / height, 0.12, 140);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    this.hemiLight = new THREE.HemisphereLight(0x9eb4cc, 0x3a332b, 0.48);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xffddb0, 0.55);
    this.keyLight.position.set(18, 30, 14);
    this.keyLight.castShadow = false;
    this.scene.add(this.keyLight);

    this.applyQuality(quality);
  }

  registerShadowLight(light: THREE.PointLight): void {
    this.shadowLight = light;
    this.syncShadowLightSettings();
  }

  private syncShadowLightSettings(): void {
    const preset = GRAPHICS_PRESETS[this.quality];
    const shadows =
      !this.isSoftwareGl &&
      preset.shadowsEnabled &&
      this.shadowsAllowed &&
      this.dynamicShadowsAllowed;
    this.renderer.shadowMap.enabled = shadows;

    if (!this.shadowLight) return;
    this.shadowLight.castShadow = shadows;

    const shadowMapSize = this.isCoarsePointer
      ? Math.min(preset.shadowMapSize, 256)
      : preset.shadowMapSize;
    if (
      this.shadowLight.shadow.mapSize.width !== shadowMapSize ||
      this.shadowLight.shadow.mapSize.height !== shadowMapSize
    ) {
      this.shadowLight.shadow.mapSize.set(shadowMapSize, shadowMapSize);
      if (this.shadowLight.shadow.map) {
        this.shadowLight.shadow.map.dispose();
        this.shadowLight.shadow.map = null;
      }
    }
  }

  applyEnvironment(
    maze: MazeDefinition,
    timeOfDay: TimeOfDayPreset = 'preset',
    weatherOverride: WeatherOverride = 'preset',
  ): void {
    const env = maze.environment;
    const lp = maze.lightingProfile;
    const preset = GRAPHICS_PRESETS[this.quality];
    const effectiveWeather: WeatherType =
      weatherOverride === 'preset' || weatherOverride === 'random'
        ? maze.weather
        : weatherOverride;
    this.activeWeather = effectiveWeather;

    let fogColor = env.fogColor;
    let skyZenith = env.skyColor || env.fogColor;
    let skyHorizon = env.fogColor;
    let hemiSky = lp.hemisphereSkyColor;
    let hemiGround = lp.hemisphereGroundColor;
    let sunColor = lp.directionalColor;
    let sunIntensity = lp.directionalIntensity;
    let ambientBase = Math.max(0.32, env.ambientIntensity * 0.92);
    let stars = 0.35;

    if (timeOfDay !== 'preset' && timeOfDay !== 'random') {
      const tod = TOD_TUNINGS[timeOfDay];
      skyZenith = tod.zenith;
      skyHorizon = tod.horizon;
      fogColor = tod.horizon;
      hemiSky = tod.hemiSky;
      hemiGround = tod.hemiGround;
      sunColor = tod.sunColor;
      sunIntensity = tod.sunIntensity;
      ambientBase = Math.max(0.28, env.ambientIntensity * tod.ambientBoost);
      stars = tod.starVisibility;
      this.keyLight.position.set(tod.sunDir[0], tod.sunDir[1], tod.sunDir[2]);
      this.skyMaterial.uniforms.uSunDir.value
        .set(tod.sunDir[0], tod.sunDir[1], tod.sunDir[2])
        .normalize();
    } else {
      this.keyLight.position.set(18, 30, 14);
      this.skyMaterial.uniforms.uSunDir.value.set(18, 30, 14).normalize();
    }

    // Weather atmospheric modulation
    let weatherFogMult = 1.0;
    if (effectiveWeather === 'light_mist') weatherFogMult = 1.25;
    else if (effectiveWeather === 'heavy_fog') weatherFogMult = 1.68;
    else if (effectiveWeather === 'rain') weatherFogMult = 1.18;
    else if (effectiveWeather === 'storm') {
      weatherFogMult = 1.32;
      sunIntensity *= 0.7;
    } else if (effectiveWeather === 'dust') {
      weatherFogMult = 1.35;
    } else if (effectiveWeather === 'snow') {
      weatherFogMult = 1.2;
    } else if (effectiveWeather === 'ash') {
      weatherFogMult = 1.28;
    }

    this.baseFogDensity = env.fogDensity * preset.fogMultiplier * weatherFogMult;
    this.baseAmbientIntensity = ambientBase;
    this.baseKeyIntensity = sunIntensity;
    this.fogMultiplier = 1;
    this.ambientMultiplier = 1;
    this.stormFlashIntensity = 0;

    this.scene.background = new THREE.Color(skyHorizon);
    this.scene.fog = new THREE.FogExp2(fogColor, this.baseFogDensity);

    this.skyMaterial.uniforms.uZenith.value.set(skyZenith);
    this.skyMaterial.uniforms.uHorizon.value.set(skyHorizon);
    this.skyMaterial.uniforms.uSunColor.value.set(sunColor);
    this.skyMaterial.uniforms.uStars.value = stars;

    this.baseHemiSky.set(hemiSky);
    this.baseHemiGround.set(hemiGround);
    this.syncHemisphereTint();
    this.hemiLight.intensity = this.lanternOnlyLighting ? 0 : this.baseAmbientIntensity;

    this.keyLight.color.set(sunColor);
    this.keyLight.intensity = this.lanternOnlyLighting ? 0 : this.baseKeyIntensity;
  }

  /**
   * Inside a maze run the player's lantern is the only light source: the
   * hemisphere, directional and environment fills are switched off.
   */
  setLanternOnlyLighting(enabled: boolean): void {
    if (this.lanternOnlyLighting === enabled) return;
    this.lanternOnlyLighting = enabled;
    this.scene.environmentIntensity = enabled ? 0 : 1;
    this.hemiLight.intensity = enabled ? 0 : this.baseAmbientIntensity;
    this.keyLight.intensity = enabled ? 0 : this.baseKeyIntensity;
  }

  private syncHemisphereTint(): void {
    if (this.lanternTintCurrentMix <= 0.001) {
      this.hemiLight.color.copy(this.baseHemiSky);
      this.hemiLight.groundColor.copy(this.baseHemiGround);
      return;
    }
    this.workHemiSky
      .copy(this.baseHemiSky)
      .lerp(this.lanternAmbientCurrent, this.lanternTintCurrentMix * 0.52);
    this.workHemiGround
      .copy(this.baseHemiGround)
      .lerp(this.lanternAmbientCurrent, this.lanternTintCurrentMix);
    this.hemiLight.color.copy(this.workHemiSky);
    this.hemiLight.groundColor.copy(this.workHemiGround);
  }

  setLanternAmbientTint(hex: string, strength: number, pulseFactor = 1): void {
    this.lanternAmbientTarget.set(hex);
    this.lanternTintTargetMix = THREE.MathUtils.clamp(strength, 0, 0.45);
    this.lanternPulseFactor = THREE.MathUtils.clamp(pulseFactor, 0.8, 1.2);
  }

  updateAtmosphere(dt: number, targetFogMult = 1, targetAmbientMult = 1): boolean {
    let thunderTriggered = false;
    this.fogMultiplier = THREE.MathUtils.damp(this.fogMultiplier, targetFogMult, 3.2, dt);
    this.ambientMultiplier = THREE.MathUtils.damp(this.ambientMultiplier, targetAmbientMult, 3.2, dt);
    this.lanternTintCurrentMix = THREE.MathUtils.damp(
      this.lanternTintCurrentMix,
      this.lanternTintTargetMix,
      6.5,
      dt,
    );
    this.lanternAmbientCurrent.lerp(this.lanternAmbientTarget, 1 - Math.exp(-7.5 * dt));
    this.syncHemisphereTint();

    if (this.activeWeather === 'storm') {
      this.nextStormFlashIn -= dt;
      if (this.nextStormFlashIn <= 0) {
        this.stormFlashIntensity = 1.15;
        this.nextStormFlashIn = 6.5 + Math.random() * 9.5;
        thunderTriggered = true;
      }
      this.stormFlashIntensity = Math.max(0, this.stormFlashIntensity - dt * 2.8);
    } else {
      this.stormFlashIntensity = 0;
    }

    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.density = this.baseFogDensity * this.fogMultiplier;
    }
    const ambientPulseGain =
      1 + (this.lanternPulseFactor - 1) * 0.28 * Math.min(1, this.lanternTintCurrentMix * 3.5);
    if (this.lanternOnlyLighting) {
      this.hemiLight.intensity = 0;
      this.keyLight.intensity = 0;
    } else {
      this.hemiLight.intensity =
        this.baseAmbientIntensity * this.ambientMultiplier * ambientPulseGain +
        this.stormFlashIntensity * 0.45;
      this.keyLight.intensity = this.baseKeyIntensity + this.stormFlashIntensity * 1.4;
    }
    this.skyMaterial.uniforms.uFlash.value = this.stormFlashIntensity;
    this.skyDome.position.copy(this.camera.position);

    return thunderTriggered;
  }

  setBaseFov(fovDeg: number): void {
    // Run once even when the value equals the initial 72: portrait screens need
    // the horizontal-FOV correction applied before the first frame.
    if (Math.abs(this.baseFov - fovDeg) <= 0.02 && this.lastProjectionFov > 0) return;
    this.baseFov = fovDeg;
    this.updateCameraProjection();
  }

  private updateCameraProjection(): void {
    const aspect = Math.max(0.35, this.camera.aspect || 1);
    let targetVerticalFov = this.baseFov;
    if (aspect < 1.0) {
      // Preserve comfortable horizontal FOV on narrow/portrait screens without distorting ultrawide
      const minHorizontalRad = THREE.MathUtils.degToRad(Math.max(this.baseFov + 4, 78));
      const computedVertRad = 2 * Math.atan(Math.tan(minHorizontalRad / 2) / aspect);
      targetVerticalFov = THREE.MathUtils.clamp(
        THREE.MathUtils.radToDeg(computedVertRad),
        this.baseFov,
        100,
      );
    }
    const fovChanged = Math.abs(targetVerticalFov - this.lastProjectionFov) > 0.05;
    const aspectChanged = Math.abs(aspect - this.lastProjectionAspect) > 0.001;
    if (!fovChanged && !aspectChanged) return;
    this.camera.fov = targetVerticalFov;
    this.lastProjectionFov = targetVerticalFov;
    this.lastProjectionAspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  private syncPixelRatioAndSize(): void {
    const preset = GRAPHICS_PRESETS[this.quality];
    const ratio = this.isSoftwareGl
      ? 1
      : Math.max(
          0.5,
          Math.min(window.devicePixelRatio || 1, preset.pixelRatioCap) *
            this.resolutionScale *
            this.dynamicScale,
        );
    if (Math.abs(ratio - this.lastPixelRatio) > 0.001) {
      this.renderer.setPixelRatio(ratio);
      this.lastPixelRatio = ratio;
    }
    const rawW = this.renderer.domElement.parentElement?.clientWidth || window.innerWidth;
    const rawH = this.renderer.domElement.parentElement?.clientHeight || window.innerHeight;
    const w = Math.max(1, Math.floor(rawW));
    const h = Math.max(1, Math.floor(rawH));
    if (w !== this.lastCanvasWidth || h !== this.lastCanvasHeight) {
      this.renderer.setSize(w, h, false);
      this.lastCanvasWidth = w;
      this.lastCanvasHeight = h;
      this.camera.aspect = w / h;
      this.updateCameraProjection();
    }
  }

  setDynamicPerformanceScale(scale: number, shadowsAllowed = true): void {
    const clamped = Math.max(0.6, Math.min(1.0, scale));
    const scaleChanged = Math.abs(this.dynamicScale - clamped) > 0.02;
    const shadowChanged = this.dynamicShadowsAllowed !== shadowsAllowed;
    if (!scaleChanged && !shadowChanged) return;
    this.dynamicScale = clamped;
    this.dynamicShadowsAllowed = shadowsAllowed;
    if (scaleChanged) {
      this.syncPixelRatioAndSize();
    }
    if (shadowChanged) {
      this.syncShadowLightSettings();
    }
  }

  applyQuality(
    quality: GraphicsQuality,
    resolutionScale = this.resolutionScale,
    shadowsAllowed = this.shadowsAllowed,
  ): void {
    this.quality = quality;
    this.resolutionScale = resolutionScale;
    this.shadowsAllowed = shadowsAllowed;
    this.syncPixelRatioAndSize();
    this.syncShadowLightSettings();
  }

  resize(width: number, height: number): boolean {
    const safeW = Math.max(1, Math.floor(width));
    const safeH = Math.max(1, Math.floor(height));
    if (safeW === this.lastCanvasWidth && safeH === this.lastCanvasHeight) {
      return false;
    }
    this.lastCanvasWidth = safeW;
    this.lastCanvasHeight = safeH;
    this.camera.aspect = safeW / safeH;
    this.updateCameraProjection();
    this.renderer.setSize(safeW, safeH, false);
    return true;
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.skyDome.geometry.dispose();
    this.skyMaterial.dispose();
    this.envRenderTarget?.dispose();
    this.shadowLight?.dispose();
    this.shadowLight = null;
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement) {
      this.renderer.domElement.parentElement.removeChild(this.renderer.domElement);
    }
  }
}

