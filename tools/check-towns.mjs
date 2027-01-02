#!/usr/bin/env node
/*
 * check-towns.mjs -- the server's own town list and what it makes of typed places (documentation/plans/plan-weather-places.md,
 * steps 1 to 3): server/towns.js, server/weather-places.js, server/place-searches.js and the airports' positions. No network.
 *   - the list: its size, its licence notice, a key found again, a label that reads back as the same town;
 *   - words to a town: states and countries, full and short; postcodes and street parts; other names; what is not a town;
 *   - a day's place: the order, a stay's nights, a clue near one town, two clues that disagree, a confirmed town, the obvious one;
 *   - hidden fields are never read; how often the server may ask a public place search by itself.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const T = require('../server/towns.js');
const { typedRows, placeDays } = require('../server/weather-places.js');
const { AutoAsks, serviceAt, PER_DAY } = require('../server/place-searches.js');
const { airport } = require('../server/airports.js');
let n = 0;
const test = (name, fn) => { try { fn(); n += 1; } catch (err) { console.error(`check-towns: ${name}: ${err.stack}`); process.exit(1); } };
const names = (q) => T.labels(T.find(q).towns);

test('the list and its notice', () => {
  const l = T.load();
  assert.ok(l.count > 200000 && l.nameCount > 500000, `${l.count} towns, ${l.nameCount} names`);
  const notice = fs.readFileSync(new URL('../server/towns-LICENSE', import.meta.url), 'utf8');
  assert.match(notice, /GeoNames/);
  assert.match(notice, /creativecommons\.org\/licenses\/by\/4\.0/);
  assert.match(notice, /cities500\.txt [0-9a-f]{64}/);
  const h = T.byKey('geonames:4921402');
  assert.equal(T.label(h), 'Highland, Lake County, Indiana');
  for (const bad of ['geonames:1', 'geonames:x', '4921402', '', null, 'airport:ORD']) assert.equal(T.byKey(bad), null, String(bad));
});

test('words to a town', () => {
  const one = {
    'Highland, Lake County, Indiana': 'Highland, Lake County, Indiana', 'Lisbon, Portugal': 'Lisbon, Portugal', 'Toronto, ON M5V 2T6': 'Toronto, Ontario, Canada',
    '14 Elm Road, Leeds LS1 4AB, UK': 'Leeds, England, United Kingdom', '10 Rue X, 75001 Paris, France': 'Paris, Île-de-France, France', 'Stephansplatz 1, 1010 Wien': 'Vienna, Austria',
    'Köln, Deutschland': 'Köln, North Rhine-Westphalia, Germany', 'Via Roma 12, Milano, MI, Italia': 'Milan, Lombardy, Italy', 'St. Louis, MO': 'St. Louis, City of Saint Louis, Missouri',
    'Saint Louis, Missouri': 'St. Louis, City of Saint Louis, Missouri', 'Ontario, CA': 'Ontario, San Bernardino County, California', 'Victoria, BC': 'Victoria, British Columbia, Canada',
    'Santa Fe, New Mexico': 'Santa Fe, Santa Fe County, New Mexico', 'New York, NY': 'New York City, New York', 'Washington, DC': 'Washington, District of Columbia', 'Mexico City, Mexico': 'Mexico City, Mexico',
    'Chicago IL 60601': 'Chicago, Cook County, Illinois', 'Nice France': "Nice, Provence-Alpes-Côte d'Azur, France", 'Granada, Spain': 'Granada, Andalusia, Spain', 'Union Station, Chicago': 'Chicago, Cook County, Illinois', Singapore: 'Singapore',
  };
  for (const [q, want] of Object.entries(one)) assert.deepEqual(names(q), [want], q);
  // 13 towns called Highland, two of them in Indiana; a former name of a smaller town is not one of them.
  assert.equal(T.find('Highland').towns.length, 13);
  for (const q of ['Highland, Indiana', 'Highland, IN', 'Highland IN', '123 Main St, Highland, IN 46322, USA']) assert.deepEqual(names(q), ['Highland, Lake County, Indiana', 'Highland, Vanderburgh County, Indiana'], q);
  assert.ok(T.find('Paris').towns.length > 5 && T.find('Washington').towns.length > 5, 'the list answers them all');
  // Not a town: part of a name, a country or a region (even where a small town has its name), a street, a plain word, a wrong state.
  for (const q of ['', ',,,', 'Hotel Roma', 'Hotel Singapore', 'Tuscany', 'Yellowstone', 'Italy', 'Indiana', 'Indiana, USA', 'Georgia', 'Kazakhstan', 'Minnesota', '14 Leeds', 'Home', 'Beach', 'Hilton', 'Airport', "Mom's house", 'Kyoto, CA']) assert.deepEqual(names(q), [], q);
  // Any text is safe.
  for (const q of ['x'.repeat(5000), ', '.repeat(3000), '\u0000\ud800', '__proto__', 'constructor', null, 7]) assert.ok(Array.isArray(T.find(q).towns));
});

test('the airports have positions', () => {
  const o = airport('ORD');
  assert.ok(Math.abs(o.lat - 41.98) < 0.05 && Math.abs(o.lon + 87.9) < 0.05);
  assert.ok(Object.values(require('../server/airports.json')).filter((a) => Number.isFinite(a.lat)).length > 7800);
});

const DECLARED = [
  { kind: 'stay', day: 'date', until: 'checkOut', text: ['address', 'place'], key: 'placeKey' },
  { kind: 'stop', day: 'date', text: ['address', 'place'], key: 'placeKey' },
  { kind: 'journey', day: 'arrives', orDay: 'date', code: 'toCode', text: ['to'], key: 'placeKey' },
];
const stops = { time: 'time', order: 'order' };
const rowsOf = (values, hide = []) => typedRows(DECLARED, values.map((value, i) => ({ key: `plan:${i}`, value })), { stops, hide });
const at = (values, days, more = {}) => { const r = placeDays({ days, rows: rowsOf(values), ...more }); return days.map((d) => r.days.get(d)); };
const A = 'geonames:4921402';
const B = 'geonames:4258909';
const stay = { kind: 'stay', date: '2027-01-02', checkOut: '2027-01-05', place: 'Highland, Indiana' };
const fly = (toCode, date, more = {}) => ({ kind: 'journey', date, toCode, ...more });

test('a day\'s place: the order, the nights, the clues', () => {
  const [one] = at([stay], ['2027-01-02']);
  assert.deepEqual([one.why, one.which, one.row, one.others.map((o) => o.key)], ['several', 'Highland', 'plan:0', [A, B]]);
  const days = ['2027-01-02', '2027-01-04', '2027-01-05'];
  const got = at([stay, fly('ORD', '2027-01-02'), fly('SFO', '2027-01-05')], days);
  assert.deepEqual(got.map((g) => [g.place.key, g.place.from]), [[A, 'stay'], [A, 'stay'], ['airport:SFO', 'journey']]);
  // The same trip by way of Evansville is the other Highland; both airports point at both, so the day asks.
  assert.equal(at([stay, fly('EVV', '2027-01-02')], days)[0].place.key, B);
  assert.equal(at([stay, fly('ORD', '2027-01-02'), fly('EVV', '2027-01-05')], days)[0].why, 'several', 'two clues that disagree settle nothing');
  assert.equal(at([stay, fly('LHR', '2027-01-02')], days)[0].why, 'several', 'an airport far from every one is no clue');
  // The airport it leaves from is no clue: it may be home.
  assert.equal(at([stay, { kind: 'journey', date: '2027-01-02', fromCode: 'EVV', from: 'Evansville, IN', to: '' }], days)[0].why, 'several');
  // Another certain place is: the main place, a linked place, a town that fits alone.
  assert.equal(at([stay], days, { main: { text: 'Chicago, IL' } })[0].place.key, A);
  assert.equal(at([stay], days, { near: [{ lat: 41.88, lon: -87.63 }] })[0].place.key, A);
  assert.equal(at([stay, { kind: 'stop', date: '2027-01-03', place: 'Gary, Indiana' }], days)[0].place.key, A);
  // A confirmed town wins over a clue, and is a clue.
  assert.equal(at([{ ...stay, placeKey: B }, fly('ORD', '2027-01-02')], days)[0].place.key, B);
  // Linked first, then the declared order; words nobody knows are passed over; then the main place.
  const linked = new Map([['2027-01-02', { lat: 1, lon: 2, name: 'The museum', key: null }]]);
  assert.equal(at([stay, fly('ORD', '2027-01-02')], days, { linked })[0].place.from, 'linked');
  assert.equal(at([{ ...stay, place: 'The blue cabin' }, { kind: 'stop', date: '2027-01-02', time: '18:00', place: 'Gary, Indiana' }, { kind: 'stop', date: '2027-01-02', time: '09:00', place: 'Evansville, IN' }], days)[0].place.name, 'Evansville, Vanderburgh County, Indiana', 'the earliest stop');
  const unknown = placeDays({ days, rows: rowsOf([{ ...stay, place: 'The blue cabin' }]), main: { text: 'Lisbon, Portugal' } });
  assert.deepEqual([unknown.days.get('2027-01-02'), unknown.main.place.name], [{ needsMain: true, words: true }, 'Lisbon, Portugal']);
  assert.deepEqual([placeDays({ days, main: { text: 'Tuscany' } }).main, placeDays({ days }).main], [{ why: 'notFound' }, null]);
  // The night flight counts where and when it lands; the last journey of a day is the one.
  const night = at([fly('LIS', '2027-01-02', { arrives: '2027-01-03T07:00' }), fly('OPO', '2027-01-03', { time: '20:00' })], ['2027-01-02', '2027-01-03']);
  assert.deepEqual([night[0].needsMain, night[1].place.key], [true, 'airport:OPO']);
});

test('the obvious one: far bigger than the others, after the trip\'s own clues', () => {
  const day = ['2027-01-02'];
  const say = (place, more = [], opts = {}) => at([{ kind: 'stay', date: day[0], place }, ...more], day, opts)[0];
  for (const [q, want] of Object.entries({ Paris: 'Paris, Île-de-France, France', Lisbon: 'Lisbon, Portugal', London: 'London, England, United Kingdom', 'New York': 'New York City, New York', Washington: 'Washington, District of Columbia', Cologne: 'Köln, North Rhine-Westphalia, Germany', Roma: 'Rome, Lazio, Italy',
    Rome: 'Rome, Lazio, Italy', Porto: 'Porto, Portugal' })) { // rivals in other languages only: Lomé and Bordeaux
    const got = say(q);
    assert.equal(got.place && got.place.name, want, q);
    assert.ok(got.others.length > 0 && got.others.every((o) => o.key !== got.place.key), `${q}: the others are offered`);
  }
  // Comparable towns, and a small place however much bigger than a smaller one, still ask.
  for (const q of ['Highland', 'Highland, Indiana', 'Springfield', 'Richmond', 'Birmingham', 'Valencia', 'Cambridge', 'Central Park']) assert.equal(say(q).why, 'several', q);
  // The trip's own clues come first: a flight into Dallas is Paris, Texas; two that differ take the
  // obvious one if one of them points at it (the way there and the way home), else ask; one far from all is no clue.
  assert.equal(say('Paris', [fly('DFW', day[0])]).place.name, 'Paris, Lamar County, Texas');
  assert.equal(say('Paris', [fly('CDG', day[0]), fly('ORD', day[0])]).place.name, 'Paris, Île-de-France, France');
  assert.equal(say('Paris', [fly('DFW', day[0]), fly('ORD', day[0])]).why, 'several');
  assert.equal(say('Paris', [fly('JFK', day[0])]).place.name, 'Paris, Île-de-France, France');
  // What was taken for being obvious is no clue for another name.
  assert.equal(say('Versailles', [], { main: { text: 'Paris' } }).why, 'several');
  assert.equal(say('Versailles', [], { main: { text: 'Paris, France' } }).place.name, 'Versailles, Île-de-France, France');
  // A main place too, and a correction kept for it wins.
  const main = placeDays({ days: day, main: { text: 'Paris', row: 'trip:main' } }).main;
  assert.deepEqual([main.place.name, main.place.row, main.others.length], ['Paris, Île-de-France, France', 'trip:main', 5]);
  const texas = main.others.find((o) => /Texas/.test(o.name));
  assert.equal(placeDays({ days: day, main: { text: 'Paris', key: texas.key, row: 'trip:main' } }).main.place.name, texas.name);
});

test('a hidden field is never read', () => {
  const v = { kind: 'stay', date: '2027-01-02', address: 'Leeds, UK', place: 'Highland, Indiana', placeKey: 'geonames:2644688' };
  assert.deepEqual(rowsOf([v], ['address', 'placeKey']).map((r) => [r.texts, r.key]), [[['Highland, Indiana'], '']]);
  assert.deepEqual(rowsOf([v], ['kind']), []);
  assert.deepEqual(rowsOf([v], ['date']), []);
  assert.deepEqual(rowsOf([{ ...v, kind: 'block' }, null, { kind: 'stay', date: 'soon', place: 'x y' }, { kind: 'stay', date: '2027-01-02', title: "Dad's 60th, Leeds" }]), [], 'nor is a title, or a kind nobody declared');
});

test('asking a public place search by itself', () => {
  let now = 1e12;
  const a = new AutoAsks({ now: () => now });
  assert.deepEqual([a.take(), a.take(), a.take(), a.take(), a.take()], [0, 1000, 2000, 3000, -1], 'one a second, and none waits long');
  let got = 4;
  for (let i = 0; i < 100; i += 1) { now += 5000; if (a.take() >= 0) got += 1; }
  assert.equal(got, PER_DAY);
  assert.equal(PER_DAY, 50);
  now += 24 * 3600 * 1000;
  assert.equal(a.take(), 0, 'a day later');
  for (const u of ['https://photon.komoot.io/api', 'http://PHOTON.komoot.io./api', 'https://photon.komoot.io:8443/x']) assert.equal(serviceAt(u)?.id, 'photon', u);
  for (const u of ['https://photon.example.org/api', 'nope', 'https://photon.komoot.io.example.org/']) assert.equal(serviceAt(u), null, u);
});

console.log(`check-towns: OK (${n} groups)`);
