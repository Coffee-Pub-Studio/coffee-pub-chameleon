// The call page: players see and hear each other.
import { Room, RoomEvent, Track, createLocalTracks } from '/lib/livekit-client.esm.mjs';
import { callAddressProblem, callConnectProblem } from '/call-errors.js';
import { loadBranding, api, noticeToast, showNote, actionToast, undoToast, renderTopbar, setTopbarLocation, setPresentSpace, setInSpace, setMenuNote, noticesWaiting, openNoticesFrom, closeNavMenu, openSwitcher as openSpaceSwitcher, openDestination, destinationsNow, refreshNotices, iconClasses, spaceCrumbIcon, hasOwnerRights, word, envWord, verb, applyWords, followTheme, getIcons, setSpaceLook, clearSpaceLook, openAsk, waitingMentions, seeMentions, pickSpace, showAllSpaces } from '/brand.js';
import { anchorSegments, layoutTabs, layoutIconChoices, pageOpens, isHere, asidePlaceholder, mayMakeSpace, readOpenAddress } from '/primary-nav.js';
import { createSpaceNav, menuCaretHtml } from '/space-nav.js';
import { menuMoreHtml } from '/space-card.js';
import { wireLeftColumn, columnDrawer, leaveConversation } from '/left-column.js';
import { privateName, privateWords, othersIn } from '/private-call.js';
import { drawSpaceMark, needsWords, paintSpaceTone } from '/space-card.js';
import { createCardHead } from '/space-dashboard-pieces.js';
import { openPhaseSheet, FACT_CHIPS_HIDDEN_AT } from '/phase-sheet.js';
import { createSpaceSetup, setupAddress, CONFIGURATION_LABEL, resetTabsWords, resetTabsDone } from '/space-setup.js';
import { pageBanner, placeBanner, removeBanner } from '/page-banner.js';
import { openSpaceAdd } from '/space-add.js';
import { renderModuleSettings, holdLinkReturn } from '/module-settings.js';
import { actionBar } from '/action-bar.js';
import { openManageTabs } from '/manage-tabs.js';
import { createCanvas } from '/canvas.js';
import { shapeColumns, COLUMN_IDS } from '/layouts.js';
import { SHAPES, shapeById } from '/layout-shapes.js';
import { createLayoutPicker, cleanText } from '/layout-picker.js';
import { conferenceAllowed, firstVisitLayout, entryPlace, DASHBOARD, shouldAutoJoin, moveCallOffer } from '/opens-with.js';
import { switchListHtml, wireSwitchList } from '/switch-list.js';
import { createWhoHere, createFaceStack, profilePortraitUrl, TAB_FACES } from '/space-people.js';
import { openLiveStream, liveStreamUrl, peopleFromPresence, facesOnTab, bringAction, stayedCount, workspaceAction, workspaceWords } from '/space-live.js';
import { hotkeyMatches, formatHotkey } from '/hotkeys.js';
import { initDashboard, openRef } from '/dashboard.js';
import { installHint, isInstalled } from '/install-hint.js';
import { openGetStarted } from '/get-started.js';
import { initToday, refreshToday, markSpaceSeen, markSpaceLeft, paceStatus, latelineHtml, finishedOf, finishedBeforeOf, finishedWords } from '/today.js';
import { createSpaceDashboard } from '/space-dashboard.js';
import { nav } from '/nav-bar.js';
import { openPhoneMore } from '/phone-more.js';
import { createPhoneBars } from '/phone-bars.js';
import { createPhoneDock } from '/phone-dock.js';
import { keepArranged } from '/chat-list.js';
import { EVERYONE, createMentionPicker, highlightMentions, namedIn, waitingWords } from '/mentions.js';
import { editOffer, quoteButton, createChatAbout, createLatest, jumpTo } from '/chat-about.js';
import { createTypingSender, createTypingList, createTypingRow, writingMessage } from '/chat-typing.js';
import { attachChatInput, viewOf, discussionWord, placeAbove, stripSummaryMarkers, clearChoices, ofClearType, inClearScope, clearTakesPicture, clearNoticeTakes, cleanPreview, cleanKept, siteName, linkKeeper, previewNoticeTakes, keptNoticeTakes } from '/chat-input.js';
import { openHostMenu, openConfirmMenu, closeHostMenu, setGuestPass, joinStream } from '/module-host.js';
import { confirmDialog } from '/confirm.js';
import { sheetHistory } from '/sheet-history.js';
import { CALL_PREFS_KEY, micConstraints, fillDeviceSelects, testSpeaker, rmsOf, showLevel } from '/devices.js';
import { openEmojiPicker, closeEmojiPicker } from '/emoji-picker.js';
import { iconPicker } from '/icon-picker.js';
import { copyOrShow } from '/prompt.js';
import { refreshTemplateBanner } from '/template-banner.js';
import { welcomeOnArrival, spaceWelcomeOnEnter } from '/welcome-note.js';
import { agreementSteps, agreeNote } from '/agreement-steps.js';
import { birthDateField, showRefused } from '/birth-date.js';
import { drawMadeMark } from '/made-mark.js';
import { mountSpaceReview, reviewAddress } from '/agent-review.js';
import { agentMark, agentName } from '/agent-name.js';
import { moveQuestion, placeQuestion, hangUpQuestion, createAwayEntry } from '/call-away.js';
import { foldCallToolbar, callTitle, callTime, callDuration } from '/call-toolbar.js';
import '/locked-workspace.js'; // what a locked workspace holds, as `LockedWorkspace` (isLockedTab, hasMenu)

// Elements by id, wherever the canvas currently lives (the page or the pop-out
// window, which takes the whole canvas with it).
const canvasEl = document.getElementById('canvas');
// The conference can float or live in a window of its own, away from the canvas.
const confEl = document.getElementById('conference');
// The header moves to the popped-out window with the canvas, so it is searched too.
const topbarEl = document.getElementById('topbar');
// The offline banner, full width under the top bar while the page is offline (window.hostOffline, public/sdk/host.js; plan-phone-app.md,
// decisions 15 and 16).
if (window.hostOffline && topbarEl) window.hostOffline.mount(topbarEl);
// The chat can be in a window of its own, away from the canvas, so it is searched too.
const chatEl = document.getElementById('chat');
// The work area (plan-one-bar.md, step 6): the always-on column (#side-column: the call as a strip of tiles or Join the
// call, Online, the chat) beside the canvas. It pops out as one with the canvas, so it is searched too.
const workEl = document.getElementById('work');
const columnEl = document.getElementById('side-column');
// A space under the top bar (plan-left-nav-layout.md, step 4): the left nav and, right of it, the area holding the status
// strip (wider than a phone) above the work area. The whole of it pops out with the top bar, so it is searched too.
const spaceBodyEl = document.getElementById('space-body');
const spaceAreaEl = document.getElementById('space-area');
const $ = (id) => (id === 'canvas' ? canvasEl : document.getElementById(id) || canvasEl.querySelector(`#${id}`) || confEl.querySelector(`#${id}`) || topbarEl.querySelector(`#${id}`) || chatEl.querySelector(`#${id}`) || spaceBodyEl.querySelector(`#${id}`));
// Before anything else touches a header element -- the header itself is
// built here, not left static in space.html, so every #topbar-crumb,
// #recall-button etc. lookup below needs this to have already run.
renderTopbar();
if (new URLSearchParams(location.search).has('layout')) import('/layout-debug.js'); // a live geometry readout, see there
// The space's own bar. Wider than a phone it is the status strip (plan-space-status-strip.md, step 1: the phase chip and its
// track, in every view while the space has phases; the Workspace's controls are in the top bar), the row above the work
// area right of the left nav (#space-area; plan-left-nav-layout.md, step 4: it starts at the nav's right edge and runs over
// the canvas and the chat column to the window's right edge), and hides itself with nothing in it (style.css); on a phone
// it is the tab bar at the foot of the page (the strip is then a line under the top row): the modules to open (canvas.js
// fills #modules-menu) and More; in an aside Call, Chat, Back and Leave. It moves with the header when the app is popped out.
const subnav = document.createElement('div');
subnav.className = 'subnav';
subnav.id = 'subnav';
// The secondary nav is about the space, in two zones (plan-two-zone-nav.md, decisions 1, 4 and 5; see
// architecture-navigation.md): left, the module selector (the space's name is the top bar's breadcrumb and who
// is here is beside the bell, not repeated here: plan-primary-nav.md, decision 14); right, the space's actions: full screen, pop out, pulling people back
// from an aside, and leaving. The controls are registrations in the nav-bar registry (public/nav-bar.js), made below
// beside the code each one drives, as Workspace tools (`workspace`): the registry puts them in the top bar wider than a
// phone (placeSubnav, nav.setWorkspace) and here on a phone; a module's own tools (host.nav.set) go with them.
subnav.innerHTML = `
  <div class="nav-left subnav-left"></div>
  <span class="nav-right subnav-tools"></span>`;
spaceAreaEl.insertBefore(subnav, workEl);
nav.attach('secondary', subnav); // its tools are registered further down, once the state their `visible` reads exists
// The workspace tab the canvas holds (plan-layout-views.md, steps 2 and 3; plan-shared-workspaces.md, step 3): a module's
// workspace (calendar, maps, conference, whiteboard, documents ...), a shared workspace's id, or a workspace this person added;
// null while the space has none for them (or none is shown yet). Every view is a workspace: Calendar and Maps are their
// composite on the canvas. The canvas's tools (Full screen, Pop out) show on every tab (workspaceShown, below). For the
// visit only: entering a space resets it. (setView() further down is the conference's own layout, another thing.)
let currentLayoutTab = null;
// The Dashboard (plan-project-dashboard.md, step 5) is in the canvas's place now (showDashboard). The workspace in currentLayoutTab
// stays on the canvas behind it, so Continue and a workspace row bring it back as it was.
let dashShown = false;
let conferenceWas = false; // the Conference layout is drawn now (syncConferenceView)
// Where the call sits in this space, for this person (plan-workspaces.md, decision 7 and step 5): read on entering from
// the browser's record for the space (readColumnPref, applyColumnPref) and written with every choice (saveColumnPref).
// An aside has no record and keeps these.
let columnPref = { collapsed: false, callPosition: 'top', callFloat: false, conferencePosition: 'beside', conferenceCallOnly: false };
// The tab menu (plan-workspaces.md, decision 40; the page's shared menu, host-menu.js): a caret on each editable
// workspace's tab, wider than a phone (the Layout button is gone, decision 44). canvas.js draws the menu from its items
// (Open for you, Arrange) and the page's (tabMenuItems, further down), with this note as its last row: a short line canvas.js writes (onNote): a
// module that waits for a column because the window is too narrow, or how many Panel Mode could dock
// (plan-docked-limit.md). Empty, it takes no room; it stays in the page so a screen reader hears it as it changes.
// On a phone #modules-menu is the tab bar instead (canvas.js fills it; registered after placeSubnav() below, which
// decides phone or wide), there are no tabs, and there is no menu.
const noteHolder = document.createElement('div');
noteHolder.innerHTML = '<p class="module-chooser-note" id="modules-menu-note" role="status"></p>';
const menuNote = noteHolder.firstElementChild;
const moduleChooser = document.createElement('span');
moduleChooser.className = 'module-chooser';
moduleChooser.innerHTML = '<div class="module-chooser-list" id="modules-menu" role="group" hidden></div>';
// The tab bar is named by the module word (registerWordTools() below calls this once it is known).
function nameModuleChooser() {
  moduleChooser.querySelector('#modules-menu').setAttribute('aria-label', word('module', { many: true, cap: true }));
}
nameModuleChooser();
// On a phone the space bar is a tab bar at the bottom of the page, in the flow after the canvas, so
// the call toolbar sits directly above it whatever the browser does with its own bottom bar. Wider,
// it is the header's second row. On a phone the bar is the Tab bar family's (.sdk-tabbar, system.css) and the chooser's
// list holds its module tabs (`sdk-tabbar-tabs`, always shown, canvas.js draws them); wider it is a list under its button.
// Phone or wide is the header's own window: popped out, the header is in that window, whose width is its own (a
// 480 wide pop-out is a phone there, and its stylesheet says so). Re-checked as that window crosses the line, and
// when the header moves between windows (setUpPopoutWindow and its pagehide call placeSubnav()).
let phoneWatch = null; // { view, query } the header's window and its phone-width query, listened to
function phoneWidth() {
  const view = subnav.ownerDocument.defaultView || window;
  if (!phoneWatch || phoneWatch.view !== view) {
    phoneWatch?.query.removeEventListener('change', placeSubnav);
    const query = view.matchMedia('(max-width: 640px)');
    query.addEventListener('change', placeSubnav);
    phoneWatch = { view, query };
  }
  return phoneWatch.query.matches;
}
function placeSubnav() {
  const popped = topbarEl.ownerDocument !== document;
  if (popped && subnav.ownerDocument !== topbarEl.ownerDocument) topbarEl.appendChild(subnav); // popped out: into that window first, so its width decides
  const list = moduleChooser.querySelector('#modules-menu');
  const tabs = phoneWidth();
  subnav.classList.toggle('sdk-tabbar', tabs);
  if (list.classList.contains('sdk-tabbar-tabs') !== tabs) {
    list.classList.toggle('sdk-tabbar-tabs', tabs);
    list.classList.toggle('module-chooser-list', !tabs);
    if (tabs) list.removeAttribute('role'); else list.setAttribute('role', 'group');
    nameModuleChooser();
    list.hidden = !tabs;
    window.hostModules?.updateMenu(); // tabs or switches (not yet made on the first call)
  }
  placeColumnTools(); // Join the call and Who is here: in the side column and the top bar, wider than a phone only
  placeStatusStrip(tabs); // the status strip: this row wider than a phone, a line under the top row on a phone
  // The Workspace's tools (Layout, Full screen, Pop out, Pull participants back, a module's): in the top
  // bar wider than a phone, in the tab bar's "..." on a phone (nav-bar.js, `workspace`).
  nav.setWorkspace({ bar: tabs ? 'secondary' : 'primary' });
  nav.draw('secondary'); // the space bar folds again in the window it is in now (plan-phone-space-bar.md)
  // Wider than a phone the strip's row is the first thing in the area right of the left nav, above the work area; on a
  // phone the tab bar is the last thing in the page, after the work area; in a narrow popped-out window the header's
  // second row.
  if (!tabs) { if (subnav.parentNode !== spaceAreaEl || subnav.nextElementSibling !== workEl) spaceAreaEl.insertBefore(subnav, workEl); }
  else if (popped) { if (subnav.parentNode !== topbarEl) topbarEl.appendChild(subnav); }
  else document.body.appendChild(subnav);
  if (popped) nav.draw('primary'); // the header's phone menu follows that window too
  syncSpaceNav(); // the left nav: drawn wider than a phone only
  syncPhoneRows();
}
// Set further down with the phone's one top row; nothing to draw before that.
let syncPhoneRows = () => {};
// Set further down, once Join the call and Online exist (the column section); nothing to place before that.
let placeColumnTools = () => {};
// Set further down with the status strip (the phase chip's section); nothing to place before that.
let placeStatusStrip = () => {};
// The left nav (public/space-nav.js; plan-left-nav-layout.md, step 4), first in #space-body. What it holds and when it is
// drawn is set further down (syncSpaceNav, with the switcher, Set up and the workspaces); nothing to draw before that.
const spaceNav = createSpaceNav({
  iconClasses, // a cover card's faint icon: the admin's icon list says how an id draws (a brand icon is not a solid one)
  onAdd: (from) => openNewWorkspaceMenu(from), // the plus in the foot: its menu, never a workspace made on the press
  onFold: () => spaceNavFolded(),
  onPlace: (id, href) => goToPlace(id, href), // your places (Model 6): Home and the destinations without dropping a call
});
spaceBodyEl.prepend(spaceNav.el);
// Home's row (Model 6): with no space shown, the column sits left of Home in #home-body, as it sits left of the work area in a
// space; syncSpaceNav moves it.
const homeBodyEl = document.getElementById('home-body');
let syncSpaceNav = () => {};
// The left nav folded or opened (step 5): Set up names itself for the look it has now, and the canvas takes the width at
// once, by its own resize path (canvas.resized: the floating modules kept on it, the columns fitted) and the page's
// (applyLayout: the call's tiles, the chat column's widths held to the work area).
function spaceNavFolded() {
  paintSetupTool();
  canvas.resized();
  applyLayout();
}
let paintSetupTool = () => {}; // Set up's look for the place it is in (its section, further down)
placeSubnav();
// The phone's tab bar: the Workspace's, first in the tab bar's left zone, only where the window is a phone's width.
nav.register({ bar: 'secondary', zone: 'left', group: 'modules', id: 'module-chooser', order: 1, fold: false, icon: 'object-group', label: word('module', { many: true, cap: true }), element: moduleChooser, visible: () => phoneWidth(), workspace: 'only' });
// Only this page loads your profile, Manage and a module's page as an overlay over a running call instead of a real
// navigation (see openOverlay() below): the shared header asks first (app:open-profile, app:open-page, see the
// listeners by openOverlay()).
const call = new Room({ adaptiveStream: true, dynacast: true });
const tiles = new Map(); // participant identity (user key) -> tile element
const ghostTiles = new Map(); // identity -> tile element, for space members aside elsewhere
// What the live stream's aside-started message said of the aside each person went to (key -> { private, members }): someone
// outside an aside learns who it is with only from that, since presence names only the space they stepped out of.
const startedAsides = new Map();
const STARTED_ASIDE_MS = 15000; // a presence answer older than the message can still say they are here
const asideSelection = new Set(); // identities picked to pull aside together, before confirming
let me = null;
let spaceName = 'Coffee Pub'; // the space I am in, once joined; the environment's name before that
const presenceUsers = new Map(); // key -> { displayName, borderColor, online, space, ... } from /api/presence
let toldClosed = null; // the id of the closed space I was told of
let requestSpaces = []; // spaces I may only ask to enter (request access), as the narrow rows the server sends
let paintColumn = () => {}; // the left column's paint once it is wired (left-column.js, further down)
let presenceSpaces = []; // the spaces, with `mine` for the ones I may join
let currentSpace = null; // the space I am in, once joined
let viewingHome = false; // the space list shown while still connected (showSpaceList); the breadcrumb is empty then
let guestSpaceName = ''; // a guest link's space, named in the top bar's anchor before the guest enters
// Reloading the page keeps you in your space: the space is remembered for this tab (not across tabs or restarts) and rejoined when the
// page starts again. It is forgotten when you leave or are removed, but not when the page itself is going away.
let unloading = false;
addEventListener('pagehide', () => { unloading = true; });
addEventListener('pageshow', () => { unloading = false; });
// The live stream closes as the page goes (a page kept in the back-forward cache must not hold a connection) and opens
// again when the browser brings the page back; its next `ready` catches the chat up (openLive's onReady).
addEventListener('pagehide', () => liveStream?.suspend());
addEventListener('pageshow', (e) => { if (e.persisted) liveStream?.resume(); });
const REMEMBERED_SPACE = 'app.space';
const rememberSpace = (id) => { try { sessionStorage.setItem(REMEMBERED_SPACE, id); } catch { /* not remembered */ } };
const forgetSpace = () => { if (unloading) return; try { sessionStorage.removeItem(REMEMBERED_SPACE); } catch { /* nothing */ } };
const rememberedSpace = () => { try { return sessionStorage.getItem(REMEMBERED_SPACE) || ''; } catch { return ''; } };
// Being in the space and being in the conference are separate (plan-realtime-optional-livekit.md, step 5). In the space
// (`entered`) is the live stream being open: the canvas, the chat and who is here, from entering until leaving, with no
// call service at all. On the call (`inCall`) is the only time the page is connected to the call service: from Start or
// Join call (startCall, with the token POST /api/call/join answers) until hanging up, leaving or moving.
let entered = false;
let inCall = false;
// Which call the page is connected to: its space as it was then, { id, name, aside }, or null. In that space it is `inCall`; Away it stays on
// the call while the page goes to another space or Home (GitHub #1929), and then `callSpace` is set and `inCall` is false.
let callSpace = null;
const callElsewhere = () => Boolean(callSpace) && !inCall;
// Left the call since entering (Hang up, the conference closed): the space's "Join on entry" does
// not join them again until they enter a space again (GitHub #199). A pull keeps it; join() clears it.
let leftCall = false;
// Away (setAway, below): declared up here because what you hear (hearingOff) is set from page load on.
let isAway = false;
let awaySince = 0; // when it began (Date.now()), for the time in the top bar
let awayRestoreMic = false;
let awayRestoreCam = false;
let awayMessage = ''; // the away message others read (the "awayMessage" attribute), '' for a plain Away
let awayRestartCam = false; // a camera change (device, quality) made while away, applied on Back (restartCamera)
// Server-wide call feature toggles (Manage > Settings) -- these defaults
// hold until init() replaces them with whatever /api/branding actually says.
let features = { maxQuality: 720, allowScreenShare: true, allowAsides: true, allowPrivate: true, allowReactions: true, callService: true, conferenceEnabled: true };

// A guest link (/guest/<token>): no account, just a name and this space. The
// token both identifies which space's guest link this is and, appended to
// our own reads below, is this tab's only credential -- there's no session.
const GUEST_PREFIX = 'guest-';
const pathToken = location.pathname.startsWith('/guest/') ? decodeURIComponent(location.pathname.split('/')[2] || '') : null;
// The same address also opens a space for a guest who came through the guest door (the landing, /guest, links to
// /guest/<space id>): their cookie is their credential, so nothing rides on the address. Told apart by asking the door
// whether this is a space it lets this visitor into; if not, the address is a guest link's token.
async function doorGuestHere(id) {
  if (!id) return null;
  try {
    const res = await fetch('/api/guest-door', { credentials: 'same-origin', cache: 'no-store' });
    if (!res.ok) return null;
    const answer = await res.json();
    const space = (answer.spaces || []).find((s) => s.id === id);
    return space ? { guest: answer.guest, space, permissions: answer.permissions || {} } : null;
  } catch { return null; }
}
const doorGuest = await doorGuestHere(pathToken);
const guestToken = doorGuest ? null : pathToken; // a guest link's token: rides on the reads below
const guestMode = Boolean(pathToken); // any guest, by link or by the door: no account, no Set up, no creating
// What POST /api/guest-join hands the guest once they give a name: their pass, signed by the server, by which the live
// stream, presence and the call know them (as me.key, the id on it). For this page only: a reload asks the name again.
let guestPass = '';

// A picture URL for a slot, guest-aware: a guest identity (however many
// different guests are in the call) always shows the one shared guest
// picture set, and our own guest token (if we are the guest looking) rides
// along so the server recognises this tab without a session.
function imgUrl(key, slot, params = {}) {
  const isGuest = key.startsWith(GUEST_PREFIX);
  const urlKey = isGuest ? 'guest' : key;
  const urlSlot = isGuest && slot === 'profile' ? 'player' : slot;
  const q = new URLSearchParams(params);
  if (guestToken) q.set('guest', guestToken);
  const qs = q.toString();
  return `/img/${encodeURIComponent(urlKey)}/${urlSlot}${qs ? `?${qs}` : ''}`;
}

// The conference shows one set, chosen on the space: Character images, or
// Participant images (the usual, including a space still marked roleplaying).
// An aside uses the space it came from.
function conferenceSlot(spaceId, offline) {
  const space = presenceSpaces.find((r) => r.id === spaceId);
  const character = space?.profile === 'characters';
  if (offline) return character ? 'characterOffline' : 'playerOffline';
  return character ? 'character' : 'player';
}
// That set's picture, in the same order as the other views: this space's own,
// then this person's, then the default set. The profile photo is only the last
// step, when the image fails to load. A guest has no space
// picture, so they use the profile photo.
function spacePortraitUrl(key) {
  const spaceId = currentSpace?.isAside ? currentSpace.origin : currentSpace?.id;
  if (!spaceId || key.startsWith(GUEST_PREFIX)) return imgUrl(key, 'profile');
  return imgUrl(key, conferenceSlot(spaceId), { space: spaceId });
}
// One box. Only the address changes when the space's set changes, or when the
// picture is missing and the profile photo stands in.
function showConferencePortrait(img, key) {
  const src = spacePortraitUrl(key);
  if (img.dataset.src === src) return;
  img.dataset.src = src;
  img.onerror = () => { img.onerror = null; img.src = imgUrl(key, 'profile'); };
  img.src = src;
}

// An aside as the page lists it beside the spaces: its record, the environment's word for it, and the mark.
const asideEntry = (a) => ({ ...a, name: word('aside', { cap: true }), isAside: true });
// Whether I am in an aside right now: the call and a chat of its own (GitHub #2244), no modules or workspaces.
const inAside = () => Boolean(currentSpace?.isAside);
// The aside I am in as presence last told it (who came, who left), and its words (private-call.js). An owner may open an aside of others,
// but not a private conversation: its chat is its own people's, so they get none.
const asideNow = () => (inAside() ? presenceSpaces.find((r) => r.id === currentSpace.id) || currentSpace : null);
const nameOfKey = (key) => presenceUsers.get(key)?.displayName || '';
const asideSaid = (a) => ({ private: a.private, others: othersIn(a, me?.key, nameOfKey).map((p) => p.name), word: word('aside', { cap: true }) });
const inTalk = () => Boolean(inAside() && me?.key && (asideNow().members || []).includes(me.key));

// Who is where comes from GET /api/presence, which asks the call service only for who is on a call. When that does not
// answer, the page gives up and keeps what it already has: the space list and the call do not wait on it (GitHub #71). A
// little longer than the server's own two seconds, so a slow answer still arrives.
const PRESENCE_GIVE_UP_MS = 3000;

function adoptPendingSpace() {
  if (!currentSpace?.pending) return;
  const found = presenceSpaces.find((r) => r.id === currentSpace.id);
  if (!found) return;
  currentSpace = found;
  spaceName = spaceDisplayName(found);
  applyPermissions();
  updateRecallButton();
  updateCrumb();
}

// The aside I am in, as presence tells it now: its name (the others' names may only just have come), its chat's lines and the note.
function followAside() {
  if (!entered || !inAside()) return;
  const name = spaceDisplayName(asideNow());
  if (name !== spaceName) { spaceName = name; updateCrumb(); }
  paintAsideChat();
  syncWhoIsInCall();
  paintBackToCall();
}

async function loadPresence() {
  try {
    const url = guestToken ? `/api/presence?guest=${encodeURIComponent(guestToken)}` : doorGuest ? `/api/presence?space=${encodeURIComponent(doorGuest.space.id)}` : '/api/presence';
    const { users, spaces, asides, privateAsides: told } = await api('GET', url, undefined, undefined, AbortSignal.timeout(PRESENCE_GIVE_UP_MS));
    presenceUsers.clear();
    for (const u of users) presenceUsers.set(u.key, u);
    // The asides are their own record (plan-names step 8); the page lists them after the spaces, marked isAside, so
    // everything that finds where someone is reads one list.
    // A space I may only ask to enter comes as a narrow row (id, name, description, hasImage, request, no members): kept
    // apart, so nothing that reads a space's members ever meets one.
    requestSpaces = (spaces || []).filter((r) => r && (r.request || r.closed));
    presenceSpaces = [...(spaces || []).filter((r) => !(r && (r.request || r.closed))), ...(asides || []).map(asideEntry)];
    // The space I am in was closed for set up: said once (the server ends its call for those who may not be in it, call-ended).
    const closedNow = entered && currentSpace ? requestSpaces.find((r) => r.closed && r.id === currentSpace.id) : null;
    if (closedNow && toldClosed !== closedNow.id) { toldClosed = closedNow.id; noticeToast(`This ${word('space')} is closed for set up.`, { kind: 'danger' }); }
    else if (!closedNow) toldClosed = null;
    for (const [key, tile] of tiles) {
      const colour = presenceUsers.get(key)?.borderColor;
      if (colour) tile.style.setProperty('--talk', colour);
      updateBackgroundPlaceholder(tile, key);
      const portrait = tile.querySelector('.placeholder');
      if (portrait) showConferencePortrait(portrait, key);
    }
    privateAsides = told || [];
    presenceRead = true;
    renderSpaces();
    paintColumn(); // the column's projects, in the order and with the people of this read
    updatePhaseChip(); // the space's dates ride on its presence record: a change by someone else reaches the chip here
    followPhaseSet(); // and a change of the phases themselves
    // The invitation to a private conversation (an aside, so a call) is offered only where there can be one.
    const canInvite = features.callService && features.conferenceEnabled && features.allowPrivate;
    if (!guestMode) initDashboard({ users, spaces: presenceSpaces, me: me?.key }, { openInSpace, joinSpace: canInvite ? joinPrivate : null });
    if (!guestMode) initToday({ enterSpace: enterFromCard, spaces: takeSpaceRows, who: () => me }); // Today on Home (plan-today.md, phases 1b and 3): wired once, reads itself as Home shows; its `spaces` are the rows
    reconcileGhostTiles();
    renderGuestLink();
    updateRecallButton();
    if (inAside()) followAside();
    adoptPendingSpace();
  } catch (err) {
    // default colour stands; the next poll tries again
  }
}

// Owners only, who are never part of those (see /api/asides) and would otherwise not know one is going on: the two tools
// that end private conversations. Pull participants back ends those pulled out of the space I'm in; End private
// conversations ends those with no space (started by invitation), from any space and from Home.
let privateAsides = []; // all an owner is told of them: [{ origin?, members }]
const RECALLS = {
  'recall-button': { label: 'Pull participants back', counting: 'Rejoining in...', failed: 'pull participants back', reaches: (r) => Boolean(currentSpace) && r.origin === currentSpace.id },
  'end-private-button': { label: 'End private calls', counting: 'Ending in...', failed: 'end private conversations', body: { invited: true }, reaches: (r) => !r.origin },
};
const recallTimers = new Map(); // the tool's id -> its countdown

// The tool's `visible` (see its registration above): shown while its countdown runs, whatever else changes.
function recallWanted(id) {
  return recallTimers.has(id) || Boolean(hasOwnerRights(me) && privateAsides.some(RECALLS[id].reaches));
}

function updateRecallButton() {
  nav.draw(); // the tool is in the top bar wider than a phone, the tab bar's "..." on a phone
}

function resetRecallButton(id) {
  clearInterval(recallTimers.get(id));
  recallTimers.delete(id);
  const btn = $(id);
  if (!btn) return;
  btn.disabled = false;
  btn.innerHTML = `<i class="fa-solid fa-people-arrows fa-fw" aria-hidden="true"></i> ${RECALLS[id].label}`;
}

async function recallParticipants(id) {
  const btn = $(id);
  const { counting, failed, body } = RECALLS[id];
  try {
    await api('POST', '/api/asides/recall', body);
    btn.disabled = true;
    let n = 10;
    btn.textContent = `${counting} ${n}`;
    clearInterval(recallTimers.get(id));
    recallTimers.set(id, setInterval(() => {
      n -= 1;
      if (n <= 0) {
        resetRecallButton(id);
        updateRecallButton();
        return;
      }
      btn.textContent = `${counting} ${n}`;
    }, 1000));
  } catch (err) {
    setStatus(`${failed}: ${err.message}`, true);
  }
}

// The countdown a Private Conversation's own participants see once the
// admin recalls them -- a warning, not an instant yank, so it doesn't cut
// anyone off mid-sentence. Re-triggering (e.g. the admin clicks it twice)
// restarts the same countdown rather than stacking a second one.
let recallTimer = 0;
let recallGo = null;
// The countdown's end and the Go now button are the same move.
function goBackFromRecall(spaceId) {
  clearInterval(recallTimer);
  recallGo = null;
  $('recall-overlay').hidden = true;
  reconnectTo(spaceId, 'pulled back to the call...', { keepCall: true });
}
$('recall-go-now').addEventListener('click', () => { if (recallGo) recallGo(); });
function startRecallCountdown(spaceId, name) {
  clearInterval(recallTimer);
  recallGo = () => goBackFromRecall(spaceId);
  // No space to go back to (started by invitation): it ends, and I go Home.
  $('recall-back').hidden = !spaceId;
  $('recall-end').hidden = Boolean(spaceId);
  $('recall-space-name').textContent = name || 'the call';
  $('recall-overlay').hidden = false;
  let n = 10;
  $('recall-countdown').textContent = n;
  recallTimer = setInterval(() => {
    n -= 1;
    if (n <= 0) {
      goBackFromRecall(spaceId);
      return;
    }
    $('recall-countdown').textContent = n;
  }, 1000);
}

// A member of the space I'm in who is online but not actually connected
// here -- they're in a private aside elsewhere -- gets a placeholder tile:
// their picture stands in for video, dimmed, with who they stepped aside
// with, so they read as "still in the call" rather than looking like they
// hung up. Reconciled from the same polled /api/presence data that already
// drives the join screen's badges, since a genuine LiveKit disconnect
// alone can't tell "went to a private aside" apart from "actually left".
function othersLabel(members, exclude) {
  const names = members.filter((k) => k !== exclude).map((k) => presenceUsers.get(k)?.displayName).filter(Boolean);
  if (!names.length) return '';
  if (names.length === 1) return `with ${names[0]}`;
  return `with ${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`;
}

// The Aside/Private picture (their own, their space's, or the server-wide
// Default Images fallback) laid over their profile photo, same as OBS
// shows it over the Online/Offline picture -- a badge, not a replacement.
// Optional, so unlike the profile photo it simply stays hidden rather
// than falling back to anything when nothing resolves for that slot.
function setGhostBadge(img, key, slot) {
  img.hidden = true;
  img.onerror = () => { img.hidden = true; };
  img.onload = () => { img.hidden = false; };
  img.src = imgUrl(key, slot);
}

function ghostTile(key) {
  let tile = ghostTiles.get(key);
  if (tile) return tile;
  tile = document.createElement('div');
  tile.className = 'tile tile-ghost';
  tile.dataset.identity = key;
  const placeholder = document.createElement('img');
  placeholder.className = 'placeholder';
  placeholder.alt = '';
  placeholder.src = imgUrl(key, 'profile');
  tile.appendChild(placeholder);
  const badge = document.createElement('img');
  badge.className = 'tile-ghost-badge';
  badge.alt = '';
  badge.hidden = true;
  tile.appendChild(badge);
  const overlay = document.createElement('div');
  overlay.className = 'tile-ghost-overlay';
  const status = document.createElement('span');
  status.className = 'tile-ghost-status';
  status.textContent = `In ${word('aside', { a: true })}`;
  const withLine = document.createElement('span');
  withLine.className = 'tile-ghost-with';
  overlay.append(status, withLine);
  tile.appendChild(overlay);
  const name = document.createElement('span');
  name.className = 'name';
  tile.appendChild(name);
  ghostTiles.set(key, tile);
  placeInOrder(tile);
  return tile;
}

function removeGhost(key) {
  const tile = ghostTiles.get(key);
  if (!tile) return;
  tile.remove();
  ghostTiles.delete(key);
}

function reconcileGhostTiles() {
  if (!currentSpace || !inCall || !document.body.classList.contains('in-space')) return;
  let changed = false;
  for (const key of currentSpace.members) {
    if (key === me?.key) continue;
    if (tiles.has(key)) {
      if (ghostTiles.has(key)) { removeGhost(key); changed = true; }
      continue;
    }
    const user = presenceUsers.get(key);
    // Stepped out of this space (presence says so, aside record or not), or in an aside the page can see.
    const away = asidePlaceholder(user, currentSpace, presenceSpaces, startedAsides.get(key));
    if (away) {
      const tile = ghostTile(key);
      tile.classList.toggle('tile-ghost-private', away.private);
      setGhostBadge(tile.querySelector('.tile-ghost-badge'), key, away.private ? 'playerPrivate' : 'playerAside');
      tile.querySelector('.name').textContent = user.displayName;
      tile.querySelector('.tile-ghost-status').textContent = away.private ? 'In a private conversation' : `In ${word('aside', { a: true })}`;
      // Who a private word is with stays off the record here too, same as
      // it's kept off the OBS-facing recording -- everyone else at the
      // call only gets to know that it's happening, not with whom.
      tile.querySelector('.tile-ghost-with').textContent = away.private ? '' : othersLabel(away.members, key);
      changed = true;
    } else {
      // Back, or gone: forget what the message said, once presence has had time to catch up with it.
      if (Date.now() - (startedAsides.get(key)?.at || 0) > STARTED_ASIDE_MS) startedAsides.delete(key);
      if (ghostTiles.has(key)) {
        removeGhost(key);
        changed = true;
      }
    }
  }
  for (const key of [...ghostTiles.keys()]) {
    if (!currentSpace.members.includes(key)) { removeGhost(key); changed = true; }
  }
  if (changed) applyLayout();
}

// A space's name for display: asides carry no useful
// stored name, so build one from whoever else is in it.
function spaceDisplayName(r) {
  if (!r?.isAside) return r?.name || spaceName;
  // Says "Private" rather than "Aside" whenever it is one, so whoever is in it can tell at a glance that it is off the record.
  return privateName(asideSaid(r));
}

// Home's space cards (plan-home-vision.md, decision 8 and the 5b picture): one card a space I belong to, in the order Today's read
// gives (GET /api/today's `spaces`, handed in by today.js through takeSpaceRows, with the read's `needs` and `since`), then those I
// may join, ask to enter, and my asides. No groups. A card says, from that read only: one sentence of what the space needs from me
// (how many things, how late the oldest overdue one is, or that it runs behind), the phase words with the pace (an arrow down when
// behind or late, up when ahead, and its words: the shared .sdk-pace), the thin track, the Budget bar where a module reports a share
// (`facts` with a `progress`), a button for each module on there that I may read (`doors`, with how many of its things need me), "N new
// since <day>" and the faces of those there now. A space with nothing for me (no needs, nothing new, not behind) is the same card,
// after the others (Thomas, 2026-12-20): "Nothing needs you here" as a small status line, then what it has (phases, bars, its
// description, who is in it, my last visit, what was finished, its module buttons). Nothing the read does not say is
// drawn. Until the read answers,
// or when it fails, a card is the space's name alone, so every space can still be entered. The card's one link (its name,
// .sdk-open: the whole card) enters the space by enterFromCard; Ctrl or the middle button opens it in a new tab ("/#join=<id>").
let spaceRows = null; // Today's `spaces` by id, each with its place in the server's order (rank), or null without an answer
let spaceNeeds = new Map(); // the read's `needs` rows by space id
let spaceSince = ''; // the read's `since`: when the person last left Home (ISO), or ''
let spaceRead = 'waiting'; // the read: 'waiting' for its first answer, 'ok', or 'failed' (failed or refused)
function takeSpaceRows(list, read = {}) {
  spaceRows = Array.isArray(list) ? new Map(list.filter((s) => s && typeof s.id === 'string').map((s, rank) => [s.id, { ...s, rank }])) : null;
  spaceRead = spaceRows ? 'ok' : 'failed';
  spaceNeeds = new Map();
  for (const r of Array.isArray(read.needs) ? read.needs : []) {
    const id = r && r.space && r.space.id;
    if (typeof id !== 'string') continue;
    if (!spaceNeeds.has(id)) spaceNeeds.set(id, []);
    spaceNeeds.get(id).push(r);
  }
  spaceSince = typeof read.since === 'string' ? read.since : '';
  renderSpaces();
}
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const FACT_OLD_MS = 24 * 60 * 60 * 1000; // a fact older than a day says how old it is
function factAge(at) {
  const ms = Date.now() - Date.parse(at || '');
  if (!Number.isFinite(ms) || ms < 0) return '';
  const hours = Math.floor(ms / 3600000);
  if (hours < 1) return 'just now';
  if (hours < 24) return `${plural(hours, 'hour', 'hours')} ago`;
  return `${plural(Math.floor(hours / 24), 'day', 'days')} ago`;
}
// What a card says under its name: the phase words and what comes next. The pace is its own status after them.
function phaseWords(p) {
  if (!p || typeof p.words !== 'string') return '';
  let then = p.next || '';
  const name = p.words.split(' · ')[0];
  if (name && then.startsWith(`${name} `)) then = ''; // "Planning · 10 days to go" says "Planning in 10 days" already
  return [p.words, then].filter(Boolean).join(' · ');
}
// The pace as the card draws it (the shared .sdk-pace): its words in its tone, with an arrow down when behind or late, up when ahead,
// none when on pace.
function cardPace(p) {
  const status = paceStatus(p);
  if (!status) return null;
  return { ...status, behind: status.dir === 'down' };
}
// How many of a space's things need me.
const needsOf = (s) => (s ? Math.max(Number(s.needs) || 0, (spaceNeeds.get(s.id) || []).length) : 0);
// The card's one sentence: what the space needs from me, from the read's own counts: { needs: "2 need you", late: "1 late", days } (the days
// the oldest late thing is late), { plain } for a line with no count, or null when there is nothing to say.
function leadWords(s, needs, pace) {
  const n = needsOf(s);
  const overdue = needs.filter((r) => r.why === 'overdue');
  if (overdue.length) {
    const most = Math.max(1, ...overdue.map((r) => -(Number(r.days) || 0)));
    return { needs: needsWords(n), late: `${overdue.length} late`, days: most };
  }
  if (n > 0) return { needs: needsWords(n) };
  if (pace && pace.behind) return { plain: 'Nothing waits on you, but it runs behind' };
  if (Number(s.changed) > 0) return { plain: 'Nothing needs you right now' };
  return null;
}
// "since Wed" (or "since 9:40 AM" when that was today): when the person last left Home, in their zone.
function sinceWords(since) {
  const ms = Date.parse(since || '');
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms);
  if (d.toDateString() === new Date().toDateString()) return `since ${new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(d)}`;
  return `since ${new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(d)}`;
}
// The work bar (Home, one bar per project; plan-home-vision.md, principle 7): how much of the work is done, from the read's own tally
// ("3 of 8 done", "1 of 3 phases done"), the numbers in words over the shared bar. null when the read has no count (a dates measure,
// or nothing to count yet): nothing is drawn, nothing guessed. Not "in flight", "stalled" or "will it make the date": those need a
// record over time and a rule that do not exist yet.
export function workShare(phases) {
  const m = phases && typeof phases.tally === 'string' ? /^(\d+) of (\d+) (?:phases )?done$/.exec(phases.tally) : null;
  const done = m ? Number(m[1]) : 0;
  const total = m ? Number(m[2]) : 0;
  return total > 0 && done <= total ? { words: phases.tally, pct: Math.round((done / total) * 100), done, total } : null;
}
// Draws the work bar into `box` (its [data-work-words] and .sdk-progress); returns its words ('' when hidden).
function paintWork(box, s, show) {
  const w = show ? workShare(s && s.phases) : null;
  box.hidden = !w;
  if (!w) return '';
  box.querySelector('[data-work-words]').textContent = w.words;
  const bar = box.querySelector('.sdk-progress');
  bar.querySelector('.sdk-progress-fill').style.setProperty('--pct', `${w.pct}%`);
  bar.dataset.pct = String(w.pct);
  return w.words;
}
// The Budget bar: the first fact with a share (Budget's "spent of the target"), its words over a bar; over the target, the danger fill.
function moneyFact(s) {
  const facts = s && Array.isArray(s.facts) ? s.facts : [];
  return facts.find((f) => f && typeof f.progress === 'number' && Number.isFinite(f.progress)) || null;
}
// The Budget bar's words, fill and age, as a card draws it: into `box` (its words, its age, its .sdk-progress). Returns
// the words ('' and the box hidden when there is no fact).
function paintMoney(box, fact, factsAt, { words: wordsEl, age: ageEl }) {
  box.hidden = !fact;
  // Its words, then its value ("$300 over", "$1,800 left"); a value that says "over" stands for the words' own " · over".
  const value = fact && fact.value ? String(fact.value) : '';
  const text = fact ? String(fact.text || '').replace(/ · over$/, value && /\bover\b/i.test(value) ? '' : ' · over') : '';
  const words = [text, value].filter(Boolean).join(' · ');
  wordsEl.textContent = words;
  const bar = box.querySelector('.sdk-progress');
  const over = Boolean(fact) && /\bover\b/i.test(String(fact.value || fact.text || ''));
  bar.classList.toggle('over', over);
  bar.querySelector('.sdk-progress-fill').style.setProperty('--pct', `${fact ? Math.round(Math.min(1, Math.max(0, fact.progress)) * 100) : 0}%`);
  // A fact is as fresh as its module's last report: older than a day, it says how old.
  const age = fact && factsAt && Date.now() - Date.parse(factsAt) > FACT_OLD_MS ? factAge(factsAt) : '';
  ageEl.textContent = age;
  ageEl.hidden = !age;
  return words;
}
// A space with nothing for me: no needs, nothing new, not behind.
function quietSpace(s) {
  if (!s) return false;
  const pace = cardPace(s.phases);
  return !(Number(s.needs) > 0) && !(Number(s.changed) > 0) && !(pace && pace.behind) && !(spaceNeeds.get(s.id) || []).length;
}
// Who is in a space, from its presence entry (`members`, the keys of its members): "Just you", "4 people", or '' when it says none.
function peopleWords(r) {
  const keys = Array.isArray(r?.members) ? r.members : [];
  if (!keys.length) return '';
  return keys.length === 1 && keys[0] === me?.key ? 'Just you' : plural(keys.length, 'person', 'people');
}
// A space with nothing for me is drawn as the same card as the rest (Thomas, 2026-12-20: a card with some facts, not a one-line
// row). `about` (an enterable space of mine, once Today's read has answered): its description, who is in it and my last visit, on a
// card that does not need me (quiet, or one the read does not speak of, such as a space an owner sees but is not a member of).
function paintSpaceCard(card, r, s, { about = false } = {}) {
  const doc = card.ownerDocument;
  const needs = s ? spaceNeeds.get(s.id) || [] : [];
  const pace = s ? cardPace(s.phases) : null;
  const quiet = quietSpace(s);
  card.toggleAttribute('data-quiet', quiet);
  // The read does not speak of this space (and has answered): no sentence, since nothing is known of what it needs.
  card.toggleAttribute('data-unread', about && !s);
  // The sentence: what it needs from me, or that nothing does (a fact, never who runs it). Something late leads with the lateness line
  // (today.js, latelineHtml: a triangle a day up to a week, then one; the sentence says the number), a picture beside its words.
  // On a quiet card it is a small status line, "Nothing needs you here", and the card goes on to say what it has.
  const lead = card.querySelector('[data-lead]');
  const sentence = s ? (quiet ? { plain: 'Nothing needs you here' } : leadWords(s, needs, pace)) : null;
  lead.innerHTML = sentence && sentence.late ? latelineHtml(sentence.days) : '';
  if (sentence && sentence.needs) {
    const strong = doc.createElement('b');
    strong.textContent = sentence.needs;
    lead.append(strong);
    if (sentence.late) {
      const late = doc.createElement('span');
      late.className = 'space-choice-late';
      late.textContent = sentence.late;
      lead.append(' \u00b7 ', late);
    }
  } else if (sentence) lead.append(sentence.plain);
  lead.hidden = !sentence;
  lead.dataset.tone = sentence && sentence.late ? 'danger' : '';
  // The phase words and the pace, and the thin track: on every card the read speaks of, quiet or not, when it has phases.
  const { words: phase, showPace } = paintPhase(card, s, pace, true);
  // The work bar: how much is done, in words over a bar (the words say it, so the bar is not read).
  // (Never the bare [data-work]: a band of the track above it wears that too, journey-layout.js.)
  const workWords = paintWork(card.querySelector('.space-choice-money[data-work]'), s, true);
  // The Budget bar, only where a module reports a share; its words say it, so the bar is not read.
  const fact = s ? moneyFact(s) : null;
  const money = card.querySelector('[data-money]');
  const moneyWords = paintMoney(money, fact, s && s.factsAt, { words: money.querySelector('[data-money-words]'), age: money.querySelector('[data-age]') });
  // What the space is and who is in it, on a card that does not need me: its description (one line), then "4 people · Last visit
  // 3 days ago" (the read's `visited`; none said when it has none).
  const showAbout = about && (quiet || !s);
  const desc = card.querySelector('.space-choice-desc');
  const description = showAbout && typeof r.description === 'string' ? r.description.trim() : '';
  desc.textContent = description;
  desc.hidden = !description;
  const aboutEl = card.querySelector('[data-about]');
  const visit = showAbout && s && s.visited ? factAge(s.visited) : '';
  const aboutWords = showAbout ? [peopleWords(r), visit ? `Last visit ${visit}` : ''].filter(Boolean).join(' · ') : '';
  aboutEl.textContent = aboutWords;
  aboutEl.hidden = !aboutWords;
  // The modules on there that I may read (`doors`): a button each that enters the space with that module open, and how many of its
  // things need me; at most four (doorsShown), then More, which enters the space onto its Dashboard, where every module is. At the
  // sentence's end the small Dashboard link, on every card the read speaks of: it enters onto the Dashboard too (plan-project-dashboard.md,
  // "In the left column and on Home"), whatever the space opens on; the card itself opens where the space says.
  paintDoors(card, r, s && Array.isArray(s.doors) ? s.doors : []);
  const dashLink = card.querySelector('[data-dashboard]');
  dashLink.hidden = !s;
  if (s) {
    dashLink.href = `/#join=${encodeURIComponent(r.id)}&dashboard`;
    dashLink.setAttribute('aria-label', `Dashboard of ${spaceDisplayName(r)}`);
  } else dashLink.removeAttribute('href');
  card.querySelector('[data-status]').hidden = !s;
  // The foot: what is new since I last left Home.
  const fresh = card.querySelector('[data-new]');
  const changed = s ? Number(s.changed) || 0 : 0;
  // "3 new since Tue · 2 finished this week": the finished words only when more than none.
  fresh.textContent = [changed > 0 ? [`${changed} new`, sinceWords(spaceSince)].filter(Boolean).join(' ') : '', s ? finishedWords(finishedOf(s), finishedBeforeOf(s)) : ''].filter(Boolean).join(' · ');
  fresh.hidden = !fresh.textContent;
  const inCall = s ? Number(s.inCall) || 0 : 0;
  const here = s ? Number(s.here) || 0 : 0;
  card.querySelector('[data-foot]').hidden = fresh.hidden;
  // Said with the card's link: its sentence, its words, its counts and who is there.
  card.querySelector('[data-said]').textContent = [lead.textContent.replace(/\.$/, ''), phase, showPace ? pace.words : '', workWords, moneyWords, description, aboutWords, fresh.textContent, here ? `${here} here` : '', inCall ? `${inCall} in the call` : ''].filter(Boolean).join('. ');
}
// The read's doors that can be drawn: a module id and its name.
const doorList = (doors) => (Array.isArray(doors) ? doors : []).filter((d) => d && typeof d.module === 'string' && d.module && typeof d.name === 'string');
// The most module buttons a card shows (plan-home-vision.md, 5b step 5): with more, those that need me come first (the most needs
// first), then the rest in module order up to four, and More enters onto the Dashboard, which shows them all. Four or fewer: all, in module
// order.
const DOORS_ON_CARD = 4;
function doorsShown(list) {
  if (list.length <= DOORS_ON_CARD) return list;
  const needing = list.map((d, i) => ({ d, i, n: Number(d.needs) > 0 ? Number(d.needs) : 0 })).filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n || a.i - b.i).map((x) => x.d);
  const rest = list.filter((d) => !needing.includes(d));
  return [...needing, ...rest].slice(0, DOORS_ON_CARD);
}
// The phase words and the pace (the shared .sdk-pace), and the thin track, in `box` (a card): its [data-where] with
// [data-words] and [data-pace], and its [data-track]. `show` false (a quiet card) draws none of them.
function paintPhase(box, s, pace, show) {
  const where = box.querySelector('[data-where]');
  const words = s && show ? phaseWords(s.phases) : '';
  where.querySelector('[data-words]').textContent = words;
  const paceEl = where.querySelector('[data-pace]');
  const showPace = Boolean(pace) && show;
  paceEl.hidden = !showPace;
  paceEl.dataset.tone = showPace ? pace.tone : 'neutral';
  if (showPace && pace.dir) paceEl.dataset.dir = pace.dir;
  else delete paceEl.dataset.dir;
  const arrow = paceEl.querySelector('i');
  arrow.className = showPace && pace.dir ? `fa-solid fa-arrow-${pace.dir} fa-fw sdk-pace-arrow` : 'sdk-pace-arrow';
  arrow.hidden = !(showPace && pace.dir);
  paceEl.querySelector('[data-pace-words]').textContent = showPace ? pace.words : '';
  where.hidden = !words && !showPace;
  // The thin track: the strip's segments, laid out at the box's width (layoutSpaceTracks).
  const track = box.querySelector('[data-track]');
  const segments = s && show && s.phases && Array.isArray(s.phases.segments) ? s.phases.segments : null;
  track.hidden = !segments || !segments.length;
  const key = segments ? JSON.stringify(segments) : '';
  if (track.dataset.key !== key) { track.dataset.key = key; track.dataset.width = ''; track._segments = segments; }
  // Under a card's track, where it stands in words ("Phase 3 of 5", the read's `phases.label.of`).
  const phaseOf = box.querySelector('[data-phase-of]');
  if (phaseOf) {
    const of = !track.hidden && s.phases.label && typeof s.phases.label.of === 'string' ? s.phases.label.of : '';
    phaseOf.textContent = of;
    phaseOf.hidden = !of;
  }
  return { words, showPace };
}
// A card's module buttons: drawn again only when its doors change (a button keeps its focus across Today's reads).
function paintDoors(card, r, doors) {
  const box = card.querySelector('[data-doors]');
  const list = doorList(doors);
  const shown = doorsShown(list);
  const more = list.length - shown.length;
  const key = JSON.stringify([shown.map((d) => [d.module, d.name, Number(d.needs) || 0]), more]);
  box.hidden = !list.length;
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  const name = spaceDisplayName(r);
  box.setAttribute('aria-label', `Open in ${name}`);
  const buttons = doorButtons(shown, name);
  if (more) {
    // More: the Dashboard, where every module is (a quiet button; its name says how many more).
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn btn-small btn-quiet space-choice-door-more';
    b.dataset.doorsMore = '';
    b.textContent = 'More';
    b.setAttribute('aria-label', `${more} more in ${name}: the Dashboard`);
    buttons.push(b);
  }
  box.replaceChildren(...buttons);
}
// The module buttons themselves (a card's): the module's name and how many of its things need me as a badge.
function doorButtons(list, name) {
  return list.map((d) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn btn-small sdk-door';
    b.dataset.door = d.module;
    const needs = Number(d.needs) > 0 ? Number(d.needs) : 0;
    b.setAttribute('aria-label', `Open ${d.name} in ${name}${needs ? `, ${needs} ${needs === 1 ? 'needs' : 'need'} you` : ''}`);
    const words = document.createElement('span');
    words.className = 'sdk-door-name';
    words.textContent = d.name;
    b.append(words);
    if (needs) {
      const badge = document.createElement('span');
      badge.className = 'sdk-badge';
      badge.setAttribute('aria-hidden', 'true');
      badge.textContent = String(needs);
      b.append(badge);
    }
    return b;
  });
}
// Lays each card's thin track out at its width (journeyLayout, the phone's line: a least of 6px), and draws it (journeyBands, not
// a stop of its own: the card's link says the phase). Again when the list's width changes.
function layoutSpaceTracks() {
  const L = window.JourneyLayout;
  const list = $('spaces');
  if (!L || !list || !L.journeyBands) return;
  const tracks = [...list.querySelectorAll('[data-track]:not([hidden])')];
  for (const track of tracks) {
    const width = Math.round(track.getBoundingClientRect().width);
    if (!width || !track._segments || track.dataset.width === String(width)) continue;
    track.dataset.width = String(width);
    const lay = L.journeyLayout(track._segments, width, { min: 6, gapMin: 3 });
    track.replaceChildren(...L.journeyBands(track.ownerDocument, track._segments, lay, { focus: false }));
  }
}
// The cards in an even grid (Thomas, 2026-12-18, the second layout pass: no card alone on a row). The list is two or three columns by
// its width (one on a phone, one track), each column two grid tracks, so a row of two cards can share the width evenly too. The card that needs me
// most (data-size="large") spans two columns only where that fills its rows better: never when it would leave one card alone on the
// last row while equal cards would not. The last row's cards share its width, so no row ends in a hole. The cards that do not need me
// (quiet, then those not in the read) start a row of their own after the rest and are shared evenly over their rows (five in three
// columns: three and two), so the cards in a row say about as much. The one-line kinds (joinable, asides, the ghost card) take the whole width
// as before (style.css).
const ONE_LINE = '.joinable, .requestable, .aside';
const AFTER = '[data-quiet], [data-unread]';
function layoutCards() {
  const list = $('spaces');
  if (!list) return;
  const width = list.getBoundingClientRect().width;
  // Hidden (Home behind a canvas): no width to measure, so the grid it had stays; laid out as one column, Home
  // would come back as one for a frame, and the focus put back on a card would scroll the page to where that card was in it.
  if (!width) return;
  const cols = width >= 960 ? 3 : width >= 600 ? 2 : 1;
  const all = [...list.querySelectorAll(':scope > .space-choice')];
  for (const c of all) if (c.matches(ONE_LINE)) { c.style.gridColumn = ''; c.removeAttribute('data-span'); }
  const gridded = all.filter((c) => !c.matches(ONE_LINE));
  const drawn = gridded.filter((c) => !c.matches(AFTER));
  // Those the read does not speak of (data-unread) start a row of their own after the quiet ones: they say less.
  const groups = [gridded.filter((c) => c.matches('[data-quiet]')), gridded.filter((c) => c.matches('[data-unread]:not([data-quiet])'))];
  const tracks = cols > 1 ? cols * 2 : 1;
  list.style.setProperty('--home-cols', String(tracks));
  list.dataset.cols = String(cols);
  // Rows of `cols` units: a card is one unit, the large one two. Returns the rows (each a list of [card, units]).
  const rows = (big) => {
    const out = [];
    let row = [];
    let used = 0;
    for (const c of drawn) {
      const units = big && c === big ? Math.min(2, cols) : 1;
      if (used + units > cols) { out.push(row); row = []; used = 0; }
      row.push([c, units]);
      used += units;
    }
    if (row.length) out.push(row);
    return out;
  };
  const lone = (r) => r.length > 1 && r[r.length - 1].length === 1 && r[r.length - 1][0][1] === 1;
  const large = cols > 1 ? drawn.find((c) => c.dataset.size === 'large') || null : null;
  const withLarge = large ? rows(large) : null;
  const plain = rows(null);
  const chosen = withLarge && !lone(withLarge) ? withLarge : plain;
  // The cards that do not need me: as few rows as the columns allow, the cards shared evenly over them (the fuller rows first).
  const quietRows = [];
  for (const after of groups) {
    const lines = Math.ceil(after.length / cols);
    for (let i = 0, at = 0; i < lines; i += 1) {
      const n = Math.ceil((after.length - at) / (lines - i));
      quietRows.push(after.slice(at, at + n).map((c) => [c, 1]));
      at += n;
    }
  }
  for (const row of [...chosen, ...quietRows]) {
    const units = row.reduce((n, [, u]) => n + u, 0);
    // A short last row: its cards share the whole width (two tracks a unit, stretched to the row).
    const scale = tracks / units;
    for (const [c, u] of row) {
      c.style.gridColumn = cols > 1 ? `span ${Math.round(u * scale)}` : '';
      c.toggleAttribute('data-span', u > 1);
    }
  }
}
if (typeof ResizeObserver === 'function' && $('spaces')) {
  const watch = new ResizeObserver(() => { layoutCards(); layoutSpaceTracks(); });
  watch.observe($('spaces'));
}

// The card's disc: the space's picture, else the first letter of its name (an aside a phone, a space I may only ask for a lock).
function paintMono(card, { src = '', icon = '', name = '' }) {
  const img = card.querySelector('.space-choice-image');
  img.hidden = !src;
  if (src && img.dataset.src !== src) {
    img.dataset.src = src;
    img.src = src;
  }
  const glyph = card.querySelector('[data-icon]');
  glyph.className = icon ? `fa-solid fa-${icon} fa-fw` : '';
  glyph.hidden = Boolean(src) || !icon;
  const initial = card.querySelector('[data-initial]');
  initial.textContent = src || icon ? '' : ([...String(name).trim()][0] || '').toLocaleUpperCase();
  initial.hidden = !initial.textContent;
}

// The head of a project's card (one I may enter): the shared card head, the same as its card on its Dashboard (createCardHead,
// space-dashboard-pieces.js), with the count of what needs me, the card's own marks and who is there now. No line under the name: the
// card's sentence sits right under the head. The one-line kinds keep the disc and the name, and their marks beside them.
function paintProjectHead(card, r, s, on) {
  const line = card.querySelector('[data-line-head]');
  const marks = card.querySelector('[data-marks]');
  line.hidden = on;
  card.classList.toggle('space-choice-door', on);
  if (!on) {
    if (card._head) { card._head.el.remove(); card._head = null; }
    if (marks.parentNode !== line) line.append(marks);
    return;
  }
  if (!card._head) {
    card._head = createCardHead({ tag: 'strong', portraitUrl: (k) => profilePortraitUrl(k, guestToken), profileUrl: (k) => profilePortraitUrl(k, guestToken) });
    line.before(card._head.el);
    card._head.marks.append(marks);
  }
  card._head.draw({
    eyebrow: word('space', { cap: true }), name: spaceDisplayName(r), icon: spaceCrumbIcon(r),
    needs: s && !quietSpace(s) ? needsOf(s) : 0, here: s && s.here, inCall: s && s.inCall, faces: s && s.faces,
  });
}

// A space I may join takes the left column's mark (plan-left-nav-cards.md, decision 13): the shared mark (its square picture, else its
// initial on its colour) in place of the disc. An aside and a space I may only ask for keep the disc.
function paintProjectMark(card, r, on) {
  const mono = card.querySelector('.space-choice-mono');
  const have = card.querySelector('.space-choice-head > .sdk-space-mark');
  if (!on) { if (have) have.remove(); mono.hidden = false; return; }
  mono.hidden = true;
  const mark = r.hasImage ? `/img/space/${encodeURIComponent(r.id)}` : '';
  const key = [spaceDisplayName(r), r.tone || '', mark].join('\n');
  if (have && have.dataset.key === key) return;
  const fresh = drawSpaceMark({ name: spaceDisplayName(r), tone: r.tone, mark }, {});
  fresh.dataset.key = key;
  if (have) have.replaceWith(fresh); else mono.before(fresh);
}

function renderSpaces() {
  const list = $('spaces');
  if (!list) return;
  const keep = new Set();
  // Mine first, in Today's order
  // (the server's: something for me first, then by my last visit), the quiet ones after the rest; then those I may join; my asides last.
  const rank = (r) => (spaceRows && spaceRows.has(r.id) ? spaceRows.get(r.id).rank : Infinity);
  // After them, those that do not need me: quiet, or (once the read has answered) not in it at all.
  const quietOf = (r) => (spaceRows && (!spaceRows.has(r.id) || quietSpace(spaceRows.get(r.id))) ? 1 : 0);
  const mine = presenceSpaces.filter((x) => x.mine && !x.isAside).map((r, i) => ({ r, i }))
    .sort((a, b) => (quietOf(a.r) - quietOf(b.r)) || (rank(a.r) - rank(b.r)) || a.i - b.i).map((x) => x.r);
  const order = [...mine, ...presenceSpaces.filter((x) => !x.mine && x.entry && !x.isAside), ...presenceSpaces.filter((x) => x.mine && x.isAside && !(x.left || []).includes(me?.key))];
  let large = false; // the first card that needs me is the large one
  for (const r of order) {
    keep.add(r.id);
    let card = list.querySelector(`[data-space="${CSS.escape(r.id)}"]`);
    if (!card) {
      card = document.getElementById('space-choice').content.firstElementChild.cloneNode(true);
      applyWords(card); // the template's data-fill titles, in this environment's words
      card.dataset.space = r.id;
      card.querySelector('[data-join]').dataset.join = r.id;
      card.querySelector('[data-said]').id = `space-said-${r.id}`;
      card.querySelector('[data-go]').setAttribute('aria-describedby', `space-said-${r.id}`);
      list.insertBefore(card, $('home-add-space')); // put in its place below
    }
    if (card.classList.contains('requestable')) { // my request was answered: it is a card like the rest now
      card.classList.remove('requestable');
      card.querySelector('[data-ask-box]').hidden = true;
      card.querySelector('.space-choice-desc').hidden = true;
    }
    card.classList.toggle('aside', Boolean(r.isAside));
    // Entering is the card's one link (plan-entering.md: joining the call is a separate choice inside). A space I may enter but have
    // not joined has Join, then it is a card like the rest; an aside is a call, so its button reads Join with the phone
    // (plan-environment-templates.md, addendum 4). Still connected to this one (just browsing Home, showSpaceList()): the link says
    // so, and takes me back.
    const back = entered && currentSpace?.id === r.id;
    const joinable = !r.mine; // a space I may enter but have not joined: Join, then it is a space like the rest
    const enterable = !r.isAside && !joinable;
    card.classList.toggle('joinable', joinable);
    card.classList.toggle('here-now', back);
    const go = card.querySelector('[data-go]');
    go.classList.toggle('sdk-open', enterable);
    if (enterable) go.href = `/#join=${encodeURIComponent(r.id)}`;
    else go.removeAttribute('href');
    go.hidden = !enterable;
    if (enterable) {
      go.dataset.tip = back ? `Back to ${spaceDisplayName(r)}` : `${verb('enter')} ${spaceDisplayName(r)}`;
      go.setAttribute('aria-label', spaceDisplayName(r));
    } else {
      go.removeAttribute('data-tip');
      go.removeAttribute('aria-label');
    }
    const enter = card.querySelector('[data-join]');
    enter.hidden = enterable;
    const action = back ? 'Back' : 'Join';
    card.querySelector('[data-join-icon]').className = `fa-solid fa-${r.isAside ? 'phone' : 'user-plus'} fa-fw`;
    card.querySelector('[data-join-label]').textContent = action;
    if (enter.dataset.tip !== action) enter.dataset.tip = action;
    const link = card.querySelector('[data-link]');
    link.hidden = !r.link;
    card.querySelector('.space-choice-actions').hidden = enterable && !r.link; // nothing to press but the card itself: no empty row
    if (r.link) {
      link.href = r.link;
      link.querySelector('i').className = `${iconClasses(r.linkIcon || 'link')} fa-fw`;
    }
    card.querySelector('.space-choice-name').textContent = spaceDisplayName(r);
    card.querySelector('[data-back]').hidden = !back;
    // "Made by Claude (Thomas's set-up agent)" and Keep, for owners and the admin, until Keep (plan-admin-agent.md).
    drawMadeMark(card.querySelector('[data-made]'), r, {
      show: hasOwnerRights(me) && !r.isAside,
      api, word,
      onKept: () => { delete r.madeBy; renderSpaces(); loadPresence(); },
      onError: (text) => { $('join-error').textContent = text; $('join-error').hidden = false; },
    });
    paintMono(card, { src: !r.isAside && r.hasImage ? `/img/space/${encodeURIComponent(r.id)}` : '', icon: r.isAside ? 'phone' : '', name: spaceDisplayName(r) });
    paintProjectMark(card, r, joinable);
    paintSpaceTone(card, enterable ? r.tone : '');
    const s = enterable && spaceRows ? spaceRows.get(r.id) || null : null;
    paintProjectHead(card, r, s, enterable);
    paintSpaceCard(card, r, s, { about: enterable && spaceRead === 'ok' });
    const big = !large && Boolean(s) && !quietSpace(s) && (Number(s.needs) > 0 || (spaceNeeds.get(s.id) || []).length > 0);
    if (big) large = true;
    card.dataset.size = big ? 'large' : '';
  }
  for (const r of requestSpaces) {
    keep.add(r.id);
    let card = list.querySelector(`[data-space="${CSS.escape(r.id)}"]`);
    if (!card) {
      card = document.getElementById('space-choice').content.firstElementChild.cloneNode(true);
      card.dataset.space = r.id;
      list.insertBefore(card, $('home-add-space'));
    }
    paintRequestCard(card, r);
  }
  for (const card of [...list.children]) if (card.id !== 'home-add-space' && !keep.has(card.dataset.space)) card.remove();
  // In order, the add card last; a card is moved only when the order changed (moving a card would drop its focus).
  const wanted = [...order.map((r) => r.id), ...requestSpaces.map((r) => r.id)];
  const now = [...list.children].filter((c) => c.id !== 'home-add-space').map((c) => c.dataset.space);
  if (wanted.join('\n') !== now.join('\n')) {
    for (const id of wanted) list.insertBefore(list.querySelector(`[data-space="${CSS.escape(id)}"]`), $('home-add-space'));
  }
  // What Home does not show yet: said under the cards once there is a space to say it of.
  if ($('home-gap')) $('home-gap').hidden = !mine.length;
  if ($('space-list-sub')) $('space-list-sub').hidden = mine.length < 2; // the order is only worth saying with two or more
  layoutCards();
  layoutSpaceTracks();
  renderSpaceListHead();
}

// A space I may only ask to enter: its picture, name and description, and the state of my request. Never entered from the
// card. Drawn as text. `request` is 'request' (Request access), 'pending' (Requested, Withdraw), and `answer: 'denied'`
// rides on a 'request' card during the cooldown (Declined, no button).
function paintRequestCard(card, r) {
  card.classList.add('requestable');
  card.classList.remove('joinable', 'aside', 'here-now');
  card.removeAttribute('data-quiet');
  card.removeAttribute('data-unread');
  card.dataset.size = '';
  for (const a of ['role', 'tabindex', 'aria-label']) card.removeAttribute(a);
  card.querySelector('.space-choice-actions').hidden = true;
  const go = card.querySelector('[data-go]');
  go.classList.remove('sdk-open');
  go.removeAttribute('href');
  go.removeAttribute('data-tip');
  go.removeAttribute('aria-label');
  go.hidden = true;
  paintSpaceTone(card, '');
  paintProjectHead(card, r, null, false);
  card.querySelector('.space-choice-name').textContent = r.name;
  card.querySelector('[data-back]').hidden = true;
  for (const sel of ['[data-made]', '[data-status]', '[data-where]', '[data-track]', '[data-phase-of]', '.space-choice-money[data-work]', '[data-money]', '[data-about]', '[data-doors]', '[data-foot]']) card.querySelector(sel).hidden = true;
  card.querySelector('[data-said]').textContent = '';
  const desc = card.querySelector('.space-choice-desc');
  desc.textContent = r.description || '';
  desc.hidden = !r.description;
  paintMono(card, { src: r.hasImage ? `/img/space/${encodeURIComponent(r.id)}` : '', icon: 'lock' });
  paintProjectMark(card, r, false);
  const closed = r.closed === true; // closed for set up: listed, never entered, nothing to ask
  const pending = !closed && r.request === 'pending';
  const declined = !closed && !pending && r.answer === 'denied';
  card.querySelector('[data-ask-box]').hidden = false;
  card.querySelector('[data-ask]').hidden = closed || pending || declined;
  card.querySelector('[data-withdraw]').hidden = !pending;
  const state = card.querySelector('[data-ask-state]');
  state.textContent = closed ? 'Closed for set up' : pending ? 'Requested' : declined ? 'Declined' : '';
  state.hidden = !state.textContent;
}
async function askAccess(card, method) {
  const id = card.dataset.space;
  const buttons = card.querySelectorAll('[data-ask], [data-withdraw]');
  buttons.forEach((b) => { b.disabled = true; });
  try {
    await api(method, `/api/spaces/${encodeURIComponent(id)}/request`);
  } catch (err) {
    noticeToast(err.message || "Couldn't send that. Try again.", { kind: 'danger' });
  } finally {
    buttons.forEach((b) => { b.disabled = false; });
  }
  await loadPresence();
}

// The row above the space cards (GitHub #233): the home word with its icon, and "Add <space>" for those who may make
// one (every account: owners, the admin and members, as the top bar's "New <space>" entry decides: mayMakeSpace). Never for a guest.
function renderSpaceListHead() {
  const title = $('space-list-title');
  if (!title) return;
  const homeIcon = document.querySelector('[data-brand="home-icon"]')?.dataset.iconId || 'couch';
  title.innerHTML = `<i class="${escapeHtml(iconClasses(homeIcon))} fa-fw" aria-hidden="true"></i> `;
  title.append(document.createTextNode(word('home')));
  // What Home does not show yet, in the home word: no hours, no invoices (plan-home-vision.md: nothing is drawn without its data).
  if ($('home-gap')) $('home-gap').textContent = `Hours and invoices are not on ${word('home')} yet.`;
  const button = $('home-add-space');
  const label = `Add ${word('space', { cap: true })}`;
  $('home-add-space-label').textContent = label;
  button.dataset.tip = label;
  button.setAttribute('aria-label', label);
  button.hidden = Boolean(guestMode) || !mayMakeSpace(me?.role);
}
// Add <space>: the one form (space-add.js; Manage's Add and the top bar's "+ New <space>" open it too), then straight into the new
// space with Set up open. A refusal reads in the form; a failure after it is said where a join's is.
async function addSpace() {
  const button = $('home-add-space');
  if (button.disabled) return;
  button.disabled = true;
  $('join-error').hidden = true;
  try {
    const space = await openSpaceAdd({ api, word, owner: hasOwnerRights(me) });
    if (!space) return;
    await loadPresence(); // the new card, and the record join() reads the name from
    await joinInvitedSpace(space.id);
    if (entered && currentSpace?.id === space.id && canSetUp()) enterSetup();
  } catch (err) {
    $('join-error').textContent = err.message;
    $('join-error').hidden = false;
  } finally {
    button.disabled = false;
  }
}
$('home-add-space')?.addEventListener('click', addSpace);

setInterval(() => {
  if (!$('join').hidden || document.body.classList.contains('in-space')) loadPresence();
}, 5000);
$('spaces').addEventListener('click', (event) => {
  const asking = event.target.closest('.space-choice.requestable');
  if (asking) { // a space I may only ask to enter: its two buttons, nothing else
    if (event.target.closest('[data-ask]')) askAccess(asking, 'POST');
    else if (event.target.closest('[data-withdraw]')) askAccess(asking, 'DELETE');
    return;
  }
  const card = event.target.closest('.space-choice[data-space]');
  if (!card) return;
  if (card.classList.contains('joinable')) { if (event.target.closest('[data-join]')) joinOpenSpace(card.dataset.space, event.target.closest('[data-join]')); return; }
  // A module button: the space, entered with that module open (the way a Home row opens an object there, without the object).
  const door = event.target.closest('[data-door]');
  if (door) { openInSpace(card.dataset.space, door.dataset.door, null); return; }
  // More, and the Dashboard link: the space, entered onto its Dashboard (the link's new tab, Ctrl or the middle button, is the browser's).
  if (event.target.closest('[data-doors-more]')) { enterFromCard(card.dataset.space, 'dashboard'); return; }
  if (event.target.closest('a[data-dashboard]')) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    enterFromCard(card.dataset.space, 'dashboard');
    return;
  }
  if (event.target.closest('[data-join]')) { enterFromCard(card.dataset.space); return; } // an aside's Join
  // The row's one link enters (Enter on it, or a click anywhere on the row: its cover); a click meant for a new tab is the browser's.
  const go = event.target.closest('a.sdk-open[data-go]') || (event.target.closest('.sdk-dash-card-who') && card.querySelector('a.sdk-open[data-go]')); // the faces sit above the link's cover (for their names): a click on them opens the card
  if (!go) return;
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  enterFromCard(card.dataset.space);
});
// Join a space I may enter: the server adds me, then it is one of mine (Enter) on the next list.
async function joinOpenSpace(spaceId, button) {
  button.disabled = true;
  try {
    await api('POST', `/api/spaces/${encodeURIComponent(spaceId)}/join`);
    await loadPresence();
  } catch (err) {
    $('join-error').textContent = err.message || "Couldn't join. Try again.";
    $('join-error').hidden = false;
  } finally {
    button.disabled = false;
  }
}
// `place`: 'dashboard' when the link names it; else the space opens where it says (landingFor).
async function enterFromCard(spaceId, place = '') {
  if (entered && currentSpace?.id === spaceId) { returnToCanvas(); showDashboard({ focus: true }); return; }
  const answer = await moveCallChoice(spaceId);
  if (answer === 'stay') return;
  landOn = { space: spaceId, place };
  await moveToSpace(spaceId, answer);
}

let presenceRead = false; // presence has answered once: a space not in it is not mine
// The texts a guest agrees to by typing their name (TERMS_FILE, PRIVACY_FILE, NDA_FILE), shown on a guest link's form one at a time, the name
// with the last (agreement-steps.js, as on the agreement page). The versions go with the name; the server records them.
let guestDocs = [];
let guestSteps = null;
let guestBorn = null; // their birth date, where it is asked (birth-date.js)
async function showGuestDocs(branding) {
  try {
    const a = await api('GET', '/api/agreements');
    guestDocs = a.required && Array.isArray(a.docs) ? a.docs : [];
  } catch { guestDocs = []; }
  guestBorn ||= birthDateField($('guest-join').querySelector('button[type="submit"]'), branding);
  guestSteps ||= agreementSteps($('guest-docs'), [...guestBorn.parts, $('guest-name').closest('label'), $('guest-join').querySelector('button[type="submit"]'), $('guest-docs-note')]);
  guestSteps.show(guestDocs);
  if (guestDocs.length) $('guest-docs-note').textContent = agreeNote(guestDocs);
  else $('guest-docs-note').hidden = true;
}
// The note over a guest's page: who they are in as, and Leave. A door guest leaves to the sign-in page; a guest by a link has
// no session to end, so Leave shows the link's name form again.
function showGuestBanner(leave) {
  $('guest-banner-text').textContent = `You are in as ${me.displayName}.`;
  $('guest-banner').hidden = false;
  $('guest-banner-leave').addEventListener('click', leave);
}
$('guest-join').addEventListener('submit', async (event) => {
  event.preventDefault();
  $('guest-join-error').hidden = true;
  const name = $('guest-name').value.trim();
  if (!name) return;
  const submit = $('guest-join').querySelector('button[type="submit"]');
  submit.disabled = true;
  try {
    const { spaceId: joinedId, spaceName: joinedName, permissions, guest } = await api('POST', '/api/guest-join', { token: guestToken, name, ...guestBorn.sent(), ...(guestDocs.length ? { versions: Object.fromEntries(guestDocs.map((d) => [d.id, d.version])) } : {}) });
    me = { key: guest.id, displayName: guest.name, role: 'guest', permissions };
    guestPass = guest.pass;
    setGuestPass(guestToken, guestPass); // the module host's stream and live messages know this guest by it
    await joinAsGuest(joinedId, joinedName);
    if (entered) showGuestBanner(() => location.reload()); // not after a failed entry: the form is still there
    if (entered) welcomeOnArrival({ token: guestToken, pass: guestPass }); // a guest link's guest, once in; the link says who is asking
  } catch (err) {
    if (err.noAccount) { showRefused($('guest-join'), err.message); return; }
    if (err.status === 409) await showGuestDocs(); // the text changed: shown again, to read
    $('guest-join-error').textContent = err.message;
    $('guest-join-error').hidden = false;
  } finally {
    submit.disabled = false;
  }
});
let unread = 0;
let assistantNew = 0; // the Assistant's new results (chat-input.js), for the rail
let chatViews = null; // chat-input.js's views, once attached (the column and the canvas may ask before)
let pipWindow = null;

// --- Chat's status area (the line under the composer, GitHub #330) ---
// The call on the left (In a call and its time, or empty; a problem replaces it), the latest notice on the right (an error, the
// AI's state, what a command did). Notices that used to sit in the message list or in the call's status come here.
let chatStream = ''; // the live stream's state ('live', 'reconnecting', 'paused', 'link-off' for a guest, or '')
let chatLongFn = null; // chat-input.js's notice for a long paste, once attached
let chatNoteFn = null; // chat-input.js's note, once attached
let chatNoteTimer = null;
// The left side says only what the person needs: "In a call" with the call's time while in one, nothing otherwise, and a
// problem in plain words with the fix.
function chatConnState() {
  if (chatStream === 'link-off') return 'link-off';
  if (chatStream === 'paused') return 'paused';
  if (chatStream === 'reconnecting') return 'reconnecting';
  if (inCall && call.state === 'connected') return 'call';
  return 'idle';
}
function paintChatTime() {
  const el = $('chat-conn-time');
  if (!el) return;
  const inCall = chatConnState() === 'call';
  const seconds = callTimeStart ? Math.max(0, Math.floor((Date.now() - callTimeStart) / 1000)) : 0;
  const text = inCall && callTimeStart ? ` · ${callTime(seconds)}` : '';
  if (el.textContent !== text) el.textContent = text;
}
function paintChatConn() {
  const text = $('chat-conn-text');
  if (!text) return;
  const state = chatConnState();
  const look = {
    call: ['In a call', 'phone', ''],
    reconnecting: ['Reconnecting… messages may be late', 'rotate', 'Finding its way back. Nothing to do; wait a moment.'],
    paused: ['Paused. Reload to see new messages', 'circle-pause', 'Live updates are paused. Reload the page to try again.'],
    'link-off': [`This ${word('guest')} link was turned off`, 'link-slash', `Ask for a new ${word('guest')} link to come back in.`],
    idle: ['', '', ''],
  }[state];
  if (text.textContent !== look[0]) text.textContent = look[0];
  const item = $('chat-conn');
  item.dataset.tip = look[2];
  item.classList.toggle('error', state === 'paused' || state === 'link-off');
  $('chat-conn-icon').className = look[1] ? `fa-solid fa-${look[1]} fa-fw` : 'fa-solid fa-fw';
  paintChatTime();
}
// A notice for the status area: it clears itself after a while. Before Chat is attached it goes to the call's status.
function chatNotice(text, error = false) {
  if (!chatNoteFn) { setStatus(text, error); return; }
  chatNoteFn(text, error);
  clearTimeout(chatNoteTimer);
  if (text) chatNoteTimer = setTimeout(() => chatNoteFn(''), 15000);
}

function setStatus(text, error = false) {
  $('status').textContent = text;
  $('status').classList.toggle('error', error);
  // The page header shows the same status, except the plain "in <space>"
  // which the space name next to the brand already says.
  const top = $('topbar-status');
  top.textContent = !error && text === `in ${spaceName}` ? '' : text;
  top.classList.toggle('error', error);
}

// --- tiles -------------------------------------------------------------------

// While the camera is off, a chosen background image (the same one used
// live when the camera is on -- see space.js's video settings) shows behind
// the profile photo too, instead of a plain fill, so the box looks like
// them even without video.
function updateBackgroundPlaceholder(tile, key) {
  const user = presenceUsers.get(key);
  const hasBg = !!user?.images?.background;
  tile.classList.toggle('has-bg-image', hasBg);
  const bg = tile.querySelector('.placeholder-bg');
  // removeAttribute, not src='' -- an empty string still makes the browser
  // fetch the current page as an "image" and show a broken-image icon once
  // it fails to decode; only actually removing the attribute stays invisible.
  if (bg) { if (hasBg) bg.src = imgUrl(key, 'background'); else bg.removeAttribute('src'); }
  tile.style.setProperty('--pic-scale', user?.pictureScale || 100);
}

// Admin only, on hover: mute (toggles, reading the live mic state fresh on
// each click rather than tracking our own copy of it) and kick. Neither
// touches this browser's own call state, so no local UI besides the tile
// itself needs updating -- the space's own presence/track events do that.
// What I can do here: everything as an admin; otherwise the space's own
// effective set (my role's permissions plus anything ticked for me in that
// space, see Settings > Roles and profile > Spaces), or just my role's
// outside a space the server has no per-space entry for (an aside, a guest).
const CHAT_PERMISSIONS = ['chatRead', 'chat', 'sendPictures'];
function canDo(permission) {
  if (inAside() && CHAT_PERMISSIONS.includes(permission) && !inTalk()) return false; // an aside's chat is its own people's
  return canDoIn(permission, currentSpace?.id);
}
// The same for a space this person may not be in now (the call there: moveCallChoice).
function canDoIn(permission, spaceId) {
  if (hasOwnerRights(me)) return true;
  return !!(me?.spaces?.[spaceId]?.effective || me?.permissions || {})[permission];
}
// Everything a permission hides or shows on the page. Reruns once who I am
// and which space I'm in are both known, not just at load.
function applyPermissions() {
  applyFeatureFlags();
  syncCallControl();
  $('chat-form').hidden = !canDo('chat');
}

function adminToolsFor(participant) {
  const tools = document.createElement('div');
  tools.className = 'tile-admin-tools';
  // Muting is a real server-side toggle, but LiveKit has no "remote
  // unmute" -- only the participant's own client can turn their mic back
  // on, so offering it here just fails ("remote unmute not enabled").
  // The button only ever mutes; once muted, updateMuted() hides it and
  // whoever's muted has to unmute themselves.
  const mute = document.createElement('button');
  mute.type = 'button';
  mute.dataset.action = 'mute';
  mute.className = 'tile-admin-btn';
  mute.dataset.tip = 'Mute';
  mute.setAttribute('aria-label', mute.dataset.tip);
  mute.hidden = participant.getTrackPublication(Track.Source.Microphone)?.isMuted ?? false;
  mute.innerHTML = '<i class="fa-solid fa-microphone-slash fa-fw" aria-hidden="true"></i>';
  mute.addEventListener('click', async (e) => {
    e.stopPropagation();
    try {
      await api('POST', `/api/users/${encodeURIComponent(participant.identity)}/mute`, { muted: true });
    } catch (err) {
      setStatus(`mute: ${err.message}`, true);
    }
  });
  const kick = document.createElement('button');
  kick.type = 'button';
  kick.className = 'tile-admin-btn danger';
  kick.dataset.tip = 'Kick';
  kick.setAttribute('aria-label', kick.dataset.tip);
  kick.innerHTML = '<i class="fa-solid fa-user-slash fa-fw" aria-hidden="true"></i>';
  kick.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (!await confirmDialog({ title: `Kick ${participant.name || participant.identity} from the call?`, message: 'They can rejoin.', action: 'Kick', kind: 'destructive' })) return;
    try {
      await api('POST', `/api/users/${encodeURIComponent(participant.identity)}/kick`);
    } catch (err) {
      setStatus(`kick: ${err.message}`, true);
    }
  });
  if (canDo('canMute')) tools.append(mute);
  if (canDo('canKick')) tools.append(kick);
  // Same restriction as the corner step-aside button: you can't step aside
  // from an aside (or private) space, there's nowhere further to go. Each
  // also has its own Manage > Settings toggle, independent of the other.
  const isOwner = hasOwnerRights(me);
  if (isOwner && !currentSpace?.isAside && features.allowAsides) {
    const aside = document.createElement('button');
    aside.type = 'button';
    aside.className = 'tile-admin-btn';
    aside.dataset.tip = 'Step aside';
    aside.setAttribute('aria-label', aside.dataset.tip);
    aside.innerHTML = '<i class="fa-solid fa-people-arrows fa-fw" aria-hidden="true"></i>';
    aside.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!await confirmDialog({ title: `Step aside with ${participant.name || participant.identity}?`, action: 'Step aside' })) return;
      pullAside([participant.identity]);
    });
    tools.append(aside);
  }
  if (isOwner && !currentSpace?.isAside && features.allowPrivate) {
    const priv = document.createElement('button');
    priv.type = 'button';
    priv.className = 'tile-admin-btn';
    priv.dataset.tip = 'Privately';
    priv.setAttribute('aria-label', priv.dataset.tip);
    priv.innerHTML = '<i class="fa-solid fa-user-lock fa-fw" aria-hidden="true"></i>';
    priv.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!await confirmDialog({ title: `Have a private word with ${participant.name || participant.identity}?`, action: 'Go private' })) return;
      pullAside([participant.identity], true);
    });
    tools.append(priv);
  }
  return tools;
}

// A tile exists only while I am in the conference and the person is too: everyone at the call service is on the call
// (the server mints its token only for a join), and an OBS viewer there is hidden.
const shownInCall = () => inCall;
const subscribeAll = (participant) => { for (const pub of participant.trackPublications.values()) pub.setSubscribed(true); };

function tileFor(participant) {
  let tile = tiles.get(participant.identity);
  if (tile) return tile;
  removeGhost(participant.identity); // they're back live, the placeholder can go
  tile = document.createElement('div');
  tile.className = 'tile';
  tile.dataset.identity = participant.identity;
  const placeholderBg = document.createElement('img');
  placeholderBg.className = 'placeholder-bg';
  placeholderBg.alt = '';
  tile.appendChild(placeholderBg);
  const placeholder = document.createElement('img');
  placeholder.className = 'placeholder';
  placeholder.alt = '';
  showConferencePortrait(placeholder, participant.identity);
  const colour = presenceUsers.get(participant.identity)?.borderColor;
  if (colour) tile.style.setProperty('--talk', colour);
  tile.appendChild(placeholder);
  updateBackgroundPlaceholder(tile, participant.identity);
  const name = document.createElement('span');
  name.className = 'name';
  name.textContent = participant.name || participant.identity;
  tile.appendChild(name);
  if (!participant.isLocal) {
    const vol = document.createElement('input');
    vol.type = 'range';
    vol.className = 'vol';
    vol.min = '0';
    vol.max = '100';
    vol.value = String(Math.round((prefs.volumes[participant.identity] ?? 1) * 100));
    vol.dataset.tip = 'Volume';
    vol.setAttribute('aria-label', 'Volume');
    vol.addEventListener('input', () => setVolume(participant, Number(vol.value) / 100));
    vol.addEventListener('click', (e) => e.stopPropagation());
    vol.addEventListener('pointerenter', () => (tile.draggable = false));
    vol.addEventListener('pointerleave', () => (tile.draggable = true));
    tile.appendChild(vol);
    // An admin has Step Aside/Privately right in the hover tools below, one
    // click each -- this corner button (pick one or more, then confirm) is
    // only still needed for a non-admin, who has no other way to invite
    // someone for a private word.
    if (!currentSpace?.isAside && !hasOwnerRights(me) && ((features.allowPrivate && canDo('privateCall')) || (features.allowAsides && canDo('startAside')))) {
      const aside = document.createElement('button');
      aside.type = 'button';
      aside.className = 'tile-aside';
      aside.dataset.tip = `Have a private word with ${participant.name || participant.identity} (pick one or more, then confirm)`;
      aside.innerHTML = '<i class="fa-solid fa-people-arrows" aria-hidden="true"></i>';
      aside.classList.toggle('selected', asideSelection.has(participant.identity));
      aside.addEventListener('click', (e) => { e.stopPropagation(); toggleAsideSelection(participant.identity, aside); });
      tile.appendChild(aside);
    }
    // Mute/Kick for owners, or for a member granted them in this space --
    // never against an owner (the server refuses that anyway).
    const targetIsOwner = presenceUsers.get(participant.identity)?.isOwner;
    if (hasOwnerRights(me) || (!targetIsOwner && (canDo('canMute') || canDo('canKick')))) {
      const tools = adminToolsFor(participant);
      tools.addEventListener('pointerenter', () => (tile.draggable = false));
      tools.addEventListener('pointerleave', () => (tile.draggable = true));
      tile.appendChild(tools);
    }
  }
  tile.draggable = true;
  tile.addEventListener('dragstart', onDragStart);
  tile.addEventListener('dragover', onDragOver);
  tile.addEventListener('drop', onDrop);
  tile.addEventListener('dragend', onDragEnd);
  tile.addEventListener('click', () => spotlight(participant.identity));
  tiles.set(participant.identity, tile);
  showAway(participant); // someone already away when their tile is made (a late join, a reload)
  placeInOrder(tile);
  applyLayout();
  return tile;
}

// A shared screen gets its own tile, separate from the sharer's camera one
// -- someone can keep their camera up while sharing, and both stay visible.
function screenTileId(identity) {
  return `${identity}::screen`;
}
function screenTileFor(participant) {
  const key = screenTileId(participant.identity);
  let tile = tiles.get(key);
  if (tile) return tile;
  tile = document.createElement('div');
  tile.className = 'tile tile-screen';
  tile.dataset.identity = key;
  const name = document.createElement('span');
  name.className = 'name';
  name.textContent = `${participant.name || participant.identity}'s screen`;
  tile.appendChild(name);
  if (document.pictureInPictureEnabled) {
    const pip = document.createElement('button');
    pip.type = 'button';
    pip.className = 'tile-pip';
    pip.dataset.tip = 'Pop out this screen share';
    pip.setAttribute('aria-label', pip.dataset.tip);
    pip.innerHTML = '<i class="fa-solid fa-up-right-from-square" aria-hidden="true"></i>';
    pip.addEventListener('click', (e) => {
      e.stopPropagation();
      const video = tile.querySelector('video');
      if (!video) return;
      (document.pictureInPictureElement === video ? document.exitPictureInPicture() : video.requestPictureInPicture()).catch(() => {});
    });
    tile.appendChild(pip);
  }
  tile.addEventListener('click', () => spotlight(key));
  tiles.set(key, tile);
  $('grid').appendChild(tile);
  applyLayout();
  syncShareLift(); // a share lifts the conference out of the column (plan-one-bar.md, step 6)
  return tile;
}
function removeScreenTile(identity) {
  const key = screenTileId(identity);
  const tile = tiles.get(key);
  if (!tile) return;
  if (document.pictureInPictureElement && tile.contains(document.pictureInPictureElement)) {
    document.exitPictureInPicture().catch(() => {});
  }
  tile.remove();
  tiles.delete(key);
  applyLayout();
  syncShareLift(); // the last share ending puts the conference back in the column
}

// --- layouts and ordering -----------------------------------------------------

const DEFAULT_PREFS = {
  layout: 'grid', order: [], pinned: null, follow: true,
  micId: '', camId: '', gain: 100, gate: 0, noise: true, echo: true, agc: true, ptt: false,
  quality: 720, screenQuality: '1080p15', mirror: true, background: 'none', volumes: {}, popout: null, deafened: false,
  chatWidth: 320, stripHeight: 168, speakerId: '', masterVolume: 100, // chatWidth is the column's width too (the splitter)
  // The call's sizes: callSideWidth, its width beside the chat (Left and Right); conferenceChatHeight, the chat's height on the
  // Conference layout when the call is above or below it. Where the call sits (Call position) is not here: it is kept
  // per space (columnPref, plan-workspaces.md step 5). The tiles always show in the column (Thomas, 2026-10-14: no hiding
  // the video).
  callSideWidth: 320,
  conferenceChatHeight: 360,
  callWorkWidth: 400, // In the workspace: the call's width beside the modules docked on the canvas
  pttKey: 'Space', muteKey: 'Mod+KeyD', camKey: 'Mod+KeyE',
};
// Call preferences (layout, devices, volumes, keys). brand.js moves the key they had before the Names plan on load.
const prefs = loadPrefs();
// The Layout menu's note (canvas.js's onNote): written in the menu's last row, where it is seen. A note from docking with
// the menu closed (Join the call, a titlebar's Dock, a module's own window coming back) would sit unheard out of the
// page, so then the same sentence goes to a visually hidden status region of the page's own, outside the menu.
// Decided once the click that wrote it is over, since that click may be the one closing the menu; never both, so a screen
// reader hears it once.
let layoutAnnouncer = null;
let noteUnderFavorites = false; // a load from a layout tab: its note shows under the tabs too (showFavoritesNote)
function layoutNote(text) {
  const t = text || '';
  menuNote.textContent = t;
  if (noteUnderFavorites && t) showFavoritesNote(t);
  setTimeout(() => {
    const menuOpen = canvas.menuOpen();
    const doc = moduleChooser.ownerDocument;
    if (!layoutAnnouncer || layoutAnnouncer.ownerDocument !== doc) {
      layoutAnnouncer?.remove();
      layoutAnnouncer = doc.createElement('div');
      layoutAnnouncer.id = 'layout-announce';
      layoutAnnouncer.className = 'visually-hidden';
      layoutAnnouncer.setAttribute('role', 'status');
      doc.body.appendChild(layoutAnnouncer);
    }
    layoutAnnouncer.textContent = menuOpen ? '' : t;
  }, 0);
}
// The space's canvas: the Modules menu and every module open on it, docked, floating or in a window.
let askInChat = null;
let attachInChat = null;
let paintCallTab = () => {}; // the phone's Call tab, set with who is here below
let micLive = false; // the microphone is live (reflectMic): the call item says so on a phone
const canvas = createCanvas({
  guestToken,
  guest: guestMode, // a door guest has no token to send, but is a guest
  onNote: (text) => layoutNote(text),
  onPopBlocked: () => setStatus(POPUP_BLOCKED, true),
  // The layouts are read again each time a tab's menu opens (tabMenuItems draws its Layouts section).
  onMenu: (open) => { if (open) refreshLayouts(); },
  // A person opens a module while the Conference layout hides the canvas (a link in the chat, a switch in the Layout
  // menu, a fact in the status strip): the first other workspace comes back first, so it opens where it can be seen. The call
  // stays on and goes back to the column. Never for a module asking for another by itself (canvas.js, personOpens).
  // The Dashboard gives the canvas back the same way (plan-project-dashboard.md, step 5).
  onOpening: () => { hideDashboard(); if (currentLayoutTab === 'conference') { const to = fallbackTab('conference'); if (to) pressLayoutTab(to); } },
  noteEl: menuNote,
  // A composite's page (the Calendar and Map tabs' too) gets the handoff a page over the call gets, and its links home
  // stay in this page (overlayParams, below).
  frameParams: () => (guestMode ? new URLSearchParams() : overlayParams()),
  onTabs: () => { paintCallTab(); readChatInSight(); syncPhoneRows(); }, // the phone's tabs are new: the Call says whether I am on it, and Chat shown is read
  phoneBar: () => (Array.isArray(spaceLook?.look.phone?.bar) ? spaceLook.look.phone.bar : null), // the space's own four, its template's
  onModule: () => noteLooked(),
  onPhoneScroll: (el, r) => phoneBars.report(el, r),
  onPhoneTools: () => syncPhoneRows(),
  // A module made for a bigger screen, reached on a phone (plan-phone-app.md, step 4): its own page over the space, which shows the
  // host's card (module.js) with its link, never the module squeezed; Back closes it onto the space.
  onBiggerScreen: (m, ref) => {
    const q = new URLSearchParams({ space: currentSpace?.id || '' });
    if (guestToken) q.set('guest', guestToken);
    openOverlay(`/modules/${encodeURIComponent(m.id)}?${q}${ref ? `#ref=${encodeURIComponent(JSON.stringify(ref))}` : ''}`, m.name);
  },
  onChatAsk: (input) => {
    if (!askInChat) return Promise.reject(Object.assign(new Error('Chat is not ready.'), { status: 400 }));
    toggleChat(true);
    return askInChat(input);
  },
  // host.chat.attach: the chip goes in Chat's box and nothing is sent; the person's Send sends it.
  onChatAttach: (input) => {
    if (!attachInChat) return Promise.reject(Object.assign(new Error('Chat is not ready.'), { status: 400 }));
    // Someone busy in the page (typing, or in a form) keeps their view and their cursor: the chip is held and says so in Chat.
    if (!chatInput.attachBusy()) {
      toggleChat(true);
      canvas.show('chat'); // on a phone Chat is a tab: bring it forward, as its tab does
    }
    return attachInChat(input);
  },
});
window.hostModules = canvas; // for debugging and tests

// The space's actions, in the right zone: one group in the bands plan-nav.md sets out (full screen and pop out
// secondary, the aside's two utility), and Leave last on its own, a divider before it. Registered here, after the
// state their `visible` functions read exists. Full screen, Pop out and Pull participants back are Workspace tools
// (nav-bar.js, `workspace`): wider than a phone the registry draws them in the top bar's right zone, Full screen and
// Pop out last of all, right of your picture (`place: 'end'`; Thomas, 2026-10-13: as in his drawing), Pull
// participants back before Set up; they fold into the top bar's "..." (Pop out, then Full screen first),
// the first two on every layout tab and in an aside; on a phone (plan-phone-space-bar.md) they are the tab bar's: Leave and
// Rejoin call stay in it (`phone: 'bar'`), Full screen and Pop out are in its "..." only in a narrow popped-out window
// (`phone: 'popout'`), and the rest goes into the "...".
const SPACE_TOOL = { bar: 'secondary', zone: 'right', group: 'space', groupOrder: 1 };
// A tool's part in the call, for the tab bar's colours on a phone (system.css, tabbar block: data-role join or leave).
function tabRole(id, role) {
  const el = nav.elementOf(id);
  if (el) el.dataset.role = role;
}
nav.register({ ...SPACE_TOOL, id: 'fullscreen-toggle', order: 11, icon: 'expand', activeIcon: 'compress', label: 'Full screen', title: 'Full screen (F)', activeLabel: 'Exit full screen', phone: 'popout', workspace: 'only', place: 'end', toggleable: true, active: false, onClick: () => toggleFullscreen() });
nav.register({ ...SPACE_TOOL, id: 'popout', order: 12, icon: 'up-right-from-square', activeIcon: 'window-restore', label: 'Pop out into its own window', activeLabel: 'Pop it back in', phone: 'popout', workspace: 'only', place: 'end', toggleable: true, active: false, onClick: () => (pipWindow ? closePopout() : openPopout()) });
// The tools whose words are the environment's: registered again (the same elements) once loadBranding() has them.
function registerWordTools() {
  nameModuleChooser();
  if (nav.get('module-chooser')) nav.register({ ...nav.get('module-chooser'), label: word('module', { many: true, cap: true }) });
  nav.register({ ...SPACE_TOOL, id: 'recall-button', order: 51, icon: 'people-arrows', label: 'Pull participants back', title: `Give everyone in a Private Conversation from this ${word('space')} a 10 second warning, then pull them back`, labelled: true, workspace: 'every', visible: () => recallWanted('recall-button'), onClick: () => recallParticipants('recall-button') });
  nav.register({ ...SPACE_TOOL, id: 'end-private-button', order: 53, icon: 'people-arrows', label: 'End private calls', title: 'Give everyone in a private conversation started by invitation a 10 second warning, then end it', labelled: true, workspace: 'every', visible: () => recallWanted('end-private-button'), onClick: () => recallParticipants('end-private-button') });
  // Leave is in the space bar only where the bar is the phone's tab bar (plan-one-bar.md, step 5 and decision 3) and the
  // phone drawer is not drawn (a guest, Set up open for an owner), and in an aside (Call, Chat, Leave); where it is, Leave is the project's cover card's
  // menu in the drawer (plan-left-nav-cards.md, "Phone"), as it is in the wide column. An aside's switcher has it as its last
  // entry (brand.js, through app:enter-space { action: 'leave' } below).
  nav.register({ bar: 'secondary', zone: 'right', group: 'leave', groupOrder: 999, id: 'leave-space', order: 999, phone: 'bar', short: 'Leave', icon: 'right-from-bracket', label: `Leave ${word('space')}`, visible: () => phoneWidth() && (inAside() || !spaceDrawerShown()), onClick: () => leaveSpace() });
  tabRole('leave-space', 'leave'); // the readable red in the tab bar
}
registerWordTools();
// The way back from an aside, in the tab bar on a phone; the call's own button is in the call bar and under Join the call
// (paintBackToCall, which also names it for the space it goes back to).
nav.register({ ...SPACE_TOOL, id: 'rejoin-call', order: 52, phone: 'bar', short: 'Back', icon: 'circle-left', label: 'Back', visible: () => Boolean(currentSpace && currentSpace.isAside && currentSpace.origin) && phoneWidth(), onClick: () => returnFromAside() });
tabRole('rejoin-call', 'join'); // the call's ok colour in the tab bar
// On a phone the header's links are a menu (see brand.js), and the call's settings would otherwise
// only be reachable from the Conference view's toolbar. This tool, in the menu only (its class, see style.css) and
// only while in the call, shows the conference and opens them. It sits in the session group, ahead of the clock.
nav.register({
  id: 'call-settings', bar: 'primary', zone: 'right', group: 'session', order: 50, icon: 'sliders', label: 'Call settings',
  visible: () => inCall && !guestMode && canDo('canInvite'),
  onClick: () => {
    canvas.showBuiltin('conference'); // shows the conference view
    setTimeout(() => { if ($('settings').hidden || $('settings').dataset.group !== 'more') openSettings('more'); }, 50);
  },
}).classList.add('call-settings-link');
// The phone drawer's rows are laid out from each tab's measured faces and caret (--side-w, fitTabSides), which is gone while the drawer is
// closed (nothing is drawn to measure). Measured here, in the press that opens it, the first layout after it opens has them: a row
// is one line from the first frame and a button under a finger does not move when the ResizeObserver above measures a frame later.
topbarEl.querySelector('#nav-toggle')?.addEventListener('click', () => { fitTabSides(); nav.draw('primary'); });

// --- the live stream (space-live.js; plan-realtime-optional-livekit.md, steps 2 and 3) ------------------------------
// One per page. In a space (or an aside) from entering it until leaving it (step 5): entering is opening it (join() and
// joinAsGuest() wait for its first `ready`, the server's yes, or its refusal, which is the entry's error), and leaving
// or moving (leaveSpaceNow, reconnectTo()) closes it; the call service has no part in either. Home holds none. Its
// `presence` is who is here, the conference's "Not in a call" list, Start or Join call and the tiles' away; its chat
// events are the space's chat (liveChatNotice); its aside nudges move the page (asideNudge, step 4); a
// kick's `removed` leaves the space (leaveKicked). The page says its own state with PATCH
// /api/spaces/:id/presence: on the call (startCall, stopCall) and away with its message (sendAway, stopCall), and all of
// it again on every `ready` (a reconnect is a new stream, which starts with nothing said). The PATCHes go one after
// another, so a quick Away then Back arrive in that order. A person's key on the stream is their identity on the call (a
// guest's is the id on their pass), so the tiles read away from here too.
let liveStream = null; // openLiveStream's, while in a space
let liveSpaceId = null; // the space or aside it is for
let livePeopleList = []; // the last presence event's people, as the server sent them
let liveSaying = Promise.resolve(); // the PATCHes, in order
let livePending = null; // the first `ready` an entry waits on (openLive's promise), until it comes or is refused
let chatAbout = null; // what the message box is about: a reply or an edit (chat-about.js), made with the chat's box below
// --- who is typing in Chat (chat-typing.js, GitHub #2307) ---
const typingSender = createTypingSender({
  post: (spaceId, on) => {
    const q = guestToken ? `?${new URLSearchParams({ guest: guestToken, pass: guestPass })}` : '';
    api('POST', `/api/spaces/${encodeURIComponent(spaceId)}/chat/typing${q}`, { on }).catch((err) => console.debug('[app] typing:', err.message));
  },
});
const typingRow = createTypingRow({ el: $('chat-typing'), portraitUrl: spacePortraitUrl, profileUrl: (key) => imgUrl(key, 'profile') });
const typingPeople = createTypingList({ onChange: typingRow.draw });
// The chat a message is being written in, or null: what the box holds now (writingMessage).
function typingTarget() {
  if (!currentSpace || !canDo('chat') || chatAbout?.editing()) return null; // nobody is told of an edit
  return writingMessage({ text: $('chat-input').value, view: $('messages').dataset.view, aside: inAside() }) ? currentSpace.id : null;
}
function checkTyping() { typingSender.check(typingTarget()); }
// My state as the server should have it.
function presenceState() {
  return { onCall: Boolean(callSpace), away: isAway, awayMessage: isAway ? awayMessage : '' };
}
// Say some of it (a PATCH on this stream). Before `ready` nothing is said: ready says all of it.
function sayPresence(patch) {
  const ready = liveStream?.ready;
  const of = callSpace?.id || liveSpaceId; // on a call it is about that call's space, wherever this page is
  if (!ready || !of) return;
  const q = guestToken ? `?${new URLSearchParams({ guest: guestToken })}` : '';
  const url = `/api/spaces/${encodeURIComponent(of)}/presence${q}`;
  const body = { ...patch, stream: ready.stream };
  liveSaying = liveSaying.then(() => api('PATCH', url, body)).catch((err) => {
    console.debug('[app] presence:', err.message);
    if (patch.onCall && callSpace?.id === of && (err.status === 403 || err.status === 404)) callEnded({ spaceId: of, reason: 'access' }); // the call's space is no longer mine
  });
}
// Asked after a stream that never opened: the status of a fresh request and the server's sentence, to tell a refusal
// (and why) from a drop.
async function liveStreamStatus(url) {
  const ctl = new AbortController();
  try {
    const res = await fetch(url, { signal: ctl.signal, headers: { accept: 'text/event-stream' }, cache: 'no-store' });
    if (res.ok) {
      ctl.abort();
      return { status: res.status };
    }
    const said = await res.json().catch(() => null);
    return { status: res.status, error: typeof said?.error === 'string' ? said.error : '' };
  } catch {
    return { status: 0 };
  }
}
// Open it for a space or an aside. Answers a promise: kept at the first `ready`, broken with
// the server's sentence when it is refused before that (entering waits on it). A drop shows "Reconnecting" in Chat's
// status line and each `ready` after the first catches the chat up from the history (nothing is replayed); a refusal
// later, or the server's `removed`, says once that live updates are paused. Posting still works meanwhile.
function openLive(spaceId) {
  closeLive({ hold: Boolean(callSpace) });
  if (typeof EventSource !== 'function') return Promise.resolve();
  liveSpaceId = spaceId;
  livePeopleList = [];
  const first = new Promise((resolve, reject) => { livePending = { resolve, reject }; });
  first.catch(() => {}); // a refusal is the entry's to say (liveOpened)
  const mine = liveOpening;
  const now = (fn) => (...args) => { if (mine === liveOpening) fn(...args); }; // a stream held open for the next one says nothing here
  liveStream = openLiveStream({
    url: liveStreamUrl({ space: spaceId, guest: guestToken, pass: guestPass }),
    probe: liveStreamStatus,
    onReady: now((_ready, isFirst) => {
      const state = presenceState();
      if (state.onCall || state.away) sayPresence(state);
      if (heldStream) { const held = heldStream; liveSaying.then(() => { held.close(); if (heldStream === held) heldStream = null; }); }
      sayWhere(); // a new stream starts with no tab said
      if (!isFirst) catchUpLiveChat();
      livePending?.resolve();
      livePending = null;
    }),
    onChat: now(liveChatNotice),
    onAside: now(asideNudge),
    onBring: now(bringNudge),
    onCallEnded: now(callEnded),
    onWorkspace: now(workspaceNudge),
    onState: now((state) => {
      chatStream = state;
      paintChatConn();
    }),
    onPresence: now((people) => {
      if (inCall) noteLeftAway(livePeopleList, people);
      livePeopleList = people;
      syncCallControl();
      spaceDash.people();
      for (const [identity] of tiles) {
        const p = call.remoteParticipants.get(identity);
        if (p) showAway(p);
      }
    }),
    onEnd: now(({ reason, error }) => {
      if (livePending) { // refused before it ever opened: entering failed, with the server's own sentence when it gave one
        livePending.reject(new Error(error || `Could not open this ${word('space')}. Try again in a moment.`));
        livePending = null;
        return;
      }
      if (reason === 'kicked') return leaveKicked();
      if (reason === 'left') return leaveKicked(`left the ${word('space')}`); // they removed themselves (Profile)
      console.debug('[app] the live stream ended:', error || 'refused');
      // A guest who lost their access lost their link (turned off, made again, or guests turned off): a reload can't
      // bring it back, so they are told so rather than to reload.
      chatStream = guestToken ? 'link-off' : 'paused';
      paintChatConn();
    }),
  });
  return first;
}
// `hold`: moving while Away on a call. The stream stays open until the next one has said I am on it, so nobody there reads me gone between the two.
let heldStream = null;
let liveOpening = 0; // counted up as the stream changes, so a held one's events are left alone
function closeLive({ hold = false } = {}) {
  typingSender.stop();
  typingPeople.clear();
  liveOpening += 1;
  livePending?.reject(Object.assign(new Error('closed'), { closed: true })); // an entry still waiting on it gives way
  livePending = null;
  if (hold && liveStream?.ready) { heldStream?.close(); heldStream = liveStream; }
  else liveStream?.close();
  if (!hold) { heldStream?.close(); heldStream = null; }
  liveStream = null;
  liveSpaceId = null;
  livePeopleList = [];
  chatStream = '';
  paintChatConn();
}
// My key on the stream: `ready`'s, else (before it, so who is here says "Just you") my own.
const liveYou = () => liveStream?.ready?.you || me?.key || null;
// Who is here, you first: { key, name, you, onCall, away, awayMessage }.
function livePeople() {
  return peopleFromPresence(livePeopleList, { you: liveYou(), youName: me?.displayName || '', meOnCall: inCall, meLayout: entered ? myWhere() : null }); // (not before entering: the page is still being set up then
}
// One person on the stream by key (a tile's identity), or null.
function livePerson(key) {
  return livePeople().find((p) => p.key === key) || null;
}
// Everyone else on the call now, as the stream says.
function liveOthersOnCall() {
  return livePeople().filter((p) => !p.you && p.onCall);
}
// --- end the live stream ---

// Who is in the call, while I am not: the conference's "Not in a call" note lists them, with "Join the call" and the
// microphone note under it. The space bar's call control ("N in the call · Join", plan-entering decisions 2 and 16) is
// gone (Thomas, 2026-09-30): joining lives in the conference, which its switch shows out of the call, and in the space
// bar's Join the call (GitHub #165), which shows the conference and joins in one press.
function syncCallControl() {
  syncWhoIsInCall();
  whoHere.refresh(); // who is here, in the top bar or the phone's tab bar (space-people.js)
  paintTabSides(); // and the faces on the layout tabs
  nav.draw('secondary'); // Join the call shows only out of the call
  paintJoinCall();
  paintCallTab(); // and the phone's Call tab
  syncColumn(); // and in the always-on column, where the two are wider than a phone
  paintBackToCall();
}
// The conference's "Not in a call" note lists who is in the call now: the live stream's people on the call (what
// /api/presence reports as inCall), with their picture in this space, else their first letter. Kept live by the
// stream's presence (openLive); built only while the note shows.
function syncWhoIsInCall() {
  const list = $('no-call-list');
  if (!list || $('no-call').hidden) return;
  noCallHintSaid ??= $('call-hint-said').textContent;
  $('call-hint-said').textContent = tapPending ? TAP_WHY : noCallHintSaid; // joining on entry waits for a tap: no microphone is asked then
  $('no-call-said').textContent = callElsewhere() ? awayOnSaid() : 'Not in a call';
  const people = liveOthersOnCall().map((p) => ({ key: p.key, name: p.name }));
  list.replaceChildren(...people.map(({ key, name }) => {
    const li = document.createElement('li');
    const img = document.createElement('img');
    img.alt = '';
    img.src = spacePortraitUrl(key);
    const circle = document.createElement('span');
    circle.className = 'sdk-avatar sdk-avatar-24';
    circle.setAttribute('aria-hidden', 'true');
    circle.append(img);
    img.onerror = () => {
      if (img.dataset.fallback) { img.replaceWith(initialOf(name)); return; }
      img.dataset.fallback = '1';
      img.src = imgUrl(key, 'profile');
    };
    const label = document.createElement('span');
    label.textContent = name;
    li.append(circle, label);
    return li;
  }));
  list.hidden = people.length === 0;
  $('no-call-empty').hidden = people.length > 0;
  noCallEmptySaid ??= $('no-call-empty').textContent;
  const talk = asideNow();
  $('no-call-empty').textContent = talk && inTalk() ? privateWords(asideSaid(talk)).onCall(whoIsOut(talk)) : noCallEmptySaid;
}
let noCallEmptySaid = null; // the note's own line, from the page
let noCallHintSaid = null; // the line under its Join the call, as space.html has it
const whoIsOut = (a) => ({ came: a.came || [], left: a.left || [], keys: othersIn(a, me?.key, nameOfKey).map((p) => p.key) });
function initialOf(name) {
  const el = document.createElement('span');
  el.className = 'sdk-avatar-ini';
  el.textContent = String(name || '?').trim().charAt(0).toUpperCase() || '?';
  return el;
}

// --- Back to the space (GitHub #2261) ---------------------------------------------------------------
// In an aside pulled out of a space: "Back to <space name>", beside the hang-up button on the call, under Join the call
// before joining, on the aside's card and in the phone's tab bar (whose word is the short "Back").
function backLabel(aside = currentSpace) {
  const from = presenceSpaces.find((r) => r.id === aside?.origin);
  return `Back to ${from && !from.isAside ? spaceDisplayName(from) : `the ${word('space')}`}`;
}
function paintBackToCall() {
  const there = entered && inAside() && Boolean(currentSpace.origin);
  const label = there ? backLabel() : '';
  const tab = nav.get('rejoin-call');
  if (there && tab.label !== label) nav.register({ ...tab, label });
  let refit = false;
  // The call bar's is on the call only: before joining, the note's button is the one.
  for (const [button, shown] of [[$('back-to-call'), there && inCall], [$('no-call-back'), there]]) {
    const text = button.querySelector('span');
    if (button.id === 'back-to-call') refit ||= button.hidden === shown || (shown && text.textContent !== label);
    button.hidden = !shown;
    if (!shown) continue;
    text.textContent = label;
    button.dataset.tip = label;
    button.setAttribute('aria-label', label);
  }
  if (refit) fitFloatbar();
}

// --- Join the call (GitHub #165) ---------------------------------------------------------------------
// In the call's title bar, first: one press shows the Conference (as its Show switch
// does) and joins, through joinTheCall(), the same startCall() the conference's own "Join the call" uses. Shown only
// while connected to a space (or an aside: there the call is the aside's), out of the call, and where this person may
// see the conference; Leave and the conference's own Hang up end the call as before. Not on a phone: the Call there (a tab or in
// More) shows the conference, whose own "Join the call" is the button.
const joinCallButton = document.createElement('button');
joinCallButton.type = 'button';
joinCallButton.id = 'join-call';
joinCallButton.className = 'btn btn-small btn-primary join-call nav-text'; // the nav text's type, the accent button's colours
joinCallButton.setAttribute('aria-label', 'Start call');
joinCallButton.dataset.tip = 'Start a call from this chat';
joinCallButton.innerHTML = '<i class="fa-solid fa-phone fa-fw" aria-hidden="true"></i> <span class="join-call-label"><span class="join-call-verb">Start</span><span class="join-call-more"> call</span></span>';
// "Start call" while no one is in the call, "Join call" while one is running (the live stream's people on the call, as
// the conference's note lists them).
function paintJoinCall() {
  const running = liveOthersOnCall().length > 0 || tapPending;
  const verb = running ? 'Join' : 'Start';
  joinCallButton.querySelector('.join-call-verb').textContent = verb;
  joinCallButton.setAttribute('aria-label', `${verb} call`);
  joinCallButton.dataset.tip = tapPending ? 'Join the call' : running ? 'Join the call that is running' : 'Start a call from this chat';
}
joinCallButton.addEventListener('click', () => joinTheCall());
$('call-start').addEventListener('click', () => joinCallButton.click()); // the large one, in the call's own area: the title bar's press, so one way in
// Only in a space entered: a call belongs to a space (GitHub #326).
const joinCallWanted = () => Boolean(currentSpace) && entered && !inCall
  && conferenceAllowed({ callService: features.callService, conferenceEnabled: features.conferenceEnabled, permitted: canDo('conference') });
// The call's own area (its title bar, and out of the call the large Start call, plan-workspaces.md decisions 15 and 28)
// is there all the time wherever the call could be joined, and while on it.
const callAreaWanted = () => inCall || joinCallWanted();
// Entering joins by itself where the space says so (plan-templates-redesign.md, step 4: `call.joinOnEntry`, from the space's
// look, GET /api/spaces/:id/look; the space's own, else its template's): the rule is shouldAutoJoin (opens-with.js, held by
// check-canvas), asked once by enterSpace() on each entry, and it joins only where Join the call would show
// (joinCallWanted), never in an aside, and not for a person who left the call since they entered. The join is the same
// path as Join the call (startCall), with the microphone and camera off: nothing is asked of the person until they turn
// one on. Where the browser wants a tap first (browserNeedsTap), the page shows Join the call instead, with the why under it.
const autoJoinOnEntry = () => shouldAutoJoin({ setting: spaceCall?.joinOnEntry, inCall, elsewhere: callElsewhere(), canJoin: joinCallWanted(), aside: inAside(), left: leftCall });
// A browser starts sound and media only after the person has pressed, tapped or typed on the page; a reloaded page on an
// iPhone or iPad has had none. Unknown (no userActivation) counts as needing it: a button never hurts.
const browserNeedsTap = () => !(navigator.userActivation && navigator.userActivation.hasBeenActive);
const TAP_SAID = 'Tap to start the call.';
const TAP_WHY = "Your browser won't turn on sound or your microphone until you tap.";
let tapToast = null; // the notice with Tap to join, while it shows
let tapPending = false; // joining on entry waits for a tap: Join the call shows, and the next join is quiet
let tapSaid = false; // the notice is shown once for the page, not on every entry
let quietJoin = false; // the next join leaves the microphone and camera off (joining on entry)
function askForTap() {
  tapPending = true;
  quietJoin = true;
  paintJoinCall();
  syncCallPlace();
  syncWhoIsInCall(); // the "Not in a call" note's line (a phone's Conference)
  // Where a Start/Join call button is on screen, it and the line under it say it all: no notice. Where none is (the column
  // folded to its rail), one notice with one button, the same join (joinTheCall). Asked once the entry is drawn. It stays
  // until tapped or closed (an hour is "stays"), and goes when the call starts, the space is left or a button shows.
  requestAnimationFrame(() => {
    if (!tapPending || tapSaid || tapButtonShows()) return;
    tapSaid = true;
    tapToast = actionToast({ title: TAP_SAID, text: TAP_WHY, ms: 3600000, actions: [{ id: 'join', label: 'Tap to join', primary: true }], onAction: () => { joinTheCall(); }, onClose: () => { tapToast = null; } });
  });
}
const tapButtonShows = () => [joinCallButton, $('call-start'), $('no-call-join')].some((b) => b?.checkVisibility({ visibilityProperty: true }));
// --- end Join the call ---

// --- who is here (space-people.js) ------------------------------------------------------------------
// Everyone in this space (or aside) now, you among them, with a mark on those on the call, and the list of them, their
// names and who is on the call, on a press. Live from the live stream's presence (openLive). It belongs to the space, not to
// the call (Thomas, 2026-10-14: "the 'in the room' widget has the context of the space, not the conf window"), so wider
// than a phone it is the top bar's (`whoHereTop`; plan-left-nav-layout.md, decision 1: back in the top bar, at its right):
// an element tool of its right zone, after the Workspace's tools and before the bell and your picture, in a space call or
// no call, in an aside too, but not while Home is shown (Home's own Who's around
// says it there). Short of room it gives way first (its `fit`, nav-bar.js's fitRight), before any of the Workspace's tools
// fold: the names become the count, portraits drop, then it shows only the icon and the short count. On a phone it is in the
// bar's More (openMore below), which opens its list in a sheet; not in an aside (Call, Chat, Leave).
const whoHere = createWhoHere({
  people: livePeople,
  where: () => (inAside() ? word('aside') : word('space')),
  portraitUrl: spacePortraitUrl,
  profileUrl: (key) => imgUrl(key, 'profile'),
  wanted: () => Boolean(currentSpace) && entered,
  tabOf: (p) => (p.layout ? tabLabelOf(p.layout) : ''),
  events: {
    redraw: () => { if (nav.get('who-here')) nav.draw('primary'); },
  },
});
// The phone's Call tab (canvas.js draws it; in the space's four or in More, nav-bar.js): on the call its icon is in the call's ok
// colour, the readable red while the microphone is live, and More says the same while the Call is in it. Off the call it is in the
// ok colour while others are on it, and its name says how many.
paintCallTab = () => {
  const tab = moduleChooser.querySelector('.sdk-tabbar-tab[data-builtin="conference"]');
  if (!tab) return;
  const others = liveOthersOnCall().length;
  tab.classList.toggle('in-call', inCall);
  tab.dataset.mic = inCall && micLive ? 'live' : 'off';
  if (others && !inCall) tab.dataset.role = 'join'; else delete tab.dataset.role;
  const label = tab.querySelector('.sdk-tabbar-label').textContent;
  tab.setAttribute('aria-label', inCall ? `${label}, you are on it, microphone ${micLive ? 'on' : 'off'}` : others ? `${label}, ${others} on it` : label);
  nav.draw('secondary'); // More carries the mark
};
// More, on the phone's bar in a space (GitHub #2362; phone-more.js draws the sheet): the tools that are not one of its four, who is
// here, the person's other spaces (the left column's list) and the bar's own actions. A guest has no other space.
function openMore(opener, { tabs, tools }) {
  const here = currentSpace?.id;
  whoHere.refresh();
  const row = oneRowMore(opener);
  openPhoneMore({
    module: row.module || null,
    opener,
    title: spaceName,
    tabs: tabs.map((t) => (t.key === 'builtin:conference' ? { ...t, people: liveOthersOnCall().length } : t)),
    who: whoHere.count ? { count: whoHere.count, title: whoHere.title(), list: () => whoHere.listNow() } : null,
    spaces: spaceDrawerShown() && leftColumn ? leftColumn.spaces().filter((s) => s.id !== here) : null,
    actions: [...(row.actions || []), ...tools],
    words: { otherSpaces: `Other ${word('space', { many: true })}`, allSpaces: `All ${word('space', { many: true })}` },
    onSpace: (id) => pickSpace(id),
    onAllSpaces: () => showAllSpaces(),
  });
}
nav.setPhoneMore({ four: () => Boolean(currentSpace) && !inAside(), open: openMore, waiting: () => (oneRowNow() ? noticesWaiting() : 0) });
document.addEventListener('app:unread', () => { if (oneRowNow()) nav.draw('secondary'); }); // the notices' count is on More there

// --- the phone's one top row (GitHub #2362) ---
// A module that asks for it (host.screen.oneRow) has one row over it on a phone: the menu button with the space's name and the phase in
// small words, and Search. Its title, tools and status line are not drawn (style.css, .phone-one-row): its views and its "+" are the
// buttons over the bar (phone-dock.js) and the rest is in More, with what left the top bar. Only its own view on this page's canvas:
// not under the Dashboard, a page over the space or Set up, and not where the top row has no menu button with the name (a guest).
const overlayFrame = $('page-overlay-frame');
const phoneDock = createPhoneDock(subnav);
const phoneBars = createPhoneBars({ top: topbarEl, area: spaceBodyEl, foot: subnav, over: phoneDock.el, wanted: (el) => oneRowNow()?.el === el });
function oneRowNow() {
  if (!spaceDrawerShown() || settingUp || dashShown || !overlayFrame.hidden || topbarEl.ownerDocument !== document || !document.body.classList.contains('in-space')) return null;
  const m = canvas.shownModule();
  return m?.oneRow && m.el.getClientRects().length ? m : null;
}
new ResizeObserver(() => syncPhoneRows()).observe(canvasEl); // its size goes when the Dashboard or Home is shown in its place, and comes back
new MutationObserver(() => syncPhoneRows()).observe(overlayFrame, { attributeFilter: ['hidden'] });
// The phase in a few words: "Pre-Trip, 3 of 5"; side by side, the chip's own ("Phases, 12 of 30 done").
function phaseNote() {
  if (statusStrip.hidden) return '';
  const words = (c) => phaseChip.querySelector(c).textContent.trim();
  return [words('.sdk-strip-sentence'), words('.sdk-strip-of').replace(/^Phase (?=\d)/, '')].filter(Boolean).join(', ');
}
syncPhoneRows = () => {
  const m = oneRowNow();
  if (!m) phoneBars.show({ now: true });
  const was = document.body.classList.contains('phone-one-row');
  document.body.classList.toggle('phone-one-row', Boolean(m));
  setMenuNote(m ? phaseNote() : '');
  phoneDock.draw(m ? m.frame.tools() : null, { find: () => m.frame.openFinding() });
  if (was !== Boolean(m)) nav.draw('secondary'); // More's count holds the notices only then
};
// What left the screen, for More: the module's status line, and with one top row its own actions first, then the phases, the notices, and light or dark.
function oneRowMore(opener) {
  const m = oneRowNow();
  if (!m) { const at = canvas.shownModule(); return at?.el.getClientRects().length ? { module: { title: at.name, note: at.frame.statusWords(), items: [] } } : {}; }
  const t = m.frame.tools();
  const count = noticesWaiting();
  const light = topbarEl.querySelector('#theme-mode-button');
  return {
    module: { title: m.name, note: [t.note, m.frame.statusWords()].filter(Boolean).join(' · '), items: t.items },
    actions: [
      ...(phaseNote() ? [{ icon: 'timeline', label: 'Phases', hint: phaseNote(), pick: () => openPhaseSheetFrom(opener) }] : []),
      { icon: 'bell', label: 'Notifications', hint: count ? `${count} new` : '', pick: () => openNoticesFrom(opener) },
      ...(light ? [{ icon: light.querySelector('i').classList.contains('fa-sun') ? 'sun' : 'moon', label: light.getAttribute('aria-label'), pick: () => light.click() }] : []),
    ],
  };
}
// --- end the phone's one top row ---
// With the workspaces in the left nav (their faces say who is where) Who is here is back in the top bar all the same
// (plan-left-nav-layout.md, decision 1, which changes plan-workspaces.md decision 47); a phone has it in More.
const whoHereTopWanted = () => Boolean(currentSpace) && !viewingHome && entered && !phoneWidth();
const whoHereTop = { id: 'who-here', bar: 'primary', zone: 'right', group: 'people', groupOrder: 89, order: 1, icon: 'user-group', label: 'Who is here', element: whoHere.el, fit: whoHere.fit, visible: whoHereTopWanted };
// --- end who is here ---

// --- the always-on column (plan-one-bar.md, decision 2 and step 6) ---------------------------------------------
// Wider than a phone, #side-column (space.html) beside the canvas holds the call and the chat in every view: the
// conference as a strip of tiles while on the call (canvas.js puts it in .side-column-strip, in its `column` mode),
// else nothing there; under it Join the call (out of the call), the space bar's own element, taken out of the registry
// and placed here; then the chat (in .side-column-chat). Who is here is the top bar's there (whoHereTop, above). A
// handle collapses the column to a 44px rail (the faces on the call and the chat's unread count), remembered per space
// (localStorage `app.column.<space>`); it never closes. At 640px and below the column is not drawn and both go back to
// the tab bar (decision 3). An aside is the Conference layout (conferenceShown). A screen share lifts
// the conference into the Workspace as a floating module and back (syncShareLift).
let columnToolsIn = null; // 'column' or 'none', where Join the call is now
placeColumnTools = () => {
  const wide = !phoneWidth();
  const where = Boolean(columnEl) && wide ? 'column' : 'none';
  if (where !== columnToolsIn) {
    columnToolsIn = where;
    if (where === 'column') $('call-head-tools')?.prepend(joinCallButton); // the call's title bar, before its other tools (plan-workspaces.md, decision 28)
    else joinCallButton.remove(); // a phone: the conference's own "Join the call"
  }
  // Who is here: the top bar's wider than a phone; on a phone it is in the bar's More.
  if (wide && !nav.get('who-here')) nav.register(whoHereTop);
  else if (!wide && nav.get('who-here')) { whoHere.close(); nav.unregister('who-here'); }
  syncConferenceView(); // the Conference layout is the column's: across a phone's width it comes and goes
  syncColumn();
};
// What the column shows now: Join the call out of the call (its row hidden on the call, with nothing in it), and the
// rail.
function syncColumn() {
  paintJoinCall();
  if (currentLayoutTab === 'conference' || inAside() || conferenceWas) syncConferenceView(); // the Conference layout follows its tab, whatever changed
  if (!columnEl || columnToolsIn !== 'column') return;
  joinCallButton.hidden = !joinCallWanted();
  columnEl.classList.toggle('in-call', inCall);
  applyColumnSizes();
  syncRail();
}

// The column's sizes (the splitters, #side-column-splitter and #side-column-strip-splitter in space.html): its width,
// the chat's own preference from before the column (prefs.chatWidth, so a width a person had set holds), between
// COLUMN_MIN and the whole window (Thomas, 2026-10-14: the chat may take all of it; the Workspace then has no room, and
// the handle folds the column away again); and on the call the height of the strip's tiles (prefs.stripHeight), from STRIP_MIN
// up to what leaves the chat its share: the whole call area (the tiles, the toolbar under them and the Join/Online row,
// `chrome` being the last two) is at most CALL_MAX_SHARE of the column, so the chat always keeps at least 45% of it
// (Thomas, 2026-10-14: the video must never squeeze the chat). Untouched (the default height), the call area is at most
// CALL_DEFAULT_SHARE. The tiles always show (Thomas, 2026-10-14: no hiding the video): in a short window they scale down
// to the height they get, and the chat's share holds (style.css, .side-column-chat's min-height). Dragged by pointer or touch; with the keyboard the arrows move by a step, Shift by a bigger one, Home and End to the
// least and the most, double-click or Shift+Enter back to the default. Both are remembered per person. Collapsed, the
// rail is 44px whatever the width, and opening returns to it.
const COLUMN_MIN = 220;
const COLUMN_MAX_SHARE = 1; // of the window: all of it
const STRIP_MIN = 100;
const STRIP_DEFAULT = 168; // DEFAULT_PREFS.stripHeight
const CALL_MAX_SHARE = 0.55; // of the column: the chat keeps the other 45% or more
const CALL_DEFAULT_SHARE = 0.4;
const SPLIT_STEP = 16;
const SPLIT_BIG_STEP = 64;
const clampSplit = (v, min, max) => Math.min(Math.max(Math.round(Number(v) || 0), min), Math.max(min, max));
function clampColumnWidth(w, windowWidth) { return clampSplit(w, COLUMN_MIN, Math.round(windowWidth * COLUMN_MAX_SHARE)); }
function stripMaxHeight(columnHeight, chrome = 0) { return Math.round(columnHeight * CALL_MAX_SHARE) - Math.round(chrome); }
function clampStripHeight(h, columnHeight, chrome = 0) { return clampSplit(h, STRIP_MIN, stripMaxHeight(columnHeight, chrome)); }
// The tiles' height for the person's preference: the default one is held to CALL_DEFAULT_SHARE of the column.
function stripHeightFor(h, columnHeight, chrome = 0) {
  const want = Number(h) === STRIP_DEFAULT ? Math.min(STRIP_DEFAULT, Math.round(columnHeight * CALL_DEFAULT_SHARE) - Math.round(chrome)) : h;
  return clampStripHeight(want, columnHeight, chrome);
}
// Call position Left (Thomas, 2026-10-14): the call beside the chat, the column's full height, in a column at least
// CALL_LEFT_MIN wide; narrower, the call sits at the top until the column is wide again, the choice kept. The call's
// width there (prefs.callSideWidth, the line between the two) is at least CALL_SIDE_MIN and leaves the chat COLUMN_MIN.
// Right of the chat (plan-workspaces.md, decision 17 and step 9) is the same, turned round, by the same rule.
const CALL_LEFT_MIN = 560;
const CALL_SIDE_MIN = 240;
// Where the call shows for the chosen position in a column this wide: 'top', 'bottom', 'left' or 'right'. In the
// workspace is not a place in the column: where there is no workspace to put the call in, it is the top.
function callPlaceFor(pos, columnWidth) {
  if (pos === 'bottom') return 'bottom';
  if ((pos === 'left' || pos === 'right') && Number(columnWidth) >= CALL_LEFT_MIN) return pos;
  return 'top';
}
function clampCallSide(w, columnWidth) { return clampSplit(w, CALL_SIDE_MIN, Math.round(columnWidth) - COLUMN_MIN); }
// The Conference layout (plan-workspaces.md, step 4; decision 12): the chat keeps the width the column already has and
// the call has all the rest of the page. There is no percentage. The chat gives way only where the call would be left
// less than CALL_SIDE_MIN, and never goes below COLUMN_MIN; the saved width is kept.
function conferenceChatWidth(chatWidth, pageWidth) { return clampSplit(chatWidth, COLUMN_MIN, Math.round(pageWidth) - CALL_SIDE_MIN); }
// Call position on the Conference layout (plan-workspaces.md, step 5), its own choice beside the one for the other
// layouts: 'beside' (the default: the chat on the right as everywhere, at the column's width, the call in the rest of the
// page on its left), 'right' (the same two turned round: the call on the right of the chat), 'above' and 'below' (one column: the chat keeps
// a height of its own, conferenceChatHeight, and the call has the rest), and 'only' (Call only: the chat folded away to
// the rail, whose chat button brings it back; kept apart from the position, so the chat comes back where it was).
const CONFERENCE_POSITIONS = ['beside', 'right', 'above', 'below'];
function conferencePlaceFor({ position, callOnly } = {}) {
  if (callOnly) return 'only';
  return CONFERENCE_POSITIONS.includes(position) ? position : 'beside';
}
// Above and below: the chat's height is its own (no percentage), held so the call keeps CALL_STACK_MIN and never under
// CHAT_STACK_MIN; the saved height is kept.
const CHAT_STACK_MIN = 260;
const CALL_STACK_MIN = 240;
function conferenceChatHeight(h, pageHeight) { return clampSplit(h, CHAT_STACK_MIN, Math.round(pageHeight) - CALL_STACK_MIN); }
// The record kept per space in the browser (localStorage `app.column.<space id>`), made whole whatever is stored: the
// column's fold, the call's position beside the work and whether it floats instead, and the Conference layout's own
// position and Call only. One person's choices in one space never reach another space.
const CALL_POSITIONS = ['top', 'bottom', 'left', 'right', 'workspace'];
function readColumnPref(raw) {
  const o = raw && typeof raw === 'object' ? raw : {};
  return {
    collapsed: Boolean(o.collapsed),
    callPosition: CALL_POSITIONS.includes(o.callPosition) ? o.callPosition : 'top',
    callFloat: Boolean(o.callFloat),
    conferencePosition: CONFERENCE_POSITIONS.includes(o.conferencePosition) ? o.conferencePosition : 'beside',
    conferenceCallOnly: Boolean(o.conferenceCallOnly),
  };
}
// What Call position offers, in the menu's order (callPlaceItems): on the Conference layout its own five and the call's
// own window (nothing floats there); beside the work the column's places, floating, In the workspace and the window;
// with no column (a phone) only the window: Right of the chat and In the workspace are never offered there (decision 29).
function callPositionsOffered({ conference, column } = {}) {
  if (conference) return ['beside', 'right', 'above', 'below', 'only', 'window'];
  if (column) return ['top', 'bottom', 'left', 'right', 'float', 'workspace', 'window'];
  return ['window'];
}
// The large Start call belongs only where the call fills an area of its own (plan-workspaces.md, decision 32): on the
// Conference layout and In the workspace, never in the side column.
function callFillsArea(place) { return place === 'workspace' || place === 'conference'; }
// Where the call shows: 'conference' on the Conference layout (the call fills the page beside the chat); 'workspace'
// where that is the position chosen (In the workspace: the same call area in the canvas's area, the column folded or
// not), except on a phone (it has no workspace to put it in), while the call is away from the
// column (`away`: floating or in its own window, when the column keeps its slim strip at the top), where there is no
// call area at all (`area` false: no call may be joined here) and in a work area under CALL_WORK_MIN wide (`workWidth`:
// no room for the chat, the call and the canvas at their least; the call sits at the top of the column until the window
// is wide again, the choice kept, as Left does); else in the column: 'top', 'bottom', 'left' or 'right'. A folded column shows
// the call at its top or bottom.
function callPlaceIn({ conference, collapsed, position, columnWidth, phone = false, away = false, area = true, workWidth = Infinity }) {
  if (conference) return 'conference';
  if (position === 'workspace' && area && !phone && !away && Number(workWidth) >= CALL_WORK_MIN) return 'workspace';
  if (collapsed) return position === 'bottom' ? 'bottom' : 'top';
  return callPlaceFor(position, columnWidth);
}
// In the workspace (plan-workspaces.md, decisions 17 and 30; step 9): three share the work area, each with a least: the
// chat (COLUMN_MIN), the call (CALL_SIDE_MIN) and the canvas (CANVAS_KEEP, for the modules docked there), so it needs a
// work area of CALL_WORK_MIN. The chat keeps its width, giving way only so the other two keep their least
// (workChatWidth); the call has a width of its own beside it (prefs.callWorkWidth), giving way to the canvas's least
// (callWorkWidth; `chatWidth` is the chat's width as drawn, the rail's when folded). While nothing is docked on the
// canvas the call has all of the canvas's area (style.css).
const CANVAS_KEEP = 320;
const RAIL_WIDTH = 44;
const CALL_WORK_MIN = COLUMN_MIN + CALL_SIDE_MIN + CANVAS_KEEP;
function workChatWidth(chatWidth, workWidth) { return clampSplit(chatWidth, COLUMN_MIN, Math.round(workWidth) - CALL_SIDE_MIN - CANVAS_KEEP); }
function callWorkWidth(want, workWidth, chatWidth) { return clampSplit(want, CALL_SIDE_MIN, Math.round(workWidth) - Math.round(chatWidth) - CANVAS_KEEP); }
// A key on a splitter: the new value, or null when the key is not the splitter's (so it goes on, never trapped).
// `grow` and `shrink` are the arrow names for the axis (Right and Left for the column's edge, Down and Up for the strip's).
function splitterKey({ key, shift }, now, { min, max, def, grow, shrink }) {
  if (key === grow || key === shrink) return clampSplit(now + (key === grow ? 1 : -1) * (shift ? SPLIT_BIG_STEP : SPLIT_STEP), min, max);
  if (key === 'Home') return min;
  if (key === 'End') return Math.max(min, max);
  if (key === 'Enter' && shift) return clampSplit(def, min, max);
  return null;
}
// The chat's edge grows leftwards wherever the chat is on the right of what is beside it: beside the canvas (the column
// is right of it, plan-left-nav-layout.md, decision 3) and on the Conference layout beside the call (the call on the
// chat's left). On the Conference layout with the call right of the chat (conf-right, the chat on the left) it grows rightwards.
function columnEdgeFlipped(classes) {
  if (classes.contains('call-page')) return !classes.contains('conf-right');
  return true;
}
const columnWin = () => columnEl.ownerDocument.defaultView || window;
// The Conference layout is shown (plan-workspaces.md, step 4): its tab is the one pressed, or this is an aside, which is always it
// (GitHub #2244), wider than a phone (a phone has no column: the call is its tab there). The canvas is hidden and the column is the page.
const conferenceShown = () => (currentLayoutTab === 'conference' || inAside()) && !dashShown && Boolean(columnEl) && !phoneWidth() && canvas.columnMode();
const conferencePageWidth = () => columnEl.parentElement?.clientWidth || columnWin().innerWidth;
// The room the column may take: the work area's width (the window's, less the left nav's beside it; plan-left-nav-layout.md,
// step 4), so its drag stops where the work area ends, never under the nav.
const columnBound = () => conferencePageWidth();
// Where the call shows now: 'top', 'bottom', 'left' or 'right' in the column (only open), 'workspace' in the canvas's area, or 'conference' on the Conference layout, where it fills the
// page beside the chat (callPlaceIn). Under the Dashboard the canvas's area is the Dashboard's, so the call is in the column (#2267).
const callPlaceNow = () => callPlaceIn({ conference: conferenceShown(), collapsed: columnCollapsed(), position: columnPref.callPosition, columnWidth: columnWidthNow(), phone: phoneWidth(), away: ['window', 'float', 'share'].includes(callWhere()), area: callAreaWanted() && !dashShown, workWidth: conferencePageWidth() });
// The call fills an area of its own now: the Conference layout, or In the workspace.
const callFillsNow = () => callFillsArea(callPlaceNow());
// The chat's width for a wanted one, where the call is now: the column's own; on the Conference layout held so the call
// keeps its least; In the workspace held so the call and the canvas keep theirs.
function chatWidthFor(want) {
  const place = callPlaceNow();
  if (place === 'conference') return conferenceChatWidth(want, conferencePageWidth());
  if (place === 'workspace') return workChatWidth(want, conferencePageWidth());
  return clampColumnWidth(want, columnBound());
}
const columnMaxWidth = () => chatWidthFor(Infinity);
const columnHeight = () => columnEl.clientHeight || columnWin().innerHeight;
const columnWidthNow = () => clampColumnWidth(prefs.chatWidth, columnBound());
// The chat's width as drawn: the column's, and where the call fills an area of its own (the Conference layout, In the
// workspace) the same width, held so the call (and In the workspace the canvas) keeps its least.
const chatWidthShown = () => chatWidthFor(prefs.chatWidth);
// In the workspace: the call's width beside the docked modules, held to the work area now (the chat folded is the rail).
const callWorkWidthNow = () => callWorkWidth(prefs.callWorkWidth, conferencePageWidth(), columnCollapsed() ? RAIL_WIDTH : chatWidthShown());
const callWorkMax = () => Math.max(CALL_SIDE_MIN, conferencePageWidth() - (columnCollapsed() ? RAIL_WIDTH : chatWidthShown()) - CANVAS_KEEP);
// The Conference layout's Call position now (conferencePlaceFor), and the chat's height there above or below the call.
const conferencePlaceNow = () => conferencePlaceFor({ position: columnPref.conferencePosition, callOnly: columnPref.conferenceCallOnly });
const conferenceChatHeightNow = () => conferenceChatHeight(prefs.conferenceChatHeight, columnHeight());
const conferenceChatMaxHeight = () => Math.max(CHAT_STACK_MIN, columnHeight() - CALL_STACK_MIN);
// The call area's height besides its tiles: its titlebar, the toolbar under the tiles (while it is in the column) and
// the Join/Online row.
function callChrome() {
  const bar = $('video-bar');
  const toolbar = bar && bar.closest('.side-column-strip') && !confEl.classList.contains('call-off') ? bar.offsetHeight : 0;
  return toolbar + (columnEl.querySelector('#call-head')?.offsetHeight || 0);
}
// The call's width beside the chat (Left), held to the column it is in now.
const callSideWidthNow = () => clampCallSide(prefs.callSideWidth, columnWidthNow());
const callSideMax = () => Math.max(CALL_SIDE_MIN, columnWidthNow() - COLUMN_MIN);
const columnMaxStrip = () => Math.max(STRIP_MIN, stripMaxHeight(columnHeight(), callChrome()));
// The sizes onto the column, clamped to the window it is in now (resized, popped out); and where the call is in it.
function applyColumnSizes() {
  if (!columnEl) return;
  const w = chatWidthShown();
  columnEl.style.setProperty('--side-column-w', `${w}px`);
  columnEl.classList.toggle('full', !callFillsNow() && w >= columnBound() - 8); // its edge kept inside the work area
  const v = columnEl.querySelector('#side-column-splitter');
  v.setAttribute('aria-valuemin', String(COLUMN_MIN));
  v.setAttribute('aria-valuemax', String(Math.max(COLUMN_MIN, columnMaxWidth())));
  v.setAttribute('aria-valuenow', String(w));
  v.setAttribute('aria-valuetext', `${w} pixels wide`);
  // Left: the call's width beside the chat, and its line's values.
  const side = callSideWidthNow();
  columnEl.style.setProperty('--side-column-call-w', `${side}px`);
  const sv = columnEl.querySelector('#side-column-call-splitter');
  if (sv) {
    sv.setAttribute('aria-valuemin', String(CALL_SIDE_MIN));
    sv.setAttribute('aria-valuemax', String(callSideMax()));
    sv.setAttribute('aria-valuenow', String(side));
    sv.setAttribute('aria-valuetext', `The call ${side} pixels wide`);
  }
  // In the workspace: the call's width beside the docked modules, and its line's values.
  const work = callWorkWidthNow();
  columnEl.style.setProperty('--call-work-w', `${work}px`);
  const wv = columnEl.querySelector('#side-column-work-splitter');
  if (wv) {
    wv.setAttribute('aria-valuemin', String(CALL_SIDE_MIN));
    wv.setAttribute('aria-valuemax', String(callWorkMax()));
    wv.setAttribute('aria-valuenow', String(work));
    wv.setAttribute('aria-valuetext', `The call ${work} pixels wide`);
  }
  // The Conference layout, the call above or below the chat: the chat's height, and its line's values.
  const chatH = conferenceChatHeightNow();
  columnEl.style.setProperty('--conf-chat-h', `${chatH}px`);
  const cv = columnEl.querySelector('#side-column-chat-splitter');
  if (cv) {
    cv.setAttribute('aria-valuemin', String(CHAT_STACK_MIN));
    cv.setAttribute('aria-valuemax', String(conferenceChatMaxHeight()));
    cv.setAttribute('aria-valuenow', String(chatH));
    cv.setAttribute('aria-valuetext', `The chat ${chatH} pixels tall`);
  }
  const colH = columnHeight();
  const chrome = callChrome();
  const h = stripHeightFor(prefs.stripHeight, colH, chrome);
  columnEl.style.setProperty('--side-column-strip-h', `${h}px`);
  const s = columnEl.querySelector('#side-column-strip-splitter');
  s.setAttribute('aria-valuemin', String(STRIP_MIN));
  s.setAttribute('aria-valuemax', String(columnMaxStrip()));
  s.setAttribute('aria-valuenow', String(h));
  s.setAttribute('aria-valuetext', `${h} pixels tall`);
  syncCallPlace();
  // In the workspace the call's width is part of what the canvas has left: when it changes here, after the canvas was
  // last fitted, the modules docked there are fitted again (quietly, as on a resize).
  const sized = callPlaceNow() === 'workspace' ? `${columnCollapsed() ? RAIL_WIDTH : w}+${work}` : '';
  if (sized !== callWorkSized) { callWorkSized = sized; canvas.layoutChanged(); }
}
let callWorkSized = ''; // the chat's and the call's widths In the workspace, as the canvas was last fitted to them
let columnSizeFrame = 0;
function setColumnSize(which, value, { remember = true } = {}) {
  if (which === 'width') prefs.chatWidth = chatWidthFor(value);
  else if (which === 'side') prefs.callSideWidth = clampCallSide(value, columnWidthNow());
  else if (which === 'chatH') prefs.conferenceChatHeight = conferenceChatHeight(value, columnHeight());
  else if (which === 'work') prefs.callWorkWidth = callWorkWidth(value, conferencePageWidth(), columnCollapsed() ? RAIL_WIDTH : chatWidthShown());
  else prefs.stripHeight = clampStripHeight(value, columnHeight(), callChrome());
  if (remember) savePrefs();
  applyColumnSizes();
  if (!columnSizeFrame) columnSizeFrame = columnWin().requestAnimationFrame(() => { columnSizeFrame = 0; applyLayout(); }); // the canvas and the tiles follow, once a frame
}
// One splitter: `axis` 'x' or 'y', `which` the size it sets; the drag works from the pointer's travel since it began.
function wireSplitter(el, { which, axis, def, min, max, grow, shrink }) {
  let drag = null;
  // The strip's: from the height shown (the default one may be held lower), and with the call at the bottom of the
  // column the line is above it, so up grows it (the drag's travel and the arrows turn round).
  // The column's edge and the call's line beside the chat (Left) from the widths shown, held to this window.
  // The column sits right of the canvas (plan-left-nav-layout.md, decision 3), so its edge is its left one: dragged left
  // (and Left) it grows (columnEdgeFlipped), as does the call's own edge In the workspace, on the call's left.
  // On the Conference layout the chat's edge turns round with the call on its left (the chat is on the right; not Right of
  // the chat), and the chat's height line with the call above it (the chat is at the bottom). Right of the chat the call's line turns round.
  const start = () => {
    if (which === 'width') return chatWidthShown();
    if (which === 'side') return callSideWidthNow();
    if (which === 'chatH') return conferenceChatHeightNow();
    if (which === 'work') return callWorkWidthNow();
    return parseFloat(columnEl.style.getPropertyValue('--side-column-strip-h')) || prefs.stripHeight;
  };
  const flipped = () => (which === 'strip' && columnEl.classList.contains('call-bottom'))
    || (which === 'width' && columnEdgeFlipped(columnEl.classList))
    || (which === 'work')
    || (which === 'side' && columnEl.classList.contains('call-right'))
    || (which === 'chatH' && columnEl.classList.contains('conf-above'));
  el.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    event.preventDefault();
    drag = { at: axis === 'x' ? event.clientX : event.clientY, from: start() };
    el.classList.add('dragging');
    columnEl.parentElement?.classList.add('resizing-column');
    el.setPointerCapture?.(event.pointerId);
  });
  el.addEventListener('pointermove', (event) => {
    if (!drag) return;
    const travel = ((axis === 'x' ? event.clientX : event.clientY) - drag.at) * (flipped() ? -1 : 1);
    setColumnSize(which, drag.from + travel, { remember: false });
  });
  const stop = () => {
    if (!drag) return;
    drag = null;
    el.classList.remove('dragging');
    columnEl.parentElement?.classList.remove('resizing-column');
    savePrefs();
  };
  el.addEventListener('pointerup', stop);
  el.addEventListener('pointercancel', stop);
  el.addEventListener('dblclick', () => setColumnSize(which, def));
  el.addEventListener('keydown', (event) => {
    const keys = flipped() ? { grow: shrink, shrink: grow } : { grow, shrink };
    const next = splitterKey({ key: event.key, shift: event.shiftKey }, start(), { min, max: max(), def, ...keys });
    if (next === null) return; // Tab, Escape and the rest go on
    event.preventDefault();
    setColumnSize(which, next);
  });
}
const columnKey = (id) => `app.column.${id}`;
const columnCollapsed = () => Boolean(columnEl?.classList.contains('collapsed'));
// On the Conference layout the fold is Call only (the chat folded away to the rail, the call with the page), remembered
// as that and never as the column's own fold beside the work.
function setColumnCollapsed(on, { remember = true } = {}) {
  if (!columnEl) return;
  columnEl.classList.toggle('collapsed', on);
  const b = columnEl.querySelector('#side-column-toggle');
  b.setAttribute('aria-expanded', String(!on));
  b.dataset.tip = on ? 'Expand' : 'Collapse';
  b.setAttribute('aria-label', on ? 'Show the call and chat' : 'Collapse the call and chat');
  b.querySelector('i').className = `fa-solid fa-angles-${on ? 'left' : 'right'} fa-fw`; // the column is on the right: it folds to the right edge
  if (!on && unread) { unread = 0; canvas.setBuiltinUnread('chat', assistantNew); } // opened: the chat is read
  if (!on) chatViews?.seen(); // and the view showing
  if (remember) {
    if (conferenceShown()) columnPref.conferenceCallOnly = on; else columnPref.collapsed = on;
    saveColumnPref();
  }
  syncRail();
  applyLayout();
}
// The space's record (columnPref): read whole, written whole. An aside has none.
function loadColumnPref() {
  const id = layoutSpaceId();
  let raw = null;
  if (id) {
    try { raw = JSON.parse(localStorage.getItem(columnKey(id)) || 'null'); } catch { raw = null; }
  }
  columnPref = readColumnPref(raw);
}
// What this person has picked for the call in this space (plan-templates-redesign.md, decision 37): only a pick is written, so
// the template's start (applyColumnPref) is never kept as if it were theirs. `callPicked`: Call position was picked (or was
// stored); `ownCallLayout`: the id of the call's layout (VIEWS) they picked, else null.
let callPicked = false;
let ownCallLayout = null;
function saveColumnPref() {
  const id = layoutSpaceId();
  if (!id) return;
  const record = { ...columnPref };
  if (!callPicked) { delete record.callPosition; delete record.callFloat; }
  if (ownCallLayout) record.callLayout = ownCallLayout;
  try { localStorage.setItem(columnKey(id), JSON.stringify(record)); } catch { /* private mode: not remembered */ }
}
// On entering a space: as it was left in this browser (the fold, and where the call sits); an aside starts open, the chat beside
// the call, and remembers nothing.
function applyColumnPref() {
  loadColumnPref();
  if (inAside() && !canDo('chatRead')) columnPref.conferenceCallOnly = true; // no chat for this person here: the call alone
  startCallFromTemplate();
  setColumnCollapsed(inAside() ? columnPref.conferenceCallOnly : columnPref.collapsed, { remember: false });
}
// The space's call settings are the START for a person with no choice of their own in this space (decision 37): Position
// where the call sits beside the work, Layout how its tiles are laid out. What the person picked, and the browser kept
// under app.column.<space id>, always wins; the start is never written back (saveColumnPref). `window` is not a start:
// a window opens only from a click. An aside has no record and no start.
function startCallFromTemplate() {
  callPicked = false;
  ownCallLayout = null;
  const id = layoutSpaceId();
  if (!id) return;
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(columnKey(id)) || 'null'); } catch { raw = null; }
  const stored = raw && typeof raw === 'object' ? raw : {};
  callPicked = CALL_POSITIONS.includes(stored.callPosition);
  ownCallLayout = VIEWS.some((v) => v.id === stored.callLayout) ? stored.callLayout : null;
  const want = spaceCall || {};
  if (!callPicked && typeof want.position === 'string') {
    if (want.position === 'float') { columnPref.callFloat = true; columnPref.callPosition = 'top'; }
    else if (CALL_POSITIONS.includes(want.position)) { columnPref.callFloat = false; columnPref.callPosition = want.position; }
  }
  const view = ownCallLayout || (VIEWS.some((v) => v.id === want.layout) ? want.layout : null);
  if (view) {
    const v = VIEWS.find((x) => x.id === view);
    prefs.layout = v.layout;
    if ('follow' in v) prefs.follow = v.follow;
    syncLayoutPick();
  }
}
// The rail: the chat's unread count (its button opens the column into the chat) and a face per person on the call.
function syncRail() {
  if (!columnEl || !document.body.classList.contains('in-space')) return;
  // Both of Chat's views count: the Discussion's unread messages and the Assistant's new results (GitHub #203).
  const total = unread + assistantNew;
  const badge = columnEl.querySelector('#side-column-rail-unread');
  const named = mentionsHere(); // for me by name: "@1" in the count's place
  const count = named.length || total;
  badge.hidden = count === 0;
  badge.textContent = `${named.length ? '@' : ''}${count > 9 ? '9+' : count}`;
  const btn = columnEl.querySelector('#side-column-rail-chat');
  const said = ['Chat', total ? `${total} unread` : '', waitingWords(named)].filter(Boolean).join(', ');
  btn.setAttribute('aria-label', said);
  btn.dataset.tip = said;
  // The call's icon beside it (plan-workspaces.md, decision 18): there while the call area is, a dot while on the call, and
  // the state in its name, as the unread count is in Chat's. A press shows the call area; it never starts a call.
  const callBtn = columnEl.querySelector('#side-column-rail-call');
  callBtn.hidden = !callAreaWanted();
  columnEl.querySelector('#side-column-rail-call-dot').hidden = !inCall;
  const callSaid = inCall ? 'Show the call, you are in a call' : 'Show the call';
  callBtn.setAttribute('aria-label', callSaid);
  callBtn.dataset.tip = callSaid;
  const faces = columnEl.querySelector('#side-column-rail-faces');
  const people = [...tiles.values()].filter((t) => !t.classList.contains('tile-screen'));
  const key = people.map((t) => `${t.dataset.identity}:${t.querySelector('.placeholder')?.getAttribute('src') || ''}`).join('|');
  if (faces.dataset.key === key) return;
  faces.dataset.key = key;
  faces.replaceChildren(...people.map((t) => {
    const face = faces.ownerDocument.createElement('span');
    face.className = 'side-column-rail-face';
    const who = t.querySelector('.name')?.textContent || '';
    face.dataset.tip = who;
    const src = t.querySelector('.placeholder')?.getAttribute('src');
    if (src) {
      const img = faces.ownerDocument.createElement('img');
      img.src = src;
      img.alt = who;
      face.appendChild(img);
    } else face.textContent = (who || '?').charAt(0).toUpperCase();
    return face;
  }));
}
// A screen share (anyone's: a screen tile in the grid) lifts the conference out of the column, floating over the
// Workspace; the last share ending puts it back. Only in column mode (canvas.js says no elsewhere). The canvas asks
// screenShared() too (the conference's shareLift) when it puts the conference back in the column after a phone's width.
const screenShared = () => [...tiles.values()].some((t) => t.classList.contains('tile-screen'));
function syncShareLift() {
  if (!canvas.columnMode() || callFillsNow()) return; // on the Conference layout, and In the workspace, a share stays in the call's tiles: they have an area of their own
  const sharing = screenShared();
  if (sharing !== canvas.lifted('conference')) canvas.liftBuiltin('conference', sharing);
}

// --- the call's place (Thomas, 2026-10-14: the call pops out again, and never squeezes the chat) ---------------------
// Call position, in the call's own titlebar's "..." (#call-more), a flyout: the top of the column (the default), its bottom (the chat above the call), the left of the chat
// (beside it, the column's full height, in a column at least CALL_LEFT_MIN wide; narrower it shows at the top, the choice
// kept, and comes back when the column is wide again), the right of the chat (the same, turned round), In the workspace
// (the same call area, its title bar, menu and controls, in the canvas's area: plan-workspaces.md, decision 30; it adds
// nothing of its own), a floating window over the Workspace (canvas.liftBuiltin, the
// person's own lift), or a window of its own (canvas.popBuiltin: the conference's element moved into the window, as it
// popped out before the column, so the call keeps its connection and nobody joins twice). Top, bottom, left and floating are
// remembered per person and per space (columnPref.callPosition, columnPref.callFloat); its own window is not (a window opens only from a click). Out of the
// column (its own window, floating, or lifted for a screen share) the column shows a slim strip, #call-out: the call's
// controls and Bring the call back, and the chat has the rest; closing the call's window brings it back too (canvas.js).
// Hang up brings it back. On a phone there is no column: Pop out moves the docked call into its window as before.
const callOutEl = columnEl?.querySelector('#call-out') || null;
// Where the call is now: 'column', 'window', 'float' (the person's), 'share' (lifted for a screen share), 'dock' or
// 'closed' (a phone's).
function callWhere() {
  const mode = canvas.builtinMode('conference');
  if (!mode) return 'closed';
  if (mode === 'window') return 'window';
  const by = canvas.liftedBy('conference');
  if (by) return by === 'person' ? 'float' : 'share';
  return mode;
}
const CALL_OUT_NOTES = { window: 'The call is in its own window', float: 'The call is in a floating window', share: 'The call floats while a screen is shared' };
function syncCallPlace() {
  const where = callWhere();
  const outside = where === 'window' || where === 'float' || where === 'share';
  // The titlebar's Pop out, and the conference's own when it floats: Bring back once the call is out of the column.
  const label = outside ? 'Bring the call back' : 'Pop out the call';
  for (const pop of [columnEl?.querySelector('#call-head-popout'), $('conf-popout')]) {
    if (!pop || pop.dataset.tip === label) continue;
    pop.dataset.tip = label;
    pop.setAttribute('aria-label', label);
    pop.querySelector('i').className = `fa-solid fa-${outside ? 'arrow-left' : 'up-right-from-square'} fa-fw`;
  }
  // A phone has no window to pop into (a pop-up is a new tab there): only the way back shows. Out of the call the
  // title bar's own Pop out is not drawn (Start call and the "..." are): the menu still has it.
  const noPop = phoneWidth() && where !== 'window';
  const idle = !inCall && !outside;
  const headPop = columnEl?.querySelector('#call-head-popout');
  if (headPop) headPop.hidden = noPop || idle;
  if ($('conf-popout')) $('conf-popout').hidden = noPop;
  if (!columnEl) return;
  // The call area is there all the time (plan-workspaces.md, decision 15; it was drawn only on a call before, Thomas,
  // 2026-10-14): the title bar with Start call and its menu, and the large Start call under it (decision 28), in the
  // position that is saved, Left included. It stays while the call is floating or in its own window.
  const callArea = callAreaWanted() || outside;
  const place = callPlaceNow();
  const left = place === 'left';
  const right = place === 'right';
  const inWork = place === 'workspace';
  columnEl.classList.toggle('call-area', callArea);
  columnEl.classList.toggle('call-bottom', place === 'bottom');
  columnEl.classList.toggle('call-left', left);
  columnEl.classList.toggle('call-right', right);
  // In the workspace: the column carries the call's area beside the chat, over the canvas's own area (style.css).
  columnEl.classList.toggle('call-work', inWork);
  columnEl.parentElement?.classList.toggle('call-in-work', inWork);
  const workLine = columnEl.querySelector('#side-column-work-splitter');
  if (workLine) workLine.hidden = !inWork;
  columnEl.classList.toggle('call-page', place === 'conference'); // the Conference layout: the column is the page (style.css)
  // The Conference layout's own Call position (step 5): Beside the chat is the page as it is; Right, Above and Below are
  // marked, and Call only is the column's fold there (setColumnCollapsed). The chat's height line shows above and below.
  const conf = place === 'conference' ? conferencePlaceNow() : null;
  for (const p of ['right', 'above', 'below']) columnEl.classList.toggle(`conf-${p}`, conf === p);
  const chatLine = columnEl.querySelector('#side-column-chat-splitter');
  if (chatLine) chatLine.hidden = !(conf === 'above' || conf === 'below') || outside; // out in its own window the chat has the page
  const sideLine = columnEl.querySelector('#side-column-call-splitter');
  if (sideLine) sideLine.hidden = !(left || right);
  // The call's titlebar: wherever the conference is open from this column (in it, floating or in its own window).
  const head = columnEl.querySelector('#call-head');
  if (head) head.hidden = !callArea || where === 'dock';
  // The large Start call belongs only where the call fills an area of its own: on the Conference layout (step 4) or In
  // the workspace (step 9) (plan-workspaces.md, decision 32; callFillsArea). In the side column (Top, Bottom, Left, Right) the
  // title bar's Start call is enough. Join call while a call runs, and a plain line under it saying which it is.
  // In an aside the "Not in a call" note fills that area instead (style.css): who was asked, who is on it, and Join the call.
  const empty = callFillsArea(place) && callArea && idle && where !== 'dock' && joinCallWanted() && !inAside();
  const start = columnEl.querySelector('#call-empty');
  if (start) {
    start.hidden = !empty;
    const verb = liveOthersOnCall().length > 0 || tapPending ? 'Join' : 'Start';
    start.querySelector('#call-start-label').textContent = `${verb} call`;
    start.querySelector('#call-start').setAttribute('aria-label', `${verb} call`);
    const said = start.querySelector('#call-empty-note');
    if (said) said.textContent = callElsewhere() ? awayOnSaid() : tapPending ? TAP_WHY : verb === 'Join' ? 'A call is running. You are not in it.' : 'You are not in a call.';
  }
  const away = canvas.columnMode() && outside;
  columnEl.classList.toggle('call-away', away);
  if (tapToast && tapButtonShows()) tapToast.close(); // a button came on screen: it says it
  if (callOutEl) {
    callOutEl.hidden = !away;
    if (away) columnEl.querySelector('#call-out-note').textContent = CALL_OUT_NOTES[where];
  }
}
// The Conference layout coming and going (plan-workspaces.md, step 4): body.view-conference and .work.view-conference hide
// the canvas, and the column (.call-page, syncCallPlace) is the page: the chat at the width it had, the call in the rest.
// The call is never hung up by it. Coming: a floating call (the person's, or lifted for a screen share) goes into the
// page, and the column's fold becomes the layout's own (open, or folded for Call only), neither remembered. Going, by any way out (another tab, a module opened, a phone's
// width, the space left): the call is where its saved Call position puts it again, the column open while on a call
// in it (else folded as it was saved), floating again where that is the person's choice or a screen is shared. A call in its
// own window stays there both ways. On a phone the Conference is the call's tab. syncColumn() asks again on every
// layout pass, so the page can never stay half in the Conference layout.
function syncConferenceView() {
  const on = conferenceShown();
  document.body.classList.toggle('view-conference', on);
  columnEl?.parentElement?.classList.toggle('view-conference', on);
  if (on === conferenceWas) return;
  conferenceWas = on;
  if (on) {
    if (['float', 'share'].includes(callWhere())) canvas.returnBuiltin('conference');
    if (columnCollapsed() !== columnPref.conferenceCallOnly) setColumnCollapsed(columnPref.conferenceCallOnly, { remember: false }); // open, or folded for Call only
  } else {
    // The column's own fold, as saved for this space; on a call it is open, so the call is seen where it went (from Call
    // only too), unless the call is In the workspace, where the fold never hides it.
    const fold = inCall && callPlaceNow() !== 'workspace' ? false : columnPref.collapsed;
    if (columnCollapsed() !== fold) setColumnCollapsed(fold, { remember: false });
    if (currentLayoutTab === 'conference' && phoneWidth()) canvas.showBuiltin('conference');
    else if (inCall && columnPref.callFloat && callWhere() === 'column') canvas.liftBuiltin('conference', true, 'person');
    syncShareLift();
  }
  applyColumnSizes();
  applyLayout();
}
const POPUP_BLOCKED = 'The browser did not open the window. Allow pop-ups for this site to open it in its own window.';
function popOutCall() {
  if (canvas.columnMode()) {
    if (!canvas.popBuiltin('conference')) setStatus(POPUP_BLOCKED, true);
  } else if (canvas.builtinOpen('conference')) canvas.setMode('conference', 'window');
  syncCallPlace();
}
function bringCallBack() {
  if (columnPref.callFloat && !conferenceShown()) { columnPref.callFloat = false; callPicked = true; saveColumnPref(); } // brought back from floating: the column's again (on the Conference layout the choice for the other layouts is kept)
  if (canvas.columnMode()) canvas.returnBuiltin('conference');
  else if (canvas.builtinMode('conference') === 'window') canvas.setMode('conference', 'dock');
  syncCallPlace();
  applyLayout();
}
function setCallPosition(pos) {
  if (pos === 'window') { popOutCall(); return; }
  columnPref.callFloat = pos === 'float';
  if (pos !== 'float') columnPref.callPosition = pos;
  callPicked = true; // a pick: the template's start no longer applies in this space
  saveColumnPref();
  if (pos === 'float') {
    if (callWhere() === 'window') canvas.returnBuiltin('conference');
    canvas.liftBuiltin('conference', true, 'person');
  } else canvas.returnBuiltin('conference');
  applyColumnSizes(); // the widths for the new place, then where the call is (syncCallPlace)
  applyLayout();
  sayCallPosition();
}
// The Conference layout's own Call position (step 5), kept for this space apart from the one beside the work: Beside
// the chat, Right of the chat, Above the chat, Below the chat, or Call only (the chat folded to the rail; picking a
// position, or the rail's chat button, brings it back). A call out in its own window comes back into the page.
function setConferencePosition(pos) {
  columnPref.conferenceCallOnly = pos === 'only';
  if (pos !== 'only' && CONFERENCE_POSITIONS.includes(pos)) columnPref.conferencePosition = pos;
  saveColumnPref();
  if (callWhere() === 'window') bringCallBack();
  if (columnCollapsed() !== columnPref.conferenceCallOnly) setColumnCollapsed(columnPref.conferenceCallOnly, { remember: false });
  applyColumnSizes();
  applyLayout();
  sayCallPosition();
}
// A changed Call position, said to a screen reader through the page's status region (#layout-announce), never drawn:
// the label the menu shows for it.
function sayCallPosition() {
  const label = callPlaceItems().find((it) => it.checked && !it.heading)?.label;
  if (!label) return;
  const doc = moduleChooser.ownerDocument;
  if (!layoutAnnouncer || layoutAnnouncer.ownerDocument !== doc) {
    layoutAnnouncer?.remove();
    layoutAnnouncer = doc.createElement('div');
    layoutAnnouncer.id = 'layout-announce';
    layoutAnnouncer.className = 'visually-hidden';
    layoutAnnouncer.setAttribute('role', 'status');
    doc.body.appendChild(layoutAnnouncer);
  }
  layoutAnnouncer.textContent = `Call position: ${label}.`;
}
// The Call position entries, for the flyout on the call's titlebar menu (callMenuItems). The position marked is the one
// chosen: Left and Right stay marked in a column too narrow for them (the call shows at the top meanwhile), and are
// offered only in a column wide enough, saying why otherwise; In the workspace the same, by the window's width.
function callPlaceItems() {
  const where = callWhere();
  const conference = conferenceShown();
  const inside = where === 'column';
  const pick = { radio: true };
  // The Conference layout: the call is the page, with its own choices (plan-workspaces.md, step 5), or in its own
  // window. Nothing floats here and the column's positions are for the other layouts. The one marked is this space's.
  const page = conferencePlaceNow();
  const on = (pos) => inside && page === pos;
  const conferenceItems = {
    beside: { ...pick, checked: on('beside'), icon: 'table-columns', label: 'Beside the chat', onPick: () => setConferencePosition('beside') },
    right: { ...pick, checked: on('right'), icon: 'arrow-right', label: 'Right of the chat', onPick: () => setConferencePosition('right') },
    above: { ...pick, checked: on('above'), icon: 'arrow-up', label: 'Above the chat', onPick: () => setConferencePosition('above') },
    below: { ...pick, checked: on('below'), icon: 'arrow-down', label: 'Below the chat', onPick: () => setConferencePosition('below') },
    only: { ...pick, checked: on('only'), icon: 'video', label: 'Call only', onPick: () => setConferencePosition('only') },
  };
  // Beside the work: the column's places and floating.
  const floating = where === 'float' || where === 'share' || (inside && columnPref.callFloat);
  const chosen = CALL_POSITIONS.includes(columnPref.callPosition) ? columnPref.callPosition : 'top';
  const at = (pos) => inside && !floating && chosen === pos;
  const wide = columnWidthNow() >= CALL_LEFT_MIN;
  const wideEnough = conferencePageWidth() >= CALL_WORK_MIN;
  const columnItems = {
    top: { ...pick, checked: at('top'), icon: 'arrow-up', label: 'Top of the column', onPick: () => setCallPosition('top') },
    bottom: { ...pick, checked: at('bottom'), icon: 'arrow-down', label: 'Bottom of the column', onPick: () => setCallPosition('bottom') },
    left: { ...pick, checked: at('left'), icon: 'arrow-left', label: 'Left of the chat', hint: wide ? undefined : 'Needs a wider column', disabled: !wide, onPick: () => setCallPosition('left') },
    right: { ...pick, checked: at('right'), icon: 'arrow-right', label: 'Right of the chat', hint: wide ? undefined : 'Needs a wider column', disabled: !wide, onPick: () => setCallPosition('right') },
    workspace: { ...pick, checked: at('workspace'), icon: 'table-cells-large', label: 'In the workspace', hint: wideEnough ? undefined : 'Needs a wider window', disabled: !wideEnough, onPick: () => setCallPosition('workspace') },
    float: { ...pick, checked: floating, icon: 'window-restore', regular: true, label: 'Floating window', onPick: () => setCallPosition('float') },
  };
  const own = { ...pick, checked: where === 'window', icon: 'up-right-from-square', label: 'Its own window', onPick: () => setCallPosition('window') };
  const from = conference ? conferenceItems : columnItems;
  const offered = callPositionsOffered({ conference, column: canvas.columnMode() });
  return [{ heading: 'Call position' }, ...offered.map((id) => (id === 'window' ? own : from[id])).filter(Boolean)];
}
// The call's titlebar's "..." (#call-more), the one place for the call's own items (plan-workspaces.md, decision 16;
// Chat's "..." keeps Save the chat and Delete the chat): Pop out or Bring the call back (the toolbar's Pop out does the
// same), Call position as a flyout, then on the call its Settings (the toolbar's gear) and Leave the call (Hang up; the
// titlebar's x before the column, which closed the call).
function callMenuItems() {
  const where = callWhere();
  const items = [];
  if (['window', 'float', 'share'].includes(where)) items.push({ icon: 'arrow-left', label: 'Bring the call back', onPick: bringCallBack });
  else if (where !== 'closed' && !phoneWidth()) items.push({ icon: 'up-right-from-square', label: 'Pop out the call', onPick: popOutCall });
  if (where !== 'closed') items.push({ icon: 'up-down', label: 'Call position', items: () => callPlaceItems().filter((it) => !it.heading) });
  if (inCall) {
    items.push({ divider: true });
    // The guest link's switch, for whoever can manage the space. After the menu has closed, so the click that picked
    // it does not close the settings again.
    if (!guestMode && canDo('canInvite')) items.push({ icon: 'gear', label: 'Settings', onPick: () => setTimeout(() => openSettings('more'), 0) });
    items.push({ icon: 'phone-slash', label: 'Leave the call', danger: true, onPick: () => $('hangup').click() });
  }
  return items;
}
// The time in the call, in the titlebar (the column's, and the conference's own when it floats or has a window): from
// when this person joined the call (the server gives no start for the call itself; the room is made when the first
// person enters the space, not when the call starts), every second, only while in the call. Counted from the clock, so
// a hidden page that comes back shows the true time, and cleared on leaving and on a lost connection (pagehide only
// stops the tick; pageshow starts it again while the call is connected).
let callTimeStart = 0;
let callTimeTimer = null;
function callTimeEls() {
  const found = [columnEl, confEl].filter(Boolean).flatMap((root) => [...root.querySelectorAll('[data-call-time]')]);
  return found;
}
function showCallTime() {
  const seconds = callTimeStart ? Math.max(0, Math.floor((Date.now() - callTimeStart) / 1000)) : 0;
  const text = callTime(seconds);
  paintChatConn(); // the status line's "In a call" and the same time
  for (const el of callTimeEls()) {
    el.hidden = !callTimeStart;
    const t = el.querySelector('time');
    if (t.textContent !== text) { t.textContent = text; t.setAttribute('datetime', callDuration(seconds)); }
    const head = el.closest('header');
    if (head) head.dataset.tip = callTimeStart ? `In the call for ${text}` : '';
  }
}
function stopCallTime() {
  clearInterval(callTimeTimer);
  callTimeTimer = null;
  callTimeStart = 0;
  showCallTime();
}
function startCallTime() {
  clearInterval(callTimeTimer);
  callTimeStart = Date.now();
  showCallTime();
  callTimeTimer = setInterval(showCallTime, 1000);
}
// pagehide only stops the tick (the start is kept); a page the browser brings back (pageshow, from its back-forward
// cache) ticks again while the call is still connected, and clears the time if it is not.
addEventListener('pagehide', () => { clearInterval(callTimeTimer); callTimeTimer = null; });
addEventListener('pageshow', () => {
  if (call.state !== 'connected') {
    if (callTimeStart) stopCallTime();
    return;
  }
  if (!callTimeStart) callTimeStart = Date.now();
  showCallTime();
  if (!callTimeTimer) callTimeTimer = setInterval(showCallTime, 1000);
});
// A hidden page does not tick (unless the call is in a window of its own, which is seen); back, it shows the true time.
document.addEventListener('visibilitychange', () => {
  if (!callTimeStart) return;
  if (document.hidden && callWhere() !== 'window') { clearInterval(callTimeTimer); callTimeTimer = null; }
  else if (!callTimeTimer) { showCallTime(); callTimeTimer = setInterval(showCallTime, 1000); }
});
// The titlebar's name and icon: the environment's name for the conference, else Call (callTitle, call-toolbar.js).
function setCallHead(def) {
  const name = columnEl?.querySelector('#call-head-name');
  if (name) name.textContent = callTitle(def.name);
  const icon = columnEl?.querySelector('#call-head-icon');
  if (icon && def.icon) icon.className = `fa-solid fa-${def.icon} fa-fw`;
  const railIcon = columnEl?.querySelector('#side-column-rail-call-icon');
  if (railIcon && def.icon) railIcon.className = `fa-solid fa-${def.icon} fa-fw`;
}
// Pop out on the titlebar (and on the conference's own when it floats): the same as the "..." entry.
for (const pop of [columnEl?.querySelector('#call-head-popout'), $('conf-popout')]) {
  pop?.addEventListener('click', () => (['window', 'float', 'share'].includes(callWhere()) ? bringCallBack() : popOutCall()));
}
if (callOutEl) {
  // Each control here clicks the call's own and looks as it does (its state, its tooltip), wherever the call is.
  for (const b of callOutEl.querySelectorAll('[data-for]')) {
    const src = $(b.dataset.for);
    if (!src) continue;
    const copy = () => {
      b.className = src.className;
      b.dataset.tip = src.dataset.tip || '';
      if (src.dataset.tipKeys) b.dataset.tipKeys = src.dataset.tipKeys;
      else delete b.dataset.tipKeys;
      b.setAttribute('aria-label', src.getAttribute('aria-label') || src.dataset.tip || '');
      b.hidden = src.hidden;
    };
    new MutationObserver(copy).observe(src, { attributes: true, attributeFilter: ['class', 'data-tip', 'data-tip-keys', 'hidden', 'aria-label'] });
    copy();
    b.addEventListener('click', () => src.click());
  }
  callOutEl.querySelector('#call-back').addEventListener('click', bringCallBack);
}
columnEl?.querySelector('#call-more')?.addEventListener('click', (event) => {
  event.stopPropagation();
  openHostMenu(event.currentTarget, callMenuItems);
});
// --- end the call's place ---

if (columnEl) {
  columnEl.querySelector('#side-column-toggle').addEventListener('click', () => setColumnCollapsed(!columnCollapsed()));
  columnEl.querySelector('#side-column-rail-chat').addEventListener('click', () => {
    setColumnCollapsed(false);
    if (canvas.builtinOpen('chat')) $('chat-input')?.focus();
  });
  // The call's icon: opens the column onto the call area, never starts a call. The button goes with the collapse, so the
  // focus moves to the call's "..." (nothing a stray Enter or Space could start).
  columnEl.querySelector('#side-column-rail-call').addEventListener('click', () => {
    setColumnCollapsed(false);
    const more = columnEl.querySelector('#call-more');
    if (!more?.closest('[hidden]')) more?.focus();
  });
  wireSplitter(columnEl.querySelector('#side-column-splitter'), { which: 'width', axis: 'x', def: DEFAULT_PREFS.chatWidth, min: COLUMN_MIN, max: columnMaxWidth, grow: 'ArrowRight', shrink: 'ArrowLeft' });
  wireSplitter(columnEl.querySelector('#side-column-strip-splitter'), { which: 'strip', axis: 'y', def: DEFAULT_PREFS.stripHeight, min: STRIP_MIN, max: columnMaxStrip, grow: 'ArrowDown', shrink: 'ArrowUp' });
  wireSplitter(columnEl.querySelector('#side-column-call-splitter'), { which: 'side', axis: 'x', def: DEFAULT_PREFS.callSideWidth, min: CALL_SIDE_MIN, max: callSideMax, grow: 'ArrowRight', shrink: 'ArrowLeft' });
  wireSplitter(columnEl.querySelector('#side-column-work-splitter'), { which: 'work', axis: 'x', def: DEFAULT_PREFS.callWorkWidth, min: CALL_SIDE_MIN, max: callWorkMax, grow: 'ArrowRight', shrink: 'ArrowLeft' });
  wireSplitter(columnEl.querySelector('#side-column-chat-splitter'), { which: 'chatH', axis: 'y', def: DEFAULT_PREFS.conferenceChatHeight, min: CHAT_STACK_MIN, max: conferenceChatMaxHeight, grow: 'ArrowDown', shrink: 'ArrowUp' });
  applyColumnSizes();
}
placeColumnTools(); // now that the two exist
// --- end the always-on column ---

// --- the status strip: the label, the segmented track and the closing block (the Journey bar family) ---------------------
// The space's status, one line (plan-space-status-strip.md, step 1; plan-space-story-strip.md, steps 1 and 2; design system step 30;
// plan-left-nav-layout.md, decision 7, step 2: the segmented track). Left to right: the label block ("Phase 2 of 3" over the phase's
// dot and name; the chip, `phase-chip`), the track (journeyLayout, public/journey-layout.js: one segment per phase, as wide as its
// phase is long and never under what lets it be read, each saying its name and then its dates, "done" on a past phase, ", now" and
// "day 31 of 86" on the one we are in, filled as far as today with a thin line, no number on it; a phase with no dates a dashed
// segment, the days no phase covers a thin empty slice), the closing block (what the measure counts, "3 of 5 done" or "1 of 3 phases
// done", over what is next, "Review in 56 days"), the countdown to the main phase when it is further off than the next phase, then the facts modules
// report (host.facts, up to three chips) and the count (host.attention) at the right. The words are Phases.phaseTrack's (public/
// phases.js), from the template's phases (branding.phases) and this space's dates (its presence record's `phases` and `createdAt`,
// refreshed by the presence poll, and by my own save) through the one rule (window.Phases), and, under a goals or progress measure,
// the phase states (phaseStates). Under the parallel measure (plan-progress-tracks.md, step 3) the track is the side by side bars
// instead (Phases.phaseBars, layoutBars below): one short bar per phase, the label "Phases" over all the work ("12 of 30 done"; with
// one phase its words over its name), the closing block the rule ("Fills as work is done"). Nothing but the sheet opens from it
// (phases only inform): the label, the track, the closing block
// and the days to go all open the same Phases sheet. Shown on every layout tab whenever the space has phases; never with no phases,
// for a guest, in an aside or while home is shown over the space. Its look is system.css's (journey block).
// Wider than a phone it is an element tool of the space bar's left zone (`phase-chip`, the `secondary` bar: that row is the strip,
// style.css, --status-strip-h), with no `fit`. On a narrow window things give way in order: the facts (one by one, fitFacts; all at
// 760px), then each segment says less (name and dates, the name, nothing: the layout's). On a phone the space bar is the tab bar at
// the foot of the page, so placeSubnav() takes the same element out of the registry and puts it in the header as a slim line under
// the top row (--status-strip-slim-h): the label on one line and the track as a 2px line along its foot, a dot at today, and a long
// press on a segment says its name and dates. The header moves to a popped-out window with the strip in it. For a screen reader the
// strip is a region, "Status"; the label's words sit in one polite status, written only when they change, so the presence poll never
// makes it speak again; the track is a group, "Journey", each segment named by its name and dates (the line at today is not read: the
// segment says ", now").
const statusStrip = document.createElement('div');
statusStrip.id = 'status-strip';
statusStrip.className = 'sdk-strip';
statusStrip.setAttribute('role', 'region');
statusStrip.setAttribute('aria-label', 'Status');
statusStrip.hidden = true; // until a space with phases is entered
const statusSaid = document.createElement('span');
statusSaid.className = 'sdk-strip-said';
statusSaid.setAttribute('role', 'status');
const phaseChip = document.createElement('button');
phaseChip.type = 'button';
phaseChip.id = 'phase-chip'; // keeps its own id (the registry only names the elements it draws)
phaseChip.className = 'sdk-strip-chip sdk-strip-phase'; // a header chip (system.css, journey block)
phaseChip.setAttribute('aria-haspopup', 'dialog');
// On a phone the pace's status label stands in place of "Phase 2 of 3" (system.css; wider than a phone it is in the closing block).
phaseChip.innerHTML = '<span class="sdk-strip-of"></span><span class="sdk-strip-name"><span class="sdk-strip-dot" aria-hidden="true"></span><span class="sdk-strip-sentence"></span></span><span class="sdk-status sdk-strip-pace" hidden></span>';
// The track (journeyLayout, public/journey-layout.js). Each segment is reached by the keyboard and shows its name and dates in a
// tooltip on hover, focus or a tap.
const statusTrack = document.createElement('div');
statusTrack.className = 'sdk-journey';
statusTrack.setAttribute('role', 'group');
statusTrack.setAttribute('aria-label', 'Journey');
const statusToGo = document.createElement('button');
statusToGo.type = 'button';
statusToGo.className = 'sdk-strip-chip sdk-strip-count'; // the countdown to the main phase; it opens the phases too
// The closing block: what the measure counts (the work done, phases done; nothing under the dates) over what is next.
const statusClose = document.createElement('button');
statusClose.type = 'button';
statusClose.className = 'sdk-strip-chip sdk-strip-close';
statusClose.setAttribute('aria-haspopup', 'dialog');
statusClose.hidden = true;
statusToGo.setAttribute('aria-haspopup', 'dialog');
statusToGo.hidden = true;
// The facts modules report (host.facts, plan-space-story-strip.md step 5): up to three chips after the days to go, each a
// button opening a small menu. Not a live region: a fact that changes is not read out (the plan's accessibility rule);
// the chips are drawn again only when the facts change.
const statusFacts = document.createElement('span');
statusFacts.className = 'sdk-strip-facts';
statusFacts.setAttribute('role', 'group');
statusFacts.setAttribute('aria-label', 'Facts');
statusSaid.appendChild(phaseChip);
// The count of what needs this person's action (host.attention, plan-space-status-strip.md step 3): at the strip's right
// end, after the days to go, only above zero. Its own polite status, written only when the count changes; the button
// opens the shared menu of what needs action.
const statusAttention = document.createElement('span');
statusAttention.className = 'sdk-strip-attn-slot';
statusAttention.setAttribute('role', 'status');
statusAttention.hidden = true;
const attentionButton = document.createElement('button');
attentionButton.type = 'button';
attentionButton.id = 'attention-count';
attentionButton.className = 'sdk-strip-chip sdk-strip-attn'; // the warn tone chip with the count in a Chips count
attentionButton.setAttribute('aria-haspopup', 'menu');
statusAttention.appendChild(attentionButton);
statusStrip.append(statusSaid, statusTrack, statusClose, statusToGo, statusFacts, statusAttention);
let attention = { spaceId: null, modules: [], total: 0 }; // what needs my action here, from GET /api/spaces/:id/attention
let attentionSeen = false; // a count above zero has arrived in this space: the strip stays for the visit
let templatePhases = []; // the phases the page reads now: the space's own once its look is in (spaceLook), else the environment's
let phaseIcons = {}; // phase id -> its icon, when the template gives one
let envPhases = []; // the environment's phases, from /api/branding, cleaned by the rule: what Home and a space with no look of its own read
let envPhaseIcons = {};
// What the template's measure says of each phase of this space (GET /api/spaces/:id/phases, plan-templates-redesign.md, step 6):
// { measure, phases: [{ id, label, done?, work?: { done, total }, current?, skipped? }] } under every measure while the space has phases
// (each phase with work carries `work`, so the strip and the sheet say its pace: plan-phase-pace.md), else null.
let phaseStates = null;
let phaseMeasure = 'dates';
// The look (words, verbs, phases) of the space I am in, as the server sent it for that space (plan-space-templates.md, step 2):
// { id, look } or null. Held in memory only; the words go to words.js's scoped set, which never reaches localStorage.
let spaceLook = null;
// The call settings in force for the space I am in, as its look gave them (joinOnEntry, position, layout), or null: the start for
// a person with no choice of their own (applyColumnPref), and whether entering joins the call.
let spaceCall = null;
const phaseRule = () => window.Phases || null;
// The phases of a look, cleaned by the rule, and their icons.
const phasesOf = (list) => (phaseRule() ? phaseRule().cleanPhases(list) : []);
const iconsOf = (list) => Object.fromEntries((Array.isArray(list) ? list : []).filter((p) => p && typeof p.id === 'string' && typeof p.icon === 'string' && /^[a-z0-9-]+$/.test(p.icon)).map((p) => [p.id, p.icon]));
// The page's words and phases come back to the environment's (Home, a move to another space, out of a space, and at the
// start of every entry, so one space's words never show in another while its own are read).
function useEnvironmentLook() {
  const had = spaceLook !== null;
  spaceLook = null;
  spaceCall = null;
  phaseStates = null;
  phaseMeasure = 'dates';
  templatePhases = envPhases;
  phaseIcons = envPhaseIcons;
  clearSpaceLook();
  if (envReactions) renderReactionTray(envReactions);
  if (had) paintLook();
}
// The words and phases of `look` for space `id`: the page takes them and draws again what names a level. `stamp`: the space's
// `phaseStamp` as its presence record said it when the look was asked for (followPhaseSet reads the look again when it moves on).
function adoptLook(id, look, stamp = null) {
  if (!look || typeof look !== 'object') { useEnvironmentLook(); return; }
  spaceLook = { id, look, stamp };
  spaceCall = look.call && typeof look.call === 'object' ? look.call : null;
  templatePhases = phasesOf(look.phases);
  phaseIcons = iconsOf(look.phases);
  phaseMeasure = ['goals', 'progress', 'parallel'].includes(look.phaseMeasure) ? look.phaseMeasure : 'dates';
  phaseStates = null;
  loadPhaseStates(); // under every measure: the work is counted wherever a phase has some (plan-phase-pace.md, decision 2)
  setSpaceLook(look);
  if (Array.isArray(look.reactions)) renderReactionTray(look.reactions); // the space's own resolved list: the environment's, then its template's additions
  paintLook();
}
// What is drawn with a word at draw time and not by a data-word: the bar's tools, the crumb, the cards, the chip.
function paintLook() {
  registerWordTools();
  updateCrumb();
  renderSpaces();
  if (typeof updatePhaseChip === 'function') updatePhaseChip();
  canvas.updateMenu(); // the phone's bar: the space's own four
}
// Home is the environment's: its words while Home shows over a space, the space's again on Back.
function lookForHome() { heldLook = spaceLook; useEnvironmentLook(); }
function lookBack() { if (heldLook && currentSpace && lookSpaceOf(currentSpace, currentSpace.id) === heldLook.id) adoptLook(heldLook.id, heldLook.look, heldLook.stamp); heldLook = null; }
let heldLook = null;
// The look the server holds for a space (GET /api/spaces/:id/look), for anyone who may enter it: a member, a moderator, an
// owner, the admin, a link guest (the link's token rides on the read) and a door guest (the cookie). Any refusal is a 404
// and the page keeps the environment's words, with nothing said.
async function fetchSpaceLook(id) {
  if (!id) return null;
  try {
    const query = guestToken ? `?guest=${encodeURIComponent(guestToken)}` : '';
    const answer = await api('GET', `/api/spaces/${encodeURIComponent(id)}/look${query}`, undefined, undefined, AbortSignal.timeout(4000));
    return answer && answer.look && typeof answer.look === 'object' ? answer.look : null;
  } catch {
    return null;
  }
}
// The space a record reads: an aside reads the space it was pulled out of.
const lookSpaceOf = (record, id) => (record && record.isAside ? record.origin || null : id);
// Read again for the space I am in (a change of its template or its phases, by me or by someone else). A read that fails keeps
// what the page has, and followPhaseSet asks again.
let lookAsked = 0;
let lookAgainAt = 0;
async function refreshSpaceLook() {
  const here = currentSpace;
  if (!here || here.pending) return;
  const ticket = ++lookAsked;
  const id = lookSpaceOf(here, here.id);
  const stamp = phaseSpaceRecord()?.phaseStamp || null;
  lookFor = stamp; // this read is the one out for that stamp: followPhaseSet does not ask for it again
  const look = await fetchSpaceLook(id);
  if (ticket === lookAsked) lookFor = null;
  if (currentSpace !== here || ticket !== lookAsked) return;
  if (!look) { lookAgainAt = Date.now() + 15000; return; }
  if (viewingHome) { heldLook = { id, look, stamp }; announcePhases(); } // Home shows the environment's words: the new look waits for Back
  else adoptLook(id, look, stamp);
  spaceDash.again(); // its phase words and track
}
// Someone changed the space's phases (added, removed, renamed, moved, hid or showed them, or took another template): its presence
// record's `phaseStamp` is not the one of the look this page reads, so the look is read again, once for each stamp.
let lookFor = null; // the stamp a read of the look is out for
function followPhaseSet() {
  const now = entered ? phaseSpaceRecord()?.phaseStamp : null;
  const seen = viewingHome ? heldLook : spaceLook;
  if (!now || (seen && seen.stamp === now) || lookFor === now || Date.now() < lookAgainAt) return;
  refreshSpaceLook();
}
const phaseSpaceRecord = () => (currentSpace && !currentSpace.isAside ? presenceSpaces.find((r) => r.id === currentSpace.id) || currentSpace : null);
const phasesWanted = () => templatePhases.length > 0 && Boolean(phaseRule());
// The strip shows in a space with phases; in one without, once a count above zero has arrived, for the rest of the visit.
const phaseChipWanted = () => Boolean(currentSpace) && !inAside() && !viewingHome && !guestToken && me?.role !== 'guest' && (phasesWanted() || attentionSeen);
// Owners, the admin and the space's moderators edit the dates (PATCH /api/spaces/:id); a member reads them.
function canEditPhases() {
  if (!currentSpace || inAside() || !me || guestToken || me.role === 'guest') return false;
  return hasOwnerRights(me) || me.spaces?.[currentSpace.id]?.level === 'moderator';
}
function phaseToday() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function phaseTimeline() {
  const R = phaseRule();
  const space = phaseSpaceRecord();
  if (!R || !space) return [];
  return R.timelineOf(templatePhases, space.phases || {}, { today: phaseToday(), created: space.createdAt });
}
// The track: Phases.phaseTrack's segments (the words and the days), laid out by journeyLayout (public/journey-layout.js; the
// Journey bar family): each segment as wide as its phase is long (an open-ended phase runs two weeks past today) and never under
// what lets it be read, with what fits of its name and dates, a stronger fill from its left as far as today when it is the one we
// are in, and a thin line at today. Laid out again when the track's width changes or the words do (journeySpec). The closing block
// and the days to go after it (Phases.countdown).
const JOURNEY_LEAST = 480; // the track keeps at least this much before a fact gives way (each segment needs its room)
let journeySpec = null; // { track }: what the track shows, laid out at its width by layoutJourney
let journeyDrawn = '';
const journeyPhone = () => (statusTrack.ownerDocument.defaultView || window).matchMedia('(max-width: 640px)').matches;
function drawStatusTrack(track, bands, today) {
  const R = phaseRule();
  journeySpec = { track };
  layoutJourney();
  // The closing block: the tally and the pace's status label ("4 of 9 done", "Behind by 3 days") over what is next; gone when it has none.
  const pace = track.close.pace;
  const words = [track.close.tally, pace ? pace.words : '', track.close.next].filter(Boolean);
  statusClose.hidden = !words.length;
  const closeKey = JSON.stringify(track.close);
  if (statusClose.dataset.key !== closeKey) {
    statusClose.dataset.key = closeKey;
    const doc = statusClose.ownerDocument;
    const span = (cls, text) => { const el = doc.createElement('span'); el.className = cls; el.textContent = text; return el; };
    const parts = [];
    if (pace) {
      const row = doc.createElement('span');
      row.className = 'sdk-strip-pace-row';
      if (track.close.tally) row.appendChild(span('sdk-strip-tally', track.close.tally));
      row.appendChild(paceLabel(doc, pace));
      parts.push(row);
    } else if (track.close.tally) parts.push(span('sdk-strip-tally', track.close.tally));
    if (track.close.next) parts.push(span('sdk-strip-next', track.close.next));
    statusClose.replaceChildren(...parts);
    // The rule is read beside the tally (the label, the title), not drawn: the strip has no room for it. The sheet it opens draws it.
    const said = [track.close.tally, pace ? pace.words : '', track.close.rule.replace(/\.$/, ''), track.close.next].filter(Boolean).join('. ');
    statusClose.setAttribute('aria-label', `${said}. Phases`);
    statusClose.dataset.tip = [track.close.tally, pace ? pace.words : '', track.close.rule].filter(Boolean).join('. ');
  }
  // The days to go to the main phase, when the closing block does not already say it (the next phase is not the main one).
  const togo = R.countdown(bands, today);
  const sayTogo = togo && !(track.next && track.next.main && togo.days > 0);
  const doc = statusToGo.ownerDocument;
  statusToGo.hidden = !sayTogo;
  if (sayTogo) {
    // "2 days to Trip": the number large, the rest beside it; "Trip starts today" has no number.
    const rest = doc.createElement('span');
    rest.className = 'sdk-strip-count-words';
    if (togo.days > 0) {
      const n = doc.createElement('span');
      n.className = 'sdk-strip-count-n';
      n.textContent = String(togo.days);
      rest.textContent = togo.words.slice(String(togo.days).length + 1); // "days to Trip"
      statusToGo.replaceChildren(n, rest);
    } else {
      rest.textContent = togo.words;
      statusToGo.replaceChildren(rest);
    }
    statusToGo.setAttribute('aria-label', `${togo.words}. Phases`);
  } else statusToGo.replaceChildren();
}
function layoutJourney() {
  if (barsSpec) { layoutBars(); return; }
  const L = window.JourneyLayout;
  if (!journeySpec || !L || statusStrip.hidden) return;
  const width = statusTrack.getBoundingClientRect().width;
  if (!width) return;
  const { track } = journeySpec;
  const phone = journeyPhone();
  const key = JSON.stringify([Math.round(width * 100), phone, track.segments]);
  if (key === journeyDrawn) return;
  journeyDrawn = key;
  // On a phone the track is a 2px line: its segments keep a small least, with no words.
  const lay = L.journeyLayout(track.segments, width, phone ? { min: 6, gapMin: 3 } : {});
  // The bands and gaps: the one drawing (journeyBands, public/journey-layout.js), shared with Home's space rows. Each band is
  // reached by the keyboard and named by its tip.
  statusTrack.replaceChildren(...L.journeyBands(statusTrack.ownerDocument, track.segments, lay));
}
// --- side by side (the parallel measure, plan-progress-tracks.md step 3): one short bar per phase in the track's place ---
// Phases.phaseBars' words, each bar drawn with host.ui.progress (window.hostProgress) in its phase's colour (--tint, as a segment's).
// Drawn again only when the bars' words change; fitted to the track's width on every change of it (the same ResizeObserver).
let barsSpec = null; // Phases.phaseBars' answer while the strip draws bars, else null
let barsDrawn = '';
function drawStatusBars(spec) {
  const key = JSON.stringify(spec.bars);
  journeySpec = null;
  journeyDrawn = '';
  barsSpec = spec;
  statusTrack.setAttribute('aria-label', 'Phases');
  statusTrack.dataset.bars = '';
  statusToGo.hidden = true;
  statusToGo.replaceChildren();
  // The closing block: the worst bar's pace ("Chemistry behind by 3 days", a status label in its tone) over the rule ("Fills as work is
  // done"); the label says the count. Its label and title say all three.
  const closeKey = JSON.stringify(['bars', spec.close]);
  const worst = spec.close.pace;
  statusClose.hidden = false;
  if (statusClose.dataset.key !== closeKey) {
    statusClose.dataset.key = closeKey;
    const doc = statusClose.ownerDocument;
    const rule = doc.createElement('span');
    rule.className = 'sdk-strip-next';
    rule.textContent = spec.close.rule.replace(/\.$/, '');
    if (worst) {
      const row = doc.createElement('span');
      row.className = 'sdk-strip-pace-row';
      row.appendChild(paceLabel(doc, worst));
      statusClose.replaceChildren(row, rule);
    } else statusClose.replaceChildren(rule);
    const said = [spec.close.tally, worst ? worst.words : '', spec.close.rule.replace(/\.$/, '')].filter(Boolean).join('. ');
    statusClose.setAttribute('aria-label', `${said}. Phases`);
    statusClose.dataset.tip = [spec.close.tally, worst ? worst.words : '', spec.close.rule].filter(Boolean).join('. ');
  }
  if (key !== barsDrawn) {
    barsDrawn = key;
    const doc = statusTrack.ownerDocument;
    statusTrack.replaceChildren(...spec.bars.map((b) => {
      const bar = doc.createElement('span');
      bar.className = 'sdk-strip-bar';
      bar.dataset.id = b.id;
      bar.style.setProperty('--tint', b.color); // the phase's own colour (Phases.colorOf)
      bar.dataset.tip = b.said;
      bar.setAttribute('aria-label', `${b.said}. Phases`);
      bar.tabIndex = 0;
      if (b.icon) {
        const icon = doc.createElement('i');
        icon.className = `fa-solid fa-${b.icon} sdk-strip-bar-icon`;
        icon.setAttribute('aria-hidden', 'true');
        bar.appendChild(icon);
      }
      const name = doc.createElement('span');
      name.className = 'sdk-strip-bar-name';
      name.textContent = b.label;
      const line = doc.createElement('span');
      bar.append(name, line);
      if (window.hostProgress) {
        window.hostProgress(line, { done: b.done, total: b.total, label: b.label, words: () => b.words, today: b.today }); // a thin line at today in its span
        line.querySelector('.sdk-progress').setAttribute('aria-hidden', 'true'); // the bar's own label says it
      }
      return bar;
    }));
    statusTrack.dataset.label = 'full';
  }
  layoutBars(true);
}
// The bars give way as the segments do: first the words (data-label="name"), then the names ("none"), the bars kept. Each step is
// tried widest first and kept when every bar shows its name whole (and its words, at "full") and nothing runs past the track.
let barsFit = '';
function layoutBars(force = false) {
  if (!barsSpec || statusStrip.hidden) return;
  const width = statusTrack.getBoundingClientRect().width;
  if (!width) return;
  const phone = journeyPhone();
  const key = JSON.stringify([Math.round(width), phone, barsDrawn]);
  if (!force && key === barsFit) return;
  barsFit = key;
  if (phone) { statusTrack.dataset.label = 'none'; return; }
  const bars = [...statusTrack.querySelectorAll('.sdk-strip-bar')];
  const whole = (mode) => {
    statusTrack.dataset.label = mode;
    if (statusTrack.scrollWidth > statusTrack.clientWidth + 1) return false;
    return bars.every((bar) => {
      const name = bar.querySelector('.sdk-strip-bar-name');
      const words = bar.querySelector('.sdk-progress-words');
      const bad = (el) => el && el.getClientRects().length && el.scrollWidth > el.clientWidth + 1;
      const track = bar.querySelector('.sdk-progress');
      return !bad(name) && !bad(words) && (!track || track.getBoundingClientRect().width >= 24);
    });
  };
  if (!whole('full') && !whole('name')) statusTrack.dataset.label = 'none';
}
// Leaving the bars (another measure, another space): the track is the segments' again.
function leaveStatusBars() {
  if (!barsSpec && !('bars' in statusTrack.dataset)) return;
  barsSpec = null;
  barsDrawn = '';
  barsFit = '';
  delete statusTrack.dataset.bars;
  delete statusTrack.dataset.label;
  statusTrack.setAttribute('aria-label', 'Journey');
  statusTrack.replaceChildren();
  statusClose.dataset.key = '';
}
if (typeof ResizeObserver === 'function') new ResizeObserver(() => layoutJourney()).observe(statusTrack);
// A band's name and dates are its tooltip: the shared one (public/tooltip.js, the Tooltips family) reads its data-tip, on
// hover, on keyboard focus, and on a phone's line on a long press. A band is a way into the phases from the keyboard too
// wider than a phone, as a press on the bar is with the mouse.
const barBand = (event) => (event.target && event.target.closest ? event.target.closest('.sdk-band[data-tip], .sdk-strip-bar[data-tip]') : null);
statusTrack.addEventListener('keydown', (event) => {
  if ((event.key === 'Enter' || event.key === ' ') && barBand(event) && !journeyPhone()) { event.preventDefault(); openPhaseSheetFrom(phaseChip); }
});
// The label's words: "Phase 2 of 3" and the phase's name, with the phase's colour on its dot. `pace` ({ words, tone }, Phases.paceOf's or
// the worst bar's; null when not judged) is the status label a phone shows in place of "Phase 2 of 3".
function writeLabel(label, pace = null) {
  phaseChip.querySelector('.sdk-strip-of').textContent = label.of;
  phaseChip.querySelector('.sdk-strip-sentence').textContent = label.name;
  paintPace(phaseChip.querySelector('.sdk-strip-pace'), pace);
  syncPhoneRows(); // the phone's one top row says it too
}
// A pace's status label (.sdk-status with its tone, words always beside it), or hidden when there is none.
function paintPace(el, pace) {
  el.hidden = !pace;
  el.textContent = pace ? pace.words : '';
  if (pace) el.dataset.tone = pace.tone; else delete el.dataset.tone;
}
function paceLabel(doc, pace) {
  const el = doc.createElement('span');
  el.className = 'sdk-status sdk-strip-pace';
  paintPace(el, pace);
  return el;
}
// --- what needs my action (host.attention): read when the space loads, when a module reports, on focus and slowly ---
// The strip is for this space and this person; entering another space starts a new visit (the count, and whether the
// strip stays for a space without phases).
function followAttentionSpace() {
  const id = currentSpace && !currentSpace.isAside && !inAside() && !guestToken && me && me.role !== 'guest' ? currentSpace.id : null;
  if (id === attention.spaceId) return;
  attention = { spaceId: id, modules: [], total: 0 };
  attentionSeen = false;
  if (id) loadAttention();
}
let attentionAsked = 0;
async function loadAttention() {
  const id = attention.spaceId;
  if (!id) return;
  const ticket = ++attentionAsked;
  try {
    const answer = await api('GET', `/api/spaces/${encodeURIComponent(id)}/attention`);
    if (ticket !== attentionAsked || attention.spaceId !== id) return; // a newer read, or another space, took over
    attention = { spaceId: id, modules: Array.isArray(answer.modules) ? answer.modules : [], total: Number(answer.total) || 0 };
    loadPhaseStates(); // a goal or a task done moves the count, and the pace
    if (attention.total > 0) attentionSeen = true;
    updatePhaseChip();
  } catch (err) {
    // keeps the last count; the next read tries again
  }
}
let attentionSoon = 0;
function loadAttentionSoon() {
  clearTimeout(attentionSoon);
  attentionSoon = setTimeout(loadAttention, 250);
}
window.addEventListener('app:attention', (event) => { if (!event.detail?.space || event.detail.space === attention.spaceId) loadAttentionSoon(); });
window.addEventListener('focus', loadAttentionSoon);
document.addEventListener('visibilitychange', () => { if (!document.hidden) loadAttentionSoon(); });
setInterval(() => { if (!document.hidden) loadAttention(); }, 60000);
// "2 need action" / "1 needs action", only above zero; written only when the count changes (the status is polite).
function drawAttentionCount() {
  const n = phaseChipWanted() ? attention.total : 0;
  const words = n === 1 ? '1 needs action' : `${n} need action`;
  statusAttention.hidden = n < 1;
  statusStrip.classList.toggle('attention-only', !phasesWanted());
  if (n > 0 && attentionButton.textContent !== words) {
    // The count in a Chips count, then the words: its text is still the whole sentence ("3 need action").
    const count = document.createElement('span');
    count.className = 'sdk-badge'; // the Chips count
    count.textContent = String(n);
    const rest = document.createElement('span');
    rest.className = 'sdk-strip-attn-words';
    rest.textContent = words.slice(String(n).length);
    attentionButton.replaceChildren(count, rest);
    attentionButton.dataset.tip = `${words}. Show the list`;
  }
}
// The list: a section per module (its name), its label with the count, then its items. A pick opens the object, or the
// module when the item has none.
function openAttentionTarget(moduleId, object) {
  returnToCanvas();
  hideDashboard();
  canvas.open(moduleId);
  if (object && object.module) canvas.openRef(object);
}
function attentionMenuItems() {
  const items = [];
  for (const m of attention.modules) {
    if (items.length) items.push({ divider: true });
    items.push({ heading: m.name || m.module });
    items.push({ label: `${m.count} ${m.label || (m.count === 1 ? 'needs action' : 'need action')}`, onPick: () => openAttentionTarget(m.module) });
    for (const item of m.items || []) items.push({ label: item.title, icon: 'angle-right', onPick: () => openAttentionTarget(m.module, item.object) });
  }
  return items;
}
attentionButton.addEventListener('click', () => openHostMenu(attentionButton, attentionMenuItems));
// --- how the space stands (host.facts): read when the space loads, when a module reports, on focus and slowly ---------
// Facts are the space's (every module's last report, from GET /api/spaces/:id/facts, only the modules I may read here).
// The strip draws up to three, in each fact's `order`, then the order the modules answered in; the rest are in the
// phone's phase sheet and a chip's menu. On a narrow line they give way first, one by one from the end (fitFacts),
// while the journey bar has less than its room (JOURNEY_LEAST); style.css hides them all at 760px and below, and on a phone.
const MAX_FACT_CHIPS = 3;
let spaceFacts = { spaceId: null, modules: [] };
let factsDrawn = '';
// The weather chip's state (below, "the weather on the strip"); declared here because the space is followed first.
let weatherNow = { spaceId: null, answer: null, until: 0 };
let weatherAsked = 0;
function followFactsSpace() {
  const id = currentSpace && !currentSpace.isAside && !inAside() && !guestToken && me && me.role !== 'guest' ? currentSpace.id : null;
  if (id === spaceFacts.spaceId) return;
  spaceFacts = { spaceId: id, modules: [] };
  weatherNow = { spaceId: id, answer: null, until: 0 };
  weatherAsked += 1; // an answer still on its way belongs to the space left
  if (id) loadFacts();
}
let factsAsked = 0;
async function loadFacts() {
  const id = spaceFacts.spaceId;
  if (!id) return;
  const ticket = ++factsAsked;
  loadWeather(); // its own timing: at most once in 30 minutes, whatever reads the facts
  try {
    const answer = await api('GET', `/api/spaces/${encodeURIComponent(id)}/facts`);
    if (ticket !== factsAsked || spaceFacts.spaceId !== id) return; // a newer read, or another space, took over
    spaceFacts = { spaceId: id, modules: Array.isArray(answer.modules) ? answer.modules : [] };
    drawFacts();
    // Set up opened before the facts arrived (by address, say): it offers the budget now, keeping what was typed.
    if (settingUp && budgetReported()) spaceSetup.offerBudget(budgetSource());
  } catch (err) {
    // keeps the last facts; the next read tries again
  }
}
let factsSoon = 0;
function loadFactsSoon() {
  clearTimeout(factsSoon);
  factsSoon = setTimeout(loadFacts, 250);
}
window.addEventListener('app:facts', (event) => { if (!event.detail?.space || event.detail.space === spaceFacts.spaceId) loadFactsSoon(); });
window.addEventListener('focus', loadFactsSoon);
document.addEventListener('visibilitychange', () => { if (!document.hidden) loadFactsSoon(); });
setInterval(() => { if (!document.hidden) loadFacts(); }, 60000);
// A module's facts as this viewer reads them today (Phases.factsToday): a fact's `when` worded against my own today in
// front of its words ("Tomorrow · SJC → ONT"), and one whose day has passed left out, so a report never reads stale.
const factsNow = (list) => (phaseRule() && phaseRule().factsToday ? phaseRule().factsToday(list, phaseToday()) : (list || []).filter((f) => !f.when));
// Every fact here, in the order shown: each module's by `order`, then as sent; the modules in the order they answered.
function factsInOrder() {
  const all = [];
  spaceFacts.modules.forEach((m, mi) => factsNow(m.facts).forEach((f, fi) => all.push({ ...f, module: m.module, name: m.name || m.module, rank: [Number.isInteger(f.order) ? f.order : 50, mi, fi] })));
  all.sort((a, b) => a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1] || a.rank[2] - b.rank[2]);
  const wx = weatherFact();
  if (wx) all.push(wx); // after the modules' facts: counted in the three, and the first to give way (fitFacts drops from the end)
  return all;
}
// Whether some module here reads the space's budget target (a fact marked `budget`): Set up offers the target then.
const budgetReported = () => spaceFacts.modules.some((m) => (m.facts || []).some((f) => f.budget));
const budgetSource = () => ({ name: spaceFacts.modules.find((m) => (m.facts || []).some((f) => f.budget))?.name || '' });
// Whether the phase sheet lists the facts: whenever the strip's chips are hidden (FACT_CHIPS_HIDDEN_AT, the width
// style.css hides them at, in the header's own window: a phone's slim line included), and wider when the line cannot
// fit some of them (a chip dropped, or more facts than chips), so every fact is one tap away.
function factsHiddenInStrip() {
  const view = subnav.ownerDocument.defaultView || window;
  if (view.matchMedia(`(max-width: ${FACT_CHIPS_HIDDEN_AT}px)`).matches) return true;
  return factsInOrder().length > statusFacts.querySelectorAll('.sdk-strip-fact:not([hidden])').length;
}
function factChip(f) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'sdk-strip-chip sdk-strip-fact'; // a header chip (system.css, journey block)
  b.dataset.module = f.module;
  if (f.weather) b.dataset.weather = '';
  b.setAttribute('aria-haspopup', 'menu');
  b.dataset.tip = f.weather ? f.said : f.value ? `${f.text} · ${f.value}. ${f.name}` : `${f.text}. ${f.name}`;
  b.setAttribute('aria-label', b.dataset.tip);
  if (typeof f.progress === 'number') {
    const fill = document.createElement('span');
    fill.className = 'sdk-strip-fact-fill'; // the progress, a fill from the left (system.css)
    fill.setAttribute('aria-hidden', 'true');
    b.style.setProperty('--p', `${Math.round(Math.min(1, Math.max(0, f.progress)) * 100)}%`);
    b.appendChild(fill);
  }
  const icon = document.createElement('i');
  icon.className = `fa-solid fa-${/^[a-z0-9-]+$/.test(f.icon) ? f.icon : 'circle-info'}`;
  icon.setAttribute('aria-hidden', 'true');
  const words = document.createElement('span');
  words.className = 'sdk-strip-fact-text';
  words.textContent = f.text;
  b.append(icon, words);
  b.addEventListener('click', () => openHostMenu(b, () => (f.weather ? weatherMenuItems() : factMenuItems(f.module))));
  return b;
}
// The chips, drawn again only when the facts change; then fitted to the line.
function drawFacts() {
  const shown = phaseChipWanted() ? factsInOrder().slice(0, MAX_FACT_CHIPS) : [];
  const key = JSON.stringify(shown.map((f) => [f.module, f.name, f.id, f.icon, f.text, f.value || '', f.progress ?? null, f.weather ? f.said : '']));
  if (key !== factsDrawn) {
    factsDrawn = key;
    statusFacts.replaceChildren(...shown.map(factChip));
  }
  statusFacts.hidden = !shown.length;
  fitFacts();
}
// A narrow line: the last chip gives way, one at a time, while the journey bar is left less than its room (the day grid
// needs it) or the line runs past the strip's end.
function fitFacts() {
  const chips = [...statusFacts.children];
  for (const c of chips) c.hidden = false;
  if (!chips.length || statusStrip.hidden || !statusFacts.getClientRects().length) return;
  const crowded = () => (statusTrack.getClientRects().length && statusTrack.offsetWidth < JOURNEY_LEAST) || statusStrip.scrollWidth > statusStrip.clientWidth + 1;
  for (let i = chips.length - 1; i >= 0 && crowded(); i -= 1) chips[i].hidden = true;
}
if (typeof ResizeObserver === 'function') new ResizeObserver(() => fitFacts()).observe(statusStrip);
// --- the weather on the strip (plan-weather-users.md, step 2): one more fact, the space's place and day ---------------------
// GET /api/spaces/:id/weather answers for the space (no query: the server picks the place and the day), and the chip is drawn
// from the SDK's own WEATHER_LOOK and dayWeatherFacts (window.hostWeather, public/sdk/host.js), never a copy. Nothing is drawn
// with weather off, no terms accepted, a picture map, no place or a day with no forecast, and nothing says why. It is asked when
// the space loads and with the facts' reads, but never sooner than 30 minutes after an answer (the route is limited to 30 asks
// a minute per person and counts only the asks that reach the service); weather off waits 10 minutes, and any error (429, 502,
// a dropped line) draws nothing and waits 60 seconds.
const WEATHER_KEEP = 30 * 60 * 1000;
const WEATHER_OFF_KEEP = 10 * 60 * 1000;
const WEATHER_ERROR_KEEP = 60 * 1000;
async function loadWeather() {
  const id = weatherNow.spaceId;
  if (!id || !phaseChipWanted() || Date.now() < weatherNow.until) return;
  const ticket = ++weatherAsked;
  weatherNow.until = Date.now() + WEATHER_ERROR_KEEP; // one ask at a time; an error keeps this
  let answer = null;
  try {
    answer = await api('GET', `/api/spaces/${encodeURIComponent(id)}/weather`);
  } catch { /* nothing is drawn; the next read waits out the minute */ }
  if (ticket !== weatherAsked || weatherNow.spaceId !== id) return;
  if (answer && typeof answer === 'object') weatherNow.until = Date.now() + (answer.configured ? WEATHER_KEEP : WEATHER_OFF_KEEP);
  weatherNow.answer = answer && answer.configured && answer.place ? answer : null;
  drawFacts();
}
// The asked day's weather as one fact, or null. "18° Lisbon" for today, "Fri 18° Lisbon" for a later day.
function weatherFact() {
  const a = weatherNow.answer;
  const look = window.hostWeather;
  if (!a || !look || !a.place || !a.day || !a.days) return null;
  const day = look.facts(a.days[a.day], a.units);
  if (!day) return null;
  const name = cleanText(a.place.name || '');
  const [y, m, d] = String(a.day).split('-').map(Number);
  const when = new Date(y, m - 1, d, 12);
  const later = a.day !== phaseToday();
  const text = `${later ? `${when.toLocaleDateString(undefined, { weekday: 'short' })} ` : ''}${day.high}°${name ? ` ${name}` : ''}`;
  return { weather: true, id: 'weather', icon: day.icon, text, value: day.words, name: 'Weather', module: a.place.module, said: `${text}. ${day.said}`, day, date: when, credit: a.credit || '', place: a.place };
}
// The chip's menu (and the phase sheet row's): the day, the words with the high and low, the chance of rain, the service's
// credit, and a way to open the module the place comes from.
function weatherMenuItems() {
  const f = weatherFact();
  if (!f) return [];
  const day = f.day;
  const long = f.date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
  const list = document.createElement('ul');
  list.className = 'status-fact-list';
  const row = (icon, text) => {
    const li = document.createElement('li');
    const i = document.createElement('i');
    i.className = `fa-solid fa-${icon} fa-fw`;
    i.setAttribute('aria-hidden', 'true');
    li.append(i, document.createTextNode(text));
    list.appendChild(li);
  };
  row(day.icon, `${day.words} · High ${day.high}°${day.unit}, low ${day.low}°${day.unit}`);
  if (day.rain !== null) row('droplet', `${day.rain}% chance of rain`);
  const items = [{ heading: `${day.state === 'past' ? 'What it was on' : 'Forecast for'} ${long}` }, { element: list }];
  const credit = String(f.credit).replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 240);
  if (credit) {
    const p = document.createElement('p');
    p.className = 'status-fact-credit';
    p.textContent = credit;
    items.push({ element: p });
  }
  const here = moduleHere(f.module);
  if (here) items.push({ label: `Open ${moduleNameHere(f.module)}`, icon: 'arrow-up-right-from-square', onPick: () => openAttentionTarget(f.module) });
  return items;
}
// A chip's menu: the module's name, each of its facts in full (with its value), and a way to open the module.
function factMenuItems(moduleId) {
  const m = spaceFacts.modules.find((x) => x.module === moduleId);
  if (!m) return [];
  const list = document.createElement('ul');
  list.className = 'status-fact-list';
  for (const f of factsNow(m.facts)) {
    const li = document.createElement('li');
    const icon = document.createElement('i');
    icon.className = `fa-solid fa-${/^[a-z0-9-]+$/.test(f.icon) ? f.icon : 'circle-info'} fa-fw`;
    icon.setAttribute('aria-hidden', 'true');
    li.append(icon, document.createTextNode(f.value ? `${f.text} · ${f.value}` : f.text));
    list.appendChild(li);
  }
  return [{ heading: m.name || m.module }, { element: list }, { label: `Open ${m.name || m.module}`, icon: 'arrow-up-right-from-square', onPick: () => openAttentionTarget(m.module) }];
}
// Modules hear the space's phases when they change (the 'phases' event, host.on('phases')): this page reads them from the
// space's record (the presence poll, my own save from the sheet or Set up), so a window event tells the modules mounted
// here and a BroadcastChannel tells the pop-outs and module pages of the same browser. Said only when they differ from
// what was last said for that space. The record is the presence list's, which an admin who is not a member reads too. It holds
// every date the space keeps, so only those of the phases the look shows are said, with the set itself and the record's stamp: a
// module that knows another set reads its own context again (module-host.js phaseEars). While the look is behind the record (the
// phases changed and are being read) nothing is said: the new look says it all at once.
window.__phasesHost = true; // module-host.js: this page tells the modules, so they need not look themselves
const phasesChannel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('app-phases') : null;
let phasesSaid = '';
function announcePhases() {
  const space = phaseSpaceRecord();
  if (!space || !space.id || currentSpace?.isAside) return;
  // The budget target (#216) is not on this record (the presence list leaves it out): the modules read it from their
  // own context, and a save here by an owner, the admin or a moderator says it (announceBudget).
  const R = phaseRule();
  const seen = viewingHome ? heldLook : spaceLook;
  if (!R || !seen || seen.id !== space.id || (space.phaseStamp && seen.stamp !== space.phaseStamp)) return;
  const shown = Array.isArray(seen.look.phases) ? seen.look.phases : [];
  const detail = { space: space.id, phases: R.shownDates(shown, space.phases), created: space.createdAt || null, set: { phases: shown, measure: seen.look.phaseMeasure || 'dates' }, stamp: seen.stamp || null };
  const sig = JSON.stringify(detail);
  if (sig === phasesSaid) return;
  phasesSaid = sig;
  try { window.dispatchEvent(new CustomEvent('app:phases', { detail })); } catch { /* no window to tell */ }
  try { if (phasesChannel) phasesChannel.postMessage(detail); } catch { /* nobody to hear */ }
}
// A Set up save of the budget target (an owner's, the admin's or a moderator's): the modules mounted here and the pop-outs hear it at once ('space' with
// { budget }, through the module host); everyone else's modules read it from their context.
function announceBudget(spaceId, budget) {
  const detail = { space: spaceId, budget: budget && typeof budget === 'object' ? budget : null };
  try { window.dispatchEvent(new CustomEvent('app:phases', { detail })); } catch { /* no window to tell */ }
  try { if (phasesChannel) phasesChannel.postMessage(detail); } catch { /* nobody to hear */ }
}
window.addEventListener('focus', () => { if (currentSpace && !document.hidden) loadPresence(); });
document.addEventListener('app:presence', () => { if (!guestMode && !document.hidden) loadPresence(); }); // someone came, left or moved: the column's and Home's people (brand.js)
document.addEventListener('visibilitychange', () => { if (!document.hidden && currentSpace) loadPresence(); });
let phaseStatesAsked = 0;
async function loadPhaseStates() {
  const id = currentSpace && !currentSpace.isAside && !guestToken && me && me.role !== 'guest' ? currentSpace.id : null;
  if (!id || !templatePhases.length) return;
  const ticket = ++phaseStatesAsked;
  try {
    const answer = await api('GET', `/api/spaces/${encodeURIComponent(id)}/phases`);
    if (ticket !== phaseStatesAsked || !currentSpace || currentSpace.id !== id) return;
    phaseStates = answer && Array.isArray(answer.phases) ? answer : null;
    updatePhaseChip();
  } catch { /* the chip keeps what it had */ }
}
function updatePhaseChip() {
  announcePhases();
  followAttentionSpace();
  followFactsSpace();
  const R = phaseRule();
  const show = phaseChipWanted();
  if (statusStrip.hidden === show) statusStrip.hidden = !show; // the registry writes the same when the strip is its tool
  nav.draw('secondary');
  drawAttentionCount();
  drawFacts();
  if (!show || !R || !phasesWanted()) return;
  if (phaseMeasure === 'parallel') { drawBarsChip(R); fitFacts(); return; }
  leaveStatusBars();
  const today = phaseToday();
  const bands = phaseTimeline();
  // The measure is the template's, known before the states arrive: the rule line is right from the first paint (phases: [] says no states yet).
  const track = R.phaseTrack(bands, today, phaseStates || { measure: phaseMeasure, phases: [] }, phaseIcons, phaseRoleWords());
  if (!track) return;
  // Written only when the words change: the status is polite, and the presence poll runs this every few seconds.
  if (phaseChip.dataset.said !== track.said) {
    phaseChip.dataset.said = track.said;
    writeLabel(track.label, track.close.pace);
    phaseChip.dataset.tip = `${track.said}. Phases`;
    phaseChip.setAttribute('aria-label', `${track.said}. Phases`);
  }
  // The dot takes the colour of the phase the label names.
  phaseChip.querySelector('.sdk-strip-dot').hidden = false;
  phaseChip.querySelector('.sdk-strip-dot').style.setProperty('--tint', track.label.color);
  drawStatusTrack(track, bands, today);
  fitFacts(); // the label or the track may have changed the room
}
// Side by side (the parallel measure): the label says all the work ("Phases" over "12 of 30 done"; one phase: its words over its
// name), with no dot (no one phase is "now"); the track is the bars. Nothing is drawn until the states arrive (a bar's words are
// the server's count, and "No work yet" before it would be wrong).
function drawBarsChip(R) {
  const spec = phaseStates ? R.phaseBars(phaseStates, barsContext()) : null;
  if (!spec) {
    leaveStatusBars();
    statusClose.hidden = true;
    statusToGo.hidden = true;
    if (phaseChip.dataset.said) { phaseChip.dataset.said = ''; writeLabel({ of: '', name: '' }); }
    return;
  }
  if (phaseChip.dataset.said !== spec.said) {
    phaseChip.dataset.said = spec.said;
    writeLabel(spec.label, spec.close.pace);
    phaseChip.dataset.tip = `${spec.said}. Phases`;
    phaseChip.setAttribute('aria-label', `${spec.said}. Phases`);
  }
  phaseChip.querySelector('.sdk-strip-dot').hidden = true;
  drawStatusBars(spec);
}
// What the side by side bars read beside the states: the template's phases, each bar's own dates (the space's) and today, for the pace.
function barsContext() {
  const space = phaseSpaceRecord();
  return { phases: templatePhases, dates: (space && space.phases) || {}, today: phaseToday() };
}
async function savePhases(dates) {
  // Only the phases this space shows: dates held for a phase that left its set are not sent (the server keeps them).
  const sent = phaseRule().shownDates(templatePhases, dates);
  const { space } = await api('PATCH', `/api/spaces/${encodeURIComponent(currentSpace.id)}`, { phases: sent });
  const record = presenceSpaces.find((r) => r.id === currentSpace.id);
  if (record) record.phases = space.phases || {};
  if (currentSpace) currentSpace.phases = space.phases || {};
  updatePhaseChip(); // which tells the modules
  loadPhaseStates(); // a phase skipped or brought back moves what the measure counts
  return space.phases || {};
}
// The sheet, from the chip or the status track (`opener` takes the keyboard back when it closes). Set up draws the same
// rows inline, as a draft saved with its own Save (space-setup.js); the sheet still saves as it is set.
// The space's own words for the two roles that mark a phase done, for the rule line (Phases.ruleWords).
const phaseRoleWords = () => ({ owner: word('owner'), moderator: word('moderator') });
function openPhaseSheetFrom(opener) {
  const space = phaseSpaceRecord();
  if (!space || !phaseRule()) return;
  // Side by side: the sheet lists the bars, read only (Phases.phaseBars); else the timeline's rows.
  const bars = phaseMeasure === 'parallel' && phaseStates ? phaseRule().phaseBars(phaseStates, barsContext()) : null;
  if (phaseMeasure === 'parallel' && !bars) return; // the strip draws nothing either until the count is in
  const here = bars ? null : phaseRule().phaseTrack(phaseTimeline(), phaseToday(), phaseStates || { measure: phaseMeasure, phases: [] }, phaseIcons, phaseRoleWords());
  openPhaseSheet({
    bars,
    measureWords: bars ? [bars.close.tally, bars.close.rule].filter(Boolean).join('. ') : here ? [here.close.tally, here.close.rule].filter(Boolean).join('. ') : '',
    phases: templatePhases,
    dates: space.phases || {},
    created: space.createdAt,
    today: phaseToday(),
    states: phaseStates, // each phase's work, so a row says its pace against the dates shown (plan-phase-pace.md, "The sheet")
    canEdit: canEditPhases(),
    save: savePhases,
    rule: phaseRule(),
    opener,
    words: { owner: word('owner'), moderator: word('moderator'), object: word('object'), objects: word('object', { many: true }) },
    // Where the strip shows no chips (760px and below, the phone's slim line too) or cannot fit them all, the facts
    // head the sheet instead (plan-space-story-strip.md, "The phone line").
    facts: factsHiddenInStrip() ? factsInOrder().map((f) => ({ icon: f.icon, text: f.text, value: f.value, progress: f.progress, name: f.name, title: f.weather ? 'Open the forecast' : '', open: f.weather ? () => setTimeout(() => openHostMenu(phaseChip, () => weatherMenuItems()), 0) /* after the sheet's close gives the chip the keyboard */ : () => openAttentionTarget(f.module) })) : [],
  });
}
phaseChip.addEventListener('click', () => openPhaseSheetFrom(phaseChip));
// A press on the bar opens the phases wider than a phone; the phone's 2px line is for seeing (the chip opens them there).
statusTrack.addEventListener('click', () => {
  if (journeyPhone()) return; // the 2px line is for seeing; a long press on a band shows its name and dates
  openPhaseSheetFrom(phaseChip);
});
statusToGo.addEventListener('click', () => openPhaseSheetFrom(phaseChip));
statusClose.addEventListener('click', () => openPhaseSheetFrom(phaseChip));
// The strip as a tool of the space bar's left zone, wider than a phone; no fit (the track gives way, style.css).
const STATUS_STRIP_TOOL = { id: 'phase-chip', bar: 'secondary', zone: 'left', group: 'status', order: 1, icon: 'circle', label: 'Status', element: statusStrip, visible: phaseChipWanted };
// Phone or wide (placeSubnav, `tabs`): wider, the registry's tool in the space bar; on a phone, out of the registry
// (which would put it back in the tab bar) and into the header after the top row, before the tab bar when that is the
// header's row too (a narrow popped-out window).
placeStatusStrip = (tabs) => {
  if (tabs) {
    if (nav.get('phase-chip')) nav.unregister('phase-chip');
    const before = subnav.parentNode === topbarEl ? subnav : null;
    if (statusStrip.parentNode !== topbarEl || statusStrip.nextSibling !== before) topbarEl.insertBefore(statusStrip, before);
    statusStrip.hidden = !phaseChipWanted();
  } else if (!nav.get('phase-chip') || statusStrip.parentNode === topbarEl) {
    nav.register(STATUS_STRIP_TOOL);
  }
};
placeStatusStrip(phoneWidth());
// --- end the status strip ---

// --- the switcher and the left nav (plan-one-bar.md, decisions 6, 9 and 10; plan-left-nav-layout.md, decision 1, step 4;
// plan-left-nav-cards.md, step 3) --
// In a space wider than a phone the left nav (public/space-nav.js) holds All projects and the space's cover card (its menu:
// Leave), with the workspaces in it; on a phone the same column is the menu's drawer (step 5, syncSpaceNav). The switcher
// (`space-switcher`, the space's name and a caret, its menu the shared one) is only Set up's name input's place. Then the workspaces (the owner's, then the workspaces this person added: plan-layout-views.md,
// plan-workspaces.md, further down) with the modules of the one shown under it, New workspace, and Set up at its foot; the
// top bar is the logo and the environment's name at its left and the tools at its right, its middle empty (the breadcrumb
// is not drawn beside the nav, and the phone menu leaves the environment's destinations out, setInSpace); the phase chip is the status strip's, right
// of the nav (plan-space-status-strip.md). Calendar and Map are layouts: their composite on the canvas, beside the
// always-on column, with no Away. In an aside the nav holds its temporary card (left-column.js) in the project's place, with no
// workspaces and no Set up. No left nav for a guest (the bar is the name alone, the breadcrumb). On a phone the one row is the menu button carrying the
// project's name, the bell (the chip is the status strip's line under it); the tab bar holds a tab per module open, Calendar
// and Map as their composites' tabs (canvas.js), and the column is the menu's drawer. The switcher and Set up are the
// registry's where the nav is not drawn, and the nav's where it is (syncSpaceNav, below).
const oneBar = () => Boolean(currentSpace) && !viewingHome && !guestToken && me?.role !== 'guest';
// The Workspace's tools (Full screen, Pop out, a module's: nav-bar.js, `workspace: 'only'`) show on every layout tab
// alike (plan-layout-views.md, decision 5, step 3), and in an aside; on a phone the tab
// bar keeps them (decision 3). A module's own tools come and go with the module focused: on the Calendar and Map tabs
// the composite is the only module, so only its own show. Read by the registry on every draw.
const workspaceShown = () => true;
nav.setWorkspace({ shown: workspaceShown });
const spaceSwitcher = document.createElement('span');
spaceSwitcher.id = 'space-switcher'; // an element tool keeps its own id
spaceSwitcher.className = 'space-switcher';
const spaceSwitcherButton = document.createElement('button');
spaceSwitcherButton.type = 'button';
spaceSwitcherButton.className = 'core-link space-switcher-button';
spaceSwitcherButton.setAttribute('aria-haspopup', 'menu');
spaceSwitcherButton.setAttribute('aria-expanded', 'false');
spaceSwitcherButton.innerHTML = '<i class="fa-solid fa-message fa-fw" aria-hidden="true"></i><span class="crumb-label"></span>' + menuCaretHtml('space-switcher-caret');
spaceSwitcherButton.addEventListener('click', () => openSpaceSwitcher(spaceSwitcherButton));
spaceSwitcher.appendChild(spaceSwitcherButton);
const SWITCHER_TOOL = { id: 'space-switcher', bar: 'primary', zone: 'left', group: 'where', order: 9.5, icon: 'caret-down', label: 'Switch', element: spaceSwitcher, visible: () => oneBar() };
nav.register(SWITCHER_TOOL);
// The switcher reads as the segment the breadcrumb shows last: the space's name and icon, or an aside's own words.
function paintSpaceSwitcher(seg, icon) {
  if (!spaceSwitcherButton.isConnected) spaceSwitcher.replaceChildren(spaceSwitcherButton); // the name's input went with Set up
  const label = seg ? seg.label : '';
  const i = spaceSwitcherButton.querySelector('i:first-child');
  i.className = `${icon.includes(' ') ? icon : `fa-solid fa-${icon}`} fa-fw`;
  spaceSwitcherButton.querySelector('.crumb-label').textContent = label;
  const text = `${label}. Switch ${word('space')}`;
  spaceSwitcherButton.title = text;
  spaceSwitcherButton.setAttribute('aria-label', text);
}
// --- end the one bar ---

// --- Set up (space-setup.js) ----------------------------------------------------------------------------
// Edit's place (plan-one-bar.md, decision 5, step 4; plan-setup-panel.md, steps 1 to 3): a `setup` tool in the top bar's
// right zone before the bell and your picture (step 7), for owners, the admin and this space's moderators (GET /api/me:
// hasOwnerRights, or user.spaces[<id>].level === 'moderator'). Pressing it puts `body.setting-up` on, shows the tool
// pressed, turns the space's name in the bar into an input (in the switcher's place, placeSetupName below) and opens
// the side panel with its sections (a full-screen sheet on a phone); pressing it again is Cancel. The address fragment
// picks the section (#details, #members, #phases, #layout, #tags, #ai, a module's place #module-<id>, #modules for the first
// of them, #you-tabs, #you-call, #you-profile; plan-settings-cleanup.md, steps 1 and 2) and follows
// it while the panel is open. The panel's Save, Cancel and Delete are an action bar locked to its bottom (action-bar.js; not in the top bar): Save sends what changed,
// in order, and leaves the mode; Cancel and Escape leave it and drop the edits, asking "Discard your changes?" first
// when something was edited; a click outside does nothing. A member has no Set up. /?setup=<id>#<tab> opens it from an
// address (openSetupFor, step 6), as do the space card's Set up link on Home and Manage's Edit link.
const spaceSetup = createSpaceSetup({ openMenu: openHostMenu, api, word, envWord, verb, icons: getIcons, iconClasses, switchListHtml, wireSwitchList, escapeHtml, renderModuleSettings, onLayouts: (id) => { if (layoutSpaceId() === id) refreshLayouts(); } });
let settingUp = false;
let setupEntry = null; // Set up's history entry while it is open (sheet-history.js)
// A textarea, so a long name wraps onto a second line and is read whole (a name is one line: Enter and pasted line breaks add none).
const setupNameInput = document.createElement('textarea');
setupNameInput.rows = 2;
setupNameInput.addEventListener('keydown', (event) => { if (event.key === 'Enter') event.preventDefault(); });
setupNameInput.addEventListener('input', () => { if (/[\r\n]/.test(setupNameInput.value)) setupNameInput.value = setupNameInput.value.replace(/[\r\n]+/g, ' '); });
setupNameInput.id = 'setup-bar-name';
setupNameInput.className = 'setup-bar-name';
setupNameInput.maxLength = 40;
setupNameInput.autocomplete = 'off';
setupNameInput.setAttribute('aria-label', 'Name');
const isModeratorHere = () => Boolean(currentSpace) && me?.spaces?.[currentSpace.id]?.level === 'moderator';
const canSetUp = () => Boolean(currentSpace) && !inAside() && !viewingHome && !guestToken && Boolean(me) && me.role !== 'guest' && (hasOwnerRights(me) || isModeratorHere());
const setupShown = () => canSetUp(); // shown while open too, pressed (nav.setActive in enterSetup and leaveSetup); a member has none
// The panel's sections in the address: the fragment it opened with, and the section shown while it is open; gone with it.
const SETUP_TAB_HASH = /^#(details|members|phases|layout|tags|ai|modules|module-[a-z0-9_-]+|you-(?:tabs|call|profile))$/i;
function setupTabInAddress(tab) {
  const keep = location.pathname + location.search;
  if (tab) history.replaceState(history.state, '', `${keep}#${tab}`);
  else if (SETUP_TAB_HASH.test(location.hash)) history.replaceState(history.state, '', keep);
}
// While setting up, the space's name in the bar carries the input instead of the name: the switcher's place, at every
// width (step 8: the switcher is the phone's too, so the input never moves as the window crosses 640px; updateCrumb
// draws the switcher afresh, so this runs after each draw; the input is one element, so what was typed survives).
function placeSetupName() {
  if (!settingUp || !hasOwnerRights(me)) return; // a moderator may not rename: the name stays words
  if (oneBar()) { // the switcher is shown: in the left nav, or the top bar's on a phone
    spaceSwitcher.replaceChildren(setupNameInput);
  }
}
// The panel hangs under the header and, wider than a phone, under the status strip right of the left nav: its top follows
// the lower of the two (the top bar's one row, the strip's row while it shows; a phone's top row and its slim line). Its
// left edge is the left nav's right edge (open or folded), so it opens beside Configuration and the nav stays in view;
// 0 where the nav is not drawn in this window (a phone's drawer, popped out). A phone's sheet ignores it (style.css).
let setupHeaderWatch = null;
function placeSetupSide() {
  const strip = subnav.parentNode === spaceAreaEl && subnav.getClientRects().length ? subnav.getBoundingClientRect().bottom : 0;
  const top = Math.max(topbarEl.getBoundingClientRect().bottom, strip);
  spaceSetup.el.style.setProperty('--setup-top', `${Math.max(0, Math.round(top))}px`);
  const navEl = spaceNav.el;
  const left = navEl.ownerDocument === document && navEl.parentNode === spaceBodyEl && navEl.getClientRects().length ? navEl.getBoundingClientRect().right : 0;
  spaceSetup.el.style.setProperty('--setup-left', `${Math.max(0, Math.round(left))}px`);
}
// `tab`: the tab asked for (an address's fragment, or /?setup=<id>#<tab>'s); the address's own fragment when not given.
function enterSetup({ tab = location.hash } = {}) {
  if (!canSetUp() || settingUp) return;
  closePageOver(); // pressed in the top bar's menu: Set up shows in the space
  const space = phaseSpaceRecord() || currentSpace;
  settingUp = true;
  document.body.classList.add('setting-up');
  setupNameInput.value = space.name || spaceName;
  updateCrumb(); // the name as the input
  paintSetupTool(); // pressed
  const opened = spaceSetup.open({
    space,
    owner: hasOwnerRights(me),
    moderator: isModeratorHere(),
    onFixedSaved: () => refreshLayouts(), // a Fixed Workspace's switch was saved (its module's place): the values the page holds follow
    // The You group: the Manage tabs sheet (for someone who may keep tabs of their own), and what they picked for the call
    // here (the browser's record, startCallFromTemplate): null for a choice left to the space.
    manageTabs: mayOwn() ? () => manageTabs() : null,
    ownCall: () => ({ position: callPicked ? (columnPref.callFloat ? 'float' : columnPref.callPosition) : null, layout: ownCallLayout }),
    rule: phaseRule(), // the Phases section reads the space's own set itself (GET /api/spaces/:id, phaseSetup), hidden or not
    today: phaseToday(),
    tab,
    nameInput: setupNameInput,
    // The budget field (#216) shows while a module here reads the target: one whose manifest says so (Set up reads the
    // module list itself), one that reported a fact marked `budget` (named after it; later facts: offerBudget), or one set.
    budget: budgetReported() ? budgetSource() : null,
    onPhaseStates: (answer) => { phaseStates = answer; updatePhaseChip(); }, // a Done switch the owner moved
    onDone: setupSaved,
    onSaved: (saved, fields) => setupSaved(saved, '', fields), // a part went through before a refusal: the page follows it
    onDeleted: setupDeleted,
    onLinks: () => loadPresence().then(() => renderGuestLink()), // the in-space guest link controls read the same record
    onTab: setupTabInAddress,
    onLeave: leaveSetup,
  });
  if (!opened) { leaveSetup(); return; }
  setupEntry = sheetHistory().open({ back: () => spaceSetup.cancel() }); // one history entry: Back cancels, asking first when something was edited
  placeSetupSide();
  if (!setupHeaderWatch && typeof ResizeObserver === 'function') {
    setupHeaderWatch = new ResizeObserver(() => { if (settingUp) placeSetupSide(); });
    setupHeaderWatch.observe(topbarEl);
    setupHeaderWatch.observe(subnav);
    setupHeaderWatch.observe(spaceNav.el); // a fold or an open moves the panel's left edge with the nav's
  }
}
function leaveSetup() {
  if (!settingUp) return;
  settingUp = false;
  document.body.classList.remove('setting-up');
  paintSetupTool(); // no longer pressed
  if (setupEntry) { setupEntry.close(); setupEntry = null; } // its history entry goes
  setupTabInAddress(null);
  if (spaceSetup.isOpen()) spaceSetup.close();
  document.dispatchEvent(new CustomEvent('app:setup-closed')); // the modules hear it ('setup' event): a setting that acts at once may have changed
  updateCrumb(); // the name back as words, Set up back in the bar
  if (setupTool.isConnected && setupTool.getClientRects().length) setupTool.focus();
}
// Opening Set up by address (plan-setup-panel.md, step 6): /?setup=<id>#<tab>, the Home card's Set up link, Manage's
// Edit link and its jump after making a space (app:enter-space { action: 'setup' }). Enters the space (not the call:
// joinInvitedSpace, as an invitation does), then opens the panel on the tab asked for (pickTab: an unknown one is the
// first tab). Someone who may not set up gets the space without the panel. Already setting this space up: the tab.
// The address GitHub's return lands on: all of space, link and done, else null.
function linkReturnAddress(search) {
  const q = new URLSearchParams(search);
  const [space, link, done] = ['space', 'link', 'done'].map((k) => q.get(k) || '');
  return space && link && done ? { space, link, done } : null;
}
async function openSetupFor(id, tab = '') {
  const hash = tab ? `#${String(tab).replace(/^#/, '')}` : '';
  if (settingUp && currentSpace?.id === id) { if (hash) spaceSetup.select(hash.slice(1)); return; }
  await joinInvitedSpace(id);
  if (entered && currentSpace?.id === id && canSetUp()) enterSetup({ tab: hash });
}

// After Save: the space the server answered goes into this page's records (the name in the bar and on the card, the
// picture), presence is read again so everyone's copy follows, and the line says what happened.
function setupSaved(space, said, saved = []) {
  const setMoved = ['template', 'phaseSet', 'phasesOff'].some((k) => saved.includes(k));
  if (space && currentSpace && space.id === currentSpace.id) {
    const record = presenceSpaces.find((r) => r.id === space.id);
    if (record) Object.assign(record, space);
    if (currentSpace !== record) Object.assign(currentSpace, space);
    // The budget target is not kept on this page's records (the presence list leaves it out): the modules hear it.
    if (record) delete record.budget;
    delete currentSpace.budget;
    if (saved.includes('budget')) announceBudget(space.id, space.budget || null);
    spaceName = spaceDisplayName(currentSpace);
    renderSpaces();
    if (saved.includes('phases')) loadPhaseStates(); // a phase skipped or brought back moves what the measure counts
    if (setMoved && spaceLook) spaceLook.stamp = null; // the phases changed too: said once their look is in (refreshSpaceLook below)
    announcePhases();
    if (saved.includes('image') || saved.includes('imageRemoved')) {
      const img = $('spaces')?.querySelector(`[data-space="${CSS.escape(space.id)}"] .sdk-space-mark > img`);
      if (img) img.src = `/img/space/${encodeURIComponent(space.id)}?v=${Date.now()}`;
    }
  }
  loadPresence();
  updateCrumb();
  if (setMoved || saved.includes('call')) refreshSpaceLook(); // a change of the space's template or phases: its words and phases follow at once
  if (saved.includes('tabs')) refreshLayouts(); // the bar follows the owner's tabs
  if (said) saySetup(said);
}
// After Delete (the panel's own question; it does not wait for Save): the space is gone, so this page leaves it and
// shows Home, and a reload does not try it again.
function setupDeleted(space) {
  forgetSpace();
  if (entered) leaveSpaceNow(); // Home shows
  else loadPresence();
  saySetup(`Deleted ${space.name || word('space')}.`);
}
// The one line after Save, read out, under the canvas's edge for a moment.
const setupSaid = document.createElement('p');
setupSaid.id = 'space-setup-said';
setupSaid.className = 'setup-said';
setupSaid.setAttribute('role', 'status');
setupSaid.setAttribute('aria-live', 'polite');
setupSaid.hidden = true;
document.body.appendChild(setupSaid);
let setupSaidTimer = 0;
function saySetup(text) {
  setupSaid.textContent = text;
  setupSaid.hidden = false;
  clearTimeout(setupSaidTimer);
  setupSaidTimer = setTimeout(() => { setupSaid.hidden = true; }, 8000);
}
// Escape anywhere on the page cancels (asking when something was edited), unless something of its own is open (the
// phase sheet, a menu, the Layout panel), which Escape closes first; the panel's own Escape is its own (space-setup.js).
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !settingUp || event.defaultPrevented) return;
  if (event.target.closest?.('#space-setup')) return;
  if (document.querySelector('dialog[open], .host-menu:not(.host-menu-inline), .module-chooser-list:not([hidden]), .who-here-list:not([hidden])')) return;
  event.preventDefault();
  spaceSetup.cancel();
});
// Set up is one element (#setup), a toggle shown pressed while the panel is open. Wider than a phone it is the left nav's,
// at its foot (plan-left-nav-layout.md, "The left nav", 5: an icon and its name, the nav's row look); on a phone it is the
// registry's, an icon tool in the top bar's menu (groupOrder 85, before the bell's 90 and you 999), drawn as the registry
// draws one (syncSpaceNav moves it, paintSetupTool draws it for the place it is in). Home, an aside, a guest and a member
// have none (setupShown).
const setupTool = document.createElement('button');
setupTool.type = 'button';
setupTool.id = 'setup';
setupTool.addEventListener('click', () => (settingUp ? spaceSetup.cancel() : enterSetup({ tab: '' })));
const SETUP_TOOL = { id: 'setup', bar: 'primary', zone: 'right', group: 'space', groupOrder: 85, order: 1, place: 'end', icon: 'sliders', label: CONFIGURATION_LABEL, element: setupTool, visible: setupShown };
nav.register(SETUP_TOOL);
// Set up's tooltip, its name for a screen reader and its words in the nav: "Configuration", the panel's title too.
paintSetupTool = () => {
  const inNav = setupTool.parentNode === spaceNav.foot;
  const label = CONFIGURATION_LABEL;
  setupTool.classList.toggle('icon-link', !inNav);
  for (const c of ['core-link', 'space-nav-row', 'space-nav-setup']) setupTool.classList.toggle(c, inNav);
  setupTool.classList.toggle('on', settingUp);
  setupTool.setAttribute('aria-pressed', String(settingUp));
  setupTool.setAttribute('aria-label', label);
  if (inNav && !spaceNav.isFolded()) delete setupTool.dataset.tip; else setupTool.dataset.tip = label; // its name is on the row in the open nav
  const key = String(inNav);
  if (setupTool.dataset.drawn === key) return;
  setupTool.dataset.drawn = key;
  setupTool.innerHTML = `<i class="fa-solid fa-sliders fa-fw" aria-hidden="true"></i>${inNav ? `<span class="core-label">${escapeHtml(label)}</span>` : ''}`;
};
paintSetupTool();
// --- end Set up ---

// --- the space's Agents view (plan-agent-edit-delete.md, step 7) --------------------------------------------------------------
// For this space's approvers (those who may set it up: owners, the admin and its moderators) and for a person with agents of their own,
// whom the server gives only what those did (plan-agent-owners.md, decision 4); never in an aside or for a guest:
// an "Agents" entry beside Set up while agents asked or changed something here, its count the asks waiting (agent-review.js).
// A bell line about an ask opens it at that ask (or at a delete made without asking, #change-<id>): app:open-agent-review from
// brand.js, or /?agents=<space>#ask-<id> by address.
const agentReview = mountSpaceReview({ nav, api, word, hour12: () => undefined, space: () => (entered && !viewingHome ? currentSpace : null), mayReview: () => mayReviewAgents() });
const mayReviewAgents = () => canSetUp() || (Boolean(currentSpace) && !inAside() && !viewingHome && !guestToken && (me?.agents || []).length > 0);
const closePageOver = () => { if (!$('page-overlay-frame').hidden) closeOverlay(); };
async function openReviewFor(spaceId, ask = '', change = '') {
  if (!spaceId || currentSpace?.id !== spaceId || !entered) {
    if (!spaceId) return;
    await joinInvitedSpace(spaceId);
  }
  if (entered && currentSpace?.id === spaceId && mayReviewAgents()) agentReview.open(ask, change);
}
document.addEventListener('app:open-agent-review', (event) => {
  const { space, ask, change } = event.detail || {};
  if (!space) {
    // The bell's own line: this space's view when something waits here, else the bell does its own thing.
    if (entered && mayReviewAgents() && nav.isVisible(nav.get('agent-review'))) { event.preventDefault(); closePageOver(); agentReview.open(); }
    return;
  }
  event.preventDefault();
  closePageOver(); // asked from Profile or Manage over the call: that page gives way, the call goes on
  openReviewFor(space, ask, change);
});
document.addEventListener('app:unread', () => { if (entered) agentReview.refresh(); }); // a new ask comes with a bell line
document.addEventListener('visibilitychange', () => { if (!document.hidden && entered) agentReview.refresh(); });

// --- the workspaces of the space (plan-workspaces.md, decisions 39, 40, 44; plan-shared-workspaces.md, step 3) ---------------
// GET /api/spaces/:id/layouts answers { system, shared, bar, canShare, canSetDefault, firstVisit, tabs?, rememberLast?, last? }:
// the modules' workspaces (`system`, the Conference's too), the shared workspaces (`shared`, each with `shown`), and the bar
// (`bar`: every one shown for everyone that this person can open, in the owner's order). `rememberLast` is this person's own
// Remember the last tab I used (plan-settings-cleanup.md, decision 13; left out for a guest), and `last` comes only while it is
// on (`lastDashboard`: their last place was the Dashboard); `firstVisit.layout` is the first tab in this person's bar, and
// `firstVisit.opensOn` what the space opens on for them (a workspace's id or "dashboard"). GET /api/spaces/:id/workspaces
// answers this person's own (server/workspaces.js): the ones they added are tabs after the bar (`own`: { id, name, shape }).
// A guest has no tabs (decision 14). A tab with something to offer wears ONE caret (Thomas, 2026-12-03) whose one menu holds
// everything: Bring everyone here for those who may and who is here (tabMenuLead), then on the tab shown the canvas's
// Open for you and Arrange (canvas.js), then a workspace's own entries (tabMenuItems): on a shared one for those who may
// share (the owner, the admin and the space's moderators), Edit layout, Rename, Change icon and Delete; on one the person
// added, Edit layout, Rename and Delete. On a tab that is not shown the menu has the page's entries only (no Arrange). New workspace and, for those who may share, New workspace for everyone are
// in the tabs' "...". The server keeps the limits and says what it refuses; its sentence is shown as it is.
const emptyLayoutList = (spaceId = null) => ({ spaceId, shared: [], system: [], bar: [], own: [], ownLimit: 0, cantOpen: null, firstVisit: null, rememberLast: false, rememberShown: false, last: null, lastDashboard: false, canShare: false, canSetDefault: false, tabsBehind: false });
let layoutList = emptyLayoutList();
let layoutAsk = 0; // the latest request for the list; an older answer arriving late is dropped
const layoutSpaceId = () => (currentSpace && !currentSpace.isAside ? currentSpace.id : null); // an aside has no workspaces
const layoutUrl = (id, layoutId = '') => `/api/spaces/${encodeURIComponent(id)}/layouts${layoutId ? `/${encodeURIComponent(layoutId)}` : ''}${guestToken ? `?guest=${encodeURIComponent(guestToken)}` : ''}`;
// A request that keeps the server's whole answer on a refusal: a taken name answers 409 with the id of the layout that
// has it, so the sheet can offer to replace that one; a refused layout answers every sentence (`problems`) and the field
// each is about (`parts`: name, shared, shape, areas, modules, snap, arrange, icon or null), so the shape sheet can file
// each under its part.
async function layoutRequest(method, url, body) {
  const res = await fetch(url, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  let data = {};
  try { data = res.status === 204 ? {} : await res.json(); } catch { data = {}; }
  if (!res.ok) {
    const problems = Array.isArray(data.problems) ? data.problems.filter((p) => typeof p === 'string' && p) : [];
    const parts = Array.isArray(data.parts) ? data.parts : [];
    throw Object.assign(new Error(typeof data.error === 'string' && data.error ? data.error : 'That did not work. Try again.'), { status: res.status, id: data.id || null, problems, parts });
  }
  return data;
}
// A layout for everyone is a shape (plan-layout-picker.md, decision 5): it is changed only with the picker (Edit), never
// by writing the canvas over it (Replace, Update), which is for your own layouts.
const isShapeLayout = (l) => Boolean(l) && typeof l.shape === 'string' && Array.isArray(l.areas);
// A module's name for the notice and the picker: as this space shows it (the canvas's list), else, for one that is off
// here or that this person can't open, the name the server sends a layout's makers with `cantOpen` (GET .../layouts
// `names`: every module a shared layout's areas name and every module in `cantOpen`; absent for members and guests), else
// its id as it is (a module with no manifest). Cleaned here as the picker cleans a name (cleanText: no control or direction
// characters, at most 60), so the row's line and the picker read the same; the row sets it as text.
const moduleHere = (id) => canvas.list().find((m) => m.id === id) || null;
const nameFromServer = (id) => (layoutList.names && Object.prototype.hasOwnProperty.call(layoutList.names, id) && typeof layoutList.names[id] === 'string' && layoutList.names[id].trim() ? layoutList.names[id] : '');
const moduleNameHere = (id) => cleanText(moduleHere(id)?.name || '') || cleanText(nameFromServer(id)) || cleanText(String(id));
const findLayout = (id) => layoutList.shared.find((l) => l.id === id) || null;
// Workspaces of one's own, and the last layout, are each signed-in person's; a guest keeps none.
const mayOwn = () => !guestToken && Boolean(me?.key) && me.role !== 'guest';
// A workspace this person added (plan-workspaces.md, decision 39), by id, else null.
const findOwn = (id) => layoutList.own.find((w) => w.id === id) || null;
const findSystemLayout = (id) => layoutList.system.find((l) => l.id === id) || null;
// A shared workspace in the bar (shown for everyone), by id, else null.
const findShared = (id) => (layoutList.bar.includes(id) ? findLayout(id) : null);
// A shared or module workspace is locked for everyone (plan-shared-workspaces.md, decisions 3 and 4): canvas.js adds, closes and
// floats nothing in it. The one place that says which tabs are; one this person added is theirs to change.
const isLockedTab = (id) => Boolean(findLayout(id) || findSystemLayout(id));
// A tab with a menu (a caret, right-click, a long press): one this person added (plan-workspaces.md, decision 40); a locked one
// while its menu has something ("A locked tab's menu"): for those who may share, a shared one's Edit layout and the rest, or Bring
// everyone here; for anyone, Clean up while it holds a module. With nothing left, no caret (the Conference, for a member).
const holdsAny = (id) => globalThis.LockedWorkspace.holdsOf(startOf(id).start).length > 0;
const hasMenu = (id) => Boolean(findOwn(id)) || (!guestMode && Boolean(findShared(id) || (findSystemLayout(id) && layoutList.bar.includes(id))) && (mayBring() || (Boolean(findShared(id)) && layoutList.canShare) || holdsAny(id)));
// Edit layout on a tab: on one this person added, theirs; on a shared one, for those who may share (it changes it for everyone).
const mayEditLayout = (id) => mayOwn() && (Boolean(findOwn(id)) || (Boolean(findShared(id)) && layoutList.canShare));
// Where a workspace starts on the canvas (canvas.showWorkspace's `start`, `base` and `locked`): a shared one's shape and areas, with its
// `at` (a person's arrangement of it is kept against that); a module's declared shape, else what it names (the module,
// docked); one this person added, its shape (none: it starts empty).
function startOf(id) {
  const shared = findLayout(id);
  if (shared) return { start: isShapeLayout(shared) ? { shape: shared.shape, areas: shared.areas.slice() } : null, base: typeof shared.at === 'string' || typeof shared.at === 'number' ? String(shared.at) : null, locked: true };
  const own = findOwn(id);
  if (own) return { start: own.shape && typeof own.shape.shape === 'string' ? own.shape : null, base: null, locked: false };
  const m = findSystemLayout(id);
  if (m) return { start: m.shape && typeof m.shape.shape === 'string' && Array.isArray(m.shape.areas) ? m.shape : { modules: Array.isArray(m.modules) ? m.modules : [] }, base: null, locked: true };
  return { start: null, base: null, locked: false };
}
// The tab to show when the one shown is gone or is left (`but`): the space's first visit while it is a tab, else the first
// tab that is not `but`; null when there is none.
function fallbackTab(but = null) {
  const tabs = layoutTabList().map((t) => t.layout).filter((id) => id !== but);
  const first = layoutList.firstVisit?.layout;
  return first && tabs.includes(first) ? first : tabs[0] || null;
}

// Reads the list again (the menu opening, after a change) and draws it: the menu's section (while it is open) and the
// layout tabs in the top bar.
async function refreshLayouts() {
  const id = layoutSpaceId();
  const ask = ++layoutAsk;
  if (!id) {
    layoutList = emptyLayoutList();
    renderLayouts();
    return;
  }
  try {
    const [got, own] = await Promise.all([
      layoutRequest('GET', layoutUrl(id)),
      mayOwn() ? layoutRequest('GET', `/api/spaces/${encodeURIComponent(id)}/workspaces`).catch(() => null) : null,
    ]);
    if (ask !== layoutAsk || layoutSpaceId() !== id) return;
    const added = (own && Array.isArray(own.workspaces) ? own.workspaces : []).filter((w) => w && typeof w.id === 'string' && typeof w.name === 'string')
      .map((w) => ({ id: w.id, name: w.name, shape: w.shape || null }));
    layoutList = { spaceId: id, own: added, ownLimit: Number(own?.limits?.added) || 0, shared: got.shared || [], system: Array.isArray(got.system) ? got.system : [], bar: Array.isArray(got.bar) ? got.bar.filter((x) => typeof x === 'string') : [], cantOpen: got.cantOpen && typeof got.cantOpen === 'object' && !Array.isArray(got.cantOpen) ? got.cantOpen : null, names: got.cantOpen && got.names && typeof got.names === 'object' && !Array.isArray(got.names) ? got.names : null, firstVisit: got.firstVisit && typeof got.firstVisit.layout === 'string' ? got.firstVisit : null, rememberLast: got.rememberLast === true, rememberShown: typeof got.rememberLast === 'boolean', last: typeof got.last === 'string' && got.last ? got.last : null, lastDashboard: got.lastDashboard === true, canShare: Boolean(got.canShare), canSetDefault: Boolean(got.canSetDefault), tabsBehind: got.tabsBehind === true };
  } catch {
    if (ask !== layoutAsk) return;
    layoutList = emptyLayoutList(id);
  }
  renderLayouts();
}
// The notice at the top of a space whose tabs were set from an older version of its template (plan-template-tab-list.md, decision 9), for
// those who may set tabs (the server sends `tabsBehind` to no one else). Reset tabs asks the question Set up asks (resetTabsWords) and
// Keep mine writes that this version is the space's own now; neither has a dismiss, and both take the notice away. Hidden on Home (style.css).
function paintTabsNotice() {
  const id = layoutList.spaceId;
  const want = Boolean(id) && id === layoutSpaceId() && layoutList.tabsBehind && !guestMode;
  if (!want) { removeBanner('tabs'); return; }
  const here = document.querySelector('.sdk-banner[data-page-banner="tabs"]');
  if (here && here.dataset.space === id) return;
  removeBanner('tabs');
  const banner = pageBanner({
    key: 'tabs', id: 'tabs-banner', kind: 'info', icon: 'table-columns',
    text: `This ${word('space')}'s tabs are from an older version of its template.`,
    actions: [
      { label: 'Reset tabs', id: 'tabs-banner-reset', onClick: () => resetTabsFromNotice(id) },
      { label: 'Keep mine', id: 'tabs-banner-keep', onClick: () => keepTabsFromNotice(id) },
    ],
  });
  banner.dataset.space = id;
  placeBanner(banner);
}
// After either button the notice is gone: the focus goes to the tab in view, never to nothing.
const afterTabsNotice = () => (layoutTabsEl.querySelector(':scope > [data-layout-tab][aria-current]') || layoutTabsEl.querySelector(':scope > [data-layout-tab]'))?.focus();
async function resetTabsFromNotice(id) {
  let answer = null;
  const yes = await confirmDialog({
    title: 'Reset tabs to the template?',
    message: resetTabsWords(word('space'), false),
    action: 'Reset tabs',
    run: async () => { answer = await api('POST', `/api/spaces/${encodeURIComponent(id)}/reset-tabs`, {}); },
  }).catch(() => false);
  if (!yes || !answer) return;
  await refreshLayouts();
  showNote(resetTabsDone(answer));
  afterTabsNotice();
}
async function keepTabsFromNotice(id) {
  try {
    await api('POST', `/api/spaces/${encodeURIComponent(id)}/keep-tabs`);
  } catch (err) {
    showNote(err.message || 'That did not work. Try again.');
    return;
  }
  await refreshLayouts();
  showNote('Your tabs are kept.');
  afterTabsNotice();
}
function renderLayouts() {
  renderLayoutTabs(); // the top bar's workspace tabs, from the same list
  paintTabsNotice();
  // The tab shown was deleted or turned off: the space's first visit (else its first tab) comes instead, written for nobody.
  // A guest has no tabs: what they were shown stays.
  if (currentLayoutTab && !guestMode && layoutList.spaceId && layoutList.spaceId === layoutSpaceId() && !layoutTabList().some((t) => t.layout === currentLayoutTab)) {
    const gone = currentLayoutTab;
    const to = fallbackTab(gone);
    if (to) pressLayoutTab(to, null, { remember: false });
    else showNoWorkspace();
    canvas.forgetWorkspace(gone);
  }
  paintNoWorkspace();
  canvas.refreshMenu(); // and the menu, while it is open
}

// The page's entries in a tab's one menu (host-menu.js's item shape), `id` the tab's workspace. canvas.js draws them in
// this order on the tab shown: Open for you, the lead (tabMenuLead: Bring everyone here, who is here), Arrange, then
// tabMenuItems after Arrange; on a tab not shown (openTabMenu) the lead and tabMenuItems alone.
// Bring everyone here: for those who may (the owner, the admin and the space's moderators), on a workspace shown for everyone
// (a module's or a shared one).
function bringItems(id) {
  if (!layoutList.spaceId || !mayBring() || !bringable(id)) return [];
  return [{ icon: 'people-arrows', label: 'Bring everyone here', hint: `Moves everyone to ${tabLabelOf(id)} in ${BRING_SECONDS} seconds`, onPick: () => bringEveryone(id) }];
}
// Who is where: everyone in the space under the tab they are on, this tab's people first.
function peopleItems(id) {
  const people = oneBar() ? livePeople() : [];
  if (!people.length) return [];
  const items = [];
  const groups = new Map();
  for (const p of people) {
    const at = p.layout || '';
    if (!groups.has(at)) groups.set(at, []);
    groups.get(at).push(p);
  }
  const order = [id, ...[...groups.keys()].filter((k) => k !== id && k), ''].filter((k, i, all) => groups.has(k) && all.indexOf(k) === i);
  items.push({ heading: `In this ${word('space')} (${people.length})` });
  for (const at of order) {
    items.push({ heading: at ? tabLabelOf(at) || 'Another tab' : 'Elsewhere' });
    for (const p of groups.get(at)) items.push({ label: p.you ? `${p.name} (you)` : p.name, icon: p.onCall ? 'video' : 'user', ...(p.onCall ? { tag: 'On the call' } : {}), onPick: () => {} });
  }
  return items;
}
// Bring everyone here first, then who is here.
function tabMenuLead(id) {
  const bring = bringItems(id);
  const people = peopleItems(id);
  return [...bring, ...(bring.length && people.length ? [{ divider: true }] : []), ...people];
}
// A workspace's own entries. On a shared one, for those who may share: Edit layout, Rename, Change icon, Delete (asked once, in
// the menu's own confirm row). On one this person added (decision 40): Edit layout, Rename and Delete. Nothing for anyone else.
function tabMenuItems(id) {
  const items = [];
  if (!layoutList.spaceId) return items;
  const shared = findShared(id);
  if (shared && layoutList.canShare && !guestMode) {
    items.push({ icon: 'table-columns', label: 'Edit layout', onPick: () => editLayout(id) });
    items.push({ icon: 'pen', label: 'Rename', onPick: () => startRename(id) });
    items.push({ icon: 'icons', label: 'Change icon', onPick: () => startChangeIcon(id) });
    items.push({ icon: 'trash', label: 'Delete', danger: true, onPick: () => openConfirmMenu(menuOpener(), {
      label: 'Delete', confirm: `Delete ${shared.name} for everyone?`, armed: true, fail: 'It could not be deleted.',
      onConfirm: () => deleteShared(id),
    }) });
    return items;
  }
  const own = findOwn(id);
  if (own && mayOwn()) {
    items.push({ icon: 'table-columns', label: 'Edit layout', onPick: () => editLayout(id) });
    items.push({ icon: 'pen', label: 'Rename', onPick: () => renameWorkspace(own.id) });
    items.push({ icon: 'trash', label: 'Delete', danger: true, onPick: () => openConfirmMenu(menuOpener(), {
      label: 'Delete', confirm: `Delete ${own.name}?`, armed: true, fail: 'It could not be deleted.',
      onConfirm: () => deleteWorkspace(own.id),
    }) });
  }
  return items;
}

// Delete a shared workspace, for everyone: DELETE .../layouts/:id. The server keeps the last one shown ("Keep at least one
// workspace on.", said in the menu's confirm row as its refusal). Shown now, another tab comes first.
async function deleteShared(layoutId) {
  const layout = findLayout(layoutId);
  const id = layoutSpaceId();
  if (!layout || !id) return;
  await layoutRequest('DELETE', layoutUrl(id, layoutId));
  layoutNote(`Deleted ${layout.name}.`);
  await refreshLayouts(); // the tab goes; if it was shown, renderLayouts shows the first visit instead
}

// The small sheet (a <dialog>) for New workspace and Rename (a workspace the person added, or a layout for everyone):
// Name, the server's refusal under it, and the action bar (action-bar.js): Save, off until the name changed, and Cancel.
// A click outside does nothing; Escape or Cancel closes it, asking "Discard changes?" when something was typed; Enter in
// the name saves. `onSave(name, sheet)` does the work and closes the sheet (sheet.close) or shows what went wrong
// (sheet.error). `what` is the word in its sentences ('workspace' or 'layout'). The keyboard goes back to the control it
// was opened from (menuOpener: the tab's caret, or the tabs' "...") when the sheet closes.
function openLayoutSheet({ title, name = '', what = 'layout', onSave }) {
  const doc = canvasDoc();
  const dlg = doc.createElement('dialog');
  dlg.className = 'layout-sheet';
  dlg.setAttribute('aria-label', title);
  dlg.innerHTML = `
    <form class="layout-form" novalidate>
      <div class="layout-form-body action-content">
      <h2 class="layout-sheet-title">${escapeHtml(title)}</h2>
      <label class="layout-field"><span class="layout-field-label">Name</span><input type="text" id="layout-name" autocomplete="off" spellcheck="false" maxlength="40"></label>
      <p class="layout-field-hint" id="layout-name-hint" hidden></p>
      <p class="layout-form-error" id="layout-form-error" role="alert" hidden></p>
      </div>
    </form>`;
  const form = dlg.querySelector('form');
  const input = dlg.querySelector('#layout-name');
  const errorEl = dlg.querySelector('#layout-form-error');
  input.value = name;
  const opener = menuOpener(); // the sheet was opened from a tab's menu or the tabs' "..."
  let failed = false; // the last save was refused (sheet.error)
  const bar = actionBar({
    submit: true,
    label: `Save the ${what}`,
    doc,
    ids: { save: 'layout-save', cancel: 'layout-cancel' },
    dirty: () => input.value.trim() !== name.trim(),
    onCancel: () => sheet.close(),
    onSave: async () => {
      const value = input.value.trim();
      if (!value) { sheet.error(`Give the ${what} a name.`); return false; }
      failed = false;
      await onSave(value, sheet);
      return !failed;
    },
  });
  form.appendChild(bar.el);
  const sheet = {
    close: () => { if (dlg.open) dlg.close(); },
    error: (text) => {
      failed = true;
      errorEl.hidden = false;
      errorEl.textContent = text;
      input.focus();
    },
  };
  // No click on the backdrop closes it. Escape is Cancel, and asks first when something was typed.
  bar.bindEscape(dlg);
  dlg.addEventListener('cancel', (event) => { event.preventDefault(); bar.requestCancel(); });
  form.addEventListener('input', () => bar.refresh());
  form.addEventListener('change', () => bar.refresh());
  dlg.addEventListener('close', () => {
    dlg.remove();
    if (opener && opener.isConnected && opener.getClientRects().length) opener.focus();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    bar.save();
  });
  doc.body.appendChild(dlg);
  dlg.showModal();
  input.focus();
  input.select();
  return sheet;
}
// New workspace (plan-workspaces.md, decisions 39, 44 and 49): a workspace of this person's own, named here, starting empty
// (no shape, nothing open). POST /api/spaces/:id/workspaces { name }, then its tab is shown and the shape picker opens for
// it, as Edit layout does (editLayout: openShapeSheet with { workspace, start }); Cancel there leaves it empty. The server
// keeps the limit (10 added in a space) and refuses a name the person already uses there; its sentence is shown under the name.
function openNewWorkspace() {
  const id = layoutSpaceId();
  if (!id || !mayOwn()) return;
  openLayoutSheet({
    title: 'New workspace',
    what: 'workspace',
    onSave: async (name, sheet) => {
      try {
        const { workspace } = await layoutRequest('POST', `/api/spaces/${encodeURIComponent(id)}/workspaces`, { name });
        sheet.close();
        await refreshLayouts();
        if (layoutSpaceId() === id && workspace) {
          pressLayoutTab(workspace.id);
          layoutNote(`Added ${workspace.name}.`);
          editLayout(workspace.id); // pick its shape now (decision 49)
        }
      } catch (err) {
        sheet.error(err.message);
      }
    },
  });
}
// New workspace for everyone (plan-shared-workspaces.md, decision 11 and question 19, the lean taken): a shared workspace, made
// the way New workspace makes one of your own. The name first, in its own sheet (a name another shared workspace here has is
// said there), then the layout picker's two steps, Pick a shape and Choose {modules} (openShapeSheet with the name), whose
// Save sends POST .../layouts { name, shared: true, shape, areas }. Only for those who may share (the owner, the admin and the
// space's moderators); the server keeps the limit (10) and says what it refuses.
function openNewSharedWorkspace() {
  const id = layoutSpaceId();
  if (!id || !layoutList.canShare || guestMode) return;
  openLayoutSheet({
    title: 'New workspace for everyone',
    what: 'workspace',
    onSave: async (name, sheet) => {
      const same = layoutList.shared.find((l) => String(l.name || '').toLowerCase() === name.toLowerCase());
      if (same) { sheet.error(`There is already a workspace called ${same.name} here.`); return; }
      sheet.close();
      if (layoutSpaceId() === id) openShapeSheet(null, { name });
    },
  });
}
// Rename a workspace the person added: PATCH .../workspaces/:id { name }. A layout for everyone: PUT .../layouts/:id
// { name }. The tab and the menu are drawn again.
function renameWorkspace(workspaceId) {
  const own = findOwn(workspaceId);
  if (!own) return;
  openLayoutSheet({
    title: 'Rename',
    name: own.name,
    what: 'workspace',
    onSave: async (name, sheet) => {
      if (name === own.name) { sheet.close(); return; }
      try {
        await layoutRequest('PATCH', `/api/spaces/${encodeURIComponent(layoutSpaceId())}/workspaces/${encodeURIComponent(workspaceId)}`, { name });
        sheet.close();
        await refreshLayouts();
      } catch (err) {
        sheet.error(err.message);
      }
    },
  });
}
// Delete a workspace the person added (asked once, in the menu's confirm row): DELETE .../workspaces/:id. Shown now, the
// Workspace is shown first, so its arrangement is the one written last; then the canvas forgets it and the tabs redraw.
async function deleteWorkspace(workspaceId) {
  const own = findOwn(workspaceId);
  const id = layoutSpaceId();
  if (!own || !id) return;
  if (currentLayoutTab === workspaceId) { const to = fallbackTab(workspaceId); if (to) pressLayoutTab(to); else showNoWorkspace(); }
  await layoutRequest('DELETE', `/api/spaces/${encodeURIComponent(id)}/workspaces/${encodeURIComponent(workspaceId)}`);
  canvas.forgetWorkspace(workspaceId);
  layoutNote(`Deleted ${own.name}.`);
  await refreshLayouts();
}
// Manage tabs (plan-workspaces.md, decision 43; public/manage-tabs.js): the owner's tabs, locked, and this person's own,
// to put in order or remove. Save removes first (DELETE .../workspaces/:id, as Delete in a tab's menu does), then sends
// the order of those kept (PUT .../workspaces/order) when it changed. The tabs are drawn again from the server's list.
function manageTabs() {
  const id = layoutSpaceId();
  if (!id || !mayOwn()) return;
  const owners = layoutTabList().filter((t) => t.kind !== 'own');
  const before = layoutList.own.map((w) => w.id);
  openManageTabs({
    doc: canvasDoc(),
    owners,
    own: layoutList.own,
    ownerWord: word('owner'),
    spaceWord: word('space'),
    canSetUp: layoutList.canSetDefault || layoutList.canShare,
    opener: menuOpener(),
    // After a failed Save, the list as the server has it now (onSave's finally has read it again).
    reload: async () => layoutList.own,
    // Remember the last tab I used, once the layouts answer carried it (not for a guest); acts at once, the page then reads it again.
    remember: layoutList.spaceId === id && layoutList.rememberShown ? layoutList.rememberLast : null,
    request: layoutRequest,
    spaceId: id,
    onRemembered: () => refreshLayouts(),
    onSave: async ({ order, removed }) => {
      try {
        for (const gone of removed) {
          if (currentLayoutTab === gone) { const to = fallbackTab(gone); if (to) pressLayoutTab(to); else showNoWorkspace(); }
          await layoutRequest('DELETE', `/api/spaces/${encodeURIComponent(id)}/workspaces/${encodeURIComponent(gone)}`);
          canvas.forgetWorkspace(gone);
        }
        const left = before.filter((w) => !removed.includes(w));
        if (order.some((w, i) => w !== left[i])) await layoutRequest('PUT', `/api/spaces/${encodeURIComponent(id)}/workspaces/order`, { ids: order });
      } finally {
        await refreshLayouts();
      }
      layoutNote(removed.length ? `Your tabs are saved. Removed ${removed.length === 1 ? 'one workspace' : `${removed.length} workspaces`}.` : 'Your tabs are in their new order.');
    },
  });
}
function startRename(layoutId) {
  const layout = findLayout(layoutId);
  if (!layout) return;
  openLayoutSheet({
    title: 'Rename',
    name: layout.name,
    what: 'workspace',
    onSave: async (name, sheet) => {
      if (name === layout.name) { sheet.close(); return; }
      try {
        await layoutRequest('PUT', layoutUrl(layoutSpaceId(), layoutId), { name });
        sheet.close();
        await refreshLayouts();
        savedForEveryone(layoutId, () => layoutRequest('PUT', layoutUrl(layoutSpaceId(), layoutId), { name: layout.name }));
      } catch (err) {
        sheet.error(err.message);
      }
    },
  });
}

// New workspace for everyone, and Edit layout on a shared workspace (plan-layout-picker.md, step 6; decisions 4, 5, 17 to 20;
// plan-shared-workspaces.md, decision 11): a <dialog> in the layout sheet's shell, wider, holding the workspace's Name and the
// layout picker (layout-picker.js, its own bar off), then the shared action bar: Save, off until the name or the layout
// changed, and Cancel (Escape and Cancel ask "Discard changes?" when something changed; a click outside does nothing). A new
// one was named first (openNewSharedWorkspace, `name`), so its sheet has no Name field and opens on Pick a shape. The
// picker's areas offer the modules on in this space (canvas.list(), never the chat or the call; Calendar and To-do kept out of
// a stacked area where they are part of the Calendar here, canvas.compositeParts()). Under each area whose module someone
// can't open, the maker's notice, from GET .../layouts's `cantOpen` (answered only to those who may share). Save sends
// { name, shared: true, shape, areas } (POST), or on Edit only what changed (PUT: the name, and the shape with its areas
// together). A refusal is filed where it belongs: the sentences about the shape and its areas under the shape, in the
// picker; the rest (the name, the limit of 10, a refused right) under the name. Every sentence is shown as text. A new one's
// tab is shown at once; an edited one is placed again, fresh, for the editor while it is shown (their own older arrangement of
// it is passed over by the server too). A module an area names that is off here, or that this person can't open, is named
// as the catalog names it (moduleNameHere), never offered. Save is off, and Escape asks nothing, until something is
// changed: the start is the record as the picker read it (a stored arrangement it had to move is that).
//
// Edit layout on a workspace this person added (plan-workspaces.md, decisions 40 and 45) is the same sheet (`workspace`: its
// id, the one shown): `start` is { record, moved } from workspaceStart(). Yours alone, so no maker's notice. It opens on the
// step 1 (Pick a shape) with the shape as it is on the canvas chosen, and a line when things were moved off any shape. Save asks first
// what moves and what closes (confirmLayoutChange), then sends its shape (PATCH .../workspaces/:id { name?, shape? }) and
// places it (canvas.loadLayout: the modules go into their areas, the rest close, and that is the workspace's arrangement
// from then on).
function openShapeSheet(layout = null, { workspace = null, start = null, name: newName = '' } = {}) {
  const id = layoutSpaceId();
  const own = workspace ? findOwn(workspace) : null;
  const personal = Boolean(own);
  if (!id || (personal ? !mayOwn() || !start : !layoutList.canShare)) return;
  const editing = !personal && isShapeLayout(layout) ? layout : null;
  if (!personal && !editing && !newName) return; // a new shared workspace is named first
  const backTo = personal || editing ? { label: 'Edit layout' } : null;
  const doc = canvasDoc();
  const title = personal ? `Edit layout: ${own.name}` : editing ? `Edit layout: ${editing.name}` : `New workspace for everyone: ${newName}`;
  const startName = personal ? own.name : editing ? editing.name : newName;
  const nameHidden = !personal && !editing;
  const dlg = doc.createElement('dialog');
  dlg.className = 'layout-sheet layout-shape-sheet';
  dlg.setAttribute('aria-labelledby', 'layout-shape-title');
  dlg.innerHTML = `
    <form class="layout-form" novalidate>
      <div class="layout-form-body action-content">
      <h2 class="layout-sheet-title" id="layout-shape-title"></h2>
      <p class="layout-field-hint" id="layout-shape-lead"></p>
      <label class="layout-field"><span class="layout-field-label">Name</span><input type="text" id="layout-shape-name" autocomplete="off" spellcheck="false" maxlength="40" aria-describedby="layout-shape-error"></label>
      <p class="layout-form-error" id="layout-shape-error" role="alert" hidden></p>
      <div class="layout-shape-picker" id="layout-shape-picker"></div>
      </div>
    </form>`;
  const form = dlg.querySelector('form');
  const input = dlg.querySelector('#layout-shape-name');
  const errorEl = dlg.querySelector('#layout-shape-error');
  dlg.querySelector('#layout-shape-title').textContent = title;
  dlg.querySelector('#layout-shape-lead').textContent = personal
    ? `Yours alone. Saving puts each ${word('module')} into its area; drag them by their title bars afterwards as you like.`
    : `Everyone in this ${word('space')} has it as a tab. Each person can still arrange it for themselves.`;
  // A new shared workspace was named first: the sheet holds the two steps alone.
  if (nameHidden) dlg.querySelector('.layout-field').hidden = true;
  input.value = startName;
  const modules = canvas.list()
    .filter((m) => m && !COLUMN_IDS.includes(m.id) && m.canvas)
    .map((m) => ({ id: m.id, name: m.name, icon: m.icon, ...(canvas.colorOf(m.id) ? { tint: canvas.colorOf(m.id) } : {}) }));
  // What an area names that is not offered here (off in the space, or not for this person): drawn by its name, never offered.
  const others = (editing ? editing.areas : personal && start.record ? start.record.areas : [])
    .filter((a) => typeof a === 'string' && !modules.some((m) => m.id === a))
    .map((a) => ({ id: a, name: moduleNameHere(a), icon: 'puzzle-piece' }));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  let bar = null;
  const picker = createLayoutPicker({
    doc,
    record: editing ? { shape: editing.shape, areas: editing.areas.slice() } : personal && start.record ? { shape: start.record.shape, areas: start.record.areas.slice() } : null,
    modules,
    others,
    parts: canvas.compositeParts(),
    cantOpen: personal ? null : layoutList.cantOpen,
    bar: false,
    step: 1, // the editor always opens on Pick a shape, the current shape chosen
    label: 'Layout',
    onChange: () => bar?.refresh(),
  });
  dlg.querySelector('#layout-shape-picker').appendChild(picker.el);
  const startRecord = picker.value(); // after the picker's read (carryAreas), so an unchanged sheet is not dirty
  // Moved off any shape: a line saying Save places the shape again (so Save is on as it opens).
  if (personal && start.moved) {
    const said = doc.createElement('p');
    said.className = 'layout-field-hint';
    said.id = 'layout-shape-moved';
    said.textContent = "You've moved things since this layout was placed. Saving places it again.";
    dlg.querySelector('#layout-shape-lead').after(said);
  }
  // Where the keyboard goes back to: Edit's row (its "..."), else New layout for everyone.
  let savedNow = false;
  // Scrolling the sheet closes an open area menu (the sheet's body scrolls here, not the picker's).
  dlg.querySelector('.layout-form-body').addEventListener('scroll', () => closeHostMenu(), { passive: true });
  const showError = (text) => { errorEl.textContent = text; errorEl.hidden = !text; };
  // The server's refusal, each sentence under its part: shape and areas in the picker (under the shape), the rest here.
  function fileRefusal(err) {
    const problems = err.problems && err.problems.length ? err.problems : [err.message || 'It was not saved.'];
    const parts = err.problems && err.problems.length ? err.parts : [null];
    const inPicker = problems.filter((_, i) => parts[i] === 'shape' || parts[i] === 'areas');
    const here = problems.filter((_, i) => parts[i] !== 'shape' && parts[i] !== 'areas');
    picker.refuse(inPicker.join(' '));
    showError(here.join(' '));
    if (here.length) { input.focus(); return; }
    // A refusal about the shape or its areas: the keyboard goes to it (read out as it is focused), never left on the page.
    const said = picker.el.querySelector('.layout-picker-error');
    if (said && !said.hidden) { said.tabIndex = -1; said.focus(); }
  }
  bar = actionBar({
    submit: true,
    label: 'Save the layout',
    doc,
    ids: { save: 'layout-shape-save', cancel: 'layout-shape-cancel' },
    dirty: () => input.value.trim() !== startName.trim() || !same(picker.value(), startRecord) || Boolean(personal && start.moved && picker.value()),
    onCancel: () => { if (dlg.open) dlg.close(); },
    onSave: async () => {
      const name = input.value.trim();
      const record = picker.value();
      showError('');
      picker.refuse('');
      if (personal) return saveWorkspaceLayout({ workspace, own, name, record, start, startRecord, dlg, showError, input, picker, fileRefusal, done: () => { savedNow = true; } });
      if (!name) { showError('Give the workspace a name.'); input.focus(); return false; }
      if (!record) { picker.refuse('Pick a shape first.'); return false; }
      const body = editing
        ? { ...(name !== editing.name ? { name } : {}), ...(!same(record, startRecord) ? { shape: record.shape, areas: record.areas } : {}) }
        : { name, shared: true, shape: record.shape, areas: record.areas };
      if (editing && !Object.keys(body).length) { dlg.close(); return true; }
      const was = editing ? { name: editing.name, shape: editing.shape, areas: editing.areas.slice() } : null; // for Undo
      let saved;
      try {
        ({ layout: saved } = await layoutRequest(editing ? 'PUT' : 'POST', layoutUrl(id, editing ? editing.id : ''), body));
      } catch (err) {
        fileRefusal(err);
        return false;
      }
      savedNow = true;
      dlg.close();
      layoutNote(editing ? `Saved ${saved.name} for everyone.` : `Added ${saved.name} for everyone.`);
      if (editing) savedForEveryone(editing.id, () => layoutRequest('PUT', layoutUrl(id, editing.id), { ...(body.name !== undefined ? { name: was.name } : {}), ...(body.shape !== undefined ? { shape: was.shape, areas: was.areas } : {}) }), { fresh: body.shape !== undefined });
      else savedForEveryone(saved.id, () => layoutRequest('DELETE', layoutUrl(id, saved.id)), { said: 'Taken away for everyone.' });
      await refreshLayouts();
      if (layoutSpaceId() !== id) return true;
      if (!editing) pressLayoutTab(saved.id);
      else if (currentLayoutTab === saved.id) pressLayoutTab(saved.id, null, { remember: false, fresh: true });
      // The keyboard on the tab's caret once the list is drawn again (the menu stays shut, so the new arrangement is in view).
      setTimeout(() => { const caret = tabMenuButton(currentLayoutTab); (caret && caret.isConnected && caret.getClientRects().length ? caret : tabButton(currentLayoutTab))?.focus(); }, 0);
      return true;
    },
  });
  form.appendChild(bar.el);
  bar.bindEscape(dlg);
  dlg.addEventListener('cancel', (event) => { event.preventDefault(); bar.requestCancel(); });
  input.addEventListener('input', () => { showError(''); bar.refresh(); });
  dlg.addEventListener('close', () => {
    picker.destroy();
    dlg.remove();
    if (!savedNow && backTo) backToLayouts(backTo); // a save puts it back once the list is drawn again (above)
    else if (!savedNow && tabMenuOpener === spaceNav.addButton && tabMenuOpener.getClientRects().length) tabMenuOpener.focus(); // a new one was asked for from the plus's menu
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    bar.save();
  });
  doc.body.appendChild(dlg);
  dlg.showModal();
  bar.refresh();
  if (nameHidden) (picker.el.querySelector('.layout-picker-shape[tabindex="0"]') || picker.el.querySelector('.layout-picker-area, button'))?.focus();
  else input.focus();
  if (editing) input.select();
}

// --- Edit layout (plan-workspaces.md, decisions 40, 42 and 45) ---------------------------------------------------------
const asModuleId = (x) => (typeof x === 'string' && x.startsWith('dest:') ? x.slice(5) : x); // a composite reads as its main
// Where Edit layout starts for workspace `ws`, which is shown: { record, moved }. The canvas's columns (canvas.arrangedNow)
// are read against the workspace's own shape, then every other shape: the
// first whose columns and stacks are the canvas's gives the record, each area holding what is there now (an empty area's
// placeholder is empty). Nothing open: that shape, its areas empty. Anything floating, or columns no shape has: `moved`,
// and the record is the workspace's shape (else the first with room) carrying what is open, in column order.
function workspaceStart(ws) {
  const own = findOwn(ws);
  const kept = own ? own.shape : null;
  const base = kept && shapeById(kept.shape) ? kept : null;
  const now = canvas.arrangedNow();
  const cols = now.columns.map((c) => c.map(asModuleId));
  const fits = (def) => { const sc = shapeColumns(def); return sc.length === cols.length && sc.every((c, i) => c.length === cols[i].length); };
  const open = [...cols.flat().filter(Boolean), ...now.loose.map(asModuleId)];
  if (!cols.length && !open.length) return { record: base ? { shape: base.shape, areas: base.areas.map(() => null) } : null, moved: false, open };
  if (!now.loose.length) {
    const def = [base ? shapeById(base.shape) : null, ...SHAPES].find((d) => d && fits(d));
    if (def) {
      const areas = Array.from({ length: def.areas }, () => null);
      shapeColumns(def).forEach((c, i) => c.forEach((a, j) => { areas[a - 1] = cols[i][j]; }));
      return { record: { shape: def.id, areas }, moved: false, open };
    }
  }
  const def = base ? shapeById(base.shape) : SHAPES.find((d) => d.areas >= open.length) || SHAPES[SHAPES.length - 1];
  return { record: { shape: def.id, areas: open.slice() }, moved: true, open };
}
// Edit layout from a tab's menu: its workspace is shown first. On a shared workspace (for those who may share) the picker
// edits it for everyone; on one this person added, their own arrangement is the one read and replaced.
function editLayout(ws) {
  if (!mayEditLayout(ws)) return;
  if (currentLayoutTab !== ws) pressLayoutTab(ws);
  if (findShared(ws)) { openShapeSheet(findLayout(ws)); return; }
  openShapeSheet(null, { workspace: ws, start: workspaceStart(ws) });
}
// What placing `record` does to what is open now, in words for the question before it (decision 45): each module that
// closes (no area in the layout), goes into an area of a new shape, moves to another area, goes back into its area
// (after it was moved off the shape) or opens. [[icon, line]], those that close first.
function layoutChangeLines(record, start, startRecord) {
  const lines = { closes: [], moves: [], opens: [] };
  const was = (id) => (start.moved || !startRecord ? -1 : startRecord.areas.indexOf(id));
  for (const id of start.open) if (!record.areas.includes(id)) lines.closes.push(['xmark', `${moduleNameHere(id)} closes. It has no area in this layout.`]);
  record.areas.forEach((id, i) => {
    if (!id) return;
    const name = moduleNameHere(id);
    if (!start.open.includes(id)) lines.opens.push(['plus', `${name} opens in area ${i + 1}.`]);
    else if (start.moved) lines.moves.push(['arrow-right', `${name} goes back into area ${i + 1}.`]);
    else if (!startRecord || record.shape !== startRecord.shape) lines.moves.push(['arrow-right', `${name} goes into area ${i + 1} of the new shape.`]);
    else if (was(id) !== i) lines.moves.push(['arrow-right', `${name} moves to area ${i + 1}.`]);
  });
  return lines;
}
// The question before Save places the layout: only when something open moves or closes. Answers whether to go on.
async function confirmLayoutChange(record, start, startRecord) {
  const lines = layoutChangeLines(record, start, startRecord);
  if (!lines.closes.length && !lines.moves.length) return true;
  return confirmDialog({
    title: 'Place this layout?',
    message: start.moved ? `Your ${word('module', { many: true })} leave where you moved them and go into the areas.` : `Your ${word('module', { many: true })} go into the areas of this layout.`,
    list: [...lines.closes, ...lines.moves, ...lines.opens],
    action: 'Place it',
    kind: lines.closes.length ? 'destructive' : 'plain',
  }, canvasDoc()).catch(() => false);
}
// Save in Edit layout: ask first, send the shape (and a new name) of one the person added, then place it. False keeps the
// sheet open (asked and declined, or refused: the refusal filed as for a layout for everyone).
async function saveWorkspaceLayout({ workspace, own, name, record, start, startRecord, dlg, showError, input, picker, fileRefusal, done }) {
  const id = layoutSpaceId();
  if (!name) { showError('Give the workspace a name.'); input.focus(); return false; }
  if (!record) { picker.refuse('Pick a shape first.'); return false; }
  if (!await confirmLayoutChange(record, start, startRecord)) return false;
  const sameShape = JSON.stringify(own.shape) === JSON.stringify(record);
  const body = { ...(name !== own.name ? { name } : {}), ...(!sameShape ? { shape: record } : {}) };
  if (Object.keys(body).length) {
    try {
      await layoutRequest('PATCH', `/api/spaces/${encodeURIComponent(id)}/workspaces/${encodeURIComponent(workspace)}`, body);
    } catch (err) {
      if (/shape|area|column/i.test(err.message || '')) picker.refuse(err.message); else fileRefusal(err);
      return false;
    }
  }
  done();
  dlg.close();
  if (layoutSpaceId() !== id) return true;
  if (currentLayoutTab !== workspace) pressLayoutTab(workspace);
  canvas.loadLayout(record);
  await refreshLayouts();
  // The keyboard back on the tab's caret (the menu stays shut, so the new arrangement is in view).
  setTimeout(() => { const caret = tabMenuButton(currentLayoutTab); if (caret && caret.isConnected && caret.getClientRects().length) caret.focus(); }, 0);
  return true;
}
// The keyboard back in the tab menu after the shape sheet: the menu closed as its entry opened the sheet, so it opens again
// under the shown tab's caret, and the keyboard goes to the row the sheet was opened from, found by its words since the
// list is drawn anew (`more`: a layout's "..." by the layout's name; `label`: an entry), else the menu's first entry, else
// the caret. Not when the tab shown now has no menu (the new layout's tab was pressed): its tab takes the keyboard.
function backToLayouts({ more = '', label = '' } = {}) {
  const shown = (b) => Boolean(b) && b.isConnected && b.getClientRects().length > 0;
  const caret = hasMenu(currentLayoutTab) ? tabMenuButton(currentLayoutTab) : null;
  if (!shown(caret)) { tabButton(currentLayoutTab)?.focus(); return; }
  const button = caret;
  if (!canvas.menuOpen()) openTabMenu(currentLayoutTab);
  const box = button.ownerDocument.querySelector('.host-menu:not(.host-menu-inline)');
  const rows = box ? [...box.querySelectorAll('.host-menu-item, .host-menu-more')].filter(shown) : [];
  const words = (b) => (b.querySelector('.host-menu-label')?.textContent || '').trim();
  const target = (more && rows.find((b) => b.classList.contains('host-menu-more') && b.getAttribute('aria-label') === `More for ${more}`))
    || (label && rows.find((b) => b.classList.contains('host-menu-item') && words(b) === label))
    || rows.find((b) => b.classList.contains('host-menu-item') && !b.disabled)
    || null;
  (target || button).focus();
}

// Change icon (plan-layout-views.md, decision 4, "Icons" and step 4): a small sheet like the layout sheet, on the shared
// action bar (Save off until another icon is picked; Cancel and Escape ask when one was; a click outside does nothing),
// with the shared icon picker (icon-picker.js): a search over a grid of the icons a layout may wear (layoutIconChoices: the
// defaults, the environment's icon list, the current one), the current one marked; one stop for Tab, the arrows move and pick. `defaultIcon` (a system layout's): a
// "Reset to default" button that picks it. `onSave(icon, sheet)` does the work and closes the sheet or shows why not.
function openIconSheet({ title, current = '', defaultIcon = '', onSave }) {
  const doc = canvasDoc();
  const choices = layoutIconChoices({ icons: getIcons(), system: layoutList.system, current });
  let chosen = current;
  const dlg = doc.createElement('dialog');
  dlg.className = 'layout-sheet layout-icon-sheet';
  dlg.setAttribute('aria-label', title);
  dlg.innerHTML = `
    <form class="layout-form" novalidate>
      <div class="layout-form-body action-content">
      <h2 class="layout-sheet-title">${escapeHtml(title)}</h2>
      <div class="layout-icon-picker" id="layout-icon-picker"></div>
      ${defaultIcon ? '<button type="button" class="btn btn-small layout-icon-reset" id="layout-icon-reset">Reset to default</button>' : ''}
      <p class="layout-form-error" id="layout-form-error" role="alert" hidden></p>
      </div>
    </form>`;
  const form = dlg.querySelector('form');
  const errorEl = dlg.querySelector('#layout-form-error');
  // The grid is the shared icon picker (icon-picker.js): a search, a radio group with one Tab stop, the arrows move and pick.
  const picker = iconPicker(dlg.querySelector('#layout-icon-picker'), {
    icons: choices,
    value: chosen,
    label: 'Icon',
    search: true,
    onPick: (e) => { chosen = e.id; bar.refresh(); },
  });
  dlg.querySelector('#layout-icon-reset')?.addEventListener('click', () => {
    if (picker.search && picker.search.value) { picker.search.value = ''; picker.search.dispatchEvent(new Event('input')); }
    chosen = defaultIcon;
    picker.set(defaultIcon);
    picker.focus();
    bar.refresh();
  });
  const opener = menuOpener(); // the sheet was opened from a tab's menu
  let failed = false;
  const bar = actionBar({
    submit: true,
    label: 'Save the icon',
    doc,
    ids: { save: 'layout-icon-save', cancel: 'layout-icon-cancel' },
    dirty: () => chosen !== current,
    onCancel: () => sheet.close(),
    onSave: async () => {
      failed = false;
      await onSave(chosen, sheet);
      return !failed;
    },
  });
  form.appendChild(bar.el);
  const sheet = {
    close: () => { if (dlg.open) dlg.close(); },
    error: (text) => {
      failed = true;
      errorEl.hidden = false;
      errorEl.textContent = text;
    },
  };
  // No click on the backdrop closes it. Escape is Cancel, and asks first when another icon was picked.
  bar.bindEscape(dlg);
  dlg.addEventListener('cancel', (event) => { event.preventDefault(); bar.requestCancel(); });
  dlg.addEventListener('close', () => {
    dlg.remove();
    if (opener && opener.isConnected && opener.getClientRects().length) opener.focus();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    bar.save();
  });
  bar.refresh();
  doc.body.appendChild(dlg);
  dlg.showModal();
  picker.focus();
  return sheet;
}
// Change icon on a layout for everyone's row: PUT .../layouts/:id { icon }. Then the list again: the tab and the menu row
// wear the new icon.
function startChangeIcon(layoutId) {
  const layout = findLayout(layoutId);
  if (!layout) return;
  const current = /^[a-z0-9-]{1,40}$/.test(layout.icon || '') ? layout.icon : 'object-group';
  openIconSheet({
    title: `Change icon: ${layout.name}`,
    current,
    defaultIcon: '',
    onSave: async (icon, sheet) => {
      if (icon === current) { sheet.close(); return; }
      try {
        await layoutRequest('PUT', layoutUrl(layoutSpaceId(), layoutId), { icon });
        sheet.close();
        layoutNote(`${layout.name} has a new icon.`);
        await refreshLayouts();
        savedForEveryone(layoutId, () => layoutRequest('PUT', layoutUrl(layoutSpaceId(), layoutId), { icon: current }));
      } catch (err) {
        sheet.error(err.message);
      }
    },
  });
}

// --- the workspaces (plan-layout-views.md, steps 2 and 3; plan-shared-workspaces.md, step 3; plan-left-nav-layout.md, step 4) --
// Every view is a workspace: in the left nav, right under the space switcher, one row per workspace (layoutTabs() in
// primary-nav.js): the bar (the shared and module workspaces shown for everyone, in the owner's order), then the
// workspaces this person added (plan-workspaces.md, decision 39), in their order. Each wears the nav's link look, its icon
// and its name, `aria-current="page"` and the chosen fill on the one shown; each is a button of its own, reached by Tab in
// order, shown by Enter or Space. A press shows its workspace as this person left it (canvas.showWorkspace: each remembers
// this person's own arrangement of it), else as it starts (startOf: a shared one's shape, a module's composite or module
// docked). A row with something to offer wears one "..." (.layout-tab-menu, shown while the pointer or the keyboard is on the row) that opens its one menu (openTabMenu: the
// lead, Open for you, Arrange, the workspace's own entries); right-click, the menu key or a long press on the row opens it
// too. New workspace is the plus in the nav's foot (openNewWorkspaceMenu), not a row. The list scrolls inside the nav; nothing folds into a "...". No workspaces for a guest (decision
// 14), in an aside, while home is shown, or on a phone (640px and below: the tab bar holds the modules of the workspace
// shown as module tabs). A load that leaves something out says so under the row for 6 seconds (#layout-favorites-note,
// seen) and to #layout-announce (heard, layoutNote).
const layoutTabsEl = document.createElement('div');
layoutTabsEl.id = 'layout-tabs';
layoutTabsEl.className = 'layout-tabs';
layoutTabsEl.setAttribute('role', 'group');
layoutTabsEl.setAttribute('aria-label', 'Workspaces');
const favoritesNote = document.createElement('p');
favoritesNote.id = 'layout-favorites-note';
favoritesNote.className = 'layout-favorites-note';
favoritesNote.setAttribute('aria-hidden', 'true'); // heard through #layout-announce, once
favoritesNote.hidden = true;
layoutTabsEl.append(favoritesNote);
spaceNav.hold({ workspaces: layoutTabsEl }); // the nav's list at every width (the nav itself is not drawn on a phone or Home)
let favoritesNoteTimer = 0;
let favoritesNoteAt = null; // the tab the note hangs under
function showFavoritesNote(text) {
  clearTimeout(favoritesNoteTimer);
  favoritesNote.textContent = text;
  favoritesNote.hidden = !text;
  if (!text) return;
  // Fixed under the row pressed (the nav's list clips what hangs out of it), inside the window.
  const at = (favoritesNoteAt && favoritesNoteAt.isConnected && favoritesNoteAt.getClientRects().length ? favoritesNoteAt : layoutTabsEl).getBoundingClientRect();
  const view = favoritesNote.ownerDocument.defaultView || window;
  favoritesNote.style.top = `${Math.round(at.bottom + 6)}px`;
  favoritesNote.style.left = `${Math.round(Math.max(8, Math.min(at.left, view.innerWidth - favoritesNote.offsetWidth - 8)))}px`;
  favoritesNoteTimer = setTimeout(() => showFavoritesNote(''), 6000);
}
// A workspace a person lands on or picks is what a phone shows (it starts on the chat): the Conference its call (plan-workspaces.md,
// step 7), any other its module. Wider, everything shows already.
function showPicked(id) {
  if (id !== 'conference') canvas.showWork();
  else if (phoneWidth()) canvas.showBuiltin('conference');
}
// The layout shown now: the canvas's tab.
const shownLayoutTab = () => currentLayoutTab;
// The workspace a visit opens on (plan-shared-workspaces.md, decisions 5, 13, 14 and 20; opens-with.js firstVisitLayout): this
// person's last one while it can still be shown, else the space's first visit as the server resolved it for them (the
// default while it is in the bar, else the first in the bar; for a guest the shared workspace they get), else the first tab, else none. Read
// from the list, so only once it is this space's.
function firstTabFor() {
  if (!layoutList.spaceId || layoutList.spaceId !== layoutSpaceId()) return null;
  const guest = guestMode || Boolean(guestToken) || me?.role === 'guest';
  const id = firstVisitLayout({ firstVisit: layoutList.firstVisit, guest, last: restorableLast() });
  // None set ("None" in Set up): the first tab, for a guest the first shared workspace in the bar.
  if (guest) return id && findLayout(id) ? id : layoutList.bar.find((b) => findLayout(b)) || null;
  if (!id) return fallbackTab();
  return layoutTabList().some((t) => t.layout === id) ? id : fallbackTab();
}
// No workspace to show (none in the bar for this person, or the last one gone): the canvas empties, and #canvas-empty says
// so (paintNoWorkspace).
function showNoWorkspace() {
  currentLayoutTab = null;
  syncConferenceView();
  canvas.showWorkspace(null);
  renderLayoutTabs();
  paintNoWorkspace();
  sayWhere();
}
// The canvas's empty note (plan-shared-workspaces.md, the at-least-one rule's lean): with no workspace in a space, "Nothing is
// set up here yet." and, for those who may set it up, a button to Set up's Layout tab; else the usual "Nothing is open" line.
const canvasEmptyOpen = document.querySelector('#canvas-empty [data-fill]');
const canvasEmptyNone = document.getElementById('canvas-empty-none');
const canvasEmptyLocked = document.getElementById('canvas-empty-locked');
const canvasEmptySetup = document.getElementById('canvas-empty-setup');
function paintNoWorkspace() {
  const none = !currentLayoutTab && Boolean(layoutSpaceId()) && entered && layoutList.spaceId === layoutSpaceId();
  const lockedHere = !none && Boolean(currentLayoutTab) && isLockedTab(currentLayoutTab);
  if (canvasEmptyOpen) canvasEmptyOpen.hidden = none || lockedHere;
  if (canvasEmptyLocked) canvasEmptyLocked.hidden = !lockedHere;
  if (canvasEmptyNone) canvasEmptyNone.hidden = !none;
  if (canvasEmptySetup) canvasEmptySetup.hidden = !none || !canSetUp();
}
canvasEmptySetup?.addEventListener('click', () => { if (currentSpace && canSetUp()) enterSetup({ tab: '#layout' }); });
// The layout this person last used in this space (workspaces step 6), when it can still be shown now: the server only
// answers one that exists and is not hidden by the owner; here also one this person has not turned off for themselves.
// A guest and an Aside have none (a guest opens the first tab). Else null, quietly: the first tab in the bar opens.
function restorableLast() {
  const id = layoutList.spaceId && layoutList.spaceId === layoutSpaceId() ? layoutList.last : null;
  if (!id || guestToken || guestMode || !mayOwn()) return null;
  return layoutTabList().some((t) => t.layout === id) ? id : null;
}
// A change of layout by the person is written for them (PUT .../last-layout), so the next visit, in any browser, opens
// it, only while their Remember the last tab I used is on (the server answers 409 while it is off). Never for a guest, and
// never for a restore. A refusal is dropped quietly: the layout is shown all the same.
function rememberLayout(id) {
  const space = layoutSpaceId();
  if (!space || guestToken || guestMode || !mayOwn() || layoutList.spaceId !== space || !layoutList.rememberLast || (layoutList.last === id && !layoutList.lastDashboard)) return;
  const before = { last: layoutList.last, lastDashboard: layoutList.lastDashboard };
  Object.assign(layoutList, { last: id, lastDashboard: false });
  layoutRequest('PUT', `/api/spaces/${encodeURIComponent(space)}/last-layout`, { layout: id }).catch(() => {
    if (layoutList.last === id) Object.assign(layoutList, before);
  });
}
// The Dashboard chosen by the person (its row, the project's card) is their last place, under the same rules; their last workspace
// stays beside it for Continue. Landing on it by itself is never written.
function rememberDashboard() {
  const space = layoutSpaceId();
  if (!space || guestToken || guestMode || !mayOwn() || layoutList.spaceId !== space || !layoutList.rememberLast || layoutList.lastDashboard) return;
  layoutList.lastDashboard = true;
  layoutRequest('PUT', `/api/spaces/${encodeURIComponent(space)}/last-layout`, { dashboard: true }).catch(() => { layoutList.lastDashboard = false; });
}
// Where this entry lands (opens-with.js entryPlace): the Dashboard, a workspace's id, or null for the first tab as before (a guest, an
// aside, a link to a module). `link`: what the link that brought the person here names, 'module', 'dashboard' or ''.
function landingFor(link) {
  const here = layoutList.spaceId && layoutList.spaceId === layoutSpaceId();
  return entryPlace({
    link,
    dashboard: dashFor(),
    last: restorableLast(),
    lastDashboard: here && layoutList.rememberLast && layoutList.lastDashboard,
    opensOn: here ? layoutList.firstVisit?.opensOn : null,
    tabs: here ? layoutTabList().map((t) => t.layout) : [],
  });
}
function layoutTabList() {
  const here = layoutList.spaceId === layoutSpaceId();
  return layoutTabs({
    bar: here ? layoutList.bar : [],
    system: here ? layoutList.system : [],
    shared: here ? layoutList.shared : [],
    own: mayOwn() && here ? layoutList.own : [],
    current: shownLayoutTab(),
    guest: Boolean(guestToken) || me?.role === 'guest',
    aside: inAside(),
    space: layoutSpaceId() || '',
  });
}
// A guest has no workspaces (plan-shared-workspaces.md, decision 14), nor an aside, nor a phone: the left nav is not drawn
// there (spaceNavShown, below).
let layoutTabsDrawn = ''; // what the tabs show now, so an unchanged list keeps its buttons (and the keyboard on one)
function renderLayoutTabs() {
  const list = layoutTabList();
  const dash = dashFor();
  const key = JSON.stringify([list.map((t) => [t.id, t.icon, t.label, t.pinned === true, hasMenu(t.layout)]), mayBring(), dash]);
  if (key !== layoutTabsDrawn) {
    layoutTabsDrawn = key;
    const doc = layoutTabsEl.ownerDocument;
    const had = doc.activeElement?.closest?.('[data-layout-tab]');
    const hadId = had && layoutTabsEl.contains(had) ? had.dataset.layoutTab : null;
    const buttons = list.map((t) => {
      const b = doc.createElement('button');
      b.type = 'button';
      b.id = t.id;
      b.className = 'core-link layout-tab';
      b.dataset.layoutTab = t.layout;
      b.title = t.label;
      b.setAttribute('aria-label', t.label);
      // A pinned tab draws no mark (its title and name say so): the owner keeps it in the bar, so it has no way to hide it.
      if (t.pinned) { b.title = `${t.label}. Kept in the bar by the ${word('owner')}.`; b.setAttribute('aria-label', `${t.label}, kept in the bar by the ${word('owner')}`); }
      b.innerHTML = `<i class="fa-solid fa-${escapeHtml(t.icon)} fa-fw" aria-hidden="true"></i><span class="core-label">${escapeHtml(t.label)}</span>`;
      const side = tabSide(doc, t); // who is on it (its press opens the tab's menu too)
      if (!hasMenu(t.layout)) return [b, side];
      // A shared workspace's or one added's menu (plan-workspaces.md, decision 40): a "..." of its own, after the faces.
      const caret = doc.createElement('button');
      caret.type = 'button';
      caret.className = 'layout-tab-menu';
      caret.dataset.tabMenu = t.layout;
      caret.dataset.tip = `${t.label} menu`;
      caret.setAttribute('aria-label', `${t.label} menu`);
      caret.setAttribute('aria-haspopup', 'menu');
      caret.setAttribute('aria-expanded', 'false');
      caret.innerHTML = menuMoreHtml(); // the left nav's "..." (space-card.js), as the project's card's: this opens a menu
      return [b, side, caret];
    }).flat();
    const hadDash = doc.activeElement?.closest?.('[data-dashboard]') && layoutTabsEl.contains(doc.activeElement);
    layoutTabsEl.replaceChildren(...(dash ? [dashboardRow(doc), tabSide(doc, { layout: DASHBOARD })] : []), ...buttons, favoritesNote);
    if (hadDash) layoutTabsEl.querySelector('[data-dashboard]')?.focus();
    else if (hadId) (layoutTabsEl.querySelector(`[data-layout-tab="${CSS.escape(hadId)}"]`) || layoutTabsEl.querySelector('[data-layout-tab]'))?.focus();
  }
  layoutTabsEl.hidden = !list.length && !dash;
  paintTabSides({ draw: false });
  markLayoutTabs();
  syncSpaceNav(); // the rows changed: New workspace, the nav's name
}
function markLayoutTabs() {
  const shown = dashShown ? null : shownLayoutTab();
  for (const b of layoutTabsEl.querySelectorAll(':scope > [data-layout-tab]')) {
    if (b.dataset.layoutTab === shown) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  const dash = layoutTabsEl.querySelector(':scope > [data-dashboard]');
  if (dash) { if (dashShown) dash.setAttribute('aria-current', 'page'); else dash.removeAttribute('aria-current'); }
  // The workspace on the canvas, shown or waiting behind the Dashboard (Continue's), said on the canvas for the checks and styles.
  const canvasEl = $('canvas');
  if (canvasEl) canvasEl.dataset.workspace = currentLayoutTab || '';
}
// ---- The Dashboard (plan-project-dashboard.md, step 5, "The page in a project and the landing") ----
// Entering a project lands on its Dashboard (decision 2) in the canvas's place, unless the project opens on a workspace or the person
// goes back to their own last place (landingFor); the call column and the chat stay. A link to a module or an object (openInSpace)
// skips it (decision 5). Its row is the first in the project's workspace list (dashboardRow), with the
// fixed word "Dashboard" (decision 10): not a workspace, so it cannot be hidden, moved or deleted. public/space-dashboard.js reads
// and draws it. For a member, a moderator, an owner and the admin; never a guest, an agent or in an aside (plan, "Who sees what").
function dashFor() {
  return Boolean(entered && currentSpace && !currentSpace.isAside && mayOwn() && !guestMode && !['agent', 'setup'].includes(me?.role));
}
const spaceDash = createSpaceDashboard({
  box: $('space-dashboard'),
  space: () => ({ id: currentSpace?.id || '', name: spaceName, tone: currentSpace?.tone || '', icon: currentSpace?.icon || '', spaceWord: word('space', { cap: true }) }),
  onOpen: (target, event) => openFromDashboard(target, event),
  workspaceName: (id) => layoutTabList().find((t) => t.layout === id)?.label || '',
  iconClasses,
  portraitUrl: spacePortraitUrl,
  profileUrl: (key) => imgUrl(key, 'profile'),
  join: (spaceId, fn) => joinStream(spaceId, null, fn), // the modules' stream says a change was made here: the Dashboard reads again (step 7)
  others: () => (livePeopleList.length && liveSpaceId === currentSpace?.id ? livePeopleList.filter((p) => p.key !== liveYou()) : null), // the head's who is here follows the live stream
  doors: (id) => (spaceRows && spaceRows.get(id) && Array.isArray(spaceRows.get(id).doors) ? spaceRows.get(id).doors : []),
});
function dashboardRow(doc) {
  const b = doc.createElement('button');
  b.type = 'button';
  b.id = 'space-dashboard-row';
  b.className = 'core-link layout-tab layout-tab-dashboard';
  b.dataset.dashboard = '';
  b.title = 'Dashboard';
  b.setAttribute('aria-label', 'Dashboard');
  b.innerHTML = '<i class="fa-solid fa-gauge-high fa-fw" aria-hidden="true"></i><span class="core-label">Dashboard</span>';
  return b;
}
// The place this page shows: the Dashboard, else the workspace on the canvas (null: none in the bar). The one answer for what is said to the
// server, for my own face and for a bring; the workspace waiting behind the Dashboard is never where I am.
function tabShown() { return dashShown ? DASHBOARD : currentLayoutTab; }
// The Dashboard in the canvas's place. `focus`: the keyboard to the space's name once drawn (entering).
function showDashboard({ focus = false } = {}) {
  if (!dashFor()) return false;
  dashShown = true;
  syncDashboardView();
  spaceDash.show(currentSpace.id, { entry: entryMark && entryMark.id === currentSpace.id && !entryMark.read ? entryMark.done : null, focus });
  if (entryMark && entryMark.id === currentSpace.id) entryMark.read = true; // a visit's first read waits for its mark, once
  markLayoutTabs();
  paintTabSides(); // my face on the Dashboard's row, off the workspace's
  sayWhere();
  return true;
}
// The canvas back (a workspace row, Continue, a module or an object opened). `draw: false` when the caller draws the rows itself.
function hideDashboard({ draw = true } = {}) {
  if (!dashShown) return;
  dashShown = false;
  spaceDash.hide();
  syncDashboardView();
  if (draw) { markLayoutTabs(); paintTabSides(); }
  sayWhere();
  noteLooked();
}
// Get started's Look around a space: a tool is on the canvas in a space I am in, not behind the Dashboard. Said once a visit of the
// page, a moment later, when what is on screen has settled (a layout put back behind the Dashboard is not looked at).
let looked = false;
let lookedTimer = 0;
function noteLooked() {
  if (looked || guestMode) return;
  clearTimeout(lookedTimer);
  lookedTimer = setTimeout(() => {
    if (looked || !entered || !currentSpace || currentSpace.isAside || dashShown || !document.body.classList.contains('in-space') || !canvas.hasModules()) return;
    looked = true;
    api('PATCH', '/api/me/get-started', { around: true }).catch(() => {}); // no list (an agent, a demo account): nothing to tick
  }, 800);
}
// The page follows: the canvas is not drawn under the Dashboard (style.css, .work.view-dashboard), a floating module waits beside it,
// and the Conference layout gives way while the Dashboard shows (conferenceShown), as does the call In the workspace (callPlaceNow).
function syncDashboardView() {
  document.body.classList.toggle('view-dashboard', dashShown);
  $('work')?.classList.toggle('view-dashboard', dashShown);
  canvas.showFloating(!dashShown);
  canvas.setCovered(dashShown);
  syncConferenceView();
  if (dashShown) syncColumn(); else applyLayout();
}
// A press on the Dashboard (space-dashboard-pieces.js's targets): an object opens in its module (openRef, as Today opens one), a door
// or a ready group its module, an ask where it is answered (Set up's People here, as the bell's link says), Continue the last workspace,
// Join the live call (the space bar's Join the call), Retry the read again.
function openFromDashboard(target, event) {
  if (!target || !currentSpace) return;
  if (target.retry) { spaceDash.retry(); return; }
  if (target.join) { if (phoneWidth()) hideDashboard(); joinTheCall(); return; } // a phone's call is the canvas's view
  if (target.continue) {
    if (target.continue === currentLayoutTab) { hideDashboard(); showPicked(currentLayoutTab); rememberLayout(currentLayoutTab); return; }
    pressLayoutTab(target.continue);
    return;
  }
  if (target.module) { openInSpace(currentSpace.id, target.module, null); return; }
  if (target.ref) { openRef(target.ref, { newTab: Boolean(event && (event.metaKey || event.ctrlKey)) }); return; }
  if (target.ask) {
    let url = null;
    try { url = new URL(target.ask, location.origin); } catch { return; }
    if (url.origin !== location.origin) return;
    openAsk(url.pathname + url.search + url.hash);
  }
}
// The visits record's marks for "Since you left" (decision 14; today.js): the entry when the person enters a project or comes back
// to it from Home, the leave when they go Home, enter another space, leave it, sign out or close the page. Opening a workspace, a
// module or the Dashboard is not leaving, nor is switching to another browser tab.
let markedIn = ''; // the space whose entry is marked and whose leave is not yet
let entryMark = null; // { id, done, read }: the entry mark's request, which the visit's first Dashboard read waits for
function markEntered(id) {
  if (!id || guestMode) return;
  markedIn = id;
  entryMark = { id, done: markSpaceSeen(id), read: false };
}
function markLeft() {
  if (!markedIn) return Promise.resolve();
  const id = markedIn;
  markedIn = '';
  return markSpaceLeft(id);
}
// On a phone the tab bar's tabs (Chat, a module, the call) are views of the canvas: a press brings the canvas back from the Dashboard.
subnav.addEventListener('click', (event) => { if (dashShown && event.target.closest('.sdk-tabbar-tab')) hideDashboard(); });
window.addEventListener('pagehide', () => { markLeft(); });
// Signing out (brand.js) waits a moment for the leave mark, which needs the session it is about to end.
document.addEventListener('app:signing-out', (event) => {
  if (markedIn && Array.isArray(event.detail?.wait)) event.detail.wait.push(markLeft());
});
// A press shows the tab's workspace, one click, no confirm; the keyboard stays on the tab. The bars are drawn again (the
// focused module's own tools change with the workspace).
// Each workspace comes back as this person left it, else as it starts (startOf): a module's composite or module docked,
// filling the canvas; a shared one's shape, placed by loadShape (an area this person can't open closed up). The Conference
// names no module: the canvas empties as for any workspace, then gives way to the call and the chat (syncConferenceView).
// `fresh`: the workspace is placed again from its start (a moderator's save of the shared workspace shown).
// `leaveDashboard`: the workspace takes the canvas back from the Dashboard (a person's own press; not a fallback or a fresh load of the
// workspace behind it, which keep the Dashboard showing).
function pressLayoutTab(id, from = null, { remember = true, fresh = false, leaveDashboard = remember } = {}) {
  if (!layoutTabList().some((t) => t.layout === id)) return;
  if (leaveDashboard) hideDashboard({ draw: false });
  currentLayoutTab = id;
  renderLayoutTabs();
  nav.draw();
  showFavoritesNote('');
  favoritesNoteAt = from;
  noteUnderFavorites = true;
  // Any other workspace gets the canvas back first, so it opens at the canvas's real size.
  if (id !== 'conference') syncConferenceView();
  try {
    canvas.showWorkspace(id, { ...startOf(id), fresh });
  } finally {
    noteUnderFavorites = false;
    if (id === 'conference') syncConferenceView(); // whatever the load did: the tab shown and the page agree
  }
  if (id === 'conference') layoutNote('Conference layout.');
  if (leaveDashboard) showPicked(id);
  paintNoWorkspace();
  canvas.refreshMenu();
  if (remember) rememberLayout(id);
  sayWhere();
}

layoutTabsEl.addEventListener('click', (event) => {
  if (event.target.closest('[data-dashboard], [data-layout-tab]')) closePageOver(); // from the phone's menu, over Manage or Profile
  // The Dashboard row: the Dashboard in the canvas's place; the keyboard stays on the row (in the phone drawer the pick closes it).
  if (event.target.closest('[data-dashboard]')) {
    goBackToast?.close();
    showDashboard();
    rememberDashboard();
    if (spaceNav.isDrawer()) closeNavMenu({ focus: true });
    return;
  }
  const side = event.target.closest('[data-tab-side]');
  if (side) { openTabMenu(side.dataset.tabSide, side); return; }
  const caret = event.target.closest('[data-tab-menu]');
  if (caret) { openTabMenu(caret.dataset.tabMenu); return; }
  const button = event.target.closest('[data-layout-tab]');
  if (!button) return;
  goBackToast?.close(); // pressing a tab is the person's own choice: the Go back after a bring has done its job
  pressLayoutTab(button.dataset.layoutTab, button);
  // In the phone drawer (step 6) a pick closes it, the keyboard back on the menu button; its tab bar is the pick's now.
  if (spaceNav.isDrawer()) closeNavMenu({ focus: true });
  else if (button.isConnected) button.focus();
});
// Right-click, the menu key (Shift+F10) or a long press on a tab with a menu: its menu, as the caret opens it.
layoutTabsEl.addEventListener('contextmenu', (event) => {
  const button = event.target.closest('[data-layout-tab], [data-tab-menu]');
  const id = button ? button.dataset.layoutTab || button.dataset.tabMenu : '';
  if (!id || !hasMenu(id)) return;
  event.preventDefault();
  openTabMenu(id);
});
// New workspace (plan-left-nav-layout.md, "The left nav", 4): a plus in the nav's foot for everyone signed in who may keep
// one (plan-workspaces.md, decisions 39 and 43; never a guest or an agent: mayOwn), while the space's list is in. Its press
// only opens its menu (Thomas, 2026-12-04: one press must not make a workspace by accident); the entries make one: New
// workspace (the name sheet, then the two-step picker, openNewWorkspace; greyed at the limit, saying why), New workspace for
// everyone for those who may share (plan-shared-workspaces.md, decision 11), while the space has fewer than 10, and
// Manage tabs (decision 43, manageTabs).
const mayAddWorkspace = () => mayOwn() && Boolean(layoutList.spaceId) && layoutList.spaceId === layoutSpaceId() && !inAside();
const ownFull = () => layoutList.ownLimit > 0 && layoutList.own.length >= layoutList.ownLimit;
const ownFullHint = () => `You have ${layoutList.ownLimit} here. Delete one first.`;
function newWorkspaceItems(from) {
  if (!mayAddWorkspace()) return [];
  const items = [ownFull()
    ? { icon: 'plus', label: 'New workspace', disabled: true, hint: ownFullHint() }
    : { icon: 'plus', label: 'New workspace', onPick: () => { tabMenuOpener = from; openNewWorkspace(); } }];
  if (layoutList.canShare && !guestMode) {
    const many = layoutList.shared.length >= SHARED_LIMIT;
    items.push(many
      ? { icon: 'user-group', label: 'New workspace for everyone', disabled: true, hint: `This ${word('space')} has ${SHARED_LIMIT}. Delete one first.` }
      : { icon: 'user-group', label: 'New workspace for everyone', onPick: () => { tabMenuOpener = from; openNewSharedWorkspace(); } });
  }
  items.push({ divider: true }, { icon: 'sliders', label: 'Manage tabs', onPick: () => { tabMenuOpener = from; manageTabs(); } });
  return items;
}
function openNewWorkspaceMenu(from) {
  closePageOver();
  tabMenuOpener = from;
  openHostMenu(from, () => newWorkspaceItems(from));
}
// The left nav is drawn in a space and in an aside wider than a phone, never for a guest or while Home is shown
// (plan-left-nav-layout.md, "Asides, guests, agents and Home"). Where it is drawn it holds the switcher, the workspaces and
// Set up, and the top bar does not (they leave its registry: its middle is empty, and the breadcrumb is not drawn,
// body.space-nav-on in style.css); where it is not, the switcher and Set up are the registry's again (the top bar's, the
// phone's menu). Run as the window crosses a phone's width (placeSubnav), as the space, Home or an aside comes and goes
// (updateCrumb), and as the workspaces change (renderLayoutTabs).
// Model 6 (plan-top-level-models.md; Thomas, 2026-12-20): the nav is the one left column, on Home too. Wider than a phone it is
// drawn for everyone signed in who is not a guest, on Home, in a space and in an aside (GitHub #2244), whose temporary card then stands in the project's place.
// In a space it holds the project's cover card, workspaces and Set up (columnHolds); on Home no space is open, so it shows the
// cover cards and the deck (left-column.js). Your places sit above either. On a phone it is the menu's drawer (below).
const columnPerson = () => Boolean(me) && me.role !== 'guest' && !guestToken && !guestMode;
const columnHolds = () => oneBar();
function spaceNavShown() {
  return columnPerson() && !phoneWidth();
}
// The phone drawer (plan-left-nav-cards.md, "Phone", step 5): the same column, in the top bar's menu (left-column.js
// columnDrawer), on a phone wherever the column would be drawn wider: on Home (the cover cards and the deck) and in a project
// (All projects and the project's card, whose menu holds Leave; the menu button carries the project's name); in an aside its temporary
// card, with the tab bar's Leave too. Never for a guest. Set up stays the menu's own entry. While Set up is
// open for someone who may rename the space, the phone is as before the drawer: the switcher in the top bar holds the name's
// input (placeSetupName), so the name is edited where it is read, and the drawer is back once Set up closes (both run updateCrumb).
function spaceDrawerShown() {
  return columnPerson() && phoneWidth() && !(settingUp && hasOwnerRights(me));
}
const setColumnDrawer = columnDrawer(spaceNav);
syncSpaceNav = () => {
  const on = spaceNavShown();
  const drawer = !on && spaceDrawerShown();
  const held = columnHolds();
  for (const body of new Set([document.body, topbarEl.ownerDocument.body])) body.classList.toggle('space-nav-on', on && held);
  // Into the menu, or out of it and back first in #space-body (in a space, beside the work area) or #home-body (beside Home).
  setColumnDrawer(drawer, { name: held ? spaceName : '', visible: () => spaceDrawerShown() });
  const host = held || !homeBodyEl ? spaceBodyEl : homeBodyEl;
  if (!drawer && (spaceNav.el.parentNode !== host || host.firstElementChild !== spaceNav.el)) host.prepend(spaceNav.el);
  if (!drawer) spaceNav.el.hidden = !on;
  leftColumn?.paint();
  // The column holds the project's card and workspaces, so the switcher leaves the top bar; the column holds the switcher's
  // element only while Set up is open for someone who may rename the space, as the place of the name's input (placeSetupName).
  if (on || drawer) {
    if (nav.get('space-switcher')) nav.unregister('space-switcher');
    spaceNav.hold({ workspaces: layoutTabsEl, rename: on && settingUp && hasOwnerRights(me) ? spaceSwitcher : null });
    spaceSwitcher.hidden = false;
  } else if (!nav.get('space-switcher')) nav.register(SWITCHER_TOOL);
  layoutTabsEl.setAttribute('aria-label', held && spaceName ? `${spaceName} workspaces` : 'Workspaces');
  if (on) {
    if (nav.get('setup')) nav.unregister('setup');
    spaceNav.hold({ setup: setupTool });
    setupTool.hidden = !setupShown();
  } else if (!nav.get('setup')) nav.register(SETUP_TOOL);
  paintSetupTool();
  if (held) spaceNav.setName(spaceName); // else the column's own name (left-column.js)
  spaceNav.showAdd({ shown: (on || drawer) && held && mayAddWorkspace(), full: ownFull(), hint: ownFullHint() });
  spaceNav.watch(spaceNav.el.ownerDocument.defaultView); // the fold follows the width of the window the nav is in (popped out)
  spaceNav.nameRows(); // folded, the rows just drawn name themselves with the tooltip
};
// The column's places, heading and chooser (left-column.js): `current` is Today while Home itself shows;
// `open` the space present in, for the mark; `holds` while the column holds the space's own switcher and workspaces.
let leftColumn = null;
let placeShown = ''; // the place whose page shows in #place-frame (showPlace, further down), or ''
leftColumn = wireLeftColumn(spaceNav, {
  current: () => placeShown || (!columnHolds() ? 'today' : ''),
  open: () => (entered && currentSpace && !currentSpace.isAside ? currentSpace.id : ''),
  holds: () => columnHolds(),
  presence: () => (presenceRead ? { spaces: [...presenceSpaces, ...requestSpaces], users: [...presenceUsers.values()], asides: presenceSpaces.filter((r) => r.isAside) } : null), // the page's own read (loadPresence)
  callKeys: () => [prefs.muteKey, prefs.camKey, prefs.pttKey],
  // The open project's menu, after Pin or Unpin (plan-left-nav-cards.md, "In a project"): Leave <space>, what the switcher's last entry
  // did, wide and in the phone drawer (its question on a call is leaveSpace's).
  openMenu: () => [{ icon: 'right-from-bracket', label: `Leave ${word('space')}`, onPick: () => leaveSpace() }],
  // A conversation's card: the one open here, the one whose call I am Away on, and its menu (Back to the space for one pulled out of it).
  talking: () => (columnHolds() && entered && inAside() ? currentSpace.id : ''),
  awayOn: () => (isAway && callSpace?.aside ? callSpace.id : ''),
  talkMenu: (aside) => {
    const here = entered && currentSpace?.id === aside.id;
    return [
      ...(here && !viewingHome && aside.origin ? [{ icon: 'circle-left', label: backLabel(aside), onPick: () => returnFromAside() }] : []),
      { icon: 'right-from-bracket', label: 'Leave', onPick: () => (here ? leaveSpace() : leaveTalk(aside)) },
    ];
  },
});
paintColumn = () => leftColumn.paint();
syncSpaceNav();
// A press on one of your places. Today: Home, over the space while present in one (the call kept); on Home itself, its top. A destination: while present in a space, its page in Home's row beside the column
// (showPlace), so the call keeps running and the column stays; present nowhere, brand.js's openDestination (the page itself,
// which draws the same column).
function goToPlace(id, href, { title = 'Open Today?', then = () => {} } = {}) {
  if (id === 'today') {
    goingTo(title, () => {
      if (currentSpace && entered && document.body.classList.contains('in-space')) showSpaceList();
      if (!$('page-overlay-frame').hidden) closeOverlay();
      hidePlace();
      $('page-scroll')?.scrollTo({ top: 0 });
      then();
    });
    return true;
  }
  if (currentSpace && !guestMode) showPlace(id, href);
  else openDestination(href);
  return true;
}
// One of your places (Calendar, To-do, Map) while present in a space (Model 6): Home over the space, with the place's page in
// #place-frame in place of Home's own, right of the one left column, which marks it. The page is told it is over the call
// (?from=space), so a pick in it goes through this page; it draws no top bar or column of its own (destination.js).
function showPlace(id, href) {
  return goingTo(`Open ${destinationsNow().find((d) => d.id === id)?.name || 'this page'}?`, () => drawPlace(id, href));
}
function drawPlace(id, href) {
  if (document.body.classList.contains('in-space')) showSpaceList();
  if (!$('page-overlay-frame').hidden) closeOverlay();
  const [path] = String(href).split(/[?#]/);
  placeShown = id;
  holdHomeEntry(); // Home reached by a phone's Back has none
  freshFrame('place-frame');
  $('place-frame').src = `${path}?from=space`;
  $('place-frame').hidden = false;
  $('page-scroll').hidden = true;
  leftColumn?.paint();
}
function hidePlace() {
  if (!placeShown) return;
  placeShown = '';
  $('place-frame').hidden = true;
  freshFrame('place-frame');
  $('page-scroll').hidden = false;
  leftColumn?.paint();
}
// The place a destination's address names, from the column's list (brand.js destinationsNow), or ''.
const placeOfHref = (href) => {
  const [path] = String(href || '').split(/[?#]/);
  return destinationsNow().find((d) => d.href === path)?.id || '';
};
// All <spaces> from the switcher (brand.js, app:all-spaces): Home's cards, over the space while present in one.
document.addEventListener('app:all-spaces', (event) => {
  if (guestMode || guestToken) return;
  event.preventDefault();
  goToPlace('today', '/', { title: `Go to ${envWord('home')}?`, then: () => requestAnimationFrame(() => $('space-list-head')?.scrollIntoView({ block: 'start' })) });
});
// The shared workspaces a space may have (server/layouts.js LAYOUT_LIMITS.shared): the server keeps the limit; this only greys the entry.
const SHARED_LIMIT = 10;
// A tab's own buttons, by workspace id.
const tabButton = (id) => layoutTabsEl.querySelector(`:scope > [data-layout-tab="${CSS.escape(id)}"]`);
const tabMenuButton = (id) => layoutTabsEl.querySelector(`:scope > [data-tab-menu="${CSS.escape(id)}"]`);
// The control a tab's menu or the tabs' "..." was last opened from, while it is still drawn; else the caret of the tab
// shown, else that tab. A sheet opened from the menu gives the keyboard back to it.
let tabMenuOpener = null;
function menuOpener() {
  const shown = (b) => Boolean(b) && b.isConnected && b.getClientRects().length > 0;
  if (shown(tabMenuOpener)) return tabMenuOpener;
  const caret = tabMenuButton(currentLayoutTab);
  return shown(caret) ? caret : tabButton(currentLayoutTab) || spaceNav.addButton;
}
// Opens a tab's one menu under the control it was pressed from (`from`: the tab's faces), else under its caret, so the same
// control closes it again. On the tab shown
// it is the canvas's menu (canvas.openMenu: the lead, Open for you, Arrange, then the workspace's own entries). On a tab that is
// not shown the tab is left alone: the menu holds the page's entries only (the lead, then the workspace's own), no Arrange.
function openTabMenu(id, from = null) {
  const caret = tabMenuButton(id);
  const at = from && from.getClientRects().length ? from : caret;
  if (!at || !at.getClientRects().length) return;
  tabMenuOpener = at;
  // The canvas draws no menu on a phone (its tab bar is the list): in the phone drawer the tab shown gets the page's entries
  // alone, as a tab not shown does.
  if (id === currentLayoutTab && hasMenu(id) && !spaceNav.isDrawer()) { canvas.openMenu(at, () => tabMenuLead(id), () => tabMenuItems(id)); return; }
  openHostMenu(at, () => {
    const own = tabMenuItems(id);
    const lead = tabMenuLead(id);
    return [...lead, ...(lead.length && own.length ? [{ divider: true }] : []), ...own];
  });
}
// A long press on a tab with a menu, by touch (no right-click there): its menu, and the press is not also a click.
let tabPress = null;
layoutTabsEl.addEventListener('pointerdown', (event) => {
  if (event.pointerType !== 'touch') return;
  const button = event.target.closest('[data-layout-tab]');
  if (!button || !hasMenu(button.dataset.layoutTab)) return;
  const id = button.dataset.layoutTab;
  clearTimeout(tabPress?.timer);
  tabPress = { x: event.clientX, y: event.clientY, fired: false, timer: setTimeout(() => { tabPress.fired = true; openTabMenu(id); }, 500) };
});
const endTabPress = (event) => {
  if (!tabPress) return;
  if (event.type === 'pointermove' && Math.hypot(event.clientX - tabPress.x, event.clientY - tabPress.y) < 10) return;
  clearTimeout(tabPress.timer);
  if (!tabPress.fired) tabPress = null;
};
for (const type of ['pointerup', 'pointercancel', 'pointermove']) layoutTabsEl.addEventListener(type, endTabPress);
layoutTabsEl.addEventListener('click', (event) => {
  if (!tabPress?.fired) return;
  tabPress = null;
  event.stopImmediatePropagation(); // the long press opened the menu: the lift is not a press of the tab
}, true);
// --- end the layout tabs ---

// --- presence on tabs (plan-workspaces.md, decision 47) -----------------------------------------------------------------
// The tab this page shows is part of this person's live state: said with PUT /api/spaces/:id/where on every change of tab
// and on every new stream (`ready`), a little after the last change (a run of presses says only the last). The presence
// event then carries everyone's `layout`, and each tab wears the faces of who is on it (a button beside the tab, the
// shared face stack from space-people.js: three and "+N"). Its press opens who is where, on the shared menu; for an owner,
// the admin or a moderator, the tab's one menu (its caret, or the faces) starts with Bring everyone here.
// The Dashboard is a place too, said as 'dashboard': its row wears its faces, and a person on it is on no workspace.
// A guest says nothing (no tabs); a phone says its tab too (the bring reaches it), and reads who is where in Who is here's list.
let whereTimer = 0;
let whereSaid = ''; // `${stream}|${layout}` the server has
function sayWhere() {
  clearTimeout(whereTimer);
  whereTimer = setTimeout(sendWhere, 250);
}
async function sendWhere() {
  const ready = liveStream?.ready;
  const space = layoutSpaceId();
  if (!ready || !space || liveSpaceId !== space || !mayOwn()) return;
  const layout = tabShown(); // 'dashboard' on the Dashboard; null only with no workspace to show
  const said = `${ready.stream}|${layout}`;
  if (said === whereSaid) return;
  try {
    await api('PUT', `/api/spaces/${encodeURIComponent(space)}/where`, { layout, stream: ready.stream });
    whereSaid = said;
  } catch (err) {
    // Too many in a minute: said again when the server allows. Anything else is dropped quietly (the tab still shows).
    if (err.status === 429) { clearTimeout(whereTimer); whereTimer = setTimeout(sendWhere, Math.max(1, err.retryAfter || 5) * 1000); }
  }
}
// My tab as the others read it (the server's sharedWhere): my own saved layout is 'personal'.
function myWhere() {
  if (!layoutSpaceId() || guestToken || !mayOwn()) return null;
  const id = tabShown();
  if (!id || id === DASHBOARD) return id;
  return findSystemLayout(id) || layoutList.shared.some((l) => l.id === id) ? id : 'personal';
}
// The name this person sees for a tab, for the list and the warnings.
function tabLabelOf(id) {
  if (id === 'personal') return 'Their own workspace';
  if (id === DASHBOARD) return 'Dashboard';
  return layoutTabList().find((t) => t.layout === id)?.label || findSystemLayout(id)?.name || findLayout(id)?.name || '';
}
// Bring everyone here: owners, the admin and this space's moderators (the server's canShare), never a guest or in an aside.
function mayBring() { return Boolean(layoutList.canShare) && !guestToken && !inAside(); }
// What may be brought (plan-workspaces.md, decision 36; plan-shared-workspaces.md): a workspace shown for everyone, a module's or a shared one.
function bringable(id) { return layoutList.bar.includes(id); }
function sideOfTab(id) { return layoutTabsEl.querySelector(`:scope > [data-tab-side="${CSS.escape(id)}"]`); }
const tabStacks = new Map(); // layout id -> its face stack
function tabSide(doc, t) {
  const b = doc.createElement('button');
  b.type = 'button';
  b.className = 'layout-tab-side';
  b.dataset.tabSide = t.layout;
  b.setAttribute('aria-haspopup', 'menu');
  b.setAttribute('aria-expanded', 'false');
  const stack = createFaceStack({ doc, portraitUrl: spacePortraitUrl, profileUrl: (key) => imgUrl(key, 'profile') });
  tabStacks.set(t.layout, stack);
  b.append(stack.el);
  b.hidden = true;
  return b;
}
// Each tab keeps room for its faces and its caret, drawn over its right end (style.css, .layout-tab-side and .layout-tab-menu): the
// width the two take, measured, so it is measured again whenever the row's width changes (the nav folded or opened, the phone
// drawer opened: the caret is not drawn while folded or closed, and measures as nothing then). True when a width changed.
function fitTabSides() {
  let changed = false;
  for (const side of layoutTabsEl.querySelectorAll(':scope > [data-tab-side]')) {
    const owner = side.previousElementSibling;
    if (!owner?.matches('[data-layout-tab], [data-dashboard]')) continue;
    const menuButton = side.nextElementSibling?.matches('[data-tab-menu]') ? side.nextElementSibling : null;
    const w = (side.hidden ? 0 : Math.round(side.getBoundingClientRect().width)) + (menuButton ? Math.round(menuButton.getBoundingClientRect().width) : 0);
    const marked = [owner, side, menuButton].filter(Boolean);
    if (!w) { for (const el of marked) el.style.removeProperty('--side-w'); }
    else if (owner.style.getPropertyValue('--side-w') !== `${w}px`) { for (const el of marked) el.style.setProperty('--side-w', `${w}px`); changed = true; }
  }
  return changed;
}
new ResizeObserver(() => { if (fitTabSides()) nav.draw('primary'); }).observe(layoutTabsEl);
// Draw every tab's faces from the live stream's people; the bar fits again when a button came or went.
function paintTabSides({ draw = true } = {}) {
  // A guest's Workspace tab wears no faces. Others read a workspace I added as 'personal'; on my own bar my face is on its tab.
  const people = (oneBar() ? livePeople() : []).map((p) => (p.you && p.layout === 'personal' && findOwn(currentLayoutTab) ? { ...p, layout: currentLayoutTab } : p));
  let changed = false;
  for (const side of layoutTabsEl.querySelectorAll(':scope > [data-tab-side]')) {
    const id = side.dataset.tabSide;
    const { all, shown, more } = facesOnTab(people, id, TAB_FACES);
    tabStacks.get(id)?.draw(shown, more);
    const label = tabLabelOf(id);
    const hide = !all.length;
    if (side.hidden !== hide) { side.hidden = hide; changed = true; }
    const names = all.map((p) => (p.you ? 'you' : p.name));
    const said = names.length ? `On ${label}: ${names.length > 4 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : names.join(', ')}` : `${label}: more`;
    side.setAttribute('aria-label', said);
    side.dataset.tip = said;
    side.dataset.count = all.length > 9 ? '9+' : String(all.length); // the folded nav's small count (style.css, the left nav)
  }
  if (fitTabSides()) changed = true;
  if (changed && draw) nav.draw('primary');
}
// --- end presence on tabs ---

// --- Bring everyone here (plan-workspaces.md, decisions 36 and 48) -------------------------------------------------------
// The mover (an owner, the admin or a moderator) picks it on a fixed tab's menu: POST .../bring-everyone, their own page
// shows that tab at once, and a toast counts down with Cancel (DELETE .../bring-everyone stops it for everyone); after the
// move it says how many stayed where they were. Everyone else in the space with the page open gets `layout-bring` on the
// live stream: a toast that counts down with Stay here, then the page presses that tab itself (remember: false, so their
// last layout is not written) and a toast with Go back, which returns to the tab they were on. Nothing happens in an
// aside (only the call is there), on a tab they can't open, or when they are already on it. The server only passes it on.
const BRING_SECONDS = 5;
let pendingBring = null; // the warning showing now: { id, layout, by, toast, timer, tick }
let myBring = null; // the mover's own countdown: { id, layout, toast, tick, done }
let goBackToast = null; // after a move: its Go back
let goBackTo = null; // the tab Go back returns to: the one before the first of a run of brings
function countdown(seconds, onTick) {
  const end = Date.now() + seconds * 1000;
  const left = () => Math.max(1, Math.ceil((end - Date.now()) / 1000)); // never "0 seconds" while it goes
  onTick(left());
  return setInterval(() => onTick(left()), 250);
}
const secondsWord = (n) => `${n} second${n === 1 ? '' : 's'}`;
async function bringEveryone(layout) {
  const space = layoutSpaceId();
  if (!space || !mayBring()) return;
  let got;
  try {
    got = await api('POST', `/api/spaces/${encodeURIComponent(space)}/bring-everyone`, { layout });
  } catch (err) {
    noticeToast(err.message || 'That did not work. Try again.', { kind: 'danger' });
    return;
  }
  const name = tabLabelOf(layout);
  if (tabShown() !== layout) pressLayoutTab(layout);
  if (!got.told) { showNote(`Nobody else is here to bring to ${name}.`); return; }
  const seconds = Number(got.seconds) || BRING_SECONDS;
  const mine = { id: got.bring, layout, toast: null, tick: 0, done: false };
  myBring = mine;
  const stop = () => { clearInterval(mine.tick); mine.done = true; if (myBring === mine) myBring = null; };
  mine.toast = actionToast({
    icon: 'people-arrows',
    title: `Bringing everyone to ${name}`,
    text: `In ${secondsWord(seconds)}.`,
    until: Date.now() + seconds * 1000,
    actions: [{ id: 'cancel', label: 'Cancel' }],
    onAction: () => {
      stop();
      api('DELETE', `/api/spaces/${encodeURIComponent(space)}/bring-everyone`).then(() => showNote('Stopped. Nobody was moved.'), (err) => showNote(err.message || 'It could not be stopped.'));
      return true;
    },
    onClose: () => {
      if (mine.done) return;
      stop();
      // After the move: how many chose to stay, from the tabs the others' pages say (a moment for them to say it).
      setTimeout(() => {
        if (layoutSpaceId() !== space) return;
        const stayed = stayedCount(livePeople(), layout);
        showNote(stayed ? `${stayed} ${stayed === 1 ? 'person' : 'people'} stayed where they were.` : `Everyone is on ${name}.`);
      }, 1500);
    },
  });
  mine.tick = countdown(seconds, (n) => mine.toast?.set(`Bringing everyone to ${name}`, `In ${secondsWord(n)}.`));
}
function dropPendingBring() {
  if (!pendingBring) return;
  clearInterval(pendingBring.tick);
  clearTimeout(pendingBring.timer);
  const t = pendingBring.toast;
  pendingBring = null;
  t?.close();
}
function bringNudge(data) {
  if (data.type === 'layout-bring-cancel') {
    if (pendingBring && pendingBring.id === data.bring) {
      dropPendingBring();
      showNote(`${data.by || 'Someone'} stopped it. You stay here.`);
    }
    if (myBring && myBring.id === data.bring) {
      clearInterval(myBring.tick);
      myBring.done = true;
      myBring.toast?.close();
      myBring = null;
      showNote(`${data.by || 'Someone'} stopped it. Nobody was moved.`);
    }
    return;
  }
  if (!entered || bringAction({ data, spaceId: layoutSpaceId(), aside: inAside(), current: tabShown(), canOpen: layoutList.bar.includes(data.layout) }) !== 'warn') return;
  dropPendingBring(); // a newer bring replaces a warning still showing
  const by = String(data.by || 'Someone');
  const name = tabLabelOf(data.layout);
  const seconds = Math.min(30, Math.max(1, Number(data.seconds) || BRING_SECONDS));
  const space = layoutSpaceId();
  const bring = { id: data.bring, layout: data.layout, by, toast: null, timer: 0, tick: 0 };
  pendingBring = bring;
  bring.toast = actionToast({
    kind: 'warn',
    icon: 'people-arrows',
    title: `${by} is bringing everyone to ${name}`,
    text: `Moving you in ${secondsWord(seconds)}.`,
    until: Date.now() + seconds * 1000 + 1000,
    actions: [{ id: 'stay', label: 'Stay here', primary: true }],
    onAction: () => { if (pendingBring === bring) { pendingBring = null; clearInterval(bring.tick); clearTimeout(bring.timer); } return true; },
  });
  bring.tick = countdown(seconds, (n) => bring.toast?.set(`${by} is bringing everyone to ${name}`, `Moving you in ${secondsWord(n)}.`));
  bring.timer = setTimeout(() => {
    if (pendingBring !== bring) return;
    pendingBring = null;
    clearInterval(bring.tick);
    bring.toast?.close();
    if (layoutSpaceId() !== space || inAside() || !layoutList.bar.includes(bring.layout)) return;
    if (currentLayoutTab === bring.layout) { hideDashboard(); return; } // there already (behind the Dashboard: brought to it)
    const from = goBackToast && goBackTo ? goBackTo : tabShown(); // the Dashboard when it shows, not the workspace behind it
    goBackToast?.close();
    pressLayoutTab(bring.layout, null, { remember: false, leaveDashboard: true });
    goBackTo = from;
    const back = actionToast({
      icon: 'people-arrows',
      title: `${by} brought everyone to ${name}`,
      ms: 30000,
      actions: [{ id: 'back', label: 'Go back' }],
      onAction: () => {
        if (layoutSpaceId() !== space) return true;
        if (from === DASHBOARD) { showDashboard(); rememberDashboard(); } else pressLayoutTab(from);
        return true;
      },
      onClose: () => { if (goBackToast === back) { goBackToast = null; goBackTo = null; } },
    });
    goBackToast = back;
  }, seconds * 1000);
}
// --- end Bring everyone here ---

// --- The notice (plan-shared-workspaces.md, decision 6, "The notice") ------------------------------------------------------
// A shared workspace saved, added or removed, or the tabs changed, applies at once for everyone. The others
// with the page open get `workspace-changed` on the live stream (never held; the server leaves out the editor, a guest and an
// agent): the layouts are read again, the workspace that was saved is placed again for a person on it (their own resize of it
// dropped; one they are not on is forgotten here, so it opens from the saved version), one that was removed while they were on
// it gives way to the first visit, and one toast says what happened. The editor gets "Saved for everyone." with Undo for
// UNDO_SECONDS, which puts the earlier version back through the same route (so the others are told again).
const UNDO_SECONDS = 10;
let workspaceToast = null; // the notice showing now: a newer one replaces it
async function workspaceNudge(data) {
  if (!entered || workspaceAction({ data, spaceId: layoutSpaceId(), aside: inAside(), guest: guestMode }) !== 'refresh') return;
  const id = typeof data.layout === 'string' && data.layout ? data.layout : null;
  const space = data.spaceId;
  const wasName = id ? tabLabelOf(id) : '';
  const wasOn = Boolean(id) && currentLayoutTab === id;
  await refreshLayouts(); // a workspace that was removed while shown: renderLayouts moves the person to the first visit
  if (layoutSpaceId() !== space) return;
  if (id && data.change === 'saved') {
    if (currentLayoutTab === id && layoutList.bar.includes(id)) pressLayoutTab(id, null, { remember: false, fresh: true });
    else canvas.forgetWorkspace(id);
  } else if (id && data.change === 'removed') canvas.forgetWorkspace(id);
  const name = data.change === 'removed' ? wasName : tabLabelOf(id) || wasName;
  const words = workspaceWords({ change: data.change, by: data.by, name, wasOn, now: wasOn && currentLayoutTab !== id ? tabLabelOf(currentLayoutTab) : '' });
  workspaceToast?.close();
  const mine = actionToast({ icon: 'table-columns', title: words.title, text: words.text, ms: 8000, onClose: () => { if (workspaceToast === mine) workspaceToast = null; } });
  workspaceToast = mine;
}
// The editor's side: "Saved for everyone." with Undo for UNDO_SECONDS. `undo()` sends the earlier version back (its request
// refused: the sentence shows in the toast, Undo ready again); the page then reads the layouts again, and `fresh` places the
// workspace again when it is shown (a shape came back). Answers the sentence that gives way to the toast.
function savedForEveryone(layoutId, undo, { fresh = false, said = 'Put back for everyone.' } = {}) {
  const space = layoutSpaceId();
  undoToast('Saved for everyone.', async () => {
    await undo();
    if (layoutSpaceId() !== space) return said;
    await refreshLayouts();
    if (fresh && currentLayoutTab === layoutId && layoutList.bar.includes(layoutId)) pressLayoutTab(layoutId, null, { remember: false, fresh: true });
    return said;
  }, { until: Date.now() + UNDO_SECONDS * 1000 });
}
// --- end The notice ---

// A toast about a space module opens it on the canvas; an environment module opens over the call.
document.addEventListener('app:notification', (event) => {
  const n = event.detail;
  if (canvas.handleNotification(n)) {
    event.preventDefault();
    if (viewingHome) returnToCanvas(); // Home covers the canvas: leave it (the call goes on) so the module shows
    else closePageOver(); // so does a page over the space
  } else if (n.scope === 'environment' && currentSpace) { // Home over the space too: a navigation would end the call
    event.preventDefault();
    openOverlay(`/modules/${encodeURIComponent(n.module)}`, n.moduleName);
  }
});

function loadPrefs() {
  try {
    return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(CALL_PREFS_KEY) || '{}') };
  } catch (err) {
    return { ...DEFAULT_PREFS };
  }
}

function savePrefs() {
  try {
    localStorage.setItem(CALL_PREFS_KEY, JSON.stringify(prefs));
  } catch (err) {
    // private mode or storage off: the session still works
  }
}

// The mic/camera processing fields (not device selection) also live on the
// account -- see populateCallSettingsUI -- so a change here follows to the
// profile page and to wherever else this account joins from. A guest has no
// account to save it to; localStorage above is all they get. Debounced and
// accumulated across fields so dragging a slider doesn't fire a request per
// tick.
let pendingCallPrefs = {};
let callPrefsTimer = 0;
function syncCallPrefs(patch) {
  if (guestMode) return;
  Object.assign(pendingCallPrefs, patch);
  clearTimeout(callPrefsTimer);
  callPrefsTimer = setTimeout(async () => {
    const body = pendingCallPrefs;
    pendingCallPrefs = {};
    try {
      await api('PATCH', '/api/me/call-prefs', body);
    } catch (err) {
      // best-effort: the local change already applied, this just fails to follow the account
    }
  }, 500);
}

// Insert a tile where the remembered order says; unknown ones go last.
function placeInOrder(tile) {
  const rank = (el) => {
    const i = prefs.order.indexOf(el.dataset.identity);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  const siblings = [...$('grid').querySelectorAll('.tile')];
  const next = siblings.find((el) => rank(el) > rank(tile));
  if (next) next.parentNode.insertBefore(tile, next);
  else ($('grid').querySelector('.rest') || $('grid')).appendChild(tile);
}

function rememberOrder() {
  const order = [...$('grid').querySelectorAll('.tile')].map((el) => el.dataset.identity);
  // In spotlight the big tile sits apart from the row; keep its remembered place.
  const spot = $('grid').querySelector('.tile.spot');
  if (spot && prefs.layout === 'spotlight') {
    const id = spot.dataset.identity;
    const previous = prefs.order.indexOf(id);
    order.splice(order.indexOf(id), 1);
    order.splice(previous < 0 ? order.length : Math.min(previous, order.length), 0, id);
  }
  prefs.order = order;
  savePrefs();
}

const LAYOUTS = ['grid', 'strip', 'spotlight']; // the actual stored prefs.layout values
// Four picker buttons over three real layouts: Focus and Spotlight are both
// prefs.layout 'spotlight' underneath, one big tile either picked by hand
// (pinned, or just first) or following whoever's speaking -- prefs.follow
// is the only thing that differs between them.
const VIEWS = [
  { id: 'grid', layout: 'grid', icon: 'fa-solid fa-table-cells-large' },
  { id: 'strip', layout: 'strip', icon: 'fa-solid fa-grip' },
  { id: 'focus', layout: 'spotlight', follow: false, icon: 'fa-solid fa-expand' },
  { id: 'spotlight', layout: 'spotlight', follow: true, icon: 'fa-solid fa-bullseye' },
];

function currentViewId() {
  if (prefs.layout === 'spotlight') return prefs.follow ? 'spotlight' : 'focus';
  return LAYOUTS.includes(prefs.layout) ? prefs.layout : 'grid';
}

function syncLayoutPick() {
  const id = currentViewId();
  for (const b of $('layout-pick').children) b.classList.toggle('selected', b.dataset.view === id);
  $('layout-glyph').className = `${VIEWS.find((v) => v.id === id).icon} fa-fw`;
}

function setView(id) {
  const view = VIEWS.find((v) => v.id === id) || VIEWS[0];
  prefs.layout = view.layout;
  if ('follow' in view) prefs.follow = view.follow;
  if (layoutSpaceId()) { ownCallLayout = view.id; saveColumnPref(); } // this person's pick, for this space (decision 37)
  else savePrefs();
  syncLayoutPick();
  applyLayout();
}

function cycleView() {
  const id = currentViewId();
  setView(VIEWS[(VIEWS.findIndex((v) => v.id === id) + 1) % VIEWS.length].id);
}

function applyLayout() {
  fitFloatbar();
  canvas.layoutChanged(); // modules' columns follow the canvas's width
  const grid = $('grid');
  grid.dataset.layout = prefs.layout;
  const portrait = grid.clientHeight > grid.clientWidth;
  grid.classList.toggle('portrait', portrait);
  const canvasEl = $('canvas');
  // The same line as the tab bar (max-width: 640px) and snap-grid.js's NARROW: the window's width, since the side
  // column takes part of a wide window (canvas.js's isNarrow measures the same).
  canvasEl.classList.toggle('narrow', (canvasEl.ownerDocument.defaultView || window).innerWidth <= 640);
  syncColumn(); // Join the call, Online and the rail follow the call
  // The sizes follow the conference itself, wherever it is (docked beside the chat, floating,
  // or in a window of its own), not the whole canvas.
  const host = confEl.closest('.canvas') || canvasEl;
  const box = confEl.querySelector('.mod-content');
  const cw = box?.clientWidth || host.clientWidth;
  const ch = box?.clientHeight || host.clientHeight;
  for (const el of new Set([canvasEl, host])) {
    el.classList.toggle('compact', cw < 460);
    el.classList.toggle('tiny', cw < 300 || ch < 220);
  }
  if (floatbarInColumn()) fitFloatbar(); // the buttons' size may have changed with those two: fitted again at it
  const ordered = [...grid.querySelectorAll('.tile')];
  let rest = grid.querySelector('.rest');
  if (prefs.layout === 'spotlight' && ordered.length > 1) {
    // remember where every tile sits before the big one is pulled out
    let changed = false;
    for (const tile of ordered) {
      if (!prefs.order.includes(tile.dataset.identity)) {
        prefs.order.push(tile.dataset.identity);
        changed = true;
      }
    }
    if (changed) savePrefs();
    const wanted = (prefs.pinned && tiles.get(prefs.pinned)) || (prefs.follow && speaker && tiles.get(speaker)) || ordered[0];
    if (!rest) {
      rest = document.createElement('div');
      rest.className = 'rest';
    }
    // the big tile stays a direct child; the others share a row underneath
    for (const tile of ordered) {
      const isSpot = tile === wanted;
      tile.classList.toggle('spot', isSpot);
      if (isSpot && tile.parentNode !== grid) grid.appendChild(tile);
      else if (!isSpot && tile.parentNode !== rest) rest.appendChild(tile);
    }
    if (rest.parentNode !== grid) grid.appendChild(rest);
  } else {
    for (const tile of ordered) {
      tile.classList.remove('spot');
      if (tile.parentNode !== grid) grid.appendChild(tile);
    }
    if (rest) rest.remove();
  }
  fitTiles(grid, portrait);
}

// Size the tiles so all of them fit the grid area at 16:9, whatever the
// window shape. Sizes go into CSS variables the layouts read.
const RATIO = 16 / 9;
function fitTiles(grid, portrait) {
  // Ghost tiles (members stepped into an aside) are real .tile elements in
  // the grid too -- size for all of them, or the ones left out get the
  // sizing meant for a smaller crowd and spill past the grid's own edges.
  const n = tiles.size + ghostTiles.size;
  const style = getComputedStyle(grid);
  const padY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
  const W = grid.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  const H = grid.clientHeight - padY;
  // The grid's own gaps, so the sizes add up to exactly what the row and the column hold (a tile a pixel too wide wraps).
  const gapX = parseFloat(style.columnGap) || 0;
  const gapY = parseFloat(style.rowGap) || 0;
  if (n === 0 || W <= 0 || H <= 0) return;
  let w = 0;
  let h = 0;
  let sw = 0;
  let sh = 0;
  let across = 1;
  if (prefs.layout === 'strip') {
    if (portrait) {
      w = Math.min(W, ((H - gapY * (n - 1)) / n) * RATIO);
      h = w / RATIO;
    } else {
      h = Math.min(H, (W - gapX * (n - 1)) / n / RATIO);
      w = h * RATIO;
    }
  } else if (prefs.layout === 'spotlight' && n > 1) {
    sh = Math.max(64, Math.min(160, H * 0.22));
    sw = Math.min(sh * RATIO, (W - gapX * (n - 2)) / (n - 1));
    sh = sw / RATIO;
    h = H - sh - gapY;
    w = Math.min(W, h * RATIO);
    h = w / RATIO;
  } else {
    // grid (and a spotlight of one): the column count that gives the biggest tiles
    for (let cols = 1; cols <= n; cols += 1) {
      const rows = Math.ceil(n / cols);
      let tw = (W - gapX * (cols - 1)) / cols;
      let th = tw / RATIO;
      if (th * rows + gapY * (rows - 1) > H) {
        th = (H - gapY * (rows - 1)) / rows;
        tw = th * RATIO;
      }
      if (tw > w) {
        w = tw;
        h = th;
        across = cols;
      }
    }
    // An aside is the call and nothing else, so its tiles take the whole area, not only what 16:9 leaves of it (GitHub #2244).
    if (inAside()) {
      const rows = Math.ceil(n / across);
      w = (W - gapX * (across - 1)) / across;
      h = (H - gapY * (rows - 1)) / rows;
    }
  }
  grid.style.setProperty('--tw', `${Math.floor(w)}px`);
  grid.style.setProperty('--th', `${Math.floor(h)}px`);
  grid.style.setProperty('--sw', `${Math.floor(sw)}px`);
  grid.style.setProperty('--sh', `${Math.floor(sh)}px`);
}

// Refit whenever the grid area changes (window resize, chat drawer, pop out).
const refit = new ResizeObserver(() => applyLayout());
refit.observe($('grid'));
if ($('side-column-strip')) refit.observe($('side-column-strip')); // the column's strip: its splitter and Call position change the room

// Click a tile: pin it as the spotlight (click again to unpin).
function spotlight(identity) {
  if (dragging || justDragged) return;
  prefs.pinned = prefs.pinned === identity ? null : identity;
  if (prefs.layout !== 'spotlight') prefs.layout = 'spotlight';
  savePrefs();
  syncLayoutPick();
  applyLayout();
}

let speaker = null;
let dragging = null;
let justDragged = false;

function onDragStart(event) {
  dragging = event.currentTarget;
  dragging.classList.add('dragging');
  event.dataTransfer.effectAllowed = 'move';
  try {
    event.dataTransfer.setData('text/plain', dragging.dataset.identity);
  } catch (err) {
    // some browsers refuse setData in synthetic events
  }
}

function onDragOver(event) {
  if (!dragging) return;
  event.preventDefault();
  const over = event.currentTarget;
  if (over === dragging) return;
  // in spotlight only the small row reorders; the big tile stays put
  if (prefs.layout === 'spotlight' && (over.classList.contains('spot') || dragging.classList.contains('spot'))) return;
  const box = over.getBoundingClientRect();
  const horizontal = box.width >= box.height || $('grid').dataset.layout !== 'strip';
  const before = horizontal ? event.clientX < box.left + box.width / 2 : event.clientY < box.top + box.height / 2;
  over.parentNode.insertBefore(dragging, before ? over : over.nextSibling);
}

function onDrop(event) {
  event.preventDefault();
  rememberOrder();
}

function onDragEnd() {
  if (dragging) dragging.classList.remove('dragging');
  dragging = null;
  rememberOrder();
  // a click can follow the drop; keep it from toggling the spotlight
  justDragged = true;
  setTimeout(() => (justDragged = false), 200);
}

function attachTrack(participant, track) {
  if (!shownInCall(participant)) return;
  if (track.kind === Track.Kind.Video && track.source === Track.Source.ScreenShare) {
    const screenTile = screenTileFor(participant);
    screenTile.querySelector('video')?.remove();
    const video = track.attach();
    video.muted = true;
    screenTile.prepend(video);
    keepPoppedVideoLive(track, video);
    return;
  }
  const tile = tileFor(participant);
  if (track.kind === Track.Kind.Video) {
    tile.querySelector('video')?.remove();
    const video = track.attach();
    video.muted = true; // audio comes through its own element
    tile.prepend(video);
    keepPoppedVideoLive(track, video); // in the pop-out window, LiveKit must not think it unseen
    // placeholder-bg sits later in the tile than the just-prepended video,
    // so it paints on top and hides live video behind whoever's custom
    // background picture unless it's hidden here too -- updateCamera()
    // already knew to do both, but this is the only path a remote viewer's
    // very first subscribe to someone's camera ever goes through.
    tile.querySelector('.placeholder').hidden = true;
    tile.querySelector('.placeholder-bg').hidden = true;
  } else if (track.kind === Track.Kind.Audio) {
    if (participant.isLocal) return; // never play your own voice back
    const audio = track.attach();
    audio.dataset.identity = participant.identity;
    audio.muted = hearingOff(); // deafened or away
    if (prefs.speakerId && audio.setSinkId) audio.setSinkId(prefs.speakerId).catch(() => {});
    $('canvas').appendChild(audio);
    track.setVolume(effectiveVolume(participant.identity));
  }
}

function detachTrack(participant, track) {
  track.detach().forEach((el) => el.remove());
  if (track.kind === Track.Kind.Video && track.source === Track.Source.ScreenShare) {
    removeScreenTile(participant.identity);
    return;
  }
  const tile = tiles.get(participant.identity);
  if (tile && track.kind === Track.Kind.Video) {
    tile.querySelector('.placeholder').hidden = false;
    tile.querySelector('.placeholder-bg').hidden = false;
  }
}

function removeParticipant(participant) {
  const tile = tiles.get(participant.identity);
  if (tile) tile.remove();
  tiles.delete(participant.identity);
  removeScreenTile(participant.identity);
  if (asideSelection.delete(participant.identity)) updateAsideConfirm();
  canvasDoc().querySelectorAll(`audio[data-identity="${CSS.escape(participant.identity)}"]`).forEach((el) => el.remove());
  reconcileGhostTiles(); // they may have just stepped into a private aside, not actually left
  applyLayout();
}

// Marked muted: no microphone published, or the one published is muted. Only the publication's own state, which a
// late joiner gets with the publication, never what events happened to arrive (tools/check-canvas.mjs runs it).
function micMarkedMuted(pub) {
  return !pub || !!pub.isMuted;
}
function updateMuted(participant) {
  if (!shownInCall(participant)) return;
  const tile = tileFor(participant);
  let badge = tile.querySelector('.muted');
  const muted = micMarkedMuted(participant.getTrackPublication(Track.Source.Microphone));
  if (muted && !badge) {
    badge = document.createElement('span');
    badge.className = 'muted';
    badge.textContent = 'muted';
    tile.appendChild(badge);
  } else if (!muted && badge) {
    badge.remove();
  }
  // The admin Mute button can't unmute (see adminToolsFor) -- hide it once
  // there's nothing left for it to do.
  const muteBtn = tile.querySelector('.tile-admin-btn[data-action="mute"]');
  if (muteBtn) muteBtn.hidden = muted;
}

// A camera turned off keeps its publication but mutes it: show the image again.
function updateCamera(participant) {
  if (!shownInCall(participant)) return;
  const tile = tileFor(participant);
  const cam = participant.getTrackPublication(Track.Source.Camera);
  const off = !cam || cam.isMuted;
  const video = tile.querySelector('video');
  if (video) video.hidden = off;
  // Not gated on the <video> element already existing: attachTrack() hides
  // these the moment it runs regardless, and if this fires first there's
  // nothing to gain by leaving them showing for however long that takes --
  // an empty tile reads better than the wrong picture stuck on top of live video.
  tile.querySelector('.placeholder').hidden = !off;
  tile.querySelector('.placeholder-bg').hidden = !off;
}

// The document the canvas currently lives in (the page, or the pop-out window).
function canvasDoc() {
  return $('canvas').ownerDocument;
}

// --- chat ---------------------------------------------------------------------

// Text and pictures are posted to the server, which tells everyone on the live stream (GET /api/live, liveChatNotice).
// It keeps a text message in a rolling window per space (see server/chat-history.js), and everyone who joins reads it
// back, so a late joiner or a new browser sees what was said. Pictures are live only. An aside's chat is held in the
// server's memory alone, for its own people, and goes with it (GitHub #2244). The log here is what Save writes out and goes when you
// leave. Deleting the chat removes it for everyone. Deleting one message removes that message for everyone, and
// only the person who sent it can.
const chatLog = []; // { id, who, by, at, text } or { id, who, by, at, blob, name }
// Older versions kept the history in this browser only. It is still read when the server has none and has never
// been deleted (or cannot be reached). A delete on the server records when, so that old copy stays hidden.
const chatHistoryKey = (spaceId) => `app:chat:${spaceId}:${me?.key || guestToken || 'guest'}`;
const chatClearedKey = (spaceId) => `app:chatclear:${spaceId}:${me?.key || guestToken || 'guest'}`;
function loadChatHistory(spaceId) {
  try {
    return JSON.parse(localStorage.getItem(chatHistoryKey(spaceId))) || [];
  } catch {
    return [];
  }
}
function chatClearedAt(spaceId) {
  try {
    return Number(localStorage.getItem(chatClearedKey(spaceId))) || 0;
  } catch {
    return 0;
  }
}
function chatIdOk(id) {
  return typeof id === 'string' && /^[a-f0-9]{12}$/.test(id);
}
function newChatId() {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function chatMessageNode(id) {
  if (!chatIdOk(id)) return null;
  return $('messages')?.querySelector(`.message[data-chat-id="${CSS.escape(id)}"]`) || null;
}
let chatClockAhead = 0; // the server's clock less this browser's: an edit's minutes are the server's
async function fetchChatHistory(spaceId) {
  const q = guestToken ? `?guest=${encodeURIComponent(guestToken)}` : '';
  const { messages, clearedAt, now } = await api('GET', `/api/spaces/${encodeURIComponent(spaceId)}/chat${q}`);
  if (Number.isFinite(now)) chatClockAhead = now - Date.now();
  return {
    messages: messages.map((m) => storedEntry(m)),
    clearedAt: Number(clearedAt) || 0,
  };
}
// A message as the server stores it (plan-chat-model.md, "One message, one store"), as this page keeps it: public or
// private, and what kind (absent: an ordinary message; an unknown kind reads as one). `question` is a public AI answer's
// read-only quote of what was asked (decision 11). `local`: drawn on this page only (a guest's command echo).
function storedEntry(m, { local = false } = {}) {
  const kind = m.kind === 'command' || m.kind === 'ai' ? m.kind : '';
  const entry = {
    id: local ? '' : String(m.id || ''),
    who: String(m.who || 'someone'),
    by: String(m.by || ''),
    text: String(m.text || ''),
    at: new Date(m.at),
    visibility: m.visibility === 'private' ? 'private' : 'public',
    kind,
    stored: !local && chatIdOk(m.id),
  };
  // Strict: only the server's `agent: true` (an agent account's post) draws the mark, which says whose agent it is by the name that
  // person has now (`onBehalfOf`); `who` stays as posted.
  if (m.agent === true) {
    entry.agent = true;
    if (m.onBehalfOf && typeof m.onBehalfOf.name === 'string' && m.onBehalfOf.name) entry.onBehalfOf = { key: String(m.onBehalfOf.key || ''), name: m.onBehalfOf.name };
  }
  if (kind && typeof m.command === 'string' && m.command) entry.command = m.command;
  if (kind && typeof m.module === 'string' && m.module) entry.module = m.module;
  // The words a module attached to an /ai question: the page keeps only their label (the words stay with the server).
  if (kind === 'command' && m.attached && typeof m.attached.label === 'string' && m.attached.label) entry.attached = { label: m.attached.label.slice(0, 60) };
  if (kind === 'ai' && Array.isArray(m.summaries)) entry.summaries = m.summaries;
  if (kind === 'ai' && typeof m.replyTo === 'string') entry.replyTo = m.replyTo;
  // What the answer used (the server keeps it with the answer): the AI used: line under it.
  if (kind === 'ai' && m.sent && typeof m.sent === 'object') entry.sent = m.sent;
  if (kind === 'ai' && Array.isArray(m.used)) entry.used = m.used;
  if (kind === 'ai' && m.cut === true) entry.cut = true;
  if (kind === 'ai' && Array.isArray(m.numbered)) entry.numbered = m.numbered;
  if (kind === 'ai' && Array.isArray(m.leftOut)) entry.leftOut = m.leftOut;
  if (kind === 'ai' && m.question && typeof m.question.text === 'string') entry.question = { who: String(m.question.who || 'someone'), text: m.question.text };
  // An ordinary message's link (plan-chat-links.md): its preview, and who kept it. Cleaned, whoever handed it in.
  if (!kind) {
    const preview = cleanPreview(m.preview);
    if (preview) entry.preview = preview;
    const kept = preview ? cleanKept(m.kept) : null;
    if (kept) entry.kept = kept;
    if (Number.isFinite(m.edited)) entry.edited = true;
    const mentions = mentionsOf(m.mentions);
    if (mentions.length) entry.mentions = mentions;
    // What it answers (GitHub #2305): { id, who, text } as the server reads it now, or null once that is gone for everyone.
    if (m.quote !== undefined) entry.quote = quoteOf(m.quote);
  }
  // Reactions (plan-chat-reactions.md): only a message everyone sees carries them.
  if (entry.visibility === 'public') {
    const reactions = cleanReactions(m.reactions);
    if (reactions.length) entry.reactions = reactions;
  }
  return entry;
}
// Who a message names (GitHub #2304), [{ key, who }], and the names set as marks in its words: mine filled.
const mentionsOf = (list) => (Array.isArray(list) ? list : []).filter((p) => p && typeof p.key === 'string' && typeof p.who === 'string' && p.who).map((p) => ({ key: p.key, who: p.who }));
const markMentions = (body, entry) => highlightMentions(body, entry.mentions.map((p) => ({ name: p.who, you: Boolean(me?.key) && !guestMode && entry.by !== me.key && (p.key === me.key || p.key === EVERYONE) })));
// A reply's quote as this page keeps it. `gone`: nothing to show; the id stays when this page knows it, in case it comes back.
function quoteOf(q) {
  if (!q || !chatIdOk(q.id)) return { id: '', gone: true };
  const out = { id: q.id, who: String(q.who || 'someone'), text: String(q.text || '') };
  if (q.agent === true) {
    out.agent = true;
    if (q.onBehalfOf && typeof q.onBehalfOf.name === 'string' && q.onBehalfOf.name) out.onBehalfOf = { name: q.onBehalfOf.name };
  }
  return out;
}
// Tell the server what was just said, and which message it answers: it keeps it and tells everyone on the live stream. Returns the stored message;
// throws when it was not taken (the server's sentence, or the network's).
// Who can be named in this space's chat, for the @ list (GET /api/spaces/:id/chat/people): asked once an "@" is typed, and again after a
// minute. The server decides again when the message is sent.
let chatPeople = { space: '', at: 0, list: null, asking: null };
const pickedNames = new Map(); // key -> name, chosen from the list: which of two people with one name
const mayMentionHere = () => Boolean(currentSpace && me?.key) && !guestMode && !guestToken && me.role !== 'guest' && canDo('chat') && canDo('chatRead');
async function loadChatPeople() {
  const space = currentSpace?.id || '';
  if (chatPeople.space !== space) { chatPeople = { space, at: 0, list: null, asking: null }; pickedNames.clear(); }
  const mine = chatPeople;
  if (!mine.list || Date.now() - mine.at > 60000) {
    mine.asking ||= api('GET', `/api/spaces/${encodeURIComponent(space)}/chat/people`).then(({ people, everyone }) => {
      mine.list = [...people, ...(everyone && people.length ? [{ key: EVERYONE, name: 'everyone', hint: `Tells ${people.length} ${people.length === 1 ? 'person' : 'people'}` }] : [])];
      mine.at = Date.now();
    }).catch(() => {}).finally(() => { mine.asking = null; });
    if (!mine.list) await mine.asking;
  }
  return (mine.list || []).map((p) => (p.key !== EVERYONE && presenceUsers.size && !presenceUsers.get(p.key)?.online ? { ...p, hint: 'Away' } : p));
}
// What a message sends of them: every name of the list that stands in the words. Nothing when no list was asked for: nobody was named, and
// an edit keeps the names it has.
function mentionsIn(text) {
  if (!mayMentionHere() || !chatPeople.list || chatPeople.space !== currentSpace.id) return {};
  return { mentions: namedIn(text, chatPeople.list, pickedNames) };
}
async function postChatMessage(text, replyTo = '') {
  if (!currentSpace) throw new Error('');
  // A guest is shown by the name on their pass (the server reads it from there).
  const q = guestToken ? `?${new URLSearchParams({ guest: guestToken, pass: guestPass })}` : '';
  const { message } = await api('POST', `/api/spaces/${encodeURIComponent(currentSpace.id)}/chat${q}`, { text, ...(replyTo ? { replyTo } : {}), ...mentionsIn(text) });
  if (!message?.id) throw new Error('');
  return message;
}
// Stores the message and draws it here with that id; everyone else hears it from the server's live stream. Not taken:
// said in Chat's status line, the words put back in the box when it is empty, and sent no other way. `answers` is the message it
// replies to.
async function sendChatText(text, answers = null) {
  let stored = null;
  try {
    stored = await postChatMessage(text, answers?.id);
  } catch (err) {
    chatNotice(err.serverSaid ? `Not sent: ${err.message}` : 'Not sent. Try again.', true);
    const box = $('chat-input');
    if (box && !box.value) {
      box.value = text;
      if (answers && err.status !== 404 && !chatAbout.replying()) chatAbout.reply(answers); // a 404: what it answers is gone
      resizeChatInput();
    }
    return;
  }
  dropChatMessage(stored.id); // the live stream can bring it back before this answer: drawn once, as mine
  const entry = storedEntry(stored);
  // Its link's preview is asked for now (below): nothing is drawn under it until that answers.
  const asking = Boolean(entry.preview && !entry.preview.at && me?.key && me.role !== 'guest' && !guestToken);
  if (asking) entry.previewAsked = true;
  addEntry(entry, true);
  if (asking) askLinkPreview(entry);
}
function dropChatMessage(id) {
  chatMessageNode(id)?.remove();
  const at = chatLog.findIndex((e) => e.id === id);
  if (at >= 0) chatLog.splice(at, 1);
}
function dropSharedChat() {
  for (const el of [...($('messages')?.querySelectorAll('.message, .chat-line, .chat-closed-ask') || [])]) el.remove();
  chatLog.length = 0;
  chatAbout.gone();
  unread = 0;
  canvas.setBuiltinUnread('chat', 0);
}
// An owner, or a member marked moderator in this space.
function canModerateChat() {
  if (!currentSpace || currentSpace.isAside || !me || me.role === 'guest') return false;
  if (hasOwnerRights(me)) return true;
  return me.spaces?.[currentSpace.id]?.level === 'moderator';
}
// Who sees a message is the author's to change, both ways, on any stored message (plan-chat-model.md, decisions 3 and
// 9). Pictures are never stored and a guest's command echo stays on their page, so neither is a button; guests share
// one stored sender, so a guest never changes one.
function canChangeVisibility(entry) {
  if (!entry?.stored || entry.picture || !chatIdOk(entry.id)) return false;
  if (!me?.key || me.role === 'guest' || guestToken) return false;
  return entry.by === me.key;
}
// A reply goes to everyone, so it answers only what everyone sees: a message the server has, or a picture (GitHub #2305).
function canReplyTo(entry, state = entry?.visibility) {
  return Boolean(entry?.chat && state !== 'private' && chatIdOk(entry.id) && (entry.stored || entry.picture) && canDo('chat'));
}
// Your own words, for 15 minutes or until someone else replies (GitHub #2306; the server decides): editOffer's answer.
function editOfferOf(entry) {
  if (guestToken || !me?.key || me.role === 'guest' || !canDo('chat')) return null;
  const replies = chatLog.filter((e) => e.quote && e.quote.id === entry?.id && e.visibility !== 'private');
  return editOffer(entry, { me: me.key, now: Date.now() + chatClockAhead, replies });
}
// A shared message can be deleted by the person who sent it. A picture is never stored: the server holds it a short
// while and keeps who sent it for a day, so its sender or a moderator can still delete it for everyone.
function canDeleteChatEntry(entry) {
  if (!entry?.chat || !chatIdOk(entry.id)) return false;
  if (entry.picture) return Boolean(me?.key && me.role !== 'guest' && !guestToken && (entry.by === me.key || canModerateChat()));
  if (entry.visibility === 'private') return Boolean(me?.key && entry.by === me.key && me.role !== 'guest'); // only ever on its author's page
  if (canModerateChat()) return true;
  return Boolean(me?.key && entry.by === me.key && me.role !== 'guest');
}
// --- Clear… (plan-chat-clear.md, #166): clear messages by type, yours or everyone's ---------------------------------

// Drops held messages and pictures, and takes any still unread off Chat's number: the unread ones are the newest that
// were counted (addEntry), the last `unread` of them.
function dropChatEntries(gone) {
  if (!gone.length) return;
  chatMessagesGone(gone.map((e) => e.id));
  if (unread > 0) {
    const still = new Set(chatLog.filter((e) => e.counted).slice(-unread));
    const less = gone.filter((e) => still.has(e)).length;
    if (less) {
      unread = Math.max(0, unread - less);
      canvas.setBuiltinUnread('chat', unread);
    }
  }
  for (const entry of gone) {
    if (entry.id) dropChatMessage(entry.id);
    else {
      const at = chatLog.indexOf(entry);
      if (at >= 0) chatLog.splice(at, 1);
    }
  }
}
// Whether this person may clear at all: signed in, not a guest, in a space or an aside (their own there: nobody runs its chat).
function canClearChat() {
  return Boolean(me?.key && me.role !== 'guest' && !guestToken && currentSpace);
}
// How a type reads: its line in Clear… (name, icon, colour) and the word in its sentences ("the AI messages").
// A module reads as its shown name; one this space no longer has reads as its command ("/t").
function clearLook({ type, module, command }) {
  if (type === 'chat') return { label: 'Chat messages', icon: 'comment', noun: 'chat' };
  if (type === 'ai') return { label: 'AI', icon: 'robot', tint: 'gold', noun: 'AI' };
  if (type === 'all') return { label: 'All of them', icon: 'layer-group', noun: '' };
  const m = canvas.list().find((x) => x.id === module);
  const icon = m && /^[a-z0-9-]{1,40}$/.test(m.icon || '') ? m.icon : 'terminal';
  const name = m?.name || (command ? `/${command}` : '');
  return { label: name || module, icon, tint: m && canvas.colorOf ? canvas.colorOf(module) : null, noun: name };
}
const messagesWord = (n) => (n === 1 ? 'message' : 'messages');
// Clears one type, for this person ('mine') or for everyone ('everyone'), on the server, then here, then tells the
// call (the server tells it too; a page that already dropped them finds nothing). Throws the server's refusal, which
// the confirm shows in its place.
async function clearChatMessages({ type, module }, scope) {
  if (!canClearChat()) return;
  const q = new URLSearchParams({ type, scope });
  if (type === 'module') q.set('module', module);
  await api('DELETE', `/api/spaces/${encodeURIComponent(currentSpace.id)}/chat/messages?${q}`);
  const by = me.key;
  const gone = chatLog.filter((e) => (ofClearType(e, type, module) && inClearScope(e, scope, by)) || clearTakesPicture(e, { type, scope, by }));
  dropChatEntries(gone);
}
// Clear…'s list, then the confirm with the count (decisions 5 and 9). A member clears their own; a moderator, an owner
// or an admin picks theirs or everyone's. Opened from Chat's "..." (#chat-more), in the same menu.
function openClearChatMenu(button) {
  const moderator = canModerateChat();
  const choices = clearChoices(chatLog, { by: me?.key, moderator });
  if (!choices.length) return;
  const entries = [];
  for (const choice of choices) {
    const look = clearLook(choice);
    if (choice.type === 'all') entries.push({ divider: true });
    entries.push({ icon: look.icon, tint: look.tint, label: look.label, badge: moderator ? choice.everyone : choice.mine, onPick: () => confirmClearChat(button, choice, moderator) });
  }
  openHostMenu(button, entries);
}
function confirmClearChat(button, choice, moderator) {
  const { noun } = clearLook(choice);
  const what = noun ? `${noun} ` : '';
  if (!moderator) {
    openConfirmMenu(button, {
      icon: 'eraser',
      confirm: `Clear your ${choice.mine} ${what}${messagesWord(choice.mine)}?`,
      armed: true,
      fail: 'They could not be cleared.',
      onConfirm: () => clearChatMessages(choice, 'mine'),
    });
    return;
  }
  openConfirmMenu(button, {
    icon: 'eraser',
    confirm: choice.type === 'all' ? 'Clear all the messages?' : `Clear the ${what}messages?`,
    armed: true,
    fail: 'They could not be cleared.',
    choices: [
      { label: `Clear yours (${choice.mine})`, disabled: !choice.mine, onConfirm: () => clearChatMessages(choice, 'mine') },
      { label: `Clear everyone's (${choice.everyone})`, hint: 'Private messages of others stay.', onConfirm: () => clearChatMessages(choice, 'everyone') },
    ],
  });
}
// Someone cleared messages by type (chat-clear-some, the server's word on the live stream): drop each listed id held
// here, and for chat or all the matching pictures (clearNoticeTakes). Someone else's clear of everyone's adds one line,
// not stored and not counted (decision 9), once.
const heardClears = new Map();
function applyClearNotice(data) {
  if (!canDo('chatRead') || !currentSpace) return;
  const by = typeof data.by === 'string' ? data.by : '';
  if (!by) return;
  const scope = data.scope === 'everyone' ? 'everyone' : data.scope === 'mine' ? 'mine' : '';
  const type = ['chat', 'ai', 'module', 'all'].includes(data.clearType) ? data.clearType : '';
  if (!scope || !type) return;
  const module = type === 'module' && typeof data.module === 'string' ? data.module : '';
  const ids = new Set((Array.isArray(data.ids) ? data.ids : []).filter(chatIdOk));
  const command = chatLog.find((e) => ids.has(e.id) && e.command)?.command || '';
  const gone = chatLog.filter((e) => clearNoticeTakes(e, { ids, type, scope, by }));
  dropChatEntries(gone);
  if (scope !== 'everyone' || by === me?.key) return;
  const now = Date.now();
  for (const [k, at] of heardClears) if (now - at > 10000) heardClears.delete(k);
  const key = `${by}|${type}|${module}`;
  if (heardClears.has(key)) return;
  heardClears.set(key, now);
  const who = String(data.who || '').trim() || 'Someone';
  const { noun } = clearLook({ type, module, command });
  // Told in the status area, not as a line in the list: the messages are gone from it already.
  chatNotice(type === 'all' ? `${who} cleared all the messages.` : noun ? `${who} cleared the ${noun} messages.` : `${who} cleared some messages.`);
}
// --- end Clear… ---

// Called once per join, after the canvas is up but before anything live has
// arrived -- fills #messages with whatever this space already said, so it
// reads as "still here" rather than the chat looking wiped on every rejoin.
async function renderChatHistory(spaceId) {
  paintMentions(); // this space's, not the last one's
  let history;
  let serverCleared = 0;
  try {
    const got = await fetchChatHistory(spaceId);
    history = got.messages;
    serverCleared = got.clearedAt;
  } catch {
    // An old copy kept in this browser: public, and not a button (the server may not have it).
    history = loadChatHistory(spaceId).map((m) => ({ ...storedEntry(m), stored: false }));
  }
  if (currentSpace?.id !== spaceId) return; // the chat moved on while this loaded (another space)
  const cleared = Math.max(chatClearedAt(spaceId), serverCleared);
  history = history.filter((e) => new Date(e.at).getTime() > cleared);
  // Anything live that arrived while this was loading is already there, so the history goes above it.
  const fragment = document.createDocumentFragment();
  for (const entry of history) {
    if (entry.id && chatMessageNode(entry.id)) continue;
    entry.chat = true;
    chatLog.push(entry);
    const el = messageEl(entry, ownEntry(entry));
    el.classList.add('history');
    fragment.appendChild(el);
  }
  // Everything above this line was said before you opened the call just
  // now; everything below it is happening live. Only worth marking when
  // there's actually old chat to separate from the new.
  if (history.length) {
    const divider = document.createElement('div');
    divider.className = 'chat-line chat-session-divider';
    divider.textContent = 'You opened Chat';
    fragment.appendChild(divider);
    $('messages').prepend(fragment);
    $('messages').scrollTop = $('messages').scrollHeight;
  }
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// Markdown to safe HTML: headings, **bold**, *italic*/_italic_, `code`, fenced code, - and 1. lists, > quotes
// (what replyToEntry() quotes with), [text](url) and bare links. The one shared implementation every module
// (and now Chat) uses, in /sdk/host.js -- loaded on this page already for the modules it hosts in the page.
function renderMarkup(text) {
  return window.hostText.markdown(text);
}

function iconButton(icon, title, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'sdk-icon-btn btn-quiet btn-small';
  b.dataset.tip = title;
  b.setAttribute('aria-label', title);
  b.innerHTML = `<i class="fa-solid fa-${icon} fa-fw" aria-hidden="true"></i>`;
  b.addEventListener('click', onClick);
  return b;
}

function flashIcon(btn, icon) {
  const i = btn.querySelector('i');
  const was = i.className;
  i.className = `fa-solid fa-${icon} fa-fw`;
  setTimeout(() => (i.className = was), 1200);
}

function saveBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name || 'picture.png';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

async function toPng(blob) {
  const bmp = await createImageBitmap(blob);
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  c.getContext('2d').drawImage(bmp, 0, 0);
  bmp.close();
  return new Promise((resolve) => c.toBlob(resolve, 'image/png'));
}

async function copyEntry(entry, btn) {
  try {
    if (entry.picture) {
      const blob = await pictureBlob(entry);
      if (!blob) {
        chatNotice(PICTURE_GONE, true);
        return;
      }
      const png = blob.type === 'image/png' ? blob : await toPng(blob);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
    } else {
      await navigator.clipboard.writeText(entry.text);
    }
    if (btn) flashIcon(btn, 'check');
  } catch (err) {
    chatNotice(`copy: ${err.message}`, true);
  }
}

// Who wrote a message, in a line of words (a reply's quote, the saved chat): an agent with whose it is.
const whoInWords = (entry) => (entry.agent === true ? agentName({ displayName: entry.who, onBehalfOf: entry.onBehalfOf }) : entry.who);

// Reply: the line above the box says which message (chat-about.js); what was being typed stays. A reply is for everyone.
function replyToEntry(entry) {
  if (!canReplyTo(entry)) return;
  if (chatInput.view() !== 'discussion') chatInput.setView('discussion');
  chatAbout.reply(entry);
}
// Edit: its words in the box, with the same line above it.
function editEntry(entry) {
  if (!editOfferOf(entry)?.can) return;
  chatAbout.edit(entry);
  const list = $('messages');
  const node = chatMessageNode(entry.id);
  if (!node) return;
  const at = node.getBoundingClientRect();
  const sight = list.getBoundingClientRect();
  if (at.top < sight.top || at.bottom > sight.bottom) list.scrollTop += at.top - sight.top - sight.height / 2;
}
async function saveEdit(entry, text) {
  if (!currentSpace) throw new Error('');
  const { message } = await api('PATCH', `/api/spaces/${encodeURIComponent(currentSpace.id)}/chat/${entry.id}`, { text, ...mentionsIn(text) });
  applyEdit(entry, message);
  if (!entry.preview || entry.preview.at || entry.visibility === 'private') return;
  entry.previewAsked = true; // a link it did not have: its page is read, as for a new message
  paintLinkBox(entry);
  askLinkPreview(entry);
}
// New words on a message held here (my own edit, or the chat-edited notice): its body drawn again, and every quote of it.
function applyEdit(entry, m) {
  entry.text = String(m.text || '');
  entry.edited = Number.isFinite(m.edited);
  const mentions = mentionsOf(m.mentions);
  if (mentions.length) entry.mentions = mentions; else delete entry.mentions;
  const preview = cleanPreview(m.preview);
  if (preview?.url !== entry.preview?.url) {
    if (preview) entry.preview = preview; else delete entry.preview;
    delete entry.kept;
    entry.previewAsked = false;
  }
  repaintBody(entry);
  requote(entry.id, entry);
}
function applyEditedNotice(data) {
  if (!canDo('chatRead') || typeof data.text !== 'string') return;
  const entry = chatLog.find((e) => e.id === data.id && !e.picture && !e.kind);
  if (entry) applyEdit(entry, data);
}
// Draws the words again in place, so the buttons, the reactions and the focus beside them stay. A reader at the end stays there.
function repaintBody(entry) {
  const was = chatMessageNode(entry.id)?.querySelector(':scope > .message-main > .message-body');
  if (!was) return;
  const list = $('messages');
  const atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 4;
  was.replaceWith(messageEl(entry, ownEntry(entry)).querySelector(':scope > .message-main > .message-body'));
  if (atEnd) list.scrollTop = list.scrollHeight;
}
// What a message reads as where it is quoted: one line of plain words.
const quotedWords = (entry) => (entry.picture ? 'Sent a picture' : window.hostText.plain(stripSummaryMarkers(entry.text), { line: true }) || entry.text);
// The replies held here that answer `id` quote `entry` as it is now, or nothing (null). `also`: ids of replies that do, from the server.
function requote(id, entry, also = []) {
  for (const e of chatLog) {
    if (!e.quote || !(e.quote.id === id || also.includes(e.id))) continue;
    e.quote = entry ? quoteOf({ id, who: entry.kind === 'ai' ? 'AI' : entry.who, text: entry.picture ? 'Sent a picture' : entry.text, agent: entry.agent, onBehalfOf: entry.onBehalfOf }) : { id, gone: true };
    repaintBody(e);
  }
  chatAbout.repaint();
}
// Messages no longer there for everyone (deleted, cleared, made private): nothing quotes them, and nothing is written about them.
function chatMessagesGone(ids) {
  const gone = ids.filter(chatIdOk);
  for (const id of gone) requote(id, null);
  if (gone.length) chatAbout.gone(gone);
}
// Pressing a quote: to the message it quotes, marked for a moment.
function openQuoted(id) {
  const entry = chatLog.find((e) => e.id === id);
  const node = entry && chatMessageNode(id);
  if (!node) { chatNotice('That message is not on this page any more.'); return; }
  if (!node.getClientRects().length) chatInput.setView('discussion');
  jumpTo($('messages'), node);
}

// The messages here that name or answer me and that I have not seen (brand.js, waitingMentions; GitHub #2304): "@1" on Chat's place in the
// rail, the phone's tabs and the Layout menu, until each has been in sight.
function mentionsHere() {
  return currentSpace && !currentSpace.isAside && !guestMode ? waitingMentions(currentSpace.id) : [];
}
// Whether a message is in front of the reader: drawn, in the part of the list that shows, on a page in view, with nothing over it (Home, a
// page over the space, the Dashboard, a module).
function messageInSight(id) {
  const node = chatMessageNode(id);
  const doc = node?.ownerDocument;
  if (!node || doc.hidden || document.hidden || !node.getClientRects().length) return false;
  const at = node.getBoundingClientRect();
  const list = $('messages').getBoundingClientRect();
  const top = Math.max(at.top, list.top);
  const bottom = Math.min(at.bottom, list.bottom);
  if (bottom - top < Math.min(at.height, 24)) return false;
  return Boolean(doc.elementFromPoint((Math.max(at.left, list.left) + Math.min(at.right, list.right)) / 2, (top + bottom) / 2)?.closest('.message') === node);
}
function lookForMentions() {
  const seen = mentionsHere().filter((n) => messageInSight(n.about.message));
  if (seen.length) seeMentions(seen.map((n) => n.id));
}
let mentionsTimer = null; // only while some wait: whatever uncovers the message, it is noticed
function paintMentions() {
  const here = mentionsHere();
  canvas.setBuiltinNamed('chat', here.length, waitingWords(here));
  syncRail();
  clearInterval(mentionsTimer);
  mentionsTimer = here.length ? setInterval(lookForMentions, 300) : null;
}
document.addEventListener('app:mentions', paintMentions);
// To one message of a space's chat, entering the space when I am not in it: from the bell, a toast, Home or the address.
async function openChatAt(spaceId, messageId) {
  if (!entered || currentSpace?.id !== spaceId) await joinInvitedSpace(spaceId, 'module'); // not onto its Dashboard
  if (!entered || currentSpace?.id !== spaceId) return;
  returnToCanvas();
  hideDashboard();
  if (!canDo('chatRead')) return;
  toggleChat(true);
  canvas.showBuiltin('chat'); // open already, behind another view on a phone
  for (let i = 0; i < 50 && currentSpace?.id === spaceId && !chatMessageNode(messageId); i += 1) await new Promise((done) => { setTimeout(done, 100); }); // the history is still on its way
  if (currentSpace?.id !== spaceId) return;
  openQuoted(messageId);
  const opened = waitingMentions(spaceId).filter((n) => n.about.message === messageId);
  if (opened.length && chatMessageNode(messageId)) seeMentions(opened.map((n) => n.id)); // gone to on purpose: seen, a toast over it or not
}
document.addEventListener('app:open-chat', (event) => {
  const { space, message } = event.detail || {};
  if (!space || !chatIdOk(message)) return;
  event.preventDefault();
  closePageOver();
  openChatAt(space, message);
});
const chatAddress = (search, hash) => {
  const space = new URLSearchParams(search).get('chat') || '';
  const m = /^#message-([A-Za-z0-9_-]{1,64})$/.exec(hash);
  return m && /^[A-Za-z0-9_-]{1,64}$/.test(space) ? { space, message: m[1] } : null;
};

// A message's time ("7:40 AM"), beside its name; the menu's heading has the day too (messageStamp).
function messageTime(at) {
  const d = at instanceof Date ? at : new Date(at);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function messageStamp(at) {
  const d = at instanceof Date ? at : new Date(at);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${messageTime(d)}`;
}

function senderKey(entry) {
  if (entry?.by) return entry.by;
  if (entry?.who && me?.displayName === entry.who) return me.key;
  for (const [key, user] of presenceUsers) {
    if (user?.displayName === entry.who) return key;
  }
  return '';
}

function messagePortrait(name, kind, icon, by) {
  const el = document.createElement('span');
  el.className = 'message-portrait';
  el.setAttribute('aria-hidden', 'true');
  const safe = /^[a-z0-9-]{1,40}$/.test(icon || '') ? icon : (kind === 'ai' ? 'robot' : '');
  if (safe) el.classList.add('message-portrait-icon'); // a command's or the AI's icon, in its colour (data-tint on the message)
  if (safe) {
    el.innerHTML = `<i class="fa-solid fa-${safe} fa-fw"></i>`;
    return el;
  }
  if (by) {
    const img = document.createElement('img');
    img.className = 'message-portrait';
    img.alt = '';
    img.src = spacePortraitUrl(by);
    img.onerror = () => {
      img.onerror = null;
      img.src = imgUrl(by, 'profile');
    };
    return img;
  }
  el.textContent = String(name || '?').trim().charAt(0).toUpperCase() || '?';
  return el;
}

// A chat message (the design system's Chat messages, "Page"). Everyone else's: the face, then the name and time over the words, on
// the page with no box. The person's own (.own): the words in a quiet bubble on the right, no face, the name kept for a screen
// reader. chat-list.js says which message starts a run (data-first); the rest of the run shows only its words. The buttons
// (.message-acts: the time, Reply, More) show on hover, on keyboard focus and after a tap.
// `tint` is the colour of a command's module, or gold for the AI (plan-chat-model.md, decision 18), on the portrait's icon.
// `command` ("/n") follows the name. data-vis says private or public; data-in which of Chat's views shows it (viewOf: private
// in the Assistant, the person's own shared command or answer in both, else the Discussion). Only a shared answer carries the
// mark that everyone sees it; Share and Make private are in More.
function frameMessage({ name, at, visibility = 'public', kind, icon, by, body, entry, tint, command }) {
  const el = document.createElement('div');
  el.className = 'message';
  if (kind === 'own' || kind === 'you') el.classList.add('own');
  if (kind === 'ai' || kind === 'you' || kind === 'command') el.classList.add('private-ai');
  if (kind === 'ai') el.classList.add('msg-ai');
  if (entry?.picture) el.dataset.pic = '';
  if (/^(gold|blue|green|teal|purple|red|orange|pink)$/.test(tint || '')) el.dataset.tint = tint;
  const atMs = at instanceof Date ? at.getTime() : new Date(at).getTime();
  if (Number.isFinite(atMs)) el.dataset.at = String(atMs);
  // Who a run is by (chat-list.js): the account and the name (guests share one account). A command or an answer stands alone.
  el.runWho = `${entry?.by || ''}|${name || ''}`;
  el.runAlone = kind === 'ai' || kind === 'command' || kind === 'you';
  const say = (cls, text) => {
    const s = document.createElement('span');
    s.className = cls;
    s.textContent = text;
    return s;
  };
  const main = document.createElement('div');
  main.className = 'message-main';
  const head = document.createElement('div');
  head.className = 'message-head';
  head.append(say('message-name', name || 'someone'));
  // An agent's post: the name it was posted under, then whose agent it is ("Thomas's agent"; the server says it, never the name).
  if (entry && entry.agent === true) head.append(say('sdk-status activity-agent message-agent', agentMark(entry)));
  if (command) head.append(say('message-command', command));
  if (messageTime(at)) head.append(say('message-when', messageTime(at)));
  let state = visibility === 'private' ? 'private' : 'public';
  const mine = Boolean(me?.key && entry?.by === me.key);
  const canChange = canChangeVisibility(entry);
  const shared = document.createElement('span');
  shared.className = 'message-shared';
  shared.setAttribute('role', 'img');
  shared.setAttribute('aria-label', 'Shared with everyone');
  shared.dataset.tip = 'Shared with everyone';
  shared.innerHTML = '<i class="fa-solid fa-users fa-fw" aria-hidden="true"></i>';
  head.append(shared);
  const replyBtn = iconButton('reply', 'Reply', () => { el.classList.remove('is-open'); replyToEntry(entry); });
  const paintVis = () => {
    replyBtn.hidden = !canReplyTo(entry, state);
    el.dataset.vis = state;
    el.dataset.in = viewOf({ visibility: state, kind, mine });
    shared.hidden = !(kind === 'ai' && state === 'public');
  };
  paintVis();
  el.repaintVis = (v) => { state = v === 'private' ? 'private' : 'public'; paintVis(); if (entry) paintReactionsOn(el, entry); };
  // Who sees it is the author's to flip, and nothing else (decision 3): PATCH, then repaint here. On a refusal nothing
  // changes and Chat's status line says why.
  const flipTo = async (next) => {
    if (!await setMessageVisibility(entry, next)) return;
    el.repaintVis(next);
  };
  const more = iconButton('ellipsis-vertical', 'More', (event) => {
    event.stopPropagation();
    const items = [
      ...(messageStamp(at) ? [{ heading: messageStamp(at) }] : []),
      { icon: 'copy', label: 'Copy', onPick: () => copyEntry(entry) },
      ...(canReplyTo(entry, state) ? [{ icon: 'reply', label: 'Reply', onPick: () => replyToEntry(entry) }] : []),
    ];
    const edit = editOfferOf(entry);
    if (edit) items.push({ icon: 'pen', label: 'Edit', hint: edit.hint, disabled: !edit.can, onPick: () => editEntry(entry) });
    // React (plan-chat-reactions.md): the environment's first six, then More reactions... in the shared picker.
    if (canReactTo(entry, state)) items.push(reactMenuItem(entry, more));
    // Share (GitHub #203): the author's private message, made public, shows in everyone's Discussion; an Assistant
    // one stays in their Assistant too. Make private takes a public one back.
    if (canChange && state === 'private') {
      items.push({
        icon: 'users',
        label: 'Share',
        hint: `Everyone in this ${word('space')} sees it in ${$('chat-view-discussion')?.querySelector('.mf-word')?.textContent || 'Discussion'}`,
        onPick: () => flipTo('public'),
      });
    } else if (canChange) items.push({ icon: 'user', label: 'Make private', onPick: () => flipTo('private') });
    // Send to... (plan-object-handoff.md): only where something here can take what the message is.
    if (entry?.chat && chatInput.canSendTo(entry)) items.push({ icon: 'share', label: 'Send to...', onPick: () => chatInput.sendTo(entry, more) });
    if (!entry?.chat || canDeleteChatEntry(entry)) {
      items.push({ icon: 'trash', label: 'Delete', danger: true, onPick: () => deleteMessage(el, entry) });
    }
    openHostMenu(more, items);
  });
  more.setAttribute('aria-haspopup', 'menu');
  const acts = document.createElement('div');
  acts.className = 'message-acts';
  if (messageTime(at)) acts.append(say('message-when', messageTime(at)));
  acts.append(replyBtn, more);
  main.append(head, body, acts);
  el.append(messagePortrait(name, kind, icon, by), main);
  return el;
}

async function deleteMessage(el, entry) {
  if (!currentSpace) return;
  const space = `/api/spaces/${encodeURIComponent(currentSpace.id)}`;
  if (entry?.chat) {
    if (!canDeleteChatEntry(entry)) return;
    // A picture too: the server keeps who sent it, and tells everyone (chat-delete) as for a message.
    try {
      const q = guestToken ? `?guest=${encodeURIComponent(guestToken)}` : '';
      await api('DELETE', `${space}/chat/${entry.id}${q}`);
    } catch (err) {
      chatNotice(err.message || 'Could not delete that.', true);
      return;
    }
    dropChatMessage(entry.id);
    chatMessagesGone([entry.id]);
    return;
  }
  el.remove();
}

// A message or a picture deleted (the chat-delete notice, the server's word on the live stream).
function applyDeleteNotice(data) {
  dropChatMessage(data.id);
  chatMessagesGone([data.id]);
}

// Make a stored message public or private (plan-chat-model.md, decision 9). True when the server took it. The others
// hear it from the server (chat-visibility), as with a delete.
async function setMessageVisibility(entry, visibility) {
  if (!currentSpace || !entry?.stored || !chatIdOk(entry.id)) return false;
  try {
    const { message } = await api('PATCH', `/api/spaces/${encodeURIComponent(currentSpace.id)}/chat/${entry.id}`, { visibility });
    entry.visibility = message?.visibility === 'private' ? 'private' : 'public';
    if (entry.visibility === 'private') chatMessagesGone([entry.id]); else requote(entry.id, entry);
    if (message?.question && entry.kind === 'ai') entry.question = { who: String(message.question.who || ''), text: String(message.question.text || '') };
    return entry.visibility === visibility;
  } catch (err) {
    chatNotice(err.message || 'Could not change who sees that.', true);
    return false;
  }
}

// A message someone made public or private (the chat-visibility notice, the server's word on the live stream). Made
// public: drawn where its time places it, and it counts as unread while Chat is closed (decision 10). Made private:
// gone from this page, but for its author.
function applyVisibilityNotice(data) {
  if (!chatIdOk(data.id) || !canDo('chatRead') || !currentSpace || currentSpace.isAside) return;
  const have = chatLog.find((e) => e.id === data.id);
  const replies = Array.isArray(data.replies) ? data.replies : [];
  if (data.visibility === 'private') {
    chatMessagesGone([data.id]);
    if (!have) return;
    if (have.by === me?.key) { have.visibility = 'private'; chatMessageNode(data.id)?.repaintVis?.('private'); return; }
    dropChatMessage(data.id);
    return;
  }
  if (data.visibility !== 'public' || !data.message || data.message.id !== data.id) return;
  if (have) {
    have.visibility = 'public';
    have.reactions = cleanReactions(data.message.reactions);
    chatMessageNode(data.id)?.repaintVis?.('public');
    requote(data.id, have, replies);
    return;
  }
  requote(data.id, storedEntry({ ...data.message, visibility: undefined }), replies);
  // A shared AI answer comes in the notice without its pointers (it goes to everyone alike); the ones this reader can open
  // come from the list, whoever asked.
  if (data.message.kind === 'ai') {
    const spaceId = currentSpace.id;
    fetchChatHistory(spaceId).then(({ messages }) => {
      if (!currentSpace || currentSpace.id !== spaceId || chatLog.some((e) => e.id === data.id)) return;
      const found = messages.find((e) => e.id === data.id);
      if (found && found.visibility === 'public') addEntry(found, false);
    }).catch(() => {});
    return;
  }
  const entry = storedEntry({ ...data.message, visibility: undefined });
  addEntry(entry, entry.by === me?.key);
}

// --- reactions on a message (plan-chat-reactions.md, GitHub #2197) ---------------------------------------------------------
// A reaction is the emoji and its label, kept on the message with who gave it (entry.reactions: [{ glyph, label, by: [{ key, who }] }]).
// Only a message everyone sees has them. React is in More: the environment's first six (chatEmojiList, the call's tray list), then
// More reactions... in the shared picker. The chips sit under the words; one press adds yours or takes it off. The server counts and
// tells every page (chat-reactions, the message's whole list), and this page draws from that, so two people pressing at once leave no
// old row; with the stream down it draws from the server's answer.
const REACTION_MENU_SHOWN = 6;
const REACTION_WHO_NAMED = 10;
function cleanReactions(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const r of list.slice(0, 20)) {
    if (!r || typeof r.glyph !== 'string' || !r.glyph || r.glyph.length > 32 || !Array.isArray(r.by)) continue;
    const by = r.by.slice(0, 200).filter((p) => p && typeof p.key === 'string' && p.key).map((p) => ({ key: p.key.slice(0, 120), who: String(p.who || 'someone').slice(0, 80) }));
    if (by.length) out.push({ glyph: r.glyph, label: String(r.label || '').slice(0, 60) || r.glyph, by });
  }
  return out;
}
// My key on a message's reactions: the account's, or `guest:` and the id the stream's ready gave a guest.
function reactionKey() {
  if (!guestMode) return me?.key || '';
  const you = liveStream?.ready?.you;
  return you ? `guest:${you}` : '';
}
// Whether this person may add or take off a reaction here: Use reactions (the role) and Allow reactions (the switch).
function mayReact() {
  return Boolean(features.allowReactions && canDo('react') && canDo('chatRead') && currentSpace);
}
function canReactTo(entry, state = entry?.visibility) {
  return Boolean(entry && state !== 'private' && entry.kind !== 'command' && entry.chat && chatIdOk(entry.id) && !entry.local && mayReact() && chatEmojiList.length);
}
function reactionGiven(entry, glyph) {
  const key = reactionKey();
  return Boolean(key && (entry.reactions || []).some((r) => r.glyph === glyph && r.by.some((p) => p.key === key)));
}
// "Ana, Ben and you": the people who gave it, others in the order they gave it, you last and always named; over ten, "and 4 more".
function reactionWho(r, key) {
  const mine = Boolean(key && r.by.some((p) => p.key === key));
  const others = r.by.filter((p) => p.key !== key).map((p) => p.who);
  const shown = others.slice(0, mine ? REACTION_WHO_NAMED - 1 : REACTION_WHO_NAMED);
  const more = others.length - shown.length;
  const names = mine ? [...shown, 'you'] : shown;
  if (more > 0) return `${names.join(', ')} and ${more} more`;
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names.join('');
}
function reactMenuItem(entry, anchor) {
  const toggle = (glyph) => setReaction(entry, glyph, !reactionGiven(entry, glyph));
  return {
    icon: 'face-smile',
    label: 'React',
    items: () => {
      const rows = chatEmojiList.slice(0, REACTION_MENU_SHOWN).map((r) => ({ glyph: r.glyph, label: r.label, checked: reactionGiven(entry, r.glyph), onPick: () => toggle(r.glyph) }));
      if (chatEmojiList.length > REACTION_MENU_SHOWN) {
        rows.push({
          icon: 'ellipsis-vertical',
          label: 'More reactions...',
          onPick: () => setTimeout(() => openEmojiPicker({ anchor, list: chatEmojiList, label: 'React', onPick: (r) => toggle(r.glyph) }), 0), // after the menu's close gives its button the keyboard
        });
      }
      return rows;
    },
  };
}
async function setReaction(entry, glyph, on) {
  if (!currentSpace || !chatIdOk(entry.id) || !mayReact()) return;
  const q = guestToken ? `?${new URLSearchParams({ guest: guestToken, pass: guestPass })}` : '';
  const spaceId = currentSpace.id;
  try {
    const out = await api('PUT', `/api/spaces/${encodeURIComponent(spaceId)}/chat/${entry.id}/reaction${q}`, { glyph, on });
    if (chatStream !== 'live' && currentSpace?.id === spaceId && Array.isArray(out?.reactions)) setEntryReactions(entry, out.reactions);
  } catch (err) {
    chatNotice(err.serverSaid ? err.message : 'Could not change that reaction. Try again.', true);
  }
}
// The server's word on a message's reactions (the chat-reactions notice): the whole list, drawn again.
function applyReactionsNotice(data) {
  if (!canDo('chatRead') || !currentSpace) return;
  const entry = chatLog.find((e) => e.id === data.id);
  if (!entry || entry.visibility === 'private') return;
  setEntryReactions(entry, data.reactions);
}
function setEntryReactions(entry, list) {
  const next = cleanReactions(list);
  if (JSON.stringify(next) === JSON.stringify(entry.reactions || [])) return;
  entry.reactions = next;
  const node = chatMessageNode(entry.id);
  if (node) paintReactionsOn(node, entry);
}
// The row of chips under the words (public messages only; none when there are no reactions). A pressed chip is yours. Where this
// person may not react, a plain tag: the same words and tooltip, nothing to press. After a press focus stays on the chip, or goes
// to More when the chip went.
function paintReactionsOn(el, entry) {
  const main = el.querySelector(':scope > .message-main');
  if (!main) return;
  const had = main.querySelector(':scope > .message-reactions');
  const list = entry.visibility === 'private' ? [] : (entry.reactions || []);
  const focused = had && had.contains(document.activeElement) ? document.activeElement.dataset.glyph : null;
  if (!list.length) {
    had?.remove();
    if (focused !== null) main.querySelector(':scope > .message-acts > [aria-haspopup]')?.focus();
    return;
  }
  const key = reactionKey();
  const may = canReactTo(entry);
  const row = document.createElement('div');
  row.className = 'message-reactions';
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', 'Reactions');
  for (const r of list) {
    const count = r.by.length;
    const mine = Boolean(key && r.by.some((p) => p.key === key));
    // The chip names the reaction by its label, and the count: "Thumbs up, 3". Someone else's reaction is not read out apart from it.
    const chip = document.createElement(may ? 'button' : 'span');
    chip.className = 'sdk-chip-tag';
    chip.dataset.glyph = r.glyph;
    chip.setAttribute('aria-label', `${r.label}, ${count}`);
    chip.dataset.tip = `${r.label}: ${reactionWho(r, key)}`;
    if (chip.tagName === 'BUTTON') {
      chip.type = 'button';
      chip.setAttribute('aria-pressed', String(mine));
      // A hold shows who and must not press: a touch held as long as the tooltip waits is not a press.
      let down = 0;
      chip.addEventListener('pointerdown', (e) => { down = e.pointerType === 'touch' ? performance.now() : 0; });
      chip.addEventListener('click', (e) => {
        if (down && performance.now() - down > 450) { e.preventDefault(); down = 0; return; }
        setReaction(entry, r.glyph, !mine);
      });
    } else {
      chip.tabIndex = 0; // the keyboard still reaches the tooltip
      chip.setAttribute('role', 'img');
    }
    const g = document.createElement('span');
    g.className = 'sdk-chip-glyph';
    g.setAttribute('aria-hidden', 'true');
    g.textContent = r.glyph;
    const n = document.createElement('span');
    n.className = 'sdk-badge';
    n.setAttribute('aria-hidden', 'true');
    n.textContent = String(count);
    chip.append(g, n);
    row.append(chip);
  }
  if (had) had.replaceWith(row);
  else main.insertBefore(row, main.querySelector(':scope > .message-acts'));
  if (focused !== null) (row.querySelector(`[data-glyph="${CSS.escape(focused)}"]`) || main.querySelector(':scope > .message-acts > [aria-haspopup]'))?.focus();
}
// --- end reactions on a message ---

// --- links in Chat (plan-chat-links.md, GitHub #158) ------------------------------------------------------------------
// An ordinary message's first link, kept as the message's `preview`. Once read (the keeper's Fetch link previews on),
// a box under the text: the picture, the title as the link, the site, the description; else one line with the site.
// Either way Keep, for someone who may add to the keeper (decision 10), or "Kept by <name>" once kept (decision 11).
// The box wears the keeper's colour on its edge and icon only; the message stays its author's. No keeper on in the
// space: nothing under the link (decision 9).
let chatLinkKeeper = null; // { module, name, may } from GET .../actions, or null
async function loadLinkKeeper(spaceId) {
  chatLinkKeeper = null;
  if (!spaceId || !canDo('chatRead')) return;
  try {
    const q = guestToken ? `?guest=${encodeURIComponent(guestToken)}` : '';
    const { actions } = await api('GET', `/api/spaces/${encodeURIComponent(spaceId)}/actions${q}`);
    if (!currentSpace || currentSpace.id !== spaceId) return;
    chatLinkKeeper = linkKeeper(actions);
  } catch {
    chatLinkKeeper = null;
  }
  for (const entry of chatLog) if (entry.preview) paintLinkBox(entry);
}
function linkKeeperLook(moduleId) {
  const m = canvas.list().find((x) => x.id === moduleId);
  const name = m?.name || (chatLinkKeeper?.module === moduleId ? chatLinkKeeper.name : '') || moduleId;
  return { icon: m && /^[a-z0-9-]{1,40}$/.test(m.icon || '') ? m.icon : 'link', tint: canvas.colorOf ? canvas.colorOf(moduleId) : null, name };
}
function linkBox(entry) {
  const p = entry.preview;
  if (!p || !p.url || !currentSpace || currentSpace.isAside) return null;
  const moduleId = p.module || chatLinkKeeper?.module || '';
  if (!moduleId) return null; // no keeper here (decision 9)
  const read = Boolean(p.at);
  if (!read && entry.previewAsked) return null; // its author's page is asking for it now
  const look = linkKeeperLook(moduleId);
  const box = document.createElement('div');
  box.className = read ? 'chat-link' : 'chat-link chat-link-plain';
  if (/^(gold|blue|green|teal|purple|red|orange|pink)$/.test(look.tint || '')) box.dataset.tint = look.tint;
  const site = siteName(p.url);
  if (read && p.image && chatIdOk(entry.id)) {
    const img = document.createElement('img');
    img.className = 'chat-link-img';
    img.alt = '';
    img.loading = 'lazy';
    const q = guestToken ? `?guest=${encodeURIComponent(guestToken)}` : '';
    img.src = `/api/spaces/${encodeURIComponent(currentSpace.id)}/chat/${entry.id}/image${q}`; // never the page's own address
    img.addEventListener('error', () => img.remove()); // left out, not shown broken
    box.appendChild(img);
  }
  const text = document.createElement('div');
  text.className = 'chat-link-text';
  if (read) {
    const title = document.createElement('a');
    title.className = 'chat-link-title';
    title.href = p.url;
    title.target = '_blank';
    title.rel = 'noopener noreferrer';
    title.textContent = p.title || site || p.url;
    text.appendChild(title);
  }
  const line = document.createElement('div');
  line.className = 'chat-link-site';
  const icon = document.createElement('i');
  icon.className = `fa-solid fa-${look.icon} fa-fw chat-link-icon`;
  icon.setAttribute('aria-hidden', 'true');
  const siteEl = document.createElement('span');
  siteEl.className = 'chat-link-site-name';
  siteEl.textContent = site || p.url;
  line.append(icon, siteEl);
  const keep = linkKeepEl(entry, look);
  if (keep) line.appendChild(keep);
  if (read && p.description) {
    const desc = document.createElement('p');
    desc.className = 'chat-link-desc';
    desc.textContent = p.description;
    text.append(desc);
  }
  text.appendChild(line);
  box.appendChild(text);
  return box;
}
// Keep, its waiting line, or who kept it; null when this person may not keep and nobody has.
function linkKeepEl(entry, look) {
  if (entry.kept) {
    const s = document.createElement('span');
    s.className = 'chat-link-kept';
    s.textContent = `Kept by ${entry.kept.who}`;
    return s;
  }
  if (!chatLinkKeeper?.may || !entry.stored || !chatIdOk(entry.id)) return null;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn btn-quiet btn-small chat-link-keep';
  b.textContent = 'Keep';
  b.dataset.tip = `Keep this link in ${look.name}`;
  b.addEventListener('click', () => keepLink(entry, b));
  return b;
}
// A body that gets a card under its words: the words into a block of their own and the body a column (.message-stack,
// style.css), so the card sits one gap under them and nothing stacks a margin on that gap.
function stackBody(body) {
  if (body.classList.contains('message-stack')) return;
  const words = document.createElement('div');
  words.append(...body.childNodes);
  if (words.childNodes.length) body.append(words);
  body.classList.add('message-stack');
}
function paintLinkBox(entry) {
  const node = chatMessageNode(entry.id);
  const body = node?.querySelector(':scope > .message-main > .message-body');
  if (!body) return;
  const had = body.querySelector(':scope > .chat-link');
  const box = linkBox(entry);
  if (had && box) had.replaceWith(box);
  else if (had) had.remove();
  else if (box) { stackBody(body); body.appendChild(box); }
}
// Keep (decision 4): the server saves the stored link into the keeper as this person and marks the message kept at
// once (its bus request may still wait for the keeper to be open), so this page reads "Kept by" from its answer, and
// everyone else hears it from the server (chat-kept).
// Answers the server's answer; throws its refusal. Send to... on the message keeps its link the same way.
async function keepStoredLink(entry) {
  if (!currentSpace || !chatIdOk(entry.id)) throw new Error('That link can no longer be kept.');
  const q = guestToken ? `?guest=${encodeURIComponent(guestToken)}` : '';
  const out = await api('POST', `/api/spaces/${encodeURIComponent(currentSpace.id)}/chat/${entry.id}/keep${q}`);
  const kept = cleanKept(out?.message?.kept);
  if (kept) entry.kept = kept;
  paintLinkBox(entry);
  return out;
}
async function keepLink(entry, btn) {
  if (!currentSpace || !chatIdOk(entry.id)) return;
  btn.disabled = true;
  try {
    await keepStoredLink(entry);
    if (!entry.kept) btn.disabled = false;
  } catch (err) {
    btn.disabled = false;
    chatNotice(err.message || 'Could not keep that.', true);
  }
}
// The author's page asks for its new message's preview (decision 7); the server tells everyone else on the live stream.
async function askLinkPreview(entry) {
  let message = null;
  try {
    ({ message } = await api('POST', `/api/spaces/${encodeURIComponent(currentSpace.id)}/chat/${entry.id}/preview`));
  } catch {
    message = null;
  }
  entry.previewAsked = false;
  const preview = cleanPreview(message?.preview);
  if (preview?.at && !entry.preview?.at && preview.url === entry.preview?.url) entry.preview = preview;
  paintLinkBox(entry);
}
// chat-preview and chat-kept (the server's word on the live stream): the first copy only (previewNoticeTakes,
// keptNoticeTakes in chat-input.js).
function applyLinkNotice(data) {
  if (!canDo('chatRead') || !currentSpace) return;
  const entry = chatLog.find((e) => e.id === data.id && !e.picture);
  if (!entry) return;
  if (data.type === 'chat-preview') {
    if (!previewNoticeTakes(entry, data)) return;
    entry.preview = cleanPreview(data.preview);
    entry.previewAsked = false;
  } else {
    if (!keptNoticeTakes(entry, data)) return;
    entry.kept = cleanKept(data.kept);
  }
  paintLinkBox(entry);
}
// --- end links in Chat ---

// Whether a message is this person's own (its colour in the chat).
function ownEntry(entry) {
  if (entry.kind === 'ai') return false;
  // The name stands in only for an entry with no sender: an agent named like the person is not the person's own.
  if (entry.by) return Boolean(me?.key && entry.by === me.key);
  return entry.who === me?.displayName;
}

// One message, whatever it is: an ordinary message (its text, any {{summary:N}} left in an old copy removed, decision
// 16), a command's echo (the person, with the command's icon and colour), an AI answer ("AI", gold, its objects with
// Keep; public, "AI, for <name>" and the question quoted in one line, decision 11), or a picture.
function messageEl(entry, own) {
  entry.chat = true;
  if (entry.visibility !== 'private') entry.visibility = 'public';
  let body;
  // A guest's messages all share the sender `guest` (server): the name is the typed one with the guest mark once, shown as text.
  let name = entry.who;
  let look = null;
  if (entry.picture) {
    body = document.createElement('div');
    body.className = 'message-body text';
    const img = document.createElement('img');
    img.alt = entry.name || 'picture';
    img.dataset.tip = 'Open full size';
    img.addEventListener('click', () => window.open(img.src, '_blank'));
    // Fetched from the server, which holds it a short while: once it has gone, a plain line says so.
    img.addEventListener('error', () => {
      const gone = document.createElement('p');
      gone.className = 'message-picture-gone';
      gone.textContent = PICTURE_GONE;
      delete img.closest('.message')?.dataset.pic; // words again, so your own go back in their bubble
      img.replaceWith(gone);
    }, { once: true });
    img.src = entry.src;
    body.appendChild(img);
  } else if (entry.kind === 'ai') {
    look = chatInput.commandLook(entry);
    const quote = entry.visibility === 'public' && entry.question ? entry.question : null;
    if (quote) name = `AI, for ${quote.who}`;
    body = chatInput.answerBody(entry.text, entry.summaries, quote ? quote.text : '', { sent: entry.sent, used: entry.used, cut: entry.cut, numbered: entry.numbered, leftOut: entry.leftOut });
    if (quote) {
      const q = document.createElement('p');
      q.className = 'message-quote';
      q.textContent = quote.text.replace(/\s+/g, ' ').trim();
      q.dataset.tip = quote.text;
      body.prepend(q);
    }
  } else {
    body = document.createElement('div');
    body.className = 'message-body text';
    if (entry.kind === 'command') look = chatInput.commandLook(entry);
    body.innerHTML = renderMarkup(entry.kind ? entry.text : stripSummaryMarkers(entry.text));
    if (entry.mentions) markMentions(body, entry);
    if (entry.edited) {
      const mark = document.createElement('span');
      mark.className = 'message-edited';
      mark.textContent = 'Edited';
      const last = body.lastElementChild;
      if (last?.tagName === 'P') last.append(' ', mark); else body.append(mark); // at the end of the words, or under a list or code
    }
    if (entry.quote) {
      const quote = entry.quote.gone ? null : { who: whoInWords(entry.quote), text: quotedWords(entry.quote) };
      body.prepend(quoteButton({ quote, onOpen: () => openQuoted(entry.quote.id) }));
    }
    // The words a module attached to an /ai question: its label under the question, as text (the words stay on the server).
    if (entry.kind === 'command' && entry.attached && typeof entry.attached.label === 'string' && entry.attached.label) {
      const line = document.createElement('p');
      line.className = 'message-attached';
      line.textContent = `Attached: ${entry.attached.label}`;
      body.appendChild(line);
    }
    const link = entry.kind ? null : linkBox(entry);
    if (link) { stackBody(body); body.appendChild(link); }
  }
  const el = frameMessage({
    name,
    at: entry.at,
    visibility: entry.visibility,
    kind: entry.kind === 'ai' ? 'ai' : entry.kind === 'command' ? 'command' : own ? 'own' : '',
    icon: look ? look.icon : '',
    tint: look ? look.tint : null,
    command: entry.kind === 'command' && look ? look.label : '',
    by: entry.kind === 'ai' ? '' : senderKey(entry),
    body,
    entry,
  });
  if (entry.kind === 'command' && own) el.classList.add('own');
  el.classList.add('is-chat');
  if (chatIdOk(entry.id)) el.dataset.chatId = entry.id;
  paintReactionsOn(el, entry);
  return el;
}

// Put a message where its time places it (a message made public long after it was written, decision 10); a new one
// goes last.
function placeMessage(el) {
  const list = $('messages');
  const at = Number(el.dataset.at);
  if (Number.isFinite(at)) {
    const later = [...list.querySelectorAll(':scope > .message[data-at]')].find((m) => Number(m.dataset.at) > at);
    if (later) { list.insertBefore(el, later); return false; }
  }
  list.appendChild(el);
  return true;
}

function addEntry(entry, own = false) {
  if (!entry.at) entry.at = new Date();
  else if (!(entry.at instanceof Date)) entry.at = new Date(entry.at);
  entry.chat = true;
  chatLog.push(entry);
  const el = messageEl(entry, own);
  const last = placeMessage(el);
  if (last) $('messages').scrollTop = $('messages').scrollHeight;
  if (entry.quote) chatAbout.check(); // it may answer the message being edited
  chatInput.arrived(el, { own }); // the other view's mark, the Assistant's news read out (GitHub #203)
  // The unread number counts new public messages from others, whatever the filter shows.
  // Chat closed, behind the column's collapsed rail (the rail shows the number) or behind another view on a phone is not read.
  if (!own && entry.visibility !== 'private' && !chatInSight()) {
    unread += 1;
    entry.counted = true; // so a clear can take it off the number again (dropChatEntries)
    canvas.setBuiltinUnread('chat', unread + assistantNew);
  }
  syncRail();
}

// A private message the server just stored and returned (a command's echo, an /ai question and its answer), or a
// guest's echo drawn on this page only (`local`).
function addStoredMessage(m, { local = false } = {}) {
  if (!local && chatIdOk(m?.id) && chatMessageNode(m.id)) return;
  const entry = storedEntry(m, { local });
  addEntry(entry, entry.kind !== 'ai');
}

function saveChat() {
  if (!chatLog.length) return;
  const lines = chatLog.map((e) => `[${e.at.toLocaleTimeString()}] ${whoInWords(e)}: ${e.quote && !e.quote.gone ? `(to ${whoInWords(e.quote)}: ${quotedWords(e.quote)}) ` : ''}${e.picture ? `[picture${e.name ? ' ' + e.name : ''}]` : e.text}`);
  saveBlob(new Blob([lines.join('\n') + '\n'], { type: 'text/plain' }), `${spaceName.replace(/[^\w-]+/g, '-').toLowerCase()}-chat-${new Date().toISOString().slice(0, 10)}.txt`);
}

// Pictures: pasted, dropped or picked, shrunk to a sensible size, then sent to the server
// (POST /api/spaces/:id/chat/pictures), which holds them a short while and tells everyone on the live stream where to
// fetch them (GET /api/spaces/:id/chat/pictures/:id); nothing is stored.
const MAX_IMAGE_SIDE = 1600;
async function shrinkImage(file) {
  const bmp = await createImageBitmap(file);
  const keep = file.size <= 1.5e6 && Math.max(bmp.width, bmp.height) <= MAX_IMAGE_SIDE && /^image\/(png|jpeg|gif|webp)$/.test(file.type);
  if (keep) {
    bmp.close();
    return file;
  }
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * scale));
  c.height = Math.max(1, Math.round(bmp.height * scale));
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/jpeg', 0.85));
  return new File([blob], `${(file.name || 'picture').replace(/\.[^.]+$/, '')}.jpg`, { type: 'image/jpeg' });
}

const CHAT_PICTURE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
async function sendImage(file) {
  const space = currentSpace;
  if (!file || !file.type.startsWith('image/') || !space || !canDo('sendPictures')) return;
  let entry = null;
  try {
    let out = await shrinkImage(file);
    if (!CHAT_PICTURE_TYPES.includes(out.type)) out = new File([out], out.name || 'picture', { type: 'image/png' }); // never: shrinkImage answers one of them
    chatInput.setView('discussion'); // a picture is for everyone: it shows in the Discussion
    // Drawn at once; the server's id replaces this page's when it answers, so the live stream's copy is not drawn twice.
    entry = { id: newChatId(), who: me?.displayName || 'me', by: me?.key || '', picture: true, blob: out, src: URL.createObjectURL(out), name: out.name || 'picture' };
    addEntry(entry, true);
    const q = new URLSearchParams({ file: entry.name });
    if (guestToken) {
      q.set('guest', guestToken);
      q.set('pass', guestPass);
    }
    const { id } = await api('POST', `/api/spaces/${encodeURIComponent(space.id)}/chat/pictures?${q}`, out, out.type);
    if (chatIdOk(id)) {
      dropChatMessage(id); // the live stream's copy, when it came first
      const el = chatMessageNode(entry.id);
      entry.id = id;
      if (el) el.dataset.chatId = id;
    }
  } catch (err) {
    if (entry) dropChatMessage(entry.id);
    chatNotice(err.serverSaid ? `Picture not sent: ${err.message}` : 'Picture not sent. Try again.', true);
  }
}
// A picture someone sent (chat-picture, from the live stream): where to fetch it, never its bytes. A guest's fetch
// carries their link and pass, as their other chat requests do.
const PICTURE_GONE = 'Picture no longer available.';
function pictureEntry(data) {
  if (!CHAT_PICTURE_TYPES.includes(data.mime) || typeof data.space !== 'string' || !data.space) return null;
  const q = guestToken ? `?${new URLSearchParams({ guest: guestToken, pass: guestPass || '' })}` : '';
  const src = `/api/spaces/${encodeURIComponent(data.space)}/chat/pictures/${data.id}${q}`;
  return { id: data.id, who: String(data.who || 'someone'), by: String(data.by || ''), picture: true, src, name: String(data.file || 'picture'), at: data.at };
}
// A picture's bytes (to copy it or send it to a module): this page's own, else fetched once from the server. null once
// the server no longer holds it.
async function pictureBlob(entry) {
  if (entry.blob instanceof Blob) return entry.blob;
  try {
    const res = await fetch(entry.src, { credentials: 'same-origin' });
    if (!res.ok) return null;
    entry.blob = await res.blob();
    return entry.blob;
  } catch {
    return null;
  }
}

function imageFiles(list) {
  return [...(list || [])].filter((f) => f && f.type && f.type.startsWith('image/'));
}

// --- reactions ------------------------------------------------------------------
// A reaction travels over the call's data channel (topic "reaction"),
// never stored: every call page and every OBS view page of that player
// floats it up from their tile for a couple of seconds.

// The reaction tray, as the admin has set it up (Manage > Theme); keys 1
// to 6 reach only the first six, however many are configured.
// The list is the one the space I am in reads (its look: the environment's list, then its template's additions); Home and a
// space with no look read the environment's (envReactions, from the branding).
let envReactions = null;
let REACTIONS = new Map(); // id -> glyph (a Map: an id such as "toString" is none)
let REACTION_KEYS = []; // id, in tray order
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function renderReactionTray(list) {
  const reactions = Array.isArray(list) ? list : [];
  REACTIONS = new Map(reactions.map((r) => [r.id, r.glyph]));
  REACTION_KEYS = reactions.map((r) => r.id);
  renderChatEmoji(reactions);
  const tray = $('react-tray');
  tray.textContent = '';
  if (!reactions.length) toggleTray(false); // nothing to open
  applyFeatureFlags();
  reactions.forEach((r, i) => {
    const button = document.createElement('button');
    button.className = 'react';
    button.type = 'button';
    button.dataset.reaction = r.id;
    button.dataset.tip = i < 6 ? `${r.label} (${i + 1})` : r.label;
    button.setAttribute('aria-label', button.dataset.tip);
    button.textContent = r.glyph;
    tray.appendChild(button);
  });
}

function showReaction(identity, id) {
  const glyph = REACTIONS.get(id);
  const tile = tiles.get(identity);
  if (!glyph || !tile) return;
  const el = tile.ownerDocument.createElement('span');
  el.className = 'reaction';
  el.textContent = glyph;
  el.style.left = `${20 + Math.random() * 60}%`;
  el.addEventListener('animationend', () => el.remove());
  setTimeout(() => el.remove(), 3000); // a hidden tab never fires animationend
  tile.appendChild(el);
}

async function sendReaction(id) {
  if (!features.allowReactions || !canDo('react') || !REACTIONS.has(id) || call.state !== 'connected') return;
  showReaction(call.localParticipant.identity, id); // data is not echoed back
  try {
    await call.localParticipant.publishData(encoder.encode(JSON.stringify({ type: 'reaction', id })), { reliable: true, topic: 'reaction' });
  } catch (err) {
    chatNotice(`reaction: ${err.message}`, true);
  }
}

function toggleTray(open = $('react-tray').hidden) {
  if (open && !(features.allowReactions && canDo('react') && REACTION_KEYS.length)) return;
  $('react-tray').hidden = !open;
  $('react-toggle').classList.toggle('on', open);
  if (open) { closeSettings(); fitTray(); }
}
// The tray rises from the toolbar; with many reactions it would rise under the header, and its first row (keys 1 to 6)
// could not be clicked (GitHub #169). Its bottom stays where it is, so its height is capped to the room between its
// bottom and the header's (or the window's top, in a window with no header), and the rest scrolls inside it.
const TRAY_GAP = 8;
function fitTray() {
  const tray = $('react-tray');
  if (!tray || tray.hidden) return;
  if (placeStripPopover(tray)) return; // in the column: up or down, where there is more room
  const doc = tray.ownerDocument;
  const header = doc.getElementById('topbar');
  const top = header && header.getClientRects().length ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
  const height = Math.floor(tray.getBoundingClientRect().bottom - top - TRAY_GAP);
  tray.style.maxHeight = `${Math.max(64, height)}px`; // never less than one row
}
window.addEventListener('resize', fitTray);
// In the always-on column the toolbar is near the top of the window, so its popovers (a control's settings, the
// reactions) open down over the chat when there is more room below than above, else up over the tiles as anywhere
// else; either way capped to that room and scrolled inside. Elsewhere it does nothing and says so (false).
const POPOVER_GAP = 8;
function placeStripPopover(el) {
  if (!el) return false;
  if (!el.closest('.side-column-strip')) {
    if (el.classList.contains('opens-down')) { el.classList.remove('opens-down'); el.style.maxHeight = ''; }
    return false;
  }
  const doc = el.ownerDocument;
  const view = doc.defaultView || window;
  const bar = $('video-bar').getBoundingClientRect();
  const header = doc.getElementById('topbar');
  const top = header && header.getClientRects().length ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
  const above = Math.floor(bar.top - top - 10 - POPOVER_GAP);
  const below = Math.floor(view.innerHeight - bar.bottom - 6 - POPOVER_GAP);
  const down = below > above;
  el.classList.toggle('opens-down', down);
  el.style.maxHeight = `${Math.max(64, down ? below : above)}px`;
  return true;
}

// The settings popover shows one focused group at a time: mic, audio
// (speaker + volume), camera, layout, or "more" (everything else -- guests,
// install, account links) for the gear. Each of mic/audio/camera/layout's
// own caret opens straight to its group; clicking the same one again (or
// anywhere outside) closes it, same as any dropdown.
function closeSettings() {
  $('settings').hidden = true;
  for (const b of confEl.querySelectorAll('[data-settings]')) b.classList.remove('on');
}
function openSettings(group) {
  const trigger = confEl.querySelector(`[data-settings="${group}"]`);
  if (!$('settings').hidden && $('settings').dataset.group === group) {
    closeSettings();
    return;
  }
  for (const el of confEl.querySelectorAll('.settings-group')) el.hidden = el.dataset.group !== group;
  $('settings').dataset.group = group;
  $('settings').hidden = false;
  for (const b of confEl.querySelectorAll('[data-settings]')) b.classList.remove('on');
  if (trigger) trigger.classList.add('on');
  toggleTray(false);
  placeStripPopover($('settings')); // in the column: up or down, where there is more room
}

// A built-in module's own header, with the name and icon this environment shows it by (canvas.js hands them over once the
// space's modules are loaded).
let chatShownName = 'Chat'; // Chat as the environment names it
let conferenceDef = { id: 'conference', name: 'Conference', icon: 'video', el: $('conference') }; // the conference, the same
function showBuiltinName(def) {
  const name = def.el.querySelector('[data-module-name]');
  if (name) name.textContent = def.id === 'conference' && inAside() ? callTitle(def.name) : def.name; // an aside's is Call, as its tab is
  const icon = def.el.querySelector('[data-module-icon]');
  if (icon) icon.className = `fa-solid fa-${def.icon} fa-fw`;
}

// The conference is a module too: docked, floating or in a window of its own, and it can be
// closed, which leaves the call but not the space. It is the flexible column, and the first
// one. Its switch only shows and hides it, like every module's, and always reads its name (Thomas, 2026-09-30):
// shown it says "Not in a call" and never joins by itself; switched off (the switch, its titlebar x) it hangs up, so
// nobody is left in the call with the module hidden. Entering a space never joins either, for members and guests alike
// (Thomas, 2026-09-30): only a click joins, the green phone or "Join the call". Moving it between docked, floating and
// a window leaves the call running.
canvas.registerBuiltin({
  id: 'conference',
  name: 'Conference',
  inCall: () => inCall, // the phone's tab bar marks the switch while in the call, not merely while shown
  shareLift: () => !callFillsNow() && screenShared(), // back in the column (canvas.js placeBuiltins): lifted again while a screen is shared, never where the call has an area of its own
  icon: 'video',
  el: $('conference'),
  onShown: (def) => { conferenceDef = def; showBuiltinName(def); setCallHead(def); }, // and the column's titlebar for the call
  order: -1,
  flex: true,
  modes: ['dock', 'float', 'window'],
  wrap: 'canvas conference-canvas', // out of the canvas's grid it needs a .canvas of its own
  slot: '#side-column-strip', // its place in the always-on column: the strip of tiles (plan-one-bar.md, step 6)
  onShow: () => { if (columnCollapsed() && !callFillsArea(callPlaceNow())) setColumnCollapsed(false); }, // brought into view: the rail opens (where the call fills an area of its own the fold never hides it)
  windowClass: 'conference-window',
  windowSize: { w: 640, h: 420 },
  floatSize: { w: 560, h: 380 },
  // The environment's switch holds for owners and the admin too (canDo says yes to them whatever it is), so the
  // canvas, the Modules menu and the Open with popover agree.
  allowed: () => conferenceAllowed({ callService: features.callService, conferenceEnabled: features.conferenceEnabled, permitted: canDo('conference') }),
  // A window of its own has its own document: idle/hover, popovers and keys need to hear it.
  onWindow: (win) => {
    win.document.title = spaceName;
    watchPointer(win.document);
    watchOutsideClick(win.document);
    win.document.addEventListener('keydown', onKey);
    win.document.addEventListener('keyup', onKeyUp);
    win.addEventListener('keydown', noteKey, true);
    win.document.addEventListener('pointerdown', notePointer, true);
    win.document.addEventListener('focusin', noteFocus, true);
    win.document.addEventListener('visibilitychange', releaseWhenHidden);
    win.addEventListener('blur', releaseTalk);
    win.addEventListener('pagehide', releaseTalk);
    win.document.addEventListener('fullscreenchange', syncFullscreenButton);
  },
  onWindowResize: () => applyLayout(),
  onChange: ({ open, mode, moving }) => {
    $('canvas').classList.toggle('conference-open', open && mode === 'dock'); // the narrow layout keys off this
    if (!moving) {
      if (open) { if (!inCall) setNoCall(true); syncWhoIsInCall(); } // shown (entering or switched on): out of the call until a click joins
      else { if (inCall) leftCall = true; if (!callElsewhere()) stopCall(); setNoCall(false); } // switched off: hang up (nothing to do out of the call, nor to one I am Away on elsewhere); it starts fresh next time
    }
    // In a window of its own LiveKit must not think the videos unseen (keepPoppedVideoLive); back in the page it may.
    if (open && mode === 'window') keepPoppedVideosLive();
    else if (!pipWindow) dropPoppedWatches();
    updateCrumb();
    syncCallPlace(); // Pop out or Bring the call back, and the column's strip for a call out of it
    setTimeout(applyLayout, 0); // once the module is in place
  },
});
// The titlebar's x closes the module (and with it the call); Hang up on the toolbar only leaves the call.
$('conf-close').addEventListener('click', () => { if (inAside()) { hangUp(); return; } if (pipWindow) closePopout(); canvas.closeBuiltin('conference'); });
$('no-call-join').addEventListener('click', () => phoneButton());


// The chat is a built-in module, shown like any other: a column beside the video, floating,
// or a window of its own (see canvas.js). This is what the canvas
// tells the chat when it opens or closes.
canvas.registerBuiltin({
  id: 'chat',
  name: 'Chat',
  icon: 'message',
  el: $('chat'),
  // The Discussion's word follows the environment's name for Chat, else "Discussion" (GitHub #203).
  onShown: (def) => { showBuiltinName(def); chatShownName = def.name; paintAsideChat(); setDiscussionWordFrom(def.name); },
  allowed: () => canDo('chatRead'),
  slot: '#side-column-chat', // its place in the always-on column, under the call (plan-one-bar.md, step 6)
  onShow: () => { if (columnCollapsed()) setColumnCollapsed(false); }, // brought into view: the rail opens
  width: prefs.chatWidth,
  onWidth: (w) => { prefs.chatWidth = w; savePrefs(); },
  onChange: ({ open, mode, moving }) => {
    $('canvas').classList.toggle('chat-open', open && mode === 'dock'); // the narrow layout keys off this
    applyLayout();
    if (open) {
      unread = 0;
      canvas.setBuiltinUnread('chat', assistantNew);
      chatViews?.seen();
      // Into the message box when it opens, but not when it only moves (docked, floating, snapped), and not while the
      // module chooser's list is open: the switch that turned it on keeps the keyboard.
      if ((!moving || mode === 'window') && !$('space-setup')?.contains(document.activeElement)) $('chat-input').focus();
      $('messages').scrollTop = $('messages').scrollHeight;
    }
  },
});

// An aside's chat (GitHub #2244): the same chat, called Private chat, with who can read it said over the messages and who has left
// under them. Drawn on entering, as presence is read and as the live stream says someone left; anywhere else it is the chat as ever.
function paintAsideChat() {
  const talk = inTalk() ? asideNow() : null;
  const said = talk ? privateWords(asideSaid(talk)) : null;
  const title = $('chat')?.querySelector('[data-module-name]');
  if (title) title.textContent = said ? said.title : chatShownName;
  showBuiltinName(conferenceDef); // Call here, its own name elsewhere
  const note = $('chat-private-note');
  note.hidden = !said;
  if (said) note.querySelector('span').textContent = said.read;
  const gone = $('chat-private-gone');
  const text = said ? said.gonePeople(whoIsOut(talk)) : '';
  gone.hidden = !text;
  if (gone.textContent !== text) gone.textContent = text;
  chatViews?.resetHint();
}

// The Discussion's word on the first choice of Chat's view switch: the environment's name for Chat, else "Discussion" (GitHub #203).
function setDiscussionWordFrom(name) {
  const b = $('chat-view-discussion');
  const w = b?.querySelector('.mf-word');
  if (!w) return;
  w.textContent = discussionWord(name);
  b.setAttribute('aria-label', w.textContent);
  if (window.hostSwitch && !$('chat-views').hidden) window.hostSwitch.fit($('chat-views'));
}

function toggleChat(open = !canvas.builtinOpen('chat')) {
  if (open) { canvas.openBuiltin('chat'); if (canvas.columnMode()) setColumnCollapsed(false); }
  else if (inAside() && phoneWidth()) canvas.showBuiltin('conference'); // an aside is its call and its chat: never a blank page
  else canvas.closeBuiltin('chat');
}

// --- microphone: device -> level -> gate -> what the call hears -----------
//
// The mic is processed in the page before it is published, so the level
// slider and the noise gate work in every browser and the meter shows what
// others actually receive. Changing device or filters swaps the input; the
// published track stays the same.

const mic = { ctx: null, raw: null, source: null, level: null, gate: null, analyser: null, timer: 0, dest: null, track: null, open: true, shown: 0, bypass: false };
let pttHeld = false; // while the push-to-talk key is held: its code (see onKeyUp)

async function buildMicGraph() {
  mic.ctx = new AudioContext();
  mic.level = mic.ctx.createGain();
  mic.dest = mic.ctx.createMediaStreamDestination();
  try {
    // The gate lives on the audio thread (see gate-worklet.js), so it keeps
    // working when the tab is hidden and page timers are throttled.
    await mic.ctx.audioWorklet.addModule('/gate-worklet.js');
    mic.gate = new AudioWorkletNode(mic.ctx, 'mic-gate', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
    mic.gate.port.onmessage = (event) => onMicLevel(event.data);
    mic.level.connect(mic.gate);
    mic.gate.connect(mic.dest);
  } catch (err) {
    console.warn('[app] no audio worklet, gate off:', err.message);
    mic.gate = null;
    mic.analyser = mic.ctx.createAnalyser();
    mic.analyser.fftSize = 512;
    mic.level.connect(mic.analyser);
    mic.level.connect(mic.dest);
    mic.timer = setInterval(meterFromAnalyser, 50);
  }
  mic.track = mic.dest.stream.getAudioTracks()[0];
}

// Rebuilds just the graph's output node (and the track that publishes from
// it) after LiveKit has stopped the old one -- everything upstream (the
// AudioContext, gain, gate/analyser) is untouched and still running.
function rebuildMicDestination() {
  const from = mic.gate || mic.level;
  from.disconnect(mic.dest);
  mic.dest = mic.ctx.createMediaStreamDestination();
  from.connect(mic.dest);
  mic.track = mic.dest.stream.getAudioTracks()[0];
}

async function openMic() {
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: micConstraints(prefs) });
  } catch (err) {
    if (!prefs.micId) throw err;
    prefs.micId = ''; // the remembered device is gone
    savePrefs();
    stream = await navigator.mediaDevices.getUserMedia({ audio: micConstraints(prefs) });
  }
  const raw = stream.getAudioTracks()[0];
  if (!mic.ctx) await buildMicGraph();
  // LiveKit's call.disconnect() (on every hang up and every reconnectTo(), including
  // every aside/private step and the return from one) stops the underlying
  // MediaStreamTrack of whatever was published -- our processed track from
  // the Web Audio graph included. A stopped track can never restart, so
  // without this the mic would go dead the moment you first stepped aside
  // and stay dead for the rest of the session.
  else if (!mic.track || mic.track.readyState === 'ended') rebuildMicDestination();
  if (mic.source) mic.source.disconnect();
  if (mic.raw) mic.raw.stop();
  mic.raw = raw;
  mic.source = mic.ctx.createMediaStreamSource(new MediaStream([raw]));
  mic.source.connect(mic.level);
  applyMicSettings();
  await mic.ctx.resume();
  if (mic.ctx.state !== 'running') {
    // No audio output device or the browser refused to start the graph:
    // publish the microphone as it is, without level and gate.
    console.warn('[app] audio graph not running; publishing the raw microphone');
    mic.bypass = true;
    return raw;
  }
  return mic.track;
}

// The call bar's microphone level: a fill rising from the bottom of the button (level from 0 to 1); the steps 0 to 5 are for the words.
let micShown = -1;
function showMicLevel(level) {
  const pct = Math.max(0, Math.min(100, Math.round(level * 100)));
  if (pct === micShown) return;
  micShown = pct;
  showLevel($('meter'), level);
}

function closeMic() {
  if (mic.raw) mic.raw.stop();
  if (mic.source) mic.source.disconnect();
  mic.raw = null;
  mic.source = null;
  mic.shown = 0;
  showMicLevel(0);
}

function applyMicSettings() {
  if (!mic.ctx) return;
  mic.level.gain.setTargetAtTime(prefs.gain / 100, mic.ctx.currentTime, 0.02);
  // slider 0..60 maps to a quiet-to-loud rms range
  if (mic.gate) mic.gate.parameters.get('threshold').value = prefs.gate / 100 / 4;
  $('gain-value').textContent = `${prefs.gain}%`;
  $('gate-value').textContent = !mic.gate && mic.ctx ? 'unavailable' : prefs.gate ? `${prefs.gate}` : 'off';
}

// Level and gate state from the audio thread: peak hold with a quick decay
// reads better than raw samples.
function onMicLevel({ level, open }) {
  mic.shown = Math.max(Math.min(1, level * 4), mic.shown * 0.85);
  showMicLevel(mic.shown);
  if (open !== mic.open) {
    mic.open = open;
    $('mic').classList.toggle('gated', !open);
  }
}

function meterFromAnalyser() {
  if (!mic.analyser) return;
  onMicLevel({ level: rmsOf(mic.analyser), open: true });
}

// The master volume (Settings > Audio output) multiplies every remote
// participant's own volume (set by hovering their tile) rather than
// replacing it, so both stay independently adjustable.
function effectiveVolume(identity) {
  return (prefs.masterVolume / 100) * (prefs.volumes[identity] ?? 1);
}

function setVolume(participant, volume) {
  prefs.volumes[participant.identity] = volume;
  savePrefs();
  const pub = participant.getTrackPublication(Track.Source.Microphone);
  if (pub?.track?.setVolume) pub.track.setVolume(effectiveVolume(participant.identity));
}

function applyMasterVolume() {
  for (const p of call.remoteParticipants.values()) {
    const pub = p.getTrackPublication(Track.Source.Microphone);
    if (pub?.track?.setVolume) pub.track.setVolume(effectiveVolume(p.identity));
  }
}

// The output device every remote participant's audio plays through.
async function applySpeaker() {
  if (!prefs.speakerId) return;
  for (const audio of canvasDoc().querySelectorAll('audio')) {
    if (audio.setSinkId) await audio.setSinkId(prefs.speakerId).catch(() => {});
  }
}

const RESOLUTIONS = { 360: { width: 640, height: 360 }, 540: { width: 960, height: 540 }, 720: { width: 1280, height: 720 }, 1080: { width: 1920, height: 1080 } };
function videoConstraints() {
  const c = { resolution: RESOLUTIONS[prefs.quality] || RESOLUTIONS[720] };
  if (prefs.camId) c.deviceId = { exact: prefs.camId };
  return c;
}

async function setPushToTalk(on) {
  prefs.ptt = on;
  savePrefs();
  pttHeld = false;
  $('mic').dataset.tip = on ? `Push to talk: hold ${formatHotkey(prefs.pttKey)} (M toggles)` : 'Microphone';
  if (on && call.state === 'connected') await call.localParticipant.setMicrophoneEnabled(false).catch(() => {});
  reflectMic();
}

function reflectMic() {
  const on = call.localParticipant?.isMicrophoneEnabled;
  $('mic').classList.toggle('on', !!on);
  $('mic').classList.toggle('off', !on);
  $('mic').classList.toggle('ptt', prefs.ptt);
  // On a phone the conference can be hidden behind the chat while the mic is live, so the tab bar's call item says so
  // (paintCallTab: its icon turns the readable red).
  micLive = Boolean(on);
  paintCallTab();
  if (call.state === 'connected') updateMuted(call.localParticipant);
}

// --- call events ---------------------------------------------------------------

// A tile's muted mark follows the person's microphone publication: one coming or going changes it as much as a mute
// does. Someone joining the call says "on" before their microphone is published, so their tile is made with none
// (marked muted), and no TrackMuted/TrackUnmuted ever comes for a microphone published unmuted. updateMuted does nothing
// for someone not in the call. The camera's picture keeps to TrackMuted/TrackUnmuted and attachTrack/detachTrack.
// The page is connected here only while on the call (startCall), so everyone it hears of is on the call too: joining is
// ParticipantConnected, hanging up ParticipantDisconnected. Away is the live stream's (showAway, from presence).
call
  .on(RoomEvent.TrackSubscribed, (track, _pub, participant) => { attachTrack(participant, track); updateMuted(participant); })
  .on(RoomEvent.TrackUnsubscribed, (track, _pub, participant) => detachTrack(participant, track))
  .on(RoomEvent.LocalTrackPublished, (pub) => { if (pub.track) attachTrack(call.localParticipant, pub.track); updateMuted(call.localParticipant); })
  .on(RoomEvent.LocalTrackUnpublished, (pub) => { if (pub.track) detachTrack(call.localParticipant, pub.track); updateMuted(call.localParticipant); })
  .on(RoomEvent.ParticipantConnected, (p) => { leftAway.delete(p.identity); if (shownInCall(p)) { tileFor(p); subscribeAll(p); updateMuted(p); updateCamera(p); } })
  // Nothing is received until I am in the conference; then everything published is taken.
  .on(RoomEvent.TrackPublished, (pub, p) => { if (shownInCall(p)) pub.setSubscribed(true); updateMuted(p); })
  .on(RoomEvent.TrackUnpublished, (_pub, p) => updateMuted(p))
  .on(RoomEvent.ParticipantDisconnected, (p) => { sayLeftAway(p); removeParticipant(p); })
  .on(RoomEvent.TrackMuted, (_pub, participant) => {
    updateMuted(participant);
    updateCamera(participant);
  })
  .on(RoomEvent.TrackUnmuted, (_pub, participant) => {
    updateMuted(participant);
    updateCamera(participant);
  })
  .on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
    const active = new Set(speakers.map((s) => s.identity));
    for (const [identity, tile] of tiles) tile.classList.toggle('speaking', active.has(identity));
    const loudest = speakers.find((s) => !s.isLocal) || speakers[0];
    if (loudest && loudest.identity !== speaker) {
      speaker = loudest.identity;
      if (prefs.layout === 'spotlight' && !prefs.pinned && prefs.follow) applyLayout();
    }
  })
  .on(RoomEvent.DataReceived, (payload, participant, _kind, topic) => {
    // The call carries reactions only; the chat and the asides' nudges come on the live stream (liveChatNotice, asideNudge).
    try {
      const data = JSON.parse(decoder.decode(payload));
      if (topic === 'reaction' && participant && data.type === 'reaction') showReaction(participant.identity, data.id);
    } catch (err) {
      // not ours
    }
  })
  // The call finding its way back after a network drop: the call's own state (the chat and who is here are the live
  // stream's, which says its own).
  .on(RoomEvent.Reconnecting, () => setStatus('reconnecting the call...'))
  .on(RoomEvent.ConnectionStateChanged, () => paintChatConn())
  .on(RoomEvent.Reconnected, () => { paintChatConn(); setStatus(`in ${spaceName}`); })
  // Only the call ended; the page stays in the space (leaving is leaveSpaceNow). Ended by the page itself (a hang up,
  // leaving, moving, a join backing out: disconnectCall) there is nothing more to do, nor while a join is still connecting
  // (its connect fails, and startCall says so); ended by the call service once on it (a drop it could not recover from,
  // a kick, the call closed) it is a hang up the person did not choose, said in the status.
  .on(RoomEvent.Disconnected, () => {
    paintChatConn();
    if (endingCall > 0 || unloading || !callSpace) return;
    const { name } = callSpace;
    const here = inCall;
    stopCall(); // a join still publishing its microphone backs out
    if (!here) { noticeToast(`The call in ${name} dropped.`, { kind: 'danger' }); return; }
    setNoCall(true);
    setStatus('the call dropped', true);
  });

// The page's own end of the call (a hang up, leaving, moving, a join backing out): the call service only, never the
// space. While it runs, the call's Disconnected knows it was this page's doing.
let endingCall = 0;
async function disconnectCall() {
  if (call.state === 'disconnected') return;
  endingCall += 1;
  try {
    await call.disconnect();
  } catch {
    // already gone
  } finally {
    endingCall -= 1;
  }
}

// Leaving the space (Leave, a kick, the space deleted, a move to another space or an aside, an entry that failed): the
// call ends if I am on it, the live stream closes (the server keeps me there for its grace), and the canvas, the chat,
// who is here and the tiles are cleared; Home shows. `said` is the status line's. `keepCall`: Away, the call goes on without the
// space (always so for another space's call). `moving`: another space is entered next, which opens the live stream; else Home does.
function leaveSpaceNow(said = `left the ${word('space')}`, { keepCall = callElsewhere(), moving = false } = {}) {
  entered = false;
  viewingHome = false; // no space left to show home over
  hidePlace();
  markLeft(); // left from inside it (Leave, a move, a kick); from Home the mark went as Home showed (showSpaceList)
  if (dashShown) {
    dashShown = false;
    document.body.classList.remove('view-dashboard');
    $('work')?.classList.remove('view-dashboard');
    canvas.showFloating(true);
    canvas.setCovered(false);
  }
  spaceDash.forget();
  dropSpaceEntry(); // its history entry goes with it
  dropHomeEntry();
  canvas.suspend(); // tearing the space down must not become its remembered layout
  if (keepCall && callSpace) carryCall(); else stopCall(); // on the call: off it (the call service only), its tiles and microphone gone
  closeLive({ hold: Boolean(callSpace) }); // out of the space: the live stream goes with it (the server keeps me there for its grace)
  paintChatConn();
  stopCallTime();
  syncCallControl();
  closeMic();
  closePopout();
  canvas.closeBuiltin('conference');
  setStatus(said);
  forgetSpace();
  currentSpace = null;
  agentReview.forget();
  heldLook = null;
  useEnvironmentLook(); // Home's words and phases are the environment's
  currentLayoutTab = null; // the tab is remembered for the visit only
  syncConferenceView();
  canvas.refresh(null);
  refreshLayouts(); // no space, no layouts
  document.body.classList.remove('in-space');
  $('canvas').hidden = true;
  resetRecallButton('recall-button'); // the other's countdown goes on: it is not of this space
  updateRecallButton(); // no room, so the tool's own `visible` hides it
  clearInterval(recallTimer);
  $('recall-overlay').hidden = true;
  // A guest has no session and no room to pick from -- back to their own
  // name-only form for the one space their link is for, not the real
  // members' space list (which they can't do anything with anyway).
  $('join').hidden = guestMode;
  $('guest-join').hidden = !guestToken; // a door guest has typed a name already: their way back is the landing
  if (doorGuest) { location.href = '/guest#home'; return; }
  $('away').hidden = true;
  updateCrumb();
  asideSelection.clear();
  updateAsideConfirm();
  if (!callSpace) resetAway(); // away from no call: the next space starts clean
  dropTiles();
  $('messages').textContent = '';
  chatLog.length = 0;
  chatAbout.leave();
  closeHostMenu();
  if ($('chat-views')) $('chat-views').hidden = true;
  paintAsideChat();
  toggleChat(false);
  toggleTray(false);
  if (callSpace && !moving) openLive(null); // Home, still on the call: the stream that says so
  paintAway();
  loadPresence();
}

// An aside's nudge, from the live stream (openLive's onAside; the server's POST /api/asides, /recall and /return), with
// its `spaceId`. Deferred a tick, so the stream's own event finishes first.
function asideNudge(data) {
  if (endedWithoutMe(data)) return;
  // Someone pulled me aside. An owner's word is final -- just go. A peer's "Privately" needs this end to actually agree
  // to it first.
  if (data.type === 'aside-pull') {
    if (data.byOwner) {
      setTimeout(() => reconnectTo(data.spaceId, 'pulled aside...', { keepCall: true }), 0);
    } else {
      setTimeout(async () => {
        if (await confirmDialog({ title: `${data.from || 'Someone'} wants ${data.private === false ? 'to step aside with you' : 'to have a private word'}. Join them?`, action: 'Join' })) {
          reconnectTo(data.spaceId, data.private === false ? 'stepping aside...' : 'stepping aside privately...', { keepCall: true });
        }
      }, 0);
    }
  }
  // The other member of a pull-aside space clicked "Rejoin call"; follow them there instead of being left behind.
  else if (data.type === 'aside-return') {
    setTimeout(() => reconnectTo(data.spaceId, 'back to the call...', { keepCall: inCall }), 0);
  }
  // Someone just got pulled into an aside: prime the local data so their tile can turn into an "in an aside"
  // placeholder right away, without waiting for the next /api/presence poll. The server sends this to everyone in the
  // space, those pulled too, and their join can find this entry before presence answers. It has no origin, so it is
  // marked pending: presence replaces it (adoptPendingSpace), and with the origin "Rejoin call" shows in the aside. It
  // says whether the aside is private: then the placeholders never name who it is with: a private one's message carries
  // no members, and its entry keeps none even when one does (so it reads "Private", never "Private with ..."). Presence
  // names only the space they stepped out of to those outside the aside (decision 6), so what the message said is kept
  // for the placeholders (startedAsides).
  else if (data.type === 'aside-started') {
    const priv = data.private !== false; // not said reads as private: never name who it is with by mistake
    const said = Array.isArray(data.members) ? data.members.filter((k) => typeof k === 'string') : [];
    if (data.spaceId && !presenceSpaces.some((r) => r.id === data.spaceId)) presenceSpaces.push(asideEntry({ id: data.spaceId, members: priv ? [] : said, private: priv, pending: true }));
    for (const key of said) {
      startedAsides.set(key, { private: priv, members: priv ? [] : said, at: Date.now() });
      const user = presenceUsers.get(key);
      if (user) { user.online = true; user.space = data.spaceId; user.aside = true; user.asidePrivate = priv; user.elsewhere = false; user.inCall = false; }
    }
    reconcileGhostTiles();
    // A private one names nobody, so who stepped out comes from presence (asidePrivate): ask now, not at the next poll.
    if (priv || !said.length) loadPresence();
  }
  // Someone left it for good, or said no to it: said under the chat, and it goes on until I leave too.
  else if (data.type === 'aside-left') {
    const talk = presenceSpaces.find((r) => r.id === data.spaceId);
    if (talk) {
      talk.left = [...new Set([...(talk.left || []), data.by])];
      if (!data.declined) talk.came = [...new Set([...(talk.came || []), data.by])];
    }
    followAside();
    loadPresence();
  }
  // The admin clicked "Pull participants back" in the space this Private Conversation came from: warn, don't yank -- a
  // countdown, then go.
  else if (data.type === 'aside-recall') {
    startRecallCountdown(data.spaceId, data.spaceName);
  }
}
// Away on an aside's call from somewhere else, and everyone goes back: its call is over for me too, and I stay where I am.
function endedWithoutMe(data) {
  if (!['aside-return', 'aside-recall'].includes(data.type) || !callElsewhere() || !callSpace.aside || currentSpace?.isAside) return false;
  const { name } = callSpace;
  leaveTalk(presenceSpaces.find((r) => r.id === callSpace.id));
  stopCall();
  noticeToast(`Everyone went back, so the call in ${name} ended.`);
  return true;
}
// Kicked (the live stream's `removed { reason: 'kicked' }`): out of the space, as leaving it. The server also takes them
// off the call, whose Disconnected may get here first (the call ends; the space is left here).
function leaveKicked(said = `removed from the ${word('space')}`) {
  forgetSpace();
  if (entered) leaveSpaceNow(said);
  else loadPresence();
}

// The server took me off a call (space-live.js, call-ended): the media ends here, and I am told why where I am.
function callEnded({ spaceId, reason, minutes }) {
  if (callSpace?.id !== spaceId) return; // off it already
  const { name } = callSpace;
  const here = inCall;
  stopCall();
  if (here && entered) setNoCall(true);
  if (reason === 'kicked') noticeToast(`You were taken off the call in ${name}.`, { kind: 'danger' });
  else if (reason === 'access') noticeToast(`The call in ${name} ended for you: you can't be in it any more.`, { kind: 'danger' });
  else if (reason === 'elsewhere') noticeToast(`The call in ${name} ended here: you're on a call on another device.`);
  // Said to someone who is Away: it stays until they are likely back to read it (an hour, or closed).
  else if (reason === 'alone') noticeToast(`The call in ${name} ended: you were Away and alone on it for ${minutes} minutes.`, { ms: 60 * 60 * 1000 });
}

async function fillDevices() {
  // Do not let the device list ask for permissions again: a denied camera
  // would throw here and drop an audio-only player out of the call.
  let devices = [];
  try {
    devices = await Room.getLocalDevices(undefined, false);
  } catch (err) {
    console.warn('[app] device list:', err.message);
  }
  fillDeviceSelects(devices, { audioinput: $('mic-select'), videoinput: $('cam-select'), audiooutput: $('speaker-select') }, { audioinput: prefs.micId, videoinput: prefs.camId, audiooutput: prefs.speakerId });
}

// --- join / leave ---------------------------------------------------------------

// Disconnect (if connected) and join a different space. Used for the admin's
// own "pull aside" click, for the pulled player's push notification, and
// for "Rejoin call".
// From the dashboard: go into a space with one module's module open on one item, and nothing else changed. In the
// space already, that is just showing the canvas and opening the module.
// Into a space I was invited to (or started): the one I am in is left for it.
// `place`: 'dashboard' when the link names it.
async function joinInvitedSpace(spaceId, place = '') {
  if (entered && currentSpace?.id === spaceId) { returnToCanvas(); showDashboard({ focus: true }); return; }
  const answer = await moveCallChoice(spaceId);
  if (answer === 'stay') return;
  if (!$('page-overlay-frame').hidden) closeOverlay({ moving: entered }); // the page the move was picked in; Stay here leaves it open
  landOn = { space: spaceId, place };
  return moveToSpace(spaceId, answer);
}

// --- on a call and going somewhere else (GitHub #1929; plan-call-on-move.md, phase 1: "Ask each time") ---------------
// Every way a person moves to another space themselves (enterFromCard, joinInvitedSpace, openInSpace) asks here first, before
// anything changes, and moves with moveToSpace. Answers 'move' (not on a call, or back to its space: no question), 'away' (the call goes
// on without me: also when I am Away already, asked nothing), 'stay' (nothing happens), 'leave' (off the call, and not joined there by
// the space's Join on entry) or 'join' (onto the call there). Pulls and Leave never come through here. A join is asked of the server
// while still on the old call, so a refusal is said in the dialog and nothing has moved. The answer is never remembered.
// `short`: the name alone, for the Away entry ("Away · Private with Mia"), where `name` is what a sentence says.
const callSpot = (space) => ({ id: space.id, short: spaceDisplayName(space), aside: Boolean(space.isAside), name: !space.isAside ? spaceDisplayName(space) : space.private ? 'a private conversation' : word('aside', { a: true }) });
const awayOnSaid = () => `You're Away on the call in ${callSpace.name}.`;
// The server's yes to a join while the question is still open; its no is the dialog's.
const askJoin = (spaceId) => async () => {
  try { await api('POST', '/api/call/join', { space: spaceId }); } catch (err) { throw new Error(joinRefusal(err)); }
};
const runningIn = (spaceId) => [...presenceUsers.values()].some((u) => u.key !== me?.key && u.callSpace === spaceId);
let askingMove = false; // one question at a time
async function moveCallChoice(spaceId) {
  if (guestMode || !callSpace || callSpace.id === spaceId) return 'move';
  if (isAway) return 'away';
  if (askingMove) return 'stay';
  askingMove = true;
  try {
    const find = () => presenceSpaces.find((r) => r.id === spaceId);
    if (!find()) await loadPresence(); // one made a moment ago, for its name
    const target = find();
    const offer = moveCallOffer({
      inCall,
      same: currentSpace?.id === spaceId,
      mayJoin: conferenceAllowed({ callService: features.callService, conferenceEnabled: features.conferenceEnabled, permitted: canDoIn('conference', spaceId) }),
      running: runningIn(spaceId),
    });
    if (!offer) return 'move';
    return await confirmDialog(moveQuestion({
      to: target ? spaceDisplayName(target) : `another ${word('space')}`,
      here: callSpace.name,
      join: offer.join,
      runJoin: askJoin(spaceId),
    })) || 'stay';
  } finally {
    askingMove = false;
  }
}
function moveToSpace(spaceId, answer) {
  if (answer === 'leave') leftCall = true; // their own choice: the new space's Join on entry leaves them out
  if (entered || answer !== 'move') return reconnectTo(spaceId, '', { joinCall: answer === 'join', away: answer === 'away' });
  return join(spaceId);
}
// The same on the way to a place that is not a space (Home, your places, Profile, Manage, a module's page): `title` is the question, `go`
// goes there. Asked only on a call and not Away already; a phone's or the browser's Back never comes through here.
function goingTo(title, go) {
  if (guestMode || !inCall || isAway) return go();
  if (askingMove) return undefined;
  askingMove = true;
  return confirmDialog(placeQuestion({ title, here: callSpace.name })).then((answer) => {
    askingMove = false;
    if (!answer) return;
    if (answer === 'leave' && inCall) hangUp();
    go();
  }, () => { askingMove = false; });
}
// Starting or joining a call here while I am on another one: hang that one up first, asked. One call per person, so the call may be on
// another device of mine (what presence says of me; read again before asking, since it may have just ended). Answers true once I am free to join.
let askingHangUp = false;
async function freeToJoin(spaceId = currentSpace?.id, { here = true } = {}) {
  if (guestMode || !spaceId || inCall) return true;
  const elsewhere = () => { const id = presenceUsers.get(me?.key)?.callSpace; return id && id !== spaceId ? id : null; };
  if (!callSpace) {
    if (!elsewhere()) return true;
    await liveSaying;
    await loadPresence();
    if (!elsewhere()) return true;
  }
  if (askingHangUp) return false;
  askingHangUp = true;
  try {
    const other = callSpace ? null : presenceSpaces.find((r) => r.id === elsewhere());
    const on = callSpace ? callSpace.name : other ? callSpot(other).name : `another ${word('space')}`;
    if (!await confirmDialog(hangUpQuestion({ on, verb: runningIn(spaceId) || !here ? 'join' : 'start', here, device: !callSpace, run: askJoin(spaceId) }))) return false;
    if (callSpace) stopCall(); // the others there are told as they see me go; on another device the server ends it as this one joins
    return true;
  } finally {
    askingHangUp = false;
  }
}
// --- the entry in the top bar while Away on a call I am not looking at: back to it, or hang up ---
const pageOverShown = () => !$('page-overlay-frame').hidden;
const awayEntry = createAwayEntry({
  at: () => (callSpace && isAway && !guestMode && (!inCall || viewingHome || Boolean(placeShown) || pageOverShown()) ? { name: callSpace.name, short: callSpace.short, since: awaySince } : null),
  onBack: () => backToCall(),
  onHangUp: () => { if (inCall) hangUp(); else stopCall(); },
});
nav.register({ id: 'call-away', bar: 'primary', zone: 'right', group: 'notices', groupOrder: 90, order: 88, phone: 'bar', element: awayEntry.el, visible: awayEntry.shown });
function paintAway() {
  awayEntry.paint();
  paintColumn(); // a conversation's card says Away
  nav.draw('primary');
  // A page over the space drops its own way back while this one shows (brand.js, wireOverlayBack).
  try { $('page-overlay-frame').contentDocument?.dispatchEvent(new CustomEvent('app:call-away')); } catch { /* not a page of ours */ }
}
window.callAwayShown = () => awayEntry.shown();
function backToCall() {
  if (!callSpace) return;
  if (inCall) { returnToCanvas(); return; }
  if (pageOverShown()) closeOverlay({ moving: true });
  hidePlace();
  reconnectTo(callSpace.id);
}
// Into a private conversation I started or accepted: a call and nothing else, so nothing is asked and a call I am on moves
// with me; refused, I stay on the one I have. Away on it, hanging it up is asked.
async function joinPrivate(spaceId) {
  if (!callSpace) return joinInvitedSpace(spaceId);
  if (isAway) { // on a call I am not on now: asked, as starting one here is
    if (callSpace.id !== spaceId && !await freeToJoin(spaceId, { here: false })) return;
  } else {
    try { await askJoin(spaceId)(); } catch (err) {
      noticeToast(err.message, { kind: 'danger' });
      return;
    }
  }
  if (!$('page-overlay-frame').hidden) closeOverlay({ moving: true });
  await reconnectTo(spaceId, '', { joinCall: true });
}
// Whoever asked may have left meanwhile, and then it is over: said here, and I stay where I am.
async function acceptInvite({ spaceId, fromName }) {
  await loadPresence();
  if (presenceRead && !presenceSpaces.some((r) => r.id === spaceId)) { noticeToast(`${fromName || 'They'} left, so the private conversation is over.`); return; }
  joinPrivate(spaceId);
}
// An invitation accepted on this page (the toast in brand.js asks; a page that handles it says so).
document.addEventListener('app:invite-accept', (event) => {
  event.preventDefault();
  acceptInvite(event.detail);
});

// What the link behind the entry under way names, { space, place }: 'module' (openInSpace), 'dashboard' (Home's Dashboard link and More),
// or '' for none. enterSpace reads it once.
let landOn = null;
async function openInSpace(spaceId, moduleId, ref) {
  const answer = await moveCallChoice(spaceId); // 'move' at once when it is this space
  if (answer === 'stay') return;
  // A page open over the space, or in Home's place, gives way (Search opens from there too).
  if (!$('page-overlay-frame').hidden) closeOverlay({ moving: entered && currentSpace?.id !== spaceId });
  hidePlace();
  if (entered && currentSpace?.id === spaceId) {
    returnToCanvas();
    hideDashboard();
    canvas.open(moduleId);
    if (ref) canvas.openRef(ref); // a module button on Home opens the module alone
    return;
  }
  canvas.requestOpen(moduleId, ref);
  landOn = { space: spaceId, place: 'module' }; // straight to it (enterSpace)
  await moveToSpace(spaceId, answer);
}
// A pull (into an aside, or back: "Pull participants back", "Rejoin call", following the others back) moves the call
// with you (Thomas, 2026-09-30, "Pull keeps you on the call"): `keepCall` says this is one, and if I was on the call I
// am on the new one without a click, through the same join check and microphone rules as a click (startCall). Out of
// the call, I land out of it. Going somewhere myself joins only when I said so (`joinCall`: moveCallChoice, or a private
// conversation of mine). Either way a microphone that was off, muted or held off while Away, is off on the new call too
// (Thomas, 2026-12-27: "Arrive muted"); push to talk holds its own off anyway.
// Moving is leaving this space (its live stream closes, the call here ends) and entering the next (its live stream opens).
// With no `spaceId` (back from an aside whose space is gone) there is nowhere to go on to: the call ends and Home shows.
// `away`: the call stays on without me (setAway), as it does whenever I am Away on another space's call and only move on; in its own
// space again, enterSpace takes it up.
async function reconnectTo(spaceId, statusText, { keepCall = false, joinCall = false, away = false } = {}) {
  const stayOnCall = Boolean(keepCall) && Boolean(callSpace); // read before leaving, which ends the call here
  const carry = Boolean(spaceId) && (away || callSpace?.id === spaceId || (callElsewhere() && !stayOnCall && !joinCall));
  if (carry) setAway(true);
  const muted = Boolean(callSpace) && !prefs.ptt && !call.localParticipant.isMicrophoneEnabled; // as is this
  // Out of an aside to where it came from is leaving it (to anywhere else it stays, on its card in the left nav).
  const out = entered && inAside() && !carry && (spaceId || null) === (currentSpace.origin || null) ? asideNow() : null;
  if (entered) leaveSpaceNow(statusText || `left the ${word('space')}`, { keepCall: carry, moving: Boolean(spaceId) });
  else {
    if (callSpace && !carry) stopCall();
    if (statusText) setStatus(statusText);
  }
  if (out) leaveTalk(out);
  if (!spaceId) return landOnHome();
  await join(spaceId, { joinCall: stayOnCall || joinCall, muted, pull: true });
}

// Admin only: pick who to pull into a private space with me -- click a
// tile's door icon to add or remove them, then confirm once ready.
function toggleAsideSelection(identity, button) {
  if (asideSelection.has(identity)) asideSelection.delete(identity);
  else asideSelection.add(identity);
  button.classList.toggle('selected', asideSelection.has(identity));
  updateAsideConfirm();
}

function updateAsideConfirm() {
  const overlay = $('aside-overlay');
  if (!overlay) return;
  overlay.hidden = asideSelection.size === 0;
  const n = asideSelection.size;
  const names = [...asideSelection].map((k) => presenceUsers.get(k)?.displayName || k);
  // An ordinary (recorded) aside and an off-the-record word are separate
  // permissions -- see Settings > Roles and /api/asides.
  const canAside = canDo('startAside') && features.allowAsides;
  const canPrivate = canDo('privateCall') && features.allowPrivate;
  $('aside-confirm').hidden = !canAside;
  $('aside-confirm-private').hidden = !canPrivate;
  $('aside-overlay-prompt').textContent = canAside ? `Step aside with ${names.join(' & ')}?` : `Have a private word with ${names.join(' & ')}?`;
  $('aside-confirm-label').textContent = n === 1 ? 'Step aside' : `Step aside with ${n}`;
  $('aside-confirm-private-label').textContent = n === 1 ? 'Privately' : `Privately with ${n}`;
}

// Back out without pulling anyone: un-pick everyone, door icons included.
function cancelAsideSelection() {
  for (const key of asideSelection) tiles.get(key)?.querySelector('.tile-aside')?.classList.remove('selected');
  asideSelection.clear();
  updateAsideConfirm();
}

// Admin only: pull one or more people who are currently in the call into a
// new space with me, for a word away from the rest. `priv` marks a real
// off-the-record word (Studio hides it from the recording, and the stream
// doesn't follow me there) rather than an in-fiction private moment (still
// recorded, just muted/dimmed on the main feed while it's happening).
async function pullAside(identities, priv = false) {
  try {
    const { aside } = await api('POST', '/api/asides', { with: identities, private: priv });
    asideSelection.clear();
    await reconnectTo(aside.id, priv ? 'stepping aside privately...' : 'stepping aside...', { keepCall: true });
  } catch (err) {
    setStatus(`pull aside: ${err.message}`, true);
  }
}

// "Back to <space>": return to the space a pull-aside space came from
// (Home when that space is gone), and bring whoever else is still in
// there with me. An owner who only looked in goes back alone.
async function returnFromAside() {
  const { origin } = currentSpace;
  if (!inTalk()) return reconnectTo(presenceSpaces.some((r) => r.id === origin) ? origin : null, 'back to the call...', { keepCall: inCall });
  try {
    const { space: homeSpace } = await api('POST', '/api/asides/return');
    await reconnectTo(homeSpace && homeSpace.id, 'back to the call...', { keepCall: inCall });
  } catch (err) {
    setStatus(`${backLabel().toLowerCase()}: ${err.message}`, true);
  }
}

// Out of an aside for good: its card goes at once, the server is told (left-column.js leaveConversation), and with the last of us it ends.
async function leaveTalk(aside) {
  if (!aside || !me?.key || !(aside.members || []).includes(me.key)) return; // an owner who looked in was never one of them
  const mark = presenceSpaces.find((r) => r.id === aside.id);
  if (mark) mark.left = [...new Set([...(mark.left || []), me.key])];
  if (callElsewhere() && callSpace.id === aside.id) stopCall();
  paintColumn();
  await leaveConversation(aside, nameOfKey);
  loadPresence();
}

// Leaving entirely (not "Back to <space>": I'm not going anywhere myself). A private conversation goes on without me until the others leave
// too (GitHub #2244). An ordinary aside is a moment out of a space: whoever is still in it goes back there, as Back to <space> sends them.
async function leaveSpace() {
  // On a call, Leave drops it: ask first (Thomas, 2026-11-01). Off a call it is one tap.
  // A kick or the space ending does not come through here (leaveKicked, leaveSpaceNow), so they never ask.
  if (inCall && !await confirmDialog({ title: `Leave and end your call?`, message: `You leave ${inAside() ? spaceName : `this ${word('space')}`} and the call.`, action: 'Leave', cancel: 'Stay', kind: 'destructive' })) return;
  if (!entered) return; // the space ended while the question was open
  const talk = asideNow();
  if (talk && !talk.private && inTalk()) await api('POST', '/api/asides/return').catch(() => {});
  if (entered) leaveSpaceNow(talk ? `left ${spaceName}` : undefined);
  if (talk) leaveTalk(talk);
}

// The breadcrumb in the top bar's anchor (plan-primary-nav.md, decision 14): nothing on home; in a space, its name,
// current; in an aside, the parent's name (a button that goes back to it, decision 25, through the crumb's
// listener below), then "<Aside word>: <the others' first names>", current. The space bar no longer names the space.
// The top bar is told where this page is present, for the switcher's mark.
function crumbSegmentHtml(seg, icon) {
  const inner = `<i class="${icon.includes(' ') ? icon : `fa-solid fa-${icon}`} fa-fw" aria-hidden="true"></i><span class="crumb-label">${escapeHtml(seg.label)}</span>`;
  // An aside's parent segment says what it does: "Back to <space>" (its title and its accessible name).
  // Each segment is a top-bar link to look at (`core-link`, as Calendar, Map and Spaces are), so it can't drift from them.
  if (seg.action) return `<button type="button" class="crumb-here core-link crumb-link" data-crumb-action="${seg.action}" title="${escapeHtml(seg.title || seg.label)}" aria-label="${escapeHtml(seg.title || seg.label)}">${inner}</button>`;
  // A div, not a span: the top bar's left zone is .brand, whose `span` rule sizes the environment's name.
  return `<div class="crumb-here core-link"${seg.current ? ' aria-current="location"' : ''} title="${escapeHtml(seg.label)}">${inner}</div>`;
}
function updateCrumb() {
  const connected = entered && currentSpace;
  setPresentSpace(connected ? (currentSpace.isAside ? currentSpace.origin || null : currentSpace.id) : null);
  document.body.classList.toggle('in-aside', Boolean(connected) && inAside()); // its call area holds the note with Join the call (style.css)
  // What the anchor shows is anchorSegments() (primary-nav.js, held by check-nav): the space's breadcrumb, nothing while
  // home is shown over it, or a guest link's space before the guest enters.
  let space = null;
  let parentName = '';
  let others = [];
  let originSpace = null;
  if (currentSpace?.isAside) {
    originSpace = presenceSpaces.find((r) => r.id === currentSpace.origin) || null;
    parentName = originSpace && !originSpace.isAside ? spaceDisplayName(originSpace) : '';
    others = (currentSpace.members || []).filter((k) => k !== me?.key).map((k) => presenceUsers.get(k)?.displayName).filter(Boolean);
    space = { isAside: true };
  } else if (currentSpace) {
    space = { name: spaceName };
  }
  const segs = anchorSegments({ space, viewingHome, guestSpaceName: guestMode ? guestSpaceName : '', parentName, asideWord: word('aside', { cap: true }), others });
  const iconOf = (seg) => (!currentSpace ? spaceCrumbIcon(null) : currentSpace.isAside ? (seg.action ? spaceCrumbIcon(originSpace) : 'people-arrows') : spaceCrumbIcon(currentSpace));
  setTopbarLocation(segs.map((seg) => crumbSegmentHtml(seg, iconOf(seg))).join('<span class="crumb-sep" aria-hidden="true">&rsaquo;</span>'));
  // The one bar (step 7): the switcher reads the last segment.
  const last = segs[segs.length - 1] || null;
  paintSpaceSwitcher(last, last ? iconOf(last) : spaceCrumbIcon(null));
  setInSpace(oneBar());
  syncSpaceNav(); // the left nav: in a space wider than a phone, its name the space's
  if (settingUp && !canSetUp()) spaceSetup.cancel(); // home over the space, an aside, a space left: Set up ends
  placeSetupName(); // while setting up, the current segment is the name's input
  paintBackToCall();
  nav.draw('secondary');
  updatePhaseChip(); // the strip follows the breadcrumb: shown in a space, gone on home, in an aside and for a guest
}

// `joinCall`: a pull moving my call with me, or my own answer to the question on moving (reconnectTo); entering a space never
// joins by itself, unless the space's "Join on entry" is on (autoJoinOnEntry, in enterSpace). `muted`: that join leaves the
// microphone off. `pull`: this is a move from another space, not
// the person entering again, so having left the call still counts (leftCall stays).
// Entering is opening the space's live stream (openLive): its first `ready` is the server's yes, its refusal the error
// said on Home (no such space, not one of mine). The call service is never asked.
async function join(spaceId, { joinCall = false, muted = false, pull = false } = {}) {
  if (!pull) leftCall = false; // entering again: a person who left the call may be joined again
  tapPending = false; quietJoin = false; if (tapToast) tapToast.close(); // a tap asked for in the last space is not this one's
  viewingHome = false; // entering any space shows it, and its breadcrumb, whatever was on screen before
  currentLayoutTab = null; // entering a space opens on its own first workspace (firstTabFor), never the last space's
  syncConferenceView();
  $('join-error').hidden = true;
  for (const b of document.querySelectorAll('[data-join]')) b.disabled = true;
  const entry = ++entries;
  let placed = false;
  try {
    setStatus('connecting...');
    // Fresh permissions each join -- an admin may have changed them since
    // this page loaded.
    me = (await api('GET', '/api/me')).user;
    if (entry !== entries) return; // another entry began meanwhile
    // The space as the page already lists it; presence fills the rest in when it answers and does not hold the entry
    // (GitHub #71).
    heldLook = null;
    useEnvironmentLook(); // the last space's words and phases never show in this one while its own are read
    const known = presenceSpaces.find((r) => r.id === spaceId);
    currentSpace = known || { id: spaceId, name: spaceName, members: [], pending: true };
    if (!currentSpace.pending) spaceName = spaceDisplayName(currentSpace);
    placed = true;
    const lookTarget = known ? lookSpaceOf(known, spaceId) : undefined;
    let lookStamp = known ? known.phaseStamp : null; // read before the look, so a change in between is read again
    let lookRead = lookTarget === undefined ? null : fetchSpaceLook(lookTarget); // alongside the live stream
    await liveOpened(openLive(spaceId));
    if (entry !== entries) return;
    // One the page does not list yet (an aside made a moment ago, an invitation's): presence first, so an aside is
    // entered as an aside (adoptPendingSpace), never asked for a space's modules and chat.
    if (currentSpace.pending) await loadPresence();
    else loadPresence();
    if (entry !== entries) return;
    // This space's words and phases are in before the canvas and the chat draw text that names a level.
    const lookId = lookSpaceOf(currentSpace, spaceId);
    if (lookTarget === undefined) { lookStamp = currentSpace.phaseStamp; lookRead = fetchSpaceLook(lookId); }
    const lookIn = await lookRead;
    if (entry !== entries) return;
    adoptLook(lookId, lookIn, lookStamp);
    await canvas.refresh(currentSpace.isAside ? null : currentSpace.id); // asides have no modules
    if (entry !== entries) return;
    if (!currentSpace.isAside) await refreshLayouts(); // the workspaces, and the person's last one, are known before the canvas opens
    if (entry !== entries) return;
    spaceName = spaceDisplayName(currentSpace);
    applyPermissions();
    updateRecallButton();
    enterSpace({ joinCall, muted });
  } catch (err) {
    if (err?.closed || entry !== entries) return; // given way to another entry
    landOn = null;
    if (placed) leaveSpaceNow(''); // back on Home, the space not kept
    setStatus('', false);
    forgetSpace(); // a space that cannot be joined is not remembered, so a reload does not try it again
    $('join-error').textContent = err.message;
    $('join-error').hidden = false;
  } finally {
    if (entry === entries) {
      for (const b of document.querySelectorAll('[data-join]')) b.disabled = false;
    }
  }
}
// Entries counted, so one given up for another (a move while still entering) stops where it is.
let entries = 0;
// How long entering waits for the live stream's first answer. Past it the page goes in anyway, the stream still trying
// (Reconnecting in Chat's status line), so a slow proxy never holds anyone at the door.
const LIVE_ENTER_WAIT_MS = 10000;
async function liveOpened(opened) {
  let timer = null;
  try {
    await Promise.race([opened, new Promise((resolve) => { timer = setTimeout(resolve, LIVE_ENTER_WAIT_MS); })]);
  } finally {
    clearTimeout(timer);
  }
}

// A guest link: locked to the one space the link is for, no space picker, no
// account -- everything past the live stream opening is identical to a real member's join.
async function joinAsGuest(joinedId, joinedName) {
  $('guest-join-error').hidden = true;
  leftCall = false; // a fresh entry
  tapPending = false; quietJoin = false; if (tapToast) tapToast.close();
  const entry = ++entries;
  let placed = false;
  try {
    setStatus('connecting...');
    spaceName = joinedName;
    // Same as a member's join: the live stream, and presence fills in the members when it answers.
    const known = presenceSpaces.find((r) => r.id === joinedId);
    heldLook = null;
    useEnvironmentLook();
    currentSpace = known || { id: joinedId, name: joinedName, members: [], pending: true };
    placed = true;
    await liveOpened(openLive(joinedId));
    if (entry !== entries) return;
    loadPresence();
    adoptLook(joinedId, await fetchSpaceLook(joinedId), known ? known.phaseStamp : null); // a link guest's token or a door guest's cookie rides on the read
    if (entry !== entries) return;
    await canvas.refresh(currentSpace.isAside ? null : currentSpace.id);
    if (entry !== entries) return;
    if (!currentSpace.isAside) await refreshLayouts(); // the shared workspace a guest is shown (decision 14), known before the canvas opens
    if (entry !== entries) return;
    applyPermissions();
    updateRecallButton();
    enterSpace();
  } catch (err) {
    if (err?.closed || entry !== entries) return;
    if (placed) leaveSpaceNow('');
    setStatus('', false);
    $('guest-join-error').textContent = err.message;
    $('guest-join-error').hidden = false;
    if (doorGuest) setStatus(err.message, true); // their form is never shown
  }
}

// Shared by join() and joinAsGuest() once the live stream has opened: in the space, the canvas shown, and what this
// space starts with opened. No call: that is Start or Join call (startCall).
function enterSpace({ joinCall = false, muted = false } = {}) {
  entered = true;
  const back = callElsewhere() && callSpace.id === currentSpace.id; // the space of the call I am Away on: on it again, before anything draws
  if (back) inCall = true;
  console.debug('[app] in', currentSpace.id);
  if (!guestMode && currentSpace && !currentSpace.isAside) { rememberSpace(currentSpace.id); markEntered(currentSpace.id); } // an aside is gone once it ends, so it is not kept
  $('join').hidden = true;
  $('guest-join').hidden = true;
  $('canvas').hidden = false;
  viewingHome = false; // every way into a space (join, a pull, an invitation, a reload) lands here
  hidePlace();
  updateCrumb();
  document.body.classList.add('in-space');
  holdSpaceEntry();
  wake();
  setStatus(`in ${spaceName}`);
  if (!currentSpace.isAside) {
    renderChatHistory(currentSpace.id);
    if (chatInput) chatInput.loadThread();
    loadLinkKeeper(currentSpace.id); // who keeps links here, and whether this person may (plan-chat-links.md)
  } else {
    if (canDo('chatRead')) renderChatHistory(currentSpace.id);
    chatInput?.loadThread(); // its one view: no Assistant here
  }
  paintAsideChat();
  canvas.updateMenu();
  agentReview.refresh(); // the Agents entry, for this space's approvers
  // A fresh request, else the workspace this visit opens on (firstTabFor: the person's last, else the space's first visit) as
  // this person left it. The conference in the column opens in "Not in a call": entering never joins, and the microphone is
  // asked for only on a join. Restoring is not a change: nothing is written for the tab.
  // Where it lands (landingFor; plan-project-dashboard.md, "What a project opens with"): the Dashboard, with the first tab's workspace
  // ready behind it for Continue, or a workspace itself; a link to a module or an object (openInSpace) goes straight to it (decision 5).
  const place = currentSpace.isAside ? null : landingFor(landOn && landOn.space === currentSpace.id ? landOn.place : '');
  const keepView = phoneWidth() && landOn?.place === 'module' && landOn.space === currentSpace.id; // moved to open an object: it stays showing
  landOn = null;
  const onWorkspace = Boolean(place) && place !== DASHBOARD;
  currentLayoutTab = currentSpace.isAside ? null : onWorkspace ? place : firstTabFor();
  syncConferenceView();
  canvas.restore({ tab: currentLayoutTab, ...startOf(currentLayoutTab) });
  const landed = place === DASHBOARD && showDashboard({ focus: true }); // the workspace (and its floating modules) wait behind it
  if (currentLayoutTab === 'conference' && !landed) { syncConferenceView(); layoutNote('Conference layout.'); }
  if (onWorkspace) showPicked(place); // a workspace the entry lands on
  applyColumnPref(); // the always-on column, open or a rail, as this space was left
  const enteredId = currentSpace.id;
  refreshLayouts(); // drawn again: the tab shown marked, the faces
  sayWhere();
  syncCallControl(); // who is in the call, for the conference's "Not in a call" note
  // An aside opens on its call: its conference shows, "Not in a call" with Join the call until someone joins.
  if (currentSpace.isAside && !joinCall && !back) canvas.showBuiltin('conference');
  // A pull while I was on the call, or a move I said to join on (reconnectTo): straight onto this one, with the conference showing,
  // through the join check and the microphone rules a click goes through; muted before, muted here (quietJoin). Not awaited: the space is entered either way, and a
  // refusal is said in the "Not in a call" note as for a click. The space's "Join on entry"
  // (autoJoinOnEntry) joins the same way, once per entry, with the microphone and camera off; blocked or refused, the Join row stays.
  if (back) comeBackToCall({ keepView });
  else if (joinCall) { quietJoin = muted; joinTheCall({ keepView }); }
  else if (autoJoinOnEntry()) {
    if (browserNeedsTap()) askForTap();
    else { quietJoin = true; joinTheCall({ keepView }); }
  }
  // The space's own welcome note, once, the first time this person enters it (welcome-note.js): after the environment's
  // note when both are due, never over it, and not when they have left again meanwhile. An aside has none.
  if (!currentSpace.isAside) {
    spaceWelcomeOnEnter({ id: enteredId, name: spaceName }, {
      link: guestToken ? { token: guestToken, pass: guestPass } : null,
      stillIn: () => entered && currentSpace?.id === enteredId,
    });
  }
}

// Start the conference: connect to the call service, tiles for everyone in it, their media, and my own microphone.
// Runs only on a join: a click (the green phone or "Join the call"), or a pull that finds me on the call, which joins
// the new space's call from enterSpace() (entering a space otherwise never joins).
// The server is asked first (POST /api/call/join: the calls cap, then the call's token, the only way to one); a refusal
// is said in the "Not in a call" note and nothing is asked of the microphone. Then the call service, with that token: if
// it can't be reached (none running, none set up), the note says the call could not start, and the space goes on as it
// was. Every wait can outlast a stop (Hang up, the Conference switched off, leaving): after each one the join backs out
// if that happened, releasing what it got, and never publishes the microphone or says "on" after a stop.
let callGeneration = 0; // stopCall() counts it up, so a join still waiting sees it was stopped
let callJoining = null; // the join under way, until it is in the call or has backed out
async function startCall() {
  if (callJoining) await callJoining; // a join stopped part-way backs out first: the two would share the microphone
  if (callSpace || callJoining || !entered || !currentSpace) return;
  const quiet = quietJoin; // joining on entry: the microphone and camera stay off, nothing is asked of the person yet
  quietJoin = false;
  const generation = callGeneration;
  // A stop came meanwhile (stopCall counts callGeneration up: a hang up, leaving, the call service dropping the join),
  // or the conference closed. Once on the call, going Away to another space is not a stop.
  const stopped = () => generation !== callGeneration || (!callSpace && (!entered || !canvas.builtinOpen('conference')));
  // Back out of a stopped join. If nothing has stopped the call yet (the call or the module went some other way),
  // stop it now, which disconnects and releases everything; else release what this join got after the stop.
  const backOut = async (published) => {
    if (callSpace && generation === callGeneration) { await stopCall(); return; }
    if (published && call.state === 'connected') await call.localParticipant.unpublishTrack(published, true).catch(() => {});
    await disconnectCall(); // what this join connected, if it got that far
    closeMic();
  };
  let settle;
  callJoining = new Promise((resolve) => { settle = resolve; });
  try {
    setJoinProblem('');
    let ticket = null; // the call's token, the only one there is (the server mints it only here)
    try {
      ticket = await api('POST', '/api/call/join', guestToken ? { guest: guestToken, pass: guestPass } : { space: currentSpace?.id });
    } catch (err) {
      if (!stopped()) setJoinProblem(joinRefusal(err));
      return;
    }
    if (stopped()) return;
    await disconnectCall(); // a call still closing (a hang up a moment ago, a move) finishes first
    if (stopped()) return;
    // Nothing is received until the tracks are asked for (subscribeAll), so autoSubscribe is off.
    const addressProblem = callAddressProblem(ticket.livekitUrl, location.protocol);
    if (addressProblem) {
      console.warn('[app] the call address:', ticket.livekitUrl, addressProblem.kind);
      if (!stopped()) setJoinProblem(addressProblem.say);
      return await backOut();
    }
    try {
      await call.connect(ticket.livekitUrl, ticket.token, { autoSubscribe: false });
    } catch (err) {
      let ticketHost = '';
      try { ticketHost = new URL(ticket.livekitUrl).host; } catch { /* the helper says the address */ }
      console.warn('[app] the call service:', err, { callHost: ticketHost, page: location.origin, callNameLength: String(ticket.call || '').length });
      const problem = callConnectProblem(err, ticket.livekitUrl);
      if (!stopped() && problem.say) setJoinProblem(problem.say, problem.detail);
      return await backOut();
    }
    if (stopped()) return await backOut();
    console.debug('[app] on the call in', currentSpace.id);
    callSpace = callSpot(currentSpace);
    inCall = true;
    startCallTime();
    if (tapPending) { tapPending = false; paintJoinCall(); syncCallPlace(); }
    if (tapToast) tapToast.close();
    syncCallControl();
    setNoCall(false);
    canvas.updateMenu(); // the phone's Conference tab carries its in-call dot
    // "on", with away said in the same request when joining while away (or it was lost).
    sayPresence({ onCall: true, away: isAway, awayMessage: isAway ? awayMessage : '' });
    drawCall();
    // Only the microphone publishes on join. The camera stays off until
    // deliberately turned on -- a safety default, so nobody's video goes out
    // before they mean it to, and camera permission is only ever asked for
    // once someone actually reaches for it. toggleCam()'s setCameraEnabled
    // call already handles publishing a fresh track the first time, same as
    // it does for anyone who declined the camera here and turns it on later.
    let haveMic = false;
    if (quiet) {
      // Joined on entry: no microphone is opened, so the browser asks for none. Turning it on later opens it (turnMicOn).
      console.debug('[app] joined with the microphone and camera off');
    } else try {
      const track = await openMic();
      if (stopped()) return await backOut();
      await call.localParticipant.publishTrack(track, { source: Track.Source.Microphone, name: 'microphone' });
      if (stopped()) return await backOut(track);
      haveMic = true;
      console.debug('[app] published audio');
      // Away when joining: the microphone stays off and comes on with Back, unless push to talk keeps it off anyway.
      if (isAway) awayRestoreMic = !prefs.ptt;
      if (prefs.ptt || isAway) {
        await call.localParticipant.setMicrophoneEnabled(false);
        if (stopped()) return await backOut(track);
      }
    } catch (err) {
      if (stopped()) return await backOut();
      console.warn('[app] no microphone:', err.message);
    }
    updateMuted(call.localParticipant);
    updateCamera(call.localParticipant);
    await fillDevices();
    if (stopped()) return await backOut();
    reflectMic();
    $('cam').classList.remove('on');
    $('cam').classList.add('off');
    if (inCall) setStatus(haveMic || quiet ? `in ${spaceName}` : `in ${spaceName} (no microphone)`);
    // Call position: Floating window, the person's own choice, floats it from the column as they join.
    if (columnPref.callFloat && callWhere() === 'column' && !conferenceShown()) canvas.liftBuiltin('conference', true, 'person'); // never on the Conference layout: the call is the page
    applyLayout();
  } finally {
    callJoining = null;
    settle();
  }
}
// Everyone on the call, as tiles with their media.
function drawCall() {
  tileFor(call.localParticipant);
  applyMirror();
  for (const p of call.remoteParticipants.values()) {
    if (!shownInCall(p)) continue;
    tileFor(p);
    subscribeAll(p);
    updateMuted(p);
    updateCamera(p);
    showAway(p);
  }
  reconcileGhostTiles(); // anyone else in this space who's aside elsewhere, without waiting for the next poll
}
function dropTiles() {
  for (const [, tile] of tiles) tile.remove();
  tiles.clear();
  for (const [, tile] of ghostTiles) tile.remove();
  ghostTiles.clear();
  canvasDoc().querySelectorAll('audio').forEach((el) => el.remove());
}
// Away, and off to another space or Home without this one (leaveSpaceNow): connected to the call still, nothing sent, nothing
// received, nothing drawn. comeBackToCall() takes it up when its space is entered again.
function carryCall() {
  inCall = false;
  if (call.localParticipant.isScreenShareEnabled) call.localParticipant.setScreenShareEnabled(false).catch(() => {});
  $('screen-share').classList.remove('on');
  for (const p of call.remoteParticipants.values()) for (const pub of p.trackPublications.values()) pub.setSubscribed(false);
  dropTiles();
}
function comeBackToCall({ keepView = false } = {}) {
  if (phoneWidth() && !keepView) hideDashboard();
  if (!canvas.showBuiltin('conference', { keepView })) { stopCall(); return; } // it may not open here any more
  callSpace = callSpot(currentSpace);
  startCallTime();
  setNoCall(false);
  drawCall();
  syncCallControl();
  canvas.updateMenu();
  setAway(false);
  applyLayout();
}
// Someone Away on the call who leaves it was not here to say goodbye, so the others are told (a person who was here is seen to go).
// They may read as off the call (the live stream) a moment before the call service says they went.
const leftAway = new Set();
function noteLeftAway(before, people) {
  const still = new Map(people.map((p) => [p.key, p]));
  for (const p of before) if (p.onCall && p.away && !still.get(p.key)?.onCall) leftAway.add(p.key);
  for (const p of people) if (p.onCall) leftAway.delete(p.key);
}
function sayLeftAway(participant) {
  const key = participant.identity;
  const wasAway = leftAway.delete(key) || Boolean(tiles.get(key)?.classList.contains('tile-away'));
  if (!inCall || !wasAway || Date.now() - (startedAsides.get(key)?.at || 0) < STARTED_ASIDE_MS) return; // a pull into an aside says so on their tile
  noticeToast(`${participant.name || presenceUsers.get(key)?.displayName || 'Someone'} left the call`);
}
// Why the server would not let me on: its own sentence when it gave one (the calls cap's refusal); anything else (no answer, a
// 500 page, a proxy's 502) is said plainly, never as "HTTP 500".
const joinRefusal = (err) => (err.status && err.serverSaid ? err.message : 'Could not reach the server to join the call. Try again in a moment.');
// The join check's refusal (or no answer), said plainly where the person is looking: an error notice in Chat's status
// line (chatNotice) while the chat is in sight, else a toast (a phone showing the Conference or a module, the side
// column collapsed, the chat closed). '' says nothing (the notice clears itself).
function setJoinProblem(text, detail = '') {
  if (!text) return;
  if (chatInSight()) chatNotice(detail ? `${text} ${detail}` : text, true);
  else noticeToast(text, { kind: 'danger', text: detail });
}
// Whether the chat is where the person can read it: the space's open, not behind the collapsed column, and on a phone the
// view being shown.
function chatInSight() {
  if (!canvas.builtinOpen('chat') || (canvas.columnMode() && columnCollapsed())) return false;
  const shown = canvas.shownView();
  return shown === null || shown === 'chat';
}

// On a phone Chat is read once it is the view shown.
function readChatInSight() {
  if ((!unread && !assistantNew) || !entered || !chatInSight()) return;
  chatViews?.seen();
  if (!unread) return;
  unread = 0;
  canvas.setBuiltinUnread('chat', assistantNew);
}

// Leave the conference and stay in the space: disconnect from the call service (which stops sending and receiving
// media; everyone else drops my tile as I leave it there), drop the tiles, and say I am off the call on the live stream.
// All but the disconnect happens at once, so leaving the space (leaveSpaceNow) can go on straight after.
async function stopCall() {
  callGeneration += 1; // a join still under way backs out (it may not be in the call yet)
  setJoinProblem('');
  if (!callSpace) return;
  sayPresence({ onCall: false, away: false, awayMessage: '' }); // away ends with the call (below)
  callSpace = null;
  leftAway.clear();
  inCall = false;
  stopCallTime();
  const ending = disconnectCall(); // the call service only: the page stays in the space
  closeMic();
  // Away is a conference state: going out of the call ends it without a word to anyone.
  resetAway();
  dropTiles();
  asideSelection.clear();
  updateAsideConfirm();
  $('cam').classList.remove('on');
  $('cam').classList.add('off');
  $('screen-share').classList.remove('on');
  toggleTray(false);
  closeSettings();
  if (entered) setStatus(`in ${spaceName}`);
  syncCallControl();
  syncShareLift(); // the tiles are gone: a lifted conference goes back into the column
  canvas.updateMenu(); // and loses it
  if (!entered && liveStream && !liveSpaceId) { const home = liveStream; liveSaying.then(() => { if (liveStream === home && !callSpace) closeLive(); }); } // Home's stream was for the call
  await ending;
}

// The hang-up button. In a pop-out window the canvas comes back to the page first, since the
// Layout button that brings the conference back is in the page's header.
// Hang up leaves the call but keeps the conference module, which says "Not in a call" while the toolbar's phone turns
// green to dial back in; the module's own close (its titlebar x) is what closes it. The whole-call popout comes back
// in with the call, as before.
function hangUp() {
  if (pipWindow) closePopout();
  leftCall = true; // their own choice: not joined again until they enter again (GitHub #199)
  // The call's own window or a floating call comes back to the column with it (its strip is the call's, out of it).
  if (canvas.columnMode() && callWhere() !== 'column') canvas.returnBuiltin('conference');
  stopCall();
  setNoCall(true);
}
function setNoCall(off) {
  $('conference').classList.toggle('call-off', off); // the section's state; .no-call is the note laid over the tiles
  $('no-call').hidden = !off;
  $('conf-close').dataset.tip = off ? 'Close' : 'Leave the call and close';
  $('conf-close').setAttribute('aria-label', $('conf-close').dataset.tip);
  syncWhoIsInCall();
  const h = $('hangup');
  h.classList.toggle('danger', !off);
  h.classList.toggle('dial', off);
  h.dataset.tip = off ? 'Join the call' : `Leave the call (you stay in the ${word('space')})`;
  h.setAttribute('aria-label', off ? 'Join the call' : 'Leave the call');
  h.querySelector('i').className = 'fa-solid fa-phone fa-fw'; // the handset, turned down to hang up (style.css)
}
// Join the call from outside the conference: the space bar's Join the call, and a pull that finds me on the call
// (enterSpace). Shows the Conference the way its Show switch does (canvas.showBuiltin: opened if hidden, brought
// into view on a phone), so its "Not in a call" note is there to say a refusal, then joins through startCall(), the
// one join path. Nothing happens where the conference may not open.
// `keepView`: a phone that landed on a module (a moved-to object) keeps that module showing; the call still joins.
function joinTheCall({ keepView = false } = {}) {
  if (!canvas.showBuiltin('conference', { keepView })) return;
  startHere().catch((err) => setStatus(`call: ${err.message}`, true));
}
// Off the call I am on somewhere else first, when I say so (freeToJoin); staying on it, nothing here changes.
async function startHere() {
  if (await freeToJoin()) await startCall();
  else quietJoin = false;
}
// The toolbar's phone: red hangs up, green dials back in.
function phoneButton() {
  if (inCall) hangUp();
  else startHere().catch((err) => setStatus(`call: ${err.message}`, true));
}

// The microphone on: the one this page publishes (with its level and gate) when none is yet, as after joining on entry,
// else the one already there.
async function turnMicOn() {
  const lp = call.localParticipant;
  if (!lp.getTrackPublication(Track.Source.Microphone)) {
    const track = await openMic();
    await lp.publishTrack(track, { source: Track.Source.Microphone, name: 'microphone' });
    return;
  }
  await lp.setMicrophoneEnabled(true);
}
async function toggleMic() {
  if (!inCall) return;
  const enabled = !call.localParticipant.isMicrophoneEnabled;
  // Away, nobody hears you: coming back (the away button) is what turns the microphone on again.
  if (enabled && isAway) { setStatus('away: come back to turn your microphone on'); return; }
  try {
    if (enabled) await turnMicOn(); else await call.localParticipant.setMicrophoneEnabled(false);
  } catch (err) {
    setStatus(`microphone: ${err.message}`, true);
  }
  reflectMic();
}

let camToggling = false;
async function toggleCam() {
  if (!inCall) return;
  // getUserMedia (plus the retry above) can take a moment -- without this
  // guard a quick double-tap fires a second toggle before the first one has
  // actually turned the camera on, landing on whichever finishes last.
  if (camToggling) return;
  const enabled = !call.localParticipant.isCameraEnabled;
  // Away, nobody sees you: coming back (the away button) is what turns the camera on again.
  if (enabled && isAway) { setStatus('away: come back to turn your camera on'); return; }
  camToggling = true;
  $('cam').classList.add('loading');
  try {
    await setCameraEnabledWithRetry(enabled);
    if (enabled) await keepCameraOffWhileAway();
    // A camera change made while away with the camera off (restartCamera) is applied now it is on: turning it on
    // alone would open the device it had before.
    if (enabled && awayRestartCam && !isAway && call.localParticipant.isCameraEnabled) {
      awayRestartCam = false;
      await restartCamera();
    }
    if (enabled && prefs.background !== 'none') await applyBackground(); // a fresh track on re-enable needs the processor reapplied
  } catch (err) {
    setStatus(`camera: ${err.message}`, true);
  }
  camToggling = false;
  $('cam').classList.remove('loading');
  const on = call.localParticipant.isCameraEnabled;
  $('cam').classList.toggle('on', on);
  $('cam').classList.toggle('off', !on);
  updateCamera(call.localParticipant);
}

// Right after a reconnectTo() (stepping into or back from an aside/private),
// the camera device can still be a beat from actually releasing on the OS
// side -- most often on mobile -- so the very next getUserMedia can fail
// with NotReadableError even though nothing is really wrong. One short
// retry covers that without making a real failure (denied permission, no
// camera at all) wait needlessly.
async function setCameraEnabledWithRetry(enabled) {
  try {
    await call.localParticipant.setCameraEnabled(enabled, enabled ? videoConstraints() : undefined);
  } catch (err) {
    if (!enabled || err?.name !== 'NotReadableError') throw err;
    await new Promise((resolve) => setTimeout(resolve, 700));
    await call.localParticipant.setCameraEnabled(enabled, enabled ? videoConstraints() : undefined);
  }
}

// What each screen share quality asks for. Sizes, frame rates and bitrates are LiveKit's ScreenSharePresets
// (livekit-client 2.22.3): h720fps5 800 kbps, h720fps15 1.5 Mbps, h1080fps15 2.5 Mbps, h1080fps30 5 Mbps.
const SCREEN_QUALITIES = {
  '720p5': { width: 1280, height: 720, fps: 5, bitrate: 800000 },
  '720p15': { width: 1280, height: 720, fps: 15, bitrate: 1500000 },
  '1080p15': { width: 1920, height: 1080, fps: 15, bitrate: 2500000 },
  '1080p30': { width: 1920, height: 1080, fps: 30, bitrate: 5000000 },
};

// Desktop sharing: LiveKit's own screen-share track (getDisplayMedia under
// the hood), published and rendered as its own tile -- see screenTileFor.
async function toggleScreenShare() {
  if (!inCall) return;
  try {
    const starting = !call.localParticipant.isScreenShareEnabled;
    const q = SCREEN_QUALITIES[prefs.screenQuality] || SCREEN_QUALITIES['1080p15'];
    await call.localParticipant.setScreenShareEnabled(starting, starting ? { audio: true, resolution: { width: q.width, height: q.height, frameRate: q.fps } } : { audio: true },
      starting ? { screenShareEncoding: { maxBitrate: q.bitrate, maxFramerate: q.fps } } : undefined);
  } catch (err) {
    // cancelling the browser's own share picker throws too -- not a real error
    if (err?.name !== 'NotAllowedError') setStatus(`screen share: ${err.message}`, true);
  }
  const on = call.localParticipant.isScreenShareEnabled;
  $('screen-share').classList.toggle('on', on);
  $('screen-share').dataset.tip = on ? 'Stop sharing your screen' : 'Share your screen';
}

// What I hear is off while I have muted it (deafened) or am away (setAway): every remote
// audio element, including any attached later (attachTrack), wherever the canvas is.
const hearingOff = () => !!prefs.deafened || isAway;
function applyHearing() {
  canvasDoc().querySelectorAll('audio').forEach((el) => { el.muted = hearingOff(); });
}
// Mute what I hear: everyone else's audio, not my own mic -- for when a
// phone call or something else needs the space quiet for a minute without
// actually leaving or muting yourself to the others.
function applyDeafen() {
  applyHearing();
  $('deafen').classList.toggle('on', !prefs.deafened);
  $('deafen').classList.toggle('off', prefs.deafened);
  $('deafen').dataset.tip = prefs.deafened ? 'Unmute what you hear' : 'Mute what you hear';
}

function toggleDeafen() {
  prefs.deafened = !prefs.deafened;
  savePrefs();
  applyDeafen();
}

$('mic').addEventListener('click', toggleMic);
$('cam').addEventListener('click', toggleCam);
$('deafen').addEventListener('click', toggleDeafen);
$('screen-share').addEventListener('click', toggleScreenShare);
applyDeafen();
$('mic-select').addEventListener('change', async (e) => {
  prefs.micId = e.target.value;
  savePrefs();
  if (mic.ctx) await openMic().catch((err) => setStatus(`microphone: ${err.message}`, true));
});
$('cam-select').addEventListener('change', async (e) => {
  prefs.camId = e.target.value;
  savePrefs();
  await restartCamera();
});
$('speaker-select').addEventListener('change', async (e) => {
  prefs.speakerId = e.target.value;
  savePrefs();
  await applySpeaker();
});
// A device picked outside the call (the camera and microphone check, device-check.js) is this page's choice too.
document.addEventListener('app:devices', async ({ detail }) => {
  Object.assign(prefs, detail);
  if (detail.micId !== undefined && mic.raw) await openMic().catch((err) => setStatus(`microphone: ${err.message}`, true));
  if (detail.camId !== undefined && inCall) await restartCamera();
  if (detail.speakerId !== undefined) await applySpeaker();
});
$('test-speaker').addEventListener('click', () => testSpeaker(prefs.speakerId).catch((err) => setStatus(`test speaker: ${err.message}`, true)));
$('master-volume').addEventListener('input', (e) => {
  prefs.masterVolume = Number(e.target.value);
  savePrefs();
  syncCallPrefs({ masterVolume: prefs.masterVolume });
  $('volume-value').textContent = `${prefs.masterVolume}%`;
  applyMasterVolume();
});
$('gain').addEventListener('input', (e) => {
  prefs.gain = Number(e.target.value);
  savePrefs();
  syncCallPrefs({ gain: prefs.gain });
  applyMicSettings();
});
$('gate').addEventListener('input', (e) => {
  prefs.gate = Number(e.target.value);
  savePrefs();
  syncCallPrefs({ gate: prefs.gate });
  applyMicSettings();
});
for (const id of ['noise', 'echo', 'agc']) {
  $(id).addEventListener('change', async (e) => {
    prefs[id] = e.target.checked;
    savePrefs();
    syncCallPrefs({ [id]: prefs[id] });
    if (mic.ctx) await openMic().catch((err) => setStatus(`microphone: ${err.message}`, true));
  });
}
$('talk-mode').addEventListener('change', (e) => setPushToTalk(e.target.value === 'ptt'));
$('screen-quality').addEventListener('change', (e) => {
  prefs.screenQuality = e.target.value; // used the next time you share; a share already running keeps its quality
  savePrefs();
  syncCallPrefs({ screenQuality: prefs.screenQuality });
});
$('quality').addEventListener('change', async (e) => {
  prefs.quality = Number(e.target.value);
  savePrefs();
  syncCallPrefs({ quality: prefs.quality });
  await restartCamera();
});
$('mirror').addEventListener('change', (e) => {
  prefs.mirror = e.target.checked;
  savePrefs();
  syncCallPrefs({ mirror: prefs.mirror });
  applyMirror();
});
$('background-mode').addEventListener('change', async (e) => {
  prefs.background = e.target.value;
  savePrefs();
  syncCallPrefs({ background: prefs.background });
  await applyBackground();
});

function applyMirror() {
  const tile = call.localParticipant && tiles.get(call.localParticipant.identity);
  if (tile) tile.classList.toggle('mirror', prefs.mirror);
}

const MEDIAPIPE_ASSET_PATHS = { tasksVisionFileSet: '/lib/mediapipe-wasm', modelAssetPath: '/models/selfie_segmenter.tflite' };

// Blur, or a still picture (set on your profile page), behind your own
// camera -- entirely client-side (LiveKit's server never sees the real
// background or the other way around; this runs on the same track before
// it's published, same idea as a mirror flip). The model is real weight --
// a WASM runtime plus an ML segmenter -- so it's only fetched the first
// time someone actually turns either of these on, not on every join.
async function applyBackground() {
  const pub = call.localParticipant?.getTrackPublication(Track.Source.Camera);
  if (!pub?.track) return; // camera off right now; applied when it comes back on
  try {
    if (prefs.background === 'blur') {
      const { BackgroundBlur } = await import('/lib/track-processors.mjs');
      await pub.track.setProcessor(BackgroundBlur(10, undefined, undefined, { assetPaths: MEDIAPIPE_ASSET_PATHS }));
    } else if (prefs.background === 'image') {
      const { VirtualBackground } = await import('/lib/track-processors.mjs');
      await pub.track.setProcessor(VirtualBackground(`/img/${encodeURIComponent(me.key)}/background?v=${Date.now()}`, undefined, undefined, { assetPaths: MEDIAPIPE_ASSET_PATHS }));
    } else {
      await pub.track.stopProcessor();
    }
  } catch (err) {
    setStatus(`background: ${err.message}`, true);
    prefs.background = 'none';
    savePrefs();
    $('background-mode').value = 'none';
  }
}

async function restartCamera() {
  const pub = call.localParticipant?.getTrackPublication(Track.Source.Camera);
  if (!pub?.track) return;
  // Away: a restart asks the browser for the camera afresh, so it waits for Back (setAway).
  if (isAway) { awayRestartCam = true; return; }
  try {
    await pub.track.restartTrack(videoConstraints());
  } catch (err) {
    setStatus(`camera: ${err.message}`, true);
  }
}
$('hangup').addEventListener('click', phoneButton);
// The breadcrumb is drawn again with every updateCrumb() call, so one delegated listener on the stable container: an
// aside's parent segment goes back to it (decision 25), as the call's Back to <space> does.
$('back-to-call').addEventListener('click', () => returnFromAside());
$('no-call-back').addEventListener('click', () => returnFromAside());
$('topbar-crumb').addEventListener('click', (event) => {
  const action = event.target.closest('[data-crumb-action]')?.dataset.crumbAction;
  if (action === 'rejoin') returnFromAside();
});
$('aside-confirm').addEventListener('click', () => pullAside([...asideSelection]));
$('aside-confirm-private').addEventListener('click', () => pullAside([...asideSelection], true));
$('aside-cancel').addEventListener('click', cancelAsideSelection);
$('aside-overlay').addEventListener('click', (e) => { if (e.target === e.currentTarget) cancelAsideSelection(); });
window.addEventListener('beforeunload', () => call.disconnect());

$('chat-close').addEventListener('click', () => toggleChat(false));
$('chat-more').addEventListener('click', (event) => {
  event.stopPropagation();
  const button = event.currentTarget;
  const items = [
    { icon: 'download', label: 'Save the chat', onPick: () => saveChat() },
  ];
  // Clear… (plan-chat-clear.md): by type, for whoever has something here they could clear. Guests never.
  if (canClearChat() && clearChoices(chatLog, { by: me.key, moderator: canModerateChat() }).length) {
    items.push({ icon: 'eraser', label: 'Clear…', onPick: () => openClearChatMenu(button) });
  }
  if (canModerateChat()) {
    items.push({ icon: 'trash', label: 'Delete the chat', danger: true, onPick: () => openConfirmMenu(button, {
      confirm: 'Delete the chat for everyone?',
      hint: 'Every message goes, for everyone, private ones too.',
      armed: true,
      onConfirm: async () => {
        const space = currentSpace;
        if (!space) return;
        try {
          await api('DELETE', `/api/spaces/${encodeURIComponent(space.id)}/chat`);
        } catch (err) {
          chatNotice(err.message || 'Could not delete the chat.', true);
          return;
        }
        dropSharedChat();
        try {
          localStorage.removeItem(chatHistoryKey(space.id));
          localStorage.removeItem(chatClearedKey(space.id));
        } catch {
          // the server already deleted it
        }
      },
    }) });
  }
  // Only the chat's items; the call's own are on the call's title bar menu (callMenuItems).
  openHostMenu(button, items);
});
// Pictures added to the box and not yet sent: a thumbnail each above the text, with an x. Send sends them; Escape or the x takes them off.
const pendingPics = []; // { file, url }
function paintPendingPics() {
  const row = $('chat-pics');
  row.replaceChildren();
  for (const p of pendingPics) {
    const tile = document.createElement('span');
    tile.className = 'chat-pic-thumb';
    const img = document.createElement('img');
    img.src = p.url;
    img.alt = p.file.name || 'Picture';
    const x = document.createElement('button');
    x.type = 'button';
    x.className = 'sdk-icon-btn btn-quiet btn-small chat-pic-x';
    x.setAttribute('aria-label', `Remove ${p.file.name || 'picture'}`);
    x.dataset.tip = 'Remove';
    x.innerHTML = '<i class="fa-solid fa-xmark fa-fw" aria-hidden="true"></i>';
    x.addEventListener('click', () => { removePendingPic(p); $('chat-input').focus(); });
    tile.append(img, x);
    row.appendChild(tile);
  }
  row.hidden = pendingPics.length === 0;
  resizeChatInput();
}
function addPendingPics(files) {
  const space = currentSpace;
  if (!space || !canDo('sendPictures')) return;
  for (const file of files) pendingPics.push({ file, url: URL.createObjectURL(file) });
  paintPendingPics();
}
function removePendingPic(p) {
  const at = pendingPics.indexOf(p);
  if (at < 0) return;
  pendingPics.splice(at, 1);
  URL.revokeObjectURL(p.url);
  paintPendingPics();
}
function clearPendingPics() {
  for (const p of pendingPics.splice(0)) URL.revokeObjectURL(p.url);
  paintPendingPics();
}
// Sends what is held, in the order added; the box is emptied first, so a second Send never sends them twice.
async function sendPendingPics() {
  const files = pendingPics.map((p) => p.file);
  clearPendingPics();
  for (const f of files) await sendImage(f);
}
$('chat-file').addEventListener('change', () => {
  addPendingPics(imageFiles($('chat-file').files));
  $('chat-file').value = '';
});
$('chat').addEventListener('paste', (event) => {
  const files = imageFiles(event.clipboardData?.files);
  if (!files.length) return;
  event.preventDefault();
  addPendingPics(files);
});
$('chat').addEventListener('dragover', (event) => {
  event.preventDefault();
  $('chat').classList.add('drop');
});
$('chat').addEventListener('dragleave', () => $('chat').classList.remove('drop'));
$('chat').addEventListener('drop', (event) => {
  event.preventDefault();
  $('chat').classList.remove('drop');
  addPendingPics(imageFiles(event.dataTransfer?.files));
});
const chatInput = attachChatInput({
  $,
  api,
  guestToken, // a guest link has no session; the citations call carries it (GitHub #395)
  word,
  getSpace: () => currentSpace,
  isOwner: () => hasOwnerRights(me),
  getMe: () => me,
  isGuest: () => !me?.key || me.role === 'guest' || Boolean(guestToken),
  keepStoredLink,
  canvas,
  resizeChatInput,
  renderMarkup,
  frameMessage,
  addStored: (m, opts) => addStoredMessage(m, opts),
  openMenu: openHostMenu,
  openObject: (ref) => openAttentionTarget(ref.module, ref),
  pictureBlob: (entry) => pictureBlob(entry),
  addPicture: () => $('chat-file').click(),
  mayMention: mayMentionHere,
  canAddPicture: () => canDo('sendPictures'),
  conversation: () => (inAside() ? { hint: privateWords(asideSaid(asideNow())).hint } : null),
  isShown: chatInSight,
  // The Assistant's new results count on the rail and Chat's switch too (GitHub #203).
  onAssistantNew: (n) => {
    assistantNew = n;
    canvas.setBuiltinUnread('chat', unread + assistantNew);
    syncRail();
  },
});
chatViews = chatInput;
chatAbout = createChatAbout({
  el: $('chat-about'),
  box: $('chat-input'),
  said: (entry) => ({ who: entry.by && entry.by === me?.key ? 'yourself' : whoInWords(entry), text: quotedWords(entry) }),
  offer: editOfferOf,
  save: saveEdit,
  marked: (entry) => {
    for (const el of $('messages').querySelectorAll('.message.editing')) el.classList.remove('editing');
    if (entry) chatMessageNode(entry.id)?.classList.add('editing');
  },
  resized: () => keepChatEnd(resizeChatInput),
  note: (text) => chatNotice(text, true),
});
createLatest({ list: $('messages'), button: $('chat-latest') });
keepArranged($('messages'));
chatNoteFn = (text, error) => chatInput.note(text, error);
chatLongFn = () => chatInput.paintLong();
paintChatConn();
document.addEventListener('chat-tools-changed', () => fitChatChrome());
askInChat = (input) => chatInput.askAbout(input);
attachInChat = (input) => chatInput.attach(input);
const mentionPicker = createMentionPicker({
  area: $('chat-input'),
  people: loadChatPeople,
  self: () => me?.key || '',
  when: () => mayMentionHere() && chatInput.view() === 'discussion' && (inAside() || !$('chat-input').value.startsWith('/')),
  onPick: (p) => pickedNames.set(p.key, p.name),
  portraitUrl: spacePortraitUrl,
});
$('chat-input').addEventListener('input', () => { if ($('chat-input').value.includes('@') && mayMentionHere()) loadChatPeople(); }); // a name pasted or typed out counts too
$('chat-input').addEventListener('input', () => typingSender.typed(typingTarget()));
// Sent, cleared, a command put in the box (each resizes it), or the other view (its tools are painted again).
document.addEventListener('chat-tools-changed', checkTyping);
$('chat-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const text = $('chat-input').value.trim();
  // A dropped object stands in for the words in the Assistant: the server then asks its usual question about it.
  if (!canDo('chat')) return;
  if (chatAbout.editing()) {
    const size = [...text].length;
    if (size > 1000) chatNotice(`A message is at most 1,000 characters; this one is ${size.toLocaleString('en-US')}.`, true);
    else await chatAbout.save();
    return;
  }
  if (!text && pendingPics.length && chatInput.view() === 'discussion') { await sendPendingPics(); return; }
  if (!text && !chatInput.canAskEmpty()) return;
  // Where the line goes: a command runs in the Assistant, switching there from the Discussion, in either view; in the
  // Assistant a pasted import answer is brought in and any other words ask the AI; in the Discussion words are a
  // message for everyone.
  // The box no longer cuts a long paste; a message over the limit says so and stays in the box.
  const long = [...text].length;
  if (long > 1000 && chatInput.view() === 'discussion' && (inAside() || !text.startsWith('/'))) { chatNotice(`A message is at most 1,000 characters; this one is ${long.toLocaleString('en-US')}.`, true); return; }
  const route = chatInput.routeLine(text);
  if (route.run === 'import') {
    if (await chatInput.importText(route.line)) {
      $('chat-input').value = '';
      resizeChatInput();
      chatInput.resetHint();
    }
    return;
  }
  if (route.run === 'command' || route.run === 'ai') {
    if (await (route.run === 'ai' ? chatInput.ask(route.line) : chatInput.handleSubmit(route.line))) {
      $('chat-input').value = '';
      resizeChatInput();
      chatInput.resetHint();
    }
    return;
  }
  if (route.run !== 'message') return;
  const answers = chatAbout.take();
  $('chat-input').value = '';
  resizeChatInput();
  chatInput.resetHint();
  if (pendingPics.length) await sendPendingPics();
  await sendChatText(text, answers);
});
// Enter sends, as in any chat; Shift+Enter makes a new line. There is no Send button. A phone keyboard's Enter or Send
// key may not report a key (Android keyboards send "Unidentified"), so the line break it asks for is taken too: a
// break asked for without Shift is a send (beforeinput).
let chatShift = false;
$('chat-input').addEventListener('keydown', (event) => {
  chatShift = event.shiftKey;
  if (mentionPicker.key(event)) return;
  if (event.key === 'Escape' && pendingPics.length) { event.preventDefault(); clearPendingPics(); return; }
  if (event.key === 'Escape' && !$('chat-about').hidden && chatAbout.cancel()) { event.preventDefault(); event.stopPropagation(); return; }
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
  event.preventDefault();
  $('chat-form').requestSubmit();
});
$('chat-input').addEventListener('keyup', () => { chatShift = false; });
$('chat-input').addEventListener('blur', () => { chatShift = false; });
$('chat-input').addEventListener('beforeinput', (event) => {
  if ((event.inputType !== 'insertLineBreak' && event.inputType !== 'insertParagraph') || chatShift || event.isComposing) return;
  event.preventDefault();
  if (mentionPicker.isOpen()) { mentionPicker.pick(); return; }
  $('chat-form').requestSubmit();
});
// The line above the box takes its room from the list: a reader at the end stays there.
let chatWasAtEnd = true; // as the reader last scrolled
$('messages').addEventListener('scroll', () => { const l = $('messages'); chatWasAtEnd = l.scrollHeight - l.scrollTop - l.clientHeight < 8; }, { passive: true });
function keepChatEnd(change) {
  const list = $('messages');
  const atEnd = chatWasAtEnd;
  change();
  if (atEnd) list.scrollTop = list.scrollHeight;
}
// Grows with the text up to a few lines, then scrolls -- resetting height
// to 'auto' first is what lets scrollHeight shrink back down too, not just
// grow, when a line is deleted. The field is border-box, so its edge is added back (else five lines show a scrollbar);
// its max-height stops it at five lines (system.css, the chat block).
function resizeChatInput() {
  const el = $('chat-input');
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
  if (chatLongFn) chatLongFn();
  checkTyping();
}
$('chat-input').addEventListener('input', resizeChatInput);

// Wraps the current selection (or just inserts an empty pair, cursor
// landing in the middle) in the chat input with the given marker --
// **bold**, *italic*, `code`, matching what renderMarkup() understands.
function wrapChatSelection(marker) {
  const el = $('chat-input');
  const { selectionStart: start, selectionEnd: end, value } = el;
  const selected = value.slice(start, end);
  el.value = value.slice(0, start) + marker + selected + marker + value.slice(end);
  el.focus();
  const from = start + marker.length;
  el.setSelectionRange(from, from + selected.length);
  resizeChatInput();
}
$('chat-bold').addEventListener('click', () => wrapChatSelection('**'));
$('chat-italic').addEventListener('click', () => wrapChatSelection('*'));
$('chat-code').addEventListener('click', () => wrapChatSelection('`'));
// Prefixes the current line (or every non-blank line the selection spans)
// with "- ", rather than wrapping like the others -- a list marker belongs
// at the start of a line, not around a span of text.
$('chat-list').addEventListener('click', () => {
  const el = $('chat-input');
  const { selectionStart: start, selectionEnd: end, value } = el;
  const lineStart = value.lastIndexOf('\n', start - 1) + 1;
  const lineEnd = value.indexOf('\n', end) === -1 ? value.length : value.indexOf('\n', end);
  const block = value.slice(lineStart, lineEnd);
  const newBlock = block.split('\n').map((l) => (l.trim() ? `- ${l}` : l)).join('\n');
  el.value = value.slice(0, lineStart) + newBlock + value.slice(lineEnd);
  el.focus();
  el.setSelectionRange(lineStart, lineStart + newBlock.length);
  resizeChatInput();
});
$('chat-format-bar').addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  $('chat-help-popup').hidden = true;
  closeEmojiPicker();
  if (chatInput) { chatInput.hidePicker(); }
  $('chat-input').focus();
});
$('chat-help').addEventListener('click', (e) => {
  e.stopPropagation();
  closeEmojiPicker();
  if (chatInput) chatInput.hidePicker();
  const help = $('chat-help-popup');
  help.hidden = !help.hidden;
  if (!help.hidden) placeAbove(help, visibleAnchor($('chat-help')));
});
document.addEventListener('click', (e) => {
  if (!$('chat-help-popup').hidden && !e.target.closest('#chat-help-popup')) $('chat-help-popup').hidden = true;
  if (chatInput && !e.target.closest('#chat-plus, #chat-command-menu')) chatInput.hidePicker();
});

// The chat's Emoji button opens the shared emoji picker (public/emoji-picker.js) on the same list as the reaction tray (the
// owner sets it under Manage > Environment > Reactions and Icons), kept whenever that list is loaded. A pick goes into the
// message at the cursor.
let chatEmojiList = [];
function renderChatEmoji(reactions) {
  chatEmojiList = reactions;
  $('chat-emoji').hidden = reactions.length === 0;
}
$('chat-emoji').addEventListener('click', (e) => {
  e.stopPropagation();
  $('chat-help-popup').hidden = true;
  if (chatInput) chatInput.hidePicker();
  openEmojiPicker({
    anchor: visibleAnchor($('chat-emoji')),
    list: chatEmojiList,
    label: 'Emoji',
    onPick: (r) => {
      const el = $('chat-input');
      const { selectionStart: start, selectionEnd: end, value } = el;
      el.value = value.slice(0, start) + r.glyph + value.slice(end);
      el.focus();
      const at = start + r.glyph.length;
      el.setSelectionRange(at, at);
      resizeChatInput();
    },
  });
});

$('layout').addEventListener('click', cycleView);
$('layout-pick').addEventListener('click', (e) => {
  const b = e.target.closest('[data-view]');
  if (b) setView(b.dataset.view);
});
window.addEventListener('resize', applyLayout);

$('floatbar').addEventListener('click', (event) => {
  const trigger = event.target.closest('[data-settings]');
  if (trigger) openSettings(trigger.dataset.settings);
});

// --- floatbar overflow -------------------------------------------------------
// Only "More" and hang up always show; everything else collapses into "More"
// (rather than wrapping to a second row) as the bar runs out of room, lowest
// data-collapse first -- the extras, then chat, then camera, then the
// microphone last. See fitFloatbar(), called from applyLayout() whenever the
// canvas (or the chat next to it) changes size.
const FLOATBAR_ALL = [...$('floatbar').children];
const FLOATBAR_COLLAPSE_ORDER = FLOATBAR_ALL.filter((el) => el.dataset.collapse).sort(
  (a, b) => Number(a.dataset.collapse) - Number(b.dataset.collapse)
);
// In the always-on column the toolbar is the whole toolbar too (plan-one-bar.md, step 6): a wrapping row of at most
// two rows under the tiles; what still does not fit folds into "..." (lowest data-collapse first, call-toolbar.js),
// which opens on the shared menu (openFoldedMenu). The folded ones are marked data-folded (style.css hides them), so
// a control hidden for its own reason (no screen share here) keeps its own `hidden`.
const FLOATBAR_ROWS_IN_COLUMN = 2;
const floatbarInColumn = () => Boolean(confEl.closest('.side-column-strip'));
function fitFloatbar() {
  const bar = $('floatbar');
  // Put everything back in its original spot first -- simplest way to get a
  // stable, correctly-ordered result every time rather than tracking where
  // each collapsed item needs to be spliced back in.
  for (const item of FLOATBAR_ALL) { bar.appendChild(item); delete item.dataset.folded; }
  $('floatbar-more').hidden = true;
  if (floatbarInColumn()) $('floatbar-more').setAttribute('aria-haspopup', 'menu'); // the column's "..." opens a menu
  else $('floatbar-more').removeAttribute('aria-haspopup');
  if (floatbarInColumn()) {
    $('floatbar-overflow').hidden = true;
    fitFloatbarInColumn(bar);
    fitChatChrome();
    return;
  }
  for (const item of FLOATBAR_COLLAPSE_ORDER) {
    if (bar.scrollWidth <= bar.clientWidth) break;
    if (item.hidden) continue; // already hidden by its own logic (no room link, say) -- moving it won't help
    $('floatbar-overflow').appendChild(item);
    $('floatbar-more').hidden = false;
  }
  fitChatChrome();
}

function fitFloatbarInColumn(bar) {
  const more = $('floatbar-more');
  if (!bar.clientWidth) return; // not drawn (out of the call, the column collapsed): fitted again when it shows
  const style = getComputedStyle(bar);
  const width = bar.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
  const gap = parseFloat(style.columnGap) || 0;
  more.hidden = false; // measured with the rest, then hidden again unless something folds
  const items = FLOATBAR_ALL.map((el) => ({
    id: el.id || el.querySelector('.fbtn')?.id,
    el,
    width: el.getBoundingClientRect().width,
    priority: el.dataset.collapse === undefined ? null : Number(el.dataset.collapse),
    hidden: el.id === 'floatbar-more' ? false : el.hidden,
  }));
  const folded = foldCallToolbar({ items, width, gap, rows: FLOATBAR_ROWS_IN_COLUMN, more: 'floatbar-more' });
  for (const it of items) if (folded.includes(it.id)) it.el.dataset.folded = '1';
  more.hidden = folded.length === 0;
}
// The column's "..." on the shared menu: each folded control in the toolbar's order, by its own tooltip, and its
// settings caret as an entry of its own. A pick clicks the control itself, so it does just what it does on the toolbar.
function openFoldedMenu(trigger) {
  const entries = [];
  for (const el of FLOATBAR_ALL) {
    if (!el.dataset.folded || el.hidden) continue;
    const btn = el.matches('button') ? el : el.querySelector('.fbtn');
    if (!btn || btn.hidden) continue;
    entries.push({ icon: rowIcon(btn), label: btn.getAttribute('aria-label') || btn.dataset.tip || btn.title, onPick: () => btn.click() });
    const caret = el.querySelector('.fbtn-caret');
    if (caret) entries.push({ icon: 'sliders', label: caret.getAttribute('aria-label') || caret.title, onPick: () => caret.click() });
  }
  openHostMenu(trigger, entries);
}

// The same fold as the conference bar, for a row of icon buttons in the chat: lowest data-collapse
// first (left to right) into that row's "...". A button hidden for its own reason (Bring in research
// when it does not apply) is left alone. data-collapsed marks the ones this fold hid, so they can come back.
function rowIcon(el) {
  const node = el.querySelector('i');
  const match = node && node.className.match(/fa-(?!solid|regular|fw\b)([a-z0-9-]+)/);
  return match ? match[1] : '';
}
function rowLabel(el) {
  const named = el.matches('button') ? el : el.querySelector('button');
  return (named && (named.getAttribute('aria-label') || named.dataset.tip || named.title)) || el.getAttribute('aria-label') || 'More';
}
function fitRow(bar) {
  if (!bar) return;
  const more = bar.querySelector('[data-more]');
  const items = [...bar.querySelectorAll('[data-collapse]')].filter((el) => !el.dataset.off).sort(
    (a, b) => Number(a.dataset.collapse) - Number(b.dataset.collapse)
  );
  for (const item of items) {
    if (!item.dataset.collapsed) continue;
    item.hidden = Boolean(item.dataset.off); // a tool the view does not use stays away (chat-input.js paintModeTools)
    delete item.dataset.collapsed;
  }
  if (more) more.hidden = true;
  if (!bar.clientWidth) return;
  const spills = () => {
    const edge = bar.getBoundingClientRect();
    return [...bar.querySelectorAll('button')].some((child) => {
      if (child.hidden || child.closest('[hidden]')) return false;
      const box = child.getBoundingClientRect();
      return box.left < edge.left - 1 || box.right > edge.right + 1;
    });
  };
  let guard = 0;
  while (spills() && guard < 20) {
    const next = items.find((el) => !el.hidden && !el.dataset.collapsed);
    if (!next) break;
    next.hidden = true;
    next.dataset.collapsed = '1';
    if (more) more.hidden = false;
    guard += 1;
  }
}
function fitChatChrome() {
  fitRow($('chat-format-bar'));
}
function openCollapsed(more, bar) {
  const hidden = [...bar.querySelectorAll('[data-collapsed]')];
  openHostMenu(more, hidden.map((el) => ({
    icon: rowIcon(el),
    label: rowLabel(el),
    onPick: () => {
      const btn = el.matches('button') ? el : el.querySelector('button');
      btn?.click();
    },
  })));
}
function visibleAnchor(el) {
  const collapsed = el.closest('[data-collapsed]');
  const more = $('chat-format-more');
  if ((el.hidden || collapsed) && more && !more.hidden) return more;
  return el;
}
for (const barId of ['chat-format-bar']) {
  const bar = $(barId);
  if (!bar) continue;
  const more = bar.querySelector('[data-more]');
  if (more) more.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    openCollapsed(more, bar);
  });
  // The row's own box, not the column: opening the import panel does not resize the column.
  new ResizeObserver(() => fitRow(bar)).observe(bar);
}
$('floatbar-overflow').addEventListener('click', (event) => {
  const trigger = event.target.closest('[data-settings]');
  if (trigger) openSettings(trigger.dataset.settings);
  if (event.target.closest('button')) $('floatbar-overflow').hidden = true;
});
$('floatbar-more').addEventListener('click', (event) => {
  event.stopPropagation();
  if (floatbarInColumn()) { openFoldedMenu($('floatbar-more')); return; } // the column's: the shared menu
  $('floatbar-overflow').hidden = !$('floatbar-overflow').hidden;
});
document.addEventListener('click', (event) => {
  if (!$('floatbar-overflow').hidden && !event.target.closest('#floatbar-overflow') && !event.target.closest('#floatbar-more')) {
    $('floatbar-overflow').hidden = true;
  }
});

// Guests: the space's own reusable join link, same door for everyone at the
// call to open (see the guest-link routes) -- not just an admin.
function say(el, text, error = false) {
  el.textContent = text;
  el.classList.toggle('error', error);
  if (text && !error) setTimeout(() => el.textContent === text && (el.textContent = ''), 3000);
}
async function copyText(text, statusEl) {
  if (await copyOrShow(text) && statusEl) say(statusEl, 'copied');
}
function renderGuestLink() {
  if (guestMode || !currentSpace) return; // a guest has no session to manage this with
  $('guest-section').hidden = !canDo('canInvite');
  const space = presenceSpaces.find((r) => r.id === currentSpace.id);
  const token = space?.guestToken || null;
  const allowed = space?.allowGuests !== false;
  $('guest-link-off-note').hidden = allowed;
  $('guest-link-value').textContent = token ? `${location.origin}/guest/${token}` : 'off';
  $('guest-link-on').hidden = !allowed || !!token;
  $('guest-link-copy').hidden = !token;
  $('guest-link-new').hidden = !allowed || !token;
  $('guest-link-off').hidden = !token;
}
async function setGuestLink(body) {
  try {
    if (body === null) await api('DELETE', `/api/spaces/${encodeURIComponent(currentSpace.id)}/guest-link`);
    else await api('POST', `/api/spaces/${encodeURIComponent(currentSpace.id)}/guest-link`, body);
    await loadPresence();
    renderGuestLink();
  } catch (err) {
    say($('guest-link-status'), err.message, true);
  }
}
$('guest-link-on').addEventListener('click', () => setGuestLink({}));
$('guest-link-new').addEventListener('click', () => setGuestLink({ regenerate: true }));
$('guest-link-off').addEventListener('click', () => setGuestLink(null));
$('guest-link-copy').addEventListener('click', () => copyText($('guest-link-value').textContent, $('guest-link-status')));
$('react-toggle').addEventListener('click', () => toggleTray());
$('react-tray').addEventListener('click', (event) => {
  const button = event.target.closest('[data-reaction]');
  if (!button) return;
  sendReaction(button.dataset.reaction);
  toggleTray(false);
});

// Keyboard: M mic, V camera, D deafen, C chat, L layout, R reactions, S
// screen share (once available), 1 to 6 send a reaction, the account's own
// push-to-talk key held = talk while in that mode, unless typing in a
// field. The account's mute and camera hotkeys (Cmd/Ctrl+D and +E by
// default, set on the profile page) work alongside M and V, not instead
// of them.
document.addEventListener('keydown', onKey);
document.addEventListener('keyup', onKeyUp);
// Whether the key went to a text field. A module that runs in the page keeps its fields in a shadow root, where
// event.target is only the root's host, so the field itself is the first thing on the event's path.
function typing(event) {
  const target = (event.composedPath && event.composedPath()[0]) || event.target;
  if (event.isComposing || event.key === 'Process') return true; // a word being composed with an input method
  return Boolean(target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable
    || (target.matches && target.matches('[role=textbox], [role=searchbox], [role=combobox]'))));
}
// Whether the key came from inside a module that runs in the page (module-host.js marks its container): the module has
// the keyboard, so a single letter is its own.
function inModule(event) {
  const path = event.composedPath ? event.composedPath() : [];
  return path.some((node) => node.hasAttribute && node.hasAttribute('data-in-page-module'));
}
// Where focus last went by keyboard (see pressesControl): taken as focus moves, after a key or a pointer press, so a
// script's focus counts as whatever the person did last (a menu picked by mouse gives its button focus back by mouse).
// The browser's :focus-visible can't tell: by the time the key's own keydown arrives, it already says keyboard.
let byPointer = false;
let keyFocus = null;
function notePointer() {
  byPointer = true;
  keyFocus = null; // a click on the control focus is already on moves no focus, and makes it the mouse's
}
function noteKey() {
  byPointer = false;
}
function noteFocus(event) {
  keyFocus = byPointer ? null : (event.composedPath && event.composedPath()[0]) || event.target;
}
window.addEventListener('keydown', noteKey, true); // the window's capture runs first, before a menu's own keys move focus
document.addEventListener('pointerdown', notePointer, true);
document.addEventListener('focusin', noteFocus, true);
// Whether the key presses the focused control, so push-to-talk leaves it alone: Space or Enter on an entry of an open
// menu, or on a button (or anything playing one) reached by keyboard. A button focused by a mouse click keeps
// push-to-talk, or clicking the mic and then holding Space would press the mic again. Fields are typing()'s.
function pressesControl(event) {
  if (event.key !== ' ' && event.key !== 'Enter') return false;
  const target = (event.composedPath && event.composedPath()[0]) || event.target;
  if (!target || !target.matches) return false;
  if (target.closest('[role=menu]')) return true;
  if (target !== keyFocus) return false;
  return target.matches('button, summary, [role=button], [role=menuitem], [role=menuitemcheckbox], [role=menuitemradio], [role=checkbox], [role=switch], [role=tab]');
}
// Talking stops when the key that started it comes up, wherever focus has moved and whatever modifier came down since
// (pttHeld holds that key's code), or when its release can't reach the page: the window loses focus, is hidden or goes.
function releaseTalk() {
  if (!pttHeld) return;
  pttHeld = false;
  call.localParticipant.setMicrophoneEnabled(false).then(reflectMic).catch(() => {});
}
function releaseWhenHidden(event) {
  if (event.target.visibilityState === 'hidden') releaseTalk();
}
window.addEventListener('blur', releaseTalk);
window.addEventListener('pagehide', releaseTalk);
document.addEventListener('visibilitychange', releaseWhenHidden);
function onKeyUp(event) {
  if (prefs.ptt && pttHeld && event.code === pttHeld) {
    releaseTalk();
    event.preventDefault();
  }
}
function onKey(event) {
  if (!document.body.classList.contains('in-space')) return;
  if (typing(event)) return;
  // Push-to-talk only while in the call: out of it the key does nothing, or holding it would open the microphone
  // (LiveKit publishes one) with the person not in the call. Letting go is safe either way (releaseTalk).
  if (inCall && prefs.ptt && hotkeyMatches(event, prefs.pttKey) && !pressesControl(event)) {
    event.preventDefault();
    if (event.repeat || pttHeld || isAway) return; // away, nobody hears you (setAway)
    pttHeld = event.code;
    turnMicOn().then(reflectMic).catch(() => {});
    return;
  }
  // A module that handled the key (the Whiteboard's tool letters, its Cmd+D) has the keyboard: the call leaves it, and a
  // held key repeating does not flip a toggle.
  if (event.defaultPrevented || event.repeat) return;
  // Configurable mute/camera shortcuts (Cmd/Ctrl+D and +E by default, same
  // as Google Meet) check first since they carry a modifier the plain
  // single-letter shortcuts below intentionally reject.
  if (hotkeyMatches(event, prefs.muteKey)) { toggleMic(); event.preventDefault(); return; }
  if (hotkeyMatches(event, prefs.camKey)) { toggleCam(); event.preventDefault(); return; }
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (inModule(event)) return; // a letter typed inside a module is the module's, used or not
  const key = event.key.toLowerCase();
  if (key === 'm') toggleMic();
  else if (key === 'v') toggleCam();
  else if (key === 'd') toggleDeafen();
  else if (key === 'c') { if (canvas.columnMode() && canvas.builtinOpen('chat')) setColumnCollapsed(!columnCollapsed()); else toggleChat(); } // the column never closes: C collapses it and opens it
  else if (key === 'l') cycleView();
  else if (key === 'r') toggleTray();
  else if (key === 's' && !$('screen-share').hidden) toggleScreenShare();
  else if (key === 'f') toggleFullscreen(event.target.ownerDocument || event.target);
  else if (/^[1-6]$/.test(key)) sendReaction(REACTION_KEYS[Number(key) - 1]);
  else return;
  event.preventDefault();
}

// --- mobile viewport quirks ---------------------------------------------------

// On a phone the keyboard overlays the page, and CSS's own `dvh` is slow to follow the browser's address and tab
// bars: visualViewport.height keeps the shell (and so the Chat input) above both (see body.in-space in style.css).
// Only at phone width (the max-width: 640px rule). A tablet's keyboard or shortcut bar must not shrink the shell,
// so wider than that the properties are removed and the shell is plain 100dvh.
// iOS also pans the visual viewport down (offsetTop) to bring a focused field above the keyboard, and the fixed shell does not
// move with it, so a Chat input made to fit the shrunk height could still sit above the visible part. The shell follows the
// visual viewport's top (--app-top) as well as its height, and so on its scroll, not only its resize.
// Opened from the home screen there are no browser bars, so only a keyboard makes the visible part shorter. iOS can still report
// it short there by the status bar's height (879 of 926px on an iPhone 13 Pro Max), which left an empty band under the tab bar
// (#2363): a shortfall smaller than any on-screen keyboard is not one, and the shell is plain 100dvh.
const KEYBOARD_MIN = 120; // px
function syncViewportHeight() {
  const root = document.documentElement;
  const vv = window.visualViewport;
  const noKeyboard = isInstalled() && window.innerHeight - (vv?.height || window.innerHeight) < KEYBOARD_MIN;
  if (window.innerWidth > 640 || noKeyboard) { root.style.removeProperty('--app-vh'); root.style.removeProperty('--app-top'); return; }
  root.style.setProperty('--app-vh', `${vv?.height || window.innerHeight}px`);
  root.style.setProperty('--app-top', `${vv?.offsetTop || 0}px`);
}
window.visualViewport?.addEventListener('resize', syncViewportHeight);
window.visualViewport?.addEventListener('scroll', syncViewportHeight);
window.addEventListener('resize', syncViewportHeight);
syncViewportHeight();


// --- floating controls: show on movement, hide when the pointer rests --------

const CHROME_IDLE_MS = 3000; // how long the pointer rests before a popped-out call's bars fade
let idleTimer = 0;
const lastPointer = new WeakMap(); // each document's last pointer position, for whether it rests on a bar
// The canvases that hide their chrome when the pointer rests: the page's own, and the one the conference is wrapped in
// when it is popped out into a window of its own (that window's document, not this page's).
function idleCanvases() {
  const out = [$('canvas')];
  const win = canvas.builtinWindow('conference');
  const theirs = win && win.document.querySelector('.canvas');
  if (theirs) out.push(theirs);
  return out;
}
// `doc`: the document the movement happened in, so a pointer on the page does not bring the popped-out window's chrome
// back (or the other way round); with none given, every canvas wakes.
function wake(doc = null) {
  for (const s of idleCanvases()) if (!doc || s.ownerDocument === doc) s.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    // The settings popover, the reaction tray and the floating toolbar live inside the conference section, so they are in
    // whichever document the conference is in: this page's, or its own window's once popped out. An open popover, or a
    // pointer resting on the toolbar, keeps the chrome up. The chat keeps it up only while the call is on this page: in
    // the conference's own window the chat is not there to need it.
    const win = canvas.builtinWindow('conference');
    const doc = win ? win.document : document;
    const shown = (id) => { const el = doc.getElementById(id); return Boolean(el && !el.hidden); };
    // The pointer on either bar, the keyboard in one, or a menu one of them opened keeps them up too.
    const bars = [...doc.querySelectorAll('.conference-head, .video-bar')];
    const at = lastPointer.get(doc);
    const under = at ? doc.elementFromPoint(at.x, at.y) : null; // where the pointer rests (a faded bar ignored it while it came)
    const inUse = bars.some((b) => b.matches(':hover') || b.contains(under) || b.matches(':has(:focus-visible)') || b.querySelector('[aria-expanded="true"]'));
    const keepOpen = shown('settings') || shown('react-tray') || inUse || Boolean(doc.querySelector('.host-menu')) || (!win && canvas.builtinOpen('chat'));
    if (!keepOpen) for (const s of idleCanvases()) s.classList.add('idle');
    else wake();
  }, CHROME_IDLE_MS);
}
function watchPointer(doc) {
  const here = () => wake(doc);
  // Only a pointer that really moved: Chromium sends a mousemove at the same place when what is under a resting pointer
  // changes (a bar fading out), and taking that for a movement would bring the bars straight back, again and again.
  let last = '';
  doc.addEventListener('mousemove', (event) => {
    const at = `${event.screenX},${event.screenY}`;
    if (at === last) return;
    last = at;
    lastPointer.set(doc, { x: event.clientX, y: event.clientY });
    here();
  });
  doc.documentElement.addEventListener('mouseleave', () => lastPointer.delete(doc)); // out of the window: on no bar
  doc.addEventListener('touchstart', here, { passive: true });
  doc.addEventListener('keydown', here);
  doc.addEventListener('focusin', here);
}
watchPointer(document);

// Click anywhere outside the settings popover (but still on the page) closes
// it, same as any other dropdown -- doesn't fire for the gear or any of the
// per-button carets that open it, or for clicks inside the popover itself
// (a link, a colour picker, ...).
function watchOutsideClick(doc) {
  doc.addEventListener('click', (event) => {
    if ($('settings').hidden) return;
    if (event.target.closest('#settings') || event.target.closest('[data-settings]')) return;
    closeSettings();
  });
}
watchOutsideClick(document);

// --- full screen ---------------------------------------------------------------

// Full screen applies to whichever document actually holds the canvas right
// now -- the main window normally, or the popped-out one once it exists.
// Hardcoding `document` here would fullscreen the wrong (empty) window
// once popped out, since that's a separate top-level browsing context.
function toggleFullscreen(doc = canvasDoc()) {
  if (doc.fullscreenElement) {
    doc.exitFullscreen().catch(() => {});
  } else {
    doc.documentElement.requestFullscreen().catch((err) => setStatus(`full screen: ${err.message}`, true));
  }
}
// Not just the click handler -- covers Esc and any other way the browser
// itself might leave full screen, so the button's icon never gets stuck
// showing the wrong state. Registered on the main document up front, and
// on the popout's own document once it exists (see setUpPopoutWindow).
function syncFullscreenButton() {
  const on = !!document.fullscreenElement || !!canvasDoc().fullscreenElement || !!confEl.ownerDocument.fullscreenElement;
  nav.setActive('fullscreen-toggle', on);
  $('fullscreen-toggle').dataset.tip = on ? 'Exit full screen (F)' : 'Full screen (F)';
}
document.addEventListener('fullscreenchange', syncFullscreenButton);

// --- install as an app / pop out ------------------------------------------------
// The entry itself (and the beforeinstallprompt handling behind it) now
// lives in the shared header's account menu -- see accountMenuItems() in
// brand.js -- so this is just the manual-instructions fallback for
// browsers that never fire that event at all. Guests get no install at all
// (Thomas, 2026-10-01): a guest link, or an account whose role is guest, has
// no hint, no note and no service worker (the worker is only there to make the
// site installable).

const isGuestViewer = () => Boolean(guestToken) || me?.role === 'guest';

// Once the page knows who is looking (an account's /api/me has answered): nothing for a guest.
function offerInstall() {
  const hint = describeInstall();
  $('install-hint').textContent = hint;
  $('install-hint').hidden = !hint;
  if (!isGuestViewer() && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
}

function describeInstall() {
  if (isGuestViewer()) return '';
  return isInstalled() ? '' : installHint();
}

// A plain popup window: the whole canvas moves into it and comes back when
// closed, same as before. Used to be Chrome's document picture-in-picture,
// which floats over other windows automatically -- but that API caps
// itself to ~80% of the screen's work area with no way for a page to ask
// for more (confirmed against Chromium's own source, not just guessed),
// which was exactly the "can't make it bigger" complaint this replaces.
// A regular popup can be resized to fill the whole screen like any other
// window; the trade-off is it needs `popup` in its window features (and
// even then, some platforms still show a thin title bar of their own) and
// won't stay above other windows the way picture-in-picture did.
function openPopout() {
  closePageOver(); // the space goes to its window, and the page over it does not cover what is left
  try {
    // Open small (or at the last size used) so it fits beside the game;
    // the tiles fit whatever size the window is dragged to. Pointed at a
    // real (empty) page of ours rather than '' -- a blank popup's address
    // strip reads "about:blank", which looks broken; this way it reads our
    // own domain, which at least looks intentional. Either way the strip
    // itself can't be suppressed (see the comment above).
    const size = prefs.popout || { w: 480, h: 300 };
    const width = Math.max(240, Math.min(size.w, screen.availWidth));
    const height = Math.max(120, Math.min(size.h, screen.availHeight));
    pipWindow = window.open('/popout.html', 'app-popout', `popup,width=${width},height=${height}`);
    if (!pipWindow) throw new Error('the browser blocked the popup -- allow popups for this site and try again');
    pipWindow.addEventListener('load', () => setUpPopoutWindow(pipWindow), { once: true });
    nav.setActive('popout', true);
    $('popout').dataset.tip = 'Pop it back in';
  } catch (err) {
    setStatus(`pop out: ${err.message}`, true);
  }
}

// Runs once /popout.html has actually finished loading in the new window --
// moving the canvas in before then would land it in that page's own
// about:blank-era document, which the real navigation throws away.
function setUpPopoutWindow(win) {
  win.document.title = spaceName;
  for (const sheet of document.querySelectorAll('link[rel="stylesheet"]')) {
    win.document.head.appendChild(sheet.cloneNode(true));
  }
  followTheme(win.document); // light or dark, and a changed theme, follow this page's (brand.js)
  win.document.body.className = 'in-space popout';
  // The whole app moves: the header too, so everything works from where you are. Moving a
  // node adopts it into the new document, video and audio and all.
  win.document.body.appendChild(topbarEl);
  win.document.body.appendChild(spaceBodyEl); // the left nav, the status strip, the canvas and the always-on column beside it, as one
  placeSubnav(); // phone or wide by this window's width now: the tab bar, or the chooser's button and list
  canvas.popped(); // the modules open again in this window
  $('away').hidden = false;
  keepPoppedVideosLive();
  watchPointer(win.document);
  watchOutsideClick(win.document);
  win.document.addEventListener('keydown', onKey);
  win.document.addEventListener('keyup', onKeyUp);
  win.addEventListener('keydown', noteKey, true);
  win.document.addEventListener('pointerdown', notePointer, true);
  win.document.addEventListener('focusin', noteFocus, true);
  win.document.addEventListener('visibilitychange', releaseWhenHidden);
  win.addEventListener('blur', releaseTalk);
  win.addEventListener('pagehide', releaseTalk);
  // Full screen while popped out should fullscreen that window, not the
  // (now mostly empty) main one left behind -- see toggleFullscreen().
  win.document.addEventListener('fullscreenchange', syncFullscreenButton);
  // The header's links would navigate this window away from the call. They bring the app back
  // first, then do their thing on the page.
  win.document.addEventListener('click', (event) => {
    const link = event.target.closest('#topbar a[href]');
    if (!link) return;
    event.preventDefault();
    const href = link.getAttribute('href');
    closePopout();
    if (link.matches('#menu-home, .brand-home')) goingTo(`Go to ${envWord('home')}?`, () => showSpaceList());
    else if (link.matches('[data-overlay-link]')) openLinked(link);
  });
  win.addEventListener('resize', () => {
    prefs.popout = { w: win.innerWidth, h: win.innerHeight };
    savePrefs();
    applyLayout();
  });
  setTimeout(applyLayout, 50);
  win.addEventListener('pagehide', () => {
    document.body.prepend(topbarEl);
    document.body.appendChild(spaceBodyEl);
    placeSubnav(); // and by this window's again
    canvas.popped(); // and back in this one
    $('away').hidden = true;
    pipWindow = null;
    dropPoppedWatches();
    nav.setActive('popout', false);
    $('popout').dataset.tip = 'Pop out into its own window';
    wake();
  });
}
function closePopout() {
  if (pipWindow) pipWindow.close();
}

// LiveKit's adaptive stream stops a remote video it thinks nobody sees: when the main page is hidden
// (document.visibilityState, after a few seconds) or the element is out of the main window's view. It allows for
// Chrome's document picture-in-picture, not for this pop-out window, so a pop-out over a minimised or covered main
// window (an installed app's, most often) froze every video on its last picture. While a remote video is in the
// pop-out, a second watch of ours tells LiveKit it is shown in a window of its own (pictureInPicture, as its own
// picture-in-picture does) and how big it is there; popping back in drops it.
const poppedWatches = new Set(); // { track, info }
function keepPoppedVideoLive(track, video) {
  if ((!pipWindow && !canvas.builtinWindow('conference')) || video.ownerDocument === document || typeof track?.observeElementInfo !== 'function' || !track.isAdaptiveStream) return;
  for (const w of poppedWatches) if (w.info.element === video) return;
  const info = {
    element: video,
    visible: true,
    pictureInPicture: true,
    visibilityChangedAt: 0,
    width: () => video.clientWidth,
    height: () => video.clientHeight,
    observe() {
      const Observer = video.ownerDocument.defaultView?.ResizeObserver;
      this.resize = Observer ? new Observer(() => this.handleResize?.()) : null;
      this.resize?.observe(video);
    },
    stopObserving() { this.resize?.disconnect(); },
  };
  poppedWatches.add({ track, info });
  track.observeElementInfo(info);
}
function keepPoppedVideosLive() {
  for (const p of call.remoteParticipants.values()) {
    for (const pub of p.videoTrackPublications.values()) {
      for (const el of pub.track?.attachedElements || []) keepPoppedVideoLive(pub.track, el);
    }
  }
}
function dropPoppedWatches() {
  for (const { track, info } of poppedWatches) track.stopObservingElementInfo(info); // already gone with a detached video: harmless
  poppedWatches.clear();
}

$('bring-back').addEventListener('click', closePopout);

// --- your profile / Manage, without leaving the call -------------------------
// A real navigation would drop the WebRTC connection (it's tied to the page),
// so these load in an iframe instead: the call keeps running underneath,
// untouched. This page's top bar stays above it, the one bar (GitHub #2191): the loaded page (same origin) draws none of its own
// (brand.js, renderTopbar) and has "Back to [space]" in its heading (wireOverlayBack there). Everyone else at
// the call sees your own tile marked "Away" while you're in there; you
// don't, since you already know.
// What a page over the call (and a composite's page on the canvas: canvas.js, frameParams) is handed: the space's name for its Back.
function overlayParams() {
  return new URLSearchParams({ from: 'space', spaceName });
}
// An empty frame in place of one of this page's, before a page is shown in it and once it closes. The browser counts a frame's
// pages as steps of Back, before this page's own, so in a used frame Back would blank the page over the space instead of
// closing it; a new frame's first page is no step.
function freshFrame(id) {
  const used = $(id);
  const frame = used.cloneNode(false);
  frame.removeAttribute('src');
  used.replaceWith(frame);
}
// The page over the space has one history entry, at any width: Back closes it, as its own Back button does. Without one, Back
// left the space page, which ended the call.
let overlayEntry = null;
function dropOverlayEntry() {
  const entry = overlayEntry;
  overlayEntry = null;
  if (entry) entry.close();
}
function openOverlay(path, name = pageNameOf(path)) {
  return goingTo(`Open ${name}?`, () => showOverlay(path));
}
// What a page over the space is called, for the question.
function pageNameOf(path) {
  const [where] = String(path).split(/[?#]/);
  if (where === '/profile') return 'Profile';
  if (where === '/admin') return 'Manage';
  return destinationsNow().find((d) => d.href === where)?.name || 'this page';
}
function showOverlay(path) {
  const params = overlayParams();
  // The query goes before any #section (Manage's #modules or #add-space), so the page reads both.
  const [where, section] = String(path).split('#');
  if (!overlayEntry) overlayEntry = sheetHistory().open({ wide: true, back: () => closeOverlay() });
  freshFrame('page-overlay-frame');
  $('page-overlay-frame').src = `${where}${where.includes('?') ? '&' : '?'}${params}${section ? `#${section}` : ''}`;
  $('page-overlay-frame').hidden = false;
  setAway(true);
  paintAway(); // Away already: the way back shows over this page too
}
// The page over the space sits under this page's top bar, whatever its height is (a phone's holds the strip too).
if ('ResizeObserver' in window) new ResizeObserver(() => { if (topbarEl.ownerDocument === document) document.documentElement.style.setProperty('--page-over-top', `${topbarEl.offsetHeight}px`); }).observe(topbarEl);
// The owner's notice that the template changed (template-banner.js): drawn when Home loads and again when a page over it closes, since
// Manage may have adopted it. Review opens Manage's Template tab over the page, as the top bar's Manage does (app:open-page).
function templateNotice() {
  return refreshTemplateBanner({
    api,
    review: () => {
      const href = '/admin#template';
      if (document.dispatchEvent(new CustomEvent('app:open-page', { detail: { href, kind: 'manage' }, cancelable: true }))) location.href = href;
    },
  });
}
function closeOverlay({ moving = false } = {}) { // `moving`: into another space, which ends Away with this one; nothing comes back on
  dropOverlayEntry();
  $('page-overlay-frame').hidden = true;
  freshFrame('page-overlay-frame');
  // Closed onto home over the space, you are still away from the call: Away clears only back on the space's canvas
  // (returnToCanvas, from the breadcrumb or Back to <space>).
  if (!viewingHome && !moving) setAway(false);
  paintAway();
  refreshNotices(); // the page over the call may have read them (its bell): the counts here follow
  if (me && hasOwnerRights(me)) templateNotice();
  refreshToday({ onlyHome: true }); // what was set up on that page is ticked in Get started
}
// Called directly by the (same-origin) iframe's Back: a page over the call closes; a page a link led on to inside a
// composite's frame (the Calendar or Map tab's page, or the composite on the Workspace) goes back to the composite's
// own page. The frame pressed in has the focus here, so it is the one.
window.closeProfileOverlay = () => {
  if (!$('page-overlay-frame').hidden) closeOverlay();
  else backInComposite(document.activeElement);
};
function backInComposite(frame) {
  if (!frame || !frame.matches?.('iframe[data-composite]')) return; // the mark a move between modes keeps
  const own = frame.getAttribute('src');
  if (own) frame.src = own;
}
// The account menu's View profile (brand.js): over the page, not a navigation, from the popped-out window too.
document.addEventListener('app:open-profile', (event) => {
  event.preventDefault();
  closePopout();
  openOverlay('/profile');
});
// The top bar's Manage, "+ New <space>" and the bell's updates line (brand.js): over the page, as the profile is. The
// host console, another site, opens in a new tab so the call keeps running. A module page (a tile's heading or a
// module link on home, dashboard.js) opens over the space while present in one, home over the space included; present
// nowhere it is left unhandled, and the asker navigates (pageOpens, primary-nav.js).
document.addEventListener('app:open-page', (event) => {
  const { href, kind } = event.detail || {};
  if (!href) return;
  const how = pageOpens({ kind, present: Boolean(currentSpace) });
  if (how === 'page') return;
  event.preventDefault();
  closePopout();
  const place = kind === 'destination' ? placeOfHref(href) : '';
  if (place) {
    showPlace(place, href);
    return;
  }
  if (how === 'new-tab') {
    window.open(href, '_blank', 'noopener');
    return;
  }
  openOverlay(href);
});
// A pick in the top bar's space switcher (from this page, or from a page opened over it): back to the space this page
// is in, or into another, as its entry on home does (decision 15; the visit view comes in a later step).
document.addEventListener('app:enter-space', (event) => {
  const { id, action } = event.detail || {};
  if (!id || guestMode) return;
  event.preventDefault();
  const connected = entered && currentSpace;
  // The page the pick was made in gives way. Into another space, only once a person on a call has answered (joinInvitedSpace does it).
  const moving = connected && action !== 'leave' && currentSpace.id !== id && !(currentSpace.isAside && currentSpace.origin === id);
  if (!moving && !$('page-overlay-frame').hidden) closeOverlay();
  // The switcher's last entry, Leave (plan-one-bar.md, step 5): what the space bar's Leave button does (on a phone it
  // is still there, in the tab bar). Present nowhere, there is nothing to leave.
  if (action === 'leave') {
    if (connected) leaveSpace();
    return;
  }
  // In an aside, the parent is marked "You are here": picking it goes back, as Back to <space> does (and the breadcrumb's parent
  // segment), bringing everyone back, never leaving the others behind in the aside.
  if (connected && currentSpace.isAside && currentSpace.origin === id) returnFromAside();
  else if (action === 'back' && connected && currentSpace.id === id) { returnToCanvas(); showDashboard(); rememberDashboard(); } // the project's card: its Dashboard
  else if (action === 'setup') openSetupFor(id, event.detail.tab || '');
  else if (action === 'chat') sayHelloIn(id);
  else joinInvitedSpace(id);
});
// Get started's Say hello: into the space with its chat in front, ready to type.
async function sayHelloIn(id) {
  await joinInvitedSpace(id);
  if (!entered || currentSpace?.id !== id) return; // Stay here, or it could not be entered
  if (phoneWidth()) hideDashboard();
  toggleChat(true);
  canvas.showBuiltin('chat');
  $('chat-input')?.focus();
}

// Also called directly by the profile page overlay, right after it saves a
// background/call-prefs change -- otherwise the call keeps running with
// whatever was in effect at connect time, and the only way to pick up a
// change made this way used to be toggling the camera off and back on.
// `patch` is whatever fields actually changed (e.g. {background: 'blur'},
// {mirror: true}, {quality: 720}); a bare call with no patch just means
// "the background image itself changed, nothing in prefs did".
window.appApplyCallPrefs = async function (patch) {
  if (patch) {
    Object.assign(prefs, patch);
    savePrefs();
  }
  if (!patch || 'mirror' in patch) applyMirror();
  if (!patch || 'masterVolume' in patch) applyMasterVolume();
  if (!patch || 'gain' in patch || 'gate' in patch) applyMicSettings();
  if ((!patch || 'noise' in patch || 'echo' in patch || 'agc' in patch || 'micId' in patch) && mic.ctx) {
    await openMic().catch(() => {});
  }
  if (!patch || 'quality' in patch || 'camId' in patch) await restartCamera();
  // A plain image re-upload (no mode change) still needs this: applyBackground()
  // re-fetches the picture itself fresh every time, cache-bust and all.
  if (!patch || 'background' in patch || prefs.background === 'image') await applyBackground();
};
// Delegated (not one-time-queried) since a space card's own Edit link is
// built later, once presenceSpaces comes back -- a static query here would
// miss it and open it as a real navigation instead, with no way back.
document.addEventListener('click', (event) => {
  const link = event.target.closest('[data-overlay-link]');
  if (!link) return;
  event.preventDefault();
  openLinked(link);
});
// A link marked to open over the space: a destination (the phone menu's Calendar, To-do, Map) as one of your places
// (showPlace), anything else over the page.
function openLinked(link) {
  const href = link.getAttribute('href');
  const place = link.dataset.destination ? placeOfHref(link.dataset.destination) : '';
  if (place) showPlace(place, link.dataset.destination);
  else openOverlay(href);
}

// --- the space list, without leaving the call ---------------------------------
// "All spaces" (the server name/icon, and its twin in the nav) would otherwise
// be a real navigation to '/' -- same page, but a fresh load drops the
// WebRTC connection entirely. The space list already lives right here on this
// page (#join), so there's nothing to load: just swap views, the same "away"
// treatment openOverlay() gives profile/admin, and stay connected underneath.
// The space's one history entry (sheet-history.js; plan-phone-experience.md, decision 6): entering a space, or coming back
// to it from Home, pushes one on a phone; Back from its base view (no sheet open) shows Home over it, the call kept, as
// Spaces does. Home by any other way, or leaving, takes the entry back. A guest link's space has no Home to go to: none.
let spaceEntry = null;
function holdSpaceEntry() {
  if (guestMode || (spaceEntry && spaceEntry.open)) return;
  const entry = sheetHistory().open({
    back: () => {
      if (spaceEntry === entry) spaceEntry = null;
      entry.close();
      if (entered && document.body.classList.contains('in-space')) showSpaceList({ byBack: true });
    },
  });
  spaceEntry = entry;
}
function dropSpaceEntry() {
  const entry = spaceEntry;
  spaceEntry = null;
  if (entry) entry.close();
}
// Home over the space (a place's page in its row too) has one entry as well, at any width: Back returns to the space, the call
// kept. Home reached by a phone's Back has none, or Back would go round between the two.
let homeEntry = null;
function holdHomeEntry() {
  if (!guestMode && entered && !homeEntry) homeEntry = sheetHistory().open({ wide: true, back: () => returnToCanvas() });
}
function dropHomeEntry() {
  const entry = homeEntry;
  homeEntry = null;
  if (entry) entry.close();
}
function showSpaceList({ byBack = false } = {}) {
  if (doorGuest) { location.href = '/guest#home'; return; } // a guest's Home is their list of spaces
  if (!document.body.classList.contains('in-space')) return;
  markLeft(); // going Home leaves the project for "Since you left" (the call may stay on)
  dropOverlayEntry(); // a page open over the space closes with this (goHome, showPlace): its entry goes before Home's comes
  dropSpaceEntry();
  if (!byBack) holdHomeEntry();
  setAway(true);
  viewingHome = true;
  leftColumn?.refresh(); // Today's count and the mark, as Home shows
  lookForHome(); // Home is the environment's words; the space's come back with it (returnToCanvas)
  updateCrumb();
  document.body.classList.remove('in-space');
  paintAway();
  $('canvas').hidden = true;
  canvas.showFloating(false); // a floating module lives beside the canvas, not inside it
  if (guestToken) {
    $('guest-join').hidden = false;
  } else {
    $('join').hidden = false;
    loadPresence();
  }
}
// The reverse: a space card recognizes the space it's still connected to (see
// renderSpaces()) and offers "Rejoin" instead of "Join" -- no network round
// trip needed, just the same view swap back.
function returnToCanvas() {
  if (!entered) return;
  hidePlace();
  closePageOver();
  dropHomeEntry();
  if (viewingHome && currentSpace && !currentSpace.isAside) markEntered(currentSpace.id); // back from Home: entered again
  $('join').hidden = true;
  $('guest-join').hidden = true;
  $('canvas').hidden = false;
  canvas.showFloating(true); // a floating module lives beside the canvas, shown again with it
  document.body.classList.add('in-space');
  holdSpaceEntry();
  viewingHome = false;
  lookBack();
  updateCrumb();
  setAway(false);
  paintAway();
}
// Spaces, the logo or the phone menu's home: home over the space while present in one, never a real navigation (that
// would drop the call), also when home already shows; present nowhere, a real navigation is fine.
function goHome(event, then = null) { // `then`: what to do once Home shows
  if (guestMode || !currentSpace) return false;
  if (!document.body.classList.contains('in-space') && !viewingHome) return false;
  event.preventDefault();
  goingTo(`Go to ${envWord('home')}?`, () => {
    if (document.body.classList.contains('in-space')) showSpaceList(); // first, so closing a page over it keeps Away
    if (!$('page-overlay-frame').hidden) closeOverlay();
    hidePlace();
    then?.();
  });
  return true;
}
// The account menu's Get started (brand.js): Home, as its own link goes there, with the list open.
document.addEventListener('app:get-started', (event) => {
  if (guestMode) return;
  event.preventDefault();
  closePopout();
  if (goHome(event, openGetStarted)) return;
  if (!$('page-overlay-frame').hidden) closeOverlay();
  openGetStarted();
});
// --- landing on Home, and the chat of the space in sight ---------------------------------------------------------------
// Where a person goes when there is no space to go to (an aside whose space is gone).
function landOnHome() {
  if (currentSpace && document.body.classList.contains('in-space')) {
    showSpaceList(); // present in a space: Home over it, the call kept
    return;
  }
  setStatus('', false);
  $('join').hidden = false;
}
// A chat event from the live stream (space-live.js), each with its `space`: only the chat of the space this page is in
// is drawn.
function liveChatNotice(data) {
  if (!data || typeof data.type !== 'string') return;
  if (liveSpaceId && data.space === liveSpaceId && currentSpace?.id === liveSpaceId) applyChatNotice(data);
}
// What the live stream says of the chat in sight, the server's word. A message or a picture already drawn (my own, from
// the answer to my own request) is not drawn again; one of mine from another tab is drawn as mine.
function applyChatNotice(data) {
  if ((data.type === 'chat' || data.type === 'chat-picture') && chatIdOk(data.id)) {
    typingPeople.drop(data.by); // what they were writing is here
    if (!canDo('chatRead') || chatMessageNode(data.id)) return;
    const entry = data.type === 'chat' ? storedEntry(data) : pictureEntry(data);
    if (entry) addEntry(entry, Boolean(me?.key && !guestMode && entry.by === me.key));
  } else if (data.type === 'chat-typing') {
    if (canDo('chatRead') && data.by !== liveYou()) typingPeople.note(data);
  } else if (data.type === 'chat-edited' && chatIdOk(data.id)) applyEditedNotice(data);
  else if (data.type === 'chat-delete' && chatIdOk(data.id)) applyDeleteNotice(data);
  else if (data.type === 'chat-visibility') applyVisibilityNotice(data);
  else if (data.type === 'chat-reactions' && chatIdOk(data.id)) applyReactionsNotice(data);
  else if (data.type === 'chat-clear-some') applyClearNotice(data);
  else if ((data.type === 'chat-preview' || data.type === 'chat-kept') && chatIdOk(data.id)) applyLinkNotice(data);
  else if (data.type === 'chat-clear') dropSharedChat();
}
// Back after the live stream dropped (the server restarted, the network went): the history again, for the space's chat.
async function catchUpLiveChat() {
  const id = liveSpaceId;
  if (!id || !canDo('chatRead')) return;
  let got = null;
  try {
    got = await fetchChatHistory(id);
  } catch {
    return; // the next reconnect tries again
  }
  if (liveSpaceId !== id) return;
  mergeChatHistory(got.messages.filter((e) => new Date(e.at).getTime() > got.clearedAt));
}
// The history read again into the chat in sight: what it missed drawn, what was deleted meanwhile taken off.
function mergeChatHistory(history) {
  const have = new Set(history.map((e) => e.id));
  const oldest = history.length ? Math.min(...history.map((e) => e.at.getTime())) : Infinity;
  const gone = chatLog.filter((e) => e.stored && chatIdOk(e.id) && !have.has(e.id) && e.at.getTime() >= oldest);
  if (gone.length) dropChatEntries(gone);
  for (const entry of history) {
    if (!chatIdOk(entry.id)) continue;
    if (chatMessageNode(entry.id)) {
      // Already shown: its words, what it quotes or its reactions may have changed while this page was away.
      const shown = chatLog.find((e) => e.id === entry.id);
      if (shown && !shown.kind && !shown.picture) {
        if (shown.text !== entry.text || JSON.stringify(shown.mentions) !== JSON.stringify(entry.mentions)) applyEdit(shown, { text: entry.text, mentions: entry.mentions, edited: entry.edited ? 1 : undefined, preview: entry.preview });
        if (entry.quote && (shown.quote?.gone !== entry.quote.gone || shown.quote?.text !== entry.quote.text)) { shown.quote = entry.quote; repaintBody(shown); }
      }
      if (shown && shown.visibility !== 'private') setEntryReactions(shown, entry.reactions || []);
      continue;
    }
    addEntry(entry, ownEntry(entry));
  }
}
// --- end landing on Home ---

const HOME_LINKS = '#menu-home, .brand-home';
document.addEventListener('click', (event) => {
  if (event.target.closest(HOME_LINKS)) goHome(event);
});
// `message` is the optional away message; without one the tile just says Away.
function updateAwayOverlay(identity, on, message) {
  const tile = tiles.get(identity);
  if (!tile) return;
  tile.classList.toggle('tile-away', on);
  let overlay = tile.querySelector('.tile-away-overlay');
  if (on && !overlay) {
    overlay = document.createElement('div');
    overlay.className = 'tile-away-overlay';
    tile.appendChild(overlay);
  } else if (!on && overlay) {
    overlay.remove();
    return;
  }
  if (overlay) {
    const custom = typeof message === 'string' ? message.trim().slice(0, 200) : '';
    // Icon and AWAY on top; the message, if any, under them.
    overlay.textContent = '';
    const bubble = document.createElement('div');
    bubble.className = 'away-bubble';
    const head = document.createElement('div');
    head.className = 'away-head';
    const moon = document.createElement('i');
    moon.className = 'fa-solid fa-moon fa-fw'; // the same moon as the away button
    moon.setAttribute('aria-hidden', 'true');
    head.append(moon, ' Away');
    bubble.appendChild(head);
    if (custom) {
      const msg = document.createElement('div');
      msg.className = 'away-msg';
      msg.textContent = custom;
      bubble.appendChild(msg);
    }
    overlay.appendChild(bubble);
    overlay.classList.add('custom');
  }
}

// Someone's away mark on their tile, from the live stream (their key there is their identity on the call, a guest's
// too); mine from my own state, since the stream says it only once the server has it. Someone the stream does not
// have (yet) is not marked.
function showAway(participant) {
  if (participant.isLocal) return updateAwayOverlay(participant.identity, isAway, awayMessage);
  const said = livePerson(participant.identity);
  updateAwayOverlay(participant.identity, Boolean(said?.away), said?.away ? said.awayMessage : '');
}
// A camera that came on during a wait after going away (a click just before, Back and away again) goes off again, and
// comes back with Back.
async function keepCameraOffWhileAway() {
  if (!isAway || !call.localParticipant.isCameraEnabled) return;
  awayRestoreCam = true;
  await call.localParticipant.setCameraEnabled(false).catch(() => {});
}
// The same for the microphone: Back, then away again before the microphone was on.
async function keepMicOffWhileAway() {
  if (!isAway || !call.localParticipant.isMicrophoneEnabled) return;
  awayRestoreMic = true;
  await call.localParticipant.setMicrophoneEnabled(false).catch(() => {});
}

// Away as everyone reads it: said on the live stream (PATCH /api/spaces/:id/presence), so someone who joins, reloads or
// reconnects later sees it too.
async function sendAway(on) {
  updateAwayOverlay(me?.key, on, on ? awayMessage : '');
  sayPresence({ away: on, awayMessage: on ? awayMessage : '' });
}

// Away means away: nobody should be hearing or seeing you while your tile
// says so. Set from two places -- opening your profile/Manage over the call
// (openOverlay/closeOverlay above), and the away-toggle button for marking
// yourself away on purpose. Whichever mic/camera were actually on get
// remembered and only those come back when away turns back off, so someone
// whose camera was already off before stepping away doesn't have it turned
// on for them. Away also stops you hearing everyone else (hearingOff), and while away
// nothing opens the microphone: not push to talk, not the mic button or its keys (toggleMic),
// not a join (startCall). The state itself is declared near inCall, at the top.
async function setAway(on, message = '') {
  if (on === isAway) return;
  if (!on && callElsewhere()) return; // Away on another space's call: only its own space, or hanging up, ends it
  isAway = on;
  applyHearing(); // straight away, before the waits for the microphone and camera
  awayMessage = on ? String(message || '').trim().slice(0, 200) : '';
  awaySince = on ? Date.now() : 0;
  paintAway();
  // The button follows at once too, not after the waits below: a second click during them (Back while the microphone
  // and camera are still going off) read a button that still said Away, and the first call's tail then put Away back
  // over the Back (it drew `on`, not what isAway had become), so the button said Away while isAway was false and the
  // next click asked for a message again instead of going Back.
  $('away-toggle').classList.toggle('off', on);
  $('away-toggle').dataset.tip = on ? 'Back: unpause your mic, camera and sound, and let everyone know' : 'Away: pauses your mic and camera, mutes what you hear, and lets everyone know';
  if (on) {
    awayRestoreMic = !!call.localParticipant.isMicrophoneEnabled;
    awayRestoreCam = !!call.localParticipant.isCameraEnabled;
    if (awayRestoreMic) await call.localParticipant.setMicrophoneEnabled(false).catch(() => {});
    if (awayRestoreCam && isAway) await call.localParticipant.setCameraEnabled(false).catch(() => {}); // Back during the microphone's wait: the camera stays on
  } else {
    if (awayRestoreMic) await call.localParticipant.setMicrophoneEnabled(true).catch(() => {});
    await keepMicOffWhileAway();
    if (awayRestoreCam) await setCameraEnabledWithRetry(true).catch(() => {});
    // A camera change made while away (restartCamera), now that the camera is back on. A camera left off is not
    // opened just to take it: the change waits for the camera to be turned on (toggleCam).
    if (!isAway && awayRestartCam && call.localParticipant.isCameraEnabled) {
      awayRestartCam = false;
      await restartCamera();
    }
    await keepCameraOffWhileAway();
  }
  reflectMic();
  const camOn = call.localParticipant.isCameraEnabled;
  $('cam').classList.toggle('on', camOn);
  $('cam').classList.toggle('off', !camOn);
  updateCamera(call.localParticipant);
  await sendAway(isAway); // what it is now: a click during the waits may have turned it round
}

// Away is a state of the call: with the call gone (or the space, off a call) it goes too, without a word and with nothing turned back on.
function resetAway() {
  $('away-overlay').hidden = true;
  isAway = false;
  awaySince = 0;
  awayMessage = '';
  awayRestartCam = false;
  $('away-toggle').classList.remove('off');
  $('away-toggle').dataset.tip = 'Away: pauses your mic and camera, mutes what you hear, and lets everyone know';
  paintAway();
}

// The away button asks for an optional message first; coming back is one click.
// Away set by opening your profile or the space list stays a plain "Away".
function closeAwayPrompt() {
  $('away-overlay').hidden = true;
}
$('away-toggle').addEventListener('click', () => {
  if (isAway) return setAway(false);
  $('away-message').value = '';
  $('away-overlay').hidden = false;
  $('away-message').focus();
});
$('away-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const message = $('away-message').value.trim();
  closeAwayPrompt();
  setAway(true, message);
});
$('away-cancel').addEventListener('click', closeAwayPrompt);
$('away-overlay').addEventListener('click', (event) => {
  if (event.target === $('away-overlay')) closeAwayPrompt();
});
$('away-message').addEventListener('keydown', (event) => {
  event.stopPropagation(); // typing here isn't a hotkey (M, V, C ...)
  if (event.key === 'Escape') closeAwayPrompt();
  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) $('away-form').requestSubmit();
});

// --- start --------------------------------------------------------------------

// The mic/camera processing fields (not device selection -- that's kept
// local, per machine) also live on the account, set from the profile page
// or here; this reflects prefs into the settings-popover controls, called
// once from local defaults at startup and again once the account's own
// values come back from /api/me.
function populateCallSettingsUI() {
  $('gain').value = String(prefs.gain);
  $('gate').value = String(prefs.gate);
  $('gain-value').textContent = `${prefs.gain}%`;
  $('gate-value').textContent = prefs.gate ? `${prefs.gate}` : 'off';
  $('noise').checked = prefs.noise;
  $('echo').checked = prefs.echo;
  $('agc').checked = prefs.agc;
  $('talk-mode').value = prefs.ptt ? 'ptt' : 'open';
  $('quality').value = String(prefs.quality);
  $('screen-quality').value = prefs.screenQuality;
  $('mirror').checked = prefs.mirror;
  $('background-mode').value = prefs.background;
  $('master-volume').value = String(prefs.masterVolume);
  $('volume-value').textContent = `${prefs.masterVolume}%`;
  $('mic').classList.toggle('ptt', prefs.ptt);
}

// Manage > Settings' call-feature toggles: hides what's turned off and
// caps the quality picker at whatever the admin set as the ceiling. Run
// once branding is in hand (init()), since these come from the server.
function applyFeatureFlags() {
  $('screen-share').hidden = !(features.allowScreenShare && canDo('shareScreen') && navigator.mediaDevices?.getDisplayMedia);
  $('react-toggle').hidden = !(features.allowReactions && canDo('react') && REACTION_KEYS.length > 0); // an empty list: no button
  const select = $('quality');
  for (const opt of select.options) opt.hidden = Number(opt.value) > features.maxQuality;
  if (prefs.quality > features.maxQuality) {
    prefs.quality = features.maxQuality;
    savePrefs();
  }
  select.value = String(prefs.quality);
}

async function init() {
  const branding = await loadBranding();
  registerWordTools();
  spaceName = branding.environmentName || spaceName;
  features = {
    maxQuality: branding.maxQuality || 720,
    allowScreenShare: branding.allowScreenShare !== false,
    allowAsides: branding.allowAsides !== false,
    allowPrivate: branding.allowPrivate !== false,
    allowReactions: branding.allowReactions !== false,
    callService: branding.callService !== false, // the server has LiveKit; with none, no call, Conference or asides at all
    conferenceEnabled: branding.conferenceEnabled !== false,
  };
  applyFeatureFlags();
  // The template's phases (plan-one-bar.md, step 3) come with the branding; none, no status strip.
  envPhases = phasesOf(branding.phases);
  envPhaseIcons = iconsOf(branding.phases);
  templatePhases = envPhases;
  phaseIcons = envPhaseIcons;
  // A phase's icon, when the template gives one (a Font Awesome Free solid name); none, no icon in its segment.
  // The topbar dropped its own version readout -- too cramped alongside
  // everything else there. It's in the title bar instead, which reads as
  // the space's real native window title once installed as an app.
  if (branding.version) document.title += ` — ${branding.version}`;
  envReactions = Array.isArray(branding.reactions) ? branding.reactions : [];
  renderReactionTray(envReactions);
  updateCrumb();
  syncLayoutPick();
  populateCallSettingsUI();
  applyLayout();

  if (doorGuest) {
    // A guest from the door: no account and no name to ask, they typed it at the door. In at once, on the one space
    // the landing linked to; the permissions are the guest role's, as the door answered.
    $('join').hidden = true;
    $('guest-section').hidden = true;
    guestSpaceName = doorGuest.space.name;
    me = { key: doorGuest.guest.id, displayName: doorGuest.guest.name, role: 'guest', permissions: doorGuest.permissions };
    showGuestBanner(async () => {
      try { await api('DELETE', '/api/guest-door'); } catch { /* the cookie is cleared by the answer, or already gone */ }
      location.href = '/login';
    });
    await joinAsGuest(doorGuest.space.id, doorGuest.space.name);
    if (entered) welcomeOnArrival(); // once the join has settled and worked (joinAsGuest catches its own error), so the note never opens over it (welcome-note.js; a guest's mark is the session's)
    return;
  }
  if (guestToken) {
    // No account: no whoami (and so no Sign out), no Manage, no Guests section (that
    // needs a real session too) -- just the name field and, past that,
    // everything the space itself already handles the same for everyone.
    $('join').hidden = true;
    $('guest-section').hidden = true;
    try {
      const info = await api('GET', `/api/guest-link/${encodeURIComponent(guestToken)}`);
      $('guest-space-name').textContent = `${verb('enter')} ${info.spaceName}`;
      guestSpaceName = info.spaceName; // a guest's anchor: the space's name, before entering too
      updateCrumb();
      if (branding.noAccount) { showRefused($('guest-join'), `You can't come in as ${word('guest', { a: true })} here.`); return; }
      await showGuestDocs(branding); // before the form shows, so the name never shows first and then goes
      $('guest-join').hidden = false;
      $('guest-join').dataset.spaceId = info.spaceId;
      $('guest-join').dataset.spaceName = info.spaceName;
    } catch (err) {
      $('guest-space-name').textContent = 'This link is off';
      $('guest-join-error').textContent = err.message;
      $('guest-join-error').hidden = false;
      $('guest-join').hidden = false;
      $('guest-join').querySelector('button[type="submit"]').hidden = true;
      $('guest-name').hidden = true;
    }
    return;
  }

  try {
    const info = await api('GET', '/api/me');
    me = info.user;
    syncSpaceNav(); // the left column (Model 6) is drawn once we know who is looking
    offerInstall();
    $('whoami').textContent = me.displayName;
    $('whoami-img').src = `/img/${encodeURIComponent(me.key)}/profile?v=${Date.now()}`;
    $('whoami-img').hidden = false;
    // The account's own mic/camera processing settings take over from
    // whatever this browser had locally, so joining from anywhere lands
    // already set up the way the account is configured.
    if (me.callPrefs) {
      Object.assign(prefs, me.callPrefs);
      savePrefs();
      // Re-clamp: the account's own stored quality could predate whatever
      // the server's maxQuality cap is set to now.
      applyPermissions();
      populateCallSettingsUI();
    }
    loadPresence(); // the join screen's member grid; it does not hold the page when LiveKit is slow
    if (hasOwnerRights(me)) templateNotice(); // an owner's or the admin's line when the template changed: Home only (style.css)
  } catch (err) {
    location.href = '/login';
    return;
  }
  // Set up by address (plan-setup-panel.md, step 6): "/?setup=<space>#<tab>" enters that space and opens Set up on the
  // tab. The query leaves the address at once (the fragment stays while the panel shows that tab), so a reload or Back
  // does not open it again.
  const setupAsked = setupAddress(location.search, location.hash);
  // Back from GitHub after Connect to GitHub (plan-github-app.md, section 6): "/?space=<id>&link=<id>&done=<secret>". The three leave the
  // address at once; `done` is held in memory only (module-settings.js), never stored or logged. Set up opens on the place of the
  // module whose follow control it is (the `follows` ask, space-setup.js), which asks for the list.
  const linkBack = setupAsked ? null : linkReturnAddress(location.search);
  const reviewAsked = setupAsked || linkBack ? null : reviewAddress(location.search, location.hash);
  const chatAsked = setupAsked || linkBack || reviewAsked ? null : chatAddress(location.search, location.hash);
  const invited = /^#join=([a-z0-9]{4,16})(?:&(dashboard))?$/.exec(location.hash);
  const openAsked = readOpenAddress(location.hash);
  let entering = null; // the join or setup just started: the welcome note waits for it, so it never opens over it
  if (linkBack) {
    const rest = new URLSearchParams(location.search);
    for (const k of ['space', 'link', 'done']) rest.delete(k);
    history.replaceState(null, '', `${location.pathname}${rest.toString() ? `?${rest}` : ''}`);
    entering = holdLinkReturn(linkBack) ? openSetupFor(linkBack.space, 'follows') : null;
  } else if (setupAsked) {
    const rest = new URLSearchParams(location.search);
    rest.delete('setup');
    history.replaceState(null, '', `${location.pathname}${rest.toString() ? `?${rest}` : ''}`);
    entering = openSetupFor(setupAsked.id, setupAsked.tab);
  } else if (invited) {
    // Following an invitation from another page: "/#join=<space>" goes straight into that space ("&dashboard": onto its Dashboard).
    history.replaceState(null, '', location.pathname + location.search);
    entering = joinInvitedSpace(invited[1], invited[2] || '');
  } else if (openAsked) {
    // An object chosen on a page that is not this one (dashboard.js openRef): into its space with it open, once.
    history.replaceState(null, '', location.pathname + location.search);
    entering = openInSpace(openAsked.space, openAsked.ref.module, openAsked.ref);
  } else if (reviewAsked) {
    // An agent's ask from the bell (plan-agent-edit-delete.md, step 7): "/?agents=<space>#ask-<id>" enters that space and opens its
    // Agents view at the ask. The address is put back at once, so a reload does not open it again.
    const rest = new URLSearchParams(location.search);
    rest.delete('agents');
    history.replaceState(null, '', `${location.pathname}${rest.toString() ? `?${rest}` : ''}`);
    entering = openReviewFor(reviewAsked.space, reviewAsked.ask, reviewAsked.change);
  } else if (chatAsked && !guestMode) {
    // A message from the bell or Home (GitHub #2304): "/?chat=<space>#message-<id>", put back at once too.
    const rest = new URLSearchParams(location.search);
    rest.delete('chat');
    history.replaceState(null, '', `${location.pathname}${rest.toString() ? `?${rest}` : ''}`);
    entering = openChatAt(chatAsked.space, chatAsked.message);
  } else if (!guestMode && rememberedSpace()) {
    // A reload: back into the space this tab was in. Joining checks it is still there; presence
    // does not have to have answered first.
    entering = join(rememberedSpace());
  }
  try { await entering; } catch { /* the join shows its own error */ }
  welcomeOnArrival(); // the owner's welcome note, once at a first sign-in (welcome-note.js)
}
init();
