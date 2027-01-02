// What the phone bar's More opens (the Tab bar family, system.css; GitHub #2362): the page's bottom sheet, named by the space. First
// every tool that is not one of the bar's four, as tiles (Chat, Call and Who is here lead), then the person's other spaces, then the
// bar's own actions (Pull participants back; Leave, where the phone has no drawer). Who is here opens a sheet of its own.
//   tabs    the tools not on the bar, as nav-bar.js gives them: { key, icon, label, badge, current, call, pick() }; `badge` the count as
//           the tab says it ("3", "@1", "9+"), `named` its full name ("Chat, 3 new"), `call` 'on' or 'live' while on the call, `people` how many are
//           in it now
//   who     { count, title, list() }: how many are here, the list's heading and the list of them as an element; null for none
//   spaces  the other spaces as the left column has them (primary-nav.js, columnSpaces), or null for none
//   module  { title, note, items } the module shown, first in the sheet: `note` its status line, which a phone does not draw, and with
//           one top row (host.screen.oneRow) its actions, as the shared menu's entries (host-menu.js); null for none
//   actions the bar's folded tools and what left the top bar, [{ icon, label, hint?, pick() }]
import { openBottomSheet } from '/bottom-sheet.js';
import { openHostMenu } from '/host-menu.js';
import { drawSpaceMark, needCount, needsWords } from '/space-card.js';

const LEAD = ['builtin:chat', 'builtin:conference', 'who'];
// The tiles' order: Chat, Call, Who is here, then the rest as the bar had them. Pure.
export function moreOrder(keys) {
  const rank = (k) => { const i = LEAD.indexOf(k); return i < 0 ? LEAD.length : i; };
  return keys.map((k, i) => [k, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([k]) => k);
}
// What a space's row says of it: a call live or how many are late, else how many need the person, else when they were there last. Pure.
export const spaceLine = (p) => p.status || (needCount(p) ? needsWords(needCount(p)) : '') || p.seen || '';

export function openPhoneMore({ opener, title, module = null, tabs = [], who = null, spaces = null, actions = [], words, onSpace, onAllSpaces }) {
  const doc = opener.ownerDocument;
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const icon = (name) => { const i = el('i', `${name.includes(' ') ? name : `fa-solid fa-${name}`} fa-fw`); i.setAttribute('aria-hidden', 'true'); return i; };
  let sheet = null;
  const press = (b, act) => { b.type = 'button'; b.addEventListener('click', () => { sheet.close(); act(); }); return b; };

  const all = [...tabs.map((t) => ({ ...t, named: t.named || '' })), ...(who ? [{ key: 'who', icon: 'user-group', label: 'Who is here', people: who.count, named: `Who is here, ${who.count}`, pick: () => openBottomSheet({ opener, title: who.title, body: [who.list()] }) }] : [])];
  const byKey = new Map(all.map((t) => [t.key, t]));
  const grid = el('div', 'sdk-bottom-sheet-tiles');
  for (const key of moreOrder([...byKey.keys()])) {
    const t = byKey.get(key);
    const b = press(el('button', 'sdk-bottom-sheet-tile'), t.pick);
    const glyph = el('span', 'sdk-bottom-sheet-glyph');
    glyph.append(icon(t.icon));
    if (t.badge) { const n = el('span', 'sdk-badge-micro', t.badge); n.setAttribute('aria-hidden', 'true'); glyph.append(n); }
    b.append(glyph, el('span', 'sdk-bottom-sheet-tile-label', t.people ? `${t.label} (${t.people})` : t.label));
    if (t.named) b.setAttribute('aria-label', t.named);
    if (t.current) b.setAttribute('aria-current', 'page');
    if (t.call) b.dataset.call = t.call;
    grid.append(b);
  }

  const row = (first, label, hint, act) => {
    const b = press(el('button', 'sdk-menu-item'), act);
    const mark = el('span', 'sdk-menu-icon sdk-bottom-sheet-mark');
    mark.append(first);
    b.append(mark, el('span', 'sdk-menu-label', label));
    if (hint) b.append(el('span', 'sdk-menu-hint', hint));
    return b;
  };
  const heading = (text) => el('h3', 'sdk-menu-heading', text);
  const body = [];
  if (module && (module.items.length || module.note)) {
    body.push(heading(module.title));
    if (module.note) body.push(el('p', 'sdk-bottom-sheet-note', module.note));
    for (const it of module.items) {
      if (it.heading) body.push(heading(it.heading));
      if (it.heading || it.divider) continue;
      // An entry with entries of its own opens them in the shared menu.
      const b = row(icon(it.icon || 'circle'), it.label, it.hint || '', it.items ? () => openHostMenu(opener, it.items) : it.onPick);
      if (it.danger) b.classList.add('danger');
      b.disabled = Boolean(it.disabled);
      if (typeof it.checked === 'boolean') b.setAttribute('aria-pressed', String(it.checked));
      body.push(b);
    }
  }
  if (all.length) body.push(heading('Other tools here'), grid);
  if (spaces) {
    body.push(heading(words.otherSpaces));
    for (const p of spaces) body.push(row(drawSpaceMark({ ...p, count: 0, here: 0 }), p.name, spaceLine(p), () => onSpace(p.id)));
    body.push(row(icon('house'), words.allSpaces, '', onAllSpaces));
  }
  if (actions.length) {
    const line = el('div', 'sdk-menu-sep');
    line.setAttribute('role', 'separator');
    body.push(line, ...actions.map((a) => row(icon(a.icon), a.label, a.hint || '', a.pick)));
  }
  sheet = openBottomSheet({ opener, title, body });
  return sheet;
}
