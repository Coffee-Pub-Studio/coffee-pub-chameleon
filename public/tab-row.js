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

