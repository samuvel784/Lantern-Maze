/**
 * One-shot production smoke check: loads the built app in headless Chrome and
 * verifies the CSP in public/_headers (mirrored by server.ts --prod) does not
 * break rendering or WebSocket connectivity.
 *
 * Usage: npm run build && npm start -- --prod (or wrangler dev), then
 *   node scripts/cspSmoke.mjs
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';

const APP_URL = process.env.CSP_APP_URL ?? 'http://127.0.0.1:3100/';
const TERMS_VERSION =
  readFileSync(new URL('../src/legal/legalContent.ts', import.meta.url), 'utf8').match(
    /export const TERMS_VERSION = '([^']+)'/,
  )?.[1] ?? null;
if (!TERMS_VERSION) {
  console.error('Could not read TERMS_VERSION from src/legal/legalContent.ts');
  process.exit(1);
}
const PORT = Number(process.env.CSP_CDP_PORT ?? 9226);
const CHROME =
  process.env.CSP_CHROME ??
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const profileDir = mkdtempSync(join(tmpdir(), 'lm-csp-'));
const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profileDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--enable-gpu',
    '--ignore-gpu-blocklist',
    '--window-size=1280,720',
    'about:blank',
  ],
  { stdio: 'ignore' },
);

chrome.on('error', () => {
  console.error(
    `Could not start Chrome at "${CHROME}". Set CSP_CHROME to your browser path.`,
  );
  process.exit(1);
});

let ws;
let nextId = 1;
let sessionId = null;
const pending = new Map();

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
      return (await res.json()).webSocketDebuggerUrl;
    } catch {
      if (Date.now() > deadline) throw new Error('Chrome CDP did not start');
      await new Promise((r) => setTimeout(r, 250));
    }
  }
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

async function main() {
  ws = new WebSocket(await connect(), { perMessageDeflate: false });
  await new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });
  const consoleMessages = [];
  ws.on('message', (raw) => {
    const msg = JSON.parse(raw.toString());
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject, timer } = pending.get(msg.id);
      clearTimeout(timer);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    }
    if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
      consoleMessages.push(msg.params.entry.text);
    }
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      consoleMessages.push(
        msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '),
      );
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      consoleMessages.push(
        msg.params.exceptionDetails.exception?.description ??
          msg.params.exceptionDetails.text,
      );
    }
  });

  const { targetId } = await send('Target.createTarget', { url: 'about:blank' }, false);
  const attached = await send('Target.attachToTarget', { targetId, flatten: true }, false);
  sessionId = attached.sessionId;
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Network.enable');

  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__cspViolations = [];
      document.addEventListener('securitypolicyviolation', (e) => {
        window.__cspViolations.push(e.violatedDirective + ' ' + (e.blockedURI || ''));
      });`,
  });

  await send('Page.navigate', { url: APP_URL });
  const loadDeadline = Date.now() + 30000;
  let loaded = false;
  while (Date.now() < loadDeadline && !loaded) {
    loaded = await evaluate(
      `location.origin === new URL(${JSON.stringify(APP_URL)}).origin && document.readyState === 'complete'`,
      false,
    ).catch(() => false);
    if (!loaded) await new Promise((r) => setTimeout(r, 250));
  }

  // Skip the intro and onboarding gates with stored state so the lobby (and the
  // engine's diorama) mounts without UI interaction.
  await evaluate(
    `(() => {
       localStorage.setItem('labyrinth_intro_seen_v1', 'true');
       localStorage.setItem('labyrinth_onboarding_done_v1', 'true');
       localStorage.setItem('lantern_terms_accepted_v1', JSON.stringify({
         version: ${JSON.stringify(TERMS_VERSION)},
         acceptedAt: new Date().toISOString(),
         ageGroup: '18_plus',
       }));
       localStorage.setItem('labyrinth_brass_stone_profile_v1', JSON.stringify({
         playerId: 'EXP-PERFBOT',
         displayName: 'PerfBot',
         colorIndex: 0,
         characterId: 'fox',
         matchesCompleted: 0,
         mapsCompleted: [],
         personalBests: {},
         createdAt: Date.now(),
         updatedAt: Date.now(),
       }));
       return true;
     })()`,
    false,
  );
  await send('Page.reload');

  // The engine global is stripped from production builds, so wait for the lobby
  // UI and a live WebGL canvas instead.
  const deadline = Date.now() + 45000;
  let lobbyReady = false;
  while (Date.now() < deadline) {
    lobbyReady = await evaluate(
      `document.body.innerText.includes('ENTER MAZE')`,
      false,
    ).catch(() => false);
    if (lobbyReady) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  await new Promise((r) => setTimeout(r, 2500));

  const canvas = await evaluate(
    `(() => {
       const el = document.querySelector('canvas');
       if (!el) return { exists: false };
       const gl = el.getContext('webgl2') || el.getContext('webgl');
       return {
         exists: true,
         size: el.width + 'x' + el.height,
         webgl: Boolean(gl),
         renderer: gl ? (() => {
           const dbg = gl.getExtension('WEBGL_debug_renderer_info');
           return dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
         })() : null,
       };
     })()`,
    false,
  );

  // Enter solo play so the Three.js run path actually renders under the CSP.
  // The first click opens the prep popover, the next one launches the run.
  let started = false;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const clicked = await evaluate(
      `(() => {
         const button = [...document.querySelectorAll('button')].find((b) =>
           /^enter maze$/i.test((b.textContent || '').trim()),
         );
         if (!button) return false;
         button.click();
         return true;
       })()`,
      false,
    ).catch(() => false);
    started = started || clicked;
    await new Promise((r) => setTimeout(r, 2500));
    const stillLobby = await evaluate(
      `document.body.innerText.includes('ENTER MAZE')`,
      false,
    ).catch(() => true);
    if (!stillLobby) break;
  }
  await new Promise((r) => setTimeout(r, 3000));
  const inMatch = await evaluate(
    `!document.body.innerText.includes('ENTER MAZE')`,
    false,
  ).catch(() => false);
  const canvasAfter = await evaluate(
    `(() => {
       const el = document.querySelector('canvas');
       return el ? el.width + 'x' + el.height : 'none';
     })()`,
    false,
  );

  // A development-mode bundle keeps window.__lanternEngine, which lets this
  // check drive a real render pass under the production CSP.
  const renderProbe = await evaluate(
    `(async () => {
       const engine = window.__lanternEngine;
       if (!engine || !engine.activeMaze) return null;
       engine.startSoloMatch(engine.activeMaze, engine.activeQuality || 'low');
       await new Promise((r) => setTimeout(r, 4000));
       const sm = engine.sceneManager;
       return {
         calls: sm.renderer.info.render.calls,
         tris: sm.renderer.info.render.triangles,
         scale: Number((engine.dynamicPerfScale ?? 1).toFixed(2)),
       };
     })()`,
  ).catch((err) => ({ error: String(err) }));

  const socketResult = await evaluate(
    `new Promise((resolve) => {
       const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
       let socket;
       try {
         socket = new WebSocket(proto + '//' + location.host + '/ws');
       } catch (err) {
         resolve('constructor failed: ' + err.message);
         return;
       }
       const timer = setTimeout(() => resolve('timeout'), 8000);
       socket.onopen = () => { clearTimeout(timer); socket.close(); resolve('open'); };
       socket.onerror = () => { clearTimeout(timer); resolve('error'); };
     })`,
  );

  const violations = (await evaluate('window.__cspViolations || []', false)) ?? [];
  const diag = await evaluate(
    `({
       bodyText: (document.body.innerText || '').slice(0, 300),
       hasEngine: Boolean(window.__lanternEngine),
       rootChildren: document.getElementById('root')?.childElementCount ?? -1,
       scripts: [...document.scripts].map((s) => s.src || 'inline'),
     })`,
    false,
  );
  const title = await evaluate('document.title', false);

  const authHeaders = await evaluate(
    `new Promise((resolve) => {
       fetch('/', { method: 'HEAD' }).then((r) => resolve({
         csp: r.headers.get('content-security-policy'),
         nosniff: r.headers.get('x-content-type-options'),
       })).catch((e) => resolve({ error: String(e) }));
     })`,
  );

  console.log(`URL:            ${APP_URL}`);
  console.log(`Title:          ${title}`);
  console.log(`Lobby ready:    ${lobbyReady}`);
  console.log(`WebGL canvas:   ${canvas.exists ? `${canvas.size} · webgl=${canvas.webgl} · ${canvas.renderer ?? 'unknown'}` : 'MISSING'}`);
  console.log(`Enter Maze:     ${started ? (inMatch ? `started, canvas ${canvasAfter}` : 'clicked, still in lobby') : 'button not found'}`);
  console.log(
    `Render probe:   ${
      renderProbe === null
        ? 'skipped (production bundle hides the engine global)'
        : renderProbe.error
          ? `error: ${renderProbe.error}`
          : `${renderProbe.calls} calls · ${renderProbe.tris} tris · scale ${renderProbe.scale}`
    }`,
  );
  console.log(`WebSocket:      ${socketResult}`);
  console.log(`CSP header:     ${authHeaders?.csp ? 'present' : 'MISSING'}`);
  console.log(`CSP violations: ${violations.length ? violations.join(' | ') : 'none'}`);
  const cspErrors = consoleMessages.filter((m) => /Content Security Policy|Refused to/i.test(m));
  console.log(`CSP console:    ${cspErrors.length ? cspErrors.join(' | ') : 'none'}`);
  console.log(`Scripts:        ${diag.scripts.join(', ')}`);
  console.log(`Root children:  ${diag.rootChildren}`);
  console.log(`Body text:      ${JSON.stringify(diag.bodyText)}`);
  if (consoleMessages.length) {
    console.log('Other console errors:');
    for (const message of consoleMessages.slice(0, 20)) console.log(`  - ${message}`);
  }

  const ok =
    lobbyReady &&
    Boolean(canvas.exists && canvas.webgl) &&
    socketResult === 'open' &&
    Boolean(authHeaders?.csp) &&
    violations.length === 0 &&
    cspErrors.length === 0 &&
    (!renderProbe || (!renderProbe.error && renderProbe.calls > 0));
  console.log(`\nRESULT: ${ok ? 'PASS' : 'FAIL'}`);
  process.exitCode = ok ? 0 : 1;
}

try {
  await main();
} catch (err) {
  console.error('Smoke check failed:', err);
  process.exitCode = 1;
} finally {
  try {
    ws?.close();
  } catch {}
  chrome.kill();
  await new Promise((r) => setTimeout(r, 500));
  try {
    rmSync(profileDir, { recursive: true, force: true });
  } catch {}
}
