#!/usr/bin/env node
/*
 * check-budget-billable.mjs -- a cost's billable mark (plan-timesheets-invoicing.md, "Budget", step 3). The form's switch
 * (#f-billable, a .sdk-switch in the cost form, shown while host.billable.readers() names a module or the cost is already billable) is stored on the cost as `billable: true` and read back; a cost without the field
 * reads as not billable and stores no field; the manifest's cost summary maps `billable` (so `has=billable` finds it); updateCost keeps the mark; totals and settle-up do not read it. Exits 1 on failure.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { onPage, onRunner } from '../../../tools/module-actions-harness.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const require = createRequire(import.meta.url);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
let n = 0;
const test = async (name, fn) => { try { await fn(); n += 1; } catch (e) { process.exitCode = 1; console.error(`FAIL ${name}\n${e.stack || e}`); } };

const lib = new Function('word', 'searchText', `${read('modules/budget/src/budget-lib.js')}
return { cleanCost, costValue, costFromRequest, totals, balances };`)((key) => key, null);
const { cleanCost, costValue, costFromRequest, totals, balances } = lib;

await test('the form has the switch, labelled and with its hint, and the page stores and reads it', () => {
  const html = read('modules/budget/src/budget.html');
  const at = html.indexOf('id="f-billable"');
  assert.ok(at > 0, 'the cost form has #f-billable');
  const row = html.slice(html.lastIndexOf('<label', at), html.indexOf('</label>', at));
  assert.match(row, /class="sdk-switch"/);
  assert.match(row, /role="switch"/);
  assert.match(row, />Billable</);
  assert.match(row, />A client can be billed for this\.</);
  const js = read('modules/budget/src/budget.js');
  assert.match(js, /\$\('f-billable'\)\.checked = shown\.billable === true/, 'the editor shows the stored mark');
  assert.match(js, /billable: billableShown\(\) \? \$\('f-billable'\)\.checked : Boolean\(was && was\.billable\)/, 'saving takes the switch while it shows, else keeps the stored mark');
  assert.match(js, /formSnapshot = [^\n]*\$\('f-billable'\)\.checked/, 'changing the switch makes the form dirty');
});

await test('the switch shows only while another module reads billable work, and always for a cost already billable', () => {
  const html = read('modules/budget/src/budget.html');
  assert.match(html, /<div class="sdk-choice-list" id="f-billable-wrap" hidden><label[^>]*>[^\n]*id="f-billable"/, 'the switch sits in #f-billable-wrap, hidden at first');
  const js = read('modules/budget/src/budget.js');
  assert.match(js, /const billableShown = \(\) => state\.readers\.length > 0 \|\| Boolean\(state\.editing && state\.editing\.billable\);/);
  assert.match(js, /await host\.billable\.readers\(\)/, 'the readers come from the host (the manifest flag), never by name');
  assert.match(js, /state\.editing\.billable = shown\.billable === true;\n\s*showBillable\(\);/, 'the editor decides when it opens');
  assert.ok(!/['"](invoices|timesheets)['"]/.test(js), 'no other module named');
});

await test('stored and read back: on is `billable: true`, off or missing is not billable and stores no field', () => {
  const on = cleanCost('a', { title: 'Hosting', actual: 40, billable: true });
  assert.equal(on.billable, true);
  const stored = costValue(on, 'Services');
  assert.equal(stored.billable, true);
  assert.equal(cleanCost('a', stored).billable, true, 'read back');
  const old = cleanCost('b', { title: 'Taxi', actual: 12 });
  assert.equal(old.billable, false, 'a cost stored before the mark is not billable');
  assert.ok(!('billable' in costValue(old, 'Travel')), 'not billable: no field stored');
  for (const odd of ['true', 1, 'yes', null, {}]) assert.equal(cleanCost('c', { title: 'x', billable: odd }).billable, false, String(odd));
  assert.equal(costFromRequest({ title: 'Lunch', amount: 20 }, 'u1', []).billable, false, 'addCost makes a cost that is not billable');
});

await test('billable is a mark, not money: totals and settle-up are the same either way', () => {
  const base = [{ title: 'Hotel', actual: 300, paidBy: 'u1' }, { title: 'Taxi', planned: 40, actual: 45.5, paidBy: 'u2' }];
  const plain = base.map((v, i) => cleanCost(String(i), v));
  const marked = base.map((v, i) => cleanCost(String(i), { ...v, billable: true }));
  assert.deepEqual(totals(marked, 500), totals(plain, 500));
  assert.deepEqual(balances(marked, ['u1', 'u2']), balances(plain, ['u1', 'u2']));
});

await test('the cost summary maps `billable`, as the server reads the manifest', () => {
  const { cleanManifest } = require(path.join(ROOT, 'server/modules.js'));
  const raw = JSON.parse(read('modules/budget/module.json'));
  const kind = cleanManifest(raw, new Set(['module.json', 'canvas.html'])).refs.produces.find((k) => k.kind === 'cost');
  assert.equal(kind.summary.billable, 'billable');
});

await test('updateCost keeps the mark, the same both ways', async () => {
  const HOSTING = { title: 'Hosting', category: 'services', categoryName: 'Services', actual: 40, amount: 40, done: true, notes: '', billable: true, by: 'u-ana' };
  const world = { space: { id: 's1', name: 'Studio' }, people: [{ key: 'u-ana', name: 'Ana' }], rows: { 'cost:c1': HOSTING } };
  const input = { cost: { module: 'budget', kind: 'cost', id: 'c1', scope: 'space', space: 's1' }, title: 'Web hosting' };
  const opts = { name: 'Budget', kinds: ['cost'] };
  const page = await onPage('budget', 'updateCost', input, world, opts);
  const runner = await onRunner('budget', 'updateCost', input, world, { ...opts, carrier: 'server' });
  assert.ok(!runner.fault, runner.fault);
  assert.deepEqual(runner.writes, page.writes);
  assert.deepEqual(page.writes.find((w) => w.key === 'cost:c1').value, { ...HOSTING, title: 'Web hosting' });
});

if (!process.exitCode) console.log(`check-budget-billable: OK (${n} cases)`);
