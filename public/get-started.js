// Get started (GitHub #2270): the card at the top of Today that lists what a person, and an owner, still has to set up. The server
// says which rows there are and which are done (server/get-started.js, `getStarted` in GET /api/today); this file has their words,
// draws them with the shared pieces (the panel, the steps bar, the joined list, the row, the soft icon) and does what a press asks.
// today.js puts the markup first in Today and draws again when `redraw` is called.
//
//   takeGetStarted(view)   the read's answer (null: no list for this person)
//   getStartedShown()      whether the card is drawn now (Today's own quiet lines wait while it is)
//   getStartedHtml()       the card, its head alone ("All set") once everything is done, or ''
//   drawGetStarted(put)    runs `put`, which puts that markup in the page, then adds the picture and plays what was done since
//   openGetStarted()       from the account menu (brand.js): shows the card again, hidden or all done
//   onGetStarted(event)    a click in Today; true when it was the card's
//
// One Start button, on the first open row; the other open rows say where they go with a chevron. Optional rows have Skip. A done or
// skipped row folds to one line; a skipped one still opens and has Undo, which makes it open again; a done row stays done. Hide says
// where the list went, the account menu.
//
// The picture (GitHub #2298) is the one the environment's template names (`scene`) with the environment's icon on its sign, one piece a
// step (get-started-scenes.js, loaded when the card is first drawn).
//
// Motion: a step is mostly done on another page, so the row states last drawn are kept in this browser (SEEN) and what changed since plays
// when the card is next on screen. The new state is on the page before anything moves, so nothing waits; reduced motion only fades it in.
import { api, escapeHtml, iconClasses, myKey, word, showNote, openPage, viewProfile, installOffered, installFromPrompt, setGetStartedLeft, pickThemeMode, openDestination } from '/brand.js';
import { confirmDialog } from '/confirm.js';
import { installHint, isInstalled } from '/install-hint.js';
import { celebrate, motion, stillMotion } from '/celebrate.js';

const ROWS = {
  look: { icon: 'palette', tint: 'orange', title: () => 'Name it and choose its look', sub: () => 'Name, icon and colours', href: '/admin#basics' },
  welcome: { icon: 'message', tint: 'pink', title: () => 'Write a welcome note', sub: () => 'Shown once, at first sign-in', href: '/admin#basics' },
  space: { icon: 'door-open', tint: 'teal', title: () => `Make your first ${word('space')}`, sub: () => `${word('space', { a: true, cap: true })} is where one group works together` },
  people: { icon: 'user-group', tint: 'blue', title: () => 'Add people', sub: () => 'Send a link, or make accounts', href: '/admin#joining' },
  email: { icon: 'envelope', tint: 'red', title: () => 'Set up email', sub: (r) => (r.google ? 'Sign in with Google or app password' : 'Connect with an app password'), href: '/admin#email' },
  terms: { icon: 'file-signature', tint: 'blue', title: () => 'Agree to the terms', sub: () => 'Read and agree before you go on', href: '/agree' },
  devices: { icon: 'video', tint: 'pink', title: () => 'Test your camera and microphone', sub: () => 'Before your first call' },
  profile: { icon: 'user', tint: 'green', title: () => 'Set up your profile', sub: () => 'Your name and picture', href: '/profile' },
  address: { icon: 'at', tint: 'teal', title: () => 'Add your email', sub: () => 'So notices can reach you there', href: '/profile#notices' },
  notices: { icon: 'bell', tint: 'orange', title: () => 'Choose your notices', sub: () => 'What reaches you, and how', href: '/profile#notices' },
  mode: { icon: 'circle-half-stroke', tint: 'purple', title: () => 'Choose light or dark', sub: () => 'How this looks to you' },
  ai: { icon: 'robot', tint: 'gold', title: () => 'Connect your AI', sub: () => 'Let Claude or another AI help you here', href: '/profile#connections' },
  app: { icon: 'mobile-screen-button', tint: 'purple', title: () => 'Get the app', sub: () => 'Install it on your phone or computer' },
  hello: { icon: 'comment-dots', tint: 'teal', title: () => 'Say hello', sub: () => `Post your first message in ${word('space', { a: true })}` },
  around: { icon: 'compass', tint: 'blue', title: () => `Look around ${word('space', { a: true })}`, sub: () => 'Open one and try a tool' },
  friend: { icon: 'user-plus', tint: 'green', title: () => 'Add a friend', sub: () => 'So you can call each other', href: '/members' },
};
const GROUPS = [['everyone', 'For everyone here'], ['you', 'Set up'], ['join', 'Join in']];
const READY = 'You\'re ready. Get started stays in your account menu.';
const SEEN = 'get-started.seen'; // { who, rows: { <id>: <state> } }, as last drawn on this screen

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

const CHECKS = { done: 'M6 10.4l2.8 2.8L14.2 7.4', skipped: 'M6.5 10h7' };
const checkHtml = (state) => `<svg class="get-started-check" data-state="${state}" viewBox="0 0 20 20" aria-hidden="true">${CHECKS[state]
  ? `<circle class="disc" cx="10" cy="10" r="9.2"/><path class="tick" d="${CHECKS[state]}"/>` : '<circle class="ring" cx="10" cy="10" r="8.4"/>'}</svg>`;

function rowHtml(r, next) {
  const { title, sub, href, icon, tint } = ROWS[r.id];
  const name = escapeHtml(title(r));
  const open = r.state === 'open';
  // What opens the row: a link where it has a page of its own (so a new tab is the browser's own), a button where it does not. The next
  // row's is its Start button; any other row's is its title, over the whole row (.sdk-open).
  const opener = (cls, words, label = '') => (href
    ? `<a class="${cls}" href="${href}" data-gs-open="${r.id}"${label}>${words}</a>`
    : `<button class="${cls}" type="button" data-gs-open="${r.id}"${label}>${words}</button>`);
  const titled = r.state === 'done' || next ? name : opener('sdk-open', name);
  const undo = `<button class="btn btn-small btn-quiet" type="button" data-gs-undo="${r.id}" aria-label="Undo skip: ${name}">Undo</button>`;
  const meta = !open ? (r.state === 'done' ? 'Done' : `Skipped${undo}`)
    : (r.optional ? `<button class="btn btn-small btn-quiet" type="button" data-gs-skip="${r.id}" aria-label="Skip: ${name}">Skip</button>` : '')
      + (next ? opener('btn btn-small btn-primary', 'Start', ` aria-label="Start: ${name}"`) : '<i class="fa-solid fa-chevron-right fa-fw" aria-hidden="true"></i>');
  return `<li><div class="sdk-row" data-gs-row="${r.id}" data-state="${r.state}">${checkHtml(r.state)}`
    + `<span class="sdk-card-icon sdk-card-icon-soft" data-tint="${tint}" aria-hidden="true"><i class="fa-solid fa-${icon}"></i></span>`
    + `<span class="sdk-row-main"><span class="sdk-row-title">${titled}</span>${open ? `<span class="sdk-row-sub">${escapeHtml(sub(r))}</span>` : ''}</span>`
    + `<span class="sdk-row-meta">${meta}</span></div></li>`;
}

const settled = (rows) => rows.filter((r) => r.state !== 'open').length;
const groupsNow = () => GROUPS.map(([id, words]) => ({ id, words, rows: view.rows.filter((r) => r.group === id) })).filter((g) => g.rows.length);

function stepsHtml() {
  const done = settled(view.rows);
  const of = view.rows.length;
  return `<div class="sdk-progress sdk-progress-steps" role="progressbar" aria-label="Get started" aria-valuemin="0" aria-valuemax="${of}" aria-valuenow="${done}" aria-valuetext="${done} of ${of} done">`
    + `${view.rows.map((r, i) => `<span class="sdk-progress-step" data-gs-step="${r.id}" data-state="${r.state}"${i && r.group !== view.rows[i - 1].group ? ' data-break' : ''}>${r.state === 'open' ? '' : '<span class="sdk-progress-fill"></span>'}</span>`).join('')}</div>`;
}

// The head: the words and the steps bar beside the picture, whose svg drawScene puts in.
const topHtml = (title, words) => '<div class="get-started-top"><div class="get-started-words">'
  + `<h3 class="get-started-title" id="get-started-title" tabindex="-1">${title}</h3><p class="get-started-count">${words}</p>${stepsHtml()}</div>`
  + `<div class="get-started-scene" data-scene="${escapeHtml(view.scene || '')}" data-icon="${escapeHtml(view.icon || '')}"></div></div>`;

export function getStartedHtml() {
  if (!view) return '';
  if (!getStartedShown()) {
    if (view.hidden || view.left > 0) return '';
    return `<section class="sdk-panel get-started" id="get-started-done" aria-labelledby="get-started-title">${topHtml('All set', READY)}`
      + '<button class="sdk-icon-btn btn-quiet btn-small get-started-close" type="button" id="get-started-close" aria-label="Close"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></section>';
  }
  const next = view.rows.find((r) => r.state === 'open');
  // --gs-rows: how many rows each of the two columns has (style.css).
  const list = (rows) => `<ul class="sdk-list" data-joined style="--gs-rows: ${Math.ceil(rows.length / 2)}">${rows.map((r) => rowHtml(r, r === next)).join('')}</ul>`;
  const groups = groupsNow();
  const groupHtml = ({ id, words, rows }) => {
    const full = settled(rows) === rows.length;
    return `<div class="sdk-list-group" data-gs-group="${id}"><h4 class="sdk-group-head">${full ? checkHtml('done') : ''}<span>${words}</span><span class="sdk-group-count">${full ? 'All done' : `${settled(rows)} of ${rows.length}`}</span></h4>${list(rows)}</div>`;
  };
  const body = groups.length > 1 ? groups.map(groupHtml).join('') : list(view.rows);
  return `<section class="sdk-panel get-started" id="get-started" aria-labelledby="get-started-title">${topHtml('Get started', `<b>${settled(view.rows)} of ${view.rows.length}</b> done`)}`
    + `<button class="btn btn-small btn-quiet get-started-close" type="button" id="get-started-hide">Hide</button><div class="get-started-body">${body}</div></section>`;
}

// ---- the picture ----
let scenes = null; // get-started-scenes.js, once loaded
let loading = null;
const cardNow = () => $('get-started') || $('get-started-done');

// The environment's icon as the text of its font, so it is drawn inside the picture at the picture's scale; null draws the cup.
function signIcon() {
  if (!view.icon) return null;
  const probe = document.createElement('i');
  probe.className = iconClasses(view.icon);
  probe.hidden = true;
  document.body.append(probe);
  const { content } = getComputedStyle(probe, '::before');
  const { fontFamily, fontWeight } = getComputedStyle(probe);
  probe.remove();
  const glyph = /^"([^"]+)"/.exec(content); // it may go on: the words a screen reader says (/ "")
  return glyph ? { glyph: escapeHtml(glyph[1]), family: escapeHtml(fontFamily.replaceAll('"', "'")), weight: escapeHtml(fontWeight) } : null;
}
function drawScene(card) {
  const box = card.querySelector('.get-started-scene');
  if (box.firstChild) return;
  if (scenes) {
    box.innerHTML = scenes.sceneHtml(view.scene, { rows: view.rows, done: view.left === 0, icon: signIcon() });
    popPieces(card);
    return;
  }
  loading ||= import('/get-started-scenes.js').then((m) => { scenes = m; }, () => { loading = null; }); // the card works without it; tried again on the next draw
  loading.then(() => { const now = cardNow(); if (scenes && now) drawScene(now); });
}
// The row under the pointer, or with the focus in it, darkens its outline in the picture.
function hint(event) {
  const id = event.type === 'pointerleave' || event.type === 'focusout' ? '' : event.target.closest('[data-gs-row]')?.dataset.gsRow;
  for (const piece of event.currentTarget.querySelectorAll('.sdk-art-piece')) piece.toggleAttribute('data-hint', piece.dataset.piece === id);
}

// ---- drawing and motion ----
let drawn = { el: null, html: '' };
let popping = null; // the steps whose piece of the picture is still to arrive, while its file loads

export function drawGetStarted(put) {
  const old = cardNow();
  const was = old ? { height: old.offsetHeight, rows: new Map([...old.querySelectorAll('[data-gs-row]')].map((e) => [e.dataset.gsRow, e.parentElement.offsetHeight])) } : null;
  const held = old && old.contains(document.activeElement) ? document.activeElement : null;
  put();
  const card = cardNow();
  const html = card ? getStartedHtml() : '';
  if (card && drawn.el === old && old && drawn.html === html) {
    // Nothing here changed: the same card goes back, so a read that comes while something moves does not cut it short.
    card.replaceWith(old);
    held?.focus({ preventScroll: true });
    play(old, null);
    drawScene(old);
    return;
  }
  drawn = { el: card, html };
  if (!card) return;
  for (const name of ['pointerover', 'pointerleave', 'focusin', 'focusout']) card.addEventListener(name, hint);
  play(card, was);
  drawScene(card);
}

const go = (el, frames, ms, { delay = 0, ease = '--ease-out' } = {}) => el?.animate(frames, { duration: ms, delay, easing: motion(ease), fill: 'backwards' });
const fade = (el) => go(el, [{ opacity: 0 }, { opacity: 1 }], motion('--motion-fast'));
const tick = (check, delay = 0) => {
  if (!check) return;
  go(check.querySelector('.disc'), [{ transform: 'scale(0.3)' }, { transform: 'scale(1)' }], 300, { delay, ease: '--ease-pop' });
  go(check.querySelector('.tick'), [{ strokeDashoffset: 14 }, { strokeDashoffset: 0 }], motion('--motion-base'), { delay: delay + 110 });
};
function popPieces(card) {
  const ids = popping;
  popping = null;
  if (!ids) return;
  for (const piece of card.querySelectorAll('.sdk-art-piece[data-on="yes"]')) {
    if (!ids.includes(piece.dataset.piece)) continue;
    if (stillMotion()) fade(piece);
    else go(piece, [{ transform: 'translateY(5px) scale(0.8)', opacity: 0.3 }, { transform: 'none', opacity: 1 }], motion('--motion-slow'), { delay: 120, ease: '--ease-pop' });
  }
  const flags = card.querySelector('[data-bunting]');
  if (flags && stillMotion()) fade(flags);
  else if (flags) go(flags, [{ transform: 'translateY(-26px)', opacity: 0 }, { transform: 'none', opacity: 1 }], motion('--motion-slow'), { delay: 160, ease: '--ease-pop' });
}

// What was settled since the card was last on this screen, in this browser; then that is what it was. null the first time, for someone
// else's list, and while the card cannot be seen (another tab, a page open over Home): it is then left for when it can.
function settledSince(card) {
  const over = $('page-overlay-frame');
  if (document.hidden || (over && !over.hidden) || !card.getClientRects().length) return null;
  const who = myKey();
  if (!who) return null;
  let last = null;
  try { last = JSON.parse(localStorage.getItem(SEEN)); } catch { /* nothing kept */ }
  const rows = Object.fromEntries(view.rows.map((r) => [r.id, r.state]));
  try { localStorage.setItem(SEEN, JSON.stringify({ who, rows })); } catch { return null; /* no storage: never twice, so never */ }
  if (!last || last.who !== who || !last.rows) return null;
  return view.rows.filter((r) => r.state !== 'open' && last.rows[r.id] === 'open');
}

// `was`: the heights before this draw, null when the card was not there or has not changed.
function play(card, was) {
  const changed = settledSince(card);
  if (!changed?.length) return;
  const all = view.left === 0;
  const whole = groupsNow().filter((g) => settled(g.rows) === g.rows.length && g.rows.some((r) => changed.includes(r)));
  const many = groupsNow().length > 1;
  const said = $('today-said');
  if (said) said.textContent = all ? `All set. ${READY}` : `${changed.map((r) => `${ROWS[r.id].title(r)}: ${r.state}.`).join(' ')} ${many ? whole.map((g) => `${g.words}: all done. `).join('') : ''}${settled(view.rows)} of ${view.rows.length} done.`;
  const part = (attr, id) => card.querySelector(`[data-gs-${attr}="${id}"]`);
  popping = changed.filter((r) => r.state === 'done').map((r) => r.id);
  if (card.querySelector('.sdk-art')) popPieces(card); // the same card, seen only now
  if (stillMotion()) {
    for (const r of changed) { fade(part('row', r.id)); fade(part('step', r.id)?.firstElementChild); }
    return;
  }
  changed.forEach((r, i) => {
    const delay = i * motion('--motion-fast');
    go(part('step', r.id)?.firstElementChild, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], 320, { delay: 80 + delay });
    const row = part('row', r.id);
    if (!row || r.state !== 'done') return;
    tick(row.querySelector('.get-started-check'), delay);
    go(row, [{ backgroundColor: 'color-mix(in srgb, var(--status-ok-fill) 26%, var(--surface-card))' }, { backgroundColor: 'var(--surface-card)' }], 560, { delay });
  });
  if (all) { finale(card, was); return; }
  for (const row of was ? card.querySelectorAll('[data-gs-row]') : []) {
    const from = was.rows.get(row.dataset.gsRow);
    const li = row.parentElement;
    if (from && from !== li.offsetHeight) go(li, [{ height: `${from}px` }, { height: `${li.offsetHeight}px` }], 240, { delay: 60 });
  }
  go(card.querySelector('.btn-primary'), [{ opacity: 0, transform: 'scale(0.9)' }, { opacity: 1, transform: 'none' }], motion('--motion-base'), { delay: 260 }); // Start, on its next row
  if (!many || !whole.length) return;
  for (const g of whole) tick(part('group', g.id)?.querySelector('.sdk-group-head .get-started-check'), 220);
  setTimeout(() => {
    const at = part('group', whole[0].id)?.querySelector('.sdk-group-head .get-started-check')?.getBoundingClientRect();
    if (at?.width) celebrate(at.left + at.width / 2, at.top + at.height / 2);
  }, 240);
}
function finale(card, was) {
  if (was && was.height !== card.offsetHeight) go(card, [{ height: `${was.height}px` }, { height: `${card.offsetHeight}px` }], motion('--motion-slow'));
  go($('get-started-title'), [{ transform: 'translateY(8px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 260, { delay: 120 });
  go(card.querySelector('.get-started-count'), [{ opacity: 0 }, { opacity: 1 }], 260, { delay: 200 });
  setTimeout(() => {
    const at = card.querySelector('.get-started-scene').getBoundingClientRect();
    if (at.width) celebrate(at.left + at.width / 2, at.top + 50, { pieces: 34, ms: 1200, spread: 120, fall: 110, rise: true });
  }, 200);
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

// The camera and microphone, tried here, outside any call (device-check.js).
async function tryDevices() {
  try {
    const { checkDevices } = await import('/device-check.js');
    if (await checkDevices()) await save({ devices: true });
  } catch (err) {
    showNote(err.message, '', 'danger');
  }
}
// Light, dark or the default, kept on the account (theme-mode.js); the list is read again once it is.
async function chooseMode() {
  const pick = (id, mode) => ({ id, even: true, label: { light: 'Light', dark: 'Dark', default: 'Default' }[id], run: async () => { if (!await pickThemeMode(mode)) throw new Error('That was not saved. Try again.'); } });
  const chosen = await confirmDialog({
    title: 'Choose light or dark',
    message: 'Default is what everyone here starts with. The sun and moon at the top changes it any time.',
    choices: [pick('light', 'light'), pick('dark', 'dark'), pick('default', null)],
  });
  if (!chosen) return;
  takeGetStarted((await api('GET', '/api/today')).getStarted);
  redraw();
}

// A space, entered (`action`: 'chat' for its chat in front): the space page takes it; from anywhere else it is the page itself.
function enterSpace(id, action) {
  document.dispatchEvent(new CustomEvent('app:enter-space', { detail: { id, action }, cancelable: true }));
}

function openRow(id) {
  if (id === 'hello' || id === 'around') { enterSpace(view.rows.find((r) => r.id === id).space, id === 'hello' ? 'chat' : undefined); return; }
  if (id === 'friend') { openDestination(ROWS.friend.href); return; }
  if (id === 'devices') { tryDevices(); return; }
  if (id === 'mode') { chooseMode().catch((err) => showNote(err.message, '', 'danger')); return; }
  if (id === 'space') { $('home-add-space')?.click(); return; } // Home's own Add, so the new one opens as it always does
  if (id === 'app') { getApp(); return; }
  if (id === 'profile') { viewProfile(); return; }
  if (id === 'terms') { location.href = ROWS.terms.href; return; }
  openPage(ROWS[id].href, ROWS[id].href.startsWith('/profile') ? 'profile' : 'manage'); // over the space while present in one, else the page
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
  const undo = event.target.closest('[data-gs-undo]');
  if (undo) {
    const id = undo.dataset.gsUndo;
    save({ unskip: id }).then(async (ok) => {
      if (!ok) return;
      if (view.hidden) await save({ hidden: false }); // undone in the finished list, opened from the menu after it was closed
      document.querySelector(`[data-gs-skip="${id}"]`)?.focus();
    });
    return true;
  }
  const row = event.target.closest('[data-gs-row]');
  if (!row) return Boolean(event.target.closest('#get-started, #get-started-done'));
  if (row.dataset.state === 'done') return true;
  // A click meant for a new tab or window is the browser's.
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return true;
  event.preventDefault();
  openRow(row.dataset.gsRow);
  return true;
}
