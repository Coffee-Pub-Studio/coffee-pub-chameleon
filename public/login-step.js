// The second step of signing in (see plans/plan-mfa.md): /login/verify asks for a code and issues the session;
// /login/enrol sets a required account up first, and the enable answer carries the session. Where to go afterwards is
// `next` in the address, the same as the sign-in page's.
import { loadBranding, api } from '/brand.js';
import { mountEnrolment } from '/mfa-enrol.js';
import { sameSiteNext } from '/next-address.js';
import { word } from '/words.js';
import { birthDateField, showRefused } from '/birth-date.js';
import { agreementSteps, agreeNote, agreementReader } from '/agreement-steps.js';

const $ = (id) => document.getElementById(id);
const mode = location.pathname.endsWith('/birth-date') ? 'birth' : location.pathname.endsWith('/agree') ? 'agree' : location.pathname.endsWith('/enrol') ? 'enrol' : 'verify';
const next = sameSiteNext(new URLSearchParams(location.search).get('next'));

const branded = loadBranding();

if (mode === 'birth') {
  document.title = 'When were you born?';
  const form = $('birth');
  const go = form.querySelector('button[type="submit"]');
  const born = birthDateField(go, await branded, { account: true });
  form.hidden = false;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    $('birth-error').hidden = true;
    go.disabled = true;
    try {
      const { state } = await api('POST', '/api/me/birth-date', born.sent());
      if (state === 'closed') showRefused(form, 'This account is closed.', { href: '/logout', text: 'Sign out' });
      else location.href = next;
    } catch (err) {
      if (err.status === 409) { location.href = next; return; } // answered already, in another tab
      $('birth-error').textContent = err.message;
      $('birth-error').hidden = false;
      go.disabled = false;
    }
  });
} else if (mode === 'agree') {
  document.title = 'Agree';
  $('agree').hidden = false;
  let docs = [];
  const fail = (text) => { $('agree-error').textContent = text; $('agree-error').hidden = false; };
  const atTheEnd = [$('agree-name').closest('label'), $('agree-note'), $('agree-go')];
  const steps = agreementSteps($('agree-docs'), atTheEnd);
  let born = null; // a guest's birth date, where it is asked (birth-date.js)
  const refused = (text) => showRefused($('agree'), text, { href: '/login', text: 'Back to sign in' });
  // The safe Markdown reader the texts are drawn with. Loaded for this step only; the agreement gate leaves /sdk/ open.
  const reader = agreementReader();
  reader.catch(() => {}); // said when a text is drawn; with no text it is not needed
  const draw = (list) => {
    if (list.length) $('agree-note').textContent = agreeNote(list);
    steps.show(list);
  };
  // The guest door (plan-access-bundle.md, step 4): with no account and the door open, the same page asks for a name and
  // enters through POST /api/guest-door, which records the typed name, the versions and the date.
  let guest = false;
  api('GET', '/api/agreements').then(async (a) => {
    guest = a.mode === 'guest';
    if (guest) {
      document.title = `Continue as ${word('guest')}`;
      const branding = await branded;
      if (branding.noAccount) { refused(`You can't come in as ${word('guest', { a: true })} here.`); return; }
      born = birthDateField($('agree-note'), branding);
      atTheEnd.push(...born.parts);
      $('agree-lede').textContent = a.required && a.docs.length ? `Read ${a.docs.length > 1 ? 'these' : 'this'}, then type a name to come in as ${word('guest', { a: true })}.` : `Type a name to come in as ${word('guest', { a: true })}.`;
      $('agree-name').closest('label').firstChild.textContent = 'Your name';
      $('agree-name').autocomplete = 'nickname';
      if (!(a.required && a.docs.length)) $('agree-note').textContent = '';
      $('agree-out').textContent = 'Back to sign in';
      $('agree-out').href = '/login';
      if (!(a.required && a.docs.length)) $('agree-go').lastChild.textContent = ' Continue';
    } else if (!a.required || !a.docs.length) { location.href = next; return; } else if (a.docs.length > 1) $('agree-lede').textContent = 'Read these, then agree to come in.';
    docs = a.docs || [];
    if (docs.length) await reader;
    draw(docs);
  }).catch((err) => fail(err.message));
  $('agree').addEventListener('submit', async (event) => {
    event.preventDefault();
    $('agree-error').hidden = true;
    if (!guest && !docs.length) return;
    const typed = $('agree-name').value.trim();
    if (guest ? !typed : !/\S+\s+\S+/.test(typed)) { fail(guest ? 'Type a name.' : 'Type your first and last name.'); $('agree-name').focus(); return; }
    $('agree-go').disabled = true;
    try {
      const versions = Object.fromEntries(docs.map((d) => [d.id, d.version]));
      if (guest) await api('POST', '/api/guest-door', { name: typed, ...born.sent(), ...(docs.length ? { versions } : {}) });
      else await api('POST', '/api/agreements/accept', { versions });
      location.href = guest && next === '/' ? '/guest' : next;
    } catch (err) {
      if (err.noAccount) { refused(err.message); return; }
      fail(err.status === 409 ? 'The text has changed. Read it again, then agree.' : err.message);
      if (err.status === 409) api('GET', '/api/agreements').then((a) => { docs = a.docs; draw(docs); }, () => {});
      $('agree-go').disabled = false;
    }
  });
} else if (mode === 'verify') {
  $('verify').hidden = false;
  let recovery = false;
  $('use-recovery').addEventListener('click', () => {
    recovery = !recovery;
    $('code-label').firstChild.textContent = recovery ? 'Recovery code' : 'Code';
    $('verify-lede').textContent = recovery ? 'One of the recovery codes you saved when you set the app up. It works once.' : 'One more step: the six digits your authenticator app shows.';
    $('use-recovery').textContent = recovery ? 'Use the app instead' : 'Use a recovery code instead';
    $('code').value = '';
    $('code').focus();
  });
  $('verify').addEventListener('submit', async (event) => {
    event.preventDefault();
    $('error').hidden = true;
    try {
      await api('POST', '/api/login/verify', { code: $('code').value.trim(), remember: $('remember').checked });
      location.href = next;
    } catch (err) {
      $('error').textContent = err.status === 401 && !/\S/.test(err.message || '') ? 'That code is not right.' : err.message;
      $('error').hidden = false;
      $('code').select();
    }
  });
} else {
  $('enrol').hidden = false;
  mountEnrolment($('enrol-block'), {
    start: '/api/me/mfa/start',
    enable: '/api/me/mfa/enable',
    onDone: () => { location.href = next; },
  });
}
