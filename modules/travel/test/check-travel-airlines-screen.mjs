#!/usr/bin/env node
/*
 * check-travel-airlines-screen.mjs -- the Itinerary's Airlines screen: the environment's own airline changes are module data
 * ("airline:<CODE>" keys, environment scope), not a setting, and only owners and the admin change them (a moderator's rights belong to one space; the server refuses them, #1552).
 *   - the manifest: the `airlines` permission (off for everyone but owners), a guards.keys rule that needs it and types the
 *     fields, no `airlines` setting; the server's own guard code run on that rule (a member is refused, a moderator may, bad values are
 *     refused)
 *   - the pure part (travel-lib-airlines.js): rows from stored keys layered on the built-in list, what the screen lists and says,
 *     the value an airline is stored as, Copy as JSON and Paste JSON (one bad row writes nothing)
 *   - the page's wiring, read as code: the plane icon only for an owner or the admin, the dialogs and templates, no settings read,
 *     and no way to write the checked month
 * Exits 1 on any failure.
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const src = new URL('../src/', import.meta.url);
const read = (n) => fs.readFileSync(new URL(n, src), 'utf8');
const manifest = JSON.parse(fs.readFileSync(new URL('../module.json', import.meta.url), 'utf8'));
const lib = new Function(`${read('travel-lib-object.js').match(/function flightNumberOf[\s\S]*?\n  \}\n/)[0]}\n${read('travel-lib-airlines.js')}\nreturn { AIRLINES, airlineLinks, airlineListWith, airlineRowsFrom, airlineEntries, airlineValueFrom, airlineJsonOf, airlineRowsFromJson, airlineFits, airlineCodeOf, airlineCodeOk, airlineKeyOf, AIRLINE_KEY };`)();
const { AIRLINES, airlineLinks, airlineListWith, airlineRowsFrom, airlineEntries, airlineValueFrom, airlineJsonOf, airlineRowsFromJson, airlineFits, airlineCodeOf, airlineCodeOk, airlineKeyOf, AIRLINE_KEY } = lib;

let failures = 0;
const test = (name, fn) => {
  try { fn(); console.log(`ok - ${name}`); } catch (err) { failures += 1; console.log(`not ok - ${name}\n  ${err.message}`); }
};
const wn = AIRLINES.find((a) => a.code === 'WN');
const flight = { kind: 'journey', mode: 'flight', number: 'WN 2483', date: '2026-06-01', time: '10:00' };
const soon = new Date(2026, 5, 1, 8);

// --- the manifest ---------------------------------------------------------------------------------------------------------------
test('the manifest has the airlines permission, a guard that needs it, and no airlines setting', () => {
  const perm = manifest.permissions.find((p) => p.key === 'airlines');
  assert.ok(perm, 'the permission');
  assert.equal(perm.label, 'Change the airline links');
  assert.deepEqual(perm.default, { member: false, guest: false, moderator: false });
  const rule = manifest.guards.keys.find((r) => r.key === 'airline:{code}');
  assert.ok(rule, 'the key rule');
  assert.equal(rule.need, 'airlines');
  assert.deepEqual(rule.fields, { label: { type: 'string', maxLength: 60 }, checkIn: { type: 'string', maxLength: 300 }, status: { type: 'string', maxLength: 300 }, hidden: { type: 'boolean' } });
  assert.equal(manifest.guards.clear, 'clear', 'the clear rule stays');
  assert.deepEqual(manifest.guards.hidden, ['cost', 'estimate', 'confirm', 'paidBy'], 'hidden stays');
  assert.deepEqual((manifest.settings || []).map((s) => s.key), ['markers', 'suggestFlights'], 'no airlines setting; the others stay');
  assert.ok(!JSON.stringify(manifest).includes('Airline links') || !(manifest.settings || []).some((s) => /airline/i.test(s.label)), 'no setting is labelled for airlines');
});

test('the server\'s own guard code holds the rule: members and guests are refused, moderators and owners may, values are typed', () => {
  const guards = createRequire(import.meta.url)('../../../server/module-guards.js');
  const clean = guards.cleanGuards(manifest.guards, manifest.permissions.map((p) => p.key), Error);
  const who = (can, owner = false) => ({ key: 'u1', name: 'U', owner, can: (p) => can.includes(p) || owner, file: () => null });
  const put = (w, key, value, before = null) => guards.checkPut(clean, { key, before, value, who: w, read: () => null });
  const ok = { checkIn: 'https://example.test/in' };
  assert.equal(put(who(['view', 'edit']), 'airline:WN', ok).status, 403, 'a member with edit is refused');
  assert.ok(put(who(['view', 'edit', 'airlines']), 'airline:WN', ok).value, 'a moderator with the permission may');
  assert.ok(put(who([], true), 'airline:WN', ok).value, 'an owner may');
  const moderator = who(['view', 'edit', 'airlines']);
  assert.equal(put(moderator, 'airline:WN', { checkIn: 5 }).status, 400);
  assert.equal(put(moderator, 'airline:WN', { hidden: 'yes' }).status, 400);
  assert.equal(put(moderator, 'airline:WN', { label: 'x'.repeat(61) }).status, 400);
  assert.equal(put(moderator, 'airline:WN', { status: 'https://e.test/' + 'x'.repeat(300) }).status, 400);
  assert.ok(put(moderator, 'airline:WN', { label: 'Zed', checkIn: 'https://z.test/', status: 'https://z.test/s', hidden: true }).value);
  assert.equal(guards.checkDelete(clean, { key: 'airline:WN', before: ok, who: who(['view', 'edit']), read: () => null }).status, 403, 'a member can not delete');
  assert.equal(guards.checkDelete(clean, { key: 'airline:WN', before: ok, who: moderator, read: () => null }), null, 'a moderator can');
  assert.ok(put(who(['view', 'edit']), 'plan:abc', { title: 'x' }).value, 'the trip\'s own keys are untouched');
});

// --- stored rows over the built-in list -------------------------------------------------------------------------------------------
test('rows come from the stored keys: the code from the key, bad keys and values left out', () => {
  const rows = airlineRowsFrom([
    { key: 'airline:WN', value: { checkIn: ' https://example.test/in ', status: '', hidden: false, junk: 1 } },
    { key: 'airline:ZZ', value: { label: 'Zed Air', checkIn: 'https://zed.test/', hidden: true } },
    { key: 'airline:wn', value: { checkIn: 'https://x.test/' } },
    { key: 'airline:ABC', value: { checkIn: 'https://x.test/' } },
    { key: 'plan:1', value: { title: 't' } },
    { key: 'airline:DL', value: 'text' },
    { key: 'airline:AA', value: null },
    null,
  ]);
  assert.deepEqual(rows, [{ code: 'WN', checkIn: 'https://example.test/in' }, { code: 'ZZ', label: 'Zed Air', checkIn: 'https://zed.test/', hidden: true }]);
  assert.deepEqual(airlineRowsFrom(undefined), []);
});
test('stored rows change a flight\'s links: a new address, no links, an added airline; nothing stored leaves the built-in list', () => {
  assert.equal(airlineListWith(airlineRowsFrom([])), AIRLINES);
  const changed = airlineListWith(airlineRowsFrom([{ key: 'airline:WN', value: { checkIn: 'https://example.test/in' } }]));
  assert.equal(airlineLinks(flight, soon, changed).checkIn, 'https://example.test/in');
  assert.equal(airlineLinks(flight, soon, changed).status, wn.status);
  assert.equal(airlineLinks(flight, soon, airlineListWith(airlineRowsFrom([{ key: 'airline:WN', value: { hidden: true } }]))), null);
  const added = airlineListWith(airlineRowsFrom([{ key: 'airline:ZZ', value: { label: 'Zed Air', checkIn: 'https://zed.test/' } }]));
  assert.equal(airlineLinks({ ...flight, number: 'ZZ 12' }, soon, added).name, 'Zed Air');
});

// --- what the screen lists --------------------------------------------------------------------------------------------------------
test('the list has every built-in and every added airline, each marked Built in, Changed or Added, by name', () => {
  const entries = airlineEntries(airlineRowsFrom([
    { key: 'airline:WN', value: { checkIn: 'https://example.test/in' } },
    { key: 'airline:DL', value: { hidden: true } },
    { key: 'airline:ZZ', value: { label: 'Zed Air', checkIn: 'https://zed.test/' } },
  ]));
  assert.equal(entries.length, AIRLINES.length + 1);
  const by = (c) => entries.find((e) => e.code === c);
  assert.equal(by('WN').kind, 'changed');
  assert.equal(by('WN').checkIn, 'https://example.test/in');
  assert.equal(by('WN').status, wn.status);
  assert.equal(by('DL').kind, 'changed');
  assert.equal(by('DL').hidden, true);
  assert.equal(by('AA').kind, 'built-in');
  assert.equal(by('AA').hidden, false);
  assert.equal(by('ZZ').kind, 'added');
  assert.equal(by('ZZ').name, 'Zed Air');
  assert.equal(by('ZZ').built, null);
  const names = entries.map((e) => e.name);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })), 'by name');
  assert.equal(by('AA').checked, '', 'not checked yet while checked is null');
  assert.equal(by('WN').checked, '2026-12', 'a checked entry shows its month');
  assert.equal(airlineEntries([], [{ ...wn, checked: '2026-11', aliases: [] }])[0].checked, '2026-11');
});
test('a search finds an airline by any word of its name, its code or an alias', () => {
  const [e] = airlineEntries([]).filter((a) => a.code === 'WN');
  assert.ok(airlineFits(e, '', null));
  assert.ok(airlineFits(e, 'south', null));
  assert.ok(airlineFits(e, 'wn', null));
  assert.ok(airlineFits(e, 'SWA', null));
  assert.ok(!airlineFits(e, 'delta', null));
  assert.ok(airlineFits(e, 'x', (q, words) => q === 'x' && words.length > 0));
});

// --- what is stored for one airline -----------------------------------------------------------------------------------------------
test('a built-in airline stores only what differs; nothing changed stores nothing; its name is never stored', () => {
  assert.deepEqual(airlineValueFrom({ label: 'Renamed', checkIn: '', status: '', hidden: false }, wn), { value: null });
  assert.deepEqual(airlineValueFrom({ checkIn: wn.checkIn, status: wn.status }, wn), { value: null }, 'the built-in address typed back is the built-in');
  assert.deepEqual(airlineValueFrom({ checkIn: ' https://example.test/in ', status: '' }, wn), { value: { checkIn: 'https://example.test/in' } });
  assert.deepEqual(airlineValueFrom({ hidden: true }, wn), { value: { hidden: true } });
  assert.deepEqual(airlineValueFrom({ status: 'https://example.test/s', hidden: true }, wn), { value: { status: 'https://example.test/s', hidden: true } });
});
test('an added airline needs a name and a page; pages must be https with no sign-in; the words are plain', () => {
  assert.deepEqual(airlineValueFrom({ label: ' Zed Air ', checkIn: 'https://zed.test/', status: '' }, null), { value: { label: 'Zed Air', checkIn: 'https://zed.test/' } });
  assert.equal(airlineValueFrom({ label: '', checkIn: 'https://zed.test/' }, null).field, 'label');
  assert.equal(airlineValueFrom({ label: 'Z'.repeat(61), checkIn: 'https://zed.test/' }, null).field, 'label');
  assert.equal(airlineValueFrom({ label: 'Zed' }, null).error, 'Give a check-in page or a flight-status page.');
  assert.equal(airlineValueFrom({ label: 'Zed', checkIn: 'http://zed.test/' }, null).error, 'The check-in page must start with https:// and have no sign-in in it.');
  assert.equal(airlineValueFrom({ label: 'Zed', status: 'https://u:p@zed.test/' }, null).field, 'status');
  assert.equal(airlineValueFrom({ label: 'Zed', status: 'javascript:alert(1)' }, wn).field, 'status');
  assert.equal(airlineValueFrom({ checkIn: 'https://zed.test/' + 'x'.repeat(300) }, wn).field, 'checkIn');
  for (const text of [airlineValueFrom({ label: 'Zed' }, null).error, airlineValueFrom({ checkIn: 'ftp://x' }, wn).error]) assert.ok(!/\bmodules?\b|—|[\u{1F300}-\u{1FAFF}]/u.test(text), text);
});
test('the code is two letters or digits, upper-cased, and the key is airline:<CODE>', () => {
  assert.equal(airlineCodeOf(' wn '), 'WN');
  assert.ok(airlineCodeOk('6E') && airlineCodeOk('WN'));
  for (const bad of ['', 'W', 'WNN', 'W-', 'w n']) assert.ok(!airlineCodeOk(bad), bad);
  assert.equal(airlineKeyOf('WN'), 'airline:WN');
  assert.equal(AIRLINE_KEY, 'airline:');
});
test('the screen can not write the checked month: it is in no stored value and no write', () => {
  const v = airlineValueFrom({ label: 'Z', checkIn: 'https://z.test/', checked: '2026-11' }, null).value;
  assert.deepEqual(Object.keys(v).sort(), ['checkIn', 'label']);
  assert.equal(airlineRowsFromJson('[{"code":"ZZ","label":"Z","checkIn":"https://z.test/","checked":"2026-11"}]').error.includes('"checked"'), true);
  assert.ok(!/storage\.set\([^)]*checked/.test(read('travel.js')));
});

// --- Copy as JSON and Paste JSON --------------------------------------------------------------------------------------------------
test('Copy as JSON gives rows by code that Paste JSON reads back as the same values', () => {
  const rows = airlineRowsFrom([
    { key: 'airline:ZZ', value: { label: 'Zed Air', checkIn: 'https://zed.test/', status: 'https://zed.test/s' } },
    { key: 'airline:DL', value: { hidden: true } },
    { key: 'airline:WN', value: { checkIn: 'https://example.test/in' } },
  ]);
  const text = airlineJsonOf(rows);
  assert.deepEqual(JSON.parse(text), [{ code: 'DL', hidden: true }, { code: 'WN', checkIn: 'https://example.test/in' }, { label: 'Zed Air', code: 'ZZ', checkIn: 'https://zed.test/', status: 'https://zed.test/s' }]);
  const got = airlineRowsFromJson(text);
  assert.deepEqual(got.rows, [
    { code: 'DL', value: { hidden: true }, added: false },
    { code: 'WN', value: { checkIn: 'https://example.test/in' }, added: false },
    { code: 'ZZ', value: { label: 'Zed Air', checkIn: 'https://zed.test/', status: 'https://zed.test/s' }, added: true },
  ]);
});
test('Paste JSON refuses the whole paste for one bad row, in a plain sentence naming the row', () => {
  const bad = (text) => airlineRowsFromJson(text).error;
  assert.equal(bad('nope'), 'That is not JSON. Paste the text Copy as JSON made.');
  assert.equal(bad('{}'), 'The JSON must be a list of airlines, between [ and ].');
  assert.equal(bad('[]'), 'The list is empty.');
  assert.equal(bad('[{"code":"WN","checkIn":"https://a.test/"},{"code":"W"}]'), 'Airline 2: the code must be two letters or digits, such as WN.');
  assert.equal(bad('[{"code":"WN","checkIn":"http://a.test/"}]'), 'Airline 1 (WN): The check-in page must start with https:// and have no sign-in in it.');
  assert.equal(bad('[{"code":"WN"}]'), 'Airline 1 (WN) changes nothing.');
  assert.equal(bad('[{"code":"ZZ","checkIn":"https://z.test/"}]'), 'Airline 1 (ZZ): Give the airline a name.');
  assert.equal(bad('[{"code":"WN","hidden":true},{"code":"wn","hidden":true}]'), 'Airline 2: WN is in the list twice.');
  assert.equal(bad('[{"code":"WN","hidden":"yes"}]'), 'Airline 1: hidden must be true or false.');
  assert.equal(bad('[{"code":"WN","phone":"1"}]').startsWith('Airline 1 has a field "phone"'), true);
  assert.equal(bad('[1]'), 'Airline 1 must look like { "code": "WN" }.');
  assert.equal(bad(JSON.stringify(Array.from({ length: 201 }, () => ({ code: 'WN' })))), 'That is too many airlines (200 at most).');
  assert.ok(airlineRowsFromJson('[{"code":"wn","hidden":true},{"label":"Zed","code":"zz","status":"https://z.test/"}]').rows.length === 2);
});

// --- the page's wiring, read as code ----------------------------------------------------------------------------------------------
test('the plane icon is offered only to whoever can change airlines, and it opens the screen', () => {
  const js = read('travel.js');
  assert.ok(js.includes("const mayAirlines = Boolean(info.user && (info.user.role === 'owner' || info.user.role === 'admin'));"), 'owners and the admin only');
  assert.ok(!/host\.can\('airlines'\)/.test(js), 'a moderator is not let in by the space\'s permission: environment data is the owner\'s');
  assert.ok(js.includes("if (mayAirlines) items.push({ id: 'airlines', icon: 'plane', title: 'Airline links' });"));
  assert.ok(js.includes("if (e.id === 'airlines') return openAirlines();"));
  assert.ok(/function openAirlines\(\) \{\s*if \(!mayAirlines\) return;/.test(js), 'the screen does not open without the permission');
  assert.ok(/function openAirline\(code, from\) \{\s*if \(!mayAirlines\) return;/.test(js));
  assert.ok(/if \(!ed \|\| !mayAirlines/.test(js), 'a save is held to it too');
});
test('the screen is offered to owners and the admin, not to a moderator the space\'s permission lets in', () => {
  const js = read('travel.js');
  const line = js.match(/const mayAirlines = (.*);\n/)[1];
  const offered = (role, can) => new Function('info', 'host', `return ${line};`)({ user: { role } }, { can: () => can });
  assert.equal(offered('owner', true), true);
  assert.equal(offered('admin', true), true);
  for (const role of ['moderator', 'member', 'guest', 'agent', 'setup']) assert.equal(offered(role, true), false, `${role} is not offered it, even where host.can('airlines') is true`);
  assert.equal(new Function('info', 'host', `return ${line};`)({}, { can: () => true }), false, 'no signed-in person, no screen');
});

test('the airlines are read from environment-scope module data, on a change too, and not from settings', () => {
  const js = read('travel.js');
  assert.ok(js.includes("host.storage.list(AIRLINE_KEY, { scope: 'environment' })"));
  assert.ok(js.includes("host.on('change', (e) => {\n    if (e.scope !== 'environment' || !airlineKeyIn(e.key)) return;"));
  assert.ok(js.includes("host.on('changes'"));
  assert.ok(/await loadAirlines\(\);/.test(js), 'read once the page starts');
  assert.ok(!/values\.airlines|useAirlines\((v|values|null)\)/.test(js), 'no setting is read');
  const section = js.slice(js.indexOf('// --- Airline links'), js.indexOf('// --- Print (issue #339)'));
  const writes = section.split('\n').filter((l) => /host\.storage\.(set|delete)\(/.test(l));
  assert.ok(writes.length >= 4, 'the screen writes');
  for (const line of writes) assert.ok(line.includes("scope: 'environment'"), line.trim());
});
test('the dialogs and templates the script uses are in the page, and it builds no markup from strings', () => {
  const html = read('travel.html');
  const js = read('travel.js');
  for (const id of ['airlines-dialog', 'airline-dialog', 'airlines-json-dialog']) assert.ok(new RegExp(`<dialog id="${id}" class="sdk-editor"></dialog>`).test(html), id);
  for (const id of ['tpl-airlines', 'tpl-airline-row', 'tpl-airline-editor', 'tpl-airlines-json']) assert.ok(html.includes(`<template id="${id}">`), id);
  for (const id of ['airlines-find', 'airlines-add', 'airlines-more', 'airlines-list', 'airlines-empty', 'airlines-error', 'airlines-done', 'airlines-close', 'airline-name', 'airline-code', 'airline-checkin', 'airline-status', 'airline-show', 'airline-checked', 'airline-error', 'airline-reset', 'airline-cancel', 'airline-save', 'airlines-json-text', 'airlines-json-go', 'airlines-json-cancel', 'airlines-json-error']) assert.ok(html.includes(`id="${id}"`), id);
  assert.ok(html.includes('data-slot="kind"') && html.includes('data-slot="off"'));
  assert.ok(js.includes("host.ui.editor($('airlines-dialog'") && js.includes("host.ui.editor($('airline-dialog'") && js.includes("host.ui.editor($('airlines-json-dialog'"));
  assert.ok(js.includes('host.menu.show({\n        id: \'airlines-more\''), 'Copy as JSON and Paste JSON are a menu');
  assert.ok(js.includes("label: 'Copy as JSON'") && js.includes("label: 'Paste JSON'"));
  assert.ok(js.includes('host.ui.confirm({'), 'going back and removing ask first');
  assert.ok(/id="airline-reset" hidden>/.test(html));
  const section = js.slice(js.indexOf('// --- Airline links'), js.indexOf('// --- Print (issue #339)'));
  assert.ok(!/innerHTML|\.style\b/.test(section), 'no markup from strings, no inline style');
  assert.ok(!/[—]|[\u{1F300}-\u{1FAFF}]/u.test(section + html), 'no em dash or emoji');
});
test('the phone: rows and buttons are 44px, and the dialogs are the SDK\'s editor window (a sheet on a phone)', () => {
  const css = read('travel-lib-airlines.css');
  assert.ok(/\.airline-pick \{[^}]*min-height: 44px/.test(css));
  assert.ok(/\.airlines-bar > \.btn \{[^}]*--btn-h: 44px/.test(css)); // the button height is the Buttons block's --btn-h (check-buttons)
  assert.ok(/\.airlines-bar > \.menu-btn \{[^}]*min-height: 44px/.test(css));
  assert.ok(/@media \(max-width: 640px\)/.test(css));
  assert.ok(!/#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i.test(css), 'theme tokens only');
});

if (failures) { console.log(`${failures} failed`); process.exit(1); }
console.log('all passed');
