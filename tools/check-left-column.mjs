#!/usr/bin/env node
// The one left column (documentation/plans/plan-top-level-models.md, Model 6; Thomas, 2026-12-20): your places above, one
// project below, on Home, the Calendar, To-do and Map pages and in a space. Runs in node: the pure parts (public/space-nav.js,
// public/primary-nav.js) and the wiring as the code reads (space.js, destination.js, left-column.js, brand.js, profile).
//   - your places: Today always; Calendar and To-do on until the person turns them off; Map and any other off until they turn
//     it on; only what GET /api/destinations lists (so only what they may open); in that order; Today's count from the read;
//   - the choice is kept in this browser (app.columnPlaces), set on the profile's Look section, read by the column and the
//     phone menu;
//   - no project open on Home and the destination pages: "Choose a <space>", nothing remembered; the mark "N other need you";
//   - the switcher's menu: every space with its status (a call live, late, needs you), All <spaces>, New, Leave;
//   - the profile menu has no destination lines; the Spaces slot leaves the top bar while the column is drawn.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const nav = await import(pathToFileURL(path.join(ROOT, 'public/space-nav.js')).href);
const primary = await import(pathToFileURL(path.join(ROOT, 'public/primary-nav.js')).href);

let n = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    n++;
  } catch (err) {
    failed++;
    console.error(`check-left-column: ${name}\n  ${err.message}`);
  }
}

const DESTS = [
  { id: 'calendar', name: 'Calendar', icon: 'calendar-days', href: '/calendar' },
  { id: 'map', name: 'Map', icon: 'map', href: '/map' },
  { id: 'todo', name: 'To-do', icon: 'list-check', href: '/todo' },
];

test('your places: Today always, Calendar and To-do on at first, Map off at first, in the order Today, Calendar, To-do, Map', () => {
  const { columnPlaces, placeOn, PLACES_ON_FIRST } = nav;
  assert.deepEqual(PLACES_ON_FIRST, ['calendar', 'todo']);
  assert.equal(placeOn('today', { today: false }), true, 'Today cannot be turned off');
  assert.equal(placeOn('calendar', {}), true);
  assert.equal(placeOn('todo', {}), true);
  assert.equal(placeOn('map', {}), false);
  assert.equal(placeOn('weather', {}), false, 'any other place is off at first');
  assert.deepEqual(columnPlaces({ destinations: DESTS }).map((p) => p.id), ['today', 'calendar', 'todo']);
  assert.deepEqual(columnPlaces({ destinations: DESTS, choice: { map: true, calendar: false } }).map((p) => p.id), ['today', 'todo', 'map']);
  assert.deepEqual(columnPlaces({ destinations: DESTS, choice: { map: true } }).map((p) => p.label), ['Today', 'Calendar', 'To-do', 'Map']);
});

test('your places: only what GET /api/destinations lists, a malformed one left out; Today counts what needs you; the current one marked', () => {
  const { columnPlaces } = nav;
  assert.deepEqual(columnPlaces({ destinations: [] }).map((p) => p.id), ['today'], 'nothing listed: Today alone');
  assert.deepEqual(columnPlaces({ destinations: [{ id: 'x y', name: 'Bad', href: '/x' }, { id: 'todo', name: 'To-do', href: 'https://elsewhere' }, null] }).map((p) => p.id), ['today']);
  const got = columnPlaces({ destinations: DESTS, needs: 5, current: 'calendar' });
  assert.equal(got[0].count, 5);
  assert.equal(got[0].href, '/');
  assert.deepEqual(got.filter((p) => p.current).map((p) => p.id), ['calendar']);
  assert.equal(columnPlaces({ needs: null })[0].count, 0, 'no count before the read');
  assert.ok(got.slice(1).every((p) => p.count === 0), 'only Today has a count: no new read for the others');
});

test('the choice is kept in this browser, under one key, and only booleans for a place id are read', () => {
  const { readPlaceChoice, PLACES_KEY } = nav;
  assert.equal(PLACES_KEY, 'app.columnPlaces');
  assert.deepEqual(readPlaceChoice(null), {});
  assert.deepEqual(readPlaceChoice('{'), {});
  assert.deepEqual(readPlaceChoice('[]'), {});
  assert.deepEqual(readPlaceChoice('{"map":true,"calendar":false,"todo":"yes","Bad Id":true}'), { map: true, calendar: false });
});

test('the mark: how many other spaces need you, never the open one', () => {
  const { otherNeedWords } = nav;
  const rows = [{ id: 'k', needs: 2 }, { id: 'l', needs: 1 }, { id: 'p', needs: 0 }];
  assert.equal(otherNeedWords(rows), '2 other need you');
  assert.equal(otherNeedWords(rows, 'k'), '1 other needs you');
  assert.equal(otherNeedWords([{ id: 'p', needs: 0 }]), '');
  assert.equal(otherNeedWords(null), '');
  assert.ok(!('LAST_SPACE_KEY' in nav) && !('readLastSpace' in nav), 'no project is remembered (Thomas, 2026-12-20: no project open means the dashboard)');
});

test('the switcher\'s status for a space: a call live, then late, then needs you', () => {
  const { spaceStatusWords } = primary;
  const needs = [{ why: 'overdue', space: { id: 'k' } }, { why: 'due', space: { id: 'k' } }, { why: 'overdue', space: { id: 'l' } }];
  assert.equal(spaceStatusWords({ id: 'k', inCall: 2, needs: 2 }, needs), 'Call live');
  assert.equal(spaceStatusWords({ id: 'k', inCall: 0, needs: 2 }, needs), '1 late');
  assert.equal(spaceStatusWords({ id: 'p', needs: 1 }, needs), '1 needs you');
  assert.equal(spaceStatusWords({ id: 'p', needs: 3 }, []), '3 need you');
  assert.equal(spaceStatusWords({ id: 'q', needs: 0 }, needs), '');
  assert.equal(spaceStatusWords(null), '');
});

test('the wiring: one piece, drawn on Home and in a space by space.js and on the destination page by destination.js, filled by left-column.js', () => {
  const piece = read('public/space-nav.js');
  assert.match(piece, /export function createSpaceNav\(\{ doc = document, onAdd = null, onFold = null, onLeave = null, onPlace = null, onPick = null \} = \{\}\)/);
  assert.match(piece, /places\.setAttribute\('aria-label', 'Your places'\);/);
  assert.match(piece, /el\.prepend\(places, project\);/, 'your places and the project\'s heading sit above the head');
  assert.ok(!/style\.(color|background)|#[0-9a-f]{3,6}\b/i.test(piece), 'no colours of its own');
  const column = read('public/left-column.js');
  assert.match(column, /api\('GET', `\/api\/today/, 'the counts and the mark come from the person\'s own Today read');
  assert.ok(!/\/api\/(?!today)[a-z]/.test(column.replace(/\/api\/destinations/g, '')), 'no other read');
  assert.match(column, /label: `Choose \$\{word\('space', \{ a: true \}\)\}`/, 'no project open: "Choose a <space>"');
  assert.ok(!/localStorage\.setItem/.test(column), 'the column writes nothing');
  const space = read('public/space.js');
  assert.match(space, /leftColumn = wireLeftColumn\(spaceNav, \{/);
  assert.match(space, /const homeBodyEl = document\.getElementById\('home-body'\);/);
  assert.match(read('public/space.html'), /<div class="home-body" id="home-body">\n\s*<div class="page-scroll" id="page-scroll">/, 'Home\'s row: the column, then the page that scrolls');
  assert.match(space, /document\.addEventListener\('app:all-spaces'/, 'All <spaces> shows Home\'s cards without dropping a call');
  const dest = read('public/destination.js');
  assert.match(dest, /if \(spaceId \|\| embedded \|\| guestMode\) return;/, 'the destination page draws it only opened on its own, never a space\'s view or a guest\'s');
  assert.match(dest, /wireLeftColumn\(column, \{ current: \(\) => destId, open: \(\) => '', holds: \(\) => false \}\);/);
  assert.match(read('public/destination.html'), /<div class="dest-body" id="dest-body"><\/div>/);
});

// Thomas, 2026-12-20: Calendar pressed in the column from inside a space opened the old page over everything (its own top bar
// with "Back to <space>", the Spaces slot, no column). A place opened while present in a space shows beside the one column.
test('a place pressed while present in a space: its page beside the column in Home\'s row, never the full-page overlay', () => {
  const html = read('public/space.html');
  const homeRow = html.slice(html.indexOf('<div class="home-body" id="home-body">'), html.indexOf('<template id="space-choice">'));
  assert.match(homeRow, /<iframe class="place-frame" id="place-frame" title="Place" hidden><\/iframe>\n\s*<\/div>/, 'the place frame is in Home\'s row, after the page that scrolls');
  const space = read('public/space.js');
  const go = space.slice(space.indexOf('function goToPlace('), space.indexOf('function showPlace('));
  assert.match(go, /if \(currentSpace && !guestMode\) showPlace\(id, href\);\n\s*else openDestination\(href\);/, 'present in a space: the place frame; present nowhere: the page itself');
  assert.match(go, /hidePlace\(\);/, 'Today puts Home back in the row');
  const show = space.slice(space.indexOf('function showPlace('), space.indexOf('function hidePlace('));
  assert.match(show, /\$\('place-frame'\)\.src = `\$\{path\}\?from=space`;/);
  assert.match(show, /\$\('page-scroll'\)\.hidden = true;/);
  assert.ok(!/openOverlay\(/.test(show), 'never the full-page overlay');
  assert.match(space, /current: \(\) => placeShown \|\| /, 'the column marks the place shown');
  const openPage = space.slice(space.indexOf("document.addEventListener('app:open-page'"), space.indexOf("document.addEventListener('app:enter-space'"));
  assert.ok(openPage.indexOf("kind === 'destination'") > -1 && openPage.indexOf('showPlace(place, href)') < openPage.indexOf('openOverlay(href)'), 'a destination asked for over the space is a place, before any overlay');
  assert.match(space, /function openLinked\(link\) \{[\s\S]*?if \(place\) showPlace\(place, link\.dataset\.destination\);\n\s*else openOverlay\(href\);/, 'the phone menu\'s destinations are places too');
  for (const at of ['function returnToCanvas() {\n  if (!entered) return;\n  hidePlace();', 'viewingHome = false; // no space left to show home over\n  hidePlace();', 'viewingHome = false; // every way into a space (join, a pull, an invitation, a reload) lands here\n  hidePlace();']) {
    assert.ok(space.includes(at), `the place leaves the row: ${at.split('\n')[0]}`);
  }
  const dest = read('public/destination.js');
  assert.match(dest, /return embedded && window\.frameElement\?\.id === 'place-frame';/);
  assert.match(dest, /const withoutTopbar = \(Boolean\(spaceId\) && embedded\) \|\| inPlaceFrame;/, 'in the place frame the space page\'s bar is the one bar: no second bar, no Back');
  assert.match(dest, /if \(!withoutTopbar\) wireOverlayBack\(\);/);
  assert.match(read('public/style.css'), /\.place-frame \{\n\s*flex: 1;/);
});

test('the switcher\'s menu, the profile menu and the top bar', () => {
  const brand = read('public/brand.js');
  const sw = brand.slice(brand.indexOf('export async function openSwitcher('), brand.indexOf('let menuSpaceIds'));
  assert.match(sw, /Promise\.all\(\[presenceNow\(\), todayNow\(\)\]\)/, 'the statuses come from the same Today read');
  assert.match(sw, /label: `All \$\{envWord\('space', \{ many: true \}\)\}`, onPick: showAllSpaces/);
  assert.ok(sw.indexOf('All ${envWord') < sw.indexOf('New ${envWord') && sw.indexOf('New ${envWord') < sw.indexOf('Leave ${word'), 'All, then New, then Leave');
  assert.ok(!/Global Calendar|profileDestinationLabel/.test(brand), 'no destination lines in the profile menu');
  assert.match(brand, /visible: \(\) => wide\(\) && signedIn\(\) && !inSpace && !pageTabsInBar && !columnOn \}\);/, 'the Spaces slot leaves the bar beside the column');
  const profile = read('public/profile.js');
  assert.match(profile, /api\('GET', '\/api\/destinations'\)/, 'the profile offers only the places the person may open');
  assert.match(profile, /localStorage\.setItem\(PLACES_KEY, JSON\.stringify\(next\)\)/);
  assert.match(read('public/profile.html'), /<h4 class="sdk-section-title" id="places-title">Left column<\/h4>/);
});

if (failed) {
  console.error(`check-left-column: ${failed} failed, ${n} passed`);
  process.exit(1);
}
console.log(`check-left-column: OK (${n} tests)`);
