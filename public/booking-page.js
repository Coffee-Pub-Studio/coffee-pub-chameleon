// The public pages of booking (documentation/plans/plan-booking-pages.md, step 5), drawn by shared.js for the two kinds the link door answers:
//   bookingPage(data, host)     a booking page's link (kind "booking-page"): who, how long, a month of days with free times in the VISITOR's
//                               time zone, a list of times, then the form (name, email, the page's questions) and Book. Then the confirmation:
//                               the time, the place, Add to calendar and the private link to change or cancel.
//   visitorBooking(data, host)  a visitor's own link (kind "booking"): the meeting, Move, Cancel, the calendar file, and plain words for a meeting
//                               that is cancelled or can no longer be changed here.
// `host` is shared.js's (or booking-embed.js's, on a person's own website, with `embed: true`): { token, api(path, opts), restart(notice?) }. No sign-in, no session, this site's own files only; every word from the
// server is written with textContent, never as HTML. The server's sentences (taken, reload, too many) are shown as they come.
//
// The rules the server keeps and this page follows: the form's Book is off for 3 seconds after the page's data arrived (the signed stamp must be
// that old); a "reload" answer fetches the data again and says so; the hidden field `website` is sent as it is (empty for a person).
import { h, fa, btn } from '/file-viewer-views.js';

const DAY = 86400000;
const WAIT_MS = 3100; // the server refuses a booking sooner than 3 s after the stamp was made
const RELOAD_WORDS = 'Reload the page';
const FALLBACK = 'That did not work. Check your connection and try again.';

// ---- days and times ----------------------------------------------------------------------------------------------------------------
const cache = new Map();
const formatter = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };
const dayOf = (ms, tz) => formatter(`d|${tz}`, () => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' })).format(new Date(ms));
const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const fmt = (ms) => new Date(ms).toISOString().slice(0, 10);
const addDays = (s, n) => fmt(parse(s) + n * DAY);
const monthStart = (s) => `${s.slice(0, 7)}-01`;
const nextMonth = (s) => fmt(Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)), 1));
const prevMonth = (s) => fmt(Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 2, 1));
const lastOfMonth = (s) => addDays(nextMonth(s), -1);
const weekday = (s) => (new Date(parse(s)).getUTCDay() + 6) % 7; // Monday is 0
const dayLong = (s) => formatter('long', () => new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })).format(new Date(parse(s)));
const monthTitle = (s) => formatter('month', () => new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', month: 'long', year: 'numeric' })).format(new Date(parse(s)));
const clock = (iso, tz) => formatter(`c|${tz}`, () => new Intl.DateTimeFormat(undefined, { timeZone: tz, hour: 'numeric', minute: '2-digit' })).format(new Date(iso));
const dateLong = (iso, tz) => formatter(`dl|${tz}`, () => new Intl.DateTimeFormat(undefined, { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })).format(new Date(iso));
const whenText = (start, end, tz) => `${dateLong(start, tz)}, ${clock(start, tz)} to ${clock(end, tz)}`;
const zoneWord = (tz) => String(tz).replace(/_/g, ' ');
const minutesWord = (n) => (n % 60 === 0 ? `${n / 60} ${n === 60 ? 'hour' : 'hours'}` : `${n} minutes`);

function browserZone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
}
function zoneNames(...extra) {
  let all = [];
  try { all = Intl.supportedValuesOf('timeZone'); } catch { /* an older browser: the zones we know of */ }
  return [...new Set([...all, ...extra.filter(Boolean), 'UTC'])].sort((a, b) => a.localeCompare(b));
}
const headers = { 'Content-Type': 'application/json' };
async function said(res) {
  const body = await res.json().catch(() => ({}));
  return body && typeof body === 'object' ? body : {};
}
const failed = (res, body) => body.error || (res.status === 429 ? 'Too many tries. Wait a while and try again.' : FALLBACK);

// ---- small pieces ------------------------------------------------------------------------------------------------------------------
let ids = 0;
const uid = (p) => { ids += 1; return `bk-${p}-${ids}`; };
function field(label, control, { hint = '', optional = false } = {}) {
  const box = h('div', 'sdk-field bk-field');
  const lab = h('label', 'sdk-label', label);
  control.id = control.id || uid('f');
  lab.htmlFor = control.id;
  if (optional) lab.append(' ', h('span', 'sdk-optional', '(optional)'));
  const note = h('span', 'sdk-error', '');
  note.id = uid('e');
  note.setAttribute('role', 'alert');
  box.append(lab, control);
  if (hint) box.append(h('span', 'sdk-hint', hint));
  box.append(note);
  box.mark = (text) => {
    note.textContent = text || '';
    if (text) control.setAttribute('aria-invalid', 'true'); else control.removeAttribute('aria-invalid');
    if (text) control.setAttribute('aria-describedby', note.id); else control.removeAttribute('aria-describedby');
  };
  return box;
}
// A line the person reads: a place may be a call link they paste; a whole line that is an https address becomes a link, the rest is text.
function placeNode(text) {
  const box = h('div', 'bk-place');
  for (const line of String(text).split(/\r?\n/)) {
    const p = h('p', 'bk-line');
    const t = line.trim();
    let url = null;
    if (/^https:\/\/\S+$/i.test(t)) { try { url = new URL(t); } catch { url = null; } }
    if (url && url.protocol === 'https:') {
      const a = h('a', 'bk-link', t);
      a.href = url.href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      p.append(a);
    } else {
      p.textContent = line;
    }
    box.append(p);
  }
  return box;
}
function copyButton(input) {
  const b = btn('btn btn-small bk-copy', { label: 'Copy', icon: 'copy' });
  const word = b.querySelector('.fv-btn-word');
  b.addEventListener('click', async () => {
    let done = false;
    try { await navigator.clipboard.writeText(input.value); done = true; } catch { /* not allowed: select it so it can be copied by hand */ }
    if (!done) { input.focus(); input.select(); try { done = document.execCommand('copy'); } catch { done = false; } }
    word.textContent = done ? 'Copied' : 'Press Ctrl+C to copy';
    setTimeout(() => { word.textContent = 'Copy'; }, 2500);
  });
  return b;
}
function statusLine() {
  const el = h('p', 'bk-status');
  el.setAttribute('role', 'status');
  const set = (text, bad = false) => { el.textContent = text || ''; el.classList.toggle('is-bad', Boolean(bad)); if (bad) el.setAttribute('role', 'alert'); else el.setAttribute('role', 'status'); };
  return { el, set };
}
// The time zone choice: a plain list, the zone's name shown, changing it asks for the free times again.
function zoneControl(get, set, names) {
  const sel = h('select');
  for (const z of names) { const o = h('option', '', zoneWord(z)); o.value = z; sel.append(o); }
  sel.value = get();
  sel.addEventListener('change', () => set(sel.value));
  const box = field('Your time zone', sel);
  box.classList.add('bk-zone');
  box.sync = () => { if (![...sel.options].some((o) => o.value === get())) { const o = h('option', '', zoneWord(get())); o.value = get(); sel.append(o); } sel.value = get(); };
  return box;
}
// Book (or Move) is off until the stamp is old enough: arm() starts the wait, ready() says whether it is over.
function waiter(onChange) {
  let ready = false;
  let timer = null;
  return {
    arm() { ready = false; clearTimeout(timer); timer = setTimeout(() => { ready = true; onChange(); }, WAIT_MS); onChange(); },
    ready: () => ready,
  };
}

// ---- the picker: a month of days, then the times of the day chosen ----------------------------------------------------------------------
// Answers { el, start(), reset(), chosen() }. The free times come from `/slots` in the zone and length asked for; a day with none is off.
function picker({ api, get, ahead, onPick, onNote }) {
  const el = h('div', 'bk-split');
  const cal = h('div', 'bk-cal');
  const head = h('div', 'bk-month');
  const prev = btn('btn btn-quiet bk-nav', { icon: 'chevron-left', aria: 'Earlier month' });
  const next = btn('btn btn-quiet bk-nav', { icon: 'chevron-right', aria: 'Later month' });
  const title = h('h2', 'bk-month-title');
  title.setAttribute('aria-live', 'polite');
  head.append(prev, title, next);
  const grid = h('div', 'bk-grid');
  grid.setAttribute('role', 'group');
  const times = h('div', 'bk-times');
  const timesTitle = h('h3', 'bk-times-title');
  const timeList = h('div', 'bk-time-list');
  timeList.setAttribute('role', 'group');
  times.append(timesTitle, timeList);
  const empty = h('p', 'bk-empty');
  empty.hidden = true;
  cal.append(head, grid);
  el.append(cal, times, empty);

  let month = null;
  let day = null;
  let chosen = null;
  const days = new Map(); // YYYY-MM-DD -> [instant]
  const loaded = new Set(); // months asked for, in the zone and length they were asked in
  let token = 0; // answers to an old ask are dropped

  const today = () => dayOf(Date.now(), get().tz);
  const last = () => addDays(today(), ahead);
  const askKey = (m) => `${m}|${get().tz}|${get().length}`;

  async function load(m) {
    if (loaded.has(askKey(m))) return;
    const from = monthStart(m) < today() ? today() : monthStart(m);
    const to = lastOfMonth(m) > last() ? last() : lastOfMonth(m);
    if (from > to) { loaded.add(askKey(m)); return; }
    const mine = token;
    const res = await api(`/slots?from=${from}&to=${to}&length=${encodeURIComponent(get().length)}&tz=${encodeURIComponent(get().tz)}`, { headers: { Accept: 'application/json' } });
    const body = await said(res);
    if (mine !== token) return;
    if (!res.ok) throw Object.assign(new Error(failed(res, body)), { status: res.status });
    for (let d = from; d <= to; d = addDays(d, 1)) days.delete(d);
    for (const iso of body.slots || []) {
      const d = dayOf(Date.parse(iso), get().tz);
      if (!days.has(d)) days.set(d, []);
      days.get(d).push(iso);
    }
    loaded.add(askKey(m));
  }
  const firstFree = (m) => { for (let d = monthStart(m); d <= lastOfMonth(m); d = addDays(d, 1)) if ((days.get(d) || []).length) return d; return null; };

  function drawTimes() {
    timeList.replaceChildren();
    const list = day ? days.get(day) || [] : [];
    times.hidden = !day;
    if (!day) return;
    timesTitle.textContent = dayLong(day);
    for (const iso of list) {
      const b = h('button', 'bk-time', clock(iso, get().tz));
      b.type = 'button';
      b.dataset.start = iso;
      b.setAttribute('aria-pressed', iso === chosen ? 'true' : 'false');
      b.addEventListener('click', () => {
        chosen = iso;
        for (const x of timeList.children) x.setAttribute('aria-pressed', x.dataset.start === iso ? 'true' : 'false');
        onPick(iso);
      });
      timeList.append(b);
    }
  }
  function drawGrid() {
    title.textContent = monthTitle(month);
    prev.disabled = monthStart(month) <= monthStart(today());
    next.disabled = nextMonth(month) > last();
    grid.replaceChildren();
    for (const w of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) grid.append(h('span', 'bk-dow', w));
    for (let i = 0; i < weekday(monthStart(month)); i += 1) grid.append(h('span', 'bk-gap'));
    for (let d = monthStart(month); d <= lastOfMonth(month); d = addDays(d, 1)) {
      const n = (days.get(d) || []).length;
      const b = h('button', 'bk-day', String(Number(d.slice(8))));
      b.type = 'button';
      b.dataset.day = d;
      b.disabled = n === 0;
      b.setAttribute('aria-label', n ? `${dayLong(d)}, ${n} ${n === 1 ? 'time' : 'times'} free` : `${dayLong(d)}, nothing free`);
      if (d === day) { b.setAttribute('aria-pressed', 'true'); b.classList.add('is-on'); }
      b.addEventListener('click', () => { day = d; chosen = null; onPick(null); drawGrid(); drawTimes(); const first = timeList.querySelector('button'); if (first && window.matchMedia('(max-width: 640px)').matches) first.scrollIntoView({ block: 'nearest' }); });
      grid.append(b);
    }
  }
  async function show(m, keepDay) {
    month = m;
    await load(m);
    if (!keepDay || !(days.get(day) || []).length) { day = firstFree(m); chosen = null; onPick(null); }
    empty.hidden = true;
    drawGrid();
    drawTimes();
  }
  async function go(m) {
    try { await show(m, false); } catch (err) { onNote(err.message, true); }
  }
  prev.addEventListener('click', () => go(prevMonth(month)));
  next.addEventListener('click', () => go(nextMonth(month)));

  // From the first month, on to the first month with a free time, as far as the page looks ahead.
  async function start({ keepDay = false } = {}) {
    token += 1;
    loaded.clear();
    days.clear();
    onNote('');
    try {
      let m = monthStart(keepDay && day ? day : today());
      await load(m);
      for (let i = 0; i < 6 && !firstFree(m) && nextMonth(m) <= last(); i += 1) { m = nextMonth(m); await load(m); }
      if (!firstFree(m)) {
        month = monthStart(today());
        day = null;
        drawGrid();
        drawTimes();
        empty.hidden = false;
        empty.textContent = `Nothing is free in the next ${ahead} days.`;
        return;
      }
      await show(m, keepDay);
    } catch (err) {
      onNote(err.message, true);
    }
  }
  return {
    el,
    start,
    chosen: () => chosen,
    clear() { chosen = null; drawTimes(); },
    focus() { const b = grid.querySelector('.bk-day.is-on') || grid.querySelector('.bk-day:not(:disabled)'); if (b) b.focus(); },
  };
}

// ---- the booking page ------------------------------------------------------------------------------------------------------------------
export function bookingPage(data, host) {
  let tz = browserZone();
  let length = data.lengths[0];
  const names = zoneNames(tz, data.tz);
  const root = h('div', 'bk');
  document.title = data.title;

  const head = h('header', 'bk-head');
  const heading = h('h1', 'sh-title', data.title);
  heading.tabIndex = -1;
  head.append(heading, h('p', 'sh-by', `with ${data.showAs}`));
  if (data.description) head.append(h('p', 'bk-about', data.description));
  if (host.notice) { const n = h('p', 'bk-notice', host.notice); n.setAttribute('role', 'status'); head.append(n); }

  const card = h('section', 'bk-card');
  card.setAttribute('aria-label', 'Pick a time');
  const controls = h('div', 'bk-controls');
  let chips = null;
  if (data.lengths.length > 1) {
    const group = h('div', 'bk-chips');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'How long');
    for (const n of data.lengths) {
      const c = h('button', 'bk-chip', minutesWord(n));
      c.type = 'button';
      c.dataset.length = String(n);
      c.setAttribute('aria-pressed', n === length ? 'true' : 'false');
      c.addEventListener('click', () => {
        if (n === length) return;
        length = n;
        for (const x of group.children) x.setAttribute('aria-pressed', x.dataset.length === String(n) ? 'true' : 'false');
        again();
      });
      group.append(c);
    }
    chips = h('div', 'bk-length');
    chips.append(h('span', 'sdk-label', 'How long'), group);
    controls.append(chips);
  } else {
    controls.append(h('p', 'bk-length-one', `${minutesWord(length)}`));
  }
  const zone = zoneControl(() => tz, (z) => { tz = z; again(true); }, names);
  controls.append(zone);
  const note = statusLine();

  let chosen = null;
  const pick = picker({
    api: host.api, get: () => ({ tz, length }), ahead: data.ahead,
    onPick: (iso) => { chosen = iso; drawForm(); },
    onNote: (text, bad) => note.set(text, bad),
  });
  async function again(keepDay = false) {
    chosen = null;
    drawForm();
    await pick.start({ keepDay });
    zone.sync();
  }

  // The form: shown once a time is picked.
  const form = h('form', 'bk-form sdk-form');
  form.noValidate = true;
  form.hidden = true;
  const picked = h('p', 'bk-picked');
  picked.setAttribute('aria-live', 'polite');
  const name = h('input');
  name.type = 'text'; name.autocomplete = 'name'; name.maxLength = 100;
  const email = h('input');
  email.type = 'email'; email.autocomplete = 'email'; email.maxLength = 254; email.inputMode = 'email';
  const nameField = field('Your name', name);
  const emailField = field('Your email', email, { hint: 'Used for this meeting only.' });
  form.append(h('h2', 'bk-form-title', 'Your details'), picked, nameField, emailField);
  const asked = data.questions.map((q) => {
    const input = h(q.long ? 'textarea' : 'input');
    if (q.long) input.rows = 3; else input.type = 'text';
    input.maxLength = 1000;
    const f = field(q.label, input, { optional: !q.needed });
    form.append(f);
    return { q, input, f };
  });
  // The hidden field a person never sees; a program that fills every field fills this one and is turned away.
  const trapBox = h('div', 'bk-trap');
  trapBox.setAttribute('aria-hidden', 'true');
  const trap = h('input');
  trap.type = 'text'; trap.name = 'website'; trap.tabIndex = -1; trap.autocomplete = 'off';
  trapBox.append(trap);
  form.append(trapBox);
  const book = btn('btn btn-primary bk-book', { label: 'Book this time', icon: 'calendar-check' });
  book.type = 'submit';
  const wait = h('span', 'sdk-hint bk-wait', 'One moment, then you can book.');
  const actions = h('div', 'bk-actions');
  actions.append(book, wait);
  const formNote = statusLine();
  form.append(actions, formNote.el);

  let busy = false;
  const gate = waiter(() => syncBook());
  function syncBook() {
    book.disabled = busy || !chosen || !gate.ready();
    wait.hidden = gate.ready();
  }
  function drawForm() {
    form.hidden = !chosen;
    if (chosen) picked.textContent = `${whenText(chosen, new Date(Date.parse(chosen) + length * 60000).toISOString(), tz)} (${zoneWord(tz)})`;
    syncBook();
  }

  async function reloaded() {
    // The server wants the page loaded again: take its answer as it is now, and say so.
    try {
      const res = await host.api('', { headers: { Accept: 'application/json' } });
      const body = await said(res);
      if (res.ok && body.kind === 'booking-page') {
        const same = JSON.stringify([body.lengths, body.questions, body.ahead]) === JSON.stringify([data.lengths, data.questions, data.ahead]);
        if (!same) { host.restart('The page was reloaded because it changed. Pick a time again.'); return; }
        data.stamp = body.stamp;
        gate.arm();
        formNote.set('The page was reloaded. Check your details and press Book again in a moment.', true);
        return;
      }
      host.restart();
    } catch {
      formNote.set('The page could not be reloaded. Check your connection and try again.', true);
    }
  }
  function invalid(f, text) { f.mark(text); return f; }
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy || !chosen || !gate.ready()) return;
    nameField.mark(''); emailField.mark(''); for (const a of asked) a.f.mark('');
    const bad = [];
    if (!name.value.trim()) bad.push([name, invalid(nameField, 'Give your name.')]);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.value.trim())) bad.push([email, invalid(emailField, 'Give your email address, such as ana@example.com.')]);
    for (const a of asked) if (a.q.needed && !a.input.value.trim()) bad.push([a.input, invalid(a.f, `Answer "${a.q.label}".`)]);
    if (bad.length) { formNote.set(''); bad[0][0].focus(); return; }
    busy = true; syncBook(); formNote.set('Booking…');
    const answers = {};
    for (const a of asked) if (a.input.value.trim()) answers[a.q.id] = a.input.value;
    try {
      const res = await host.api('/book', { method: 'POST', headers, body: JSON.stringify({ start: chosen, length, name: name.value, email: email.value, answers, tz, stamp: data.stamp, website: trap.value }) });
      const body = await said(res);
      if (res.status === 201) { busy = false; confirmation(body); return; }
      if (res.status === 400 && String(body.error || '').includes(RELOAD_WORDS)) { busy = false; await reloaded(); syncBook(); return; }
      formNote.set(failed(res, body), true);
      if (res.status === 409) { chosen = null; drawForm(); await pick.start({ keepDay: true }); }
    } catch {
      formNote.set('The page could not be reached. Check your connection and try again.', true);
    }
    busy = false;
    syncBook();
  });

  // The confirmation.
  function confirmation(body) {
    const b = body.booking;
    const zoneName = zoneWord(tz);
    const out = h('div', 'bk');
    const top = h('header', 'bk-head');
    const h1 = h('h1', 'sh-title', 'You are booked.');
    h1.tabIndex = -1;
    top.append(h1, h('p', 'sh-by', `${b.title} with ${b.showAs}`));
    const sheet = h('section', 'bk-card bk-done');
    sheet.setAttribute('aria-label', 'Your meeting');
    const list = h('dl', 'bk-facts');
    const row = (k, v) => { const d = h('div', 'bk-fact'); d.append(h('dt', 'bk-fact-key', k)); const dd = h('dd', 'bk-fact-val'); if (typeof v === 'string') dd.textContent = v; else dd.append(v); d.append(dd); list.append(d); };
    row('When', `${whenText(b.start, b.end, tz)} (${zoneName})`);
    if (b.place) row('Where', placeNode(b.place));
    row('Name', name.value.trim());
    const cal = h('a', 'btn btn-primary bk-cta');
    cal.append(fa('calendar-plus'), h('span', 'fv-btn-word', 'Add to calendar'));
    cal.href = body.calendarFile;
    cal.setAttribute('download', 'meeting.ics');
    const manage = new URL(body.manage, location.origin).href;
    const mine = h('div', 'bk-private');
    mine.append(h('h2', 'bk-form-title', 'Change or cancel'));
    mine.append(h('p', 'bk-line', 'Keep this link. Anyone who has it can move or cancel this meeting. It is not sent by email.'));
    const addr = h('input', 'bk-address');
    addr.type = 'text'; addr.readOnly = true; addr.value = manage;
    addr.setAttribute('aria-label', 'Your private link');
    addr.addEventListener('focus', () => addr.select());
    const copyRow = h('div', 'bk-copy-row');
    copyRow.append(addr, copyButton(addr));
    const open = h('a', 'bk-link', 'Open it');
    open.href = body.manage;
    // On a person's own website (/embed/) the private link opens in a tab of its own: it is never framed.
    if (host.embed) { open.target = '_blank'; open.rel = 'noopener noreferrer'; }
    mine.append(copyRow, open);
    const calRow = h('div', 'bk-actions');
    calRow.append(cal);
    sheet.append(list, calRow, mine);
    out.append(top, sheet);
    host.show(out);
    document.title = 'Booked';
    h1.focus({ preventScroll: true });
  }

  card.append(controls, note.el, pick.el);
  root.append(head, card, form);
  host.show(root);
  // On a person's own website the page does not take the focus from theirs when it loads; after a reload it said why, it does.
  if (!host.embed || host.notice) heading.focus({ preventScroll: true });
  gate.arm();
  drawForm();
  pick.start();
  return root;
}

// ---- the visitor's own link ----------------------------------------------------------------------------------------------------------------
export function visitorBooking(data, host) {
  let tz = browserZone();
  const names = zoneNames(tz);
  const root = h('div', 'bk');
  document.title = `${data.title} with ${data.showAs}`;
  const head = h('header', 'bk-head');
  const heading = h('h1', 'sh-title', data.title);
  heading.tabIndex = -1;
  head.append(heading, h('p', 'sh-by', `with ${data.showAs}`));
  if (host.notice) { const n = h('p', 'bk-notice', host.notice); n.setAttribute('role', 'status'); head.append(n); }
  const card = h('section', 'bk-card');
  card.setAttribute('aria-label', 'Your meeting');
  const list = h('dl', 'bk-facts');
  const whenVal = h('dd', 'bk-fact-val');
  const when = h('div', 'bk-fact');
  when.append(h('dt', 'bk-fact-key', 'When'), whenVal);
  list.append(when);
  const paint = () => { whenVal.textContent = `${whenText(data.start, data.end, tz)} (${zoneWord(tz)})`; };
  paint();
  if (data.place) { const w = h('div', 'bk-fact'); w.append(h('dt', 'bk-fact-key', 'Where')); const dd = h('dd', 'bk-fact-val'); dd.append(placeNode(data.place)); w.append(dd); list.append(w); }
  if (data.name) { const w = h('div', 'bk-fact'); w.append(h('dt', 'bk-fact-key', 'Booked for'), h('dd', 'bk-fact-val', data.name)); list.append(w); }
  const zone = zoneControl(() => tz, (z) => { tz = z; paint(); }, names);
  card.append(list, zone);

  const say = statusLine();
  const more = h('div', 'bk-more');
  if (data.state !== 'booked') {
    head.append(h('p', 'bk-state', 'This meeting is cancelled.'));
    const who = data.cancelledBy === 'person' ? `${data.showAs} cancelled it.` : 'You cancelled it.';
    card.append(h('p', 'bk-line', who));
    if (data.note) { const n = h('div', 'bk-note'); n.append(h('span', 'sdk-label', `A note from ${data.showAs}`), h('p', 'bk-line', data.note)); card.append(n); }
    root.append(head, card);
    host.show(root);
    heading.focus({ preventScroll: true });
    return root;
  }

  const actions = h('div', 'bk-actions');
  const cal = h('a', 'btn bk-cta');
  cal.append(fa('calendar-plus'), h('span', 'fv-btn-word', 'Add to calendar'));
  cal.href = `/api/shared/${encodeURIComponent(host.token)}/calendar.ics`;
  cal.setAttribute('download', 'meeting.ics');
  actions.append(cal);
  let moveBtn = null;
  let cancelBtn = null;
  if (data.canMove) { moveBtn = btn('btn btn-primary', { label: 'Move', icon: 'calendar-days' }); actions.append(moveBtn); }
  if (data.canChange) { cancelBtn = btn('btn btn-danger', { label: 'Cancel meeting', icon: 'xmark' }); actions.append(cancelBtn); }
  card.append(actions);
  if (!data.canChange) card.append(h('p', 'bk-line bk-state', 'This meeting can no longer be changed here.'));
  else if (!data.canMove) card.append(h('p', 'bk-line bk-state', 'This meeting can no longer be moved here. You can still cancel it.'));
  card.append(say.el, more);
  root.append(head, card);
  host.show(root);
  heading.focus({ preventScroll: true });

  const closeMore = (to) => { more.replaceChildren(); actions.hidden = false; say.set(''); if (to) to.focus(); };
  const change = async (path, body, okNote) => {
    try {
      const res = await host.api(path, { method: 'POST', headers, body: JSON.stringify(body || {}) });
      const out = await said(res);
      if (res.ok) { host.restart(okNote); return true; }
      if (res.status === 400 && String(out.error || '').includes(RELOAD_WORDS)) { host.restart('The page was reloaded. Try again in a moment.'); return true; }
      say.set(failed(res, out), true);
      return out;
    } catch {
      say.set('The page could not be reached. Check your connection and try again.', true);
      return false;
    }
  };

  if (cancelBtn) {
    cancelBtn.addEventListener('click', () => {
      actions.hidden = true;
      const box = h('div', 'bk-confirm');
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', 'Cancel this meeting');
      const ask = h('p', 'bk-line bk-strong', 'Cancel this meeting?');
      const yes = btn('btn btn-danger', { label: 'Yes, cancel it' });
      const no = btn('btn', { label: 'Keep it' });
      const row = h('div', 'bk-actions');
      row.append(yes, no);
      box.append(ask, row);
      more.replaceChildren(box);
      no.focus();
      no.addEventListener('click', () => closeMore(cancelBtn));
      yes.addEventListener('click', async () => {
        yes.disabled = true;
        const r = await change('/cancel', {}, 'Your meeting is cancelled.');
        if (r !== true) yes.disabled = false;
      });
    });
  }

  if (moveBtn) {
    moveBtn.addEventListener('click', () => {
      actions.hidden = true;
      const moveBox = h('div', 'bk-move');
      moveBox.setAttribute('role', 'group');
      moveBox.setAttribute('aria-label', 'Move this meeting');
      moveBox.append(h('h2', 'bk-form-title', 'Pick another time'));
      let chosen = null;
      const go = btn('btn btn-primary', { label: 'Move to this time', icon: 'calendar-check' });
      const back = btn('btn', { label: 'Keep the time' });
      const wait = h('span', 'sdk-hint bk-wait', 'One moment, then you can move it.');
      const gate = waiter(() => sync());
      const sync = () => { go.disabled = !chosen || !gate.ready(); wait.hidden = gate.ready(); };
      const pick = picker({
        api: host.api, get: () => ({ tz, length: data.length }), ahead: 90,
        onPick: (iso) => { chosen = iso; sync(); },
        onNote: (text, bad) => say.set(text, bad),
      });
      const row = h('div', 'bk-actions');
      row.append(go, back, wait);
      moveBox.append(zoneControl(() => tz, (z) => { tz = z; paint(); pick.start({ keepDay: true }); }, names), pick.el, row);
      more.replaceChildren(moveBox);
      gate.arm();
      pick.start().then(() => pick.focus());
      back.addEventListener('click', () => closeMore(moveBtn));
      go.addEventListener('click', async () => {
        if (!chosen || !gate.ready()) return;
        go.disabled = true;
        const r = await change('/move', { start: chosen, stamp: data.stamp }, 'Moved. The new time is below.');
        if (r === true) return;
        if (r && typeof r === 'object' && r.error) { chosen = null; pick.clear(); await pick.start({ keepDay: true }); }
        sync();
      });
    });
  }
  return root;
}
