// One state of the shared phone pieces (phone-pieces.html), drawn inside a frame on the Prototype page (prototype-phone-pieces.js).
// Design-process only: nothing here ships (plan-phone-experience.md, step 5: "drawn for Thomas in the design system first, then built in the
// SDK"). The pieces: the full-screen sheet, the bottom sheet, the action bar (one primary action, and More for the rest), the offline banner
// and the "Not sent" state. Built from what the product and the Phone section already draw: the sheet's bar (.ph-sheet-bar), the action rows
// (.ph-action), the tab bar (.sdk-tabbar), the call strip (.ph-strip), the banner (.sdk-banner, the Toasts and banners block of system.css),
// the form standard (.sdk-form, .sdk-field) and buttons. Approved 2026-12-20 and built: the action bar (.sdk-actionbar), the bottom sheet
// (.sdk-bottom-sheet), the banner edge to edge (.sdk-banner-full) and Not sent (.message-unsent) are system.css's own classes here, so this
// page shows the product's pieces; prototype-phone-pieces.css keeps only the frame and the phone's safe areas the frame cannot give.
const D = document;
const root = D.getElementById('pps');
const q = new URLSearchParams(location.search);
const THEMES = ['chameleon', 'strong-coffee', 'calming-teal', 'burnt-orange'];
const STATES = ['sheet-long', 'sheet-edit', 'sheet-failed', 'bottom-actions', 'bottom-long', 'bottom-ask', 'bar-one', 'bar-more', 'bar-call', 'offline', 'offline-age', 'online', 'not-sent'];
const state = STATES.includes(q.get('state')) ? q.get('state') : 'sheet-long';

if (THEMES.includes(q.get('theme'))) D.getElementById('pps-theme-css').href = `themes/${q.get('theme')}.css`;
D.documentElement.dataset.themeMode = q.get('mode') === 'light' ? 'light' : 'dark';
D.documentElement.classList.add('ph-compact'); // the touch sizes (44px buttons and fields, 16px field text), as on the Phone section's screen

const el = (tag, cls, attrs = {}, kids = []) => {
  const e = D.createElement(tag);
  if (cls) e.className = cls;
  for (const [k, v] of Object.entries(attrs)) { if (v === false || v == null) continue; if (k === 'text') e.textContent = v; else e.setAttribute(k, v === true ? '' : String(v)); }
  e.append(...kids.filter(Boolean));
  return e;
};
const ico = (name) => el('i', `fa-solid fa-${name} fa-fw`, { 'aria-hidden': 'true' });
const iconBtn = (name, label, cls = '') => el('button', `sdk-icon-btn ${cls}`.trim(), { type: 'button', 'aria-label': label, title: label }, [ico(name)]);
const textBtn = (label, cls = '', icon = null) => el('button', `btn ${cls}`.trim(), { type: 'button' }, [icon ? ico(icon) : null, el('span', '', { text: label })]);
const avatar = (ini) => el('span', 'sdk-avatar sdk-avatar-24', { 'aria-hidden': 'true' }, [el('span', 'sdk-avatar-ini', { text: ini })]);

// ---- the space behind (top bar, Itinerary's day, the bottom bar) ----
const STOPS = [
  ['mug-hot', 'Breakfast at Manteigaria', '8:30'], ['building-columns', 'Tile Museum', '10:00'], ['utensils', 'Lunch in Alfama', '12:30'],
  ['train-tram', 'Tram 28 to Graça', '14:00'], ['binoculars', 'Miradouro da Senhora do Monte', '15:00'], ['wine-glass', 'Port tasting', '17:30'],
  ['bowl-food', 'Dinner at Taberna da Rua', '20:00'],
];
function topBar() {
  return el('header', 'ph-top', {}, [
    el('h1', 'ph-space', { text: 'Lisbon in autumn' }),
    el('button', 'ph-online', { type: 'button', 'aria-label': '3 people online' }, [ico('user-group'), el('span', '', { text: '3' })]),
    el('span', 'ph-grow'),
    el('button', 'btn btn-primary ph-callbtn is-join', { type: 'button', 'aria-label': 'Join the call' }, [ico('phone'), el('span', '', { text: 'Join' })]),
    iconBtn('ellipsis-vertical', 'Menu', 'btn-quiet'),
  ]);
}
function dayView() {
  const list = el('ul', 'ph-list');
  for (const [icon, name, time] of STOPS) {
    list.append(el('li', '', {}, [el('button', 'ph-row', { type: 'button' }, [el('span', 'ph-row-icon', {}, [ico(icon)]), el('span', 'ph-row-name', { text: name }), el('span', 'ph-row-tag', { text: time })])]));
  }
  return el('main', 'ph-view pps-view', { 'aria-label': 'Itinerary' }, [el('p', 'ph-more-head', { text: 'Mon 26 Oct' }), list]);
}
const PLACES = [['chat', 'Chat', 'comments', 2], ['travel', 'Itinerary', 'map-location-dot', 0], ['calendar', 'Calendar', 'calendar', 1], ['maps', 'Map', 'map', 0], ['more', 'More', 'bars', 4]];
// The space's bottom bar, drawn as A (the switcher at the end) only to place the pieces above it; where the switcher sits is question 26.
function bottomBar() {
  return el('nav', 'sdk-tabbar ph-bar', { 'aria-label': 'Places' }, PLACES.map(([id, name, icon, n]) => el('button', 'sdk-tabbar-tab', { type: 'button', 'aria-current': id === 'travel' ? 'page' : false, 'aria-label': n ? `${name}, ${n} new` : name }, [
    el('span', 'sdk-tabbar-glyph', {}, [ico(icon), n ? el('span', 'sdk-badge-micro', { 'aria-hidden': 'true', text: String(n) }) : null]), el('span', 'sdk-tabbar-label', { text: name }),
  ])));
}
function callStrip() {
  return el('div', 'ph-strip', { role: 'group', 'aria-label': 'The call' }, [
    el('button', 'ph-strip-who', { type: 'button', 'aria-label': 'Show the call' }, [avatar('SO'), el('span', 'ph-strip-words', {}, [el('strong', '', { text: 'Sam Okafor' }), el('span', 'ph-muted', { text: 'is talking' })])]),
    iconBtn('microphone', 'Mute'), iconBtn('phone-slash', 'Hang up', 'btn-danger solid'),
  ]);
}

// ---- the action bar (system.css .sdk-actionbar): one primary action, and More for the rest ----
function actionBar(primary, { more = false, foot = false, icon = 'plus' } = {}) {
  const kids = [textBtn(primary, 'btn-primary', icon)];
  if (more) { const m = iconBtn('ellipsis', 'More actions', 'sdk-actionbar-more'); m.setAttribute('aria-haspopup', 'menu'); kids.push(m); }
  return el('div', `sdk-actionbar${foot ? ' sdk-actionbar-foot' : ''}`, { role: 'group', 'aria-label': 'Actions' }, kids);
}

// ---- the offline banner (system.css .sdk-banner-full; in the product window.hostOffline draws it): full width under the top bar ----
function banner(kind, icon, words, action) {
  const text = el('span', 'sdk-banner-text');
  for (const w of words) text.append(typeof w === 'string' ? D.createTextNode(w) : el('b', '', { text: w.b }));
  return el('div', 'sdk-banner sdk-banner-full', { 'data-kind': kind, role: kind === 'ok' ? 'status' : 'alert' }, [el('span', 'sdk-banner-icon', { 'aria-hidden': 'true' }, [ico(icon)]), text, action ? textBtn(action, 'btn-small sdk-banner-action') : null]);
}
const OFFLINE = () => banner('warn', 'wifi', [{ b: 'You\'re offline.' }, ' Changes will not be saved until you\'re back.']);
// The words decided (plan-phone-app.md, decision 15) and the order hostOffline says them in: the plan's sentence, then the page's age.
const OFFLINE_AGE = () => banner('warn', 'wifi', [{ b: 'You\'re offline.' }, ' Changes will not be saved until you\'re back. This is what you saw 5 minutes ago.']);
const ONLINE = () => banner('ok', 'check', [{ b: 'Back online.' }]);

// ---- the full-screen sheet (in the product, host.ui.editor's dialog, full screen on a phone): the bar pinned at the top, the body scrolls, an optional foot pinned at the bottom ----
function fullSheet(title, left, right, body, { foot = null, under = null, label = title } = {}) {
  const bar = el('header', 'ph-sheet-bar', {}, [left, el('h2', 'ph-sheet-title', { text: title, tabindex: '-1' }), right]);
  const scroller = el('div', 'ph-sheet-body pps-sheet-body', {}, [body]);
  return el('section', `ph-sheet pps-sheet${foot ? ' has-foot' : ''}`, { role: 'dialog', 'aria-modal': 'true', 'aria-label': label }, [bar, under, scroller, foot]);
}
function stopFacts() {
  const facts = el('dl', 'ph-facts', {}, [
    el('dt', '', { text: 'Day' }), el('dd', '', { text: 'Mon 26 Oct' }), el('dt', '', { text: 'Time' }), el('dd', '', { text: '10:00 to 12:00' }),
    el('dt', '', { text: 'Where' }), el('dd', '', { text: 'Museu Nacional do Azulejo, Rua da Madre de Deus 4' }), el('dt', '', { text: 'Cost' }), el('dd', '', { text: '$24.00 for two' }),
  ]);
  const notes = [
    'Book ahead online; the queue at the door is long after ten. The tile workshop is on the first floor and takes about an hour.',
    'The chapel of Madre de Deus is part of the visit. Photos are allowed without a flash.',
    'The café in the cloister serves lunch until three, so we could stay and skip the walk to Alfama if it rains.',
    'Bus 759 stops outside; a taxi from the hotel is about ten minutes.',
  ];
  const who = el('ul', 'ph-list pps-people', {}, ['Mia Alvarez', 'Sam Okafor', 'Ana Costa', 'Ben Hart'].map((n) => el('li', 'pps-person', {}, [avatar(n.split(' ').map((p) => p[0]).join('')), el('span', '', { text: n })])));
  return el('div', 'pps-read', {}, [facts, el('h3', 'pps-sub', { text: 'Notes' }), ...notes.map((t) => el('p', 'pps-p', { text: t })), el('h3', 'pps-sub', { text: 'Going' }), who]);
}
function stopForm() {
  const f = (label, control, hint) => el('label', 'sdk-field', {}, [el('span', 'sdk-label', { text: label }), control, hint ? el('span', 'sdk-hint', { text: hint }) : null]);
  return el('form', 'sdk-form', { novalidate: true }, [
    f('Name', el('input', '', { type: 'text', value: 'Tile Museum', enterkeyhint: 'next' })),
    f('Day', el('input', '', { type: 'date', value: '2026-10-26' })),
    f('Starts', el('input', '', { type: 'time', value: '10:30' })),
    f('Ends (optional)', el('input', '', { type: 'time', value: '12:00' })),
    f('Cost (optional)', el('input', '', { type: 'text', inputmode: 'decimal', value: '24.00', enterkeyhint: 'next' })),
    f('Where (optional)', el('input', '', { type: 'text', value: 'Museu Nacional do Azulejo', enterkeyhint: 'next' })),
    f('Notes (optional)', el('textarea', '', { rows: 4 }), 'Only people on this trip see this.'),
  ]);
}
const readSheet = () => fullSheet('Tile Museum', iconBtn('chevron-left', 'Back', 'btn-quiet'), iconBtn('ellipsis-vertical', 'More', 'btn-quiet'), stopFacts(), { foot: actionBar('Edit', { more: true, foot: true, icon: 'pen' }) });
const editSheet = (under) => fullSheet('Edit a stop', textBtn('Cancel', 'btn-quiet'), textBtn('Save', 'btn-primary'), stopForm(), { under });

// ---- the bottom sheet (system.css .sdk-bottom-sheet): a grip, the title pinned, the Menus family's rows scroll, Cancel pinned at the foot ----
function bottomSheet(title, body, foot, { long = false, alert = false } = {}) {
  const sheet = el('section', `sdk-bottom-sheet${long ? ' sdk-bottom-sheet-long' : ''}`, { role: alert ? 'alertdialog' : 'dialog', 'aria-modal': 'true', 'aria-label': title }, [
    el('h2', 'sdk-bottom-sheet-title', { text: title, tabindex: '-1' }), body, el('div', 'sdk-bottom-sheet-foot', {}, foot),
  ]);
  return el('div', 'ph-sheet-layer', {}, [el('div', 'ph-scrim'), sheet]);
}
function actionRows(rows, role = 'menu', label = '') {
  const list = el('div', 'sdk-bottom-sheet-list', { role: 'menu', 'aria-label': label });
  for (const r of rows) {
    if (r.divider) { list.append(el('div', 'sdk-menu-sep', { role: 'separator' })); continue; }
    list.append(el('button', `sdk-menu-item${r.danger ? ' danger' : ''}`, { type: 'button', role: role === 'menu' ? 'menuitem' : 'menuitemradio', 'aria-checked': role === 'menu' ? false : String(Boolean(r.on)) }, [
      el('span', 'sdk-menu-icon', {}, [ico(r.icon)]), el('span', 'sdk-menu-label', { text: r.label }), r.tag ? el('span', 'sdk-menu-hint', { text: r.tag }) : null, r.on ? ico('check') : null,
    ]));
  }
  return list;
}
const cancel = () => [textBtn('Cancel')];
const MORE_ROWS = [
  { icon: 'clock', label: '30 minutes earlier' }, { icon: 'clock', label: '30 minutes later' }, { icon: 'calendar-day', label: 'Move to another day' },
  { icon: 'share-nodes', label: 'Share' }, { icon: 'copy', label: 'Copy link' }, { divider: true }, { icon: 'trash', label: 'Delete', danger: true },
];
function daysSheet() {
  const days = [];
  const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const COUNTS = [0, 0, 0, 3, 5, 2, 4, 6, 3, 4, 2, 5, 0, 0];
  for (let i = 0; i < 14; i += 1) { // Mon 19 Oct to Sun 1 Nov; the trip is 22 to 31
    const d = new Date(2026, 9, 19 + i);
    const travel = i === 3 || i === 12;
    const n = COUNTS[i];
    days.push({ icon: 'calendar-day', label: `${WD[i % 7]} ${d.getDate()} ${d.getMonth() === 9 ? 'Oct' : 'Nov'}`, tag: travel ? 'Travel day' : n ? `${n} ${n === 1 ? 'stop' : 'stops'}` : 'Free', on: i === 7 });
  }
  days.push({ divider: true }, { icon: 'inbox', label: 'Not on a day' });
  return bottomSheet('Move Tile Museum to', actionRows(days, 'menu-radio', 'Days'), cancel(), { long: true });
}

// ---- Chat, with a message that was not sent (system.css: the Chat block's .message, data-unsent and .message-unsent) ----
function message(name, ini, time, words, { own = false, unsent = false } = {}) {
  const body = el('div', 'message-body text', {}, [el('p', '', { text: words })]);
  if (unsent) body.append(el('div', 'message-unsent', {}, [el('span', 'message-unsent-word', {}, [ico('circle-exclamation'), el('span', '', { text: 'Not sent' })]), textBtn('Send again', 'btn-small', 'rotate-right')]));
  return el('div', `message${own ? ' own' : ''}`, { 'data-unsent': unsent || null }, [
    el('div', 'message-head', {}, [el('span', 'message-head-side', {}, [el('span', 'message-portrait', { 'aria-hidden': 'true', text: ini }), el('span', 'message-name', { text: name }), el('span', 'message-dash', { 'aria-hidden': 'true', text: '–' }), el('span', 'message-when', { text: time })])]),
    body,
  ]);
}
function chatView() {
  const msgs = el('div', 'ph-msgs', { role: 'log', 'aria-label': 'Messages' }, [
    message('Sam Okafor', 'S', '9:12', 'Tram 28 is packed, walking instead.'),
    message('Ana Costa', 'A', '9:14', 'Meet at the museum door at ten?'),
    message('Mia Alvarez', 'M', '9:20', 'Yes, see you there. I have the tickets.', { own: true, unsent: true }),
  ]);
  const field = el('textarea', 'ph-compose-field', { rows: 1, placeholder: 'Send a message', 'aria-label': 'Message', enterkeyhint: 'send' });
  return el('main', 'ph-view', { 'aria-label': 'Chat' }, [el('section', 'ph-chat', {}, [msgs, el('div', 'ph-compose', {}, [field, el('button', 'btn btn-primary ph-send', { type: 'button' }, [ico('paper-plane'), el('span', '', { text: 'Send' })])])])]);
}

// ---- the states ----
function draw() {
  const page = [];
  const layers = [];
  let scroll = null; // [selector, px]: a long body drawn part way down, so the pinned parts show over it
  const space = (view, { action = null, strip = false, under = null } = {}) => page.push(topBar(), under, view, action, strip ? callStrip() : null, bottomBar());
  switch (state) {
    case 'sheet-long': space(dayView()); layers.push(readSheet()); scroll = ['.pps-sheet-body', 220]; break;
    case 'sheet-edit': space(dayView()); layers.push(editSheet()); scroll = ['.pps-sheet-body', 120]; break;
    case 'sheet-failed': space(dayView(), { under: OFFLINE() }); layers.push(editSheet(banner('danger', 'circle-exclamation', [{ b: 'Not saved.' }, ' You\'re offline. Your changes are kept here.'], 'Try again'))); break;
    case 'bottom-actions': space(dayView(), { action: actionBar('Add a stop', { more: true }) }); layers.push(bottomSheet('Tile Museum', actionRows([{ icon: 'pen', label: 'Edit' }, ...MORE_ROWS], 'menu', 'Tile Museum'), cancel())); break;
    case 'bottom-long': space(dayView()); layers.push(daysSheet()); scroll = ['.sdk-bottom-sheet-list', 200]; break;
    case 'bottom-ask': space(dayView()); layers.push(editSheet()); layers.push(bottomSheet('Discard your changes?', el('p', 'sdk-bottom-sheet-text', { text: 'Your changes to Tile Museum will be lost.' }), [textBtn('Keep editing'), textBtn('Discard', 'btn-danger solid')], { alert: true })); break;
    case 'bar-one': space(dayView(), { action: actionBar('Add a stop') }); break;
    case 'bar-more': space(dayView(), { action: actionBar('Add a stop', { more: true }) }); break;
    case 'bar-call': space(dayView(), { action: actionBar('Add a stop', { more: true }), strip: true }); break;
    case 'offline': space(dayView(), { under: OFFLINE(), action: actionBar('Add a stop', { more: true }) }); break;
    case 'offline-age': space(dayView(), { under: OFFLINE_AGE(), action: actionBar('Add a stop', { more: true }) }); break;
    case 'online': space(dayView(), { under: ONLINE(), action: actionBar('Add a stop', { more: true }) }); break;
    case 'not-sent': space(chatView(), { under: OFFLINE() }); break;
    default: break;
  }
  const parts = page.filter(Boolean);
  if (layers.length) for (const p of parts) p.inert = true; // a sheet is open: nothing behind it takes focus or a tap
  for (let i = 0; i < layers.length - 1; i += 1) layers[i].inert = true; // only the top sheet is live
  root.replaceChildren(...parts, ...layers,
    el('div', 'pps-status', { 'aria-hidden': 'true' }, [el('span', '', { text: '9:41' }), el('span', '', {}, [ico('signal'), ico('wifi'), ico('battery-full')])]),
    el('div', 'pps-home', { 'aria-hidden': 'true' }));
  if (state === 'not-sent') { const m = root.querySelector('.ph-msgs'); m.scrollTop = m.scrollHeight; }
  if (scroll) { const s = root.querySelector(scroll[0]); if (s) { s.scrollTop = scroll[1]; s.toggleAttribute('data-scrolled', true); } }
}
draw();
