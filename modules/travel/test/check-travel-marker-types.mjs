#!/usr/bin/env node
/*
 * check-travel-marker-types.mjs -- "Built in" goes (plan-itinerary-phases-markers.md, step 1, decision 3). The manifest's `markers`
 * setting has no fixed rows and its default is the seven types people add; the page carries no automatic markers and draws none;
 * the page's reading of the setting (useMarkerTypes and markerType, run here out of travel.js) keeps a saved empty list empty,
 * shows a stored list that still holds the old ids as ordinary types, and reads an object of a type no longer listed as its id
 * with a grey clock. Exits 1 on any failure.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (n) => fs.readFileSync(path.join(ROOT, 'modules', 'travel', n), 'utf8');
const OLD = ['planning-start', 'planning-end', 'trip-start', 'trip-end'];
const SEVEN = ['free-time', 'rest', 'buffer', 'meet-up', 'leave-by', 'travel-day', 'free-day'];

let n = 0;
const failures = [];
const test = (name, fn) => { try { fn(); n += 1; } catch (err) { failures.push(`${name}: ${err.message}`); } };

const manifest = JSON.parse(read('module.json'));
const setting = (manifest.settings || []).find((s) => s && s.key === 'markers');
const js = read('src/travel.js');

test('the markers setting has no fixed rows, and its default is the seven types people add', () => {
  assert.ok(setting, 'the setting is there');
  assert.equal(setting.type, 'list');
  assert.equal('fixed' in setting, false, 'no fixed rows');
  assert.deepEqual(setting.default.map((t) => t.id), SEVEN);
  for (const t of setting.default) assert.match(t.color, /^#[0-9a-f]{6}$/i, `${t.id} has a colour`);
  assert.doesNotMatch(setting.help, /automatic|built in/i, 'the help no longer speaks of automatic ones');
});

test('the page carries the same seven as its fallback and nothing automatic', () => {
  const list = js.slice(js.indexOf('const DEFAULT_MARKER_TYPES = ['), js.indexOf('];', js.indexOf('const DEFAULT_MARKER_TYPES = [')));
  assert.deepEqual([...list.matchAll(/id: '([a-z-]+)'/g)].map((m) => m[1]), SEVEN, 'the code\'s list matches the manifest');
  for (const id of OLD) assert.ok(!list.includes(id), `${id} is not in the code's list`);
  assert.ok(!/\bAUTOMATIC\b|function buildMarker|function timelineMarkers|state\.bounds/.test(js), 'no automatic markers, no drawing of them');
  assert.ok(!/buildMarker\('(planning|trip)-/.test(js));
  assert.ok(!read('src/travel-lib-cards.css').includes('.timeline.ends'), 'their stylesheet is gone');
});

// useMarkerTypes, blockTypes and markerType, run as the page has them.
const start = js.indexOf('  const DEFAULT_MARKER_TYPES = [');
const end = js.indexOf('  // A marker\'s one colour');
const page = new Function('state', `${js.slice(start, end)}\nreturn { useMarkerTypes, blockTypes, markerType };`);
const state = { markerTypes: [] };
const { useMarkerTypes, blockTypes, markerType } = page(state);

test('a list never saved is the seven; a saved empty list offers none', () => {
  useMarkerTypes({});
  assert.deepEqual(blockTypes().map((t) => t.id), SEVEN, 'nothing saved: the defaults');
  useMarkerTypes(null);
  assert.deepEqual(blockTypes().map((t) => t.id), SEVEN, 'the settings could not be read: the defaults');
  useMarkerTypes({ markers: [] });
  assert.deepEqual(blockTypes(), [], 'a saved empty list: no types');
});

test('a stored list that still holds the old ids shows them as ordinary types', () => {
  useMarkerTypes({ markers: [{ id: 'trip-start', label: 'Trip starts', icon: 'plane-departure', color: '#22c55e' }, { id: 'rest', label: 'Rest', icon: 'moon', color: '#6366f1' }] });
  assert.deepEqual(blockTypes().map((t) => t.id), ['trip-start', 'rest'], 'offered in the menus like any type');
  assert.equal(markerType('trip-start').label, 'Trip starts');
});

test('an object of a type no longer listed reads as its id with a grey clock', () => {
  useMarkerTypes({ markers: [{ id: 'rest', label: 'Rest', icon: 'moon', color: '#6366f1' }] });
  assert.deepEqual(markerType('planning-end'), { id: 'planning-end', label: 'planning-end', icon: 'clock', color: '#888888' });
  assert.deepEqual(markerType('free-day'), { id: 'free-day', label: 'free-day', icon: 'clock', color: '#888888' }, 'a default type deleted from a saved list is not brought back by the code');
});

if (failures.length) { console.error(`check-travel-marker-types: ${failures.length} failed\n  ${failures.join('\n  ')}`); process.exit(1); }
console.log(`check-travel-marker-types: OK (${n} checks)`);
