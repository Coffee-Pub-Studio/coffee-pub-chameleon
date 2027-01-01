#!/usr/bin/env node
// The one left column (documentation/plans/plan-top-level-models.md, Model 6; Thomas, 2026-12-20): your places above, one
// project below, on Home, the Calendar, To-do and Map pages and in a space. Runs in node: the pure parts (public/space-nav.js,
// public/primary-nav.js) and the wiring as the code reads (space.js, destination.js, left-column.js, brand.js, profile).
//   - your places: Today always; Calendar and To-do on until the person turns them off; Map and any other off until they turn
//     it on; only what GET /api/destinations lists (so only what they may open); in that order; Today's count from the read;
//   - the choice is kept in this browser (app.columnPlaces), set on the profile's Look section, read by the column and the
//     phone menu;
//   - the Today card: your places (Search is the header's box, check-search-window's), then All projects with "N need you", last, in and out of a project (selected out of one, where
//     Today would be; a press shows Home's cards); the projects as cards (plan-left-nav-cards.md, step 3): out of a project "Needs you" over the big cards of the projects that need the person or have a call live, "Everything else" over the deck: one card
//     style, its size the only cue (Thomas, 2026-12-22), the deck's first medium, the others short (hover, focus or a tap shows only that row medium, the rows above it unmoved), + New <space>, and "You can join" (join, ask, withdraw);
//     in a project All projects (opens that view in place) and the project's own cover card with its workspaces, its menu holding
//     Leave; no dropdown switcher in the column; nothing remembered as the last project; the order changes live, never under the
//     pointer or focus; folded, marks and initials;
//   - on a phone the same column is the top bar menu's drawer (plan-left-nav-cards.md, "Phone"), in and out of a project, on the
//     space page and the destination page alike (columnDrawer), and the phone menu lists no spaces of its own;
//   - the switcher's menu, opened only where no column is drawn (an aside, a page with none): every space with its status, All
//     <spaces>, New, Leave;
//   - the profile menu has no destination lines; no page has a Spaces slot in the top bar.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
// The pages' scripts are ES modules in a folder whose package.json names no type (the pages are plain files, so it
// stays that way). Loaded from where they sit, Node warns once about it; so they are loaded from a copy in a folder
// with no package.json, as check-nav does.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'left-column-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
for (const f of ['space-nav.js', 'primary-nav.js', 'space-card.js', 'space-people.js', 'layout-ids.js']) fs.copyFileSync(path.join(ROOT, 'public', f), path.join(tmp, f));
const nav = await import(pathToFileURL(path.join(tmp, 'space-nav.js')).href);
const primary = await import(pathToFileURL(path.join(tmp, 'primary-nav.js')).href);
const card = await import(pathToFileURL(path.join(tmp, 'space-card.js')).href);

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
  assert.deepEqual(PLACES_ON_FIRST, ['calendar', 'todo', 'members']);
  assert.deepEqual(columnPlaces({ destinations: [{ id: 'members', name: 'Members', icon: 'user-group', href: '/members' }, ...DESTS] }).map((p) => p.id), ['today', 'calendar', 'todo', 'members'], 'Members is on until turned off, under To-do');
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
  assert.ok(got.slice(1).every((p) => p.count === 0), 'no count handed in: none drawn');
});

test('your places\' counts: Calendar events today, To-do my open (marked when one is overdue), people online now; quiet, named, none at 0', () => {
  const { columnPlaces } = nav;
  const dests = [...DESTS, { id: 'members', name: 'Players', icon: 'user-group', href: '/members' }];
  const at = (counts, id, needs = 2) => columnPlaces({ destinations: dests, needs, counts, choice: { map: true } }).find((p) => p.id === id);
  const all = { calendar: 3, todo: { open: 5, late: 1 }, members: 2, map: 9 };
  assert.deepEqual([at(all, 'calendar').count, at(all, 'calendar').quiet, at(all, 'calendar').words], [3, true, '3 events today']);
  assert.equal(at({ calendar: 1 }, 'calendar').words, '1 event today');
  assert.deepEqual([at(all, 'todo').count, at(all, 'todo').late, at(all, 'todo').words], [5, true, '5 open to-dos, 1 overdue']);
  assert.deepEqual([at({ todo: { open: 1, late: 0 } }, 'todo').late, at({ todo: { open: 1, late: 0 } }, 'todo').words], [undefined, '1 open to-do']);
  assert.equal(at({ todo: { open: 2, late: 7 } }, 'todo').words, '2 open to-dos, 2 overdue', 'never more overdue than open');
  assert.deepEqual([at(all, 'members').count, at(all, 'members').words], [2, '2 online now']);
  assert.equal(at(all, 'map').count, 0, 'no other place has a count');
  const today = at(all, 'today');
  assert.deepEqual([today.count, today.quiet, today.words], [2, undefined, '2 need you'], 'Today stays the solid badge: never quiet');
  assert.equal(at({}, 'today', 1).words, '1 needs you');
  for (const none of [{}, { calendar: 0, todo: { open: 0, late: 0 }, members: 0 }, { calendar: -1, todo: { late: 3 }, members: '4' }]) {
    for (const id of ['calendar', 'todo', 'members']) assert.deepEqual([at(none, id).count, at(none, id).words], [0, undefined], `${id}: nothing at 0 or when not known`);
  }
});

test('online now: the person\'s ties only, as the Members page says it; never themselves, an agent, or anyone offline', () => {
  const { onlineCount } = nav;
  const u = (key, more) => ({ key, tied: true, present: true, online: false, ...more });
  assert.equal(onlineCount([u('ana'), u('ben', { present: false, online: true })], 'me'), 2, 'on the site, or in a space');
  assert.equal(onlineCount([u('me'), u('ana', { present: false }), u('bot', { agent: true }), u('stranger', { tied: false }), { key: 'guestview', present: true }], 'me'), 0);
  assert.equal(onlineCount(undefined, 'me'), 0);
});

test('the counts are drawn with the shared badge and late mark, from the reads the column already has', () => {
  const piece = read('public/space-nav.js');
  assert.match(piece, /c\.className = 'sdk-badge space-nav-count';\n\s*if \(p\.quiet\) c\.dataset\.tone = 'quiet';/, 'the shared badge, quiet but for Today');
  assert.match(piece, /mark\.className = 'sdk-mark space-nav-late';\n\s*mark\.dataset\.kind = 'late';/, 'the shared late mark');
  assert.match(piece, /a\.setAttribute\('aria-label', `\$\{p\.label\}, \$\{p\.words\}`\);/, 'the row\'s name says what the number is');
  assert.match(piece, /const said = b\.classList\.contains\('space-nav-place'\) && b\.getAttribute\('aria-label'\);/, 'folded, the tooltip says it too');
  const column = read('public/left-column.js');
  assert.match(column, /const counts = \{ calendar: today\?\.on\.length, todo: today\?\.counts\?\.todo, members: onlineCount\(seen\?\.users, myKey\(\)\) \};/, 'Today\'s read and presence');
  assert.match(column, /on: Array\.isArray\(got\.on\) \? got\.on : \[\], counts: got\.counts \|\| \{\}/);
  assert.match(read('public/sdk/system.css'), /\n\.sdk-badge\[data-tone="quiet"\] \{[^}]*color-mix\(in srgb, var\(--ink-neutral\)[^}]*clip-path: none;\n\}/, 'the quiet tone, on theme tokens, in the shared piece');
  const css = read('public/style.css');
  assert.match(css, /\n\.space-nav \.space-nav-count:not\(\[data-tone\]\) \{\n\s*background: var\(--micro-fill\);/, 'only the untoned count (needs you) is solid');
  assert.match(css, /\.space-nav-count\[data-tone="quiet"\] \{\n\s*background: var\(--text-muted\);/, 'folded, a quiet dot is not the solid one');
  assert.match(css, /\.space-nav-late \+ \.space-nav-count \{\n\s*display: none;/, 'folded, an overdue to-do shows the late mark');
});

test('the choice is kept in this browser, under one key, and only booleans for a place id are read', () => {
  const { readPlaceChoice, PLACES_KEY } = nav;
  assert.equal(PLACES_KEY, 'app.columnPlaces');
  assert.deepEqual(readPlaceChoice(null), {});
  assert.deepEqual(readPlaceChoice('{'), {});
  assert.deepEqual(readPlaceChoice('[]'), {});
  assert.deepEqual(readPlaceChoice('{"map":true,"calendar":false,"todo":"yes","Bad Id":true}'), { map: true, calendar: false });
});

test('the mark: how many spaces need you, never the open one', () => {
  const { needWords } = nav;
  const rows = [{ id: 'k', needs: 2 }, { id: 'l', needs: 1 }, { id: 'p', needs: 0 }];
  assert.equal(needWords(rows), '2 need you');
  assert.equal(needWords(rows, 'k'), '1 needs you');
  assert.equal(needWords([{ id: 'p', needs: 0 }]), '');
  assert.equal(needWords(null), '');
  assert.ok(!('otherNeedWords' in nav), 'the old "N other need you" words are gone');
  assert.ok(!('LAST_SPACE_KEY' in nav) && !('readLastSpace' in nav), 'no project is remembered (Thomas, 2026-12-20: no project open means the dashboard)');
});

// plan-left-nav-cards.md, "Not in a project", "The deck", "Live order" (decisions 1, 2, 14, 16).
const PRESENCE = {
  spaces: [
    { id: 'k', name: 'Kitchen remodel', mine: true, tone: '#b35a00', icon: 'hammer', hasImage: false },
    { id: 'l', name: 'Linden Bakery', mine: true, tone: '#94680a', icon: 'folder', hasImage: true },
    { id: 's', name: 'The Salt Crown', mine: true, tone: '#00796b' },
    { id: 'p', name: 'Portugal', mine: true, tone: '#2a62b0' },
    { id: 'q', name: 'Quiet studio', mine: true, tone: '#ad3a78' },
    { id: 'aside1', name: 'Aside', mine: true, isAside: true },
    { id: 'open1', name: 'Open hall', mine: false, entry: true, tone: '#2e7d32' },
    { id: 'ask1', name: 'Board', request: 'request', tone: '#b3372b' },
    { id: 'ask2', name: 'Studio', request: 'pending' },
    { id: 'ask3', name: 'Vault', request: 'request', answer: 'denied' },
  ],
  users: [{ key: 'u1', online: true, space: 'q' }],
};
const NOW = Date.parse('2026-12-21T12:00:00');
const ROWS = [
  { id: 'k', needs: 2, here: 0, inCall: 0, visited: null },
  { id: 'l', needs: 1, here: 0, inCall: 0, visited: null },
  { id: 's', needs: 0, here: 3, inCall: 2, faces: [{ key: 'a', name: 'Ann Lee' }, { key: 'b', name: 'Bo' }], visited: '2026-12-20T09:00:00' },
  { id: 'p', needs: 0, here: 0, inCall: 0, visited: '2026-12-20T18:00:00' },
];

test('the projects: the person\'s own, in Today\'s order, never an aside; their colour, picture, line, seen line and where they go', () => {
  const { columnSpaces, seenWords } = primary;
  const { list, joins } = columnSpaces({ ...PRESENCE, rows: ROWS, needs: [{ why: 'overdue', space: { id: 'k' } }], now: NOW });
  assert.deepEqual(list.map((p) => p.id), ['k', 'l', 's', 'p', 'q'], 'Today\'s order, then the rest as presence lists them');
  const k = list[0];
  assert.deepEqual([k.tone, k.icon, k.mark, k.needs, k.status, k.href], ['#b35a00', 'hammer', '', 2, '1 late', '/#join=k']);
  assert.equal(list[1].mark, '/img/space/l', 'the space\'s square picture is its mark (decision 12)');
  assert.equal(list[1].icon, '', 'the neutral folder is no icon in the cover');
  assert.equal(list[1].status, '', '"1 needs you" is the card\'s own words, not its line');
  assert.deepEqual([list[2].inCall, list[2].status, list[2].here, list[2].faces], [true, 'Call live', 3, [{ key: 'a', name: 'Ann Lee' }, { key: 'b', name: 'Bo' }]]);
  assert.equal(list[3].seen, 'Seen yesterday');
  assert.equal(list[4].here, 1, 'no Today row: who is there from presence');
  assert.deepEqual(joins, [
    { id: 'open1', name: 'Open hall', kind: 'join', words: 'Join' },
    { id: 'ask1', name: 'Board', kind: 'request', words: 'Request access' },
    { id: 'ask2', name: 'Studio', kind: 'pending', words: 'Requested · Withdraw' },
    { id: 'ask3', name: 'Vault', kind: 'denied', words: 'Declined' },
  ], 'You can join: the switcher\'s join and ask rows, as its menu worded them');
  assert.deepEqual(columnSpaces({}), { list: [], joins: [] });
  assert.equal(seenWords(null, NOW), '');
  assert.equal(seenWords('2026-12-21T08:00:00', NOW), 'Seen today');
  assert.equal(seenWords('2026-12-17T08:00:00', NOW), 'Seen 4 days ago');
  assert.equal(seenWords('2026-12-12T08:00:00', NOW), 'Seen last week');
  assert.equal(seenWords('2026-11-21T08:00:00', NOW), 'Seen 4 weeks ago');
});

test('cover cards only for a need or a call live (decision 16), the rest the deck, in attention order; the order waits under the pointer or focus', () => {
  const { columnSpaces } = primary;
  const { list } = columnSpaces({ ...PRESENCE, rows: ROWS, now: NOW });
  const { cover, deck, pinned: none } = card.splitSpaces(list);
  assert.deepEqual(none, [], 'nothing pinned, no Pinned group');
  assert.deepEqual(cover.map((p) => p.id), ['k', 'l', 's'], 'needs you, or a call live');
  assert.deepEqual(deck.map((p) => p.id), ['p', 'q'], 'others just here are in the deck too');
  const { orderHeld, roseToNeed } = nav;
  assert.equal(orderHeld({}), false);
  for (const k of ['pointer', 'focus', 'shown', 'menu']) assert.equal(orderHeld({ [k]: true }), true, `held while ${k}`);
  assert.deepEqual(roseToNeed(null, [{ id: 'p', needs: 1 }]), [], 'nothing said on the first order');
  assert.deepEqual(roseToNeed([{ id: 'p', needs: 0 }, { id: 'k', needs: 2 }], [{ id: 'p', name: 'Portugal', needs: 1 }, { id: 'k', needs: 3 }, { id: 'new', needs: 1 }]).map((p) => p.id), ['p'], 'only a project that rose to need you');
});

// plan-left-nav-cards.md, "Pinning a project" (Thomas, 2026-12-24); check-pinned-page drives it in a browser.
test('pinned projects: in pin order, each once and in no other group, big or short by the same rule; Pin off at three; the counts and words; only the pin routes written', () => {
  const { columnSpaces } = primary;
  const { list } = columnSpaces({ ...PRESENCE, rows: ROWS, now: NOW });
  const got = card.splitSpaces(list, ['q', 's', 'k']);
  assert.deepEqual(got.pinned.map((p) => p.id), ['q', 's', 'k'], 'in the order pinned, not the live order');
  assert.deepEqual(got.pinned.map((p) => card.isBigCard(p)), [false, true, true], 'a quiet one is a row; a call live or a need is a big card');
  assert.deepEqual([got.cover.map((p) => p.id), got.deck.map((p) => p.id)], [['l'], ['p']], 'and in no other group');
  assert.deepEqual(card.splitSpaces(list, ['gone', 'p']).pinned.map((p) => p.id), ['p'], 'an id not among the person\'s projects draws nothing');
  const column = read('public/left-column.js');
  // left-column.js reads the page as it loads, so its one pure part runs from its source.
  const src = column.slice(column.indexOf('export const MAX_PINNED'), column.indexOf('export function placeChoiceNow'));
  const { pinEntry, MAX_PINNED } = new Function(`${src.replace(/export /g, '')}; return { pinEntry, MAX_PINNED };`)();
  assert.equal(MAX_PINNED, Number(/const MAX_PINNED = (\d+);/.exec(read('server/store.js'))[1]), 'the most is the server\'s');
  const row = ({ onPick, ...r }) => ({ ...r, picks: typeof onPick === 'function' });
  assert.deepEqual(row(pinEntry('p', [], () => {})), { icon: 'thumbtack', label: 'Pin', picks: true });
  assert.deepEqual(row(pinEntry('p', ['p', 'q', 's'], () => {})), { icon: 'thumbtack-slash', label: 'Unpin', picks: true }, 'at three a pinned one can still be unpinned');
  assert.deepEqual(row(pinEntry('p', ['k', 'q', 's'], () => {})), { icon: 'thumbtack', label: 'Pin', disabled: true, hint: 'Unpin one first.', picks: false }, 'at three Pin is shown but off, with why');
  assert.match(column, /api\('GET', '\/api\/me\/pinned-spaces'\)/);
  assert.match(column, /api\(on \? 'PUT' : 'DELETE', `\/api\/me\/spaces\/\$\{encodeURIComponent\(p\.id\)\}\/pin`\)/);
  assert.equal((column.match(/'(?:PUT|POST|PATCH|DELETE)'/g) || []).length, 5, 'the column writes a pin, an ask to enter and leaving a conversation, nothing else');
  assert.match(column, /api\('POST', `\/api\/asides\/\$\{encodeURIComponent\(aside\.id\)\}\/leave`\)/);
  assert.match(column, /&& saves === pinSaves\) pinned = pins\.pinnedSpaces;/, 'a read that began before a pick does not undo it');
  const piece = read('public/space-nav.js');
  assert.match(piece, /space-nav-pin-label" hidden><span>Pinned<\/span><span class="space-nav-group-count" aria-hidden="true"><\/span><\/p>\n\s*<p class="space-nav-label space-nav-group-label space-nav-need-label"/, 'over Needs you');
  assert.match(piece, /pinLabel\.hidden = !pinned\.length;[^\n]*\n\s*pinCount\.textContent = String\(pinned\.length\);/, 'its count; not drawn with none');
  assert.match(piece, /nothing\.textContent = pinnedNeedWords\(shown\.pinned, cover\.length\);/, 'the line under Needs you counts what is pinned above');
  assert.equal(nav.pinnedNeedWords([], 0), 'Nothing needs you');
  assert.equal(nav.pinnedNeedWords([{ needs: 0 }], 0), 'Nothing needs you');
  assert.equal(nav.pinnedNeedWords([{ needs: 2 }, { needs: 0 }], 0), '1 pinned above needs you', 'spaces are counted, as All <spaces> counts them');
  assert.equal(nav.pinnedNeedWords([{ needs: 1 }, { needs: 3 }], 0), '2 pinned above need you');
  assert.equal(nav.pinnedNeedWords([{ needs: 1 }], 2), '1 more pinned above needs you');
  assert.equal(nav.pinnedNeedWords([], 2), '', 'with cards under the label and nothing pinned above, no line');
  assert.match(piece, /if \(now \|\| !heldNow\(\) \|\| !lastList\) applyOrder\(pending\);/, 'a pick moves the card at once, the one exception to the hold');
  assert.match(piece, /const rose = roseToNeed\(lastList, all\);/);
  assert.match(piece, /const all = \[\.\.\.shown\.pinned, \.\.\.shown\.cover, \.\.\.shown\.deck\];/, 'a pinned project that rises to need you is said too');
  const sys = read('public/sdk/system.css');
  assert.match(sys, /\.sdk-space-deck-row:is\(:not\(:first-child\), \.is-pinned\):not\(\.is-shown\) \{ --cover-h: 36px; \}/, 'a pinned row is short, the first too');
  assert.match(sys, /\.sdk-space-deck-row \+ \.sdk-space-deck-row:not\(\.is-pinned\) \{ margin-top:/, 'and lies over no other');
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
  assert.match(piece, /export function createSpaceNav\(\{ doc = document, onAdd = null, onFold = null, onPlace = null, onOpenSpace = null, onAllSpaces = null, onNewSpace = null, onJoin = null, onCardMenu = null, iconClasses = null \} = \{\}\)/);
  assert.match(piece, /places\.setAttribute\('aria-label', 'Your places'\);/);
  assert.match(piece, /todayCard\.append\(places, divider, el\.querySelector\('#space-nav-all'\)\);\n\s*band\.append\(todayCard\);\n\s*el\.prepend\(band\);/, 'your places first in the Today card on its band, above the projects\' area');
  assert.ok(!/style\.(color|background)|#[0-9a-f]{3,6}\b/i.test(piece), 'no colours of its own');
  assert.match(piece, /import \{ drawSpaceCard, drawSpaceCardMenu, drawSpaceCovers, drawSpaceDeck, drawSpaceDeckRow, drawSpacePin, drawSpacePins, needCount, paintSpaceTone, spaceMenuTrigger \} from '\.\/space-card\.js';/, 'the cards and the deck are the shared pieces (public/space-card.js), none drawn by hand');
  const column = read('public/left-column.js');
  assert.match(column, /api\('GET', `\/api\/today/, 'the counts, the mark and the order come from the person\'s own Today read');
  assert.match(column, /api\('GET', '\/api\/presence'\)/, 'and presence, where the page keeps no copy of it');
  assert.ok(!/\/api\/(?!today|presence|me\/pinned-spaces\b|me\/spaces\/\$\{encodeURIComponent\(p\.id\)\}\/pin`|asides\/\$\{encodeURIComponent\(aside\.id\)\}\/leave`)[a-z]/.test(column.replace(/^\s*\/\/.*$/gm, '').replace(/\/api\/destinations/g, '').replace("search: (q, { signal, ...params } = {}) => api('GET', `/api/search?", '')), 'no other read, but the person\'s pins and the search window\'s own, asked only as someone types in it');
  // Search (plan-global-search.md, step 2): the header's box (brand.js) hands over to the window; the Today card has no Search row.
  assert.ok(!/searchButton|space-nav-search|showSearchKeys|onSearch/.test(piece), 'no Search row in the column: Search is the header\'s box');
  const search = read('public/header-search.js'); // the search itself, shared with the pages that have no column
  assert.match(column, /usable: \(\) => !spaceNav\.el\.hidden \|\| spaceNav\.isDrawer\(\)/, 'the box is shown where the column is');
  assert.match(column, /setHeaderSearch\(pageSearch\.header\(\)\)/, 'and told what it opens with');
  assert.match(search, /const header = \(\) => \(\{ shown: usable\(\), keys: keysOn\(\) \? formatHotkey\(SEARCH_KEY\) : '', spoken: isMac \? 'Meta\+K' : 'Control\+K', open: \(text\) => search\(text\), drop: dropConfig \}\);/, 'with its keys');
  assert.match(search, /const keysOn = \(\) => !callKeys\(\)\.includes\(SEARCH_KEY\);/, 'the person\'s own call keys win over Search\'s');
  // The scope and the filters (Thomas, 2026-12-23): one question for the box and the window; inside a project it starts as that project; it starts again when the project changes and when the window closes.
  assert.match(search, /const query = createSearchQuery\(\{ defaultScope: \(\) => \{ const id = holds\(\) \? open\(\) : '';/, 'the scope starts as the open project');
  assert.match(column, /if \(hereWas !== null && hereWas !== here\) query\.reset\(\);/, 'the question starts again when the page changes');
  assert.match(search, /onClose: \(\) => \{ searching = null; query\.reset\(\); \}/, 'and when the window closes');
  assert.match(search, /paused: \(\) => Boolean\(searching\)/, 'the box leaves the question to the window while it is open');
  assert.match(search, /if \(event\.defaultPrevented \|\| event\.repeat \|\| !here\(\) \|\| !hotkeyMatches\(event, SEARCH_KEY\) \|\| !keysOn\(\)\) return;/, 'a module that took the press keeps it');
  assert.match(column, /const \{ pinned: pins, cover, deck \} = splitSpaces\(list, pinned\);/, 'split into the pinned, cover cards and the deck by the shared rule');
  assert.match(column, /mark: needWords\(today \? today\.spaces : \[\], held \? openId : ''\)/, 'the mark never counts the project open');
  assert.match(column, /spaceNav\.el\.setAttribute\('aria-label', `Your places and \$\{word\('space', \{ many: true \}\)\}`\);/, 'one nav, "Your places and <spaces>", in and out of a project');
  assert.ok(!/Choose \$\{word|openSwitcher|showChooser|showProject/.test(column), 'no "Choose a <space>" and no switcher');
  assert.ok(!/localStorage\.setItem/.test(column), 'the column keeps nothing in the browser');
  const space = read('public/space.js');
  assert.match(space, /leftColumn = wireLeftColumn\(spaceNav, \{/);
  assert.match(space, /presence: \(\) => \(presenceRead \? \{ spaces: \[\.\.\.presenceSpaces, \.\.\.requestSpaces\], users: \[\.\.\.presenceUsers\.values\(\)\], asides: presenceSpaces\.filter\(\(r\) => r\.isAside\) \} : null\),/, 'the space page hands its own presence read over (no second read)');
  assert.match(space, /callKeys: \(\) => \[prefs\.muteKey, prefs\.camKey, prefs\.pttKey\],/, 'and the call keys the person set');
  assert.match(space, /presenceRead = true;\n\s*renderSpaces\(\);\n\s*paintColumn\(\);/, 'and the column follows each read');
  assert.match(space, /const homeBodyEl = document\.getElementById\('home-body'\);/);
  assert.match(read('public/space.html'), /<div class="home-body" id="home-body">\n\s*<div class="page-scroll" id="page-scroll">/, 'Home\'s row: the column, then the page that scrolls');
  assert.match(space, /document\.addEventListener\('app:all-spaces'/, 'All <spaces> shows Home\'s cards without dropping a call');
  const dest = read('public/destination.js');
  assert.match(dest, /if \(spaceId \|\| embedded \|\| guestMode\) return;/, 'the destination page draws it only opened on its own, never a space\'s view or a guest\'s');
  // The column of a place's own page is one piece (left-column.js, mountPageColumn): the destination pages and Members use it.
  const members = read('public/members.js');
  assert.match(dest, /mountPageColumn\(\{ body: \$\('dest-body'\), id: destId, me, phoneQuery \}\);/);
  assert.match(members, /if \(!embedded && [^\n]*mountPageColumn\(\{ body: \$\('dest-body'\), id: 'members', me, phoneQuery \}\);/, 'Members too, only opened on its own');
  const pageColumn = column.slice(column.indexOf('export function mountPageColumn('));
  assert.match(pageColumn, /wireLeftColumn\(column, \{ current: \(\) => id, open: \(\) => '', holds: \(\) => false, callKeys: \(\) => \{ const k = me\?\.callPrefs \|\| \{\}; return \[k\.muteKey, k\.camKey, k\.pttKey\]; \} \}\);/);
  assert.ok(!/onPick|openSwitcher/.test(dest + members), 'the destination page opens no switcher');
  // The phone (plan-left-nav-cards.md, "Phone"): one drawer for both pages, the same column; the phone menu's spaces are gone.
  assert.match(column, /export function columnDrawer\(spaceNav\) \{/);
  assert.match(space, /const setColumnDrawer = columnDrawer\(spaceNav\);/);
  assert.match(pageColumn, /const setDrawer = columnDrawer\(column\);/, 'the Calendar, To-do and Map pages draw the drawer too, so a phone reaches the projects from them');
  assert.ok(!/refreshMenuSpaces|menu-space-/.test(read('public/brand.js')), 'the phone menu lists no spaces of its own: the drawer\'s cards replace them');
  assert.match(read('public/destination.html'), /<div class="dest-body" id="dest-body"><\/div>/);
});

test('out of a project: All projects (selected, in the Today card) shows Home\'s cards, the cover cards, the deck, + New, the empty card, the join and ask rows', () => {
  const piece = read('public/space-nav.js');
  assert.ok(!/space-nav-projects|space-nav-project\b|projectsLink/.test(piece), 'no Projects heading row: the All projects row carries the count (the approved rail, 2026-12-21)');
  assert.match(piece, /allButton\.addEventListener\('click', \(\) => \{\n\s*if \(inProject\) setAllOpen\(!allOpen\);\n\s*else acts\.onAllSpaces\?\.\(\);/, 'out of a project All projects shows Home\'s cards in the page (over a call it keeps the call), as the heading did');
  assert.match(piece, /todayCard\.append\(places, divider, el\.querySelector\('#space-nav-all'\)\);/, 'All projects is the Today card\'s last row, under a divider, in and out of a project');
  assert.match(piece, /if \(allSelected\) allButton\.setAttribute\('aria-current', 'page'\); else allButton\.removeAttribute\('aria-current'\);/, 'out of a project it is the row selected');
  const left = read('public/left-column.js');
  assert.match(left, /const allSelected = !held && place === 'today';/, 'selected where Today would be: the view out of a project is the All projects view');
  assert.match(left, /current: allSelected \? '' : place,/, 'and Today is then not selected');
  assert.match(left, /selected: allSelected,/);
  assert.match(piece, /const covers = drawSpaceCovers\(\[\], \{ keep: true, onOpen: open, label: 'Needs you' \}\);/);
  assert.match(piece, /const deck = drawSpaceDeck\(\[\], \{ onOpen: open, label: 'Everything else' \}\);/);
  // Two groups, always named (Thomas, 2026-12-22): seen (the labels) and heard (the lists' names above), each with its count.
  assert.match(piece, /<p class="space-nav-label space-nav-group-label space-nav-need-label" hidden><span>Needs you<\/span><span class="space-nav-group-count" aria-hidden="true"><\/span><\/p>\n\s*<p class="space-nav-nothing" hidden>Nothing needs you<\/p>\n\s*<p class="space-nav-label space-nav-group-label space-nav-deck-label" hidden><span>Everything else<\/span><span class="space-nav-group-count" aria-hidden="true"><\/span><\/p>/, 'the two labels, and the line when nothing needs you');
  assert.match(piece, /nothing\.after\(covers\);/, 'the big cards are under "Needs you"');
  assert.match(piece, /needGroupCount\.textContent = String\(cover\.length\);\n\s*deckCount\.textContent = String\(quiet\.length\);/, 'and how many are in each, at the label\'s end');
  assert.ok(!/Other \$\{|Other projects/.test(piece + read('public/space-card.js') + read('public/left-column.js') + read('public/style.css')), 'no "Other <spaces>" left');
  assert.match(piece, /if \(inProject\) \{ if \(newButton\.parentNode !== spacesEl\) spacesEl\.insertBefore\(newButton, joinLabel\); \}\n\s*else if \([^)]*\) foldButton\.after\(newButton\);/, '+ New <space>: out of a project in the foot after the fold button; with All projects open, after the deck');
  assert.match(piece, /deck\.hidden = !quiet\.length;[^;]*\n\s*needLabel\.hidden = q \? !cover\.length : !total;\n\s*deckLabel\.hidden = q \? !quiet\.length : !total;\n\s*nothing\.textContent = pinnedNeedWords\(shown\.pinned, cover\.length\);\n\s*nothing\.hidden = Boolean\(q \|\| !total \|\| !nothing\.textContent\);/, 'both labels always shown while there is a project (with none, the empty card alone); "Nothing needs you" only when that is so, never for what Find hides');
  assert.match(piece, /newButton\.hidden = !mayMake;\n\s*newButton\.querySelector\('\.core-label'\)\.textContent = `New \$\{one\}`;/, '+ New <space> for whoever may make one');
  assert.match(piece, /empty\.querySelector\('\.space-nav-empty-title'\)\.textContent = `No \$\{many\} yet`;/, 'with none, an empty card');
  assert.match(piece, /<p class="space-nav-label space-nav-join-label" hidden>You can join<\/p>/);
  assert.match(piece, /if \(r\.kind === 'denied'\) b\.disabled = true;/, 'Declined does nothing');
  const column = read('public/left-column.js');
  assert.match(column, /if \(row\.kind === 'join'\) return joinFromMenu\(row\.id\);\n\s*await askFromMenu\(row\.id, row\.kind === 'pending' \? 'DELETE' : 'POST'\);/, 'Join joins and enters; Request access asks; Requested withdraws');
  assert.match(column, /onOpenSpace: \(p\) => pickSpace\(p\.id\),\n\s*onAllSpaces: \(\) => showAllSpaces\(\),\n\s*onNewSpace: \(\) => newSpace\(\),/, 'a card opens its project where the person left off; All projects and + New do what the menu\'s entries did');
  const brand = read('public/brand.js');
  assert.match(brand, /export \{ pickSpace, joinFromMenu, askFromMenu, newSpace, showAllSpaces \};/, 'the presses are the switcher\'s own, shared');
});

test('the deck: the first row medium at rest, the others short; hover, keyboard focus or a first tap shows only that row (the rows over it move down, the rows above stay); leaving, Escape or a tap elsewhere stacks it; no whole-deck spread', () => {
  const card = read('public/space-card.js');
  assert.match(card, /export function showDeckRow\(deck, row\) \{\n\s*for \(const r of deck\.querySelectorAll\('\.sdk-space-deck-row\.is-shown'\)\) if \(r !== row\) r\.classList\.remove\('is-shown'\);\n\s*if \(row\) row\.classList\.add\('is-shown'\);/, 'one row shown at a time: showing one stacks the one shown before');
  assert.match(card, /deck\.addEventListener\('pointerover', \(ev\) => \{\n\s*if \(ev\.pointerType === 'touch'\) return;\n\s*const card = ev\.target\.closest\('\.sdk-space-card'\);\n\s*if \(card\) showDeckRow\(deck, rowOf\(card\)\);/, 'hover shows the row under the pointer; between two rows nothing changes');
  assert.match(card, /deck\.addEventListener\('pointerleave', \(ev\) => \{\n\s*if \(ev\.pointerType === 'touch' \|\| keyboardIn\(deck\) \|\| menuOpenIn\(deck\)\) return;\n\s*showDeckRow\(deck, null\);/, 'leaving stacks it again, unless a row\'s menu is open');
  assert.match(card, /deck\.addEventListener\('focusin', \(ev\) => \{ if \(ev\.target\.matches\(':focus-visible'\)\) showDeckRow\(deck, rowOf\(ev\.target\)\); \}\);/, 'keyboard focus shows the row it is on');
  assert.match(card, /if \(ev\.key !== 'Escape' \|\| !deck\.querySelector\('\.is-shown'\)\) return;[\s\S]*?showDeckRow\(deck, null\);/, 'Escape stacks it');
  assert.match(card, /touchFirst = ev\.pointerType === 'touch' && !rowShown\(rowOf\(ev\.target\)\) && !ev\.target\.closest\('\.sdk-space-card-menu'\);/, 'on touch a first tap on a row not shown shows it; a tap on a shown row opens it');
  assert.match(card, /export const rowShown = \(row\) => Boolean\(row\) && \(row\.classList\.contains\('is-shown'\) \|\| !row\.previousElementSibling\);/, 'the first row counts as shown');
  assert.ok(!/is-open|setDeckOpen|scrollTop/.test(card), 'no whole-deck spread, and nothing scrolled: the rows above the one shown never move, so it needs no anchor');
  const sys = read('public/sdk/system.css');
  assert.match(sys, /\.sdk-space-deck-row \+ \.sdk-space-deck-row:not\(\.is-pinned\) \{ margin-top: calc\(var\(--space-2\) \* -1\); \}/, 'each row lies over the one above by 8px');
  assert.match(sys, /\.sdk-space-deck-row:is\(:first-child, \.is-shown\) \+ \.sdk-space-deck-row:not\(\.is-pinned\) \{ margin-top: var\(--space-2\); \}/, 'the first row and the shown row in full, 8px under them: only the row after it (and so the rows after that) move down');
  assert.match(sys, /\.sdk-space-deck\.is-folded \.sdk-space-deck-row:is\(:first-child, \.is-shown\) \+ \.sdk-space-deck-row \{ margin-top: 2px; \}/, 'folded, the same, one initial at a time');
  assert.ok(!/\.sdk-space-deck\.is-open|\.sdk-space-deck\.is-folded\.is-open/.test(sys), 'no spread rule left');
  assert.match(sys, /@media \(prefers-reduced-motion: reduce\) \{\n\s*\.sdk-space-card, \.sdk-space-deck-row, \.sdk-space-deck-row :is\(\.sdk-space-card-cover, \.sdk-space-card-icon, \.sdk-space-card-name, \.sdk-space-card-body, \.sdk-space-card-menu\) \{ transition: none; \}/, 'reduced motion: no slide');
  // The three sizes: big 64px (below), medium 48px with its line, short 36px (44px with the card's inset) with none.
  assert.match(sys, /\n\.sdk-space-deck-row \{ --cover-h: 48px;/, 'medium: a 48px cover');
  assert.match(sys, /\.sdk-space-deck-row \.sdk-space-card-cover \{\n\s*min-height: 0;\n\s*height: var\(--cover-h\);/, 'drawn at it');
  const short = '\\.sdk-space-deck-row:is\\(:not\\(:first-child\\), \\.is-pinned\\):not\\(\\.is-shown\\) ';
  assert.match(sys, new RegExp(`${short}\\{ --cover-h: 36px; \\}`), 'short: a 36px cover');
  assert.match(sys, new RegExp(`${short}\\.sdk-space-card-cover \\{ padding-top: calc\\(var\\(--space-1\\) \\+ var\\(--space-0\\)\\); \\}`), 'the name at its top');
  assert.match(sys, new RegExp(`${short}\\.sdk-space-card-body \\{ height: 0;[^}]*overflow: hidden; \\}`), 'short: no line');
  assert.match(sys, /\.sdk-space-deck-row:is\(:first-child:not\(\.is-pinned\), \.is-shown\) \.sdk-space-card-live \{ display: none; \}/, 'who is here follows the name only on a short row');
  // What moves takes one time and curve, or a row reached for would slide from under the pointer.
  const deckCss = sys.slice(sys.indexOf('.sdk-space-deck {\n'), sys.indexOf('/* Folded, 56px'));
  assert.match(deckCss, /--deck-t: 0\.18s ease;/);
  for (const [, all] of deckCss.matchAll(/transition: ([^;]+);/g)) for (const one of all.split(', ')) if (!one.startsWith('box-shadow')) assert.match(one, /^[a-z-]+ var\(--deck-t\)$/, `one time for all of it: ${one}`);
  const piece = read('public/space-nav.js');
  assert.match(piece, /shown: lists\.some\(\(ul\) => ul\.querySelector\('\.sdk-space-deck-row\.is-shown'\)\),/, 'the order holds while a row is shown');
  const css = read('public/style.css');
  assert.match(css, /\.space-nav-body \{[^}]*overflow-y: auto;[^}]*scrollbar-width: none;/, 'the deck\'s scroller is the projects\' area, its scrollbar not drawn so the padding is kept on both edges');
});

test('in a project: All projects (opens the view out of a project in place; again or Escape closes it) above the project\'s cover card, its workspaces inside, its menu holding Leave; no deck, no switcher', () => {
  const piece = read('public/space-nav.js');
  assert.match(piece, /<button type="button" class="core-link space-nav-row space-nav-all" id="space-nav-all" hidden>/, 'All projects is a button');
  assert.match(piece, /if \(inProject\) \{\n\s*allButton\.setAttribute\('aria-expanded', String\(allOpen\)\);\n\s*allButton\.setAttribute\('aria-controls', 'space-nav-spaces'\);\n\s*allButton\.removeAttribute\('aria-current'\);/, 'in a project it says whether the view is open (aria-expanded), and is not current');
  assert.match(piece, /\} else \{\n\s*allButton\.removeAttribute\('aria-expanded'\);\n\s*allButton\.removeAttribute\('aria-controls'\);/, 'out of a project it opens nothing in place');
  assert.match(piece, /if \(inProject\) setAllOpen\(!allOpen\);/);
  assert.match(piece, /if \(event\.key !== 'Escape'[\s\S]*?setAllOpen\(false, \{ focus: true \}\);/, 'Escape closes it, the keyboard back on All projects');
  assert.match(piece, /current\.hidden = !inProject \|\| allOpen \|\| Boolean\(temporaryOpen\);\n\s*spacesEl\.hidden = inProject && !allOpen;/, 'in a project: the card and no deck, until All projects opens them');
  assert.match(piece, /if \(inProject && allOpen\) setAllOpen\(false\);/, 'choosing a project closes it');
  assert.match(piece, /link\.setAttribute\('aria-current', 'true'\);/, 'the project\'s card link is current');
  assert.match(piece, /cardMenu = drawSpaceCardMenu\(currentCard, p\.name, \(from\) => acts\.onCardMenu\?\.\(currentP, from\)\);\n\s*cardMenu\.id = 'space-nav-card-menu';\n\s*currentCard\.append\(list\);/, 'its menu button and its workspaces are inside the card');
  const shared = read('public/space-card.js');
  assert.match(shared, /b\.setAttribute\('aria-haspopup', 'menu'\);/);
  assert.match(shared, /card\.addEventListener\('contextmenu'/, 'right-click and Shift+F10 open the same menu');
  assert.ok(!/space-switcher|space-nav-pick|showChooser|onPick|space-nav-head/.test(piece), 'no dropdown switcher, chooser or head band in the column');
  const space = read('public/space.js');
  assert.match(space, /openMenu: \(\) => \[\{ icon: 'right-from-bracket', label: `Leave \$\{word\('space'\)\}`, onPick: \(\) => leaveSpace\(\) \}\],/, 'Leave <space> is the page\'s row of the card\'s menu');
  assert.match(read('public/left-column.js'), /openHostMenu\(from, \[entry, \.\.\.\(holds\(\) && \(!p\.id \|\| p\.id === open\(\)\) \? openMenu\(\) : \[\]\)\]/, 'after Pin or Unpin, on the open project only');
  assert.match(space, /spaceNav\.hold\(\{ workspaces: layoutTabsEl, rename: on && settingUp && hasOwnerRights\(me\) \? spaceSwitcher : null \}\);/, 'the switcher\'s element is in the column only as Set up\'s name input\'s place');
  assert.match(space, /layoutTabsEl\.setAttribute\('aria-label', held && spaceName \? `\$\{spaceName\} workspaces` : 'Workspaces'\);/, 'the workspaces are named "<name> workspaces"');
});

test('folded (56px): the cards, the deck and the project\'s card follow the fold', () => {
  const piece = read('public/space-nav.js');
  assert.match(piece, /for \(const ul of \[\.\.\.lists, current\.firstElementChild, temporaryEl\.firstElementChild\]\.filter\(Boolean\)\) ul\.classList\.toggle\('is-folded', foldedNow\(\)\);/, 'marks and initials folded (system.css .is-folded)');
  const css = read('public/style.css');
  assert.match(css, /\.space-nav\.space-nav-folded :is\(\.space-nav-label, \.space-nav-empty, \.space-nav-find, \.space-nav-nomatch, \.space-nav-nothing, \.space-nav-join-words, \.space-nav-rename\) \{\n\s*display: none;/, 'no labels or words folded');
  assert.match(css, /\.space-nav:not\(\.space-nav-folded\) \.space-nav-all > \.space-nav-count,\n\.space-nav\.space-nav-folded \.space-nav-all > \.space-nav-mark \{\n\s*display: none;/, 'All projects folded: its icon and a count, not the words');
  assert.ok(!/\.space-nav-all\[aria-expanded="true"\] > \.space-nav-mark/.test(css), 'pressed in a project, All projects keeps its "N need you": it never moves or disappears');
});

test('Find (step 6): from 30 projects, by name, case and accent aside; in the page; the order held while the field has focus', () => {
  const { FIND_FROM, findMatches } = nav;
  assert.equal(FIND_FROM, 30, 'the field shows from 30 projects (Thomas, 2026-12-21: scrolling is faster below that; decision 15 said about 12)');
  assert.equal(findMatches('Linden Bakery', ''), true, 'nothing typed matches all');
  assert.equal(findMatches('Linden Bakery', '  '), true);
  assert.equal(findMatches('Linden Bakery', 'bAKe'), true, 'case aside');
  assert.equal(findMatches('Café Lisboa', 'cafe'), true, 'accent aside, typed plain');
  assert.equal(findMatches('Cafe Lisboa', 'café'), true, 'accent aside, typed accented');
  assert.equal(findMatches('Linden Bakery', 'portugal'), false);
  const piece = read('public/space-nav.js');
  assert.match(piece, /<span class="sdk-search"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"><\/i><input type="search" id="space-nav-find"/, 'the shared search field, not a new one');
  assert.ok(piece.indexOf('<div class="space-nav-find"') < piece.indexOf('<p class="space-nav-nomatch"') && piece.indexOf('<p class="space-nav-nomatch"') < piece.indexOf('<p class="space-nav-label space-nav-group-label space-nav-need-label"') && /nothing\.after\(covers\);/.test(piece) && /deckLabel\.after\(deck\);/.test(piece), 'in the page: Find, its no-match line, the cover cards, the deck, New, the joins');
  assert.match(piece, /const on = total >= FIND_FROM && !foldedNow\(\);\n\s*findBox\.hidden = !on;/, 'hidden under 30 and folded');
  assert.match(piece, /findInput\.placeholder = `Find among \$\{total\}`;/);
  assert.match(piece, /const finding = \(\) => \(!findBox\.hidden && !foldedNow\(\) \? findInput\.value : ''\);/, 'a filter counts only while the field is drawn');
  assert.match(piece, /findMatches\(p\.name, q\)/, 'the cards and the deck both filter');
  assert.match(piece, /noMatch\.textContent = `No \$\{words\.one\} matches`;/, 'plain words, the space word');
  assert.match(piece, /`1 \$\{words\.one\} matches` : `\$\{n\} \$\{words\.many\} match`/, 'the live region says how many match');
  assert.match(piece, /if \(event\.key !== 'Escape' \|\| !findInput\.value\) return;\n\s*event\.preventDefault\(\);\n\s*event\.stopPropagation\(\);\n\s*findInput\.value = '';/, 'Escape clears first; empty, it goes on to All projects');
  assert.match(piece, /focus: lists\.some\(\(ul\) => ul\.contains\(doc\.activeElement\)\) \|\| doc\.activeElement === findInput,/, 'the live order waits while the field has focus (decision 14)');
  assert.match(piece, /findInput\.addEventListener\('focusout', \(\) => setTimeout\(tryOrder, 0\)\);/, 'and is put in when focus leaves it');
  assert.ok(!/fetch\(|api\(/.test(piece), 'no route: the list is already in the page');
  assert.match(read('public/style.css'), /\.space-nav-find \{\n\s*padding: 0 var\(--space-1\);/);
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

test('the switcher\'s menu (an aside\'s top bar and a page with no column still open it), the profile menu and the top bar', () => {
  const brand = read('public/brand.js');
  const sw = brand.slice(brand.indexOf('export async function openSwitcher('), brand.indexOf('function pickSpace('));
  assert.match(sw, /Promise\.all\(\[presenceNow\(\), todayNow\(\)\]\)/, 'the statuses come from the same Today read');
  assert.match(sw, /label: `All \$\{envWord\('space', \{ many: true \}\)\}`, onPick: showAllSpaces/);
  assert.ok(sw.indexOf('All ${envWord') < sw.indexOf('New ${envWord') && sw.indexOf('New ${envWord') < sw.indexOf('Leave ${word'), 'All, then New, then Leave');
  assert.ok(!/Global Calendar|profileDestinationLabel/.test(brand), 'no destination lines in the profile menu');
  assert.ok(!/spaces-slot|setColumnOn/.test(brand), 'no Spaces slot in the bar, on any page (GitHub #2191)');
  const profile = read('public/profile.js');
  assert.match(profile, /api\('GET', '\/api\/destinations'\)/, 'the profile offers only the places the person may open');
  assert.match(profile, /localStorage\.setItem\(PLACES_KEY, JSON\.stringify\(next\)\)/);
  assert.match(read('public/profile.html'), /<h4 class="sdk-section-title" id="places-title">Left nav<\/h4>/);
});

test('the card\'s faint icon draws the icon list\'s own classes: a brand or regular icon is never forced to fa-solid, and every drawer passes them', () => {
  // A bare element is enough for drawSpaceCard: it only sets className, dataset, its colour, attributes and children.
  const make = (tag) => ({ tag, className: '', dataset: {}, style: { setProperty() {}, removeProperty() {} }, children: [], attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, append(...c) { this.children.push(...c); }, addEventListener() {}, set textContent(v) { this.text = v; } });
  globalThis.document = { createElement: make, createTextNode: (t) => ({ text: t }) };
  const iconOf = (el) => { const walk = (e) => (e.className && /sdk-space-card-icon/.test(e.className) ? e : (e.children || []).map(walk).find(Boolean)); return walk(el).className; };
  const list = { bluesky: 'fa-brands fa-bluesky', star: 'fa-regular fa-star', hammer: 'fa-solid fa-hammer' };
  const resolve = (id) => list[id] || 'fa-solid fa-link';
  for (const id of Object.keys(list)) {
    assert.equal(iconOf(card.drawSpaceCard({ id: 'x', name: 'X', icon: id, needs: 1 }, { iconClasses: resolve })), `${list[id]} sdk-space-card-icon`, `${id} draws its list classes`);
  }
  assert.equal(iconOf(card.drawSpaceCard({ id: 'x', name: 'X', icon: 'hammer' })), 'fa-solid fa-hammer sdk-space-card-icon', 'with no list (the Design System page) a plain solid name');
  delete globalThis.document;
  assert.match(read('public/space-nav.js'), /const cardOpts = \{ onOpen: open, [^}]*, iconClasses \};[\s\S]*drawSpaceDeckRow\(p, \{ onOpen: open, iconClasses \}\)[\s\S]*drawSpacePin\(p, cardOpts\)[\s\S]*drawSpaceCard\(p, cardOpts\)[\s\S]*drawSpaceDeckRow\(p, cardOpts\)/, 'the left column\'s cover cards pass the list\'s resolver');
  assert.match(read('public/space.js'), /createSpaceNav\(\{\n  iconClasses,/, 'the page gives the column brand.js\'s iconClasses');
  assert.match(read('public/space-setup.js'), /drawSpaceCard\(one, \{ iconClasses \}\)/, 'Configuration\'s preview passes it too');
  assert.match(read('public/space.js'), /createSpaceSetup\(\{[^\n]*icons: getIcons, iconClasses,/, 'and the page hands it to Set up');
});

test('one card style: no other row or card drawn beside it, its size the only cue', () => {
  const src = read('public/space-card.js');
  const sys = read('public/sdk/system.css');
  assert.match(src, /export const drawSpaceDeckRow = \(p, opts = \{\}\) => drawSpaceCard\(p, \{ \.\.\.opts, row: true \}\);/, 'a deck row is the card');
  assert.ok(!/sdk-space-deck-(link|text|name|line|dot)\b/.test(src + sys + read('public/style.css')), 'no parts of its own: the old tinted row with an initial is gone');
  assert.ok(!/\.sdk-space-deck-row[^{,]*\{[^}]*background/.test(sys), 'and no fill of its own');
  assert.match(src, /if \(n > 0 && !row\) cover\.append\(hidden\(el\('span', 'sdk-badge-micro sdk-space-card-count'/, 'the count badge is the big card\'s');
  assert.match(read('public/space-nav.js'), /drawSpaceDeckRow\(p, cardOpts\)/, 'the deck\'s faint icons are the list\'s too');
});

test('the cover card is the approved cover (Thomas, 2026-12-21): a large faint picture bleeding off the right edge, the count top left, the name at the foot; no small corner icon and no mark open; every cover inset in the card\'s white (the open project\'s taller, with a "..." on it)', () => {
  const sys = read('public/sdk/system.css');
  assert.match(sys, /\.sdk-space-card-icon \{ position: absolute; top: 2px; right: -6px; font-size: calc\(var\(--text-40\) \+ var\(--text-22\)\); line-height: 1; color: var\(--space-ghost\); \}/, 'the picture is 62px, off the right edge, the header\'s own colour a step toward the text');
  assert.match(sys, /:is\(\.sdk-space-covers, \.sdk-space-deck\):not\(\.is-folded\) \.sdk-space-card-cover > \.sdk-space-mark \{ display: none; \}/, 'open, no mark on any cover (the mark is the folded card)');
  assert.match(sys, /\.sdk-space-card-cover \{[^}]*min-height: var\(--cover-h\);[^}]*padding: var\(--space-2\) var\(--space-3\);/, 'no extra top padding');
  assert.match(sys, /\n\.sdk-space-card \{\n\s*--cover-h: 64px;/, 'a 64px cover');
  const css = read('public/style.css');
  const rule = (sel) => { const at = css.indexOf(`\n${sel} {`); assert.ok(at >= 0, `${sel} is a rule`); return css.slice(at, css.indexOf('}', at)); };
  // Every cover card (Thomas, 2026-12-21, after trying it: "a slight white padding around the colored top area", then "that same
  // padding on the cards too"): the cover inset 4px in the card's white with its own small corners, in the shared piece, so the
  // list's cards, the open project's and Configuration's preview are one style; folded, the mark alone, no inset.
  assert.match(sys, /\n\.sdk-space-card-cover \{[^}]*margin: var\(--space-1\);[^}]*border-radius: var\(--radius-medium\);[^}]*background: var\(--space-cover\);/, 'every cover inset 4px in the card\'s white, small corners');
  assert.match(sys, /:is\(\.sdk-space-covers, \.sdk-space-deck\)\.is-folded \.sdk-space-card \.sdk-space-card-cover \{[^}]*margin: 0;[^}]*border-radius: 0;[^}]*background: none;/, 'folded, no inset round the mark');
  // In a project the card is the medium cover card (48px, the deck's first row), no line, no count; the name stays in the display face.
  assert.match(read('public/space-nav.js'), /const fresh = drawSpaceDeckRow\(p, \{ onOpen: open, iconClasses \}\)/, 'the open card is the shared medium card (a deck row)');
  assert.match(sys, /\n\.sdk-space-deck-row \{ --cover-h: 48px;/, 'the medium cover is 48px');
  assert.ok(!/space-nav-current-list:not\(\.is-folded\)|--cover-h|-cover \{[^}]*(min-height|border-radius)/.test(css.slice(css.indexOf('.space-nav-current-list'), css.indexOf('\n.space-nav-list {'))), 'the inset, the corners and the height are the shared cover\'s, not drawn again here');
  assert.ok(!css.includes('.space-nav-current-list:not(.is-folded) .sdk-space-card-name'), 'the name is the shared card\'s, not sized again here');
  assert.match(rule('.space-nav-current-list :is(.sdk-space-card-count, .sdk-space-card-body)'), /display: none;/, 'no count and no line on the open card');
  assert.match(sys, /\n\.sdk-space-card-body:not\(:has\(> \.sdk-space-card-line:not\(:empty\), > \.sdk-space-here\)\) \{ display: none; \}/, 'with no words and no one here, no empty line under the cover');
  // Its menu, on every card and row: a "..." at the cover's foot on the right, under the picture, shown on the pointer or the keyboard.
  const sysRule = (sel) => { const at = sys.indexOf(`\n${sel} {`); assert.ok(at >= 0, `${sel} is a rule`); return sys.slice(at, sys.indexOf('}', at)); };
  const menu = sysRule('.sdk-space-card-menu');
  assert.match(menu, /position: absolute;[^}]*top: calc\(var\(--space-1\) \+ var\(--cover-h\) - var\(--space-1\) - var\(--space-6\)\);[^}]*right: calc\(var\(--space-1\) \+ var\(--space-1\)\);/, 'on the cover\'s bottom right corner, clear of the picture');
  assert.match(menu, /border-radius: var\(--radius-small\);[^}]*background: var\(--surface-card\);/, 'a small white square, small corners');
  assert.match(menu, /opacity: 0;/, 'not shown at rest');
  assert.match(sys, /\n\.sdk-space-card-link:is\(:hover, :focus-visible\) ~ \.sdk-space-card-menu,\n\.sdk-space-card-menu:is\(:hover, :focus-visible, \[aria-expanded="true"\]\) \{ opacity: 1; \}/, 'shown on the card under the pointer or the keyboard, on itself, and while its menu is open');
  assert.match(sys, /@media \(pointer: coarse\), \(max-width: 640px\) \{\n\s*\.sdk-space-card \{ overflow-clip-margin: var\(--space-3\); \}[^\n]*\n\s*\.sdk-space-card-menu \{[^}]*--menu-tap: calc\(\(var\(--tab-h-tap\) - var\(--space-6\)\) \/ 2\);[^}]*opacity: 1;[^}]*\}\n\s*\.sdk-space-card-menu::after \{[^}]*inset: calc\(var\(--menu-tap\) \* -1\);/, 'always on a touch screen and in the phone drawer, 44px to a thumb (an invisible ::after, the square keeps its small corners; the card clip does not cut it off)');
  assert.ok(!/space-nav-card-menu/.test(css), 'one drawn button, none of the page\'s own');
});

if (failed) {
  console.error(`check-left-column: ${failed} failed, ${n} passed`);
  process.exit(1);
}
console.log(`check-left-column: OK (${n} tests)`);
