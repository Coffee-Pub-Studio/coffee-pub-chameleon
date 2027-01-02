#!/usr/bin/env node
/*
 * check-nav.mjs -- the nav-bar registry's rules, run without a browser.
 *
 * public/nav-bar.js is what both nav bars draw from (documentation/plans/plan-nav.md, "Modules register into the
 * bars"). Its ordering (groups by groupOrder, tools by order, the bands), its visibility rule and the cleaning of a
 * module's registration are pure, so this runs them in node and fails when any of them drifts.
 *
 *   node tools/check-nav.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

// The page's file is plain ES module syntax under a .js name; node wants .mjs to load it without a warning, so it is
// imported from a temporary copy (the same way check-syntax.mjs parses the pages).
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nav-check-'));
const copy = path.join(tmp, 'nav-bar.mjs');
fs.copyFileSync(path.join(ROOT, 'public/nav-bar.js'), copy);
const { arrange, isVisible, cleanModuleTools, bandOf, BANDS, DEFAULT_ORDER, phoneZones, tabBarZones, phoneTabs, phoneFold, TAB_MIN, TAB_GAP, PHONE_BAR_MAX, isShown, foldSteps, foldCount, fitWidth, register, nav: navApi } = await import(pathToFileURL(copy).href);
// Who is here (Online, the space bar's left zone) gives way before the bar folds; its fitting and its reading of the live
// stream's presence (space-live.js) are pure.
const peopleCopy = path.join(tmp, 'space-people.mjs');
fs.copyFileSync(path.join(ROOT, 'public/space-people.js'), peopleCopy);
fs.copyFileSync(path.join(ROOT, 'public/space-people.js'), path.join(tmp, 'space-people.js')); // space-card.js and primary-nav.js import the card's face count from beside them
const { facesThatFit, hereWords, MAX_FACES } = await import(pathToFileURL(peopleCopy).href);
const liveCopy = path.join(tmp, 'space-live.mjs');
fs.copyFileSync(path.join(ROOT, 'public/space-live.js'), liveCopy);
const { peopleFromPresence, liveRetryDelay, liveStreamUrl } = await import(pathToFileURL(liveCopy).href);
// Whether the conference may show (the call service, the environment's switch, the permission): Join the call runs it.
const opensCopy = path.join(tmp, 'opens-with.mjs');
fs.copyFileSync(path.join(ROOT, 'public/opens-with.js'), opensCopy);
fs.copyFileSync(path.join(ROOT, 'public/layout-ids.js'), path.join(tmp, 'layout-ids.js')); // opens-with.js and primary-nav.js import the one list from beside them
const { conferenceAllowed } = await import(pathToFileURL(opensCopy).href);
// The primary nav's pure parts (plan-primary-nav.md, step 2): the profile menu by role, the switcher, the bell, the breadcrumb.
const primaryCopy = path.join(tmp, 'primary-nav.mjs');
fs.copyFileSync(path.join(ROOT, 'public/primary-nav.js'), primaryCopy);
const { profileEntries, seesUpdates, mayMakeSpace, hostConsoleUrl, switcherEntries, switchPick, bellState, crumbSegments, anchorSegments, phoneBarRows, pageOpens, isHere, steppedOut, asidePlaceholder, whereWords, destinationTools, layoutTabs, moduleRows, tabOverflow, layoutIconChoices, gridStep, openAddress, readOpenAddress, tileRefTarget, hashPanel } = await import(pathToFileURL(primaryCopy).href);
// The left nav's pure parts (plan-left-nav-layout.md, step 4): its name and the module rows it draws.
const spaceNavCopy = path.join(tmp, 'space-nav.mjs');
fs.copyFileSync(path.join(ROOT, 'public/space-nav.js'), spaceNavCopy);
fs.copyFileSync(path.join(ROOT, 'public/space-card.js'), path.join(tmp, 'space-card.js')); // the cards and the deck it draws, imported from beside it
const { NAV_KEY, NAV_FOLD_QUERY, readNavFold, navFolded, foldWords, menuCaretHtml, FIND_FROM, findMatches } = await import(pathToFileURL(spaceNavCopy).href);
const { menuMoreHtml } = await import(pathToFileURL(path.join(path.dirname(spaceNavCopy), 'space-card.js')).href);
// The phone's More (phone-more.js): its order and a space's words.
for (const f of ['phone-more.js', 'bottom-sheet.js', 'sheet-history.js', 'host-menu.js', 'menu-flyout.js']) fs.writeFileSync(path.join(tmp, f), fs.readFileSync(path.join(ROOT, 'public', f), 'utf8').replace(/from '\//g, "from './"));
const { moreOrder, spaceLine } = await import(pathToFileURL(path.join(tmp, 'phone-more.js')).href);
// The server's presence by membership (plan-primary-nav.md, step 3), so the pages' reading is held against the real answer.
const { presenceView } = createRequire(import.meta.url)('../server/presence-view.js');
fs.rmSync(tmp, { recursive: true, force: true });

let n = 0;
const test = (name, fn) => {
  try {
    fn();
    n += 1;
  } catch (err) {
    console.error(`check-nav: ${name}\n  ${err.message}`);
    process.exit(1);
  }
};
const ids = (groups) => groups.map((g) => g.map((t) => t.id));
// The status strip's block of style.css (status-strip:start to :end).
const stripCssOf = (css) => css.slice(css.indexOf('/* status-strip:start'), css.indexOf('/* status-strip:end */'));

test('the space bar on a phone: the "..." follows the module tabs in the left zone, so the keyboard order is the screen order', () => {
  const click = () => {};
  const byZone = {
    left: [{ id: 'module-chooser', group: 'modules', order: 1, zone: 'left' }, { id: 'm:x', group: 'people', groupOrder: 2, order: 1, zone: 'left' }],
    right: [{ id: 'rejoin-call', order: 52, zone: 'right', onClick: click }, { id: 'subnav-more', group: 'leave', order: 998, afterTabs: true, zone: 'right' }, { id: 'leave-space', group: 'leave', groupOrder: 999, order: 999, zone: 'right', onClick: click }],
  };
  const z = tabBarZones(byZone);
  const ids = [...arrange(z.left), ...arrange(z.right)].flat().map((t) => t.id);
  assert.deepEqual(ids, ['module-chooser', 'subnav-more', 'm:x', 'rejoin-call', 'leave-space']);
  assert.deepEqual(tabBarZones({ left: [], right: [{ id: 'x', order: 1 }] }), { left: [], right: [{ id: 'x', order: 1 }] }, 'a tool that does not say afterTabs stays');
});

test('the bands: 1-10 core, 11-50 secondary, 51-100 utility, 101-998 a module, 999 last', () => {
  assert.equal(bandOf(1), 'core');
  assert.equal(bandOf(10), 'core');
  assert.equal(bandOf(11), 'secondary');
  assert.equal(bandOf(50), 'secondary');
  assert.equal(bandOf(51), 'utility');
  assert.equal(bandOf(100), 'utility');
  assert.equal(bandOf(101), 'module');
  assert.equal(bandOf(998), 'module');
  assert.equal(bandOf(999), 'last');
  assert.equal(bandOf(0), null);
  assert.equal(bandOf(1000), null);
  assert.equal(bandOf(DEFAULT_ORDER), 'module', 'a tool that names no order lands in the module band');
});

test('tools sort by order inside a group, ties by registration', () => {
  const groups = arrange([
    { id: 'c', order: 3, seq: 1 },
    { id: 'a', order: 1, seq: 2 },
    { id: 'b2', order: 2, seq: 4 },
    { id: 'b1', order: 2, seq: 3 },
  ]);
  assert.deepEqual(ids(groups), [['a', 'b1', 'b2', 'c']]);
});

test('groups sort by groupOrder; a group that names none takes its first tool\'s order', () => {
  const groups = arrange([
    { id: 'leave', group: 'leave', groupOrder: 999, order: 999, seq: 1 },
    { id: 'mod-x', group: 'mod:own', order: 500, seq: 2 }, // no groupOrder: 500
    { id: 'snap', group: 'space', groupOrder: 1, order: 2, seq: 3 },
    { id: 'dock', group: 'space', order: 1, seq: 4 }, // shares the group's groupOrder
  ]);
  assert.deepEqual(ids(groups), [['dock', 'snap'], ['mod-x'], ['leave']]);
});

test('the smallest groupOrder any tool of a group names wins for the group', () => {
  const groups = arrange([
    { id: 'p', group: 'g1', groupOrder: 40, order: 1, seq: 1 },
    { id: 'q', group: 'g1', groupOrder: 5, order: 2, seq: 2 },
    { id: 'r', group: 'g2', groupOrder: 20, order: 1, seq: 3 },
  ]);
  assert.deepEqual(ids(groups), [['p', 'q'], ['r']]);
});

test('the system stays ahead of a module without coordinating numbers', () => {
  const system = [
    { id: 'dock-all', group: 'space', groupOrder: 1, order: 1, seq: 1 },
    { id: 'fullscreen-toggle', group: 'space', order: 11, seq: 2 },
    { id: 'leave-space', group: 'leave', groupOrder: 999, order: 999, seq: 3 },
  ];
  const mod = cleanModuleTools('calendar', [
    { id: 'today', icon: 'calendar-day', label: 'Today', order: 1 }, // asks for 1, gets the band's floor
    { id: 'add', icon: 'plus', label: 'Add', order: 5000, groupOrder: 1 },
  ]);
  const groups = arrange([...system, ...mod.map((t, i) => ({ ...t, seq: 10 + i }))]);
  assert.deepEqual(ids(groups), [['dock-all', 'fullscreen-toggle'], ['calendar:today', 'calendar:add'], ['leave-space']]);
  assert.equal(mod[0].order, BANDS.module[0]);
  assert.equal(mod[1].order, BANDS.module[1]);
  assert.equal(mod[1].groupOrder, BANDS.module[0]);
});

test('visible: left out means shown; a boolean; a function; a throwing function counts as shown', () => {
  assert.equal(isVisible({}), true);
  assert.equal(isVisible({ visible: false }), false);
  assert.equal(isVisible({ visible: true }), true);
  assert.equal(isVisible({ visible: () => 0 }), false);
  assert.equal(isVisible({ visible: () => 'yes' }), true);
  assert.equal(isVisible({ visible: () => { throw new Error('bug'); } }), true);
});

test('hidden tools keep their place in the order, so showing one again moves nothing', () => {
  const groups = arrange([
    { id: 'a', order: 1, seq: 1 },
    { id: 'b', order: 2, visible: false, seq: 2 },
    { id: 'c', order: 3, seq: 3 },
  ]);
  assert.deepEqual(ids(groups), [['a', 'b', 'c']]);
});

test('a module\'s tools are namespaced: ids and groups carry the module id, and the module band clamps orders', () => {
  const [t] = cleanModuleTools('todo', [{ id: 'mine', icon: 'list-check', label: 'My tasks', group: 'views', title: 'Only my tasks' }]);
  assert.equal(t.id, 'todo:mine');
  assert.equal(t.own, 'mine');
  assert.equal(t.group, 'todo:views');
  assert.equal(t.bar, 'secondary');
  assert.equal(t.zone, 'right');
  assert.equal(t.order, DEFAULT_ORDER);
  assert.equal(t.groupOrder, DEFAULT_ORDER);
  assert.equal(t.visible, true);
  assert.equal(t.title, 'Only my tasks');
  const [u] = cleanModuleTools('todo', [{ id: 'all', icon: 'list', label: 'All', zone: 'middle', order: 200, groupOrder: 150, toggleable: true, active: true, badge: 3, visible: false }]);
  assert.equal(u.zone, 'right', 'a module tool naming the middle lands in the right zone, not refused (plan-two-zone-nav.md)');
  assert.equal(u.order, 200);
  assert.equal(u.groupOrder, 150);
  assert.equal(u.toggleable, true);
  assert.equal(u.active, true);
  assert.equal(u.badge, 3);
  assert.equal(u.visible, false);
  assert.equal(u.group, 'todo:own');
});

test('a module cannot name another module\'s or the system\'s ids', () => {
  assert.throws(() => cleanModuleTools('todo', [{ id: 'calendar:today', icon: 'x', label: 'x' }]), /letters, digits and hyphens/);
  const [t] = cleanModuleTools('todo', [{ id: 'leave-space', icon: 'x', label: 'x' }]);
  assert.equal(t.id, 'todo:leave-space', 'the system\'s leave-space is untouched: the module\'s tool is its own');
});

test('a registration needs an id, an icon and a label, once each', () => {
  assert.throws(() => cleanModuleTools('m', [{ icon: 'x', label: 'x' }]), /needs an id/);
  assert.throws(() => cleanModuleTools('m', [{ id: 'a', label: 'x' }]), /needs an icon/);
  assert.throws(() => cleanModuleTools('m', [{ id: 'a', icon: 'x' }]), /needs a label/);
  assert.throws(() => cleanModuleTools('m', [{ id: 'a', icon: 'x', label: 'x' }, { id: 'a', icon: 'y', label: 'y' }]), /twice/);
  assert.throws(() => cleanModuleTools('m', 'nope'), /list/);
  assert.throws(() => cleanModuleTools('m', Array.from({ length: 13 }, (_, i) => ({ id: `t${i}`, icon: 'x', label: 'x' }))), /at most 12/);
});

test('href: a path on this server or an https address, nothing else', () => {
  assert.equal(cleanModuleTools('m', [{ id: 'a', icon: 'x', label: 'x', href: '/modules/m' }])[0].href, '/modules/m');
  assert.equal(cleanModuleTools('m', [{ id: 'a', icon: 'x', label: 'x', href: 'https://example.org/' }])[0].href, 'https://example.org/');
  assert.throws(() => cleanModuleTools('m', [{ id: 'a', icon: 'x', label: 'x', href: 'javascript:alert(1)' }]), /href/);
  assert.throws(() => cleanModuleTools('m', [{ id: 'a', icon: 'x', label: 'x', href: '//evil.example/' }]), /href/);
  assert.throws(() => cleanModuleTools('m', [{ id: 'a', icon: 'x', label: 'x', href: 'http://example.org/' }]), /href/);
});

test('a module never chooses a bar: bar: \'primary\' and system: true are ignored, not refused; the tool is a Workspace tool of the right zone (the registry puts it where the page put the Workspace\'s toolbar)', () => {
  const tool = { id: 'a', icon: 'x', label: 'x', bar: 'primary', system: true };
  const [t] = cleanModuleTools('m', [tool]);
  assert.equal(t.bar, 'secondary', 'placed like any other tool');
  assert.equal(t.zone, 'right');
  assert.equal(t.workspace, 'only', 'a Workspace tool: shown on the Workspace view, in the top bar wider than a phone');
  assert.ok(!('system' in t), 'system is not carried');
  const [u] = cleanModuleTools('m', [{ ...tool, zone: 'middle' }], { allowPrimary: true });
  assert.equal(u.bar, 'secondary', 'even with the old option passed, nothing reaches the top bar');
  assert.equal(u.zone, 'right');
  // plan-two-zone-nav.md, step 5: every module tool goes in the space bar's right zone, where it can fold; `zone` is not read.
  for (const zone of ['left', 'middle', 'right', 'nowhere', undefined]) assert.equal(cleanModuleTools('m', [{ id: 'a', icon: 'x', label: 'x', zone }])[0].zone, 'right', `zone ${zone}: the right zone`);
  const navSrc = fs.readFileSync(path.join(ROOT, 'public/nav-bar.js'), 'utf8');
  const hostSrc = fs.readFileSync(path.join(ROOT, 'public/module-host.js'), 'utf8');
  assert.ok(!/allowPrimary/.test(navSrc + hostSrc), 'allowPrimary is gone from nav-bar.js and module-host.js');
  assert.ok(!/contextInfo\.module\.nav/.test(hostSrc), 'module-host.js no longer reads the manifest\'s surfaces.page.nav');
});

test('on a phone the primary bar folds: the left stays, the bell stays (phone: \'bar\'), and everything else goes into the menu, your picture too', () => {
  const t = (id, zone, extra = {}) => ({ id, bar: 'primary', zone, ...extra });
  const byZone = {
    left: [t('topbar-crumb', 'left', { order: 2 })],
    right: [t('menu-home', 'right', { order: 2 }), t('notifications-bell', 'right', { order: 90, phone: 'bar' }), t('whoami-link', 'right', { group: 'you', order: 999 }), t('account-profile', 'right', { group: 'you', order: 999 })],
  };
  const z = phoneZones(byZone);
  assert.deepEqual(z.left.map((run) => run.map((x) => x.id)), [['topbar-crumb']], 'the left zone stays');
  assert.deepEqual(z.bar.map((run) => run.map((x) => x.id)), [['notifications-bell']], 'only the bell stays in the bar, in the phone\'s place (#core-nav)');
  assert.deepEqual(z.right.map((run) => run.map((x) => x.id)), [[], ['menu-home', 'whoami-link', 'account-profile']], 'everything else from the right, without the bell, in the menu (the first run, a left tool that says phone: \'menu\', is empty here)');
  assert.ok(!('middle' in z), 'no middle zone (plan-two-zone-nav.md)');
  // The registry's rule (plan-one-bar.md, step 8): left-zone tools that say phone: 'menu' are the menu's first entries,
  // their own run ahead of the right zone's; the switcher stays in the row (the phase chip is not in the top bar: it is
  // the status strip's, plan-space-status-strip.md). No space tool says it any more
  // (the views became layout tabs, plan-layout-views.md step 3), but the rule stays the registry's.
  const inSpace = {
    left: [t('space-switcher', 'left', { group: 'where', order: 9.5 }), t('topbar-crumb', 'left', { group: 'where', order: 10 }), t('menu-first-a', 'left', { group: 'views', groupOrder: 12, order: 1, phone: 'menu' }), t('menu-first-b', 'left', { group: 'views', groupOrder: 12, order: 2, phone: 'menu' })],
    right: [t('menu-environment', 'right', { group: 'menu-where', groupOrder: 1, order: 1 }), t('notifications-bell', 'right', { order: 90, phone: 'bar' }), t('whoami-link', 'right', { group: 'you', order: 999 })],
  };
  const s = phoneZones(inSpace);
  assert.deepEqual(s.left.map((run) => run.map((x) => x.id)), [['space-switcher', 'topbar-crumb']], 'the row: the switcher (the stylesheet hides the breadcrumb beside it)');
  assert.deepEqual(s.bar.map((run) => run.map((x) => x.id)), [['notifications-bell']], 'the bell');
  assert.deepEqual(s.right.map((run) => run.map((x) => x.id)), [['menu-first-a', 'menu-first-b'], ['menu-environment', 'whoami-link']], 'the phone: \'menu\' tools first, then the menu\'s own entries');
  assert.deepEqual(phoneZones(inSpace), s, 'the same answer for the same input');
  const navSrc = fs.readFileSync(path.join(ROOT, 'public/nav-bar.js'), 'utf8');
  assert.match(navSrc, /place: el\.querySelector\(':scope > \.nav-middle'\)/, 'the top bar\'s #core-nav is where the phone\'s bell is drawn');
  const brand = fs.readFileSync(path.join(ROOT, 'public/brand.js'), 'utf8');
  assert.match(brand, /id: 'notifications-bell'[^\n]*phone: 'bar'/, 'the bell says phone: \'bar\'');
  assert.ok(!/spaces-slot|spaces-link|spaces-switch/.test(brand), 'no page has the Spaces slot (GitHub #2191): the bar is the same everywhere, the left column is the switcher');
  assert.match(brand, /for \(const \[t, visible\] of \[\[menu, \(\) => inMenuOnly\(\) && !inSpace && !menuDrawer && placeOn\(id, placeChoice\(\)\)\]\]\)/, 'the environment\'s Calendar and Map leave the phone menu in a space (the tab bar holds the space\'s Calendar and Map as their composites) and while the menu holds the left column\'s drawer (its places are the column\'s: plan-left-nav-cards.md, "Phone"), and show only while the person keeps them on (Model 6)');
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  assert.ok(!/phone: 'menu'/.test(space), 'the space page registers no views for the phone\'s menu (plan-layout-views.md, step 3): the tab bar reaches Calendar and Map');
  assert.match(navSrc, /right: \[byZone\.left\.filter\(toMenu\), byZone\.right\.filter\(\(t\) => !stays\(t\)\)\]/, 'the menu\'s first run is the left zone\'s phone: \'menu\' tools');
  assert.match(navSrc, /if \(phoneNow && bar === 'primary'\) \{\n\s*for \(const t of tools\.values\(\)\) \{\n[^\n]*\n\s*try \{ t\.fit\(Infinity\); \}/, 'on a phone every fitting tool of the top bar is whole again (the layout tabs are never left folded)');
  const src = fs.readFileSync(path.join(ROOT, 'public/nav-bar.js'), 'utf8') + fs.readFileSync(path.join(ROOT, 'public/brand.js'), 'utf8');
  assert.ok(!/keepOnPhone/.test(src), 'keepOnPhone is gone: nothing stays in the bar on a phone');
});

test('a divider only separates groups that show something: a tool hidden by its owner (your picture, for a guest) counts as not shown', () => {
  const hidden = new Set(['whoami-link']);
  const hiddenOf = (t) => hidden.has(t.id);
  const you = [{ id: 'whoami-link' }, { id: 'account-profile', visible: () => false }, { id: 'account-sign-out', visible: false }];
  assert.equal(you.some((t) => isShown(t, hiddenOf)), false, 'a guest\'s "you" group shows nothing, so no divider goes before it');
  hidden.clear();
  assert.equal(isShown(you[0], hiddenOf), true, 'shown again once its owner shows it');
  assert.equal(isShown({ id: 'x', visible: true }, () => true), true, 'a tool with `visible` follows it, not the element');
  const src = fs.readFileSync(path.join(ROOT, 'public/nav-bar.js'), 'utf8');
  assert.match(src, /shown = group\.filter\(\(t\) => isShown\(/, 'flatten() decides dividers with isShown');
  assert.match(src, /watchHidden\(t\.id, el\)/, 'the bar is drawn again when a page toggles a tool\'s hidden');
});

test('the phone menu: opening it focuses its first entry, Escape from inside returns to the button; the picture is a label there and a width change closes the account menu', () => {
  const src = fs.readFileSync(path.join(ROOT, 'public/brand.js'), 'utf8');
  const wire = src.slice(src.indexOf('function wireNavMenu('), src.indexOf('function firstEntry('));
  assert.match(wire, /if \(on && !wasOpen\) firstEntry\(menu\)\?\.focus\(\)/);
  assert.match(wire, /if \(!on && wasOpen && focus\) toggle\.focus\(\)/);
  assert.match(wire, /Escape/);
  const paint = src.slice(src.indexOf('function paintWhoami('), src.indexOf('function viewProfile('));
  assert.ok(paint.indexOf('closeHostMenu()') > -1 && paint.indexOf('closeHostMenu()') < paint.indexOf('if (onPhone())'), 'paintWhoami closes the account menu before repainting');
  assert.match(paint, /aria-disabled', 'true'/);
  assert.match(paint, /removeAttribute\('aria-disabled'\)/);
});

test('the phone menu closes when focus leaves it and its button, from either (Tab on from the button into the page too)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'public/brand.js'), 'utf8');
  const wire = src.slice(src.indexOf('function wireNavMenu('), src.indexOf('function firstEntry('));
  assert.match(wire, /menu\.addEventListener\('focusout', leaving\)/);
  assert.match(wire, /toggle\.addEventListener\('focusout', leaving\)/);
  assert.match(wire, /!menu\.contains\(to\) && to !== toggle && !to\.closest\?\.\('\.host-menu'\)\) setOpen\(false\)/, 'focus into a menu opened from a control in it (the drawer\'s switcher) keeps it open');
  // A press in it on a control that opens a menu of its own (the phone drawer's switcher, a workspace's chevron) keeps it
  // open, so that menu has its control to hang from; any other press closes it (plan-left-nav-layout.md, step 6).
  assert.match(wire, /if \(menu\.contains\(event\.target\) && event\.target\.closest\('\[aria-haspopup\], \[aria-controls\]'\)\) return;\s*setOpen\(false\);/, 'nor a control in it that opens a part of the drawer in place (All projects)');
});

test('the phone menu closes when the width crosses the phone line, and focus it held goes to something shown', () => {
  const src = fs.readFileSync(path.join(ROOT, 'public/brand.js'), 'utf8');
  const wire = src.slice(src.indexOf('function wireNavMenu('), src.indexOf('function firstEntry('));
  const change = wire.slice(wire.indexOf("phoneQuery.addEventListener('change'"));
  assert.ok(change.length > 0, 'wireNavMenu watches the phone width');
  assert.match(change, /setOpen\(false\)/);
  assert.match(change, /\(shown\(was\) \? was : onPhone\(\) \? toggle : firstEntry\(menu\)\)\?\.focus\(\)/, 'back to what had focus if still shown, else the menu button on a phone or the bar\'s first entry');
  assert.match(wire, /header\.addEventListener\('focusin'/, 'the header remembers what last had focus, since a redraw can drop it');
  assert.match(src, /matchMedia\('\(max-width: 640px\)'\)/, 'the same width as nav-bar.js folds at');
  assert.match(fs.readFileSync(path.join(ROOT, 'public/nav-bar.js'), 'utf8'), /matchMedia\('\(max-width: 640px\)'\)/);
});

test('the space bar folds by band, each from its end: secondary, a module\'s, core (the slider with its switch), utility; never Leave or the "..."', () => {
  const click = () => {};
  const right = [
    { id: 'dock-all', order: 1, onClick: click },
    { id: 'snap-all', order: 2, onClick: click },
    { id: 'snap-size', order: 3, element: {} },
    { id: 'fullscreen-toggle', order: 11, onClick: click },
    { id: 'popout', order: 12, onClick: click },
    { id: 'recall-button', order: 51, onClick: click },
    { id: 'rejoin-call', order: 52, onClick: click },
    { id: 'm:a', order: 101 },
    { id: 'm:b', order: 102 },
    { id: 'subnav-more', order: 998, element: {}, fold: false },
    { id: 'leave-space', order: 999, onClick: click },
  ];
  assert.deepEqual(foldSteps(right), [['popout'], ['fullscreen-toggle'], ['m:b'], ['m:a'], ['snap-all', 'snap-size'], ['dock-all'], ['rejoin-call'], ['recall-button']]);
  assert.deepEqual(foldSteps([{ id: 'x', order: 20, fold: false }, { id: 'y', order: 21, onClick: click }]), [['y']], 'fold: false keeps a tool in the bar');
  assert.deepEqual(foldSteps([{ id: 'e', order: 5, element: {} }]), [['e']], 'an element with nothing before it folds on its own');
});

test('the space bar folds only as much as it must: two zones, the left taking what the right does not', () => {
  const steps = [40, 40, 120];
  // One grid gap of 12 between the two zones.
  assert.equal(foldCount({ width: 1000, gap: 12, left: 300, right: 300, more: 30, steps }), 0);
  assert.equal(foldCount({ width: 612, gap: 12, left: 300, right: 300, more: 30, steps }), 0, 'exactly full: nothing folds');
  assert.equal(foldCount({ width: 611, gap: 12, left: 300, right: 300, more: 30, steps }), 1, 'a pixel short: one step folds');
  assert.equal(foldCount({ width: 600, gap: 12, left: 300, right: 300, more: 30, steps: [20, 20, 120] }), 3, 'the "..." takes width too: 300+30-20-20 is still too wide');
  assert.equal(foldCount({ width: 600, gap: 12, left: 300, right: 300, more: 30, steps }), 2);
  assert.equal(foldCount({ width: 700, gap: 12, left: 300, right: 420, more: 30, steps: [100, 40] }), 1);
  // Nothing fits: everything that can fold does, and no more.
  assert.equal(foldCount({ width: 100, gap: 12, left: 300, right: 300, more: 30, steps }), 3);
  assert.equal(foldCount({ width: 100, gap: 12, left: 300, right: 300, more: 30, steps: [] }), 0);
  // A middle, if anyone still passes one, is not read.
  assert.equal(foldCount({ width: 612, gap: 12, middle: 500, left: 300, right: 300, more: 30, steps }), 0);
  const src = fs.readFileSync(path.join(ROOT, 'public/nav-bar.js'), 'utf8');
  assert.ok(!/middleCentred|middleWidth|dataset\.middle/.test(src), 'middleCentred(), middleWidth() and data-middle are gone');
  assert.match(src, /^const ZONES = \['left', 'right'\];/m, 'two zones');
});

test('the space bar\'s "..." uses the shared menu, shows a toggle\'s state and clicks the tool itself', () => {
  const src = fs.readFileSync(path.join(ROOT, 'public/nav-bar.js'), 'utf8');
  const menu = src.slice(src.indexOf('function foldedTabs('));
  assert.match(menu, /openHostMenu\(fold\.more, \[\.\.\.tabs\.map\(/);
  assert.match(menu, /checked: t\.toggleable && !relabelled \? on : undefined/);
  assert.match(menu, /label: relabelled \? t\.activeLabel : t\.label/, 'a toggle on with its own words reads them ("Pop it back in")');
  assert.match(menu, /pick: \(\) => \{\s*fold\.picked = c;\s*c\.click\(\);/);
  // After a pick the keyboard goes to the tool, else the "..." while it shows, else the left zone (the module chooser).
  const fit = src.slice(src.indexOf('function fitBar('), src.indexOf('function paintMoreBadge('));
  assert.match(fit, /\[focusable\(picked\), fold\.more\.hidden \? null : fold\.more, inLeft\(\)\]/);
  // The "..." had the keyboard and hides (the bar grew): to a tool it held, else the left zone; never <body>.
  assert.match(fit, /wasFocused === fold\.more && fold\.more\.hidden/);
  assert.match(fit, /heldBefore\.has\(c\.dataset\.navTool\)/);
  assert.match(src, /more\.className = 'sdk-icon-btn btn-quiet btn-small nav-more'/);
  const hm = fs.readFileSync(path.join(ROOT, 'public/host-menu.js'), 'utf8');
  assert.match(hm, /'menuitemcheckbox'/);
  assert.match(hm, /aria-checked/);
});

test('the phone\'s tab bar: phoneTabs() shows a space\'s four and More, always there (GitHub #2362); an aside\'s tabs all show where they fit; each keeps its place', () => {
  assert.equal(TAB_MIN, 56, 'the least width of a tab');
  assert.equal(PHONE_BAR_MAX, 4, 'four places beside More, the most a template\'s phone.bar names');
  assert.match(fs.readFileSync(path.join(ROOT, 'server/templates.js'), 'utf8'), new RegExp(`const PHONE_BAR_MAX = ${PHONE_BAR_MAX};`), 'the server\'s own number');
  const tabs = (k) => Array.from({ length: k }, (_, i) => `t${i + 1}`);
  const slot = TAB_MIN + TAB_GAP;
  // The bar's inner width: the window less 12 px a side, the 1 px edges and 4 px of padding a side; one gap more, as fitPhone gives it.
  const at = (win) => ({ width: win - 24 - 2 - 8 + TAB_GAP, more: slot, tabMin: slot });
  for (const win of [360, 375, 390, 412, 430]) {
    assert.deepEqual(phoneTabs({ ...at(win), tabs: tabs(9), four: true }), { shown: tabs(4), folded: tabs(9).slice(4) }, `${win}: four and More`);
    assert.deepEqual(phoneTabs({ ...at(win), tabs: tabs(4), four: true }), { shown: tabs(4), folded: [] }, `${win}: exactly four, and More is still there`);
  }
  assert.deepEqual(phoneTabs({ ...at(640), tabs: tabs(9), four: true }).shown, tabs(4), 'never more than four, however wide');
  assert.deepEqual(phoneTabs({ ...at(320), tabs: tabs(9), four: true }).shown, tabs(3), '320 px: three and More, none under 56 px');
  assert.deepEqual(phoneTabs({ ...at(120), tabs: tabs(9), four: true }).shown, ['t1'], 'never fewer than one');
  assert.deepEqual(phoneTabs({ ...at(390), tabs: [], four: true }), { shown: [], folded: [] }, 'no tabs');
  // An aside: Call and Chat with Back and Leave beside them, no "..." while they fit.
  assert.deepEqual(phoneTabs({ ...at(390), fixed: 2 * slot, tabs: tabs(2) }), { shown: tabs(2), folded: [] });
  assert.deepEqual(phoneTabs({ ...at(390), fixed: 2 * slot, tabs: tabs(2), foldsTools: true }), { shown: tabs(2), folded: [] }, 'a tool folded: the "..." beside them');
  assert.deepEqual(phoneTabs({ ...at(300), fixed: 2 * slot, tabs: tabs(3) }), { shown: ['t1'], folded: ['t2', 't3'] }, 'too narrow: the first ones stay');
  const input = { ...at(390), tabs: tabs(8), four: true };
  assert.deepEqual(phoneTabs(input), phoneTabs({ ...input }), 'the same answer for the same input');
  assert.deepEqual(input.tabs, tabs(8), 'the input is left alone');
});

test('phoneBarRows() (GitHub #2362): the space\'s own four first, as its template names them; one it does not have is skipped and the next tool takes its place', () => {
  const row = (id, kind = 'module') => ({ id, kind });
  const rows = [row('conference', 'builtin'), row('chat', 'builtin'), row('travel'), row('dest:map'), row('research'), row('dest:calendar'), row('budget'), row('todo')];
  const main = (id) => ({ 'dest:map': 'maps', 'dest:calendar': 'calendar' })[id] || id;
  const order = (bar, list = rows) => phoneBarRows(list, bar, main).map((r) => r.id);
  assert.deepEqual(order(['travel', 'calendar', 'maps', 'budget']), ['travel', 'dest:calendar', 'dest:map', 'budget', 'research', 'todo', 'conference', 'chat'], 'Travel: a composite answers for its main');
  assert.deepEqual(order(['chat', 'conference', 'polls', 'calendar']).slice(0, 4), ['chat', 'conference', 'dest:calendar', 'travel'], 'Social with no Polls here: skipped, the next tool takes its place');
  assert.deepEqual(order(null).slice(0, 4), ['travel', 'dest:map', 'research', 'dest:calendar'], 'no bar: the space\'s tools in their order, not Chat or the Call');
  assert.deepEqual(order(['travel'], rows.slice(0, 3)), ['travel', 'conference', 'chat'], 'with few tools Chat and the Call fill the rest');
  assert.deepEqual(order('travel'), order([]), 'a bar that is not a list: none');
  assert.equal(order(['nosuch', 'travel'])[0], 'travel');
  assert.deepEqual(phoneBarRows(null, ['travel']), []);
});

test('More\'s sheet (phone-more.js): Chat, the Call and who is here first, then the rest in the bar\'s order; a space\'s row says what the left column says', () => {
  assert.deepEqual(moreOrder(['polls', 'builtin:conference', 'research', 'builtin:chat', 'who']), ['builtin:chat', 'builtin:conference', 'who', 'polls', 'research']);
  assert.deepEqual(moreOrder(['polls']), ['polls']);
  assert.equal(spaceLine({ name: 'x' }), '', 'nothing to say: no words');
  assert.equal(spaceLine({ seen: 'Seen today' }), 'Seen today');
  assert.equal(spaceLine({ status: 'Call, 2 on it', seen: 'Seen today' }), 'Call, 2 on it', 'a live call before when they were there');
  const more = fs.readFileSync(path.join(ROOT, 'public/phone-more.js'), 'utf8');
  assert.match(more, /openBottomSheet\(/, 'the one bottom sheet, not one of its own');
});

test('the phone\'s fold of the space bar\'s right zone: every tool but Leave and Rejoin call (phone: \'bar\') and the "..."; Full screen and Pop out only popped out', () => {
  const click = () => {};
  const right = [
    { id: 'fullscreen-toggle', order: 11, phone: 'popout', onClick: click },
    { id: 'popout', order: 12, phone: 'popout', onClick: click },
    { id: 'recall-button', order: 51, onClick: click },
    { id: 'rejoin-call', order: 52, phone: 'bar', onClick: click },
    { id: 'm:a', order: 101 },
    { id: 'm:b', order: 102 },
    { id: 'subnav-more', order: 998, element: {}, fold: false },
    { id: 'leave-space', order: 999, phone: 'bar', onClick: click },
  ];
  assert.deepEqual(phoneFold(right), ['recall-button', 'm:a', 'm:b'], 'a phone or a narrow main window: Pull participants back and the module tools');
  assert.deepEqual(phoneFold(right, { four: true }), ['recall-button', 'rejoin-call', 'm:a', 'm:b', 'leave-space'], 'the space\'s bar is its four and More: Leave is in More too');
  assert.deepEqual(phoneFold(right, { popped: true }), ['fullscreen-toggle', 'popout', 'recall-button', 'm:a', 'm:b'], 'a narrow pop-out: Full screen and Pop out too, in the bar\'s order');
  // The page marks them so; a module can set none of it.
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  assert.match(space, /id: 'leave-space', order: 999, phone: 'bar',/);
  assert.match(space, /id: 'rejoin-call', order: 52, phone: 'bar', short: 'Back',/);
  assert.match(space, /id: 'fullscreen-toggle',[^\n]*activeLabel: 'Exit full screen', phone: 'popout',/);
  assert.match(space, /id: 'popout',[^\n]*activeLabel: 'Pop it back in', phone: 'popout',/);
  const [m] = cleanModuleTools('todo', [{ id: 'a', icon: 'x', label: 'x', phone: 'bar', short: 'A', activeLabel: 'B', fold: false }]);
  for (const key of ['phone', 'short', 'activeLabel', 'fold']) assert.ok(!(key in m), `a module tool's ${key} is dropped`);
  assert.deepEqual(phoneFold([{ ...m, seq: 1 }]), ['todo:a'], 'so a module tool always goes into the "..." on a phone');
});

test('the phone\'s tab bar is drawn: fitBar() folds on a phone too, every tab one slot of TAB_MIN, the module tabs, More, then an aside\'s Back and Leave', () => {
  const src = fs.readFileSync(path.join(ROOT, 'public/nav-bar.js'), 'utf8');
  const fit = src.slice(src.indexOf('function fitBar('), src.indexOf('function paintMoreBadge('));
  assert.ok(!/if \(!phoneNow/.test(fit), 'fitBar() no longer skips a phone');
  assert.match(fit, /if \(phoneNow\) \{\n\s*if \(width > 0 && shownEl\(el\)\) \(\{ ids, tabs \} = fitPhone\(b, el, width, four\)\);/);
  const phone = src.slice(src.indexOf('function fitPhone('), src.indexOf('function fitBar('));
  assert.match(phone, /phoneFold\(shown, \{ popped: /);
  assert.match(phone, /phoneTabs\(\{/);
  assert.match(src, /more\.classList\.toggle\('in-call', Boolean\(call\)\);\n\s*more\.dataset\.mic = call\?\.dataset\.mic === 'live' \? 'live' : 'off';/, 'More carries the call\'s mark while the Call is in it, so nobody talks unseen');
  assert.match(src, /more\.classList\.toggle\('on', Boolean\(here\)\);/, 'and is the one marked while the view shown is one of its own');
  assert.match(src, /fold\.showMore = four \|\| /, 'More is always on a space\'s bar');
  assert.equal(TAB_GAP, 4, 'tabs 4px apart');
  assert.match(phone, /const slot = TAB_MIN \+ TAB_GAP;/, 'every tab is one slot of the bar');
  assert.match(phone, /width: width \+ TAB_GAP,\n\s*fixed: pinned \* slot,\n\s*more: slot,\n\s*tabMin: slot,/, 'the tools still shown (an aside\'s Back and Leave) take a slot each; the "..." one');
  // On a phone every tool shown in the space bar is a tab; the module tabs are canvas.js's.
  assert.match(src, /if \(bar === 'secondary'\) markTabs\(b, phoneNow\);/);
  assert.match(src, /if \(tab\) tab\.classList\.toggle\('sdk-tabbar-tab', phoneNow && t\.bar === 'secondary'\);/);
  assert.match(src, /s\.className = 'sdk-tabbar-label';/, 'a tool\'s short word is its tab\'s label');
  assert.match(src, /for \(const tab of fold\.tabs\) n \+= unreadOf\(tab\);/, 'the folded tabs\' unread counts on the "..."');
  const menu = src.slice(src.indexOf('function foldedTabs('));
  assert.match(menu, /\(tabs\.length && items\.length \? \[\{ divider: true \}\] : \[\]\), \.\.\.items\.map\(entry\)\]/, 'in the shared menu: the folded tabs, a divider, then the tools');
  assert.match(menu, /fold\.picked = key;[\s\S]{0,300}now\?\.click\(\);/, 'a folded tab\'s entry clicks the tab itself');
  assert.match(menu, /if \(bar === 'secondary' && fourNow\([^\n]*\) \{ phoneMore\.open\(fold\.more, \{ tabs, tools: items \}\); return; \}/, 'in a space the page\'s own More: the sheet');
  const canvasJs = fs.readFileSync(path.join(ROOT, 'public/canvas.js'), 'utf8');
  const update = canvasJs.slice(canvasJs.indexOf('  function update() {'), canvasJs.indexOf('  function bindDoc(doc) {'));
  assert.ok(update.lastIndexOf("nav.draw('secondary');") > update.lastIndexOf('menu.appendChild(b);'), 'update() asks for the fold again after drawing the tabs');
  // The tabs are moduleRows()'s, in a space its own four first (phoneBarRows): no list of its own here.
  assert.match(canvasJs, /const phoneRows = \(\) => \(spaceId \? phoneBarRows\(moduleRows\(navList\(\)\), phoneBar\(\), \(id\) => COMPOSITE_MAINS\[id\] \|\| id\) : moduleRows\(navList\(\)\)\);/);
  assert.match(update, /for \(const r of phoneRows\(\)\) tab\(r\.kind === 'builtin' \? \{ builtin: r\.id \} : \{ module: r\.id \}, r\.icon, r\.label, r\.open && \(!isNarrow\(\) \|\| r\.current\), r\.unread, r\.kind === 'builtin' \? builtinNamed\[r\.id\] : null\);/, 'the tab bar draws phoneRows()');
  assert.ok(!/for \(const m of available\)/.test(update) && !/builtinList/.test(update), 'no order rule of its own');
  assert.match(canvasJs, /import \{ moduleRows, phoneBarRows \} from '\/primary-nav\.js';/);
  assert.match(update, /b\.className = 'sdk-tabbar-tab';/);
  assert.match(update, /<span class="sdk-tabbar-glyph"><i class="fa-solid fa-\$\{escapeHtml\(icon\)\} fa-fw" aria-hidden="true"><\/i>\$\{n \|\| at \? `<span class="sdk-badge-micro" aria-hidden="true">/, 'the icon in its box, the Chips micro count at the box\'s corner');
  assert.match(update, /if \(current\) b\.setAttribute\('aria-current', 'page'\);/);
  assert.match(canvasJs, /view = shown\.includes\('chat'\) \? 'chat' : /, 'the chat is the view a phone starts on');
  const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  const sys = fs.readFileSync(path.join(ROOT, 'public/sdk/system.css'), 'utf8');
  const look = sys.slice(sys.indexOf('/* tabbar:start */'), sys.indexOf('/* tabbar:end */'));
  assert.match(look, new RegExp(`--tabbar-min: ${TAB_MIN}px;`), 'the stylesheet\'s tab least width is TAB_MIN');
  assert.match(look, /--tabbar-gap: var\(--space-1\);/, 'and its gap TAB_GAP (4px)');
  assert.match(look, /\.sdk-tabbar \.sdk-tabbar-tab \{[^}]*flex: 1 1 0;[^}]*min-width: var\(--tabbar-min\);/, 'every tab one share of the bar, at least TAB_MIN');
  assert.match(look, /--tabbar-box: var\(--icon-24\);/, 'the 24 by 24 icon box');
  assert.match(look, /--tabbar-icon: var\(--icon-20\);/, 'a 20px icon');
  assert.match(look, /\.sdk-tabbar \.sdk-tabbar-glyph > \.sdk-badge-micro \{ top: var\(--tabbar-badge-top\); right: var\(--tabbar-badge-right\); \}/, 'a module tab\'s count at its box\'s corner');
  assert.match(look, /\.sdk-tabbar \.sdk-tabbar-tab > \.sdk-badge-micro \{\n\s*top: calc\(var\(--tabbar-pad-top\) \+ \(var\(--tabbar-icon\) - var\(--tabbar-box\)\) \/ 2 \+ var\(--tabbar-badge-top\)\);\n\s*right: calc\(50% - var\(--tabbar-box\) \/ 2 \+ var\(--tabbar-badge-right\)\);/, 'a tool\'s count at the same corner, measured from the centred box');
  assert.ok(!/\.subnav:has\(\.join-call/.test(css), 'no #165 rule narrows the tabs while Join shows');
  assert.match(css, /body\.in-space \.subnav\.sdk-tabbar \{\n\s*display: flex;/, 'the space bar is a row of tabs on a phone');
  assert.match(css, /body\.in-space \.sdk-tabbar #subnav-more \{\n\s*order: 1;[\s\S]*?body\.in-space \.sdk-tabbar #rejoin-call \{\n\s*order: 2;[\s\S]*?body\.in-space \.sdk-tabbar #leave-space \{\n\s*order: 3;/, 'the module tabs, More, then an aside\'s Back, and Leave at the right end');
  assert.match(look, /\.sdk-tabbar \{[^}]*margin: [^;]*var\(--tabbar-under\)[^;]*;[^}]*border-radius: var\(--radius-round\);/, 'the bar floats: rounded, clear of the phone\'s own insets');
  assert.match(look, /--tabbar-under: max\(var\(--space-2\), env\(safe-area-inset-bottom, 0px\)\);/, 'its room under it is the phone\'s own inset, at least 8px');
  assert.match(css, /\.subnav \.sdk-tabbar-label \{\n\s*display: none;/, 'their short words only in the tab bar');
  assert.match(css, /body\.in-space\.popout \.subnav \{\n\s*flex: 0 0 100%;\n\s*min-width: 0;/, 'a narrow pop-out\'s bar is its own row, never wider than the window');
  assert.match(css, /body\.in-space\.popout \.subnav > \.nav-left,\n\s*body\.in-space\.popout \.subnav > \.nav-right \{\n\s*margin: 0;\n\s*padding: 0;/, 'the header\'s zone padding and edge margins (.topbar .nav-left, .nav-right) are not the pop-out tab bar\'s');
  // Moving between windows: the bar folds again in its new window, and a frame left pending in a closed pop-out does not block it.
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const placeSub = space.slice(space.indexOf('function placeSubnav()'), space.indexOf('\nplaceSubnav();'));
  assert.match(placeSub, /nav\.draw\('secondary'\);/);
  assert.match(placeSub, /subnav\.classList\.toggle\('sdk-tabbar', tabs\);/, 'the bar is the Tab bar family\'s on a phone');
  // The Call tab: the call's colour on the call, and its name says who is on it; who is here is in More.
  assert.match(space, /canvas\.showBuiltin\('conference'\); \/\/ shows the conference view/, 'Call settings shows the conference without a tab');
  assert.match(space, /tab\.classList\.toggle\('in-call', inCall\);\n\s*tab\.dataset\.mic = inCall && micLive \? 'live' : 'off';/);
  assert.match(space, /nav\.setPhoneMore\(\{ four: \(\) => Boolean\(currentSpace\) && !inAside\(\), open: openMore, waiting: \(\) => \(oneRowNow\(\) \? noticesWaiting\(\) : 0\) \}\);/, 'an aside keeps Call, Chat and Leave');
  assert.match(space, /if \(!own && entry\.visibility !== 'private' && !chatInSight\(\)\) \{\n\s*unread \+= 1;/, 'a message counts while Chat is behind another view on a phone, so More says it');
  assert.match(space, /onTabs: \(\) => \{ paintCallTab\(\); readChatInSight\(\); syncPhoneRows\(\); \}/, 'and is read once Chat is the view shown');
  assert.match(space, /phoneBar: \(\) => \(Array\.isArray\(spaceLook\?\.look\.phone\?\.bar\)/, 'the four are the space\'s own look\'s');
  assert.match(space, /tabRole\('leave-space', 'leave'\);/);
  const schedule = src.slice(src.indexOf('function scheduleFit(bar)'), src.indexOf('function watchFit('));
  assert.match(schedule, /if \(f\.frame && f\.frameView !== view\) \{/);
});

test('who is here drops portraits, then shows only its count, before the bar folds anything', () => {
  const sizes = { base: 60, first: 26, step: 17, plus: 24 };
  assert.equal(MAX_FACES, 4);
  assert.equal(facesThatFit({ avail: Infinity, count: 9, ...sizes }), 4, 'at most four, the rest a "+N"');
  assert.equal(facesThatFit({ avail: Infinity, count: 3, ...sizes }), 3, 'everyone when they fit, no "+N"');
  assert.equal(facesThatFit({ avail: 60 + 26 + 17 * 2, count: 3, ...sizes }), 3);
  assert.equal(facesThatFit({ avail: 60 + 26 + 17 * 2 - 1, count: 3, ...sizes }), 1, 'one fewer needs a "+1" too, which does not fit either');
  assert.equal(facesThatFit({ avail: 60 + 26 + 17 + 24, count: 9, ...sizes }), 2);
  assert.equal(facesThatFit({ avail: 60 + 26 + 24, count: 9, ...sizes }), 1);
  assert.equal(facesThatFit({ avail: 60 + 26 + 23, count: 9, ...sizes }), 0, 'the count alone');
  assert.equal(facesThatFit({ avail: 10, count: 9, ...sizes }), 0, 'the count alone is the smallest; the bar folds after that');
  assert.equal(facesThatFit({ avail: 500, count: 0, ...sizes }), 0);
});

test('Online gets the width the rest of the left zone and the right zone leave, so it shrinks before anything folds', () => {
  const steps = [40, 40, 120];
  // The bar's width, less the gap between the zones, the right zone at its full width and the rest of the left zone.
  assert.equal(fitWidth({ width: 1000, gap: 12, left: 140, right: 300 }), 1000 - 12 - 140 - 300);
  // A tool that takes exactly that width folds nothing; a little more folds the right zone.
  for (const [width, rest, right] of [[1000, 140, 300], [800, 140, 230], [641, 140, 201], [700, 130, 420]]) {
    const w = fitWidth({ width, gap: 12, left: rest, right });
    assert.equal(rest + w + right + 12, width, `${width}: the rest, the tool, the right zone and the gap fill the row`);
    assert.equal(foldCount({ width, gap: 12, left: rest + w, right, more: 30, steps }), 0, `${width}: nothing folds at that width`);
    assert.ok(foldCount({ width, gap: 12, left: rest + w + 2, right, more: 30, steps }) > 0, `${width}: a little more folds the right zone`);
  }
  // At 641 with the right zone wide (Rejoin call and Pull participants back showing), the portraits go first.
  const sizes = { base: 60, first: 26, step: 17, plus: 24 };
  assert.equal(facesThatFit({ avail: fitWidth({ width: 641, gap: 12, left: 140, right: 420 }), count: 9, ...sizes }), 0, 'the count alone');
  // The fold gives it that width, measured from the rest of the left zone (the tool itself left out, a gap before it).
  const src = fs.readFileSync(path.join(ROOT, 'public/nav-bar.js'), 'utf8');
  // The fitting of a bar's left zone is one function for both bars (fitLeft, plan-one-bar.md step 7: fitBar(bar)).
  const left = src.slice(src.indexOf('function fitLeft('), src.indexOf('function fitBar('));
  assert.match(left, /t\.bar === bar && t\.zone === 'left' && typeof t\.fit === 'function'/, 'a left-zone tool that can shrink, of the bar being fitted');
  assert.match(left, /const rest = naturalWidth\(b\.zones\.left, els\.get\(t\.id\), \{ margins: false \}\);/);
  assert.match(left, /fitWidth\(\{ width, gap, left: rest\.w \+ \(rest\.n \? rest\.gap : 0\), right \}\)/);
  const fit = src.slice(src.indexOf('function fitBar('), src.indexOf('function paintMoreBadge('));
  assert.match(fit, /fitLeft\(bar, \{ width, gap, right: r\.w \}\);/, 'Online (and the top bar\'s layout tabs and favorites) is given the width the right zone at its full width leaves');
  assert.ok(fit.indexOf('fitLeft(bar') < fit.indexOf('const leftWidth'), 'the left zone is measured after it has shrunk');
  assert.match(fit, /foldCount\(\{ width, gap, left: leftWidth, right: r\.w, more: moreWidth, steps: stepWidths \}\)/);
  const bar = src.slice(src.indexOf('function fitBar('), src.indexOf('function paintMoreBadge('));
  assert.ok(!/fitSecondary/.test(src), 'one fit for both bars: fitSecondary() is gone');
  assert.match(bar, /const list = \[\.\.\.tools\.values\(\)\]\.filter\(\(t\) => t\.bar === bar && t\.zone === 'right' && els\.has\(t\.id\) && \(bar === 'secondary' \|\| t\.workspace\)\);/, 'the space bar folds its right zone as before; in the top bar only the Workspace\'s tools fold');
  assert.match(bar, /if \(phoneNow && bar === 'primary'\) \{\n[\s\S]*?\n\s*return;\n\s*\}/, 'the top bar\'s one row on a phone fits nothing (step 8: each fitting tool is made whole and the row is the stylesheet\'s)');
  assert.match(src, /scheduleFit\(bar\);\n\}/, 'every draw fits its bar');
  assert.match(src, /scheduleFit\(bar\); \/\/ the fit after the pick says where the keyboard goes/, 'a pick from either "..." fits its own bar');
});

test('the tab menu (plan-workspaces.md, decisions 40 and 44; Thomas, 2026-11-24): the page\'s shared menu under an editable tab\'s caret, Open for you as switches that keep it open, the page\'s entries, then Arrange last as one row whose flyout holds Panels and Windows (Clean up in both, Unstack all in Panels; Snap to grid in Windows; Undo right after a Clean up or Unstack all), the note last; no Layout button', () => {
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const canvasJs = fs.readFileSync(path.join(ROOT, 'public/canvas.js'), 'utf8');
  const menuJs = fs.readFileSync(path.join(ROOT, 'public/host-menu.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  // Not registered with the bars: the modes, the snap switch and Clean up are the menu's.
  for (const id of ['dock-all', 'snap-all', 'snap-size', 'clean-up']) assert.ok(!new RegExp(`nav\\.register\\([^\\n]*id: '${id}'`).test(space), `${id} is not a bar tool`);
  // The Layout button is gone (plan-workspaces.md, decision 44): the menu is on each editable workspace's tab, a caret of
  // its own (and right-click, the menu key or a long press on the tab), opening the canvas's menu with the page's entries.
  assert.ok(!/modules-toggle/.test(space), 'no #modules-toggle');
  assert.ok(!/id: 'layout-menu'|openLayoutMenu|layoutButtonShown/.test(space), 'no Layout button');
  assert.match(space, /caret\.className = 'layout-tab-menu';\n\s*caret\.dataset\.tabMenu = t\.layout;/, 'an editable tab wears a caret');
  // One "..." for every menu of a thing in the left nav (Thomas, 2026-12-21, "replace the chevrons with the mouseover ..."): the
  // project's cover card's menu (Leave, plan-left-nav-cards.md) and each workspace's menu draw space-card.js's menuMoreHtml, shown
  // while the pointer or the keyboard is on it; the phone's top-bar switcher keeps menuCaretHtml (the small filled triangle). A
  // chevron means expand or collapse and is never drawn for these, so they cannot drift apart.
  {
    const navSrc = fs.readFileSync(path.join(ROOT, 'public/space-nav.js'), 'utf8');
    assert.match(menuCaretHtml('space-switcher-caret'), /^<i class="fa-solid fa-caret-down fa-fw space-switcher-caret" aria-hidden="true"><\/i>$/, 'the shared caret is the switcher\'s fa-caret-down');
    assert.match(space, /import \{ createSpaceNav, menuCaretHtml \} from '\/space-nav\.js';\nimport \{ menuMoreHtml \} from '\/space-card\.js';/, 'space.js takes the caret from the left nav\'s piece and the "..." from the card\'s');
    assert.equal(menuMoreHtml(), '<i class="fa-solid fa-ellipsis-vertical fa-fw" aria-hidden="true"></i>', 'the shared "..." is fa-ellipsis-vertical (the design system rule: one icon for every ...)');
    assert.match(space, /spaceSwitcherButton\.innerHTML = [^\n]*menuCaretHtml\('space-switcher-caret'\);/, 'the switcher draws the shared caret');
    assert.match(space, /caret\.innerHTML = menuMoreHtml\(\);/, 'each workspace row\'s menu draws the shared "..."');
    assert.ok(!/space-nav-new/.test(navSrc), 'no New workspace row, caret or menu button is drawn in the list');
    const cssSrc = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
    assert.match(fs.readFileSync(path.join(ROOT, 'public/space-card.js'), 'utf8'), /b\.innerHTML = menuMoreHtml\(\);/, 'every card\'s menu draws the shared "..."');
    assert.match(fs.readFileSync(path.join(ROOT, 'public/sdk/system.css'), 'utf8'), /\n\.sdk-space-card-menu \{[^}]*color: var\(--text-muted\);[^}]*font-size: var\(--text-13\);/, 'the card\'s "..." is the rows\' size and colour');
    assert.match(cssSrc, /\.layout-tabs > \.layout-tab-menu \{[^}]*color: var\(--text-muted\);/, 'a row\'s menu is muted');
    assert.match(cssSrc, /\.space-nav \.space-nav-list > \.layout-tabs > \.layout-tab-menu \{\n\s*font-size: var\(--text-13\);\n\s*opacity: 0;/, 'in the left nav a row\'s "..." is 13px and not shown at rest (it keeps its place)');
    for (const shown of [':is(:hover, :focus-visible) + .layout-tab-menu', ':is(:hover, :focus-visible) + .layout-tab-side + .layout-tab-menu', '.layout-tab-side:is(:hover, :focus-visible, [aria-expanded="true"]) + .layout-tab-menu', '.layout-tab-menu:is(:hover, :focus-visible, [aria-expanded="true"])']) {
      assert.ok(cssSrc.includes(`.space-nav .space-nav-list > .layout-tabs > ${shown.startsWith(':') ? '.layout-tab' : ''}${shown}`), `a row's "..." shows: ${shown}`);
    }
    assert.match(cssSrc, /@media \(pointer: coarse\) \{\n\s*\.space-nav \.space-nav-list > \.layout-tabs > \.layout-tab-menu \{\n\s*opacity: 1;/, 'always on a touch screen');
    const rowCaret = space.slice(space.indexOf("caret.className = 'layout-tab-menu';"), space.indexOf('return [b, side, caret];'));
    assert.ok(rowCaret.length > 50 && !/chevron/.test(rowCaret.replace(/\/\/[^\n]*/g, '')) && !/chevron-down/.test(navSrc), 'no chevron on a workspace row\'s menu');
  }
  assert.match(space, /canvas\.openMenu\(at, \(\) => tabMenuLead\(id\), \(\) => tabMenuItems\(id\)\);/, 'it opens the canvas\'s menu under the chevron, with the page\'s lead before Arrange and the tab\'s own entries after it');
  assert.match(space, /layoutTabsEl\.addEventListener\('contextmenu', \(event\) => \{/, 'right-click and the menu key open it too');
  assert.ok(!/canShowTab|mountMenu|show: /.test(space.slice(space.indexOf('function enterSetup('), space.indexOf('function leaveSetup('))), 'Set up draws no menu of modules: no Modules tab of personal controls');
  assert.match(space, /setupTool\.addEventListener\('click', \(\) => \(settingUp \? spaceSetup\.cancel\(\) : enterSetup\(\{ tab: '' \}\)\)\);/, 'Set up opens on its first tab');
  assert.match(space, /icon: 'sliders', label: CONFIGURATION_LABEL, element: setupTool, visible: setupShown \};/, 'its registry entry (a phone\'s) is named Configuration too');
  assert.match(space, /const label = CONFIGURATION_LABEL;/, 'Set up\'s tooltip and name are CONFIGURATION_LABEL, the panel\'s title');
  assert.ok(!/configurationLabel|setupLabel\(|paintSetupLabel/.test(space), 'no space-word label left: one word for every space');
  assert.ok(!/label: 'Set up'/.test(space), 'no fixed "Set up" label on the tool');
  // The menu is the shared one (host-menu.js), drawn from the canvas's items: Open for you, then the page's (Layouts,
  // Rename, Delete), then Arrange, then the note.
  assert.match(canvasJs, /import \{ mountHostMenu, openHostMenu, hostMenuOpen, refreshHostMenu \} from '\/host-menu\.js';/);
  assert.match(canvasJs, /openHostMenu\(trigger, menuEntries\);/, 'a popover, the page\'s shared menu (host.menu.show\'s twin), no Save');
  assert.match(canvasJs, /function refreshMenu\(\) \{\n\s*if \(menuOpen\(\)\) refreshHostMenu\(\);\n\s*\}/, 'drawn again on each change while it is open');
  assert.ok(!/layout-menu/.test(canvasJs), 'no Layout button\'s count');
  const items = canvasJs.slice(canvasJs.indexOf('  function arrangeItems() {'), canvasJs.indexOf('  let menuTrigger = null;'));
  assert.ok(items.indexOf("{ heading: 'Open for you' }") < items.indexOf('const extra = typeof menuExtra') && items.indexOf('const extra') < items.indexOf("{ heading: 'Arrange' }") && items.indexOf("{ heading: 'Arrange' }") < items.indexOf('if (noteEl) items.push({ element: noteEl });'), 'Open for you, the page\'s entries, Arrange, the note');
  assert.match(items, /label: windowMode \? 'Windows' : 'Panels', ariaLabel: `Arrange: \$\{windowMode \? 'Windows' : 'Panels'\}`, items: arrangeItems \}/, 'Arrange is one row naming the mode, its flyout the modes');
  // Show: a switch per module (toggle items, the shared switch look), on while the module is shown, flipping it.
  // Manage tabs after a failed Save (issue #1091, item 2): the sheet takes the server's list again (reload, read after
  // onSave's finally has refreshed it), so a workspace removed before the failure is not listed, nor sent again.
  const manageJs = fs.readFileSync(path.join(ROOT, 'public/manage-tabs.js'), 'utf8');
  assert.match(manageJs, /if \(reload\) \{\n\s*try \{ takeFresh\(await reload\(\)\); \}/, 'a failed Save reads the list again');
  assert.match(manageJs, /draft = \[\.\.\.draft\.filter\(\(d\) => has\(fresh, d\.id\)\)/, 'the draft keeps only what is still there');
  assert.match(manageJs, /kept = fresh;/, 'and Save compares against the fresh list');
  assert.match(space.slice(space.indexOf('function manageTabs('), space.indexOf('function startRename(')), /reload: async \(\) => layoutList\.own,/, 'the page gives it the list refreshed after the failure');
  // New workspace opens the shape picker for it after the name (issue #1091, item 10; decision 49 pairs it with Edit layout).
  const newWs = space.slice(space.indexOf('function openNewWorkspace('), space.indexOf('function openShapeSheet('));
  assert.match(newWs, /pressLayoutTab\(workspace\.id\);\n[^\n]*\n\s*editLayout\(workspace\.id\);/, 'its tab is shown, then Edit layout\'s shape sheet opens for it');
  assert.match(space.slice(space.indexOf('function editLayout('), space.indexOf('function editLayout(') + 300), /openShapeSheet\(null, \{ workspace: ws, start: workspaceStart\(ws\) \}\);/, 'the same sheet, with { workspace, start }');
  assert.match(items, /items\.push\(\{ toggle: true, checked: shown\(m\.id\), icon: m\.icon, tint: colorOf\(m\.id\), label: m\.name, \.\.\.\(m\.description \? \{ tip: m\.description \} : \{\}\), badge: unreadOf\(m\.id\), onPick: \(\) => flipShown\(m\.id\) \}\);/);
  // Arrange (not on a narrow canvas), its flyout: Panels and Windows as a set (radio items, the chosen one checked), then
  // in Panels Unstack all while something is stacked, in Windows Snap to grid (a switch), the grid's size while it is
  // on, and Clean up.
  assert.match(items, /if \(!isNarrow\(\)\) \{\n\s*const windowMode = arrangeMode\(\) === 'window';/);
  assert.match(items, /\{ radio: true, checked: !windowMode, icon: 'fa-solid fa-table-columns', label: 'Panels', onPick: \(\) => setArrangeMode\('panel'\) \}/);
  assert.match(items, /\{ radio: true, checked: windowMode, icon: 'window-restore', label: 'Windows', onPick: \(\) => setArrangeMode\('window'\) \}/);
  const windowOnly = items.slice(items.indexOf('if (windowMode) {'), items.indexOf('function menuEntries() {'));
  assert.match(windowOnly, /\{ toggle: true, checked: snapAllOn\(\), icon: 'border-all', label: 'Snap to grid', onPick: \(\) => setSnapAll\(!snapAllOn\(\)\) \}/);
  assert.match(windowOnly, /if \(snapAllOn\(\)\) \{[\s\S]*?items\.push\(\{ element: snapSizeRow \}\);/);
  assert.match(windowOnly, /\{ icon: 'fa-solid fa-broom', label: 'Clean up', onPick: \(\) => tidyUp\(\) \}/);
  // Clean up in Panels too (plan-workspaces.md, decision 41), before Unstack all; both can be undone (undoable), and Undo
  // is a row of the flyout while it is offered.
  const panelOnly = items.slice(items.indexOf('if (!windowMode) {'), items.indexOf('if (windowMode) {'));
  assert.match(panelOnly, /items\.push\(\{ divider: true \}, \{ icon: 'fa-solid fa-broom', label: 'Clean up', onPick: \(\) => tidyUp\(\) \}\);\n\s*if \(hasStacks\(\)\) items\.push\(\{ icon: 'object-ungroup', label: 'Unstack all', onPick: \(\) => undoable\(unstackAll, /);
  assert.match(items, /if \(undoArrange\) items\.push\(\{ divider: true \}, \{ icon: 'rotate-left', label: undoArrange\.label, onPick: \(\) => undoTidy\(\) \}\);\n\s*return items;/);
  assert.ok(!/Dock all|Snap to a grid/.test(items), 'Dock all is Panel Mode now, Snap to a grid reads Snap to grid');
  // The modes: remembered per person per space (__mode; Panel Mode where nothing is stored), Panel Mode docks everything
  // (dockAll), Window Mode floats what can float, new modules follow the mode, a loaded layout sets it.
  assert.match(canvasJs, /const arrangeMode = \(\) => \(saved\.__mode === 'window' && !locked \? 'window' : 'panel'\);/); // always Panel Mode in a locked workspace
  const setMode = canvasJs.slice(canvasJs.indexOf('  function setArrangeMode(mode) {'), canvasJs.indexOf('  function dockAll() {'));
  // Panel Mode docks every floating module, then brings back the stacks Window Mode put away (plan-panel-stacking.md).
  assert.match(setMode, /saved\.__mode = want;\n\s*persist\(\);\n\s*if \(want === 'panel'\) \{[\s\S]*?\n\s*dockAll\(\);\n\s*if \(!isNarrow\(\)\) restoreStacks\(floating\);\n\s*return;\n\s*\}/);
  assert.match(setMode, /for \(const p of columns\) setMode\(p\.id, 'float'\);/);
  assert.match(setMode, /tidyBoxes\(live\.map/, 'a module with no place of its own is tidied around the rest');
  assert.match(canvasJs, /if \(arrangeMode\(\) === 'window'\) return supports\(p, 'float'\) \? 'float' : 'dock';/, 'preferredMode follows the mode');
  assert.match(canvasJs, /if \(plan\.modules\.length\) saved\.__mode = plan\.modules\.every\(\(want\) => want\.mode === 'float'\) \? 'window' : 'panel';/, 'loadLayout sets the mode from the layout');
  // Snap to grid moves nothing between docked and floating (the mode does that): on, every floating module to its
  // nearest free cells; off, free again.
  const snapAll = canvasJs.slice(canvasJs.indexOf('  function setSnapAll(on) {'), canvasJs.indexOf('  // --- the arrange mode'));
  assert.ok(!/setMode\(/.test(snapAll), 'setSnapAll() never docks or floats a module');
  assert.match(snapAll, /applySnapLayout\(mods\);/);
  // The Layout menu's switch is the only one (Thomas, 2026-10-13): no snap button on a module's titlebar, no setSnap,
  // and a module's own stored `snap` is ignored and never written.
  assert.ok(!/data-snap|function setSnap\(|function paintSnap\(/.test(canvasJs), 'a module window has no snap switch of its own');
  assert.match(canvasJs, /const snapping = \(\) => snapAllOn\(\);/, 'snapping is the space-wide switch alone');
  assert.ok(!/remember\([^)]*\bsnap:/.test(canvasJs) && !/before: \{\}/.test(canvasJs), 'a module\'s own snap and __snap.before are never written');
  // host-menu.js: the item kinds the Layout menu needs, in the one shared component.
  for (const needle of ['item.toggle', 'item.radio', 'item.keepOpen', 'item.heading', 'item.element', 'item.more', "'menuitemcheckbox'", "'menuitemradio'", 'export function refreshHostMenu()', 'export function hostMenuOpen(trigger)', 'export function mountHostMenu(container, items)']) assert.ok(menuJs.includes(needle), `host-menu.js has ${needle}`);
  assert.match(menuJs, /if \(item\.keepOpen \|\| item\.toggle\) \{/, 'a switch or a keepOpen item leaves the menu open and draws it again');
  // The switch look is the Fields' switch (36 by 20, thumb 14), drawn by the Menus block of system.css at the row's end.
  const menusCss = fs.readFileSync(path.join(ROOT, 'public/sdk/system.css'), 'utf8');
  assert.match(menusCss, /\.host-menu-switch \{[\s\S]*?width: 36px;\s*height: 20px;/);
  assert.match(menusCss, /\.host-menu-item\[aria-checked="true"\] > \.host-menu-switch \{ background: var\(--accent-fill\); \}/);
  // The old panel is gone: no section rules, no hand-rolled list under the button.
  for (const cls of ['.module-chooser-arrange', '.module-chooser-show', '.module-chooser-section', '.module-chooser-action', '.module-chooser-layouts', '.module-chooser-toggle']) assert.ok(!css.includes(cls), `${cls} is gone from the stylesheet`);
  assert.ok(!/setMenuOpen|positionMenu/.test(canvasJs), 'canvas.js draws no menu of its own');
  // The note: the page's element, the menu's last row, still role="status" (check-canvas holds the rest).
  assert.match(space, /noteEl: menuNote,/);
});

test('a tab menu\'s own entries (plan-workspaces.md, decisions 39, 40 and 44): the layouts for everyone that load as their tab does, New layout for everyone for those who may share, Rename and Delete only on a workspace the person added; New workspace from the + in the left nav\'s foot; no saved layouts or favorites of one\'s own', () => {
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const items = space.slice(space.indexOf('function tabMenuItems(id) {'), space.indexOf('async function deleteShared('));
  // Bring everyone here is the menu's lead (one menu per tab, Thomas, 2026-12-03), not an entry of the workspace's own.
  assert.match(space.slice(space.indexOf('function bringItems(id) {'), space.indexOf('function tabMenuItems(id) {')), /if \(!layoutList\.spaceId \|\| !mayBring\(\) \|\| !bringable\(id\)\) return \[\];\n\s*return \[\{ icon: 'people-arrows', label: 'Bring everyone here',/, 'Bring everyone here, for those who may, on a workspace shown for everyone');
  // A shared workspace's tab (plan-shared-workspaces.md, step 3), for those who may share (the server's canShare, never a
  // guest): Edit layout, Rename, Change icon, Delete for everyone and Bring everyone here. No Layouts list: each is a tab.
  assert.match(items, /const shared = findShared\(id\);\n\s*if \(shared && layoutList\.canShare && !guestMode\) \{/, 'a shared tab\'s entries only for those who may share');
  for (const label of ['Edit layout', 'Rename', 'Change icon', 'Delete']) assert.ok(items.includes(`label: '${label}'`), `a shared tab offers ${label}`);
  assert.match(items, /confirm: `Delete \$\{shared\.name\} for everyone\?`, armed: true/);
  assert.ok(!/Bring everyone here/.test(items), 'the workspace\'s own entries hold no Bring (it is the lead)');
  assert.ok(!/heading: 'Layouts'|layoutRowItems|mayChangeLayout|maySetDefault/.test(space), 'no Layouts list and no default to set in the tab menu: every shared workspace is a tab');
  assert.match(items, /const own = findOwn\(id\);\n\s*if \(own && mayOwn\(\)\) \{/, 'Rename and Delete on one the person added');
  // Edit layout (decisions 40 and 45) on a workspace the person added; the same picker sheet.
  assert.match(items, /items\.push\(\{ icon: 'table-columns', label: 'Edit layout', onPick: \(\) => editLayout\(id\) \}\);/, 'Edit layout on an editable workspace');
  assert.match(space, /openShapeSheet\(null, \{ workspace: ws, start: workspaceStart\(ws\) \}\)/, 'Edit layout is the layout picker sheet, not a second editor');
  assert.match(items, /label: 'Delete', confirm: `Delete \$\{own\.name\}\?`, armed: true/);
  assert.ok(!/label: 'New layout'|Save as new layout|openSaveLayout|isFavorite|setFavorite/.test(space), 'no layouts or favorites of one\'s own');
  // Read again as a menu opens, drawn again while it is open.
  assert.match(space, /onMenu: \(open\) => \{ if \(open\) refreshLayouts\(\); \},/);
  assert.match(space, /mayOwn\(\) \? layoutRequest\('GET', `\/api\/spaces\/\$\{encodeURIComponent\(id\)\}\/workspaces`\)\.catch\(\(\) => null\) : null,/, 'the person\'s own workspaces, beside the layouts');
  // New workspace: the plus in the left nav's foot opens its menu (plan-left-nav-layout.md, step 4), a name
  // in the small sheet, POST, then its tab is shown; the limit says so.
  assert.match(space, /\{ icon: 'plus', label: 'New workspace', onPick: \(\) => \{ tabMenuOpener = from; openNewWorkspace\(\); \} \}/);
  assert.ok(!/newWorkspaceRow/.test(space), 'a press on the plus makes nothing: no function names a workspace on a bare press');
  assert.match(space, /onAdd: \(from\) => openNewWorkspaceMenu\(from\),/, 'the plus opens New workspace\'s menu and nothing else');
  const add = space.slice(space.indexOf('function openNewWorkspace() {'), space.indexOf('function renameWorkspace('));
  assert.match(add, /layoutRequest\('POST', `\/api\/spaces\/\$\{encodeURIComponent\(id\)\}\/workspaces`, \{ name \}\)/);
  assert.match(add, /pressLayoutTab\(workspace\.id\);/);
  const ren = space.slice(space.indexOf('function renameWorkspace('), space.indexOf('async function deleteWorkspace('));
  assert.match(ren, /layoutRequest\('PATCH', `\/api\/spaces\/\$\{encodeURIComponent\(layoutSpaceId\(\)\)\}\/workspaces\/\$\{encodeURIComponent\(workspaceId\)\}`, \{ name \}\)/);
  const del = space.slice(space.indexOf('async function deleteWorkspace('), space.indexOf('function startRename('));
  assert.match(del, /if \(currentLayoutTab === workspaceId\) \{ const to = fallbackTab\(workspaceId\); if \(to\) pressLayoutTab\(to\); else showNoWorkspace\(\); \}/, 'another tab first, when it is the one shown');
  assert.match(del, /canvas\.forgetWorkspace\(workspaceId\);/);
  // The sheet: a <dialog> with Name, the refusal, Save and Cancel.
  const sheet = space.slice(space.indexOf('function openLayoutSheet('), space.indexOf('function openNewWorkspace() {'));
  assert.match(sheet, /dlg\.className = 'layout-sheet';/);
  for (const needle of ['<span class="layout-field-label">Name</span>', 'id="layout-name"', "submit: true,", "ids: { save: 'layout-save', cancel: 'layout-cancel' },"]) assert.ok(sheet.includes(needle), `the sheet has ${needle}`);
  assert.match(sheet, /dlg\.showModal\(\);/);
  assert.match(fs.readFileSync(path.join(ROOT, 'public/sdk/system.css'), 'utf8'), /:is\(\.sdk-editor, \.layout-sheet, [^)]*\) \{[^}]*background: var\(--surface-panel\);/, 'the sheet is the dialog shell (the Dialogs block of system.css)');
  assert.match(space, /const layoutSpaceId = \(\) => \(currentSpace && !currentSpace\.isAside \? currentSpace\.id : null\);/);
});

test('the first visit (plan-shared-workspaces.md, step 3): the workspace a visit opens on, named by the page and restored by the canvas; no Make default in a tab menu; availability is gone from the pages', () => {
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const canvasJs = fs.readFileSync(path.join(ROOT, 'public/canvas.js'), 'utf8');
  const settings = fs.readFileSync(path.join(ROOT, 'public/space-setup.js'), 'utf8');
  const settingsHtml = settings; // the panel draws its markup in space-setup.js (space-settings.html is gone)
  // What opens first is the first tab in the bar (plan-settings-cleanup.md, decision 12), never a tab menu's Make default.
  assert.ok(!/Make default|Stop using as default|function setDefaultLayout\(|function layoutRowItems\(/.test(space), 'no Make default in the page');
  assert.match(space, /canSetDefault: Boolean\(got\.canSetDefault\)/, 'read from GET .../layouts');
  // The workspace a visit opens on: this person's last, else the server's first visit, else the first tab (firstVisitLayout);
  // the canvas restores it as this person left it, from its own start (startOf).
  const firstFn = space.slice(space.indexOf('function firstTabFor() {'), space.indexOf('function showNoWorkspace() {'));
  assert.match(firstFn, /const id = firstVisitLayout\(\{ firstVisit: layoutList\.firstVisit, guest, last: restorableLast\(\) \}\);/);
  assert.match(firstFn, /if \(!id\) return fallbackTab\(\);/, 'none set: the first tab');
  assert.match(space, /currentLayoutTab = currentSpace\.isAside \? null : onWorkspace \? place : firstTabFor\(\);\n\s*syncConferenceView\(\);\n\s*canvas\.restore\(\{ tab: currentLayoutTab, \.\.\.startOf\(currentLayoutTab\) \}\);/, 'entering a space restores the workspace it opens on');
  assert.ok(!/spaceDefaultLayout|spaceFirstVisit|entering = Boolean/.test(canvasJs), 'the canvas reads no first visit of its own: the page names the workspace');
  // Availability is gone from the pages (plan-layout-views.md, step 6): no "every space" checkbox on Manage > Modules,
  // no per-module switches in space settings' Modules tab, and no note beside Enable about where a module may be.
  const adminSrc = fs.readFileSync(path.join(ROOT, 'public/admin.js'), 'utf8');
  assert.doesNotMatch(adminSrc, /data-module-all-spaces|allSpaces/, 'Manage > Modules has no per-space availability checkbox');
  assert.match(adminSrc, /> Available in every \$\{escapeHtml\(word\('space'\)\)\}<\/label>/, "Manage > Modules' switch says Available in every <space> (Thomas, 2026-12-30)");
  assert.doesNotMatch(adminSrc, /isLobby|m\.lobby|notInLobby/, 'a module that is on is in every space: no note beside Enable');
  assert.doesNotMatch(settings, /allSpaces|\.spaces\b|on for every|data-module|switchRowHtml/, 'the Set up panel has no availability switches ("off in this" left out: Use AI in this space is the panel\'s own AI switch)');
  assert.doesNotMatch(settings, /setup-module-list|paintModuleList|keeps only chat, the call/, 'the Settings tab has no read-only module list (Thomas): not the list, its loading state, nor a hint about where modules may be');
  assert.doesNotMatch(settings, /Turn one on or off on the/, 'the old line under the list is gone from Settings');
  assert.ok(!/setup-modules-note|All modules/.test(settings), 'no All modules section and no note of its own: each module place links one level up (plan-settings-cleanup.md, step 2)');
  assert.match(settings, /group\.querySelector\('\[data-up-link\]'\)\.href = `\/admin#modules\/\$\{encodeURIComponent\(id\)\}`;/, 'an owner\'s module place links to the module in Manage, where it is turned on and set for everywhere');
  assert.doesNotMatch(settingsHtml, /Switch one on|marked on for every/, 'the Modules hint no longer offers a switch');
  // #237, then issue #1091 item 4 (the tab menu was long): the tab menu's Open for you rows show names only, and a module's
  // one-line description is the row's tooltip (tip); the composite keeps it. (The Set up panel's own read-only list is gone.)
  assert.match(canvasJs, /\.\.\.\(m\.description \? \{ tip: m\.description \} : \{\}\)/, 'the tab menu\'s Open for you rows carry the description as their tooltip');
  assert.doesNotMatch(canvasJs.slice(canvasJs.indexOf('function menuEntries('), canvasJs.indexOf('let menuTrigger')), /hint:/, 'and draw no description line under the name');
  assert.match(fs.readFileSync(path.join(ROOT, 'public/host-menu.js'), 'utf8'), /aria-describedby/, 'the menu reads the description after the name');
  assert.match(fs.readFileSync(path.join(ROOT, 'public/composites.js'), 'utf8'), /icon: m\.icon, description: m\.description,/, 'a composite keeps its main\'s description');
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8'), /\.setup-module-(about|list|text)/, 'the list\'s styles went with it');
  // Set up has no Opens with line and no Stop using it, and no Opens first (decision 12): the first tab in the bar opens first.
  assert.ok(!/setup-opens-with|Stop using it|stopUsingLayout|fixedAvailable/.test(settings), 'no Opens with line in Set up');
  assert.ok(!/Opens first|First visit|setup-first-visit|defaultLayout|withOpensFirst/.test(settings), 'no Opens first, no First visit and no defaultLayout in Set up');
  assert.ok(!/defaultLayout/.test(space), 'nor in the page');
  assert.ok(!/state\.draft\.opensWith|data-opens|setSwitch/.test(settings), 'Opens with has no switches and no draft: the template decides');
});

test('layouts for everyone are shapes (plan-layout-picker.md, step 6): New layout for everyone and Edit open the picker in a sheet, Save sends the shape, a refusal is filed by part, the maker\'s line on the shared row only where cantOpen came, and no free-form save for everyone', () => {
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const setup = fs.readFileSync(path.join(ROOT, 'public/space-setup.js'), 'utf8');
  const hostMenu = fs.readFileSync(path.join(ROOT, 'public/host-menu.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  // New workspace for everyone (plan-shared-workspaces.md, step 3): in New workspace's menu in the left nav, only for those
  // who may share; a name first (openNewSharedWorkspace), then the picker's two steps. The maker's notice is the picker's
  // (cantOpen), no row line.
  assert.match(space, /\{ icon: 'user-group', label: 'New workspace for everyone', onPick: \(\) => \{ tabMenuOpener = from; openNewSharedWorkspace\(\); \} \}/);
  const newShared = space.slice(space.indexOf('function openNewSharedWorkspace() {'), space.indexOf('function renameWorkspace('));
  assert.match(newShared, /if \(!id \|\| !layoutList\.canShare \|\| guestMode\) return;/, 'only for those who may share');
  assert.match(newShared, /if \(layoutSpaceId\(\) === id\) openShapeSheet\(null, \{ name \}\);/, 'then the picker, with the name');
  assert.ok(!/function sharedRowLine\(/.test(space), 'no row line: the Layouts list is gone');
  assert.match(space, /cantOpen: got\.cantOpen && typeof got\.cantOpen === 'object' && !Array\.isArray\(got\.cantOpen\) \? got\.cantOpen : null,/, 'read from GET .../layouts');
  assert.match(space, /const emptyLayoutList = \(spaceId = null\) => \(\{ spaceId, shared: \[\], system: \[\], bar: \[\], own: \[\], ownLimit: 0, cantOpen: null, firstVisit: null,/, 'every empty list has no cantOpen');
  // The sheet: the picker, its own bar off, in a <dialog> on the shared action bar.
  const sheet = space.slice(space.indexOf('function openShapeSheet('), space.indexOf('// Change icon (plan-layout-views.md'));
  assert.match(sheet, /if \(!id \|\| \(personal \? !mayOwn\(\) \|\| !start : !layoutList\.canShare\)\) return;/, 'only for those who may share (Edit layout: anyone who keeps workspaces)');
  assert.match(sheet, /dlg\.className = 'layout-sheet layout-shape-sheet';/);
  assert.match(sheet, /bar: false,\n\s*step: 1,/, 'the editor always opens on step 1, Pick a shape (the current shape chosen)');
  assert.ok(!/picker\.setStep\(/.test(sheet), 'no opening skips step 1');
  assert.match(sheet, /const picker = createLayoutPicker\(\{[\s\S]*?record: editing \? \{ shape: editing\.shape, areas: editing\.areas\.slice\(\) \} : personal && start\.record \? [^\n]*,[\s\S]*?parts: canvas\.compositeParts\(\),[\s\S]*?cantOpen: personal \? null : layoutList\.cantOpen,[\s\S]*?bar: false,/, 'the picker on the record, the composite parts here and the maker\'s notice');
  assert.match(sheet, /\.filter\(\(m\) => m && !COLUMN_IDS\.includes\(m\.id\) && m\.canvas\)/, 'areas offer the modules on here with a place on the canvas, never the chat or the call');
  assert.match(sheet, /: \{ name, shared: true, shape: record\.shape, areas: record\.areas \};/, 'New: POST { name, shared: true, shape, areas }');
  assert.match(sheet, /\? \{ \.\.\.\(name !== editing\.name \? \{ name \} : \{\}\), \.\.\.\(!same\(record, startRecord\) \? \{ shape: record\.shape, areas: record\.areas \} : \{\}\) \}/, 'Edit: PUT only what changed, the shape with its areas');
  assert.match(sheet, /layoutRequest\(editing \? 'PUT' : 'POST', layoutUrl\(id, editing \? editing\.id : ''\), body\)/);
  // A refusal: shape and areas under the shape in the picker, the rest under the name; text only.
  assert.match(sheet, /const inPicker = problems\.filter\(\(_, i\) => parts\[i\] === 'shape' \|\| parts\[i\] === 'areas'\);/);
  assert.match(sheet, /picker\.refuse\(inPicker\.join\(' '\)\);\n\s*showError\(here\.join\(' '\)\);/);
  assert.match(sheet, /const showError = \(text\) => \{ errorEl\.textContent = text;/, 'a sentence is text, never HTML');
  assert.ok(!/innerHTML[^;]*(err|problem|name)/i.test(sheet.replace(/dlg\.innerHTML = `[\s\S]*?`;/, '')), 'nothing from the server or the name goes through innerHTML');
  assert.match(space, /problems = Array\.isArray\(data\.problems\)[^\n]*\n\s*const parts = Array\.isArray\(data\.parts\) \? data\.parts : \[\];/, 'layoutRequest keeps problems and parts');
  for (const needle of ['actionBar({', 'bar.bindEscape(dlg);', "dlg.addEventListener('cancel', (event) => { event.preventDefault(); bar.requestCancel(); });", 'form.appendChild(bar.el);']) assert.ok(sheet.includes(needle), `the sheet has ${needle}`);
  assert.match(sheet, /if \(!editing\) pressLayoutTab\(saved\.id\);/, 'a new layout is shown at once');
  // The independent read of d781d670: a shape refusal takes the keyboard (never left on <body>); the sheet's body scroll
  // closes an area menu; a module not offered here is named, not its id; the Edit sheet opens unchanged; the keyboard goes
  // back to the Layouts row.
  assert.match(sheet, /if \(here\.length\) \{ input\.focus\(\); return; \}\n[^\n]*\n\s*const said = picker\.el\.querySelector\('\.layout-picker-error'\);\n\s*if \(said && !said\.hidden\) \{ said\.tabIndex = -1; said\.focus\(\); \}/, 'a refusal about the shape or areas takes the keyboard');
  assert.match(sheet, /dlg\.querySelector\('\.layout-form-body'\)\.addEventListener\('scroll', \(\) => closeHostMenu\(\), \{ passive: true \}\);/, 'scrolling the sheet closes an open area menu');
  assert.match(sheet, /\.map\(\(a\) => \(\{ id: a, name: moduleNameHere\(a\), icon: [^\n]*\}\)\);[\s\S]*?modules,\n\s*others,/, 'a module the layout names that is not offered here is drawn by its name');
  assert.match(space, /const moduleNameHere = \(id\) => cleanText\(moduleHere\(id\)\?\.name \|\| ''\) \|\| cleanText\(nameFromServer\(id\)\) \|\| cleanText\(String\(id\)\);/, 'names come from the space, then the names the server sends a maker (GET .../layouts `names`), each cleaned as the picker cleans one, so the row and the picker read the same; never an id made into a word');
  assert.match(space, /import \{ createLayoutPicker, cleanText \} from '\/layout-picker\.js';/, 'the picker\'s own cleanText');
  assert.ok(!/its id made readable/.test(space), 'the stale comment is gone');
  // A maker's names arrive with cantOpen and only then (server 20c9723b); a member or a guest has none and the page asks for none.
  assert.match(space, /names: got\.cantOpen && got\.names && typeof got\.names === 'object' && !Array\.isArray\(got\.names\) \? got\.names : null,/, 'names are read only beside cantOpen');
  assert.match(space, /const nameFromServer = \(id\) => \(layoutList\.names && Object\.prototype\.hasOwnProperty\.call\(layoutList\.names, id\)/, 'an own key only (no __proto__)');
  assert.ok(!/api\('GET', '\/api\/modules'\)/.test(space.slice(space.indexOf('// --- the layouts and workspaces of the space'), space.indexOf('// Change icon (plan-layout-views.md'))), 'the Layouts section asks for no catalog: nothing beyond GET .../layouts');
  assert.ok(sheet.indexOf('const startRecord = picker.value();') > sheet.indexOf('const picker = createLayoutPicker({'), 'the start record is the picker\'s read, so an unchanged Edit sheet is not dirty');
  assert.match(sheet, /if \(!savedNow && backTo\) backToLayouts\(backTo\);/, 'Cancel and Escape put the keyboard back on Edit layout in the tab menu');
  assert.match(sheet, /else if \(!savedNow && tabMenuOpener === spaceNav\.addButton && tabMenuOpener\.getClientRects\(\)\.length\) tabMenuOpener\.focus\(\);/, 'a new one asked for from the plus\'s menu goes back to the plus');
  assert.match(sheet, /setTimeout\(\(\) => \{ const caret = tabMenuButton\(currentLayoutTab\);/, 'Save puts the keyboard on the tab\'s caret once the list is drawn again');
  const back = space.slice(space.indexOf('function backToLayouts('), space.indexOf('// Change icon (plan-layout-views.md'));
  assert.match(back, /if \(!canvas\.menuOpen\(\)\) openTabMenu\(currentLayoutTab\);/, 'the tab menu opens again under the shown tab\'s caret');
  assert.match(back, /querySelector\('\.host-menu:not\(\.host-menu-inline\)'\)/, 'and the row is found in that popover');
  assert.match(back, /`More for \$\{more\}`/, 'Edit\'s row is its "..."');
  // A shape loads from a tab and the menu; nothing writes the canvas over a shape (no Update, no Replace).
  assert.ok(!/function updateLayout\(|function replaceLayout\(/.test(space));
  // The menu opens inside the dialog (else the modal makes it inert); the sheet is wide.
  assert.match(hostMenu, /const layer = \(!inline && trigger\.closest && trigger\.closest\('dialog\[open\]'\)\) \|\| doc\.body;/);
  assert.match(hostMenu, /\n {2}layer\.appendChild\(menu\);/);
  // The sheet's width is the dialog shell's browse width (system.css, with the other browsing dialogs); style.css sets no --dlg-w.
  assert.match(fs.readFileSync(path.join(ROOT, 'public/sdk/system.css'), 'utf8'), /:is\([^)]*\.layout-shape-sheet[^)]*\) \{ --dlg-w: var\(--dlg-w-browse\); \}/);
  assert.ok(!/--dlg-w:/.test(css), 'no --dlg-w in style.css');
  // Set up's Shared workspaces points to the picker, not to a free-form save.
  assert.match(setup, /Make one with New workspace for everyone, from the \+ at the foot of the left nav\./, "Set up's Layout tab points to the + in the left nav's foot, where a workspace for everyone is made");
  assert.ok(!/save one from the/.test(setup), 'the old way is gone');
});

test('the layout tabs (plan-layout-views.md, steps 2 and 3; plan-left-nav-layout.md, step 4): the left nav\'s list, from layoutTabs(), a press loads the layout (Calendar and Map too), each editable workspace remembers its own, the list scrolls (no "..."), and the favorites left the right zone', () => {
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  const src = fs.readFileSync(path.join(ROOT, 'public/nav-bar.js'), 'utf8');
  const canvasJs = fs.readFileSync(path.join(ROOT, 'public/canvas.js'), 'utf8');
  // The left nav holds the tabs (plan-left-nav-layout.md, step 4): no registry tool for them, nothing that fits them to a
  // bar, no "..." of their own (the list scrolls inside the nav). The phase chip is not in the top bar
  // (plan-space-status-strip.md, step 1).
  assert.ok(!/id: 'layout-tabs'/.test(space), 'the tabs are not a registry tool');
  assert.ok(!/fitLayoutTabs|layoutTabsWanted|layoutTabsMore|layout-tabs-more|layout-tab-out/.test(space), 'no fit and no "..." for the tabs');
  assert.ok(!/yieldFirst/.test(space + src), 'nothing gives way before the tabs any more (Who is here is in the right zone)');
  assert.ok(!/id: 'phase-chip', bar: 'primary'/.test(space), 'the chip is not in the top bar');
  assert.ok(!/nav\.register\(\{ [^\n]*bar: 'primary'[^\n]*element: (phaseChip|statusStrip)/.test(space), 'nor is the strip');
  assert.ok(!/id: 'view-workspace'|`dest-\$\{|spaceViews/.test(space), 'no view tools beside the tabs (plan-layout-views.md, step 3)');
  assert.match(space, /const columnHolds = \(\) => oneBar\(\);/, 'the column holds the tabs only in a space, never on Home over it (an aside has none to hold); a guest has no tabs');
  assert.match(space, /function spaceNavShown\(\) \{\n\s*return columnPerson\(\) && !phoneWidth\(\);/, 'the column is never on a phone (the drawer is); in an aside it is, with its temporary card');
  assert.match(space, /spaceNav\.hold\(\{ workspaces: layoutTabsEl, rename: [^\n]*\}\);/, 'the nav holds the tabs, in the project\'s cover card (plan-left-nav-cards.md), wide and in the phone drawer');
  assert.match(space, /spaceNav\.hold\(\{ setup: setupTool \}\);/, 'and Set up wider than a phone');
  assert.ok(!/\.topbar > \.nav-left > \.layout-tabs/.test(css), 'no top-bar rules for the tabs');
  assert.match(css, /\n\.space-nav-body \{[^}]*overflow-y: auto;/, 'the list scrolls inside the nav (the projects\' area, which holds the project\'s card and its workspaces)');
  // The group and its tabs: ids `layout-tab-<id>`, the link look, the current one marked.
  assert.match(space, /layoutTabsEl\.id = 'layout-tabs';/);
  assert.match(space, /layoutTabsEl\.setAttribute\('role', 'group'\);\nlayoutTabsEl\.setAttribute\('aria-label', 'Workspaces'\);/);
  const render = space.slice(space.indexOf('function renderLayoutTabs('), space.indexOf('function markLayoutTabs('));
  assert.match(render, /b\.id = t\.id;\n\s*b\.className = 'core-link layout-tab';\n\s*b\.dataset\.layoutTab = t\.layout;\n\s*b\.title = t\.label;\n\s*b\.setAttribute\('aria-label', t\.label\);/);
  assert.match(space, /if \(b\.dataset\.layoutTab === shown\) b\.setAttribute\('aria-current', 'page'\); else b\.removeAttribute\('aria-current'\);/);
  assert.match(space, /function renderLayouts\(\) \{\n\s*renderLayoutTabs\(\);/, 'drawn whenever the menu\'s list is');
  assert.match(space, /const shownLayoutTab = \(\) => currentLayoutTab;/, 'the tab shown is the canvas\'s, no view over it');
  // A press (plan-shared-workspaces.md, step 3): every tab is a workspace, shown through canvas.showWorkspace with its own
  // start (startOf: a shared one's shape and the version arranged from, a module's own, one the person added); the canvas
  // puts back this person's arrangement of it. The bars are drawn again (the focused module's tools change with it).
  const press = space.slice(space.indexOf('function pressLayoutTab('), space.indexOf("layoutTabsEl.addEventListener('click'"));
  assert.match(press, /currentLayoutTab = id;\n\s*renderLayoutTabs\(\);\n\s*nav\.draw\(\);/);
  assert.match(press, /canvas\.showWorkspace\(id, \{ \.\.\.startOf\(id\), fresh \}\);/, 'one path for every tab');
  assert.ok(!/holdMemory|loadLayout|isEditable/.test(press), 'nothing held, nothing loaded over an arrangement');
  assert.ok(!/showView|viewFrame|destinationsNow/.test(press), 'no view code: one path for every tab');
  assert.ok(!/function showView\(|function drawViews\(|function markViews\(|let currentView\b|currentView ===/.test(space), 'the view code is gone');
  assert.match(space, /currentLayoutTab = null; \/\/ entering a space opens on its own first workspace/);
  // Every workspace remembers its own: canvas.js keeps each one's arrangement by id, writes it to its own arrangement, with
  // the version of a shared one it was arranged from (base), and holds nothing.
  assert.ok(!/holdMemory|resumeMemory|held = \{ space/.test(canvasJs), 'no hold: every tab is a workspace');
  assert.match(canvasJs, /if \(!spaceId \|\| holdStore\) return; \/\/ an aside remembers nothing/);
  assert.match(canvasJs, /if \(workspaceId && workspaceId !== id && !guest\) arrangements\.set\(workspaceId, structuredClone\(saved\)\);/);
  assert.match(canvasJs, /const url = `\/api\/spaces\/\$\{encodeURIComponent\(job\.space\)\}\/workspaces\/\$\{encodeURIComponent\(job\.workspace\)\}\/arrangement`;/, 'each written to its own arrangement');
  assert.ok(!/\.layout-tab-out/.test(css), 'no rules for tabs that left into a "..."');
  // The favorites left the right zone: no group, no right-zone fit, no shortened names; the note hangs under the tabs.
  assert.ok(!/id: 'layout-favorites'|fitFavorites|labelsThatFit|FAVORITE_NAME_/.test(space), 'no favorites group in the right zone');
  assert.ok(!/labelsThatFit/.test(src), 'no shortened names in nav-bar.js');
  // The right zone's one fit (fitRight) is Who is here's in the top bar (plan-left-nav-layout.md, step 4), told what the
  // rest of the bar leaves it, never names shortened to fit.
  assert.match(src, /function fitRight\(bar, \{ width, gap \}\) \{/);
  assert.ok(!/\.layout-favorites \{|\.layout-favorite \{|\.layout-favorite-name/.test(css), 'no favorites rules in the stylesheet');
  assert.match(space, /favoritesNote\.id = 'layout-favorites-note';/);
  assert.match(space, /favoritesNote\.setAttribute\('aria-hidden', 'true'\);/);
  assert.match(space, /if \(noteUnderFavorites && t\) showFavoritesNote\(t\);/, 'a tab\'s load note under the tab (and #layout-announce as before)');
  assert.match(space, /favoritesNoteTimer = setTimeout\(\(\) => showFavoritesNote\(''\), 6000\);/);
  assert.match(css, /\.layout-favorites-note \{[^}]*position: fixed;[^}]*background: var\(--bg-section\);/);
});

test('Rename and Change icon (plan-layout-views.md, step 4; plan-workspaces.md, decision 43): a layout for everyone\'s ... gains Change icon; the fixed tabs are the owner\'s, so no row of them to rename or re-icon; Change icon is a sheet on the shared action bar with a radiogroup grid', () => {
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  assert.ok(!/function systemRowItems\(|systemLayoutUrl/.test(space), 'no system row: a person neither renames nor re-icons the owner\'s tabs');
  // On a shared workspace's tab menu, for those who may share (plan-shared-workspaces.md, step 3).
  const rowFn = space.slice(space.indexOf('function tabMenuItems(id) {'), space.indexOf('async function deleteShared('));
  assert.match(rowFn, /label: 'Rename', onPick: \(\) => startRename\(id\) \}\);\n\s*items\.push\(\{ icon: 'icons', label: 'Change icon', onPick: \(\) => startChangeIcon\(id\) \}\);\n\s*items\.push\(\{ icon: 'trash', label: 'Delete'/);
  assert.ok(rowFn.indexOf("label: 'Change icon'") > rowFn.indexOf('if (shared && layoutList.canShare && !guestMode) {'), 'only where the workspace may be changed');
  const rename = space.slice(space.indexOf('function startRename('), space.indexOf('// New layout for everyone, and Edit'));
  assert.match(rename, /await layoutRequest\('PUT', layoutUrl\(layoutSpaceId\(\), layoutId\), \{ name \}\);\n\s*sheet\.close\(\);\n\s*await refreshLayouts\(\);/);
  const sheet = space.slice(space.indexOf('function openLayoutSheet('), space.indexOf('function openNewWorkspace() {'));
  assert.match(sheet, /if \(!value\) \{ sheet\.error\(`Give the \$\{what\} a name\.`\); return false; \}/);
  // Change icon: a <dialog> on the shared action bar, Save off until another icon is picked, no outside close, Escape asks.
  const icon = space.slice(space.indexOf('function openIconSheet('), space.indexOf('function startChangeIcon('));
  assert.match(icon, /dlg\.className = 'layout-sheet layout-icon-sheet';/);
  assert.match(icon, /const choices = layoutIconChoices\(\{ icons: getIcons\(\), system: layoutList\.system, current \}\);/, 'the set the server takes');
  assert.match(icon, /<div class="layout-icon-picker" id="layout-icon-picker"><\/div>/, 'the grid is the shared icon picker\'s');
  assert.match(icon, /const picker = iconPicker\(dlg\.querySelector\('#layout-icon-picker'\), \{\n\s*icons: choices,\n\s*value: chosen,\n\s*label: 'Icon',\n\s*search: true,\n\s*onPick: \(e\) => \{ chosen = e\.id; bar\.refresh\(\); \},/, 'every icon in it, the current one marked, a search, a pick is the choice');
  assert.match(space, /import \{ iconPicker \} from '\/icon-picker\.js';/);
  assert.ok(!/icon-grid|data-icon-choice|iconMatches|gridStep/.test(icon), 'no grid of its own');
  assert.match(icon, /\$\{defaultIcon \? '<button type="button" class="btn btn-small layout-icon-reset" id="layout-icon-reset">Reset to default<\/button>' : ''\}/);
  assert.match(icon, /ids: \{ save: 'layout-icon-save', cancel: 'layout-icon-cancel' \},\n\s*dirty: \(\) => chosen !== current,/);
  assert.match(icon, /dlg\.addEventListener\('cancel', \(event\) => \{ event\.preventDefault\(\); bar\.requestCancel\(\); \}\);/);
  const change = space.slice(space.indexOf('function startChangeIcon('), space.indexOf('// --- the layout tabs (plan-layout-views.md'));
  assert.match(change, /await layoutRequest\('PUT', layoutUrl\(layoutSpaceId\(\), layoutId\), \{ icon \}\);/);
  assert.match(change, /await refreshLayouts\(\);/);
  // The tabs redraw on a new icon or name (their key holds both).
  // (and whether this person may bring everyone here: a fixed tab's faces then wear a caret)
  assert.match(space, /const key = JSON\.stringify\(\[list\.map\(\(t\) => \[t\.id, t\.icon, t\.label, t\.pinned === true, hasMenu\(t\.layout\)\]\), mayBring\(\), dash\]\);/, "the rows are drawn again when the Dashboard row comes or goes (dashFor)");
  assert.match(css, /\.layout-field-hint \{[^}]*color: var\(--text-dim\);/);
});

test('layoutIconChoices() and gridStep() (plan-layout-views.md, step 4): the set, the arrows (the search is the icon picker\'s: check-icon-picker)', () => {
  const icons = [
    { id: 'couch', classes: 'fa-solid fa-couch', label: 'couch' },
    { id: 'github', classes: 'fa-brands fa-github', label: 'github' },
    { id: 'star', classes: 'fa-regular fa-star', label: 'star' },
    { id: 'dragon', classes: 'fa-solid fa-dragon fa-fw', label: 'Dragon' },
    { id: 'BAD id', classes: 'fa-solid fa-BAD id' },
    { id: 'couch', classes: 'fa-solid fa-couch', label: 'again' },
  ];
  const system = [
    { id: 'workspace', icon: 'couch', defaultIcon: 'columns' },
    { id: 'calendar', icon: 'calendar-check', defaultIcon: 'calendar-check' },
  ];
  const list = layoutIconChoices({ icons, system, current: 'mug-hot' });
  assert.deepEqual(list.map((c) => c.id), ['columns', 'object-group', 'couch', 'calendar-check', 'calendar-days', 'map-location-dot', 'dragon', 'mug-hot'], 'the defaults, the environment\'s solid ones once each, then the current one');
  assert.equal(list.find((c) => c.id === 'dragon').label, 'Dragon', 'the list\'s own label');
  assert.equal(list.find((c) => c.id === 'map-location-dot').label, 'map location dot', 'else the id\'s words');
  assert.ok(!list.some((c) => c.id === 'github' || c.id === 'star'), 'a brand or regular icon is not drawn as fa-solid, so not offered');
  assert.deepEqual(layoutIconChoices().map((c) => c.id), ['columns', 'object-group', 'calendar-days', 'map-location-dot'], 'nothing read yet: the defaults');
  assert.equal(layoutIconChoices({ current: 'Not<ok>' }).length, 4, 'a malformed current is left out');
  // 10 icons, 4 to a row: 0 1 2 3 / 4 5 6 7 / 8 9.
  assert.equal(gridStep(0, 'ArrowRight', 10, 4), 1);
  assert.equal(gridStep(9, 'ArrowRight', 10, 4), 0, 'Right wraps to the first');
  assert.equal(gridStep(0, 'ArrowLeft', 10, 4), 9, 'Left wraps to the last');
  assert.equal(gridStep(1, 'ArrowDown', 10, 4), 5);
  assert.equal(gridStep(6, 'ArrowDown', 10, 4), 6, 'no icon below: stays');
  assert.equal(gridStep(5, 'ArrowUp', 10, 4), 1);
  assert.equal(gridStep(2, 'ArrowUp', 10, 4), 2, 'the top row: stays');
  assert.equal(gridStep(5, 'Home', 10, 4), 0);
  assert.equal(gridStep(5, 'End', 10, 4), 9);
  assert.equal(gridStep(5, 'Enter', 10, 4), -1, 'not an arrow');
  assert.equal(gridStep(0, 'ArrowRight', 0, 4), -1, 'an empty grid');
  assert.equal(gridStep(3, 'ArrowDown', 10, 0), 4, 'columns at least one');
});

test('layoutTabs() (plan-shared-workspaces.md, step 3): the bar in its order, a module\'s workspace or a shared one, then the workspaces the person added; none for an aside, a guest or no space', () => {
  const system = [
    { id: 'calendar', name: 'Calendar', icon: 'calendar-days', modules: [{ id: 'calendar', mode: 'dock' }] },
    { id: 'maps', name: 'Maps', icon: 'map-location-dot', modules: [{ id: 'maps', mode: 'dock' }] },
    { id: 'conference', name: 'Conference', icon: 'video', modules: [] },
  ];
  const shared = [{ id: 'labc123', name: 'Workspace', icon: 'columns', shape: 'one', areas: [null] }, { id: 'ldef456', name: 'Planning', shape: 'one', areas: [null] }];
  const own = [{ id: 'wabc234', name: 'Mine' }, { id: 'wxyz789', name: 'Day plans' }];
  const bar = ['labc123', 'calendar', 'maps', 'conference'];
  const t = layoutTabs({ bar, system, shared, own, space: 'keep' });
  assert.deepEqual(t.map((x) => x.id), ['layout-tab-labc123', 'layout-tab-calendar', 'layout-tab-maps', 'layout-tab-conference', 'layout-tab-wabc234', 'layout-tab-wxyz789'], 'the bar in its order, then the person\'s own, in their order');
  assert.deepEqual(t.map((x) => x.kind), ['shared', 'system', 'system', 'system', 'own', 'own']);
  assert.deepEqual(t.map((x) => x.pinned === true), [true, true, true, true, false, false], 'what the bar shows is pinned for everyone');
  assert.deepEqual(t.map((x) => x.current), [false, false, false, false, false, false], 'nothing is current by default: the page names the tab shown');
  assert.deepEqual(t.slice(4).map((x) => [x.kind, x.label]), [['own', 'Mine'], ['own', 'Day plans']]);
  assert.ok(!t.some((x) => x.layout === 'ldef456'), 'a shared workspace hidden in the bar has no tab');
  assert.ok(!t.some((x) => x.label === 'Workspace' && x.layout === 'workspace'), 'no host Workspace: it is a shared workspace like any other');
  assert.deepEqual(layoutTabs({ bar: ['ldef456', 'labc123'], shared, space: 'keep' }).map((x) => x.layout), ['ldef456', 'labc123'], 'the bar\'s order, a shared one anywhere in it');
  assert.equal(layoutTabs({ bar: ['ldef456'], shared, space: 'keep' })[0].icon, 'columns', 'a shared one with no icon: columns');
  assert.equal(layoutTabs({ bar: ['calendar'], system: [{ ...system[0], icon: 'bad icon!' }], space: 'keep' })[0].icon, 'puzzle-piece', 'a malformed icon: the default');
  assert.deepEqual(layoutTabs({ bar: ['calendar', 'calendar', 'nothing', 'lzzzzzz'], system, shared, space: 'keep' }).map((x) => x.layout), ['calendar'], 'listed twice, or not a workspace here: once, or none');
  assert.deepEqual(layoutTabs({ bar, system, shared, own: [own[0], own[0], { id: 'maps', name: 'X' }, { id: 'bad', name: 'Y' }], space: 'keep' }).map((x) => x.layout), ['labc123', 'calendar', 'maps', 'conference', 'wabc234'], 'a workspace listed twice or with an id not of one added: left out');
  assert.deepEqual(layoutTabs({ space: 'keep' }), [], 'the list not read yet: no tabs');
  assert.equal(layoutTabs({ bar, system, shared, own, space: 'keep', current: 'wxyz789' }).find((x) => x.current).layout, 'wxyz789');
  assert.deepEqual(layoutTabs({ bar, system, shared, own, space: 'keep', guest: true }), [], 'a guest: no tabs');
  assert.deepEqual(layoutTabs({ bar, system, shared, own, space: 'keep', aside: true }), [], 'an aside: none');
  assert.deepEqual(layoutTabs({ bar, system, shared }), [], 'no space: none');
});

test('moduleRows() (plan-left-nav-layout.md, step 3): the workspace\'s modules in the phone tab bar\'s order, as the canvas holds them', () => {
  const builtin = [
    { id: 'assistant', name: 'Assistant', icon: 'wand-magic-sparkles', order: 20 },
    { id: 'conference', name: 'Conference', icon: 'video', order: 5 },
    { id: 'chat', name: 'Chat', icon: 'comments', order: 10 },
  ];
  const modules = [
    { id: 'planner', name: 'Planner', icon: 'list-check' },
    { id: 'calendar', name: 'Calendar', icon: 'calendar-days' },
    { id: 'maps', name: 'Maps', icon: 'map-location-dot' },
  ];
  const nav = (more = {}) => moduleRows({ builtin, modules, ...more });
  // The order: built-ins by their order (the conference as Call), then the modules as the server listed them.
  const all = nav();
  assert.deepEqual(all.map((r) => r.id), ['conference', 'chat', 'assistant', 'planner', 'calendar', 'maps'], 'built-ins by order, then the modules in their own order');
  assert.deepEqual(all.map((r) => r.kind), ['builtin', 'builtin', 'builtin', 'module', 'module', 'module']);
  assert.deepEqual(all.map((r) => r.icon), ['phone', 'comments', 'wand-magic-sparkles', 'list-check', 'calendar-days', 'map-location-dot']);
  assert.deepEqual(all.map((r) => r.label), ['Call', 'Chat', 'Assistant', 'Planner', 'Calendar', 'Maps']);
  assert.ok(all.every((r) => r.open === false && r.current === false && r.unread === 0), 'nothing open, current or unread by default');
  assert.deepEqual(Object.keys(all[0]), ['id', 'kind', 'icon', 'label', 'open', 'current', 'unread'], 'the answer\'s shape');
  assert.deepEqual(nav({ builtin: [{ id: 'aa', order: 2 }, { id: 'bb', order: 1 }, { id: 'cc' }, { id: 'dd' }] }).slice(0, 4).map((r) => r.id), ['bb', 'aa', 'cc', 'dd'], 'a built-in with no order follows those with one, in the order given');
  // A workspace of one module, and none.
  assert.deepEqual(nav({ builtin: [], modules: [modules[1]] }).map((r) => r.id), ['calendar'], 'a workspace of one module');
  assert.deepEqual(nav({ builtin: [], modules: [] }), [], 'no modules: an empty list, not an error');
  assert.deepEqual(moduleRows(), [], 'nothing read yet: none');
  assert.deepEqual(moduleRows({ builtin: null, modules: null, open: null, unread: null }), [], 'a list that is not a list: none');
  // A module the person may not see: not in the server's list, so never drawn, open or not; a built-in switched off for them likewise.
  assert.deepEqual(nav({ modules: [modules[0], modules[2]], open: ['calendar', 'planner'] }).map((r) => r.id), ['conference', 'chat', 'assistant', 'planner', 'maps'], 'a module the server did not list is not shown, though the workspace names it');
  assert.deepEqual(nav({ builtin: [{ ...builtin[2], allowed: false }, builtin[0]] }).map((r) => r.id), ['assistant', 'planner', 'calendar', 'maps'], 'a built-in the person may not use is left out');
  // Themed names: the name and icon the server gives are what is read; a bad one falls back, a long one is cut.
  const themed = nav({ modules: [{ id: 'planner', name: 'Itinerary', icon: 'route' }, { id: 'calendar', name: '  ', icon: 'bad icon!' }, { id: 'maps', name: 'M'.repeat(60) }] });
  assert.deepEqual(themed.slice(3).map((r) => r.label), ['Itinerary', 'calendar', 'M'.repeat(40)], 'a themed name as given; none, the id; a long one cut at 40');
  assert.deepEqual(themed.slice(3).map((r) => r.icon), ['route', 'puzzle-piece', 'puzzle-piece'], 'a malformed or missing icon: the default');
  // Open and current: current is the one shown among the open; one that is not open is never current.
  const shown = nav({ open: ['chat', 'planner', 'maps'], current: 'planner' });
  assert.deepEqual(shown.map((r) => r.open), [false, true, false, true, false, true]);
  assert.deepEqual(shown.filter((r) => r.current).map((r) => r.id), ['planner'], 'one current');
  assert.deepEqual(nav({ open: new Set(['chat']), current: 'chat' }).filter((r) => r.open).map((r) => r.id), ['chat'], 'open may be a Set');
  assert.ok(!nav({ open: ['chat'], current: 'calendar' }).some((r) => r.current), 'the one shown is not open here: none is current');
  assert.ok(!nav({ open: ['chat', 'planner'] }).some((r) => r.current), 'wider than a phone nothing is "the one shown"');
  // An unknown id: in `open` or `current` but nowhere in the lists, it adds no row and breaks nothing.
  const unknown = nav({ open: ['ghost', 'chat'], current: 'ghost' });
  assert.deepEqual(unknown.map((r) => r.id), all.map((r) => r.id), 'an unknown id adds no row');
  assert.ok(!unknown.some((r) => r.current) && unknown.find((r) => r.id === 'chat').open, 'an unknown current is nothing; the rest still reads');
  assert.deepEqual(nav({ modules: [{ id: 'Bad Id!', name: 'X' }, { name: 'No id' }, null, 7, modules[0]] }).map((r) => r.id), ['conference', 'chat', 'assistant', 'planner'], 'a malformed entry is left out');
  assert.deepEqual(nav({ modules: [modules[0], { ...modules[0], name: 'Again' }, { id: 'chat', name: 'Not the chat' }] }).map((r) => r.label), ['Call', 'Chat', 'Assistant', 'Planner'], 'an id listed twice, or one a built-in has: once');
  // Whatever workspace is shown, the list is the space's: what is open in it changes no row.
  assert.deepEqual(nav({ open: ['calendar'] }).map((r) => r.id), all.map((r) => r.id), 'every tool of the space, open or not');
  // Unread counts as the canvas counts them: a whole number above zero.
  assert.deepEqual(nav({ unread: { chat: 3, planner: 12, maps: 0, calendar: -2, assistant: 'x' } }).map((r) => r.unread), [0, 3, 0, 12, 0, 0]);
  // No gate: a guest's and an aside's tab bar read it too, so who may have a list is not decided here.
  assert.deepEqual(nav({ guest: true, aside: true, space: '' }).map((r) => r.id), all.map((r) => r.id), 'no gate in the rule');
  // Not a second source of truth: it reads only what is passed, so the same inputs give the same list (and none is changed).
  const before = JSON.stringify([builtin, modules]);
  assert.deepEqual(nav({ open: ['chat'], current: 'chat' }), nav({ open: ['chat'], current: 'chat' }));
  assert.equal(JSON.stringify([builtin, modules]), before, 'the inputs are not changed');
});

test('tabOverflow() (plan-layout-views.md, decisions 14 and 17; plan-shared-workspaces.md, step 3): all while they fit; else the tabs leave from the right into the "...", never the tab that opens first (`first`) or the tab shown', () => {
  const widths = [100, 90, 60, 80];
  const all = 100 + 90 + 60 + 80 + 3 * 2;
  assert.deepEqual(tabOverflow({ first: 0, avail: 1000, gap: 2, widths, more: 30 }), { out: [], count: 4, more: false }, 'wide enough: every tab, no "..."');
  assert.deepEqual(tabOverflow({ first: 0, avail: all, gap: 2, widths, more: 30 }), { out: [], count: 4, more: false }, 'exactly the width: every tab');
  assert.deepEqual(tabOverflow({ first: 0, avail: all - 1, gap: 2, widths, more: 30 }), { out: [3], count: 3, more: true }, 'a pixel short: the last tab into the "..."');
  assert.deepEqual(tabOverflow({ first: 0, avail: 100 + 90 + 60 + 2 * 2 + 2 + 30, gap: 2, widths, more: 30 }), { out: [3], count: 3, more: true }, 'three and the "..."');
  assert.deepEqual(tabOverflow({ first: 0, avail: 100 + 90 + 60 + 2 * 2 + 2 + 29, gap: 2, widths, more: 30 }), { out: [2, 3], count: 2, more: true }, 'one more leaves, from the right');
  assert.deepEqual(tabOverflow({ first: 0, avail: 100 + 2 + 30, gap: 2, widths, more: 30 }), { out: [1, 2, 3], count: 1, more: true }, 'the Workspace and the "..."');
  assert.deepEqual(tabOverflow({ first: 0, avail: 40, gap: 2, widths, more: 30 }), { out: [1, 2, 3], count: 1, more: true }, 'the Workspace never leaves, even where it does not fit (the bar\'s other tools give way after it)');
  assert.deepEqual(tabOverflow({ first: 0, avail: 0, gap: 2, widths, more: 30 }), { out: [1, 2, 3], count: 1, more: true });
  assert.deepEqual(tabOverflow({ first: 0, avail: Infinity, widths }), { out: [], count: 4, more: false });
  assert.deepEqual(tabOverflow({ first: 0, avail: 10, widths: [] }), { out: [], count: 0, more: false }, 'no tabs: nothing');
  assert.deepEqual(tabOverflow({ first: 0, avail: 10, widths: [100] }), { out: [], count: 1, more: false }, 'the Workspace alone: no "..." for nothing');
  // The tab shown stays where it is, with the Workspace; the others leave from the right.
  assert.deepEqual(tabOverflow({ first: 0, avail: 100 + 80 + 2 + 2 + 30, gap: 2, widths, more: 30, current: 3 }), { out: [1, 2], count: 2, more: true }, 'the last tab shown: it stays, the two before it leave');
  assert.deepEqual(tabOverflow({ first: 0, avail: 100 + 90 + 80 + 2 * 2 + 2 + 30, gap: 2, widths, more: 30, current: 3 }), { out: [2], count: 3, more: true }, 'the rightmost of the others leaves first, not the tab shown');
  assert.deepEqual(tabOverflow({ first: 0, avail: 100 + 2 + 30, gap: 2, widths, more: 30, current: 1 }), { out: [2, 3], count: 2, more: true }, 'the second tab shown: it stays past the width');
  assert.deepEqual(tabOverflow({ first: 0, avail: 0, gap: 2, widths, more: 30, current: 0 }), tabOverflow({ first: 0, avail: 0, gap: 2, widths, more: 30 }), 'the Workspace shown: as with none');
  assert.deepEqual(tabOverflow({ first: 0, avail: 0, gap: 2, widths: [100, 90], more: 30, current: 1 }), { out: [], count: 2, more: false }, 'nothing that may leave: no "..."');
  for (let current = -1; current < widths.length; current += 1) {
    for (let avail = 0; avail <= all + 5; avail += 1) {
      const { out, count, more } = tabOverflow({ first: 0, avail, gap: 2, widths, more: 30, current });
      assert.ok(!out.includes(0) && !out.includes(current), `at ${avail} px the Workspace and tab ${current} stay`);
      assert.equal(count, widths.length - out.length);
      assert.equal(more, out.length > 0);
      const others = [1, 2, 3].filter((i) => i !== current);
      assert.deepEqual(out, others.slice(others.length - out.length), 'the tabs that leave are the rightmost of the others, in order');
      const shown = widths.map((_, i) => i).filter((i) => !out.includes(i));
      const used = shown.reduce((sum, i) => sum + widths[i], 0) + 2 * (shown.length - 1) + (more ? 2 + 30 : 0);
      const onlyPinned = shown.every((i) => i === 0 || i === current);
      if (!onlyPinned) assert.ok(used <= avail + 0.5, `at ${avail} px what shows fits`);
    }
  }
  // keepMore (New workspace is in the "...", so it always shows): the "..." and its one gap are counted once, also while
  // every tab fits (issue #1091, item 3: the gap was counted twice, and a tab that fitted left).
  // No tab opens first (none set, or none of them): any tab but the one shown may leave.
  assert.deepEqual(tabOverflow({ avail: 100 + 2 + 30, gap: 2, widths, more: 30 }), { out: [1, 2, 3], count: 1, more: true }, 'with no first, the leftmost stays while it fits');
  assert.deepEqual(tabOverflow({ avail: 0, gap: 2, widths, more: 30 }), { out: [1, 2, 3], count: 1, more: true }, 'with no first, one tab is always left in the bar');
  assert.deepEqual(tabOverflow({ avail: 90 + 2 + 30, gap: 2, widths, more: 30, first: 1 }), { out: [0, 2, 3], count: 1, more: true }, 'the first tab elsewhere: it stays, the others leave');
  const withMore = all + 2 + 30;
  assert.deepEqual(tabOverflow({ first: 0, avail: withMore, gap: 2, widths, more: 30, keepMore: true }), { out: [], count: 4, more: true }, 'every tab and the "...": exactly the width');
  assert.deepEqual(tabOverflow({ first: 0, avail: withMore - 1, gap: 2, widths, more: 30, keepMore: true }), { out: [3], count: 3, more: true }, 'a pixel short: the last tab leaves');
  assert.deepEqual(tabOverflow({ first: 0, avail: 100 + 90 + 60 + 2 * 2 + 2 + 30, gap: 2, widths, more: 30, keepMore: true }), { out: [3], count: 3, more: true }, 'three and the "...", the gap counted once');
  assert.deepEqual(tabOverflow({ first: 0, avail: 0, gap: 2, widths: [100, 90], more: 30, current: 1, keepMore: true }), { out: [], count: 2, more: true }, 'nothing may leave, and the "..." still shows');
  for (let avail = 0; avail <= withMore + 5; avail += 1) {
    const { out } = tabOverflow({ first: 0, avail, gap: 2, widths, more: 30, keepMore: true });
    const shown = widths.map((_, i) => i).filter((i) => !out.includes(i));
    const used = shown.reduce((sum, i) => sum + widths[i], 0) + 2 * (shown.length - 1) + 2 + 30;
    if (shown.length > 1) assert.ok(used <= avail + 0.5, `keepMore at ${avail} px: what shows fits`);
    if (out.length) assert.ok(used + 2 + widths[out[0]] > avail + 0.5, `keepMore at ${avail} px: the next tab would not fit (nothing leaves early)`);
  }
  // A zone's natural width counts its children's margins (issue #1091, item 3: the branding's -16px and 6px were left
  // out, so the left zone read 10 px wider than drawn and the layout tabs folded early).
  const navSrc = fs.readFileSync(path.join(ROOT, 'public/nav-bar.js'), 'utf8');
  const natural = navSrc.slice(navSrc.indexOf('function naturalWidth('), navSrc.indexOf('// The phone\'s fold'));
  assert.match(natural, /w \+= c\.getBoundingClientRect\(\)\.width \+ px\(cs\.marginLeft\) \+ px\(cs\.marginRight\);/, 'each child counts with its margins');
});

test('the top bar\'s space segment wears the top bar\'s link look (core-link), and nothing restyles it on a wider screen', () => {
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  const seg = space.slice(space.indexOf('function crumbSegmentHtml('), space.indexOf('function updateCrumb()'));
  assert.match(seg, /<button type="button" class="crumb-here core-link crumb-link"/, 'an aside\'s parent segment');
  assert.match(seg, /<div class="crumb-here core-link"/, 'the space\'s segment, a div so .brand span does not size it');
  const brand = fs.readFileSync(path.join(ROOT, 'public/brand.js'), 'utf8');
  // Outside the phone's block, no rule on a segment, its label or its icon sets a size, weight or colour of its own
  // (the separator, the .crumb box and the hover reset of the current space excepted).
  const phone = css.indexOf('@media (max-width: 640px) {');
  const wide = css.slice(0, phone) + css.slice(css.indexOf('\n}\n', phone));
  for (const m of wide.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1].trim();
    if (!/crumb-here|crumb-label|crumb-link|\.crumb span|\.crumb i\b/.test(sel) || /:hover|:not\(\.core-link\)|aria-expanded/.test(sel)) continue;
    const own = m[2].split(';').map((d) => d.trim()).filter((d) => /^(font-size|font-weight|font|color)\s*:/.test(d) && !/:\s*inherit$/.test(d));
    assert.deepEqual(own, [], `${sel} restyles the segment`);
  }
});

test('the space bar in two zones: Layout (the module chooser), then Online, on the left; one colour; no #subnav-middle', () => {
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  assert.ok(!/subnav-middle|nav-middle/.test(space), 'the space bar\'s markup has no middle');
  assert.match(space, /<div class="nav-left subnav-left"><\/div>\n  <span class="nav-right subnav-tools"><\/span>/);
  assert.match(space, /nav\.register\(\{ bar: 'secondary', zone: 'left', group: 'modules', id: 'module-chooser', order: 1,/);
  // The chooser is the phone's tab bar, named by the module word; the Layout button (the environment's layout verb,
  // its own icon: not the snap switch's border-all, the dock columns or the conference's view grid) is the top bar's,
  // and its menu opens with a Show heading.
  assert.match(space, /id: 'module-chooser', order: 1, fold: false, icon: 'object-group', label: word\('module', \{ many: true, cap: true \}\), element: moduleChooser, visible: \(\) => phoneWidth\(\), workspace: 'only' \}\);/);
  assert.match(space, /function nameModuleChooser\(\) \{\n  moduleChooser\.querySelector\('#modules-menu'\)\.setAttribute\('aria-label', word\('module', \{ many: true, cap: true \}\)\);/);
  const canvasJs = fs.readFileSync(path.join(ROOT, 'public/canvas.js'), 'utf8');
  assert.match(canvasJs, /const items = \[\{ heading: 'Open for you' \}\];/);
  const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  const dest = fs.readFileSync(path.join(ROOT, 'public/destination.css'), 'utf8');
  assert.match(css, /body\.in-space \.subnav \{\s*display: grid;\s*grid-column: 1 \/ -1;[^}]*grid-template-columns: minmax\(0, 1fr\) auto;/, 'the left zone takes what the right does not');
  assert.ok(!/data-middle|subnav-middle/.test(css + dest), 'no data-middle and no #subnav-middle rules');
  assert.ok(!/\.subnav[^{,]*\.nav-middle/.test(css + dest), 'no rule for a middle in the space bar or a page bar');
  assert.ok(!/body\.destination-page \.subnav/.test(dest), 'the destination page has no bar of its own under the top bar: its module frame\'s title bar is its bar');
  assert.match(dest, /\.dest-body > \.mf \{\s*flex: 1 1 auto;/, 'the frame fills the page under the top bar, right of the left column');
  // One colour: the bar's own, and no rule gives either zone a background.
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, sel, body] of plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!/background/.test(body)) continue;
    for (const one of sel.split(',').map((x) => x.trim())) {
      assert.ok(!/(^|\s)\.topbar \.nav-(left|right)$|\.subnav[^>]*\.nav-(left|right)$|\.subnav-(left|tools)$/.test(one), `no background on the space bar's zones (${one})`);
    }
  }
  assert.match(css, /\n\.subnav \{[^}]*background: var\(--nav-secondary-bg\);/, 'the whole bar is --nav-secondary-bg');
  // The phone's tab bar: no divider there.
  assert.match(css, /body\.in-space \.subnav \.nav-divider \{\s*display: none;/);
});

test('Who is here in the top bar (Thomas, 2026-10-14; plan-left-nav-layout.md, step 4): the space\'s, in the right zone, giving way before anything there folds; in the bar\'s More on a phone; out of the column', () => {
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const people = fs.readFileSync(path.join(ROOT, 'public/space-people.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'public/space.html'), 'utf8');
  // Wider than a phone: an element tool in the top bar's right zone, before the bell (90), with its fit (fitRight).
  assert.match(space, /const whoHereTop = \{ id: 'who-here', bar: 'primary', zone: 'right', group: 'people', groupOrder: 89, order: 1, icon: 'user-group', label: 'Who is here', element: whoHere\.el, fit: whoHere\.fit, visible: whoHereTopWanted \};/);
  // In a space, call or no call; not while Home shows, not in an aside, not on a phone (More has it there). The
  // tabs' faces in the left nav no longer hide it (plan-left-nav-layout.md, decision 1, over plan-workspaces.md decision 47).
  assert.match(space, /const whoHereTopWanted = \(\) => Boolean\(currentSpace\) && !viewingHome && entered && !phoneWidth\(\);/);
  assert.ok(!/tabFacesShown/.test(space), 'nothing hides it for the faces');
  assert.ok(!/inCall/.test(space.match(/const whoHereTopWanted = [^\n]*/)[0]), 'it does not wait for the call');
  // The top bar wider than a phone; on a phone in no bar: More opens its list in a sheet.
  assert.match(space, /if \(wide && !nav\.get\('who-here'\)\) nav\.register\(whoHereTop\);\n  else if \(!wide && nav\.get\('who-here'\)\) \{ whoHere\.close\(\); nav\.unregister\('who-here'\); \}/);
  assert.match(space, /who: whoHere\.count \? \{ count: whoHere\.count, title: whoHere\.title\(\), list: \(\) => whoHere\.listNow\(\) \} : null,/);
  // The right zone's groups in drawing order: Set up (a phone's), Who is here, then the bell and you.
  const right = arrange([{ id: 'notifications-bell', group: 'notices', groupOrder: 90, order: 90, seq: 3 }, { id: 'who-here', group: 'people', groupOrder: 89, order: 1, seq: 9 }, { id: 'setup', group: 'space', groupOrder: 85, order: 1, seq: 5 }]);
  assert.deepEqual(right.flat().map((t) => t.id), ['setup', 'who-here', 'notifications-bell']);
  // Not in the call's column any more.
  assert.ok(!/side-column-online/.test(html + space + css), 'no Online row in the column');
  assert.ok(!/\.side-column-online'\)\.appendChild\(whoHere\.el\)/.test(space));
  // Its name is "Who is here"; how many is its description; its list escapes the top bar's clipped zone.
  assert.match(people, /aria-label="Who is here" aria-describedby="who-here-said"/);
  assert.match(css, /\.topbar > \.nav-right > \.who-here \.who-here-list \{\s*position: fixed;/);
  assert.match(people, /listEl\.style\.left = `\$\{Math\.round\(x - box\.left\)\}px`;/, 'placed from where the list starts, absolute or fixed');
});

test('Join the call (GitHub #165): first in the call\'s title bar, wider than a phone; on a phone the conference\'s own Join the call', () => {
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  assert.match(space, /else joinCallButton\.remove\(\); \/\/ a phone/, 'in no bar on a phone: the Call shows the conference, which has the button');
  // Its own button: a phone icon, the words "Start call" or "Join call" (its accessible name, by whether a call is
  // running), the accent look and the Layout button's size, nothing new in
  // colour. Wider than a phone it sits first in the call's title bar tools (#call-head-tools).
  assert.match(space, /joinCallButton\.id = 'join-call';/);
  assert.match(space, /joinCallButton\.className = 'btn btn-small btn-primary join-call nav-text';/);
  assert.match(space, /joinCallButton\.setAttribute\('aria-label', 'Start call'\);/);
  assert.match(space, /joinCallButton\.innerHTML = '<i class="fa-solid fa-phone fa-fw" aria-hidden="true"><\/i> <span class="join-call-label"><span class="join-call-verb">Start<\/span><span class="join-call-more"> call<\/span><\/span>';/);
  assert.match(space, /const verb = running \? 'Join' : 'Start';/, 'Join call while a call runs, Start call while none does');
  assert.match(space, /\$\('call-head-tools'\)\?\.prepend\(joinCallButton\)/, 'wider than a phone it is in the call\'s title bar (plan-workspaces.md, decision 28)');
  const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  assert.match(css, /\n\.join-call\[hidden\] \{\s*display: none;/, 'hidden means hidden, whatever its display');
  const own = [...css.matchAll(/([^{}]*\.join-call[^{}]*)\{([^{}]*)\}/g)].map((m) => m[2]).join('');
  assert.ok(!/#[0-9a-f]{3,8}\b|rgba?\(/i.test(own), 'its rules use theme tokens only');
});

test('Join the call shows only out of the call, in the space, where the conference may show; it joins through joinTheCall()', () => {
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const m = space.match(/const joinCallWanted = \(\) => ([^;]+);/);
  assert.ok(m, 'space.js says when Join the call shows (joinCallWanted)');
  // Run the rule itself against each state.
  const wanted = (s) => new Function('currentSpace', 'entered', 'inCall', 'conferenceAllowed', 'features', 'canDo', `return (${m[1]});`)(
    s.space === undefined ? { id: 'hall' } : s.space,
    s.entered !== false,
    Boolean(s.inCall),
    conferenceAllowed,
    { conferenceEnabled: s.enabled !== false, callService: s.callService !== false },
    () => s.permitted !== false,
  );
  assert.equal(wanted({}), true, 'in a space (its live stream open), out of the call: shown');
  assert.equal(wanted({ inCall: true }), false, 'in the call: hidden (Leave and Hang up stay as they are)');
  assert.equal(wanted({ space: { id: 'a1', isAside: true } }), true, 'in an aside out of its call: shown (the aside\'s call)');
  assert.equal(wanted({ space: null }), false, 'not in a space: hidden');
  assert.equal(wanted({ entered: false }), false, 'still entering, or left: hidden');
  assert.equal(wanted({ enabled: false }), false, 'the environment turned the conference off: hidden');
  assert.equal(wanted({ permitted: false }), false, 'may not see the conference: hidden');
  assert.equal(wanted({ callService: false }), false, 'no call service on the server (no LiveKit keys): hidden, not greyed out');
  // A press shows the conference as its switch does and joins through the one join path; the bar draws again when the
  // call state changes.
  assert.match(space, /joinCallButton\.addEventListener\('click', \(\) => joinTheCall\(\)\);/);
  assert.match(space, /function joinTheCall\(\{ keepView = false \} = \{\}\) \{\n  if \(!canvas\.showBuiltin\('conference', \{ keepView \}\)\) return;\n  startHere\(\)\.catch\(\(err\) => setStatus\(`call: \$\{err\.message\}`, true\)\);\n\}/);
  const sync = space.slice(space.indexOf('function syncCallControl('), space.indexOf('\n}\n', space.indexOf('function syncCallControl(')));
  assert.match(sync, /nav\.draw\('secondary'\)/, 'syncCallControl() (called as the call starts and stops) draws the bar again');
  const canvasJs = fs.readFileSync(path.join(ROOT, 'public/canvas.js'), 'utf8');
  const show = canvasJs.slice(canvasJs.indexOf('const api_showBuiltin = (id, { keepView = false } = {}) => {'), canvasJs.indexOf('\n  };\n', canvasJs.indexOf('const api_showBuiltin = (id, { keepView = false } = {}) => {')));
  assert.match(show, /if \(!opened\.has\(id\)\) api_openBuiltin\(id\);/, 'closed: opened as the switch opens it');
  assert.match(show, /else if \(!keepView\) setView\(id\);/, 'open behind another view: shown, as the switch does');
  assert.ok(!/closeBuiltin/.test(show), 'showing never closes (closing the conference hangs up)');
  assert.match(canvasJs, /\n    showBuiltin: api_showBuiltin,\n/);
});

test('the registry has two zones: register() refuses the middle, as any unknown zone', () => {
  assert.throws(() => register({ id: 'x', bar: 'secondary', zone: 'middle', icon: 'x', label: 'x' }), /zone must be left or right/);
  assert.throws(() => register({ id: 'x', bar: 'primary', zone: 'middle', icon: 'x', label: 'x' }), /zone must be left or right/);
  assert.throws(() => register({ id: 'x', bar: 'secondary', zone: 'top', icon: 'x', label: 'x' }), /zone must be left or right/);
  assert.ok(!('middleCentred' in navApi) && !('middleWidth' in navApi) && 'fitWidth' in navApi, 'the registry\'s object');
  for (const f of ['brand.js', 'primary-nav.js', 'space.js', 'destination.js']) assert.ok(!/zone: 'middle'/.test(fs.readFileSync(path.join(ROOT, 'public', f), 'utf8')), `${f} registers nothing in a middle zone`);
  const sdk = fs.readFileSync(path.join(ROOT, 'public/sdk/host.js'), 'utf8');
  assert.match(sdk, /`zone` is ignored/, 'the SDK says a module\'s zone is ignored');
});

test('who is here reads the live stream: you first, then by name, with who is on the call', () => {
  const list = [
    { key: 'z', name: 'Zoe', onCall: true, away: true, awayMessage: 'tea' },
    { key: 'a', name: 'Al', onCall: false },
    { key: 'me', name: 'Me', onCall: false },
    { key: 'n', name: '', onCall: true },
    { name: 'no key' },
  ];
  const people = peopleFromPresence(list, { you: 'me', meOnCall: true });
  assert.deepEqual(people.map((p) => [p.name, p.you, p.onCall]), [['Me', true, true], ['Al', false, false], ['n', false, true], ['Zoe', false, true]]);
  assert.deepEqual(people.find((p) => p.key === 'z'), { key: 'z', name: 'Zoe', you: false, onCall: true, away: true, awayMessage: 'tea', layout: null });
  assert.deepEqual(peopleFromPresence(null), []);
  assert.deepEqual(peopleFromPresence([], { you: 'me', youName: 'Me' }), [{ key: 'me', name: 'Me', you: true, onCall: false, away: false, awayMessage: '', layout: null }], 'before the first presence, just you');
  assert.deepEqual(hereWords(people, 'space'), { shown: '4 here', said: '4 people in this space, 3 on the call' });
  assert.deepEqual(hereWords(people.slice(0, 1).map((p) => ({ ...p, onCall: false })), 'aside'), { shown: 'Just you', said: 'Just you in this aside' });
  assert.deepEqual([1, 2, 3, 5, 6, 7, 40].map(liveRetryDelay), [2000, 4000, 8000, 32000, 60000, 60000, 60000], 'tried again after 2, 4, 8 ... seconds, at most a minute');
  assert.equal(liveStreamUrl({ space: 's1' }), '/api/live?space=s1');
  assert.equal(liveStreamUrl({ space: 's1', guest: 'tok', pass: 'p.q' }), '/api/live?space=s1&guest=tok&pass=p.q');
});

test('the space bar\'s lists draw above the modules, and above a page opened over the call while it is open', () => {
  // The header (.topbar) is its own stacking layer, under the floating modules' layer, so a list inside it can't rise
  // above a module by its own z-index: the header rises to the menus' level while one is open, and the lists and the
  // page's shared menu sit at that level (above .module-layer).
  const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  const block = (sel) => {
    const at = css.search(new RegExp(`(^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{`));
    assert.ok(at > -1, `style.css has ${sel}`);
    return css.slice(at, css.indexOf('}', at));
  };
  const z = (sel) => (block(sel).match(/z-index:\s*([^;]+);/) || [])[1]?.trim();
  const menu = Number((css.match(/--z-menu:\s*(\d+);/) || [])[1]);
  // A layer token (system.css, Foundations) read as its number.
  const sys = fs.readFileSync(path.join(ROOT, 'public/sdk/system.css'), 'utf8');
  const zNum = (v) => { const t = /^var\(--z-([a-z]+)\)$/.exec(v || ''); return t ? Number((sys.match(new RegExp(`--z-${t[1]}:\\s*(\\d+);`)) || [])[1]) : Number(v); };
  assert.ok(menu > zNum(z('.module-layer')), '--z-menu is above the floating modules\' layer');
  // A page over the space sits under the bar, which stays the one bar: while it is open the menus' level and the header rise above it.
  assert.ok(menu < zNum(z('.page-overlay')), '--z-menu is under a page opened over the call, until one is open');
  assert.match(css, /body:has\(> \.page-overlay:not\(\[hidden\]\)\) \{\n\s*--z-menu: calc\(var\(--z-page\) \+ 1\);/, 'then the menus\' level is one above the page');
  assert.match(css, /body:has\(> \.page-overlay:not\(\[hidden\]\)\) > \.topbar \{\n\s*z-index: var\(--z-menu\);/, 'and the header with it');
  assert.match(block('.page-overlay'), /inset: var\(--page-over-top, var\(--topbar-h\)\) 0 0;/, 'the page starts under the bar');
  assert.ok(zNum(z('.topbar')) < zNum(z('.module-layer')), 'the header stays under a module dragged over it when nothing is open');
  // The space bar's own lists sit at the menus' level (above). The page's shared menu is also opened from
  // inside a page, a dialog and a popover, and an Undo toast must never hide a long one, so while it is open it is the topmost thing:
  // one above the toast layer, and so above the floating modules (--z-menu), a page over the call and a dialog.
  for (const sel of ['.module-chooser-list', '.who-here-list']) assert.equal(z(sel), 'var(--z-menu)', `${sel} is at the menus' level`);
  assert.match(z('.host-menu'), /^calc\(var\(--z-toast\) \+ 1\)$/, '.host-menu is one above the toast layer');
  const toast = zNum('var(--z-toast)');
  for (const [name, v] of [['the floating modules\' layer', zNum(z('.module-layer'))], ['a page opened over the call', zNum(z('.page-overlay'))], ['the menus\' level', menu], ['a dialog', zNum('var(--z-dialog)')], ['a popover', zNum('var(--z-popover)')]]) {
    assert.ok(toast + 1 > v, `.host-menu (${toast + 1}) is above ${name} (${v})`);
  }
  const lift = css.match(/\n\.topbar:has\(([^)]*\)[^{]*)\)\s*\{([^}]*)\}/);
  assert.ok(lift, 'the header rises while one of its lists is open (.topbar:has(...))');
  for (const list of ['.module-chooser-list:not([hidden])', '.who-here-list:not([hidden])']) assert.ok(lift[1].includes(list), `the header rises while ${list} is open`);
  assert.match(lift[2], /z-index:\s*var\(--z-menu\)/);
});

test('nothing around the space bar\'s lists cuts them off: no overflow but visible on the space bar or its zones', () => {
  // The Modules list and who's here hang below the space bar, out of its zones' boxes. The space bar sits inside the
  // header (.topbar), so a rule meant for the top bar's own zones (`.topbar .nav-left`) reaches the space bar's too
  // unless it is a child selector (`.topbar > .nav-left`): an `overflow: hidden` there hid the Modules list as it opened.
  const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const around = ['subnav', 'subnav-left', 'subnav-tools', 'page-bar', 'dest-bar', 'nav-left', 'nav-right', 'module-chooser', 'who-here'];
  const bad = [];
  for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!/(^|[;\s])overflow(-[xy])?\s*:\s*(hidden|clip|auto|scroll)/.test(body)) continue;
    for (const sel of selectors.split(',').map((x) => x.trim())) {
      const m = sel.match(/(\s*>\s*|\s+)?([^\s>+~]+)$/);
      if (!m) continue;
      const classes = [...m[2].replace(/:[\w-]+(\([^)]*\))?/g, '').matchAll(/\.([\w-]+)/g)].map((c) => c[1]);
      if (!classes.some((c) => around.includes(c))) continue;
      const child = (m[1] || '').includes('>');
      const before = sel.slice(0, sel.length - m[0].length).trim();
      // A zone selected as the top bar's own child is not the space bar's; anything else may match it.
      if (child && /(^|\s)\.topbar$/.test(before) && !classes.includes('subnav')) continue;
      bad.push(sel);
    }
  }
  assert.deepEqual(bad, [], 'these rules clip the space bar or its zones, and so its Modules list or who\'s here');
  assert.match(css, /\n\.topbar > \.nav-left \{\s*overflow: hidden;/, 'the top bar\'s own left zone still cuts a long breadcrumb');
});

test('the top bar\'s slots, left to right: logo, environment, the destinations, the anchor, then online people, the bell and the profile', () => {
  // The order is the registrations' in brand.js (primary-nav.js's SLOTS list, read by nothing else, is gone). No Modules
  // slot: Thomas removed it on 2026-10-02 (a module page is reached from its tile on home, or at /modules/<id>).
  const brand = fs.readFileSync(path.join(ROOT, 'public/brand.js'), 'utf8');
  const reg = (id) => {
    const m = brand.match(new RegExp(`nav\\.register\\(\\{ id: '${id}', bar: 'primary', zone: '(\\w+)'[^\\n]*?order: (\\d+)`));
    assert.ok(m, `brand.js registers ${id}`);
    return { zone: m[1], order: Number(m[2]) };
  };
  const left = ['topbar-crumb', 'topbar-status'].map(reg);
  assert.ok(left.every((t) => t.zone === 'left'), 'the anchor is the left zone\'s');
  assert.deepEqual(left.map((t) => t.order), [10, 11], 'the anchor, after the destinations (orders 1 to 8)');
  const dests = destinationTools(Array.from({ length: 9 }, (_, i) => ({ id: `d${'abcdefghi'[i]}x`, name: `D${i}`, href: `/d${i}` })));
  assert.ok(dests.every((d) => d.bar.zone === 'left' && d.bar.group === 'where' && d.bar.order < 9), 'every destination ahead of the anchor (at most 8)');
  const html = brand.slice(brand.indexOf('header.innerHTML = `'), brand.indexOf('nav.attach(\'primary\', header)'));
  assert.ok(html.indexOf('brand-logo') > -1 && html.indexOf('brand-logo') < html.indexOf('data-brand="environmentName"'), 'the logo box, then the environment\'s name, in the left zone\'s markup ahead of the tools');
  assert.ok(reg('notifications-bell').zone === 'right' && reg('whoami-link').zone === 'right', 'the bell and the profile are the right zone');
  assert.match(brand, /id: 'notifications-bell'[^\n]*groupOrder: 90/);
  assert.match(brand, /id: 'whoami-link'[^\n]*groupOrder: 999/, 'the profile last');
});

test('no Modules slot in the top bar (Thomas, 2026-10-02): no modules-nav, no module page entries in the phone menu, no Modules menu or its counts', () => {
  const brand = fs.readFileSync(path.join(ROOT, 'public/brand.js'), 'utf8');
  assert.ok(!/modules-nav|moduleMenuItems|openModulePage|modulePages|loadModuleNav|refreshModuleNav|module-nav-loaded/.test(brand), 'brand.js draws no Modules slot, menu or count');
  assert.ok(!/id: `page-\$\{/.test(brand), 'no page-<id> entries in the phone menu');
  assert.ok(!/\/api\/modules\/nav/.test(brand), 'the bar does not ask for the module pages');
  const admin = fs.readFileSync(path.join(ROOT, 'public/admin.js'), 'utf8');
  assert.ok(!/refreshModuleNav/.test(admin), 'Manage no longer refreshes a bar entry that is gone');
  const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  assert.ok(!/module-nav-link|module-nav-label/.test(css), 'no styles left for the old module page links');
  // The space bar's own Modules chooser (the canvas's switches) stays.
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  assert.match(space, /id: 'module-chooser'/);
});

test('gone from the top bar: the clock, the lock or luggage icon beside the logo, the theme switch, the module page links', () => {
  const brand = fs.readFileSync(path.join(ROOT, 'public/brand.js'), 'utf8');
  assert.ok(!/topbar-clock|startClock/.test(brand), 'no clock');
  assert.ok(!/id: 'spaces-link'|spacesTool|spaces-slot/.test(brand), 'no Spaces tool or slot');
  assert.ok(!/zone: 'middle'/.test(brand), 'nothing of the system\'s in the middle zone');
  assert.ok(!/zone: 'middle'/.test(fs.readFileSync(path.join(ROOT, 'public/primary-nav.js'), 'utf8')), 'the destinations are not in the middle zone either (plan-two-zone-nav.md)');
  assert.match(brand, /id: 'theme-mode-button'[^\n]*phone: 'bar', element: themeButton\(doc\), visible: signedIn/, 'light or dark is an icon in the bar beside the bell, on a phone too (GitHub #2190)');
  assert.ok(!/theme-mode-switch|topbar-theme-mode|Dark mode/.test(brand), 'no light or dark entry is left in either menu');
  assert.match(brand, /id: 'admin-link'[^\n]*visible: \(\) => inMenu\(\) && offers\('manage'\)/, 'on a phone Manage is the menu\'s entry (as Set up is)');
  assert.match(brand, /id: 'manage-tool', bar: 'primary', zone: 'right', group: 'space', groupOrder: 85, order: 0, place: 'end', icon: 'gear', label: 'Manage'[^\n]*visible: \(\) => !onPhone\(\) && signedInHere\(\) && offers\('manage'\)/, 'wider than a phone Manage is a gear button in the top bar beside Set up, for those profileEntries gives Manage (owners and the admin)');
  assert.ok(!/id: 'setup'[^\n]*icon: 'gear'/.test(fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8')), 'Set up keeps its own icon, apart from Manage\'s gear');
  assert.match(brand, /<span class="brand-logo"><img data-brand="icon"[^>]*data-product-mark[^>]*><\/span><i [^>]*data-brand="home-icon" hidden><\/i>/, 'the logo box always holds the logo image (the mark by default); the home icon is only carried, hidden');
  assert.ok(!/if \(img\) img\.hidden = !b\.hasIcon;/.test(brand), 'the logo box is never swapped for the home icon');
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  assert.ok(!/id="space-name"/.test(space), 'the space bar no longer names the space (decision 14)');
  assert.match(space, /anchorSegments\(/, 'the space page draws the breadcrumb with anchorSegments (crumbSegments inside)');
});

test('the profile menu holds none of the environment\'s pages (Model 6: they are the left column\'s places); ids and routes unchanged', () => {
  const brand = fs.readFileSync(path.join(ROOT, 'public/brand.js'), 'utf8');
  assert.ok(!/profileDestinationLabel|Global Calendar|Global Map/.test(brand + fs.readFileSync(path.join(ROOT, 'public/primary-nav.js'), 'utf8')), 'no Global Calendar or Global Map line is left');
  assert.match(brand, /export function openDestination\(href\) \{\n\s*openPage\(keepingQuery\(href\), 'destination'\);/, 'the column opens them as a page: over the space while present, else the page itself');
});

test('the profile menu by role: owners get Manage; the single install\'s admin Manage only; the host admin\'s stand-in Manage and Host console; members and moderators nothing more; Install only while offered; no menu for a guest', () => {
  const base = ['profile'];
  assert.deepEqual(profileEntries({ role: 'member' }), [...base, 'sign-out']);
  assert.deepEqual(profileEntries({ role: 'member', installOffered: true }), [...base, 'install', 'sign-out']);
  assert.deepEqual(profileEntries({ role: 'owner' }), [...base, 'manage', 'sign-out']);
  assert.deepEqual(profileEntries({ role: 'owner', hosted: true, installOffered: true }), [...base, 'manage', 'install', 'sign-out']);
  assert.deepEqual(profileEntries({ role: 'admin', hosted: false }), [...base, 'manage', 'sign-out'], 'a single install: Manage only, no host console');
  assert.deepEqual(profileEntries({ role: 'admin', hosted: false, hostAdmin: true }), [...base, 'manage', 'sign-out'], 'no host console without a hosted server');
  assert.deepEqual(profileEntries({ role: 'admin', hosted: true, hostAdmin: true }), [...base, 'manage', 'host-console', 'sign-out']);
  assert.deepEqual(profileEntries({ role: 'admin', hosted: true, hostAdmin: true, installOffered: true }), [...base, 'manage', 'host-console', 'install', 'sign-out']);
  assert.deepEqual(profileEntries({ role: 'member', installOffered: true, legal: true }), [...base, 'install', 'legal', 'sign-out'], 'Legal while there is a text, before Sign out');
  assert.deepEqual(profileEntries({ role: 'guest', legal: true }), [], 'a guest: no Legal');
  assert.deepEqual(profileEntries({ role: 'guest', installOffered: true }), [], 'a guest: no menu, no install');
  assert.deepEqual(profileEntries({}), []);
  // Model 6 (Thomas, 2026-12-20; replaces plan-one-bar.md decision 6): the environment's pages are the left column's, not the menu's.
  assert.deepEqual(profileEntries({ role: 'member', destinations: ['calendar', 'map'] }), [...base, 'sign-out'], 'no destination lines');
  assert.equal(seesUpdates('owner') && seesUpdates('admin'), true);
  assert.equal(seesUpdates('member') || seesUpdates('guest') || seesUpdates(undefined), false);
  // Who may make a space (Thomas, 2026-11-23): every account role; a moderator is a member account. Never a guest.
  assert.equal(mayMakeSpace('member') && mayMakeSpace('owner') && mayMakeSpace('admin'), true);
  assert.equal(mayMakeSpace('guest') || mayMakeSpace('moderator') || mayMakeSpace(undefined), false);
  const brand = fs.readFileSync(path.join(ROOT, 'public/brand.js'), 'utf8');
  const menu = brand.slice(brand.indexOf('function accountMenuItems('), brand.indexOf('\n}\n', brand.indexOf('function accountMenuItems(')));
  assert.match(menu, /new Set\(profileFor\(\)\)/, 'the menu under your picture follows profileEntries');
  assert.ok(!/Dark mode|modeNow/.test(menu), 'Dark mode is not a menu entry any more: it is an icon in the bar');
  assert.ok(!/destinationList|openDestination/.test(menu), 'the environment\'s pages are not in the profile menu (Model 6)');
  assert.ok(!/Manage|manage/.test(menu), 'the profile menu no longer holds Manage: it is a button in the top bar');
  assert.equal(pageOpens({ kind: 'destination', present: false }), 'page');
  assert.equal(pageOpens({ kind: 'destination', present: true }), 'overlay');
});

test('the host console\'s address, from an environment\'s own; none on a single install', () => {
  assert.equal(hostConsoleUrl({ protocol: 'https:', hostname: 'sandbox.example.org', port: '' }, 'sandbox'), 'https://admin.example.org/');
  assert.equal(hostConsoleUrl({ protocol: 'http:', hostname: 'sandbox.localhost', port: '3000' }, 'sandbox'), 'http://admin.localhost:3000/');
  assert.equal(hostConsoleUrl({ protocol: 'https:', hostname: 'example.org' }, ''), null);
  assert.equal(hostConsoleUrl({ protocol: 'https:', hostname: 'other.example.org' }, 'sandbox'), null);
});

test('the space switcher: your spaces in the list\'s order, never an aside, a mark where you are present, the count; a pick enters or goes back', () => {
  const spaces = [
    { id: 'hall', name: 'Hall', mine: true, icon: 'house' },
    { id: 'paris', name: 'Paris', mine: false },
    { id: 'disney', name: 'Disneyland', mine: true, icon: 'suitcase' },
    { id: 'aside1', name: 'Aside', mine: true, isAside: true },
  ];
  const users = [{ key: 'a', displayName: 'Ann', online: true, space: 'disney' }, { key: 'b', displayName: 'Bo', online: true, space: 'disney' }, { key: 'c', online: false, space: 'disney' }, { key: 'd', displayName: 'Di', online: true, space: 'hall' }];
  assert.deepEqual(switcherEntries({ spaces, users, present: 'disney' }), [
    { id: 'hall', name: 'Hall', icon: 'house', here: false, count: 1, people: [{ key: 'd', name: 'Di' }] },
    { id: 'disney', name: 'Disneyland', icon: 'suitcase', here: true, count: 2, people: [{ key: 'a', name: 'Ann' }, { key: 'b', name: 'Bo' }] },
    { id: 'disney', leave: true },
  ], 'present in Disneyland: Leave for it last (plan-one-bar.md, step 5)');
  assert.deepEqual(switcherEntries({ spaces, users, present: null }).map((e) => e.id), ['hall', 'disney'], 'present nowhere: no Leave');
  assert.deepEqual(switcherEntries({ spaces, users, present: 'paris' }).map((e) => e.id), ['hall', 'disney'], 'present in a space not in the list: no Leave');
  assert.deepEqual(switcherEntries({}), []);
  // Each entry carries its own space's icon (the server's one rule, in the presence row); the current one too; none sent: the neutral one.
  const iconOf = (list) => Object.fromEntries(switcherEntries({ spaces: list, users, present: 'a' }).filter((e) => !e.leave).map((e) => [e.id, e.icon]));
  assert.deepEqual(iconOf([{ id: 'a', name: 'A', mine: true, icon: 'dragon' }, { id: 'b', name: 'B', mine: true, icon: 'tree' }, { id: 'c', name: 'C', mine: true }, { id: 'd', name: 'D', mine: false, entry: 'open', icon: 'gem' }]), { a: 'dragon', b: 'tree', c: 'folder', d: 'gem' }, 'two spaces, two icons; the current one its own; a join row its own');
  {
    const brandSrc = fs.readFileSync(path.join(ROOT, 'public/brand.js'), 'utf8');
    const sw = brandSrc.slice(brandSrc.indexOf('export async function openSwitcher('), brandSrc.indexOf('function pickSpace('));
    assert.ok(!/door-open|location-dot|user-plus/.test(sw), 'no fixed icon in the switcher');
    assert.equal((sw.match(/icon: entryIcon\(e\.icon\)/g) || []).length, 2, 'join and space rows draw the space\'s icon through entryIcon, which is iconClasses (an icon the list dropped still draws)');
    // The phone menu lists no spaces of its own: the left column's drawer holds them (plan-left-nav-cards.md, "Phone", step 5).
    assert.ok(!/refreshMenuSpaces|menuSpaceIds|menu-space-/.test(brandSrc), 'no space entries in the phone menu');
    const server = fs.readFileSync(path.join(ROOT, 'server/index.js'), 'utf8');
    assert.match(server, /const spaceIcon = \(r\) =>/, 'one server rule for a space\'s icon');
    assert.match(server, /describeSpace: \(r\) => \(\{[^\n]*icon: spaceIcon\(r\) \}\)/, 'every presence space row carries it');
  }
  // The old Lobby is a space like any other (plan-lobby-retire.md, step 2).
  assert.deepEqual(switcherEntries({ spaces: [{ id: 'lobby', name: 'Lobby', mine: true }], users, present: 'lobby' }).map((e) => e.id), ['lobby', 'lobby'], 'offered, with its Leave');
  assert.equal(switchPick(null, 'disney'), 'enter', 'present nowhere: enter');
  assert.equal(switchPick('disney', 'disney'), 'back', 'present there: back to it');
  assert.equal(switchPick('hall', 'disney'), 'enter', 'present elsewhere: enter, until the visit view');
});

test('Leave in the switcher (plan-one-bar.md, step 5): the top bar draws it last, the phone menu leaves it out, the space page leaves on it; the bar\'s Leave only where it is the tab bar; the Workspace toolbar\'s view class', () => {
  const brand = fs.readFileSync(path.join(ROOT, 'public/brand.js'), 'utf8');
  const switcher = brand.slice(brand.indexOf('async function openSwitcher('), brand.indexOf('function pickSpace('));
  assert.match(switcher, /const leave = entries\.find\(\(e\) => e\.leave\);/);
  assert.match(switcher, /const mine = entries\.filter\(\(e\) => !e\.leave && !e\.join\)/, 'the Leave entry is not drawn as a space');
  const lines = switcher.split('\n').filter((l) => l.includes('items.push'));
  assert.match(lines[lines.length - 1], /if \(leave\) items\.push\([^\n]*icon: 'right-from-bracket', label: `Leave \$\{word\('space'\)\}`, onPick: \(\) => pickSpace\(leave\.id, 'leave'\)/, 'Leave <space> is the last entry, after New <space>');
  // The space menu shows who is in each space as portraits, not "You are here · N here" words (#1380).
  const hostMenuSrc = fs.readFileSync(path.join(ROOT, 'public/host-menu.js'), 'utf8');
  assert.match(switcher, /label: e\.name, current: e\.here, people: e\.people, \.\.\.\(tag \? \{ tag \} : \{\}\), onPick: \(\) => pickSpace\(e\.id\) \};/, 'the space menu: the current row selected, the people as portraits, its status as a tag (Model 6)');
  assert.doesNotMatch(switcher, /hereHint/, 'and no "You are here" or "N here" words');
  assert.match(hostMenuSrc, /makePortrait\(doc, \{ key: p\.key, name: p\.name \}, 20/, 'the menu draws the shared portrait piece');
  assert.match(hostMenuSrc, /people\.length > MENU_FACES \? people\.slice\(0, MENU_FACES - 1\)/, 'four at most, else three and +N');
  assert.match(hostMenuSrc, /group\.setAttribute\('aria-label'/, 'the group is named by the names');
  assert.match(hostMenuSrc, /face\.dataset\.tip = p\.name/, 'each portrait has its name as its tooltip');
  assert.match(fs.readFileSync(path.join(ROOT, 'public/sdk/system.css'), 'utf8'), /\.host-menu-faces \{[^}]*flex: none; margin-left: auto; \}/, 'the portraits sit at the row end and do not shrink');
  assert.match(brand, /function pickSpace\(id, action = switchPick\(presentSpaceNow\(\), id\)\)/);
  assert.match(brand, /if \(!unhandled \|\| action === 'leave'\) return;/, 'with no space page to take it, Leave goes nowhere');
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const handler = space.slice(space.indexOf("document.addEventListener('app:enter-space'"), space.indexOf('window.appApplyCallPrefs'));
  assert.match(handler, /if \(action === 'leave'\) \{\n\s*if \(connected\) leaveSpace\(\);\n\s*return;\n\s*\}/, 'the space page leaves on it, as its Leave button did');
  assert.match(space, /id: 'leave-space', order: 999, phone: 'bar',[^\n]*visible: \(\) => phoneWidth\(\) && \(inAside\(\) \|\| !spaceDrawerShown\(\)\),/, 'the bar\'s Leave shows only where the bar is the phone\'s tab bar, in an aside or where the phone drawer is not drawn (a guest): there it is the project card\'s menu (plan-left-nav-cards.md, "Phone")');
  // The views became layout tabs (plan-layout-views.md, step 3): no body.view-<id>; the page starts on the Workspace tab,
  // and wider than a phone the second row hides itself when empty (the Workspace's tools are the top bar's).
  assert.ok(!/showSpaceView|classList\.add\(`view-/.test(space), 'no body.view-<id> any more');
  assert.match(space, /^let currentLayoutTab = null;$/m, 'no tab until a space is entered (firstTabFor names it)');
  const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  assert.ok(!/body\.view-|\.view-workspace|\.view-frame/.test(css), 'no view rules in the stylesheet');
});

test('the Workspace\'s controls in the top bar (Thomas, 2026-10-13): Workspace tools go where setWorkspace() puts them, sit nearest the middle, show on the Workspace view, fold into the top bar\'s "..."; the empty second row is not drawn', () => {
  const { wideZones, setWorkspace, get } = navApi;
  assert.equal(typeof setWorkspace, 'function');
  // wideZones: in the top bar the Workspace tools are the last run of the left zone and the first of the right; a
  // Workspace tool with a `place` sits among the bar's own ('own': the favorites and Layout, in the bell's group) or
  // in a last run after them ('end': Full screen and Pop out, right of your picture; Thomas, 2026-10-13), and so may one
  // of the bar's own (Set up, first in that run: "Settings should go right before the window controls").
  const t = (id, zone, extra = {}) => ({ id, bar: 'primary', zone, ...extra });
  const byZone = {
    left: [t('space-switcher', 'left', { group: 'where', order: 9.5 }), t('layout-tabs', 'left', { group: 'views', groupOrder: 12, order: 10 })],
    right: [t('setup', 'right', { group: 'space', groupOrder: 85, order: 1, place: 'end' }), t('notifications-bell', 'right', { group: 'notices', groupOrder: 90, order: 90 }), t('fullscreen-toggle', 'right', { group: 'space', groupOrder: 1, order: 11, workspace: 'only', place: 'end' }), t('todo:mine', 'right', { group: 'todo:own', groupOrder: 500, order: 500, workspace: 'only' }), t('topbar-more', 'right', { group: 'more', groupOrder: 999, order: 998, workspace: 'every', more: 'primary' }), t('whoami-link', 'right', { group: 'you', groupOrder: 999, order: 999 }), t('recall-button', 'right', { group: 'space', groupOrder: 1, order: 51, workspace: 'every' }), t('popout', 'right', { group: 'space', groupOrder: 1, order: 12, workspace: 'only', place: 'end' })],
  };
  const w = wideZones(byZone);
  assert.deepEqual(w.left.map((run) => run.map((x) => x.id)), [['space-switcher', 'layout-tabs'], []], 'the left zone: the bar\'s own (the layout tabs after the switcher; the chip is the status strip\'s), then the Workspace\'s (none now)');
  assert.deepEqual(w.right.map((run) => run.map((x) => x.id)), [['todo:mine', 'topbar-more', 'recall-button'], ['notifications-bell', 'whoami-link'], ['setup', 'fullscreen-toggle', 'popout']], 'the right zone: the Workspace\'s tools and the "..." first, then the bar\'s own with Layout (no favorites: they are tabs now), then Set up, Full screen and Pop out');
  assert.deepEqual(w.bar, [], 'nothing in the phone\'s place');
  assert.deepEqual(ids(arrange(w.right[0])), [['recall-button'], ['todo:mine'], ['topbar-more']], 'within the run: the space\'s group, a module\'s groups, then the "..."');
  assert.deepEqual(ids(arrange(w.right[1])), [['notifications-bell'], ['whoami-link']], 'the bar\'s own run: Layout and the bell together (no divider), then you (Thomas, 2026-10-13)');
  assert.deepEqual(ids(arrange(w.right[2])), [['setup', 'fullscreen-toggle', 'popout']], 'the last run, one group: Set up, Full screen, then Pop out');
  // The whole right end as drawn, left to right.
  assert.deepEqual(w.right.flatMap((run) => arrange(run).flat()).map((x) => x.id).slice(3), ['notifications-bell', 'whoami-link', 'setup', 'fullscreen-toggle', 'popout'], 'the bell, you, Set up, Full screen, Pop out');
  // On a phone `place` is not read: Set up keeps its place, before the bell and you (these test tools name no `phone`).
  const ph = navApi.phoneZones({ left: [], right: byZone.right.filter((x) => !x.workspace) });
  assert.deepEqual(ph.right[1].length ? arrange(ph.right[1]).flat().map((x) => x.id) : [], ['setup', 'notifications-bell', 'whoami-link'], 'the phone\'s order: Set up, the bell, you, as before');
  // One small equal gap between the right end's controls, from a layout token (style.css).
  const cssW = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  assert.match(cssW, /--topbar-gap: 4px;/);
  assert.match(cssW, /@media \(min-width: 641px\) \{\n\s*\.topbar > \.nav-right \{\n\s*gap: var\(--topbar-gap\);/);
  const src = fs.readFileSync(path.join(ROOT, 'public/nav-bar.js'), 'utf8');
  assert.match(src, /const wide = !fold && bar === 'primary';\n(?:.*\n)?\s*const runs = fold \? phoneZones\(byZone\) : wide \? wideZones\(byZone\) : \{ left: \[byZone\.left\], right: \[byZone\.right\], bar: \[\] \};/, 'the top bar wider than a phone draws wideZones(); the space bar and the phone as before');
  assert.match(src, /bar === 'secondary' && view && typeof view\.matchMedia === 'function' && view\.matchMedia\('\(max-width: 640px\)'\)\.matches\) Object\.assign\(byZone, tabBarZones\(byZone\)\)/, 'the space bar on a phone draws the "..." after the module tabs');
  assert.match(src, /flattenRuns\(list, doc, \{ divide: wide \}\)/, 'a divider between the two runs, in the top bar only');
  // setWorkspace: a Workspace tool registered on either bar goes to the bar named; the "..." stays its bar's own.
  register({ id: 'ws-test-a', bar: 'secondary', zone: 'right', icon: 'x', label: 'x', workspace: 'only', order: 11 });
  register({ id: 'ws-test-b', bar: 'secondary', zone: 'left', icon: 'x', label: 'x', workspace: 'every', order: 1 });
  register({ id: 'ws-test-c', bar: 'secondary', zone: 'right', icon: 'x', label: 'x', order: 52 });
  assert.equal(get('ws-test-a').bar, 'secondary', 'until the page says otherwise, the space bar');
  setWorkspace({ bar: 'primary' });
  assert.equal(get('ws-test-a').bar, 'primary');
  assert.equal(get('ws-test-b').bar, 'primary');
  assert.equal(get('ws-test-c').bar, 'secondary', 'a tool that is not the Workspace\'s stays');
  register({ id: 'ws-test-d', bar: 'secondary', zone: 'right', icon: 'x', label: 'x', workspace: 'only' });
  assert.equal(get('ws-test-d').bar, 'primary', 'registered later, with the space bar named: still the top bar');
  register({ id: 'ws-test-a', bar: 'secondary', zone: 'right', icon: 'x', label: 'x', workspace: 'only', order: 11 });
  assert.equal(get('ws-test-a').bar, 'primary', 'registered again (the words loaded): still the top bar');
  setWorkspace({ bar: 'secondary' });
  assert.equal(get('ws-test-a').bar, 'secondary', 'back to the space bar on a phone');
  assert.throws(() => setWorkspace({ bar: 'middle' }), /primary or secondary/);
  for (const id of ['ws-test-a', 'ws-test-b', 'ws-test-c', 'ws-test-d']) navApi.unregister(id);
  assert.match(src, /if \(isWorkspaceTool\(rec\)\) rec\.bar = workspace\.bar;/, 'register() puts a Workspace tool where the page put the toolbar');
  assert.match(src, /const isWorkspaceTool = \(t\) => Boolean\(t\.workspace\) && !t\.more;/, 'the bars\' own "..." never moves');
  assert.match(src, /if \(prev && prev\.bar !== rec\.bar\) draw\(prev\.bar\);/, 'the bar a tool left is drawn again');
  // The view rule: a 'only' tool is hidden while the Workspace is not the view (shown may be a function, read on each draw).
  assert.match(src, /if \(t\.workspace === 'only' && !onView\) want = true;/);
  assert.match(src, /const workspaceShown = \(\) => \{\n\s*if \(typeof workspace\.shown !== 'function'\) return Boolean\(workspace\.shown\);/);
  assert.match(src, /if \(el\.hidden !== want\) el\.hidden = want;/, 'written only when it changes, so the hidden watch never loops');
  // The top bar's own "...": #topbar-more, last of the Workspace run, never folds, never moves.
  assert.match(src, /more\.id = bar === 'secondary' \? 'subnav-more' : 'topbar-more';/);
  assert.match(src, /register\(\{ bar, zone: 'right', group: 'more', groupOrder: 999, id: 'topbar-more', order: 998, fold: false, workspace: 'every', more: bar, icon: 'ellipsis-vertical', label: 'More', element: more, visible: \(\) => fold\.showMore \}\);/);
  assert.match(src, /register\(\{ bar, zone: 'right', group: 'leave', id: 'subnav-more', order: 998, afterTabs: true, fold: false, icon: 'ellipsis', label: 'More', element: more, visible: \(\) => fold\.showMore \}\);/, 'the space bar\'s "..." as before');
  assert.match(src, /attachFold\(bar, el\);\n\s*draw\(bar\);/, 'both bars get a "..."');
  // The space page: Layout, Full screen and Pop out show on every layout tab, not in an aside; Pull participants back
  // in every view; the tab bar's way back from an aside only where the bar is the tab bar; the view and the
  // phone's width decide where they go and whether they show.
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  assert.match(space, /id: 'module-chooser', order: 1, fold: false, icon: 'object-group', label: word\('module', \{ many: true, cap: true \}\), element: moduleChooser, visible: \(\) => phoneWidth\(\), workspace: 'only' \}\);/);
  assert.match(space, /id: 'fullscreen-toggle',[^\n]*phone: 'popout', workspace: 'only', place: 'end',/);
  assert.match(space, /id: 'popout',[^\n]*phone: 'popout', workspace: 'only', place: 'end',/);
  assert.match(space, /id: 'recall-button', order: 51,[^\n]*labelled: true, workspace: 'every', visible: \(\) => recallWanted\('recall-button'\),/);
  assert.match(space, /id: 'end-private-button', order: 53,[^\n]*labelled: true, workspace: 'every', visible: \(\) => recallWanted\('end-private-button'\),/);
  assert.match(space, /id: 'rejoin-call', order: 52, phone: 'bar', short: 'Back',[^\n]*visible: \(\) => Boolean\(currentSpace && currentSpace\.isAside && currentSpace\.origin\) && phoneWidth\(\),/);
  assert.match(space, /const workspaceShown = \(\) => true;\nnav\.setWorkspace\(\{ shown: workspaceShown \}\);/, 'the Layout menu, Full screen and Pop out on every layout tab, and in an aside (plan-layout-views.md, decision 5: "the layout menu stays where it is and as it is")');
  assert.ok(!/workspaceShown = [^\n]*currentLayoutTab/.test(space), 'which tab is shown never hides the Workspace\'s tools');
  assert.ok(!/modules-toggle/.test(space), 'the Layout button is gone: Set up\'s Show tab holds the menu');
  const placeSub = space.slice(space.indexOf('function placeSubnav()'), space.indexOf('\nplaceSubnav();'));
  assert.match(placeSub, /nav\.setWorkspace\(\{ bar: tabs \? 'secondary' : 'primary' \}\);/, 'placeSubnav() names the bar by the header\'s own window');
  const pressed = space.slice(space.indexOf('function pressLayoutTab('), space.indexOf("layoutTabsEl.addEventListener('click'"));
  assert.equal((pressed.match(/renderLayoutTabs\(\);[^\n]*\n\s*nav\.draw\(\);/g) || []).length, 1, 'a tab change draws the bars again (one path for every tab)');
  assert.match(space, /function updateRecallButton\(\) \{\n\s*nav\.draw\(\);/, 'Pull participants back is drawn in whichever bar it is in');
  assert.ok(!/nav\.setWorkspace/.test(fs.readFileSync(path.join(ROOT, 'public/brand.js'), 'utf8')), 'only the space page moves the Workspace\'s tools');
  // The stylesheet: the empty second row is not drawn wider than a phone; the top bar's fold and "..." are styled; the
  // Layout panel may hang out of the top bar's clipped left zone.
  const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  assert.match(css, /body\.in-space \.subnav:not\(:has\(> \.nav-left > :not\(\[hidden\], \[data-nav-divider\], \.nav-folded\)\)\):not\(:has\(> \.nav-right > :not\(\[hidden\], \[data-nav-divider\], \.nav-folded\)\)\) \{\n\s*display: none;/, 'the second row hides itself with nothing in it');
  assert.ok(css.indexOf('@media (min-width: 641px)') < css.indexOf('body.in-space .subnav:not(:has(> .nav-left'), 'wider than a phone only');
  assert.match(css, /\.subnav \.nav-folded,\n\.topbar > \.nav-right > \.nav-folded \{\n\s*display: none !important;/);
  assert.match(css, /\.topbar > \.nav-right > \.sdk-icon-btn,\n\.subnav \.sdk-icon-btn \{\n\s*--b-fg:/);
  // The tabs are the left nav's (plan-left-nav-layout.md, step 4): their load note is fixed at the menus' level, out of
  // the nav's scrolling list, so the top bar needs no lift for it.
  assert.ok(!/\.topbar:has\(> \.nav-left > \.layout-tabs/.test(css), 'no top-bar rule for the tabs\' note');
  assert.match(css, /\.layout-favorites-note \{\n\s*position: fixed;\n\s*z-index: var\(--z-menu\);/);
});

// One presence answer, as GET /api/presence gives it to `viewer` (decision 6, step 3). Bo, Cy and Di are in the
// Hall; Bo and Cy stepped out of it into an aside (private when `priv`); Di stays; Ed is in the Cellar, which the
// member Al does not belong to.
function presenceAnswer(viewer, { priv = false } = {}) {
  const spaces = [
    { id: 'hall', name: 'Hall', members: ['al', 'bo', 'cy', 'di'] },
    { id: 'cellar', name: 'Cellar', members: ['ed'] },
  ];
  const asides = [{ id: 'aside-1', origin: 'hall', private: priv, members: ['bo', 'cy'] }];
  const online = new Map([
    ['al', { key: 'al', space: 'hall', inCall: true }],
    ['bo', { key: 'bo', space: 'aside-1', inCall: true }],
    ['cy', { key: 'cy', space: 'aside-1', inCall: true }],
    ['di', { key: 'di', space: 'hall', inCall: false }],
    ['ed', { key: 'ed', space: 'cellar', inCall: true }],
  ]);
  const users = ['al', 'bo', 'cy', 'di', 'ed'].map((key) => ({ key, displayName: key.toUpperCase() }));
  const view = presenceView(viewer, {
    users, spaces, asides, online, present: () => false, activeSpace: 'cellar',
    describeUser: (u) => ({ key: u.key, displayName: u.displayName }), describeSpace: (r) => ({ ...r }),
  });
  // As space.js lists them: the asides after the spaces, marked.
  return { ...view, list: [...view.spaces, ...view.asides.map((a) => ({ ...a, isAside: true }))], user: (k) => view.users.find((u) => u.key === k) };
}

test('presence by membership: those stepped out into an aside are not here, in the cards, the switcher or the count', () => {
  const p = presenceAnswer({ key: 'al', owner: false });
  assert.equal(p.user('bo').space, 'hall', 'the stand-in answer: Bo reads as the Hall');
  assert.equal(p.user('bo').aside, true);
  assert.equal(p.user('ed').elsewhere, true, 'Ed is somewhere Al cannot see');
  assert.equal(steppedOut(p.user('bo'), 'hall'), true);
  assert.equal(isHere(p.user('bo'), 'hall'), false, 'stepped out: not here');
  assert.equal(isHere(p.user('di'), 'hall'), true);
  assert.equal(isHere(p.user('ed'), 'hall'), false);
  assert.deepEqual(switcherEntries({ spaces: p.spaces, users: p.users, present: 'hall' }).filter((e) => !e.leave).map((e) => [e.id, e.count]), [['hall', 2]], 'the switcher: only the Hall, 2 here');
  // An aside's own people (an owner sees the aside itself) are in it, not stepped out of it.
  const o = presenceAnswer({ key: 'zz', owner: true });
  assert.equal(o.user('bo').space, 'aside-1');
  assert.equal(isHere(o.user('bo'), 'aside-1', { aside: true }), true);
  assert.equal(isHere(o.user('bo'), 'hall'), false);
  // A guest of the Hall: the cut-down answer lists the Hall only.
  const g = presenceAnswer({ guestSpace: 'hall' });
  assert.deepEqual(g.spaces.map((s) => s.id), ['hall']);
  // The page draws it this way.
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  // Home's project cards (plan-today.md, phase 3) draw no member tiles: who is there now is the shared avatar stack in the shared card head
  // (createCardHead), the same piece as the Project card's on the Dashboard, from Today's read. No page draws a head of its own.
  const pieces = fs.readFileSync(path.join(ROOT, 'public/space-dashboard-pieces.js'), 'utf8');
  const headPiece = pieces.slice(pieces.indexOf('export function createCardHead('), pieces.indexOf('function cardFrame('));
  const cardHead = space.slice(space.indexOf('function paintProjectHead('), space.indexOf('function paintProjectMark('));
  assert.ok(!/function renderMembers\(/.test(space) && /createCardHead\(\{ tag: 'strong', portraitUrl:/.test(cardHead) && /faces: s && s\.faces/.test(cardHead), 'the project cards\' head is the shared one (createCardHead), given the read\'s faces, not member tiles');
  assert.ok(/const pieces = \{ doc: document, portraitUrl: portraitUrl/.test(headPiece) && /createFaceStack\(pieces\)/.test(headPiece) && /createCardHead\(opts\)/.test(pieces.slice(pieces.indexOf('function cardFrame('))), 'the shared head draws its faces with the shared stack (createFaceStack), and the Dashboard\'s cards use the same head');
});

test('presence by membership: the "In an aside" placeholder tiles come from the answer, and a private one names nobody', () => {
  const hall = { id: 'hall', members: ['al', 'bo', 'cy', 'di'] };
  for (const priv of [false, true]) {
    const p = presenceAnswer({ key: 'al', owner: false }, { priv });
    assert.equal(p.asides.length, 0, 'Al is not in the aside, so it is not listed');
    // From the answer alone (asidePrivate, so it holds after a reload): a placeholder, naming nobody.
    assert.equal(p.user('bo').asidePrivate, priv, 'the answer says which kind');
    assert.deepEqual(asidePlaceholder(p.user('bo'), hall, p.list), { private: priv, members: [] });
    assert.equal(asidePlaceholder(p.user('di'), hall, p.list), null, 'Di is here');
    assert.equal(asidePlaceholder(p.user('ed'), hall, p.list), null, 'Ed is elsewhere, not aside from here');
    // With what the live stream's aside-started message said.
    const said = { private: priv, members: priv ? [] : ['bo', 'cy'] };
    assert.deepEqual(asidePlaceholder(p.user('bo'), hall, p.list, said), priv ? { private: true, members: [] } : { private: false, members: ['bo', 'cy'] });
    // An owner sees the aside record itself; a private one still names nobody.
    const o = presenceAnswer({ key: 'zz', owner: true }, { priv });
    assert.deepEqual(asidePlaceholder(o.user('bo'), hall, o.list), priv ? { private: true, members: [] } : { private: false, members: ['bo', 'cy'] });
    // In the aside myself: its own people are not placeholders.
    const b = presenceAnswer({ key: 'bo', owner: false }, { priv });
    assert.equal(asidePlaceholder(b.user('cy'), { id: 'aside-1', isAside: true, members: ['bo', 'cy'] }, b.list), null);
    // A guest of the Hall sees the placeholder too.
    const g = presenceAnswer({ guestSpace: 'hall' }, { priv });
    assert.deepEqual(asidePlaceholder(g.users.find((u) => u.key === 'bo'), hall, g.list), { private: priv, members: [] });
    // A message that names people for a private aside still names nobody.
    assert.deepEqual(asidePlaceholder(p.user('bo'), hall, p.list, { private: false, members: ['bo', 'cy'] }), priv ? { private: true, members: [] } : { private: false, members: ['bo', 'cy'] });
  }
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const reconcile = space.slice(space.indexOf('function reconcileGhostTiles('), space.indexOf('\n}\n', space.indexOf('function reconcileGhostTiles(')));
  assert.match(reconcile, /asidePlaceholder\(user, currentSpace, presenceSpaces, startedAsides\.get\(key\)\)/, 'the tiles come from asidePlaceholder');
  const started = space.slice(space.indexOf("data.type === 'aside-started'"), space.indexOf("data.type === 'aside-recall'"));
  assert.ok(started, 'asideNudge() reads aside-started before aside-recall');
  assert.match(started, /data\.private/, 'the aside-started message is read for private');
  assert.match(started, /pending: true/, 'the pulled member\'s join still finds the pending entry');
  assert.ok(!/Array\.isArray\(data\.members\)\)\s*\{/.test(started), 'a private message with no members is still read');
  assert.match(started, /if \(priv \|\| !said\.length\) loadPresence\(\);/, 'a private message asks presence at once for who stepped out');
  assert.match(started, /asideEntry\(\{ id: data\.spaceId, members: priv \? \[\] : said,/, 'a private entry keeps no members, so it never reads "Private with ..."');
});

test('presence by membership: Who\'s around says "in an aside" and "in another <space>"; the stream somewhere unseen', () => {
  const p = presenceAnswer({ key: 'al', owner: false });
  const words = { aside: 'a side chat', space: 'trip' };
  assert.equal(whereWords(p.user('di'), p.list, words), 'in Hall');
  assert.equal(whereWords(p.user('bo'), p.list, words), 'in a side chat');
  assert.equal(whereWords(p.user('ed'), p.list, words), 'in another trip');
  assert.equal(whereWords({ online: true, space: null }, p.list, words), '');
  const o = presenceAnswer({ key: 'zz', owner: true });
  assert.equal(whereWords(o.user('bo'), o.list, words), 'in a side chat', 'an owner, who sees the aside: still the aside word');
  // Private, from the answer: "in a private conversation", for members and owners alike.
  const pp = presenceAnswer({ key: 'al', owner: false }, { priv: true });
  assert.equal(whereWords(pp.user('bo'), pp.list, words), 'in a private conversation');
  const op = presenceAnswer({ key: 'zz', owner: true }, { priv: true });
  assert.equal(whereWords(op.user('bo'), op.list, words), 'in a private conversation');
  // Home's space cards, whose member tiles said this, are rows now (plan-today.md, phase 3); Who's around says it (below).
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  // The stream is in the Cellar, which Al can't see: activeSpace is null.
  assert.equal(p.activeSpace, null);
  const dash = fs.readFileSync(path.join(ROOT, 'public/dashboard.js'), 'utf8');
  assert.match(dash, /whereWords\(u, spaces,/, 'Who\'s around uses whereWords');
  assert.ok(!/LOBBY/.test(space), 'activeSpace null is kept, not read as a space');
});

test('the bell: unread notices for everyone, and module updates for owners and the admin only', () => {
  assert.deepEqual(bellState({ unread: 2, updates: 3, role: 'member', moduleWord: 'module' }), { count: 2, updates: 0, approvals: 0, asks: 0, title: 'Notifications, 2 unread' });
  assert.deepEqual(bellState({ unread: 2, updates: 3, role: 'owner', moduleWord: 'module' }), { count: 5, updates: 3, approvals: 0, asks: 0, title: 'Notifications, 2 unread, 3 module updates' });
  assert.deepEqual(bellState({ unread: 0, updates: 1, role: 'admin', moduleWord: 'tool' }), { count: 1, updates: 1, approvals: 0, asks: 0, title: 'Notifications, 0 unread, 1 tool update' });
  // The agents' delete asks waiting for this person join the count, for a moderator as for an owner.
  assert.deepEqual(bellState({ unread: 1, updates: 3, asks: 2, role: 'member', moduleWord: 'module' }), { count: 3, updates: 0, approvals: 0, asks: 2, title: 'Notifications, 1 unread, 2 asks waiting for you' });
  assert.deepEqual(bellState({ unread: 0, updates: 1, asks: 1, role: 'owner', moduleWord: 'module' }), { count: 2, updates: 1, approvals: 0, asks: 1, title: 'Notifications, 0 unread, 1 module update, 1 ask waiting for you' });
  assert.deepEqual(bellState({ unread: 0, approvals: 2, role: 'admin', moduleWord: 'module' }), { count: 2, updates: 0, approvals: 2, asks: 0, title: 'Notifications, 0 unread, 0 module updates, 2 updates need approval' });
  assert.deepEqual(bellState({ unread: 0, approvals: 2, role: 'member', moduleWord: 'module' }), { count: 0, updates: 0, approvals: 0, asks: 0, title: 'Notifications, 0 unread' });
  const brand = fs.readFileSync(path.join(ROOT, 'public/brand.js'), 'utf8');
  assert.ok(!/nav\.setBadge\('admin-link'/.test(brand), 'the update count is off your picture: it is on the bell');
  assert.match(brand, /for \(const id of \['manage-tool', 'admin-link', 'page-bar-manage'\]\) nav\.setBadge/, 'and on the Manage button');
});

test('the breadcrumb: nothing on home; a space\'s name; an aside\'s parent (Rejoin call) then the aside word and the others\' first names', () => {
  assert.deepEqual(crumbSegments({ space: null }), []);
  assert.deepEqual(crumbSegments({ space: { name: 'Disneyland' } }), [{ label: 'Disneyland', current: true }]);
  assert.deepEqual(crumbSegments({ space: { isAside: true }, parentName: 'Disneyland', asideWord: 'Aside', others: ['Michelle Obama', 'Sam'] }), [
    { label: 'Disneyland', current: false, action: 'rejoin', title: 'Back to Disneyland' },
    { label: 'Aside: Michelle, Sam', current: true },
  ]);
  assert.deepEqual(crumbSegments({ space: { isAside: true }, asideWord: 'Side chat' }), [{ label: 'Side chat', current: true }]);
});

test('the anchor on the space page: the space\'s breadcrumb, nothing while home shows over it, a guest link\'s space; entering any space clears home', () => {
  assert.deepEqual(anchorSegments({ space: { name: 'Paris' } }), [{ label: 'Paris', current: true }]);
  assert.deepEqual(anchorSegments({ space: { name: 'Paris' }, viewingHome: true }), [], 'home over the space: empty (the pill is a later step)');
  assert.deepEqual(anchorSegments({ space: null, viewingHome: true }), []);
  assert.deepEqual(anchorSegments({ space: null, guestSpaceName: 'Disneyland' }), [{ label: 'Disneyland', current: true }]);
  assert.equal(anchorSegments({ space: { isAside: true }, parentName: 'Disneyland', asideWord: 'Aside', others: ['Max'] })[0].title, 'Back to Disneyland');
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const crumb = space.slice(space.indexOf('function updateCrumb('), space.indexOf('\n}\n', space.indexOf('function updateCrumb(')));
  assert.match(crumb, /anchorSegments\(\{ space, viewingHome,/, 'updateCrumb draws anchorSegments');
  // Every way into a space clears "home over the space": join() itself, enterSpace() (every join, pull, invitation
  // and reload lands there) and a dropped connection.
  const join = space.slice(space.indexOf("async function join(spaceId, {"), space.indexOf('\n}\n', space.indexOf("async function join(spaceId, {")));
  assert.match(join, /viewingHome = false;/, 'join() clears viewingHome');
  const setup = space.slice(space.indexOf('function enterSpace('), space.indexOf('async function startCall('));
  assert.ok(setup.indexOf('viewingHome = false;') > -1 && setup.indexOf('viewingHome = false;') < setup.indexOf('updateCrumb();'), 'enterSpace() clears viewingHome before it draws the breadcrumb');
  assert.match(space, /function leaveSpaceNow\(.*\) \{\n\s*entered = false;\n\s*viewingHome = false;/, 'leaving the space clears it');
  assert.match(space, /aria-label="\$\{escapeHtml\(seg\.title \|\| seg\.label\)\}"/, 'the parent segment says what it does to a screen reader');
});

test('in an aside, picking the parent space in the switcher does what Rejoin call does: returnFromAside, never a move of my own', () => {
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const at = space.indexOf("document.addEventListener('app:enter-space'");
  assert.ok(at > -1, 'the space page takes the switcher\'s picks');
  const handler = space.slice(at, space.indexOf('\n});\n', at));
  const aside = handler.indexOf('currentSpace.isAside && currentSpace.origin === id) returnFromAside()');
  assert.ok(aside > -1, 'a pick of the aside\'s parent calls returnFromAside()');
  assert.ok(aside < handler.indexOf('joinInvitedSpace(id)'), 'checked before any move (joinInvitedSpace would strand the others)');
});

test('no ☰ with nothing in its menu (a guest), and the place outlasts your name and the environment\'s between the phone and a wide screen', () => {
  const brand = fs.readFileSync(path.join(ROOT, 'public/brand.js'), 'utf8');
  const wire = brand.slice(brand.indexOf('function wireNavMenu('), brand.indexOf('function firstEntry('));
  assert.match(wire, /const any = \[\.\.\.menu\.children\]\.some\(\(c\) => !c\.hidden && !\('navDivider' in c\.dataset\)\);/);
  assert.match(wire, /toggle\.hidden = !any/);
  assert.match(wire, /new MutationObserver\(syncToggle\)\.observe\(menu, \{ childList: true, subtree: true, attributes: true, attributeFilter: \['hidden'\] \}\)/);
  const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  assert.match(css, /\.topbar \.nav-toggle\[hidden\] \{\s*display: none;/, 'the phone rule that shows the button gives way to [hidden]');
  assert.match(css, /@media \(min-width: 641px\) and \(max-width: 1200px\) \{\s*\.topbar button\.whoami #whoami \{\s*display: none;/, 'your name goes first');
  assert.match(css, /@media \(min-width: 641px\) and \(max-width: 900px\) \{\s*\.topbar \.brand-home \.brand-name \{\s*display: none;/, 'then the environment\'s');
  assert.match(css, /\.topbar \.nav-left > \.crumb \{\s*flex: 0 1 auto;\s*min-width: 6em;/, 'the place keeps a few letters and its ellipsis at any width');
});

test('a module page opened from home while present in a space slides over the space (option (a)); present nowhere it is a real page', () => {
  assert.equal(pageOpens({ kind: 'module', present: true }), 'overlay');
  assert.equal(pageOpens({ kind: 'module', present: false }), 'page');
  assert.equal(pageOpens({ kind: 'manage', present: false }), 'overlay', 'Manage and the rest open over the page as before');
  assert.equal(pageOpens({ kind: 'host-console', present: true }), 'new-tab');
  // The real listener, run against a stand-in document: space.js's app:open-page, as dashboard.js's openModulePage asks it.
  const dash = fs.readFileSync(path.join(ROOT, 'public/dashboard.js'), 'utf8');
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const handlerOf = (src, head) => {
    const at = src.indexOf(head);
    assert.ok(at > -1, `found: ${head}`);
    return src.slice(at + head.length, src.indexOf('\n});\n', at));
  };
  const spaceOpen = handlerOf(space, "document.addEventListener('app:open-page', (event) => {");
  const openPage = dash.slice(dash.indexOf('function openModulePage(href) {'), dash.indexOf('\n}\n', dash.indexOf('function openModulePage(href) {')) + 2);
  const run = (present, href) => {
    const listeners = {};
    const doc = {
      addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
      dispatchEvent: (e) => { for (const fn of listeners[e.type] || []) fn(e); return !e.defaultPrevented; },
    };
    class CustomEvent {
      constructor(type, { detail, cancelable } = {}) { Object.assign(this, { type, detail, cancelable, defaultPrevented: false }); }
      preventDefault() { if (this.cancelable) this.defaultPrevented = true; }
    }
    const loc = { href: 'http://h.test/' };
    const opened = [];
    new Function('document', 'pageOpens', 'currentSpace', 'closePopout', 'openOverlay', 'window',
      `document.addEventListener('app:open-page', (event) => {${spaceOpen}\n});`)(
      doc, pageOpens, present ? { id: 'hall' } : null, () => {}, (h) => opened.push(h), { open: () => {} });
    new Function('document', 'location', 'CustomEvent', `${openPage}\nopenModulePage(${JSON.stringify(href)});`)(doc, loc, CustomEvent);
    return { navigated: loc.href !== 'http://h.test/' ? loc.href : null, opened };
  };
  assert.deepEqual(run(true, '/modules/todo#ref=x'), { navigated: null, opened: ['/modules/todo#ref=x'] }, 'present: a module page opens over the space and the page stays');
  assert.deepEqual(run(false, '/modules/todo#ref=x'), { navigated: '/modules/todo#ref=x', opened: [] }, 'present nowhere: a real page');
  // An object out of a space goes the same way, never straight to location.href; Home draws no tiles any more.
  assert.ok(!/location\.href = `\/modules/.test(dash), 'dashboard.js never navigates to a module page directly');
  assert.match(dash, /openModulePage\(to\.href\);/, 'an object out of a space goes through openModulePage');
  assert.ok(!/mountModule|dashboard-widget/.test(dash), 'Home mounts no tiles (plan-home-vision.md)');
});

// Home opens an object (Today's rows, dashboard.js openRef): one in a space goes into that space with its module open on it
// (over the space while present in one, a new tab on Ctrl or the middle button); anything else to its module's page.
test('Home: an object opens in its space, else its module\'s page', () => {
  const ev = { module: 'calendar', kind: 'event', id: 'e1', scope: 'space', space: 'paris' };
  const own = { module: 'todo', kind: 'task', id: 't1', scope: 'environment' };
  const hash = (r) => `#ref=${encodeURIComponent(JSON.stringify(r))}`;
  assert.deepEqual(tileRefTarget(ev), { how: 'space', href: `/modules/calendar?space=paris${hash(ev)}` }, 'into its space (the href for a new tab)');
  assert.deepEqual(tileRefTarget(own), { how: 'page', href: `/modules/todo?ref=1${hash(own)}` }, 'an environment task on its module\'s page, the server told of the pointer');
  const poll = { module: 'polls', kind: 'poll', id: 'p1', scope: 'space', space: 'paris' };
  assert.equal(tileRefTarget(poll).how, 'space', 'a poll goes into its space');

  // dashboard.js's own openRef, run against stand-ins: what it opens, and how.
  const dash = fs.readFileSync(path.join(ROOT, 'public/dashboard.js'), 'utf8');
  const body = dash.slice(dash.indexOf('let openInSpace = null;'), dash.indexOf('// Who is around: a strip above the space cards'));
  assert.match(body, /function openRef\(/);
  const run = ({ present = false, ref, newTab = false, hooks = true }) => {
    const out = { pages: [], spaces: [], tabs: [], navigated: null };
    const doc = { dispatchEvent: (e) => { if (present) { out.pages.push(e.detail.href); return false; } return true; } };
    class CustomEvent { constructor(type, init) { Object.assign(this, { type }, init); } }
    const loc = { set href(h) { out.navigated = h; } };
    const win = { open: (h, t, f) => out.tabs.push([h, t, f]) };
    const api = new Function('document', 'location', 'window', 'CustomEvent', 'tileRefTarget', 'openAddress', `${body}\nreturn { openRef, set: (f) => { openInSpace = f; } };`)(doc, loc, win, CustomEvent, tileRefTarget, openAddress);
    if (hooks) api.set((space, mod) => out.spaces.push([space, mod]));
    api.openRef(ref, { newTab });
    return out;
  };
  const r1 = run({ present: true, ref: ev });
  assert.deepEqual([r1.spaces, r1.pages], [[['paris', 'calendar']], []], 'an event: into its space');
  const r2 = run({ present: true, ref: own });
  assert.deepEqual([r2.pages, r2.navigated], [[`/modules/todo?ref=1${hash(own)}`], null], 'present: an environment task\'s page opens over the space');
  const r3 = run({ present: false, ref: own });
  assert.equal(r3.navigated, `/modules/todo?ref=1${hash(own)}`, 'present nowhere: a real page');
  const r4 = run({ present: true, ref: ev, newTab: true });
  assert.deepEqual([r4.tabs, r4.spaces, r4.pages], [[[`/modules/calendar?space=paris${hash(ev)}`, '_blank', 'noopener']], [], []], 'Ctrl or middle click: a new tab, and nothing else');
  const r5 = run({ present: false, ref: poll });
  assert.deepEqual(r5.spaces, [['paris', 'polls']], 'a poll: into its space');
  const r6 = run({ present: false, ref: poll, hooks: false });
  assert.equal(r6.navigated, openAddress('paris', poll), 'on a page with no spaces of its own: the space page, told what to open');
  // The space page reads that address back, and nothing that does not fit it.
  const back = (space, ref) => readOpenAddress(openAddress(space, ref).slice(1));
  assert.deepEqual(back('paris', poll), { space: 'paris', ref: poll });
  const mine = { module: 'research', kind: 'note', id: 'n1', scope: 'person' };
  assert.deepEqual(back('paris', { ...mine, extra: 1 }), { space: 'paris', ref: mine }, 'a person\'s own object, shown in a space');
  for (const [space, ref] of [['rome', poll], ['../x', mine], ['paris', own], ['paris', { ...poll, module: '../a' }], ['paris', null]]) assert.equal(back(space, ref), null, JSON.stringify([space, ref]));
  assert.equal(readOpenAddress('#open=%7B'), null);
  assert.equal(readOpenAddress('#join=paris'), null);

  // The module host hands the click's wish on; the SDK sends it.
  const hostSrc = fs.readFileSync(path.join(ROOT, 'public/module-host.js'), 'utf8');
  assert.match(hostSrc, /onOpenRef\(cleanPointer\(ref\), \{ newTab: newTab === true \}\)/);
  assert.match(hostSrc, /onOpenPage\(h, \{ newTab: newTab === true \}\)/);
  const sdk = fs.readFileSync(path.join(ROOT, 'public/sdk/host.js'), 'utf8');
  assert.match(sdk, /open: \(ref, o\) => call\('objects\.open', \{ ref, newTab: Boolean\(o && o\.newTab\), \.\.\.\(o && Array\.isArray\(o\.list\)/); // o.list: the file window's other files
  assert.match(sdk, /open: \(hash, o\) => call\('page\.open', \{ hash, newTab: Boolean\(o && o\.newTab\) \}\)/);
});

// The space page's own functions, cut from the source and run against stand-ins: home over the space, and a page over it.
function homeHarness({ present = true, inSpace = true, home = false, overlayOpen = false } = {}) {
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const fn = (name) => {
    const at = space.indexOf(`function ${name}(`);
    assert.ok(at > -1, `space.js has ${name}()`);
    return space.slice(at, space.indexOf('\n}\n', at) + 2);
  };
  const at = space.indexOf("const HOME_LINKS = '");
  assert.ok(at > -1, 'space.js names the home links once');
  const links = space.slice(at, space.indexOf('\n', at));
  const listener = space.slice(space.indexOf("document.addEventListener('click', (event) => {\n  if (event.target.closest(HOME_LINKS))"), space.indexOf('\n});\n', space.indexOf('if (event.target.closest(HOME_LINKS)) goHome(event)')) + 4);
  assert.match(listener, /goHome\(event\)/, 'the page\'s Spaces, logo and menu home go through goHome()');
  const state = { away: [], navigated: true, classes: new Set(inSpace ? ['in-space'] : []), frameHidden: !overlayOpen };
  const listeners = [];
  const doc = { addEventListener: (type, f) => { if (type === 'click') listeners.push(f); }, body: { classList: { contains: (c) => state.classes.has(c), remove: (c) => state.classes.delete(c) } } };
  const $ = (id) => (id === 'page-overlay-frame' ? { get hidden() { return state.frameHidden; }, set hidden(v) { state.frameHidden = v; }, src: '' } : {});
  // closeOverlay() also asks the signed-in person's rights (an owner or the admin sees the template notice), so the
  // harness stands in for who is signed in (`me`, null here: nobody to show it to), the rights test and the notice.
  const api = new Function('document', '$', 'setAway', 'state', 'currentSpace', 'guestToken', 'guestMode', 'me', 'hasOwnerRights', 'templateNotice', `
    let viewingHome = ${home};
    let placeShown = ''; // no place shown (space.js showPlace): hidePlace has nothing to put back
    let leftColumn = null;
    let overlayEntry = null; // no history entry held (check-call-kept.mjs drives the real one)
    ${fn('dropOverlayEntry')}
    function freshFrame() {}
    function paintAway() {}
    const envWord = () => 'Trips';
    function goingTo(title, go) { state.asked = title; go(); } // the question itself: check-call-move.mjs
    function showSpaceList() { setAway(true); viewingHome = true; document.body.classList.remove('in-space'); }
    function refreshNotices() {}
    function refreshToday() {}
    ${fn('closeOverlay')}
    ${fn('hidePlace')}
    ${fn('goHome')}
    ${links}
    ${listener}
    return { closeOverlay, viewingHome: () => viewingHome };
  `)(doc, $, (on) => state.away.push(on), state, present ? { id: 'hall' } : null, null, null, null, () => false, () => {});
  const click = () => {
    const event = { target: { closest: (sel) => (sel.includes('.brand-home') ? {} : null) }, preventDefault() { state.navigated = false; } };
    for (const f of listeners) f(event);
  };
  return { state, click, ...api };
}

test('Spaces or the logo on home while present stays in the page (the call keeps running); present nowhere it navigates', () => {
  let h = homeHarness({ inSpace: true });
  h.click();
  assert.equal(h.state.navigated, false, 'from the space: home over it');
  assert.equal(h.viewingHome(), true);
  h = homeHarness({ inSpace: false, home: true });
  h.click();
  assert.equal(h.state.navigated, false, 'again on home over the space: still no navigation');
  assert.deepEqual(h.state.away, [], 'and Away is left as it is');
  h = homeHarness({ inSpace: false, home: true, overlayOpen: true });
  h.click();
  assert.equal(h.state.navigated, false);
  assert.equal(h.state.frameHidden, true, 'a page open over home closes');
  assert.ok(!h.state.away.includes(false), 'without clearing Away');
  h = homeHarness({ present: false, inSpace: false, home: false });
  h.click();
  assert.equal(h.state.navigated, true, 'present nowhere: a real navigation');
  // A page over the space draws no bar, so it has no home links of its own: the space page's bar is the one bar (GitHub #2191).
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const draw = fs.readFileSync(path.join(ROOT, 'public/brand.js'), 'utf8');
  const top = draw.slice(draw.indexOf('export function renderTopbar('), draw.indexOf('header.innerHTML'));
  assert.match(top, /if \(withinSpacePage\(\)\) \{\n\s*header\.hidden = true;[\s\S]*?\n\s*return;\n\s*\}/, 'within the space page: no top bar, before anything is drawn');
  // An ask (the bell's, its toast's, Today's, the Dashboard's) opens through openAsk, which asks the space page first; going to
  // its address would load the page again and end the call.
  assert.match(fs.readFileSync(path.join(ROOT, 'public/today.js'), 'utf8'), /if \(askHref\(r\)\) \{ openAsk\(askHref\(r\)\); return; \}/);
  assert.match(space.slice(space.indexOf('function openFromDashboard('), space.indexOf('\n}\n', space.indexOf('function openFromDashboard('))), /openAsk\(url\.pathname \+ url\.search \+ url\.hash\);/);
  assert.ok(!/location\.href = (li\.dataset\.setup|setupHrefOf\(n\))/.test(fs.readFileSync(path.join(ROOT, 'public/brand.js'), 'utf8')), 'the bell and its toast never navigate to a request');
});

test('closing a page opened from home keeps Away; Away clears only back on the space\'s canvas', () => {
  let h = homeHarness({ inSpace: false, home: true, overlayOpen: true });
  h.closeOverlay();
  assert.deepEqual(h.state.away, [], 'closed onto home over the space: still Away');
  h = homeHarness({ inSpace: true, home: false, overlayOpen: true });
  h.closeOverlay();
  assert.deepEqual(h.state.away, [false], 'closed onto the space: Away clears');
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const back = space.slice(space.indexOf('function returnToCanvas('), space.indexOf('\n}\n', space.indexOf('function returnToCanvas(')));
  assert.match(back, /viewingHome = false;[\s\S]*setAway\(false\);/, 'returnToCanvas() clears Away');
});

// The top bar's destinations (plan-calendar-destination.md, step 5; plan-two-zone-nav.md, decision 2): a left-zone entry
// per destination the server lists for this viewer, ahead of Spaces, none when it lists none; on a phone an entry in the
// menu after home.
test('destinations: an entry each in the left zone, in the server\'s order, ahead of Spaces, current on its own page', () => {
  const list = [{ id: 'calendar', name: 'Calendar', icon: 'calendar-days', href: '/calendar' }, { id: 'map', name: 'Maps', icon: 'map', href: '/map' }];
  const t = destinationTools(list, { path: '/calendar' });
  assert.deepEqual(t.map((x) => x.bar.id), ['dest-calendar', 'dest-map']);
  assert.ok(t.every((x) => x.bar.zone === 'left' && x.bar.group === 'where'), 'the left zone, in Spaces\' group: no divider between Map and Spaces');
  assert.deepEqual(t.map((x) => x.bar.order), [1, 2]);
  assert.deepEqual(t.map((x) => [x.bar.label, x.bar.icon, x.bar.href]), [['Calendar', 'calendar-days', '/calendar'], ['Maps', 'map', '/map']]);
  assert.deepEqual(t.map((x) => x.bar.current), [true, false]);
  assert.equal(destinationTools(list, { present: true })[0].bar.overlay, true);
  assert.equal(destinationTools(list)[0].bar.overlay, false);
});
// A panel's address (plan-calendar-destination.md): `/calendar#panel=<id>` survives the overlay, and the destination page opens
// on that panel (its bottom tab on a phone), once, then remembered as a pick. An unknown or unreadable id is ignored; #ref= and
// #day= still work beside it.
test('a panel\'s address: /calendar#panel=<id> survives the overlay, and opens that panel', () => {
  const own = { module: 'todo', kind: 'task', id: 't1', scope: 'environment' };

  const keys = ['panel:calendar', 'panel:todo'];
  assert.deepEqual(hashPanel('panel=todo', keys), { key: 'panel:todo', found: true, rest: '' });
  assert.deepEqual(hashPanel('panel=nope', keys), { key: '', found: true, rest: '' }, 'unknown: ignored');
  assert.deepEqual(hashPanel('panel=%E0%A4%A', keys), { key: '', found: true, rest: '' }, 'unreadable: ignored');
  assert.deepEqual(hashPanel('panel=todo&day=2026-10-02', keys), { key: 'panel:todo', found: true, rest: 'day=2026-10-02' });
  assert.deepEqual(hashPanel('day=2026-10-02', keys), { key: '', found: false, rest: 'day=2026-10-02' });
  assert.deepEqual(hashPanel('ref=%7B%7D', keys), { key: '', found: false, rest: 'ref=%7B%7D' });

  // The space page's overlay puts its ?from=space… before the hash.
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const ov = space.slice(space.indexOf('function overlayParams() {'), space.indexOf('\n}\n', space.indexOf('function showOverlay(path) {'))) + '\n}';
  const frame = { hidden: true, src: '', cloneNode: () => ({ removeAttribute() {} }), replaceWith() {} }; // freshFrame() swaps it
  new Function('$', 'document', 'spaceName', 'setAway', 'sheetHistory', `const goingTo = (title, go) => go(); const destinationsNow = () => []; function paintAway() {}\n${ov}\nopenOverlay('/calendar#panel=todo');`)(() => frame, { querySelector: () => null }, 'Paris', () => {}, () => ({ open: () => ({ close() {} }) }));
  assert.equal(frame.src, '/calendar?from=space&spaceName=Paris#panel=todo', 'over the space: the query, then the hash');

  // destination.js's takeHash, run against stand-ins.
  const dest = fs.readFileSync(path.join(ROOT, 'public/destination.js'), 'utf8');
  assert.match(dest, /import \{ hashPanel \} from '\/primary-nav\.js';/);
  const take = dest.slice(dest.indexOf('function takeHash() {'), dest.indexOf('\n}\n', dest.indexOf('function takeHash() {'))) + '\n}';
  const runDest = (hash, { phone = false, saved = {} } = {}) => {
    const out = { stored: { ...saved }, delivered: [], refs: [], address: null, layouts: 0, shown: [] };
    const st = { panel: saved.panel || 'panel:calendar', tab: saved.tab || 'main' };
    const location = { hash: hash ? `#${hash}` : '', pathname: '/calendar', search: '?from=space' };
    const history = { state: null, replaceState: (s, t, u) => { out.address = u; } };
    const parts = [{ key: 'main', mounted: { deliver: (k, v) => out.delivered.push(v.hash) } }, { key: 'panel:calendar' }, { key: 'panel:todo' }];
    const f = new Function('location', 'history', 'parts', 'hashPanel', 'onPhone', 'remember', 'layout', 'show', 'openRef', 'st',
      `let panel = st.panel, tab = st.tab;\n${take}\ntakeHash();\nreturn { panel, tab };`);
    const r = f(location, history, parts, hashPanel, () => phone, (p) => Object.assign(out.stored, p), () => { out.layouts++; },
      (k) => out.shown.push(k), (ref) => out.refs.push(ref), st);
    return { ...out, ...r };
  };
  const wide = runDest('panel=todo', { saved: { panel: 'panel:calendar' } });
  assert.deepEqual([wide.panel, wide.stored.panel, wide.layouts, wide.address, wide.shown], ['panel:todo', 'panel:todo', 1, '/calendar?from=space', []], 'wide: the To-do panel, remembered, the hash taken out (the query kept)');
  const phone = runDest('panel=todo', { phone: true, saved: { tab: 'main' } });
  assert.deepEqual([phone.tab, phone.stored.tab, phone.shown], ['panel:todo', 'panel:todo', []], 'phone: the To-do tab, remembered; not the main part');
  const unknown = runDest('panel=nope', { saved: { panel: 'panel:calendar' } });
  assert.deepEqual([unknown.panel, unknown.stored, unknown.layouts, unknown.delivered], ['panel:calendar', { panel: 'panel:calendar' }, 0, []], 'unknown: ignored, never handed to the main part');
  const withDay = runDest('panel=todo&day=2026-10-02');
  assert.deepEqual([withDay.panel, withDay.delivered], ['panel:todo', ['day=2026-10-02']], 'with a day: both');
  assert.deepEqual(runDest('day=2026-10-02').delivered, ['day=2026-10-02'], 'a day alone, as before');
  assert.deepEqual(runDest(`ref=${encodeURIComponent(JSON.stringify(own))}`).refs, [own], 'a pointer alone, as before');
  assert.match(dest, /takeHash\(\);\n\s*window\.addEventListener\('hashchange', takeHash\);/, 'on load and on hashchange');
});

test('destinations: none listed (the option off, the Calendar off or unreadable, a guest) means no entry; a malformed one is left out', () => {
  assert.deepEqual(destinationTools([]), []);
  assert.deepEqual(destinationTools(undefined), []);
  const bad = [{ id: 'Cal', name: 'x', href: '/x' }, { id: 'calendar', name: '', href: '/calendar' }, { id: 'calendar', name: 'C', href: 'https://elsewhere.example/calendar' }, { id: 'calendar', name: 'C', href: '/calendar?x=1' }];
  assert.deepEqual(destinationTools(bad), []);
  assert.equal(destinationTools([{ id: 'calendar', name: 'Calendar', icon: '<b>', href: '/calendar' }])[0].bar.icon, 'puzzle-piece');
});
test('destinations: on a phone the entry is in the menu after home, before New <space>', () => {
  const [d] = destinationTools([{ id: 'calendar', name: 'Calendar', icon: 'calendar-days', href: '/calendar' }]);
  const tools = [
    { id: 'menu-environment', zone: 'right', group: 'menu-where', groupOrder: 1, order: 1, seq: 1 },
    { id: 'menu-home', zone: 'right', group: 'menu-where', order: 2, seq: 2 },
    { id: 'menu-new-space', zone: 'right', group: 'menu-new', groupOrder: 2, order: 1, seq: 3 },
    { ...d.bar, seq: 4 },
    { ...d.menu, seq: 5 },
    { id: 'menu-space-a', zone: 'right', group: 'menu-where', order: 3, seq: 6 },
    { id: 'menu-space-b', zone: 'right', group: 'menu-where', order: 4, seq: 7 },
  ];
  const byZone = { left: tools.filter((t) => t.zone === 'left'), right: tools.filter((t) => t.zone === 'right') };
  const z = phoneZones(byZone);
  // The left-zone entry is hidden on a phone (brand.js: visible only wider), so the menu's own entry is the one read.
  const menu = z.right.flatMap((run) => arrange(run).flatMap((g) => g.map((t) => t.id))).filter((id) => id !== 'dest-calendar');
  assert.deepEqual(menu, ['menu-environment', 'menu-home', 'menu-space-a', 'menu-space-b', 'menu-dest-calendar', 'menu-new-space']);
});
test('the top bar is two zones: no middle centred from 1001px, the phone\'s place for the bell not drawn wider, the entries icons only from 641 to 900px', () => {
  const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  assert.ok(!/min-width: 1001px/.test(css), 'no 1001px rule centring a middle zone');
  assert.ok(!/\.topbar:has\(> \.nav-middle/.test(css), 'nothing reads what the middle holds');
  assert.match(css, /\n\.topbar \{[^}]*grid-template-columns: minmax\(0, 1fr\) auto;/, 'the left zone takes what the right does not');
  assert.match(css, /@media \(min-width: 641px\) \{\s*\.topbar > \.nav-middle \{\s*display: none;/, '#core-nav is the phone\'s place only');
  assert.match(css, /@media \(min-width: 641px\) and \(max-width: 900px\) \{\s*\.topbar > \.nav-left > \.core-link\[data-destination\] \.core-label \{\s*display: none;/, 'from 641 to 900px the entries in the left zone are their icons only');
  assert.ok(!/\.nav-middle \.core-link/.test(css), 'no rule for entries in a middle zone');
  assert.match(css, /\.topbar > \.nav-left > \.core-link\[data-destination\] \{\s*flex: none;/, 'the destinations never shrink');
  // Their names keep the nav text in the branding's zone: the wordmark's larger size is the environment's name's alone
  // (no `.brand span` rule reaching every word in the zone, which the old `font-size: inherit` resets undid one by one).
  assert.ok(!/(^|\n)\.brand span \{/.test(css), 'no rule sizes every span in the branding\'s zone');
  assert.match(css, /\n\.brand > span\[data-brand="environmentName"\],\n\.topbar \.brand-name \{\n\s*font-family: var\(--font-display\);\n\s*font-size: var\(--text-18\);\n\s*font-weight: var\(--weight-strong\);/, 'only the environment\'s name, the wordmark, is larger: Fraunces 600 at 18px (C3)');
  assert.match(css, /@media \(max-width: 640px\) \{\n\s*\.brand > span\[data-brand="environmentName"\],\n\s*\.topbar \.brand-name \{\n\s*font-family: var\(--font-ui\);\n\s*font-size: var\(--text-16\);/, 'below 640px the wordmark is Figtree at 16px (C3)');
  assert.match(fs.readFileSync(path.join(ROOT, 'public/brand.js'), 'utf8'), /el\.dataset\.tip = tool\.label;/, 'and keep their name as the tooltip');
  const navSrc = fs.readFileSync(path.join(ROOT, 'public/nav-bar.js'), 'utf8');
  assert.match(navSrc, /const lookOf = \(t\) => \(t\.bar === 'primary' && t\.zone === 'left' \? 'core'/, 'the core links\' look in the top bar\'s left zone');
  const html = fs.readFileSync(path.join(ROOT, 'public/brand.js'), 'utf8');
  assert.match(html, /<div class="nav-middle core-nav" id="core-nav"><\/div>/, '#core-nav kept, for the bell on a phone');
});

// The top bar holds places, not a breadcrumb (plan-two-zone-nav.md, decisions 7 and 10): only the space page adds
// segments; every other page names itself in its heading under the bar, at every width (GitHub #2191).
test('the anchor: only space.js sets segments; no other page puts its name in the bar', () => {
  const read = (f) => fs.readFileSync(path.join(ROOT, 'public', f), 'utf8');
  for (const f of ['destination.js', 'admin.js', 'profile.js', 'space-setup.js', 'module-config.js', 'module.js', 'host.js']) {
    const src = read(f);
    assert.ok(!/crumbLink\(/.test(src), `${f} calls no crumbLink()`);
    assert.ok(!/setTopbarLocation\(/.test(src), `${f} sets no segment`);
    assert.ok(!/renderTopbar\(\{[^}]*location: [^'}]/.test(src), `${f} passes renderTopbar() no location`);
  }
  assert.match(read('space.js'), /setTopbarLocation\(segs\.map/, 'the space page keeps its breadcrumb');
  const brand = read('brand.js');
  assert.ok(!/export function crumbLink/.test(brand), 'crumbLink() is gone with its last caller');
  assert.ok(!/paintPageAnchor|pageAnchor/.test(brand + read('primary-nav.js')), 'no page name in the anchor, on a phone either');
  const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  assert.match(css, /\.topbar \.crumb \[aria-current="location"\],\s*\.topbar \.crumb \[aria-current="page"\] \{/, 'the segment reads as the current place');
});

test('the page\'s heading: one shared builder, on the page under the bar, a Manage link for owners and the admin, its name, Back over a space', () => {
  const read = (f) => fs.readFileSync(path.join(ROOT, 'public', f), 'utf8');
  const brand = read('brand.js');
  const bar = brand.slice(brand.indexOf('export function renderPageBar('), brand.indexOf('let installPromptEvent'));
  assert.ok(bar.length > 0, 'brand.js exports renderPageBar()');
  assert.match(bar, /el\.className = 'page-bar';/, 'a .page-bar row, not the bar\'s second row (.subnav)');
  assert.match(bar, /header\.after\(el\);/, 'after the header, on the page: the top bar holds nothing of the page\'s');
  assert.match(bar, /nav\.attach\('secondary', el\)/, 'attached as the secondary bar, so it folds as the space bar does');
  assert.match(bar, /'<div class="nav-left"><\/div><div class="nav-right"><\/div>'/, 'two zones');
  assert.match(bar, /id: 'page-bar-name', bar: 'secondary', zone: 'left'[^\n]*visible: \(\) => Boolean\(title\.textContent\)/, 'the name in the left zone, at every width');
  assert.match(bar, /createElement\('h1'\)/, 'the page\'s own heading');
  const back = brand.slice(brand.indexOf('export function wireOverlayBack('), brand.indexOf('\n}\n', brand.indexOf('export function wireOverlayBack(')));
  assert.match(back, /if \(!withinSpacePage\(\)\) return;/, 'Back only within the space page');
  assert.match(back, /id: 'page-bar-back', bar: 'secondary', zone: 'right'/, 'in the heading\'s right zone, not the top bar');
  assert.match(bar, /id: 'page-bar-manage', bar: 'secondary', zone: 'left', group: 'page-manage', groupOrder: 1[^\n]*visible: \(\) => seesUpdates\(account\?\.role\)/, 'the Manage link first, owners and the admin only');
  assert.match(bar, /href: keepingQuery\(manage\)/, 'keeping ?from=space');
  assert.match(brand, /nav\.draw\(\); \/\/ both bars/, 'the Manage link appears once the role is known');
  // Each page in the plan's table.
  // Manage's sections are a settings place (plan-settings-cleanup.md, step 3): the bar names the page and holds no row of tabs.
  assert.match(read('admin.js'), /renderPageBar\(\{ name: 'Manage' \}\)/);
  assert.match(read('admin.js'), /createSettingsPlace\(\{\s*\n?\s*idPrefix: 'manage'/, 'Manage is drawn on the settings place');
  // Profile's sections are a settings place too (plan-settings-cleanup.md, step 5): the bar names the page and holds no tabs.
  assert.match(read('profile.js'), /renderPageBar\(\{ name: editingKey \? '' : 'Profile', manage: editingKey \? '\/admin#users' : '' \}\)/);
  assert.match(read('profile.js'), /createSettingsPlace\(\{\s*\n?\s*idPrefix: 'profile'/, 'Profile is drawn on the settings place');
  assert.match(read('profile.js'), /if \(editingKey\) renderPageBar\(\{ name: user\.displayName/);
  // The space-settings page bar is gone on purpose: the Set up panel opens inside the space page, under its bar, so it
  // draws no page bar and no #subtabs of its own (its sections are a settings place, public/settings-place.js).
  assert.ok(!/renderPageBar|id="subtabs"/.test(read('space-setup.js')), 'the Set up panel draws no page bar');
  assert.ok(!fs.existsSync(path.join(ROOT, 'public', 'ai-config.js')), 'the AI service is set up in Manage\'s AI section, not a page of its own');
  assert.match(read('module-config.js'), /renderPageBar\(\{ manage: '\/admin#modules' \}\)/);
  // A module's own page and a destination's page are one module frame (public/module-frame.js) under the top bar: the frame's
  // title bar names the page and holds its "+" and icons, so neither draws a page bar.
  const modJs = read('module.js');
  assert.ok(!/renderPageBar/.test(modJs), 'a module\'s own page draws no page bar');
  assert.match(modJs, /createModuleFrame\(\{\s*\n\s*title: mod\.name,\s*\n\s*icon: mod\.icon,/, 'its frame\'s title bar names it');
  assert.match(modJs, /chrome\.setTitle\(title \|\| mod\.name\);/, 'and follows the module\'s own title');
  const dest = read('destination.js');
  assert.ok(!/renderPageBar/.test(dest), 'Calendar and Map draw no page bar');
  assert.match(dest, /page = createModuleFrame\(\{\s*\n\s*title: d\.name,\s*\n\s*icon: d\.icon,\s*\n\s*variant: 'page',/, 'Calendar and Map: the frame names the page');
  assert.ok(!/bar\.className = 'subnav dest-bar'/.test(dest), 'no copy of the bar in destination.js');
  assert.ok(!/renderPageBar/.test(read('host.js')), 'the host console has no page bar');
  // The tabs keep their ids; the page bar's look.
  assert.ok(!/id="subtabs"/.test(read('profile.html')), 'Profile has no row of tabs: its sections are the settings place\'s list');
  assert.ok(!/id="subtabs"|id="env-subtabs"|id="module-subtabs"/.test(read('admin.html')), 'Manage has no row of tabs: its sections are the settings place\'s list');
  assert.doesNotMatch(read('admin.html'), /MIT licen[sc]e/i, 'About does not call the product MIT-licensed');
  assert.match(read('admin.html'), /<p>Proprietary software\. All rights reserved\.<\/p>/, 'About says the product is proprietary');
  const css = read('style.css');
  assert.match(css, /\n\.page-bar \.nav-left > \.subtabs \{\s*flex: 0 1 auto;\s*min-width: 0;/, 'the tabs give way inside the bar and scroll sideways');
  assert.match(read('sdk/system.css'), /:is\(\[hidden\], \.layout-tab-out\) \{ display: none; \}/, 'a hidden tab stays hidden (space settings\' Modules), in the Tabs component');
  assert.match(css, /\n\.page-bar:not\(:has\([^{]*\{\s*display: none;/, 'a heading with nothing to show is not drawn');
});

test('the top bar\'s colour areas: the branding and the right zone, with defaults that look as before, by child selectors', () => {
  const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  const root = css.slice(css.indexOf(':root {'), css.indexOf('\n}\n', css.indexOf(':root {')));
  assert.match(root, /--nav-primary-edge-bg: color-mix\(in srgb, var\(--header-bg\) 97%, black\);/, 'the shade, opaque');
  assert.match(root, /--nav-brand-bg: var\(--surface-bar-brand, var\(--nav-primary-edge-bg\)\);/);
  assert.match(root, /--nav-brand-text: var\(--text-bar-brand, var\(--header-text\)\);/);
  assert.match(root, /--nav-right-bg: var\(--surface-bar-right, var\(--nav-primary-edge-bg\)\);/);
  assert.match(root, /--nav-right-text: var\(--text-bar-right, var\(--header-text\)\);/);
  assert.match(css, /\n\.topbar > \.nav-left > \.brand-home \{\s*--header-text: var\(--nav-brand-text\);[^}]*background: var\(--nav-brand-bg\);/, 'the branding area, its text through --header-text');
  assert.match(css, /@media \(min-width: 641px\) \{\s*\.topbar > \.nav-right \{\s*--header-text: var\(--nav-right-text\);\s*color: var\(--header-text\);\s*background: var\(--nav-right-bg\);/, 'the right zone, wider than a phone');
  assert.ok(!/\.topbar \.nav-left,\s*\.topbar \.nav-right \{[^}]*background/.test(css), 'no descendant rule paints the zones (it reached the space bar)');
  assert.ok(!/(^|\n)\.page-bar[^{]*\.nav-(left|right)[^{]*\{[^}]*background/.test(css), 'the heading\'s zones have no colour of their own');
  assert.match(css, /\.theme-preview-header > \.theme-preview-brand,\s*\.theme-preview-header > span:last-child \{/, 'Manage > Theme\'s sample header shows the two areas');
});

test('destinations: brand.js registers them from GET /api/destinations, wider only and phone only, and opens them over a space while present', () => {
  const brand = fs.readFileSync(path.join(ROOT, 'public/brand.js'), 'utf8');
  const load = brand.slice(brand.indexOf('async function loadDestinations('), brand.indexOf('\n}\n', brand.indexOf('function markDestinations(')));
  assert.match(load, /fetch\('\/api\/destinations'\)/);
  assert.match(load, /destinationTools\(list/);
  assert.match(load, /for \(const \{ menu \} of destinationTools\(list/, 'the phone menu\'s entries only: the bar\'s are the profile menu\'s and a space\'s views (plan-one-bar.md, step 7)');
  assert.match(load, /\[\[menu, \(\) => inMenuOnly\(\) && !inSpace && !menuDrawer && placeOn\(id, placeChoice\(\)\)\]\]/, 'the phone menu\'s entry, not in a space (there the view is the entry: step 8) and not beside the left column\'s drawer (its places are the entries)');
  assert.ok(!/\[\[inBar, wide\]/.test(load), 'no left-zone entry outside a space');
  assert.match(load, /new CustomEvent\('app:destinations', \{ detail: \{ destinations: destinationList \} \}\)/, 'the space page hears the list');
  assert.match(brand, /export const destinationsNow = \(\) => destinationList;/);
  assert.match(load, /setAttribute\('aria-current', 'page'\)/);
  assert.match(load, /toggleAttribute\('data-overlay-link', over\)/);
  assert.match(load, /const over = Boolean\(presentSpaceNow\(\)\) && !overCall\(\);/);
  assert.match(brand, /presentSpace = id \|\| null;\n  markDestinations\(\);/, 'entering or leaving a space marks them again');
  assert.match(brand, /loadDestinations\(\{ wide: \(\) => wide\(\) && signedIn\(\), inMenuOnly \}\);/);
  assert.match(load, /for \(const id of destinationIds\) nav\.unregister\(id\);/, 'asked again, the old entries go first');
  assert.match(brand, /export function refreshDestinations\(\)/, 'a page can ask again');
  assert.match(fs.readFileSync(path.join(ROOT, 'public/module-config.js'), 'utf8'), /refreshDestinations\(\); \/\/ the bar's entry comes or goes/, 'Manage > Left nav asks again after a place\'s switch');
  assert.match(load, /window\.location\.pathname\.toLowerCase\(\)/, '/CALENDAR is current too');
  // A guest's bar and the host console return before the menu's entries are registered, so they have no entry.
  const sys = brand.slice(brand.indexOf('function registerSystemTools('), brand.indexOf('loadDestinations({'));
  assert.match(sys, /if \(guest \|\| hostConsole\) return;/);
});

// The phase chip and its sheet (plan-one-bar.md, decisions 7 to 10, step 3; plan-space-status-strip.md, step 1;
// plan-space-story-strip.md, steps 1 and 2): the status strip that holds the chip, its sentence and the journey bar, the
// bands' widths, the today line, the boundaries the sheet offers and the sentences a person reads.
const sheetCopy = path.join(tmp, 'phase-sheet.mjs');
fs.mkdirSync(tmp, { recursive: true });
fs.copyFileSync(path.join(ROOT, 'public/phase-sheet.js'), sheetCopy);
fs.copyFileSync(path.join(ROOT, 'public/action-bar.js'), path.join(tmp, 'action-bar.js')); // the sheet imports it
fs.copyFileSync(path.join(ROOT, 'public/sheet-history.js'), path.join(tmp, 'sheet-history.js')); // and this
const { bandShares, todayPercent, rowsOf, plainDays, factsInSheet, FACT_CHIPS_HIDDEN_AT } = await import(pathToFileURL(sheetCopy).href);
const Phases = createRequire(import.meta.url)('../public/phases.js');
fs.rmSync(tmp, { recursive: true, force: true });
const TRAVEL = [{ id: 'planning', label: 'Planning' }, { id: 'booking', label: 'Booking' }, { id: 'buffer', label: 'Buffer' }, { id: 'pre-trip', label: 'Pre-trip' }, { id: 'trip', label: 'Trip', main: true }, { id: 'post-trip', label: 'Post-trip' }];
const CREATED = '2026-09-01T12:00:00.000Z';

test('the facts are reachable at every width: where the strip hides its chips (760px and below), the phase sheet lists them', () => {
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  // One number for the stylesheet's rule and the page's: the chips are hidden at FACT_CHIPS_HIDDEN_AT and below.
  assert.equal(FACT_CHIPS_HIDDEN_AT, 760);
  assert.match(css, new RegExp(`@media \\(max-width: ${FACT_CHIPS_HIDDEN_AT}px\\) \\{\\n\\s*\\.sdk-strip \\.sdk-strip-facts \\{\\n\\s*display: none;`), 'the stylesheet hides the chips at the same width');
  for (const [width, inSheet] of [[390, true], [640, true], [641, true], [700, true], [760, true], [761, false], [1280, false]]) {
    assert.equal(factsInSheet(width), inSheet, `at ${width}px the sheet ${inSheet ? 'lists' : 'leaves out'} the facts`);
    // At every width a fact is somewhere: a chip, or the sheet.
    const chipsShown = width > FACT_CHIPS_HIDDEN_AT; // the stylesheet's rule, pinned above
    assert.ok(chipsShown || factsInSheet(width), `at ${width}px a fact is reachable`);
  }
  assert.match(space, /if \(view\.matchMedia\(`\(max-width: \$\{FACT_CHIPS_HIDDEN_AT\}px\)`\)\.matches\) return true;/, 'the page asks the same width, in the header\'s own window');
  assert.match(space, /return factsInOrder\(\)\.length > statusFacts\.querySelectorAll\('\.sdk-strip-fact:not\(\[hidden\]\)'\)\.length;/, 'wider, a fact the line could not fit is in the sheet too');
  assert.ok(!/facts: phoneWidth\(\)/.test(space), 'not only on a phone (641 to 760px had no way to them)');
});

test('a fact\'s day: worded by the host against the viewer\'s own today, dropped once it has passed (#216)', () => {
  const next = { id: 'next', icon: 'plane', text: 'SJC → ONT', when: '2026-10-16', order: 20 };
  const spent = { id: 'spent', icon: 'coins', text: '$2,340 of $4,000', budget: true };
  const at = (today) => Phases.factsToday([spent, next], today, 'en-US');
  assert.deepEqual(at('2026-10-16').map((f) => f.text), ['$2,340 of $4,000', 'Today · SJC → ONT']);
  assert.deepEqual(at('2026-10-15').map((f) => f.text), ['$2,340 of $4,000', 'Tomorrow · SJC → ONT']);
  assert.deepEqual(at('2026-10-14').map((f) => f.text)[1], 'Fri · SJC → ONT', 'within the week: the weekday');
  assert.deepEqual(at('2026-10-01').map((f) => f.text)[1], 'Oct 16 · SJC → ONT', 'further out: the month and day');
  assert.deepEqual(at('2026-10-17'), [spent], 'the day after: the booking is gone, the budget (no day) stays');
  assert.deepEqual(at('2027-01-01'), [spent], 'long after: still gone, never a stale "tomorrow"');
  assert.equal(Phases.whenWords('2026-10-21', '2026-10-14', 'en-US'), 'Oct 21', 'a week ahead');
  assert.equal(Phases.whenWords('2026-10-20', '2026-10-14', 'en-US'), 'Tue', 'six days ahead');
  assert.equal(Phases.whenWords('2026-10-13', '2026-10-14'), null, 'yesterday: passed');
  assert.equal(Phases.whenWords('2026-02-30', '2026-02-01'), null, 'not a day');
  assert.equal(Phases.whenWords('2027-01-01', '2026-12-31', 'en-US'), 'Tomorrow', 'across a year');
  assert.deepEqual(Phases.factsToday([{ ...next, when: 'soon' }], '2026-10-14'), [], 'a day the host cannot read is left out');
  assert.equal(at('2026-10-15')[1].when, '2026-10-16', 'the day itself is kept');
  // The page reads every fact through it: the chips, a chip's menu and the phase sheet, against my own today.
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  assert.match(space, /const factsNow = \(list\) => \(phaseRule\(\) && phaseRule\(\)\.factsToday \? phaseRule\(\)\.factsToday\(list, phaseToday\(\)\)/);
  assert.match(space, /spaceFacts\.modules\.forEach\(\(m, mi\) => factsNow\(m\.facts\)\.forEach/, 'the chips and the sheet');
  assert.match(space, /for \(const f of factsNow\(m\.facts\)\) \{/, 'a chip\'s menu');
});

test('the status strip: the chip and its journey bar, a tool of the space bar\'s left zone with no fit, a line under the top row on a phone', () => {
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  const sys = fs.readFileSync(path.join(ROOT, 'public/sdk/system.css'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'public/space.html'), 'utf8');
  const look = sys.slice(sys.indexOf('/* journey:start */'), sys.indexOf('/* journey:end */'));
  assert.ok(look.length > 0, 'the Journey bar block is in system.css');
  // Registered on the space bar's left zone (the row wider than a phone), with no fit: the bar gives way instead.
  assert.match(space, /const STATUS_STRIP_TOOL = \{ id: 'phase-chip', bar: 'secondary', zone: 'left', group: 'status', order: 1, [^\n]*element: statusStrip, visible: phaseChipWanted \};/, 'the strip is the space bar\'s left-zone tool');
  assert.ok(!/id: 'phase-chip'[^\n]*(fit:|fitFirst|yieldFirst)/.test(space), 'no fit on the chip in the strip');
  assert.ok(!/function fitPhaseChip|applyPhaseChipFit|chipFit/.test(space), 'the chip\'s old fit is gone');
  assert.ok(!/export function chipFit/.test(fs.readFileSync(path.join(ROOT, 'public/phase-sheet.js'), 'utf8')), 'and so is chipFit');
  // The strip and its chips keep their ids; the classes are the Journey bar family's.
  assert.match(space, /statusStrip\.id = 'status-strip';\nstatusStrip\.className = 'sdk-strip';/);
  assert.match(space, /phaseChip\.id = 'phase-chip';/);
  assert.match(space, /phaseChip\.className = 'sdk-strip-chip sdk-strip-phase';/, 'the phase chip is a header chip');
  assert.match(space, /phaseChip\.setAttribute\('aria-haspopup', 'dialog'\)/);
  assert.match(space, /phaseChip\.innerHTML = '<span class="sdk-strip-of"><\/span><span class="sdk-strip-name"><span class="sdk-strip-dot" aria-hidden="true"><\/span><span class="sdk-strip-sentence"><\/span><\/span><span class="sdk-status sdk-strip-pace" hidden><\/span>';/, 'the label block: "Phase 2 of 3" over the dot and the name, then the pace (hidden until a phase has one; phase pace, #1633), no caret, one label at every width');
  assert.ok(!/phase-chip-caret|phase-chip-short/.test(space + css), 'no caret class on the chip, and no phone-only short words');
  assert.ok(!/▾/.test(space.slice(space.indexOf('// --- the status strip'), space.indexOf('// --- end the status strip ---')) + stripCssOf(css) + look), 'no caret, not even in the comments (plan-space-story-strip.md, decision 1)');
  assert.ok(!/\b(status-track|status-band|status-togo|status-today|phase-chip-label|phase-dot|attention-count)\b/.test(css + sys + space.replace(/'attention-count'/g, '')), 'the old class names are gone from the page and its stylesheets');
  // The chip, the days to go and a press on the bar (wider than a phone) open the sheet; on the phone's line a tap on a
  // band says its name and dates.
  assert.match(space, /phaseChip\.addEventListener\('click', \(\) => openPhaseSheetFrom\(phaseChip\)\);/);
  assert.match(space, /statusTrack\.addEventListener\('click', \(\) => \{\n\s*if \(journeyPhone\(\)\) return;[^\n]*\n\s*openPhaseSheetFrom\(phaseChip\);/, 'the bar opens the sheet wider than a phone; the phone\'s line is for seeing');
  assert.match(fs.readFileSync(path.join(ROOT, 'public/journey-layout.js'), 'utf8'), /band\.dataset\.tip = seg\.tip;\n\s*band\.setAttribute\('aria-label', seg\.tip\);/, 'a segment\'s name and dates are the shared tooltip (data-tip, public/tooltip.js) and its name (journeyBands, the one drawing)');
  assert.ok(!/sdk-journey-tip|showJourneyTip/.test(space + sys), 'no tooltip of its own: the Tooltips family\'s');
  assert.match(space, /statusToGo\.addEventListener\('click', \(\) => openPhaseSheetFrom\(phaseChip\)\);/);
  assert.match(space, /statusClose\.addEventListener\('click', \(\) => openPhaseSheetFrom\(phaseChip\)\);/, 'the closing block opens the sheet too: any part of the bar does');
  assert.match(space, /statusClose\.className = 'sdk-strip-chip sdk-strip-close';/, 'the closing block is a header chip, a button');
  assert.match(space, /statusToGo\.className = 'sdk-strip-chip sdk-strip-count';/, 'the days to go is a header chip, a button');
  // A region named Status; the chip's words in one polite status, written only when they change; the bar a group named
  // Journey, each band named by its name and dates, the pin by today's date.
  assert.match(space, /statusStrip\.setAttribute\('role', 'region'\);\nstatusStrip\.setAttribute\('aria-label', 'Status'\);/);
  assert.match(space, /statusSaid\.setAttribute\('role', 'status'\);/);
  assert.match(space, /statusSaid\.appendChild\(phaseChip\);\n/);
  assert.match(space, /statusStrip\.append\(statusSaid, statusTrack, statusClose, statusToGo, statusFacts, statusAttention\);/, 'the label, the track, the closing block, the days to go, the facts, then the count last');
  assert.match(space, /statusTrack\.setAttribute\('role', 'group'\);\nstatusTrack\.setAttribute\('aria-label', 'Journey'\);/);
  // The facts (host.facts, plan-space-story-strip.md step 5): a group of chips, not a live region, drawn again only when
  // the facts change, at most three, each a header chip opening the shared menu; they give way one by one from the end
  // while the journey bar has less than its room.
  assert.match(space, /statusFacts\.setAttribute\('role', 'group'\);/, 'the facts are a group of buttons');
  assert.ok(!/statusFacts\.setAttribute\('(aria-live|role)', '(polite|status|assertive)'\)/.test(space), 'not a live region');
  assert.match(space, /const MAX_FACT_CHIPS = 3;/, 'up to three chips');
  assert.match(space, /const shown = phaseChipWanted\(\) \? factsInOrder\(\)\.slice\(0, MAX_FACT_CHIPS\) : \[\];/, 'only where the strip shows, three at most');
  assert.match(space, /if \(key !== factsDrawn\) \{\n\s*factsDrawn = key;\n\s*statusFacts\.replaceChildren\(\.\.\.shown\.map\(factChip\)\);/, 'drawn again only when the facts change');
  assert.match(space, /b\.className = 'sdk-strip-chip sdk-strip-fact';/, 'a fact is a header chip');
  assert.match(space, /b\.addEventListener\('click', \(\) => openHostMenu\(b, \(\) => \(f\.weather \? weatherMenuItems\(\) : factMenuItems\(f\.module\)\)\)\);/, 'a chip opens the shared menu (the weather chip\'s own items, a module fact\'s its module\'s)');
  assert.match(space, /const JOURNEY_LEAST = 480;/, 'the day grid keeps 480px before a fact gives way');
  assert.match(space, /for \(let i = chips\.length - 1; i >= 0 && crowded\(\); i -= 1\) chips\[i\]\.hidden = true;/, 'the last chip gives way first, one by one');
  assert.match(space, /facts: factsHiddenInStrip\(\) \? factsInOrder\(\)/, 'where the chips are hidden (a phone too) the facts head the phase sheet');
  // The words are Phases.phaseTrack's (public/phases.js), under the phase states of a measure when there are some; the label is written
  // only when they change (the status is polite, and the presence poll runs this every few seconds).
  const chipUpdate = space.slice(space.indexOf('function updatePhaseChip('), space.indexOf('async function savePhases('));
  assert.match(chipUpdate, /const track = R\.phaseTrack\(bands, today, phaseStates \|\| \{ measure: phaseMeasure, phases: \[\] \}, phaseIcons, phaseRoleWords\(\)\);/, 'the label, the track and the closing block are the rule\'s words, under the measure\'s states');
  assert.ok(!/storyParts|storyWords|chipWords|measuredStory/.test(space), 'the story sentence is gone');
  assert.match(chipUpdate, /if \(phaseChip\.dataset\.said !== track\.said\) \{\n\s*phaseChip\.dataset\.said = track\.said;\n\s*writeLabel\(track\.label, track\.close\.pace\);/, 'the status changes only when the words change');
  assert.match(chipUpdate, /phaseChip\.querySelector\('\.sdk-strip-dot'\)\.style\.setProperty\('--tint', track\.label\.color\);/, 'the dot takes the tint of the phase the label names');
  // Shown only with phases, never for a guest, in an aside, or with home over the space; redrawn from the presence poll.
  assert.match(space, /const phaseChipWanted = \(\) => Boolean\(currentSpace\) && !inAside\(\) && !viewingHome && !guestToken && me\?\.role !== 'guest' && \(phasesWanted\(\) \|\| attentionSeen\);/, 'no strip with no phases (unless a count has arrived), for a guest, in an aside, or with home over the space');
  assert.match(space, /const phasesWanted = \(\) => templatePhases\.length > 0 && Boolean\(phaseRule\(\)\);/, 'phases wanted: the template has some and the rule is loaded');
  assert.ok(!/phaseChipWanted = [^\n]*(currentLayoutTab|workspaceShown)/.test(space), 'on every layout tab');
  assert.match(space, /updatePhaseChip\(\); \/\/ the space's dates ride on its presence record/, 'redrawn from the presence poll');
  // The bar: the day grid of journeyLayout (public/journey-layout.js, loaded before the page's script), laid out again
  // when its width changes; dated phases by their days, an open-ended one two weeks past today, the undated ones as stubs.
  assert.ok(html.indexOf('<script src="/journey-layout.js"></script>') > html.indexOf('<script src="/phases.js"></script>') && html.indexOf('<script src="/journey-layout.js"></script>') < html.indexOf('<script type="module" src="/space.js"></script>'), 'space.html loads the layout before the page');
  const layoutFn = space.slice(space.indexOf('function layoutJourney('), space.indexOf('if (typeof ResizeObserver === \'function\') new ResizeObserver(() => layoutJourney())'));
  assert.match(layoutFn, /const lay = L\.journeyLayout\(track\.segments, width, phone \? \{ min: 6, gapMin: 3 \} : \{\}\);/, 'the track is journeyLayout\'s, a least of 6px on a phone\'s line');
  // The bands are drawn once, for the strip and Home's space rows: journeyBands (public/journey-layout.js).
  assert.match(layoutFn, /statusTrack\.replaceChildren\(\.\.\.L\.journeyBands\(statusTrack\.ownerDocument, track\.segments, lay\)\);/, 'the strip draws its bands with journeyBands');
  const layoutSrc = fs.readFileSync(path.join(ROOT, 'public/journey-layout.js'), 'utf8');
  const track = layoutSrc.slice(layoutSrc.indexOf('function journeyBands('), layoutSrc.indexOf('return { journeyLayout, journeyBands };'));
  assert.ok(track.length > 0 && !/className = 'sdk-band'/.test(space), 'one drawing of the bands: journey-layout.js, not a copy in space.js');
  assert.match(track, /band\.dataset\.state = seg\.state;/, 'each segment carries its state');
  assert.match(track, /band\.style\.setProperty\('--tint', seg\.color\);/, 'and its phase\'s colour (Phases.colorOf) as --tint');
  assert.match(track, /if \(o\.focus\) \{\n\s*band\.dataset\.tip = seg\.tip;\n\s*band\.setAttribute\('aria-label', seg\.tip\);\n\s*band\.tabIndex = 0;/, 'each segment is named and reached by the keyboard (the strip\'s; a space row\'s thin track is not a stop)');
  assert.match(track, /name\.className = 'sdk-band-name';/, 'a segment\'s name');
  assert.match(track, /dates\.className = 'sdk-band-dates';/, 'and, when they fit, its dates under it');
  assert.match(track, /icon\.className = `fa-solid fa-\$\{seg\.icon\} sdk-band-icon`;/, 'a phase\'s icon, when the template gives one, before its name');
  assert.ok(!/sdk-today|sdk-tick|sdk-band-now|sdk-band-box/.test(space + sys), 'no pin, ticks or "Now" word: the track\'s words are the segment\'s own');
  assert.match(space, /if \(typeof ResizeObserver === 'function'\) new ResizeObserver\(\(\) => layoutJourney\(\)\)\.observe\(statusTrack\);/, 'laid out again as its width changes');
  assert.match(space, /const togo = R\.countdown\(bands, today\);\n\s*const sayTogo = togo && !\(track\.next && track\.next\.main && togo\.days > 0\);\n\s*const doc = statusToGo\.ownerDocument;\n\s*statusToGo\.hidden = !sayTogo;/, 'the days to go, gone when there are none or when the closing block already says the main phase is next');
  // placeSubnav() places it: the registry's tool wider than a phone, out of the registry and into the header on a phone.
  const placeSub = space.slice(space.indexOf('function placeSubnav()'), space.indexOf('\nplaceSubnav();'));
  assert.match(placeSub, /placeStatusStrip\(tabs\);/);
  assert.ok(placeSub.indexOf('placeStatusStrip(tabs)') < placeSub.indexOf('if (popped)'), 'popped out too: the strip follows the header');
  const place = space.slice(space.indexOf('placeStatusStrip = (tabs) => {'), space.indexOf('placeStatusStrip(phoneWidth());'));
  assert.match(place, /if \(nav\.get\('phase-chip'\)\) nav\.unregister\('phase-chip'\);/);
  assert.match(place, /topbarEl\.insertBefore\(statusStrip, before\)/);
  assert.match(place, /nav\.register\(STATUS_STRIP_TOOL\);/);
  // The stylesheets: the heights (tokens), the row on every layout tab, the 57px grid wider than a phone, the 28px line.
  assert.match(css, /\n\s*--status-strip-h: 57px;\n\s*--status-strip-slim-h: 28px;/, 'the tokens: 57px with the day grid wider than a phone, a slim line on a phone');
  assert.match(look, /\.sdk-strip \{\n\s*position: relative;\n\s*display: flex;\n\s*flex-wrap: nowrap;[^}]*height: calc\(var\(--status-strip-h\) - 1px\);[^}]*overflow: hidden;/, 'one line, the row\'s rule and the 56px grid');
  assert.match(css, /body\.in-space \.subnav:has\(> \.nav-left > \.sdk-strip:not\(\[hidden\]\)\) \{\n\s*box-sizing: border-box;\n\s*height: var\(--status-strip-h\);/, 'the row is the strip\'s height');
  assert.match(look, /\.sdk-journey \{[^}]*flex: 1 1 360px;[^}]*min-width: 48px;[^}]*height: calc\(var\(--status-strip-h\) - 1px\);/, 'the bar asks for 360px, shrinks to 48px, and is the grid\'s height');
  assert.match(look, /--jr-seg-h: 40px;/, 'a segment is 40px');
  assert.match(look, /--jr-seg-top: 8px;/, 'centred in the 56px grid');
  assert.match(look, /@media \(max-width: 640px\) \{\n\s*\.sdk-strip \{ height: var\(--status-strip-slim-h\);/, 'on a phone the slim line');
  assert.match(look, /\.sdk-strip \.sdk-journey \{ position: absolute;[^}]*left: 0; right: 0; bottom: var\(--jr-line-foot\);[^}]*height: var\(--jr-line\);/, 'on a phone a 2px line along the foot');
  assert.match(look, /--jr-line: 2px;/);
  assert.match(look, /\.sdk-strip \.sdk-journey > \.sdk-gap \{ display: none; \}/, 'on a phone no gap slice');
  assert.match(look, /\.sdk-strip \.sdk-band > :not\(\.sdk-band-progress, \.sdk-band-work\) \{ display: none; \}/, 'on a phone no names or dates, only the dot at today and the work\'s fill (phase pace, #1633)');
  assert.match(look, /\.sdk-strip :is\(\.sdk-strip-count, \.sdk-strip-facts\) \{ display: none; \}/, 'on a phone no days to go and no facts');
  // The facts give way first, at 760px (FACT_CHIPS_HIDDEN_AT); the sentence's later clauses whole, the first cut last.
  assert.match(look, /\.sdk-strip-facts \{ display: flex; flex: none;/, 'the facts give way whole rather than squeeze');
  assert.match(look, /\.sdk-strip-chip \{[^}]*height: var\(--jr-chip-h\);[^}]*border: 1px solid transparent;[^}]*background: color-mix\(in srgb, var\(--text-bar\) var\(--jr-fact\), transparent\);/, 'a chip is a neutral fill, no edge');
  assert.match(look, /--jr-chip-h: 30px;/, 'every header chip is 30px');
  assert.match(look, /\.sdk-strip-fact > \.sdk-strip-fact-fill \{[^}]*width: var\(--p, 0%\);[^}]*background: color-mix\(in srgb, var\(--accent-fill\) 22%, transparent\);/, 'progress is a fill of the accent');
  assert.match(look, /\.sdk-strip-sentence \{ min-width: 0; overflow: hidden; text-overflow: ellipsis; \}/, 'the phase\'s name is cut with an ellipsis');
  assert.match(look, /\.sdk-strip-phase, \.sdk-strip-close \{ flex-direction: column;[^}]*height: var\(--jr-seg-h\);[^}]*background: none; \}/, 'the label and closing blocks are two lines in one button, no fill at rest');
  assert.match(look, /\.sdk-band-dates \{[^}]*color: var\(--jr-muted\);[^}]*font-size: var\(--text-12\);/, 'the dates are muted, on the type scale');
  assert.match(look, /\.sdk-band\[data-state="current"\] > \.sdk-band-progress \{ background: color-mix\(in srgb, var\(--jr-own\) var\(--jr-done\), transparent\); \}/, 'the one we are in is filled with its tint as far as today');
  assert.match(look, /\.sdk-band-progress::after \{[^}]*width: var\(--jr-line\);/, 'and the thin line at today is the fill\'s edge: 2px, no number');
  // The phases' colours are fills (Thomas, 2026-10-14: "no colored borders"): past 12%, ahead 22%, the current band the
  // same tint stronger with its name in bold; the dot a fill of the tint; nothing coloured on an edge.
  assert.match(look, /\.sdk-band \{[^}]*border: 1px solid var\(--edge-hairline\);[^}]*border-radius: var\(--radius-medium\);[^}]*background: color-mix\(in srgb, var\(--tint, var\(--accent-fill\)\) var\(--jr-ahead\), transparent\);/, 'a band ahead of today: a soft wash of its tint, in the neutral hairline');
  assert.match(look, /\.sdk-band\[data-state="past"\] \{ background: color-mix\(in srgb, var\(--tint, var\(--accent-fill\)\) var\(--jr-past\), transparent\); \}/, 'past bands paler');
  assert.match(look, /\.sdk-band\[data-state="current"\] \{ background: color-mix\(in srgb, var\(--jr-own\) var\(--jr-current\), transparent\); color: var\(--text-bar\); font-weight: var\(--weight-strong\); \}/, 'today\'s band a stronger mix of its own colour, not the theme highlight');
  assert.match(look, /--jr-own: oklch\(from var\(--tint, var\(--accent-fill\)\) clamp\(0\.45, l, 0\.78\) c h\);/, 'its own hue, held between two lightnesses so the words read');
  assert.match(look, /--jr-past: 12%;\n\s*--jr-ahead: 22%;/);
  assert.match(look, /\.sdk-strip-dot \{[^}]*background: var\(--tint, var\(--accent-fill\)\);/, 'the chip\'s dot in the tint');
  for (const m of (look + stripCssOf(css)).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const borders = m[2].split(';').map((d) => d.trim()).filter((d) => /^border(-top|-right|-bottom|-left)?(-color)?\s*:/.test(d));
    for (const d of borders) assert.ok(!/--tint|--accent|currentColor/.test(d), `${m[1].trim()}: a coloured border (${d})`);
  }
  assert.deepEqual(Phases.timelineOf(TRAVEL, {}, { created: CREATED }).map((b, i) => b.color === Phases.colorOf({}, i)), [true, true, true, true, true, true], 'every band\'s colour is its place\'s default (Phases.colorOf) while the phase has none');
  assert.ok(!/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(stripCssOf(css) + look), 'theme tokens only in the strip');
  assert.match(css, /body\.in-space\.in-aside \.subnav \{\n\s*display: none;/, 'no strip row in an aside');
});

test('the track\'s layout: one journeyLayout, word for word the Proposed page\'s, a segment as wide as its days but never under its least, what fits said', () => {
  const region = (text) => { const a = text.indexOf('// journey-layout:start'); const b = text.indexOf('// journey-layout:end'); assert.ok(a >= 0 && b > a, 'the markers'); return text.slice(text.indexOf('\n', a) + 1, b).trimEnd(); };
  const product = fs.readFileSync(path.join(ROOT, 'public/journey-layout.js'), 'utf8');
  const proposed = fs.readFileSync(path.join(ROOT, 'public/design-system/legacy/system-v1/proposed-journey.js'), 'utf8');
  assert.equal(region(product), region(proposed), 'public/journey-layout.js and proposed-journey.js hold the same journeyLayout');
  const { journeyLayout: L } = createRequire(import.meta.url)('../public/journey-layout.js');
  const seg = (days, names, dates, extra) => ({ kind: 'phase', days, names, dates, progress: null, state: 'ahead', ...extra });
  // Three phases of 10, 20 and 10 days in 800px: shares of the width by days (the least is met), 2px between.
  let r = L([seg(10, ['A'], ['Oct 1 to 10']), seg(20, ['B'], ['Oct 11 to 30']), seg(10, ['C'], ['Oct 31 to Nov 9'])], 800);
  assert.deepEqual(r.segments.map((g) => Math.round(g.x + g.w + 1)), [200, 600, 800], 'each slot is its days\' share of the width');
  assert.ok(r.segments.every((g, k) => g.label.mode === 'full' && g.label.dates), 'wide segments say their name and dates');
  // A one-day phase between long ones keeps its least width, and the long ones give it up.
  r = L([seg(60, ['Planning'], ['Sep 1 to Oct 29']), seg(1, ['Go'], ['Oct 30']), seg(60, ['Trip'], ['Oct 31 to Dec 29'])], 600);
  assert.ok(r.segments[1].w + 2 >= 52, 'the one-day phase keeps at least 52px');
  assert.ok(Math.abs(r.segments.reduce((a, g) => a + g.w + 2, 0) - 600) < 0.01, 'the slots fill the track');
  assert.ok(Math.abs(r.segments[0].w - r.segments[2].w) < 0.01, 'the equal long phases stay equal');
  // Twelve phases in 700px: each keeps its least where the least widths fit, and says its name; none is wider than its days warrant plus the rest.
  const twelve = Array.from({ length: 12 }, (_, i) => seg(5, [`Phase ${i + 1}`], ['Oct 1 to 5']));
  r = L(twelve, 700);
  assert.ok(r.segments.every((g) => g.w + 2 >= 52 && g.label.mode !== 'full'), 'twelve phases: the least width each, the name without its dates');
  r = L(twelve, 300);
  assert.ok(Math.abs(r.segments.reduce((a, g) => a + g.w + 2, 0) - 300) < 0.01 || r.segments.every((g) => g.w === 2), 'when even the least widths do not fit, each takes its share of the whole');
  // No dates keeps its least; a gap is a thin slice; text modes by room (the longest that fits, then the name, then nothing).
  r = L([seg(30, ['Plan'], ['Sep 1 to 30']), { kind: 'off', days: 0, names: ['Buffer'], dates: ['No dates'], progress: null, state: 'ahead' }, { kind: 'gap', days: 2, names: [], dates: [], progress: null, state: 'ahead' }, seg(30, ['Trip'], ['Oct 1 to 30'])], 500);
  assert.ok(r.segments[1].w + 2 >= 52 && r.segments[2].w + 2 >= 8 && r.segments[2].w + 2 < 40, 'an undated phase keeps its least; a gap of two days is thin');
  assert.equal(r.segments[2].label.mode, 'none', 'a gap says nothing');
  r = L([seg(3, ['Growing, now', 'Growing'], ['Nov 4 to Jan 28 · day 31 of 86', 'Nov 4 to Jan 28'])], 100);
  assert.deepEqual([r.segments[0].label.mode, r.segments[0].label.name], ['name', 'Growing'], 'narrower: the shorter name, no dates');
  r = L([seg(3, ['Growing, now', 'Growing'], ['Nov 4 to Jan 28 · day 31 of 86', 'Nov 4 to Jan 28'])], 200);
  assert.deepEqual([r.segments[0].label.mode, r.segments[0].label.dates], ['full', 'Nov 4 to Jan 28'], 'width for the name and the shorter dates');
  r = L([seg(3, ['Growing, now', 'Growing'], ['Nov 4 to Jan 28 · day 31 of 86', 'Nov 4 to Jan 28'])], 20);
  assert.equal(r.segments[0].label.mode, 'none', 'no width: the fill alone');
  // Today: how far into its segment, by its progress; the current one is filled to it.
  r = L([seg(10, ['A'], ['x'], { state: 'past' }), seg(10, ['B'], ['y'], { state: 'current', progress: 0.25 })], 400);
  assert.equal(r.segments[0].fill, null, 'no fill where today is not');
  assert.ok(Math.abs(r.segments[1].fill - 0.25 * r.segments[1].w) < 0.001, 'a quarter into the segment');
  assert.deepEqual(L([], 300).segments, []);
});

test('the sheet\'s bar: each band\'s share is its days, an open-ended one runs past today, an undated one has none, the today line in its band', () => {
  const today = '2026-10-02';
  const bands = Phases.timelineOf(TRAVEL, { booking: { start: '2026-09-10' }, trip: { start: '2026-10-01', end: '2026-10-01' }, 'post-trip': { start: '2026-10-02' } }, { today, created: CREATED });
  const shares = bandShares(bands, { today, rule: Phases });
  assert.deepEqual(shares.map((s) => [s.id, s.days, s.grow]), [['planning', 9, 9], ['booking', 21, 21], ['buffer', 0, 0], ['pre-trip', 0, 0], ['trip', 1, 1], ['post-trip', 15, 15]], 'Post-trip, open-ended from today, runs two weeks past it');
  assert.equal(todayPercent(bands[5], shares[5].days, today, { rule: Phases }), (0.5 / 15) * 100, 'today is Post-trip\'s first day');
  assert.equal(todayPercent(bands[1], shares[1].days, today, { rule: Phases }), null, 'not in Booking');
  assert.equal(todayPercent(bands[2], 0, today, { rule: Phases }), null, 'never in an undated band');
  assert.equal(todayPercent(bands[1], shares[1].days, '2026-09-20', { rule: Phases }), 50, 'the middle of Booking');
  assert.deepEqual(bandShares([], { today, rule: Phases }), []);
});

test('the sheet\'s rows: one per phase in order, dates, length, what may be edited or skipped, the pickers\' bounds', () => {
  const today = '2026-09-12';
  const of = (dates) => rowsOf(Phases.timelineOf(TRAVEL, dates, { today, created: CREATED }), { rule: Phases });
  const full = of({ booking: { start: '2026-09-10' }, trip: { start: '2026-10-01', end: '2026-10-07' }, 'post-trip': { start: '2026-10-08' } });
  assert.deepEqual(full.map((r) => [r.id, r.dated, r.start, r.end, r.days, r.open, r.current, r.main]), [
    ['planning', true, '2026-09-01', '2026-09-09', 9, false, false, false],
    ['booking', true, '2026-09-10', '2026-09-30', 21, false, true, false],
    ['buffer', false, null, null, null, false, false, false],
    ['pre-trip', false, null, null, null, false, false, false],
    ['trip', true, '2026-10-01', '2026-10-07', 7, false, false, true],
    ['post-trip', true, '2026-10-08', null, null, true, false, false],
  ]);
  assert.deepEqual(full.map((r) => [r.endEditable, r.canSkip]), [[true, false], [true, true], [false, true], [false, true], [true, true], [true, true]], 'every dated phase takes an end, the last one too; every phase but the first can be skipped, dated or not');
  // A skipped phase: its own row state (not scheduled is another), no Skip left, Unskip in its place (the sheet draws it).
  const skipRows = of({ booking: { start: '2026-09-10' }, buffer: { skipped: true }, trip: { start: '2026-10-01', end: '2026-10-07' } });
  assert.deepEqual(skipRows.map((r) => [r.id, r.dated, r.skipped, r.canSkip]), [['planning', true, false, false], ['booking', true, false, true], ['buffer', false, true, false], ['pre-trip', false, false, true], ['trip', true, false, true], ['post-trip', false, false, true]], 'skipped is not "not scheduled": it has no Skip, the others undated have one');
  assert.deepEqual([full[1].minStart, full[1].maxStart, full[1].minEnd], ['2026-09-02', '2026-09-30', '2026-09-10'], 'Booking: after Planning\'s first day, not after its own end; its end not before its start');
  assert.deepEqual([full[0].minStart, full[4].minStart, full[5].maxStart], [null, '2026-09-11', null], 'the first start is free; Trip starts after Booking\'s first day (the skipped phases between do not count); an open end has no bound');
  // Nothing dated: the first phase from the created day, open-ended, its end editable; the rest undated.
  const none = of({});
  assert.deepEqual(none.map((r) => [r.dated, r.open, r.endEditable]), [[true, true, true], [false, false, false], [false, false, false], [false, false, false], [false, false, false], [false, false, false]]);
  // The main phase last in order keeps its end editable.
  const mainLast = rowsOf(Phases.timelineOf([{ id: 'plan', label: 'Plan' }, { id: 'go', label: 'Go', main: true }], { go: { start: '2026-10-01' } }, { today, created: CREATED }), { rule: Phases });
  assert.deepEqual(mainLast.map((r) => [r.id, r.endEditable, r.open]), [['plan', true, false], ['go', true, true]]);
  assert.deepEqual(rowsOf([], { rule: Phases }), []);
  assert.equal(plainDays('Booking must start after Planning starts, 2026-09-01.', (d) => `<${d}>`), 'Booking must start after Planning starts, <2026-09-01>.');
});

test('the sheet: one row per phase with native date inputs, Skip and Add dates, the first step, the rule\'s three edits, Escape and the opener', () => {
  const sheet = fs.readFileSync(path.join(ROOT, 'public/phase-sheet.js'), 'utf8');
  assert.match(sheet, /R\.setPhaseDate\(list, draft, id, edge, day, \{ created \}\)/, 'every date edit goes through the rule');
  assert.match(sheet, /R\.skipPhase\(list, draft, id, \{ created \}\)/);
  assert.match(sheet, /R\.addDatesFor\(list, draft, id, \{ created, today \}\)/);
  assert.match(sheet, /<input type="date" class="phase-date" data-edge="start">/);
  assert.match(sheet, /<input type="date" class="phase-date" data-edge="end">/);
  assert.match(sheet, /class="btn btn-small phase-skip">Skip</);
  assert.match(sheet, /class="btn btn-small phase-skip" data-in="off">Skip</, 'Skip beside Add dates on a row not scheduled');
  assert.match(sheet, /class="btn btn-small phase-unskip">Unskip</);
  assert.match(sheet, /R\.unskipPhase\(list, draft, id\)/);
  assert.match(sheet, /Add dates</);
  assert.match(sheet, /Not scheduled/);
  assert.match(sheet, /r\.skipped \? 'Skipped' : 'Not scheduled'/, 'a skipped row reads Skipped, for a reader too');
  assert.match(sheet, /band\.hidden = Boolean\(b\.skipped\);/, 'a skipped phase is not drawn in the bar');
  assert.match(sheet, /Start the first phase on/);
  assert.match(sheet, /role="status" aria-live="polite"/, 'a refusal is read out');
  assert.match(sheet, /if \(j >= 0 && !before\[j\]\.dated\) focusNext = after\[j\]\.id;/, 'an end that dates the next phase puts the keyboard on its end');
  assert.match(sheet, /start\.disabled = !canEdit \|\| !r\.dated;/, 'read-only: the same rows, disabled');
  assert.match(sheet, /if \(!typing && v === '' && input\.dataset\.edge === 'end' && current\(\) !== ''\) commit\(input\.dataset\.id, 'end', ''\);/, 'an emptied end is given up, on leaving or Enter');
  assert.match(sheet, /end\.disabled = !canEdit \|\| !r\.endEditable;/);
  assert.match(sheet, /\? `\$\{me\.label\} runs \$\{fmt\(me\.start\)\} to \$\{fmt\(me\.end\)\}\.`/, 'the last phase ended: "Post-trip runs Oct 20 to Oct 25."');
  assert.match(fs.readFileSync(path.join(ROOT, 'public/space-setup.js'), 'utf8'), /if \(!typing && v === '' && \(input\.dataset\.edge === 'end' \|\| state\.measure === 'parallel'\) && current\(\) !== ''\) phaseSet\(input\.dataset\.id, input\.dataset\.edge, ''\)/, 'Set up\'s rows give an end up the same way (and, side by side, a start too: each bar has its own dates)');
  assert.match(sheet, /if \(opener && typeof opener\.focus === 'function' && opener\.isConnected\) opener\.focus\(\);/, 'focus goes back to the chip');
  assert.ok(!/Set when \$\{/.test(sheet), 'no "Set when X starts" buttons');
  const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  const block = css.slice(css.indexOf('/* phase-sheet:start'), css.indexOf('/* phase-sheet:end */'));
  assert.ok(!/#[0-9a-f]{3,6}\b/i.test(block.replace(/rgba\(0, 0, 0, 0\.45\)/g, '')), 'tokens only (the shadow\'s black aside)');
  assert.match(block, /grid-template-areas: "name name" "start end" "days tools" "problem problem";/, 'on a phone the rows stack: the name, then start and end side by side');
  assert.match(block, /min-height: 44px;/);
});

// Set up (plan-one-bar.md, decision 5, step 4; plan-setup-panel.md, steps 1 to 6; public/space-setup.js): the tool in
// the bar (pressed while open), the tabs each role sees, the fragment that picks one, the address that opens it, the
// dirty dots, the one PATCH of what changed, the field a refusal is about, and the line said after Save.
const setupCopy = path.join(tmp, 'space-setup.mjs');
fs.mkdirSync(tmp, { recursive: true });
fs.copyFileSync(path.join(ROOT, 'public/space-setup.js'), setupCopy);
// Every file the panel imports from beside it (action-bar.js, phase-sheet.js, ai-sees.js...), and what those import, so a
// new import never breaks the copy.
{
  const copied = new Set();
  const copyImports = (file) => {
    for (const m of fs.readFileSync(path.join(ROOT, 'public', file), 'utf8').matchAll(/^import\s[^;]*?from\s+'\.\/([\w.-]+\.js)'/gm)) {
      if (copied.has(m[1])) continue;
      copied.add(m[1]);
      fs.copyFileSync(path.join(ROOT, 'public', m[1]), path.join(tmp, m[1]));
      copyImports(m[1]);
    }
  };
  copyImports('space-setup.js');
  assert.ok(['action-bar.js', 'phase-sheet.js', 'ai-sees.js'].every((f) => copied.has(f)), 'the panel\'s imports are copied with it');
}
const { setupTabs, pickTab, setupAddress, setupPatch, levelChanges, dirtyTabs, takeSaved, problemField, setupSaidWords, CONFIGURATION_LABEL, MODERATOR_FIELDS, tabOfField, moduleTab, moduleOfTab, OWN_TABS, YOU_TABS, tabsWhole, layoutRows, withLayoutShown, withLayoutMoved, movedWords, budgetEntryProblem, budgetWanted, BUDGET_NOT_A_NUMBER, callPatch, budgetTabOf, closedTabOf, saveCue, tabLabelOf, fixedRows, fixedSwitchReason, OWNER_TABS, MODERATOR_TABS, FIELD_TAB } = await import(pathToFileURL(setupCopy).href);
// The tab row's drawn pieces (the pin and the arrows; plan-settings-cleanup.md, decision 11), copied with the panel.
const tabRow = await import(pathToFileURL(path.join(tmp, 'tab-row.js')).href);
fs.rmSync(tmp, { recursive: true, force: true });

test('Set up: a right-zone tool after your picture, before the window controls, for owners, the admin and moderators; Save and Cancel are the panel\'s action bar, not the top bar\'s', () => {
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  // The left nav (plan-left-nav-layout.md, step 4): wider than a phone Set up is the nav's foot (syncSpaceNav takes it out
  // of the registry); on a phone it is still this registry tool, one element (#setup) in either place.
  assert.match(space, /const SETUP_TOOL = \{ id: 'setup', bar: 'primary', zone: 'right', group: 'space', groupOrder: 85, order: 1, place: 'end', [^\n]*element: setupTool, visible: setupShown \};\nnav\.register\(SETUP_TOOL\);/, 'wider than a phone in the last run, first of the window controls\' group (Thomas, 2026-10-13: "Settings should go right before the window controls"); on a phone still before the bell (90) and the you group (999)');
  assert.ok(!/id: 'setup-done'|id: 'setup-cancel'/.test(space), 'Done and Cancel left the top bar: the panel\'s action bar has Save and Cancel (Thomas, 2026-10-13)');
  assert.match(space, /const canSetUp = \(\) => Boolean\(currentSpace\) && !inAside\(\) && !viewingHome && !guestToken && Boolean\(me\) && me\.role !== 'guest' && \(hasOwnerRights\(me\) \|\| isModeratorHere\(\)\)/, 'owners, the admin and this space\'s moderators; never a guest, an aside or home over the space');
  assert.match(space, /const setupShown = \(\) => canSetUp\(\);/, 'the tool stays while the panel is open; a member has no Set up (the Layout button is theirs)');
  assert.ok(!/canOpenSetup|canShowTab/.test(space), 'no Set up for a person who may not set up');
  assert.match(space, /settingUp = true;\n\s*document\.body\.classList\.add\('setting-up'\);[\s\S]{0,200}?paintSetupTool\(\); \/\/ pressed/, 'and shows pressed');
  assert.match(space, /settingUp = false;\n\s*document\.body\.classList\.remove\('setting-up'\);\n\s*paintSetupTool\(\); \/\/ no longer pressed/, 'not pressed once it closes');
  assert.match(space, /setupTool\.classList\.toggle\('on', settingUp\);\n\s*setupTool\.setAttribute\('aria-pressed', String\(settingUp\)\);/, 'pressed is drawn on the one element, in the bar or the nav');
  assert.match(space, /function enterSetup\(\{ tab = location\.hash \} = \{\}\) \{/, 'the address fragment picks the tab, unless an address opening Set up asked for one');
  assert.match(space, /    tab,\n\s*nameInput: setupNameInput,/);
  assert.match(space, /onTab: setupTabInAddress,/, 'and follows it while open');
  assert.match(space, /document\.body\.classList\.add\('setting-up'\)/, 'the mode is body.setting-up');
  assert.match(space, /placeSetupName\(\); \/\/ while setting up, the current segment is the name's input/, 'the breadcrumb carries the input after every draw');
  const html = fs.readFileSync(path.join(ROOT, 'public/space.html'), 'utf8');
  // Step 6: the card's two links are one Set up link to /?setup=<id>, for whoever may set up (owners, the admin, moderators).
  assert.ok(!/data-edit/.test(html) && !/data-edit/.test(space), 'the card has no Set up button (Thomas, 2026-10-14); Set up is the top bar tool inside the space, or /?setup=<id>');
  assert.ok(!/data-module-settings|title="Full settings"/.test(html), 'the moderators\' sliders link and Full settings are gone');
  assert.ok(!/module-settings\?space=|`\/spaces\/\$\{/.test(space), 'space.js links to neither old page');
  // The settings place (plan-settings-cleanup.md, steps 1 and 2): Basics | People | Phases | Layout | Tags | AI under the space's
  // name, then a place per module (module-<id>, added as the server says which modules have settings here), then You; each
  // own id is kept (details is Basics, members is People) so addresses and links still land.
  assert.deepEqual([...OWN_TABS], ['details', 'members', 'phases', 'layout', 'tags', 'ai'], 'the space\'s own sections');
  assert.deepEqual([...YOU_TABS], ['you-tabs', 'you-call', 'you-profile'], 'the You group');
  assert.deepEqual([...OWNER_TABS], [...OWN_TABS, ...YOU_TABS], 'the order');
  assert.deepEqual([...MODERATOR_TABS], ['phases', 'layout', 'tags', ...YOU_TABS], 'a moderator: Phases, Layout, Tags and You (and the module places)');
  assert.deepEqual(setupTabs({ owner: true }), [...OWN_TABS, ...YOU_TABS], 'an owner and the admin: every section');
  assert.deepEqual(setupTabs({ owner: true, moderator: true }), setupTabs({ owner: true }), 'an owner who is also ticked moderator sees everything');
  assert.deepEqual(setupTabs({ moderator: true }), ['phases', 'layout', 'tags', ...YOU_TABS], 'what the server lets a moderator PATCH (phases, tabs, closed, budget, the call), the tags; the module settings are the module places');
  assert.deepEqual(setupTabs({ owner: true, phases: false }), [...OWN_TABS, ...YOU_TABS], 'no phases in the template: Phases stays, for the space to add its own (plan-space-phases.md, step 4)');
  assert.deepEqual(setupTabs({ moderator: true, phases: false }), ['phases', 'layout', 'tags', ...YOU_TABS]);
  assert.deepEqual(setupTabs({ owner: true, ownTabs: false }), [...OWN_TABS, ...YOU_TABS], 'no Manage tabs sheet: Tabs stays, for Remember the last tab I used (decision 13)');
  assert.deepEqual(setupTabs({}), [], 'a member (and a guest) has no panel');
  assert.deepEqual(setupTabs({ owner: true, show: true }), setupTabs({ owner: true }), 'no section of personal controls (the old `show`): it is the Layout menu now');
  for (const t of [...OWNER_TABS]) assert.ok(!['show', 'space', 'settings', 'call', 'modules'].includes(t), `no old tab id: ${t}`);
  assert.deepEqual(setupTabs({ owner: true }).map((t) => tabLabelOf(t)), ['Basics', 'People', 'Phases', 'Layout', 'Tags', 'AI', 'Tabs', 'Call', 'Profile'], 'the labels: no "Your" in the You group\'s titles (decision 14)');
  assert.equal(moduleTab('schedule'), 'module-schedule', 'a module\'s place');
  assert.equal(moduleOfTab('module-schedule'), 'schedule');
  assert.equal(moduleOfTab('modules'), null);
  assert.equal(moduleOfTab('details'), null);
  assert.equal(tabOfField('aiOff'), 'ai');
  assert.equal(tabOfField('aiSees'), 'ai');
  assert.equal(tabOfField('module:todo'), 'module-todo', 'a module\'s settings live in its place');
  assert.equal(tabOfField('person:calendar'), 'module-calendar', 'so do the person\'s own (Just for you)');
  assert.equal(tabOfField('fixed:todo:inCalendar'), 'module-todo', 'and a Fixed Workspace\'s switches');
  assert.equal(tabOfField('opensWith'), null, 'Opens with is not a field of Set up any more');
  assert.equal(tabOfField('defaultLayout'), null, 'what opens first is not a field (decision 12)');
  assert.equal(tabOfField('tabs'), 'layout');
  assert.equal(tabOfField('phases'), 'phases');
  // The name test (decision 1): a field that names a module lives in that module's place.
  for (const f of ['call', 'profile']) assert.equal(tabOfField(f), 'module-conference', `${f} is under Conference`);
  assert.equal(tabOfField('budget'), 'module-budget', 'the budget under Budget');
  assert.equal(tabOfField('budget', null, { budget: 'module-travel' }), 'module-travel', 'or under the module that reads it, as the panel found');
  assert.equal(tabOfField('publishCalendar'), 'module-calendar', 'the published calendar under Calendar');
  assert.equal(tabOfField('publishCalendar', null, { budget: 'module-travel' }), 'module-calendar', 'a home is per field');
  for (const f of ['name', 'description', 'welcomeNote', 'welcomeShow', 'welcomeEvery', 'template', 'link', 'linkIcon', 'image', 'imageRemoved']) assert.equal(tabOfField(f), 'details', `${f} is in Basics`);
  for (const f of ['members', 'allowGuests', 'entry', 'requestAccess', 'guestsSeeHidden', 'closed']) assert.equal(tabOfField(f, setupTabs({ owner: true })), 'members', `${f} is in People`);
  assert.equal(tabOfField('closed', setupTabs({ moderator: true })), 'layout', 'a moderator closes the space in Layout (no People)');
  assert.equal(closedTabOf(['phases', 'layout', 'tags']), 'layout');
  // The colour (plan-left-nav-cards.md, step 4): one of the eight, or null for the default; an owner's on Basics, a moderator's on Layout.
  assert.deepEqual(setupPatch({ tone: '#00796b' }, { tone: '#ffff00' }), { tone: '#ffff00' }, 'a new colour goes as `tone`');
  assert.deepEqual(setupPatch({ tone: '#00796b' }, { tone: '#00796b' }), {}, 'the same colour is no change (the default shows chosen and is not stored)');
  assert.deepEqual(setupPatch({ tone: '#00796b' }, { tone: null }), { tone: null }, 'Use the default clears it');
  for (const bad of ['teal', '', '#fff', '#00796b80', 'red;}', 7]) assert.deepEqual(setupPatch({ tone: '#00796b' }, { tone: bad }), {}, 'anything that is not #rrggbb is never sent');
  assert.equal(tabOfField('tone', setupTabs({ owner: true })), 'details', 'an owner picks it in Basics');
  assert.equal(tabOfField('tone', setupTabs({ moderator: true })), 'layout', 'a moderator, who has no Basics, in Layout');
  assert.deepEqual([...MODERATOR_FIELDS], ['phases', 'phaseSet', 'phasesOff', 'tabs', 'budget', 'closed', 'tone', 'agentsOff'], 'the server\'s MODERATOR_SPACE_FIELDS');
  assert.deepEqual(setupPatch({ agentsOff: false }, { agentsOff: true }), { agentsOff: true }, 'Let agents work here, off, is sent');
  assert.deepEqual(setupPatch({}, { agentsOff: false }), {}, 'and is not when it was never off');
  assert.equal(tabOfField('agentsOff', setupTabs({ owner: true })), 'members', 'an owner has it on People, by who works here');
  assert.equal(tabOfField('agentsOff', setupTabs({ moderator: true })), 'layout', 'a moderator, who has no People, in Layout');
  const reachable = (tabs) => (t) => tabs.includes(t) || Boolean(moduleOfTab(t));
  for (const f of MODERATOR_FIELDS) assert.ok(reachable(setupTabs({ moderator: true }))(tabOfField(f, setupTabs({ moderator: true }))), `a moderator's field ${f} is in a section they have, or a module's place`);
  for (const f of Object.keys(FIELD_TAB)) assert.ok(reachable(setupTabs({ owner: true }))(tabOfField(f, setupTabs({ owner: true }))), `every field (${f}) is in a section an owner has, or a module's place`);
  assert.equal(saveCue, undefined, 'no save cue: the bar is it');
  const owner = setupTabs({ owner: true });
  assert.equal(pickTab(owner, '#members'), 'members', 'the fragment picks the section (the server\'s #members links land on People)');
  for (const t of owner) assert.equal(pickTab(owner, `#${t}`), t, `#${t} opens ${t}`);
  assert.equal(pickTab(owner, '#modules'), 'details', 'no All modules: #modules is the Modules group\'s first place, which the panel opens once it is made (pickTab answers the first meanwhile)');
  assert.equal(pickTab([...owner, 'module-polls'], '#module-polls'), 'module-polls', 'a module\'s place, once it is in the list');
  assert.equal(pickTab(owner, '#show'), 'details', 'the old #show is no section: the first, no alias');
  assert.equal(pickTab(owner, '#space'), 'details', 'nor the old #space');
  assert.equal(pickTab(owner, '#call'), 'details', 'nor the old #call: the call is in Conference\'s place');
  assert.equal(pickTab(setupTabs({ moderator: true }), '#ai'), 'phases', 'a section left out: the first');
  assert.equal(pickTab(owner, '#join=abcd'), 'details', 'an unknown fragment: the first, never an error');
  assert.equal(pickTab(owner, ''), 'details');
  assert.equal(pickTab(setupTabs({ moderator: true }), '#members'), 'phases', 'a section the person may not see: their first');
  assert.equal(pickTab(setupTabs({ moderator: true }), '#layout'), 'layout');
  assert.match(space, /const SETUP_TAB_HASH = \/\^#\(details\|members\|phases\|layout\|tags\|ai\|modules\|module-\[a-z0-9_-\]\+\|you-\(\?:tabs\|call\|profile\)\)\$\/i;/, 'the address follows the sections and no other');
  // Opening by address (step 6): /?setup=<id>#<section>.
  assert.deepEqual(setupAddress('?setup=abcd1234', '#members'), { id: 'abcd1234', tab: 'members' });
  assert.deepEqual(setupAddress('?setup=hall', ''), { id: 'hall', tab: '' });
  assert.deepEqual(setupAddress('?from=space&setup=abcd1234', '#nonsense'), { id: 'abcd1234', tab: 'nonsense' }, 'an unknown fragment is pickTab\'s to fall back from');
  assert.equal(setupAddress('', '#members'), null, 'no ?setup: nothing to open');
  assert.equal(setupAddress('?setup=', ''), null);
  assert.equal(setupAddress('?setup=../x', ''), null, 'only an id');
  assert.equal(pickTab(owner, `#${setupAddress('?setup=abcd1234', '#nonsense').tab}`), 'details', 'an unknown fragment: the first');
  const initFn = space.slice(space.indexOf('async function init() {'));
  assert.match(initFn, /const setupAsked = setupAddress\(location\.search, location\.hash\);[\s\S]*?if \(setupAsked\) \{\n\s*const rest = new URLSearchParams\(location\.search\);\n\s*rest\.delete\('setup'\);[^\n]*\n[^\n]*\n\s*entering = openSetupFor\(setupAsked\.id, setupAsked\.tab\);\n\s*} else if \(invited\) \{/, 'the address opens it once; a reload does not, and the remembered space is not entered instead');
  const openFor = space.slice(space.indexOf('async function openSetupFor('), space.indexOf('// After Save:'));
  assert.match(openFor, /await joinInvitedSpace\(id\);\n\s*if \(entered && currentSpace\?\.id === id && canSetUp\(\)\) enterSetup\(\{ tab: hash \}\);/, 'enters the space (not the call); the panel only for whoever may set up');
  assert.match(space, /else if \(action === 'setup'\) openSetupFor\(id, event\.detail\.tab \|\| ''\);/, 'Manage over a call asks the space page underneath');
  const adminJs = fs.readFileSync(path.join(ROOT, 'public/admin.js'), 'utf8');
  assert.match(adminJs, /const setupHref = \(id\) => `\/\?setup=\$\{encodeURIComponent\(id\)\}`;/);
  assert.match(adminJs, /row\.querySelector\('\[data-action="edit"\]'\)\.href = setupHref\(space\.id\);/, 'Manage\'s Edit link, for every space');
  assert.match(adminJs, /openSetup\(space\.id\); \/\/ into the new space with Set up open/, 'and its jump after making a space');
  assert.ok(!/`\/spaces\/\$\{/.test(adminJs), 'Manage no longer links to the old page');
  const setup = fs.readFileSync(path.join(ROOT, 'public/space-setup.js'), 'utf8');
  // An element the panel draws: in its markup, or by its switchRow and hintHtml helpers.
  const idRe = (id) => new RegExp(`id="${id}"|switchRow\\('${id}'|hintHtml\\([^\n]*, '${id}'`);
  // The settings place (public/settings-place.js): a vertical tab list in headed groups, one section shown, the dot and its
  // words for a reader, the selector on a phone; the panel builds on it and draws no tab row of its own.
  const place = fs.readFileSync(path.join(ROOT, 'public/settings-place.js'), 'utf8');
  assert.match(setup, /import \{ createSettingsPlace, moreHtml, segmentedHtml, pickSegment, writePreview \} from '\.\/settings-place\.js';/);
  assert.match(setup, /state\.place = createSettingsPlace\(\{\n\s*doc,\n\s*idPrefix: 'setup',\n\s*label: CONFIGURATION_LABEL,/, 'the panel is a settings place named Configuration');
  assert.match(setup, /\{ id: 'own', heading: space\.name \|\| spaceWord\(\), items: tabs\.filter\(\(id\) => OWN_TABS\.includes\(id\)\)\.map\(item\) \},\n\s*\{ id: 'modules', heading: modulesWord\(true\), items: \[\] \},\n\s*\{ id: 'you', heading: 'You', items: tabs\.filter\(\(id\) => YOU_TABS\.includes\(id\)\)\.map\(item\) \},/, 'the space\'s own sections under its name, then the Modules group (its places added as they are known), then You');
  assert.match(setup, /const section = state\.place\.add\('modules', \{ id: tab, label, title: label, icon, lede: moduleLede\(label\), html: `\$\{html\}\$\{placeSkeleton\(id\)\}` \}, \{ before \}\);/, 'a module\'s place is added to the Modules group by the settings place');
  assert.match(place, /function add\(groupId, item, \{ before = null \} = \{\}\) \{/, 'the settings place adds a section to a group later');
  assert.match(place, /for \(const g of list\.querySelectorAll\('\.sdk-place-group'\)\) g\.hidden = !\[\.\.\.g\.querySelectorAll\('\.sdk-place-item'\)\]\.some\(\(b\) => !b\.hidden\);/, 'and hides a group with no row shown');
  assert.ok(!/setup-tabs-more|fitTabs|tabOverflow|setup-tab-dot|setup-cue|saveCue/.test(setup), 'no tab row, no "...", no save cue');
  assert.match(place, /class="sdk-place-list" id="\$\{p\}-tabs" role="tablist" aria-orientation="vertical" aria-label="\$\{esc\(label\)\}"/);
  assert.match(place, /role="tab" class="sdk-place-item" id="\$\{p\}-tab-\$\{esc\(it\.id\)\}" data-tab="\$\{esc\(it\.id\)\}" aria-controls="\$\{p\}-content-\$\{esc\(it\.id\)\}"/);
  assert.match(place, /<section role="tabpanel" class="sdk-place-section" id="\$\{p\}-content-\$\{esc\(it\.id\)\}"/);
  assert.match(place, /<span class="sdk-place-dot" aria-hidden="true" hidden><\/span><span class="visually-hidden sdk-place-unsaved"><\/span>/);
  assert.match(place, /textContent = on \? ', unsaved changes' : '';/, 'the dot is said to a screen reader');
  assert.match(place, /ArrowDown: at \+ 1, ArrowRight: at \+ 1, ArrowUp: at - 1, ArrowLeft: at - 1, Home: 0, End: all\.length - 1/, 'the arrows move between sections');
  assert.match(place, /<select id="\$\{p\}-pick" class="sdk-place-select"><\/select>/, 'the selector a phone shows');
  assert.match(setup, /const TAB_HTML = \{ details: detailsTabHtml, members: membersTabHtml, phases: phasesTabHtml, layout: layoutTabHtml, tags: tagsSectionHtml, ai: aiTabHtml, 'you-tabs': youTabsHtml, 'you-call': youCallHtml, 'you-profile': youProfileHtml \};/, 'each section drawn by its own function');
  assert.ok(!/modulesTabHtml|id="setup-module-settings"|id="setup-fixed-modules"/.test(setup), 'the All modules section is gone, with its one box of module settings');
  assert.ok(!/mountShow|drawFixedModules|modulesTabView|NOTHING_TO_CONFIGURE|setup-show|There is nothing to configure/.test(setup), 'the old Modules tab (id show) and its Fixed Workspace view are gone');
  assert.equal(CONFIGURATION_LABEL, 'Configuration', 'one word for every space word (Trip, Campaign, Project) and an aside: no space word in it');
  assert.ok(!/configurationLabel|configLabel\(/.test(setup), 'no space-word label helper left');
  assert.match(setup, /<h2 id="space-setup-title">\$\{esc\(one \? tabLabel\(tabs\[0\]\) : CONFIGURATION_LABEL\)\}<\/h2>/, 'the panel\'s title is the button\'s name');
  assert.match(setup, /const tabLabel = \(id\) => tabLabelOf\(id\);/, 'section labels: tabLabelOf (a module\'s place is named as the server names the module)');
  assert.ok(!/setup-full|Full settings/.test(setup), 'the panel\'s Full settings link is gone (step 6)');
  assert.match(setup, /discardWords: 'Discard your changes\?',/, 'Escape and Cancel ask host.ui.editor\'s question');
  // Basics, People and Conference's place (with the call's Faces).
  for (const id of ['setup-picture-file', 'setup-name', 'setup-description', 'setup-welcome', 'setup-welcome-every', 'setup-profile', 'setup-link', 'setup-link-icon', 'setup-members', 'setup-make-invite', 'setup-guest-link-on', 'setup-guest-link-new', 'setup-guest-link-off', 'setup-guest-link-copy']) {
    assert.match(setup, idRe(id), `the panel has #${id}`);
  }
  // Remember the last tab I used: the shared switch (tab-row.js) draws #setup-remember-box and #setup-remember-last from its prefix.
  assert.match(setup, /rememberHtml\('setup-remember'\)/, 'the panel draws the shared switch');
  assert.match(fs.readFileSync(path.join(ROOT, 'public/tab-row.js'), 'utf8'), /id="\$\{prefix\}-box" hidden>[\s\S]*id="\$\{prefix\}-last"/, 'with a box and a switch named from the prefix');
  for (const id of ['setup-open', 'setup-entry-accounts', 'setup-allow-guests', 'setup-entry-guests', 'setup-publish-calendar']) assert.match(setup, new RegExp(`switchRow\\('${id}'`), `the panel has the switch #${id}`);
  // Delete is the bar's (plan-settings-cleanup.md, decision 2): no Delete section, no question of the panel's own.
  assert.match(setup, /const mayDelete = state\.owner;/, 'an owner\'s');
  assert.match(setup, /ids: \{ save: 'setup-save', cancel: 'setup-cancel-button', delete: 'setup-delete', deleteYes: 'setup-delete-yes', deleteKeep: 'setup-delete-keep' \}/);
  assert.match(setup, /deleteAsk: \(\) => `Delete \$\{state \? state\.space\.name : ''\}\? Its \$\{membersWord\(\)\} keep their accounts\.`/, 'Delete\'s question names the space');
  assert.ok(!/dangerSectionHtml|setup-delete-confirm|data-section="danger"|Happens at once; it does not wait for Save/.test(setup), 'no Delete section');
  // The module places (step 2): Conference's holds the call and an owner's Faces; the budget and the published calendar are
  // parked until the module they name is known, then moved into its place; every place has For everyone here, Just for you
  // and, for an owner, the link one level up.
  assert.match(setup, /return `\$\{callAsked\(\) \? callSectionHtml\(\) : ''\}\$\{state\.owner \? facesHtml\(\) : ''\}`;/, 'Conference: the call, then Faces (an owner\'s)');
  assert.match(setup, /if \(conferenceWanted\(\)\) modulePlace\('conference', 'Conference', 'video', conferenceHtml\(\)\);/, 'drawn with the panel');
  const parked = setup.slice(setup.indexOf('  function parkedHtml() {'), setup.indexOf('  // The You group'));
  assert.match(parked, /parts\.push\(budgetSectionHtml\(\)\);\n\s*if \(state\.owner\) \{\n\s*parts\.push\(`<div class="setup-module-field" data-section="calendar" hidden>\$\{switchRow\('setup-publish-calendar'/, 'the budget, and an owner\'s published calendar switch, parked');
  assert.match(setup, /if \(slot\) \{ slot\.appendChild\(section\); state\.homes\.budget = moduleTab\(id\); showGroup\(id, 'module-everyone'\); \}/, 'the budget moves into the place of the module that reads it');
  assert.match(setup, /state\.homes\.publishCalendar = moduleTab\(m\.id\);/, 'the calendar switch into the module that carries it');
  for (const re of [/groupHtml\('module-everyone', 'For everyone here'/, /groupHtml\('module-you', 'Just for you'/, /groupHtml\('module-up', `For the whole \$\{esc\(word\('environment'\)\)\}`/]) assert.match(setup, re, `a module place has ${re}`);
  assert.match(setup, /deps\.renderModuleSettings\(box, \{ scope, space: space\.id, draft: true, heading: false, modules: \[m\], onChange: \(\) => refresh\(\) \}\)/, 'each module\'s settings drawn in its own place, from the list read once');
  const layoutWithTemplate = setup.slice(setup.indexOf('  function layoutTabHtml() {'), setup.indexOf('  // AI (an owner\'s'));
  assert.match(layoutWithTemplate, /idRe|setup-template-seen/, 'a moderator reads the template in Layout');
  for (const id of ['setup-manage-tabs', 'setup-you-call-position', 'setup-you-call-layout', 'setup-you-pictures', 'setup-you-profile']) assert.match(setup, new RegExp(`id="${id}"|row\\('${id}'`), `You has #${id}`);
  const detailsTab = setup.slice(setup.indexOf('  function detailsTabHtml() {'), setup.indexOf('  // The budget (#216)'));
  for (const id of ['setup-picture-file', 'setup-name', 'setup-description', 'setup-template', 'setup-welcome', 'setup-link', 'setup-link-icon']) assert.match(detailsTab, idRe(id), `#${id} is in Basics`);
  assert.match(detailsTab, /segmentedHtml\(\{ id: 'setup-welcome-how', labelledBy: 'setup-welcome-how-label', choices: WELCOME_HOW \}\)/, 'How often is the segmented switch');
  assert.ok(!/setup-profile|setup-publish-calendar/.test(detailsTab), 'Faces and the calendar switch are not in Basics');
  const membersTab = setup.slice(setup.indexOf('  function membersTabHtml() {'), setup.indexOf('  // Phases (plan-setup-panel.md, step 4;'));
  for (const id of ['setup-members', 'setup-entry', 'setup-request-access', 'setup-waiting', 'setup-guests-see-hidden', 'setup-make-invite', 'setup-guest-link-value']) assert.match(membersTab, idRe(id), `#${id} is in People`);
  const layoutTab = setup.slice(setup.indexOf('  function layoutTabHtml() {'), setup.indexOf('  // AI (an owner\'s'));
  assert.match(layoutTab, /const parts = \[layoutsSectionHtml\(\), sharedSectionHtml\(\)\];/, 'Layout: Tabs in the bar, then Shared workspaces (Copy one of mine)');
  assert.match(layoutTab, /if \(!state\.owner\) \{\n\s*parts\.push\(groupHtml\('open'/, 'and a moderator\'s open and close switch');
  assert.match(setup, /return groupHtml\('layouts', 'Tabs in the bar', `/, 'the group reads Tabs in the bar, not Layouts');
  const aiTab = setup.slice(setup.indexOf('  function aiTabHtml() {'), setup.indexOf('  // The module places (plan-settings-cleanup.md'));
  for (const id of ['setup-ai-off', 'setup-ai-sees-follow']) assert.match(aiTab, idRe(id), `#${id} is in AI`);
  assert.match(setup, /tags: tagsSectionHtml/, 'Tags is a section of its own');
  assert.doesNotMatch(setup, /lobby/i, 'the panel is one panel for every space');
  assert.ok(!/Saved with Save/.test(setup), 'no save cue: the bar says what is saved');
  assert.ok(!/setup-people|#\$\{PEOPLE_TAB\}|PEOPLE_TAB/.test(setup), 'the link to the page\'s Members tab is gone');
  // The one exception is a phase's Done switch (plan-templates-redesign.md, step 6): an action at once, said on its row.
  const saving = setup.match(/addEventListener\('change', async \(event\) => \{\n[^\n]*\n[^\n]*\n[^\n]*\n[^\n]*\n[^\n]*\/phases\//g) || [];
  assert.equal((setup.match(/addEventListener\('change', async/g) || []).length, saving.length, 'nothing in the panel saves as it is clicked but a phase\'s Done switch');
  assert.ok(saving.length <= 1);
  assert.match(setup, /state\.links = \{ guestToken: answer\.space\.guestToken \|\| null, allowGuests: answer\.space\.allowGuests !== false \};/, 'the guest link reads the record the in-space controls read');
  assert.match(space, /onLinks: \(\) => loadPresence\(\)\.then\(\(\) => renderGuestLink\(\)\),/, 'and the in-space controls follow the panel');
  assert.match(space, /function setupDeleted\(space\) \{\n\s*forgetSpace\(\);\n\s*if \(entered\) leaveSpaceNow\(\);/, 'after Delete: Home, and a reload does not try it');
  assert.ok(!/conference character/i.test(setup), 'the panel never says "conference character"');
  assert.ok(!/switchRowHtml\([^)]*'module'\)|data-module-switch|\{ spaces \}/.test(setup), 'no module switches: availability per space was removed (an enabled module is on in every space)');
  // Phases inline (step 4): the sheet's rows, every edit through the rule, a draft in the one PATCH.
  assert.match(setup, /listId: 'setup-phase-list'/, 'the panel has #setup-phase-list, drawn by the shared editor (public/phase-set.js)');
  assert.match(fs.readFileSync(path.join(ROOT, 'public/phase-set.js'), 'utf8'), /<ol class="sdk-phase-set-list"\$\{listId \? ` id="\$\{esc\(listId\)\}"` : ''\}/);
  for (const id of ['setup-phase-first', 'setup-phase-first-day', 'setup-phase-first-go', 'setup-phases-status', 'setup-layouts-keep', 'setup-ai-off', 'setup-parked']) {
    assert.match(setup, idRe(id), `the panel has #${id}`);
  }
  assert.match(setup, /state\.rule\.setPhaseDate\(state\.phaseList, state\.draft\.phases, id, edge, day, \{ created \}\)/);
  assert.match(setup, /state\.rule\.skipPhase\(state\.phaseList, state\.draft\.phases, id,/);
  assert.match(setup, /state\.rule\.unskipPhase\(state\.phaseList, state\.draft\.phases, id\)/);
  assert.match(setup, /state\.rule\.addDatesFor\(state\.phaseList, state\.draft\.phases, id,/);
  assert.match(setup, /const rows = rowsOf\(bands, \{ rule: R \}\);/, 'the sheet\'s rows');
  assert.match(setup, /state\.draft\.phases = answer\.dates;/, 'an edit kept is the draft, sent by Save');
  assert.match(space, /rule: phaseRule\(\), \/\/ the Phases section reads the space's own set itself/);
  assert.match(space, /phaseChip\.addEventListener\('click', \(\) => openPhaseSheetFrom\(phaseChip\)\);/, 'the chip\'s sheet is unchanged');
  // No Opens with line and no Stop using it (plan-shared-workspaces.md, step 3).
  assert.ok(!/Opens with the layout|function stopUsingLayout\(/.test(setup), 'no Opens with line');
  // AI (step 5): Use AI in this space (an owner's space field) and What AI may see, shown only while AI is on and set up.
  assert.ok(!/dropTab/.test(setup), 'no section is dropped');
  assert.match(setup, /const aiOn = Boolean\(ai\) && ai\.moduleOn !== false && Boolean\(ai\.active\) && ai\.active\.provider !== 'none';/, 'AI only while the AI Assistant module is on and set up');
  assert.match(setup, /if \(aiSection\) aiSection\.hidden = !aiOn;\n\s*const seesSection = q\('\[data-section="ai-sees"\]'\);\n\s*if \(seesSection\) seesSection\.hidden = !aiOn;/, 'Use AI and What AI may see hide together');
  assert.match(setup, /state\.place\.setShown\('ai', aiOn\);/, 'and so does the AI row in the list');
  // No First visit and no Opens first (plan-settings-cleanup.md, decision 12): the first tab in the bar opens first. No Opens
  // with: each workspace's own layout is what opens.
  assert.ok(!/first-visit|First visit|Opens first|type="radio"/.test(setup.slice(setup.indexOf('function layoutsSectionHtml()'), setup.indexOf('function aiTabHtml()'))), 'no radios and no First visit in Layout');
  assert.match(setup, /layoutRows\(state\.draft\.tabs, state\.layouts\.system, state\.layouts\.shared\)/, 'the rows are the module workspaces and the shared ones the payload lists');
  assert.ok(!/setup-opens-with|Picking one sets Opens with|id="setup-layout"|picked\.modules\.map/.test(setup), 'the old Opens with line and drop-the-list wording are gone');
  assert.ok(!/state\.draft\.opensWith = [^;\n]*modules/.test(setup), 'picking a layout never writes Opens with');
  const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  assert.ok(!/\.setup-first-visit|\.setup-choice\b|\.setup-layout-show|\.setup-layout-first|\.setup-layout-controls/.test(css), 'the radios\' and the switch\'s styles went with them');
  assert.match(css, /@media \(max-width: 640px\) \{[\s\S]*?\.setup-layout-move \.btn \{\n\s*--btn-h: 44px;/, 'and the pin and the arrows are 44px through --btn-h (buttons size through it)');
  assert.match(css, /\.setup-layout-pin\[aria-pressed="false"\] i \{\n\s*color: transparent;\n\s*-webkit-text-stroke: 1\.5px var\(--icon-default\);/, 'not pinned: the pin as an outline, from a token');
  assert.match(css, /\.space-setup \.phase-row \{\n\s*grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\);\n\s*grid-template-areas: "name name" "start end" "days tools" "problem problem";/, 'the rows as cards in the narrow panel');
  assert.match(css, /\.setup-status \{\n\s*margin: 8px 0 0;/, 'the refusal line stands clear of the last hint');
  const sys = fs.readFileSync(path.join(ROOT, 'public/sdk/system.css'), 'utf8');
  assert.match(sys, /@container sdk-place \(max-width: 399px\)/, 'the list becomes the selector when the place is narrow (a phone, a narrow panel)');
});


test('Set up\'s call: its own body, only what changed, null for the template\'s; in Conference\'s place for an owner and a moderator', () => {
  assert.deepEqual(callPatch({ call: {} }, { call: {} }), {});
  assert.deepEqual(callPatch({}, { call: { position: 'left' } }), { call: { position: 'left' } });
  assert.deepEqual(callPatch({ call: { position: 'left', layout: 'strip' } }, { call: { position: null, layout: 'strip', joinOnEntry: true } }), { call: { joinOnEntry: true, position: null } }, 'null follows the template again');
  assert.deepEqual(callPatch({ call: { joinOnEntry: false } }, { call: { joinOnEntry: false } }), {}, 'false is a value, not none');
  assert.deepEqual(callPatch({ call: { position: 'sideways' } }, { call: {} }), {}, 'a value the page cannot use reads as none');
  assert.deepEqual(setupPatch({ name: 'A' }, { name: 'A', call: { position: 'left' } }), {}, 'the call is never in the body of the rest');
  assert.equal(tabOfField('call', setupTabs({ owner: true })), 'module-conference');
  assert.equal(tabOfField('call', setupTabs({ moderator: true })), 'module-conference', 'a moderator has the call settings too');
  assert.deepEqual([...dirtyTabs({ call: { layout: 'grid' } }, { tabs: setupTabs({ owner: true }) })], ['module-conference']);
});
test('Set up: roles and what new people join as (plan-space-roles.md, step 3)', () => {
  const before = { members: ['a', 'b', 'bot'], levels: { a: 'member', b: 'visitor', c: 'member' }, joinAs: 'member' };
  const draft = (over) => ({ ...before, ...over });
  assert.deepEqual([setupPatch(before, draft({})), levelChanges(before, draft({}))], [{}, []]);
  assert.deepEqual(setupPatch(before, draft({ joinAs: 'visitor' })), { joinAs: 'visitor' });
  assert.deepEqual(setupPatch({}, { joinAs: 'member' }), {}, 'member is the usual');
  // Someone in already: their own request, never in the space's PATCH.
  const raised = draft({ levels: { ...before.levels, b: 'moderator' } });
  assert.deepEqual([setupPatch(before, raised), levelChanges(before, raised)], [{}, [{ key: 'b', level: 'moderator' }]]);
  // Someone added comes in at the role shown, a plain member named too, so a former visitor is what the page said.
  const added = draft({ members: ['a', 'b', 'bot', 'c'] });
  assert.deepEqual([setupPatch(before, added), levelChanges(before, added)], [{ members: ['a', 'b', 'bot', 'c'], levels: { c: 'member' } }, []]);
  const gone = draft({ members: ['a', 'bot'], levels: { ...before.levels, b: 'moderator' } });
  assert.deepEqual([setupPatch(before, gone), levelChanges(before, gone)], [{ members: ['a', 'bot'] }, []], 'taken off: no role is sent');
  assert.deepEqual(setupPatch({ members: ['a'] }, { members: ['a', 'bot'] }), { members: ['a', 'bot'] }, 'someone with no role (an agent, an owner) is not named');
  for (const f of ['levels', 'joinAs']) assert.equal(tabOfField(f, setupTabs({ owner: true })), 'members', `${f} is in People`);
  assert.ok(!MODERATOR_FIELDS.includes('levels') && !MODERATOR_FIELDS.includes('joinAs'), 'a moderator sends neither');
  assert.equal(problemField({ members: [], joinAs: 'x' }, 'joinAs must be member or visitor.'), 'joinAs');
  assert.equal(setupSaidWords({ saved: ['levels', 'levels'] }), 'Saved the roles. Everyone sees it now; press Configuration to change more.');
});
test('Set up: one PATCH of what changed; Opens with is never sent (the template\'s)', () => {
  const before = { name: 'Lisbon', profile: 'participants', opensWith: ['chat', 'todo'] };
  assert.deepEqual(setupPatch(before, { ...before }), {});
  assert.deepEqual(setupPatch(before, { ...before, name: '  Porto ' }), { name: 'Porto' }, 'trimmed');
  assert.deepEqual(setupPatch(before, { ...before, name: '   ' }), {}, 'an empty name is no change');
  assert.deepEqual(setupPatch(before, { ...before, profile: 'characters' }), { profile: 'characters' });
  assert.deepEqual(setupPatch(before, { ...before, opensWith: ['todo'] }), {}, 'Opens with is the template\'s: a draft that carries one sends nothing');
  assert.deepEqual(setupPatch(before, { ...before, defaultLayout: 'l1' }), {}, 'no Opens first (decision 12): a draft that carries one sends nothing');
  assert.deepEqual(setupPatch(before, { name: 'Porto' }), { name: 'Porto' }, 'fields left out of the draft are unchanged');
  assert.deepEqual(setupPatch({ name: 'A' }, { name: 'A', profile: 'participants', opensWith: null }), {}, 'a space with nothing set, a draft saying so');
});

test('Set up Layouts (plan-shared-workspaces.md, step 3): the owner\'s order and hide as pure steps on a draft, a module\'s workspace and a shared one alike, unknown ids dropped, the default a shown workspace, one PATCH of only what changed', () => {
  // What the server answers as the tabs whole (GET .../layouts `tabs`): the page keeps no list of workspaces of its own.
  const ALL = ['labc123', 'calendar', 'maps', 'conference', 'whiteboard', 'documents', 'schedule', 'todo'];
  const WHOLE = tabsWhole({ order: ALL });
  // tabs whole
  assert.deepEqual(tabsWhole(undefined), { order: [], hide: [] }, 'unset reads as nothing listed: the server lists the rest');
  assert.deepEqual(WHOLE, { order: ALL, hide: [] }, 'what the server answered reads as it is');
  assert.deepEqual(tabsWhole({ order: ['conference', 'No Id', 'conference', 'maps', 'lxyz789'], hide: ['labc123', 'documents', 'No Id'] }), { order: ['conference', 'maps', 'lxyz789'], hide: ['labc123', 'documents'] }, 'unknown and repeated ids dropped; a shared workspace\'s id is one');
  // rows: the workspaces this space can show, in the owner's order, a module's and a shared one alike
  const system = [{ id: 'maps', name: 'Map', defaultName: 'Map', defaultIcon: 'map-location-dot' }, { id: 'conference', name: 'Conference', defaultName: 'Conference', defaultIcon: 'video' }, { id: 'documents', name: 'Documents', defaultName: 'Documents', defaultIcon: 'file-lines' }];
  const shared = [{ id: 'labc123', name: 'Workspace', icon: 'columns' }, { id: 'ldef456', name: 'Planning' }];
  const rows = layoutRows({ order: ['conference', 'calendar', 'labc123'], hide: ['documents'] }, system, shared);
  assert.deepEqual(rows.map((r) => r.id), ['conference', 'labc123', 'maps', 'documents', 'ldef456'], 'only what is available (no Calendar here), in the owner\'s order, then the rest in the server\'s order');
  assert.deepEqual(rows.map((r) => r.kind), ['module', 'shared', 'module', 'module', 'shared']);
  assert.deepEqual(rows.map((r) => r.shown), [true, true, true, false, true]);
  assert.ok(!rows.some((r) => 'locked' in r), 'no workspace is locked on: any may be hidden while one stays');
  assert.equal(rows[0].name, 'Conference', 'a module\'s workspace by its own name, not one person\'s rename');
  assert.deepEqual([rows.at(-1).name, rows.at(-1).icon], ['Planning', 'columns'], 'a shared one by its name, columns with no icon');
  // hide and show
  const base = { tabs: WHOLE };
  assert.equal(withLayoutShown(base, 'No Id', false), base, 'an ill-formed id is dropped');
  assert.deepEqual(withLayoutShown(base, 'labc123', false).tabs.hide, ['labc123'], 'a shared workspace can be hidden as any other');
  const hid = withLayoutShown(base, 'documents', false);
  assert.deepEqual(hid.tabs.hide, ['documents']);
  assert.deepEqual(base.tabs.hide, [], 'the draft given is not changed');
  assert.deepEqual(withLayoutShown(hid, 'documents', true).tabs.hide, [], 'shown again');
  assert.ok(!('defaultLayout' in withLayoutShown(base, 'maps', false)), 'the pin writes only the tabs (decision 11)');
  // moves, among what is available; the ones that are not keep their places
  const avail = ['labc123', 'maps', 'conference', 'documents'];
  const moved = withLayoutMoved(base, 'conference', -1, avail);
  assert.deepEqual(moved.tabs.order, ['labc123', 'calendar', 'conference', 'maps', 'whiteboard', 'documents', 'schedule', 'todo'], 'Conference past Map; Calendar and Whiteboards stay where they were');
  assert.equal(withLayoutMoved(base, 'labc123', -1, avail), base, 'the first cannot go up');
  assert.equal(withLayoutMoved(base, 'documents', 1, avail), base, 'the last cannot go down');
  assert.equal(withLayoutMoved(base, 'calendar', 1, avail), base, 'one this space cannot show cannot be moved');
  assert.deepEqual(withLayoutMoved(moved, 'conference', 1, avail).tabs.order, ALL, 'down again, as it was');
  assert.equal(movedWords(moved, 'conference', 'Conference', avail), 'Conference moved to position 2.', 'the live region counts what is shown here');
  assert.deepEqual(withLayoutMoved(base, 'maps', -1, avail).tabs.order.slice(0, 3), ['maps', 'calendar', 'labc123'], 'a module\'s workspace may go before a shared one');
  // Projects (`schedule`, Thomas 2026-11-23): a row like the others where the space has it; it moves, hides and can open first.
  const withProjects = [...system, { id: 'schedule', name: 'Project', defaultName: 'Project', defaultIcon: 'diagram-project' }];
  const pRows = layoutRows(null, withProjects);
  assert.deepEqual(pRows.map((r) => r.id), ['maps', 'conference', 'documents', 'schedule'], 'Projects is a row, last in the server\'s order');
  assert.deepEqual([pRows.at(-1).name, pRows.at(-1).icon, pRows.at(-1).shown], ['Project', 'diagram-project', true], 'its own name and icon, shown');
  assert.ok(!layoutRows(null, system).some((r) => r.id === 'schedule'), 'no row where the space does not have it (the module off)');
  const availP = [...avail, 'schedule'];
  assert.deepEqual(withLayoutMoved(base, 'schedule', -1, availP).tabs.order, ['labc123', 'calendar', 'maps', 'conference', 'whiteboard', 'schedule', 'documents', 'todo'], 'Projects moves up past Documents');
  assert.equal(withLayoutMoved(base, 'schedule', 1, availP), base, 'and, last, cannot go down');
  assert.equal(movedWords(withLayoutMoved(base, 'schedule', -1, availP), 'schedule', 'Project', availP), 'Project moved to position 4.', 'said with its name');
  assert.deepEqual(withLayoutShown(base, 'schedule', false).tabs.hide, ['schedule'], 'Projects can be hidden');
  // the PATCH: tabs go whole and only when the order or the hidden set changed
  const before = { name: 'Lisbon', tabs: WHOLE };
  assert.deepEqual(setupPatch(before, { ...before }), {}, 'nothing changed, nothing sent');
  assert.deepEqual(setupPatch({ name: 'Lisbon' }, { name: 'Lisbon', tabs: tabsWhole(null) }), {}, 'a space with no tabs stored, the defaults drawn: no change');
  assert.deepEqual(setupPatch(before, { ...before, tabs: moved.tabs }), { tabs: { order: moved.tabs.order, hide: [] } }, 'a move goes alone');
  assert.deepEqual(setupPatch(before, { ...before, tabs: hid.tabs }), { tabs: { order: ALL, hide: ['documents'] } }, 'a hide goes alone');
  assert.deepEqual(setupPatch(before, { ...before, tabs: { order: ALL, hide: ['No Id'] } }), {}, 'tabs are read whole before they are compared: an unknown id in hide is dropped');
  const hidFirst = { ...before, tabs: hid.tabs };
  assert.deepEqual(setupPatch(hidFirst, { ...hidFirst, ...withLayoutShown(hidFirst, 'documents', true) }), { tabs: { order: ALL, hide: [] } }, 'shown again: the whole list');
  // who sends it, which tab it is on, what is said
  assert.ok(MODERATOR_FIELDS.includes('tabs') && !MODERATOR_FIELDS.includes('defaultLayout'), 'a moderator may send the tabs (decision 22), and there is no Opens first to send');
  assert.equal(tabOfField('tabs'), 'layout', 'in Layout');
  assert.deepEqual([...dirtyTabs({ tabs: { order: ALL, hide: [] } })], ['layout']);
  assert.equal(problemField({ tabs: {} }, 'Keep at least one workspace on.'), 'tabs', 'the at-least-one refusal is about the tabs');
  assert.match(setupSaidWords({ saved: ['tabs'] }), /^Saved the tabs in the bar\./);
  const taken = takeSaved({ tabs: WHOLE }, { tabs: moved.tabs }, ['tabs'], { tabs: { order: moved.tabs.order } });
  assert.deepEqual(taken.before.tabs, taken.draft.tabs, 'after a save, what the server answered is what was');
  assert.deepEqual(takeSaved({ tabs: moved.tabs }, { tabs: moved.tabs }, ['tabs'], {}).draft.tabs, tabsWhole(null), 'an answer with no tabs is the defaults (the server lists them)');
  // the panel's markup and code
  const setup = fs.readFileSync(path.join(ROOT, 'public/space-setup.js'), 'utf8');
  assert.match(setup, /return groupHtml\('layouts', 'Tabs in the bar', `/);
  assert.match(setup, /const parts = \[layoutsSectionHtml\(\), sharedSectionHtml\(\)\];/, 'in Layout, which a moderator has too; no First visit (decision 12)');
  // At least one stays on: the hint says so, the last pin on stays on and says why, in the server's words.
  assert.match(setup, /hintHtml\('Everyone here sees these tabs; keep at least one on\.', 'setup-layouts-hint'\)/);
  assert.match(setup, /const KEEP_ONE = 'Keep at least one workspace on\.';/);
  assert.match(setup, /if \(!on && !rowsNow\(\)\.some\(\(r\) => r\.shown && r\.id !== id\)\) \{\n\s*if \(keep\) keep\.hidden = false;/);
  // Copy one of mine (plan-workspaces.md, decisions 39 and 49): only for those who may make a workspace for everyone, the
  // person's own workspaces in the page's shared menu, one with a shape POSTed as a shared workspace under its name; one
  // with no shape or a taken name is offered disabled with why; none at all says so plainly.
  assert.match(setup, /<legend class="sdk-section-title" id="setup-shared-heading">Shared workspaces<\/legend>/);
  assert.match(setup, /id="setup-copy-mine" aria-haspopup="menu"[^>]*><i class="fa-solid fa-copy" aria-hidden="true"><\/i> Copy one of mine<\/button>/);
  assert.match(setup, /box\.hidden = !state\.layouts\.canShare;/, 'only for those who may make a workspace for everyone');
  const copyCode = setup.slice(setup.indexOf('  async function copyMine(button) {'), setup.indexOf('  function layoutsEvent(event) {'));
  assert.match(copyCode, /api\('GET', `\/api\/spaces\/\$\{encodeURIComponent\(space\.id\)\}\/workspaces`\)/);
  assert.match(copyCode, /You have no workspace of your own here to copy\./);
  assert.match(copyCode, /openHostMenu\(button, items\);/, 'the page\'s shared menu');
  assert.match(copyCode, /api\('POST', `\/api\/spaces\/\$\{encodeURIComponent\(space\.id\)\}\/layouts`, \{ shared: true, name: w\.name, shape: w\.shape\.shape, areas: w\.shape\.areas \}\)/);
  assert.match(copyCode, /disabled: true, hint: 'It has no layout yet\. Pick one with Edit layout\.'/);
  assert.match(setup, /hintHtml\('Copies one of yours as a tab for everyone, at once\.', 'setup-shared-hint'\)/, 'it says it happens at once');
  // A row (decision 11): icon, name, the pin (one toggle, two states) and the two arrows, icon only; no switch, no sentence.
  for (const words of ['Show in the bar', 'Opens first', 'Pinned: kept', '> Move up', '> Move down']) assert.ok(!setup.includes(words), `no "${words}"`);
  assert.ok(!/The Workspace is always shown\./.test(setup), 'no workspace is always shown');
  assert.match(setup, /pinButtonHtml\(\{ name, pinned: r\.shown, attr: `data-layout-show="\$\{escapeHtml\(r\.id\)\}"`, disabled: !can \}\)\}\$\{moveButtonsHtml\(\{ name, top: i === 0, bottom: i === rows\.length - 1, disabled: !can \}\)\}/, 'the shared pin and arrows (tab-row.js)');
  const on = tabRow.pinButtonHtml({ name: 'Map', pinned: true, attr: 'data-layout-show="maps"' });
  const off = tabRow.pinButtonHtml({ name: 'Map', pinned: false, attr: 'data-layout-show="maps"' });
  assert.match(on, /^<button type="button" class="[^"]*sdk-icon-btn[^"]*" data-layout-show="maps" aria-pressed="true" aria-label="Pin Map" data-tip="Pinned: shown in the bar for everyone">/, 'pinned: pressed, named, said by the tooltip');
  assert.match(off, /aria-pressed="false" aria-label="Pin Map" data-tip="Not pinned">/, 'not pinned: not pressed');
  assert.ok(!/<\/i>\s*\w/.test(on), 'the pin has no visible words');
  const arrows = tabRow.moveButtonsHtml({ name: 'Map', top: true });
  assert.match(arrows, /data-move="up" aria-label="Move Map up" data-tip="Move up" disabled>/, 'the first one cannot go up; named for a screen reader');
  assert.match(arrows, /data-move="down" aria-label="Move Map down" data-tip="Move down">/);
  assert.ok(!/<\/i>\s*Move/.test(arrows), 'the arrows have no visible words');
  // the page: the bar follows the owner's order and hide (the server's `bar`)
  const bar = layoutTabs({ space: 's', bar: ['conference', 'labc123', 'calendar'], system: [{ id: 'conference' }, { id: 'maps' }, { id: 'calendar' }], shared });
  assert.deepEqual(bar.map((t) => t.layout), ['conference', 'labc123', 'calendar'], 'the server\'s bar: its order, the owner\'s hide left out');
  assert.deepEqual(tabOverflow({ avail: 100 + 2 + 30, gap: 2, widths: [80, 100, 60], more: 30, first: 1 }), { out: [0, 2], count: 1, more: true }, 'the tab that opens first stays wherever it sits');
  const spacejs = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  assert.match(spacejs, /if \(saved\.includes\('tabs'\)\) refreshLayouts\(\);/, 'a save of the owner\'s tabs draws the bar again');
  // Remember the last tab I used (decision 13): the page writes the last tab only while the person's setting is on.
  assert.match(spacejs, /rememberLast: got\.rememberLast === true,/, 'read from GET .../layouts');
  assert.match(spacejs.slice(spacejs.indexOf('function rememberLayout(id) {')), /^function rememberLayout\(id\) \{\n[^\n]*\n\s*if \([^\n]*!layoutList\.rememberLast[^\n]*\) return;/, 'no PUT .../last-layout while it is off');
});

test('Set up: the budget (#216) goes in the one PATCH only when it changed, as null, { currency } or { amount, currency? }; in the place of the module that reads it (the moderator too); a refusal names it', () => {
  const none = { name: 'Lisbon', budget: { amount: '', currency: '' } };
  assert.deepEqual(setupPatch(none, { ...none }), {}, 'none before, none now');
  assert.deepEqual(setupPatch(none, { ...none, budget: { amount: '4000', currency: '' } }), { budget: { amount: 4000 } }, 'an amount: no currency is the module\'s own');
  assert.deepEqual(setupPatch(none, { ...none, budget: { amount: '4000', currency: 'EUR' } }), { budget: { amount: 4000, currency: 'EUR' } });
  const set = { name: 'Lisbon', budget: { amount: '4000', currency: '' } };
  assert.deepEqual(setupPatch(set, { ...set, budget: { amount: '4000.00', currency: '' } }), {}, 'the same amount written another way is no change');
  assert.deepEqual(setupPatch(set, { ...set, budget: { amount: '', currency: 'EUR' } }), { budget: { currency: 'EUR' } }, 'the amount emptied, a currency chosen: the currency alone, no amount');
  assert.deepEqual(setupPatch(set, { ...set, budget: { amount: '', currency: '' } }), { budget: null }, 'both empty: cleared');
  assert.deepEqual(setupPatch(set, { ...set, budget: { amount: '4000', currency: 'EUR' } }), { budget: { amount: 4000, currency: 'EUR' } }, 'a changed currency goes with the stored amount (a currency alone would replace the target)');
  const onlyCurrency = { name: 'Lisbon', budget: { amount: '', currency: 'EUR' } };
  assert.deepEqual(setupPatch(onlyCurrency, { ...onlyCurrency }), {}, 'a stored currency alone is no change');
  assert.deepEqual(setupPatch(onlyCurrency, { ...onlyCurrency, budget: { amount: '', currency: '' } }), { budget: null }, 'and clearing it clears');
  assert.deepEqual(setupPatch(onlyCurrency, { ...onlyCurrency, budget: { amount: '5', currency: 'EUR' } }), { budget: { amount: 5, currency: 'EUR' } });
  assert.deepEqual(setupPatch(set, { ...set, budget: { amount: 'lots', currency: '' } }), { budget: { amount: null } }, 'not a number: sent so the server says why');
  assert.deepEqual(setupPatch({ name: 'Lisbon' }, { name: 'Lisbon' }), {}, 'a draft without the field is no change');
  assert.deepEqual([...dirtyTabs({ budget: null })], ['module-budget'], 'Budget\'s place (plan-settings-cleanup.md, decision 2: Phases holds names and dates only)');
  assert.deepEqual([...dirtyTabs({ budget: null }, { homes: { budget: 'module-travel' } })], ['module-travel'], 'or the place of the module that reads it');
  for (const tabs of [setupTabs({ moderator: true }), setupTabs({ owner: true, phases: false }), setupTabs({ moderator: true, phases: false })]) {
    assert.deepEqual([...dirtyTabs({ budget: null }, { tabs })], ['module-budget'], `the same with no Phases or for a moderator: ${tabs}`);
  }
  assert.equal(budgetTabOf, undefined, 'no section to work out: the budget is always in its module\'s place');
  assert.deepEqual(budgetWanted({ installed: [{ id: 'travel', name: 'Itinerary', budget: true, scope: ['space'] }, { id: 'budget', name: 'Budget', icon: 'wallet', budget: true, scope: ['space'] }] }), { show: true, name: 'Budget', id: 'budget', icon: 'wallet' }, 'Budget\'s place when Budget is on here');
  assert.deepEqual(budgetWanted({ installed: [{ id: 'travel', name: 'Itinerary', budget: true, scope: ['space'] }] }), { show: true, name: 'Itinerary', id: 'travel', icon: '' }, 'else the module that reads it');
  assert.equal(problemField({ name: 'P', budget: { amount: 0 } }, 'The budget must be an amount above zero.'), 'budget');
  assert.equal(problemField({ link: 'x', budget: { amount: 5, currency: 'QQQ' } }, 'QQQ is not a currency this server knows. Choose one from the list, such as USD.'), 'budget');
  assert.ok(MODERATOR_FIELDS.includes('budget'), 'a moderator\'s field (plan-budget-module.md, decision 5)');
  assert.equal(setupSaidWords({ saved: ['budget'] }), 'Saved the budget. Everyone sees it now; press Configuration to change more.');
  const setup = fs.readFileSync(path.join(ROOT, 'public/space-setup.js'), 'utf8');
  assert.match(setup, /return `<div class="setup-module-field" data-section="budget" hidden>[\s\S]*?hintHtml\('Leave it empty for no budget\.', 'setup-budget-hint'\)[\s\S]*?<\/div><\/div>`;/, 'drawn hidden, shown once it is known a module reads it or one is set');
  assert.match(setup, /if \(show && state\.ownerPartsIn && !section\.closest\('#setup-parked'\)\) section\.hidden = false;/, 'shown only after the space\'s own record (the stored budget) has come, in its module\'s place');
  assert.match(setup, /<input type="number" id="setup-budget-amount"/, 'a number field');
  assert.match(setup, /<select id="setup-budget-currency"><\/select>/, 'and the currency');
  assert.match(setup, /parts\.push\(budgetSectionHtml\(\)\);/, 'parked until its module is known');
  assert.match(setup, /else if \(opts\.moderator\) loadModeratorParts\(space\);/, 'a moderator reads the stored target from their own answer');
  assert.ok(!/const entry = state\.owner/.test(setup), 'a moderator\'s unreadable entry is refused too');
  const page = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  assert.match(page, /budget: budgetReported\(\) \? budgetSource\(\) : null,/, 'the page offers it while a module here reports a fact marked budget');
  assert.match(page, /if \(settingUp && budgetReported\(\)\) spaceSetup\.offerBudget\(budgetSource\(\)\);/, 'and when the facts come after Set up opened (by address)');
});

test('Set up: a budget the field cannot read is refused before anything is sent; only an empty field clears it (#216)', () => {
  // A number field holding `12-3` or `1e` reports '' with validity.badInput: the draft keeps `bad`, never "empty".
  const set = { name: 'Lisbon', budget: { amount: '4000', currency: '' } };
  assert.equal(budgetEntryProblem({ amount: '', currency: '', bad: true }), BUDGET_NOT_A_NUMBER, 'a bad entry (12-3, 1e) is refused');
  assert.equal(budgetEntryProblem({ amount: '1e999', currency: '' }), BUDGET_NOT_A_NUMBER, 'a number too big to be finite');
  assert.equal(budgetEntryProblem({ amount: 'Infinity', currency: '' }), BUDGET_NOT_A_NUMBER);
  assert.equal(budgetEntryProblem({ amount: '', currency: '' }), null, 'empty is fine: no budget');
  assert.equal(budgetEntryProblem({ amount: '4000.50', currency: 'EUR' }), null, 'a number is fine');
  assert.match(BUDGET_NOT_A_NUMBER, /^The budget must be a number[^\n]*\.$/, 'one plain sentence');
  assert.deepEqual(setupPatch(set, { ...set, budget: { amount: '', currency: '', bad: true } }), { budget: { amount: null } }, 'were it ever sent, a bad entry goes as no amount (refused by the server), never as null (which clears)');
  assert.notDeepEqual(setupPatch(set, { ...set, budget: { amount: '', currency: '', bad: true } }), { budget: null });
  assert.deepEqual(setupPatch(set, { ...set, budget: { amount: '', currency: '' } }), { budget: null }, 'only a truly empty field clears');
  assert.deepEqual([...dirtyTabs(setupPatch({ name: 'L', budget: { amount: '', currency: '' } }, { name: 'L', budget: { amount: '', currency: '', bad: true } }))], ['module-budget'], 'a bad entry is a change, so Save is offered and refuses it');
  const setup = fs.readFileSync(path.join(ROOT, 'public/space-setup.js'), 'utf8');
  assert.match(setup, /const bad = Boolean\(budgetAmount\.validity && budgetAmount\.validity\.badInput\);/, 'the field\'s badInput is read on each edit');
  const done = setup.slice(setup.indexOf('async function done()'), setup.indexOf('const patch = patchNow();', setup.indexOf('async function done()')));
  assert.match(done, /if \(entry\) return refused\(\[\], 'budget', entry\);/, 'refused before the PATCH: the panel stays on the field, the cursor in it');
  assert.equal(problemField({ budget: { amount: null } }, BUDGET_NOT_A_NUMBER), 'budget');
  assert.equal(setupSaidWords({ saved: [], failed: 'budget', problem: BUDGET_NOT_A_NUMBER }), `The budget was not saved. ${BUDGET_NOT_A_NUMBER} Change it and press Save again, or Cancel.`);
});

test('Set up: the Budget section shows while a module that reads the target is on, a fact asked for it, or one is set (#216)', () => {
  const planner = { id: 'travel', name: 'Itinerary', displayName: 'Trip plan', enabled: true, scope: ['environment', 'space'], budget: true };
  const showName = (w) => ({ show: w.show, name: w.name }); // the place it goes in (id, icon) is tested with the module places
  assert.deepEqual(showName(budgetWanted({ installed: [planner] })), { show: true, name: 'Trip plan' }, 'the Planner is on: shown before anyone opened it, named after it');
  assert.deepEqual(showName(budgetWanted({ installed: [{ ...planner, enabled: false }] })), { show: false, name: '' }, 'turned off: not offered');
  assert.deepEqual(showName(budgetWanted({ installed: [{ ...planner, budget: false }] })), { show: false, name: '' }, 'a module without the marker');
  assert.deepEqual(showName(budgetWanted({ reported: { name: 'Itinerary' } })), { show: true, name: 'Itinerary' }, 'a fact marked budget');
  assert.deepEqual(showName(budgetWanted({ stored: { amount: 4000 } })), { show: true, name: '' }, 'one is set');
  assert.deepEqual(showName(budgetWanted({ stored: { currency: 'EUR' } })), { show: true, name: '' }, 'a currency alone counts as set');
  const listed = { id: 'travel', name: 'Itinerary', scope: ['space'], budget: true };
  assert.deepEqual(showName(budgetWanted({ installed: [listed] })), { show: true, name: 'Itinerary' }, 'a moderator\'s list (for-space) carries no enabled flag: it lists enabled modules only');
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'modules/travel/module.json'), 'utf8'));
  assert.equal(manifest.budget, true, 'the Planner\'s manifest says it reads the budget');
  assert.match(fs.readFileSync(path.join(ROOT, 'server/modules.js'), 'utf8'), /const budget = raw\.budget === true;/, 'and the manifest keeps the mark');
});

test('Set up: the new fields go in the one PATCH only when changed; the dots name the sections; a refusal names its field', () => {
  const before = { name: 'Lisbon', description: 'Sun', profile: 'participants', link: '', linkIcon: 'link', publishCalendar: true, members: ['a', 'b'], allowGuests: true, opensWith: null };
  assert.deepEqual(setupPatch(before, { ...before, members: ['b', 'a'] }), {}, 'the members are a set');
  assert.deepEqual(setupPatch(before, { ...before, members: ['a'] }), { members: ['a'] });
  assert.deepEqual(setupPatch(before, { ...before, description: ' Sun ' }), {}, 'the description is trimmed');
  assert.deepEqual(setupPatch(before, { ...before, description: '' }), { description: '' }, 'an empty description is a change');
  assert.deepEqual(setupPatch(before, { ...before, link: ' https://x.example ' }), { link: 'https://x.example' });
  assert.deepEqual(setupPatch({ ...before, link: 'https://x.example' }, { ...before, link: '' }), { link: '' }, 'no link: sent empty');
  assert.deepEqual(setupPatch(before, { ...before, linkIcon: 'dice' }), { linkIcon: 'dice' });
  assert.deepEqual(setupPatch(before, { ...before, publishCalendar: false }), { publishCalendar: false });
  assert.deepEqual(setupPatch({ ...before, publishCalendar: undefined }, { ...before, publishCalendar: true }), {}, 'in the calendar unless false');
  assert.deepEqual(setupPatch(before, { ...before, allowGuests: false }), { allowGuests: false });
  assert.deepEqual([...dirtyTabs(setupPatch(before, { ...before, name: 'Porto', allowGuests: false }))].sort(), ['details', 'members'], 'two sections, two dots');
  assert.deepEqual([...dirtyTabs({ tabs: { order: [], hide: [] } })], ['layout'], 'a change of the tabs marks Layout');
  assert.deepEqual([...dirtyTabs({ guestsSeeHidden: true })], ['members'], 'Guests can see costs marks People');
  assert.deepEqual([...dirtyTabs({ profile: 'characters' })], ['module-conference'], 'Faces in the call marks Conference');
  assert.deepEqual([...dirtyTabs({}, { modules: ['todo', 'calendar'] })], ['module-todo', 'module-calendar'], 'a module setting, the person\'s own or a Fixed Workspace switch marks its module\'s place');
  assert.deepEqual([...dirtyTabs({}, { image: true })], ['details'], 'a picture chosen is Basics\'');
  assert.deepEqual([...dirtyTabs({})], []);
  assert.equal(problemField({ name: 'P', link: 'ftp://x' }, 'link must be a valid http(s) URL'), 'link');
  assert.equal(problemField({ linkIcon: 'x', link: 'https://x' }, 'That icon is not one this environment offers.'), 'linkIcon', 'the icon before the link');
  assert.equal(problemField({ name: 'P', members: [] }, 'owners only'), 'name', 'no field named: the first');
  // Step 4: the phase dates, whole, only when a start or end changed; step 5: Use AI and the module settings.
  const dated = { ...before, phases: { arrive: { start: '2026-10-01' }, stay: { start: '2026-10-05', end: '2026-10-09' } } };
  assert.deepEqual(setupPatch(dated, { ...dated, phases: { stay: { end: '2026-10-09', start: '2026-10-05' }, arrive: { start: '2026-10-01' } } }), {}, 'the order of the keys is no change');
  assert.deepEqual(setupPatch(dated, { ...dated, phases: { arrive: { start: '2026-10-02' }, stay: { start: '2026-10-05', end: '2026-10-09' } } }), { phases: { arrive: { start: '2026-10-02' }, stay: { start: '2026-10-05', end: '2026-10-09' } } }, 'one date moved: the whole set goes');
  assert.deepEqual(setupPatch(before, { ...before, phases: {} }), {}, 'none before, none now');
  assert.deepEqual(setupPatch(before, { ...before, aiOff: true }), { aiOff: true });
  assert.deepEqual(setupPatch({ ...before, aiOff: true }, { ...before, aiOff: true }), {});
  assert.deepEqual([...dirtyTabs({ phases: {} })], ['phases']);
  assert.deepEqual([...dirtyTabs({ aiOff: true })], ['ai']);
  assert.deepEqual([...dirtyTabs({ welcomeNote: 'Hi', welcomeShow: 'always' })], ['details'], 'the welcome note marks Basics');
  // A partial save: the PATCH went through with a link the server normalized, then the picture was refused. The draft
  // takes the server's answer for what the PATCH sent, so only the refused step stays dirty and the next Save does
  // not send the link again; a full save leaves nothing dirty.
  const typed = { ...before, link: 'https://example.com', description: 'Sun and sea', members: ['a'] };
  const sent = setupPatch(before, typed);
  assert.deepEqual(sent, { link: 'https://example.com', description: 'Sun and sea', members: ['a'] });
  const answer = { ...before, link: 'https://example.com/', description: 'Sun and sea', members: ['a'] };
  const after = takeSaved(before, typed, Object.keys(sent), answer);
  assert.deepEqual(setupPatch(after.before, after.draft), {}, 'the normalized link is no change');
  assert.deepEqual([...dirtyTabs(setupPatch(after.before, after.draft))], [], 'no dot after the save');
  assert.deepEqual([...dirtyTabs(setupPatch(after.before, after.draft), { image: true })], ['details'], 'the refused picture keeps its dot');
  assert.equal(after.draft.link, 'https://example.com/');
  assert.notEqual(after.draft.members, answer.members, 'a copy, not the answer\'s list');
  // A field the PATCH did not send keeps the draft's value (a moderator's draft holds no owner field to send).
  const kept = takeSaved(before, { ...typed }, ['description'], answer);
  assert.deepEqual(setupPatch(kept.before, kept.draft), { link: 'https://example.com', members: ['a'] }, 'only what was sent is taken');
  assert.deepEqual([...dirtyTabs({}, { modules: ['polls'] })], ['module-polls'], 'a module\'s settings changed: its place\'s dot');
  assert.equal(problemField({ name: 'P', aiOff: true }, 'AI is turned off'), 'aiOff');
  assert.equal(problemField({ name: 'P', phases: {} }, 'Stay must start after Arrive starts, 2026-10-01.'), 'phases');
  assert.equal(setupSaidWords({ saved: ['phases', 'module:todo'] }, { words: { 'module:todo': 'the To-do settings' } }), 'Saved the phase dates and the To-do settings. Everyone sees it now; press Configuration to change more.');
  assert.equal(setupSaidWords({ saved: ['name'], failed: 'module:maps', problem: 'Map files: there is no file called x' }, { words: { 'module:maps': 'the Maps settings' } }), 'The Maps settings were not saved. Map files: there is no file called x. The name was saved. Change it and press Save again, or Cancel.', 'a module refused after the space saved');
});

test('Set up: the line after Save says what was saved and what to do next', () => {
  assert.equal(setupSaidWords({ saved: [] }), 'Nothing changed. Press Configuration to change something.');
  assert.equal(setupSaidWords({ saved: ['name'] }), 'Saved the name. Everyone sees it now; press Configuration to change more.');
  assert.equal(setupSaidWords({ saved: ['name', 'tabs', 'image'] }), 'Saved the name, the tabs in the bar and the picture. Everyone sees it now; press Configuration to change more.');
  assert.equal(setupSaidWords({ saved: ['image', 'imageRemoved'] }), 'Saved the picture. Everyone sees it now; press Configuration to change more.', 'one field named once');
  assert.equal(setupSaidWords({ saved: [], failed: 'name', problem: 'owners only' }), 'The name was not saved. Owners only. Change it and press Save again, or Cancel.');
  // A refusal that says what to do ends there: "Change it and press Save again" would be refused the same (a workspace in the list is gone).
  const GONE = 'A workspace in the list ("lgone001") is not here any more. Cancel and open Configuration again to see the current list.';
  assert.equal(setupSaidWords({ saved: [], failed: 'tabs', problem: GONE }), `The tabs in the bar was not saved. ${GONE}`, 'no second instruction after one');
  assert.equal(setupSaidWords({ saved: ['name'], failed: 'tabs', problem: GONE }), `The tabs in the bar was not saved. ${GONE} The name was saved.`);
  assert.equal(problemField({ name: 'x', tabs: { order: [] } }, GONE), 'tabs', 'the sentence is about the tabs, whatever else was sent');
  assert.equal(problemField({ name: 'x', tabs: { order: [] } }, 'The old Workspace is not here any more. Cancel and open Configuration again to see the current list.'), 'tabs');
  assert.equal(setupSaidWords({ saved: ['name'], failed: 'image', problem: 'too big.' }), 'The picture was not saved. Too big. The name was saved. Change it and press Save again, or Cancel.', 'what went through before stays said');
  assert.equal(setupSaidWords({ saved: [] }, { setUp: 'Einrichten' }), 'Nothing changed. Press Einrichten to change something.', 'the tool\'s own word');
  assert.equal(setupSaidWords({ saved: ['name', 'members'] }, { words: { members: 'the players' } }), 'Saved the name and the players. Everyone sees it now; press Configuration to change more.', 'the environment\'s words');
  assert.equal(setupSaidWords({ saved: ['name', 'allowGuests'], failed: 'image', problem: 'not an image' }, { words: { allowGuests: 'Allow Guests' } }), 'The picture was not saved. Not an image. The name and Allow Guests were saved. Change it and press Save again, or Cancel.', 'a refusal after two tabs saved');
});

// The one bar (plan-one-bar.md, decisions 1, 6, 9 and 10, step 7): in a space the top bar's left zone is the space's
// name with the switcher's caret as one control, the layout tabs (plan-layout-views.md: Calendar and Map are layouts,
// their composite on the canvas), then the chip; the right zone Set up, the bell and your picture. The environment's
// Calendar and Map are in the profile menu. A guest's bar is the name alone; an aside's the switcher and
// your picture.
test('the one bar: the switcher out of the top bar wider than a phone (the left nav\'s project card says where you are), in its left zone on a phone; no view frame, the composite\'s frame keeps the links a view\'s page had', () => {
  const primary = fs.readFileSync(path.join(ROOT, 'public/primary-nav.js'), 'utf8');
  assert.ok(!/export function spaceViews\(/.test(primary), 'spaceViews() is gone (plan-layout-views.md, step 3)');
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  assert.match(space, /const SWITCHER_TOOL = \{ id: 'space-switcher', bar: 'primary', zone: 'left', group: 'where', order: 9\.5, [^\n]*element: spaceSwitcher, visible: \(\) => oneBar\(\) \};\nnav\.register\(SWITCHER_TOOL\);/, 'on a phone the switcher before the breadcrumb (10) (step 8: the phone\'s row)');
  // Wider than a phone it leaves the top bar (plan-left-nav-layout.md, step 4; the column's cover card, plan-left-nav-cards.md): out of the registry, back on a phone.
  const sync = space.slice(space.indexOf('\nsyncSpaceNav = () => {'), space.indexOf('\nsyncSpaceNav();'));
  assert.match(sync, /if \(nav\.get\('space-switcher'\)\) nav\.unregister\('space-switcher'\);/, 'wider than a phone the switcher leaves the top bar');
  assert.match(sync, /if \(!nav\.get\('space-switcher'\)\) nav\.register\(SWITCHER_TOOL\);/, 'and comes back on a phone');
  assert.match(space, /const oneBar = \(\) => Boolean\(currentSpace\) && !viewingHome && !guestToken && me\?\.role !== 'guest';/, 'in a space, not home over it, never a guest');
  assert.match(space, /spaceSwitcherButton\.setAttribute\('aria-haspopup', 'menu'\)/);
  assert.match(space, /spaceSwitcherButton\.addEventListener\('click', \(\) => openSpaceSwitcher\(spaceSwitcherButton\)\)/, 'one control: the name and the caret open the switcher');
  assert.match(space, /const text = `\$\{label\}\. Switch \$\{word\('space'\)\}`;/, 'named for a screen reader');
  assert.match(space, /setInSpace\(oneBar\(\)\);/, 'the bar knows a space shows');
  assert.ok(!/drawViews|app:destinations', \(\) => draw/.test(space), 'no views drawn from the destinations');
  assert.ok(!/view-frame|viewFrame/.test(space), 'nothing reads a view frame');
  assert.equal((space.match(/canvas\.showFloating\(false\)/g) || []).length, 1, 'floating modules hide only for home over the space, never for a tab');
  assert.match(space, /currentLayoutTab = null; \/\/ entering a space opens on its own first workspace \(firstTabFor\), never the last space's/, 'entering a space shows its own first workspace');
  // The links inside the Calendar's or Map's page, which the view frame handled, are the composite frame's now: the page
  // gets the handoff a page over the call gets (?from=space, the space's name: a page a link leads on to keeps its way back), and its Back returns the frame to the page.
  assert.match(space, /frameParams: \(\) => \(guestMode \? new URLSearchParams\(\) : overlayParams\(\)\),/);
  const canvasJs = fs.readFileSync(path.join(ROOT, 'public/canvas.js'), 'utf8');
  assert.match(canvasJs, /if \(guestToken\) q\.set\('guest', guestToken\);\n\s*else if \(typeof frameParams === 'function'\) for \(const \[k, v\] of frameParams\(\)\) if \(!q\.has\(k\)\) q\.set\(k, v\);/, 'the composite\'s page gets the handoff, its space kept');
  assert.match(space, /window\.closeProfileOverlay = \(\) => \{\n\s*if \(!\$\('page-overlay-frame'\)\.hidden\) closeOverlay\(\);\n\s*else backInComposite\(document\.activeElement\);/, 'a Back inside a composite\'s frame goes back to its page');
  assert.match(space, /function backInComposite\(frame\) \{\n\s*if \(!frame \|\| !frame\.matches\?\.\('iframe\[data-composite\]'\)\) return;[^\n]*\n\s*const own = frame\.getAttribute\('src'\);\n\s*if \(own\) frame\.src = own;/);
  assert.ok(!/aside-rejoin/.test(space), 'an aside\'s top bar has no way back of its own: it is beside hang-up (GitHub #2261)');
  assert.match(fs.readFileSync(path.join(ROOT, 'public/space.html'), 'utf8'), /id="back-to-call"[^\n]*\n\s*<button class="fbtn danger" id="hangup"/, 'Back to <space> sits beside hang-up in the call bar');
  assert.match(fs.readFileSync(path.join(ROOT, 'public/space.html'), 'utf8'), /id="no-call-join"[^\n]*\n\s*<button class="btn no-call-back" id="no-call-back"/, 'and under Join the call before joining');
  assert.match(space, /\$\('back-to-call'\)\.addEventListener\('click', \(\) => returnFromAside\(\)\);\n\$\('no-call-back'\)\.addEventListener\('click', \(\) => returnFromAside\(\)\);/);
  assert.match(space, /if \(oneBar\(\)\) \{[^\n]*\n\s*spaceSwitcher\.replaceChildren\(setupNameInput\);/, 'Set up\'s name input takes the switcher\'s place, in the nav or the top bar');
  const html = fs.readFileSync(path.join(ROOT, 'public/space.html'), 'utf8');
  assert.ok(!/view-frame/.test(html), 'no view frame between the column and the canvas');
  // The canvas, then the always-on column on its right (plan-left-nav-layout.md, decision 3). (This once read "the column, then
  // the canvas" and passed only on Home's chat and Modules asides, which came first in the page; they left Home.)
  assert.match(html, /<main class="canvas" id="canvas" hidden>[\s\S]*?<\/main>\s*(<!--[\s\S]*?-->\s*)*<aside class="side-column" id="side-column"/, 'the canvas, then the column');
  const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  assert.ok(!/\.view-frame/.test(css), 'the canvas never gives its place to a view');
  assert.match(css, /\n\.topbar > \.nav-left > \.space-switcher:not\(\[hidden\]\) ~ \.crumb \{\n\s*display: none;/, 'the breadcrumb is not drawn beside the switcher, at any width (step 8)');
  assert.match(css, /@media \(max-width: 640px\) \{[\s\S]*?\.topbar \.space-switcher-button \{\n\s*height: auto;\n\s*min-height: 44px;/, 'on a phone the switcher is the row\'s name, a 44px target');
  assert.match(css, /@media \(max-width: 640px\) \{\n\s*\.topbar:has\(> \.sdk-strip:not\(\[hidden\]\)\) \{\n\s*flex-wrap: wrap;/, 'on a phone the strip is a line of the header under the top row');
  assert.match(fs.readFileSync(path.join(ROOT, 'public/sdk/system.css'), 'utf8'), /\.sdk-strip :is\(\.sdk-strip-count, \.sdk-strip-facts\) \{ display: none; \}/, 'on a phone the line is the sentence and the thin line: no days to go, no facts');
  assert.ok(!/\.topbar \.(phase-chip|sdk-strip-phase)/.test(css), 'no rule for a chip in the top row');
  assert.ok(!/\.phase-chip-short/.test(space), 'one sentence at every width: the phone\'s line gives way clause by clause');
  assert.ok(!/\.crumb-here:has\(> \.setup-bar-name\)/.test(css) && !/crumb-here\[aria-current="location"\] \.crumb-label/.test(space), 'Set up\'s input has one place, the switcher, at every width (nothing left in the breadcrumb)');
  assert.match(css, /body\.in-space\.in-aside \.subnav \{\n\s*display: none;/, 'no Workspace toolbar in an aside');
  assert.match(css, /\.topbar\.nav-measuring > \.nav-left \{\n\s*max-width: none;\n\s*width: max-content;/, 'the top bar is measured at its full width as the space bar is');
  const brand = fs.readFileSync(path.join(ROOT, 'public/brand.js'), 'utf8');
  assert.match(brand, /export function setInSpace\(on\) \{\n\s*inSpace = Boolean\(on\);\n\s*nav\.draw\('primary'\);/);
  assert.match(brand, /export async function openSwitcher\(trigger\)/, 'the switcher\'s menu is one shared list');
  assert.match(brand, /frame\.id === 'page-overlay-frame' \|\| frame\.hasAttribute\('data-composite'\)/, 'a page in a composite\'s frame is within the space page (no other calendars shown over a call), as the view frame\'s was');
});

// Add <space> on Home (GitHub #233): a button in the row above the space cards, for everyone who may make a space (the same
// test the top bar's "+ New <space>" entry makes: mayMakeSpace; Thomas, 2026-11-23), never a guest; it opens the one Add form
// (public/space-add.js), which Manage's Add button and the top bar's entry open too, then enters the space and opens Set up.
test('Add <space> on Home, in the top bar and in Manage: one form, for every account, then into the space with Set up open', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public/space.html'), 'utf8');
  assert.match(html, /<h2 class="space-list-title" id="space-list-title"><\/h2>\n\s*<\/div>/, 'the row above the cards holds the home word only');
  assert.match(html, /<div class="space-list" id="spaces">[^<]*(<!--[\s\S]*?-->)?\s*<button class="space-choice-add" id="home-add-space" type="button" hidden>[^\n]*<\/button>\n\s*<\/div>/, 'Add <space> is the ghost card inside the grid (hidden until the page knows who is looking)');
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  assert.match(space, /const label = `Add \$\{word\('space', \{ cap: true \}\)\}`;/, 'the button reads Add <Space> in the template\'s word');
  assert.match(space, /button\.hidden = Boolean\(guestMode\) \|\| !mayMakeSpace\(me\?\.role\);/, 'every account, never a guest');
  assert.match(space, /const space = await openSpaceAdd\(\{ api, word, owner: hasOwnerRights\(me\) \}\);/, 'the one Add form');
  assert.match(space, /await loadPresence\(\);[^\n]*\n\s*await joinInvitedSpace\(space\.id\);\n\s*if \(entered && currentSpace\?\.id === space\.id && canSetUp\(\)\) enterSetup\(\);/, 'then into the new space, and Set up opens once in');
  assert.match(space, /\$\('home-add-space'\)\?\.addEventListener\('click', addSpace\);/);
  const admin = fs.readFileSync(path.join(ROOT, 'public/admin.js'), 'utf8');
  assert.match(admin, /const space = await openSpaceAdd\(\{ api, word, owner: true \}\);\n\s*if \(space\) openSetup\(space\.id\);/, 'Manage\'s Add opens the same form');
  const brand = fs.readFileSync(path.join(ROOT, 'public/brand.js'), 'utf8');
  assert.match(brand, /const space = await openSpaceAdd\(\{ api, word: envWord, owner: hasOwnerRights\(account\) \}\);/, 'and the top bar\'s "+ New <space>"');
  assert.match(brand, /id: 'menu-new-space'[^\n]*visible: \(\) => inMenuOnly\(\) && mayMakeSpace\(account\?\.role\) && !menuDrawer, onClick: newSpace/, 'the phone menu\'s entry, for every account (beside the phone drawer it is the column\'s "+ New <space>")');
  assert.match(brand, /id: 'menu-home'[^\n]*visible: \(\) => inMenuOnly\(\) && !menuDrawer \}\);/, 'home leaves the phone menu beside the drawer, whose Today is home');
  assert.match(brand, /if \(mayMakeSpace\(account\?\.role\)\) items\.push\([^\n]*label: `New \$\{envWord\('space'\)\}`, onPick: newSpace \}\);/, 'the switcher\'s entry, for every account');
  const form = fs.readFileSync(path.join(ROOT, 'public/space-add.js'), 'utf8');
  assert.match(form, /api\('POST', '\/api\/spaces', addBody\(/, 'the form asks POST /api/spaces, no other route');
  assert.doesNotMatch(form, /innerHTML|insertAdjacentHTML|outerHTML/, 'text only');
  const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  const sysCss = fs.readFileSync(path.join(ROOT, 'public/sdk/system.css'), 'utf8');
  assert.match(sysCss, /:where\(\.sdk-card-add, \.space-choice-add\) \{[^}]*border: 1px dashed var\(--edge-hairline\);/, 'the ghost card is a dashed hairline (the Cards family in system.css)');
  assert.match(sysCss, /:is\(\.sdk-card-add, \.space-choice-add\):focus-visible/, 'and has a focus outline');
  assert.match(sysCss, /:is\(\.sdk-card-add, \.space-choice-add\):is\(\.sdk-card-add, \.space-choice-add\):hover/, 'and fills softly on hover');
  assert.match(space, /list\.insertBefore\(card, \$\('home-add-space'\)\)/, 'cards go before the ghost card, which stays last');
});

// One nav text (Thomas, 2026-10-14: "we need to be using the same classes for things ... The correct one is the
// Workspace, Calendar, etc."): the --nav-* tokens set once, the .nav-text class (with .core-link, the reference) the one
// rule that reads them, every element tool with words carrying the class, and no rule of those elements restating a
// size or weight of its own. The environment's name (the wordmark) is the one larger word, by Thomas's decision.
test('one nav text: the tokens set once, one rule, every element tool with words wears it, no one-off sizes', () => {
  const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  for (const token of ['--nav-font-size: var(--text-13);', '--nav-font-weight: var(--weight-strong);', '--nav-letter-spacing: normal;', '--nav-line-height: normal;']) {
    assert.equal(css.split(token).length - 1, 1, `${token} set once`);
  }
  assert.match(css, /\n\.nav-text,\n\.btn\.nav-text,\n\.core-link \{\n\s*font-family: inherit;\n\s*font-size: var\(--nav-font-size\);\n\s*font-weight: var\(--nav-font-weight\);\n\s*letter-spacing: var\(--nav-letter-spacing\);\n\s*line-height: var\(--nav-line-height\);\n\}/, 'the one rule: the layout tabs\' type (.core-link) and .nav-text, a labelled button\'s too');
  assert.match(css, /\n\.nav-text:where\(:not\(\.btn\)\),\n\.core-link \{\n\s*color: var\(--icon-bar\);/, 'and the bar\'s link colour at rest');
  // Each element tool with words carries the class where it is made.
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const brand = fs.readFileSync(path.join(ROOT, 'public/brand.js'), 'utf8');
  const people = fs.readFileSync(path.join(ROOT, 'public/space-people.js'), 'utf8');
  const navSrc = fs.readFileSync(path.join(ROOT, 'public/nav-bar.js'), 'utf8');
  assert.match(space, /spaceSwitcherButton\.className = 'core-link space-switcher-button';/, 'the space switcher');
  assert.match(space, /joinCallButton\.className = 'btn btn-small btn-primary join-call nav-text';/, 'Join the call');
  // The status strip's chips and bands are not the nav text: they are the Journey bar family's header chips (13px,
  // weight 500; design system step 30), in system.css.
  assert.ok(!/(phaseChip|statusToGo)\.className = '[^']*nav-text/.test(space), 'the strip\'s chips are header chips');
  assert.match(people, /<button class="who-here-toggle nav-text" id="who-here-toggle"/, 'Who is here');
  assert.match(brand, /whoami\.className = 'whoami nav-text';/, 'your name');
  assert.match(css, /\n\.crumb \{[^}]*font-size: var\(--nav-font-size\);[^}]*font-weight: var\(--nav-font-weight\);/, 'the anchor and the separators, by the crumb\'s box');
  assert.match(navSrc, /const LOOK_CLASSES = \{ core: \['core-link'\], labelled: \['btn', 'btn-small', 'nav-text'\], icon: \['icon-link'\] \};/, 'a labelled tool the registry draws, as the core links');
  // No rule on those elements sets a size or weight of its own (the phone's tab bar, inside body.in-space .subnav, and
  // the phone menu's rows are not the bar; the portraits' letters, the caption and icons are not words of the nav).
  const own = /^(font-size|font-weight|font)\s*:/;
  const subject = /(\.core-link|\.nav-text|\.space-switcher-button|\.who-here-toggle|\.who-here-count|button\.whoami|\.whoami\b(?![-\w])|\.join-call|\.crumb-here|\.crumb-label|\.topbar-status)\s*$/;
  const skip = /menu-open|body\.in-space (\.subnav|\.who-here)/;
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const sel of m[1].split(',').map((s) => s.trim().replace(/^\/\*[\s\S]*?\*\/\s*/, ''))) {
      if (!subject.test(sel.replace(/(:[\w-]+(\([^)]*\))?|\[[^\]]*\])+$/, '')) || skip.test(sel)) continue;
      const decls = m[2].split(';').map((d) => d.trim()).filter((d) => own.test(d) && !/var\(--nav-|:\s*inherit$/.test(d));
      if (/^(\.nav-text|\.btn\.nav-text|\.core-link)$/.test(sel)) continue;
      assert.deepEqual(decls, [], `${sel} sets its own type`);
    }
  }
  // The one exception, by Thomas's decision: the environment's name, the wordmark.
  assert.match(css, /the one exception to it in the top bar/, 'the wordmark\'s exception said where it is set');
});

// Thomas's rule: a selected, active, on or current state is shown with a FILL (a theme token), never with an added border,
// outline or ring ("I found ANOTHER button border. Stop adding them."). This reads every stylesheet the pages and the
// bundled modules use and fails on a state rule that declares a border, an outline colour, or an inset or ring shadow,
// other than: the keyboard focus ring (:focus-visible, :focus), a border colour that is the same as the rule's own
// background (the fill covers the border, nothing shows), and the deliberate exceptions listed here, each with its reason.
test('a selected, active, on or current state is a fill: no state rule adds a border, outline or ring', () => {
  const files = ['public/style.css'];
  for (const dir of ['public/sdk', ...fs.readdirSync(path.join(ROOT, 'modules')).map((m) => `modules/${m}/src`)]) {
    const abs = path.join(ROOT, dir);
    if (!fs.existsSync(abs)) continue;
    for (const f of fs.readdirSync(abs)) if (f.endsWith('.css') && !/-lib-/.test(f)) files.push(`${dir}/${f}`);
  }
  // [selector (whole, as written), why it stays]
  const KEEP = [
    ['.pin.selected[data-cat] .pin-body', 'a map marker (the Maps module): a pin is drawn on the map, not a control; its ring is how a marker is picked out on a busy map'],
    ['.pin.selected .pin-body', 'a map marker, as above'],
    ['.pin[data-cat]:not(.selected) .pin-body', 'a map marker\'s own edge at rest, not the selected state'],
  ];
  const STATE = /\.(on|active|selected|current|is-active|is-on|checked|sel|today)(?![\w-])|\.[\w]+-(?:on|active|current|selected)(?![\w-])|\[aria-(?:pressed|selected|checked|current)(?:=["']?(?:true|page|step)["']?)?\]|:checked/;
  const PROP = /^(border|border-(top|right|bottom|left)|border-(top|right|bottom|left)?-?color|outline|outline-color|box-shadow)$/;
  const bad = [];
  for (const rel of files) {
    const css = fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const decls = m[2].split(';').map((d) => d.trim()).filter(Boolean).map((d) => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]);
      const fill = decls.filter(([k]) => /^background(-color)?$/.test(k)).map(([, v]) => v);
      for (const sel of m[1].split(/,(?![^()]*\))/).map((x) => x.trim().replace(/\s+/g, ' '))) { // a comma inside :is( ) or :not( ) is not a selector break
        if (!STATE.test(sel) || /:focus(-visible|-within)?\b/.test(sel) || KEEP.some(([k]) => k === sel)) continue;
        for (const [k, v] of decls) {
          if (!PROP.test(k)) continue;
          if (/^(0|none|transparent|inherit|initial|unset|currentcolor)(\s|$)/i.test(v)) continue;
          if (k === 'box-shadow' && !/\binset\b|^0 0 0 \d/.test(v)) continue; // a drop shadow or a glow is not a ring
          if (/color$/.test(k) && fill.includes(v)) continue; // the same colour as the fill: nothing shows
          if (k === 'border' && fill.some((f) => v.endsWith(f))) continue;
          bad.push(`${rel}: ${sel} { ${k}: ${v} }`);
        }
      }
    }
  }
  assert.deepEqual(bad, [], `show the state with a fill token, not a border, outline or ring (--selected-bg):\n  ${bad.join('\n  ')}`);
});

test('no Modified, no Update (layout menu): no temporary tab, and nothing of either is left in the page', () => {
  // No temporary tab (plan-shared-workspaces.md, step 3): a shared workspace is a tab while the bar shows it, else none.
  const shared = [{ id: 'labc123', name: 'A' }, { id: 'ldef456', name: 'B' }];
  const tabs = layoutTabs({ bar: ['labc123'], shared, current: 'ldef456', space: 'keep' });
  assert.deepEqual(tabs.map((x) => [x.layout, x.temp === true, x.current]), [['labc123', false, false]], 'one the bar hides has no tab, even while shown');
  assert.ok(!layoutTabs({ bar: ['labc123'], shared, current: 'gone', space: 'keep' }).some((x) => x.temp), 'no tab is temporary');
  // The code: a shared workspace's tab is locked (plan-shared-workspaces.md, step 4), so no layout has a baseline to differ from; the
  // mark, its checks and the canvas's hook for them are gone (GitHub #1509).
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const canvasJs = fs.readFileSync(path.join(ROOT, 'public/canvas.js'), 'utf8');
  assert.ok(!/function updateLayout\(|layout-update/.test(space), 'no Update: there are no layouts of one\'s own to write the canvas over');
  assert.ok(!/layoutBase|layoutModified|setModified|checkModified|placeModified|arrangementChanged|rebaseLayout|layout-modified|layoutDiffers/.test(space), 'no Modified mark in the page');
  assert.ok(!/onArrange/.test(space + canvasJs), 'the canvas no longer reports an arrangement for it');
  assert.ok(!/layout-tab-pin/.test(space), 'no heart to pin a temporary tab');
});

test('the left nav (plan-left-nav-layout.md, step 4; Model 6; plan-left-nav-cards.md, step 3): one drawn piece holding your places, the projects\' card (the project\'s cover card and its workspaces in one) and, in the foot, the fold, the plus (New workspace\'s menu) and Set up, no module rows; on Home and in an aside too, never for a guest or on a phone', () => {
  const piece = fs.readFileSync(path.join(ROOT, 'public/space-nav.js'), 'utf8');
  assert.match(piece, /el\.className = 'space-nav';\n\s*el\.id = 'space-nav';/);
  assert.match(piece, /el\.setAttribute\('aria-label', 'Your places'\);/, 'one nav, named by the column (left-column.js: "Your places and <spaces>")');
  assert.ok(!/spaceNavLabel|space-nav-head/.test(piece), 'no "<space> and workspaces" name and no head band: the project\'s cover card says where you are');
  assert.match(piece, /<div class="space-nav-body">[\s\S]*?<\/div>\n\s*<div class="space-nav-foot">\n\s*<button type="button" class="space-nav-fold" id="space-nav-fold"[^>]*>[\s\S]*?<\/button>\n\s*<button type="button" class="space-nav-add" id="space-nav-add"[^>]*aria-haspopup="menu" aria-expanded="false" hidden>[\s\S]*?<\/button>\n\s*<\/div>`;/, 'the projects\' area, then the foot (the fold button first, then the plus; Configuration is appended after them; no Leave: it is the project card\'s menu, in the drawer too)');
  assert.match(piece, /const list = doc\.createElement\('div'\);\n\s*list\.className = 'space-nav-list';/, 'the workspaces\' place');
  assert.match(piece, /if \(workspaces && workspaces\.parentNode !== list\) list\.append\(workspaces\);/);
  assert.ok(!/space-nav-new|onNewMenu|showNew\b/.test(piece), 'no New workspace row, caret or old handler is left in the piece');
  assert.match(piece, /addButton\.addEventListener\('click', \(\) => onAdd\?\.\(addButton\)\);/, 'the plus opens the menu on a press');
  assert.match(piece, /addButton\.addEventListener\('contextmenu'/, 'right-click and Shift+F10 on the plus open the same menu');
  assert.ok(!/onNew\b/.test(piece) && !/list\.addEventListener\('contextmenu'/.test(piece), 'the plus only opens the menu, and the empty list opens nothing');
  assert.match(piece, /if \(setup && setup\.parentNode !== foot\) foot\.append\(setup\);/, 'Set up (Configuration) goes last in the foot: the fold button precedes it, on screen and in the keyboard\'s order');
  assert.ok(!/foot\.prepend\(setup\)/.test(piece), 'never before the fold button');
  assert.ok(!/style\.(color|background)|#[0-9a-f]{3,6}\b/i.test(piece), 'no colours of its own: the theme\'s, in style.css');
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  // Where it shows (Model 6, Thomas 2026-12-20): for everyone signed in who is not a guest, on Home and in a space, never in an
  // aside's canvas, never a phone; it holds the space's switcher and workspaces only in a space (not Home over it).
  assert.match(space, /const columnPerson = \(\) => Boolean\(me\) && me\.role !== 'guest' && !guestToken && !guestMode;/);
  assert.match(space, /function spaceNavShown\(\) \{\n\s*return columnPerson\(\) && !phoneWidth\(\);/);
  assert.match(space, /const oneBar = \(\) => Boolean\(currentSpace\) && !viewingHome && !guestToken && me\?\.role !== 'guest';/);
  // It sits in #space-body, before #space-area (the strip's row over the work area); a pop-out takes the whole body along.
  assert.match(space, /spaceBodyEl\.prepend\(spaceNav\.el\);/);
  assert.match(space, /win\.document\.body\.appendChild\(spaceBodyEl\);/, 'pop out moves the nav with the canvas');
  assert.match(space, /document\.body\.appendChild\(spaceBodyEl\);/, 'and back');
  const html = fs.readFileSync(path.join(ROOT, 'public/space.html'), 'utf8');
  assert.match(html, /<div class="space-body" id="space-body">[\s\S]*?<div class="space-area" id="space-area">[\s\S]*?<div class="work" id="work">/);
  // No module rows (Thomas, 2026-12-04: what a workspace holds is not actionable in the nav): the nav is the switcher, the
  // workspaces and the foot (fold, plus, Set up or Leave), wide, folded and as the phone drawer.
  const canvasJs = fs.readFileSync(path.join(ROOT, 'public/canvas.js'), 'utf8');
  const styles = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  assert.ok(!/drawModules|data-nav-module|onModule|space-nav-module|navModuleRows/.test(piece), 'the piece draws no module rows');
  assert.ok(!/drawNavModules|syncNavModules|bringModule|navModules|canvas\.bring\(|canvas\.navList\(/.test(space), 'the page draws no module rows under a workspace');
  assert.ok(!/bring\(id\) \{|onUpdate/.test(canvasJs), 'the canvas has no bring() for a row and tells the page of no update');
  assert.ok(!/space-nav-module/.test(styles), 'the stylesheet has no rule for a module row');
  assert.ok(!/export function navModules/.test(fs.readFileSync(path.join(ROOT, 'public/primary-nav.js'), 'utf8')), 'navModules() is gone: only the tab bar reads moduleRows()');
  // The stylesheet: its width token, never at 640px and below, the top bar's breadcrumb not drawn beside it.
  const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  assert.match(css, /--space-nav-w: 248px;/);
  assert.match(css, /\.space-nav \{\n\s*--space-nav-fill: color-mix\(in srgb, var\(--wash-ink\) 14%, var\(--surface-page\)\);[^}]*width: var\(--space-nav-w\);[^}]*background: var\(--space-nav-fill\);/, 'one slightly tinted fill for the whole rail, the projects\' cards straight on it (Thomas, 2026-12-21: no outer card; one colour, the Today band\'s)');
  assert.match(css, /@media \(max-width: 640px\) \{\n\s*\.space-nav \{\n\s*display: none;/, 'no nav on a phone (step 6 draws it as the drawer)');
});

test('the left nav\'s surface (the corrected rail Thomas approved, 2026-12-21, one colour after he tried it): the whole rail one slightly tinted fill with no hairline between its areas; the Today area holding one white card (your places, a divider, All projects), every project\'s card straight on the rail, the foot a white card; no card holding cards; the same inset on both edges, nothing clipped, the scrollbar not drawn; no head band and no switcher', () => {
  const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  const rule = (sel) => { const at = css.indexOf(`\n${sel} {`); assert.ok(at >= 0, `${sel} is a rule`); return css.slice(at, css.indexOf('}', at)); };
  const nav = rule('.space-nav');
  assert.ok(!/padding|gap|box-shadow/.test(nav), 'the column has no inner padding or gap: its areas meet, parted by their colour and a divider');
  const band = rule('.space-nav > .space-nav-today');
  assert.ok(!/background|border(-(top|bottom|left|right))?:/.test(band), 'the Today area is on the rail\'s one fill, with no hairline under it (Thomas, 2026-12-21: "remove the bottom border and make the project area the same color as the top")');
  assert.ok(!/border-radius|box-shadow/.test(band), 'an area, not a card');
  const card = rule('.space-nav-today-card');
  assert.match(card, /border-radius: var\(--radius-large\);[^}]*background: var\(--surface-card\);[^}]*box-shadow: var\(--nav-card-shadow\);/, 'your places and All projects: one white card, small corners, the cards\' shadow');
  assert.match(rule('.space-nav-divider'), /height: 1px;[^}]*background: var\(--border\);/, 'a neutral divider before All projects');
  const foot = rule('.space-nav-foot');
  assert.match(foot, /border-radius: var\(--radius-large\);[^}]*background: var\(--surface-card\);[^}]*box-shadow: var\(--nav-card-shadow\);/, 'the foot: a white card at the bottom');
  assert.ok(!/border-top|border-bottom/.test(foot), 'no band edge on the foot');
  const body = rule('.space-nav-body');
  assert.ok(!/background|border(-(top|bottom|left|right))?:/.test(body), 'the projects\' area is on the rail\'s one fill, no colour or edge of its own');
  assert.match(css, /\.topbar \.links > \.space-nav\.space-nav-drawer:not\(\[hidden\]\) \{[^}]*background: var\(--space-nav-fill\);/, 'the phone drawer is the same one fill');
  assert.match(css, /\.space-nav-spaces \{\n\s*--space-ring: var\(--space-nav-fill\);/, 'a mark\'s ring is the rail\'s fill');
  assert.ok(!/border-radius|box-shadow/.test(body), 'the projects\' area is not a card (no card holding cards)');
  assert.match(body, /overflow-x: hidden;\n\s*overflow-y: auto;/, 'the projects\' area scrolls as one (decision 15)');
  assert.match(body, /padding: var\(--space-2\);[^}]*scrollbar-width: none;/, 'the scrollbar is not drawn: the cards are inset --space-2 on both edges, nothing clipped at the right');
  assert.ok(!/scrollbar-gutter/.test(body), 'no gutter: it would eat the padding on both edges');
  assert.match(css, /\n\.space-nav-body::-webkit-scrollbar \{\n\s*display: none;/, 'not drawn in WebKit either');
  assert.ok(!/space-nav-allcard/.test(css), 'All projects is a row of the Today card, not a card of its own');
  assert.ok(!/\.space-nav-project\b|\.space-nav-projects\b/.test(css), 'no Projects heading row: All projects carries the count');
  const current = rule('.space-nav-current-list > .sdk-space-card');
  assert.ok(!/background|box-shadow|border-radius/.test(current), 'in a project the project\'s card is a card like any other on the area (the shared card\'s surface, radius and shadow)');
  assert.match(css, /\.space-nav\.space-nav-folded \.space-nav-current-list > \.sdk-space-card \{[^}]*background: var\(--surface-card\);[^}]*box-shadow: var\(--nav-card-shadow\);/, 'folded, still a small card');
  assert.ok(!/\.space-nav-head|\.space-nav-pick|\.space-nav-idle|\.space-nav[^{,]*\.space-switcher-caret/.test(css), 'no head band, chooser or switcher rules left for the column');
  const piece = fs.readFileSync(path.join(ROOT, 'public/space-nav.js'), 'utf8');
  assert.ok(!/space-switcher|space-nav-pick|pickButton|showChooser|showProject/.test(piece), 'the dropdown switcher is gone from the column (plan-left-nav-cards.md, decision 5)');
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const made = space.slice(space.indexOf('const spaceNav = createSpaceNav({'), space.indexOf('spaceBodyEl.prepend(spaceNav.el);'));
  assert.ok(made.length > 50 && !/onPick: \(from\) => openSpaceSwitcher/.test(made), 'no "Choose a <space>" press');
});

test('the left nav folds (plan-left-nav-layout.md, step 5; decisions 2 and 9): the nav strip of icons, the start by the width until the person chooses, one key for every space written only by a press', () => {
  // Pure: the stored choice, the start rule and the button's words.
  assert.equal(NAV_KEY, 'app.spaceNav');
  assert.equal(NAV_FOLD_QUERY, '(min-width: 641px) and (max-width: 1200px)', 'a narrow desktop window: wider than a phone, up to 1200px');
  assert.equal(readNavFold(null), null, 'nothing stored: no choice');
  assert.equal(readNavFold('{"folded":true}'), true);
  assert.equal(readNavFold('{"folded":false}'), false);
  assert.equal(readNavFold({ folded: true }), true);
  for (const bad of ['', 'nope', '{', '{"folded":"yes"}', '{}', '[]', 'true', '1', 'null', { folded: 1 }]) assert.equal(readNavFold(bad), null, `not a choice: ${JSON.stringify(bad)}`);
  assert.equal(navFolded({ choice: null, narrow: true }), true, 'no choice, 641 to 1200px: folded');
  assert.equal(navFolded({ choice: null, narrow: false }), false, 'no choice, wider: open');
  assert.equal(navFolded({ choice: false, narrow: true }), false, 'the choice beats the width (open on a narrow window)');
  assert.equal(navFolded({ choice: true, narrow: false }), true, 'and folded on a wide one');
  assert.equal(navFolded(), false);
  assert.equal(foldWords(false), 'Collapse the left nav');
  assert.equal(foldWords(true), 'Expand the left nav');
  const piece = fs.readFileSync(path.join(ROOT, 'public/space-nav.js'), 'utf8');
  // The key is written in one place, the press; the start and the width only read it.
  assert.equal((piece.match(/setItem\(/g) || []).length, 1, 'one write of the key');
  const press = piece.slice(piece.indexOf("foldButton.addEventListener('click'"), piece.indexOf('paintFold();\n  watch('));
  assert.match(press, /store\(\)\?\.setItem\(NAV_KEY, JSON\.stringify\(\{ folded: next \}\)\); \} catch/, 'the press writes { folded }, in a try');
  assert.match(press, /foldButton\.focus\(\);/, 'the keyboard stays on the button');
  assert.match(piece, /try \{ return readNavFold\(store\(\)\?\.getItem\(NAV_KEY\) \?\? null\); \} catch \{ return null; \}/, 'reading is wrapped too');
  assert.match(piece, /function followWidth\(\) \{\n\s*if \(choice\(\) === null\) setFolded\(narrow\(\)\);/, 'the width decides only with no choice kept');
  assert.match(piece, /query\.addEventListener\?\.\('change', followWidth\);/, 'and follows the window as it changes');
  assert.match(piece, /foldButton\.setAttribute\('aria-expanded', String\(!folded\)\);/);
  assert.match(piece, /el\.classList\.toggle\('space-nav-folded', foldedNow\(\)\);/);
  assert.match(piece, /const foldedNow = \(\) => folded && !drawer;/, 'never folded as the phone drawer');
  // Folded, every control names itself with the shared tooltip; the browser's own title is held back.
  assert.match(piece, /b\.dataset\.tip = words;/);
  assert.match(piece, /b\.removeAttribute\('title'\);/);
  // The page: the canvas takes the width through its own resize path; the nav follows the window it is in (popped out).
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  assert.match(space, /function spaceNavFolded\(\) \{\n\s*paintSetupTool\(\);\n\s*canvas\.resized\(\);\n\s*applyLayout\(\);\n\}/);
  assert.match(space, /onFold: \(\) => spaceNavFolded\(\),/);
  assert.match(space, /spaceNav\.watch\(spaceNav\.el\.ownerDocument\.defaultView\);/);
  assert.match(space, /if \(inNav && !spaceNav\.isFolded\(\)\) delete setupTool\.dataset\.tip; else setupTool\.dataset\.tip = label;/, 'Set up names itself with the tooltip in the folded nav');
  assert.match(space, /side\.dataset\.count = /, 'the faces\' button carries the count the folded nav shows');
  assert.ok(!/app\.spaceNav/.test(space), 'the page never touches the key itself');
  // The stylesheet: the width token, the strip, nothing at a phone's width.
  const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  assert.match(css, /--space-nav-w-folded: 56px;/);
  assert.match(css, /\.space-nav\.space-nav-folded \{\n\s*width: var\(--space-nav-w-folded\);/);
  const hides = css.slice(css.indexOf('.space-nav.space-nav-folded .core-label,'), css.indexOf('display: none;', css.indexOf('.space-nav.space-nav-folded .core-label,')));
  for (const sel of ['.core-label', '.layout-tab-menu']) assert.ok(hides.includes(sel), `folded, ${sel} is not drawn`);
  assert.match(fs.readFileSync(path.join(ROOT, 'public/sdk/system.css'), 'utf8'), /\.is-folded \.sdk-space-card-menu \{ display: none; \}/, 'nor a card\'s menu button');
  assert.match(css, /\.space-nav\.space-nav-folded \.space-nav-list > \.layout-tabs > \.layout-tab-side > \.tab-faces \{\n\s*display: none;/, 'no faces folded');
  assert.match(css, /\.space-nav\.space-nav-folded \.space-nav-list > \.layout-tabs > \.layout-tab-side::after \{\n\s*content: attr\(data-count\);/, 'a count instead');
  assert.match(piece, /for \(const ul of \[\.\.\.lists, current\.firstElementChild, temporaryEl\.firstElementChild\]\.filter\(Boolean\)\) ul\.classList\.toggle\('is-folded', foldedNow\(\)\);/, 'the cover cards, the deck and the project\'s card fold with it (marks and initials)');
  const block = css.slice(css.indexOf('/* space-nav:start'), css.indexOf('/* space-nav:end */'));
  assert.ok(!/#[0-9a-f]{3,8}\b|rgba?\(/i.test(block), 'the left nav\'s colours are the theme\'s tokens');
  assert.ok(!/@media[^{]*max-width: 640px[^{]*\{[^}]*space-nav-folded/.test(css), 'no fold rule at a phone\'s width');
});

test('the nav\'s foot and the Configuration panel (Thomas, 2026-12-04): the fold button at the foot\'s start, the plus, then Configuration; the panel opens beside the left nav, not at the window\'s right edge', () => {
  const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const rule = (sel) => { const at = css.indexOf(`\n${sel} {\n`); assert.ok(at >= 0, `${sel} has a rule`); return css.slice(at, css.indexOf('}', at)); };
  // (a) The fold first: nothing pushes it to the end any more, and Configuration fills the rest of the row.
  const fold = rule('.space-nav-foot > .space-nav-add'); // the fold button and the plus share one rule
  assert.match(css, /\n\.space-nav-foot > \.space-nav-fold,\n\.space-nav-foot > \.space-nav-add \{/, 'the fold button and the plus are the same size');
  const piece = fs.readFileSync(path.join(ROOT, 'public/space-nav.js'), 'utf8');
  assert.ok(piece.indexOf('id="space-nav-fold"') < piece.indexOf('id="space-nav-add"'), 'in the page the fold comes first, then the plus (Configuration is appended after them)');
  assert.ok(!/space-nav-leave|leaveButton|showLeave|onLeave/.test(piece), 'no Leave in the foot: the project card\'s menu holds it, wide and in the drawer (plan-left-nav-cards.md, "Phone")');
  assert.ok(!/margin-left: auto/.test(fold), 'the fold button is not pushed to the foot\'s end');
  assert.match(rule('.space-nav-foot > .space-nav-setup'), /flex: 1 1 auto;/, 'Configuration fills the row after it');
  assert.ok(!/\sorder:/.test(fold) && !/row-reverse|column-reverse/.test(rule('.space-nav-foot')), 'the order on screen is the order in the page, so the keyboard follows it');
  // (b) The panel's left edge is the nav's right edge (open or folded), not the window's right edge.
  const panel = rule('.space-setup');
  assert.match(panel, /left: var\(--setup-left, 0px\);/, 'anchored to --setup-left');
  assert.ok(!/\n\s*right: 0;/.test(panel), 'not anchored to the window\'s right edge');
  assert.match(panel, /width: min\(640px, calc\(100vw - var\(--setup-left, 0px\)\)\);/, '640px (roomier, Thomas 2026-12-11; plan-settings-cleanup.md said 420), never past the window');
  assert.match(space, /const left = navEl\.ownerDocument === document && navEl\.parentNode === spaceBodyEl && navEl\.getClientRects\(\)\.length \? navEl\.getBoundingClientRect\(\)\.right : 0;\n\s*spaceSetup\.el\.style\.setProperty\('--setup-left', /, 'placeSetupSide sets it from the nav\'s right edge');
  assert.match(space, /setupHeaderWatch\.observe\(spaceNav\.el\);/, 'and follows a fold');
  assert.match(css, /@media \(prefers-reduced-motion: no-preference\) and \(min-width: 641px\) \{\n\s*\.space-setup:not\(\[hidden\]\) \{\n\s*animation: space-setup-in/, 'it slides in from the nav only when motion is welcome, never on a phone');
  const phone = css.slice(css.indexOf('@media (max-width: 640px) {\n  .space-setup {'));
  assert.match(phone.slice(0, phone.indexOf('}')), /left: 0;\n\s*width: 100vw;/, 'on a phone it is still the full-screen sheet');
});

test('the phone drawer (plan-left-nav-cards.md, "Phone", step 5; plan-left-nav-layout.md, decision 8): the same column in the menu, in and out of a project, Leave on the project card\'s menu, never folded; the phone menu lists no spaces of its own; a workspace picked there sets the tab bar, which reads the one module order', () => {
  // The one order rule: the phone's tab bar reads moduleRows() (a guest and an aside have a tab bar too); the drawer lists no
  // modules, a workspace picked in it sets what the tab bar shows.
  const builtin = [{ id: 'chat', name: 'Chat', icon: 'comments', order: 10 }, { id: 'conference', name: 'Conference', icon: 'video', order: 5 }];
  const modules = [{ id: 'travel', name: 'Itinerary', icon: 'suitcase' }, { id: 'dest:calendar', name: 'Calendar', icon: 'calendar-days' }, { id: 'todo', name: 'To-do', icon: 'list-check' }];
  const inputs = { builtin, modules, open: ['chat', 'dest:calendar'], current: 'dest:calendar', unread: { todo: 2 } };
  assert.deepEqual(moduleRows(inputs).map((r) => r.id), ['conference', 'chat', 'travel', 'dest:calendar', 'todo'], 'a composite (the Calendar, the Map) is a row in its main\'s place');
  assert.deepEqual(moduleRows({ ...inputs, guest: true, aside: true }).map((r) => r.id), ['conference', 'chat', 'travel', 'dest:calendar', 'todo'], 'no gate: a guest\'s and an aside\'s tab bar');
  assert.deepEqual(moduleRows({ ...inputs, modules: [{ id: 'dest:Bad', name: 'x' }, { id: 'nope:calendar', name: 'y' }] }).map((r) => r.id), ['conference', 'chat'], 'only dest:<id> besides a module\'s id');
  // The piece: a drawer mode that never folds and never writes the key.
  const piece = fs.readFileSync(path.join(ROOT, 'public/space-nav.js'), 'utf8');
  assert.match(piece, /function setDrawer\(on\) \{/);
  assert.match(piece, /el\.classList\.toggle\('space-nav-drawer', drawer\);/);
  const setDrawer = piece.slice(piece.indexOf('function setDrawer('), piece.indexOf('function followWidth('));
  assert.ok(!/setItem|onFold/.test(setDrawer), 'the drawer writes no key and tells of no fold');
  // One shared drawer for every page that draws the column (left-column.js columnDrawer): the column into the menu (the registry's
  // right zone) on a phone and out of it wider; the menu told (setMenuNav) with the open project's name, '' out of one.
  const column = fs.readFileSync(path.join(ROOT, 'public/left-column.js'), 'utf8');
  const drawerFn = column.slice(column.indexOf('export function columnDrawer('), column.indexOf('export function placeChoiceNow('));
  assert.match(drawerFn, /nav\.register\(\{ id: 'space-nav', bar: 'primary', zone: 'right', group: 'menu-where', order: 1\.5, element: spaceNav\.el, visible \}\)/, 'first in the menu after the environment\'s name');
  assert.match(drawerFn, /nav\.unregister\('space-nav'\);/);
  assert.match(drawerFn, /spaceNav\.setDrawer\(drawer\);\n\s*setMenuNav\(\{ drawer, name: drawer \? name : '' \}\);/);
  // The space page: on a phone wherever the column would be drawn wider (Home and a project), never a guest or an aside, and not
  // while Set up's name input is the top bar's.
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  assert.match(space, /function spaceDrawerShown\(\) \{\n\s*return columnPerson\(\) && phoneWidth\(\) && !\(settingUp && hasOwnerRights\(me\)\);/, 'on a phone where the column would be drawn wider: Home, a project and an aside; never a guest; and not while Set up\'s name input is the top bar\'s');
  const sync = space.slice(space.indexOf('\nsyncSpaceNav = () => {'), space.indexOf('\nsyncSpaceNav();'));
  assert.match(sync, /setColumnDrawer\(drawer, \{ name: held \? spaceName : '', visible: \(\) => spaceDrawerShown\(\) \}\);/, 'the menu button carries the project\'s name in a project, nothing out of one');
  assert.match(sync, /const host = held \|\| !homeBodyEl \? spaceBodyEl : homeBodyEl;/, 'wider: in #space-body in a space, beside Home in #home-body otherwise (Model 6)');
  assert.match(sync, /if \(!drawer && \(spaceNav\.el\.parentNode !== host \|\| host\.firstElementChild !== spaceNav\.el\)\) host\.prepend\(spaceNav\.el\);/, 'back first in its row, wider');
  assert.ok(!/showLeave|onLeave: \(\) => leaveSpace|DRAWER_TOOL|setMenuNav/.test(space), 'no Leave in the drawer\'s foot (the card\'s menu holds it) and no second drawer tool');
  assert.match(space, /openMenu: \(\) => \[\{ icon: 'right-from-bracket', label: `Leave \$\{word\('space'\)\}`, onPick: \(\) => leaveSpace\(\) \}\],/, 'Leave <space word> on the project card\'s menu, wide and in the drawer, with its question on a call');
  // The Calendar, To-do and Map pages: the same drawer on a phone, back beside the parts wider.
  const dest = fs.readFileSync(path.join(ROOT, 'public/destination.js'), 'utf8');
  assert.match(dest, /mountPageColumn\(/);
  const pageColumn = column.slice(column.indexOf('export function mountPageColumn('));
  assert.match(pageColumn, /const setDrawer = columnDrawer\(column\);/);
  assert.match(pageColumn, /setDrawer\(drawer, \{ visible: \(\) => phoneQuery\.matches \}\);/);
  assert.match(pageColumn, /phoneQuery\.addEventListener\('change', place\);/);
  // A workspace picked in the drawer: shown (the press wider than a phone: pressLayoutTab, which writes the last layout), and
  // the drawer closes with the keyboard back on the menu button.
  assert.match(space, /pressLayoutTab\(button\.dataset\.layoutTab, button\);\n\s*\/\/[^\n]*\n\s*if \(spaceNav\.isDrawer\(\)\) closeNavMenu\(\{ focus: true \}\);\n\s*else if \(button\.isConnected\) button\.focus\(\);/);
  assert.match(space, /if \(remember\) rememberLayout\(id\);/);
  assert.match(space, /if \(id === currentLayoutTab && hasMenu\(id\) && !spaceNav\.isDrawer\(\)\) \{ canvas\.openMenu\(/, 'in the drawer the shown workspace\'s chevron opens the page\'s entries (the canvas draws no menu on a phone)');
  assert.match(space, /new ResizeObserver\(\(\) => \{ if \(fitTabSides\(\)\) nav\.draw\('primary'\); \}\)\.observe\(layoutTabsEl\);/, 'its faces and chevrons measured again whenever the row\'s width changes: the drawer opened, the nav folded or opened (restore-layout checks it drawn)');
  // The menu: no spaces of its own; home, the destinations and New leave it beside the drawer; the button names the project.
  const brand = fs.readFileSync(path.join(ROOT, 'public/brand.js'), 'utf8');
  assert.ok(!/refreshMenuSpaces|menu-space-/.test(brand), 'the phone menu\'s space entries are gone: the drawer\'s cards replace them');
  assert.equal((brand.match(/&& !menuDrawer/g) || []).length, 3, 'home, the destinations and New <space>');
  assert.match(brand, /export function setMenuNav\(\{ drawer = false, name = '' \} = \{\}\) \{/);
  assert.match(brand, /toggle\.setAttribute\('aria-label', menuNavNote \? `\$\{menuNavName\}, \$\{menuNavNote\}\. Menu` : `\$\{menuNavName\}\. Menu`\);/);
  assert.match(brand, /if \(named && left && left\.nextElementSibling !== toggle\) left\.after\(toggle\);/, 'after the logo, so the keyboard goes as the row reads');
  assert.match(brand, /export function closeNavMenu\(\{ focus = false \} = \{\}\) \{/);
  assert.match(brand, /if \(event\.key === 'Escape' && isOpen\(\) && !event\.defaultPrevented\)/, 'an Escape the drawer took (All projects closing) leaves the menu open');
  // The stylesheet: shown on a phone as the drawer, from the left edge down to the tab bar, scrolling inside; no fold there, no
  // empty foot out of a project.
  const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  const block = css.slice(css.indexOf('/* space-nav:start'), css.indexOf('/* space-nav:end */'));
  assert.match(block, /\.topbar \.links > \.space-nav\.space-nav-drawer:not\(\[hidden\]\) \{\n\s*display: flex;/);
  assert.match(block, /\.space-nav\.space-nav-drawer > \.space-nav-foot > \.space-nav-fold \{\n\s*display: none;/, 'no fold button in the drawer');
  assert.match(block, /\.space-nav\.space-nav-drawer > \.space-nav-foot:not\(:has\(> :is\(\.space-nav-add, \.space-nav-add-space\):not\(\[hidden\]\)\)\) \{\n\s*display: none;/, 'no empty foot: drawn only with the plus or "+ New <space>" in it');
  assert.ok(!/space-nav-leave/.test(css), 'no rule for a Leave in the foot');
  assert.match(block, /\.topbar\.menu-open nav\.links:has\(> \.space-nav-drawer:not\(\[hidden\]\)\) \{[^}]*left: 0;[^}]*max-height: calc\(100dvh - 100% - var\(--bar-h\)[^}]*overflow-y: auto;/);
});

test('the left nav\'s Find (plan-left-nav-cards.md, step 6): from 30 projects, by name; the shared search field; folded and a phone\'s drawer follow the same piece', () => {
  assert.equal(FIND_FROM, 30, 'not drawn until 30 projects (Thomas, 2026-12-21)');
  const names = ['Linden Bakery', 'Café Lisboa', 'Portugal', 'Zürich'];
  const hits = (q) => names.filter((x) => findMatches(x, q));
  assert.deepEqual(hits(''), names, 'cleared: everything back');
  assert.deepEqual(hits('CAFE'), ['Café Lisboa'], 'case and accent aside');
  assert.deepEqual(hits('zurich'), ['Zürich']);
  assert.deepEqual(hits('xyz'), [], 'no match: none (the column says "No project matches")');
  const piece = fs.readFileSync(path.join(ROOT, 'public/space-nav.js'), 'utf8');
  assert.match(piece, /<input type="search" id="space-nav-find"/);
  assert.match(piece, /const on = total >= FIND_FROM && !foldedNow\(\);/, 'shown from 30, never folded');
  assert.match(piece, /doc\.activeElement === findInput,/, 'the order is held while the field has focus');
  assert.match(piece, /event\.key !== 'Escape' \|\| !findInput\.value/, 'Escape clears');
  const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  assert.match(css, /\.space-nav\.space-nav-folded :is\([^)]*\.space-nav-find, \.space-nav-nomatch/, 'no field folded');
});

console.log(`check-nav: OK (${n} tests)`);
