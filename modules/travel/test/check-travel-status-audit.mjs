#!/usr/bin/env node
/*
 * check-travel-status-audit.mjs -- an object's status (issue #12) and the plan's rule-based audit (issue #65): travel-lib.js,
 * travel-lib-status.js and travel-lib-audit.js run on their own with the two date helpers a page gets from the SDK. That cleanItem
 * keeps a known status and drops anything else (an object with none is stored as it always was), the status filter and its
 * counts, and each audit rule on sample plans: a night with no stay, a journey that leaves from somewhere it never got to, a
 * booking with no day or no reference, a marked object that has a reference now, and that the audit stays quiet on a plan that
 * is fine. Then the page's wiring read from travel.js and travel.html. Exits 1 on any failure.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (n) => fs.readFileSync(path.join(ROOT, 'modules', 'travel', 'src', n), 'utf8');
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
const src = [read('travel-lib.js'), read('travel-lib-audit.js'), read('travel-lib-status.js')].join('\n');
const lib = new Function('ymd', 'parseYmd', `${src}\nreturn { cleanItem, STATUSES, STATUS_INFO, statusHit, statusCounts, canHaveStatus, actionRequired, auditPlan, auditRows, auditWords };`)(ymd, parseYmd);
const { cleanItem, STATUSES, STATUS_INFO, statusHit, statusCounts, actionRequired, auditPlan, auditRows, auditWords } = lib;

let failures = 0;
const test = (name, fn) => {
  try { fn(); console.log(`ok - ${name}`); } catch (err) { failures += 1; console.log(`not ok - ${name}\n  ${err.message}`); }
};
const days = (a, b) => { const out = []; for (let d = parseYmd(a); ymd(d) <= b; d.setDate(d.getDate() + 1)) out.push(ymd(d)); return out; };
const rules = (list) => list.map((f) => `${f.rule}:${f.id || f.date}`);

// --- status ---------------------------------------------------------------------------------------------------------------------

test('three statuses, each with an icon and a word', () => {
  assert.deepEqual(STATUSES, ['action', 'tentative', 'locked']);
  for (const s of STATUSES) assert.ok(STATUS_INFO[s].label && STATUS_INFO[s].icon && STATUS_INFO[s].tone, s);
  assert.deepEqual(STATUSES.map((s) => STATUS_INFO[s].label), ['Action required', 'Tentative', 'Locked in']);
});
test('cleanItem keeps a known status and drops anything else', () => {
  for (const s of STATUSES) assert.equal(cleanItem({ id: 'a', kind: 'stop', title: 'Museum', status: s }).status, s);
  for (const bad of ['', 'Locked', 'done', 3, null, { s: 1 }]) assert.equal('status' in cleanItem({ id: 'a', kind: 'stop', title: 'Museum', status: bad }), false, String(bad));
});
test('an object with no status is stored as it always was (no new key)', () => {
  const before = cleanItem({ id: 'a', kind: 'journey', mode: 'flight', title: 'TP 205', date: '2026-10-02' });
  assert.equal('status' in before, false);
  const marked = cleanItem({ ...before, status: 'tentative' });
  const cleared = cleanItem({ ...marked, status: '' });
  assert.equal(JSON.stringify(cleared), JSON.stringify(before), 'clearing a status gives the same object back');
  assert.equal(JSON.stringify(cleanItem(marked)), JSON.stringify(marked), 'cleaning again changes nothing');
});
test('a marker on the plan never has a status', () => {
  assert.equal('status' in cleanItem({ id: 'b', kind: 'block', type: 'free', date: '2026-10-02', status: 'action' }), false);
  assert.equal('status' in cleanItem({ id: 'c', kind: 'lane', type: 'travel', after: '2026-10-02', status: 'locked' }), false);
});
test('the status filter: every object, one status, or none', () => {
  const a = { id: 'a', kind: 'stop', status: 'action' };
  const n = { id: 'n', kind: 'note' };
  const m = { id: 'm', kind: 'block' };
  assert.ok(statusHit('', a) && statusHit('', n) && statusHit('', m));
  assert.ok(statusHit('action', a) && !statusHit('locked', a) && !statusHit('action', n));
  assert.ok(statusHit('none', n) && !statusHit('none', a) && !statusHit('none', m), 'a marker is not "no status"');
  assert.deepEqual(statusCounts([a, n, m, { id: 'x', kind: 'stay', status: 'locked' }]), { action: 1, tentative: 0, locked: 1, none: 1 });
});

test('the objects marked Action required, by day, no day last; never a marker', () => {
  const list = [
    { id: 'c', kind: 'stop', title: 'C', status: 'action' },
    { id: 'b', kind: 'stay', title: 'B', date: '2026-10-05', status: 'action' },
    { id: 'a', kind: 'journey', title: 'A', date: '2026-10-02', time: '09:00', status: 'action' },
    { id: 'd', kind: 'stop', title: 'D', date: '2026-10-01', status: 'tentative' },
    { id: 'm', kind: 'block', type: 'free', date: '2026-10-01', status: 'action' },
  ];
  assert.deepEqual(actionRequired(list).map((i) => i.id), ['a', 'b', 'c']);
  assert.deepEqual(actionRequired(null), []);
});

// --- the audit --------------------------------------------------------------------------------------------------------------

const flight = (id, date, from, to, more = {}) => ({ id, kind: 'journey', mode: 'flight', title: `${from} to ${to}`, date, from, to, confirm: 'ABC123', ...more });
const train = (id, date, from, to, more = {}) => ({ id, kind: 'journey', mode: 'train', title: `Train ${from} to ${to}`, date, from, to, confirm: 'T1', ...more });
const stay = (id, date, checkOut, more = {}) => ({ id, kind: 'stay', title: `Hotel ${id}`, date, checkOut, confirm: 'H1', ...more });
const trip = days('2026-10-01', '2026-10-10');

test('a plan with nothing missing has no findings', () => {
  const items = [
    flight('f1', '2026-10-01', 'New York', 'Lisbon', { fromCode: 'JFK', toCode: 'LIS' }),
    stay('s1', '2026-10-02', '2026-10-05'),
    train('t1', '2026-10-05', 'Lisbon Santa Apolonia', 'Porto'),
    stay('s2', '2026-10-05', '2026-10-09'),
    flight('f2', '2026-10-09', 'Porto', 'New York', { fromCode: 'OPO', toCode: 'JFK' }),
    { id: 'n1', kind: 'note', title: 'Pack adapters' },
    { id: 'p1', kind: 'stop', title: 'Belem Tower', date: '2026-10-03' },
  ];
  assert.deepEqual(auditPlan(items, trip), []);
});
test('a night with no stay, inside the stays, is one finding per run of nights', () => {
  const items = [stay('s1', '2026-10-02', '2026-10-04'), stay('s2', '2026-10-06', '2026-10-07'), stay('s3', '2026-10-08', '2026-10-10')];
  const got = auditPlan(items, trip).filter((f) => f.rule === 'night');
  assert.deepEqual(got.map((f) => [f.date, f.nights]), [['2026-10-04', 2], ['2026-10-07', 1]]);
  assert.equal(auditWords(got[0], { day: (d) => d }).title, 'No stay for 2 nights from 2026-10-04');
  assert.equal(auditWords(got[1], { day: (d) => d }).title, 'No stay for the night of 2026-10-07');
});
test('the nights before the first stay and after the last are not asked about', () => {
  assert.deepEqual(auditPlan([stay('s1', '2026-10-03', '2026-10-05')], trip), []);
});
test('an overnight journey covers its night; a stay with no check-out lasts until the next', () => {
  const items = [
    stay('s1', '2026-10-01', '2026-10-03'),
    { ...train('t1', '2026-10-03', 'Paris', 'Rome'), time: '21:00', minutes: 13 * 60 },
    stay('s2', '2026-10-04', null),
    stay('s3', '2026-10-07', '2026-10-09'),
  ];
  assert.deepEqual(auditPlan(items, trip).filter((f) => f.rule === 'night'), []);
});
test('a journey that leaves from somewhere the one before never got to', () => {
  const items = [flight('f1', '2026-10-01', 'New York', 'Lisbon'), train('t1', '2026-10-05', 'Porto', 'Madrid')];
  const got = auditPlan(items, trip);
  assert.deepEqual(rules(got), ['transfer:t1']);
  const w = auditWords(got[0], { item: (id) => items.find((i) => i.id === id), day: (d) => d });
  assert.equal(w.title, 'How do you get from Lisbon to Porto?');
});
test('the same place by code, or one name inside the other, is no gap', () => {
  assert.deepEqual(auditPlan([flight('f1', '2026-10-01', 'A', 'B', { toCode: 'LIS' }), flight('f2', '2026-10-03', 'C', 'D', { fromCode: 'LIS' })], trip), []);
  assert.deepEqual(auditPlan([flight('f1', '2026-10-01', 'New York', 'Lisbon'), train('t1', '2026-10-03', 'Lisbon (Oriente)', 'Porto')], trip), []);
  assert.deepEqual(auditPlan([flight('f1', '2026-10-01', 'New York', 'São Paulo'), flight('f2', '2026-10-03', 'Sao Paulo', 'Lima')], trip), []);
});
test('nothing is said when the two cannot be compared, or a car or local ride is between', () => {
  assert.deepEqual(auditPlan([flight('f1', '2026-10-01', '', '', { toCode: 'LIS' }), train('t1', '2026-10-03', 'Porto', 'Madrid')], trip), [], 'a code against a name');
  assert.deepEqual(auditPlan([flight('f1', '2026-10-01', 'New York', ''), train('t1', '2026-10-03', 'Porto', 'Madrid')], trip), [], 'no arrival');
  const car = { id: 'c1', kind: 'journey', mode: 'car', title: 'Rental car', date: '2026-10-02', confirm: 'CAR1' };
  assert.deepEqual(auditPlan([flight('f1', '2026-10-01', 'New York', 'Lisbon'), car, train('t1', '2026-10-05', 'Porto', 'Madrid')], trip), [], 'a car may be the way');
  const taxi = { id: 'x1', kind: 'journey', mode: 'taxi', title: 'Taxi', date: '2026-10-01', from: 'Airport', to: 'Hotel' };
  assert.deepEqual(auditPlan([flight('f1', '2026-10-01', 'New York', 'Lisbon'), taxi, train('t1', '2026-10-05', 'Lisbon', 'Porto')], trip), [], 'a taxi is local');
});
test('a booking with no day, while the plan has days', () => {
  const items = [stay('s1', null, null), flight('f1', '2026-10-01', 'A', 'B')];
  assert.deepEqual(rules(auditPlan(items, trip)), ['undated:s1']);
  assert.deepEqual(auditPlan([stay('s1', null, null)], []), [], 'a plan with no days yet is not asked about days');
});
test('a booking with no reference, unless it is marked Locked in; a return is the outbound\'s booking', () => {
  const items = [
    flight('f1', '2026-10-01', 'A', 'B', { confirm: '' }),
    flight('f2', '2026-10-09', 'B', 'A', { confirm: '', legOf: 'f1' }),
    stay('s1', '2026-10-01', '2026-10-09', { confirm: '', status: 'locked' }),
    { id: 'x1', kind: 'journey', mode: 'taxi', title: 'Taxi', date: '2026-10-01' },
    { id: 'p1', kind: 'stop', title: 'Museum', date: '2026-10-02' },
  ];
  assert.deepEqual(rules(auditPlan(items, trip)), ['unbooked:f1']);
});
test('a marked object with a reference now is offered Locked in; its status is not changed', () => {
  const items = [stay('s1', '2026-10-01', '2026-10-09', { status: 'action' }), flight('f1', '2026-10-01', 'A', 'B', { status: 'locked' }), flight('f2', '2026-10-09', 'B', 'A', { status: 'tentative', legOf: 'f1', confirm: '' })];
  const got = auditPlan(items, trip);
  assert.deepEqual(rules(got), ['booked:s1', 'booked:f2']);
  assert.equal(items[0].status, 'action');
  assert.match(auditWords(got[0], { item: (id) => items.find((i) => i.id === id) }).sub, /marked Action required\. Locked in\?$/);
});
test('the findings are in day order, with no day last; bad input is no finding', () => {
  const items = [stay('s1', null, null), flight('f1', '2026-10-05', 'A', 'B', { confirm: '' }), flight('f0', '2026-10-02', 'C', 'D', { confirm: '' })];
  assert.deepEqual(rules(auditPlan(items, trip)), ['unbooked:f0', 'transfer:f1', 'unbooked:f1', 'undated:s1']);
  assert.deepEqual(auditPlan(null, null), []);
  assert.deepEqual(auditPlan([null, 3, {}], trip), []);
});

test('one row per object: its gaps in one line, in rule order; nights and transfers stay a row each', () => {
  const items = [
    stay('s1', null, null, { confirm: '' }),
    flight('f1', '2026-10-01', 'New York', 'Lisbon', { confirm: '' }),
    train('t1', '2026-10-05', 'Porto', 'Madrid', { confirm: '' }),
    stay('s2', '2026-10-01', '2026-10-03'),
    stay('s3', '2026-10-04', '2026-10-06', { status: 'action' }),
  ];
  const rows = auditRows(auditPlan(items, trip));
  assert.deepEqual(rows.map((r) => r.key), ['object:f1', 'night:2026-10-03', 'object:s3', 'transfer:t1', 'object:t1', 'object:s1']);
  const s1 = rows.find((r) => r.id === 's1');
  assert.deepEqual(s1.rules, ['undated', 'unbooked']);
  const item = (id) => items.find((i) => i.id === id);
  assert.equal(auditWords(s1, { item }).sub, 'Not on a day yet · No booking reference yet');
  assert.equal(auditWords(s1, { item }).title, 'Hotel s1');
  assert.equal(auditWords(rows.find((r) => r.id === 'f1'), { item, day: (d) => d }).sub, '2026-10-01 · No booking reference yet');
  assert.equal(auditWords(rows.find((r) => r.key === 'object:s3'), { item, day: (d) => d }).sub, '2026-10-04 · Marked Action required, and has a booking reference now. Locked in?');
  assert.deepEqual(auditRows(null), []);
});

// --- the page's wiring --------------------------------------------------------------------------------------------------------

const js = read('travel.js');
const html = read('travel.html');
const has = (text, needle, what) => assert.ok(text.includes(needle), what || needle);
test('the card, the menu, the editor and the toolbar use the status', () => {
  has(js, 'statusChipInto(el, item)', 'the card draws its chip');
  has(js, "label: 'Mark as'", 'the "..." menu marks it');
  has(html, 'id="f-status"', 'the editor has the field');
  for (const s of STATUSES) has(html, `<option value="${s}">${STATUS_INFO[s].label}</option>`, `the editor says ${s} in the same words`);
  has(js, "type: 'chips', id: 'plan-status'", 'the toolbar filters by it');
});
test('the Decisions view: Action required above the gaps, and the count is what is open', () => {
  has(js, "section(body, 'Action required')");
  has(js, "section(body, 'Gaps to check')");
  assert.ok(js.indexOf('if (marked.length) renderActionRequired(body, marked);') < js.indexOf('if (gaps.length) renderGaps(body, gaps);'), 'Action required comes before the gaps');
  has(js, 'auditRows(auditPlan(plan.list(), plan.days()))', 'one gap row per object');
  has(js, 'const openCount = () => openDecisions().length + (state.loaded ? actionRequired(plan.list()).length : 0);', 'open polls and tasks plus what is marked Action required, never the gaps');
  has(js, 'Decisions (${open} open)');
});

if (failures) { console.log(`check-travel-status-audit: ${failures} failed`); process.exit(1); }
console.log('check-travel-status-audit: OK');
