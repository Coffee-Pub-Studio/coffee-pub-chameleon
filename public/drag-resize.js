// The one drag handle for a width: the call dock's edge (canvas.js) and the split in a destination's page (dest-split.js,
// Calendar and Maps) both go through it, so a mouse, a pen, a finger and the keyboard move a handle the same way.
//
// dragResize(handle, { dir, start, move, end, keys }) returns a function that takes the handle's listeners off.
//   dir      +1 when dragging right makes the value bigger, -1 when dragging left does (a column on the right: the dock, a side panel).
//   start()  a press: the value now, or null to refuse the press (nothing is dragged). Sets up whatever the drag needs.
//   move(v)  the value the pointer asks for (the value at the press plus how far it moved, not limited: the caller limits it).
//   end()    the drag is over (let go, or cancelled): the caller saves the width here.
//   keys     optional; with it the handle also answers the keyboard and a double click, and takes part in the tab order:
//     { value(), min(), max(), step, set(v), done(), reset() }. Left and Right move the handle by `step` (Shift: four times
//     that), Home and End go to the narrowest and widest value, Enter and a double click (or a quick double tap) call reset().
//     `set(v)` is told each new value, `done()` after a keypress or a reset, so a width is saved once per press.
// The handle gets the class `dragging` while it is held; a caller that has frames under the pointer sets its own class in
// start() and takes it away in end().
const TAP_MS = 350; // a second tap this soon after the first, on a touch screen, is a double tap
const STILL = 6; // px; a press that moved more than this is a drag, not a tap

export function dragResize(handle, { dir = 1, start, move, end, keys } = {}) {
  let drag = null;
  let lastTap = 0;
  const off = [];
  const on = (type, fn) => { handle.addEventListener(type, fn); off.push(() => handle.removeEventListener(type, fn)); };

  on('pointerdown', (event) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    const value = start();
    if (value === null || value === undefined) return;
    event.preventDefault(); // no text is selected under the drag, and the page does not scroll with a finger
    drag = { id: event.pointerId, sx: event.clientX, v: value, moved: false, touch: event.pointerType === 'touch' };
    handle.classList.add('dragging');
    handle.setPointerCapture?.(event.pointerId);
    if (keys && handle.tabIndex >= 0) handle.focus({ preventScroll: true });
  });
  on('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    if (Math.abs(event.clientX - drag.sx) > STILL) drag.moved = true;
    move(drag.v + dir * (event.clientX - drag.sx));
  });
  const stop = (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const tap = drag.touch && !drag.moved && event.type === 'pointerup';
    drag = null;
    handle.classList.remove('dragging');
    end();
    if (!tap || !keys) return;
    const now = Date.now();
    if (now - lastTap < TAP_MS) { lastTap = 0; keys.reset(); keys.done?.(); } else lastTap = now;
  };
  on('pointerup', stop);
  on('pointercancel', stop);

  if (keys) {
    on('dblclick', (event) => { event.preventDefault(); keys.reset(); keys.done?.(); });
    on('keydown', (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const step = (keys.step || 16) * (event.shiftKey ? 4 : 1);
      const now = keys.value();
      let next = null;
      if (event.key === 'ArrowLeft') next = now + dir * -step;
      else if (event.key === 'ArrowRight') next = now + dir * step;
      else if (event.key === 'Home') next = dir > 0 ? keys.min() : keys.max(); // the handle at its left end
      else if (event.key === 'End') next = dir > 0 ? keys.max() : keys.min(); // the handle at its right end
      else if (event.key === 'Enter') { event.preventDefault(); keys.reset(); keys.done?.(); return; }
      else return;
      event.preventDefault();
      keys.set(Math.min(keys.max(), Math.max(keys.min(), next)));
      keys.done?.();
    });
  }
  return () => { for (const f of off) f(); };
}
