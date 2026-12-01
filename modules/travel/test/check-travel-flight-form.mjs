#!/usr/bin/env node
/*
 * check-travel-flight-form.mjs -- the journey editor's layout (issue #215). A flight, a train, a ferry or a bus is edited as its
 * info, then Depart, then Arrive; the other journeys keep one Journey section; "Getting to this stop" is a button that opens its
 * own window (tpl-leg-editor), not fields in the form. travel-lib-editor-layout.js is run on its own for its words; the markup
 * and the page's wiring are read from travel.html and travel.js. Moving the pieces in a browser is tried live, not here.
 * A flight also keeps the terminal it lands at (arrivalTerminal), and a round trip's return has its own Depart and Arrive.
 * Exits 1 on any failure.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (n) => fs.readFileSync(path.join(ROOT, 'modules', 'travel', 'src', n), 'utf8');
const html = read('travel.html');
const js = read('travel.js');
const lib = new Function(`${read('travel-lib-editor-layout.js')}\nreturn { tvSplit, tvInfoTitle, tvSectionWords, tvLegText, TV_MOVES, tvPlaceJourneyFields };`)();
const template = (id) => {
  const m = html.match(new RegExp(`<template id="${id}">([\\s\\S]*?)</template>`));
  assert.ok(m, `travel.html has ${id}`);
  return m[1];
};

let failures = 0;
const test = (name, fn) => {
  try { fn(); console.log(`ok - ${name}`); } catch (err) { failures += 1; console.log(`not ok - ${name}\n  ${err.message}`); }
};

test('a flight, a train, a ferry and a bus are drawn in three sections; the other journeys are not', () => {
  for (const k of ['flight', 'train', 'ferry', 'bus']) assert.ok(lib.tvSplit(k), k);
  for (const k of ['car', 'taxi', 'rideshare', 'shuttle', 'hotel', 'restaurant', 'block', 'note']) assert.ok(!lib.tvSplit(k), k);
  assert.equal(lib.tvInfoTitle('flight'), 'Flight info');
  assert.equal(lib.tvInfoTitle('train'), 'Train info');
  assert.equal(lib.tvInfoTitle('taxi'), 'Journey');
  assert.deepEqual(lib.tvSectionWords('flight'), { from: 'Airport', to: 'Airport' });
  assert.equal(lib.tvSectionWords('ferry').from, 'Port');
  assert.equal(lib.tvSectionWords('taxi'), null);
});

test('the editor has the info, Depart and Arrive sections in that order, and each field where it belongs', () => {
  const form = template('tpl-editor2');
  const at = (s) => { const i = form.indexOf(s); assert.ok(i >= 0, s); return i; };
  const info = at('id="f-info"');
  const depart = at('id="f-depart"');
  const arrive = at('id="f-arrive"');
  assert.ok(info < depart && depart < arrive, 'info, then Depart, then Arrive');
  assert.ok(at('id="f-roundtrip"') > arrive, 'Round trip after Arrive');
  assert.match(form, /<fieldset class="sdk-section" id="f-depart" data-types="flight train ferry bus"><legend class="sdk-section-title">Depart<\/legend>/);
  assert.match(form, /<fieldset class="sdk-section" id="f-arrive" data-types="flight train ferry bus"><legend class="sdk-section-title">Arrive<\/legend>/);
  for (const id of ['f-operator', 'f-number', 'f-travelClass', 'f-seat', 'f-carriage']) { const i = at(`id="${id}"`); assert.ok(i > info && i < depart, `${id} in the info`); }
  for (const id of ['f-fromCode', 'f-terminal', 'f-gate', 'f-platform']) { const i = at(`id="${id}"`); assert.ok(i > depart && i < arrive, `${id} in Depart`); }
  for (const id of ['f-toCode', 'f-arrival-day', 'f-arrival-time', 'f-arrival"']) { const i = at(`id="${id}`); assert.ok(i > arrive, `${id} in Arrive`); }
  // the slots the script moves the shared pieces into
  for (const [piece, slot] of lib.TV_MOVES) { at(`id="${piece}"`); at(`id="${slot}"`); }
});

test('no stored key or field id was renamed', () => {
  const form = template('tpl-editor2');
  for (const [id, name] of [['f-operator', 'operator'], ['f-number', 'number'], ['f-fromCode', 'fromCode'], ['f-toCode', 'toCode'], ['f-from', 'from'], ['f-to', 'to'], ['f-terminal', 'terminal'], ['f-gate', 'gate'], ['f-seat', 'seat'], ['f-travelClass', 'travelClass'], ['f-confirm', 'confirm'], ['f-arrival', 'arrives'], ['f-platform', 'platform'], ['f-carriage', 'carriage']]) {
    assert.match(form, new RegExp(`id="${id}" name="${name}"`), id);
  }
  for (const f of ['fields.fromCode = get(\'f-fromCode\')', 'fields.toCode = get(\'f-toCode\')', 'fields.confirm = get(\'f-confirm\')', 'fields.arrives = get(\'f-arrival\') || null']) assert.ok(js.includes(f), f);
});

test('Getting to this stop is a button in the form and its own window, with the same stored keys', () => {
  const form = template('tpl-editor2');
  const leg = template('tpl-leg-editor');
  assert.ok(!form.includes('id="f-travelMode"') && !form.includes('id="f-travelHours"'), 'no way fields left in the form');
  assert.match(form, /<button class="btn" type="button" id="f-leg-open" aria-haspopup="dialog"/);
  for (const id of ['f-travelMode', 'f-travelHours', 'f-travelMinutes', 'leg-save', 'leg-cancel']) assert.ok(leg.includes(`id="${id}"`), id);
  assert.ok(html.includes('<dialog id="leg-dialog" class="sdk-editor"></dialog>'), 'its own dialog');
  assert.match(js, /host\.ui\.editor\(\$\('leg-dialog'\), \{\s*size: 'medium'/, 'the SDK editor window, medium');
  assert.ok(js.includes("travelMode: shown('f-leg-open') && ed.leg ? ed.leg.mode : null"), 'the form saves the way it keeps');
  assert.ok(js.includes('await plan.updateItem(ls.id, { travelMode: leg.mode, travelMinutes: leg.minutes });'), 'the way row saves only the way');
  assert.ok(js.includes("openLegEditor({ id: li.dataset.id, from: b });"), 'the way row on the plan opens the way window');
});

test('the button says what is set', () => {
  const len = (m) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);
  assert.equal(lib.tvLegText('taxi', 45, len), 'Taxi, 45 min');
  assert.equal(lib.tvLegText('rideshare', 72, len), 'Ride share, 1 h 12 min');
  assert.equal(lib.tvLegText('walk', null, len), 'Walk');
  assert.equal(lib.tvLegText(null, 20, len), '20 min');
  assert.equal(lib.tvLegText(null, null, len), 'Add how you get here');
});

test('the arrival terminal is kept like the departure terminal, on the form and on the card', () => {
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = (x) => { const [y, m, d] = String(x).split('-').map(Number); return new Date(y, m - 1, d); };
  const { cleanItem } = new Function('ymd', 'parseYmd', `${read('travel-lib.js')}\nreturn { cleanItem };`)(ymd, parseYmd);
  const f = cleanItem({ id: 'f', kind: 'journey', mode: 'flight', title: 'LIS to EWR', terminal: '1', arrivalTerminal: ' C ' });
  assert.equal(f.terminal, '1');
  assert.equal(f.arrivalTerminal, 'C');
  assert.equal(cleanItem({ id: 'g', kind: 'journey', mode: 'flight', title: 'x' }).arrivalTerminal, '', 'none is empty, as terminal');
  assert.equal(cleanItem({ id: 's', kind: 'stop', title: 'x', arrivalTerminal: 'C' }).arrivalTerminal, undefined, 'only a journey keeps it');
  const form = template('tpl-editor2');
  const arrive = form.indexOf('id="f-arrive"');
  assert.ok(form.indexOf('id="f-arrivalTerminal" name="arrivalTerminal"') > arrive && form.indexOf('id="f-arrivalTerminal"') < form.indexOf('id="f-roundtrip"'), 'in Arrive');
  assert.ok(js.includes("'dropoff', 'terminal', 'arrivalTerminal', 'platform', 'carriage', 'seat', 'travelClass']) fields[f] = get(`f-${f}`);"), 'saved with the flight');
  assert.ok(js.includes("add('Arrival terminal', item.arrivalTerminal, 'arrivalTerminal');"), 'the card says it under More');
});

test('a round trip\'s return has its own Depart and Arrive, its info under Return, and no stored key renamed', () => {
  const form = template('tpl-editor2');
  const at = (x) => { const i = form.indexOf(x); assert.ok(i >= 0, x); return i; };
  const ret = at('id="f-return"');
  const depart = at('id="f-back-depart"');
  const arrive = at('id="f-back-arrive"');
  assert.ok(ret < depart && depart < arrive && arrive < at('data-types="hotel"><legend class="sdk-section-title">Stay'), 'Return, then its Depart, then its Arrive');
  assert.ok(form.includes('<legend class="sdk-section-title">Return: Depart</legend>') && form.includes('<legend class="sdk-section-title">Return: Arrive</legend>'));
  for (const id of ['f-back-lookup', 'f-back-title', 'f-back-number', 'f-back-seat', 'f-back-timing']) { const i = at(`id="${id}"`); assert.ok(i > ret && i < depart, `${id} under Return`); }
  for (const id of ['f-back-fromCode', 'f-back-terminal']) { const i = at(`id="${id}"`); assert.ok(i > depart && i < arrive, `${id} in its Depart`); }
  for (const id of ['f-back-toCode', 'f-back-arrivalTerminal', 'f-back-arrival-day', 'f-back-arrival"']) assert.ok(at(`id="${id}`) > arrive, `${id} in its Arrive`);
  for (const [piece, slot] of [['f-back-timing', 'f-back-depart-when'], ['f-back-from-field', 'f-back-depart-place'], ['f-back-to-field', 'f-back-arrive-place'], ['f-back-arrives', 'f-back-arrive-after']]) assert.ok(lib.TV_MOVES.some(([p, t]) => p === piece && t === slot), piece);
  for (const line of ["fromCode: get('f-back-fromCode'),", "toCode: get('f-back-toCode'),", "terminal: get('f-back-terminal'),", "arrivalTerminal: get('f-back-arrivalTerminal'),", "from: get('f-back-from'),", "to: get('f-back-to'),", "arrives: get('f-back-arrival') || null,"]) assert.ok(js.includes(line), line);
  assert.ok(js.includes("hide($('f-back-depart'), !on);") && js.includes("hide($('f-back-arrive'), !on);"), 'shown with the Round trip switch');
});

if (failures) { console.log(`\n${failures} failed`); process.exit(1); }
console.log('\nall passed');
