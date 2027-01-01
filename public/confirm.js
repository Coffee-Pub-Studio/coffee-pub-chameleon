// The styled confirm: the one question dialog every page and module asks with, in place of the browser's own window.confirm.
// confirmDialog({ title, message, action, cancel, kind, typed }) returns a promise that resolves true (the action) or false (Cancel,
// Escape, a click on the backdrop) and rejects when it is asked badly (no title) or cannot be drawn. It never rejects for a "no".
//
//   title    the question, short: "Delete the Paris trip?"
//   message  one or two plain lines of what happens (optional); a blank line starts a new paragraph. Text only.
//   action   the button's word ("Delete", "Turn off"); default "OK".
//   cancel   default "Cancel".
//   kind     'plain' (easy to take back: the Primary button, focus on it), 'destructive' (soft Danger, focus on Cancel so Enter
//            does not delete) or 'final' (cannot be undone: solid Danger, focus on Cancel). Default 'plain'.
//   typed    final only: a name the person types before the action turns on.
//   list     optional, a page's own: [[icon, text], ...] drawn under the message, one line each with its Font Awesome icon (the Vault's
//            question before a change takes sight of a file from people). Never from a module: host.ui.confirm passes cleanConfirm's fields only.
//   solid    optional, a page's own: the action is the solid Danger button even when the kind is 'destructive' (focus still on Cancel).
//   html     optional, a page's own, never a module's: markup already made safe (hostText.markdown's output) drawn in the body
//            (the welcome note). Set into one div; nothing else here uses innerHTML.
//   body     optional, a page's own, never a module's: an element of the page's drawn under the message (an agent's token and its steps, the
//            choices before a new one). Focus starts on what it marks with data-focus. Such a question is not answered by a click
//            outside it, which would lose what was typed or shown.
//   guard    optional function (a page's own, never a module's): asked with the answer before the dialog closes, however it is
//            closed; it stays open when that answers (or resolves) false.
//   ready    optional function (a page's own, never a module's): the action starts off, and is asked with the function that turns it
//            on, for a question whose yes has to be earned (the camera and microphone check).
//   single   optional, a page's own: no Cancel button, only the action (the welcome note's "Got it"). Escape, the close
//            button and the backdrop still close it, and resolve false.
//   run      optional function (a page's own, never a module's): the action runs it while the dialog stays open; if it throws,
//            the dialog stays and shows the error's message under the question (so a refusal is read where it was asked), and
//            the action can be pressed again; if it returns, the dialog closes and the promise resolves true. While it runs nothing
//            closes the dialog (Cancel, the close button, Escape, the backdrop, a phone's Back) and nothing in it can be changed:
//            what it makes, like a new token, is always seen.
//   choices  optional, a page's own, never a module's: a question with more than one yes, [{ id, label, kind, run }], in place of
//            `action`, `kind`, `solid`, `typed` and `single`. Each is a button after Cancel, drawn by its `kind` as an action is, with its own `run`
//            (as above). The promise resolves the pressed choice's `id`; false is
//            still Cancel, Escape, the close button and the backdrop. `even: true` (Light, Dark, Default): none of them is the main
//            one, so each is a plain button. Focus starts on Cancel. The buttons stack, full width, on a phone, and
//            wherever they do not fit one line.
//
// The look is the Dialogs family (documentation/designsystem), the confirm block of /sdk/system.css. A module in a frame asks through
// host.ui.confirm, which the page answers with this (module-host.js, 'ui.confirm').

const KINDS = ['plain', 'destructive', 'final'];
let uid = 0;

export function cleanConfirm(o) {
  const t = o && typeof o === 'object' ? o : {};
  const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const title = text(t.title, 200);
  if (!title) throw Object.assign(new Error('say what is being asked (title)'), { status: 400 });
  const kind = t.kind === undefined ? 'plain' : t.kind;
  if (!KINDS.includes(kind)) throw Object.assign(new Error(`kind is one of ${KINDS.join(', ')}`), { status: 400 });
  const typed = text(t.typed, 80);
  return { title, message: text(t.message, 1000), action: text(t.action, 40) || 'OK', cancel: text(t.cancel, 40) || 'Cancel', kind, typed: kind === 'final' ? typed : '' };
}

const buttonKind = (kind, solid = false) => (kind === 'plain' ? 'btn-primary' : kind === 'final' || solid ? 'btn-danger solid' : 'btn-danger');
// The choices as asked, or null for a question with one action. Badly asked (no id, no label, an unknown kind) throws.
function choicesOf(options) {
  if (options.choices === undefined) return null;
  const list = Array.isArray(options.choices) ? options.choices : [];
  const good = (c) => c && typeof c.id === 'string' && c.id && typeof c.label === 'string' && c.label.trim() && (c.kind === undefined || KINDS.includes(c.kind));
  if (!list.length || !list.every(good)) throw Object.assign(new Error('each choice needs an id, a label and a known kind'), { status: 400 });
  return list;
}

export function confirmDialog(options, doc = document) {
  return new Promise((resolve, reject) => {
    let o;
    let choices;
    try { o = cleanConfirm(options); choices = choicesOf(options); } catch (err) { reject(err); return; }
    if (!doc || !doc.body || typeof doc.createElement !== 'function') { reject(new Error('there is no page to ask on')); return; }
    const make = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
    const id = `sdk-confirm-${++uid}`;
    const opener = doc.activeElement && doc.activeElement !== doc.body ? doc.activeElement : null;

    const dlg = make('dialog', 'sdk-dialog sdk-dialog-confirm');
    dlg.setAttribute('role', 'alertdialog');
    dlg.setAttribute('aria-modal', 'true');
    dlg.setAttribute('aria-labelledby', `${id}-t`);
    dlg.dataset.kind = o.kind;
    dlg.tabIndex = -1;
    const head = make('div', 'sdk-dialog-head');
    const title = make('h2', 'sdk-dialog-title', o.title);
    title.id = `${id}-t`;
    const close = make('button', 'sdk-icon-btn btn-quiet btn-small sdk-dialog-close');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close');
    close.dataset.close = '';
    close.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i>';
    head.append(title, close);
    const body = make('div', 'sdk-dialog-body');
    const paras = o.message ? o.message.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean) : [];
    for (const p of paras) body.appendChild(make('p', '', p));
    if (paras.length) { body.id = `${id}-d`; dlg.setAttribute('aria-describedby', body.id); }
    let input = null;
    if (o.typed && !choices) {
      const label = make('label', 'sdk-field');
      label.appendChild(make('span', 'sdk-label', `Type ${o.typed} to confirm`));
      input = make('input');
      input.type = 'text';
      input.autocomplete = 'off';
      input.placeholder = o.typed;
      label.appendChild(input);
      body.appendChild(label);
    }
    const rows = Array.isArray(options.list) ? options.list.filter((r) => Array.isArray(r) && typeof r[1] === 'string').slice(0, 8) : [];
    if (rows.length) {
      const ul = make('ul', 'sdk-confirm-effects');
      for (const [icon, text] of rows) {
        const li = make('li');
        const i = make('i', `fa-solid fa-${/^[a-z0-9-]{1,40}$/.test(icon) ? icon : 'circle-info'} fa-fw`);
        i.setAttribute('aria-hidden', 'true');
        li.append(i, make('span', '', text));
        ul.appendChild(li);
      }
      body.appendChild(ul);
      if (!paras.length) { body.id = `${id}-d`; dlg.setAttribute('aria-describedby', body.id); }
    }
    if (typeof options.html === 'string' && options.html) {
      const rich = make('div', 'sdk-welcome');
      rich.innerHTML = options.html;
      body.appendChild(rich);
      if (!paras.length && !rows.length) { body.id = `${id}-d`; dlg.setAttribute('aria-describedby', body.id); }
    }
    const own = options.body && options.body.nodeType === 1 ? options.body : null;
    if (own) body.appendChild(own);
    if (!paras.length && !rows.length && !input && !own && !(typeof options.html === 'string' && options.html)) body.hidden = true;
    const foot = make('div', 'sdk-dialog-foot');
    const cancel = make('button', 'btn', o.cancel);
    cancel.type = 'button';
    cancel.dataset.close = '';
    const ok = make('button', `btn ${buttonKind(o.kind, options.solid === true)}`, o.action);
    ok.type = 'button';
    ok.dataset.ok = '';
    if (input) ok.disabled = true;
    if (typeof options.ready === 'function') { ok.disabled = true; options.ready(() => { ok.disabled = false; }); }
    // What can be pressed for a yes: the one action, or each choice; `value` is what the promise resolves.
    const answers = choices ? choices.map((c) => {
      const button = make('button', c.even === true ? 'btn' : `btn ${buttonKind(c.kind || 'plain')}`, c.label.trim());
      button.type = 'button';
      button.dataset.choice = c.id;
      return { button, run: c.run, value: c.id };
    }) : [{ button: ok, run: options.run, value: true }];
    if (choices) dlg.dataset.choices = '';
    if (options.single === true && !choices) foot.append(ok); else foot.append(cancel, ...answers.map((a) => a.button));
    dlg.append(head, body, foot);

    const root = doc.documentElement;
    const was = root.style.overflow;
    let settled = false;
    let asking = false;
    let running = false; // the action is at work: nothing closes the dialog until it answers
    const done = async (value) => {
      if (settled || asking) return;
      if (typeof options.guard === 'function') {
        asking = true;
        const leave = await Promise.resolve().then(() => options.guard(value)).catch(() => true);
        asking = false;
        if (leave === false || settled) return;
      }
      settled = true;
      dlg.dataset.result = value ? 'ok' : 'cancel';
      if (typeof dlg.close === 'function' && dlg.open) dlg.close(value ? 'ok' : 'cancel');
      root.style.overflow = was;
      dlg.remove();
      if (opener && opener.isConnected && typeof opener.focus === 'function') opener.focus();
      resolve(value);
    };
    // The action: straight away, or through `run`, which may refuse.
    let problem = null;
    const leave = () => { if (!running) done(false); }; // every way of saying no
    const accept = async ({ button, run, value }) => {
      if (running) return;
      if (typeof run !== 'function') { done(value); return; }
      running = true;
      for (const b of [close, cancel, ...answers.map((a) => a.button)]) b.disabled = true;
      body.inert = true;
      dlg.setAttribute('aria-busy', 'true');
      dlg.focus(); // the pressed button is off now: the keyboard stays in the dialog
      try {
        await run();
        await done(value);
      } catch (err) {
        body.inert = false;
        if (!problem) {
          problem = make('p', 'sdk-error');
          problem.setAttribute('role', 'alert');
          problem.dataset.error = '';
          body.appendChild(problem);
          body.hidden = false;
        }
        problem.textContent = (err && err.message) || 'It could not be done.';
        for (const a of answers) a.button.disabled = Boolean(input) && input.value.trim() !== o.typed;
        button.focus();
      } finally {
        running = false;
        body.inert = false;
        close.disabled = false;
        cancel.disabled = false;
        dlg.removeAttribute('aria-busy');
      }
    };
    const focusables = () => [...dlg.querySelectorAll('button, input, select, summary, a[href], [tabindex]:not([tabindex="-1"])')].filter((e) => !e.disabled && !e.hidden && !e.closest('[hidden]'));

    dlg.addEventListener('cancel', (e) => { e.preventDefault(); leave(); }); // Escape
    // A browser may close a dialog without asking (a phone's Back pressed twice): it is opened again, then asked as any other way out.
    dlg.addEventListener('close', () => { if (!settled && dlg.isConnected) { dlg.showModal(); leave(); } });
    dlg.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); leave(); return; }
      if (e.key === 'Enter' && e.target === input) { e.preventDefault(); if (!ok.disabled) accept(answers[0]); return; }
      if (e.key !== 'Tab') return;
      const f = focusables();
      if (!f.length) return;
      const i = f.indexOf(doc.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    });
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) { if (!own) leave(); return; } // the backdrop
      if (e.target.closest('[data-close]')) { leave(); return; }
      const answer = answers.find((a) => a.button.contains(e.target));
      if (answer && !answer.button.disabled) accept(answer);
    });
    if (input) input.addEventListener('input', () => { ok.disabled = input.value.trim() !== o.typed; });

    doc.body.appendChild(dlg);
    root.style.overflow = 'hidden';
    try { dlg.showModal(); } catch (err) { root.style.overflow = was; dlg.remove(); reject(err); return; }
    // Choices that do not fit one line stack (on a phone they always do: system.css, the confirm block).
    if (choices && [...foot.children].some((b) => b.offsetTop !== foot.firstChild.offsetTop)) dlg.dataset.choices = 'stacked';
    // Focus: Cancel for anything that removes (so Enter does not delete), the action for a plain question, the name field for a typed one.
    (input || (own && own.querySelector('[data-focus]')) || (!choices && (o.kind === 'plain' || options.single === true) ? ok : cancel)).focus();
  });
}
