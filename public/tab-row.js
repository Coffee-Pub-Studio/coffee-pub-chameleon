// The drawn pieces of a tab row (plan-settings-cleanup.md, decision 11), one place for every list that has them: Set up's Tabs in
// the bar (space-setup.js), the template editors (tab-list.js) and the Manage tabs sheet (manage-tabs.js). Markup only, no
// imports, so the pure parts that use it run in node (tools/check-nav.mjs). `name` comes already escaped.
// The pin: one toggle button with two states, pinned (shown in the bar for everyone) and not pinned. `aria-pressed` carries the
// state, the shared tooltip (public/tooltip.js) says it, and the glyph is filled when pinned and an outline when not.
// `attr` is the row's own data attribute for it (`data-layout-show="<id>"`, `data-tab-show`).
export const PIN_ON = 'Pinned: shown in the bar for everyone';
export const PIN_OFF = 'Not pinned';
export function pinButtonHtml({ name, pinned, attr, disabled = false }) {
  return `<button type="button" class="btn sdk-icon-btn btn-small btn-quiet setup-layout-pin" ${attr} aria-pressed="${pinned ? 'true' : 'false'}" aria-label="Pin ${name}" data-tip="${pinned ? PIN_ON : PIN_OFF}"${disabled ? ' disabled' : ''}><i class="fa-solid fa-thumbtack" aria-hidden="true"></i></button>`;
}
// A pin pressed: its state flips in place (the caller decides whether it may, and what it writes).
export function setPin(button, pinned) {
  button.setAttribute('aria-pressed', pinned ? 'true' : 'false');
  button.dataset.tip = pinned ? PIN_ON : PIN_OFF;
}
export const isPinned = (button) => Boolean(button) && button.getAttribute('aria-pressed') === 'true';
// The arrows: icon only, each named for a screen reader ("Move Calendar up") and labelled by the tooltip ("Move up"). `attr` is
// the row's data attribute for a move (`data-move`, `data-tab-move`), given "up" or "down".
export function moveButtonsHtml({ name, attr = 'data-move', top = false, bottom = false, disabled = false }) {
  const one = (way, off) => `<button type="button" class="btn sdk-icon-btn btn-small" ${attr}="${way}" aria-label="Move ${name} ${way}" data-tip="Move ${way}"${off || disabled ? ' disabled' : ''}><i class="fa-solid fa-arrow-${way}" aria-hidden="true"></i></button>`;
  return one('up', top) + one('down', bottom);
}


// Remember the last tab I used (plan-settings-cleanup.md, decisions 13 and 15): this person's own switch for this space, drawn in
// Set up's Tabs place and in the Manage tabs sheet from this one piece. It acts at once (PUT /api/spaces/:id/remember-last
// { remember }), not through a Save, and shows only once the layouts answer carries a boolean `rememberLast` (a guest's does not).
// `prefix` names its ids: `<prefix>-box`, `<prefix>-last` (the switch) and `<prefix>-status`.
export const REMEMBER_LABEL = 'Remember the last tab I used';
export function rememberHtml(prefix) {
  return `<div id="${prefix}-box" hidden><label class="sdk-choice-row"><span class="sdk-choice-text"><span class="sdk-choice-label">${REMEMBER_LABEL}</span></span><input type="checkbox" class="sdk-switch" role="switch" id="${prefix}-last"></label>
    <p class="setup-links-status" id="${prefix}-status" role="status" aria-live="polite"></p></div>`;
}
// Wires the drawn switch under `root`. `request(method, url, body)` is the caller's own (it throws an Error with the server's
// sentence). `current()` says the surface is still the one it was drawn for. `onValue(value)` is told what the server holds
// after a change, and `onSaved()` once a change went through (the page refreshes its layouts). Returns `paint(value)`: the switch
// from what the server said, true, false, or anything else (null) to hide it.
export function wireRemember({ root, prefix, spaceId, request, current = () => true, onValue = null, onSaved = null }) {
  const box = root.querySelector(`#${prefix}-box`);
  const sw = root.querySelector(`#${prefix}-last`);
  const status = root.querySelector(`#${prefix}-status`);
  let value = null;
  function paint(next) {
    value = typeof next === 'boolean' ? next : null;
    if (box) box.hidden = value === null;
    if (sw && value !== null) sw.checked = value;
  }
  if (sw) {
    sw.addEventListener('change', async () => {
      const want = sw.checked;
      if (status) status.textContent = '';
      sw.disabled = true;
      try {
        const answer = await request('PUT', `/api/spaces/${encodeURIComponent(spaceId)}/remember-last`, { remember: want });
        if (!current()) return;
        paint(answer && typeof answer.remember === 'boolean' ? answer.remember : want);
        if (onValue) onValue(value);
        if (onSaved) onSaved();
      } catch (err) {
        if (!current()) return;
        if (status) status.textContent = (err && err.message) || 'That did not save. Try again.';
      } finally {
        sw.disabled = false;
        if (current()) paint(value); // a refusal: put back what the server holds
      }
    });
  }
  return paint;
}
