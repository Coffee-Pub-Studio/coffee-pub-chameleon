// The pure rules of a module window's bands: cleaning what a module sends (host.add.set, host.status.set, host.header.set,
// host.toolbar.set), whether the "+" runs its one action or opens a menu, the menu's entries in the shared menu's shape
// (public/host-menu.js, with categories as flyouts), the status bar's polite, debounced read-out, the standard actions a
// module handles (host.standard.set: cleanStandardActions, cleanShareResult), and how each of them maps onto the module
// frame (public/module-frame.js: frameAdd, statusFrame, titlebarActions, frameToolbar).
// Also the find bar's (host.ui.findBar): what a module's find tells the bar, cleaned, and the words beside the box.
// No DOM and no imports: public/module-host.js draws with these, and tools/check-module-chrome.mjs tests them.
// See documentation/plans/plan-module-titlebar-add.md, "The contract".

export const ADD_LIMITS = { top: 8, perCategory: 12, leaves: 40, label: 40 };
export const STATUS_LIMITS = { items: 4, text: 60, title: 200 };
export const STATUS_QUIET_MS = 1500;

const ICON = /^[a-z0-9-]{1,40}$/;
const TINT = /^(gold|blue|green|teal|purple|red|orange|pink)$/;
// A filter option's own colour, as a shared tag has (plan-colour-picker.md, decision 30): '#rrggbb', drawn as a dot before its name.
const HEX = /^#[0-9a-f]{6}$/i;
// THE text helper: every word a person reads that a module gave (labels, titles, text, placeholders, hints, status text), never an
// id or a value. Text only: one line. Gone: invisible direction and joining characters (U+061C, U+200B-U+200F, U+202A-U+202E, U+2060, U+2066-U+2069,
// U+FEFF; this includes U+200D, so a joined emoji shows as separate emoji: the safe choice, no emoji-aware exceptions); turned into
// a space: control characters, U+0085, U+2028 and U+2029. Trimmed and cut. Only the first 1000 characters are looked at. Anything that is not a string is ''.
const plain = (v, n) => (typeof v === 'string' ? v.slice(0, 1000).replace(/[\u061C\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g, '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : '');
// An id: only whitespace collapsed (not text a person reads).
const str = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

// What host.add.set sent, cleaned: a leaf { id, label, icon?, tint?, hint?, disabled }, a category
// { label, icon?, items: [leaf...] } (one level; a category inside one is dropped), or { divider: true }. At most 8
// top-level entries, 12 per category and 40 leaves in all; the rest is dropped. A category with one leaf is that leaf;
// an empty one is dropped. No divider first, last or twice in a row.
// The same add twice in one list (the same label and icon, at the top or inside one category) is one: the first stays.
export const addKey = (e) => `${String((e && e.label) || '').trim().toLowerCase()}|${(e && e.icon) || ''}`;
export function cleanAddEntries(entries) {
  let leaves = 0;
  const leaf = (e, seen) => {
    try { return leafOf(e, seen); } catch { return null; } // an entry that cannot be read is dropped
  };
  const leafOf = (e, seen) => {
    if (!e || typeof e !== 'object' || e.items || e.divider) return null;
    const id = str(e.id, 40);
    const label = plain(e.label, ADD_LIMITS.label);
    if (!id || !label || leaves >= ADD_LIMITS.leaves || seen.has(addKey(e))) return null;
    seen.add(addKey(e));
    leaves += 1;
    const out = { id, label, disabled: Boolean(e.disabled) };
    if (ICON.test(e.icon || '')) out.icon = e.icon;
    if (TINT.test(e.tint || '')) out.tint = e.tint;
    const hint = plain(e.hint, 40);
    if (hint) out.hint = hint;
    return out;
  };
  const out = [];
  const seenTop = new Set();
  const counted = () => out.filter((x) => !x.divider).length;
  for (const e of Array.isArray(entries) ? entries : []) {
    if (counted() >= ADD_LIMITS.top) break;
    try {
    if (!e || typeof e !== 'object') continue;
    if (e.divider) {
      if (out.length && !out[out.length - 1].divider) out.push({ divider: true });
      continue;
    }
    if (Array.isArray(e.items)) {
      const label = plain(e.label, ADD_LIMITS.label);
      if (!label) continue;
      const items = [];
      const seenIn = new Set();
      for (const s of e.items) {
        if (items.length >= ADD_LIMITS.perCategory) break;
        const l = leaf(s, seenIn);
        if (l) items.push(l);
      }
      if (!items.length) continue;
      if (items.length === 1) { out.push(items[0]); continue; }
      const cat = { label, items };
      if (ICON.test(e.icon || '')) cat.icon = e.icon;
      out.push(cat);
      continue;
    }
    const l = leaf(e, seenTop);
    if (l) out.push(l);
    } catch { /* an entry that cannot be read is dropped */ }
  }
  while (out.length && out[out.length - 1].divider) out.pop();
  return out;
}

// The old action bar (host.bar.set), folded into the "+": each button a plain leaf, the primary ones first and the rest in
// their order (10 at most, as the bar took). A quick-add item is a leaf too (its label, else its placeholder, else "Add";
// icon `plus` unless it gave one); `quick` lists their ids, whose pick sends { id, value: '' }. `overflow` and `iconOnly`
// mean nothing in a menu and are dropped. Returns { entries, quick }; entries go through cleanAddEntries as any others.
// The adds of several parts of one page (a composite's Map and its list part), each a list as host.add.set sent it: an
// add another part already offers (the same label and icon) is left out of the later one. Returns the lists, same order.
export function dropRepeatedAdds(lists) {
  const seen = new Set();
  const fresh = (e) => { const k = addKey(e); if (seen.has(k)) return false; seen.add(k); return true; };
  return lists.map((list) => (Array.isArray(list) ? list : [])
    .map((e) => (e && e.items ? { ...e, items: e.items.filter(fresh) } : e))
    .filter((e) => !e || e.divider || (e.items ? e.items.length : fresh(e))));
}
export function foldBarItems(items) {
  const clean = (Array.isArray(items) ? items : []).slice(0, 10).map((i) => {
    try {
    const quick = i?.type === 'quickadd';
    const icon = ICON.test(i?.icon || '') ? i.icon : quick ? 'plus' : '';
    const label = plain(i?.label, ADD_LIMITS.label) || (quick ? plain(i?.placeholder, ADD_LIMITS.label) || 'Add' : '');
    return { id: str(i?.id, 40), label, icon, primary: Boolean(i?.primary), disabled: Boolean(i?.disabled), quick };
    } catch { return null; } // an item that cannot be read is dropped
  }).filter((i) => i && i.id && i.label);
  const ordered = [...clean.filter((i) => i.primary), ...clean.filter((i) => !i.primary)];
  return {
    entries: ordered.map(({ id, label, icon, disabled }) => ({ id, label, disabled, ...(icon ? { icon } : {}) })),
    quick: new Set(ordered.filter((i) => i.quick).map((i) => i.id)),
  };
}

// What the "+" does with cleaned entries: { kind: 'none' } (no "+"), { kind: 'direct', leaf } (exactly one leaf and no
// category: it runs at once, its label the tooltip and the accessible name) or { kind: 'menu', label: 'Add' }.
export function addPlan(clean) {
  const real = (clean || []).filter((x) => !x.divider);
  if (!real.length) return { kind: 'none' };
  if (real.length === 1 && !real[0].items) return { kind: 'direct', leaf: real[0] };
  return { kind: 'menu', label: 'Add' };
}

// The menu's entries in the shared menu's shape: a category's `items` open as a flyout (a drill-in on a phone).
// `onPick(id)` runs for a leaf.
export function addMenuItems(clean, onPick) {
  const leafItem = (l) => ({
    label: l.label,
    ...(l.icon ? { icon: l.icon } : {}),
    ...(l.tint ? { tint: l.tint } : {}),
    ...(l.hint ? { hint: l.hint } : {}),
    disabled: l.disabled,
    onPick: () => onPick(l.id),
  });
  return (clean || []).map((e) => {
    if (e.divider) return { divider: true };
    if (e.items) return { label: e.label, ...(e.icon ? { icon: e.icon } : {}), items: e.items.map(leafItem) };
    return leafItem(e);
  });
}

// The "+" as the frame's title bar draws it (module-frame.js, titlebar.add): none, one action (its event carries the
// leaf's id as `value`) or a menu of them (`onPick(id)` for a leaf).
export function frameAdd(clean, onPick) {
  const plan = addPlan(clean);
  if (plan.kind === 'none') return null;
  if (plan.kind === 'direct') return { label: plan.leaf.label, disabled: plan.leaf.disabled, value: plan.leaf.id };
  return { label: plan.label, items: () => addMenuItems(clean, onPick) };
}

// What host.status.set sent, cleaned: up to 4 items { text, icon?, title, quiet, end }, text up to 60 characters,
// `title` (the tooltip) the text unless given. At most one `end` item (the first marked), and it goes last.
export function cleanStatusItems(items, limit = STATUS_LIMITS.items) {
  const out = [];
  let end = null;
  for (const i of Array.isArray(items) ? items : []) {
    if (out.length + (end ? 1 : 0) >= limit) break;
    try {
    if (!i || typeof i !== 'object') continue;
    const text = plain(i.text, STATUS_LIMITS.text);
    if (!text) continue;
    const item = { text, title: plain(i.title, STATUS_LIMITS.title) || text, quiet: Boolean(i.quiet), end: false };
    if (ICON.test(i.icon || '')) item.icon = i.icon;
    if (i.end && !end) { item.end = true; end = item; } else out.push(item);
    } catch { /* an item that cannot be read is dropped */ }
  }
  return end ? [...out, end] : out;
}

// The same items as last time draw nothing.
export const statusKey = (clean) => JSON.stringify(clean || []);
// The bar's own tooltip: every item's text. What a screen reader hears: the items that are not quiet.
export const statusTitle = (clean) => (clean || []).map((i) => i.text).join(' · ');
export const statusSpoken = (clean) => (clean || []).filter((i) => !i.quiet).map((i) => i.text).join(' · ');
// The cleaned items as the frame's status bar draws them (module-frame.js, setStatus): the words at the start, a dot
// between, cut with an ellipsis when the bar is too narrow; the `end` item at the end, never cut.
export function statusFrame(clean) {
  const part = (i) => ({ text: i.text, ...(i.icon ? { icon: i.icon } : {}), title: i.title });
  return {
    lead: (clean || []).filter((i) => !i.end).map(part),
    items: (clean || []).filter((i) => i.end).map(part),
    title: statusTitle(clean),
  };
}

// The polite read-out: `write(text)` gets the spoken text only after `delay` without a change, never for the first
// draw, and only when it differs from what was last read out. `setTimer` and `clearTimer` are the window's (or a test's).
export function createAnnouncer({ write, delay = STATUS_QUIET_MS, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let first = true;
  let last = '';
  let timer = null;
  return {
    update(text) {
      const t = String(text || '');
      if (first) { first = false; last = t; return; }
      if (timer !== null) clearTimer(timer);
      timer = setTimer(() => {
        timer = null;
        if (!t || t === last) return; // nothing to say (the bar went away), or already said
        last = t;
        write(t);
      }, delay);
    },
    stop() {
      if (timer !== null) clearTimer(timer);
      timer = null;
    },
  };
}

// Which module is on top at a point (issue #60). Each candidate is { id, rect, z, order, visible, blocks }: a module
// frame, or a `blocks` cover (a module window's own titlebar, toolbar or status bar, a composite page's frame) that
// takes a drop without passing it on. `z` is how high it paints at that point (the host reads it from the page's own
// stacking, document.elementsFromPoint); `order` breaks a tie, the later one on top. A hidden one, or one the point
// is not inside, never wins. Answers the topmost candidate, or null when nothing is there.
export function topmostAt(candidates, x, y) {
  let best = null;
  for (const c of candidates || []) {
    if (!c || c.visible === false || !c.rect) continue;
    const r = c.rect;
    if (!(x >= r.left && x < r.right && y >= r.top && y < r.bottom)) continue;
    if (!best || c.z > best.z || (c.z === best.z && (c.order || 0) > (best.order || 0))) best = c;
  }
  return best;
}

// What host.toolbar.set sent, cleaned (plan-unified-layout.md, "The contract"): at most 16 items, each one of
//   { type: 'title', text }                                 the row's title (Calendar's "October 2026")
//   { type: 'text', text }                                  a quieter note in the row
//   { type: 'tabs', id, value, label?, options: [{ id, label?, icon?, regular?, iconOnly? }] }   a segmented switch, up to 12 options;
//                                                           `label` names it (its accessible name and its heading in "More"), plain text of at most 30 characters, else "Tools"
//   { type: 'search', id, value?, placeholder?, label? }    the row's search, in its fixed place at the end
//   { type: 'chips', id, label?, single?, value?, options: [{ id, label, icon?, tint?, note?, count?, on?, default? }] }
//                                                           `tint`: one of the eight tint names (colours the icon), or a
//                                                           '#rrggbb' colour (a tag's: a dot before the name)
//                                                           a group of filters in the row's one Filters menu, under
//                                                           `label`: switches (each `on`; applied while it is not its
//                                                           `default`, which is on unless given), or with `single` one
//                                                           choice (`value`; the first option is "nothing applied")
//   { type: 'button', id, label?, title?, icon?, regular?, on?, primary?, disabled?, overflow?, placement?, keepFocus? }  (the default type)
//                                                           `keepFocus` (exactly true): a pointer press does not take the focus (an editor keeps its
//                                                           focus and selection); only a button in the row has it
//                                                           `placement`: 'titlebar' (an icon beside the title bar's menu)
//                                                           or 'menu' (in the title bar's menu); else in the row, and
//                                                           `overflow` always in the row's "More"
// Anything else is dropped. A function `send` on an item (the host page's own items, never a module's: a module's go through
// postMessage or this cleaning first) is kept, so the page can mix its own items into a part's row.
export const TOOLBAR_LIMITS = { items: 16, tabs: 12, chips: 24, text: 80, title: 80, label: 30, placeholder: 80, value: 200 };
// `zone` (exactly 'start' or 'end'; anything else is left out): a module's toolbar item goes in the row's left zone ('start',
// the default) or its right zone ('end', after the search and Filters, at the far right). A module's right-zone items fold into
// "More" like the left zone's when the row has no room (a right-zone switch folds its own choices first); only the first two
// icon-only buttons of a module's right zone are held in place (frameToolbar), so a module can never cut its own row. `pin`
// is the host page's alone: only an item with a `send` function keeps it (the Calendar destination's panel switch and the
// panel's items), and a host page's right-zone item is moved into "More" only when it is not pinned. A page's item with any
// zone also makes the page's order the row's: its items are kept in the order given, not sorted switches first (a module's
// zone never does).
const MODULE_PINS = 2;
const pageZone = (i) => {
  const zone = i.zone === 'end' ? { zone: 'end' } : i.zone === 'start' ? { zone: 'start' } : {};
  return { ...zone, ...(typeof i.send === 'function' && i.pin === true ? { pin: true } : {}) };
};
// A switch's own name: plain text only, short; a non-string, an empty one or one with "<" or ">" in it is left out (the row says "Tools").
export const SWITCH_LABEL = 'Tools';
const switchName = (v) => { const t = typeof v === 'string' ? plain(v, TOOLBAR_LIMITS.label) : ''; return t && !/[<>]/.test(t) ? t : ''; };
export function cleanToolbarItems(items) {
  const s = (v, n) => String(v ?? '').slice(0, n);
  const id = (v) => s(v, 40);
  const icon = (v) => (ICON.test(v || '') ? v : '');
  const out = [];
  let list = [];
  try { list = Array.isArray(items) ? items.slice(0, TOOLBAR_LIMITS.items) : []; } catch { /* an items value that cannot be read: no items */ }
  for (const i of list) {
    try { // an item that cannot be read (a getter that throws, a cyclic value) is dropped; the rest stay
    if (!i || typeof i !== 'object') continue;
    const own = typeof i.send === 'function' ? { send: i.send } : {};
    const type = ['tabs', 'text', 'title', 'search', 'chips', 'button', undefined].includes(i.type) ? i.type || 'button' : null;
    if (!type) continue;
    if (type === 'text' || type === 'title') { const text = plain(i.text, TOOLBAR_LIMITS[type]); if (text) out.push({ type, text, ...own, ...pageZone(i) }); continue; }
    if (type === 'tabs') {
      const options = (Array.isArray(i.options) ? i.options : []).slice(0, TOOLBAR_LIMITS.tabs).map((o) => ({
        id: id(o?.id), label: plain(o?.label, TOOLBAR_LIMITS.label), icon: icon(o?.icon), regular: Boolean(o?.regular), iconOnly: Boolean(o?.iconOnly),
        ...(Number.isInteger(o?.count) && o.count >= 0 ? { count: o.count } : {}), // a number that stays visible when the words fold away
      })).filter((o) => o.id && (o.label || o.icon));
      if (id(i.id) && options.length) out.push({ type, id: id(i.id), value: id(i.value), options, ...(switchName(i.label) ? { label: switchName(i.label) } : {}), ...own, ...pageZone(i) });
      continue;
    }
    if (type === 'search') {
      if (!id(i.id)) continue;
      const placeholder = plain(i.placeholder, TOOLBAR_LIMITS.placeholder);
      out.push({ type, id: id(i.id), value: s(i.value, TOOLBAR_LIMITS.value), placeholder, label: plain(i.label, TOOLBAR_LIMITS.placeholder) || placeholder || 'Search', ...own });
      continue;
    }
    if (type === 'chips') {
      const single = Boolean(i.single);
      const options = (Array.isArray(i.options) ? i.options : []).slice(0, TOOLBAR_LIMITS.chips).map((o) => {
        const opt = { id: id(o?.id), label: plain(o?.label, 40) };
        if (!single) { opt.default = o?.default !== false; opt.on = o?.on === undefined ? opt.default : Boolean(o.on); }
        const note = plain(o?.note, 20);
        if (note) opt.note = note;
        if (Number.isInteger(o?.count) && o.count >= 0) opt.count = o.count;
        if (icon(o?.icon)) opt.icon = o.icon;
        if (TINT.test(o?.tint || '')) opt.tint = o.tint;
        else if (HEX.test(o?.tint || '')) opt.tint = o.tint.toLowerCase();
        return opt;
      }).filter((o) => o.id && o.label);
      if (!id(i.id) || !options.length) continue;
      const chips = { type, id: id(i.id), label: plain(i.label, 60) || 'Filter', single, options, ...own };
      if (single) chips.value = options.some((o) => o.id === id(i.value)) ? id(i.value) : options[0].id;
      out.push(chips);
      continue;
    }
    const b = {
      type: 'button',
      id: id(i.id),
      label: plain(i.label, TOOLBAR_LIMITS.label),
      title: plain(i.title, 40),
      icon: icon(i.icon),
      regular: Boolean(i.regular),
      on: typeof i.on === 'boolean' ? i.on : null, // null: not a toggle, so no pressed state
      primary: Boolean(i.primary),
      disabled: Boolean(i.disabled),
      overflow: Boolean(i.overflow),
      placement: i.placement === 'titlebar' || i.placement === 'menu' ? i.placement : 'row',
      keepFocus: i.keepFocus === true,
      ...own,
      ...pageZone(i),
    };
    if (b.id && (b.label || b.icon)) out.push(b);
    } catch { /* dropped */ }
  }
  return out;
}

// The titlebar's own items (host.header.set), cleaned: at most 10 of { id, title, icon, regular, on, disabled, overflow,
// danger }, and at most ONE select ({ kind: 'select', id, label, title, disabled, items }: a divider and a dropdown button after
// the title, its `label` the current choice's words, up to HEADER_SELECT_LABEL characters; the first one given, a second is
// dropped; a select with no pickable `items` is dropped). The select counts in the 10 (it is one of the module's items) but not
// in the five icons beside the menu. `overflow` puts an icon in the title bar's menu; `danger` (a destructive action) is always
// last in that menu, red.
// The select's `items` (data only; the HOST draws the menu under the button, host-menu.js): rows { id, label, current?, disabled?,
// items? }, { divider: true } and { heading: 'Words' }. At most HEADER_MENU_MAX (50) entries, children counted; a row's `items`
// are its children, ONE level (deeper is dropped); ids 1 to 40 of [a-z0-9._-], none twice; labels plain text of up to
// HEADER_ITEM_LABEL characters, and an optional `hint` (why it is off, same limit) (no HTML, no icon or class names, control characters removed); at most one `current` row.
export const HEADER_SELECT_LABEL = 40;
export const HEADER_ITEM_LABEL = 60;
export const HEADER_MENU_MAX = 50;
const MENU_ID = /^[a-z0-9._-]{1,40}$/;
function cleanMenuItems(items) {
  let count = 0;
  let current = false;
  const ids = new Set();
  const level = (list, deep) => {
    const out = [];
    // Cap the list BEFORE walking it, so a huge array is never iterated.
    for (const i of Array.isArray(list) ? list.slice(0, HEADER_MENU_MAX) : []) {
      if (count >= HEADER_MENU_MAX) break;
      if (!i || typeof i !== 'object') continue;
      if (i.divider === true) {
        if (out.length && !out[out.length - 1].divider) { out.push({ divider: true }); count += 1; }
        continue;
      }
      if (i.heading !== undefined) {
        const heading = plain(i.heading, HEADER_ITEM_LABEL);
        if (heading) { out.push({ heading }); count += 1; }
        continue;
      }
      if (typeof i.id !== 'string' || !MENU_ID.test(i.id) || ids.has(i.id)) continue;
      const label = plain(i.label, HEADER_ITEM_LABEL);
      if (!label) continue;
      ids.add(i.id);
      count += 1;
      const row = { id: i.id, label };
      if (i.current === true && !current) { current = true; row.current = true; }
      if (i.disabled === true) row.disabled = true;
      const hint = plain(i.hint, HEADER_ITEM_LABEL); // why a row is off, drawn under its label
      if (hint) row.hint = hint;
      if (!deep && Array.isArray(i.items)) {
        const kids = level(i.items, true);
        if (kids.some((k) => k.id)) row.items = kids;
      }
      out.push(row);
    }
    while (out.length && out[out.length - 1].divider) { out.pop(); count -= 1; }
    return out;
  };
  const out = level(items, false);
  return out.some((r) => r.id) ? out : [];
}
// The module is untrusted: a getter that throws, a cyclic object or a hostile value drops that item, it never throws out of here.
// `zone` (the toolbar items' word, cleanToolbarItems): exactly 'start' puts an icon at the start of the title bar, before
// the module's icon and the title (a Back), and is kept; anything else is left out, and the icon is drawn after the title as
// ever. At most HEADER_START icons are kept there, in the order given (a further one is drawn after the title), because they
// never fold away: two cannot crowd the title out of the narrowest bar. A select, an `overflow` icon and a `danger` one
// are never at the start.
export const HEADER_START = 2;
export function cleanHeaderItems(items) {
  let select = false;
  let start = 0;
  const out = [];
  for (const i of (Array.isArray(items) ? items : []).slice(0, 10)) {
    try {
    if (i && i.kind === 'select') {
      const id = String(i.id ?? '').slice(0, 40);
      const label = plain(i.label, HEADER_SELECT_LABEL);
      if (!id || !label || select) continue;
      const menu = cleanMenuItems(i.items);
      if (!menu.length) continue;
      select = true;
      out.push({ kind: 'select', id, label, title: plain(i.title, 40), disabled: Boolean(i.disabled), items: menu });
      continue;
    }
    const c = {
      id: String(i?.id ?? '').slice(0, 40),
      title: plain(i?.title, 40),
      icon: ICON.test(i?.icon || '') ? i.icon : '',
      regular: Boolean(i?.regular),
      on: Boolean(i?.on),
      disabled: Boolean(i?.disabled),
      overflow: Boolean(i?.overflow),
      danger: Boolean(i?.danger),
    };
    if (!c.id || !c.icon) continue;
    if (i.zone === 'start' && !c.overflow && !c.danger && start < HEADER_START) { c.zone = 'start'; start += 1; }
    out.push(c);
    } catch { /* this item is dropped */ }
  }
  return out;
}

// The standard actions a module handles itself (host.standard.set): Settings, Share and Print, the engine's, drawn by the
// host the same in every module (module-frame.js, titlebar.moduleStandard) and only for the ones the module declared. Each
// is true, or { disabled?, hint? } (`hint` up to 40 characters: why it is off, or a word beside it); anything else, or a
// module that has no handler for it, leaves it out. The words, icons and order are the host's, never the module's.
export const MODULE_STANDARD = ['settings', 'share', 'print'];
export function cleanStandardActions(spec) {
  const out = {};
  const s = spec && typeof spec === 'object' ? spec : {};
  for (const id of MODULE_STANDARD) {
    const v = s[id];
    if (v === true) out[id] = {};
    else if (v && typeof v === 'object') {
      const o = {};
      if (v.disabled) o.disabled = true;
      const hint = plain(v.hint, 40);
      if (hint) o.hint = hint;
      out[id] = o;
    }
  }
  return out;
}

// What the module's share handler answered, cleaned for the host's share dialog: { url, title, message }. `url` an https or
// http address, or a path on this server (made whole against `origin`); `title` up to 80 characters (else "Share"),
// `message` up to 300. Null when there is no address to share.
export function cleanShareResult(r, origin) {
  if (!r || typeof r !== 'object') return null;
  const raw = String(r.url ?? '').trim();
  if (!raw || raw.length > 2000) return null;
  let url;
  try {
    url = raw.startsWith('/') && !raw.startsWith('//') ? new URL(raw, origin) : new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  return { url: url.href, title: plain(r.title, 80) || 'Share', message: String(r.message ?? '').replace(/[ \t]+/g, ' ').trim().slice(0, 300) };
}

// What the frame's title bar shows for a module (module-frame.js, titlebar.actions): its header icons (host.header.set),
// then the toolbar buttons placed in the title bar or its menu. Each keeps where it came from (`from`: 'header' or
// 'toolbar'), so its click goes back as that event. More than five icons beside the menu: the rest go into the menu.
// A header icon with `zone: 'start'` is placed 'start' (before the title); it is not one of the five and is never in the menu.
export function titlebarActions(header, toolbar) {
  const out = [];
  for (const h of header || []) {
    if (h.kind === 'select') { out.push({ id: h.id, from: 'header', kind: 'select', label: h.label, tip: h.title || h.label, items: h.items, ...(h.disabled ? { disabled: true } : {}) }); continue; }
    out.push({ id: h.id, from: 'header', label: h.title || h.id, icon: h.icon, ...(h.regular ? { regular: true } : {}),
      placement: h.zone === 'start' ? 'start' : h.overflow ? 'menu' : 'bar', ...(h.on ? { on: true } : {}), ...(h.disabled ? { disabled: true } : {}), ...(h.danger ? { danger: true } : {}),
      ...(h.send ? { send: h.send } : {}) });
  }
  for (const b of toolbar || []) {
    if (b.type !== 'button' || b.placement === 'row') continue;
    out.push({ id: b.id, from: 'toolbar', label: b.title || b.label || b.id, icon: b.icon || 'circle', ...(b.regular ? { regular: true } : {}),
      placement: b.placement === 'titlebar' ? 'bar' : 'menu', ...(typeof b.on === 'boolean' ? { on: b.on } : {}), ...(b.disabled ? { disabled: true } : {}),
      ...(b.send ? { send: b.send } : {}) });
  }
  let bar = 0;
  for (const a of out) if (a.kind !== 'select' && a.placement === 'bar' && !a.danger && (bar += 1) > 5) a.placement = 'menu';
  return out;
}

// The cleaned toolbar items as the frame's one row draws them (module-frame.js): the start group in Thomas's order (the
// view switches, then the title and notes, then the buttons, each kind in the order given), then the search and one
// Filters button that holds every chips item as a group. Title bar buttons are not here (titlebarActions).
const ROW_ORDER = { tabs: 0, title: 1, text: 1, button: 2 };
export function frameToolbar(clean) {
  const start = [];
  const end = [];
  const tail = []; // the right zone: items the page gave `zone: 'end'`
  const groups = [];
  const zoned = (clean || []).some((i) => i.zone && i.send); // only a host page's zones fix the order
  // A module's right zone holds in place its first two icon-only row buttons (a Snap toggle); the rest folds into More as needed.
  const held = new Set((clean || []).filter((i) => !i.send && i.zone === 'end' && i.type === 'button' && i.placement === 'row' && i.icon && !i.label).slice(0, MODULE_PINS));
  const place = (e, i) => (i.zone === 'end' ? tail : start).push(i.zone === 'end' ? { ...e, zone: 'end', ...(i.pin || held.has(i) ? { pin: true } : {}) } : e);
  for (const i of clean || []) {
    if (i.type === 'tabs') place({ type: 'switch', id: i.id, label: i.label || SWITCH_LABEL, value: i.value, options: i.options.map((o) => ({ ...o })), ...(i.send ? { send: i.send } : {}) }, i);
    else if (i.type === 'title' || i.type === 'text') place({ type: i.type, text: i.text }, i);
    else if (i.type === 'search') end.push({ type: 'search', id: i.id, label: i.label, placeholder: i.placeholder, value: i.value, ...(i.send ? { send: i.send } : {}) });
    else if (i.type === 'chips') groups.push({ id: i.id, heading: i.label, single: i.single, ...(i.single ? { value: i.value } : {}), options: i.options.map((o) => ({ ...o })), ...(i.send ? { send: i.send } : {}) });
    else if (i.type === 'button' && i.placement === 'row') {
      place({
        type: 'button', id: i.id, label: i.label || i.title, icon: i.icon || undefined, ...(i.regular ? { regular: true } : {}),
        kind: i.primary ? 'primary' : i.icon && !i.label ? 'icon' : 'secondary',
        ...(i.title && i.title !== i.label ? { tip: i.title } : {}), ...(typeof i.on === 'boolean' ? { on: i.on } : {}),
        ...(i.disabled ? { disabled: true } : {}), ...(i.overflow ? { more: true } : {}), ...(i.keepFocus ? { keepFocus: true } : {}), ...(i.send ? { send: i.send } : {}),
      }, i);
    }
  }
  const ordered = zoned ? start : start.map((e, at) => ({ e, at })).sort((a, b) => (ROW_ORDER[a.e.type === 'switch' ? 'tabs' : a.e.type] - ROW_ORDER[b.e.type === 'switch' ? 'tabs' : b.e.type]) || a.at - b.at).map((x) => x.e);
  if (groups.length) end.push({ type: 'filters', id: 'filters', label: 'Filters', groups });
  return [...ordered, ...end, ...tail];
}

// ---- the find bar (host.ui.findBar; drawn by module-frame.js) ----
// What a module's find tells the bar, cleaned: { count, current, replace, replaced? }. `count` the matches (a whole number,
// 0 to 99999), `current` the one shown (0-based; -1 when there is none), `replace` whether the module can replace here,
// `replaced` how many a Replace or Replace all just changed (left out when none).
export const FIND_LIMITS = { query: 200, count: 99999 };
export function cleanFindState(s) {
  const n = Number(s && s.count);
  const count = Number.isFinite(n) && n > 0 ? Math.min(FIND_LIMITS.count, Math.floor(n)) : 0;
  const c = Number(s && s.current);
  const current = count && Number.isFinite(c) && c >= 0 ? Math.min(count - 1, Math.floor(c)) : count ? 0 : -1;
  const r = Number(s && s.replaced);
  const replaced = Number.isFinite(r) && r > 0 ? Math.min(FIND_LIMITS.count, Math.floor(r)) : 0;
  return { count, current, replace: Boolean(s && s.replace === true), ...(replaced ? { replaced } : {}) };
}
// The words beside the box: nothing while the box is empty, "No matches", else "3 of 12".
export const findCountText = (query, state) => {
  if (!String(query || '').trim()) return '';
  const s = cleanFindState(state);
  return s.count ? `${s.current + 1} of ${s.count}` : 'No matches';
};
// What a screen reader hears after a replace.
export const findReplacedText = (n) => (n > 0 ? `Replaced ${n}.` : '');
// What was typed in the box, or sent as its first words: one line, cut.
export const findQuery = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').slice(0, FIND_LIMITS.query) : '');

// ---- the comments column (host.ui.comments; drawn by module-comments.js in the frame's column, module-frame.js) ----
// The pure rules, no page. The module never gets a comment's words, names or mentions: only what commentMarks hands it.
export const COMMENT_LIMITS = { text: 2000, mentions: 20, anchorBytes: 1024, anchorDepth: 4, quote: 200, where: 80, pick: 6, name: 40 };
const COMMENT_KEY = /^[a-z0-9]{4,40}$/;

// One comment as the host keeps it. `deleted` set: "Comment deleted." in its place, no words.
function cleanCommentRow(c) {
  if (!c || typeof c !== 'object' || typeof c.id !== 'string' || !c.id) return null;
  const n = (v) => (Number.isFinite(v) ? v : null);
  const deleted = n(c.deleted);
  return {
    id: c.id, by: str(c.by, 40), who: plain(c.who, 100), at: n(c.at) || 0, text: deleted ? '' : typeof c.text === 'string' ? c.text.slice(0, COMMENT_LIMITS.text * 2) : '',
    mentions: Array.isArray(c.mentions) ? c.mentions.filter((k) => typeof k === 'string' && COMMENT_KEY.test(k)).slice(0, COMMENT_LIMITS.mentions) : [],
    rev: Number.isInteger(c.rev) && c.rev > 0 ? c.rev : 1, edited: n(c.edited), deleted,
  };
}
// A thread as the server sent it (a list answer, a write's answer, the stream's event), cleaned; null when it is not one.
export function cleanCommentThread(t) {
  if (!t || typeof t !== 'object' || typeof t.id !== 'string' || !t.id || typeof t.object !== 'string' || !Array.isArray(t.comments)) return null;
  const comments = t.comments.map(cleanCommentRow).filter(Boolean);
  if (!comments.length) return null;
  const r = t.resolved && typeof t.resolved === 'object' ? { by: str(t.resolved.by, 40), who: plain(t.resolved.who, 100), at: Number.isFinite(t.resolved.at) ? t.resolved.at : 0 } : null;
  return {
    id: t.id, module: str(t.module, 40), object: t.object, anchor: t.anchor === undefined ? null : t.anchor, quote: plain(t.quote, COMMENT_LIMITS.quote), where: plain(t.where, COMMENT_LIMITS.where),
    by: str(t.by, 40), who: plain(t.who, 100), at: Number.isFinite(t.at) ? t.at : 0, resolved: r, comments,
    rev: Number.isInteger(t.rev) && t.rev > 0 ? t.rev : 1, detachedAt: Number.isFinite(t.detachedAt) ? t.detachedAt : null,
  };
}
// The comments a person sees count: the ones that are not "Comment deleted."
export const commentCount = (t) => (t && Array.isArray(t.comments) ? t.comments.filter((c) => !c.deleted).length : 0);

// What the module is told of the object's threads, and nothing else: { id, anchor, resolved, count, mayMove }. (The SDK adds `alive` from the
// module's own isAlive.) `mayMove` is whether this person may move the pin (commentMayMove, below), so a module draws no drag for one they
// may not; without `rights` it is false. The words, the names and the mentions never leave the host.
export function commentMarks(threads, rights) {
  return (Array.isArray(threads) ? threads : []).map((t) => ({ id: t.id, anchor: t.anchor === undefined ? null : t.anchor, resolved: Boolean(t.resolved), count: commentCount(t), mayMove: commentMayMove(t, rights) }));
}
// The column's order: open first, then resolved, then detached (what it was about is gone: the module said so, or the sweep did).
// Each keeps the server's order (oldest first). `alive` is a Map or an object of thread id -> false when the module says it is gone.
export function commentSections(threads, alive) {
  const gone = (id) => (alive instanceof Map ? alive.get(id) === false : Boolean(alive) && alive[id] === false);
  const out = { open: [], resolved: [], detached: [] };
  for (const t of Array.isArray(threads) ? threads : []) {
    if (gone(t.id) || t.detachedAt) out.detached.push(t);
    else if (t.resolved) out.resolved.push(t);
    else out.open.push(t);
  }
  return out;
}
// Whether a thread is the same one, newer: the stream and our own answer can arrive in either order, so the higher rev wins.
export const commentNewer = (have, got) => !have || got.rev >= have.rev;
// The words beside the title: "No comments", "1 open", "3 open, 2 resolved".
export function commentSummary(sections) {
  const s = sections || { open: [], resolved: [], detached: [] };
  const parts = [];
  if (s.open.length) parts.push(`${s.open.length} open`);
  if (s.resolved.length) parts.push(`${s.resolved.length} resolved`);
  if (s.detached.length) parts.push(`${s.detached.length} detached`);
  return parts.length ? parts.join(', ') : 'No comments';
}
// How long ago, short: "just now", "5 min ago", "2 h ago", "3 days ago", then the date.
export function commentAgo(at, now = Date.now(), locale) {
  const s = Math.max(0, Math.floor((now - at) / 1000));
  if (!Number.isFinite(s) || !at) return '';
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d} ${d === 1 ? 'day' : 'days'} ago`;
  try { return new Date(at).toLocaleDateString(locale, { month: 'short', day: 'numeric', ...(new Date(at).getFullYear() !== new Date(now).getFullYear() ? { year: 'numeric' } : {}) }); } catch { return ''; }
}
// What a person may do here, from GET /api/me's user: { ok, comment, manage }. A guest has none. The server decides again on every call;
// this only decides what is drawn. The admin and an owner may always; everyone else by the Roles grid (`effective`) in this space.
export function commentRights(user, spaceId) {
  if (!user || typeof user !== 'object' || typeof user.key !== 'string' || user.role === 'guest' || user.agent) return { ok: false, comment: false, manage: false, key: '' };
  if (user.role === 'admin' || user.role === 'owner') return { ok: true, comment: true, manage: true, key: user.key };
  const e = user.spaces && user.spaces[spaceId] && user.spaces[spaceId].effective;
  return { ok: Boolean(e), comment: Boolean(e && e.comment), manage: Boolean(e && e.manageComments), key: user.key };
}
// What the person may do to one comment: its writer edits (and deletes) their own, `manage` deletes anyone's. Never a deleted one.
export function commentActions(c, rights) {
  if (!c || c.deleted || !rights || !rights.ok) return { edit: false, remove: false };
  const own = c.by === rights.key;
  return { edit: own && rights.comment, remove: own ? rights.comment : rights.manage };
}
// Whether the person may move a thread's pin (a new anchor): its starter, or `manage` (the server's rule, #1570).
export function commentMayMove(t, rights) {
  if (!t || !rights || !rights.ok || !rights.comment) return false;
  return t.by === rights.key || rights.manage;
}
// The words the column draws for a refused call: the server's sentence as it was sent (a 429 already says "Wait N seconds"), else a plain one.
export function commentSay(err) {
  const said = err && typeof err.message === 'string' ? err.message.trim() : '';
  if (err && err.status === 429 && said) return said;
  if (err && err.serverSaid !== false && said && !/^HTTP \d+$/.test(said)) return said;
  return err && err.status ? 'That did not work. Try again.' : 'Could not reach the server. Try again.';
}
// What the module's Add comment gave ({ anchor, quote, where }), made safe: plain data at most 1 KB and 4 levels deep (the server's rule,
// so a refusal comes before the call), a one-line quote and where. null when there is no place to comment on.
export function cleanCommentTarget(t) {
  if (!t || typeof t !== 'object' || t.anchor === undefined || t.anchor === null) return null;
  const ok = (v, depth) => {
    if (v === null || typeof v === 'string' || typeof v === 'boolean') return true;
    if (typeof v === 'number') return Number.isFinite(v);
    if (depth >= COMMENT_LIMITS.anchorDepth || typeof v !== 'object') return false;
    if (Array.isArray(v)) return v.every((x) => ok(x, depth + 1));
    return Object.keys(v).every((k) => k !== '__proto__' && k !== 'constructor' && k !== 'prototype' && ok(v[k], depth + 1));
  };
  if (!ok(t.anchor, 0)) return null;
  let anchor;
  try { anchor = JSON.parse(JSON.stringify(t.anchor)); } catch { return null; }
  if (JSON.stringify(anchor).length > COMMENT_LIMITS.anchorBytes) return null;
  return { anchor, quote: plain(t.quote, COMMENT_LIMITS.quote), where: plain(t.where, COMMENT_LIMITS.where) };
}
// The @ being typed at the caret: { start, query } (start is the index of the "@"), or null. The "@" opens a mention only at the start of
// the text or after white space, and the words after it hold no white space and are short.
export function mentionAt(text, caret) {
  const s = String(text ?? '');
  const at = Number.isInteger(caret) ? Math.max(0, Math.min(s.length, caret)) : s.length;
  const before = s.slice(0, at);
  const m = /(^|\s)@([^\s@]{0,30})$/.exec(before);
  return m ? { start: at - m[2].length - 1, query: m[2] } : null;
}
// The people to offer for what was typed after the "@": names that start with it first, then names that hold it; never the person
// themselves; at most COMMENT_LIMITS.pick. `people`: [{ key, name }].
export function mentionOptions(people, query, selfKey = '') {
  const q = String(query || '').toLowerCase();
  const rows = (Array.isArray(people) ? people : []).filter((p) => p && typeof p.key === 'string' && p.key !== selfKey && typeof p.name === 'string' && p.name.trim());
  const starts = [];
  const holds = [];
  for (const p of rows) {
    const name = p.name.toLowerCase();
    if (!q || name.startsWith(q) || name.split(/\s+/).some((w) => w.startsWith(q))) starts.push(p);
    else if (name.includes(q)) holds.push(p);
  }
  return [...starts, ...holds].slice(0, COMMENT_LIMITS.pick);
}
// The text with the chosen name set in place of what was typed after the "@" (and a space after it): { text, caret }.
export function mentionInsert(text, trigger, caret, name) {
  const s = String(text ?? '');
  const end = Number.isInteger(caret) ? caret : s.length;
  const word = `@${String(name || '').replace(/\s+/g, ' ').trim().slice(0, COMMENT_LIMITS.name)} `;
  const out = s.slice(0, trigger.start) + word + s.slice(end);
  return { text: out, caret: trigger.start + word.length };
}
// The keys to send: the people picked (a Map of key -> name), each only while "@Name" is still in the words.
export function mentionKeys(text, picked) {
  const s = String(text ?? '');
  const out = [];
  for (const [key, name] of picked instanceof Map ? picked : []) {
    const i = s.indexOf(`@${name}`);
    if (i < 0 || out.includes(key)) continue;
    const next = s.charAt(i + name.length + 1);
    if (next && /[\p{L}\p{N}_]/u.test(next)) continue;
    out.push(key);
  }
  return out.slice(0, COMMENT_LIMITS.mentions);
}
