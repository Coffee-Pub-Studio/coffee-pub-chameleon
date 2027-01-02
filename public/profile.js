// Your own profile: change your own photo, see everything else your admin
// set. An admin visiting /profile/<key> gets the same page in edit mode
// for that person instead -- the one place any of a user's settings are
// changed, rather than a flat table of everyone on the Manage page.
import { renderModuleSettings } from '/module-settings.js';
import { pickBackground } from '/background-picker.js';
import '/slot-paste.js'; // paste a picture into any image slot
import { confirmDialog } from '/confirm.js';
import { copyOrShow } from '/prompt.js';
import { loadBranding, api, wireOverlayBack, renderTopbar, renderPageBar, showWhoami, hasOwnerRights, isAdminAccount, roleLabel, word, wordsFrom, applyWords, environmentName, maskPassword, spaceIconId, noticeToast } from '/brand.js';
import { formatHotkey, comboFromEvent } from '/hotkeys.js';
import { goToOutsidePage } from '/outside-page.js';
import { mountEnrolment, mountDisable } from '/mfa-enrol.js';
import { createSettingsPlace, segmentedHtml, pickSegment } from '/settings-place.js';
import { levelChoices, levelSays } from '/space-levels.js';
import { PLACES_KEY, placeOn, readPlaceChoice } from '/space-nav.js';
import { mountAgentPage, agentRow, worksText } from '/agent-page.js';
import { mountAgentAdd, connectFirst } from '/agent-add.js';
import { agentsOn, agentsOffHere, heldSentence, capSentence } from '/agents-on.js';
import { mountProfileNotices } from '/profile-notices.js';

const $ = (id) => document.getElementById(id);
const editingKey = decodeURIComponent(location.pathname.split('/')[2] || '') || null;
let me = null; // the signed-in owner or admin, when editing someone: only used to tell their own account apart
let user = null; // whose profile this is: me, or the person being edited
let mfaRequired = false; // the environment requires a second factor of the signed-in person (their own profile only)
let mfaOffered = true; // the server offers two-step sign-in at all (ENABLE_MFA)
let mfaBypass = false; // the server's admin lockout bypass applies to the signed-in person: no code asked, own reset offered
// Your own GitHub account (plan-github-full-sync.md, section 4), from GET /api/me: `github` { login } or null, and `githubApp`
// { on, why }: whether one can be linked on this server, and the sentence to show when it can't.
let github = null;
let githubApp = { on: false, why: '' };
let spacesById = new Map(); // every space, for the per-space sections below
const spaceWords = new Map(); // a space's id: word() in that space's own words, which its template may change (loadSpaceWords)
// Your own Calendars tab's addresses, from GET /api/me/calendars (plan-space-calendars.md, section 4): { switches, reasons,
// module, everything: { allowed, reason, on, made, readAt }, spaces: [{ id, name, icon, address: { ... } }], external }.
let feed = null;
let feedUrl = ''; // the address just made: answered once by the server, kept only until the page is left
let feedUrlFor = ''; // whose it is: 'everything', or a space's id
let feedsAllowed = false; // an owner editing someone: whether the environment allows calendar feeds (settings.calendarFeeds)
let lateAsk = null; // the address's section, while it is not shown yet
let external = null; // your own other calendars, from GET /api/me/external-calendars: { allowed, calendars: [{ id, name, host, readAt, error }] }
let externalBusy = false; // a calendar is being read for Add (up to 15 seconds)
let conferenceOn = true; // the conference is on in this environment (branding.conferenceEnabled, and the server has a call service: branding.callService): the Conference tab shows
// The modules with settings of your own, each { id, name, icon }: only modules that are on in this environment (the
// server lists only those, GET /api/module-settings/person). Each has a tab (#263); the Calendar's is Calendars.
let personModules = [];
let clock12 = true; // the environment's clock (branding.clock): an agent's times

// If this page is open as the overlay on top of an active call (same
// pattern as closeProfileOverlay -- see brand.js/space.js), and it's my own
// settings rather than an admin editing someone else's, tell the running
// call to pick up the change now instead of waiting for a camera toggle.
function notifyLiveCallPrefs(patch) {
  if (editingKey || window.parent === window) return;
  window.parent.appApplyCallPrefs?.(patch)?.catch?.(() => {});
}

function say(text, error = false) {
  $('status').textContent = text;
  $('status').classList.toggle('error', error);
}

function sayField(el, text, error = false) {
  el.textContent = text;
  el.classList.toggle('error', error);
  if (text && !error) setTimeout(() => el.textContent === text && (el.textContent = ''), 3000);
}

async function copy(text, statusEl) {
  if (await copyOrShow(text)) sayField(statusEl, 'copied');
}

function imgUrl(slot) {
  return `/img/${encodeURIComponent(user.key)}/${slot}?v=${Date.now()}`;
}

async function reload() {
  if (editingKey) {
    user = (await api('GET', `/api/users/${editingKey}`)).user;
    // An agent has no profile of its own (no password, link, two-step or role in a space): its page is in Manage.
    if (user.agent === true) { location.replace(`/admin#agent/${encodeURIComponent(user.key)}`); await new Promise(() => {}); }
  } else {
    const res = await api('GET', '/api/me');
    user = res.user;
    mfaRequired = Boolean(res.mfaRequired);
    mfaOffered = res.mfaOffered !== false;
    mfaBypass = Boolean(res.mfaBypass);
    github = res.github && typeof res.github.login === 'string' ? res.github : null;
    githubApp = res.githubApp && typeof res.githubApp === 'object' ? { on: res.githubApp.on === true, why: String(res.githubApp.why || '') } : { on: false, why: '' };
  }
}

// An admin editing someone can change anything; on your own profile it's
// whatever your role's Images permissions allow (Manage > Roles).
const canImg = (slot) => !!editingKey || !!user.permissions?.[`image_${slot}`];
const canSpaceImages = () => !!editingKey || Object.entries(user.permissions || {}).some(([k, v]) => v && k.startsWith('image_') && k !== 'image_profile' && k !== 'image_background');
const imgApi = (slot, spaceId) => editingKey
  ? `/api/users/${user.key}${spaceId ? `/spaces/${spaceId}` : ''}/images/${slot}`
  : `/api/me${spaceId ? `/spaces/${spaceId}` : ''}/images/${slot}`;

function render() {
  const editing = !!editingKey;
  $('portrait-slot').querySelector('.slot-pick').classList.toggle('still', !canImg('profile'));
  $('background-slot').querySelector('.slot-pick').classList.toggle('still', !canImg('background'));

  const has = !!user.images.profile;
  $('portrait').src = imgUrl('profile'); // the server draws initials when unset
  $('portrait-slot').classList.toggle('set', has);
  $('portrait-clear').hidden = !has || !canImg('profile'); // nothing on an account is off-limits to an admin, this included
  document.querySelector('#portrait-slot .unset').hidden = true;
  showWhoami(me || user);
  $('name').textContent = user.displayName;

  const hasBg = !!user.images.background;
  $('background').hidden = !hasBg;
  if (hasBg) $('background').src = imgUrl('background');
  $('background-slot').querySelector('.unset').hidden = hasBg;
  $('background-clear').hidden = !hasBg || !canImg('background');
  // One short line, the rest behind More (the helper rule). Background style is in Conference (#263), shown while the
  // conference is on.
  $('background-hint').textContent = editing ? `Behind ${user.displayName}'s portrait when their camera is off.` : 'Behind your portrait when your camera is off.';
  $('background-more-text').textContent = `Unset shows the plain colour.${conferenceOn ? ` With Background style set to Image in Conference, it is ${editing ? 'their' : 'your'} call background too.` : ''}`;

  // Conference (#263). Someone's own mic and camera setup is not an owner's to adjust for them: an owner opening someone's
  // profile sees only their Background style there.
  showSection('conference', conferenceOn);
  $('call-prefs-fields').hidden = editing;
  $('call-prefs-hint').textContent = editing ? 'Their mic and camera settings are their own.' : 'Your device is chosen in the call itself.';
  if (!document.activeElement?.id?.startsWith('cp-') && !document.activeElement?.closest?.('#cp-background, #cp-talk-mode')) {
    const cp = user.callPrefs;
    $('cp-gain').value = String(cp.gain);
    $('cp-gain-value').textContent = `${cp.gain}%`;
    $('cp-gate').value = String(cp.gate);
    $('cp-gate-value').textContent = cp.gate ? `${cp.gate}` : 'off';
    $('cp-noise').checked = cp.noise;
    $('cp-echo').checked = cp.echo;
    $('cp-agc').checked = cp.agc;
    pickSegment($('cp-talk-mode'), cp.ptt ? 'ptt' : 'open');
    $('cp-quality').value = String(cp.quality);
    $('cp-screen-quality').value = cp.screenQuality;
    $('cp-mirror').checked = cp.mirror;
    pickSegment($('cp-background'), cp.background);
    $('cp-master-volume').value = String(cp.masterVolume);
    $('cp-volume-value').textContent = `${cp.masterVolume}%`;
    $('cp-mute-key').textContent = formatHotkey(cp.muteKey);
    $('cp-ptt-key').textContent = formatHotkey(cp.pttKey);
    $('cp-cam-key').textContent = formatHotkey(cp.camKey);
  }

  $('portrait-hint').textContent = editing ? `Click to change ${user.displayName}'s photo, or paste one.` : 'Click to change your photo, or paste one.';

  // Account: read-only facts normally, editable fields for an owner. Same
  // boxed layout either way (see .facts/.fact in style.css) -- only
  // whether a box holds plain text or an input changes.
  $('account-facts').hidden = editing;
  $('account-fields').hidden = !editing;
  $('account-save-row').hidden = !editing;
  $('account-hint').hidden = editing;
  // The admin (the server's, or the host admin's stand-in) signs in with what the server or the host console holds:
  // its role, username, password and personal link are not changed here, and the server refuses them.
  const fixed = isAdminAccount(user);
  if (!editing) {
    $('f-name').textContent = user.displayName;
    $('f-login').textContent = user.login;
    $('f-role').textContent = fixed ? `${roleLabel(user)}: runs this server` : hasOwnerRights(user) ? `${word('owner', { cap: true })}: runs the ${word('environment')}` : word('member', { cap: true });
    $('f-password').textContent = user.hostAdmin ? 'Set on the host console.'
      : fixed ? "Set in the server's configuration."
        : user.hasPassword ? 'Set. Change it in Manage.' : 'None. You sign in with your personal link.';
  } else if (document.activeElement?.closest?.('#account-fields') == null) {
    $('e-name').value = user.displayName;
    $('e-login').value = user.login;
    // Admin is not a role anyone is given: it shows as it is (Admin, or Host admin for the stand-in), locked.
    const roleSelect = $('e-role');
    roleSelect.querySelector('option[data-fixed]')?.remove();
    if (fixed) {
      const opt = new Option(roleLabel(user), user.role);
      opt.dataset.fixed = '';
      roleSelect.add(opt);
    }
    roleSelect.value = user.role;
    roleSelect.disabled = fixed;
    $('e-role-note').hidden = !fixed;
    $('e-role-note').textContent = user.hostAdmin
      ? 'Signs in through the host console, so it is set there.'
      : "Signs in with the server's configuration, so it is set there.";
    // You can't make yourself a member here -- the disabled option says enough.
    const self = me && user.key === me.key;
    roleSelect.querySelector('option[value="member"]').disabled = self;
    $('e-login').disabled = fixed;
    $('e-password').closest('label').hidden = fixed;
    $('account-clear-password').hidden = fixed || !user.hasPassword;
  }
  renderMfa(editing);
  renderGithub(editing);
  // Seeing and copying your own link isn't an editing action -- only
  // creating, regenerating or turning it off is.
  $('link-value').textContent = user.link || 'off';
  $('link-value').classList.toggle('dim', !user.link);
  $('link-copy').hidden = !user.link;
  $('link-edit-actions').hidden = !editing || fixed;
  if (editing) {
    $('link-off').hidden = !user.link;
    $('link-new').textContent = user.link ? 'Regenerate' : 'Create';
  }

  $('images-heading').textContent = editing ? 'Default profile images' : 'Your default profile images';
  $('player-images-hint').textContent = editing ? 'Their video box in OBS.' : 'Your video box in OBS.';
  for (const slot of document.querySelectorAll('#other-images .slot')) {
    const name = slot.dataset.slot;
    const set = !!user.images[name];
    const img = slot.querySelector('img');
    img.hidden = !set;
    if (set) img.src = imgUrl(name);
    slot.querySelector('.unset').hidden = set;
    slot.classList.toggle('set', set);
    slot.querySelector('.slot-pick').classList.toggle('still', !canImg(name));
    slot.querySelector('[data-action="slot-clear"]').hidden = !canImg(name) || !set;
  }

  renderFeed(editing);
  renderExternal(editing);
  renderCalendarsTab();

  $('danger-row').hidden = !editing;
  // Look is your own (a theme is yours alone): not offered on someone else's profile, nor until the themes are read.
  showSection('look', !$('section-theme').hidden || !$('section-places').hidden);
  if (editing) {
    const self = me && user.key === me.key;
    $('delete-btn').hidden = self || (fixed && !user.hostAdmin); // the server's admin can't be removed here
  }

  renderSpaceSections();
}

// --- per-space images -------------------------------------------------------
// One section per space this person belongs to. A
// space's profile decides which of the two groups it even offers; an unset
// slot here simply uses the Default Profile Images above, so someone in
// two campaigns can give each its own Character images without the other
// campaign's set ever needing to be touched.

function buildSpaceSection(spaceId) {
  const section = $('space-section-template').content.firstElementChild.cloneNode(true);
  section.setAttribute('aria-label', '');
  applyWords(section); // the template's data-fill, in this environment's words
  section.id = `section-space-${spaceId}`;
  section.dataset.space = spaceId;
  $('space-sections').appendChild(section);
  return section;
}

function fillSpaceSection(section, space, spaceImages) {
  const editing = !!editingKey;
  section.querySelector('.space-section-title').textContent = space.name;
  section.setAttribute('aria-label', space.name);
  const token = section.querySelector('.space-token');
  token.hidden = !space.hasImage;
  if (space.hasImage && token.dataset.for !== `${space.id}`) {
    token.dataset.for = space.id;
    token.src = `/img/space/${encodeURIComponent(space.id)}?v=${Date.now()}`;
  }
  // An owner takes anyone off; on your own profile, only a {space} you joined yourself (the server's rule too).
  section.querySelector('[data-action="space-remove"]').hidden = !editing && spaceImages.joined?.by !== 'self';

  // Only an owner or the admin sets any of this, same as the images themselves.
  fillLevel(section, space, spaceImages.level);
  const useDefault = spaceImages.useDefaultImages !== false;
  const useBox = section.querySelector('[data-use-default]');
  useBox.checked = useDefault;
  useBox.disabled = !canSpaceImages();
  section.querySelector('[data-space-images]').hidden = useDefault;
  section.querySelector('.space-section-hint').textContent = `Pictures for ${space.name} only; unset ones use the defaults.`;

  section.querySelector('[data-group="participant"]').hidden = false;
  section.querySelector('[data-group="character"]').hidden = false;

  for (const slot of section.querySelectorAll('.slot')) {
    const name = slot.dataset.slot;
    const hasOwn = !!spaceImages.images[name];
    const hasEffective = hasOwn || !!user.images[name];
    const img = slot.querySelector('img');
    img.hidden = !hasEffective;
    if (hasEffective) img.src = `/img/${encodeURIComponent(user.key)}/${name}?space=${encodeURIComponent(space.id)}&v=${Date.now()}`;
    slot.querySelector('.unset').hidden = hasEffective;
    slot.classList.toggle('set', hasOwn);
    slot.querySelector('.slot-pick').classList.toggle('still', !canImg(name));
    slot.querySelector('[data-action="slot-clear"]').hidden = !canImg(name) || !hasOwn;
  }
}

// The person's role in one space: a switch of the three levels in that space's own words, once those are read. An owner and the
// admin can do everything everywhere, so they have a line and no switch; on your own profile it only shows which one you have.
function fillLevel(section, space, level) {
  const slot = section.querySelector('[data-level-slot]');
  const label = section.querySelector('[data-level-label]');
  const hint = section.querySelector('[data-level-hint]');
  if (hasOwnerRights(user)) {
    slot.replaceChildren();
    hint.textContent = `${user.hostAdmin ? 'The host admin' : isAdminAccount(user) ? 'The admin' : word('owner', { many: true, cap: true })} can do everything in every ${word('space')}.`;
    return;
  }
  const own = spaceWords.get(space.id);
  if (!own) { hint.textContent = ''; return; }
  label.id = `space-level-label-${space.id}`;
  if (!slot.firstElementChild) {
    slot.innerHTML = segmentedHtml({ id: `space-level-${space.id}`, labelledBy: label.id, choices: levelChoices(own), value: level });
    if (!editingKey) for (const b of slot.querySelectorAll('button')) b.disabled = true;
  }
  pickSegment(slot.firstElementChild, level);
  hint.textContent = `${levelSays(own, level)}${editingKey ? '' : ` Only ${word('owner', { many: true })} can change your role.`}`;
}
// Each space's own words. One that can't be read (closed for set up) reads the environment's.
async function loadSpaceWords() {
  const ids = Object.keys(user.spaces || {}).filter((id) => spacesById.has(id) && !spaceWords.has(id));
  await Promise.all(ids.map(async (id) => {
    const look = await api('GET', `/api/spaces/${encodeURIComponent(id)}/look`).then((r) => r.look, () => null);
    spaceWords.set(id, look ? wordsFrom(look.words) : word);
  }));
  renderSpaceSections();
}

function renderSpaceSections() {
  const userSpaces = user.spaces || {};
  const keep = new Set(Object.keys(userSpaces));
  for (const [spaceId, spaceImages] of Object.entries(userSpaces)) {
    const space = spacesById.get(spaceId);
    if (!space) continue; // a space we don't know about yet (shouldn't happen); skip rather than crash
    const section = $(`section-space-${spaceId}`) || buildSpaceSection(spaceId);
    fillSpaceSection(section, space, spaceImages);
  }
  for (const section of [...$('space-sections').children]) {
    if (keep.has(section.dataset.space)) continue;
    section.remove();
  }
  // The section is there while the person is in a {space}.
  showSection('spaces', $('space-sections').children.length > 0);
}

$('space-sections').addEventListener('change', (event) => {
  const changedId = event.target.closest('.space-section')?.dataset.space;
  if (changedId && event.target.hasAttribute('data-use-default')) {
    const patch = { useDefaultImages: event.target.checked };
    run(async () => {
      user = (await api('PATCH', editingKey ? `/api/users/${user.key}/spaces/${changedId}` : `/api/me/spaces/${changedId}`, patch)).user;
      render();
    });
    return;
  }
  if (event.target.type !== 'file') return;
  const spaceId = event.target.closest('.space-section').dataset.space;
  const slot = event.target.closest('.slot').dataset.slot;
  if (!canImg(slot)) return;
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  run(async () => {
    say(`uploading ${slot}...`);
    user = (await api('PUT', imgApi(slot, spaceId), file, file.type)).user;
    render();
    say('image saved');
  });
});
// Yourself, off a {space} you joined on your own. Coming back is Join while it is open to accounts; else someone has to add you.
async function leaveOwnSpace(spaceId) {
  const space = spacesById.get(spaceId);
  const open = !space.closed && (space.entry === 'accounts' || space.entry === 'guests');
  const back = hasOwnerRights(user) ? 'You can join it again at any time.' : open ? `You can join it again while it is open to all ${word('member', { many: true })}.` : `It is not open now, so ${word('owner', { a: true })} would have to add you again.`;
  const left = await confirmDialog({
    title: `Remove yourself from ${space.name}?`,
    message: `${back} If you are on its call, you leave that too.`,
    action: 'Remove',
    kind: 'destructive',
    run: async () => { // a refusal is read in the dialog
      user = (await api('DELETE', `/api/spaces/${encodeURIComponent(spaceId)}/members/${encodeURIComponent(user.key)}`)).user;
      await loadFeed(); // its calendar address went with it
      render();
    },
  });
  if (left) noticeToast(`You left ${space.name}.`);
}
// A role picked for someone else: it goes at once, as the other things here do. A refusal puts the one they have back.
let levelTurn = 0; // the last pick's number: an earlier answer that comes late draws nothing over it
async function pickLevel(button) {
  const group = button.closest('.mf-switch');
  const spaceId = button.closest('.space-section').dataset.space;
  if (!editingKey || button.disabled || button.getAttribute('aria-checked') === 'true') return;
  pickSegment(group, button.dataset.value);
  levelTurn += 1;
  const turn = levelTurn;
  await run(async () => {
    try {
      const answer = await api('PATCH', `/api/users/${user.key}/spaces/${spaceId}`, { level: button.dataset.value });
      if (turn === levelTurn) user = answer.user;
    } finally {
      if (turn === levelTurn) render();
    }
  });
}
$('space-sections').addEventListener('click', async (event) => {
  const part = event.target.closest('[data-level-slot] .mf-switch-btn');
  if (part) { pickLevel(part); return; }
  const remove = event.target.closest('[data-action="space-remove"]');
  if (remove && !editingKey) return leaveOwnSpace(remove.closest('.space-section').dataset.space);
  if (remove) {
    const section = remove.closest('.space-section');
    const name = section.querySelector('.space-section-title').textContent;
    if (!await confirmDialog({ title: `Remove ${user.displayName} from ${name}?`, message: `They can be added back on the ${word('space')}'s ${word('member', { many: true, cap: true })} tab.`, action: 'Remove', kind: 'destructive' })) return;
    run(async () => {
      user = (await api('DELETE', `/api/spaces/${section.dataset.space}/members/${user.key}`)).user;
      render();
    });
    return;
  }
  const button = event.target.closest('[data-action="slot-clear"]');
  if (!button) return;
  const spaceId = button.closest('.space-section').dataset.space;
  const slot = button.closest('.slot').dataset.slot;
  if (!canImg(slot)) return;
  run(async () => {
    user = (await api('DELETE', imgApi(slot, spaceId))).user;
    render();
  });
});

// --- portrait: self-service, or an admin overriding it for someone else ----
// Nothing on a user's account is admin-proof, this photo included -- an
// admin editing someone else's profile can replace or clear it exactly like
// their own, via the same per-user image route every other slot already uses.

$('portrait-file').addEventListener('change', async () => {
  const file = $('portrait-file').files[0];
  if (!file) return;
  try {
    say('uploading...');
    if (editingKey) user = (await api('PUT', `/api/users/${user.key}/images/profile`, file, file.type)).user;
    else { await api('PUT', '/api/me/images/profile', file, file.type); await reload(); }
    render();
    say('image saved');
  } catch (err) {
    say(err.message, true);
  }
  $('portrait-file').value = '';
});

$('portrait-clear').addEventListener('click', async () => {
  try {
    if (editingKey) user = (await api('DELETE', `/api/users/${user.key}/images/profile`)).user;
    else { await api('DELETE', '/api/me/images/profile'); await reload(); }
    render();
    say('image removed');
  } catch (err) {
    say(err.message, true);
  }
});

// A background from a file the person chose or a pre-made one from the library.
async function saveBackground(file) {
  try {
    say('uploading...');
    if (editingKey) user = (await api('PUT', `/api/users/${user.key}/images/background`, file, file.type)).user;
    else { await api('PUT', '/api/me/images/background', file, file.type); await reload(); }
    render();
    notifyLiveCallPrefs();
    say('image saved');
  } catch (err) {
    say(err.message, true);
  }
}
$('background-file').addEventListener('change', async () => {
  const file = $('background-file').files[0];
  if (!file) return;
  await saveBackground(file);
  $('background-file').value = '';
});
$('background-library').addEventListener('click', async () => {
  const file = await pickBackground({ title: editingKey ? 'Choose their background' : 'Choose your background' });
  if (file) await saveBackground(file);
});

$('background-clear').addEventListener('click', async () => {
  try {
    if (editingKey) user = (await api('DELETE', `/api/users/${user.key}/images/background`)).user;
    else { await api('DELETE', '/api/me/images/background'); await reload(); }
    render();
    notifyLiveCallPrefs();
    say('image removed');
  } catch (err) {
    say(err.message, true);
  }
});

// --- call settings: mic/camera processing, applied wherever this account
// joins a call from. Saves as you change it, debounced (and accumulated
// across fields) so dragging a slider doesn't fire a request per tick.

let pendingCallPrefs = {};
let callPrefsTimer = 0;
function patchCallPrefs(patch) {
  Object.assign(pendingCallPrefs, patch);
  clearTimeout(callPrefsTimer);
  callPrefsTimer = setTimeout(async () => {
    const body = pendingCallPrefs;
    pendingCallPrefs = {};
    try {
      if (editingKey) user.callPrefs = (await api('PATCH', `/api/users/${user.key}/call-prefs`, body)).callPrefs;
      else user.callPrefs = (await api('PATCH', '/api/me/call-prefs', body)).callPrefs;
      notifyLiveCallPrefs(body);
      sayField($('call-prefs-status'), 'saved');
    } catch (err) {
      sayField($('call-prefs-status'), err.message, true);
    }
  }, 500);
}
$('cp-gain').addEventListener('input', (e) => {
  $('cp-gain-value').textContent = `${e.target.value}%`;
  patchCallPrefs({ gain: Number(e.target.value) });
});
$('cp-gate').addEventListener('input', (e) => {
  $('cp-gate-value').textContent = e.target.value !== '0' ? e.target.value : 'off';
  patchCallPrefs({ gate: Number(e.target.value) });
});
for (const id of ['noise', 'echo', 'agc', 'mirror']) {
  $(`cp-${id}`).addEventListener('change', (e) => patchCallPrefs({ [id]: e.target.checked }));
}
// Talking and Background style are segmented switches (a choice of a few): a press picks and saves.
function segmentPicked(group, save) {
  group.addEventListener('click', (e) => {
    const b = e.target.closest('[data-value]');
    if (!b || b.getAttribute('aria-checked') === 'true') return;
    pickSegment(group, b.dataset.value);
    save(b.dataset.value);
  });
}
segmentPicked($('cp-talk-mode'), (v) => patchCallPrefs({ ptt: v === 'ptt' }));
$('cp-quality').addEventListener('change', (e) => patchCallPrefs({ quality: Number(e.target.value) }));
$('cp-screen-quality').addEventListener('change', (e) => patchCallPrefs({ screenQuality: e.target.value }));
segmentPicked($('cp-background'), (v) => patchCallPrefs({ background: v }));
$('cp-master-volume').addEventListener('input', (e) => {
  $('cp-volume-value').textContent = `${e.target.value}%`;
  patchCallPrefs({ masterVolume: Number(e.target.value) });
});

// --- hotkeys: click a button, then press the combo you want -------------
// Escape or clicking away cancels without changing anything; any other key
// (with or without modifiers) is captured as soon as it lands, since a
// bare modifier alone isn't a usable combo yet.

function startHotkeyCapture(btn, prefKey) {
  btn.textContent = 'Press a key…';
  btn.classList.add('recording');
  const onKeyDown = (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape') { stop(); return; }
    const combo = comboFromEvent(event);
    if (!combo) return; // only a modifier so far -- keep waiting
    user.callPrefs[prefKey] = combo;
    patchCallPrefs({ [prefKey]: combo });
    stop();
  };
  const onBlur = () => stop();
  function stop() {
    document.removeEventListener('keydown', onKeyDown, true);
    btn.removeEventListener('blur', onBlur);
    btn.classList.remove('recording');
    btn.textContent = formatHotkey(user.callPrefs[prefKey]);
  }
  document.addEventListener('keydown', onKeyDown, true);
  btn.addEventListener('blur', onBlur);
  btn.focus();
}
for (const [id, prefKey] of [['cp-mute-key', 'muteKey'], ['cp-ptt-key', 'pttKey'], ['cp-cam-key', 'camKey']]) {
  $(id).addEventListener('click', () => startHotkeyCapture($(id), prefKey));
}

// --- calendar feed (plan-google-calendar.md, Part 1) ----------------------
// A private address a calendar app (Google, Apple, Outlook) reads to show the events this person can see. The server
// keeps only its hash, so the address is shown once, right after it is made; a lost one is replaced with a new one.
// An owner looking at someone sees whether they have one, and can turn it off, never the address.

// "3 hours ago", "yesterday", or a date for anything older than a week.
function timeAgo(iso) {
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return '';
  const minutes = Math.round((Date.now() - then) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  return `on ${dayOf(iso)}`;
}
const dayOf = (iso) => new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
const readWhen = (readAt) => (readAt ? `last read ${timeAgo(readAt)}` : 'not read yet');
const lastRead = (readAt) => { const t = readWhen(readAt); return `${t[0].toUpperCase()}${t.slice(1)}.`; };

// A reason the server sends, as a line: when it ends "Turn it on in <Module>'s configuration." (an owner's), the module's
// name is the link to its tab on Manage > Modules, where the switch is.
function reasonInto(el, reason, module = feed && feed.module) {
  el.textContent = '';
  if (!reason) return;
  const tail = module ? `Turn it on in ${module.name}'s configuration.` : '';
  if (!tail || !reason.endsWith(tail)) { el.textContent = reason; return; }
  const a = document.createElement('a');
  a.href = `/admin#modules/${encodeURIComponent(module.id)}`;
  a.textContent = module.name;
  el.append(reason.slice(0, -tail.length), 'Turn it on in ', a, "'s configuration.");
}

// One address's row (Everything, or a space's): the pill, Last read, its hint, its reason and its buttons. `address` is
// { allowed, reason, on, made, readAt }; `parts` names the row's elements; `editing` is an owner looking at someone's.
function fillAddress(parts, address, { editing, hint = '', place, whyAll = '' }) {
  const { on, allowed } = address;
  parts.state.textContent = on ? 'on' : 'off';
  if (on) parts.state.dataset.tone = 'ok'; else delete parts.state.dataset.tone;
  parts.read.textContent = on ? `Made ${dayOf(address.made)}. ${lastRead(address.readAt)}` : '';
  parts.row.classList.toggle('disabled', !editing && !allowed && !on);
  if (parts.hint) {
    parts.hint.textContent = editing ? '' : hint;
    parts.hint.hidden = editing || !hint;
  }
  // Why it can't be used, in place. An address kept while the switch is off says so, with Turn off still offered; one
  // kept for another reason (the module off) names that reason, the row's own or the section's, never none. A row that is
  // off says its own reason unless the section's line above already says it for every row.
  const cause = address.reason || whyAll;
  const why = editing || allowed ? ''
    : on && !feed.switches.addresses ? `Private addresses are off in ${place} for now, so this address does not work.`
      : on ? (cause ? `${cause} This address does not work for now.` : 'This address does not work for now.') : whyAll ? '' : address.reason || '';
  reasonInto(parts.reason, why);
  parts.reason.hidden = !why;
  parts.make.hidden = editing || on || !allowed;
  parts.renew.hidden = editing || !on || !allowed;
  parts.off.hidden = editing || !on;
  if (parts.ownerOff) parts.ownerOff.hidden = !editing || !on;
}

const everythingParts = () => ({
  row: $('feed-row'), state: $('feed-row-state'), read: $('feed-row-read'), hint: $('feed-everything-hint'), reason: $('feed-state'),
  make: $('feed-make'), renew: $('feed-new'), off: $('feed-off'), ownerOff: $('feed-row-off'), status: $('feed-status'),
});
const spaceParts = (row) => ({
  row, state: row.querySelector('[data-state]'), read: row.querySelector('[data-read]'), hint: row.querySelector('[data-hint]'), reason: row.querySelector('[data-reason]'),
  make: row.querySelector('[data-action="make"]'), renew: row.querySelector('[data-action="new"]'), off: row.querySelector('[data-action="off"]'), ownerOff: row.querySelector('[data-action="owner-off"]'), status: row.querySelector('[data-status]'),
});
const ICON_ID = /^[a-z0-9-]{1,40}$/;
function buildAddressRow(spaceId) {
  const row = $('address-row-template').content.firstElementChild.cloneNode(true);
  row.dataset.space = spaceId;
  // An owner's Turn off, beside the person's own buttons (shown by fillAddress).
  const ownerOff = document.createElement('button');
  ownerOff.type = 'button';
  ownerOff.className = 'btn btn-small btn-danger';
  ownerOff.dataset.action = 'owner-off';
  ownerOff.textContent = 'Turn off';
  ownerOff.hidden = true;
  row.querySelector('.address-actions').insertBefore(ownerOff, row.querySelector('[data-status]'));
  return row;
}

// The space rows, in the order the server (or, for an owner editing someone, their spaces) gives them. Each keeps its
// row across draws, so focus and a row's status stay.
function renderAddressRows(rows, editing, place, whyAll = '') {
  const list = $('address-list');
  const keep = new Set();
  rows.forEach(({ id, name, icon, address, hint }, i) => {
    keep.add(id);
    let row = list.querySelector(`[data-space="${CSS.escape(id)}"]`);
    if (!row) row = buildAddressRow(id);
    if (list.children[i + 1] !== row) list.insertBefore(row, list.children[i + 1] || null);
    row.querySelector('.address-name').textContent = name;
    const iconEl = row.querySelector('.address-icon');
    iconEl.className = `fa-solid fa-${ICON_ID.test(icon || '') ? icon : 'folder'} fa-fw address-icon`;
    const parts = spaceParts(row);
    parts.make.setAttribute('aria-label', `Make an address for ${name}`);
    parts.renew.setAttribute('aria-label', `New address for ${name}`);
    parts.off.setAttribute('aria-label', `Turn off the address for ${name}`);
    parts.ownerOff.setAttribute('aria-label', `Turn off the address for ${name}`);
    fillAddress(parts, address, { editing, hint, place, whyAll });
  });
  for (const row of [...list.querySelectorAll('[data-space]')]) if (!keep.has(row.dataset.space)) row.remove();
}

// The row the address just made belongs to, holding #feed-made. Nothing shows the address but this box.
function placeFeedMade(on) {
  const box = $('feed-made');
  box.hidden = !on;
  $('feed-url').textContent = on ? feedUrl : '';
  if (!on) return;
  const row = feedUrlFor === 'everything' ? $('feed-row') : $('address-list').querySelector(`[data-space="${CSS.escape(feedUrlFor)}"]`);
  if (row && box.parentElement !== row) row.appendChild(box);
}

function renderFeed(editing) {
  const section = $('section-feed');
  const place = environmentName() || `this ${word('environment')}`;
  $('calendars-intro').hidden = editing; // written to the person themselves
  if (editing) {
    // Someone else's, for an owner: each address on or off and when it was last read, with Turn off. Never the address.
    const theirs = user.calendarFeed || { on: false, made: null, readAt: null };
    const spaces = Object.entries(user.spaces || {}).filter(([id]) => spacesById.has(id)).map(([id, s]) => ({ id, name: spacesById.get(id).name, icon: spaceIconId(spacesById.get(id)), address: s.calendarFeed || { on: false } }));
    const holds = theirs.on || spaces.some((s) => s.address.on);
    section.hidden = !(feedsAllowed || holds);
    if (section.hidden) return;
    $('feed-hint').textContent = 'Whether each is on; you can turn one off.';
    $('feed-why').hidden = true;
    fillAddress(everythingParts(), { ...theirs, allowed: feedsAllowed }, { editing, place });
    renderAddressRows(spaces, editing, place);
    placeFeedMade(false);
    return;
  }
  // Your own: shown when you may make one, while you still have one, or while the server says why you can't.
  const { everything, spaces, reasons } = feed || {};
  const holds = Boolean(feed) && (everything.on || spaces.some((s) => s.address.on));
  section.hidden = !feed || !(everything.allowed || spaces.some((s) => s.address.allowed) || holds || reasons.addresses);
  if (section.hidden) return;
  $('feed-hint').textContent = 'Events from here, in your own calendar app.';
  // The environment's reason once, above the rows, when it stops every address; a kept address still says so on its row.
  const whyAll = !everything.allowed && everything.reason && spaces.every((s) => !s.address.allowed) ? everything.reason : '';
  reasonInto($('feed-why'), whyAll);
  $('feed-why').hidden = !whyAll;
  const everythingHint = spaces.length
    ? `Every event you can see in ${place}: its own and those of your ${word('space', { many: true })}, in one calendar.`
    : `Every event you can see in ${place}, in one calendar.`;
  fillAddress(everythingParts(), everything, { editing, hint: everythingHint, place, whyAll });
  renderAddressRows(spaces.map((s) => ({
    ...s,
    hint: everything.on && s.address.allowed ? `Your everything address already holds this ${word('space')}, so you only need one of them.` : s.address.allowed ? `${s.name}'s events only, as their own calendar.` : '',
  })), editing, place, whyAll);
  placeFeedMade(Boolean(feedUrl) && (feedUrlFor === 'everything' ? everything.on : spaces.some((s) => s.id === feedUrlFor && s.address.on)));
}

// Whether the Calendars tab is offered: the Calendar is on and an owner has turned on a switch (or you are an owner, who
// is told where to), or you still hold an address or an other calendar. An owner editing someone: while the environment
// allows addresses or they hold one. Not a guest's, who has no Profile.
// It is also the Calendar module's tab (#263): shown too while the Calendar is on and has settings of your own.
function calendarsTabShown() {
  if (editingKey) return !$('section-feed').hidden;
  if (calendarModule()) return true;
  if (!feed) return Boolean(external && (external.calendars.length || external.allowed));
  const holds = feed.everything.on || feed.spaces.some((s) => s.address.on) || Boolean(external && external.calendars.length);
  const on = feed.module?.on && (feed.switches.addresses || feed.switches.otherCalendars || hasOwnerRights(user));
  return Boolean(holds || on);
}
function renderCalendarsTab() {
  const shown = calendarsTabShown();
  // Named as this environment shows the Calendar (its display name), else as before; the place moves off it when it goes.
  const m = calendarModule();
  const name = (m && m.name) || (feed && feed.module && feed.module.name) || 'Calendars';
  place.setLabel('calendars', name);
  const title = place.section('calendars')?.querySelector('.sdk-place-title');
  if (title && title.textContent !== name) title.textContent = name;
  // The line about calendars coming in and going out only above those groups.
  if (!editingKey) $('calendars-intro').hidden = $('section-external').hidden && $('section-feed').hidden;
  showSection('calendars', shown);
}

async function loadFeed() {
  if (editingKey) {
    // Whether the environment allows feeds decides if an owner sees the rows for someone without one.
    try { feedsAllowed = (await api('GET', '/api/settings')).settings?.calendarFeeds === true; } catch { feedsAllowed = false; }
    return;
  }
  const seq = ++feedSeq;
  try {
    const got = await api('GET', '/api/me/calendars');
    if (seq !== feedSeq) return false;
    // The address shown once is shown only while it is still the one in use (not turned off or replaced elsewhere).
    if (feedUrl) {
      const was = feedUrlFor === 'everything' ? feed?.everything : feed?.spaces.find((s) => s.id === feedUrlFor)?.address;
      const now = feedUrlFor === 'everything' ? got.everything : got.spaces.find((s) => s.id === feedUrlFor)?.address;
      if (!(now && now.on && was && now.made === was.made)) { feedUrl = ''; feedUrlFor = ''; }
    }
    feed = got;
    return true;
  } catch {
    return false; // a later read that fails keeps what was shown; a first one shows no section, as before
  }
}
// As Other calendars below: the owner's switch (Private addresses) is flipped on Calendar's Configure page, in another tab
// or in this one and then Back, so read again whenever the page shows again; one read at a time, and an answer older
// than what is shown (a read or a change made here came since) is dropped.
let feedSeq = 0;
let feedReading = false;
function refreshFeed() {
  if (editingKey || !feed || feedReading || document.visibilityState !== 'visible') return;
  feedReading = true;
  loadFeed().then((fresh) => {
    if (!fresh) return;
    const section = $('section-feed');
    const had = section.contains(document.activeElement) ? document.activeElement : null;
    renderFeed(false);
    renderCalendarsTab();
    // Focus on a button this answer hid goes to its row's first button still shown, else the section's.
    if (had && had.closest('[hidden]')) (had.closest('.address-row')?.querySelector('.row button:not([hidden])') || section.querySelector('.row button:not([hidden])'))?.focus();
  }).finally(() => { feedReading = false; });
}
document.addEventListener('visibilitychange', refreshFeed);
window.addEventListener('pageshow', (event) => { if (event.persisted) refreshFeed(); });

// Makes an address (Everything, or a space's), replacing any old one: the server answers it once.
async function makeFeed(spaceId = '') {
  const made = await api('POST', spaceId ? `/api/me/spaces/${encodeURIComponent(spaceId)}/feed` : '/api/me/feed', {});
  feedSeq += 1; // a read in flight is older than this
  feedUrl = made.url;
  feedUrlFor = spaceId || 'everything';
  const fresh = { on: true, made: made.made, readAt: null };
  if (spaceId) feed = { ...feed, spaces: feed.spaces.map((s) => (s.id === spaceId ? { ...s, address: { ...s.address, ...fresh } } : s)) };
  else feed = { ...feed, everything: { ...feed.everything, ...fresh } };
  render();
  $('feed-copy').focus();
}
async function turnOffFeed(spaceId = '') {
  await api('DELETE', spaceId ? `/api/me/spaces/${encodeURIComponent(spaceId)}/feed` : '/api/me/feed');
  if (feedUrlFor === (spaceId || 'everything')) { feedUrl = ''; feedUrlFor = ''; }
  const gone = { on: false, made: null, readAt: null };
  if (spaceId) feed = { ...feed, spaces: feed.spaces.map((s) => (s.id === spaceId ? { ...s, address: { ...s.address, ...gone } } : s)) };
  else feed = { ...feed, everything: { ...feed.everything, ...gone } };
  await loadFeed(); // the switch may have moved meanwhile
  render();
}
$('feed-make').addEventListener('click', () => run(async () => {
  await makeFeed();
  sayField($('feed-status'), 'address made');
}, $('feed-status')));
$('feed-new').addEventListener('click', () => run(async () => {
  if (!await confirmDialog({ title: 'Make a new address?', message: 'The old address stops working. Add the new one in Google again.', action: 'Make new', kind: 'destructive' })) return;
  await makeFeed();
  sayField($('feed-status'), 'new address made');
}, $('feed-status')));
$('feed-off').addEventListener('click', () => run(async () => {
  if (!await confirmDialog({ title: 'Turn off your everything address?', message: 'It stops working, and your calendar app stops getting new events.', action: 'Turn off', kind: 'destructive' })) return;
  await turnOffFeed();
  sayField($('feed-status'), 'address turned off');
}, $('feed-status')));
$('feed-copy').addEventListener('click', () => copy(feedUrl, $('feed-status')));
// An owner turning off someone's everything address.
$('feed-row-off').addEventListener('click', () => run(async () => {
  if (!await confirmDialog({ title: `Turn off ${user.displayName}'s everything address?`, message: 'It stops working. They can make a new one.', action: 'Turn off', kind: 'destructive' })) return;
  await api('DELETE', `/api/users/${user.key}/feed`);
  await reload();
  render();
  sayField($('feed-status'), 'address turned off');
  focusAfterTurnOff($('feed-row'));
}, $('feed-status')));
// Focus after Turn off hid the button it was on: the row's next shown button, else the row itself (focusable by script).
function focusAfterTurnOff(row) {
  const next = row.querySelector('.row button:not([hidden])');
  if (next) { next.focus(); return; }
  row.tabIndex = -1;
  row.focus();
}
// A space's row: the person's own buttons, or an owner's Turn off.
$('address-list').addEventListener('click', (event) => {
  const button = event.target.closest('[data-action]');
  const row = button?.closest('[data-space]');
  if (!button || !row) return;
  const spaceId = row.dataset.space;
  const name = row.querySelector('.address-name').textContent;
  const status = row.querySelector('[data-status]');
  run(async () => {
    if (button.dataset.action === 'make') {
      await makeFeed(spaceId);
      sayField(row.querySelector('[data-status]'), 'address made');
    } else if (button.dataset.action === 'new') {
      if (!await confirmDialog({ title: `Make a new address for ${name}?`, message: 'The old address stops working. Add the new one in Google again.', action: 'Make new', kind: 'destructive' })) return;
      await makeFeed(spaceId);
      sayField(row.querySelector('[data-status]'), 'new address made');
    } else if (button.dataset.action === 'off') {
      if (!await confirmDialog({ title: `Turn off your address for ${name}?`, message: 'It stops working, and your calendar app stops getting new events.', action: 'Turn off', kind: 'destructive' })) return;
      await turnOffFeed(spaceId);
      sayField(row.querySelector('[data-status]'), 'address turned off');
    } else if (button.dataset.action === 'owner-off' && editingKey) {
      if (!await confirmDialog({ title: `Turn off ${user.displayName}'s address for ${name}?`, message: 'It stops working. They can make a new one.', action: 'Turn off', kind: 'destructive' })) return;
      await api('DELETE', `/api/users/${user.key}/spaces/${encodeURIComponent(spaceId)}/feed`);
      await reload();
      render();
      sayField(row.querySelector('[data-status]'), 'address turned off');
      focusAfterTurnOff(row);
    }
  }, status);
});

// --- other calendars (plan-google-calendar.md, Part 2) ----------------------
// Your own calendars elsewhere (Google's, say), added by their private address: their events show in the calendar, read
// only and only to you. The server keeps the address sealed and never answers it again, so a row shows its host only.
// Shown while the environment allows them, while you still have some (to remove them when it no longer does), and while
// the server says why they can't be used here (`why`: the switch, or the module to approve, turn on, update or install).
// When it can't be used it always says why: never just its title.
const MAX_EXTERNAL = 5;
let externalSeq = 0; // counts reads and changes made here: an answer whose number is no longer the latest is older than what is shown
let externalReading = false; // a read on coming back to the page is in flight
const externalRows = new Map(); // calendar id -> its row's parts, kept across draws so focus and a row's status stay
const rowReading = new Set(); // calendars whose Refresh is running

// Why something failed, in plain words: the server's own sentence when it sent one, never the browser's ("Failed to fetch").
function failure(err) {
  if (err && err.serverSaid) return err.message;
  if (err && err.status) return `the server answered ${err.status}`;
  if (!err || err instanceof TypeError) return 'the server didn\'t answer';
  return err.message;
}

// An owner's reason ends "Turn it on in <Module>'s configuration." (plan-space-calendars.md, section 4): the module's name
// becomes the link to its Configure page, as the address rows draw it (reasonInto). Only once the addresses are known.
function linkConfigure(el, why) {
  const module = typeof feed !== 'undefined' && feed ? feed.module : null;
  const tail = module ? `Turn it on in ${module.name}'s configuration.` : '';
  if (!tail || !why.endsWith(tail)) return;
  const rest = el.textContent.slice(why.length);
  reasonInto(el, why, module);
  if (rest) el.append(rest);
}
// One calendar's row, made once; externalFill() writes what it says.
function externalRow(id) {
  const row = document.createElement('li');
  row.className = 'external-row';
  row.dataset.id = id;
  const what = document.createElement('div');
  what.className = 'external-what';
  const name = document.createElement('strong');
  const host = document.createElement('span');
  host.className = 'sdk-card-sub';
  const state = document.createElement('span');
  what.append(name, host, state);
  const actions = document.createElement('div');
  actions.className = 'row external-actions';
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'btn btn-small btn-danger';
  remove.dataset.remove = id;
  remove.textContent = 'Remove';
  actions.append(remove);
  const status = document.createElement('span');
  status.className = 'status external-row-status';
  status.setAttribute('role', 'status');
  row.append(what, actions, status);
  return { row, name, host, state, actions, refresh: null, remove, status };
}
// Writes a row's words, touching only what changed.
function externalFill(parts, c) {
  const put = (el, prop, value) => { if (el[prop] !== value) el[prop] = value; };
  put(parts.name, 'textContent', c.name);
  put(parts.host, 'textContent', c.host || 'address unreadable');
  put(parts.state, 'className', c.error ? 'external-state error' : 'external-state sdk-card-sub');
  put(parts.state, 'textContent', c.error || (c.readAt ? `Read ${timeAgo(c.readAt)}` : 'Not read yet'));
  parts.remove.setAttribute('aria-label', `Remove ${c.name}`);
  if (external.allowed && !parts.refresh) {
    const refresh = document.createElement('button');
    refresh.type = 'button';
    refresh.className = 'btn btn-small';
    refresh.dataset.refresh = c.id;
    refresh.textContent = 'Refresh';
    parts.actions.insertBefore(refresh, parts.remove);
    parts.refresh = refresh;
  } else if (!external.allowed && parts.refresh) {
    const had = document.activeElement === parts.refresh;
    parts.refresh.remove();
    parts.refresh = null;
    if (had) parts.remove.focus();
  }
  if (parts.refresh) {
    parts.refresh.setAttribute('aria-label', `Refresh ${c.name}`);
    put(parts.refresh, 'disabled', rowReading.has(c.id));
  }
}

function renderExternal(editing) {
  const section = $('section-external');
  const calendars = (external && external.calendars) || [];
  section.hidden = editing || !external || !(external.allowed || calendars.length || external.why);
  // The Calendars tab's opening line, only above its sections (the tab can hold the Calendar's settings alone, #263).
  if (!editing) $('calendars-intro').hidden = section.hidden && $('section-feed').hidden;
  if (section.hidden) return;
  const place = environmentName() || `this ${word('environment')}`;
  $('external-hint').textContent = 'Their events show in your Calendar, only to you.';
  $('external-off').hidden = external.allowed;
  $('external-off').textContent = external.allowed ? ''
    : [external.why || `Other calendars are off in ${place} for now.`, calendars.length ? 'Until then their events do not show. You can still remove them.' : ''].filter(Boolean).join(' ');
  if (!external.allowed) linkConfigure($('external-off'), external.why || '');
  const list = $('external-list');
  list.hidden = !calendars.length;
  // Each calendar keeps its row: only what changed is written, and a row moves only when its place changed.
  const gone = new Set(externalRows.keys());
  calendars.forEach((c, i) => {
    gone.delete(c.id);
    if (!externalRows.has(c.id)) externalRows.set(c.id, externalRow(c.id));
    const parts = externalRows.get(c.id);
    externalFill(parts, c);
    if (list.children[i] !== parts.row) list.insertBefore(parts.row, list.children[i] || null);
  });
  for (const id of gone) {
    externalRows.get(id).row.remove();
    externalRows.delete(id);
  }
  const full = calendars.length >= MAX_EXTERNAL;
  $('external-add').hidden = !external.allowed || (full && !externalBusy);
  $('external-full').hidden = !external.allowed || !full;
}

// The server's answer decides (`allowed`, as its routes check it). One that could not be read says so in the section
// rather than hiding it; on a later read, what was shown stays. Answers whether it took the answer: not when a newer
// read or a change made here came since, so an older answer never replaces a newer one.
async function loadExternal() {
  if (editingKey) return false;
  const seq = ++externalSeq;
  try {
    const got = await api('GET', '/api/me/external-calendars');
    if (seq !== externalSeq) return false;
    external = got;
    return true;
  } catch (err) {
    if (external || seq !== externalSeq) return false;
    external = { allowed: false, why: `Your other calendars could not be loaded (${failure(err)}). Reload the page to try again.`, calendars: [] };
    return true;
  }
}
// Approving the module or turning the switch on happens in Manage, in another tab or in this one and then Back (which
// can bring the page back as it was). Read again whenever the page shows again, so it never keeps the first answer;
// one read at a time.
function refreshExternal() {
  if (editingKey || !external || externalBusy || externalReading || document.visibilityState !== 'visible') return;
  externalReading = true;
  loadExternal().then((fresh) => { if (fresh) renderExternal(false); }).finally(() => { externalReading = false; });
}
document.addEventListener('visibilitychange', refreshExternal);
window.addEventListener('pageshow', (event) => { if (event.persisted) refreshExternal(); });

// Add: the server reads the address first (up to 15 seconds) and keeps it only when it could be read.
function externalBusyState(on) {
  externalBusy = on;
  $('external-add').setAttribute('aria-busy', String(on));
  for (const id of ['external-name', 'external-url', 'external-add-btn']) $(id).disabled = on;
  $('external-add-btn').textContent = on ? 'Reading…' : 'Add';
}
$('external-add').addEventListener('submit', (e) => {
  e.preventDefault();
  if (externalBusy) return;
  const status = $('external-status');
  const url = $('external-url').value.trim();
  if (!url) {
    sayField(status, 'Paste the calendar’s address.', true);
    $('external-url').focus();
    return;
  }
  externalBusyState(true);
  status.classList.remove('error');
  status.textContent = 'Reading the calendar. This can take up to 15 seconds.';
  run(async () => {
    try {
      const { calendar } = await api('POST', '/api/me/external-calendars', { name: $('external-name').value.trim(), url });
      externalSeq += 1; // a read in flight is older than this
      external.calendars = [...external.calendars.filter((c) => c.id !== calendar.id), calendar];
      $('external-name').value = '';
      $('external-url').value = '';
      externalBusyState(false);
      renderExternal(false);
      sayField(status, `${calendar.name} added`);
      (external.calendars.length >= MAX_EXTERNAL ? $('external-list').querySelector(`[data-remove="${CSS.escape(calendar.id)}"]`) : $('external-name'))?.focus();
    } catch (err) {
      externalBusyState(false);
      renderExternal(false);
      throw err; // said by run(), in plain words
    }
  }, status);
});
// A calendar's own status line, on its row.
const rowStatus = (id) => externalRows.get(id)?.status;
$('external-list').addEventListener('click', (e) => {
  const refresh = e.target.closest('[data-refresh]');
  const remove = e.target.closest('[data-remove]');
  const button = refresh || remove;
  if (!button || button.disabled) return;
  const id = button.dataset.refresh || button.dataset.remove;
  const calendar = external.calendars.find((c) => c.id === id);
  if (!calendar) return;
  const status = rowStatus(id);
  if (refresh) {
    rowReading.add(id);
    refresh.disabled = true;
    status.classList.remove('error');
    status.textContent = 'Reading…';
    // Whatever comes back is said on this calendar's own row (looked up again: it may have been removed meanwhile),
    // never in the section's line under Add: a 429 (read less than a minute ago) included.
    api('POST', `/api/me/external-calendars/${encodeURIComponent(id)}/refresh`, {}).then((got) => {
      rowReading.delete(id);
      externalSeq += 1; // a read in flight is older than this
      // Focus back on Refresh when it was there (a disabled button can drop it to the page).
      const wasHere = [externalRows.get(id)?.refresh, document.body, null].includes(document.activeElement);
      external.calendars = external.calendars.map((c) => (c.id === id ? got.calendar : c));
      renderExternal(false);
      if (wasHere) externalRows.get(id)?.refresh?.focus();
      const said = rowStatus(id);
      if (said) sayField(said, got.calendar.error ? 'could not be read' : 'read now', Boolean(got.calendar.error));
    }, (err) => {
      rowReading.delete(id);
      const again = externalRows.get(id)?.refresh;
      if (again) again.disabled = false;
      const said = rowStatus(id);
      if (said) sayField(said, failure(err), true);
    });
    return;
  }
  run(async () => {
    if (!await confirmDialog({ title: `Remove ${calendar.name}?`, message: 'Its events stop showing, and its address is deleted here.', action: 'Remove', kind: 'destructive' })) return;
    await api('DELETE', `/api/me/external-calendars/${encodeURIComponent(id)}`);
    externalSeq += 1; // a read in flight is older than this
    external.calendars = external.calendars.filter((c) => c.id !== id);
    renderExternal(false);
    sayField($('external-status'), `${calendar.name} removed`);
    (external.allowed ? $('external-name') : $('external-list').querySelector('[data-remove]'))?.focus();
  }, status);
});

// --- admin editing someone else -----------------------------------------

// Two-step sign-in on the account: your own to turn on (the enrolment block: scan, confirm, keep the recovery codes) and
// off (a code); an admin editing someone can reset theirs, which signs them out everywhere. A required factor cannot be
// turned off, and one not yet set up is asked for here with the block open. Under the server's admin lockout bypass an
// admin is not asked for a code and can reset their own with the password. Not offered by the server: no row at all.
function renderMfa(editing) {
  $('mfa-row').hidden = !mfaOffered;
  if (!mfaOffered) { $('mfa-block').hidden = true; return; }
  const on = Boolean(user.mfaEnrolled);
  $('mfa-state').textContent = on ? (mfaBypass && !editing ? 'on, bypassed' : 'on') : 'off';
  if (on && !mfaBypass) $('mfa-state').dataset.tone = 'ok'; else delete $('mfa-state').dataset.tone;
  $('mfa-on').hidden = editing || on;
  $('mfa-off').hidden = editing || !on || mfaRequired || mfaBypass;
  // An admin's second factor is not someone else's to reset (the server refuses it): only its own profile offers that.
  const othersAdmin = isAdminAccount(user) && !(me && user.key === me.key);
  $('mfa-reset').hidden = !editing || !on || othersAdmin;
  $('mfa-self-reset').hidden = editing || !on || !mfaBypass;
  // One short line each (the helper rule).
  $('mfa-hint').textContent = editing
    ? (on && othersAdmin ? 'An app code after the password; only they can reset it.'
      : on ? 'Reset signs them out until they set it up again.' : 'A password only.')
    : mfaBypass
      ? (on ? 'The lockout bypass is on, so no code is asked.' : 'The lockout bypass is on; turn it off once you are in.')
      : on
        ? (mfaRequired ? `A code after the password; this ${word('environment')} requires it.` : 'A code from your authenticator app, after the password.')
        : (mfaRequired ? `This ${word('environment')} requires it; set it up now.` : 'A code from an authenticator app, if you want one.');
  if (!editing && !on && mfaRequired && !mfaBypass && $('mfa-block').hidden) $('mfa-on').click();
}
// Your GitHub account: only on your own profile (nobody else reads your link, not an owner editing you). Linked: who, what it
// means, and Unlink (which works even when the server's app is gone). Not linked: Link your GitHub account, and what linking
// does, or the reason it can't be done on this server.
function renderGithub(editing) {
  $('github-row').hidden = editing;
  if (editing) return;
  const linked = Boolean(github);
  $('github-state').textContent = linked ? 'linked' : 'not linked';
  if (linked) $('github-state').dataset.tone = 'ok'; else delete $('github-state').dataset.tone;
  $('github-link').hidden = linked || !githubApp.on;
  $('github-unlink').hidden = !linked;
  $('github-hint').textContent = linked
    ? `Linked as ${github.login}; your GitHub issues show as you.`
    : githubApp.on
      ? 'Then the issues assigned to you on GitHub show as yours.'
      : githubApp.why;
}
$('github-link').addEventListener('click', () => run(async () => {
  const { url } = await api('POST', '/api/me/github');
  // GitHub, then back to this page; framed, a new tab, and coming back reads the link again.
  goToOutsidePage(url, { status: $('github-status'), onReturn: () => run(async () => { await reload(); render(); }, $('github-status')) });
}, $('github-status')));
$('github-unlink').addEventListener('click', () => run(async () => {
  if (!await confirmDialog({ title: 'Unlink your GitHub account?', message: 'Your GitHub assignments show as your GitHub login again from the next pull.', action: 'Unlink', kind: 'destructive' })) return;
  await api('DELETE', '/api/me/github');
  await reload();
  render();
  sayField($('github-status'), 'unlinked');
}, $('github-status')));

$('mfa-self-reset').addEventListener('click', () => {
  mountDisable($('mfa-block'), { disable: '/api/me/mfa/reset', label: 'Reset', password: true, onDone: async () => { await reload(); render(); say('your second factor is reset; set it up again when you are ready'); } });
});
$('mfa-on').addEventListener('click', () => {
  if (!$('mfa-block').hidden) return;
  mountEnrolment($('mfa-block'), { start: '/api/me/mfa/start', enable: '/api/me/mfa/enable', onDone: async () => { await reload(); render(); say('two-step sign-in is on'); } });
});
$('mfa-off').addEventListener('click', () => {
  mountDisable($('mfa-block'), { disable: '/api/me/mfa/disable', label: 'Turn off', onDone: async () => { await reload(); render(); say('two-step sign-in is off'); } });
});
$('mfa-reset').addEventListener('click', () => run(async () => {
  await api('DELETE', `/api/users/${user.key}/mfa`);
  await reload();
  render();
  say(`${user.displayName}'s second factor is reset`);
}, $('status')));

async function run(fn, statusEl) {
  try {
    await fn();
  } catch (err) {
    if (statusEl) sayField(statusEl, failure(err), true);
    else say(failure(err), true); // no line of its own: the page's
  }
}

// What a new password or link ends besides the old one (the server's rule, api-agents.md): everywhere they are signed in, their
// agents' connections, and the set-up agents they connected (an owner's). Said only of someone with agents or owner rights, who
// has more to lose than a sign-in; '' for anyone else.
const signInEnds = () => {
  const agents = (user.agents || []).length > 0;
  const setups = hasOwnerRights(user);
  if (!agents && !setups) return '';
  const own = me && user.key === me.key;
  const lost = agents && setups ? 'Their agents and the set-up agents they connected are' : agents ? 'Their agents are' : 'The set-up agents they connected are';
  return `${own ? 'You are' : 'They are'} signed out everywhere. ${own ? lost.replace('Their', 'Your').replace('they connected', 'you connected') : lost} disconnected too.`;
};
// Taking an owner away asks each time whether the access key is replaced too (Thomas, 2027-01-01): they could see it, and a new one
// breaks every link made with the old. Keeping it is the main answer. Resolves 'keep', 'replace' or false.
const askAccessKey = ({ title, message = '', verb }) => confirmDialog({
  title,
  message: [message, `${word('owner', { many: true, cap: true })} can see the access key. If you replace it, OBS links and the Studio app stop working until you copy the new links.`].filter(Boolean).join('\n\n'),
  choices: [{ id: 'replace', label: `${verb} and replace key`, kind: 'destructive' }, { id: 'keep', label: `${verb}, keep key`, kind: 'final' }],
});
$('account-save').addEventListener('click', () => run(async () => {
  const patch = { displayName: $('e-name').value };
  if (!$('e-login').disabled) patch.login = $('e-login').value; // the admin's sign-in is not changed here
  if (!$('e-role').disabled) patch.role = $('e-role').value;
  const password = $('e-password').value;
  if (password && signInEnds() && !await confirmDialog({ title: `Change the password of ${user.displayName}?`, message: signInEnds(), action: 'Change', kind: 'destructive' })) return;
  if (password) patch.password = password;
  if (user.role === 'owner' && patch.role && patch.role !== 'owner') {
    const key = await askAccessKey({ title: `Stop ${user.displayName} being ${word('owner', { a: true })}?`, verb: 'Change' });
    if (!key) return;
    patch.replaceKey = key === 'replace';
  }
  user = (await api('PATCH', `/api/users/${user.key}`, patch)).user;
  $('e-password').value = '';
  maskPassword('e-password');
  render();
  sayField($('account-status'), 'saved');
}, $('account-status')));

$('account-clear-password').addEventListener('click', () => run(async () => {
  if (!user.link && !await confirmDialog({ title: `${user.displayName} has no personal link. Remove the password anyway?`, message: `Without a password they cannot sign in. ${signInEnds()}`, action: 'Remove', kind: 'destructive' })) return;
  if (user.link && signInEnds() && !await confirmDialog({ title: `Remove the password of ${user.displayName}?`, message: signInEnds(), action: 'Remove', kind: 'destructive' })) return;
  user = (await api('PATCH', `/api/users/${user.key}`, { password: '' })).user;
  render();
  sayField($('account-status'), 'password removed');
}, $('account-status')));

$('link-copy').addEventListener('click', () => copy(user.link, $('account-status')));
$('link-new').addEventListener('click', () => run(async () => {
  if (user.link && !await confirmDialog({ title: 'Regenerate the link?', message: `The old one stops working. ${signInEnds()}`, action: 'Regenerate', kind: 'destructive' })) return;
  if (!user.link && signInEnds() && !await confirmDialog({ title: `Create a personal link for ${user.displayName}?`, message: signInEnds(), action: 'Create', kind: 'destructive' })) return;
  user = (await api('POST', `/api/users/${user.key}/link`)).user;
  render();
  sayField($('account-status'), user.link ? 'new link made' : 'link created');
}, $('account-status')));
$('link-off').addEventListener('click', () => run(async () => {
  if (signInEnds() && !await confirmDialog({ title: `Turn off the link of ${user.displayName}?`, message: signInEnds(), action: 'Turn off', kind: 'destructive' })) return;
  user = (await api('DELETE', `/api/users/${user.key}/link`)).user;
  render();
  sayField($('account-status'), 'link turned off');
}, $('account-status')));

$('other-images').addEventListener('change', (event) => {
  if (event.target.type !== 'file') return;
  const slot = event.target.closest('.slot').dataset.slot;
  const file = event.target.files[0];
  event.target.value = '';
  if (!file || !canImg(slot)) return;
  run(async () => {
    say(`uploading ${slot}...`);
    if (editingKey) user = (await api('PUT', imgApi(slot), file, file.type)).user;
    else { await api('PUT', imgApi(slot), file, file.type); await reload(); }
    render();
    say('image saved');
  });
});
$('other-images').addEventListener('click', (event) => {
  const button = event.target.closest('[data-action="slot-clear"]');
  if (!button) return;
  const slot = button.closest('.slot').dataset.slot;
  if (!canImg(slot)) return;
  run(async () => {
    if (editingKey) user = (await api('DELETE', imgApi(slot))).user;
    else { await api('DELETE', imgApi(slot)); await reload(); }
    render();
  });
});

$('mute-btn').addEventListener('click', () => run(async () => {
  await api('POST', `/api/users/${user.key}/mute`, { muted: true });
  say('muted');
}));
$('kick-btn').addEventListener('click', () => run(async () => {
  if (!await confirmDialog({ title: `Kick ${user.displayName} from the call?`, message: 'They can rejoin.', action: 'Kick', kind: 'destructive' })) return;
  await api('POST', `/api/users/${user.key}/kick`);
  say('kicked');
}));
$('delete-btn').addEventListener('click', () => run(async () => {
  const title = `Delete ${user.displayName}?`;
  const message = `${(user.agents || []).length ? 'Their images, links and agents go with them.' : 'Their images and links go with them.'}${hasOwnerRights(user) ? ' The set-up agents they connected are disconnected too.' : ''}`;
  const sure = user.role === 'owner' ? await askAccessKey({ title, message, verb: 'Delete' }) : await confirmDialog({ title, message, action: 'Delete', kind: 'final' });
  if (!sure) return;
  await api('DELETE', `/api/users/${user.key}${sure === 'replace' ? '?replaceKey=1' : ''}`);
  location.href = '/admin';
}));

// --- a section per module (#263) ----------------------------------------------------------------------------------
// Each module that is on here and has settings of your own gets a section in the Modules group: the Calendar's are in its
// Calendars section, any other module's in a section of its own after it, named as this environment shows the module. Its
// address is the module's id (#research), or module-<id> when that is one of the page's own sections.
const OWN_TABS = ['account', 'signin', 'look', 'pictures', 'spaces', 'connections', 'conference', 'calendars'];
const calendarModule = () => personModules.find((m) => m.id === ((feed && feed.module && feed.module.id) || 'calendar')) || null;
const moduleTabName = (id) => (OWN_TABS.includes(id) ? `module-${id}` : id);

// Draws a module's settings into its group (the group stays hidden when there is nothing to set).
function fillModuleSettings(section, m) {
  const box = section.querySelector('[data-module-settings]');
  return renderModuleSettings(box, { scope: 'person', only: m.id, heading: false }).then(() => { section.hidden = box.hidden; });
}

function buildModuleTabs() {
  const calendar = calendarModule();
  if (calendar) fillModuleSettings($('section-module-calendar'), calendar);
  for (const m of personModules) {
    if (m === calendar || !/^[a-z0-9-]{1,60}$/.test(m.id)) continue;
    const tab = moduleTabName(m.id);
    const section = place.add('modules', { id: tab, label: m.name, icon: ICON_ID.test(m.icon || '') ? m.icon : 'puzzle-piece', lede: `How ${m.name} works for you.` });
    if (!section) continue;
    section.dataset.module = m.id;
    const group = $('module-tab-template').content.firstElementChild.cloneNode(true);
    section.append(group);
    fillModuleSettings(group, m);
  }
}

// --- the settings place (plan-settings-cleanup.md, step 5) ----------------------------------------------------------
// Profile is a settings place (public/settings-place.js): the person's own sections, then the Modules group. Each part's
// markup is in profile.html (#profile-parts) and moves into its section once, so every element keeps its id and listener.
// The address names the section: #account, #signin, #look, #pictures, #spaces, #connections (with &agent=<key>, that agent's
// page, or &add, Add agent), #conference, #calendars (with &space=<id>, the Calendar's menu in a space, plan-space-calendars.md decision 10, on that
// space's row) and a module's id. An address
// that names no section shown (an old one, a module that is off, the conference off) opens the first section.
const SECTIONS = {
  account: { label: 'Account', icon: 'user', lede: () => (editingKey ? 'Their picture, name and role.' : 'Your picture, name and role.') },
  notices: { label: 'Notices', icon: 'bell', lede: () => 'What you are told, and where it reaches you.' },
  signin: { label: 'Sign-in', icon: 'right-to-bracket', lede: () => 'Two-step sign-in and the personal link.' },
  look: { label: 'Look', icon: 'palette', lede: () => 'The colours you see, and your left nav.' },
  pictures: { label: 'Pictures', icon: 'image', lede: () => (editingKey ? 'What OBS and the call show for them.' : 'What OBS and the call show for you.') },
  spaces: { label: () => word('space', { many: true, cap: true }), icon: 'door-open', lede: () => (editingKey ? `Their role and pictures in each ${word('space')}.` : `Your role and pictures in each ${word('space')}.`) },
  connections: { label: 'Connections', icon: 'robot', lede: () => `Let your own AI app work in your ${word('space', { many: true })}.` },
  conference: { label: 'Conference', icon: 'video', lede: () => (editingKey ? 'Their call background.' : 'Your mic and camera, wherever you join.') },
  calendars: { label: 'Calendars', icon: 'calendar-days', lede: () => 'Calendars coming in, and addresses going out.' },
};
const labelOf = (id) => (typeof SECTIONS[id].label === 'function' ? SECTIONS[id].label() : SECTIONS[id].label);
const itemOf = (id, extra = {}) => ({ id, label: labelOf(id), icon: SECTIONS[id].icon, lede: SECTIONS[id].lede(), ...extra });
const place = createSettingsPlace({
  idPrefix: 'profile',
  page: true,
  label: 'Profile',
  groups: [
    { id: 'own', heading: 'Profile', items: ['account', 'notices', 'signin', 'look', 'pictures', 'spaces', 'connections'].map((id) => itemOf(id, { hidden: ['notices', 'look', 'spaces', 'connections'].includes(id) })) },
    { id: 'modules', heading: '', items: [itemOf('conference', { hidden: true }), itemOf('calendars', { hidden: true })] },
  ],
  onSelect: (id) => onSection(id),
});
for (const id of Object.keys(SECTIONS)) {
  const from = document.querySelector(`#profile-parts > [data-part="${id}"]`);
  if (from) place.section(id).append(...from.childNodes);
}
$('profile-parts').remove();
$('profile').prepend(place.el);

// The words of the labels and ledes follow the environment's words and whose profile it is: drawn again once they are in.
function paintPlaceWords() {
  for (const id of Object.keys(SECTIONS)) {
    if (id !== 'calendars') place.setLabel(id, labelOf(id));
    const section = place.section(id);
    if (id !== 'calendars') section.querySelector('.sdk-place-title').textContent = labelOf(id);
    section.querySelector('.sdk-place-lede').textContent = SECTIONS[id].lede();
  }
  place.setHeading('own', editingKey && user ? user.displayName : 'Profile');
  place.setHeading('modules', word('module', { many: true, cap: true }));
}

// What showing a section does: the address follows (#calendars&space=<id> keeps its space while Calendars is shown).
let spaceAsked = null;
let agentAsked = '';
let addAsked = null; // #connections&add: Add agent, '' or the app it starts with (&app=<id>, agent-apps.js); null for neither
let lateAdd = null;
let lateAgent = ''; // the agent an address named before Connections could show
function onSection(id) {
  lateAsk = null; // a section picked (or the fallback) ends the wait for one asked before it could show
  const spaceId = id === 'calendars' ? spaceAsked : null;
  spaceAsked = null;
  const agentKey = id === 'connections' ? agentAsked : '';
  agentAsked = '';
  const adding = id === 'connections' ? addAsked : null;
  addAsked = null;
  const hash = spaceId ? `#calendars&space=${encodeURIComponent(spaceId)}` : agentKey ? agentHash(agentKey) : adding !== null ? addHash(adding) : `#${id}`;
  if (location.hash !== hash) history.replaceState(null, '', hash);
  if (spaceId) {
    const row = $('address-list').querySelector(`[data-space="${CSS.escape(spaceId)}"]`);
    row?.scrollIntoView({ block: 'center' });
    (row?.querySelector('.row button:not([hidden])') || row)?.focus?.();
  }
  if (id === 'connections') showConnections(agentKey, adding);
  else leaveConnections();
}
function openAddress(hash) {
  const [asked, ...rest] = String(hash || '').split('&');
  const extra = new URLSearchParams(rest.join('&'));
  spaceAsked = asked === 'calendars' ? extra.get('space') : null;
  agentAsked = asked === 'connections' ? extra.get('agent') || '' : '';
  addAsked = asked === 'connections' && extra.has('add') ? extra.get('app') || '' : null;
  lateAsk = null;
  const wanted = agentAsked;
  const wantedAdd = addAsked;
  if (!place.select(asked)) {
    agentAsked = '';
    addAsked = null;
    place.select(place.shownIds()[0]);
    lateAgent = wanted;
    lateAdd = wantedAdd;
    lateAsk = asked; // a section that shows once its data is in (Look, Calendars, the spaces) opens then, unless one is picked first
  }
}
// Shows or hides a section; the one the address asked for before it could show opens as it appears.
function showSection(id, on) {
  place.setShown(id, on);
  if (on && lateAsk === id) {
    if (id === 'connections') { agentAsked = lateAgent; addAsked = lateAdd; }
    place.select(id);
  }
}
window.addEventListener('hashchange', () => openAddress(location.hash.slice(1)));

// --- Connections: your own agents (plan-agent-owners.md, step 5; plan-connect-ai.md, decision 1) ------------------------------------
// A list of your agents, each a row with its state that opens its page in place (agent-page.js, the piece Manage > Agents mounts too),
// and Add agent (agent-add.js, the same). Your own profile only, and only while agents are on (agents-on.js). #connections&agent=<key> is
// one agent's page and #connections&add is Add agent (&app=<id> with that app chosen). With no agents yet it is an example and a row for
// each app instead (agent-add.js). While agents are off here, an owner's says so and where to turn them on; anyone else has no section.
const agentHash = (key) => `#connections&agent=${encodeURIComponent(key)}`;
const addHash = (app = '') => `#connections&add${app ? `&app=${encodeURIComponent(app)}` : ''}`;
let offHere = false; // agents are off here, and this owner can turn them on
let ownAgents = []; // each of user.agents as its own account (GET /api/users/:key), so a row can say how it stands
let agentPage = null;
let agentAdd = null;
let agentsCap = 0; // GET /api/me's agentsPerPerson: how many agents one person may have
let connectionsAsk = 0;
const meNow = () => ({ key: user.key, displayName: user.displayName });

async function loadConnections() {
  if (editingKey) return;
  const on = await agentsOn(api);
  offHere = !on && hasOwnerRights(user) && await agentsOffHere(api);
  if (on || offHere) showSection('connections', true);
}
async function readOwnAgents() {
  const [mine, list] = await Promise.all([api('GET', '/api/me'), api('GET', '/api/spaces')]);
  if (offHere) offHere = mine.agentsOn !== true; // turned on since, in another tab
  user.agents = mine.user.agents || [];
  user.agentsOff = mine.user.agentsOff === true; // an owner turned one of your agents off: you can't connect another until an owner or the admin lets you
  agentsCap = mine.agentsPerPerson;
  spacesById = new Map(list.spaces.map((r) => [r.id, r]));
  // One that went while the list was read is left out; the rest still show.
  ownAgents = (await Promise.all(user.agents.map((a) => api('GET', `/api/users/${encodeURIComponent(a.key)}`).then((r) => r.user).catch(() => null)))).filter(Boolean);
}
function drawOwnAgents() {
  $('own-agents').replaceChildren(...ownAgents.map((a) => agentRow(a, { href: agentHash(a.key), about: [worksText(a, [...spacesById.values()], word)] })));
  // The cap before the attempt; while an owner's Off holds you, the sentence the server would answer with, and no way to add one.
  const held = user.agentsOff === true;
  const first = !offHere && !held && !user.agents.length; // none yet: the example and a row for each app, in place of Add agent
  $('own-agents-title').textContent = first || offHere ? 'Connect your AI' : 'Your agents';
  $('own-agents-hint').hidden = offHere;
  $('own-agents').hidden = offHere || !ownAgents.length;
  if (first && !$('connect-apps').firstChild) connectFirst($('connect-example'), $('connect-apps'), { word, hrefOf: addHash });
  $('connect-example').hidden = !first;
  $('connect-apps').hidden = !first;
  $('own-agents-off').hidden = !offHere;
  $('own-agents-off-name').textContent = environmentName();
  $('own-agents-cap').textContent = held || offHere ? '' : capSentence(agentsCap);
  $('own-agents-cap').hidden = !$('own-agents-cap').textContent;
  $('own-agents-held').textContent = held && !offHere ? heldSentence(word) : '';
  $('own-agents-held').hidden = !$('own-agents-held').textContent;
  $('own-agent-add').hidden = held;
  $('own-agents-foot').hidden = first || offHere;
}
const changedAgent = (changed) => {
  ownAgents = ownAgents.map((a) => (a.key === changed.key ? { ...a, ...changed } : a));
  user.agents = (user.agents || []).map((a) => (a.key === changed.key ? { ...a, name: changed.displayName, off: changed.off === true } : a));
};
function openAgentAdd(app) {
  agentAdd ||= mountAgentAdd($('agent-add'), {
    api, say: sayField, word, me: meNow,
    owner: () => hasOwnerRights(user),
    setup: () => false, // a set-up agent is added in Manage, Agents
    back: { href: '#connections', label: 'Connections' },
    onMade: () => {}, // the list is read again when it shows
    onChanged: changedAgent,
    onDone: (made) => { history.replaceState(null, '', agentHash(made.key)); openAddress(location.hash.slice(1)); }, // in place of the form, so Back is the list
  });
  $('agent-add').hidden = false;
  window.scrollTo(0, 0);
  agentAdd.open(app);
}
function openOwnAgent(agent) {
  if (!agentPage) {
    agentPage = mountAgentPage({
      api,
      say: sayField,
      spaces: () => [...spacesById.values()].filter((r) => Array.isArray(r.members) && r.members.includes(user.key)),
      moduleName: (id) => (personModules.find((m) => m.id === id) || {}).name || '',
      hour12: () => clock12,
      word,
      me: meNow,
      owner: () => hasOwnerRights(user),
      agentsOf: () => user.agents || [],
      viewer: 'own',
      back: { href: '#connections', label: 'Connections' },
      rolesHref: '/admin#roles',
      onChanged: changedAgent,
      held: () => user.agentsOff === true,
      onDeleted: () => { location.hash = '#connections'; },
    });
  }
  $('agents-main').hidden = true;
  $('agent-page').hidden = false;
  window.scrollTo(0, 0);
  agentPage.open(agent);
}
function leaveConnections() {
  connectionsAsk += 1;
  if (agentPage) agentPage.close();
  if (agentAdd) agentAdd.close();
}
async function showConnections(key, adding = null) {
  leaveConnections();
  const asked = connectionsAsk;
  $('agent-page').hidden = true;
  $('agent-add').hidden = true;
  if (key || adding !== null) $('agents-main').hidden = true; // else as it is until the read is in: nothing shows that it would take back
  if (adding !== null && !offHere) { openAgentAdd(adding); return; }
  sayField($('own-agents-status'), '');
  try {
    await readOwnAgents();
  } catch (err) {
    if (asked !== connectionsAsk) return;
    $('agents-main').hidden = false;
    $('own-agents-foot').hidden = false;
    sayField($('own-agents-status'), failure(err), true);
    return;
  }
  if (asked !== connectionsAsk) return; // another section or agent was opened while this one was read
  drawOwnAgents();
  const agent = key && !offHere ? ownAgents.find((a) => a.key === key) : null;
  if (agent) { openOwnAgent(agent); return; }
  $('agents-main').hidden = false;
  if (key) history.replaceState(null, '', '#connections'); // gone, or not yours: the list
}
// Read again when this tab comes back to the list: an app may have signed in, or another tab may have added one.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && location.hash === '#connections' && !$('agents-main').hidden) showConnections('');
});

async function init() {
  renderTopbar();
  // The page's heading under the top bar: "Profile"; its sections are the settings place's list (plan-settings-cleanup.md,
  // step 5), so it holds no row of tabs. Someone else's profile, opened from Manage > Users, is named once loaded, with a
  // Manage link in the row.
  renderPageBar({ name: editingKey ? '' : 'Profile', manage: editingKey ? '/admin#users' : '' });
  const branding = await loadBranding();
  clock12 = branding.clock !== '24';
  conferenceOn = branding.conferenceEnabled !== false && branding.callService !== false;
  // The stored value is already clamped server-side (see sanitizeCallPrefs)
  // -- this just keeps the picker from offering an option that would get
  // silently rounded back down the moment it's picked.
  const maxQuality = branding.maxQuality || 720;
  for (const opt of $('cp-quality').options) opt.hidden = Number(opt.value) > maxQuality;
  wireOverlayBack();
  try {
    if (editingKey) {
      const mine = await api('GET', '/api/me');
      me = mine.user;
      if (!hasOwnerRights(me)) { location.href = '/'; return; }
    }
    const [, { spaces }] = await Promise.all([reload(), api('GET', '/api/spaces'), loadFeed(), loadExternal(), loadPersonModules()]);
    spacesById = new Map(spaces.map((r) => [r.id, r]));
  } catch (err) {
    location.href = editingKey ? '/admin' : '/login?next=/profile';
    return;
  }
  document.title = `${document.title.split(' - ')[0]} - ${user.displayName}`;
  // An owner editing someone: the heading names them (its Manage link is the way back).
  if (editingKey) renderPageBar({ name: user.displayName });
  paintPlaceWords();
  // Your own modules' sections (not when an owner is editing someone else's profile), before the address picks one.
  buildModuleTabs();
  render();
  openAddress(location.hash.slice(1));
  // Notices are your own, and not for an account that can have no address (the host admin's, a demo person).
  if (!editingKey && !user.hostAdmin && !user.demo) mountProfileNotices().then(() => showSection('notices', true)).catch(() => {});
  loadSpaceWords();
  loadThemeChoice();
  loadColumnPlaces();
  loadConnections();
}

// Your own theme (decision 13): one of the environment's themes, or the environment's own ("" in the list). Own profile only;
// a guest has none. The page's stylesheet is fetched again at once, and the other pages follow the account's change.
async function loadThemeChoice() {
  const section = $('section-theme');
  if (editingKey) return;
  let answer;
  try { answer = await api('GET', '/api/me/themes'); } catch { return; }
  const themes = Array.isArray(answer.themes) ? answer.themes : [];
  const usual = themes.find((t) => t.id === answer.environmentTheme);
  const pick = $('theme-pick');
  pick.replaceChildren(new Option(`The ${word('environment')}'s${usual ? `: ${usual.name}` : ''}`, ''), ...themes.map((t) => new Option(t.name, t.id)));
  pick.value = answer.theme && themes.some((t) => t.id === answer.theme) ? answer.theme : '';
  section.hidden = false;
  showSection('look', true);
  pick.addEventListener('change', async () => {
    const was = answer.theme || '';
    pick.disabled = true;
    try {
      await api('PATCH', '/api/me', { theme: pick.value || null });
      answer.theme = pick.value || null;
      await window.appTheme?.reload?.();
      sayField($('theme-status'), 'Saved');
    } catch (err) {
      pick.value = was;
      sayField($('theme-status'), err.message, true);
    } finally {
      pick.disabled = false;
    }
  });
}

// Your places in the left nav (Model 6): a tick for each page across the spaces that GET /api/destinations lists for you (so
// only ones you may open), on as placeOn says until you choose; Today is always on and is not a tick. Kept in this browser
// under PLACES_KEY, as the column's fold is; the column follows at once, in this tab and the others. Your own profile only.
async function loadColumnPlaces() {
  if (editingKey) return;
  let list = [];
  try { list = (await api('GET', '/api/destinations')).destinations || []; } catch { return; }
  list = list.filter((d) => d && /^[a-z][a-z0-9-]{1,31}$/.test(d.id || '') && typeof d.name === 'string');
  if (!list.length) return;
  const read = () => { try { return readPlaceChoice(localStorage.getItem(PLACES_KEY)); } catch { return {}; } };
  const box = $('places-list');
  box.replaceChildren(...list.map((d) => {
    const row = document.createElement('label');
    row.className = 'sdk-choice-row';
    row.innerHTML = '<input type="checkbox"><span class="sdk-choice-text"></span>';
    const input = row.querySelector('input');
    input.dataset.place = d.id;
    input.checked = placeOn(d.id, read());
    row.querySelector('.sdk-choice-text').textContent = d.name;
    input.addEventListener('change', () => {
      const next = { ...read(), [d.id]: input.checked };
      try { localStorage.setItem(PLACES_KEY, JSON.stringify(next)); } catch { /* private mode: not kept */ }
    });
    return row;
  }));
  $('section-places').hidden = false;
  showSection('look', true);
}

// The modules on here with settings of your own (#263): only yours, never on someone else's profile. None when the
// list cannot be read.
async function loadPersonModules() {
  if (editingKey) return;
  try {
    personModules = ((await api('GET', '/api/module-settings/person')).modules || []).filter((m) => m && (m.settings || []).length)
      .map((m) => ({ id: String(m.id || ''), name: String(m.name || m.id || ''), icon: String(m.icon || '') }));
  } catch {
    personModules = [];
  }
}
init();
