// The one owner of history for sheets (plan-phone-experience.md, decision 6, "Back and history"). On a phone (host.screen's
// `compact` width) every sheet, menu drill-in and picker pushes one history entry when it opens, so the back gesture,
// Android's back button and the page's own Back close it; closing it by its own control goes back one entry, so the
// history never fills. Entering a space pushes one entry too, and Back from its base view goes to Home. Switching views
// never touches history. Wider than a phone nothing is pushed and Back is the browser's, as before, but for a page opened over a
// space (`wide`): Profile, Manage, Home and the places have an entry at any width, since Back there would otherwise leave the
// space page and end the call (plan-primary-nav.md, decision 2).
//
// Everything that opens a sheet opens it here: the page's own sheets (Set up, the phases sheet, the page's menu) call
// sheetHistory() directly; a module's sheets (host.ui.editor, host.ui.kindPicker, host.menu.show's drill-in) reach it
// through its host (public/module-host.js answers `sheet.open` and `sheet.close`, and tells the module `sheetback`).
// A module never touches `history` itself.
//
//   const entry = sheetHistory(win).open({ back })  // `back()`: Back was pressed; close the sheet as its own Close does
//   sheetHistory(win).open({ back, wide: true })      // an entry at any width, not only a phone's
//   entry.close()                                     // the sheet closed, by any way: its entry goes, if it is still there
//
// A sheet that asks first ("Discard your changes?") stays open after back(): its entry is pushed again while it asks.
// Each entry carries the ids of the sheets open at it, so Back closes exactly those that are not, whatever came between.

const KEY = 'sheets';
const ASK_WAIT_MS = 150; // how long a sheet Back closed has to close before it counts as asking
const owners = new WeakMap();

// Whether this window is a phone's: host.screen's own rule (public/sdk/host.js), read for this window.
function compact(win) {
  try {
    const screen = win.hostScreen || (typeof window !== 'undefined' ? window.hostScreen : null);
    let top = win;
    try { if (win.top && win.top.document) top = win.top; } catch { /* another origin */ }
    return Boolean(screen && screen.read(top).width === 'compact');
  } catch {
    return false;
  }
}

function createOwner(win) {
  const history = win.history;
  const page = Math.random().toString(36).slice(2, 10); // this page load's mark: an entry from an earlier load is not ours
  const open = []; // { id, back, pushed } in the order opened
  let seq = 0;
  let backs = 0; // history.back() calls of ours not yet answered by popstate
  let waiting = []; // pushes held until those answers arrive
  let backTimer = 0;
  const ours = (state) => (state && state[KEY] && state[KEY].page === page ? state[KEY].ids : null);
  const shown = () => ours(history.state) || [];
  // An entry from an earlier load of this page (a reload) is no longer ours: the address stays, the mark goes.
  if (history.state && history.state[KEY]) {
    const { [KEY]: gone, ...rest } = history.state;
    try { history.replaceState(Object.keys(rest).length ? rest : null, ''); } catch { /* left as it is */ }
  }
  const push = (entry) => {
    if (!open.includes(entry)) return;
    const ids = [...shown().filter((id) => open.some((e) => e.id === id && e.pushed)), entry.id];
    history.pushState({ ...(history.state || {}), [KEY]: { page, ids } }, '');
    entry.pushed = true;
  };
  const goBack = () => {
    backs += 1;
    win.clearTimeout(backTimer);
    backTimer = win.setTimeout(() => { backs = 0; flush(); }, 1000); // a back the browser never answered
    history.back();
  };
  const flush = () => {
    if (backs > 0) return;
    const held = waiting;
    waiting = [];
    for (const entry of held) push(entry);
  };
  win.addEventListener('popstate', () => {
    if (backs > 0) backs -= 1;
    const at = ours(history.state) || [];
    // Every sheet whose entry is not in the one shown now closes, the top first.
    for (let i = open.length - 1; i >= 0; i -= 1) {
      const entry = open[i];
      if (!entry || !entry.pushed || at.includes(entry.id)) continue;
      entry.pushed = false;
      try { entry.back(); } catch (err) { console.error(err); }
      // Still open a moment later: it asks first, so its entry goes back while it asks. The moment is waited for because a
      // sheet may close a little after back() (a <dialog>'s close event is a task later; a module's answer is a message).
      if (open.includes(entry)) win.setTimeout(() => again(entry), ASK_WAIT_MS);
    }
    flush();
  });
  const again = (entry) => {
    if (!open.includes(entry) || entry.pushed || waiting.includes(entry)) return;
    if (backs > 0) waiting.push(entry); else push(entry);
  };
  return {
    open({ back, wide = false } = {}) {
      const entry = { id: ++seq, back: typeof back === 'function' ? back : () => {}, pushed: false };
      open.push(entry);
      if (wide || compact(win)) {
        if (backs > 0) waiting.push(entry); else push(entry);
      }
      return {
        close() {
          const at = open.indexOf(entry);
          if (at === -1) return;
          open.splice(at, 1);
          waiting = waiting.filter((e) => e !== entry);
          if (!entry.pushed) return;
          entry.pushed = false;
          const ids = shown();
          if (ids[ids.length - 1] === entry.id) goBack(); // its entry is the one shown: back one
          // Under another sheet's entry: left in place; Back passes over it with nothing to close.
        },
        get open() { return open.includes(entry); },
      };
    },
    // For the checks: the sheets open, and those with an entry.
    get depth() { return open.length; },
    get pushed() { return open.filter((e) => e.pushed).length; },
  };
}

// The owner for `win` (the window the sheet is drawn in: a popped-out window has its own history).
export function sheetHistory(win = window) {
  let owner = owners.get(win);
  if (!owner) { owner = createOwner(win); owners.set(win, owner); }
  return owner;
}
