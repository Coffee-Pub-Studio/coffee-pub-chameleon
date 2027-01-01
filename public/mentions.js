// Naming people with "@" (GitHub #2304), one piece for Chat and for comments: the list that opens while an @ is typed
// (createMentionPicker, with the look of Chat's "/" list) and the mark on a name in the words (highlightMentions). Which names are
// offered and how one goes into the words are mentionAt, mentionOptions and mentionInsert (module-chrome.js). Who may be named, and who is
// told, is the server's to decide.
import { makePortrait, profilePortraitUrl } from './space-people.js';
import { mentionAt, mentionOptions, mentionInsert, mentionKeys, COMMENT_LIMITS } from './module-chrome.js';

export const EVERYONE = '@everyone'; // its key; never an account's

// A name as it stands in the words.
export const nameInWords = (name) => String(name || '').replace(/\s+/g, ' ').trim().slice(0, COMMENT_LIMITS.name).trim();

// The list. `area` is the text box; it gets the combobox attributes, and the list hangs beside it in its parent, above the box and as
// wide as `anchor` (the box itself if not given), under it where there is no room above.
//   people()      [{ key, name, hint? }] or a promise of it: who can be named; `hint` stands at the row's end. EVERYONE's row comes last
//   self()        the person's own key, never offered
//   when()        false: an "@" is only a letter here
//   portraitUrl(key)  the face (the profile's if not given)
//   onPick(p)     after the name went into the words
// Answers { look(), close(), isOpen(), key(event) }: give it each keydown first; true when the list took it (the arrows, Enter, Tab, Escape).
let made = 0;
export function createMentionPicker({ area, anchor = area, people, self = () => '', when = () => true, onPick = () => {}, portraitUrl = profilePortraitUrl }) {
  const doc = area.ownerDocument;
  const id = `mention-menu-${made += 1}`;
  let menu = null;
  let options = [];
  let at = 0;
  let trigger = null;
  let asked = 0;
  area.setAttribute('role', 'combobox');
  area.setAttribute('aria-autocomplete', 'list');
  area.setAttribute('aria-expanded', 'false');

  const el = (tag, cls, text = '') => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  function close() {
    asked += 1;
    trigger = null;
    options = [];
    if (!menu) return;
    menu.remove();
    menu = null;
    area.setAttribute('aria-expanded', 'false');
    area.removeAttribute('aria-controls');
    area.removeAttribute('aria-activedescendant');
  }
  function mark(i) {
    at = i;
    [...menu.children].forEach((row, n) => row.setAttribute('aria-selected', String(n === at)));
    area.setAttribute('aria-activedescendant', `${id}-${at}`);
    menu.children[at].scrollIntoView({ block: 'nearest' });
  }
  function place() {
    const view = doc.defaultView;
    const box = anchor.getBoundingClientRect();
    const above = box.top - 14;
    const below = view.innerHeight - box.bottom - 14;
    const width = Math.min(Math.max(box.width, 200), view.innerWidth - 16);
    menu.style.maxWidth = 'none';
    menu.style.width = `${width}px`;
    menu.classList.toggle('narrow', view.innerWidth <= 640);
    const up = menu.offsetHeight <= above || above >= below;
    menu.style.maxHeight = `${Math.max(80, Math.min(360, up ? above : below))}px`;
    menu.style.left = `${Math.max(8, Math.min(box.left, view.innerWidth - width - 8))}px`;
    menu.style.top = `${up ? box.top - 6 - menu.offsetHeight : box.bottom + 6}px`;
  }
  // The name with the part that was typed in bold.
  function nameEl(name, query) {
    const span = el('span', 'mention-name');
    const low = name.toLowerCase();
    const q = query.toLowerCase();
    let from = q ? low.search(new RegExp(`(^|\\s)${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`)) : -1;
    if (from > 0 || (from === 0 && /\s/.test(low[0]))) from += 1;
    if (from < 0 && q) from = low.indexOf(q);
    if (from < 0) { span.textContent = name; return span; }
    span.append(name.slice(0, from), el('b', '', name.slice(from, from + q.length)), name.slice(from + q.length));
    return span;
  }
  function choose(i) {
    const p = options[i];
    if (!p || !trigger) return;
    const r = mentionInsert(area.value, trigger, area.selectionStart, nameInWords(p.name));
    close();
    area.value = r.text;
    area.focus();
    area.setSelectionRange(r.caret, r.caret);
    onPick(p);
    area.dispatchEvent(new doc.defaultView.Event('input', { bubbles: true }));
  }
  async function look() {
    const now = when() ? mentionAt(area.value, area.selectionStart) : null;
    if (!now) { close(); return; }
    const mine = asked += 1;
    let list = [];
    try { list = await people(); } catch { /* nobody to offer */ }
    if (mine !== asked || !area.isConnected) return; // something else was typed meanwhile
    const everyone = list.find((p) => p.key === EVERYONE);
    const found = mentionOptions(list.filter((p) => p !== everyone), now.query, self());
    if (everyone && everyone.name.startsWith(now.query.toLowerCase())) found.push(everyone);
    if (!found.length) { close(); return; }
    trigger = now;
    options = found;
    if (!menu) {
      menu = el('div', 'chat-command-menu mention-menu');
      menu.id = id;
      menu.setAttribute('role', 'listbox');
      menu.setAttribute('aria-label', 'People to mention');
      menu.addEventListener('mousedown', (e) => e.preventDefault()); // the box keeps the focus
      (area.parentNode || doc.body).append(menu);
      area.setAttribute('aria-expanded', 'true');
      area.setAttribute('aria-controls', id);
    }
    menu.replaceChildren(...found.map((p, i) => {
      const row = el('div', 'chat-command-item');
      row.id = `${id}-${i}`;
      row.setAttribute('role', 'option');
      if (p === everyone) {
        const face = el('span', 'mention-everyone');
        face.setAttribute('aria-hidden', 'true');
        face.append(el('i', 'fa-solid fa-users fa-fw'));
        row.append(face);
      } else row.append(makePortrait(doc, { key: p.key, name: p.name }, 24, { portraitUrl, profileUrl: profilePortraitUrl }));
      row.append(nameEl(p.name, now.query));
      if (p.hint) row.append(el('span', 'host-menu-hint', p.hint));
      row.addEventListener('click', () => choose(i));
      return row;
    }));
    place();
    mark(0);
  }
  function key(event) {
    if (!menu || event.isComposing) return false;
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step) mark((at + step + options.length) % options.length);
    else if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Tab') choose(at);
    else if (event.key === 'Escape') { close(); event.stopPropagation(); } else return false;
    event.preventDefault();
    return true;
  }
  area.addEventListener('input', look);
  area.addEventListener('click', look);
  area.addEventListener('blur', close);
  return { look, close, key, isOpen: () => Boolean(menu), pick: () => choose(at) };
}

// The keys a message names: everyone of `people` whose "@name" stands in the words, chosen from the list or typed out. Where two
// have the same name, the one that was `picked` (a Map of key -> name), else neither.
export function namedIn(text, people, picked = new Map()) {
  const names = new Map();
  for (const p of people) {
    const name = nameInWords(p.name);
    const twin = people.some((o) => o !== p && nameInWords(o.name) === name);
    if (name && (!twin || picked.has(p.key))) names.set(p.key, name);
  }
  return mentionKeys(text, names);
}

// Marks the names in words already drawn into `box`: `names` is [{ name, you }], `you` for the reader's own. Text only, never in
// code or a link, and the longest name first.
export function highlightMentions(box, names) {
  const list = names.filter((n) => n.name);
  if (!list.length) return;
  const you = new Map();
  for (const n of list) you.set(n.name, Boolean(n.you) || you.get(n.name) === true);
  const doc = box.ownerDocument;
  const walker = doc.createTreeWalker(box, 4 /* SHOW_TEXT */);
  const texts = [];
  while (walker.nextNode()) texts.push(walker.currentNode);
  const words = [...you.keys()].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`@(${words.join('|')})(?![\\p{L}\\p{N}_])`, 'gu');
  for (const node of texts) {
    if (node.parentNode.closest('code, a')) continue;
    const s = node.nodeValue;
    let at = 0;
    const frag = doc.createDocumentFragment();
    for (const m of s.matchAll(re)) {
      const chip = doc.createElement('span');
      chip.className = you.get(m[1]) ? 'cm-mention mention-you' : 'cm-mention';
      chip.textContent = m[0];
      frag.append(s.slice(at, m.index), chip);
      at = m.index + m[0].length;
    }
    if (at) { frag.append(s.slice(at)); node.replaceWith(frag); }
  }
}

// "1 mentions you", "2 reply to you": what the count on Chat is called. `list`: [{ about: { why } }].
export function waitingWords(list) {
  const n = list.length;
  if (!n) return '';
  const replies = list.filter((x) => x.about.why === 'reply').length;
  if (replies && replies < n) return `${n} for you`;
  return replies ? `${n} ${n === 1 ? 'replies' : 'reply'} to you` : `${n} ${n === 1 ? 'mentions' : 'mention'} you`;
}
