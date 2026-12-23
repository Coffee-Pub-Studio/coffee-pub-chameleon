// The pick list: the one listbox-with-a-keyboard of the product's search-and-choose pieces. The field keeps the focus; the rows are the
// listbox's options; one row is highlighted (the active one, aria-activedescendant on the field) and Down, Up, Home, End move it and Enter
// chooses it. The pick window (public/pick-window.js: the object picker and Search) and the header's search dropdown
// (public/search-dropdown.js) both draw their rows with this, so the keys and the highlight are the same in both.
//
//   createPickList({ list, input, id, make, onChoose })
//     list      the element that holds the rows (role="listbox" is the caller's)
//     input     the field that keeps the focus
//     id        a prefix for the row ids
//     make(tag, cls, text)  makes an element
//     onChoose(value, { event })  a row was pressed, or Enter was pressed (value null when no row is highlighted)
//   -> { draw(groups), setActive(i, scroll), active(), rows(), key(event) }
//     draw(groups)  groups: [{ rows: [{ el, value }], label? }]. `label` (an element) heads its rows and names them (role="group");
//                   without one the rows stand straight in the list. The first row is highlighted.
//     key(event)    true when the key was one of the list's (it is handled; the caller does nothing more)
export function createPickList({ list, input, id, make, onChoose = () => {} }) {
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
        el.addEventListener('pointerdown', (event) => event.preventDefault()); // the field keeps focus
        el.addEventListener('click', (event) => { setActive(i, false); onChoose(value, { event }); });
        into.append(el);
        shown.push({ el, value });
      }
    });
    setActive(0);
  }
  function key(event) {
    if (event.isComposing) return false; // an input method's own Enter and arrows
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, ...(input.value ? {} : { Home: 0, End: shown.length - 1 }) }[event.key];
    if (to !== undefined) { event.preventDefault(); setActive(to); return true; }
    if (event.key === 'Enter') { event.preventDefault(); onChoose(at < 0 ? null : shown[at].value, { event }); return true; }
    return false;
  }
  return { draw, setActive, active: () => at, rows: () => shown, key };
}
