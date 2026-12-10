#!/usr/bin/env node
/*
 * check-invoices-lib.mjs -- Invoices' model (src/invoices-lib.js) and manifest: the rate in force (a client's rate over a person's,
 * a missing rate refused), a rate or cost in another currency refused with the plan's sentence, what a draft offers (billable work in
 * its dates, never what a non-void invoice already bills, never what is on the draft), a draft worked out again from its sources,
 * hand lines, the stored invoice (totals always worked out again, every amount whole cents), the summary (no amount and no planned
 * amount, so has=amount, which Budget pulls its costs with, can never list an invoice) and the permissions as declared (member off,
 * moderator on, guest off). Exits 1 on failure.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const lib = new Function(`${read('../src/invoices-lib.js')}\n${read('../src/invoices-lib-money.js')}\nreturn { rateFor, currencyRefusal, invoiceCurrency, offersFor, billedRefs, refreshLines, lineOf, handLine, minutesOfText, cleanInvoice, invoiceValue, invoiceTitle, cleanClient, clientValue, cleanRate, rateValue, cleanEmail, pointerKey, sourceOf, INVOICE_STATES };`)();
const raw = JSON.parse(read('../module.json'));

let n = 0;
const test = (name, fn) => { try { fn(); n += 1; } catch (e) { process.exitCode = 1; console.error(`FAIL ${name}\n${e.stack || e}`); } };
const allInts = (v, path = 'value') => {
  if (Array.isArray(v)) v.forEach((x, i) => allInts(x, `${path}[${i}]`));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) allInts(x, `${path}.${k}`);
  else if (typeof v === 'number') assert.ok(Number.isSafeInteger(v) || path.endsWith('.percent'), `${path} is a whole number (${v})`);
};

const ref = (module, kind, id) => ({ module, kind, id, scope: 'space', space: 'S1' });
const TIME = (id, person, minutes, when, extra = {}) => ({ ref: ref('timesheets', 'time', id), title: `Work ${id}`, when, minutes, person, billable: true, ...extra });
const COST = (id, amount, when, extra = {}) => ({ ref: ref('budget', 'cost', id), title: `Cost ${id}`, when, amount, done: true, billable: true, ...extra });
const RATES = new Map([['u-ana', { amount: 8550 }], ['u-bo', { amount: 6000, currency: 'EUR' }]]);
const ACME = { id: 'c1', name: 'Acme', currency: '', rate: null };
const PRICING = { client: ACME, rates: RATES, currency: 'USD', envCurrency: 'USD', spaceCurrency: 'USD', from: '2026-12-01', to: '2026-12-31' };

test('the rate in force: the client\'s rate over the person\'s; none refused', () => {
  assert.deepEqual(lib.rateFor({ client: ACME, personKey: 'u-ana', rates: RATES, currency: 'USD', envCurrency: 'USD' }), { cents: 8550, from: 'person' });
  assert.deepEqual(lib.rateFor({ client: { ...ACME, rate: 12000 }, personKey: 'u-ana', rates: RATES, currency: 'USD', envCurrency: 'USD' }), { cents: 12000, from: 'client' });
  assert.deepEqual(lib.rateFor({ client: { ...ACME, rate: 12000 }, personKey: 'u-nobody', rates: RATES, currency: 'USD', envCurrency: 'USD' }), { cents: 12000, from: 'client' }, 'a client rate covers someone with none');
  assert.deepEqual(lib.rateFor({ client: ACME, personKey: 'u-nobody', rates: RATES, currency: 'USD', envCurrency: 'USD' }), { error: 'none' });
  const offer = lib.offersFor([TIME('t9', 'u-nobody', 60, '2026-12-03')], PRICING)[0];
  assert.equal(offer.error, 'none', 'shown as No rate');
  assert.throws(() => lib.lineOf(offer, 'l1'), /can't be billed yet/, 'and it can\'t be added until a rate exists');
});
test('another currency is refused, never converted, with the plan\'s sentence', () => {
  assert.deepEqual(lib.rateFor({ client: ACME, personKey: 'u-bo', rates: RATES, currency: 'USD', envCurrency: 'USD' }), { error: 'currency', currency: 'EUR' });
  assert.deepEqual(lib.rateFor({ client: { ...ACME, currency: 'GBP', rate: 9000 }, personKey: 'u-ana', rates: RATES, currency: 'USD', envCurrency: 'USD' }), { error: 'currency', currency: 'GBP' });
  const cost = lib.offersFor([COST('k1', 40, '2026-12-02')], { ...PRICING, currency: 'EUR', client: { ...ACME, currency: 'EUR' } })[0];
  assert.deepEqual([cost.error, cost.currency], ['currency', 'USD'], 'a cost is in the space\'s currency');
  assert.throws(() => lib.lineOf(cost, 'l1'));
  assert.equal(lib.currencyRefusal('USD', 'Invoices'), 'This invoice is in USD. Invoices does not convert currencies.');
  assert.equal(lib.invoiceCurrency({ currency: 'EUR' }, 'GBP', 'USD'), 'EUR', 'the client\'s first');
  assert.equal(lib.invoiceCurrency({ currency: '' }, 'GBP', 'USD'), 'GBP', 'then the space\'s');
  assert.equal(lib.invoiceCurrency(null, '', 'USD'), 'USD', 'then the environment\'s');
});
test('a draft offers billable work in its dates, priced; never what is not billable, out of range or a planned-only cost', () => {
  const offers = lib.offersFor([
    TIME('t1', 'u-ana', 50, '2026-12-03'),
    TIME('t2', 'u-ana', 30, '2026-11-30'), // before the dates
    TIME('t3', 'u-ana', 30, '2026-12-04', { billable: false }),
    COST('k1', 120.5, '2026-12-05'),
    COST('k2', 99, '2026-12-06', { done: false }),
    COST('k3', 10, undefined), // no date: offered whatever the dates
    { ref: ref('todo', 'task', 'x'), title: 'A task', billable: true }, // neither time nor a cost
  ], PRICING);
  assert.deepEqual(offers.map((o) => [o.ref.id, o.amount ?? o.error]), [['k3', 1000], ['t1', 7125], ['k1', 12050], ['k2', 'unpaid']]);
  for (const o of offers) if (o.amount !== undefined) assert.ok(Number.isSafeInteger(o.amount));
});
test('something a non-void invoice already bills is not offered again; a void one frees it; the draft\'s own lines are not offered', () => {
  const sums = [TIME('t1', 'u-ana', 50, '2026-12-03'), TIME('t2', 'u-ana', 60, '2026-12-04'), COST('k1', 12, '2026-12-05')];
  const other = { id: 'i2', state: 'draft', lines: [{ id: 'a', amount: 7125, ref: ref('timesheets', 'time', 't1') }] };
  const sent = { id: 'i3', state: 'sent', lines: [{ id: 'b', amount: 1200, ref: ref('budget', 'cost', 'k1') }] };
  const voided = { id: 'i4', state: 'void', lines: [{ id: 'c', amount: 8550, ref: ref('timesheets', 'time', 't2') }] };
  const mine = { id: 'i1', state: 'draft', lines: [] };
  const billed = lib.billedRefs([mine, other, sent, voided], 'i1');
  assert.deepEqual(lib.offersFor(sums, { ...PRICING, billed }).map((o) => o.ref.id), ['t2'], 'only t2: t1 is on a draft, k1 on a sent invoice; the void one frees t2');
  assert.deepEqual(lib.offersFor(sums, { ...PRICING, billed, lines: [{ id: 'x', amount: 8550, ref: ref('timesheets', 'time', 't2') }] }), [], 'nor what is on this draft');
});
test('a draft follows its sources: changed hours and rates are worked out again; a gone source keeps its line as it was', () => {
  const lines = [
    { id: 'a', text: 'Work', minutes: 50, rate: 8550, amount: 7125, ref: ref('timesheets', 'time', 't1') },
    { id: 'b', text: 'Gone', minutes: 60, rate: 8550, amount: 8550, ref: ref('timesheets', 'time', 'gone') },
    { id: 'c', text: 'By hand', amount: 500 },
  ];
  const r = lib.refreshLines(lines, [TIME('t1', 'u-ana', 90, '2026-12-03')], { ...PRICING, client: { ...ACME, rate: 10000 } });
  assert.deepEqual(r.lines.map((l) => l.amount), [15000, 8550, 500], '90 min at the client\'s 100.00; the gone one kept; the hand one kept');
  assert.equal(r.lines[0].rate, 10000);
  assert.deepEqual([...r.stale.entries()], [['b', 'gone']]);
});
test('a hand line: hours and a rate make the amount, else the amount typed; refusals in sentences', () => {
  assert.deepEqual(lib.handLine({ id: 'h', text: 'Design', hours: '0:50', rate: '85.50', amount: '' }).line, { id: 'h', text: 'Design', minutes: 50, rate: 8550, amount: 7125 });
  assert.deepEqual(lib.handLine({ id: 'h', text: 'Design', hours: '1.5', rate: '100', amount: '' }).line.amount, 15000);
  assert.deepEqual(lib.handLine({ id: 'h', text: 'Licence', hours: '', rate: '', amount: '49.99' }).line, { id: 'h', text: 'Licence', amount: 4999 });
  assert.equal(lib.handLine({ id: 'h', text: '', amount: '5' }).field, 'text');
  assert.equal(lib.handLine({ id: 'h', text: 'x', hours: '2', rate: '' }).field, 'rate');
  assert.equal(lib.handLine({ id: 'h', text: 'x', hours: '', rate: '5' }).field, 'hours');
  assert.equal(lib.handLine({ id: 'h', text: 'x', amount: '-5' }).field, 'amount');
  assert.equal(lib.minutesOfText('1:75').error, 'The minutes after the colon go up to 59.');
});
test('the stored invoice: only the four states, totals worked out again from the lines, every amount whole cents', () => {
  assert.deepEqual(lib.INVOICE_STATES, ['draft', 'sent', 'paid', 'void']);
  const inv = { id: 'i1', state: 'draft', client: 'c1', clientName: 'Acme', currency: 'USD', from: '2026-12-01', to: '2026-12-31', lines: [{ id: 'a', text: 'Work', minutes: 50, rate: 8550, amount: 7125, ref: ref('timesheets', 'time', 't1') }, { id: 'b', text: 'Licence', amount: 4999 }], taxes: [{ label: 'VAT', percent: 20 }], payments: [], notes: '', totals: { subtotal: 1, tax: 1, total: 1 } };
  const value = lib.invoiceValue(inv);
  assert.deepEqual(value.totals, { subtotal: 12124, tax: 2425, total: 14549 }, 'the stored totals are never what the page sent, always worked out');
  assert.equal(value.title, 'Draft for Acme');
  assert.equal(value.state, 'draft');
  assert.ok(!('number' in value) && !('issued' in value) && !('paid' in value), 'a draft has no number, issue day or paid mark');
  allInts(value);
  const back = lib.cleanInvoice('i1', value);
  assert.deepEqual(back.totals, value.totals);
  assert.equal(lib.cleanInvoice('i1', { ...value, state: 'lost' }), null);
  assert.equal(lib.cleanInvoice('i1', { ...value, currency: 'usd' }), null);
  assert.equal(lib.cleanInvoice('i1', { ...value, lines: [{ id: 'x', text: 'float', amount: 12.5 }] }).lines.length, 0, 'a fractional amount is not a line');
  assert.equal(lib.invoiceTitle({ number: 'INV-2026-0001', clientName: 'Acme' }), 'INV-2026-0001');
});
test('clients and rates: stored as text and whole cents', () => {
  const c = lib.cleanClient('c1', lib.clientValue({ name: ' Acme ', contact: 'Jo', email: 'jo@acme.test', address: '1 Road\nTown', taxId: 'GB1', currency: 'EUR', rate: 9000 }));
  assert.deepEqual(c, { id: 'c1', name: 'Acme', contact: 'Jo', email: 'jo@acme.test', address: '1 Road\nTown', taxId: 'GB1', currency: 'EUR', rate: 9000 });
  assert.equal(lib.cleanClient('c1', { name: '' }), null);
  assert.equal(lib.cleanClient('c1', { name: 'A', rate: 90.5 }).rate, null, 'a rate is whole cents');
  assert.deepEqual(lib.rateValue({ amount: 8550, currency: '', name: 'Ana' }), { amount: 8550, name: 'Ana' });
  assert.equal(lib.cleanRate('u', { amount: 85.5 }), null);
  assert.equal(lib.cleanEmail('nope'), undefined);
  assert.equal(lib.cleanEmail(''), '');
});
test('the summary maps no amount and no planned amount, so has=amount (Budget\'s costs) can never list an invoice', () => {
  const produce = raw.refs.produces.find((p) => p.kind === 'invoice');
  assert.deepEqual(produce.summary, { title: 'title', when: 'issued', done: 'paid' });
  assert.ok(!('amount' in produce.summary) && !('planned' in produce.summary));
  // The server's own rule for has=amount, read from server/index.js, on the summary the server would make from a stored invoice.
  const src = fs.readFileSync(new URL('../../../server/index.js', import.meta.url), 'utf8');
  const line = src.split('\n').find((l) => l.startsWith('const isPriced = '));
  assert.ok(line, 'server/index.js has isPriced');
  const isPriced = new Function(`${line}\nreturn isPriced;`)();
  const value = lib.invoiceValue({ id: 'i1', state: 'draft', client: 'c1', clientName: 'Acme', currency: 'USD', lines: [{ id: 'a', text: 'x', amount: 5000 }], taxes: [], payments: [], notes: '' });
  const summary = Object.fromEntries(Object.entries(produce.summary).map(([field, from]) => [field, value[from]]).filter(([, v]) => v !== undefined));
  assert.equal(isPriced(summary), false, 'an invoice is never a priced object');
  assert.equal(isPriced({ amount: 1 }), true, 'the rule itself still finds a cost');
  // The server keeps only the summary fields it knows, and builds a summary only from the manifest's mapping.
  const { cleanManifest } = require('../../../server/modules.js');
  const m = cleanManifest(raw, new Set(['canvas.html', 'page.html']));
  assert.equal(m.billable, true, 'Invoices reads billable work (the flag Budget\'s and Timesheets\' switches follow)');
  assert.deepEqual(m.refs.consumes, ['timesheets:time', 'budget:cost']);
});
test('permissions as the plan declares them: members off, moderators on, guests off', () => {
  const want = { view: 'See invoices and rates', edit: 'Make draft invoices', issue: 'Send and void invoices', share: 'Share invoices by link' };
  assert.deepEqual(raw.permissions.map((p) => p.key), Object.keys(want));
  for (const p of raw.permissions) {
    assert.equal(p.label, want[p.key]);
    assert.deepEqual(p.default, { member: false, guest: false, moderator: true }, p.key);
  }
  assert.deepEqual(raw.access, { read: 'view', write: 'edit' });
  assert.equal(raw.actions, undefined, 'no actions: an agent never sends, voids or shares, and makes no drafts in this version');
});

if (!process.exitCode) console.log(`check-invoices-lib: OK (${n} tests)`);
