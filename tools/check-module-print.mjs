// check-module-print.mjs: a module's Print lays its own page out as pages (documentation/plans/plan-print-own-page.md, GitHub #1657).
//   1. Read from the files, no browser:
//      - the print block of system.css gives every sheet core's default margin (@page { margin: 12mm }) and holds no colour;
//      - printFrame (public/module-actions.js) puts a module in the page's own @page rules (pageRulesOf) in the head while it prints
//        and takes them out after; module-host.js hands it the module's own sheets, never the base styles (data-sdk-base);
//      - a module in a frame prints its own page: --mf-print-h is gone from public/, printFrame has no iframe or height, the SDK
//        measures nothing and asks print.begin, calls its own print() and says print.end; print.run is the page-mode call alone;
//      - the frame's sandbox attribute and the module file route's sandbox directive carry the same flags, allow-modals among them.
//   2. Live (headless Chromium, a throwaway server for the app's own files):
//      - a shadow root's @page reaches no paper, the head's does (why the rules are lifted);
//      - a module in the page: a fixture module (a shadow root with the base styles and its own) with an 80-row table whose rows are
//        break-inside: avoid, printed by printFrame with window.print stood in for, and turned into an A4 PDF while it is "printing"
//        (Page.printToPDF): every row once and whole on one sheet, the head on every sheet, no blank sheet, its @page margin used;
//        without an @page of its own, core's 12 mm; and once put back, no lifted style is left (on a space's pinned page, body.in-space);
//      - a module in a frame, its own document as it prints itself (the base styles and the module's, .sdk-printing and the paper
//        attributes the SDK sets), turned into a PDF the same way: the same rows, head, sheets and margins, though its body scrolls on screen;
//      - the flow in a real sandboxed frame (the Itinerary, set to sandbox), with window.print stood in for in every document: Print
//        picked, the frame's own print() called once and the host page's never, the host page unchanged, the frame on white paper in its
//        light mode; on its afterprint put back and 'printed' heard once; a click in the host page with no afterprint puts it back too;
//        an unasked print.begin is refused.
// What this cannot check: a real print dialog and its preview, Firefox, Safari, a phone's print sheet.
// PRINT_SHOTS=<folder> keeps the PDFs. Usage: node tools/check-module-print.mjs. No Chromium: the live part is SKIPPED (not a pass).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBrowser, launch, freePort, bootSeeded, stopServer, Tab, sleep } from './shots.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const say = (...a) => console.log('check-module-print:', ...a);
const failures = [];
const fail = (m) => failures.push(m);
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const code = (f) => read(f).replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');

// ---- 1. the files ----
const css = read('public/sdk/system.css');
const printBlock = css.slice(css.indexOf('/* ---- print (the standard Print'), css.indexOf('/* moduleframe:end */')).replace(/\/\*[\s\S]*?\*\//g, '');
if (!/@media print \{\s*@page \{ margin: 12mm; \}/.test(printBlock)) fail('the print block of system.css does not open with core\'s default margin, @page { margin: 12mm; }');
if (/#[0-9a-f]{3,8}\b|rgba?\(|\bwhite\b/i.test(printBlock)) fail('the print block of system.css has a hard-coded colour');
const actions = code('public/module-actions.js');
if (!/export function pageRulesOf\(sheets\)/.test(actions)) fail('module-actions.js has no pageRulesOf(sheets)');
if (!/CSSPageRule/.test(actions)) fail('pageRulesOf does not look for @page rules');
if (!/pageRules = ''/.test(actions) || !/doc\.head\.append\(pageStyle\)/.test(actions) || !/pageStyle\.remove\(\)/.test(actions)) fail('printFrame does not put the module\'s @page rules in the head while it prints and take them out after');
const host = code('public/module-host.js');
if (!/baseStyle\.setAttribute\('data-sdk-base', ''\)/.test(host)) fail('a module in the page has no base <style data-sdk-base> of its own beside its own styles');
if (!/pageRulesOf\(moduleSheets\(\)\)/.test(host)) fail('print.run does not lift a module in the page\'s own @page rules');
if (!/hasAttribute\('data-sdk-base'\)/.test(host)) fail('moduleSheets does not leave the base styles out');

// A module in a frame prints its own page: no height is measured, sent or set on the host page.
for (const f of fs.readdirSync(path.join(ROOT, 'public'), { recursive: true })) {
  if (!/\.(js|mjs|css|html)$/.test(f)) continue;
  if (/--mf-print-h\b/.test(read(path.join('public', f)))) fail(`public/${f} still names --mf-print-h`);
}
if (!/export function printFrame\(frameEl, \{ pageRules = '' \} = \{\}\)/.test(actions)) fail('printFrame takes more than { pageRules } (no iframe, no height)');
if (/\biframe\b|\bheight\b/.test(actions.slice(actions.indexOf('export function printFrame'), actions.indexOf('export function printFrame') + 200))) fail('printFrame still has an iframe or height parameter');
const sdk = code('public/sdk/host.js');
if (/scrollHeight[^;\n]*\n?[^;\n]*print\.run|call\('print\.run', \{/.test(sdk)) fail('the SDK still measures its page or sends a height with print.run');
if (!/async function printOwn\(doc\)/.test(sdk) || !/call\('print\.begin'\)/.test(sdk) || !/call\('print\.end'\)/.test(sdk) || !/win\.print\(\)/.test(sdk)) fail('the SDK in a frame does not ask print.begin, call its own print() and say print.end');
if (!/addEventListener\('afterprint', afterprint\)/.test(sdk) || !/emit\('printed', \{\}\)/.test(sdk)) fail('the SDK in a frame does not put its page back on afterprint and tell the module');
if (!/async 'print\.run'\(\) \{\n\s+if \(!standardOut \|\| !pageMode\) return false;/.test(host)) fail('print.run is not the page-mode call alone, with no height');
if (!/async 'print\.begin'\(\) \{\n\s+if \(!standardOut \|\| pageMode \|\| !standardOut\.printOwn\(\)\) return false;/.test(host)) fail('print.begin does not go through the answering gate (printOwn) for a frame only');
// The frame's sandbox flags, on the frame and in the module file route's policy: the same, allow-modals among them (decision 2).
const flags = (/const FRAME_SANDBOX = '([^']+)';/.exec(host) || [])[1];
if (!flags) fail('module-host.js has no FRAME_SANDBOX');
if (!/frame\.setAttribute\('sandbox', FRAME_SANDBOX\)/.test(host)) fail('the module frame\'s sandbox attribute is not FRAME_SANDBOX');
const route = (/'Content-Security-Policy': "sandbox ([^;"]+);[^"]*form-action 'none'/.exec(read('server/index.js')) || [])[1];
if (!route) fail('the module file route has no sandbox directive');
const set = (x) => (x || '').trim().split(/\s+/).sort().join(' ');
if (flags && route && set(flags) !== set(route)) fail(`the frame's sandbox (${flags}) and the module file route's (${route}) differ`);
for (const [where, v] of [['the frame', flags], ['the module file route', route]]) {
  if (v && !/\ballow-modals\b/.test(v)) fail(`${where}'s sandbox has no allow-modals`);
  if (v && /\ballow-same-origin\b|\ballow-top-navigation|\ballow-popups\b/.test(v)) fail(`${where}'s sandbox lifts more than scripts, forms and modals (${v})`);
}

// ---- 2. live ----
// The text of each sheet of a PDF, with where it sits (pdf.js, the copy the app's viewer uses).
async function pdfText(bytes) {
  const warn = console.warn; const log = console.log;
  console.warn = () => {}; console.log = (...a) => { if (!/Warning:/.test(String(a[0]))) log(...a); };
  try {
    globalThis.pdfjsWorker = globalThis.pdfjsWorker || await import(path.join(ROOT, 'public/sdk/pdfjs/pdf.worker.min.mjs'));
    const pdfjs = await import(path.join(ROOT, 'public/sdk/pdfjs/pdf.min.mjs'));
    const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, disableFontFace: true, verbosity: 0 }).promise;
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const pg = await doc.getPage(i);
      const items = (await pg.getTextContent()).items.filter((t) => t.str.trim()).map((t) => ({ s: t.str.trim(), x: t.transform[4], y: t.transform[5] }));
      pages.push({ w: pg.view[2], h: pg.view[3], items });
    }
    return pages;
  } finally { console.warn = warn; console.log = log; }
}
const MM = 72 / 25.4;
// What a long table looks like on paper: each row once and whole on one sheet, the head on every sheet, no blank sheet. Answers
// where the text starts from the sheet's left edge, in mm, the same on every sheet (the margin plus the page's own padding).
function judge(name, pages, rows) {
  const lefts = [];
  if (!pages.length) { fail(`${name}: the PDF has no sheets`); return; }
  if (pages.length < 2) fail(`${name}: ${rows} rows fit one sheet; the table must run over more than one to test the breaks`);
  const seen = new Map();
  pages.forEach((p, i) => {
    const words = p.items.map((t) => t.s);
    if (!words.includes('Item')) fail(`${name}: sheet ${i + 1} does not repeat the table's head`);
    const here = words.filter((w) => /^Row \d+ (top|end)$/.test(w));
    if (!here.length) fail(`${name}: sheet ${i + 1} has no row (a blank sheet)`);
    for (const w of here) { const [, n, part] = /^Row (\d+) (top|end)$/.exec(w); const k = `${n}:${part}`; seen.set(k, [...(seen.get(k) || []), i]); }
    lefts.push(Math.min(...p.items.map((t) => t.x)) / MM);
  });
  if (lefts.length && Math.max(...lefts) - Math.min(...lefts) > 0.5) fail(`${name}: the sheets start at different distances from the edge (${lefts.map((l) => l.toFixed(1)).join(', ')} mm)`);
  for (let n = 1; n <= rows; n++) {
    const top = seen.get(`${n}:top`) || []; const end = seen.get(`${n}:end`) || [];
    if (top.length !== 1 || end.length !== 1) { fail(`${name}: row ${n} is on paper ${top.length} and ${end.length} times (its first and last line), not once`); continue; }
    if (top[0] !== end[0]) fail(`${name}: row ${n} is cut across sheets ${top[0] + 1} and ${end[0] + 1}`);
  }
  return lefts.length ? lefts[0] : 0;
}
// The margins: a case's start minus the default case's is its margin minus 12 mm; the default's start is 12 mm plus the page's own
// padding (a few mm, the module frame's content area).
function margins(name, starts, cases) {
  const d = starts.default;
  if (d === undefined) return;
  if (d < 12 - 0.5 || d > 12 + 6) fail(`${name}/default: the text starts ${d.toFixed(1)} mm from the edge; core's 12 mm margin is not used`);
  for (const [label, , margin] of cases) {
    if (label === 'default' || starts[label] === undefined) continue;
    const got = starts[label] - d + 12;
    if (Math.abs(got - margin) > 0.6) fail(`${name}/${label}: the margin on paper is ${got.toFixed(1)} mm, not the module's ${margin} mm`);
  }
}
const ROWS = 80;
const TABLE = `<table class="lines"><thead><tr><th>Item</th><th>Amount</th></tr></thead><tbody>${Array.from({ length: ROWS }, (_, i) => `<tr><td>Row ${i + 1} top<br>a second line<br>Row ${i + 1} end</td><td>${(i + 1) * 10}.00</td></tr>`).join('')}</tbody></table>`;
const MODULE_CSS = (page) => `${page}\n.lines { width: 100%; border-collapse: collapse; font: 14px/1.6 sans-serif; }\n.lines td, .lines th { padding: 6px 0; text-align: left; }\n.lines tr { break-inside: avoid; }\n:host { display: block; }`;

// A frame's own document: a sandboxed frame runs in a process of its own, so the browser attaches it as a target of its own
// (t.frames: its address and session, from Target.setAutoAttach below); evaluate there.
async function inFrame(t, part, expr) {
  const f = [...t.frames.values()].reverse().find((x) => x.url.includes(part));
  if (!f) throw new Error(`no frame at ${part}`);
  const r = await t.cdp.send('Runtime.evaluate', { expression: `(async () => (${expr}))()`, returnByValue: true, awaitPromise: true }, f.sid);
  if (r.exceptionDetails) throw new Error('frame error: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
}

async function flow(boot, browser, plainTab) {
  const S = { base: boot.server.base, ctx: boot.ctx, cookies: boot.cookies };
  const cookie = (S.cookies.admin || []).map((c) => `${c.name}=${c.value}`).join('; ');
  const set = await fetch(`${S.base}/api/modules/travel`, { method: 'PATCH', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ runMode: 'sandbox' }) });
  if (!set.ok) { fail(`flow: the Itinerary could not be set to run in a sandbox frame (${set.status})`); return; }
  // Each document counts its own print() calls; the frame's afterprint is sent by hand (a real print sends it).
  const t = await plainTab(`window.print = () => { window.__printed = (window.__printed || 0) + 1; };`);
  const { cdp } = browser;
  t.frames = new Map();
  const RECORDER = `window.print = () => { window.__printed = (window.__printed || 0) + 1; };`;
  const hook = (m) => {
    if (m.method === 'Target.attachedToTarget' && m.sessionId === t.sid && m.params.targetInfo.type === 'iframe') {
      const sid = m.params.sessionId;
      t.frames.set(m.params.targetInfo.targetId, { url: m.params.targetInfo.url, sid });
      (async () => {
        await cdp.send('Page.enable', {}, sid).catch(() => {});
        await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: RECORDER }, sid).catch(() => {});
        await cdp.send('Runtime.runIfWaitingForDebugger', {}, sid).catch(() => {});
      })();
    }
    if (m.method === 'Target.targetInfoChanged' && t.frames.has(m.params.targetInfo.targetId)) t.frames.get(m.params.targetInfo.targetId).url = m.params.targetInfo.url;
    if (m.method === 'Target.detachedFromTarget' && m.sessionId === t.sid) for (const [k, v] of t.frames) if (v.sid === m.params.sessionId) t.frames.delete(k);
  };
  cdp.listeners.push(hook);
  await cdp.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }, t.sid);
  const F = (expr) => inFrame(t, '/m/travel/', expr);
  try {
    for (const c of S.cookies.admin || []) await cdp.send('Network.enable', {}, t.sid).then(() => cdp.send('Network.setCookie', { name: c.name, value: c.value, url: S.base, httpOnly: true }, t.sid));
    await cdp.send('Page.navigate', { url: `${S.base}/#join=${S.ctx.trip}` }, t.sid);
    await t.waitFor('.mf-docked .mf-titlebar');
    let framed = false;
    for (let i = 0; i < 60 && !framed; i++) { framed = await t.eval(`Boolean(document.querySelector('iframe[src*="/m/travel/"]'))`); if (!framed) await sleep(250); }
    if (!framed) { fail('flow: the Itinerary is not in a frame'); return; }
    const sandbox = await t.eval(`document.querySelector('iframe[src*="/m/travel/"]').getAttribute('sandbox')`);
    if (!/\ballow-modals\b/.test(sandbox || '')) fail(`flow: the frame's sandbox is "${sandbox}", without allow-modals`);
    await sleep(4000); // the frame has started and handed over its Settings, Share and Print
    await F(`(() => { window.__heard = 0; host.on('printed', () => { window.__heard += 1; }); return true; })()`);
    const pick = async () => {
      const had = await F('window.__printed || 0');
      await t.eval(`(() => { const f = document.querySelector('iframe[src*="/m/travel/"]').closest('.mf'); const b = [...f.querySelectorAll('.mf-titlebar [aria-haspopup]')].pop(); b.setAttribute('data-mp', 'menu'); return true; })()`);
      await t.click('[data-mp=menu]');
      await t.click('[role=menuitem]', 'Print');
      // The Itinerary's own sheet (what to include), in its frame: its Print.
      let pressed = false;
      for (let i = 0; i < 40 && !pressed; i++) {
        pressed = await F(`(() => { const b = [...document.querySelectorAll('dialog[open] button')].find((x) => /^\s*Print\s*$/.test(x.textContent)); if (b) b.click(); return Boolean(b); })()`);
        if (!pressed) await sleep(250);
      }
      if (!pressed) return false;
      for (let i = 0; i < 50; i++) { if ((await F('window.__printed || 0')) > had) return true; await sleep(100); }
      return true;
    };
    const STATE = `(() => { const h = document.documentElement; const g = (e) => getComputedStyle(e); return { printed: window.__printed || 0, heard: window.__heard || 0, cls: h.classList.contains('sdk-printing'), paper: h.hasAttribute('data-mf-printing'), mode: h.dataset.themeMode || null, page: g(h).getPropertyValue('--surface-page').trim(), bg: g(document.body).backgroundColor }; })()`;
    const HOST = `({ printed: window.__printed || 0, paper: document.documentElement.hasAttribute('data-mf-printing'), marked: document.querySelectorAll('.mf-printing, .mf-print-path, [data-mf-print-hide]').length })`;
    const before = await F(STATE);

    // 1. Print, then the frame's afterprint.
    if (!(await pick())) { fail('flow: the Itinerary\'s own Print sheet did not open in its frame'); return; }
    const on = await F(STATE);
    const host1 = await t.eval(HOST);
    if (on.printed !== 1) fail(`flow: the frame called its own print() ${on.printed} times, not once`);
    if (host1.printed) fail(`flow: the host page called print() ${host1.printed} times; only the frame prints`);
    if (host1.paper || host1.marked) fail(`flow: the host page changed while the frame printed (${JSON.stringify(host1)})`);
    if (!on.cls || !on.paper || on.mode !== 'light') fail(`flow: the frame's page is not on paper while it prints (${JSON.stringify(on)})`);
    await cdp.send('Emulation.setEmulatedMedia', { media: 'print' }, t.sid);
    const onPrint = await F(STATE);
    await cdp.send('Emulation.setEmulatedMedia', { media: '' }, t.sid);
    if (onPrint.bg !== 'rgb(255, 255, 255)') fail(`flow: the frame's page is ${onPrint.bg} on paper, not white`);
    await F(`(() => { window.dispatchEvent(new Event('afterprint')); return true; })()`);
    await sleep(300);
    const after = await F(STATE);
    if (after.cls || after.paper || after.mode !== before.mode || after.page !== before.page) fail(`flow: the frame's page was not put back after afterprint (${JSON.stringify(after)}, was ${JSON.stringify(before)})`);
    if (after.heard !== 1) fail(`flow: the module heard 'printed' ${after.heard} times after afterprint, not once`);
    await t.click('.mf-docked .mf-titlebar'); // the host stopped listening at print.end: nothing more is heard
    await sleep(300);
    if ((await F(STATE)).heard !== 1) fail('flow: the module heard \'printed\' again after the page was back');

    // 2. Print, then the person does something in the host page with no afterprint (a phone's print sheet).
    if (!(await pick())) { fail('flow: the second Print did not reach the frame'); return; }
    const on2 = await F(STATE);
    if (on2.printed !== 2 || !on2.cls) fail(`flow: the second Print did not put the frame on paper and print (${JSON.stringify(on2)})`);
    await t.click('.mf-docked .mf-titlebar');
    await sleep(400);
    const after2 = await F(STATE);
    if (after2.cls || after2.paper || after2.heard !== 2) fail(`flow: a click in the host page did not put the frame back and tell the module (${JSON.stringify(after2)})`);

    // 3. Unasked: a print.begin the person did not pick is refused.
    const unasked = await F(`new Promise((resolve) => { const tk = new URLSearchParams(location.search).get('tk'); const id = 990001; const on = (e) => { if (e.data && e.data.id === id) { removeEventListener('message', on); resolve(e.data.result); } }; addEventListener('message', on); parent.postMessage({ host: 1, tk, id, method: 'print.begin', params: {} }, '*'); setTimeout(() => resolve('no answer'), 3000); })`);
    if (unasked !== false) fail(`flow: an unasked print.begin was answered ${JSON.stringify(unasked)}, not false`);
    if ((await F(STATE)).printed !== 2) fail('flow: an unasked print.begin printed');
  } finally {
    cdp.listeners = cdp.listeners.filter((f) => f !== hook);
    await t.close();
  }
}

async function main() {
  const bin = findBrowser();
  if (!bin) { say('live part SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass; nothing was measured.'); return; }
  const shots = process.env.PRINT_SHOTS || '';
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'module-print-'));
  let server = null; let browser = null; let boot = null;
  try {
    boot = await bootSeeded('travel', dataDir, await freePort());
    server = boot.server;
    browser = await launch(bin);
    const { cdp } = browser;
    const plainTab = async (init = '') => {
      const t = new Tab(cdp, {});
      const { browserContextId } = await cdp.send('Target.createBrowserContext');
      t.contextId = browserContextId;
      const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
      const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
      t.targetId = targetId; t.sid = sessionId;
      for (const d of ['Page', 'Runtime']) await cdp.send(`${d}.enable`, {}, sessionId);
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);
      if (init) await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: init }, sessionId);
      return t;
    };
    const pdf = async (t, name) => {
      const bytes = Buffer.from((await cdp.send('Page.printToPDF', { paperWidth: 8.27, paperHeight: 11.69, printBackground: true, preferCSSPageSize: true }, t.sid)).data, 'base64');
      if (shots) fs.writeFileSync(path.join(shots, `${name}.pdf`), bytes);
      return bytes;
    };
    const t = await plainTab();
    try {
      await cdp.send('Page.navigate', { url: `${server.base}/healthz` }, t.sid);
      await sleep(500);

      // A shadow root's @page reaches no paper; the head's does.
      const size = async () => { const p = await pdfText(await pdf(t, 'probe')); return p[0] ? Math.round(p[0].w) : 0; };
      await t.eval(`(() => { document.documentElement.innerHTML = '<head></head><body><div id="h"></div></body>'; const r = document.getElementById('h').attachShadow({ mode: 'open' }); const s = document.createElement('style'); s.textContent = '@page { size: 100mm 100mm; }'; r.append(s, 'x'); return true; })()`);
      const inShadow = await size();
      await t.eval(`(() => { const s = document.createElement('style'); s.textContent = '@page { size: 100mm 100mm; }'; document.head.append(s); return true; })()`);
      const inHead = await size();
      if (Math.abs(inHead - 100 * MM) > 2) fail(`a head's @page size did not reach the paper (${inHead} pt wide)`);
      if (Math.abs(inShadow - 100 * MM) < 2) say('note: this Chromium applies a shadow root\'s @page; lifting it is harmless');

      // A module in the page: the app's own styles, a module frame, the module in a shadow root with the base styles and its own.
      const CASES = [['own-page', '@page { margin: 25mm; }', 25], ['@media-page', '@media print { @page { margin: 20mm; } }', 20], ['default', '', 12]];
      const starts = {};
      for (const [label, page] of CASES) {
        const setup = await t.eval(`(async () => {
          document.documentElement.innerHTML = '<head><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/sdk/system.css"></head><body class="in-space" style="margin:0"><div class="shell"><div class="mf mf-docked"><div class="mf-titlebar">Title</div><div class="mf-main"><div class="mf-content"><div class="module-holder"></div></div></div></div><aside>Beside</aside></div></body>';
          await new Promise((r) => { let n = 0; for (const l of document.querySelectorAll('link')) l.onload = () => { if (++n === 2) r(); }; setTimeout(r, 3000); });
          const holder = document.querySelector('.module-holder');
          const root = holder.attachShadow({ mode: 'open' });
          const base = document.createElement('style'); base.setAttribute('data-sdk-base', ''); base.textContent = await (await fetch('/sdk/system.css')).text();
          const own = document.createElement('style'); own.textContent = ${JSON.stringify(MODULE_CSS(page))};
          const body = document.createElement('div'); body.innerHTML = ${JSON.stringify(TABLE)};
          root.append(base, own, body);
          window.print = () => { window.__printed = (window.__printed || 0) + 1; };
          const A = await import('/module-actions.js');
          const sheets = [...root.styleSheets].filter((s) => !(s.ownerNode && s.ownerNode.hasAttribute('data-sdk-base')));
          window.__done = A.printFrame(document.querySelector('.mf'), { pageRules: A.pageRulesOf(sheets) }).then(() => { window.__back = true; });
          for (let i = 0; i < 40 && !window.__printed; i++) await new Promise((r) => setTimeout(r, 50));
          return { printed: window.__printed || 0, lifted: [...document.querySelectorAll('style[data-mf-print-page]')].map((s) => s.textContent) };
        })()`);
        if (!setup.printed) { fail(`page mode/${label}: printFrame never reached window.print`); continue; }
        if (page && setup.lifted.length !== 1) fail(`page mode/${label}: ${setup.lifted.length} lifted @page styles in the head while printing, not one`);
        if (!page && setup.lifted.length) fail(`page mode/${label}: a module with no @page had a style lifted (${setup.lifted[0]})`);
        if (setup.lifted.join('').includes('12mm')) fail(`page mode/${label}: the base styles' @page was lifted with the module's`);
        starts[label] = judge(`page mode/${label}`, await pdfText(await pdf(t, `page-${label}`)), ROWS);
        await t.eval(`(() => { document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); return true; })()`);
        await sleep(200);
        const back = await t.eval(`({ back: Boolean(window.__back), left: document.querySelectorAll('style[data-mf-print-page]').length, printing: document.documentElement.hasAttribute('data-mf-printing') })`);
        if (!back.back || back.left || back.printing) fail(`page mode/${label}: not put back after printing (${JSON.stringify(back)})`);
      }
      margins('page mode', starts, CASES);

      // A module in a frame, its own document as it prints itself: the base styles first and the module's own after, as the module
      // file route serves it, with what the SDK sets while it prints. The module keeps its page a screen tall on screen (a body that
      // scrolls); on paper it must run on.
      const sdkBase = read('public/sdk/system.css') + '\n' + read('public/sdk/host.css');
      const fstarts = {};
      for (const [label, page] of CASES) {
        const own = MODULE_CSS(page).replace(':host', 'body') + '\nhtml, body { height: 100%; overflow: hidden; margin: 0; }';
        await t.eval(`(() => { document.documentElement.innerHTML = ${JSON.stringify(`<head><style id="sdk-base">${sdkBase.replace(/<\/style/gi, '')}</style><style>${own}</style></head><body>${TABLE}</body>`)}; const h = document.documentElement; h.className = 'sdk-printing'; h.dataset.mfPrinting = ''; h.dataset.themeMode = 'light'; h.dataset.modeShown = 'light'; return true; })()`);
        fstarts[label] = judge(`frame/${label}`, await pdfText(await pdf(t, `frame-${label}`)), ROWS);
      }
      margins('frame', fstarts, CASES);
    } finally { await t.close(); }

    // The flow in a real frame: the Itinerary set to run in a sandbox frame on a space's page, its Print picked from the title bar's
    // menu, then its own sheet's Print, with window.print stood in for in every document (so nothing really prints).
    await flow(boot, browser, plainTab);
    say(`live part ran${shots ? `; PDFs in ${shots}` : ''}`);
  } catch (e) {
    fail(`live part: ${e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e}`);
  } finally {
    if (browser) { try { browser.child.kill(); } catch { /* gone */ } }
    if (server) await stopServer(server);
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* left */ }
  }
}

await main();
if (failures.length) { for (const f of failures) console.error('check-module-print: FAIL', f); process.exit(1); }
say('ok');
process.exit(0);
