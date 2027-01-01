// Home's people and its way of opening an object (public/space.js draws the rest of Home). Who is around is a strip above the
// space cards; openRef is how Today on Home (public/today.js) opens an object in its space.
import { api, escapeHtml, noticeToast, word } from '/brand.js';
import { whereWords, tileRefTarget, openAddress } from '/primary-nav.js';

// Opening an object (tileRefTarget, primary-nav.js). One in a space takes the person into that space with the module open on
// it (the page supplies how, since it owns joining); anything else goes to the module's own page, given the pointer in the
// address (the page hands it on). On a page with no spaces of its own (the Calendar, To-do and Map pages) one in a space goes to the
// space page, which enters it the same way (openAddress). Asked for a new tab, the same address opens in one, leaving this page and the call.
let openInSpace = null;
function openRef(ref, { newTab = false } = {}) {
  const to = tileRefTarget(ref);
  if (newTab) return openNewTab(to.href);
  if (to.how === 'space' && openInSpace) {
    openInSpace(ref.space, ref.module, ref);
    return true;
  }
  if (to.how === 'space') { location.href = openAddress(ref.space, ref); return true; }
  openModulePage(to.href);
  return true;
}
// A person's own object (Research's private notes) is in no space, and a module with no page of its own shows it only inside one: the first
// of `spaces` (ids, the likeliest first) where that module is on. A module with a page of its own (Maps) shows it there.
async function openOwn(ref, spaces = [], { newTab = false } = {}) {
  const has = async (url) => { try { return ((await api('GET', url)).modules || []).some((m) => m.id === ref.module); } catch { return false; } };
  if (await has('/api/modules/nav')) return openRef(ref, { newTab });
  for (const space of spaces) {
    if (!(await has(`/api/modules/for-space?${new URLSearchParams({ space })}`))) continue;
    if (newTab) return openNewTab(openAddress(space, ref));
    if (openInSpace) openInSpace(space, ref.module, ref); else location.href = openAddress(space, ref);
    return true;
  }
  noticeToast(`This opens in ${word('space', { a: true })} with its ${word('module')} on, and none of yours has it on.`);
  return false;
}
function openNewTab(href) {
  window.open(href, '_blank', 'noopener');
  return true;
}

// A module's page from home. Present in a space (home shows over it), the space page takes it (app:open-page, kind
// 'module') and opens it over the space, so the call keeps running; present nowhere, nobody takes it and it is a real
// navigation (plan-primary-nav.md, decision 2, option (a)).
function openModulePage(href) {
  const unhandled = document.dispatchEvent(new CustomEvent('app:open-page', { detail: { href, kind: 'module' }, cancelable: true }));
  if (unhandled) location.href = href;
}
// Who is around: a strip above the space cards of everyone online (signed in with the host open, in a space or not),
// with where they are, and, for a friend or someone in a space we share (`tied`), a button to ask them into a private conversation of two. Where is whereWords()
// (primary-nav.js): a space of mine by name, "in an aside", or "in another <space>" for one I don't belong to.
let joinSpace = null;
let whoNote = '';
function renderWho(presence) {
  const el = document.getElementById('whos-around');
  if (!el) return;
  const spaces = presence.spaces || [];
  const here = (presence.users || []).filter((u) => u.present || u.online);
  const people = here.map((u) => {
    const mine = u.key === presence.me;
    const where = whereWords(u, spaces, { aside: word('aside', { a: true }), space: word('space') });
    const label = escapeHtml(u.displayName || u.login || 'Someone');
    // One cell of the grid: who, where they are, and what can be done (in the call, invite).
    const actions = `${u.inCall ? '<i class="fa-solid fa-video fa-fw dashboard-person-call" data-tip="In the call" aria-hidden="true"></i>' : ''}${!mine && joinSpace && u.tied ? `<button type="button" class="dashboard-invite" data-invite="${escapeHtml(u.key)}" data-tip="Invite ${label} to a private conversation" aria-label="Invite ${label} to a private conversation"><i class="fa-solid fa-people-arrows fa-fw" aria-hidden="true"></i></button>` : ''}`;
    return `<div class="dashboard-person${where ? ' is-placed' : ''}"><span class="sdk-avatar sdk-avatar-32" aria-hidden="true"><img src="/img/${encodeURIComponent(u.key)}/profile" alt=""></span><span class="dashboard-person-text"><span class="dashboard-person-name">${label}${mine ? ' (you)' : ''}</span><span class="dashboard-person-where">${where ? escapeHtml(where) : 'online'}</span></span><span class="dashboard-person-actions">${actions}</span></div>`;
  });
  el.innerHTML = `<h2 class="whos-around-title"><i class="fa-solid fa-user-group fa-fw" aria-hidden="true"></i> Who's around <span class="sdk-badge">${people.length || ''}</span></h2>` + (people.length ? `<div class="whos-around-list">${people.join('')}</div>` : '<p class="sdk-empty-line">Nobody is around right now.</p>') + (whoNote ? `<p class="whos-around-note">${escapeHtml(whoNote)}</p>` : '');
  el.hidden = false;
}

async function invite(key) {
  try {
    const { aside } = await api('POST', '/api/asides/invite', { to: key });
    whoNote = '';
    await joinSpace(aside.id);
  } catch (err) {
    whoNote = err.message;
    renderWho(lastPresence);
    setTimeout(() => { whoNote = ''; renderWho(lastPresence); }, 6000);
  }
}
let lastPresence = {};
document.addEventListener('click', (event) => {
  const b = event.target.closest('#whos-around [data-invite]');
  if (b) invite(b.dataset.invite);
});

// Called each time the space list is drawn: who is around, every time.
export function initDashboard(presence, hooks = {}) {
  if (hooks.openInSpace) openInSpace = hooks.openInSpace;
  if ('joinSpace' in hooks) joinSpace = hooks.joinSpace || null; // null: no invitations offered (no call possible)
  lastPresence = presence;
  renderWho(presence);
}

// Today on Home opens its rows as a tile opens its objects.
export { openRef, openOwn };
