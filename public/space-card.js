// A space's card and the deck, drawn from plain data (documentation/plans/plan-left-nav-cards.md, "Shared drawn pieces").
// The styles are the spacecard block of public/sdk/system.css; this file only draws the markup and shows the deck's rows one at a time.
// Nothing draws a project card or deck by hand: the left column, and the Design System page, call these.
//
// A space is plain data: { id, name, tone, mark, icon, line, needs, count, here, faces, inCall, href }
//   tone    '#rrggbb', the space's resolved colour (the server sends it, `tone` on a space); paintSpaceTone sets it on what is drawn
//   mark    the space's picture URL (a path or a URL), else a letter, else the name's first letter
//   icon    the space's icon id ("hammer"), faint in a cover card; optional. An id is a name in the admin's icon list, not always a
//           solid Font Awesome name (the list holds brand and regular icons), so the caller says what draws it: `iconClasses` in the options
//   line    the words under the name ("Behind by 4 days", "Seen yesterday"); optional
//   needs   how many things need the person (0 or missing: none); count is the badge, `needs` by default
//   here    how many people are here now; faces are their initials (up to three are drawn)
//   inCall  a call is live there
//   href    where the card goes; with `onOpen` in the options the link calls it instead
// Options: { onOpen, folded, iconClasses, row }. `row` draws the card as a deck row (drawSpaceDeckRow). `iconClasses(id)` gives the full class list for an icon id (brand.js's iconClasses, which
// reads the admin's icon list); without it a plain solid name is assumed, as on the Design System page, which has no list.

// A space's colour, set on what draws it (a card, a mark, a card head's card, the Dashboard): the one place that does. The recipe is
// system.css's (the spacecard block): --space-tone is the colour, --space-ink the initial's white or near-black on it. Anything but a
// '#rrggbb' clears both, and the thing draws neutral. Answers the element.
const COLOUR = /^#[0-9a-f]{6}$/i;
export const isSpaceTone = (tone) => typeof tone === 'string' && COLOUR.test(tone);
export function paintSpaceTone(el, tone) {
  if (!isSpaceTone(tone)) {
    el.style.removeProperty('--space-tone');
    el.style.removeProperty('--space-ink');
    return el;
  }
  const hex = tone.toLowerCase();
  el.style.setProperty('--space-tone', hex);
  const ink = globalThis.hostColour?.readableOn(hex).color; // from the page's /sdk/host.js, which every page with a card loads
  if (ink) el.style.setProperty('--space-ink', ink);
  return el;
}

// The quick picks: the eight colours of the theme showing now, in the mode showing now (style.css's --tint-*, which follow the theme's
// own --tone-*), as [{ name, color }]. A picked one is kept as its colour, so it stays when the theme changes.
const TINT_NAMES = ['gold', 'blue', 'green', 'teal', 'purple', 'red', 'orange', 'pink'];
export function themeTones(root = document.documentElement) {
  const css = getComputedStyle(root);
  return TINT_NAMES.map((n) => ({ name: n[0].toUpperCase() + n.slice(1), color: css.getPropertyValue(`--tint-${n}`).trim().toLowerCase() })).filter((c) => isSpaceTone(c.color));
}

const PICTURE = /^(\/|https?:|data:|blob:)/;
export const isPicture = (mark) => typeof mark === 'string' && PICTURE.test(mark);

// The first letter of a name, a leading "The " skipped.
export function initialOf(name) {
  const s = String(name || '').trim().replace(/^the\s+/i, '');
  return (Array.from(s)[0] || '?').toUpperCase();
}

export const needCount = (p) => (typeof p.needs === 'number' ? p.needs : p.needs ? 1 : 0);
export const needsWords = (n) => (n === 1 ? '1 needs you' : `${n} need you`);

// A project is a big card only when it needs the person or a call is live there; the rest are the deck. Order is kept.
export function splitSpaces(list) {
  const cover = [];
  const deck = [];
  for (const p of list || []) (needCount(p) > 0 || p.inCall ? cover : deck).push(p);
  return { cover, deck };
}

// The accessible name: "Linden Bakery, 1 needs you, 2 here". Counts, dots and faces are hidden from a screen reader.
export function cardName(p) {
  const parts = [p.name];
  const n = needCount(p);
  if (n > 0) parts.push(needsWords(n));
  if (p.inCall) parts.push('call live');
  if (p.here > 0) parts.push(`${p.here} here`);
  return parts.join(', ');
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
const hidden = (e) => { e.setAttribute('aria-hidden', 'true'); return e; };

// The mark: the picture, else the letter on the space's colour. `size` is 'sm' (22px, a deck row), '' (28px) or 'lg' (34px).
// The badge and the green dot are drawn always and show only when the list is folded, as the mark itself does.
export function drawSpaceMark(p, { size = '' } = {}) {
  const m = hidden(el('span', `sdk-space-mark${size ? ` sdk-space-mark-${size}` : ''}`));
  paintSpaceTone(m, p.tone);
  if (isPicture(p.mark)) {
    const img = el('img');
    img.src = p.mark;
    img.alt = '';
    img.loading = 'lazy';
    m.append(img);
  } else {
    m.append(document.createTextNode(p.mark && !isPicture(p.mark) ? String(p.mark).slice(0, 2) : initialOf(p.name)));
  }
  const n = typeof p.count === 'number' ? p.count : needCount(p);
  if (n > 0) m.append(el('span', 'sdk-badge-micro sdk-space-mark-badge', String(n)));
  if (p.here > 0) m.append(el('span', 'sdk-dot sdk-space-mark-dot'));
  return m;
}

function link(cls, p, opts) {
  const a = el('a', cls);
  a.href = p.href || '#';
  a.setAttribute('aria-label', cardName(p));
  if (opts.folded) a.dataset.tip = p.name; // the folded column's name, for the tooltip script; a wide column draws its words
  if (opts.onOpen) a.addEventListener('click', (ev) => { if (ev.defaultPrevented) return; ev.preventDefault(); opts.onOpen(p, ev); });
  return a;
}

function hereNow(p, cls, faces = []) {
  const here = el('span', cls);
  here.append(el('span', 'sdk-dot'));
  if (faces.length) {
    const stack = el('span', 'sdk-avatar-stack');
    for (const f of faces) stack.append(el('span', 'sdk-avatar sdk-avatar-20', f));
    here.append(stack);
  } else here.append(document.createTextNode(String(p.here)));
  return here;
}

// One project's card: an <li> holding one link. There is one card, and its size is the only thing that says how much the project
// needs the person (Thomas, 2026-12-22): big (a 64px cover) here; as a deck row (drawSpaceDeckRow) medium when it shows, else short.
export function drawSpaceCard(p, opts = {}) {
  const row = Boolean(opts.row);
  const li = el('li', `sdk-space-card${row ? ' sdk-space-deck-row' : ''}`);
  paintSpaceTone(li, p.tone);
  li.dataset.spaceId = p.id;
  const a = link('sdk-space-card-link', p, opts);
  const cover = el('span', 'sdk-space-card-cover');
  if (p.icon) {
    const classes = opts.iconClasses ? opts.iconClasses(p.icon) : `fa-solid fa-${p.icon}`;
    const i = hidden(el('i', `${classes} sdk-space-card-icon`));
    cover.append(i);
  }
  const n = typeof p.count === 'number' ? p.count : needCount(p);
  if (n > 0 && !row) cover.append(hidden(el('span', 'sdk-badge-micro sdk-space-card-count', String(n))));
  cover.append(drawSpaceMark(p, { size: row ? 'sm' : '' }), el('span', 'sdk-space-card-name', p.name));
  if (row && p.here > 0) cover.append(hidden(hereNow(p, 'sdk-space-here sdk-space-card-live'))); // short, there is no line: who is here follows the name
  const body = hidden(el('span', 'sdk-space-card-body'));
  const line = el('span', 'sdk-space-card-line');
  const need = needCount(p);
  if (need > 0) line.append(el('b', '', needsWords(need)));
  if (p.line) line.append(document.createTextNode(need > 0 ? ` · ${p.line}` : p.line));
  body.append(line);
  if (p.here > 0) body.append(hereNow(p, 'sdk-space-here', (p.faces || []).slice(0, 3)));
  a.append(cover, body);
  li.append(a);
  return li;
}

// One deck row: the same card, short until it shows (the column keeps its rows by id and moves them, so it draws them one at a time).
export const drawSpaceDeckRow = (p, opts = {}) => drawSpaceCard(p, { ...opts, row: true });

// ---- the deck's rows, shown one at a time ----
// Each row after the first is short and lies over the foot of the one above it. The first row is the medium card at rest (the most
// relevant, Today's order). Reaching for a row (the pointer on it, keyboard focus in it, or a first tap on touch) shows that row
// alone as the medium card: it grows, the rows after it move down by as much, the rows above it do not move and the others
// stay stacked. Leaving the deck, focus leaving it, Escape or a tap elsewhere stacks it again. Nothing is scrolled: a row that is
// shown never moves the rows above it, so the row under the pointer stays under it.
const decks = new Set(); // every deck drawn that is still on the page (for the tap elsewhere)

// Show one row of a deck in full (`row` null: none but the first). Only one row is shown at a time.
export function showDeckRow(deck, row) {
  for (const r of deck.querySelectorAll('.sdk-space-deck-row.is-shown')) if (r !== row) r.classList.remove('is-shown');
  if (row) row.classList.add('is-shown');
}
// Whether a row shows in full now: the first always, else the one reached for.
export const rowShown = (row) => Boolean(row) && (row.classList.contains('is-shown') || !row.previousElementSibling);

const keyboardIn = (deck) => deck.contains(document.activeElement) && document.activeElement.matches(':focus-visible');
let tapBound = false;
function bindTapElsewhere() {
  if (tapBound) return;
  tapBound = true;
  document.addEventListener('pointerdown', (ev) => {
    for (const d of [...decks]) {
      if (!d.isConnected) { decks.delete(d); continue; }
      if (!d.contains(ev.target) && !keyboardIn(d)) showDeckRow(d, null);
    }
  }, true);
}

function bindDeck(deck) {
  decks.add(deck);
  bindTapElsewhere();
  const rowOf = (n) => (n && n.closest ? n.closest('.sdk-space-deck-row') : null);
  let touchFirst = false;
  // The pointer: the row it is on is shown; in the gap under a shown row nothing changes.
  deck.addEventListener('pointerover', (ev) => {
    if (ev.pointerType === 'touch') return;
    const r = rowOf(ev.target);
    if (r) showDeckRow(deck, r);
  });
  deck.addEventListener('pointerleave', (ev) => {
    if (ev.pointerType === 'touch' || keyboardIn(deck)) return;
    showDeckRow(deck, null);
  });
  deck.addEventListener('focusin', (ev) => { if (ev.target.matches(':focus-visible')) showDeckRow(deck, rowOf(ev.target)); });
  deck.addEventListener('focusout', (ev) => {
    if (!deck.contains(ev.relatedTarget) && !deck.matches(':hover')) showDeckRow(deck, null);
  });
  deck.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape' || !deck.querySelector('.is-shown')) return;
    ev.stopPropagation();
    showDeckRow(deck, null);
  });
  // On touch a first tap on a row that is not shown shows it; a tap on a shown row opens that project.
  deck.addEventListener('pointerdown', (ev) => { touchFirst = ev.pointerType === 'touch' && !rowShown(rowOf(ev.target)); });
  deck.addEventListener('click', (ev) => {
    if (!touchFirst) return;
    touchFirst = false;
    ev.preventDefault();
    ev.stopPropagation();
    showDeckRow(deck, rowOf(ev.target));
  }, true);
}

// The deck: a <ul> named by `label` ("Everything else"), one row each. `folded` draws the 56px column's initials.
export function drawSpaceDeck(list, opts = {}) {
  const deck = el('ul', `sdk-space-deck${opts.folded ? ' is-folded' : ''}`);
  if (opts.label) deck.setAttribute('aria-label', opts.label);
  for (const p of list) deck.append(drawSpaceDeckRow(p, opts));
  bindDeck(deck);
  return deck;
}

// The cover cards (a <ul>), or null for none; `keep` draws the list even with none (the column fills it as the order changes).
export function drawSpaceCovers(list, opts = {}) {
  if (!list.length && !opts.keep) return null;
  const ul = el('ul', `sdk-space-covers${opts.folded ? ' is-folded' : ''}`);
  if (opts.label) ul.setAttribute('aria-label', opts.label);
  for (const p of list) ul.append(drawSpaceCard(p, opts));
  return ul;
}

// Both at once, from one list in attention order: { covers, deck } (either may be null).
export function drawSpaces(list, opts = {}) {
  const { cover, deck } = splitSpaces(list);
  return { covers: drawSpaceCovers(cover, opts), deck: deck.length ? drawSpaceDeck(deck, { ...opts, label: opts.deckLabel }) : null };
}
