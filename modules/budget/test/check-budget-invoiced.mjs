#!/usr/bin/env node
/*
 * check-budget-invoiced.mjs -- a cost an invoice bills reads "Invoiced" (issue #1690, plan-timesheets-invoicing.md). Budget asks the host what
 * points at its own costs (host.objects.linksToAll, the manifest's `backlinks: true`), and only while another module that reads billable
 * work is on (found by the host's answer, never by name). A link from such a module is "Invoiced"; links the person can't see are
 * "On an invoice you can't see". A pulled-in cost is never asked about. The cost's editor says the invoice keeps its amount. Exits 1 on failure.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const require = createRequire(import.meta.url);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
let n = 0;
const test = async (name, fn) => { try { await fn(); n += 1; } catch (e) { process.exitCode = 1; console.error(`FAIL ${name}\n${e.stack || e}`); } };
const js = read('modules/budget/src/budget.js');
const html = read('modules/budget/src/budget.html');

await test('the manifest lets the host report what points at a cost', () => {
  const { cleanManifest } = require(path.join(ROOT, 'server/modules.js'));
  const raw = JSON.parse(read('modules/budget/module.json'));
  const kind = cleanManifest(raw, new Set(['module.json', 'canvas.html'])).refs.produces.find((k) => k.kind === 'cost');
  assert.equal(kind.backlinks, true);
});

await test('the page asks about its own costs only, and only while a module that reads billable work is on', () => {
  assert.match(js, /host\.objects\.linksToAll\(ids\.slice\(i, i \+ 200\)\.map\(pointer\)\)/, 'asked in chunks of 200, as host.objects.linksToAll allows');
  assert.match(js, /const ids = \[\.\.\.state\.costs\.keys\(\)\];/, 'its own costs, not the pulled-in ones');
  assert.match(js, /!host\.objects\.linksToAll \|\| !state\.readers\.length/, 'nothing is asked while no module reads billable work');
  assert.match(js, /host\.on\('links', \(\) => \{ loadLinks\(\)/, 'asked again when links change (a send, a void)');
  assert.match(js, /state\.readers = next;\n[^\n]*\n\s*loadLinks\(\)/, 'asked again when the readers change');
});

await test('a link from a module that reads billable work is Invoiced, found by id from the host, never by name', () => {
  assert.match(js, /list\.some\(\(x\) => x && x\.ref && state\.readers\.includes\(x\.ref\.module\)\)\) return 'shown'/);
  assert.match(js, /return state\.hiddenLinks\.get\(id\) \? 'hidden' : ''/);
  assert.match(js, /shown: 'Invoiced', hidden: 'On an invoice you can\\'t see'/);
  assert.ok(!/['"](invoices|timesheets)['"]/.test(js), 'no other module named');
});

await test('the row shows the mark (and says it to a screen reader), not for a pulled-in cost; the editor says the invoice keeps its amount', () => {
  assert.match(html, /<span class="sdk-chip-tag cost-invoiced" data-tone="info" data-slot="invoiced" hidden><\/span>/);
  assert.match(js, /const invoiced = c\.pulled \? '' : invoicedOf\(c\.id\);/);
  assert.match(js, /invoiced: invoiced \? INVOICED_WORDS\[invoiced\] : ''/);
  assert.match(js, /\$\{invoiced \? ` \$\{INVOICED_WORDS\[invoiced\]\}\.` : ''\}/, 'in the row\'s label');
  assert.match(html, /<div class="sdk-hint" id="f-invoiced" hidden><\/div>/);
  assert.match(js, /This cost is on an invoice\. The invoice keeps the amount it was sent with\./);
});

if (!process.exitCode) console.log(`check-budget-invoiced: OK (${n} cases)`);
