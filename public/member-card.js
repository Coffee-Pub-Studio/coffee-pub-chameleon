// The member card (documentation/plans/plan-members.md): one person as the Members page and the Design System draw them. The shared
// card (.sdk-card, its head, main and foot), the shared portrait with its online dot (space-people.js, makePortrait), the shared tags
// and buttons; its few rules are the member card block of /sdk/system.css.
//
//   drawMemberCard(member, { onAct }) -> <article>
//     member   one of GET /api/members: { key, name, friend: 'none' | 'sent' | 'asked' | 'friend' | 'blocked', mayCall,
//              spaces: [{ id, name, here? }], state?: 'online' | 'away' | 'call' | 'offline' } (`state` only for someone I may know it of)
//     onAct(id, member, el)   a button pressed: 'call', 'ask', 'accept', 'decline', 'unblock' or 'menu' (its "..." button)
//   memberMenu(member, act) -> the entries of that menu, for openHostMenu (host-menu.js); `act(id)` on a pick: those above, 'cancel',
//              'remove' or 'block'
import { word } from '/words.js';
import { makePortrait, profilePortraitUrl } from '/space-people.js';

export const STATE_WORDS = { online: 'Online', away: 'Away', call: 'In a call', offline: 'Offline' };
// Whether a state counts as online (the page's Online filter, and the dot).
export const isOnline = (state) => state === 'online' || state === 'away' || state === 'call';

const el = (tag, cls = '', text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const icon = (name) => { const i = el('i', `fa-solid fa-${name} fa-fw`); i.setAttribute('aria-hidden', 'true'); return i; };

function tag(text, { glyph = '', here = false } = {}) {
  const t = el('span', here ? 'sdk-chip-tag sdk-status' : 'sdk-chip-tag');
  if (here) { t.dataset.tone = 'ok'; const dot = el('span', 'sdk-chip-dot'); dot.setAttribute('aria-hidden', 'true'); t.append(dot); }
  if (glyph) t.append(icon(glyph));
  t.append(el('span', 'sdk-chip-label', text));
  return t;
}

export function drawMemberCard(m, { onAct = () => {} } = {}) {
  const card = el('article', 'sdk-card sdk-card-member');
  card.dataset.member = m.key;
  card.setAttribute('aria-label', m.name);
  const button = (id, label, { glyph = '', primary = false, disabled = false } = {}) => {
    const b = el('button', `btn btn-small${primary ? ' btn-primary' : ''}`);
    b.type = 'button';
    b.disabled = disabled;
    b.dataset.act = id;
    if (glyph) b.append(icon(glyph));
    b.append(el('span', '', label));
    b.setAttribute('aria-label', `${label}: ${m.name}`);
    b.addEventListener('click', () => onAct(id, m, b));
    return b;
  };

  const head = el('div', 'sdk-card-head');
  const main = el('div', 'sdk-card-main');
  main.append(el('h3', 'sdk-card-title', m.name));
  if (STATE_WORDS[m.state]) main.append(el('p', 'sdk-card-sub', STATE_WORDS[m.state]));
  const mark = { friend: ['Friend', 'user-check'], asked: ['Asked you', ''], blocked: ['Blocked', 'ban'] }[m.friend];
  if (mark) main.append(tag(mark[0], { glyph: mark[1] }));
  const more = el('button', 'sdk-icon-btn btn-quiet btn-small');
  more.type = 'button';
  more.dataset.act = 'menu';
  more.setAttribute('aria-label', `More for ${m.name}`);
  more.setAttribute('aria-haspopup', 'menu');
  more.append(icon('ellipsis-vertical'));
  more.addEventListener('click', () => onAct('menu', m, more));
  head.append(makePortrait(document, { key: m.key, name: m.name }, 64, { portraitUrl: profilePortraitUrl, profileUrl: profilePortraitUrl, online: isOnline(m.state) ? m.state : '' }), main, more);

  const spaces = el('div', 'sdk-chips');
  for (const s of m.spaces) spaces.append(tag(s.here ? `${s.name} \u00b7 there now` : s.name, { here: Boolean(s.here) }));
  if (!m.spaces.length) spaces.append(el('p', 'sdk-card-sub', `No shared ${word('space', { many: true })}`));

  const foot = el('div', 'sdk-card-foot');
  if (m.friend === 'blocked') foot.append(button('unblock', 'Unblock'));
  else if (m.friend === 'asked') foot.append(button('accept', 'Accept', { primary: true }), button('decline', 'Decline'));
  else {
    if (m.mayCall) foot.append(button('call', 'Call', { glyph: 'phone', primary: true }));
    if (m.friend === 'none') foot.append(button('ask', 'Add friend', { glyph: 'user-plus' }));
    if (m.friend === 'sent') foot.append(button('sent', 'Request sent', { glyph: 'clock', disabled: true }));
  }
  card.append(head, spaces, foot);
  return card;
}

export function memberMenu(m, act) {
  const row = (id, label, glyph, more = {}) => ({ icon: glyph, label, onPick: () => act(id), ...more });
  if (m.friend === 'blocked') return [row('unblock', 'Unblock', 'ban')];
  return [
    ...(m.mayCall ? [row('call', 'Call', 'phone')] : []),
    ...(m.friend === 'none' ? [row('ask', 'Add friend', 'user-plus')] : []),
    ...(m.friend === 'sent' ? [row('cancel', 'Cancel request', 'xmark')] : []),
    ...(m.friend === 'asked' ? [row('accept', 'Accept', 'user-check'), row('decline', 'Decline', 'xmark')] : []),
    ...(m.friend === 'friend' ? [row('remove', 'Remove friend', 'user-minus')] : []),
    { divider: true },
    row('block', 'Block', 'ban', { danger: true }),
  ];
}
