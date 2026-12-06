// The split of a destination's page (Calendar, Maps; destination.js): the handle between the main part and the panel sets the
// panel's width. The handle is a separator (role="separator", aria-orientation="vertical") that a mouse, a finger and the
// keyboard all move (drag-resize.js); a double click, a double tap or Enter puts the width back to the page's own.
//
// The limits are destination.css's (--dest-side-min, --dest-main-min), which also holds the panel inside them when the window
// shrinks; this file reads them and keeps the handle's aria values true. The width in use is a CSS custom property on the
// panel (--dest-side-w); with none set the panel is its default (a third of the page, 280 to 480 px).
import { dragResize } from '/drag-resize.js';

const STEP = 16; // px an arrow key moves the handle (Shift: four times that)

// `save(px)` is told the width a person ended on, and null when they reset it; `saved` is the width remembered, if any.
export function wireDestSplit({ dest, side, handle, saved, save }) {
  const css = (name, fallback) => {
    const v = parseFloat(getComputedStyle(dest).getPropertyValue(name));
    return Number.isFinite(v) ? v : fallback;
  };
  const sideMin = () => css('--dest-side-min', 280);
  const mainMin = () => css('--dest-main-min', 420);
  const width = () => side.getBoundingClientRect().width;
  const max = () => Math.max(sideMin(), dest.clientWidth - handle.getBoundingClientRect().width - mainMin());
  const clamp = (v) => Math.round(Math.min(max(), Math.max(sideMin(), v)));

  const sync = () => {
    if (!side.getClientRects().length) return; // not shown: nothing to say
    handle.setAttribute('aria-valuemin', String(Math.round(sideMin())));
    handle.setAttribute('aria-valuemax', String(Math.round(max())));
    handle.setAttribute('aria-valuenow', String(Math.round(width())));
  };
  const set = (v) => { side.style.setProperty('--dest-side-w', `${clamp(v)}px`); sync(); };
  const keep = () => save(side.style.getPropertyValue('--dest-side-w') ? Math.round(width()) : null); // a press that moved nothing keeps the default
  const reset = () => { side.style.removeProperty('--dest-side-w'); sync(); };

  if (Number.isFinite(saved) && saved > 0) set(saved);
  new ResizeObserver(sync).observe(side);
  new ResizeObserver(sync).observe(dest);
  sync();

  return dragResize(handle, {
    dir: -1, // the panel is on the right: dragging left widens it
    start: () => {
      if (!handle.getClientRects().length) return null;
      dest.classList.add('resizing'); // a part's frame under the pointer would swallow the drag
      return width();
    },
    move: set,
    end: () => { dest.classList.remove('resizing'); keep(); },
    keys: {
      step: STEP,
      value: width,
      min: sideMin,
      max,
      set,
      done: keep,
      reset,
    },
  });
}
