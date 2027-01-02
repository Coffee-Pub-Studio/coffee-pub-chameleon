// The page's bottom sheet on a phone (the phone pieces, system.css .sdk-bottom-sheet; plan-phone-app.md, decisions 15 to 21): a modal
// <dialog> that rises from the foot, its title and its Close pinned, what it holds scrolling between them. It closes with Close, a tap
// outside, a swipe down, Escape and the phone's Back (one history entry, sheet-history.js); the keyboard goes back to what opened it.
// A bar button is drawn as open while its sheet is (aria-expanded).
//
//   const sheet = openBottomSheet({ opener, title, body })   // body: the elements it holds, in order
//   sheet.close()
import { sheetHistory } from '/sheet-history.js';

const SWIPE_CLOSE = 72; // how far down a swipe closes it, in px
let seq = 0;

export function openBottomSheet({ opener, title, body = [], foot = 'Close', onClose = null }) {
  const doc = opener.ownerDocument;
  const el = (tag, cls) => { const e = doc.createElement(tag); e.className = cls; return e; };
  const dialog = el('dialog', 'sdk-bottom-sheet sdk-bottom-sheet-long');
  const head = el('h2', 'sdk-bottom-sheet-title');
  head.id = `bottom-sheet-title-${++seq}`;
  head.tabIndex = -1;
  head.textContent = title;
  dialog.setAttribute('aria-labelledby', head.id);
  const list = el('div', 'sdk-bottom-sheet-list');
  list.append(...body.filter(Boolean));
  const bar = el('div', 'sdk-bottom-sheet-foot');
  const shut = el('button', 'btn');
  shut.type = 'button';
  shut.textContent = foot;
  bar.append(shut);
  dialog.append(head, list, bar);

  let entry = null;
  let open = true;
  const close = ({ refocus = true } = {}) => {
    if (!open) return;
    open = false;
    entry?.close();
    if (dialog.open) dialog.close();
    dialog.remove();
    opener.setAttribute('aria-expanded', 'false');
    if (refocus && opener.isConnected) opener.focus();
    onClose?.();
  };
  shut.addEventListener('click', () => close());
  dialog.addEventListener('cancel', (event) => { event.preventDefault(); close(); });
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return; // the backdrop is the dialog's own, outside its box
    const r = dialog.getBoundingClientRect();
    if (event.clientY < r.top || event.clientX < r.left || event.clientX > r.right) close();
  });

  // A swipe down: from anywhere but a list scrolled away from its top, which scrolls instead.
  let from = null;
  const settle = () => { from = null; dialog.style.transform = ''; };
  dialog.addEventListener('touchstart', (event) => {
    const t = event.touches[0];
    from = event.touches.length === 1 && !(list.contains(event.target) && list.scrollTop > 0) ? { x: t.clientX, y: t.clientY, down: false } : null;
  }, { passive: true });
  dialog.addEventListener('touchmove', (event) => {
    if (!from) return;
    const dy = event.touches[0].clientY - from.y;
    const dx = Math.abs(event.touches[0].clientX - from.x);
    if (!from.down && (dy < -4 || dx > Math.max(8, dy))) { from = null; return; } // a scroll or a sideways move
    if (dy < 8 && !from.down) return;
    from.down = true;
    event.preventDefault();
    from.dy = Math.max(0, dy);
    dialog.style.transform = `translateY(${from.dy}px)`;
  }, { passive: false });
  dialog.addEventListener('touchend', () => { if (from?.down && from.dy >= SWIPE_CLOSE) close(); else settle(); });
  dialog.addEventListener('touchcancel', settle);

  doc.body.append(dialog);
  dialog.showModal();
  head.focus();
  opener.setAttribute('aria-expanded', 'true');
  entry = sheetHistory(doc.defaultView).open({ back: () => close() });
  return { el: dialog, close };
}
