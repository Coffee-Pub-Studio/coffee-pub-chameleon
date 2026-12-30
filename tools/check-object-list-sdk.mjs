#!/usr/bin/env node
/*
 * check-object-list-sdk.mjs -- the shared list of a module's objects (documentation/plans/plan-organise-objects.md):
 * host.ui.objectList (public/sdk/host.js; its look is the "objectlist" block of public/sdk/system.css).
 *
 *   1. Node only: the rules, sliced out of public/sdk/host.js between its "objects:start" and "objects:end" markers: each grouping and its order
 *      (two tags, no tag, a dead tag, a title that starts with a number, the dates around midnight and over a clock change, a module's own
 *      grouping, a pinned heading, a record that could not be read), each sort under each grouping, ties, "2" before "10", a kept choice that is no
 *      longer offered, facts of the wrong kind, the count's words. Read as code: the piece writes nothing, sets HTML only from an icon.
 *   2. Chromium (SKIPPED, said so, when there is none; it is not a pass), at 1280 and 390 wide: the real /sdk/host.js, system.css and host.css on
 *      a fixture page served here. The toolbar's order with each tool once and none while an object is open; the search, the filters and the
 *      count; headings that fold; thumbnails; a person's words drawn as text; a row() or thumb() that fails leaving the title and the rest; an
 *      object drawn again only when it changed; the keyboard, the scroll and the folds kept over a set(); what is remembered; the "..." menu; a
 *      wrong call's one sentence. SHOTS=<folder> keeps a screenshot of each screen.
 * Usage: node tools/check-object-list-sdk.mjs. Browser: CHROME_PATH, else a Playwright or system Chromium.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBrowser, launch } from './shots.mjs';
import { stopBrowser } from './browser-launch.mjs';

process.env.TZ = 'America/New_York'; // the dates below are read here, where the clocks change

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const say = (...a) => console.log('check-object-list-sdk:', ...a);
let n = 0;
const problems = [];
const ok = (cond, msg) => { n += 1; if (!cond) problems.push(msg); };
const same = (a, b, msg) => { n += 1; try { assert.deepEqual(a, b); } catch { problems.push(`${msg}: got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`); } };

const sdk = read('public/sdk/host.js');
const css = read('public/sdk/system.css');

// === 1. Node =============================================================================================================
const from = sdk.indexOf('// objects:start');
const to = sdk.indexOf('// objects:end');
ok(from > 0 && to > from, 'public/sdk/host.js has its objects:start and objects:end markers');
const R = new Function(`${sdk.slice(from, to)}\nreturn objectRules;`)();
{
  const now = new Date('2026-12-04T15:00:00').getTime();
  const E = (id, title, editedAt, more = {}) => ({ object: { id }, facts: R.facts({ id, title, editedAt, author: 'Ben', ...more }) });
  const names = { t1: 'architecture', t2: 'legal', t3: 'Zoo' }; // no name: a dead tag
  const show = (entries, group, sort = 'newest', groups = R.groups(['alpha', 'tag', 'author', 'date'])) => R.arrange(entries, { group, sort, groups, now, tagName: (id) => names[id] || '' }).map((g) => `${g.label}:${g.entries.map((e) => e.facts.id).join('')}`);
  const items = [
    E('a', 'beta', '2026-12-04T09:00:00', { tags: ['t2', 't1'], author: 'Ana' }), E('b', 'Alpha', '2026-12-03T09:00:00'),
    E('c', '7 days', '2026-12-01T09:00:00', { tags: ['t1', 'dead'] }), E('d', 'apple', '2026-10-01T09:00:00', { tags: null }),
  ];
  // the groupings (Documents' own tests, moved here with the code)
  same(show(items, 'none'), [':abcd'], 'None is one list with no heading, newest edit first');
  same(show(items, 'alpha'), ['A:bd', 'B:a', '#:c'], 'A to Z: headings by letter, what starts with no letter last');
  same(show(items, 'tag'), ['architecture:ac', 'legal:a', 'No tag:bd'], 'Tag: two tags are two headings, a dead tag is none, No tag last');
  same(show([E('x', 'x', '', { tags: ['dead'] }), E('y', 'y', '', { tags: ['t3', 't3'] })], 'tag'), ['Zoo:y', 'No tag:x'], 'Tag: only dead tags is No tag; the same tag twice is one line; No tag is last whatever the names');
  same(show(items, 'author'), ['Ana:a', 'Ben:bcd'], 'Author: by name');
  same(show([E('x', 'x', '', { author: '' })], 'author'), ['Someone:x'], 'Author: none is Someone');
  same(show(items, 'date'), ['Today:a', 'Yesterday:b', 'This week:c', 'Older:d'], 'Edit date: newest first');
  same(show([], 'tag'), [], 'nothing makes no heading');
  same(show(items, 'gone'), [':abcd'], 'a grouping there is not is None');
  // Sort by orders what is under a heading, and never the headings but the dates
  same(show(items, 'none', 'oldest'), [':dcba'], 'None, oldest edit first');
  same(show(items, 'none', 'alpha'), [':cbda'], 'None, A to Z');
  same(show(items, 'alpha', 'oldest'), ['A:db', 'B:a', '#:c'], 'A to Z headings, oldest first under each');
  same(show([E('p', 'Apple', '2026-12-04T09:00:00'), E('q', 'aardvark', '2026-12-01T09:00:00')], 'alpha', 'alpha'), ['A:qp'], 'A to Z headings, A to Z under each');
  same(show([E('p', 'Apple', '2026-12-04T09:00:00'), E('q', 'aardvark', '2026-12-01T09:00:00')], 'alpha', 'newest'), ['A:pq'], 'A to Z headings, newest first under each');
  same(show(items, 'tag', 'oldest'), ['architecture:ca', 'legal:a', 'No tag:db'], 'Tag headings stay A to Z, oldest first under each');
  same(show(items, 'tag', 'alpha'), ['architecture:ca', 'legal:a', 'No tag:bd'], 'Tag headings, A to Z under each');
  same(show(items, 'author', 'oldest'), ['Ana:a', 'Ben:dcb'], 'Author headings, oldest first under each');
  same(show(items, 'author', 'alpha'), ['Ana:a', 'Ben:cbd'], 'Author headings, A to Z under each');
  same(show(items, 'date', 'oldest'), ['Older:d', 'This week:c', 'Yesterday:b', 'Today:a'], 'Edit date headings run oldest first with Oldest edit');
  same(show(items, 'date', 'alpha'), ['Today:a', 'Yesterday:b', 'This week:c', 'Older:d'], 'Edit date headings run newest first with A to Z');
  // names, numbers and ties
  const boards = [E('1', 'Board 10', ''), E('2', 'board 2', ''), E('3', 'Board 1', '')];
  same(show(boards, 'none', 'alpha'), [':321'], 'capitals count for nothing and "2" is before "10"');
  same(show(boards, 'none', 'newest'), [':321'], 'the same time is ordered by title');
  const twins = [E('z', 'Same', '2026-12-04T09:00:00'), E('y', 'Same', '2026-12-04T09:00:00')];
  for (const s of ['newest', 'oldest', 'alpha']) { same(show(twins, 'none', s), [':yz'], `the same title and time is ordered by id (${s})`); same(show([...twins].reverse(), 'none', s), [':yz'], `and does not jump with the order given (${s})`); }
  same(show([E('1', 'x', '', { author: 'Lee 10' }), E('2', 'x', '', { author: 'lee 2' })], 'author'), ['lee 2:2', 'Lee 10:1'], 'headings read numbers as numbers too');
  same(show([E('n', 'no date', 'soon'), E('o', 'old', '2020-01-01T00:00:00')], 'none', 'newest'), [':on'], 'a time that cannot be read is the oldest');
  const before = items.map((e) => e.facts.id).join('');
  R.sort(items, 'alpha');
  same(items.map((e) => e.facts.id).join(''), before, 'sorting leaves the list it was given alone');
  // the dates, by the calendar's days here
  const day = (iso, at = now) => R.dateGroup(iso, at).label;
  same([day('2026-12-04T00:00:00'), day('2026-12-03T23:59:59'), day('2026-12-03T00:00:00'), day('2026-12-02T23:59:59')], ['Today', 'Yesterday', 'Yesterday', 'This week'], 'the dates around midnight');
  same([day('2026-11-28T00:00:00'), day('2026-11-27T23:59:59'), day('2026-11-05T00:00:00'), day('2026-11-04T23:59:59')], ['This week', 'This month', 'This month', 'Older'], 'a week is 7 days and a month 30');
  same([day('2026-12-05T01:00:00'), day(''), day('soon')], ['Today', 'Older', 'Older'], 'a time ahead is Today, one that cannot be read is Older');
  same([day('2026-11-01T00:00:00', new Date('2026-11-02T00:00:00').getTime()), day('2026-10-31T23:00:00', new Date('2026-11-02T00:00:00').getTime()), day('2026-03-08T00:00:00', new Date('2026-03-09T00:30:00').getTime())], ['Yesterday', 'This week', 'Yesterday'], 'a day of 25 or 23 hours is one day');
  // a module's own grouping, a pinned heading, a record that could not be read
  const kind = { id: 'kind', label: 'Type', of: (o) => ({ a: [{ id: 'deck', label: 'Decks', order: 1 }], b: [{ id: 'test', label: 'Tests', order: 2 }], c: [{ id: 'deck', label: 'Decks', order: 1 }, { id: 'test', label: 'Tests', order: 2 }], d: [] })[o.id] };
  const gs = R.groups([kind, 'alpha']);
  same(gs.map((g) => g.label), ['None', 'Type', 'A to Z'], 'the module\'s own grouping is a choice, after None');
  same(show(items, 'kind', 'newest', gs), ['Decks:ac', 'Tests:bc', 'Other:d'], 'its headings in its order, and an object under none of them is under Other');
  same(show(items, 'kind', 'newest', R.groups([{ ...kind, of: () => [{ id: 'x' }, null, { label: 'no id' }] }])), ['Other:abcd'], 'a heading with no name is no heading');
  const pin = [...items, E('w', 'Waits', '2026-01-01T00:00:00', { pinned: { id: 'wait', label: 'Waiting for you' }, tags: ['t1'] })];
  for (const g of ['none', 'alpha', 'tag', 'author', 'date']) { const got = show(pin, g); ok(got[0] === 'Waiting for you:w' && !got.slice(1).some((x) => x.split(':')[1].includes('w')), `a pinned heading is first, and only there, in ${g} (${got})`); }
  const torn = [{ object: {}, facts: R.facts({ id: 'q', broken: 'This one could not be read.' }) }, ...items];
  for (const g of ['none', 'alpha', 'date']) same(show(torn, g).at(-1), ':q', `a record that could not be read is last, under no heading (${g})`);
  // what is offered, and what was kept
  same(R.groups(undefined).map((g) => g.id), ['none', 'alpha', 'author', 'date'], 'Tag is there only when the module asks for it');
  same(R.groups(['tag', 'tag', 'none', 'nope', { id: 'x', label: 'X' }, null]).map((g) => g.id), ['none', 'tag'], 'a grouping twice, one there is not and one with no of() are left out');
  const offered = [R.LOOKS, R.groups(['alpha', 'date'])];
  same(R.choice(null, null, ...offered), { look: 'list', group: 'none', sort: 'newest' }, 'the first of each to start with');
  same(R.choice({ look: 'thumbs', group: 'date', sort: 'oldest' }, { look: 'list', group: 'alpha', sort: 'alpha' }, ...offered), { look: 'thumbs', group: 'date', sort: 'oldest' }, 'what was kept wins over the start');
  same(R.choice({ look: 'wall', group: 'tag', sort: 3 }, { look: 'thumbs', group: 'alpha', sort: 'alpha' }, ...offered), { look: 'thumbs', group: 'alpha', sort: 'alpha' }, 'a kept choice no longer offered falls back to the start');
  same(R.choice('x', { group: 'gone' }, R.LOOKS.slice(0, 1), offered[1]), { look: 'list', group: 'none', sort: 'newest' }, 'a start that is not offered falls back to the first');
  same(R.LOOKS.map((l) => [l.id, l.label, l.icon]), [['list', 'List', 'list'], ['thumbs', 'Thumbnails', 'table-cells-large']], 'the two looks');
  same(R.SORTS.map((l) => [l.id, l.label]), [['newest', 'Newest edit'], ['oldest', 'Oldest edit'], ['alpha', 'A to Z']], 'the three sorts, Newest edit first (it counts as nothing applied)');
  // facts of any kind
  same(R.facts(null), { id: '', title: '', text: '', tags: [], author: '', editedAt: '', pinned: null, broken: '' }, 'no facts are empty ones');
  same(R.facts({ id: 7, title: ' T ', text: 5, tags: ['a', 3], author: {}, editedAt: 1, pinned: { id: 'x' }, broken: false }), { id: '7', title: 'T', text: '', tags: ['a'], author: '', editedAt: '', pinned: null, broken: '' }, 'facts of the wrong kind are left out');
  same(R.facts({ tags: null }).tags, null, 'null tags stay null: the tag filter leaves the object alone');
  // the count
  const count = (o) => R.countLine({ one: 'document', many: 'documents', ...o });
  same([count({ shown: 3, total: 3 }), count({ shown: 1, total: 1 }), count({ shown: 0, total: 0 }), count({ shown: 2, total: 3, on: true }), count({ shown: 0, total: 1, on: true })],
    ['3 documents', '1 document', '0 documents', 'Showing 2 of 3 documents', 'Showing 0 of 1 document'], 'the count\'s words');

  const piece = sdk.slice(sdk.indexOf('function createObjectList('), sdk.indexOf('const BOARD_WORDS'));
  ok(piece.length > 5000, 'the drawn piece is found');
  ok(!/postMessage|window\.parent|window\.top/.test(piece), 'the list never talks to a parent or posts a message');
  ok(!/innerHTML\s*=\s*(?!\s*svg;)/.test(piece) && !/insertAdjacentHTML|outerHTML|document\.write/.test(piece), 'the list sets HTML only from an icon');
  ok(!/\.(storage|actions|call)\b|fetch\(/.test(piece), 'the list writes none of the module\'s data');
  ok(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/.test(css.slice(css.indexOf('/* objectlist:start */'), css.indexOf('/* objectlist:end */'))) === false, 'the list\'s styles hold no colour literal');
}

// === 2. Chromium =========================================================================================================
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const PUBLIC = path.join(ROOT, 'public');
const ICON = '<svg viewBox="0 0 10 10" width="1em" height="1em" fill="currentColor"><rect width="10" height="10"/></svg>';
const pageHtml = () => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/sdk/system.css"><link rel="stylesheet" href="/sdk/host.css">
<script data-host-sdk src="/sdk/host.js"></script>
<style>html,body{margin:0;background:var(--surface-page);color:var(--text-primary);font:14px system-ui,sans-serif}#scroll{height:420px;overflow:auto;display:flex;flex-direction:column;padding:12px}</style></head>
<body><div id="scroll"><div id="ol"></div></div><button id="other" type="button">Other</button>
<script>
const T = window.T = { rows: [], opened: [], done: [], changes: [], drawn: {}, objects: [] };
const answer = async (m, p) => {
  if (m === 'hello') return { locale: { language: 'en', clock: '12', currency: 'USD', currencies: ['USD'], labels: { memo: { one: 'memo', many: 'memos' } } }, module: { id: 'fixture' }, user: { key: 'mia' } };
  if (m === 'icons.svg') return ${JSON.stringify(ICON)};
  if (m === 'tags.list') return [{ id: 'tagtagt1', name: 'food', color: '#c0392b' }, { id: 'tagtagt2', name: 'rain', color: '' }];
  if (m === 'toolbar.set') { T.rows.push(p.items); return true; }
  return {};
};
const start = Date.now();
const day = (d) => new Date(start - d * 86400000).toISOString();
window.__ready = (async () => {
  const made = window.createHost({ call: answer, root: document, rootElement: document.body });
  const host = made.host; T.host = host; T.emit = made.emit;
  await host.ready();
  T.objects = [
    { id: 'a', title: 'Board 10', text: 'Tiles and grout', days: 0, by: 'Mia', tags: ['tagtagt1'] },
    { id: 'b', title: 'Board 2', text: 'Paint', days: 1, by: 'Sam', tags: ['tagtagt1', 'tagtagt2'] },
    { id: 'c', title: 'apple', text: 'Tart', days: 3, by: 'Mia', tags: [] },
    { id: 'd', title: '<img src=x onerror="window.__xss=1">', text: '', days: 90, by: 'Sam', tags: [] },
    { id: 'e', title: 'Gone', text: '', days: 2, by: 'Sam', tags: [], gone: true },
    { torn: true, id: 'f' },
  ];
  host.ui.toolbarButton({ id: 'mine', label: 'Mine', onClick() {} });
  host.toolbar.set([{ type: 'button', id: 'extra', label: 'Extra', placement: 'menu' }]);
  T.make = () => host.ui.objectList(document.getElementById('ol'), {
    label: 'memo', looks: ['list', 'thumbs'], groups: ['alpha', 'tag', 'author', 'date'],
    facts: (o) => (o.torn ? { id: o.id, broken: 'This memo could not be read.' } : { id: o.id, title: o.title, text: o.text, tags: o.gone ? null : o.tags, author: o.by, editedAt: day(o.days) }),
    filters: () => [{ id: 'show', label: 'Show', single: true, value: 'here', options: [{ id: 'here', label: 'Memos' }, { id: 'gone', label: 'Trash', count: 1 }, { id: 'all', label: 'All' }], test: (o, v) => v === 'all' || (v === 'gone') === Boolean(o.gone) }],
    row: (o, box, at) => { T.drawn[o.id] = (T.drawn[o.id] || 0) + 1; if (o.fail) throw new Error('a row that fails'); const s = document.createElement('span'); s.className = 'sdk-hint'; s.textContent = at.look + ' ' + o.by; box.append(s); if (o.gone) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn-small'; b.textContent = 'Restore'; b.addEventListener('click', () => T.done.push('restore ' + o.id)); at.end.append(b); } },
    thumb: (o, box) => { if (o.fail) throw new Error('a thumb that fails'); const p = document.createElement('div'); p.style.height = '80px'; p.className = 'pic'; box.append(p); },
    menu: (o) => (o.gone || o.id === 'c' ? [] : [{ id: 'rename', label: 'Rename', onClick: () => T.done.push('rename ' + o.id + ' ' + o.title) }]),
    canOpen: (o) => !o.gone, onOpen: (o) => T.opened.push(o.title), foot: () => 'and more words.', onChange: (s) => T.changes.push(s),
  });
  T.list = T.make();
  T.list.set(T.objects);
  await new Promise((r) => setTimeout(r, 300));
  return 'ready';
})();
</script></body></html>`;

async function chromium() {
  const bin = findBrowser();
  if (!bin) { say('Chromium: SKIPPED. No Chromium found (set CHROME_PATH, or install one: npx playwright install chromium). This is not a pass; nothing was drawn.'); return; }
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/__list') { res.writeHead(200, { 'content-type': MIME['.html'] }); res.end(pageHtml()); return; }
    const file = path.normalize(path.join(PUBLIC, decodeURIComponent(u.pathname)));
    if (!file.startsWith(PUBLIC + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(fs.readFileSync(file));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const shots = process.env.SHOTS;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  let browser = null;
  try {
    browser = await launch(bin);
    const { cdp } = browser;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    for (const width of [1280, 390]) {
      const { browserContextId } = await cdp.send('Target.createBrowserContext');
      const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
      const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
      const s = (m, p) => cdp.send(m, p, sessionId);
      const ev = async (expr) => {
        const r = await s('Runtime.evaluate', { expression: `(async () => (${expr}))()`, awaitPromise: true, returnByValue: true });
        if (r.exceptionDetails) throw new Error(`page error: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
        return r.result.value;
      };
      const key = async (k) => {
        const vk = { Enter: 13, Escape: 27, Tab: 9 }[k];
        await s('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: vk, ...(k === 'Enter' ? { text: '\r' } : {}) });
        await s('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: vk });
        await sleep(100);
      };
      const press = async (expr) => {
        const r = await ev(`(() => { const e = ${expr}; e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`);
        for (const type of ['mousePressed', 'mouseReleased']) await s('Input.dispatchMouseEvent', { type, x: r.x, y: r.y, button: 'left', clickCount: 1 });
        await sleep(100);
      };
      const load = async () => { await s('Page.navigate', { url: `${base}/__list` }); for (let i = 0; i < 100; i += 1) { if (await ev('window.__ready').catch(() => '') === 'ready') break; await sleep(100); } };
      const shot = async (name) => { if (shots) fs.writeFileSync(path.join(shots, `object-list-${width}-${name}.png`), Buffer.from((await s('Page.captureScreenshot', { format: 'png' })).data, 'base64')); };
      await s('Page.enable'); await s('Runtime.enable');
      await s('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await s('Emulation.setFocusEmulationEnabled', { enabled: true });
      const at = (msg) => `${width}: ${msg}`;
      const lines = `[...document.querySelectorAll('#ol .sdk-group-fold, #ol .sdk-object')].filter((e) => e.getClientRects().length).map((e) => e.matches('button') ? '[' + [...e.querySelectorAll('.sdk-group-name, .sdk-group-count')].map((x) => x.textContent).join(' ') + ']' : (e.querySelector('.sdk-row-title, .sdk-card-title') || e).textContent.slice(0, 10))`;
      const foot = `document.querySelector('#ol .sdk-objects-foot').textContent`;
      const tool = (id, value, on) => ev(`(T.emit('toolbar', { id: 'objects-${id}', value: ${JSON.stringify(value)}, on: ${JSON.stringify(on)} }), 1)`);
      const row = `T.rows.at(-1).map((i) => i.id)`;
      try {
        await load();
        // --- the toolbar and the list ---
        same(await ev(row), ['objects-look', 'objects-group', 'mine', 'objects-search', 'objects-sort', 'objects-tags', 'objects-f-show', 'extra'], at('the look, Organise, the module\'s buttons, then search and the filters with Sort by first; each once'));
        same(await ev(`T.rows.at(-1).filter((i) => ['objects-search', 'objects-sort', 'objects-tags'].includes(i.id)).map((i) => i.id === 'objects-tags' ? i.options.map((o) => o.label + ' ' + o.count).join() : i.placeholder || i.label + ': ' + i.options.map((o) => o.label).join())`), ['Search memos', 'Sort by: Newest edit,Oldest edit,A to Z', 'food 2,rain 1'], at('the search is named by the module\'s word, and each tag has its count'));
        same(await ev(lines), ['Board 10', 'Board 2', 'apple', '<img src=x', 'This memo '], at('newest edit first, and the record that could not be read last'));
        same(await ev(foot), '4 memos, and more words.', at('the count, then the module\'s words'));
        same(await ev(`[document.querySelectorAll('#ol img').length, typeof window.__xss]`), [0, 'undefined'], at('a stored title is text, never HTML'));
        same(await ev(`[document.querySelectorAll('#ol .sdk-open').length, document.querySelectorAll('#ol .sdk-icon-btn').length, document.querySelectorAll('#ol .sdk-row').length]`), [4, 3, 5], at('each object opens with one button; no "..." where the module offers nothing'));
        await shot('list');
        // --- grouping, folding ---
        await tool('group', 'author');
        same(await ev(lines), ['[Mia 2]', 'Board 10', 'apple', '[Sam 2]', 'Board 2', '<img src=x', 'This memo '], at('Organise makes headings with counts'));
        await press(`document.querySelector('#ol .sdk-group-fold')`);
        same(await ev(lines), ['[Mia 2]', '[Sam 2]', 'Board 2', '<img src=x', 'This memo '], at('a press folds a heading'));
        same(await ev(`[document.activeElement.className, document.activeElement.getAttribute('aria-expanded'), document.activeElement.parentElement.tagName]`), ['sdk-group-fold', 'false', 'H3'], at('it keeps the keyboard and says it is folded'));
        ok(await ev(`document.querySelector('#ol .sdk-group-fold').getBoundingClientRect().height`) >= (width === 390 ? 44 : 30), at('a heading is 44 px on a phone'));
        await shot('folded');
        await ev(`(T.list.set(T.objects.map((o) => o.id === 'b' ? { ...o, text: 'Paint again' } : o)), 1)`);
        same(await ev(`[document.activeElement.getAttribute('aria-expanded'), ${lines}.length]`), ['false', 5], at('another person\'s change opens no heading'));
        await key('Enter');
        same(await ev(`${lines}.length`), 7, at('Enter unfolds it'));
        // --- only what changed is drawn; the keyboard and the scroll stay ---
        await tool('group', 'none');
        const pre = await ev(`(() => { T.objects = T.objects.map((o) => ({ ...o })); T.list.set(T.objects); const li = [...document.querySelectorAll('#ol .sdk-object')]; window.__li = li; window.__n = { ...T.drawn }; li[2].querySelector('.sdk-open').focus(); const box = document.getElementById('scroll'); box.style.height = '120px'; box.scrollTop = 30; return box.scrollTop; })()`);
        same(await ev(`(() => { T.objects = T.objects.map((o) => o.id === 'b' ? { ...o, title: 'Board 2 now', days: -1 } : o); T.list.set(T.objects); const li = [...document.querySelectorAll('#ol .sdk-object')]; return { kept: li.filter((x) => window.__li.includes(x)).length, drawn: Object.keys(T.drawn).filter((k) => T.drawn[k] !== window.__n[k]), first: li[0].querySelector('.sdk-row-title').textContent, focus: document.activeElement.textContent, scroll: document.getElementById('scroll').scrollTop }; })()`),
          { kept: 4, drawn: ['b'], first: 'Board 2 now', focus: 'apple', scroll: pre }, at('one changed object is drawn again and moved; the rest, the keyboard and the scroll stay'));
        same(await ev(`(() => { document.querySelector('#ol [data-id="b"] .sdk-icon-btn').focus(); T.objects = T.objects.map((o) => o.id === 'b' ? { ...o, title: 'Board 2' } : o); T.list.set(T.objects); return document.activeElement.getAttribute('aria-label'); })()`), 'More for Board 2', at('the keyboard goes back to the same button of an object that was drawn again'));
        same(await ev(`(() => { T.list.set(T.objects.filter((o) => o.id !== 'b')); const r = Boolean(document.activeElement.closest('#ol .sdk-object')); T.list.set(T.objects); return r; })()`), true, at('an object that goes leaves the keyboard on the one in its place'));
        await ev(`(document.getElementById('other').focus(), T.list.refresh(), 1)`);
        same(await ev('document.activeElement.id'), 'other', at('a draw never takes the keyboard from elsewhere'));
        await ev(`(document.getElementById('scroll').style.height = '', T.objects = T.objects.map((o) => o.id === 'b' ? { ...o, days: 1 } : o), T.list.set(T.objects), 1)`);
        // --- open, and the "..." ---
        await press(`document.querySelector('#ol [data-id="a"] .sdk-hint')`);
        await ev(`(document.querySelector('#ol [data-id="b"] .sdk-open').focus(), 1)`); await key('Enter');
        same(await ev('T.opened'), ['Board 10', 'Board 2'], at('a press anywhere on the row opens it once, and so does Enter'));
        await press(`document.querySelector('#ol [data-id="a"] .sdk-icon-btn')`);
        await press(`[...document.querySelectorAll('.sdk-menu-item')].find((e) => e.textContent.trim() === 'Rename')`);
        same(await ev('[T.done, T.opened.length]'), [['rename a Board 10'], 2], at('the "..." offers the module\'s entries and opens nothing'));
        // --- one object open: no tools ---
        await ev(`(T.emit('toolbar', { id: 'objects-search', value: 'board' }), T.list.show(false), 1)`);
        same(await ev(`[${row}, document.getElementById('ol').getClientRects().length]`), [['mine', 'extra'], 0], at('none of the list\'s tools while an object is open'));
        await ev('(T.list.set(T.objects), 1)');
        same(await ev(`${row}.length`), 2, at('and a change meanwhile brings none back'));
        await ev('(T.list.show(true), 1)');
        same(await ev(`[${lines}, T.rows.at(-1).find((i) => i.id === 'objects-search').value, ${foot}]`), [['Board 10', 'Board 2', 'This memo '], 'board', 'Showing 2 of 4 memos, and more words.'], at('back with the search as it was, and the count says so'));
        await tool('search', 'nothing like it');
        same(await ev(lines), ['This memo '], at('a record that could not be read is not searched away'));
        await ev(`(T.list.set(T.objects.filter((o) => !o.torn)), 1)`);
        same(await ev(`document.querySelector('#ol .sdk-empty-line').textContent`), 'Nothing matches that.', at('nothing matching says so'));
        await tool('search', '');
        await ev('(T.list.set([]), 1)');
        same(await ev(`[document.querySelector('#ol .sdk-empty-line').textContent, ${foot}]`), ['No memos yet.', '0 memos, and more words.'], at('and nothing yet says so'));
        await ev('(T.list.set(T.objects), 1)');
        // --- filters ---
        await tool('tags', 'tagtagt1', true);
        same(await ev(lines), ['Board 10', 'Board 2', 'This memo '], at('one tag'));
        await tool('tags', 'tagtagt2', true);
        same(await ev(lines), ['Board 2', 'This memo '], at('two tags mean both'));
        await tool('f-show', 'gone');
        same(await ev(`[${lines}, document.querySelectorAll('#ol .sdk-open').length, ${foot}]`), [['Gone'], 0, 'Showing 1 of 5 memos, and more words.'], at('the tag filter leaves an object with null tags alone; one that does not open has no button for it'));
        same(await ev(`T.changes.at(-1)`), { look: 'list', group: 'none', sort: 'newest', query: '', tags: ['tagtagt1', 'tagtagt2'], filters: { show: 'gone' } }, at('the module hears what the person chose'));
        await press(`document.querySelector('#ol [data-id="e"] .btn')`);
        same(await ev('[T.done.at(-1), T.opened.length]'), ['restore e', 2], at('a button the module drew at the row\'s end works'));
        await tool('tags', 'tagtagt1', false); await tool('tags', 'tagtagt2', false);
        same(await ev(`${row}.includes('objects-tags')`), false, at('no Tags filter where nothing shown can have one'));
        await tool('f-show', 'all'); await tool('sort', 'alpha');
        same(await ev(lines), ['<img src=x', 'apple', 'Board 2', 'Board 10', 'Gone', 'This memo '], at('Sort by A to Z, over everything'));
        await tool('f-show', 'here');
        // --- thumbnails, a module that fails, what is remembered ---
        await tool('look', 'thumbs'); await tool('group', 'date');
        await shot('thumbs');
        same(await ev(`[document.querySelectorAll('#ol .sdk-object-thumb').length, document.querySelectorAll('#ol .pic').length, document.querySelector('#ol .sdk-object .sdk-hint').textContent, document.documentElement.scrollWidth <= innerWidth]`), [5, 4, 'thumbs Mia', true], at('thumbnails: the module\'s picture, its words under the title, no sideways scroll'));
        if (width === 390) same(await ev(`getComputedStyle(document.querySelector('#ol .sdk-object-thumbs')).gridTemplateColumns.split(' ').length`), 1, at('one column on a phone'));
        await ev(`(console.error = () => {}, T.list.set(T.objects.map((o) => o.id === 'a' ? { ...o, fail: true } : o)), 1)`);
        same(await ev(`[document.querySelector('#ol [data-id="a"]').textContent.trim(), document.querySelectorAll('#ol .sdk-object').length]`), ['Board 10', 5], at('a row and a thumbnail that fail leave the title, and the rest stand'));
        await tool('sort', 'oldest');
        await load();
        same(await ev(`T.rows.at(-1).filter((i) => ['objects-look', 'objects-group', 'objects-sort', 'objects-search'].includes(i.id)).map((i) => i.value)`), ['thumbs', 'date', '', 'oldest'], at('the look, the grouping and the sort are kept after a reload; the search is not'));
        same(await ev(`Object.keys(localStorage).filter((k) => k.startsWith('app:objects:'))`), ['app:objects:fixture:mia'], at('kept for the person and the module'));
        same(await ev(`${lines}[0]`), '[Older 1]', at('with Oldest edit the oldest date heading is first'));
        // --- a wrong call, and the end ---
        same(await ev(`(() => { const say = (f) => { try { f(); return ''; } catch (e) { return e.message; } }; return [say(() => T.host.ui.objectList(null, { facts() {} })), say(() => T.host.ui.objectList(document.createElement('div'), {})), say(() => T.host.ui.objectList(document.createElement('div'), { facts() {} }))]; })()`), ['host.ui.objectList needs an element', 'host.ui.objectList needs facts(o), which says what each one is', 'host.ui.objectList needs a label, a word of host.util.label'], at('a wrong call says what it needs'));
        same(await ev(`(T.list.destroy(), [${row}, document.getElementById('ol').childNodes.length])`), [['mine', 'extra'], 0], at('destroy() leaves nothing'));
      } catch (e) { problems.push(at(`the run stopped: ${e.message}`)); }
      await cdp.send('Target.disposeBrowserContext', { browserContextId }).catch(() => {});
    }
  } finally {
    if (browser) await stopBrowser(browser.child, browser.dir);
    server.close();
  }
}

await chromium().catch((e) => { problems.push(`the browser run failed: ${e && e.stack ? e.stack : e}`); });

if (problems.length) {
  console.error(`check-object-list-sdk: ${problems.length} problem(s):`);
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}
say(`OK (${n} checks)`);
