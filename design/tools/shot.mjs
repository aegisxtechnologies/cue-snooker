// Evidence helper for the mockup port. No dependencies: Node 22+ and a local Chrome.
//
//   node design/tools/shot.mjs page <url> <out.png> [steps.json]   screenshot at 390x844 after optional steps
//   node design/tools/shot.mjs side <mockup.png> <app.png> <out.png>   side-by-side (mockup left, app right)
//   node design/tools/shot.mjs measure <url> [steps.json]   print each text node's colour, background and contrast
//
// A steps file is a JSON array of: {"click":"visible text"}, {"clickSel":"css"}, {"type":["label","value"]},
// {"wait":ms}, {"eval":"js"}, {"scroll":px}. Text matches the smallest visible element containing it.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const CHROME = process.env.CHROME ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const W = Number(process.env.CUE_SHOT_WIDTH) || 390, H = Number(process.env.CUE_SHOT_HEIGHT) || 844;
const PORT = 9333 + Math.floor(Math.random() * 500);

async function launch() {
  const dir = mkdtempSync(join(tmpdir(), 'cue-shot-'));
  const proc = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', `--remote-debugging-port=${PORT}`, `--user-data-dir=${dir}`, `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
  let target;
  for (let i = 0; i < 60 && !target; i++) {
    await new Promise(r => setTimeout(r, 250));
    try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(t => t.type === 'page'); } catch { /* not up yet */ }
  }
  if (!target) throw new Error('Chrome did not start');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener('open', r, { once: true }));
  let id = 0; const waiting = new Map();
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } });
  const send = (method, params = {}) => new Promise((res, rej) => { const n = ++id; waiting.set(n, m => m.error ? rej(new Error(method + ': ' + m.error.message)) : res(m.result)); ws.send(JSON.stringify({ id: n, method, params })); });
  const close = () => { try { ws.close(); } catch { /* */ } proc.kill(); setTimeout(() => { try { rmSync(dir, { recursive: true, force: true }); } catch { /* */ } }, 800); };
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: W < 640 });
  return { send, close };
}

const finder = `(text, sel) => {
  const norm = s => s.replace(/\\s+/g, ' ').trim();
  const all = [...document.querySelectorAll(sel || 'button, a, [role=button], [role=radio], label, summary, input, select, h1, h2, h3, p, span, div')]
    .filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
  const hits = all.filter(el => norm(el.innerText || el.value || el.getAttribute('aria-label') || '').includes(text));
  hits.sort((a, b) => (a.innerText||'').length - (b.innerText||'').length);
  return hits[0];
}`;

async function evaluate(send, expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
}

async function runSteps(send, steps) {
  for (const s of steps) {
    if (s.wait) await new Promise(r => setTimeout(r, s.wait));
    else if (s.eval) await evaluate(send, s.eval);
    else if (s.log) console.log(JSON.stringify(await evaluate(send, s.log)));
    else if (s.scroll !== undefined) await evaluate(send, `(document.querySelector('main')||document.scrollingElement).scrollBy(0, ${s.scroll})`);
    else if (s.click || s.clickSel) {
      const pt = await evaluate(send, `(() => { const el = ${s.clickSel ? `document.querySelector(${JSON.stringify(s.clickSel)})` : `(${finder})(${JSON.stringify(s.click)})`}; if (!el) return null; el.scrollIntoView({block:'center'}); const r = el.getBoundingClientRect(); return {x: r.x + r.width/2, y: r.y + r.height/2}; })()`);
      if (!pt) throw new Error('Nothing to click: ' + (s.click ?? s.clickSel));
      for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
      await new Promise(r => setTimeout(r, 250));
    } else if (s.type) {
      const [label, value] = s.type;
      const ok = await evaluate(send, `(() => { const el = [...document.querySelectorAll('input, textarea')].find(i => (i.getAttribute('aria-label')||'').includes(${JSON.stringify(label)}) || (i.placeholder||'').includes(${JSON.stringify(label)}) || (i.labels?.[0]?.innerText||'').includes(${JSON.stringify(label)})); if (!el) return false; el.focus(); el.select?.(); return true; })()`);
      if (!ok) throw new Error('No field: ' + label);
      await send('Input.insertText', { text: String(value) });
      await new Promise(r => setTimeout(r, 120));
    }
  }
}

async function shot(send, out) {
  const { data } = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: W, height: H, scale: 1 } });
  writeFileSync(out, Buffer.from(data, 'base64'));
}

// Three mockups (StartSheet, LogSheet, Durations) are templates: <sc-for>, <sc-if> and {{ }} filled by their
// inline DCLogic script. Opened raw they show the placeholders, so fill them with the script's default state.
function expandMockup(url) {
  if (!url.startsWith('file:') || !url.endsWith('.dc.html')) return url;
  const file = new URL(url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
  const html = readFileSync(decodeURIComponent(file), 'utf8');
  const script = html.match(/<script type="text\/x-dc"[^>]*>([\s\S]*?)<\/script>/);
  if (!script || !/<sc-|\{\{/.test(html.replace(script[0], ''))) return url;
  const Component = new Function('class DCLogic{constructor(p){this.props=p;this.state={}}setState(){}} ' + script[1] + '; return Component;')();
  const vals = new Component({}).renderVals();
  const ev = (expr, scope) => new Function(...Object.keys(scope), 'return (' + expr + ')')(...Object.values(scope));
  const expand = (s, scope) => s
    .replace(/<sc-for list="\{\{\s*([^}]+?)\s*\}\}" as="(\w+)"[^>]*>([\s\S]*?)<\/sc-for>/g, (_, list, as, body) => ev(list, scope).map(item => expand(body, { ...scope, [as]: item })).join(''))
    .replace(/<sc-if value="\{\{\s*([^}]+?)\s*\}\}"[^>]*>([\s\S]*?)<\/sc-if>/g, (_, cond, body) => ev(cond, scope) ? expand(body, scope) : '')
    .replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, e) => { const v = ev(e, scope); return typeof v === 'function' ? '' : String(v); });
  const tmp = join(mkdtempSync(join(tmpdir(), 'cue-mock-')), 'mock.html');
  writeFileSync(tmp, expand(html.replace(script[0], ''), vals));
  return pathToFileURL(tmp).href;
}

process.on('unhandledRejection', e => { console.error(e); process.exit(1); });
setTimeout(() => { console.error('shot.mjs timed out'); process.exit(2); }, 75000).unref();

const [mode, ...args] = process.argv.slice(2);
if (mode === 'page' || mode === 'measure') {
  const [rawUrl, out, stepsFile] = mode === 'page' ? args : [args[0], null, args[1]];
  const url = expandMockup(rawUrl);
  const { send, close } = await launch();
  try {
    if (process.env.CUE_SHOT_FIXTURE_COOKIE && ['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
      const { name, value } = JSON.parse(process.env.CUE_SHOT_FIXTURE_COOKIE);
      await send('Network.setCookie', { name, value, url });
    }
    const trace = message => { if (process.env.CUE_SHOT_DEBUG) console.error('[shot]', message); };
    trace('navigating');
    await send('Page.navigate', { url });
    trace('navigated');
    await new Promise(r => setTimeout(r, 2500));
    if (process.env.CUE_SHOT_DEBUG) trace('page ' + JSON.stringify(await evaluate(send, '({ href: location.href, state: document.readyState, text: (document.body?.innerText || "").slice(0, 160) })')));
    if (stepsFile) await runSteps(send, stepsFile.split(',').flatMap(f => JSON.parse(readFileSync(f, 'utf8'))));
    await new Promise(r => setTimeout(r, 400));
    trace('capturing');
    if (mode === 'page') { await shot(send, resolve(out)); console.log('wrote', out); }
    else console.log(await evaluate(send, `(() => {
      const parse = c => { const m = c.match(/[\\d.]+/g).map(Number); return { r: m[0], g: m[1], b: m[2], a: m[3] ?? 1 }; };
      const lum = ({ r, g, b }) => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
      const bgOf = el => { for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c.a > .95) return c; } return { r: 10, g: 10, b: 10, a: 1 }; };
      const seen = new Map();
      for (const el of document.querySelectorAll('body *')) {
        const own = [...el.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim()).map(n => n.textContent.trim()).join(' ');
        const r = el.getBoundingClientRect(); if (!own || r.width === 0 || r.height === 0) continue;
        const cs = getComputedStyle(el), fg = parse(cs.color), bg = bgOf(el);
        const L1 = lum(fg), L2 = lum(bg), ratio = (Math.max(L1, L2) + .05) / (Math.min(L1, L2) + .05);
        seen.set(own.slice(0, 40) + '|' + cs.color, { text: own.slice(0, 40), size: cs.fontSize, weight: cs.fontWeight, color: cs.color, bg: 'rgb(' + bg.r + ',' + bg.g + ',' + bg.b + ')', ratio: Math.round(ratio * 100) / 100 });
      }
      return JSON.stringify([...seen.values()].filter(x => x.ratio < 4.5), null, 1) + '\\nchecked ' + seen.size + ' text styles';
    })()`));
  } finally { close(); }
} else if (mode === 'side') {
  const [a, b, out] = args;
  const html = `<body style="margin:0;background:#333;display:flex;gap:16px;width:${W * 2 + 16}px;height:${H}px"><img src="${pathToFileURL(resolve(a))}" width=${W}><img src="${pathToFileURL(resolve(b))}" width=${W}></body>`;
  const tmp = join(mkdtempSync(join(tmpdir(), 'cue-side-')), 'side.html'); writeFileSync(tmp, html);
  const { send, close } = await launch();
  try {
    await send('Emulation.setDeviceMetricsOverride', { width: W * 2 + 16, height: H, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: pathToFileURL(tmp).href });
    await new Promise(r => setTimeout(r, 800));
    const { data } = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: W * 2 + 16, height: H, scale: 1 } });
    writeFileSync(resolve(out), Buffer.from(data, 'base64')); console.log('wrote', out);
  } finally { close(); }
} else { console.error('usage: shot.mjs page|side|measure ...'); process.exit(1); }
