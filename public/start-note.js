// What a module's area does when the module could not start (module-host.js mountModule, module.js, keyed.js, destination.js):
// one start again that nobody sees, and else one plain note with Try again and, after a second failure, Reload.
//
// The one start again: a page loaded before a module was updated still asks for the old version, and the server answers a file of
// a version that is no longer the module's with a 404 that carries the current one (the X-Module-Version header, server/index.js
// "/m/:id/:version/*path"). guardStart() takes it, starts again once with that version, and says nothing when that works.
//
// The note is the banner the design system already has (.sdk-banner, danger or info, its small action), drawn at the top of the
// module's area. It never shows an address or a status: startCause() says what to do in a sentence.
import { word } from '/words.js';

export const STALE_HEADER = 'X-Module-Version';

// The error for a file the server refused: its status, and the current version when the server named one.
export function startError(status, currentVersion) {
  const err = new Error(`start refused (${status})`);
  err.status = status;
  if (typeof currentVersion === 'string' && currentVersion) err.currentVersion = currentVersion;
  return err;
}

// What a person can do about it, from what went wrong. The server's own sentence (api() sets `serverSaid`) is plain already;
// anything else is told by its status, never by the address.
export function startCause(err) {
  if (!err) return '';
  if (err.serverSaid === true && typeof err.message === 'string') return err.message;
  const status = Number(err.status) || 0;
  if (status === 404) return 'It may have been updated or turned off.';
  if (status === 401 || status === 403) return 'You may not have access to it here.';
  if (status >= 500 || status === 429) return 'The server did not answer. Try again in a moment.';
  if (err.startScript === true || err instanceof TypeError) return 'Check your connection.';
  return '';
}

// The note's words. `name`: the module's name, else "This module" (or whatever the page is: "This page"). `cause` is the
// page's own sentence for a cause it knows (a keyed page that needs its access key); else startCause(err) tells.
export function startNoteText({ name = '', err = null, cause, again = false, what = '' } = {}) {
  const who = name || what || `This ${word('module')}`;
  const why = typeof cause === 'string' ? cause : startCause(err);
  return [`${who} could not start.`, why, again ? 'Reload the page if this keeps happening.' : ''].filter(Boolean).join(' ');
}

// Runs `start()` and keeps what a person sees honest. `show({ kind, err, again })` is told 'trying' (a Try again is under way),
// 'failed' (with the error, and `again` once it has failed twice) and 'ok'. `adopt(version)` takes the current version the server
// named and says whether it differs from the one in use; if it does, the start runs again once, quietly. `isGone()`: the area
// was closed, so nothing more is drawn.
export function guardStart({ start, show, adopt = () => false, isGone = () => false }) {
  let fails = 0;
  const run = async (manual) => {
    let healed = false;
    for (;;) {
      try {
        await start();
        if (!isGone()) show({ kind: 'ok' });
        return true;
      } catch (err) {
        if (isGone()) return false;
        if (!healed && err && err.currentVersion && adopt(err.currentVersion)) { healed = true; continue; }
        fails += 1;
        show({ kind: 'failed', err, again: fails > 1 });
        return false;
      }
    }
  };
  return {
    run: () => run(false),
    // Try again: the same start, with the version read again (a refused old version names the current one on the way).
    retry: () => { show({ kind: 'trying' }); return run(true); },
  };
}

// The place a page keeps its note: a block put after `near` (a page's own "not available" line, say), as wide as the room it
// sits in while it holds a note, and not there at all (no width, nothing drawn) while it holds none. A module's area draws into
// its own container instead.
export function noteHolder(near) {
  const holder = document.createElement('div');
  holder.dataset.startNoteHolder = '';
  holder.style.cssText = 'flex: 1 1 auto; min-width: 0; align-self: flex-start;';
  const follow = () => { holder.hidden = !holder.firstElementChild; };
  new MutationObserver(follow).observe(holder, { childList: true });
  follow();
  near.after(holder);
  return holder;
}

// Draws the note at the top of `into` (replacing the one already there); 'ok' only takes it away. A module in the page has a
// shadow root that hides what is drawn beside it, so a failed start leaves the root holding only a slot for the note.
export function drawStartNote(into, state, { name = '', what = '', cause, onTry, onReload } = {}) {
  for (const old of into.querySelectorAll(':scope > .sdk-banner[data-start-note]')) old.remove();
  if (state.kind === 'ok') return null;
  if (into.shadowRoot) into.shadowRoot.replaceChildren(document.createElement('slot'));
  const failed = state.kind === 'failed';
  const banner = document.createElement('div');
  banner.className = 'sdk-banner sdk-banner-wide';
  banner.dataset.startNote = failed ? 'failed' : 'trying';
  banner.dataset.kind = failed ? 'danger' : 'info';
  banner.setAttribute('role', failed ? 'alert' : 'status');
  const icon = document.createElement('span');
  icon.className = 'sdk-banner-icon';
  icon.setAttribute('aria-hidden', 'true');
  const glyph = document.createElement('i');
  glyph.className = failed ? 'fa-solid fa-triangle-exclamation' : 'fa-solid fa-circle-info';
  icon.append(glyph);
  const text = document.createElement('span');
  text.className = 'sdk-banner-text';
  text.textContent = failed ? startNoteText({ name, what, err: state.err, cause, again: state.again }) : `${name || what || `This ${word('module')}`} is starting again...`;
  banner.append(icon, text);
  if (failed) {
    const button = (label, fn) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn-small sdk-banner-action';
      b.textContent = label;
      b.addEventListener('click', fn);
      return b;
    };
    if (onTry) banner.append(button('Try again', onTry));
    if (state.again && onReload) banner.append(button('Reload', onReload));
  }
  into.prepend(banner);
  return banner;
}
