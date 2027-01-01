#!/usr/bin/env node
/*
 * check-layout-shapes.mjs -- Layout picker, step 1 (documentation/plans/plan-layout-picker.md): the shape list
 * (server/layout-shapes.js), the page's copy (public/layout-shapes.js), cleanShape() and whoCantOpen().
 *   1. The list. Nine shapes, in order (the plan's six and decision 42's three). Every share is on the grid (100, 50, two-thirds, one-third), each shape's columns
 *      add up to 100, and its area count matches its columns and stacks. The page's copy equals the server's. The server's
 *      list of what can't share a column agrees with public/composites.js, and the conference and Chat (the column) are
 *      refused in a stacked area too (server/layouts.js no longer cleans free-form stacks; issue #1091, item 5).
 *   2. cleanShape(). Each shape is accepted with modules and with nulls; an unknown shape, a wrong length, an extra key
 *      (a width), a module twice, chat or conference, an unknown module, and Calendar, To-do, Maps or a composite id in
 *      a stacked area are each refused with one sentence. The same ids are fine in area 1.
 *   3. whoCantOpen(). Roles from manifest defaults and from a changed set, never owner or admin, a module off or not
 *      installed marked off, a module with no read guard left out.
 * All in-process: nothing here starts a server.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const server = require('../server/layout-shapes.js');
const { cleanShape, whoCantOpen, SHAPES, GRID, COMPOSITE_PARTS } = server;
// The plan's table, written out here and read from nowhere (plan-layout-picker.md, "The six shapes").
const T = 100 / 3;
const PLAN = [
  { id: 'one', areas: 1, columns: [100], stacked: [] },
  { id: 'two-equal', areas: 2, columns: [50, 50], stacked: [] },
  { id: 'wide-narrow', areas: 2, columns: [200 / 3, T], stacked: [] },
  { id: 'three-equal', areas: 3, columns: [T, T, T], stacked: [] },
  { id: 'tall-split', areas: 3, columns: [50, 50], stacked: [2, 3] },
  { id: 'wide-split', areas: 3, columns: [200 / 3, T], stacked: [2, 3] },
  // For wide monitors (plan-workspaces.md, decision 42).
  { id: 'two-large-right-split', areas: 4, columns: [T, T, T], stacked: [3, 4] },
  { id: 'two-large-left-split', areas: 4, columns: [T, T, T], stacked: [1, 2] },
  { id: 'quarters', areas: 4, columns: [50, 50], stacked: [1, 2, 3, 4] },
  { id: 'large-two-splits', areas: 5, columns: [50, 25, 25], stacked: [2, 3, 4, 5] },
];
const PLAN_GRID = [100, 50, 200 / 3, 100 / 3, 25];

let n = 0;
const ok = (cond, label) => { assert.ok(cond, label); n += 1; };
const same = (got, want, label) => { assert.deepEqual(got, want, label); n += 1; };
const near = (a, b) => Math.abs(a - b) < 1e-9;

// The page's copy is an ES module with a .js name; load it from a temporary .mjs.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'layout-shapes-'));
fs.copyFileSync(path.join(ROOT, 'public/layout-shapes.js'), path.join(dir, 'shapes.mjs'));
fs.copyFileSync(path.join(ROOT, 'public/composites.js'), path.join(dir, 'composites.mjs'));
const page = await import(pathToFileURL(path.join(dir, 'shapes.mjs')).href);
const { COMPOSITES, aliasesFor } = await import(pathToFileURL(path.join(dir, 'composites.mjs')).href);
fs.rmSync(dir, { recursive: true, force: true });

// 1. The list.
const plain = (v) => JSON.parse(JSON.stringify(v));
same(plain(SHAPES), plain(PLAN), 'the server list is the plan table');
same(plain(page.SHAPES), plain(PLAN), 'the page list is the plan table');
same(plain(GRID), plain(PLAN_GRID), 'the grid is full, halves, thirds and quarters');
ok(SHAPES.every((s, i) => s.columns.every((c, j) => c === PLAN[i].columns[j])), 'the shares match the plan to the last digit');
same(SHAPES.map((s) => s.id), ['one', 'two-equal', 'wide-narrow', 'three-equal', 'tall-split', 'wide-split', 'two-large-right-split', 'two-large-left-split', 'quarters', 'large-two-splits'], 'the ten shapes, in order');
same(SHAPES.map((s) => s.areas), [1, 2, 2, 3, 3, 3, 4, 4, 4, 5], 'areas per shape');
for (const s of SHAPES) {
  ok(s.columns.every((c) => GRID.some((g) => near(g, c))), `${s.id}: every share is on the grid`);
  ok(near(s.columns.reduce((a, b) => a + b, 0), 100), `${s.id}: columns add up to 100`);
  const expect = s.areas - s.stacked.length / 2;
  ok(s.columns.length === expect, `${s.id}: ${s.columns.length} columns for ${s.areas} areas with ${s.stacked.length} stacked`);
  ok(s.stacked.every((a) => Number.isInteger(a) && a >= 1 && a <= s.areas) && new Set(s.stacked).size === s.stacked.length, `${s.id}: stacked areas are real area numbers, each once`);
  ok(s.stacked.length % 2 === 0, `${s.id}: a stack is two areas (stacked is in pairs)`);
  for (let i = 0; i < s.stacked.length; i += 2) ok(s.stacked[i + 1] === s.stacked[i] + 1, `${s.id}: a stack's two areas are numbered one after the other, top first`);
}
same(SHAPES.find((s) => s.id === 'tall-split').columns, [50, 50], 'tall-split: two equal columns');
ok(near(SHAPES.find((s) => s.id === 'wide-split').columns[0], 200 / 3) && near(SHAPES.find((s) => s.id === 'wide-split').columns[1], 100 / 3), 'wide-split: two-thirds and one-third');
same(JSON.parse(JSON.stringify(page.SHAPES)), JSON.parse(JSON.stringify(SHAPES)), 'the page copy equals the server list');
ok(page.SHAPES.every((s, i) => s.columns.every((c, j) => c === SHAPES[i].columns[j])), 'the page copy has the same shares to the last digit');
ok(page.shapeById('one') && page.shapeById('nope') === null, "the page's shapeById");
ok(Object.isFrozen(SHAPES) && SHAPES.every((s) => Object.isFrozen(s) && Object.isFrozen(s.columns) && Object.isFrozen(s.stacked)), 'the list is frozen');
const parts = [...new Set(COMPOSITES.flatMap((c) => c.parts))].sort();
same([...COMPOSITE_PARTS].sort(), parts, 'the modules that read as a composite agree with public/composites.js');
ok(!/NEVER_STACKED|function cleanStacks/.test(fs.readFileSync(path.join(ROOT, 'server/layouts.js'), 'utf8')), 'server/layouts.js keeps no free-form stack rule of its own (the shape is the one check)');
ok(['conference', 'chat'].every((id) => cleanShape({ shape: 'tall-split', areas: [null, id, null] }).error), 'the conference and Chat, which never stack, are refused in a stacked area here');

// 2. cleanShape().
const MODS = ['todo', 'calendar', 'maps', 'documents', 'goals', 'schedule'];
const good = (input, label, opts) => { const r = cleanShape(input, opts); ok(r.shape && !r.error, `${label}: ${r.error || ''}`); return r.shape; };
const bad = (input, sentence, label, opts) => { const r = cleanShape(input, opts); ok(r.error && !r.shape, `${label}: refused`); if (sentence) ok(r.error === sentence, `${label}: ${r.error}`); ok(!/\n/.test(r.error) && r.error.endsWith('.'), `${label}: one sentence`); };
good({ shape: 'one', areas: ['documents'] }, 'one');
good({ shape: 'one', areas: [null] }, 'one, empty');
good({ shape: 'two-equal', areas: ['documents', null] }, 'two-equal');
good({ shape: 'wide-narrow', areas: ['calendar', 'documents'] }, 'wide-narrow with Calendar');
good({ shape: 'three-equal', areas: ['maps', 'calendar', 'documents'] }, 'three-equal puts composites anywhere');
good({ shape: 'tall-split', areas: ['calendar', 'documents', 'goals'] }, 'tall-split, Calendar in area 1');
good({ shape: 'wide-split', areas: ['maps', null, 'goals'] }, 'wide-split, Maps in area 1');
good({ shape: 'wide-split', areas: [null, null, null] }, 'wide-split, all empty');
same(good({ shape: 'wide-split', areas: ['documents', 'goals', null] }, 'the answer', { modules: MODS }), { shape: 'wide-split', areas: ['documents', 'goals', null] }, 'the cleaned shape');
bad(undefined, null, 'nothing');
bad([], null, 'a list');
bad({ areas: [null] }, 'Pick a shape from the list.', 'no shape');
bad({ shape: 'seven', areas: [null] }, 'Pick a shape from the list.', 'unknown shape');
bad({ shape: 7, areas: [null] }, 'Pick a shape from the list.', 'shape not text');
bad({ shape: 'three-equal', areas: ['documents', null] }, 'This shape has 3 areas.', 'too few');
bad({ shape: 'one', areas: ['documents', null] }, 'This shape has 1 area.', 'too many');
bad({ shape: 'one' }, 'This shape has 1 area.', 'areas missing');
bad({ shape: 'one', areas: 'documents' }, 'This shape has 1 area.', 'areas not a list');
bad({ shape: 'one', areas: [null], widths: [100] }, null, 'a width');
bad({ shape: 'two-equal', areas: ['todo', 'todo'] }, null, 'a module twice');
ok(cleanShape({ shape: 'two-equal', areas: ['todo', 'todo'] }).error.includes('two areas'), 'twice: says so');
bad({ shape: 'two-equal', areas: ['chat', null] }, "The chat and the call are in the column on the right; they can't go in an area.", 'chat');
bad({ shape: 'two-equal', areas: [null, 'conference'] }, "The chat and the call are in the column on the right; they can't go in an area.", 'conference');
bad({ shape: 'one', areas: [3] }, null, 'a number');
bad({ shape: 'one', areas: ['Bad Id'] }, null, 'a bad id');
bad({ shape: 'one', areas: ['dest:calendar'] }, null, 'a composite id outside a stack still is not a module id');
bad({ shape: 'two-equal', areas: ['unknown', null] }, null, 'a module outside the list', { modules: MODS });
good({ shape: 'two-equal', areas: ['unknown', null] }, 'no list given: any well-formed id passes');
for (const shape of ['tall-split', 'wide-split']) {
  for (const id of ['calendar', 'maps']) {
    for (const at of [1, 2]) {
      const areas = [null, null, null];
      areas[at] = id;
      bad({ shape, areas }, `${id[0].toUpperCase() + id.slice(1)} can't share a column; put it in area 1.`, `${shape}: ${id} in area ${at + 1}`);
    }
  }
}
bad({ shape: 'tall-split', areas: [null, 'chat', null] }, "The chat and the call are in the column on the right; they can't go in an area.", 'chat in a stack says the chat sentence');
good({ shape: 'tall-split', areas: ['documents', 'goals', 'schedule'] }, 'ordinary modules stack');

bad({ shape: 'tall-split', areas: [null, 'dest:calendar', null] }, '"dest:calendar" is not a module you can use here.', 'a composite id is not a module id');
// The new shapes name where a composite can go instead, or that it can go nowhere.
bad({ shape: 'two-large-right-split', areas: [null, null, 'maps', null] }, "Maps can't share a column; put it in area 1 or 2.", 'two-large-right-split: Maps stacked');
bad({ shape: 'two-large-left-split', areas: ['calendar', null, null, null] }, "Calendar can't share a column; put it in area 3 or 4.", 'two-large-left-split: Calendar stacked');
bad({ shape: 'quarters', areas: [null, null, null, 'calendar'] }, "Calendar can't share a column, and every area of this shape does; pick another shape.", 'quarters: Calendar anywhere');
good({ shape: 'two-large-left-split', areas: ['goals', 'documents', 'calendar', 'maps'] }, 'two-large-left-split: composites in areas 3 and 4');
good({ shape: 'quarters', areas: ['goals', 'documents', 'todo', null] }, 'quarters: ordinary modules');
good({ shape: 'large-two-splits', areas: ['calendar', 'goals', 'documents', 'todo', null] }, 'large-two-splits: a composite in the large area');
bad({ shape: 'large-two-splits', areas: [null, null, null, null, 'maps'] }, "Maps can't share a column; put it in area 1.", 'large-two-splits: Maps stacked');
bad({ shape: 'large-two-splits', areas: [null, null, null, null] }, 'This shape has 5 areas.', 'large-two-splits: four areas');
bad({ shape: 'tall-split', areas: [null, 'calendar', null] }, "Chameleon Calendar can't share a column; put it in area 1.", 'the module name as a person reads it', { names: { calendar: 'Chameleon Calendar' } });
bad({ shape: 'tall-split', areas: [null, 'calendar', null] }, '"calendar" is not a module you can use here.', 'a module not allowed here gets that sentence, not the stack one', { modules: ['documents'] });
good({ shape: 'tall-split', areas: [null, 'todo', null] }, 'To-do has its own window: it stacks, the Calendar on or off');
bad({ shape: 'one', areas: [null], ['x'.repeat(80)]: 1 }, null, 'a long unknown key');
ok(!cleanShape({ shape: 'one', areas: [null], ['x'.repeat(80)]: 1 }).error.includes('x'.repeat(41)), 'an unknown key is cut to 40 characters');
for (const options of [null, undefined, 5, 'x', [], {}]) { let r; try { r = cleanShape({ shape: 'one', areas: ['documents'] }, options); } catch (e) { r = { threw: e.message }; } ok(r.shape && !r.threw, `cleanShape takes options ${JSON.stringify(options)}`); }
for (const modules of ['documents', 5, {}, true]) bad({ shape: 'one', areas: ['documents'] }, null, `modules ${JSON.stringify(modules)} that is not a list is refused`, { modules });
good({ shape: 'one', areas: ['documents'] }, 'modules null means any', { modules: null });
bad({ shape: 'one', areas: ['documents'] }, null, 'an empty modules list allows none', { modules: [] });
ok(cleanShape({ shape: 'one', areas: [null] }, { modules: [], names: null }).shape, 'an empty area needs no module');

// The Calendar reads as a composite only where it is on; To-do never does (it has its own window). Checked against the real aliasesFor() of
// public/composites.js, not assumed: an id is refused in a stacked area exactly when the page folds it into a dest:*
// composite (Maps with the Map answering, as the server cannot know that it does not).
const ALL = ['calendar', 'todo', 'maps', 'documents', 'goals', 'whiteboard', 'travel', 'vault', 'schedule'];
for (const [label, on] of [['Calendar on', ALL], ['Calendar off', ALL.filter((id) => id !== 'calendar')]]) {
  const alias = aliasesFor(on, ['map']);
  for (const id of on) {
    const folded = typeof alias[id] === 'string' && alias[id].startsWith('dest:');
    const r = cleanShape({ shape: 'tall-split', areas: [null, id, null] }, { on, modules: on });
    ok(Boolean(r.error) === folded, `${label}: ${id} ${folded ? 'folds into a composite and is refused' : 'is an ordinary module and stacks'} (${r.error || 'accepted'})`);
  }
}
ok(cleanShape({ shape: 'tall-split', areas: [null, 'maps', null] }, { on: ['documents', 'maps'], modules: ['documents', 'maps'] }).error, 'Maps is refused in a stack whatever is on');
const ON = ['calendar', 'goals', 'todo', 'documents', 'whiteboard', 'travel', 'vault'];
const OFF = ON.filter((id) => id !== 'calendar');
for (const areas of [['goals', 'todo', 'documents'], ['documents', 'todo', 'goals'], ['travel', 'vault', 'todo']]) {
  const withCalendar = cleanShape({ shape: 'tall-split', areas }, { modules: ON });
  ok(withCalendar.shape, `${areas}: To-do stacks with the Calendar on (${withCalendar.error})`);
  ok(cleanShape({ shape: 'tall-split', areas }, { modules: OFF }).shape, `${areas}: accepted with the Calendar off`);
}
good({ shape: 'tall-split', areas: ['whiteboard', 'goals', 'documents'] }, 'whiteboard, goals, documents stack with the Calendar on', { modules: ON });
good({ shape: 'tall-split', areas: ['whiteboard', 'goals', 'documents'] }, 'and with it off', { modules: OFF });
good({ shape: 'tall-split', areas: ['todo', 'goals', 'documents'] }, 'To-do in area 1 with the Calendar on', { modules: ON });
bad({ shape: 'tall-split', areas: ['goals', 'calendar', 'documents'] }, "Calendar can't share a column; put it in area 1.", 'Calendar in a stack', { modules: ON });

// 3. whoCantOpen().
const manifests = {
  todo: { id: 'todo', access: { read: 'read' } },
  goals: { id: 'goals', access: { read: 'view' } },
  documents: { id: 'documents', access: {} },
  polls: { id: 'polls' },
};
const defaults = { moderator: { 'module.todo.read': true, 'module.goals.view': true }, member: { 'module.todo.read': true, 'module.goals.view': true }, guest: { 'module.todo.read': false, 'module.goals.view': true } };
same(whoCantOpen(['todo', 'goals', 'documents', 'polls'], { manifests, rolePermissions: defaults }), { todo: { roles: ['guest'] } }, 'guests lack To-do by default; nothing else is listed');
const changed = { ...defaults, member: { ...defaults.member, 'module.todo.read': false }, moderator: {} };
same(whoCantOpen(['todo', 'goals'], { manifests, rolePermissions: changed }), { todo: { roles: ['moderator', 'member', 'guest'] }, goals: { roles: ['moderator'] } }, 'a changed set, in the order moderator, member, guest');
same(whoCantOpen(['todo'], { manifests, rolePermissions: {} }), { todo: { roles: ['moderator', 'member', 'guest'] } }, 'a role left out has none');
ok(!JSON.stringify(whoCantOpen(['todo', 'goals'], { manifests, rolePermissions: {} })).match(/owner|admin/), 'never the owner or the admin');
same(whoCantOpen(['todo', 'missing'], { manifests, rolePermissions: defaults, off: ['todo'] }), { todo: { off: true }, missing: { off: true } }, 'off in the place, and not installed');
same(whoCantOpen([], { manifests }), {}, 'no modules');
same(whoCantOpen(undefined), {}, 'no list');

// whoCantOpen() with odd input.
for (const o of [null, undefined, 5, 'x', []]) { let r; try { r = whoCantOpen(['todo'], o); } catch (e) { r = { threw: e.message }; } ok(!r.threw && r.todo && r.todo.off === true, `whoCantOpen takes options ${JSON.stringify(o)}`); }
same(whoCantOpen(['todo'], { manifests: null, rolePermissions: null, off: null }), { todo: { off: true } }, 'null parts read as empty');
same(whoCantOpen(['constructor', '__proto__', 'toString', 'hasOwnProperty'], { manifests }), { constructor: { off: true }, ['__proto__']: { off: true }, toString: { off: true }, hasOwnProperty: { off: true } }, 'names on Object.prototype are not installed modules');
same(whoCantOpen(['goals'], { manifests, rolePermissions: { moderator: 'yes', member: null, guest: [] }, off: 'goals' }), { goals: { roles: ['moderator', 'member', 'guest'] } }, 'a string off is not matched with includes; odd role sets read as having none');
same(whoCantOpen(['goals', 5, null], { manifests, rolePermissions: defaults }), { 5: { off: true }, null: { off: true } }, 'an id that is not text is off');
// What a person opens through a composite (the maker's notice and a guest's layout answer say what the page does). The
// server's table equals public/composites.js, and canOpenArea() answers what the page does for every set of modules on and
// every set a person can read: the page reads the layout's id through aliasesFor() over the ids this person can open, and
// opens the composite when it is there, else the module itself when it is among them.
{
  same(server.COMPOSITES.map((c) => [c.id, c.main, [...c.parts]]), COMPOSITES.map((c) => [c.id, c.main, [...c.parts]]), 'the server\'s composite table is the page\'s');
  const ids = ['calendar', 'todo', 'maps', 'polls'];
  const subsets = (list) => list.reduce((all, x) => all.concat(all.map((s) => [...s, x])), [[]]);
  const manifests = Object.fromEntries(ids.map((id) => [id, { id, access: { read: 'view' } }]));
  let cases = 0;
  for (const on of subsets(ids)) {
    for (const can of subsets(on)) { // what this person can read, among what is on
      const permissions = Object.fromEntries(can.map((id) => [`module.${id}.view`, true]));
      const alias = aliasesFor(can, ['map']);
      for (const id of ids) {
        const page = Object.hasOwn(alias, id) && typeof alias[id] === 'string' ? true : can.includes(id);
        const got = server.canOpenArea(id, { manifests, permissions, on, off: ids.filter((x) => !on.includes(x)) });
        if (page !== got) assert.fail(`on ${on} can ${can} ${id}: the page ${page}, canOpenArea ${got}`);
        cases += 1;
      }
    }
  }
  ok(cases > 300, `canOpenArea equals the page's reading in ${cases} cases`);
  // The notice: To-do is its own rights, whether or not the Calendar is on.
  const mans = { calendar: { id: 'calendar', access: { read: 'view' } }, todo: { id: 'todo', access: { read: 'view' } } };
  const rp = (g) => ({ moderator: { 'module.calendar.view': true, 'module.todo.view': true }, member: { 'module.calendar.view': true, 'module.todo.view': true }, guest: g });
  const guestCal = rp({ 'module.calendar.view': true });
  same(whoCantOpen(['todo'], { manifests: mans, rolePermissions: guestCal, on: ['calendar', 'todo'] }), { todo: { roles: ['guest'] } }, 'Calendar on, guests read it but not To-do: they can\'t open the To-do area');
  same(whoCantOpen(['todo'], { manifests: mans, rolePermissions: guestCal, on: ['todo'] }), { todo: { roles: ['guest'] } }, 'Calendar off: the same');
  same(whoCantOpen(['todo'], { manifests: mans, rolePermissions: rp({ 'module.todo.view': true }), on: ['calendar', 'todo'] }), {}, 'guests read To-do but not the Calendar: the To-do opens');
  same(whoCantOpen(['todo'], { manifests: mans, rolePermissions: guestCal, on: ['calendar'], off: ['todo'] }), { todo: { off: true } }, 'To-do off with the Calendar on: off, the Calendar does not stand in');
  same(whoCantOpen(['calendar'], { manifests: mans, rolePermissions: guestCal, on: ['calendar', 'todo'] }), {}, 'the Calendar itself is its own rights');
}
// The same, through the page's real path rather than a model of it: the list the page is given (the modules on, readable by
// this person, with a canvas place), composeList() and aliasesFor() over it, and placeShape() placing one area. The area is
// open exactly when canOpenArea() says so, for every set of modules on, every set this person reads, the Map answered or not,
// and each id (and one that is not a module).
{
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'layout-shapes-page-'));
  fs.copyFileSync(path.join(ROOT, 'public/snap-grid.js'), path.join(dir2, 'snap-grid.mjs'));
  fs.writeFileSync(path.join(dir2, 'layouts.mjs'), fs.readFileSync(path.join(ROOT, 'public/layouts.js'), 'utf8').replace("from '/snap-grid.js'", "from './snap-grid.mjs'"));
  fs.copyFileSync(path.join(ROOT, 'public/composites.js'), path.join(dir2, 'composites.mjs'));
  fs.copyFileSync(path.join(ROOT, 'public/layout-shapes.js'), path.join(dir2, 'shapes.mjs'));
  const { placeShape } = await import(pathToFileURL(path.join(dir2, 'layouts.mjs')).href);
  const real = await import(pathToFileURL(path.join(dir2, 'composites.mjs')).href);
  const { shapeById: pageShape } = await import(pathToFileURL(path.join(dir2, 'shapes.mjs')).href);
  fs.rmSync(dir2, { recursive: true, force: true });
  const IDS = ['calendar', 'todo', 'maps', 'polls'];
  const mans = Object.fromEntries(IDS.map((id) => [id, JSON.parse(fs.readFileSync(path.join(ROOT, 'modules', id, 'module.json'), 'utf8'))]));
  const subs = (a) => Array.from({ length: 1 << a.length }, (_, m) => a.filter((_, i) => m & (1 << i)));
  let cases = 0;
  for (const on of subs(IDS)) for (const can of subs(IDS)) for (const mapAnswered of [false, true]) for (const id of [...IDS, 'gone']) {
    const list = IDS.filter((x) => on.includes(x) && can.includes(x)).map((x) => ({ id: x, name: x, canvas: mans[x].surfaces.canvas })).filter((m) => m.canvas);
    const asked = real.compositesToAsk(list.map((m) => m.id)).map((c) => c.dest);
    const answered = mapAnswered ? asked : [];
    const available = real.composeList(list, answered);
    const aliases = real.aliasesFor(list.map((m) => m.id), answered);
    const readId = (x) => { const to = aliases[x]; return typeof to === 'string' ? to : Array.isArray(to) ? to[0] || x : x; };
    const plan = placeShape({ shape: 'one', areas: [id] }, 1400, (x) => available.some((m) => m.id === readId(x)), { shape: pageShape('one'), aliases, narrow: false, chooser: false });
    const permissions = Object.fromEntries(can.map((x) => [`module.${x}.view`, true]));
    const got = server.canOpenArea(id, { manifests: mans, permissions, on, off: IDS.filter((x) => !on.includes(x)) });
    if (plan.slots.some((sl) => sl.id) !== got) assert.fail(`on ${on} read ${can} map ${mapAnswered} ${id}: the page ${!got}, canOpenArea ${got}`);
    cases += 1;
  }
  ok(cases > 1000, `canOpenArea equals what placeShape opens, through composeList and aliasesFor, in ${cases} cases`);
}
console.log(`check-layout-shapes: ${n} checks passed`);
