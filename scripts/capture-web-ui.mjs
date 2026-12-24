// Screenshots of the website pages in headless Chrome, signed in with a fixture session, at desktop and phone width.
//
//   node scripts/capture-web-ui.mjs <info.json> <outDir> [paths...] [--phone-only|--desktop-only]
//
// <info.json> is what `scripts/test-web-sync-postgres.ts --serve` writes (webOrigin and cookie.name/webFirst). Fixture data only.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const args = process.argv.slice(2);
const flags = args.filter(a => a.startsWith('--'));
const positional = args.filter(a => !a.startsWith('--'));
const [infoPath, outDir, ...pathsArg] = positional;
if (!infoPath || !outDir) { console.error('usage: capture-web-ui.mjs <info.json> <outDir> [paths...]'); process.exit(2); }
const info = JSON.parse(readFileSync(infoPath, 'utf8'));
const paths = pathsArg.length ? pathsArg : ['/login', '/tables', '/dashboard', '/log', '/reports', '/settings'];
const sizes = [
  ...(flags.includes('--phone-only') ? [] : [{ name: 'desktop', width: 1280, height: 800, mobile: false }]),
  ...(flags.includes('--desktop-only') ? [] : [{ name: 'phone', width: 390, height: 844, mobile: true }]),
  ...(flags.includes('--tablet') ? [{ name: 'tablet', width: 820, height: 1180, mobile: true }] : []),
];
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p => { try { readFileSync(p); return true; } catch { return false; } });
if (!CHROME) { console.error('No Chrome or Edge found'); process.exit(2); }
mkdirSync(outDir, { recursive: true });

const port = 9333 + Math.floor(Math.random() * 200);
const profile = mkdtempSync(join(tmpdir(), 'cue-shot-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
const cleanup = () => { try { chrome.kill(); } catch { /* already gone */ } };
process.on('exit', cleanup);

async function pageSocket() {
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = list.find(t => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* not up yet */ }
    await delay(250);
  }
  throw new Error('Chrome did not start');
}

const ws = new WebSocket(await pageSocket());
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
let nextId = 1;
const waiting = new Map();
const events = [];
ws.onmessage = message => {
  const data = JSON.parse(message.data);
  if (data.id && waiting.has(data.id)) { waiting.get(data.id)(data); waiting.delete(data.id); } else events.push(data);
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = nextId++;
  waiting.set(id, reply => reply.error ? reject(new Error(method + ': ' + reply.error.message)) : resolve(reply.result));
  ws.send(JSON.stringify({ id, method, params }));
});

await send('Page.enable');
await send('Network.enable');
const origin = info.webOrigin;
const cookie = info.cookie;
// AS=free (or phoneFirst) signs in as another fixture owner instead of the Pro one.
const as = process.env.AS ?? 'webFirst';
if (cookie?.name && cookie?.[as]) await send('Network.setCookie', { name: cookie.name, value: cookie[as], url: origin });

for (const size of sizes) {
  await send('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: size.mobile ? 2 : 1, mobile: size.mobile });
  for (const spec of paths) {
    // A path may be followed by steps, separated by |:  /log|click=Table 1  (click the first visible button or link containing that text)
    // and /settings|scroll=2000 (scroll the page's own scroll area).
    const [path, ...steps] = spec.split('|');
    events.length = 0;
    await send('Page.navigate', { url: origin + path });
    await delay(Number(process.env.SHOT_WAIT ?? 4000)); // a dev server compiles each page on its first visit, so the first run needs longer
    for (const step of steps) {
      const [kind, ...rest] = step.split('=');
      const value = rest.join('=');
      if (kind === 'click') {
        const found = await send('Runtime.evaluate', { returnByValue: true, expression: `(() => { const want = ${JSON.stringify(value)}; const el = [...document.querySelectorAll('button,a,[role=button]')].find(e => e.offsetParent !== null && e.textContent.includes(want)); if (!el) return false; el.scrollIntoView({ block: 'center' }); el.click(); return true; })()` });
        if (!found.result.value) console.log('  nothing to click for "' + value + '"');
        await delay(Number(process.env.STEP_WAIT ?? 2000));
      } else if (kind === 'key') {
        // key=Escape presses that key on the focused element.
        await send('Input.dispatchKeyEvent', { type: 'keyDown', key: value, code: value, windowsVirtualKeyCode: value === 'Escape' ? 27 : 0 });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', key: value, code: value, windowsVirtualKeyCode: value === 'Escape' ? 27 : 0 });
        await delay(Number(process.env.STEP_WAIT ?? 2000));
      } else if (kind === 'scroll') {
        await send('Runtime.evaluate', { expression: `document.querySelectorAll('div').forEach(d => { if (d.scrollHeight > d.clientHeight + 50 && getComputedStyle(d).overflowY === 'auto') d.scrollTop = ${Number(value) || 0}; })` });
        await delay(500);
      }
    }
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const file = join(outDir, `${size.name}-${spec.replace(/^\//, '').replace(/[^a-z0-9]+/gi, '-') || 'home'}.png`);
    writeFileSync(file, Buffer.from(shot.data, 'base64'));
    console.log('saved', file);
  }
}
ws.close();
cleanup();
process.exit(0);
