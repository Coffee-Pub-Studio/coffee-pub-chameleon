// Study Guide (documentation/plans/plan-study-guide.md): flash cards and practice tests for a space. One page: the list of
// decks and tests beside the open one, or one at a time when the module is narrow.
//
// Storage: `deck:<id>` and `test:<id>` are the two kinds; `progress:<deck>:<person>` is which pairs a person knows;
// `attempt:<test>:<person>:<n>` is one go at a test. Everyone who can see the module sees everyone's results.
(async function () {
  'use strict';

  const host = (document.currentScript && document.currentScript.host) || window.host;
  const root = host.root;
  const $ = (id) => root.getElementById(id);

  function showMsg(title, text, retry) {
    $('loading').hidden = true;
    const m = $('msg');
    const head = document.createElement('h2');
    head.className = 'sdk-empty-title';
    head.textContent = title;
    const line = document.createElement('p');
    line.className = 'sdk-empty-text';
    line.textContent = text || '';
    const parts = [head, line];
    if (retry) {
      const again = document.createElement('button');
      again.type = 'button';
      again.className = 'btn';
      again.textContent = 'Retry';
      again.addEventListener('click', () => { m.hidden = true; $('loading').hidden = false; retry(); });
      parts.push(again);
      m.dataset.kind = 'error';
    }
    m.replaceChildren(...parts);
    m.hidden = false;
  }
  const { esc, id: newId } = host.util;

  /*__LIB__*/

  let info;
  try {
    info = await host.ready();
  } catch (err) {
    showMsg('Study Guide could not start', err.message, () => location.reload());
    return;
  }
  const me = info.user.key;
  const canStudy = host.can('study');
  const canCreate = host.can('create');
  const canApprove = host.can('approve');
  const label = (key, opts) => host.util.label(key, opts);
  const Label = (key, many) => label(key, { cap: true, many });

  let prefs = { approveFirst: true };
  await host.settings.get().then((v) => { prefs = { ...prefs, ...v }; }).catch(() => {});
  host.settings.onChange((v) => { prefs = { ...prefs, ...v }; });

  const decks = new Map(); // id -> { value, version }
  const tests = new Map();
  const progress = new Map(); // `${deck}:${person}` -> value
  const attempts = new Map(); // `${test}:${person}:${n}` -> value
  const storeOf = (kind) => (kind === 'deck' ? decks : tests);

  let open = null; // { kind, id }
  let session = null; // studying: { kind: 'deck', queue, flipped, answered } or { kind: 'test', at, answers, done }

  // --- storage ----------------------------------------------------------------

  function apply(key, value, version, deleted) {
    const at = key.indexOf(':');
    const prefix = key.slice(0, at);
    const rest = key.slice(at + 1);
    const map = { deck: decks, test: tests, progress, attempt: attempts }[prefix];
    if (!map) return false;
    if (deleted || !value) map.delete(rest);
    else map.set(rest, prefix === 'deck' || prefix === 'test' ? { value, version } : value);
    return true;
  }
  async function load() {
    for (const map of [decks, tests, progress, attempts]) map.clear();
    for (const prefix of ['deck:', 'test:', 'progress:', 'attempt:']) {
      for (const item of await host.storage.list(prefix)) apply(item.key, item.value, item.version);
    }
  }
  host.on('change', (e) => { if (apply(e.key, e.value, e.version, e.deleted)) render(); });
  host.on('changes', (e) => {
    const list = Array.isArray(e.changes) ? e.changes : [];
    if (list.some((c) => !c.deleted && c.value === undefined)) { load().then(render).catch(() => {}); return; }
    let any = false;
    for (const c of list) any = apply(c.key, c.value, c.version, c.deleted) || any;
    if (any) render();
  });
  host.on('reconnected', () => { load().then(render).catch(() => {}); });

  function note(text) {
    $('note').textContent = text || '';
    $('note').hidden = !text;
    if (text) setTimeout(() => { $('note').hidden = true; }, 6000);
  }

  // --- who may, and what is shown ---------------------------------------------

  // A draft is for the people who approve; everyone else does not see it (the page's rule, the plan's "The approval switch").
  const visible = (kind) => [...storeOf(kind).values()].map((x) => x.value)
    .filter((v) => !v.draft || canApprove)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const mayChange = (v) => canApprove || (canCreate && v.byKey === me);
  const listOf = (kind, v) => v[SG_KINDS[kind].list] || [];
  const current = () => {
    if (!open) return null;
    const x = storeOf(open.kind).get(open.id);
    return x && (!x.value.draft || canApprove) ? x : null;
  };
  const progressOf = (deckId) => progress.get(`${deckId}:${me}`);
  const attemptsOf = (testId) => [...attempts].filter(([k]) => k.startsWith(`${testId}:`)).map(([k, v]) => ({ ...v, person: k.split(':')[1] }))
    .sort((a, b) => (b.at || 0) - (a.at || 0));

  const countWords = (kind, v) => {
    const n = listOf(kind, v).length;
    return kind === 'deck' ? `${n} ${label('flashcard', { many: n !== 1 })}` : `${n} ${n === 1 ? 'question' : 'questions'}`;
  };

  // --- drawing ----------------------------------------------------------------

  function rowHtml(kind, v) {
    const on = open && open.kind === kind && open.id === v.id;
    let sub = countWords(kind, v);
    if (kind === 'deck' && canStudy && progressOf(v.id)) sub += ` \u00b7 you know ${sgKnown(v.pairs, progressOf(v.id))}`;
    if (kind === 'test') {
      const mine = attemptsOf(v.id).find((a) => a.person === me);
      if (mine) sub += ` \u00b7 last ${mine.score} of ${mine.total}`;
    }
    return `<button type="button" class="sdk-row entry-btn ${on ? 'on' : ''}" data-open="${kind}:${esc(v.id)}" ${on ? 'aria-current="true"' : ''}><span class="name">${esc(v.title)}</span><span class="sub">${esc(sub)}</span></button>`;
  }
  const groupHtml = (title, rows) => (rows.length ? `<section class="sdk-list-group"><h4 class="sdk-group-head">${esc(title)}</h4><div class="sdk-card-list">${rows.join('')}</div></section>` : '');

  function renderList() {
    const all = { deck: visible('deck'), test: visible('test') };
    const waiting = [...all.deck.filter((v) => v.draft).map((v) => rowHtml('deck', v)), ...all.test.filter((v) => v.draft).map((v) => rowHtml('test', v))];
    const html = groupHtml('Waiting for you', waiting)
      + groupHtml(Label('deck', true), all.deck.filter((v) => !v.draft).map((v) => rowHtml('deck', v)))
      + groupHtml(Label('test', true), all.test.filter((v) => !v.draft).map((v) => rowHtml('test', v)));
    const empty = canCreate ? `Nothing to study yet. Use + to make a ${label('deck')} or a ${label('test')}, or ask your agent to.` : 'Nothing to study yet.';
    $('list').innerHTML = html || `<p class="sdk-empty">${esc(empty)}</p>`;
    if (host.status) host.status.set(all.deck.length + all.test.length ? [{ text: `${all.deck.length} ${label('deck', { many: all.deck.length !== 1 })}` }, { text: `${all.test.length} ${label('test', { many: all.test.length !== 1 })}` }] : []).catch(() => {});
  }

  function topHtml(v) {
    return `<div class="top">${narrow ? '<button type="button" class="btn btn-small" data-back>Back</button>' : ''}<h2 tabindex="-1">${esc(v.title)}</h2>${mayChange(v) ? '<button type="button" class="sdk-icon-btn btn-quiet btn-small sdk-more" data-menu aria-haspopup="menu" aria-label="Actions" data-tip="Actions"></button>' : ''}</div>${v.source ? '<div data-source></div>' : ''}`;
  }

  // A draft, read in full with its answers, then approved or deleted.
  function draftHtml(kind, v) {
    const rows = kind === 'deck'
      ? v.pairs.map((p) => `<li><strong>${esc(p.front)}</strong><br>${esc(p.back)}</li>`)
      : v.questions.map((q) => `<li><strong>${esc(q.ask)}</strong><br>${q.choices.map((c, i) => (i === q.right ? `<strong>${esc(c)} (right)</strong>` : esc(c))).join('<br>')}${q.why ? `<p class="muted">${esc(q.why)}</p>` : ''}</li>`);
    return `<p class="muted">Made by ${esc(v.by || 'someone')}. Only people who approve can see it until you do.</p>
      <div class="answers"><button type="button" class="btn btn-primary" data-approve>Approve</button><button type="button" class="btn" data-edit>Edit</button><button type="button" class="btn btn-danger" data-delete>Delete</button></div>
      <ul class="review">${rows.join('')}</ul>`;
  }

  function deckHtml(v) {
    if (!session) session = { kind: 'deck', queue: sgQueue(v.pairs, progressOf(v.id)), flipped: false };
    const byId = new Map(v.pairs.map((p) => [p.id, p]));
    session.queue = session.queue.filter((id) => byId.has(id));
    const p = byId.get(session.queue[0]);
    const known = sgKnown(v.pairs, progressOf(v.id));
    const results = [...progress].filter(([k]) => k.startsWith(`${v.id}:`)).map(([, x]) => `<li>${esc(x.name || 'Someone')}: knows ${sgKnown(v.pairs, x)} of ${v.pairs.length}</li>`);
    const resultsHtml = results.length ? `<h4 class="sdk-group-head">Results</h4><p class="muted">Everyone here can see these.</p><ul class="review">${results.join('')}</ul>` : '';
    if (!p) return `<div class="study"><p class="score">You know all ${v.pairs.length}.</p><div class="answers"><button type="button" class="btn btn-primary" data-again>Go through them all again</button></div></div>${resultsHtml}`;
    const controls = session.flipped && canStudy
      ? '<div class="answers"><button type="button" class="btn" data-answer="no">Still learning</button><button type="button" class="btn btn-primary" data-answer="yes">Knew it</button></div>'
      : '';
    return `<div class="study"><p class="muted">${session.queue.length} to go \u00b7 you know ${known} of ${v.pairs.length}</p>
      <button type="button" class="flip ${session.flipped ? 'back' : ''}" data-flip aria-live="polite"><span class="side">${session.flipped ? 'Answer' : 'Tap to flip'}</span><span>${esc(session.flipped ? p.back : p.front)}</span></button>${controls}</div>${resultsHtml}`;
  }

  function testHtml(v) {
    if (!session) session = { kind: 'test', at: -1, answers: [], done: false };
    const results = attemptsOf(v.id).map((a) => `<li>${esc(a.name || 'Someone')}: ${a.score} of ${a.total}, ${esc(new Date(a.at).toLocaleDateString([], { month: 'short', day: 'numeric' }))}</li>`);
    const resultsHtml = results.length ? `<h4 class="sdk-group-head">Results</h4><p class="muted">Everyone here can see these.</p><ul class="review">${results.slice(0, 30).join('')}</ul>` : '';
    if (session.done) {
      const wrong = v.questions.map((q, i) => ({ q, i })).filter(({ q, i }) => session.answers[i] !== q.right);
      return `<p class="score">${sgScore(v.questions, session.answers)} of ${v.questions.length}</p>
        <ul class="review">${wrong.map(({ q, i }) => `<li><strong>${esc(q.ask)}</strong><br>You chose: ${esc(q.choices[session.answers[i]] || 'nothing')}<br>Right answer: ${esc(q.choices[q.right])}${q.why ? `<p class="muted">${esc(q.why)}</p>` : ''}</li>`).join('')}</ul>
        <div class="answers"><button type="button" class="btn btn-primary" data-again>Try again</button></div>${resultsHtml}`;
    }
    if (session.at < 0) {
      return `<p class="muted">${esc(countWords('test', v))}</p>${canStudy ? '<div class="answers"><button type="button" class="btn btn-primary" data-start>Start</button></div>' : ''}${resultsHtml}`;
    }
    const q = v.questions[session.at];
    const last = session.at === v.questions.length - 1;
    return `<div class="study"><p class="muted">Question ${session.at + 1} of ${v.questions.length}</p><p class="ask">${esc(q.ask)}</p>
      <div class="sdk-choice-list choices" role="radiogroup" aria-label="Choices">${q.choices.map((c, i) => `<label class="sdk-choice-row"><input type="radio" name="choice" value="${i}" ${session.answers[session.at] === i ? 'checked' : ''}><span>${esc(c)}</span></label>`).join('')}</div>
      <div class="answers"><button type="button" class="btn btn-primary" data-next ${session.answers[session.at] === undefined ? 'disabled' : ''}>${last ? 'Finish' : 'Next'}</button></div></div>`;
  }

  function renderOpen() {
    const x = current();
    if (!x) {
      $('open').innerHTML = '<p class="sdk-empty">Choose something to study.</p>';
      return;
    }
    const v = x.value;
    $('open').innerHTML = topHtml(v) + (v.draft ? draftHtml(open.kind, v) : open.kind === 'deck' ? deckHtml(v) : testHtml(v));
    const more = $('open').querySelector('[data-menu]');
    if (more) host.ui.moreButton(more, { label: 'Actions' });
    drawSource(v);
  }

  async function drawSource(v) {
    const at = $('open').querySelector('[data-source]');
    if (!at || !v.source || !host.objects) return;
    try {
      const [s] = await host.objects.resolve([v.source]);
      if (!s || s.error || !at.isConnected) return;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sdk-chip-tag';
      b.textContent = `Made from ${s.title}`;
      b.addEventListener('click', () => host.objects.open(v.source).catch((err) => note(err.message)));
      at.replaceChildren(b);
    } catch (err) { /* the source is gone or not readable: say nothing */ }
  }

  let narrow = false;
  // Which thing has focus is found again after a redraw, by its data attribute.
  function focusSpot() {
    const a = root.activeElement;
    if (!a || !$('split').contains(a)) return null;
    if (a.name === 'choice') return `input[name="choice"][value="${a.value}"]`;
    const attr = [...a.attributes].find((t) => t.name.startsWith('data-'));
    return attr ? `[${attr.name}="${CSS.escape(attr.value)}"]` : null;
  }
  function render() {
    if ($('app').hidden) return;
    if (open && !current()) { open = null; session = null; }
    const spot = focusSpot();
    renderList();
    renderOpen();
    $('split').classList.toggle('showing', Boolean(open));
    if (spot) $('split').querySelector(spot)?.focus({ preventScroll: true });
  }

  function select(kind, id) {
    open = { kind, id };
    session = null;
    render();
    $('open').querySelector('h2')?.focus({ preventScroll: true });
  }
  function back() {
    const was = open && `${open.kind}:${open.id}`;
    open = null;
    session = null;
    render();
    if (was) $('list').querySelector(`[data-open="${CSS.escape(was)}"]`)?.focus();
  }

  // --- studying ---------------------------------------------------------------

  async function answer(knew) {
    const x = current();
    if (!x || !canStudy || session?.kind !== 'deck' || !session.flipped) return;
    const id = session.queue.shift();
    if (!knew) session.queue.push(id);
    session.flipped = false;
    const key = `${x.value.id}:${me}`;
    const value = { pairs: { ...(progress.get(key)?.pairs || {}), [id]: { known: knew, at: Date.now() } }, name: info.user.name };
    progress.set(key, value);
    render();
    $('open').querySelector('[data-flip]')?.focus({ preventScroll: true });
    try {
      await host.storage.set(`progress:${key}`, value);
    } catch (err) {
      note(`That was not saved: ${err.message}`);
    }
  }
  function flip() {
    if (session?.kind !== 'deck') return;
    session.flipped = !session.flipped;
    render();
    $('open').querySelector('[data-flip]')?.focus({ preventScroll: true });
  }
  async function next() {
    const x = current();
    if (!x || session?.kind !== 'test' || session.answers[session.at] === undefined) return;
    const v = x.value;
    if (session.at < v.questions.length - 1) {
      session.at += 1;
      render();
      $('open').querySelector('input[name="choice"]')?.focus({ preventScroll: true });
      return;
    }
    session.done = true;
    const value = { answers: session.answers.slice(), score: sgScore(v.questions, session.answers), total: v.questions.length, at: Date.now(), name: info.user.name };
    const key = `${v.id}:${me}:${newId()}`;
    attempts.set(key, value);
    render();
    try {
      await host.storage.set(`attempt:${key}`, value);
    } catch (err) {
      note(`Your score was not saved: ${err.message}`);
    }
  }

  // --- approving, deleting ----------------------------------------------------

  async function save(kind, value, version) {
    const saved = await host.storage.set(`${kind}:${value.id}`, value, version === undefined ? undefined : { version });
    apply(`${kind}:${value.id}`, saved.value || value, saved.version);
    // What it was made from stays linked to it, so that object can show it (the server links an agent's own at once).
    if (value.source && host.objects) host.objects.setLinks(host.objects.make(kind, value.id), [value.source]).catch(() => {});
  }
  async function approve() {
    const x = current();
    if (!x || !canApprove) return;
    try {
      await save(open.kind, { ...x.value, draft: false, approvedBy: me }, x.version);
    } catch (err) {
      note(err.status === 409 ? 'Someone changed it first. Read it again, then approve.' : err.message);
      await load().catch(() => {});
    }
    render();
  }
  async function remove() {
    const x = current();
    if (!x || !mayChange(x.value)) return;
    const { kind, id } = open;
    const sure = await host.ui.confirm({ title: `Delete "${x.value.title}"?`, message: 'Everyone\'s results for it are deleted too.', action: 'Delete', kind: 'destructive' });
    if (!sure) return;
    try {
      await host.storage.delete(`${kind}:${id}`);
      storeOf(kind).delete(id);
      open = null;
      session = null;
    } catch (err) {
      note(err.message);
    }
    render();
  }

  // --- the form ---------------------------------------------------------------

  let editing = null; // { kind, id (null for new), version, locked }
  let opened = null;

  function entryRow(kind, entry) {
    const e = entry || {};
    const row = document.createElement('div');
    row.className = 'entry-row';
    row.dataset.id = e.id || '';
    const n = $('f-entries').children.length + 1;
    const field = (cls, text, value, max, tag = 'input') => {
      const el = document.createElement(tag);
      if (tag === 'input') el.type = 'text';
      else el.rows = 2;
      el.className = cls;
      el.maxLength = max;
      el.value = value || '';
      el.placeholder = text;
      el.setAttribute('aria-label', `${text}, number ${n}`);
      if (tag === 'input') return el;
      const box = document.createElement('label'); // the long fields say what they are once they are filled in too
      box.className = 'entry-field';
      const name = document.createElement('span');
      name.className = 'sdk-label';
      name.textContent = text;
      box.append(name, el);
      el.placeholder = '';
      return box;
    };
    if (kind === 'deck') {
      row.append(field('e-front', 'Front', e.front, SG_LIMITS.front, 'textarea'), field('e-back', 'Back', e.back, SG_LIMITS.back, 'textarea'));
    } else {
      row.append(field('e-ask', 'Question', e.ask, SG_LIMITS.ask, 'textarea'));
      const count = Math.max(4, e.choices ? e.choices.length : 0);
      for (let i = 0; i < Math.min(count + 1, SG_LIMITS.maxChoices); i += 1) {
        const line = document.createElement('div');
        line.className = 'choice-row';
        const right = document.createElement('input');
        right.type = 'radio';
        right.name = `right-${n}`;
        right.className = 'e-right';
        right.value = i;
        right.checked = e.right === i;
        right.setAttribute('aria-label', `Choice ${i + 1} is right, question ${n}`);
        line.append(right, field('e-choice', `Choice ${i + 1}`, e.choices && e.choices[i], SG_LIMITS.choice));
        row.append(line);
      }
      row.append(field('e-why', 'Why it is right (optional)', e.why, SG_LIMITS.why, 'textarea'));
    }
    $('f-entries').append(row);
    return row;
  }

  // The form's rows as entries, empty rows left out; a test's right choice follows the empty choices taken out.
  function formEntries(kind) {
    return [...$('f-entries').children].map((row) => {
      if (kind === 'deck') {
        const front = row.querySelector('.e-front').value.trim();
        const back = row.querySelector('.e-back').value.trim();
        return front || back ? { id: row.dataset.id, front, back } : null;
      }
      const ask = row.querySelector('.e-ask').value.trim();
      const all = [...row.querySelectorAll('.choice-row')].map((line) => ({ text: line.querySelector('.e-choice').value.trim(), right: line.querySelector('.e-right').checked }));
      const filled = all.filter((c) => c.text);
      if (!ask && !filled.length) return null;
      return { id: row.dataset.id, ask, choices: filled.map((c) => c.text), right: filled.findIndex((c) => c.right), why: row.querySelector('.e-why').value.trim() };
    }).filter(Boolean);
  }
  const snapshot = () => JSON.stringify([$('f-title').value, editing && !editing.locked ? formEntries(editing.kind) : []]);

  function fail(text) {
    $('f-error').textContent = text;
    $('f-error').hidden = !text;
  }

  const editor = host.ui.editor($('editor'), {
    size: 'medium',
    isDirty: () => opened !== null && snapshot() !== opened,
    onClose: () => { opened = null; editing = null; },
  });

  function openEditor(kind, x) {
    const v = x ? x.value : null;
    // A test somebody has taken keeps its questions (the server holds it too): only its title changes.
    const locked = kind === 'test' && v && attemptsOf(v.id).length > 0;
    editing = { kind, id: v ? v.id : null, version: x ? x.version : undefined, locked };
    fail('');
    $('editor-title').textContent = `${v ? 'Edit' : 'New'} ${label(kind)}`;
    $('f-title').value = v ? v.title : '';
    $('f-entries').replaceChildren();
    const entries = v ? listOf(kind, v) : [null, null].slice(0, kind === 'deck' ? 2 : 1);
    if (!locked) for (const e of entries) entryRow(kind, e);
    else {
      const p = document.createElement('p');
      p.className = 'muted';
      p.textContent = 'Someone has taken this test, so its questions stay as they are.';
      $('f-entries').append(p);
    }
    $('f-more').hidden = locked;
    $('f-save').textContent = 'Save';
    opened = snapshot();
    editor.open();
  }

  $('f-more').addEventListener('click', () => {
    if (!editing) return;
    if ($('f-entries').children.length >= SG_KINDS[editing.kind].max) return void fail(SG_KINDS[editing.kind].full);
    entryRow(editing.kind).querySelector('textarea').focus();
  });
  $('f-cancel').addEventListener('click', () => editor.cancel());
  $('form').addEventListener('submit', (e) => e.preventDefault());
  $('f-save').addEventListener('click', async () => {
    if (!editing) return;
    const { kind, id, version, locked } = editing;
    const k = SG_KINDS[kind];
    const had = id ? storeOf(kind).get(id)?.value : null;
    let value;
    try {
      const title = sgTitle($('f-title').value);
      let entries = had && locked ? had[k.list] : null;
      if (!entries) {
        const rows = formEntries(kind);
        if (!rows.length) throw new Error(kind === 'deck' ? `Add at least one ${label('flashcard')}.` : 'Add at least one question.');
        if (rows.length > k.max) throw new Error(k.full);
        entries = rows.map((r, i) => ({ id: r.id || newId(), ...k.read(r, i + 1) }));
      }
      value = had
        ? { ...had, title, [k.list]: entries }
        : { id: newId(), title, [k.list]: entries, draft: false, createdAt: Date.now(), by: info.user.name, byKey: me };
    } catch (err) {
      return void fail(err.message);
    }
    try {
      $('f-save').disabled = true;
      await save(kind, value, id ? version : undefined);
      editor.close();
      select(kind, value.id);
    } catch (err) {
      fail(err.status === 409 ? 'Someone changed it while you were editing. Close and open it again.' : err.message);
    } finally {
      $('f-save').disabled = false;
    }
  });

  // --- what the person does ---------------------------------------------------

  $('list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-open]');
    if (!b) return;
    const [kind, id] = b.dataset.open.split(':');
    select(kind, id);
  });
  $('open').addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    const has = (name) => t.hasAttribute(name);
    if (has('data-back')) return void back();
    if (has('data-flip')) return void flip();
    if (has('data-answer')) return void answer(t.dataset.answer === 'yes');
    if (has('data-approve')) return void approve();
    if (has('data-delete')) return void remove();
    if (has('data-edit')) return void openEditor(open.kind, current());
    if (has('data-next')) return void next();
    if (has('data-start')) { session = { kind: 'test', at: 0, answers: [], done: false }; render(); return void $('open').querySelector('input[name="choice"]')?.focus(); }
    if (has('data-again')) {
      const x = current();
      session = open.kind === 'deck'
        ? { kind: 'deck', queue: sgQueue(x.value.pairs, progressOf(x.value.id), true), flipped: false }
        : { kind: 'test', at: 0, answers: [], done: false };
      return void render();
    }
    if (has('data-menu')) {
      host.menu.show({
        id: `study-${open.kind}-${open.id}`,
        anchor: t,
        items: [
          { id: 'edit', label: 'Edit', icon: 'pen', onClick: () => openEditor(open.kind, current()) },
          { separator: true },
          { id: 'delete', label: `Delete ${label(open.kind)}`, icon: 'trash', danger: true, onClick: () => { remove(); } },
        ],
      });
    }
  });
  $('open').addEventListener('change', (e) => {
    if (e.target.name !== 'choice' || session?.kind !== 'test') return;
    session.answers[session.at] = Number(e.target.value);
    const n = $('open').querySelector('[data-next]');
    if (n) n.disabled = false;
  });
  // Space flips; the left and right arrows answer once it is flipped.
  $('split').addEventListener('keydown', (e) => {
    if (session?.kind !== 'deck' || e.altKey || e.ctrlKey || e.metaKey || e.target.closest('[data-open], input, textarea')) return;
    if (e.key === ' ' && (!e.target.closest('button') || e.target.closest('[data-flip]'))) { e.preventDefault(); flip(); }
    else if (session.flipped && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); answer(e.key === 'ArrowRight'); }
  });

  host.add.set(canCreate ? [{ id: 'deck', label: `New ${label('deck')}`, icon: 'clone' }, { id: 'test', label: `New ${label('test')}`, icon: 'list-check' }] : []).catch(() => {});
  host.on('add', (e) => { if (canCreate && (e.id === 'deck' || e.id === 'test')) openEditor(e.id); });

  if (host.objects && host.objects.onOpen) {
    host.objects.onOpen((ref) => { if ((ref.kind === 'deck' || ref.kind === 'test') && storeOf(ref.kind).has(ref.id)) select(ref.kind, ref.id); });
  }
  if (host.actions && host.actions.provide) {
    // A request from this page (not an agent's, which the server carries) runs the same library.
    host.actions.provide(host.actions.fromLibrary(ACTION_HANDLERS, {
      after: ({ writes }) => { for (const w of writes) apply(w.key, w.value, w.version); render(); },
    }));
  }

  if (window.ResizeObserver) {
    new ResizeObserver(() => {
      const w = $('split').clientWidth;
      if (!w) return;
      const now = w < 560;
      if (now === narrow) return;
      narrow = now;
      $('split').classList.toggle('narrow', narrow);
      render();
    }).observe($('split'));
  }

  async function start() {
    try {
      await load();
    } catch (err) {
      showMsg(`${info.module.name} could not load`, err.message, start);
      return;
    }
    $('msg').hidden = true;
    $('loading').hidden = true;
    $('app').hidden = false;
    render();
  }
  await start();
})();
