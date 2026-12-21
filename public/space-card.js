// A space's cover card and the deck, drawn from plain data (documentation/plans/plan-left-nav-cards.md, "Shared drawn pieces").
// The styles are the spacecard block of public/sdk/system.css; this file only draws the markup and runs the deck's spreading.
// Nothing draws a project card or deck by hand: the left column, and the Design System page, call these.
//
// A space is plain data: { id, name, tone, mark, icon, line, needs, count, here, faces, inCall, href }
//   tone    one of TONES (the space's resolved colour; the server sends it, `tone` on a space)
//   mark    the space's picture URL (a path or a URL), else a letter, else the name's first letter
//   icon    the space's icon id ("hammer"), faint in a cover card; optional. An id is a name in the admin's icon list, not always a
//           solid Font Awesome name (the list holds brand and regular icons), so the caller says what draws it: `iconClasses` in the options
//   line    the words under the name ("Behind by 4 days", "Seen yesterday"); optional
//   needs   how many things need the person (0 or missing: none); count is the badge, `needs` by default
//   here    how many people are here now; faces are their initials (up to three are drawn)
//   inCall  a call is live there
//   href    where the card goes; with `onOpen` in the options the link calls it instead
// Options: { onOpen, folded, iconClasses }. `iconClasses(id)` gives the full class list for an icon id (brand.js's iconClasses, which
// reads the admin's icon list); without it a plain solid name is assumed, as on the Design System page, which has no list.

export const TONES = ['gold', 'blue', 'green', 'teal', 'purple', 'red', 'orange', 'pink'];

const PICTURE = /^(\/|https?:|data:|blob:)/;
export const isPicture = (mark) => typeof mark === 'string' && PICTURE.test(mark);

// The first letter of a name, a leading "The " skipped.
export function initialOf(name) {
  const s = String(name || '').trim().replace(/^the\s+/i, '');
  return (Array.from(s)[0] || '?').toUpperCase();
}

export const needCount = (p) => (typeof p.needs === 'number' ? p.needs : p.needs ? 1 : 0);
export const needsWords = (n) => (n === 1 ? '1 needs you' : `${n} need you`);

// A project is a full cover card only when it needs the person or a call is live there; the rest are the deck. Order is kept.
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

// The mark: the picture, else the letter on the space's tone. `size` is 'sm' (22px, a deck row), '' (28px) or 'lg' (34px).
// The badge and the green dot are drawn always and show only when the list is folded.
export function drawSpaceMark(p, { size = '' } = {}) {
  const m = hidden(el('span', `sdk-space-mark${size ? ` sdk-space-mark-${size}` : ''}`));
  if (TONES.includes(p.tone)) m.dataset.tone = p.tone;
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

// One cover card: an <li> holding one link.
export function drawSpaceCard(p, opts = {}) {
  const li = el('li', 'sdk-space-card');
  if (TONES.includes(p.tone)) li.dataset.tone = p.tone;
  li.dataset.spaceId = p.id;
  const a = link('sdk-space-card-link', p, opts);
  const cover = el('span', 'sdk-space-card-cover');
  if (p.icon) {
    const classes = opts.iconClasses ? opts.iconClasses(p.icon) : `fa-solid fa-${p.icon}`;
    const i = hidden(el('i', `${classes} sdk-space-card-icon`));
    cover.append(i);
  }
  const n = typeof p.count === 'number' ? p.count : needCount(p);
  if (n > 0) cover.append(hidden(el('span', 'sdk-badge-micro sdk-space-card-count', String(n))));
  cover.append(drawSpaceMark(p), el('span', 'sdk-space-card-name', p.name));
  const body = hidden(el('span', 'sdk-space-card-body'));
  const line = el('span', 'sdk-space-card-line');
  const need = needCount(p);
  if (need > 0) line.append(el('b', '', needsWords(need)));
  if (p.line) line.append(document.createTextNode(need > 0 ? ` · ${p.line}` : p.line));
  body.append(line);
  if (p.here > 0) {
    const here = el('span', 'sdk-space-here');
    here.append(el('span', 'sdk-dot'));
    const faces = (p.faces || []).slice(0, 3);
    if (faces.length) {
      const stack = el('span', 'sdk-avatar-stack');
      for (const f of faces) stack.append(el('span', 'sdk-avatar sdk-avatar-20', f));
      here.append(stack);
    } else here.append(document.createTextNode(String(p.here)));
    body.append(here);
  }
  a.append(cover, body);
  li.append(a);
  return li;
}

// One deck row: an <li> holding one link (the column keeps its rows by id and moves them, so it draws them one at a time).
export function drawSpaceDeckRow(p, opts = {}) {
  const li = el('li', 'sdk-space-deck-row');
  if (TONES.includes(p.tone)) li.dataset.tone = p.tone;
  li.dataset.spaceId = p.id;
  const a = link('sdk-space-deck-link', p, opts);
  const text = hidden(el('span', 'sdk-space-deck-text'));
  text.append(el('span', 'sdk-space-deck-name', p.name), el('span', 'sdk-space-deck-line', p.line || ''));
  a.append(drawSpaceMark(p, { size: 'sm' }), text);
  if (needCount(p) > 0) a.append(hidden(el('span', 'sdk-dot sdk-space-deck-dot')));
  else if (p.here > 0) { const d = hidden(el('span', 'sdk-dot sdk-space-deck-dot')); d.dataset.here = ''; a.append(d); }
  li.append(a);
  return li;
}

// ---- the deck's spreading ----
// It spreads on hover, on keyboard focus inside it and on one tap on touch, and folds when the pointer leaves, focus leaves or the person
// taps elsewhere. The row under the pointer (or with focus) keeps its place on screen: the rows above it move up and the rows below it
// move down, and the column's scroll is moved in the same frames by however far the row would have drifted.
const lastRow = new WeakMap(); // deck -> the row last under the pointer
const decks = new Set(); // every deck drawn that is still on the page (for the tap elsewhere)
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function scrollerOf(el0) {
  for (let n = el0.parentElement; n; n = n.parentElement) {
    const o = getComputedStyle(n).overflowY;
    if (o === 'auto' || o === 'scroll') return n;
  }
  return document.scrollingElement;
}

export function setDeckOpen(deck, on, anchorRow) {
  if (deck.classList.contains('is-open') === on) return;
  const sc = scrollerOf(deck);
  const rows = deck.querySelectorAll('.sdk-space-deck-row');
  const a = anchorRow || lastRow.get(deck) || rows[0];
  const step = deck.classList.contains('is-folded') ? 20 : 28; // how far each row moves apart when it spreads
  // Room to scroll by what the rows above push down. A list shorter than its scroller has no room at all, so it is given a
  // scroller's height more while the deck is spread (the anchored row would otherwise move on screen).
  if (on) {
    const short = Boolean(sc) && sc !== document.scrollingElement && sc.scrollHeight <= sc.clientHeight;
    deck.style.marginBottom = `${(rows.length - 1) * step + 8 + (short ? sc.clientHeight : 0)}px`;
  }
  const top0 = a ? a.getBoundingClientRect().top : 0;
  deck.classList.toggle('is-open', on);
  const fix = () => { if (a && sc) sc.scrollTop += a.getBoundingClientRect().top - top0; };
  if (reduced()) {
    fix();
    if (!on) deck.style.marginBottom = '';
    return;
  }
  const t0 = performance.now();
  (function frame() {
    fix();
    if (performance.now() - t0 < 380) requestAnimationFrame(frame);
    else if (!on) deck.style.marginBottom = '';
  })();
}

const keyboardIn = (deck) => deck.contains(document.activeElement) && document.activeElement.matches(':focus-visible');
let tapBound = false;
function bindTapElsewhere() {
  if (tapBound) return;
  tapBound = true;
  document.addEventListener('pointerdown', (ev) => {
    for (const d of [...decks]) {
      if (!d.isConnected) { decks.delete(d); continue; }
      if (d.classList.contains('is-open') && !d.contains(ev.target) && !keyboardIn(d)) setDeckOpen(d, false);
    }
  }, true);
}

function bindDeck(deck) {
  decks.add(deck);
  bindTapElsewhere();
  const rowOf = (n) => (n && n.closest ? n.closest('.sdk-space-deck-row') : null);
  let touchFirst = false;
  deck.addEventListener('pointerover', (ev) => { const r = rowOf(ev.target); if (r) lastRow.set(deck, r); });
  deck.addEventListener('pointerenter', (ev) => {
    if (ev.pointerType === 'touch') return;
    setDeckOpen(deck, true, rowOf(document.elementFromPoint(ev.clientX, ev.clientY)));
  });
  deck.addEventListener('pointerleave', (ev) => {
    if (ev.pointerType === 'touch' || keyboardIn(deck)) return;
    setDeckOpen(deck, false);
  });
  deck.addEventListener('focusin', (ev) => { if (ev.target.matches(':focus-visible')) setDeckOpen(deck, true, rowOf(ev.target)); });
  deck.addEventListener('focusout', (ev) => {
    if (!deck.contains(ev.relatedTarget) && !deck.matches(':hover')) setDeckOpen(deck, false, rowOf(ev.target));
  });
  // On touch the first tap spreads the deck; a tap on a spread row opens that project.
  deck.addEventListener('pointerdown', (ev) => { touchFirst = ev.pointerType === 'touch' && !deck.classList.contains('is-open'); });
  deck.addEventListener('click', (ev) => {
    if (!touchFirst) return;
    touchFirst = false;
    ev.preventDefault();
    ev.stopPropagation();
    setDeckOpen(deck, true, rowOf(ev.target));
  }, true);
}

// The deck: a <ul> named by `label` ("Other projects"), one row each. `folded` draws the 56px column's initials.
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
