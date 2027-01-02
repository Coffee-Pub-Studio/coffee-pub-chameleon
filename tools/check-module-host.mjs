#!/usr/bin/env node
/*
 * check-module-host.mjs -- the pointer shape modules and the host agree on, run on its own.
 *
 * Since plan-names step 5c a module speaks the server's names directly: a pointer is
 * { module, kind, id, scope: 'space' | 'environment' | 'person', space? }, and nothing translates between an old and a
 * new shape. Two places check a pointer's shape before it goes anywhere: the page side (public/module-host.js,
 * REF_SHAPE and cleanPointer) and the SDK in the module (public/sdk/host.js, cleanRef). This slices those few lines out
 * of each and checks that they accept the one shape, keep only its own fields, and refuse the old one (scope 'room'
 * with `room`, scope 'server'): the hard break of decision 2.
 *
 *   node tools/check-module-host.mjs
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

function slice(file, startMark, endMark) {
  const src = fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  const start = src.indexOf(startMark);
  const end = src.indexOf(endMark, start);
  if (start === -1 || end === -1) {
    console.error(`check-module-host: could not find "${startMark}" ... "${endMark}" in ${file}`);
    process.exit(1);
  }
  return src.slice(start, end + endMark.length);
}

const hostSrc = slice('public/module-host.js', 'const REF_SHAPE', 'const cleanPointer = (r) => ({ module: r.module, kind: r.kind, id: r.id, scope: r.scope, ...(r.scope === \'space\' ? { space: r.space } : {}) });');
const { REF_SHAPE, cleanPointer } = new Function(`${hostSrc}\nreturn { REF_SHAPE, cleanPointer };`)();
const sdkSrc = slice('public/sdk/host.js', 'function cleanRef(ref) {', '\n  }\n');
const cleanRef = new Function(`${sdkSrc}\nreturn cleanRef;`)();

const { changeStamp } = new Function(`${slice('public/module-host.js', 'export function changeStamp(d) {', '\n}\n').replace('export ', '')}\nreturn { changeStamp };`)();
let failed = 0;
let n = 0;
const pending = [];
const test = (name, fn) => {
  const bad = (err) => { failed += 1; console.error(`check-module-host: ${name}: ${err.message}`); };
  try { const r = fn(); if (r && typeof r.then === 'function') pending.push(r.then(() => { n += 1; }, bad)); else n += 1; } catch (err) { bad(err); }
};
const base = { module: 'todo', kind: 'task', id: 'abc' };
const inSpace = { ...base, scope: 'space', space: 'gq2zb7pq' };

// host.library.add sends who may see a file as given: a shape the server does not know is refused or passed on, never turned into "no word"
// (which the server reads as everyone). Run the handler's own lines up to the request, with the request stubbed.
test('library.add never sends a visibility that is not a word as no visibility', async () => {
  const src = slice('public/module-host.js', "async 'library.add'({ file, name, keepPosition, visibility, people, token }) {", "const target = libraryUrl(");
  const body = src.slice(src.indexOf('{', src.indexOf('token })')) + 1, src.lastIndexOf('const target = libraryUrl('));
  const lib = slice('public/module-host.js', 'const libraryUrl = (path = \'\', extra = {}) => {', '\n  };');
  class Blob {}
  // The URL the server would get: through the handler's own libraryUrl, which drops empty values (an empty word would otherwise read as everyone).
  const run = new Function('Blob', 'Object', 'URLSearchParams', `const scope = 'space'; const spaceId = 'sp1'; const base = '/api/modules/vault'; const word = () => 'a space'; ${lib}
    return async (file, visibility, people) => { ${body} return libraryUrl('', { name: 'n', keepPosition: '', ...who }); };`)(Blob, Object, URLSearchParams);
  for (const bad of [null, ['only-me'], 7, { a: 1 }, true, '', 'x'.repeat(21)]) await assert.rejects(() => run(new Blob(), bad), (e) => e.status === 400, `visibility ${JSON.stringify(bad)} reached the server as no word`);
  for (const bad of [null, 'a,b', { 0: 'a' }, [1], new Array(202).fill('k')]) await assert.rejects(() => run(new Blob(), 'people', bad), (e) => e.status === 400, `people ${JSON.stringify(bad)} was passed on`);
  const q = async (...a) => new URL(await run(new Blob(), ...a), 'http://x').searchParams;
  assert.equal((await q(undefined, undefined)).has('visibility'), false);
  assert.equal((await q('only-me', undefined)).get('visibility'), 'only-me');
  const pp = await q('people', ['a', 'b']);
  assert.equal(pp.get('visibility'), 'people'); assert.equal(pp.get('people'), 'a,b');
});
test('library.pickPeople takes the adder from the page and asks the library gate first', () => {
  const src = slice('public/module-host.js', "async 'library.pickPeople'({ chosen }) {", 'returnFocus: () => holder });');
  assert.ok(src.indexOf("api('GET', libraryUrl())") > 0 && src.indexOf("api('GET', libraryUrl())") < src.indexOf('loadMembers'), 'the library gate must come before the people are read');
  assert.match(src, /api\('GET', '\/api\/me'\)/, 'the adder must be read from the page\'s own sign-in');
  assert.ok(!/\badder\b[^:]*\}\)/.test(src.split('\n')[0]), 'the handler must not take an adder from the module');
  assert.ok(!/call\('library\.pickPeople', \{[^}]*adder/.test(fs.readFileSync(new URL('../public/sdk/host.js', import.meta.url), 'utf8')), 'host.js must not send an adder');
});

// host.access: run the two handlers' own lines with the page's requests and its question stubbed.
test('the access key is only for a module that runs in the page, and a new one is made only when the person says yes', async () => {
  const src = slice('public/module-host.js', "async 'access.key'() {", "streamKey;\n    },");
  const make = (pageMode, yes) => {
    const seen = [];
    const api = async (method, url) => { seen.push(`${method} ${url}`); return { streamKey: 'k1' }; };
    const confirmDialog = async (o) => { seen.push(`ask ${o.kind}`); return yes; };
    return { seen, h: new Function('pageMode', 'api', 'confirmDialog', 'word', `return { ${src} };`)(pageMode, api, confirmDialog, () => 'module') };
  };
  for (const method of ['access.key', 'access.regenerate']) {
    const framed = make(false, true);
    await assert.rejects(framed.h[method](), (e) => e.status === 403, `${method} from a frame`);
    assert.deepEqual(framed.seen, [], `${method} from a frame asks for nothing`);
  }
  const no = make(true, false);
  assert.equal(await no.h['access.regenerate'](), null);
  assert.deepEqual(no.seen, ['ask destructive'], 'a no makes no new key');
  const yes = make(true, true);
  assert.equal(await yes.h['access.key'](), 'k1');
  assert.equal(await yes.h['access.regenerate'](), 'k1');
  assert.deepEqual(yes.seen, ['GET /api/me', 'ask destructive', 'POST /api/stream-key/regenerate']);
});
test('a pointer in a space, the environment or a person is accepted by both sides', () => {
  for (const p of [inSpace, { ...base, scope: 'environment' }, { ...base, scope: 'person' }]) {
    assert.ok(REF_SHAPE(p), `module-host refused ${JSON.stringify(p)}`);
    assert.deepEqual(cleanRef(p), p);
    assert.deepEqual(cleanPointer(p), p);
  }
});
test('each side keeps only the pointer\'s own fields, and a place only for a space', () => {
  const extra = { ...inSpace, title: 'not part of a pointer', room: 'old' };
  assert.deepEqual(cleanRef(extra), inSpace);
  assert.deepEqual(cleanPointer(extra), inSpace);
  assert.deepEqual(cleanRef({ ...base, scope: 'environment', space: 'x' }), { ...base, scope: 'environment' });
  assert.deepEqual(cleanPointer({ ...base, scope: 'environment', space: 'x' }), { ...base, scope: 'environment' });
});
test('the old shape is refused, not translated', () => {
  for (const p of [{ ...base, scope: 'room', room: 'gq2zb7pq' }, { ...base, scope: 'server' }, { ...base, scope: 'rooms' }, { ...base, scope: 'room', space: 'gq2zb7pq' }]) {
    assert.equal(Boolean(REF_SHAPE(p)), false, `module-host accepted ${JSON.stringify(p)}`);
    assert.equal(cleanRef(p), null, `the SDK accepted ${JSON.stringify(p)}`);
  }
});
test('a space pointer needs its space, of a sane length', () => {
  for (const p of [{ ...base, scope: 'space' }, { ...base, scope: 'space', space: 7 }, { ...base, scope: 'space', space: 'x'.repeat(65) }]) {
    assert.equal(Boolean(REF_SHAPE(p)), false);
    assert.equal(cleanRef(p), null);
  }
});
test('nothing is left of the old translation (WIRE_SCOPE, toSdk, toWire)', () => {
  const src = fs.readFileSync(new URL('../public/module-host.js', import.meta.url), 'utf8');
  for (const name of ['WIRE_SCOPE', 'SDK_SCOPE', 'toSdk', 'toWire', 'pointersIn']) assert.equal(src.includes(name), false, `${name} is still in module-host.js`);
});

// Where a module's call goes (placeOf in public/module-host.js; plan-calendar-destination, "SDK and the host"): a module's
// environment page may name one of the viewer's spaces with { space } (to read and write there, the server deciding), a
// mount in a space reaches only its own space, and the rules that were there before still hold.
{
  const src = slice('public/module-host.js', 'const SPACE_ID', '\n  return { scope: \'space\', space };\n}\n');
  const placeOf = new Function(`${src}\nreturn placeOf;`)();
  const env = { scope: 'environment', spaceId: null, moduleScopes: ['environment', 'space'] };
  const inSpace = { scope: 'space', spaceId: 'gq2zb7pq', moduleScopes: ['environment', 'space'] };
  const refused = (fn, re) => assert.throws(fn, (err) => err.status === 400 && (!re || re.test(err.message)));
  test('an environment page names a space with { space }, with or without scope "space"', () => {
    assert.deepEqual(placeOf(undefined, 'abc123', env), { scope: 'space', space: 'abc123' });
    assert.deepEqual(placeOf('context', 'abc123', env), { scope: 'space', space: 'abc123' });
    assert.deepEqual(placeOf('space', 'abc123', env), { scope: 'space', space: 'abc123' });
  });
  test('an environment page without a space stays in the environment, and reads across spaces as before', () => {
    assert.deepEqual(placeOf(undefined, undefined, env), { scope: 'environment', space: null });
    assert.deepEqual(placeOf('environment', null, env), { scope: 'environment', space: null });
    assert.deepEqual(placeOf('spaces', undefined, env), { scope: 'spaces', space: null });
    refused(() => placeOf('space', undefined, env), /not in a space/);
  });
  test('a space mount keeps to its own space and refuses another', () => {
    assert.deepEqual(placeOf(undefined, undefined, inSpace), { scope: 'space', space: 'gq2zb7pq' });
    assert.deepEqual(placeOf('space', undefined, inSpace), { scope: 'space', space: 'gq2zb7pq' });
    assert.deepEqual(placeOf(undefined, 'gq2zb7pq', inSpace), { scope: 'space', space: 'gq2zb7pq' });
    assert.deepEqual(placeOf('environment', undefined, inSpace), { scope: 'environment', space: null });
    refused(() => placeOf(undefined, 'other1', inSpace), /another space/);
    refused(() => placeOf('space', 'other1', inSpace), /another space/);
    refused(() => placeOf('spaces', undefined, inSpace), /environment page/);
  });
  test('a space goes only with scope "space", must look like an id, and needs a module with the space scope', () => {
    refused(() => placeOf('environment', 'abc123', env), /scope "space"/);
    refused(() => placeOf('spaces', 'abc123', env), /scope "space"/);
    refused(() => placeOf('person', 'abc123', { ...env, moduleScopes: ['environment', 'space', 'person'] }), /scope "space"/);
    for (const bad of ['a b', 'x'.repeat(65), '../x', 7]) refused(() => placeOf(undefined, bad, env), /not a space/);
    refused(() => placeOf(undefined, 'abc123', { ...env, moduleScopes: ['environment'] }), /no space scope/);
  });
  test('the person scope and the old names are as before', () => {
    refused(() => placeOf('person', undefined, env), /no personal scope/);
    assert.deepEqual(placeOf('person', undefined, { ...env, moduleScopes: ['environment', 'person'] }), { scope: 'person', space: null });
    for (const old of ['server', 'room', 'rooms']) refused(() => placeOf(old, undefined, env), /old name/);
    refused(() => placeOf('everywhere', undefined, env), /not one of/);
  });
  // Booking pages of a space (#1389; host.booking.pages({ space }), bookings({ space }), create({ space })): the ask names a space by the
  // same rule as every place, and the SDK and the bridge carry it.
  const bookingQuery = new Function(`${src}\n${slice('public/module-host.js', 'function bookingSpaceQuery(', '\n}\n')}\nreturn bookingSpaceQuery;`)();
  test('a booking ask names a space: none asked is none, an environment page may name any, a space\'s mount only its own', () => {
    for (const none of [undefined, null, '']) assert.equal(String(bookingQuery(none, env)), '', 'no space, no filter');
    assert.equal(String(bookingQuery('abc123', env)), 'space=abc123');
    assert.equal(String(bookingQuery('gq2zb7pq', inSpace)), 'space=gq2zb7pq', 'a space mount names its own');
    refused(() => bookingQuery('other1', inSpace), /another space/);
    refused(() => bookingQuery('a b', env), /not a space/);
    refused(() => bookingQuery(7, inSpace), /not a space/);
  });
  test('booking.pages, booking.bookings and booking.create carry the space (module-host.js and the SDK)', () => {
    const host = fs.readFileSync(new URL('../public/module-host.js', import.meta.url), 'utf8');
    const at = (call) => host.slice(host.indexOf(`async '${call}'(`), host.indexOf('\n    },', host.indexOf(`async '${call}'(`)));
    assert.match(at('booking.pages'), /bookingSpace\(space\)[\s\S]*booking-pages\$\{p\.size \? `\?\$\{p\}` : ''\}/, 'the pages ask carries ?space');
    assert.match(at('booking.bookings'), /\{ from, to, space \}[\s\S]*bookingSpace\(space\)[\s\S]*\/bookings\$\{p\.size/, 'the bookings ask carries ?space');
    assert.match(at('booking.create'), /typeof page\.space === 'string'\) bookingSpace\(page\.space\)/, 'create names only the mount\'s own space');
    assert.match(host, /const bookingSpace = \(space\) => bookingSpaceQuery\(space, \{ scope, spaceId, moduleScopes: module\.scope \}\);/, 'the mount hands the query its own place');
    const sdk = fs.readFileSync(new URL('../public/sdk/host.js', import.meta.url), 'utf8');
    assert.ok(sdk.includes("pages: (filter) => call('booking.pages', { space: filter && filter.space }),"), 'the SDK passes the pages filter');
    assert.ok(sdk.includes("bookings: (range) => call('booking.bookings', { from: range && range.from, to: range && range.to, space: range && range.space }),"), 'the SDK passes the bookings filter');
  });
  test('storage, schedule, notify and links pass the space on (module-host.js and the SDK)', () => {
    const host = fs.readFileSync(new URL('../public/module-host.js', import.meta.url), 'utf8');
    for (const call of ['storage.get', 'storage.set', 'storage.delete', 'storage.list', 'cancelSchedule']) {
      const at = host.indexOf(`async ${call.includes('.') ? `'${call}'` : call}(`);
      assert.ok(at > 0, `${call} is in module-host.js`);
      assert.match(host.slice(at, host.indexOf('\n    },', at)), /scopeOf\(s, space\)/, `${call} passes { space }`);
    }
    for (const call of ['schedule', 'notify']) {
      const at = host.indexOf(`async ${call}(spec)`);
      assert.match(host.slice(at, host.indexOf('\n    },', at)), /scopeOf\(spec\?\.scope, spec\?\.space\)[^\n]*space: undefined/, `${call} passes { space } and keeps it out of the body`);
    }
    assert.ok(host.includes("async 'objects.setLinks'({ from, to, space, kind, op })"), 'setLinks takes { space } (and the optional kind and op)');
    const setLinks = host.slice(host.indexOf("async 'objects.setLinks'"), host.indexOf("async 'objects.links'"));
    assert.match(setLinks, /scopeOf\('space', space === undefined/, 'setLinks checks the given { space } against the pointer\'s');
    const sdk = fs.readFileSync(new URL('../public/sdk/host.js', import.meta.url), 'utf8');
    assert.ok(sdk.includes("const opts = (o) => ({ scope: (o && o.scope) || 'context', ...(o && o.space ? { space: String(o.space) } : {}) });"), 'the SDK passes { space }');
  });
}

// The links of an object that holds many (plan-object-links-limit.md): what the page sends, how a long list is resolved, and one
// event for a burst. The handlers' own lines are run, with the request stubbed.
{
  const pieces = slice('public/module-host.js', 'const RESOLVE_BATCH = 50;', "// --- end of the links' pieces");
  const { resolveInBatches, gatherLinks } = new Function(`${hostSrc}\n${pieces}\nreturn { resolveInBatches, gatherLinks };`)();
  const handler = (name, next) => { const src = slice('public/module-host.js', `async '${name}'(`, next); return src.slice(0, src.lastIndexOf('},') + 1); };
  const run = (api) => new Function('api', 'resolveInBatches', `${hostSrc}
    const module = { id: 'studyguide' }; const guestToken = null; const scopeOf = (scope, space) => ({ scope, space });
    return { ${handler('objects.resolve', "// The kinds of other modules' objects")}, ${handler('objects.setLinks', "// What points at one of this module's objects")} };`)(api, resolveInBatches);
  const card = (i) => ({ module: 'vault', kind: 'file', id: `f${i}`, scope: 'space', space: 'gq2zb7pq' });
  test('objects.setLinks passes on 250 pointers, and the longest make a body under 64 KB', async () => {
    const sent = [];
    const h = run(async (method, url, body) => { sent.push(body); return { links: body.to.length }; });
    const from = { module: 'studyguide', kind: 'deck', id: 'd1', scope: 'space', space: 'gq2zb7pq' };
    await h['objects.setLinks']({ from, to: Array.from({ length: 250 }, (_, i) => card(i)) });
    assert.deepEqual(sent[0].to, Array.from({ length: 250 }, (_, i) => card(i)));
    await h['objects.setLinks']({ from, to: Array.from({ length: 251 }, (_, i) => card(i)) });
    assert.equal(sent[1].to.length, 251, 'the server cuts the list, not the page');
    const long = (i, m = 'm', k = 'k') => ({ module: m.repeat(32), kind: k.repeat(24), id: String(i).padStart(64, 'x'), scope: 'space', space: 's'.repeat(64) });
    assert.ok(REF_SHAPE(long(1)) && !REF_SHAPE({ ...long(1), id: 'x'.repeat(65) }), 'the longest pointers the page lets through');
    await h['objects.setLinks']({ from: long('from'), to: Array.from({ length: 250 }, (_, i) => long(i)), kind: 'k'.repeat(24), op: 'remove' });
    assert.equal(sent[2].to.length, 250);
    const size = Buffer.byteLength(JSON.stringify(sent[2]));
    assert.ok(size < 64 * 1024, `${size} bytes`);
  });
  test('objects.resolve asks for 120 pointers in three requests, one after another, and answers 120 in order', async () => {
    const asked = [];
    let open = 0;
    const h = run(async (method, url, body) => {
      open += 1;
      assert.equal(open, 1, 'one at a time');
      await new Promise((r) => setTimeout(r, 1));
      open -= 1;
      asked.push([method, url, body.from, body.refs.length]);
      return { summaries: body.refs.map((ref) => ({ ref })) };
    });
    const list = Array.from({ length: 120 }, (_, i) => card(i));
    assert.deepEqual((await h['objects.resolve']({ refs: list })).map((s) => s.ref), list);
    assert.deepEqual(asked, [50, 50, 20].map((count) => ['POST', '/api/objects/resolve', 'studyguide', count]));
    assert.equal((await h['objects.resolve']({ refs: Array.from({ length: 501 }, (_, i) => card(i)) })).length, 500, 'at most 500 a call');
    asked.length = 0;
    assert.deepEqual([await h['objects.resolve']({ refs: [] }), await h['objects.resolve']({}), asked], [[], [], []], 'nothing asked for nothing');
  });
  test('the SDK hands a list longer than 500 over in calls of 500, so none is dropped', async () => {
    const src = slice('public/sdk/host.js', 'resolve: async (pointers) => {', '\n      },\n');
    const counts = [];
    const { resolve } = new Function('call', `return { ${src} };`)(async (name, { refs }) => { counts.push([name, refs.length]); return refs.map((ref) => ({ ref })); });
    const list = Array.from({ length: 620 }, (_, i) => card(i));
    assert.deepEqual((await resolve(list)).map((s) => s.ref), list);
    assert.deepEqual(counts, [['objects.resolve', 500], ['objects.resolve', 120]]);
    assert.deepEqual(await resolve(card(7)), { ref: card(7) }, 'one pointer, one answer');
  });
  test('many links events at once reach the module as one, every pointer once', () => {
    const told = [];
    let timers = [];
    const g = gatherLinks((e) => told.push(e), (fn, ms) => { const t = { fn, ms }; timers.push(t); return t; }, (t) => { timers = timers.filter((x) => x !== t); });
    const deck = { module: 'studyguide', kind: 'deck', id: 'd1', scope: 'space', space: 'gq2zb7pq' };
    for (let i = 0; i < 250; i += 1) { g.add({ ...deck }); g.add(card(i)); }
    g.add(null); g.add({ module: 'vault' });
    assert.deepEqual([told.length, timers.length, timers[0].ms], [0, 1, 100], 'one wait, from the first');
    timers.shift().fn();
    assert.deepEqual(told, [{ refs: [deck, ...Array.from({ length: 250 }, (_, i) => card(i))] }]);
    g.add(card(1));
    timers.shift().fn();
    assert.deepEqual(told[1], { refs: [card(1)] }, 'the next burst starts afresh');
    g.add(card(2));
    g.stop();
    assert.deepEqual([timers.length, told.length], [0, 2], 'a mount that closed hears no more');
    const src = fs.readFileSync(new URL('../public/module-host.js', import.meta.url), 'utf8');
    assert.ok(src.includes("const linksHeard = gatherLinks((e) => send('links', e));") && src.includes("else if (type === 'links') linksHeard.add(d.ref);") && src.includes('linksHeard.stop();'), 'the mount gathers them, and stops when it closes');
    assert.equal(src.split("send('links',").length, 2, 'and sends them nowhere else');
  });
}

// host.objects.search (objectSearchParams in public/module-host.js; plan-map-destination, "SDK and the host"): an
// environment page may search every space at once and ask only for summaries with a place; a space mount may not.
{
  const placeSrc = slice('public/module-host.js', 'const SPACE_ID', '\n  return { scope: \'space\', space };\n}\n');
  const src = slice('public/module-host.js', 'function objectSearchParams(', '// --- end of the search');
  const objectSearchParams = new Function(`${placeSrc}\n${src}\nreturn objectSearchParams;`)();
  const env = { scope: 'environment', spaceId: null, moduleScopes: ['environment', 'space'] };
  const inSpace = { scope: 'space', spaceId: 'gq2zb7pq', moduleScopes: ['environment', 'space'] };
  const q = (o, mount) => Object.fromEntries(objectSearchParams('maps', o, mount));
  const refused = (fn) => assert.throws(fn, (err) => err.status === 400);
  test('search: an environment page asks every space at once, and only for places', () => {
    assert.deepEqual(q({ q: '', scope: 'spaces', has: 'place' }, env), { from: 'maps', q: '', scope: 'spaces', has: 'place' });
    assert.deepEqual(q({ q: 'cafe', scope: 'spaces' }, env), { from: 'maps', q: 'cafe', scope: 'spaces' });
  });
  test('search: a space mount, or a keyed page, cannot ask across spaces', () => {
    refused(() => q({ scope: 'spaces' }, inSpace));
    refused(() => q({ scope: 'spaces' }, { ...env, keyed: true }));
    refused(() => q({ scope: 'spaces', space: 'abc123' }, env));
  });
  test('search: one place as before, has only "place"', () => {
    assert.deepEqual(q({ q: 'x' }, inSpace), { from: 'maps', q: 'x', scope: 'space', space: 'gq2zb7pq' });
    assert.deepEqual(q({ q: 'x', scope: 'environment', has: 'place' }, inSpace), { from: 'maps', q: 'x', scope: 'environment', has: 'place' });
    assert.deepEqual(q({ scope: 'person' }, inSpace), { from: 'maps', q: '', scope: 'person' });
    assert.deepEqual(q({ space: 'abc123' }, env), { from: 'maps', q: '', scope: 'space', space: 'abc123' });
    refused(() => q({ space: 'other1' }, inSpace));
    refused(() => q({ has: 'date' }, env));
  });
}

// host.actions.list with the object a drop is about (decision 21): the host passes the pointer on, cleaned, and the drop
// asks with the dropped object, so the server lists only what can be done in that object's own place.
test('actions.list passes a valid ref on, cleaned, and drops a bad one; the drop menu asks with the dropped object', () => {
  const src = fs.readFileSync(new URL('../public/module-host.js', import.meta.url), 'utf8');
  const at = src.indexOf("async 'actions.list'(");
  const body = src.slice(at, src.indexOf('\n    },', at));
  const run = new Function('REF_SHAPE', 'cleanPointer', `return (${body.replace("async 'actions.list'", 'function')}\n    });`.replace(/\(await api\('GET', `\/api\/bus\/actions\?\$\{busQuery\(\{ from: module\.id, \.\.\.extra \}\)\}`\)\)\.actions\.map\(\(a\) => \(\{ \.\.\.a, open: openInPage\(a\.module\) \}\)\)/, 'extra'));
  const list = run(REF_SHAPE, cleanPointer);
  const ref = { module: 'todo', kind: 'task', id: 'list', scope: 'space', space: 'gq2zb7pq', title: 'x' };
  assert.deepEqual(list({ accepts: 'todo:task', ref }), { accepts: 'todo:task', ref: JSON.stringify({ module: 'todo', kind: 'task', id: 'list', scope: 'space', space: 'gq2zb7pq' }) });
  assert.deepEqual(list({ accepts: 'todo:task', ref: { module: 'todo', scope: 'room' } }), { accepts: 'todo:task' });
  assert.deepEqual(list({}), {});
  const sdk = fs.readFileSync(new URL('../public/sdk/host.js', import.meta.url), 'utf8');
  assert.ok(sdk.includes("list: (o) => call('actions.list', { accepts: o && o.accepts, self: Boolean(o && o.self), ref: o && o.ref }),"), 'the SDK passes ref');
  assert.ok(sdk.includes('host.actions.list({ accepts: `${d.ref.module}:${d.ref.kind}`, ref: d.ref })'), 'a drop asks with the dropped object');
});

// A destination's shared state (createDestination in public/module-host.js): the page sets what it owns, every part
// hears every change, and a part may set only what its destination lets it (the calendar: main sets the day and the
// period; the map: either part selects).
{
  const src = slice('public/module-host.js', '// --- destinations', '// --- end of destinations').replace('export function createDestination', 'function createDestination');
  const createDestination = new Function(`${hostSrc}\n${src}\nreturn createDestination;`)();
  const listen = (hub, part) => { const got = []; hub.join(part, (s) => got.push(s)); return got; };
  const status = (fn, code) => assert.throws(fn, (err) => err.status === code);
  test('the calendar: the page\'s state reaches every part, and only main sets the day and the period', () => {
    const hub = createDestination('calendar', { view: 'month', spaces: ['a1'], environment: true });
    const main = listen(hub, 'main');
    const panel = listen(hub, 'panel');
    const page = [];
    hub.onChange((s) => page.push(s));
    hub.update({ view: 'week' });
    assert.equal(main.at(-1).view, 'week');
    assert.equal(panel.at(-1).view, 'week');
    const period = { day: '2026-10-02', from: '2026-09-27', to: '2026-10-04' };
    hub.fromPart('main', period);
    assert.deepEqual(panel.at(-1), { view: 'week', spaces: ['a1'], environment: true, ...period });
    assert.deepEqual(main.at(-1), panel.at(-1));
    assert.equal(page.length, 2);
    status(() => hub.fromPart('panel', { day: '2026-10-03' }), 403);
    status(() => hub.fromPart('main', { view: 'day' }), 403);
    status(() => hub.fromPart('main', { selected: null }), 403);
    status(() => hub.fromPart('main', { reveal: 'panel' }), 403); // the calendar's parts do not ask
    status(() => hub.fromPart('main', { day: '2 October' }), 400);
    status(() => hub.fromPart('main', 'day'), 400);
    assert.equal(hub.state.day, '2026-10-02');
    hub.fromPart('main', { day: '2026-10-02' }); // nothing changed: nobody is told again
    assert.equal(panel.length, 2);
  });
  // The kinds of markers the calendar has shown (plan-calendar-markers.md), for the page's filter: main only, checked.
  test('the calendar: main tells the page the kinds of markers it shows, in shape; the panel cannot', () => {
    const hub = createDestination('calendar', { view: 'month' });
    const panel = listen(hub, 'panel');
    const kinds = [{ id: 'todo:task', label: 'Tasks due', icon: 'list-check', tint: 'green' }, { id: 'polls:poll', label: ' Polls closing ', icon: 'Bad Icon', tint: 'plaid', extra: 1 }];
    hub.fromPart('main', { markerKinds: kinds });
    assert.deepEqual(panel.at(-1).markerKinds, [{ id: 'todo:task', label: 'Tasks due', icon: 'list-check', tint: 'green' }, { id: 'polls:poll', label: 'Polls closing', icon: 'calendar-check', tint: null }]);
    hub.fromPart('main', { markerKinds: [] });
    assert.deepEqual(hub.state.markerKinds, []);
    status(() => hub.fromPart('panel', { markerKinds: [] }), 403);
    status(() => hub.fromPart('main', { markerKinds: 'todo:task' }), 400);
    status(() => hub.fromPart('main', { markerKinds: [{ id: 'no kind', label: 'x' }] }), 400);
    status(() => hub.fromPart('main', { markerKinds: [{ id: 'todo:task', label: '  ' }] }), 400);
    status(() => hub.fromPart('main', { markerKinds: Array.from({ length: 21 }, (_, i) => ({ id: `m${i}:k`, label: 'K' })) }), 400);
  });
  test('the map: either part selects, with a pointer or null, and a part that left hears nothing', () => {
    const hub = createDestination('map', { q: '' });
    const main = listen(hub, 'main');
    const got = [];
    const leave = hub.join('panel', (s) => got.push(s));
    const place = { module: 'maps', kind: 'place', id: 'p1', scope: 'space', space: 'gq2zb7pq', title: 'not a pointer field' };
    hub.fromPart('panel', { selected: place });
    assert.deepEqual(main.at(-1).selected, { module: 'maps', kind: 'place', id: 'p1', scope: 'space', space: 'gq2zb7pq' });
    hub.fromPart('main', { selected: null });
    assert.equal(got.at(-1).selected, null);
    status(() => hub.fromPart('main', { selected: { module: 'maps', kind: 'place', id: 'p1', scope: 'room', room: 'x' } }), 400);
    status(() => hub.fromPart('panel', { day: '2026-10-02' }), 403);
    // Either part may ask the page to show a part (a phone's tabs); nothing else, and never the page's own `phone`.
    hub.fromPart('main', { reveal: 'panel' });
    assert.equal(main.at(-1).reveal, 'panel');
    status(() => hub.fromPart('main', { reveal: 'sideways' }), 400);
    status(() => hub.fromPart('panel', { phone: true }), 403);
    leave();
    hub.update({ q: 'cafe' });
    assert.equal(got.length, 3);
    assert.equal(main.at(-1).q, 'cafe');
  });
  test('an unknown destination is refused', () => {
    assert.throws(() => createDestination('kitchen'));
  });
  test('a part is told the destination and its state in the hello, and mounting checks the part', () => {
    const host = fs.readFileSync(new URL('../public/module-host.js', import.meta.url), 'utf8');
    // Every module hears the environment's name (decision 19: Where and the filter name the environment's own alike).
    assert.ok(host.includes('environment: { name: envName }'), 'the hello carries info.context.environment.name');
    assert.ok(/fetch\('\/api\/branding'\)/.test(host), 'from the public branding, asked once per page');
    for (const piece of ['destination: { id: destination.hub.id, part: destination.part }', 'destinationState: destination.hub.state', 'part is "main" or "panel"', 'destination.hub.join(destination.part,', 'leaveDestination();']) {
      assert.ok(host.includes(piece), `module-host.js has ${piece}`);
    }
    assert.ok(/async 'destination\.set'\(\{ patch \}\) \{\n\s+if \(!destination\)/.test(host), 'destination.set refuses a mount that is not a part');
  });
}

// host.presence.get (presenceForModule in public/module-host.js): a person's place as the viewer may know it (plan-primary-nav
// step 3) reaches the module: `aside` and `elsewhere` pass through, and `activeSpace` may be null.
{
  const src = slice('public/module-host.js', 'function presenceForModule(d) {', '\n}\n');
  const presenceForModule = new Function(`${src}\nreturn presenceForModule;`)();
  test('presence: aside, asidePrivate (only with an aside) and elsewhere pass through, and nothing else of the person', () => {
    const p = presenceForModule({ users: [
      { key: 'a', displayName: 'Ana', online: true, space: 'as1', aside: true, asidePrivate: true, elsewhere: false, inCall: true, isOwner: false, secret: 'x' },
      { key: 'b', displayName: 'Bo', online: true, space: null, aside: false, asidePrivate: true, elsewhere: true, inCall: false },
      { key: 'c', displayName: 'Cy', online: false, space: 'sp1' },
    ], activeSpace: null });
    assert.deepEqual(p.people, [
      { key: 'a', name: 'Ana', online: true, space: 'as1', aside: true, asidePrivate: true, elsewhere: false, inCall: true, isOwner: false },
      { key: 'b', name: 'Bo', online: true, space: null, aside: false, asidePrivate: false, elsewhere: true, inCall: false, isOwner: false },
      { key: 'c', name: 'Cy', online: false, space: 'sp1', aside: false, asidePrivate: false, elsewhere: false, inCall: false, isOwner: false },
    ]);
  });
  test('presence: activeSpace null, missing or a space id', () => {
    assert.equal(presenceForModule({ activeSpace: null }).activeSpace, null);
    assert.equal(presenceForModule({}).activeSpace, null);
    assert.equal(presenceForModule({ activeSpace: 'sp1' }).activeSpace, 'sp1');
    assert.deepEqual(presenceForModule({}).people, []);
  });
}

// host.media.watch (watchMedia in public/module-host.js; plan-lobby-retire.md, step 1): a box follows a person from space to
// space, and is on no call while they are in none: it never asks for a token without a space, and never stays on the call it
// was still connecting to when they left. Run with a stand-in for LiveKit's client and for the server.
{
  const src = slice('public/module-host.js', "const MEDIA_UNAVAILABLE = '", '\n}\n').replace("await import('/lib/livekit-client.esm.mjs')", 'lib');
  assert.ok(src.includes('livekit = lib;'), 'the client library is stood in for');
  const RoomEvent = Object.fromEntries(['ParticipantConnected', 'ParticipantDisconnected', 'TrackPublished', 'TrackSubscribed', 'TrackUnsubscribed', 'TrackMuted', 'TrackUnmuted', 'DataReceived', 'ActiveSpeakersChanged', 'Disconnected'].map((k) => [k, k]));
  const rig = (space) => {
    const env = { asked: [], on: null, states: [], conns: [], holdConnect: null };
    class Room {
      constructor() { this.fns = {}; this.remoteParticipants = new Map(); }
      on(ev, fn) { this.fns[ev] = fn; return this; }
      async connect(_url, token) {
        if (env.holdConnect) await env.holdConnect;
        env.on = token;
        this.remoteParticipants = new Map([['p', { identity: 'ann', name: 'Ann', trackPublications: new Map(), getTrackPublication: () => null }]]);
      }
      async disconnect() { if (env.on === null) return; env.on = null; this.remoteParticipants.clear(); this.fns.Disconnected(); }
    }
    const lib = { Room, RoomEvent, Track: { Source: {}, Kind: {} } };
    const api = async (method, url, body) => { env.asked.push([method, url, body.space]); return { token: body.space, livekitUrl: 'ws://x' }; };
    const watchMedia = new Function('lib', 'api', 'brandingOnce', 'callAddressProblem', 'callConnectProblem', 'location', 'setTimeout', `${src}\nreturn watchMedia;`)(
      lib, api, async () => ({ callService: true }), () => null, () => ({}), { protocol: 'http:' }, (fn) => setTimeout(fn, 0));
    const started = watchMedia({ key: 'ann', ...(space === undefined ? {} : { space }), handlers: { state: (s) => env.states.push(s.online), connection: (c) => env.conns.push([c.connected, c.space, c.error]) } });
    return { env, started };
  };
  const settle = () => new Promise((r) => setTimeout(r, 30));
  for (const none of [undefined, null, '']) {
    test(`media.watch with no space (${JSON.stringify(none)}): no token asked, on no call, until follow names one`, async () => {
      const { env, started } = rig(none);
      const w = await started;
      await settle();
      assert.deepEqual([env.asked, env.on, env.states, env.conns], [[], null, [false], [[false, null, undefined]]]);
      w.follow('keep');
      await settle();
      assert.deepEqual([env.asked, env.on, env.states.at(-1)], [[['POST', '/api/token', 'keep']], 'keep', true]);
      w.stop();
    });
  }
  test('media.watch: follow(null) leaves the call and asks for nothing more; a later space is followed again', async () => {
    const { env, started } = rig('keep');
    const w = await started;
    await settle();
    assert.equal(env.on, 'keep');
    w.follow('tower');
    await settle();
    assert.equal(env.on, 'tower', 'from space to space, as before');
    w.follow(null);
    await settle();
    assert.deepEqual([env.on, env.states.at(-1), env.conns.at(-1), env.asked.length], [null, false, [false, null, undefined], 2]);
    w.follow('keep');
    await settle();
    assert.deepEqual([env.on, env.asked.length], ['keep', 3]);
    w.stop();
  });
  test('media.watch: a person who leaves or moves while it is still connecting is never watched on the old call', async () => {
    for (const next of [null, 'tower']) {
      const { env, started } = rig('keep');
      let go;
      env.holdConnect = new Promise((r) => { go = r; });
      const w = await started;
      await settle();
      w.follow(next);
      env.holdConnect = null;
      go();
      await settle();
      assert.equal(env.on, next, `then ${next}`);
      assert.ok(!env.conns.some((c) => c[1] === 'keep'), 'and the old one is never said to be connected');
      w.stop();
    }
  });
  test('host.media.watch and the Stream box name no space of their own: null, never the Lobby', () => {
    const sdk = fs.readFileSync(new URL('../public/sdk/host.js', import.meta.url), 'utf8');
    assert.match(sdk, /space: \(o && o\.space\) \|\| null, handlers: handlers \|\| \{\}/);
    const box = fs.readFileSync(new URL('../modules/stream/src/stream-keyed.js', import.meta.url), 'utf8');
    assert.doesNotMatch(box, /'lobby'/);
    assert.match(box, /playerSpace = \(me\.online && me\.space\) \|\| null;/);
    assert.match(box, /const watched = \(\) => \(isPrivate \? null : playerSpace\);/);
    assert.match(box, /if \(watcher\) watcher\.follow\(watched\(\)\);/);
  });
}

// A module's own window (public/module.js): Clear in the title bar's "..." runs clearModuleData, a top-level function.
// It once used start()'s local `scope` and failed with "scope is not defined". Run it with only the page's top-level
// names (id, spaceId, guestToken, api) and check what it asks the server to clear.
{
  const clearSrc = slice('public/module.js', 'async function clearModuleData() {', '\n}\n');
  const clearFor = (spaceId, guestToken) => {
    const calls = [];
    const api = async (method, url) => { calls.push([method, url]); };
    // clearWithUndo (public/module-host.js) sends the DELETE (the server holds what went for its Undo): here, that DELETE.
    const clearWithUndo = async (moduleId, query) => { calls.push(['DELETE', `/api/modules/${moduleId}/data?${query}`]); return null; };
    const fn = new Function('id', 'spaceId', 'guestToken', 'api', 'clearWithUndo', `${clearSrc}\nreturn clearModuleData;`)('todo', spaceId, guestToken, api, clearWithUndo);
    return fn().then(() => calls.map(([method, url]) => [method, url.replace(/&tz=[^&]*/, '')]));
  };
  const cases = [
    ['a module\'s window in a space clears that space', ['gq2zb7pq', null], [['DELETE', '/api/modules/todo/data?scope=space&space=gq2zb7pq']]],
    ['a guest\'s window in a space carries the guest token', ['gq2zb7pq', 'tok'], [['DELETE', '/api/modules/todo/data?scope=space&space=gq2zb7pq&guest=tok']]],
    ['a module\'s window with no space clears the environment\'s data', [null, null], [['DELETE', '/api/modules/todo/data?scope=environment']]],
  ];
  for (const [name, args, want] of cases) {
    try { assert.deepEqual(await clearFor(...args), want); n += 1; } catch (err) { failed += 1; console.error(`check-module-host: Clear in ${name}: ${err.message}`); }
  }
}

// Push to talk in a space (public/space.js, typing to onKey): its key, Space by default, once took Space away from a
// focused button or host-menu entry, and the mic could stay open when the key's release never reached the page. Run the
// sliced handlers against stand-in elements: Space presses a control reached by keyboard and any menu entry, and talks
// on the page, on a link or on a button just clicked; releasing it always stops talking, wherever focus went and
// whatever modifier came down meanwhile; the window losing focus or being hidden stops it too; and every document that
// hears the keys also hears where focus came from and when its window goes away.
{
  const src = slice('public/space.js', '// Whether the key went to a text field.', '\n  event.preventDefault();\n}\n');
  // public/hotkeys.js's rule, without its navigator: the code, and exactly the combo's modifiers.
  const hotkeyMatches = (event, combo) => {
    const parts = combo.split('+');
    const code = parts.pop();
    return event.code === code && event.shiftKey === parts.includes('Shift') && event.ctrlKey === parts.includes('Ctrl') && event.altKey === parts.includes('Alt') && event.metaKey === parts.includes('Meta');
  };
  const el = (tagName, role, parent) => {
    const e = { tagName, role, parent, isContentEditable: false, attrs: [], hasAttribute: (a) => e.attrs.includes(a) };
    e.matches = (sel) => sel.split(',').map((s) => s.trim()).some((s) => {
      const m = /^\[role=([a-z]+)\]$/.exec(s);
      return m ? e.role === m[1] : s.toUpperCase() === e.tagName;
    });
    e.closest = (sel) => { for (let at = e; at; at = at.parent) if (at.matches(sel)) return at; return null; };
    e.contains = (other) => { for (let at = other; at; at = at.parent) if (at === e) return true; return false; };
    return e;
  };
  const listening = () => {
    const heard = {};
    return { heard, addEventListener(type, fn) { (heard[type] ||= []).push(fn); } };
  };
  const run = (steps, pttKey, inSpace = true, inCall = true, isAway = false) => {
    const mic = [];
    const doc = { ...listening(), visibilityState: 'visible', body: { classList: { contains: (c) => inSpace && c === 'in-space' } } };
    const win = listening();
    const h = new Function('document', 'window', 'prefs', 'call', 'hotkeyMatches', 'reflectMic', 'inCall', 'isAway', 'toggleMic', 'toggleCam', `let pttHeld = false;\n// the page's turnMicOn opens its own microphone first when none is published; here one is, so it only turns it on\nconst turnMicOn = () => call.localParticipant.setMicrophoneEnabled(true);\n${src}\nreturn { onKey, onKeyUp };`)(
      doc, win, { ptt: true, pttKey, muteKey: 'Ctrl+KeyD', camKey: 'Ctrl+KeyE' }, { localParticipant: { setMicrophoneEnabled: (on) => { mic.push(on); return Promise.resolve(); } } }, hotkeyMatches, () => {}, inCall, isAway, () => mic.push('mic'), () => mic.push('cam'));
    const prevented = [];
    for (const [type, target, code = pttKey, extra = {}] of steps) {
      if (type === 'blur' || type === 'pagehide') { for (const fn of win.heard[type] || []) fn({ type, target: win }); continue; }
      if (type === 'hidden' || type === 'visible') { doc.visibilityState = type; for (const fn of doc.heard.visibilitychange || []) fn({ type: 'visibilitychange', target: doc }); continue; }
      const event = { type, code, key: code === 'Space' ? ' ' : code.replace(/(Left|Right)$/, ''), repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false,
        composedPath: () => [target], ...extra, target, preventDefault() { prevented.push(type); } };
      // As in the browser: a key goes to the window's capture listeners first, then the page's; pointer presses and
      // focus to what the document hears.
      if (type === 'keydown') { for (const fn of win.heard.keydown || []) fn(event); h.onKey(event); } else if (type === 'keyup') h.onKeyUp(event);
      else for (const fn of doc.heard[type] || []) fn(event);
    }
    return { mic, prevented };
  };
  const body = el('BODY');
  const button = el('BUTTON', null, body);
  const icon = el('I', null, button);
  const menu = el('DIV', 'menu', body);
  const entry = el('BUTTON', 'menuitem', menu);
  const talks = { mic: [true, false], prevented: ['keydown', 'keyup'] };
  const leaves = { mic: [], prevented: [] };
  const press = (target, code) => [['keydown', target, code], ['keyup', target, code]];
  const tabTo = (target) => [['keydown', body, 'Tab'], ['focusin', target]];
  const click = (target, focused = target) => [['pointerdown', target], ['focusin', focused]];
  const link = el('A', null, body);
  const shift = { shiftKey: true };
  // The call's single keys (M mic, V camera, Cmd or Ctrl+D mic) and what stops them: a key a module marked handled, a letter
  // from inside an in-page module's container (a shadow root's host carries data-in-page-module, so it is on the path), a held
  // key repeating, a word being composed and a custom field marked role=combobox.
  const host = el('DIV', null, body);
  host.attrs.push('data-in-page-module');
  const inside = el('CANVAS', null, host); // under the shadow root: the path runs from here up through the host
  const combo = el('DIV', 'combobox', body);
  const typed = (target, key, extra = {}, path = [target]) => [['keydown', target, 'Key' + key.toUpperCase(), { key, composedPath: () => path, ...extra }]];
  const mic = { mic: ['mic'], prevented: ['keydown'] };
  const none = { mic: [], prevented: [] };
  const keyCases = [
    ['M on the page toggles the microphone', typed(body, 'm'), mic],
    ['V on the page toggles the camera', typed(body, 'v'), { mic: ['cam'], prevented: ['keydown'] }],
    ['a key a module handled does nothing (the Whiteboard picks Select with V)', typed(body, 'v', { defaultPrevented: true }), none],
    ['a key a handler marked handled from inside a shadow root does nothing', typed(inside, 'v', { defaultPrevented: true }, [inside, host, body]), none],
    ['Cmd/Ctrl+D a module handled (its Duplicate) does not also mute', typed(body, 'd', { ctrlKey: true, code: 'KeyD', defaultPrevented: true }), none],
    ['Ctrl+D on the page still toggles the microphone', typed(body, 'd', { ctrlKey: true, code: 'KeyD' }), mic],
    ['Ctrl+D from inside a module still toggles the microphone when unhandled', typed(inside, 'd', { ctrlKey: true, code: 'KeyD' }, [inside, host, body]), mic],
    ['a letter from inside a module container is the module\'s', typed(inside, 'm', {}, [inside, host, body]), none],
    ['a held key repeating does not flip the microphone back', [...typed(body, 'm'), ...typed(body, 'm', { repeat: true })], mic],
    ['a key being composed does nothing', typed(body, 'm', { isComposing: true }), none],
    ['a Process key (an input method) does nothing', typed(body, 'Process', { code: 'KeyM' }), none],
    ['a letter typed in a role=combobox does nothing', typed(combo, 'm'), none],
    ['a letter typed in a role=textbox does nothing', typed(el('DIV', 'textbox', body), 'm'), none],
    ['a letter typed in a role=searchbox does nothing', typed(el('DIV', 'searchbox', body), 'm'), none],
  ];
  const cases = [
    ...keyCases,
    ['Space on the page talks', press(body), talks],
    ['Space on a button reached by keyboard presses it', [...tabTo(button), ...press(button)], leaves],
    ['Space on a [role=button] reached by keyboard presses it', (() => { const b = el('DIV', 'button', body); return [...tabTo(b), ...press(b)]; })(), leaves],
    ['Space on a <summary> reached by keyboard presses it', (() => { const b = el('SUMMARY', null, body); return [...tabTo(b), ...press(b)]; })(), leaves],
    ['Space on a menu entry picks it, even when the menu was opened by a click', [...click(icon, button), ['focusin', entry], ...press(entry)], leaves],
    ['Space on a menu entry just pressed with the mouse picks it', [...click(icon, button), ['focusin', entry], ...click(entry), ...press(entry)], leaves],
    ['Space on a button reached by keyboard, then clicked, talks (the click moves no focus)', [...tabTo(button), ['pointerdown', icon], ...press(button)], talks],
    ['Space on a button just clicked talks (clicking the mic, then holding Space)', [...click(icon, button), ...press(button)], talks],
    ['Space after a menu entry picked by mouse talks (the menu gives its button focus back by script)', [...click(icon, button), ['focusin', entry], ...click(entry), ['focusin', button], ...press(button)], talks],
    ['Space after a menu closed by Escape presses its button again', [...tabTo(button), ['keydown', button, 'Enter'], ['focusin', entry], ['keydown', entry, 'Escape'], ['focusin', button], ...press(button)], leaves],
    ['Space on a button clicked, then tabbed away from and back to, presses it', [...click(icon, button), ...tabTo(el('BUTTON', null, body)), ...tabTo(button), ...press(button)], leaves],
    ['Space on a link talks (Space does not follow a link)', [...tabTo(link), ...press(link)], talks],
    ['Space in a text field types', press(el('INPUT', null, body)), leaves],
    ['a push-to-talk key a button does not use still talks on a button', [...tabTo(button), ...press(button, 'KeyT')], talks, 'KeyT'],
    ['Enter as the push-to-talk key presses a focused button', [...tabTo(button), ...press(button, 'Enter')], leaves, 'Enter'],
    ['Enter as the push-to-talk key talks on a link', [...tabTo(link), ...press(link, 'Enter')], talks, 'Enter'],
    ['push to talk does nothing outside a space', press(body), leaves, 'Space', false],
    // In a space but not in the call (entering never joins): holding the key must not open the microphone.
    ['push to talk does nothing out of the call', press(body), leaves, 'Space', true, false],
    ['push to talk does nothing out of the call, the key held and the window losing focus', [['keydown', body], ['blur'], ['hidden'], ['keyup', body]], leaves, 'Space', true, false],
    ['releasing after focus moved into a text field stops talking', [['keydown', body], ['keyup', el('INPUT', null, body)]], talks],
    ['releasing after focus moved onto a button stops talking', [['keydown', body], ['keyup', button]], talks],
    ['releasing with Shift pressed meanwhile stops talking', [['keydown', body], ['keydown', body, 'ShiftLeft', shift], ['keyup', body, 'Space', shift], ['keyup', body, 'ShiftLeft']], talks],
    ['releasing Shift+Space (the key set so) without Shift stops talking', [['keydown', body, 'Space', shift], ['keyup', body, 'ShiftLeft'], ['keyup', body, 'Space']], talks, 'Shift+Space'],
    ['a held key keeps talking through repeats, another key and the page coming back into view', [['keydown', body], ['keydown', body, 'Space', { repeat: true }], ['keydown', body, 'ShiftLeft', shift], ['keyup', body, 'ShiftLeft'], ['visible']], { mic: [true], prevented: ['keydown', 'keydown'] }],
    ['the window losing focus while the key is held stops talking', [['keydown', body], ['blur'], ['keyup', body]], { mic: [true, false], prevented: ['keydown'] }],
    ['the page hidden while the key is held stops talking', [['keydown', body], ['hidden']], { mic: [true, false], prevented: ['keydown'] }],
    ['the page going away while the key is held stops talking', [['keydown', body], ['pagehide']], { mic: [true, false], prevented: ['keydown'] }],
    ['the window losing focus with the key up changes nothing, and the next press talks', [['blur'], ['hidden'], ['visible'], ...press(body)], talks],
    // Away, nobody hears you (setAway): the key is the page's still (no scrolling), but it opens nothing.
    ['push to talk opens nothing while away', press(body), { mic: [], prevented: ['keydown'] }, 'Space', true, true, true],
  ];
  for (const [name, steps, want, pttKey = 'Space', inSpace = true, inCall = true, isAway = false] of cases) {
    try { assert.deepEqual(run(steps, pttKey, inSpace, inCall, isAway), want); n += 1; } catch (err) { failed += 1; console.error(`check-module-host: push to talk, ${name}: ${err.message.split('\n')[0]}`); }
  }
  test('every document that hears the call\'s keys hears pointer presses and focus, and its window going away, too (the page and both pop-outs)', () => {
    const page = fs.readFileSync(new URL('../public/space.js', import.meta.url), 'utf8');
    const count = (re) => (page.match(re) || []).length;
    const keys = count(/addEventListener\('keydown', onKey\)/g);
    assert.equal(keys, 3, 'keydown listeners');
    assert.equal(count(/addEventListener\('keyup', onKeyUp\)/g), keys, 'keyup listeners');
    assert.equal(count(/addEventListener\('keydown', noteKey, true\)/g), keys, 'keydown capture listeners');
    assert.equal(count(/addEventListener\('pointerdown', notePointer, true\)/g), keys, 'pointerdown listeners');
    assert.equal(count(/addEventListener\('focusin', noteFocus, true\)/g), keys, 'focusin listeners');
    assert.equal(count(/addEventListener\('blur', releaseTalk\)/g), keys, 'window blur listeners');
    assert.equal(count(/addEventListener\('pagehide', releaseTalk\)/g), keys, 'pagehide listeners');
    assert.equal(count(/addEventListener\('visibilitychange', releaseWhenHidden\)/g), keys, 'visibilitychange listeners');
  });
}

// The person's own other calendars (plan-google-calendar.md, Part 2): host.external.events asks the module's route with
// only `from` and `to`, and the stream's `external` event reaches only the modules the server named.
await (async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`check-module-host: ${name}: ${err.message}`); }
})('external: events asks the route with from and to only; the stream event reaches only the modules named', async () => {
  const src = fs.readFileSync(new URL('../public/module-host.js', import.meta.url), 'utf8');
  const at = src.indexOf("async 'external.events'(");
  assert.ok(at > 0, "module-host.js answers 'external.events'");
  const body = src.slice(at, src.indexOf('\n    },', at)).replace("async 'external.events'", 'async function');
  const asked = [];
  const api = async (method, u) => { asked.push([method, u]); return { calendars: [], events: [] }; };
  const url = (path, place, extra) => `${path}?${new URLSearchParams(Object.entries(extra).filter(([, v]) => v !== undefined))}`;
  const make = (externalHere) => new Function('api', 'url', 'scopeOf', 'externalHere', `return (${body}\n    });`)(api, url, () => ({ scope: 'environment' }), externalHere);
  const run = make(true);
  assert.deepEqual(await run({ from: '2026-10-01', to: '2026-11-01', extra: 'no' }), { calendars: [], events: [] });
  await run({});
  assert.deepEqual(asked, [['GET', '/external-events?from=2026-10-01&to=2026-11-01'], ['GET', '/external-events?']]);
  assert.deepEqual(await make(false)({ from: '2026-10-01' }), { calendars: [], events: [] }, 'within a space: none, and nothing asked');
  assert.equal(asked.length, 2);
  const stream = src.slice(src.indexOf("if (type === 'external') {"), src.indexOf("if (type !== 'bus'", src.indexOf("if (type === 'external') {")));
  const deliver = (moduleId, d, here = true) => { const sent = []; new Function('type', 'd', 'module', 'send', 'externalHere', `${stream}`)('external', d, { id: moduleId }, (e, x) => sent.push([e, x]), here); return sent; };
  assert.deepEqual(deliver('calendar', { modules: ['calendar'] }), [['external', {}]]);
  assert.deepEqual(deliver('calendar', { modules: ['calendar'] }, false), [], 'within a space it is never heard');
  assert.deepEqual(deliver('todo', { modules: ['calendar'] }), []);
  assert.deepEqual(deliver('calendar', {}), []);
  assert.match(fs.readFileSync(new URL('../public/module-stream.js', import.meta.url), 'utf8'), /STREAM_TYPES = Object.freeze\(\[[^\]]*'external'[^\]]*\]\)/, 'the shared stream listens for it (public/module-stream.js)');
  // Never within a space, whatever the scope says (the coordinator's decision for #42 Part 2).
  const rule = new Function(`${slice('public/module-host.js', 'export function externalAllowedHere', '// --- end of externalAllowedHere').replace('export function', 'function')}\nreturn externalAllowedHere;`)();
  assert.equal(rule({ scope: 'environment', search: '' }), true, 'the module\'s own page');
  assert.equal(rule({ scope: 'environment', search: '?' }), true, '/calendar');
  assert.equal(rule({ scope: 'space', search: '' }), false, 'a space\'s canvas');
  assert.equal(rule({ scope: 'environment', overCall: true, search: '?from=space&spaceName=Keep' }), false, 'a page opened over a call');
  assert.equal(rule({ scope: 'environment', search: '?from=space' }), false, 'a page that says it is over a call');
  assert.equal(rule({ scope: 'environment', search: '?space=gq2zb7pq&popout=1' }), false, 'a window popped out of a space');
  assert.equal(rule({ scope: 'environment', keyed: true }), false, 'a keyed page');
  assert.match(src, /const externalHere = externalAllowedHere\(\{ scope, keyed: Boolean\(keyed\), overCall: withinSpacePage\(\), search: location\.search \}\);/, 'each mount asks the rule');
  const sdk = fs.readFileSync(new URL('../public/sdk/host.js', import.meta.url), 'utf8');
  assert.ok(sdk.includes("events: (o) => call('external.events', { from: o && o.from, to: o && o.to }),"), 'the SDK passes from and to');
});

// Markers (plan-calendar-markers.md): host.objects.markers asks the module's own route with `from` and `to` in the
// mount's place, answers the list, and a keyed page asks nothing; the stream's `markers` event reaches only the modules
// the server named, with no data.
await (async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`check-module-host: ${name}: ${err.message}`); }
})('markers: objects.markers asks the route with from and to; the stream event reaches only the modules named', async () => {
  const src = fs.readFileSync(new URL('../public/module-host.js', import.meta.url), 'utf8');
  const at = src.indexOf("async 'objects.markers'(");
  assert.ok(at > 0, "module-host.js answers 'objects.markers'");
  const body = src.slice(at, src.indexOf('\n    },', at)).replace("async 'objects.markers'", 'async function');
  const asked = [];
  const api = async (method, u) => { asked.push([method, u]); return { markers: [{ title: 'Pack' }] }; };
  const url = (path, place, extra) => `${path}?${new URLSearchParams({ ...place, ...Object.fromEntries(Object.entries(extra).filter(([, v]) => v !== undefined)) })}`;
  const make = (keyed) => new Function('api', 'url', 'scopeOf', 'keyed', `return (${body}\n    });`)(api, url, () => ({ scope: 'space', space: 'gq2zb7pq' }), keyed);
  assert.deepEqual(await make(null)({ from: '2026-10-01', to: '2026-10-31', extra: 'no' }), [{ title: 'Pack' }]);
  assert.deepEqual(asked, [['GET', '/markers?scope=space&space=gq2zb7pq&from=2026-10-01&to=2026-10-31']]);
  assert.deepEqual(await make({ path: '/keyed' })({ from: '2026-10-01', to: '2026-10-31' }), [], 'a keyed page has none');
  assert.equal(asked.length, 1);
  const stream = src.slice(src.indexOf("if (type === 'markers') {"), src.indexOf("if (type !== 'bus'", src.indexOf("if (type === 'markers') {")));
  const deliver = (moduleId, d) => { const sent = []; new Function('type', 'd', 'module', 'send', `${stream}`)('markers', d, { id: moduleId }, (e, x) => sent.push([e, x])); return sent; };
  assert.deepEqual(deliver('calendar', { modules: ['calendar'] }), [['markers', {}]]);
  assert.deepEqual(deliver('todo', { modules: ['calendar'] }), []);
  assert.deepEqual(deliver('calendar', {}), []);
  assert.match(fs.readFileSync(new URL('../public/module-stream.js', import.meta.url), 'utf8'), /STREAM_TYPES = Object.freeze\(\[[^\]]*'markers'[^\]]*\]\)/, 'the shared stream listens for it (public/module-stream.js)');
  const sdk = fs.readFileSync(new URL('../public/sdk/host.js', import.meta.url), 'utf8');
  assert.ok(sdk.includes("markers: (o) => call('objects.markers', { from: o && o.from, to: o && o.to }),"), 'the SDK passes from and to');
});

// The lift (plan-editor-window.md, step 11): an editor window in a sandboxed frame asks the host (editor.lift) to lift
// the frame over the canvas. module-host.js answers it for a frame only (false in the page and in a window of its own),
// gives the frame the class, puts a backdrop before it, makes everything else inert the way a modal <dialog> does, and
// puts all of it back on close, when the frame loads another document, and when the mount is destroyed; canvas.js puts
// it back before moving a module; module.js asks for none in a popped-out window.
test('editor.lift: lifts a frame over the page, makes the rest inert and puts it all back', () => {
  const src = fs.readFileSync(new URL('../public/module-host.js', import.meta.url), 'utf8');
  const at = src.indexOf("async 'editor.lift'(");
  assert.ok(at > 0, "module-host.js answers 'editor.lift'");
  const handler = src.slice(at, src.indexOf('\n    },', at));
  assert.ok(handler.includes('if (!lift) return false;') && handler.includes('if (pageMode) return liftUp ?'), 'a module in the page answers false unless it is a composite\'s part (liftUp), and a mount with lift: false is answered false');
  assert.ok(src.includes("frame.addEventListener('load', () => releaseLift());"), 'the frame loading another document puts it back');
  assert.ok(/destroy\(\) \{\n\s+if \(!pageMode\) releaseLift\(\);/.test(src), 'destroy() puts it back');
  assert.ok(src.includes('lift = true, onLift = null, liftUp = null, onChanges = null, onPhoneScroll = null, onOneRow = null }) {'), 'mountModule takes lift, onLift, liftUp, onChanges, onPhoneScroll and onOneRow');
  // The lift itself, run on a stand-in page: body > [header, main > [section > [bar, frame], other]].
  const pageStart = src.indexOf('const inertCount = new WeakMap();'); // the page-wide lift state, above mountModule
  const pageEnd = src.indexOf('// A module\'s bands in a frame (createModuleFrame', pageStart);
  assert.ok(pageStart > 0 && pageEnd > pageStart, 'module-host.js has the page-wide lift state');
  assert.ok(src.includes('export function createFrameLift(frame, {'), 'module-host.js has createFrameLift');
  const el = (tag, cls = '') => {
    const e = { tag, classes: new Set(cls.split(' ').filter(Boolean)), dataset: {}, children: [], parentNode: null, inert: false, focused: 0 };
    e.classList = { add: (...c) => c.forEach((x) => e.classes.add(x)), remove: (...c) => c.forEach((x) => e.classes.delete(x)), toggle: (c, on) => (on ? e.classes.add(c) : e.classes.delete(c)), contains: (c) => e.classes.has(c) };
    e.append = (...cs) => cs.forEach((c) => { c.parentNode = e; e.children.push(c); });
    e.insertBefore = (c, ref) => { c.parentNode = e; e.children.splice(ref ? e.children.indexOf(ref) : e.children.length, 0, c); };
    Object.defineProperty(e, 'nextSibling', { get: () => (e.parentNode ? e.parentNode.children[e.parentNode.children.indexOf(e) + 1] || null : null) });
    e.remove = () => { if (e.parentNode) e.parentNode.children = e.parentNode.children.filter((x) => x !== e); e.parentNode = null; };
    e.focus = () => { e.focused += 1; doc.activeElement = e; };
    e.setAttribute = () => {};
    e.addEventListener = () => {};
    e.style = { removeProperty() {}, setProperty() {} };
    Object.defineProperty(e, 'isConnected', { get: () => { let x = e; while (x.parentNode) x = x.parentNode; return x === doc.body; } });
    Object.defineProperty(e, 'className', { get: () => [...e.classes].join(' '), set: (v) => { e.classes = new Set(String(v).split(/\s+/).filter(Boolean)); } });
    return e;
  };
  const doc = { body: el('body'), activeElement: null, createElement: (tag) => el(tag), addEventListener() {}, removeEventListener() {}, defaultView: { innerWidth: 1200, addEventListener() {}, removeEventListener() {} } };
  const [header, main, section, bar, frame, other, floater] = ['header', 'main', 'section', 'div', 'iframe', 'section', 'div'].map((t) => el(t));
  frame.ownerDocument = doc;
  frame.getClientRects = () => [{}]; // on screen: liftFrame refuses a frame that takes no space
  frame.closest = () => null; // not under another lift or a dialog
  doc.body.append(header, main, floater);
  main.append(section, other);
  section.append(bar, frame);
  doc.activeElement = frame;
  const lifts = [];
  const { liftFrame, releaseLift } = new Function('frame', 'onLift', 'mine', 'send', 'MutationObserver', `${src.slice(pageStart, pageEnd).replace('export function createFrameLift', 'function createFrameLift')}\nconst fl = createFrameLift(frame, { mount: mine, tell: () => send('editordismiss', {}), onLift });\nreturn { liftFrame: fl.lift, releaseLift: fl.release };`)(frame, (open, size) => lifts.push([open, size]), { frame }, () => {}, class { observe() {} disconnect() {} });
  releaseLift();
  assert.deepEqual(lifts, [], 'putting back what was never lifted does nothing');
  liftFrame(true, 'large');
  assert.ok(frame.classes.has('module-editor-lifted') && frame.classes.has('module-editor-lifted-large'), 'the frame gets the classes');
  const backdrop = section.children[section.children.indexOf(frame) - 1];
  assert.ok(backdrop && backdrop.classes.has('module-editor-backdrop'), 'div.module-editor-backdrop goes right before the frame');
  assert.deepEqual([header, floater, other, bar].map((x) => x.inert), [true, true, true, true], 'the header, the other modules, the floating layer and the module\'s own bar are inert');
  assert.deepEqual([main, section, frame, backdrop].map((x) => x.inert), [false, false, false, false], 'the frame and its ancestors are not');
  assert.deepEqual(lifts, [[true, 'large']], 'onLift hears the lift');
  liftFrame(true, 'small');
  assert.ok(frame.classes.has('module-editor-lifted-small') && !frame.classes.has('module-editor-lifted-large'), 'lifting again sets the size asked, small too');
  liftFrame(true, 'medium');
  assert.ok(!frame.classes.has('module-editor-lifted-large') && !frame.classes.has('module-editor-lifted-small'), 'medium has no size class');
  assert.equal(section.children.filter((x) => x.classes.has('module-editor-backdrop')).length, 1, 'one backdrop, not two');
  liftFrame(false);
  assert.ok(!frame.classes.has('module-editor-lifted') && !backdrop.parentNode, 'put back: the classes and the backdrop go');
  assert.deepEqual([header, floater, other, bar].map((x) => x.inert), [false, false, false, false], 'nothing is inert any more');
  assert.equal(lifts.at(-1)[0], false, 'onLift hears it');
  assert.equal(frame.focused, 0, 'focus is left where it is');
  // Something already inert before the lift stays inert after it.
  other.inert = true;
  liftFrame(true, 'medium');
  releaseLift();
  assert.equal(other.inert, true, 'what was inert before the lift stays so');
  // A composite's frame (the Calendar's or the Map's page) is lifted over the whole screen and answers with the box it had, so the
  // page stays drawn there behind the editor window (the window was left blank when the frame shrank to the editor's size).
  frame.getBoundingClientRect = () => ({ top: 142, left: 497, right: 1197, bottom: 700 });
  doc.defaultView.innerHeight = 900;
  const cover = new Function('frame', 'MutationObserver', `${src.slice(pageStart, pageEnd).replace('export function createFrameLift', 'function createFrameLift')}\nreturn createFrameLift(frame, { mount: {}, tell() {}, cover: true });`)(frame, class { observe() {} disconnect() {} });
  const got = cover.lift(true, 'medium', 600);
  assert.deepEqual(got.cover, { top: 142, right: 3, bottom: 200, left: 497 }, 'a covering lift answers with the frame\'s box');
  assert.ok(frame.classes.has('module-editor-cover'), 'and marks the frame as covering the screen');
  frame.getBoundingClientRect = () => ({ top: 0, left: 0, right: 1200, bottom: 900 });
  assert.deepEqual(cover.lift(true, 'medium', 900).cover, { top: 142, right: 3, bottom: 200, left: 497 }, 'lifting again keeps the first box');
  cover.release();
  assert.ok(!frame.classes.has('module-editor-cover') && !frame.classes.has('module-editor-lifted'), 'put back: the covering class goes');
  const canvas = fs.readFileSync(new URL('../public/canvas.js', import.meta.url), 'utf8');
  assert.ok(/createFrameLift\(frame, \{[\s\S]*?cover: true,/.test(canvas), 'canvas.js lifts a composite\'s frame with cover');
  assert.ok(/function coverPage\(open, result\)/.test(fs.readFileSync(new URL('../public/destination.js', import.meta.url), 'utf8')), 'the destination page keeps itself in its box while covered');
  assert.ok(/function moveModule\(id, mode\) \{[\s\S]*?mod\.mount\?\.lift\?\.\(false\);[\s\S]*?opened\.delete\(id\);/.test(canvas), 'canvas.js puts the frame back before moving a module');
  assert.ok(canvas.includes('onLift: (open) => {'), 'canvas.js hears the lift (to bring a floating box to the front)');
  const page = fs.readFileSync(new URL('../public/module.js', import.meta.url), 'utf8');
  assert.ok(page.includes('lift: !popout,'), 'module.js asks for no lift in a window of its own');
});

// A request for the asking page only ({ here: true }; Places' target button asking Maps for a spot): the host fills `page` and
// `pageUntil` itself, and a mount in another page, or one that comes after the limit, never hears it. Before this, two tabs of
// /map raced for the pick and the other tab's map often took it.
test('a request asked { here: true } is heard only in the asking page, and only in time', () => {
  const src = fs.readFileSync(new URL('../public/module-host.js', import.meta.url), 'utf8');
  const { pageInput, forThisPage, PAGE_WAIT_MS } = new Function(`${slice('public/module-host.js', 'export const PAGE_WAIT_MS', '// --- end of pageInput').replace(/export /g, '')}\nreturn { pageInput, forThisPage, PAGE_WAIT_MS };`)();
  assert.ok(PAGE_WAIT_MS >= 3000 && PAGE_WAIT_MS <= 6000, 'a few seconds');
  assert.deepEqual(pageInput({ lat: 1 }, true, 'p1', 1000), { lat: 1, page: 'p1', pageUntil: 1000 + PAGE_WAIT_MS });
  assert.deepEqual(pageInput({ lat: 1, page: 'forged', pageUntil: 9e15 }, false, 'p1', 1000), { lat: 1 }, 'a module\'s own page fields are dropped');
  assert.deepEqual(pageInput({ page: 'forged' }, true, 'p1', 1000), { page: 'p1', pageUntil: 1000 + PAGE_WAIT_MS }, 'the host\'s own, never the module\'s');
  assert.deepEqual(pageInput(undefined, true, 'p1', 0), { page: 'p1', pageUntil: PAGE_WAIT_MS });
  assert.equal(forThisPage({ lat: 1 }, 'p1', 5), true, 'a request with no page goes to any page, as before');
  assert.equal(forThisPage(undefined, 'p1', 5), true);
  assert.equal(forThisPage({ page: 'p2', pageUntil: 100 }, 'p1', 5), false, 'another page never hears it');
  assert.equal(forThisPage({ page: 'p1', pageUntil: 100 }, 'p1', 5), true, 'the asking page does');
  assert.equal(forThisPage({ page: 'p1', pageUntil: 100 }, 'p1', 101), false, 'and not after the limit');
  // Wired in: the request fills them, the stream's `action` event and the pending list filter by them, the list says `open`.
  assert.match(src, /async 'actions\.request'\(\{ action, input, here \}\)/);
  assert.match(src, /input: pageInput\(input, here === true, thisPage\.id, Date\.now\(\)\)/);
  assert.match(src, /\.actions\.filter\(\(a\) => forThisPage\(a\.input, thisPage\.id, Date\.now\(\)\)\)/, 'actions.pending');
  assert.match(src, /if \(d\.provider === module\.id && d\.scope === here && forThisPage\(d\.input, thisPage\.id, Date\.now\(\)\)\) send\('action'/, 'the stream\'s action event');
  assert.match(src, /\.actions\.map\(\(a\) => \(\{ \.\.\.a, open: openInPage\(a\.module\) \}\)\)/, 'actions.list says which are open in this page');
  assert.match(src, /thisPage\.open\.add\(inPage\);/);
  assert.match(src, /thisPage\.open\.delete\(inPage\);/, 'a destroyed mount is no longer open');
  // One page across the frames in it and the windows it opened.
  assert.match(src, /window\.parent && window\.parent !== window\) near\.push\(window\.parent\)/);
  assert.match(src, /if \(window\.opener\) near\.push\(window\.opener\)/);
  const sdk = fs.readFileSync(new URL('../public/sdk/host.js', import.meta.url), 'utf8');
  assert.ok(sdk.includes("await call('actions.request', { action, input, ...(o && o.here ? { here: true } : {}) });"), 'the SDK passes `here`, and nothing more when it is not asked');
});

// host.environment is live: an environment setting change reads the context again, and a mount whose facts changed hears
// 'environment'; the SDK answers the new facts before its listeners run. Before this a picture map set or cleared while a
// page was open reached Maps (its own setting) but not Places until a reload.
test('host.environment follows the picture map while the page is open', () => {
  const src = fs.readFileSync(new URL('../public/module-host.js', import.meta.url), 'utf8');
  const environmentFacts = new Function(`${slice('public/module-host.js', 'export function environmentFacts', '\n}\n').replace('export ', '')}\nreturn environmentFacts;`)();
  const pm = { file: 'a.pmtiles', minZoom: 0, maxZoom: 3, tileType: 'webp' };
  assert.deepEqual(environmentFacts({ environment: { pictureMap: pm } }), { pictureMap: pm });
  assert.deepEqual(environmentFacts({ environment: { pictureMap: null } }), { pictureMap: null });
  assert.deepEqual(environmentFacts({}), { pictureMap: null });
  assert.deepEqual(environmentFacts({ environment: { pictureMap: 'x' } }), { pictureMap: null });
  assert.match(src, /environment: \(toldFacts = environmentFacts\(contextInfo\)\),/, 'the hello tells the facts and keeps them');
  assert.match(src, /if \(type === 'settings' && d\.scope === 'environment'\) recheckFacts\(\);\n\s+if \(type !== 'bus'/, 'any module\'s environment setting change looks again, before the per-module filter');
  assert.match(src, /if \(JSON\.stringify\(facts\) === JSON\.stringify\(toldFacts\)\) return;\n\s+toldFacts = facts;\n\s+send\('environment', facts\);/, 'told only when they differ');
  const sdk = fs.readFileSync(new URL('../public/sdk/host.js', import.meta.url), 'utf8');
  const emitAt = sdk.indexOf('  function emit(event, data) {');
  const emitBody = sdk.slice(emitAt, sdk.indexOf('\n  }\n', emitAt));
  assert.match(emitBody, /if \(event === 'environment' && info && data && typeof data === 'object'\) info\.environment = /, 'the SDK updates host.environment');
  assert.ok(emitBody.indexOf("event === 'environment'") < emitBody.indexOf('for (const fn of [...(listeners'), 'before the listeners hear it');
  assert.match(sdk, /get environment\(\) \{ return \{ pictureMap: \(info && info\.environment && info\.environment\.pictureMap\) \|\| null \}; \}/, 'read live, not copied once');
});

test('the phases event: the page tells every mounted module and pop-out, the SDK keeps host.space() current and adds the timeline', () => {
  const page = fs.readFileSync(new URL('../public/space.js', import.meta.url), 'utf8');
  assert.match(page, /window\.dispatchEvent\(new CustomEvent\('app:phases', \{ detail \}\)\)/, 'space.js tells the modules in its page');
  assert.match(page, /phasesChannel\.postMessage\(detail\)/, 'and the pop-outs by a BroadcastChannel');
  assert.match(page, /function updatePhaseChip\(\) \{\n  announcePhases\(\);/, 'every refresh of the strip says a change');
  assert.match(page, /announcePhases\(\);\n\s+if \(saved\.includes\('image'\)/, 'a save from Set up says it');
  assert.match(page, /if \(sig === phasesSaid\) return;/, 'said only when different');
  const src = fs.readFileSync(new URL('../public/module-host.js', import.meta.url), 'utf8');
  assert.match(src, /window\.addEventListener\('app:phases', onPhasesEvent\)/, 'a mount hears the page');
  assert.match(src, /phasesChannel\.onmessage = \(event\) => phases\.heard\(event\.data\);/, 'and the channel');
  // What a mount is told, and only when it differs, is phaseEars: run in tools/check-space-phases-sdk.mjs.
  assert.match(src, /const phases = phaseEars\(\{ space: spaceId, read: \(\) => api\('GET', url\('\/context', scope\)\), send \}\);/, 'one set of ears for each mount');
  assert.match(src, /phases\.hello\(scope === 'space' && !keyed \? answer : null\);/, 'the hello is what it was last told');
  assert.match(src, /phases\.stop\(\);/, 'and no read is owed after destroy');
  assert.match(src, /window\.removeEventListener\('app:phases', onPhasesEvent\)/, 'let go on destroy');
  const sdk = fs.readFileSync(new URL('../public/sdk/host.js', import.meta.url), 'utf8');
  const at = sdk.indexOf("host.on('phases', (e) => {");
  assert.ok(at > 0, 'the SDK keeps its own listener on phases');
  const body = sdk.slice(at, sdk.indexOf('\n  });', at));
  assert.match(body, /info\.space\.phases = e\.phases/, 'host.space().phases follows');
  assert.match(body, /e\.timeline = host\.util\.phaseTimeline\(\)/, 'the module is given the timeline');
  assert.ok(at < sdk.indexOf("host.on('moved'"), 'registered with the SDK\'s own, before any module can listen');
});

test('host.facts (plan-space-story-strip.md step 5): set and clear in the SDK, a route for this space and module only, the shape cut, the strip told', () => {
  const sdk = fs.readFileSync(new URL('../public/sdk/host.js', import.meta.url), 'utf8');
  assert.match(sdk, /facts: \{\n\s*set: \(list\) => call\('facts\.set', \{ facts: Array\.isArray\(list\) \? list : \[\] \}\),\n\s*clear: \(\) => call\('facts\.clear'\),\n\s*\},/, 'host.facts.set and clear call the host');
  assert.match(sdk, /Detect it with `if \(host\.facts\)`/, 'the SDK says how to detect it');
  const src = fs.readFileSync(new URL('../public/module-host.js', import.meta.url), 'utf8');
  assert.match(src, /const factsPlace = \(\) => \(scope === 'space' && spaceId && !guestToken && !keyed \? `\/api\/spaces\/\$\{encodeURIComponent\(spaceId\)\}\/facts\/\$\{encodeURIComponent\(module\.id\)\}` : null\);/, 'the route is this space\'s and this module\'s; none outside a space, for a guest or a keyed page');
  assert.match(src, /async 'facts\.set'\(\{ facts \} = \{\}\) \{\n\s*const place = factsPlace\(\);\n\s*if \(!place\) return false;/, 'set resolves false where there is no space');
  assert.match(src, /async 'facts\.clear'\(\) \{\n\s*const place = factsPlace\(\);\n\s*return place \? sendFacts\('DELETE', place\) : false;/, 'clear resolves false where there is no space');
  assert.match(src, /\.slice\(0, 6\)\.map\(\(f\) => \{/, 'at most six facts are sent');
  assert.match(src, /const cut = \(v, n\) => \[\.\.\.String\(v \?\? ''\)\]\.slice\(0, n\)\.join\(''\);/, 'cut by code points, so an emoji is never split');
  assert.match(src, /text: cut\(f\?\.text, 40\)/, 'the words cut to 40');
  assert.match(src, /fact\.value = cut\(f\.value, 24\)/, 'the value to 24');
  assert.match(src, /if \(typeof f\?\.when === 'string' && f\.when\) fact\.when = f\.when\.slice\(0, 10\);/, 'a fact\'s day goes as sent, for the page to word');
  assert.match(src, /fact\.progress = Math\.min\(1, Math\.max\(0, progress\)\)/, 'progress kept to 0..1');
  assert.match(src, /const kept = await \(list\.length \? sendFacts\('PUT', place, \{ facts: list \}\) : sendFacts\('DELETE', place\)\);/, 'an empty list clears');
  assert.match(src, /if \(err\.status === 401 \|\| err\.status === 403 \|\| err\.status === 404\) return false; \/\/ not in this space, or the role cannot write here\n\s*throw err;\n\s*\}\n\s*factsSent = /, 'a role that may not write is answered false, other errors reject');
  assert.match(src, /if \(sig === factsSent\.sig && Date\.now\(\) - factsSent\.at < 3600000\) return true;/, 'the same list within the hour is not sent again');
  assert.match(src, /new CustomEvent\('app:facts', \{ detail: \{ space: spaceId \} \}\)/, 'the page is told so the strip reads again');
  assert.ok(!/facts[^\n]*guest=/.test(src), 'no guest token on the facts route');
});

test('the module objects the pages read carry content: flush for Maps, Whiteboard, Documents and Schedule, padded for the rest', () => {
  const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  assert.match(read('server/index.js'), /return \{ name: d\.name \|\| m\.name, icon: d\.icon \|\| m\.icon, content: m\.content === 'flush' \? 'flush' : 'padded' \};/, 'shownModule (spread into nav, for-space, the parts and the context) gives content');
  const content = (id) => JSON.parse(read(`modules/${id}/module.json`)).content ?? 'padded';
  const flush = ['maps', 'whiteboard', 'documents', 'schedule'];
  for (const id of flush) assert.equal(content(id), 'flush', `${id} is flush`);
  for (const id of fs.readdirSync(new URL('../modules/', import.meta.url)).filter((d) => !flush.includes(d) && fs.existsSync(new URL(`../modules/${d}/module.json`, import.meta.url)))) assert.equal(content(id), 'padded', `${id} is padded`);
});

test('the budget target: a module is let in by its manifest flag, which the mounts hand the host; set() never clears by omission', () => {
  const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  assert.match(read('public/canvas.js'), /module: \{ id: m\.id, version: m\.version, scope: m\.scope, budget: m\.budget === true, tags: m\.tags === true, comments: m\.comments === true, content: m\.content, name: m\.name \},/, 'the canvas passes the flag');
  assert.match(read('public/module.js'), /module: \{ id: mod\.id, version: mod\.version, scope: mod\.scope, budget: mod\.budget === true, tags: mod\.tags === true, comments: mod\.comments === true, content: mod\.content, name: mod\.name \},/, 'a pop-out passes the flag');
  const host = read('public/module-host.js');
  assert.match(host, /if \(module\.budget !== true \|\| scope !== 'space'/, 'can() needs the flag');
  assert.match(host, /if \(module\.budget !== true\) throw[^\n]*\n\s*if \(budget === undefined\) throw/, 'set() needs the flag and a target');
  assert.equal(/budget === undefined \? null/.test(host), false, 'the host never turns nothing into a clear');
  assert.equal(/target === undefined \? null/.test(read('public/sdk/host.js')), false, 'the SDK never turns nothing into a clear');
});

test('the budget target (#216): the hello carries host.space().budget, the page says a change, the SDK keeps it current', () => {
  const server = fs.readFileSync(new URL('../server/index.js', import.meta.url), 'utf8');
  assert.match(server, /space: here \? \{ id: here\.id, name: here\.name, createdAt: here\.createdAt, phases: shownDates, budget: \(who\.user && here\.budget\) \|\| null, flags: look\.flags, guestsSeeHidden: here\.guestsSeeHidden === true \} : null,/, 'the context gives the budget to a signed-in person, null while none and always for a guest');
  const page = fs.readFileSync(new URL('../public/space.js', import.meta.url), 'utf8');
  // The space's record on the page no longer carries the budget (the presence list leaves it out): the phases' detail
  // has none, so a member's modules never hear it cleared; an owner's save says it at once.
  assert.match(page, /const detail = \{ space: space\.id, phases: R\.shownDates\(shown, space\.phases\), created: space\.createdAt \|\| null, set: \{ phases: shown, measure: seen\.look\.phaseMeasure \|\| 'dates' \}, stamp: seen\.stamp \|\| null \};/, 'the phases go without the budget');
  assert.match(page, /if \(saved\.includes\('budget'\)\) announceBudget\(space\.id, space\.budget \|\| null\);/, 'an owner\'s save says the budget');
  assert.match(page, /function announceBudget\(spaceId, budget\) \{\n\s*const detail = \{ space: spaceId, budget: budget && typeof budget === 'object' \? budget : null \};/);
  const src = fs.readFileSync(new URL('../public/module-host.js', import.meta.url), 'utf8');
  assert.match(src, /if \(JSON\.stringify\(b\) === JSON\.stringify\(known\.space\.budget \|\| null\)\) return;\n\s*known\.space = \{ \.\.\.known\.space, budget: b \};\n\s*send\('space', \{ budget: b \}\);/, 'a mount says \'space\' only when the budget changed');
  assert.match(src, /if \('budget' in d\) budget\(d\.budget\);/, 'heard from the page and the channel');
  assert.match(src, /tellDates\(a\.space\.phases, a\.space\.createdAt, moved\);\n\s*budget\(a\.space\.budget\);/, 'and a module page alone reads it again');
  assert.match(src, /if \(list\.some\(\(f\) => f\.budget\)\) \{\n\s*api\('GET', url\('\/context', scope\)\)\.then\(\(a\) => \{ if \(a && a\.space\) phases\.budget\(a\.space\.budget\); \}\)/, 'a module reporting a budget fact reads the target again, so its next report is against the current one');
  const sdk = fs.readFileSync(new URL('../public/sdk/host.js', import.meta.url), 'utf8');
  const at = sdk.indexOf("host.on('space', (e) => {");
  assert.ok(at > 0 && at < sdk.indexOf("host.on('moved'"), 'the SDK keeps its own listener on space, before any module\'s');
  assert.match(sdk.slice(at, sdk.indexOf('\n  });', at)), /info\.space\.budget = e\.budget \|\| null/, 'host.space().budget follows');
});

// A keys-only 'changes' event (a big Clear or Undo comes without values) is read with ONE storage.list for the keys' prefix; a read
// that fails is asked once more, and nothing is dropped silently: after two failures none of the event is drawn and the person is told.
{
  const body = slice('public/sdk/host.js', 'async function readKeysOnly(changes, scope, spaceId) {', '\n  }\n');
  const make = (call) => new Function('call', 'opts', `${body}\nreturn readKeysOnly;`)(call, (o) => o || {});
  const keys = Array.from({ length: 1700 }, (_, i) => ({ key: `task:t${i}` }));
  const store = keys.map((c, i) => ({ key: c.key, value: { n: i }, version: 1 }));
  test('keys only: one storage.list for the prefix, values joined by key, a key not listed is deleted', async () => {
    const calls = [];
    const read = make(async (name, args) => { calls.push([name, args]); return store.slice(0, 1699); });
    const full = await read(keys, 'space', 's1');
    assert.equal(calls.length, 1, `${calls.length} calls`);
    assert.equal(calls[0][0], 'storage.list');
    assert.equal(calls[0][1].prefix, 'task:t');
    assert.equal(full.length, 1700);
    assert.deepEqual(full[5].value, { n: 5 });
    assert.equal(full[1699].deleted, true);
  });
  test('keys only: a failed read is asked again once; two failures drop nothing silently (null, and the person is told)', async () => {
    let tries = 0;
    const once = make(async (name) => { if (name === 'storage.list' && ++tries === 1) throw new Error('network'); return store; });
    const full = await once(keys, undefined, undefined);
    assert.equal(tries, 2);
    assert.equal(full.filter((c) => c.value).length, 1700, 'every object came, after the retry');
    const told = [];
    const failing = make(async (name, args) => { if (name === 'ui.toast') { told.push(args.text); return true; } throw new Error('down'); });
    assert.equal(await failing(keys), null);
    assert.match(told.join(' '), /Reload the page/);
  });
}
// host.library.print is bound by the Vault's rule for a PDF kept as download only (decision 18, #401): it looks the file up and refuses one with
// viewable false. It does not wait for the list before the bytes (on a slow connection that was two trips one after the other, then the printing
// code's own load: 5 to 10 s, Thomas 2026-11-05): the note shows first, the printing code, the list and the bytes are asked for at once, and the
// note goes when it ends.
{
  const printSrc = slice('public/module-host.js', "async 'library.print'({ id }) {", 'finally { stop(); }');
  assert.match(printSrc, /viewable === false\) \{ ctl\.abort\(\); throw/, 'host.library.print must refuse a file that is not viewable, and drop the bytes');
  const at = (re) => { const m = printSrc.search(re); assert.ok(m >= 0, `host.library.print: ${re} is missing`); return m; };
  const note = at(/progressNote\('Preparing to print\.\.\.'\)/);
  const viewer = at(/import\('\/file-viewer\.js'\)/);
  const bytes = at(/fetch\(libraryUrl\(`\/\$\{encodeURIComponent\(fid\)\}\/content`/);
  const list = at(/api\('GET', libraryUrl\(\)\)/);
  const waits = at(/await listing/);
  assert.ok(note < viewer && note < bytes && note < list, 'host.library.print must show its note before it asks for anything');
  assert.ok(viewer < waits && bytes < waits && list < waits, 'host.library.print must ask for the code, the bytes and the list before waiting on any of them');
  assert.ok(!/await (api|fetch|import)\(/.test(printSrc.slice(0, waits)), 'host.library.print must not wait on a request before the others have started');
  const viewerSrc = slice('public/file-viewer.js', 'async function printIt(w, f) {', 'finally { stop(); }');
  assert.ok(viewerSrc.includes("progressNote('Preparing to print...')") && viewerSrc.indexOf('progressNote(') < viewerSrc.indexOf('fetch('), 'the file window\'s Print must show its note before it fetches');
}
// A live 'change' carries the server's `updatedAt` on to the module (changeStamp in public/module-host.js).
{
  const test2 = (name, fn) => { try { fn(); n += 1; } catch (err) { failed += 1; console.error(`check-module-host: ${name}: ${err.message}`); } };
  test2('a change carries the updatedAt the server sent, as sent', () => {
    const at = '2026-11-09T10:20:30.456Z';
    assert.deepEqual(changeStamp({ key: 'k', updatedAt: at }), { updatedAt: at });
    assert.equal(changeStamp({ updatedAt: at }).updatedAt, at);
    assert.deepEqual(changeStamp({ updatedAt: 1762683630456 }), { updatedAt: 1762683630456 });
  });
  test2('a change without a usable updatedAt carries none', () => {
    for (const d of [{}, null, undefined, { updatedAt: null }, { updatedAt: '' }, { updatedAt: 'soon' }, { updatedAt: NaN }, { updatedAt: Infinity }, { updatedAt: {} }, { updatedAt: true }, { updatedAt: '2026-11-09T10:20:30Z'.padEnd(60, ' ') }]) {
      assert.deepEqual(changeStamp(d), {}, JSON.stringify(d));
      assert.equal('updatedAt' in changeStamp(d), false);
    }
  });
  test2('the change event sends it through changeStamp', () => {
    assert.match(fs.readFileSync(new URL('../public/module-host.js', import.meta.url), 'utf8'), /send\('change', \{[^}]*\.\.\.changeStamp\(d\) \}\)/);
  });
}
// A module's frame has system.css but not style.css or /theme.css: its colours are the tokens the page hands over (THEME_TOKENS, readTheme).
// Every colour role the theme writes must be among them, or a role in the frame differs from the page's; and every token system.css's
// colour roles are worked out from must be among them or defined by system.css or host.css, or that role is invalid in the frame
// (a menu, the date picker and the colour picker had no background: their surface comes from --surface-panel).
test('a module frame gets every colour role the theme writes and every one system.css works its roles out from', () => {
  const req = createRequire(import.meta.url);
  const { THEME_BASE, THEME_OPTIONAL } = req('../server/store.js');
  const { PICKED, NEUTRAL_WASH } = req('../server/theme-css.js');
  const listOf = (src) => [...src.matchAll(/'(--[a-z0-9-]+)'/g)].map((m) => m[1]);
  const tokens = listOf(slice('public/module-host.js', 'const THEME_TOKENS = [', '];'));
  const sent = new Set(tokens);
  const written = [...THEME_BASE, ...THEME_OPTIONAL, ...PICKED, ...NEUTRAL_WASH.map(([k]) => k)].map((k) => `--${k}`);
  assert.deepEqual(written.filter((t) => !sent.has(t)), [], 'roles /theme.css writes that a frame is not given (module-host.js THEME_TOKENS)');
  const css = fs.readFileSync(new URL('../public/sdk/system.css', import.meta.url), 'utf8');
  const roles = css.slice(css.indexOf('/* ================= Colour roles'), css.indexOf('\n}\n', css.indexOf('/* ================= Colour roles')));
  assert.ok(roles.length > 1000, 'system.css: the colour roles block was not found');
  const rootOf = (text) => [...text.matchAll(/(?:^|\n)\s*:root\s*\{([\s\S]*?)\n\}/g)].map((m) => m[1]).join('\n');
  const defined = new Set([...`${rootOf(css)}\n${rootOf(fs.readFileSync(new URL('../public/sdk/host.css', import.meta.url), 'utf8'))}`
    .matchAll(/(?:^|[;{\s])(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
  const inputs = [...new Set([...roles.matchAll(/var\((--[a-z0-9-]+)/g)].map((m) => m[1]))];
  assert.deepEqual(inputs.filter((t) => !defined.has(t) && !sent.has(t)), [], 'tokens system.css\'s colour roles read that a frame neither defines nor is given');
  assert.deepEqual(listOf(slice('public/design-system/ds.js', 'const THEME_TOKENS = [', '];')), tokens, 'public/design-system/ds.js THEME_TOKENS must be module-host.js\'s list');
});
// A role the page leaves out (the theme does not set it) must leave a frame's :root too, or the frame keeps the old theme's value.
test('a module frame drops a theme role the page no longer sends', () => {
  const src = slice('public/sdk/host.js', 'let themed = new Set();', 'themed = new Set(Object.keys(theme));\n    };');
  const set = new Map();
  const style = { setProperty: (k, v) => set.set(k, v), removeProperty: (k) => set.delete(k) };
  const applyTheme = new Function('document', `${src}\nreturn applyTheme;`)({ documentElement: { style } });
  applyTheme({ '--bg': '#fff', '--tone-gold': '#8c6d2c' });
  applyTheme({ '--bg': '#000' });
  assert.deepEqual([...set], [['--bg', '#000']], 'a role not sent this time stayed set');
  applyTheme({ '--bg': '#000', '--tone-gold': '#111' });
  assert.equal(set.get('--tone-gold'), '#111');
});
await Promise.all(pending);
if (failed) process.exit(1);
console.log(`check-module-host: OK (${n} groups)`);
// host.toast(text, { kind }): only the text and the kind cross the bridge, and the page turns an unknown kind into info.
{
  const rd = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  const hostSrc = slice('public/sdk/host.js', '      toast: (text, opts) =>', '.then(() => true),');
  assert.ok(/call\('ui\.toast', \{ text: String\(text \?\? ''\), kind: [^}]*\}\)/.test(hostSrc), 'host.toast must send the text and the kind only');
  assert.ok(rd('public/sdk/host.js').includes("'warning' (stays 6 s)"), 'the comment above host.toast must name the kinds');
  const handler = slice('public/module-host.js', "async 'ui.toast'({ text, kind }) {", 'return true;');
  assert.ok(handler.includes("showNote(text, '', kind)"), 'ui.toast must pass the kind to showNote');
  const brand = rd('public/brand.js');
  assert.ok(brand.includes("Object.hasOwn(NOTE_KINDS, kind) ? kind : 'info'"), 'showNote must make an unknown kind info');
  for (const k of ['info', 'success', 'warning', 'danger']) assert.ok(new RegExp(`\\n  ${k}: \\{ kind: `).test(brand), `NOTE_KINDS must have ${k}`);
}

// Reconnected: each mount sends the module 'reconnected' with no data when its stream says ready after lost.
(async () => {
  const host = fs.readFileSync(new URL('../public/module-host.js', import.meta.url), 'utf8');
  assert.match(host, /const reconnectWatch = createReconnectWatch\(!keyed && scope === 'space' \? spaceId : null\);/, 'each mount has its watch, for a space only');
  assert.ok(host.includes("if (reconnectWatch(type)) send('reconnected', {});"), "the mount sends 'reconnected' with no data");
  assert.match(fs.readFileSync(new URL('../public/sdk/host.js', import.meta.url), 'utf8'), /'reconnected' \(no data\)/, 'the SDK says what the event is');
  console.log('ok - reconnected: wired in the mount, no data');
})();

// host.ui.toolbarButton: `on` left out stays out (no pressed state, no tick in the folded More menu); on: true or false is a toggle;
// set({ on }) makes it one later. Run the SDK's own lines with stand-ins for the toolbar row.
test('toolbarButton leaves `on` out unless given', () => {
  const src = slice('public/sdk/host.js', 'toolbarButton: ({ id, label, icon, iconOnly, on, disabled, onClick, zone, keepFocus }) => {', '\n      },\n    },\n\n    // Whether the viewer');
  const make = () => {
    const switches = [];
    const host = { on: () => () => {} };
    const make = new Function('switches', 'host', 'drawSwitches', 'zoneOf', `const ui = { ${src.replace(/\n    },\n\n    \/\/ Whether the viewer$/, '')} };\nreturn ui.toolbarButton;`);
    return { switches, fn: make(switches, host, () => {}, () => ({})) };
  };
  const { switches, fn } = make();
  const a = fn({ id: 'a', label: 'A', icon: 'x', iconOnly: true, onClick() {} });
  assert.ok(!('on' in switches[0].item()), 'no on key when none is given');
  a.set({ on: true });
  assert.equal(switches[0].item().on, true, 'set({ on: true }) makes it a toggle');
  a.set({ on: false });
  assert.equal(switches[0].item().on, false, 'on: false is kept');
  const b = fn({ id: 'b', label: 'B', on: false });
  assert.equal(switches[1].item().on, false, 'on: false given at the start is a toggle that is off');
  const c = fn({ id: 'c', label: 'C', on: 1 });
  assert.equal(switches[2].item().on, true, 'on: a truthy value is true');
  assert.ok(b && c);
});

// host.menu.show({ onClose }): called once when the menu closes, however it closes (a pick, Escape, an outside press, close(), the same id again,
// another menu opening). The SDK draws the menu in the module's own page, so a function is fine also in a frame.
test('host.menu.show takes onClose and calls it once from the one cleanup', () => {
  const sdk = fs.readFileSync(new URL('../public/sdk/host.js', import.meta.url), 'utf8');
  assert.match(sdk, /function showMenu\(\{ id, items, at, anchor, className, maxWidth, onClose, keepFocus \} = \{\}\)/, 'showMenu takes onClose');
  assert.match(sdk, /show\(\{ id, items, at, anchor, className, maxWidth, onClose, keepFocus \} = \{\}\) \{\s*return showMenu\(\{ id, items, at, anchor, className, maxWidth, onClose, keepFocus \}\);/, 'host.menu.show passes onClose');
  assert.match(sdk, /cleanup: \(\) => \{[\s\S]{0,700}const done = onClose; onClose = null; try \{ done\(\);/, 'the cleanup calls onClose once');
  assert.equal((sdk.match(/done\(\)/g) || []).length, 1, 'onClose is called in one place only');
  // Every way out goes through closeMenu -> cleanup.
  assert.match(sdk, /function closeMenu\(\) \{\s*if \(!openMenu\) return;\s*const \{ cleanup \} = openMenu;\s*openMenu = null;\s*cleanup\(\);/, 'closeMenu runs the cleanup once');
});

// The person's colour grid (plan-colour-picker.md, step 7): the page answers the colour picker's two calls, ui.colorGrid and
// ui.colorGrid.set, next to ui.confirm, from one copy for the page, and checks a list before it sends it. The host pages' page host
// (hostColour in public/sdk/host.js) answers the same two by fetching the route itself.
{
  const rd = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  const mh = rd('public/module-host.js');
  // A sandboxed frame reads the grid but never changes it (decision 28): the page decides from pageMode (how it mounted the module).
  assert.match(mh, /async 'ui\.colorGrid'\(\) \{[\s\S]{0,120}const g = await readColourGrid\(\);\s*return pageMode \? g : \{ colors: g\.colors, editable: false \};/, "module-host.js answers 'ui.colorGrid' from the page's copy, not editable in a sandboxed frame");
  assert.match(mh, /async 'ui\.colorGrid\.set'\(\{ colors \} = \{\}\) \{\s*if \(guestToken \|\| !pageMode\) throw [^\n]*\n\s*return writeColourGrid\(colors\);/, "module-host.js answers 'ui.colorGrid.set', refused from a sandboxed frame");
  assert.match(mh, /const pageMode = Boolean\(container\);/, 'pageMode is how the page mounted the module (a container, not a frame)');
  assert.ok(mh.indexOf("async 'ui.colorGrid'()") > mh.indexOf("async 'ui.confirm'(o)"), 'the grid handlers sit with ui.confirm');
  assert.match(mh, /api\('GET', '\/api\/me\/color-grid'\)/, 'the page reads the route');
  assert.match(mh, /api\('PUT', '\/api\/me\/color-grid', \{ colors: list \}\)/, 'the page sends only the checked list');
  const { cleanColourGrid } = new Function(`${slice('public/module-host.js', 'const COLOUR_GRID_MAX = 48;', '\n  return out;\n}')}\nreturn { cleanColourGrid };`)();
  const e = (color, opacity = 100) => ({ color, opacity });
  assert.deepEqual(cleanColourGrid([e('#d62828'), e('#d62828', 60)]), [e('#d62828'), e('#d62828', 60)], 'a good list is kept');
  for (const bad of [null, {}, [e('#D62828')], [e('#fff')], [e('#d62828', 1.5)], [e('#d62828', 101)], [{ color: '#d62828', opacity: '100' }], [{ color: '#d62828', opacity: 100, x: 1 }], [e('#d62828'), e('#d62828')], Array.from({ length: 49 }, (_, i) => e(`#0000${i.toString(16).padStart(2, '0')}`))]) {
    assert.equal(cleanColourGrid(bad), null, `refused: ${JSON.stringify(bad).slice(0, 60)}`);
  }
  const sdk = rd('public/sdk/host.js');
  assert.match(sdk, /method === 'ui\.colorGrid' \? pageGridRead\(\)\s*: method === 'ui\.colorGrid\.set' \? pageGridWrite\(params\)/, "the host pages' page host answers ui.colorGrid and ui.colorGrid.set");
  assert.match(sdk, /call\('ui\.colorGrid', \{\}\)/, 'the picker asks the page for the grid');
  assert.match(sdk, /call\('ui\.colorGrid\.set', \{ colors: next \}\)/, 'the picker sends the whole list');
  assert.ok(!/fetch\(\s*['`]\/api\/me\/color-grid/.test(sdk.slice(0, sdk.indexOf('let pageGrid = null;'))), 'the SDK fetches the route only in the page host, never from inside a module');
  console.log('ok - the colour grid: ui.colorGrid and ui.colorGrid.set answered by the page and the page host');
}

// The person's Recent colours (plan-colour-picker.md, decision 27), the grid's way: the page answers ui.colorRecent and
// ui.colorRecent.set next to the grid's handlers, from one copy for the page, and checks a list (at most 8) before it sends it. The host
// pages' page host answers the same two by fetching the route itself. Nothing is kept in the browser any more.
{
  const rd = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  const mh = rd('public/module-host.js');
  assert.match(mh, /async 'ui\.colorRecent'\(\) \{[\s\S]{0,120}const r = await readColourRecent\(\);\s*return pageMode \? r : \{ colors: r\.colors, editable: false \};/, "module-host.js answers 'ui.colorRecent' from the page's copy, not editable in a sandboxed frame");
  assert.match(mh, /async 'ui\.colorRecent\.set'\(\{ colors \} = \{\}\) \{\s*if \(guestToken \|\| !pageMode\) throw [^\n]*\n\s*return writeColourRecent\(colors\);/, "module-host.js answers 'ui.colorRecent.set', refused from a sandboxed frame");
  assert.ok(mh.indexOf("async 'ui.colorRecent'()") > mh.indexOf("async 'ui.colorGrid.set'"), "Recent's handlers sit with the grid's");
  assert.match(mh, /api\('GET', '\/api\/me\/color-recent'\)/, 'the page reads the route');
  assert.match(mh, /api\('PUT', '\/api\/me\/color-recent', \{ colors: list \}\)/, 'the page sends only the checked list');
  const { cleanColourRecent } = new Function(`${slice('public/module-host.js', 'const COLOUR_GRID_MAX = 48;', '\n  return out;\n}')}\nconst COLOUR_RECENT_MAX = 8;\nconst cleanColourRecent = (list) => cleanColourGrid(list, COLOUR_RECENT_MAX);\nreturn { cleanColourRecent };`)();
  assert.match(mh, /const cleanColourRecent = \(list\) => cleanColourGrid\(list, COLOUR_RECENT_MAX\);/, 'Recent is checked by the grid\'s check with its own limit');
  assert.match(mh, /const COLOUR_RECENT_MAX = 8;/, 'Recent holds at most 8');
  const e = (color, opacity = 100) => ({ color, opacity });
  const eight = Array.from({ length: 8 }, (_, i) => e(`#0000${i.toString(16).padStart(2, '0')}`));
  assert.deepEqual(cleanColourRecent(eight), eight, '8 are kept');
  for (const bad of [null, [...eight, e('#ffffff')], [e('#D62828')], [e('#d62828', 101)], [e('#d62828'), e('#d62828')]]) {
    assert.equal(cleanColourRecent(bad), null, `refused: ${JSON.stringify(bad).slice(0, 60)}`);
  }
  const sdk = rd('public/sdk/host.js');
  assert.match(sdk, /method === 'ui\.colorRecent' \? pageRecentRead\(\)\s*: method === 'ui\.colorRecent\.set' \? pageRecentWrite\(params\)/, "the host pages' page host answers ui.colorRecent and ui.colorRecent.set");
  assert.match(sdk, /call\('ui\.colorRecent', \{\}\)/, 'the picker asks the page for Recent');
  assert.match(sdk, /call\('ui\.colorRecent\.set', \{ colors: next \}\)/, 'the picker sends the whole list');
  assert.ok(!/fetch\(\s*['`]\/api\/me\/color-recent/.test(sdk.slice(0, sdk.indexOf('let pageRecent = null;'))), 'the SDK fetches the route only in the page host, never from inside a module');
  assert.ok(!/app:colour:/.test(sdk), 'the SDK keeps no Recent in the browser (app:colour:<moduleId> is gone)');
  console.log('ok - Recent colours: ui.colorRecent and ui.colorRecent.set answered by the page and the page host');
}

// A module in the page torn down while it is still starting (issue #1091, items 6 and 8: "host.ui.editor needs a <dialog>
// element" on a reload of the demo space, "setting 'placeholder'" of null while placing or resizing): destroy() keeps the
// module's markup (its script, part way through starting, finds its elements by id when it carries on), stops only its
// sound and video, and a start still loading stops before it attaches anything or runs the script.
{
  const mh = fs.readFileSync(new URL('../public/module-host.js', import.meta.url), 'utf8');
  const destroy = mh.slice(mh.indexOf('    destroy() {\n      if (!pageMode) releaseLift();'), mh.indexOf('\n    },\n  };\n}', mh.indexOf('    destroy() {\n      if (!pageMode) releaseLift();')));
  assert.ok(destroy.length > 100, 'found the mount\'s destroy()');
  assert.ok(!/shadowRoot\?\.replaceChildren\(\)|shadowRoot\.innerHTML\s*=/.test(destroy), 'destroy() never empties a module\'s shadow root');
  assert.match(destroy, /destroyed = true;/, 'destroy() marks the mount torn down');
  assert.match(destroy, /querySelectorAll\('audio, video'\)[^\n]*media\.pause\(\)/, 'and stops its sound and video');
  const start = mh.slice(mh.indexOf('  async function startInPage() {'), mh.indexOf('\n  return {\n    send,'));
  assert.ok(start.indexOf('if (destroyed) return;') > -1 && start.indexOf('if (destroyed) return;') < start.indexOf('container.attachShadow('), 'a start still loading stops before it attaches anything');
  console.log('ok - a module torn down while starting keeps its markup and does not start late');
}

// A module that could not start (public/start-note.js): a refused old version starts again once, quietly, with the current one;
// anything else is a plain note with Try again, and Reload after a second failure, never the address or the status. One piece for
// the page's module areas, a sandboxed frame, a module's own page, a keyed page and a destination page.
{
  const note = fs.readFileSync(new URL('../public/start-note.js', import.meta.url), 'utf8');
  const mod = await import(`data:text/javascript,${encodeURIComponent(note.replace("import { word } from '/words.js';", "const word = (k) => k;"))}`);
  const { guardStart, startError, startCause, startNoteText } = mod;
  const run = async ({ outcomes, versionIn = '0.1.56' }) => {
    let version = versionIn;
    const asked = [];
    const shown = [];
    const g = guardStart({
      start: async () => { asked.push(version); const o = outcomes.shift(); if (o) throw o; },
      adopt: (v) => { if (!v || v === version) return false; version = v; return true; },
      show: (s) => shown.push(s),
    });
    return { g, asked, shown, version: () => version };
  };
  { // a stale version that heals: asked again once with the current version, and nothing shown
    const r = await run({ outcomes: [startError(404, '0.1.57')] });
    assert.equal(await r.g.run(), true);
    assert.deepEqual(r.asked, ['0.1.56', '0.1.57'], 'started again once with the current version');
    assert.deepEqual(r.shown.map((s) => s.kind), ['ok'], 'no message while it heals');
  }
  { // a stale version that cannot heal: one start again, then the note; a second failure adds Reload; Try again can still start it
    const r = await run({ outcomes: [startError(404, '0.1.57'), startError(404, '0.1.57')] });
    assert.equal(await r.g.run(), false);
    assert.deepEqual(r.asked, ['0.1.56', '0.1.57'], 'it did not loop');
    assert.deepEqual(r.shown.map((s) => [s.kind, Boolean(s.again)]), [['failed', false]]);
    r.shown.length = 0;
    r.asked.length = 0;
    await r.g.retry();
    assert.deepEqual(r.shown.map((s) => s.kind), ['trying', 'ok'], 'Try again says it is trying, then the note goes when it starts');
    assert.deepEqual(r.asked, ['0.1.57'], 'and asks with the version it holds');
  }
  { // other statuses: no start again, a note; the second failure says Reload; the sentence has no address and no status
    const r = await run({ outcomes: [startError(403), startError(500), new TypeError('Failed to fetch')] });
    await r.g.run();
    await r.g.retry();
    await r.g.retry();
    const failed = r.shown.filter((s) => s.kind === 'failed');
    assert.deepEqual(failed.map((s) => Boolean(s.again)), [false, true, true]);
    assert.equal(r.asked.length, 3, 'no hidden start again for a 403 or a 500');
    const texts = failed.map((s) => startNoteText({ name: 'Schedule', err: s.err, again: s.again }));
    assert.match(texts[0], /^Schedule could not start\. You may not have access to it here\.$/);
    assert.match(texts[1], /The server did not answer\. Try again in a moment\. Reload the page if this keeps happening\.$/);
    assert.match(texts[2], /Check your connection\./);
    for (const t of texts) assert.ok(!/\/m\/|https?:|\b(403|404|500)\b|part=|undefined/.test(t), `no address or status in "${t}"`);
  }
  { // a version that is the one in use is not a stale one; a server's own sentence is kept; a closed area draws nothing
    const r = await run({ outcomes: [startError(404, '0.1.56')] });
    await r.g.run();
    assert.deepEqual(r.asked, ['0.1.56'], 'the same version is not asked for again');
    assert.equal(startCause(Object.assign(new Error('That space is closed.'), { status: 403, serverSaid: true })), 'That space is closed.');
    const gone = [];
    const g = guardStart({ start: async () => { throw startError(500); }, show: (s) => gone.push(s), isGone: () => true });
    await g.run();
    assert.deepEqual(gone, [], 'nothing is drawn once the area is closed');
  }
  // The pieces are wired: every place that said "could not start: <message>" goes through the piece, none shows err.message or the address.
  const host = fs.readFileSync(new URL('../public/module-host.js', import.meta.url), 'utf8');
  assert.ok(!/could not start: \$\{err\.message\}/.test(host), 'module-host.js no longer prints the error');
  assert.match(host, /throw startError\(res\.status, res\.headers\.get\(STALE_HEADER\)\)/, 'a refused part carries its status and the current version');
  assert.ok(!/throw new Error\(`\$\{url\} \$\{res\.status\}`\)/.test(host), 'and not the address');
  assert.ok((host.match(/guardStart\(\{/g) || []).length === 2, 'a module in the page and a sandboxed frame both start through guardStart');
  assert.match(host, /method: 'HEAD'/, 'a sandboxed frame\'s file is asked for beside it, since its 404 cannot be read');
  for (const f of ['module.js', 'keyed.js', 'destination.js']) {
    const src = fs.readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');
    assert.match(src, /from '\/start-note\.js'/, `${f} uses the shared note`);
    assert.ok(!/could not start: \$\{err\.message\}/.test(src), `${f} does not print the error`);
  }
  console.log('ok - a module that could not start heals a stale version once, else says what to do with Try again and Reload');
}
