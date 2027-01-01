// The host console (admin.<base domain>): the deployment's own door. The environments (each its own people, spaces,
// settings and modules), their plans against their use, the host admins, the host itself. Of an environment it shows its
// counts and its server log's lines (account keys and roles, never names; plan-server-log.md, decision 3), nothing more. The
// API is /api/host/ (documentation/plans/plan-environments.md, "Phase 1 in detail").
import { loadBranding, api, renderTopbar, productLockup, showNote, word } from '/brand.js';
import { wireRegionCut } from '/region-cut.js';
import { mountEnrolment, mountDisable } from '/mfa-enrol.js';
import { renderOffer, switchConfirm, madeSentence, adoptedSentence, templateUpdated } from '/template-offer.js';
import { confirmDialog } from '/confirm.js';
import { openHostMenu } from '/host-menu.js';
import { initTemplates, showTemplatesView } from '/host-templates.js';
import { wireFlightSchedule } from '/flight-schedule.js';
import { wireServiceTerms } from '/service-terms.js';
import { mountConnections } from '/connections.js';
import { mountServerLog } from '/server-log-view.js';
import { createSettingsPlace } from '/settings-place.js';

const $ = (id) => document.getElementById(id);
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const say = (el, text, error = false) => { el.textContent = text; el.classList.toggle('error', error); el.hidden = !text; };
const clone = (id) => $(id).content.firstElementChild.cloneNode(true);
const slot = (el, name) => el.querySelector(`[data-slot="${name}"]`);

let settings = { baseDomain: '', version: '', hostAdmins: [], plans: {} };
const PLAN_ORDER = (plans) => Object.keys(plans || {}).sort((a, b) => (a === 'free' ? -1 : b === 'free' ? 1 : a.localeCompare(b)));
let environments = [];
let loaded = false; // the list has come at least once
let demos = []; // GET /api/host/demos: [{ id, label, name, modules: [{ id, name, on? }] }]
let demoResetHour = null; // GET /api/host/demos: nightlyResetHour, the hour of the nightly demo reset (server time)
let templates = []; // every template (GET /api/host/templates): [{ id, name, description, source, version, hidden, usedBy }]

// --- the settings place (plan-settings-cleanup.md, step 4) ------------------------------------------------------------------
// The console is a settings place (public/settings-place.js): a side list of sections in four groups, one section shown at a
// time; on a phone the list is a selector at the top.
//   Host     Host (this server's facts), Host admins, Connections (what the server's settings turn on, status only), AI, Service terms;
//   Lists    Environments (the table, New environment and one environment's page), Templates, Plans, Log;
//   Modules  Installed (the modules this host ships, read only), then a place per module with something set for the whole
//            host: a shared folder its manifest names (Maps' files, GET /api/host/shared) and Itinerary's flight schedule;
//   You      the host admin's own account: their two-step sign-in, and Sign out.
// Each section's markup is in host.html (#hc-parts, one [data-part] per section), moved into its section once, so every element
// keeps its id and its listeners. Saving is each part's own, as before: only where things are drawn moved. The address names the
// section: #host, #host-admins, #connections, #ai, #terms, #environments (/new, /<slug>/<tab>), #templates (/<id>/<part>), #plans, #log, #modules,
// #modules/<id> and #you. Anything else falls back to Environments, being what a host admin comes for.
const OWN_SECTIONS = ['host', 'host-admins', 'connections', 'ai', 'terms'];
const LIST_SECTIONS = ['environments', 'templates', 'plans', 'log'];
const SECTIONS = [...OWN_SECTIONS, ...LIST_SECTIONS, 'modules', 'you'];
const SECTION_WORDS = {
  host: ['Host', 'server', 'This server and how it is set up.'],
  'host-admins': ['Host admins', 'user-shield', 'Who can sign in to this console.'],
  connections: ['Connections', 'plug', 'What this server connects to, and how to set it up.'],
  ai: ['AI', 'wand-magic-sparkles', 'The AI services every environment may use.'],
  terms: ['Service terms', 'file-signature', 'The outside services and their terms.'],
  environments: ['Environments', 'layer-group', 'Every environment on this host.'],
  templates: ['Templates', 'clone', 'What a new environment can be made from.'],
  plans: ['Plans', 'tags', 'What an environment may use, by plan.'],
  log: ['Log', 'list-ul', 'What went wrong on this server.', 'Server log'],
  modules: ['Installed', 'puzzle-piece', 'The modules this host ships.'],
  you: ['Account', 'user', 'You, signed in to this console.'],
};
const placeItem = (id) => { const [label, icon, lede, title] = SECTION_WORDS[id]; return { id, label, title: title || label, icon, lede }; };
// A module's place: `module-<id>`; its address `modules/<id>`.
const moduleSection = (id) => `module-${id}`;
const moduleOfSection = (id) => (typeof id === 'string' && id.startsWith('module-') ? id.slice('module-'.length) : '');
const place = createSettingsPlace({
  idPrefix: 'hc',
  page: true,
  foot: true,
  links: [{ id: 'design-system', label: 'Design System', href: '/design-system/' }],
  label: 'Host console',
  groups: [
    { id: 'own', heading: 'Host', items: OWN_SECTIONS.map(placeItem) },
    { id: 'lists', heading: 'Lists', items: LIST_SECTIONS.map(placeItem) },
    { id: 'modules', heading: 'Modules', items: [placeItem('modules')] },
    { id: 'you', heading: 'You', items: [placeItem('you')] },
  ],
  onSelect: (id) => onSection(id),
});
// Each part's markup into its section, once: the elements move, so their ids and listeners stay.
function fillSection(id, part = id) {
  const from = document.querySelector(`#hc-parts > [data-part="${part}"]`);
  const section = place.section(id);
  if (from && section) { section.append(...from.childNodes); from.remove(); }
  return section;
}
$('host-main').prepend(place.el);
for (const id of SECTIONS) fillSection(id);
// The side list stays in view under the top bar as the page scrolls: the bar's height, as it changes.
const topbarEl = document.querySelector('.topbar');
if (topbarEl && 'ResizeObserver' in window) new ResizeObserver(() => $('host-main').style.setProperty('--place-top', `${topbarEl.offsetHeight}px`)).observe(topbarEl);
// A module's place, added once the console knows the module has something set for the whole host, in name order after
// Installed, with the part that draws it. Answers its section.
const moduleOf = (id) => (settings.modules || []).find((m) => m.id === id) || null;
function addModulePlace(id, part, fallbackName = id) {
  const m = moduleOf(id) || {};
  const name = m.name || fallbackName;
  const sid = moduleSection(id);
  let section = place.section(sid);
  if (!section) {
    const later = place.ids().filter((x) => moduleOfSection(x) && x !== sid).find((x) => $(`hc-tab-${x}`).textContent.localeCompare(name) > 0);
    section = place.add('modules', { id: sid, label: name, title: name, icon: /^[a-z0-9-]{1,40}$/.test(m.icon || '') ? m.icon : 'puzzle-piece', lede: `What ${name} uses on every environment.` }, { before: later || null });
    fillSection(sid, part);
  }
  place.setShown(sid, true);
  return section;
}
function hideModulePlace(id) { if (place.section(moduleSection(id))) place.setShown(moduleSection(id), false); }

const environmentUrl = (slug) => `${location.protocol}//${slug}.${settings.baseDomain}${location.port ? `:${location.port}` : ''}`; // the port only in development

let hostMe = null; // the signed-in host admin: mfaEnrolled, mfaRequired, mfaOffered, mfaBypass
async function load() {
  try {
    hostMe = await api('GET', '/api/host/me');
  } catch (err) {
    // Signed out (or never in): nothing typed or shown for the last session stays in the page.
    closeFirstPasswordLink(PAGE, false);
    forgetCreateForm();
    $('host-login').hidden = false;
    $('host-main').hidden = true;
    return;
  }
  renderHostMfa();
  $('you-login').textContent = hostMe.admin && hostMe.admin.login ? `As ${hostMe.admin.login}.` : '';
  $('host-login').hidden = true;
  $('host-main').hidden = false;
  try {
    settings = await api('GET', '/api/host/settings');
    environments = (await api('GET', '/api/host/environments')).environments;
    templates = (await api('GET', '/api/host/templates').catch(() => ({ templates: [] }))).templates || [];
    const demoList = await api('GET', '/api/host/demos').catch(() => ({ demos: [] }));
    demos = demoList.demos || [];
    if (Number.isInteger(demoList.nightlyResetHour)) demoResetHour = demoList.nightlyResetHour;
    loaded = true;
  } catch (err) {
    say($('environments-status'), err.message, true);
    return;
  }
  $('base-hint').textContent = `<slug>.${settings.baseDomain}`;
  renderEnvironments();
  followTemplates();
  renderCreateChoices();
  // Templates: a change there (new, edited, hidden, deleted, imported) reaches the create form and the environments.
  initTemplates(templates, (next) => { templates = next; renderCreateChoices(); renderEnvironments(); }, settings.productName, (slug) => (environments.find((t) => t.slug === slug) || {}).name || slug);
  serverLog.setProduct(settings.productName || '', settings.version || '');
  place.setFoot(settings.version);
  if (readAddress().section === 'log') serverLog.show();
  if (readAddress().section === 'connections') connections.load();
  renderAdmins();
  renderFacts();
  renderPlans();
  renderModules();
  await loadAiServices();
  await loadShared();
  await flightSchedule.load();
  // Itinerary's place holds the flight schedule; the schedule hides itself where the host has none.
  if ($('flight-schedule-section').hidden) hideModulePlace('travel'); else addModulePlace('travel', 'module-travel', 'Itinerary');
  await weatherTerms.load();
  place.setShown('terms', !$('weather-terms-section').hidden);
  modulesKnown = true;
  // An address that named a module's place before the console knew it opens it now, unless the person has gone elsewhere.
  if (wantedModule && location.hash === `#modules/${wantedModule}`) showAddress();
  wantedModule = '';
}
// The flight schedule every environment shares (plan-flight-lookup.md, step 5), in Itinerary's place.
const flightSchedule = wireFlightSchedule('/api/host/flight-schedule');
// The weather services' terms, accepted once for the whole host (plan-weather-part.md, step 2).
const weatherTerms = wireServiceTerms('/api/host/weather/terms', 'host');
// What this server connects to (#2293): read each time it is shown, so a key saved under AI shows there.
const connections = mountConnections($('connections-list'), '/api/host/connections', { hosted: true });

// --- Log: the server log (plan-server-log.md, section 9) ---------------------------------------------------------------
// Which log: all of them merged, the host's own, or one environment's (by its name, from the list this page has). The lines
// are read when the section is first shown, and again on Refresh.
const logChoices = () => [
  { value: 'all', label: 'All logs' },
  { value: 'host', label: 'Host' },
  ...[...environments].sort((a, b) => (a.name || a.slug).localeCompare(b.name || b.slug)).map((t) => ({ value: t.slug, label: t.name || t.slug, group: 'Environments' })),
];
const serverLog = mountServerLog($('server-log'), {
  api,
  url: '/api/host/server-log',
  logs: logChoices(),
  word,
  envName: (slug) => (environments.find((t) => t.slug === slug) || {}).name || slug,
  menu: (trigger, items) => openHostMenu(trigger, items),
  note: (text, kind) => showNote(text, '', kind === 'danger' ? 'danger' : 'info'),
});

// --- the managed AI services: one row per company ---------------------------------------------------------------
// GET /api/host/ai lists every company with whether it is offered (a key, or an address for Other, and a model); a row
// sets or replaces the key (write-only), picks the model from the company's own
// list, and saves that one company (PUT /api/host/ai { provider, ... }).
const AI_COMPANIES = [
  { id: 'openai', name: 'OpenAI' },
  { id: 'anthropic', name: 'Anthropic' },
  { id: 'compatible', name: 'Other (OpenAI-compatible)' },
];
async function loadAiServices() {
  let services = [];
  try {
    services = (await api('GET', '/api/host/ai')).services || [];
  } catch (err) {
    $('ai-panel').hidden = true;
    place.setShown('ai', false);
    return;
  }
  const box = $('ai-services');
  box.replaceChildren();
  for (const c of AI_COMPANIES) {
    const s = services.find((x) => x.provider === c.id) || { provider: c.id, model: '', address: '', keySet: false, offered: false };
    box.appendChild(aiServiceRow(c, s));
  }
}
function aiServiceRow(c, s) {
  const form = clone('tpl-ai-service');
  form.dataset.provider = c.id;
  slot(form, 'name').textContent = c.name;
  const offered = slot(form, 'offered');
  offered.textContent = s.offered ? 'Offered' : 'Not offered';
  if (s.offered) offered.dataset.tone = 'ok'; else delete offered.dataset.tone;
  slot(form, 'address-row').hidden = c.id !== 'compatible';
  form.elements.address.value = s.address || '';
  slot(form, 'workspace-row').hidden = c.id !== 'anthropic'; // an organisation-level key must name its workspace
  form.elements.workspace.value = s.workspace || '';
  // The key: keep what is saved, replace it, or clear it; the page never sees the key itself.
  let keyMode = 'keep';
  const keyState = slot(form, 'key-state');
  const keyInput = form.elements.key;
  const replaceBtn = form.querySelector('[data-action="key-replace"]');
  const clearBtn = form.querySelector('[data-action="key-clear"]');
  const syncKey = () => {
    const set = (s.keySet || keyMode === 'replace') && keyMode !== 'clear';
    keyState.textContent = keyMode === 'clear' ? 'will be removed' : set ? 'set' : 'not set';
    if (set) keyState.dataset.tone = 'ok'; else delete keyState.dataset.tone;
    keyInput.hidden = keyMode !== 'replace';
    replaceBtn.textContent = keyMode === 'replace' ? 'Cancel' : s.keySet ? 'Replace the key' : 'Set a key';
    clearBtn.hidden = !s.keySet || keyMode === 'clear';
    slot(form, 'key-help').textContent = c.id === 'compatible' ? 'Optional on your own network; never shown again.' : 'Kept on the host and never shown again.';
  };
  replaceBtn.addEventListener('click', () => { keyMode = keyMode === 'replace' ? 'keep' : 'replace'; keyInput.value = ''; syncKey(); if (keyMode === 'replace') keyInput.focus(); else loadModels(); });
  clearBtn.addEventListener('click', () => { keyMode = 'clear'; syncKey(); });
  // The model, from the company's own list once there is a key (or an address); typed by hand when the list cannot be had.
  const sel = form.elements.model;
  const text = form.elements['model-text'];
  const manualBtn = form.querySelector('[data-action="model-manual"]');
  const refreshBtn = form.querySelector('[data-action="models-refresh"]');
  const hint = slot(form, 'models-hint');
  let manual = false;
  const syncModel = () => { sel.hidden = manual; text.hidden = !manual; refreshBtn.hidden = manual; };
  async function loadModels() {
    const wanted = manual ? text.value.trim() : sel.value || s.model || '';
    const haveKey = s.keySet || (keyMode === 'replace' && keyInput.value);
    if (c.id !== 'compatible' && !haveKey) { sel.replaceChildren(new Option('Set a key to see the models', '')); hint.textContent = ''; manualBtn.hidden = false; return; }
    if (c.id === 'compatible' && !form.elements.address.value.trim()) { sel.replaceChildren(new Option('Enter the address first', '')); hint.textContent = ''; return; }
    sel.replaceChildren(new Option('Loading models...', ''));
    hint.textContent = '';
    try {
      const body = { provider: c.id, address: form.elements.address.value.trim(), workspace: c.id === 'anthropic' ? form.elements.workspace.value.trim() : '' };
      if (keyMode === 'replace' && keyInput.value) body.key = keyInput.value;
      const { models: list = [] } = await api('POST', '/api/host/ai/models', body);
      sel.replaceChildren(...list.map((m) => new Option(m.name || m.id, m.id)));
      if (wanted && !list.some((m) => m.id === wanted)) sel.append(new Option(`${wanted} (current)`, wanted));
      if (!list.length) sel.append(new Option('No models were listed', ''));
      sel.value = wanted || (list[0] && list[0].id) || '';
      hint.textContent = list.length ? `${list.length} models available.` : '';
    } catch (err) {
      sel.replaceChildren(...(wanted ? [new Option(`${wanted} (current)`, wanted)] : [new Option('The list could not be loaded', '')]));
      sel.value = wanted;
      hint.textContent = `${err.message || 'The list of models could not be loaded'}.`;
    }
    manualBtn.hidden = false;
  }
  manualBtn.addEventListener('click', () => { manual = true; text.value = sel.value || s.model || ''; manualBtn.hidden = true; syncModel(); text.focus(); });
  refreshBtn.addEventListener('click', loadModels);
  form.elements.address.addEventListener('change', loadModels);
  form.elements.workspace.addEventListener('change', loadModels);
  keyInput.addEventListener('change', loadModels);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const model = manual ? text.value.trim() : sel.value;
    const body = { provider: c.id, model, address: c.id === 'compatible' ? form.elements.address.value.trim() : '', workspace: c.id === 'anthropic' ? form.elements.workspace.value.trim() : '' };
    if (keyMode === 'replace' && keyInput.value) body.key = keyInput.value;
    if (keyMode === 'clear') body.clearKey = true;
    say(slot(form, 'status'), 'saving...');
    try {
      await api('PUT', '/api/host/ai', body);
      say($('ai-status'), `${c.name} saved`);
      await loadAiServices();
    } catch (err) { say(slot(form, 'status'), err.message, true); }
  });
  syncKey();
  syncModel();
  loadModels();
  return form;
}

// --- the host's shared files (the map every environment shows) -------------------------------------------------
// GET /api/host/shared lists every bundled module's shared folder (a setting its manifest marks "shared": "host"); phase 1
// has one (Maps' map-tiles), so the part is that one folder: its files, the world address regions are cut from, and the region
// cut itself, in that module's place under Modules.
let shared = null;
let regionWired = false;
const size = (b) => (b === undefined || b === null ? '' : b > 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);
async function loadShared() {
  let folders = [];
  try {
    folders = (await api('GET', '/api/host/shared')).folders || [];
  } catch (err) {
    $('shared-panel').hidden = true;
    if (shared) hideModulePlace(shared.module);
    return;
  }
  const was = shared;
  shared = folders[0] || null;
  $('shared-panel').hidden = !shared;
  if (!shared) { if (was) hideModulePlace(was.module); return; }
  addModulePlace(shared.module, 'module-shared', shared.name || shared.module);
  $('shared-folder').textContent = `DATA_DIR/shared/${shared.module}/${shared.folder}/${shared.exists === false ? ' (not there yet: it is made on the first cut, or make it and copy a file in)' : ''}`;
  $('shared-address').value = shared.address || '';
  const files = shared.files || [];
  const hasZooms = files.some((f) => f.zoom);
  const KIND_WORDS = { picture: 'Picture', vector: 'Map data' }; // from the file's own header, blank when it says nothing
  const hasKinds = files.some((f) => f.kind);
  $('shared-files').innerHTML = files.length
    ? `<div class="sdk-table-wrap"><table class="sdk-table" aria-label="Map files"><thead><tr><th scope="col">File</th>${hasKinds ? '<th scope="col">Type</th>' : ''}${hasZooms ? '<th scope="col">Zoom</th>' : ''}<th scope="col" class="num">Size</th><th scope="col"><span class="visually-hidden">Delete</span></th></tr></thead><tbody>${files.map((f) => `<tr><th scope="row">${escapeHtml(f.name)}</th>${hasKinds ? `<td class="sdk-table-dim">${KIND_WORDS[f.kind] || ''}</td>` : ''}${hasZooms ? `<td class="sdk-table-dim">${f.zoom ? (f.zoom.minZoom === f.zoom.maxZoom ? f.zoom.maxZoom : `${f.zoom.minZoom}–${f.zoom.maxZoom}`) : ''}</td>` : ''}<td class="num sdk-table-dim">${size(f.size)}</td><td><button type="button" class="btn btn-small btn-danger" data-delete-file="${escapeHtml(f.name)}" data-tip="Delete ${escapeHtml(f.name)}" aria-label="Delete ${escapeHtml(f.name)}"><i class="fa-solid fa-trash" aria-hidden="true"></i></button></td></tr>`).join('')}</tbody></table></div>`
    : '<p class="sdk-hint">No map files yet; every map is empty until one is here.</p>';
  if (!regionWired) {
    regionWired = true;
    wireRegionCut({ base: `/api/host/shared/${encodeURIComponent(shared.module)}/${encodeURIComponent(shared.folder)}/region-cut`, onDone: loadShared });
  }
}
$('shared-address-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!shared) return;
  try {
    await api('PUT', `/api/host/shared/${encodeURIComponent(shared.module)}/${encodeURIComponent(shared.folder)}`, { address: $('shared-address').value.trim() });
    say($('shared-status'), 'saved');
    await loadShared();
  } catch (err) { say($('shared-status'), err.message, true); }
});
const armedFiles = new Map();
$('shared-files').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-delete-file]');
  if (!b || !shared) return;
  const name = b.dataset.deleteFile;
  if (armedFiles.get(name) !== b) { armedFiles.set(name, b); b.textContent = 'Really delete?'; setTimeout(() => { if (armedFiles.get(name) === b) { armedFiles.delete(name); b.innerHTML = '<i class="fa-solid fa-trash" aria-hidden="true"></i>'; } }, 4000); return; }
  armedFiles.delete(name);
  try {
    await api('DELETE', `/api/host/shared/${encodeURIComponent(shared.module)}/${encodeURIComponent(shared.folder)}/files/${encodeURIComponent(name)}`);
    say($('shared-status'), `${name} deleted`);
    await loadShared();
  } catch (err) { say($('shared-status'), err.message, true); }
});

// The Sign-up line of the host's facts: on at the product host (the base domain unless PRODUCT_DOMAIN is another), free plan.
function signupFact(s) {
  if (s.signup === false) return 'off (SIGNUP=off)';
  const where = s.productDomain && s.productDomain !== s.baseDomain ? s.productDomain : '';
  return where ? `on, at ${where}, on the free plan` : 'on, at the base domain, on the free plan';
}

function renderFacts() {
  const webhook = settings.baseDomain ? `${location.protocol}//admin.${settings.baseDomain}${location.port ? ':' + location.port : ''}/api/host/billing` : '';
  $('host-facts').innerHTML = `<dt>Base domain</dt><dd>${escapeHtml(settings.baseDomain || '(none: one environment)')}</dd><dt>Start page</dt><dd>${escapeHtml(settings.productDomain || settings.baseDomain || '(none)')}</dd><dt>Product site</dt><dd>${escapeHtml(settings.productSiteUrl || '(none)')}</dd><dt>Version</dt><dd>${escapeHtml(settings.version || '')}</dd><dt>Environments</dt><dd>${environments.length}</dd><dt>Sign-up</dt><dd>${escapeHtml(signupFact(settings))}</dd><dt>Billing webhook</dt><dd>${webhook ? `<code>${escapeHtml(webhook)}</code>, a JSON body { slug, plan, event: paid | lapsed | cancelled } signed with <code>BILLING_SECRET</code> (x-billing-signature, HMAC-SHA256 of the body, hex)${settings.billingSecretSet === false ? '; <strong>BILLING_SECRET is not set</strong>, so the webhook refuses everything' : ''}` : 'needs a base domain'}</dd>`;
}

// --- Environments: the table ----------------------------------------------------------------------------------------
// One row per environment (plan-host-console.md, "Environments: the table"; Thomas's lock of the Prototype, 2026-11-09):
// Name with its address, Plan, Status, Use and Template, and a More menu. The needs-attention strip counts each kind and
// is a filter on the table. Built only from what GET /api/host/environments answers (decision 10).
const STATUS_WORD = { active: 'Active', pastDue: 'Past due', suspended: 'Suspended', refused: 'Won’t open' };
const STATUS_TONE = { active: 'ok', pastDue: 'danger', suspended: 'warn', refused: 'danger' };
const statusOf = (t) => (t.refused ? 'refused' : t.status === 'pastDue' || t.status === 'suspended' ? t.status : 'active');
const planName = (t) => { const id = t.plan && t.plan.name; return id ? (settings.plans && settings.plans[id] ? settings.plans[id].name || id : id) : 'No plan'; };
const templateName = (t) => (t.template && (t.template.name || t.template.id)) || 'No template';
const num = (n) => Number(n || 0).toLocaleString('en-US');
// Each use against its cap: members, AI calls this month, and calls now where the plan caps calls. Nothing for one that won't open.
function usesOf(t) {
  if (t.refused) return [];
  const u = t.usage || {};
  const p = t.plan || {};
  return [
    { label: 'Members', long: 'Members', used: u.members ?? 0, cap: p.members ?? null },
    { label: 'AI', long: 'AI calls this month', used: u.aiCallsThisMonth ?? 0, cap: p.aiCallsPerMonth ?? null },
    ...(p.calls != null ? [{ label: 'Calls', long: 'Calls at once', used: u.callsNow ?? 0, cap: p.calls }] : []),
  ];
}
// Near a cap and at a cap (decision 8): 80 percent or more of a cap is near, 100 percent or more is at it. Only an
// active environment is counted, and its bars use the same test.
const ratio = (x) => (x.cap ? x.used / x.cap : 0);
const atCap = (t) => statusOf(t) === 'active' && usesOf(t).some((x) => x.cap && ratio(x) >= 1);
const nearCap = (t) => statusOf(t) === 'active' && !atCap(t) && usesOf(t).some((x) => x.cap && ratio(x) >= 0.8);
const levelOf = (t, x) => (statusOf(t) !== 'active' || !x.cap ? 'ok' : ratio(x) >= 1 ? 'full' : ratio(x) >= 0.8 ? 'near' : 'ok');
// The kinds the strip counts, in its order (decision 9). One environment can be in more than one.
const KINDS = [
  { id: 'pastDue', word: 'past due', one: 'Past due', icon: 'credit-card', tone: 'danger', test: (t) => statusOf(t) === 'pastDue' },
  { id: 'suspended', word: 'suspended', one: 'Suspended', icon: 'circle-pause', tone: 'warn', test: (t) => statusOf(t) === 'suspended' },
  { id: 'refused', word: 'won’t open', one: 'Won’t open', icon: 'triangle-exclamation', tone: 'danger', test: (t) => Boolean(t.refused) },
  { id: 'deletion', word: 'deletion asked', one: 'Deletion asked', icon: 'trash-can', tone: 'warn', test: (t) => Boolean(t.deleteRequestedAt) },
  { id: 'atCap', word: 'at cap', one: 'At cap', icon: 'circle-exclamation', tone: 'danger', test: atCap },
  { id: 'nearCap', word: 'near a cap', one: 'Near a cap', icon: 'gauge-high', tone: 'warn', test: nearCap },
  { id: 'degraded', word: 'degraded', one: 'Degraded', icon: 'arrow-trend-down', tone: 'warn', test: (t) => Boolean(t.degradedAt) },
];
const needsAttention = (t) => KINDS.some((k) => k.test(t));
const chip = (tone, word, dot = true) => `<span class="sdk-status" data-tone="${tone}">${dot ? '<span class="sdk-chip-dot" aria-hidden="true"></span>' : ''}${escapeHtml(word)}</span>`;
// The chips of one environment: its status, then a deletion asked, a cap, degraded.
function chipsOf(t) {
  const s = statusOf(t);
  return chip(STATUS_TONE[s], STATUS_WORD[s])
    + (t.deleteRequestedAt ? chip('warn', 'Deletion asked', false) : '')
    + (atCap(t) ? chip('danger', 'At cap', false) : nearCap(t) ? chip('warn', 'Near a cap', false) : '')
    + (t.degradedAt ? chip('warn', 'Degraded', false) : '');
}
function bar(t, x, label) {
  const pct = x.cap ? Math.min(100, Math.round((x.used / x.cap) * 100)) : 0;
  const lv = levelOf(t, x);
  return `<span class="sdk-progress sdk-progress-sm${lv !== 'ok' ? ' warn' : ''}" role="progressbar" aria-label="${escapeHtml(label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-valuetext="${pct} percent${lv === 'full' ? ', at the cap' : lv === 'near' ? ', near the cap' : ''}"><span class="sdk-progress-fill" style="--pct:${pct}%"></span></span>`;
}
const useText = (x) => (x.cap ? `${num(x.used)} / ${num(x.cap)}` : `${num(x.used)}, no cap`);
const useRow = (t, x) => `<div class="hc-use-row"><span class="hc-use-key">${escapeHtml(x.label)}</span>${x.cap ? bar(t, x, `${x.long} of ${t.name || t.slug}`) : '<span></span>'}<span class="hc-use-val">${escapeHtml(useText(x))}</span></div>`;
// Comfortable: every use. Compact: the one closest to its cap, with its label and number; the others in the tooltip, read out
// to a screen reader, and on the environment's page.
function useCell(t, compact) {
  const uses = usesOf(t);
  if (!uses.length) return '<span class="sdk-table-dim">Nothing to count</span>';
  if (!compact) return `<div class="hc-use">${uses.map((x) => useRow(t, x)).join('')}</div>`;
  const top = uses.reduce((a, b) => (b.cap && (!a.cap || ratio(b) > ratio(a)) ? b : a));
  const all = uses.map((x) => `${x.long} ${useText(x)}`).join(', ');
  return `<div class="hc-use hc-use-one" data-tip="${escapeHtml(all)}">${useRow(t, top)}<span class="visually-hidden">All uses: ${escapeHtml(all)}</span></div>`;
}

const listing = { q: '', filter: 'all', sort: 'attention', density: 'comfortable' };
try { if (localStorage.getItem('host-console.rows') === 'compact') listing.density = 'compact'; } catch { /* no storage: comfortable */ }
const matches = (t) => {
  const f = listing.filter;
  if (f !== 'all' && !(f === 'active' ? statusOf(t) === 'active' : KINDS.find((k) => k.id === f).test(t))) return false;
  const q = listing.q.trim().toLowerCase();
  return !q || (t.name || '').toLowerCase().includes(q) || t.slug.includes(q);
};
const useMax = (t) => Math.max(0, ...usesOf(t).filter((x) => x.cap).map(ratio));
const byName = (a, b) => (a.name || a.slug).localeCompare(b.name || b.slug);
const ORDER = {
  attention: (a, b) => (needsAttention(b) - needsAttention(a)) || byName(a, b),
  name: byName,
  plan: (a, b) => planName(a).localeCompare(planName(b)) || byName(a, b),
  newest: (a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')) || byName(a, b),
  use: (a, b) => (useMax(b) - useMax(a)) || byName(a, b),
};

function renderRows() {
  const all = environments;
  $('environments-empty').hidden = all.length > 0;
  $('environments-filled').hidden = !all.length;
  if (!all.length) return;
  // The strip: each kind with a count is a button that filters; pressed again (or Clear), the filter goes.
  const live = KINDS.map((k) => [k, all.filter(k.test).length]).filter(([, n]) => n);
  $('attention').innerHTML = '<span class="hc-attention-label"><i class="fa-solid fa-bell fa-fw" aria-hidden="true"></i><span>Needs attention</span></span>'
    + (live.length ? live.map(([k, n]) => `<button class="btn btn-small hc-kind" type="button" data-kind="${k.id}" data-tone="${k.tone}" aria-pressed="${listing.filter === k.id}"><i class="fa-solid fa-${k.icon} fa-fw" aria-hidden="true"></i><b>${n}</b><span>${escapeHtml(k.word)}</span></button>`).join('') : '<span class="hc-attention-none">Nothing needs attention.</span>')
    + (listing.filter !== 'all' ? '<button class="btn btn-quiet btn-small" type="button" data-kind="all">Clear</button>' : '');
  const filter = $('env-filter');
  if (!filter.options.length) filter.replaceChildren(new Option('All statuses', 'all'), ...KINDS.map((k) => new Option(k.one, k.id)), new Option('Active', 'active'));
  filter.value = listing.filter;
  $('env-sort').value = listing.sort;
  $('env-search').value = listing.q;
  for (const b of $('env-density').querySelectorAll('[data-density]')) {
    const on = b.dataset.density === listing.density;
    b.setAttribute('aria-checked', String(on));
    b.tabIndex = on ? 0 : -1;
  }
  const compact = listing.density === 'compact';
  $('env-list').dataset.density = listing.density;
  const list = all.filter(matches).sort(ORDER[listing.sort]);
  $('env-count').innerHTML = `${list.length} of ${all.length}<span class="hc-count-word"> environments</span>`;
  $('env-rows').innerHTML = list.length ? list.map((t) => {
    const name = escapeHtml(t.name || t.slug);
    return `<tr data-slug="${escapeHtml(t.slug)}"><th scope="row" class="hc-name-cell"><a class="hc-link" href="#environments/${encodeURIComponent(t.slug)}">${name}</a><span class="sdk-table-sub">${escapeHtml(`${t.slug}.${settings.baseDomain}`)}</span>${compact ? `<div class="hc-use-in-name">${useCell(t, true)}</div>` : ''}</th>`
      + `<td class="hc-plan-cell">${escapeHtml(planName(t))}</td>`
      + `<td class="hc-status-cell">${chipsOf(t)}</td>`
      + `<td class="hc-use-cell">${useCell(t, compact)}</td>`
      + `<td class="sdk-table-dim">${escapeHtml(templateName(t))}</td>`
      + `<td class="hc-more-cell"><button class="sdk-icon-btn btn-quiet btn-small" type="button" data-action="row-menu" aria-haspopup="menu" aria-label="More for ${name}"><i class="fa-solid fa-ellipsis-vertical fa-fw" aria-hidden="true"></i></button></td></tr>`;
  }).join('') : '<tr class="sdk-table-empty"><td colspan="6">No environment matches. Clear the search or the filter.</td></tr>';
  swipeCue();
}
// On a phone a table that scrolls sideways says so above itself; the cue goes when the table fits.
function swipeCue() {
  for (const box of document.querySelectorAll('.hc-listbox')) {
    const wrap = box.querySelector('.sdk-table-wrap');
    const cue = box.querySelector('.hc-swipe');
    if (wrap && cue) cue.hidden = !(wrap.scrollWidth > wrap.clientWidth + 1);
  }
}
window.addEventListener('resize', swipeCue);
$('attention').addEventListener('click', (e) => {
  const b = e.target.closest('[data-kind]');
  if (!b) return;
  listing.filter = b.dataset.kind === 'all' || listing.filter === b.dataset.kind ? 'all' : b.dataset.kind;
  renderRows();
  ($('attention').querySelector(`[data-kind="${CSS.escape(b.dataset.kind)}"]`) || $('env-search')).focus();
});
$('env-search').addEventListener('input', (e) => { listing.q = e.target.value; renderRows(); });
$('env-filter').addEventListener('change', (e) => { listing.filter = e.target.value; renderRows(); });
$('env-sort').addEventListener('change', (e) => { listing.sort = e.target.value; renderRows(); });
$('env-tools-toggle').addEventListener('click', () => {
  const open = $('env-tools-more').toggleAttribute('data-open');
  $('env-tools-toggle').setAttribute('aria-expanded', String(open));
});
function setDensity(value) {
  listing.density = value;
  try { localStorage.setItem('host-console.rows', value); } catch { /* kept for this visit only */ }
  renderRows();
  $('env-density').querySelector('[aria-checked="true"]').focus();
}
$('env-density').addEventListener('click', (e) => { const b = e.target.closest('[data-density]'); if (b) setDensity(b.dataset.density); });
$('env-density').addEventListener('keydown', (e) => {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
  e.preventDefault();
  setDensity(listing.density === 'compact' ? 'comfortable' : 'compact');
});
// The row: its name is the link (the keyboard's), the whole row the mouse's target; More opens its menu.
$('env-rows').addEventListener('click', (e) => {
  const row = e.target.closest('tr[data-slug]');
  if (!row) return;
  const t = environments.find((x) => x.slug === row.dataset.slug);
  const more = e.target.closest('[data-action="row-menu"]');
  if (more) { if (t) rowMenu(more, t); return; }
  if (!e.target.closest('a, button')) go(`environments/${row.dataset.slug}`);
});
function rowMenu(trigger, t) {
  const suspended = t.status === 'suspended';
  openHostMenu(trigger, [
    { label: 'Open', icon: 'arrow-up-right-from-square', onPick: () => go(`environments/${t.slug}`) },
    { label: 'Back up', icon: 'download', onPick: () => backupEnvironment(t.slug, null, $('environments-status')) },
    suspended
      ? { label: 'Resume', icon: 'circle-play', onPick: () => suspendOrResume(t, $('environments-status')) }
      : { label: 'Suspend', icon: 'circle-pause', onPick: () => suspendOrResume(t, $('environments-status')) },
    { divider: true },
    { label: 'Delete', icon: 'trash', danger: true, onPick: () => deleteEnvironment(t, $('environments-status')) },
  ]);
}

// --- what a host admin does to one environment: back up, suspend or resume, delete ---------------------------------
async function backupEnvironment(slug, button, status) {
  if (button) button.disabled = true;
  try {
    const res = await fetch(`/api/host/environments/${encodeURIComponent(slug)}/backup`, { method: 'POST' });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `backup failed (${res.status})`);
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${slug}-${new Date().toISOString().slice(0, 10)}.zip`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    say(status, `A backup of ${slug} is downloading.`);
  } catch (err) { say(status, err.message, true); }
  if (button) button.disabled = false;
}
// Suspend asks first (no one can open it until it is resumed); Resume asks too, as the plain question it is. The same
// PATCH as before: suspended goes back to active, anything else to suspended.
async function suspendOrResume(t, status) {
  const resume = t.status === 'suspended';
  const name = t.name || t.slug;
  const done = await confirmDialog({
    title: resume ? `Resume ${name}?` : `Suspend ${name}?`,
    message: resume ? 'People can open it again.' : 'No one can open it until you resume it. Nothing is removed.',
    action: resume ? 'Resume' : 'Suspend',
    kind: resume ? 'plain' : 'destructive',
    run: () => api('PATCH', `/api/host/environments/${encodeURIComponent(t.slug)}`, { status: resume ? 'active' : 'suspended' }),
  });
  if (!done) return;
  await reloadEnvironments();
  say(status, resume ? `${name} is open again.` : `${name} is suspended.`);
}
// Delete moves its data aside; the dialog asks for its address typed out before Delete turns on.
async function deleteEnvironment(t, status) {
  const name = t.name || t.slug;
  const done = await confirmDialog({
    title: `Delete ${name}?`,
    message: 'It is moved aside, not erased: its data is kept under environments-deleted on the server. Its owners can no longer open it.',
    action: 'Delete',
    kind: 'final',
    typed: t.slug,
    run: () => api('DELETE', `/api/host/environments/${encodeURIComponent(t.slug)}`),
  });
  if (!done) return;
  await reloadEnvironments();
  go('environments');
  say($('environments-status'), `${name} was deleted (moved aside).`);
  $('environments-status').focus();
}
async function reloadEnvironments() {
  try { environments = (await api('GET', '/api/host/environments')).environments; } catch (err) { say($('environments-status'), err.message, true); }
  renderEnvironments();
}

function renderEnvironments() {
  renderRows();
  serverLog.setLogs(logChoices());
  if (loaded) renderPlans(); // its count of environments per plan
  if (page.slug) renderPage();
}

// --- One environment's page (#environments/<slug>, and /<tab>) --------------------------------------------------------
// Its name, address and chips, Open environment, and its tabs: Overview, Plan and modules, Template, Owners and two-step,
// Backups, Danger zone (and Domain, drawn but not yet in use). Every tab saves on its own, with the routes the cards used.
const PAGE = $('environment-page');
const TABS = ['overview', 'plan', 'template', 'owners', 'backups', 'danger'];
let page = { slug: '', tab: 'overview' };
const pageEnvironment = () => environments.find((x) => x.slug === page.slug) || null;
const day = (iso) => (iso ? new Date(iso).toLocaleDateString() : '');
const gb = (bytes) => (bytes ? `${(bytes / 1e9).toFixed(bytes < 1e8 ? 2 : 1)} GB` : '0 GB');
function showEnvironment(slug, tab) {
  const changed = page.slug !== slug;
  page = { slug, tab: TABS.includes(tab) ? tab : 'overview' };
  if (changed) { closeFirstPasswordLink(PAGE, false); openOffers.clear(); planDirty = false; $('env-restore-file').value = ''; }
  renderPage();
}
function renderPage() {
  const t = pageEnvironment();
  if (!t) {
    // Gone (deleted elsewhere) or never there: back to the table, saying so.
    if (loaded && page.slug && !PAGE.hidden) {
      go('environments');
      say($('environments-status'), `There is no environment at ${page.slug}.`, true);
    }
    return;
  }
  const name = t.name || t.slug;
  $('env-title').textContent = name;
  $('env-address').textContent = `${t.slug}.${settings.baseDomain}`;
  $('env-chips').innerHTML = chipsOf(t);
  $('env-open').href = environmentUrl(t.slug);
  PAGE.dataset.slug = t.slug;
  $('env-tabs').setAttribute('aria-label', `${name}, pages`);
  for (const b of $('env-tabs').querySelectorAll('[data-tab]')) {
    const on = b.dataset.tab === page.tab;
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
  }
  for (const id of TABS) $(`env-sheet-${id}`).hidden = id !== page.tab;
  renderOverview(t);
  renderPlanForm(t);
  renderTemplateTab(t);
  renderDemoPicker(t);
  renderOwners(t);
  renderDanger(t);
}
$('env-tabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab]');
  if (b) selectEnvironmentTab(b.dataset.tab);
});
$('env-tabs').addEventListener('keydown', (e) => {
  if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return;
  e.preventDefault();
  const i = TABS.indexOf(page.tab);
  selectEnvironmentTab(e.key === 'Home' ? TABS[0] : e.key === 'End' ? TABS[TABS.length - 1] : TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length]);
});
function selectEnvironmentTab(tab) {
  say($('env-status'), '');
  history.replaceState(null, '', `#environments/${encodeURIComponent(page.slug)}${tab === 'overview' ? '' : `/${tab}`}`);
  page.tab = tab;
  renderPage();
  $(`env-tab-${tab}`).focus();
}
PAGE.addEventListener('click', (e) => { const b = e.target.closest('[data-env-tab]'); if (b) selectEnvironmentTab(b.dataset.envTab); });

function refusedCopy() {
  const of = settings.productName ? ` of ${settings.productName}` : ''; // the name from the settings; none is written here
  return {
    words: {
      newer: `Won't open: its data is from a newer version${of}.`,
      failed: "Won't open: its data could not be updated.",
      unreadable: "Won't open: its data could not be read.",
    },
    hints: {
      newer: `Restore a good backup, or run a newer version${of}.`,
      failed: 'Restore a good backup. The server log has the details.',
      unreadable: 'Fix or restore this file (the server log names it), or restore a good backup.',
    },
  };
}
const banner = (kind, icon, text, extra = '') => `<div class="sdk-banner" data-kind="${kind}" role="status"><span class="sdk-banner-icon" aria-hidden="true"><i class="fa-solid fa-${icon}"></i></span><span class="sdk-banner-text">${text}${extra}</span></div>`;
// Overview: why it needs a look (won't open, past due, degraded, deletion asked), its status and dates, and its use
// against each cap. Storage is shown here only.
function renderOverview(t) {
  const r = t.refused;
  const copy = refusedCopy();
  const graceEnds = t.graceEndsAt ? new Date(t.graceEndsAt) : t.pastDueSince ? new Date(new Date(t.pastDueSince).getTime() + 14 * 86400000) : null;
  $('env-banners').innerHTML = [
    r ? banner('danger', 'triangle-exclamation', escapeHtml(copy.words[r.reason] || copy.words.failed), `<br><span class="hc-banner-sub">${r.file ? `<code>${escapeHtml(r.file)}</code>` : ''}${r.file && r.at ? ', ' : ''}${r.at ? `since ${escapeHtml(new Date(r.at).toLocaleString())}` : ''}${r.file || r.at ? '. ' : ''}${escapeHtml(copy.hints[r.reason] || copy.hints.failed)}</span>`) : '',
    t.status === 'pastDue' ? banner('danger', 'credit-card', escapeHtml(`Past due since ${day(t.pastDueSince) || '?'}. It goes back to the Free plan on ${graceEnds ? graceEnds.toLocaleDateString() : '?'}.`)) : '',
    t.degradedAt ? banner('warn', 'arrow-trend-down', escapeHtml(`Went back to the Free plan on ${day(t.degradedAt)}, after a payment stayed past due.`)) : '',
    t.deleteRequestedAt ? banner('warn', 'trash-can', escapeHtml(`Its owner asked for it to be deleted on ${day(t.deleteRequestedAt)}${t.deleteRequestReason ? `: ${t.deleteRequestReason}` : '.'}`)) : '',
  ].join('');
  if (r) $('env-banners').querySelector('.sdk-banner').dataset.tip = r.message || '';
  const u = t.usage || {};
  const facts = [
    ['Status', chip(STATUS_TONE[statusOf(t)], STATUS_WORD[statusOf(t)])],
    ...(t.status === 'pastDue' ? [['Past due since', escapeHtml(day(t.pastDueSince))]] : []),
    ...(t.degradedAt ? [['Degraded', escapeHtml(day(t.degradedAt))]] : []),
    ...(t.deleteRequestedAt ? [['Deletion asked', escapeHtml(day(t.deleteRequestedAt))]] : []),
    ['Plan', escapeHtml(planName(t))],
    ['Template', escapeHtml(templateName(t))],
    ['Spaces', r ? '—' : escapeHtml(num(u.spaces))],
    ['Created', escapeHtml(day(t.createdAt))],
  ];
  $('env-facts').innerHTML = facts.map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${v}</dd>`).join('');
  const p = t.plan || {};
  const capRow = (label, value, x) => {
    const lv = x ? levelOf(t, x) : 'ok';
    return `<div class="hc-cap"><div class="hc-cap-top"><span class="hc-cap-key">${escapeHtml(label)}</span><span class="hc-cap-val">${escapeHtml(value)}</span></div>${x && x.cap ? bar(t, x, label) : ''}${lv !== 'ok' ? `<span class="hc-cap-note">${lv === 'full' ? 'At the cap' : 'Near the cap'}</span>` : ''}</div>`;
  };
  const uses = usesOf(t);
  const storage = u.storageBytes == null ? (p.storageBytes ? `Not measured yet, cap ${gb(p.storageBytes)}` : 'Not measured yet, no cap') : p.storageBytes ? `${gb(u.storageBytes)} of ${gb(p.storageBytes)}` : `${gb(u.storageBytes)}, no cap`;
  const of = (x) => (x.cap ? `${num(x.used)} of ${num(x.cap)}` : `${num(x.used)}, no cap`);
  $('env-caps').innerHTML = r
    ? '<p class="sdk-hint">Nothing to count until it opens again.</p>'
    : [
      capRow('Members', of(uses[0]), uses[0]),
      capRow('AI calls this month', of(uses[1]), uses[1]),
      capRow('Calls at once', p.calls != null ? `${num(u.callsNow)} now, of ${num(p.calls)}` : 'No cap', uses[2]),
      capRow('Storage', storage, null),
    ].join('');
}

// Plan and modules: the name, the plan (choosing one fills the caps from it), its own four caps and which modules it may
// run. One Save (PATCH, as the card's Edit did).
const BUILT_IN_MODULES = ['conference', 'chat'];
let planDirty = false;
function renderPlanForm(t) {
  if (planDirty) return; // never redraw under someone's hands
  const form = $('plan-form');
  const p = t.plan || {};
  form.elements.name.value = t.name || '';
  const pick = form.elements.planName;
  pick.replaceChildren(new Option('(none named)', ''), ...PLAN_ORDER(settings.plans).map((id) => new Option(settings.plans[id].name || id, id)));
  pick.value = p.name && settings.plans[p.name] ? p.name : '';
  fillCaps(form, p);
  form.elements.guestDoor.checked = t.guestDoor === true;
}
function fillCaps(form, p) {
  form.elements.members.value = p.members || '';
  form.elements.storageGb.value = p.storageBytes ? String(p.storageBytes / 1e9) : '';
  form.elements.aiCallsPerMonth.value = p.aiCallsPerMonth ?? '';
  form.elements.calls.value = p.calls || '';
  const list = Array.isArray(p.modules) ? p.modules : null;
  form.querySelector(`[name="modules"][value="${list ? 'list' : 'all'}"]`).checked = true;
  // The modules this host ships, then any other id the list already names (an uploaded module), kept ticked.
  const shipped = (settings.modules || []).filter((m) => !BUILT_IN_MODULES.includes(m.id));
  const extra = (list || []).filter((id) => !shipped.some((m) => m.id === id)).map((id) => ({ id, name: id }));
  $('plan-module-list').innerHTML = [...shipped, ...extra].map((m) => `<label class="sdk-choice-row"><input type="checkbox" value="${escapeHtml(m.id)}"${list && list.includes(m.id) ? ' checked' : ''}${list ? '' : ' disabled'}><span class="sdk-choice-text">${escapeHtml(m.name || m.id)}</span></label>`).join('');
}
$('plan-form').addEventListener('input', () => { planDirty = true; });
$('plan-form').addEventListener('change', (e) => {
  planDirty = true;
  const form = $('plan-form');
  if (e.target.name === 'planName') {
    const caps = (settings.plans[e.target.value] || {}).caps;
    if (caps) fillCaps(form, caps);
  }
  if (e.target.name === 'modules') for (const box of $('plan-module-list').querySelectorAll('input')) box.disabled = e.target.value !== 'list';
});
$('plan-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = $('plan-form').elements;
  const numOf = (el) => (el.value === '' ? null : Number(el.value));
  const bad = [...$('plan-form').querySelectorAll('input')].find((i) => !i.checkValidity());
  if (bad) { bad.reportValidity(); bad.focus(); return; }
  const list = $('plan-form').querySelector('[name="modules"]:checked').value === 'list';
  const plan = {
    name: f.planName.value || null,
    modules: list ? [...$('plan-module-list').querySelectorAll('input:checked')].map((i) => i.value) : 'all',
    members: numOf(f.members),
    storageBytes: f.storageGb.value === '' ? null : Math.round(Number(f.storageGb.value) * 1e9),
    aiCallsPerMonth: numOf(f.aiCallsPerMonth),
    calls: numOf(f.calls),
  };
  say($('plan-status'), 'Saving…');
  try {
    await api('PATCH', `/api/host/environments/${encodeURIComponent(page.slug)}`, { name: f.name.value.trim(), plan, guestDoor: f.guestDoor.checked });
    planDirty = false;
    await reloadEnvironments();
    say($('plan-status'), 'Saved.');
  } catch (err) { say($('plan-status'), err.message, true); }
});

// Template: what it was made from, what was left out, Switch template, and the offer with Review (the switching
// addendum; drawn by /template-offer.js as on Manage's Template tab). The offer comes with the switch's answer; an offer
// left open (offerOpen in the list) is fetched again by Review.
const openOffers = new Map(); // slug -> the offer on show: { name, offer }
// What a template left out when an environment was made from it (plan-environment-templates.md, "Entitlement"): each
// module with why. Not in the plan (or needing one that was not) means it was never installed; anything else means it is
// installed and in every space but not on yet, for the owner to turn on once what it needs is set up.
const leftOut = (why) => why === 'not in the plan' || /^needs .+, which was skipped$/.test(why || '');
function renderSkipped(box, template) {
  const skipped = (template && template.skipped) || [];
  box.hidden = !skipped.length;
  if (!skipped.length) { box.replaceChildren(); return; }
  box.innerHTML = `<p class="sdk-hint">Left out of the ${escapeHtml(template.name || template.id)} template:</p><ul>${skipped.map((x) => `<li><strong>${escapeHtml(x.name || x.id)}</strong>: ${leftOut(x.why) ? escapeHtml(x.why) : `not on yet. ${escapeHtml(/[.!?]$/.test(x.why || '') ? x.why : `${x.why}.`)}`}</li>`).join('')}</ul>`;
}
function renderTemplateTab(t) {
  const tp = t.template;
  $('env-template-facts').innerHTML = `<dt>Made from</dt><dd>${escapeHtml(templateName(t))}</dd>${tp && tp.version ? `<dt>Version</dt><dd>${escapeHtml(String(tp.appliedVersion || tp.version))}</dd>` : ''}`;
  renderSkipped($('env-template-skipped'), tp);
  const select = $('env-template-select');
  const gone = !tp || !tp.id || tp.gone === true; // none recorded, or one this server no longer has: nothing is selected
  const current = gone ? '' : tp.id;
  const choices = templates.filter((x) => !x.hidden || x.id === current);
  $('env-template-switch').hidden = Boolean(t.refused) || !templates.length;
  if (document.activeElement !== select) {
    select.replaceChildren(...(gone ? [new Option('Pick a template', '')] : []), ...choices.map((x) => new Option(x.name || x.id, x.id)));
    select.value = current;
  }
  syncSwitch(t);
  const shown = openOffers.get(t.slug);
  const open = Boolean(tp && tp.offerOpen);
  $('env-offer-none').hidden = open;
  $('env-offer-none').textContent = t.refused ? 'Nothing can be offered until it opens again.' : 'Nothing new from this template.';
  $('env-offer-note').hidden = !open || Boolean(shown);
  $('env-offer-note-text').textContent = open ? `The ${tp.name || tp.id} template can turn on more here.` : '';
  const offerBox = $('env-offer');
  if (!open || !shown) { offerBox.hidden = true; offerBox.replaceChildren(); openOffers.delete(t.slug); return; }
  renderOffer(offerBox, {
    templateName: shown.name,
    offer: shown.offer,
    updated: templateUpdated(tp),
    notice: shown.notice || '',
    later: () => { openOffers.delete(t.slug); renderPage(); $('env-offer-review').focus(); },
    apply: async (body) => {
      let answer;
      try {
        answer = await api('POST', `/api/host/environments/${encodeURIComponent(t.slug)}/template/apply`, body);
      } catch (err) {
        if (err.status !== 409) throw err;
        // The offer changed or is closed: read it again and say why.
        const applied = /already been applied/.test(err.message);
        openOffers.delete(t.slug);
        let again = null;
        try { again = applied ? null : await api('GET', `/api/host/environments/${encodeURIComponent(t.slug)}/template`); } catch { again = null; }
        if (again && again.offer) openOffers.set(t.slug, { name: again.template.name || again.template.id, offer: again.offer, notice: err.message });
        await reloadEnvironments();
        if (!openOffers.has(t.slug)) {
          say($('env-template-status'), err.message, true);
          $('env-template-select').focus(); // the panel is gone: as after a success
        } else {
          const redrawn = $('env-offer');
          (redrawn.querySelector('input:not(:disabled)') || redrawn.querySelector('[data-offer-status]'))?.focus(); // the redrawn panel
        }
        return;
      }
      const offered = shown.offer;
      openOffers.delete(t.slug);
      const skipped = (answer.environment.template && answer.environment.template.skipped) || [];
      await reloadEnvironments();
      const made = madeSentence(offered, body.starterSpaces, answer.environment.made);
      const done = adoptedSentence(answer.environment); // the workspaces added or replaced and the spaces reset (the environment's own words are the server's, not the console's)
      say($('env-template-status'), `${skipped.length ? `Applied. ${skipped.length} left out, listed above.` : 'Applied.'}${made ? ` ${made}` : ''}${done ? ` ${done}` : ''}`);
      $('env-template-select').focus();
    },
  });
}
function syncSwitch(t) {
  const current = t.template && !t.template.gone ? t.template.id || '' : '';
  const other = $('env-template-select').value !== current && $('env-template-select').value !== '';
  $('env-template-switch-btn').disabled = !other;
  $('env-template-switch-btn').classList.toggle('btn-primary', other);
}
$('env-template-select').addEventListener('change', () => { const t = pageEnvironment(); if (t) syncSwitch(t); });
$('env-template-switch-btn').addEventListener('click', async () => {
  const t = pageEnvironment();
  if (!t) return;
  const value = $('env-template-select').value;
  const chosen = templates.find((x) => x.id === value);
  if (!await confirmDialog(switchConfirm(chosen ? chosen.name || chosen.id : value))) return;
  const button = $('env-template-switch-btn');
  button.disabled = true;
  say($('env-template-status'), 'Switching…');
  try {
    const { environment } = await api('PATCH', `/api/host/environments/${encodeURIComponent(t.slug)}`, { template: value });
    if (environment.template && environment.template.offerOpen && environment.offer) openOffers.set(t.slug, { name: environment.template.name || environment.template.id, offer: environment.offer });
    await reloadEnvironments();
    say($('env-template-status'), `Switched to ${environment.template.name || environment.template.id}.`);
    ($('env-offer').querySelector('input:not(:disabled)') || $('env-template-select')).focus();
  } catch (err) {
    button.disabled = false;
    say($('env-template-status'), err.message, true); // the server's own sentence
  }
});
$('env-offer-review').addEventListener('click', async () => {
  const t = pageEnvironment();
  if (!t) return;
  try {
    const { template, offer } = await api('GET', `/api/host/environments/${encodeURIComponent(t.slug)}/template`);
    if (offer) openOffers.set(t.slug, { name: template.name || template.id, offer });
    await reloadEnvironments();
    $('env-offer').querySelector('input:not(:disabled), button')?.focus();
  } catch (err) { say($('env-template-status'), err.message, true); }
});

// Owners and two-step: the reset of an owner's second factor, by login (the console never learns an environment's keys),
// asked first; and the owners who have no password yet (plan-first-password.md, Decision 4), a row each with "New
// first-password link". The list names only their logins; the link itself is made when the button is pressed and shown once.
function renderOwners(t) {
  $('owner-reset').hidden = Boolean(t.refused); // nothing inside it can be reached until a good backup is restored
  renderFirstPassword(PAGE, t.refused ? [] : t.awaitingFirstPassword);
}
$('owner-reset').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = $('owner-reset');
  const login = form.elements.login.value.trim();
  if (!login) return;
  const done = await confirmDialog({
    title: `Reset ${login}'s second factor?`,
    message: `${login} signs in with the password alone next time, then sets up an authenticator app again.`,
    action: 'Reset',
    kind: 'destructive',
    run: () => api('DELETE', `/api/host/environments/${encodeURIComponent(page.slug)}/owners/${encodeURIComponent(login)}/mfa`),
  });
  if (!done) return;
  form.reset();
  say($('owner-reset-status'), `${login}'s second factor is reset.`);
});
function renderFirstPassword(card, logins) {
  const list = Array.isArray(logins) ? logins : [];
  const box = slot(card, 'first-password');
  box.hidden = !list.length;
  slot(box, 'first-password-rows').replaceChildren(...list.map((login) => {
    const row = document.createElement('div');
    row.className = 'row';
    const hint = document.createElement('span');
    hint.className = 'sdk-hint';
    hint.textContent = `${login} has no password yet.`;
    const button = document.createElement('button');
    button.className = 'btn btn-small';
    button.type = 'button';
    button.dataset.action = 'first-password';
    button.dataset.login = login;
    button.textContent = 'New first-password link';
    row.append(hint, button);
    return row;
  }));
}
// The link just made, in its read-only field until Close, leaving the page (showView) or signing out (load); nothing
// else keeps it.
function showFirstPasswordLink(card, login, url) {
  const made = slot(card, 'first-password-made');
  made.dataset.login = login;
  slot(made, 'first-password-label').textContent = `Link for ${login}`;
  const field = slot(made, 'first-password-url');
  field.value = url;
  made.hidden = false;
  field.focus();
  field.select();
}
function closeFirstPasswordLink(card, refocus = true) {
  const made = slot(card, 'first-password-made');
  if (made.hidden) return;
  const login = made.dataset.login;
  slot(made, 'first-password-url').value = '';
  delete made.dataset.login;
  made.hidden = true;
  say(slot(card, 'first-password-status'), '');
  const back = [...card.querySelectorAll('[data-action="first-password"]')].find((b) => b.dataset.login === login);
  if (back && refocus) back.focus();
}
async function copyFirstPasswordLink(card) {
  const field = slot(card, 'first-password-url');
  const status = slot(card, 'first-password-status');
  try {
    await navigator.clipboard.writeText(field.value);
  } catch {
    field.focus();
    field.select();
    if (!document.execCommand('copy')) { say(status, 'Copy did not work here. The link is selected: copy it by hand.', true); return; }
  }
  say(status, 'copied');
}
PAGE.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !e.target.closest('[data-slot="first-password-made"]')) return;
  e.preventDefault();
  closeFirstPasswordLink(PAGE);
});
PAGE.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-action]');
  if (!b) return;
  if (b.dataset.action === 'first-password-copy') { copyFirstPasswordLink(PAGE); return; }
  if (b.dataset.action === 'first-password-close') { closeFirstPasswordLink(PAGE); return; }
  if (b.dataset.action !== 'first-password') return;
  const login = b.dataset.login;
  const status = slot(PAGE, 'first-password-status');
  b.disabled = true;
  try {
    const { url } = await api('POST', `/api/host/environments/${encodeURIComponent(page.slug)}/owners/${encodeURIComponent(login)}/first-password`);
    say(status, '');
    showFirstPasswordLink(PAGE, login, url);
  } catch (err) { say(status, err.message, true); }
  b.disabled = false;
});

// The demo to add: each demo by its label; this environment's own template's demo is chosen first, else travel.
function renderDemoPicker(t) {
  // The nightly reset switch: the environment's own (demoNightlyReset), saved as it is switched.
  const nightly = $('env-demo-nightly');
  if (!nightly.disabled) nightly.checked = t.demoNightlyReset === true;
  if (demoResetHour !== null) $('env-demo-nightly-hint').textContent = `Once a night, at ${String(demoResetHour).padStart(2, '0')}:00 server time.`;
  const select = $('env-demo-select');
  if (select.dataset.slug === t.slug && select.options.length) return;
  select.replaceChildren(...demos.map((d) => new Option(d.label, d.id)));
  const own = t.template ? t.template.id : '';
  select.value = demos.some((d) => d.id === own) ? own : demos.some((d) => d.id === 'travel') ? 'travel' : (demos[0] ? demos[0].id : '');
  select.dataset.slug = demos.length ? t.slug : '';
  select.disabled = !demos.length;
  renderDemoModules();
  refreshDemoOffer(t.slug);
}
// The modules the picked demo needs that the environment has not turned on, as unticked boxes: 'Turn these on too'. Ticking is the
// host's; nothing is on by itself. Every name goes in with textContent.
function renderDemoModules() {
  const box = $('env-demo-modules');
  const picked = demos.find((d) => d.id === $('env-demo-select').value);
  // The picked demo is there: Reset and Remove instead of Add (`present` comes with the list asked for this environment).
  const present = Boolean(picked && picked.present);
  $('env-demo-add').hidden = present;
  $('env-demo-reset').hidden = !present;
  $('env-demo-remove').hidden = !present;
  const off = ((picked && picked.modules) || []).filter((m) => m.on === false);
  box.replaceChildren();
  box.hidden = !off.length;
  if (!off.length) return;
  const legend = document.createElement('legend');
  legend.className = 'sdk-hint';
  legend.textContent = 'Turn these on too';
  box.append(legend);
  for (const m of off) {
    const label = document.createElement('label');
    label.className = 'sdk-choice-row';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = m.id;
    const text = document.createElement('span');
    text.className = 'sdk-choice-text';
    text.textContent = m.name || m.id;
    label.append(input, text);
    box.append(label);
  }
}
// Which of a demo's modules this environment already has on (the list is asked for this environment); the boxes follow.
async function refreshDemoOffer(slug) {
  try {
    const list = (await api('GET', `/api/host/demos?environment=${encodeURIComponent(slug)}`)).demos || [];
    if (page.slug !== slug) return;
    demos = list;
    renderDemoModules();
  } catch { /* the picker still works without the offer */ }
}
$('env-demo-select').addEventListener('change', renderDemoModules);
$('env-demo-nightly').addEventListener('change', async (e) => {
  const box = e.target;
  box.disabled = true;
  say($('env-demo-nightly-status'), '');
  try {
    await api('PATCH', `/api/host/environments/${encodeURIComponent(page.slug)}`, { demoNightlyReset: box.checked });
    box.disabled = false;
    await reloadEnvironments();
  } catch (err) {
    box.checked = !box.checked; // refused: as it was
    box.disabled = false;
    say($('env-demo-nightly-status'), err.message, true);
  }
  box.focus();
});
// Demo space: one request that can take a while; the report is written with textContent, the passwords shown once.
const DEMO_BUTTONS = ['env-demo-add', 'env-demo-update', 'env-demo-reset', 'env-demo-remove'];
async function runDemoRequest(b, body, busy, done, { method = 'POST', path = '' } = {}) {
  const box = $('env-demo-report');
  box.hidden = true;
  box.replaceChildren();
  for (const id of DEMO_BUTTONS) $(id).disabled = true;
  b.setAttribute('aria-busy', 'true');
  say($('env-demo-status'), busy);
  try {
    const r = await api(method, `/api/host/environments/${encodeURIComponent(page.slug)}/demo${path}`, body);
    const line = (text) => { const p = document.createElement('p'); p.textContent = text; box.append(p); };
    if (r.removed) {
      say($('env-demo-status'), done(r));
      for (const s of r.spaces || []) line(`Removed: ${s.name}`);
      if ((r.people || []).length) line(`Demo people removed: ${r.people.map((p) => p.displayName).join(', ')}.`);
      for (const k of r.kept || []) line(k.why);
      box.hidden = false;
      return;
    }
    if (r.demo === false) { say($('env-demo-status'), r.message || 'There is no demo for this template.', true); return; }
    const picked = demos.find((d) => d.id === $('env-demo-select').value);
    say($('env-demo-status'), done(r, picked));
    if (r.space) line(`Space: ${r.space.name}`);
    if (!r.updated) line(`Made: ${Object.entries(r.created || {}).map(([id, n]) => `${id} ${n}`).join(', ') || 'nothing'}.`);
    for (const s of r.skipped || []) line(s.why);
    for (const s of r.refused || []) line(`Refused ${s.module}${s.key ? ` (${s.key})` : ''}: ${s.why}`);
    if ((r.people || []).length) {
      line(r.updated ? 'People updated. Their passwords were changed. They are shown once; copy them now.' : 'People made. These passwords are shown once; copy them now.');
      const ul = document.createElement('ul');
      for (const p of r.people) { const li = document.createElement('li'); li.textContent = `${p.displayName} (${p.login}): ${p.password}`; ul.append(li); }
      box.append(ul);
    }
    if (r.guestUrl) line(`Guest link: ${r.guestUrl}`);
    if ((r.turnedOn || []).length) line(`Turned on: ${r.turnedOn.map((m) => m.name).join(', ')}.`);
    box.hidden = false;
  } catch (err) {
    say($('env-demo-status'), err.message, true);
  } finally {
    for (const id of DEMO_BUTTONS) $(id).disabled = false;
    b.removeAttribute('aria-busy');
    await refreshDemoOffer(page.slug);
    // The button pressed may be hidden now: after Add, focus goes to Reset demo; after Remove, to Add demo space.
    (b.hidden ? ['env-demo-reset', 'env-demo-add'].map((id) => $(id)).find((x) => !x.hidden) || $('env-demo-select') : b).focus();
  }
}
$('env-demo-add').addEventListener('click', () => runDemoRequest($('env-demo-add'),
  { demo: $('env-demo-select').value, modules: [...$('env-demo-modules').querySelectorAll('input:checked')].map((i) => i.value) },
  'Adding the demo space. This can take a minute.',
  (r, picked) => (r.fellBack ? 'Added the demo space. This template has no demo of its own, so the travel demo was used.' : `Added the ${picked ? picked.label : 'demo'}.`)));
// Reset and Remove, each asked first. Reset is the same run as Add again, from today; Remove takes away only what a demo made.
$('env-demo-reset').addEventListener('click', async () => {
  const picked = demos.find((d) => d.id === $('env-demo-select').value);
  if (!picked) return;
  const ok = await confirmDialog({
    title: `Reset the ${picked.label}?`,
    message: `Its ${word('space')} is emptied and filled again with dates from today, and the demo people get new passwords. Anything people added to it is lost. Real ${word('space', { many: true })} and accounts are not touched.`,
    action: 'Reset',
    kind: 'destructive',
  });
  if (!ok) return;
  runDemoRequest($('env-demo-reset'),
    { demo: picked.id, modules: [...$('env-demo-modules').querySelectorAll('input:checked')].map((i) => i.value) },
    'Resetting the demo. This can take a minute.',
    () => `Reset the ${picked.label}.`,
    { path: '/reset' });
});
$('env-demo-remove').addEventListener('click', async () => {
  const picked = demos.find((d) => d.id === $('env-demo-select').value);
  if (!picked) return;
  const ok = await confirmDialog({
    title: `Remove the ${picked.label}?`,
    message: `Its ${word('space')} "${picked.name}" is deleted with its objects, files and chat, and so are the demo people no other ${word('space')} uses. Real ${word('space', { many: true })} and accounts are not touched.`,
    action: 'Remove',
    kind: 'destructive',
  });
  if (!ok) return;
  runDemoRequest($('env-demo-remove'), { demo: picked.id }, 'Removing the demo.', () => `Removed the ${picked.label}.`, { method: 'DELETE' });
});
// Update the demo people: the cast's current names and pictures for the demo accounts already here; no space is made.
$('env-demo-update').addEventListener('click', () => runDemoRequest($('env-demo-update'), { updatePeople: true },
  'Updating the demo people.',
  (r) => ((r.people || []).length ? `Updated ${r.people.length} demo ${r.people.length === 1 ? 'person' : 'people'}.` : 'There are no demo people here to update.')));

// Backups: a download, and a restore from a zip, asked first since it replaces all its data.
$('env-backup').addEventListener('click', () => backupEnvironment(page.slug, $('env-backup'), $('env-status')));
$('env-restore-file').addEventListener('change', () => { $('env-restore').disabled = !$('env-restore-file').files.length; });
$('env-restore').addEventListener('click', async () => {
  const t = pageEnvironment();
  const file = $('env-restore-file').files[0];
  if (!t || !file) return;
  let answer = null;
  const done = await confirmDialog({
    title: `Restore ${t.name || t.slug} from ${file.name}?`,
    message: 'Everything in it now is replaced by the backup. This cannot be undone.',
    action: 'Restore',
    kind: 'destructive',
    run: async () => { answer = await api('POST', `/api/host/environments/${encodeURIComponent(t.slug)}/restore${$('env-restore-backup').checked ? '?backup=1' : ''}`, file, 'application/zip'); },
  });
  if (!done) return;
  $('env-restore-file').value = '';
  $('env-restore-backup').checked = false;
  $('env-restore').disabled = true;
  await reloadEnvironments();
  if (answer && answer.refused) say($('env-status'), `${t.slug} was restored, but still won't open: ${(refusedCopy().words[answer.refused.reason] || refusedCopy().words.failed).replace(/^Won't open: /, '')} Try an older backup.`, true);
  else say($('env-status'), `${t.slug} was restored from ${file.name}.`);
  $('env-status').focus();
});

// Danger zone: Suspend or Resume, and Delete, each asked first.
function renderDanger(t) {
  const resume = t.status === 'suspended';
  $('env-suspend-title').textContent = resume ? 'Resume' : 'Suspend';
  $('env-suspend-text').textContent = resume ? 'People can open it again.' : 'No one can open it until you resume it. Nothing is removed.';
  $('env-suspend').textContent = resume ? 'Resume' : 'Suspend';
}
$('env-suspend').addEventListener('click', () => { const t = pageEnvironment(); if (t) suspendOrResume(t, $('env-status')); });
$('env-delete').addEventListener('click', () => { const t = pageEnvironment(); if (t) deleteEnvironment(t, $('env-status')); });

// A template's modules install in the background after the create answers, so what it left out is known a moment
// later: while an environment's template reads as not applied yet, look again a few times, then stop.
let templateLooks = 0;
let templateTimer = null;
function followTemplates() {
  clearTimeout(templateTimer);
  // A switch's offer (offerOpen) waits for the host, not for the server: nothing to follow.
  if (!environments.some((t) => t.template && !t.template.appliedAt && !t.template.offerOpen)) { templateLooks = 0; return; }
  if (++templateLooks > 5) return;
  templateTimer = setTimeout(async () => {
    // Never redraw under someone's hands (an offer open, or the page being used): look again later instead.
    if (!$('env-offer').hidden || (!PAGE.hidden && PAGE.contains(document.activeElement) && document.activeElement !== document.body)) { followTemplates(); return; }
    try {
      environments = (await api('GET', '/api/host/environments')).environments;
      renderEnvironments();
      followTemplates();
    } catch (err) {
      // the next full load says what is wrong
    }
  }, 1500);
}

// The host admins: a row each with whether their two-step sign-in is on, or that they are switched off (ADMIN_LOGIN moved
// away from them). Never the last one who is on, and never yourself, is removed.
function renderAdmins() {
  const admins = settings.hostAdmins || [];
  const me = hostMe && hostMe.admin ? hostMe.admin.key : '';
  const on = admins.filter((a) => !a.off).length;
  $('admins').innerHTML = admins.map((a) => `<tr data-key="${escapeHtml(a.key)}"><th scope="row">${escapeHtml(a.login)}${a.key === me ? '<span class="sdk-table-sub">You</span>' : ''}</th>`
    + `<td><span class="sdk-status"${!a.off && a.mfaEnrolled ? ' data-tone="ok"' : ''}>${a.off ? 'Switched off' : a.mfaEnrolled ? 'Two-step on' : 'Two-step off'}</span></td>`
    + `<td class="hc-more-cell">${a.key === me || (!a.off && on < 2) ? '' : `<button class="btn btn-small btn-danger" type="button" data-action="remove-admin" aria-label="Remove ${escapeHtml(a.login)}">Remove</button>`}</td></tr>`).join('');
}

// --- creating one ----------------------------------------------------------------------------------------------
// The create form's Plan (the catalog; none chosen means no caps and every module, as before) and Template (each template
// with its description). None is chosen to start with ("Pick a template."), and Create waits for one: the server refuses a create without one.
function renderCreateChoices() {
  const plan = $('new-plan');
  const was = plan.value;
  plan.replaceChildren(new Option('No caps, every module', ''), ...PLAN_ORDER(settings.plans).map((id) => new Option(settings.plans[id].name || id, id)));
  plan.value = settings.plans && settings.plans[was] ? was : '';
  const box = $('new-template');
  const offered = templates.filter((t) => !t.hidden); // a hidden template makes no new environments
  const options = slot(box, 'options');
  const chosen = box.querySelector('input:checked')?.value || '';
  const option = (id, name, description) => `<label class="sdk-choice-row sdk-choice-boxed"><input type="radio" name="new-template" value="${escapeHtml(id)}"${id === chosen ? ' checked' : ''}><span class="sdk-choice-text"><span class="sdk-choice-label">${escapeHtml(name)}</span><span class="sdk-choice-desc">${escapeHtml(description)}</span></span></label>`;
  // Every environment is made from a template, so there is no plain choice.
  options.innerHTML = offered.map((t) => option(t.id, t.name || t.id, t.description || '')).join('');
  syncCreate();
}
// Create waits for a template; the line above the choices says so until one is picked.
function syncCreate() {
  const box = $('new-template');
  const picked = Boolean(box.querySelector('input:checked'));
  const none = !box.querySelector('input');
  $('new-template-pick').textContent = none ? 'No template is offered. Show one on the Templates page.' : 'Pick a template.';
  $('new-template-pick').hidden = picked;
  $('create-submit').disabled = !picked;
}
$('new-template').addEventListener('change', syncCreate);
$('create-form').addEventListener('reset', () => queueMicrotask(syncCreate));
// New environment is its own view (#environments/new). Leaving it, by any way (showView), and signing out empty the form;
// a reset also masks its password again (brand.js), so a typed password never waits in a hidden field.
function forgetCreateForm() {
  $('create-form').reset();
  say($('create-error'), '');
}
$('create-toggle').addEventListener('click', () => go('environments/new'));
$('create-cancel').addEventListener('click', () => go('environments'));
$('create-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  say($('create-error'), '');
  const template = $('new-template').querySelector('input:checked')?.value;
  if (!template) { say($('create-error'), 'Pick a template.', true); return; }
  try {
    await api('POST', '/api/host/environments', {
      slug: $('new-slug').value.trim().toLowerCase(),
      name: $('new-name').value.trim(),
      ...($('new-plan').value && settings.plans[$('new-plan').value] ? { plan: { name: $('new-plan').value, ...settings.plans[$('new-plan').value].caps } } : {}),
      template,
      owner: { login: $('new-owner-login').value.trim(), displayName: $('new-owner-name').value.trim(), password: $('new-owner-password').value },
    });
    const slug = $('new-slug').value.trim().toLowerCase();
    $('create-form').reset();
    await load();
    go(`environments/${slug}`);
  } catch (err) { say($('create-error'), err.message, true); }
});

// --- the sections and the address ------------------------------------------------------------------------------------
// One section shows at a time, named after the # so a reload and the Back button come back to it (the place's list and its
// phone selector set the address; the address opens the section). Environments is the default, being what a host admin comes
// for: a hash that is not valid percent-encoding (#environments/%E0), or names no section, opens it, and the address says so.
let addressing = false; // the address is opening a section (not a row or the selector)
let modulesKnown = false; // the module places are drawn (load), so an address naming one that is not there falls back
let wantedModule = ''; // a module's place an address named before the console knew it
function readAddress() {
  let parts;
  try { parts = decodeURIComponent(location.hash.slice(1)).split('/'); } catch {
    history.replaceState(null, '', '#environments');
    return { section: 'environments', rest: [] };
  }
  const [section, ...rest] = parts;
  if (SECTIONS.includes(section)) return { section, rest };
  if (location.hash.slice(1)) history.replaceState(null, '', '#environments');
  return { section: 'environments', rest: [] };
}
const sectionHash = (id) => (moduleOfSection(id) ? `modules/${encodeURIComponent(moduleOfSection(id))}` : id);
function go(address) { if (location.hash !== `#${address}`) location.hash = address; else showAddress(); }
function showAddress() {
  const { section, rest } = readAddress();
  let id = section;
  if (section === 'modules' && rest[0]) {
    const want = moduleSection(rest[0]);
    if (place.shownIds().includes(want)) id = want;
    else if (!modulesKnown) wantedModule = rest[0];
    else history.replaceState(null, '', '#modules'); // no such place: Installed, and the address says so
  }
  addressing = true;
  try {
    if (!place.select(id)) place.select('environments');
  } finally { addressing = false; }
}
// What showing a section does (the place's onSelect): from a row or the selector, the address follows (and opens it); from the
// address, the section draws the view it names.
function onSection(id) {
  if (!addressing) {
    const hash = sectionHash(id);
    if (location.hash !== `#${hash}`) { location.hash = hash; return; }
  }
  const mod = moduleOfSection(id);
  const { section, rest } = addressing ? readAddress() : { section: id, rest: [] };
  showView(mod ? 'modules' : section, mod ? [] : rest);
}
// Within a section, which view: filled in by the sections that have more than one.
function showView(section, rest) {
  const first = section === 'environments' ? rest[0] : undefined;
  const view = section !== 'environments' ? '' : !first ? 'list' : first === 'new' ? 'new' : 'one';
  // Leaving New environment empties its form (a typed owner password never waits in a hidden field), and leaving an
  // environment's page drops a first-password link shown there.
  if (view !== 'new') forgetCreateForm();
  if (view !== 'one') { closeFirstPasswordLink(PAGE, false); page.slug = ''; }
  if (section === 'templates') { showTemplatesView(rest[0] || '', rest[1] || ''); return; }
  if (section === 'log') { if (loaded) serverLog.show(); return; }
  if (section === 'connections') { if (loaded) connections.load(); return; }
  if (section !== 'environments') return;
  $('environments-list').hidden = view !== 'list';
  $('environment-new').hidden = view !== 'new';
  $('environment-page').hidden = view !== 'one';
  if (view === 'one') showEnvironment(first, rest[1]);
  if (view === 'list') swipeCue();
}
// A Back to Environments (or Templates) button (any [data-go]): the list, and the keyboard on its section.
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-go]');
  if (!b) return;
  go(b.dataset.go);
  place.section(b.dataset.go)?.focus({ preventScroll: true });
});
window.addEventListener('hashchange', () => showAddress());
showAddress();

// --- Modules: the modules this host ships, read only (installing and updating come later) ----------------------------
function renderModules() {
  const BUILT_IN = ['conference', 'chat'];
  const rows = (settings.modules || []).map((m) => `<tr><th scope="row">${escapeHtml(m.name || m.id)}<span class="sdk-table-sub">${escapeHtml(m.id)}</span></th><td class="sdk-table-dim">${BUILT_IN.includes(m.id) ? 'Built in' : 'Bundled'}</td></tr>`);
  $('module-rows').innerHTML = rows.length ? rows.join('') : '<tr class="sdk-table-empty"><td colspan="2">No modules are listed.</td></tr>';
}

// --- Plans: the catalog, read only (changing plans comes later) -------------------------------------------------------
// One row per plan, Free first: its caps (empty is no cap) and how many environments are on it.
function renderPlans() {
  const plans = settings.plans && Object.keys(settings.plans).length ? settings.plans : { free: { name: 'Free', caps: {} } };
  const capCell = (v) => `<td class="num${v == null ? ' sdk-table-dim' : ''}">${v == null ? 'No cap' : escapeHtml(num(v))}</td>`;
  $('plan-rows').innerHTML = PLAN_ORDER(plans).map((id) => {
    const c = plans[id].caps || {};
    const mods = Array.isArray(c.modules) ? `${c.modules.length} ${c.modules.length === 1 ? 'module' : 'modules'}` : 'All';
    const on = environments.filter((t) => t.plan && t.plan.name === id).length;
    return `<tr><th scope="row">${escapeHtml(plans[id].name || id)}<span class="sdk-table-sub">${escapeHtml(id)}</span></th>${capCell(c.members)}${capCell(c.storageBytes == null ? null : c.storageBytes / 1e9)}${capCell(c.aiCallsPerMonth)}${capCell(c.calls)}<td${Array.isArray(c.modules) ? ` title="${escapeHtml(c.modules.join(', '))}"` : ''}>${escapeHtml(mods)}</td><td class="num">${on}</td></tr>`;
  }).join('');
}

// --- the host admins -------------------------------------------------------------------------------------------
$('admin-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('POST', '/api/host/admins', { login: $('admin-login').value.trim(), password: $('admin-password').value });
    $('admin-form').reset();
    say($('admins-status'), 'added');
    await load();
  } catch (err) { say($('admins-status'), err.message, true); }
});
$('admins').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-action="remove-admin"]');
  if (!b) return;
  const row = b.closest('tr');
  const login = row.querySelector('th').firstChild.textContent;
  if (!await confirmDialog({ title: `Remove ${login}?`, message: 'They can no longer sign in to the host console.', action: 'Remove', kind: 'destructive' })) return;
  try {
    await api('DELETE', `/api/host/admins/${encodeURIComponent(row.dataset.key)}`);
    say($('admins-status'), `${login} removed`);
    await load();
  } catch (err) { say($('admins-status'), err.message, true); }
});

// --- signing in and out ---------------------------------------------------------------------------------------
$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  say($('login-error'), '');
  try {
    const res = await api('POST', '/api/host/login', { login: $('login-name').value.trim(), password: $('login-password').value });
    $('login-password').value = '';
    // The second step: a code, or enrolment first for a host admin who must have one and has none yet.
    if (res && res.mfaRequired) {
      $('login-form').hidden = true;
      if (res.enrol) {
        $('host-enrol').hidden = false;
        mountEnrolment($('host-enrol-block'), { start: '/api/host/me/mfa/start', enable: '/api/host/me/mfa/enable', onDone: async () => { $('host-enrol').hidden = true; $('login-form').hidden = false; await load(); } });
      } else {
        $('host-verify').hidden = false;
        $('host-code').focus();
      }
      return;
    }
    await load();
  } catch (err) { say($('login-error'), err.message, true); }
});
$('host-verify').addEventListener('submit', async (e) => {
  e.preventDefault();
  say($('host-verify-error'), '');
  try {
    await api('POST', '/api/host/login/verify', { code: $('host-code').value.trim(), remember: $('host-remember').checked });
    $('host-code').value = '';
    $('host-verify').hidden = true;
    $('login-form').hidden = false;
    await load();
  } catch (err) { say($('host-verify-error'), err.message, true); }
});
$('host-verify-back').addEventListener('click', () => { $('host-verify').hidden = true; $('login-form').hidden = false; });

// The host admin's own second factor (Server): hidden when the server does not offer two-step sign-in, and under
// the admin lockout bypass no code is asked and their own reset (the password) is offered, with a banner until it is off.
function renderHostMfa() {
  const me = hostMe || {};
  const offered = me.mfaOffered !== false;
  $('host-mfa-panel').hidden = !offered;
  if (!offered) return;
  const on = Boolean(me.mfaEnrolled);
  $('host-mfa-state').textContent = on ? (me.mfaBypass ? 'on, bypassed' : 'on') : 'off';
  if (on && !me.mfaBypass) $('host-mfa-state').dataset.tone = 'ok'; else delete $('host-mfa-state').dataset.tone;
  $('host-mfa-on').hidden = on;
  $('host-mfa-off').hidden = !on || me.mfaRequired || me.mfaBypass;
  $('host-mfa-reset').hidden = !on || !me.mfaBypass;
  if (me.mfaBypass && !document.querySelector('.sdk-banner-wide[data-mfa-bypass]')) {
    const b = document.createElement('div');
    b.className = 'sdk-banner sdk-banner-wide';
    b.dataset.kind = 'warn';
    b.dataset.mfaBypass = '1';
    b.setAttribute('role', 'status');
    b.innerHTML = '<span class="sdk-banner-icon" aria-hidden="true"><i class="fa-solid fa-triangle-exclamation"></i></span><span class="sdk-banner-text"></span>';
    b.querySelector('.sdk-banner-text').textContent = 'The admin lockout bypass is on: host admins are not asked for their two-step code. Reset your factor under Account if you need to, then turn ADMIN_MFA_LOCKOUT_BYPASS off on the server.';
    const topbar = document.querySelector('.topbar');
    if (topbar) topbar.after(b); else document.body.prepend(b);
  }
}
$('host-mfa-reset').addEventListener('click', () => {
  mountDisable($('host-mfa-block'), { disable: '/api/host/me/mfa/reset', label: 'Reset', password: true, onDone: async () => { say($('host-mfa-status'), 'reset'); await load(); } });
});
$('host-mfa-on').addEventListener('click', () => {
  if (!$('host-mfa-block').hidden) return;
  mountEnrolment($('host-mfa-block'), { start: '/api/host/me/mfa/start', enable: '/api/host/me/mfa/enable', onDone: async () => { say($('host-mfa-status'), 'on'); await load(); } });
});
$('host-mfa-off').addEventListener('click', () => {
  mountDisable($('host-mfa-block'), { disable: '/api/host/me/mfa/disable', onDone: async () => { say($('host-mfa-status'), 'off'); await load(); } });
});
$('host-logout').addEventListener('click', async () => {
  try { await api('POST', '/api/host/logout'); } catch (err) { /* the cookie is gone either way */ }
  await load();
});

renderTopbar({ location: '', themeSwitch: false });
await loadBranding();
// The console is the product's own door, so its bar wears the product's lockup (the mark and the product's name), not
// any environment's name and icon. The console has no /api/branding: the name is /api/product's (PRODUCT_NAME).
const brandHome = document.querySelector('.topbar .brand-home');
if (brandHome) {
  const product = await fetch('/api/product').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  brandHome.replaceChildren(productLockup(product.name || ''));
  brandHome.href = '/';
  brandHome.dataset.tip = 'Host console';
}
await load();
