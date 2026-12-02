#!/usr/bin/env node
/*
 * check-travel-phases.mjs -- phases as chapters on the Itinerary (plan-itinerary-phases-markers.md, step 2) and markers by their
 * job (step 3). travel-lib-phases.js run on its own with the real phase rule (public/phases.js): which phases are drawn for the shown
 * days and what their caps say. Then the page's wiring read from travel.js, travel.html and the stylesheet: caps before what hangs
 * on the line, the rail hidden from a screen reader and never a coloured edge, the old full-width phase pills gone, a day row lighter
 * than a booking in its own colour. The look itself is checked by eye in a browser, not here. Exits 1 on any failure.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (n) => fs.readFileSync(path.join(ROOT, 'modules', 'travel', 'src', n), 'utf8');
const parseYmd = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
const lib = new Function('parseYmd', `${read('travel-lib-phases.js')}\nreturn { shownBands, capWords };`)(parseYmd);
const Phases = new Function('module', fs.readFileSync(path.join(ROOT, 'public', 'phases.js'), 'utf8') + '\nreturn module.exports;')({ exports: {} });

let n = 0;
const failures = [];
const test = (name, fn) => { try { fn(); n += 1; } catch (err) { failures.push(`${name}: ${err.message}`); } };
const daysFrom = (start, count) => Array.from({ length: count }, (_, i) => { const d = parseYmd(start); d.setDate(d.getDate() + i); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });

// The Travel template's phases, dated as the screenshot seed does: Planning, Booking and Buffer before the shown days, Pre-trip
// across the first of them, Trip (main) Oct 25 to Nov 3, Post-trip open from Nov 4.
const phases = [
  { id: 'planning', label: 'Planning', icon: 'clipboard-list' }, { id: 'booking', label: 'Booking', icon: 'ticket' },
  { id: 'buffer', label: 'Buffer', icon: 'hourglass-half' }, { id: 'pretrip', label: 'Pre-trip', icon: 'suitcase-rolling' },
  { id: 'trip', label: 'Trip', icon: 'plane', main: true }, { id: 'posttrip', label: 'Post-trip', icon: 'camera' },
];
const dates = { planning: { start: '2026-09-15' }, booking: { start: '2026-09-24' }, buffer: { start: '2026-10-04' }, pretrip: { start: '2026-10-13' }, trip: { start: '2026-10-25', end: '2026-11-03' }, posttrip: { start: '2026-11-04' } };
const bands = Phases.timelineOf(phases, dates, { today: '2026-10-15' });
const days = daysFrom('2026-10-21', 16); // Oct 21 .. Nov 5

test('only the phases with a shown day are drawn, in order', () => {
  assert.deepEqual(lib.shownBands(days, bands).map((b) => b.id), ['pretrip', 'trip', 'posttrip']);
  assert.deepEqual(lib.shownBands(daysFrom('2026-10-26', 3), bands).map((b) => b.id), ['trip'], 'a phase that covers every shown day');
  assert.deepEqual(lib.shownBands([], bands), [], 'no days, no phases');
  assert.deepEqual(lib.shownBands(days, []), [], 'no phases');
  assert.deepEqual(lib.shownBands(days, Phases.timelineOf(phases, {}, {})), [], 'phases with no dates draw nothing');
  const gap = [{ id: 'a', label: 'A', dated: true, start: '2026-10-01', end: '2026-10-03' }, { id: 'b', label: 'B', dated: true, start: '2026-10-08', end: null }];
  assert.deepEqual(lib.shownBands(daysFrom('2026-10-04', 3), gap).map((b) => b.id), [], 'days in a gap between two phases belong to neither');
  assert.deepEqual(lib.shownBands(daysFrom('2026-10-03', 6), gap).map((b) => b.id), ['a', 'b']);
});

test('a top cap says the phase, its real start and how many of its days are shown; a bottom cap says it ends', () => {
  const [pre, trip, post] = lib.shownBands(days, bands);
  const short = (d) => parseYmd(d).toLocaleDateString([], { month: 'short', day: 'numeric' });
  assert.deepEqual(lib.capWords(trip, 'begin', days), { title: 'Trip begins', meta: [short('2026-10-25'), '10 days'], label: `Trip begins, ${short('2026-10-25')}, 10 days` });
  assert.deepEqual(lib.capWords(pre, 'begin', days).meta, [short('2026-10-13'), '4 days'], 'a phase begun before the first shown day says its real start and counts the shown days');
  assert.deepEqual(lib.capWords(post, 'begin', days).meta, [short('2026-11-04')], 'an open-ended phase has no length');
  assert.deepEqual(lib.capWords(trip, 'end', days), { title: 'Trip ends', meta: [], label: 'Trip ends' });
  assert.deepEqual(lib.capWords(trip, 'end', daysFrom('2026-10-30', 2)).meta, [short('2026-11-03')], 'a phase that ends after the last shown day says when');
  assert.equal(lib.capWords({ ...trip, start: '2026-10-25', end: '2026-10-25' }, 'begin', days).meta[1], '1 day', 'one day');
});

const js = read('travel.js');
const html = read('travel.html');
const css = read('travel-lib-cards.css');
const render = js.slice(js.indexOf('function renderDays()'), js.indexOf('function renderStrip()'));

test('on a joint the caps come first, then what hangs on the line and its +; ending before starting', () => {
  assert.ok(render.indexOf("if (i === 0) caps('');") < render.indexOf("put(...buildBetween('', !found))"), 'at the head');
  assert.ok(render.indexOf('caps(day);') > render.indexOf('put(buildDay(day, i, days, by));') && render.indexOf('caps(day);') < render.indexOf('put(...buildBetween(day,'), 'after a day');
  assert.ok(/for \(const b of g\.ends\)[^\n]*\n\s*for \(const b of g\.starts\)/.test(render), 'the ending cap, then the starting one');
  assert.ok(render.includes('phaseJoints(days, shownBands(days, plan.bands()))'), 'only the phases with a shown day');
  assert.ok(render.includes('const joints = !found ? phaseJoints('), 'a search shows no caps and no rails');
});

test('the rail is decoration: hidden from a screen reader, not focusable, measured from the drawn list', () => {
  assert.ok(js.includes("box.setAttribute('aria-hidden', 'true');"), 'aria-hidden');
  assert.ok(/railWatch = new ResizeObserver\(draw\); railWatch\.observe\(wrap\);/.test(js), 'redrawn when the list changes size');
  assert.ok(/<template id="tpl-phase-cap"><div class="phase-cap"><h2 class="phase-cap-title">/.test(html), 'a cap is a heading at the days\' level');
  assert.ok(/class="phase-cap-ic" aria-hidden="true"/.test(html), 'its icon is not read');
  assert.ok(js.includes("(own && own.icon) || 'flag'"), 'the phase\'s own icon, a flag when it has none');
});

test('the old full-width phase pills are gone; the rail and the caps are fills of the phase colour, never an edge', () => {
  assert.ok(!js.includes('buildPhaseMarker') && !css.includes('.row.marker.phase'), 'no phase pill');
  const rail = css.match(/^\.phase-rail \{([^}]*)\}/m);
  assert.ok(rail && /background: color-mix\(in srgb, var\(--ph\)/.test(rail[1]), 'the rail is a fill');
  for (const m of css.matchAll(/--rail-w: (\d+)px/g)) assert.ok(Number(m[1]) <= 6, 'the rail is 6px at most');
  assert.doesNotMatch(css, /(border|outline|box-shadow)[^;{}]*var\(--ph\)/, 'no coloured edge from a phase');
});

test('markers by job: a line chip, a day tag and a light day row, each in its own colour, none in a phase\'s', () => {
  assert.doesNotMatch(css, /\.sdk-mk-(line|tag|row)[^{]*\{[^}]*var\(--ph\)/, 'no marker takes a phase colour');
  const row = css.match(/^\.slot > \.sdk-mk-row \{([^}]*)\}/m);
  assert.ok(row && /--s: color-mix\(in srgb, var\(--marker/.test(row[1]) && /box-shadow: none/.test(row[1]) && /border-color: transparent/.test(row[1]), 'a day row: a faint fill of its own colour, no edge, no shadow');
  assert.ok(/<template id="tpl-day-tag"><button class="sdk-mk-tag"/.test(html) && /<template id="tpl-row-lane">[^\n]*class="sdk-mk-line"/.test(html), 'the day tag and the line chip are the SDK\'s marker forms');
});

if (failures.length) { console.error(`check-travel-phases: ${failures.length} failed\n  ${failures.join('\n  ')}`); process.exit(1); }
console.log(`check-travel-phases: OK (${n} checks)`);
