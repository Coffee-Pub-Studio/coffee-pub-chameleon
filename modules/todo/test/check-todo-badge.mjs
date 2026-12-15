#!/usr/bin/env node
/*
 * check-todo-badge.mjs -- the Open badge and the tick boxes' names (issue #1365), run through the real page code (src/todo.js against a
 * stand-in host and a stand-in page) on To-do's own page, where the environment's own tasks and the viewer's spaces' tasks show together.
 * Covers: the Open badge counts the open tasks the list shows (the environment's own and the spaces'), not only the environment's own;
 * a space switched off in the toolbar's Filters drops out of the badge; the badge is gone when nothing open shows; every tick box is
 * named by its task ("Done: <title>"), not the bare "Done".
 * What this does NOT cover: how it looks (a real browser), or the Calendar panel (it shares the same count helper).
 * Usage: node modules/todo/test/check-todo-badge.mjs. Exits 1 on any failure.
 */
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const dir = path.join(root, 'modules/todo');
const code = fs.readFileSync(path.join(dir, 'src/todo.js'), 'utf8').replace('/*__LIB__*/', () => ['todo-lib.js', 'todo-lib-actions.js'].map((f) => fs.readFileSync(path.join(dir, 'src', f), 'utf8')).join('\n'));

const loose = () => new Proxy(function () {}, {
  get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : k === 'length' ? 0 : k === Symbol.iterator ? function* () {} : loose()),
  apply: () => loose(),
  construct: () => loose(),
  set: () => true,
});
const soft = (o) => new Proxy(o, { get: (t, k) => (k in t ? t[k] : loose()) });
function dom() {
  const els = new Map();
  return { getElementById: (id) => { if (!els.has(id)) els.set(id, soft({ id, value: '', checked: false, hidden: false, textContent: '', innerHTML: '', addEventListener() {}, setAttribute() {}, append() {}, querySelectorAll: () => [], querySelector: () => null })); return els.get(id); } };
}

const T = (id, title, done = false, createdAt = 1) => ({ id, title, notes: '', due: null, remind: false, done, doneAt: done ? 2 : null, createdAt, by: 'Mia', links: [] });

async function page({ own = [], spaces = {} } = {}) {
  const d = dom();
  const sets = [];
  const handlers = {};
  const spaceList = Object.keys(spaces).map((id) => ({ id, name: `Space ${id}`, write: true }));
  const real = {
    root: d,
    util: { esc: (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), ymd: (x) => x.toISOString().slice(0, 10), parseYmd: (s) => new Date(`${s}T00:00:00`), id: () => 'new', word: (k) => k, label: (k) => k, objectKey: (r) => `${r.module}:${r.kind}:${r.id}`, hour: () => '', parseWhen: () => ({}) },
    ready: async () => ({ context: { scope: 'environment', environment: { name: 'Env' } }, user: { name: 'Mia' } }),
    can: () => true,
    spaces: async () => spaceList,
    locale: () => ({ words: {} }),
    ui: soft({ viewSwitch: () => ({ set: (value, options) => { sets.push({ value, options }); } }) }),
    objects: { make: (kind, id) => ({ module: 'todo', kind, id }), kinds: async () => [], setLinks: async () => {}, onOpen: () => {}, resolve: async () => ({}) },
    actions: { list: async () => [], provide: () => {}, request: async () => ({}), fromLibrary: () => ({}) },
    space: () => null,
    phases: () => [],
    people: async () => [],
    events: { subscribe: () => {} },
    on: (name, fn) => { handlers[name] = fn; },
    storage: {
      list: async (prefix, o) => (o && o.scope === 'spaces'
        ? Object.entries(spaces).flatMap(([spaceId, list]) => list.map((t) => ({ key: `task:${t.id}`, value: JSON.parse(JSON.stringify(t)), version: 1, spaceId })))
        : own.map((t) => ({ key: `task:${t.id}`, value: JSON.parse(JSON.stringify(t)), version: 1 }))),
      set: async () => ({ version: 2 }),
    },
    cancelSchedule: async () => {},
    schedule: async () => {},
  };
  const host = new Proxy(real, { get: (t, k) => (k in t ? t[k] : loose()) });
  const sandbox = { host, document: { currentScript: { host }, createElement: () => soft({ value: '', textContent: '' }) }, window: {}, location: {}, setInterval: () => 0, MutationObserver: class { observe() {} }, ResizeObserver: class { observe() {} }, requestAnimationFrame: () => 0, matchMedia: () => ({ matches: false, addEventListener() {} }), clearInterval() {}, setTimeout: () => 0, clearTimeout() {}, console, Date, JSON, Math, Map, Set, Promise, Object, Array, String, Number, Error, RegExp, Intl, URL, CSS: { escape: (s) => s } };
  sandbox.window = sandbox;
  let died = null;
  Promise.resolve(vm.runInNewContext(code, sandbox, { filename: 'todo.js' })).catch((e) => { died = e; });
  const settle = async () => { for (let i = 0; i < 40; i++) await new Promise((r) => setImmediate(r)); };
  await settle();
  if (died) throw died;
  const badge = () => { const o = sets.at(-1).options.find((f) => f.id === 'open'); return o.count; };
  return { badge, html: () => d.getElementById('body').innerHTML, async toggleSpace(id, on) { handlers.toolbar({ id: 'spaces', value: id, on }); await settle(); }, sets };
}

let passed = 0; const fails = [];
async function test(name, fn) { try { await fn(); passed += 1; } catch (err) { fails.push(`${name}: ${err.stack.split('\n').slice(0, 4).join(' | ')}`); } }

await test('the Open badge counts the open tasks the list shows: the environment\'s own and the spaces\'', async () => {
  const p = await page({ own: [T('a', 'Own one'), T('b', 'Own two'), T('c', 'Own done', true)], spaces: { s1: [T('d', 'S1 one'), T('e', 'S1 two'), T('f', 'S1 done', true)], s2: [T('g', 'S2 one')] } });
  assert.equal(p.badge(), 5, 'two own and three in spaces');
  assert.ok(p.html().includes('S1 one') && p.html().includes('S2 one'), 'those tasks are in the list');
});

await test('a space switched off in the Filters drops out of the badge, and back in again', async () => {
  const p = await page({ own: [T('a', 'Own one')], spaces: { s1: [T('d', 'S1 one'), T('e', 'S1 two')], s2: [T('g', 'S2 one')] } });
  assert.equal(p.badge(), 4);
  await p.toggleSpace('s1', false);
  assert.equal(p.badge(), 2);
  assert.ok(!p.html().includes('S1 one'));
  await p.toggleSpace('s2', false);
  assert.equal(p.badge(), 1);
  await p.toggleSpace('s1', true);
  assert.equal(p.badge(), 3);
});

await test('with nothing open showing there is no count', async () => {
  const p = await page({ own: [T('a', 'Own done', true)], spaces: { s1: [T('d', 'S1 done', true)] } });
  assert.equal(p.badge(), undefined);
});

await test('every tick box is named by its task', async () => {
  const p = await page({ own: [T('a', 'Buy "tape" & glue'), T('c', 'Own done', true)], spaces: { s1: [T('d', 'S1 one')] } });
  const html = p.html();
  const labels = [...html.matchAll(/class="tick"[^>]*aria-label="([^"]*)"/g)].map((m) => m[1]);
  assert.ok(labels.includes('Done: Buy &quot;tape&quot; &amp; glue'), labels.join(' | '));
  assert.ok(labels.includes('Done: S1 one'));
  assert.ok(!labels.includes('Done'), 'no bare "Done"');
});

if (fails.length) { console.error(fails.join('\n')); console.error(`check-todo-badge: ${fails.length} failed, ${passed} passed`); process.exit(1); }
console.log(`check-todo-badge: OK (${passed} tests)`);
