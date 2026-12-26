// The Filters menu, drawn once (Thomas, 2026-12-23): the module frame's Filters button (public/module-frame.js) and the header's search
// (public/search-controls.js) both build their menu here. A button opens the shared menu (host-menu.js, openHostMenu) with these
// entries: Clear filters first, then each group under its heading.
//
//   it = { label?, groups: [group] }; a group is { id, heading?, single?, value?, options: [{ id, label, on?, default?, count?, icon?, tint?, note? }], extra? }
//     single: one choice (the first option is "nothing applied"), `value` the id chosen; else switches, any number, each applied while its
//             `on` differs from its `default` (off unless given).
//     flyout: { label, icon? } draws a single group as ONE row that opens its options in a flyout (a long list: the header's Project row);
//             the row says the choice in its hint, a divider entry ({ divider: true }) may sit among the options.
//     extra:  entries (or a function giving them, given the group) drawn after the group's own, for what only one page has
//             (the header: the Module flyout, a line saying what a state leaves out).
//   hooks = { fire({ id, value, on? }), current(g) -> g, remember(key, value), changed() }
//     fire      the pick made (the caller's own state follows from it); remember / current / changed let a caller whose groups are drawn
//               again while the menu is open (the module frame) keep a pick until the menu closes and read the newest entry.
const TINT = /^(gold|blue|green|teal|purple|red|orange|pink)$/;
export const isOn = (o) => Boolean(o.on);
export const appliedIn = (g) => (g.single ? (g.options.length && g.value !== g.options[0].id ? 1 : 0) : g.options.filter((o) => isOn(o) !== Boolean(o.default)).length);
export const filterCount = (it) => it.groups.reduce((n, g) => n + appliedIn(g), 0);

export function filterItems(it, { fire, current = (g) => g, remember = () => {}, changed = () => {} }) {
  const list = [{ label: 'Clear filters', icon: 'xmark', disabled: filterCount(it) === 0, keepOpen: true, onPick: () => {
    for (const g0 of it.groups) {
      const g = current(g0);
      if (g.single) { if (appliedIn(g)) { g.value = g.options[0].id; remember(g.id, g.value); fire({ id: g.id, value: g.value }); } continue; }
      for (const o of g.options) if (isOn(o) !== Boolean(o.default)) { o.on = Boolean(o.default); remember(`${g.id}\n${o.id}`, o.on); fire({ id: g.id, value: o.id, on: o.on }); }
    }
    changed();
  } }];
  for (const g of it.groups) {
    if (g.heading) list.push({ heading: g.heading });
    if (g.flyout && g.single) {
      const pick = (o) => ({ label: o.label, ...(o.icon ? { icon: o.icon } : {}), radio: true, checked: o.id === g.value, onPick: () => { g.value = o.id; fire({ id: g.id, value: o.id }); changed(); } });
      const chosen = g.options.find((o) => o.id === g.value);
      list.push({ label: g.flyout.label, ...(g.flyout.icon ? { icon: g.flyout.icon } : {}), ...(chosen && g.value !== g.options[0].id ? { hint: chosen.label } : {}), items: () => g.options.map((o) => (o.divider ? { divider: true } : pick(o))) });
      continue;
    }
    for (const o of g.options) {
      const look = { ...(o.icon ? { icon: o.icon } : {}), ...(TINT.test(o.tint || '') ? { tint: o.tint } : /^#[0-9a-f]{6}$/.test(o.tint || '') ? { colour: o.tint } : {}), ...(o.note ? { hint: o.note } : {}) };
      list.push(g.single
        ? { label: o.label, ...look, radio: true, checked: o.id === g.value, badge: o.count, keepOpen: true, onPick: () => { const n = current(g); n.value = o.id; remember(n.id, o.id); fire({ id: n.id, value: o.id }); changed(); } }
        : { label: o.label, ...look, checked: isOn(o), toggle: true, badge: o.count, onPick: () => {
          const n = current(g);
          const on = n.options.find((x) => x.id === o.id) || o;
          on.on = !isOn(on);
          remember(`${n.id}\n${on.id}`, on.on);
          fire({ id: n.id, value: on.id, on: on.on });
          changed();
        } });
    }
    const extra = typeof g.extra === 'function' ? g.extra(g) : g.extra;
    if (Array.isArray(extra)) list.push(...extra.filter(Boolean));
  }
  return list;
}
