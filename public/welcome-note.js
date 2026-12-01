// The welcome note (GitHub #870), the page's half: one short text the owner writes (Manage > Environment > Welcome note),
// shown once at a person's first sign-in and from the Welcome entry any time after.
//   loadWelcome()        GET /api/environment/welcome: { note, seen, guest, maxLength } or null when it can't be asked.
//   welcomeNow()         the last answer; `hasWelcome()` is true when there is a note this page can draw.
//   showWelcome()        the note in the SDK's one dialog (confirm.js), drawn only by hostText.markdown; "Got it" (or any
//                        way of closing it) marks it seen.
//   welcomeOnArrival()   the first-sign-in showing: loads, and shows the note once when there is one this person has not seen.
// A space's own note (the second half of this file) is shown the same way, once, on entering that space.
// A guest has nothing stored on the server (it answers guest: true and seen is always false), so a guest's mark is kept
// in sessionStorage, and the page works without it.
import { confirmDialog } from './confirm.js';

const KEY = 'welcome-seen';
let view = null;
let asked = false; // the arrival showing is once per page load
let arrival = Promise.resolve(); // that showing, for a caller that waits for it
let query = ''; // a guest link's guest has no cookie: ?guest=<token>&pass=<pass> says who is asking, as space.js does

const markedHere = () => { try { return sessionStorage.getItem(KEY) === '1'; } catch { return false; } };
const markHere = () => { try { sessionStorage.setItem(KEY, '1'); } catch { /* no storage: the page works without it */ } };

function take(v) {
  if (!v || typeof v !== 'object') return null;
  const seen = v.guest ? markedHere() : Boolean(v.seen);
  view = { note: v.note && typeof v.note.text === 'string' && v.note.text ? v.note : null, seen, guest: Boolean(v.guest), maxLength: Number(v.maxLength) || 4000 };
  return view;
}

export async function loadWelcome() {
  try {
    const res = await fetch(`/api/environment/welcome${query}`, { headers: { accept: 'application/json' }, cache: 'no-store' });
    if (!res.ok) return null;
    return take(await res.json());
  } catch {
    return null;
  }
}
export const welcomeNow = () => view;
export const hasWelcome = () => Boolean(view && view.note && window.hostText && typeof window.hostText.markdown === 'function');

async function markSeen() {
  if (!view || view.seen) return;
  view.seen = true;
  if (view.guest) { markHere(); return; }
  try { await fetch(`/api/environment/welcome/seen${query}`, { method: 'POST' }); } catch { /* it is asked again at the next sign-in */ }
}

export async function showWelcome() {
  if (!hasWelcome()) return;
  try {
    await confirmDialog({ title: 'Welcome', html: window.hostText.markdown(view.note.text), action: 'Got it', single: true });
  } catch {
    return; // the dialog could not be drawn: not marked seen
  }
  markSeen();
}

// `link`: { token, pass } for a guest who came in by a guest link; nothing for everyone else (a cookie says who they are).
// Asked once per page load; every later call answers the same promise, so a caller can wait for the note to be closed.
export function welcomeOnArrival(link = null) {
  if (asked) return arrival;
  asked = true;
  if (link && link.token) query = `?${new URLSearchParams({ guest: link.token, pass: link.pass || '' })}`;
  arrival = (async () => {
    await loadWelcome();
    if (hasWelcome() && !view.seen) await showWelcome();
  })();
  return arrival;
}

// --- a space's own welcome note (plan-entering.md, "The space's welcome note, 2026-12-01") ------------------------------
// One short text the space's owner writes in Set up (Details > Welcome note), shown once, the first time a person enters
// that space, in the same dialog as the environment's note and never over it: the environment's note (asked first, here)
// is closed before this one opens.
//   spaceWelcomeOnEnter(space, { link, stillIn })   called by space.js each time a space is entered. `space`: { id, name };
//                        `stillIn()`: whether the person is still in that space (they may have left while a note was open).
//   previewSpaceWelcome(name, text)   Set up's Preview: the same dialog, marking nothing.
// GET /api/spaces/:id/welcome answers { note, seen, guest, maxLength }; closing the dialog posts .../welcome/seen. A guest's
// mark is kept in sessionStorage per space, as the environment's is.
const spaceKey = (id) => `${KEY}-space-${id}`;
const spaceTitle = (name) => (name ? `Welcome to ${name}` : 'Welcome');
let spaceShowing = Promise.resolve(); // one dialog at a time: a second space entered meanwhile waits its turn

function drawSpaceNote(name, text) {
  return confirmDialog({ title: spaceTitle(name), html: window.hostText.markdown(text), action: 'Got it', single: true });
}

export function spaceWelcomeOnEnter(space, { link = null, stillIn = () => true } = {}) {
  if (!space || !space.id) return spaceShowing;
  const id = String(space.id);
  spaceShowing = spaceShowing.then(async () => {
    try { await welcomeOnArrival(link); } catch { /* the environment's note is its own; this one is still asked */ }
    if (!stillIn() || !window.hostText || typeof window.hostText.markdown !== 'function') return;
    const q = link && link.token ? `?${new URLSearchParams({ guest: link.token, pass: link.pass || '' })}` : '';
    const url = `/api/spaces/${encodeURIComponent(id)}/welcome`;
    let v = null;
    try {
      const res = await fetch(`${url}${q}`, { headers: { accept: 'application/json' }, cache: 'no-store' });
      if (res.ok) v = await res.json();
    } catch { /* asked again at the next entry */ }
    const text = v && v.note && typeof v.note.text === 'string' ? v.note.text : '';
    if (!text || !stillIn()) return;
    let seenHere = false;
    try { seenHere = sessionStorage.getItem(spaceKey(id)) === '1'; } catch { /* no storage */ }
    if (v.guest ? seenHere : v.seen) return;
    try { await drawSpaceNote(space.name, text); } catch { return; } // the dialog could not be drawn: not marked seen
    if (v.guest) { try { sessionStorage.setItem(spaceKey(id), '1'); } catch { /* the page works without it */ } return; }
    try { await fetch(`${url}/seen${q}`, { method: 'POST' }); } catch { /* it is asked again at the next entry */ }
  }).catch(() => {});
  return spaceShowing;
}

export async function previewSpaceWelcome(name, text) {
  if (!text || !window.hostText || typeof window.hostText.markdown !== 'function') return;
  try { await drawSpaceNote(name, text); } catch { /* nothing to mark */ }
}
