// Who is typing in Chat (GitHub #2307). My page says "I am typing" (createTypingSender: POST
// /api/spaces/:id/chat/typing { on }), the others hear it on the live stream (chat-typing), keep the list of who
// (createTypingList) and draw it at the foot of the messages (createTypingRow: their faces and three dots, the names
// in the faces' tooltips and for a screen reader). Nothing here reads the page's globals: space.js hands in what it
// needs.
import { createFaceStack, TAB_FACES } from './space-people.js';

export const TYPING_EVERY = 3000; // while typing, said again at most this often
export const TYPING_IDLE = 5000; // after this long with no key, not typing
export const TYPING_DROP = 6000; // someone not heard from again for this long is gone from the row

// Whether what is in the box is a message being written: not an empty box, not a / command, not the Assistant's words.
// An aside has no commands and no Assistant, so a slash there is a word like any other.
export function writingMessage({ text = '', view = 'discussion', aside = false } = {}) {
  const words = String(text).trim();
  if (!words) return false;
  return aside || (view === 'discussion' && !words.startsWith('/'));
}

// My side. `post(target, on)` tells the server; `target` is the chat I am writing a message in, or null for none.
//   typed(target)  a key went into the box: says on, at most every TYPING_EVERY, and off after TYPING_IDLE of none
//   check(target)  the box changed by itself (sent, cleared, a command put in, the view switched): says off if what
//                  was being written is not there any more; never says on
//   stop()         says off now
export function createTypingSender({ post, now = () => performance.now(), setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (t) => clearTimeout(t) }) {
  let on = null; // the chat told `on`, until told `off`
  let said = { target: null, at: -Infinity };
  let idle = null;
  function stop() {
    clearTimer(idle);
    idle = null;
    if (on === null) return;
    const target = on;
    on = null;
    post(target, false);
  }
  function check(target) {
    if (on !== null && target !== on) stop();
  }
  function typed(target) {
    check(target);
    if (target === null) return;
    const t = now();
    if (said.target !== target || t - said.at >= TYPING_EVERY) {
      said = { target, at: t };
      on = target;
      post(target, true);
    }
    clearTimer(idle);
    idle = setTimer(stop, TYPING_IDLE);
  }
  return { typed, check, stop };
}

// The others: who is typing now, in the order they started. Each is dropped TYPING_DROP after they were last heard.
export function createTypingList({ onChange = () => {}, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (t) => clearTimeout(t) }) {
  const people = new Map(); // key -> { key, name, timer }
  const changed = () => onChange([...people.values()].map(({ key, name }) => ({ key, name })));
  function drop(key) {
    const had = people.get(key);
    if (!had) return;
    clearTimer(had.timer);
    people.delete(key);
    changed();
  }
  function note({ by, who, on } = {}) {
    if (typeof by !== 'string' || !by) return;
    if (on !== true) return drop(by);
    const had = people.get(by);
    if (had) clearTimer(had.timer);
    people.set(by, { key: by, name: String(who || '?'), timer: setTimer(() => drop(by), TYPING_DROP) });
    if (!had || had.name !== people.get(by).name) changed();
  }
  function clear() {
    if (!people.size) return;
    for (const p of people.values()) clearTimer(p.timer);
    people.clear();
    changed();
  }
  return { note, drop, clear };
}

// What a screen reader hears: first names, "Sam is typing", "Sam, Lee and Ana are typing".
export function typingWords(names) {
  const first = names.map((n) => String(n || '').trim().split(/\s+/)[0] || '?');
  if (!first.length) return '';
  if (first.length === 1) return `${first[0]} is typing`;
  return `${first.slice(0, -1).join(', ')} and ${first[first.length - 1]} are typing`;
}

// The row in `el` (.chat-typing, system.css): it keeps its height always, so nothing moves when someone starts or
// stops. The faces are the shared stack, at most TAB_FACES then "+N". `portraitUrl`, `profileUrl`: createFaceStack's.
export function createTypingRow({ el, doc = el.ownerDocument, portraitUrl, profileUrl }) {
  const stack = createFaceStack({ doc, portraitUrl, profileUrl });
  stack.el.classList.remove('tab-faces');
  const dots = doc.createElement('span');
  dots.className = 'sdk-typing-dots';
  dots.setAttribute('aria-hidden', 'true');
  dots.append(doc.createElement('i'), doc.createElement('i'), doc.createElement('i'));
  const words = doc.createElement('span');
  words.className = 'visually-hidden';
  el.replaceChildren(stack.el, dots, words);
  function draw(people) {
    el.toggleAttribute('data-typing', people.length > 0);
    const rest = people.slice(TAB_FACES);
    stack.draw(people.slice(0, TAB_FACES), rest.length, rest.map((p) => p.name).join(', '));
    const said = typingWords(people.map((p) => p.name));
    if (words.textContent !== said) words.textContent = said; // read out when who is typing changes, not at each draw
  }
  draw([]);
  return { draw };
}
