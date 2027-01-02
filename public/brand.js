import { nav } from '/nav-bar.js';
import { openHostMenu, closeHostMenu, hostMenuOpen, refreshHostMenu } from '/host-menu.js';
import { mountEnvironmentBanner } from '/environment-banner.js';
import '/tooltip.js';
import '/agreement-redirect.js';
import { sameSiteNext } from '/next-address.js';
import { validRef, withRef } from '/error-ref.js';
import { word, envWord, setWords, setVerbs } from '/words.js';
import { themeButton, setEnvironmentMode, setAccountMode, themeChanged, watchThemeWithoutStream, forgetThemeMode, useDefaultMode, pickThemeMode, themeMode as modeNow } from '/theme-mode.js';
import { loadWelcome, hasWelcome, showWelcome } from '/welcome-note.js';
import { readAgreement } from '/agreement-steps.js';
import { openSpaceAdd } from '/space-add.js';
import { PLACES_KEY, placeOn, readPlaceChoice } from '/space-nav.js';
import { profileEntries, seesUpdates, mayMakeSpace, hostConsoleUrl, switcherEntries, switchPick, bellState, destinationTools, spaceStatusWords } from '/primary-nav.js';

// The words a person reads for each level and role (public/words.js), for every page that already imports from here.
export { word, envWord, words, fill, applyWords, setWords, wordsFrom, setSpaceLook, clearSpaceLook, hasSpaceLook, verb, verbs, setVerbs } from '/words.js';
// Light and dark (GitHub #62): the mode showing now, and a popped-out window following this page's look.
export { themeMode, followTheme } from '/theme-mode.js';
export { pickThemeMode };

// Escapes text going into innerHTML -- a space's or the environment's name is an owner-set
// string, not something we generated, so it isn't safe to trust verbatim.
export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// Whether an account has every right in this environment: its owner, or the host admin signed in through their
// stand-in account (role `admin`, `hostAdmin: true`). The server decides the same way; this only picks what to show.
export const hasOwnerRights = (user) => Boolean(user) && ['owner', 'admin'].includes(user.role);
// The admin: the server's own (ADMIN_LOGIN on a single-environment install), or the host admin's stand-in (`hostAdmin`).
// Every right, but not an owner, and its role and sign-in are the server's or the host console's, not Manage's.
export const isAdminAccount = (user) => Boolean(user) && ['admin'].includes(user.role);

// The word a person reads for an account's role. Admin is not a role anyone is given: the server's admin reads
// "Admin", and the host admin's stand-in inside an environment reads "Host admin". Each is this environment's word.
export function roleLabel(user) {
  if (!user) return '';
  if (user.hostAdmin) return `${word('host', { cap: true })} ${word('admin')}`;
  return ['owner', 'member', 'guest', 'admin'].includes(user.role) ? word(user.role, { cap: true }) : String(user.role || '');
}

// The admin's Font Awesome list (Theme tab), as last loaded by loadBranding().
let ICONS = [];
let ICONS_LOADED = false; // an empty list is a real saved state; before the first load it only means "not read yet"
// Icons in use that the list no longer offers (the owner removed it, or a template switch took it away): /api/branding's
// inUseIcons, for drawing only. No picker reads them (getIcons is the offered list).
let IN_USE_ICONS = [];
export const getIcons = () => ICONS;
// Full class list for an icon id -- space link icons and the home icon are
// stored as ids into that list (then the icons in use). Before the list has
// loaded, or for an id in neither, fall back rather than draw nothing.
export function iconClasses(id) {
  const found = ICONS.find((i) => i.id === id) || IN_USE_ICONS.find((i) => i.id === id);
  if (found) return found.classes;
  return ICONS_LOADED ? 'fa-solid fa-link' : `fa-solid fa-${id || 'link'}`;
}

// What a page keeps in the browser was keyed by the product's old name once; it is keyed by
// "app" now (the host is not the brand, see plans/plan-modules.md). Old keys are moved the first time any page loads, so
// nobody's layout, chat history or remembered choices are lost. A key moves only when its new name is still empty, and
// the old one is deleted either way.
function moveStoredKey(storage, from, to) {
  const old = storage.getItem(from);
  if (old === null) return;
  if (storage.getItem(to) === null) storage.setItem(to, old);
  storage.removeItem(from);
}
function migrateStoredKeys() {
  try {
    for (const key of Object.keys(localStorage)) {
      const m = /^tavern([.:])(.*)$/.exec(key); // the old product name, read only to move the key
      if (m) moveStoredKey(localStorage, key, `app${m[1]}${m[2]}`);
    }
    // A key renamed by the Names plan, read only to move it: the call's preferences (step 3). The chat keys
    // (app:chat:<id>:..., app:chatclear:<id>:...) keep their names: a space's id did not change.
    moveStoredKey(localStorage, 'host.table', 'app.call');
  } catch {
    // no storage: nothing to move
  }
  try {
    moveStoredKey(sessionStorage, 'host.room', 'app.space'); // the space this tab was in, rejoined on a reload (step 5b)
  } catch {
    // no storage: nothing to move
  }
}
migrateStoredKeys();

let templateHomeIcon = null; // the template's home icon (branding.templateHomeIcon): a space's icon when it picked none
let product = ''; // filled by loadBranding(); no name is written in the page

// The configured product name (PRODUCT_NAME), from /api/branding. Sentences use this, never a hard-coded name; it is ''
// until loadBranding() has answered, so a sentence that uses it reads without it then.
export function productName() {
  return product;
}

// This environment's own name, as the top bar shows it; '' until loadBranding() has answered.
let environment = '';
export function environmentName() {
  return environment;
}

// The product's mark (public/assets/images/brand/): the full-colour one on a light page, the -dark one on a dark page,
// where the full-colour one's navy shape would not show. Never recoloured; the default only, since an environment's
// own icon wins wherever it has one. Any <img data-product-mark> follows the mode showing, and changes with it.
const PRODUCT_MARK = { light: '/assets/images/brand/mark.svg', dark: '/assets/images/brand/mark-dark.svg' };
const APPLE_TOUCH_ICON = '/assets/images/brand/apple-touch-icon.png';
export const productMarkSrc = () => PRODUCT_MARK[modeNow() === 'light' ? 'light' : 'dark'];
// The environment's own icon, when it set one: the light one on a light page and the dark one on a dark page, each falling
// back to the other (/img/site/icon is the light one, else the dark one). Any <img data-site-icon> follows the mode showing.
let siteIcons = { dark: false, stamp: '' };
export const siteIconSrc = () => `/img/site/${modeNow() === 'dark' && siteIcons.dark ? 'icon-dark' : 'icon'}${siteIcons.stamp ? `?v=${siteIcons.stamp}` : ''}`;
function paintProductMarks() {
  const src = productMarkSrc();
  for (const img of qsa('img[data-product-mark]')) if (img.getAttribute('src') !== src) img.setAttribute('src', src);
  const own = siteIconSrc();
  for (const img of qsa('img[data-site-icon]')) if (img.getAttribute('src') !== own) img.setAttribute('src', own);
}
// The product's lockup: the mark and the product's name as live text on one line, so it follows PRODUCT_NAME. A name
// that starts with "Coffee Pub " shows the brand in the display face (Fraunces 700) and the rest in the interface face
// (Figtree 600), the same size; any other name (a branded version's own) is all Figtree. The colours are the theme's
// text colour for both words: the brand's coral (--ink-brand) is for large text only (24px and up), so a lockup drawn at the
// bar's size is ink; one asked for { large: true } draws the product's word in it.
const BRAND_PREFIX = 'Coffee Pub ';
export function productLockup(name = product, { large = false } = {}) {
  const box = document.createElement('span');
  box.className = 'product-lockup';
  if (large) box.dataset.size = 'large'; // 24px and up: the product's word takes --ink-brand (style.css)
  const mark = document.createElement('img');
  mark.className = 'product-lockup-mark';
  mark.alt = '';
  mark.dataset.productMark = '';
  mark.src = productMarkSrc();
  const text = document.createElement('span');
  text.className = 'product-lockup-name';
  const full = String(name || '').trim();
  const rest = full.startsWith(BRAND_PREFIX) ? full.slice(BRAND_PREFIX.length).trim() : '';
  if (rest) {
    const brandWord = document.createElement('span');
    brandWord.className = 'product-lockup-brand';
    brandWord.textContent = BRAND_PREFIX.trim();
    const productWord = document.createElement('span');
    productWord.className = 'product-lockup-product';
    productWord.textContent = rest;
    text.append(brandWord, ' ', productWord);
  } else {
    const productWord = document.createElement('span');
    productWord.className = 'product-lockup-product';
    productWord.textContent = full;
    text.append(productWord);
  }
  box.append(mark, text);
  return box;
}

// The host console (public/host.html) is the deployment's own door: no environment, no account of an environment, so the
// bar asks it nothing (no /api/me, /api/branding, /api/notifications, /api/presence) and the page links no /theme.css.
const onHostConsole = () => document.body.classList.contains('host-console');

// Fills in the environment's name and icon on every page from /api/branding.
export async function loadBranding() {
  let b = { environmentName: 'Coffee Pub', loginText: '', hasIcon: false };
  try {
    // The host console has no environment, so no /api/branding: it keeps the defaults and asks nothing.
    const res = onHostConsole() ? null : await fetch('/api/branding');
    if (res?.ok) b = await res.json();
  } catch (err) {
    // keep the defaults
  }
  if (typeof b.productName === 'string' && b.productName.trim()) product = b.productName.trim();
  ICONS = Array.isArray(b.icons) ? b.icons : [];
  ICONS_LOADED = true;
  IN_USE_ICONS = Array.isArray(b.inUseIcons) ? b.inUseIcons : [];
  templateHomeIcon = typeof b.templateHomeIcon === 'string' && b.templateHomeIcon ? b.templateHomeIcon : null;
  setEnvironmentMode(b.themeMode, b.themeVersion); // the default mode, and a stylesheet that changed since this page loaded
  setVerbs(b.verbs); // every data-verb and {enter} on the page, and verb() from here on (addendum 4)
  setWords(b.words); // every data-word and data-fill on the page, and word() from here on
  refreshWords();
  clockHour12 = b.clock !== '24'; // the times in the bell's list (modules read the setting through host.locale())
  paintBrand(b);
  // Within the space page the bar is that page's, so a new name or logo saved here (Manage) is painted there too.
  if (withinSpacePage()) try { window.parent.appPaintBrand?.(b); } catch { /* another origin's frame */ }
  document.querySelectorAll('[data-brand="loginText"]').forEach((el) => (el.textContent = b.loginText));
  document.querySelectorAll('[data-brand="productName"]').forEach((el) => (el.textContent = product));
  document.querySelectorAll('[data-brand="version"]').forEach((el) => (el.textContent = b.version || ''));
  // The page's own title ("Sign in", "Manage", or "<old server name> - Manage" on a second load) gets the server's name in front.
  const parts = document.title.split(' - ');
  const page = parts.length > 1 ? parts.slice(1).join(' - ') : ['Coffee Pub', b.environmentName].includes(document.title.trim()) ? '' : document.title.trim();
  document.title = page ? `${b.environmentName} - ${page}` : b.environmentName;
  let icon = document.querySelector('link[rel="icon"]');
  if (!icon) {
    icon = document.createElement('link');
    icon.rel = 'icon';
    document.head.appendChild(icon);
  }
  icon.href = `/img/site/icon?v=${Date.now()}`;
  paintStudio(b.studio);
  // The phone's home-screen icon (Safari reads a PNG only): the environment's own, else the mark on its cream square.
  document.querySelectorAll('link[rel="apple-touch-icon"]').forEach((link) => (link.href = b.hasIcon ? icon.href : APPLE_TOUCH_ICON));
  paintThemeColour();
  // A page marked data-brand="background" (the sign-in page) gets the
  // background picture when one is set. It goes on the root element: the
  // root has its own colour, so a picture on the body would stop at the
  // body's box and leave the collapsed margin above the sign-in box bare.
  if (document.querySelector('[data-brand="background"]')) {
    const root = document.documentElement;
    root.classList.toggle('has-background', Boolean(b.hasBackground));
    root.style.backgroundImage = b.hasBackground ? `url("/img/site/background?v=${Date.now()}")` : '';
  }
  return b;
}

// The environment's name and logo, wherever this page draws them (the top bar's branding, the phone menu's heading).
function paintBrand(b) {
  environment = b.environmentName || '';
  qsa('[data-brand="environmentName"]').forEach((el) => (el.textContent = b.environmentName));
  qsa('[data-brand="home-icon"]').forEach((el) => {
    el.className = `${iconClasses(b.homeIcon || 'couch')} fa-fw`;
    el.dataset.iconId = b.homeIcon || 'couch';
  });
  // The top bar's logo box always holds the logo image: the environment's own when it set one, else the product's mark, in the
  // variant for the mode showing (Thomas, 2026-11-19; siteIconSrc).
  siteIcons = { dark: Boolean(b.hasIconDark), stamp: String(Date.now()) };
  document.querySelectorAll('img[data-brand="icon"]').forEach((el) => {
    if (b.hasIcon) {
      delete el.dataset.productMark;
      el.dataset.siteIcon = b.hasIconDark ? 'dark' : ''; // "dark": it has a dark one too
    } else {
      delete el.dataset.siteIcon;
      el.dataset.productMark = '';
    }
  });
  paintProductMarks();
}
window.appPaintBrand = paintBrand;

// The About page's studio card (#about-studio, public/admin.html) from /api/branding's `studio`: null hides it. Everything is
// set as text or an attribute, never as markup. The logo follows the mode showing (data-mode-shown on <html>).
const STUDIO_LINKS = [['main', 'Main site'], ['product', 'Product site'], ['contact', 'Contact'], ['support', 'Support']];
let studioNow = null;
function paintStudio(studio) {
  if (studio !== undefined) studioNow = studio;
  const card = document.getElementById('about-studio');
  if (!card) return;
  const s = studioNow;
  card.hidden = !s;
  if (!s) return;
  const img = document.getElementById('about-studio-logo');
  const dark = document.documentElement.dataset.modeShown === 'dark';
  img.hidden = !s.logo;
  if (s.logo) {
    img.alt = s.name;
    img.setAttribute('src', dark ? '/about/studio-logo-dark' : '/about/studio-logo');
  }
  document.getElementById('about-studio-name').textContent = `Made by ${s.name}`;
  const box = document.getElementById('about-studio-links');
  box.replaceChildren();
  box.hidden = true;
  for (const [key, label] of STUDIO_LINKS) {
    const href = s.links && s.links[key];
    if (typeof href !== 'string' || !/^(https?:|mailto:)/i.test(href)) continue;
    if (box.firstChild) box.append(' \u00b7 ');
    const a = document.createElement('a');
    a.textContent = label;
    a.setAttribute('href', href);
    a.setAttribute('target', '_blank');
    a.setAttribute('rel', 'noopener noreferrer');
    box.append(a);
    box.hidden = false;
  }
}
document.addEventListener('app:theme', () => paintStudio());
// The browser's toolbar colour (and the installed app's status bar strip) is the bar's own colour in the theme showing, from the
// tokens, not the fixed one the page starts with. It follows light and dark: on an iPhone the strip sits right above the bar.
function paintThemeColour() {
  const rootStyle = getComputedStyle(document.documentElement);
  const barColour = (rootStyle.getPropertyValue('--surface-bar-top') || rootStyle.getPropertyValue('--surface-page')).trim();
  if (barColour) document.querySelectorAll('meta[name="theme-color"]').forEach((m) => (m.content = barColour));
}
document.addEventListener('app:theme', paintThemeColour);

// One header, built once here, used by every page including the call page (plan-primary-nav.md, "The bar"). The
// header can be moved to the popped-out window with the rest of the app, so its parts are looked up inside it as well
// as in this document.
let headerEl = null;
const qsa = (sel) => [...new Set([...document.querySelectorAll(sel), ...(headerEl ? headerEl.querySelectorAll(sel) : [])])];
document.addEventListener('app:theme', () => paintProductMarks()); // the mark and the environment's icon follow light and dark
const byId = (id) => document.getElementById(id) || headerEl?.querySelector(`#${id}`) || null;

// What the bar knows about who is looking: undefined until /api/me answers, null with no account (a guest, a keyed
// page), else { role, hostAdmin, hosted, slug }. The slots that need an account wait for it only to hide.
let account;
export const myKey = () => account?.key || ''; // the signed-in person's own key, or ''
let freshModules = 0; // modules this server ships that are not installed yet: Manage > Modules lists them as Available
let approvalsWaiting = 0; // modules on with an update that waits for approval (GET /api/modules `needsApproval`), for owners and the admin
let updatesWaiting = 0; // module updates available, for owners and the admin (GET /api/modules)
let asksWaiting = 0; // the agents' delete asks waiting for this person's answer (GET /api/notifications' `asks`)
let presentSpace = null; // the space this page is present in (an aside's parent in an aside); the space page says so
let inSpace = false; // the space page showing a space (plan-one-bar.md, step 7): the environment's Calendar and Map leave the phone menu there
// The left column as the phone menu's drawer (plan-left-nav-cards.md, "Phone"; setMenuNav): `menuDrawer` while the menu holds
// it, and `menuNavName`, the open project's name ('' out of a project), which the menu button then carries. While the drawer is
// in the menu, the menu's own places (home, the destinations, New <space>) leave it: the drawer's places, cards and New hold them.
let menuDrawer = false;
let menuNavName = '';
let menuNavNote = ''; // small words under the name (a phone's one top row: the phase)
let bar = { adminHref: '/admin', withThemeSwitch: true, guest: false, hostConsole: false };

// A page opened over a call (?from=space, Profile or Manage in the space page's frame): the same origin underneath.
export const overCall = () => new URLSearchParams(window.location.search).get('from') === 'space' && window.parent !== window;
// Shown within a space's page in any way: opened over a call (?from=space), or in the space page's overlay frame even
// where a redirect dropped that query (a module's page leading on to its destination, such as /modules/calendar to
// /calendar), or in a composite's frame on the canvas (canvas.js marks it data-composite: the Calendar and Map tabs
// show their page there, plan-layout-views.md step 3), whatever page a link inside it led on to. Same origin, so the
// frame's element can be read; anywhere else it is null.
const inSpaceFrame = (frame) => Boolean(frame && (frame.id === 'page-overlay-frame' || frame.hasAttribute('data-composite')));
export const withinSpacePage = () => {
  if (overCall()) return true;
  try { return inSpaceFrame(window.frameElement); } catch { return false; }
};
const keptQuery = () => (new URLSearchParams(window.location.search).get('from') === 'space' ? window.location.search : '');
// A path with a page opened over a call's query kept (?from=space...), so the next page keeps its way back.
function keepingQuery(href) {
  const keep = keptQuery();
  const [path, hash] = String(href).split('#');
  return keep && !path.includes('?') ? `${path}${keep}${hash ? `#${hash}` : ''}` : href;
}

// The space page tells the bar where this page is present (updateCrumb in space.js), so the switcher can mark it. A
// page opened over a call reads it from the space page underneath.
export function setPresentSpace(id) {
  presentSpace = id || null;
  markDestinations();
}
window.appPresentSpace = () => presentSpace;
// The space page says when it shows a space (not home over it): the phone menu then leaves the environment's destinations out.
export function setInSpace(on) {
  inSpace = Boolean(on);
  nav.draw('primary');
}
// A page says when its left column is the phone menu's drawer (plan-left-nav-cards.md, "Phone"; left-column.js columnDrawer):
// `drawer`, and `name`, the open project's name, which the menu button then carries beside its icon, right after the logo; ''
// out of a project, the button at the bar's end as for the plain menu. The menu's own behaviour (open, Escape, a press outside,
// the focus) is the same either way (wireNavMenu).
export function setMenuNav({ drawer = false, name = '' } = {}) {
  const next = String(name || '').trim();
  if (next === menuNavName && Boolean(drawer) === menuDrawer) return;
  menuDrawer = Boolean(drawer);
  menuNavName = next;
  paintMenuToggle();
  nav.draw('primary');
}
export function setMenuNote(note = '') {
  if (note === menuNavNote) return;
  menuNavNote = note;
  paintMenuToggle();
}
// The bell's list from another button (More, where the bell is not drawn), and how many wait in it.
export const noticesWaiting = () => bellNow().count;
export function openNoticesFrom(opener) { return toggleNotices(opener); }
function paintMenuToggle() {
  const toggle = headerEl?.querySelector(':scope > #nav-toggle');
  if (!toggle) return;
  const named = Boolean(menuNavName);
  toggle.classList.toggle('nav-toggle-named', named);
  let label = toggle.querySelector('.nav-toggle-name');
  if (named) {
    if (!label) {
      label = toggle.ownerDocument.createElement('span');
      label.className = 'nav-toggle-name nav-text'; // the nav text, as every word in the bar
      toggle.append(label);
    }
    label.textContent = menuNavName;
    // With a note the two stand one over the other; without, the name is the button's own word as before.
    let words = toggle.querySelector(':scope > .nav-toggle-words');
    if (menuNavNote) {
      if (!words) {
        words = toggle.ownerDocument.createElement('span');
        words.className = 'nav-toggle-words';
        words.innerHTML = '<span class="nav-toggle-note"></span>';
        toggle.append(words);
      }
      words.prepend(label);
      words.lastElementChild.textContent = menuNavNote;
    } else if (words) { toggle.append(label); words.remove(); }
    toggle.setAttribute('aria-label', menuNavNote ? `${menuNavName}, ${menuNavNote}. Menu` : `${menuNavName}. Menu`);
  } else {
    toggle.querySelector(':scope > .nav-toggle-words')?.remove();
    label?.remove();
    toggle.setAttribute('aria-label', 'Menu');
  }
  // In the screen's order, so the keyboard goes as the row reads: after the logo while it carries the name, else last.
  const left = headerEl.querySelector(':scope > .nav-left');
  const right = headerEl.querySelector(':scope > .nav-right');
  if (named && left && left.nextElementSibling !== toggle) left.after(toggle);
  else if (!named && right && right.nextElementSibling !== toggle) right.after(toggle);
}
// Close the phone menu (a pick in the drawer that stays on the page: a workspace); `focus` gives the keyboard back to the
// menu button, as Escape does. Nothing while it is closed or wider than a phone.
let closeMenuNow = () => {};
export function closeNavMenu({ focus = false } = {}) {
  closeMenuNow({ focus });
}
function presentSpaceNow() {
  if (overCall()) {
    try {
      return window.parent.appPresentSpace?.() || null;
    } catch {
      return null;
    }
  }
  return presentSpace;
}

// The header's search (Thomas, 2026-12-23): a persistent text field in the bar's middle, with the magnifier and the shortcut inside
// it, and, on a phone, one magnifier button. The field is a row of three slots: a leading one (kept empty), the shared
// search field (.sdk-search) and a trailing one (the Filters button), both filled by public/search-dropdown.js once the page has a search. The box only hands over: the page that has the search window (left-column.js) says what it opens with
// setHeaderSearch. Every page with the header has the search (Thomas, 2026-12-24): the pages that draw the left column claim the box (left-column.js,
// claimHeaderSearch) and say what it opens with; on any other page renderTopbar has header-search.js do it. The guest page and the host console have none.
const SEARCH_BOX = `<div class="topbar-search" id="topbar-search" hidden>
      <span class="topbar-search-lead" data-slot="lead" hidden></span>
      <span class="sdk-search"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input type="search" id="topbar-search-input" placeholder="Search" aria-label="Search" autocomplete="off" spellcheck="false" maxlength="100"><kbd class="topbar-search-keys" aria-hidden="true" hidden></kbd></span>
      <span class="topbar-search-tail" data-slot="tail" hidden></span>
    </div>
    <button class="icon-link topbar-search-button" id="topbar-search-button" type="button" data-tip="Search" aria-label="Search" aria-haspopup="dialog" hidden><i class="fa-solid fa-magnifying-glass fa-fw" aria-hidden="true"></i></button>`;
let searchState = { shown: false, keys: '', spoken: '', open: null, drop: null };
let searchEls = null;
function paintHeaderSearch() {
  if (!searchEls) return;
  const { box, input, button, keys } = searchEls;
  const on = Boolean(searchState.open) && searchState.shown;
  box.hidden = !on;
  button.hidden = !on;
  if (keys.textContent !== searchState.keys) keys.textContent = searchState.keys;
  keys.hidden = !searchState.keys;
  searchEls.drop?.sync(); // the scope chip and Filters button follow what the page says this search is
  for (const el of [input, button]) {
    if (searchState.keys && searchState.spoken) el.setAttribute('aria-keyshortcuts', searchState.spoken); else el.removeAttribute('aria-keyshortcuts');
  }
}
// `open(text, only)` opens the search window with `text` already typed in its own field (and narrowed to the space `only`); `shown` whether
// this page has one to open; `drop` what the dropdown under the field needs (search-dropdown.js, `config`).
let searchClaimed = false;
export function claimHeaderSearch() { searchClaimed = true; }
export const onHeaderSearchClaimed = () => searchClaimed;
export function setHeaderSearch(next = {}) {
  searchState = { ...searchState, ...next };
  paintHeaderSearch();
}
// The box that takes the keyboard (Ctrl+K, and back when the window closes), if it is drawn (not on a phone, where the button is).
export function headerSearchFocus({ select = false } = {}) {
  if (!searchEls) return false;
  const target = [searchEls.input, searchEls.button].find((e) => e.getClientRects().length);
  if (!target) return false;
  target.focus({ preventScroll: true });
  if (select && target === searchEls.input) target.select();
  return true;
}
function wireHeaderSearch(header) {
  const box = header.querySelector('#topbar-search');
  if (!box) { searchEls = null; return; }
  const input = header.querySelector('#topbar-search-input');
  const button = header.querySelector('#topbar-search-button');
  const keys = header.querySelector('.topbar-search-keys');
  searchEls = { box, input, button, keys };
  // The field is a real one: you type in it and the results drop down under it (search-dropdown.js, loaded when the box is drawn).
  import('./search-dropdown.js').then(({ attachSearchDropdown }) => {
    if (searchEls?.box === box) { searchEls.drop = attachSearchDropdown({ box, input, config: () => searchState.drop || null, keys: () => searchState.keys }); paintHeaderSearch(); }
  });
  button.addEventListener('click', () => searchState.open?.(''));
  paintHeaderSearch();
}

// themeSwitch: false leaves out the light or dark switch (the host console, which no environment's theme reaches).
export function renderTopbar({ location = '', adminHref = '/admin', themeSwitch: withThemeSwitch = true } = {}) {
  const header = document.querySelector('.topbar');
  if (!header) return;
  headerEl = header;
  const guest = isGuestPage();
  const hostConsole = document.body.classList.contains('host-console');
  bar = { adminHref, withThemeSwitch, guest, hostConsole };
  // Within the space page (Manage, Profile or a module's page over it) the space page's bar is the one bar (GitHub #2191): this
  // page draws none, and only reads what it needs itself (who is looking, light or dark, the unread notices).
  if (withinSpacePage()) {
    header.hidden = true;
    loadAccount();
    if (guest) useDefaultMode();
    else loadAccountMode();
    startNotifications();
    mountEnvironmentBanner(loadMe);
    return;
  }
  // The left zone: the logo (the environment's own, else the product's mark) and the
  // environment's name, one link home; for a guest, plain text. The anchor is a tool after them.
  const tag = guest ? 'span' : 'a';
  const homeAttrs = guest ? '' : ` href="/" target="_top" data-tip="${escapeHtml(word('home'))}"`;
  header.innerHTML = `
    <div class="nav-left brand">
      <${tag} class="brand-home" id="brand-home-link"${homeAttrs}>
        <span class="brand-logo"><img data-brand="icon" alt="" class="icon" src="${productMarkSrc()}" data-product-mark></span><i data-icon-id="couch" data-brand="home-icon" hidden></i>
        <span class="brand-name" data-brand="environmentName">Coffee Pub</span>
      </${tag}>
    </div>
    ${guest || hostConsole ? '' : SEARCH_BOX}
    <div class="nav-middle core-nav" id="core-nav"></div>
    <nav class="nav-right links" aria-label="${guest ? 'Page' : 'You'}"></nav>
    <button class="icon-link nav-toggle" id="nav-toggle" type="button" data-tip="Menu" aria-label="Menu" aria-expanded="false"><i class="fa-solid fa-bars fa-fw" aria-hidden="true"></i></button>
  `;
  nav.attach('primary', header);
  wireHeaderSearch(header);
  // Every page with the header has the search; the pages that draw the left column have claimed it (left-column.js), the popped-out module has no header.
  if (!guest && !hostConsole && !searchClaimed && !document.body.classList.contains('module-popout')) import('./header-search.js').then((m) => m.wirePageSearch());
  registerSystemTools(header);
  wireNavMenu(header);
  setTopbarLocation(location);
  wireInstall();
  startPresence();
  loadAccount();
  if (guest) useDefaultMode(); // a guest gets the environment's default mode, never one this browser remembers
  else if (withThemeSwitch) loadAccountMode();
  fillWhoami();
  startNotifications();
  mountEnvironmentBanner(loadMe); // an owner's past-due line under the header, on a hosted environment only
}

// Who is looking, for the slots that depend on it (the profile menu, the bell's updates). Redraws the bar once known.
async function loadAccount() {
  if (bar.guest) {
    account = null;
    return;
  }
  const me = await loadMe();
  if (me === null) account = null;
  else if (me && me.user) account = { key: me.user.key, role: me.user.role, hostAdmin: Boolean(me.environment?.hostAdmin || me.user.hostAdmin), hosted: Boolean(me.environment?.hosted), slug: me.environment?.slug || '' };
  if (account && startLeft === undefined) startLeft = me.getStartedLeft ?? null; // Today's read says it later (setGetStartedLeft)
  nav.draw(); // both bars: a page's heading's Manage link waits on the role too
  relabelGetStarted();
  if (account) loadWelcome().then((v) => { if (v) nav.draw(); }); // the Welcome entry waits on there being a note
  if (account && seesUpdates(account.role)) loadUpdateBadge();
  if (asksWaiting) paintManageBadge(); // the asks came before the role
  paintBell();
}

// The bar's words, again once loadBranding() has this environment's (the home word, the module word).
function refreshWords() {
  const home = byId('brand-home-link');
  if (home && home.tagName === 'A') home.dataset.tip = word('home');
  if (nav.get('menu-home')) nav.register({ ...nav.get('menu-home'), label: word('home') });
  if (nav.get('menu-new-space')) nav.register({ ...nav.get('menu-new-space'), label: `New ${envWord('space')}` });
}

// The system's own tools. The left zone, after the branding (the logo and the name): the destinations (loadDestinations,
// orders 1 to 8) and the anchor (the breadcrumb, then the status line),
// one group, `where` (plan-two-zone-nav.md). The right zone: the bell, then you (your picture, which opens the profile
// menu), a divider between; online people come before the bell in a later step. On a phone, the destinations
// leave the bar and the menu (the right zone) holds the environment's name, then the left column as a drawer where the page
// draws one (setMenuNav), else home and the destinations, then you and the profile menu's entries; the bell stays (phone: 'bar').
function registerSystemTools(header) {
  const doc = header.ownerDocument;
  const { guest, hostConsole } = bar;
  const signedIn = () => !guest && account !== null; // still asking counts as signed in, so nothing jumps in
  const wide = () => !onPhone();
  const inMenuOnly = () => onPhone() && signedIn();
  // The anchor: where you are, after the name (setTopbarLocation; the space page's breadcrumb). On a phone only
  // its last segment shows (style.css).
  const crumb = doc.createElement('nav');
  crumb.className = 'crumb';
  crumb.id = 'topbar-crumb';
  crumb.setAttribute('aria-label', 'Where you are');
  nav.register({ id: 'topbar-crumb', bar: 'primary', zone: 'left', group: 'where', order: 10, element: crumb });
  const status = doc.createElement('span');
  status.className = 'status topbar-status';
  status.id = 'topbar-status';
  nav.register({ id: 'topbar-status', bar: 'primary', zone: 'left', group: 'where', order: 11, element: status });
  if (guest || hostConsole) return; // a guest's bar is the logo, the name and the anchor; the host console's is its own
  // The phone menu's own entries, first: the environment's name, then home, then "+ New" for everyone who may make a space
  // (mayMakeSpace). Home and New leave the menu while it holds the left column's drawer, whose places and cards hold them.
  const envName = doc.createElement('span');
  envName.className = 'nav-menu-heading';
  envName.dataset.brand = 'environmentName';
  envName.textContent = byId('brand-home-link')?.querySelector('[data-brand="environmentName"]')?.textContent || '';
  nav.register({ id: 'menu-environment', bar: 'primary', zone: 'right', group: 'menu-where', groupOrder: 1, order: 1, element: envName, visible: inMenuOnly });
  nav.register({ id: 'menu-home', bar: 'primary', zone: 'right', group: 'menu-where', order: 2, icon: 'house', label: word('home'), href: '/', target: '_top', visible: () => inMenuOnly() && !menuDrawer });
  nav.register({ id: 'menu-new-space', bar: 'primary', zone: 'right', group: 'menu-new', groupOrder: 2, order: 1, icon: 'plus', label: `New ${envWord('space')}`, visible: () => inMenuOnly() && mayMakeSpace(account?.role) && !menuDrawer, onClick: newSpace });
  loadDestinations({ wide: () => wide() && signedIn(), inMenuOnly });
  // The bell: the unread module notices, and the module updates for owners and the admin (decisions 9 and 18).
  const bell = doc.createElement('button');
  bell.type = 'button';
  bell.id = 'notifications-bell';
  bell.className = 'icon-link nav-bell';
  bell.setAttribute('aria-haspopup', 'dialog');
  bell.setAttribute('aria-expanded', 'false');
  bell.setAttribute('aria-controls', 'notifications-list');
  bell.innerHTML = '<i class="fa-solid fa-bell fa-fw" aria-hidden="true"></i><span class="sdk-badge-micro" aria-hidden="true" hidden></span>';
  bell.addEventListener('click', (event) => {
    event.stopPropagation(); // not a click "elsewhere" for the phone menu or the list itself
    toggleNotices(bell);
  });
  nav.register({ id: 'notifications-bell', bar: 'primary', zone: 'right', group: 'notices', groupOrder: 90, order: 90, phone: 'bar', element: bell, visible: signedIn });
  // Light or dark (GitHub #2190): an icon beside the bell, in the bar on a phone too, for everyone signed in who has a theme to switch.
  if (bar.withThemeSwitch) nav.register({ id: 'theme-mode-button', bar: 'primary', zone: 'right', group: 'notices', groupOrder: 90, order: 89, phone: 'bar', element: themeButton(doc), visible: signedIn });
  paintBell();
  // You, last: your picture and name, a button that opens the profile menu. On a phone it folds into the header's menu
  // with everything else: there it is only your picture and name, and the profile menu's entries follow it as the
  // menu's own (no menu inside the menu).
  const whoami = doc.createElement('button');
  whoami.type = 'button';
  whoami.className = 'whoami nav-text'; // the nav text, as every word in the bar
  whoami.id = 'whoami-link';
  whoami.innerHTML = '<img id="whoami-img" alt="" hidden><span id="whoami"></span><span id="whoami-account" hidden>Account</span><i class="fa-solid fa-caret-down fa-fw whoami-caret" aria-hidden="true"></i>';
  whoami.addEventListener('click', (event) => {
    if (onPhone()) {
      event.stopPropagation(); // only a label in the header's menu: the menu stays open
      return;
    }
    openHostMenu(whoami, accountMenuItems);
    loadLegal().then((changed) => { if (changed && hostMenuOpen(whoami)) refreshHostMenu(); });
  });
  whoami.addEventListener('pointerdown', () => { if (!onPhone()) loadLegal(); }); // a moment ahead of the click
  paintWhoami(whoami);
  if (phoneQuery) phoneQuery.addEventListener('change', () => paintWhoami(whoami));
  nav.register({ id: 'whoami-link', bar: 'primary', zone: 'right', group: 'you', groupOrder: 999, order: 999, element: whoami });
  // The profile menu's entries as the header menu's own: on a phone only, and only for someone signed in (your picture
  // is showing), each by profileEntries() as the menu under your picture. The menu draws the bar again as it opens, so
  // these follow a page that hid your picture.
  const signedInHere = () => !whoami.hidden && !byId('whoami-img')?.hidden;
  const inMenu = () => onPhone() && signedInHere();
  const offers = (entry) => profileFor().includes(entry);
  nav.register({ id: 'account-profile', bar: 'primary', zone: 'right', group: 'you', order: 999, icon: 'user', label: 'View profile', visible: inMenu, onClick: viewProfile });
  // Manage, wider than a phone: a gear button in the top bar beside Set up (group 'space', just before it, in the last run),
  // for owners and the admin, on every page that has the bar (not the profile menu any more). On a phone it is the menu's
  // entry below, as Set up is.
  nav.register({ id: 'manage-tool', bar: 'primary', zone: 'right', group: 'space', groupOrder: 85, order: 0, place: 'end', icon: 'gear', label: 'Manage', href: keepingQuery(bar.adminHref), visible: () => !onPhone() && signedInHere() && offers('manage'), onClick: (event) => { event.preventDefault(); openManage(); } });
  nav.register({ id: 'admin-link', bar: 'primary', zone: 'right', group: 'you', order: 999, icon: 'gear', label: 'Manage', href: keepingQuery(bar.adminHref), visible: () => inMenu() && offers('manage'), onClick: (event) => { event.preventDefault(); openManage(); } });
  nav.register({ id: 'account-get-started', bar: 'primary', zone: 'right', group: 'you', order: 999, icon: 'signs-post', label: getStartedLabel(), visible: () => inMenu() && hasGetStarted(), onClick: showGetStarted });
  nav.register({ id: 'account-welcome', bar: 'primary', zone: 'right', group: 'you', order: 999, icon: 'hand', label: 'Welcome', visible: () => inMenu() && hasWelcome(), onClick: showWelcome });
  nav.register({ id: 'account-host-console', bar: 'primary', zone: 'right', group: 'you', order: 999, icon: 'server', label: 'Host console', visible: () => inMenu() && offers('host-console'), onClick: openHostConsole });
  nav.register({ id: 'account-install', bar: 'primary', zone: 'right', group: 'you', order: 999, icon: 'download', label: 'Install as an app', visible: () => inMenu() && Boolean(installPromptEvent) && !installBarred, onClick: installFromPrompt });
  // Legal opens the shared menu from its own entry (the header's menu stays open under it: aria-haspopup, wireNavMenu).
  const legal = nav.register({ id: 'account-legal', bar: 'primary', zone: 'right', group: 'you', order: 999, icon: 'scale-balanced', label: 'Legal', visible: () => inMenu() && offers('legal'), onClick: () => openHostMenu(byId('account-legal'), legalItems) });
  legal?.setAttribute('aria-haspopup', 'menu');
  nav.register({ id: 'account-sign-out', bar: 'primary', zone: 'right', group: 'you', order: 999, icon: 'right-from-bracket', label: 'Sign out', visible: inMenu, onClick: signOut });
}

// The destinations (Calendar, Map; plan-calendar-destination.md): from GET /api/destinations, on a phone an entry each in
// the menu after home's (destinationTools() in primary-nav.js); wider, the left column's places (Model 6,
// public/left-column.js, which reads destinationsNow() and hears app:destinations). In a space Calendar and Map are layout tabs (space.js, layoutTabs()),
// which show their composite on the canvas; the space page may still ask destinationsNow() or hear `app:destinations`. While this page is present in a space the
// menu's entries carry data-overlay-link, so the space page opens them over the space as a page (Away while on the
// call); a page already over a call keeps its way back (keepingQuery).
const destinationEls = new Set();
const destinationIds = new Set();
let destinationVisibility = null;
let destinationList = []; // what the server lists, as it came
export const destinationsNow = () => destinationList;
const placeChoice = () => { try { return readPlaceChoice(localStorage.getItem(PLACES_KEY)); } catch { return {}; } };
async function loadDestinations({ wide, inMenuOnly }) {
  destinationVisibility = { wide, inMenuOnly };
  let list = [];
  try {
    const res = await fetch('/api/destinations');
    if (res.ok) list = (await res.json()).destinations || [];
  } catch {
    // none, then
  }
  // Asked again (Manage's Top bar switches): what was there goes first.
  for (const id of destinationIds) nav.unregister(id);
  destinationIds.clear();
  destinationEls.clear();
  for (const { menu } of destinationTools(list, { path: window.location.pathname.toLowerCase() })) {
    // In a space the view (space.js, the menu's first entries on a phone) is the one entry: not two Calendars in one menu.
    // Only the places the person keeps on (their profile's Left nav, space-nav.js placeOn), as the wide column shows them.
    const id = menu.id.slice('menu-dest-'.length);
    for (const [t, visible] of [[menu, () => inMenuOnly() && !inSpace && !menuDrawer && placeOn(id, placeChoice())]]) {
      const { current, overlay, href, ...tool } = t;
      const el = nav.register({ ...tool, bar: 'primary', href: keepingQuery(href), visible, onClick: () => markDestinations() });
      destinationIds.add(tool.id);
      if (!el) continue;
      el.dataset.destination = href;
      if (!el.dataset.tip) el.dataset.tip = tool.label;
      if (current) el.setAttribute('aria-current', 'page');
      destinationEls.add(el);
    }
  }
  destinationList = destinationTools(list).map((d) => ({ id: d.bar.id.slice('dest-'.length), name: d.bar.label, icon: d.bar.icon, href: d.bar.href }));
  markDestinations();
  document.dispatchEvent(new CustomEvent('app:destinations', { detail: { destinations: destinationList } }));
}
// The bar's destinations again, once they may have changed (a place's switch on Manage > Left nav).
export function refreshDestinations() {
  if (destinationVisibility) return loadDestinations(destinationVisibility);
  return Promise.resolve();
}
function markDestinations() {
  const over = Boolean(presentSpaceNow()) && !overCall();
  for (const el of destinationEls) el.toggleAttribute('data-overlay-link', over);
}
// The environment's Calendar or Map from the left column: over the space while present in one (as Manage opens),
// else the page itself (pageOpens: 'page' for a destination present nowhere).
export function openDestination(href) {
  openPage(keepingQuery(href), 'destination');
}

// The profile menu's entries for whoever is looking (primary-nav.js's profileEntries, a pure function of the role, the
// install and the browser's offer).
function profileFor() {
  if (!account) return account === null ? [] : ['profile', ...(legalDocs.length ? ['legal'] : []), 'sign-out'];
  return profileEntries({ role: account.role, hostAdmin: account.hostAdmin, hosted: account.hosted, installOffered: Boolean(installPromptEvent) && !installBarred, legal: legalDocs.length > 0 });
}

// Legal: the texts this server asks people to agree to (GET /api/agreements), to read again. Asked as the menu opens, not on
// every page (the read has a limit for each address), and again once the answer is five minutes old.
let legalDocs = [];
let legalAt = 0;
let legalAsked = null;
function loadLegal() { // resolves true when the list changed
  if (legalAt && Date.now() - legalAt < 5 * 60000) return Promise.resolve(false);
  legalAsked ||= api('GET', '/api/agreements').then((a) => {
    const before = JSON.stringify(legalDocs);
    legalDocs = Array.isArray(a.docs) ? a.docs : [];
    legalAt = Date.now();
    return JSON.stringify(legalDocs) !== before;
  }, () => false).finally(() => { legalAsked = null; });
  return legalAsked;
}
const legalItems = () => legalDocs.map((doc) => ({ label: doc.title, onPick: () => showLegal(doc) }));
function showLegal(doc) {
  closeNavMenu({ focus: true }); // on a phone: the window takes the menu's place, the keyboard back on its button after
  readAgreement(doc, headerEl?.ownerDocument || document).catch((err) => noticeToast(err.message, { kind: 'danger' }));
}

// A page to open: the space page takes it (app:open-page) and opens it over the call, so the call keeps running;
// anywhere else it is a real navigation. `kind` is 'manage' or 'host-console'.
function openPage(href, kind) {
  const unhandled = document.dispatchEvent(new CustomEvent('app:open-page', { detail: { href, kind }, cancelable: true }));
  if (unhandled) window.location.href = href;
}
function openManage(hash = '') {
  const [path, own] = String(bar.adminHref).split('#');
  openPage(keepingQuery(hash ? `${path}#${hash}` : own ? `${path}#${own}` : path), 'manage');
}
// "+ New <space>": the Add <space> form (space-add.js, the one Manage and Home open), for everyone who may make a space
// (mayMakeSpace; Thomas, 2026-11-23), then into the new space with Set up open: the space page takes it (app:enter-space),
// anywhere else the page goes to /?setup=<id>.
async function newSpace() {
  const space = await openSpaceAdd({ api, word: envWord, owner: hasOwnerRights(account) });
  if (space) openSetup(space.id);
}
// A space's Set up, on `tab` ('#members') when given: the space page takes it (app:enter-space) and stays, so a call in that
// space goes on; anywhere else the page goes to /?setup=<id>.
function openSetup(id, tab = '') {
  let doc = document;
  if (overCall()) {
    try { doc = window.parent.document; } catch { doc = document; }
  }
  const view = doc.defaultView || window;
  const unhandled = doc.dispatchEvent(new view.CustomEvent('app:enter-space', { detail: { id, action: 'setup', tab }, cancelable: true }));
  if (!unhandled) return;
  let win = window;
  try {
    if (window.top.location.origin === window.location.origin) win = window.top;
  } catch {
    // framed by another origin: this page goes
  }
  win.location.href = `/?setup=${encodeURIComponent(id)}${tab}`;
}
// The host console, on a hosted server, for the host admin's stand-in: the host's own address. Over a call it opens in
// a new tab, so the call keeps running.
function openHostConsole() {
  const url = hostConsoleUrl(window.location, account?.slug);
  if (!url) return;
  const unhandled = document.dispatchEvent(new CustomEvent('app:open-page', { detail: { href: url, kind: 'host-console' }, cancelable: true }));
  if (!unhandled) return;
  let win = window;
  try {
    if (window.top.location.origin === window.location.origin) win = window.top;
  } catch {
    // framed by another origin: this page goes
  }
  win.location.href = url;
}

// The space switcher (decision 15): the spaces you belong to, the selected look on the one you are present in,
// the portraits of whoever is in each, then "+ New <space>" for owners and the admin, and last, while present in one, Leave <space>
// (plan-one-bar.md, step 5: the entry switcherEntries() marks `leave`; the space page does what its Leave button did).
async function presenceNow() {
  try {
    const res = await fetch('/api/presence');
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}
// Join a space from the menu, then enter it like any of mine.
async function joinFromMenu(id) {
  try {
    await api('POST', `/api/spaces/${encodeURIComponent(id)}/join`);
    pickSpace(id);
  } catch {
    // the list shows it as joinable still; try again
  }
}
// A space I may only ask to enter (request access), in the Spaces menu: Request access; Requested, which withdraws;
// Declined, which does nothing. The name and description are text (the menu draws labels as text).
async function askFromMenu(id, method) {
  try {
    await api(method, `/api/spaces/${encodeURIComponent(id)}/request`);
    noticeToast(method === 'POST' ? 'Requested.' : 'Request withdrawn.');
  } catch (err) {
    noticeToast(err.message || "Couldn't send that. Try again.", { kind: 'danger' });
  }
}
const askRows = (data) => (data?.spaces || []).filter((r) => r && r.request);
const askItem = (r) => (r.request === 'pending'
  ? { icon: 'hand', label: r.name, hint: 'Requested · Withdraw', tip: r.description || undefined, onPick: () => askFromMenu(r.id, 'DELETE') }
  : r.answer === 'denied'
    ? { icon: 'hand', label: r.name, hint: 'Declined', tip: r.description || undefined, disabled: true }
    : { icon: 'hand', label: r.name, hint: 'Request access', tip: r.description || undefined, onPick: () => askFromMenu(r.id, 'POST') });
// The classes for a switcher entry's space icon (the server's `icon`): iconClasses, which draws an icon the list dropped too;
// only the neutral folder, which no space stores and so is never "in use", is drawn as itself when the list lacks it.
const entryIcon = (id) => (id === 'folder' && !getIcons().some((i) => i.id === id) ? 'fa-solid fa-folder' : iconClasses(id));
// The person's Today read, for the switcher's statuses and order (GET /api/today: the same read Home draws; no new sight).
// Null when it fails or is refused: the menu is the names alone then.
async function todayNow() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    const res = await fetch(`/api/today${tz ? `?tz=${encodeURIComponent(tz)}` : ''}`);
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}
// All <spaces> (Model 6): Home's cards. The space page shows them without a navigation (over a call it keeps the call:
// app:all-spaces); any other page goes Home.
function showAllSpaces() {
  let doc = document;
  if (overCall()) {
    try { doc = window.parent.document; } catch { doc = document; }
  }
  const view = doc.defaultView || window;
  const unhandled = doc.dispatchEvent(new view.CustomEvent('app:all-spaces', { cancelable: true }));
  if (!unhandled) return;
  let win = window;
  try {
    if (window.top.location.origin === window.location.origin) win = window.top;
  } catch {
    // framed by another origin: this page goes
  }
  win.location.href = '/';
}
// The switcher (Model 6): every space of the person's by name, in Today's order (what needs them first, as Home's cards), each
// with its status as a tag (spaceStatusWords: a call live, late, needs you) and who is there; then All <spaces>, New <space>
// and, while present in one, Leave <space>. Opened only where no left column is drawn (plan-left-nav-cards.md): an
// aside's switcher in the top bar (space.js), at any width.
export async function openSwitcher(trigger) {
  const [data, today] = await Promise.all([presenceNow(), todayNow()]);
  const rows = Array.isArray(today?.spaces) ? today.spaces : [];
  const rank = (id) => { const i = rows.findIndex((r) => r && r.id === id); return i < 0 ? rows.length : i; };
  const entries = switcherEntries({ spaces: data?.spaces, users: data?.users, present: presentSpaceNow() });
  const leave = entries.find((e) => e.leave);
  const mine = entries.filter((e) => !e.leave && !e.join).map((e, i) => ({ e, i })).sort((a, b) => rank(a.e.id) - rank(b.e.id) || a.i - b.i).map(({ e }) => e);
  const items = [...mine, ...entries.filter((e) => e.join)].map((e) => {
    if (e.join) return { icon: entryIcon(e.icon), label: e.name, hint: 'Join', onPick: () => joinFromMenu(e.id) };
    const tag = spaceStatusWords(rows.find((r) => r && r.id === e.id), today?.needs);
    return { icon: entryIcon(e.icon), label: e.name, current: e.here, people: e.people, ...(tag ? { tag } : {}), onPick: () => pickSpace(e.id) };
  });
  items.push(...askRows(data).map(askItem));
  if (!data) items.push({ label: "Couldn't load the list. Try again.", disabled: true });
  items.push(...(items.length ? [{ divider: true }] : []), { icon: 'table-cells-large', label: `All ${envWord('space', { many: true })}`, onPick: showAllSpaces });
  if (mayMakeSpace(account?.role)) items.push({ icon: 'plus', label: `New ${envWord('space')}`, onPick: newSpace });
  if (leave) items.push(...(items.length ? [{ divider: true }] : []), { icon: 'right-from-bracket', label: `Leave ${word('space')}`, onPick: () => pickSpace(leave.id, 'leave') });
  openHostMenu(trigger, items);
}
// What the left column's projects do (public/left-column.js; plan-left-nav-cards.md, "What the switcher's menu held"): the same
// presses as the switcher's menu, which is still opened where no column is drawn (openSwitcher, above).
export { pickSpace, joinFromMenu, askFromMenu, newSpace, showAllSpaces };
export const mayMakeSpaceNow = () => mayMakeSpace(account?.role);
// A pick: the space page enters it or goes back to it (app:enter-space, the space page underneath when this page is
// over a call); any other page goes to the space page, which enters it. `action: 'leave'` (the switcher's last entry)
// is the space page's alone: it leaves, as its Leave button did; with no space page to take it, nothing happens.
function pickSpace(id, action = switchPick(presentSpaceNow(), id)) {
  let doc = document;
  if (overCall()) {
    try {
      doc = window.parent.document;
    } catch {
      doc = document;
    }
  }
  const view = doc.defaultView || window;
  const unhandled = doc.dispatchEvent(new view.CustomEvent('app:enter-space', { detail: { id, action }, cancelable: true }));
  if (!unhandled || action === 'leave') return;
  let win = window;
  try {
    if (window.top.location.origin === window.location.origin) win = window.top;
  } catch {
    // framed by another origin: this page goes
  }
  win.location.href = `/#join=${encodeURIComponent(id)}`;
}

// The phone width, the same one nav-bar.js folds the header at.
const phoneQuery = typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 640px)') : null;
const onPhone = () => Boolean(phoneQuery && phoneQuery.matches);

// Your picture is the account menu's button on a wider screen, and only a label (your picture and name) in the
// header's menu on a phone: out of the Tab order there, and it opens nothing.
function paintWhoami(whoami) {
  // An account menu open across the change would be left under a label (off screen on a phone) or without its button.
  // Its focus goes back to your picture, which on a phone is inside the closed header menu: the menu button takes it.
  const doc = whoami.ownerDocument;
  const hadFocus = Boolean(doc.activeElement?.closest?.('.host-menu'));
  closeHostMenu();
  if (onPhone() && hadFocus && !whoami.getClientRects().length) doc.getElementById('nav-toggle')?.focus();
  if (onPhone()) {
    whoami.tabIndex = -1;
    delete whoami.dataset.tip;
    whoami.removeAttribute('aria-haspopup');
    whoami.removeAttribute('aria-expanded');
    whoami.setAttribute('aria-disabled', 'true'); // read as your name, not as a button to press
    whoami.setAttribute('aria-labelledby', 'whoami');
  } else {
    whoami.removeAttribute('tabindex');
    whoami.removeAttribute('aria-disabled');
    whoami.dataset.tip = 'Account';
    whoami.setAttribute('aria-haspopup', 'menu');
    whoami.setAttribute('aria-expanded', 'false');
    whoami.setAttribute('aria-labelledby', 'whoami whoami-account'); // "<your name> Account"
  }
}

// View profile goes to /profile; a page that can show it without leaving (a space, where leaving would end the call)
// takes the app:open-profile event and opens it over itself instead; on the profile page itself it does nothing.
function viewProfile() {
  const unhandled = document.dispatchEvent(new CustomEvent('app:open-profile', { cancelable: true }));
  if (!unhandled || location.pathname === '/profile') return; // already there: the menu just closes
  // Opened over a call (?from=space), the query stays, so the profile page keeps its way back.
  const keep = new URLSearchParams(location.search).get('from') === 'space' ? location.search : '';
  location.href = `/profile${keep}`;
}

// Get started (public/get-started.js): how many rows of the list are open, from /api/me and then from Today's own read; null for who
// has no list (a guest, an agent), undefined before either has answered. The entry opens the list on Today: the space page takes the
// app:get-started event; any other page goes Home, which opens it (GET_STARTED_ASKED).
export const GET_STARTED_ASKED = 'get-started-asked';
let startLeft;
const hasGetStarted = () => Number.isInteger(startLeft);
const getStartedLabel = () => (startLeft > 0 ? `Get started (${startLeft} left)` : 'Get started');
function relabelGetStarted() {
  const entry = nav.get('account-get-started');
  if (entry && entry.label !== getStartedLabel()) nav.register({ ...entry, label: getStartedLabel() });
}
export function setGetStartedLeft(left) {
  startLeft = left;
  relabelGetStarted();
  nav.draw('primary');
}
function showGetStarted() {
  if (!document.dispatchEvent(new CustomEvent('app:get-started', { cancelable: true }))) return;
  try { sessionStorage.setItem(GET_STARTED_ASKED, '1'); } catch { /* no storage: Home shows it unless it is hidden */ }
  location.href = '/';
}

// Sign out forgets this browser's light or dark choice first, so the next person here starts from the default, and
// signs the whole window out (from a page opened over a call too, not only that page).
function signOut() {
  forgetThemeMode();
  let win = window;
  try {
    if (window.top.location.origin === location.origin) win = window.top;
  } catch {
    // framed by another origin: sign this page out
  }
  // The page may have a last word that needs the session (the space page's leave mark for "Since you left",
  // plan-project-dashboard.md): it adds a promise to `wait`, given at most a moment before the session ends.
  const wait = [];
  try { win.document.dispatchEvent(new CustomEvent('app:signing-out', { detail: { wait } })); } catch { /* another page's: nothing to wait for */ }
  const go = () => { win.location.href = '/logout'; };
  if (!wait.length) { go(); return; }
  Promise.race([Promise.allSettled(wait), new Promise((resolve) => { setTimeout(resolve, 800); })]).then(go, go);
}

// The profile menu under your picture, on a wider screen, by role (decisions 4 and 17; profileEntries() in
// primary-nav.js): View profile, Host console for the host admin's stand-in on a hosted server, Install as an app only
// while the browser offers it (never a guest), Legal (a flyout) while there is a text, Sign out last.
function accountMenuItems() {
  const has = new Set(profileFor());
  return [
    { icon: 'user', label: 'View profile', onPick: viewProfile },
    ...(hasGetStarted() ? [{ icon: 'signs-post', label: getStartedLabel(), onPick: () => setTimeout(showGetStarted, 0) }] : []),
    ...(hasWelcome() ? [{ icon: 'hand', label: 'Welcome', onPick: () => setTimeout(showWelcome, 0) }] : []),
    ...(has.has('host-console') ? [{ icon: 'server', label: 'Host console', onPick: openHostConsole }] : []),
    ...(installPromptEvent && !installBarred ? [{ icon: 'download', label: 'Install as an app', onPick: installFromPrompt }] : []),
    ...(has.has('legal') ? [{ icon: 'scale-balanced', label: 'Legal', items: legalItems }] : []),
    { icon: 'right-from-bracket', label: 'Sign out', onPick: signOut },
  ];
}

// Your picture and name on the bar. A page that changed them (Profile) says so with showWhoami(user): on its own bar, or, within
// the space page, on that page's.
function paintWhoamiUser(user) {
  const name = byId('whoami');
  const img = byId('whoami-img');
  if (!name || !img) return;
  name.textContent = user.displayName || user.key || '';
  img.src = `/img/${encodeURIComponent(user.key)}/profile?v=${Date.now()}`;
  img.hidden = false;
}
window.appPaintWhoami = paintWhoamiUser;
export function showWhoami(user) {
  paintWhoamiUser(user);
  if (withinSpacePage()) try { window.parent.appPaintWhoami?.(user); } catch { /* another origin's frame */ }
}
// Your picture and name, for a page that does not fill them itself. No account here (a guest's page): no picture, and so no account menu.
async function fillWhoami() {
  if (document.body.classList.contains('host-console')) return;
  const me = await loadMe();
  const button = byId('whoami-link');
  const name = byId('whoami');
  const img = byId('whoami-img');
  if (!button || !name || !img) return;
  if (me === null) {
    button.hidden = true;
    return;
  }
  if (!me || !me.user) return;
  if (!name.textContent) name.textContent = me.user.displayName || me.user.key || '';
  if (img.hidden) {
    img.src = `/img/${encodeURIComponent(me.user.key)}/profile`;
    img.hidden = false;
  }
}

// The server's clock (12- or 24-hour, Manage > Settings > Language, time and money), for the times in the bell's list.
let clockHour12 = true;

// On a phone the header's links are a menu (see the phone header rules in style.css): the button
// opens them, and a tap anywhere else or Escape closes them. The core navigation (the middle zone) has no
// space on a phone, so the registry draws its tools into the menu there, and back to the middle when the
// window widens (nav-bar.js watches the same width).
function wireNavMenu(header) {
  const toggle = header.querySelector('#nav-toggle');
  const menu = header.querySelector('.nav-right');
  // No ☰ with nothing in its menu (a guest's page, the host console): the button is hidden while every entry is.
  const syncToggle = () => {
    const any = [...menu.children].some((c) => !c.hidden && !('navDivider' in c.dataset));
    if (toggle.hidden === any) toggle.hidden = !any;
  };
  // Entries come and go (childList) and show or hide (their `hidden`, which the registry and the pages set).
  if (typeof MutationObserver === 'function') new MutationObserver(syncToggle).observe(menu, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  syncToggle();
  const isOpen = () => header.classList.contains('menu-open');
  const setOpen = (on, { focus = false } = {}) => {
    const wasOpen = isOpen();
    if (on && !wasOpen) loadLegal().then((changed) => { if (changed && isOpen()) nav.draw('primary'); });
    if (on) nav.draw('primary'); // what shows in it is decided as it opens (View profile and Sign out follow your picture)
    header.classList.toggle('menu-open', on);
    toggle.setAttribute('aria-expanded', String(on));
    // The menu comes before its button in the markup, so Tab from the button would go into the page: opening it
    // takes focus to its first entry (Tab from its last comes back to the button), and closing it from inside puts
    // focus back on the button.
    if (on && !wasOpen) firstEntry(menu)?.focus();
    if (!on && wasOpen && focus) toggle.focus();
  };
  toggle.addEventListener('click', (event) => {
    event.stopPropagation();
    setOpen(!isOpen());
  });
  closeMenuNow = ({ focus = false } = {}) => { if (isOpen()) setOpen(false, { focus }); };
  // A press anywhere closes it, a pick in it too, but not a press in it on a control that opens a menu of its own (the
  // drawer's project card menu, a workspace's chevron: that menu hangs off the control, which has to stay drawn) or opens a
  // part of the drawer in place (All projects, aria-controls).
  header.ownerDocument.addEventListener('click', (event) => {
    if (event.target.closest('#nav-toggle')) return;
    if (menu.contains(event.target) && event.target.closest('[aria-haspopup], [aria-controls]')) return;
    setOpen(false);
  });
  header.ownerDocument.addEventListener('keydown', (event) => {
    // Not an Escape something in the drawer took first (All projects closing back to the project's card).
    if (event.key === 'Escape' && isOpen() && !event.defaultPrevented) setOpen(false, { focus: menu.contains(event.target.ownerDocument.activeElement) });
  });
  // Focus leaving the menu and its button (Shift+Tab back into the crumb, Tab on from the button into the page) closes it;
  // into a menu opened from a control in it (the drawer's switcher: the shared menu, host-menu.js) it stays open.
  const leaving = (event) => {
    const to = event.relatedTarget;
    if (isOpen() && to && !menu.contains(to) && to !== toggle && !to.closest?.('.host-menu')) setOpen(false);
  };
  menu.addEventListener('focusout', leaving);
  toggle.addEventListener('focusout', leaving);
  // Crossing the phone width closes it (wider, there is no menu; narrower again, it starts closed). The registry moves
  // the header's tools between the bar and the menu for the new width, which can drop the focus of the one it moved,
  // so the header remembers what last had focus in it: that again if it is still shown, else the menu button on a
  // phone, or the bar's first entry on a wider screen. After the registry has drawn the bar for the new width.
  let lastFocus = null;
  header.addEventListener('focusin', (event) => { lastFocus = event.target; });
  header.addEventListener('focusout', (event) => {
    if (event.relatedTarget && !header.contains(event.relatedTarget)) lastFocus = null;
  });
  if (phoneQuery) {
    phoneQuery.addEventListener('change', () => {
      const doc = header.ownerDocument;
      const had = doc.activeElement;
      const dropped = !had || had === doc.body;
      const was = dropped ? lastFocus : had;
      const wasHere = Boolean(was && (was === toggle || menu.contains(was) || (dropped && header.contains(was))));
      setOpen(false);
      if (!wasHere) return;
      setTimeout(() => {
        const now = doc.activeElement;
        if (now && now !== doc.body && now.getClientRects().length) return;
        const shown = (el) => el && header.contains(el) && el.tabIndex >= 0 && el.getClientRects().length;
        (shown(was) ? was : onPhone() ? toggle : firstEntry(menu))?.focus();
      }, 0);
    });
  }
}

// The first entry of the open header menu that takes focus: a link, a button or the light or dark switch, shown and
// in the Tab order (your picture, only a label there, is not).
function firstEntry(menu) {
  const all = menu ? menu.querySelectorAll('a[href], button, input, select, [tabindex]') : [];
  for (const el of all) {
    if (el.disabled || el.tabIndex < 0 || el.closest('[hidden]') || !el.getClientRects().length) continue;
    return el;
  }
  return null;
}

// --- module notifications ----------------------------------------------------
// A module can notify people (its reminders, say). They arrive as a toast while you are in the host, as a count on the
// bell, on the home tiles and on the space bar's Layout button; opening the module clears its own, and opening the
// bell's list marks them all read. A page opened over a call (?from=space) asks for the count once and
// leaves the live stream to the call page underneath.
const unreadByModule = {};
// Chat's notices that this person has not seen the message of (GitHub #2304): { id, about: { space, message, why } }, newest first. Reading the
// bell leaves them; seeMentions, or the message going, takes them off. `app:mentions` says they changed.
let chatNotices = [];
export const waitingMentions = (spaceId) => chatNotices.filter((n) => n.about.space === spaceId);
function setChatNotices(list) {
  const next = (Array.isArray(list) ? list : []).filter((n) => n && n.about?.kind === 'chat' && !n.seen).map((n) => ({ id: n.id, about: n.about }));
  if (JSON.stringify(next) === JSON.stringify(chatNotices)) return;
  chatNotices = next;
  document.dispatchEvent(new CustomEvent('app:mentions'));
}
export function seeMentions(ids) {
  setChatNotices(chatNotices.filter((n) => !ids.includes(n.id)));
  return api('POST', '/api/notifications/read', { seen: ids }).catch(() => {});
}

function paintUnread() {
  paintBell();
  document.dispatchEvent(new CustomEvent('app:unread', { detail: { ...unreadByModule } }));
}

// The bell's count and its words: the unread notices, and for owners and the admin the module updates (bellState() in
// primary-nav.js).
function bellNow() {
  const unread = Object.values(unreadByModule).reduce((sum, n) => sum + (Number(n) || 0), 0);
  return bellState({ unread, updates: updatesWaiting, approvals: approvalsWaiting, asks: asksWaiting, role: account?.role, moduleWord: envWord('module') });
}
function paintBell() {
  const bell = byId('notifications-bell');
  if (!bell) return;
  const { count, title } = bellNow();
  bell.dataset.tip = title;
  bell.setAttribute('aria-label', title);
  const badge = bell.querySelector('.sdk-badge-micro');
  badge.hidden = !count;
  badge.textContent = count > 9 ? '9+' : String(count);
}

// The bell's list (decisions 9 and 18): for owners and the admin a line with the module updates, linking to Manage >
// Modules; then the notices, newest first, each with its module's icon and name, its title, body and time; "Nothing
// new." with none. Opening it marks them read. It hangs under the bell, inside the window, and closes on the bell,
// Escape (focus back to the bell), a press elsewhere or focus leaving it.
let noticesOpen = null; // { list, bell, cleanup }
function closeNotices({ refocus = false } = {}) {
  if (!noticesOpen) return;
  const { list, bell, cleanup } = noticesOpen;
  noticesOpen = null;
  cleanup();
  list.remove();
  bell.setAttribute('aria-expanded', 'false');
  if (refocus) bell.focus();
}
function noticeTime(at) {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date().toDateString() === d.toDateString();
  return d.toLocaleString([], today ? { hour: 'numeric', minute: '2-digit', hour12: clockHour12 } : { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: clockHour12 });
}
// A notice from the host itself (about the bundled modules) carries href "/admin#<tab>": it opens that tab of Manage.
// A request to enter a space (href "/?setup=<space>#members"): the notice opens that space's Set up, where the waiting list is.
const setupHrefOf = (n) => (typeof n.href === 'string' && /^\/\?setup=[A-Za-z0-9_-]{1,64}#members$/.test(n.href) ? n.href : '');
// An agent's delete ask (href "/?agents=<space>#ask-<id>") or a delete made without asking ("#change-<id>"): the notice opens that
// space's Agents view at that line (space.js takes
// app:open-agent-review when it can show it without leaving; otherwise the address does it).
const reviewHrefOf = (n) => (typeof n.href === 'string' && /^\/\?agents=[A-Za-z0-9_-]{1,64}(#(ask|change)-[a-f0-9]{1,32})?$/.test(n.href) ? n.href : '');
// A message that names them or answers them (href "/?chat=<space>#message-<id>"): Chat opens at it, in place where the space page is
// (app:open-chat), else by the address.
const chatHrefOf = (n) => (typeof n.href === 'string' && /^\/\?chat=[A-Za-z0-9_-]{1,64}#message-[A-Za-z0-9_-]{1,64}$/.test(n.href) ? n.href : '');
function openChatHref(href) {
  const url = new URL(href, location.origin);
  if (!askSpacePage('app:open-chat', { space: url.searchParams.get('chat'), message: url.hash.slice('#message-'.length) })) return;
  goTop(href);
}
// Over a call (Profile or Manage in the space page's frame) the space page is the parent: it takes the event, the frame
// is never sent to a page the server refuses to frame. True when nobody took it.
function askSpacePage(name, detail) {
  let doc = document;
  if (overCall()) {
    try { doc = window.parent.document; } catch { doc = document; }
  }
  const view = doc.defaultView || window;
  return doc.dispatchEvent(new view.CustomEvent(name, { detail, cancelable: true }));
}
function openReviewHref(href) {
  const url = new URL(href, location.origin);
  const detail = { space: url.searchParams.get('agents'), ask: /^#ask-/.test(url.hash) ? url.hash.slice(5) : '', change: /^#change-/.test(url.hash) ? url.hash.slice(8) : '' };
  if (!askSpacePage('app:open-agent-review', detail)) return;
  goTop(href);
}
// To an address, in the page on top.
function goTop(href) {
  let win = window;
  try {
    if (window.top.location.origin === window.location.origin) win = window.top;
  } catch {
    // framed by another origin: this page goes
  }
  win.location.href = href;
}
// Where an ask is answered, by its address (the bell's, Today's and the Dashboard's): a space's Set up or Agents view, opened
// by the space page without leaving it; any other address is gone to.
export function openAsk(href) {
  if (setupHrefOf({ href })) {
    const url = new URL(href, location.origin);
    openSetup(url.searchParams.get('setup'), url.hash);
  } else if (reviewHrefOf({ href })) openReviewHref(href);
  else if (chatHrefOf({ href })) openChatHref(href);
  else window.location.href = href;
}
// A friend request, a new friend or a missed call (href "/members"): the notice opens the Members page.
const placeHrefOf = (n) => (n.href === '/members' ? n.href : '');
const manageTabOf = (n) => (typeof n.href === 'string' && n.href.startsWith('/admin#') ? n.href.slice(7) : '');
function noticeHtml(n) {
  const icon = String(n.icon || 'bell');
  const iconClass = icon.includes(' ') ? icon : `fa-solid fa-${icon}`;
  const when = noticeTime(n.at);
  const tab = manageTabOf(n);
  const setup = setupHrefOf(n) || chatHrefOf(n);
  const review = reviewHrefOf(n);
  const place = placeHrefOf(n);
  return `<li class="bell-notice"${tab ? ` data-manage="${escapeHtml(tab)}" role="link" tabindex="0"` : setup ? ` data-setup="${escapeHtml(setup)}" role="link" tabindex="0"` : review ? ` data-review="${escapeHtml(review)}" role="link" tabindex="0"` : place ? ` data-place-href="${escapeHtml(place)}" role="link" tabindex="0"` : ''}><i class="${escapeHtml(iconClass)} fa-fw bell-notice-icon" aria-hidden="true"></i><span class="bell-notice-text"><strong>${escapeHtml(n.title || '')}</strong>${n.body ? `<span class="bell-notice-body">${escapeHtml(n.body)}</span>` : ''}<span class="bell-notice-from">${escapeHtml(n.moduleName || n.module || '')}${when ? ` · ${escapeHtml(when)}` : ''}</span></span></li>`;
}
function noteArrived(n) {
  if (addToOpenNotices(n)) return; // the open list shows it, read
  unreadByModule[n.module] = (unreadByModule[n.module] || 0) + 1;
  paintUnread();
  if (n.about?.kind === 'friend' && n.about.step === 'asked') showFriendAsk(n);
  else showToast(n);
}
// A notice that arrives while the list is open goes to its top, read at once (the list is what reads them). True when
// it was shown there.
function addToOpenNotices(n) {
  if (!noticesOpen || !noticesOpen.loaded) return false; // still asking: the answer will have it
  const { list } = noticesOpen;
  let ul = list.querySelector('.bell-notices');
  if (!ul) {
    list.querySelector('[data-empty]')?.remove();
    ul = list.ownerDocument.createElement('ul');
    ul.className = 'bell-notices';
    list.appendChild(ul);
  }
  ul.insertAdjacentHTML('afterbegin', noticeHtml(n));
  if (n.id) api('POST', '/api/notifications/read', { id: n.id }).catch(() => {});
  return true;
}

// The counts again from the server (GET /api/notifications): after a page opened over the call read them, so the
// bell, the Modules slot and the call's own counts underneath are not left stale. A page over the call asks its space
// page to do it (window.appRefreshNotices), whose bell is the one showing, and the space page also asks when it closes that page.
export async function refreshNotices() {
  try {
    const res = await fetch('/api/notifications');
    if (!res.ok) return;
    const { byModule, asks, notifications } = await res.json();
    setChatNotices(notifications);
    for (const key of Object.keys(unreadByModule)) unreadByModule[key] = 0;
    Object.assign(unreadByModule, byModule || {});
    setAsksWaiting(asks);
    paintUnread();
  } catch {
    // the next event or load brings them
  }
}
function refreshUnderneath() {
  if (!withinSpacePage()) return;
  try {
    window.parent.appRefreshNotices?.();
  } catch {
    // not our own page underneath
  }
}
window.appRefreshNotices = () => { refreshUnderneath(); return refreshNotices(); };

async function toggleNotices(bell) {
  if (noticesOpen) {
    closeNotices({ refocus: noticesOpen.bell === bell });
    return;
  }
  closeHostMenu();
  const doc = bell.ownerDocument;
  const view = doc.defaultView;
  const list = doc.createElement('div');
  list.className = 'bell-list';
  list.id = 'notifications-list';
  list.setAttribute('role', 'dialog');
  list.setAttribute('aria-label', 'Notifications');
  list.tabIndex = -1;
  list.innerHTML = '<div class="bell-head">Notifications</div><p class="sdk-empty-line" data-empty><span class="sdk-spinner sdk-spinner-sm" aria-hidden="true"></span> Loading</p>';
  doc.body.appendChild(list);
  bell.setAttribute('aria-expanded', 'true');
  const place = () => {
    const b = bell.getBoundingClientRect();
    const width = Math.min(360, view.innerWidth - 16);
    list.style.width = `${width}px`;
    list.style.left = `${Math.max(8, Math.min(b.right - width, view.innerWidth - width - 8))}px`;
    const over = b.top > view.innerHeight / 2; // opened from the phone's bar (More): over it
    list.style.top = over ? 'auto' : `${b.bottom + 6}px`;
    list.style.bottom = over ? `${view.innerHeight - b.top + 6}px` : 'auto';
    list.style.maxHeight = `${Math.max(160, (over ? b.top : view.innerHeight - b.bottom) - 18)}px`;
  };
  place();
  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      closeNotices({ refocus: true });
    }
  };
  const onOutside = (e) => {
    if (!list.contains(e.target) && !bell.contains(e.target)) closeNotices();
  };
  const onFocusOut = (e) => {
    const to = e.relatedTarget;
    if (to && !list.contains(to) && to !== bell) closeNotices();
  };
  doc.addEventListener('keydown', onKey, true);
  doc.addEventListener('pointerdown', onOutside, true);
  list.addEventListener('focusout', onFocusOut);
  view.addEventListener('resize', place);
  noticesOpen = { list, bell, cleanup: () => {
    doc.removeEventListener('keydown', onKey, true);
    doc.removeEventListener('pointerdown', onOutside, true);
    view.removeEventListener('resize', place);
  } };
  list.focus();
  let notices = [];
  if (account && seesUpdates(account.role)) await loadUpdateBadge(); // the two summary lines are read as they are now
  try {
    const res = await fetch('/api/notifications');
    if (res.ok) notices = (await res.json()).notifications || [];
  } catch {
    // shown as nothing new
  }
  if (!noticesOpen || noticesOpen.list !== list) return; // closed while it was asking
  const { updates, approvals } = bellNow();
  const parts = ['<div class="bell-head">Notifications</div>'];
  if (asksWaiting) {
    // The agents' asks: in a space, its Agents view (space.js answers app:open-agent-review); else, for owners and the admin,
    // Manage's Users tab, where each agent's page lists them. A moderator elsewhere reads the line and the notices under it.
    const words = `${asksWaiting} ${asksWaiting === 1 ? 'ask from an agent waits' : 'asks from agents wait'} for you`;
    parts.push(`<a class="bell-updates" href="#" data-bell-asks><i class="fa-solid fa-robot fa-fw" aria-hidden="true"></i><span>${escapeHtml(words)}</span></a>`);
  }
  if (updates) {
    parts.push(`<a class="bell-updates" href="${escapeHtml(keepingQuery('/admin#modules'))}"><i class="fa-solid fa-puzzle-piece fa-fw" aria-hidden="true"></i><span>${updates} ${escapeHtml(envWord('module'))} update${updates === 1 ? '' : 's'} available</span></a>`);
  }
  if (approvals) {
    parts.push(`<a class="bell-updates" href="${escapeHtml(keepingQuery('/admin#modules'))}"><i class="fa-solid fa-circle-check fa-fw" aria-hidden="true"></i><span>${approvals} ${escapeHtml(envWord('module'))} update${approvals === 1 ? ' needs' : 's need'} approval</span></a>`);
  }
  const sorted = [...notices].sort((a, b) => (Number(new Date(b.at)) || 0) - (Number(new Date(a.at)) || 0));
  if (sorted.length) {
    parts.push('<ul class="bell-notices">');
    for (const n of sorted) parts.push(noticeHtml(n));
    parts.push('</ul>');
  } else if (!updates && !approvals) {
    parts.push('<p class="sdk-empty-line" data-empty>Nothing new.</p>');
  }
  list.innerHTML = parts.join('');
  noticesOpen.loaded = true;
  const openNotice = (event) => {
    const li = event.target.closest?.('.bell-notice[data-manage], .bell-notice[data-setup], .bell-notice[data-review], .bell-notice[data-place-href]');
    if (!li || (event.type === 'keydown' && event.key !== 'Enter')) return;
    event.preventDefault();
    closeNotices();
    if (li.dataset.setup) openAsk(li.dataset.setup);
    else if (li.dataset.review) openReviewHref(li.dataset.review);
    else if (li.dataset.placeHref) openDestination(li.dataset.placeHref);
    else openManage(li.dataset.manage);
  };
  list.addEventListener('click', openNotice);
  list.addEventListener('keydown', openNotice);
  const asksLine = list.querySelector('[data-bell-asks]');
  if (asksLine) {
    asksLine.addEventListener('click', (event) => {
      event.preventDefault();
      closeNotices();
      if (!askSpacePage('app:open-agent-review', { space: null, ask: '' })) return;
      if (hasOwnerRights(account)) openManage('users');
    });
  }
  for (const link of list.querySelectorAll('.bell-updates:not([data-bell-asks])')) {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      closeNotices();
      openManage('modules');
    });
  }
  // Opening the list reads them: every unread notice is marked read.
  if (Object.values(unreadByModule).some((n) => n > 0)) {
    for (const key of Object.keys(unreadByModule)) unreadByModule[key] = 0;
    paintUnread();
    api('POST', '/api/notifications/read', {}).catch(() => {});
  }
}

export async function markModuleRead(moduleId) {
  unreadByModule[moduleId] = 0;
  paintUnread();
  try {
    await api('POST', '/api/notifications/read', { module: moduleId });
    refreshUnderneath();
  } catch {
    // the count clears next load
  }
}

// The toasts (design system, Toasts and banners): one stack, .sdk-toasts, with the newest nearest the screen edge (the top on a desktop,
// the bottom on a phone). Three show at once; a fourth waits and comes in as one goes. A note goes after 4.5 s, a notice after 9 s, an
// invite after 60 s; a pointer or the focus on a toast waits its clock. The close button, or Escape on the toast, closes it.
const TOAST_SHOWING = 3;
const toastWaiting = [];
const toastCloseHtml = '<button type="button" class="sdk-icon-btn btn-quiet btn-small" data-toast-close aria-label="Close"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>';
function toastStack() {
  let layer = document.getElementById('toast-layer');
  if (!layer) {
    layer = document.createElement('div');
    layer.id = 'toast-layer';
    layer.className = 'sdk-toasts';
    layer.setAttribute('aria-label', 'Notifications');
    document.body.appendChild(layer);
  }
  return layer;
}
// On a phone the stack sits along the bottom edge, over the page's own bottom bars: the tab bar and the chat's composer. It is
// lifted to stand on whichever of them reaches highest (measured where they are drawn, so the safe area and a taller composer
// count), and put back when there are none (the stylesheet's own place). Asked again while a toast shows, as a bar comes and goes.
const TOAST_AVOID = '.sdk-tabbar, .sdk-phone-dock, #chat-bar';
let toastLiftTimer = 0;
function liftToasts() {
  const layer = document.getElementById('toast-layer');
  if (!layer) return;
  // Top centre of the canvas, a little below the module title bars; with no canvas showing, of the page below its bar.
  const cv = document.getElementById('canvas');
  const cr = cv && !cv.hidden ? cv.getBoundingClientRect() : null;
  if (cr && cr.width > 0 && cr.height > 0) {
    layer.style.setProperty('--toast-x', `${Math.round(cr.left + cr.width / 2)}px`);
    layer.style.setProperty('--toast-top', `${Math.round(Math.max(cr.top, 0) + 56)}px`);
    layer.style.setProperty('--toast-cw', `${Math.round(cr.width * 0.9)}px`);
  } else {
    ['--toast-x', '--toast-top', '--toast-cw'].forEach((k) => layer.style.removeProperty(k));
  }
  const live = [...layer.children].some((e) => e.dataset.state !== 'leaving');
  let top = window.innerHeight;
  if (live && layer.querySelector(':scope > .sdk-toast[data-undo]')) {
    for (const el of document.querySelectorAll(TOAST_AVOID)) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.bottom > window.innerHeight / 2) top = Math.min(top, r.top);
    }
  }
  const lift = window.innerHeight - top;
  if (lift > 0) layer.style.bottom = `${Math.round(lift + 8)}px`; else layer.style.removeProperty('bottom');
  if (!live) { clearInterval(toastLiftTimer); toastLiftTimer = 0; }
}
function closeToast(t) {
  if (t.gone) return;
  t.gone = true;
  clearTimeout(t.timer);
  // Focus that was on the toast goes back to where it was before the toast took it (the Undo note), else it would fall to the page.
  const back = t.returnTo;
  if (back && back.isConnected && (t.el.contains(document.activeElement) || document.activeElement === document.body)) back.focus({ preventScroll: true });
  t.el.dataset.state = 'leaving';
  setTimeout(() => {
    t.el.remove();
    const next = toastWaiting.shift();
    if (next) placeToast(next);
  }, 200);
}
function placeToast(spec) {
  const kind = spec.kind || 'info';
  const el = document.createElement('div');
  el.className = 'sdk-toast';
  el.dataset.kind = kind;
  el.setAttribute('role', kind === 'danger' || kind === 'warn' ? 'alert' : 'status');
  const head = `<span class="sdk-toast-title">${escapeHtml(spec.title || '')}</span>${spec.text ? `<span class="sdk-toast-text">${escapeHtml(spec.text)}</span>` : ''}${spec.from ? `<span class="sdk-toast-text">${escapeHtml(spec.from)}</span>` : ''}`;
  el.innerHTML = `<span class="sdk-toast-icon" aria-hidden="true"><i class="fa-solid fa-${escapeHtml(spec.icon || 'circle-info')}"></i></span>`
    + (spec.onOpen ? `<button type="button" class="sdk-toast-body" data-toast-open>${head}</button>` : `<div class="sdk-toast-body">${head}</div>`)
    // Buttons come before the close in the tab order (the close stays top right: system.css places both by row).
    + (spec.actions ? `<div class="sdk-toast-actions">${spec.actions}</div>` : '')
    + `<div class="sdk-toast-end">${toastCloseHtml}</div>`;
  // `until` (a time in ms): the toast goes then, held or not (an Undo that can't work after it); else after `ms` of its own clock.
  const fixed = Number.isFinite(spec.until);
  const t = { el, left: fixed ? Math.max(0, spec.until - Date.now()) : spec.ms, started: 0, timer: 0, held: false, gone: false };
  const start = () => {
    if (fixed) t.left = Math.max(0, spec.until - Date.now());
    if (t.held || t.gone) return;
    t.started = Date.now();
    clearTimeout(t.timer);
    t.timer = setTimeout(() => closeToast(t), t.left);
  };
  const hold = () => {
    if (t.gone || fixed) return;
    t.held = true;
    if (t.started) { t.left = Math.max(0, t.left - (Date.now() - t.started)); t.started = 0; }
    clearTimeout(t.timer);
  };
  el.addEventListener('mouseenter', hold);
  el.addEventListener('mouseleave', () => { if (!el.matches(':focus-within')) { t.held = false; start(); } });
  el.addEventListener('focusin', hold);
  el.addEventListener('focusout', () => { if (!el.matches(':hover') && !el.contains(document.activeElement)) { t.held = false; start(); } });
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeToast(t); });
  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-toast-close]')) return closeToast(t);
    if (spec.onClick && spec.onClick(e)) closeToast(t);
    else if (spec.onOpen && e.target.closest('[data-toast-open]')) { spec.onOpen(); closeToast(t); }
  });
  toastStack().prepend(el);
  liftToasts();
  if (!toastLiftTimer) { toastLiftTimer = setInterval(liftToasts, 300); window.addEventListener('resize', liftToasts); }
  start();
  if (spec.onPlaced) spec.onPlaced(t);
  return t;
}
// Shows a toast, or queues it behind the three showing.
function pushToast(spec) {
  const showing = [...toastStack().children].filter((e) => e.dataset.state !== 'leaving').length;
  if (showing >= TOAST_SHOWING) { toastWaiting.push(spec); return; }
  placeToast(spec);
}
// A page's own notice as a toast (a notice: 9 s), for a word the person must see wherever they are looking: `kind`
// 'danger' for a refusal or a failure, else 'info'. `ms`: longer for a word said to someone who is not looking.
export function noticeToast(title, { kind = 'info', icon = kind === 'danger' ? 'triangle-exclamation' : 'circle-info', text = '', ms = 9000 } = {}) {
  if (title) pushToast({ kind, icon, title: String(title), ...(text ? { text: String(text) } : {}), ms });
}

function showToast(n) {
  pushToast({
    kind: 'info',
    icon: n.icon || 'bell',
    title: n.title,
    text: n.body,
    from: n.moduleName || '',
    ms: 9000,
    onOpen: () => {
      if (manageTabOf(n)) return openManage(manageTabOf(n));
      if (setupHrefOf(n) || chatHrefOf(n)) { openAsk(n.href); return; }
      if (reviewHrefOf(n)) { openReviewHref(reviewHrefOf(n)); return; }
      if (placeHrefOf(n)) { openDestination(placeHrefOf(n)); return; }
      // The call page handles opening a space module's panel; anything else goes to the module's page.
      const handled = !document.dispatchEvent(new CustomEvent('app:notification', { detail: n, cancelable: true }));
      if (!handled && n.scope === 'environment') window.location.href = `/modules/${encodeURIComponent(n.module)}`;
    },
  });
}

// The kinds a note may have (host.ui.toast's `kind`): the stylesheet's status kind, the icon and the time. Anything else is 'info'.
const NOTE_KINDS = {
  info: { kind: 'info', icon: 'circle-info', ms: 4500 },
  success: { kind: 'ok', icon: 'circle-check', ms: 4500 },
  warning: { kind: 'warn', icon: 'triangle-exclamation', ms: 6000 },
  danger: { kind: 'danger', icon: 'circle-xmark', ms: 7000 },
};
// A short note that goes away by itself (a module's "Saved in ...", host.ui.toast): a toast with a title only, never kept in the bell.
// It is said aloud once (role=status) and goes after 4.5 s, or when it is closed.
export function showNote(text, body = '', kind = 'info') {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!t) return;
  const more = String(body ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
  const k = Object.hasOwn(NOTE_KINDS, kind) ? kind : 'info';
  pushToast({ kind: NOTE_KINDS[k].kind, icon: NOTE_KINDS[k].icon, title: t, ...(more ? { text: more } : {}), ms: NOTE_KINDS[k].ms });
}

// A toast with buttons that the page keeps a hold of (Bring everyone here's warning: Stay here; the mover's Cancel; Go
// back): `actions` is [{ id, label, primary? }], drawn as the invite's are; `onAction(id)` on a press, and the toast goes
// unless it answers false. It goes after `ms`, or at `until` (a time in ms) whatever the pointer does; `onClose()` once
// when it goes, however. Answers { set(title, text), close() }: `set` changes its words (a countdown), `close` takes it
// away. Called while three already show, it waits its turn as any toast does.
export function actionToast({ kind = 'info', icon = 'circle-info', title = '', text = '', actions = [], ms = 9000, until, onAction = () => {}, onClose = () => {} } = {}) {
  let toast = null;
  let gone = false;
  let words = { title: String(title), text: String(text || '') };
  const paint = () => {
    if (!toast) return;
    const titleEl = toast.el.querySelector('.sdk-toast-title');
    if (titleEl) titleEl.textContent = words.title;
    let textEl = toast.el.querySelector('.sdk-toast-text');
    if (words.text && !textEl) {
      textEl = document.createElement('span');
      textEl.className = 'sdk-toast-text';
      toast.el.querySelector('.sdk-toast-body')?.appendChild(textEl);
    }
    if (textEl) { textEl.textContent = words.text; textEl.hidden = !words.text; }
  };
  const finish = () => { if (gone) return; gone = true; onClose(); };
  pushToast({
    kind,
    icon,
    title: words.title,
    text: words.text,
    ...(Number.isFinite(until) ? { until } : { ms }),
    actions: actions.map((a) => `<button type="button" class="btn btn-small${a.primary ? ' btn-primary' : ''}" data-toast-action="${escapeHtml(a.id)}">${escapeHtml(a.label)}</button>`).join(''),
    onPlaced: (t) => {
      toast = t;
      if (gone) { closeToast(t); return; }
      paint();
      // It goes by its own clock too (closeToast), so watch for its leaving to say so once.
      new MutationObserver((_, obs) => { if (t.gone) { obs.disconnect(); finish(); } }).observe(t.el, { attributes: true, attributeFilter: ['data-state'] });
    },
    onClick: (e) => {
      const b = e.target.closest('[data-toast-action]');
      if (!b) return false;
      return onAction(b.dataset.toastAction) !== false;
    },
  });
  return {
    set(nextTitle, nextText = '') { words = { title: String(nextTitle), text: String(nextText || '') }; paint(); },
    close() { if (toast) closeToast(toast); finish(); },
  };
}

// A note for work that is running ("Preparing to print..."): it stays until the returned function is called (a minute at most), then
// goes. Called before the note is on the screen (three already showing), it goes as soon as it shows.
export function progressNote(text) {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
  let toast = null;
  let done = false;
  if (t) pushToast({ kind: 'info', icon: 'circle-info', title: t, ms: 60000, onPlaced: (x) => { toast = x; if (done) closeToast(x); } });
  return () => { done = true; if (toast) closeToast(toast); };
}

// A note with one button, "Undo", until `until` (a time in ms; Clear's undo time from the server's answer): it goes then
// whatever the pointer or the focus does, as Undo can't work after it. onUndo may resolve to the sentence to show
// ("Restored 12 objects."), and the note then gives way to it. It may fail: the note then stays, with the server's sentence
// and Undo ready again, until `until`. Pressed twice quickly, it asks once. Focus moves to Undo as the note shows (a keyboard
// user would otherwise tab through the whole page in the undo time) and goes back to where it was when the note goes.
export function undoToast(text, onUndo, { until = Date.now() + 30000 } = {}) {
  let busy = false;
  let done = false;
  let note = null;
  const before = document.activeElement;
  const typing = before && (before.isContentEditable || /^(input|textarea|select)$/i.test(before.tagName));
  pushToast({
    kind: 'info',
    icon: 'rotate-left',
    title: String(text ?? '').slice(0, 200),
    until,
    actions: '<button type="button" class="btn btn-primary btn-small" data-undo>Undo</button>',
    onPlaced: (t) => {
      note = t;
      t.el.dataset.undo = '';
      if (typing) return;
      t.returnTo = before && before !== document.body ? before : null;
      t.el.querySelector('[data-undo]')?.focus({ preventScroll: true });
    },
    onClick: (e) => {
      const button = e.target.closest('[data-undo]');
      if (!button) return false;
      if (busy || done || !note) return false;
      busy = true;
      button.disabled = true;
      Promise.resolve().then(onUndo).then(
        (said) => {
          done = true;
          closeToast(note);
          showNote(typeof said === 'string' && said ? said : 'Brought back.');
        },
        (err) => {
          busy = false;
          button.disabled = false;
          let line = note.el.querySelector('[data-undo-error]');
          if (!line) {
            line = document.createElement('span');
            line.className = 'sdk-toast-text';
            line.setAttribute('data-undo-error', '');
            line.setAttribute('role', 'alert');
            note.el.querySelector('.sdk-toast-body').appendChild(line);
          }
          line.textContent = (err && err.message) || 'It could not be brought back.';
          note.el.dataset.kind = 'warn';
          button.focus({ preventScroll: true });
        },
      );
      return false;
    },
  });
}

// A guest's page (a guest link, /guest/<token>, or a module it popped out, ?guest=): no account, so /api/me is not asked.
const isGuestPage = () => location.pathname.startsWith('/guest/') || new URLSearchParams(location.search).has('guest');
// GET /api/me, asked once per page and shared (the header's switch, the owner's banner): the answer, null for no
// account (a guest, or signed out), undefined when it could not be asked. `fresh` asks again.
let mePromise = null;
function loadMe(fresh = false) {
  if (!mePromise || fresh) {
    mePromise = onHostConsole()
      ? Promise.resolve(undefined) // not asked: the console has no environment's account
      : isGuestPage()
      ? Promise.resolve(null)
      : fetch('/api/me').then((res) => (res.ok ? res.json() : res.status === 401 ? null : undefined)).catch(() => undefined);
    mePromise.then((me) => {
      if (me?.user?.role === 'guest') barInstall(); // an account whose role is guest: no install either
    });
  }
  return mePromise;
}

// The signed-in person's own light or dark (their account wins over what this browser remembers); a guest's is the
// browser's. See theme-mode.js.
async function loadAccountMode(fresh = false) {
  const me = await loadMe(fresh);
  if (me) setAccountMode(me.user);
  else if (me === null) setAccountMode(null);
  // undefined: unknown; the switch still works, and keeps the pick in this browser
}

async function startNotifications() {
  if (onHostConsole()) return; // no notices, no stream, no theme to watch
  // A guest has no notices and no stream: it asks after the theme now and then.
  if (isGuestPage()) {
    watchThemeWithoutStream();
    return;
  }
  try {
    const res = await fetch('/api/notifications');
    if (res.status === 401) watchThemeWithoutStream(); // no account (a keyed page): no stream either
    if (!res.ok) return;
    const first = await res.json();
    Object.assign(unreadByModule, first.byModule);
    setChatNotices(first.notifications);
    setAsksWaiting(first.asks);
    paintUnread();
  } catch {
    return;
  }
  // An overlay over a call (?from=space) leaves the live stream to the call page, which passes a theme change down to it.
  if (new URLSearchParams(window.location.search).get('from') === 'space') return;
  let seenPersonTheme; // undefined until the first 'mode' event says which theme this person has
  let connected = false;
  let source = null;
  let presenceTimer = 0;
  const connect = () => {
    source = new EventSource('/api/notifications/stream');
    const src = source;
    // The owner changed the theme or its default mode: the stylesheet is fetched again (GitHub #62).
    src.addEventListener('theme', (ev) => {
      try {
        themeChanged(JSON.parse(ev.data));
      } catch {
        // ignore a malformed event
      }
    });
    // This person picked light or dark on another page or device.
    src.addEventListener('mode', (ev) => {
      try {
        const said = JSON.parse(ev.data);
        setAccountMode({ themeMode: said.themeMode });
        // The theme this person chose on another page or device (Profile; null: the environment's): the stylesheet is fetched again.
        if (Object.hasOwn(said, 'theme') && said.theme !== seenPersonTheme) {
          seenPersonTheme = said.theme;
          window.appTheme?.reload?.();
        }
      } catch {
        // ignore a malformed event
      }
    });
    // Back after a dropped connection: anything told while it was down is asked for again.
    src.addEventListener('open', () => {
      if (connected) {
        document.dispatchEvent(new CustomEvent('app:modules-changed')); // one may have been turned on or off while it was down
        document.dispatchEvent(new CustomEvent('app:presence')); // and people may have moved
        fetch('/api/branding').then((r) => (r.ok ? r.json() : null)).then((b) => b && setEnvironmentMode(b.themeMode, b.themeVersion)).catch(() => {});
        loadAccountMode(true);
      }
      connected = true;
    });
    // A module was installed, turned on or off, rolled back or removed: the space's bar asks again (canvas.js).
    src.addEventListener('modules', () => document.dispatchEvent(new CustomEvent('app:modules-changed')));
    // Someone came, left, moved or joined the call somewhere: one nudge on the document, so the left column, Today's cards and the
    // space page each read who is where again (GET /api/presence). Runs of them become one; a page out of view reads when it returns.
    src.addEventListener('presence', () => {
      if (presenceTimer || document.hidden) return;
      presenceTimer = setTimeout(() => { presenceTimer = 0; document.dispatchEvent(new CustomEvent('app:presence')); }, 400);
    });
    // A friend, a request or a friendship of yours changed: the Members page reads itself again.
    src.addEventListener('friends', () => document.dispatchEvent(new CustomEvent('app:friends')));
    // Someone asked you into a private conversation: join, or decline.
    src.addEventListener('invite', (ev) => {
      try {
        showInvite(JSON.parse(ev.data));
      } catch {
        // ignore a malformed event
      }
    });
    src.addEventListener('notification', (ev) => {
      try {
        const n = JSON.parse(ev.data);
        if (chatHrefOf(n)) {
          setChatNotices([n, ...chatNotices]);
          // The message itself comes on another stream: a moment for it to be drawn, and no toast for one that is being read.
          setTimeout(() => { if (chatNotices.some((x) => x.id === n.id)) noteArrived(n); }, 400);
          return;
        }
        if (reviewHrefOf(n)) refreshNotices(); // a new ask from an agent: its count comes with the counts
        noteArrived(n);
      } catch {
        // ignore a malformed event
      }
    });
    // Notices changed with nothing new to say: a message that named me was deleted or edited, or I saw it on another page.
    src.addEventListener('notices', () => refreshNotices());
  };
  connect();
  // The page is leaving: close the stream, so a page kept in the browser's back-forward cache holds no connection (the
  // browser allows few to one site). Brought back (pageshow, persisted): it opens again, and its `open` catches up as after
  // any dropped connection; the unread counts are asked for again too.
  window.addEventListener('pagehide', () => {
    source?.close();
    source = null;
  });
  window.addEventListener('pageshow', async (e) => {
    if (!e.persisted || source) return;
    connect();
    refreshNotices(); // counts read elsewhere meanwhile drop to zero
  });
}

// Tell the server this page is open (every half minute, and when it comes back into view), so the dashboard's
// Who's around can show who is online, not only who is in a space. Not in an overlay over a call: that page's
// own page is already doing it.
function startPresence() {
  if (onHostConsole()) return; // the console's admin is not in an environment to show as online
  if (new URLSearchParams(window.location.search).get('from') === 'space') return;
  if (isGuestPage()) return; // a guest has no account to mark online (the guest door's would be refused: 401)
  const beat = () => {
    if (document.visibilityState === 'visible') fetch('/api/presence', { method: 'POST' }).catch(() => {});
  };
  beat();
  setInterval(beat, 30000);
  document.addEventListener('visibilitychange', beat);
}

// The toast for a friend request: Accept or Decline, as on the Members page. The notice stays in the bell until it is answered.
function showFriendAsk(n) {
  actionToast({
    icon: n.icon,
    title: n.title,
    text: 'Friends can call each other from anywhere.',
    actions: [{ id: 'accept', label: 'Accept', primary: true }, { id: 'decline', label: 'Decline' }],
    ms: 60000,
    onAction: (id) => {
      api(id === 'accept' ? 'POST' : 'DELETE', `/api/members/${encodeURIComponent(n.about.by)}/${id === 'accept' ? 'friend' : 'request'}`)
        .catch((err) => noticeToast(err.message, { kind: 'danger' }))
        .then(() => { document.dispatchEvent(new CustomEvent('app:friends')); refreshNotices(); });
    },
  });
}
// Into a private call just made: the space page takes it (over a call too) and joins in place; from any other page, by its address.
export function openPrivateCall(id) {
  if (askSpacePage('app:invite-accept', { spaceId: id })) window.top.location.href = `/#join=${encodeURIComponent(id)}`;
}

// The toast for an invitation: who asked, and Join or Decline. The page can take it (the space page joins in place);
// any other page goes to the spaces page, which joins.
function showInvite(invite) {
  pushToast({
    kind: 'info',
    icon: 'people-arrows',
    title: `${invite.fromName || 'Someone'} invites you to talk`,
    text: 'A private conversation, off the record.',
    ms: 60000,
    actions: '<button type="button" class="btn btn-primary btn-small" data-invite="join">Join</button><button type="button" class="btn btn-small" data-invite="decline">Decline</button>',
    onClick: (e) => {
      const b = e.target.closest('[data-invite]');
      if (!b) return false;
      if (b.dataset.invite === 'join') {
        const taken = !document.dispatchEvent(new CustomEvent('app:invite-accept', { detail: invite, cancelable: true }));
        if (!taken) window.location.href = `/#join=${encodeURIComponent(invite.spaceId)}`;
      } else {
        fetch(`/api/asides/invite/${encodeURIComponent(invite.id)}/decline`, { method: 'POST' }).catch(() => {});
      }
      return true;
    },
  });
}

// The module updates available (modules that ship with this server newer than the one installed), on the bell for
// those who can act on them: owners and the admin (decision 9). Only they can ask; the Manage page calls
// setUpdateBadge again when it installs an update.
export function setUpdateBadge(count) {
  updatesWaiting = Math.max(0, Number(count) || 0);
  paintBell();
}
// What needs a look in Manage > Modules: updates plus new modules, as a green count on Manage (the top bar button, the
// phone menu, a page's heading's link) and on that tab. Nothing at zero. The words repeat the number for a screen reader.
export function manageBadgeLabel(updates, fresh, asks = 0, approvals = 0) {
  return [updates ? `${updates} ${updates === 1 ? 'update' : 'updates'} available` : '', fresh ? `${fresh} available` : '', approvals ? `${approvals} ${approvals === 1 ? 'update needs' : 'updates need'} approval` : '', asks ? `${asks} ${asks === 1 ? 'ask' : 'asks'} waiting for you` : ''].filter(Boolean).join(', ');
}
// Manage's count is for owners and the admin (only they have Manage): the agents' asks waiting for them join it.
function setAsksWaiting(n) {
  const next = Math.max(0, Number(n) || 0);
  if (next === asksWaiting) return;
  asksWaiting = next;
  paintManageBadge();
}
function paintManageBadge() {
  const asks = hasOwnerRights(account) ? asksWaiting : 0;
  const approvals = hasOwnerRights(account) ? approvalsWaiting : 0;
  const n = updatesWaiting + freshModules + asks + approvals;
  const opts = n ? { tone: 'ok', label: manageBadgeLabel(updatesWaiting, freshModules, asks, approvals) } : {};
  for (const id of ['manage-tool', 'admin-link', 'page-bar-manage']) nav.setBadge(id, n, opts);
}
export function setManageBadge(updates, fresh, approvals = 0) {
  updatesWaiting = Math.max(0, Number(updates) || 0);
  freshModules = Math.max(0, Number(fresh) || 0);
  approvalsWaiting = Math.max(0, Number(approvals) || 0);
  paintBell();
  paintManageBadge();
}
// A module that is on with an update that asks for something new nobody has approved (what Manage > Modules marks "Needs approval").
export const waitsForApproval = (m) => Boolean(m && m.enabled && m.needsApproval);
// The counts follow the real state without a reload: the server's 'modules' event (an update installed, approved,
// turned on or off, removed; also sent again when the stream reconnects), the window coming back into view, and the
// bell opening each read them again. The notices' own unread counts come with them (the settled ones are left out).
async function refreshModuleCounts() {
  if (!account || !seesUpdates(account.role)) return;
  await Promise.all([loadUpdateBadge(), refreshNotices()]);
}
document.addEventListener('app:modules-changed', () => { refreshModuleCounts(); });
window.addEventListener('focus', () => { refreshModuleCounts(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshModuleCounts(); });
async function loadUpdateBadge() {
  try {
    const res = await fetch('/api/modules');
    if (!res.ok) return;
    const { bundled, modules } = await res.json();
    setManageBadge((bundled || []).filter((b) => b.update).length, (bundled || []).filter((b) => !b.installed).length, (modules || []).filter(waitsForApproval).length);
  } catch {
    // no count is fine
  }
}

// A space's icon id, as the server's spaceSummary has it: the launch-link icon the space picked ('link' is the default,
// meaning none), else the template's home icon, else the folder. Never a chat bubble.
export function spaceIconId(space) {
  return space?.linkIcon && space.linkIcon !== 'link' ? space.linkIcon : templateHomeIcon || 'folder';
}

// The header icon for a space (classes); with no space, the same fallback.
export function spaceCrumbIcon(space) {
  return iconClasses(spaceIconId(space));
}

// The anchor's segments after the name. Only the space page sets them (updateCrumb() in space.js: "› <space>",
// and an aside's "› <space> › <Aside word>: <names>"): the top bar holds places, not a breadcrumb (plan-two-zone-nav.md,
// decision 10). Every other page names itself in its heading (renderPageBar() below).
export function setTopbarLocation(html) {
  const crumb = byId('topbar-crumb');
  if (crumb) crumb.innerHTML = html ? `<span class="crumb-sep">&rsaquo;</span>${html}` : '';
}

// --- the page's heading: the row under the top bar on Manage, Profile and the configuration pages (GitHub #2191) ----------
// The top bar is the same on every page and holds nothing of the page's; the page's own title is this row, on the page itself,
// at every width: a `.page-bar` after the header, attached to the registry as the secondary bar (its two zones and its fold). The
// left zone holds, in order: a Manage link (`manage`, the section of Manage the page belongs to; owners and the admin only), the
// page's name (`name`, its h1) and what the page registers (Manage's Template pages, rowTabs() in page-tabs.js). The right zone holds
// Back over a space (wireOverlayBack()). With nothing to show it is not drawn (style.css). Returns { el, setName(name) }; a second
// call on the same page only renames.
let pageBar = null;
export function renderPageBar({ name, manage = '' } = {}) {
  if (pageBar) {
    if (name !== undefined) pageBar.setName(name);
    return pageBar;
  }
  const header = document.querySelector('.topbar');
  if (!header) return null;
  const doc = header.ownerDocument;
  const el = doc.createElement('div');
  el.className = 'page-bar';
  el.id = 'page-bar';
  el.innerHTML = '<div class="nav-left"></div><div class="nav-right"></div>';
  header.after(el);
  nav.attach('secondary', el);
  const title = doc.createElement('h1');
  title.className = 'page-bar-name sdk-dash-head-name'; // the page title's type, as a project's Dashboard has it
  title.id = 'page-bar-name';
  nav.register({ id: 'page-bar-name', bar: 'secondary', zone: 'left', group: 'page', groupOrder: 2, order: 1, fold: false, element: title, visible: () => Boolean(title.textContent) });
  if (manage) {
    nav.register({ id: 'page-bar-manage', bar: 'secondary', zone: 'left', group: 'page-manage', groupOrder: 1, order: 1, fold: false, labelled: true, icon: 'gear', label: 'Manage', href: keepingQuery(manage), visible: () => seesUpdates(account?.role) });
    paintManageBadge();
  }
  pageBar = {
    el,
    setName(next) {
      title.textContent = String(next || '');
      nav.draw('secondary');
    },
  };
  pageBar.setName(name);
  // Wider than a phone the heading stays under the top bar as the page scrolls (style.css), so Back is always in view, and a settings
  // place's side list stays under both (--place-top, system.css): their heights, as they change. On a phone it scrolls with the page.
  const measure = () => {
    const bar = header.offsetHeight;
    el.style.setProperty('--page-bar-top', `${bar}px`);
    doc.documentElement.style.setProperty('--place-top', `${bar + (onPhone() ? 0 : el.offsetHeight)}px`);
  };
  if ('ResizeObserver' in window) {
    const watch = new ResizeObserver(measure);
    watch.observe(header);
    watch.observe(el);
  }
  return pageBar;
}

// Chrome/Edge's "Install as an app" prompt -- a chromeless window (Settings
// > Install, or here) with none of a browser tab's own address bar or tab
// strip. Shared so any page can offer it, not just the call page. It is an
// entry in the account menu (accountMenuItems(), and the phone menu's
// account-install), shown only while installPromptEvent is set; the phone
// entry's `visible` reads it, so the bar is redrawn when it changes.
//
// Guests get no install at all (Thomas, 2026-10-01): not on a guest link's page
// (isGuestPage()), and not for an account whose role is guest (loadMe() bars it
// once /api/me answers). The browser's prompt is still held back (no mini-infobar
// of its own), the event is not kept, and the page drops its manifest link so
// the browser has no app to offer.
let installPromptEvent = null;
let installBarred = false;
function barInstall() {
  installBarred = true;
  installPromptEvent = null;
  document.querySelectorAll('link[rel="manifest"]').forEach((link) => link.remove());
  nav.draw('primary');
}
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  if (installBarred) return;
  installPromptEvent = event;
  nav.draw('primary');
});
if (isGuestPage()) barInstall();
function wireInstall() {
  nav.draw('primary');
}
const installOffered = () => Boolean(installPromptEvent) && !installBarred;
// Answers whether the person said yes to the browser.
async function installFromPrompt() {
  if (!installPromptEvent || installBarred) return false;
  installPromptEvent.prompt();
  const choice = await installPromptEvent.userChoice.catch(() => null);
  installPromptEvent = null;
  nav.draw('primary');
  return choice?.outcome === 'accepted';
}
export { openPage, viewProfile, installOffered, installFromPrompt }; // Get started's rows (get-started.js) open the same way

// A page opened with the server's access key instead of a sign-in (a module's keyed page, /view/<key>?s=...):
// every call the page makes carries the key, so nothing here needs a session.
let accessKey = '';
export function setAccessKey(key) {
  accessKey = String(key || '');
}
export function accessKeyHeaders() {
  return accessKey ? { 'x-stream-key': accessKey } : {};
}

export async function api(method, url, body, contentType, signal) {
  const headers = accessKeyHeaders();
  let payload = body;
  if (body !== undefined && !(body instanceof Blob)) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  } else if (body instanceof Blob) {
    headers['content-type'] = contentType || body.type;
  }
  const res = await fetch(url, { method, headers, body: payload, signal });
  let data = {};
  try {
    data = await res.json();
  } catch (err) {
    data = {};
  }
  if (!res.ok) {
    // An account that has not agreed to the current texts: the agreement page, then back here (the gate's answer).
    if (res.status === 403 && data.agreementRequired === true && location.pathname !== '/agree') {
      location.href = `/agree?next=${encodeURIComponent(sameSiteNext(`${location.pathname}${location.search}${location.hash}`))}`;
    }
    // An account that has to say when it was born: that step, then back here.
    if (res.status === 403 && data.bornRequired === true && location.pathname !== '/birth-date') {
      location.href = `/birth-date?next=${encodeURIComponent(sameSiteNext(`${location.pathname}${location.search}${location.hash}`))}`;
    }
    const ref = validRef(data.ref);
    const err = new Error(withRef(data.error || `HTTP ${res.status}`, ref));
    if (ref) err.ref = ref; // the server's reference for this failure; the message already ends with it
    err.status = res.status;
    if (data.noAccount === true) err.noAccount = true; // refused for their age (birth-date.js)
    if (data.offline === true) err.offline = true; // the person called can't be reached (POST /api/asides/invite)
    err.serverSaid = typeof data.error === 'string' && data.error !== ''; // the server's own sentence, not "HTTP 500"
    if (res.status === 429) err.retryAfter = Number(res.headers.get('Retry-After')) || 0; // seconds the server asks to wait
    err.current = data.current; // set on a 409 from the module data store
    if (Array.isArray(data.unread)) err.unread = data.unread.filter((u) => typeof u === 'string').slice(0, 20); // what a read could not understand (host.ai.extract's 422)
    if (Array.isArray(data.problems)) err.problems = data.problems; // every problem with a template, not only the first
    if (Array.isArray(data.parts)) err.parts = data.parts; // beside it: the template field each problem is about, or null
    throw err;
  }
  return data;
}

// Back, in the page's heading, on a page shown within the space page (Profile, Manage or a module's page over a space, or a page a
// link led on to in the Calendar's or Map's frame): it closes the page through the parent window (same origin, a direct call), and
// the call underneath kept running. It says where it goes: the space's name, handed over in the address (space.js, overlayParams).
export function wireOverlayBack() {
  if (!withinSpacePage()) return;
  const el = renderPageBar()?.el;
  if (!el) return;
  const back = el.ownerDocument.createElement('button');
  back.type = 'button';
  back.id = 'page-bar-back';
  back.className = 'btn btn-small';
  const spaceName = new URLSearchParams(location.search).get('spaceName');
  back.textContent = spaceName ? `← Back to ${spaceName}` : '← Back';
  back.addEventListener('click', () => {
    try {
      window.parent.closeProfileOverlay?.();
    } catch (err) {
      // not actually framed by our own page for some reason; nothing to do
    }
  });
  // Away on a call the space page's top bar has the way back (space.js, paintAway): this one shows only without it.
  const spaceHasIt = () => { try { return Boolean(window.parent.callAwayShown?.()); } catch { return false; } };
  nav.register({ id: 'page-bar-back', bar: 'secondary', zone: 'right', group: 'page', order: 1, fold: false, element: back, visible: () => !spaceHasIt() });
  el.ownerDocument.addEventListener('app:call-away', () => nav.draw('secondary'));
}

// A password field is masked; a Show/Hide button beside it (the access key's pattern on the Manage page) reveals it:
// <button class="btn btn-small" type="button" data-reveal="the-input-id">Show</button>. A form reset masks it again.
function setRevealed(button, shown) {
  const field = document.getElementById(button.dataset.reveal);
  if (!field) return;
  field.type = shown ? 'text' : 'password';
  button.textContent = shown ? 'Hide' : 'Show';
  button.setAttribute('aria-pressed', String(shown));
}
// Masks a field again (after a save that empties it, say), its button back to Show.
export function maskPassword(id) {
  document.querySelectorAll(`button[data-reveal="${id}"]`).forEach((button) => setRevealed(button, false));
}
document.addEventListener('click', (event) => {
  const button = event.target.closest?.('button[data-reveal]');
  if (!button) return;
  event.preventDefault();
  setRevealed(button, document.getElementById(button.dataset.reveal)?.type === 'password');
});
document.addEventListener('reset', (event) => {
  event.target.querySelectorAll?.('button[data-reveal]').forEach((button) => setRevealed(button, false));
}, true);

export function initialsOf(name) {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean);
  const text = words.length > 1 ? words[0][0] + words[words.length - 1][0] : (words[0] || '?').slice(0, 2);
  return text.toUpperCase();
}
