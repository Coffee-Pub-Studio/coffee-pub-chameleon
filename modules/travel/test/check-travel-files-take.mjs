#!/usr/bin/env node
/*
 * check-travel-files-take.mjs -- a Vault file on the plan (documentation/plans/plan-vault-drop.md, steps 5 and 6): the plan's
 * takeFile (travel-lib-plan.js) with the SDK's real host.files.take (sliced out of public/sdk/host.js, on a fake pick, resolve
 * and link) and the editor's Add files merge (mergeFiles, travel-lib.js). A file dropped on a stay or a journey is linked to it
 * and kept; on a day, a stop or nothing it goes nowhere and says "Files go on a stay or a journey."; a removed or hidden file is
 * refused with the SDK's sentence; the files save and load; an object of another kind dropped on a day is left to the page's own
 * drop menu (read from travel.js: the file branch comes first and returns). Exits 1 on any failure.
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const read = (n) => fs.readFileSync(path.join(ROOT, 'modules/travel/src', n), 'utf8');
const sdkSrc = fs.readFileSync(path.join(ROOT, 'public/sdk/host.js'), 'utf8');
const slice = (a, b) => { const s = sdkSrc.indexOf(a); const e = sdkSrc.indexOf(b, s); assert.ok(s !== -1 && e !== -1, `public/sdk/host.js: ${a}`); return sdkSrc.slice(s, e); };
const sdk = new Function(`${slice('  function cleanRef(ref) {', "\n  // host.files.src, the SDK's half")}\n${slice('  function normalizeDragged(dragged) {', '\n  // The drop fill rules')}\nreturn { fileTake, isFileRef };`)();

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
const src = `${read('travel-lib.js')}\n${read('travel-lib-actions.js')}\n${read('travel-lib-object.js')}\n${read('travel-lib-plan.js')}`;
const lib = new Function('ymd', 'parseYmd', `${src}\nreturn { createPlan, mergeFiles, cleanItem, FILES_REFUSAL, MAX_FILES };`)(ymd, parseYmd);

const SPACE = 's1';
const file = (id) => ({ module: 'vault', kind: 'file', id, scope: 'space', space: SPACE });
const FILES = {
  pdf: { name: 'ticket.pdf', group: 'document', type: 'application/pdf', size: 3000 },
  pic: { name: 'room.jpg', group: 'image', type: 'image/jpeg', size: 9000 },
  gone: { state: 'removed' },
  secret: { state: 'hidden' },
};
const objectKey = (r) => [r.module, r.kind, r.id, r.scope, r.space || ''].join('|');

function rig(picked = []) {
  const store = new Map();
  const seen = { picks: [], resolves: [], links: [], toasts: [] };
  const take = sdk.fileTake({
    pick: async (o) => { seen.picks.push(o); return picked; },
    resolve: async (list) => { seen.resolves.push(list.map((p) => p.id)); return list.map((ref) => ({ ref, ...(FILES[ref.id] || { state: 'hidden' }) })); },
    link: async () => ({ links: 0 }),
  });
  const host = {
    user: { key: 'u1', name: 'Ann' },
    phases: () => [], space: () => null, phasesCover: async () => null,
    util: { id: (() => { let n = 0; return () => `id${++n}`; })(), objectKey, ymd, parseYmd, word: (k) => k, plain: (s) => s, localWhen: () => '', phaseTimeline: () => [], phaseWords: () => '' },
    storage: {
      get: async (key) => (store.has(key) ? { key, ...store.get(key) } : null),
      list: async (prefix) => [...store].filter(([k]) => k.startsWith(prefix)).map(([key, v]) => ({ key, ...v })),
      set: async (key, value, o = {}) => {
        const cur = store.get(key);
        if (o.version !== undefined && (cur ? cur.version : 0) !== o.version) throw Object.assign(new Error('stale'), { status: 409 });
        const version = (cur ? cur.version : 0) + 1;
        store.set(key, { value, version });
        return { key, value, version };
      },
      delete: async (key) => { store.delete(key); },
    },
    on: () => {},
    objects: { resolve: async () => [], search: async () => [], make: (kind, id) => ({ module: 'travel', kind, id, scope: 'space', space: SPACE }), setLinks: async () => {} },
    files: {
      take: (object, o) => take(object, o),
      link: async (from, ptrs) => { seen.links.push({ from: from.id, files: ptrs.map((p) => p.id) }); },
      unlink: async () => {},
    },
    ui: { toast: (text) => seen.toasts.push(text) },
    actions: { provide: () => {}, fromLibrary: () => ({}) },
  };
  return { host, seen, store };
}

let passed = 0;
const fails = [];
async function test(name, fn) { try { await fn(); passed += 1; } catch (err) { fails.push(`${name}: ${err.stack || err.message}`); } }
const rejects = async (p, message) => { let err = null; try { await p; } catch (e) { err = e; } assert.ok(err, 'it did not reject'); assert.equal(err.message, message); };

async function planWith() {
  const r = rig();
  const plan = lib.createPlan(r.host);
  await plan.load();
  await plan.saveTrip({ title: 'Lisbon', start: '2026-10-01', end: '2026-10-04' });
  const stay = await plan.addItem({ kind: 'stay', type: 'hotel', title: 'Hotel Avenida', date: '2026-10-01', checkOut: '2026-10-03' });
  const trip = await plan.addItem({ kind: 'journey', mode: 'train', title: 'Train to Porto', date: '2026-10-02' });
  const stop = await plan.addItem({ kind: 'stop', type: 'sight', title: 'Belem Tower', date: '2026-10-02' });
  return { ...r, plan, stay, trip, stop };
}
const filesOf = (plan, id) => (plan.list().find((i) => i.id === id).files || []).map((f) => f.id);

await test('a file dropped on a stay is linked to it and shows in its files', async () => {
  const { plan, stay, seen } = await planWith();
  await plan.takeFile(stay.id, { ref: file('pdf') });
  assert.deepEqual(filesOf(plan, stay.id), ['pdf']);
  assert.deepEqual(seen.links, [{ from: stay.id, files: ['pdf'] }], 'told to the host once');
  assert.equal(seen.picks.length, 0, 'a drop never opens the picker');
});

await test('a file dropped on a journey is linked to it, a picture as a file like any other', async () => {
  const { plan, trip } = await planWith();
  await plan.takeFile(trip.id, { ref: file('pic') });
  await plan.takeFile(trip.id, { ref: file('pdf') });
  assert.deepEqual(filesOf(plan, trip.id), ['pic', 'pdf']);
});

await test('the same file dropped twice is kept once and told once', async () => {
  const { plan, stay, seen } = await planWith();
  await plan.takeFile(stay.id, { ref: file('pdf') });
  await plan.takeFile(stay.id, { ref: file('pdf') });
  assert.deepEqual(filesOf(plan, stay.id), ['pdf']);
  assert.equal(seen.links.length, 1);
});

await test('a file dropped on a bare day, a line or a stop goes nowhere and says why; nothing is resolved, kept or linked', async () => {
  const { plan, stop, stay, seen, store } = await planWith();
  const before = JSON.stringify([...store]);
  for (const id of [null, undefined, '', stop.id, 'nope']) await rejects(plan.takeFile(id, { ref: file('pdf') }), 'Files go on a stay or a journey.');
  assert.equal(lib.FILES_REFUSAL, 'Files go on a stay or a journey.');
  assert.equal(seen.resolves.length, 0);
  assert.equal(seen.links.length, 0);
  assert.equal(JSON.stringify([...store]), before);
  assert.deepEqual(filesOf(plan, stay.id), []);
});

await test('a removed or hidden file is refused with the sentence and not kept', async () => {
  const { plan, stay, seen } = await planWith();
  await rejects(plan.takeFile(stay.id, { ref: file('gone') }), 'File removed.');
  await rejects(plan.takeFile(stay.id, { ref: file('secret') }), 'Not available to you.');
  await rejects(plan.takeFile(stay.id, { ref: { module: 'todo', kind: 'task', id: 't1', scope: 'space', space: SPACE } }), 'That is not a file.');
  assert.deepEqual(filesOf(plan, stay.id), []);
  assert.equal(seen.links.length, 0);
});

await test('a stay or a journey holds at most MAX_FILES files, and says so', async () => {
  const { plan, stay } = await planWith();
  const many = Array.from({ length: lib.MAX_FILES }, (_, i) => file(`f${i}`));
  await plan.updateItem(stay.id, { files: many });
  await rejects(plan.takeFile(stay.id, { ref: file('pdf') }), `A stay can have up to ${lib.MAX_FILES} files.`);
  assert.equal(filesOf(plan, stay.id).length, lib.MAX_FILES);
});

await test('the files save and load: a new plan reading the same storage sees them, and take is used by the Add files button the same way', async () => {
  const { plan, stay, host } = await planWith();
  await plan.takeFile(stay.id, { ref: file('pdf') });
  const again = lib.createPlan(host);
  await again.load();
  assert.deepEqual(filesOf(again, stay.id), ['pdf']);
  // The editor's Add files: take with nothing dropped, many, merged into the editor's list.
  const r = rig([file('pic'), file('pdf'), file('pic')]);
  const taken = await r.host.files.take(null, { multiple: true });
  assert.deepEqual(r.seen.picks, [{ multiple: true }]);
  const merged = lib.mergeFiles([file('pdf')], taken.map((t) => t.pointer));
  assert.deepEqual(merged.map((f) => f.id), ['pdf', 'pic']);
  assert.equal(lib.mergeFiles(Array.from({ length: lib.MAX_FILES }, (_, i) => file(`f${i}`)), [file('pdf')]).length, lib.MAX_FILES);
  await rejects(rig([file('gone')]).host.files.take(null, { multiple: true }), 'File removed.');
});

await test('the page: a file branch before the drop menu, other objects on a day still go through it; Add files uses take', async () => {
  const page = read('travel.js');
  const drop = page.slice(page.indexOf('drop: (ref, pt, dragged) => {'), page.indexOf('const chosen = await host.objects.dropMenu'));
  const at = (re) => drop.search(re);
  assert.ok(at(/isFileDrag\(ref\)\) \{ attempt\(async \(\) => \{ await plan\.takeFile\(/) !== -1 && at(/isFileDrag\(ref\)/) < at(/const own = \[/), 'the file branch comes before the drop menu offers');
  assert.match(drop, /isFileDrag\(ref\)\) \{[^\n]*return; \}/, 'and returns');
  assert.match(page, /isFileDrag = \(ref\) => Boolean\(ref\) && \(host\.files\.isFile\(ref\)/);
  assert.match(page, /host\.files\.take\(null, \{ multiple: true \}\)/);
  assert.doesNotMatch(page, /host\.files\.pick\(/);
  assert.match(page, /host\.objects\.dropMenu\(dragged, pt,/);
});

if (fails.length) { for (const f of fails) console.error(`check-travel-files-take: ${f}`); process.exit(1); }
console.log(`check-travel-files-take: OK (${passed} cases)`);
