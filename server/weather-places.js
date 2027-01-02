// Where each day of a module's plan is, from the words typed for it (documentation/plans/plan-weather-places.md, steps 1 and 2).
// Pure: the caller (server/index.js) hands in what this asker may see, and nothing is asked of any service here; towns come from
// the server's own list (server/towns.js) and airports from server/airports.json.
//
// A day's place, in order: its first stop linked to a saved place, then the module's typed rows in the order it declares them
// (`weather.words`: a stay, a stop, the day's last journey), then the main place. Words nobody knows are passed over for the next
// row. Words that fit several towns are settled by the trip itself first: the one nearest to a place that is already certain (a
// linked place, an airport, a confirmed town, words that fit one town only), within 300 km. When the trip
// says nothing, or its places point at different towns of which this is one, the town far bigger than all the others is taken
// (Paris, France; Thomas, 2027-01-02; obvious() below); towns of comparable size still ask. Either way the others are
// answered too, so a person can say "not this one".
//
// It names a town. It never says that an address is right: only its town was matched.
'use strict';

const towns = require('./towns');
const { airport } = require('./airports');

const NEAR_KM = 300; // a starting value, to tune
// A town is the obvious one of its name when it has at least this many people and at least this many times as many as any other.
const OBVIOUS_PEOPLE = 100000;
const OBVIOUS_TIMES = 10;
const MAX_OTHERS = 5;
const MAX_ROWS = 500;
const KINDS = ['stay', 'stop', 'journey'];

const DAY = /^\d{4}-\d{2}-\d{2}/;
const dayOf = (v) => { const m = typeof v === 'string' ? DAY.exec(v) : null; return m ? m[0] : ''; };
const words = (v) => (typeof v === 'string' ? v.replace(/\p{Cc}/gu, ' ').trim().slice(0, 300) : '');

// The typed rows, as the module declares them. `rows`: [{ key, value }] as this asker sees them; `hide`: the fields hidden from
// them, never read; `stops`: the declaration's own (its `time` and `order`).
// -> [{ row, from, rank, day, until, time, order, code, texts, key }]
function typedRows(declared, rows, { hide = [], stops = {} } = {}) {
  const out = [];
  if (!Array.isArray(declared) || hide.includes('kind')) return out;
  const seen = (v, f) => (f && !hide.includes(f) ? v[f] : undefined);
  for (const { key, value: v } of rows) {
    if (out.length >= MAX_ROWS) break;
    if (!v || typeof v !== 'object') continue;
    const rank = declared.findIndex((w) => w.kind === v.kind);
    if (rank < 0) continue;
    const w = declared[rank];
    const given = seen(v, w.day);
    const day = dayOf(given) || dayOf(seen(v, w.orDay));
    if (!day) continue;
    const clock = dayOf(given) && /T\d{2}:\d{2}$/.test(given) ? given.slice(-5) : seen(v, stops.time);
    const texts = w.text.map((f) => words(seen(v, f))).filter((t) => t.length > 1);
    const code = words(seen(v, w.code)).toUpperCase();
    const confirmed = words(seen(v, w.key));
    if (!texts.length && !code && !confirmed) continue;
    out.push({ row: key, from: w.kind, rank, day, until: dayOf(seen(v, w.until)), time: typeof clock === 'string' && /^\d{2}:\d{2}$/.test(clock) ? clock : '', order: Number.isFinite(seen(v, stops.order)) ? v[stops.order] : 0, code, texts, key: confirmed });
  }
  return out;
}

const fromTown = (t, all) => ({ lat: t.lat, lon: t.lon, key: t.key, name: towns.labels(all)[all.indexOf(t)] });
const othersOf = (all, but) => { const names = towns.labels(all); return all.map((t, i) => ({ key: t.key, name: names[i] })).filter((t) => t.key !== (but && but.key)).slice(0, MAX_OTHERS); };

// The town so much bigger than the others of its name that it is the one meant, or null. Paris has 30 times the people of the
// next; the two Highlands in Indiana differ five times over, and ask. A town that only has the name in another language or as a former name
// (Lomé is one "Rome") is no rival to a big one really called that, unless it is itself that much bigger.
function obvious(several, which) {
  const called = (t) => towns.fold(t.name) === towns.fold(which);
  const own = several.filter(called);
  const far = (t, others) => t.people >= OBVIOUS_PEOPLE && others.every((o) => o === t || t.people >= OBVIOUS_TIMES * o.people);
  const big = own[0]; // the most people first, as the list answers
  if (big && far(big, own) && several.every((o) => o.people < OBVIOUS_TIMES * big.people)) return big;
  return far(several[0], several) ? several[0] : null;
}

// What a row's words say by themselves: { place, others, certain: true }, { several: [towns], which } or null (nothing known).
function readWords({ code = '', texts = [], key = '' }) {
  const confirmed = key ? towns.byKey(key) : null;
  if (confirmed) {
    const same = texts.map((t) => towns.find(t).towns).find((l) => l.some((t) => t.key === confirmed.key)) || [];
    const all = same.length ? same.map((t) => (t.key === confirmed.key ? confirmed : t)) : [confirmed];
    return { place: fromTown(confirmed, all), others: othersOf(all, confirmed), certain: true };
  }
  const a = code ? airport(code) : null;
  if (a && Number.isFinite(a.lat) && Number.isFinite(a.lon)) return { place: { lat: a.lat, lon: a.lon, key: `airport:${a.code}`, name: a.name }, others: [], certain: true };
  for (const t of texts) {
    const found = towns.find(t);
    if (found.towns.length === 1) return { place: fromTown(found.towns[0], found.towns), others: [], certain: true };
    if (found.towns.length) return { several: found.towns, which: found.name };
  }
  return null;
}

// Which of several towns is meant, or null when the day must ask. The certain places are read first: each points at the nearest of
// the towns within 300 km. When they all point at one, it is that. When they differ, or none is near, it is the obvious one, if there
// is one and (when they differ) one of them points at it: a flight to Paris and the flight home to Chicago is Paris, France, not Illinois.
function settle(several, which, certain) {
  const pointed = new Set();
  for (const c of certain) {
    let near = null;
    let best = NEAR_KM;
    for (const t of several) { const d = towns.km(c, t); if (d <= best) { best = d; near = t; } }
    if (near) pointed.add(near);
  }
  if (pointed.size === 1) return [...pointed][0];
  const big = obvious(several, which);
  return big && (!pointed.size || pointed.has(big)) ? big : null;
}

// Each day's place. `days`: the days wanted; `linked`: Map(day -> { lat, lon, name }) of the days' own linked places; `near`: every
// linked place of the plan ([{ lat, lon }]); `rows`: typedRows(); `main`: the main place, { text, key? (the town a person confirmed),
// row? (the stored key a correction is kept with) }.
// -> { days: Map(day -> { place, others } | { several, ... } | { needsMain, words }), main } where `main` is null (no words),
// { place, others }, { why: 'several', ... } or { why: 'notFound' }. The caller puts the main place in where a day `needsMain`.
function placeDays({ days, linked = new Map(), near = [], rows = [], main = {} }) {
  const read = new Map(rows.map((r) => [r, readWords(r)]));
  const mainText = main.text || '';
  const mainRead = mainText.length > 1 ? readWords({ texts: [mainText], key: main.key }) : null;
  const certain = [...near, ...linked.values(), ...[...read.values(), mainRead].filter((x) => x && x.certain).map((x) => x.place)];
  const settled = (got, from, row) => {
    const where = { from, ...(row ? { row } : {}) };
    if (got.certain) return { place: { ...got.place, ...where }, others: got.others };
    const t = settle(got.several, got.which, certain);
    if (t) return { place: { ...fromTown(t, got.several), ...where }, others: othersOf(got.several, t) };
    return { why: 'several', which: got.which, ...where, others: othersOf(got.several) };
  };
  const byTime = (a, b) => (a.time ? 0 : 1) - (b.time ? 0 : 1) || (a.time < b.time ? -1 : a.time > b.time ? 1 : 0) || a.order - b.order || (a.row < b.row ? -1 : 1);
  const out = new Map();
  for (const day of days) {
    if (linked.has(day)) { out.set(day, { place: { ...linked.get(day), from: 'linked' }, others: [] }); continue; }
    const on = rows.filter((r) => r.day === day || (r.until && r.day < day && day < r.until));
    // A stay: the one checked in to last. A stop: the earliest. A journey: the day's last one only.
    const stays = on.filter((r) => r.from === 'stay').sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0) || byTime(a, b));
    const stops = on.filter((r) => r.from === 'stop').sort(byTime);
    const last = on.filter((r) => r.from === 'journey').sort((a, b) => (a.time < b.time ? 1 : a.time > b.time ? -1 : 0) || b.order - a.order || (a.row < b.row ? 1 : -1)).slice(0, 1);
    const inTurn = [...stays, ...stops, ...last].sort((a, b) => a.rank - b.rank); // the declared order (a stable sort)
    const hit = inTurn.find((r) => read.get(r));
    out.set(day, hit ? settled(read.get(hit), hit.from, hit.row) : { needsMain: true, words: inTurn.length > 0 });
  }
  const mainOut = mainText.length > 1 ? (mainRead ? settled(mainRead, 'main', main.row) : { why: 'notFound' }) : null;
  return { days: out, main: mainOut };
}

module.exports = { typedRows, placeDays, KINDS, NEAR_KM, MAX_OTHERS, OBVIOUS_PEOPLE, OBVIOUS_TIMES };
