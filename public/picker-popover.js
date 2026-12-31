// The shell of the page's popover pickers (the emoji picker, public/emoji-picker.js, and the icon picker, public/icon-picker.js):
// a box at a button or at any element, under it or over it when there is no room, and on a phone (640px and below) a sheet along
// the bottom with one history entry so the back gesture closes it (sheet-history.js). Only one is open at a time: opening one
// closes the other, and opening a menu closes it too. Escape closes and puts focus back on the anchor, Tab leaves and closes it,
// a press outside closes it. The styles are the dense popover's (.sdk-emoji-picker, .sdk-icon-pop in public/sdk/system.css).
//
//   openPickerPopover({ anchor, className, label, build, onClose?, skip?, awayEvent? })
//     anchor     an element (anything with getBoundingClientRect)
//     className  the box's class (it carries the styles)
//     label      the box's name for a screen reader
//     build      build(el, { close, doc, view }): draws the picker into `el` (before it is placed, so its size is known) and
//                returns { focus() } to put the keyboard in it. close({ refocus: true }) closes it after a pick.
//     onClose    called once when it closes, picked or not
//     skip       true: nothing to show (an empty list); the open picker closes and nothing opens
//     awayEvent  an event on the document that closes it (another part of the page asks)
//   -> { close }, or null when it was open from this same anchor (it closes, as a menu does) or `skip` is true.
import { closeHostMenu } from '/host-menu.js';
import { sheetHistory } from '/sheet-history.js';

const PHONE = 640;

let open = null;

export function closePickerPopover() { close(); }

function close({ refocus = false } = {}) {
  if (!open) return;
  const { cleanup, anchor, onClose, el } = open;
  open = null;
  const doc = el.ownerDocument;
  const had = el.contains(doc.activeElement);
  cleanup();
  if ((refocus || had) && anchor.isConnected) { try { anchor.focus(); } catch { /* not focusable */ } }
  onClose?.();
}

export function openPickerPopover({ anchor, className, label, build, onClose, skip = false, awayEvent = '' }) {
  const reopening = open && open.anchor === anchor;
  close();
  if (reopening || skip || !anchor) return null;
  closeHostMenu();
  const doc = anchor.ownerDocument;
  const view = doc.defaultView;
  const el = doc.createElement('div');
  el.className = className;
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', label);
  const made = build(el, { close, doc, view }) || {};

  const place = () => {
    const t = anchor.getBoundingClientRect();
    if (view.innerWidth <= PHONE) { el.style.left = ''; el.style.top = ''; return; }
    let x = t.left;
    let y = t.bottom + 4;
    el.style.maxHeight = '';
    if (y + el.offsetHeight > view.innerHeight - 4) y = t.top - el.offsetHeight - 4;
    x = Math.max(4, Math.min(x, view.innerWidth - el.offsetWidth - 4));
    y = Math.max(4, Math.min(y, view.innerHeight - el.offsetHeight - 4));
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
  };

  const onKey = (e) => {
    if (!el.contains(e.target)) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close({ refocus: true }); return; }
    if (e.key === 'Tab') close();
  };
  const onOutside = (e) => {
    if (el.contains(e.target) || anchor.contains(e.target)) return;
    close();
  };
  const onAway = () => close();
  doc.body.appendChild(el);
  place();
  let entry = null;
  if (view.innerWidth <= PHONE) entry = sheetHistory(view).open({ back: () => close() });
  // The click that opened it has happened already: listen from the next frame, so it does not count as a press outside.
  let listening = false;
  const frame = view.requestAnimationFrame(() => { listening = true; doc.addEventListener('pointerdown', onOutside, true); });
  doc.addEventListener('keydown', onKey, true);
  if (awayEvent) doc.addEventListener(awayEvent, onAway);
  anchor.setAttribute?.('aria-expanded', 'true');
  open = {
    anchor, el, onClose,
    cleanup: () => {
      view.cancelAnimationFrame(frame);
      if (listening) doc.removeEventListener('pointerdown', onOutside, true);
      doc.removeEventListener('keydown', onKey, true);
      if (awayEvent) doc.removeEventListener(awayEvent, onAway);
      anchor.removeAttribute?.('aria-expanded');
      if (entry) entry.close();
      made.destroy?.();
      el.remove();
    },
  };
  made.focus?.();
  return { close: () => { if (open && open.el === el) close(); } };
}
