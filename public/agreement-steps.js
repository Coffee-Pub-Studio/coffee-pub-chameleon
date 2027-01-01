// The texts a person agrees to (GET /api/agreements), one at a time: the title, "1 of 2", the text, and Back and Continue.
// Used by the agreement page (login-step.js, for an account and for a guest from the sign-in page) and a guest link's form
// (space.js). With one text there are no steps; with none the box is hidden. Legal in the profile menu (brand.js) opens one
// of them to read again, drawn by the same reader: readAgreement(doc).
//
//   const steps = agreementSteps(box, [name field, note, Agree button]);
//   steps.show(docs);   from the first text again; the second argument's elements show only with the last one
//
// A text is Markdown drawn by the page's one safe reader, hostText.markdown (/sdk/host.js): everything in it is escaped
// first, so HTML in a file shows as the words it is, and only http, https and mailto links are links. The page loads
// /sdk/host.js before this is used, or asks for it with agreementReader().
import { confirmDialog } from './confirm.js';

// The reader, for a page that may not have it yet: loaded once.
let reader = null;
export function agreementReader() {
  if (window.hostText?.markdown) return Promise.resolve();
  reader ||= new Promise((done, failed) => {
    const script = document.createElement('script');
    script.src = '/sdk/host.js';
    script.addEventListener('load', () => done());
    script.addEventListener('error', () => { script.remove(); reader = null; failed(new Error("Couldn't show the text. Reload the page.")); });
    document.head.append(script);
  });
  return reader;
}

function drawText(doc, page = document) {
  const words = page.createElement('div');
  words.className = 'sdk-welcome';
  words.innerHTML = window.hostText.markdown(doc.text);
  return words;
}

// One text ({ title, text }) in the shared dialog, to read: nothing is agreed to. `page`: the document it opens in.
export async function readAgreement(doc, page = document) {
  await agreementReader();
  const words = drawText(doc, page);
  words.tabIndex = 0; // the keyboard starts here, so the arrow keys scroll it
  words.dataset.focus = '';
  words.setAttribute('role', 'region');
  words.setAttribute('aria-label', doc.title || doc.id);
  const body = page.createElement('div');
  body.append(words);
  return confirmDialog({ title: doc.title || doc.id, body, action: 'Close', single: true }, page);
}

// What typing a name agrees to, in words.
export function agreeNote(docs) {
  if (docs.length < 2) return 'Type your name to agree to the text above.';
  const titles = docs.map((d) => d.title || d.id);
  return `Type your name to agree to ${titles.slice(0, -1).join(', ')} and ${titles.at(-1)}.`;
}

export function agreementSteps(box, atTheEnd) {
  let docs = [];
  let at = 0;
  const make = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
  };
  const move = (by) => {
    at += by;
    draw();
    box.scrollIntoView({ block: 'nearest' });
    box.querySelector('.agree-doc').focus({ preventScroll: true }); // the new text, for the keyboard and a screen reader
  };
  function draw() {
    box.textContent = '';
    box.hidden = !docs.length;
    const last = at >= docs.length - 1;
    for (const el of atTheEnd) el.hidden = !last;
    if (!docs.length) return;
    const doc = docs[at];
    const title = doc.title || doc.id;
    const count = docs.length > 1 ? `${at + 1} of ${docs.length}` : '';
    const head = make('div', 'agree-head');
    head.append(make('h2', '', title));
    if (count) head.append(make('span', 'hint', count));
    const text = make('div', 'agree-doc mfa-block');
    text.tabIndex = 0; // it scrolls, so the keyboard can reach it
    text.setAttribute('role', 'region');
    text.setAttribute('aria-label', count ? `${title}, ${count}` : title);
    text.append(drawText(doc));
    box.append(head, text);
    if (docs.length < 2) return;
    const row = make('div', 'agree-steps');
    const button = (label, className, by) => {
      const b = make('button', className, label);
      b.type = 'button';
      b.addEventListener('click', () => move(by));
      row.append(b);
    };
    if (at > 0) button('Back', 'btn', -1);
    if (!last) button('Continue', 'btn btn-primary', 1);
    box.append(row);
  }
  return { show(list) { docs = list; at = 0; draw(); } };
}
