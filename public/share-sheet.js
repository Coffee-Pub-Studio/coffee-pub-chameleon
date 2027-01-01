// The share sheet and the list of share links, for someone signed in (documentation/plans/plan-attachments-vault.md, section 7 and step 5; the
// Prototype's "Sharing outside"). One piece of code for both places that start a share: the Vault's own page (through host.library.share and
// host.library.shares, answered by module-host.js) and a file window's Share button (public/file-viewer.js). Both draw in the page's document, so
// Copy works (a module's frame may not use the clipboard).
//
//   shareFiles({ doc, place, ids, onChange, returnFocus })   the sheet for these files (ids in the library); Make link shows the address
//   shareLinks({ doc, place, onChange, returnFocus })        the list of the space's share links: Copy link (its maker), Edit (name and files), Turn off
//   sharePage({ doc, place, spec, link?, onChange, onDone, returnFocus })   the sheet for a page of a module (host.share.page; plan-share-link.md): what is
//                                                            included, the preview, Make link; with `link`, Update the shared copy of that link
//   pageLinks({ doc, place, spec, onChange, returnFocus })   the list of a module's page links: Copy link and Update the shared copy (its maker), Turn off
//   `spec` is { title, list: [{ id, label, note, icon, on }], words: { section, row }, about?, build({ included, leftOut }) -> document }. With
//   `about` (the module's id of what it shares) the links are made about that, and the list shows only that page's links.
//   A row marked `required` (or every row of a section marked so) has no Leave out: it reads "Always shown".
// `place` is { module, space }. The routes are the server's (server/vault-share.js, "the seam"); the sentences it sends are shown as written.
import { api, showNote } from '/brand.js';
import { actionBar } from '/action-bar.js';
import { confirmDialog } from '/confirm.js';
import { copyOrShow } from '/prompt.js';
import { KINDS, kindOf, size, h, fa, btn } from '/file-viewer-views.js';
import { switchListHtml, wireSwitchList } from '/switch-list.js';
import { drawDocument, keep, rowLabel } from '/shared-document.js';

const enc = encodeURIComponent;
const DAYS = [1, 7, 30];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const longDay = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ` ${d.getFullYear()}` : ''}`;
};
const shortDay = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const days = Math.round((new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
  return days === 0 ? 'today' : days === 1 ? 'yesterday' : longDay(iso);
};
// The stylesheet, once for each document.
const styled = new WeakMap();
function styles(doc) {
  if (styled.has(doc)) return styled.get(doc);
  const done = Promise.all(['/share-sheet.css', '/shared-document.css'].map((href) => new Promise((resolve) => {
    const link = doc.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.addEventListener('load', resolve);
    link.addEventListener('error', resolve);
    doc.head.append(link);
    setTimeout(resolve, 1500);
  })));
  styled.set(doc, done);
  return done;
}
const plural = (n, one, many) => `${n} ${n === 1 ? one : many || `${one}s`}`;

const base = (p) => `/api/modules/${enc(p.module)}`;
const q = (p) => `space=${enc(p.space)}`;
const sharesUrl = (p, path = '') => `${base(p)}/library/shares${path}?${q(p)}`;

async function loadPlace(p) {
  const [cx, library] = await Promise.all([
    api('GET', `${base(p)}/context?scope=space&space=${enc(p.space)}`),
    api('GET', `${base(p)}/library?${q(p)}`),
  ]);
  return { cx, files: library.files || [], name: (cx.module && cx.module.name) || 'Vault' };
}
async function peopleNames() {
  const out = new Map();
  try { for (const u of (await api('GET', '/api/presence')).users || []) out.set(u.key, u.displayName); } catch { /* names are a nicety */ }
  return out;
}

// ---- the dialog ---------------------------------------------------------------------------------------------------------------------
function makeDialog(doc, title, cls = '') {
  const dlg = doc.createElement('dialog');
  dlg.className = `sdk-editor sh-sheet${cls ? ` ${cls}` : ''}`;
  const id = `sh-title-${Math.random().toString(36).slice(2, 8)}`;
  dlg.setAttribute('aria-labelledby', id);
  const form = doc.createElement('form');
  form.className = 'sdk-form';
  form.noValidate = true;
  const head = h('h3', '', title);
  head.id = id;
  form.append(head);
  dlg.append(form);
  return { dlg, form, head };
}
function openDialog(doc, dlg, { focus, returnFocus } = {}) {
  dlg.addEventListener('close', () => { dlg.remove(); const to = returnFocus && returnFocus(); if (to && to.isConnected !== false && typeof to.focus === 'function') to.focus({ preventScroll: true }); });
  doc.body.append(dlg);
  dlg.showModal();
  if (focus) focus.focus({ preventScroll: true });
}
function actions(doc, ...buttons) {
  const row = doc.createElement('div');
  row.className = 'sdk-editor-actions';
  row.append(...buttons);
  return row;
}
// A restricted file (not for everyone in the space) says so in the sheet: a link reaches people it is not shared with, and ends when its maker can no longer see it.
// `visibility` comes with a file only for the person who added it, owners and the admin (the server's rule).
const restricted = (files) => files.some((f) => f.visibility && f.visibility !== 'everyone');
function restrictLine(asLink) {
  const box = h('div', 'sh-restrict');
  const mk = h('div', 'sdk-banner');
  mk.dataset.kind = 'info';
  const ic = h('span', 'sdk-banner-icon'); ic.append(fa('circle-info'));
  mk.append(ic, h('span', 'sdk-banner-text', asLink ? 'If you can no longer see this file, the link stops showing it.' : 'Anyone with this link can open a file that is not shared with everyone here, even people it is not shared with. If you can no longer see it, the link stops showing it.'));
  box.append(mk);
  return box;
}
const tag = (icon, text) => { const t = h('span', 'sdk-chip-tag'); t.append(fa(icon), text); return t; };
function filesStrip(place, files) {
  const sum = h('div', 'sh-files');
  const strip = h('div', 'sh-strip');
  for (const f of files.slice(0, 5)) {
    const k = KINDS[kindOf(f)];
    const t = h('span', 'sh-mini');
    t.dataset.tint = k.tint;
    t.append(fa(k.icon));
    if (f.hasThumb) {
      const img = h('img');
      img.alt = '';
      img.addEventListener('error', () => img.remove());
      img.src = `${base(place)}/library/${enc(f.id)}/thumb?${q(place)}`;
      t.append(img);
    }
    strip.append(t);
  }
  if (files.length > 5) strip.append(h('span', 'sh-more', `+${files.length - 5}`));
  const first = files[0];
  sum.append(strip, h('p', 'sh-line', files.length === 1 ? first.name : `${first.name} and ${plural(files.length - 1, 'other file')}`));
  return sum;
}
// "Ends": one choice of a few, as the segmented switch (a radio group, arrow keys move). `options` are days (null is Never); `initial` the one chosen first.
const dayWord = (d) => (d === null ? 'Never' : d === 1 ? '1 day' : `${d} days`);
function endChoice(options, initial, hint) {
  let now = initial;
  const field = h('div', 'sdk-field');
  field.append(h('span', 'sdk-label', 'Ends'));
  const sw = h('div', 'mf-switch');
  sw.setAttribute('role', 'radiogroup');
  sw.setAttribute('aria-label', 'Ends');
  const radios = options.map((d) => {
    const b = h('button', 'mf-switch-btn');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.append(h('span', '', dayWord(d)));
    b.addEventListener('click', () => choose(d, true));
    sw.append(b);
    return b;
  });
  function choose(d, focus) {
    now = d;
    radios.forEach((b, i) => { const on = options[i] === d; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); });
  }
  sw.addEventListener('keydown', (e) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    choose(options[(options.indexOf(now) + step + options.length) % options.length], true);
  });
  choose(initial, false);
  field.append(sw, h('span', 'sdk-hint', hint));
  return { field, value: () => now };
}
// The question before a link is turned off, one for every kind of link.
async function confirmTurnOff(doc, name) {
  const shown = name.length > 60 ? `${name.slice(0, 59)}…` : name;
  return confirmDialog({ title: `Turn off "${shown}"?`, message: 'The link stops working at once. People who have it will read "This link has ended."\n\nYou can make a new link any time.', action: 'Turn off', kind: 'destructive' }, doc);
}
async function copyText(doc, text, input) {
  try { await doc.defaultView.navigator.clipboard.writeText(text); return true; } catch { /* fall back to the old way */ }
  try { input.focus(); input.select(); return doc.execCommand('copy'); } catch { return false; }
}

// Copy link on a link already made, for both lists: a button for its maker (the server gives the address to nobody else), or, where the
// link was made before its address could be copied again, the line that says so. `url` is the route that answers { url }. What happened is
// said on the card (a toast would be behind this dialog): answers that line, for the end of the row, or null.
function copyLink(doc, s, me, url, row, cardBody) {
  if (s.by !== me) return null;
  if (!s.canCopy) { cardBody.append(h('p', 'sdk-card-sub', 'This link was made before links could be copied again. Make a new link to get one you can copy.')); return null; }
  const copy = btn('btn btn-small', { label: 'Copy link', icon: 'copy', aria: `Copy link to ${s.name}` });
  copy.type = 'button';
  const said = h('span', 'sdk-hint sh-said', '');
  said.setAttribute('role', 'status');
  copy.addEventListener('click', async () => {
    said.textContent = '';
    let address;
    try { address = new URL((await api('GET', url)).url, doc.defaultView.location.origin).href; } catch (err) { said.textContent = err.message; return; }
    if (await copyOrShow(address, doc)) said.textContent = 'Copied.';
  });
  row.append(copy);
  return said;
}

// "Link made": the address, with Copy, for every kind of link.
function madeView(doc, { dlg, form, finish, made, above = [], lead, facts = [], note = '' }) {
  const address = new URL(made.url, doc.defaultView.location.origin).href;
  form.replaceChildren();
  const title = h('h3', '', 'Link made');
  dlg.setAttribute('aria-labelledby', 'sh-made-title');
  title.id = 'sh-made-title';
  form.append(title, ...above);
  form.append(h('p', '', lead));
  const field = h('label', 'sdk-field');
  const input = h('input', 'sh-address');
  input.type = 'text'; input.readOnly = true; input.value = address; input.spellcheck = false;
  const hint = h('span', 'sdk-hint', '');
  hint.setAttribute('role', 'status');
  field.append(h('span', 'sdk-label', 'Address'), input, hint);
  form.append(field);
  const cluster = h('div', 'sdk-cluster');
  cluster.append(...facts);
  form.append(cluster);
  if (note) form.append(h('p', 'sdk-hint', note));
  const close = btn('btn', { label: 'Close' });
  close.addEventListener('click', finish);
  const copy = btn('btn btn-primary', { label: 'Copy address', icon: 'copy' });
  copy.addEventListener('click', async () => {
    const ok = await copyText(doc, address, input);
    hint.textContent = ok ? 'Copied. Paste it wherever you want to share it.' : 'Select the address and copy it.';
    if (!ok) input.select();
  });
  input.addEventListener('focus', () => input.select());
  form.append(actions(doc, close, copy));
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); finish(); });
  copy.focus();
}

// ---- the sheet to make a link ---------------------------------------------------------------------------------------------------------
export async function shareFiles({ doc = document, place, ids, onChange, returnFocus }) {
  let here;
  try { [here] = await Promise.all([loadPlace(place), styles(doc)]); } catch (err) { showNote(err.status === 403 ? 'You can\'t make share links here.' : err.message); return false; }
  const { cx } = here;
  if (!cx.permissions || !cx.permissions.share) { showNote('You can\'t make share links here.'); return false; }
  const wanted = new Set(ids);
  const files = here.files.filter((f) => wanted.has(f.id));
  if (!files.length) { showNote('Choose a file to share.'); return false; }
  const mayDownload = Boolean(cx.permissions.download);

  const { dlg, form } = makeDialog(doc, files.length === 1 ? 'Share a file' : `Share ${files.length} files`);
  form.append(filesStrip(place, files));
  if (restricted(files)) form.append(restrictLine(false));
  const nameField = h('label', 'sdk-field');
  const nameIn = h('input');
  nameIn.type = 'text'; nameIn.maxLength = 80; nameIn.autocomplete = 'off';
  nameIn.value = files.length === 1 ? files[0].name.replace(/\.[^.]+$/, '').slice(0, 80) : '';
  const nameHint = h('span', 'sdk-hint', 'Only you and the people with the link see it.');
  nameField.append(h('span', 'sdk-label', 'Name'), nameIn, nameHint);

  const end = endChoice(DAYS, 7, 'A link always ends. You can turn it off sooner.');
  const endField = end.field;

  const pwField = h('label', 'sdk-field');
  const pwLabel = h('span', 'sdk-label', 'Password ');
  pwLabel.append(h('span', 'sdk-optional', 'optional'));
  const pw = h('input');
  pw.type = 'password'; pw.autocomplete = 'new-password'; pw.maxLength = 200; pw.minLength = 8;
  pwField.append(pwLabel, pw, h('span', 'sdk-hint', 'At least 8 characters. People need it to open the link. Tell them another way.'));

  form.append(nameField, endField, pwField);
  let dlIn = null;
  if (mayDownload) {
    const row = h('label', 'sdk-choice-row');
    const text = h('span', 'sdk-choice-text');
    text.append(h('span', 'sdk-choice-label', 'Allow download'), h('span', 'sdk-choice-desc', 'People can download the files. Without download, people can still save what they see on screen, and a PDF can be downloaded.'));
    dlIn = h('input', 'sdk-switch');
    dlIn.type = 'checkbox';
    dlIn.setAttribute('role', 'switch');
    row.append(text, dlIn);
    form.append(row);
  } else {
    form.append(h('p', 'sdk-hint', 'People can look at the files but not download them. Your role can\'t allow downloads. They can still save what they see on screen, and a PDF can be downloaded.'));
  }
  const failure = h('p', 'sdk-form-error');
  failure.hidden = true;
  failure.setAttribute('role', 'alert');
  form.append(failure);

  const finish = () => { dlg.close(); };
  const bar = actionBar({
    label: 'Share', doc, saveLabel: 'Make link', submit: true, discardWords: 'Discard this link?',
    dirty: () => nameIn.value.trim().length > 0,
    onCancel: finish,
    onSave: async () => {
      const name = nameIn.value.trim();
      failure.hidden = true;
      if (!name) { nameIn.setAttribute('aria-invalid', 'true'); nameHint.className = 'sdk-error'; nameHint.textContent = 'Give the link a name.'; nameIn.focus(); return false; }
      try {
        const made = await api('POST', sharesUrl(place), { name, files: files.map((f) => f.id), days: end.value(), download: Boolean(dlIn && dlIn.checked), ...(pw.value ? { password: pw.value } : {}) });
        if (onChange) onChange();
        made_(made);
        return true;
      } catch (err) {
        failure.textContent = err.message;
        failure.hidden = false;
        return false;
      }
    },
  });
  form.append(bar.el);
  bar.bindEscape(dlg);
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); bar.requestCancel(); });
  for (const el of [nameIn, pw]) el.addEventListener('input', () => { bar.refresh(); if (el === nameIn && nameIn.hasAttribute('aria-invalid')) { nameIn.removeAttribute('aria-invalid'); nameHint.className = 'sdk-hint'; nameHint.textContent = 'Only you and the people with the link see it.'; } });
  form.addEventListener('submit', (e) => { e.preventDefault(); bar.save(); });

  function made_(made) {
    const s = made.share;
    madeView(doc, { dlg, form, finish, made, above: [filesStrip(place, files), ...(restricted(files) ? [restrictLine(true)] : [])], lead: 'Anyone with this address can open these files, without an account. Copy it now, or later from Share links.',
      facts: [tag('clock', `Ends ${longDay(s.ends)}`), tag(s.hasPassword ? 'key' : 'lock-open', s.hasPassword ? 'Password on' : 'No password'), tag(s.download ? 'download' : 'eye', s.download ? 'Download allowed' : 'View only')] });
  }

  openDialog(doc, dlg, { focus: nameIn, returnFocus });
  nameIn.select();
  return true;
}

// ---- the list of share links ----------------------------------------------------------------------------------------------------------
export async function shareLinks({ doc = document, place, onChange, returnFocus, onChoose }) {
  let here; let names;
  try { [here, names] = await Promise.all([loadPlace(place), peopleNames(), styles(doc)]); } catch (err) { showNote(err.status === 403 ? 'You can\'t make share links here.' : err.message); return false; }
  const { cx, name: moduleName } = here;
  if (!cx.permissions || !cx.permissions.share) { showNote('You can\'t make share links here.'); return false; }
  const me = (cx.user && cx.user.key) || '';
  const owner = Boolean(cx.user && (cx.user.role === 'owner' || cx.user.role === 'admin'));

  const { dlg, form } = makeDialog(doc, 'Share links', 'sh-list-sheet');
  const body = h('div', 'sh-list-body');
  form.append(body);
  const close = btn('btn', { label: 'Close' });
  close.type = 'button';
  close.addEventListener('click', () => dlg.close());
  const more = btn('btn btn-primary', { label: 'Choose files', icon: 'square-check' });
  more.type = 'button';
  more.hidden = !onChoose;
  more.addEventListener('click', () => { dlg.close(); if (onChoose) onChoose(); });
  form.append(actions(doc, close, more));
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); dlg.close(); });
  let shares = [];
  const byWord = (key) => (key === me ? 'You' : names.get(key) || 'someone who left');

  async function reload(keep) {
    try { shares = (await api('GET', sharesUrl(place))).shares || []; } catch (err) { body.replaceChildren(h('p', 'sdk-form-error', err.message)); return; }
    draw(keep);
  }
  function draw(keep) {
    body.replaceChildren();
    if (!shares.length) {
      const e = h('div', 'sdk-empty');
      e.append(fa('share-nodes'), h('p', 'sdk-empty-title', 'No share links yet.'), h('p', 'sdk-empty-text', `Choose files in the ${moduleName}, then press Share to make a link for people outside.`));
      body.append(e);
      return;
    }
    const ul = h('ul', 'sdk-card-list sh-links');
    ul.setAttribute('aria-label', 'Share links');
    const now = Date.now();
    for (const s of [...shares].sort((a, b) => (a.at < b.at ? 1 : -1))) {
      const over = !(Date.parse(s.ends) > now);
      const li = h('li', `sdk-card-banded sh-link${over ? ' is-ended' : ''}`);
      li.dataset.id = s.id;
      const head = h('header', 'sdk-card-head');
      const main = h('div', 'sdk-card-main');
      const ic = h('span', 'sdk-card-icon');
      if (!over) ic.dataset.tint = 'blue';
      ic.append(fa(over ? 'link-slash' : 'link'));
      main.append(ic, h('h4', 'sdk-card-title', s.name), h('span', 'sdk-card-sub sdk-tint-text', over ? 'Ended' : 'Active'));
      head.append(main);
      const cardBody = h('div', 'sdk-card-body sh-link-body');
      const tags = h('div', 'sdk-cluster');
      tags.append(tag('file', plural(s.files.length, 'file')), tag('clock', over ? `Ended ${shortDay(s.ends)}` : `Ends ${longDay(s.ends)}`), tag(s.hasPassword ? 'key' : 'lock-open', s.hasPassword ? 'Password' : 'No password'), tag(s.download ? 'download' : 'eye', s.download ? 'Download allowed' : 'View only'), tag('eye', s.opened === 1 ? 'Opened 1 time' : `Opened ${s.opened} times`));
      cardBody.append(tags, h('p', 'sdk-card-sub', `Made by ${byWord(s.by)}, ${shortDay(s.at)}`));
      if (!over) {
        const row = h('div', 'sh-link-actions');
        const said = copyLink(doc, s, me, sharesUrl(place, `/${enc(s.id)}/address`), row, cardBody);
        if (s.by === me || owner) {
          const edit = btn('btn btn-small', { label: 'Edit', icon: 'pen-to-square', aria: `Edit ${s.name}` });
          edit.type = 'button';
          edit.addEventListener('click', () => editLink(s, edit));
          row.append(edit);
        }
        if (s.canTurnOff) {
          const off = btn('btn btn-small', { label: 'Turn off', icon: 'link-slash', aria: `Turn off ${s.name}` });
          off.type = 'button';
          off.addEventListener('click', () => turnOff(s, off));
          row.append(off);
        }
        if (said) row.append(said);
        if (row.childElementCount) cardBody.append(row);
      }
      li.append(head, cardBody);
      ul.append(li);
    }
    body.append(ul);
    if (keep) { const to = body.querySelector(`[data-id="${keep}"] button`); if (to) to.focus({ preventScroll: true }); }
  }

  async function turnOff(s, from) {
    const ok = await confirmTurnOff(doc, s.name);
    if (!ok) { if (from.isConnected) from.focus({ preventScroll: true }); return; }
    try {
      await api('DELETE', sharesUrl(place, `/${enc(s.id)}`));
    } catch (err) {
      if (err.status !== 404) { showNote(err.message); return; }
    }
    showNote('Link turned off', s.name);
    if (onChange) onChange();
    await reload();
    const first = body.querySelector('button'); if (first) first.focus({ preventScroll: true }); else close.focus({ preventScroll: true });
  }

  function editLink(s, from) {
    const { dlg: ed, form: ef } = makeDialog(doc, 'Edit the link', 'sh-edit-sheet');
    const nameIn = h('input');
    nameIn.type = 'text'; nameIn.maxLength = 80; nameIn.autocomplete = 'off'; nameIn.value = s.name;
    const nameField = h('label', 'sdk-field');
    nameField.append(h('span', 'sdk-label', 'Name'), nameIn);
    ef.append(nameField);
    const chosen = new Set(s.files);
    const inLibrary = new Set(here.files.map((f) => f.id));
    const rows = [...here.files.map((f) => ({ id: f.id, f })), ...s.files.filter((id) => !inLibrary.has(id)).map((id) => ({ id, f: null }))];
    const fieldset = h('div', 'sdk-field');
    fieldset.append(h('span', 'sdk-label', 'Files'));
    const ul = h('ul', 'sdk-card-list sh-pick');
    ul.setAttribute('aria-label', 'Files in the link');
    for (const { id, f } of rows) {
      const li = h('li', 'sdk-row');
      const lab = h('label', 'sdk-row-tick');
      const cb = h('input');
      cb.type = 'checkbox'; cb.checked = chosen.has(id);
      cb.setAttribute('aria-label', f ? f.name : 'File removed');
      cb.addEventListener('change', () => { if (cb.checked) chosen.add(id); else chosen.delete(id); bar.refresh(); });
      lab.append(cb);
      const mainSpan = h('span', 'sdk-row-main');
      mainSpan.append(h('span', 'sdk-row-title', f ? f.name : 'File removed'), h('span', 'sdk-row-sub', f ? `${KINDS[kindOf(f)].word} · ${size(f.size)}` : 'It is no longer in the ' + moduleName));
      li.append(lab, mainSpan);
      ul.append(li);
    }
    fieldset.append(ul);
    ef.append(fieldset);
    const failure = h('p', 'sdk-form-error');
    failure.hidden = true;
    failure.setAttribute('role', 'alert');
    ef.append(failure);
    const same = () => nameIn.value.trim() === s.name && chosen.size === s.files.length && s.files.every((id) => chosen.has(id));
    const bar = actionBar({
      label: 'Edit the link', doc, saveLabel: 'Save', submit: true,
      dirty: () => !same(),
      onCancel: () => ed.close(),
      onSave: async () => {
        failure.hidden = true;
        const name = nameIn.value.trim();
        if (!name) { failure.textContent = 'Give the link a name.'; failure.hidden = false; nameIn.focus(); return false; }
        if (!chosen.size) { failure.textContent = 'Keep at least one file. To stop the link, turn it off.'; failure.hidden = false; return false; }
        try {
          await api('PATCH', sharesUrl(place, `/${enc(s.id)}`), { name, files: rows.map((r) => r.id).filter((id) => chosen.has(id)) });
        } catch (err) { failure.textContent = err.message; failure.hidden = false; return false; }
        if (onChange) onChange();
        ed.close();
        showNote('Link changed', name);
        await reload(s.id);
        return true;
      },
    });
    ef.append(bar.el);
    bar.bindEscape(ed);
    ed.addEventListener('cancel', (e) => { e.preventDefault(); bar.requestCancel(); });
    nameIn.addEventListener('input', () => bar.refresh());
    ef.addEventListener('submit', (e) => { e.preventDefault(); bar.save(); });
    openDialog(doc, ed, { focus: nameIn, returnFocus: () => (from.isConnected ? from : null) });
  }

  draw();
  openDialog(doc, dlg, { focus: close, returnFocus });
  await reload();
  return true;
}

// ---- a page of a module, shared by a link (host.share.page; documentation/plans/plan-share-link.md) ----------------------------------------------
const pageUrl = (p, path = '', about = null) => `${base(p)}/shared-pages${path}?${q(p)}${about ? `&about=${enc(about)}` : ''}`;
// Whether a row may be left out: not when it, or its section, is required (the server refuses that leftOut too).
const mustShow = (s, r) => Boolean((s && s.required === true) || (r && r.required === true));
const listOf = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);
const PAGE_DAYS = [null, 7, 30, 90];
const mayNot = (err) => (err.status === 403 || err.status === 404 ? 'You can\'t share this page here.' : err.message);

// The sheet: what is included (a switch for each kind of detail, a Leave out for each object), the preview of exactly what leaves the server, then
// the name, the end, an optional password and Make link. With `link` it updates that link's copy instead (the address stays the same).
export async function sharePage({ doc = document, place, spec, link = null, onChange, onDone, returnFocus }) {
  let links;
  const about = spec.about || null;
  try { const [got] = await Promise.all([api('GET', pageUrl(place, '', about)), styles(doc)]); links = got.links || []; } catch (err) { showNote(mayNot(err)); return false; }
  const kinds = spec.list || [];
  const words = spec.words || { section: 'section', row: 'thing' };
  const included = new Set(link ? (link.included || []).filter((id) => kinds.some((k) => k.id === id)) : kinds.filter((k) => k.on).map((k) => k.id));
  const leftOut = new Set();
  const seen = new Map(); // a row's id -> its title, for the list of what was left out
  let current = null;
  let ticket = 0;

  const { dlg, form } = makeDialog(doc, link ? 'Update the shared copy' : 'Share a copy', 'sh-page-sheet');
  const cols = h('div', 'sh-cols');
  const side = h('div', 'sh-side');
  const view = h('div', 'sh-view');
  cols.append(side, view);
  form.append(cols);

  side.append(h('p', 'sh-intro', link ? `Update "${link.name}" to the page as it is now. The address stays the same, and people who have it see the new copy.` : 'Anyone with the link can read a copy of this page, with no account. Only what is switched on goes out.'));
  let linksButton = null;
  if (!link && links.length) {
    linksButton = btn('btn btn-small', { label: `Links already made (${links.length})`, icon: 'link' });
    linksButton.addEventListener('click', () => pageLinks({ doc, place, spec, onChange, returnFocus: () => linksButton }));
    side.append(linksButton);
  }
  const kindsBox = h('div', 'sh-kinds');
  if (kinds.length) {
    kindsBox.setAttribute('role', 'group');
    kindsBox.setAttribute('aria-label', 'What is included');
    kindsBox.innerHTML = switchListHtml(kinds.map((k) => ({ id: k.id, icon: k.icon, name: k.label, note: k.note, on: included.has(k.id) })), 'kind'); // every word escaped by switchRowHtml
    wireSwitchList(kindsBox);
    kindsBox.addEventListener('change', (e) => {
      const box = e.target.closest && e.target.closest('input[data-kind]');
      if (!box) return;
      if (box.checked) included.add(box.dataset.kind); else included.delete(box.dataset.kind);
      refresh();
    });
    const wrap = h('div', 'sdk-field');
    wrap.append(h('span', 'sdk-label', 'What is included'), kindsBox);
    side.append(wrap);
  }

  const nameField = h('label', 'sdk-field');
  const nameIn = h('input');
  nameIn.type = 'text'; nameIn.maxLength = 80; nameIn.autocomplete = 'off';
  nameIn.value = link ? link.name : '';
  const nameHint = h('span', 'sdk-hint', 'Only you and the people with the link see it.');
  nameField.append(h('span', 'sdk-label', 'Name'), nameIn, nameHint);
  side.append(nameField);
  let end = null; let pw = null;
  if (!link) {
    end = endChoice(PAGE_DAYS, 30, 'You can turn the link off at any time.');
    const pwField = h('label', 'sdk-field');
    const pwLabel = h('span', 'sdk-label', 'Password ');
    pwLabel.append(h('span', 'sdk-optional', 'optional'));
    pw = h('input');
    pw.type = 'password'; pw.autocomplete = 'new-password'; pw.maxLength = 200; pw.minLength = 8;
    pwField.append(pwLabel, pw, h('span', 'sdk-hint', 'At least 8 characters. People need it to open the link. Tell them another way.'));
    side.append(end.field, pwField);
  }

  // The preview: the page as a reader will see it, from the same document and the same drawing piece, with the sentence that says what it is.
  const summary = h('p', 'sh-summary');
  summary.setAttribute('role', 'status');
  const docBox = h('div', 'sh-doc');
  docBox.setAttribute('aria-label', 'Preview');
  docBox.setAttribute('role', 'region');
  const outBox = h('div', 'sh-leftout');
  view.append(summary, docBox, outBox);

  const failure = h('p', 'sdk-form-error');
  failure.hidden = true;
  failure.setAttribute('role', 'alert');
  form.append(failure);

  function say_() {
    const sections = current.sections.length;
    const rows = current.sections.reduce((n, s) => n + s.rows.length, 0);
    const off = kinds.filter((k) => !included.has(k.id)).map((k) => k.label.toLowerCase());
    if (leftOut.size) off.push(plural(leftOut.size, words.row));
    summary.textContent = `Anyone with the link can read this. It shows ${plural(sections, words.section)} and ${plural(rows, words.row)}. ${off.length ? `It leaves out ${listOf(off)}.` : 'It leaves nothing out.'}`;
  }
  function drawOut() {
    outBox.replaceChildren();
    if (!leftOut.size) return;
    outBox.append(h('span', 'sdk-label', `Left out (${leftOut.size})`));
    const ul = h('ul', 'sh-leftlist');
    for (const id of leftOut) {
      const li = h('li', 'sh-leftrow');
      li.dataset.id = id;
      const name = (seen.get(id) || {}).title || 'Something that is no longer there';
      const back = btn('btn btn-small', { label: 'Put back', icon: 'rotate-left', aria: `Put back ${name}` });
      back.addEventListener('click', () => { leftOut.delete(id); refresh(`row:${id}`); });
      li.append(h('span', 'sh-leftname', name), back);
      ul.append(li);
    }
    outBox.append(ul);
  }
  async function refresh(focus) {
    const mine = ++ticket;
    let raw;
    try {
      raw = await spec.build({ included: [...included], leftOut: [...leftOut] });
      if (!raw || typeof raw !== 'object' || !Array.isArray(raw.sections)) throw new Error('The page could not be built.');
    } catch (err) {
      if (mine !== ticket) return;
      current = null;
      docBox.replaceChildren(h('p', 'sdk-form-error', err.message || 'The page could not be built.'));
      summary.textContent = '';
      return;
    }
    if (mine !== ticket) return;
    for (const s of raw.sections) {
      for (const r of (s && s.rows) || []) {
        if (!r || typeof r.id !== 'string') continue;
        seen.set(r.id, { title: rowLabel(r) });
        if (mustShow(s, r)) leftOut.delete(r.id); // a part that is always shown can't stay left out, whatever the sheet held before
      }
    }
    current = keep(raw, [...included], [...leftOut]);
    docBox.replaceChildren(drawDocument(current, {
      level: 4,
      row: (li, r, body, s) => {
        li.dataset.id = r.id;
        if (mustShow(s, r)) {
          const always = h('span', 'sh-always');
          always.append(fa('lock'), 'Always shown');
          body.append(always);
          return;
        }
        const leave = btn('btn btn-small btn-quiet sh-leave', { label: 'Leave out', icon: 'eye-slash', aria: `Leave out ${rowLabel(r)}` });
        leave.addEventListener('click', () => { leftOut.add(r.id); refresh(`out:${r.id}`); });
        body.append(leave);
      },
    }));
    say_();
    drawOut();
    if (!link && !nameIn.value) nameIn.value = String(raw.title || '').slice(0, 80);
    if (bar) bar.refresh();
    if (focus) {
      const [kind, id] = [focus.slice(0, focus.indexOf(':')), focus.slice(focus.indexOf(':') + 1)];
      const to = kind === 'row' ? [...docBox.querySelectorAll('li')].find((li) => li.dataset.id === id) : outBox.querySelector('.sh-leftrow button');
      const target = kind === 'row' ? to && to.querySelector('.sh-leave') : (to || docBox.querySelector('.sh-leave'));
      if (target) target.focus({ preventScroll: true });
    }
  }

  const finish = () => { dlg.close(); };
  let bar = null;
  bar = actionBar({
    label: link ? 'Update' : 'Share', doc, saveLabel: link ? 'Update the shared copy' : 'Make link', submit: true, discardWords: link ? 'Discard this update?' : 'Discard this link?',
    dirty: () => (link ? true : nameIn.value.trim().length > 0),
    onCancel: finish,
    onSave: async () => {
      failure.hidden = true;
      const name = nameIn.value.trim();
      if (!name) { nameIn.setAttribute('aria-invalid', 'true'); nameHint.className = 'sdk-error'; nameHint.textContent = 'Give the link a name.'; nameIn.focus(); return false; }
      if (!current) { failure.textContent = 'The page is not ready yet. Wait a moment, then try again.'; failure.hidden = false; return false; }
      const body = { included: [...included], leftOut: [...leftOut], document: current, ...(about ? { about } : {}) };
      try {
        if (link) {
          await api('PUT', pageUrl(place, `/${enc(link.id)}`), { ...body, name });
          if (onChange) onChange();
          if (onDone) onDone();
          dlg.close();
          showNote('Shared copy updated', name);
          return true;
        }
        const made = await api('POST', pageUrl(place), { ...body, name, days: end.value(), ...(pw.value ? { password: pw.value } : {}) });
        if (onChange) onChange();
        const l = made.link;
        madeView(doc, { dlg, form, finish, made, lead: 'Anyone with this address can read this copy, without an account. Copy it now, or later from Links already made.',
          facts: [tag('clock', l.ends ? `Ends ${longDay(l.ends)}` : 'Never ends'), tag(l.hasPassword ? 'key' : 'lock-open', l.hasPassword ? 'Password on' : 'No password'), tag('camera', 'A copy as of today')],
          note: 'This is a copy as of today. Changes to the page do not appear until you update the shared copy.' });
        return true;
      } catch (err) {
        failure.textContent = err.message;
        failure.hidden = false;
        return false;
      }
    },
  });
  form.append(bar.el);
  bar.bindEscape(dlg);
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); bar.requestCancel(); });
  for (const el of [nameIn, pw].filter(Boolean)) el.addEventListener('input', () => { bar.refresh(); if (el === nameIn && nameIn.hasAttribute('aria-invalid')) { nameIn.removeAttribute('aria-invalid'); nameHint.className = 'sdk-hint'; nameHint.textContent = 'Only you and the people with the link see it.'; } });
  form.addEventListener('submit', (e) => { e.preventDefault(); bar.save(); });

  summary.textContent = 'Getting the page ready…';
  openDialog(doc, dlg, { focus: kindsBox.querySelector('input') || nameIn, returnFocus });
  await refresh();
  return true;
}

// The list of a module's page links: when each ends, what it shares and leaves out, how often it was opened; Copy link and Update the shared copy (its maker) and Turn off.
export async function pageLinks({ doc = document, place, spec = null, onChange, returnFocus }) {
  let cx; let names; let got;
  const about = (spec && spec.about) || null;
  try { [cx, names, got] = await Promise.all([api('GET', `${base(place)}/context?scope=space&space=${enc(place.space)}`), peopleNames(), api('GET', pageUrl(place, '', about)), styles(doc)]); } catch (err) { showNote(mayNot(err)); return false; }
  const me = (cx.user && cx.user.key) || '';
  const labels = new Map(((spec && spec.list) || []).map((k) => [k.id, k.label.toLowerCase()]));
  let shares = got.links || [];
  const { dlg, form } = makeDialog(doc, 'Links made', 'sh-list-sheet');
  const body = h('div', 'sh-list-body');
  form.append(body);
  const close = btn('btn', { label: 'Close' });
  close.type = 'button';
  close.addEventListener('click', () => dlg.close());
  const more = btn('btn btn-primary', { label: 'Make a link', icon: 'link' });
  more.type = 'button';
  more.hidden = !spec;
  more.addEventListener('click', () => { dlg.close(); sharePage({ doc, place, spec, onChange, returnFocus }); });
  form.append(actions(doc, close, more));
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); dlg.close(); });
  const byWord = (key) => (key === me ? 'You' : names.get(key) || 'someone who left');

  async function reload(keep_) {
    try { shares = (await api('GET', pageUrl(place, '', about))).links || []; } catch (err) { body.replaceChildren(h('p', 'sdk-form-error', err.message)); return; }
    draw(keep_);
  }
  function draw(keepId) {
    body.replaceChildren();
    if (!shares.length) {
      const e = h('div', 'sdk-empty');
      e.append(fa('share-nodes'), h('p', 'sdk-empty-title', 'No links yet.'), h('p', 'sdk-empty-text', 'Press Share, then Make link, to send a copy of this page to people outside.'));
      body.append(e);
      return;
    }
    const ul = h('ul', 'sdk-card-list sh-links');
    ul.setAttribute('aria-label', 'Links made');
    for (const s of [...shares].sort((a, b) => (a.at < b.at ? 1 : -1))) {
      const li = h('li', 'sdk-card-banded sh-link');
      li.dataset.id = s.id;
      const head = h('header', 'sdk-card-head');
      const main = h('div', 'sdk-card-main');
      const ic = h('span', 'sdk-card-icon');
      ic.dataset.tint = 'blue';
      ic.append(fa('link'));
      main.append(ic, h('h4', 'sdk-card-title', s.name), h('span', 'sdk-card-sub sdk-tint-text', 'Active'));
      head.append(main);
      const cardBody = h('div', 'sdk-card-body sh-link-body');
      const tags = h('div', 'sdk-cluster');
      tags.append(tag('clock', s.ends ? `Ends ${longDay(s.ends)}` : 'Never ends'), tag(s.hasPassword ? 'key' : 'lock-open', s.hasPassword ? 'Password' : 'No password'), tag('eye', s.opened === 1 ? 'Opened 1 time' : `Opened ${s.opened} times`));
      cardBody.append(tags, h('p', 'sdk-card-sub', `Made by ${byWord(s.by)}, ${shortDay(s.at)}. A copy as of ${shortDay(s.updated || s.at)}.`));
      if (spec) {
        const on = (s.included || []).map((id) => labels.get(id) || id);
        const off = [...labels].filter(([id]) => !(s.included || []).includes(id)).map(([, l]) => l);
        if (s.leftOutCount) off.push(plural(s.leftOutCount, (spec.words && spec.words.row) || 'thing'));
        cardBody.append(h('p', 'sdk-card-sub', `Shares ${on.length ? listOf(on) : 'the basics only'}. ${off.length ? `Leaves out ${listOf(off)}.` : 'Leaves nothing out.'}`));
      }
      const row = h('div', 'sh-link-actions');
      const said = copyLink(doc, s, me, pageUrl(place, `/${enc(s.id)}/address`), row, cardBody);
      if (spec && s.by === me) {
        const upd = btn('btn btn-small', { label: 'Update the shared copy', icon: 'rotate', aria: `Update the shared copy of ${s.name}` });
        upd.addEventListener('click', () => sharePage({ doc, place, spec, link: s, onChange, onDone: () => reload(s.id), returnFocus: () => (upd.isConnected ? upd : null) }));
        row.append(upd);
      }
      if (s.canTurnOff) {
        const off = btn('btn btn-small', { label: 'Turn off', icon: 'link-slash', aria: `Turn off ${s.name}` });
        off.addEventListener('click', () => turnOff(s, off));
        row.append(off);
      }
      if (said) row.append(said);
      if (row.childElementCount) cardBody.append(row);
      li.append(head, cardBody);
      ul.append(li);
    }
    body.append(ul);
    if (keepId) { const to = body.querySelector(`[data-id="${keepId}"] button`); if (to) to.focus({ preventScroll: true }); }
  }
  async function turnOff(s, from) {
    if (!(await confirmTurnOff(doc, s.name))) { if (from.isConnected) from.focus({ preventScroll: true }); return; }
    try { await api('DELETE', pageUrl(place, `/${enc(s.id)}`)); } catch (err) { if (err.status !== 404) { showNote(err.message); return; } }
    showNote('Link turned off', s.name);
    if (onChange) onChange();
    await reload();
    const first = body.querySelector('button'); if (first) first.focus({ preventScroll: true }); else close.focus({ preventScroll: true });
  }
  draw();
  openDialog(doc, dlg, { focus: close, returnFocus });
  return true;
}
