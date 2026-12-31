// The page's one emoji picker (plan-module-emoji.md, contract 1; plan-chat-reactions.md, step 2): a grid of the environment's
// reactions in a popover at a button or at any element, with a search by label once the list is long. Chat's Emoji button uses
// it, and Chat's "More reactions..." will. Opening it closes an open menu; opening a menu is a press outside it, which closes
// it. Only one is open at a time, with the icon picker too (the shell is public/picker-popover.js). The styles are .sdk-emoji-picker in public/sdk/system.css (theme tokens), so a module's
// copy (host.ui.emojiPicker, the SDK's half of the plan) draws the same.
//
//   openEmojiPicker({ anchor, list, onPick, onClose?, label? })
//     anchor  an element (anything with getBoundingClientRect): the picker sits under it, or above when there is no room
//     list    [{ id?, glyph, label }]: the environment's reactions, as the page has them
//     onPick  called with the pick, { id, glyph, label }, after the picker has closed (focus is back on a connected anchor)
//     onClose called once when it closes, picked or not
//   -> { close }, or null when it was open from this same anchor (it closes, as a menu does) or the list is empty.
//
// Keyboard: focus goes to the first emoji; the arrow keys move in the grid (Home and End to its ends; Up from the first row
// goes to the search), Enter or Space picks, Escape closes and puts focus back on the anchor. Tab leaves it and closes it.
// Touch: each emoji is 44px; on a phone (640px and below) the picker is a sheet along the bottom, with one history entry
// so the back gesture closes it (sheet-history.js). The label of each emoji is its tooltip and its name; the emoji itself is
// hidden from a screen reader. Nothing is drawn as HTML: every word is text.
import { openPickerPopover, closePickerPopover } from '/picker-popover.js';
import { gridStep } from '/picker-grid.js';

export const SEARCH_FROM = 30; // the search shows when the list is longer than this

// The emoji whose label holds every word of the search, in the list's order. Nothing typed: the whole list.
export function filterEmoji(list, query) {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return list.slice();
  return list.filter((e) => {
    const label = String(e.label || '').toLowerCase();
    return words.every((w) => label.includes(w));
  });
}

export function closeEmojiPicker() { closePickerPopover(); }

export function openEmojiPicker({ anchor, list, onPick, onClose, label = 'Emoji' }) {
  const all = (Array.isArray(list) ? list : []).filter((e) => e && typeof e.glyph === 'string' && e.glyph);
  return openPickerPopover({
    anchor, label, onClose, skip: !all.length, className: 'sdk-emoji-picker', awayEvent: 'emoji-picker-close', // Chat's + menu, a change of tools
    build: (el, { close, doc, view }) => {
      let field = null;
      if (all.length > SEARCH_FROM) {
        const wrap = doc.createElement('span');
        wrap.className = 'sdk-search';
        const mag = doc.createElement('i');
        mag.className = 'fa-solid fa-magnifying-glass';
        mag.setAttribute('aria-hidden', 'true');
        field = doc.createElement('input');
        field.type = 'search';
        field.maxLength = 40;
        field.autocomplete = 'off';
        field.spellcheck = false;
        field.placeholder = 'Search';
        field.setAttribute('aria-label', 'Search emoji');
        wrap.append(mag, field);
        el.appendChild(wrap);
      }
      const grid = doc.createElement('div');
      grid.className = 'sdk-emoji-grid';
      const status = doc.createElement('p');
      status.className = 'sdk-emoji-none';
      status.setAttribute('role', 'status');
      status.hidden = true;
      el.append(grid, status);

      let cells = [];
      let shown = all;
      const draw = () => {
        shown = filterEmoji(all, field ? field.value : '');
        grid.replaceChildren();
        cells = shown.map((e, i) => {
          const b = doc.createElement('button');
          b.type = 'button';
          b.className = 'sdk-emoji-cell';
          b.tabIndex = i === 0 ? 0 : -1;
          const name = String(e.label || '').trim();
          if (name) { b.dataset.tip = name; b.setAttribute('aria-label', name); }
          b.textContent = e.glyph;
          b.addEventListener('click', () => pick(e));
          grid.appendChild(b);
          return b;
        });
        status.hidden = Boolean(shown.length);
        status.textContent = shown.length ? '' : 'Nothing found';
      };
      const cols = () => Math.max(1, view.getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length);
      const focusCell = (i) => {
        cells.forEach((c, k) => { c.tabIndex = k === i ? 0 : -1; });
        if (cells[i]) cells[i].focus();
      };
      function pick(e) {
        close({ refocus: true });
        onPick?.({ id: e.id, glyph: e.glyph, label: e.label });
      }
      el.addEventListener('keydown', (e) => {
        if (e.target === field) {
          if (e.key === 'ArrowDown' && cells.length) { e.preventDefault(); focusCell(0); }
          return;
        }
        const at = cells.indexOf(e.target);
        if (at < 0) return;
        if (/^(Arrow(Left|Right|Up|Down)|Home|End)$/.test(e.key)) {
          e.preventDefault();
          const next = gridStep(cells.length, at, e.key, cols());
          if (next < 0) { if (field) field.focus(); else focusCell(at); } else focusCell(next);
        }
      });
      if (field) field.addEventListener('input', draw);
      draw();
      return { focus: () => focusCell(0) };
    },
  });
}
