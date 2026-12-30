// Study Guide (documentation/plans/plan-study-guide.md): flash cards and practice tests for a space. One view at a time, as
// Documents: every deck and test, then one of them as a page, then studying it. Back is the title bar's.
//
// Storage: `deck:<id>` and `test:<id>` are the two kinds; `progress:<deck>:<person>` is which pairs a person knows and their
// place in the deck; `run:<test>:<person>` is a test they are partway through, removed when it is finished;
// `attempt:<test>:<person>:<n>` is one finished go; `retest:<test>:<person>` is which of its wrong questions they got right since.
// Everyone who can see the module sees everyone's results.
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
  const spaceId = String((info.context && info.context.spaceId) || '');
  const canStudy = host.can('study');
  const canCreate = host.can('create');
  const canApprove = host.can('approve');
  const label = (key, opts) => host.util.label(key, opts);
  const Label = (key, many) => label(key, { cap: true, many });

  // The page's icons, fetched once as inline SVG since it builds its markup from strings.
  const icons = new Map();
  await Promise.all(['clone', 'list-check', 'circle-check', 'circle-half-stroke', 'circle-xmark', 'play', 'shuffle', 'rotate', 'rotate-left', 'rotate-right', 'check', 'xmark', 'arrow-right', 'arrow-left', 'pen', 'trash', 'image']
    .map((name) => host.ui.icon(name).then((svg) => icons.set(name, svg)).catch(() => {})));
  const ic = (name) => `<span class="ic" aria-hidden="true">${icons.get(name) || ''}</span>`;

  const decks = new Map(); // id -> { value, version }
  const tests = new Map();
  const progress = new Map(); // `${deck}:${person}` -> value
  const runs = new Map(); // `${test}:${person}` -> value
  const attempts = new Map(); // `${test}:${person}:${n}` -> value
  const retests = new Map(); // `${test}:${person}` -> value
  const storeOf = (kind) => (kind === 'deck' ? decks : tests);

  let open = null; // { kind, id }
  // Studying, else the open one's page: { kind: 'deck', id, flipped, shown, picked } or { kind: 'test', run }, and once finished
  // { kind: 'test', run, done, score, best }.
  let session = null;

  // --- storage ----------------------------------------------------------------

  function apply(key, value, version, deleted, updatedAt) {
    const at = key.indexOf(':');
    const prefix = key.slice(0, at);
    const rest = key.slice(at + 1);
    const map = { deck: decks, test: tests, progress, run: runs, attempt: attempts, retest: retests }[prefix];
    if (!map) return false;
    if (deleted || !value) map.delete(rest);
    else map.set(rest, prefix === 'deck' || prefix === 'test' ? { value, version, updatedAt: updatedAt || new Date().toISOString() } : value); // just saved here: now
    return true;
  }
  async function load() {
    const found = [];
    for (const prefix of ['deck:', 'test:', 'progress:', 'run:', 'attempt:', 'retest:']) found.push(...await host.storage.list(prefix));
    for (const map of [decks, tests, progress, runs, attempts, retests]) map.clear();
    for (const item of found) apply(item.key, item.value, item.version, false, item.updatedAt);
    for (const [key, value] of keeping) apply(key, value);
  }

  // This person's own records (progress, run) are drawn at once and saved behind, one write of a key at a time: a quick second
  // answer never arrives before the first. `null` removes the record. Until a key is saved, what comes back live is older.
  const keeping = new Map(); // key -> the newest value
  const writing = new Map(); // key -> the promise that saves it
  function keep(key, value) {
    apply(key, value);
    keeping.set(key, value);
    if (!writing.has(key)) {
      writing.set(key, (async () => {
        try {
          for (;;) {
            const now = keeping.get(key);
            if (now) await host.storage.set(key, now);
            else await host.storage.delete(key);
            if (keeping.get(key) === now) return;
          }
        } finally {
          keeping.delete(key);
          writing.delete(key);
        }
      })());
    }
    return writing.get(key);
  }
  const keepOrSay = (key, value) => keep(key, value).then(() => true).catch((err) => {
    note(`That was not saved: ${err.message}`);
    load().then(render).catch(() => {}); // what is shown is what is stored
    return false;
  });

  host.on('change', (e) => { if (!keeping.has(e.key) && apply(e.key, e.value, e.version, e.deleted, e.updatedAt)) render(); });
  host.on('changes', (e) => {
    const list = Array.isArray(e.changes) ? e.changes : [];
    if (list.some((c) => !c.deleted && c.value === undefined)) { load().then(render).catch(() => {}); return; }
    let any = false;
    for (const c of list) any = (!keeping.has(c.key) && apply(c.key, c.value, c.version, c.deleted, c.updatedAt)) || any;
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
  const tagsOf = (v) => host.tags.known(v.tags || []); // a deleted tag is not shown
  const progressOf = (deckId) => progress.get(`${deckId}:${me}`);
  const attemptsOf = (testId) => [...attempts].filter(([k]) => k.startsWith(`${testId}:`)).map(([k, v]) => ({ ...v, person: k.split(':')[1], n: k.split(':')[2] }))
    .sort((a, b) => (b.at || 0) - (a.at || 0));

  // Why a test's questions cannot be changed now, or ''. The server holds it too (module.json's guards, `settled`).
  function heldWhy(testId) {
    if (attemptsOf(testId).length) return 'Someone has taken this test, so its questions stay as they are.';
    if (runs.has(`${testId}:${me}`)) return 'You are partway through this test. Finish it or start over before you change its questions.';
    if ([...runs.keys()].some((k) => k.startsWith(`${testId}:`))) return 'Someone is partway through this test, so its questions stay as they are until they finish or start over.';
    return '';
  }
  const lastOf = (testId) => attemptsOf(testId).find((a) => a.person === me);
  const missedOf = (v) => sgMissed(v.questions, lastOf(v.id), retests.get(`${v.id}:${me}`));
  const runOf = (v) => sgRunOf(v.questions, runs.get(`${v.id}:${me}`));

  const cardWords = (n) => `${n} ${label('flashcard', { many: n !== 1 })}`;
  const countWords = (kind, v) => {
    const n = listOf(kind, v).length;
    return kind === 'deck' ? cardWords(n) : `${n} ${n === 1 ? 'question' : 'questions'}`;
  };

  // --- drawing ----------------------------------------------------------------

  const barHtml = (done, total, name) => `<span class="sdk-progress sdk-progress-sm" role="progressbar" aria-label="${esc(name)}" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}" data-pct="${total ? Math.round((done / total) * 100) : 0}"><span class="sdk-progress-fill"></span></span>`;
  // A picture of the Vault, filled in once the page is drawn (drawPictures).
  const picHtml = (p, cls) => { const at = sgPictureOf(p.picture); return at ? `<span class="pic ${cls}" data-module="${esc(at.module)}" data-id="${esc(at.id)}"></span>` : ''; };
  const btnHtml = (action, words, icon, role = '', after = false) => `<button type="button" class="btn ${role}" data-do="${action}">${after ? '' : ic(icon)}<span>${esc(words)}</span>${after ? ic(icon) : ''}</button>`;

  // How far this person is, for the list: words, and a bar while they are partway.
  function stateHtml(kind, v) {
    if (v.draft) return '<span>Read and approve</span>';
    if (!canStudy) return '';
    if (kind === 'deck') {
      const mine = progressOf(v.id);
      if (!mine) return '<span>Not started</span>';
      const known = sgKnown(v.pairs, mine);
      if (known === v.pairs.length) return `${ic('circle-check')}<span>All ${known} known</span>`;
      return `<span>${known} of ${v.pairs.length} known</span>${barHtml(known, v.pairs.length, `${v.title}, how far you are`)}`;
    }
    const run = runOf(v);
    if (run) return `<span>Question ${run.position + 1} of ${v.questions.length}</span>${barHtml(run.answers.length, v.questions.length, `${v.title}, how far you are`)}`;
    const last = lastOf(v.id);
    return last ? `${ic('circle-check')}<span>Last score ${last.score} of ${last.total}</span>` : '<span>Not started</span>';
  }
  // --- the list: the SDK's (host.ui.objectList), as in Documents -----------------

  const TYPES = ['deck', 'test'];
  const paintBars = (el) => { for (const bar of el.querySelectorAll('[data-pct]')) bar.firstElementChild.style.setProperty('--pct', `${bar.dataset.pct}%`); };
  // One deck or test as the list has it: all that its row and thumbnail show, so it is drawn again only when that changed.
  const listed = () => TYPES.flatMap((kind) => visible(kind).map((v) => ({
    kind, id: v.id, title: v.title, about: `${countWords(kind, v)}${v.draft ? `, made by ${v.by || 'someone'}` : ''}`, draft: Boolean(v.draft), by: v.by || '',
    editedAt: storeOf(kind).get(v.id).updatedAt, tags: v.tags || [], state: stateHtml(kind, v), first: sgFirst(kind, v),
  })));
  let showing = 'all'; // Filters, Show: all, deck or test
  const listBox = document.createElement('div');
  listBox.className = 'wide';
  const list = host.ui.objectList(listBox, {
    label: 'study',
    looks: ['list', 'thumbs'],
    groups: [{ id: 'type', label: 'Type', of: (o) => [{ id: o.kind, label: Label(o.kind, true), order: TYPES.indexOf(o.kind) }] }, 'alpha', 'tag', 'author', 'date'],
    start: { look: 'list', group: 'type', sort: 'newest' },
    facts: (o) => ({ id: `${o.kind}:${o.id}`, title: o.title, tags: o.tags, author: o.by, editedAt: o.editedAt, pinned: o.draft ? { id: 'waiting', label: 'Waiting for you' } : null }),
    filters: () => [{ id: 'show', label: 'Show', single: true, value: 'all', options: [{ id: 'all', label: 'All' }, ...TYPES.map((kind) => ({ id: kind, label: Label(kind, true), count: visible(kind).length }))], test: (o, chosen) => chosen === 'all' || chosen === o.kind }],
    row: (o, box) => {
      const about = document.createElement('div');
      about.className = 'about';
      about.innerHTML = `<div class="says"><span class="line-sub">${ic(o.kind === 'deck' ? 'clone' : 'list-check')}${esc(o.about)}</span><span class="tags"></span></div>${o.state ? `<div class="state">${o.state}</div>` : ''}`;
      about.querySelector('.tags').append(...host.tags.known(o.tags).map((id) => host.tags.chip(id)).filter(Boolean));
      paintBars(about);
      box.append(about);
    },
    thumb: (o, box) => {
      box.innerHTML = `<div class="first" aria-hidden="true">${picHtml(o.first, 'pic-first')}${o.first.words ? `<p>${esc(o.first.words)}</p>` : ''}</div>`;
      const pic = box.querySelector('.pic');
      if (pic) near.observe(pic);
    },
    onOpen: (o) => select(o.kind, o.id),
    empty: () => (showing !== 'all' ? `No ${label(showing, { many: true })} yet.` : `Nothing to study yet. ${canCreate ? `Use + to make a ${label('deck')} or a ${label('test')}, or ask your agent to.` : 'What people make for you shows here.'}`),
    onChange: ({ filters }) => { showing = filters.show; },
  });

  const headHtml = (kind, v) => `<div class="head"><p class="quiet">${esc(Label(kind))}, ${esc(countWords(kind, v))}</p><h1 class="title" tabindex="-1">${esc(v.title)}</h1>${v.source ? '<div data-source></div>' : ''}<div class="tags" data-tags="${kind}:${esc(v.id)}"></div></div>`;
  const standingHtml = (words, bar, text, buttons) => `<section class="standing" aria-label="How far you are"><div class="reach"><p class="reach-words">${esc(words)}</p>${bar}<p class="quiet">${esc(text)}</p></div><div class="actions">${buttons}</div></section>`;
  // A draft: read below in full with its answers, then approved or deleted.
  const waitingHtml = (v) => standingHtml('Waiting for you', '', `Made by ${v.by || 'someone'}. Only people who approve can see it until you do.`, btnHtml('approve', 'Approve', 'check', 'btn-primary') + btnHtml('edit', 'Edit', 'pen') + btnHtml('delete', 'Delete', 'trash', 'btn-danger'));

  function deckStanding(v) {
    const mine = progressOf(v.id);
    const total = v.pairs.length;
    if (!mine) return standingHtml('Not started', '', 'Every answer is saved as you go.', btnHtml('start', 'Start', 'play', 'btn-primary') + btnHtml('shuffle', 'Shuffle', 'shuffle'));
    const known = sgKnown(v.pairs, mine);
    const bar = barHtml(known, total, 'How far you are');
    if (known === total) return standingHtml(`All ${total} known`, bar, 'Start over to go through them again.', btnHtml('over', 'Start over', 'rotate-left', 'btn-primary'));
    const shuffled = Array.isArray(mine.order);
    return standingHtml(`${known} of ${total} known`, bar, `${cardWords(total - known)} still to learn${shuffled ? ', in your shuffled order' : ''}. Every answer is saved as you go.`,
      btnHtml('start', 'Continue', 'play', 'btn-primary') + btnHtml('shuffle', shuffled ? 'Shuffle again' : 'Shuffle', 'shuffle') + btnHtml('over', 'Start over', 'rotate-left'));
  }
  // The choices with the right one marked, and why.
  const answersHtml = (q, why) => `<div><ul>${q.choices.map((c, i) => `<li${i === q.right ? ' data-right' : ''}>${esc(c)}${i === q.right ? ' (right)' : ''}</li>`).join('')}</ul>${why ? `<p class="quiet">${esc(why)}</p>` : ''}</div>`;
  function deckPage(v) {
    const seen = (canStudy && !v.draft && progressOf(v.id)?.pairs) || null;
    const mark = (p) => { const known = Boolean(seen[p.id] && seen[p.id].known); return `<span class="mark"${known ? ' data-known' : ''}>${ic(known ? 'circle-check' : 'circle-half-stroke')}${known ? 'Known' : 'To learn'}</span>`; };
    const results = [...progress].filter(([k]) => k.startsWith(`${v.id}:`)).map(([, x]) => `<li><b>${esc(x.name || 'Someone')}</b><span>knows ${sgKnown(v.pairs, x)} of ${v.pairs.length}</span></li>`);
    return `<article class="sheet page">${headHtml('deck', v)}${v.draft ? waitingHtml(v) : canStudy ? deckStanding(v) : ''}
      <section class="part"><h2 class="h2">${esc(Label('flashcard', true))}</h2><ol>${v.pairs.map((p) => `<li class="pair"${seen ? '' : ' data-wide'}><div class="pair-front">${picHtml(p, 'pic-small')}${p.front ? `<p>${esc(p.front)}</p>` : ''}</div>${p.style === 'choice' ? answersHtml(p, p.back) : `<p>${esc(p.back)}</p>`}${seen ? mark(p) : ''}</li>`).join('')}</ol></section>
      ${results.length ? `<section class="part"><h2 class="h2">Results</h2><p class="quiet">Everyone here can see these.</p><ul class="scores">${results.join('')}</ul></section>` : ''}</article>`;
  }

  function testStanding(v) {
    const total = v.questions.length;
    const run = runOf(v);
    const missed = missedOf(v).length;
    const retest = (role) => (missed ? btnHtml('retest', 'Retest missed', 'rotate', role) : '');
    const look = missed ? `${missed} to look at again from your last score. ` : '';
    if (run) return standingHtml(`Question ${run.position + 1} of ${total}`, barHtml(run.answers.length, total, 'How far you are'), `You answered ${run.answers.length}. ${run.answers.length === 1 ? 'It is' : 'They are'} saved, so you can go on from any device.${look ? ` ${look.trim()}` : ''}`, btnHtml('start', 'Continue', 'play', 'btn-primary') + retest('') + btnHtml('over', 'Start over', 'rotate-left'));
    const last = lastOf(v.id);
    return standingHtml(last ? `Last score ${last.score} of ${last.total}` : 'Not started', '', `${look}The questions and their choices are shuffled each time. Every answer is saved as you go.`, retest('btn-primary') + btnHtml('start', 'Start', 'play', missed ? '' : 'btn-primary'));
  }
  function testPage(v) {
    const day = (at) => new Date(at).toLocaleDateString([], { month: 'short', day: 'numeric' });
    const results = attemptsOf(v.id).slice(0, 30).map((a) => `<li><b>${esc(a.name || 'Someone')}</b><span>${a.score} of ${a.total}</span><span class="quiet">${esc(day(a.at))}</span></li>`);
    // The questions and answers are for the people who may change them, so a learner does not read them first.
    const questions = mayChange(v) ? `<section class="part"><h2 class="h2">Questions</h2>${v.draft ? '' : `<p class="quiet">Only people who can change this ${esc(label('test'))} see these here.</p>`}<ol>${v.questions.map((q) => `<li class="pair" data-wide><p class="pair-front">${esc(q.ask)}</p>${answersHtml(q, q.why)}</li>`).join('')}</ol></section>` : '';
    return `<article class="sheet page">${headHtml('test', v)}${v.draft ? waitingHtml(v) : canStudy ? testStanding(v) : ''}
      ${results.length ? `<section class="part"><h2 class="h2">Finished scores</h2><p class="quiet">Everyone here can see these. Start over does not clear them.</p><ul class="scores">${results.join('')}</ul></section>` : ''}${questions}</article>`;
  }

  const topHtml = (words, side, done, total) => `<div class="top"><p><b>${esc(words)}</b><span class="quiet">${esc(side)}</span></p>${barHtml(done, total, 'How far you are')}</div>`;
  const faceHtml = (side, words, pic = '') => `<span class="face" data-side="${side}">${side === 'back' ? '<span class="side">Answer</span>' : ''}${pic}${words ? `<span class="words"${words.length > 120 ? ' data-long' : ''}>${esc(words)}</span>` : ''}<span class="hint">${ic('rotate')}${side === 'back' ? 'Press to turn back' : 'Press to turn'}</span></span>`;
  const turnedHtml = () => (session.flipped ? btnHtml('no', 'Still learning', 'rotate-left') + btnHtml('yes', 'Knew it', 'check', 'btn-primary') : btnHtml('flip', 'Show answer', 'rotate', 'btn-primary'));

  // The place kept is where this person stopped; a deck changed since, or another device, moves it on to the next to learn.
  // One answered by its choices stays in view, saved already, until Next.
  const deckNow = (v) => {
    const held = session && session.picked !== undefined ? v.pairs.find((p) => p.id === session.id && p.style === 'choice' && session.shown.length === p.choices.length) : null;
    if (held) return { at: -1, pair: held };
    const mine = progressOf(v.id);
    const order = sgOrder(v.pairs, mine);
    const at = sgNextAt(order, mine, mine ? mine.position : 0);
    return { at, pair: at < 0 ? null : v.pairs.find((p) => p.id === order[at]) };
  };
  function studyDeck(v) {
    const { pair } = deckNow(v);
    const total = v.pairs.length;
    const known = sgKnown(v.pairs, progressOf(v.id));
    if (pair && session.id !== pair.id) Object.assign(session, { id: pair.id, flipped: false, shown: null, picked: undefined }); // another one never opens on its answer
    if (!pair) {
      return `<article class="sheet page"><div class="outcome"><p class="score"><b>${total}</b> of ${total}</p><h1 class="title" tabindex="-1">You know them all</h1><p>Every ${esc(label('flashcard'))} in ${esc(v.title)}.</p></div><div class="actions">${btnHtml('page', `Back to the ${label('deck')}`, 'arrow-left', 'btn-primary')}${btnHtml('over', 'Start over', 'rotate-left')}</div></article>`;
    }
    const top = topHtml(`${total - known} to go`, `You know ${known} of ${total}`, known, total);
    if (pair.style === 'choice') {
      if (!session.shown || session.shown.length !== pair.choices.length) session.shown = sgShuffle(pair.choices.map((c, i) => i)); // a new order each time it comes round
      return `<div class="study">${top}${paperHtml({ ...pair, ask: pair.front, why: pair.back }, session.shown, session.picked)}
        <div class="actions">${nextHtml('Next', session.picked !== undefined)}</div></div>`;
    }
    return `<div class="study">${top}
      <button type="button" class="flip" data-do="flip" data-face="${session.flipped ? 'back' : 'front'}">${faceHtml('front', pair.front, picHtml(pair, 'pic-large'))}${faceHtml('back', pair.back)}</button>
      <div class="actions" id="turned">${turnedHtml()}</div></div>`;
  }

  // A question and its choices in the order `shown`; once one is picked (`mine`), which is right, and why.
  function paperHtml(q, shown, mine) {
    const done = mine !== undefined;
    const choice = (i, n) => {
      const state = !done ? '' : i === q.right ? 'right' : i === mine ? 'wrong' : 'rest';
      const verdict = state === 'right' ? `<span class="verdict">${ic('check')}${mine === i ? 'Right' : 'Right answer'}</span>` : state === 'wrong' ? `<span class="verdict">${ic('xmark')}Your pick</span>` : '';
      return `<label class="sdk-choice-row sdk-choice-boxed choice"${state ? ` data-state="${state}"` : ''}><input type="radio" name="choice" value="${i}"${i === mine ? ' checked' : ''}${done ? ' disabled' : ''}><span class="letter" aria-hidden="true">${'ABCDE'[n]}</span><span class="choice-words">${esc(q.choices[i])}</span>${verdict}</label>`;
    };
    const right = mine === q.right;
    return `<div class="paper">${picHtml(q, 'pic-large')}<p class="ask" id="ask">${esc(q.ask)}</p>
      <div class="sdk-choice-list choices" role="radiogroup" aria-labelledby="ask">${shown.map(choice).join('')}</div>
      ${done ? `<div class="said" data-state="${right ? 'right' : 'wrong'}">${ic(right ? 'circle-check' : 'circle-xmark')}<p><b>${right ? 'Right.' : 'Not this time.'}</b> ${esc(q.why || '')}</p></div>` : ''}</div>`;
  }
  const nextHtml = (words, ready) => `<button type="button" class="btn btn-primary" data-do="next"${ready ? '' : ' disabled'}><span>${words}</span>${ic('arrow-right')}</button>`;

  function studyTest(v) {
    const { run, retest } = session;
    const total = run.order.length;
    const q = v.questions.find((x) => x.id === run.order[run.position]);
    const mine = run.answers[run.position];
    return `<div class="study test">${topHtml(retest ? `${total - run.position} to go` : `Question ${run.position + 1} of ${total}`, retest ? 'Retest missed' : v.title, run.answers.length, total)}
      ${paperHtml(q, run.choices[q.id], mine)}
      <div class="actions">${nextHtml(run.position === total - 1 ? 'Finish' : 'Next', mine !== undefined)}</div></div>`;
  }

  // The end of a go over the missed ones: practice, so no score is kept.
  function retestPage(v) {
    const total = session.run.order.length;
    const left = missedOf(v).length;
    const buttons = left ? btnHtml('retest', 'Go again', 'rotate-right', 'btn-primary') : btnHtml('start', runOf(v) ? `Continue the ${label('test')}` : `Take the whole ${label('test')}`, 'play', 'btn-primary');
    return `<article class="sheet page"><div class="outcome"><p class="score"><b>${session.got}</b> of ${total}</p><h1 class="title" tabindex="-1">${left ? 'Keep going' : 'Nothing left to look at again'}</h1><p>${session.got} right${left ? `, ${left} to look at again` : ''}. This was practice, so your scores stay as they are.</p></div>
      <div class="actions">${buttons}${btnHtml('page', `Back to the ${label('test')}`, 'arrow-left')}</div></article>`;
  }
  function resultPage(v) {
    const { run, score, best } = session;
    const total = v.questions.length;
    const byId = new Map(v.questions.map((q) => [q.id, q]));
    const asked = run.order.map((id, i) => ({ n: i + 1, q: byId.get(id), mine: run.answers[i] })).filter((x) => x.q);
    const wrong = asked.filter((x) => x.mine !== x.q.right);
    const title = !wrong.length ? 'Every one right' : score / total >= 0.7 ? 'Nice work' : 'Keep going';
    const words = `${score} right${wrong.length ? `, ${wrong.length} to look at again` : ''}.${best ? ' Your best so far.' : ''}`;
    return `<article class="sheet page"><div class="outcome"><p class="score"><b>${score}</b> of ${total}</p><h1 class="title" tabindex="-1">${title}</h1><p>${words}</p>
      <div class="strip" role="img" aria-label="${wrong.length ? `Wrong: ${wrong.length === 1 ? 'question' : 'questions'} ${wrong.map((x) => x.n).join(', ')}. The rest are right.` : 'All right.'}">${asked.map((x) => (x.mine === x.q.right ? `<span>${ic('check')}</span>` : `<span data-wrong>${ic('xmark')}</span>`)).join('')}</div></div>
      <div class="actions">${wrong.length ? btnHtml('retest', 'Retest missed', 'rotate', 'btn-primary') : ''}${btnHtml('start', 'Try again', 'rotate-right', wrong.length ? '' : 'btn-primary')}${btnHtml('page', `Back to the ${label('test')}`, 'arrow-left')}</div>
      ${wrong.length ? `<section class="part"><h2 class="h2">Look at these again</h2><ol class="wrong">${wrong.map(({ n, q, mine }) => `<li><p class="pair-front"><span class="num">${n}</span>${esc(q.ask)}</p><p class="yours">${ic('xmark')}<span><b>You chose</b> ${esc(q.choices[mine] || 'nothing')}</span></p><p class="correct">${ic('check')}<span><b>Right answer</b> ${esc(q.choices[q.right])}</span></p>${q.why ? `<p class="quiet">${esc(q.why)}</p>` : ''}</li>`).join('')}</ol></section>` : ''}</article>`;
  }

  function openHtml() {
    const v = current().value;
    if (!session) return open.kind === 'deck' ? deckPage(v) : testPage(v);
    if (session.kind === 'deck') return studyDeck(v);
    if (!session.done) return studyTest(v);
    return session.retest ? retestPage(v) : resultPage(v);
  }

  // The host hands over a picture this module links (host.files.src). One that is gone or not theirs to see says so in its place.
  // Someone else's new deck can arrive a moment before its links do, so "not linked yet" (403) is asked once more.
  async function drawPicture(at, again = true) {
    try {
      const img = document.createElement('img');
      img.alt = 'Picture';
      img.src = await host.files.src(sgPointer({ module: at.dataset.module, id: at.dataset.id }, spaceId), { thumb: !at.classList.contains('pic-large') });
      at.replaceChildren(img);
    } catch (err) {
      if (err.status === 403 && again) return void setTimeout(() => { if (at.isConnected) drawPicture(at, false); }, 1500);
      at.dataset.gone = '';
      at.textContent = err.message;
    }
  }
  // A deck may hold 250 of them, so each is fetched only once it is near what is on screen.
  const near = new IntersectionObserver((seen) => {
    for (const { isIntersecting, target } of seen) if (isIntersecting) { near.unobserve(target); drawPicture(target); }
  }, { root: $('view'), rootMargin: '400px 0px' });
  const drawPictures = () => { near.disconnect(); for (const at of $('view').querySelectorAll('.pic:empty')) near.observe(at); };
  host.on('library', () => { if (!$('view').querySelector('.pic')) return; if (open) render(); else list.refresh(); });

  async function drawSource(v) {
    const at = $('view').querySelector('[data-source]');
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

  // --- tags (host.tags, the space's shared list): ids kept on the deck or test itself ---

  let tagButton = null; // the shared toolbar button, there while a deck's or test's page is open to someone who may change it
  let tagPicker = null;
  let ticks = []; // what the picker shows ticked; a change is counted from it, so what someone else did meanwhile is not undone
  let tagsSaving = 0;
  function syncTags() {
    if (!tagPicker || tagsSaving || !open || !current()) return;
    const now = tagsOf(current().value);
    if (now.join() === ticks.join()) return;
    ticks = now;
    tagPicker.set(ticks);
  }
  function drawTags() {
    for (const at of $('view').querySelectorAll('[data-tags]')) {
      const cut = at.dataset.tags.indexOf(':');
      const x = storeOf(at.dataset.tags.slice(0, cut)).get(at.dataset.tags.slice(cut + 1));
      if (!x) continue;
      at.replaceChildren(...tagsOf(x.value).map((id) => host.tags.chip(id)).filter(Boolean));
    }
  }
  function closeTags() { if (tagPicker) { tagPicker.close(); tagPicker = null; } }
  // The toolbar button has no element here, so the picker opens under an invisible point at its left edge, as in Documents.
  function pickTags(e) {
    const x = current();
    if (!x || !mayChange(x.value)) return;
    const { kind, id } = open;
    const box = host.rootElement.getBoundingClientRect();
    const at = $('tag-anchor');
    at.style.left = `${box.left + (e && Number.isFinite(e.x) ? e.x : 0)}px`;
    at.style.top = `${box.top}px`;
    ticks = tagsOf(x.value);
    tagPicker = host.tags.picker(at, { selected: ticks, max: host.tags.max, onChange: (ids) => changeTags(kind, id, ids) });
  }
  // The ticks as a change, saved on what is stored now (host.tags.commit), so a tag someone else put on is kept.
  async function changeTags(kind, id, ids) {
    const x = storeOf(kind).get(id);
    if (!x) return;
    const change = host.tags.delta(ticks, host.tags.known(ids));
    if (!change.add.length && !change.remove.length) return;
    ticks = host.tags.known(ids);
    x.value = { ...x.value, tags: host.tags.apply(x.value.tags || [], change).ids };
    drawTags();
    tagsSaving += 1;
    const key = `${kind}:${id}`;
    try {
      const out = await host.tags.commit(key, change); // null: it was deleted meanwhile
      if (out) apply(key, out.value, out.version);
      if (out && out.full) note(`Up to ${host.tags.max} tags on one ${label(kind)}.`);
    } catch (err) {
      note(`The tags were not saved: ${err.message}`);
      const now = await host.storage.get(key).catch(() => undefined); // what is shown is what is stored
      if (now !== undefined) apply(key, now && now.value, now && now.version, false, now && now.updatedAt);
    }
    tagsSaving -= 1;
    render();
  }
  host.on('tags', () => render());

  // Which thing has focus is found again after a redraw, by its data attribute.
  function focusSpot() {
    const a = root.activeElement;
    if (!a || !$('view').contains(a)) return null;
    if (a.name === 'choice') return `input[name="choice"][value="${a.value}"]`;
    if (a.classList.contains('flip')) return '.flip';
    const attr = [...a.attributes].find((t) => t.name.startsWith('data-'));
    return attr ? `[${attr.name}="${CSS.escape(attr.value)}"]` : a.matches('h1') ? 'h1' : null;
  }
  function render() {
    if ($('app').hidden) return;
    if (open && !current()) { open = null; session = null; }
    list.show(!open);
    if (open) {
      const spot = focusSpot();
      $('view').innerHTML = openHtml();
      paintBars($('view'));
      drawTags();
      syncTags();
      drawSource(current().value);
      if (spot) $('view').querySelector(spot)?.focus({ preventScroll: true });
    } else {
      if (!listBox.isConnected) $('view').replaceChildren(listBox);
      list.set(listed());
    }
    drawPictures();
    renderChrome();
  }
  const focusOn = (selector) => $('view').querySelector(selector)?.focus({ preventScroll: true });
  const say = (text) => { $('said').textContent = text; };

  // --- the title bar and the toolbar --------------------------------------------

  const SELECT_MOST = 40; // the title bar's menu holds 50 entries
  let headerWas = '';
  function renderChrome() {
    let header = [];
    if (open) {
      const v = current().value;
      const same = visible(open.kind);
      const some = same.slice(0, SELECT_MOST);
      if (!some.includes(v)) some[some.length - 1] = v;
      const rows = some.map((x) => ({ id: x.id, label: x.title, ...(x === v ? { current: true } : {}) }));
      if (same.length > some.length) rows.push({ id: 'more', label: `${same.length - some.length} more in the list`, disabled: true });
      header = [
        { id: 'back', title: session ? `Back to the ${label(open.kind)}` : 'Back to all', icon: 'arrow-left', zone: 'start' },
        { kind: 'select', id: 'which', label: v.title, title: Label(open.kind, true), items: rows },
        ...(mayChange(v) ? [{ id: 'edit', title: 'Edit', icon: 'pen', overflow: true }, { id: 'delete', title: `Delete ${label(open.kind)}`, icon: 'trash', overflow: true, danger: true }] : []),
      ];
    }
    if (JSON.stringify(header) !== headerWas) { headerWas = JSON.stringify(header); host.header.set(header).catch(() => {}); }

    const tagging = Boolean(open && !session && mayChange(current().value));
    if (tagging && !tagButton) tagButton = host.ui.toolbarButton({ id: 'tags', label: 'Tags', icon: 'tags', iconOnly: true, onClick: pickTags });
    else if (!tagging && tagButton) { closeTags(); tagButton.destroy(); tagButton = null; }
  }
  host.on('header', (e) => {
    if (e.id === 'back') back();
    else if (!open) return;
    else if (e.id === 'edit') openEditor(open.kind, current());
    else if (e.id === 'delete') remove();
    else if (e.id === 'which' && storeOf(open.kind).has(String(e.value))) select(open.kind, String(e.value));
  });

  // --- moving between the views ---------------------------------------------------

  let listAt = 0; // how far down the list was
  function select(kind, id) {
    if (!open) listAt = $('view').scrollTop;
    open = { kind, id };
    toPage();
  }
  function toPage() {
    closeTags();
    session = null;
    say('');
    render();
    $('view').scrollTop = 0;
    focusOn('h1');
  }
  // Back asks nothing: every answer is saved as it is given. From studying to the page, from the page to the list.
  function back() {
    if (session) return toPage();
    if (!open) return;
    closeTags();
    const was = `${open.kind}:${open.id}`;
    open = null;
    render();
    $('view').scrollTop = listAt;
    focusOn(`.sdk-object[data-id="${CSS.escape(was)}"] .sdk-open`);
  }

  // --- studying ---------------------------------------------------------------

  // Start and Continue: the place kept, else the beginning.
  function study() {
    const x = current();
    if (!x || x.value.draft || !canStudy) return;
    const v = x.value;
    if (open.kind === 'deck') session = { kind: 'deck', flipped: false };
    else session = { kind: 'test', run: ((!session || session.retest) && runOf(v)) || sgRun(v.questions) };
    drawStudy();
  }
  // Only the questions still missed, once each. It has no place to continue from: each right answer is saved as it is given.
  function retest() {
    const x = current();
    if (!x || x.value.draft || !canStudy || open.kind !== 'test') return;
    const missed = missedOf(x.value);
    if (!missed.length) return void toPage(); // got right on another device
    session = { kind: 'test', retest: true, attempt: lastOf(x.value.id).n, run: sgRun(missed), got: 0 };
    drawStudy();
  }
  function drawStudy() {
    render();
    $('view').scrollTop = 0;
    if (session.kind === 'deck') return focusOn(['.flip', 'input[name="choice"]'].find((s) => $('view').querySelector(s)) || 'h1');
    focusOn(session.done ? 'h1' : session.run.answers[session.run.position] === undefined ? 'input[name="choice"]' : '[data-do="next"]');
  }
  function shuffle() {
    const x = current();
    if (!x || !canStudy || open.kind !== 'deck') return;
    keepOrSay(`progress:${x.value.id}:${me}`, { ...sgShuffled(x.value.pairs, progressOf(x.value.id)), name: info.user.name });
    study();
  }
  async function startOver() {
    const x = current();
    if (!x || !canStudy) return;
    const { kind, id } = open;
    const v = x.value;
    const mine = progressOf(id);
    const known = kind === 'deck' ? sgKnown(v.pairs, mine) : 0;
    const given = kind === 'test' ? runOf(v)?.answers.length || 0 : 0;
    const message = kind === 'deck'
      ? `${known ? `Your ${known} known ${label('flashcard', { many: known !== 1 })} ${known === 1 ? 'goes' : 'go'} back to learning.` : 'Your place is cleared.'}${mine && Array.isArray(mine.order) ? ` The shuffle is cleared too, so the ${label('flashcard', { many: true })} are back in the order they were written.` : ''} Nobody else's marks change.`
      : `The ${given === 1 ? 'answer' : `${given} answers`} you gave ${given === 1 ? 'is' : 'are'} cleared. Your finished scores stay.`;
    const sure = await host.ui.confirm({ title: `Start this ${label(kind)} over?`, message, action: 'Start over', kind: 'destructive' });
    if (!sure || !open || open.kind !== kind || open.id !== id || !current()) return;
    session = null;
    // The whole record goes: a deck's marks, place and shuffle (so it is as written again), or a test's answers.
    keepOrSay(`${kind === 'deck' ? 'progress' : 'run'}:${id}:${me}`, null);
    study();
  }

  function flip() {
    if (session?.kind !== 'deck') return;
    const card = $('view').querySelector('.flip');
    if (!card) return;
    session.flipped = !session.flipped;
    card.dataset.face = session.flipped ? 'back' : 'front';
    $('turned').innerHTML = turnedHtml();
    say(session.flipped ? `Answer: ${deckNow(current().value).pair.back}` : '');
    card.focus({ preventScroll: true });
  }
  function answer(knew) {
    const x = current();
    if (!x || !canStudy || session?.kind !== 'deck' || !session.flipped) return;
    const { at } = deckNow(x.value);
    if (at < 0) return;
    session.flipped = false;
    say('');
    keepOrSay(`progress:${x.value.id}:${me}`, { ...sgAnswered(x.value.pairs, progressOf(x.value.id), at, knew, Date.now()), name: info.user.name });
    drawStudy();
  }
  const sayPicked = (q, choice, why) => say(choice === q.right ? `Right. ${why || ''}` : `Not this time. The right answer is ${q.choices[q.right]}. ${why || ''}`);
  // A flash card with choices marks itself: right is known, wrong is still to learn. It stays in view until Next.
  function pickCard(v, choice) {
    const { at, pair } = deckNow(v);
    if (!canStudy || at < 0 || pair.style !== 'choice' || session.id !== pair.id) return;
    session.picked = choice;
    keepOrSay(`progress:${v.id}:${me}`, { ...sgAnswered(v.pairs, progressOf(v.id), at, choice === pair.right, Date.now()), name: info.user.name });
    render();
    focusOn('[data-do="next"]');
    sayPicked(pair, choice, pair.back);
  }
  function nextCard() {
    if (session.picked === undefined) return;
    Object.assign(session, { id: null, picked: undefined });
    say('');
    drawStudy();
  }

  // A choice is final: it says right or wrong at once, and the run is saved.
  function pick(choice) {
    const x = current();
    if (x && session?.kind === 'deck') return pickCard(x.value, choice);
    if (!x || session?.kind !== 'test' || session.done || session.run.answers[session.run.position] !== undefined) return;
    const { run } = session;
    const q = x.value.questions.find((o) => o.id === run.order[run.position]);
    session.run = { ...run, answers: [...run.answers, choice], name: info.user.name };
    if (!session.retest) keepOrSay(`run:${x.value.id}:${me}`, session.run);
    else if (choice === q.right) {
      session.got += 1;
      const last = lastOf(x.value.id);
      const key = `${x.value.id}:${me}`;
      if (last && last.n === session.attempt) keepOrSay(`retest:${key}`, { ...sgRetested(last, retests.get(key), q.id), name: info.user.name }); // else the test was finished again elsewhere: that list is another
    }
    render();
    focusOn('[data-do="next"]');
    sayPicked(q, choice, q.why);
  }
  async function next() {
    const x = current();
    if (x && session?.kind === 'deck') return nextCard();
    if (!x || session?.kind !== 'test' || session.done || session.run.answers[session.run.position] === undefined) return;
    const v = x.value;
    const { run } = session;
    say('');
    if (run.position < run.order.length - 1) {
      session.run = { ...run, position: run.position + 1 };
      if (!session.retest) keepOrSay(`run:${v.id}:${me}`, session.run);
      return void drawStudy();
    }
    if (session.retest) {
      session.done = true;
      return void drawStudy();
    }
    const answers = sgWritten(v.questions, run);
    const score = sgScore(v.questions, answers);
    const before = attemptsOf(v.id).filter((a) => a.person === me);
    const value = { answers, score, total: v.questions.length, at: Date.now(), name: info.user.name };
    session = { kind: 'test', run, done: true, score, best: before.length > 0 && before.every((a) => a.score < score) };
    // The score first, then the run goes: if the score is not saved, the run is still there to finish.
    const saving = keepOrSay(`attempt:${v.id}:${me}:${newId()}`, value);
    drawStudy();
    if (!await saving) return;
    const kept = runs.get(`${v.id}:${me}`);
    if (!kept || kept.order.join() !== run.order.join()) return; // Try again was quicker: that is another run
    await keepOrSay(`run:${v.id}:${me}`, null);
    render();
  }

  // --- approving, deleting ----------------------------------------------------

  const linksOf = (v) => (v ? [...(v.source ? [v.source] : []), ...sgPictures(v.pairs).map((p) => sgPointer(p, spaceId))] : []);
  async function save(kind, value, version) {
    const had = linksOf(storeOf(kind).get(value.id)?.value);
    const saved = await host.storage.set(`${kind}:${value.id}`, value, version === undefined ? undefined : { version });
    apply(`${kind}:${value.id}`, saved.value || value, saved.version);
    // What it was made from and its pictures stay linked to it, so they can say where they are used (the server links an agent's
    // own at once). This takes out the link to a picture no longer in it.
    const links = linksOf(value);
    if (host.objects && (links.length || had.length)) host.objects.setLinks(host.objects.make(kind, value.id), links).catch(() => {});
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

  // A flash card's picture in the form: the shared file chip, and one button that adds, changes or takes it out.
  function pictureField(row, picture, n) {
    const box = document.createElement('div');
    box.className = 'entry-picture';
    const chip = document.createElement('div');
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'btn btn-small';
    add.innerHTML = `${ic('image')}<span></span>`;
    const draw = (now) => {
      row.dataset.picture = now ? JSON.stringify(now) : '';
      chip.replaceChildren();
      if (now) host.ui.fileChips(chip, [sgPointer(now, spaceId)], { live: false });
      chip.hidden = !now;
      add.lastChild.textContent = now ? 'Remove picture' : 'Add a picture';
      add.setAttribute('aria-label', `${add.lastChild.textContent}, number ${n}`);
    };
    add.addEventListener('click', async () => {
      if (row.dataset.picture) return draw(null);
      add.disabled = true;
      try {
        const [got] = await host.files.take(null, { accept: ['image'], title: 'Add a picture' });
        if (got && row.isConnected) draw(sgPictureOf(got.pointer));
      } catch (err) {
        host.ui.toast(err.message, { kind: 'warning' });
      }
      add.disabled = false;
    });
    draw(picture);
    box.append(chip, add);
    return box;
  }

  // One entry's fields, added at the end or in place of the row `was`.
  function entryRow(kind, entry, was) {
    const e = entry || {};
    const row = document.createElement('div');
    row.className = 'entry-row';
    row.dataset.id = e.id || '';
    const n = was ? [...$('f-entries').children].indexOf(was) + 1 : $('f-entries').children.length + 1;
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
    const choiceLines = () => {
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
        right.setAttribute('aria-label', `Choice ${i + 1} is right, number ${n}`);
        line.append(right, field('e-choice', `Choice ${i + 1}`, e.choices && e.choices[i], SG_LIMITS.choice));
        row.append(line);
      }
    };
    if (kind === 'deck') {
      const choosing = e.style === 'choice';
      row.dataset.style = choosing ? 'choice' : '';
      const tools = pictureField(row, sgPictureOf(e.picture), n);
      // The answer goes along when a flash card changes between two sides and choices.
      const turn = document.createElement('button');
      turn.type = 'button';
      turn.className = 'btn btn-small';
      turn.innerHTML = `${ic(choosing ? 'clone' : 'list-check')}<span>${choosing ? 'Use two sides' : 'Use choices'}</span>`;
      turn.setAttribute('aria-label', `${turn.textContent}, number ${n}`);
      turn.addEventListener('click', () => {
        const now = pairOf(row);
        const next = choosing ? { ...now, style: '', back: now.choices[now.right] || '' } : { ...now, style: 'choice', choices: now.back ? [now.back] : [], right: now.back ? 0 : -1, back: '' };
        entryRow(kind, next, row).querySelector(choosing ? '.e-back' : '.e-choice').focus();
      });
      tools.append(turn);
      if (choosing) {
        row.append(field('e-front', 'Question', e.front, SG_LIMITS.front, 'textarea'), tools);
        choiceLines();
        row.append(field('e-back', 'Why it is right (optional)', e.back, SG_LIMITS.back, 'textarea'));
      } else row.append(field('e-front', 'Front', e.front, SG_LIMITS.front, 'textarea'), tools, field('e-back', 'Back', e.back, SG_LIMITS.back, 'textarea'));
    } else {
      row.append(field('e-ask', 'Question', e.ask, SG_LIMITS.ask, 'textarea'));
      choiceLines();
      row.append(field('e-why', 'Why it is right (optional)', e.why, SG_LIMITS.why, 'textarea'));
    }
    if (was) was.replaceWith(row);
    else $('f-entries').append(row);
    return row;
  }

  // A row's choices, the empty ones left out; the right one's place follows.
  const choicesOf = (row) => {
    const filled = [...row.querySelectorAll('.choice-row')].map((line) => ({ text: line.querySelector('.e-choice').value.trim(), right: line.querySelector('.e-right').checked })).filter((c) => c.text);
    return { choices: filled.map((c) => c.text), right: filled.findIndex((c) => c.right) };
  };
  const pairOf = (row) => {
    const picture = row.dataset.picture ? JSON.parse(row.dataset.picture) : null;
    const style = row.dataset.style || (picture ? 'picture' : '');
    return { id: row.dataset.id, ...(style ? { style } : {}), ...(picture ? { picture } : {}), front: row.querySelector('.e-front').value.trim(), ...(style === 'choice' ? choicesOf(row) : {}), back: row.querySelector('.e-back').value.trim() };
  };
  // The form's rows as entries, empty rows left out.
  function formEntries(kind) {
    return [...$('f-entries').children].map((row) => {
      if (kind === 'deck') {
        const pair = pairOf(row);
        return pair.front || pair.back || pair.picture || pair.choices?.length ? pair : null;
      }
      const ask = row.querySelector('.e-ask').value.trim();
      const { choices, right } = choicesOf(row);
      if (!ask && !choices.length) return null;
      return { id: row.dataset.id, ask, choices, right, why: row.querySelector('.e-why').value.trim() };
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
    // A test somebody has taken or is taking keeps its questions (the server holds it too): only its title changes.
    const locked = (kind === 'test' && v && heldWhy(v.id)) || '';
    editing = { kind, id: v ? v.id : null, version: x ? x.version : undefined, locked };
    fail('');
    $('editor-title').textContent = `${v ? 'Edit' : 'New'} ${label(kind)}`;
    $('f-title').value = v ? v.title : '';
    $('f-entries').replaceChildren();
    const entries = v ? listOf(kind, v) : [null, null].slice(0, kind === 'deck' ? 2 : 1);
    if (!locked) for (const e of entries) entryRow(kind, e);
    else {
      const p = document.createElement('p');
      p.className = 'quiet';
      p.textContent = locked;
      $('f-entries').append(p);
    }
    $('f-more').hidden = Boolean(locked);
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
        if (kind === 'deck') sgPicturesFit(entries, had && had.source);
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
      const held = err.status === 403 && kind === 'test' && id ? heldWhy(id) : ''; // someone began it while the form was open
      fail(held || (err.status === 409 ? 'Someone changed it while you were editing. Close and open it again.' : err.message));
    } finally {
      $('f-save').disabled = false;
    }
  });

  // --- what the person does ---------------------------------------------------

  const DO = {
    start: study,
    retest,
    shuffle,
    over: startOver,
    page: toPage,
    flip,
    no: () => answer(false),
    yes: () => answer(true),
    next,
    approve,
    edit: () => openEditor(open.kind, current()),
    delete: remove,
  };
  $('view').addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (open && t.dataset.do) DO[t.dataset.do]?.();
  });
  $('view').addEventListener('change', (e) => { if (e.target.name === 'choice') pick(Number(e.target.value)); });
  // A flash card: space turns it, and once it is turned the left and right arrows answer. A question: the arrows only move
  // between the choices (a pick is final, so moving must not pick); space or Enter picks.
  $('view').addEventListener('keydown', (e) => {
    if (!session || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.target.name === 'choice') {
      const all = [...$('view').querySelectorAll('input[name="choice"]')];
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (step) { e.preventDefault(); all[(all.indexOf(e.target) + step + all.length) % all.length].focus(); }
      else if (e.key === 'Enter') { e.preventDefault(); pick(Number(e.target.value)); }
      return;
    }
    if (session.kind !== 'deck' || !$('view').querySelector('.flip')) return;
    if (e.key === ' ' && (!e.target.closest('button') || e.target.closest('.flip'))) { e.preventDefault(); if (!e.repeat) flip(); }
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

  async function start() {
    try {
      await Promise.all([load(), host.tags.list().catch(() => {})]); // without the list no tag is shown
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
