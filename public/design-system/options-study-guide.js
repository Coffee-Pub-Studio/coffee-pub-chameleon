// The Study Guide options (options-study-guide.html; #2120). One made-up set of decks and tests, drawn in three looks: A Index card,
// B Page, C Bold, with Today beside them. One step shows at a time, chosen at the top, in every frame at once. Design-process only:
// nothing here ships and nothing is saved. The frame is the product's own (module-frame.js: title bar, Back, toolbar, Filters, status),
// and Start over asks with the product's own question (confirm.js).
import { createModuleFrame } from '/module-frame.js';
import { confirmDialog } from '/confirm.js';
import '/tooltip.js';

const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const fa = (n) => `<i class="fa-solid fa-${n} fa-fw" aria-hidden="true"></i>`;
const query = new URLSearchParams(location.search);

// ---- the sample ----
const TAGS = { Signs: 'blue', Rules: 'purple', 'Week 1': 'gold', 'Week 2': 'green' }; // a tag's colour is one of the eight tints here
const SIGNS = [ // front, back, known
  ['What does a flashing red light mean?', 'Stop, then go when it is safe.', true],
  ['What does a flashing yellow light mean?', 'Slow down and be careful. You do not have to stop.', true],
  ['What does a sign with three sides mean?', 'Yield. Slow down and let others go first.', true],
  ['What does a sign with five sides mean?', 'You are near a school.', true],
  ['What does an orange sign mean?', 'Road work ahead.', true],
  ['What does a round yellow sign mean?', 'A railroad crossing is ahead.', true],
  ['What does a red circle with a line through it mean?', 'You may not do what the picture shows.', true],
  ['What does a solid yellow light mean?', 'The light is about to turn red. Stop if you can do it safely.', true],
  ['What do you do when a traffic light is out?', 'Stop, as if every side had a stop sign. Then go when it is safe.', false],
  ['What does a flashing yellow arrow mean?', 'You may turn, but oncoming cars go first.', false],
  ['What does a red arrow mean?', 'Stop. Do not turn that way until the light changes.', false],
  ['What does a sign with eight sides mean?', 'Stop fully before the line or the crosswalk.', false],
];
const NOW = SIGNS[8]; // the next card still to learn
const DECKS = [
  { title: 'Alcohol and the law', sub: '14 flash cards, made by Claude (agent)', tags: ['Rules'], draft: true },
  { title: 'Signs and signals', sub: '12 flash cards', tags: ['Signs', 'Week 1'], pct: 67, words: '8 of 12 known', going: true, open: 'deck' },
  { title: 'Who goes first', sub: '24 flash cards', tags: ['Rules', 'Week 1'], pct: 100, words: 'All 24 known', done: true },
  { title: 'Parking and curb colors', sub: '18 flash cards', tags: ['Signs', 'Rules', 'Week 2'], words: 'Not started' },
];
const TESTS = [
  { title: 'Practice test 1', sub: '20 questions', tags: ['Signs', 'Rules'], pct: 35, words: 'Question 8 of 20', going: true, open: 'later' },
  { title: 'Practice test 2', sub: '20 questions', tags: ['Rules'], words: 'Last score 17 of 20', done: true },
  { title: 'Practice test 3', sub: '20 questions', tags: ['Signs', 'Week 2'], words: 'Not started' },
  { title: 'Practice test 4', sub: '20 questions', tags: ['Rules', 'Week 2'], words: 'Not started' },
];
const ASK = { ask: 'You come to a crossing and the traffic light is out. What should you do?', right: 1, why: 'Treat it as if every side had a stop sign.',
  choices: ['Slow down and go through without stopping', 'Stop, then go when it is safe', 'Wait until the light works again'] };
const WRONG = [
  { n: 4, ask: 'How far before a turn should you signal?', you: '50 feet', right: '100 feet' },
  { n: 11, ask: 'When may you turn right on a red light?', you: 'Never', right: 'After a full stop, if no sign forbids it' },
  { n: 16, ask: 'What does a curb painted blue mean?', you: 'Stop only to load', right: 'Parking only with a disabled person placard or plate' },
];
const SCORES = [['Mia', '17 of 20', 'Dec 27'], ['Mia', '14 of 20', 'Dec 24'], ['Sam', '16 of 20', 'Dec 23']];

// ---- the steps: what every frame shows ----
const STEPS = [
  { id: 'list', label: 'List', back: null, note: 'Decks and tests over the whole window. The column on the left is gone. Try All, Decks, Tests, the search and Filters.' },
  { id: 'filtered', label: 'Filtered by tag', back: null, note: 'The Signs tag is ticked in Filters. Open Filters to see the tags with their counts.' },
  { id: 'deck', label: 'A deck', back: 'list', note: 'The deck\'s own page: tags, how far you are, Continue and Start over, then every flash card. Start over asks first.' },
  { id: 'front', label: 'Flash card front', back: 'deck', note: 'One flash card at a time. The arrow at the top left leaves; nothing is lost. Press the flash card to turn it.' },
  { id: 'back', label: 'Flash card back', back: 'deck', note: 'The answer, then Still learning or Knew it.' },
  { id: 'question', label: 'Question', back: 'later', note: 'Three choices, as in the real test. Pick one.' },
  { id: 'right', label: 'Right', back: 'later', note: 'Shown as soon as you pick. Today you only learn this at the end, so this is a change to say yes or no to.' },
  { id: 'wrong', label: 'Wrong', back: 'later', note: 'Your pick, the right answer and why. The mark is an icon and a word, never the color alone.' },
  { id: 'result', label: 'Result', back: 'later', note: 'The score, then the questions you got wrong.' },
  { id: 'later', label: 'Continue later', back: 'list', note: 'A test you left partway: where you are, Continue and Start over. A finished score is never cleared.' },
];
const STUDY_DECK = ['deck', 'front', 'back'];
let step = STEPS.some((s) => s.id === query.get('step')) ? query.get('step') : 'list';
let picked = 0; // the choice shown on Wrong

// ---- the parts, on the shared classes ----
const chip = (name) => `<span class="sdk-chip-tag" data-tag-fill style="--tag-fill: color-mix(in srgb, var(--tint-${TAGS[name]}) 88%, var(--text-primary)); --tag-ink: var(--surface-page)"><span class="sdk-chip-label">${name}</span></span>`;
const chips = (tags) => `<span class="sdk-chips sgo-tags">${tags.map(chip).join('')}</span>`;
const bar = (pct, label) => `<span class="sdk-progress sdk-progress-sm" role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span class="sdk-progress-fill" style="--pct: ${pct}%"></span></span>`;
const btn = (label, go, kind = '', icon = '') => `<button type="button" class="btn ${kind}" data-go="${go}">${icon ? fa(icon) : ''}<span>${label}</span></button>`;
const again = (kind) => `<button type="button" class="btn" data-over="${kind}">${fa('rotate-left')}<span>Start over</span></button>`;

const entry = (kind) => (o) => `<button type="button" class="sgo-entry" data-kind="${kind}"${o.open ? ` data-go="${o.open}"` : ''}${o.going ? ' data-going' : ''}>
  <span class="sgo-entry-icon" aria-hidden="true">${fa(kind === 'deck' ? 'clone' : 'list-check')}</span>
  <span class="sgo-entry-main"><span class="sgo-entry-title">${o.title}</span><span class="sgo-entry-sub">${o.sub}</span></span>
  ${chips(o.tags)}
  <span class="sgo-entry-state">${o.done ? fa('circle-check') : ''}<span>${o.draft ? 'Read and approve' : o.words}</span>${o.pct && !o.done ? bar(o.pct, `${o.title}, how far you are`) : ''}</span></button>`;
function listHtml(f) {
  const q = f.find.trim().toLowerCase();
  const keep = (o) => (!f.tags.size || o.tags.some((t) => f.tags.has(t))) && (!q || o.title.toLowerCase().includes(q));
  const decks = f.view === 'tests' ? [] : DECKS.filter(keep); const tests = f.view === 'decks' ? [] : TESTS.filter(keep);
  const group = (title, rows) => (rows.length ? `<section class="sdk-list-group"><h3 class="sdk-group-head">${title}<span class="sdk-group-count">${rows.length}</span></h3><div class="sgo-list">${rows.join('')}</div></section>` : '');
  f.shown = decks.length + tests.length;
  return `<div class="sgo-col sgo-listing">${group('Waiting for you', decks.filter((o) => o.draft).map(entry('deck')))}${group('Decks', decks.filter((o) => !o.draft).map(entry('deck')))}${group('Tests', tests.map(entry('test')))
    || ''}${f.shown ? '' : `<div class="sdk-empty">${fa('filter')}<p class="sdk-empty-title">Nothing matches</p><p class="sdk-empty-text">Clear the filters or the search.</p></div>`}</div>`;
}

const madeFrom = `<button type="button" class="sdk-chip-tag">${fa('book-open')}<span class="sdk-chip-label">Made from California Driver Handbook</span></button>`;
const head = (kind, title, tags, count) => `<header class="sgo-head"><p class="sgo-kind">${kind}, ${count}</p><h1 class="sgo-title">${title}</h1><div class="sgo-meta">${chips(tags)}${madeFrom}</div></header>`;
const standing = (words, pct, note, main, over) => `<section class="sgo-standing" aria-label="How far you are"><div class="sgo-far"><p class="sgo-far-words">${words}</p>${bar(pct, 'How far you are')}<p class="sgo-quiet">${note}</p></div><div class="sgo-actions">${main}${over}</div></section>`;
const deckHtml = () => `<article class="sgo-col sgo-sheet">${head('Deck', 'Signs and signals', ['Signs', 'Week 1'], '12 flash cards')}
  ${standing('8 of 12 known', 67, '4 flash cards still to learn. Every answer is saved as you go.', btn('Continue', 'front', 'btn-primary', 'play'), again('deck'))}
  <section><h2 class="sgo-h2">Flash cards</h2><ol class="sgo-pairs">${SIGNS.map(([front, back, known]) => `<li class="sgo-pair"><p class="sgo-pair-front">${front}</p><p class="sgo-pair-back">${back}</p><span class="sgo-pair-mark"${known ? ' data-known' : ''}>${fa(known ? 'circle-check' : 'circle-half-stroke')}${known ? 'Known' : 'To learn'}</span></li>`).join('')}</ol></section>
  <section><h2 class="sgo-h2">Results</h2><p class="sgo-quiet">Everyone here can see these.</p><ul class="sgo-scores"><li><b>Mia</b><span>knows 8 of 12</span></li><li><b>Sam</b><span>knows 12 of 12</span></li></ul></section></article>`;
const laterHtml = () => `<article class="sgo-col sgo-sheet">${head('Test', 'Practice test 1', ['Signs', 'Rules'], '20 questions')}
  ${standing('Question 8 of 20', 35, 'You answered 7. They are saved, so you can go on from any device.', btn('Continue', 'question', 'btn-primary', 'play'), again('test'))}
  <section><h2 class="sgo-h2">Finished scores</h2><p class="sgo-quiet">Everyone here can see these. Start over does not clear them.</p><ul class="sgo-scores">${SCORES.map(([who, s, when]) => `<li><b>${who}</b><span>${s}</span><span class="sgo-quiet">${when}</span></li>`).join('')}</ul></section></article>`;

const topLine = (words, side, pct) => `<div class="sgo-top"><p><b>${words}</b><span class="sgo-quiet">${side}</span></p>${bar(pct, 'How far you are')}</div>`;
const face = (side, words, hint, hidden) => `<span class="sgo-face" data-side="${side}"${hidden ? ' aria-hidden="true"' : ''}><span class="sgo-side">${side === 'front' ? 'Question' : 'Answer'}</span>${side === 'back' ? `<span class="sgo-asked">${NOW[0]}</span>` : ''}<span class="sgo-words">${words}</span><span class="sgo-hint">${hint}</span></span>`;
const cardHtml = (back) => `<div class="sgo-col sgo-study">${topLine('4 to go', 'You know 8 of 12', 67)}
  <button type="button" class="sgo-card" data-turn data-face="${back ? 'back' : 'front'}"><span class="sgo-turn">${face('front', NOW[0], `${fa('rotate')} Press to turn`, back)}${face('back', NOW[1], `${fa('rotate')} Press to turn back`, !back)}</span></button>
  <div class="sgo-actions sgo-answers">${back ? btn('Still learning', 'front', '', 'arrow-rotate-left') + btn('Knew it', 'front', 'btn-primary', 'check') : btn('Show answer', 'back', 'btn-primary', 'rotate')}</div></div>`;

function questionHtml(id, uid) {
  const done = step !== 'question';
  const mine = step === 'right' ? ASK.right : done ? picked : -1;
  const choice = (words, i) => {
    const state = !done ? '' : i === ASK.right ? 'right' : i === mine ? 'wrong' : 'rest';
    const mark = state === 'right' ? `<span class="sgo-mark">${fa('check')}${mine === i ? 'Right' : 'Right answer'}</span>` : state === 'wrong' ? `<span class="sgo-mark">${fa('xmark')}Your pick</span>` : '';
    return `<label class="sdk-choice-row sgo-choice"${state ? ` data-state="${state}"` : ''}><input type="radio" name="sgo-${uid}" value="${i}"${i === mine ? ' checked' : ''}${done ? ' disabled' : ''}><span class="sgo-letter" aria-hidden="true">${'ABC'[i]}</span><span class="sgo-choice-words">${words}</span>${mark}</label>`;
  };
  return `<div class="sgo-col sgo-study sgo-test">${topLine('Question 8 of 20', 'Practice test 1', done ? 40 : 35)}
    <div class="sgo-paper"><p class="sgo-ask" id="sgo-ask-${uid}">${ASK.ask}</p>
    <div class="sdk-choice-list sgo-choices" role="radiogroup" aria-labelledby="sgo-ask-${uid}">${ASK.choices.map(choice).join('')}</div>
    <div class="sgo-said" role="status"${done ? ` data-state="${step}"` : ' hidden'}>${done ? `${fa(step === 'right' ? 'circle-check' : 'circle-xmark')}<p><b>${step === 'right' ? 'Right.' : 'Not this time.'}</b> ${ASK.why}</p>` : ''}</div></div>
    <div class="sgo-actions sgo-answers"><button type="button" class="btn btn-primary" data-go="result"${done ? '' : ' disabled'}><span>Next</span>${fa('arrow-right')}</button></div></div>`;
}
const score = `<div class="sgo-score" style="--pct: 85%"><p class="sgo-score-num"><b>17</b><span> of 20</span></p></div>`;
const strip = `<div class="sgo-strip" role="img" aria-label="Wrong: questions 4, 11 and 16. The rest are right.">${Array.from({ length: 20 }, (_, i) => `<span${WRONG.some((w) => w.n === i + 1) ? ' data-wrong' : ''}>${WRONG.some((w) => w.n === i + 1) ? fa('xmark') : fa('check')}</span>`).join('')}</div>`;
const resultHtml = () => `<article class="sgo-col sgo-sheet sgo-result"><header class="sgo-outcome">${score}<div class="sgo-outcome-words"><h1 class="sgo-title">Nice work</h1><p>17 right, 3 to look at again. Your best so far.</p>${strip}</div></header>
  <div class="sgo-actions">${btn('Try again', 'question', 'btn-primary', 'rotate-right')}${btn('Back to the test', 'later')}</div>
  <section><h2 class="sgo-h2">Look at these again</h2><ol class="sgo-wrong">${WRONG.map((w) => `<li><p class="sgo-pair-front"><span class="sgo-num">${w.n}</span>${w.ask}</p><p class="sgo-yours">${fa('xmark')}<span><b>You chose</b> ${w.you}</span></p><p class="sgo-correct">${fa('check')}<span><b>Right answer</b> ${w.right}</span></p></li>`).join('')}</ol></section></article>`;

// ---- Today: the markup modules/studyguide/src/studyguide.js writes, on the module's own stylesheet ----
function todayHtml() {
  const row = (o) => `<button type="button" class="sdk-row entry-btn"${o.open ? ` data-go="${o.open === 'later' ? 'question' : o.open === 'deck' ? 'front' : o.open}"` : ''}><span class="name">${o.title}</span><span class="sub">${o.sub.split(',')[0]}${o.pct && o.words.includes('known') ? ` · you know ${o.pct === 100 ? 24 : 8}` : o.words && o.words.startsWith('Last') ? ' · last 17 of 20' : ''}</span></button>`;
  const group = (t, l) => `<section class="sdk-list-group"><h4 class="sdk-group-head">${t}</h4><div class="sdk-card-list">${l.map(row).join('')}</div></section>`;
  if (step === 'list' || step === 'filtered') return `<div class="list">${group('Waiting for you', DECKS.slice(0, 1))}${group('Decks', DECKS.slice(1))}${group('Tests', TESTS)}</div>`;
  const top = (t) => `<div class="top"><button type="button" class="btn btn-small" data-go="list">Back</button><h2>${t}</h2></div>`;
  if (STUDY_DECK.includes(step)) {
    const back = step === 'back';
    return `<div class="open">${top('Signs and signals')}<div class="study"><p class="muted">4 to go · you know 8 of 12</p><button type="button" class="flip${back ? ' back' : ''}" data-go="${back ? 'front' : 'back'}"><span class="side">${back ? 'Answer' : 'Tap to flip'}</span><span>${NOW[back ? 1 : 0]}</span></button>${back ? '<div class="answers"><button type="button" class="btn" data-go="front">Still learning</button><button type="button" class="btn btn-primary" data-go="front">Knew it</button></div>' : ''}</div></div>`;
  }
  if (step === 'result') return `<div class="open">${top('Practice test 1')}<p class="score">17 of 20</p><ul class="review">${WRONG.map((w) => `<li><strong>${w.ask}</strong><br>You chose: ${w.you}<br>Right answer: ${w.right}</li>`).join('')}</ul><div class="answers"><button type="button" class="btn btn-primary" data-go="question">Try again</button></div></div>`;
  if (step === 'later') return `<div class="open">${top('Practice test 1')}<p class="muted">20 questions</p><div class="answers"><button type="button" class="btn btn-primary" data-go="question">Start</button></div><h4 class="sdk-group-head">Results</h4><p class="muted">Everyone here can see these.</p><ul class="review">${SCORES.map(([w, s, d]) => `<li>${w}: ${s}, ${d}</li>`).join('')}</ul></div>`;
  return `<div class="open">${top('Practice test 1')}<div class="study"><p class="muted">Question 8 of 20</p><p class="ask">${ASK.ask}</p><div class="sdk-choice-list choices">${ASK.choices.map((c, i) => `<label class="sdk-choice-row"><input type="radio" name="sgo-today"${(step === 'right' && i === ASK.right) || (step === 'wrong' && i === picked) ? ' checked' : ''}><span>${c}</span></label>`).join('')}</div><div class="answers"><button type="button" class="btn btn-primary" data-go="result"${step === 'question' ? ' disabled' : ''}>Next</button></div></div></div>`;
}
const TODAY_NOTE = { filtered: 'no tags', deck: 'opens on a flash card', right: 'says nothing until the end', wrong: 'says nothing until the end', later: 'answers are lost when you leave' };

// ---- a frame ----
const frames = [];
let count = 0;
function makeFrame(opt, width) {
  const f = { opt, width, uid: `f${++count}`, box: el('div', 'sgo-frame'), tags: new Set(), view: 'all', find: '', mf: null };
  f.box.dataset.opt = opt; f.box.style.setProperty('--w', `${width}px`); if (width < 640) f.box.dataset.phone = '';
  f.box.addEventListener('click', (e) => {
    const over = e.target.closest('[data-over]');
    if (over) return void startOver(over.dataset.over);
    if (e.target.closest('[data-turn]')) return void go(step === 'front' ? 'back' : 'front', f);
    const b = e.target.closest('[data-go]');
    if (b) go(b.dataset.go, f);
  });
  f.box.addEventListener('change', (e) => { if (e.target.type === 'radio' && opt !== 'today' && step === 'question') { const i = Number(e.target.value); if (i !== ASK.right) picked = i; go(i === ASK.right ? 'right' : 'wrong', f); } });
  frames.push(f);
  return f.box;
}
const startOver = (kind) => confirmDialog(kind === 'deck'
  ? { title: 'Start this deck over?', message: 'Your 8 known flash cards go back to learning. Nobody else\'s marks change.', action: 'Start over', kind: 'destructive' }
  : { title: 'Start this test over?', message: 'The 7 answers you gave are cleared. Your finished scores stay.', action: 'Start over', kind: 'destructive' });

const listing = () => step === 'list' || step === 'filtered';
function listTools(f) {
  const all = [...DECKS, ...TESTS];
  return [
    { type: 'switch', id: 'view', label: 'Show', value: f.view, options: [{ id: 'all', label: 'All', icon: 'layer-group' }, { id: 'decks', label: 'Decks', icon: 'clone' }, { id: 'tests', label: 'Tests', icon: 'list-check' }] },
    { type: 'search', id: 'find', label: 'Search decks and tests', placeholder: 'Search' },
    { type: 'filters', id: 'filters', label: 'Filters', groups: [
      { id: 'tag', heading: 'Tags', options: Object.keys(TAGS).map((t) => ({ id: t, label: t, icon: 'tag', tint: TAGS[t], count: all.filter((o) => o.tags.includes(t)).length, on: f.tags.has(t) })) }] },
  ];
}
function fill(f) {
  const body = el('div', 'sgo-body');
  body.innerHTML = f.opt === 'today' ? todayHtml() : listing() ? listHtml(f) : step === 'deck' ? deckHtml() : step === 'later' ? laterHtml() : step === 'result' ? resultHtml() : step === 'front' || step === 'back' ? cardHtml(step === 'back') : questionHtml(step, f.uid);
  if (f.opt === 'today') body.classList.add('sgo-today');
  body.dataset.step = step;
  f.mf.setContent(body);
  const total = DECKS.length + TESTS.length;
  f.mf.setStatus(listing() && f.opt !== 'today' && f.shown < total ? { text: `Showing ${f.shown} of ${total}` } : { text: '4 decks · 4 tests' });
}
function draw(f, was) {
  const { back } = STEPS.find((s) => s.id === step);
  const deck = STUDY_DECK.includes(step);
  const today = f.opt === 'today';
  if (f.mf) f.mf.destroy();
  const names = (deck ? DECKS : TESTS).map((o) => ({ id: o.title, label: o.title, current: o.title === (deck ? 'Signs and signals' : 'Practice test 1') }));
  f.mf = createModuleFrame({
    title: 'Study Guide', icon: 'graduation-cap', tint: 'teal',
    titlebar: {
      add: { label: 'Add', entries: [{ id: 'deck', label: 'New deck', icon: 'clone' }, { id: 'test', label: 'New test', icon: 'list-check' }] },
      actions: today || listing() ? [] : [
        { id: 'back', label: back === 'list' ? 'Back to all' : deck ? 'Back to the deck' : 'Back to the test', icon: 'arrow-left', placement: 'start' },
        { kind: 'select', id: 'which', tip: deck ? 'Deck' : 'Test', label: deck ? 'Signs and signals' : 'Practice test 1', items: names },
        { id: 'edit', label: 'Edit', icon: 'pen', placement: 'menu' }, { id: 'tags', label: 'Tags', icon: 'tag', placement: 'menu' },
        { id: 'delete', label: deck ? 'Delete deck' : 'Delete test', icon: 'trash', danger: true, placement: 'menu' }],
    },
    toolbar: today || !listing() ? [] : listTools(f),
    onAction: (e) => {
      if (e.id === 'back') return go(back, f);
      if (e.area !== 'toolbar') return;
      if (e.id === 'view') f.view = e.value;
      else if (e.id === 'find') f.find = String(e.value || '');
      else if (e.value in TAGS) { if (e.on) f.tags.add(e.value); else f.tags.delete(e.value); }
      fill(f);
    },
  });
  f.box.replaceChildren(f.mf.el);
  fill(f);
  if (f.note) f.note.textContent = TODAY_NOTE[step] || '';
  // The card turns: drawn on the side it was, then moved to the side it is on.
  if ((was === 'front' && step === 'back') || (was === 'back' && step === 'front')) {
    const c = f.box.querySelector('.sgo-card');
    if (c) { c.dataset.face = was; void c.offsetWidth; c.dataset.face = step; }
  }
}
function go(next, from) {
  const was = step;
  const inside = from && from.box.contains(document.activeElement);
  step = next;
  if (!from) for (const f of frames) { f.tags = new Set(next === 'filtered' ? ['Signs'] : []); f.view = 'all'; f.find = ''; } // chosen at the top: as first drawn
  for (const f of frames) draw(f, was);
  showStep();
  if (inside) (from.box.querySelector('.sgo-card, .sgo-answers .btn-primary:not(:disabled), .sgo-choice input:not(:disabled), .sgo-actions .btn-primary') || from.box.querySelector('.mf-content')).focus({ preventScroll: true });
}

// ---- the words ----
const OPTS = {
  a: { name: 'A. Index card', pitch: 'The real thing on a desk: white paper with a red line and a ruled back. A deck is a pile; a flash card turns over in your hand.',
    good: ['It says "flash cards" before you read a word', 'The turn makes front and back impossible to mix up', 'A test looks like a graded paper, with the score written on it'],
    watch: ['The least like Documents', 'Fewer decks fit on a screen, because each is a sheet of paper and not a line', 'A long answer has to fit on the ruled lines, or the back has to scroll'] },
  b: { name: 'B. Page', pitch: 'A deck and a test read as a sheet, as in Documents: a title, a few facts, then the words. Studying is one calm, large panel.',
    good: ['Closest to "more like documents"', 'The most on a screen: a deck of 250 flash cards stays easy to read down', 'Questions left, answers right, so you can cover one side and test yourself'],
    watch: ['The quietest, so it is the least fun for a child', 'The sheet becomes one shared piece with Documents: a little more to build'] },
  c: { name: 'C. Bold', pitch: 'Big words on the Study Guide\'s own teal, large buttons, and a result that feels like one. What you left partway stands out in the list.',
    good: ['The most fun, and the easiest to read at arm\'s length on a phone', 'It is always clear what to press next', 'What you started is the loudest thing in the list'],
    watch: ['A full panel of color is a lot over a long session', 'Each theme has its own teal, so it needs a look in every theme', 'The furthest from the rest of the product'] },
};
const T = (t, words) => [t, words];
const ROWS = [
  ['List', 'A column beside the open deck', T('Changed', 'The whole window: piles and papers'), T('Changed', 'The whole window: lines on a sheet'), T('Changed', 'The whole window: large tiles')],
  ['How far, in the list', 'Words: "you know 8"', T('Changed', 'Words and a bar'), T('Changed', 'Words and a bar'), T('Changed', 'Words and a bar; started ones filled')],
  ['Tags', 'None', T('Added', 'Chips on decks and tests, in Filters'), T('Added', 'The same'), T('Added', 'The same')],
  ['All, Decks, Tests and search', 'None', T('Added', 'In the toolbar'), T('Added', 'The same'), T('Added', 'The same')],
  ['A deck\'s page', 'None: opens on a flash card', T('Added', 'Small papers, front over back'), T('Added', 'A sheet, front beside back'), T('Added', 'Large rows, two across when wide')],
  ['Leaving', 'Back only when narrow', T('Changed', 'Back in the title bar, always'), T('Changed', 'The same'), T('Changed', 'The same')],
  ['Continue and Start over', 'None', T('Added', 'On the deck\'s or test\'s page'), T('Added', 'The same'), T('Added', 'The same')],
  ['The flash card', 'A box; the words change', T('Changed', 'Paper that turns over; ruled back'), T('Changed', 'A large sheet; the question stays above the answer'), T('Changed', 'A panel of solid teal; the answer is on a pale one')],
  ['A question', 'Plain rows', T('Changed', 'On a paper sheet, lettered'), T('Changed', 'On the sheet, lettered'), T('Changed', 'Three large lettered buttons')],
  ['Right or wrong', 'Only at the end', T('Added', 'At once, with why'), T('Added', 'The same'), T('Added', 'The same')],
  ['Result', 'A line: 17 of 20', T('Changed', 'The score in a red circle'), T('Changed', 'The score and a mark for every question'), T('Changed', 'A ring on a panel of color')],
  ['Everyone\'s results', 'Under the flash card or test', T('Changed', 'On the deck\'s or test\'s page only'), T('Changed', 'The same'), T('Changed', 'The same')],
];

// ---- the page ----
const root = document.getElementById('sgo');
const top = el('div', 'sgo-bar', '<nav aria-label="On this page"><a href="#compare">Side by side</a><a href="#a">A</a><a href="#b">B</a><a href="#c">C</a><a href="#changes">What changes</a></nav>');
const tools = el('div', 'sgo-tools');
const theme = el('select'); theme.setAttribute('aria-label', 'Theme');
for (const [id, name] of [['chameleon', 'Chameleon'], ['burnt-orange', 'Burnt Orange'], ['calming-teal', 'Calming Teal'], ['strong-coffee', 'Strong Coffee']]) theme.append(new Option(name, id));
const setTheme = (id) => { document.getElementById('sgo-theme').href = `themes/${id}.css`; };
theme.addEventListener('change', () => setTheme(theme.value));
if ([...theme.options].some((o) => o.value === query.get('theme'))) { theme.value = query.get('theme'); setTheme(theme.value); }
const mode = el('button', 'btn btn-small'); mode.type = 'button';
const setMode = (m) => { document.documentElement.dataset.themeMode = m; document.documentElement.dataset.modeShown = m; mode.textContent = m === 'dark' ? 'Show light' : 'Show dark'; };
mode.addEventListener('click', () => setMode(document.documentElement.dataset.themeMode === 'dark' ? 'light' : 'dark'));
setMode(query.get('mode') === 'dark' ? 'dark' : 'light');
tools.append(theme, mode);
const steps = el('div', 'sgo-steps'); steps.setAttribute('role', 'group'); steps.setAttribute('aria-label', 'What every frame shows');
for (const s of STEPS) { const b = el('button', 'sdk-chip', s.label); b.type = 'button'; b.dataset.step = s.id; b.addEventListener('click', () => go(s.id)); steps.append(b); }
const said = el('p', 'sgo-quiet sgo-note'); said.setAttribute('aria-live', 'polite');
top.append(tools, steps, said); root.append(top);
function showStep() {
  for (const b of steps.children) b.setAttribute('aria-pressed', String(b.dataset.step === step));
  said.textContent = STEPS.find((s) => s.id === step).note;
  const u = new URL(location.href); u.searchParams.set('step', step); history.replaceState(null, '', u);
}

const section = (id, title, level = 'h2') => { const s = el('section', 'sgo-sec'); s.id = id; const h = el(level); h.textContent = title; s.append(h); root.append(s); return s; };
const para = (cls, text) => { const p = el('p', cls); p.textContent = text; return p; };
const row = (...f) => { const r = el('div', 'sgo-row'); r.tabIndex = 0; r.setAttribute('role', 'group'); r.setAttribute('aria-label', 'Examples, scroll sideways for more'); r.append(...f); return r; };
function figure(name, note, opt, width, shot) {
  const g = el('figure', 'sgo-fig'); g.dataset.shot = shot;
  const c = el('figcaption', '', `<b>${name}</b> ${note} <span></span>`); g.append(c, makeFrame(opt, width));
  if (opt === 'today') frames.at(-1).note = c.lastElementChild;
  return g;
}

const first = section('compare', 'Study Guide: three looks', 'h1');
first.append(para('', 'The same decks and tests, three ways. The buttons above change what every frame shows, and the frames work too: open Signs and signals or Practice test 1, turn the flash card, answer the question, go Back. You are Mia.'),
  row(figure('Today', '390', 'today', 390, 'today-390'), ...Object.keys(OPTS).map((o) => figure(OPTS[o].name, '390', o, 390, `cmp-${o}`))));
for (const [id, o] of Object.entries(OPTS)) {
  const s = section(id, o.name);
  const notes = el('div', 'sgo-notes');
  for (const [title, list] of [['Good at', o.good], ['Watch for', o.watch]]) { const d = el('div'); const u = el('ul'); for (const t of list) u.append(Object.assign(el('li'), { textContent: t })); d.append(el('h3', '', title), u); notes.append(d); }
  s.append(para('sgo-pitch', o.pitch), notes, row(figure('Desktop', '1280', id, 1280, `${id}-1280`), figure('Phone', '390', id, 390, `${id}-390`)));
}
const last = section('changes', 'What changes from today');
const compare = el('table', 'sgo-compare', `<thead><tr><th scope="col">Element</th><th scope="col">Today</th>${Object.values(OPTS).map((o) => `<th scope="col">${o.name}</th>`).join('')}</tr></thead><tbody>${ROWS.map(([n, live, ...cells]) => `<tr><th scope="row">${n}</th><td>${live}</td>${cells.map(([t, w]) => `<td><span class="sgo-word" data-t="${t}">${t}</span>${w}</td>`).join('')}</tr>`).join('')}</tbody>`);
last.append(row(compare));

// Today's rules are the module's own, kept inside its frames.
const src = ((((window.DS_SOURCES || {}).modules || {}).studyguide || {}).files || []).map((x) => x.css || x.text || '').join('\n');
if (src) document.head.append(Object.assign(el('style'), { textContent: `.sgo-today {\n${src}\n}` }));
go(step);
if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
