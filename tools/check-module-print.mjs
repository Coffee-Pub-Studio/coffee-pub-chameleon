// check-module-print.mjs: a module's Print lays its own page out as pages (documentation/plans/plan-print-own-page.md, GitHub #1657).
//   1. Read from the files, no browser:
//      - the print block of system.css gives every sheet core's default margin (@page { margin: 12mm }) and holds no colour;
//      - printFrame (public/module-actions.js) puts a module in the page's own @page rules (pageRulesOf) in the head while it prints
//        and takes them out after; module-host.js hands it the module's own sheets, never the base styles (data-sdk-base).
//   2. Live (headless Chromium, a throwaway server for the app's own files):
//      - a shadow root's @page reaches no paper, the head's does (why the rules are lifted);
//      - a module in the page: a fixture module (a shadow root with the base styles and its own) with an 80-row table whose rows are
//        break-inside: avoid, printed by printFrame with window.print stood in for, and turned into an A4 PDF while it is "printing"
//        (Page.printToPDF): every row once and whole on one sheet, the head on every sheet, no blank sheet, its @page margin used;
//        without an @page of its own, core's 12 mm; and once put back, no lifted style is left.
// PRINT_SHOTS=<folder> keeps the PDFs. Usage: node tools/check-module-print.mjs. No Chromium: the live part is SKIPPED (not a pass).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBrowser, launch, freePort, startServer, stopServer, Tab, sleep } from './shots.mjs';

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

async function main() {
  const bin = findBrowser();
  if (!bin) { say('live part SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass; nothing was measured.'); return; }
  const shots = process.env.PRINT_SHOTS || '';
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'module-print-'));
  let server = null; let browser = null;
  try {
    server = await startServer(dataDir, await freePort(), 'first');
    browser = await launch(bin);
    const { cdp } = browser;
    const plainTab = async () => {
      const t = new Tab(cdp, {});
      const { browserContextId } = await cdp.send('Target.createBrowserContext');
      t.contextId = browserContextId;
      const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
      const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
      t.targetId = targetId; t.sid = sessionId;
      for (const d of ['Page', 'Runtime']) await cdp.send(`${d}.enable`, {}, sessionId);
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 800, deviceScaleFactor: 1, mobile: false }, sessionId);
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
          document.documentElement.innerHTML = '<head><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/sdk/system.css"></head><body style="margin:0"><div class="shell"><div class="mf mf-docked"><div class="mf-titlebar">Title</div><div class="mf-main"><div class="mf-content"><div class="module-holder"></div></div></div></div><aside>Beside</aside></div></body>';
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
    } finally { await t.close(); }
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
