#!/usr/bin/env node
/*
 * check-find-bar.mjs -- the shared find bar (host.ui.findBar; issue #1355). The frame draws the bar (public/module-frame.js), the
 * SDK runs the module's adapter (public/sdk/host.js, createFindSession) and public/module-host.js (createFrameBands) carries the
 * calls and the 'find' event between them. Two parts.
 *   1. Node only: the session, sliced out of public/sdk/host.js between its "find:start" and "find:end" markers, with a small
 *      adapter over an array of texts that matches with host.util.text.ranges; and the bar's pure rules (public/module-chrome.js:
 *      cleanFindState, findCountText, findReplacedText, findQuery). This fails when: typing does not find and count; Next after the
 *      last match or Previous before the first does not wrap; a replace does not show the match after it, or loops on a new text
 *      that holds the words again; Replace all does not run for every match, the last first, or does not use the adapter's
 *      replaceAll; canReplace() false, or no replace, still offers Replace; start(list) is not where it begins; close leaves marks;
 *      refresh() loses its place; an adapter that throws breaks the bar.
 *   2. Chromium over the DevTools protocol: the real frame, the real createFrameBands and the real SDK (a module in the page) on
 *      a page of their own, at 1280, 390 and 320 px, light and dark. This fails when: Ctrl+F with no find bar registered is taken
 *      from the browser; with one it does not open the bar with the keyboard in the box; the count is not "1 of 4" after typing,
 *      "No matches" for words that are not there; Enter is not Next (wrapping) or Shift+Enter Previous; Replace and Replace all do
 *      not change the text and the count, or Replace all is not read out; a control has no accessible name or the count is not a
 *      polite live region; a button switched off while it holds the keyboard (Replace all, once nothing matches) drops it; the page or the bar scrolls sideways, a control reaches past the frame, or on a phone a button is
 *      smaller than 44 px or the Replace group is not on a second row; Escape does not close the bar, take the marks away and put
 *      the keyboard back where it was; a reading view (canReplace false) shows Replace; the bar's surface is not the toolbar's.
 * This page has no theme of its own (/theme.css is the server's), so "light" and "dark" here are the page's mode attribute over
 * the built-in tokens; the light theme's colours are looked at on a running server, not here.
 * The browser part is skipped, and said so, when there is no Chromium (set CHROME_PATH). A skip is not a pass.
 * Usage: node tools/check-find-bar.mjs [--shots=<folder>] (also writes a picture of each width and mode there).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { findBrowser, launch, Tab, sleep } from './shots.mjs';
import { waitFor } from './lib/wait.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = (process.argv.find((a) => a.startsWith('--shots=')) || '').slice(8);
const failures = [];
let passed = 0;
const ok = (c, m) => { if (c) passed += 1; else failures.push(m); };
async function test(name, fn) { try { await fn(); passed += 1; } catch (err) { failures.push(`${name}: ${err.message}`); } }

// ---- 1. Node: the session and the pure rules ----
const sdk = fs.readFileSync(path.join(ROOT, 'public', 'sdk', 'host.js'), 'utf8');
const from = sdk.indexOf('// find:start');
const to = sdk.indexOf('// find:end');
ok(from > 0 && to > from, 'public/sdk/host.js has its find:start and find:end markers');
const quiet = { error() {} }; // an adapter that throws is logged; not here
const createFindSession = new Function('console', `${sdk.slice(from, to)}\nreturn createFindSession;`)(quiet);
const win = { addEventListener() {}, location: { search: '' } };
win.parent = win;
new Function('window', 'document', sdk)(win, { createElement: (tag) => ({ tag }) });
const text = win.createHost({ call: async () => ({}), root: { appendChild() {} }, rootElement: {} }).host.util.text;

const copy = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'check-find-bar-')), 'module-chrome.mjs');
fs.copyFileSync(path.join(ROOT, 'public/module-chrome.js'), copy);
const R = await import(pathToFileURL(copy).href);
fs.rmSync(path.dirname(copy), { recursive: true, force: true });

// The stand-in module: lines of text; a match is { line, start, end }.
function fakeModule(lines, extra = {}) {
  const m = { lines: lines.slice(), marks: null, current: -1, cleared: 0, replaced: [] };
  m.adapter = {
    matches: (q) => m.lines.flatMap((t, line) => text.ranges(q, t).map((r) => ({ line, ...r }))),
    mark: (list, current) => { m.marks = list; m.current = current; },
    clear: () => { m.marks = null; m.current = -1; m.cleared += 1; },
    replace: (match, t) => { m.replaced.push(match); m.lines[match.line] = m.lines[match.line].slice(0, match.start) + t + m.lines[match.line].slice(match.end); },
    ...extra,
  };
  return m;
}
const LINES = ['The cat sat.', 'A cat and a CAT.', 'No dog here, only a Cat'];
const session = (m) => { const said = []; return { s: createFindSession(m.adapter, (state) => said.push(state)), said, last: () => said[said.length - 1] }; };

await test('typing finds and counts, in any case', async () => {
  const m = fakeModule(LINES);
  const { s, last } = session(m);
  await s.on({ op: 'open', value: '' });
  assert.deepEqual(last(), { count: 0, current: -1, replace: true });
  await s.on({ op: 'query', value: 'cat' });
  assert.deepEqual(last(), { count: 4, current: 0, replace: true });
  assert.equal(m.marks.length, 4);
  assert.equal(m.current, 0);
  await s.on({ op: 'query', value: 'zebra' });
  assert.deepEqual(last(), { count: 0, current: -1, replace: true });
  assert.equal(m.marks, null, 'nothing matches: the marks are cleared');
});
await test('Next and Previous wrap', async () => {
  const m = fakeModule(LINES);
  const { s, last } = session(m);
  await s.on({ op: 'open', value: 'cat' });
  for (const want of [1, 2, 3, 0]) { await s.on({ op: 'next' }); assert.equal(last().current, want); }
  await s.on({ op: 'prev' });
  assert.equal(last().current, 3, 'Previous before the first is the last');
  assert.equal(m.current, 3, 'the adapter is told which one is shown');
});
await test('a step before open, or with no matches, does nothing', async () => {
  const m = fakeModule(LINES);
  const { s, said } = session(m);
  await s.on({ op: 'next' });
  await s.on({ op: 'query', value: 'cat' });
  await s.on({ op: 'replace', text: 'x' });
  assert.equal(said.length, 0);
  assert.deepEqual(m.lines, LINES);
});
await test('Replace changes the one shown and shows the next', async () => {
  const m = fakeModule(LINES);
  const { s, last } = session(m);
  await s.on({ op: 'open', value: 'cat' });
  await s.on({ op: 'next' });
  await s.on({ op: 'replace', text: 'dog' });
  assert.equal(m.lines[1], 'A dog and a CAT.');
  assert.deepEqual(last(), { count: 3, current: 1, replace: true, replaced: 1 });
  assert.equal(m.marks[m.current].line, 1, 'the match after the replaced one is shown');
  await s.on({ op: 'next' });
  await s.on({ op: 'replace', text: 'dog' });
  assert.deepEqual(last(), { count: 2, current: 0, replace: true, replaced: 1 }, 'after the last one, the first again');
});
await test('Replace steps over matches inside the new text', async () => {
  const m = fakeModule(['a b a']);
  const { s, last } = session(m);
  await s.on({ op: 'open', value: 'a' });
  await s.on({ op: 'replace', text: 'aa' });
  assert.equal(m.lines[0], 'aa b a');
  assert.equal(last().count, 3);
  assert.equal(last().current, 2, 'the two new matches are stepped over');
  await s.on({ op: 'replace', text: 'aa' });
  assert.equal(m.lines[0], 'aa b aa');
});
await test('Replace all runs for every match, the last first', async () => {
  const m = fakeModule(LINES);
  const { s, last } = session(m);
  await s.on({ op: 'open', value: 'cat' });
  await s.on({ op: 'replaceAll', text: 'parrot' });
  assert.deepEqual(m.lines, ['The parrot sat.', 'A parrot and a parrot.', 'No dog here, only a parrot']);
  assert.deepEqual(m.replaced.map((r) => `${r.line}:${r.start}`), ['2:20', '1:12', '1:2', '0:4']);
  assert.deepEqual(last(), { count: 0, current: -1, replace: true, replaced: 4 });
});
await test('the adapter\'s own replaceAll is used, and an async replace is waited for', async () => {
  let all = null;
  const m = fakeModule(LINES, { replaceAll: async (list, t) => { await sleep(5); all = { n: list.length, t }; m.lines = m.lines.map((l) => l.replace(/cat/gi, t)); return 3; } });
  const { s, last } = session(m);
  await s.on({ op: 'open', value: 'cat' });
  s.on({ op: 'replaceAll', text: 'x' });
  await s.on({ op: 'next' }); // queued behind the replace
  assert.deepEqual(all, { n: 4, t: 'x' });
  assert.equal(m.replaced.length, 0);
  assert.equal(last().count, 0);
});
await test('a replace that answers false, or throws, is not counted', async () => {
  const m = fakeModule(LINES, { replace: () => false });
  const { s, last } = session(m);
  await s.on({ op: 'open', value: 'cat' });
  await s.on({ op: 'replace', text: 'x' });
  assert.deepEqual(last(), { count: 4, current: 0, replace: true });
  const t = fakeModule(LINES, { replace: () => { throw new Error('no'); } });
  const b = session(t);
  await b.s.on({ op: 'open', value: 'cat' });
  await b.s.on({ op: 'replaceAll', text: 'x' });
  assert.deepEqual(b.last(), { count: 4, current: 0, replace: true });
});
await test('no replace, or canReplace() false: the bar offers none', async () => {
  const m = fakeModule(LINES, { replace: undefined });
  const a = session(m);
  await a.s.on({ op: 'open', value: 'cat' });
  assert.equal(a.last().replace, false);
  let may = false;
  const n = fakeModule(LINES, { canReplace: () => may });
  const b = session(n);
  await b.s.on({ op: 'open', value: 'cat' });
  assert.equal(b.last().replace, false);
  await b.s.on({ op: 'replace', text: 'x' });
  await b.s.on({ op: 'replaceAll', text: 'x' });
  assert.deepEqual(n.lines, LINES, 'and a replace sent anyway changes nothing');
  may = true;
  await b.s.refresh();
  assert.equal(b.last().replace, true, 'refresh() asks again');
});
await test('start(list) says where to begin', async () => {
  const m = fakeModule(LINES, { start: () => 2 });
  const { s, last } = session(m);
  await s.on({ op: 'open', value: 'cat' });
  assert.equal(last().current, 2);
  const bad = fakeModule(LINES, { start: () => 99 });
  const b = session(bad);
  await b.s.on({ op: 'open', value: 'cat' });
  assert.equal(b.last().current, 0, 'out of range: the first');
});
await test('refresh() looks again and keeps its place; close clears the marks', async () => {
  const m = fakeModule(LINES);
  const { s, last, said } = session(m);
  await s.on({ op: 'open', value: 'cat' });
  await s.on({ op: 'next' });
  await s.on({ op: 'next' });
  m.lines.push('one more cat');
  await s.refresh();
  assert.deepEqual(last(), { count: 5, current: 2, replace: true });
  const before = m.cleared;
  await s.on({ op: 'close' });
  assert.equal(m.cleared, before + 1);
  assert.equal(s.isOpen(), false);
  const n = said.length;
  await s.refresh();
  await s.on({ op: 'next' });
  assert.equal(said.length, n, 'closed: nothing more is said');
});
await test('an adapter that throws does not break the bar', async () => {
  const m = fakeModule(LINES, { matches: () => { throw new Error('boom'); }, mark: () => { throw new Error('boom'); } });
  const { s, last } = session(m);
  await s.on({ op: 'open', value: 'cat' });
  assert.deepEqual(last(), { count: 0, current: -1, replace: true });
  const odd = fakeModule(LINES, { matches: () => 'not a list' });
  const b = session(odd);
  await b.s.on({ op: 'open', value: 'cat' });
  assert.equal(b.last().count, 0);
});
await test('the bar\'s pure rules', () => {
  assert.deepEqual(R.cleanFindState(null), { count: 0, current: -1, replace: false });
  assert.deepEqual(R.cleanFindState({ count: 12, current: 2, replace: true, replaced: 1 }), { count: 12, current: 2, replace: true, replaced: 1 });
  assert.deepEqual(R.cleanFindState({ count: '3', current: 9, replace: 'yes' }), { count: 3, current: 2, replace: false });
  assert.deepEqual(R.cleanFindState({ count: -4, current: 2 }), { count: 0, current: -1, replace: false });
  assert.deepEqual(R.cleanFindState({ count: 1e9, current: -5 }), { count: R.FIND_LIMITS.count, current: 0, replace: false });
  assert.deepEqual(R.cleanFindState({ count: 2.9, current: NaN }), { count: 2, current: 0, replace: false });
  assert.equal(R.findCountText('', { count: 3, current: 0 }), '');
  assert.equal(R.findCountText('   ', { count: 3, current: 0 }), '');
  assert.equal(R.findCountText('cat', { count: 0 }), 'No matches');
  assert.equal(R.findCountText('cat', { count: 12, current: 2 }), '3 of 12');
  assert.equal(R.findReplacedText(3), 'Replaced 3.');
  assert.equal(R.findReplacedText(0), '');
  assert.equal(R.findQuery('a\nb\u0000c'), 'a b c');
  assert.equal(R.findQuery('x'.repeat(500)).length, R.FIND_LIMITS.query);
  assert.equal(R.findQuery(12), '');
});
await test('host.ui.findBar needs an adapter', () => {
  const calls = [];
  const built = win.createHost({ call: async (method, params) => { calls.push([method, params]); return true; }, root: { appendChild() {}, activeElement: null }, rootElement: { addEventListener() {}, removeEventListener() {} } });
  assert.throws(() => built.host.ui.findBar({}), /needs an adapter with matches, mark and clear/);
  assert.throws(() => built.host.ui.findBar(null), /needs an adapter/);
  const m = fakeModule(LINES);
  const bar = built.host.ui.findBar(m.adapter);
  assert.deepEqual(Object.keys(bar).sort(), ['close', 'destroy', 'isOpen', 'onToggle', 'open', 'refresh', 'toggle']);
  assert.deepEqual(calls[calls.length - 1], ['find.offer', { on: true, replace: true }]);
  bar.destroy();
  assert.deepEqual(calls[calls.length - 1], ['find.offer', { on: false }]);
});
await test('the handle tells when the bar is open: isOpen, onToggle, toggle, close, destroy', async () => {
  let hear = null;
  const sent = [];
  const built = win.createHost({ call: async (method, params) => { sent.push(method); return true; }, root: { appendChild() {}, activeElement: null }, rootElement: { addEventListener() {}, removeEventListener() {} } });
  const bar = built.host.ui.findBar(fakeModule(LINES).adapter);
  const seen = [];
  const stop = bar.onToggle((v) => seen.push(v));
  assert.equal(bar.isOpen(), false);
  built.emit('find', { op: 'open', value: '' });
  assert.equal(bar.isOpen(), true, 'the frame opened it');
  built.emit('find', { op: 'open', value: '' });
  built.emit('find', { op: 'close' });
  assert.equal(bar.isOpen(), false, 'Escape or the X closed it');
  assert.deepEqual(seen, [true, false], 'once per change');
  built.emit('find', { op: 'open', value: '' });
  assert.equal(await bar.toggle(), true);
  assert.ok(sent.includes('find.close'), 'toggle on an open bar closes it');
  assert.equal(bar.isOpen(), false);
  assert.equal(await bar.toggle('cat'), true);
  assert.equal(sent[sent.length - 1], 'find.open', 'toggle on a closed bar opens it');
  stop();
  built.emit('find', { op: 'close' });
  assert.deepEqual(seen, [true, false, true, false], 'an unsubscribed function hears nothing more');
  const later = [];
  bar.onToggle((v) => later.push(v));
  built.emit('find', { op: 'open', value: '' });
  bar.destroy();
  assert.deepEqual(later, [true, false], 'destroy() closes it, told');
  assert.equal(bar.isOpen(), false);
  assert.equal(bar.onToggle(null)(), undefined, 'a non-function is ignored');
});

// ---- 2. Chromium: the frame, the bands and the SDK together ----
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const PAGE = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><script src="/theme-head.js"></script><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/sdk/system.css"><style>html, body { margin: 0; } #mount { height: 520px; display: flex; } #mount > .mf { flex: 1 1 auto; } mark.now { outline: 2px solid currentColor; }</style></head><body><div id="mount"></div><script src="/sdk/host.js" data-host-sdk></script></body></html>';
// The page's stand-in module: lines of text in the frame's content, drawn again with <mark> around each match.
const SETUP = `(async () => {
  const [{ createModuleFrame }, { createFrameBands }] = await Promise.all([import('/module-frame.js'), import('/module-host.js')]);
  const box = document.createElement('div');
  const start = document.createElement('button');
  start.type = 'button'; start.id = 'start'; start.textContent = 'A button in the module';
  const lines = document.createElement('div');
  box.append(start, lines);
  const M = window.__m = { lines: ${JSON.stringify(LINES)}, marks: null, current: -1, may: true, taken: null };
  const draw = () => {
    lines.textContent = '';
    M.lines.forEach((t, line) => {
      const p = document.createElement('p');
      let at = 0;
      (M.marks || []).forEach((k, i) => {
        if (k.line !== line) return;
        p.append(t.slice(at, k.start));
        const mk = document.createElement('mark');
        mk.textContent = t.slice(k.start, k.end);
        if (i === M.current) mk.className = 'now';
        p.append(mk);
        at = k.end;
      });
      p.append(t.slice(at));
      lines.append(p);
    });
  };
  draw();
  let bands = null;
  let emit = () => {};
  const frame = createModuleFrame({ title: 'Documents', variant: 'page', content: box, toolbar: [{ type: 'button', id: 'b', label: 'Bold', icon: 'bold', kind: 'secondary' }], onAction: (e) => bands.event(e) });
  bands = createFrameBands(frame, { send: (event, data) => emit(event, data) });
  document.getElementById('mount').append(frame.el);
  const built = window.createHost({
    call: async (method, params) => (method === 'find.offer' ? bands.findOffer(params) : method === 'find.open' ? bands.findOpen(params) : method === 'find.state' ? bands.findState(params) : method === 'find.close' ? bands.findClose() : {}),
    root: document, rootElement: document.documentElement, elementAt: (pt) => document.elementFromPoint(pt.x, pt.y), applyTheme: () => {},
  });
  emit = built.emit;
  const host = built.host;
  window.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') M.taken = e.defaultPrevented; });
  M.register = () => {
    M.bar = host.ui.findBar({
      matches: (q) => M.lines.flatMap((t, line) => host.util.text.ranges(q, t).map((r) => ({ line, ...r }))),
      mark: (list, current) => { M.marks = list; M.current = current; draw(); },
      clear: () => { M.marks = null; M.current = -1; draw(); },
      replace: (k, t) => { M.lines[k.line] = M.lines[k.line].slice(0, k.start) + t + M.lines[k.line].slice(k.end); },
      canReplace: () => M.may,
    });
    M.toggled = [];
    M.bar.onToggle((v) => M.toggled.push(v));
  };
  M.reset = () => { M.lines = ${JSON.stringify(LINES)}; draw(); };
  await document.fonts.ready;
  return true;
})()`;
const STATE = `(() => {
  const bar = document.querySelector('.mf-find');
  const frame = document.querySelector('.mf').getBoundingClientRect();
  const q = (s) => bar.querySelector(s);
  const shown = (e) => Boolean(e && e.getClientRects().length);
  const controls = [...bar.querySelectorAll('button, input')].filter(shown);
  const rect = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, w: r.width, h: r.height }; };
  const a = document.activeElement;
  return {
    open: !bar.hidden,
    focus: a ? (a.id || a.getAttribute('aria-label') || a.className || a.tagName) : '',
    count: q('.mf-find-count') ? q('.mf-find-count').textContent : null,
    live: q('.mf-find-count') ? q('.mf-find-count').getAttribute('aria-live') : null,
    said: document.querySelector('.mf > .visually-hidden').textContent,
    names: controls.map((c) => c.getAttribute('aria-label') || c.textContent.trim()),
    swap: shown(q('.mf-find-swap')),
    prevOff: q('.mf-find-prev') ? q('.mf-find-prev').disabled : null,
    oneOff: q('.mf-find-one') ? q('.mf-find-one').disabled : null,
    marks: document.querySelectorAll('.mf-content mark').length,
    now: [...document.querySelectorAll('.mf-content mark')].findIndex((m) => m.className === 'now'),
    lines: window.__m.lines,
    taken: window.__m.taken,
    pageWide: document.documentElement.scrollWidth - window.innerWidth,
    closeAt: shown(q('.mf-find-close')) ? rect(q('.mf-find-close')) : null,
    lookAt: shown(q('.mf-find-look')) ? rect(q('.mf-find-look')) : null,
    frameR: frame.right,
    arrow: bar.querySelectorAll('.fa-arrow-left').length,
    xmark: q('.mf-find-close .fa-xmark') ? 1 : 0,
    toggled: window.__m.toggled,
    open2: window.__m.bar ? window.__m.bar.isOpen() : null,
    barWide: bar.scrollWidth - bar.clientWidth,
    past: controls.filter((c) => { const r = rect(c); return r.r > frame.right + 0.5 || r.l < frame.left - 0.5; }).length,
    small: controls.filter((c) => c.tagName === 'BUTTON').map(rect).filter((r) => r.h < 43.5 || r.w < 43.5).length,
    rows: shown(q('.mf-find-swap')) ? Math.round(rect(q('.mf-find-swap')).t - rect(q('.mf-find-look')).t) : 0,
    surface: getComputedStyle(bar).backgroundColor,
    toolbar: getComputedStyle(document.querySelector('.mf-toolbar')).backgroundColor,
    phone: document.documentElement.hasAttribute('data-phone'),
  };
})()`;

const bin = findBrowser();
let note = '';
if (!bin) note = ' (browser part SKIPPED: no Chromium found; set CHROME_PATH. This is not a pass)';
else {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/t.html') { res.setHeader('content-type', 'text/html'); res.end(PAGE); return; }
    const root = path.join(ROOT, 'public');
    const file = path.join(root, path.normalize(url.pathname).replace(/^(\.\.[/\\])+/, ''));
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.statusCode = 404; res.end(); return; }
    res.setHeader('content-type', TYPES[path.extname(file)] || 'application/octet-stream');
    res.end(fs.readFileSync(file));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const { cdp, child, dir } = await launch(bin);
  try {
    for (const [width, mode] of [[1280, 'light'], [1280, 'dark'], [390, 'light'], [390, 'dark'], [320, 'light']]) {
      const L = `${width} ${mode}`;
      const tab = new Tab(cdp, {});
      await tab.open(width, mode);
      await cdp.send('Page.navigate', { url: `${base}/t.html` }, tab.sid);
      await waitFor(() => tab.eval("document.readyState === 'complete' && typeof window.createHost === 'function'").catch(() => false), { what: `${L}: the page to load` });
      await tab.eval(SETUP);
      const state = () => tab.eval(STATE);
      const until = (fn, what) => waitFor(async () => { const s = await state(); return fn(s) ? s : null; }, { what: `${L}: ${what}`, timeoutMs: 8000 }).catch((err) => { failures.push(err.message); return state(); });
      const key = async (k, code, vk, modifiers = 0) => {
        await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: k, code, windowsVirtualKeyCode: vk, modifiers }, tab.sid);
        await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, modifiers }, tab.sid);
      };
      const ctrlF = () => key('f', 'KeyF', 70, 2);
      const enter = (shift = false) => key('Enter', 'Enter', 13, shift ? 8 : 0);
      const type = (t) => cdp.send('Input.insertText', { text: t }, tab.sid);
      const phone = width <= 640;

      // No find bar registered: Ctrl+F is the browser's.
      await tab.eval("document.getElementById('start').focus()");
      await ctrlF();
      await sleep(300); // proving nothing happens: a fixed short wait
      let s = await state();
      ok(!s.open && s.taken === false, `${L}: with no find bar registered Ctrl+F is left to the browser (open ${s.open}, taken ${s.taken})`);
      ok(s.phone === phone, `${L}: the page ${phone ? 'is' : 'is not'} marked as a phone`);

      // Registered: Ctrl+F opens the bar, the keyboard in the box.
      await tab.eval('window.__m.register()');
      await tab.eval("document.getElementById('start').focus()");
      await ctrlF();
      s = await until((x) => x.open && x.focus === 'Find', 'Ctrl+F to open the bar with the keyboard in the Find box');
      ok(s.open && s.focus === 'Find' && s.taken === true, `${L}: Ctrl+F opens the bar, focus in Find, the key taken (${JSON.stringify([s.open, s.focus, s.taken])})`);
      ok(s.count === '' && s.prevOff === true && s.oneOff === true, `${L}: an empty box shows no count, and Previous and Replace are off`);
      ok(s.live === 'polite', `${L}: the count is a polite live region`);
      ok(JSON.stringify(s.names) === JSON.stringify(['Find', 'Previous match', 'Next match', 'Replace with', 'Replace', 'Replace all', 'Close find']), `${L}: every control has its name, in order (${JSON.stringify(s.names)})`);

      // Typing: the count, the marks.
      await type('cat');
      s = await until((x) => x.count === '1 of 4', 'the count "1 of 4" after typing');
      ok(s.count === '1 of 4' && s.marks === 4 && s.now === 0, `${L}: typing finds 4 and shows the first (${JSON.stringify([s.count, s.marks, s.now])})`);
      ok(s.pageWide <= 0 && s.barWide <= 0 && s.past === 0, `${L}: nothing scrolls sideways or reaches past the frame (page ${s.pageWide}, bar ${s.barWide}, past ${s.past})`);
      if (phone) {
        ok(s.small === 0, `${L}: every button in the bar is at least 44 px (${s.small} smaller)`);
        ok(s.rows >= 40, `${L}: the Replace group is on a second row (${s.rows}px lower)`);
      } else ok(s.rows === 0, `${L}: the Replace group is on the same row (${s.rows}px lower)`);
      ok(s.arrow === 0 && s.xmark === 1, `${L}: Close is an X, there is no back arrow (arrow ${s.arrow}, x ${s.xmark})`);
      ok(s.closeAt && Math.abs((s.closeAt.t + s.closeAt.h / 2) - (s.lookAt.t + s.lookAt.h / 2)) < 2, `${L}: Close is on the first row, level with Find (${JSON.stringify([s.closeAt, s.lookAt])})`);
      ok(s.closeAt && s.closeAt.l >= s.lookAt.r - 1 && s.frameR - s.closeAt.r < 24, `${L}: Close is after Next, at the right end of the bar (${Math.round(s.frameR - (s.closeAt || { r: 0 }).r)} px from the edge)`);
      ok(s.open2 === true && JSON.stringify(s.toggled) === '[true]', `${L}: isOpen() is true and onToggle heard the open (${JSON.stringify([s.open2, s.toggled])})`);
      if (phone) ok(s.closeAt && s.closeAt.h >= 43.5 && s.closeAt.w >= 43.5, `${L}: Close is 44 px on a phone`);
      ok(s.surface === s.toolbar, `${L}: the bar's surface is the toolbar's token (${s.surface}, the toolbar ${s.toolbar})`);
      if (SHOTS) {
        fs.mkdirSync(SHOTS, { recursive: true });
        const shot = await cdp.send('Page.captureScreenshot', { format: 'png' }, tab.sid);
        fs.writeFileSync(path.join(SHOTS, `find-bar-check-${width}-${mode}.png`), Buffer.from(shot.data, 'base64'));
      }

      // Enter is Next and wraps; Shift+Enter is Previous and wraps.
      for (const want of ['2 of 4', '3 of 4', '4 of 4', '1 of 4']) {
        await enter();
        s = await until((x) => x.count === want, `Enter to reach "${want}"`);
        ok(s.count === want, `${L}: Enter is Next: "${want}" (${s.count})`);
      }
      await enter(true);
      s = await until((x) => x.count === '4 of 4', 'Shift+Enter to wrap to "4 of 4"');
      ok(s.count === '4 of 4' && s.now === 3, `${L}: Shift+Enter is Previous and wraps to the last (${s.count}, mark ${s.now})`);
      await tab.click('.mf-find-next');
      s = await until((x) => x.count === '1 of 4', 'the Next button to wrap to "1 of 4"');
      ok(s.count === '1 of 4', `${L}: the Next button wraps to the first (${s.count})`);
      await tab.click('.mf-find-prev');
      s = await until((x) => x.count === '4 of 4', 'the Previous button');
      await tab.click('.mf-find-next');
      await until((x) => x.count === '1 of 4', 'the Next button again');

      // Replace one, then all.
      await tab.click('.mf-find-swap input');
      await type('dog');
      await tab.click('.mf-find-one');
      s = await until((x) => x.count === '1 of 3', 'Replace to leave "1 of 3"');
      ok(s.count === '1 of 3' && s.lines[0] === 'The dog sat.' && s.marks === 3, `${L}: Replace changes the one shown and shows the next (${JSON.stringify([s.count, s.lines[0], s.marks])})`);
      ok(s.said === 'Replaced 1.', `${L}: a replace is read out (${JSON.stringify(s.said)})`);
      await tab.click('.mf-find-all');
      s = await until((x) => x.count === 'No matches', 'Replace all to leave "No matches"');
      ok(s.count === 'No matches' && s.marks === 0 && s.lines.join('|') === 'The dog sat.|A dog and a dog.|No dog here, only a dog', `${L}: Replace all changes every match (${JSON.stringify(s.lines)})`);
      ok(s.said === 'Replaced 3.', `${L}: Replace all is read out (${JSON.stringify(s.said)})`);
      ok(s.prevOff === true && s.oneOff === true, `${L}: with no matches Previous and Replace are off`);
      ok(s.focus === 'Find', `${L}: Replace all, switched off under the keyboard, hands it to the Find box (${s.focus})`);

      // Escape: closed, no marks, the keyboard back where it was.
      await tab.eval('window.__m.reset()');
      await tab.click('.mf-find-field input');
      await tab.eval("(() => { const i = document.querySelector('.mf-find-field input'); i.select(); })()");
      await type('dog');
      s = await until((x) => x.count === '1 of 1', 'a new search after the texts changed');
      ok(s.count === '1 of 1' && s.marks === 1, `${L}: new words in the box are a new search (${s.count})`);
      await tab.key('Escape');
      s = await until((x) => !x.open && x.focus === 'start', 'Escape to close the bar and give the keyboard back');
      ok(!s.open && s.marks === 0 && s.focus === 'start', `${L}: Escape closes, the marks go, focus is back on the module's button (${JSON.stringify([s.open, s.marks, s.focus])})`);
      ok(s.open2 === false && JSON.stringify(s.toggled) === '[true,false]', `${L}: Escape: isOpen() false, onToggle heard the close (${JSON.stringify([s.open2, s.toggled])})`);

      // A reading view: no Replace. The Close button closes too.
      await tab.eval('window.__m.may = false');
      await ctrlF();
      s = await until((x) => x.open && x.focus === 'Find' && !x.swap, 'the bar to open without Replace');
      ok(s.open && !s.swap && JSON.stringify(s.names) === JSON.stringify(['Find', 'Previous match', 'Next match', 'Close find']), `${L}: canReplace() false: no Replace (${JSON.stringify(s.names)})`);
      await tab.click('.mf-find-close');
      s = await until((x) => !x.open, 'the Close button to close the bar');
      ok(!s.open && s.focus === 'start', `${L}: Close closes and gives the keyboard back (${s.focus})`);
      ok(s.open2 === false && JSON.stringify(s.toggled) === '[true,false,true,false]', `${L}: the X: isOpen() false, onToggle heard it (${JSON.stringify(s.toggled)})`);
      ok(s.closeAt === null || !s.open, `${L}: the closed bar is not drawn`);

      // toggle() opens and closes; close() and destroy() are heard too.
      const via = async (code) => { await tab.eval(`(window.__m.bar.${code}, true)`); };
      await via('toggle()');
      s = await until((x) => x.open && x.open2 === true, 'toggle() to open the bar');
      ok(s.open && s.open2 === true && s.focus === 'Find', `${L}: toggle() opens a closed bar (${JSON.stringify([s.open, s.open2, s.focus])})`);
      await via('toggle()');
      s = await until((x) => !x.open && x.open2 === false, 'toggle() to close the bar');
      ok(!s.open && s.open2 === false && JSON.stringify(s.toggled) === '[true,false,true,false,true,false]', `${L}: toggle() closes an open bar (${JSON.stringify(s.toggled)})`);
      await via('open()');
      await until((x) => x.open && x.open2 === true, 'open()');
      await via('close()');
      s = await until((x) => !x.open && x.open2 === false, 'close()');
      ok(!s.open && JSON.stringify(s.toggled) === '[true,false,true,false,true,false,true,false]', `${L}: close() is heard (${JSON.stringify(s.toggled)})`);

      // The keyboard order: Find, Previous, Next, Replace group, Close (the DOM order the keyboard follows).
      await tab.eval('window.__m.may = true');
      await via('open()');
      s = await until((x) => x.open && x.swap, 'the bar to open with Replace');
      ok(JSON.stringify(s.names) === JSON.stringify(['Find', 'Previous match', 'Next match', 'Replace with', 'Replace', 'Replace all', 'Close find']), `${L}: the keyboard reaches Close last (${JSON.stringify(s.names)})`);
      // The X closes (a click on it).
      await tab.click('.mf-find-close');
      s = await until((x) => !x.open && x.open2 === false, 'the X to close the bar');
      ok(s.toggled.length === 10 && s.toggled[9] === false, `${L}: the X is heard by onToggle (${JSON.stringify(s.toggled)})`);

      // destroy() while open: told, closed.
      await via('open()');
      await until((x) => x.open && x.open2 === true, 'open() before destroy');
      await tab.eval('(window.__m.bar.destroy(), true)');
      s = await until((x) => !x.open2 && x.toggled.length === 12, 'destroy() to be heard');
      ok(!s.open && s.toggled[11] === false, `${L}: destroy() closes the bar and is heard (${JSON.stringify(s.toggled)})`);

      // The module takes its find bar away: Ctrl+F is the browser's again.
      await tab.eval('(window.__m.taken = null, true)');
      await ctrlF();
      await sleep(300); // proving nothing happens: a fixed short wait
      s = await state();
      ok(!s.open && s.taken === false, `${L}: after destroy() Ctrl+F is the browser's again (open ${s.open}, taken ${s.taken})`);
      await tab.close();
    }
  } catch (err) {
    failures.push(`browser part: ${err.message}`);
  } finally {
    try { child.kill(); } catch { /* gone */ }
    server.close();
    await sleep(300);
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); } catch { /* still closing */ }
  }
}
if (failures.length) {
  console.error(`check-find-bar: ${failures.length} problem(s):\n  - ${failures.join('\n  - ')}`);
  process.exit(1);
}
console.log(`check-find-bar: ${passed} checks passed${note}.`);
process.exit(0);
