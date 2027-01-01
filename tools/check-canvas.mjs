#!/usr/bin/env node
/*
 * check-canvas.mjs -- keep the canvas's grid honest.
 *
 * A space's canvas is a grid of module columns (content over an action bar), and the layout rules are in
 * documentation/architecture/architecture-canvas.md. This fails when the stylesheet drifts back
 * to the measured, absolute-positioned layout it replaced, or when something other than the shared
 * token sets a module header height. It also runs the snap grid's arithmetic (public/snap-grid.js: a change of grid size re-settles
 * snapped modules without overlap) and what a space opens with on entering (public/opens-with.js, the order
 * in documentation/plans/plan-entering.md, "What opens on entering"), which canvas.js's restore() asks.
 *
 *   node tools/check-canvas.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = ['public/style.css', 'public/space.js', 'public/space.html'];
const problems = [];
const fail = (file, detail) => problems.push(`${file}: ${detail}`);

// Values that used to be measured or subtracted by hand. The bar row sizes itself now.
const BANNED = [
  [/--barh\b/, 'the measured bar height (--barh); the bottom row of the grid sizes itself'],
  [/--floatbar-h\b/, 'the measured toolbar height (--floatbar-h); anchor to the bar, do not measure it'],
  [/calc\(\s*100%\s*-\s*var\(--chat-w/, 'subtracting the chat width by hand; the chat is its own grid column'],
];

for (const rel of files) {
  const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  for (const [re, what] of BANNED) if (re.test(text)) fail(rel, `uses ${what}`);
}

// One token sets the module title bar's height (--mf-title-h, the moduleframe block), and only title bars read it.
const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
const sysCss = fs.readFileSync(path.join(ROOT, 'public/sdk/system.css'), 'utf8');
const defs = (css + sysCss).match(/--mf-title-h\s*:\s*\d+px/g) || []; // the one size; a phone only recalculates it from --mf-hit
if (defs.length !== 1) fail('public/sdk/system.css', `--mf-title-h must be defined exactly once (found ${defs.length})`);
if (/--module-header-h\s*:/.test(css + sysCss)) fail('public/style.css', 'the old --module-header-h is gone: the frame\'s --mf-title-h is the one title bar height');

// The moduleframe block of system.css (the module frame, public/module-frame.js): the title bar, the toolbar, the content,
// the status bar and the window's look.
const chromeBlock = sysCss.slice(sysCss.indexOf('/* moduleframe:start */'), sysCss.indexOf('/* moduleframe:end */'));
if (chromeBlock.length < 100) fail('public/sdk/system.css', 'the moduleframe block (moduleframe:start to moduleframe:end) is missing');
if (sysCss.includes('/* modulechrome:start */')) fail('public/sdk/system.css', 'the old Module window block is gone');

// A rule for a title bar (the frame's .mf-titlebar, the chat's and the call's, which draw the same band) must take its
// height from the token.
for (const m of (css + '\n' + chromeBlock).replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const selector = m[1].trim();
  if (!/(\.mf-titlebar|\.chat-head|\.conference-head|\.side-column-call-head|\.chat\s+header)(?![-\w])/.test(selector)) continue;
  const body = m[2];
  for (const decl of body.split(';')) {
    const hm = decl.match(/^\s*(min-|max-)?height\s*:\s*(.+)$/);
    if (hm && !/var\(--mf-title-h\)/.test(hm[2])) {
      fail('public/style.css', `${selector} sets a title bar height of ${hm[2].trim()}; use var(--mf-title-h)`);
    }
  }
}

// Where a closed module window returns to (public/pop-return.js, canvas.js's comeBack).
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-check-'));
  const copy = path.join(tmp, 'pop-return.mjs');
  fs.copyFileSync(path.join(ROOT, 'public/pop-return.js'), copy);
  const { returnPlace } = await import(pathToFileURL(copy).href);
  fs.rmSync(tmp, { recursive: true, force: true });
  const base = { from: 'dock', narrow: false, canDock: true, canFloat: true, full: false };
  for (const [name, input, mode, why] of [
    ['docked, a column free: docks', base, 'dock', ''],
    ['docked, columns full: floats and says why', { ...base, full: true }, 'float', 'full'],
    ['docked, columns full, cannot float: docks (it waits)', { ...base, full: true, canFloat: false }, 'dock', ''],
    ['floating: floats, however full', { ...base, from: 'float', full: true }, 'float', ''],
    ['floating, cannot float: docks', { ...base, from: 'float', canFloat: false }, 'dock', ''],
    ['a phone: its tab', { ...base, from: 'float', narrow: true, full: true }, 'dock', ''],
    ['a phone, cannot dock: floats', { ...base, narrow: true, canDock: false }, 'float', ''],
    ['cannot dock: floats', { ...base, canDock: false }, 'float', ''],
  ]) {
    const got = returnPlace(input);
    if (got.mode !== mode || got.why !== why) fail('public/pop-return.js', `returnPlace, ${name}: got ${JSON.stringify(got)}, want ${mode}/${why}`);
  }
  const canvasJs = fs.readFileSync(path.join(ROOT, 'public/canvas.js'), 'utf8');
  if (!/function popOut[\s\S]*?watchPopup\(win, \(\) => comeBack/.test(canvasJs)) fail('public/canvas.js', 'a module\'s own window must be watched for closing (watchPopup + comeBack)');
  if (!/watchPopup\(win, \(\) => \{\s*if \(opened\.get\(def\.id\) !== mod\) return;/.test(canvasJs)) fail('public/canvas.js', 'a built-in\'s own window must be watched from the start (watchPopup), not only after it loads');
}

// What opens on entering. The page's file is plain ES module syntax under a .js name, imported from a .mjs copy as
// check-nav.mjs does.
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-check-'));
  const copy = path.join(tmp, 'opens-with.mjs');
  fs.copyFileSync(path.join(ROOT, 'public/opens-with.js'), copy);
  fs.copyFileSync(path.join(ROOT, 'public/layout-ids.js'), path.join(tmp, 'layout-ids.js')); // the one list of fixed layouts, imported from beside it
  const { whatOpens, conferenceAllowed, layoutLine, shouldAutoJoin, moveCallOffer, firstVisitLayout, firstVisitShape } = await import(pathToFileURL(copy).href);
  fs.rmSync(tmp, { recursive: true, force: true });
  // GitHub #199: entering joins the call by itself only with the environment's setting on, out of the call, where Join
  // the call would show, not in an aside, and not for a person who left the call since they entered.
  const joinBase = { setting: true, inCall: false, canJoin: true, aside: false, left: false };
  for (const [name, input, want] of [
    ['the setting on, out of the call, may join: joins', joinBase, true],
    ['the setting off: as today, no join', { ...joinBase, setting: false }, false],
    ['the setting absent: no join', { inCall: false, canJoin: true }, false],
    ['the setting not a boolean true: no join', { ...joinBase, setting: 'true' }, false],
    ['already in the call: no join', { ...joinBase, inCall: true }, false],
    ['Away on another space\'s call: no join', { ...joinBase, elsewhere: true }, false],
    ['may not join (no permission, the conference off, a guest without it): no join', { ...joinBase, canJoin: false }, false],
    ['an aside: left as it is', { ...joinBase, aside: true }, false],
    ['left the call since entering: stays out', { ...joinBase, left: true }, false],
    ['nothing given: no join', undefined, false],
  ]) {
    if (shouldAutoJoin(input) !== want) fail('public/opens-with.js', `shouldAutoJoin, ${name}: got ${shouldAutoJoin(input)}, want ${want}`);
  }
  // GitHub #1929 (plan-call-on-move.md, phase 1): what a person on a call is asked when they move to another space themselves.
  const moveBase = { inCall: true, same: false, mayJoin: true, running: true };
  for (const [name, input, want] of [
    ['somebody on that call: Join', moveBase, { join: 'join' }],
    ['nobody on it: Start', { ...moveBase, running: false }, { join: 'start' }],
    ['may not join it: no third choice', { ...moveBase, mayJoin: false }, { join: '' }],
    ['may not join it, and nobody on it: no third choice', { ...moveBase, mayJoin: false, running: false }, { join: '' }],
    ['not on a call: no question', { ...moveBase, inCall: false }, null],
    ['not on a call, nobody there: no question', { ...moveBase, inCall: false, running: false }, null],
    ['the space they are in: no question', { ...moveBase, same: true }, null],
    ['nothing given: no question', undefined, null],
  ]) {
    if (JSON.stringify(moveCallOffer(input)) !== JSON.stringify(want)) fail('public/opens-with.js', `moveCallOffer, ${name}: got ${JSON.stringify(moveCallOffer(input))}, want ${JSON.stringify(want)}`);
  }
  const everyone = () => true;
  const noConference = (id) => id !== 'conference';
  const cases = [
    ['nothing set: the chat and every module on here, without the conference',
      { modules: ['todo', 'notes'], canOpen: everyone }, ['chat', 'todo', 'notes']],
    ['nothing set, a guest: the conference and the chat',
      { modules: ['todo'], canOpen: everyone, guest: true }, ['conference', 'chat']],
    ['nothing set, a guest without the conference: the chat',
      { modules: ['todo'], canOpen: noConference, guest: true }, ['chat']],
    ['the remembered layout wins after a first visit',
      { remembered: ['todo', 'conference'], modules: ['todo', 'notes'] }, ['todo', 'conference']],
    ['a remembered empty layout stays empty',
      { remembered: [], modules: ['todo'] }, []],
    ['a guest has no remembered layout: the conference and the chat',
      { remembered: ['todo'], modules: ['todo', 'notes'], guest: true }, ['conference', 'chat']],
    ['nothing set, less what may not be opened',
      { modules: ['notes', 'gone'], canOpen: (id) => id !== 'gone' }, ['chat', 'notes']],
    ['a remembered repeat opens once',
      { remembered: ['chat', 'chat', 'todo'] }, ['chat', 'todo']],
    ['a template\'s list is no longer read (plan-layout-picker.md, decision 12)',
      { own: ['notes'], modules: ['todo'] }, ['chat', 'todo']],
    // The always-on column (plan-one-bar.md, step 6): asked with `column`, the conference and the chat are left out of
    // what goes on the canvas, whichever list names them; the lists themselves keep them (a phone's tabs).
    ['the column: the remembered layout without the conference and the chat',
      { remembered: ['todo', 'conference', 'chat'], modules: ['todo'], column: true }, ['todo']],
    ['the column: nothing set gives the modules alone',
      { modules: ['todo', 'notes'], column: true }, ['todo', 'notes']],
    ['the column, a guest: nothing on the canvas',
      { modules: ['todo'], guest: true, column: true }, []],
    ['without the column (a phone) the lists hold them as before',
      { remembered: ['todo', 'conference', 'chat'], modules: ['todo'] }, ['todo', 'conference', 'chat']],
    // The composite (plan-calendar-todo.md, step 3; public/composites.js): a stored `calendar` reads as
    // `dest:calendar` while the Calendar is on in the space; `todo` is its own module; the list is not rewritten.
    ['the composite: a remembered list naming calendar opens the composite, and todo opens as itself',
      { remembered: ['todo', 'notes', 'calendar'], modules: ['calendar', 'todo', 'notes'], aliases: { calendar: 'dest:calendar' } }, ['todo', 'notes', 'dest:calendar']],
    ['the composite off (the Calendar off here): a remembered dest:calendar opens nothing, the To-do stays its own',
      { remembered: ['dest:calendar', 'todo', 'notes'], modules: ['todo', 'notes'], aliases: { 'dest:calendar': [] } }, ['todo', 'notes']],
    ['the composite off, the To-do off too: a remembered dest:calendar opens nothing',
      { remembered: ['dest:calendar', 'notes'], modules: ['notes'], aliases: { 'dest:calendar': [] } }, ['notes']],
    ['nothing set with the composite: the chat, the composite in the Calendar\'s place, the rest',
      { modules: ['calendar', 'todo', 'notes'], aliases: { calendar: 'dest:calendar' } }, ['chat', 'dest:calendar', 'todo', 'notes']],
  ];
  for (const [name, input, want] of cases) {
    try {
      assert.deepEqual(whatOpens(input), want);
    } catch {
      fail('public/opens-with.js', `${name}: got ${JSON.stringify(whatOpens(input))}, want ${JSON.stringify(want)}`);
    }
  }
  // The conference switched off in the environment refuses the conference to everyone, an owner (whose permission
  // says yes) included, so a list naming it opens without it.
  const ownerCanOpen = (conferenceEnabled) => (id) => id !== 'conference' || conferenceAllowed({ conferenceEnabled, permitted: true });
  const checks = [
    ['the conference switched off: refused for an owner', conferenceAllowed({ conferenceEnabled: false, permitted: true }), false],
    ['the conference switched on: an owner may open it', conferenceAllowed({ conferenceEnabled: true, permitted: true }), true],
    ['the conference switched on: refused without the permission', conferenceAllowed({ conferenceEnabled: true, permitted: false }), false],
    ['no call service on the server: refused for an owner, the switch on', conferenceAllowed({ callService: false, conferenceEnabled: true, permitted: true }), false],
    ['a call service, the switch on, an owner: allowed', conferenceAllowed({ callService: true, conferenceEnabled: true, permitted: true }), true],
    ['a guest, the conference switched off, for an owner', whatOpens({ guest: true, canOpen: ownerCanOpen(false) }), ['chat']],
    ['a guest, the conference switched on, for an owner', whatOpens({ guest: true, canOpen: ownerCanOpen(true) }), ['conference', 'chat']],
    // Set up's read-only line (plan-layout-picker.md, step 3): the template's layout, its shape and its modules in plain
    // words; with none, what the product opens, each name once.
    ...(() => {
      const names = { whiteboard: 'Whiteboard', goals: 'Goals', documents: 'Documents', schedule: 'Project plan', todo: 'To-do', calendar: 'Calendar', travel: 'Itinerary', vault: 'Vault', polls: 'Polls', chat: 'Chat' };
      const nameOf = (id) => names[id] || id;
      const line = (layout, more = {}) => layoutLine({ layout, nameOf, ...more });
      return [
        ['a template: one empty area', line({ shape: 'one', areas: [null] }), 'One empty area opens. Each person chooses what goes in it.'],
        ['one module', line({ shape: 'one', areas: ['polls'] }), 'Polls fills the workspace.'],
        ['two equal, one empty', line({ shape: 'two-equal', areas: ['calendar', null] }), 'Calendar and an empty area open side by side, the same width. Each person chooses what goes in the empty area.'],
        ['Projects: wide and narrow, To-do narrow beside the Project plan', line({ shape: 'wide-narrow', areas: ['schedule', 'todo'] }), 'Project plan opens wide, with To-do narrow beside it.'],
        ['three equal', line({ shape: 'three-equal', areas: ['goals', null, 'polls'] }), 'Goals, an empty area and Polls open side by side, the same width. Each person chooses what goes in the empty area.'],
        ['Education: tall and split', line({ shape: 'tall-split', areas: ['whiteboard', 'goals', 'documents'] }), 'Whiteboard opens on the left, with Goals above Documents on the right.'],
        ['wide and split, two empty around one module: counted, not named one by one', line({ shape: 'wide-split', areas: [null, 'goals', null] }), 'Goals opens narrow on the right, at the top. The other two areas are empty. Each person chooses what goes in the empty areas.'],
        ['a module off in the space: its area closes up, said', line({ shape: 'wide-narrow', areas: ['travel', 'vault'] }, { canOpen: (id) => id !== 'vault', space: 'trip' }), 'Itinerary opens wide, with Vault narrow beside it. Vault is off in this trip, so its area closes up.'],
        ['two off', line({ shape: 'two-equal', areas: ['goals', 'polls'] }, { canOpen: () => false }), 'Goals and Polls open side by side, the same width. Goals and Polls are off in this space, so their areas close up.'],
        ['an unknown shape reads as none: what the product opens', line({ shape: 'nine', areas: [] }, { modules: ['polls'] }), 'Chat and Polls open.'],
        ['no layout: what the product opens, by name', line(null, { modules: ['todo', 'polls'] }), 'Chat, To-do and Polls open.'],
        ['no layout, nothing that can open', line(null, { modules: ['todo'], canOpen: () => false }), 'Nothing opens.'],
        ['no layout, no names given: the sentence still starts with a capital', layoutLine({ modules: ['todo'] }), 'Chat and todo open.'],
        // Every shape with every mix of empty and filled areas (34): two or three empty areas are counted, never named one by
        // one, so no sentence says "an empty area" twice; the line never needs the word for a module (no "a activity").
        ...[
          ['one', ['whiteboard'], "Whiteboard fills the workspace."],
          ['one', [null], "One empty area opens. Each person chooses what goes in it."],
          ['two-equal', ['whiteboard', 'goals'], "Whiteboard and Goals open side by side, the same width."],
          ['two-equal', ['whiteboard', null], "Whiteboard and an empty area open side by side, the same width. Each person chooses what goes in the empty area."],
          ['two-equal', [null, 'goals'], "An empty area and Goals open side by side, the same width. Each person chooses what goes in the empty area."],
          ['two-equal', [null, null], "Two empty areas open side by side, the same width. Each person chooses what goes in the empty areas."],
          ['wide-narrow', ['whiteboard', 'goals'], "Whiteboard opens wide, with Goals narrow beside it."],
          ['wide-narrow', ['whiteboard', null], "Whiteboard opens wide, with an empty area narrow beside it. Each person chooses what goes in the empty area."],
          ['wide-narrow', [null, 'goals'], "An empty area opens wide, with Goals narrow beside it. Each person chooses what goes in the empty area."],
          ['wide-narrow', [null, null], "Two empty areas open, one wide and one narrow beside it. Each person chooses what goes in the empty areas."],
          ['three-equal', ['whiteboard', 'goals', 'polls'], "Whiteboard, Goals and Polls open side by side, the same width."],
          ['three-equal', ['whiteboard', 'goals', null], "Whiteboard, Goals and an empty area open side by side, the same width. Each person chooses what goes in the empty area."],
          ['three-equal', ['whiteboard', null, 'polls'], "Whiteboard, an empty area and Polls open side by side, the same width. Each person chooses what goes in the empty area."],
          ['three-equal', [null, 'goals', 'polls'], "An empty area, Goals and Polls open side by side, the same width. Each person chooses what goes in the empty area."],
          ['three-equal', ['whiteboard', null, null], "Whiteboard opens on the left, with two empty areas beside it, all the same width. Each person chooses what goes in the empty areas."],
          ['three-equal', [null, 'goals', null], "Goals opens in the middle, with an empty area on each side, all the same width. Each person chooses what goes in the empty areas."],
          ['three-equal', [null, null, 'polls'], "Polls opens on the right, with two empty areas beside it, all the same width. Each person chooses what goes in the empty areas."],
          ['three-equal', [null, null, null], "Three empty areas open side by side, the same width. Each person chooses what goes in the empty areas."],
          ['tall-split', ['whiteboard', 'goals', 'polls'], "Whiteboard opens on the left, with Goals above Polls on the right."],
          ['tall-split', ['whiteboard', 'goals', null], "Whiteboard opens on the left, with Goals above an empty area on the right. Each person chooses what goes in the empty area."],
          ['tall-split', ['whiteboard', null, 'polls'], "Whiteboard opens on the left, with an empty area above Polls on the right. Each person chooses what goes in the empty area."],
          ['tall-split', [null, 'goals', 'polls'], "An empty area opens on the left, with Goals above Polls on the right. Each person chooses what goes in the empty area."],
          ['tall-split', ['whiteboard', null, null], "Whiteboard opens on the left, with two empty areas above each other on the right. Each person chooses what goes in the empty areas."],
          ['tall-split', [null, 'goals', null], "Goals opens on the right, at the top. The other two areas are empty. Each person chooses what goes in the empty areas."],
          ['tall-split', [null, null, 'polls'], "Polls opens on the right, at the bottom. The other two areas are empty. Each person chooses what goes in the empty areas."],
          ['tall-split', [null, null, null], "Three empty areas open: one on the left, and two above each other on the right. Each person chooses what goes in the empty areas."],
          ['wide-split', ['whiteboard', 'goals', 'polls'], "Whiteboard opens wide, with Goals above Polls narrow beside it."],
          ['wide-split', ['whiteboard', 'goals', null], "Whiteboard opens wide, with Goals above an empty area narrow beside it. Each person chooses what goes in the empty area."],
          ['wide-split', ['whiteboard', null, 'polls'], "Whiteboard opens wide, with an empty area above Polls narrow beside it. Each person chooses what goes in the empty area."],
          ['wide-split', [null, 'goals', 'polls'], "An empty area opens wide, with Goals above Polls narrow beside it. Each person chooses what goes in the empty area."],
          ['wide-split', ['whiteboard', null, null], "Whiteboard opens wide, with two empty areas above each other narrow beside it. Each person chooses what goes in the empty areas."],
          ['wide-split', [null, 'goals', null], "Goals opens narrow on the right, at the top. The other two areas are empty. Each person chooses what goes in the empty areas."],
          ['wide-split', [null, null, 'polls'], "Polls opens narrow on the right, at the bottom. The other two areas are empty. Each person chooses what goes in the empty areas."],
          ['wide-split', [null, null, null], "Three empty areas open: one wide, and two above each other narrow beside it. Each person chooses what goes in the empty areas."],
          ['large-two-splits', ['whiteboard', 'goals', 'polls', 'todo', 'vault'], "Whiteboard opens large, with Goals above Polls beside it, and To-do above Vault on the right."],
          ['large-two-splits', [null, null, null, null, null], "Five empty areas open: one large, and two pairs, each one above the other, beside it. Each person chooses what goes in the empty areas."],
        ].map(([shape, areas, want]) => [`${shape} ${JSON.stringify(areas)}`, line({ shape, areas }), want]),
        ['every mix is covered, and no sentence names an empty area twice', (() => {
          const seen = [];
          for (const [id, n] of [['one', 1], ['two-equal', 2], ['wide-narrow', 2], ['three-equal', 3], ['tall-split', 3], ['wide-split', 3]]) {
            for (let mask = 0; mask < 2 ** n; mask += 1) {
              const text = line({ shape: id, areas: [...Array(n)].map((_, i) => (mask & (1 << i) ? null : ['whiteboard', 'goals', 'polls'][i])) });
              if ((text.match(/\ban empty area\b/gi) || []).length > 1) seen.push(text);
            }
          }
          return seen;
        })(), []],
        ['a template\'s word for a module changes nothing (no article to get wrong)', layoutLine({ layout: { shape: 'two-equal', areas: ['goals', null] }, nameOf, module: 'activity' }), 'Goals and an empty area open side by side, the same width. Each person chooses what goes in the empty area.'],
        ['no layout, each name once: To-do is its own', line(null, { modules: ['maps', 'calendar', 'todo'] }), 'Chat, maps, Calendar and To-do open.'],
      ];
    })(),
    // The template's layout on a first visit (plan-layout-picker.md, decision 2): only with no remembered arrangement here,
    // a guest every time.
    ...(() => {
      const shape = { shape: 'tall-split', areas: ['whiteboard', 'goals', 'documents'] };
      return [
        ['a first visit starts from the template\'s shape', firstVisitShape({ shape }), shape],
        ['a second visit: the person\'s own arrangement wins', firstVisitShape({ shape, remembered: ['goals'] }), null],
        ['a remembered empty arrangement, nothing ever placed: the shape again', firstVisitShape({ shape, remembered: [] }), shape],
        ['a guest starts from it every time', firstVisitShape({ shape, remembered: ['goals'], guest: true }), shape],
        ['a guest, even with something placed', firstVisitShape({ shape, remembered: [], placed: true, guest: true }), shape],
        // Nothing chosen is nothing remembered (Thomas, 2026-11-19): the chat and the call alone are not a choice.
        ...(() => {
          const empty = { shape: 'one', areas: [null] };
          return [
            ['Default, back with only the chat remembered and nothing placed: the empty area again', firstVisitShape({ shape: empty, remembered: ['chat'] }), empty],
            ['Default, the chat and the call remembered, nothing placed: the empty area again', firstVisitShape({ shape: empty, remembered: ['conference', 'chat'] }), empty],
            ['Default, Whiteboard chosen in the area: their own arrangement', firstVisitShape({ shape: empty, remembered: ['whiteboard'], placed: true }), null],
            ['Default, Whiteboard chosen, then closed: their own (empty) arrangement, not the area again', firstVisitShape({ shape: empty, remembered: ['chat'], placed: true }), null],
            ['a remembered module with no mark (stored before the mark): chosen', firstVisitShape({ shape: empty, remembered: ['chat', 'polls'] }), null],
            ['Education after its first visit (its modules placed): the remembered arrangement wins', firstVisitShape({ shape, remembered: ['whiteboard', 'goals'], placed: true }), null],
            ['Education with every module closed after: still their own', firstVisitShape({ shape, remembered: [], placed: true }), null],
          ];
        })(),
        ['no layout: none', firstVisitShape({ shape: null }), null],
        ['not a shape record: none', firstVisitShape({ shape: { areas: [] } }), null],
      ];
    })(),
  ];
  for (const [name, got, want] of checks) {
    try {
      assert.deepEqual(got, want);
    } catch {
      fail('public/opens-with.js', `${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
    }
  }
  // The workspace a visit opens on (plan-shared-workspaces.md, step 3): the person's last one, else the space's first visit
  // (the server's firstVisit.layout), else none (the page opens its first tab). A guest has no last one and opens on a
  // shared workspace only: a module's workspace is never a guest's tab.
  const fv = (layout, shape = null) => ({ layout, shape });
  const firstCases = [
    ['nothing resolved: none', firstVisitLayout({}), null],
    ['an answer with no firstVisit: none', firstVisitLayout({ firstVisit: null }), null],
    ['Calendar on a first visit', firstVisitLayout({ firstVisit: fv('calendar') }), 'calendar'],
    ['Maps on a first visit, a shape beside it', firstVisitLayout({ firstVisit: fv('maps', { shape: 'one', areas: ['notes'] }) }), 'maps'],
    ['a shared workspace on a first visit', firstVisitLayout({ firstVisit: fv('labc123') }), 'labc123'],
    ['a returning person: their last one, whatever the first visit says', firstVisitLayout({ firstVisit: fv('calendar'), last: 'ldef456' }), 'ldef456'],
    ['a returning person on a module\'s workspace', firstVisitLayout({ firstVisit: fv('labc123'), last: 'maps' }), 'maps'],
    ['an empty last is no last', firstVisitLayout({ firstVisit: fv('labc123'), last: '' }), 'labc123'],
    ['a guest: the shared first visit, never a last one', firstVisitLayout({ firstVisit: fv('labc123'), last: 'maps', guest: true }), 'labc123'],
    ['a guest: no Calendar tab', firstVisitLayout({ firstVisit: fv('calendar'), guest: true }), null],
    ['a guest: no workspace of any module (the page keeps no list of them: anything but a saved layout is one)', ['maps', 'conference', 'whiteboard', 'documents', 'schedule', 'todo'].map((id) => firstVisitLayout({ firstVisit: fv(id), guest: true })), Array(6).fill(null)],
    ['a member: any module\'s workspace', ['maps', 'conference', 'whiteboard', 'documents', 'schedule', 'todo'].map((id) => firstVisitLayout({ firstVisit: fv(id) })), ['maps', 'conference', 'whiteboard', 'documents', 'schedule', 'todo']],
  ];
  for (const [name, got, want] of firstCases) {
    try {
      assert.deepEqual(got, want);
    } catch {
      fail('public/opens-with.js', `firstVisitLayout, ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
    }
  }
  const spaceJs = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  if (!/allowed: \(\) => conferenceAllowed\(\{ callService: features\.callService, conferenceEnabled: features\.conferenceEnabled/.test(spaceJs)) fail('public/space.js', 'the conference module\'s allowed() must follow the server\'s call service and the environment\'s switch (conferenceAllowed), for owners too');
  if (!/callService: branding\.callService !== false/.test(spaceJs)) fail('public/space.js', 'features.callService must come from branding.callService, so a server with no call service shows no conference');
  const settingsJs = fs.readFileSync(path.join(ROOT, 'public/space-setup.js'), 'utf8');
  if (/setup-opens-with|layoutLine/.test(settingsJs)) fail('public/space-setup.js', 'Set up draws no Opens with line: each workspace\'s own layout is what opens (plan-shared-workspaces.md, step 3)');
  if (/opensWith/.test(settingsJs)) fail('public/space-setup.js', 'no Opens with list is read: the template\'s layout replaces it (plan-layout-picker.md, decision 12)');
  if (/spaceDefaultsOpensWith|state\.draft\.opensWith|data-opens/.test(settingsJs) || /spaceDefaultsOpensWith/.test(fs.readFileSync(path.join(ROOT, 'public/canvas.js'), 'utf8'))) fail('public/space-setup.js', 'Opens with is read only: no switches, no draft, no environment list (the template decides)');
  const canvasJs = fs.readFileSync(path.join(ROOT, 'public/canvas.js'), 'utf8');
  const restore = canvasJs.slice(canvasJs.indexOf('function restore('), canvasJs.indexOf('// --- the toolbar button'));
  if (!/whatOpens\(\{[^}]*\bguest,/s.test(restore)) fail('public/canvas.js', 'restore() must ask whatOpens (opens-with.js) for what to open, with whether this is a guest');
  if (/opened\.has\('conference'\)\) view = 'conference'/.test(restore)) fail('public/canvas.js', 'restore() must start a phone on the first module opened, not always the call');
  // The always-on column (plan-one-bar.md, step 6): wider than a phone restore() opens the conference and the chat in
  // the column, whatever the lists say, and asks whatOpens with `column` so neither goes on the canvas.
  if (!/if \(columnMode\(\)\) for \(const id of builtins\.keys\(\)\) if \(canOpenHere\(id\)\) api_openBuiltin\(id\);/.test(restore)) fail('public/canvas.js', 'restore() opens the conference and the chat in the side column (column mode) before anything else');
  if (!/whatOpens\(\{[^}]*column: columnMode\(\)/s.test(restore)) fail('public/canvas.js', 'restore() must ask whatOpens with column: columnMode()');
  // The workspace that opens (plan-shared-workspaces.md, step 3): the page names it (restore's `tab`, `start`, `base`), and
  // the canvas opens its shape until the person has chosen anything in it (firstVisitShape), placed by the canvas's own loader
  // (loadShape), before a module's workspace (loadLayout) and the person's own list (openList, whatOpens).
  const opener = canvasJs.slice(canvasJs.indexOf('  function openWorkspace(start) {'), canvasJs.indexOf('  // --- saved layouts'));
  if (!/function restore\(\{ tab = null, start = null, base = null, locked: lock = false \} = \{\}\)/.test(canvasJs) || !/takeWorkspace\(tab, base, \{ lock, start \}\);/.test(restore) || !/openWorkspace\(start\);/.test(restore)) fail('public/canvas.js', 'restore() takes the workspace the page names, as this person left it, and opens it');
  if (!/const shape = start && typeof start\.shape === 'string' \? firstVisitShape\(\{ shape: start, remembered: saved\.__open, placed: saved\.__placed === true, guest \}\) : null;/.test(opener)) fail('public/canvas.js', 'openWorkspace() asks firstVisitShape (opens-with.js) with the workspace\'s shape');
  if (!/if \(shape && shapeById\(shape\.shape\)\) \{[\s\S]*?loadShape\(shape\);/.test(opener) || opener.indexOf('loadShape(shape)') > opener.indexOf('loadLayout(start)') || opener.indexOf('loadLayout(start)') > opener.indexOf('openList(')) fail('public/canvas.js', 'openWorkspace() places the shape through loadShape, then a module\'s workspace through loadLayout, then the person\'s own list');
  if (/spaceShape|spaceFirstVisit|spaceDefaultLayout|holdMemory|resumeMemory/.test(canvasJs)) fail('public/canvas.js', 'the canvas keeps no template layout, first visit or held memory of its own: the page names the workspace (plan-shared-workspaces.md, step 3)');
  // Whether anything was chosen (Thomas, 2026-11-19): snapshot() marks `__placed` once a module of the person's own (not
  // the chat or the call) is on the canvas, never on a one-object request (keepLayout returns first), and never unsets it.
  const snapFn = canvasJs.slice(canvasJs.indexOf('  function snapshot() {'), canvasJs.indexOf('  function remember('));
  if (!/if \(suspended \|\| !spaceId \|\| keepLayout\) return;/.test(snapFn) || !/if \(\[\.\.\.opened\.values\(\)\]\.some\(\(p\) => p\.kind !== 'builtin'\)\) saved\.__placed = true;/.test(snapFn) || /__placed = false|delete saved\.__placed/.test(canvasJs)) fail('public/canvas.js', 'snapshot() marks __placed once a module of the person\'s own is on the canvas, and nothing unsets it');
  if (/opensWith/.test(canvasJs)) fail('public/canvas.js', 'no Opens with is read: the template\'s layout replaces it (plan-layout-picker.md, decision 12)');
  // A phone has no layout tabs: the fixed layout that opens first there is its composite or module, as the first tab; for
  // Conference it is the call itself (plan-workspaces.md, step 7), opened as its switch opens it ("Not in a call": it
  // never joins), only where this person may open it, and shown first.
  if (!/function phoneBuiltins\(lead = \[\]\) \{\n    if \(columnMode\(\) \|\| !isNarrow\(\)\) return;/.test(canvasJs) || !/const first = lead\.map\(readId\)\.find\(\(id\) => opened\.has\(id\)\);\n    if \(first\) view = first;/.test(canvasJs)) fail('public/canvas.js', 'on a phone the workspace\'s own modules show first (phoneBuiltins), with the chat as a tab beside them');
  if (!/const first = want\.find\(\(id\) => opened\.has\(id\)\);\n\s*if \(first\) view = first;/.test(opener)) fail('public/canvas.js', 'on a phone the first module opened is the view shown');
  if (!/const builtinList = columnMode\(\) \? \[\] :/.test(canvasJs)) fail('public/canvas.js', 'the Show list leaves the conference and the chat out in column mode');
  const html = fs.readFileSync(path.join(ROOT, 'public/space.html'), 'utf8');
  for (const id of ['side-column', 'side-column-toggle', 'side-column-strip', 'side-column-chat', 'side-column-rail', 'work']) if (!html.includes(`id="${id}"`)) fail('public/space.html', `the always-on column needs #${id}`);
  // The chat on the right (plan-left-nav-layout.md, decision 3 and step 1): the canvas first in #work, then the column, so
  // the column is drawn right of the canvas and comes after it in the reading and Tab order.
  if (!/<div class="work" id="work">\s*(?:<!--[\s\S]*?-->\s*)?<main class="canvas" id="canvas" hidden>[\s\S]*?<\/main>\s*<aside class="side-column" id="side-column"[\s\S]*?<\/aside>\s*<\/div>/.test(html)) fail('public/space.html', '#side-column sits after #canvas inside #work, its last child (the chat on the right)');
  {
    const toggle = html.slice(html.indexOf('id="side-column-toggle"'), html.indexOf('</button>', html.indexOf('id="side-column-toggle"')));
    if (!/fa-angles-right/.test(toggle) || /fa-angles-left/.test(toggle)) fail('public/space.html', 'the open column\'s handle points right, to the edge it folds to (fa-angles-right)');
  }
  if (!/aria-expanded="true"/.test(html.slice(html.indexOf('id="side-column-toggle"') - 200, html.indexOf('id="side-column-toggle"') + 200))) fail('public/space.html', 'the column\'s handle is a button that says whether the column is open (aria-expanded)');
}

// The snap grid's size (public/snap-grid.js; canvas.js's setSnapPitch): shrinking the grid re-settles snapped modules into the
// cells nearest the boxes they were put in, none on another where there is room, never below a module's smallest size, and
// growing it back gives back about the old boxes.
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-check-'));
  const copy = path.join(tmp, 'snap-grid.mjs');
  fs.copyFileSync(path.join(ROOT, 'public/snap-grid.js'), copy);
  const { MIN_W, MIN_H, gridFor, cellBox, snapCell, cellsOverlap, leastSpan, tileFresh, resettle } = await import(pathToFileURL(copy).href);
  fs.rmSync(tmp, { recursive: true, force: true });
  const rect = { left: 0, top: 60, width: 1280, height: 640 };
  const at = (pitch) => gridFor(rect, pitch);
  const rel = (g, b) => ({ x: b.x - g.x, y: b.y - g.y, w: b.w, h: b.h });
  const abs = (g, b) => ({ x: g.x + b.x, y: g.y + b.y, w: b.w, h: b.h });
  const noOverlap = (cells) => { const list = [...cells.values()]; return list.every((a, i) => list.every((b, j) => i === j || !cellsOverlap(a, b))); };
  // Two modules side by side at 130, as the snap-all tiling leaves To-do and Polls.
  const g130 = at(130);
  const start = new Map([['todo', { col: 0, row: 0, cols: 2, rows: 2 }], ['polls', { col: 2, row: 0, cols: 2, rows: 2 }]]);
  const placed = [...start].map(([id, c]) => ({ id, box: rel(g130, cellBox(g130, c)) }));
  const settle = (pitch) => resettle(at(pitch), placed.map((p) => ({ id: p.id, box: abs(at(pitch), p.box) })));
  for (let pitch = 120; pitch >= 50; pitch -= 10) {
    const g = at(pitch);
    const cells = settle(pitch);
    if (!noOverlap(cells)) fail('public/snap-grid.js', `two modules side by side overlap at a grid size of ${pitch}: ${JSON.stringify([...cells])}`);
    for (const [id, c] of cells) {
      const b = cellBox(g, c);
      if (b.w < MIN_W || b.h < MIN_H) fail('public/snap-grid.js', `${id} is below its smallest size at ${pitch}: ${Math.round(b.w)}x${Math.round(b.h)}`);
    }
  }
  const back = settle(130);
  for (const [id, c] of back) {
    if (JSON.stringify(c) !== JSON.stringify(start.get(id))) fail('public/snap-grid.js', `${id} did not come back to its cells at 130 after 50: ${JSON.stringify(c)}`);
  }
  // Every size along the way keeps each box near the one it was put in (within a cell), not its count of cells.
  for (const pitch of [100, 70, 50, 200, 320]) {
    const g = at(pitch);
    for (const [id, c] of settle(pitch)) {
      const want = abs(g, placed.find((p) => p.id === id).box);
      const got = cellBox(g, c);
      const tol = Math.max(g.cw, g.ch);
      const fits = Math.abs(got.x - want.x) <= tol && Math.abs(got.y - want.y) <= tol
        && got.w >= want.w - tol && got.w <= Math.max(want.w, MIN_W + g.cw) + tol
        && got.h >= want.h - tol && got.h <= Math.max(want.h, MIN_H + g.ch) + tol;
      if (!fits) fail('public/snap-grid.js', `${id} at ${pitch} strays from its box: ${JSON.stringify(got)} for ${JSON.stringify(want)}`);
    }
  }
  // Two boxes that fill the canvas side by side: rounding to whole cells at a finer grid makes them a cell too wide
  // together, so one gives up a cell rather than sitting on the other (a 1400x428 canvas, as a space with the call above it).
  {
    const wide = { left: 0, top: 472, width: 1400, height: 428 };
    const two = [{ id: 'todo', box: { x: 8, y: 480, w: 684, h: 412 } }, { id: 'polls', box: { x: 708, y: 480, w: 684, h: 412 } }];
    for (let pitch = 50; pitch <= 320; pitch += 10) {
      const got = resettle(gridFor(wide, pitch), two);
      if (!noOverlap(got)) fail('public/snap-grid.js', `two modules filling the canvas side by side overlap at ${pitch}: ${JSON.stringify([...got])}`);
    }
  }
  // From the real snap-all tiling (tileFresh) at 130, every grid size from 50 to 320: none overlap wherever the smallest
  // sizes fit (as many as whole runs of the smallest size fit across times down), and every module keeps its smallest size.
  const fitsAtLeast = (g, n) => { const l = leastSpan(g); return n <= Math.floor(g.cols / l.cols) * Math.floor(g.rows / l.rows); };
  for (const [n, width, height] of [[4, 1400, 409.5], [6, 1400, 409.5], [8, 1280, 664], [5, 1024, 700], [2, 1400, 409.5], [3, 1400, 409.5]]) {
    const r = { left: 0, top: 50, width, height };
    const g0 = gridFor(r, 130);
    const tiled = tileFresh(g0, n, []).map((c, i) => ({ id: `m${i}`, box: rel(g0, cellBox(g0, c)) }));
    for (let pitch = 50; pitch <= 320; pitch += 10) {
      const g = gridFor(r, pitch);
      const got = resettle(g, tiled.map((t) => ({ id: t.id, box: abs(g, t.box) })));
      if (got.size !== n) fail('public/snap-grid.js', `${n} on ${width}x${height} at ${pitch}: ${got.size} placed`);
      if (fitsAtLeast(g, n) && !noOverlap(got)) fail('public/snap-grid.js', `${n} tiled on ${width}x${height} overlap at ${pitch} though their smallest sizes fit: ${JSON.stringify([...got.values()])}`);
      for (const c of got.values()) {
        const b = cellBox(g, c);
        if (b.w < MIN_W - 0.5 || b.h < MIN_H - 0.5) fail('public/snap-grid.js', `${n} on ${width}x${height} at ${pitch}: a module below its smallest size (${Math.round(b.w)}x${Math.round(b.h)})`);
      }
    }
    const back = resettle(g0, tiled.map((t) => ({ id: t.id, box: abs(g0, t.box) })));
    tileFresh(g0, n, []).forEach((c, i) => {
      if (JSON.stringify(back.get(`m${i}`)) !== JSON.stringify(c)) fail('public/snap-grid.js', `${n} on ${width}x${height}: m${i} did not come back to its tiled cells at 130 (${JSON.stringify(back.get(`m${i}`))})`);
    });
  }
  // Two equal boxes side by side stay equal (within a cell) at every size, rather than one rounding up and the other giving way.
  for (let pitch = 50; pitch <= 320; pitch += 10) {
    const wide = { left: 0, top: 472, width: 1400, height: 428 };
    const g = gridFor(wide, pitch);
    const got = [...resettle(g, [{ id: 'a', box: { x: 8, y: 480, w: 684, h: 412 } }, { id: 'b', box: { x: 708, y: 480, w: 684, h: 412 } }]).values()];
    if (Math.abs(got[0].cols - got[1].cols) > 1) fail('public/snap-grid.js', `two equal boxes at ${pitch} come out ${got[0].cols} and ${got[1].cols} cells wide`);
  }
  // Time: the slider re-settles on every step, so this must take a frame at most. Worst cases at the finest grid.
  const timed = (label, rect, boxes, budget) => {
    const g = gridFor(rect, 50);
    const t0 = performance.now();
    for (let i = 0; i < 5; i += 1) resettle(g, boxes);
    const ms = (performance.now() - t0) / 5;
    if (ms > budget) fail('public/snap-grid.js', `${label}: resettle took ${ms.toFixed(1)} ms at a grid size of 50 (budget ${budget} ms)`);
  };
  const full = (n, w, h) => Array.from({ length: n }, (_, i) => ({ id: `f${i}`, box: { x: 8, y: 8, w: w - 16, h: h - 16 } }));
  timed('2 maximised on 1920x1000', { left: 0, top: 0, width: 1920, height: 1000 }, full(2, 1920, 1000), 16);
  timed('4 maximised on 1920x1000', { left: 0, top: 0, width: 1920, height: 1000 }, full(4, 1920, 1000), 16);
  timed('8 maximised on 1920x1000', { left: 0, top: 0, width: 1920, height: 1000 }, full(8, 1920, 1000), 33);
  timed('12 maximised on 2560x1400', { left: 0, top: 0, width: 2560, height: 1400 }, full(12, 2560, 1400), 33);
  // A small box on a coarse grid still gets a module's smallest size.
  const tiny = snapCell(at(50), { x: 0, y: 60, w: 40, h: 30 });
  const tb = cellBox(at(50), tiny);
  if (tb.w < MIN_W || tb.h < MIN_H) fail('public/snap-grid.js', `a small box snaps below the smallest size: ${Math.round(tb.w)}x${Math.round(tb.h)}`);
  // More modules than the canvas holds: every one still gets cells (sharing, by design), none lost.
  const crowd = Array.from({ length: 12 }, (_, i) => ({ id: `m${i}`, box: { x: 0, y: 60, w: 600, h: 400 } }));
  const crowded = resettle(at(130), crowd);
  if (crowded.size !== 12) fail('public/snap-grid.js', `a crowded canvas lost modules: ${crowded.size} of 12 placed`);
  // canvas.js re-settles through resettle, from the kept `placed` box, and does not overwrite it while it does.
  const canvasJs = fs.readFileSync(path.join(ROOT, 'public/canvas.js'), 'utf8');
  const pitchFn = canvasJs.slice(canvasJs.indexOf('function setSnapPitch('), canvasJs.indexOf('// Drag a floating module by'));
  if (!/resettle\(/.test(pitchFn) || !/keepPlaced: true/.test(pitchFn)) fail('public/canvas.js', 'setSnapPitch must re-settle snapped modules with resettle (snap-grid.js) from their placed box, keeping it');
  if (!/holdStore = true/.test(pitchFn) || !/if \(!preview\) persist\(\)/.test(pitchFn)) fail('public/canvas.js', 'setSnapPitch must store the layout once, when the slider is let go, not on every preview step');
}

// Clean up with the grid off (public/snap-grid.js's tidyBoxes; canvas.js's cleanUp, plan-layout-menu.md): floating modules
// moved fully onto the canvas and apart, a box that fits keeping its size, a box clear of the others not moved, boxes the
// grid holds (taken) kept clear of, and many boxes on a small canvas all still inside it, every one placed.
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-check-'));
  const copy = path.join(tmp, 'snap-grid.mjs');
  fs.copyFileSync(path.join(ROOT, 'public/snap-grid.js'), copy);
  const { MIN_W, MIN_H, TIDY_GAP, tidyBoxes, tidyCells, gridFor, cellBox, resettle, cellsOverlap, leastSpan } = await import(pathToFileURL(copy).href);
  fs.rmSync(tmp, { recursive: true, force: true });
  const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const inside = (b, A) => b.x >= A.x && b.y >= A.y && b.x + b.w <= A.x + A.w && b.y + b.h <= A.y + A.h;
  const check = (label, boxes, area, { taken = [], apart = true } = {}) => {
    const got = tidyBoxes(boxes, area, taken);
    if (got.size !== boxes.length) fail('public/snap-grid.js', `${label}: ${got.size} of ${boxes.length} placed`);
    const list = [...got.values()];
    for (const [id, b] of got) {
      if (!inside(b, area)) fail('public/snap-grid.js', `${label}: ${id} is off the canvas: ${JSON.stringify(b)}`);
      if (b.w < Math.min(MIN_W, area.w) || b.h < Math.min(MIN_H, area.h)) fail('public/snap-grid.js', `${label}: ${id} is below its smallest size: ${b.w}x${b.h}`);
    }
    if (apart) {
      list.forEach((a, i) => list.forEach((b, j) => { if (i < j && overlap(a, b)) fail('public/snap-grid.js', `${label}: two modules overlap: ${JSON.stringify([a, b])}`); }));
      for (const t of taken) for (const b of list) if (overlap(b, t)) fail('public/snap-grid.js', `${label}: a module sits on a snapped one: ${JSON.stringify([b, t])}`);
    }
    return got;
  };
  const area = { x: 8, y: 68, w: 1264, h: 624 }; // a 1280x640 canvas under the header, less the margin
  // Four stacked on one spot, one half off the right edge, one above the top: all fit, so each keeps its size.
  const stacked = [
    { id: 'a', box: { x: 100, y: 100, w: 400, h: 300 } },
    { id: 'b', box: { x: 110, y: 110, w: 400, h: 300 } },
    { id: 'c', box: { x: 1100, y: 120, w: 360, h: 260 } },
    { id: 'd', box: { x: 300, y: -200, w: 320, h: 240 } },
  ];
  const tidied = check('four stacked and off the canvas', stacked, area);
  for (const { id, box } of stacked) {
    const b = tidied.get(id);
    if (b.w !== box.w || b.h !== box.h) fail('public/snap-grid.js', `four stacked: ${id} lost its size though it fits (${b.w}x${b.h} for ${box.w}x${box.h})`);
  }
  if (JSON.stringify(tidied.get('a')) !== JSON.stringify(stacked[0].box)) fail('public/snap-grid.js', `the first module, on the canvas and clear, moved: ${JSON.stringify(tidied.get('a'))}`);
  // Two already apart and on the canvas stay where they are.
  const apart = [{ id: 'x', box: { x: 20, y: 80, w: 500, h: 400 } }, { id: 'y', box: { x: 600, y: 80, w: 500, h: 400 } }];
  const kept = check('two already apart', apart, area);
  for (const { id, box } of apart) if (JSON.stringify(kept.get(id)) !== JSON.stringify(box)) fail('public/snap-grid.js', `two already apart: ${id} moved to ${JSON.stringify(kept.get(id))}`);
  // Bigger than the canvas: brought down to it.
  check('one bigger than the canvas', [{ id: 'big', box: { x: -50, y: 0, w: 3000, h: 2000 } }], area);
  // Three as big as the canvas: they cannot all keep their size, so they are made smaller and set apart.
  check('three canvas-sized', [0, 1, 2].map((i) => ({ id: `f${i}`, box: { x: area.x, y: area.y, w: area.w, h: area.h } })), area);
  // Kept clear of what the grid holds: a snapped module in the middle.
  const g = gridFor({ left: 0, top: 60, width: 1280, height: 640 }, 130);
  const snapped = [...resettle(g, [{ id: 's', box: { x: 400, y: 200, w: 400, h: 300 } }]).values()].map((c) => cellBox(g, c));
  check('around a snapped module', stacked, area, { taken: snapped });
  // Many on a small canvas, more than fit even at the smallest size: every one placed, every one still on the canvas.
  const small = { x: 8, y: 8, w: 684, h: 400 };
  check('twelve on a small canvas', Array.from({ length: 12 }, (_, i) => ({ id: `m${i}`, box: { x: 900 + i * 10, y: -100, w: 500, h: 400 } })), small, { apart: false });
  // One at a time with nowhere free left (Maps over Research, 2026-10-21): each box tidied alone, the earlier ones passed as `taken`,
  // must not land on the same spot as the one before.
  {
    const wall = { x: area.x, y: area.y, w: area.w, h: area.h };
    const placedAlone = [];
    for (let i = 0; i < 3; i += 1) {
      const b = tidyBoxes([{ id: `w${i}`, box: { x: 0, y: 0, w: 440, h: 634 } }], area, [wall, ...placedAlone]).get(`w${i}`);
      if (placedAlone.some((p) => p.x === b.x && p.y === b.y)) fail('public/snap-grid.js', `nowhere free, tidied one at a time: window ${i} sits on the spot of an earlier one: ${JSON.stringify([...placedAlone, b])}`);
      placedAlone.push(b);
    }
  }
  // As many as fit at the smallest size: apart.
  check('four smallest on a small canvas', Array.from({ length: 4 }, (_, i) => ({ id: `n${i}`, box: { x: 0, y: 0, w: 600, h: 380 } })), small);
  // Snap off and on alike: every size from a phone-wide canvas to a wide one, six modules piled up, all on it and apart.
  for (const [w, h] of [[700, 500], [900, 640], [1280, 640], [1920, 1000]]) {
    const A = { x: 8, y: 8, w: w - 16, h: h - 16 };
    check(`six piled on ${w}x${h}`, Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, box: { x: 40 + i * 5, y: 40, w: 420, h: 320 } })), A, { apart: 6 <= Math.floor(A.w / (MIN_W + TIDY_GAP)) * Math.floor(A.h / (MIN_H + TIDY_GAP)) });
  }
  // Clean up with the grid on (tidyCells; QA's repro): a small Chat and three modules a third of the grid wide and its full
  // height, two dragged onto the third. Where the grid holds all of them (12 columns) every one keeps its cells;
  // where it has not (9 and 6 columns), the ones with a place keep theirs and only the rest are made smaller. Never all shrunk
  // because one could not fit, and a second Clean up changes nothing.
  for (const [width, allFit, mustKeep] of [[1600, true, []], [1280, false, ['chat', 'todo']], [900, false, ['chat']]]) {
    const gg = gridFor({ left: 0, top: 77, width, height: 683 }, 130);
    const items = [
      { id: 'chat', cell: { col: 0, row: 0, cols: 2, rows: 3 } },
      { id: 'todo', cell: { col: 4, row: 0, cols: 3, rows: 6 } },
      { id: 'polls', cell: { col: 4, row: 0, cols: 3, rows: 6 } },
      { id: 'calendar', cell: { col: 4, row: 0, cols: 3, rows: 6 } },
    ];
    const got = tidyCells(gg, items);
    const list = [...got.values()];
    const label = `Clean up, snapped, ${gg.cols} columns`;
    if (got.size !== items.length) fail('public/snap-grid.js', `${label}: ${got.size} of ${items.length} placed`);
    list.forEach((a, i) => list.forEach((b, j) => { if (i < j && cellsOverlap(a, b)) fail('public/snap-grid.js', `${label}: two modules overlap: ${JSON.stringify([...got])}`); }));
    const kept = items.filter(({ id, cell }) => got.get(id)?.cols === cell.cols && got.get(id)?.rows === cell.rows).map(({ id }) => id);
    if (allFit && kept.length !== items.length) fail('public/snap-grid.js', `${label}: every module fits at its size, but only ${kept.join(', ') || 'none'} kept it: ${JSON.stringify([...got])}`);
    if (mustKeep.some((id) => !kept.includes(id))) fail('public/snap-grid.js', `${label}: ${mustKeep.join(' and ')} have a place and must keep their size: ${JSON.stringify([...got])}`);
    if (!allFit && kept.length === 0) fail('public/snap-grid.js', `${label}: every module was made smaller`);
    const l = leastSpan(gg);
    for (const [id, c] of got) if (c.cols < l.cols || c.rows < l.rows) fail('public/snap-grid.js', `${label}: ${id} below its smallest size`);
    const again = tidyCells(gg, [...got].map(([id, cell]) => ({ id, cell })));
    if (JSON.stringify([...again]) !== JSON.stringify([...got])) fail('public/snap-grid.js', `${label}: a second Clean up moved something: ${JSON.stringify([...again])}`);
  }
  // canvas.js runs cleanUp() in Window Mode (Thomas, 2026-10-13): floating modules only, in this window, every one
  // tiled to fill the Workspace by fillBoxes (whole cells with the grid on), remembered as a drag is.
  const canvasJs = fs.readFileSync(path.join(ROOT, 'public/canvas.js'), 'utf8');
  const clean = canvasJs.slice(canvasJs.indexOf('  function cleanUp() {'), canvasJs.indexOf('  // The grid\'s size, from the space bar\'s slider'));
  if (!/floaterOf\(p\) && floaterOf\(p\)\.ownerDocument === doc/.test(clean)) fail('public/canvas.js', 'cleanUp() must take only the floating modules in the canvas\'s window');
  if (!/fillBoxes\(mods\.map\(\(p\) => \(\{ id: p\.id, box: cellOf\(p\) \}\)\), \{ x: 0, y: 0, w: g\.cols, h: g\.rows \}, \{ least: \{ w: least\.cols, h: least\.rows \}, integer: true \}\)/.test(clean)) fail('public/canvas.js', 'cleanUp() with the grid on must fill the grid in whole cells (fillBoxes, integer, the least span)');
  if (!/fillBoxes\(mods\.map\(\(p\) => \(\{ id: p\.id, box: currentBox\(floaterOf\(p\)\) \}\)\), \{ x: g\.x, y: g\.y, w: g\.w, h: g\.h \}, \{ least: \{ w: MIN_W \+ TIDY_GAP, h: MIN_H \+ TIDY_GAP \} \}\)/.test(clean)) fail('public/canvas.js', 'cleanUp() with the grid off must fill the whole grid box (fillBoxes over it, each tile at least the smallest size plus the gutter)');
  if (!/remember\(p\.id, \{ layout: 'user' \}\)/.test(clean)) fail('public/canvas.js', 'cleanUp() must remember the places as a drag does');
  if (!/\n    cleanUp,\n/.test(canvasJs)) fail('public/canvas.js', 'the canvas must offer cleanUp()');
}

// Clean up in Window Mode (public/snap-grid.js's fillBoxes; Thomas, 2026-10-13): every floating module tiled to fill
// the whole Workspace, none on another, no gap, none below its least size while the Workspace holds them all, each
// keeping its side (a module left of another stays left of it, one above stays above), a bigger one staying bigger;
// in whole cells with the grid on. Pure, and the same answer for the same input.
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-fill-'));
  const copy = path.join(tmp, 'snap-grid.mjs');
  fs.copyFileSync(path.join(ROOT, 'public/snap-grid.js'), copy);
  const { MIN_W, MIN_H, fillBoxes, gridFor, leastSpan } = await import(pathToFileURL(copy).href);
  fs.rmSync(tmp, { recursive: true, force: true });
  const F = 'public/snap-grid.js';
  const area = { x: 0, y: 44, w: 1000, h: 700 };
  let seed = 11;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const overlaps = (a, b) => a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01;
  const covers = (tiles, A) => Math.abs(tiles.reduce((sum, t) => sum + t.w * t.h, 0) - A.w * A.h) < 0.5
    && tiles.every((t) => t.x >= A.x - 0.01 && t.y >= A.y - 0.01 && t.x + t.w <= A.x + A.w + 0.01 && t.y + t.h <= A.y + A.h + 0.01);
  for (let n = 1; n <= 8; n += 1) {
    for (let round = 0; round < 6; round += 1) {
      const items = Array.from({ length: n }, (_, i) => ({ id: `m${i}`, box: { x: Math.floor(rnd() * 700), y: 44 + Math.floor(rnd() * 400), w: 240 + Math.floor(rnd() * 400), h: 160 + Math.floor(rnd() * 400) } }));
      const got = fillBoxes(items, area);
      const tiles = [...got.values()];
      if (got.size !== n) fail(F, `fillBoxes: ${n} modules, ${got.size} tiles`);
      if (!covers(tiles, area)) fail(F, `fillBoxes: ${n} modules do not fill the 1000x700 workspace: ${JSON.stringify(tiles)}`);
      if (tiles.some((a, i) => tiles.some((b, j) => i !== j && overlaps(a, b)))) fail(F, `fillBoxes: ${n} modules overlap: ${JSON.stringify(tiles)}`);
      for (const [id, t] of got) if (t.w < MIN_W - 0.01 || t.h < MIN_H - 0.01) fail(F, `fillBoxes: ${id} of ${n} is below its least size (${Math.round(t.w)}x${Math.round(t.h)})`);
      if (JSON.stringify([...fillBoxes(items, area)]) !== JSON.stringify([...got])) fail(F, 'fillBoxes must be pure');
    }
  }
  // Sides are kept: two modules side by side stay so, the left one left; one above another stays above. A bigger one
  // stays bigger.
  const pair = fillBoxes([{ id: 'left', box: { x: 10, y: 60, w: 300, h: 300 } }, { id: 'right', box: { x: 600, y: 60, w: 300, h: 300 } }], { x: 0, y: 0, w: 1400, h: 500 });
  if (!(pair.get('left').x < pair.get('right').x && pair.get('left').y === pair.get('right').y)) fail(F, `fillBoxes: two side by side must stay side by side, the left one left: ${JSON.stringify([...pair])}`);
  const stack = fillBoxes([{ id: 'top', box: { x: 10, y: 60, w: 300, h: 200 } }, { id: 'bottom', box: { x: 10, y: 400, w: 300, h: 200 } }], { x: 0, y: 0, w: 600, h: 900 });
  if (!(stack.get('top').y < stack.get('bottom').y && stack.get('top').x === stack.get('bottom').x)) fail(F, `fillBoxes: one above another must stay so: ${JSON.stringify([...stack])}`);
  const sized = fillBoxes([{ id: 'big', box: { x: 0, y: 0, w: 600, h: 500 } }, { id: 'small', box: { x: 700, y: 0, w: 260, h: 200 } }], { x: 0, y: 0, w: 1400, h: 500 });
  if (!(sized.get('big').w > sized.get('small').w)) fail(F, `fillBoxes: the bigger module must stay bigger: ${JSON.stringify([...sized])}`);
  // With the grid on: whole cells, the grid filled, none below the least span (a 1000x700 canvas at 130 holds 9 at 2x2).
  const g = gridFor({ left: 0, top: 44, width: 1000, height: 700 }, 130);
  const least = leastSpan(g);
  for (let n = 1; n <= 8; n += 1) {
    const items = Array.from({ length: n }, (_, i) => ({ id: `m${i}`, box: { x: i % 3, y: Math.floor(i / 3) * 2, w: 2, h: 2 } }));
    const got = fillBoxes(items, { x: 0, y: 0, w: g.cols, h: g.rows }, { least: { w: least.cols, h: least.rows }, integer: true });
    const tiles = [...got.values()];
    if (!tiles.every((t) => [t.x, t.y, t.w, t.h].every(Number.isInteger))) fail(F, `fillBoxes on the grid: ${n} modules must get whole cells: ${JSON.stringify(tiles)}`);
    if (!covers(tiles, { x: 0, y: 0, w: g.cols, h: g.rows })) fail(F, `fillBoxes on the grid: ${n} modules do not fill it: ${JSON.stringify(tiles)}`);
    if (tiles.some((a, i) => tiles.some((b, j) => i !== j && overlaps(a, b)))) fail(F, `fillBoxes on the grid: ${n} modules overlap: ${JSON.stringify(tiles)}`);
    for (const t of tiles) if (t.w < least.cols || t.h < least.rows) fail(F, `fillBoxes on the grid: ${n} modules, one below its least span: ${JSON.stringify(t)}`);
  }
  // Nothing to place; a workspace too small for them all still gives every module a tile inside it.
  if (fillBoxes([], area).size !== 0) fail(F, 'fillBoxes with nothing gives nothing');
  const tight = fillBoxes(Array.from({ length: 4 }, (_, i) => ({ id: `t${i}`, box: { x: i * 10, y: 0, w: 240, h: 160 } })), { x: 0, y: 0, w: 300, h: 200 });
  if (tight.size !== 4 || !covers([...tight.values()], { x: 0, y: 0, w: 300, h: 200 })) fail(F, `fillBoxes: four in a 300x200 workspace still share it: ${JSON.stringify([...tight])}`);
}

// How windows sit in Window Mode (Thomas, 2026-10-13): a tight 4px gap between them, snapped or not, and the same gap at
// the Workspace's edges (the grid sits half a gutter in; a cell's box is inset half a gutter on each side); the window's
// shadow is a hairline, not a drop; a lifted column keeps a modest one; no coloured top edge on a titlebar.
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-gap-'));
  const copy = path.join(tmp, 'snap-grid.mjs');
  fs.copyFileSync(path.join(ROOT, 'public/snap-grid.js'), copy);
  const { SNAP_GAP, TIDY_GAP, gridFor, cellBox, leastSpan } = await import(pathToFileURL(copy).href);
  fs.rmSync(tmp, { recursive: true, force: true });
  const F = 'public/snap-grid.js';
  if (SNAP_GAP !== 4) fail(F, `SNAP_GAP is 4 (got ${SNAP_GAP})`);
  if (TIDY_GAP !== 4) fail(F, `TIDY_GAP is 4 (got ${TIDY_GAP})`);
  const g = gridFor({ left: 2, top: 46, width: 996, height: 696 }, 130); // a 1000x700 canvas at (0, 44), half a gutter in, as canvas.js's snapGrid makes it
  const a = cellBox(g, { col: 0, row: 0, cols: 1, rows: 1 });
  const b = cellBox(g, { col: 1, row: 0, cols: 1, rows: 1 });
  if (Math.abs(b.x - (a.x + a.w) - SNAP_GAP) > 0.01) fail(F, `two cells side by side are a gutter apart (${b.x - (a.x + a.w)})`);
  if (Math.abs(a.x - 0 - SNAP_GAP) > 0.01 || Math.abs(a.y - 44 - SNAP_GAP) > 0.01) fail(F, `the first cell is a gutter from the Workspace's edges (${a.x}, ${a.y - 44})`);
  const all = cellBox(g, { col: 0, row: 0, cols: g.cols, rows: g.rows });
  if (Math.abs(all.x + all.w - (1000 - SNAP_GAP)) > 0.01 || Math.abs(all.y + all.h - (744 - SNAP_GAP)) > 0.01) fail(F, 'a module spanning every cell ends a gutter from the far edges');
  const l = leastSpan(g);
  const least = cellBox(g, { col: 0, row: 0, cols: l.cols, rows: l.rows });
  if (least.w < 240 || least.h < 160) fail(F, `the least span still holds a module's smallest size (${Math.round(least.w)}x${Math.round(least.h)})`);
  const canvasJs = fs.readFileSync(path.join(ROOT, 'public/canvas.js'), 'utf8');
  if (!/win\.innerWidth - SNAP_GAP\)/.test(canvasJs) || !/win\.innerHeight - SNAP_GAP\)/.test(canvasJs)) fail('public/canvas.js', 'clampBox keeps SNAP_GAP clear of the window\'s edges');
  if (!/const half = SNAP_GAP \/ 2;\n\s*return gridFor\(\{ left: s\.left \+ half, top: s\.top \+ half, width: Math\.max\(1, s\.width - SNAP_GAP\), height: Math\.max\(1, s\.height - SNAP_GAP\) \}, snapPitch\(\)\);/.test(canvasJs)) fail('public/canvas.js', 'snapGrid() lays the grid half a gutter in from the canvas\'s edges');
  if ((canvasJs.match(/\{ x: g\.x \+ TIDY_GAP \/ 2, y: g\.y \+ TIDY_GAP \/ 2, w: g\.w - TIDY_GAP, h: g\.h - TIDY_GAP \}/g) || []).length !== 2) fail('public/canvas.js', 'floatAll() and placeWaiting() tidy within half a gutter of the grid (a gutter from the edge)');
  // A floating module is a window: the one shadow of what floats, --shadow-2 (the frame's --mf-shadow, approved on the Prototype).
  if (!/--mf-shadow: var\(--shadow-2\);/.test(chromeBlock) || !/\n\.mf \{[^}]*box-shadow: var\(--mf-shadow\);/.test(chromeBlock)) fail('public/sdk/system.css', 'a floating window\'s shadow is --shadow-2 (the frame\'s --mf-shadow)');
  const floating = /\n\.module-floating \{([^}]*)\}/.exec(css);
  if (!floating || /box-shadow|background|border/.test(floating[1])) fail('public/style.css', 'the floating window\'s look is the frame\'s alone (.module-floating in style.css is where it sits)');
  const installed = /\n\.module-floating\.module-window \{([^}]*)\}/.exec(css);
  if (!installed || !/border: 0;/.test(installed[1]) || !/box-shadow: none;/.test(installed[1]) || !/background: transparent;/.test(installed[1])) fail('public/style.css', 'an installed module\'s floating box draws nothing: its frame is the window');
  const builtin = /\n\.module-floating\.builtin-floating \{([^}]*)\}/.exec(css);
  if (!builtin || !/box-shadow: var\(--mf-shadow\);/.test(builtin[1]) || !/border: 1px solid var\(--mf-edge\);/.test(builtin[1]) || !/border-radius: var\(--radius-large\);/.test(builtin[1])) fail('public/style.css', 'a built-in floating window (the Chat, the call) has the frame\'s window look, from the frame\'s tokens');
  if (!/\.module-lifted \{[^}]*box-shadow: 0 0 0 2px var\(--accent\), 0 4px 12px var\(--shadow-color\);/.test(css)) fail('public/style.css', 'a lifted column keeps the accent ring and a modest shadow (0 4px 12px, the shadow colour)');
  if (/inset 0 3px 0 var\(--tint\)/.test(css)) fail('public/style.css', 'no 3px tint edge anywhere');
}

// The docked limit (public/snap-grid.js's dockLimit and fitDock; plan-docked-limit.md, GitHub #156): a window holds the
// flexible column at 280 px and fixed columns at 240 px each; the conference and the chat keep their columns and installed
// modules give way from the right; at 640 px and below nothing waits. canvas.js builds its columns from it.
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-check-'));
  const copy = path.join(tmp, 'snap-grid.mjs');
  fs.copyFileSync(path.join(ROOT, 'public/snap-grid.js'), copy);
  const grid = await import(pathToFileURL(copy).href);
  fs.rmSync(tmp, { recursive: true, force: true });
  const { DOCK_MIN, FLEX_MIN, NARROW, dockLimit, fitDock } = grid;
  const F = 'public/snap-grid.js';
  if (DOCK_MIN !== 240 || FLEX_MIN !== 280 || NARROW !== 640) fail(F, `DOCK_MIN, FLEX_MIN and NARROW must be 240, 280 and 640 (are ${DOCK_MIN}, ${FLEX_MIN}, ${NARROW})`);
  for (const [w, n] of [[639, Infinity], [640, Infinity], [641, 2], [760, 3], [1000, 4], [1280, 5], [1600, 6], [1920, 7]]) {
    if (dockLimit(w) !== n) fail(F, `dockLimit(${w}) is ${dockLimit(w)}, not ${n}`);
  }
  // A canvas of 640 px or less in a window that is not a phone's (`wide`: beside a wide chat column, or the call In the
  // workspace, plan-workspaces.md step 9): it still has columns, so the same count holds, one at least, and the rest
  // wait; nothing is cut off at the canvas's edge. Above 640 px the answer is the same with or without it.
  for (const [w, n] of [[0, 1], [81, 1], [320, 1], [519, 1], [520, 2], [560, 2], [640, 2], [641, 2], [760, 3], [1280, 5]]) {
    if (dockLimit(w, { wide: true }) !== n) fail(F, `dockLimit(${w}, { wide: true }) is ${dockLimit(w, { wide: true })}, not ${n}`);
  }
  {
    const seven = Array.from({ length: 7 }, (_, i) => ({ id: `m${i + 1}`, width: 460 }));
    const at560 = fitDock(560, seven, { wide: true });
    if (at560.docked.join(',') !== 'm1,m2' || at560.waiting.length !== 5) fail(F, `seven modules on a 560 px canvas in a wide window: two dock and five wait, not ${at560.docked.join(',')} / ${at560.waiting.length} waiting`);
    if ((at560.widths.get('m2') || 0) + FLEX_MIN > 560 || at560.widths.get('m2') < DOCK_MIN) fail(F, `on a 560 px canvas the fixed column fits beside the flexible one (${at560.widths.get('m2')}px)`);
    const at320 = fitDock(320, seven, { wide: true });
    if (at320.docked.join(',') !== 'm1' || at320.waiting.length !== 6) fail(F, `seven modules on a 320 px canvas in a wide window: one docks, not ${at320.docked.join(',')}`);
    if (fitDock(560, seven).waiting.length) fail(F, 'without `wide` (a phone) nothing waits at 560 px');
    if (JSON.stringify(fitDock(1000, seven, { wide: true }).docked) !== JSON.stringify(fitDock(1000, seven).docked)) fail(F, 'above 640 px `wide` changes nothing');
  }
  {
    const cj = fs.readFileSync(path.join(ROOT, 'public/canvas.js'), 'utf8');
    if (!/const fitOpts = \(\) => \(\{ wide: !isNarrow\(\) \}\);/.test(cj)) fail('public/canvas.js', 'the canvas tells the rule when the window is wider than a phone (fitOpts)');
    if ((cj.match(/fitDock\(canvasWidth\(\), specsOf\(cols\), fitOpts\(\)\)/g) || []).length !== 3 || (cj.match(/dockLimit\(canvasWidth\(\), fitOpts\(\)\)/g) || []).length !== 2 || /fitDock\(canvasWidth\(\), specsOf\(cols\)\)|dockLimit\(canvasWidth\(\)\)/.test(cj)) fail('public/canvas.js', 'every fit of the canvas\'s columns says whether the window is wide (three fitDock, two dockLimit)');
  }
  const conference = { id: 'conference', width: 600, flex: true, keep: true };
  const chat = { id: 'chat', width: 320, keep: true };
  const mods = (n, width = 360) => Array.from({ length: n }, (_, i) => ({ id: `m${i + 1}`, width }));
  const six = [conference, chat, ...mods(4)];
  const at760 = fitDock(760, six);
  if (JSON.stringify(at760.docked) !== JSON.stringify(['conference', 'chat', 'm1'])) fail(F, `six columns at 760 px must dock the conference, the chat and m1, not ${JSON.stringify(at760.docked)}`);
  if (JSON.stringify(at760.waiting) !== JSON.stringify(['m2', 'm3', 'm4'])) fail(F, `six columns at 760 px must leave m2, m3 and m4 waiting, not ${JSON.stringify(at760.waiting)}`);
  if (fitDock(641, [conference, chat]).waiting.length || fitDock(700, [conference, chat]).waiting.length) fail(F, 'the conference and the chat alone must both dock at 700 px');
  // In any column order and at every width above 640 px, the conference and the chat never wait; the docked ids keep the
  // column order; the fixed widths fit beside the flexible column, none under 240 px; and the waiting ones are the rightmost.
  const orders = [six, [chat, ...mods(4), conference], [...mods(2), chat, ...mods(4).slice(2), conference], [mods(1)[0], chat, conference, ...mods(5).slice(1)]];
  for (const cols of orders) {
    for (const w of [641, ...Array.from({ length: 88 }, (_, i) => 660 + i * 20)]) {
      const label = `${JSON.stringify(cols.map((c) => c.id))} at ${w} px`;
      const got = fitDock(w, cols);
      if (got.waiting.includes('conference') || got.waiting.includes('chat')) fail(F, `${label}: the conference or the chat is waiting`);
      if (got.docked.length !== Math.min(cols.length, dockLimit(w))) fail(F, `${label}: ${got.docked.length} docked, the limit is ${dockLimit(w)}`);
      if (got.docked.length + got.waiting.length !== cols.length) fail(F, `${label}: a column is lost`);
      const ids = cols.map((c) => c.id);
      if (JSON.stringify(got.docked) !== JSON.stringify(ids.filter((id) => got.docked.includes(id)))) fail(F, `${label}: docked is not in column order: ${JSON.stringify(got.docked)}`);
      if (JSON.stringify(got.waiting) !== JSON.stringify(ids.filter((id) => got.waiting.includes(id)))) fail(F, `${label}: waiting is not in column order`);
      const others = ids.filter((id) => id !== 'conference' && id !== 'chat');
      const lastDocked = Math.max(-1, ...got.docked.filter((id) => others.includes(id)).map((id) => others.indexOf(id)));
      if (got.waiting.some((id) => others.indexOf(id) < lastDocked)) fail(F, `${label}: a module waits while one to its right is docked`);
      const sum = [...got.widths.values()].reduce((a, b) => a + b, 0);
      if (sum > w - FLEX_MIN) fail(F, `${label}: the fixed columns take ${sum} px, more than ${w - FLEX_MIN}`);
      for (const [id, px] of got.widths) if (px < DOCK_MIN) fail(F, `${label}: ${id} is ${px} px, under ${DOCK_MIN}`);
      if (got.widths.has('conference')) fail(F, `${label}: the conference is the flexible column and has no fixed width`);
      if (got.widths.size !== got.docked.length - 1) fail(F, `${label}: every docked column but the flexible one needs a width`);
    }
  }
  // At 640 px and below nothing waits (the space bar is the phone tab bar there).
  for (const w of [0, 390, 639, 640]) if (fitDock(w, [...six, ...mods(9)]).waiting.length) fail(F, `nothing may wait at 640 px or below (at ${w})`);
  // With the conference not docked, the first column is the flexible one.
  const noConf = fitDock(760, [mods(1)[0], chat, ...mods(4).slice(1)]);
  if (JSON.stringify(noConf.docked) !== JSON.stringify(['m1', 'chat', 'm2']) || noConf.widths.has('m1')) fail(F, `with no conference the first column must be flexible: ${JSON.stringify(noConf.docked)}, ${JSON.stringify([...noConf.widths])}`);
  // While they fit, every column keeps its own width; a column narrower than 240 px is shown at 240 px.
  const wide = fitDock(1920, [conference, chat, { id: 'm1', width: 400 }, { id: 'm2', width: 200 }]);
  if (wide.widths.get('chat') !== 320 || wide.widths.get('m1') !== 400 || wide.widths.get('m2') !== 240) fail(F, `at 1920 px the columns must keep their widths: ${JSON.stringify([...wide.widths])}`);
  // Pure: the same answer for the same input, and the input is not changed.
  const input = JSON.stringify(six);
  if (JSON.stringify(fitDock(1000, six).docked) !== JSON.stringify(fitDock(1000, six).docked) || JSON.stringify(six) !== input) fail(F, 'fitDock must be pure');
  // canvas.js takes the 240 px floor from here, and builds its columns from fitDock.
  const canvasJs = fs.readFileSync(path.join(ROOT, 'public/canvas.js'), 'utf8');
  if (/const DOCK_MIN\s*=/.test(canvasJs) || !/import \{[^}]*\bDOCK_MIN\b[^}]*\} from '\/snap-grid\.js'/.test(canvasJs)) fail('public/canvas.js', 'DOCK_MIN must come from snap-grid.js');
  if (/Math\.max\(160,/.test(canvasJs) || /- 160\)/.test(canvasJs)) fail('public/canvas.js', 'the 160 px floor is gone; a fixed column keeps at least DOCK_MIN');
  if (!/fitDock\(/.test(canvasJs.slice(canvasJs.indexOf('function syncDock('), canvasJs.indexOf('function settleDock(')))) fail('public/canvas.js', 'syncDock() must build the columns from fitDock()');
  // The note is in the panel (#modules-menu-note, role="status"), and, only while the panel is closed, in a visually
  // hidden status region outside it (#layout-announce), so a dock with the panel closed is heard, and never twice.
  const spaceJs = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const noteFn = spaceJs.slice(spaceJs.indexOf('function layoutNote('), spaceJs.indexOf('// The space\'s canvas: the Modules menu'));
  if (!/id="modules-menu-note" role="status"/.test(spaceJs)) fail('public/space.js', 'the Layout panel needs its note line, #modules-menu-note, role="status"');
  if (!/onNote: \(text\) => layoutNote\(text\)/.test(spaceJs)) fail('public/space.js', 'createCanvas({ onNote }) must go through layoutNote()');
  if (!/layoutAnnouncer\.id = 'layout-announce'/.test(noteFn) || !/setAttribute\('role', 'status'\)/.test(noteFn) || !/className = 'visually-hidden'/.test(noteFn) || !/doc\.body\.appendChild\(layoutAnnouncer\)/.test(noteFn)) fail('public/space.js', 'layoutNote() must announce through a visually hidden role="status" region on the page, outside the panel');
  if (!/textContent = menuOpen \? '' : t/.test(noteFn) || !/setTimeout\(/.test(noteFn)) fail('public/space.js', 'the region outside the panel is for a closed panel only (decided after the click), so nothing is heard twice');
  if (!/\.visually-hidden\s*\{[^}]*clip-path: inset\(50%\)/.test(css)) fail('public/style.css', '.visually-hidden must hide the status region from sight only');
}

// Saved layouts (public/layouts.js; plan-saved-layouts.md, step 2): layoutOf() turns the canvas into a layout (docked
// first in column order, then floating; floating boxes as fractions; the flexible column without a width), and
// placeLayout() puts one on a canvas (fractions back to pixels, at least the smallest size and on the canvas, snapped
// ones on the grid without overlap, what cannot open left out and named). canvas.js's captureLayout() and loadLayout()
// use them, keep the conference while on the call, fit the columns with fitDock() and remember the result.
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-layouts-'));
  fs.copyFileSync(path.join(ROOT, 'public/snap-grid.js'), path.join(tmp, 'snap-grid.mjs'));
  const src = fs.readFileSync(path.join(ROOT, 'public/layouts.js'), 'utf8');
  if (!src.includes("from '/snap-grid.js'")) fail('public/layouts.js', 'must take the grid arithmetic from snap-grid.js');
  fs.writeFileSync(path.join(tmp, 'layouts.mjs'), src.replace("from '/snap-grid.js'", "from './snap-grid.mjs'"));
  const { layoutOf, placeLayout, leftOutNote, LAYOUT_LIMITS } = await import(pathToFileURL(path.join(tmp, 'layouts.mjs')).href);
  const { MIN_W, MIN_H, DOCK_MIN, gridFor, cellsOverlap } = await import(pathToFileURL(path.join(tmp, 'snap-grid.mjs')).href);
  fs.rmSync(tmp, { recursive: true, force: true });
  const F = 'public/layouts.js';
  if (/\bdocument\.\w|\bwindow\.\w|localStorage/.test(src)) fail(F, 'layouts.js must stay pure: no DOM, no storage');
  const area = { x: 0, y: 77, w: 1600, h: 823 };
  const mods = [
    { id: 'calendar', mode: 'float', order: 5, box: { x: 300, y: 200, w: 400, h: 500 }, snap: false },
    { id: 'chat', mode: 'dock', order: 0, width: 320 },
    { id: 'conference', mode: 'dock', order: -1, flex: true, width: 600 },
    { id: 'todo', mode: 'float', order: 3, box: { x: 900, y: 120, w: 300, h: 300 }, snap: true },
    { id: 'polls', mode: 'float', order: 4, box: { x: 1000, y: 150, w: 300, h: 300 }, snap: true },
    { id: 'travel', mode: 'window', was: 'dock', order: 2, width: 420 },
    { id: 'notes', mode: 'dock', order: 6, width: 100 }, // waiting modules come in as dock: the layout is the intent
  ];
  const input = JSON.stringify(mods);
  const layout = layoutOf(mods, area, { all: false, pitch: 130 });
  if (JSON.stringify(mods) !== input) fail(F, 'layoutOf() must not change its input');
  const ids = layout.modules.map((m) => m.id);
  // The conference and the chat are the always-on column's (plan-one-bar.md, step 6): never saved.
  if (JSON.stringify(ids) !== JSON.stringify(['travel', 'notes', 'todo', 'polls', 'calendar'])) fail(F, `layoutOf(): docked first in column order (a window saved as its old mode), then floating in the order opened, without the conference and the chat, not ${JSON.stringify(ids)}`);
  const by = Object.fromEntries(layout.modules.map((m) => [m.id, m]));
  if (by.travel.dockW !== 420 || by.notes.dockW !== LAYOUT_LIMITS.dockWMin) fail(F, `docked widths are pixels, within the server's 160 to 2000: ${JSON.stringify(layout.modules)}`);
  const flexFirst = layoutOf([{ id: 'map', mode: 'dock', order: 1, flex: true, width: 600 }, { id: 'todo', mode: 'dock', order: 2, width: 300 }], area);
  if ('dockW' in flexFirst.modules[0] || flexFirst.modules[1].dockW !== 300) fail(F, 'the flexible column is saved without a width');
  // An older layout (or a phone's) naming the two: accepted, placed nowhere, never "left out".
  const older = placeLayout({ modules: [{ id: 'conference', mode: 'dock' }, { id: 'chat', mode: 'float', box: { x: 0.7, y: 0.1, w: 0.25, h: 0.5 } }, { id: 'todo', mode: 'dock', dockW: 300 }], snap: { all: false, pitch: 130 } }, area);
  if (older.modules.map((m) => m.id).join() !== 'todo' || older.left.length) fail(F, `placeLayout() accepts the conference and the chat in an older layout and leaves them alone: ${JSON.stringify(older)}`);
  for (const m of layout.modules.filter((x) => x.mode === 'float')) {
    if (!m.box || !['x', 'y', 'w', 'h'].every((k) => m.box[k] >= 0 && m.box[k] <= 1) || m.box.w === 0 || m.box.h === 0) fail(F, `${m.id}: a floating box is fractions of the canvas from 0 to 1: ${JSON.stringify(m.box)}`);
    if ('snap' in m) fail(F, `${m.id}: a module's own snap is never saved (the canvas-level switch is the only one)`);
  }
  if (JSON.stringify(layout.snap) !== JSON.stringify({ all: false, pitch: 130 })) fail(F, 'layoutOf() keeps the canvas-level snap');
  if (layoutOf(Array.from({ length: 30 }, (_, i) => ({ id: `m${i}`, mode: 'dock', order: i })), area).modules.length !== LAYOUT_LIMITS.modules) fail(F, `a layout holds at most ${LAYOUT_LIMITS.modules} modules`);
  if (layoutOf([{ id: 'x', mode: 'window', canDock: false }], area).modules[0].mode !== 'float') fail(F, 'a window that cannot dock is saved floating');
  // The same size gives back the same boxes (within a pixel); the free ones exactly where they were.
  const same = placeLayout(layout, area);
  const back = Object.fromEntries(same.modules.map((m) => [m.id, m]));
  const near = (a, b) => ['x', 'y', 'w', 'h'].every((k) => Math.abs(a[k] - b[k]) <= 1);
  if (!near(back.calendar.box, mods[0].box)) fail(F, `placeLayout() at the same size must give back the same box: ${JSON.stringify(back.calendar.box)}`);
  if (back.travel.dockW !== 420 || back.notes.dockW !== DOCK_MIN) fail(F, 'placeLayout() keeps the docked widths, clamped as clampDock() does');
  if (same.left.length) fail(F, 'nothing is left out when everything may open');
  // An older layout with a module's own `snap` and the canvas-level switch off: read without error, nothing snaps.
  const olderSnap = { ...layout, modules: layout.modules.map((m) => (m.mode === 'float' ? { ...m, snap: m.id !== 'calendar' } : m)) };
  if (placeLayout(olderSnap, area).modules.some((m) => m.snap || m.cell)) fail(F, 'a module\'s own stored snap is ignored: with the canvas-level snap off nothing snaps');
  // At half the width (and a smaller window), every box is on the canvas and at least the smallest size, and with the
  // canvas-level snap on the floating ones sit in grid cells, none on another.
  for (const small of [{ x: 0, y: 77, w: 800, h: 600 }, { x: 0, y: 60, w: 1000, h: 700 }, { x: 0, y: 77, w: 1920, h: 923 }]) {
    const got = placeLayout({ ...olderSnap, snap: { all: true, pitch: 130 } }, small);
    const label = `at ${small.w}x${small.h}`;
    for (const m of got.modules.filter((x) => x.box)) {
      const b = m.box;
      if (b.x < small.x || b.y < small.y || b.x + b.w > small.x + small.w + 1 || b.y + b.h > small.y + small.h + 1) fail(F, `${label}: ${m.id} is off the canvas: ${JSON.stringify(b)}`);
      if (!m.cell && (b.w < MIN_W || b.h < MIN_H)) fail(F, `${label}: ${m.id} is under the smallest size: ${JSON.stringify(b)}`);
    }
    const snapped = got.modules.filter((m) => m.snap);
    if (snapped.length !== 3 || snapped.some((m) => !m.cell)) fail(F, `${label}: the snapped modules get grid cells`);
    else snapped.forEach((a, i) => snapped.forEach((b, j) => { if (i < j && cellsOverlap(a.cell, b.cell)) fail(F, `${label}: snapped modules overlap: ${JSON.stringify(snapped.map((m) => m.cell))}`); }));
    const g = gridFor({ left: small.x, top: small.y, width: small.w, height: small.h }, 130);
    for (const m of snapped) if (m.cell && (m.cell.col + m.cell.cols > g.cols || m.cell.row + m.cell.rows > g.rows)) fail(F, `${label}: ${m.id} is off the grid`);
    for (const m of got.modules.filter((x) => x.dockW)) if (m.dockW < DOCK_MIN || m.dockW > Math.max(DOCK_MIN, Math.round(small.w * 0.6))) fail(F, `${label}: ${m.id}'s width ${m.dockW} is not clamped as clampDock() does`);
  }
  // The canvas-level snap snaps every floating module.
  if (!placeLayout({ ...layout, snap: { all: true, pitch: 200 } }, area).modules.filter((m) => m.mode === 'float').every((m) => m.snap && m.cell)) fail(F, 'with the canvas-level snap on, every floating module settles on the grid');
  // What cannot open is left out and named, in order; the layout itself is not changed.
  const before = JSON.stringify(layout);
  const some = placeLayout(layout, area, (id) => !['travel', 'calendar'].includes(id));
  if (JSON.stringify(some.left) !== JSON.stringify(['travel', 'calendar'])) fail(F, `the ids left out, in order: ${JSON.stringify(some.left)}`);
  if (some.modules.some((m) => ['travel', 'calendar'].includes(m.id))) fail(F, 'a module that cannot open is not placed');
  if (JSON.stringify(layout) !== before) fail(F, 'placeLayout() must not change the layout');
  if (leftOutNote(['maps'], () => 'Map') !== "Map isn't on in this space, so it was left out.") fail(F, `the one line for one left out: ${leftOutNote(['maps'], () => 'Map')}`);
  if (leftOutNote(['a', 'b', 'c'], (id) => id.toUpperCase(), 'trip') !== "A, B and C aren't on in this trip, so they were left out.") fail(F, 'the one line for several, in the space word');
  if (leftOutNote([]) !== '') fail(F, 'no line when nothing was left out');
  // canvas.js: captureLayout() through layoutOf(); loadLayout() (not applyLayout, space.js's) through placeLayout() and
  // canOpenHere(), keeping the conference while on the call, fitting the columns (syncDock, fitDock), remembering the result.
  const canvasJs = fs.readFileSync(path.join(ROOT, 'public/canvas.js'), 'utf8');
  const C = 'public/canvas.js';
  const capture = canvasJs.slice(canvasJs.indexOf('  function captureLayout() {'), canvasJs.indexOf('  function loadLayout('));
  const load = canvasJs.slice(canvasJs.indexOf('  function loadLayout('), canvasJs.indexOf('  const nameOfLayout'));
  if (!capture || !/layoutOf\(mods, canvasArea\(\), \{ all: snapAllOn\(\), pitch: snapPitch\(\) \}\)/.test(capture)) fail(C, 'captureLayout() must build the layout with layoutOf(), with the canvas-level snap');
  if (!/p\.waiting \? 'dock'/.test(capture)) fail(C, 'captureLayout() saves a module waiting for a column as docked');
  if (!/placeLayout\(layout, area, canOpenHere, aliases\)/.test(load)) fail(C, 'loadLayout() must place the layout with placeLayout(), canOpenHere() and the composites\' aliases');
  if (!/id: compositeOf\(p\.m\) \? compositeOf\(p\.m\)\.main : p\.id/.test(capture)) fail(C, 'captureLayout() saves a composite under its main module\'s id (the server\'s layout store takes module ids only)');
  if (!/whatOpens\(\{[^}]*\baliases \}\)/.test(canvasJs.slice(canvasJs.indexOf('  function restore('), canvasJs.indexOf('  // --- saved layouts')))) fail(C, 'restore() must ask whatOpens with the composites\' aliases');
  if (!/p\.id === 'conference' && p\.kind === 'builtin' && Boolean\(p\.def\?\.inCall\?\.\(\)\)/.test(load) || !/p\.kind !== 'builtin' && !named\.has\(p\.id\) && !keepCall\(p\)\) closeModule\(p\.id\)/.test(load)) fail(C, 'loadLayout() closes what the layout does not name, never the conference or the chat (the column\'s; plan-one-bar.md step 6)');
  if (!/syncDock\(\)/.test(load) || !/snapshot\(\)/.test(load)) fail(C, 'loadLayout() fits the columns (syncDock, fitDock) and becomes the remembered layout (snapshot)');
  if (!/leftOutNote\(plan\.left/.test(load)) fail(C, 'loadLayout() says in one line what it left out');
  if (/function applyLayout\(/.test(canvasJs)) fail(C, 'applyLayout is space.js\'s window-width handler; the canvas\'s load is loadLayout()');
  if (!/\n    captureLayout,\n    loadLayout,\n/.test(canvasJs)) fail(C, 'the canvas must offer captureLayout() and loadLayout()');
}

// A layout shape on the canvas (plan-layout-picker.md, step 2): placeShape() in public/layouts.js turns a shape and its
// areas into ordinary columns and stacks, widths from the shape's percentages of the view; an empty area is a
// placeholder only where there is a chooser and a column (not a guest, not a phone); an area whose module can't open is
// closed up and named, and the columns left share the view by their percentages; a closed section of a stack leaves an
// ordinary column of its width; fitDock() says which columns wait. areaMayHold() keeps Calendar, To-do, Maps and the
// composites out of a stacked area. canvas.js's loadLayout() takes a shape through loadShape(), the placeholder holds the
// shared menu and is never remembered, and nothing about who can't open what is drawn.
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-shapes-'));
  fs.copyFileSync(path.join(ROOT, 'public/snap-grid.js'), path.join(tmp, 'snap-grid.mjs'));
  fs.copyFileSync(path.join(ROOT, 'public/layout-shapes.js'), path.join(tmp, 'layout-shapes.mjs'));
  fs.copyFileSync(path.join(ROOT, 'public/composites.js'), path.join(tmp, 'composites.mjs'));
  fs.writeFileSync(path.join(tmp, 'layouts.mjs'), fs.readFileSync(path.join(ROOT, 'public/layouts.js'), 'utf8').replace("from '/snap-grid.js'", "from './snap-grid.mjs'"));
  const { placeShape, areaMayHold, leftOutNote, partOfNote } = await import(pathToFileURL(path.join(tmp, 'layouts.mjs')).href);
  const { SHAPES, shapeById } = await import(pathToFileURL(path.join(tmp, 'layout-shapes.mjs')).href);
  const { COMPOSITES, aliasesFor } = await import(pathToFileURL(path.join(tmp, 'composites.mjs')).href);
  const { DOCK_MIN, fitDock } = await import(pathToFileURL(path.join(tmp, 'snap-grid.mjs')).href);
  fs.rmSync(tmp, { recursive: true, force: true });
  const F = 'public/layouts.js';
  const parts = [...new Set(COMPOSITES.flatMap((c) => c.parts))];
  const place = (shape, areas, width, opts = {}, canOpen = () => true) => placeShape({ shape, areas }, width, canOpen, { shape: shapeById(shape), ...opts });
  const ids = ['documents', 'goals', 'polls'];
  const five = [...ids, 'budget', 'vault']; // enough for the shape of five areas
  const close = (a, b, tol = 1) => Math.abs(a - b) <= tol;
  // Every shape, at every width the plan names: the columns, their widths from the percentages, the stacks.
  for (const s of SHAPES) {
    for (const W of [1600, 1000, 800, 700, 390]) {
      const label = `${s.id} at ${W}px`;
      const got = place(s.id, five.slice(0, s.areas), W);
      if (got.shape !== s.id) { fail(F, `${label}: placed nothing`); continue; }
      const phone = W <= 640;
      if (got.narrow !== phone) fail(F, `${label}: narrow is ${got.narrow}`);
      if (got.columns.length !== s.columns.length) fail(F, `${label}: ${got.columns.length} columns, not ${s.columns.length}`);
      got.columns.forEach((c, i) => {
        if (!close(c.share, s.columns[i], 1e-9)) fail(F, `${label}: column ${i + 1} is ${c.share}% of the view, not ${s.columns[i]}%`);
        if (!close(c.width, (s.columns[i] * W) / 100)) fail(F, `${label}: column ${i + 1} is ${c.width}px, not ${s.columns[i]}% of ${W}`);
        if (c.flex !== (i === 0)) fail(F, `${label}: the first column is the flexible one`);
      });
      if (Math.abs(got.columns.reduce((a, c) => a + c.width, 0) - W) > got.columns.length) fail(F, `${label}: the columns fill the view`);
      if (got.slots.map((x) => x.id).join() !== five.slice(0, s.areas).join()) fail(F, `${label}: the modules in area order (${got.slots.map((x) => x.id)})`);
      if ('dockW' in got.slots[0] || got.slots.slice(1).some((x) => x.column > 0 && !(x.dockW >= DOCK_MIN))) fail(F, `${label}: the flexible column has no width of its own, every other its share (at least DOCK_MIN): ${JSON.stringify(got.slots)}`);
      const stackSlots = got.slots.filter((x) => x.stack);
      if (s.stacked.length) {
        // `stacked` is in pairs: each two areas in turn are one stack, top first (Quarters has two).
        const pairs = s.stacked.length / 2;
        if (stackSlots.map((x) => x.area).join() !== s.stacked.join() || stackSlots.some((x) => x.h !== 0.5) || stackSlots.map((x) => x.at).join() !== Array(pairs).fill('0,1').join() || new Set(stackSlots.map((x) => x.stack)).size !== pairs) fail(F, `${label}: areas ${s.stacked} are stacks of two, top first, half the column's height each: ${JSON.stringify(stackSlots)}`);
      } else if (stackSlots.length) fail(F, `${label}: no stack`);
      if (got.empty.length || got.closed.length || got.left.length) fail(F, `${label}: nothing empty or closed`);
      if (phone && got.waiting.length) fail(F, `${label}: nothing waits on a phone`);
    }
  }
  // Too narrow for the shape: three-equal needs 760px of canvas; below that area 3 waits, by the canvas's own rule.
  if (place('three-equal', ids, 800).waiting.length || place('three-equal', ids, 760).waiting.length) fail(F, 'three-equal fits three columns from 760px');
  if (place('three-equal', ids, 759).waiting.join() !== '3' || place('three-equal', ids, 700).waiting.join() !== '3') fail(F, 'three-equal below 760px: area 3 waits');
  // Large, two splits is three columns too: it waits below 760px like three-equal, its right-hand stack (areas 4 and 5).
  const lts = (W) => place('large-two-splits', five, W);
  if (lts(760).waiting.length || lts(759).waiting.join() !== '4,5') fail(F, `large-two-splits fits from 760px; below, areas 4 and 5 wait: ${lts(759).waiting}`);
  if (lts(1600).slots.filter((x) => x.column > 0).some((x) => x.dockW !== 400) || lts(800).slots.filter((x) => x.column > 0).some((x) => x.dockW !== DOCK_MIN)) fail(F, 'large-two-splits: a quarter each, never under DOCK_MIN');
  if (place('tall-split', ids, 700).waiting.length) fail(F, 'tall-split is two columns, so it fits at 700px (a stack is one column)');
  const fd = fitDock(700, [{ id: 'a', width: 350, flex: true }, { id: 'b', width: 350 }], { wide: true });
  if (fd.waiting.length) fail(F, 'fitDock() agrees: two columns at 700px');
  // An empty area: a placeholder with the chooser, its column kept at its share.
  const emptyOne = place('wide-narrow', ['documents', null], 1200);
  if (emptyOne.empty.join() !== '2' || emptyOne.closed.length || emptyOne.columns.length !== 2 || emptyOne.slots[1].id !== null || !close(emptyOne.columns[1].width, 400)) fail(F, `an empty area keeps its column with the chooser: ${JSON.stringify(emptyOne)}`);
  const allEmpty = place('one', [null], 1200);
  if (allEmpty.empty.join() !== '1' || allEmpty.slots.length !== 1 || allEmpty.slots[0].id !== null) fail(F, 'a template\'s shape: one empty area, with the chooser');
  // A guest has no chooser, and a phone no placeholder: the empty area closes up and is not a reason to leave anything out.
  const guestSees = place('wide-narrow', ['documents', null], 1200, { chooser: false });
  if (guestSees.empty.length || guestSees.closed.join() !== '2' || guestSees.columns.length !== 1 || !close(guestSees.columns[0].share, 100, 1e-9) || guestSees.left.length) fail(F, `a guest: the empty area closes up and area 1 takes the view: ${JSON.stringify(guestSees)}`);
  const phoneSees = place('tall-split', [null, 'documents', 'goals'], 390);
  if (phoneSees.empty.length || phoneSees.closed.join() !== '1' || phoneSees.slots.map((x) => x.id).join() !== 'documents,goals') fail(F, `a phone: an empty area is no tab, the modules in area order: ${JSON.stringify(phoneSees)}`);
  // A module this person can't open closes its area up, named for the left-out note, and never offers a chooser.
  const cant = (...no) => (id) => !no.includes(id);
  const wn = place('wide-narrow', ['documents', 'goals'], 1200, {}, cant('goals'));
  if (wn.closed.join() !== '2' || wn.empty.length || wn.left.join() !== 'goals' || wn.columns.length !== 1 || !close(wn.columns[0].share, 100, 1e-9) || wn.columns[0].width !== 1200) fail(F, `wide-narrow without area 2: area 1 takes the whole view: ${JSON.stringify(wn)}`);
  const te = place('three-equal', ids, 1200, {}, cant('goals'));
  if (te.columns.length !== 2 || te.columns.some((c) => !close(c.share, 50, 1e-9)) || te.slots.map((x) => x.id).join() !== 'documents,polls' || te.left.join() !== 'goals') fail(F, `three-equal with one closed: the other two take half each: ${JSON.stringify(te.columns)}`);
  for (const id of ['tall-split', 'wide-split']) {
    const one = place(id, ids, 1200, {}, cant('documents'));
    if (one.columns.length !== 1 || !close(one.columns[0].share, 100, 1e-9) || !one.columns[0].stack || one.slots.map((x) => `${x.id}:${x.at}:${x.h}`).join() !== 'goals:0:0.5,polls:1:0.5' || 'dockW' in one.slots[0]) fail(F, `${id} with area 1 closed: the right column is the only one, its stack kept: ${JSON.stringify(one)}`);
    const sec = place(id, ids, 1200, {}, cant('polls'));
    const want = shapeById(id).columns;
    if (sec.columns.length !== 2 || sec.columns[1].stack || sec.slots.some((x) => x.stack) || !close(sec.columns[1].share, want[1], 1e-9) || sec.closed.join() !== '3') fail(F, `${id} with a stacked section closed: the other has the whole column, which keeps its width: ${JSON.stringify(sec)}`);
    const emptySec = place(id, ['documents', null, 'goals'], 1200);
    if (!emptySec.columns[1].stack || emptySec.slots.filter((x) => x.stack).map((x) => x.id).join() !== ',goals') fail(F, `${id}: an empty stacked area is a section of the stack, with the chooser: ${JSON.stringify(emptySec.slots)}`);
  }
  const none = place('three-equal', ids, 1200, {}, () => false);
  if (none.columns.length || none.slots.length || none.closed.join() !== '1,2,3' || none.left.join() !== ids.join()) fail(F, `every area closed: nothing placed, every module named: ${JSON.stringify(none)}`);
  if (leftOutNote(none.left, (x) => x[0].toUpperCase() + x.slice(1)) !== "Documents, Goals and Polls aren't on in this space, so they were left out.") fail(F, 'the left-out note names what closed up');
  // Read through the composites' aliases: `calendar` opens the Calendar's composite in area 1; one that reads as a
  // composite can't be a stack's section, and a module twice (two parts of one composite) is placed once.
  const al = aliasesFor(['calendar', 'todo', 'documents'], []);
  const cal = place('two-equal', ['calendar', 'calendar'], 1200, { aliases: al });
  if (cal.slots.map((x) => x.id).join() !== 'dest:calendar' || cal.closed.join() !== '2' || cal.left.length) fail(F, `a module named twice is placed once: ${JSON.stringify(cal)}`);
  const calTodo = place('two-equal', ['calendar', 'todo'], 1200, { aliases: al });
  if (calTodo.slots.map((x) => x.id).join() !== 'dest:calendar,todo' || calTodo.folded.length) fail(F, `the Calendar and the To-do are two windows side by side: ${JSON.stringify(calTodo)}`);
  const stackedCal = place('tall-split', ['documents', 'calendar', null], 1200, { aliases: al });
  if (stackedCal.slots.some((x) => x.id === 'dest:calendar') || !stackedCal.closed.includes(2)) fail(F, 'a composite never goes into a stack');
  if (place('one', ['chat'], 1200).slots.length || place('one', ['chat'], 1200).left.length) fail(F, 'the chat or the call in an area is never placed and never "left out" (they are the column on the right)');
  // Nothing wrong is placed: no shape, an unknown one, a wrong length, a shape entry that is not the record's.
  for (const [rec, opts] of [[null, {}], [{ shape: 'one', areas: ['a', 'b'] }, { shape: shapeById('one') }], [{ shape: 'one', areas: ['a'] }, {}], [{ shape: 'one', areas: ['a'] }, { shape: shapeById('two-equal') }]]) {
    if (placeShape(rec, 1200, () => true, opts).shape !== null) fail(F, `placeShape() places nothing for ${JSON.stringify(rec)}`);
  }
  const rec = { shape: 'wide-split', areas: ['documents', null, 'goals'] };
  const kept = JSON.stringify(rec);
  placeShape(rec, 1200, () => true, { shape: shapeById('wide-split') });
  if (JSON.stringify(rec) !== kept) fail(F, 'placeShape() must not change the record');
  // What an empty area's chooser offers (decision 8): anything in an area of its own; in a stacked area not Calendar,
  // Maps nor a composite. Never the chat or the call.
  const ts = shapeById('tall-split');
  for (const a of [2, 3]) for (const id of ['calendar', 'maps', 'dest:calendar', 'dest:map']) if (areaMayHold(ts, a, id, { parts })) fail(F, `a stacked area must not offer ${id}`);
  for (const id of ['calendar', 'todo', 'maps', 'dest:calendar', 'documents']) if (!areaMayHold(ts, 1, id, { parts })) fail(F, `area 1 of tall-split offers ${id}`);
  if (!areaMayHold(ts, 2, 'documents', { parts }) || areaMayHold(shapeById('one'), 1, 'chat', { parts }) || areaMayHold(ts, 1, 'conference', { parts })) fail(F, 'a stacked area offers an ordinary module; no area offers the chat or the call');
  if (!areaMayHold(shapeById('three-equal'), 3, 'dest:map', { parts })) fail(F, 'a column of its own may hold a composite');
  // To-do never reads as the Calendar (it has its own window): allowed in a stacked area with the Calendar on or off.
  const partsOf = (al) => Object.keys(al).filter((id) => typeof al[id] === 'string' && al[id].startsWith('dest:'));
  const calOn = partsOf(aliasesFor(['calendar', 'todo', 'maps'], []));
  const calOff = partsOf(aliasesFor(['todo', 'maps'], []));
  if (!areaMayHold(ts, 2, 'todo', { parts: calOn }) || !areaMayHold(ts, 2, 'todo', { parts: calOff })) fail(F, `To-do in a stacked area: offered while the Calendar is on (${calOn}) and off (${calOff})`);
  for (const [label, a2, parts2] of [['on', al, calOn], ['off', aliasesFor(['todo', 'documents', 'goals'], []), calOff]]) {
    const t = place('tall-split', ['documents', 'todo', 'goals'], 1200, { aliases: a2, mayHold: (a, id) => areaMayHold(ts, a, id, { parts: parts2 }) });
    if (t.slots.map((x) => x.id).join() !== 'documents,todo,goals' || t.closed.length || t.folded.length) fail(F, `with the Calendar ${label} To-do is placed in a stack: ${JSON.stringify(t)}`);
  }
  if (place('one', ['todo'], 1200, { aliases: al }).slots[0]?.id !== 'todo') fail(F, 'a layout naming To-do opens To-do, not the Calendar');
  const nm = (id) => ({ todo: 'To-do', 'dest:calendar': 'Calendar', polls: 'Polls' }[id] || id);
  if (partOfNote([{ id: 'polls', into: 'dest:calendar' }], nm) !== 'Polls is part of the Calendar here, so it was left out.' || partOfNote([{ id: 'todo', into: 'dest:calendar' }, { id: 'polls', into: 'dest:calendar' }], nm) !== 'To-do and Polls are part of the Calendar here, so they were left out.' || partOfNote([]) !== '') fail(F, 'the note for one, several, and none for none');
  // Maps and Calendar are refused in a stacked area whatever is on, with and without the space's map file (the Map composite
  // asks for one; a QA read caught Maps offered where there was none).
  for (const shown of [[], ['map']]) for (const on of [['calendar', 'todo', 'maps'], ['todo', 'maps']]) {
    const p = partsOf(aliasesFor(on, shown));
    for (const sh of ['tall-split', 'wide-split']) for (const a of [2, 3]) for (const id of ['maps', 'calendar']) {
      if (areaMayHold(shapeById(sh), a, id, { parts: p })) fail(F, `${sh} area ${a} must not hold ${id} (on: ${on}, map file: ${shown.length > 0})`);
    }
  }
  const mapsNoFile = place('tall-split', ['documents', 'maps', 'goals'], 1200, { aliases: aliasesFor(['maps', 'documents', 'goals'], []), mayHold: (a, id) => areaMayHold(ts, a, id, { parts: partsOf(aliasesFor(['maps', 'documents', 'goals'], [])) }) });
  if (mapsNoFile.closed.join() !== '2' || mapsNoFile.slots.some((x) => x.id === 'maps')) fail(F, `Maps with no map file still closes up in a stacked area: ${JSON.stringify(mapsNoFile.slots)}`);
  // The page's rule and the server's shape check (cleanShape, server/layout-shapes.js) agree for every module id in every
  // area of every shape, with the Calendar on and off and with and without a map file.
  {
    const { createRequire } = await import('node:module');
    const { cleanShape } = createRequire(import.meta.url)('../server/layout-shapes.js');
    const every = ['calendar', 'todo', 'maps', 'documents', 'polls', 'research', 'chat', 'conference'];
    for (const shown of [[], ['map']]) for (const on of [every.filter((x) => !['chat', 'conference'].includes(x)), every.filter((x) => !['chat', 'conference', 'calendar'].includes(x))]) {
      const p = partsOf(aliasesFor(on, shown));
      for (const s of SHAPES) for (let a = 1; a <= s.areas; a += 1) for (const id of every) {
        const areasRec = Array.from({ length: s.areas }, (_, i) => (i === a - 1 ? id : null));
        const server = !cleanShape({ shape: s.id, areas: areasRec }, { on }).error;
        const page = areaMayHold(s, a, id, { parts: p });
        if (server !== page) fail(F, `${s.id} area ${a}, ${id} (Calendar ${on.includes('calendar') ? 'on' : 'off'}, map file ${shown.length ? 'yes' : 'no'}): the server says ${server}, the page ${page}`);
      }
    }
  }
  // canvas.js: loadLayout() takes a shape; the placeholder is a column with the shared menu, never remembered, never on a
  // phone; Window Mode, a layout, the Workspace put back and leaving close it up; nothing is drawn about who can't open what.
  const canvasJs = fs.readFileSync(path.join(ROOT, 'public/canvas.js'), 'utf8');
  const C = 'public/canvas.js';
  const between = (a, b) => canvasJs.slice(canvasJs.indexOf(a), canvasJs.indexOf(b, canvasJs.indexOf(a)));
  const load = between('  function loadLayout(', '  const nameOfLayout');
  const shape = between('  function loadShape(', '  // Put a saved layout on the canvas');
  if (!/typeof layout\.shape === 'string'\) return loadShape\(layout\)/.test(load)) fail(C, 'loadLayout() takes a shape record through loadShape()');
  if (!/placeShape\(record, width, canOpenHere, \{ shape: def, aliases, narrow, chooser: !guest && !locked, mayHold: \(area, id\) => mayHoldHere\(def, area, id\) \}\)/.test(shape)) fail(C, 'loadShape() places with placeShape(), canOpenHere(), the aliases, no chooser for a guest or in a locked workspace, and the chooser\'s own rule (mayHoldHere)');
  if (!/p\.kind !== 'builtin' && !named\.has\(p\.id\) && !keepCall\(p\)\) closeModule\(p\.id\)/.test(shape)) fail(C, 'loadShape() closes what the shape does not name, never the conference while on the call');
  if (!/leftOutNote\(plan\.left/.test(shape) || !/syncDock\(\)/.test(shape) || !/snapshot\(\)/.test(shape)) fail(C, 'loadShape() says what it left out, fits the columns and becomes the remembered arrangement');
  if (!/partOfNote\(folded, partName\)/.test(shape) || !/compositeById\(f\.into\)\?\.main !== f\.id/.test(shape)) fail(C, 'loadShape() names a module left out as part of a composite (To-do with the Calendar on), never the composite\'s own main');
  if (!/saved\.__mode = 'panel'/.test(shape) || !/all: false/.test(shape)) fail(C, 'a shape is columns: Panel Mode, the grid\'s switch off');
  const openArea = between('  function openArea(', '  // Take a placeholder away.');
  if (!/mountHostMenu\(a\.list, \(\) => areaItems\(a\)\)/.test(canvasJs) || !/createModuleFrame\(/.test(openArea) || !/close: true/.test(openArea)) fail(C, 'an empty area is a docked frame with Close and the shared menu (mountHostMenu) as its chooser');
  if (/opened\.set\(/.test(openArea) || /remember\(/.test(openArea)) fail(C, 'an empty area is never a module and never remembered');
  if (!/const mayHoldHere = \(shape, area, id\) => areaMayHold\(shape, area, id, \{ parts: compositePartsHere\(\) \}\)/.test(canvasJs) || !/const compositePartsHere = \(\) => Object\.keys\(aliases\)/.test(canvasJs)) fail(C, 'one rule for what an area holds (mayHoldHere), its composite parts read from this space\'s aliases (aliasesFor)');
  if ((canvasJs.match(/areaMayHold\(/g) || []).length !== 1) fail(C, 'areaMayHold() is asked in one place only (mayHoldHere)');
  if (!/mayHoldHere\(a\.shape, a\.area, m\.id\)/.test(between('  const areaChoices', '  function areaItems(')) || !/!opened\.has\(m\.id\)/.test(between('  const areaChoices', '  function areaItems(')) || !/mayHoldHere\(a\.shape, a\.area, m\.id\)/.test(between('  function fillArea(', '  // Put a shape on the canvas'))) fail(C, 'the chooser and a pick list what is not open and what the area may hold (mayHoldHere)');
  if (!/a\.el\.hidden = isNarrow\(\) \|\| a\.waiting/.test(canvasJs)) fail(C, 'an empty area is not drawn on a phone or while its column waits');
  for (const [fn, end] of [['  function restore(', '  // --- saved layouts'], ['  function closeAllModules(', '  function setMode('], ['  function setArrangeMode(', '  // Window Mode puts the stacks away']]) {
    if (!/clearAreas\(\)/.test(between(fn, end))) fail(C, `${fn.trim()}...) closes the empty areas up`);
  }
  if (/cantOpen|can't open this/.test(shape + openArea)) fail(C, 'nothing about who can\'t open what is drawn on the canvas (decision 20)');
  if (!/const dockedModules = \(\) => holders\(\)/.test(canvasJs) || !/columnsFrom\(holders\(\)\.filter\(wantsColumn\)\.concat\(extra\)\)/.test(canvasJs)) fail(C, 'an empty area is a column for the fit and the stacks (holders())');
}

// Panel stacking (plan-panel-stacking.md, GitHub #387): the stack's arithmetic in public/layouts.js (grouping, the heights
// with the 156 px least, the short canvas, the divider, refusals) and how canvas.js uses it: a stack is one column of the
// docked limit, only installed modules that are not composites stack, the frame's menu carries the stack entries, the
// Layout menu's Arrange has Unstack all, the divider is the column splitter's own classes, the zones are for the eye only.
// tools/check-stacking.mjs drives all of it in a browser.
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-stacks-'));
  fs.copyFileSync(path.join(ROOT, 'public/snap-grid.js'), path.join(tmp, 'snap-grid.mjs'));
  fs.writeFileSync(path.join(tmp, 'layouts.mjs'), fs.readFileSync(path.join(ROOT, 'public/layouts.js'), 'utf8').replace("from '/snap-grid.js'", "from './snap-grid.mjs'"));
  const L = await import(pathToFileURL(path.join(tmp, 'layouts.mjs')).href);
  const { fitDock } = await import(pathToFileURL(path.join(tmp, 'snap-grid.mjs')).href);
  fs.rmSync(tmp, { recursive: true, force: true });
  const F = 'public/layouts.js';
  if (L.STACK.max !== 3 || L.STACK.sectionMin !== 156 || L.STACK.titleH + L.STACK.contentMin !== 156) fail(F, `a stack holds three at most and a section never under 156 px (its title bar and 120): ${JSON.stringify(L.STACK)}`);
  // Grouping: a stack is one column, where its first module is, its modules top first; one alone is no stack; a fourth is a column of its own.
  const g = L.groupColumns([{ id: 'a', order: 1 }, { id: 'b', order: 2, stack: 'x', at: 1 }, { id: 'c', order: 5, stack: 'x', at: 0 }, { id: 'd', order: 3 }, { id: 'e', order: 4, stack: 'y', at: 0 }]);
  if (JSON.stringify(g.map((c) => c.ids)) !== JSON.stringify([['a'], ['c', 'b'], ['d'], ['e']])) fail(F, `groupColumns(): a stack is one column where its first module is, top first; a stack id on one module is none: ${JSON.stringify(g)}`);
  const four = L.groupColumns(['p', 'q', 'r', 's'].map((id, i) => ({ id, order: i, stack: 'z', at: i })));
  if (JSON.stringify(four.map((c) => c.ids)) !== JSON.stringify([['p', 'q', 'r'], ['s']])) fail(F, `groupColumns(): a fourth is a column of its own: ${JSON.stringify(four)}`);
  // The docked limit counts a stack once (decision 7): three modules in two columns at 700 px, where the limit is two.
  const cols = L.groupColumns([{ id: 'planner', order: 1 }, { id: 'todo', order: 2, stack: 's', at: 0 }, { id: 'polls', order: 3, stack: 's', at: 1 }]);
  if (fitDock(700, cols.map((c) => ({ id: c.key, width: 300 }))).waiting.length || fitDock(700, ['planner', 'todo', 'polls'].map((id) => ({ id, width: 300 }))).waiting.length !== 1) fail(F, 'a stack is one column of the docked limit: the Planner and a stack of two fit at 700 px, three columns do not');
  // Heights: equal at the start, filling the column; the least kept; collapsed is a title bar; the last one open stays open.
  const even = L.splitHeights(700, { h: L.evenShares(2) });
  if (even.px.join() !== '350,350') fail(F, `splitHeights(): two equal sections in 700 px, not ${even.px}`);
  const lean = L.splitHeights(700, { h: [0.95, 0.05] });
  if (lean.px[1] < 156 || lean.px[0] + lean.px[1] !== 700) fail(F, `splitHeights(): a section never under 156 px and the column filled: ${lean.px}`);
  const folded = L.splitHeights(700, { h: [0.5, 0.5], folded: [true, false] });
  if (folded.px.join() !== '36,664' || folded.open.join() !== '1') fail(F, `splitHeights(): a collapsed section is its title bar, the open one takes the rest: ${folded.px}`);
  const allShut = L.splitHeights(700, { h: [0.5, 0.5], folded: [true, true] });
  if (allShut.open.length !== 1) fail(F, 'splitHeights(): the last section stays open, even when every one is marked collapsed');
  // A short canvas: the lowest open one collapses by itself, never the one opened last, never the last one open.
  const short = L.splitHeights(420, { h: L.evenShares(3) });
  if (short.auto.join() !== 'false,false,true' || short.px.join() !== '192,192,36') fail(F, `splitHeights(): at 420 px of three the lowest collapses by itself: ${JSON.stringify(short)}`);
  const keep = L.splitHeights(420, { h: L.evenShares(3), keep: 2 });
  if (keep.auto.join() !== 'false,true,false') fail(F, `splitHeights(): the section opened last is not the next to collapse: ${JSON.stringify(keep.auto)}`);
  const tiny = L.splitHeights(200, { h: L.evenShares(3) });
  if (tiny.open.length !== 1) fail(F, 'splitHeights(): the last one open never collapses by itself');
  // The divider: only the two beside it change, within the least.
  const moved = L.dragShares({ px: [233, 233, 234], h: [1 / 3, 1 / 3, 1 / 3], i: 0, upper: 10 });
  if (Math.round(moved.upper) !== 156 || Math.abs(moved.h[2] - 1 / 3) > 1e-9 || Math.abs(moved.h[0] + moved.h[1] - 2 / 3) > 1e-9) fail(F, `dragShares(): the upper section stops at 156 px and only the pair changes: ${JSON.stringify(moved)}`);
  const sh = L.cleanShares([0.02, 0.98]);
  if (sh.join() !== '0.1,0.9' || L.cleanShares([1, 1, 1]).reduce((a, x) => a + x, 0) !== 1) fail(F, `cleanShares(): each from 0.1 to 0.9, together 1: ${sh}`);
  // Refusals.
  const R = L.stackRefusal;
  const refusals = [R({ mover: false }), R({ target: false }), R({ n: 3 }), R({ n: 2, height: 400 }), R({ n: 3, inIt: true }), R({ n: 1, height: 800 })];
  if (refusals.join() !== 'mover,target,full,short,,') fail(F, `stackRefusal(): mover, target, full, short, and allowed: ${refusals}`);
  const tidy = L.tidyStacks([{ id: 'a', mode: 'dock', stack: 'q', at: 1, h: 0.2, folded: true }, { id: 'b', mode: 'float', stack: 'q', at: 0 }, { id: 'c', mode: 'dock', stack: 'q', at: 0, h: 0.2, folded: true }]);
  if (JSON.stringify(tidy.map((e) => [e.id, e.at, e.h, e.folded])) !== JSON.stringify([['a', 1, 0.5, false], ['b', undefined, undefined, undefined], ['c', 0, 0.5, true]])) fail(F, `tidyStacks(): docked only, at renumbered, shares whole, never every one collapsed: ${JSON.stringify(tidy)}`);

  const canvasJs = fs.readFileSync(path.join(ROOT, 'public/canvas.js'), 'utf8');
  const C = 'public/canvas.js';
  if (!/const canStack = \(p\) => Boolean\(p\) && p\.kind === 'module' && !compositeOf\(p\.m\) && supports\(p, 'dock'\);/.test(canvasJs)) fail(C, 'only an installed module that can dock and is not a composite stacks (never the conference or Chat; decision 2)');
  const dock = canvasJs.slice(canvasJs.indexOf('  function dockBlocked(p) {'), canvasJs.indexOf('  // A waiting module\'s box says so'));
  if (!/columnsFrom\(/.test(dock)) fail(C, 'Dock as a panel counts columns, a stack as one (decision 7)');
  if (!/const planColumns = \(extra = \[\]\) => \{\n\s*const cols = columnsFrom\(/.test(canvasJs)) fail(C, 'the fit (planColumns) runs fitDock over columns, a stack as one');
  if (!/extra: \(\) => stackMenu\(m\.id\)/.test(canvasJs)) fail(C, 'a module\'s frame carries the stack entries in its title bar menu (titlebar.extra)');
  for (const words of ["'Stack with...'", "'Move up'", "'Move down'", "'Move out of the stack'", "'Equal heights'", "label: 'Unstack all'"]) if (!canvasJs.includes(words)) fail(C, `the menus say ${words}`);
  if (!/if \(isNarrow\(\) \|\| !docked\.length\) \{\n\s*canvas\.style\.removeProperty\('--canvas-cols'\);\n\s*paintStacks\(\[\]\);/.test(canvasJs)) fail(C, 'no stack is drawn on a phone (syncDock paints none there)');
  if (!/dv\.className = 'side-column-splitter side-column-splitter-h stack-divider';/.test(canvasJs) || !/dv\.setAttribute\('role', 'separator'\);/.test(canvasJs)) fail(C, 'the divider is the call and chat column\'s splitter, a separator');
  if (!/zoneLayer\.setAttribute\('aria-hidden', 'true'\);/.test(canvasJs)) fail(C, 'the drop zones are for the eye only (aria-hidden)');
  if (!/const left = dropFromStack\(id\);/.test(canvasJs.slice(canvasJs.indexOf('  function closeModule(id) {'), canvasJs.indexOf('  function closeAllModules() {')))) fail(C, 'closing a module leaves its stack (one left is an ordinary column, decision 8)');
  if (!/if \(suspended \|\| restoring\) return null;/.test(canvasJs.slice(canvasJs.indexOf('  function dropFromStack(id) {')))) fail(C, 'entering, leaving and a canvas popped out keep what is remembered (dropFromStack waits)');
  const one = L.tidyStacks([{ id: 'a', mode: 'dock', dockW: 300, stack: 'q', at: 0 }, { id: 'b', mode: 'dock', dockW: 420, stack: 'q', at: 1 }]);
  if (one.map((e) => e.dockW).join() !== '300,300') fail(F, `tidyStacks(): one column, one width, the top one's: ${JSON.stringify(one)}`);
  // The page's order follows the stack (Tab goes top section, divider, next section) without loading anything again.
  const order = canvasJs.slice(canvasJs.indexOf('  function orderInPage(c) {'), canvasJs.indexOf('  function relayoutStacks() {'));
  if (!/canvas\.moveBefore\(node, after\.nextSibling\)/.test(order) || !/else if \(node\.classList\.contains\('stack-divider'\)\) canvas\.insertBefore/.test(order)) fail(C, 'orderInPage() moves a section only with moveBefore() (a frame keeps its page), a divider either way');
  // Only a new stack starts with equal heights (decision 6); a move inside a stack keeps every share; a joiner takes an equal part.
  const into = canvasJs.slice(canvasJs.indexOf('  function stackInto('), canvasJs.indexOf('  function moveToColumn('));
  if (!/const within = from === into;/.test(into) || !/if \(held\.length < 2\) into\.even = true;/.test(into)) fail(C, 'stackInto(): equal heights for a new stack only');
  // Window Mode puts the stacks away in the remembered layout (__stacks) and Panel Mode brings them back (Thomas, 2026-11-09).
  const arr = canvasJs.slice(canvasJs.indexOf('  function setArrangeMode(mode) {'), canvasJs.indexOf('  function dockAll() {'));
  if (!/dockAll\(\);\n\s*if \(!isNarrow\(\)\) restoreStacks\(floating\);/.test(arr) || !/keepStacks\(\);/.test(arr) || !/if \(stacks\.length\) \{ saved\.__stacks = stacks; persist\(\); \}/.test(arr)) fail(C, 'Window Mode keeps the stacks aside (__stacks) and Panel Mode brings them back after docking');
  if (!/if \(restore && Number\.isFinite\(ownW\) && stack\)/.test(canvasJs)) fail(C, 'a module out of its stack gets its own width back (ownW)');
  if (!/el\.style\.gridColumn = `\$\{1 \+ i\} \/ \$\{2 \+ i\}`;/.test(canvasJs)) fail(C, 'a column\'s parts name both grid lines (a stacked section is laid in its area absolutely, where a missing end line is the canvas\'s edge)');
  const sty = css.slice(css.indexOf('/* A stack (plan-panel-stacking.md'), css.indexOf('.stack-chip > i'));
  if (!/\.canvas > \.module-docked\.in-stack > \.mod-content \{ position: absolute;/.test(sty) || !/\.canvas > \.stack-divider \{ display: block;/.test(sty)) fail('public/style.css', 'a stacked section lies in its column\'s area; the divider shows the splitter in the canvas');
  if (!/\.canvas > \.module-docked\.stack-folded > \.mod-content > \.mf > :not\(\.mf-titlebar\) \{ display: none; \}/.test(sty)) fail('public/style.css', 'a collapsed section is its title bar, the rest not drawn (so not in the tab order)');
}

// Composites on the Workspace (public/composites.js; plan-calendar-todo.md step 3, reused by plan-map-places.md step 3):
// one module, `dest:calendar`, in the Calendar's place while the Calendar is on in a space; a stored `calendar` reads as
// the composite and is never written back; where the Calendar is off, a stored `dest:calendar` reads as nothing. To-do is
// never part of it: it keeps its own module window (plan-todo-list.md), the Calendar's To-do panel being the `inCalendar` setting. The Map (`dest:map`) the same, in
// Maps' place, Places left out, while the space's Map is shown (Maps on there and a map file).
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-check-'));
  const copy = path.join(tmp, 'composites.mjs');
  fs.copyFileSync(path.join(ROOT, 'public/composites.js'), copy);
  const { COMPOSITES, compositesOn, compositesToAsk, aliasesFor, readAs, composeList, isCompositeId, groupOf, switchOn, groupedParts, setSwitch } = await import(pathToFileURL(copy).href);
  fs.rmSync(tmp, { recursive: true, force: true });
  const F = 'public/composites.js';
  const src = fs.readFileSync(path.join(ROOT, F), 'utf8');
  if (/\bimport\b|\bdocument\.\w|\bwindow\.\w|localStorage/.test(src)) fail(F, 'composites.js must stay pure: no imports, no DOM, no storage');
  const cal = COMPOSITES.find((c) => c.id === 'dest:calendar');
  if (!cal || cal.main !== 'calendar' || cal.path !== '/calendar' || [...cal.parts].join() !== 'calendar') fail(F, 'dest:calendar holds /calendar, its main the Calendar, its one part the Calendar (the To-do keeps its own window)');
  if (!isCompositeId('dest:calendar') || isCompositeId('calendar')) fail(F, 'a composite id starts with dest:');
  assert.deepEqual(compositesOn(['todo', 'notes']).map((c) => c.id), [], 'the composite is off where the Calendar is off, whatever the To-do does');
  assert.deepEqual(compositesOn(['calendar']).map((c) => c.id), ['dest:calendar'], 'the composite is on where the Calendar is on, the To-do off or not');
  assert.deepEqual(aliasesFor(['calendar', 'todo']), { calendar: 'dest:calendar', 'dest:map': [] }, 'on: the Calendar reads as the composite, the To-do as itself');
  assert.deepEqual(aliasesFor(['todo']), { 'dest:calendar': [], 'dest:map': [] }, 'off: the composite reads as nothing, the To-do is untouched');
  assert.deepEqual(aliasesFor([]), { 'dest:calendar': [], 'dest:map': [] }, 'off, nothing on: the composite reads as nothing');
  // The Map (plan-map-places.md step 3): the same table row, `dest:map` for `/map`, its main Maps, its one part Maps (Places folded
  // into Maps; the composite stays with one part this build, plan-places-and-maps.md question 3); Maps on in the space is not enough, the page asks the destination for the space first (a map file,
  // server/destinations.js `needsFile`) and the composite is on only where it answered (`shown`). Refused, Maps
  // keeps its own surfaces and a stored `dest:map` reads as Maps.
  const map = COMPOSITES.find((c) => c.id === 'dest:map');
  if (!map || map.main !== 'maps' || map.path !== '/map' || map.dest !== 'map' || [...map.parts].join() !== 'maps' || map.ask !== true) fail(F, 'dest:map holds /map, its main Maps, its one part Maps, and asks the destination first');
  assert.deepEqual(compositesToAsk(['maps', 'calendar']).map((c) => c.id), ['dest:map'], 'compositesToAsk: the Map, while Maps is on; never the Calendar');
  assert.deepEqual(compositesToAsk(['travel']).map((c) => c.id), [], 'nothing to ask with Maps off');
  assert.deepEqual(compositesOn(['maps']).map((c) => c.id), [], 'the Map is off where the destination was not asked or refused (no map file)');
  assert.deepEqual(compositesOn(['maps'], ['map']).map((c) => c.id), ['dest:map'], 'and on where it answered for the space');
  assert.deepEqual(compositesOn(['travel'], ['map']).map((c) => c.id), [], 'never with Maps off, whatever answered');
  assert.deepEqual(compositesOn(['calendar', 'maps'], ['map']).map((c) => c.id), ['dest:calendar', 'dest:map'], 'both on together');
  assert.deepEqual(aliasesFor(['maps'], ['map']), { 'dest:calendar': [], maps: 'dest:map' }, 'the Map on: Maps reads as it');
  assert.deepEqual(aliasesFor(['maps']), { 'dest:calendar': [], 'dest:map': ['maps'] }, 'the Map off (no map file): a stored dest:map reads as Maps as it is');
  assert.deepEqual(readAs(Object.freeze(['maps', 'travel', 'maps']), aliasesFor(['maps', 'travel'], ['map'])), ['dest:map', 'travel'], 'a stored list naming maps twice reads as one Map, where the first is named');
  assert.deepEqual(readAs(['dest:map', 'travel'], aliasesFor(['maps', 'travel'])), ['maps', 'travel'], 'a stored dest:map reads as Maps where there is no map file');
  const mapList = [{ id: 'travel', name: 'Itinerary', icon: 'route' }, { id: 'maps', name: 'Maps', icon: 'map-location-dot', color: 'pink', version: '0.9.0', scope: ['environment', 'space'] }];
  const mapShown = composeList(mapList, ['map']);
  assert.deepEqual(mapShown.map((m) => m.id), ['travel', 'dest:map'], 'the Show list: one Map in Maps\' place');
  if (mapShown[1].name !== 'Maps' || mapShown[1].icon !== 'map-location-dot' || mapShown[1].color !== 'pink' || mapShown[1].composite?.path !== '/map') fail(F, 'the Map composite reads as Maps: its name, icon and colour, its page /map');
  assert.deepEqual(composeList(mapList).map((m) => m.id), ['travel', 'maps'], 'with no map file the Show list keeps Maps as it is');
  // Opens with, grouped as the canvas groups (Set up's First visit): no module is a part of the Calendar any more.
  assert.deepEqual(groupedParts(['chat', 'maps', 'calendar', 'todo']), [], 'To-do keeps its own row beside Calendar');
  assert.equal(switchOn(['maps'], 'maps'), true, 'a stored maps shows the Maps row on');
  assert.equal(switchOn(['todo'], 'calendar'), false, 'a list with only todo leaves Calendar off');
  assert.equal(switchOn(['chat'], 'maps'), false, 'and off when none is named');
  assert.equal(groupOf('maps'), 'maps'); assert.equal(groupOf('todo'), 'todo'); assert.equal(groupOf('chat'), 'chat');
  assert.deepEqual(setSwitch(['chat', 'maps', 'todo'], 'maps', false), ['chat', 'todo'], 'turning Maps off removes the main');
  assert.equal(setSwitch(['maps'], 'maps', false), null, 'and an empty list is null');
  assert.deepEqual(setSwitch(['chat'], 'maps', true), ['chat', 'maps'], 'turning Maps on stores the main id');
  assert.deepEqual(setSwitch(['todo', 'chat'], 'calendar', false), ['todo', 'chat'], 'turning Calendar off leaves the To-do');
  assert.deepEqual(setSwitch(['chat'], 'chat', false), null);
  const before = Object.freeze(['maps']);
  setSwitch(before, 'maps', false);
  assert.deepEqual([...before], ['maps'], 'the list given is never changed');
  const stored = Object.freeze(['todo', 'chat', 'calendar', 'notes']);
  assert.deepEqual(readAs(stored, aliasesFor(['calendar', 'todo', 'notes'])), ['todo', 'chat', 'dest:calendar', 'notes'], 'a stored list reads the Calendar as the composite and the To-do as itself');
  assert.deepEqual([...stored], ['todo', 'chat', 'calendar', 'notes'], 'and is never written back');
  assert.deepEqual(readAs(['dest:calendar', 'notes'], aliasesFor(['todo', 'notes'])), ['notes'], 'a stored composite reads as nothing where the Calendar is off');
  const list = [{ id: 'notes', name: 'Notes', icon: 'note' }, { id: 'todo', name: 'To-do', icon: 'check', color: 'green' }, { id: 'calendar', name: 'Calendar', icon: 'calendar', color: 'red', version: '1.25.0', scope: ['space'] }];
  const shown = composeList(list);
  assert.deepEqual(shown.map((m) => m.id), ['notes', 'todo', 'dest:calendar'], 'the Show list: the composite in the Calendar\'s place, the To-do kept');
  const c = shown[2];
  if (c.name !== 'Calendar' || c.icon !== 'calendar' || c.color !== 'red' || !c.composite || c.composite.id !== 'dest:calendar') fail(F, 'the composite reads as the Calendar: its name, icon and colour');
  if (!c.canvas || c.canvas.entry !== null || !c.canvas.mode.includes('dock') || !c.canvas.mode.includes('float')) fail(F, 'the composite docks and floats, and has no module entry of its own');
  assert.deepEqual(composeList([list[0], list[1]]).map((m) => m.id), ['notes', 'todo'], 'with the Calendar off the To-do is the same');
  // The pop-out of a part goes to the destination's page for the space (public/module.js); the canvas builds the
  // composite's frame from the same table and never writes `calendar` or `todo` into a remembered list.
  const moduleJs = fs.readFileSync(path.join(ROOT, 'public/module.js'), 'utf8');
  // A module's pop-out the browser blocks (#288) leaves the module where it is and says so: it closes only once the window opened.
  const popOutSrc = fs.readFileSync(path.join(ROOT, 'public/canvas.js'), 'utf8').match(/function popOut\(id\) \{[\s\S]*?\n  \}\n/)?.[0] || '';
  if (!/if \(!win\) \{ onPopBlocked\?\.\(\); return; \}/.test(popOutSrc) || popOutSrc.indexOf('onPopBlocked') > popOutSrc.indexOf('closeModule(m.id)')) fail('public/canvas.js', 'a module\'s pop-out the browser blocks must keep the module and call onPopBlocked, closing it only once the window opened');
  if (/mode === 'window'\) \{ closeModule\(id\)/.test(fs.readFileSync(path.join(ROOT, 'public/canvas.js'), 'utf8'))) fail('public/canvas.js', 'setMode(window) must not close the module before popOut has its window');
  if (!/compositesOn\(ids, shown\)\.find\(\(c\) => c\.parts\.includes\(id\)\)/.test(moduleJs) || !/location\.replace\(`\$\{composite\.path\}\?\$\{q\}\$\{location\.hash\}`\)/.test(moduleJs)) fail('public/module.js', 'a part\'s pop-out (/modules/calendar?space=, /modules/todo?space=, /modules/maps?space=) goes to the destination\'s page for the space, the hash kept');
  // The Map's pop-out asks the destination for the space first (a 404 keeps the part's own page), as the canvas does.
  if (!/for \(const c of compositesToAsk\(ids\)\)/.test(moduleJs) || !/await api\('GET', `\/api\/destinations\/\$\{encodeURIComponent\(c\.dest\)\}\?\$\{q\}`\); shown\.push\(c\.dest\);/.test(moduleJs)) fail('public/module.js', 'a part of a composite that asks (Maps, Places) redirects only where GET /api/destinations/map?space= answers');
  const canvasJs = fs.readFileSync(path.join(ROOT, 'public/canvas.js'), 'utf8');
  if (!/available = composeList\(modules, shown\)/.test(canvasJs) || !/aliases = aliasesFor\(modules\.map\(\(m\) => m\.id\), shown\)/.test(canvasJs)) fail('public/canvas.js', 'refresh() composes the Show list and the aliases from composites.js, with the destinations that answered');
  if (!/const shown = await askDestinations\(id, modules\);/.test(canvasJs) || !/compositesToAsk\(list\.map\(\(m\) => m\.id\)\)/.test(canvasJs) || !/await api\('GET', `\/api\/destinations\/\$\{encodeURIComponent\(c\.dest\)\}\?\$\{q\}`\);/.test(canvasJs)) fail('public/canvas.js', 'refresh() asks GET /api/destinations/<dest>?space= for each composite that asks (the Map) before composing');
  if (!/if \(spaceId !== id\) return; \/\/ another space was entered/.test(canvasJs)) fail('public/canvas.js', 'refresh() drops its answer when another space was entered meanwhile');
  if (!/list: \(\) => modules\.slice\(\)/.test(canvasJs)) fail('public/canvas.js', 'list() stays the server\'s modules (Chat reads commands by module id)');
  // A drag from a module on the Workspace over the composite's frame is relayed into the page inside (module-host.js),
  // same origin only, from the parent window only; the canvas registers each composite's frame and lets it go on close.
  const hostJs = fs.readFileSync(path.join(ROOT, 'public/module-host.js'), 'utf8');
  if (!/export function registerDragRelay\(frame\)/.test(hostJs) || !/postMessage\(\{ type: 'app:objectdrag', drag \}, location\.origin\)/.test(hostJs)) fail('public/module-host.js', 'a drag over a composite frame is relayed into it as app:objectdrag, same origin');
  if (!/if \(event\.source !== window\.parent \|\| event\.origin !== location\.origin\) return;/.test(hostJs)) fail('public/module-host.js', 'a relayed drag is taken only from the parent window, same origin');
  if (!/const unrelay = registerDragRelay\(frame\);/.test(canvasJs) || !/destroy\(\) \{ unrelay\(\); lift\.release\(\); waiting = null; frame\.src = 'about:blank'; \}/.test(canvasJs)) fail('public/canvas.js', 'compositeMount registers the frame for relayed drags and lets it go on close');
  // A pointer delivered before the destination's page is in the frame (the composite opened for a place card, a task)
  // waits for the frame's load, then goes in as #ref=; one delivered after goes in at once.
  if (!/frame\.addEventListener\('load', \(\) => \{ if \(waiting && loaded\(\)\) \{ show\(waiting\); waiting = null; \} \}\);/.test(canvasJs) || !/if \(loaded\(\)\) show\(data\.ref\); else waiting = data\.ref;/.test(canvasJs)) fail('public/canvas.js', 'compositeMount holds a pointer until the composite\'s page has loaded');
  // A link in a composite's part to another module's object (the Calendar's event linked from the Itinerary): the page in
  // the frame asks the canvas (app:openref), which opens that module with the object and answers; the frame is never led
  // on to the module's page (a whole app page inside the Calendar's window). A window popped out of the canvas asks the
  // canvas that opened it first; only a page with no canvas goes to the module's page.
  const destJs = fs.readFileSync(path.join(ROOT, 'public/destination.js'), 'utf8');
  const destOpen = destJs.slice(destJs.indexOf('async function openRef(ref)'), destJs.indexOf('\n}\n', destJs.indexOf('async function openRef(ref)')));
  const askAt = destOpen.indexOf('if (inComposite) return (await askCanvasToOpen(window.parent, ref)) === true;');
  const openerAt = destOpen.indexOf('if (opener && (await askCanvasToOpen(opener, ref)) === true) return true;');
  const goAt = destOpen.indexOf('location.href =');
  if (!destOpen || askAt < 0 || goAt < 0 || askAt > goAt) fail('public/destination.js', 'openRef in a composite\'s frame asks the canvas and returns before any navigation');
  if (openerAt < 0 || openerAt > goAt || !/const opener = embedded \? null : sameSiteOpener\(\);/.test(destOpen)) fail('public/destination.js', 'openRef in a window popped out of the canvas asks its opener before navigating');
  const modOpen = moduleJs.slice(moduleJs.indexOf('const openRef = async (ref) => {'), moduleJs.indexOf('\n  };\n', moduleJs.indexOf('const openRef = async (ref) => {')));
  if (!modOpen || !/const opener = popout \? sameSiteOpener\(\) : null;\n\s*if \(opener && \(await askCanvasToOpen\(opener, ref\)\) === true\) return true;/.test(modOpen) || modOpen.indexOf('askCanvasToOpen') > modOpen.indexOf('location.href =')) fail('public/module.js', 'a module\'s pop-out asks the canvas that opened it before becoming another module\'s page');
  const ask = hostJs.slice(hostJs.indexOf('export function askCanvasToOpen('), hostJs.indexOf('\n}\n', hostJs.indexOf('export function askCanvasToOpen(')));
  if (!ask || !/win\.postMessage\(\{ type: 'app:openref', id, ref: cleanPointer\(ref\) \}, location\.origin\)/.test(ask) || !/if \(event\.source !== win \|\| event\.origin !== location\.origin\) return;/.test(ask) || /location\.(href|assign|replace)/.test(ask)) fail('public/module-host.js', 'askCanvasToOpen posts app:openref same origin, takes only that window\'s answer, and never navigates');
  if (!/if \(d && d\.type === 'app:openref'\) return answerOpenRef\(event, d\);/.test(canvasJs)) fail('public/canvas.js', 'compositeMount answers a composite page\'s app:openref (from its own frame, same origin)');
  const answer = canvasJs.slice(canvasJs.indexOf('function answerOpenRef(event, d)'), canvasJs.indexOf('\n  }\n', canvasJs.indexOf('function answerOpenRef(event, d)')));
  if (!answer || !/&& openRef\(r\);/.test(answer) || !/postMessage\(\{ type: 'app:openref-done', id: d\.id, ok \}, event\.origin\)/.test(answer)) fail('public/canvas.js', 'answerOpenRef shows the object with openRef and answers app:openref-done');
  if (!/if \(!\[\.\.\.windows\.values\(\)\]\.includes\(event\.source\)\) return; \/\/ only a window this canvas popped out/.test(canvasJs)) fail('public/canvas.js', 'app:openref from another window is taken only from a window this canvas popped out');
}

// The reaction tray (GitHub #169): with many reactions it never rises under the header. Opening it caps its height to
// the room between its bottom and the header's, and the rest scrolls inside it, so its first row (keys 1 to 6) shows.
{
  const spaceJs = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const toggle = spaceJs.slice(spaceJs.indexOf('function toggleTray('), spaceJs.indexOf('\n}\n', spaceJs.indexOf('function toggleTray(')));
  if (!/if \(open\) \{ closeSettings\(\); fitTray\(\); \}/.test(toggle)) fail('public/space.js', 'opening the reaction tray must fit it under the header (fitTray)');
  const fit = spaceJs.slice(spaceJs.indexOf('function fitTray('), spaceJs.indexOf('\n}\n', spaceJs.indexOf('function fitTray(')));
  if (!/doc\.getElementById\('topbar'\)/.test(fit) || !/tray\.getBoundingClientRect\(\)\.bottom - top - TRAY_GAP/.test(fit) || !/tray\.style\.maxHeight = /.test(fit)) fail('public/space.js', 'fitTray() caps the tray to the height between its bottom and the header');
  if (!/\n\.popover \{\s*max-height: [^;]+;\s*overflow-y: auto;/.test(css)) fail('public/style.css', 'a popover (the tray among them) scrolls inside when it is capped');
}

// The conference's switch (Thomas, 2026-09-30): a switch always reads the module's name, never a closed label such as
// "Rejoin call"; joining lives in the conference's "Not in a call" note, so the space bar has no call control.
{
  const canvasJs = fs.readFileSync(path.join(ROOT, 'public/canvas.js'), 'utf8');
  const spaceJs = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const spaceHtml = fs.readFileSync(path.join(ROOT, 'public/space.html'), 'utf8');
  if (/closedLabel/.test(canvasJs + spaceJs)) fail('public/canvas.js', 'a module switch must read the module\'s name; no closedLabel');
  // The old "N in the call · Join" control stays gone; the space bar's Join the call (#join-call, GitHub #165) is checked
  // below and in check-nav.mjs.
  if (/id: 'call-control'|\.call-control\b|id="call-join"/.test(spaceJs + css)) fail('public/space.js', 'the space bar\'s call control is gone; join from the conference\'s "Not in a call" note or Join the call');
  for (const id of ['no-call-list', 'no-call-empty', 'no-call-join', 'install-hint']) {
    if (!spaceHtml.includes(`id="${id}"`)) fail('public/space.html', `the "Not in a call" note needs #${id}`);
  }
  // Guests get no install at all (Thomas, 2026-10-01): a guest link's page or an account whose role is guest has no
  // install hint or note, no service worker, no Install as an app in either menu, and keeps no beforeinstallprompt.
  {
    const brandJs = fs.readFileSync(path.join(ROOT, 'public/brand.js'), 'utf8');
    const describe = spaceJs.slice(spaceJs.indexOf('function describeInstall('), spaceJs.indexOf('\n}\n', spaceJs.indexOf('function describeInstall(')));
    if (!/const isGuestViewer = \(\) => Boolean\(guestToken\) \|\| me\?\.role === 'guest'/.test(spaceJs)) fail('public/space.js', 'isGuestViewer() must cover a guest link and an account whose role is guest');
    if (!/^\s*if \(isGuestViewer\(\)\) return '';/m.test(describe)) fail('public/space.js', 'describeInstall() must give a guest no install text');
    const swCalls = [...spaceJs.matchAll(/serviceWorker\.register\(/g)].length;
    if (swCalls !== 1 || !/if \(!isGuestViewer\(\) && 'serviceWorker' in navigator\) navigator\.serviceWorker\.register/.test(spaceJs)) fail('public/space.js', 'the service worker (it only makes the site installable) is registered once, never for a guest');
    if (/describeInstall\(\)/.test(spaceJs.slice(spaceJs.indexOf('async function init('), spaceJs.indexOf('if (guestToken) {', spaceJs.indexOf('async function init('))))) fail('public/space.js', 'init() must not paint the install hint before it knows the viewer is not a guest (offerInstall() after /api/me)');
    const guestBranch = spaceJs.slice(spaceJs.indexOf('if (guestToken) {', spaceJs.indexOf('async function init(')), spaceJs.indexOf("const info = await api('GET', '/api/me')", spaceJs.indexOf('async function init(')));
    if (/offerInstall\(/.test(guestBranch)) fail('public/space.js', 'a guest link\'s page must not offer install');
    if (!/visible: \(\) => inMenu\(\) && Boolean\(installPromptEvent\) && !installBarred/.test(brandJs)) fail('public/brand.js', 'the ☰ entry account-install must stay hidden for a guest (installBarred)');
    if (!/installPromptEvent && !installBarred \? \[\{ icon: 'download', label: 'Install as an app'/.test(brandJs)) fail('public/brand.js', 'accountMenuItems() must leave Install as an app out for a guest (installBarred)');
    const bip = brandJs.slice(brandJs.indexOf("window.addEventListener('beforeinstallprompt'"), brandJs.indexOf('});', brandJs.indexOf("window.addEventListener('beforeinstallprompt'")));
    if (!/if \(installBarred\) return;[\s\S]*installPromptEvent = event/.test(bip)) fail('public/brand.js', 'beforeinstallprompt must not keep the event for a guest');
    if (!/if \(isGuestPage\(\)\) barInstall\(\);/.test(brandJs) || !/me\?\.user\?\.role === 'guest'\) barInstall\(\)/.test(brandJs)) fail('public/brand.js', 'install must be barred on a guest link\'s page and for an account whose role is guest');
  }
  // Entering a space never joins the call, for members and guests alike (Thomas, 2026-09-30): the conference shows
  // "Not in a call", and only a click joins (the green phone or "Join the call", both through phoneButton()). The one
  // other way on (Thomas, 2026-09-30, "Pull keeps you on the call"): a pull (into an aside, or back) while on the call
  // moves the call with you, and (Thomas, 2026-12-27, "Ask each time"; plan-call-on-move.md) a move of my own where I
  // answered Join the call there: reconnectTo(..., { keepCall: true }) reads callSpace before it leaves, and hands
  // join() and enterSpace() `joinCall`, false unless so, which alone starts the call there (joinTheCall(), which
  // is still startCall()). The space bar's Join the call (GitHub #165) is a click too, through joinTheCall().
  // Entering connects to no call service at all (plan-realtime-optional-livekit.md, step 5): only startCall() does.
  const setup = spaceJs.slice(spaceJs.indexOf('function enterSpace('), spaceJs.indexOf('\n}\n', spaceJs.indexOf('function enterSpace(')) + 3);
  if (!setup.includes('canvas.restore(')) fail('public/space.js', 'enterSpace() must open what the space starts with (canvas.restore())');
  if (!/^function enterSpace\(\{ joinCall = false, muted = false \} = \{\}\)/m.test(spaceJs)) fail('public/space.js', 'enterSpace() joins only when told to (joinCall, false unless so)');
  const connects = [...spaceJs.matchAll(/^.*\bcall\.connect\(.*$/gm)].map((m) => m[0].trim());
  const startBody = spaceJs.slice(spaceJs.indexOf('async function startCall('), spaceJs.indexOf('\n}\n', spaceJs.indexOf('async function startCall(')));
  if (connects.length !== 1 || !startBody.includes(connects[0])) fail('public/space.js', `only startCall() connects to the call service (found ${JSON.stringify(connects)})`);
  if (/api\('POST', '\/api\/token'/.test(spaceJs)) fail('public/space.js', 'entering never asks for a call token (POST /api/token is the OBS viewer\'s)');
  // plan-templates-redesign.md, step 4: the one other way on is the space's own "Join on entry" (`call.joinOnEntry`, read from the look,
  // GET /api/spaces/:id/look), asked through autoJoinOnEntry() (shouldAutoJoin, opens-with.js) in the same function, so it is the same
  // join (joinTheCall), with the microphone and camera off (quietJoin), or Join the call where the browser needs a tap first.
  const JOIN_LINE = 'else if (autoJoinOnEntry()) {';
  const JOIN_TOLD = 'else if (joinCall) { quietJoin = muted; joinTheCall({ keepView }); }'; // muted before, muted on the new call (Thomas, 2026-12-27)
  const setupRest = setup.slice(0, setup.indexOf(JOIN_LINE));
  if (!setup.includes(JOIN_TOLD) || !setup.includes(JOIN_LINE) || /startCall|joinTheCall|joinOnShow|callStarting|autoJoinOnEntry\(\)/.test(setupRest.replace(JOIN_TOLD, ''))) fail('public/space.js', 'entering a space (enterSpace) must never join the call by itself, only a move told to join (a pull, my own answer) or the space\'s own setting (if (back) comeBackToCall() else if (joinCall) {...} else if (autoJoinOnEntry()) {...})');
  // Its own call, one I am Away on, is taken up again: never left, so never joined.
  if (!setup.includes('if (back) comeBackToCall({ keepView });\n') || !setup.includes('const back = callElsewhere() && callSpace.id === currentSpace.id;')) fail('public/space.js', 'entering the space of the call I am Away on takes it up again (comeBackToCall)');
  if (!/const autoJoinOnEntry = \(\) => shouldAutoJoin\(\{ setting: spaceCall\?\.joinOnEntry, inCall, elsewhere: callElsewhere\(\), canJoin: joinCallWanted\(\), aside: inAside\(\), left: leftCall \}\);/.test(spaceJs)) fail('public/space.js', 'autoJoinOnEntry() asks shouldAutoJoin with the space\'s own joinOnEntry (from its look), inCall, a call I am Away on elsewhere, Join the call\'s own rule (joinCallWanted), the aside and leftCall');
  if (!/browserNeedsTap\(\)\) askForTap\(\);\n    else \{ quietJoin = true; joinTheCall\(\{ keepView \}\); \}/.test(setup)) fail('public/space.js', 'joining on entry asks for a tap where the browser needs one (askForTap), else joins with the microphone and camera off (quietJoin)');
  if (!/const quiet = quietJoin;/.test(spaceJs) || !/\} else try \{\n      const track = await openMic\(\);/.test(spaceJs)) fail('public/space.js', 'a quiet join (joining on entry) opens no microphone: startCall() skips openMic() when `quiet`');
  if (!/spaceCall = look\.call && typeof look\.call === 'object' \? look\.call : null;/.test(spaceJs) || !/\/api\/spaces\/\$\{encodeURIComponent\(id\)\}\/look/.test(spaceJs)) fail('public/space.js', 'the space\'s call settings (look.call) are read from GET /api/spaces/:id/look when entering');
  // The environment has no join-on-entry setting any more: nothing in public/ reads branding.autoJoinCall or settings.autoJoinCall.
  for (const f of fs.readdirSync(path.join(ROOT, 'public'), { recursive: true }).filter((n) => /\.(js|html)$/.test(n) && !/^(vendor|lib)[\\/]/.test(n))) {
    const text = fs.readFileSync(path.join(ROOT, 'public', f), 'utf8');
    if (/\b(branding|settings|features)\.autoJoinCall\b|autoJoinCall:|set-auto-join-call/.test(text)) fail(`public/${f}`, 'the environment\'s autoJoinCall is gone: joining on entry is the space\'s call.joinOnEntry (look.call)');
  }
  if (!/^function hangUp\(\) \{\n  if \(pipWindow\) closePopout\(\);\n  leftCall = true;/m.test(spaceJs)) fail('public/space.js', 'Hang up marks leftCall, so the setting does not join them again');
  if (!/if \(!pull\) leftCall = false;/.test(spaceJs) || !/leftCall = false; \/\/ a fresh entry/.test(spaceJs)) fail('public/space.js', 'entering again (join() not as a pull, joinAsGuest()) clears leftCall');
  if (/setAttributes\(/.test(spaceJs)) fail('public/space.js', 'no call attributes: being at the call service is being on the call, and away is said on the live stream');
  if (/joinOnShow/.test(spaceJs)) fail('public/space.js', 'no joinOnShow: entering a space never joins the call');
  if (!/async function join\(spaceId, \{ joinCall = false, muted = false, pull = false \} = \{\}\)/.test(spaceJs)) fail('public/space.js', 'join() joins the call only when told to (joinCall, false unless so; pull says it is not the person entering again)');
  const joinCallers = [...spaceJs.matchAll(/\bjoin\([^)]*joinCall[^)]*\)/g)].map((m) => m[0]).filter((c) => !c.startsWith('join(spaceId, { joinCall = false'));
  const reconnect = spaceJs.slice(spaceJs.indexOf('async function reconnectTo('), spaceJs.indexOf('\n}\n', spaceJs.indexOf('async function reconnectTo(')));
  if (joinCallers.length !== 1 || !reconnect.includes(joinCallers[0])) fail('public/space.js', `only reconnectTo() may ask join() to join the call (found ${JSON.stringify(joinCallers)})`);
  if (!/const stayOnCall = Boolean\(keepCall\) && Boolean\(callSpace\);/.test(reconnect) || reconnect.indexOf('stayOnCall =') > reconnect.indexOf('leaveSpaceNow(')) fail('public/space.js', 'reconnectTo() keeps the call only for a pull, and only when I was on it (read before leaving)');
  // Away on a call and only moving on, the call goes on without me; a pull, a join or Leave the call ends it (GitHub #1929).
  if (!reconnect.includes("const carry = Boolean(spaceId) && (away || callSpace?.id === spaceId || (callElsewhere() && !stayOnCall && !joinCall));") || !reconnect.includes('{ keepCall: carry, moving: Boolean(spaceId) }') || !/if \(callSpace && !carry\) stopCall\(\);/.test(reconnect)) fail('public/space.js', 'reconnectTo() keeps a call I am Away on, and ends it for a pull, a join or Leave the call');
  if (!/const muted = Boolean\(callSpace\) && !prefs\.ptt && !call\.localParticipant\.isMicrophoneEnabled;/.test(reconnect) || reconnect.indexOf('muted =') > reconnect.indexOf('leaveSpaceNow(')) fail('public/space.js', 'reconnectTo() carries a microphone that was off to the new call (read before leaving)');
  if (!reconnect.includes('{ joinCall: stayOnCall || joinCall, muted, pull: true }')) fail('public/space.js', 'reconnectTo() tells join() it is a pull, so a person who left the call is not joined again by the setting');
  // Which moves are pulls: in and out of an aside, never going somewhere myself (an invitation, the dashboard, a pop-out).
  // Pulled from (true), my call moves wherever I am; going back out of an aside moves it only when I am on it there, not Away on another.
  const keepers = [...spaceJs.matchAll(/^.*reconnectTo\(.*\{ keepCall: (?:true|inCall) \}.*$/gm)].length;
  if (keepers !== 7) fail('public/space.js', `a pull keeps the call: the aside's pull (an owner's, a peer's), following back, the recall's countdown, pullAside and Rejoin call (its own way, and an owner's who only looked in) (found ${keepers})`);
  // Going somewhere myself never joins by itself: the three movers ask moveCallChoice() before they change anything, stop on
  // 'stay', and move with moveToSpace() alone, which joins only on the answer 'join'.
  const bodyOf = (fn) => { const at = spaceJs.indexOf(fn); return at < 0 ? '' : spaceJs.slice(at, spaceJs.indexOf('\n}\n', at)); };
  for (const fn of ['async function enterFromCard(', 'async function joinInvitedSpace(', 'async function openInSpace(']) {
    const body = bodyOf(fn);
    const name = fn.replace('async function ', '').replace('(', '()');
    if (/keepCall|joinCall|joinTheCall|startCall|reconnectTo\(|\bjoin\(/.test(body)) fail('public/space.js', `${name} goes somewhere myself: it never joins the call by itself, and moves with moveToSpace() alone`);
    const asked = body.search(/const answer = await moveCallChoice\(spaceId\);[^\n]*\n  if \(answer === 'stay'\) return;\n/);
    if (asked < 0) fail('public/space.js', `${name} asks moveCallChoice() and stops on 'stay'`);
    const first = ['landOn =', 'canvas.requestOpen(', 'closeOverlay(', 'hidePlace(', 'moveToSpace('].map((what) => body.indexOf(what)).filter((at) => at >= 0);
    if (!body.includes('moveToSpace(spaceId, answer)') || Math.min(...first) < asked) fail('public/space.js', `${name} changes nothing before the question is answered`);
  }
  if ((spaceJs.match(/await moveCallChoice\(/g) || []).length !== 3) fail('public/space.js', 'moveCallChoice() is asked by the three ways of moving myself, once each');
  const moveTo = bodyOf('function moveToSpace(');
  if (!/if \(answer === 'leave'\) leftCall = true;/.test(moveTo) || !moveTo.includes("reconnectTo(spaceId, '', { joinCall: answer === 'join', away: answer === 'away' })")) fail('public/space.js', "moveToSpace(): 'leave' marks leftCall (Join on entry leaves them out), and only 'join' joins the call there");
  // Who tells reconnectTo() to join: the answer, and a private conversation of my own (a call and nothing else), whose join the server is asked first.
  const tellers = [...spaceJs.matchAll(/^.*\breconnectTo\(.*joinCall.*$/gm)].map((m) => m[0].trim()).filter((l) => !l.startsWith('async function reconnectTo('));
  const priv = bodyOf('async function joinPrivate(');
  if (tellers.length !== 2 || !priv.includes("await reconnectTo(spaceId, '', { joinCall: true });")) fail('public/space.js', `only moveToSpace() and joinPrivate() tell reconnectTo() to join (found ${JSON.stringify(tellers)})`);
  const asksJoin = /^const askJoin = \(spaceId\) => async \(\) => \{\n  try \{ await api\('POST', '\/api\/call\/join', \{ space: spaceId \}\); \} catch \(err\) \{ throw new Error\(joinRefusal\(err\)\); \}\n\};/m.test(spaceJs);
  if (!asksJoin || !/^\s*if \(!callSpace\) return joinInvitedSpace\(spaceId\);/m.test(priv) || !/if \(isAway\) \{[^\n]*\n\s*if \(callSpace\.id !== spaceId && !await freeToJoin\(spaceId, \{ here: false \}\)\) return;/.test(priv) || !(priv.indexOf('askJoin(spaceId)()') > -1 && priv.indexOf('askJoin(spaceId)()') < priv.indexOf('reconnectTo('))) fail('public/space.js', 'joinPrivate() joins only for someone on a call, asks the server before leaving it, and asks me first when I am Away on it');
  const question = bodyOf('async function moveCallChoice(');
  if (/reconnectTo|leaveSpaceNow|stopCall|landOn|leftCall|localStorage|sessionStorage/.test(question) || !/moveCallOffer\(/.test(question) || !question.includes('runJoin: askJoin(spaceId)') || !/if \(isAway\) return 'away';/.test(question)) fail('public/space.js', 'moveCallChoice() only asks: it moves nothing and remembers nothing, and a join is asked of the server while still on the old call, and nothing is asked of someone Away already');
  const callers = [...spaceJs.matchAll(/^.*\bstartCall\(\).*$/gm)].map((m) => m[0].trim()).filter((line) => !line.startsWith('//') && !line.startsWith('async function startCall('));
  // Both ask first when I am on another call (startHere, freeToJoin): one call per person (GitHub #1929).
  const starts = [...spaceJs.matchAll(/^.*\bstartHere\(\).*$/gm)].map((m) => m[0].trim()).filter((line) => !line.startsWith('//') && !line.startsWith('async function startHere('));
  const free = bodyOf('async function freeToJoin(');
  if (callers.length !== 1 || !/^async function startHere\(\) \{\n  if \(await freeToJoin\(\)\) await startCall\(\);\n  else quietJoin = false;\n\}/m.test(spaceJs)) fail('public/space.js', `startCall() is called from startHere() alone, once I am free to join (found ${JSON.stringify(callers)})`);
  if (!/if \(!await confirmDialog\(hangUpQuestion\(\{[^\n]*run: askJoin\(spaceId\) \}\)\)\) return false;\n    if \(callSpace\) stopCall\(\);/.test(free)) fail('public/space.js', 'freeToJoin() hangs up the other call only on a yes, after the server allowed the new one');
  const inPhone = spaceJs.slice(spaceJs.indexOf('function phoneButton('), spaceJs.indexOf('async function toggleMic('));
  const linesOf = (text) => text.split('\n').map((l) => l.trim()); // whole lines: one caller's line may hold another's
  const byClick = starts.filter((line) => linesOf(inPhone).includes(line));
  const shared = spaceJs.slice(spaceJs.indexOf('function joinTheCall('), spaceJs.indexOf('\n}\n', spaceJs.indexOf('function joinTheCall(')));
  const byShared = starts.filter((line) => linesOf(shared).includes(line));
  if (byClick.length !== 1 || byShared.length !== 1 || starts.length !== 2) fail('public/space.js', `startHere() is called from phoneButton() (a click in the conference) and joinTheCall() alone (found ${JSON.stringify(starts)})`);
  // joinTheCall() shows the conference as its switch does, then joins; called by enterSpace() (a pull's joinCall,
  // or the environment's "join the call on entering", GitHub #199), by the space bar's Join the call and by the Dashboard's Join
  // (plan-project-dashboard.md, step 5), nothing else.
  if (!/^function joinTheCall\(\{ keepView = false \} = \{\}\) \{\n  if \(!canvas\.showBuiltin\('conference', \{ keepView \}\)\) return;\n  startHere\(\)/m.test(spaceJs)) fail('public/space.js', 'joinTheCall() shows the conference (canvas.showBuiltin) and then joins (startHere)');
  const sharedCallers = [...spaceJs.matchAll(/^.*\bjoinTheCall\((?:\{ keepView \})?\).*$/gm)].map((m) => m[0].trim()).filter((line) => !line.startsWith('//') && !line.startsWith('function joinTheCall('));
  if (sharedCallers.length !== 5 || !sharedCallers.includes('if (target.join) { if (phoneWidth()) hideDashboard(); joinTheCall(); return; } // a phone\'s call is the canvas\'s view') || !sharedCallers.some((l) => l.startsWith('tapToast = actionToast(') && l.includes("onAction: () => { joinTheCall(); }")) || !sharedCallers.includes(JOIN_TOLD) || !sharedCallers.includes('else { quietJoin = true; joinTheCall({ keepView }); }') || !sharedCallers.some((l) => l.startsWith('joinCallButton.addEventListener('))) fail('public/space.js', `joinTheCall() is called from enterSpace() (a pull, or the setting), the space bar's Join the call, the tap notice's Tap to join and the Dashboard's Join alone (found ${JSON.stringify(sharedCallers)})`);
  const confDef = spaceJs.slice(spaceJs.indexOf("id: 'conference',"), spaceJs.indexOf("$('conf-close').addEventListener"));
  if (/startCall/.test(confDef)) fail('public/space.js', 'showing the conference (its onChange) must never join the call');
}

// A join that is stopped part-way (Thomas, 2026-09-30: nobody is left in the call, or with their mic live, with the
// Conference hidden). startCall() asks the server first (POST /api/call/join, the calls cap) and so, before the
// microphone; and every wait after that is followed by a look at whether the call was stopped meanwhile (stopped(),
// which stopCall() makes true by counting callGeneration up, even before the join is in the call), so the microphone is
// never published, nor the call said "on", after a stop. Push to talk does nothing out of the call (check-module-host
// runs it).
{
  const spaceJs = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const start = spaceJs.slice(spaceJs.indexOf('async function startCall('), spaceJs.indexOf('\n}\n', spaceJs.indexOf('async function startCall(')));
  const stop = spaceJs.slice(spaceJs.indexOf('async function stopCall('), spaceJs.indexOf('\n}\n', spaceJs.indexOf('async function stopCall(')));
  const at = (s) => start.indexOf(s);
  if (at("'/api/call/join'") < 0 || at("'/api/call/join'") > at('inCall = true') || at("'/api/call/join'") > at('openMic(')) fail('public/space.js', 'startCall() must ask POST /api/call/join before it joins or asks for the microphone');
  const refused = start.slice(at("'/api/call/join'"), at('inCall = true'));
  if (!/catch \(err\) \{[^}]*setJoinProblem\(joinRefusal\(err\)\);[^}]*return;/.test(refused) || !/^const joinRefusal = \(err\) => \(err\.status && err\.serverSaid \? err\.message : 'Could not reach the server/m.test(spaceJs)) fail('public/space.js', 'a refused join check must say the server\'s own sentence (or a plain one, never "HTTP 500") as an error notice in Chat\'s status line (setJoinProblem) and not join');
  const joinProblem = spaceJs.slice(spaceJs.indexOf('function setJoinProblem(text, detail'), spaceJs.indexOf('\n}\n', spaceJs.indexOf('function setJoinProblem(text, detail')));
  if (!/if \(chatInSight\(\)\) chatNotice\(detail \? `\$\{text\} \$\{detail\}` : text, true\);\s*else noticeToast\(text, \{ kind: 'danger', text: detail \}\);/.test(joinProblem)) fail('public/space.js', 'a join that did not go through is said where the person is looking: Chat\'s status line while the chat is in sight, else a toast (QA: on a phone it landed in the hidden Chat panel)');
  const inSight = spaceJs.slice(spaceJs.indexOf('function chatInSight() {'), spaceJs.indexOf('\n}\n', spaceJs.indexOf('function chatInSight() {')));
  if (!/canvas\.columnMode\(\) && columnCollapsed\(\)/.test(inSight) || !/canvas\.shownView\(\)/.test(inSight) || !/shown === null \|\| shown === 'chat'/.test(inSight)) fail('public/space.js', 'chatInSight() must say no for the collapsed side column and for a phone showing another view');
  if (!/export function noticeToast\(/.test(fs.readFileSync(path.join(ROOT, 'public/brand.js'), 'utf8'))) fail('public/brand.js', 'noticeToast() is the toast a page sends its own notice to');
  if (!/const stopped = \(\) => generation !== callGeneration/.test(start)) fail('public/space.js', 'startCall() must know when a stop came while it waited (callGeneration)');
  const stopBody = stop.split('\n');
  const bump = stopBody.findIndex((l) => /callGeneration \+= 1/.test(l));
  const early = stopBody.findIndex((l) => /if \(!callSpace\) return/.test(l));
  if (bump < 0 || bump > early) fail('public/space.js', 'stopCall() must count callGeneration up before it returns out of the call, so a join still asking backs out');
  // Every wait after the join check, outside backOut itself, is followed by stopped() before the next wait.
  const lines = start.split('\n');
  const backFrom = lines.findIndex((l) => /const backOut = async/.test(l));
  const backTo = lines.findIndex((l, i) => i > backFrom && /^ {2}\};/.test(l));
  lines.forEach((line, i) => {
    if (!/\bawait\b/.test(line) || (i >= backFrom && i <= backTo) || /await callJoining|return await backOut/.test(line)) return;
    let j = i + 1;
    while (j < lines.length && !/\bawait\b/.test(lines[j]) && !/stopped\(\)/.test(lines[j])) j += 1;
    if (!/stopped\(\)/.test(lines[j] || '')) fail('public/space.js', `startCall(): after "${line.trim()}" look at stopped() before going on`);
  });
  if (!/await openMic\(\);\n\s*if \(stopped\(\)\) return await backOut\(\);\n\s*await call\.localParticipant\.publishTrack/.test(start)) fail('public/space.js', 'startCall() must back out, releasing the microphone, when stopped while the browser asked for it, before publishTrack');
  if (!/publishTrack\([^\n]*\n\s*if \(stopped\(\)\) return await backOut\(track\);/.test(start)) fail('public/space.js', 'startCall() must unpublish the microphone it published after a stop');
  const onKey = spaceJs.slice(spaceJs.indexOf('function onKey('), spaceJs.indexOf('\n}\n', spaceJs.indexOf('function onKey(')));
  if (!/if \(inCall && prefs\.ptt && hotkeyMatches\(event, prefs\.pttKey\)/.test(onKey)) fail('public/space.js', 'push to talk must do nothing out of the call (inCall first)');
}

// The space bar's module chooser and the conference's "Not in a call" note (QA of the 2026-09-30 batch).
{
  const canvasJs = fs.readFileSync(path.join(ROOT, 'public/canvas.js'), 'utf8');
  const spaceJs = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const spaceHtml = fs.readFileSync(path.join(ROOT, 'public/space.html'), 'utf8');
  const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1].trim(), body: m[2] }));
  // The note sits below the module's header (never over its title and x), and a short module scrolls it from its top.
  const noCall = rules.filter((r) => r.selector === '.no-call');
  if (!noCall.some((r) => /justify-content:\s*safe center/.test(r.body))) fail('public/style.css', '.no-call must centre with justify-content: safe center, so a short module does not cut off its top');
  if (noCall.some((r) => /(^|;)\s*inset:\s*0/.test(r.body))) fail('public/style.css', '.no-call must not cover the module\'s title bar (inset: 0); start it below var(--mf-title-h)');
  if (!noCall.some((r) => /top:\s*var\(--mf-title-h\)/.test(r.body))) fail('public/style.css', '.no-call must start below the module\'s title bar (top: var(--mf-title-h))');
  if (!noCall.some((r) => /overflow-y:\s*auto/.test(r.body)) || noCall.some((r) => /pointer-events:\s*none/.test(r.body))) fail('public/style.css', '.no-call must scroll (overflow-y: auto, and take the wheel: no pointer-events: none)');
  // The chooser's button hides only while its list is the tab bar, and phone or wide is the header's own window (a
  // narrow pop-out is a phone there), not the main window's.
  for (const r of rules) {
    if (/\.module-chooser-toggle\s*$/.test(r.selector) && /display:\s*none/.test(r.body) && !/\.sdk-tabbar-tabs/.test(r.selector)) {
      fail('public/style.css', `${r.selector} hides the chooser's button without the list being the tab bar; scope it to .sdk-tabbar-tabs`);
    }
  }
  const place = spaceJs.slice(spaceJs.indexOf('function phoneWidth('), spaceJs.indexOf('placeSubnav();\n'));
  if (!/subnav\.ownerDocument\.defaultView/.test(place) || !/function placeSubnav\(/.test(place)) fail('public/space.js', 'placeSubnav must decide phone or wide by the header\'s own window (subnav.ownerDocument.defaultView)');
  if (/window\.matchMedia\('\(max-width: 640px\)'\)/.test(spaceJs)) fail('public/space.js', 'phone or wide must not be the main window\'s matchMedia; the header may be in a pop-out');
  const setUp = spaceJs.slice(spaceJs.indexOf('function setUpPopoutWindow('), spaceJs.indexOf('function closePopout('));
  if ((setUp.match(/placeSubnav\(\)/g) || []).length < 2) fail('public/space.js', 'popping out and back must re-place the space bar for the window it is now in (placeSubnav())');
  // On a narrow canvas a switch on a module open but hidden behind the view shows it, never closes it (switching the
  // conference off hangs up).
  const click = canvasJs.slice(canvasJs.indexOf('  function flipShown(id'), canvasJs.indexOf('  function arrangeItems() {'));
  if (!/hiddenByView\(id\)\) setView\(id\)/.test(click)) fail('public/canvas.js', 'a switch on a module hidden behind the narrow canvas\'s view must show it (setView), not close it');
  if (!/checked: shown\(def\.id\)/.test(canvasJs)) fail('public/canvas.js', 'a switch reads off while its module is hidden behind the narrow canvas\'s view');
  // The menu is each editable workspace tab's (plan-workspaces.md, decisions 40 and 44): the Layout button is gone.
  if (/modules-toggle|id: 'layout-menu'/.test(spaceJs)) fail('public/space.js', 'no #modules-toggle and no Layout button: the menu is on the tab');
  if (!/canvas\.openMenu\(at, \(\) => tabMenuLead\(id\), \(\) => tabMenuItems\(id\)\);/.test(spaceJs)) fail('public/space.js', 'a tab\'s one chevron opens the canvas\'s menu under it (canvas.openMenu), with the page\'s lead before Arrange and the workspace\'s entries after it');
  if (/mountMenu|canShowTab/.test(spaceJs)) fail('public/space.js', 'Set up draws no menu of modules (no Modules tab of personal controls)');
  if (!/openHostMenu\(trigger, menuEntries\);/.test(canvasJs)) fail('public/canvas.js', 'the tab menu is the page\'s shared menu (host-menu.js openHostMenu), drawn from menuEntries()');
  for (const needle of ["{ heading: 'Open for you' }", "{ heading: 'Arrange' }", "label: 'Panels'", "label: 'Windows'", "label: 'Snap to grid'", "label: 'Clean up'"]) if (!canvasJs.includes(needle)) fail('public/canvas.js', `the tab menu has ${needle}`);
  const arrangeItems = canvasJs.slice(canvasJs.indexOf('  function arrangeItems() {'), canvasJs.indexOf('  function menuEntries() {'));
  if (!/if \(windowMode\) \{[\s\S]*label: 'Snap to grid'[\s\S]*label: 'Clean up'[\s\S]*\}/.test(arrangeItems)) fail('public/canvas.js', 'Snap to grid is offered in Window Mode only, with its Clean up');
  if (!/if \(!windowMode\) \{\n\s*items\.push\(\{ divider: true \}, \{ icon: 'fa-solid fa-broom', label: 'Clean up', onPick: \(\) => tidyUp\(\) \}\);/.test(arrangeItems)) fail('public/canvas.js', 'Clean up is offered in Panel Mode too (plan-workspaces.md, decision 41)');
  // Clean up in Panels and its Undo (decision 41): the stacks' own arrange() with even heights and one width, the folded
  // sections opened, nothing closed; Undo puts the arrangement from before back once, through the shared toast
  // (brand.js's actionToast) and a row in Arrange, and any other change ends it.
  const panels = canvasJs.slice(canvasJs.indexOf('  function cleanUpPanels() {'), canvasJs.indexOf('  // Undo for Clean up and Unstack all'));
  if (!/arrange\(cols\.map\(\(c\) => \(\{ \.\.\.c, even: c\.ids\.length > 1, width: /.test(panels)) fail('public/canvas.js', 'cleanUpPanels() goes through arrange(), even heights in every stack and one width');
  if (!/folded: false/.test(panels) || /closeModule|setMode\(/.test(panels)) fail('public/canvas.js', 'cleanUpPanels() opens folded sections and closes or floats nothing');
  const undo = canvasJs.slice(canvasJs.indexOf('  // Undo for Clean up and Unstack all'), canvasJs.indexOf('  // The grid\'s size, from the space bar\'s slider'));
  if (!/actionToast\(\{[\s\S]*actions: \[\{ id: 'undo', label: 'Undo', primary: true \}\]/.test(undo)) fail('public/canvas.js', 'Clean up\'s Undo is the shared toast\'s (actionToast) Undo');
  if (!/return undoable\(\(\) => \(windows \? cleanUp\(\) : cleanUpPanels\(\)\), \{ said: 'Cleaned up', label: 'Undo clean up' \}\);/.test(undo)) fail('public/canvas.js', 'tidyUp() runs the mode\'s Clean up, undoably');
  if (!/if \(undoArrange && !undoArrange\.busy && arrangeSig\(\) !== undoArrange\.after\) dropUndo\(\);/.test(canvasJs)) fail('public/canvas.js', 'any other change to the arrangement ends Undo (persist)');
  if (!/dropUndo\(\); \/\/ Undo is the shown workspace's/.test(canvasJs)) fail('public/canvas.js', 'another workspace shown ends Undo');
  if (!/const arrangeMode = \(\) => \(saved\.__mode === 'window' && !locked \? 'window' : 'panel'\);/.test(canvasJs)) fail('public/canvas.js', 'the arrange mode is remembered with the space\'s layout (__mode), Panel Mode unless said otherwise (and always in a locked workspace)');
  if (/guest-mic-note/.test(spaceHtml + spaceJs)) fail('public/space.html', 'entering never joins the call, so the guest form must not say the browser will ask for the microphone');
}

// The call's marks, away and the pop-out (Thomas's real-call report of 2026-10-01). A tile's muted mark is the
// microphone publication's own state (micMarkedMuted), refreshed whenever a publication comes or goes, not only on
// TrackMuted/TrackUnmuted: someone joining the call says "on" before their microphone is published, and no
// TrackUnmuted comes for a microphone published unmuted, so their mark used to stick on "muted". Away stops you
// hearing others (every remote audio element, those attached later too) and nothing opens your microphone while
// away. A remote video moved into the pop-out window carries a watch telling LiveKit's adaptive stream it is shown
// in a window of its own, or a hidden main window pauses it (a frozen picture).
{
  const spaceJs = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const fn = (name, end = '\n}\n') => {
    const at = spaceJs.indexOf(name);
    return at < 0 ? '' : spaceJs.slice(at, spaceJs.indexOf(end, at) + end.length);
  };
  try {
    const micMarkedMuted = new Function(`${fn('function micMarkedMuted(')}\nreturn micMarkedMuted;`)();
    assert.equal(micMarkedMuted(undefined), true, 'no microphone published');
    assert.equal(micMarkedMuted({ isMuted: true }), true, 'a muted microphone');
    assert.equal(micMarkedMuted({ isMuted: false }), false, 'a live microphone');
    // The call's event handlers, run against a stand-in call: each step's mark is what a viewer's tile shows.
    const chainAt = spaceJs.indexOf('call\n  .on(RoomEvent.TrackSubscribed');
    const chain = spaceJs.slice(chainAt, spaceJs.indexOf("\n\n// The page's own end of the call", chainAt));
    const handlers = {};
    const fakeCall = { on(name, h) { handlers[name] = h; return fakeCall; } };
    const marks = new Map();
    const shownInCall = () => true; // on the call: everyone at the call service is on it
    const stubs = {
      RoomEvent: new Proxy({}, { get: (_t, name) => name }),
      inCall: true,
      shownInCall,
      updateMuted: (p) => { if (shownInCall(p)) marks.set(p.identity, micMarkedMuted(p.getTrackPublication('microphone'))); },
      updateCamera: () => {}, attachTrack: () => {}, detachTrack: () => {}, tileFor: () => {}, subscribeAll: () => {}, applyLayout: () => {},
      removeParticipant: (p) => marks.delete(p.identity), leftAway: new Set(), sayLeftAway: () => {},
    };
    const names = Object.keys(stubs);
    new Function(...names, `const call = arguments[${names.length}];\n${chain};`)(...names.map((k) => stubs[k]), fakeCall);
    const person = (identity, isLocal = false) => {
      const pubs = new Map();
      return { identity, isLocal, attributes: {}, pubs, getTrackPublication: (source) => pubs.get(source) };
    };
    const ann = person('ann');
    const local = person('me', true);
    fakeCall.localParticipant = local;
    const step = (what, mark, who = ann) => assert.equal(marks.get(who.identity), mark, what);
    const fire = (name, ...args) => { assert.equal(typeof handlers[name], 'function', `a ${name} handler`); handlers[name](...args); };
    fire('ParticipantConnected', ann);
    step('joined the call, microphone not yet published', true);
    const mic = { source: 'microphone', isMuted: false, setSubscribed() {} };
    ann.pubs.set('microphone', mic);
    fire('TrackPublished', mic, ann);
    step('microphone published unmuted (no TrackUnmuted follows)', false);
    fire('TrackSubscribed', { kind: 'audio' }, mic, ann);
    step('and subscribed', false);
    mic.isMuted = true; fire('TrackMuted', mic, ann);
    step('muted', true);
    mic.isMuted = false; fire('TrackUnmuted', mic, ann);
    step('unmuted', false);
    ann.pubs.delete('microphone'); fire('TrackUnpublished', mic, ann);
    step('microphone unpublished', true);
    ann.pubs.set('microphone', mic); fire('TrackPublished', mic, ann);
    step('published again (a rejoin)', false);
    const own = { source: 'microphone', isMuted: false, track: {} };
    local.pubs.set('microphone', own);
    fire('LocalTrackPublished', own);
    step('my own microphone published', false, local);
    local.pubs.delete('microphone');
    fire('LocalTrackUnpublished', own);
    step('my own microphone unpublished', true, local);
  } catch (err) {
    fail('public/space.js', `the muted mark must follow the microphone publication, joiners and late publishes too: ${err.message}`);
  }
  // Away: what I hear is off (deafened or away), set at once on setAway, and on every audio element attached later.
  const hearing = /const hearingOff = \(\) => ([^;]+);/.exec(spaceJs);
  if (!hearing) fail('public/space.js', 'what I hear must be off while away or deafened (const hearingOff = () => ...)');
  else {
    const off = (deafened, isAway) => new Function('prefs', 'isAway', `return ${hearing[1]};`)({ deafened }, isAway);
    if (off(false, false) || !off(true, false) || !off(false, true)) fail('public/space.js', 'hearingOff() must be true when deafened or away, and only then');
  }
  if (!/function applyHearing\(\) \{\n\s*canvasDoc\(\)\.querySelectorAll\('audio'\)\.forEach\(\(el\) => \{ el\.muted = hearingOff\(\); \}\);/.test(spaceJs)) fail('public/space.js', 'applyHearing() must mute every audio element where the canvas is (canvasDoc()) by hearingOff()');
  const attach = fn('function attachTrack(');
  if (!/audio\.muted = hearingOff\(\)/.test(attach)) fail('public/space.js', 'attachTrack() must mute a new remote audio element while away or deafened (hearingOff())');
  const away = fn('async function setAway(');
  if (!/isAway = on;\n\s*applyHearing\(\);/.test(away)) fail('public/space.js', 'setAway() must turn what I hear off (or back) at once (applyHearing() right after isAway = on)');
  if (!/if \(enabled && isAway\) \{[^}]*return; \}/.test(fn('async function toggleMic('))) fail('public/space.js', 'toggleMic() must not open the microphone while away');
  if (!/if \(prefs\.ptt \|\| isAway\) \{\n\s*await call\.localParticipant\.setMicrophoneEnabled\(false\);/.test(fn('async function startCall('))) fail('public/space.js', 'startCall() must leave the microphone off when joining while away');
  // Away is said on the live stream (PATCH /api/spaces/:id/presence, plan-realtime-optional-livekit.md, step 5): the
  // server keeps it, so someone who joins, reloads or reconnects later sees it, on the call or not; nothing is said to
  // the call service. While away the camera does not come on: not the button or its keys (toggleCam), not a device or
  // quality change (restartCamera).
  try {
    const helpers = ['function showAway(', 'async function keepCameraOffWhileAway(', 'async function keepMicOffWhileAway(', 'async function sendAway(', 'async function setAway(', 'async function toggleCam(', 'async function restartCamera('].map((name) => {
      const body = fn(name);
      if (!body) throw new Error(`no ${name.replace(/^(async )?function /, '')}...)`);
      return body;
    }).join('');
    const make = () => new Function('Track', '$', 'applyHearing', 'reflectMic', 'updateCamera', 'updateAwayOverlay', 'setStatus', 'applyBackground', 'videoConstraints', 'prefs', 'sayPresence', `
      let call; let isAway = false; let awayRestoreMic = false; let awayRestoreCam = false; let awayMessage = ''; let awayRestartCam = false; let awaySince = 0; let elsewhere = false;
      function paintAway() {} const callElsewhere = () => elsewhere;
      let inCall = true; let camToggling = false; const me = { key: 'me' };
      async function setCameraEnabledWithRetry(enabled) { await call.localParticipant.setCameraEnabled(enabled); }
      function livePerson() { return null; }
      ${helpers}
      return { setAway, toggleCam, restartCamera, showAway, set call(c) { call = c; }, set inCall(v) { inCall = v; }, set elsewhere(v) { elsewhere = v; }, get isAway() { return isAway; } };
    `)(
      { Source: { Camera: 'camera' } }, (id) => ({ classList: { toggle(cls, on) { if (id === 'away-toggle' && cls === 'off') awayButton.off = Boolean(on); }, add() {}, remove() {} }, dataset: {} }),
      () => {}, () => {}, () => {}, (identity, on, message) => overlays.set(identity, on ? `away${message ? `: ${message}` : ''}` : 'here'),
      (text) => { said = text; }, async () => {}, () => ({ deviceId: prefs.camId }), prefs, (patch) => patches.push(patch),
    );
    const prefs = { background: 'none', camId: 'first' };
    const awayButton = { off: false }; // #away-toggle's .off, the button's Back look
    const overlays = new Map();
    const patches = [];
    let said = '';
    const restarts = [];
    const cameraPub = { track: { restartTrack: async (constraints) => restarts.push(constraints) } };
    const me = {
      identity: 'me', isLocal: true, isMicrophoneEnabled: true, isCameraEnabled: true, cameraOpened: 0,
      async setMicrophoneEnabled(on) { this.isMicrophoneEnabled = on; },
      async setCameraEnabled(on) { this.isCameraEnabled = on; if (on) this.cameraOpened += 1; },
      getTrackPublication: (source) => (source === 'camera' ? cameraPub : undefined),
    };
    const away = make();
    away.call = { state: 'connected', localParticipant: me };
    await away.setAway(true, '  back in five  ');
    assert.deepEqual(patches.at(-1), { away: true, awayMessage: 'back in five' }, 'going away says so on the live stream, with the message trimmed');
    assert.equal(overlays.get('me'), 'away: back in five', 'and marks my own tile at once');
    assert.ok(!('setAttributes' in me), 'nothing is said to the call service');
    assert.equal(me.isCameraEnabled, false, 'going away turns the camera off');
    said = '';
    await away.toggleCam();
    assert.equal(me.cameraOpened, 0, 'the camera button does not turn the camera on while away');
    assert.equal(said, 'away: come back to turn your camera on', 'and says why');
    await away.restartCamera();
    assert.equal(restarts.length, 0, 'a camera change while away does not open the camera (restartTrack)');
    away.elsewhere = true;
    await away.setAway(false);
    assert.equal(away.isAway, true, 'in another space, closing a page or coming back to its canvas does not end Away on the call');
    away.elsewhere = false;
    await away.setAway(false);
    assert.deepEqual(patches.at(-1), { away: false, awayMessage: '' }, 'coming back says so, and clears the message');
    assert.equal(me.isCameraEnabled, true, 'coming back turns on the camera that was on before');
    assert.equal(restarts.length, 1, 'and applies the camera change made while away');
    me.isCameraEnabled = false;
    await away.setAway(true);
    assert.deepEqual(patches.at(-1), { away: true, awayMessage: '' }, 'a plain Away, with no message');
    await away.setAway(false);
    assert.equal(me.isCameraEnabled, false, 'a camera off before going away stays off on Back');
    // Away off the call (nothing at the call service): said on the live stream all the same.
    const offCall = make();
    offCall.call = { state: 'disconnected', localParticipant: { ...me, isCameraEnabled: false, isMicrophoneEnabled: false } };
    offCall.inCall = false;
    patches.length = 0;
    await offCall.setAway(true, 'brb');
    assert.deepEqual(patches, [{ away: true, awayMessage: 'brb' }], 'away off the call is said on the live stream');
    // A camera change while away with the camera off waits for the camera to be turned on, then opens the new device.
    const offCam = make();
    const off = { ...me, isCameraEnabled: false, cameraOpened: 0 };
    offCam.call = { state: 'connected', localParticipant: off };
    restarts.length = 0;
    await offCam.setAway(true);
    prefs.camId = 'second';
    await offCam.restartCamera();
    await offCam.setAway(false);
    assert.equal(off.cameraOpened, 0, 'Back leaves a camera that was off, off');
    assert.equal(restarts.length, 0, 'and does not open it to take the change');
    await offCam.toggleCam();
    assert.deepEqual(restarts, [{ deviceId: 'second' }], 'turning the camera on after Back restarts it with videoConstraints() (the device chosen while away)');
    restarts.length = 0;
    await offCam.toggleCam();
    await offCam.toggleCam();
    assert.equal(restarts.length, 0, 'once: the change is not applied again');
    // Back, then away again before the microphone was on: the microphone ends up off.
    const race = make();
    let openMic;
    const racer = {
      ...me, isMicrophoneEnabled: true, isCameraEnabled: false, cameraOpened: 0,
      setMicrophoneEnabled(on) {
        if (!on) { this.isMicrophoneEnabled = false; return Promise.resolve(); }
        return new Promise((resolve) => { openMic = () => { this.isMicrophoneEnabled = true; resolve(); }; });
      },
    };
    race.call = { state: 'connected', localParticipant: racer };
    await race.setAway(true);
    const back = race.setAway(false);
    await Promise.resolve();
    await race.setAway(true);
    openMic();
    await back;
    assert.equal(race.isAway, true, 'away again');
    assert.equal(racer.isMicrophoneEnabled, false, 'Back then away before the microphone came on leaves it off');
    // Away, then Back clicked while the microphone is still going off (Thomas, 2026-12-20): Back wins, and the button, the
    // state and the live stream all say Back, so the next click is Away again and not a button stuck on Back.
    const quick = make();
    let micOff;
    const slow = {
      ...me, isMicrophoneEnabled: true, isCameraEnabled: true, cameraOpened: 0,
      setMicrophoneEnabled(on) {
        if (on) { this.isMicrophoneEnabled = true; return Promise.resolve(); }
        return new Promise((resolve) => { micOff = () => { this.isMicrophoneEnabled = false; resolve(); }; });
      },
    };
    quick.call = { state: 'connected', localParticipant: slow };
    patches.length = 0;
    const going = quick.setAway(true);
    await Promise.resolve();
    assert.equal(awayButton.off, true, 'the button says Back at once, not after the microphone and camera have gone off');
    await quick.setAway(false);
    micOff();
    await going;
    assert.equal(quick.isAway, false, 'Back during the wait is back');
    assert.equal(awayButton.off, false, 'and the button is not left saying Back over it');
    assert.equal(patches.at(-1)?.away, false, 'and the last thing said on the live stream is Back');
    assert.equal(slow.isCameraEnabled, true, 'and the camera is not turned off after Back');
  } catch (err) {
    fail('public/space.js', `away must be said on the live stream, and the camera kept off while away: ${err.message}`);
  }
  {
    if (!/sayPresence\(\{ onCall: true, away: isAway, awayMessage: isAway \? awayMessage : '' \}\);/.test(fn('async function startCall('))) fail('public/space.js', 'startCall() must say on the call with away, for a join while away');
    if (!/sayPresence\(\{ onCall: false, away: false, awayMessage: '' \}\);/.test(fn('async function stopCall('))) fail('public/space.js', 'stopCall() ends away with the call, so it says off the call with away cleared');
    if (!/tiles\.set\(participant\.identity, tile\);\n\s*showAway\(participant\);/.test(fn('function tileFor('))) fail('public/space.js', 'tileFor() must show the away mark of someone already away (showAway) when it makes their tile');
    if (/awayAttributes|syncCallAttributes|attributes\?\.away/.test(spaceJs)) fail('public/space.js', 'no away attributes at the call service: away is the live stream\'s');
  }
  // The other end: someone on the call is marked away from the live stream as they join, and only from there.
  try {
    const chainAt = spaceJs.indexOf('call\n  .on(RoomEvent.TrackSubscribed');
    const chain = spaceJs.slice(chainAt, spaceJs.indexOf("\n\n// The page's own end of the call", chainAt));
    const handlers = {};
    const fakeCall = { on(name, h) { handlers[name] = h; return fakeCall; } };
    const overlays = new Map();
    const tilesMade = new Set();
    const stream = new Map([['bo', { key: 'bo', away: true, awayMessage: 'at the door' }]]);
    const updateAwayOverlay = (identity, on, message) => { if (tilesMade.has(identity)) overlays.set(identity, on ? `away${message ? `: ${message}` : ''}` : 'here'); };
    const showAway = new Function('updateAwayOverlay', 'isAway', 'awayMessage', 'livePerson', `${fn('function showAway(')}\nreturn showAway;`)(updateAwayOverlay, false, '', (key) => stream.get(key) || null);
    const stubs = {
      RoomEvent: new Proxy({}, { get: (_t, name) => name }),
      inCall: true,
      shownInCall: () => true,
      updateMuted: () => {}, updateCamera: () => {}, attachTrack: () => {}, detachTrack: () => {}, subscribeAll: () => {}, applyLayout: () => {},
      tileFor: (p) => { if (!tilesMade.has(p.identity)) { tilesMade.add(p.identity); showAway(p); } },
      removeParticipant: (p) => { tilesMade.delete(p.identity); overlays.delete(p.identity); }, leftAway: new Set(), sayLeftAway: () => {},
      showAway, updateAwayOverlay, paintChatConn: () => {}, setStatus: () => {},
      decoder: { decode: (payload) => payload },
    };
    const names = Object.keys(stubs);
    new Function(...names, `const call = arguments[${names.length}];\n${chain};`)(...names.map((k) => stubs[k]), fakeCall);
    const fire = (name, ...args) => { assert.equal(typeof handlers[name], 'function', `a ${name} handler`); handlers[name](...args); };
    fire('ParticipantConnected', { identity: 'bo', isLocal: false });
    assert.equal(overlays.get('bo'), 'away: at the door', 'someone already away when they join shows away, with their message, from the live stream');
    fire('ParticipantConnected', { identity: 'cy', isLocal: false });
    assert.equal(overlays.get('cy'), 'here', 'someone the stream does not have away is not marked');
    assert.equal(handlers.ParticipantAttributesChanged, undefined, 'no call attributes are read');
    fire('ParticipantDisconnected', { identity: 'bo', isLocal: false });
    assert.equal(tilesMade.has('bo'), false, 'hanging up (gone from the call service) takes their tile');
  } catch (err) {
    fail('public/space.js', `a tile must show away from the live stream, for late joiners too: ${err.message}`);
  }
  // The live stream's word only (plan-realtime-optional-livekit.md, step 5): a guest's key there is their identity too.
  try {
    const marks = new Map();
    const stream = new Map([['bo', { key: 'bo', away: true, awayMessage: 'at the door' }], ['cy', { key: 'cy', away: false, awayMessage: '' }], ['guest-x', { key: 'guest-x', away: true, awayMessage: 'tea' }]]);
    const showAway = new Function('updateAwayOverlay', 'isAway', 'awayMessage', 'livePerson', `${fn('function showAway(')}\nreturn showAway;`)(
      (identity, on, message) => marks.set(identity, on ? `away${message ? `: ${message}` : ''}` : 'here'), false, '', (key) => stream.get(key) || null);
    showAway({ identity: 'bo', isLocal: false });
    showAway({ identity: 'cy', isLocal: false });
    showAway({ identity: 'guest-x', isLocal: false });
    showAway({ identity: 'nobody', isLocal: false });
    assert.equal(marks.get('bo'), 'away: at the door', 'away from the stream');
    assert.equal(marks.get('cy'), 'here', 'back on the stream');
    assert.equal(marks.get('guest-x'), 'away: tea', 'a guest by the id on their pass');
    assert.equal(marks.get('nobody'), 'here', 'someone the stream does not have is not marked');
  } catch (err) {
    fail('public/space.js', `a tile's away comes from the live stream (showAway, livePerson): ${err.message}`);
  }
  // The pop-out: every remote video attached there (now or later) is kept live, and the watch goes on popping back in.
  if ((attach.match(/prepend\(video\);\n\s*keepPoppedVideoLive\(track, video\);/g) || []).length !== 2) fail('public/space.js', 'attachTrack() must keep each video it adds (camera and screen) live in the pop-out (keepPoppedVideoLive(track, video) after the prepend)');
  const setUp = fn('function setUpPopoutWindow(');
  if (!/appendChild\(spaceBodyEl\);[\s\S]*keepPoppedVideosLive\(\);/.test(setUp)) fail('public/space.js', 'popping out must move the space body (the left nav, the status strip\'s row and the work area: the canvas and the side column, spaceBodyEl; plan-left-nav-layout.md, step 4) and keep the moved videos live (keepPoppedVideosLive())');
  if (!/pipWindow = null;\n\s*dropPoppedWatches\(\);/.test(setUp)) fail('public/space.js', 'popping back in must drop the pop-out watches (dropPoppedWatches())');
  try {
    const src = `${fn('function keepPoppedVideoLive(')}${fn('function dropPoppedWatches(')}`;
    // `callWindow`: the conference alone in a window of its own (canvas.builtinWindow), popped out from the column.
    const make = (pipWindow, callWindow = null) => new Function('pipWindow', 'document', 'canvas', `const poppedWatches = new Set();\n${src}\nreturn { keepPoppedVideoLive, dropPoppedWatches, poppedWatches };`)(pipWindow, mainDoc, { builtinWindow: (id) => (id === 'conference' ? callWindow : null) });
    const mainDoc = { name: 'main' };
    const popDoc = { name: 'pop-out', defaultView: { ResizeObserver: class { observe() {} disconnect() {} } } };
    const track = () => ({ isAdaptiveStream: true, infos: [], observeElementInfo(i) { this.infos.push(i); i.observe(); }, stopObservingElementInfo(i) { this.infos = this.infos.filter((x) => x !== i); } });
    const popped = make({});
    const t = track();
    const video = { ownerDocument: popDoc, clientWidth: 320, clientHeight: 180 };
    popped.keepPoppedVideoLive(t, video);
    popped.keepPoppedVideoLive(t, video);
    assert.equal(t.infos.length, 1, 'one watch for a video in the pop-out, however often asked');
    const [info] = t.infos;
    assert.ok(info.visible && info.pictureInPicture && info.element === video && info.width() === 320 && info.height() === 180, 'the watch says shown, in a window of its own, at its size there');
    const inMain = track();
    popped.keepPoppedVideoLive(inMain, { ownerDocument: mainDoc });
    assert.equal(inMain.infos.length, 0, 'no watch for a video still in the main window');
    const notPopped = track();
    make(null).keepPoppedVideoLive(notPopped, video);
    assert.equal(notPopped.infos.length, 0, 'no watch when nothing is popped out');
    const callOnly = track();
    make(null, {}).keepPoppedVideoLive(callOnly, video);
    assert.equal(callOnly.infos.length, 1, 'a video in the call\'s own window (popped out from the column) is kept live too');
    const local = { attach() {} };
    popped.keepPoppedVideoLive(local, video); // my own camera: a local track, nothing to keep
    popped.dropPoppedWatches();
    assert.equal(t.infos.length, 0, 'popping back in drops the watch');
    assert.equal(popped.poppedWatches.size, 0, 'and forgets it');
  } catch (err) {
    fail('public/space.js', `a remote video in the pop-out must be kept live for LiveKit's adaptive stream: ${err.message}`);
  }
}

// The way back from an aside: "Rejoin call" shows while I am in an aside that came from a space (its `origin`). The
// server tells everyone in the space on the live stream that an aside started (aside-started, asideNudge), those pulled
// into it too, and the page
// lists it at once, without its origin; a join that finds that entry before presence answers must still end up with
// presence's record (adoptPendingSpace), or Rejoin call never shows and Leave is the only way out.
{
  const spaceJs = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const fn = (name, end = '\n}\n') => {
    const at = spaceJs.indexOf(name);
    return at < 0 ? '' : spaceJs.slice(at, spaceJs.indexOf(end, at) + end.length);
  };
  try {
    const entryLine = spaceJs.match(/^const asideEntry = .*$/m)?.[0];
    const rejoin = spaceJs.match(/id: 'rejoin-call'.*?visible: (\(\) => .*?), onClick:/)?.[1];
    assert.ok(entryLine && rejoin, 'asideEntry and the rejoin-call tool\'s visible() are where this check looks');
    // join() takes what the page already lists, else a pending stand-in; page.join below does the same.
    assert.match(fn('async function join('), /const known = presenceSpaces\.find\(\(r\) => r\.id === spaceId\);\n\s*currentSpace = known \|\| \{ id: spaceId, name: spaceName, members: \[\], pending: true \};/, 'join() looks the space up as this check does');
    const nudge = fn('function asideNudge(');
    const noop = () => {};
    const stubs = {
      presenceUsers: new Map(), startedAsides: new Map(), loadPresence: noop, reconnectTo: noop, confirmDialog: noop, startRecallCountdown: noop,
      word: () => 'Aside', reconcileGhostTiles: noop,
      setTimeout: noop, spaceDisplayName: (r) => r.name, applyPermissions: noop, updateRecallButton: noop, updateCrumb: noop,
      phoneWidth: () => true, // the bar's Rejoin call shows where the bar is the phone's tab bar; wider, the top bar's aside-rejoin is the one
    };
    const names = Object.keys(stubs);
    const page = new Function(...names, `
      let presenceSpaces = [];
      let currentSpace = null;
      let spaceName = '';
      ${entryLine}
      const callElsewhere = () => false;
      ${fn('function endedWithoutMe(')}
      ${fn('function adoptPendingSpace(')}
      ${nudge}
      return {
        nudge: asideNudge,
        list: () => presenceSpaces,
        presence: (spaces) => { presenceSpaces = spaces.map(asideEntry); adoptPendingSpace(); },
        join: (id) => { currentSpace = presenceSpaces.find((r) => r.id === id) || { id, members: [], pending: true }; },
        rejoinShown: ${rejoin},
      };`)(...names.map((k) => stubs[k]));
    assert.ok(nudge, 'asideNudge() is where this check looks');
    page.nudge({ type: 'aside-started', spaceId: 'a1', members: ['me', 'ann'] });
    assert.ok(page.list().some((r) => r.id === 'a1' && r.isAside), 'aside-started lists the aside at once');
    page.join('a1'); // the pulled person's join, before presence has answered
    page.presence([{ id: 'a1', origin: 'hall', members: ['me', 'ann'], private: false }]);
    assert.equal(page.rejoinShown(), true, 'Rejoin call shows once presence has answered with where the aside came from');
  } catch (err) {
    fail('public/space.js', `in an aside, Rejoin call must show (the aside-started entry gives way to presence's record): ${err.message}`);
  }
}

// A Set or Map a canvas function reads (`x.has(`, `x.add(`, `x.delete(`) must be declared somewhere it can see: in the
// function, as a parameter, in createCanvas or the file, or imported. A deleted `const was = new Set(...)` in setSnapAll
// once left `was.has(...)` behind, and turning the canvas-level snap off threw a ReferenceError.
{
  const C = 'public/canvas.js';
  const src = fs.readFileSync(path.join(ROOT, C), 'utf8');
  const shared = new Set([...src.matchAll(/^(?: {2})?(?:export\s+)?(?:const|let|var|function)\s+(\w+)/gm)].map((m) => m[1]));
  for (const m of src.matchAll(/^import\s*\{([^}]*)\}/gm)) for (const n of m[1].split(',')) shared.add(n.trim().split(/\s+as\s+/).pop());
  const starts = [...src.matchAll(/^ {2}function (\w+)\(([^)]*)\)\s*\{/gm)];
  for (const [i, s] of starts.entries()) {
    const body = src.slice(s.index, starts[i + 1]?.index ?? src.length);
    const local = new Set([...body.matchAll(/\b(?:const|let|var)\s+(\w+)/g)].map((m) => m[1]));
    for (const m of body.matchAll(/\b(?:const|let|var)\s*[[{]([^\]}=]*)/g)) for (const n of m[1].split(',')) local.add(n.trim().split(/[:\s=]/).pop());
    for (const m of body.matchAll(/(?:\(|\b)(\w+)\s*\)?\s*=>/g)) local.add(m[1]);
    for (const m of body.matchAll(/\(([^()]*)\)\s*=>/g)) for (const n of m[1].split(',')) local.add(n.trim().split(/[\s=]/)[0]);
    for (const n of s[2].split(',')) local.add(n.trim().split(/[\s=]/)[0].replace(/[{}]/g, ''));
    for (const m of body.matchAll(/(?<![.\w])([a-z]\w*)\.(has|add|delete)\(/g)) {
      if (!local.has(m[1]) && !shared.has(m[1])) fail(C, `${s[1]}() reads ${m[1]}.${m[2]}() but nothing it can see declares ${m[1]}`);
    }
  }
}

// The column's splitters (plan-one-bar.md step 6, Thomas's feedback): the column's inner edge resizes it between
// 220px and the whole work area (Thomas, 2026-10-14: the chat may take all of it; the work area is the window less the
// left nav beside it, plan-left-nav-layout.md step 4), reusing the chat's width preference; on
// the call a second splitter sets the strip's
// height. Both are separators with a vertical or horizontal orientation and a value; the keyboard moves by 16px, Shift
// by 64px, Home and End to the ends, Shift+Enter back to the default, and any other key is left alone (never trapped).
{
  const F = 'public/space.js';
  const spaceJs = fs.readFileSync(path.join(ROOT, F), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'public/space.html'), 'utf8');
  for (const [id, orient, name] of [['side-column-splitter', 'vertical', 'Resize the chat column'], ['side-column-strip-splitter', 'horizontal', 'Resize the call'], ['side-column-call-splitter', 'vertical', 'Resize the call beside the chat'], ['side-column-chat-splitter', 'horizontal', 'Resize the chat'], ['side-column-work-splitter', 'vertical', 'Resize the call in the workspace']]) {
    const at = html.indexOf(`id="${id}"`);
    const tag = at < 0 ? '' : html.slice(html.lastIndexOf('<', at), html.indexOf('>', at) + 1);
    if (!tag) fail('public/space.html', `the column needs its splitter #${id}`);
    else if (!tag.includes('role="separator"') || !tag.includes(`aria-orientation="${orient}"`) || !tag.includes('tabindex="0"') || !tag.includes(`aria-label="${name}"`)) fail('public/space.html', `#${id} is a focusable ${orient} separator named "${name}"`);
  }
  const start = spaceJs.indexOf('const COLUMN_MIN = 220;');
  const src = start < 0 ? '' : spaceJs.slice(start, spaceJs.indexOf('const columnWin = ', start));
  if (!/function clampColumnWidth\(/.test(src) || !/function clampStripHeight\(/.test(src) || !/function splitterKey\(/.test(src)) fail(F, 'the column\'s splitters need clampColumnWidth(), clampStripHeight() and splitterKey() after COLUMN_MIN');
  else {
    const { clampColumnWidth, clampStripHeight, splitterKey, stripHeightFor, callPlaceFor, clampCallSide, conferenceChatWidth, callPlaceIn, placement, columnEdgeFlipped } = new Function(`${src}\nconst fn = (f) => (typeof f === 'function' ? f : null);\nreturn { columnEdgeFlipped: typeof columnEdgeFlipped === 'function' ? columnEdgeFlipped : null, clampColumnWidth, clampStripHeight, splitterKey, stripHeightFor: typeof stripHeightFor === 'function' ? stripHeightFor : null, callPlaceFor: typeof callPlaceFor === 'function' ? callPlaceFor : null, clampCallSide: typeof clampCallSide === 'function' ? clampCallSide : null, conferenceChatWidth: typeof conferenceChatWidth === 'function' ? conferenceChatWidth : null, callPlaceIn: typeof callPlaceIn === 'function' ? callPlaceIn : null,
      placement: { conferencePlaceFor: typeof conferencePlaceFor === 'function' ? conferencePlaceFor : null, conferenceChatHeight: typeof conferenceChatHeight === 'function' ? conferenceChatHeight : null, readColumnPref: typeof readColumnPref === 'function' ? readColumnPref : null, callPositionsOffered: typeof callPositionsOffered === 'function' ? callPositionsOffered : null, callFillsArea: typeof callFillsArea === 'function' ? callFillsArea : null, callWorkWidth: typeof callWorkWidth === 'function' ? callWorkWidth : null, workChatWidth: typeof workChatWidth === 'function' ? workChatWidth : null, CALL_WORK_MIN: typeof CALL_WORK_MIN === 'number' ? CALL_WORK_MIN : null } };`)();
    if (!stripHeightFor) fail(F, 'the call area needs stripHeightFor() after COLUMN_MIN (the chat keeps its share)');
    // No "Hide the video" (Thomas, 2026-10-14): the tiles always show, scaled to the height they get; nothing decides
    // a slim call by the window's height any more.
    if (/callTilesShown|SHORT_WINDOW/.test(spaceJs)) fail(F, 'no callTilesShown() or SHORT_WINDOW: the tiles always show in the column, a short window included');
    if (!callPlaceFor || !clampCallSide) fail(F, 'Call position Left needs callPlaceFor() and clampCallSide() after COLUMN_MIN');
    const cases = [
      ['a width inside the range holds', clampColumnWidth(320, 1280), 320],
      ['the least width is 220px', clampColumnWidth(10, 1280), 220],
      ['a width past half the window holds (the chat may take all of it)', clampColumnWidth(900, 1280), 900],
      ['the most is the whole window', clampColumnWidth(1500, 1280), 1280],
      ['the whole window, exactly', clampColumnWidth(1280, 1280), 1280],
      ['a window narrower than the least still gives the least', clampColumnWidth(300, 200), 220],
      ['a width that is not a number gives the least', clampColumnWidth(undefined, 1280), 220],
      ['the strip\'s least height is 100px', clampStripHeight(10, 800), 100],
      // The video never squeezes the chat (Thomas, 2026-10-14): the call area (tiles + its toolbar and row, `chrome`)
      // is at most 55% of the column, so the chat keeps 45% or more; untouched, the call area is at most 40%.
      ['the strip takes at most 55% of the column', clampStripHeight(700, 800), 440],
      ['the strip\'s height inside the range holds', clampStripHeight(168, 800), 168],
      ['the call\'s toolbar and row count against the 55%', clampStripHeight(700, 800, 120), 320],
      ['a column too short still gives the least', clampStripHeight(300, 200, 120), 100],
    ];
    if (stripHeightFor) cases.push(
      ['the default height holds in a tall column', stripHeightFor(168, 1000, 110), 168],
      ['the default height is held to 40% of the column with its toolbar and row', stripHeightFor(168, 556, 112), 110],
      ['a height the person chose holds up to 55%', stripHeightFor(250, 676, 112), 250],
      ['a height the person chose stops at 55%', stripHeightFor(600, 676, 112), 260],
      ['a short window (600px): the default tiles held to the least, never hidden', stripHeightFor(168, 520, 162), 100],
    );
    // Call position Left (Thomas, 2026-10-14): the call beside the chat in a column at least 560px wide; narrower, it
    // shows at the top, the choice kept (the caller keeps prefs.callPosition). The call's width there is at least 240px
    // and leaves the chat its least (220px).
    if (callPlaceFor && clampCallSide) cases.push(
      ['Top stays top', callPlaceFor('top', 900), 'top'],
      ['Bottom stays bottom at any width', callPlaceFor('bottom', 300), 'bottom'],
      ['Left in a 560px column', callPlaceFor('left', 560), 'left'],
      ['Left in a 559px column falls back to the top', callPlaceFor('left', 559), 'top'],
      ['Left at the default 320px column falls back to the top', callPlaceFor('left', 320), 'top'],
      ['an unknown position is the top', callPlaceFor('middle', 900), 'top'],
      ['no position is the top', callPlaceFor(undefined, 900), 'top'],
      ['the call beside the chat: a width inside the range holds', clampCallSide(320, 720), 320],
      ['the call beside the chat: at least 240px', clampCallSide(100, 720), 240],
      ['the call beside the chat leaves the chat 220px', clampCallSide(700, 720), 500],
      ['the call beside the chat in the narrowest Left column', clampCallSide(400, 560), 340],
    );
    // The Conference layout (plan-workspaces.md, step 4; decision 12): the chat keeps the width it has, the call takes all
    // the rest, and there is no percentage. The chat gives way only to leave the call its least (240px), never below its
    // own (220px). The call's place is 'conference' only there: always in an aside, and the column's places are unchanged.
    if (!conferenceChatWidth || !callPlaceIn) fail(F, 'the Conference layout needs conferenceChatWidth() and callPlaceIn() after COLUMN_MIN');
    else {
      const fills = placement.callFillsArea || (() => null); // space.js's own rule (decision 32)
      if (!placement.callFillsArea) fail(F, 'the large Start call\'s rule is callFillsArea(place), after COLUMN_MIN');
      const col = { collapsed: false, position: 'top', columnWidth: 320 };
      cases.push(
        ['Conference: the chat keeps its 320px on a 1280px page', conferenceChatWidth(320, 1280), 320],
        ['Conference: the call takes the rest (960px of 1280px)', 1280 - conferenceChatWidth(320, 1280), 960],
        ['Conference: a wide chat keeps its width (700px of 1280px), no percentage', conferenceChatWidth(700, 1280), 700],
        ['Conference: a chat as wide as the page leaves the call 240px', conferenceChatWidth(1280, 1280), 1040],
        ['Conference: the chat keeps its width at 900px', conferenceChatWidth(320, 900), 320],
        ['Conference: the chat keeps its width at 641px', conferenceChatWidth(320, 641), 320],
        ['Conference: a wide chat at 641px leaves the call 240px', conferenceChatWidth(600, 641), 401],
        ['Conference: the chat is never under 220px', conferenceChatWidth(100, 1280), 220],
        ['Conference: the chat is never under 220px on a page too narrow for both', conferenceChatWidth(320, 400), 220],
        ['the call\'s place on the Conference layout', callPlaceIn({ ...col, conference: true }), 'conference'],
        ['the Conference layout whatever the position chosen for the column', callPlaceIn({ ...col, conference: true, position: 'bottom', columnWidth: 900 }), 'conference'],
        ['the Conference layout with the column folded', callPlaceIn({ ...col, conference: true, collapsed: true }), 'conference'],
        ['an aside is always the Conference layout (conferenceShown), wherever the call sits beside the work', callPlaceIn({ ...col, conference: true, position: 'left', columnWidth: 900 }), 'conference'],
        ['the Workspace: Top', callPlaceIn({ ...col, conference: false }), 'top'],
        ['the Workspace: Bottom', callPlaceIn({ ...col, conference: false, position: 'bottom' }), 'bottom'],
        ['the Workspace: Left in a wide column', callPlaceIn({ ...col, conference: false, position: 'left', columnWidth: 600 }), 'left'],
        ['the Workspace: Left in a narrow column falls back to the top', callPlaceIn({ ...col, conference: false, position: 'left' }), 'top'],
        ['the Workspace: a folded column, Left chosen, is the top', callPlaceIn({ ...col, conference: false, collapsed: true, position: 'left', columnWidth: 900 }), 'top'],
        ['the Workspace: a folded column, Bottom chosen, is the bottom', callPlaceIn({ ...col, conference: false, collapsed: true, position: 'bottom' }), 'bottom'],
        ['the call fills an area of its own on the Conference layout', fills(callPlaceIn({ ...col, conference: true })), true],
        ['the call does not fill an area of its own at the top of the column', fills(callPlaceIn({ ...col, conference: false })), false],
        ['nor at the bottom', fills(callPlaceIn({ ...col, conference: false, position: 'bottom' })), false],
        ['nor left of the chat', fills(callPlaceIn({ ...col, conference: false, position: 'left', columnWidth: 600 })), false],
      );
    }
    // Call position on the Conference layout (plan-workspaces.md, step 5): its own choice, kept per space apart from the
    // one beside the work. Beside the chat is the default; Call only folds the chat away and keeps the position under it.
    // Above and below, the chat keeps a height of its own (no percentage): the call has the rest, never under 240px, and
    // the chat never under 260px. What is stored is made whole on reading, so nothing unknown ever reaches the page.
    {
      const { conferencePlaceFor, conferenceChatHeight, readColumnPref, callPositionsOffered, callFillsArea } = placement;
      if (!conferencePlaceFor || !conferenceChatHeight || !readColumnPref || !callPositionsOffered || !callFillsArea) fail(F, 'Call position needs conferencePlaceFor(), conferenceChatHeight(), readColumnPref(), callPositionsOffered() and callFillsArea() after COLUMN_MIN');
      else {
        const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
        const none = readColumnPref(null);
        cases.push(
          ['Conference: with nothing chosen the call is beside the chat', conferencePlaceFor({}), 'beside'],
          ['Conference: no argument is beside the chat', conferencePlaceFor(), 'beside'],
          ['Conference: Right of the chat', conferencePlaceFor({ position: 'right' }), 'right'],
          ['Conference: the column\'s Left is not one of its own: beside the chat', conferencePlaceFor({ position: 'left' }), 'beside'],
          ['Conference: Above the chat', conferencePlaceFor({ position: 'above' }), 'above'],
          ['Conference: Below the chat', conferencePlaceFor({ position: 'below' }), 'below'],
          ['Conference: a column position (Top) is not one of its own: beside the chat', conferencePlaceFor({ position: 'top' }), 'beside'],
          ['Conference: an unknown position is beside the chat', conferencePlaceFor({ position: 'middle' }), 'beside'],
          ['Conference: Call only, whatever the position under it', conferencePlaceFor({ position: 'above', callOnly: true }), 'only'],
          ['Conference: Call only off gives the position back', conferencePlaceFor({ position: 'above', callOnly: false }), 'above'],
          ['Conference, above or below: the chat keeps its 360px on an 800px page', conferenceChatHeight(360, 800), 360],
          ['Conference, above or below: the call has the rest (440px of 800px)', 800 - conferenceChatHeight(360, 800), 440],
          ['Conference, above or below: a chat height the person set holds (300px), no percentage', conferenceChatHeight(300, 800), 300],
          ['Conference, above or below: a tall chat leaves the call 240px', conferenceChatHeight(900, 700), 460],
          ['Conference, above or below: the chat is never under 260px', conferenceChatHeight(50, 700), 260],
          ['Conference, above or below: the chat is never under 260px on a page too short for both', conferenceChatHeight(360, 300), 260],
          ['Conference, above or below: no height stored is the least', conferenceChatHeight(undefined, 700), 260],
          ['the large Start call: on the Conference layout', callFillsArea('conference'), true],
          ['the large Start call: In the workspace', callFillsArea('workspace'), true],
          ...['top', 'bottom', 'left', 'right', 'float', 'window', '', undefined].map((p) => [`the large Start call: never at "${p}"`, callFillsArea(p), false]),
          ['a space with nothing stored: the column open, the call at the top, not floating, Conference beside the chat', same(none, { collapsed: false, callPosition: 'top', callFloat: false, conferencePosition: 'beside', conferenceCallOnly: false }), true],
          ['what is stored is read back whole', same(readColumnPref({ collapsed: true, callPosition: 'bottom', callFloat: true, conferencePosition: 'below', conferenceCallOnly: true }), { collapsed: true, callPosition: 'bottom', callFloat: true, conferencePosition: 'below', conferenceCallOnly: true }), true],
          ['the record from before (only the fold) keeps the fold and gets the defaults', same(readColumnPref({ collapsed: true }), { ...none, collapsed: true }), true],
          ['an unknown position stored is the top', readColumnPref({ callPosition: 'sideways' }).callPosition, 'top'],
          ['a Conference position is not a column position', readColumnPref({ callPosition: 'above' }).callPosition, 'top'],
          ['a column position is not a Conference position', readColumnPref({ conferencePosition: 'bottom' }).conferencePosition, 'beside'],
          ['Call only is not stored as a position', readColumnPref({ conferencePosition: 'only' }).conferencePosition, 'beside'],
          ['Right of the chat is kept on the Conference layout', readColumnPref({ conferencePosition: 'right' }).conferencePosition, 'right'],
          ['something that is not a record reads as the defaults', same(readColumnPref('left'), none), true],
          ['unknown keys are dropped', Object.keys(readColumnPref({ callPosition: 'left', extra: 1 })).sort().join(','), 'callFloat,callPosition,collapsed,conferenceCallOnly,conferencePosition'],
          ['the Conference layout offers its five and the call\'s own window; nothing floats there', callPositionsOffered({ conference: true, column: true }).join(','), 'beside,right,above,below,only,window'],
          ['a phone (no column) is offered only the call\'s own window', callPositionsOffered({ conference: false, column: false }).join(','), 'window'],
          ['a phone is never offered a Conference position', callPositionsOffered({}).join(','), 'window'],
        );
        // Step 9, the two new positions (decision 17). Right of the chat follows the Left rule: beside the chat in a column
        // at least 560px wide, else the top, the choice kept. In the workspace puts the same call area in the canvas's area:
        // never in an aside or on a phone (decision 29), not while the call is away from the column (floating, its own
        // window: the column keeps its slim strip), and never instead of the Conference layout. Folding the column folds
        // the chat alone there. The large Start call shows only where the call fills an area of its own (decision 32).
        const { callWorkWidth, workChatWidth, CALL_WORK_MIN } = placement;
        const col = { conference: false, collapsed: false, position: 'top', columnWidth: 320 };
        const offered = callPositionsOffered({ conference: false, column: true });
        if (!callWorkWidth || !workChatWidth || CALL_WORK_MIN !== 780) fail(F, 'In the workspace needs callWorkWidth(), workChatWidth() and CALL_WORK_MIN (780: the chat\'s, the call\'s and the canvas\'s least) after COLUMN_MIN');
        else cases.push(
          ['In the workspace: the chat keeps its 320px on a 1280px page', workChatWidth(320, 1280), 320],
          ['In the workspace: a wide chat leaves the call 240px and the canvas 320px', workChatWidth(1200, 1280), 720],
          ['In the workspace: at 800px the chat gives way so the call and the canvas keep their least', workChatWidth(320, 800), 240],
          ['In the workspace: the chat is never under 220px', workChatWidth(100, 1280), 220],
          ['In the workspace at its least width (780px): 220px, 240px and 320px', [workChatWidth(320, 780), callWorkWidth(400, 780, workChatWidth(320, 780)), 780 - workChatWidth(320, 780) - callWorkWidth(400, 780, workChatWidth(320, 780))].join(','), '220,240,320'],
          ['In the workspace at 900px: the chat 320px, the call 260px, the canvas 320px', [workChatWidth(320, 900), callWorkWidth(400, 900, workChatWidth(320, 900)), 900 - workChatWidth(320, 900) - callWorkWidth(400, 900, workChatWidth(320, 900))].join(','), '320,260,320'],
          ['In the workspace at 1280px: the chat 320px, the call 400px, the canvas 560px', [workChatWidth(320, 1280), callWorkWidth(400, 1280, 320), 1280 - 320 - callWorkWidth(400, 1280, 320)].join(','), '320,400,560'],
          ['In the workspace in a 780px work area', callPlaceIn({ ...col, position: 'workspace', workWidth: 780 }), 'workspace'],
          ['In the workspace in a 779px work area falls back to the top, the choice kept', callPlaceIn({ ...col, position: 'workspace', workWidth: 779 }), 'top'],
          ['In the workspace at 641px falls back to the top', callPlaceIn({ ...col, position: 'workspace', workWidth: 641 }), 'top'],
          ['In the workspace at 900px', callPlaceIn({ ...col, position: 'workspace', workWidth: 900 }), 'workspace'],
          ['a narrow work area does not move the call out of the Conference layout', callPlaceIn({ ...col, position: 'workspace', conference: true, workWidth: 641 }), 'conference'],
          ['a narrow work area leaves the column\'s places alone', callPlaceIn({ ...col, position: 'bottom', workWidth: 641 }), 'bottom'],
          ['In the workspace: the call keeps its 400px beside docked modules on a 1280px page', callWorkWidth(400, 1280, 320), 400],
          ['In the workspace: a wide call leaves the docked modules 320px', callWorkWidth(900, 1280, 320), 640],
          ['In the workspace: the call is never under 240px', callWorkWidth(100, 1280, 320), 240],
          ['In the workspace: at 900px the call gives way to the modules, down to 260px', callWorkWidth(400, 900, 320), 260],
          ['In the workspace: the call is never under 240px, whatever is left', callWorkWidth(400, 641, 320), 240],
          ['In the workspace: beside the rail (the chat folded) the call may be wider', callWorkWidth(1000, 1280, 44), 916],
        );
        cases.push(
          ['Right in a 560px column', callPlaceFor('right', 560), 'right'],
          ['Right in a 559px column falls back to the top', callPlaceFor('right', 559), 'top'],
          ['Right at the default 320px column falls back to the top', callPlaceFor('right', 320), 'top'],
          ['In the workspace is not a place in the column', callPlaceFor('workspace', 900), 'top'],
          ['beside the work: Right in a wide column', callPlaceIn({ ...col, position: 'right', columnWidth: 600 }), 'right'],
          ['beside the work: Right in a narrow column falls back to the top', callPlaceIn({ ...col, position: 'right' }), 'top'],
          ['beside the work: a folded column, Right chosen, is the top', callPlaceIn({ ...col, position: 'right', columnWidth: 900, collapsed: true }), 'top'],
          ['beside the work: In the workspace', callPlaceIn({ ...col, position: 'workspace' }), 'workspace'],
          ['In the workspace whatever the column\'s width', callPlaceIn({ ...col, position: 'workspace', columnWidth: 220 }), 'workspace'],
          ['In the workspace with the column folded: the chat folds, the call stays', callPlaceIn({ ...col, position: 'workspace', collapsed: true }), 'workspace'],
          ['In the workspace on the Conference layout is the page itself', callPlaceIn({ ...col, position: 'workspace', conference: true }), 'conference'],
          ['In the workspace on a phone: the top (there is no workspace to put it in)', callPlaceIn({ ...col, position: 'workspace', phone: true }), 'top'],
          ['In the workspace while the call floats or has its own window: the column keeps its strip at the top', callPlaceIn({ ...col, position: 'workspace', away: true }), 'top'],
          ['Top while the call is away is still the top', callPlaceIn({ ...col, away: true }), 'top'],
          ['In the workspace where no call may be joined (no call area): nothing is put in the workspace', callPlaceIn({ ...col, position: 'workspace', area: false }), 'top'],
          ['the call fills an area of its own In the workspace', callFillsArea(callPlaceIn({ ...col, position: 'workspace' })), true],
          ['not right of the chat', callFillsArea(callPlaceIn({ ...col, position: 'right', columnWidth: 600 })), false],
          ['not In the workspace on a phone', callFillsArea(callPlaceIn({ ...col, position: 'workspace', phone: true })), false],
          ['not In the workspace while the call is in its own window', callFillsArea(callPlaceIn({ ...col, position: 'workspace', away: true })), false],
          ['beside the work Call position offers the column\'s four, floating, In the workspace and the window', offered.join(','), 'top,bottom,left,right,float,workspace,window'],
          ['a phone is never offered Right of the chat', callPositionsOffered({ conference: false, column: false }).includes('right'), false],
          ['a phone is never offered In the workspace', callPositionsOffered({ conference: false, column: false }).includes('workspace'), false],
          ['the Conference layout does not offer In the workspace (it is the page itself there)', callPositionsOffered({ conference: true, column: true }).includes('workspace'), false],
          ['the Conference layout does not offer Floating window', callPositionsOffered({ conference: true, column: true }).includes('float'), false],
          ['Right of the chat is kept for the space', readColumnPref({ callPosition: 'right' }).callPosition, 'right'],
          ['In the workspace is kept for the space', readColumnPref({ callPosition: 'workspace' }).callPosition, 'workspace'],
        );
      }
    }
    const lim = { min: 220, max: 640, def: 320, grow: 'ArrowRight', shrink: 'ArrowLeft' };
    cases.push(
      ['Right widens by 16', splitterKey({ key: 'ArrowRight', shift: false }, 320, lim), 336],
      ['Left narrows by 16', splitterKey({ key: 'ArrowLeft', shift: false }, 320, lim), 304],
      ['Shift+Right widens by 64', splitterKey({ key: 'ArrowRight', shift: true }, 320, lim), 384],
      ['Shift+Left narrows by 64', splitterKey({ key: 'ArrowLeft', shift: true }, 320, lim), 256],
      ['Left at the least stays', splitterKey({ key: 'ArrowLeft', shift: true }, 230, lim), 220],
      ['Right at the most stays', splitterKey({ key: 'ArrowRight', shift: false }, 636, lim), 640],
      ['Home is the least', splitterKey({ key: 'Home', shift: false }, 320, lim), 220],
      ['End is the most', splitterKey({ key: 'End', shift: false }, 320, lim), 640],
      ['Shift+Enter is the default', splitterKey({ key: 'Enter', shift: true }, 500, lim), 320],
      ['Enter alone is not the splitter\'s', splitterKey({ key: 'Enter', shift: false }, 500, lim), null],
      ['Tab is not the splitter\'s (focus moves on)', splitterKey({ key: 'Tab', shift: false }, 320, lim), null],
      ['Up is not the vertical splitter\'s', splitterKey({ key: 'ArrowUp', shift: false }, 320, lim), null],
      ['Down grows the strip', splitterKey({ key: 'ArrowDown', shift: false }, 168, { min: 100, max: 480, def: 168, grow: 'ArrowDown', shrink: 'ArrowUp' }), 184],
    );
    // The chat on the right (plan-left-nav-layout.md, decision 3 and step 1): the column's edge is its left one, so a drag
    // to the left (and the Left key) widens it; on the Conference layout too, beside the call (the call on its left),
    // unless the call is right of it (the chat on the page's left, its edge on its right, unturned).
    if (!columnEdgeFlipped) fail(F, 'the column\'s edge needs columnEdgeFlipped() after COLUMN_MIN (which way its drag grows the chat)');
    else {
      const cls = (...names) => ({ contains: (n) => names.includes(n) });
      cases.push(
        ['beside the canvas the column\'s edge grows leftwards', columnEdgeFlipped(cls()), true],
        ['folded or with the call at the bottom, still leftwards', columnEdgeFlipped(cls('collapsed', 'call-bottom')), true],
        ['In the workspace the chat\'s edge grows leftwards', columnEdgeFlipped(cls('call-work')), true],
        ['on the Conference layout, beside the chat (the chat on the right), it grows leftwards', columnEdgeFlipped(cls('call-page')), true],
        ['on the Conference layout, right of the chat (the chat on the left), it grows rightwards', columnEdgeFlipped(cls('call-page', 'conf-right')), false],
        ['on the Conference layout, above or below the chat, its edge is the default one', columnEdgeFlipped(cls('call-page', 'conf-above')), true],
      );
    }
    for (const [label, got, want] of cases) if (got !== want) fail(F, `${label}: got ${got}, wanted ${want}`);
  }
  if (!/wireSplitter\(columnEl\.querySelector\('#side-column-splitter'\), \{ which: 'width'/.test(spaceJs)) fail(F, 'the column\'s edge is wired as a splitter setting the width');
  if (!/wireSplitter\(columnEl\.querySelector\('#side-column-work-splitter'\), \{ which: 'work', axis: 'x', def: DEFAULT_PREFS\.callWorkWidth, min: CALL_SIDE_MIN, max: callWorkMax,/.test(spaceJs) || !/else if \(which === 'work'\) prefs\.callWorkWidth = callWorkWidth\(/.test(spaceJs)) fail(F, 'In the workspace the call\'s edge is a splitter setting its width there (prefs.callWorkWidth)');
  if (!/wireSplitter\(columnEl\.querySelector\('#side-column-chat-splitter'\), \{ which: 'chatH', axis: 'y', def: DEFAULT_PREFS\.conferenceChatHeight, min: CHAT_STACK_MIN, max: conferenceChatMaxHeight,/.test(spaceJs) || !/else if \(which === 'chatH'\) prefs\.conferenceChatHeight = conferenceChatHeight\(value, columnHeight\(\)\);/.test(spaceJs)) fail(F, 'on the Conference layout, above and below, the line between the call and the chat is a splitter setting the chat\'s height (prefs.conferenceChatHeight)');
  if (!/if \(which === 'width'\) prefs\.chatWidth = chatWidthFor\(value\);/.test(spaceJs) || !/function chatWidthFor\(want\) \{\n  const place = callPlaceNow\(\);\n  if \(place === 'conference'\) return conferenceChatWidth\(want, conferencePageWidth\(\)\);\n  if \(place === 'workspace'\) return workChatWidth\(want, conferencePageWidth\(\)\);\n  return clampColumnWidth\(want, columnBound\(\)\);\n\}/.test(spaceJs) || !/const columnBound = \(\) => conferencePageWidth\(\);/.test(spaceJs)) fail(F, 'the column\'s width is the chat\'s width preference (prefs.chatWidth), so a width set before the column holds, held to the work area (beside the left nav, plan-left-nav-layout.md step 4)');
  // The cap is the whole work area (COLUMN_MAX_SHARE 1), the splitter's aria-valuemax says so, and the canvas gives way to
  // nothing rather than pushing the page wider; the column's edge stays inside the work area at its widest.
  if (!/const COLUMN_MAX_SHARE = 1;/.test(spaceJs)) fail(F, 'the column may take the whole window (COLUMN_MAX_SHARE = 1)');
  if (!/v\.setAttribute\('aria-valuemax', String\(Math\.max\(COLUMN_MIN, columnMaxWidth\(\)\)\)\);/.test(spaceJs)) fail(F, 'the column\'s edge says its most (aria-valuemax, the window\'s width)');
  if (!/\.work > \.canvas \{\s*min-width: 0;/.test(css)) fail('public/style.css', 'the canvas gives way to nothing beside a column as wide as the window (.work > .canvas { min-width: 0 })');
  if (!/columnEl\.classList\.toggle\('full', !callFillsNow\(\) && w >= columnBound\(\) - 8\)/.test(spaceJs) || !/\.side-column\.full \.side-column-splitter-v \{\s*left: 0;/.test(css)) fail(F, 'at the whole window the column\'s edge stays inside it, to drag back (.side-column.full)');
  // Left: the line between the call and the chat is a splitter of its own, remembered per person (prefs.callSideWidth).
  if (!/wireSplitter\(columnEl\.querySelector\('#side-column-call-splitter'\), \{ which: 'side', axis: 'x', def: DEFAULT_PREFS\.callSideWidth, min: CALL_SIDE_MIN, max: callSideMax,/.test(spaceJs)) fail(F, 'the call\'s line beside the chat is wired as a splitter (which: \'side\')');
  if (!/else if \(which === 'side'\) prefs\.callSideWidth = clampCallSide\(value, columnWidthNow\(\)\);/.test(spaceJs)) fail(F, 'the call\'s width beside the chat is remembered (prefs.callSideWidth), held to the column');
  if (!/\n  callSideWidth: 320,/.test(spaceJs)) fail(F, 'the call beside the chat is 320px wide by default (DEFAULT_PREFS.callSideWidth)');
  if (!/\.side-column\.call-left \{\s*display: grid;\s*grid-template-columns: var\(--side-column-call-w, 320px\) minmax\(0, 1fr\);/.test(css)) fail('public/style.css', 'Left: the call and the chat side by side (.side-column.call-left, a grid of two columns)');
  if (!/^\.side-column\.call-left > \.side-column-chat \{\s*grid-area: chat;/m.test(css)) fail('public/style.css', 'Left: the chat on the right, the column\'s full height');
  if (!/--side-column-w: 320px;/.test(css) || !/grid-template-rows: minmax\(0, var\(--side-column-strip-h, 168px\)\) auto;/.test(css)) fail('public/style.css', 'the column\'s width and the height of the strip\'s tiles (the toolbar under them, the tiles giving way first) come from --side-column-w and --side-column-strip-h');
  // The chat's guaranteed share: the strip gives way (it shrinks), the chat never under 45% of the column.
  if (!/^\.side-column-chat \{\s*min-height: 45%;/m.test(css)) fail('public/style.css', 'the chat keeps at least 45% of the column (.side-column-chat { min-height: 45% })');
  if (!/\.side-column-strip \{\s*flex: 0 1 auto;[^}]*min-height: 0;/.test(css)) fail('public/style.css', 'the call\'s strip gives way before the chat (flex: 0 1 auto; min-height: 0)');
  if (!/else prefs\.stripHeight = clampStripHeight\(value, columnHeight\(\), callChrome\(\)\)/.test(spaceJs)) fail(F, 'a dragged call height is held to the call area\'s share, its toolbar and row counted (clampStripHeight with callChrome())');
  if (!/\.side-column-splitter:hover,\s*\.side-column-splitter:focus-visible,\s*\.side-column-splitter\.dragging \{\s*background: color-mix\(in srgb, var\(--accent\)/.test(css)) fail('public/style.css', 'a splitter shows the accent on hover, focus and while dragged');
  if (!/\.side-column-splitter-v \{[^}]*width: 8px;/.test(css) || !/@media \(pointer: coarse\) \{\s*\.side-column-splitter-v \{[^}]*width: 14px;/.test(css)) fail('public/style.css', 'the splitter\'s hit area is 8px, 14px for a finger');
  // The chat on the right (plan-left-nav-layout.md, step 1): the column's border, its edge and its handle on its left;
  // the shared .side-column-splitter-v keeps its edge on its right.
  if (!/\n\.side-column \{\s*--side-column-w: 320px;[^}]*border-left: 1px solid var\(--border\);/.test(css) || /\n\.side-column \{\s*--side-column-w: 320px;[^}]*border-right/.test(css)) fail('public/style.css', 'the column\'s border is on its left, beside the canvas');
  if (!/\n\.side-column > \.side-column-splitter-v \{\s*right: auto;\s*left: -4px;/.test(css) || !/\n  \.side-column > \.side-column-splitter-v \{\s*right: auto;\s*left: -7px;/.test(css)) fail('public/style.css', 'the column\'s edge is on its left (8px, 14px for a finger)');
  if (!/\n\.side-column-splitter-v \{[^}]*right: -4px;/.test(css)) fail('public/style.css', 'the shared splitter keeps its edge on its right (.side-column-splitter-v)');
  if (!/\n\.side-column-toggle \{\s*position: absolute;\s*top: 4px;\s*left: 4px;/.test(css)) fail('public/style.css', 'the column\'s handle sits at its top left');
  if (!/fa-angles-\$\{on \? 'left' : 'right'\}/.test(spaceJs)) fail(F, 'the handle points to the right edge while open and to the left while folded (fa-angles-right, fa-angles-left)');
}

// Home is one column (plan-home-vision.md, decision 8; the chat and the Modules left Home): Today, then the space cards and the
// ghost card (the second layout pass, Thomas 2026-12-18: the projects come straight after the week), then Who's around, centred. No chat column, no Modules column, no tiles; the one #chat never moves to Home.
{
  const F = 'public/space.js';
  const spaceJs = fs.readFileSync(path.join(ROOT, F), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'public/space.html'), 'utf8');
  const H = 'public/space.html';
  const home = html.slice(html.indexOf('<div class="home" id="home">'), html.indexOf('<!-- A guest link'));
  if (!home) fail(H, 'Home needs its column in <div class="home" id="home">');
  const order = ['class="home-main"', 'id="today"', 'id="space-list-title"', 'id="spaces"', 'id="home-add-space"', 'id="home-gap"', 'id="whos-around"', 'id="join-error"'];
  const at = order.map((a) => home.indexOf(a));
  if (at.some((i) => i < 0)) fail(H, `Home keeps every id: missing ${order.filter((_, i) => at[i] < 0).join(', ')}`);
  else if (at.some((i, n) => n && i < at[n - 1])) fail(H, 'Home reads Today, the heading row, the cards and the ghost card, the "Hours and invoices" line, then Who\'s around');
  for (const gone of ['home-chat', 'home-chat-slot', 'home-chat-splitter', 'home-modules', 'home-modules-title', 'id="dashboard"']) if (home.includes(gone)) fail(H, `Home has no chat column and no Modules column (found ${gone})`);
  // The page's width: Home is one centred column.
  if (!/\.page-scroll > #join \{\s*max-width: none;/.test(css)) fail('public/style.css', 'Home lays out its own width (.page-scroll > #join { max-width: none })');
  if (!/\n\.home-main \{[^}]*max-width: 1232px;[^}]*margin: 0 auto;/.test(css)) fail('public/style.css', 'Home is one column, centred, 1232px at most');
  if (/home-chat|home-modules|chat-wide|chat-full|\.dashboard-widget|#dashboard|\.home-unread/.test(css)) fail('public/style.css', 'the chat column\'s, the Modules column\'s and the Home link count\'s rules are gone');
  if (!/\n\.space-list \{\s*display: grid;\s*grid-template-columns: repeat\(auto-fill, minmax\(min\(100%, 320px\), 1fr\)\);/.test(css)) fail('public/style.css', 'the space cards sit side by side as the width holds (320px at least)');
  // No chat on Home: the chat reads the space it is in, and nothing of Home's chat is left (GitHub #326's Home rules went with it).
  if (/homeChat|HomeChat|HOME_CHAT|homeUnread|HomeUnread|parkSpaceChat|chatSpace\(\)|home-chat|home-unread/.test(spaceJs)) fail(F, 'Home has no chat: no Home chat column, stream, stash or count is left');
  if (/isHome/.test(fs.readFileSync(path.join(ROOT, 'public/chat-input.js'), 'utf8'))) fail('public/chat-input.js', 'the chat is only ever a space\'s: no isHome');
  if (!/getSpace: \(\) => currentSpace,/.test(spaceJs)) fail(F, 'the chat reads its space from currentSpace');
  if (!/const joinCallWanted = \(\) => Boolean\(currentSpace\) && entered && !inCall/.test(spaceJs)) fail(F, 'Start call and Join call are offered in a space entered, never on Home');
  if (/word\('module', \{ many: true, cap: true \}\)/.test(spaceJs.slice(spaceJs.indexOf('function renderSpaceListHead('), spaceJs.indexOf('async function addSpace(')))) fail(F, 'no Modules heading on Home');

  // The old Lobby is a space like any other (plan-lobby-retire.md, step 2): a card, a way in, a Set up; the page has no word for it.
  const body = (head) => { const at = spaceJs.indexOf(head); return at < 0 ? '' : spaceJs.slice(at, spaceJs.indexOf('\n}\n', at)); };
  if (!/presenceSpaces\.filter\(\(x\) => x\.mine && !x\.isAside\)/.test(body('function renderSpaces() {'))) fail(F, 'Home draws a card for every space of mine (renderSpaces leaves out only the asides)');
  if (/isLobby|isHomeRecord|LOBBY|'lobby'|\bthe Lobby\b/.test(spaceJs)) fail(F, 'no space is treated apart: nothing asks whether a space is the Lobby');
  if (!/showSpaceList\(\);/.test(body('function landOnHome() {'))) fail(F, 'landing on Home over a space shows Home over it (the call kept)');

  // Home over a space: the person stays in the space's call, Away (showSpaceList); Back to <space> takes them back.
  if (!/setAway\(true\);/.test(body('function showSpaceList({ byBack = false } = {}) {'))) fail(F, 'going Home from a space sets Away');
  if (/publishChat|topic: 'chat'|'chat-image'|sendChatMessage|RoomEvent\.ChatMessage/.test(spaceJs)) fail(F, 'nothing of the chat goes over the call: every chat event comes on the live stream');
  // The live stream is a space's only; its chat events are drawn for the space the page is in.
  if (!/if \(liveSpaceId && data\.space === liveSpaceId && currentSpace\?\.id === liveSpaceId\) applyChatNotice\(data\);/.test(body('function liveChatNotice(data) {'))) fail(F, 'the live stream\'s chat is the space\'s own, nothing else');
  // Only a call I am Away on, with no space left to be in, keeps one open on Home (GitHub #1929).
  if ((spaceJs.match(/openLive\(null\)/g) || []).length !== 1 || !/if \(callSpace && !moving\) openLive\(null\);/.test(body('function leaveSpaceNow('))) fail(F, 'Home opens no live stream of its own, but for a call I am Away on');
  // Catch-up: every `ready` after the first (a reconnect) reads the history again (the retries and their backoff are
  // space-live.js's, run below against a stand-in EventSource). A drop says Reconnecting; a refusal or `removed`, paused;
  // for a guest, that their link was turned off (a reload can't bring it back).
  const openLiveBody = body('function openLive(spaceId) {');
  if (!/if \(!isFirst\) catchUpLiveChat\(\);/.test(openLiveBody)) fail(F, 'a reconnected stream catches up on what was missed');
  if (!/onChat: now\(liveChatNotice\),/.test(openLiveBody) || !/chatStream = state;\s*paintChatConn\(\);/.test(openLiveBody) || !/chatStream = guestToken \? 'link-off' : 'paused';\s*paintChatConn\(\);/.test(openLiveBody)) fail(F, 'the live stream feeds the chat and says its state in Chat\'s status line (a guest: their link was turned off)');
  if (!/'link-off': \[`This \$\{word\('guest'\)\} link was turned off`/.test(body('function paintChatConn() {'))) fail(F, 'a guest whose link was turned off is told so plainly, not to reload');
  if (!/fetchChatHistory\(id\)/.test(body('async function catchUpLiveChat() {'))) fail(F, 'the catch-up reads the space\'s history');
}

// The call pops out again, and has a place (Thomas, 2026-10-14): a visible Pop out on the call's toolbar (the same button
// brings it back) with Call position on its caret (top or bottom of the column, a floating window, its own window), the
// same in Chat's "..."; its own window is the conference's element moved into a window (canvas.popBuiltin), so the call
// keeps its connection; out of the column the column shows #call-out with Bring the call back, and closing the window,
// Bring the call back or Hang up puts it back in the column.
{
  const F = 'public/space.js';
  const spaceJs = fs.readFileSync(path.join(ROOT, F), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'public/space.html'), 'utf8');
  const canvasJs = fs.readFileSync(path.join(ROOT, 'public/canvas.js'), 'utf8');
  const bar = html.slice(html.indexOf('id="floatbar"'), html.indexOf('id="floatbar-overflow"'));
  // Pop out is on the call's titlebar (#call-head-popout) and the conference's own (#conf-popout), not the toolbar (Thomas, 2026-10-14).
  if (!/id="call-head-popout"[^>]*data-tip="Pop out the call"[^>]*aria-label="Pop out the call"/.test(html)) fail('public/space.html', 'the call\'s titlebar has a Pop out button (#call-head-popout, "Pop out the call")');
  for (const id of ['call-popout', 'call-place', 'call-place-wrap', 'settings-toggle']) if (bar.includes(`id="${id}"`)) fail('public/space.html', `the call's toolbar no longer has #${id}; it lives in the titlebar's menus`);
  for (const id of ['call-out', 'call-out-note', 'call-back']) if (!html.includes(`id="${id}"`)) fail('public/space.html', `the column needs #${id}`);
  // No "Hide the video" (Thomas, 2026-10-14: "I am not sure we need to 'hide the video'... remove it"): no button at
  // the end of the row, no menu entry, no slim call in the column, no toggle; a `callTiles` stored before is ignored.
  if (/side-column-tiles|side-column-online/.test(html) || /side-column-tiles|side-column-online/.test(spaceJs)) fail('public/space.html', 'no #side-column-tiles (Hide the video) and no Online row in the column: Who is here is the top bar\'s');
  if (/Hide the video|Show the video|toggleCallTiles|call-slim|prefs\.callTiles|callTiles: /.test(spaceJs)) fail(F, 'no Hide the video / Show the video, no toggle, no slim call, no callTiles preference read');
  if (/call-slim|side-column-tiles/.test(css)) fail('public/style.css', 'no rules for the slim call or the Hide the video button');
  // Beside the chat (Left) the call is a column like the floating and popped-out call (2026-10-21): the tiles fill the
  // room above, the toolbar pinned to the bottom of the column; fitTiles() sizes to the grid alone, no --grid-used-h.
  if (/const beside = grid\.closest|--grid-used-h/.test(spaceJs) || /--grid-used-h/.test(css)) fail(F, 'beside the chat fitTiles() sizes the tiles to the grid itself (no --grid-used-h, no strip-less-toolbar sum)');
  if (!/refit\.observe\(\$\('side-column-strip'\)\)/.test(spaceJs)) fail(F, 'the tiles are fitted again as the strip changes');
  if (!/\.side-column\.call-left\.in-call:not\(\.call-away\) \{\s*grid-template-rows: auto minmax\(0, 1fr\) auto auto 0;/.test(css) || !/\.side-column\.call-left \.side-column-strip > \.canvas \{\s*flex: 1 1 auto;\s*min-height: 0;\s*height: auto;\s*grid-template-rows: minmax\(0, 1fr\) auto;/.test(css)) fail('public/style.css', 'beside the chat the strip takes the column\'s height, the tiles fill it (minmax(0, 1fr)) and the toolbar is pinned to its bottom (auto)');
  if (!/id="call-back"[^>]*>[\s\S]{0,120}Bring the call back</.test(html)) fail('public/space.html', '#call-back reads "Bring the call back"');
  for (const label of ['Top of the column', 'Bottom of the column', 'Left of the chat', 'Right of the chat', 'Floating window', 'In the workspace', 'Its own window']) if (!spaceJs.includes(`label: '${label}'`)) fail(F, `Call position offers "${label}"`);
  // Left is offered only in a column wide enough, and says why otherwise; the position marked is the one chosen.
  if (!/label: 'Left of the chat', hint: wide \? undefined : 'Needs a wider column', disabled: !wide, onPick: \(\) => setCallPosition\('left'\)/.test(spaceJs) || !/const wide = columnWidthNow\(\) >= CALL_LEFT_MIN;/.test(spaceJs)) fail(F, 'Left of the chat is offered in a column at least CALL_LEFT_MIN wide, else disabled with "Needs a wider column"');
  if (!/const callPlaceNow = \(\) => callPlaceIn\(\{ conference: conferenceShown\(\), collapsed: columnCollapsed\(\), position: columnPref\.callPosition, columnWidth: columnWidthNow\(\), phone: phoneWidth\(\), away: \['window', 'float', 'share'\]\.includes\(callWhere\(\)\), area: callAreaWanted\(\) && !dashShown, workWidth: conferencePageWidth\(\) \}\);/.test(spaceJs) || !/const callFillsNow = \(\) => callFillsArea\(callPlaceNow\(\)\);/.test(spaceJs)) fail(F, 'where the call shows follows the chosen position and the column\'s width now (callPlaceNow, callPlaceFor), never rewriting the choice');
  if (!/columnEl\.classList\.toggle\('call-left', left\);/.test(spaceJs)) fail(F, 'Left draws as .call-left on the column');
  // Step 9 (plan-workspaces.md, decisions 17, 29, 30 and 32). Right of the chat: offered as Left is, drawn as .call-right,
  // the same line between the two. In the workspace: the same call area (its title bar, menu and controls: nothing is
  // added, nothing moves out of the column's element) drawn in the canvas's area; the canvas keeps its width under it.
  if (!/label: 'Right of the chat', hint: wide \? undefined : 'Needs a wider column', disabled: !wide, onPick: \(\) => setCallPosition\('right'\)/.test(spaceJs)) fail(F, 'Right of the chat is offered in a column at least CALL_LEFT_MIN wide, else disabled with "Needs a wider column"');
  if (!/label: 'In the workspace', hint: wideEnough \? undefined : 'Needs a wider window', disabled: !wideEnough, onPick: \(\) => setCallPosition\('workspace'\)/.test(spaceJs) || !/const wideEnough = conferencePageWidth\(\) >= CALL_WORK_MIN;/.test(spaceJs)) fail(F, 'In the workspace is a Call position, offered in a work area at least CALL_WORK_MIN wide, else disabled with "Needs a wider window"');
  if (!/columnEl\.classList\.toggle\('call-right', right\);/.test(spaceJs) || !/if \(sideLine\) sideLine\.hidden = !\(left \|\| right\);/.test(spaceJs)) fail(F, 'Right draws as .call-right on the column, with the line between the call and the chat');
  if (!/columnEl\.classList\.toggle\('call-work', inWork\);\n  columnEl\.parentElement\?\.classList\.toggle\('call-in-work', inWork\);/.test(spaceJs) || !/if \(workLine\) workLine\.hidden = !inWork;/.test(spaceJs)) fail(F, 'In the workspace marks the column and the work area (.call-work, .call-in-work) and shows the call\'s own edge');
  if (/call-workspace|appendChild\(\s*(?:columnEl\.querySelector\('#call-head'\)|\$\('call-head'\))/.test(spaceJs)) fail(F, 'In the workspace moves nothing out of the column: the same call area, title bar, menu and controls (decision 30)');
  for (const [re, what] of [
    [/\n\.side-column\.call-right \{\s*display: grid;\s*grid-template-columns: minmax\(0, 1fr\) var\(--side-column-call-w, 320px\);/, 'right of the chat the chat has the rest and the call its own width (--side-column-call-w), on the right'],
    [/\.side-column\.call-right\.in-call:not\(\.call-away\) \{\s*grid-template-rows: auto minmax\(0, 1fr\) auto auto 0;/, 'right of the chat the strip takes the column\'s height on the call'],
    [/\.side-column\.call-right \.side-column-strip > \.canvas \{\s*flex: 1 1 auto;\s*min-height: 0;\s*height: auto;\s*grid-template-rows: minmax\(0, 1fr\) auto;/, 'right of the chat the tiles fill the height and the toolbar is pinned under them'],
    [/\.side-column\.call-right > \.side-column-splitter-side \{\s*left: auto;\s*right: calc\(var\(--side-column-call-w, 320px\) - 4px\);/, 'right of the chat the line sits between the chat and the call'],
    [/\.side-column\.call-work \{\s*--call-work-chat: var\(--side-column-w, 320px\);\s*width: calc\(var\(--call-work-chat\) \+ var\(--call-work-w, 400px\)\);\s*display: grid;\s*grid-template-columns: minmax\(0, 1fr\) var\(--call-work-chat\);\s*grid-template-rows: auto auto auto minmax\(0, 1fr\);\s*grid-template-areas: "head chat" "strip chat" "out chat" "empty chat";/, 'In the workspace the chat keeps its width at the right and the call has its own beside it, toward the canvas (--call-work-w)'],
    [/\.side-column\.call-work\.in-call \{\s*grid-template-rows: auto minmax\(0, 1fr\) auto 0;/, 'In the workspace the tiles take all the height on the call (no 55% rule: the call is not in the column)'],
    [/\.work\.call-in-work:not\(:has\(> \.canvas > \.module-docked\)\) > \.side-column\.call-work \{\s*width: 100%;\s*margin-left: calc\(var\(--call-work-chat\) \+ var\(--call-work-w, 400px\) - 100%\);/, 'In the workspace with nothing docked the call has all of the canvas\'s area, drawn over the canvas, which keeps its width'],
    [/\.work\.call-in-work:not\(:has\(> \.canvas > \.module-docked\)\) > \.canvas \{\s*visibility: hidden;/, 'under the call the empty canvas shows nothing (and is never display: none: its width is what a docked module is fitted to)'],
    [/\.side-column\.call-work > \.side-column-call-empty \{\s*grid-area: empty;/, 'In the workspace the large Start call has the call\'s area'],
    [/\.side-column\.call-work\.collapsed \{\s*--call-work-chat: 44px;/, 'In the workspace the fold folds the chat alone, to the rail'],
    [/\.side-column\.call-work > \.side-column-toggle \{\s*left: auto;\s*right: calc\(var\(--call-work-chat\) - 32px\);/, 'In the workspace the handle stays at the chat\'s corner'],
    [/\.side-column\.call-work > \.side-column-splitter-v \{\s*left: auto;\s*right: calc\(var\(--call-work-chat\) - 4px\);/, 'In the workspace the chat\'s edge is its left one, between the call and the chat'],
    [/\.side-column-splitter-work \{\s*position: absolute;\s*top: 0;\s*bottom: 0;\s*left: -4px;/, 'In the workspace the call\'s own edge is its left one, beside the docked modules'],
  ]) if (!re.test(css)) fail('public/style.css', what);
  {
    const from = css.indexOf('/* Call position In the workspace');
    const block = from < 0 ? '' : css.slice(from, css.indexOf('/* The Conference layout (plan-workspaces.md, step 4', from));
    if (!block) fail('public/style.css', 'In the workspace has its rules before the Conference layout\'s block');
    else {
      if (!/^[^{]*\*\/\s*@media \(min-width: 641px\) \{/.test(block)) fail('public/style.css', 'In the workspace is drawn wider than a phone only (decision 29)');
      if (/#[0-9a-fA-F]{3,8}\b|rgb\(|hsl\(/.test(block)) fail('public/style.css', 'In the workspace uses the theme\'s tokens only');
      const under = /\.work\.call-in-work:not\(:has\(> \.canvas > \.module-docked\)\) > \.canvas \{([^}]*)\}/.exec(block);
      if (!under || /display/.test(under[1])) fail('public/style.css', 'the canvas under the call is never display: none');
    }
  }
  // The call area is shown all the time (plan-workspaces.md, decision 15, replacing Thomas's 2026-10-14 "no call area out of
  // the call"): the title bar and the saved position, Left included, with or without a call. It is there while a call could
  // be joined here (joinCallWanted) or is on (callAreaWanted), and while the call is out of the column.
  if (!/const callAreaWanted = \(\) => inCall \|\| joinCallWanted\(\);/.test(spaceJs)) fail(F, 'callAreaWanted(): on the call, or wherever the call could be joined');
  if (!/const callArea = callAreaWanted\(\) \|\| outside;\n  const place = callPlaceNow\(\);/.test(spaceJs) || /const place = !callArea/.test(spaceJs)) fail(F, 'the column shows the call area out of the call too, in the saved position (no Left demoted to Top out of the call)');
  if (!/if \(head\) head\.hidden = !callArea \|\| where === 'dock';/.test(spaceJs)) fail(F, 'the call titlebar shows whenever the call area does (decision 15), whether or not a call is on');
  // The call's titlebar (Thomas, 2026-10-14: "why does the conf not have a titlebar like Discussion?"): a header above
  // the call in the column, named by callTitle(), with a "..." on the shared menu holding Pop out or Bring the call back,
  // Call position, Settings and Leave the call.
  const headAt = html.indexOf('<header class="mf-titlebar side-column-call-head" id="call-head">');
  const head = headAt < 0 ? '' : html.slice(headAt, html.indexOf('</header>', headAt));
  if (!head) fail('public/space.html', 'the column needs the call\'s title bar, the frame\'s band (<header class="mf-titlebar side-column-call-head" id="call-head">)');
  else {
    if (!/id="call-head-name">Call</.test(head)) fail('public/space.html', 'the call\'s titlebar reads Call (#call-head-name) until the environment names it');
    if (!/<button class="mf-icon-btn mf-titlebar-btn" id="call-more" type="button" data-tip="More" aria-label="More for the call" aria-haspopup="menu">/.test(head)) fail('public/space.html', 'the call\'s titlebar has a "..." (#call-more), a menu named for the call');
  }
  if (html.indexOf('id="call-head"') > html.indexOf('id="side-column-strip"')) fail('public/space.html', 'the call\'s titlebar sits above the call (before #side-column-strip)');
  if (!/openHostMenu\(event\.currentTarget, callMenuItems\)/.test(spaceJs)) fail(F, 'the call\'s "..." opens on the shared menu (openHostMenu, callMenuItems)');
  const callMenu = spaceJs.slice(spaceJs.indexOf('function callMenuItems() {'), spaceJs.indexOf('\n}\n', spaceJs.indexOf('function callMenuItems() {')));
  for (const [re, what] of [[/label: 'Bring the call back', onPick: bringCallBack/, 'Bring the call back'], [/label: 'Pop out the call', onPick: popOutCall/, 'Pop out the call'], [/label: 'Call position', items: \(\) => callPlaceItems\(\)\.filter\(\(it\) => !it\.heading\)/, 'Call position (a flyout)'], [/label: 'Settings', onPick: \(\) => setTimeout\(\(\) => openSettings\('more'\), 0\)/, 'Settings (the toolbar\'s gear)'], [/label: 'Leave the call', danger: true, onPick: \(\) => \$\('hangup'\)\.click\(\)/, 'Leave the call (Hang up)']]) if (!re.test(callMenu)) fail(F, `the call's "..." offers ${what}`);
  if (!/onShown: \(def\) => \{ conferenceDef = def; showBuiltinName\(def\); setCallHead\(def\); \}/.test(spaceJs) || !/name\.textContent = callTitle\(def\.name\);/.test(spaceJs)) fail(F, 'the call\'s titlebar follows the environment\'s name for the conference (setCallHead, callTitle)');
  if (!/<header class="mf-titlebar chat-head">/.test(html)) fail('public/space.html', 'the chat\'s title bar is the frame\'s band too');
  const callHeadCss = /\n\.side-column-call-head \{([^}]*)\}/.exec(css);
  if (!callHeadCss || /height|border|background/.test(callHeadCss[1])) fail('public/style.css', 'the call\'s title bar is drawn as the chat\'s (the frame\'s band: its height, edge and surface are the moduleframe block\'s alone)');
  if (!/heading: 'Call position'/.test(spaceJs)) fail(F, 'Call position is the menu\'s heading');
  if (!/label: 'Call position', items: \(\) => callPlaceItems\(\)/.test(spaceJs)) fail(F, 'Call position is in the call titlebar\'s "..." (callPlaceItems, a flyout)');
  if (!/label: 'Pop out the call', onPick: popOutCall/.test(spaceJs) || !/label: 'Bring the call back', onPick: bringCallBack/.test(spaceJs)) fail(F, 'the call\'s "..." pops the call out and brings it back');
  // Plan-workspaces.md, decision 16: the call's items are on the call's own menu; Chat's "..." keeps the chat's: Save the
  // chat (and Clear, for whoever can) and Delete the chat. Nothing of the call there.
  const chatMore = spaceJs.slice(spaceJs.indexOf("$('chat-more').addEventListener('click'"), spaceJs.indexOf('const pendingPics = [];'));
  if (!/label: 'Save the chat'/.test(chatMore) || !/label: 'Delete the chat'/.test(chatMore)) fail(F, 'Chat\'s "..." keeps Save the chat and Delete the chat');
  if (/callPlaceItems|callWhere|popOutCall|bringCallBack|Call position|Pop out the call|Bring the call back/.test(chatMore)) fail(F, 'Chat\'s "..." has nothing of the call (Pop out, Call position and the rest are on the call\'s own menu)');
  if (!/function popOutCall\(\) \{\n  if \(canvas\.columnMode\(\)\) \{\n    if \(!canvas\.popBuiltin\('conference'\)\)/.test(spaceJs)) fail(F, 'Pop out moves the conference into its own window (canvas.popBuiltin), never a second join');
  if (!/callOutEl\.querySelector\('#call-back'\)\.addEventListener\('click', bringCallBack\)/.test(spaceJs)) fail(F, '#call-back brings the call back (bringCallBack)');
  if (!/function hangUp\(\) \{[\s\S]{0,400}canvas\.returnBuiltin\('conference'\)/.test(spaceJs)) fail(F, 'Hang up brings a call out of the column back to it');
  if (!/if \(columnPref\.callFloat && callWhere\(\) === 'column' && !conferenceShown\(\)\) canvas\.liftBuiltin\('conference', true, 'person'\)/.test(spaceJs)) fail(F, 'Floating window, remembered (columnPref.callFloat), floats the call as they join');
  // Where the call sits is remembered per person and per space (plan-workspaces.md, decision 7 and step 5): in the
  // browser's record for the space, with the column's fold (app.column.<space id>), read whole on entering and written
  // whole with every choice. Nothing of it is in the call preferences any more (they are not per space), and an aside,
  // which has no record, writes nothing.
  if (/prefs\.callPosition|prefs\.callFloat/.test(spaceJs) || /\n  callPosition: 'top', callFloat: false,\n/.test(spaceJs)) fail(F, 'the call\'s place is no longer in the call preferences (prefs): it is per space (columnPref)');
  if (!/let columnPref = \{ collapsed: false, callPosition: 'top', callFloat: false, conferencePosition: 'beside', conferenceCallOnly: false \};/.test(spaceJs) || spaceJs.indexOf('let columnPref = ') > spaceJs.indexOf('const prefs = loadPrefs();')) fail(F, 'columnPref is declared with the tab shown, before anything can ask for it, with the defaults');
  if (!/const columnKey = \(id\) => `app\.column\.\$\{id\}`;/.test(spaceJs)) fail(F, 'the record is kept per space (app.column.<space id>)');
  if (!/function loadColumnPref\(\) \{\n  const id = layoutSpaceId\(\);\n  let raw = null;\n  if \(id\) \{\n    try \{ raw = JSON\.parse\(localStorage\.getItem\(columnKey\(id\)\) \|\| 'null'\); \} catch \{ raw = null; \}\n  \}\n  columnPref = readColumnPref\(raw\);\n\}/.test(spaceJs)) fail(F, 'entering reads the space\'s own record whole (loadColumnPref, readColumnPref); an aside gets the defaults');
  if (!/function saveColumnPref\(\) \{\n  const id = layoutSpaceId\(\);\n  if \(!id\) return;\n  const record = \{ \.\.\.columnPref \};\n  if \(!callPicked\) \{ delete record\.callPosition; delete record\.callFloat; \}\n  if \(ownCallLayout\) record\.callLayout = ownCallLayout;\n  try \{ localStorage\.setItem\(columnKey\(id\), JSON\.stringify\(record\)\); \}/.test(spaceJs)) fail(F, 'a choice writes the space\'s record whole (saveColumnPref), and nothing in an aside');
  if (!/function applyColumnPref\(\) \{\n  loadColumnPref\(\);\n  if \(inAside\(\) && !canDo\('chatRead'\)\) columnPref\.conferenceCallOnly = true;[^\n]*\n  startCallFromTemplate\(\);\n  setColumnCollapsed\(inAside\(\) \? columnPref\.conferenceCallOnly : columnPref\.collapsed, \{ remember: false \}\);\n\}/.test(spaceJs)) fail(F, 'entering a space applies its record: where the call sits and the fold');
  if (!/columnPref\.callFloat = pos === 'float';\n  if \(pos !== 'float'\) columnPref\.callPosition = pos;\n  callPicked = true;[^\n]*\n  saveColumnPref\(\);/.test(spaceJs)) fail(F, 'a Call position picked beside the work is kept for this space (setCallPosition)');
  if (!/if \(remember\) \{\n    if \(conferenceShown\(\)\) columnPref\.conferenceCallOnly = on; else columnPref\.collapsed = on;\n    saveColumnPref\(\);\n  \}/.test(spaceJs)) fail(F, 'the fold is kept in the space\'s record without dropping the rest of it; on the Conference layout it is Call only, never the column\'s own fold');
  // The Conference layout's own Call position (step 5): kept apart from the one beside the work, and Call only apart
  // from the position, so the chat comes back where it was.
  {
    const from = spaceJs.indexOf('function setConferencePosition(pos) {');
    const body = from < 0 ? '' : spaceJs.slice(from, spaceJs.indexOf('\n}\n', from));
    if (!body) fail(F, 'the Conference layout\'s Call position is set by setConferencePosition()');
    else {
      if (!/columnPref\.conferenceCallOnly = pos === 'only';\n  if \(pos !== 'only' && CONFERENCE_POSITIONS\.includes\(pos\)\) columnPref\.conferencePosition = pos;\n  saveColumnPref\(\);/.test(body)) fail(F, 'a Conference position is kept for this space, and Call only keeps the position under it');
      if (/columnPref\.callPosition|columnPref\.callFloat|columnPref\.collapsed|savePrefs\(/.test(body)) fail(F, 'a Conference position never changes the position beside the work, nor the column\'s fold');
      if (!/if \(callWhere\(\) === 'window'\) bringCallBack\(\);/.test(body)) fail(F, 'picking a Conference position brings a call out of its own window back into the page');
      if (!/setColumnCollapsed\(columnPref\.conferenceCallOnly, \{ remember: false \}\)/.test(body)) fail(F, 'Call only is the column\'s fold on the Conference layout, set without touching the column\'s own');
      if (/stopCall|hangUp|closeBuiltin|leftCall/.test(body)) fail(F, 'changing the Conference position never hangs up');
    }
    for (const label of ['Beside the chat', 'Right of the chat', 'Above the chat', 'Below the chat', 'Call only']) if (!spaceJs.includes(`label: '${label}', onPick: () => setConferencePosition(`)) fail(F, `on the Conference layout Call position offers "${label}"`);
    if (spaceJs.includes("label: 'Left of the chat', onPick: () => setConferencePosition(")) fail(F, 'on the Conference layout the chat stays on the right by default: there is no "Left of the chat" (the call right of it is "Right of the chat")');
    if (!/const offered = callPositionsOffered\(\{ conference, column: canvas\.columnMode\(\) \}\);\n  return \[\{ heading: 'Call position' \}, \.\.\.offered\.map\(/.test(spaceJs)) fail(F, 'the Call position menu draws exactly what callPositionsOffered() names for this layout and width');
    if (!/const on = \(pos\) => inside && page === pos;/.test(spaceJs) || !/const page = conferencePlaceNow\(\);/.test(spaceJs)) fail(F, 'on the Conference layout the choice marked is this space\'s own, while the call is in the page');
    if (!/for \(const p of \['right', 'above', 'below'\]\) columnEl\.classList\.toggle\(`conf-\$\{p\}`, conf === p\);/.test(spaceJs) || !/const conf = place === 'conference' \? conferencePlaceNow\(\) : null;/.test(spaceJs)) fail(F, 'the Conference position marks the column (.conf-right, .conf-above, .conf-below) only on the Conference layout');
    if (!/layoutAnnouncer\.textContent = `Call position: \$\{label\}\.`;/.test(spaceJs)) fail(F, 'a changed Call position is said through the page\'s status region (#layout-announce)');
    if (!/onShow: \(\) => \{ if \(columnCollapsed\(\) && !callFillsArea\(callPlaceNow\(\)\)\) setColumnCollapsed\(false\); \}/.test(spaceJs)) fail(F, 'showing the call opens a folded column only where the fold hides the call (never Call only on the Conference layout)');
  }
  if (!/if \(open && mode === 'window'\) keepPoppedVideosLive\(\);/.test(spaceJs)) fail(F, 'the call in its own window keeps its videos live (keepPoppedVideosLive)');
  // canvas.js: the window is the conference's own element (openBuiltinWindow); closing it puts it back in the column.
  if (!/function popBuiltin\(id\) \{[\s\S]*?openBuiltinWindow\(def, \{ moving: true \}\)[\s\S]*?\.popped = true;/.test(canvasJs)) fail('public/canvas.js', 'popBuiltin() moves the element into its window (openBuiltinWindow, moving) and marks it the column\'s');
  if (!/function returnBuiltin\(id\) \{[\s\S]*?openBuiltinIn\(mod\.def, 'column', \{ moving: true \}\)/.test(canvasJs)) fail('public/canvas.js', 'returnBuiltin() puts it back in the column, moving (the call keeps going)');
  if (!/const back = columnMode\(\) \? 'column'/.test(canvasJs)) fail('public/canvas.js', 'closing the call\'s window brings it back to the column');
  if (!/if \(!on && mod\.lifted && \(why === 'person' \|\| mod\.lifted !== 'person'\)\)/.test(canvasJs)) fail('public/canvas.js', 'a screen share ending never puts back a call the person floated');
  // The call area, all the time (plan-workspaces.md, decisions 15 and 28; step 8). Out of the call the title bar holds the title
  // (Call), Start call and the call's menu, and the call's own area holds one large Start call (Join call while one runs).
  const headHtml = html.slice(html.indexOf('id="call-head"'), html.indexOf('</header>', html.indexOf('id="call-head"')));
  if (!/id="call-head-tools"/.test(headHtml)) fail('public/space.html', 'the call\'s title bar has a tools group (#call-head-tools) that Start call is put first in');
  if (!/\$\('call-head-tools'\)\?\.prepend\(joinCallButton\)/.test(spaceJs)) fail(F, 'wider than a phone Start call (Join call) is the call title bar\'s first tool, no longer in the chat\'s row');
  const emptyAt = html.indexOf('id="call-empty"');
  const emptyHtml = emptyAt < 0 ? '' : html.slice(html.lastIndexOf('<div', emptyAt), html.indexOf('</div>', emptyAt));
  if (!emptyHtml || !/id="call-start" type="button" aria-label="Start call"/.test(emptyHtml) || !/btn btn-primary/.test(emptyHtml)) fail('public/space.html', 'the call\'s own area has the large Start call (#call-start in #call-empty, the accent button)');
  if (emptyAt < html.indexOf('id="call-head"') || emptyAt > html.indexOf('id="side-column-strip"')) fail('public/space.html', '#call-empty sits between the call\'s title bar and the call (#side-column-strip)');
  if (!/\$\('call-start'\)\.addEventListener\('click', \(\) => joinCallButton\.click\(\)\)/.test(spaceJs)) fail(F, 'the large Start call presses the title bar\'s (one way into joinTheCall)');
  if (!/function callFillsArea\(place\) \{ return place === 'workspace' \|\| place === 'conference'; \}/.test(spaceJs) || !/const empty = callFillsArea\(place\) && callArea && idle && where !== 'dock' && joinCallWanted\(\) && !inAside\(\);/.test(spaceJs) || !/start\.hidden = !empty;/.test(spaceJs)) fail(F, 'the large Start call shows only where the call fills an area of its own (In the workspace, the Conference layout), never in the side column (Top, Bottom, Left), never on a call and never in an aside (its own note fills that area)');
  if (!/const verb = liveOthersOnCall\(\)\.length > 0 \|\| tapPending \? 'Join' : 'Start';\n    start\.querySelector\('#call-start-label'\)\.textContent = `\$\{verb\} call`;/.test(spaceJs)) fail(F, 'the large button reads Join call while a call runs, Start call while none does, as the title bar\'s');
  if (!/if \(headPop\) headPop\.hidden = noPop \|\| idle;/.test(spaceJs)) fail(F, 'out of the call the title bar shows Start call and the menu, not Pop out (the menu still has it)');
  if (!/\.side-column-call-empty \{[^}]*display: flex;/.test(css) || !/\.side-column-call-empty\[hidden\] \{\s*display: none;/.test(css)) fail('public/style.css', 'the large Start call is a block of the column, hidden when hidden');
  if (!/\.side-column\.call-bottom \.side-column-call-empty,/.test(css) || !/\.side-column\.call-left > \.side-column-call-empty \{\s*grid-column: 1;\s*grid-row: 2 \/ 6;/.test(css)) fail('public/style.css', 'the large Start call follows the call: at the bottom of the column after its title bar, Left in the call\'s column');
  // The Conference layout (plan-workspaces.md, step 4). Its tab hides the canvas and the column is the page: the chat at
  // the width it had, the call in all the rest, no 55% rule (the tiles take the height there is), no fold handle. Only
  // there is the call's place 'conference', so only there does the large Start call show. Wider than a phone only.
  if (!/const conferenceShown = \(\) => \(currentLayoutTab === 'conference' \|\| inAside\(\)\) && !dashShown && Boolean\(columnEl\) && !phoneWidth\(\) && canvas\.columnMode\(\);/.test(spaceJs)) fail(F, 'the Conference layout is shown for its tab and in an aside only (not while the Dashboard is in the canvas\'s place), wider than a phone (conferenceShown)');
  if (!/document\.body\.classList\.toggle\('view-conference', on\);\n  columnEl\?\.parentElement\?\.classList\.toggle\('view-conference', on\);/.test(spaceJs)) fail(F, 'the Conference layout marks the page and the work area (view-conference)');
  if (!/columnEl\.classList\.toggle\('call-page', place === 'conference'\);/.test(spaceJs)) fail(F, 'on the Conference layout the column is the page (.call-page)');
  if (!/const w = chatWidthShown\(\);\n  columnEl\.style\.setProperty\('--side-column-w', `\$\{w\}px`\);/.test(spaceJs) || !/const chatWidthShown = \(\) => chatWidthFor\(prefs\.chatWidth\);/.test(spaceJs)) fail(F, 'on the Conference layout the chat keeps the column\'s own width (prefs.chatWidth), held only so the call keeps its least');
  if (!/if \(!canvas\.columnMode\(\) \|\| callFillsNow\(\)\) return;/.test(spaceJs)) fail(F, 'on the Conference layout, and In the workspace, a screen share stays in the call\'s tiles (no lift out of its own area)');
  if (!/if \(\['float', 'share'\]\.includes\(callWhere\(\)\)\) canvas\.returnBuiltin\('conference'\);\n    if \(columnCollapsed\(\) !== columnPref\.conferenceCallOnly\) setColumnCollapsed\(columnPref\.conferenceCallOnly, \{ remember: false \}\);/.test(spaceJs)) fail(F, 'coming to the Conference layout a floating call goes into the page and the column is open, or folded for Call only, neither remembered');
  if (!/const fold = inCall && callPlaceNow\(\) !== 'workspace' \? false : columnPref\.collapsed;\n    if \(columnCollapsed\(\) !== fold\) setColumnCollapsed\(fold, \{ remember: false \}\);\n    if \(currentLayoutTab === 'conference' && phoneWidth\(\)\) canvas\.showBuiltin\('conference'\);\n    else if \(inCall && columnPref\.callFloat && callWhere\(\) === 'column'\) canvas\.liftBuiltin\('conference', true, 'person'\);\n    syncShareLift\(\);/.test(spaceJs)) fail(F, 'leaving the Conference layout puts the call back in the column: open while on a call (else the fold as saved), floating again where that is the choice or a screen is shared; on a phone the call\'s tab');
  // Every way out goes through the same place, and a layout pass asks again, so the page is never left half in the layout.
  if (!/function syncColumn\(\) \{\n  paintJoinCall\(\);\n  if \(currentLayoutTab === 'conference' \|\| inAside\(\) \|\| conferenceWas\) syncConferenceView\(\);/.test(spaceJs)) fail(F, 'every layout pass asks whether the Conference layout is still the one shown (syncColumn), so it cannot stay half shown');
  if (spaceJs.indexOf('let conferenceWas = false;') < 0 || spaceJs.indexOf('let conferenceWas = false;') > spaceJs.indexOf('const prefs = loadPrefs();')) fail(F, 'conferenceWas is declared with the tab shown, before anything can ask for it');
  {
    const sync = spaceJs.slice(spaceJs.indexOf('function syncConferenceView()'), spaceJs.indexOf('const POPUP_BLOCKED'));
    if (!sync || /stopCall|hangUp|closeBuiltin|leftCall/.test(sync)) fail(F, 'showing and leaving the Conference layout never hangs up or closes the call (syncConferenceView)');
    const press = spaceJs.slice(spaceJs.indexOf('function pressLayoutTab('), spaceJs.indexOf("layoutTabsEl.addEventListener('click'"));
    if (!/if \(id !== 'conference'\) syncConferenceView\(\);\n  try \{\n    canvas\.showWorkspace\(id, \{ \.\.\.startOf\(id\), fresh \}\);\n  \} finally \{\n    noteUnderFavorites = false;\n    if \(id === 'conference'\) syncConferenceView\(\);/.test(press) || !/if \(id === 'conference'\) layoutNote\('Conference layout\.'\);/.test(press)) fail(F, 'every tab is a workspace shown through canvas.showWorkspace with its own start; another tab gets the canvas back before it opens, and the Conference tab shows the Conference layout and says so');
    if (/stopCall|hangUp|closeBuiltin\('conference'\)/.test(press)) fail(F, 'pressing a layout tab never hangs up');
  }
  // A person opening a module while the Conference layout hides the canvas brings the Workspace back first: the canvas
  // says so from the person's own ways in (a switch or tab, the page's open and show, an object, a notice), never from
  // openModule itself, which a layout and a module asking for another use too. A module still loading asks for another a
  // moment after it opened (Maps asks Places for its colours): that must not throw the person out of the Conference
  // layout they pressed meanwhile, and a module closed meanwhile opens nothing.
  {
    const cj = fs.readFileSync(path.join(ROOT, 'public/canvas.js'), 'utf8');
    if (!/onOpening: \(\) => \{ hideDashboard\(\); if \(currentLayoutTab === 'conference'\) \{ const to = fallbackTab\('conference'\); if \(to\) pressLayoutTab\(to\); \} \},/.test(spaceJs)) fail(F, 'a module a person opens from the Conference layout shows another workspace first, and from the Dashboard the canvas comes back (onOpening, hideDashboard, fallbackTab)');
    if (!/function personOpens\(m\) \{\n    if \(m && !restoring && !suspended\) onOpening\?\.\(m\.id\);\n  \}/.test(cj)) fail('public/canvas.js', 'personOpens() tells the page a person asked for a module, never while a layout loads or is put back');
    const from = cj.indexOf('  function openModule(m, mode) {');
    const body = from < 0 ? '' : cj.slice(from, cj.indexOf('\n  }\n', from));
    if (!body || /onOpening|personOpens/.test(body)) fail('public/canvas.js', 'openModule() itself never tells the page (a layout and a module asking for another open through it too)');
    if ((cj.match(/personOpens\(m\);/g) || []).length !== 5) fail('public/canvas.js', 'the five ways a person opens a module say so: the switch or tab (flipShown), open, show, an object (openRef) and a notice (handleNotification)');
    if (!/onOpenModule: \(id\) => \{ if \(opened\.get\(m\.id\)\?\.mount !== mount\) return; const target = /.test(cj) || /onOpenModule: [^\n]*personOpens/.test(cj)) fail('public/canvas.js', 'a module asking for another opens it only while it is still open itself, and never as a person\'s act');
    if (!/onOpenRef: \(ref\) => \(opened\.get\(m\.id\)\?\.mount === mount \? openRef\(ref\) : false\),/.test(cj)) fail('public/canvas.js', 'a module closed meanwhile opens no object');
  }
  if ((spaceJs.match(/currentLayoutTab = null; \/\/[^\n]*\n  syncConferenceView\(\);/g) || []).length !== 2) fail(F, 'leaving a space and entering one drop the Conference layout with the tab');
  if (!/beside: \{ \.\.\.pick, checked: on\('beside'\), icon: 'table-columns', label: 'Beside the chat'/.test(spaceJs) || !/const from = conference \? conferenceItems : columnItems;/.test(spaceJs)) fail(F, 'on the Conference layout Call position offers its own choices (Beside the chat first) and Its own window; nothing floats there');
  if (!/id="call-empty-note"/.test(emptyHtml) || !/said\.textContent = callElsewhere\(\) \? awayOnSaid\(\) : tapPending \? TAP_WHY : verb === 'Join' \? 'A call is running\. You are not in it\.' : 'You are not in a call\.';/.test(spaceJs)) fail(F, 'under the large Start call a plain line says there is no call, that one is running, or where I am Away on one');
  {
    const from = css.indexOf('/* The Conference layout (plan-workspaces.md, step 4');
    const block = from < 0 ? '' : css.slice(from, css.indexOf('/* side-column:end */', from));
    if (!block) fail('public/style.css', 'the Conference layout\'s rules sit at the end of the side column\'s block');
    else {
      if (!/@media \(min-width: 641px\) \{\s*\.work\.view-conference > \.canvas \{\s*display: none;/.test(block)) fail('public/style.css', 'the Conference layout hides the canvas, wider than a phone only');
      if (!/\.side-column\.call-page \{[^}]*flex: 1;[^}]*width: auto;[^}]*grid-template-columns: minmax\(0, 1fr\) var\(--side-column-w, 320px\);[^}]*grid-template-areas: "head chat" "strip chat" "out chat" "empty chat";/.test(block)) fail('public/style.css', 'on the Conference layout the chat stays on the right (plan-left-nav-layout.md, decision 3) at the column\'s width (--side-column-w) and the call has the rest on its left (minmax(0, 1fr)): no percentage');
      if (/%/.test(block.replace(/\/\*[\s\S]*?\*\//g, ''))) fail('public/style.css', 'no percentage in the Conference layout\'s rules');
      if (!/\.side-column\.call-page\.in-call:not\(\.call-away\) \{\s*grid-template-rows: auto minmax\(0, 1fr\) auto 0;/.test(block) || !/\.side-column\.call-page \.side-column-strip > \.canvas \{\s*flex: 1 1 auto;\s*min-height: 0;\s*height: auto;\s*grid-template-rows: minmax\(0, 1fr\) auto;/.test(block)) fail('public/style.css', 'on the Conference layout the tiles take all the height there is (the 55% rule is lifted there) and the toolbar is pinned under them');
      if (!/\.side-column\.call-page > \.side-column-toggle,\s*\.side-column\.call-page \.side-column-splitter-h,\s*\.side-column\.call-page > \.side-column-rail \{\s*display: none;/.test(block)) fail('public/style.css', 'on the Conference layout the fold handle, the call\'s height line and the rail are not drawn');
      if (!/\.side-column\.call-page \.side-column-call-head \.join-call \{\s*display: none;/.test(block)) fail('public/style.css', 'on the Conference layout the title bar\'s Start call is hidden (the large one is there); it stays in the DOM');
      if (!/\.side-column\.call-page > \.side-column-call-empty \{\s*grid-area: empty;/.test(block)) fail('public/style.css', 'on the Conference layout the large Start call has the call\'s area');
      // Its own Call position (step 5): Left turns the two round at the same widths; Above and Below stack them, the chat
      // at a height of its own (no percentage) and the call in the rest; Call only is the fold: the rail, and the call drawn.
      for (const [re, what] of [
        [/\.side-column\.call-page\.conf-right \{\s*grid-template-columns: var\(--side-column-w, 320px\) minmax\(0, 1fr\);\s*grid-template-areas: "chat head" "chat strip" "chat out" "chat empty";/, 'Right of the chat: the chat its own width on the left, the call the rest on the right'],
        [/\.side-column\.call-page > \.side-column-splitter-v \{\s*left: auto;\s*right: calc\(var\(--side-column-w, 320px\) - 4px\);/, 'Beside the chat: the chat\'s edge is its left one, where the call ends'],
        [/\.side-column\.call-page\.conf-right > \.side-column-splitter-v \{\s*right: auto;\s*left: calc\(var\(--side-column-w, 320px\) - 4px\);/, 'Right of the chat: the chat\'s edge is its right one, where the call starts'],
        [/\.side-column\.call-page\.conf-above \{\s*grid-template-columns: minmax\(0, 1fr\);\s*grid-template-rows: auto auto auto minmax\(0, 1fr\) var\(--conf-chat-h, 360px\);\s*grid-template-areas: "head" "strip" "out" "empty" "chat";/, 'Above the chat: one column, the call over the chat, which keeps its own height (--conf-chat-h)'],
        [/\.side-column\.call-page\.conf-above\.in-call:not\(\.call-away\) \{\s*grid-template-rows: auto minmax\(0, 1fr\) auto 0 var\(--conf-chat-h, 360px\);/, 'Above the chat, on the call: the tiles take the height the chat leaves'],
        [/\.side-column\.call-page\.conf-below \{\s*grid-template-columns: minmax\(0, 1fr\);\s*grid-template-rows: var\(--conf-chat-h, 360px\) auto auto auto minmax\(0, 1fr\);\s*grid-template-areas: "chat" "head" "strip" "out" "empty";/, 'Below the chat: one column, the chat over the call'],
        [/\.side-column\.call-page\.conf-below\.in-call:not\(\.call-away\) \{\s*grid-template-rows: var\(--conf-chat-h, 360px\) auto minmax\(0, 1fr\) auto 0;/, 'Below the chat, on the call: the tiles take the height the chat leaves'],
        [/\.side-column\.call-page\.collapsed \{\s*grid-template-columns: minmax\(0, 1fr\) 44px;/, 'Call only: the rail in the chat\'s place on the right and the call in the rest'],
        [/\.side-column\.call-page\.collapsed > \.side-column-rail \{\s*display: flex;\s*grid-area: chat;/, 'Call only: the rail is drawn (its chat button brings the chat back)'],
        [/\.side-column\.call-page\.collapsed > \.side-column-call-head:not\(\[hidden\]\),\s*\.side-column\.call-page\.collapsed:not\(\.call-away\) > \.side-column-strip,\s*\.side-column\.call-page\.collapsed > \.side-column-call-empty:not\(\[hidden\]\),\s*\.side-column\.call-page\.collapsed > \.side-column-call-out:not\(\[hidden\]\) \{\s*display: flex;/, 'Call only: the call\'s parts stay drawn (the column\'s own fold hides them), and what is hidden stays hidden'],
      ]) if (!re.test(block)) fail('public/style.css', what);
      if (/#[0-9a-fA-F]{3,8}\b|rgb\(|hsl\(/.test(block)) fail('public/style.css', 'the Conference layout uses the theme\'s tokens only');
      if (/call-page|view-conference/.test(css.slice(0, from))) fail('public/style.css', 'the Conference layout\'s rules live in one block (nothing of it leaks into the column\'s own rules, so the 55% rule holds everywhere else)');
    }
    if (!/function stripMaxHeight\(columnHeight, chrome = 0\) \{ return Math\.round\(columnHeight \* CALL_MAX_SHARE\) - Math\.round\(chrome\); \}/.test(spaceJs) || !/^\.side-column-chat \{\s*min-height: 45%;/m.test(css)) fail(F, 'the 55% rule holds in the column (stripMaxHeight, the chat\'s 45%): it is lifted on the Conference layout only');
  }
  if (!/\n\.side-column > \.side-column-call-head \{\s*padding-left: 40px;/.test(css)) fail('public/style.css', 'the call title bar clears the column\'s handle (at its top left) past system.css\'s own title bar padding (else the icon sits under the handle)');
  if (!/\.side-column-call-head \.join-call \{[^}]*color: var\(--text-on-accent\);/.test(css) || !/@container \(max-width: \d+px\) \{\s*\.side-column-call-head \.join-call-label \{\s*display: none;/.test(css) || !/\.side-column-call-head \{\s*container-type: inline-size;/.test(css)) fail('public/style.css', 'Start call in the title bar: the accent ink, and in a narrow column its phone alone (its name stays in aria-label)');
  if (/#chat-views \.join-call/.test(css)) fail('public/style.css', 'no rule for Start call in the chat\'s view row any more');
  // The collapsed rail (decision 18, step 10): the call's icon beside the chat's, a real button in the tab order with a name
  // that says the call state as the unread count is said in Chat's, a dot (not the time) while on the call, and a press that
  // shows the call area, never starts a call.
  const railAt = html.indexOf('id="side-column-rail-call"');
  const railBtn = railAt < 0 ? '' : html.slice(html.lastIndexOf('<button', railAt), html.indexOf('</button>', railAt));
  if (!railBtn || !/type="button"/.test(railBtn) || !/aria-label="Show the call"/.test(railBtn) || /tabindex="-1"/.test(railBtn)) fail('public/space.html', 'the rail has the call\'s icon as a real button (#side-column-rail-call, "Show the call", in the tab order)');
  if (!/id="side-column-rail-call-dot" aria-hidden="true" hidden/.test(railBtn) || !/class="sdk-dot"/.test(railBtn)) fail('public/space.html', 'the rail\'s call button carries a dot (.sdk-dot, hidden, said in the button\'s name instead)');
  if (html.indexOf('id="side-column-rail-chat"') > railAt || railAt > html.indexOf('id="side-column-rail-faces"')) fail('public/space.html', 'the rail\'s call icon sits beside the chat\'s, before the faces');
  const railClick = spaceJs.slice(spaceJs.indexOf("columnEl.querySelector('#side-column-rail-call').addEventListener('click'"), spaceJs.indexOf('wireSplitter(columnEl.querySelector(\'#side-column-splitter\')'));
  if (!/setColumnCollapsed\(false\);/.test(railClick) || /joinTheCall|joinCallButton|startCall|call-start/.test(railClick)) fail(F, 'a press on the rail\'s call icon opens the column onto the call area; it never starts or joins a call');
  if (!/#call-more'\);\n\s*if \(!more\?\.closest\('\[hidden\]'\)\) more\?\.focus\(\);/.test(railClick)) fail(F, 'after the rail\'s call icon opens the column the focus goes to the call\'s "..." (the icon is gone; nothing a stray Enter starts)');
  if (!/\.side-column-rail-chat,\n\.side-column-rail-call \{\s*position: relative;\s*width: 32px;\s*height: 32px;/.test(css) || !/\.side-column-rail-call:focus-visible/.test(css) || !/\.side-column-rail-call \.sdk-dot\[hidden\] \{\s*display: none;/.test(css)) fail('public/style.css', 'the rail\'s call icon is drawn as the chat\'s (32px), shows its focus, and its hidden dot is hidden (.sdk-dot sets display)');
  // Run syncRail() against stand-ins: the button is there while the call area is, the dot only on the call (a dot, never the
  // elapsed time), and the name says the state.
  {
    const start = spaceJs.indexOf('function syncRail() {');
    const src = spaceJs.slice(start, spaceJs.indexOf('\n}\n', start) + 2);
    const el = () => ({ hidden: false, textContent: '', attrs: {}, dataset: {}, setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k]; }, replaceChildren() {} });
    const parts = { '#side-column-rail-unread': el(), '#side-column-rail-chat': el(), '#side-column-rail-call': el(), '#side-column-rail-call-dot': el(), '#side-column-rail-faces': el() };
    const run = (state) => {
      const columnEl = { querySelector: (q) => parts[q] };
      const doc = { body: { classList: { contains: () => true } } };
      new Function('columnEl', 'document', 'unread', 'assistantNew', 'tiles', 'inCall', 'callAreaWanted', 'mentionsHere', 'waitingWords', `${src}\nsyncRail();`)(columnEl, doc, state.unread || 0, 0, new Map(), state.inCall, () => state.area, () => state.named || [], (list) => (list.length ? `${list.length} mentions you` : ''));
      return { hidden: parts['#side-column-rail-call'].hidden, dot: parts['#side-column-rail-call-dot'].hidden, name: parts['#side-column-rail-call'].attrs['aria-label'], tip: parts['#side-column-rail-call'].dataset.tip, time: parts['#side-column-rail-call-dot'].textContent };
    };
    const chatRail = (state) => { run({ inCall: false, area: true, ...state }); return [parts['#side-column-rail-unread'].hidden, parts['#side-column-rail-unread'].textContent, parts['#side-column-rail-chat'].attrs['aria-label']]; };
    for (const [state, want] of [[{}, [true, '0', 'Chat']], [{ unread: 12 }, [false, '9+', 'Chat, 12 unread']], [{ unread: 5, named: [1] }, [false, '@1', 'Chat, 5 unread, 1 mentions you']], [{ named: [1] }, [false, '@1', 'Chat, 1 mentions you']]]) {
      if (JSON.stringify(chatRail(state)) !== JSON.stringify(want)) fail(F, `the rail's chat count for ${JSON.stringify(state)}: ${JSON.stringify(chatRail(state))}, not ${JSON.stringify(want)}`);
    }
    const idleRail = run({ inCall: false, area: true });
    const liveRail = run({ inCall: true, area: true });
    const noneRail = run({ inCall: false, area: false });
    if (idleRail.hidden || !idleRail.dot || idleRail.name !== 'Show the call') fail(F, `the rail's call icon, no call: shown, no dot, named "Show the call" (got ${JSON.stringify(idleRail)})`);
    if (liveRail.hidden || liveRail.dot || liveRail.name !== 'Show the call, you are in a call' || liveRail.tip !== liveRail.name) fail(F, `the rail's call icon, on the call: shown, the dot on, and the name says so (got ${JSON.stringify(liveRail)})`);
    if (!noneRail.hidden) fail(F, 'the rail has no call icon where there is no call area (no conference here, Home\'s chat)');
    if (liveRail.time) fail(F, 'the rail shows a dot on the call, not the elapsed time (Thomas, 2026-11-13)');
  }
  // The call at the bottom: the chat first; the strip's line turns round (up grows it).
  if (!/\.side-column\.call-bottom \.side-column-chat \{\s*order: 1;/.test(css)) fail('public/style.css', 'at the bottom of the column the chat comes first');
  if (!/const flipped = \(\) => \(which === 'strip' && columnEl\.classList\.contains\('call-bottom'\)\)/.test(spaceJs)) fail(F, 'with the call at the bottom the strip\'s splitter turns round');
  if (!/\|\| \(which === 'side' && columnEl\.classList\.contains\('call-right'\)\)/.test(spaceJs)) fail(F, 'right of the chat the call\'s line turns round (the call is on the right)');
  if (!/\|\| \(which === 'width' && columnEdgeFlipped\(columnEl\.classList\)\)\n    \|\| \(which === 'work'\)\n[^\n]*\n    \|\| \(which === 'chatH' && columnEl\.classList\.contains\('conf-above'\)\);/.test(spaceJs)) fail(F, 'the chat\'s edge turns round wherever the chat is right of what is beside it (columnEdgeFlipped), the call\'s edge In the workspace turns round (it is the call\'s left), and the chat\'s height line on the Conference layout with the call above it');
}

// Each module's title bar told apart (GitHub #229, public/module-tint.js): the manifest's colour when it names a tint,
// else a stable pick from the id, never gold (the AI's), the same every time; and the stylesheet draws it on the title
// bar's icon (docked, floating and the popped-out page's, all the frame's) from the tint tokens, never a raw colour.
{
  const F = 'public/module-tint.js';
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-check-'));
  const copy = path.join(tmp, 'module-tint.mjs');
  fs.copyFileSync(path.join(ROOT, F), copy);
  const { TINTS, moduleTint } = await import(pathToFileURL(copy).href);
  fs.rmSync(tmp, { recursive: true, force: true });
  if (TINTS.join() !== 'gold,blue,green,teal,purple,red,orange,pink') fail(F, 'the eight tints, in the stylesheet\'s order');
  for (const t of TINTS) if (moduleTint('anything', t) !== t) fail(F, `the manifest's ${t} wins`);
  if (moduleTint('anything', 'mauve') === 'mauve' || moduleTint('anything', null) === null) fail(F, 'a colour that is not a tint, or none, falls back to a pick from the id');
  if (moduleTint('', null) !== null || moduleTint(null) !== null) fail(F, 'no id, no tint');
  const ids = ['assistant', 'stream', 'notes', 'weather', 'dice', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'module-with-a-long-id', 'x1', 'x2'];
  for (const id of ids) {
    const first = moduleTint(id);
    if (first !== moduleTint(id)) fail(F, `${id}: the pick is stable`);
    if (!TINTS.includes(first)) fail(F, `${id}: the pick is one of the tints (got ${first})`);
    if (first === 'gold') fail(F, `${id}: gold is the AI's, never a module's fallback`);
  }
  if (new Set(ids.map((id) => moduleTint(id))).size < 4) fail(F, 'the picks spread over the tints');
  const canvasJs = fs.readFileSync(path.join(ROOT, 'public/canvas.js'), 'utf8');
  // A composite (dest:calendar) carries its main module's colour (composites.js), so the one Calendar keeps the Calendar's tint.
  if (!/const colorOf = \(id\) => \{ const c = compositeById\(id\); const base = c \? c\.main : id; return moduleTint\(base, colors\.get\(base\) \|\| null\); \};/.test(canvasJs)) fail('public/canvas.js', 'a module\'s colour is moduleTint(id, the manifest\'s); a composite\'s is its main module\'s');
  if (!/      tint: colorOf\(m\.id\),\n/.test(canvasJs)) fail('public/canvas.js', 'the floating and the docked window\'s frame carry the module\'s tint');
  const moduleJs = fs.readFileSync(path.join(ROOT, 'public/module.js'), 'utf8');
  if (!/    tint: moduleTint\(mod\.id, mod\.color \|\| null\),\n/.test(moduleJs)) fail('public/module.js', 'the module\'s own page and its popped-out window carry its tint');
  const frameJs = fs.readFileSync(path.join(ROOT, 'public/module-frame.js'), 'utf8');
  if (!/if \(TINT\.test\(opts\.tint \|\| ''\)\) headIcon\.dataset\.tint = opts\.tint;/.test(frameJs)) fail('public/module-frame.js', 'the frame puts a tint (one of the eight names only) on its title bar\'s icon');
  const S = 'public/sdk/system.css';
  const rule = /\.mf-titlebar-icon\[data-tint\] \{([^}]*)\}/.exec(chromeBlock);
  if (!rule) fail(S, 'a rule for the tinted title bar icon (.mf-titlebar-icon[data-tint])');
  else {
    if (!/color: color-mix\(in srgb, var\(--tint\) 62%, var\(--text-primary\)\);/.test(rule[1])) fail(S, 'the title\'s icon takes the tint (the readable mix)');
    if (/#[0-9a-f]{3,8}\b|rgba?\(/i.test(rule[1])) fail(S, 'the title bar\'s accent uses the tint token, never a raw colour');
  }
  if (/\[data-tint\][^{]*\{[^}]*box-shadow/.test(chromeBlock)) fail(S, 'no coloured top edge on the title bar (Thomas, 2026-10-13)');
  if (/\.mf-titlebar\[data-tint\]/.test(css + chromeBlock)) fail(S, 'the title bar has no wash (the Prototype: the title bar\'s deeper surface, the tint on its icon alone)');
}

// The call's toolbar in the always-on column (plan-one-bar.md, step 6; Thomas, 2026-10-13: "Where did all of the other
// conference controls go?"). The column shows the whole toolbar, every control the toolbar had before the column
// (6b5b989), as a wrapping row of at most two rows; what does not fit folds into "..." lowest data-collapse first
// (public/call-toolbar.js), and the stylesheet hides no control there for any other reason.
{
  const html = fs.readFileSync(path.join(ROOT, 'public/space.html'), 'utf8');
  const start = html.indexOf('id="floatbar"');
  const end = html.indexOf('id="floatbar-overflow"');
  const bar = start >= 0 && end > start ? html.slice(start, end) : '';
  if (!bar) fail('public/space.html', 'the call\'s toolbar (#floatbar) is missing');
  const OLD_CONTROLS = ['mic', 'meter', 'deafen', 'cam', 'screen-share', 'layout', 'layout-glyph', 'away-toggle', 'react-toggle', 'floatbar-more', 'hangup'];
  for (const id of OLD_CONTROLS) if (!bar.includes(`id="${id}"`)) fail('public/space.html', `the call's toolbar lost #${id}`);
  for (const g of ['mic', 'audio', 'camera', 'layout']) if (!bar.includes(`data-settings="${g}"`)) fail('public/space.html', `the call's toolbar lost its data-settings="${g}"`);
  for (const id of ['floatbar-overflow', 'react-tray', 'settings', 'mic-select', 'gain', 'gate', 'noise', 'echo', 'agc', 'talk-mode', 'speaker-select', 'master-volume', 'test-speaker', 'cam-select', 'quality', 'mirror', 'background-mode', 'layout-pick']) {
    if (!html.includes(`id="${id}"`)) fail('public/space.html', `the call's settings lost #${id}`);
  }
  const want = { mic: 10, cam: 9, deafen: 7, layout: 6, 'away-toggle': 5, 'screen-share': 4, 'react-toggle': 3 };
  const priorityOf = {};
  let wrapPriority = NaN;
  for (const line of bar.split('\n')) {
    const wrap = line.match(/class="fbtn-wrap" data-collapse="(\d+)"/);
    if (wrap) { wrapPriority = Number(wrap[1]); continue; }
    if (/^\s*<\/div>/.test(line)) { wrapPriority = NaN; continue; } // the group's end
    const id = line.match(/<button[^>]*\bid="([^"]+)"/);
    if (!id) continue;
    const own = line.match(/data-collapse="(\d+)"/);
    priorityOf[id[1]] = own ? Number(own[1]) : wrapPriority; // a group's button takes the group's
  }
  for (const [id, n] of Object.entries(want)) {
    const got = priorityOf[id];
    if (got !== n) fail('public/space.html', `#${id}'s fold priority (data-collapse) is ${got}, want ${n}`);
  }
  // Nothing in the column's stylesheet hides a toolbar control but the fold's own [data-folded].
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = m[1].trim();
    if (!/side-column/.test(selector) || !/floatbar|fbtn|#mic|#cam|#hangup/.test(selector)) continue;
    if (/display\s*:\s*none/.test(m[2]) && !/\[data-folded\]/.test(selector)) fail('public/style.css', `${selector} hides call controls in the column; fold them into "..." instead`);
  }
  if (!/\.floatbar > \[data-folded\]\s*\{[^}]*display:\s*none/.test(css)) fail('public/style.css', 'a folded control ([data-folded]) must be hidden: .floatbar > [data-folded] { display: none }');
  // The fold, as arithmetic: 30px buttons, 6px apart, as in the column's strip.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-check-'));
  const copy = path.join(tmp, 'call-toolbar.mjs');
  fs.copyFileSync(path.join(ROOT, 'public/call-toolbar.js'), copy);
  const { foldCallToolbar, wrapRows, callTitle, callTime, callDuration } = await import(pathToFileURL(copy).href);
  for (const [name, want] of [[undefined, 'Call'], ['', 'Call'], ['Conference', 'Call'], ['  Video  call ', 'Video call'], ['Video chat', 'Video chat']]) {
    if (typeof callTitle !== 'function' || callTitle(name) !== want) fail('public/call-toolbar.js', `callTitle(${JSON.stringify(name)}) should be ${JSON.stringify(want)}`);
  }
  // The time in the call (GitHub #37): mm:ss, h:mm:ss from the first hour; the same as a <time> duration.
  for (const [s, want, iso] of [[0, '00:00', 'PT0S'], [59, '00:59', 'PT59S'], [60, '01:00', 'PT1M0S'], [754, '12:34', 'PT12M34S'], [3599, '59:59', 'PT59M59S'], [3600, '1:00:00', 'PT1H0M0S'], [86400, '24:00:00', 'PT24H0M0S'], [-5, '00:00', 'PT0S']]) {
    if (typeof callTime !== 'function' || callTime(s) !== want) fail('public/call-toolbar.js', `callTime(${s}) should be ${want}`);
    if (typeof callDuration !== 'function' || callDuration(s) !== iso) fail('public/call-toolbar.js', `callDuration(${s}) should be ${iso}`);
  }
  {
    const page = fs.readFileSync(path.join(ROOT, 'public/space.html'), 'utf8');
    const code = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
    const sheet = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
    const stamp = /<span class="call-time nav-text" data-call-time hidden>[^]*?<time aria-live="off" datetime="PT0S">00:00<\/time><\/span>/g;
    if ((page.match(stamp) || []).length !== 2) fail('public/space.html', 'the call time (<time>, aria-live="off", nav-text, hidden) sits in the column\'s titlebar and in the conference\'s own');
    if (!/function startCallTime\(\) \{[^}]*setInterval\(showCallTime, 1000\)/.test(code) || !/inCall = true;\n    startCallTime\(\);/.test(code)) fail('public/space.js', 'the call time starts when this person joins the call (startCallTime), ticking every second');
    if (!/inCall = false;\n  stopCallTime\(\);/.test(code) || !/^function leaveSpaceNow\([^]*?\n  stopCallTime\(\);\n[^]*?\n\}\n/m.test(code) || !/addEventListener\('pagehide', \(\) => \{ clearInterval\(callTimeTimer\); callTimeTimer = null; \}\);/.test(code)) fail('public/space.js', 'the call time stops on leaving and on a lost connection (stopCallTime clears the timer), and its tick on pagehide');
    if (!/addEventListener\('pageshow', \(\) => \{\s*if \(call\.state !== 'connected'\) \{\s*if \(callTimeStart\) stopCallTime\(\);[^]*?if \(!callTimeTimer\) callTimeTimer = setInterval\(showCallTime, 1000\);/.test(code)) fail('public/space.js', 'a page brought back (pageshow) ticks again while the call is connected, and clears the time if not');
    if (!/In the call for \$\{text\}/.test(code)) fail('public/space.js', 'the call time is the titlebar\'s tooltip ("In the call for 12:34")');
    if (!/\.call-time \{[^}]*font-variant-numeric: tabular-nums;/.test(sheet)) fail('public/style.css', 'the call time uses tabular figures');
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  const W = 30;
  const toolbar = ({ share = true, w = W } = {}) => [
    { id: 'mic', width: w, priority: 10 }, { id: 'deafen', width: w, priority: 7 }, { id: 'cam', width: w, priority: 9 },
    { id: 'screen-share', width: w, priority: 4, hidden: !share }, { id: 'layout', width: w, priority: 6 },
    { id: 'away-toggle', width: w, priority: 5 }, { id: 'react-toggle', width: w, priority: 3 },
    { id: 'settings-toggle', width: w, priority: 2 },
    { id: 'floatbar-more', width: w, priority: null, hidden: true }, { id: 'hangup', width: w, priority: null },
  ];
  const foldCases = [
    ['the default 320px column (308px of row): nothing folds', { items: toolbar(), width: 308, gap: 6 }, []],
    ['the narrowest column (220px, 208px of row): two rows, nothing folds', { items: toolbar(), width: 208, gap: 6 }, []],
    ['a 160px row: the two least important fold, Settings first', { items: toolbar(), width: 160, gap: 6 }, ['settings-toggle', 'react-toggle']],
    ['a 120px row: then Share your screen and Away', { items: toolbar(), width: 120, gap: 6 }, ['settings-toggle', 'react-toggle', 'screen-share', 'away-toggle']],
    ['a 90px row: the microphone, the camera, "..." and Leave stay', { items: toolbar(), width: 90, gap: 6 }, ['settings-toggle', 'react-toggle', 'screen-share', 'away-toggle', 'layout', 'deafen']],
    ['no screen share in this browser: it takes no space in the row and never folds', { items: toolbar({ share: false }), width: 130, gap: 6 }, ['settings-toggle', 'react-toggle', 'away-toggle']],
    ['44px buttons at the narrowest column: folds into "..."', { items: toolbar({ w: 44 }), width: 208, gap: 6 }, ['settings-toggle', 'react-toggle']],
    ['one row asked for: more folds', { items: toolbar(), width: 308, gap: 6, rows: 1 }, ['settings-toggle', 'react-toggle']],
    ['nothing can fit: everything that folds folds, never Leave the call', { items: toolbar(), width: 10, gap: 6 }, ['settings-toggle', 'react-toggle', 'screen-share', 'away-toggle', 'layout', 'deafen', 'cam', 'mic']],
  ];
  for (const [name, input, wantFold] of foldCases) {
    try { assert.deepEqual(foldCallToolbar(input), wantFold); } catch { fail('public/call-toolbar.js', `${name}: got ${JSON.stringify(foldCallToolbar(input))}, want ${JSON.stringify(wantFold)}`); }
  }
  for (const [widths, width, gap, rows] of [[[30, 30, 30], 102, 6, 1], [[30, 30, 30], 101, 6, 2], [[], 100, 6, 0], [[200], 100, 6, 1]]) {
    if (wrapRows(widths, width, gap) !== rows) fail('public/call-toolbar.js', `wrapRows(${JSON.stringify(widths)}, ${width}, ${gap}) is ${wrapRows(widths, width, gap)}, want ${rows}`);
  }
}

// A call control's settings caret (.fbtn-caret: Microphone settings, Camera settings, Call position, ...) sits in its
// button's corner and never over its centre, so a click in the middle is always the main action (QA, 2026-10-14: in a
// 500px column the 16px caret covered a 30px button's centre, and a click on the microphone opened its settings). The
// caret box is read from the stylesheet, every rule that sizes or places it, and tried against every size the call's
// buttons take (--action-btn-h for .fbtn, the 38px default, 34px compact, 30px tiny, 40px on a phone).
{
  const F = 'public/style.css';
  const px = (body, prop) => { const m = body.match(new RegExp(`(?:^|[;\\s{])${prop}\\s*:\\s*(-?\\d+(?:\\.\\d+)?)px`)); return m ? Number(m[1]) : null; };
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1].trim(), body: m[2] }));
  const caretRules = rules.filter((r) => r.selector.split(',').some((s) => /\.fbtn-caret\s*$/.test(s.trim())));
  const base = caretRules.find((r) => r.selector === '.fbtn-caret');
  if (!base) fail(F, '.fbtn-caret must have its own rule (its size and corner)');
  else {
    const box0 = { w: px(base.body, 'width'), h: px(base.body, 'height'), top: px(base.body, 'top'), right: px(base.body, 'right') };
    if (Object.values(box0).some((v) => v === null)) fail(F, `.fbtn-caret must set width, height, top and right in px (got ${JSON.stringify(box0)})`);
    if (box0.w > 12 || box0.h > 12) fail(F, `.fbtn-caret is at most 12px square (got ${box0.w}x${box0.h})`);
    if (!/pointer-events\s*:\s*none/.test(base.body) && !/overflow\s*:\s*hidden/.test(base.body)) fail(F, '.fbtn-caret clips its glyph (overflow: hidden), so its hit area is its own box');
    const boxes = [['.fbtn-caret', box0]];
    for (const r of caretRules) {
      if (r === base) continue;
      const b = { w: px(r.body, 'width') ?? box0.w, h: px(r.body, 'height') ?? box0.h, top: px(r.body, 'top') ?? box0.top, right: px(r.body, 'right') ?? box0.right };
      if (/display\s*:\s*none/.test(r.body) || ['width', 'height', 'top', 'right'].every((p) => px(r.body, p) === null)) continue;
      boxes.push([r.selector, b]);
    }
    const sizes = new Set([38, 34, 30, 40]);
    for (const r of rules) if (/\.fbtn\b/.test(r.selector)) { const v = px(r.body, '--action-btn-h'); if (v !== null) sizes.add(v); }
    for (const [sel, b] of boxes) {
      for (const size of sizes) {
        const c = size / 2;
        const left = size - b.right - b.w;
        const covers = c >= left && c <= size - b.right && c >= b.top && c <= b.top + b.h;
        if (covers) fail(F, `${sel}: a ${b.w}x${b.h} caret at top ${b.top}px, right ${b.right}px covers the centre of a ${size}px call button; keep it in the corner`);
      }
    }
  }
}

// A screen share's lift survives a phone's width (QA, 2026-10-14): placeBuiltins() ends the lift on the way to a phone
// and, back in the column, must ask the module (def.shareLift) and lift it again while a screen is shared (or put it back
// when the share ended meanwhile). space.js's conference answers from its tiles (a tile-screen), as syncShareLift does.
{
  const canvasJs = fs.readFileSync(path.join(ROOT, 'public/canvas.js'), 'utf8');
  const spaceJs = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const start = canvasJs.indexOf('function placeBuiltins()');
  const place = canvasJs.slice(start, canvasJs.indexOf('\n  }\n', start));
  const intoColumn = place.slice(place.indexOf('if (want)'), place.indexOf('} else {', place.indexOf('openBuiltinIn(def, \'column\'')));
  if (!/def\.shareLift[\s\S]*liftBuiltin\(def\.id, Boolean\(def\.shareLift\(\)\)\)/.test(intoColumn)) fail('public/canvas.js', 'placeBuiltins() must lift the conference again when a screen tile exists (liftBuiltin(def.id, Boolean(def.shareLift()))) after putting it back in the column');
  const conf = spaceJs.slice(spaceJs.indexOf("canvas.registerBuiltin({\n  id: 'conference'"), spaceJs.indexOf("canvas.registerBuiltin({\n  id: 'chat'"));
  if (!/shareLift: \(\) => !callFillsNow\(\) && screenShared\(\)/.test(conf)) fail('public/space.js', 'the conference must answer shareLift from its screen tiles (screenShared)');
  if (!/const screenShared = \(\) => \[\.\.\.tiles\.values\(\)\]\.some\(\(t\) => t\.classList\.contains\('tile-screen'\)\)/.test(spaceJs)) fail('public/space.js', 'screenShared() is whether a tile-screen exists');
  if (!/const sharing = screenShared\(\);/.test(spaceJs.slice(spaceJs.indexOf('function syncShareLift()')))) fail('public/space.js', 'syncShareLift() and the canvas ask the same screenShared()');
}

// GitHub #268: on a phone the phone layout wins over Window Mode. Floating windows stayed over the phone's menu and its
// tab bar when the window was narrowed: the resize only moved the conference and the chat (placeBuiltins), and the
// floating layer (25) was above the top bar (20, its menu inside) and the tab bar (not positioned).
{
  const canvasJs = fs.readFileSync(path.join(ROOT, 'public/canvas.js'), 'utf8');
  const C = 'public/canvas.js';
  const S = 'public/style.css';
  // The z-order: every rule inside an @media (max-width: 640px) block, comments out, by brace matching.
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const phoneRules = [];
  for (let at = plain.indexOf('@media (max-width: 640px)'); at !== -1; at = plain.indexOf('@media (max-width: 640px)', at + 1)) {
    let i = plain.indexOf('{', at) + 1;
    const from = i;
    for (let depth = 1; depth && i < plain.length; i += 1) depth += plain[i] === '{' ? 1 : plain[i] === '}' ? -1 : 0;
    for (const m of plain.slice(from, i - 1).matchAll(/([^{}]+)\{([^{}]*)\}/g)) phoneRules.push({ selector: m[1].trim(), body: m[2] });
  }
  const wideRules = [...plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1].trim(), body: m[2] }));
  const zOf = (list, selector) => { const r = list.filter((x) => x.selector === selector && /z-index:/.test(x.body)).pop(); return r ? r.body.match(/z-index:\s*([^;]+)/)[1].trim() : null; };
  const zMenu = Number((plain.match(/--z-menu:\s*(\d+)/) || [])[1]);
  // The layer tokens (system.css, Foundations): var(--z-*), and the one step under the bars, calc(var(--z-bar) - 1).
  const zTok = (n) => { const m = sysCss.match(new RegExp(`--z-${n}:\\s*(\\d+);`)); return m ? Number(m[1]) : NaN; };
  const num = (v) => {
    if (v === 'var(--z-menu)') return zMenu;
    const t = /^var\(--z-([a-z]+)\)$/.exec(v || ''); if (t) return zTok(t[1]);
    const c = /^calc\(var\(--z-([a-z]+)\) - (\d+)\)$/.exec(v || ''); if (c) return zTok(c[1]) - Number(c[2]);
    return Number(v);
  };
  const layerPhone = num(zOf(phoneRules, '.module-layer') ?? zOf(wideRules, '.module-layer'));
  const topbar = num(zOf(phoneRules, '.topbar') ?? zOf(wideRules, '.topbar'));
  const tabbarRule = phoneRules.filter((r) => r.selector === 'body.in-space .subnav' && /z-index:/.test(r.body)).pop();
  const tabbar = tabbarRule ? num(tabbarRule.body.match(/z-index:\s*([^;]+)/)[1].trim()) : NaN;
  if (!(layerPhone < topbar)) fail(S, `on a phone the floating layer (z-index ${layerPhone}) must be under the top bar and its menu (${topbar})`);
  if (!tabbarRule || !/position:\s*(relative|sticky|fixed|absolute)/.test(tabbarRule.body)) fail(S, 'on a phone the tab bar (body.in-space .subnav) must be positioned, with a z-index, to stack over the floating layer');
  if (!(tabbar > layerPhone)) fail(S, `on a phone the tab bar (z-index ${tabbar}) must be above the floating layer (${layerPhone})`);
  if (!(tabbar < zMenu)) fail(S, `on a phone the tab bar (z-index ${tabbar}) must stay under an editor's lift and the menus (--z-menu, ${zMenu})`);
  if (num(zOf(wideRules, '.module-layer:has(.module-editor-lifted)')) !== zTok('dialog')) fail(S, 'the floating layer rises to the dialog layer (var(--z-dialog)) while it holds a lifted editor');
  // Dock at a phone's width: the resize moves the floating modules (placeForWidth) before a box is fitted to the new width.
  // fitResized(doc) is the resize's body: the window's resize runs it (bindDoc), and so does a change of the canvas's width
  // alone (canvas.resized(): the left nav folding, plan-left-nav-layout.md, step 5).
  const bind = canvasJs.slice(canvasJs.indexOf('  function fitResized(doc) {'), canvasJs.indexOf('  bindDoc(document);'));
  if (!/addEventListener\('resize', \(\) => fitResized\(doc\)\);/.test(bind)) fail(C, 'the window\'s resize runs fitResized(doc)');
  if (!/resized: \(\) => fitResized\(canvas\.ownerDocument\),/.test(canvasJs)) fail(C, 'canvas.resized() runs the resize\'s own path for the canvas\'s window');
  const crossing = bind.indexOf('placeForWidth(narrow)');
  if (crossing === -1 || crossing > bind.indexOf('for (const p of opened.values())')) fail(C, 'the resize must call placeForWidth(narrow) as it crosses the phone line, before the floating boxes are fitted to the new width');
  if (!/if \(narrow !== lastNarrow\) \{ lastNarrow = narrow; placeBuiltins\(\); update\(\); \}/.test(bind)) fail(C, 'the resize still moves the conference and the chat (placeBuiltins) as it crosses the phone line');
  const start = canvasJs.indexOf('  function placeForWidth(narrow) {');
  const pfw = canvasJs.slice(start, canvasJs.indexOf('\n  }\n', start));
  if (start === -1) fail(C, 'placeForWidth(narrow) is missing');
  const toPhone = pfw.slice(0, pfw.indexOf('const back ='));
  if (!/p\.mode === 'float' && supports\(p, 'dock'\)/.test(toPhone) || !/moveModule\(p\.id, 'dock'\)/.test(toPhone) || !/phoneDocked:/.test(toPhone)) fail(C, 'placeForWidth() docks every floating module that can dock at a phone\'s width, marking it phoneDocked');
  if (!/stopWaiting\(p\)/.test(toPhone)) fail(C, 'placeForWidth() docks a module waiting for a column at a phone\'s width');
  if (/remember\(|persist\(/.test(pfw.replace(/setArrangeMode\(arrangeMode\(\)\)/, ''))) fail(C, 'placeForWidth() remembers nothing: the phone\'s docking keeps each module\'s mode and box for a wider window');
  // Restore when wide: in Window Mode the phone-docked ones float again (at their remembered box or cells), and an arrangement chosen on the phone is put on.
  const toWide = pfw.slice(pfw.indexOf('const back ='));
  if (!/arrangeMode\(\) === 'window' \? mods\.filter\(\(p\) => p\.phoneDocked && p\.mode === 'dock' && supports\(p, 'float'\)\)/.test(toWide) || !/moveModule\(p\.id, 'float'\)/.test(toWide)) fail(C, 'placeForWidth() floats the phone-docked modules again when wide, in Window Mode');
  if (!/if \(arrangeOnWide\) \{ arrangeOnWide = false; setArrangeMode\(arrangeMode\(\)\); \}/.test(toWide)) fail(C, 'placeForWidth() puts an arrangement chosen on a phone on the canvas when wide');
  const arrange = canvasJs.slice(canvasJs.indexOf('  function setArrangeMode(mode) {'), canvasJs.indexOf('  function dockAll() {'));
  if (!/arrangeOnWide = isNarrow\(\);/.test(arrange)) fail(C, 'setArrangeMode() on a phone keeps the choice for when the window is wide (arrangeOnWide)');
  const box = canvasJs.slice(canvasJs.indexOf('  function openModuleFloating(m, reuse) {'), canvasJs.indexOf('  function openModuleDocked('));
  if (!/place\(floater, saved\[m\.id\]\?\.box \|\|/.test(box) || !/if \(snapping\(m\.id\)\) snapOntoGrid\(m\.id, floater\);/.test(box)) fail(C, 'a module floating again opens at its remembered box, or its cells while the grid is on');
}

// The page on the live stream (plan-realtime-optional-livekit.md, step 2): entering opens GET /api/live, and who is here,
// the conference's "Not in a call" list and Start or Join call read its presence, not the call's participants. The
// page's own block (space.js, "the live stream" to its end) runs here against a stand-in EventSource and a stand-in call
// whose participants disagree with the stream, with public/space-live.js itself.
{
  const F = 'public/space.js';
  const spaceJs = fs.readFileSync(path.join(ROOT, F), 'utf8');
  const fn = (name, end = '\n}\n') => { const at = spaceJs.indexOf(name); return at === -1 ? '' : spaceJs.slice(at, spaceJs.indexOf(end, at) + end.length); };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-check-'));
  const copy = path.join(tmp, 'space-live.mjs');
  fs.copyFileSync(path.join(ROOT, 'public/space-live.js'), copy);
  const liveMod = await import(pathToFileURL(copy).href);
  fs.rmSync(tmp, { recursive: true, force: true });
  const { createTypingSender, createTypingList } = await import('../public/chat-typing.js');
  const from = spaceJs.indexOf('// --- the live stream (space-live.js');
  const to = spaceJs.indexOf('// --- end the live stream ---');
  try {
    assert.ok(from > -1 && to > from, 'space.js has the live stream block');
    const block = spaceJs.slice(spaceJs.indexOf('\n', from), to);
    const paint = fn('function paintJoinCall(');
    assert.ok(paint, 'paintJoinCall()');
    // The stand-ins.
    const sources = [];
    class FakeES {
      constructor(url) { this.url = url; this.h = {}; this.closed = false; sources.push(this); }
      addEventListener(type, f) { this.h[type] = f; }
      close() { this.closed = true; }
      say(data) { this.h.message({ data: JSON.stringify(data) }); }
      drop() { this.h.error({}); }
    }
    const timers = [];
    const patches = [];
    let probeStatus = 0;
    const verb = { textContent: '' };
    const joinCallButton = { querySelector: () => verb, setAttribute() {}, dataset: {} };
    const lkRemote = new Map([['lk-only', { identity: 'lk-only', name: 'Only at LiveKit', attributes: { call: 'on' } }]]);
    const env = {
      // The block also holds who is typing: the real chat-typing.js, with only the row (drawn into the DOM) stood in.
      createTypingSender,
      createTypingList,
      createTypingRow: () => ({ draw() {} }),
      openLiveStream: (o) => liveMod.openLiveStream({ ...o, EventSourceImpl: FakeES, schedule: (f, ms) => { timers.push({ f, ms }); return timers.length; }, cancel: () => {} }),
      liveStreamUrl: liveMod.liveStreamUrl,
      peopleFromPresence: liveMod.peopleFromPresence,
      api: async (method, url, body) => { patches.push({ method, url, body }); return { ok: true }; },
      guestToken: null,
      me: { key: 'me', displayName: 'Me Myself' },
      call: { remoteParticipants: lkRemote },
      tiles: new Map(),
      showAway: () => {},
      fetchStatus: () => probeStatus,
      joinCallButton,
      synced: 0,
      FakeES,
      chats: [],
      catchUps: 0,
      painted: [],
      nudges: [],
      kicked: 0,
      dashPeople: 0,
    };
    const run = new Function('env', `
      const { openLiveStream, liveStreamUrl, peopleFromPresence, api, guestToken, call, tiles, showAway, joinCallButton } = env;
      const { createTypingSender, createTypingList, createTypingRow } = env;
      const $ = () => null; const spacePortraitUrl = () => ''; const imgUrl = () => '';
      let me = env.me; let inCall = false; let callSpace = null; const noteLeftAway = () => {}; const callEnded = (data) => env.nudges.push(data); let tapPending = false; let isAway = false; let awayMessage = ''; const guestPass = '';
      const fetch = async () => { const status = env.fetchStatus(); return { status, ok: status === 200, json: async () => ({ error: 'no such space' }) }; };
      const console = { debug() {} };
      function syncCallControl() { env.synced += 1; paintJoinCall(); }
      const EventSource = env.FakeES;
      let chatStream = '';
      function paintChatConn() { env.painted.push(chatStream); }
      function liveChatNotice(data) { env.chats.push(data); }
      function catchUpLiveChat() { env.catchUps += 1; }
      function asideNudge(data) { env.nudges.push(data); }
      function bringNudge(data) { env.nudges.push(data); } // Bring everyone here (check-bring-everyone has the rest)
      function workspaceNudge() {} // a shared workspace changed (check-workspace-notice has the rest)
      function sayWhere() {} // the tab, said on each ready (check-layout-presence)
      function myWhere() { return null; }
      const spaceDash = { people() { env.dashPeople += 1; } }; // the Dashboard head follows who is here (check-space-dashboard has the rest)
      const entered = true; // livePeople reads my tab only once entered
      function leaveKicked() { env.kicked += 1; }
      ${block}
      ${paint}
      return {
        openLive, closeLive, sayPresence, livePeople, liveOthersOnCall, presenceState,
        set inCall(v) { inCall = v; callSpace = v ? { id: 's1' } : null; }, set callSpace(v) { callSpace = v; }, set isAway(v) { isAway = v; }, set awayMessage(v) { awayMessage = v; },
        get saying() { return liveSaying; },
      };
    `)(env);
    const settle = async () => { for (let i = 0; i < 5; i += 1) await run.saying; await new Promise((r) => setImmediate(r)); };
    run.openLive('s1');
    assert.equal(sources.length, 1, 'entering opens one live stream');
    assert.equal(sources[0].url, '/api/live?space=s1', 'GET /api/live for the space');
    assert.deepEqual(run.livePeople().map((p) => [p.key, p.you]), [['me', true]], 'before the first presence, who is here is just you (never the call\'s participants)');
    run.sayPresence({ away: true });
    await settle();
    assert.equal(patches.length, 0, 'nothing is said before ready (ready says it all)');
    sources[0].say({ type: 'ready', you: 'me', space: 's1', stream: 'st-1' });
    await settle();
    assert.equal(patches.length, 0, 'ready with nothing to say sends nothing');
    assert.equal(env.painted.at(-1), 'live', 'Chat\'s status line hears the stream is live');
    assert.equal(env.catchUps, 0, 'the first ready catches nothing up');
    // The chat (step 3): every chat event, with its space, goes to the page's chat; nothing over the call.
    sources[0].say({ type: 'chat', space: 's1', id: 'aaaaaaaaaaaa', text: 'hi', by: 'zed', who: 'Zed' });
    sources[0].say({ type: 'chat-delete', space: 's2', id: 'aaaaaaaaaaaa' });
    sources[0].say({ type: 'chat-picture', space: 's1', id: 'bbbbbbbbbbbb', mime: 'image/png', data: '' });
    sources[0].say({ type: 'chat', id: 'cccccccccccc' }); // no space: not one of ours
    assert.deepEqual(env.chats.map((d) => [d.type, d.space]), [['chat', 's1'], ['chat-delete', 's2'], ['chat-picture', 's1']], 'the live stream\'s chat events reach the chat, each with its space');
    sources[0].say({ type: 'presence', space: 's1', people: [
      { key: 'me', name: 'Me Myself', onCall: false, away: false, awayMessage: '' },
      { key: 'zed', name: 'Zed', onCall: false, away: true, awayMessage: 'lunch' },
      { key: 'bo', name: 'Bo', onCall: true, away: false, awayMessage: '' },
    ] });
    assert.deepEqual(run.livePeople().map((p) => [p.key, p.you, p.onCall]), [['me', true, false], ['bo', false, true], ['zed', false, false]], 'who is here is the stream\'s people: you first, then by name, with who is on the call');
    assert.deepEqual(run.liveOthersOnCall().map((p) => p.key), ['bo'], '"Not in a call" lists the stream\'s people on the call, not the call\'s participants');
    assert.ok(env.synced > 0, 'a presence event redraws who is here, the note and Join call (syncCallControl)');
    assert.ok(env.dashPeople > 0, 'a presence event tells the Dashboard who is here (spaceDash.people)');
    assert.equal(verb.textContent, 'Join', 'someone on the call (on the stream): Join call');
    sources[0].say({ type: 'presence', space: 's1', people: [{ key: 'me', name: 'Me Myself', onCall: false }] });
    assert.equal(verb.textContent, 'Start', 'nobody else on the call (whatever the call\'s participants say): Start call');
    // Saying my state: the PATCH, on this stream, in order.
    run.inCall = true;
    run.sayPresence({ onCall: true });
    run.isAway = true; run.awayMessage = 'brb';
    run.sayPresence({ away: true, awayMessage: 'brb' });
    await settle();
    assert.deepEqual(patches.map((p) => [p.method, p.url, p.body]), [
      ['PATCH', '/api/spaces/s1/presence', { onCall: true, stream: 'st-1' }],
      ['PATCH', '/api/spaces/s1/presence', { away: true, awayMessage: 'brb', stream: 'st-1' }],
    ], 'the page says on the call and away with PATCH /api/spaces/:id/presence, naming its stream, in order');
    assert.deepEqual(run.livePeople()[0], { key: 'me', name: 'Me Myself', you: true, onCall: true, away: false, awayMessage: '', layout: null }, 'my own "on the call" is the page\'s say until the stream echoes it');
    // A drop after it was live: tried again after 2 seconds; the new stream's ready says the whole state again.
    patches.length = 0;
    sources[0].drop();
    await settle();
    assert.equal(sources[0].closed, true, 'a dropped stream is closed');
    assert.deepEqual(timers.map((t) => t.ms), [2000], 'and opened again after 2 seconds');
    timers.shift().f();
    assert.equal(sources.length, 2, 'a new stream');
    sources[1].say({ type: 'ready', you: 'me', space: 's1', stream: 'st-2' });
    await settle();
    assert.deepEqual(patches.map((p) => p.body), [{ onCall: true, away: true, awayMessage: 'brb', stream: 'st-2' }], 'its ready says the state again, on the new stream');
    assert.equal(env.catchUps, 1, 'and the chat catches up on what it missed (nothing is replayed)');
    assert.ok(env.painted.includes('reconnecting'), 'the drop said Reconnecting in Chat\'s status line');
    // A drop before it ever opened: asked again; a refusal ends it, anything else backs off 4, 8 ... seconds.
    sources[1].drop();
    await settle();
    timers.shift().f();
    probeStatus = 0;
    sources[2].drop();
    await settle();
    assert.deepEqual(timers.map((t) => t.ms), [4000], 'a stream that did not open waits longer each time');
    timers.shift().f();
    probeStatus = 403;
    sources[3].drop();
    await settle();
    assert.equal(timers.length, 0, 'a refusal (403) is not tried again');
    // Leaving closes it, and nothing is tried again.
    run.openLive('s2');
    assert.equal(sources[4].url, '/api/live?space=s2', 'another space: another stream');
    run.closeLive();
    assert.equal(sources[4].closed, true, 'leaving closes the stream');
    assert.deepEqual(run.livePeople().map((p) => p.key), ['me'], 'and forgets who was there');
    sources[4].drop();
    await settle();
    assert.equal(timers.length, 0, 'a closed stream is not opened again');
    run.openLive('s3');
    sources[5].say({ type: 'ready', you: 'me', space: 's3', stream: 'st-3' });
    sources[5].say({ type: 'removed', reason: 'access', error: 'you are not in that space' });
    assert.equal(sources[5].closed, true, '`removed` ends the stream');
    assert.equal(timers.length, 0, 'for good');
    assert.equal(env.painted.at(-1), 'paused', 'and Chat\'s status line says live updates are paused');
    assert.equal(env.kicked, 0, 'the access gone is not a kick: the space stays open');
    // The asides' nudges (step 4) come on the stream, and a kick leaves the space.
    run.openLive('s4');
    sources[6].say({ type: 'aside-pull', spaceId: 'a9', byOwner: true, private: false, from: 'Boss' }); // before ready: not yet
    sources[6].say({ type: 'ready', you: 'me', space: 's4', stream: 'st-4' });
    for (const type of ['aside-pull', 'aside-started', 'aside-recall', 'aside-return']) sources[6].say({ type, spaceId: 'a9' });
    sources[6].say({ type: 'aside-pull' }); // no spaceId: not one
    sources[6].say({ type: 'aside-pull', spaceId: null }); // nor null, for any but a return or a recall
    sources[6].say({ type: 'aside-return' });
    sources[6].say({ type: 'aside-return', spaceId: null }); // the space the aside came from is gone: Home
    sources[6].say({ type: 'aside-recall', spaceId: null }); // ended by an owner, with no space to go back to: Home
    sources[6].say({ type: 'aside-started', private: true }); // a private one, to someone not in it
    sources[6].say({ type: 'aside-started', private: false }); // an ordinary one always names itself
    assert.deepEqual(env.nudges.map((d) => [d.type, d.spaceId]), [['aside-pull', 'a9'], ['aside-started', 'a9'], ['aside-recall', 'a9'], ['aside-return', 'a9'], ['aside-return', null], ['aside-recall', null], ['aside-started', undefined]], 'each aside nudge reaches asideNudge, once the stream is live');
    sources[6].say({ type: 'removed', reason: 'kicked' });
    assert.deepEqual([sources[6].closed, env.kicked, timers.length], [true, 1, 0], 'a kick ends the stream for good and leaves the space (leaveKicked)');
    // Home: a stream in no space, for Home's chat.
    run.openLive(null);
    assert.equal(sources[7].url, '/api/live', 'Home opens GET /api/live with no space');
    run.closeLive();
    // Entering waits on the first ready (step 5): it is kept then; a refusal before it breaks it with the server's
    // sentence, which entering says on Home, and the stream is not said paused; closing it first lets the entry give way.
    const entering = run.openLive('s5');
    sources[8].say({ type: 'ready', you: 'me', space: 's5', stream: 'st-5' });
    assert.equal(await entering, undefined, 'the first ready lets the entry in');
    const painted = env.painted.length;
    probeStatus = 404;
    const refusedEntry = run.openLive('s6');
    sources[9].drop();
    await assert.rejects(refusedEntry, /^Error: no such space$/, 'a refusal before ready is the entry\'s error, in the server\'s words');
    assert.ok(!env.painted.slice(painted).includes('paused'), 'and is not said as paused live updates');
    const givenWay = run.openLive('s7');
    run.closeLive();
    await assert.rejects(givenWay, (err) => err.closed === true, 'closed before ready: the entry gives way');
    // Away on a call in s8 and moving to s9 (GitHub #1929): the first stream stays open, unheard, until the next has said I am on that call.
    run.openLive('s8');
    const last = () => sources.at(-1);
    const old = last();
    old.say({ type: 'ready', you: 'me', space: 's8', stream: 'st-8' });
    run.isAway = true; run.awayMessage = 'brb'; run.callSpace = { id: 's8' };
    env.nudges.length = 0; patches.length = 0;
    run.closeLive({ hold: true });
    run.openLive('s9');
    assert.equal(old.closed, false, 'the stream I leave stays open while the next one opens');
    old.say({ type: 'aside-pull', spaceId: 'a9' });
    assert.equal(env.nudges.length, 0, 'what it still says is left alone');
    last().say({ type: 'ready', you: 'me', space: 's9', stream: 'st-9' });
    await settle();
    assert.deepEqual(patches.at(-1), { method: 'PATCH', url: '/api/spaces/s8/presence', body: { onCall: true, away: true, awayMessage: 'brb', stream: 'st-9' } }, 'the new stream says I am Away on the call of the space I left');
    assert.equal(old.closed, true, 'and then the old one closes');
    last().say({ type: 'call-ended', reason: 'kicked' });
    last().say({ type: 'call-ended', spaceId: 's8', reason: 'kicked' });
    assert.deepEqual(env.nudges.map((d) => [d.type, d.spaceId]), [['call-ended', 's8']], 'call-ended reaches the page, with the space it names');
  } catch (err) {
    fail(F, `the page must read who is here from the live stream and say its state there: ${err.message}`);
  }
  // Where the page opens, reads and writes it.
  if (!/await liveOpened\(openLive\(spaceId\)\);/.test(fn('async function join(')) || !/await liveOpened\(openLive\(joinedId\)\);/.test(fn('async function joinAsGuest('))) fail(F, 'entering a space is opening its live stream and waiting for its answer (join(), joinAsGuest())');
  if (!/\n  closeLive\(\{ hold: Boolean\(callSpace\) \}\);/.test(fn('function leaveSpaceNow(')) || /closeLive|leaveSpaceNow/.test(spaceJs.slice(spaceJs.indexOf('.on(RoomEvent.Disconnected, () => {'), spaceJs.indexOf("// The page's own end of the call")))) fail(F, 'leaving the space (leaveSpaceNow) closes the live stream; the call ending never leaves the space');
  // Hanging up is the call only: the call service disconnected, the space and its live stream kept (step 5).
  const stopBody = fn('async function stopCall(');
  // Hang up from Home, with no space: the stream there was for the call, and closes once the server has heard.
  const HOME_STREAM = "if (!entered && liveStream && !liveSpaceId) { const home = liveStream; liveSaying.then(() => { if (liveStream === home && !callSpace) closeLive(); }); }";
  if (!stopBody.includes(HOME_STREAM) || !/const ending = disconnectCall\(\);/.test(stopBody) || /closeLive|leaveSpaceNow|forgetSpace/.test(stopBody.replace(HOME_STREAM, ''))) fail(F, 'stopCall() (Hang up) disconnects from the call service only; the page stays in the space');
  if (!/sayPresence\(\{ onCall: false/.test(stopBody)) fail(F, 'hanging up says off the call on the live stream');
  const moveBody = fn('async function reconnectTo(');
  const goneHome = moveBody.indexOf('if (!spaceId) return landOnHome();');
  if (goneHome < 0 || goneHome < moveBody.indexOf('leaveSpaceNow(') || goneHome > moveBody.indexOf('await join(')) fail(F, 'back from an aside whose space is gone (no space named): leaves, then Home, entering nothing');
  if (!(moveBody.indexOf('leaveSpaceNow(') > -1 && moveBody.indexOf('leaveSpaceNow(') < moveBody.indexOf('await join('))) fail(F, 'moving (reconnectTo) leaves this space, then enters the next');
  if (!/if \(endingCall > 0 \|\| unloading \|\| !callSpace\) return;/.test(spaceJs)) fail(F, 'the call\'s Disconnected is nothing more when this page ended the call (disconnectCall)');
  if (!/sayPresence\(\{ onCall: true,/.test(fn('async function startCall('))) fail(F, 'startCall() says onCall: true on the live stream');
  if (!/sayPresence\(\{ onCall: false, away: false, awayMessage: '' \}\)/.test(fn('async function stopCall('))) fail(F, 'stopCall() says onCall: false, and away ended, on the live stream');
  if (!/sayPresence\(\{ away: on,/.test(fn('async function sendAway('))) fail(F, 'sendAway() says away and its message on the live stream');
  for (const name of ['function syncWhoIsInCall(', 'function paintJoinCall(']) {
    const body = fn(name);
    if (!/liveOthersOnCall\(\)/.test(body) || /remoteParticipants/.test(body)) fail(F, `${name.slice(9)}...) reads the live stream (liveOthersOnCall()), never the call's participants`);
  }
  if (!/const whoHere = createWhoHere\(\{\n\s*people: livePeople,/.test(spaceJs)) fail(F, 'who is here reads the live stream (createWhoHere({ people: livePeople }))');
  if (/RoomEvent\.Participant(Connected|Disconnected|AttributesChanged), syncCallControl/.test(spaceJs)) fail(F, 'who is here, the note and Join call follow the live stream, not the call\'s participant events');
  // Step 4: the asides' nudges and the kick come on the live stream, never the call's data channel.
  if (/topic === 'aside-|'aside-(pull|started|recall|return)' &&/.test(spaceJs) || !/onAside: now\(asideNudge\),/.test(spaceJs)) fail(F, 'the asides\' nudges come on the live stream (onAside: asideNudge), not the call\'s DataReceived');
  if (!/if \(reason === 'kicked'\) return leaveKicked\(\);/.test(spaceJs)) fail(F, 'a kick\'s `removed` on the live stream leaves the space (leaveKicked)');
}

// Layouts for everyone are shapes (plan-layout-picker.md, step 6): the maker's line on a shared row (sharedRowNotice, pure),
// the first visit's shared default loaded as a shape, and the picker's composite parts from the canvas.
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-shared-'));
  fs.copyFileSync(path.join(ROOT, 'public/snap-grid.js'), path.join(tmp, 'snap-grid.mjs'));
  fs.writeFileSync(path.join(tmp, 'layouts.mjs'), fs.readFileSync(path.join(ROOT, 'public/layouts.js'), 'utf8').replace("from '/snap-grid.js'", "from './snap-grid.mjs'"));
  const { sharedRowNotice } = await import(pathToFileURL(path.join(tmp, 'layouts.mjs')).href);
  fs.rmSync(tmp, { recursive: true, force: true });
  const F = 'public/layouts.js';
  const names = { todo: 'To-do', polls: 'Polls', vault: 'Vault', documents: 'Documents', calendar: 'Calendar' };
  const opts = { nameOf: (id) => names[id], roleWord: (r) => ({ moderator: 'moderators', member: 'members', guest: 'guests' })[r], space: 'trip' };
  const cases = [
    [['documents', 'todo', null], { todo: { roles: ['guest'] } }, "Guests won't see To-do."],
    [['todo', 'polls', 'documents'], { todo: { roles: ['guest', 'member'] }, polls: { roles: ['member', 'guest'] } }, "Members and guests won't see To-do and Polls."],
    [['todo', 'vault', 'polls'], { todo: { roles: ['guest'] }, vault: { off: true }, polls: { roles: ['guest'] } }, "Guests won't see To-do and Polls. Vault is off in this trip, so nobody sees it."],
    [['documents', null], { todo: { roles: ['guest'] } }, ''], // a module not in the layout says nothing
    [['documents'], {}, ''],
    [['documents'], null, ''], // no cantOpen (a member, a guest): nothing
    [['todo'], { todo: { roles: [] } }, ''],
    [['todo', 'polls'], { todo: { off: true }, polls: { off: true } }, 'To-do and Polls are off in this trip, so nobody sees them.'],
    [['__proto__'], { }, ''],
    // To-do and the Calendar (server e951ca77): with the Calendar on, To-do folds into it and cantOpen judges it by the
    // Calendar's rights, so a guest who reads the Calendar gets no To-do entry and the row says nothing about it.
    [['documents', 'todo'], { budget: { roles: ['guest'] } }, ''],
    // The Calendar off: To-do is its own module, and the row names it; the Calendar's own entry says nothing unless an area names it.
    [['documents', 'todo'], { todo: { roles: ['guest'] }, calendar: { off: true } }, "Guests won't see To-do."],
    [['calendar', 'todo'], { todo: { roles: ['guest'] }, calendar: { off: true } }, "Calendar is off in this trip, so nobody sees it. Guests won't see To-do."], // in area order
  ];
  for (const [areas, cantOpen, want] of cases) {
    const got = sharedRowNotice(areas, cantOpen, opts);
    if (got !== want) fail(F, `sharedRowNotice(${JSON.stringify(areas)}, ${JSON.stringify(cantOpen)}) says ${JSON.stringify(got)}, not ${JSON.stringify(want)}`);
  }
  // A maker's names from the server (GET .../layouts `names`, beside cantOpen; 20c9723b): a module that is off reads by its name.
  const served = { research: 'Research' };
  if (sharedRowNotice(['research'], { research: { off: true } }, { nameOf: (id) => served[id], space: 'trip' }) !== 'Research is off in this trip, so nobody sees it.') fail(F, 'sharedRowNotice: a module that is off reads by the name the server sends a maker');
  // A member or a guest has no cantOpen (and so no names): nothing is said.
  if (sharedRowNotice(['research'], null, { nameOf: (id) => served[id] }) !== '') fail(F, 'sharedRowNotice: nothing without cantOpen');
  // A name the page gives is shown as text; an id with no name is shown as the id.
  if (sharedRowNotice(['odd'], { odd: { roles: ['guest'] } }, { roleWord: () => 'guests' }) !== "Guests won't see odd.") fail(F, 'sharedRowNotice: a module with no name is named by its id');
  const canvasJs = fs.readFileSync(path.join(ROOT, 'public/canvas.js'), 'utf8');
  const C = 'public/canvas.js';
  if (!/if \(shared\) return \{ start: isShapeLayout\(shared\) \? \{ shape: shared\.shape, areas: shared\.areas\.slice\(\) \} : null, base:/.test(fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8'))) fail('public/space.js', 'a shared workspace opens from its shape (startOf), with the version it was arranged from as the base');
  if (!/if \(layout && typeof layout\.shape === 'string'\) return loadShape\(layout\);/.test(canvasJs)) fail(C, 'loadLayout() sends a shape to loadShape()');
  if (!/compositeParts: \(\) => compositePartsHere\(\),/.test(canvasJs)) fail(C, 'the canvas answers the composite parts here, for the picker\'s stacked areas');
}

// The locked canvas (plan-shared-workspaces.md, decisions 3 and 4, step 4): a shared or module workspace adds, closes and floats
// nothing. The one rule (public/locked-workspace.js), run as the server runs it; the route that refuses with it, in-process; and
// the few places in canvas.js and space.js that read the locked state.
{
  const F = 'public/locked-workspace.js';
  const { createRequire } = await import('node:module');
  const req = createRequire(import.meta.url);
  const rule = req('../public/locked-workspace.js');
  const compDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-canvas-locked-'));
  fs.copyFileSync(path.join(ROOT, 'public/composites.js'), path.join(compDir, 'composites.mjs')); // the page's table, as an ES module
  const { COMPOSITES } = await import(pathToFileURL(path.join(compDir, 'composites.mjs')).href);
  fs.rmSync(compDir, { recursive: true, force: true });
  const mains = Object.fromEntries(COMPOSITES.map((c) => [c.id, c.main]));
  const same = (a, b, what) => { try { assert.deepEqual(a, b); } catch { fail(F, `${what}: ${JSON.stringify(a)}, not ${JSON.stringify(b)}`); } };
  // What a workspace holds, from its start: a shape's areas (empty ones left out), else what a module's workspace names.
  same(rule.holdsOf({ shape: 'tall-split', areas: ['documents', null, 'polls'] }), ['documents', 'polls'], 'a shape holds its areas');
  same(rule.holdsOf({ modules: [{ id: 'calendar', mode: 'dock' }] }), ['calendar'], "a module's workspace holds the module");
  same(rule.holdsOf({ shape: 'one', areas: [null] }), [], 'an empty area holds nothing');
  same(rule.holdsOf(null), [], 'no start holds nothing');
  same(rule.holdsOf({ modules: [] }), [], 'the Conference holds nothing');
  // Resize, reorder and stack: the open list of what it holds, in any order, with the column's conference and chat, is taken.
  const holds = ['documents', 'polls', 'calendar'];
  for (const open of [['documents', 'polls'], ['polls', 'documents'], ['chat', 'documents'], ['conference', 'chat', 'polls', 'dest:calendar'], [], ['documents']]) {
    if (rule.lockedProblem({ open, modules: { documents: { mode: 'dock', dockW: 400, stack: 'abc', at: 0, h: 0.5 } } }, holds, mains) !== null) fail(F, `${JSON.stringify(open)} is a resize or reorder, taken`);
  }
  if (rule.lockedProblem(null, holds, mains) !== null) fail(F, 'forgetting the arrangement is taken');
  if (rule.lockedProblem({ placed: true }, holds, mains) !== null) fail(F, 'an arrangement with no open list opens nothing');
  // Opening a module it does not hold is refused, with the one sentence.
  for (const open of [['documents', 'budget'], ['dest:map'], ['research']]) {
    if (rule.lockedProblem({ open }, holds, mains) !== 'This workspace is locked: you can resize and reorder its {modules} only.') fail(F, `${JSON.stringify(open)} opens a module: refused`);
  }
  if (rule.lockedProblem({ open: ['dest:calendar'] }, holds, {}) === null) fail(F, 'a composite counts only through the composites table');
  same(rule.keepHeld(['chat', 'budget', 'documents', 'dest:calendar'], holds, mains), ['chat', 'documents', 'dest:calendar'], 'keepHeld keeps the workspace\'s own, in order');
  if (rule.isHeld('__proto__', holds, mains) || rule.isHeld('constructor', [], {})) fail(F, 'no inherited name reads as held');
  // The server reads the composites from its own table: the same ids and mains as the page's.
  const server = req('../server/layout-shapes.js');
  same(Object.fromEntries(server.COMPOSITES.map((c) => [c.id, c.main])), mains, "the server's composite ids are the page's");

  // The route: PUT .../workspaces/:id/arrangement, in-process (server/workspaces.js mountWorkspaces with a stand-in app and store).
  const { mountWorkspaces } = req('../server/workspaces.js');
  const routes = new Map();
  const app = new Proxy({}, { get: (_, verb) => (url, handler) => routes.set(`${verb.toUpperCase()} ${url}`, handler) });
  const written = [];
  const locked = { at: new Map([['lshared1', '1700000000000'], ['calendar', null]]), shown: ['lshared1', 'calendar'], holds: new Map([['lshared1', ['documents', 'polls']], ['calendar', ['calendar']]]), composites: mains };
  mountWorkspaces(app, {
    store: () => ({ workspaces: { arrange: (space, me, id, arrangement) => { written.push([id, arrangement]); return { id, at: 1, arrangement }; } } }),
    spaceFor: () => ({ who: { user: { key: 'pat' } }, space: { id: 's1' } }),
    shapeOptions: () => ({}),
    locked: () => locked,
    word: (w, o) => (o?.many ? `${w}s` : w),
  });
  const put = routes.get('PUT /api/spaces/:id/workspaces/:workspaceId/arrangement');
  const send = (id, body) => { let status = 200; let json = null; put({ params: { id: 's1', workspaceId: id }, body }, { status(c) { status = c; return this; }, json(j) { json = j; return this; } }); return { status, json }; };
  const LOCKED = 'This workspace is locked: you can resize and reorder its modules only.';
  const R = 'server/workspaces.js';
  let r = send('lshared1', { arrangement: { open: ['polls', 'documents'], modules: { polls: { dockW: 320 } } } });
  if (r.status !== 200) fail(R, `a reorder and resize of a shared workspace is taken (${r.status})`);
  r = send('lshared1', { arrangement: { open: ['documents', 'budget'] } });
  if (r.status !== 400 || r.json?.error !== LOCKED) fail(R, `a shared workspace's arrangement that opens a module is refused with the locked sentence (${r.status} ${JSON.stringify(r.json)})`);
  r = send('calendar', { arrangement: { open: ['dest:calendar', 'chat'] } });
  if (r.status !== 200) fail(R, `a module's workspace takes its composite (${r.status})`);
  r = send('calendar', { arrangement: { open: ['dest:calendar', 'polls'] } });
  if (r.status !== 400 || r.json?.error !== LOCKED) fail(R, "a module's workspace refuses another module");
  r = send('lshared1', { arrangement: null });
  if (r.status !== 200) fail(R, 'forgetting is taken');
  r = send('wabc123', { arrangement: { open: ['budget', 'research'] } });
  if (r.status !== 200) fail(R, "one the person added is theirs: it is not locked");
  same(written.map((w) => w[0]), ['lshared1', 'calendar', 'lshared1', 'wabc123'], 'only what was taken was written');

  // The page: one `locked` state, read where a module is added, closed or floated.
  const src = fs.readFileSync(path.join(ROOT, 'public/canvas.js'), 'utf8');
  const C = 'public/canvas.js';
  const need = [
    ["import '/locked-workspace.js';", 'the one rule, the server\'s copy'],
    ["const arrangeMode = () => (saved.__mode === 'window' && !locked ? 'window' : 'panel');", 'a locked workspace is always Panel Mode'],
    ["if (locked && want === 'window') return;", 'no Windows mode'],
    ["if (locked && mode === 'float' && mod.kind === 'module') return;", 'nothing floats'],
    ['if (locked) out.window = false;', 'no Open as a window in the title bar\'s menu'],
    ["out.popout = true;", 'Open in its own window stays'],
    ["if (e.id === 'close') return heldHere(id) ? undefined : closeModule(id);", 'a held module is not closed'],
    ['p.frame.setTitlebar({ close })', 'and its title bar has no Close'],
    ['chooser: !guest && !locked', 'no empty area\'s chooser'],
    ['if (locked) return lockedMenuEntries();', 'a locked tab\'s menu'],
    ['for (const r of moduleRows(navList())) tab(', 'a phone\'s tabs are the one module list (moduleRows, primary-nav.js), which never adds one'],
    ['      locked,\n      unread:', 'and the list is told the workspace is locked'],
    ['body.arrangement.open = keepHeld(body.arrangement.open, lockedHolds, COMPOSITE_MAINS);', 'what is written is what the server takes'],
    ["if (!mod?.waiting || locked) return;", 'a waiting module keeps waiting'],
  ];
  for (const [text, what] of need) if (!src.includes(text)) fail(C, `the locked canvas: ${what}`);
  // The rule itself, in the one list (plan-left-nav-layout.md, step 6): a locked workspace lists only what is open in it.
  if (!fs.readFileSync(path.join(ROOT, 'public/primary-nav.js'), 'utf8').includes("if (s && (!locked || isOpen.has(s.id))) add(s, 'module');")) fail('public/primary-nav.js', 'the locked canvas: a phone\'s tabs never add one');
  const lockedMenu = src.slice(src.indexOf('  function lockedMenuEntries() {'), src.indexOf('  let menuTrigger = null;'));
  if (/Open for you|radio: true|setArrangeMode|arrangeItems/.test(lockedMenu)) fail(C, 'a locked tab\'s menu has no Open for you and no choice of the arrange mode');
  const lockedArrange = src.slice(src.indexOf('  function lockedArrangeItems() {'), src.indexOf('  function menuEntries() {'));
  for (const label of ["'Clean up'", "'Unstack all'", 'undoArrange.label']) if (!lockedArrange.includes(label)) fail(C, `a locked tab's menu offers ${label}`);
  const spaceJs = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  if (!spaceJs.includes('const isLockedTab = (id) => Boolean(findLayout(id) || findSystemLayout(id));')) fail('public/space.js', 'a shared or module workspace is locked, for everyone');
  if (!/base: null, locked: true \};\n  return \{ start: null, base: null, locked: false \};/.test(spaceJs)) fail('public/space.js', 'startOf says whether the workspace is locked');
  if (/layoutBase|rebaseLayout|placeModified|layout-modified/.test(spaceJs)) fail('public/space.js', 'a locked workspace shows no "Modified": the mark is gone with its code (GitHub #1509)');
}

if (problems.length) {
  console.error(`check-canvas: ${problems.length} problem(s)\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log('check-canvas: OK');
