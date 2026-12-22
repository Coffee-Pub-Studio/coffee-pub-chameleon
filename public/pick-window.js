// The pick window: the one search-and-choose window of the product, drawn by the page over everything. Two pieces fill it: the object
// picker (host.objects.pick, public/object-pick.js) and Search (public/search-window.js). This file owns what is the same in both:
// the dialog (head, search field, status line, list), the listbox with its keyboard, the focus and how it closes; what is searched,
// what a row says and what choosing one does is the caller's.
//
//   openPickWindow({ doc, title, placeholder, maxLength, name, multiple, said, describe, onType, onChoose, onClose })
//     name      a class of the caller's own on the dialog
//     multiple  several may be chosen (aria-multiselectable; the caller ticks its rows)
//     said      false: the status line is not read out (the caller has a polite line of its own)
//     describe  words under the field, tied to it (aria-describedby); `help` in the answer is their element
//     onType()                    the field changed
//     onChoose(value, { event })  a row was pressed or Enter was pressed on it
//     onClose()                   it closed, however (close(), Escape, Close, a press outside); focus is back where it was
//   -> { dlg, body, foot, top, input, help, status, list, make, draw(groups), setActive(i), active(), rows(), close() }
//      `foot` is the dialog's foot, for the caller to fill and append.
//      It throws when the page cannot show it.
//     draw(groups)  groups: [{ rows: [{ el, value }], label? }]. `label` (an element) heads its rows and names them (role="group");
//                   without one the rows stand straight in the list. The first row is highlighted.
//
// The ARIA combobox-with-listbox pattern: the field keeps focus; Down and Up move the highlighted row through every group, Enter chooses it,
// Escape closes; Tab stays inside. On a phone the window is a full-height sheet. Look: the Dialogs family (documentation/designsystem),
// the "objectpick" block of /sdk/system.css.

let uid = 0;
const ICON = /^[a-z0-9-]{1,40}$/;

// One row's markup, the shared .sdk-row: { icons, color, lead, title, sub, meta, line }. `icons`: Font Awesome names, the first good
// one is drawn; `lead` is an element drawn in its place (a space's mark). `title`, `sub`, `meta` and `line` (a second quiet line) are text, or nodes for text with marks in it; never markup.
export function pickRow(make, { icons = [], color = '', lead = null, title = '', sub = '', meta = '', line = '' } = {}) {
  const row = make('div', 'sdk-row sdk-pick-row');
  const icon = icons.find((n) => typeof n === 'string' && ICON.test(n)) || 'circle';
  const chip = make('span', 'sdk-card-icon');
  chip.innerHTML = `<i class="fa-solid fa-${icon}" aria-hidden="true"></i>`;
  if (typeof color === 'string' && /^#[0-9a-f]{3,8}$/i.test(color)) chip.style.setProperty('--kind-color', color);
  const part = (cls, what) => { const e = make('span', cls); e.append(...[].concat(what)); return e; };
  const some = (what) => (Array.isArray(what) ? what.length : what);
  const main = make('span', 'sdk-row-main');
  main.append(part('sdk-row-title', some(title) ? title : 'Untitled'));
  if (some(sub)) main.append(part('sdk-row-sub', sub));
  if (some(line)) main.append(part('sdk-row-sub sdk-pick-line', line));
  row.append(lead || chip, main);
  if (some(meta)) row.append(part('sdk-row-meta', meta));
  return row;
}

export function openPickWindow({ doc = document, title = 'Pick', placeholder = 'Search', maxLength = 0, name = '', multiple = false, said = true, describe = '', onType = () => {}, onChoose = () => {}, onClose = () => {} } = {}) {
  if (!doc || !doc.body || typeof doc.createElement !== 'function') throw new Error('there is no page to ask on');
  const make = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const id = `sdk-pick-${++uid}`;
  const opener = doc.activeElement && doc.activeElement !== doc.body ? doc.activeElement : null;

  const dlg = make('dialog', `sdk-dialog-pick${name ? ` ${name}` : ''}`);
  dlg.setAttribute('aria-modal', 'true');
  dlg.setAttribute('aria-labelledby', `${id}-t`);
  const head = make('div', 'sdk-dialog-head');
  const heading = make('h2', 'sdk-dialog-title', title);
  heading.id = `${id}-t`;
  const x = make('button', 'sdk-icon-btn btn-quiet btn-small sdk-dialog-close');
  x.type = 'button';
  x.setAttribute('aria-label', 'Close');
  x.dataset.close = '';
  x.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i>';
  head.append(heading, x);

  const body = make('div', 'sdk-dialog-body');
  const field = make('div', 'sdk-search');
  field.innerHTML = '<i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>';
  const input = make('input');
  input.type = 'search';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.placeholder = placeholder;
  if (maxLength) input.maxLength = maxLength;
  input.setAttribute('aria-label', placeholder);
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-expanded', 'true');
  input.setAttribute('aria-controls', `${id}-l`);
  input.setAttribute('aria-autocomplete', 'list');
  field.appendChild(input);
  let help = null;
  if (describe) {
    help = make('p', 'sdk-pick-help', describe);
    help.id = `${id}-h`;
    input.setAttribute('aria-describedby', help.id);
  }
  const status = make('p', 'sdk-pick-status');
  if (said) status.setAttribute('role', 'status');
  const list = make('div', 'sdk-pick-list');
  list.id = `${id}-l`;
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-labelledby', `${id}-t`);
  if (multiple) list.setAttribute('aria-multiselectable', 'true');
  const top = make('div', 'sdk-pick-top'); // the field's line: a caller's chip may stand in it
  top.append(field);
  body.append(top, ...(help ? [help] : []), status, list);
  const foot = make('div', 'sdk-dialog-foot');
  dlg.append(head, body);

  const root = doc.documentElement;
  const was = root.style.overflow;
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    if (typeof dlg.close === 'function' && dlg.open) dlg.close();
    root.style.overflow = was;
    dlg.remove();
    if (opener && opener.isConnected && typeof opener.focus === 'function') opener.focus();
    onClose();
  }

  // The rows drawn, in order, across the groups: [{ el, value }].
  let shown = [];
  let at = -1;
  function setActive(i, scroll = true) {
    at = shown.length ? Math.max(0, Math.min(shown.length - 1, i)) : -1;
    shown.forEach(({ el }, n) => { el.classList.toggle('active', n === at); el.removeAttribute('aria-current'); });
    if (at < 0) { input.removeAttribute('aria-activedescendant'); return; }
    const { el } = shown[at];
    el.setAttribute('aria-current', 'true');
    input.setAttribute('aria-activedescendant', el.id);
    if (!scroll || typeof el.scrollIntoView !== 'function') return;
    // The first row of all brings the list's top with it, so its group's name is in view.
    if (at === 0) list.scrollTop = 0; else el.scrollIntoView({ block: 'nearest' });
  }
  function draw(groups = []) {
    shown = [];
    list.replaceChildren();
    groups.filter((g) => g && g.rows.length).forEach((g, k) => {
      let into = list;
      if (g.label) {
        into = make('div', 'sdk-pick-group');
        into.setAttribute('role', 'group');
        g.label.id = `${id}-g${k}`;
        into.setAttribute('aria-labelledby', g.label.id);
        into.append(g.label);
        list.append(into);
      }
      for (const { el, value } of g.rows) {
        const i = shown.length;
        el.id = `${id}-o${i}`;
        el.setAttribute('role', 'option');
        if (!el.hasAttribute('aria-selected')) el.setAttribute('aria-selected', 'false');
        el.addEventListener('pointerdown', (event) => event.preventDefault()); // the search box keeps focus
        el.addEventListener('click', (event) => { setActive(i, false); onChoose(value, { event }); });
        into.append(el);
        shown.push({ el, value });
      }
    });
    setActive(0);
  }

  const focusables = () => [...dlg.querySelectorAll('button, input, [tabindex]:not([tabindex="-1"])')].filter((e) => !e.disabled && !e.hidden && !e.closest('[hidden]'));
  dlg.addEventListener('cancel', (event) => { event.preventDefault(); close(); }); // Escape
  dlg.addEventListener('keydown', (event) => {
    if (event.isComposing) return; // an input method's own Enter, Escape and arrows
    if (event.key === 'Escape') { event.preventDefault(); close(); return; }
    if (event.target === input) {
      const to = { ArrowDown: at + 1, ArrowUp: at - 1, ...(input.value ? {} : { Home: 0, End: shown.length - 1 }) }[event.key];
      if (to !== undefined) { event.preventDefault(); setActive(to); return; }
      if (event.key === 'Enter') { event.preventDefault(); onChoose(at < 0 ? null : shown[at].value, { event }); return; }
    }
    if (event.key !== 'Tab') return;
    const f = focusables();
    if (!f.length) return;
    const i = f.indexOf(doc.activeElement);
    if (event.shiftKey && i <= 0) { event.preventDefault(); f[f.length - 1].focus(); } else if (!event.shiftKey && i === f.length - 1) { event.preventDefault(); f[0].focus(); }
  });
  dlg.addEventListener('click', (event) => { if (event.target === dlg || event.target.closest('[data-close]')) close(); }); // the backdrop, or a closing button
  input.addEventListener('input', () => onType());

  doc.body.appendChild(dlg);
  root.style.overflow = 'hidden';
  try { dlg.showModal(); } catch (err) { root.style.overflow = was; dlg.remove(); throw err; }
  input.focus();
  return { dlg, body, foot, top, input, help, status, list, make, draw, setActive, active: () => at, rows: () => shown, close };
}
