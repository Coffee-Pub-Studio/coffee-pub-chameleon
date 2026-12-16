/*
 * check-maps-page-requests.mjs -- what Maps' page adds around the actions library when it carries a person's request (GitHub
 * #1117, item 2). The library can't read the person's own store nor reach the place search, so the page does both:
 *   - addPlace with a bookmark beside a shared place ("person" with "environment" or "space" in `in`) is refused, before
 *     anything is written, when the person's list already holds MAX_SAVED (1000), as the form's Add to my list is; a private
 *     place (only "person"), someone else's request and a list under the cap are not;
 *   - after addPlace, the search result the place was saved from (its `origin`) is marked used (host.geocode.used), as a pick
 *     in the page's own search is; nothing is marked for another action or a place with no origin.
 * The real code is cut out of src/maps-lib-g-list-view.js and run with the real list model and a stand-in host.
 *
 * Usage: node modules/maps/test/check-maps-page-requests.mjs. Exits 1 on any failure.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
const geo = {
  oneLine: (t, n) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim().slice(0, n),
  inRange: (a, b) => Math.abs(a) <= 90 && Math.abs(b) <= 180,
  round6: (x) => Math.round(x * 1e6) / 1e6,
};
const L = new Function('geo', 'LIB_TYPES', 'word', `${read('src/maps-lib-f-list-model.js')}\nreturn listModel(geo, LIB_TYPES, word);`)(geo, JSON.parse(read('src/maps-lib-types.json')), (k) => k);
const view = read('src/maps-lib-g-list-view.js');
// The lines from the one starting with `start` to the first after it that is exactly `end`.
function cut(start, end) {
  const lines = view.split('\n');
  const a = lines.findIndex((l) => l.startsWith(start));
  assert.ok(a >= 0, `${start.trim()} found`);
  const b = lines.findIndex((l, i) => i > a && l === end);
  assert.ok(b > a, `the end of ${start.trim()} found`);
  return lines.slice(a, b + 1).join('\n');
}
const ownLine = view.split('\n').find((l) => l.startsWith('  const ownRequest = '));
const addToSrc = cut('        const addTo = async (i, ctx) => {', '        };');
const afterSrc = cut('  const libraryAfter = async ({ action, writes }) => {', '  };');

let passed = 0;
const fails = [];
async function test(name, fn) { try { await fn(); passed += 1; } catch (err) { fails.push(`${name}: ${err.message}`); } }

const HERE = 's1';
// The page's addTo with a list of `count` bookmarks, the page person u-ann; answers { addTo, calls } (calls: the library's).
function page(count) {
  const calls = [];
  const lists = [];
  const host = { storage: { list: async (prefix, at) => { lists.push({ prefix, at }); return Array.from({ length: count }, (_, i) => ({ key: `${prefix}e:p${i}`, value: {} })); } } };
  const lib = { addPlace: async (i, ctx) => { calls.push({ i, ctx }); return { ok: true }; } };
  const addTo = new Function('host', 'lib', 'here', 'ticksFromIn', 'homeFor', 'SAVED_PREFIX', 'MAX_SAVED', 'personal', 'info',
    `${ownLine}\n${addToSrc}\nreturn addTo;`)(host, lib, HERE, L.ticksFromIn, L.homeFor, L.SAVED_PREFIX, L.MAX_SAVED, true, { user: { key: 'u-ann' } });
  return { addTo, calls, lists };
}
const own = { by: 'Ann', byKey: 'u-ann' };
const FULL = `your list holds at most ${L.MAX_SAVED} places`;

await test('the cap is the list model\'s 1000', async () => {
  assert.equal(L.MAX_SAVED, 1000);
});
await test('a bookmark beside an environment place, the list full: refused, nothing asked of the library', async () => {
  const p = page(1000);
  await assert.rejects(p.addTo({ title: 'Cafe', in: 'environment space person' }, own), { message: FULL });
  assert.equal(p.calls.length, 0, 'the library was not run');
  assert.deepEqual(p.lists, [{ prefix: 'saved:', at: { scope: 'person' } }], 'the person\'s own list was counted');
});
await test('a bookmark beside a space place, the list full: refused', async () => {
  const p = page(1000);
  await assert.rejects(p.addTo({ title: 'Cafe', in: 'space person' }, own), { message: FULL });
  assert.equal(p.calls.length, 0);
});
await test('a bookmark with room on the list: carried by the library', async () => {
  const p = page(999);
  assert.deepEqual(await p.addTo({ title: 'Cafe', in: 'environment person' }, own), { ok: true });
  assert.equal(p.calls.length, 1);
});
await test('no bookmark (a private place, or a shared one not on the list): never counted', async () => {
  for (const where of ['person', 'environment', 'space', 'environment space']) {
    const p = page(1000);
    assert.deepEqual(await p.addTo({ title: 'Cafe', in: where }, own), { ok: true }, where);
    assert.equal(p.lists.length, 0, `${where}: the list was not read`);
  }
});
await test('someone else\'s request is left to the adapter (it never writes this person\'s list), and an `in` the library refuses too', async () => {
  const p = page(1000);
  await p.addTo({ title: 'Cafe', in: 'environment person' }, { by: 'Bob', byKey: 'u-bob' });
  await p.addTo({ title: 'Cafe', in: 'environment person' }, { by: 'Claude', byKey: 'a1', agent: true });
  await p.addTo({ title: 'Cafe', in: 'nowhere person' }, own);
  assert.equal(p.calls.length, 3, 'each was handed to the library');
  assert.equal(p.lists.length, 0, 'the list was not read');
});
await test('the page\'s addPlace sends every request through that cap', async () => {
  const handler = cut('        handlers.addPlace = (input, ctx) => {', '        };');
  assert.equal((handler.match(/return addTo\(/g) || []).length, 2, 'both the given `in` and the default go through addTo');
  assert.ok(!/lib\.addPlace\(/.test(handler), 'nothing goes round it');
});

// libraryAfter with stand-in stores; answers the keys marked used.
function after() {
  const used = [];
  const fn = new Function('PLACE_PREFIX', 'SAVED_PREFIX', 'markUsed', 'saved', 'loadedStores', 'stores', `${afterSrc}\nreturn libraryAfter;`)(L.PLACE_PREFIX, L.SAVED_PREFIX, (k) => used.push(k), null, new Set(), {});
  return { fn, used };
}
await test('addPlace from a search result marks it used; another action, or no origin, marks nothing', async () => {
  const a = after();
  await a.fn({ action: 'addPlace', writes: [{ key: 'place:p1', value: { title: 'Cafe', origin: 'osm:1' }, scope: 'environment' }, { key: 'saved:e:p1', value: { ref: {}, title: 'Cafe' }, scope: 'person' }] });
  assert.deepEqual(a.used, ['osm:1']);
  const b = after();
  await b.fn({ action: 'updatePlace', writes: [{ key: 'place:p1', value: { title: 'Cafe', origin: 'osm:1' } }] });
  await b.fn({ action: 'addPlace', writes: [{ key: 'place:p2', value: { title: 'Typed in' } }] });
  assert.deepEqual(b.used, []);
});
await test('markUsed is the page\'s own (host.geocode.used, a failure ignored)', async () => {
  assert.match(view, /const markUsed = \(key\) => \{ if \(key && host\.geocode\) host\.geocode\.used\(key\)\.catch\(\(\) => \{\}\); \};/);
});

if (fails.length) {
  console.error(`check-maps-page-requests: ${fails.length} failed, ${passed} passed`);
  for (const f of fails) console.error(`  ${f}`);
  process.exit(1);
}
console.log(`check-maps-page-requests: ok (${passed} checks)`);
