// Answering a message and editing your own in Chat (GitHub #2305, #2306): the line above the box that says which message it is about
// (createChatAbout), when Edit is offered (editOffer), the quote in a reply (quoteButton) and the way back to the newest
// message after a jump up (createLatest). Nothing here reads the page's globals: space.js hands in what it needs, draws the
// messages and talks to the server, which decides both.

export const EDIT_MS = 15 * 60 * 1000; // server/chat-history.js, EDIT_MS

const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || 'Someone';
const timeOf = (at) => (at instanceof Date ? at.getTime() : Number(at));

// Whether `me` (an account's key) may edit a message: null when Edit is not offered at all (someone else's, a picture, a
// command, an answer, past its time), else { can, hint }: the minutes left, or who replied. `replies` are the public
// messages that answer it; one's own answer does not count. `now` is by the server's clock.
export function editOffer(entry, { me, now, replies = [] }) {
  if (!entry || !me || entry.by !== me || entry.kind || entry.picture || !entry.stored) return null;
  const left = timeOf(entry.at) + EDIT_MS - now;
  if (!(left > 0)) return null;
  const answer = replies.find((r) => r.by !== me);
  if (answer) return { can: false, hint: `${firstName(answer.who)} replied` };
  return { can: true, hint: `${Math.min(EDIT_MS / 60000, Math.ceil(left / 60000))} min left` };
}

const iconOf = (doc, name) => {
  const i = doc.createElement('i');
  i.className = `fa-solid fa-${name} fa-fw`;
  i.setAttribute('aria-hidden', 'true');
  return i;
};

export const QUOTE_GONE = 'The message this answers is gone.';
// The quote at the head of a reply: who, and two lines of what they said, pressed to go there; a plain line when there is
// nothing to quote. `quote` is { who, text } as shown, or null.
export function quoteButton({ doc = document, quote, onOpen }) {
  if (!quote) {
    const gone = doc.createElement('p');
    gone.className = 'message-quote';
    gone.textContent = QUOTE_GONE;
    return gone;
  }
  const b = doc.createElement('button');
  b.type = 'button';
  b.className = 'message-quote';
  b.setAttribute('aria-label', `Show the message from ${quote.who}: ${quote.text}`);
  const who = doc.createElement('b');
  who.textContent = quote.who;
  const words = doc.createElement('span');
  words.className = 'message-quote-text';
  words.textContent = quote.text;
  b.append(who, words);
  b.addEventListener('click', onOpen);
  return b;
}

// The line above the box (`el`, .chat-about): "Replying to Sam Okafor" and their words, or "Editing your message", the minutes
// left and Save. `box` is the text box.
//   said(entry)           { who, text } for the line
//   offer(entry)          editOffer, now
//   save(entry, text)     changes it on the server; throws its refusal ({ status, message, serverSaid })
//   marked(entry|null)    the message being edited changed
//   resized()             the box's words were changed here
//   note(text)            the status line, as an error
// A message being written is put aside by edit() and comes back when it ends. When an edit can no longer be saved (locked),
// its words stay in the box, above the message that was put aside.
export function createChatAbout({ el, box, said, offer, save: send, marked = () => {}, resized = () => {}, note = () => {}, setTimer = (fn, ms) => setInterval(fn, ms), clearTimer = (t) => clearInterval(t) }) {
  const doc = el.ownerDocument;
  let about = null; // { kind: 'reply' | 'edit', entry }
  let held = { text: '', about: null }; // what an edit put aside
  let tick = null;
  let saving = false;

  function button(cls, name, icon, onClick) {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = cls;
    if (icon) { b.append(iconOf(doc, icon)); b.setAttribute('aria-label', name); b.dataset.tip = name; } else b.textContent = name;
    b.addEventListener('click', onClick);
    return b;
  }
  function put(text) {
    box.value = text;
    box.setSelectionRange(text.length, text.length);
  }
  const editWords = () => ['Editing your message', offer(about.entry)?.hint || ''];
  function paint() {
    clearTimer(tick);
    tick = null;
    el.hidden = !about;
    el.replaceChildren();
    if (about) {
      const editing = about.kind === 'edit';
      el.dataset.kind = about.kind;
      const words = doc.createElement('span');
      words.className = 'chat-about-words';
      const head = doc.createElement('b');
      const line = doc.createElement('span');
      const { who, text } = said(about.entry);
      [head.textContent, line.textContent] = editing ? editWords() : [`Replying to ${who}`, text];
      words.append(head, line);
      el.append(iconOf(doc, editing ? 'pen' : 'reply'), words);
      if (editing) {
        el.append(button('btn btn-small', 'Save', '', () => save()));
        tick = setTimer(() => { if (check()) line.textContent = editWords()[1]; }, 10000);
      }
      el.append(button('sdk-icon-btn btn-quiet btn-small', editing ? 'Stop editing' : 'Do not reply', 'xmark', cancel));
    }
    marked(about?.kind === 'edit' ? about.entry : null);
    resized();
  }
  // Out of an edit: what was put aside comes back.
  function restore() {
    put(held.text);
    about = held.about;
    held = { text: '', about: null };
  }
  function reply(entry) {
    if (about?.kind === 'edit') restore();
    about = { kind: 'reply', entry };
    paint();
    box.focus({ preventScroll: true });
  }
  function edit(entry) {
    if (about?.kind !== 'edit') held = { text: box.value, about };
    about = { kind: 'edit', entry };
    put(entry.text);
    paint();
    box.focus({ preventScroll: true });
  }
  function cancel() {
    if (!about) return false;
    if (about.kind === 'edit') restore();
    else about = null;
    paint();
    box.focus({ preventScroll: true });
    return true;
  }
  // It can no longer be saved: `why` is a sentence.
  function locked(why) {
    const mine = box.value;
    const before = held.text;
    restore();
    put(before.trim() ? `${mine}\n${before}` : mine);
    paint();
    note(`Not saved: ${why} Your words are in the box.`);
  }
  // Something changed (time, a reply): true while the edit may still be saved.
  function check() {
    if (about?.kind !== 'edit') return false;
    const now = offer(about.entry);
    if (now?.can) return true;
    if (!saving) locked(now ? `${now.hint}.` : `The ${EDIT_MS / 60000} minutes are over.`);
    return false;
  }
  async function save() {
    if (about?.kind !== 'edit' || saving) return;
    const mine = about;
    const text = box.value.trim();
    if (!text) return;
    if (text === mine.entry.text.trim()) { cancel(); return; }
    saving = true;
    try {
      await send(mine.entry, text);
      if (about === mine) cancel();
    } catch (err) {
      if (about !== mine) return;
      if (err.status === 409 || err.status === 404 || err.status === 403) locked(err.status === 404 ? 'The message is gone.' : err.message);
      else note(`Not saved: ${err.serverSaid ? err.message : 'Try again.'}`);
    } finally {
      saving = false;
    }
  }
  // Messages went (`ids`, or all of them with none given): nothing is about them any more.
  function gone(ids = null) {
    const is = (a) => Boolean(a) && (!ids || ids.includes(a.entry.id));
    if (is(held.about)) held.about = null;
    if (!is(about)) return;
    if (about.kind === 'edit') { locked('The message is gone.'); return; }
    about = null;
    paint();
  }
  // Out of the space: no edit and no reply stays behind.
  function leave() {
    if (!about) return;
    if (about.kind === 'edit') restore();
    about = null;
    paint();
  }
  // The reply's message, for the one being sent, and the line put away; null when it answers nothing.
  function take() {
    if (about?.kind !== 'reply') return null;
    const { entry } = about;
    about = null;
    paint();
    return entry;
  }
  return {
    reply, edit, cancel, check, save, gone, leave, take,
    repaint: () => { if (about?.kind === 'reply') paint(); }, // the words it quotes changed
    editing: () => (about?.kind === 'edit' ? about.entry : null),
    replying: () => (about?.kind === 'reply' ? about.entry : null),
  };
}

const still = (view) => Boolean(view?.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
// Takes the reader to a message in the list and marks it (.jumped, system.css) for a moment.
const JUMP_MS = 2300;
export function jumpTo(list, node) {
  for (const other of list.querySelectorAll('.message.jumped')) other.classList.remove('jumped');
  const top = list.scrollTop + node.getBoundingClientRect().top - list.getBoundingClientRect().top;
  list.scrollTo({ top: top - list.clientHeight / 3, behavior: still(list.ownerDocument.defaultView) ? 'auto' : 'smooth' });
  node.classList.add('jumped');
  node.tabIndex = -1;
  node.focus({ preventScroll: true });
  setTimeout(() => node.classList.remove('jumped'), JUMP_MS);
}
// The Latest button (`button`): there while the reader is up in the list.
export const LATEST_FROM = 120;
export function createLatest({ list, button }) {
  const look = () => { button.hidden = list.scrollHeight - list.scrollTop - list.clientHeight < LATEST_FROM; };
  list.addEventListener('scroll', look, { passive: true });
  button.addEventListener('click', () => {
    list.tabIndex = -1;
    list.focus({ preventScroll: true }); // the button goes at the end
    list.scrollTo({ top: list.scrollHeight, behavior: still(list.ownerDocument.defaultView) ? 'auto' : 'smooth' });
  });
  return { look };
}
