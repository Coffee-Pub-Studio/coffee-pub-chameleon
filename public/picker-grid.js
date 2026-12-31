// The arrow keys of the page's grid pickers (the emoji picker, public/emoji-picker.js, and the icon picker, public/icon-picker.js).
// Pure, and with no imports, so a check can run it on its own.

// Where an arrow key takes the grid: the index to focus, or -1 for "up out of the first row" (to the search). Left and Right
// stop at the ends; Up and Down move a row, and Down from the last row stays on the last emoji of its column's end.
export function gridStep(count, at, key, cols) {
  if (!count) return -1;
  const last = count - 1;
  const here = Math.max(0, Math.min(last, at));
  if (key === 'ArrowRight') return Math.min(last, here + 1);
  if (key === 'ArrowLeft') return Math.max(0, here - 1);
  if (key === 'Home') return 0;
  if (key === 'End') return last;
  if (key === 'ArrowUp') return here - cols < 0 ? -1 : here - cols;
  if (key === 'ArrowDown') return here + cols <= last ? here + cols : (Math.floor(last / cols) > Math.floor(here / cols) ? last : here);
  return here;
}
