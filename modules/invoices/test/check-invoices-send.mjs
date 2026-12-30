#!/usr/bin/env node
/*
 * check-invoices-send.mjs -- Invoices' Send, numbers, payments and Void (plan-timesheets-invoicing.md step 5; risks 1 and 2):
 *  - Send freezes everything into the invoice (number, days, client's and business's details, lines, rates, taxes, totals), and a
 *    later rate change, a renamed or removed client, or an edited or deleted time entry leaves it as sent;
 *  - two sends at once get two different numbers, against the server's own storage version check (server/module-data.js);
 *  - the number's prefix, year and padding, and a new year does not restart the running number;
 *  - a void invoice keeps its number and frees what it billed; a sent invoice can't be deleted, nor changed but for its payments,
 *    notes and state;
 *  - payments: more than is left is refused, Paid at the total, Sent again when one is removed;
 *  - a draft with no lines or a zero total can't be sent; Send needs "issue";
 *  - the summary still maps no amount, and the guards hold the counter's shape.
 * Exits 1 on failure.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const lib = new Function(`${read('../src/invoices-lib.js')}\n${read('../src/invoices-lib-money.js')}\nreturn { COUNTER_KEY, invoiceNumber, takeNumber, addDays, daysBetween, sendProblem, issueInvoice, invoiceValue, cleanInvoice, invoiceNow, offersFor, billedRefs, lineOf, addPayment, removePayment, voidInvoice, frozenProblem, standing, paidCents, leftCents, totalsOf, pointerKey };`)();
const raw = JSON.parse(read('../module.json'));
const page = read('../src/invoices.js');

let n = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const allInts = (v, at = 'value') => {
  if (Array.isArray(v)) v.forEach((x, i) => allInts(x, `${at}[${i}]`));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) allInts(x, `${at}.${k}`);
  else if (typeof v === 'number') assert.ok(Number.isSafeInteger(v) || at.endsWith('.percent'), `${at} is a whole number (${v})`);
};

const ref = (module, kind, id) => ({ module, kind, id, scope: 'space', space: 'S1' });
const TIME = (id, person, minutes, when, extra = {}) => ({ ref: ref('timesheets', 'time', id), title: `Work ${id}`, when, minutes, person, billable: true, ...extra });
const COST = (id, amount, when) => ({ ref: ref('budget', 'cost', id), title: `Cost ${id}`, when, amount, done: true, billable: true });
const ACME = { id: 'c1', name: 'Acme', contact: 'Jo', email: 'jo@acme.test', address: '1 Road\nTown', taxId: 'GB1', currency: '', rate: null };
const SETTINGS = { businessName: 'Coffee Studio', businessAddress: '2 Lane', businessTaxId: 'VAT9', numberPrefix: 'INV-', daysToPay: 30 };
const pricing = (o = {}) => ({ client: ACME, rates: new Map([['u-ana', { amount: 8550 }]]), currency: 'USD', envCurrency: 'USD', spaceCurrency: 'USD', from: '2026-12-01', to: '2026-12-31', ...o });
const SOURCES = [TIME('t1', 'u-ana', 50, '2026-12-03'), TIME('t2', 'u-ana', 90, '2026-12-04'), COST('k1', 120.5, '2026-12-05')];

// A draft billing all three sources, with VAT, as the page makes it.
function draft() {
  const offers = lib.offersFor(SOURCES, pricing());
  const lines = offers.map((o, i) => lib.lineOf(o, `l${i}`));
  return lib.cleanInvoice('i1', lib.invoiceValue({ id: 'i1', state: 'draft', client: 'c1', clientName: 'Acme', currency: 'USD', from: '2026-12-01', to: '2026-12-31', lines, taxes: [{ label: 'VAT', percent: 20 }], payments: [], notes: 'Pay by transfer' }));
}
// Send as the page does: the lines as they stand now, then the stored value read back.
function send(inv, number = 1, issued = '2026-12-10', o = {}) {
  const now = lib.invoiceNow(inv, SOURCES, pricing());
  const sent = lib.issueInvoice(inv, { lines: now.lines, client: o.client === undefined ? ACME : o.client, settings: o.settings || SETTINGS, number, issued });
  return lib.cleanInvoice(inv.id, lib.invoiceValue(sent));
}

test('Send freezes the number, the days, who it is billed to and from, the lines, the taxes and the totals', () => {
  const d = draft();
  assert.deepEqual(d.totals, { subtotal: 7125 + 12825 + 12050, tax: 6400, total: 38400 });
  const s = send(d, 14);
  assert.equal(s.state, 'sent');
  assert.equal(s.number, 'INV-2026-0014');
  assert.equal(lib.invoiceValue(s).title, 'INV-2026-0014', 'the title other modules show is the number');
  assert.equal(s.issued, '2026-12-10');
  assert.equal(s.due, '2027-01-09', 'issued plus 30 days to pay');
  assert.deepEqual(s.billedTo, { name: 'Acme', contact: 'Jo', email: 'jo@acme.test', address: '1 Road\nTown', taxId: 'GB1' });
  assert.deepEqual(s.business, { name: 'Coffee Studio', address: '2 Lane', taxId: 'VAT9' });
  assert.deepEqual(s.totals, { subtotal: 32000, tax: 6400, total: 38400 });
  assert.deepEqual(s.taxes, [{ label: 'VAT', percent: 20, amount: 6400 }], 'each tax keeps the amount it was sent with');
  assert.deepEqual(s.lines.map((l) => [l.minutes, l.rate, l.amount]), [[50, 8550, 7125], [90, 8550, 12825], [undefined, undefined, 12050]]);
  assert.equal(s.currency, 'USD');
  assert.deepEqual(s.payments, []);
  assert.equal(s.notes, 'Pay by transfer');
  allInts(lib.invoiceValue(s));
});
test('risk 2: a rate change, a renamed or removed client, an edited or deleted time entry leave a sent invoice as sent', () => {
  const s = send(draft(), 1);
  const before = JSON.stringify(lib.invoiceNow(s, SOURCES, pricing()));
  const changed = [
    lib.invoiceNow(s, SOURCES, pricing({ rates: new Map([['u-ana', { amount: 20000 }]]) })), // the person's rate changed
    lib.invoiceNow(s, SOURCES, pricing({ client: { ...ACME, name: 'Acme Ltd', rate: 99900 } })), // the client renamed, given a rate
    lib.invoiceNow(s, SOURCES, pricing({ client: null })), // the client removed
    lib.invoiceNow(s, [TIME('t1', 'u-ana', 600, '2026-12-03'), SOURCES[2]], pricing()), // t1 edited to 10 hours, t2 deleted
    lib.invoiceNow(s, [], pricing(), false), // nothing readable at all
  ];
  for (const c of changed) assert.equal(JSON.stringify(c), before);
  // Even a later change to the tax arithmetic can't move it: the stored totals and tax amounts are what is read.
  const tampered = lib.cleanInvoice('i1', { ...lib.invoiceValue(s), totals: { subtotal: 32000, tax: 6400, total: 38400 }, taxes: [{ label: 'VAT', percent: 20, amount: 6400 }] });
  assert.deepEqual(lib.invoiceNow(tampered, [], null).totals.taxes, [{ label: 'VAT', percent: 20, amount: 6400 }]);
  assert.equal(lib.invoiceValue(s).billedTo.name, 'Acme', 'the client\'s name as of Send');
  // While a draft, it follows its sources (the contrast).
  const d = draft();
  assert.notEqual(lib.invoiceNow(d, SOURCES, pricing({ rates: new Map([['u-ana', { amount: 20000 }]]) })).totals.total, d.totals.total);
});
test('a sent invoice can change only its payments, notes and state; it is never deleted, never a draft again', () => {
  const s = send(draft(), 1);
  const store = (x) => lib.cleanInvoice('i1', lib.invoiceValue(x));
  assert.equal(lib.frozenProblem(s, store({ ...s, notes: 'Thanks' })), null, 'notes may change');
  assert.equal(lib.frozenProblem(s, store(lib.addPayment(s, { id: 'p1', day: '2026-12-11', amount: 100 }).invoice)), null, 'a payment may be added');
  assert.match(lib.frozenProblem(s, store({ ...s, lines: s.lines.slice(1) })), /can't be changed/);
  assert.match(lib.frozenProblem(s, store({ ...s, taxes: [] })), /can't be changed/);
  assert.match(lib.frozenProblem(s, store({ ...s, number: 'INV-2026-0099', title: 'INV-2026-0099' })), /can't be changed/);
  assert.match(lib.frozenProblem(s, store({ ...s, due: '2027-03-01' })), /can't be changed/);
  assert.match(lib.frozenProblem(s, store({ ...s, billedTo: { name: 'Other' } })), /can't be changed/);
  assert.match(lib.frozenProblem(s, store({ ...s, state: 'draft' })), /back to a draft/);
  assert.match(lib.frozenProblem(s, null), /never deleted/);
  assert.match(lib.frozenProblem(s, store({ ...s, state: 'paid' })), /reach the total/, 'Paid only when the payments reach the total');
  const v = store(lib.voidInvoice(s, '2026-12-12').invoice);
  assert.match(lib.frozenProblem(v, store({ ...v, state: 'sent' })), /stays void/);
  assert.match(lib.frozenProblem(v, null), /never deleted/);
  assert.equal(lib.frozenProblem(draft(), null), null, 'a draft may be deleted');
  // The page deletes only drafts, and saves every change through frozenProblem.
  assert.match(page, /if \(!found \|\| !canEdit \|\| found\.invoice\.state !== 'draft'\) return;/, 'Delete is refused on a sent invoice');
  assert.match(page, /const frozen = had \? frozenProblem\(had\.invoice, cleanInvoice\(inv\.id, value\)\) : null;/, 'saveInvoice holds the frozen rule');
});

test('the number: the prefix, the year of the issue day, the running number padded to 4; a new year does not restart it', () => {
  assert.equal(lib.invoiceNumber('INV-', '2026-12-10', 1), 'INV-2026-0001');
  assert.equal(lib.invoiceNumber('', '2026-12-10', 14), 'INV-2026-0014', 'no prefix: INV-');
  assert.equal(lib.invoiceNumber('CS/', '2026-01-02', 12345), 'CS/2026-12345', 'past 9999 it keeps counting');
  const a = send(draft(), 41, '2026-12-31');
  const b = send({ ...draft(), id: 'i2' }, 42, '2027-01-01');
  assert.deepEqual([a.number, b.number], ['INV-2026-0041', 'INV-2027-0042']);
  assert.equal(send(draft(), 1, '2026-12-10', { settings: { ...SETTINGS, numberPrefix: 'ACME-' } }).number, 'ACME-2026-0001');
});
test('two sends at once get two different numbers, against the server\'s storage version check', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'invoices-counter-'));
  try {
    const { ModuleData } = require('../../../server/module-data.js');
    const md = new ModuleData(dir);
    const scope = 'environment';
    // What host.storage.get and host.storage.set (with its version) come to on the server: get, and put with `expected`.
    const io = (gate) => ({
      read: async () => { const got = md.get('invoices', scope, lib.COUNTER_KEY); if (gate) await gate(); return got; },
      write: async (value, version) => { try { return md.put('invoices', scope, lib.COUNTER_KEY, value, { expected: version }); } catch (e) { if (e.status === 409) refused += 1; throw e; } },
    });
    let refused = 0;
    // Both read the counter before either writes: the second write is refused (409) and reads again.
    let waiting = [];
    const gate = () => new Promise((resolve) => { waiting.push(resolve); if (waiting.length === 2) { waiting.forEach((r) => r()); waiting = []; } });
    const [x, y] = await Promise.all([lib.takeNumber(io(gate)), lib.takeNumber(io(gate))]);
    assert.equal(refused, 1, 'the second write was refused as stale, then read the counter again');
    assert.notEqual(x, y);
    assert.deepEqual([x, y].sort(), [1, 2]);
    assert.equal(md.get('invoices', scope, lib.COUNTER_KEY).value.next, 3);
    // Five at once: five different numbers.
    const five = await Promise.all([1, 2, 3, 4, 5].map(() => lib.takeNumber(io())));
    assert.equal(new Set(five).size, 5);
    assert.deepEqual(five.slice().sort((p, q) => p - q), [3, 4, 5, 6, 7]);
    // Every try refused: it gives up with a sentence (bounded), and takes nothing.
    const always = { read: async () => ({ value: { next: 1 }, version: 1 }), write: async () => { const e = new Error('stale'); e.status = 409; throw e; } };
    await assert.rejects(lib.takeNumber(always), /did not get a number/);
    // Any other refusal (403: a moderator can't write the environment's counter) is passed on at once.
    let writes = 0;
    await assert.rejects(lib.takeNumber({ read: async () => null, write: async () => { writes += 1; const e = new Error('no'); e.status = 403; throw e; } }), (e) => e.status === 403);
    assert.equal(writes, 1);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('Void keeps the number and the record and frees what it billed; a source on a sent invoice is not offered again', () => {
  const s = send(draft(), 7);
  const others = [s];
  assert.deepEqual(lib.offersFor(SOURCES, { ...pricing(), billed: lib.billedRefs(others, 'new') }), [], 'nothing is offered while it is sent');
  const paid = lib.cleanInvoice('i1', lib.invoiceValue(lib.addPayment(s, { id: 'p', day: '2026-12-11', amount: s.totals.total }).invoice));
  assert.deepEqual(lib.offersFor(SOURCES, { ...pricing(), billed: lib.billedRefs([paid], 'new') }), [], 'nor while it is paid');
  const v = lib.cleanInvoice('i1', lib.invoiceValue(lib.voidInvoice(s, '2026-12-12').invoice));
  assert.equal(v.state, 'void');
  assert.equal(v.number, 'INV-2026-0007', 'it keeps its number');
  assert.equal(lib.invoiceValue(v).title, 'INV-2026-0007');
  assert.equal(v.voided, '2026-12-12');
  assert.deepEqual(v.lines, s.lines, 'and its record');
  assert.deepEqual(v.totals, s.totals);
  assert.deepEqual(lib.offersFor(SOURCES, { ...pricing(), billed: lib.billedRefs([v], 'new') }).map((o) => o.ref.id), ['t1', 't2', 'k1'], 'its sources are offered again');
  assert.equal(lib.voidInvoice(draft(), '2026-12-12').error, 'Only a sent invoice can be made void.');
  assert.equal(lib.voidInvoice(v, '2026-12-13').error, 'Only a sent invoice can be made void.');
  // The page clears the void invoice's links (Timesheets' and Budget's "Invoiced" goes), and links a sent one to its sources.
  assert.match(page, /host\.objects\.setLinks\(invoicePointer\(found\.invoice\.id\), \[\]\)/);
  assert.match(page, /host\.objects\.setLinks\(invoicePointer\(inv\.id\), refs\.slice\(0, LINKS_MAX\)\)/);
  // Every line an invoice may hold is linked: the number the page keeps is not below the lines an invoice may hold.
  const linksMax = Number(/const LINKS_MAX = (\d+);/.exec(page)?.[1]);
  const linesMax = Number(/const MAX_LINES = (\d+);/.exec(read('../src/invoices-lib.js'))?.[1]);
  assert.ok(linesMax >= 200 && linksMax >= linesMax, `LINKS_MAX ${linksMax} must not be below the ${linesMax} lines an invoice may hold`);
});
test('payments: more than is left refused, Paid at the total, Sent again when one is removed; whole cents', () => {
  const s = send(draft(), 1);
  assert.equal(s.totals.total, 38400);
  let r = lib.addPayment(s, { id: 'p1', day: '2026-12-11', amount: 10000, note: 'First' });
  assert.equal(r.invoice.state, 'sent');
  assert.equal(lib.paidCents(r.invoice), 10000);
  assert.equal(lib.leftCents(r.invoice), 28400);
  assert.equal(lib.addPayment(r.invoice, { id: 'p2', day: '2026-12-12', amount: 28401 }).error, 'That is more than is left to pay.');
  assert.equal(lib.addPayment(r.invoice, { id: 'p2', day: '2026-12-12', amount: 0 }).error, 'An amount is above zero.');
  assert.equal(lib.addPayment(r.invoice, { id: 'p2', day: '2026-12-12', amount: 12.5 }).error, 'An amount is above zero.', 'never a fraction of a cent');
  assert.equal(lib.addPayment(r.invoice, { id: 'p2', day: 'soon', amount: 5 }).field, 'day');
  r = lib.addPayment(r.invoice, { id: 'p2', day: '2026-12-12', amount: 28400 });
  assert.equal(r.invoice.state, 'paid');
  const stored = lib.invoiceValue(r.invoice);
  assert.equal(stored.paid, true, 'the summary\'s done reads paid');
  assert.equal(lib.addPayment(lib.cleanInvoice('i1', stored), { id: 'p3', day: '2026-12-13', amount: 1 }).error, 'That is more than is left to pay.');
  const back = lib.removePayment(lib.cleanInvoice('i1', stored), 'p1').invoice;
  assert.equal(back.state, 'sent');
  assert.ok(!('paid' in lib.invoiceValue(back)), 'back to Sent: not done');
  assert.equal(lib.addPayment(draft(), { id: 'p', day: '2026-12-11', amount: 1 }).error, 'Payments are recorded on a sent invoice.');
  allInts(stored);
});
test('a draft with no lines, or a total of zero, can\'t be sent', () => {
  const d = draft();
  assert.equal(lib.sendProblem({ ...d, lines: [] }, [], lib.totalsOf([], [])), 'Add at least one line before sending.');
  assert.equal(lib.sendProblem(d, d.lines, { subtotal: 0, tax: 0, total: 0 }), 'An invoice is sent only with a total above zero.');
  assert.throws(() => lib.issueInvoice({ ...d, lines: [] }, { lines: [], client: ACME, settings: SETTINGS, number: 1, issued: '2026-12-10' }), /at least one line/);
  assert.equal(lib.sendProblem(send(d, 1), d.lines, d.totals), 'Only a draft can be sent.', 'nor a sent one twice');
  assert.equal(lib.sendProblem(d, d.lines, d.totals), null);
});
test('Send and Void need "issue"; payments need "edit"; without "issue" nothing is offered or done', () => {
  assert.match(page, /const canIssue = canEdit && host\.can\('issue'\);/);
  assert.match(page, /if \(!found \|\| !canIssue \|\| !state\.envRead \|\| sending \|\| found\.invoice\.state !== 'draft'\) return;/, 'Send returns without issue');
  assert.match(page, /\$\('invoice-void'\)\.addEventListener\('click', async \(\) => \{\n\s+const found = state\.invoices\.get\(state\.draft\);\n\s+if \(!found \|\| !canIssue\) return;/, 'Void returns without issue');
  assert.match(page, /hide\(\$\('draft-send'\), !sendable\);/);
  assert.match(page, /hide\(\$\('invoice-void'\), !\(canIssue && /);
  // A member-style context: the permissions as declared give a member neither.
  const perm = (k) => raw.permissions.find((p) => p.key === k);
  assert.equal(perm('issue').default.member, false);
  assert.equal(perm('issue').default.moderator, true);
  assert.equal(perm('issue').label, 'Send and void invoices');
  // A page run with a member's permissions: host.can('issue') false, so canIssue is false whatever "edit" says.
  const canIssueOf = new Function('canEdit', 'host', `return ${/const canIssue = ([^;]+);/.exec(page)[1]};`);
  assert.equal(canIssueOf(true, { can: (k) => k === 'edit' }), false);
  assert.equal(canIssueOf(true, { can: () => true }), true);
});
test('due and late words; the chips\' tones', () => {
  const s = send(draft(), 1, '2026-12-10');
  assert.deepEqual(lib.standing(s, '2026-12-20', (d) => `day ${d}`), { tone: 'info', due: 'Due day 2027-01-09', late: 0 });
  assert.deepEqual(lib.standing(s, '2027-01-09'), { tone: 'info', due: 'Due 2027-01-09', late: 0 }, 'not late on the due day');
  assert.deepEqual(lib.standing(s, '2027-01-10'), { tone: 'info', due: '1 day late', late: 1 });
  assert.deepEqual(lib.standing(s, '2027-01-12'), { tone: 'info', due: '3 days late', late: 3 });
  const paid = lib.addPayment(s, { id: 'p', day: '2026-12-11', amount: s.totals.total }).invoice;
  assert.deepEqual(lib.standing(paid, '2027-02-01'), { tone: 'ok', due: '', late: 0 }, 'a paid one is never late');
  assert.equal(lib.standing(lib.voidInvoice(s, '2026-12-12').invoice, '2027-02-01').tone, 'danger');
  assert.equal(lib.standing(draft(), '2027-02-01').tone, 'neutral');
  assert.equal(lib.addDays('2026-02-27', 2), '2026-03-01');
  assert.equal(lib.daysBetween('2026-12-31', '2027-01-02'), 2);
  const zero = send(draft(), 1, '2026-12-10', { settings: { ...SETTINGS, daysToPay: 0 } });
  assert.equal(zero.due, '2026-12-10', 'no days to pay: due the day it is sent');
});
test('the manifest: the summary still maps no amount; the counter\'s shape is guarded; the version is bumped', () => {
  const produce = raw.refs.produces.find((p) => p.kind === 'invoice');
  assert.deepEqual(produce.summary, { title: 'title', when: 'issued', done: 'paid' });
  const { cleanGuards, checkPut } = require('../../../server/module-guards.js');
  const guards = cleanGuards(raw.guards);
  const who = { key: 'u-owner', name: 'Owner', can: () => true, owner: true };
  const put = (key, value) => checkPut(guards, { key, before: null, value, who, read: () => null });
  assert.ok(put(lib.COUNTER_KEY, { next: 2 }).value, 'a counter is stored');
  assert.equal(put(lib.COUNTER_KEY, { next: 0 }).status, 400, 'never below 1');
  assert.equal(put(lib.COUNTER_KEY, {}).status, 400, 'next is needed');
  const s = lib.invoiceValue(send(draft(), 3));
  assert.ok(put('invoice:i1', s).value, 'a sent invoice passes the invoice guards');
  assert.equal(put('invoice:i1', { ...s, number: 'x'.repeat(41) }).status, 400);
  assert.ok(raw.version.split('.').map(Number).reduce((n, x) => n * 1000 + x, 0) >= 1001, 'at least 0.1.1, the version Send came in');
});

for (const [name, fn] of tests) {
  try { await fn(); n += 1; } catch (e) { process.exitCode = 1; console.error(`FAIL ${name}\n${e.stack || e}`); }
}
if (!process.exitCode) console.log(`check-invoices-send: OK (${n} tests)`);
