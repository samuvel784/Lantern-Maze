import * as THREE from 'three';
import type { GraphicsQuality, WeatherType } from '../../shared/types.ts';

interface WeatherStyle {
  countHigh: number;
  countMed: number;
  countLow: number;
  color: number;
  size: number;
  opacity: number;
  fallSpeed: number;
  driftX: number;
  driftZ: number;
  swirl: number;
}

const WEATHER_STYLES: Record<WeatherType, WeatherStyle> = {
  clear: {
    countHigh: 80,
    countMed: 40,
    countLow: 0,
    color: 0xffe4b8,
    size: 0.08,
    opacity: 0.28,
    fallSpeed: -0.15,
    driftX: 0.18,
    driftZ: 0.12,
    swirl: 0.25,
  },
  light_mist: {
    countHigh: 180,
    countMed: 100,
    countLow: 0,
    color: 0xc5d6e6,
    size: 0.18,
    opacity: 0.22,
    fallSpeed: 0.08,
    driftX: 0.35,
    driftZ: 0.2,
    swirl: 0.35,
  },
  heavy_fog: {
    countHigh: 260,
    countMed: 140,
    countLow: 0,
    color: 0xaabccc,
    size: 0.24,
    opacity: 0.26,
    fallSpeed: 0.1,
    driftX: 0.42,
    driftZ: 0.25,
    swirl: 0.4,
  },
  rain: {
    countHigh: 720,
    countMed: 380,
    countLow: 110,
    color: 0xa9d4f5,
    size: 0.09,
    opacity: 0.56,
    fallSpeed: 13.5,
    driftX: 1.2,
    driftZ: 0.6,
    swirl: 0.05,
  },
  storm: {
    countHigh: 840,
    countMed: 440,
    countLow: 130,
    color: 0x99c4e6,
    size: 0.1,
    opacity: 0.64,
    fallSpeed: 16.5,
    driftX: 3.4,
    driftZ: 1.8,
    swirl: 0.15,
  },
  snow: {
    countHigh: 520,
    countMed: 280,
    countLow: 80,
    color: 0xeaf6ff,
    size: 0.13,
    opacity: 0.72,
    fallSpeed: 2.1,
    driftX: 0.7,
    driftZ: 0.45,
    swirl: 0.9,
  },
  dust: {
    countHigh: 320,
    countMed: 170,
    countLow: 50,
    color: 0xe8b878,
    size: 0.11,
    opacity: 0.46,
    fallSpeed: 0.35,
    driftX: 2.2,
    driftZ: 1.1,
    swirl: 0.85,
  },
  ash: {
    countHigh: 380,
    countMed: 210,
    countLow: 60,
    color: 0xff7c3d,
    size: 0.11,
    opacity: 0.62,
    fallSpeed: -0.85, // Rising glowing embers / ash
    driftX: 0.65,
    driftZ: 0.45,
    swirl: 1.05,
  },
};

function createSoftParticleTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.6)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 32);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class WeatherSystem {
  public readonly points: THREE.Points;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.PointsMaterial;
  private readonly texture: THREE.CanvasTexture;
  private positions: Float32Array;
  private phases: Float32Array;
  private activeCount = 0;
  private style: WeatherStyle;
  private weather: WeatherType;
  private readonly maxBufferCount = 900;
  private readonly boxHalfW = 14;
  private readonly boxHeight = 8;

  constructor(weather: WeatherType, quality: GraphicsQuality) {
    this.weather = weather;
    this.style = WEATHER_STYLES[weather];
    this.texture = createSoftParticleTexture();
    this.geometry = new THREE.BufferGeometry();
    this.material = new THREE.PointsMaterial({
      color: this.style.color,
      size: this.style.size,
      map: this.texture,
      transparent: true,
      opacity: this.style.opacity,
      depthWrite: false,
      blending: weather === 'ash' ? THREE.AdditiveBlending : THREE.NormalBlending,
    });

    this.positions = new Float32Array(this.maxBufferCount * 3);
    this.phases = new Float32Array(this.maxBufferCount);

    let seed = 4099;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < this.maxBufferCount; i++) {
      this.positions[i * 3] = (rand() * 2 - 1) * this.boxHalfW;
      this.positions[i * 3 + 1] = rand() * this.boxHeight;
      this.positions[i * 3 + 2] = (rand() * 2 - 1) * this.boxHalfW;
      this.phases[i] = rand() * Math.PI * 2;
    }

    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.applyQuality(quality);
  }

  setWeather(weather: WeatherType, quality: GraphicsQuality): void {
    if (this.weather === weather) {
      this.applyQuality(quality);
      return;
    }
    this.weather = weather;
    this.style = WEATHER_STYLES[weather];
    this.material.color.setHex(this.style.color);
    this.material.size = this.style.size;
    this.material.opacity = this.style.opacity;
    this.material.blending = weather === 'ash' ? THREE.AdditiveBlending : THREE.NormalBlending;
    this.material.needsUpdate = true;
    this.applyQuality(quality);
  }

  applyQuality(quality: GraphicsQuality): void {
    this.activeCount = Math.min(
      this.maxBufferCount,
      quality === 'high'
        ? this.style.countHigh
        : quality === 'medium'
          ? this.style.countMed
          : this.style.countLow,
    );
    this.geometry.setDrawRange(0, this.activeCount);
    this.points.visible = this.activeCount > 0;
  }

  update(dt: number, elapsedTime: number, centerX: number, centerZ: number): void {
    if (this.activeCount <= 0) return;

    const attr = this.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const span = this.boxHalfW * 2;
    const s = this.style;

    for (let i = 0; i < this.activeCount; i++) {
      const idx = i * 3;
      const phase = this.phases[i];

      let x = arr[idx] + (s.driftX + Math.sin(elapsedTime * 1.4 + phase) * s.swirl) * dt;
      let y = arr[idx + 1] - s.fallSpeed * dt;
      let z = arr[idx + 2] + (s.driftZ + Math.cos(elapsedTime * 1.1 + phase) * s.swirl) * dt;

      if (y < 0.05) y += this.boxHeight - 0.1;
      else if (y > this.boxHeight) y -= this.boxHeight - 0.1;

      if (x < centerX - this.boxHalfW) x += span;
      else if (x > centerX + this.boxHalfW) x -= span;

      if (z < centerZ - this.boxHalfW) z += span;
      else if (z > centerZ + this.boxHalfW) z -= span;

      arr[idx] = x;
      arr[idx + 1] = y;
      arr[idx + 2] = z;
    }

    attr.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
  }
}
