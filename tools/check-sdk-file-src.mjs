#!/usr/bin/env node
/*
 * check-sdk-file-src.mjs -- host.files.src (documentation/plans/plan-vault-picture-address.md, step 2): a picture of the Vault
 * that a module links, fetched by the host with the person's session and handed to the module as a blob: address.
 *
 *   1. The host's half (fileSrcLoader in public/module-host.js), sliced out and run on a fake resolve, kinds and fetch:
 *      - refused before any resolve: a pointer that is not a file, a file of another space, a mount that is not in a space;
 *      - refused before any fetch: a module not approved for files, the states removed, missing and hidden (as err.state),
 *        a file the module does not link, a file that is not a picture;
 *      - `thumb` asks the thumbnail route only when the summary says hasThumb, else the whole picture; no thumb, the whole;
 *      - resolves asked together go as one batch (50 at most each);
 *      - never more than four fetches at once, and every one of twenty pictures arrives;
 *      - one 429 waited out by its Retry-After, a second one rejects with 429 and err.retryAfter;
 *      - a body whose type is not a picture's, or (the whole picture) not the file's stored type, is refused.
 *   2. The SDK's half (fileSrcCache in public/sdk/host.js), sliced out and run on a fake call, clock and blob addresses:
 *      - asked twice, or at once, it calls the host once; thumb and whole are kept apart;
 *      - at most `most` pictures and `bytes` bytes, the oldest let go first and revoked; ten minutes each;
 *      - 'library' removed and visibility drop the file at once (revoked), thumb drops only its small picture, renamed
 *        drops nothing; a call on its way when the file changes asks again rather than keep what came before.
 *   3. The wiring, read from the files: the handler, the SDK call, the drop on 'library', err.state across the frame.
 * Usage: node tools/check-sdk-file-src.mjs. Exits 1 on any failure, one line each.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const hostSrc = read('public/module-host.js');
const sdkSrc = read('public/sdk/host.js');

function slice(src, file, startMark, endMark) {
  const start = src.indexOf(startMark);
  const end = src.indexOf(endMark, start);
  if (start === -1 || end === -1) {
    console.error(`check-sdk-file-src: could not find "${startMark}" ... "${endMark.trim()}" in ${file}`);
    process.exit(1);
  }
  return src.slice(start, end);
}

// A pattern the file must hold; the failure names it, never dumps the file.
const has = (src, re, what) => assert.ok(re.test(src), `missing: ${what}`);
let passed = 0;
const fails = [];
async function test(name, fn) {
  try { await fn(); passed += 1; } catch (err) { fails.push(`${name}: ${err.message}`); }
}

// ---- 1. The host's half ---------------------------------------------------------------------------------------------
const loaderCode = [
  slice(hostSrc, 'public/module-host.js', 'const REF_SHAPE = ', '// A pointer that passed REF_SHAPE'),
  slice(hostSrc, 'public/module-host.js', 'const cleanPointer = ', '\n// host.files.src, the host'),
  slice(hostSrc, 'public/module-host.js', 'const FILE_SRC_TYPES', '\n// What host.chat.attach takes').replace('export function', 'function'),
].join('\n');
const fileSrcLoader = new Function(`${loaderCode}\nreturn fileSrcLoader;`)();

const SPACE = 'sp1';
const pointer = (id, space = SPACE) => ({ module: 'vault', kind: 'file', id, scope: 'space', space });
const summary = (id, o = {}) => ({ ref: pointer(id), title: `${id}.jpg`, group: 'image', type: 'image/jpeg', size: 10, linked: true, ...o });
const response = (status, type = 'image/jpeg', headers = {}) => {
  const h = { 'Content-Type': type, ...headers };
  return { status, ok: status >= 200 && status < 300, headers: { get: (k) => h[Object.keys(h).find((x) => x.toLowerCase() === k.toLowerCase())] ?? null }, blob: async () => new Blob([new Uint8Array(8)], { type }) };
};

// A loader on fakes. `answer(ref)` is the server's resolve answer for one pointer; `fetchAt(url)` its bytes route.
function rig({ answer = (r) => summary(r.id), approved = true, fetchAt = () => response(200), spaceId = SPACE } = {}) {
  const seen = { resolves: [], kinds: 0, fetches: [], waits: [], inFlight: 0, most: 0 };
  const load = fileSrcLoader({
    moduleId: 'docs',
    spaceId,
    resolve: async (refs) => { seen.resolves.push(refs.map((r) => r.id)); return refs.map(answer); },
    kinds: async () => { seen.kinds += 1; return approved ? [{ module: 'vault', kind: 'file' }] : [{ module: 'todo', kind: 'task' }]; },
    fetchFile: async (url) => {
      seen.fetches.push(url);
      seen.inFlight += 1;
      seen.most = Math.max(seen.most, seen.inFlight);
      try { return await fetchAt(url); } finally { seen.inFlight -= 1; }
    },
    word: (w) => w,
    wait: async (ms) => { seen.waits.push(ms); },
    later: (fn, ms) => setTimeout(fn, ms),
  });
  return { load, seen };
}
const rejects = async (p, status, test) => {
  let err = null;
  try { await p; } catch (e) { err = e; }
  assert.ok(err, 'it did not reject');
  assert.equal(err.status, status, `status ${err.status} (${err.message}), wanted ${status}`);
  if (test) test(err);
  return err;
};

await test('a pointer that is not a file is refused before anything is asked', async () => {
  const { load, seen } = rig();
  for (const bad of [null, 'x', { ...pointer('a'), kind: 'task' }, { ...pointer('a'), scope: 'environment' }, { ...pointer('a'), id: '../x' }]) {
    await rejects(load(bad, false), 400, (e) => assert.equal(e.message, 'That is not a file.'));
  }
  assert.equal(seen.resolves.length + seen.fetches.length, 0);
});

await test('another space is refused before anything is asked', async () => {
  const { load, seen } = rig();
  await rejects(load(pointer('a', 'other'), false), 403, (e) => assert.equal(e.message, 'That file is not in this space.'));
  const off = rig({ spaceId: null });
  await rejects(off.load(pointer('a'), false), 403);
  assert.equal(seen.resolves.length + seen.fetches.length + off.seen.resolves.length, 0);
});

await test('a module not approved for files is refused before any fetch', async () => {
  const { load, seen } = rig({ approved: false, answer: (r) => ({ ref: r, error: 'that module has not been approved to link to those objects', status: 403, state: 'hidden' }) });
  await rejects(load(pointer('a'), false), 403, (e) => assert.equal(e.message, 'This module may not open files.'));
  assert.equal(seen.fetches.length, 0);
  assert.equal(seen.kinds, 1);
});

await test('removed, missing and hidden are passed on as err.state, before any fetch', async () => {
  const cases = [
    [(r) => ({ ref: r, error: 'that file is no longer there', status: 404, state: 'gone' }), 'removed'],
    [(r) => summary(r.id, { missing: true }), 'missing'],
    [(r) => ({ ref: r, error: 'that file is not shared with you', status: 403, state: 'hidden' }), 'hidden'],
  ];
  for (const [answer, state] of cases) {
    const { load, seen } = rig({ answer });
    await rejects(load(pointer('a'), true), 404, (e) => assert.equal(e.state, state));
    assert.equal(seen.fetches.length, 0, `${state}: fetched`);
  }
});

await test('a file the module does not link is refused before any fetch', async () => {
  const { load, seen } = rig({ answer: (r) => summary(r.id, { linked: undefined }) });
  await rejects(load(pointer('a'), false), 403, (e) => assert.equal(e.message, 'Link the file first.'));
  assert.equal(seen.fetches.length, 0);
});

await test('a file that is not a picture is refused before any fetch', async () => {
  for (const o of [{ group: 'document', type: 'application/pdf' }, { group: 'video', type: 'video/mp4' }, { group: 'image', type: 'image/svg+xml' }]) {
    const { load, seen } = rig({ answer: (r) => summary(r.id, o) });
    await rejects(load(pointer('a'), false), 415, (e) => assert.equal(e.message, 'That file is not a picture.'));
    assert.equal(seen.fetches.length, 0);
  }
});

await test('thumb asks for the small picture only when there is one', async () => {
  const { load, seen } = rig({ answer: (r) => summary(r.id, r.id === 'small' ? { hasThumb: true } : {}), fetchAt: (url) => response(200, url.includes('/thumb') ? 'image/webp' : 'image/jpeg') });
  const a = await load(pointer('small'), true);
  await load(pointer('none'), true);
  await load(pointer('small'), false);
  assert.deepEqual(seen.fetches, [
    `/api/modules/vault/library/small/thumb?space=${SPACE}`,
    `/api/modules/vault/library/none/content?space=${SPACE}`,
    `/api/modules/vault/library/small/content?space=${SPACE}`,
  ]);
  assert.ok(a instanceof Blob && a.type === 'image/webp', 'the small picture came back as a Blob of its type');
});

await test('resolves asked together go as one batch, 50 at most', async () => {
  const { load, seen } = rig();
  await Promise.all(Array.from({ length: 60 }, (_, i) => load(pointer(`f${i}`), false)));
  assert.deepEqual(seen.resolves.map((b) => b.length), [50, 10]);
});

await test('never more than four fetches at once, and all twenty arrive', async () => {
  const gates = [];
  const { load, seen } = rig({ fetchAt: () => new Promise((go) => gates.push(() => go(response(200)))) });
  const all = Promise.all(Array.from({ length: 20 }, (_, i) => load(pointer(`p${i}`), false)));
  for (let rounds = 0; rounds < 200 && seen.fetches.length < 20; rounds += 1) {
    await new Promise((r) => setTimeout(r, 2));
    assert.ok(seen.inFlight <= 4, `${seen.inFlight} at once`);
    const go = gates.shift();
    if (go) go();
  }
  while (gates.length) gates.shift()();
  const got = await all;
  assert.equal(got.length, 20);
  assert.equal(seen.fetches.length, 20);
  assert.equal(seen.most, 4, `at most ${seen.most} at once, wanted exactly four`);
});

await test('one 429 is waited out by its Retry-After; a second rejects with retryAfter', async () => {
  let n = 0;
  const once = rig({ fetchAt: () => (n++ === 0 ? response(429, 'application/json', { 'Retry-After': '3' }) : response(200)) });
  assert.ok((await once.load(pointer('a'), false)) instanceof Blob);
  assert.deepEqual(once.seen.waits, [3000]);
  assert.equal(once.seen.fetches.length, 2);
  const twice = rig({ fetchAt: () => response(429, 'application/json', { 'Retry-After': '2' }) });
  await rejects(twice.load(pointer('a'), false), 429, (e) => assert.equal(e.retryAfter, 2));
  assert.equal(twice.seen.fetches.length, 2, 'it tried more than once more');
});

await test('a body whose type is not the picture\'s is refused', async () => {
  for (const [type, thumb, ok] of [['text/html', false, false], ['image/svg+xml', true, false], ['image/png', false, false], ['application/octet-stream', false, false], ['image/jpeg', false, true], ['image/webp', true, true]]) {
    const { load } = rig({ answer: (r) => summary(r.id, { hasThumb: true }), fetchAt: () => response(200, type) });
    if (ok) assert.ok((await load(pointer('a'), thumb)) instanceof Blob, `${type} was refused`);
    else await rejects(load(pointer('a'), thumb), 415);
  }
});

await test('a bytes route that answers 404 after the resolve asks again which state', async () => {
  let asked = 0;
  const { load } = rig({ answer: (r) => (asked++ === 0 ? summary(r.id) : { ref: r, error: 'that file is not shared with you', status: 403, state: 'hidden' }), fetchAt: () => response(404, 'application/json') });
  await rejects(load(pointer('a'), false), 404, (e) => assert.equal(e.state, 'hidden'));
});

// ---- 2. The SDK's half ----------------------------------------------------------------------------------------------
const cacheCode = [
  slice(sdkSrc, 'public/sdk/host.js', '  function cleanRef(ref) {', '\n  // What a drag carries'),
].join('\n');
const fileSrcCache = new Function(`${cacheCode}\nreturn fileSrcCache;`)();

function sdkRig(o = {}) {
  let t = 0;
  let made = 0;
  const live = new Set();
  const revoked = [];
  const calls = [];
  const gates = [];
  const cache = fileSrcCache({
    call: async (method, params) => {
      calls.push({ method, ...params });
      if (o.hold) await new Promise((go) => gates.push(go));
      return new Blob([new Uint8Array(o.size || 10)], { type: 'image/jpeg' });
    },
    urls: { createObjectURL: () => { made += 1; const u = `blob:x/${made}`; live.add(u); return u; }, revokeObjectURL: (u) => { live.delete(u); revoked.push(u); } },
    now: () => t,
    later: () => 0,
    ...(o.most ? { most: o.most } : {}),
    ...(o.bytes ? { bytes: o.bytes } : {}),
  });
  return { cache, calls, live, revoked, gates, tick: (ms) => { t += ms; } };
}
const ev = (op, id) => ({ op, id, module: 'vault', spaceId: SPACE });

await test('the SDK refuses a pointer that is not a file without asking the host', async () => {
  const { cache, calls } = sdkRig();
  await rejects(cache.src({ ...pointer('a'), scope: 'environment' }), 400);
  await rejects(cache.src(null), 400);
  assert.equal(calls.length, 0);
});

await test('asked twice, or at once, it asks the host once; thumb and whole apart', async () => {
  const { cache, calls } = sdkRig();
  const [a, b] = await Promise.all([cache.src(pointer('a')), cache.src(pointer('a'))]);
  const c = await cache.src(pointer('a'));
  const d = await cache.src(pointer('a'), { thumb: true });
  assert.equal(a, b);
  assert.equal(a, c);
  assert.notEqual(a, d);
  assert.deepEqual(calls.map((x) => [x.method, x.ref.id, x.thumb]), [['files.src', 'a', false], ['files.src', 'a', true]]);
  assert.ok(/^blob:/.test(a));
});

await test('at most `most` pictures and `bytes` bytes; the oldest goes first and is revoked', async () => {
  const { cache, live, revoked } = sdkRig({ most: 3 });
  const urls = [];
  for (const id of ['a', 'b', 'c', 'd']) urls.push(await cache.src(pointer(id)));
  assert.deepEqual(revoked, [urls[0]]);
  assert.equal(live.size, 3);
  assert.equal(cache.size().pictures, 3);
  const big = sdkRig({ bytes: 25, size: 10 });
  for (const id of ['a', 'b', 'c']) await big.cache.src(pointer(id));
  assert.equal(big.cache.size().pictures, 2);
  assert.equal(big.revoked.length, 1);
  // The defaults the plans set (plan-vault-picture-address.md; the count, plan-object-links-limit.md): 300 pictures, 150 MB, ten minutes.
  has(sdkSrc, /const FILE_SRC_MOST = 300;/, 'the SDK keeps at most 300 pictures');
  has(sdkSrc, /const FILE_SRC_BYTES = 150 \* 1024 \* 1024;/, 'the SDK keeps at most 150 MB');
  has(sdkSrc, /const FILE_SRC_TTL = 10 \* 60 \* 1000;/, 'the SDK keeps a picture ten minutes');
});

await test('a picture is kept ten minutes at most', async () => {
  const { cache, calls, revoked, tick } = sdkRig();
  const a = await cache.src(pointer('a'));
  tick(9 * 60 * 1000);
  assert.equal(await cache.src(pointer('a')), a);
  tick(60 * 1000);
  const b = await cache.src(pointer('a'));
  assert.notEqual(a, b);
  assert.deepEqual(revoked, [a]);
  assert.equal(calls.length, 2);
});

await test('library removed and visibility drop the file; thumb drops its small picture; renamed nothing', async () => {
  for (const op of ['removed', 'visibility']) {
    const { cache, calls, revoked } = sdkRig();
    const whole = await cache.src(pointer('a'));
    const small = await cache.src(pointer('a'), { thumb: true });
    const other = await cache.src(pointer('b'));
    cache.heard(ev(op, 'a'));
    assert.deepEqual(revoked.sort(), [whole, small].sort(), `${op}: revoked ${revoked}`);
    assert.equal(await cache.src(pointer('b')), other);
    await cache.src(pointer('a'));
    assert.equal(calls.length, 4, `${op}: the next draw did not ask again`);
  }
  const { cache, revoked } = sdkRig();
  const whole = await cache.src(pointer('a'));
  const small = await cache.src(pointer('a'), { thumb: true });
  cache.heard(ev('thumb', 'a'));
  assert.deepEqual(revoked, [small]);
  cache.heard(ev('renamed', 'a'));
  cache.heard(ev('removed', 'a-other'));
  cache.heard({ ...ev('removed', 'a'), spaceId: 'elsewhere' });
  assert.equal(await cache.src(pointer('a')), whole);
});

await test('a call on its way when the file changes asks again', async () => {
  const { cache, calls, gates } = sdkRig({ hold: true });
  const p = cache.src(pointer('a'));
  await new Promise((r) => setTimeout(r, 0));
  cache.heard(ev('visibility', 'a'));
  gates.shift()();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(calls.length, 2, 'it kept what was fetched before the change');
  gates.shift()();
  assert.ok(/^blob:/.test(await p));
});

// ---- 3. The wiring --------------------------------------------------------------------------------------------------
await test('the handler, the SDK call, the drop on library and err.state across the frame are wired', async () => {
  has(hostSrc, /async 'files\.src'\(\{ ref, thumb \}\) \{\s*return fileSrc\(ref, thumb === true\);/, 'the files.src handler');
  has(hostSrc, /const fileSrc = fileSrcLoader\(\{[\s\S]{0,200}spaceId: scope === 'space' \? spaceId : null,[\s\S]{0,200}resolve: \(refs\) => handlers\['objects\.resolve'\]\(\{ refs \}\)/, 'the mount makes one loader on its own space and resolve');
  has(hostSrc, /fetchFile: \(at\) => fetch\(at, \{ credentials: 'same-origin' \}\)/, 'the bytes are fetched with the session, no other header');
  has(hostSrc, /ref: err\.ref, state: err\.state \} \}\);/, 'the frame reply carries err.state');
  has(sdkSrc, /src: \(pointer, o\) => fileSrc\.src\(pointer, o\),/, 'host.files.src');
  has(sdkSrc, /if \(event === 'library'\) fileSrc\.heard\(data\);/, 'the SDK drops pictures on library');
  has(sdkSrc, /if \(\['removed', 'missing', 'hidden'\]\.includes\(m\.error\.state\)\) err\.state = m\.error\.state;/, 'the frame SDK keeps err.state');
  // Nothing in either half writes to the console (a picture's name or bytes are never logged).
  for (const code of [loaderCode, cacheCode]) assert.ok(!/console\./.test(code), 'a half writes to the console');
});

for (const f of fails) console.error(`check-sdk-file-src: ${f}`);
console.log(`check-sdk-file-src: ${passed} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
