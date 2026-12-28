// The comments column (host.ui.comments; documentation/plans/plan-comments.md, "The SDK piece"): the one drawing of a module's threads,
// in the frame's column (module-frame.js, frame.comments). The host holds every comment's words, names and mentions: the module hears
// only { id, anchor, resolved, count, mayMove } for each thread (commentMarks, module-chrome.js) and never reads a comment.
//
//   const column = createCommentsColumn({ shell, api, moduleId, spaceId, tell, loadMe, loadPeople });
//   column.offer(on)            -> Promise<boolean>: comments are drawn here for this person (a signed-in person who may read them)
//   column.show(object)         the module shows this object: its threads load and its marks go to the module
//   column.open({ object?, thread? }), column.close(), column.compose({ anchor, quote, where }) -> boolean
//   column.state({ object, alive, canAdd, reanchor? })     what the module said after a look (comments.state)
//   column.stream(d)            a `comments` stream event ({ op, module, spaceId, thread }); column.reload() after the stream came back
//   column.shellChanged(op)     the frame's 'open' or 'close' (the X, Escape), so the marks lose their current thread
//   column.destroy()
//
// `shell` is the frame's (frame.comments); `api(method, url, body)` brand.js's; `tell(data)` sends the module its 'comments' event
// ({ op: 'threads' | 'current' | 'scroll' | 'add' | 'open' | 'close' | 'state', ... }); `loadMe()` is GET /api/me's user; `loadPeople()` the
// space's people, [{ key, name }]. Everything a person typed goes in with textContent; the one innerHTML is hostText.markdown's output
// (the safe subset Chat uses), into a div of its own. No comment text is logged or put in an attribute.
import { openHostMenu } from '/host-menu.js';
import { confirmDialog } from '/confirm.js';
import { makePortrait, profilePortraitUrl } from '/space-people.js';
import {
  cleanCommentThread, commentMarks, commentSections, commentSummary, commentAgo, commentRights, commentActions, commentMayMove, commentSay, commentNewer,
  cleanCommentTarget, mentionAt, mentionOptions, mentionInsert, mentionKeys, commentCount, COMMENT_LIMITS,
} from '/module-chrome.js';

const portraitOf = (key) => profilePortraitUrl(key);
const REANCHOR_WAIT = 1200; // ms of quiet before a fresher anchor the module found is saved
const TIMES_EVERY = 60000;

export function createCommentsColumn({ shell, api, moduleId, spaceId, tell, loadMe, loadPeople, doc = document, now = () => Date.now() }) {
  const win = doc.defaultView || window;
  const enc = encodeURIComponent;
  const base = `/api/spaces/${enc(spaceId)}/comments`;
  const q = `?module=${enc(moduleId)}`;
  const el = (tag, cls, attrs = {}) => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'text') e.textContent = v;
      else e.setAttribute(k, v === true ? '' : String(v));
    }
    return e;
  };
  const icon = (name) => el('i', `fa-solid fa-${name} fa-fw`, { 'aria-hidden': 'true' });

  let rights = { ok: false, comment: false, manage: false, key: '' };
  let people = [];
  let allowed = false;
  let object = null; // what the module shows
  let threads = new Map(); // id -> thread, this object's
  let alive = {}; // id -> false, from the module
  let canAdd = false;
  let current = null; // the thread open
  let composing = null; // { anchor, quote, where }: a new thread's box is up
  let editing = null; // { thread, comment, mine, rev, newer }
  let loading = 0; // the load in flight
  let loadFailed = '';
  const drafts = new Map(); // 'new' | thread id | 'edit:<comment id>' -> { text, picked: Map(key -> name) }
  const folds = new Set(); // 'resolved' | 'detached' sections the person opened
  const problems = new Map(); // 'list' | 'new' | thread id | 'edit' -> a refused call's sentence
  const busy = new Set();
  let dirty = false; // an event came while a word was being composed (an input method): draw when it ends
  let typing = false;
  let reanchorQueue = new Map();
  let reanchorTimer = 0;
  let timesTimer = 0;
  let dead = false;
  let root = null;
  let drawn = false;

  const draftOf = (key) => { if (!drafts.has(key)) drafts.set(key, { text: '', picked: new Map() }); return drafts.get(key); };
  const list = () => [...threads.values()];
  const nameOf = (key) => (people.find((p) => p.key === key) || {}).name || '';

  // ---- what the module is told ----
  const marks = () => tell({ op: 'threads', object, threads: commentMarks(list(), rights), current });
  const summary = () => {
    const s = commentSections(list(), alive);
    shell.setSummary(commentSummary(s));
    return s;
  };

  // ---- loading and live updates ----
  async function load() {
    if (!allowed || !object) return;
    const mine = ++loading;
    const asked = object;
    try {
      const r = await api('GET', `${base}${q}&object=${enc(asked)}`);
      if (dead || mine !== loading || asked !== object) return;
      threads = new Map();
      for (const t of Array.isArray(r.threads) ? r.threads : []) { const c = cleanCommentThread(t); if (c && c.object === asked) threads.set(c.id, c); }
      if (current && !threads.has(current)) current = null;
      loadFailed = '';
    } catch (err) {
      if (dead || mine !== loading) return;
      loadFailed = commentSay(err);
    }
    marks();
    draw();
  }
  function put(raw) {
    const t = cleanCommentThread(raw);
    if (!t || t.object !== object) return;
    if (!commentNewer(threads.get(t.id), t) || (threads.get(t.id) && threads.get(t.id).rev === t.rev)) return;
    threads.set(t.id, t);
    marks();
    draw();
  }
  function drop(id) {
    if (!threads.delete(id)) return;
    drafts.delete(id);
    problems.delete(id);
    if (current === id) { current = null; tell({ op: 'current', thread: null }); }
    if (editing && editing.thread === id) editing = null;
    marks();
    draw();
  }

  // ---- calls ----
  // One write: the thread it answers is shown at once, a refusal is the sentence under the box it came from.
  async function write(key, fn, then) {
    if (busy.has(key)) return false;
    const refocus = key === 'edit' && editing ? `edit:${editing.comment}` : key === 'new' || threads.has(key) ? key : null;
    busy.add(key);
    problems.delete(key);
    draw();
    try {
      const r = await fn();
      if (dead) return true;
      busy.delete(key);
      if (r && r.thread === null) { /* a delete that took the thread: the stream says which */ } else if (r && r.thread) put(r.thread);
      if (then) then(r);
      draw(refocus);
      return true;
    } catch (err) {
      busy.delete(key);
      if (dead) return false;
      problems.set(key, commentSay(err));
      if (err && err.status === 409 && err.current && editing && key === 'edit') {
        const c = err.current;
        editing = { ...editing, rev: Number.isInteger(c.rev) ? c.rev : editing.rev, newer: typeof c.text === 'string' ? c.text : '', mine: draftOf(`edit:${editing.comment}`).text };
        draftOf(`edit:${editing.comment}`).text = editing.newer;
      }
      draw(refocus);
      return false;
    }
  }
  const startThread = (text, mentions) => {
    const t = composing;
    return write('new', () => api('POST', base, { module: moduleId, object, anchor: t.anchor, quote: t.quote, where: t.where, text, mentions }), (r) => {
      drafts.delete('new');
      composing = null;
      if (r && r.thread) { current = r.thread.id; marks(); tell({ op: 'scroll', thread: current }); }
    });
  };
  const reply = (id, text, mentions) => write(id, () => api('POST', `${base}/${enc(id)}${q}`, { text, mentions }), () => drafts.delete(id));
  const resolve = (id, resolved) => write(`r:${id}`, () => api('PATCH', `${base}/${enc(id)}${q}`, { resolved }));
  const saveEdit = (text, mentions) => {
    const e = editing;
    return write('edit', () => api('PATCH', `${base}/${enc(e.thread)}/${enc(e.comment)}${q}`, { text, mentions, rev: e.rev }), () => { drafts.delete(`edit:${e.comment}`); editing = null; });
  };
  const removeComment = (t, c) => write(`d:${c.id}`, async () => {
    const r = await api('DELETE', `${base}/${enc(t.id)}/${enc(c.id)}${q}`);
    if (!r || !r.thread) drop(t.id);
    return r;
  });
  const removeThread = (t) => write(`d:${t.id}`, async () => { await api('DELETE', `${base}/${enc(t.id)}${q}`); drop(t.id); return null; });

  // A fresher anchor the module found, kept once things are quiet. Never for someone who may not move that thread's pin (the server
  // would refuse): its starter, or someone with manageComments.
  function reanchor(items) {
    if (!rights.comment) return;
    for (const it of items) if (it && typeof it.id === 'string') reanchorQueue.set(it.id, it);
    win.clearTimeout(reanchorTimer);
    reanchorTimer = win.setTimeout(async () => {
      const todo = [...reanchorQueue.values()];
      reanchorQueue = new Map();
      for (const it of todo) {
        const t = threads.get(it.id);
        const target = cleanCommentTarget({ anchor: it.anchor, quote: it.quote });
        if (!t || !target || !commentMayMove(t, rights)) continue;
        try { put((await api('PATCH', `${base}/${enc(t.id)}${q}`, { anchor: target.anchor, quote: target.quote })).thread); } catch (err) { if (err && err.status === 429) break; }
      }
    }, REANCHOR_WAIT);
  }

  // ---- drawing ----
  const whenEl = (at) => {
    const t = el('time', 'cm-when', { text: commentAgo(at, now()), datetime: new Date(at).toISOString() });
    t.dataset.at = String(at);
    try { t.dataset.tip = new Date(at).toLocaleString(); } catch { /* no title */ }
    return t;
  };
  // A comment's words: the safe Markdown subset (hostText.markdown), then each person it mentions set as a chip.
  function wordsEl(c) {
    const box = el('div', 'cm-text');
    const md = win.hostText && typeof win.hostText.markdown === 'function' ? win.hostText.markdown : null;
    if (md) box.innerHTML = md(c.text); else box.textContent = c.text;
    const names = c.mentions.map(nameOf).filter(Boolean).sort((a, b) => b.length - a.length);
    if (names.length) chipNames(box, names);
    return box;
  }
  function chipNames(box, names) {
    const walker = doc.createTreeWalker(box, 4 /* SHOW_TEXT */);
    const texts = [];
    while (walker.nextNode()) texts.push(walker.currentNode);
    const re = new RegExp(`@(${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\p{L}\\p{N}_])`, 'gu');
    for (const node of texts) {
      if (node.parentNode.closest('code, a')) continue;
      const s = node.nodeValue;
      let at = 0;
      let m;
      let frag = null;
      re.lastIndex = 0;
      while ((m = re.exec(s))) {
        frag = frag || doc.createDocumentFragment();
        frag.append(s.slice(at, m.index), el('span', 'cm-mention', { text: m[0] }));
        at = m.index + m[0].length;
      }
      if (frag) { frag.append(s.slice(at)); node.replaceWith(frag); }
    }
  }
  const moreButton = (label, items) => {
    const b = el('button', 'mf-icon-btn cm-more', { type: 'button', 'aria-label': label, 'aria-haspopup': 'menu', 'aria-expanded': 'false' });
    b.dataset.tip = label;
    b.append(icon('ellipsis-vertical'));
    b.addEventListener('click', () => openHostMenu(b, items));
    return b;
  };

  // A box to write in: the new thread's, a reply's, an edit's. Enter sends, Shift+Enter is a new line; "@" lists the space's people.
  function writeBox({ key, label, placeholder, action, onSend, onCancel = null, rows = 2 }) {
    const form = el('form', 'cm-box', { novalidate: true });
    const d = draftOf(key);
    const area = el('textarea', 'cm-input', { rows, maxlength: COMMENT_LIMITS.text, 'aria-label': label, placeholder, autocomplete: 'off', role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false', enterkeyhint: 'send' });
    area.dataset.key = key;
    area.value = d.text;
    const listId = `cm-pick-${key.replace(/[^a-z0-9]/gi, '')}`;
    const pick = el('ul', 'cm-pick', { role: 'listbox', id: listId, 'aria-label': 'People to mention', hidden: true });
    area.setAttribute('aria-controls', listId);
    const send = el('button', 'mf-btn mf-btn-primary cm-send', { type: 'submit' });
    send.append(icon('paper-plane'), el('span', 'mf-word', { text: action }));
    const row = el('div', 'cm-box-row');
    row.append(send);
    if (onCancel) {
      const cancel = el('button', 'mf-btn mf-btn-secondary cm-cancel', { type: 'button' });
      cancel.append(el('span', 'mf-word', { text: 'Cancel' }));
      cancel.addEventListener('click', onCancel);
      row.append(cancel);
    }
    const bk = key.startsWith('edit:') ? 'edit' : key; // the key its write is kept under
    const wait = busy.has(bk);
    area.readOnly = wait;
    if (wait) area.setAttribute('aria-busy', 'true');
    send.disabled = wait || !d.text.trim();
    form.append(area, pick, row);
    const say = problems.get(bk);
    if (say) form.append(el('p', 'cm-error', { role: 'alert', text: say }));

    let options = [];
    let at = -1;
    let trigger = null;
    const closePick = () => { pick.hidden = true; pick.textContent = ''; options = []; at = -1; trigger = null; area.setAttribute('aria-expanded', 'false'); area.removeAttribute('aria-activedescendant'); };
    const mark = () => {
      [...pick.children].forEach((li, i) => { li.setAttribute('aria-selected', String(i === at)); li.classList.toggle('is-on', i === at); });
      if (at >= 0) area.setAttribute('aria-activedescendant', `${listId}-${at}`);
    };
    const choose = (i) => {
      const p = options[i];
      if (!p || !trigger) return;
      const r = mentionInsert(area.value, trigger, area.selectionStart, p.name);
      area.value = r.text;
      d.text = r.text;
      d.picked.set(p.key, p.name.replace(/\s+/g, ' ').trim().slice(0, COMMENT_LIMITS.name));
      closePick();
      send.disabled = !d.text.trim();
      area.focus();
      area.setSelectionRange(r.caret, r.caret);
    };
    const look = async () => {
      trigger = mentionAt(area.value, area.selectionStart);
      if (!trigger) return closePick();
      if (!people.length) { try { people = await loadPeople(); } catch { people = []; } }
      const now2 = mentionAt(area.value, area.selectionStart);
      if (!now2 || now2.start !== trigger.start) return;
      options = mentionOptions(people, trigger.query, rights.key);
      pick.textContent = '';
      if (!options.length) return closePick();
      options.forEach((p, i) => {
        const li = el('li', 'cm-pick-row', { role: 'option', id: `${listId}-${i}`, 'aria-selected': 'false' });
        li.append(makePortrait(doc, { key: p.key, name: p.name }, 20, { portraitUrl: portraitOf, profileUrl: portraitOf }), el('span', 'cm-pick-name', { text: p.name }));
        li.addEventListener('mousedown', (e) => { e.preventDefault(); choose(i); });
        pick.append(li);
      });
      at = 0;
      pick.hidden = false;
      area.setAttribute('aria-expanded', 'true');
      mark();
    };
    const grow = () => { area.style.height = 'auto'; area.style.height = `${Math.min(area.scrollHeight + 2, 200)}px`; };
    area.addEventListener('input', () => { d.text = area.value; send.disabled = busy.has(bk) || !d.text.trim(); grow(); look(); });
    area.addEventListener('click', look);
    area.addEventListener('blur', () => win.setTimeout(() => { if (doc.activeElement !== area) closePick(); }, 120));
    area.addEventListener('compositionstart', () => { typing = true; });
    area.addEventListener('compositionend', () => { typing = false; if (dirty) { dirty = false; draw(); } });
    area.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (!pick.hidden && options.length) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length; mark(); return; }
        if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); choose(at); return; }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePick(); return; }
      }
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); }
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = area.value.trim();
      if (!text || busy.has(bk)) return;
      onSend(text, mentionKeys(text, d.picked));
    });
    win.setTimeout(grow, 0);
    return { form, area };
  }

  function commentEl(t, c) {
    const li = el('li', 'cm-comment', { 'data-comment': c.id });
    li.append(makePortrait(doc, { key: c.by, name: c.who }, 24, { portraitUrl: portraitOf, profileUrl: portraitOf }));
    const main = el('div', 'cm-c-main');
    const head = el('div', 'cm-c-head');
    head.append(el('strong', 'cm-who', { text: c.who || 'Someone' }), whenEl(c.at));
    if (c.edited && !c.deleted) head.append(el('span', 'cm-edited', { text: 'edited', title: new Date(c.edited).toLocaleString() }));
    const can = commentActions(c, rights);
    if (can.edit || can.remove) {
      const items = [];
      if (can.edit) items.push({ label: 'Edit', icon: 'pen', onPick: () => { editing = { thread: t.id, comment: c.id, rev: c.rev, newer: '', mine: '' }; draftOf(`edit:${c.id}`).text = c.text; problems.delete('edit'); draw(`edit:${c.id}`); } });
      if (can.remove) items.push({ label: 'Delete', icon: 'trash', danger: true, onPick: () => askDelete(t, c) });
      head.append(moreButton('Comment actions', items));
    }
    main.append(head);
    if (c.deleted) main.append(el('p', 'cm-deleted', { text: 'Comment deleted.' }));
    else if (editing && editing.comment === c.id) {
      const box = writeBox({ key: `edit:${c.id}`, label: 'Edit your comment', placeholder: '', action: 'Save', rows: 3, onSend: saveEdit, onCancel: () => { editing = null; drafts.delete(`edit:${c.id}`); problems.delete('edit'); draw(); } });
      main.append(box.form);
      if (editing.newer) {
        const note = el('p', 'cm-newer', { role: 'status' });
        const keep = el('button', 'cm-link', { type: 'button', text: 'Use my text' });
        keep.addEventListener('click', () => { draftOf(`edit:${c.id}`).text = editing.mine; editing = { ...editing, newer: '' }; problems.delete('edit'); draw(`edit:${c.id}`); });
        note.append(keep);
        main.append(note);
      }
    } else main.append(wordsEl(c));
    li.append(main);
    return li;
  }
  async function askDelete(t, c) {
    const first = t.comments[0].id === c.id;
    const only = t.comments.filter((x) => !x.deleted).length === 1;
    const ok = await confirmDialog({ title: only ? 'Delete this thread?' : 'Delete this comment?', message: only ? 'The thread goes with its only comment.' : first ? 'It will show as "Comment deleted." and the replies stay.' : '', action: 'Delete', kind: 'destructive' }, doc).catch(() => false);
    if (ok) removeComment(t, c);
  }
  async function askDeleteThread(t) {
    const ok = await confirmDialog({ title: 'Delete this thread?', message: 'Every comment in it goes.', action: 'Delete thread', kind: 'destructive' }, doc).catch(() => false);
    if (ok) removeThread(t);
  }

  function threadEl(t, gone) {
    const card = el('article', `cm-thread${t.id === current ? ' is-current' : ''}${t.resolved ? ' is-resolved' : ''}${gone ? ' is-detached' : ''}`, { 'data-thread': t.id, 'aria-label': `Comments on ${t.quote || t.where || 'this'}` });
    const top = el('div', 'cm-top');
    const quote = el('button', 'cm-quote', { type: 'button', 'aria-label': t.quote ? `Show ${t.quote}` : 'Show where this is', 'aria-pressed': String(t.id === current) });
    quote.append(el('span', 'cm-quote-text', { text: t.quote || t.where || 'Comment' }));
    if (t.where && t.quote) quote.dataset.tip = t.where;
    quote.addEventListener('click', () => select(t.id));
    top.append(quote);
    if (rights.manage) top.append(moreButton('Thread actions', [{ label: 'Delete thread', icon: 'trash', danger: true, onPick: () => askDeleteThread(t) }]));
    card.append(top);
    if (gone) card.append(el('p', 'cm-gone', { text: 'What this was about is gone.' }));
    if (t.resolved) card.append(el('p', 'cm-resolved-by', { text: `Resolved by ${t.resolved.who || 'someone'}, ${commentAgo(t.resolved.at, now())}` }));
    const ol = el('ol', 'cm-comments');
    for (const c of t.comments) ol.append(commentEl(t, c));
    card.append(ol);
    const acts = el('div', 'cm-acts');
    if (rights.comment && !t.resolved) {
      const box = writeBox({ key: t.id, label: 'Reply', placeholder: 'Reply', action: 'Reply', onSend: (text, mentions) => reply(t.id, text, mentions) });
      card.append(box.form);
    }
    if (rights.comment) {
      const b = el('button', 'mf-btn mf-btn-secondary cm-resolve', { type: 'button' });
      b.append(icon(t.resolved ? 'rotate-left' : 'check'), el('span', 'mf-word', { text: t.resolved ? 'Reopen' : 'Resolve' }));
      b.disabled = busy.has(`r:${t.id}`);
      b.addEventListener('click', () => resolve(t.id, !t.resolved));
      acts.append(b);
      const say = problems.get(`r:${t.id}`) || problems.get(`d:${t.id}`) || t.comments.map((c) => problems.get(`d:${c.id}`)).find(Boolean);
      if (say) acts.append(el('p', 'cm-error', { role: 'alert', text: say }));
      card.append(acts);
    }
    return card;
  }
  function section(id, title, items, gone) {
    const sec = el('section', `cm-section cm-${id}`);
    const open = folds.has(id);
    const head = el('button', 'cm-fold', { type: 'button', 'aria-expanded': String(open), 'aria-controls': `cm-sec-${id}` });
    head.append(icon(open ? 'chevron-down' : 'chevron-right'), el('span', 'cm-fold-text', { text: `${title} (${items.length})` }));
    const body = el('div', 'cm-sec-body', { id: `cm-sec-${id}`, hidden: !open });
    for (const t of items) body.append(threadEl(t, gone));
    head.addEventListener('click', () => { if (folds.has(id)) folds.delete(id); else folds.add(id); draw(`fold:${id}`); });
    head.dataset.key = `fold:${id}`;
    sec.append(head, body);
    return sec;
  }

  // The whole column, drawn again from what is kept: the keyboard and the caret stay where they were.
  function draw(focusKey = null) {
    if (dead || !drawn) return;
    if (!shell.isOpen()) { summary(); return; }
    if (typing) { dirty = true; return; }
    const body = shell.body();
    const a = doc.activeElement;
    const keep = a && body.contains(a) ? { key: a.dataset.key || null, from: a.selectionStart, to: a.selectionEnd, scroll: body.scrollTop } : { scroll: body.scrollTop };
    const s = summary();
    const next = el('div', 'cm-root');
    const bar = el('div', 'cm-bar');
    if (rights.comment) {
      const add = el('button', 'mf-btn mf-btn-secondary cm-add', { type: 'button' });
      add.append(icon('comment-medical'), el('span', 'mf-word', { text: 'Add comment' }));
      add.disabled = !canAdd || !object;
      if (add.disabled) add.dataset.tip = 'Select something to comment on';
      add.addEventListener('click', () => tell({ op: 'add' }));
      bar.append(add);
    } else bar.append(el('p', 'cm-note', { text: "You can read comments here but not write them." }));
    next.append(bar);
    if (loadFailed) next.append(el('p', 'cm-error', { role: 'alert', text: loadFailed }));
    if (problems.get('list')) next.append(el('p', 'cm-error', { role: 'alert', text: problems.get('list') }));
    if (composing) {
      const card = el('article', 'cm-thread cm-new', { 'aria-label': 'New comment' });
      const top = el('div', 'cm-top');
      top.append(el('p', 'cm-quote-static', { text: composing.quote || composing.where || 'New comment' }));
      card.append(top);
      const box = writeBox({ key: 'new', label: 'Comment', placeholder: 'Write a comment. Type @ to mention someone.', action: 'Comment', rows: 3, onSend: startThread, onCancel: () => { composing = null; drafts.delete('new'); problems.delete('new'); draw(); } });
      card.append(box.form);
      next.append(card);
    }
    const open = el('div', 'cm-open');
    for (const t of s.open) open.append(threadEl(t, false));
    next.append(open);
    if (s.resolved.length) next.append(section('resolved', 'Resolved', s.resolved, false));
    if (s.detached.length) next.append(section('detached', 'Detached', s.detached, true));
    if (!s.open.length && !s.resolved.length && !s.detached.length && !composing && !loadFailed) {
      next.append(el('p', 'cm-empty', { text: rights.comment ? 'No comments yet. Select something and choose Add comment.' : 'No comments yet.' }));
    }
    body.textContent = '';
    body.append(next);
    root = next;
    const want = focusKey || keep.key;
    if (want) {
      const again = body.querySelector(`[data-key="${win.CSS.escape(want)}"]`);
      if (again && !again.disabled) {
        again.focus({ preventScroll: true });
        if (typeof again.setSelectionRange === 'function' && Number.isInteger(keep.from) && keep.key === want) { try { again.setSelectionRange(keep.from, keep.to); } catch { /* not a text box */ } }
      }
    }
    body.scrollTop = keep.scroll;
  }
  function select(id) {
    current = current === id ? current : id;
    tell({ op: 'current', thread: current });
    tell({ op: 'scroll', thread: current });
    draw();
  }
  function showCurrent() {
    if (!current || !root) return;
    const card = root.querySelector(`[data-thread="${win.CSS.escape(current)}"]`);
    if (!card) return;
    const sec = card.closest('.cm-sec-body');
    if (sec && sec.hidden) { folds.add(sec.id.replace('cm-sec-', '')); draw(); return showCurrent(); }
    card.scrollIntoView({ block: 'nearest' });
    return card;
  }
  const tickTimes = () => {
    if (!root) return;
    for (const t of root.querySelectorAll('time[data-at]')) t.textContent = commentAgo(Number(t.dataset.at), now());
  };

  // ---- what the host asks ----
  // The module's other calls wait for this one: its show() may arrive while the person's rights are still being read.
  let offered = Promise.resolve(false);
  function offer(on) {
    if (!on) { allowed = false; shell.offer({ on: false }); offered = Promise.resolve(false); return offered; }
    offered = (async () => {
      try { rights = commentRights(await loadMe(), spaceId); } catch { rights = commentRights(null, spaceId); }
      allowed = rights.ok;
      shell.offer({ on: allowed });
      if (allowed && object && threads.size) marks(); // the pins already told were told without these rights
      if (allowed) { loadPeople().then((p) => { people = Array.isArray(p) ? p : []; }, () => {}); }
      return allowed;
    })();
    return offered;
  }
  function ensureDrawn() {
    if (drawn) return;
    drawn = true;
    const body = shell.body();
    body.addEventListener('compositionstart', () => { typing = true; });
    body.addEventListener('compositionend', () => { typing = false; if (dirty) { dirty = false; draw(); } });
    timesTimer = win.setInterval(tickTimes, TIMES_EVERY);
  }
  function setObject(next) {
    if (typeof next !== 'string' || !next || next === object) return false;
    object = next;
    threads = new Map(); alive = {}; current = null; composing = null; editing = null; canAdd = false; loadFailed = '';
    return true;
  }
  async function show(next) {
    await offered;
    if (!allowed) return false;
    if (setObject(next)) { ensureDrawn(); load(); draw(); }
    return true;
  }
  async function openColumn({ object: next, thread } = {}) {
    await offered;
    if (!allowed) return false;
    ensureDrawn();
    const changed = setObject(next);
    if (!object) return false;
    if (typeof thread === 'string' && thread) current = thread;
    const opened = shell.open();
    if (changed || !threads.size) load(); else marks();
    draw();
    if (current) { tell({ op: 'current', thread: current }); win.setTimeout(() => { showCurrent(); tell({ op: 'scroll', thread: current }); }, 0); }
    if (opened && !composing) {
      const first = current ? root && root.querySelector(`[data-thread="${win.CSS.escape(current)}"] .cm-quote`) : root && root.querySelector('.cm-add:not(:disabled), .cm-quote');
      (first || shell.body()).focus({ preventScroll: true });
    }
    return opened;
  }
  async function compose(target) {
    await offered;
    const t = cleanCommentTarget(target);
    if (!allowed || !t || !object) return false;
    if (!rights.comment) { problems.set('list', "You can't comment here."); await openColumn(); return false; }
    composing = t;
    problems.delete('new');
    await openColumn();
    draw('new');
    const area = root && root.querySelector('textarea[data-key="new"]');
    if (area) area.focus({ preventScroll: true });
    return true;
  }
  function state(s) {
    if (!s || s.object !== object) return;
    const next = s.alive && typeof s.alive === 'object' ? s.alive : {};
    const changed = JSON.stringify(next) !== JSON.stringify(alive) || Boolean(s.canAdd) !== canAdd;
    alive = next;
    canAdd = Boolean(s.canAdd);
    if (Array.isArray(s.reanchor)) reanchor(s.reanchor);
    if (changed) draw();
  }
  function stream(d) {
    if (!allowed || !d || d.module !== moduleId || d.spaceId !== spaceId || !d.thread) return;
    if (d.op === 'removed') { if (d.thread.object === object || threads.has(d.thread.id)) drop(d.thread.id); return; }
    if (d.op === 'added' || d.op === 'changed') put(d.thread);
  }
  function shellChanged(op) {
    if (op === 'close') {
      composing = null; editing = null; drafts.delete('new');
      if (current) { current = null; marks(); }
    } else if (op === 'open') draw();
  }

  return {
    offer, show, open: openColumn, compose, state, stream, shellChanged,
    close: () => shell.close(),
    reload: () => load(),
    isOpen: () => shell.isOpen(),
    openCount: () => commentSections(list(), alive).open.length,
    threads: () => list().map((t) => ({ id: t.id, count: commentCount(t) })),
    destroy() {
      dead = true;
      win.clearTimeout(reanchorTimer);
      win.clearInterval(timesTimer);
      shell.offer({ on: false });
    },
  };
}
