#!/usr/bin/env node
/*
 * check-stream-private.mjs -- a player's box is never on a private conversation's call (GitHub #2259): it watches no space
 * while they are in one, and draws them from presence, online and muted, saying nothing; in a space or an ordinary aside it
 * watches that call as before. The keyed page's script runs against a stand-in host and page; no server and no real call.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const code = fs.readFileSync(new URL('../src/stream-keyed.js', import.meta.url), 'utf8');
const asides = [{ id: 'hush', origin: 'keep', private: true }, { id: 'side', origin: 'keep', private: false }];
const at = (space) => ({ people: [{ key: 'mia', name: 'Mia', online: Boolean(space), space }], asides, activeSpace: 'keep', ownerOnline: true });

async function box(kind, startsAt) {
  const els = new Map();
  const make = () => ({ dataset: {}, hidden: false, style: { setProperty() {} }, classList: { toggle() {} }, attrs: {}, getAttribute() { return this.src; }, append() {}, prepend() {}, appendChild() {} });
  const watched = [];
  let heard = null;
  let moved = null;
  const host = {
    root: { getElementById: (id) => { if (!els.has(id)) els.set(id, make()); return els.get(id); } },
    ready: async () => ({ context: { subject: 'mia', query: { kind, debug: '1' } } }),
    settings: { get: async () => ({}), onChange() {} },
    images: { get: async (key, slot) => `blob:${slot}`, release() {} },
    presence: { get: async () => at(startsAt), onChange: (fn) => { moved = fn; } },
    media: { watch: async (key, o, handlers) => { watched.push(o.space); heard = handlers; return { follow: (space) => watched.push(space), stop() {} }; } },
  };
  vm.runInNewContext(code, { document: {}, window: { host }, setInterval() {}, setTimeout, console, Map, Boolean });
  const settle = () => new Promise((r) => setTimeout(r, 20));
  await settle();
  const off = { online: false, cameraOn: false, micOn: false, speaking: false, name: null };
  return {
    watched,
    els,
    async go(space) { moved(at(space)); heard.state(off); heard.connection({ connected: false, space: null }); await settle(); },
    on() { heard.state({ online: true, cameraOn: false, micOn: true, speaking: true, name: 'Mia' }); heard.connection({ connected: true }); },
  };
}

for (const [kind, overlay, picture] of [['player', 'blob:playerPrivate', 'blob:player'], ['character', 'blob:characterPrivate', 'blob:character']]) {
  const b = await box(kind, 'keep');
  assert.deepEqual(b.watched, ['keep'], `${kind}: in a space, its call`);
  b.on();
  assert.equal(b.els.get('overlay-talking').hidden, false, `${kind}: talking there`);
  await b.go('hush');
  assert.equal(b.watched.at(-1), null, `${kind}: in a private conversation, no call`);
  assert.deepEqual([b.els.get('box').dataset.state, b.els.get('base').src, b.els.get('overlay-private').src, b.els.get('overlay-private').hidden], ['image', picture, overlay, false], `${kind}: online, with the Private picture`);
  assert.deepEqual([b.els.get('overlay-muted').hidden, b.els.get('overlay-talking').hidden], [false, true], `${kind}: muted, never talking`);
  assert.equal(b.els.get('msg').hidden, true, `${kind}: with nothing to say`);
  await b.go('side');
  assert.equal(b.watched.at(-1), 'side', `${kind}: an ordinary aside's call is watched`);
  assert.equal((await box(kind, 'hush')).watched[0], null, `${kind}: nor when the page opens on one`);
}
console.log('check-stream-private: OK');
