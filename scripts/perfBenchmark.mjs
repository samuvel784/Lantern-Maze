/**
 * Headless Chrome performance benchmark for Lantern Maze.
 *
 * Measures the real render loop (rAF frame gaps, draw calls, triangles and
 * render scale) across graphics tiers, viewport sizes and CPU throttling.
 * This is not a replacement for a physical phone/PC run, but it catches
 * regressions and compares quality tiers on the same machine.
 *
 * Usage: start `npm run dev`, then `node scripts/perfBenchmark.mjs`.
 * Chrome is launched with a throwaway profile and killed afterwards.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';

const APP_URL = process.env.PERF_APP_URL ?? 'http://127.0.0.1:3000/';
const PORT = Number(process.env.PERF_CDP_PORT ?? 9224);
const CHROME =
  process.env.PERF_CHROME ??
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const MEASURE_MS = Number(process.env.PERF_MEASURE_MS ?? 6000);
const WARMUP_MS = Number(process.env.PERF_WARMUP_MS ?? 4000);

const SCENARIOS = [
  { label: 'Desktop 1280x720 @1x', width: 1280, height: 720, dpr: 1, mobile: false, cpu: 1 },
  { label: 'Laptop 1024x600 @1x', width: 1024, height: 600, dpr: 1, mobile: false, cpu: 2 },
  { label: 'Phone 844x390 @3x', width: 844, height: 390, dpr: 3, mobile: true, cpu: 4 },
  { label: 'Small phone 640x360 @2x', width: 640, height: 360, dpr: 2, mobile: true, cpu: 6 },
];

const TIERS = ['low', 'medium', 'high'];

const profileDir = mkdtempSync(join(tmpdir(), 'lm-perf-'));
const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profileDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    '--enable-gpu',
    '--ignore-gpu-blocklist',
    '--window-size=1280,720',
    'about:blank',
  ],
  { stdio: 'ignore' },
);

let ws;
let nextId = 1;
const pending = new Map();
let sessionId = null;

function send(method, params = {}, useSession = true) {
  const id = nextId++;
  const msg = { id, method, params };
  if (useSession && sessionId) msg.sessionId = sessionId;
  ws.send(JSON.stringify(msg));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`${method} timed out`));
    }, 60000);
    pending.set(id, { resolve, reject, timer });
  });
}

async function connect() {
  const deadline = Date.now() + 20000;
  for (;;) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      const info = await res.json();
      return info.webSocketDebuggerUrl;
    } catch {
      if (Date.now() > deadline) throw new Error('Chrome CDP did not start');
      await new Promise((r) => setTimeout(r, 250));
    }
  }
}

async function openPage(url) {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' }, false);
  const attached = await send(
    'Target.attachToTarget',
    { targetId, flatten: true },
    false,
  );
  sessionId = attached.sessionId;
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', { url });
  return targetId;
}

async function evaluate(expression, awaitPromise = true) {
  const res = await send('Runtime.evaluate', {
    expression,
    awaitPromise,
    returnByValue: true,
    userGesture: true,
  });
  if (res.exceptionDetails) {
    throw new Error(
      res.exceptionDetails.exception?.description ??
        res.exceptionDetails.text ??
        'Page evaluation failed',
    );
  }
  return res.result?.value;
}

async function waitForEngine() {
  const deadline = Date.now() + 45000;
  for (;;) {
    try {
      const ready = await evaluate(
        `Boolean(window.__lanternEngine && window.__lanternEngine.activeMaze)`,
        false,
      );
      if (ready) return;
    } catch {
      // Document may still be loading.
    }
    if (Date.now() > deadline) throw new Error('Game engine did not become ready');
    await new Promise((r) => setTimeout(r, 500));
  }
}

const MEASURE_FN = `
async (tier) => {
  const engine = window.__lanternEngine;
  if (!engine || !engine.activeMaze) throw new Error('engine not ready');
  engine.startSoloMatch(engine.activeMaze, tier);
  await new Promise((r) => setTimeout(r, ${WARMUP_MS}));

  const gaps = [];
  const started = performance.now();
  let frames = 0;
  let last = started;
  await new Promise((resolve) => {
    const tick = (t) => {
      frames += 1;
      gaps.push(t - last);
      last = t;
      if (t - started < ${MEASURE_MS}) requestAnimationFrame(tick);
      else resolve();
    };
    requestAnimationFrame(tick);
  });
  const elapsed = performance.now() - started;
  gaps.sort((a, b) => a - b);
  const p95 = gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * 0.95))] ?? 0;
  const sm = engine.sceneManager;
  const gl = sm.renderer.getContext();
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  return {
    fps: Math.round((frames * 1000) / elapsed),
    p95FrameMs: Number(p95.toFixed(1)),
    frames,
    tier,
    renderCalls: sm.renderer.info.render.calls,
    triangles: sm.renderer.info.render.triangles,
    pixelRatio: Number(sm.renderer.getPixelRatio().toFixed(2)),
    adaptiveScale: Number((engine.dynamicPerfScale ?? 1).toFixed(2)),
    heapMb: performance.memory
      ? Number((performance.memory.usedJSHeapSize / 1048576).toFixed(1))
      : null,
    gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    canvas: sm.renderer.domElement.width + 'x' + sm.renderer.domElement.height,
  };
}
`;

async function run() {
  ws = new WebSocket(await connect(), { perMessageDeflate: false });
  await new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });
  ws.on('message', (raw) => {
    const msg = JSON.parse(raw.toString());
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject, timer } = pending.get(msg.id);
      clearTimeout(timer);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    }
  });

  await openPage(APP_URL);
  await waitForEngine();
  const gpu = await evaluate(
    `(() => {
      const gl = window.__lanternEngine.sceneManager.renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      return dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    })()`,
    false,
  ).catch(() => null);
  console.log(`GPU: ${gpu ?? 'unknown'}`);
  console.log(`Page: ${APP_URL}\n`);

  const results = [];
  for (const scenario of SCENARIOS) {
    await send('Emulation.setDeviceMetricsOverride', {
      width: scenario.width,
      height: scenario.height,
      deviceScaleFactor: scenario.dpr,
      mobile: scenario.mobile,
      screenWidth: scenario.width,
      screenHeight: scenario.height,
    });
    await send('Emulation.setTouchEmulationEnabled', {
      enabled: scenario.mobile,
      maxTouchPoints: scenario.mobile ? 5 : 1,
    });
    await send('Emulation.setCPUThrottlingRate', { rate: scenario.cpu });
    await new Promise((r) => setTimeout(r, 1200));

    for (const tier of TIERS) {
      const sample = await evaluate(`(${MEASURE_FN})(${JSON.stringify(tier)})`);
      results.push({ scenario: scenario.label, cpu: scenario.cpu, ...sample });
      console.log(
        `${scenario.label} | CPU x${scenario.cpu} | ${tier.padEnd(6)} | ${String(
          sample.fps,
        ).padStart(3)} FPS | p95 ${String(sample.p95FrameMs).padStart(5)} ms | calls ${String(
          sample.renderCalls,
        ).padStart(3)} | tris ${String(sample.triangles).padStart(6)} | scale ${sample.adaptiveScale} | ${sample.canvas}`,
      );
    }
  }

  console.log('\n--- CSV ---');
  console.log(
    'scenario,cpuThrottle,tier,fps,p95FrameMs,renderCalls,triangles,pixelRatio,adaptiveScale,heapMb,canvas',
  );
  for (const r of results) {
    console.log(
      `${r.scenario},${r.cpu},${r.tier},${r.fps},${r.p95FrameMs},${r.renderCalls},${r.triangles},${r.pixelRatio},${r.adaptiveScale},${r.heapMb ?? ''},${r.canvas}`,
    );
  }

  return results;
}

try {
  await run();
} finally {
  try {
    ws?.close();
  } catch {}
  chrome.kill();
  await new Promise((r) => setTimeout(r, 500));
  try {
    rmSync(profileDir, { recursive: true, force: true });
  } catch {}
  process.exit(0);
}
