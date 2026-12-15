import type { GraphicsQuality } from '../../shared/types.ts';

export interface GraphicsPresetConfig {
  label: string;
  pixelRatioCap: number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  maxTorchLights: number;
  torchParticles: boolean;
  fogMultiplier: number;
}

export const GRAPHICS_PRESETS: Record<GraphicsQuality, GraphicsPresetConfig> = {
  low: {
    label: 'Low (Battery & Integrated GPU)',
    pixelRatioCap: 1.0,
    shadowsEnabled: false,
    shadowMapSize: 256,
    maxTorchLights: 1,
    torchParticles: false,
    fogMultiplier: 1.15,
  },
  medium: {
    label: 'Medium (Balanced Cross-Device)',
    pixelRatioCap: 1.5,
    shadowsEnabled: true,
    shadowMapSize: 384,
    maxTorchLights: 3,
    torchParticles: true,
    fogMultiplier: 1.0,
  },
  high: {
    label: 'High (Desktop & Flagship GPU)',
    pixelRatioCap: 2.0,
    shadowsEnabled: true,
    shadowMapSize: 768,
    maxTorchLights: 7,
    torchParticles: true,
    fogMultiplier: 0.92,
  },
};

export const PLAYER_COLORS: readonly { hex: string; css: string; label: string }[] = [
  { hex: '#e5a93c', css: '#e5a93c', label: 'Amber' },
  { hex: '#4db8c4', css: '#4db8c4', label: 'Verdigris' },
  { hex: '#d96b43', css: '#d96b43', label: 'Ember' },
  { hex: '#9c86d9', css: '#9c86d9', label: 'Amethyst' },
  { hex: '#4d92d9', css: '#4d92d9', label: 'Cobalt' },
  { hex: '#52b788', css: '#52b788', label: 'Emerald' },
  { hex: '#d9536f', css: '#d9536f', label: 'Crimson' },
  { hex: '#d8cfc2', css: '#d8cfc2', label: 'Ivory' },
];

export const NETWORK_SYNC_INTERVAL_MS = 100; // 10Hz position updates keep multiplayer inside the free Cloudflare quota; remote players are interpolated
export const REMOTE_INTERPOLATION_SPEED = 14;
