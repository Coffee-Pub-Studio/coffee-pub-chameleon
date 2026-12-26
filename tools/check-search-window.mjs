#!/usr/bin/env node
/*
 * check-search-window.mjs -- Search's window (documentation/plans/plan-global-search.md, step 2): public/search-window.js, drawn with
 * public/pick-window.js, opened from the header's search box and Ctrl+K (public/left-column.js). The read is check-search's.
 *
 *   1. In Node, the pure parts: where typed words stand in a text (any case, accents aside, on the text as it is), a text cut at its
 *      ranges and whole again, a line cut near its match on a phone, the spaces a name finds, the help line made from the kinds whose words
 *      were searched, the count in words, a row's end.
 *      The question (public/search-query.js): the scope and the filters as the read takes them, the applied filters as chips, two blocks of an
 *      answer as one (never re-sorted, the counts added), the Filters menu's entries (public/filters-menu.js).
 *   2. In Chromium (SKIPPED, said so, when there is none; it is not a pass), on the screenshot seed as a member of two trips, with tasks
 *      and notes added, at 1280 and on a 390 touch screen:
 *        - the box is a field you type in (focusing it opens nothing), its dropdown, and Ctrl+K focuses it; Open full search opens the window; focus is in its field; one character asks nothing; the trips
 *          found by name, Yours and a group for each trip come in that order, each a named group of options;
 *        - a word only in a note's text finds it with its line, the word marked, and markup in a note is text;
 *        - Down and Up go through every group, Enter opens the task in its trip, Escape closes and focus is back on the row;
 *        - more than a group's rows: "more in" searches that trip alone, its chip's x and Backspace search all again;
 *        - the third trip, which she is not in, never shows; nothing found and a refused search say so; the count is read out;
 *        - Ctrl+K is left to a call key set to it, to a module that took it and while another window is open;
 *        - the Project filter and its flyout, the Filters button with its count, filters applied and removed, filters with no words, Keep searching
 *          adding the next block and Stop ending it (the read is stubbed to stop early), the question starting again when the box is cleared;
 *        - on the touch screen: the row in the menu, a full-height sheet, rows, row and field 44px, no sideways scroll, focus back on
 *          the menu's button.
 * Usage: node tools/check-search-window.mjs. Browser: CHROME_PATH, else a Playwright or system Chromium.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { findBrowser, launch, freePort, stopServer, bootSeeded, Tab, sleep, driveScreen } from './shots.mjs';
import { waitForPage } from './lib/page-wait.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); n += 1; } catch (err) { failures.push(`${name}\n    ${err.message}`); }
}

// ---- 1. Node ----
const { rangesOf, piecesOf, leadCut, spacesNamed, helpWords, foundWords, rowEnd } = await import(pathToFileURL(path.join(ROOT, 'public/search-window.js')).href);
const cut = (text, q) => rangesOf(text, q).map(([a, b]) => text.slice(a, b));
await test('the words typed, where they stand in a text', () => {
  assert.deepEqual(cut('Book the Café tour', 'CAFE book'), ['Book', 'Café']);
  assert.deepEqual(cut('Cafe\u0301 noir', 'cafe'), ['Cafe\u0301'], 'a separate accent stays with its letter');
  assert.deepEqual(cut('😀 İzmir', 'izmir'), ['İzmir']);
  assert.deepEqual(rangesOf('banana', 'ana nan'), [[1, 5]], 'overlapping words are one mark');
  assert.deepEqual([rangesOf('', 'a'), rangesOf('abc', ''), rangesOf('abc', 'zz')], [[], [], []]);
});
await test('a text cut at its ranges is whole again, and a range that does not fit is left out', () => {
  assert.deepEqual(piecesOf('a <b>tile</b>', [[5, 9]]), [{ text: 'a <b>', on: false }, { text: 'tile', on: true }, { text: '</b>', on: false }]);
  for (const bad of [[[5, 99]], [[-1, 2]], [[3, 3]], ['x'], [null], null, [[0.5, 2]]]) assert.deepEqual(piecesOf('plain', bad), [{ text: 'plain', on: false }], JSON.stringify(bad));
  assert.equal(piecesOf('one two three', [[0, 3], [2, 5], [8, 13]]).map((p) => p.text).join(''), 'one two three');
});
await test('a line cut near its match keeps the match', () => {
  const snippet = '…the shop on Mill Street keeps the zellige tiles in the back';
  const at = [[snippet.indexOf('tiles'), snippet.indexOf('tiles') + 5]];
  const near = leadCut({ snippet, at }, 20);
  assert.equal(near.snippet, '…keeps the zellige tiles in the back');
  assert.equal(near.snippet.slice(...near.at[0]), 'tiles');
  assert.deepEqual(leadCut({ snippet, at }, 60), { snippet, at }, 'short enough already');
  const one = leadCut({ snippet: `${'x'.repeat(40)}tile`, at: [[40, 44]] }, 20);
  assert.equal(one.snippet.slice(...one.at[0]), 'tile', 'a word with no space to cut at');
});
await test('the spaces a name finds', () => {
  const list = [{ id: 'a', name: 'Café walk' }, { id: 'b', name: 'Portugal' }, null];
  assert.deepEqual(spacesNamed(list, 'walk cafe').map((p) => p.id), ['a']);
  assert.deepEqual([spacesNamed(list, ''), spacesNamed(null, 'x')], [[], []]);
});
await test('the help line says whose words are searched, from the answer', () => {
  const kinds = (...names) => names.map((kindName) => ({ kindName }));
  assert.equal(helpWords(null), 'Finds things by title, and some by the words inside them.');
  assert.equal(helpWords([]), 'Finds things by title.');
  assert.equal(helpWords(kinds('Note')), 'Finds titles, and the words inside notes. Everything else is found by title.');
  assert.equal(helpWords(kinds('Note', 'Entry', 'Goals', 'note', '')), 'Finds titles, and the words inside notes, entries and goals. Everything else is found by title.');
});
await test('what was found, in words', () => {
  const g = (rows, more = 0) => ({ rows: Array(rows).fill({}), more });
  const w = { one: 'trip', many: 'trips' };
  assert.equal(foundWords({ yours: g(2), groups: [g(5, 7), g(1)] }, 0, w), '15 found in 2 trips and Yours');
  assert.equal(foundWords({ groups: [g(1)] }, 2, w), '1 found in 1 trip, 2 trips by name');
  assert.equal(foundWords({ yours: g(1), groups: [] }, 0, w), '1 found in Yours');
  assert.equal(foundWords({ groups: [g(5)], moreGroups: 3 }, 0, w), '5 found in the first 1 trip');
  assert.equal(foundWords({ groups: [] }, 1, w), '1 trip by name');
  assert.equal(foundWords({ groups: [] }, 0, w), '');
});
await test('a row\'s end: Done, its day, or nothing', () => {
  const now = new Date(2026, 5, 1);
  assert.equal(rowEnd({ done: true, when: '2026-06-02' }, now), 'Done');
  assert.match(rowEnd({ when: '2026-06-02' }, now), /2/);
  assert.doesNotMatch(rowEnd({ when: '2026-06-02' }, now), /2026/);
  assert.match(rowEnd({ when: '2027-06-02T10:00:00Z' }, now), /2027/);
  assert.deepEqual([rowEnd({}, now), rowEnd({ when: 'soon' }, now)], ['', '']);
});

const { createSearchQuery, mergeAnswers, kindWords } = await import(pathToFileURL(path.join(ROOT, 'public/search-query.js')).href);
const { filterItems, filterCount } = await import(pathToFileURL(path.join(ROOT, 'public/filters-menu.js')).href);
await test('the question: scope and filters as the read takes them; the default scope; reset', async () => {
  let here = { id: 'a1', name: 'Kyoto' };
  const q = createSearchQuery({ defaultScope: () => here });
  assert.deepEqual(q.params(), { space: 'a1' }, 'inside a project the scope is that project');
  q.setScope(null);
  assert.deepEqual(q.params(), {}, 'the x: all');
  q.setScope({ id: 'yours', name: 'Yours' });
  q.apply('kind', 'task', true); q.apply('kind', 'note', true); q.apply('state', 'open'); q.apply('when', 'week'); q.apply('person', 'me');
  assert.deepEqual(q.params(), { space: 'yours', kind: 'task,note', state: 'open', when: 'week', person: 'me' });
  assert.equal(q.count(), 6, 'the scope counts as a filter');
  assert.equal(q.narrowed(), 5, 'narrowed leaves the scope out');
  q.apply('kind', 'note', false);
  assert.equal(q.count(), 5);
  assert.deepEqual(q.chips().map((c) => c.label), ['Yours', 'Tasks', 'Open', 'This week', 'On me'], 'the scope is the first applied chip');
  q.chips()[1].remove();
  assert.equal(q.filters.kinds.size, 0);
  q.chips()[0].remove();
  assert.deepEqual([q.params().space, q.count()], [undefined, 3], 'the project chip\'s x searches all again');
  q.setScope({ id: 'a1', name: 'Kyoto' });
  q.clear();
  assert.deepEqual([q.params(), q.count()], [{}, 0], 'clear takes the scope too');
  q.setScope({ id: 'a1', name: 'Kyoto' });
  q.reset();
  here = null;
  assert.deepEqual([q.params(), q.count()], [{}, 0], 'reset: the default scope again and no filters');
  let told = 0;
  q.on(() => { told += 1; });
  q.apply('state', 'done'); q.apply('when', 'today'); q.clear();
  await Promise.resolve();
  assert.equal(told, 1, 'a burst of changes is told once');
  assert.equal(kindWords('Task'), 'Tasks');
  assert.equal(kindWords('Entry'), 'Entries');
});
await test('two blocks of an answer are one: the second after the first, never re-sorted, the counts added', () => {
  const k = (kind, count) => ({ kind, kindName: kind, module: { id: kind, name: kind }, count });
  const a = { q: 'x', yours: { rows: [1], more: 0 }, groups: [{ space: { id: 'a' }, rows: [1], more: 0 }], moreGroups: 1, cut: true, next: 'b', homesTotal: 5, read: 2, facets: { kinds: [k('task', 2)], states: { open: 2, done: 0 } } };
  const b = { q: 'x', groups: [{ space: { id: 'c' }, rows: [1], more: 0 }, { space: { id: 'b' }, rows: [1], more: 0 }], moreGroups: 0, cut: false, homesTotal: 5, read: 3, facets: { kinds: [k('task', 1), k('note', 4)], states: { open: 1, done: 1 } } };
  const m = mergeAnswers(a, b);
  assert.deepEqual(m.groups.map((g) => g.space.id), ['a', 'c', 'b'], 'the second block is added at the end as it came');
  assert.deepEqual([m.read, m.moreGroups, m.cut, 'next' in m, m.yours.rows.length], [5, 1, false, false, 1]);
  assert.deepEqual(m.facets.kinds.map((x) => [x.kind, x.count]), [['task', 3], ['note', 4]]);
  assert.deepEqual(m.facets.states, { open: 3, done: 1 });
  assert.equal(mergeAnswers(a, { ...b, cut: true, next: 'z' }).next, 'z');
});
await test('the Filters menu: a flyout group is one row that names the choice, counts as a filter and clears', () => {
  const fired = [];
  const g = { id: 'scope', single: true, value: 'a1', flyout: { label: 'Trip', icon: 'folder' }, options: [{ id: '', label: 'All trips' }, { divider: true }, { id: 'a1', label: 'Kyoto' }] };
  const items = filterItems({ groups: [g] }, { fire: (e) => fired.push(e) });
  assert.deepEqual(items.map((i) => i.label), ['Clear filters', 'Trip']);
  assert.equal(items[1].hint, 'Kyoto');
  assert.deepEqual(items[1].items().map((i) => i.divider ? '-' : `${i.label}:${i.checked}`), ['All trips:false', '-', 'Kyoto:true']);
  assert.equal(filterCount({ groups: [g] }), 1);
  items[0].onPick();
  assert.deepEqual(fired, [{ id: 'scope', value: '' }]);
});
await test('the Filters menu: Clear first, a heading for each group, a switch or a choice, a count after a kind', () => {
  const fired = [];
  const it = { groups: [
    { id: 'kind', heading: 'Kind', options: [{ id: 'task', label: 'Tasks', on: true, count: 12 }, { id: 'note', label: 'Notes', count: 3 }] },
    { id: 'state', heading: 'State', single: true, value: '', options: [{ id: '', label: 'Any' }, { id: 'open', label: 'Open' }], extra: () => [{ label: 'Only things that can be done', disabled: true }] },
  ] };
  const items = filterItems(it, { fire: (e) => fired.push(e) });
  assert.deepEqual(items.map((i) => i.heading || i.label), ['Clear filters', 'Kind', 'Tasks', 'Notes', 'State', 'Any', 'Open', 'Only things that can be done']);
  assert.deepEqual([items[0].disabled, items[2].toggle, items[2].badge, items[5].radio], [false, true, 12, true]);
  assert.equal(filterCount(it), 1);
  items[3].onPick();
  items[6].onPick();
  items[0].onPick();
  assert.deepEqual(fired.map((e) => `${e.id}:${e.value}:${e.on}`), ['kind:note:true', 'state:open:undefined', 'kind:task:false', 'kind:note:false', 'state::undefined'], 'the picks, then Clear puts each back');
});

// ---- 2. Chromium ----
const bin = findBrowser();
let note = '';
if (!bin) note = ' (browser part SKIPPED: no Chromium found; set CHROME_PATH. This is not a pass)';
else {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'search-window-'));
  let server = null; let browser = null; const tabs = [];
  try {
    const boot = await bootSeeded('travel', dataDir, await freePort());
    server = boot.server;
    const { ctx, cookies } = boot;
    const put = async (module, key, value, scope, as = 'mia') => {
      const r = await fetch(`${server.base}/api/modules/${module}/data/${encodeURIComponent(key)}?${scope === 'person' ? 'scope=person' : `scope=space&space=${scope}`}`, { method: 'PUT', headers: { 'content-type': 'application/json', cookie: cookies[as].map((c) => `${c.name}=${c.value}`).join('; ') }, body: JSON.stringify({ value }) });
      if (r.status >= 300) throw new Error(`${module} ${key}: ${r.status} ${await r.text()}`);
    };
    const spaces = await (await fetch(`${server.base}/api/spaces`, { headers: { cookie: cookies.admin.map((c) => `${c.name}=${c.value}`).join('; ') } })).json();
    const third = (spaces.spaces || spaces).find((s) => /Algarve/.test(s.name)).id;
    for (let i = 1; i <= 7; i += 1) await put('todo', `task:sw${i}`, { id: `sw${i}`, title: `Zellige sample ${i}`, done: i === 7 }, ctx.trip);
    await put('todo', 'task:swk', { id: 'swk', title: 'Kyoto zellige shop' }, ctx.second);
    await put('todo', 'task:swx', { id: 'swx', title: 'Zellige SECRET' }, third, 'sam');
    await put('research', 'note:swn', { id: 'swn', kind: 'note', title: 'The back shelf', text: 'Ask for <b>Ana</b>: the quagga tin is hers.' }, ctx.trip);
    await put('research', 'note:swp', { id: 'swp', kind: 'note', title: 'Mine', text: 'zellige, privately' }, 'person');

    browser = await launch(bin);
    const open = async (size, url = '/', wait = '#topbar-search-input') => {
      const tab = new Tab(browser.cdp, ctx);
      tabs.push(tab);
      await tab.open(size, 'light', true);
      const settle = tab.settle.bind(tab); tab.settle = () => Promise.race([settle(), sleep(3000)]);
      const send = (m, p) => browser.cdp.send(m, p, tab.sid);
      if (size < 640) {
        await send('Emulation.setDeviceMetricsOverride', { width: size, height: 844, deviceScaleFactor: 1, mobile: true });
        await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      }
      await driveScreen(tab, { as: 'mia', url, wait: size < 640 ? '#nav-toggle' : wait }, server.base, cookies, ctx);
      // The trips are there (the first names it finds come from them).
      await waitForPage(tab, `document.querySelectorAll('.space-nav-spaces [data-space-id], .space-nav-current [data-space-id]').length > 0`, { what: 'the trips in the column' });
      const key = async (k, { code = k, mods = 0, vk = { Backspace: 8, Escape: 27, Enter: 13, ArrowDown: 40, ArrowUp: 38, k: 75 }[k] } = {}) => {
        await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: k, code, windowsVirtualKeyCode: vk, modifiers: mods });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, modifiers: mods });
        await sleep(100);
      };
      return {
        tab, send, key,
        ctrlK: () => key('k', { code: 'KeyK', mods: 2 }),
        isOpen: () => tab.eval(`Boolean(document.querySelector('dialog.sdk-dialog-search[open]'))`),
        // The window from the header's box: Ctrl+K focuses the box, the words drop their results down, and the last row of them, Open full search, opens it.
        openWin: async (text = 'zz') => {
          await key('k', { code: 'KeyK', mods: 2 });
          await waitForPage(tab, `document.activeElement && document.activeElement.id === 'topbar-search-input'`, { what: 'the box focused by Ctrl+K' });
          await send('Input.insertText', { text });
          await waitForPage(tab, `document.querySelectorAll('.topbar-search-drop [role="option"]').length > 0 && !document.querySelector('.topbar-search-drop').hidden && document.querySelector('.topbar-search-drop [aria-busy]') === null`, { what: 'the dropdown' });
          for (let i = 0; i < 20; i += 1) await key('ArrowDown');
          await key('Enter');
          await waitForPage(tab, `Boolean(document.querySelector('dialog.sdk-dialog-search[open]'))`, { what: 'the window, from Open full search' });
        },
        type: async (text) => {
          await tab.eval(`(() => { const i = document.querySelector('.sdk-dialog-search input'); i.focus(); i.select(); return 1; })()`);
          if (text) await send('Input.insertText', { text }); else await key('Backspace');
          await waitForPage(tab, `(() => { const s = document.querySelector('.sdk-dialog-search [role="status"]').textContent; return ${text.length < 2 ? "document.querySelector('.sdk-dialog-search .sdk-pick-status').textContent.startsWith('Type at least')" : 's.length > 0'}; })()`, { what: `the search for "${text}" to settle` });
        },
        said: () => tab.eval(`document.querySelector('.sdk-dialog-search [role="status"]').textContent`),
        groups: () => tab.eval(`[...document.querySelectorAll('.sdk-dialog-search .sdk-pick-list [role="group"]')].map((g) => [document.getElementById(g.getAttribute('aria-labelledby')).querySelector('.sdk-dialog-search .sdk-pick-group-name').textContent, [...g.querySelectorAll('[role="option"]')].map((r) => (r.querySelector('.sdk-row-title') || r).textContent)])`),
        active: () => tab.eval(`(() => { const i = document.querySelector('.sdk-dialog-search input'); const e = document.getElementById(i.getAttribute('aria-activedescendant')); return e && e.classList.contains('active') ? (e.querySelector('.sdk-row-title') || e).textContent : null; })()`),
        focus: () => tab.eval(`document.activeElement && document.activeElement.id`),
      };
    };

    const p = await open(1280);
    await test('the header\'s box opens the window with what was typed in its field; Escape puts focus back on the box; the rail has no Search row', async () => {
      assert.equal(await p.tab.eval(`document.querySelector('.space-nav-today-card').firstElementChild.className`), 'space-nav-places', 'your places are the card\'s first row again');
      assert.equal(await p.tab.eval(`Boolean(document.querySelector('#space-nav-search'))`), false, 'no Search row in the rail');
      assert.deepEqual(await p.tab.eval(`(() => { const b = document.querySelector('#topbar-search'); const i = b.querySelector('input'); const r = b.getBoundingClientRect(); const bar = document.querySelector('.topbar').getBoundingClientRect(); return [b.parentElement.id === 'topbar' || b.parentElement.classList.contains('topbar'), b.querySelector('.sdk-search') !== null && i.closest('.sdk-search') !== null, b.querySelector('.topbar-search-keys').textContent, i.placeholder, Math.abs((r.left + r.right) / 2 - bar.width / 2) < 4, [...b.querySelectorAll('[data-slot]')].map((e) => e.dataset.slot + e.hidden + e.children.length)]; })()`), [true, true, 'Ctrl+K', 'Search', true, ['leadtrue0', 'tailfalse1']], 'a field in the header\'s middle, centred, the shared search field with its keys inside, nothing before it and the Filters button after');
      await p.tab.click('#topbar-search-input');
      await sleep(300);
      assert.deepEqual([await p.isOpen(), await p.focus()], [false, 'topbar-search-input'], 'focusing the box opens nothing: it is a field you type in');
      await p.send('Input.insertText', { text: 'zel' });
      await waitForPage(p.tab, `document.querySelectorAll('.topbar-search-drop [role="option"]').length > 1`, { what: 'the dropdown' });
      assert.deepEqual(await p.tab.eval(`(() => { const i = document.querySelector('#topbar-search-input'); const pa = document.querySelector('.topbar-search-drop'); const o = [...pa.querySelectorAll('[role="option"]')]; return [document.activeElement === i, i.getAttribute('role'), i.getAttribute('aria-expanded'), pa.querySelector('[role="listbox"]') !== null, pa.classList.contains('sdk-popover-dense'), o[0].classList.contains('active'), i.getAttribute('aria-activedescendant') === o[0].id, o[o.length - 1].textContent.startsWith('Open full search')]; })()`), [true, 'combobox', 'true', true, true, true, true, true], 'a combobox: the field keeps focus, the first row is highlighted, the last row opens the window');
      for (let i = 0; i < 20; i += 1) await p.key('ArrowDown');
      await p.key('Enter');
      await waitForPage(p.tab, p.isOpen, { what: 'the window, from Open full search' });
      assert.deepEqual(await p.tab.eval(`(() => { const i = document.querySelector('.sdk-dialog-search input'); return [i.value, i.selectionStart === 3, document.activeElement === i, document.querySelector('#topbar-search-input').value]; })()`), ['zel', true, true, ''], 'what was typed is in the window\'s field, the caret after it; the box keeps nothing');
      await p.key('Escape');
      assert.deepEqual([await p.isOpen(), await p.focus()], [false, 'topbar-search-input'], 'Escape closes the window and the keyboard is back on the box');
    });
    await test('Ctrl+K focuses the box; the window opens from it once; one character asks nothing', async () => {
      await p.tab.eval(`document.activeElement.blur()`);
      await p.ctrlK();
      assert.deepEqual([await p.isOpen(), await p.focus()], [false, 'topbar-search-input'], 'Ctrl+K puts the caret in the box');
      await p.key('Escape');
      await p.tab.eval(`(() => { const i = document.querySelector('#topbar-search-input'); i.value = ''; return 1; })()`);
      await p.openWin();
      await p.ctrlK();
      assert.equal(await p.tab.eval(`document.querySelectorAll('dialog[open]').length`), 1);
      await p.tab.eval(`(() => { const f = window.fetch; window.__asked = 0; window.fetch = (u, o) => { if (String(u).startsWith('/api/search')) window.__asked += 1; return window.__failSearch ? Promise.reject(new Error('off')) : f(u, o); }; return 1; })()`);
      await p.type('z');
      await sleep(400);
      assert.deepEqual([await p.tab.eval('window.__asked'), await p.groups()], [0, []]);
    });
    await test('groups: the trips by name, Yours, then each trip; the rest of a group as one row; never a trip she is not in', async () => {
      await p.type('zellige');
      const groups = await p.groups();
      assert.deepEqual(groups.map((g) => g[0]), ['Yours', 'Kyoto in spring', 'Lisbon in autumn']);
      assert.deepEqual(groups[0][1], ['Mine']);
      assert.deepEqual([groups[2][1].length, groups[2][1][5]], [6, '2 more in Lisbon in autumn']);
      assert.equal(await p.said(), '9 found in 2 trips and Yours');
      assert.doesNotMatch(await p.tab.eval(`document.querySelector('.sdk-dialog-search').textContent`), /SECRET|Algarve/);
      assert.equal(await p.tab.eval(`[...document.querySelectorAll('.sdk-dialog-search .sdk-space-mark')].every((m) => m.getClientRects().length > 0)`), true, 'each trip\'s mark is drawn');
      await p.type('kyoto');
      const named = await p.groups();
      assert.deepEqual(named[0], ['Trips', ['Kyoto in spring']], 'a trip found by its name comes first');
      assert.ok(named.some((g) => g[0] === 'Kyoto in spring' && g[1].includes('Kyoto zellige shop')));
    });
    await test('the keyboard goes through every group; the row it is on is said and in view', async () => {
      await p.type('zellige');
      assert.equal(await p.active(), 'Mine');
      await p.key('ArrowDown');
      assert.equal(await p.active(), 'Kyoto zellige shop');
      await p.key('ArrowUp'); await p.key('ArrowUp');
      assert.equal(await p.active(), 'Mine', 'and stops at the first');
      for (let i = 0; i < 9; i += 1) await p.key('ArrowDown');
      assert.equal(await p.active(), '2 more in Lisbon in autumn', 'the last');
      assert.equal(await p.tab.eval(`(() => { const r = document.querySelector('.sdk-dialog-search .sdk-pick-row.active').getBoundingClientRect(); const l = document.querySelector('.sdk-dialog-search .sdk-pick-list').getBoundingClientRect(); return r.top >= l.top - 1 && r.bottom <= l.bottom + 1; })()`), true);
    });
    await test('More in: that trip alone, in full; the chip\'s x, or Backspace in an empty field, searches all again', async () => {
      await p.type('zellige');
      await p.tab.click('.sdk-pick-more');
      await waitForPage(p.tab, async () => (await p.groups()).length === 1, { what: 'one group' });
      assert.deepEqual((await p.groups()).map((g) => [g[0], g[1].length]), [['Lisbon in autumn', 7]]);
      assert.equal(await p.tab.eval(`document.querySelector('.sdk-dialog-search .search-chips .sdk-chip-label').textContent`), 'Lisbon in autumn', 'the project is the first applied chip');
      assert.equal(await p.tab.eval(`document.activeElement === document.querySelector('.sdk-dialog-search input')`), true);
      await p.tab.click('.sdk-dialog-search .search-chips .sdk-chip-x');
      await waitForPage(p.tab, async () => (await p.groups()).length === 3, { what: 'every group again' });
      await p.tab.click('.sdk-pick-more');
      await waitForPage(p.tab, async () => (await p.groups()).length === 1, { what: 'one group' });
      await p.type('');
      await p.key('Backspace');
      await waitForPage(p.tab, `!document.querySelector('.sdk-dialog-search .search-chips .sdk-chip-label')`, { what: 'the project chip gone' });
    });
    await test('a word only in a note\'s text: its line, the word marked, its markup as text', async () => {
      await p.type('QUAGGA');
      assert.deepEqual(await p.tab.eval(`(() => { const l = document.querySelector('.sdk-dialog-search .sdk-pick-line'); return [l.textContent, [...l.querySelectorAll('mark')].map((m) => m.textContent), l.querySelectorAll('b').length]; })()`), ['Ask for <b>Ana</b>: the quagga tin is hers.', ['quagga'], 0]);
      assert.match(await p.tab.eval(`document.querySelector('.sdk-dialog-search .sdk-pick-help').textContent`), /the words inside .*notes.*found by title\./);
      await p.type('shelf');
      assert.deepEqual(await p.tab.eval(`[document.querySelectorAll('.sdk-dialog-search .sdk-pick-line').length, document.querySelector('.sdk-row-title mark').textContent]`), [0, 'shelf'], 'found by its title: no line, the title marked');
    });
    await test('nothing found, and a search that fails, say so; Enter then asks again', async () => {
      await p.type('qqxxqq');
      assert.deepEqual([await p.said(), await p.groups()], ['Nothing found for "qqxxqq".', []]);
      await p.tab.eval('window.__failSearch = true');
      await p.type('zellige');
      assert.equal(await p.said(), "Couldn't search. Try again.");
      await p.tab.eval('window.__failSearch = false');
      await p.key('Enter');
      await waitForPage(p.tab, async () => (await p.groups()).length === 3, { what: 'the results' });
      assert.equal(await p.isOpen(), true, 'nothing was opened');
    });
    await test('Enter opens the task in its trip', async () => {
      await p.type('kyoto zellige');
      assert.equal(await p.active(), 'Kyoto zellige shop');
      await p.key('Enter');
      assert.equal(await p.isOpen(), false);
      await waitForPage(p.tab, `[...document.querySelectorAll('[data-in-page-module]')].some((m) => { const d = m.shadowRoot && m.shadowRoot.querySelector('dialog[open]'); return d && [...d.querySelectorAll('input, textarea')].some((i) => i.value === 'Kyoto zellige shop'); })`, { what: 'the task\'s own window' });
      assert.equal(await p.tab.eval(`document.querySelector('.space-nav-current-list').getAttribute('aria-label')`), 'Kyoto in spring');
      await p.ctrlK();
      assert.equal(await p.isOpen(), false, 'not over a module\'s own window');
    });
    const q = await open(1280, '/calendar');
    await test('from the Calendar page: a result opens in its trip; a call key set to Ctrl+K, or a press already taken, wins', async () => {
      await q.tab.eval(`document.addEventListener('keydown', window.__take = (e) => e.preventDefault(), true)`);
      await q.ctrlK();
      assert.equal(await q.isOpen(), false, 'a press something else took');
      await q.tab.eval(`document.removeEventListener('keydown', window.__take, true)`);
      await q.openWin();
      await q.type('kyoto zellige');
      await q.key('Enter');
      await waitForPage(q.tab, `location.pathname === '/' && !location.hash && document.querySelector('.space-nav-current-list')?.getAttribute('aria-label') === 'Kyoto in spring'`, { what: 'the trip on the space page' });
      const auth = { method: 'PATCH', headers: { 'content-type': 'application/json', cookie: cookies.mia.map((c) => `${c.name}=${c.value}`).join('; ') } };
      assert.equal((await fetch(`${server.base}/api/me/call-prefs`, { ...auth, body: JSON.stringify({ muteKey: 'Mod+KeyK' }) })).status, 200);
      const r = await open(1280, '/calendar');
      await r.ctrlK();
      assert.deepEqual([await r.isOpen(), await r.tab.eval(`document.querySelector('#topbar-search .topbar-search-keys').hidden`)], [false, true]);
      await fetch(`${server.base}/api/me/call-prefs`, { ...auth, body: JSON.stringify({ muteKey: 'Mod+KeyD' }) });
    });
    await test('inside a project the box searches that project: the Filters button counts it, the Project row names it, All trips takes it off', async () => {
      assert.equal(await p.tab.eval(`document.querySelector('#topbar-search .search-filters .sdk-badge-micro')?.textContent`), '1', 'the trip open on the page counts as the one filter');
      assert.equal(await p.tab.eval(`document.querySelector('#topbar-search .search-scope') === null && document.querySelector('#topbar-search [data-slot=lead]').children.length`), 0, 'no scope chip in the box');
      await p.tab.eval(`document.querySelector('#topbar-search .search-filters').click()`); // a task's own window is open over the page: press it here
      await waitForPage(p.tab, `[...document.querySelectorAll('.host-menu [role^="menuitem"]')].some((e) => e.textContent.trim().startsWith('Trip'))`, { what: 'the Project row' });
      assert.match(await p.tab.eval(`[...document.querySelectorAll('.host-menu [role^="menuitem"]')].find((e) => e.textContent.trim().startsWith('Trip')).textContent`), /Kyoto in spring/, 'the row says the choice');
      await p.tab.eval(`[...document.querySelectorAll('.host-menu [role^="menuitem"]')].find((e) => e.textContent.trim().startsWith('Trip')).click()`);
      await waitForPage(p.tab, `[...document.querySelectorAll('.host-menu-flyout [role^="menuitem"]')].some((e) => e.textContent.trim() === 'All trips')`, { what: 'the flyout' });
      await p.tab.eval(`[...document.querySelectorAll('.host-menu-flyout [role^="menuitem"]')].find((e) => e.textContent.trim() === 'All trips').click()`);
      await waitForPage(p.tab, `document.querySelector('#topbar-search .search-filters .sdk-badge-micro') === null`, { what: 'all trips' });
    });
    const s = await open(1280, '/calendar');
    const pickFilter = async (t, sel, label) => {
      await t.click(sel);
      await waitForPage(t, `[...document.querySelectorAll('.host-menu [role^="menuitem"]')].some((e) => e.textContent.trim().startsWith('${label}'))`, { what: `the ${label} row` });
      await t.eval(`[...document.querySelectorAll('.host-menu [role^="menuitem"]')].find((e) => e.textContent.trim().startsWith('${label}')).click()`);
    };
    await test('the Project filter: a row in the Filters menu with a flyout of All trips, Yours and each trip; a pick searches there and shows as a chip with its x; the box and the window share it', async () => {
      await waitForPage(s.tab, `document.querySelector('#topbar-search .search-filters') !== null`, { what: 'the Filters button' });
      assert.equal(await s.tab.eval(`document.querySelector('#topbar-search .search-filters .sdk-badge-micro')`), null, 'All trips is the default: no count');
      await s.tab.click('#topbar-search .search-filters');
      await waitForPage(s.tab, `document.querySelector('.host-menu') !== null`, { what: 'the Filters menu' });
      const first = await s.tab.eval(`[...document.querySelectorAll('.host-menu [role^="menuitem"], .host-menu .host-menu-heading')].map((e) => e.textContent.trim()).slice(0, 2)`);
      assert.deepEqual(first, ['Clear filters', 'Trip'], 'the Project row is the first filter');
      await s.tab.eval(`[...document.querySelectorAll('.host-menu [role^="menuitem"]')].find((e) => e.textContent.trim().startsWith('Trip')).click()`);
      await waitForPage(s.tab, `document.querySelector('.host-menu-flyout') !== null`, { what: 'the flyout' });
      const rows = await s.tab.eval(`[...document.querySelectorAll('.host-menu-flyout [role^="menuitem"]')].map((e) => e.textContent.trim())`);
      assert.deepEqual(rows.slice(0, 2), ['All trips', 'Yours']);
      assert.ok(rows.includes('Kyoto in spring') && rows.includes('Lisbon in autumn'));
      assert.ok(!rows.includes('Algarve'), 'never a trip she is not in');
      await s.tab.eval(`[...document.querySelectorAll('.host-menu-flyout [role^="menuitem"]')].find((e) => e.textContent.trim() === 'Kyoto in spring').click()`);
      await waitForPage(s.tab, `document.querySelector('#topbar-search .search-filters .sdk-badge-micro')?.textContent === '1'`, { what: 'the count' });
      await s.tab.click('#topbar-search-input');
      await s.send('Input.insertText', { text: 'zellige' });
      await waitForPage(s.tab, `!document.querySelector('.topbar-search-drop').hidden && document.querySelector('.topbar-search-note').textContent !== 'Searching...' && document.querySelector('.topbar-search-drop [aria-busy]') === null && document.querySelectorAll('.topbar-search-drop .sdk-pick-group-name').length > 0`, { what: 'the dropdown' });
      assert.deepEqual(await s.tab.eval(`[...document.querySelectorAll('.topbar-search-drop .sdk-pick-group-name')].map((e) => e.textContent)`), ['Kyoto in spring'], 'only that trip is searched');
      assert.equal(await s.tab.eval(`[document.querySelector('.topbar-search-chips .sdk-chip-label').textContent, document.querySelector('.topbar-search-chips .sdk-chip-x').getAttribute('aria-label')].join('|')`), 'Kyoto in spring|Remove filter: Kyoto in spring');
      await s.tab.click('.topbar-search-chips .sdk-chip-x');
      await waitForPage(s.tab, `document.querySelectorAll('.topbar-search-drop .sdk-pick-group-name').length === 3`, { what: 'every group again' });
      // the question starts again when the box is cleared
      await s.key('Escape');
      await s.tab.click('#topbar-search .search-filters');
      await waitForPage(s.tab, `document.querySelector('.host-menu') !== null`, { what: 'the Filters menu' });
      await s.tab.eval(`[...document.querySelectorAll('.host-menu [role^="menuitem"]')].find((e) => e.textContent.trim().startsWith('Trip')).click()`);
      await waitForPage(s.tab, `document.querySelector('.host-menu-flyout') !== null`, { what: 'the flyout' });
      await s.tab.eval(`[...document.querySelectorAll('.host-menu-flyout [role^="menuitem"]')].find((e) => e.textContent.trim() === 'Yours').click()`);
      await waitForPage(s.tab, `document.querySelector('#topbar-search .search-filters .sdk-badge-micro')?.textContent === '1'`, { what: 'Yours picked' });
      await s.tab.eval(`(() => { const i = document.querySelector('#topbar-search-input'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
      await waitForPage(s.tab, `document.querySelector('#topbar-search .search-filters .sdk-badge-micro') === null`, { what: 'the scope reset by clearing the box' });
    });
    await test('Filters: a button with a count, a menu of kinds with counts, applied filters as chips with Clear; they narrow the words; with none typed the newest matches; clearing the box resets them', async () => {
      await s.tab.click('#topbar-search-input');
      await s.send('Input.insertText', { text: 'zellige' });
      await waitForPage(s.tab, `!document.querySelector('.topbar-search-drop').hidden && document.querySelector('.topbar-search-note').textContent !== 'Searching...' && document.querySelector('.topbar-search-drop [aria-busy]') === null && document.querySelectorAll('.topbar-search-drop .sdk-pick-group-name').length === 3`, { what: 'the dropdown' });
      assert.equal(await s.tab.eval(`document.querySelector('#topbar-search .search-filters').querySelector('.sdk-badge-micro')`), null, 'no count while nothing is applied');
      await s.tab.click('#topbar-search .search-filters');
      await waitForPage(s.tab, `[...document.querySelectorAll('.host-menu [role^="menuitem"]')].some((e) => /^Tasks\\d/.test(e.textContent.trim()))`, { what: 'the kinds with their counts' });
      const labels = await s.tab.eval(`[...document.querySelectorAll('.host-menu [role^="menuitem"], .host-menu [role="presentation"], .host-menu .host-menu-heading')].map((e) => e.textContent.trim())`);
      for (const w of ['Clear filters', 'Anyone', 'On me', 'Any time', 'Today', 'This week', 'Open', 'Done']) assert.ok(labels.some((l) => l.startsWith(w)), `${w} is in the menu`);
      assert.ok(!labels.some((l) => /Made by|Changed/.test(l)), 'Made by and Changed are not drawn');
      await s.tab.eval(`[...document.querySelectorAll('.host-menu [role^="menuitem"]')].find((e) => e.textContent.trim().startsWith('Done')).click()`);
      await waitForPage(s.tab, `!document.querySelector('.topbar-search-drop').hidden && document.querySelector('.topbar-search-note').textContent !== 'Searching...' && document.querySelector('.topbar-search-drop [aria-busy]') === null && document.querySelector('#topbar-search .search-filters .sdk-badge-micro')?.textContent === '1'`, { what: 'the count and the narrowed list' });
      assert.equal(await s.tab.eval(`document.querySelectorAll('.host-menu').length`), 1, 'the menu stays open for the next pick');
      assert.deepEqual(await s.tab.eval(`[...document.querySelectorAll('.topbar-search-chips .sdk-chip-label')].map((e) => e.textContent)`), ['Done']);
      assert.deepEqual(await s.tab.eval(`[...document.querySelectorAll('.topbar-search-drop [role="option"] .sdk-row-title')].map((e) => e.textContent)`).then((r) => r.filter((t) => !/Open full/.test(t))), ['Zellige sample 7'], 'the words and the filter, together');
      await s.key('Escape');
      await s.tab.click('.topbar-search-chips .sdk-chip-x');
      await waitForPage(s.tab, `document.querySelector('#topbar-search .search-filters .sdk-badge-micro') === null && document.querySelectorAll('.topbar-search-drop .sdk-pick-group-name').length === 3`, { what: 'the chip removed' });
      // no words: the newest matches
      await pickFilter(s.tab, '#topbar-search .search-filters', 'Done');
      await s.key('Escape');
      await s.tab.eval(`(() => { const i = document.querySelector('#topbar-search-input'); i.focus(); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
      await waitForPage(s.tab, `document.querySelector('#topbar-search .search-filters .sdk-badge-micro') === null`, { what: 'the question reset when the box is cleared' });
      await pickFilter(s.tab, '#topbar-search .search-filters', 'Done');
      await waitForPage(s.tab, `!document.querySelector('.topbar-search-drop').hidden && document.querySelector('.topbar-search-note').textContent !== 'Searching...' && document.querySelector('.topbar-search-drop [aria-busy]') === null && document.querySelectorAll('.topbar-search-drop [role="option"]').length > 1`, { what: 'filters alone listing' });
      assert.match(await s.tab.eval(`document.querySelector('.topbar-search-note').textContent`), /No words typed/);
      const listed = await s.tab.eval(`[...document.querySelectorAll('.topbar-search-drop [role="option"] .sdk-row-title')].map((e) => e.textContent)`);
      assert.ok(listed.includes('Pastries in Belem') && !listed.includes('Kyoto zellige shop'), `only what is done, with no words typed: ${JSON.stringify(listed)}`);
      await s.key('Escape');
      await s.tab.eval(`document.querySelector('.topbar-search-chips .search-chips-clear').click()`);
      await waitForPage(s.tab, `document.querySelector('#topbar-search .search-filters .sdk-badge-micro') === null`, { what: 'Clear' });
    });
    await test('the window: the same Filters button and chips under the field; Done narrows; a read that stops early ends in "Searched N of M" with Keep searching, which adds the next blocks, and Stop', async () => {
      await s.tab.eval(`(() => { const i = document.querySelector('#topbar-search-input'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
      await s.openWin('zellige');
      assert.deepEqual(await s.tab.eval(`[...document.querySelectorAll('.sdk-dialog-search .search-window-row > *')].map((e) => e.className.split(' ')[0])`), ['btn', 'search-chips']);
      await pickFilter(s.tab, '.sdk-dialog-search .search-filters', 'Done');
      await s.key('Escape');
      await waitForPage(s.tab, `document.querySelector('.sdk-dialog-search .search-filters .sdk-badge')?.textContent === '1' && document.querySelector('.sdk-dialog-search .search-chips .sdk-chip-label')?.textContent === 'Done'`, { what: 'the window\'s count and chip' });
      assert.equal(await s.isOpen(), true, 'Escape closed the menu, not the window');
      assert.deepEqual((await s.groups()).map((g) => g[1]), [['Zellige sample 7']]);
      await s.tab.click('.sdk-dialog-search .search-chips .sdk-chip-x');
      await waitForPage(s.tab, async () => (await s.groups()).length === 3, { what: 'every group again' });
      // the read stopped early (stubbed: the answer is cut, and the next blocks are made up)
      await s.tab.eval(`(() => { const f = window.fetch; window.__blocks = 0; window.fetch = async (u, o) => {
        if (!String(u).startsWith('/api/search')) return f(u, o);
        const url = new URL(u, location.origin);
        const after = url.searchParams.get('after');
        if (after) { await new Promise((r) => setTimeout(r, 600)); window.__blocks += 1; const last = window.__blocks >= 2; return new Response(JSON.stringify({ q: 'zellige', groups: [{ space: { id: 'x' + window.__blocks, name: 'Block ' + window.__blocks, tone: 'teal' }, rows: [{ ref: { module: 'todo', kind: 'task', scope: 'space', space: 'x', id: 'x' }, title: 'Zellige more ' + window.__blocks, kind: 'task', kindName: 'Task', module: { id: 'todo', name: 'To-do', icon: 'list-check' }, open: true }], more: 0 }], moreGroups: 0, cut: !last, ...(last ? {} : { next: 'n2' }), homesTotal: 6, read: 2 }), { status: 200, headers: { 'content-type': 'application/json' } }); }
        const r = await f(u, o); const a = await r.json(); a.cut = true; a.next = 'n1'; a.homesTotal = 6; a.read = 2; return new Response(JSON.stringify(a), { status: 200, headers: { 'content-type': 'application/json' } });
      }; return 1; })()`);
      await s.type('zellig');
      await waitForPage(s.tab, `document.querySelector('.sdk-dialog-search .search-cut-line')?.textContent === 'Searched 2 of 6 trips. There may be more in the other 4.'`, { what: 'the cut foot' });
      assert.deepEqual(await s.tab.eval(`[...document.querySelectorAll('.sdk-dialog-search .search-cut .btn')].map((e) => e.textContent.trim())`), ['Keep searching', 'Search one trip']);
      const before = (await s.groups()).length;
      await s.tab.click('.sdk-dialog-search .search-cut .btn-primary');
      await waitForPage(s.tab, `document.querySelector('.sdk-dialog-search .search-cut .sdk-progress') !== null`, { what: 'the progress' });
      assert.equal(await s.tab.eval(`document.querySelector('.sdk-dialog-search .search-cut-line').textContent`), 'Searching trip 3 of 6...');
      assert.deepEqual(await s.tab.eval(`[...document.querySelectorAll('.sdk-dialog-search .search-cut .btn')].map((e) => e.textContent.trim())`), ['Stop']);
      await waitForPage(s.tab, async () => (await s.groups()).length === before + 1, { what: 'the first block\'s rows added' });
      assert.equal((await s.groups())[before][0], 'Block 1', 'added at the end, not sorted in');
      await s.tab.click('.sdk-dialog-search .search-cut .btn');
      await sleep(900);
      assert.equal((await s.groups()).length, before + 1, 'Stop ends it: the block still on its way is not added');
      assert.equal(await s.tab.eval(`document.querySelector('.sdk-dialog-search .search-cut-line').textContent`), 'Searched 4 of 6 trips. There may be more in the other 2.');
      await s.tab.click('.sdk-dialog-search .search-cut .btn-primary');
      await waitForPage(s.tab, `/^Searched all 6 trips\\. \\d+ found\\.$/.test(document.querySelector('.sdk-dialog-search .search-cut-line')?.textContent || '')`, { what: 'the end' });
      assert.equal((await s.groups()).length, before + 2);
      await s.key('Escape');
    });
    const m = await open(390);
    await test('on a phone: the magnifier button in the header, a full-height sheet, 44px targets, nothing sideways, focus back on the button', async () => {
      assert.equal(await m.tab.eval(`document.querySelector('#topbar-search').getClientRects().length`), 0, 'the field is not drawn on a phone');
      assert.ok(await m.tab.eval(`parseFloat(getComputedStyle(document.querySelector('#topbar-search-button'), '::after').height)`) >= 44, 'a 44px target, as the menu button and the bell');
      await m.tab.click('#topbar-search-button');
      await waitForPage(m.tab, m.isOpen, { what: 'the sheet' });
      await m.type('zellige');
      assert.deepEqual(await m.tab.eval(`(() => { const d = document.querySelector('.sdk-dialog-search'); const r = d.getBoundingClientRect(); const h = (s) => Math.min(...[...d.querySelectorAll(s)].map((e) => e.getBoundingClientRect().height)); return [r.width === innerWidth, r.height === innerHeight, h('.sdk-pick-row') >= 44, h('input') >= 44, d.scrollWidth <= innerWidth && document.querySelector('.sdk-dialog-search .sdk-pick-list').scrollWidth <= document.querySelector('.sdk-dialog-search .sdk-pick-list').clientWidth]; })()`), [true, true, true, true, true]);
      await m.type('quagga');
      assert.equal(await m.tab.eval(`(() => { const k = document.querySelector('.sdk-dialog-search .sdk-pick-line mark').getBoundingClientRect(); const l = document.querySelector('.sdk-dialog-search .sdk-pick-line').getBoundingClientRect(); return k.right <= l.right; })()`), true, 'the word found is on the line\'s visible part');
      await m.tab.click('.sdk-dialog-search .sdk-dialog-close');
      assert.deepEqual([await m.isOpen(), await m.focus()], [false, 'topbar-search-button']);
    });
  } catch (err) {
    failures.push(`the browser part stopped: ${err.stack || err.message}`);
  } finally {
    for (const t of tabs) try { await t.close(); } catch { /* best effort */ }
    try { if (browser) { browser.cdp.ws.close(); browser.child.kill(); fs.rmSync(browser.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } } catch { /* best effort */ }
    if (server) await stopServer(server);
    fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
if (failures.length) { console.error(`check-search-window: ${failures.length} failed, ${n} passed\n  - ${failures.join('\n  - ')}`); process.exit(1); }
console.log(`check-search-window: ${n} tests passed${note}`);
process.exit(0);
