#!/usr/bin/env node
/*
 * check-invoices-print.mjs -- Invoices' Print and Share (plan-timesheets-invoicing.md step 6; risk 2):
 *  - the printed page shows every field a sent, paid or void invoice stores (the business, who it is billed to, the number, the
 *    days, the lines with hours and rate for a time line, the taxes by label and percent, the totals, paid and left, the notes);
 *  - "Draft" across a draft, "Void" across a void one, neither across a sent or paid one; the tax words for the editor never print;
 *  - it reads nothing but the invoice and the formatter: a changed rate, client or setting changes nothing; the money printed is
 *    the invoice's own totals, never worked out again;
 *  - the shared page's document is the block model server/page-share.js accepts (checked by the server's own cleanDocument): a
 *    two-column header with a stamp, the lines as a table with the totals in its footer, the payments, the notes; the lines and the
 *    totals required (a leave-out of them is refused, #1652); `about` the invoice's id; plain text, no pictures;
 *  - Share is offered for a sent or paid invoice only, never a draft or a void one;
 *  - a client's name or a line's text with <script> or & is escaped on paper and kept as written (and accepted) on the shared page;
 *  - the manifest declares the share page and the logo's uploads.
 * Exits 1 on failure.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const lib = new Function(`${read('../src/invoices-lib.js')}\n${read('../src/invoices-lib-money.js')}\n${read('../src/invoices-lib-print.js')}\nreturn { printHtml, draftForPrint, shareDocument, mayShare, SHARE_KINDS, issueInvoice, invoiceValue, cleanInvoice, invoiceNow, offersFor, lineOf, addPayment, voidInvoice, paidCents, leftCents };`)();
const raw = JSON.parse(read('../module.json'));
const page = read('../src/invoices.js');
const { cleanDocument } = require('../../../server/page-share.js');

let n = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

// The formatter the page hands in: plain and predictable here.
const FMT = { money: (cents, cur) => `${cur} ${(cents / 100).toFixed(2)}`, day: (d) => `day ${d}`, hours: (m) => `${Math.floor(m / 60)} h ${m % 60} m` };
const ref = (module, kind, id) => ({ module, kind, id, scope: 'space', space: 'S1' });
const SOURCES = [
  { ref: ref('timesheets', 'time', 't1'), title: 'Design work', when: '2026-12-03', minutes: 50, person: 'u-ana', billable: true },
  { ref: ref('budget', 'cost', 'k1'), title: 'Printing', when: '2026-12-05', amount: 120.5, done: true, billable: true },
];
const ACME = { id: 'c1', name: 'Acme Ltd', contact: 'Jo Bloggs', email: 'jo@acme.test', address: '1 Road\nTown', taxId: 'GB123', currency: '', rate: null };
const SETTINGS = { businessName: 'Coffee Studio', businessAddress: '2 Lane\nCity', businessTaxId: 'VAT999', numberPrefix: 'INV-', daysToPay: 30 };
const RATES = new Map([['u-ana', { amount: 8550 }]]);
const pricing = (o = {}) => ({ client: ACME, rates: RATES, currency: 'USD', envCurrency: 'USD', spaceCurrency: 'USD', from: '2026-12-01', to: '2026-12-31', ...o });

function draft(over = {}) {
  const lines = lib.offersFor(SOURCES, pricing()).map((o, i) => lib.lineOf(o, `l${i}`));
  lines.push({ id: 'l9', text: 'Setup fee', amount: 5000 });
  return lib.cleanInvoice('i1', lib.invoiceValue({ id: 'i1', state: 'draft', client: 'c1', clientName: ACME.name, currency: 'USD', from: '2026-12-01', to: '2026-12-31', lines, taxes: [{ label: 'VAT', percent: 20 }, { label: 'City tax', percent: 2.5 }], payments: [], notes: 'Pay by bank transfer.\nThank you.', ...over }));
}
function sent(o = {}) {
  const d = o.draft || draft();
  const now = lib.invoiceNow(d, SOURCES, pricing());
  return lib.cleanInvoice(d.id, lib.invoiceValue(lib.issueInvoice(d, { lines: now.lines, client: o.client || ACME, settings: o.settings || SETTINGS, number: 14, issued: '2026-12-10' })));
}
const paid = () => { const s = sent(); return lib.cleanInvoice(s.id, lib.invoiceValue(lib.addPayment(s, { id: 'p1', day: '2026-12-12', amount: s.totals.total, note: 'Transfer' }).invoice)); };
const part = () => { const s = sent(); return lib.cleanInvoice(s.id, lib.invoiceValue(lib.addPayment(s, { id: 'p1', day: '2026-12-12', amount: 1000, note: '' }).invoice)); };
const voided = () => lib.cleanInvoice('i1', lib.invoiceValue(lib.voidInvoice(part(), '2026-12-13').invoice));
const text = (html) => html.replace(/<[^>]+>/g, '\n').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const docText = (doc) => JSON.stringify(doc);

test('the printed page shows every stored field of a sent invoice', () => {
  const s = part();
  const html = lib.printHtml(s, FMT);
  const t = text(html);
  for (const want of ['Coffee Studio', '2 Lane\nCity', 'Tax number VAT999', 'Billed to', 'Acme Ltd', 'Jo Bloggs', '1 Road\nTown', 'jo@acme.test', 'Tax number GB123',
    'INV-2026-0014', 'day 2026-12-10', 'day 2027-01-09', 'USD', 'Design work', '0 h 50 m', 'USD 85.50', 'USD 71.25', 'Printing', 'USD 120.50', 'Setup fee', 'USD 50.00',
    'VAT (20%)', 'City tax (2.5%)', 'Subtotal', 'Total', 'Paid', 'USD 10.00', 'Left to pay', 'Pay by bank transfer.\nThank you.']) {
    assert.ok(t.includes(want), `the printed page shows ${JSON.stringify(want)}`);
  }
  assert.ok(!/Draft|Void/.test(t), 'a sent invoice has nothing across it');
  assert.ok(!t.includes('Tax is worked out'), 'the words for the editor never print');
  assert.ok(html.includes('<img class="ip-logo" alt="" hidden>'), 'an empty place for the logo, which the page fills from the settings');
  // a hand line has no hours or rate; a cost line neither
  const rows = html.split('<tr>').slice(2);
  assert.equal(rows.length, 3, 'one table row per line');
  assert.match(rows[2], /Setup fee<\/td><td class="ip-num"><\/td><td class="ip-num"><\/td><td class="ip-num">USD 50.00/, 'a line with no hours leaves Hours and Rate empty');
});
test('the money printed is the invoice\'s own totals, and paid and left are paidCents and leftCents', () => {
  const s = part();
  const t = text(lib.printHtml(s, FMT));
  for (const c of [s.totals.subtotal, s.totals.total, s.taxes[0].amount, s.taxes[1].amount, lib.paidCents(s), lib.leftCents(s)]) assert.ok(t.includes(FMT.money(c, 'USD')), `prints ${c}`);
  // Totals stored that are not what the lines add up to (they never are, but if they were) print as stored: nothing is worked out again.
  const odd = { ...s, totals: { subtotal: 100, tax: 23, total: 123 }, taxes: s.taxes.map((x, i) => ({ ...x, amount: i ? 3 : 20 })) };
  const ot = text(lib.printHtml(odd, FMT));
  for (const w of ['USD 1.00', 'USD 1.23', 'USD 0.20', 'USD 0.03']) assert.ok(ot.includes(w), `prints the stored ${w}`);
  assert.ok(!ot.includes(FMT.money(s.totals.total, 'USD')), 'and not a total worked out from the lines');
});
test('paid, void and draft: Void and Draft across them; what is paid and left as fits each', () => {
  const p = text(lib.printHtml(paid(), FMT));
  assert.ok(p.includes('Left to pay') && p.includes('USD 0.00') && !/Draft|Void/.test(p), 'a paid one: nothing across it, nothing left');
  const v = lib.printHtml(voided(), FMT);
  assert.match(v, /<p class="ip-stamp" aria-hidden="true">Void<\/p>/);
  assert.ok(v.includes('is-void') && text(v).includes('Made void') && text(v).includes('day 2026-12-13'));
  assert.ok(!text(v).includes('Left to pay'), 'a void one owes nothing');
  assert.ok(text(v).includes('INV-2026-0014'), 'and keeps its number');
  const d = draft();
  const dp = lib.draftForPrint(d, lib.invoiceNow(d, SOURCES, pricing()), ACME, SETTINGS);
  const dh = lib.printHtml(dp, FMT);
  assert.match(dh, /<p class="ip-stamp" aria-hidden="true">Draft<\/p>/);
  assert.ok(text(dh).includes('Coffee Studio') && text(dh).includes('Acme Ltd') && !text(dh).includes('Number'), 'a draft: the details as they would be sent, no number');
  assert.ok(!text(dh).includes('Paid'), 'and no payments');
  assert.equal(dp.totals.total, lib.invoiceNow(d, SOURCES, pricing()).totals.total, 'its totals are invoiceNow\'s, as the screen shows them');
});
test('Print reads nothing but the invoice: a changed rate, client or setting changes nothing', () => {
  assert.equal(lib.printHtml.length, 2, 'printHtml(invoice, formatter)');
  assert.equal(lib.shareDocument.length, 2, 'shareDocument(invoice, formatter)');
  const s = sent();
  const before = lib.printHtml(s, FMT);
  const share = docText(lib.shareDocument(s, FMT));
  // Everything the invoice was made from changes afterwards.
  RATES.set('u-ana', { amount: 99900 });
  Object.assign(ACME, { name: 'Renamed Co', address: 'Elsewhere' });
  Object.assign(SETTINGS, { businessName: 'New name', businessTaxId: 'NEW' });
  try {
    assert.equal(lib.printHtml(s, FMT), before, 'the same printed page');
    assert.equal(docText(lib.shareDocument(s, FMT)), share, 'the same shared page');
    assert.ok(!before.includes('Renamed Co') && !before.includes('New name'));
  } finally {
    RATES.set('u-ana', { amount: 8550 });
    Object.assign(ACME, { name: 'Acme Ltd', address: '1 Road\nTown' });
    Object.assign(SETTINGS, { businessName: 'Coffee Studio', businessTaxId: 'VAT999' });
  }
  // Neither function's text names the clients, the rates or the settings.
  const src = read('../src/invoices-lib-print.js');
  const body = (name) => src.slice(src.indexOf(`function ${name}(`), src.indexOf('\n  }\n', src.indexOf(`function ${name}(`)));
  for (const f of ['printHtml', 'shareDocument']) for (const word of ['state.', 'host.', 'settings', 'rates', 'clientOf', 'totalsOf', 'timeCents']) assert.ok(!body(f).includes(word), `${f} does not read ${word}`);
});
test('the shared page\'s document: the block model the server accepts, a two-column header, the lines and totals as a table', () => {
  const s = part();
  const doc = lib.shareDocument(s, FMT);
  const kept = cleanDocument(doc, lib.SHARE_KINDS.map((k) => k.id), []);
  assert.deepEqual(kept, doc, 'the server keeps it whole');
  assert.deepEqual(doc.sections.map((x) => x.heading), ['Details', 'Lines', 'Payments', 'Notes']);
  assert.equal(doc.title, 'Invoice INV-2026-0014');
  const [details, lines, payments, notes] = doc.sections;
  // The header: two columns, from with the number and the days on the left, billed to and the state's stamp on the right.
  const head = details.rows[0].blocks[0];
  assert.equal(head.type, 'columns');
  assert.equal(head.columns.length, 2);
  const [left, right] = head.columns;
  assert.deepEqual(left.map((b) => [b.type, b.label]), [['field', 'From'], ['field', 'Number'], ['field', 'Issued'], ['field', 'Due'], ['field', 'Currency']]);
  assert.deepEqual(left[0].text, [{ text: 'Coffee Studio', marks: ['bold'] }, { text: '\n2 Lane\nCity\nTax number VAT999' }]);
  assert.deepEqual(left.slice(1).map((b) => b.text), ['INV-2026-0014', 'day 2026-12-10', 'day 2027-01-09', 'USD']);
  assert.deepEqual(right[0], { type: 'stamp', kind: 'invoice', text: 'Sent', tone: 'neutral' }, 'a sent invoice: a neutral stamp');
  assert.deepEqual(right[1].label, 'Billed to');
  assert.deepEqual(right[1].text, [{ text: 'Acme Ltd', marks: ['bold'] }, { text: '\nJo Bloggs\n1 Road\nTown\njo@acme.test\nTax number GB123' }]);
  assert.deepEqual(lib.shareDocument(paid(), FMT).sections[0].rows[0].blocks[0].columns[1][0], { type: 'stamp', kind: 'invoice', text: 'Paid', tone: 'ok' }, 'a paid one: Paid, ok');
  // The lines: a table, the money columns right aligned, the totals in its footer with the total last.
  const table = lines.rows[0].blocks[0];
  assert.equal(table.type, 'table');
  assert.deepEqual(table.head, ['Description', 'Hours', 'Rate', 'Amount']);
  assert.deepEqual(table.align, ['left', 'right', 'right', 'right']);
  assert.equal(table.compact, true);
  assert.equal(table.rows.length, s.lines.length, 'one table row per line');
  assert.deepEqual(table.rows[0], ['Design work', '0 h 50 m', 'USD 85.50', 'USD 71.25']);
  assert.deepEqual(table.rows[2], ['Setup fee', '', '', 'USD 50.00'], 'a hand line: its amount only');
  assert.deepEqual(table.footer, [
    ['', '', 'Subtotal', FMT.money(s.totals.subtotal, 'USD')], ['', '', 'VAT (20%)', FMT.money(s.taxes[0].amount, 'USD')],
    ['', '', 'City tax (2.5%)', FMT.money(s.taxes[1].amount, 'USD')], ['', '', 'Total', FMT.money(s.totals.total, 'USD')],
  ], 'subtotal, each tax, then the total last (the heaviest row), the stored amounts in cents formatted');
  assert.equal(lines.required, true, 'the lines and the total can\'t be left out');
  // The payments, then Paid and Left to pay.
  const pays = payments.rows[0].blocks[0];
  assert.equal(payments.required, true);
  assert.deepEqual(pays.head, ['Day', 'Note', 'Amount']);
  assert.deepEqual(pays.rows, [['day 2026-12-12', '', 'USD 10.00']]);
  assert.deepEqual(pays.footer, [['', 'Paid', FMT.money(lib.paidCents(s), 'USD')], ['', 'Left to pay', FMT.money(lib.leftCents(s), 'USD')]]);
  assert.deepEqual(notes.rows[0].blocks, [{ type: 'paragraph', kind: 'invoice', text: 'Pay by bank transfer.\nThank you.' }], 'the notes: a paragraph, line breaks kept');
  // An invoice with no time line: Description and Amount only; with no payment, Paid and Left to pay alone.
  const plain = sent({ draft: draft({ lines: [{ id: 'x1', text: 'Setup fee', amount: 5000 }], taxes: [] }) });
  const pd = lib.shareDocument(plain, FMT);
  assert.deepEqual(pd.sections[1].rows[0].blocks[0].head, ['Description', 'Amount']);
  assert.deepEqual(pd.sections[1].rows[0].blocks[0].footer.map((r) => r[0]), ['Subtotal', 'Total']);
  assert.equal(pd.sections[2].rows[0].blocks[0].head, undefined);
  assert.doesNotThrow(() => cleanDocument(pd, ['invoice'], []), 'the server takes it');
  // No HTML, no pictures, no addresses to fetch.
  assert.ok(!/https?:|\/api\/|<img|uploads/.test(docText(doc)), 'no picture and no address in it');
});
test('the lines and the totals can\'t be left out of a shared copy (#1652); the details and the notes can', () => {
  const s = part();
  const doc = lib.shareDocument(s, FMT);
  for (const id of ['lines', 'payments']) assert.throws(() => cleanDocument(doc, ['invoice'], [id]), /can't be left out/, `leaving out ${id} is refused`);
  const out = cleanDocument(doc, ['invoice'], ['details', 'notes']);
  assert.deepEqual(out.sections.map((x) => x.rows.length), [0, 1, 1, 0], 'the details and the notes may go');
  assert.equal(out.sections[1].rows[0].blocks[0].rows.length, s.lines.length, 'every line stays');
});
test('Share sends the invoice\'s id as what the link is about', () => {
  assert.ok(page.includes("about: inv.id, build: () => shareDocument(inv, fmt) });"), 'about: the invoice\'s id');
});
test('Share is offered for a sent or paid invoice only', () => {
  assert.equal(lib.mayShare(sent()), true);
  assert.equal(lib.mayShare(paid()), true);
  assert.equal(lib.mayShare(draft()), false, 'never a draft');
  assert.equal(lib.mayShare(voided()), false, 'never a void one (the planner\'s lean)');
  assert.match(page, /mayShare\(inv\) && host\.share \? \{ share: \{ run: openShare, permission: 'share' \} \}/, 'the page offers Share only through mayShare, for people with share');
  assert.match(page, /title: 'Share this invoice'/);
});
test('a <script> or & in a client\'s name or a line\'s text: escaped on paper, plain and accepted on the shared page', () => {
  const evil = 'Bad <script>alert(1)</script> & Sons "q" \'a\'';
  const d = draft({ lines: [{ id: 'x1', text: `Line <b>bold</b> & more`, amount: 1000 }], clientName: evil });
  const s = sent({ draft: d, client: { ...ACME, name: evil, address: '<img src=x onerror=alert(1)>' } });
  const html = lib.printHtml(s, FMT);
  assert.ok(!/<script|<b>|<img src/.test(html), 'no tag from the invoice reaches the page');
  assert.ok(html.includes('Bad &lt;script&gt;alert(1)&lt;/script&gt; &amp; Sons &quot;q&quot; &#39;a&#39;'));
  assert.ok(html.includes('Line &lt;b&gt;bold&lt;/b&gt; &amp; more'));
  const doc = lib.shareDocument(s, FMT);
  const kept = cleanDocument(doc, ['invoice'], []); // the server takes text as text: no swap, no escape
  assert.ok(docText(kept).includes('Bad <script>alert(1)</script> & Sons') && docText(kept).includes('Line <b>bold</b> & more') && docText(kept).includes('<img src=x onerror=alert(1)>'), 'a "<" stays as written');
  assert.ok(!/&amp;|&lt;|‹/.test(docText(kept)), 'never HTML-escaped and never swapped: the shared page draws plain text');
  const notesOf = (notes) => cleanDocument(lib.shareDocument({ ...s, notes }, FMT), ['invoice'], []).sections.at(-1).rows[0].blocks[0].text;
  assert.equal(notesOf('3<4 and x < 5'), '3<4 and x < 5');
  assert.equal(notesOf('a <b> c'), 'a <b> c', 'one that reads like a tag stays too');
});
test('the manifest: the share page and the logo\'s uploads; the page wires Print and the logo', () => {
  assert.deepEqual(raw.share, { page: true });
  assert.deepEqual(raw.uploads, { types: ['image/jpeg', 'image/png', 'image/webp'], maxBytes: 2097152, maxFiles: 5 });
  const share = raw.permissions.find((p) => p.key === 'share');
  assert.deepEqual(share.default, { member: false, guest: false, moderator: true }, 'share: off for members and guests');
  assert.match(page, /print: \{ run: preparePrint \}/);
  assert.match(page, /host\.uploads\.list\(ENV\)/, 'the logo is read from the environment\'s uploads when printed');
  assert.ok(raw.settings.some((x) => x.type === 'note' && /Logo/.test(x.help)), 'the settings say where the logo is set');
});
test('the sheet takes up the page on screen too while it prints, so the host measures it and not the editor (blank pages at the end)', () => {
  const css = read('../src/invoices.css');
  const at = css.indexOf('@media print');
  assert.ok(at > 0, 'there is a print block');
  const screen = css.slice(0, at);
  const print = css.slice(at);
  assert.match(screen, /\.app\.inv-printing > :not\(#inv-print\) \{ display: none !important; \}/, 'on screen the rest of the page is left out, as on paper');
  assert.match(screen, /\.app\.inv-printing > #inv-print \{ display: block; visibility: hidden; width: min\(100%, 680px\); \}/, 'on screen the sheet is laid out, not drawn, a little narrower than paper');
  assert.match(print, /\.app\.inv-printing > #inv-print \{ visibility: visible; width: auto; \}/, 'on paper it is drawn and takes the paper\'s width');
  assert.match(page, /\$\('app'\)\.classList\.add\('inv-printing'\);\s*return true;/, 'the sheet is on the page before Print says it is ready, which is when the host measures');
});

for (const [name, fn] of tests) {
  try { await fn(); n += 1; } catch (e) { process.exitCode = 1; console.error(`FAIL ${name}\n${e.stack || e}`); }
}
if (!process.exitCode) console.log(`check-invoices-print: OK (${n} tests)`);
