// The object picker: the window host.objects.pick opens, drawn by the page over everything (module-host.js, 'objects.pick').
// pickObjects({ title, multiple, modules, kinds }, { search, kinds }) resolves with a pointer (a ref), a list of them (multiple), or
// null (Close, Cancel, Escape, a click on the backdrop). It rejects only when it is asked badly or cannot be drawn.
//
//   search(text)  -> Promise<summary[]>   the person's own search (module-host's 'objects.search'); summaries as the server gives them
//   kinds         -> [{ module, kind, icon, name }]   what the kinds look like (module-host's 'objects.kinds'), for the icon of a row
//   modules, kinds (in the options)   keep only those modules' objects / those kinds ("kind" or "module:kind")
//
// A search box (focus starts there), rows (the shared .sdk-row: the kind's icon, the title, the subtitle, the module), a status line
// that says what is going on (searching, nothing found, could not search). The window itself, its rows and its keyboard are
// public/pick-window.js's, which Search (public/search-window.js) draws too.

import { openPickWindow, pickRow } from './pick-window.js';

export function cleanPick(o) {
  const t = o && typeof o === 'object' ? o : {};
  const names = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x).slice(0, 20) : []);
  return { title: typeof t.title === 'string' ? t.title.trim().slice(0, 120) : '', multiple: t.multiple === true, modules: names(t.modules), kinds: names(t.kinds) };
}

// Whether a summary is one the options ask for.
export function pickFits(summary, o) {
  if (!summary || summary.error || !summary.ref || typeof summary.ref !== 'object') return false;
  const mod = (summary.module && summary.module.id) || summary.ref.module;
  if (o.modules.length && !o.modules.includes(mod)) return false;
  if (o.kinds.length && !o.kinds.some((k) => k === summary.ref.kind || k === `${mod}:${summary.ref.kind}`)) return false;
  return true;
}

export function pickObjects(options, deps, doc = document) {
  return new Promise((resolve, reject) => {
    const o = cleanPick(options);
    const { search, kinds = [] } = deps || {};
    if (typeof search !== 'function') { reject(new Error('there is nothing to search')); return; }
    const kindIcon = new Map((Array.isArray(kinds) ? kinds : []).map((k) => [`${k.module}:${k.kind}`, k.icon]));

    let timer = 0;
    let asked = 0;
    let settled = false;
    let answer = null; // what closing resolves with: null until something is chosen
    let w = null;
    const done = (value) => { answer = value; w.close(); };
    // The ticked ones (multiple), by key.
    const chosen = new Map();
    const keyOf = (r) => [r.module, r.kind, r.id, r.scope, r.space || ''].join('|');
    let ok = null;
    const refreshOk = () => { ok.disabled = chosen.size === 0; ok.textContent = chosen.size > 1 ? `Pick ${chosen.size}` : 'Pick'; };
    const choose = (s) => {
      if (!s) { if (o.multiple && chosen.size) done([...chosen.values()]); return; }
      if (!o.multiple) { done(s.ref); return; }
      const k = keyOf(s.ref);
      if (chosen.has(k)) chosen.delete(k); else chosen.set(k, s.ref);
      w.rows().find((r) => r.value === s).el.setAttribute('aria-selected', String(chosen.has(k)));
      refreshOk();
    };
    try {
      w = openPickWindow({
        doc, title: o.title || 'Pick', multiple: o.multiple,
        onType: () => { clearTimeout(timer); timer = setTimeout(run, 180); },
        onChoose: (s) => choose(s),
        onClose: () => { settled = true; clearTimeout(timer); resolve(answer); },
      });
    } catch (err) { reject(err); return; }

    const cancel = w.make('button', 'btn', 'Cancel');
    cancel.type = 'button';
    cancel.dataset.close = '';
    w.foot.appendChild(cancel);
    if (o.multiple) {
      ok = w.make('button', 'btn btn-primary', 'Pick');
      ok.type = 'button';
      ok.disabled = true;
      ok.addEventListener('click', () => done([...chosen.values()]));
      w.foot.appendChild(ok);
      // Space ticks the highlighted row while nothing is typed.
      w.input.addEventListener('keydown', (e) => {
        if (e.key !== ' ' || w.active() < 0 || w.input.value.trim()) return;
        e.preventDefault();
        choose(w.rows()[w.active()].value);
      });
    }
    w.dlg.append(w.foot);

    const draw = (summaries) => w.draw([{ rows: summaries.map((s) => {
      const mod = (s.module && s.module.id) || s.ref.module;
      const el = pickRow(w.make, {
        icons: [s.icon, kindIcon.get(`${mod}:${s.ref.kind}`), s.module && s.module.icon],
        color: s.color,
        number: s.number,
        title: s.title,
        sub: s.subtitle,
        meta: s.kindName || (s.module && s.module.name) || '',
      });
      el.setAttribute('aria-selected', String(chosen.has(keyOf(s.ref))));
      if (o.multiple) { const tick = w.make('i', 'fa-solid fa-check sdk-pick-tick'); tick.setAttribute('aria-hidden', 'true'); el.append(tick); }
      return { el, value: s };
    }) }]);

    // The search: after a short pause, newest answer only.
    async function run() {
      const n = ++asked;
      const q = w.input.value.trim();
      w.status.textContent = 'Searching...';
      let found;
      try {
        found = await search(q);
      } catch (err) {
        if (n !== asked || settled) return;
        draw([]);
        w.status.textContent = 'Could not search just now.';
        return;
      }
      if (n !== asked || settled) return;
      const fits = (Array.isArray(found) ? found : []).filter((s) => pickFits(s, o));
      draw(fits);
      w.status.textContent = fits.length ? `${fits.length} found` : q ? 'Nothing found.' : 'Nothing here yet.';
    }
    run();
  });
}
