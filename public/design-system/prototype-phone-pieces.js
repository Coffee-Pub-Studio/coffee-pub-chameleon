// The Phone pieces section of the Prototype (plan-phone-experience.md, step 5; plan-phone-app.md, "Left to build", step 1): the shared
// full-screen sheet, bottom sheet, action bar, offline banner and "Not sent", drawn for Thomas to approve before any of it is built into the
// SDK. Thomas approved them on 2026-12-20 (plan-phone-app.md, decisions 15 to 21) and they are built: each frame draws with system.css's own
// pieces (.sdk-actionbar, .sdk-bottom-sheet, .sdk-banner-full, .message-unsent). Each state is phone-pieces.html in a 390 by 844 frame, a real viewport, once in light and once in dark (the Mode switch shows one or
// both); the page's Theme switch reaches every frame. Design-process only: nothing here ships.
const D = document;
const W = 390;
const H = 844;
const GROUPS = [
  ['The full-screen sheet', 'A stop, a task or a note to read, a form, quick add. It covers the screen; the bar with Back, the title and More stays at the top, the body scrolls, and an action bar can stay at the foot. Built from the editor window (host.ui.editor), which is a full-screen sheet on a phone today.', [
    ['sheet-long', 'A long body, scrolled', 'Drawn part way down: the bar stays at the top with a hairline once scrolled, Edit and More stay at the foot above the safe area.'],
    ['sheet-edit', 'Editing', 'Cancel and Save in the bar, so Save stays in reach with the keyboard up (the keyboard is drawn in the Phone section: Edit, keyboard up).'],
    ['sheet-failed', 'Not saved', 'A save that fails keeps the sheet open with the reason and Try again under the bar. Nothing typed is lost.'],
  ]],
  ['The bottom sheet', 'Menus, pickers, a question. It rises from the foot over a dimmed screen; the grip says it can be swiped down, and a tap outside or Cancel closes it too. The menu sheet the kind picker already uses, made the shared one.', [
    ['bottom-actions', 'Actions', 'What More opens: the stop\'s actions in 48px rows, Delete last and apart.'],
    ['bottom-long', 'A long list', 'It stops under the top bar so you still see where you are. The title and Cancel stay, the list scrolls (drawn part way down; the current day is ticked).'],
    ['bottom-ask', 'Ask first', 'Back or Cancel on a sheet with changes asks before anything is lost.'],
  ]],
  ['The action bar', 'The one main thing to do on a view, the full width, where the thumb is. Everything else goes under More, which opens the bottom sheet. It sits above the call strip and the bottom bar. The bottom bar is drawn as A only to show what sits on it; where its switcher goes is still question 26.', [
    ['bar-one', 'One action', 'A view with one thing to add shows only that.'],
    ['bar-more', 'One action and More', 'The rest of the view\'s actions behind More (the Actions sheet above).'],
    ['bar-call', 'In the call', 'The order from the top: the view, the action bar, the call strip, the bottom bar.'],
  ]],
  ['Offline and Not sent', 'One banner under the top bar while the page is offline, from the phone\'s offline event or a failed request. It goes with "Back online." for three seconds. What you were looking at stays on screen.', [
    ['offline', 'Offline, the plan\'s words', '"You\'re offline. Changes will not be saved until you\'re back." (plan-phone-experience, decision 15).'],
    ['offline-age', 'Offline, with how old the page is', 'The same, saying when the page last heard from the server. Nothing is cached: it is the page already open.'],
    ['online', 'Back online', 'Shown for three seconds, then gone; the page fetches what changed.'],
    ['not-sent', 'A message not sent', 'In Chat: the message stays at the end of the list, marked Not sent, with Send again.'],
  ]],
];
const QUESTIONS = [
  ['The offline banner: the plan\'s sentence alone, or with how old the page is ("This is what you saw 5 minutes ago.")?', 'With the age. It tells you whether what you see can be trusted (principle 11) and needs no cache: the page is already open.'],
  ['The banner: the full width under the top bar (drawn), or inset with rounded corners like a page banner?', 'The full width. It is about the whole screen, not one part of it, and it takes less height.'],
  ['The action bar\'s More: an icon button (three dots, drawn) or a word?', 'The icon, named "More actions" for a screen reader. The primary action keeps the width.'],
  ['A full-screen sheet that only shows a stop or a task: Edit at the foot (drawn) or in the top bar?', 'At the foot, where the thumb is. When editing, Save moves to the top bar as the plan says, so it stays above the keyboard.'],
  ['The bottom sheet keeps a Cancel button even though a swipe and a tap outside close it?', 'Yes. It is the one way that is plain to see, to a screen reader and to one hand.'],
  ['A long bottom sheet stops under the top bar (drawn) or fills the screen?', 'Under the top bar, so you see what it is over. Anything taller than that is a full-screen sheet.'],
  ['The plan says a failed Chat message "stays in the box marked Not sent". At the end of the list (drawn) or back in the typing box?', 'At the end of the list, where it was sent, as phones\' own messaging apps do; the typing box stays free.'],
];
const MODES = [['both', 'Both'], ['light', 'Light'], ['dark', 'Dark']];
const q = new URLSearchParams(location.search);
let mode = MODES.some(([id]) => id === q.get('ppsmode')) ? q.get('ppsmode') : 'both';

const el = (tag, cls, attrs = {}, kids = []) => {
  const e = D.createElement(tag);
  if (cls) e.className = cls;
  for (const [k, v] of Object.entries(attrs)) { if (v == null) continue; if (k === 'text') e.textContent = v; else e.setAttribute(k, String(v)); }
  e.append(...kids.filter(Boolean));
  return e;
};

const main = D.getElementById('pp-main');
const sec = el('section', 'pp-group phf', { id: 'pp-pieces', 'aria-labelledby': 'pp-pieces-name' });
const tools = el('div', 'phf-tools');
const box = el('div', 'mf-switch', { role: 'radiogroup', 'aria-label': 'Light or dark frames' });
tools.append(el('div', 'phf-tool', {}, [el('span', 'phf-tool-label', { text: 'Frames' }), box]));
const body = el('div', 'ppf-body phf');
sec.append(
  el('h2', 'pp-group-name', { id: 'pp-pieces-name', text: 'Phone: sheets, the action bar and offline' }),
  el('p', 'pp-state-note', { text: 'The shared phone pieces (plan step 5), approved on 20 December and built into the design system: each frame uses the real pieces. Each is drawn at 390 by 844 with a phone\'s safe areas (47px at the top, 34px at the foot), every control at least 44px. Light and dark side by side; Frames shows one.' }),
  tools, body,
);
const qs = el('div', 'phf-qs', {}, [el('h3', 'phf-qs-name', { text: 'Decided' }), el('p', 'phf-note', { text: 'Thomas took each recommendation on 20 December (plan-phone-app.md, decisions 15 to 21).' })]);
const ql = el('ol', 'phf-qlist');
for (const [ask, rec] of QUESTIONS) ql.append(el('li', '', {}, [el('strong', '', { text: ask }), el('span', '', { text: ` Decided: ${rec}` })]));
qs.append(ql);
sec.append(qs);
main.append(sec);

const theme = () => D.documentElement.dataset.ppTheme || 'chameleon';
function frame(state, name, m) {
  const u = new URL('phone-pieces.html', location.href);
  u.searchParams.set('theme', theme()); u.searchParams.set('mode', m); u.searchParams.set('state', state);
  const f = el('iframe', 'ppf-screen', { src: u.href, title: `${name}, ${m === 'light' ? 'light' : 'dark'}`, loading: 'lazy' });
  const dev = el('div', 'ppf-device', {}, [f]);
  dev.style.setProperty('--phf-w', `${W}px`); dev.style.setProperty('--phf-h', `${H}px`);
  return el('figure', 'phf-fig', {}, [dev, el('figcaption', 'phf-caption', { text: m === 'light' ? 'Light' : 'Dark' })]);
}
function build() {
  body.textContent = '';
  const modes = mode === 'both' ? ['light', 'dark'] : [mode];
  for (const [gname, gnote, states] of GROUPS) {
    const g = el('div', 'ppf-group', {}, [el('h3', 'ppf-group-name', { text: gname }), el('p', 'ppf-state-note', { text: gnote })]);
    for (const [id, name, note] of states) {
      g.append(el('div', 'ppf-state', { 'data-state': id }, [
        el('h4', 'ppf-state-name', { text: name }), el('p', 'ppf-state-note', { text: note }),
        el('div', 'phf-canvas', {}, [el('div', 'ppf-row', {}, modes.map((m) => frame(id, name, m)))]),
      ]));
    }
    body.append(g);
  }
}
function switches() {
  box.textContent = '';
  for (const [id, label] of MODES) {
    const b = el('button', 'mf-switch-btn', { type: 'button', role: 'radio', 'aria-checked': String(mode === id), tabindex: mode === id ? '0' : '-1' }, [el('span', '', { text: label })]);
    b.addEventListener('click', () => {
      mode = id; switches(); build(); box.querySelector('[aria-checked="true"]')?.focus();
      const u = new URL(location.href); u.searchParams.set('ppsmode', mode); history.replaceState(null, '', u);
    });
    box.append(b);
  }
}
switches();
build();
let shown = theme();
new MutationObserver(() => { if (theme() !== shown) { shown = theme(); build(); } }).observe(D.documentElement, { attributes: true, attributeFilter: ['data-pp-theme'] });
