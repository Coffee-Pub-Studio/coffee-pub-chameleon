// The phone's bars step aside while a module is read (GitHub #2362): on a scroll down the top row shrinks to a thin line and the tab bar,
// with the View and Add buttons over it, slides away; a small scroll up brings them all back. Only for a module that asks for the one
// top row (host.screen.oneRow, public/sdk/host.js, which watches the module's scrolling and reports it here through module-host.js,
// 'bars.scroll').
//
// The layout changes once a turn, never on each frame: going away, the module takes its full height at once and slides up from where it
// was; coming back, it slides down and takes its shorter height at the end. Both are transforms, so the module is laid out once.
// A longer area leaves less to scroll, which would read as having reached the end, bring the bars back, and go round. So the bars go
// only with more than twice their own height left to read, and come back with less than once (barsMove).
//
// The bars stay at the top and near the end of what is scrolled, while typing and while a sheet or a menu is open.
//
//   const bars = createPhoneBars({ top, area, foot, over, wanted })
//   bars.report(moduleEl, { way, y, rest })   a module's scrolling
//   bars.show({ now })                        back, sliding or at once
import { stillMotion } from '/celebrate.js';

const TURN_MS = 250;
const TOP = 24; // no bars go within this of the top
const LINE = 4; // the thin line that stays of the top row, in px
const EASE = 'cubic-bezier(0.2, 0, 0, 1)'; // system.css --ease-out

// 'away', 'shown' or null (as they are). `extra`: how much taller the module's area is without the bars.
export function barsMove({ away, extra, way, y, rest }) {
  if (away) return way === 'up' || way === 'stay' || way === 'top' || rest <= extra ? 'shown' : null;
  return way === 'down' && y > TOP && rest > 2 * extra + TOP ? 'away' : null;
}

const OPEN = 'dialog[open], .host-menu, .sdk-menu, .topbar.menu-open';
const TYPES = 'textarea, select, [contenteditable]:not([contenteditable="false"]), input:not([type="checkbox"], [type="radio"], [type="button"], [type="submit"], [type="range"], [type="file"])';

export function createPhoneBars({ top, area, foot, over, wanted }) {
  const doc = area.ownerDocument;
  const body = doc.body;
  let away = false;
  let from = null; // the module element they went away for
  let extra = 0;
  let turning = null; // { to, parts: [Animation], done }
  let held = null; // the last report heard during a turn

  // In px: `up` what goes of the top row, `bar` the tab bar's place, `slide` how far down it and the buttons over it go (their shadow too).
  function measure() {
    const end = innerHeightOf();
    const buttons = over.getBoundingClientRect();
    return {
      up: top.getBoundingClientRect().height - LINE,
      bar: end - area.getBoundingClientRect().bottom,
      slide: end - Math.min(foot.getBoundingClientRect().top, buttons.height ? buttons.top : end) + 8,
    };
  }
  const innerHeightOf = () => body.getBoundingClientRect().bottom;

  const lay = (on) => body.classList.toggle('bars-away', on);
  const slide = (el, a, b) => el.animate([{ transform: `translateY(${a}px)` }, { transform: `translateY(${b}px)` }], { duration: TURN_MS, easing: EASE, fill: 'both' });
  const fade = (el, a, b) => el.animate([{ opacity: a }, { opacity: b }], { duration: TURN_MS, easing: 'linear', fill: 'both' });

  function turn(to, parts, atEnd) {
    const mine = { to, parts };
    mine.done = () => {
      if (turning !== mine) return;
      turning = null;
      atEnd?.();
      for (const p of parts) p.cancel();
      const last = held;
      held = null;
      if (last) act(last.el, last.r);
    };
    turning = mine;
    Promise.all(parts.map((p) => p.finished)).then(mine.done, () => {}); // cancelled: put at once by show({ now })
  }

  function hide(el) {
    const m = measure();
    extra = m.up + m.bar;
    for (const [name, px] of Object.entries({ up: m.up, slide: m.slide })) body.style.setProperty(`--bars-${name}`, `${px}px`);
    away = true;
    from = el;
    if (stillMotion()) { turn('away', [top, foot].map((e) => fade(e, 1, 0)), () => lay(true)); return; }
    lay(true);
    turn('away', [slide(top, m.up, 0), slide(area, m.up, 0), slide(foot, 0, m.slide)]);
  }

  function show({ now = false } = {}) {
    if (!away && !(now && turning)) return;
    if (turning && !now) { held = { el: from, r: { way: 'stay', y: 0, rest: 0 } }; return; }
    const parts = turning?.parts || [];
    turning = null;
    held = null;
    away = false;
    for (const p of parts) p.cancel();
    const px = (name) => parseFloat(body.style.getPropertyValue(`--bars-${name}`)) || 0;
    if (now || !body.classList.contains('bars-away')) { lay(false); return; }
    if (stillMotion()) {
      lay(false);
      turn('shown', [top, foot].map((e) => fade(e, 0, 1)));
      return;
    }
    turn('shown', [slide(top, 0, px('up')), slide(area, 0, px('up')), slide(foot, px('slide'), 0)], () => lay(false));
  }

  const deep = () => { let a = doc.activeElement; while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement; return a; };
  // The keyboard moves about the bars, not a finger: a button keeps the focus after its sheet closed, which holds nothing.
  let keys = false;
  doc.addEventListener('pointerdown', () => { keys = false; }, true);
  doc.addEventListener('keydown', () => { keys = true; const a = doc.activeElement; if (away && (top.contains(a) || foot.contains(a))) show({ now: true }); }, true);
  // Typing, something open over the page, or the keyboard on a bar: the bars do not go.
  function busy() {
    const a = deep();
    if (a?.matches(TYPES) || (keys && (top.contains(a) || foot.contains(a)))) return true;
    return [...doc.querySelectorAll(OPEN)].some((e) => e.getClientRects().length);
  }

  function act(el, r) {
    if (turning) { if (held?.r.way !== 'stay') held = { el, r }; return; }
    const to = wanted(el) ? barsMove({ away, extra: away ? extra : 0, ...r }) : 'shown';
    if (to === 'shown') show();
    else if (to === 'away' && !busy()) {
      const m = measure();
      if (barsMove({ away, extra: m.up + m.bar, ...r })) hide(el);
    }
  }

  // The keyboard on a bar that is off the screen, in a field, or in a sheet that opened: the bars are back.
  doc.addEventListener('focusin', (event) => {
    if (!away) return;
    const e = event.composedPath()[0];
    if (top.contains(e) || foot.contains(e)) { body.scrollTop = 0; show({ now: true }); } else if (e.matches?.(TYPES) || e.closest?.('dialog')) show();
  });

  return {
    report: (el, r) => act(el, r),
    show,
    // What is shown changed: the bars are back at once unless the module they went for is still it.
    settle() { if (away && !(from.isConnected && from.getClientRects().length && wanted(from))) show({ now: true }); },
    get away() { return away; },
  };
}
