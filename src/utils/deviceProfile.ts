/** Device probing used to pick a safe starting graphics preset and to build a copyable performance report. */

export type GpuClass = 'weak' | 'mid' | 'strong' | 'unknown';

let cachedGpuName: string | null = null;

/** Reads the GPU name the browser reports (empty when the browser hides it). */
export function probeGpuRenderer(): string {
  if (cachedGpuName !== null) return cachedGpuName;
  cachedGpuName = '';
  if (typeof document === 'undefined') return cachedGpuName;
  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl2') || canvas.getContext('webgl')) as WebGLRenderingContext | null;
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      cachedGpuName = typeof name === 'string' ? name : '';
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    cachedGpuName = '';
  }
  return cachedGpuName;
}

/** Rough speed class from the GPU name. Unknown names stay "unknown" so callers can be cautious. */
export function classifyGpu(name: string): GpuClass {
  const g = name.toLowerCase();
  if (!g) return 'unknown';
  if (/swiftshader|llvmpipe|software|basic render|microsoft basic/.test(g)) return 'weak';

  const adreno = g.match(/adreno[^0-9]*(\d{3})/);
  if (adreno) {
    const n = Number(adreno[1]);
    if (n >= 730) return 'strong';
    if (n >= 640) return 'mid';
    return 'weak';
  }
  if (/immortalis/.test(g)) return 'strong';
  const mali = g.match(/mali-?g(\d{2,3})/);
  if (mali) {
    const n = Number(mali[1]);
    if (n >= 710) return 'strong';
    if ((n >= 68 && n < 100) || n === 610 || n === 615) return 'mid';
    return 'weak';
  }
  if (/powervr/.test(g)) return 'weak';
  if (/apple/.test(g)) return 'strong';
  if (/nvidia|geforce|rtx|gtx|radeon rx|radeon pro|rx \d{3,4}/.test(g)) return 'strong';
  if (/intel/.test(g)) return /iris|arc|xe/.test(g) ? 'mid' : 'weak';
  return 'unknown';
}

export interface DeviceProfile {
  cores: number;
  memoryGb: number | null;
  coarsePointer: boolean;
  gpu: string;
  gpuClass: GpuClass;
}

export function readDeviceProfile(): DeviceProfile {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const gpu = probeGpuRenderer();
  return {
    cores: typeof nav?.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : 4,
    memoryGb:
      typeof (nav as unknown as { deviceMemory?: number } | undefined)?.deviceMemory === 'number'
        ? (nav as unknown as { deviceMemory: number }).deviceMemory
        : null,
    coarsePointer: typeof window !== 'undefined' ? (window.matchMedia?.('(pointer: coarse)').matches ?? false) : false,
    gpu,
    gpuClass: classifyGpu(gpu),
  };
}

/** Plain-text report the player can copy and send when something runs badly. */
export function buildPerformanceReport(extra: Record<string, string | number | boolean>): string {
  const d = readDeviceProfile();
  const lines = [
    'Lantern Maze performance report',
    `GPU: ${d.gpu || 'hidden by browser'} (${d.gpuClass})`,
    `CPU threads: ${d.cores}`,
    `Memory (browser estimate, GB): ${d.memoryGb ?? 'unknown'}`,
    `Touch device: ${d.coarsePointer ? 'yes' : 'no'}`,
    typeof window !== 'undefined'
      ? `Screen: ${window.screen.width}x${window.screen.height} @ ${window.devicePixelRatio || 1}x, window ${window.innerWidth}x${window.innerHeight}`
      : '',
    typeof navigator !== 'undefined' ? `Browser: ${navigator.userAgent}` : '',
    ...Object.entries(extra).map(([k, v]) => `${k}: ${v}`),
  ];
  return lines.filter(Boolean).join('\n');
}
