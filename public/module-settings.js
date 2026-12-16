// The forms for the settings modules declare (module.json `settings`): one card per module that has settings of
// a scope, one control per setting, a Save on each card. Used in Manage's module places and on a module's own page (the
// environment's) and on Profile (a person's own); and,
// without the cards' Saves (`draft: true`), in the Set up panel's module places (one module each), whose own Save sends them. The
// server decides who may change what; this only draws what it is given.
import { api, escapeHtml, word, accessKeyHeaders, hasOwnerRights } from '/brand.js';
import { goToIssueService } from '/issue-service.js';
import { confirmDialog } from '/confirm.js';
import { copyOrShow } from '/prompt.js';
import { colourFields } from '/colour-field.js';
import { listControl, readList, wireList, listWords } from '/list-rows.js';
import { moreHtml, instantNoteHtml } from '/settings-place.js';

// A setting's help (the settings place, plan-settings-cleanup.md, decision 6): one sentence of at most 60 characters is a
// helper line (.sdk-hint); longer help goes behind More (.sdk-more), so a module whose words are long still draws tidily until
// its agent shortens them (tools/check-forms.mjs lists those modules). Every form is drawn on a settings place or the section
// skeleton now (Set up, Manage, the module's page, Profile), so this is the one way help is drawn.
export const HELP_MAX = 60;
export const shortHelp = (text) => String(text).length <= HELP_MAX && (String(text).match(/[.!?](?=\s|$)/g) || []).length <= 1;
function helpHtml(text) {
  if (!text) return '';
  return shortHelp(text) ? `<span class="sdk-hint">${escapeHtml(text)}</span>` : moreHtml(`<p>${escapeHtml(text)}</p>`);
}

// A secret setting (a key): a write-only box. It is always empty when drawn; the server never sends the value, only whether one
// is set. "Replace" opens the box, "Clear" takes the key away now. Only an owner is ever given this form (the settings route is
// the owner's), so nobody else sees the control.
function secretControl(def, id) {
  const set = Boolean(def.value && def.value.set);
  const state = set ? 'Set' : def.value && def.value.unreadable ? 'Not set: the saved key cannot be read, enter it again' : 'Not set';
  return `<div class="secret-setting" data-key="${escapeHtml(def.key)}" data-secret-setting>
    <div class="sdk-label" id="${id}-label">${escapeHtml(def.label)} <span class="sdk-status" data-secret-state role="status">${escapeHtml(state)}</span></div>
    <div class="row"><input id="${id}" type="password" data-secret-input autocomplete="new-password" autocapitalize="off" spellcheck="false" value="" maxlength="${Number(def.maxLength) || 200}" aria-labelledby="${id}-label" ${set ? 'hidden' : ''}>
    <button type="button" class="btn btn-small" data-secret-replace ${set ? '' : 'hidden'}>Replace</button>
    <button type="button" class="btn btn-small btn-danger" data-secret-clear ${set ? '' : 'hidden'}>Clear</button></div>
  </div>`;
}
function showSecretState(box, value) {
  const set = Boolean(value && value.set);
  const input = box.querySelector('[data-secret-input]');
  input.value = '';
  input.hidden = set;
  box.querySelector('[data-secret-replace]').hidden = !set;
  box.querySelector('[data-secret-clear]').hidden = !set;
  box.querySelector('[data-secret-state]').textContent = set ? 'Set' : value && value.unreadable ? 'Not set: the saved key cannot be read, enter it again' : 'Not set';
}

function control(def, draft = false) {
  if (def.type === 'list') return listControl(def);
  if (def.type === 'secret') return secretControl(def, `ms-${def.key}`);
  const id = `ms-${def.key}`;
  if (def.type === 'boolean') return `<label class="sdk-choice-row"><input type="checkbox" data-key="${escapeHtml(def.key)}" ${def.value ? 'checked' : ''}><span class="sdk-choice-text">${escapeHtml(def.label)}</span></label>`;
  // A note has no control and no value: a label (its help under it), for a module to say where something is set up.
  if (def.type === 'note') return `<span class="sdk-label">${escapeHtml(def.label)}</span>`; // its help follows, as every setting's does
  const head = `<label class="sdk-field"><span class="sdk-label">${escapeHtml(def.label)}</span>`;
  if (def.type === 'choice') return `${head}<select data-key="${escapeHtml(def.key)}">${def.options.map((o) => `<option value="${escapeHtml(o.value)}" ${o.value === def.value ? 'selected' : ''}>${escapeHtml(o.label)}</option>`).join('')}</select></label>${def.options.some((o) => o.help) ? '<div class="option-help" data-option-help></div>' : ''}`;
  // A setting the host keeps for every environment (a shared folder, or the address regions are cut from): shown, never set here.
  if (def.shared === true) { // true only when the host really keeps it: the listing also carries the manifest's own "host" flag on a single install
    const files = def.type === 'files' ? (def.available || []) : [];
    const list = files.length ? `<ul class="shared-files">${files.map((n) => `<li>${escapeHtml(n)}</li>`).join('')}</ul>` : def.type === 'files' ? '<p class="sdk-card-sub">The host has no files here yet.</p>' : '';
    return `<div data-shared><div class="sdk-label">${escapeHtml(def.label)} <span class="sdk-status">Provided by the host</span></div>${list}${def.type !== 'files' && def.value ? `<p class="sdk-card-sub">${escapeHtml(String(def.value))}</p>` : ''}</div>`;
  }
  if (def.type === 'files') {
    const chosen = new Set(Array.isArray(def.value) ? def.value : def.value ? [def.value] : []);
    const size = (n) => { const b = (def.sizes || {})[n]; return b === undefined ? '' : b > 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`; };
    // How detailed a map file is (street-level or not), read from its own PMTiles header -- blank for anything else.
    const zoom = (n) => { const z = (def.zooms || {})[n]; return z ? (z.minZoom === z.maxZoom ? `${z.maxZoom}` : `${z.minZoom}–${z.maxZoom}`) : ''; };
    const hasZooms = Object.keys(def.zooms || {}).length > 0;
    // What a PMTiles file holds, read from its own header: "Picture" (picture tiles) or "Map data"; blank when it says nothing.
    const kind = (n) => KIND_WORDS[(def.kinds || {})[n]] || '';
    const hasKinds = Object.keys(def.kinds || {}).length > 0;
    const rows = (def.available || []).map((n) => `<tr><td class="sdk-table-check"><input type="checkbox" value="${escapeHtml(n)}" ${chosen.has(n) ? 'checked' : ''} aria-label="Use ${escapeHtml(n)}"></td><th scope="row">${escapeHtml(n)}</th>${hasKinds ? `<td class="sdk-table-dim">${kind(n)}</td>` : ''}${hasZooms ? `<td class="sdk-table-dim">${zoom(n)}</td>` : ''}<td class="num sdk-table-dim">${size(n)}</td><td><button type="button" class="btn btn-small btn-danger" data-delete-file="${escapeHtml(n)}" data-tip="Delete ${escapeHtml(n)}" aria-label="Delete ${escapeHtml(n)}"><i class="fa-solid fa-trash" aria-hidden="true"></i></button></td></tr>`).join('');
    return `<div data-key="${escapeHtml(def.key)}" data-files data-folder="${escapeHtml(folderName(def))}"><div class="sdk-label">${escapeHtml(def.label)}</div>${rows ? `<div class="sdk-table-wrap"><table class="sdk-table" aria-label="${escapeHtml(def.label)}"><thead><tr><th scope="col" class="sdk-table-check">Use</th><th scope="col">File</th>${hasKinds ? '<th scope="col">Type</th>' : ''}${hasZooms ? '<th scope="col">Zoom</th>' : ''}<th scope="col" class="num">Size</th><th scope="col"><span class="visually-hidden">Delete</span></th></tr></thead><tbody>${rows}</tbody></table></div>` : ''}${(def.available || []).length && !(def.skipped || []).length ? '' : `<p class="sdk-card-sub">${escapeHtml(fileHint(def))}</p>`}</div>`;
  }
  if (def.type === 'file') return `${head}<select data-key="${escapeHtml(def.key)}"><option value="">None</option>${(def.available || []).map((n) => `<option value="${escapeHtml(n)}" ${n === def.value ? 'selected' : ''}>${escapeHtml(n)}</option>`).join('')}</select></label>${(def.available || []).length && !(def.skipped || []).length ? '' : `<p class="sdk-card-sub">${escapeHtml(fileHint(def))}</p>`}${def.upload && !draft ? uploadRow(def) : ''}`;
  if (def.type === 'url') return `${head}<input id="${id}" type="url" data-key="${escapeHtml(def.key)}" value="${escapeHtml(def.value)}" maxlength="500" placeholder="https://"></label>`;
  if (def.type === 'number') return `${head}<input id="${id}" type="number" data-key="${escapeHtml(def.key)}" value="${escapeHtml(def.value)}" ${def.min !== undefined ? `min="${def.min}"` : ''} ${def.max !== undefined ? `max="${def.max}"` : ''} step="any"></label>`;
  if (def.type === 'color') return `${head}<input id="${id}" type="text" data-colour-field data-key="${escapeHtml(def.key)}" value="${escapeHtml(/^#[0-9a-f]{6}$/i.test(def.value) ? def.value : '#000000')}"></label>`;
  // A repository the space follows (`follows: "issues"`): one block, drawn by wireFollows once the card is drawn (plan-github-app.md,
  // section 14). It shows one thing to do at a time and has no part in Save: the server's record is the truth. With no space yet the
  // block is left out.
  if (def.follows === 'issues') return `<div class="follows-pull" data-follows="${escapeHtml(def.key)}" data-follows-maxlength="${Number(def.maxLength) || 200}"><span class="sdk-label">${escapeHtml(def.label)}</span>${instantNoteHtml()}<div data-follows-body><p class="sdk-card-sub" role="status">Looking...</p></div></div>`;
  return `${head}<input id="${id}" type="text" data-key="${escapeHtml(def.key)}" value="${escapeHtml(def.value)}" maxlength="${def.maxLength || 100}"></label>`;
}

// Where GitHub sent the person back to (space.js reads `?space=&link=&done=` from the address, takes it off the address and hands it
// here). In memory only: `done` is the one thing that proves this browser is the one that pressed Connect, so it is never written to
// storage, a cookie or a log. wireFollows takes it once, for its own space.
let linkReturn = null;
// GitHub's own address (https), or this machine's own where a check stands in for GitHub: nothing else is followed or shown as a link.
const githubAddress = (u) => typeof u === 'string' && (/^https:\/\//.test(u) || /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(u));
export function holdLinkReturn(back) {
  const text = (v) => (typeof v === 'string' && /^[A-Za-z0-9_.~-]{1,200}$/.test(v) ? v : '');
  linkReturn = back && text(back.space) && text(back.link) && text(back.done) ? { space: back.space, link: back.link, done: back.done } : null;
  return Boolean(linkReturn);
}

// The block under "Follows GitHub" (see control; plan-github-app.md, section 14). It reads the space's pull (GET /api/spaces/:id/issues-pull)
// and shows one thing to do at a time:
//   not following   Connect to GitHub (goes to GitHub, back to Set up), and, quieter, a public repository read only;
//   back from GitHub   the repositories the person can reach, each with Use this repository; how to install the app on one that is not there;
//   following   how it stands, Stop following, and the switch for changes going to GitHub (only where the person could write).
// Every button acts at once; none waits for Save (the block says so under its name: instantNoteHtml). A refusal is the server's own sentence in the line. Only an owner (and the admin) is
// given buttons: the server refuses anyone else, and this says so instead of offering them.
function wireFollows(box, space) {
  const body = box.querySelector('[data-follows-body]');
  const route = `/api/spaces/${encodeURIComponent(space)}/issues-pull`;
  const linkRoute = `/api/spaces/${encodeURIComponent(space)}/issues-link`;
  const at = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); };
  const MAX = Number(box.dataset.followsMaxlength) || 200;
  let may = false;
  let noApp = ''; // the server's sentence when it has no working app (it answers this only when Connect is pressed; the pull's answer names the app only while following)
  let back = linkReturn && linkReturn.space === space ? linkReturn : null; // the return from GitHub, until it is used or fails
  if (back) linkReturn = null;
  let last = null;
  const q = (sel) => body.querySelector(sel);
  const say = (text, error = false) => { const line = q('[data-follows-line]'); if (line) { line.textContent = text; line.classList.toggle('error', error); } };
  const focusLine = () => { const line = q('[data-follows-line]'); if (line) { line.tabIndex = -1; line.focus({ preventScroll: false }); } };
  const publicBox = (open) => `<details class="sdk-more" data-follows-public${open ? ' open' : ''}><summary>Follow a public repository (read only)</summary><div class="sdk-more-body"><div class="follows-public-row"><input type="text" data-follows-input maxlength="${MAX}" autocapitalize="off" spellcheck="false" placeholder="owner/name or the repository's address" aria-label="A public repository, as owner/name or its address"><button type="button" class="btn btn-small" data-follows-public-go>Follow read only</button></div></div></details>`;
  const only = `<p class="sdk-card-sub" data-follows-line role="status" aria-live="polite">Only ${escapeHtml(word('owner', { many: true }))} can change this.</p>`;

  // The server says up front whether its GitHub app can be used (the pull's `appState`), so Connect is not offered where it cannot work.
  // 'unchecked' and 'working' still offer it; an unchecked app can still refuse the first press (409, kept below).
  const APP_OFF = 'This server has no GitHub app.';
  const APP_BROKEN = 'The GitHub app on this server is not working. The administrator checks its settings.';
  const appLine = (v) => (v && v.appState === 'off' ? APP_OFF : v && v.appState === 'broken' ? APP_BROKEN : '');
  const draw = (v, { focus = false } = {}) => {
    last = v;
    if (appLine(v)) noApp = appLine(v);
    if (v && v.on) drawFollowing(v);
    else if (back && !back.failed) drawLooking();
    else drawIdle();
    if (focus) focusLine();
  };

  function drawIdle(message = '', error = false) {
    const text = noApp
      ? `${noApp}${noApp === APP_BROKEN ? '' : ' Connecting is not offered. You can still follow a public repository to read it. The administrator can fix this.'}`
      : 'Follow a GitHub repository: its issues become this plan.';
    body.innerHTML = `<p class="sdk-card-sub" data-follows-line role="status" aria-live="polite"></p>${may && !noApp ? '<div class="row"><button type="button" class="btn btn-primary" data-follows-connect>Connect to GitHub</button></div>' : ''}${may ? publicBox(noApp) : ''}`;
    if (!may) { body.innerHTML = only; return; }
    say(message || text, error);
  }

  function drawLooking() {
    body.innerHTML = '<p class="sdk-card-sub" data-follows-line role="status" aria-live="polite">Getting your repositories from GitHub...</p>';
  }

  // The list of repositories (the link's own, answered only to this person).
  function drawList(list) {
    const repos = Array.isArray(list.repositories) ? list.repositories : [];
    const rows = repos.map((r) => `<li class="follows-repo"><span class="follows-repo-name"><strong>${escapeHtml(r.repo)}</strong>${r.private ? ' <span class="sdk-status" data-tone="neutral">Private</span>' : ''}</span><button type="button" class="btn btn-primary btn-small" data-follows-pick="${escapeHtml(String(r.repositoryId))}" aria-label="Use ${escapeHtml(r.repo)}">Use this repository</button>${r.canWrite ? '' : '<span class="sdk-card-sub follows-repo-note">You can read this repository but not change it.</span>'}</li>`).join('');
    const install = githubAddress(list.installUrl) ? list.installUrl : '';
    const help = `<details class="sdk-more" data-follows-install${repos.length ? '' : ' open'}><summary>Is your repository not here?</summary><div class="sdk-more-body"><p>Install the app on it on GitHub, then press Connect to GitHub again.</p><div class="row">${install ? `<a class="btn btn-small" href="${escapeHtml(install)}" target="_blank" rel="noopener noreferrer">Install on GitHub</a>` : ''}<button type="button" class="btn btn-small" data-follows-connect>Connect to GitHub</button></div>${install ? `<p>If the repository belongs to someone else, send them this address. Only they, or an administrator of their organization, can install the app on it. Then press Connect to GitHub again.</p><div class="follows-address"><code data-follows-address>${escapeHtml(install)}</code><button type="button" class="btn btn-small" data-follows-copy>Copy</button></div>` : ''}</div></details>`;
    body.innerHTML = `<p class="sdk-card-sub" data-follows-line role="status" aria-live="polite">${repos.length ? 'Pick the repository to use. Sending changes back is a separate switch, after this.' : 'GitHub shows no repository the app is installed on yet.'}</p>${repos.length ? `<ul class="follows-repos" role="list">${rows}</ul>` : ''}${list.more ? '<p class="sdk-card-sub">This list is not complete: there are more repositories than it shows.</p>' : ''}${repos.some((r) => r.private) ? '<p class="sdk-card-sub">This repository is private. Everyone who can see this plan will see its issues: their text, comments and who is assigned.</p>' : ''}${help}${publicBox(false)}<div class="row"><button type="button" class="btn btn-small" data-follows-cancel>Cancel</button></div>`;
  }

  function drawFollowing(v) {
    const app = v.via === 'app';
    const name = v.name || 'GitHub';
    const stateLine = v.appError ? v.appError : v.error ? v.error : v.last ? `Following ${v.repo}${app ? '' : ' read only'}, last pulled ${at(v.last)}.` : `Waiting for the first pull from ${name}.`;
    const failing = Boolean(v.appError || v.error);
    const noAppLine = appLine(v);
    const botName = v.app && v.app.slug ? `${v.app.slug}[bot]` : '';
    const writeWords = !app ? '' : v.canWrite
      ? `Moves, closes, titles, tags, descriptions, comments, ${word('owner', { many: true, cap: true })} and milestones made here change the issues on ${name}. ${name} shows them as ${v.app && v.app.name ? `${v.app.name}, ${botName}` : 'the app'}.`
      : `You can read this repository on ${name} but not change it, so changes stay read only here.`;
    body.innerHTML = `<p class="sdk-card-sub" data-follows-line role="status" aria-live="polite"></p>${may ? `<div class="row">${(!app || v.appError) && !noAppLine ? '<button type="button" class="btn btn-primary" data-follows-connect>Connect to GitHub</button>' : ''}<button type="button" class="btn btn-danger" data-follows-stop>Stop following</button></div>` : ''}${app ? `<div data-follows-write><label class="sdk-choice-row"><input type="checkbox" role="switch" data-follows-write-input aria-describedby="follows-write-${escapeHtml(box.dataset.follows)}"><span class="sdk-choice-text">Changes here go to ${escapeHtml(name)}</span></label><p class="sdk-card-sub" id="follows-write-${escapeHtml(box.dataset.follows)}" data-follows-write-line role="status" aria-live="polite"></p></div>` : `<p class="sdk-card-sub">${may && !noAppLine ? 'Changes stay here. Connect to GitHub to send them to GitHub.' : ''}</p>`}${noAppLine ? `<p class="sdk-card-sub" data-follows-app-line role="status">${escapeHtml(noAppLine)}</p>` : ''}${v.keep ? `<div data-follows-keep><label class="follows-keep-row">Keep closed issues for <input type="number" inputmode="numeric" min="7" max="365" step="1" data-follows-keep-input aria-describedby="follows-keep-${escapeHtml(box.dataset.follows)}"> days</label><p class="sdk-card-sub" id="follows-keep-${escapeHtml(box.dataset.follows)}" data-follows-keep-line role="status" aria-live="polite">Older closed issues stay on ${escapeHtml(name)}.</p></div>` : ''}`;
    say(stateLine, failing);
    if (v.keep) {
      const k = q('[data-follows-keep-input]');
      k.value = String(v.keep.days);
      k.disabled = !may;
    }
    if (app) {
      const input = q('[data-follows-write-input]');
      input.checked = Boolean(v.write);
      input.disabled = !(may && v.canWrite);
      q('[data-follows-write-line]').textContent = writeWords;
    }
  }

  // Connect to GitHub: the server makes the address, and the page goes there in this tab, or in a new one when it is framed.
  async function connect(button) {
    button.disabled = true;
    say('Going to GitHub...');
    try {
      const { url } = await api('POST', linkRoute, {});
      if (!githubAddress(url)) throw new Error('GitHub did not give an address to go to. Try again.');
      if (goToIssueService(url, { status: q('[data-follows-line]') }) !== 'here') button.disabled = false;
    } catch (err) {
      if (err.status === 409 && /no GitHub app|GitHub app on this server is not working/.test(err.message)) { noApp = err.message; draw(last, { focus: true }); return; }
      say(err.message, true);
      button.disabled = false;
    }
  }

  async function pick(button) {
    const id = Number(button.dataset.followsPick);
    for (const b of body.querySelectorAll('button')) b.disabled = true;
    say('Following...');
    try {
      back = null;
      draw(await api('PUT', route, { on: true, link: listFor.link, done: listFor.done, repositoryId: id }), { focus: true });
    } catch (err) {
      if (err.status === 404) { listFor = null; drawIdle(err.message, true); focusLine(); return; }
      if (listLast) drawList(listLast);
      say(err.message, true);
    }
  }

  let listFor = null; // { link, done }: held in memory only, for Follow
  let listLast = null;
  async function showList() {
    listFor = { link: back.link, done: back.done };
    back = null;
    try {
      listLast = await api('GET', `${linkRoute}?link=${encodeURIComponent(listFor.link)}&done=${encodeURIComponent(listFor.done)}`);
      drawList(listLast);
      body.closest('.module-setting').scrollIntoView({ block: 'nearest' });
      focusLine();
    } catch (err) {
      listFor = null;
      drawIdle(err.message, true);
      focusLine();
    }
  }

  body.addEventListener('click', async (event) => {
    const t = event.target.closest('button');
    if (!t) return;
    if (t.matches('[data-follows-connect]')) return connect(t);
    if (t.matches('[data-follows-pick]')) return pick(t);
    if (t.matches('[data-follows-cancel]')) { listFor = null; listLast = null; draw(last, { focus: true }); return; }
    if (t.matches('[data-follows-copy]')) {
      const text = (q('[data-follows-address]') || {}).textContent || '';
      if (await copyOrShow(text)) { t.textContent = 'Copied'; setTimeout(() => { t.textContent = 'Copy'; }, 2500); }
      return;
    }
    if (t.matches('[data-follows-public-go]')) {
      const repo = (q('[data-follows-input]').value || '').trim();
      if (!repo) { say('Enter the repository as owner/name, or paste its address, first.', true); return; }
      t.disabled = true;
      try {
        listFor = null;
        listLast = null;
        draw(await api('PUT', route, { on: true, repo }), { focus: true });
      } catch (err) {
        t.disabled = false;
        say(err.message, true);
      }
      return;
    }
    if (t.matches('[data-follows-stop]')) {
      if (!await confirmDialog({ title: 'Stop following?', message: 'The work already pulled stays in the plan as your own, and can be changed here again.', action: 'Stop following', kind: 'destructive' })) return;
      t.disabled = true;
      try {
        draw(await api('PUT', route, { on: false }), { focus: true });
      } catch (err) {
        t.disabled = false;
        say(err.message, true);
      }
    }
  });
  body.addEventListener('change', async (event) => {
    const keep = event.target.closest('[data-follows-keep-input]');
    if (keep) {
      const line = q('[data-follows-keep-line]');
      const was = last && last.keep ? String(last.keep.days) : '';
      keep.disabled = true;
      try {
        draw(await api('PUT', route, { keepDays: Number(keep.value) }));
        q('[data-follows-keep-input]')?.focus();
      } catch (err) {
        keep.value = was;
        keep.disabled = false;
        line.textContent = err.message;
        line.classList.add('error');
      }
      return;
    }
    const input = event.target.closest('[data-follows-write-input]');
    if (!input) return;
    const want = input.checked;
    input.disabled = true;
    try {
      const v = await api('PUT', route, { write: want });
      draw(v);
      q('[data-follows-write-input]')?.focus();
    } catch (err) {
      input.checked = !want;
      const line = q('[data-follows-write-line]');
      line.textContent = err.message;
      line.classList.add('error');
      input.disabled = false;
    }
  });

  (async () => {
    try {
      const me = await api('GET', '/api/me').catch(() => ({}));
      may = hasOwnerRights(me.user) && !(me.user && me.user.agent);
      const v = await api('GET', route);
      if (back && may && !(v && v.on)) { drawLooking(); last = v; await showList(); return; }
      back = null; // following already, or not the owner: the return has nothing to do here
      draw(v);
    } catch (err) {
      body.innerHTML = `<p class="sdk-card-sub error" data-follows-line role="status"></p>`;
      say(err.message, true);
    }
  })();
}

// A `file` setting that takes an upload (module.json `upload`): choose a file to put it here, or Clear to take it away. Both
// act at once and do not wait for Save; the line under the buttons says how it went.
const KIND_WORDS = { picture: 'Picture', vector: 'Map data' };
// The settings listing's `folder` is the folder's path on the server (the scan's answer replaces the manifest's name); the
// routes want the folder's own name, its last part.
const folderName = (def) => String(def.folder || '').split(/[\\/]/).filter(Boolean).pop() || '';
function uploadRow(def) {
  const key = escapeHtml(def.key);
  return `<div class="upload-row" data-upload="${key}" data-folder="${escapeHtml(folderName(def))}">
    <label class="upload-pick">Upload a .pmtiles file <input type="file" accept=".pmtiles" data-upload-input aria-describedby="up-${key}-hint"></label>
    <button type="button" class="btn btn-small btn-danger" data-clear-file="${key}" ${def.value ? '' : 'disabled'}>Clear</button> <span class="status" data-upload-status role="status" aria-live="polite"></span>
    <span class="sdk-hint" id="up-${key}-hint">Upload and Clear act at once, without Save.</span>
  </div>`;
}
// Send a file to PUT /api/modules/<id>/files/<folder>?name=<name>. XHR, because fetch cannot report progress. `onLine(text,
// error)` gets the progress line and the end. Resolves with the server's answer; rejects with an Error holding its sentence.
function sendFile(moduleId, folder, file, onLine) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', `/api/modules/${encodeURIComponent(moduleId)}/files/${encodeURIComponent(folder)}?name=${encodeURIComponent(file.name)}`);
    for (const [k, v] of Object.entries(accessKeyHeaders())) xhr.setRequestHeader(k, v);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.upload.onprogress = (e) => { if (e.lengthComputable && e.total) onLine(`Uploading... ${Math.min(100, Math.floor((e.loaded / e.total) * 100))}%`); };
    xhr.upload.onload = () => onLine('Checking the file...');
    xhr.onerror = () => reject(new Error('The upload was cut off. Check the connection and try again.'));
    xhr.onabort = xhr.onerror;
    xhr.onload = () => {
      let data = {};
      try { data = JSON.parse(xhr.responseText); } catch { data = {}; }
      if (xhr.status >= 200 && xhr.status < 300) return resolve(data);
      reject(new Error(typeof data.error === 'string' && data.error ? data.error : `The server answered ${xhr.status}.`));
    };
    xhr.send(file);
  });
}

// Why the list of files is empty, from what the server found in the folder.
function fileHint(def) {
  const where = def.path ? `Looking in ${def.path}` : `Looking in the ${word('module')}'s folder in the data folder`;
  if (def.exists === false) return `${where}, which does not exist yet. Create it and copy the file in.`;
  const skipped = def.skipped || [];
  if ((def.available || []).length) return `The server ignored ${skipped.length} other file${skipped.length === 1 ? '' : 's'} in ${def.path || 'the folder'}: ${skipped.map((s) => `${s.name} (${s.reason})`).join('; ')}.`;
  if (skipped.length) return `${where}, which has ${skipped.length} file${skipped.length === 1 ? '' : 's'} The server ignored: ${skipped.map((s) => `${s.name} (${s.reason})`).join('; ')}.`;
  return `${where}, which is empty. Copy the file in.`;
}

// What a card's controls say now, by key, as the server takes them (a list's rows, the files ticked, a switch, a number).
// How a template's value reads in a sentence (a choice by its label, a switch as On or Off).
function valueWords(def, v) {
  if (def.type === 'boolean') return v ? 'On' : 'Off';
  if (def.type === 'choice') return ((def.options || []).find((o) => o.value === v) || {}).label || String(v);
  if (def.type === 'list') return listWords(v);
  return String(v);
}
// What a template does to a setting, under its control (plan-templates-redesign.md, decision 14): driven (and given) is set by
// the template and read only; default is the template's until someone's own value is kept, which "Use the template's" drops.
// A setting the template does not give, or the module's own, says nothing. `templateName` is there only for those who may
// change the place (an owner, a moderator, the admin).
function markLine(def, draft) {
  if (!def.template || def.templateValue === undefined) return '';
  const from = def.templateName ? `the ${escapeHtml(def.templateName)} template` : 'the template';
  const given = escapeHtml(valueWords(def, def.templateValue));
  if (def.locked) return `<p class="setting-mark" data-mark="driven"><span class="sdk-status" data-tone="warn">Driven</span> <span class="sdk-card-sub">Set by ${from}: ${given}. It can't be changed here.</span></p>`;
  if (def.template !== 'default') return '';
  if (!def.stored) return `<p class="setting-mark" data-mark="default"><span class="sdk-status" data-tone="neutral">Default</span> <span class="sdk-card-sub">From ${from}. Change it to keep your own.</span></p>`;
  const reset = def.type === 'list' && draft ? '' : `<button class="btn btn-small" type="button" data-use-template="${escapeHtml(def.key)}">Use the template's</button>`;
  return `<p class="setting-mark" data-mark="default"><span class="sdk-status" data-tone="neutral">Default</span> <span class="sdk-card-sub">Yours. ${from} has ${given}.</span>${reset}</p>`;
}
function readCard(card, module) {
  const values = {};
  for (const el of card.querySelectorAll('[data-key]')) {
    const def = module.settings.find((d) => d.key === el.dataset.key);
    if (!def) continue;
    if (def.locked) continue; // the template drives it: nothing here writes it
    if (def.type === 'secret') { // sent only when something was typed: an empty box leaves the saved key as it is
      const typed = el.querySelector('[data-secret-input]').value;
      if (typed) values[def.key] = typed;
      continue;
    }
    const v = def.type === 'list' ? readList(el) : def.type === 'files' ? [...el.querySelectorAll('input:checked')].map((i) => i.value) : def.type === 'boolean' ? el.checked : def.type === 'number' ? Number(el.value) : el.value;
    // A default the template seeds, left as it was shown, stays the template's: saving the form does not keep it as the person's own.
    if (def.template === 'default' && !def.stored && JSON.stringify(v) === JSON.stringify(def.value)) continue;
    values[def.key] = v;
  }
  return values;
}

// Fill `container` with the settings of one scope ('environment', 'space' with { space }, or 'person'). The container is
// left hidden when there is nothing to set. Two modes:
//   - each card with its own Save (the default: Manage's module places, the module's page, Profile), which sends its
//     values as it is pressed;
//   - `draft: true` (the Set up panel's module places, plan-settings-cleanup.md, step 2): no Save on the cards; nothing is
//     sent from here
//     but deleting a file (an action, at once). The answer reports the values and what changed, so the surface's own
//     Save sends them: { modules, changes(), saved(id), sectionOf(id) }. `changes()` is [{ id, name, values }] for each
//     module whose values differ from what was drawn; `saved(id)` makes the values now shown the ones to compare with;
//     `sectionOf(id)` is the module's section (its element). `onChange()` is told after any edit (and after a file is deleted).
// Each setting's help is a helper line, or behind More (helpHtml), in both modes.
// The answer is null when there is nothing to set (or the person may not set it). `modules`, when given, is the list
// GET /api/module-settings/<scope> answered already (the Set up panel reads it once and draws each module in its own place),
// so it is not asked again.
export async function renderModuleSettings(container, { scope, space = null, only = '', heading = true, draft = false, onChange = null, modules: given = null }) {
  container.hidden = true;
  let modules;
  if (Array.isArray(given)) modules = given;
  else {
    try {
      const q = space ? `?space=${encodeURIComponent(space)}` : '';
      modules = (await api('GET', `/api/module-settings/${scope}${q}`)).modules;
    } catch {
      return null; // not something this person may set here
    }
  }
  if (only) modules = modules.filter((m) => m.id === only);
  if (!modules.length) return null;
  container.hidden = false;
  const headingHtml = (m) => (draft
    ? `<h4 class="module-settings-name" id="module-settings-name-${escapeHtml(m.id)}"><i class="fa-solid fa-${escapeHtml(m.icon)} fa-fw" aria-hidden="true"></i> ${escapeHtml(m.name)}</h4>`
    : `<h3><i class="fa-solid fa-${escapeHtml(m.icon)} fa-fw" aria-hidden="true"></i> ${escapeHtml(m.name)}</h3>`);
  container.innerHTML = modules.map((m) => `
    <div class="module-settings-card${draft ? ' module-settings-draft' : ''}" data-module="${escapeHtml(m.id)}"${draft && heading ? ` role="group" aria-labelledby="module-settings-name-${escapeHtml(m.id)}"` : ''}>
      ${heading ? headingHtml(m) : ''}
      <div class="module-settings-fields">${m.settings.map((d) => `<div class="module-setting"${d.locked ? ' data-locked' : ''}${d.showWhen ? ` data-when-key="${escapeHtml(d.showWhen.key)}" ${d.showWhen.not !== undefined ? `data-when-not="${escapeHtml(d.showWhen.not)}"` : `data-when-value="${escapeHtml(d.showWhen.value)}"`}` : ''}>${control(d, draft)}${helpHtml(d.help)}${markLine(d, draft)}</div>`).join('')}</div>
      ${draft ? '' : '<div class="row"><button class="btn btn-primary btn-small" data-save type="button">Save</button><span class="status" data-status></span></div>'}
    </div>`).join('');
  // What the chosen option says (its own help, more than a line can hold), and the settings that only apply to a choice.
  const linkify = (text) => escapeHtml(text).replace(/https:\/\/[^\s<)]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
  const refresh = (card) => {
    const module = modules.find((m) => m.id === card.dataset.module);
    const value = (key) => { const el = card.querySelector(`[data-key="${key}"]`); return el ? (el.type === 'checkbox' ? String(el.checked) : el.value) : ''; };
    for (const sel of card.querySelectorAll('select[data-key]')) {
      const def = module.settings.find((d) => d.key === sel.dataset.key);
      const box = sel.closest('.module-setting').querySelector('[data-option-help]');
      const option = def && def.options && def.options.find((o) => o.value === sel.value);
      if (box) box.innerHTML = option && option.help ? option.help.split(/\n+/).map((p) => `<p>${linkify(p)}</p>`).join('') : '';
    }
    for (const row of card.querySelectorAll('[data-when-key]')) row.hidden = row.dataset.whenNot !== undefined ? value(row.dataset.whenKey) === row.dataset.whenNot : value(row.dataset.whenKey) !== row.dataset.whenValue;
  };
  // What a template drives is read only: its controls stay, drawn off.
  for (const row of container.querySelectorAll('.module-setting[data-locked]')) {
    for (const el of row.querySelectorAll('input, select, textarea, button:not([data-use-template])')) el.disabled = true;
    for (const list of row.querySelectorAll('[data-list-setting]')) list.inert = true; // the icon picker is not a field: nothing in a driven list opens
  }
  colourFields(container); // the colour settings and the list rows' colours: the SDK's colour picker on each
  for (const box of container.querySelectorAll('[data-list-setting]')) wireList(box);
  for (const box of container.querySelectorAll('[data-follows]')) { if (space) wireFollows(box, space); else box.closest('.module-setting').remove(); }
  for (const card of container.querySelectorAll('.module-settings-card')) {
    refresh(card);
    card.addEventListener('change', () => refresh(card));
  }
  const cardOf = (id) => [...container.querySelectorAll('.module-settings-card')].find((c) => c.dataset.module === id) || null;
  // The draft mode's baseline: what each card said when it was drawn (or last saved).
  const baseline = new Map();
  const remember = (id) => { const card = cardOf(id); const module = modules.find((m) => m.id === id); if (card && module) baseline.set(id, JSON.stringify(readCard(card, module))); };
  if (draft) for (const m of modules) remember(m.id);
  const told = () => { if (typeof onChange === 'function') onChange(); };
  container.onclick = async (event) => {
    const useBtn = event.target.closest('[data-use-template]');
    if (useBtn) {
      // Drops the kept value so the template's reads again; at once, as deleting a file is, and the form shows it.
      const card = useBtn.closest('.module-settings-card');
      const module = modules.find((m) => m.id === card.dataset.module);
      const def = module.settings.find((d) => d.key === useBtn.dataset.useTemplate);
      useBtn.disabled = true;
      try {
        const answer = await api('PUT', `/api/modules/${encodeURIComponent(module.id)}/settings/${scope}`, { values: { [def.key]: null }, ...(space ? { space } : {}) });
        if (!draft) { await renderModuleSettings(container, { scope, space, only, heading }); return; }
        const fresh = (answer.settings || []).find((d) => d.key === def.key);
        if (fresh) Object.assign(def, fresh);
        const el = card.querySelector(`[data-key="${CSS.escape(def.key)}"]`);
        if (el && def.type === 'boolean') el.checked = Boolean(def.value);
        else if (el) el.value = def.value;
        useBtn.closest('.setting-mark').outerHTML = markLine(def, draft);
        const was = JSON.parse(baseline.get(module.id) || '{}');
        delete was[def.key];
        baseline.set(module.id, JSON.stringify(was));
        refresh(card);
        told();
      } catch (err) {
        useBtn.disabled = false;
        window.alert(err.message);
      }
      return;
    }
    const delBtn = event.target.closest('[data-delete-file]');
    if (delBtn) {
      const card = delBtn.closest('.module-settings-card');
      const module = modules.find((m) => m.id === card.dataset.module);
      const name = delBtn.dataset.deleteFile;
      const folder = delBtn.closest('[data-files]')?.dataset.folder || '';
      if (!await confirmDialog({ title: `Delete ${name}?`, message: "This can't be undone.", action: 'Delete', kind: 'final' })) return;
      delBtn.disabled = true;
      try {
        await api('DELETE', `/api/modules/${encodeURIComponent(module.id)}/files/${encodeURIComponent(name)}${folder ? `?folder=${encodeURIComponent(folder)}` : ''}`);
        if (!draft) {
          await renderModuleSettings(container, { scope, space, only, heading });
          return;
        }
        // In the draft mode the other edits stay: the file's row goes, and the baseline forgets it too, so a file that
        // was ticked does not read as a change.
        const row = delBtn.closest('tr');
        const box = delBtn.closest('[data-files]');
        if (row) row.remove();
        if (box && !box.querySelector('tbody tr')) box.querySelector('.sdk-table-wrap')?.remove();
        const was = JSON.parse(baseline.get(module.id) || '{}');
        if (box && Array.isArray(was[box.dataset.key])) was[box.dataset.key] = was[box.dataset.key].filter((n) => n !== name);
        baseline.set(module.id, JSON.stringify(was));
        told();
      } catch (err) {
        delBtn.disabled = false;
        window.alert(err.message);
      }
      return;
    }
    const clearBtn = event.target.closest('[data-clear-file]');
    if (clearBtn) {
      const row = clearBtn.closest('[data-upload]');
      const module = modules.find((m) => m.id === clearBtn.closest('.module-settings-card').dataset.module);
      const def = module.settings.find((d) => d.key === row.dataset.upload);
      const name = def && def.value;
      if (!name || !await confirmDialog({ title: `Clear ${name}?`, message: "The file is deleted now. This can't be undone.", action: 'Clear', kind: 'final' })) return;
      clearBtn.disabled = true;
      const line = row.querySelector('[data-upload-status]');
      try {
        await api('DELETE', `/api/modules/${encodeURIComponent(module.id)}/files/${encodeURIComponent(name)}?folder=${encodeURIComponent(row.dataset.folder)}`);
        await renderModuleSettings(container, { scope, space, only, heading });
        sayUpload(container, row.dataset.upload, `${name} cleared.`);
      } catch (err) {
        clearBtn.disabled = false;
        line.textContent = err.message;
        line.classList.add('error');
      }
      return;
    }
    const replaceBtn = event.target.closest('[data-secret-replace]');
    if (replaceBtn) {
      const box = replaceBtn.closest('[data-secret-setting]');
      const input = box.querySelector('[data-secret-input]');
      input.hidden = false;
      replaceBtn.hidden = true;
      input.focus();
      return;
    }
    const clearSecret = event.target.closest('[data-secret-clear]');
    if (clearSecret) {
      const box = clearSecret.closest('[data-secret-setting]');
      const card = box.closest('.module-settings-card');
      const module = modules.find((m) => m.id === card.dataset.module);
      const def = module.settings.find((d) => d.key === box.dataset.key);
      if (!await confirmDialog({ title: `Clear ${def.label}?`, message: 'The saved key is deleted now. This can\'t be undone.', action: 'Clear', kind: 'final' })) return;
      clearSecret.disabled = true;
      try {
        const answer = await api('PUT', `/api/modules/${encodeURIComponent(module.id)}/settings/${scope}`, { values: { [def.key]: '' }, ...(space ? { space } : {}) });
        showSecretState(box, (answer.settings.find((d) => d.key === def.key) || {}).value);
      } catch (err) {
        window.alert(err.message);
      }
      clearSecret.disabled = false;
      return;
    }
    if (draft) { if (event.target.closest('[data-list], [data-icon-choice]')) told(); return; }
    const button = event.target.closest('[data-save]');
    if (!button) return;
    const card = button.closest('.module-settings-card');
    const status = card.querySelector('[data-status]');
    const module = modules.find((m) => m.id === card.dataset.module);
    const values = readCard(card, module);
    status.classList.remove('error');
    status.textContent = 'saving...';
    try {
      const answer = await api('PUT', `/api/modules/${encodeURIComponent(module.id)}/settings/${scope}`, { values, ...(space ? { space } : {}) });
      for (const box of card.querySelectorAll('[data-secret-setting]')) showSecretState(box, ((answer.settings || []).find((d) => d.key === box.dataset.key) || {}).value); // the box empties; only Set or Not set shows
      status.textContent = 'saved';
      // How each setting stands with the template now (a value kept, or back to the template's): its line is drawn again.
      for (const fresh of answer.settings || []) {
        const def = module.settings.find((d) => d.key === fresh.key);
        const row = def && card.querySelector(`[data-key="${CSS.escape(def.key)}"]`)?.closest('.module-setting');
        if (!row) continue;
        Object.assign(def, { template: fresh.template, templateValue: fresh.templateValue, templateName: fresh.templateName, locked: fresh.locked, stored: fresh.stored });
        if (def.type !== 'secret' && def.type !== 'files') def.value = fresh.value;
        row.querySelector('.setting-mark')?.remove();
        row.insertAdjacentHTML('beforeend', markLine(def, draft));
      }
    } catch (err) {
      status.textContent = err.message;
      status.classList.add('error');
    }
  };
  // A file chosen in an upload row goes up at once (see uploadRow).
  if (container._uploadChange) container.removeEventListener('change', container._uploadChange); // drawn again: one listener only
  container._uploadChange = async (event) => {
    const input = event.target.closest('[data-upload-input]');
    if (!input || !input.files || !input.files[0]) return;
    const file = input.files[0];
    const row = input.closest('[data-upload]');
    const module = modules.find((m) => m.id === row.closest('.module-settings-card').dataset.module);
    const line = row.querySelector('[data-upload-status]');
    const clear = row.querySelector('[data-clear-file]');
    const was = clear.disabled;
    line.classList.remove('error');
    line.textContent = 'Uploading... 0%';
    input.disabled = true;
    clear.disabled = true;
    try {
      await sendFile(module.id, row.dataset.folder, file, (text) => { line.textContent = text; });
      await renderModuleSettings(container, { scope, space, only, heading });
      sayUpload(container, row.dataset.upload, `${file.name} uploaded.`);
    } catch (err) {
      input.disabled = false;
      input.value = '';
      clear.disabled = was;
      line.textContent = err.message;
      line.classList.add('error');
    }
  };
  container.addEventListener('change', container._uploadChange);
  if (draft) {
    container.oninput = () => told();
    container.onchange = () => told();
  }
  return {
    modules,
    sectionOf: cardOf,
    changes: () => modules.filter((m) => cardOf(m.id) && JSON.stringify(readCard(cardOf(m.id), m)) !== baseline.get(m.id)).map((m) => ({ id: m.id, name: m.name, values: readCard(cardOf(m.id), m) })),
    saved: (id) => remember(id),
  };
}

// The line under an upload row after the card was drawn again (the new file is in the list and chosen).
function sayUpload(container, key, text) {
  const line = container.querySelector(`[data-upload="${key}"] [data-upload-status]`);
  if (line) line.textContent = text;
}
