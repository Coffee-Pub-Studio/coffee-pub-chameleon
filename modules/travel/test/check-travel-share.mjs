#!/usr/bin/env node
/*
 * check-travel-share.mjs -- "What to include" (issue #339): travel-lib-share.js, the one rule the print view uses (and a later
 * read-only share link will), run on its own with the model it reads (travel-lib.js). The defaults (every object, booking
 * references and people on, notes and costs off, every day), that a detail switched off is left out of every object, that a
 * ticked-off object and a range of days are left out, that a pointer the viewer cannot read, files and the markers between days
 * never appear, a stay's nights, a round trip's return, the phases, the counts, and then the page's wiring read from travel.js
 * and travel.html. Exits 1 on any failure.
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const src = new URL('../src/', import.meta.url);
const read = (n) => fs.readFileSync(new URL(n, src), 'utf8');
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
const lib = new Function('ymd', 'parseYmd', `${read('travel-lib.js')}\n${read('travel-lib-share.js')}\nreturn { cleanItem, SHARE_DETAILS, shareDefaults, shareKinds, shareChoice, shareList, shareView, shareDocument };`)(ymd, parseYmd);
const { cleanItem, SHARE_DETAILS, shareDefaults, shareKinds, shareChoice, shareList, shareView, shareDocument } = lib;

let failures = 0;
const test = (name, fn) => {
  try { fn(); console.log(`ok - ${name}`); } catch (err) { failures += 1; console.log(`not ok - ${name}\n  ${err.message}`); }
};

const days = ['2026-10-03', '2026-10-04', '2026-10-05', '2026-10-06'];
const raw = [
  { id: 'fl', kind: 'journey', mode: 'flight', title: 'Flight to Lisbon', date: '2026-10-03', time: '09:30', minutes: 420, operator: 'TAP', number: 'TP 205', fromCode: 'JFK', from: 'New York', toCode: 'LIS', to: 'Lisbon', seat: '14C', confirm: 'QX81ZP', cost: 640, paidBy: 'k1', notes: 'Window seat', owners: ['k1', 'k2'], files: [{ module: 'vault', kind: 'file', id: 'f1', scope: 'space', space: 's1' }] },
  { id: 'back', kind: 'journey', mode: 'flight', title: 'Flight home', date: '2026-10-06', time: '18:00', legOf: 'fl', operator: 'TAP', number: 'TP 206', owners: ['k1'] },
  { id: 'ht', kind: 'stay', type: 'hotel', title: 'Hotel Avenida Palace', address: 'Rua 1 de Dezembro 123', date: '2026-10-03', time: '15:00', checkOut: '2026-10-06', checkOutTime: '11:00', confirm: 'HAP-4471', roomType: 'Double', estimate: 900 },
  { id: 'din', kind: 'stop', type: 'restaurant', title: 'Dinner at Ramiro', address: 'Av. Almirante Reis 1', date: '2026-10-04', time: '20:00', minutes: 90, partySize: 4, reservationName: 'Mia', notes: 'Ask for the prawns', cost: 120 },
  { id: 'mus', kind: 'stop', type: 'museum', title: 'Gulbenkian', date: '2026-10-04', order: 1000 },
  { id: 'idea', kind: 'note', title: 'Day trip to Sintra?', after: '' },
  { id: 'rest', kind: 'lane', type: 'rest', title: 'Rest days', after: '2026-10-04', notes: 'No plans' },
  { id: 'meet', kind: 'lane', type: 'meet-up', title: 'Meet at the airport', after: '' },
  { id: 'home', kind: 'lane', type: 'rest', after: '2026-10-06' },
  { id: 'free', kind: 'block', type: 'free-time', date: '2026-10-05', time: '14:00', minutes: 120 },
  { id: 'cal', kind: 'link', title: 'Old title', ref: { module: 'calendar', kind: 'event', id: 'e1', scope: 'space', space: 's1' }, date: '2026-10-05', time: '10:00' },
  { id: 'secret', kind: 'link', title: 'Private thing', ref: { module: 'notes', kind: 'note', id: 'n1', scope: 'space', space: 's1' }, date: '2026-10-05' },
];
const items = raw.map((r) => { const i = cleanItem(r); return { ...i, date: r.date || null, time: r.time || i.time }; });
const plan = {
  items,
  days,
  linked: { cal: { title: 'Fado night', sub: 'Clube de Fado', module: 'Calendar' } }, // `secret` is not: this viewer cannot read it
  names: { k1: 'Mia Alvarez', k2: 'Sam Okafor' },
  markers: { 'free-time': { label: 'Free time', icon: 'face-smile' }, rest: 'Rest' },
  bands: [{ id: 'planning', label: 'Planning', dated: true, start: '2026-09-01', end: '2026-10-02' }, { id: 'trip', label: 'Trip', main: true, dated: true, start: '2026-10-03', end: '2026-10-06' }],
};
const all = (v) => [...v.days.flatMap((d) => d.entries), ...v.joints.flatMap((j) => j.entries), ...v.unscheduled];
const byId = (v, id) => all(v).filter((e) => e.id === id);

test('the details: a printed copy starts with addresses, references, people and other modules on, notes and costs off; a link with none', () => {
  assert.deepEqual(SHARE_DETAILS.map((d) => [d.id, d.print, d.share]), [['address', true, false], ['refs', true, false], ['people', true, false], ['notes', false, false], ['costs', false, false], ['links', true, false]]);
  assert.deepEqual(shareDefaults(), { leave: [], details: { address: true, refs: true, people: true, notes: false, costs: false, links: true }, from: null, to: null });
  assert.deepEqual(shareDefaults('print'), shareDefaults());
  assert.deepEqual(shareDefaults('share').details, { address: false, refs: false, people: false, notes: false, costs: false, links: false });
  assert.deepEqual(shareKinds().map((k) => [k.id, k.on]), [['plan', true], ['address', false], ['refs', false], ['people', false], ['notes', false], ['costs', false], ['links', false]]);
  assert.ok(shareKinds().every((k) => k.label && k.note && /^[a-z0-9-]+$/.test(k.icon)));
});

test('a choice is read strictly: a missing or odd detail is off, odd ids and days are dropped', () => {
  assert.deepEqual(shareChoice({ details: { refs: 'yes', notes: true }, leave: ['a', 3, 'a'], from: 'tomorrow', to: '2026-10-04', extra: 1 }),
    { leave: ['a'], details: { address: false, refs: false, people: false, notes: true, costs: false, links: false }, from: null, to: '2026-10-04' });
  assert.deepEqual(shareChoice(null).details, { address: false, refs: false, people: false, notes: false, costs: false, links: false });
});

test('the defaults print every object the viewer can read, by day, with references and people', () => {
  const v = shareView(plan, shareDefaults());
  assert.deepEqual(v.days.map((d) => d.day), days);
  assert.deepEqual(v.days.map((d) => d.n), [1, 2, 3, 4]);
  assert.equal(v.dayCount, 4);
  assert.equal(v.total, 4);
  assert.deepEqual(v.people, ['Mia Alvarez', 'Sam Okafor']);
  assert.deepEqual(shareView(plan, { details: {} }).people, [], 'no names without Who is on it');
  const fl = byId(v, 'fl')[0];
  assert.equal(fl.title, 'Flight to Lisbon');
  assert.equal(fl.label, 'Flight');
  assert.equal(fl.carrier, 'TAP TP 205');
  assert.deepEqual(fl.route, { fromCode: 'JFK', from: 'New York', toCode: 'LIS', to: 'Lisbon' });
  assert.equal(fl.minutes, 420);
  assert.equal(fl.icon, 'plane');
  assert.equal(fl.time, '09:30');
  assert.equal(fl.until, '16:30');
  assert.deepEqual(fl.facts, [['Seat', '14C']]);
  assert.equal(fl.ref, 'QX81ZP');
  assert.deepEqual(fl.people, ['Mia Alvarez', 'Sam Okafor']);
  assert.equal(fl.notes, undefined);
  assert.equal(fl.cost, undefined);
  assert.equal(v.count, 11);
  assert.equal(v.left, 0);
});

test('never printed: a pointer the viewer cannot read, or a file', () => {
  const v = shareView(plan, { ...shareDefaults(), details: { address: true, refs: true, people: true, notes: true, costs: true, links: true } });
  assert.equal(byId(v, 'secret').length, 0, 'a pointer with no readable summary');
  assert.ok(!JSON.stringify(v).includes('vault') && !JSON.stringify(v).includes('"files"'), 'no file, not even its pointer');
  assert.ok(!JSON.stringify(v).includes('Private thing'));
  assert.ok(!shareList(plan, shareDefaults()).days.flatMap((d) => d.objects).some((o) => o.id === 'secret'), 'nor listed in the sheet');
  const cal = byId(v, 'cal')[0];
  assert.equal(cal.title, 'Fado night', 'a readable pointer is drawn from its summary');
  assert.equal(cal.label, 'from Calendar');
  assert.equal(cal.place, 'Clube de Fado');
});

test('each detail switched off leaves that field out of every object, and on brings it in', () => {
  const none = shareView(plan, { details: {} });
  for (const e of all(none)) for (const f of ['ref', 'reservedAs', 'notes', 'cost', 'people']) if (!(f === 'notes' && e.kind === 'note')) assert.equal(e[f], undefined, `${e.id}.${f}`);
  const idea = { ...cleanItem({ id: 'nt', kind: 'note', title: 'Pack', notes: 'Adapters', date: '2026-10-04' }), date: '2026-10-04' };
  assert.equal(byId(shareView({ ...plan, items: [...items, idea] }, { details: {} }), 'nt')[0].notes, 'Adapters', 'a note keeps its own words');
  const every = shareView(plan, { details: { address: true, refs: true, people: true, notes: true, costs: true, links: true } });
  const din = byId(every, 'din')[0];
  assert.equal(din.reservedAs, 'Mia');
  assert.equal(din.notes, 'Ask for the prawns');
  assert.deepEqual(din.cost, { amount: 120, estimate: null, paidBy: '' });
  assert.deepEqual(byId(every, 'fl')[0].cost, { amount: 640, estimate: null, paidBy: 'Mia Alvarez' });
  assert.deepEqual(byId(every, 'ht')[0].cost, { amount: null, estimate: 900, paidBy: '' });
  assert.deepEqual(din.facts, [['Party of', '4']], 'the ticket\'s own lines stay whatever is switched');
  assert.equal(din.until, '21:30');
});

test('a ticked-off object is left out everywhere, a stay on every night it covers', () => {
  const v = shareView(plan, { ...shareDefaults(), leave: ['ht', 'idea'] });
  assert.equal(byId(v, 'ht').length, 0);
  assert.equal(v.unscheduled.length, 0);
  assert.equal(v.left, 2);
  assert.equal(v.count, 9);
});

test('a stay: check-in on its first day, its nights, check-out on its last', () => {
  const v = shareView(plan, shareDefaults());
  const spans = v.days.map((d) => [d.day, d.entries.filter((e) => e.id === 'ht').map((e) => `${e.span}:${e.time}`).join()]);
  assert.deepEqual(spans, [['2026-10-03', 'start:15:00'], ['2026-10-04', 'middle:'], ['2026-10-05', 'middle:'], ['2026-10-06', 'end:11:00']]);
  const first = byId(v, 'ht')[0];
  assert.equal(first.nights, 3);
  assert.equal(first.checkOut, '2026-10-06');
  assert.equal(first.checkOutTime, '11:00');
  assert.equal(first.ref, 'HAP-4471');
  assert.equal(v.days[1].entries[0].id, 'ht', 'the nights come first in the day');
  const mid = byId(v, 'ht')[1];
  assert.equal(mid.ref, undefined, 'the nights between carry the name only');
});

test('a round trip\'s return shows its outbound\'s reference and no second cost', () => {
  const v = shareView(plan, { details: { refs: true, costs: true } });
  const back = byId(v, 'back')[0];
  assert.equal(back.ref, 'QX81ZP');
  assert.equal(back.cost, undefined);
});

test('a range of days: only those days, turned round when given backwards, kept inside the plan', () => {
  const v = shareView(plan, { ...shareDefaults(), from: '2026-10-05', to: '2026-10-04' });
  assert.deepEqual(v.days.map((d) => d.day), ['2026-10-04', '2026-10-05']);
  assert.equal(v.from, '2026-10-04');
  const out = shareView(plan, { ...shareDefaults(), from: '2025-01-01', to: '2030-01-01' });
  assert.equal(out.from, days[0]);
  assert.equal(out.to, days[3]);
  const list = shareList(plan, { from: '2026-10-05', to: '2026-10-06' });
  assert.deepEqual(list.days.map((d) => d.day), ['2026-10-05', '2026-10-06']);
  assert.equal(list.days[0].objects[0].id, 'ht', 'a stay from before the range is listed once, on the range\'s first day');
  assert.deepEqual(list.allDays, days);
});

test('a day\'s order: the nights first, then untimed by hand order, then by time; the line keeps its order', () => {
  const v = shareView(plan, shareDefaults());
  assert.deepEqual(v.days[1].entries.map((e) => e.id), ['ht', 'mus', 'din']);
  assert.deepEqual(v.days[2].entries.map((e) => e.id), ['ht', 'cal', 'free']);
  const free = byId(v, 'free')[0];
  assert.equal(free.title, 'Free time', 'a time block with no label takes its type\'s');
  assert.equal(free.label, 'Free time');
  assert.equal(free.until, '16:00');
  assert.equal(free.icon, 'face-smile', 'a marker wears its type\'s icon');
  assert.equal(byId(v, 'rest')[0].icon, 'clock', 'or the clock when its type gives none');
  assert.deepEqual(v.unscheduled.map((e) => e.id), ['idea']);
});

test('the phases: each day says its phase, and the first printed day of a phase says it starts', () => {
  const v = shareView(plan, { from: '2026-10-04' });
  assert.deepEqual(v.days.map((d) => [d.phase && d.phase.label, d.phaseStarts]), [['Trip', true], ['Trip', false], ['Trip', false]]);
  const none = shareView({ ...plan, bands: [] }, {});
  assert.ok(none.days.every((d) => d.phase === null && !d.phaseStarts));
});

test('a day with nothing left on it is not printed; an empty plan prints nothing', () => {
  const v = shareView(plan, { leave: ['ht', 'cal', 'free'] });
  assert.ok(!v.days.some((d) => d.day === '2026-10-05'));
  assert.deepEqual(shareView({}, {}), { from: null, to: null, details: { address: false, refs: false, people: false, notes: false, costs: false, links: false }, days: [], joints: [], unscheduled: [], people: [], dayCount: 0, total: 0, count: 0, left: 0 });
});

test('the markers between the days: at the head, between two days and at the end, in line order', () => {
  const v = shareView(plan, shareDefaults());
  assert.deepEqual(v.joints.map((j) => [j.place, j.after, j.next, j.entries.map((e) => e.id).join()]),
    [['head', '', null, 'meet'], ['between', '2026-10-04', '2026-10-05', 'rest'], ['end', '2026-10-06', null, 'home']]);
  const home = byId(v, 'home')[0];
  assert.equal(home.title, 'Rest', 'a marker with no label takes its type\'s');
  assert.equal(home.label, 'Rest');
  assert.equal(byId(v, 'rest')[0].notes, undefined, 'its note follows the Notes switch');
  assert.equal(byId(shareView(plan, { details: { notes: true } }), 'rest')[0].notes, 'No plans');
  const list = shareList(plan, shareDefaults());
  assert.deepEqual(list.joints.map((j) => [j.place, j.objects.map((o) => o.id).join()]), [['head', 'meet'], ['between', 'rest'], ['end', 'home']]);
});

test('a marker between the days: unticked is left out, and so is one outside the range', () => {
  const v = shareView(plan, { ...shareDefaults(), leave: ['rest'] });
  assert.equal(byId(v, 'rest').length, 0);
  assert.deepEqual(v.joints.map((j) => j.place), ['head', 'end']);
  assert.equal(v.left, 1);
  const mid = shareView(plan, { ...shareDefaults(), from: '2026-10-04', to: '2026-10-05' });
  assert.deepEqual(mid.joints.map((j) => j.entries[0].id), ['rest'], 'only the joint with both its days in the range');
  assert.equal(mid.left, 0, 'outside the range is not counted as unticked');
  const edge = shareView(plan, { ...shareDefaults(), from: '2026-10-05' });
  assert.deepEqual(edge.joints.map((j) => j.entries[0].id), ['home'], 'a range starting later has no head, and the joint before its first day is outside');
  assert.deepEqual(shareList(plan, { to: '2026-10-04' }).joints.map((j) => j.place), ['head']);
});

test('a stay\'s kind of accommodation follows its place, on its first day only', () => {
  const v = shareView(plan, shareDefaults());
  const [first, ...rest] = byId(v, 'ht');
  assert.equal(first.lodging, 'Double');
  assert.ok(rest.every((e) => !e.lodging));
  assert.deepEqual(byId(v, 'din')[0].facts, [['Party of', '4']]);
});

// The shared link's page: the same rule as Print, worded as plain text for the server (plan-share-link.md).
const say = {
  title: 'Lisbon in October', when: 'Saturday, October 3 to Tuesday, October 6',
  dayHeading: (day, n, total) => `${day} (day ${n} of ${total})`, jointHeading: (j) => `joint ${j.after || 'head'}`, unscheduledHeading: () => 'Not on a day yet',
  time: (t) => t, longDay: (d) => d, money: (n) => `$${n}`, later: (n) => `+${n} days`, list: (a) => a.join(' and '), nights: (n) => `${n} nights`,
};
const docOf = (details, extra = {}) => { const v = shareView(plan, { ...shareDefaults('share'), details: { ...shareDefaults('share').details, ...details }, ...extra }); return shareDocument(v, say); };
const rowsOf = (document) => document.sections.flatMap((s) => s.rows);

test('a shared page with nothing switched on shows the plan only: days, times, titles and places', () => {
  const d = docOf({});
  assert.equal(d.title, 'Lisbon in October');
  assert.ok(d.sections.length >= 3 && d.sections.every((s) => s.heading && s.rows.length));
  assert.deepEqual([...new Set(rowsOf(d).flatMap((r) => r.blocks.map((b) => b.kind)))], ['plan']);
  const text = JSON.stringify(d);
  for (const secret of ['Mia', 'prawns', '640', '900', 'Rua 1 de Dezembro 123', 'Av. Almirante Reis 1', 'Seat', 'Class']) assert.ok(!text.includes(secret), `${secret} stays out`);
});

test('each detail switched on adds only its own blocks, tagged with its kind: fields, and a note as a paragraph', () => {
  for (const [on, kind, needle, type] of [['address', 'address', 'Rua 1 de Dezembro 123', 'field'], ['refs', 'refs', 'Mia', 'field'], ['notes', 'notes', 'prawns', 'paragraph'], ['costs', 'costs', '640', 'field'], ['people', 'people', 'For ', 'field']]) {
    const d = docOf({ [on]: true });
    const blocks = rowsOf(d).flatMap((r) => r.blocks);
    assert.ok(blocks.some((b) => b.kind === kind && b.type === type && b.text.includes(needle)), `${on} adds a ${kind} ${type} with ${needle}`);
    assert.ok(blocks.every((b) => b.kind === 'plan' || b.kind === kind), `${on} adds nothing else`);
  }
  const fields = rowsOf(docOf({ address: true })).flatMap((r) => r.blocks).filter((b) => b.kind === 'address');
  assert.ok(fields.length && fields.every((b) => b.label === 'Address'), 'an address is a field labelled Address');
});

// The document is the server's one shape (server/page-share.js, cleanDocument): every detail on, nothing changed by the check.
test('the shared page is accepted by the server as it is built', () => {
  const require = createRequire(import.meta.url);
  const { cleanDocument } = require('../../../server/page-share.js');
  const all = ['plan', 'address', 'refs', 'people', 'notes', 'costs'];
  const d = docOf({ address: true, refs: true, people: true, notes: true, costs: true });
  assert.deepEqual(cleanDocument(d, all, []), JSON.parse(JSON.stringify(d)), 'kept exactly as built');
  const plain = cleanDocument(d, ['plan'], []);
  assert.ok(rowsOf(plain).every((r) => r.blocks.every((b) => b.kind === 'plan')), 'with only the plan on, the server drops the rest too');
});

test('a note\'s Markdown becomes the blocks the page\'s notes() makes (host.share.blocks), else one paragraph', () => {
  const md = (t) => [{ type: 'paragraph', kind: 'notes', text: [{ text: t.slice(0, 6), marks: ['bold'] }] }, { type: 'list', kind: 'notes', items: [{ text: 'one' }] }];
  const v = shareView(plan, { ...shareDefaults('share'), details: { ...shareDefaults('share').details, notes: true } });
  const d = shareDocument(v, { ...say, notes: md });
  const notes = rowsOf(d).flatMap((r) => r.blocks).filter((b) => b.kind === 'notes');
  assert.ok(notes.length >= 2 && notes.some((b) => b.type === 'list'), 'the blocks notes() made are used');
  const { cleanDocument } = createRequire(import.meta.url)('../../../server/page-share.js');
  assert.doesNotThrow(() => cleanDocument(d, ['plan', 'notes'], []));
  const none = shareDocument(v, { ...say, notes: () => [] });
  assert.ok(rowsOf(none).flatMap((r) => r.blocks).some((b) => b.kind === 'notes' && b.type === 'paragraph'), 'nothing back: one paragraph');
  assert.ok(read('travel.js').includes("notes: (md) => host.share.blocks(md, { kind: 'notes' })"), 'the page hands notes to host.share.blocks');
});

test('a stay is one row on every night with one id, so leaving it out leaves out all of them', () => {
  const nights = rowsOf(docOf({})).filter((r) => r.id === 'ht');
  assert.ok(nights.length >= 3);
  assert.ok(!rowsOf(docOf({}, { leave: ['ht'] })).some((r) => r.id === 'ht'));
});

test('the text is safe for the server: one line where a line is wanted, no HTML, within the limits, valid ids and icons', () => {
  const nasty = { ...cleanItem({ id: 'x1', kind: 'note', title: 'Look <b>here</b>\nnext', notes: `Line one\nLine <script>two</script> ${'z'.repeat(5000)}`, date: '2026-10-04' }), date: '2026-10-04' };
  const v = shareView({ ...plan, items: [...items, nasty] }, { ...shareDefaults('share'), details: { notes: true } });
  const d = shareDocument(v, { ...say, title: `T<i> ${'t'.repeat(400)}` });
  const row = rowsOf(d).find((r) => r.id === 'x1');
  assert.ok(row && !/\n/.test(row.title) && Array.from(row.title).length <= 300);
  assert.ok(row.title.includes('<b>here</b>'), 'a "<" stays as written: the page draws text as text');
  const note = row.blocks.find((b) => b.kind === 'notes');
  assert.ok(note.type === 'paragraph' && Array.from(note.text).length <= 2000 && note.text.includes('<script>two</script>') && note.text.includes('\n'), 'a note keeps its line breaks and its words as written');
  assert.ok(Array.from(d.title).length <= 200 && d.title.startsWith('T<i> '));
  for (const r of rowsOf(d)) {
    assert.match(r.id, /^[A-Za-z0-9_:.-]{1,100}$/);
    if (r.icon !== undefined) assert.match(r.icon, /^[a-z0-9][a-z0-9-]{0,39}$/);
    assert.ok(r.blocks.length <= 100 && r.title.trim() && !/[\n\t]/.test(r.title) && (r.time === undefined || !/[\n\t]/.test(r.time)));
    for (const b of r.blocks) assert.ok(['field', 'paragraph'].includes(b.type) && b.text.trim() && ['plan', 'address', 'refs', 'people', 'notes', 'costs'].includes(b.kind));
  }
  assert.deepEqual(Object.keys(d).sort(), ['sections', 'title', 'when']);
  const { cleanDocument } = createRequire(import.meta.url)('../../../server/page-share.js');
  assert.doesNotThrow(() => cleanDocument(d, ['plan', 'notes'], []), 'the server takes it, tags and long notes and all');
});

test('the days come in order, with what has no day last', () => {
  const d = docOf({});
  const days = d.sections.map((s) => s.heading).filter((h) => /^2026-/.test(h)).map((h) => h.slice(0, 10));
  assert.deepEqual(days, [...days].sort());
  const unscheduled = shareView(plan, shareDefaults('share')).unscheduled.length;
  if (unscheduled) assert.equal(d.sections[d.sections.length - 1].heading, 'Not on a day yet');
});

test('from other tools: off, a pointer is not listed or counted at all; on, it is a title and a time', () => {
  const off = shareList(plan, { ...shareDefaults('share') });
  const on = shareList(plan, { ...shareDefaults('share'), details: { ...shareDefaults('share').details, links: true } });
  const count = (l) => [...l.days.flatMap((x) => x.objects), ...l.joints.flatMap((x) => x.objects), ...l.unscheduled].length;
  assert.ok(count(on) >= count(off));
  assert.ok(![...off.days.flatMap((x) => x.objects)].some((o) => /^from /.test(o.label)));
});

// The page's wiring: Print is the standard action in the title bar's menu (host.standard.set), the sheet is the SDK's editor,
// and the print view and the sheet's summary both come from shareView.
test('the page: Print through host.standard, the sheet through host.ui.editor, the view from shareView', () => {
  const js = read('travel.js');
  const html = read('travel.html');
  assert.match(js, /host\.standard\.set\(\{ print: \{ run: preparePrint \}/, 'Print is the host\'s standard menu entry');
  assert.match(js, /share: \{ run: openShare, permission: 'share' \}/, 'Share is the standard entry for people with the share permission');
  assert.match(js, /host\.share\.page\(\{ title: 'Share this itinerary', list: shareKinds\(\)/, 'the host\'s one share sheet');
  assert.ok(js.includes('shareDocument(v,') && js.includes("own || 'Itinerary'"), 'the page is the shared document, titled by the plan\'s own title only');
  assert.match(js, /host\.on\('printed', endPrint\)/, 'the page is put back once printed');
  assert.match(js, /host\.ui\.editor\(\$\('print-dialog'\)/, 'the sheet is the SDK\'s editor window');
  assert.ok(html.includes('<dialog id="print-dialog" class="sdk-editor"></dialog>'));
  assert.ok(html.includes('<template id="tpl-print-sheet">') && html.includes('<section id="print" class="print-view tdoc"'));
  assert.ok((js.match(/shareView\(/g) || []).length >= 2, 'the summary and the printed page use the one rule');
  assert.ok(!/fetch\(|host\.storage\.(get|list)\(/.test(js.slice(js.indexOf('// --- Print'), js.indexOf('// --- end of Print and Share'))), 'printing reads nothing more');
});

if (failures) { console.log(`${failures} failed`); process.exit(1); }
console.log('check-travel-share: ok');
