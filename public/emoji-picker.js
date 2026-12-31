// The page's one emoji picker (plan-module-emoji.md, contract 1; plan-chat-reactions.md, step 2): a grid of the environment's
// reactions in a popover at a button or at any element, with a search by label once the list is long. Chat's Emoji button uses
// it, and Chat's "More reactions..." will. Opening it closes an open menu; opening a menu is a press outside it, which closes
// it. Only one is open at a time. The styles are .sdk-emoji-picker in public/sdk/system.css (theme tokens), so a module's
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
import { closeHostMenu } from '/host-menu.js';
import { sheetHistory } from '/sheet-history.js';

export const SEARCH_FROM = 30; // the search shows when the list is longer than this
const PHONE = 640;

let open = null;

// The emoji whose label holds every word of the search, in the list's order. Nothing typed: the whole list.
export function filterEmoji(list, query) {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return list.slice();
  return list.filter((e) => {
    const label = String(e.label || '').toLowerCase();
    return words.every((w) => label.includes(w));
  });
}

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

export function closeEmojiPicker() { close(); }

function close({ refocus = false } = {}) {
  if (!open) return;
  const { cleanup, anchor, onClose, el } = open;
  open = null;
  const doc = el.ownerDocument;
  const had = el.contains(doc.activeElement);
  cleanup();
  if ((refocus || had) && anchor.isConnected) { try { anchor.focus(); } catch { /* not focusable */ } }
  onClose?.();
}

export function openEmojiPicker({ anchor, list, onPick, onClose, label = 'Emoji' }) {
  const reopening = open && open.anchor === anchor;
  close();
  const all = (Array.isArray(list) ? list : []).filter((e) => e && typeof e.glyph === 'string' && e.glyph);
  if (reopening || !all.length || !anchor) return null;
  closeHostMenu();
  const doc = anchor.ownerDocument;
  const view = doc.defaultView;
  const el = doc.createElement('div');
  el.className = 'sdk-emoji-picker';
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', label);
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

  const place = () => {
    const t = anchor.getBoundingClientRect();
    if (view.innerWidth <= PHONE) { el.style.left = ''; el.style.top = ''; return; }
    let x = t.left;
    let y = t.bottom + 4;
    el.style.maxHeight = '';
    if (y + el.offsetHeight > view.innerHeight - 4) y = t.top - el.offsetHeight - 4;
    x = Math.max(4, Math.min(x, view.innerWidth - el.offsetWidth - 4));
    y = Math.max(4, Math.min(y, view.innerHeight - el.offsetHeight - 4));
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
  };

  const onKey = (e) => {
    if (!el.contains(e.target)) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close({ refocus: true }); return; }
    if (e.key === 'Tab') { close(); return; }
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
  };
  const onOutside = (e) => {
    if (el.contains(e.target) || anchor.contains(e.target)) return;
    close();
  };
  const onAway = () => close(); // another part of the page asks for it to go (Chat's + menu, a change of tools)
  if (field) field.addEventListener('input', draw);
  draw();
  doc.body.appendChild(el);
  place();
  let entry = null;
  if (view.innerWidth <= PHONE) entry = sheetHistory(view).open({ back: () => close() });
  // The click that opened it has happened already: listen from the next frame, so it does not count as a press outside.
  let listening = false;
  const frame = view.requestAnimationFrame(() => { listening = true; doc.addEventListener('pointerdown', onOutside, true); });
  doc.addEventListener('keydown', onKey, true);
  doc.addEventListener('emoji-picker-close', onAway);
  anchor.setAttribute?.('aria-expanded', 'true');
  open = {
    anchor, el, onClose,
    cleanup: () => {
      view.cancelAnimationFrame(frame);
      if (listening) doc.removeEventListener('pointerdown', onOutside, true);
      doc.removeEventListener('keydown', onKey, true);
      doc.removeEventListener('emoji-picker-close', onAway);
      anchor.removeAttribute?.('aria-expanded');
      if (entry) entry.close();
      el.remove();
    },
  };
  focusCell(0);
  return { close: () => { if (open && open.el === el) close(); } };
}
