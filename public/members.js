// The Members page (/members; documentation/plans/plan-members.md): the environment's people as cards, in the module frame a
// destination's page has (module-frame.js), beside the one left column. All, Shared and Friends is one switch, Online a chip
// beside it, and a search by name. GET /api/members says who is there and what this person may know of each; what they may do
// is the server's to refuse. Shown in the space page's place frame (space.js, showPlace) it draws no top bar or column.
import { loadBranding, api, renderTopbar, wireOverlayBack, word, noticeToast, actionToast, overCall, openPrivateCall } from '/brand.js';
import { mountPageColumn } from '/left-column.js';
import { createModuleFrame } from '/module-frame.js';
import { guardStart, drawStartNote, noteHolder } from '/start-note.js';
import { drawMemberCard, memberMenu, isOnline } from '/member-card.js';
import { openHostMenu } from '/host-menu.js';
import { confirmDialog } from '/confirm.js';
import { shortNames } from '/private-call.js';

const $ = (id) => document.getElementById(id);
const phoneQuery = window.matchMedia('(max-width: 640px)');
const embedded = window.self !== window.top;

let members = [];
let showEveryone = true;
let view = ''; // 'all', 'shared' or 'friends'
let onlineOnly = false;
let find = '';
let frame = null;
const grid = document.createElement('div');
grid.className = 'sdk-member-grid';

const many = () => word('member', { many: true });
const spaces = () => word('space', { many: true });
const plain = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

// Who a view holds. While the owner does not show everyone there is no All, so Friends also holds who is only a request or a
// block to me (they are in no other view).
function inView(m, which) {
  if (which === 'shared') return m.spaces.length > 0;
  if (which === 'friends') return m.friend === 'friend' || (!showEveryone && m.friend !== 'none' && (m.friend === 'asked' || !m.spaces.length));
  return true;
}

function emptyWords() {
  if (find.trim()) return { icon: 'magnifying-glass', title: 'No one by that name', text: 'Try another name.' };
  if (onlineOnly && members.some((m) => inView(m, view))) {
    return view === 'friends'
      ? { icon: 'user-clock', title: 'No friends online', text: 'Turn off Online to see all your friends.' }
      : { icon: 'user-clock', title: 'Nobody is online', text: `Turn off Online to see all ${many()}.` };
  }
  if (view === 'friends') return { icon: 'user-check', title: 'No friends yet', text: `Add a friend from ${showEveryone ? 'All' : 'Shared'}. You can call a friend from anywhere.` };
  if (view === 'shared') return { icon: 'layer-group', title: `No shared ${spaces()} yet`, text: `People in your ${spaces()} show here.` };
  return { icon: 'user-group', title: 'It is only you so far', text: `${word('member', { many: true, cap: true })} show here as they join.` };
}

function toolbar() {
  return [
    { type: 'switch', id: 'view', label: `Which ${many()}`, value: view, options: [
      ...(showEveryone ? [{ id: 'all', label: 'All', icon: 'users' }] : []),
      { id: 'shared', label: 'Shared', icon: 'layer-group' },
      { id: 'friends', label: 'Friends', icon: 'user-check' },
    ] },
    { type: 'chips', id: 'online', label: 'Show', options: [{ id: 'online', label: 'Online', on: onlineOnly }] },
    { type: 'search', id: 'find', label: `Find ${word('member', { a: true })}`, placeholder: `Find ${word('member', { a: true })}`, value: find },
  ];
}

// The cards again, the keyboard kept on the control it was on (its card may have other buttons now: then the card's menu).
function draw() {
  const at = grid.contains(document.activeElement) ? document.activeElement : null;
  const was = at ? { key: at.closest('[data-member]')?.dataset.member, act: at.dataset.act } : null;
  const q = plain(find);
  const shown = members.filter((m) => inView(m, view) && (!onlineOnly || isOnline(m.state)) && (!q || plain(m.name).includes(q)));
  grid.replaceChildren(...shown.map((m) => drawMemberCard(m, { onAct: act })));
  if (shown.length) { if (!grid.isConnected) frame.setContent(grid, { flush: false }); } else frame.setContent(null, { empty: emptyWords() });
  const n = shown.length;
  frame.setStatus({ text: n ? `${n} ${word('member', { many: n !== 1 })}` : '' });
  if (was?.key) {
    const card = grid.querySelector(`[data-member="${CSS.escape(was.key)}"]`);
    (card?.querySelector(`[data-act="${CSS.escape(was.act || '')}"]:not(:disabled)`) || card?.querySelector('[data-act="menu"]'))?.focus({ preventScroll: true });
  }
}

let asking = 0;
async function read() {
  const n = ++asking;
  const got = await api('GET', '/api/members');
  if (n !== asking) return;
  members = got.members;
  const changed = showEveryone !== got.showEveryone;
  showEveryone = got.showEveryone;
  if (!view || (view === 'all' && !showEveryone)) view = showEveryone ? 'all' : members.some((m) => m.friend === 'asked') ? 'friends' : 'shared';
  if (!frame) return;
  if (changed) frame.setToolbar(toolbar());
  draw();
}
const refresh = () => read().catch(() => { /* the next change or visit reads it */ });

const at = (m) => `/api/members/${encodeURIComponent(m.key)}`;
const DO = {
  ask: ['POST', 'request'],
  cancel: ['DELETE', 'request'],
  decline: ['DELETE', 'request'],
  accept: ['POST', 'friend'],
  remove: ['DELETE', 'friend'],
  block: ['PUT', 'block'],
  unblock: ['DELETE', 'block'],
};
async function act(id, m, el) {
  if (id === 'menu') { openHostMenu(el, memberMenu(m, (picked) => act(picked, m, el))); return; }
  if (id === 'block') {
    const [first] = shortNames([m.name]);
    const yes = await confirmDialog({
      title: `Block ${m.name}?`,
      message: `${first} can no longer call you or ask to be friends. ${first} is not told. You still see each other in ${spaces()} you share.`,
      action: 'Block',
      kind: 'destructive',
    });
    if (!yes) return;
  }
  if (id === 'call') { await call(m, el); return; }
  const [method, what] = DO[id];
  try { await api(method, `${at(m)}/${what}`); } catch (err) { noticeToast(err.message, { kind: 'danger' }); }
  refresh();
}
let calling = false;
async function call(m, el) {
  if (calling) return;
  calling = true;
  el?.setAttribute('aria-busy', 'true');
  try {
    const { aside } = await api('POST', '/api/asides/invite', { to: m.key });
    openPrivateCall(aside.id);
  } catch (err) {
    if (err.offline) actionToast({ icon: 'phone', title: `${m.name} is offline`, text: 'They will see that you called.' });
    else noticeToast(err.message, { kind: 'danger' });
  } finally {
    calling = false;
    el?.removeAttribute('aria-busy');
  }
}

async function start() {
  if (embedded) document.body.classList.add('dest-no-topbar');
  else renderTopbar({ location: '' });
  await loadBranding();
  if (!embedded) wireOverlayBack();
  let me = null;
  try { me = (await api('GET', '/api/me')).user; } catch (err) {
    if (err.status !== 401 || embedded) throw err;
    location.href = `/login?next=${encodeURIComponent(location.pathname)}`;
    return;
  }
  if (!embedded && !document.getElementById('space-nav')) mountPageColumn({ body: $('dest-body'), id: 'members', me, phoneQuery });
  await read();
  const title = word('member', { many: true, cap: true });
  document.title = `${document.title.split(' - ')[0]} - ${title}`;
  frame = createModuleFrame({
    title,
    icon: 'user-group',
    variant: 'page',
    titlebar: { standard: { window: false, popout: false } },
    toolbar: toolbar(),
    onAction: (e) => {
      if (e.area !== 'toolbar') return;
      if (e.id === 'view') view = e.value;
      else if (e.id === 'online') onlineOnly = Boolean(e.on);
      else if (e.id === 'find') find = String(e.value || '');
      else return;
      draw();
    },
  });
  frame.el.id = 'members-frame';
  $('dest-body').append(frame.el);
  draw();
  // Someone came or left, or a friend or a request changed. Over a call the page underneath holds the stream.
  const doc = overCall() ? window.parent.document : document;
  for (const type of ['app:presence', 'app:friends']) doc.addEventListener(type, refresh);
  window.addEventListener('pagehide', () => { for (const type of ['app:presence', 'app:friends']) doc.removeEventListener(type, refresh); });
  window.addEventListener('pageshow', (e) => { if (e.persisted) { for (const type of ['app:presence', 'app:friends']) doc.addEventListener(type, refresh); refresh(); } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
}

const note = noteHolder($('dest-missing'));
guardStart({
  start,
  show: (state) => drawStartNote(note, state.kind === 'failed' ? { ...state, again: true } : state, { what: 'This page', onReload: () => location.reload() }),
}).run();
