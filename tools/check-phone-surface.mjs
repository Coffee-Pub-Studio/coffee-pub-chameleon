#!/usr/bin/env node
/*
 * check-phone-surface.mjs -- surfaces.phone (documentation/plans/plan-phone-app.md, question 5 and 6).
 *
 * Static: every bundled module declares surfaces.phone, with a mode, and an `add` that names real actions.provides entries.
 * Install: a good declaration installs and GET /api/modules' view reports its mode (phoneMode); a module that declares
 * nothing is reported as desktop; each bad declaration is refused with a plain sentence.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const req = createRequire(import.meta.url);
const { ModuleManager, cleanManifest } = req('../server/modules.js');
const { zipFiles } = req('../server/module-build.js');

const MODES = ['full', 'view', 'add', 'desktop'];
let n = 0;
const ok = (name) => { n++; console.log(`ok - ${name}`); };

// Every bundled module.
for (const id of fs.readdirSync(path.join(ROOT, 'modules')).sort()) {
  const file = path.join(ROOT, 'modules', id, 'module.json');
  if (!fs.existsSync(file)) continue;
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const phone = raw.surfaces?.phone;
  assert.ok(phone && typeof phone === 'object', `${id}: declare surfaces.phone in module.json`);
  assert.ok(MODES.includes(phone.mode), `${id}: surfaces.phone.mode must be one of ${MODES.join(', ')}`);
  const provided = new Set((raw.actions?.provides || []).map((a) => a.name));
  for (const name of phone.add || []) assert.ok(provided.has(name), `${id}: surfaces.phone.add names "${name}", not in actions.provides`);
  const files = new Set(Object.values(raw.surfaces || {}).flat().map((d) => d && d.entry).filter(Boolean));
  assert.equal(cleanManifest(raw, files).surfaces.phone.mode, phone.mode, `${id}: the cleaned manifest keeps the mode`);
  ok(`${id} declares phone ${phone.mode}${phone.add ? ` (add ${phone.add.join(', ')})` : ''}`);
}

// Install cases.
const ACTIONS = [
  { name: 'addThing', label: 'Add', input: { title: 'string', due: 'date?' }, effect: 'write' },
  { name: 'addBig', label: 'Add big', input: { a: 'string', b: 'string', c: 'string', d: 'string' }, effect: 'write' },
];
const manifestOf = (id, phone, actions = ACTIONS) => ({
  id, name: id, version: '1.0.0', scope: ['space'],
  surfaces: { canvas: { entry: 'canvas.html', mode: ['dock'] }, ...(phone === undefined ? {} : { phone }) },
  actions: { provides: actions },
});
const PAGE = '<!doctype html><html><head><style>\n/*__CSS__*/\n</style></head><body><main id="m"></main><script>\n/*__JS__*/\n</script></body></html>';
const zipOf = (manifest) => zipFiles([['module.json', Buffer.from(JSON.stringify(manifest))], ['canvas.html', Buffer.from(PAGE)]]);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'check-phone-surface-'));

async function install(manifest) {
  const mm = new ModuleManager(fs.mkdtempSync(path.join(tmp, 'data-')));
  try {
    const v = await mm.install(zipOf(manifest), { source: 'bundled' });
    return { view: mm.view(v.id) };
  } catch (err) {
    return { refused: err.message };
  }
}

// The cleaner keeps each added action once.
const dup = cleanManifest(manifestOf('dup', { mode: 'view', add: ['addThing', 'addThing'] }), new Set(['canvas.html']));
assert.deepEqual(dup.surfaces.phone, { mode: 'view', add: ['addThing'] });
ok('the cleaner lists an added action once');

try {
  for (const [label, phone, mode, add] of [
    ['full', { mode: 'full' }, 'full', undefined],
    ['view with an add', { mode: 'view', add: ['addThing'] }, 'view', ['addThing']],
    ['add', { mode: 'add', add: ['addThing'] }, 'add', ['addThing']],
    ['desktop', { mode: 'desktop' }, 'desktop', undefined],
    ['nothing declared', undefined, 'desktop', undefined],
  ]) {
    const r = await install(manifestOf(`good${n}`, phone));
    assert.equal(r.refused, undefined, `${label}: ${r.refused}`);
    assert.equal(r.view.phoneMode, mode, `${label}: reported mode`);
    assert.deepEqual(r.view.surfaces.phone?.add, add, `${label}: add`);
    ok(`installs: ${label} reports ${mode}`);
  }
  for (const [label, phone, text] of [
    ['a string', 'full', /must be an object/],
    ['no mode', {}, /mode must be one of full, view, add, desktop/],
    ['a bad mode', { mode: 'phone' }, /mode must be one of/],
    ['an unknown key', { mode: 'full', hide: true }, /hide is not used/],
    ['add not a list', { mode: 'view', add: 'addThing' }, /list of action names/],
    ['add an unknown action', { mode: 'view', add: ['nope'] }, /"nope", which is not in actions.provides/],
    ['add with four fields', { mode: 'view', add: ['addBig'] }, /4 required fields; a phone form draws at most 3/],
    ['add on a desktop module', { mode: 'desktop', add: ['addThing'] }, /needs a mode other than desktop/],
  ]) {
    const r = await install(manifestOf(`bad${n}`, phone));
    assert.ok(r.refused, `${label}: should be refused`);
    assert.match(r.refused, text, label);
    assert.match(r.refused, /^module\.json: surfaces\.phone/, `${label}: names the field`);
    ok(`refused: ${label}`);
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`check-phone-surface: OK (${n} cases)`);
