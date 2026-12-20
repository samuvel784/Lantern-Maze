/**
 * Phase 4 production smoke check: loads the built app in headless desktop
 * Chrome and verifies settings accessibility/language controls, sunrise
 * heritage handbook lazy loading, atlas star ratings and the Tamil Heritage
 * collection, plus a solo run and Tamil pause menu. Writes screenshots to
 * docs/screenshots/.
 *
 * Usage: npm run build, then npm run smoke:phase4
 * (set PHASE4_CHROME / PHASE4_CDP_PORT if Chrome is elsewhere or the port is busy).
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const WebSocket = require('ws');

const root = fileURLToPath(new URL('../', import.meta.url)).replace(/[\\/]$/, '');
const shotsDir = join(root, 'docs/screenshots');
const APP_URL = process.env.APP_URL ?? 'http://127.0.0.1:3100/';
const CDP_PORT = Number(process.env.PHASE4_CDP_PORT ?? 9234);
const CHROME =
  process.env.PHASE4_CHROME ??
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const termsVersion =
  readFileSync(join(root, 'src/legal/legalContent.ts'), 'utf8').match(
    /export const TERMS_VERSION = '([^']+)'/,
  )?.[1] ?? null;
if (!termsVersion) throw new Error('TERMS_VERSION missing');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// First five story mazes in level order (see shared/mazeData).
const MAZE_IDS = ['maze_001', 'maze_013', 'maze_004', 'maze_014', 'maze_015'];

mkdirSync(shotsDir, { recursive: true });

const server = spawn(process.execPath, ['--import', 'tsx', 'server.ts', '--prod'], {
  cwd: root,
  env: { ...process.env, PORT: '3100' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverLog = '';
server.stdout.on('data', (d) => { serverLog += d.toString(); });
server.stderr.on('data', (d) => { serverLog += d.toString(); });

const profileDir = mkdtempSync(join(tmpdir(), 'lm-phase4-'));
let chrome = null;
let ws = null;
let nextId = 1;
let sessionId = null;
const pending = new Map();
const consoleErrors = [];
const exceptions = [];
const failedRequests = [];
const result = { screenshots: [] };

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

async function waitFor(expression, timeout = 30000, label = expression) {
  const deadline = Date.now() + timeout;
  for (;;) {
    let ok = false;
    try {
      ok = await evaluate(expression, false);
    } catch {
      ok = false;
    }
    if (ok) return true;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${label}`);
    await sleep(200);
  }
}

const clickByAriaExact = (label) =>
  evaluate(`(() => {
    const el = [...document.querySelectorAll('button')].find((b) =>
      b.offsetParent !== null && b.getAttribute('aria-label') === ${JSON.stringify(label)},
    );
    if (!el) return false;
    el.click();
    return true;
  })()`);

const clickByAriaPart = (labelPart) =>
  evaluate(`(() => {
    const el = [...document.querySelectorAll('button')].find((b) =>
      b.offsetParent !== null && (b.getAttribute('aria-label') || '').includes(${JSON.stringify(labelPart)}),
    );
    if (!el) return false;
    el.click();
    return true;
  })()`);

const clickByText = (text, selector = 'button') =>
  evaluate(`(() => {
    const els = [...document.querySelectorAll(${JSON.stringify(selector)})];
    const el = els.find((e) => e.offsetParent !== null && (e.textContent || '').trim() === ${JSON.stringify(text)});
    if (!el) return false;
    el.click();
    return true;
  })()`);

const resources = () =>
  evaluate(`performance.getEntriesByType('resource').map((e) => e.name)`, false);

async function screenshot(name) {
  await sleep(350);
  const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  writeFileSync(join(shotsDir, name), Buffer.from(shot.data, 'base64'));
  result.screenshots.push(name);
}

async function main() {
  const serverDeadline = Date.now() + 20000;
  for (;;) {
    try {
      const res = await fetch(APP_URL);
      if (res.ok) break;
    } catch {
      // keep waiting
    }
    if (Date.now() > serverDeadline) {
      throw new Error(`server did not start\n${serverLog.slice(-1000)}`);
    }
    await sleep(300);
  }

  chrome = spawn(
    CHROME,
    [
      '--headless=new',
      `--remote-debugging-port=${CDP_PORT}`,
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

  let wsUrl = null;
  const cdpDeadline = Date.now() + 20000;
  for (;;) {
    try {
      const res = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`);
      wsUrl = (await res.json()).webSocketDebuggerUrl;
      break;
    } catch {
      if (Date.now() > cdpDeadline) throw new Error('Chrome CDP did not start');
      await sleep(250);
    }
  }

  ws = new WebSocket(wsUrl, { perMessageDeflate: false });
  await new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });
  ws.on('message', (raw) => {
    const msg = JSON.parse(raw.toString());
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.error) p.reject(new Error(msg.error.message));
      else p.resolve(msg.result);
      return;
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      exceptions.push(
        msg.params.exceptionDetails.exception?.description ??
          msg.params.exceptionDetails.text ??
          'exception',
      );
    }
    if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
      consoleErrors.push(msg.params.entry.text);
    }
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
    }
    if (msg.method === 'Network.loadingFailed' && !msg.params.canceled) {
      failedRequests.push(`${msg.params.errorText} ${msg.params.type}`);
    }
  });

  const { targetId } = await send('Target.createTarget', { url: 'about:blank' }, false);
  const attached = await send('Target.attachToTarget', { targetId, flatten: true }, false);
  sessionId = attached.sessionId;
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1280,
    height: 720,
    deviceScaleFactor: 1,
    mobile: false,
    screenOrientation: { type: 'landscapePrimary', angle: 90 },
  });
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__cspViolations = []; document.addEventListener('securitypolicyviolation', (e) => window.__cspViolations.push(e.violatedDirective + ' ' + (e.blockedURI || '')));`,
  });

  await send('Page.navigate', { url: APP_URL });
  await waitFor(`document.readyState === 'complete'`, 20000, 'first load');
  await sleep(800);

  // Seed a returning player with three completed worlds (and star ratings) in English.
  await evaluate(`(() => {
    localStorage.clear();
    localStorage.setItem('labyrinth_intro_seen_v1', 'true');
    localStorage.setItem('labyrinth_onboarding_done_v1', 'true');
    localStorage.setItem('labyrinth_tutorial_seen_v1', 'true');
    localStorage.setItem('labyrinth_coach_hint_lobby_seen_v1', 'true');
    localStorage.setItem('labyrinth_coach_hint_game_seen_v1', 'true');
    localStorage.setItem('lantern_terms_accepted_v1', JSON.stringify({
      version: ${JSON.stringify(termsVersion)},
      acceptedAt: new Date().toISOString(),
      ageGroup: '18_plus',
    }));
    localStorage.setItem('labyrinth_brass_stone_profile_v1', JSON.stringify({
      playerId: 'EXP-SMOKE4',
      displayName: 'Kavi',
      colorIndex: 0,
      characterId: 'fox',
      matchesCompleted: 3,
      mapsCompleted: ['maze_001', 'maze_013', 'maze_004'],
      personalBests: { maze_001: 52000, maze_013: 35000, maze_004: 61000 },
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }));
    localStorage.setItem('labyrinth_brass_stone_campaign_v1', JSON.stringify({
      completedMapIds: ['maze_001', 'maze_013', 'maze_004'],
      unlockedMapIds: ${JSON.stringify(MAZE_IDS)},
      bestTimesMs: { maze_001: 52000, maze_013: 35000, maze_004: 61000 },
      currentLevelOrder: 4,
      updatedAt: Date.now(),
    }));
    localStorage.setItem('labyrinth_brass_stone_stars_v1', JSON.stringify({
      maze_001: 2,
      maze_013: 2,
      maze_004: 1,
      tamil_001: 3,
    }));
    localStorage.setItem('labyrinth_brass_stone_settings_v4', JSON.stringify({ language: 'en' }));
    return true;
  })()`);
  await send('Page.reload');
  await waitFor(`document.readyState === 'complete'`, 20000, 'reload');
  await waitFor(`(document.body.innerText || '').includes('ENTER MAZE')`, 30000, 'lobby');
  await evaluate(`document.fonts && document.fonts.ready`);
  await sleep(2200);
  await screenshot('01-lobby.png');
  result.lobbyLoaded = true;

  const resourcesBeforeHandbook = await resources();
  result.heritageChunkBeforeOpen = resourcesBeforeHandbook.some((n) => /HandbookPage7-/.test(n));

  // Settings: accessibility section, locked tints, Tamil switch.
  result.settingsOpened = await clickByAriaExact('Settings');
  await waitFor(`!!document.querySelector('button[aria-label="Close settings"]')`, 10000, 'settings open');
  result.accessibilitySection = await evaluate(`(() => {
    const heading = [...document.querySelectorAll('h3')].find((h) => (h.textContent || '').includes('Accessibility & Language'));
    if (!heading) return { found: false };
    const section = heading.closest('section');
    section.scrollIntoView({ block: 'start' });
    const langButtons = [...section.querySelectorAll('button[lang]')].map((b) => b.getAttribute('lang'));
    const lockedTints = [...section.querySelectorAll('button[title^="Locked"]')].map((b) => b.title);
    const enabledTints = [...section.querySelectorAll('button[title]')].filter((b) => !b.title.startsWith('Locked') && b.querySelector('span[style]')).length;
    const testBtn = [...section.querySelectorAll('button')].find((b) => (b.textContent || '').includes('Test vibration'));
    const hasWakeLockToggle = (section.innerText || '').includes('Keep Screen Awake During Runs') && section.querySelectorAll('input[type="checkbox"]').length >= 2;
    return {
      found: true,
      langButtons,
      lockedTints,
      enabledTints,
      vibrationSupported: typeof navigator.vibrate === 'function',
      testButtonDisabled: testBtn ? testBtn.disabled : null,
      hasWakeLockToggle,
      wakeLockApiPresent: typeof navigator.wakeLock !== 'undefined',
    };
  })()`);
  await sleep(500);
  await screenshot('02-settings-accessibility.png');

  result.tamilSwitch = await evaluate(`(() => {
    const btn = document.querySelector('section button[lang="ta"]');
    if (!btn) return { clicked: false };
    btn.click();
    return { clicked: true };
  })()`);
  await waitFor(`document.documentElement.lang === 'ta'`, 5000, 'html lang ta');
  result.tamilHeadings = await evaluate(`(() => {
    const heading = [...document.querySelectorAll('h3')].find((h) => h.closest('section') && h.closest('section').querySelector('button[lang="ta"]'));
    const modalTitle = document.querySelector('h2')?.textContent || '';
    return {
      modalTitle,
      sectionHeading: heading?.textContent || '',
      tamilModalTitle: /[\\u0B80-\\u0BFF]/.test(modalTitle),
      tamilSectionHeading: /[\\u0B80-\\u0BFF]/.test(heading?.textContent || ''),
    };
  })()`);
  await evaluate(`document.querySelector('section button[lang="ta"]')?.closest('section')?.scrollIntoView({ block: 'start' })`);
  await sleep(400);
  await screenshot('03-settings-tamil.png');

  result.settingsClosed = await clickByAriaExact('Close settings');
  await waitFor(`!document.querySelector('button[aria-label="Close settings"]')`, 5000, 'settings closed');

  // Handbook: page 8 lazy-loads only when selected, with Tamil Heritage content + sources.
  result.handbookOpened = await clickByAriaExact('Survival Handbook & Field Bag');
  await waitFor(
    `!!document.querySelector('[role="dialog"][aria-label="Explorer\\'s Survival Handbook and Field Bag"]')`,
    15000,
    'handbook open',
  );
  const resourcesHandbookOpen = await resources();
  result.heritageChunkBeforeSelectingPage = resourcesHandbookOpen.some((n) => /HandbookPage7-/.test(n));
  result.heritageTabClicked = await evaluate(`(() => {
    const nav = document.querySelector('nav[aria-label="Handbook categories"]');
    const btn = nav ? nav.querySelectorAll('button')[7] : null;
    if (!btn) return false;
    btn.click();
    return true;
  })()`);
  await waitFor(
    `(document.querySelector('[role="dialog"]')?.innerText || '').includes('Page 8 of 8') && !!document.querySelector('[data-handbook-page="tamil-heritage"]') && document.querySelectorAll('a[href*="unesco"], a[href*="britannica"]').length >= 6`,
    15000,
    'handbook page 8',
  );
  result.heritage = await evaluate(`(() => {
    const dialog = document.querySelector('[role="dialog"]');
    const text = dialog.innerText || '';
    const pageSource = [...document.querySelectorAll('a')].map((a) => a.href).filter((h) => /unesco|britannica/.test(h));
    const back = [...dialog.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || '').startsWith('Back to '));
    return {
      hasHeritageTitle: text.includes('Tamil Heritage'),
      hasTamilText: /[\\u0B80-\\u0BFF]/.test(text),
      hasSources: pageSource.length >= 6,
      externalSourceLinks: [...new Set(pageSource)].length,
      backLabel: back ? back.getAttribute('aria-label') : null,
      pageCounter: text.includes('Page 8 of 8'),
    };
  })()`);
  const resourcesAfterHeritage = await resources();
  result.heritageChunkLoadedOnSelect = resourcesAfterHeritage.some((n) => /HandbookPage7-/.test(n));
  await evaluate(`(() => {
    const dialog = document.querySelector('[role="dialog"]');
    const heading = [...dialog.querySelectorAll('h3')].find((h) => (h.textContent || '').includes('Tamil Heritage') || /[\\u0B80-\\u0BFF]/.test(h.textContent || ''));
    heading?.scrollIntoView({ block: 'start' });
  })()`);
  await sleep(500);
  await screenshot('04-handbook-tamil-heritage.png');
  result.handbookClosed = await clickByAriaExact('Close Survival Handbook');
  await waitFor(
    `!document.querySelector('[role="dialog"][aria-label="Explorer\\'s Survival Handbook and Field Bag"]')`,
    5000,
    'handbook closed',
  );

  // Atlas: per-maze star ratings render on cards.
  result.atlasOpened = await clickByAriaPart('Select world:');
  await waitFor(`!!document.querySelector('button[aria-label="Close map selection"]')`, 10000, 'atlas open');
  result.atlasStars = await evaluate(`(() => {
    const labels = [...document.querySelectorAll('[aria-label$="stars earned"]')].map((el) => el.getAttribute('aria-label'));
    const group = document.querySelector('[role="group"][aria-label="Map collections"]');
    const tabs = group ? [...group.querySelectorAll('button')].map((b) => (b.textContent || '').trim()) : [];
    return {
      counters: labels.sort(),
      tabs,
      hasAtlasTitle: (document.body.innerText || '').includes('Lantern Maze Atlas'),
      hasHeritageWorld: (document.body.innerText || '').includes('Tamil Heritage'),
    };
  })()`);
  await sleep(500);
  await screenshot('05-atlas-stars.png');

  // Filter to the Heritage collection tab and verify the three playable mazes.
  result.heritageTabClicked = await evaluate(`(() => {
    const group = document.querySelector('[role="group"][aria-label="Map collections"]');
    const btn = group ? [...group.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === 'Heritage') : null;
    if (!btn) return false;
    btn.click();
    return true;
  })()`);
  await sleep(400);
  result.atlasHeritage = await evaluate(`(() => {
    const cards = [...document.querySelectorAll('[aria-label$="stars earned"]')].map((el) => el.getAttribute('aria-label')).sort();
    const text = document.body.innerText || '';
    return {
      cards,
      hasPillaredCourtyard: text.includes('The Pillared Courtyard'),
      hasLotusTank: text.includes('The Lotus Tank Walk'),
      hasSanctum: text.includes('The Sanctum Corridor'),
      hasCampaignProgress: text.includes('Progress: 3/30'),
    };
  })()`);
  await screenshot('08-atlas-heritage.png');
  result.atlasClosed = await clickByAriaExact('Close map selection');
  await waitFor(`!document.querySelector('button[aria-label="Close map selection"]')`, 5000, 'atlas closed');

  // Enter a solo run to verify gameplay, wake lock fallback and translated pause menu.
  result.enterMazeClicked = await clickByText('Enter Maze');
  await sleep(600);
  if (!(await evaluate(`!!document.querySelector('[role="dialog"][aria-label^="How to play"]') || !!document.querySelector('button[aria-label="Pause menu"]')`, false))) {
    await clickByText('Enter Maze');
  }
  await waitFor(
    `!!document.querySelector('[role="dialog"][aria-label^="How to play"]') || !!document.querySelector('button[aria-label="Pause menu"]')`,
    15000,
    'briefing or HUD',
  );
  if (await evaluate(`!!document.querySelector('[role="dialog"][aria-label^="How to play"]')`, false)) {
    result.briefingEnter = await clickByText('Enter the maze');
  }
  await waitFor(`!!document.querySelector('button[aria-label="Pause menu"]')`, 20000, 'game HUD');
  await sleep(1200);
  // Toggle the lantern on and let the gate countdown finish for a readable gameplay capture.
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'g', code: 'KeyG', windowsVirtualKeyCode: 71, nativeVirtualKeyCode: 71 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'g', code: 'KeyG', windowsVirtualKeyCode: 71, nativeVirtualKeyCode: 71 });
  await sleep(10800);
  result.inMatch = await evaluate(`(() => {
    const canvas = document.querySelector('canvas');
    const gl = canvas ? (canvas.getContext('webgl2') || canvas.getContext('webgl')) : null;
    return { hudReady: !!document.querySelector('button[aria-label="Pause menu"]'), webgl: Boolean(gl) };
  })()`, false);
  await screenshot('06-gameplay.png');

  result.pauseClicked = await clickByAriaExact('Pause menu');
  await waitFor(
    `(document.body.innerText || '').includes('Settings') || /[\\u0B80-\\u0BFF]/.test(document.body.innerText || '')`,
    5000,
    'pause overlay',
  );
  await sleep(400);
  result.pauseMenu = await evaluate(`(() => {
    const text = document.body.innerText || '';
    const buttons = [...document.querySelectorAll('button')].filter((b) => b.offsetParent !== null).map((b) => (b.textContent || '').trim());
    const pauseTitle = [...document.querySelectorAll('h2')].map((h) => h.textContent || '').find((t) => /[\\u0B80-\\u0BFF]/.test(t)) || '';
    return {
      pausesWithTamilTitle: Boolean(pauseTitle),
      hasTamilBody: /[\\u0B80-\\u0BFF]/.test(text),
      visibleButtonCount: buttons.length,
    };
  })()`, false);
  await screenshot('07-pause-tamil.png');

  const appConsoleErrors = consoleErrors.filter(
    (m) => !/cloudflareinsights\.com|cdn-cgi\/rum|Failed to load resource: net::ERR_FAILED/.test(m),
  );
  const appFailedRequests = failedRequests.filter((m) => !/ERR_FAILED/.test(m));
  result.cspViolations = await evaluate('window.__cspViolations || []', false);
  result.consoleErrors = appConsoleErrors;
  result.ignoredLocalBeaconErrors = consoleErrors.length - appConsoleErrors.length;
  result.exceptions = exceptions;
  result.failedRequests = appFailedRequests;

  const ok =
    result.lobbyLoaded &&
    result.settingsOpened &&
    result.accessibilitySection.found &&
    result.accessibilitySection.langButtons.join(',') === 'en,ta' &&
    result.accessibilitySection.lockedTints.length === 3 &&
    result.accessibilitySection.enabledTints === 5 &&
    result.accessibilitySection.hasWakeLockToggle &&
    result.tamilSwitch.clicked &&
    result.tamilHeadings.tamilModalTitle &&
    result.tamilHeadings.tamilSectionHeading &&
    result.settingsClosed &&
    result.handbookOpened &&
    result.heritageChunkBeforeOpen === false &&
    result.heritageChunkBeforeSelectingPage === false &&
    result.heritageTabClicked &&
    result.heritage.hasHeritageTitle &&
    result.heritage.hasTamilText &&
    result.heritage.hasSources &&
    result.heritage.externalSourceLinks >= 4 &&
    result.heritage.pageCounter &&
    result.heritageChunkLoadedOnSelect &&
    result.handbookClosed &&
    result.atlasOpened &&
    result.atlasStars.hasAtlasTitle &&
    result.atlasStars.hasHeritageWorld &&
    result.atlasStars.tabs.includes('Heritage') &&
    result.atlasStars.counters.includes('1 of 2 stars earned') &&
    result.atlasStars.counters.includes('2 of 2 stars earned') &&
    result.atlasStars.counters.includes('3 of 3 stars earned') &&
    result.heritageTabClicked &&
    result.atlasHeritage.cards.length === 3 &&
    result.atlasHeritage.cards.includes('3 of 3 stars earned') &&
    result.atlasHeritage.hasPillaredCourtyard &&
    result.atlasHeritage.hasLotusTank &&
    result.atlasHeritage.hasSanctum &&
    result.atlasHeritage.hasCampaignProgress &&
    result.atlasClosed &&
    result.enterMazeClicked &&
    result.inMatch.hudReady &&
    result.inMatch.webgl &&
    result.pauseClicked &&
    result.pauseMenu.pausesWithTamilTitle &&
    result.pauseMenu.hasTamilBody &&
    result.cspViolations.length === 0 &&
    exceptions.length === 0 &&
    appConsoleErrors.length === 0 &&
    appFailedRequests.length === 0;

  result.ok = ok;
  console.log(JSON.stringify(result, null, 2));
  if (!ok) process.exitCode = 1;
}

try {
  await main();
} catch (err) {
  console.error('PHASE4 SMOKE FAILED:', err?.stack || err);
  console.error('consoleErrors:', consoleErrors.slice(0, 10));
  console.error('exceptions:', exceptions.slice(0, 10));
  process.exitCode = 1;
} finally {
  try { ws?.close(); } catch {}
  try { chrome?.kill(); } catch {}
  try { server.kill(); } catch {}
  await sleep(500);
  try { rmSync(profileDir, { recursive: true, force: true }); } catch {}
  if (process.platform === 'win32' && chrome?.pid) {
    spawnSync('taskkill', ['/pid', String(chrome.pid), '/T', '/F'], { stdio: 'ignore' });
  }
  if (process.platform === 'win32' && server.pid) {
    spawnSync('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
  }
  process.exit(process.exitCode ?? 0);
}
