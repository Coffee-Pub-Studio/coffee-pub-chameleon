#!/usr/bin/env node
/*
 * check-travel-search.mjs -- the Itinerary's search box (issue #1329): travel-lib-search.js run on its own with the SDK's real
 * matcher (host.util.text, public/sdk/host.js), then the page's wiring read from travel.js. What an object is searched by (title,
 * place, address, notes, confirmation code, from, to, airline, number, the owners' names), that every typed word must be found in
 * any case, that nothing typed finds everything, what a decision is searched by, and that a page with no matcher never searches.
 * Exits 1 on any failure.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (n) => fs.readFileSync(path.join(ROOT, 'modules', 'travel', 'src', n), 'utf8');
const sdk = fs.readFileSync(path.join(ROOT, 'public', 'sdk', 'host.js'), 'utf8');
const win = { addEventListener() {}, location: { search: '' } };
win.parent = win;
new Function('window', 'document', sdk)(win, { createElement: (tag) => ({ tag }) });
const text = win.createHost({ call: async () => ({}), root: { appendChild() {} }, rootElement: {} }).host.util.text;

const build = (matcher) => new Function('searchText', `${read('travel-lib-search.js')}\nreturn { searchFields, searchHit, searchOn, decisionFields, decisionHit };`)(matcher);
const { searchFields, searchHit, searchOn, decisionHit } = build(text);
const none = build(undefined);

let failures = 0;
const test = (name, fn) => {
  try { fn(); console.log(`ok - ${name}`); } catch (err) { failures += 1; console.log(`not ok - ${name}\n  ${err.message}`); }
};
const names = { k1: 'Mia Alvarez', k2: 'Sam Okafor' };
const nameOf = (k) => names[k] || 'Someone';
const flight = { id: 'a', kind: 'journey', mode: 'flight', title: 'Flight to Lisbon', from: 'New York', to: 'Lisbon', operator: 'TAP Air Portugal', number: 'TP 205', confirm: 'QX81ZP', notes: 'Window seat, vegetarian meal', owners: ['k1'] };
const hotel = { id: 'b', kind: 'stay', title: 'Hotel Avenida Palace', place: 'Praca dos Restauradores', address: 'Rua 1 de Dezembro 123', confirm: 'HAP-4471', owners: [] };

test('an object is searched by what its card shows', () => {
  for (const q of ['lisbon', 'new york', 'tap', 'tp 205', 'qx81zp', 'vegetarian', 'mia']) assert.ok(searchHit(q, flight, nameOf), q);
  for (const q of ['avenida', 'restauradores', 'dezembro', 'hap-4471']) assert.ok(searchHit(q, hotel, nameOf), q);
});
test('every word typed must be found, in any case', () => {
  assert.ok(searchHit('LISBON  mia', flight, nameOf));
  assert.ok(!searchHit('lisbon sam', flight, nameOf));
  assert.ok(!searchHit('lisbon', hotel, nameOf));
});
test('an owner is found by name, not by key', () => {
  assert.ok(searchHit('alvarez', flight, nameOf));
  assert.ok(!searchHit('k1', flight, nameOf));
});
test('nothing typed finds everything, and is not a search', () => {
  assert.ok(searchHit('', flight, nameOf) && searchHit('   ', hotel, nameOf));
  assert.equal(searchOn(''), false);
  assert.equal(searchOn('  '), false);
  assert.equal(searchOn('tap'), true);
});
test('a missing field, a missing owner list or a bad object is skipped, not an error', () => {
  assert.deepEqual(searchFields(null, nameOf), []);
  assert.ok(searchHit('x', { id: 'c', title: 'x' }, nameOf));
  assert.ok(!searchHit('x', { id: 'c' }, nameOf));
});
test('a decision is searched by its title, line, kind and module', () => {
  const poll = { title: 'Where do we eat on the first night?', subtitle: 'Closes Oct 20', kindName: 'Poll', module: { name: 'Polls' } };
  assert.ok(decisionHit('eat night', poll));
  assert.ok(decisionHit('closes', poll));
  assert.ok(decisionHit('polls', poll));
  assert.ok(!decisionHit('hotel', poll));
});
test('a page with no matcher (the widget) never searches', () => {
  assert.equal(none.searchOn('tap'), false);
  assert.equal(none.searchHit('tap', flight, nameOf), true);
});
test('the search library does not write its own word-splitting matcher (tools/check-sdk-text.mjs holds the rule for every module)', () => {
  assert.ok(!/split\(\s*\/\\s\+\/\s*\)/.test(read('travel-lib-search.js')));
});

// Move up and Move down while a search narrows the list swap with the nearest object still shown, not with a hidden one.
const lib = new Function('ymd', 'parseYmd', `${read('travel-lib.js')}\nreturn { nudge };`)((d) => d, (s) => s);
test('Move up and Move down skip the objects a search hides', () => {
  const o = (id, order) => ({ id, order, time: null });
  const list = [o('n1', 10), o('n2', 20), o('n3', 30)];
  const shown = (i) => i.id !== 'n2';
  assert.deepEqual(lib.nudge(list, list[2], -1), { n3: { order: 20 }, n2: { order: 30 } }, 'with nothing hidden it swaps with the one above');
  assert.deepEqual(lib.nudge(list, list[2], -1, shown), { n3: { order: 10 }, n1: { order: 30 } }, 'with n2 hidden it swaps with n1');
  assert.deepEqual(lib.nudge(list, list[0], 1, shown), { n1: { order: 30 }, n3: { order: 10 } }, 'and downwards');
  assert.equal(lib.nudge(list, list[0], -1, shown), null, 'nothing visible above the first');
  assert.deepEqual(lib.nudge(list, { id: 't', order: 1, time: '09:00' }, 1, shown), { t: { time: '09:30' } }, 'a timed object still moves by half an hour');
});
test('the page passes the search to Move up and Move down', () => {
  const js = read('travel.js');
  assert.ok(js.includes('plan.nudgeItem(id, -1, hit)') && js.includes('plan.nudgeItem(id, 1, hit)'));
  assert.ok(read('travel-lib-plan.js').includes('async function nudgeItem(id, direction, keep)'));
});

test('the page wires the search: the helper, the toolbar item, the filters and the notice', () => {
  const js = read('travel.js');
  assert.ok(js.indexOf('const searchText = host.util.text;') > 0 && js.indexOf('const searchText = host.util.text;') < js.indexOf('/*__LIB__*/'), 'searchText before the lib');
  assert.ok(js.includes("{ type: 'search', id: 'plan-search', value: state.search"), 'the box, with the query passed back');
  assert.ok(/host\.on\('toolbar'[\s\S]*?plan-search[\s\S]*?setTimeout\(render, 180\)/.test(js), 'typed words arrive and draw again after a pause');
  assert.ok(js.includes('.slice(0, SEARCH_MAX)'), 'the query is capped');
  assert.ok(js.includes('const list = (by.get(day) || []).filter(hit);') && js.includes('plan.atJoint(after).filter(placedOnLine).filter(hit)') && js.includes('&& hit(i));'), 'the days narrow');
  assert.ok(js.includes('bookings(plan.list()).filter(hit)') && js.includes('openDecisions().filter(decisionShown)'), 'bookings and decisions narrow');
  assert.ok(js.includes("`Found ${some.length} of ${all.length}`") && js.includes('Nothing matches'), 'the status line and the notice');
  assert.ok(js.includes('canEdit && !found ? plan.suggestions.filter('), 'other modules\' suggestions are not drawn while a search narrows the day');
  assert.ok(js.includes("const SEARCH_VIEWS = ['days', 'bookings', 'decisions'];"), 'only the three views');
});

if (failures) { console.log(`${failures} failed`); process.exit(1); }
console.log('check-travel-search: OK');
