#!/usr/bin/env node
/*
 * check-schedule-board-rows.mjs -- Project's Board rows and filters, the parts that need no browser (plan-projects-kanban.md,
 * step 5b):
 *   - which row a piece of work is in (by milestone: the milestone it is under; by person: its first owner), the no-row row's work,
 *     milestones in outline order and people by name, a row with no shown work left out;
 *   - the filters: who (any, and no one), tags (has all), phase and milestone (one each, or none), groups combined with "and", a
 *     kept value read safely and what is gone dropped, a move that cannot hide work, what "+" starts new work with;
 *   - the stored `rowsBy` survives every column change and the board's own cleaning;
 *   - the page: the Rows switch only for `columns` and one board write with Undo, the rows and filters in the board and the toolbar,
 *     the kept value, "Showing 4 of 12", "Nothing matches.", the toast, the words through `labels`.
 * The live part (the switch, the rows, the drop, the filters, the member, the phone) is tools/check-schedule-board-rows.mjs.
 * Usage: node modules/schedule/test/check-schedule-board-rows.mjs. Exits 1 on any failure.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

// The SDK's search matcher, as a page hands it to the library (host.util.text).
const sdkSrc = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'public', 'sdk', 'host.js'), 'utf8');
const sdkWin = { addEventListener() {}, location: { search: '' }, navigator: {} };
sdkWin.parent = sdkWin;
new Function('window', 'document', sdkSrc)(sdkWin, { createElement: (tag) => ({ tag }) });
const searchText = sdkWin.createHost({ call: async () => ({}), root: { appendChild() {} }, rootElement: {} }).host.util.text;
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => fs.readFileSync(path.join(dir, ...p), 'utf8');
const L = new Function('searchText', `${read('src', 'schedule-lib.js')}\nreturn { scClean, scRowsByOk, scSearchOn, scSearchHit, scSearchView, scBoardRows, scRowOf, scMilestoneOf, scFilterEmpty, scFilterOn, scFilterClean, scFilterView, scFilterMatch, scFilterSeed, SC_NONE, scDefaultBoard, scBoardValue, scBoardFrom, scRenameColumn, scMoveColumn, scAddColumn, scSetColumnFlag, scDeleteColumn };`)(searchText);
const page = read('src', 'schedule.js');
const html = read('src', 'schedule.html');

let passed = 0;
const fails = [];
async function test(name, fn) { try { await fn(); passed += 1; } catch (err) { fails.push(`${name}: ${err.message}`); } }
const names = { u1: 'Mia', u2: 'Ben', u3: 'Zed' };
const nameOf = (k) => names[k] || '';
const E = (id, o) => L.scClean(id, o);
const plan = () => [
  E('m2', { kind: 'milestone', title: 'Beta', order: 'b' }),
  E('m1', { kind: 'milestone', title: 'Alpha', order: 'a' }),
  E('w1', { kind: 'work', title: 'One', parent: 'm1', owners: ['u2', 'u1'], tags: ['x', 'y'], phase: 'p1', order: 'a' }),
  E('w2', { kind: 'work', title: 'Two', parent: 'm2', owners: ['u1'], tags: ['x'], order: 'a' }),
  E('w3', { kind: 'work', title: 'Three', owners: [], order: 'c' }),
  E('n1', { kind: 'work', title: 'Nested', parent: 'w1', owners: ['u3'], order: 'a' }),
  E('note', { kind: 'note', title: 'A note', parent: 'm1', order: 'b' }),
];
const works = () => plan().filter((e) => e.kind === 'work');
const byId = () => new Map(plan().map((e) => [e.id, e]));
const rowsOf = (shown, by) => L.scBoardRows(shown, by, plan(), nameOf);

await test('by milestone: the milestone it is under, the nearest above, none goes to the last row', () => {
  const r = rowsOf(works(), 'milestone');
  assert.deepEqual(r.rows, [{ id: 'm1', label: 'Alpha' }, { id: 'm2', label: 'Beta' }], 'in outline order, not the order they were made');
  assert.equal(r.of.get('w1'), 'm1');
  assert.equal(r.of.get('w2'), 'm2');
  assert.equal(r.of.get('n1'), 'm1', 'work under work is in its milestone\'s row');
  assert.equal(r.of.get('w3'), '', 'no milestone: the last row');
});
await test('by person: the first owner, people by name, no one goes to the last row', () => {
  const r = rowsOf(works(), 'owners');
  assert.deepEqual(r.rows.map((x) => x.label), ['Ben', 'Mia', 'Zed'], 'by name');
  assert.equal(r.of.get('w1'), 'u2', 'the first owner only');
  assert.equal(r.of.get('w2'), 'u1');
  assert.equal(r.of.get('w3'), '');
});
await test('a person who left is "Someone who left"; none and an unknown value draw no rows', () => {
  const r = L.scBoardRows([E('x', { kind: 'work', title: 'X', owners: ['gone'] })], 'owners', [], () => '', 'Someone who left');
  assert.deepEqual(r.rows, [{ id: 'gone', label: 'Someone who left' }]);
  assert.deepEqual(rowsOf(works(), '').rows, []);
  assert.deepEqual(rowsOf(works(), 'nonsense').rows, []);
});
await test('a row with no shown work is not drawn', () => {
  const shown = works().filter((e) => e.id === 'w2');
  assert.deepEqual(rowsOf(shown, 'milestone').rows, [{ id: 'm2', label: 'Beta' }]);
  assert.deepEqual(rowsOf(shown, 'owners').rows, [{ id: 'u1', label: 'Mia' }]);
});
await test('a loop of parents never hangs a row', () => {
  const a = E('a', { kind: 'work', title: 'A', parent: 'b' });
  const b = E('b', { kind: 'work', title: 'B', parent: 'a' });
  assert.equal(L.scMilestoneOf(a, new Map([['a', a], ['b', b]])), '');
});

const f = (o) => ({ ...L.scFilterEmpty(), ...o });
const pass = (filter) => works().filter((e) => L.scFilterMatch(e, filter, byId())).map((e) => e.id).join();
await test('filter who: any person chosen, and No one', () => {
  assert.equal(pass(f({})), 'w1,w2,w3,n1');
  assert.equal(pass(f({ who: ['u1'] })), 'w1,w2', 'any owner counts, not only the first');
  assert.equal(pass(f({ who: ['u1', 'u3'] })), 'w1,w2,n1', 'any of the people chosen');
  assert.equal(pass(f({ who: [L.SC_NONE] })), 'w3');
  assert.equal(pass(f({ who: ['u3', L.SC_NONE] })), 'w3,n1');
});
await test('filter tag: has all of them', () => {
  assert.equal(pass(f({ tags: ['x'] })), 'w1,w2');
  assert.equal(pass(f({ tags: ['x', 'y'] })), 'w1');
});
await test('filter phase and milestone: one choice, or none', () => {
  assert.equal(pass(f({ phase: 'p1' })), 'w1');
  assert.equal(pass(f({ phase: L.SC_NONE })), 'w2,w3,n1');
  assert.equal(pass(f({ milestone: 'm1' })), 'w1,n1');
  assert.equal(pass(f({ milestone: L.SC_NONE })), 'w3');
});
await test('groups combine with and', () => {
  assert.equal(pass(f({ who: ['u1'], tags: ['x'], milestone: 'm2' })), 'w2');
  assert.equal(pass(f({ who: ['u1'], milestone: L.SC_NONE })), '');
});
await test('no filter filters nothing; a filter reads no column, so a move cannot hide a card', () => {
  assert.equal(L.scFilterOn(f({})), false);
  const moved = { ...works()[0], column: 'done', done: true };
  assert.equal(L.scFilterMatch(moved, f({ who: ['u1'], tags: ['x'], phase: 'p1', milestone: 'm1' }), byId()), true);
  assert.ok(!/column/.test(L.scFilterMatch.toString()), 'scFilterMatch does not read the column');
});
await test('a kept filter is read safely, and what is gone is dropped', () => {
  assert.deepEqual(L.scFilterClean(null, null), f({}));
  assert.deepEqual(L.scFilterClean('x', null), f({}));
  assert.deepEqual(L.scFilterClean({ who: 'u1', tags: [1, 'a', 'a'], phase: 5, milestone: {} }, null), f({ tags: ['a'] }));
  const have = { who: new Set(['u1']), tags: new Set(['x']), phases: new Set(['p1']), milestones: new Set(['m1']) };
  assert.deepEqual(L.scFilterClean({ who: ['u1', 'u9', L.SC_NONE], tags: ['x', 'gone'], phase: 'p9', milestone: L.SC_NONE }, have), f({ who: ['u1', L.SC_NONE], tags: ['x'], milestone: L.SC_NONE }));
});
await test('"+" while filtered starts with the filter\'s choices', () => {
  assert.deepEqual(L.scFilterSeed(f({})), {});
  assert.deepEqual(L.scFilterSeed(f({ milestone: 'm1', phase: 'p1', who: ['u1'], tags: ['x', 'y'] })), { parent: 'm1', phase: 'p1', owners: ['u1'], tags: ['x', 'y'] });
  assert.deepEqual(L.scFilterSeed(f({ who: ['u1', 'u2'] })), {}, 'two people: no one is chosen for it');
  assert.deepEqual(L.scFilterSeed(f({ who: [L.SC_NONE], milestone: L.SC_NONE, phase: L.SC_NONE })), {}, 'no one, no milestone, no phase: nothing to fill in');
});
await test('rowsBy is stored as "milestone" or "owners" or not at all, and every column change keeps it', () => {
  const b = { ...L.scDefaultBoard('stages'), rowsBy: 'owners' };
  const v = L.scBoardValue(b);
  assert.equal(v.rowsBy, 'owners');
  assert.equal(L.scBoardFrom(v, 'stages').rowsBy, 'owners');
  assert.equal(L.scBoardFrom({ ...v, rowsBy: 'person' }, 'stages').rowsBy, undefined, 'any other word is not stored');
  assert.equal('rowsBy' in L.scBoardValue(L.scDefaultBoard('stages')), false);
  assert.equal(L.scRenameColumn(b, 'doing', 'Under way').board.rowsBy, 'owners');
  assert.equal(L.scMoveColumn(b, 'doing', 1).board.rowsBy, 'owners');
  assert.equal(L.scAddColumn(b, 'Review').board.rowsBy, 'owners');
  assert.equal(L.scSetColumnFlag(b, [], 'doing', true, { rollup: () => ({}) }).board.rowsBy, 'owners');
  assert.equal(L.scDeleteColumn(b, 'doing', 'todo', [], { rollup: () => ({}) }).board.rowsBy, 'owners');
});

await test('the page: Rows is a toolbar switch, one board write with Undo', () => {
  assert.doesNotMatch(html, /rows-switch|board-bar/, 'no row of its own: the toolbar carries the switch');
  assert.match(page, /type: 'tabs', id: 'board-rows', label: 'Rows'/, 'the system switch, in the toolbar');
  assert.match(page, /\{ id: 'owners', label: 'By person' \}/);
  assert.match(page, /const rowsAsk = \(\) => canColumns\(\) \|\| \(pullOn\(\) && canEdit\);\s*const ROWS_FIELD_OPTIONS/, 'the switch is for the columns right (or, in a followed plan, this person\'s own rows)');
  assert.match(page, /if \(!canColumns\(\) \|\| next === \(b\.rowsBy \|\| ''\)\) return;/, 'only the columns right writes the board');
  assert.match(page, /changeColumns\(board2, \[\], /, 'rows change through the column changes\' one write and Undo');
  assert.match(page, /rowsBy = next/);
  assert.match(page, /delete board2\.rowsBy/, 'None stores nothing');
});
await test('rows by tag: a card in its first tag\'s row, rows in the plan\'s tag order, the rest in the last row', () => {
  const tags = [{ id: 'b', label: 'Beta' }, { id: 'a', label: 'Alpha' }];
  const works = [
    { id: 'w1', kind: 'work', title: 'One', tags: ['a', 'b'] },
    { id: 'w2', kind: 'work', title: 'Two', tags: ['b'] },
    { id: 'w3', kind: 'work', title: 'Three', tags: [] },
    { id: 'w4', kind: 'work', title: 'Four', tags: ['gone'] },
  ];
  const r = L.scBoardRows(works, 'tags', works, () => '', 'x', [], tags);
  assert.deepEqual(r.rows, [{ id: 'b', label: 'Beta' }, { id: 'a', label: 'Alpha' }], 'the plan\'s order, only tags with work');
  assert.deepEqual([...r.of], [['w1', 'a'], ['w2', 'b'], ['w3', ''], ['w4', '']], 'a card is in its first tag\'s row; a gone tag is the last row');
  assert.equal(L.scRowsByOk('tags'), true);
  assert.match(page, /id: 'tags', label: `By \$\{label\('tag'\)\}`/, 'the switch offers it when the plan has tags');
});
await test('the page: the status line says what the rows are made from, only on the Board and only when rows are on', () => {
  assert.match(page, /if \(onBoard && rowsNow\(currentBoard\(\)\)\) status\.push\(\{ text: rowsStatus\(rowsNow\(currentBoard\(\)\)\), icon: 'table-columns' \}\);/);
  const fn = page.slice(page.indexOf('function rowsStatus'), page.indexOf('function rowsLabels'));
  for (const w of ['person', 'label(\'tag\')', "kindWord('milestone')", 'f.label']) assert.ok(fn.includes(w), w);
  assert.match(fn, /slice\(0, 60\)/, 'a status item holds 60 characters');
});
await test('search: every word in the title, number, a person, a tag or a field choice; a match keeps its milestone', () => {
  const ctx = { nameOf: (k) => ({ p1: 'Mia Alvarez', p2: 'Thomas' }[k] || ''), tagLabel: (t) => ({ a: 'Alpha', b: 'critical' }[t] || ''), fieldWords: (e) => (e.fields && e.fields.area === 'web' ? ['Web'] : []) };
  const ms = { id: 'm1', kind: 'milestone', title: 'Launch day', owners: [], tags: [] };
  const w1 = { id: 'w1', kind: 'work', title: 'Server: slow start', parent: 'm1', owners: ['p1'], tags: ['a'], fields: { area: 'web' }, source: { number: 377 } };
  const w2 = { id: 'w2', kind: 'work', title: 'Chat: no sound', parent: 'm1', owners: ['p2'], tags: ['b'], fields: {} };
  const w3 = { id: 'w3', kind: 'work', title: 'Order cake', owners: [], tags: [], fields: {} };
  const all = [ms, w1, w2, w3];
  const ids = (q) => L.scSearchView(all, q, ctx).shown.map((e) => e.id);
  assert.deepEqual(ids(''), ['m1', 'w1', 'w2', 'w3'], 'no words: the whole plan');
  assert.deepEqual(ids('slow'), ['m1', 'w1'], 'a title word, with its milestone');
  assert.deepEqual(ids('#377'), ['m1', 'w1'], 'the issue number');
  assert.deepEqual(ids('#37'), [], 'a # number is exactly that number');
  assert.deepEqual(ids('37'), ['m1', 'w1'], 'a plain number is found anywhere');
  assert.deepEqual(ids('377'), ['m1', 'w1']);
  assert.deepEqual(ids('mia'), ['m1', 'w1'], 'a person\'s name');
  assert.deepEqual(ids('CRITICAL'), ['m1', 'w2'], 'a tag, any case');
  assert.deepEqual(ids('web'), ['m1', 'w1'], 'a field choice');
  assert.deepEqual(ids('server web'), ['m1', 'w1'], 'every word must match');
  assert.deepEqual(ids('server chat'), [], 'no work has both');
  assert.deepEqual(ids('cake'), ['w3'], 'work under no milestone');
  assert.equal(L.scSearchView(all, 'a', ctx).hits, 3, 'hits count work only');
  assert.equal(L.scSearchView(all, 'x'.repeat(200), ctx).on, true);
  assert.equal(L.scSearchOn('#'), false, 'a lone # is no word');
  assert.equal(L.scSearchHit({ id: 'z', title: `${'x'.repeat(80)}y`, owners: [], tags: [] }, 'x'.repeat(200), {}), true, 'only the first 80 characters are read');
});
await test('the Status filter: open or done, kept clean; the List and Timeline narrow by every Filters group', () => {
  const f = (o) => ({ ...L.scFilterEmpty(), ...o });
  assert.equal(L.scFilterEmpty().done, '');
  assert.equal(L.scFilterOn(f({ done: 'open' })), true, 'a Status choice is a filter');
  assert.equal(L.scFilterClean({ done: 'open' }, null).done, 'open');
  assert.equal(L.scFilterClean({ done: 'done' }, null).done, 'done');
  assert.equal(L.scFilterClean({ done: 'whatever' }, null).done, '', 'anything else is dropped');
  const ms = { id: 'm1', kind: 'milestone', title: 'Launch', owners: [], tags: [], fields: {}, done: false };
  const a = { id: 'a', kind: 'work', title: 'A', parent: 'm1', owners: ['p1'], tags: ['t'], fields: {}, done: true };
  const b = { id: 'b', kind: 'work', title: 'B', parent: 'm1', owners: [], tags: [], fields: {}, done: false };
  const c = { id: 'c', kind: 'work', title: 'C', owners: ['p1'], tags: [], fields: {}, done: false };
  const note = { id: 'n', kind: 'note', title: 'N', owners: [], tags: [], fields: {}, done: false };
  const all = [ms, a, b, c, note];
  const byId = new Map(all.map((e) => [e.id, e]));
  const ids = (flt) => L.scFilterView(all, flt, byId).shown.map((e) => e.id);
  assert.deepEqual(ids(L.scFilterEmpty()), ['m1', 'a', 'b', 'c', 'n'], 'no filter: the whole plan, notes too');
  assert.deepEqual(ids(f({ done: 'done' })), ['m1', 'a'], 'done work, under its milestone');
  assert.deepEqual(ids(f({ done: 'open' })), ['m1', 'b', 'c'], 'open work: the note is not work, and goes');
  assert.deepEqual(ids(f({ who: ['p1'] })), ['m1', 'a', 'c'], 'a person');
  assert.deepEqual(ids(f({ tags: ['t'], done: 'done' })), ['m1', 'a'], 'groups combine');
  assert.deepEqual(ids(f({ tags: ['t'], done: 'open' })), [], 'with nothing that passes, nothing is shown');
  assert.equal(L.scFilterView(all, f({ done: 'open' }), byId).hits, 2, 'hits count work only');
  assert.equal(L.scFilterMatch(a, f({ done: 'open' }), byId), false);
  assert.equal(L.scFilterMatch(b, f({ done: 'open' }), byId), true);
});
await test('the page: Filters on every view, a Status group, and one narrowed view for the List, the Timeline and the status line', () => {
  assert.match(page, /\.\.\.\(state\.entries\.size \? filterItems\(\) : \[\]\),/, 'the Filters are not Board only');
  assert.match(page, /id: 'f-done', label: 'Status', single: true/, 'a Status group');
  assert.match(page, /else if \(id === 'f-done'\) f\.done = value === 'open' \|\| value === 'done' \? value : '';/);
  assert.match(page, /const filtered = scFilterView\(all, currentFilter\(\), byId\);\s*const found = scSearchView\(filtered\.shown, state\.search, searchCtx\(\)\);/, 'the filter first, then the search');
  assert.match(page, /const view = narrowed\(\);/, 'the List');
  assert.match(page, /const all = narrowed\(\)\.shown;/, 'the Timeline');
  assert.doesNotMatch(page, /\.\.\.\(onBoard \? filterItems\(\) : \[\]\)/);
});
await test('the page: rows and the words people read go to the board', () => {
  assert.match(page, /scBoardRows\(v\.shown, rowsBy, list\(\), nameOf/);
  assert.match(page, /noRow: 'No one', otherRow: 'Change who is doing it in Edit\.'/);
  assert.match(page, /noRow: `No \$\{kindWord\('milestone'\)\}`, otherRow: `Change the \$\{kindWord\('milestone'\)\} in Edit\.`/);
  assert.match(page, /board\.set\(cards, columns, rows\)/);
  assert.match(page, /boardRowsBy !== rowsKey\) \{ board\.destroy\(\)/, 'a change of rows draws the board again: its words are given when it is made');
  assert.doesNotMatch(page, /No milestone|Every milestone/, 'the level words go through labels');
});
await test('the page: the Filters groups, on the Board only, kept per person', () => {
  assert.match(page, /const onBoard = state\.view === 'board'/);
  for (const id of ['f-who', 'f-tags', 'f-phase', 'f-milestone']) assert.match(page, new RegExp(`id: '${id}'`));
  assert.match(page, /type: 'chips', id: 'f-phase', label: 'Phase', single: true/);
  assert.match(page, /schedule-filter:\$\{info\.context\.spaceId/);
  assert.match(page, /localStorage\.setItem\(FILTER_KEY[^\n]*catch/, 'a failed write is harmless');
  assert.match(page, /try \{ state\.filter = scFilterClean\(JSON\.parse\(localStorage\.getItem\(FILTER_KEY\)[^\n]*catch/, 'a failed read is harmless');
  const body = (name) => { const at = page.indexOf(`function ${name}(`); return page.slice(at, page.indexOf('\n  }\n', at)); };
  for (const view of ['renderList', 'renderTimeline']) { assert.ok(body(view).length > 50, `${view} found`); assert.doesNotMatch(body(view), /scFilterMatch|boardWork|currentFilter/, `${view} has no filters`); }
});
await test('the page: the status line, "Nothing matches.", "+" and the toast', () => {
  assert.match(page, /Showing \$\{v\.shown\.length\} of \$\{v\.works\.length\}/);
  assert.match(page, /boardOpts\.empty = 'Nothing matches\.'/);
  assert.match(page, /\.\.\.scFilterSeed\(currentFilter\(\)\)/);
  assert.match(page, /say\('Added\. The filter hides it\.'\)/);
});
await test('no agent action reads rows or filters', () => {
  const actions = read('src', 'schedule-lib-actions.js');
  assert.doesNotMatch(actions, /rowsBy|scFilter|scBoardRows/);
});

console.log(`check-schedule-board-rows: ${passed} passed${fails.length ? `, ${fails.length} failed` : ''}`);
for (const f2 of fails) console.error(`  FAIL ${f2}`);
process.exit(fails.length ? 1 : 0);
