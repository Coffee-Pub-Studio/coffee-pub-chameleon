// Get started (GitHub #2270): the card at the top of Today that lists what a person, and an owner, still has to set up. The server
// says which rows there are and which are done (server/get-started.js, `getStarted` in GET /api/today); this file has their words,
// draws them with the shared pieces (the panel, the joined list, the row, the lead banner) and does what a press asks. today.js puts the
// markup first in Today and draws again when `redraw` is called.
//
//   takeGetStarted(view)   the read's answer (null: no list for this person)
//   getStartedShown()      whether the card is drawn now (Today's own quiet lines wait while it is)
//   getStartedHtml()       the card, the one "All set" line once everything is done, or ''
//   openGetStarted()       from the account menu (brand.js): shows the card again, hidden or all done
//   onGetStarted(event)    a click in Today; true when it was the card's
//
// One Start button, on the first open row; the other open rows say where they go with a chevron. Optional rows have Skip. A done or
// skipped row folds to one line; a skipped one still opens. Hide says where the list went, the account menu.
import { api, escapeHtml, word, showNote, openPage, viewProfile, installOffered, installFromPrompt, setGetStartedLeft } from '/brand.js';
import { confirmDialog } from '/confirm.js';
import { installHint, isInstalled } from '/install-hint.js';

const ROWS = {
  look: { title: () => 'Name it and choose its look', sub: () => 'Name, icon and colours', href: '/admin#basics' },
  welcome: { title: () => 'Write a welcome note', sub: () => 'Shown once, at first sign-in', href: '/admin#basics' },
  space: { title: () => `Make your first ${word('space')}`, sub: () => `${word('space', { a: true, cap: true })} is where one group works together` },
  people: { title: () => 'Add people', sub: () => 'Send a link, or make accounts', href: '/admin#joining' },
  email: { title: () => 'Set up email', sub: (r) => (r.google ? 'Sign in with Google or app password' : 'Connect with an app password'), href: '/admin#email' },
  terms: { title: () => 'Agree to the terms', sub: () => 'Read and agree before you go on', href: '/agree' },
  profile: { title: () => 'Set up your profile', sub: () => 'Your name and picture', href: '/profile' },
  ai: { title: () => 'Connect your AI', sub: () => 'Let Claude or another AI help you here', href: '/profile#connections' },
  app: { title: (r) => (r.notices ? 'Get the app and choose your notices' : 'Get the app'), sub: () => 'Install it on your phone or computer' },
};
const NOTICES = '/profile#notices';
const GROUPS = [['everyone', 'For everyone here'], ['you', 'You']];

let view = null;
let opened = false; // asked for from the account menu with nothing left: the finished list, drawn until it is hidden
let asked = false; // asked for before Today's first read
let redraw = () => {};
const $ = (id) => document.getElementById(id);

export function wireGetStarted(draw) { redraw = draw; }
export function takeGetStarted(next) {
  view = next && Array.isArray(next.rows) && next.rows.length ? { ...next, rows: next.rows.filter((r) => r && ROWS[r.id]) } : null;
  setGetStartedLeft(view ? view.left : null);
  if (asked && view) { asked = false; setTimeout(openGetStarted, 0); }
  // Only this browser knows it is the installed app: said once, and kept on the account.
  if (isInstalled() && view && view.rows.some((r) => r.id === 'app' && r.state !== 'done')) save({ app: true }, { quiet: true });
}
export const getStartedShown = () => Boolean(view && (opened || (!view.hidden && view.left > 0)));

async function save(body, { quiet = false } = {}) {
  try {
    takeGetStarted((await api('PATCH', '/api/me/get-started', body)).getStarted);
    redraw();
    return true;
  } catch (err) {
    if (!quiet) showNote(err.message, '', 'danger');
    return false;
  }
}

function rowHtml(r, next) {
  const { title, sub, href } = ROWS[r.id];
  const name = escapeHtml(title(r));
  const open = r.state === 'open';
  const icon = r.state === 'done' ? 'fa-solid fa-circle-check' : open ? 'fa-regular fa-circle' : 'fa-solid fa-circle-minus';
  // What opens the row: a link where it has a page of its own (so a new tab is the browser's own), a button where it does not. The next
  // row's is its Start button; any other row's is its title, over the whole row (.sdk-open).
  const opener = (cls, words, label = '') => (href
    ? `<a class="${cls}" href="${href}" data-gs-open="${r.id}"${label}>${words}</a>`
    : `<button class="${cls}" type="button" data-gs-open="${r.id}"${label}>${words}</button>`);
  const titled = r.state === 'done' || next ? name : opener('sdk-open', name);
  // While mail is set up (the read's `notices`): the way to Profile > Notices, whatever the row's state.
  const notices = r.notices ? `<a class="btn btn-small btn-quiet" href="${NOTICES}" data-gs-notices aria-label="Notices: ${name}">Notices</a>` : '';
  const meta = !open ? `${r.state === 'done' ? 'Done' : 'Skipped'}${notices}`
    : notices + (r.optional ? `<button class="btn btn-small btn-quiet" type="button" data-gs-skip="${r.id}" aria-label="Skip: ${name}">Skip</button>` : '')
      + (next ? opener('btn btn-small btn-primary', 'Start', ` aria-label="Start: ${name}"`) : '<i class="fa-solid fa-chevron-right" aria-hidden="true"></i>');
  return `<li><div class="sdk-row" data-gs-row="${r.id}" data-state="${r.state}"><i class="${icon} fa-fw" aria-hidden="true"></i>`
    + `<span class="sdk-row-main"><span class="sdk-row-title">${titled}</span>${open ? `<span class="sdk-row-sub">${escapeHtml(sub(r))}</span>` : ''}</span>`
    + `<span class="sdk-row-meta">${meta}</span></div></li>`;
}

export function getStartedHtml() {
  if (!view) return '';
  if (!getStartedShown()) {
    if (view.hidden || view.left > 0) return '';
    return '<div class="sdk-banner sdk-banner-lead" id="get-started-done" data-kind="ok"><span class="sdk-banner-icon" aria-hidden="true"><i class="fa-solid fa-circle-check"></i></span>'
      + '<div class="sdk-banner-text today-next-main"><span class="today-next-kicker">All set</span><span>You\'re ready. Get started stays in your account menu.</span></div>'
      + '<button class="sdk-icon-btn btn-quiet btn-small sdk-banner-close" type="button" id="get-started-close" aria-label="Close"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></div>';
  }
  const next = view.rows.find((r) => r.state === 'open');
  const list = (rows) => `<ul class="sdk-list" data-joined>${rows.map((r) => rowHtml(r, r === next)).join('')}</ul>`;
  const groups = GROUPS.map(([id, words]) => [words, view.rows.filter((r) => r.group === id)]).filter(([, rows]) => rows.length);
  const body = groups.length > 1
    ? `<div class="get-started-groups">${groups.map(([words, rows]) => `<div class="sdk-list-group"><h4 class="sdk-group-head">${words}</h4>${list(rows)}</div>`).join('')}</div>`
    : list(view.rows);
  return '<section class="sdk-panel get-started" id="get-started" aria-labelledby="get-started-title"><div class="get-started-head">'
    + '<h3 class="sdk-card-title" id="get-started-title" tabindex="-1">Get started</h3>'
    + `<span class="sdk-row-meta">${view.rows.length - view.left} of ${view.rows.length} done</span>`
    + `<button class="btn btn-small btn-quiet" type="button" id="get-started-hide">Hide</button></div>${body}</section>`;
}

export async function openGetStarted() {
  if (!view) { asked = true; return; }
  opened = view.left === 0;
  if (view.hidden && view.left > 0) await save({ hidden: false }); else redraw();
  $('get-started')?.scrollIntoView({ block: 'nearest' });
  $('get-started-title')?.focus({ preventScroll: true });
}

async function getApp() {
  if (installOffered()) {
    if (await installFromPrompt()) await save({ app: true });
    return;
  }
  await confirmDialog({ title: 'Get the app', message: `${installHint()}\n\nThis is ticked once you open the app from there.`, action: 'Got it', single: true });
}
window.addEventListener('appinstalled', () => { if (view && view.rows.some((r) => r.id === 'app' && r.state !== 'done')) save({ app: true }, { quiet: true }); });

function openRow(id) {
  if (id === 'space') { $('home-add-space')?.click(); return; } // Home's own Add, so the new one opens as it always does
  if (id === 'app') { getApp(); return; }
  if (id === 'profile') { viewProfile(); return; }
  if (id === 'terms') { location.href = ROWS.terms.href; return; }
  openPage(ROWS[id].href, id === 'ai' ? 'profile' : 'manage'); // over the space while present in one, else the page
}

export function onGetStarted(event) {
  if (event.target.closest('#get-started-hide, #get-started-close')) {
    const hiding = Boolean(event.target.closest('#get-started-hide'));
    opened = false;
    save({ hidden: true }).then((ok) => {
      if (!ok) return;
      if (hiding) showNote('Get started is in your account menu.');
      const at = $('today-greeting'); // the card went with the focus in it
      if (at) { at.tabIndex = -1; at.focus({ preventScroll: true }); }
    });
    return true;
  }
  const skip = event.target.closest('[data-gs-skip]');
  if (skip) {
    save({ skip: skip.dataset.gsSkip }).then((ok) => { if (ok) ($('get-started-title') || $('get-started-close'))?.focus(); });
    return true;
  }
  const row = event.target.closest('[data-gs-row]');
  if (!row) return Boolean(event.target.closest('#get-started, #get-started-done'));
  const notices = Boolean(event.target.closest('[data-gs-notices]'));
  if (row.dataset.state === 'done' && !notices) return true;
  // A click meant for a new tab or window is the browser's.
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return true;
  event.preventDefault();
  if (notices) { openPage(NOTICES, 'profile'); return true; }
  openRow(row.dataset.gsRow);
  return true;
}
