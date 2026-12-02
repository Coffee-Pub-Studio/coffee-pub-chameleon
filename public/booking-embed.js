// A booking page on a person's own website (documentation/plans/plan-booking-pages.md, step 8): /embed/<token>, framed by the sites the
// person listed (the server's frame-ancestors). The same page and API as /shared/<token> (booking-page.js draws it), compact: no outer
// chrome, light or dark from the visitor's browser (theme-head.js), and `?bg=transparent` lets the website's own background show.
//
// Its height goes to the parent page, so the website can size the frame (/embed.js does): { type: 'booking-height', height } in CSS
// pixels, posted to each origin the page lists, never to '*' (the browser hands it over only where the parent is that origin). Nothing
// else is posted and nothing from the parent is read. No cookie and no storage. Only a booking page's link draws here: any other answer
// is "This link has ended." (the server already refuses /embed/ for any other kind of link).
import { bookingPage } from '/booking-page.js';
import { h, fa, btn } from '/file-viewer-views.js';

const root = document.getElementById('shared');
const token = (location.pathname.split('/')[2] || '').trim();
const api = (path, opts) => fetch(`/api/shared/${encodeURIComponent(token)}${path}`, { credentials: 'same-origin', cache: 'no-store', ...opts });
const ORIGIN_RE = /^https:\/\/[a-z0-9.-]+(?::[0-9]{1,5})?$/;

if (new URLSearchParams(location.search).get('bg') === 'transparent') document.body.classList.add('is-clear');

// ---- the height, to the listed origins only --------------------------------------------------------------------------------------------
let origins = [];
let sent = 0;
let queued = false;
function report() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    if (window.parent === window || !origins.length) return;
    const height = Math.ceil(document.body.getBoundingClientRect().height);
    if (!height || height === sent) return;
    sent = height;
    for (const origin of origins) {
      try { window.parent.postMessage({ type: 'booking-height', height }, origin); } catch { /* not that origin: the browser drops it */ }
    }
  });
}
if (typeof ResizeObserver === 'function') new ResizeObserver(report).observe(document.body);
window.addEventListener('load', report);

// ---- states ------------------------------------------------------------------------------------------------------------------------
function show(...nodes) {
  root.classList.remove('is-booking');
  root.replaceChildren(...nodes);
  report();
}
function gate(...nodes) {
  const g = h('div', 'sh-gate');
  g.append(...nodes);
  return g;
}
function ended() {
  document.title = 'Link ended';
  const box = h('div', 'sdk-empty');
  box.append(fa('link-slash'), h('h1', 'sdk-empty-title', 'This link has ended.'), h('p', 'sdk-empty-text', 'Ask the person who sent it to make a new one.'));
  show(gate(box));
}
function trouble(text) {
  document.title = 'Book a time';
  const again = btn('btn', { label: 'Try again' });
  again.addEventListener('click', () => start());
  const box = h('div', 'sdk-empty');
  box.append(fa('triangle-exclamation'), h('p', 'sdk-empty-title', 'This page could not be opened.'), h('p', 'sdk-empty-text', text));
  const actions = h('div', 'sdk-empty-actions');
  actions.append(again);
  box.append(actions);
  show(gate(box));
}

// ---- the booking page ----------------------------------------------------------------------------------------------------------------
let notice = '';
const bookingHost = () => ({
  token, api, notice, embed: true,
  show(...nodes) { show(...nodes); root.classList.add('is-booking'); },
  restart(text = '') { notice = text; start(); },
});

async function start() {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) { ended(); return; }
  try {
    const res = await api('');
    const body = await res.json().catch(() => ({}));
    if (res.ok && body.kind === 'booking-page') {
      origins = (Array.isArray(body.origins) ? body.origins : []).filter((o) => typeof o === 'string' && ORIGIN_RE.test(o));
      const host = bookingHost();
      notice = '';
      bookingPage(body, host);
      return;
    }
    if (res.ok || res.status === 404 || res.status === 401) { ended(); return; }
    if (res.status === 429) { trouble(body.error || 'Too many tries. Wait a few minutes.'); return; }
    trouble('Something went wrong. Try again in a moment.');
  } catch {
    trouble('The page could not be reached. Check your connection and try again.');
  }
}
start();
