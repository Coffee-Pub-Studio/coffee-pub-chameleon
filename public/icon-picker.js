// The page's one icon picker (plan-space-phases.md, step 3): a grid of Font Awesome icons to choose one from, with a search by name once
// the list is long. Two forms of the same piece, one grid:
//
//   iconPicker(root, { icons, value?, onPick?, label?, search?, follow? })      the grid drawn into `root` (a page or a sheet)
//   openIconPicker({ anchor, icons, value?, onPick, onClose?, label?, search? })  the grid in a popover at a button
//   iconTriggerHtml(entry, { label?, data? })  and  setIconTrigger(button, entry)     the button a popover opens from
//
//   icons   [{ id, label?, classes?, icon?, apart? }]: `id` is what is stored ('' is allowed, for "its own icon"); `label` its name,
//           else the id's words; `classes` how it is drawn ("fa-solid fa-couch", as Manage's icon list has them), else
//           "fa-solid fa-<icon or id>"; `apart` marks a choice that stands for "none of these" (a dashed edge)
//   value   the id marked now
//   onPick  called with the entry picked, { id, label, classes }
//   search  true, false or 'auto' (the default: when the list is longer than SEARCH_FROM)
//   follow  true (the default, a radio group on a page): the arrow keys move the choice, so each arrow picks. false (the popover): the
//           arrow keys move the keyboard, Enter, Space or a click picks.
//   -> iconPicker: { set(id), get(), focus(), search, destroy() }; openIconPicker: a promise of { close }, or of null (open from this
//      anchor already, or no icons)
//
// Keyboard: one Tab stop (the chosen icon, else the first); the arrow keys, Home and End move in the grid (Up from the first row goes
// to the search); Enter in the search goes to the grid. In the popover Escape closes and puts focus back on the button, Tab leaves it
// and closes it; on a phone (640px and below) it is a sheet along the bottom (public/picker-popover.js). Touch: each icon is 44px.
// Each icon's name is its tooltip and its name for a screen reader. The styles are .sdk-icon-picker in public/sdk/system.css.
// Nothing is drawn as HTML: every word is text.
import { gridStep } from './picker-grid.js';

export const SEARCH_FROM = 30; // the search shows when the list is longer than this
const NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;
const TOKEN = /^fa-[a-z0-9-]+$/;

// How an icon is drawn: the Font Awesome classes it has (only fa- names, so a stored string can draw nothing else), else the solid
// style of its name. '' when it has none to draw. Pure.
export function iconClasses(entry) {
  const own = String((entry && entry.classes) || '').split(/\s+/).filter((t) => TOKEN.test(t) && t !== 'fa-fw');
  if (own.some((t) => !/^fa-(solid|regular|brands|light|thin|duotone|sharp)$/.test(t))) return own.join(' '); // a style and a name
  const name = entry && (entry.icon || entry.id);
  return typeof name === 'string' && NAME.test(name) ? `fa-solid fa-${name}` : '';
}

// The list as the picker draws it: each { id, label, classes, apart }, the label the entry's own or its id's words, nothing without
// an id string or a way to draw it, nothing twice (the first of an id stays). Pure.
export function iconList(list) {
  const seen = new Set();
  const out = [];
  for (const e of Array.isArray(list) ? list : []) {
    if (!e || typeof e.id !== 'string' || seen.has(e.id)) continue;
    const classes = iconClasses(e);
    if (!classes) continue;
    seen.add(e.id);
    const label = typeof e.label === 'string' && e.label.trim() ? e.label.trim().slice(0, 60) : e.id.replace(/-/g, ' ');
    out.push({ id: e.id, label, classes, apart: e.apart === true });
  }
  return out;
}

// The icons that answer a search: every word typed is in the icon's label or its id (hyphens too), any case, in the list's order.
// Nothing typed: the whole list. Pure.
export function filterIcons(list, query) {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return list.slice();
  return list.filter((e) => {
    const hay = `${e.label || ''} ${e.id || ''} ${String(e.id || '').replace(/-/g, ' ')}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

export function iconPicker(root, { icons, value = '', onPick, label = 'Icon', search = 'auto', follow = true } = {}) {
  const doc = root.ownerDocument;
  const view = doc.defaultView;
  const all = iconList(icons);
  const hasSearch = search === true || (search === 'auto' && all.length > SEARCH_FROM);
  const abort = new AbortController();
  const { signal } = abort;
  root.classList.add('sdk-icon-picker');
  root.replaceChildren();
  let field = null;
  if (hasSearch) {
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
    field.setAttribute('aria-label', 'Search icons');
    wrap.append(mag, field);
    root.appendChild(wrap);
  }
  const grid = doc.createElement('div');
  grid.className = 'sdk-icon-grid';
  grid.setAttribute('role', 'radiogroup');
  grid.setAttribute('aria-label', label);
  const status = doc.createElement('p');
  status.className = 'sdk-icon-none';
  status.setAttribute('role', 'status');
  status.hidden = true;
  root.append(grid, status);

  let chosen = String(value ?? '');
  let cells = [];
  let shown = all;
  // The one Tab stop: the icon chosen while it shows, else the first that shows.
  const mark = (stopId) => {
    const stop = cells.find((c, i) => (stopId === undefined ? shown[i].id === chosen : shown[i].id === stopId)) || cells[0] || null;
    cells.forEach((c, i) => {
      c.setAttribute('aria-checked', String(shown[i].id === chosen));
      c.tabIndex = c === stop ? 0 : -1;
    });
  };
  const draw = () => {
    shown = filterIcons(all, field ? field.value : '');
    grid.replaceChildren();
    cells = shown.map((e) => {
      const b = doc.createElement('button');
      b.type = 'button';
      b.className = e.apart ? 'sdk-icon-cell sdk-icon-cell-apart' : 'sdk-icon-cell';
      b.setAttribute('role', 'radio');
      b.dataset.tip = e.label;
      b.setAttribute('aria-label', e.label);
      const i = doc.createElement('i');
      i.className = `${e.classes} fa-fw`;
      i.setAttribute('aria-hidden', 'true');
      b.appendChild(i);
      grid.appendChild(b);
      return b;
    });
    status.hidden = Boolean(shown.length);
    status.textContent = shown.length ? '' : 'No icon matches.';
    mark();
  };
  const cols = () => Math.max(1, view.getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length);
  const choose = (i, { focus = false } = {}) => {
    const e = shown[i];
    if (!e) return;
    chosen = e.id;
    mark();
    if (focus) cells[i].focus();
    onPick?.({ id: e.id, label: e.label, classes: e.classes });
  };
  const moveTo = (i) => {
    mark(shown[i].id);
    cells[i].focus();
  };

  grid.addEventListener('click', (ev) => {
    const at = cells.indexOf(ev.target.closest('.sdk-icon-cell'));
    if (at >= 0) choose(at);
  }, { signal });
  root.addEventListener('keydown', (ev) => {
    if (ev.target === field) {
      if ((ev.key === 'ArrowDown' || ev.key === 'Enter') && cells.length) {
        ev.preventDefault(); // Enter in the search picks nothing and saves nothing; it moves to the grid
        const stop = cells.find((c) => c.tabIndex === 0) || cells[0];
        stop.focus();
      }
      return;
    }
    const at = cells.indexOf(ev.target.closest('.sdk-icon-cell'));
    if (at < 0 || !/^(Arrow(Left|Right|Up|Down)|Home|End)$/.test(ev.key)) return;
    ev.preventDefault();
    const next = gridStep(cells.length, at, ev.key, cols());
    if (next < 0) { if (field) field.focus(); return; }
    if (follow) choose(next, { focus: true }); else moveTo(next);
  }, { signal });
  if (field) field.addEventListener('input', draw, { signal });
  draw();
  return {
    search: field,
    get: () => chosen,
    // Mark another icon (not a pick: onPick is not called).
    set(id) { chosen = String(id ?? ''); mark(); },
    focus() { (cells.find((c) => c.tabIndex === 0) || field)?.focus(); },
    destroy() { abort.abort(); root.replaceChildren(); root.classList.remove('sdk-icon-picker'); },
  };
}

// The popover's shell loads the first time one opens (it needs the page's menu, which a sheet that only draws the grid does not).
export async function openIconPicker({ anchor, icons, value = '', onPick, onClose, label = 'Icon', search = 'auto' }) {
  const { openPickerPopover } = await import('./picker-popover.js');
  return openPickerPopover({
    anchor, label, onClose, skip: !iconList(icons).length, className: 'sdk-icon-pop',
    build: (el, { close }) => {
      const picker = iconPicker(el, { icons, value, label, search, follow: false, onPick: (e) => { close({ refocus: true }); onPick?.(e); } });
      return { focus: () => picker.focus() };
    },
  });
}

// The button a popover opens from: the icon as it is now. A row's markup is a string, so this one is too; the words are escaped.
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function iconTriggerHtml(entry, { label = 'Icon', data = '' } = {}) {
  return `<button type="button" class="sdk-icon-trigger" aria-haspopup="dialog" aria-label="${esc(label)}" data-tip="${esc(label)}"${data ? ` ${data}` : ''}><i class="${esc(iconClasses(entry))} fa-fw" aria-hidden="true"></i></button>`;
}
export function setIconTrigger(button, entry, label) {
  const i = button.querySelector('i');
  if (i) i.className = `${iconClasses(entry)} fa-fw`;
  if (label) { button.setAttribute('aria-label', label); button.dataset.tip = label; }
}
