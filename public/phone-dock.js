// The buttons over the phone's bar, for a module with one top row (host.screen.oneRow; GitHub #2362; the Tab bar family, system.css
// .sdk-phone-dock): View, a pill with the view shown, whose menu holds the module's views and Find and filter, and Add, the module's "+".
// They hang over the bar, so they go and come with it (phone-bars.js). What they hold is the module frame's tools() (module-frame.js);
// the menus are the shared one (host-menu.js). A module with no views and nothing to find with has no View; with no "+", no Add.
//
//   const dock = createPhoneDock(bar)
//   dock.draw(tools, { find })   tools null: not drawn. find(): the module's search and filters open
import { openHostMenu } from '/host-menu.js';

export function createPhoneDock(bar) {
  const doc = bar.ownerDocument;
  const el = doc.createElement('div');
  el.className = 'sdk-phone-dock';
  el.hidden = true;
  el.innerHTML = `<button type="button" class="sdk-phone-add"><i class="fa-solid fa-plus" aria-hidden="true"></i></button>
    <button type="button" class="sdk-phone-view" aria-haspopup="menu" aria-expanded="false"><span class="sdk-phone-view-words"><span class="sdk-phone-view-word">View</span><span class="sdk-phone-view-name"></span></span><i class="fa-solid fa-chevron-up" aria-hidden="true"></i></button>`;
  bar.prepend(el);
  const [add, view] = el.children;
  let now = null;
  let find = () => {};
  view.addEventListener('click', () => openHostMenu(view, () => [
    ...(now.view ? now.view.options.map((o) => ({ label: o.label, ...(o.icon ? { icon: o.icon } : {}), radio: true, checked: o.id === now.view.value, badge: o.count, onPick: () => now.view.pick(o.id) })) : []),
    ...(now.view && now.find ? [{ divider: true }] : []),
    ...(now.find ? [{ label: 'Find and filter', icon: 'magnifying-glass', onPick: () => find() }] : []),
  ]));
  add.addEventListener('click', () => { if (now.add.items) openHostMenu(add, now.add.items); else now.add.pick(); });
  return {
    el,
    draw(tools, { find: open } = {}) {
      now = tools;
      if (open) find = open;
      el.hidden = !tools;
      if (!tools) return;
      add.hidden = !tools.add;
      if (tools.add) {
        add.disabled = tools.add.disabled;
        add.setAttribute('aria-label', tools.add.label);
        if (tools.add.items) add.setAttribute('aria-haspopup', 'menu'); else add.removeAttribute('aria-haspopup');
      }
      const shown = tools.view?.options.find((o) => o.id === tools.view.value);
      view.hidden = !tools.view && !tools.find;
      el.querySelector('.sdk-phone-view-name').textContent = shown ? shown.label : 'Find';
    },
  };
}
