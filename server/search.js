// Search, the read (documentation/plans/plan-global-search.md, step 1): GET /api/search, the objects a signed-in person's words
// find across the spaces they are in, by title and by the words inside them. A mounted part beside mountToday
// (server/today.js), handed the same helpers by server/index.js. It reads through Today's walk (server/today-walk.js) with every
// kind a module produces, so no module code runs, it names no module, and there is no index and no file of its own.
//
// Privacy is the point, and none of it is decided here. The spaces are Today's (homeSpacesOf: a member who may enter; owners
// and the admin too, only the spaces they are in, decision 7); in each, only the modules on there that the person's role reads;
// every object through refScope and copySight. What is matched is the summary the walk hands over, made after the fields kept
// from the person are taken out (refScope's `hide`), so a word only in such a field finds nothing and is in no snippet; a stored
// field the summary does not carry is never read either. Nothing says how many matches a person may not read.
//
//   GET /api/search?[q=<words>][&space=<id>|&space=yours][&kind=..][&state=open|done][&when=today|week|any][&person=me][&after=<space id>]
//   { q, homesTotal, read, next?, facets, yours?: { rows: [row], more }, groups: [{ space: { id, name, icon, tone }, rows: [row], more }], moreGroups, cut, textKinds }
//     q         the words as searched (trimmed, white space folded), 2 to 100 characters. Every word must be found in the same
//               object, any case, accents aside: in its title, subtitle, kind's name, category, place's name or own words
//     filters   `kind` (a kind's id as a row's `kind`), `state` (open|done: from the summary's `done`; a kind that cannot be done is
//               left out), `when` (today|week|any: the object's `when` day, or a time, falls today or in the 7 days of Today's week),
//               `person=me` (the object is on the person). Each repeats or takes a comma list: OR inside one, AND between them and
//               with the words. `q` may be left out when one is set: the matches are then the newest `when` first, undated last in
//               the walk's order (the spaces' order, the walk's order of reading inside one).
//     facets    { kinds: [{ kind, kindName, module, count }], states: { open, done } }: the matches counted before `kind` and `state`
//               are applied (the words, `when` and `person` are), so a page can show a count beside each choice
//     homesTotal, read, next, after  Keep searching: the spaces the person may search, how many this request read, and `next`, the
//               first space not read when the walk stopped at SCAN_MAX (left out when all were read). `after=<next>` reads the next
//               block of up to SCAN_MAX objects from that space and answers only that block's rows. What is in no space is read in
//               the first block only. Rows are never ordered across blocks.
//     yours     what is in no space: the environment's objects and the person's own; left out when nothing there matches
//     groups    at most GROUPS_MAX spaces, the one with the best first row first, then the one visited last, then by name;
//               GROUP_ROWS rows each (and in `yours`), `more` the matches left out. With `space`, only that group, and up to
//               ONE_GROUP_ROWS rows
//     moreGroups  how many more spaces match, left out past GROUPS_MAX
//     cut       true when the walk stopped at its limit (SCAN_MAX rows) with more to read
//     textKinds [{ module: { id, name, icon }, kind, kindName }]: the kinds read here whose own words were searched (their
//               manifest's `summary.text`); every other kind is found by its title and the summary's other short fields only
//   row = { ref, title, number?, subtitle?, kind, kindName, module: { id, name, icon }, when?, end?, allDay?, done?, open, on?, match? }
//     number    the object's own number (its summary's `number`: an issue's), as text without a #; a word of the query equal to
//               it, whole, finds it before any title match (`1929` and `#1929` find #1929, `19` does not)
//     when, end a day ('YYYY-MM-DD') or a time (ISO, or as the module wrote it)
//     on        true when the object is on the person (the kind's `today.people`)
//     match     { where: 'text', snippet, at: [[start, end], ...] }: only when no word is in the title or subtitle and one is
//               in the object's own words. One line around the first; `at` are offsets into `snippet` (JavaScript string
//               indexes). The snippet is untrusted text: set it as text, never as markup.
'use strict';

const { wallOf, dayStart, addDays } = require('./busy-times');
const { spaceTone } = require('./tints');
const { personGate } = require('./person-gate');
const { makeWalk, onePerPair, ymdMs, msOf, YMD, SCAN_MAX, WEEK_DAYS } = require('./today-walk');

const DAY = 24 * 60 * 60 * 1000;
const SPACE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const YOURS = 'yours'; // `space=yours`: what is in no space
const Q_MIN = 2;
const Q_MAX = 100;
const GROUPS_MAX = 12;
const GROUP_ROWS = 5;
const ONE_GROUP_ROWS = 50;
const LIST_MAX = 40; // values one filter takes
const KIND_RE = /^[a-z][a-z0-9_-]{0,39}$/i;
const AROUND = 60; // characters of context on each side of a match

// --- matching, pure --------------------------------------------------------------------------------------------------------
// A text as it is compared: lower case, accents aside (as the column's Find, public/space-nav.js), a final sigma as any other.
const fold = (t) => {
  const s = String(t ?? '');
  if (/^[\x00-\x7f]*$/.test(s)) return s.toLowerCase();
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ς/g, 'σ');
};
// The words typed, folded, each once: the rule of host.util.text.matchAll (public/sdk/host.js), every one must be found.
const wordsOf = (q) => [...new Set(fold(q).split(/\s+/).filter(Boolean))];

// A number as it is compared: folded, no leading # (typed `#1929` or `1929`).
const bareNumber = (t) => fold(t).replace(/^#/, '');
// The tier of an object found by its own number (the summary's `number`): above every title match.
const NUMBER_TIER = -1;

// How well a summary matches, or null: { tier, named }. The tiers, best first: -1 a word is the object's own number, whole (and
// every other word is found as below), 0 the words as one phrase in the title, 1 every
// word in the title, 2 in the title and subtitle, 3 with the kind's name, the category and the place's name, 4 with the object's
// own words. `named`: a word is in the title or subtitle, so the row needs no snippet.
function matchOf(summary, kindName, words, phrase) {
  if (summary.number) {
    // One word equal to the number, whole: `1929` or `#1929` finds #1929, `19` does not. The other words are matched as usual.
    const own = bareNumber(summary.number);
    const at = words.findIndex((w) => bareNumber(w) === own);
    if (at >= 0) {
      const rest = words.filter((_, i) => i !== at);
      if (!rest.length) return { tier: NUMBER_TIER, named: true };
      const m = matchOf({ ...summary, number: undefined }, kindName, rest, rest.join(' '));
      if (m) return { tier: NUMBER_TIER, named: true };
    }
  }
  return matchText(summary, kindName, words, phrase);
}
function matchText(summary, kindName, words, phrase) {
  const title = fold(summary.title);
  const inTitle = words.filter((w) => title.includes(w)).length;
  if (inTitle === words.length) return { tier: title.replace(/\s+/g, ' ').includes(phrase) ? 0 : 1, named: true };
  const line = `${title}\n${fold(summary.subtitle)}`;
  let left = words.filter((w) => !line.includes(w));
  const named = left.length < words.length;
  if (!left.length) return { tier: 2, named };
  const about = fold([kindName, summary.category, summary.place && summary.place.name].filter(Boolean).join('\n'));
  left = left.filter((w) => !about.includes(w));
  if (!left.length) return { tier: 3, named };
  if (!summary.text) return null;
  const text = fold(summary.text);
  return left.every((w) => text.includes(w)) ? { tier: 4, named } : null;
}

// A text folded a character at a time, with where each folded character stands in it: { s, from, to }.
function foldMap(text) {
  let s = '';
  const from = [];
  const to = [];
  let i = 0;
  for (const ch of text) {
    const f = fold(ch);
    if (!f && to.length) to[to.length - 1] = i + ch.length; // a mark on its own belongs to the letter before it
    for (let k = 0; k < f.length; k += 1) { from.push(i); to.push(i + ch.length); }
    s += f;
    i += ch.length;
  }
  return { s, from, to };
}

// A line of context around the first place in `text` where a word is found: { where, snippet, at }, or null when none is.
function snippetOf(text, words) {
  const map = foldMap(text);
  let first = null;
  for (const w of words) {
    const p = map.s.indexOf(w);
    if (p >= 0 && (!first || p < first.p)) first = { p, w };
  }
  if (!first) return null;
  const start = map.from[first.p];
  const end = map.to[first.p + first.w.length - 1];
  let a = Math.max(0, start - AROUND);
  let b = Math.min(text.length, end + AROUND);
  // Cut between words where there is a space to cut at, and never inside a pair of surrogates.
  if (a > 0 && /\S/.test(text[a - 1])) { const gap = text.slice(a, start).search(/\s/); if (gap >= 0) a += gap; }
  if (b < text.length && /\S/.test(text[b])) { const gap = text.slice(end, b).search(/\s\S*$/); if (gap >= 0) b = end + gap; }
  if (/[\udc00-\udfff]/.test(text[a] || '')) a += 1;
  if (/[\ud800-\udbff]/.test(text[b - 1] || '')) b -= 1;
  const snippet = `${a > 0 ? '…' : ''}${text.slice(a, b).replace(/\s+/g, ' ').trim()}${b < text.length ? '…' : ''}`;
  const line = foldMap(snippet);
  const found = [];
  for (const w of words) for (let p = line.s.indexOf(w); p >= 0; p = line.s.indexOf(w, p + w.length)) found.push([line.from[p], line.to[p + w.length - 1]]);
  found.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  const at = [];
  for (const [s, e] of found) {
    const last = at[at.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e); else at.push([s, e]);
  }
  return { where: 'text', snippet, at };
}

// --- order, pure -----------------------------------------------------------------------------------------------------------
const collator = new Intl.Collator('en');
// Best first: the tier, not done before done, on the person first, the nearest day to today first (undated last).
const byWorth = (a, b) => a.tier - b.tier || a.done - b.done || b.on - a.on || (a.away === b.away ? 0 : a.away - b.away);
const byRow = (a, b) => byWorth(a, b) || collator.compare(a.summary.title, b.summary.title);

// How many days from today a summary's `when` is, either way; Infinity with none.
function awayOf(summary, today, todayStart) {
  const { when } = summary;
  const isDay = typeof when === 'string' && YMD.test(when);
  const days = isDay ? Math.round((ymdMs(when) - ymdMs(today)) / DAY) : Math.floor((msOf(when) - todayStart) / DAY);
  return Number.isFinite(days) ? Math.abs(days) : Infinity;
}
// A time a module keeps in milliseconds as ISO; anything else as it is.
const shownTime = (v) => (typeof v === 'number' ? new Date(v).toISOString() : v);
// Whether there is a time to give: a number no date can hold is none (a stored value is not to be trusted).
const validTime = (v) => v !== undefined && (typeof v !== 'number' || Math.abs(v) <= 8.64e15);

function mountSearch(app, deps) {
  const { word, visits, homeSpacesOf, spaceIcon, serverZone, shownModule, kindNameOf, scanMax = SCAN_MAX } = deps;
  const { walk } = makeWalk(deps);
  const personOf = personGate(deps, { guest: () => 'Search is for people with an account.', key: 'The access key has no search. Sign in to search.', agent: 'Search is for people with an account.' });

  // The words asked for: { q } or { error }.
  function wordsFrom(raw) {
    const q = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
    const length = [...q].length;
    if (length < Q_MIN || !wordsOf(q).length) return { error: `Type at least ${Q_MIN} characters to search for.` };
    if (length > Q_MAX) return { error: `That is too long to search for. Use up to ${Q_MAX} characters.` };
    return { q };
  }

  // `q` searched for one person: in `homes` (the spaces to read) and, with `own`, in what is in no space. Writes nothing.
  function searchOf(user, q, { homes, own, rowsMax, filters, homesTotal }) {
    const words = wordsOf(q);
    const phrase = fold(q);
    const now = Date.now();
    const today = wallOf(now, serverZone()).ymd;
    const todayStart = dayStart(today, serverZone());
    const textKinds = new Map();
    const kindNames = new Map(); // produced kind -> what it is called here, worked out once for a search
    const weekFrom = dayStart(today, serverZone());
    const weekTo = dayStart(addDays(today, filters.when === 'today' ? 1 : WEEK_DAYS), serverZone());
    const lastDay = addDays(today, (filters.when === 'today' ? 1 : WEEK_DAYS) - 1);
    // Whether a summary's `when` (to its `end`) touches today, or today's week: as Today's week strip counts days. The summary only,
    // so a date kept from the person (refScope's `hide`) can never decide it.
    const inRange = (summary) => {
      const first = summary.when;
      if (first === undefined || first === null || first === '') return false;
      const last = summary.end !== undefined && summary.end !== null && summary.end !== '' ? summary.end : first;
      const isDay = typeof first === 'string' && YMD.test(first);
      if (isDay) {
        const to = typeof last === 'string' && YMD.test(last) ? last : first;
        return first <= lastDay && to >= today;
      }
      const a = msOf(first);
      if (!Number.isFinite(a)) return false;
      const b = Math.max(a, Number.isFinite(msOf(last)) ? msOf(last) : a);
      return a < weekTo && b >= weekFrom;
    };
    const mine = [];
    const bySpace = new Map(); // space id -> its matches
    const visit = (listOf) => ({
      kind({ manifest, produce }) {
        if (!kindNames.has(produce)) kindNames.set(produce, kindNameOf(manifest, produce.name));
        const k = `${manifest.id}|${produce.kind}`;
        if (!produce.summary.text || textKinds.has(k)) return;
        const shown = shownModule(manifest);
        textKinds.set(k, { module: { id: manifest.id, name: shown.name, icon: shown.icon }, kind: produce.kind, kindName: kindNames.get(produce) });
      },
      row({ produce, space, moduleView, value, summary, done, hidden }) {
        const kindName = kindNames.get(produce);
        const m = words.length ? matchOf(summary, kindName, words, phrase) : { tier: 0, named: true };
        if (!m) return;
        if (filters.when && !inRange(summary)) return;
        const people = produce.today && produce.today.people;
        const on = Boolean(people) && !hidden(people) && [].concat(value[people] ?? []).includes(user.key);
        if (filters.me && !on) return;
        listOf(space).push({ ...m, summary, kindName, module: moduleView, done: Number(done), on: Number(on), away: awayOf(summary, today, todayStart), canDone: summary.done !== undefined || Boolean(done) });
      },
    });
    const every = { kinds: () => true, now, withText: true };
    // The first block reads what is in no space, then the spaces in the order given; a block after `after` only spaces. The walk
    // reads one space at a time, so a block ends between two spaces: a space that does not fit what is left is not read at all
    // (it starts the next block), except the first of a block, which is read as far as the limit allows.
    let left = scanMax;
    let cut = false;
    let next = null;
    let read = 0;
    let readAny = false;
    if (own) {
      const r = walk(user, { ...every, own: true, limit: left }, visit(() => mine));
      left -= r.scanned;
      cut = r.cut;
      readAny = true;
      if (r.cut && homes.length) next = homes[0].id;
    }
    for (let i = 0; i < homes.length && !(cut && next); i += 1) {
      const local = [];
      const r = walk(user, { ...every, only: new Set([homes[i].id]), limit: left }, visit(() => local));
      if (r.cut && readAny) { cut = true; next = homes[i].id; break; }
      if (local.length) bySpace.set(homes[i].id, local);
      left -= r.scanned;
      read += 1;
      readAny = true;
      if (r.cut) { cut = true; if (homes[i + 1]) next = homes[i + 1].id; break; }
    }

    const rowOf = ({ summary, kindName, module, named, done, on }) => {
      const match = !named && summary.text ? snippetOf(summary.text, words) : null;
      return {
        ref: summary.ref, title: summary.title, ...(summary.subtitle ? { subtitle: summary.subtitle } : {}),
        kind: summary.kind, kindName, module, ...(summary.number ? { number: summary.number } : {}),
        ...(validTime(summary.when) ? { when: shownTime(summary.when) } : {}), ...(validTime(summary.end) ? { end: shownTime(summary.end) } : {}),
        ...(summary.allDay !== undefined ? { allDay: summary.allDay } : {}), ...(done ? { done: true } : summary.done !== undefined ? { done: false } : {}),
        open: Boolean(summary.open), ...(on ? { on: true } : {}), ...(match ? { match } : {}),
      };
    };
    const group = (list) => ({ rows: list.slice(0, rowsMax).map(rowOf), more: Math.max(0, list.length - rowsMax) });

    // A copy and its original are one row, the original, wherever each of them is.
    const kept = new Set(onePerPair([...mine, ...[...bySpace.values()].flat()], (x) => x.summary));
    // The counts for the filter choices: what the words, `when` and `person` left, before `kind` and `state`.
    const kindCount = new Map();
    const states = { open: 0, done: 0 };
    for (const x of [...mine, ...[...bySpace.values()].flat()]) {
      if (!kept.has(x)) continue;
      const c = kindCount.get(x.summary.kind) || { kind: x.summary.kind, kindName: x.kindName, module: x.module, count: 0 };
      c.count += 1;
      kindCount.set(x.summary.kind, c);
      if (x.canDone) states[x.done ? 'done' : 'open'] += 1;
    }
    const passes = (x) => (!filters.kinds || filters.kinds.has(x.summary.kind))
      && (!filters.state || (x.canDone && filters.state.has(x.done ? 'done' : 'open')));
    // With no words the order is the newest `when` first (a stable sort: undated and ties stay in the walk's order).
    const newest = (a, b) => (b.ms - a.ms) || 0;
    const stamp = (x) => { const w = x.summary.when; x.ms = typeof w === 'string' && YMD.test(w) ? ymdMs(w) : msOf(w); if (!Number.isFinite(x.ms)) x.ms = -Infinity; return x; };
    const better = words.length ? byWorth : (a, b) => newest(a, b);
    const inOrder = (list) => list.filter((x) => kept.has(x) && passes(x)).map(words.length ? (x) => x : stamp).sort(words.length ? byRow : newest);
    const yours = inOrder(mine);
    const visited = visits.of(user.key).spaces;
    const groups = homes.map((space) => ({ space, list: inOrder(bySpace.get(space.id) || []) })).filter((g) => g.list.length)
      .sort((a, b) => better(a.list[0], b.list[0]) || (visited[b.space.id] || 0) - (visited[a.space.id] || 0) || a.space.name.localeCompare(b.space.name));
    return {
      q,
      ...(yours.length ? { yours: group(yours) } : {}),
      groups: groups.slice(0, GROUPS_MAX).map(({ space, list }) => ({ space: { id: space.id, name: space.name, icon: spaceIcon(space), tone: spaceTone(space) }, ...group(list) })),
      moreGroups: Math.max(0, groups.length - GROUPS_MAX),
      cut,
      homesTotal,
      read,
      ...(next ? { next } : {}),
      facets: { kinds: [...kindCount.values()].sort((a, b) => b.count - a.count || collator.compare(a.kindName, b.kindName)), states },
      textKinds: [...textKinds.values()],
    };
  }

  // One filter's values: a repeated param or a comma list, as a list of text; null when one is not text or there are too many.
  function listFrom(raw) {
    const list = [].concat(raw ?? []);
    if (list.some((v) => typeof v !== 'string')) return null;
    const out = [...new Set(list.flatMap((v) => v.split(',')).map((v) => v.trim()).filter(Boolean))];
    return out.length > LIST_MAX ? null : out;
  }
  // The filters asked for: { filters, set } or { error }. `set` is whether any narrows the search.
  function filtersFrom(query) {
    const kinds = listFrom(query.kind);
    if (!kinds || kinds.some((k) => !KIND_RE.test(k))) return { error: 'That is not the id of a kind.' };
    const state = listFrom(query.state);
    if (!state || state.some((v) => v !== 'open' && v !== 'done')) return { error: 'The state is open or done.' };
    const when = listFrom(query.when);
    if (!when || when.some((v) => v !== 'today' && v !== 'week' && v !== 'any')) return { error: 'The when is today, week or any.' };
    const person = listFrom(query.person);
    if (!person || person.some((v) => v !== 'me')) return { error: 'The person is me.' };
    const filters = {
      kinds: kinds.length ? new Set(kinds) : null,
      state: state.length ? new Set(state) : null,
      when: !when.length || when.includes('any') ? null : when.includes('week') ? 'week' : 'today',
      me: person.length > 0,
    };
    return { filters, set: Boolean(filters.kinds || filters.state || filters.when || filters.me) };
  }

  app.get('/api/search', (req, res) => {
    const user = personOf(req, res);
    if (!user) return;
    const given = filtersFrom(req.query);
    if (given.error) return res.status(400).json({ error: given.error });
    // With a filter set, the words may be left out; typed words are still checked.
    const typed = req.query.q !== undefined && req.query.q !== '';
    const asked = !typed && given.set ? { q: '' } : wordsFrom(req.query.q);
    if (asked.error) return res.status(400).json({ error: asked.error });
    let homes = homeSpacesOf(user);
    let own = true;
    const one = req.query.space !== undefined && req.query.space !== '';
    if (one) {
      const id = req.query.space;
      if (typeof id !== 'string' || !SPACE_ID_RE.test(id)) return res.status(400).json({ error: `That is not the id of ${word('space', { a: true })}.` });
      own = id === YOURS;
      homes = own ? [] : homes.filter((r) => r.id === id);
      if (!own && !homes.length) return res.status(404).json({ error: `There is no such ${word('space')}.` });
    }
    const homesTotal = homes.length;
    // Keep searching: the next block starts at a space the person may search. A space they may not read, one that is not there
    // and a bad id all get the one answer, so nothing is said about spaces they cannot read.
    if (req.query.after !== undefined && req.query.after !== '') {
      const at = typeof req.query.after === 'string' ? homes.findIndex((r) => r.id === req.query.after) : -1;
      if (at < 0) return res.status(400).json({ error: `That is not the id of ${word('space', { a: true })} to continue from.` });
      homes = homes.slice(at);
      own = false;
    }
    res.set('Cache-Control', 'no-store');
    res.json(searchOf(user, asked.q, { homes, own, rowsMax: one ? ONE_GROUP_ROWS : GROUP_ROWS, filters: given.filters, homesTotal }));
  });
}

module.exports = { mountSearch, fold, wordsOf, matchOf, snippetOf };
