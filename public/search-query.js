// The question search asks (Thomas, 2026-12-23): where to look (the scope: one project, Yours, or all) and the filters (kind, state, date,
// person), kept apart from the words typed. The header's box and the search window share ONE of these, so what is set in one is set in the
// other. Search is a question, not a view: it is reset when the box is cleared and when the page changes (left-column.js).
// It also holds the run of one question: the first answer, and "Keep searching" (the next block, `after=<next>`) merged on the end.
//
//   createSearchQuery({ defaultScope() -> { id, name } | null })   the scope when none is chosen (the open project, else all)
//     .scope() -> { id, name } | null     where to look now (null: all)
//     .setScope(space | null)             a choice; null is "all", even inside a project
//     .filters -> { kinds: Set, state, when, person }     .count()  how many are applied (the scope too: it is one of the filters, Thomas, 2026-12-26)
//     .narrowed()  how many of them are not the scope (words are needed unless one is set)   .apply(id, value, on)   .clear()   .reset()
//     .params() -> { space, kind, state, when, person }   the strings GET /api/search takes (a part left out when not set)
//     .chips() -> [{ key, label, tip?, remove() }]        .facets / .setFacets(f, key) / .facetKey(q)
//     .on(fn) -> off      fn() once after a burst of changes
//   createSearchRun({ query, search, onChange }) -> { ask(q), keep(), stop(), cancel(), answer, keeping, kept }
export const YOURS = 'yours'; // the server's `space=yours`: what is in no space

export const manyOf = (name) => {
  const n = String(name || '').trim().toLowerCase();
  return !n || /s$/.test(n) ? n : /[^aeiou]y$/.test(n) ? `${n.slice(0, -1)}ies` : /(x|z|ch|sh)$/.test(n) ? `${n}es` : `${n}s`;
};
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
export const kindWords = (kindName) => cap(manyOf(kindName));
export const WHEN = { today: 'Today', week: 'This week' };
export const STATE = { open: 'Open', done: 'Done' };

export function createSearchQuery({ defaultScope = () => null } = {}) {
  let picked; // undefined: the default; null: all; { id, name }: that one
  const filters = { kinds: new Set(), state: '', when: '', person: '' };
  let facets = null;
  let facetsKey = '';
  const listeners = new Set();
  let queued = false;
  const changed = () => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => { queued = false; for (const fn of [...listeners]) fn(); });
  };
  const q = {
    filters,
    scope: () => (picked === undefined ? defaultScope() : picked),
    setScope(space) { picked = space || null; changed(); },
    narrowed: () => filters.kinds.size + (filters.state ? 1 : 0) + (filters.when ? 1 : 0) + (filters.person ? 1 : 0),
    count: () => q.narrowed() + (q.scope() ? 1 : 0),
    apply(id, value, on) {
      if (id === 'kind') { if (on) filters.kinds.add(value); else filters.kinds.delete(value); } else if (id in filters) filters[id] = value || '';
      changed();
    },
    clear() { if (!q.count()) return; filters.kinds.clear(); filters.state = ''; filters.when = ''; filters.person = ''; if (q.scope()) picked = null; changed(); },
    reset() { const was = picked !== undefined; picked = undefined; if (was && q.narrowed() === 0) changed(); q.clear(); picked = undefined; }, // told only when something was set; the scope goes back to the default
    params() {
      const s = q.scope();
      return {
        ...(s ? { space: s.id } : {}),
        ...(filters.kinds.size ? { kind: [...filters.kinds].join(',') } : {}),
        ...(filters.state ? { state: filters.state } : {}),
        ...(filters.when ? { when: filters.when } : {}),
        ...(filters.person ? { person: filters.person } : {}),
      };
    },
    chips() {
      const out = [];
      const s = q.scope();
      if (s) out.push({ key: 'scope', label: s.name, tip: s.id === YOURS ? 'Only what is in no space' : '', remove: () => q.setScope(null) });
      const kindOf = (id) => ((facets && facets.kinds.find((k) => k.kind === id)) || {}).kindName || id;
      for (const id of filters.kinds) out.push({ key: `kind:${id}`, label: kindWords(kindOf(id)), remove: () => q.apply('kind', id, false) });
      if (filters.state) out.push({ key: 'state', label: STATE[filters.state], tip: 'Only things that can be done', remove: () => q.apply('state', '') });
      if (filters.when) out.push({ key: 'when', label: WHEN[filters.when], remove: () => q.apply('when', '') });
      if (filters.person) out.push({ key: 'person', label: 'On me', remove: () => q.apply('person', '') });
      return out;
    },
    get facets() { return facets; },
    setFacets(f, key) { facets = f || null; facetsKey = key || ''; },
    // What the facets depend on: the words, the scope, the date and the person (the answer counts before kind and state are applied).
    facetKey: (text) => JSON.stringify([text || '', q.scope() ? q.scope().id : '', filters.when, filters.person]),
    facetsFresh: (text) => Boolean(facets) && facetsKey === q.facetKey(text),
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
  return q;
}

// Two blocks of one question as one answer: the second's spaces after the first's, never re-sorted; the counts added.
export function mergeAnswers(a, b) {
  const kinds = new Map();
  for (const k of [...((a.facets && a.facets.kinds) || []), ...((b.facets && b.facets.kinds) || [])]) {
    const had = kinds.get(k.kind);
    kinds.set(k.kind, had ? { ...had, count: had.count + k.count } : { ...k });
  }
  const states = { open: 0, done: 0 };
  for (const x of [a, b]) { const s = (x.facets && x.facets.states) || {}; states.open += s.open || 0; states.done += s.done || 0; }
  const out = {
    ...a,
    yours: a.yours || b.yours,
    groups: [...(a.groups || []), ...(b.groups || [])],
    moreGroups: (a.moreGroups || 0) + (b.moreGroups || 0),
    read: (a.read || 0) + (b.read || 0),
    cut: Boolean(b.cut),
    facets: { kinds: [...kinds.values()], states },
  };
  if (b.next) out.next = b.next; else delete out.next;
  return out;
}

// The run of one question. ask(q) reads the first block (and drops an earlier one still on its way); keep() reads the next blocks and merges
// them on; stop() ends a keep (what was found stays). `search(q, { space, kind, state, when, person, after, signal })` is GET /api/search.
export function createSearchRun({ query, search, onChange = () => {} }) {
  let answer = null;
  let ctl = null;
  let keeping = false;
  let kept = false; // a Keep searching was made for this answer
  const drop = () => { ctl?.abort(); ctl = null; };
  return {
    get answer() { return answer; },
    get keeping() { return keeping; },
    get kept() { return kept; },
    async ask(text) {
      drop();
      keeping = false;
      kept = false;
      const mine = new AbortController();
      ctl = mine;
      let got = null;
      let failed = false;
      try { got = await search(text, { ...query.params(), signal: mine.signal }); } catch { failed = true; }
      if (ctl !== mine || mine.signal.aborted) return { current: false };
      ctl = null;
      answer = failed ? null : got;
      return { current: true, failed, answer };
    },
    // Block after block until every project is read, or Stop; each block's rows are added as they come.
    async keep(text) {
      if (!answer || !answer.next || keeping) return null;
      const mine = new AbortController();
      ctl = mine;
      keeping = true;
      kept = true;
      onChange();
      while (answer.next) {
        let got;
        try { got = await search(text, { ...query.params(), after: answer.next, signal: mine.signal }); } catch { got = null; }
        if (ctl !== mine || mine.signal.aborted) return null; // stopped, or asked again
        if (!got) { keeping = false; ctl = null; onChange(); return { failed: true }; }
        answer = mergeAnswers(answer, got);
        onChange();
      }
      keeping = false;
      ctl = null;
      onChange();
      return { failed: false };
    },
    stop() { if (!keeping) return; drop(); keeping = false; onChange(); },
    cancel() { drop(); keeping = false; },
    clear() { drop(); keeping = false; kept = false; answer = null; },
  };
}
