#!/usr/bin/env node
/*
 * check-list-fields.mjs -- a `list` setting whose rows carry extra fields (GitHub #1435): module.json `fields`
 * ({ key, label, type: text | url | boolean, max? }), the one row rule (public/list-rule.js, run by the server on a manifest's default
 * and on every saved value, and by the settings form on pasted JSON), and the Copy as JSON / Paste JSON logic of public/list-rows.js.
 *   1. The declaration (server/modules.js cleanManifest): the limits, and a plain 400 sentence for each refusal.
 *   2. Saving rows (server/module-settings.js): over-long text, a bad or non-web address, an unknown field, a wrong kind of value, the row
 *      cap; what a good row comes back as.
 *   3. A list that declares no fields is checked and stored as it always was.
 *   4. Copy and Paste in node (list-rows.js with the browser's pieces stood in): what Copy writes, that Paste of it gives the same rows,
 *      and that a paste is refused for exactly what a save refuses, in a sentence naming the row and the field.
 *   5. The control's markup: no Copy or Paste without fields; with them, one labelled input per field in each row.
 * No server, no network.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { ModuleSettings, SettingError } = require('../server/module-settings.js');
const { cleanManifest, ModuleError } = require('../server/modules.js');
const rule = require('../public/list-rule.js');
const serverRule = require('../server/setting-list.js');

let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};

const files = new Set(['page.html']);
const manifestOf = (settings) => cleanManifest({ id: 'fixture', name: 'Fixture', version: '1.0.0', scope: ['environment'], surfaces: { page: { entry: 'page.html' } }, settings }, files);
const FIELDS = [
  { key: 'code', label: 'Code', type: 'text', max: 3 },
  { key: 'checkIn', label: 'Check-in address', type: 'url' },
  { key: 'hidden', label: 'Hide', type: 'boolean' },
];
const list = (extra = {}) => ({ key: 'airlines', label: 'Airlines', type: 'list', scope: 'environment', fields: FIELDS, ...extra });
const row = (label, more = {}) => ({ label, icon: 'plane', color: '#336699', ...more });
const settingsIn = () => new ModuleSettings(fs.mkdtempSync(path.join(os.tmpdir(), 'check-list-fields-')), () => Buffer.alloc(32, 7));
const save = (manifest, rows) => settingsIn().set(manifest, 'environment', {}, { airlines: rows }, 'owner').values.airlines;
const refuses = (fn, re) => assert.throws(fn, (err) => (err instanceof ModuleError || err instanceof SettingError) && err.status !== 500 && re.test(err.message), `wanted a plain refusal matching ${re}`);

// --- 1. the declaration ------------------------------------------------------------------------------------------------------------
await test('the server and the pages run the one rule', () => {
  assert.equal(serverRule.cleanRows, rule.cleanRows);
  assert.equal(serverRule.cleanFields, rule.cleanFields);
  assert.equal(serverRule.cleanMaxRows, rule.cleanMaxRows);
  assert.equal(serverRule.rowCap, rule.rowCap);
});
await test('a declaration is made ready: kept in order, with a default length for text and a web address, none for a tick', () => {
  const m = manifestOf([list({ fields: [{ key: 'note', label: ' Note ', type: 'text' }, { key: 'site', label: 'Site', type: 'url', max: 500 }, { key: 'on', label: 'On', type: 'boolean' }] })]);
  assert.deepEqual(m.settings[0].fields, [{ key: 'note', label: 'Note', type: 'text', max: 200 }, { key: 'site', label: 'Site', type: 'url', max: 500 }, { key: 'on', label: 'On', type: 'boolean' }]);
});
await test('no fields declared: no fields on the setting', () => {
  assert.equal('fields' in manifestOf([list({ fields: undefined })]).settings[0], false);
  assert.equal('fields' in manifestOf([list({ fields: [] })]).settings[0], false);
});
await test('the declaration refusals are plain sentences', () => {
  const bad = (fields, re) => refuses(() => manifestOf([list({ fields })]), re);
  bad('x', /fields must be a list/);
  bad({ key: 'a' }, /fields must be a list/);
  bad(Array.from({ length: 7 }, (_, i) => ({ key: `f${i}`, label: 'F', type: 'text' })), /at most 6 fields/);
  bad(['x'], /has a field that is not/);
  bad([{ key: 'Bad', label: 'B', type: 'text' }], /field key "Bad" that must be letters and digits, starting with a lowercase letter/);
  bad([{ key: 'a'.repeat(25), label: 'B', type: 'text' }], /field key/);
  bad([{ key: '1a', label: 'B', type: 'text' }], /field key/);
  bad([{ key: 'a-b', label: 'B', type: 'text' }], /field key/);
  for (const k of ['id', 'label', 'icon', 'color', 'colour']) bad([{ key: k, label: 'B', type: 'text' }], /one a row already has/);
  bad([{ key: 'a', label: 'A', type: 'text' }, { key: 'a', label: 'B', type: 'url' }], /lists the field "a" twice/);
  bad([{ key: 'a', label: '  ', type: 'text' }], /needs a label/);
  bad([{ key: 'a', label: 'A', type: 'number' }], /needs a type: text, url, boolean/);
  bad([{ key: 'a', label: 'A' }], /needs a type/);
  bad([{ key: 'a', label: 'A', type: 'text', max: 0 }], /max must be a whole number from 1 to 500/);
  bad([{ key: 'a', label: 'A', type: 'text', max: 501 }], /max must be a whole number from 1 to 500/);
  bad([{ key: 'a', label: 'A', type: 'url', max: 1.5 }], /max must be a whole number/);
  bad([{ key: 'a', label: 'A', type: 'boolean', max: 5 }], /a tick, so it takes no max/);
  // The sentence names the setting and begins as a manifest sentence does.
  refuses(() => manifestOf([list({ fields: [{ key: 'id', label: 'B', type: 'text' }] })]), /^module\.json: setting "airlines" field key "id"/);
});
await test('a built-in row (the default) is checked with the declaration', () => {
  const m = manifestOf([list({ default: [row('Delta', { code: 'DL', checkIn: 'https://www.delta.com/check-in', hidden: false })] })]);
  assert.deepEqual(m.settings[0].default[0], { id: 'delta', label: 'Delta', icon: 'plane', color: '#336699', code: 'DL', checkIn: 'https://www.delta.com/check-in', hidden: false });
  refuses(() => manifestOf([list({ default: [row('Delta', { checkIn: 'ftp://x.test' })] })]), /^module\.json: setting "airlines" default "Delta": Check-in address must be an http or https address/);
  refuses(() => manifestOf([list({ default: [row('Delta', { nope: 1 })] })]), /default "Delta" has a field "nope" this list does not have/);
});

// --- 2. saving rows ----------------------------------------------------------------------------------------------------------------
await test('a good row comes back with every declared field, in the declared order, and a made id', () => {
  const m = manifestOf([list()]);
  const got = save(m, [row('Delta Air Lines', { code: ' DL ', checkIn: ' https://www.delta.com/ ', hidden: true }), row('Plain')]);
  assert.deepEqual(got, [
    { id: 'delta-air-lines', label: 'Delta Air Lines', icon: 'plane', color: '#336699', code: 'DL', checkIn: 'https://www.delta.com/', hidden: true },
    { id: 'plain', label: 'Plain', icon: 'plane', color: '#336699', code: '', checkIn: '', hidden: false },
  ]);
  assert.deepEqual(Object.keys(got[0]), ['id', 'label', 'icon', 'color', 'code', 'checkIn', 'hidden']);
});
await test('text is one line; control characters become spaces', () => {
  const m = manifestOf([list({ fields: [{ key: 'note', label: 'Note', type: 'text' }] })]);
  assert.equal(save(m, [row('A', { note: 'one\ntwo\u0000   three' })])[0].note, 'one two three');
});
await test('over-long text and addresses are refused, naming the row and the field', () => {
  const m = manifestOf([list()]);
  refuses(() => save(m, [row('Delta', { code: 'ABCD' })]), /^Airlines "Delta": Code is too long \(3 characters at most\)/);
  refuses(() => save(m, [row('Delta', { checkIn: `https://x.test/${'a'.repeat(200)}` })]), /"Delta": Check-in address is too long \(200 characters at most\)/);
  assert.equal(save(m, [row('Delta', { code: 'ABC' })])[0].code, 'ABC', 'exactly the limit is fine');
  const wide = manifestOf([list({ fields: [{ key: 'site', label: 'Site', type: 'url', max: 500 }] })]);
  assert.equal(save(wide, [row('Long', { site: `https://x.test/${'a'.repeat(400)}` })])[0].site.length, 415, 'a longer max is honoured');
});
await test('an address must be a web address: http or https, no sign-in, no spaces', () => {
  const m = manifestOf([list()]);
  for (const bad of ['delta.com', 'javascript:alert(1)', 'ftp://x.test/', 'data:text/html,hi', 'file:///etc/passwd', 'mailto:a@b.test', 'https://u:p@x.test/', 'https://x.test/a b', 'https://']) {
    refuses(() => save(m, [row('Delta', { checkIn: bad })]), /"Delta": Check-in address must /);
  }
  for (const good of ['http://x.test', 'https://www.delta.com/en-us/check-in?a=1#top', '']) assert.equal(save(m, [row('Delta', { checkIn: good })])[0].checkIn, good);
});
await test('an unknown field, and a value of the wrong kind, are refused', () => {
  const m = manifestOf([list()]);
  refuses(() => save(m, [row('Delta', { phone: '555' })]), /^Airlines "Delta" has a field "phone" this list does not have/);
  refuses(() => save(m, [row('Delta', { hidden: 'yes' })]), /"Delta": Hide must be on or off/);
  refuses(() => save(m, [row('Delta', { code: 5 })]), /"Delta": Code must be text/);
  refuses(() => save(m, [row('Delta', { code: { a: 1 } })]), /Code must be text/);
  refuses(() => save(m, [row('Delta', { __proto__: { x: 1 }, constructor: 'x' })]), /field "constructor"/);
});
await test('the row cap and the rest of the row rules still hold', () => {
  const m = manifestOf([list()]);
  assert.equal(save(m, Array.from({ length: 20 }, (_, i) => row(`Row ${i}`))).length, 20);
  refuses(() => save(m, Array.from({ length: 21 }, (_, i) => row(`Row ${i}`))), /at most 20 rows/);
  refuses(() => save(m, [{ label: 'x', color: '#336699' }]), /needs an icon/);
  refuses(() => save(m, [row('')]), /needs a label/);
  refuses(() => save(m, 'x'), /must be a list/);
  const fixed = manifestOf([list({ fixed: ['delta'], default: [row('Delta')] })]);
  refuses(() => save(fixed, [row('Other')]), /"delta" cannot be removed/);
});

await test('maxRows: left out the cap is 20 and the list is unchanged; declared, it is that list\'s own cap, on a save and on the default', () => {
  const plain = manifestOf([list()]);
  assert.equal('maxRows' in plain.settings[0], false, 'nothing added to a list that declares none');
  const m = manifestOf([list({ maxRows: 60 })]);
  assert.equal(m.settings[0].maxRows, 60);
  assert.equal(save(m, Array.from({ length: 56 }, (_, i) => row(`Airline ${i}`))).length, 56);
  assert.equal(save(m, Array.from({ length: 60 }, (_, i) => row(`Airline ${i}`))).length, 60);
  refuses(() => save(m, Array.from({ length: 61 }, (_, i) => row(`Airline ${i}`))), /^Airlines can have at most 60 rows$/);
  assert.equal(manifestOf([list({ maxRows: 100 })]).settings[0].maxRows, 100);
  assert.equal(manifestOf([list({ maxRows: 1, default: [row('One')] })]).settings[0].default.length, 1);
  // A list that declares a lower cap than 20 is held to it.
  refuses(() => save(manifestOf([list({ maxRows: 3 })]), Array.from({ length: 4 }, (_, i) => row(`R${i}`))), /can have at most 3 rows/);
  // The default may be as long as the list's own cap, and no longer.
  assert.equal(manifestOf([list({ maxRows: 30, default: Array.from({ length: 30 }, (_, i) => row(`D${i}`)) })]).settings[0].default.length, 30);
  refuses(() => manifestOf([list({ default: Array.from({ length: 21 }, (_, i) => row(`D${i}`)) })]), /^module\.json: setting "airlines" default can have at most 20 rows$/);
});
await test('a bad maxRows is refused with a module.json sentence', () => {
  const sentence = /^module\.json: setting "airlines" maxRows must be a whole number from 1 to 100$/;
  for (const bad of [0, -1, 101, 1000, 2.5, '60', null, true, [60], {}, NaN]) refuses(() => manifestOf([list({ maxRows: bad })]), sentence);
  const built = (ids) => ids.map((id) => ({ id, ...row(id) }));
  refuses(() => manifestOf([list({ fixed: ['a', 'b', 'c'], default: built(['a', 'b', 'c']), maxRows: 2 })]), /^module\.json: setting "airlines" maxRows must be at least 3, the number of its fixed rows$/);
  assert.equal(manifestOf([list({ fixed: ['a', 'b', 'c'], default: built(['a', 'b', 'c']), maxRows: 3 })]).settings[0].maxRows, 3);
  refuses(() => manifestOf([list({ maxRows: 2, default: [row('A'), row('B'), row('C')] })]), /^module\.json: setting "airlines" maxRows must be at least 3, the number of rows in its default$/);
  // More fixed rows than the default 20 asks for a maxRows of its own.
  const ids = Array.from({ length: 21 }, (_, i) => `row-${String.fromCharCode(97 + i)}`);
  refuses(() => manifestOf([list({ fixed: ids, default: built(ids) })]), /maxRows must be at least 21, the number of its fixed rows/);
  assert.equal(manifestOf([list({ fixed: ids, default: built(ids), maxRows: 21 })]).settings[0].fixed.length, 21);
});

// --- 3. a list with no fields is as it always was ----------------------------------------------------------------------------------
await test('a list that declares no fields: the same rows come out, and a stray key is left out as before', () => {
  const m = manifestOf([{ key: 'airlines', label: 'Airlines', type: 'list', scope: 'environment', fixed: ['other'], maxLength: 11, default: [{ id: 'other', label: 'Other', icon: 'flag', color: '#888888' }] }]);
  assert.deepEqual(m.settings[0].default, [{ id: 'other', label: 'Other', icon: 'flag', color: '#888888' }]);
  assert.equal('fields' in m.settings[0], false);
  const got = save(m, [{ id: 'other', label: 'Other thing that is long', icon: 'flag', color: '#ABCDEF', code: 'x', checkIn: 'not an address' }]);
  assert.deepEqual(got, [{ id: 'other', label: 'Other thing', icon: 'flag', color: '#abcdef' }]);
  refuses(() => save(m, [row('x', { id: 'Bad Id' })]), /has a bad id/);
});

// --- 4 and 5. the control, in node -------------------------------------------------------------------------------------------------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'check-list-fields-page-'));
const escapeStand = "const escapeHtml = (s) => String(s ?? '').replace(/[&<>\"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', \"'\": '&#39;' }[c]));";
const src = fs.readFileSync(path.join(ROOT, 'public/list-rows.js'), 'utf8');
for (const need of ["import { promptDialog } from '/prompt.js';", "import { confirmDialog } from '/confirm.js';", "import '/list-rule.js';", "import { iconTriggerHtml, setIconTrigger, openIconPicker } from '/icon-picker.js';"]) assert.ok(src.includes(need), `public/list-rows.js should have: ${need}`);
const standIn = src
  .replace(/^import \{ escapeHtml \} from '\/brand\.js';/m, escapeStand)
  .replace(/^import \{ colourFields, newRowColours \} from '\/colour-field\.js';/m, 'const colourFields = () => {}; const newRowColours = () => [];')
  .replace(/^import \{ promptDialog \} from '\/prompt\.js';/m, 'const promptDialog = (o) => globalThis.__prompt(o);')
  .replace(/^import \{ confirmDialog \} from '\/confirm\.js';/m, 'const confirmDialog = (o) => globalThis.__confirm(o);')
  .replace(/^import \{ iconTriggerHtml, setIconTrigger, openIconPicker \} from '\/icon-picker\.js';/m, "import { iconTriggerHtml, setIconTrigger, openIconPicker } from './icon-picker.js';") // the picker and its grid rules, copied beside it
  .replace(/^import '\/list-rule\.js';.*$/m, `globalThis.ListRule = (await import('node:module')).createRequire(import.meta.url)(${JSON.stringify(path.join(ROOT, 'public/list-rule.js'))});`);
for (const f of ['icon-picker.js', 'picker-grid.js']) fs.copyFileSync(path.join(ROOT, 'public', f), path.join(tmp, f));
fs.writeFileSync(path.join(tmp, 'list-rows.mjs'), standIn);
const L = await import(pathToFileURL(path.join(tmp, 'list-rows.mjs')).href);

const DEF = { ...list(), fixed: ['delta'], maxLength: 30, value: [] };
const stored = [
  { id: 'delta', label: 'Delta', icon: 'plane', color: '#003366', code: 'DL', checkIn: 'https://www.delta.com/check-in', hidden: false },
  { id: 'my-air', label: 'My Air', icon: 'plane', color: '#336699', code: '', checkIn: '', hidden: true },
];
await test('Copy writes every declared field as pretty JSON, with no id but a fixed row\'s', () => {
  const text = L.listJson(stored, DEF);
  assert.ok(text.includes('\n  {'), 'pretty');
  const back = JSON.parse(text);
  assert.deepEqual(back[0], { id: 'delta', label: 'Delta', icon: 'plane', color: '#003366', code: 'DL', checkIn: 'https://www.delta.com/check-in', hidden: false });
  assert.deepEqual(back[1], { label: 'My Air', icon: 'plane', color: '#336699', code: '', checkIn: '', hidden: true });
  assert.ok(!text.includes('my-air'), 'no made id');
});
await test('Paste of what Copy wrote gives the same rows a save gives', () => {
  const got = L.parseListJson(L.listJson(stored, DEF), DEF);
  assert.ok(!got.error, got.error);
  assert.deepEqual(got.rows, stored);
  assert.deepEqual(got.rows, save(manifestOf([list({ fixed: ['delta'], default: [row('Delta')] })]), JSON.parse(L.listJson(stored, DEF))));
});
await test('Paste refuses what a save refuses, in a sentence that names the row and the field', () => {
  const bad = (rows, re) => { const got = L.parseListJson(typeof rows === 'string' ? rows : JSON.stringify(rows), DEF); assert.ok(got.error && !got.rows && re.test(got.error), `wanted ${re}, got ${JSON.stringify(got)}`); };
  bad('not json', /not JSON/);
  bad('{"label":"x"}', /list of rows/);
  bad([{ id: 'delta', ...row('Delta'), code: 'TOOLONG' }], /^Airlines "Delta": Code is too long/);
  bad([{ id: 'delta', ...row('Delta'), checkIn: 'javascript:alert(1)' }], /"Delta": Check-in address must be an http or https address/);
  bad([{ id: 'delta', ...row('Delta'), phone: '1' }], /"Delta" has a field "phone" this list does not have/);
  bad([row('Other')], /"delta" cannot be removed/);
  bad(Array.from({ length: 21 }, (_, i) => row(`R${i}`)), /at most 20 rows/);
  bad(['x'], /not a row/);
  // The very same refusal a save gives (the part after the setting's name).
  const m = manifestOf([list({ fixed: ['delta'], default: [row('Delta')] })]);
  let saved = '';
  try { save(m, [{ id: 'delta', ...row('Delta'), code: 'TOOLONG' }]); } catch (err) { saved = err.message; }
  assert.equal(L.parseListJson(JSON.stringify([{ id: 'delta', ...row('Delta'), code: 'TOOLONG' }]), DEF).error, saved);
});
await test('Paste is held to the list\'s own cap, with the sentence a save gives', () => {
  const own = { ...DEF, fixed: [], maxRows: 60 };
  const many = (k) => JSON.stringify(Array.from({ length: k }, (_, i) => row(`A${i}`)));
  assert.equal(L.parseListJson(many(56), own).rows.length, 56);
  assert.equal(L.parseListJson(many(60), own).rows.length, 60);
  const got = L.parseListJson(many(61), own);
  assert.equal(got.error, 'Airlines can have at most 60 rows');
  let saved = '';
  try { save(manifestOf([list({ maxRows: 60 })]), JSON.parse(many(61))); } catch (err) { saved = err.message; }
  assert.equal(got.error, saved);
  assert.equal(L.parseListJson(many(21), { ...own, maxRows: undefined }).error, 'Airlines can have at most 20 rows', 'no maxRows: 20 as before');
});
await test('a pasted list with no ids gets ids made from its labels, and ids that were pasted are kept', () => {
  const got = L.parseListJson(JSON.stringify([{ id: 'delta', ...row('Delta') }, row('Delta'), row('Delta')]), DEF);
  assert.deepEqual(got.rows.map((r) => r.id), ['delta', 'delta-2', 'delta-3']);
});

const rowsIn = (html) => (html.match(/<li class="sdk-row list-row/g) || []).length;
await test('the control: Copy and Paste only when the list has fields; one labelled input per field in each row', () => {
  const plain = L.listControl({ key: 'tags', label: 'Tags', fixed: [], maxLength: 30, value: [{ id: 'a', label: 'A', icon: 'flag', color: '#888888' }] });
  assert.ok(!/data-list="copy"|data-list="paste"|list-fields|list-actions|data-lf=/.test(plain), 'no extra controls without fields');
  assert.ok(/<\/ul><button type="button" class="btn btn-small" data-list="add">/.test(plain), 'the Add button is where it was');
  assert.equal(JSON.parse(plain.match(/data-def="([^"]*)"/)[1].replace(/&quot;/g, '"')).fields, undefined);
  const html = L.listControl({ ...DEF, value: stored });
  assert.equal(rowsIn(html), 2);
  assert.ok(/data-list="copy"[^>]*>[^<]*<i[^>]*><\/i> Copy as JSON/.test(html) && /data-list="paste"[^>]*>[^<]*<i[^>]*><\/i> Paste JSON/.test(html), 'Copy as JSON and Paste JSON');
  assert.ok(/data-list-note role="status" aria-live="polite"/.test(html), 'a note a screen reader hears');
  assert.equal((html.match(/data-lf="code"/g) || []).length, 2);
  assert.ok(/<span class="sdk-label">Code<\/span><input type="text" data-lf="code" value="DL" maxlength="3">/.test(html), 'text: labelled, with its limit');
  assert.ok(/<span class="sdk-label">Check-in address<\/span><input type="url" data-lf="checkIn" value="https:\/\/www.delta.com\/check-in" maxlength="200" placeholder="https:\/\/"/.test(html), 'address: labelled, a url box');
  assert.ok(/<input type="checkbox" data-lf="hidden" checked><span class="sdk-choice-text">Hide<\/span>/.test(html), 'tick: the second row\'s is on');
  assert.ok(/<input type="checkbox" data-lf="hidden" ><span/.test(html), 'tick: the first row\'s is off');
  assert.ok(!/<style|style="|#[0-9a-f]{6}(?![0-9a-f])[^"]*"[^>]*class="list-field/.test(html.replace(/value="#[0-9a-f]{6}"/g, '')), 'no inline styles or colours in the fields');
});
await test('the Add button is off when the list is full, and the cap goes to the page with the list', () => {
  const rowsOf = (k) => Array.from({ length: k }, (_, i) => ({ id: `r${i}`, label: `R${i}`, icon: 'flag', color: '#888888' }));
  const addOf = (html) => html.match(/<button[^>]*data-list="add"[^>]*>/)[0];
  assert.ok(!/disabled/.test(addOf(L.listControl({ key: 't', label: 'T', value: rowsOf(19) }))), 'not full at 19 of 20');
  assert.ok(/disabled/.test(addOf(L.listControl({ key: 't', label: 'T', value: rowsOf(20) }))), 'full at 20 when it declares none');
  assert.ok(!/disabled/.test(addOf(L.listControl({ key: 't', label: 'T', maxRows: 60, value: rowsOf(56) }))), 'not full at 56 of 60');
  assert.ok(/disabled/.test(addOf(L.listControl({ key: 't', label: 'T', maxRows: 60, value: rowsOf(60) }))), 'full at 60');
  const html = L.listControl({ key: 't', label: 'T', maxRows: 60, value: rowsOf(1) });
  assert.equal(JSON.parse(html.match(/data-def="([^"]*)"/)[1].replace(/&quot;/g, '"')).maxRows, 60);
  assert.equal('maxRows' in JSON.parse(L.listControl({ key: 't', label: 'T', value: [] }).match(/data-def="([^"]*)"/)[1].replace(/&quot;/g, '"')), false);
});
await test('a value that holds markup is drawn as text', () => {
  const html = L.listControl({ ...DEF, value: [{ id: 'x', label: 'X', icon: 'plane', color: '#336699', code: '"><img src=x onerror=alert(1)>', checkIn: '', hidden: false }] });
  assert.ok(!html.includes('<img'), 'escaped');
});

if (failed) { console.error(`check-list-fields: ${failed} failed, ${n} passed`); process.exit(1); }
console.log(`check-list-fields: ${n} passed`);
