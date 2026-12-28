// How Chat's list reads (the design system's Chat messages, "Page"): messages from one person that follow each other are one
// run, whose first carries the face and the name; a day starts with its line. Both depend on what shows, so they are worked out
// for the view that shows (Discussion or Assistant, #messages data-view) each time the list changes. public/space.js draws the
// messages themselves (frameMessage).
import { inView } from './chat-input.js';

export const RUN_MS = 5 * 60 * 1000; // the most time between two messages of a run

const dayOf = (at) => { const d = new Date(at); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

// A day line's words: Today, Yesterday, else the date (with its year when that is not this one).
export function dayWord(at, now = new Date()) {
  const day = dayOf(at);
  if (day === dayOf(now)) return 'Today';
  if (day === dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return 'Yesterday';
  const d = new Date(at);
  return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
}

// What each shown row is. A row is { who, at, alone } for a message (alone: a command or an answer, never part of a run) or
// { line: true } for anything else. Answers { day, first } for each: day when a day line goes above it; first '' when it starts
// a run, 'top' when it does so right under a line or at the top of the list, null when it carries on the run above it.
export function readRows(rows) {
  let day = '';
  let before = null;
  return rows.map((row) => {
    if (row.line) { before = row; return { day: false, first: null }; }
    const mine = Number.isFinite(row.at) ? dayOf(row.at) : day;
    const newDay = Boolean(mine) && mine !== day;
    day = mine;
    const gap = before && !before.line ? row.at - before.at : NaN;
    const joined = !newDay && before && !before.line && !row.alone && !before.alone && Boolean(row.who) && row.who === before.who && gap >= 0 && gap <= RUN_MS;
    const top = newDay || !before || before.line;
    before = row;
    return { day: newDay, first: joined ? null : top ? 'top' : '' };
  });
}

// Draw it: data-first on the messages, the day lines between them. Changes nothing when nothing has to change, so the observer
// below settles after one look. A reader at the end of the list stays there.
export function arrange(list, now = new Date()) {
  const atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 4;
  const spare = [...list.querySelectorAll(':scope > .chat-day')];
  const shown = [...list.children].filter((el) => !el.classList.contains('chat-day') && !el.classList.contains('chat-view-empty') && inView(el.dataset.in, list.dataset.view));
  const read = readRows(shown.map((el) => (el.classList.contains('message') ? { who: el.runWho, at: Number(el.dataset.at || NaN), alone: el.runAlone } : { line: true })));
  let changed = false;
  shown.forEach((el, i) => {
    const { day, first } = read[i];
    if ((el.dataset.first ?? null) !== first) {
      if (first === null) delete el.dataset.first;
      else el.dataset.first = first;
      changed = true; // the space above it
    }
    if (!day) return;
    const words = dayWord(Number(el.dataset.at), now);
    const had = el.previousElementSibling;
    let line = had && had.classList.contains('chat-day') ? had : null;
    if (line) spare.splice(spare.indexOf(line), 1);
    else {
      line = document.createElement('p');
      line.className = 'chat-line chat-day';
      line.dataset.in = 'both';
      list.insertBefore(line, el);
      changed = true;
    }
    if (line.textContent !== words) { line.textContent = words; changed = true; }
    line.toggleAttribute('data-top', i === 0); // the first thing that shows: no space above it, whatever is hidden there
  });
  for (const line of spare) { line.remove(); changed = true; }
  if (changed && atEnd) list.scrollTop = list.scrollHeight;
}

// Keep it so: after every change to the list or the view, and when the page is looked at again (a day may have passed). A tap
// on a message shows its Reply and More where nothing can point at it (.is-open), one message at a time.
export function keepArranged(list) {
  arrange(list);
  new MutationObserver(() => arrange(list)).observe(list, { childList: true, attributes: true, subtree: true, attributeFilter: ['data-in', 'data-view'] });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) arrange(list); });
  list.addEventListener('click', (event) => {
    if (event.target.closest('a, button, input, select, textarea, label, img')) return;
    const el = event.target.closest('.message');
    const open = el && !el.classList.contains('is-open');
    for (const other of list.querySelectorAll('.message.is-open')) other.classList.remove('is-open');
    if (open) el.classList.add('is-open');
  });
}
