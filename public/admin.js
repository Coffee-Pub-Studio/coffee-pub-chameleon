import { loadBranding, api, wireOverlayBack, renderTopbar, renderPageBar, escapeHtml, getIcons, setUpdateBadge, setManageBadge, manageBadgeLabel, waitsForApproval, hasOwnerRights, roleLabel, word, setWords, applyWords, themeMode, productName, overCall, showNote } from '/brand.js';
import { pickBackground } from '/background-picker.js';
import { promptDialog, copyOrShow } from '/prompt.js';
import { basicsHtml, labelsHtml, readBasics, readLabels, wireFields, mountHomeIcons } from '/template-fields.js';
import { iconTriggerHtml, setIconTrigger, openIconPicker } from '/icon-picker.js';
import { wireFlightSchedule } from '/flight-schedule.js';
import { wireServiceTerms } from '/service-terms.js';
import { mountConnections } from '/connections.js';
import '/slot-paste.js'; // paste a picture into any image slot
import { workspaceHtml, readWorkspace, phasesHtml, mountPhases, readPhases, additionsHtml, readAdditions, markAllDups, modulesHtml, readModules, moduleLabelsHtml, readModuleLabels, upgradeLists, wirePages } from '/template-pages.js';
import { renderOffer, switchConfirm, madeSentence, adoptedSentence, templateUpdated } from '/template-offer.js';
import { showTemplateBanner } from '/template-banner.js';
import { mountTemplateWorkspaces, templateLayoutModules } from '/template-layout.js';
import { syncSharedRows } from '/tab-list.js';
import { openSpaceAdd } from '/space-add.js';
import { confirmDialog } from '/confirm.js';
import { birthDateField } from '/birth-date.js';
import { fileText } from '/file-text.js';
import { rowTabs } from '/page-tabs.js';
import { createSettingsPlace, writePreview, moreHtml } from '/settings-place.js';
import { previewWelcome } from '/welcome-note.js';
import { mountAgentPage, agentRow, worksText } from '/agent-page.js';
import { mountAgentAdd } from '/agent-add.js';
import { agentName } from '/agent-name.js';
import { drawMadeMark } from '/made-mark.js';
import { moduleConfigMarkup, drawModuleConfig, drawPlaceSwitches } from '/module-config.js';
import { nav } from '/nav-bar.js';
import { mountAiForm } from '/ai-form.js';
import { mountMailForm } from '/mail-form.js';
import { openHostMenu } from '/host-menu.js';
import { mountServerLog } from '/server-log-view.js';
import { mountSees } from '/ai-sees.js';
import { drawAiUse } from '/ai-use.js';

const $ = (id) => document.getElementById(id);
const userCards = new Map(); // key -> the user's card element
let me = null;
const mailForm = mountMailForm(); // Manage > Email

let streamKey = '';
let streamShown = false;
// The environment this Manage page runs in, on a host with several (GET /api/me's `environment`): hosted says the host has
// environments, owner that the viewer is this one's admin (its owner), hostAdmin that the viewer is the host's own cross
// sign-in. What only the host may do is hidden from an owner; the Environment panel shows the plan and its use.
let environment = { hosted: false, owner: false, hostAdmin: false, slug: '', name: '' };
const hostOnlyHidden = () => environment.hosted && !environment.hostAdmin;
let users = [];
let feeds = new Map(); // who has a calendar feed: key -> { on, made, readAt } (loadOwnList)

// The template this environment reads (GET /api/settings' `template`: { id, name, appliedAt, skipped, ... }), and the words and
// home icon an owner set over it before templates changed (`ownWords`, `ownHomeIcon`, kept until the owner resets them).
let madeFrom = null;
let ownWords = {};
let ownHomeIcon = null;
// The Template tab's parts (plan-templates-redesign.md, step 11a), chosen in the heading's row (#tpl-subtabs). The address names
// the part: #template, #template/list, and #template/<id>/basics, /labels, /workspace, /phases, /reactions or /modules for one
// template's pages (`tplId`, '' for the environment's own). Declared here: the first section is shown before the rest of the page has loaded.
const TPL_PARTS = ['main', 'basics', 'labels', 'workspace', 'phases', 'reactions', 'modules', 'list'];
let tplPart = 'main';
let tplId = '';
let tplReady = false; // the templates have been read: the pages can draw
function useOwnerSettings(settings) {
  madeFrom = settings.template || null;
  ownWords = settings.ownWords || {};
  ownHomeIcon = settings.ownHomeIcon || null;
}

// A status line's message; a plain one clears after 3 s. Each new message cancels the last one's timer, so an earlier
// message's clearing never takes a later one with it (two saves within 3 s).
const sayTimers = new WeakMap();
function say(el, text, error = false) {
  clearTimeout(sayTimers.get(el));
  sayTimers.delete(el);
  el.textContent = text;
  el.classList.toggle('error', error);
  if (text && !error) sayTimers.set(el, setTimeout(() => { sayTimers.delete(el); el.textContent = ''; }, 3000));
}

async function copy(text, statusEl) {
  if (await copyOrShow(text) && statusEl) say(statusEl, 'copied');
}

function imgUrl(key, slot) {
  return `/img/${encodeURIComponent(key)}/${slot}?v=${Date.now()}`;
}

// --- the settings place (plan-settings-cleanup.md, step 3) ------------------------------------------------------------------
// Manage is a settings place (public/settings-place.js): a side list of sections in four groups, one section shown at a time.
//   You                    first: the person's own here, and the way to their profile (Thomas, 2026-12-20: it leads);
//   the environment's own  Basics, Sign-in, Joining, Language, Look (theme, reactions and icons, the pictures), Roles, Agents
//                          (the switches and every agent; Add agent or an agent's page in their place while one is open), Template, AI (shown while AI Assistant is installed)
//                          and Connections (on a server of one environment: what its settings turn on, status only);
//   Lists                  Users (the people), the spaces, About, Log;
//   Modules                Turn on (which modules are on, the ones to add), then a place per module that is on, by name
//                          (Conference's call features first; each module's card, the name it is shown as, its settings drawn
//                          by core from its manifest where it has any, its permissions, versions and Uninstall).
// Each section's markup is in admin.html (#manage-parts, one [data-part] per section), moved into its section once, so every
// element keeps its id and its listeners. Saving is each part's own, as before: only where things are drawn moved.
// The address names the section: #basics, #signin, ..., #users, #agents, #agents/add, #agent/<key>, #modules (Turn on), #modules/<id> (a module's
// place, or its card under Turn on while it is off), #you, #template and #template/<id>/<part>. With no address it opens
// Basics, as it did before You led the list.
const OWN_SECTIONS = ['basics', 'signin', 'joining', 'email', 'language', 'look', 'leftnav', 'roles', 'agents', 'template', 'ai', 'connections'];
const LIST_SECTIONS = ['users', 'spaces', 'about', 'log'];
const SECTION_ICON = { basics: 'sliders', signin: 'right-to-bracket', joining: 'user-plus', email: 'envelope', language: 'language', look: 'palette', leftnav: 'bars-staggered', roles: 'user-shield', agents: 'robot', template: 'shapes', ai: 'wand-magic-sparkles', connections: 'plug', users: 'users', spaces: 'door-open', about: 'circle-info', log: 'list-ul', modules: 'toggle-on', you: 'user' };
const sectionLabel = (id) => ({ basics: 'Basics', signin: 'Sign-in', joining: 'Joining', email: 'Email', language: 'Language', look: 'Look', leftnav: 'Left nav', roles: 'Roles', agents: 'Agents', template: 'Template', ai: 'AI', connections: 'Connections', users: 'Users', spaces: word('space', { many: true, cap: true }), about: 'About', log: 'Log', modules: 'Turn on', you: 'Account' })[id] || id;
const sectionLede = (id) => ({
  basics: 'Its name and icon, and the note people see first.',
  signin: 'What people see when they sign in.',
  joining: 'How new people get in.',
  email: 'The mail account notices are sent from.',
  language: 'Language, time and money for everyone here.',
  look: 'Colours, reactions, and the pictures people show as.',
  leftnav: 'The places in everyone\'s left nav.',
  roles: 'What each kind of person can do.',
  agents: 'AI helpers that work here, each for the person who added it.',
  template: `What this ${word('environment')} starts from: its words, tabs and ${word('module', { many: true })}.`,
  ai: 'The AI service, its key, and what AI may see.',
  connections: 'What this server connects to, and how to set it up.',
  users: 'Everyone who can sign in here.',
  spaces: `The ${word('space', { many: true })} here, in their order.`,
  about: 'This product, help, and the software it is built on.',
  log: `What went wrong here for this ${word('environment')}.`,
  modules: `Which ${word('module', { many: true })} are on, and new ones to add.`,
  you: `You in this ${word('environment')}.`,
})[id] || '';
const moduleLede = (name) => `How ${name} works here.`;
const placeItem = (id, extra = {}) => ({ id, label: sectionLabel(id), title: sectionLabel(id), icon: SECTION_ICON[id], lede: sectionLede(id), ...extra });
// A module's section: `module-<id>`; its address `modules/<id>`.
const moduleSection = (id) => `module-${id}`;
const moduleOfSection = (id) => (typeof id === 'string' && id.startsWith('module-') ? id.slice('module-'.length) : '');
const place = createSettingsPlace({
  idPrefix: 'manage',
  page: true,
  foot: true,
  links: [{ id: 'design-system', label: 'Design System', href: '/design-system/' }],
  label: 'Manage',
  groups: [
    { id: 'you', heading: 'You', items: [placeItem('you')] },
    { id: 'own', heading: word('environment', { cap: true }), items: OWN_SECTIONS.map((id) => placeItem(id, { hidden: id === 'ai' || id === 'connections' })) },
    { id: 'lists', heading: 'Lists', items: LIST_SECTIONS.map((id) => placeItem(id)) },
    { id: 'modules', heading: word('module', { many: true, cap: true }), items: [placeItem('modules')] },
  ],
  onSelect: (id) => onSection(id),
});
// Each part's markup into its section, once: the elements move, so their ids and listeners stay.
function fillSection(id, part = id) {
  const from = document.querySelector(`#manage-parts > [data-part="${part}"]`);
  const section = place.section(id);
  if (from && section) section.append(...from.childNodes);
  if (from) from.remove();
  return section;
}
$('manage').prepend(place.el);
for (const id of ['you', ...OWN_SECTIONS, ...LIST_SECTIONS, 'modules']) fillSection(id);
// The words of a label or a lede may follow the environment's words (loadBranding): drawn again once they are in.
function paintPlaceWords(envName = '') {
  for (const id of place.ids()) {
    if (moduleOfSection(id)) continue;
    place.setLabel(id, sectionLabel(id));
    const section = place.section(id);
    section.querySelector('.sdk-place-title').textContent = sectionLabel(id);
    const lede = section.querySelector('.sdk-place-lede');
    if (lede) lede.textContent = sectionLede(id);
  }
  place.setHeading('own', envName || word('environment', { cap: true }));
  place.setHeading('modules', word('module', { many: true, cap: true }));
}
// A count on a row of the list (the Modules group's Turn on while updates wait; Template while an offer waits).
function rowBadge(id, count, label) {
  const row = $(`manage-tab-${id}`);
  if (!row) return;
  row.querySelector('.badge')?.remove();
  row.dataset.tip = count ? label : '';
  if (!count) return;
  const badge = document.createElement('span');
  badge.className = 'badge update-badge badge-ok';
  badge.setAttribute('role', 'img');
  badge.setAttribute('aria-label', label);
  badge.textContent = count > 9 ? '9+' : String(count);
  row.querySelector('.sdk-place-dot').before(badge);
}

let aiFormLoaded = false; // read by the first section shown, so it is declared before any code runs (a let read earlier throws and stops the page)
// The Template section's pages (plan-templates-redesign.md, step 11a), chosen in the heading's row (#tpl-subtabs) while the
// section is shown.
let current = '';
// What an address asked of the section it opens (onSection reads it once): an agent's page, a template's page, a part to
// scroll to.
let asked = null;
let modulePart = ''; // the module whose place is shown ('conference' for Conference's)
const AI_MODULE = 'assistant'; // the module that turns AI on; the AI section is shown while it is installed
let modulesLoaded = false;
// A strip wider than the page scrolls inside itself (style.css): bring the chosen tab into it, the page left as it is.
function scrollToChosen(strip) {
  const on = strip.querySelector('.subtab.active');
  if (on && strip.scrollWidth > strip.clientWidth) {
    const t = on.getBoundingClientRect();
    const s = strip.getBoundingClientRect();
    if (t.left < s.left) strip.scrollLeft += t.left - s.left;
    else if (t.right > s.right) strip.scrollLeft += t.right - s.right;
  }
}
// In Agents, an agent's page (agent-page.js) is open while the address is #agent/<key>, and Add agent (agent-add.js) while it is
// #agents/add. Declared here: the first section is shown before the rest of the page has loaded.
let agentKey = '';
let agentAdding = false;
let agentAdd = null;
let agentShown = ''; // the agent the page was last opened for
let agentPage = null;
let agentsServer = false; // settings.agentTokens: the server's variable AGENT_TOKENS
let agentsOn = false; // settings.agents: this environment's own switch
let hour12 = true;
// The Template section's address (without the #): its page, and for a template's own pages the template.
const tplHash = () => (tplPart === 'main' ? 'template' : tplPart === 'list' ? `template/${tplPart}` : `template/${tplId || (madeFrom && madeFrom.id) || ''}/${tplPart}`);
function showTplPart(part, id = '') {
  tplPart = TPL_PARTS.includes(part) ? part : 'main';
  tplId = id;
  for (const el of place.section('template').querySelectorAll(':scope > [data-tpl-part]')) el.hidden = el.dataset.tplPart !== tplPart;
  for (const b of $('tpl-subtabs').querySelectorAll('.subtab')) {
    const on = b.dataset.tplPart === tplPart;
    b.classList.toggle('active', on);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  renderTplPart();
}
// The section a module's address opens: its place; else, while the list is in, its card under Turn on (off, or not installed).
function sectionOfModule(id) {
  if (place.section(moduleSection(id)) && place.shownIds().includes(moduleSection(id))) return moduleSection(id);
  return modulesLoaded ? 'modules' : '';
}
// Open what an address names (the hash without its #). A module's address that the list must answer first waits for it
// (loadModules opens it again).
let wantedModule = '';
function openAddress(hash) {
  let name = String(hash || '');
  const want = { agent: '', agentAdd: false, tpl: null, scrollTo: null, module: '' };
  const tm = /^template\/(?:([a-z][a-z0-9-]{0,31})\/)?(basics|labels|workspace|phases|reactions|modules|list)$/.exec(name);
  if (tm) { want.tpl = { part: tm[2], id: tm[1] || '' }; name = 'template'; }
  else if (name === 'template') want.tpl = { part: 'main', id: '' }; // the address of Template's own page
  const am = /^agent\/([A-Za-z0-9_-]{1,40})$/.exec(name);
  if (am) { want.agent = am[1]; name = 'agents'; }
  if (name === 'agents/add') { want.agentAdd = true; name = 'agents'; }
  if (name.startsWith('modules/')) {
    const id = decodeURIComponent(name.slice('modules/'.length));
    if (id === 'conference') name = moduleSection('conference');
    else {
      want.module = id;
      name = sectionOfModule(id) || 'modules';
      wantedModule = modulesLoaded ? '' : id;
    }
    if (name === 'modules') want.scrollTo = () => place.section(name).querySelector(`.module-card[data-id="${CSS.escape(id)}"]`);
  }
  let section = place.ids().includes(name) && !moduleOfSection(name) ? name : moduleOfSection(name) && place.section(name) ? name : '';
  // A link to an element (#words-panel, #add-space, a module's row on the Template pages) opens its section at it.
  if (!section && name) {
    const at = document.getElementById(name);
    const host = at && at.closest('.sdk-place-section');
    if (host) {
      section = host.dataset.tab;
      const inTpl = at.closest('[data-tpl-part]');
      if (section === 'template' && inTpl) want.tpl = { part: inTpl.dataset.tplPart, id: '' };
      want.scrollTo = () => at;
      want.focus = true;
    }
  }
  if (!section || !place.shownIds().includes(section)) section = place.shownIds().includes(section) ? section : 'basics';
  asked = want;
  place.select(section);
}
// What showing a section does (the place's onSelect): the address follows; the section draws what it needs.
function onSection(id) {
  const was = current;
  current = id;
  const want = asked || { agent: '', tpl: null, scrollTo: null };
  asked = null;
  agentKey = id === 'agents' ? want.agent : '';
  agentAdding = id === 'agents' && want.agentAdd === true;
  showAgent();
  if (was === 'ai' && id !== 'ai') leaveAiTab();
  if (id === 'ai') showAi();
  if (id === 'email' && was !== id) mailForm.load(); // opening its address again keeps what is typed
  if (id === 'connections') connections.load();
  if (id === 'template') showTplPart(want.tpl ? want.tpl.part : tplPart, want.tpl ? want.tpl.id : tplId);
  if (id === 'about') showCredits();
  if (id === 'log') showLog();
  if (id === 'leftnav') showLeftNav();
  const mod = moduleOfSection(id);
  modulePart = mod;
  if (mod && mod !== 'conference') place.section(id).append($('module-part-module')); // the one copy, in the place shown
  if (mod && modulesLoaded) drawModuleTab();
  nav.draw('secondary'); // the heading's row holds the Template section's pages only while it is shown
  if (id === 'template') requestAnimationFrame(() => scrollToChosen($('tpl-subtabs')));
  const hash = sectionHash(id);
  if (location.hash !== `#${hash}`) history.replaceState(null, '', `#${hash}`);
  // Who has a calendar feed changes on their own Profile, so Users asks again each time it opens.
  if (id === 'users' && users.length) loadOwnList().then(renderUsers);
  if (id === 'agents') readAgents();
  if (want.scrollTo) {
    requestAnimationFrame(() => {
      const at = want.scrollTo();
      if (!at) return;
      at.scrollIntoView({ block: 'start' });
      if (!want.focus) return;
      // The section's first field, or the control itself (#add-space).
      const field = at.matches('input, select, button, summary') ? at : at.querySelector('input[type="text"]') || at.querySelector('input, select, button, summary');
      if (field) field.focus({ preventScroll: true });
    });
  }
}
// Left nav (Thomas, 2026-12-20): the places everyone's left nav may show, one switch each (module-config.js,
// drawPlaceSwitches), drawn again each time it opens, since a module turned on or a map file chosen changes them. It waits
// for the module list.
let leftNavDraw = 0;
async function showLeftNav() {
  if (!modulesLoaded) return; // loadModules() calls again once the list is in
  const draw = ++leftNavDraw;
  const live = () => draw === leftNavDraw && current === 'leftnav';
  const count = await drawPlaceSwitches($('leftnav-places'), { modules: installedModules, status: $('leftnav-status'), live });
  if (live()) $('leftnav-none').hidden = count > 0;
}
const sectionHash = (id) => (id === 'template' ? tplHash() : id === 'agents' && agentKey ? `agent/${encodeURIComponent(agentKey)}` : id === 'agents' && agentAdding ? 'agents/add' : moduleOfSection(id) ? `modules/${encodeURIComponent(moduleOfSection(id))}` : id);
// The About tab's Open-source software list (#773): public/credits.json, drawn once, as text and never as markup. A group
// is a heading and a list; each line is the name, what it is for, its licence and link, and a "Licence text" disclosure
// (a native <details>, so the keyboard and screen readers have it) with the notice the licence asks us to show. An entry of
// kind "own" is our own artwork: one plain line ("Made by Coffee Pub."), no licence, link or licence text.
let creditsShown = false;
async function showCredits() {
  if (creditsShown) return;
  creditsShown = true;
  const status = $('credits-status');
  const make = (tag, text, cls) => { const el = document.createElement(tag); if (text) el.textContent = text; if (cls) el.className = cls; return el; };
  try {
    const res = await fetch('/credits.json');
    if (!res.ok) throw new Error(String(res.status));
    const { components } = await res.json();
    const box = $('credits-list');
    box.replaceChildren();
    const groups = [...new Set(components.map((c) => c.group))];
    for (const group of groups) {
      box.append(make('h3', group));
      const ul = make('ul', '', 'credit-list');
      for (const c of components.filter((x) => x.group === group)) {
        const li = make('li', '', 'credit');
        const head = make('div', '', 'credit-head');
        head.append(make('strong', c.name));
        if (c.version) head.append(make('span', c.version, 'sdk-card-sub'));
        li.append(head, make('div', c.use, 'sdk-card-sub'));
        if (c.kind === 'own') {
          // Our own work: said in plain words, with no licence, link or licence text.
          li.append(make('div', c.notice || 'Made by Coffee Pub.', 'credit-meta'));
          ul.append(li);
          continue;
        }
        const meta = make('div', '', 'credit-meta');
        meta.append(make('span', c.licence));
        if (/^https:\/\//.test(c.link)) {
          const a = make('a', 'Website');
          a.href = c.link;
          a.target = '_blank';
          a.rel = 'noopener';
          a.setAttribute('aria-label', `${c.name} website`);
          meta.append(a);
        }
        li.append(meta);
        // The shared More disclosure (.sdk-more, public/settings-place.js), worded "Licence text".
        const more = make('details', '', 'sdk-more');
        more.append(make('summary', 'Licence text'));
        const moreBody = make('div', '', 'sdk-more-body');
        moreBody.append(make('p', [c.notice, `Licence: ${c.licence}. The full text is kept in the source, at ${c.licenceFile}.`].filter(Boolean).join('\n'), 'credit-notice'));
        more.append(moreBody);
        li.append(more);
        ul.append(li);
      }
      box.append(ul);
    }
    status.textContent = '';
  } catch {
    creditsShown = false;
    status.textContent = "The list of open-source software didn't load. Open this tab again to retry.";
    status.classList.add('error');
  }
}
// The Log tab (plan-server-log.md, section 9; step 4): this environment's own server log (GET /api/server-log, owners and the
// admin only, as Manage is), drawn by the same list the host console's Log section draws. It is made the first time the tab
// opens once the page has its words and its people (logReady), and reads its lines then. A line names a person by their name,
// as they are now, with the account key under it, so a key still finds its line in the search.
let logReady = false;
let serverLog = null;
function showLog() {
  if (!logReady) return;
  if (!serverLog) {
    serverLog = mountServerLog($('server-log'), {
      api,
      url: '/api/server-log',
      word,
      whoName: (key) => { const u = users.find((x) => x.key === key); return !u ? '' : u.agent === true ? agentName(u) : u.displayName || ''; }, // the role is said under it
      product: productName(),
      version: (document.querySelector('[data-brand="version"]') || {}).textContent || '',
      menu: (trigger, items) => openHostMenu(trigger, items),
      note: (text, kind) => showNote(text, '', kind === 'danger' ? 'danger' : 'info'),
    });
  }
  serverLog.show();
}
$('tpl-subtabs').addEventListener('click', (event) => {
  const b = event.target.closest('.subtab');
  if (!b) return;
  const part = b.dataset.tplPart;
  const was = tplPart;
  // Basics and Labels keep the template being worked on; the others have none.
  openAddress(part === 'main' ? 'template' : part === 'list' ? `template/${part}` : `template/${tplId || (madeFrom && madeFrom.id) || ''}/${part}`);
  if (tplPart !== was) place.el.querySelector('.sdk-place-body').scrollTop = 0;
});
window.addEventListener('hashchange', () => openAddress(location.hash.slice(1)));
// A section shown or drawn later (AI, a module's place, a module's row on the Template pages) is opened again once the page has
// drawn it (init), unless the person has gone elsewhere meanwhile.
const firstHash = location.hash.slice(1);
openAddress(firstHash);
const openedAs = location.hash;

$('add-toggle').addEventListener('click', () => {
  $('add-user').hidden = !$('add-user').hidden;
  if (!$('add-user').hidden) $('new-login').focus();
});
$('add-cancel').addEventListener('click', () => {
  $('add-user').hidden = true;
  $('add-user').reset();
  $('new-link').checked = true;
});

// --- Agents: every agent here, Add agent and an agent's page (Thomas, 2026-12-31, issue #2109) ----------------------------------------
// Users lists the people; every agent, a person's own or a set-up agent, is here, with whose it is and how it stands.
const whoseAgent = (u) => (u.kind === 'setup' ? u.madeBy : u.onBehalfOf) || null;
const agentsOfPerson = (key) => users.filter((u) => u.agent === true && u.kind !== 'setup' && u.onBehalfOf && u.onBehalfOf.key === key).map((u) => ({ key: u.key, name: u.displayName }));
function renderAgents() {
  const list = users.filter((u) => u.agent === true);
  const rows = list.map((a) => agentRow(a, { href: `#agent/${encodeURIComponent(a.key)}`, about: [whoseAgent(a) && whoseAgent(a).name ? `${word('owner', { cap: true })}: ${whoseAgent(a).name}` : '', worksText(a, spaces, word)] }));
  const drawn = $('agents-list').contains(document.activeElement) ? document.activeElement.dataset.agentRow : '';
  $('agents-list').replaceChildren(...rows);
  if (drawn) rows.find((row) => row.dataset.agentRow === drawn)?.focus(); // drawn again under the keyboard
  $('agents-list-section').hidden = !agentsServer;
  $('agents-empty').hidden = !agentsOn || list.length > 0;
  $('agents-off-line').hidden = agentsOn || !list.length;
  $('add-agent-toggle').hidden = !agentsOn;
}
// Read again whenever the section shows or this tab comes back: an app may have signed in, or another tab may have added one.
async function readAgents() {
  if (!users.length) return; // the first read is on its way (init)
  try { await loadUsers(); } catch { /* the list keeps what it knew */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && current === 'agents') readAgents(); });

// The agent's page, Add agent, or the list. Called as Agents is shown, and again once the users are in (init).
function showAgent() {
  $('agents-main').hidden = Boolean(agentKey) || agentAdding;
  $('agent-add').hidden = !agentAdding;
  if (!agentAdding && agentAdd) agentAdd.close();
  if (!agentKey) {
    $('agent-page').hidden = true;
    agentShown = '';
    if (agentPage) agentPage.close();
  }
  if ((!agentKey && !agentAdding) || !users.length) return; // drawn again once the users are in
  const shared = {
    api, say, word,
    me: () => me,
    owner: () => true, // Manage is theirs alone
    back: { href: '#agents', label: 'Agents' },
    onChanged: (changed) => { users = users.map((u) => (u.key === changed.key ? { ...u, ...changed } : u)); renderUsers(); },
  };
  if (agentAdding) {
    agentAdd ||= mountAgentAdd($('agent-add'), {
      ...shared,
      setup: () => setupOn,
      onMade: (user) => { users = [...users.filter((u) => u.key !== user.key), { ...user, online: null }]; renderUsers(); },
      onDone: (user) => { history.replaceState(null, '', `#agent/${encodeURIComponent(user.key)}`); openAddress(location.hash.slice(1)); }, // in place of the form, so Back is the list
    });
    window.scrollTo(0, 0);
    agentAdd.open();
    return;
  }
  const user = users.find((u) => u.key === agentKey && u.agent === true);
  if (!user) { // gone, or not an agent: the list
    agentKey = '';
    history.replaceState(null, '', '#agents');
    showAgent();
    return;
  }
  $('agent-page').hidden = false;
  if (!agentPage) {
    agentPage = mountAgentPage({
      ...shared,
      spaces: () => spaces,
      moduleName: (id) => shownName(installedModules.find((m) => m.id === id) || bundledModules.find((b) => b.id === id)), // this environment's name for it, '' when unknown
      hour12: () => hour12,
      agentsOf: agentsOfPerson,
      viewer: 'manager',
      rolesHref: '#roles',
      onChanged: (changed) => { shared.onChanged(changed); loadOwnList().then(renderUsers); }, // the person's hold follows an agent turned off or on
      onDeleted: (key) => { users = users.filter((u) => u.key !== key); renderUsers(); agentShown = ''; location.hash = '#agents'; },
    });
  }
  if (agentShown !== agentKey) {
    agentShown = agentKey;
    window.scrollTo(0, 0);
    agentPage.open(user);
  }
}

// A card is just a roster row now: status, a thumbnail, quick mute/kick for
// whoever is live, and a link to their profile page, which is the one place
// any of a user's own settings actually get edited (see profile.js).
const AGE_WORDS = { closed: 'closed: under 13', guardian: 'waiting for a parent', email: 'waiting: no email set up to ask a parent' };
function fill(card, user) {
  card.dataset.key = user.key;
  card.querySelector('[data-name]').textContent = user.displayName;
  card.querySelector('[data-login]').textContent = user.login;
  card.querySelector('[data-role]').textContent = roleLabel(user);
  card.querySelector('[data-key]').textContent = user.key;
  card.querySelector('[data-thumb]').src = imgUrl(user.key, 'profile');
  card.querySelector('[data-action="edit"]').href = `/profile/${encodeURIComponent(user.key)}`;
  // New link: not for the admin (its sign-in is not an owner's to change; the server refuses it), someone kept out for their age (it lets them no further) or your own row (it would sign
  // you out here; your profile has it).
  card.querySelector('[data-action="link"]').hidden = user.role === 'admin' || Boolean(user.held) || (me && me.key === user.key);
  // An owner turned off one of their agents (plan-agent-owners.md, decision 22): they can't connect another until an owner lets them.
  // Kept out for their age (plan-minors.md, step 1): why, never the date, and the way to put a wrong one right.
  card.querySelector('[data-age]').textContent = AGE_WORDS[user.held] || '';
  card.querySelector('[data-age]').hidden = !AGE_WORDS[user.held];
  card.querySelector('[data-action="birth-date"]').hidden = !user.held;
  const held = user.agentsOff === true;
  card.querySelector('[data-held]').hidden = !held;
  card.querySelector('[data-action="allow-agents"]').hidden = !held;
  card.querySelector('[data-mfa]').hidden = !user.mfaEnrolled;
  // Whether they have a calendar feed (plan-google-calendar.md): never the address, only on or off, with Turn off.
  const feedOn = Boolean(feeds.get(user.key)?.on);
  card.querySelector('[data-feed]').hidden = !feedOn;
  card.querySelector('[data-action="feed-off"]').hidden = !feedOn;
  renderLive(card, user.online);
}

function renderLive(card, online) {
  const dot = card.querySelector('[data-dot]');
  dot.classList.toggle('online', !!online);
  dot.dataset.tip = online ? 'in a call' : 'offline';
  const live = card.querySelector('[data-live]');
  const inSpace = online && online.space ? spaces.find((r) => r.id === online.space) : null;
  live.textContent = online ? `${inSpace ? `in ${inSpace.name} · ` : ''}${online.micOn ? 'mic on' : 'mic off'} · ${online.cameraOn ? 'camera on' : 'camera off'}` : '';
  card.querySelector('[data-action="mute"]').hidden = !online || !online.micOn;
  card.querySelector('[data-action="kick"]').hidden = !online;
}

function cardFor(user) {
  let card = userCards.get(user.key);
  if (card) return card;
  card = $('user-card').content.firstElementChild.cloneNode(true);
  userCards.set(user.key, card);
  $('users').appendChild(card);
  wire(card);
  return card;
}

function userOf(card) {
  return users.find((u) => u.key === card.dataset.key);
}

function wire(card) {
  card.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-action]');
    if (!button || !card.contains(button)) return;
    const user = userOf(card);
    const action = button.dataset.action;
    if (action === 'mute') {
      api('POST', `/api/users/${user.key}/mute`, { muted: true }).then(refreshLive).catch((err) => say($('party-status'), err.message, true));
    } else if (action === 'feed-off') {
      if (!await confirmDialog({ title: `Turn off ${user.displayName}'s calendar feed?`, message: 'Their address stops working. They can make a new one.', action: 'Turn off', kind: 'destructive' })) return;
      api('DELETE', `/api/users/${user.key}/feed`)
        .then(() => { feeds.delete(user.key); fill(card, user); say($('party-status'), 'calendar feed turned off'); })
        .catch((err) => say($('party-status'), err.message, true));
    } else if (action === 'birth-date') {
      const body = document.createElement('div');
      body.className = 'sdk-stack';
      const about = document.createElement('p');
      about.textContent = 'They are kept out because of the date they gave. If it was a slip, type the right one.';
      const end = document.createElement('span');
      body.append(about, end);
      const born = birthDateField(end, await loadBranding(), { ask: 'When were they born?', note: '' });
      if (!await confirmDialog({ title: `Correct ${user.displayName}'s birth date`, body, action: 'Save' })) return;
      try {
        await api('PUT', `/api/users/${encodeURIComponent(user.key)}/birth-date`, { ...born.sent(), confirm: true });
        await loadUsers();
        say($('party-status'), users.find((u) => u.key === user.key)?.held ? `${user.displayName} is still kept out` : `${user.displayName} can come in`);
      } catch (err) {
        say($('party-status'), err.message, true);
      }
    } else if (action === 'allow-agents') {
      // Lifts the hold; the agents that are off stay off (PATCH /api/users/:key { agentsOff: false }).
      button.disabled = true;
      try {
        const { user: changed } = await api('PATCH', `/api/users/${encodeURIComponent(user.key)}`, { agentsOff: false });
        users = users.map((u) => (u.key === user.key ? { ...u, ...changed, agentsOff: changed.agentsOff === true } : u));
        ties.set(user.key, { ...ties.get(user.key), agentsOff: false });
        renderUsers();
        say($('party-status'), `${user.displayName} can connect agents again`);
      } catch (err) {
        say($('party-status'), err.message, true);
      } finally {
        button.disabled = false;
      }
    } else if (action === 'link') {
      // Their personal link (POST /api/users/:key/link, the same one their profile's Regenerate makes), shown on the row to copy.
      const row = card.querySelector('[data-link-row]');
      if (!await confirmDialog({ title: `Make a new link for ${user.displayName}?`, message: 'Any link they had stops working, and they are signed out everywhere. Their agents, and the set-up agents they connected, are disconnected too.', action: 'New link', kind: 'destructive' })) return;
      row.hidden = true;
      card.querySelector('[data-link]').textContent = '';
      api('POST', `/api/users/${encodeURIComponent(user.key)}/link`)
        .then(({ user: changed }) => {
          card.querySelector('[data-link]').textContent = changed.link || '';
          card.querySelector('[data-link-hint]').textContent = 'Signs them in without a password. Works until you make a new one.';
          row.hidden = !changed.link;
          say($('party-status'), 'link made');
          card.querySelector('[data-action="link-copy"]').focus();
        })
        .catch((err) => say($('party-status'), err.message, true));
    } else if (action === 'link-copy') {
      copy(card.querySelector('[data-link]').textContent, $('party-status'));
    } else if (action === 'kick') {
      if (!await confirmDialog({ title: `Kick ${user.displayName} from the call?`, message: 'They can rejoin.', action: 'Kick', kind: 'destructive' })) return;
      api('POST', `/api/users/${user.key}/kick`).then(refreshLive).catch((err) => say($('party-status'), err.message, true));
    }
  });
}

function renderUsers() {
  const rows = users.filter((u) => u.agent !== true); // the agents are in Agents
  for (const user of rows) fill(cardFor(user), user);
  for (const [key, card] of userCards) {
    if (!rows.some((u) => u.key === key)) {
      card.remove();
      userCards.delete(key);
    }
  }
  sayInCall();
  renderAgents();
  renderSpaces(); // the member lists follow the users
}

// How many people are in a call: an agent is never in one, so it is not counted.
function sayInCall() {
  const people = users.filter((u) => u.agent !== true);
  $('party-status').textContent = `${people.filter((u) => u.online).length} of ${people.length} in a call`;
}

async function refreshLive() {
  try {
    const status = await api('GET', '/api/status');
    const byKey = new Map(status.users.map((u) => [u.key, u]));
    users = users.map((u) => ({ ...u, online: byKey.get(u.key)?.online || null }));
    for (const user of users) if (!ownedAgent(user)) renderLive(cardFor(user), user.online);
    sayInCall();
  } catch (err) {
    // leave the last known state
  }
}

// Who has a calendar feed (feeds, above), and which agent is whose (an agent's `onBehalfOf` or `madeBy`, a person's `agents`): /api/status
// leaves them out (the access key reads that), so they come from the owners' own list of users.
let ties = new Map(); // account key -> { onBehalfOf }, { madeBy } or { agents }
const withTies = (list) => list.map((u) => ({ ...u, ...ties.get(u.key) }));
let keptOut = []; // the people kept out for their age: /api/status leaves them out too
async function loadOwnList() {
  try {
    const own = (await api('GET', '/api/users')).users;
    feeds = new Map(own.filter((u) => u.calendarFeed?.on).map((u) => [u.key, u.calendarFeed]));
    keptOut = own.filter((u) => u.held);
    ties = new Map(own.map((u) => [u.key, { ...(u.onBehalfOf ? { onBehalfOf: u.onBehalfOf } : {}), ...(u.madeBy ? { madeBy: u.madeBy } : {}), ...(u.agents ? { agents: u.agents } : {}), held: u.held, agentsOff: u.agentsOff === true }]));
    users = withTies([...users, ...keptOut.filter((k) => !users.some((u) => u.key === k.key))]);
  } catch {
    // keeps what it knew
  }
}

async function loadUsers() {
  const [status] = await Promise.all([api('GET', '/api/status'), loadOwnList()]);
  users = withTies([...status.users, ...keptOut]);
  spaces = status.spaces || spaces;
  renderUsers();
}

// --- roles ---------------------------------------------------------------------
// A grid: one row per permission, one column per role. Owner is always all
// on and disabled; the others save the moment a box is clicked.

// The columns are the server's (GET /api/roles, `columns`): the five, then the agent's while AGENT_TOKENS is on. A cell the
// column can never have shows no box (plan-agent-matrix.md, decision 6), and an agent-only row ("Agents") has a box only in
// the agent column.
// The set-up agent's column (plan-agent-matrix.md, decision 3) follows the Agent column while the server's AGENT_SETUP is on.
const AGENT_COLUMN = 'agent';
const SETUP_COLUMN = 'setup';
const AGENT_COLUMNS = [AGENT_COLUMN, SETUP_COLUMN];
const roleHeading = (role) => (role === AGENT_COLUMN ? 'Agent' : role === SETUP_COLUMN ? 'Set-up agent' : word(role, { cap: true }));

function renderRoles({ permissions, roles, columns = ['owner', 'moderator', 'member', 'visitor', 'guest'], never = {} }) {
  const label = roleHeading;
  const neverOf = (role) => new Set(never[role] || []);
  const nevers = Object.fromEntries(columns.map((role) => [role, neverOf(role)]));
  const hasAgent = columns.includes(AGENT_COLUMN);
  const rowColumn = (p) => p.column || AGENT_COLUMN; // the one agent column with a box on an agent-only row
  const rows = ['<thead><tr><th scope="col"><span class="visually-hidden">What they can do</span></th>' + columns.map((role) => `<th scope="col" class="is-center">${escapeHtml(label(role))}</th>`).join('') + '</tr></thead><tbody>'];
  let group = null;
  for (const p of permissions) {
    if (p.agentOnly && !columns.includes(rowColumn(p))) continue;
    if (p.group !== group) {
      group = p.group;
      rows.push(`<tr class="sdk-table-group"><th scope="colgroup" colspan="${columns.length + 1}"><span class="sdk-group-name">${escapeHtml(group)}</span></th></tr>`);
    }
    // A library's "See every file" (plan-vault-privacy.md): the one row that says what it does, and a guest can never have it.
    const seesAll = /^module\.[a-z0-9-]+\.see_all$/.test(p.key);
    const about = seesAll ? `Lets this role open files that were not shared with them. Off by default for ${word('moderator', { many: true })}; ${word('owner', { many: true })} always can.` : '';
    rows.push(`<tr><th scope="row">${escapeHtml(p.label)}${about ? `<span class="sdk-table-sub">${escapeHtml(about)}</span>` : ''}</th>` + columns.map((role) => {
      if (p.agentOnly && role !== rowColumn(p)) return '<td class="is-center"></td>'; // an agent-only row: a box only in its own agent column
      if (AGENT_COLUMNS.includes(role) && nevers[role].has(p.key)) return '<td class="is-center"></td>'; // never this agent column's: nothing drawn, the cell kept
      if (role === 'visitor' && nevers.visitor.has(p.key)) return '<td class="is-center"></td>'; // a visitor never writes in a module: no box
      const guestLocked = role === 'guest' && nevers.guest.has(p.key); // the server refuses guests whatever the box says
      const locked = role === 'owner' || guestLocked;
      const why = guestLocked ? `${word('guest', { many: true, cap: true })} can never do this` : `${word('owner', { many: true, cap: true })} can always do this`;
      return `<td class="is-center"><input type="checkbox" data-role="${role}" data-perm="${p.key}" ${(roles[role] || {})[p.key] && !guestLocked ? 'checked' : ''} ${locked ? `disabled title="${escapeHtml(why)}"` : ''} ${seesAll && !locked ? `title="${escapeHtml(about)}"` : ''} aria-label="${escapeHtml(p.label)}, ${escapeHtml(label(role))}"></td>`;
    }).join('') + '</tr>');
  }
  rows.push('</tbody>');
  $('roles-table').innerHTML = rows.join('');
  $('roles-agent-never').hidden = !hasAgent; // what an agent can never do, once, under the grid
}
// The Roles tab shows no row for a permission an update asks for until the update is approved: say which modules wait, once,
// under the grid (the approval is in Manage > Modules, which this page's reader can open).
function renderRolesWaiting() {
  const el = $('roles-waiting');
  if (!el) return;
  const waiting = installedModules.filter(waitsForApproval).filter((m) => m.pending?.permissions?.length);
  el.hidden = !waiting.length;
  el.replaceChildren();
  for (const m of waiting) {
    const line = document.createElement('p');
    line.className = 'sdk-hint';
    line.append(`Approve the update to ${shownName(m)} in Manage > `);
    const link = document.createElement('a');
    link.href = '#modules';
    link.textContent = word('module', { many: true, cap: true });
    line.append(link, ` to see its new permissions here.`);
    el.append(line);
  }
}
async function loadRoles() {
  renderRoles(await api('GET', '/api/roles'));
}
$('roles-table').addEventListener('change', async (event) => {
  const box = event.target;
  if (!box.dataset.role) return;
  try {
    await api('PATCH', `/api/roles/${box.dataset.role}`, { [box.dataset.perm]: box.checked });
    say($('roles-status'), 'saved');
  } catch (err) {
    box.checked = !box.checked;
    say($('roles-status'), err.message, true);
  }
});

// --- spaces ---------------------------------------------------------------------
// A roster, same as Users: click a space to configure it on its own page
// (/spaces/<id>) instead of editing it inline in this list.

let spaces = [];
const spaceRows = new Map();

function spaceRowFor(space) {
  let row = spaceRows.get(space.id);
  if (row) return row;
  row = $('space-card').content.firstElementChild.cloneNode(true);
  applyWords(row); // the template's data-fill (Edit space), in this environment's words
  row.dataset.space = space.id;
  spaceRows.set(space.id, row);
  $('spaces').appendChild(row);
  return row;
}

const PROFILE_LABELS = { roleplaying: 'Participant images', participants: 'Participant images', characters: 'Character images' };

function fillSpaceRow(row, space, index) {
  const img = row.querySelector('[data-thumb]');
  img.hidden = !space.hasImage;
  if (space.hasImage) img.src = `/img/space/${space.id}?v=${Date.now()}`;
  row.querySelector('[data-thumb-fallback]').hidden = space.hasImage;
  row.querySelector('[data-name]').textContent = space.name;
  const count = space.members.length;
  const who = `${count} ${word('member', { many: count !== 1 })}`;
  row.querySelector('[data-meta]').textContent = `${who} · ${PROFILE_LABELS[space.profile] || 'Roleplaying'}`;
  row.querySelector('[data-action="edit"]').href = setupHref(space.id);
  // "Made by Claude (Thomas's set-up agent)" and Keep, until an owner chooses Keep.
  drawMadeMark(row.querySelector('[data-made]'), space, {
    api, word,
    onKept: () => { delete space.madeBy; fillSpaceRow(row, space, index); say($('spaces-status'), 'Kept'); },
    onError: (text) => say($('spaces-status'), text, true),
  });
  // Hide whichever arrow would be a no-op at that end of the list.
  row.querySelector('[data-action="space-up"]').hidden = index <= 0;
  row.querySelector('[data-action="space-down"]').hidden = index >= spaces.length - 1;
}

function renderSpaces() {
  spaces.forEach((space, index) => {
    const row = spaceRowFor(space);
    fillSpaceRow(row, space, index);
    $('spaces').appendChild(row); // also fixes the row's position after a reorder
  });
  for (const [id, row] of spaceRows) {
    if (!spaces.some((r) => r.id === id)) {
      row.remove();
      spaceRows.delete(id);
    }
  }
  $('spaces-status').textContent = `${spaces.length} ${word('space', { many: spaces.length !== 1 })}`;
  renderInviteSpaces();
}

async function saveSpaceOrder() {
  try {
    await api('POST', '/api/spaces/order', { order: spaces.map((r) => r.id) });
  } catch (err) {
    say($('spaces-status'), err.message, true);
  }
}

// A space is set up in its Set up panel (plan-setup-panel.md, step 6): /?setup=<id> enters it and opens the panel. Over
// a call (this page in the space page's frame) the space page underneath does it, so the call keeps running
// (app:enter-space { action: 'setup' }); anywhere else the whole window goes there.
const setupHref = (id) => `/?setup=${encodeURIComponent(id)}`;
function openSetup(id) {
  if (overCall()) {
    try {
      const doc = window.parent.document;
      const handled = !doc.dispatchEvent(new window.parent.CustomEvent('app:enter-space', { detail: { id, action: 'setup' }, cancelable: true }));
      if (handled) return;
    } catch {
      // not the space page's own frame: the window goes
    }
  }
  let win = window;
  try {
    if (window.top.location.origin === location.origin) win = window.top;
  } catch {
    // framed by another origin: this page goes
  }
  win.location.href = setupHref(id);
}

$('spaces').addEventListener('click', (event) => {
  const edit = event.target.closest('[data-action="edit"]');
  if (edit && !(event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) {
    event.preventDefault();
    openSetup(edit.closest('.user-card').dataset.space);
    return;
  }
  const button = event.target.closest('[data-action="space-up"], [data-action="space-down"]');
  if (!button) return;
  const id = button.closest('.user-card').dataset.space;
  const index = spaces.findIndex((r) => r.id === id);
  const swapWith = button.dataset.action === 'space-up' ? index - 1 : index + 1;
  if (index < 0 || swapWith < 0 || swapWith >= spaces.length) return;
  [spaces[index], spaces[swapWith]] = [spaces[swapWith], spaces[index]];
  renderSpaces();
  saveSpaceOrder();
});

// Add <space>: the one form (space-add.js; the top bar's "+ New <space>" and Home's Add open it too). A refusal reads in the form.
$('add-space').addEventListener('click', async () => {
  const space = await openSpaceAdd({ api, word, owner: true });
  if (space) openSetup(space.id); // into the new space with Set up open: its picture and the rest right away
});

$('add-user').addEventListener('submit', async (event) => {
  event.preventDefault();
  $('add-error').hidden = true;
  try {
    const { user } = await api('POST', '/api/users', {
      login: $('new-login').value,
      displayName: $('new-name').value,
      role: $('new-role').value,
      password: $('new-password').value,
      passwordless: $('new-link').checked,
    });
    users.push({ ...user, online: null });
    renderUsers();
    $('add-user').reset();
    $('new-link').checked = true;
    $('add-user').hidden = true;
    location.href = `/profile/${encodeURIComponent(user.key)}`; // set up their images etc. right away
  } catch (err) {
    $('add-error').textContent = err.message;
    $('add-error').hidden = false;
  }
});

// Agents (plan-agent-access.md): the server's variable makes them available; the switch is this environment's own. With the
// variable off the section says so and offers nothing.
function paintAgents(settings) {
  agentsServer = settings.agentTokens === true;
  agentsOn = agentsServer && settings.agents === true;
  if (settings.agentSetup !== undefined) setupServer = agentsServer && settings.agentSetup === true;
  if (settings.setupAgents !== undefined) setupOn = setupServer && settings.setupAgents === true;
  $('agents-off-server').hidden = agentsServer;
  $('agents-on-server').hidden = !agentsServer;
  $('set-agents').checked = agentsOn;
  // Set-up agents (plan-admin-agent.md): the switch while the server has them.
  $('setup-agents-on-server').hidden = !setupServer;
  $('set-setup-agents').checked = setupOn;
  renderAgents();
}
let setupServer = false; // settings.agentSetup: the server's AGENT_SETUP (with AGENT_TOKENS)
let setupOn = false; // settings.setupAgents: this environment's own switch
$('set-setup-agents').addEventListener('change', async (e) => {
  const box = e.target;
  box.disabled = true;
  if (await saveSettings({ setupAgents: box.checked }, $('setup-agents-status'))) paintAgents({ agentTokens: agentsServer, agents: agentsOn, setupAgents: box.checked });
  else box.checked = !box.checked; // refused: as it was
  box.disabled = false;
  box.focus();
});
$('set-agents').addEventListener('change', async (e) => {
  const box = e.target;
  box.disabled = true;
  if (await saveSettings({ agents: box.checked }, $('agents-status'))) paintAgents({ agentTokens: agentsServer, agents: box.checked });
  else box.checked = !box.checked; // refused: as it was
  box.disabled = false;
  box.focus();
});
// The Guests section: the host's switch makes the door available; each space opens itself (Who can enter). With the host's
// switch off, one plain line. There is no owner switch.
function paintGuestDoor(settings) {
  const on = settings.guestDoorHost === true;
  const guests = word('guest', { many: true, cap: true });
  const guestsLow = word('guest', { many: true });
  $('guest-door-off').hidden = on;
  $('guest-door-off').textContent = `${guests} can't come in from the sign-in page here. The host turns that on for this ${word('environment')}.`;
  $('guest-door-on').hidden = !on;
  $('guest-door-line').textContent = `${guests} come in from the sign-in page with a name and no account, for ${settings.guestHours || 24} hours, and only into ${word('space', { many: true })} set to Anyone, including ${guestsLow}.`;
  $('guest-door-next').textContent = `To let ${guestsLow} in, open ${word('space', { a: true })} and set Who can enter to Anyone, including ${guestsLow}.`;
}
async function saveSettings(patch, statusEl) {
  try {
    const answer = await api('PATCH', '/api/settings', patch);
    if (answer && answer.settings) {
      useOwnerSettings(answer.settings);
    }
    await loadBranding();
    say(statusEl, 'saved');
    return true;
  } catch (err) {
    say(statusEl, err.message, true);
    return false;
  }
}
$('save-settings').addEventListener('click', () => saveSettings({ environmentName: $('set-environment-name').value }, $('settings-status')));
// The home icon, on the Template tab (addendum 2): saved on its own.
// (The words and the home icon are on the Template tab's Experience Labels and Environment Basics pages, below.)
// After the words or the template change: the page's own words (data-word and data-fill are done by loadBranding), then the
// parts this page draws with word().
async function wordsChanged(settings) {
  if (settings) useOwnerSettings(settings);
  await loadBranding();
  loadRoles().catch(() => {});
  loadModules().catch(() => {});
  loadEnvironment().catch(() => {});
}

// Language, time and money: the currency list is the one every picker uses (window.hostCurrency, from /sdk/host.js): the
// common ones first, then every other the server takes, by name, plus whatever is set if it is in neither (so a code chosen
// elsewhere is shown, not lost). Without the server's list it falls back to the browser's.
let picker = null; // the searchable list over the select (host.ui.currencySelect's)
async function fillCurrencies(current) {
  const select = $('set-currency');
  let currencies;
  try { ({ currencies } = await api('GET', '/api/currencies')); } catch (err) { currencies = undefined; }
  if (picker) picker.destroy();
  picker = window.hostCurrency.select(select, { value: current, currencies });
}
$('save-locale').addEventListener('click', () => saveSettings({ language: $('set-language').value, clock: $('set-clock').value, currency: $('set-currency').value }, $('locale-status')));
$('save-features').addEventListener('click', () => saveSettings({
  maxQuality: Number($('set-max-quality').value),
  pictureScale: Number($('set-picture-scale').value),
  allowScreenShare: $('set-allow-screen-share').checked,
  allowAsides: $('set-allow-asides').checked,
  allowPrivate: $('set-allow-private').checked,
  showEveryone: $('set-show-everyone').checked,
  allowReactions: $('set-allow-reactions').checked,
}, $('features-status')));
// The welcome note (#870): GET/PUT /api/environment/welcome. The box shows what the server kept (its cleaned text).
let welcomeMax = 4000;
function paintWelcome(view) {
  welcomeMax = view.maxLength || welcomeMax;
  $('set-welcome').value = view.note ? view.note.text : '';
  $('remove-welcome').hidden = !view.note;
  countWelcome();
}
function countWelcome() {
  const n = $('set-welcome').value.length;
  const p = $('welcome-count');
  p.textContent = `${n} of ${welcomeMax} characters`;
  p.classList.toggle('error', n > welcomeMax);
  $('save-welcome').disabled = n > welcomeMax;
}
async function saveWelcome(text, statusText) {
  const status = $('welcome-status');
  say(status, 'saving...');
  try {
    paintWelcome(await api('PUT', '/api/environment/welcome', { text }));
    say(status, statusText);
  } catch (err) { say(status, err.message, true); }
}
$('set-welcome').addEventListener('input', countWelcome);
// Preview: opens the welcome dialog as people meet it, for the text as it stands (nothing is marked seen or saved).
writePreview($('set-welcome-field'), { textarea: $('set-welcome'), launch: (text) => previewWelcome(text), empty: 'No note yet.', idPrefix: 'set-welcome' });
$('save-welcome').addEventListener('click', () => saveWelcome($('set-welcome').value, 'saved'));
$('remove-welcome').addEventListener('click', () => saveWelcome('', 'removed'));
api('GET', '/api/environment/welcome').then(paintWelcome).catch(() => {});

$('save-login').addEventListener('click', () => saveSettings({ loginText: $('set-login-text').value, mfaRequired: $('set-mfa-required').checked }, $('login-status')));

// --- theme -------------------------------------------------------------------
// A chooser (the default theme, + every saved theme) and a
// Light/Dark switch, plus the same seven color inputs, used to create/edit
// whichever theme and mode is picked rather than a single live override.
// Every theme holds a light and a dark set (either may be missing: the
// other then stands in); the default theme's two come from the server and
// can't be edited.
const TC = window.ThemeColour; // public/theme-colour.js (the picks and the Auto formulas, shared with the server), loaded by admin.html
// The key of a theme set IS the colour role (server/store.js THEME_BASE and THEME_OPTIONAL), and the role is the CSS property.
const THEME_FIELDS = [
  ['theme-bg', '--surface-page', 'surface-page'],
  ['theme-bg-section', '--surface-panel', 'surface-panel'],
  ['theme-border', '--edge-hairline', 'edge-hairline'],
  ['theme-text', '--text-primary', 'text-primary'],
  ['theme-text-dim', '--text-muted', 'text-muted'],
  ['theme-accent', '--accent-fill', 'accent-fill'],
  ['theme-on-accent', '--text-on-accent', 'text-on-accent'],
];
// Colors a theme may leave on Auto (system.css derives them). For an Auto field the preview sets the same formula
// (ThemeColour.AUTO_CSS), so what you see is right whichever theme happens to be live.
const THEME_OPTIONAL_FIELDS = [
  ['theme-card', 'surface-card'],
  ['theme-header-bg', 'surface-bar-top'],
  ['theme-header-text', 'text-bar'],
  // The top bar's colour areas (plan-two-zone-nav.md decision 8): the branding area and the right side.
  ['theme-nav-brand-bg', 'surface-bar-brand'],
  ['theme-nav-brand-text', 'text-bar-brand'],
  ['theme-nav-right-bg', 'surface-bar-right'],
  ['theme-nav-right-text', 'text-bar-right'],
  ['theme-icon', 'icon-default'],
  ['theme-icon-hover', 'icon-hover'],
  ['theme-primary-hover', 'accent-fill-hover'],
  ['theme-secondary', 'fill-secondary'],
  ['theme-secondary-text', 'text-on-secondary'],
  ['theme-secondary-hover', 'fill-secondary-hover'],
  // The status colours' bases (the text on each and each as text are picked from them, theme-colour.js): Auto is the mode's own
  // fill (TC.STATUS_AUTO), not a formula, so these have none here.
  ['theme-status-danger', 'status-danger-fill'],
  ['theme-status-ok', 'status-ok-fill'],
  ['theme-status-warn', 'status-warn-fill'],
  ['theme-status-info', 'status-info-fill'],
  ['theme-field', 'surface-field'],
  ['theme-menu', 'surface-menu'],
  ['theme-nav-bg', 'surface-bar-nav'],
  ['theme-field-edge', 'edge-field'],
  ['theme-wash', 'wash-ink'],
  ['theme-mf-title', 'mf-surface-title'],
  ['theme-mf-toolbar', 'mf-surface-toolbar'],
  ['theme-mf-row', 'mf-surface-row'],
  ['theme-mf-row-hover', 'mf-surface-row-hover'],
  ['theme-message', 'surface-message'],
  ['theme-chosen', 'fill-chosen'],
  ['theme-chosen-text', 'text-on-chosen'],
  ['theme-chosen-ink', 'ink-chosen'],
  ['theme-brand-ink', 'ink-brand'],
  ['theme-neutral', 'ink-neutral'],
  ['theme-icon-bar', 'icon-bar'],
  ['theme-tone-gold', 'tone-gold'],
  ['theme-tone-blue', 'tone-blue'],
  ['theme-tone-green', 'tone-green'],
  ['theme-tone-teal', 'tone-teal'],
  ['theme-tone-purple', 'tone-purple'],
  ['theme-tone-red', 'tone-red'],
  ['theme-tone-orange', 'tone-orange'],
  ['theme-tone-pink', 'tone-pink'],
].map(([id, key]) => [id, `--${key}`, key, TC.AUTO_CSS[key] ?? null]);
// What an Auto field is set to on the page while previewing: its formula, or for a status fill the Auto fill of the mode being edited.
const autoCssFor = (key, formula) => formula ?? (key.startsWith('tone-') ? TC.TONE_AUTO[selectedMode][key.slice(5)] : TC.STATUS_AUTO[selectedMode][key.split('-')[1]]);
const autoBox = (id) => document.querySelector(`[data-auto-for="${id}"]`);
const isAuto = (id) => autoBox(id).checked;
let colorProbeCtx = null;
// Any CSS color (including color-mix results) as #rrggbb for a color input.
function toHex(cssColor) {
  const hex2 = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  // color-mix() results serialize as color(srgb r g b) with 0-1 channels.
  const srgb = String(cssColor).match(/color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/);
  if (srgb) return '#' + srgb.slice(1, 4).map((n) => hex2(Number(n) * 255)).join('');
  colorProbeCtx ||= document.createElement('canvas').getContext('2d');
  colorProbeCtx.fillStyle = '#000000';
  colorProbeCtx.fillStyle = cssColor;
  const v = colorProbeCtx.fillStyle;
  if (/^#[0-9a-f]{6}$/i.test(v)) return v;
  const m = v.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  return m ? '#' + [m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('') : '#000000';
}
function computedColor(css) {
  const probe = document.createElement('span');
  probe.style.color = css;
  document.body.appendChild(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return color;
}
// A see-through color (the top bar's areas are a 3% shade by default) shows as it looks over the header.
function resolvedVar(cssVar) {
  const color = computedColor(`var(${cssVar})`);
  const rgba = color.match(/^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/);
  if (!rgba || Number(rgba[4]) >= 1) return toHex(color);
  const under = toHex(computedColor('var(--nav-primary-bg, var(--header-bg))'));
  const a = Number(rgba[4]);
  const mix = (i) => Math.round(Number(rgba[i]) * a + parseInt(under.slice(2 * i - 1, 2 * i + 1), 16) * (1 - a));
  return '#' + [1, 2, 3].map((i) => mix(i).toString(16).padStart(2, '0')).join('');
}
let themes = [];
let defaultTheme = null; // the default theme: { name, light, dark }
let activeThemeId = null; // what's actually live right now (persisted)
let activeMode = 'dark';
let selectedThemeId = null; // whatever the dropdown/editor is showing -- may not be applied yet
let selectedMode = 'dark';
// Whether the page shows the editor's colors (a theme, mode or color picked here and not yet applied) instead of its
// own live look. Until something is picked here, the page keeps the live theme in the viewer's own light or dark (the
// header's switch), so that switch works on this page too.
let previewing = false;

const selectedTheme = () => themes.find((t) => t.id === selectedThemeId) || null;
// The colors the editor shows: the picked theme's set for the picked mode, or its other set when it has no such one yet.
function selectedColors() {
  const theme = selectedTheme() || defaultTheme;
  return theme[selectedMode] || theme.light || theme.dark;
}
// The theme's colour fields: the SDK's colour picker on each (window.hostColour, from /sdk/host.js; plan-colour-picker.md, no native
// colour input anywhere). Each <input id="theme-..."> stays, hidden, holding '#rrggbb'; its trigger shows the colour. A theme colour
// keeps no opacity (server/store.js cleanColor takes #rrggbb only), so the picker shows no Opacity slider. While a picker is open the
// colour being dragged is previewed (themeLive, never saved); the colour chosen lands in the input and sends `input`, as before.
const themeFieldOf = new Map(); // input id -> the colour field on it
const themeLive = new Map(); // input id -> the colour its open picker shows, not chosen yet
const themeValue = (id) => themeLive.get(id) ?? $(id).value;
// Puts a colour in a field without telling anyone (loading a theme, an Auto field's worked-out colour, Auto-fix).
function setThemeInput(id, hex) {
  const field = themeFieldOf.get(id);
  if (!field || !field.set(hex)) $(id).value = hex;
}
let themeLiveFrame = 0;
function previewThemeLive() {
  if (themeLiveFrame) return;
  themeLiveFrame = requestAnimationFrame(() => { themeLiveFrame = 0; previewThemeEdit(); });
}
// A field's name for the picker: its label's words, read when it is made (the {module} word is filled in by setWords).
const themeLabelOf = (id) => ($(id).closest('label')?.textContent || '').replace(/\s+/g, ' ').trim() || 'Colour';
function makeThemeField(id) {
  const input = $(id);
  if (!window.hostColour) return; // without the SDK the input stays a text field holding the hex
  themeFieldOf.get(id)?.destroy();
  themeFieldOf.set(id, window.hostColour.field(input, {
    opacity: false,
    label: themeLabelOf(id),
    onInput: (a) => {
      if (a.color === input.value.toLowerCase()) themeLive.delete(id); else themeLive.set(id, a.color);
      previewThemeLive();
    },
  }));
}
function loadThemeInputsFrom(colors) {
  for (const [id, , key] of THEME_FIELDS) setThemeInput(id, colors[key]);
  for (const [id, , key] of THEME_OPTIONAL_FIELDS) {
    const auto = !colors[key];
    autoBox(id).checked = auto;
    $(id).disabled = auto;
    if (!auto) setThemeInput(id, colors[key]);
  }
}
// The set the inputs show now: every base colour, and each optional one or null when it is on Auto.
function currentThemeSet() {
  const set = {};
  for (const [id, , key] of THEME_FIELDS) set[key] = themeValue(id);
  for (const [id, , key] of THEME_OPTIONAL_FIELDS) set[key] = isAuto(id) ? null : themeValue(id);
  return set;
}
// Every property the preview has put on :root, so that leaving the preview takes exactly those off again.
const previewed = new Set();
const setPreviewVar = (name, value) => { document.documentElement.style.setProperty(name, value); previewed.add(name); };
// Sets these straight on :root (not just a scoped preview box) -- several
// other rules (button surfaces, hover shades) are themselves computed FROM
// these seven with color-mix(), and that only recomputes for real when the
// values it references change at the SAME element custom properties
// inherit their already-resolved value, they don't re-substitute var() per
// descendant. Root it is; this only previews locally until Apply actually
// persists it. Not previewing, the colors go on only long enough to read the Auto fields' values, and come off again
// before the page paints.
function updateThemePreview() {
  for (const [id, cssVar] of THEME_FIELDS) setPreviewVar(cssVar, themeValue(id));
  for (const [id, cssVar, key, formula] of THEME_OPTIONAL_FIELDS) {
    const auto = isAuto(id);
    setPreviewVar(cssVar, auto ? autoCssFor(key, formula) : themeValue(id));
    const old = TC.LEGACY[key]; // the old token the server also writes for this role (theme-colour.js LEGACY)
    if (old) setPreviewVar(old, auto ? TC.LEGACY_AUTO[old] : themeValue(id));
  }
  // What the server picks for this set (text on the accent and on the status fills, the accent and status colours as text).
  const got = TC.resolve(currentThemeSet(), selectedMode);
  if (got) for (const [role, hex] of Object.entries(got.picks)) setPreviewVar(`--${role}`, hex);
  renderThemeContrast();
  // An Auto field shows what it currently works out to: what the product draws, which for the four roles that still have an old
  // token with a default of its own (theme-colour.js LEGACY) is that token's. --icon has no value when Auto; show what an icon on
  // the header's main colour draws (style.css, .topbar .icon-link). Not read from the sample header's icons: they sit in its right
  // side, whose text colour a theme may set apart.
  for (const [id, cssVar, key] of THEME_OPTIONAL_FIELDS) {
    if (!isAuto(id)) continue;
    const old = TC.LEGACY[key];
    setThemeInput(id, old === '--icon'
      ? toHex(computedColor('var(--icon, color-mix(in srgb, var(--header-text) 75%, transparent))'))
      : resolvedVar(old || cssVar));
  }
  if (!previewing) clearThemePreview();
}
// A change made here: the page previews it from now until Apply.
function previewThemeEdit() {
  previewing = true;
  updateThemePreview();
}
// The header's switch, or a theme another page applied, changed the live look: the Auto fields read it again.
document.addEventListener('app:theme', () => {
  if (!previewing && defaultTheme) updateThemePreview();
});
function clearThemePreview() {
  for (const name of previewed) document.documentElement.style.removeProperty(name);
  previewed.clear();
}
// The contrast panel: how the colors being edited read together, with the same picks and the same ratios the server uses
// (theme-colour.js): text on the page and a panel, muted text, the accent as text and as a mark, the text on the accent and on each
// status fill, each status colour as text and as a mark, and the border. A pair under its minimum (4.5 : 1 for text, 3 : 1 for a
// mark) is named in a plain sentence above the list of pairs. The text on the accent has an Auto-fix: the server picks it, so the button
// only shows the colour that was picked, in the field.
const ratioText = (x) => `${x.toFixed(2)} : 1`;
const mk = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
function renderThemeContrast() {
  const box = $('theme-contrast');
  const got = TC.resolve(currentThemeSet(), selectedMode);
  if (!got) { box.replaceChildren(); return; }
  const notes = mk('ul', 'theme-contrast-notes');
  for (const r of got.report) {
    if (r.id === 'on-accent' && r.picked) {
      const own = r.own === null ? '' : `The text on the accent reads at ${ratioText(r.own)}, under the 4.5 : 1 text needs. `;
      const item = mk('li');
      if (r.ok) {
        item.append(mk('span', '', `${own}${productName()} uses ${r.pick} instead, which reads at ${ratioText(r.ratio)}.`));
        const fix = mk('button', 'btn btn-small', 'Auto-fix');
        fix.type = 'button';
        fix.dataset.fixOnAccent = r.pick;
        fix.dataset.tip = `Set the text on the accent to ${r.pick}, the color picked for it`;
        item.append(fix);
      } else {
        item.append(mk('span', '', `Neither white nor near-black reaches 4.5 : 1 on this accent; the better one reads at ${ratioText(r.ratio)}. Pick a lighter or a darker accent.`));
      }
      notes.append(item);
    } else if (!r.ok) {
      notes.append(mk('li', '', `${r.label} reads at ${ratioText(r.ratio)}; ${r.kind === 'mark' ? 'a mark needs 3 : 1' : 'text needs 4.5 : 1'}.`));
    }
  }
  const pairs = mk('table', 'theme-contrast-pairs');
  const theme = selectedTheme() || defaultTheme;
  pairs.append(mk('caption', 'sdk-card-sub', `${theme.name}, ${selectedMode}`));
  const head = mk('tr');
  for (const name of ['Pair', 'Looks like', 'Reads at', 'Needs', '']) head.append(mk('th', '', name));
  const thead = mk('thead');
  thead.append(head);
  const body = mk('tbody');
  for (const r of got.report) {
    const row = mk('tr');
    row.append(mk('td', '', r.label));
    const sample = mk('td');
    const chip = mk('span', 'theme-contrast-sample', r.kind === 'mark' ? '■' : 'Aa');
    chip.style.setProperty('--sample-fg', r.fg);
    chip.style.setProperty('--sample-bg', r.bg);
    sample.append(chip);
    row.append(sample, mk('td', '', ratioText(r.ratio)), mk('td', '', r.min ? ratioText(r.min) : '-'));
    row.append(mk('td', `theme-contrast-state${r.min === 0 ? '' : r.ok ? ' pass' : ' fail'}`, r.min === 0 ? 'No minimum' : r.ok ? 'Reads well' : 'Too low'));
    body.append(row);
  }
  pairs.append(thead, body);
  box.replaceChildren(notes.children.length ? notes : mk('p', 'theme-contrast-ok', 'Every pair reads well.'), pairs);
}
$('theme-contrast').addEventListener('click', (event) => {
  const fix = event.target.closest('[data-fix-on-accent]');
  if (!fix) return;
  setThemeInput('theme-on-accent', fix.dataset.fixOnAccent);
  previewThemeEdit();
});
// A colour chosen in a picker: what it showed live is now the field's own.
const themeChosen = (id) => () => { themeLive.delete(id); previewThemeEdit(); };
for (const [id] of [...THEME_FIELDS, ...THEME_OPTIONAL_FIELDS]) makeThemeField(id);
for (const [id] of THEME_FIELDS) $(id).addEventListener('input', themeChosen(id));
for (const [id] of THEME_OPTIONAL_FIELDS) {
  $(id).addEventListener('input', themeChosen(id));
  autoBox(id).addEventListener('change', () => {
    $(id).disabled = autoBox(id).checked;
    previewThemeEdit();
  });
}
// The colors to save: the seven, and each optional one or null when on Auto.
function themeColors() {
  const colors = {};
  for (const [id, , key] of THEME_FIELDS) colors[key] = $(id).value;
  for (const [id, , key] of THEME_OPTIONAL_FIELDS) colors[key] = isAuto(id) ? null : $(id).value;
  return colors;
}
// /theme.css only changes what the *server* sends on the *next* request --
// this page's own <link> already fetched the old one. Re-pointing it at a
// cache-busted URL and waiting for it to load is what makes actually
// applying a theme visibly repaint this page too, not just the next page
// someone opens.
function reloadThemeStylesheet() {
  return new Promise((resolve) => {
    const link = $('theme-link');
    const onLoad = () => { link.removeEventListener('load', onLoad); resolve(); };
    link.addEventListener('load', onLoad);
    link.setAttribute('href', `/theme.css?v=${Date.now().toString(36)}`); // kept relative: brand.js finds it by its start
  });
}
function renderThemeChooser() {
  const select = $('theme-select');
  select.innerHTML = `<option value="">${escapeHtml(defaultTheme.name)} (Default)</option>` + themes.map((t) => `<option value="${t.id}">${escapeHtml(t.name)}</option>`).join('');
  select.value = selectedThemeId || '';
  const selected = selectedTheme();
  $('theme-mode').setAttribute('aria-checked', String(selectedMode === 'dark'));
  $('theme-mode').dataset.tip = selectedMode === 'dark' ? 'The default is dark: switch to light' : 'The default is light: switch to dark';
  $('theme-update-name').textContent = selected ? `${selected.name}, ${selectedMode}` : '';
  $('theme-update').hidden = !selected;
  $('theme-delete').hidden = !selected;
  $('theme-apply').disabled = selectedThemeId === activeThemeId && selectedMode === activeMode;
  // Export: the saved theme in the chooser, as a file (the default theme is "default"). The server names the download.
  $('theme-export').href = `/api/themes/${encodeURIComponent(selectedThemeId || 'default')}/export`;
  // Who made an imported theme: shown, never edited here (plan-themes.md).
  $('theme-author').textContent = selected?.author ? `Made by ${selected.author}` : '';
  $('theme-author').hidden = !selected?.author;
}
// What the last import said: stays until another theme is picked, so a list of what was left out can be read.
function sayImport(text, error = false) {
  $('theme-import-status').textContent = text;
  $('theme-import-status').classList.toggle('error', error);
  $('theme-import-status').hidden = !text;
}
// Picking a theme or a mode: into the editor and the preview, not live until Apply.
function showSelectedTheme() {
  renderThemeChooser();
  // A theme with only one set shows it in both modes until Update saves the other.
  const missing = selectedTheme() && !selectedTheme()[selectedMode];
  say($('theme-status'), missing ? `no ${selectedMode} version yet -- Update saves one` : '');
  loadThemeInputsFrom(selectedColors());
  updateThemePreview();
}
async function loadThemes() {
  // The fields whose label holds a word of the environment's ({module}) are named again, now that setWords has filled it in.
  for (const [id] of [...THEME_FIELDS, ...THEME_OPTIONAL_FIELDS]) if ($(id).closest('label')?.querySelector('[data-word]')) makeThemeField(id);
  const data = await api('GET', '/api/themes');
  themes = data.themes;
  defaultTheme = data.defaultTheme;
  activeThemeId = data.activeThemeId;
  activeMode = data.themeMode === 'light' ? 'light' : 'dark';
  selectedThemeId = activeThemeId;
  selectedMode = activeMode;
  showSelectedTheme();
}
// Browsing the dropdown only previews -- it takes an explicit Apply to
// actually persist and go live, rather than every click through the list
// changing what everyone else sees.
$('theme-select').addEventListener('change', () => {
  sayImport('');
  selectedThemeId = $('theme-select').value || null;
  previewing = true;
  showSelectedTheme();
});
$('theme-mode').addEventListener('click', () => {
  selectedMode = selectedMode === 'dark' ? 'light' : 'dark';
  previewing = true;
  showSelectedTheme();
});
// Apply puts the theme live, and its mode as the default: every open page follows at once (the notifications stream's
// 'theme' event, brand.js). Someone who picked their own light or dark with the header's switch keeps it, this owner too.
$('theme-apply').addEventListener('click', async () => {
  await saveSettings({ activeThemeId: selectedThemeId, themeMode: selectedMode }, $('theme-status'));
  if ($('theme-status').classList.contains('error')) return;
  await reloadThemeStylesheet();
  previewing = false;
  clearThemePreview();
  activeThemeId = selectedThemeId;
  activeMode = selectedMode;
  renderThemeChooser();
  const own = themeMode();
  say($('theme-status'), own === selectedMode ? 'applied' : `applied -- you still see ${own}, your own pick (the switch at the top)`);
});
// Import…: a theme file (plan-themes.md), read here and sent as its text; the server checks it and adds it as a new
// theme ("Name (2)" when the name is taken). It is chosen and previewed, never applied: Apply does that, as for any theme.
$('theme-import').addEventListener('click', () => $('theme-import-file').click());
$('theme-import-file').addEventListener('change', async () => {
  const input = $('theme-import-file');
  const file = input.files[0];
  input.value = ''; // the same file can be picked again
  if (!file) return;
  sayImport('');
  // Far bigger than any theme (the server takes 16 KB): not read at all.
  if (file.size > 1024 * 1024) return sayImport(`That isn't a ${[productName(), 'theme'].filter(Boolean).join(' ')} file.`, true);
  try {
    const { theme, dropped } = await api('POST', '/api/themes/import', new Blob([await fileText(file)], { type: 'text/plain' }));
    themes.push(theme);
    selectedThemeId = theme.id;
    previewing = true;
    showSelectedTheme();
    const left = Array.isArray(dropped) && dropped.length ? ` Left out: ${dropped.join(', ')}.` : '';
    sayImport(`Imported ${theme.name}${theme.author ? ` by ${theme.author}` : ''}.${left} Apply to use it.`);
  } catch (err) {
    sayImport(err.message, true);
  }
});
$('theme-save-new').addEventListener('click', async () => {
  const name = await promptDialog({ title: 'Name this theme', label: 'Name', action: 'Save' }).catch(() => null);
  if (!name) return;
  const colors = themeColors();
  try {
    const { theme } = await api('POST', '/api/themes', { name, mode: selectedMode, ...colors });
    themes.push(theme);
    selectedThemeId = theme.id;
    renderThemeChooser();
    say($('theme-status'), 'saved -- Apply to go live');
  } catch (err) {
    say($('theme-status'), err.message, true);
  }
});
$('theme-update').addEventListener('click', async () => {
  if (!selectedThemeId) return;
  const colors = themeColors();
  try {
    const { theme } = await api('PATCH', `/api/themes/${selectedThemeId}`, { mode: selectedMode, ...colors });
    themes = themes.map((t) => (t.id === theme.id ? theme : t));
    renderThemeChooser();
    // Only reapplies for real if this is the theme and mode actually live
    // right now -- editing one you're just browsing shouldn't make it live.
    if (selectedThemeId === activeThemeId && selectedMode === activeMode) {
      await reloadThemeStylesheet();
      previewing = false;
      clearThemePreview();
    }
    say($('theme-status'), 'saved');
  } catch (err) {
    say($('theme-status'), err.message, true);
  }
});
$('theme-delete').addEventListener('click', async () => {
  const selected = themes.find((t) => t.id === selectedThemeId);
  if (!selected) return;
  if (!await confirmDialog({ title: `Delete the theme "${selected.name}"?`, message: "This can't be undone.", action: 'Delete', kind: 'final' })) return;
  try {
    await api('DELETE', `/api/themes/${selected.id}`);
    themes = themes.filter((t) => t.id !== selected.id);
    // The server already fell back activeThemeId to the default if this was
    // the live one -- mirror that here rather than leaving a dangling
    // reference to a theme that no longer exists.
    const wasActive = activeThemeId === selected.id;
    if (wasActive) activeThemeId = null;
    selectedThemeId = activeThemeId;
    renderThemeChooser();
    loadThemeInputsFrom(selectedColors());
    previewing = false; // back on the live theme: the page shows its own look again
    updateThemePreview();
    if (wasActive) {
      await reloadThemeStylesheet();
      previewing = false;
      clearThemePreview();
    }
    say($('theme-status'), 'deleted');
  } catch (err) {
    say($('theme-status'), err.message, true);
  }
});
$('end-guest-sessions').addEventListener('click', async () => {
  try {
    await api('POST', '/api/guest-door/end-all');
    say($('guest-door-status'), 'ended');
  } catch (err) {
    say($('guest-door-status'), err.message, true);
  }
});
$('save-registration').addEventListener('click', () => saveSettings({ allowRegistration: $('set-allow-registration').checked }, $('registration-status')));

// --- invites -----------------------------------------------------------------

function renderInviteSpaces() {
  const container = $('invite-spaces');
  const keep = new Set();
  for (const space of spaces) {
    keep.add(space.id);
    let label = container.querySelector(`[data-space="${CSS.escape(space.id)}"]`);
    if (!label) {
      label = document.createElement('label');
      label.className = 'sdk-member sdk-member-toggle';
      label.dataset.space = space.id;
      const input = document.createElement('input');
      input.type = 'checkbox';
      const name = document.createElement('span');
      name.className = 'sdk-member-name';
      label.append(input, name);
      container.appendChild(label);
    }
    label.querySelector('.sdk-member-name').textContent = space.name;
  }
  for (const label of [...container.children]) if (!keep.has(label.dataset.space)) label.remove();
}

$('invite-spaces').addEventListener('change', (event) => {
  event.target.closest('.sdk-member-toggle')?.classList.toggle('is-on', event.target.checked);
});

$('make-invite').addEventListener('click', async () => {
  // An invite link works once, so a new one replaces the one shown: the old one goes at once, before the answer,
  // so nobody copies a link that may be used already.
  $('invite-link-row').hidden = true;
  $('invite-link').textContent = '';
  try {
    const spaceIds = [...$('invite-spaces').querySelectorAll('input:checked')].map((i) => i.closest('[data-space]').dataset.space);
    const { invite } = await api('POST', '/api/invites', { spaces: spaceIds });
    $('invite-link').textContent = invite.url;
    $('invite-link-row').hidden = false;
    $('make-invite').textContent = 'Generate another link';
    say($('invite-status'), 'link made');
  } catch (err) {
    say($('invite-status'), err.message, true);
  }
});
$('invite-copy').addEventListener('click', () => copy($('invite-link').textContent, $('invite-status')));

// --- reactions --------------------------------------------------------------

// Each row's buttons name the row ("Move Heart earlier"), kept current as its label is typed.
function nameRow(row, name) {
  const who = name || 'this row';
  const set = (action, text) => { const b = row.querySelector(`[data-action$="-${action}"]`); if (b) b.setAttribute('aria-label', text); };
  set('up', `Move ${who} earlier`);
  set('down', `Move ${who} later`);
  set('remove', `Remove ${who}`);
}
// Move or remove a row from its button; the pressed button keeps focus (a moved row loses it), so a key press can repeat.
function rowAction(button, row, kind, next) {
  const action = button.dataset.action.slice(kind.length + 1);
  if (action === 'remove') {
    const after = row.nextElementSibling || row.previousElementSibling;
    row.remove();
    noneYet();
    (after ? after.querySelector('[data-action$="-remove"]') : $(kind === 'reaction' ? 'reaction-add' : 'icon-add')).focus();
    return;
  }
  if (action === 'up' && row.previousElementSibling) row.parentElement.insertBefore(row, row.previousElementSibling);
  else if (action === 'down' && row.nextElementSibling) row.parentElement.insertBefore(row.nextElementSibling, row);
  button.focus();
}
// A network failure reads as a plain sentence; anything the server said is shown as it is.
const plainError = (err) => (err instanceof TypeError ? "Can't reach the server. Check your connection and try again." : err.message);

function reactionRow(reaction) {
  const row = $('reaction-row').content.firstElementChild.cloneNode(true);
  row.dataset.id = reaction?.id || '';
  row.querySelector('.reaction-glyph').value = reaction?.glyph || '';
  row.querySelector('.reaction-label').value = reaction?.label || '';
  const rename = () => nameRow(row, row.querySelector('.reaction-label').value.trim() || row.querySelector('.reaction-glyph').value.trim());
  row.addEventListener('input', rename);
  rename();
  return row;
}

// The Environment tab edits the environment's WHOLE lists (settings.ownReactions / ownIcons, in order), which start as the
// built-in set. Start again from the built-in set replaces both.
// The line above Add reaction and Add icon while a list is empty.
function noneYet() {
  const r = $('reactions-list').children.length;
  const i = $('icons-list').children.length;
  $('reactions-none').hidden = r > 0;
  $('icons-none').hidden = i > 0;
  $('reactions-count').textContent = `Reactions (${r})`;
  $('icons-count').textContent = `Icons (${i})`;
}

function renderReactionRows(reactions) {
  const list = $('reactions-list');
  list.textContent = '';
  for (const r of reactions || []) list.appendChild(reactionRow(r));
  noneYet();
}

function slugify(text) {
  return String(text || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24);
}

$('reactions-list').addEventListener('click', (event) => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  rowAction(button, button.closest('.reaction-row'), 'reaction');
});
$('reaction-add').addEventListener('click', () => { const row = reactionRow(); $('reactions-list').appendChild(row); noneYet(); row.querySelector('.reaction-glyph').focus(); });

$('save-reactions').addEventListener('click', async () => {
  // A row that is already in the list keeps its id; a new one is sent with none and the server makes it.
  const reactions = [...$('reactions-list').querySelectorAll('.reaction-row')]
    .map((row) => ({ ...(row.dataset.id ? { id: row.dataset.id } : {}), glyph: row.querySelector('.reaction-glyph').value.trim(), label: row.querySelector('.reaction-label').value.trim() }))
    .filter((r) => r.glyph);
  try {
    const { settings } = await api('PATCH', '/api/settings', { reactions });
    renderReactionRows(settings.ownReactions);
    say($('reactions-status'), 'saved');
  } catch (err) {
    say($('reactions-status'), plainError(err), true);
  }
});

$('lists-reset').addEventListener('click', async () => {
  if (!await confirmDialog({ title: 'Replace your reactions and icons with the built-in set?', message: 'Your changes to them are lost.', action: 'Replace', kind: 'destructive' })) return;
  try {
    const { settings } = await api('PATCH', '/api/settings', { resetLists: true });
    renderReactionRows(settings.ownReactions);
    renderIconRows(settings.ownIcons);
    await loadBranding();
    tplFull.clear();
    renderTplPart();
    say($('lists-status'), 'Back to the built-in set');
  } catch (err) {
    say($('lists-status'), plainError(err), true);
  }
});

// --- modules ----------------------------------------------------------------
// Upload a zip, review what it asks for, enable it. See docs/MODULES.md.
let installedModules = [];
let builtinModules = [];
let bundledModules = []; // the modules that ship with this server, and whether each is installed or has an update
// What this environment calls a module and shows it as (plan-environment-templates.md, "Module display names and icons"):
// its display name and icon, else its own (the manifest's `name` and `icon`, which the card keeps beside them).
const shownName = (m) => (m && (m.displayName || m.name)) || '';
const shownIcon = (m) => (m && (m.displayIcon || m.icon)) || 'puzzle-piece';
// Any module's name as shown, by id: installed first, then the ones that ship with the server.
const shownNameOf = (id) => shownName(installedModules.find((m) => m.id === id) || bundledModules.find((b) => b.id === id)) || id;

async function loadModules() {
  const data = await api('GET', '/api/modules');
  installedModules = data.modules;
  builtinModules = data.builtin || [];
  bundledModules = data.bundled || [];
  modulesLoaded = true;
  envModules = await api('GET', '/api/module-settings/environment').then((r) => r.modules || []).catch(() => []);
  renderModulePlaces();
  renderModules();
  // AI is set up while AI Assistant is installed (it turns AI on); its section comes and goes with it.
  const aiOn = installedModules.some((m) => m.id === AI_MODULE);
  if (!aiOn && current === 'ai') place.select('basics'); // not the first row (Account): where it was, among the environment's own
  place.setShown('ai', aiOn);
  if (current === 'ai') showAi();
  // The place shown again from the list as it is now; a module's place that has gone (turned off or uninstalled) leaves
  // Turn on shown, and the address says so. An address that named a module before the list was in is opened now.
  if (wantedModule) { const id = wantedModule; wantedModule = ''; if (location.hash === `#modules/${encodeURIComponent(id)}`) openAddress(`modules/${id}`); }
  else if (moduleOfSection(current)) drawModuleTab();
  renderModuleNames();
  renderTemplateNote();
  if (current === 'leftnav') showLeftNav();
  loadActivity();
  // Say on the tab itself when an update is waiting, so it is seen without opening it.
  const updates = bundledModules.filter((b) => b.update).length;
  const fresh = bundledModules.filter((b) => !b.installed).length;
  const approvals = installedModules.filter(waitsForApproval).length;
  setUpdateBadge(updates);
  setManageBadge(updates, fresh, approvals);
  renderRolesWaiting();
  // The same count as on the header's gear (see setUpdateBadge in brand.js), on Turn on.
  rowBadge('modules', updates + fresh + approvals, manageBadgeLabel(updates, fresh, 0, approvals));
}

// What a module needs turned on first, as HTML.
const needsText = (r) => `${escapeHtml(shownNameOf(r))} installed and turned on`;

// What a bundled module still needs before it can be turned on (a module can name others it needs): said in its row of the list, so the
// admin installs those first instead of meeting a disabled Approve button afterwards.
function bundledNeeds(b) {
  const waiting = (b.requires || []).filter((r) => !installedModules.some((m) => m.id === r && m.enabled));
  if (!waiting.length) return '';
  const name = shownNameOf;
  return `<div class="sdk-card-sub module-needs"><i class="fa-solid fa-circle-info fa-fw" aria-hidden="true"></i> Needs ${waiting.map((r) => `<strong>${escapeHtml(name(r))}</strong>`).join(' and ')} installed and turned on first.</div>`;
}

// The switch that turns a module, or a built-in one on and off (#264): one control in place of the
// Enabled pill and the Disable button, the switch (input.sdk-switch) with "Available in every <space>" beside it. Its name says whose it is.
function enabledSwitch({ id, attr, name, on, disabled = false }) {
  return `<label class="sdk-choice-row module-toggle"><input type="checkbox" class="sdk-switch" role="switch" ${attr}="${escapeHtml(id)}" aria-label="${escapeHtml(name)}: available in every ${escapeHtml(word('space'))}"${on ? ' checked' : ''}${disabled ? ' disabled' : ''}> Available in every ${escapeHtml(word('space'))}</label>`;
}

// An uploaded module's check and, if it carries actions for agents, the admin's approval to run them on the server (plan-agent-server-actions.md,
// section 8 and 9). Findings come grouped by the check that made them, advice only; the first 12 show and the rest sit under
// "Show all". Only the admin approves (on a hosted server, the host's administrator); an owner sees that it waits.
const FINDINGS_SHOWN = 12;
const mayApproveServerRun = () => Boolean(me && me.role === 'admin' && (!environment.hosted || environment.hostAdmin));
function findingGroups(list) {
  const groups = new Map();
  for (const f of list) {
    if (!groups.has(f.check)) groups.set(f.check, []);
    groups.get(f.check).push(f);
  }
  return [...groups].map(([check, items]) => `<div class="module-finding-group"><strong>${escapeHtml(check)}</strong><ul>${items.map((f) => `<li>${escapeHtml(f.text)}${f.file ? ` <span class="sdk-card-sub">${escapeHtml(f.file)}${f.line ? `:${escapeHtml(String(f.line))}` : ''}</span>` : ''}</li>`).join('')}</ul></div>`).join('');
}
// The module check's findings, as HTML ('' when there are none).
function findingsHtml(m) {
  const list = m.findings || [];
  if (m.source === 'bundled' || !list.length) return '';
  const rest = list.slice(FINDINGS_SHOWN);
  return `<div class="module-findings"><p class="sdk-card-sub"><strong>The check found ${list.length} ${list.length === 1 ? 'thing' : 'things'} to look at.</strong> It is advice only; ${escapeHtml(word('module', { a: true }))} with findings still installs.</p>${findingGroups(list.slice(0, FINDINGS_SHOWN))}${rest.length ? moreHtml(findingGroups(rest), { label: `Show all ${list.length}` }) : ''}</div>`;
}
// The admin's approval to run an uploaded module's actions on the server, as HTML ('' for a module with none): one drawn piece,
// shared by the whole card ('full'), the head of a module's own tab ('tab') and its foot ('more').
function serverRunHtml(m) {
  const run = m.source === 'bundled' ? null : m.serverRun;
  if (run) {
    const admin = mayApproveServerRun();
    const hash = run.sha256 ? run.sha256.slice(0, 12) : null;
    const lines = [`<p class="sdk-card-sub"><strong>Actions for agents on the server</strong></p>`];
    if (hash) lines.push(`<p class="sdk-card-sub">Library hash <code class="module-hash">${escapeHtml(hash)}</code>, version ${escapeHtml(m.version)}.</p>`);
    else lines.push('<p class="sdk-card-sub">The server could not read this version\'s library, so it can\'t be approved.</p>');
    if (run.approved) {
      lines.push(`<p><span class="sdk-status" data-tone="ok">Approved to run on the server</span> <span class="sdk-card-sub">by ${escapeHtml(run.by || 'the admin')}${run.at ? `, ${escapeHtml(new Date(run.at).toLocaleDateString())}` : ''}</span></p>`);
      if (!run.wall && run.why) lines.push(`<p class="module-why" role="note">${escapeHtml(run.why)}</p>`);
      if (admin) lines.push('<div class="row"><button class="btn" data-module-action="server-run-withdraw" type="button">Withdraw</button></div>');
    } else {
      if (!run.wall && run.why) lines.push(`<p class="module-why" role="note">${escapeHtml(run.why)}</p>`);
      if (admin) {
        lines.push(`<p class="sdk-card-sub module-warning">This runs the uploaded code on the server, inside the sandbox: a process with no network, files or settings. You approve this version, ${escapeHtml(m.version)}, and this library hash${hash ? `, ${escapeHtml(hash)}` : ''}. A new version needs approving again. Approve only code you trust.</p>`);
        lines.push(`<div class="row"><button class="btn btn-primary" data-module-action="server-run-approve"${hash ? '' : ' disabled'} type="button">Let agents run this ${escapeHtml(word('module'))}'s actions on the server</button></div>`);
      } else lines.push('<p class="sdk-card-sub module-waiting">Waiting for the admin to approve running it on the server.</p>');
    }
    return `<div class="module-serverrun" data-hash="${escapeHtml(run.sha256 || '')}">${lines.join('')}</div>`;
  }
  return '';
}
const uploadedChecks = (m) => `${findingsHtml(m)}${serverRunHtml(m)}`;

// An installed module's card, in one of four shapes (#264):
//   'row'  on the Configuration tab, for a module that is on: its head (the switch), notes and what it does; its name
//          opens its tab, where the rest is;
//   'full' on the Configuration tab, for a module that is off (it has no tab): everything, so what it asks for is read
//          before it is turned on, and its versions and Uninstall are still within reach;
//   'tab'  the top of its own tab: its head, notes, what it does, the name it is shown as and, for an uploaded module with actions
//          for agents, the admin's approval to run them on the server;
//   'more' the foot of its own tab: what it is approved to do, how it runs, its versions and Uninstall.
function moduleCard(m, shape = 'full') {
  // Where it shows (a person's own data is not a place of its own).
  // An outdated module's old scopes are not read, so it has no place to show: say why instead.
  const scopes = m.outdated ? 'Can\'t run until it is updated' : m.scope.filter((s) => s !== 'person').map((s) => (s === 'environment' ? `${word('environment', { cap: true })} page` : `${word('space', { cap: true })} ${word('canvas')}`)).join(' + ');
  // Versions built for an older version of the product can't be switched to: marked, and not offered.
  const staleVersions = new Set(m.outdatedVersions || (m.outdated ? [m.version] : []));
  // What a requirement needs to be turned on first (one built for an older version of the product is in needsUpdate instead).
  const nameOf = (r) => escapeHtml(shownName(installedModules.find((x) => x.id === r)) || r);
  // On, and its update asks for something new: it runs with what was approved before, and each new ask is marked until
  // an owner approves it (Approve, in its head).
  const onWaiting = waitsForApproval(m);
  const pending = m.pending || {};
  const isNew = (list, key) => onWaiting && (pending[list] || []).includes(key);
  const anyNew = (list, keys) => onWaiting && keys.some((k) => (pending[list] || []).includes(k));
  const newTag = (yes) => (yes ? ' <span class="sdk-status" data-tone="warn">New, not approved yet</span>' : '');
  const asks = [
    ...m.permissions.map((p) => `<li><strong>${escapeHtml(p.label)}</strong> <span class="sdk-card-sub">permission, appears in Roles</span>${newTag(isNew('permissions', p.key))}</li>`),
    ...(m.hooks.schedule ? [`<li><strong>Run things on a schedule</strong> <span class="sdk-card-sub">reminders and timed events</span>${newTag(isNew('hooks', 'schedule'))}</li>`] : []),
    ...(m.hooks.notify ? [`<li><strong>Send notifications</strong> <span class="sdk-card-sub">to people using it</span>${newTag(isNew('hooks', 'notify'))}</li>`] : []),
    ...(m.hooks.weather ? [`<li><strong>Use a weather service</strong> <span class="sdk-card-sub">the ${escapeHtml(word('module'))} asks for weather where its days are; the service is chosen in Weather</span>${newTag(isNew('hooks', 'weather'))}</li>`] : []),
    ...(m.hooks.external ? [`<li><strong>See each person's own other calendars</strong> <span class="sdk-card-sub">only to them</span>${newTag(isNew('hooks', 'external'))}</li>`] : []),
    ...(m.hooks.booking ? [`<li><strong>Let people publish booking pages</strong> <span class="sdk-card-sub">strangers see when they are free, never what they are doing</span>${newTag(isNew('hooks', 'booking'))}</li>`] : []),
    ...(m.events && m.events.subscribes.length ? [`<li><strong>Hear what happens in other ${escapeHtml(word('module', { many: true }))}</strong> <span class="sdk-card-sub">${escapeHtml(m.events.subscribes.map((c) => c === '*' ? `any ${word('module')}` : c.replace(':', ' ')).join(', '))}: their events, only for people who can see them</span>${newTag(anyNew('events', m.events.subscribes))}</li>`] : []),
    ...(m.actions && m.actions.uses.length ? [`<li><strong>Ask other ${escapeHtml(word('module', { many: true }))} to do things</strong> <span class="sdk-card-sub">${escapeHtml(m.actions.uses.map((c) => c === '*' ? `any ${word('module')}` : c.replace(':', ' ')).join(', '))}: each request is carried out by the ${escapeHtml(word('module'))} that owns the action</span>${newTag(anyNew('actions', m.actions.uses))}</li>`] : []),
    ...(m.refs && m.refs.consumes.length ? [`<li><strong>Link to other ${escapeHtml(word('module', { many: true }))}' ${escapeHtml(word('object', { many: true }))}</strong> <span class="sdk-card-sub">${escapeHtml(m.refs.consumes.map((c) => c.replace(':', ' ')).join(', '))}, shown only to people who can already see them</span>${newTag(anyNew('refs', m.refs.consumes))}</li>`] : []),
  ];
  const modeTag = m.runMode === 'page' ? '<span class="sdk-status" data-tone="warn">In the page</span>' : '<span class="sdk-status">Sandboxed</span>';
  // The state: one switch (#264); a module built for an older version of the product can't be turned on, so it says so.
  const control = m.outdated ? '<span class="sdk-status" data-tone="warn">Needs an update</span>' : `${m.needsApproval ? '<span class="sdk-status" data-tone="warn">Needs approval</span> ' : ''}${onWaiting ? '<button class="btn btn-primary btn-small" data-module-action="approve" type="button">Approve</button> ' : ''}${enabledSwitch({ id: m.id, attr: 'data-module-enabled', name: shownName(m), on: m.enabled, disabled: !m.enabled && Boolean(m.missing?.length || m.needsUpdate?.length) })}`;
  const several = m.versions.length > 1; // the picker lists every kept version, the running one selected
  const name = escapeHtml(shownName(m));
  const head = `
    <div class="module-head">
      <i class="fa-solid fa-${escapeHtml(shownIcon(m))} fa-fw module-icon" aria-hidden="true"></i>
      <div class="grow"><h2>${shape === 'row' ? `<a href="#modules/${escapeHtml(encodeURIComponent(m.id))}" data-tip="Open ${name}">${name}</a>` : name} <span class="sdk-card-sub">${m.displayName ? `${escapeHtml(m.name)} ` : ''}v${escapeHtml(m.version)}${m.author ? ' by ' + escapeHtml(m.author) : ''}</span></h2>
        <div class="sdk-card-sub">${escapeHtml(scopes)}</div></div>
      ${modeTag} ${control}
    </div>`;
  const about = `${m.description ? `<p>${escapeHtml(m.description)}</p>` : ''}${m.hooks?.ai === 'optional' && m.id !== AI_MODULE ? `<p class="sdk-card-sub">Can use <a href="#modules/${AI_MODULE}">${escapeHtml(shownNameOf(AI_MODULE))}</a>.</p>` : ''}`;
  const approvals = `
    <p class="sdk-card-sub">${asks.length ? (onWaiting ? 'Approved to these, except the ones marked new. It runs without those until you approve them:' : m.needsApproval ? 'Asks for these -- enabling approves them:' : 'Approved to:') : 'Asks for nothing beyond showing itself.'}</p>
    ${asks.length ? `<ul class="module-asks">${asks.join('')}</ul>` : ''}
    <div class="module-runmode">
      <p class="sdk-card-sub"><strong>${m.runMode === 'page' ? 'Runs in the page' : 'Runs sandboxed'}</strong>${m.source === 'bundled' ? ', ships with this server' : ', uploaded'}. ${m.runMode === 'page' ? `It can read and change anything on the page, including what you can see and do. Only allow that for ${escapeHtml(word('module', { a: true }))} you trust.` : `It is walled off in its own frame and can only reach the host through its approved permissions. ${escapeHtml(word('module', { a: true, cap: true }))} in a frame cannot take part in drag and drop between ${escapeHtml(word('module', { many: true }))}.`}</p>
      ${m.source === 'bundled' || m.outdated || hostOnlyHidden() ? '' : `<button class="btn" data-module-runmode="${m.runMode === 'page' ? 'sandbox' : 'page'}" type="button">${m.runMode === 'page' ? 'Switch back to sandboxed' : 'Run in the page...'}</button>`}
    </div>${uploadedChecks(m)}`;
  const actions = `
    <div class="row">
      ${!m.outdated && !m.enabled && m.missing?.length ? `<span class="sdk-card-sub">Needs ${m.missing.map(needsText).join(', and ')} first.</span>` : ''}
      ${!m.outdated && m.needsUpdate?.length ? `<span class="sdk-card-sub">Needs ${m.needsUpdate.map(nameOf).join(' and ')}, which ${m.needsUpdate.length === 1 ? 'needs' : 'need'} an update from ${m.needsUpdate.length === 1 ? 'its author' : 'their authors'}.</span>` : ''}
      ${several ? `<select data-module-version aria-label="Version">${m.versions.map((v) => `<option value="${escapeHtml(v)}"${v === m.version ? ' selected' : ''}${staleVersions.has(v) && v !== m.version ? ' disabled' : ''}>${escapeHtml(v)}${v === m.version ? ' (current)' : ''}${staleVersions.has(v) ? ' (needs an update)' : ''}</option>`).join('')}</select><button class="btn" data-module-action="rollback" type="button" disabled>Switch to this version</button>` : ''}
      <button class="btn btn-danger" data-module-action="uninstall" type="button">Uninstall</button>
    </div>`;
  const el = document.createElement('article');
  el.className = 'panel module-card';
  el.dataset.id = m.id;
  if (shape === 'more') {
    el.innerHTML = `<h2>Permissions and versions</h2>${approvals}${actions}`;
    return el;
  }
  el.innerHTML = shape === 'row' ? `${head}${about}`
    : shape === 'tab' ? `${head}${about}${shownAsLink(m)}${serverRunHtml(m)}<p class="status" id="module-tab-status" role="status"></p>`
      : `${head}${about}${shownAsLink(m)}${approvals}${actions}`;
  // Built for an older version of the product (its module.json uses a name that has since changed): it can't be turned on until its author
  // updates it. Say so plainly, and what exactly, and offer no switch; Update, another version and Uninstall still work.
  if (m.outdated) {
    const why = document.createElement('div');
    why.className = 'module-outdated';
    why.setAttribute('role', 'note');
    why.innerHTML = `<i class="fa-solid fa-triangle-exclamation fa-fw" aria-hidden="true"></i> <div><strong>${escapeHtml(m.outdated)}</strong>${m.outdatedWhy ? `<div class="sdk-card-sub">${escapeHtml(m.outdatedWhy)}</div>` : ''}</div>`;
    el.querySelector('.module-head').after(why);
  }
  // A newer version ships with this server: offer it, no zip to upload.
  const newer = bundledModules.find((b) => b.id === m.id && b.update);
  if (newer) {
    const note = document.createElement('div');
    note.className = 'module-update';
    note.innerHTML = `<span class="sdk-status" data-tone="warn">Newer version available: ${escapeHtml(newer.version)}. You have ${escapeHtml(m.version)}.</span> <button class="btn btn-primary btn-small" data-bundled-action="install" data-bundled-id="${escapeHtml(newer.id)}" type="button">Update</button> <span class="sdk-card-sub">Your data stays as it is, it stays on if it is on, and you can switch back${shape === 'full' ? ' below' : ' in its place'}. If it asks for anything new, it runs without that until you approve it.</span>`;
    (el.querySelector('.module-outdated') || el.querySelector('.module-head')).after(note);
  }
  return el;
}

// A built-in module's card (the conference, chat): not removable; the conference has a switch, chat is always on. On
// the Configuration tab (`link`) the name of one with a tab opens it. With no call service the server marks the
// conference `unavailable` (the sentence to show): its switch is off and can't be turned on, and the card says why once.
function builtinCard(b, { link = false } = {}) {
  const el = document.createElement('article');
  el.className = 'panel module-card';
  el.dataset.builtin = b.id;
  const name = escapeHtml(shownName(b));
  const control = b.switchable ? enabledSwitch({ id: b.id, attr: 'data-builtin-toggle', name: shownName(b), on: b.enabled && !b.unavailable, disabled: Boolean(b.unavailable) }) : '<span class="sdk-status" data-tone="ok">Always on</span>';
  el.innerHTML = `
    <div class="module-head">
      <i class="fa-solid fa-${escapeHtml(shownIcon(b))} fa-fw module-icon" aria-hidden="true"></i>
      <div class="grow"><h2>${link && builtinHasTab(b) ? `<a href="#modules/${escapeHtml(encodeURIComponent(b.id))}" data-tip="Open ${name}">${name}</a>` : name} <span class="sdk-card-sub">${b.displayName ? `${escapeHtml(b.name)}, ` : ''}built in</span></h2>
        <div class="sdk-card-sub">On ${escapeHtml(word('space', { a: true }))}'s ${escapeHtml(word('canvas'))}</div></div>
      ${control}
    </div>
    <p>${escapeHtml(b.description)}</p>
    ${b.unavailable ? `<p><span class="sdk-status" data-tone="warn">${escapeHtml(b.unavailable)}</span></p>` : ''}
    ${shownAsLink(b)}
    <p class="sdk-card-sub">It comes with the server and can't be removed. Its permissions are in Roles: ${escapeHtml(b.permissions)}.${b.switchable && b.needs && !b.unavailable ? ` ${escapeHtml(b.needs)}` : ''}</p>`;
  return el;
}

// What this environment calls a module and the icon it wears (plan-environment-templates.md, "Module display names and
// icons"), on each card, built-in modules too: a name (blank for the module's own), an icon from the same list as the
// home icon, Save, and Reset back to the module's own. The server checks both and says why it refused one; a refused
// save changes nothing. Its own name and version stay beside the display name in the card's heading.
// The icons offered: this environment's (Template tab) that draw as a plain solid Font Awesome icon, as every module icon
// does, then every module's own icon.
function displayIconChoices() {
  const out = new Map();
  for (const i of getIcons()) {
    const tokens = String(i.classes || '').split(/\s+/).filter((t) => t && !/^fa-(fw|lg|xs|sm|2x|3x)$/.test(t));
    if (tokens.length === 2 && tokens.includes('fa-solid') && tokens.includes(`fa-${i.id}`)) out.set(i.id, i.label || i.id.replace(/-/g, ' '));
  }
  for (const m of [...builtinModules, ...installedModules]) if (m.icon && !out.has(m.icon)) out.set(m.icon, m.icon.replace(/-/g, ' '));
  return [...out];
}
// What the template gives a module (`templateDisplayName`, `templateDisplayIcon`): { name, icon }, each null for none.
const templateDisplay = (m) => ({ name: m.templateDisplayName || null, icon: m.templateDisplayIcon || null });
function displayEditor(m) {
  // What a blank field and "its own icon" mean: the template's name and icon where it gives them, else the module's own.
  const t = templateDisplay(m);
  const fallbackName = m.ownDisplayName ? t.name || m.name : shownName(m);
  const fallbackIcon = m.ownDisplayIcon ? t.icon || m.icon : shownIcon(m);
  const chosen = m.ownDisplayIcon || '';
  const own = Boolean(m.ownDisplayName || m.ownDisplayIcon);
  const fromT = Boolean(t.name || t.icon);
  const back = fromT ? "Back to the template's name and icon" : 'Back to its own name and icon';
  const note = !fromT ? '' : own ? (t.name ? `The template's: ${t.name}` : '') : 'From the template';
  const firstIcon = t.icon ? "The template's icon" : 'Its own icon';
  return `<div class="module-display" data-display-id="${escapeHtml(m.id)}" data-display-chosen="${escapeHtml(chosen)}" data-display-fallback="${escapeHtml(fallbackIcon)}" data-display-first="${escapeHtml(firstIcon)}" data-display-was-name="${escapeHtml(m.ownDisplayName || '')}" data-display-was-icon="${escapeHtml(chosen)}"${own ? ' data-display-own="1"' : ''} role="group" aria-label="What this ${escapeHtml(word('environment'))} calls it">
      <div class="module-display-head"><span class="field-label">Shown as</span>${note ? `<span class="from-template">${escapeHtml(note)}</span>` : ''}</div>
      <div class="module-display-row">
        ${iconTriggerHtml({ icon: chosen || fallbackIcon }, { label: `Icon: ${chosen || (t.icon ? "the template's" : 'its own')}`, data: 'data-display-icon-open' })}
        <input type="text" data-display-name maxlength="40" autocomplete="off" spellcheck="false" value="${escapeHtml(m.ownDisplayName || '')}" placeholder="${escapeHtml(fallbackName)}" aria-label="Display name (blank for ${escapeHtml(fallbackName)})">
        <button class="btn btn-small" type="button" data-display-save>Save</button>
        <button class="btn btn-small" type="button" data-display-reset ${own ? '' : 'disabled'} data-tip="${escapeHtml(back)}" data-display-back="${escapeHtml(back)}">Reset</button>
      </div>
      <span class="status" data-display-status aria-live="polite"></span>
    </div>`;
}
// On a Modules card: the name and icon it is shown as, and a link to its row on the Template tab, where they change.
function shownAsLink(m) {
  return `<div class="module-shown-as"><span class="field-label">Shown as</span> <span><i class="fa-solid fa-${escapeHtml(shownIcon(m))} fa-fw" aria-hidden="true"></i> ${escapeHtml(shownName(m))}</span> <a href="#template-module-${escapeHtml(m.id)}" aria-label="Change the name and icon of ${escapeHtml(shownName(m))}">Change</a></div>`;
}
// The Template tab's list (addendum 2): every module, built-in ones first, with its own name and version beside the
// editor. Each row's id is what the Modules cards link to.
function renderModuleNames() {
  const list = $('module-names');
  const row = (m, about) => `<div class="module-name-row" id="template-module-${escapeHtml(m.id)}"><div class="module-name-head"><i class="fa-solid fa-${escapeHtml(shownIcon(m))} fa-fw module-icon" aria-hidden="true"></i> <strong>${escapeHtml(shownName(m))}</strong> <span class="sdk-card-sub">${escapeHtml(about)}</span></div>${displayEditor(m)}</div>`;
  list.innerHTML = [
    ...builtinModules.map((b) => row(b, `${b.name}, built in`)),
    ...installedModules.map((m) => row(m, `${m.name} v${m.version}`)),
  ].join('');
}
const displayBox = (id) => $('module-names').querySelector(`.module-display[data-display-id="${CSS.escape(id)}"]`);
async function saveDisplay(box, patch, done) {
  const id = box.dataset.displayId;
  for (const b of box.querySelectorAll('button')) b.disabled = true;
  try {
    const { module } = await api('PATCH', `/api/modules/${encodeURIComponent(id)}`, patch);
    await loadModules();
    loadRoles().catch(() => {}); // the Roles grid's group is named by it
    const again = displayBox(id);
    if (again) {
      say(again.querySelector('[data-display-status]'), done(module));
      again.querySelector('[data-display-name]').focus();
    }
  } catch (err) {
    for (const b of box.querySelectorAll('button')) b.disabled = false;
    box.querySelector('[data-display-reset]').disabled = !box.dataset.displayOwn; // as it was: only a saved one resets
    say(box.querySelector('[data-display-status]'), err.message, true); // the server's own sentence; nothing was changed
  }
}
$('module-names').addEventListener('click', (event) => {
  const box = event.target.closest('.module-display');
  if (!box) return;
  const opener = event.target.closest('[data-display-icon-open]');
  if (opener) {
    // Picked, not saved yet: Save sends it with the name.
    const first = box.dataset.displayFirst || 'Its own icon';
    openIconPicker({
      anchor: opener,
      icons: [{ id: '', label: first, icon: box.dataset.displayFallback, apart: true }, ...displayIconChoices().map(([id, label]) => ({ id, label }))],
      value: box.dataset.displayChosen,
      label: 'Icon',
      onPick: (e) => {
        box.dataset.displayChosen = e.id;
        setIconTrigger(opener, { icon: e.id || box.dataset.displayFallback }, `Icon: ${e.id || first.replace(/ icon$/, '').toLowerCase()}`);
      },
    });
    return;
  }
  if (event.target.closest('[data-display-save]')) {
    // Only what the owner changed here, so a stored choice this page can't show (an icon it doesn't offer) is kept.
    const name = box.querySelector('[data-display-name]').value.trim().replace(/\s+/g, ' ');
    const patch = {};
    if (name !== box.dataset.displayWasName) patch.displayName = name || null;
    if (box.dataset.displayChosen !== box.dataset.displayWasIcon) patch.displayIcon = box.dataset.displayChosen || null;
    if (!Object.keys(patch).length) { say(box.querySelector('[data-display-status]'), 'Nothing to save'); return; }
    saveDisplay(box, patch, (m) => `Saved. Shown as ${shownName(m)}`);
    return;
  }
  if (event.target.closest('[data-display-reset]')) {
    const back = event.target.closest('[data-display-reset]').dataset.displayBack || 'Back to its own name and icon';
    saveDisplay(box, { displayName: null, displayIcon: null }, () => back);
  }
});
$('module-names').addEventListener('keydown', (event) => {
  const box = event.target.closest('.module-display');
  if (!box) return;
  if (event.key === 'Enter' && event.target.matches('[data-display-name]')) {
    event.preventDefault();
    box.querySelector('[data-display-save]').click();
  }
});

// Recent activity, in the box at the top of the tab: one row per thing a module did (when, which module, what, by whom), newest
// first. Redrawn in place when it changes, keeping the scroll position, and refreshed while the tab is open.
const activityWhen = (at) => {
  const d = new Date(at);
  const today = new Date();
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === today.toDateString()) return time;
  return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${time}`;
};
// Something the server refused or slowed shows as a warning (no colour alone: a small icon too).
const activityLevel = (what) => (/slowed|too many|over the limit|refused|denied|failed|error/i.test(what || '') ? 'warn' : 'info');
// Who a line names, drawn from the fields as text: the asker (an agent's comes with whose it is, "Claude (Thomas's agent)", in the
// server's words, so it takes no mark of its own) and, when another page carried it out, ", carried out by <name>'s page". byName is
// only for a line that has no askerName.
function activityBy(a) {
  const box = document.createElement('span');
  box.className = 'sdk-card-sub activity-by';
  const asker = typeof a.askerName === 'string' && a.askerName ? a.askerName : '';
  if (!asker) {
    if (a.byName) box.textContent = ` by ${a.byName}`;
    return box;
  }
  box.textContent = ` by ${asker}${a.carrierName ? `, carried out by ${a.carrierName}'s page` : ''}`;
  return box;
}
// What a line says, in words: a module's stored keys are its own and are never shown. Null for its bookkeeping (a key that
// starts with "_"), which is not something a person did.
function activityWords(what) {
  const text = String(what || '');
  const key = /^(saved|deleted) (_\S*|[\w-]+:\S*)$/.exec(text);
  if (key) return key[2].startsWith('_') ? null : key[1] === 'saved' ? 'saved changes' : 'deleted something';
  return text
    .replace(/^(cleared|put back) (\d+) keys?$/, (_all, did, n) => `${did} ${n} saved ${n === '1' ? 'entry' : 'entries'}`)
    .replace(/^(changed the .+ settings.*): [\w.-]+(, [\w.-]+)*$/, '$1');
}
// The lines to show: in words, and two that would read the same in the same minute shown once.
function activityShown(items) {
  const out = [];
  let last = '';
  for (const item of items) {
    const what = activityWords(item.what);
    if (what === null) continue;
    const same = [activityWhen(item.at), item.moduleName, what, item.byName, item.askerName].join('\n');
    if (same === last) continue;
    last = same;
    out.push({ ...item, what });
  }
  return out;
}
let activityKey = '';
async function loadActivity() {
  const list = $('module-activity');
  if (!list) return;
  let items = [];
  try {
    items = (await api('GET', '/api/modules/activity')).activity || [];
  } catch {
    $('module-activity-empty').textContent = 'Recent activity is unavailable.';
    $('module-activity-empty').hidden = false;
    return;
  }
  const key = items.length + ':' + (items[0] ? items[0].at : '');
  if (key === activityKey) return;
  activityKey = key;
  const box = $('activity-box');
  const top = box.scrollTop;
  const shown = activityShown(items);
  list.replaceChildren(...shown.map((a) => {
    const li = document.createElement('li');
    li.className = 'activity-row';
    li.dataset.level = activityLevel(a.what);
    li.innerHTML = `<span class="activity-time" data-tip="${escapeHtml(new Date(a.at).toLocaleString())}">${escapeHtml(activityWhen(a.at))}</span><span class="activity-source">${escapeHtml(a.moduleName)}</span><span class="activity-event">${li.dataset.level === 'warn' ? '<i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i> ' : ''}${escapeHtml(a.what)}</span>`;
    li.querySelector('.activity-event').append(activityBy(a));
    return li;
  }));
  $('module-activity-empty').textContent = 'No activity yet.';
  $('module-activity-empty').hidden = shown.length > 0;
  box.scrollTop = top;
}
setInterval(() => { if (!document.hidden && current === 'modules') loadActivity(); }, 15000);

// Another admin approved, withdrew, installed or turned something on or off: the server tells every open page (brand.js turns its
// 'modules' event into this one, and sends it again when the stream comes back), and the list is drawn again from the server.
let modulesChangedTimer = 0;
document.addEventListener('app:modules-changed', () => {
  if (!modulesLoaded) return;
  clearTimeout(modulesChangedTimer);
  modulesChangedTimer = setTimeout(() => loadModules().catch(() => {}), 300);
});

// The AI section (the company, model, key, allowance, use and what AI may see): AI Assistant turns AI on (its switch is in its
// card, under Modules), and the key is write-only. Its setup, loaded as the section opens; a save draws the list again.
const aiForm = mountAiForm({ get: '/api/ai', put: '/api/ai', models: '/api/ai/models', source: true, cap: true, usage: true, onSave: () => loadModules() });
function leaveAiTab() { if (aiFormLoaded) { aiForm.leave(); aiFormLoaded = false; } }
// The AI section shown: its setup is asked for each time (AI Assistant may have been turned on or off meanwhile), with the use and
// what AI may see. Leaving it clears a typed key (leaveAiTab).
function showAi() {
  if (!modulesLoaded) return;
  if (!aiFormLoaded) { aiFormLoaded = true; aiForm.load(); }
  loadAiSees();
  loadAiUse();
}
// What AI may see, and this month's use, on the same tab (the owner's; ai-sees.js, ai-use.js).
const aiSees = mountSees($('ai-sees-box'), { word, idPrefix: 'ai-sees' });
async function loadAiSees() {
  try {
    const { ai } = await api('GET', '/api/ai');
    aiSees.setModules(installedModules.filter((m) => m.enabled));
    aiSees.set(ai.sees);
  } catch { $('ai-sees-block').hidden = true; }
}
$('ai-sees-save').addEventListener('click', async () => {
  const problem = aiSees.problem();
  if (problem) { say($('ai-sees-status'), problem, true); return; }
  say($('ai-sees-status'), 'saving...');
  try { await api('PUT', '/api/ai', { sees: aiSees.get() }); await loadAiSees(); say($('ai-sees-status'), 'saved'); } catch (err) { say($('ai-sees-status'), err.message, true); }
});
$('ai-sees-reset').addEventListener('click', async () => {
  say($('ai-sees-status'), 'saving...');
  try { await api('PUT', '/api/ai', { sees: null }); await loadAiSees(); say($('ai-sees-status'), 'back to the usual'); } catch (err) { say($('ai-sees-status'), err.message, true); }
});
async function loadAiUse() {
  try { drawAiUse($('ai-use-box'), await api('GET', '/api/ai/usage'), { people: users, spaces }); } catch (err) { $('ai-use-box').innerHTML = `<p class="sdk-hint">${escapeHtml(err.message || 'The use could not be loaded.')}</p>`; }
}
// Which modules the Configuration tab lists: all of them, those with an update waiting, those with settings, or those
// that could be turned on (#264: installed and off, and the ones that ship with this server and are not installed yet).
let moduleFilter = 'all';
const hasUpdate = (id) => bundledModules.some((b) => b.id === id && b.update);
// A module can be configured when it has settings the admin chooses for the server (what its tab's Settings shows).
// A module has a configuration when it has environment settings or takes part in calendar sharing (GET /api/modules'
// `sharing`): plan-space-calendars.md, section 4. Its place in the left nav is on Left nav, not here.
const isConfigurable = (m) => !m.outdated && !m.needsUpdate?.length && ((m.settings || []).some((d) => d.scope === 'environment') || m.sharing === true);
const canTurnOn = (m) => !m.enabled && !m.outdated;
const moduleMatches = (m) => moduleFilter === 'updates' ? hasUpdate(m.id) : moduleFilter === 'approval' ? waitsForApproval(m) : moduleFilter === 'configurable' ? isConfigurable(m) : moduleFilter === 'available' ? canTurnOn(m) : true;
// The built-in modules each filter shows: every one under All; Conference under Configurable while it has its tab, and
// under Available while it is off.
const builtinsFor = (filter) => filter === 'all' ? builtinModules : filter === 'configurable' ? builtinModules.filter(builtinHasTab) : filter === 'available' ? builtinModules.filter((b) => b.switchable && !b.enabled && !b.unavailable) : [];
function syncModuleFilters() {
  const updates = installedModules.filter((m) => hasUpdate(m.id)).length;
  for (const b of document.querySelectorAll('[data-module-filter]')) {
    const on = b.dataset.moduleFilter === moduleFilter;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  }
  const all = $('module-filters').querySelector('[data-count="all"]');
  const up = $('module-filters').querySelector('[data-count="updates"]');
  all.textContent = String(builtinModules.length + installedModules.length);
  up.textContent = String(updates);
  up.hidden = !updates;
  // One line above the filters while any installed module has a newer version here; nothing at all when none does.
  const newerLine = $('modules-newer');
  newerLine.hidden = !updates;
  newerLine.textContent = updates ? `${updates} ${updates === 1 ? word('module') : word('module', { many: true })} ${updates === 1 ? 'has' : 'have'} a newer version.` : '';
  greenCount(up, updates, `${updates} ${updates === 1 ? 'update' : 'updates'} available`);
  $('module-filters').querySelector('[data-count="approval"]').textContent = String(installedModules.filter(waitsForApproval).length);
  const conf = $('module-filters').querySelector('[data-count="configurable"]');
  conf.textContent = String(installedModules.filter(isConfigurable).length + builtinsFor('configurable').length);
  const avail = $('module-filters').querySelector('[data-count="available"]');
  const availableNow = bundledModules.filter((b) => !b.installed).length + installedModules.filter(canTurnOn).length + builtinsFor('available').length;
  avail.textContent = String(availableNow);
  greenCount(avail, availableNow, `${availableNow} available`);
}
// A count above zero is a green pill with a spoken name; at zero it is the neutral grey one.
function greenCount(el, n, label) {
  if (n > 0) el.dataset.tone = 'ok'; else delete el.dataset.tone;
  if (n > 0) { el.setAttribute('role', 'img'); el.setAttribute('aria-label', label); } else { el.removeAttribute('role'); el.removeAttribute('aria-label'); }
}
$('module-filters').addEventListener('click', (event) => {
  const b = event.target.closest('[data-module-filter]');
  if (!b || b.dataset.moduleFilter === moduleFilter) return;
  moduleFilter = b.dataset.moduleFilter;
  renderModules();
});

function renderModules() {
  const list = $('modules-list');
  list.textContent = '';
  syncModuleFilters();
  // The built-in modules first: not removable; Conference can be turned off, Chat is always on.
  const builtins = builtinsFor(moduleFilter);
  for (const b of builtins) list.appendChild(builtinCard(b, { link: true }));
  // Installed modules: one that is on is a short card whose name opens its tab; one that is off (it has no tab) shows
  // everything, so what it asks for is read before it is turned on.
  const shown = installedModules.filter(moduleMatches);
  if (moduleFilter !== 'available' && !shown.length) {
    const none = document.createElement('div');
    none.className = 'panel';
    none.innerHTML = moduleFilter === 'updates' ? '<p class="sdk-card-sub">Everything is up to date.</p>' : moduleFilter === 'approval' ? '<p class="sdk-card-sub">Nothing is waiting for approval.</p>' : moduleFilter === 'configurable' ? `<p class="sdk-card-sub">No installed ${escapeHtml(word('module'))} has settings.</p>` : `<p class="sdk-card-sub">No other ${escapeHtml(word('module', { many: true }))} installed yet.</p>`;
    list.appendChild(none);
  }
  for (const m of shown) list.appendChild(moduleCard(m, moduleHasTab(m) ? 'row' : 'full'));
  // Modules that ship with this server and are not installed yet: shown under All and under Available.
  const available = moduleFilter === 'all' || moduleFilter === 'available' ? bundledModules.filter((b) => !b.installed) : [];
  if (available.length) {
    const box = document.createElement('div');
    box.className = 'panel';
    box.innerHTML = `<h2>Available with this server</h2><p class="sdk-card-sub">These come with the server, so there is nothing to upload.</p>${available.map((b) => `
      <div class="row module-available">
        <i class="fa-solid fa-${escapeHtml(shownIcon(b))} fa-fw module-icon" aria-hidden="true"></i>
        <div class="grow"><strong>${escapeHtml(shownName(b))}</strong> <span class="sdk-card-sub">${b.displayName ? `${escapeHtml(b.name)} ` : ''}v${escapeHtml(b.version)}</span><div class="sdk-card-sub">${escapeHtml(b.description || '')}</div>${b.notInPlan ? '<div class="sdk-card-sub module-needs"><i class="fa-solid fa-circle-info fa-fw" aria-hidden="true"></i> Not in your plan.</div>' : bundledNeeds(b)}</div>
        <button class="btn btn-primary" data-bundled-action="install" data-bundled-id="${escapeHtml(b.id)}" type="button" ${b.notInPlan ? `disabled title="Your plan does not include this ${escapeHtml(word('module'))}"` : ''}>Install</button>
      </div>`).join('')}`;
    list.appendChild(box);
  } else if (moduleFilter === 'available' && !shown.length && !builtins.length) {
    const none = document.createElement('div');
    none.className = 'panel';
    none.innerHTML = '<p class="sdk-card-sub">Nothing new to install or turn on right now.</p>';
    list.appendChild(none);
  }
}

// What happened, said in Turn on and in the module's place while it is shown.
function sayModules(text, error = false) {
  say($('modules-status'), text, error);
  const here = $('module-tab-status');
  if (here && moduleOfSection(current) && modulePart !== 'conference') say(here, text, error);
}

// A built-in module's switch (the conference): it goes through the same enable step as a module.
$('manage').addEventListener('change', async (event) => {
  const input = event.target.closest('[data-builtin-toggle]');
  if (!input) return;
  const b = builtinModules.find((x) => x.id === input.dataset.builtinToggle);
  if (!b) return;
  const enable = input.checked;
  if (!enable && !await confirmDialog({ title: `Turn off ${shownName(b)} for everyone?`, message: b.turnOff || `It stops working in every ${word('space')} until you enable it again.`, action: 'Turn off', kind: 'destructive' })) { input.checked = true; return; }
  if (enable && !await confirmDialog({ title: `Enable ${shownName(b)}?`, message: b.turnOn || b.description, action: 'Enable' })) { input.checked = false; return; }
  input.disabled = true;
  try {
    await api('PATCH', '/api/settings', { [b.setting || `${b.id}Enabled`]: enable });
    await loadModules();
    say($('modules-status'), `${shownName(b)} ${enable ? 'enabled' : 'disabled'}`);
  } catch (err) {
    input.checked = !enable;
    input.disabled = false;
    say($('modules-status'), err.message, true);
  }
});

// An installed module's switch (#264): on approves what it asks for (said first when it waits for approval); off asks
// first when other modules need it, and turns them off too.
$('manage').addEventListener('change', async (event) => {
  const input = event.target.closest('[data-module-enabled]');
  if (!input) return;
  const m = installedModules.find((x) => x.id === input.dataset.moduleEnabled);
  if (!m) return;
  const enable = input.checked;
  let force = false;
  if (!enable && m.dependents?.length) {
    const names = m.dependents.map(shownNameOf).join(' and ');
    if (!await confirmDialog({ title: `${names} needs ${shownName(m)}. Turn ${m.dependents.length === 1 ? 'it' : 'them'} off too?`, action: 'Turn off', kind: 'destructive' })) { input.checked = true; return; }
    force = true;
  }
  // Turning it off takes back its approval to run actions on the server: said first, only for one that has it.
  if (!enable && m.serverRun?.approved && !await confirmDialog({ title: `Turn off ${shownName(m)}?`, message: 'This takes back its approval to run actions on the server. Turning it on again needs approving again.', action: 'Turn off', kind: 'destructive' })) { input.checked = true; return; }
  if (enable && m.needsApproval && !await confirmDialog({ title: `Turn on ${shownName(m)}?`, message: 'This approves what it asks for, listed under its name.', action: 'Turn on' })) { input.checked = false; return; }
  input.disabled = true;
  try {
    await api('PATCH', `/api/modules/${m.id}`, { enabled: enable, ...(force ? { force: true } : {}) });
    await loadModules();
    await loadRoles(); // a module's permissions join the Roles grid when it is on
    sayModules(`${shownName(m)} ${enable ? 'enabled' : 'disabled'}`);
  } catch (err) {
    input.checked = !enable;
    input.disabled = false;
    sayModules(err.message, true);
  }
});

// Install or update a module that ships with this server, by building it here.
$('manage').addEventListener('click', async (event) => {
  const button = event.target.closest('[data-bundled-action]');
  if (!button) return;
  button.disabled = true;
  sayModules('installing...');
  try {
    const { module } = await api('POST', `/api/modules/bundled/${encodeURIComponent(button.dataset.bundledId)}/install`);
    await loadModules();
    await loadRoles();
    sayModules(`${shownName(module)} ${module.version} installed${module.enabled ? (module.needsApproval ? '. It asks for something new: approve it, or it runs without that' : '') : ' -- review it below, then turn it on'}`);
  } catch (err) {
    sayModules(err.message, true);
    button.disabled = false;
  }
});

$('module-install').addEventListener('click', async () => {
  const file = $('module-file').files[0];
  if (!file) return say($('modules-status'), 'choose a zip file first', true);
  // The sandbox does not stop a module sending out through a link or a direct connection, so that is said before it installs (Thomas, 2027-01-01).
  if (!await confirmDialog({ title: `Install this ${word('module')}?`, message: `An uploaded ${word('module')} can send data outside this ${word('environment')}, through links or direct connections (WebRTC). Install it only if you trust who made it.`, action: 'Install', kind: 'destructive' })) return;
  say($('modules-status'), 'installing...');
  try {
    const { module } = await api('POST', '/api/modules', file, 'application/zip');
    $('module-file').value = '';
    await loadModules();
    await loadRoles(); // a module's permissions join the Roles grid when it is on
    say($('modules-status'), `${shownName(module)} ${module.version} installed${module.enabled ? (module.needsApproval ? '. It asks for something new: approve it, or it runs without that' : '') : ' -- review it below, then turn it on'}`);
  } catch (err) {
    say($('modules-status'), err.message, true);
  }
});

$('manage').addEventListener('click', async (event) => {
  const mode = event.target.closest('[data-module-runmode]');
  if (!mode) return;
  const m = installedModules.find((x) => x.id === mode.closest('.module-card').dataset.id);
  const to = mode.dataset.moduleRunmode;
  try {
    if (to === 'page' && !await confirmDialog({ title: `Run ${shownName(m)} in the page?`, message: `${word('module', { a: true, cap: true })} in the page is not walled off. It can read and change everything on the page, act as you, and reach anything you can. the host cannot hold it to its approved permissions.\n\nOnly continue if you trust whoever wrote it.`, action: 'Run in the page', kind: 'destructive' })) return;
    await api('PATCH', `/api/modules/${m.id}`, { runMode: to, acceptRisk: to === 'page' });
    await loadModules();
    sayModules(`${shownName(m)} now runs ${to === 'page' ? 'in the page' : 'sandboxed'}`);
  } catch (err) {
    sayModules(err.message, true);
  }
});

$('manage').addEventListener('click', async (event) => {
  const button = event.target.closest('[data-module-action]');
  if (!button) return;
  const card = button.closest('.module-card');
  const m = installedModules.find((x) => x.id === card.dataset.id);
  try {
    if (button.dataset.moduleAction === 'approve') {
      // On, with an update that asks for something new: approving it is turning it on again (PATCH enabled: true).
      if (!await confirmDialog({ title: `Approve ${shownName(m)}'s update?`, message: 'This approves what it newly asks for, marked under its name.', action: 'Approve' })) return;
      await api('PATCH', `/api/modules/${m.id}`, { enabled: true });
    } else if (button.dataset.moduleAction === 'server-run-approve') {
      const sha256 = card.querySelector('.module-serverrun').dataset.hash;
      if (!await confirmDialog({ title: `Let agents run ${shownName(m)} on the server?`, message: `This runs the uploaded code on the server, inside the sandbox. You approve version ${m.version} and library hash ${sha256.slice(0, 12)}. A new version needs approving again.`, action: 'Approve' })) return;
      try {
        await api('POST', `/api/modules/${m.id}/server-run`, { version: m.version, sha256 });
      } catch (err) {
        if (err.status === 409) { await loadModules(); sayModules('This version changed since you looked at it; look at it again.', true); return; }
        throw err;
      }
    } else if (button.dataset.moduleAction === 'server-run-withdraw') {
      await api('DELETE', `/api/modules/${m.id}/server-run`);
    } else if (button.dataset.moduleAction === 'rollback') {
      const version = card.querySelector('[data-module-version]').value;
      if (version === m.version) return;
      if (!await confirmDialog({ title: `Switch ${shownName(m)} to version ${version}?`, message: 'Its data stays as it is.', action: 'Switch' })) return;
      await api('POST', `/api/modules/${m.id}/rollback`, { version });
    } else if (button.dataset.moduleAction === 'uninstall') {
      if (!await confirmDialog({ title: `Uninstall ${shownName(m)}?`, message: [m.dependents?.length ? `${m.dependents.map(shownNameOf).join(' and ')} needs it and will be turned off.` : '', m.serverRun?.approved ? 'This also takes back its approval to run actions on the server.' : ''].filter(Boolean).join('\n\n'), action: 'Uninstall', kind: 'destructive' })) return;
      const wipe = await confirmDialog({ title: `Also delete ${shownName(m)}'s saved data?`, message: `Keep it, and a later reinstall picks up where it left off.\n\nFiles you placed in the ${word('module')}'s own folder (a map file, say) are never deleted.`, action: 'Delete data too', cancel: 'Keep data', kind: 'final' });
      await api('DELETE', `/api/modules/${m.id}?keepData=${wipe ? 0 : 1}`);
    }
    await loadModules();
    await loadRoles(); // a module's permissions join the Roles grid when it is on
    sayModules('');
  } catch (err) {
    sayModules(err.message, true);
  }
});

$('manage').addEventListener('change', async (event) => {
  if (event.target.matches('[data-module-version]')) {
    // Switching is only offered for a version that is not the running one.
    const card = event.target.closest('.module-card');
    const m = installedModules.find((x) => x.id === card.dataset.id);
    card.querySelector('[data-module-action="rollback"]').disabled = event.target.value === m.version;
  }
});

// The Modules group's places (plan-settings-cleanup.md, step 3; the name test): Conference while it is on (its call features),
// then every installed module that is on, by the name it is shown as (Thomas, 2026-12-20: each has at least the name it is
// shown as to change, so none is set apart). A place whose module goes (turned off, uninstalled) is hidden, never left empty;
// it comes back with its module.
const builtinHasTab = (b) => b.id === 'conference' && b.switchable && b.enabled;
const moduleHasTab = (m) => m.enabled && !m.outdated;
let envModules = []; // GET /api/module-settings/environment: the modules' settings for everywhere, read once per list
function renderModulePlaces() {
  const want = [...builtinModules.filter(builtinHasTab), ...installedModules.filter(moduleHasTab)];
  const named = new Map(want.map((m) => [m.id, shownName(m)]));
  for (const m of want) {
    const id = moduleSection(m.id);
    let section = place.section(id);
    if (!section) {
      // In order: Conference first, then by name.
      const name = shownName(m);
      const later = m.id === 'conference' ? null : place.ids().map(moduleOfSection).filter((x) => x && x !== 'conference' && named.has(x) && named.get(x).localeCompare(name) > 0)[0];
      const first = place.ids().map(moduleOfSection).find((x) => x && x !== 'conference');
      const before = m.id === 'conference' ? (first ? moduleSection(first) : null) : later ? moduleSection(later) : null;
      section = place.add('modules', { id, label: name, title: name, icon: shownIcon(m), lede: moduleLede(name) }, { before });
      if (m.id === 'conference') section.append(...$('module-part-conference').parentElement.childNodes);
    }
    place.setLabel(id, named.get(m.id));
    section.querySelector('.sdk-place-title').textContent = named.get(m.id);
    section.querySelector('.sdk-place-lede').textContent = moduleLede(named.get(m.id));
    place.setShown(id, true);
  }
  for (const id of place.ids()) {
    const mod = moduleOfSection(id);
    if (!mod || named.has(mod)) continue;
    if (current === id) place.select('modules'); // its module went: Turn on, where it was
    place.setShown(id, false);
  }
}
// The link from a module's card to where the rest of it is: its place.
const moduleHref = (m) => `#modules/${encodeURIComponent(m.id)}`;

// The place shown, drawn from the list as it is now: Conference's card, or an installed module's card, its settings and
// the rest. The settings (module-config.html's markup) are drawn again only for another module, version or state, so
// a refresh of the list never drops what someone is typing in them.
let moduleConfigKey = '';
let moduleConfigSeq = 0;
function drawModuleTab() {
  if (!modulePart) return;
  if (modulePart === 'conference') {
    const b = builtinModules.find((x) => x.id === 'conference');
    if (b) $('conference-card').replaceChildren(builtinCard(b));
    return;
  }
  const m = installedModules.find((x) => x.id === modulePart);
  if (!m) return;
  $('module-tab-card').replaceChildren(moduleCard(m, 'tab'));
  $('module-tab-more').replaceChildren(moduleCard(m, 'more'));
  $('stream-key-section').hidden = m.id !== 'stream'; // the access key OBS views and Coffee Pub Studio use: Stream's
  const key = `${m.id}:${m.version}:${m.enabled}`;
  if (key === moduleConfigKey) return;
  // One with nothing to set here has no Settings heading: its card above already has the name it is shown as, to change.
  if (isConfigurable(m)) drawModuleSettings(m, key);
  else { moduleConfigKey = key; ++moduleConfigSeq; $('module-tab-settings').replaceChildren(); }
}
async function drawModuleSettings(m, key) {
  moduleConfigKey = key;
  const seq = ++moduleConfigSeq;
  const live = () => seq === moduleConfigSeq;
  const box = $('module-tab-settings');
  box.replaceChildren(); // the last module's copy leaves first: its ids are the ones the next copy uses
  let section;
  try {
    section = await moduleConfigMarkup();
  } catch (err) {
    if (!live()) return;
    moduleConfigKey = '';
    box.innerHTML = `<p class="status error">The settings could not be read (${escapeHtml(err.message)}). Reload the page to try again.</p>`;
    return;
  }
  if (!live()) return;
  // The card above already names the module and says what it does: the copy keeps only its settings, under a heading, flat in
  // the place (not a card of its own).
  section.classList.remove('panel');
  section.classList.add('sdk-section');
  section.querySelector('.module-head').hidden = true;
  section.querySelector('#cfg-desc').hidden = true;
  const heading = document.createElement('h4');
  heading.className = 'sdk-section-title';
  heading.textContent = 'Settings';
  section.prepend(heading);
  box.append(section);
  applyWords(section);
  try {
    // The one list of environment settings, read with the module list (renderModuleSettings' `modules`); help over a line
    // goes behind More, as in every settings place.
    await drawModuleConfig(m, { live, modules: envModules });
  } catch (err) {
    if (live()) sayModules(err.message, true);
  }
}

// --- Font Awesome icons -----------------------------------------------------
// Paste the HTML Font Awesome gives you; we keep just its classes.
function parseIconClasses(text) {
  const raw = String(text || '');
  const m = raw.match(/class\s*=\s*["']([^"']+)["']/i);
  const tokens = (m ? m[1] : raw).split(/\s+/).filter((t) => /^fa-[a-z0-9-]+$/.test(t));
  const hasStyle = tokens.some((t) => /^fa-(solid|regular|brands|light|thin|duotone|sharp)$/.test(t));
  return tokens.length > (hasStyle ? 1 : 0) ? tokens.join(' ') : '';
}

function iconRow(icon) {
  const row = $('icon-row').content.firstElementChild.cloneNode(true);
  const html = row.querySelector('.icon-html');
  const preview = row.querySelector('.icon-preview');
  row.dataset.id = icon?.id || '';
  row.querySelector('.icon-label').value = icon?.label || '';
  if (icon?.classes) html.value = `<i class="${icon.classes}"></i>`;
  const show = () => {
    const classes = parseIconClasses(html.value);
    preview.textContent = '';
    if (classes) {
      const i = document.createElement('i');
      i.className = classes + ' fa-fw';
      preview.appendChild(i);
    }
    html.classList.toggle('invalid', Boolean(html.value.trim()) && !classes);
  };
  html.addEventListener('input', show);
  show();
  const rename = () => nameRow(row, row.querySelector('.icon-label').value.trim() || (parseIconClasses(html.value).split(' ').pop() || '').replace(/^fa-/, ''));
  row.addEventListener('input', rename);
  rename();
  return row;
}

function renderIconRows(icons) {
  const list = $('icons-list');
  list.textContent = '';
  for (const icon of icons || []) list.appendChild(iconRow(icon));
  noneYet();
}

$('icons-list').addEventListener('click', (event) => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  rowAction(button, button.closest('.icon-row'), 'icon');
});
$('icon-add').addEventListener('click', () => { const row = iconRow(); $('icons-list').appendChild(row); noneYet(); row.querySelector('.icon-html').focus(); });

$('save-icons').addEventListener('click', async () => {
  const icons = [...$('icons-list').querySelectorAll('.icon-row')]
    .map((row) => ({ ...(row.dataset.id ? { id: row.dataset.id } : {}), classes: parseIconClasses(row.querySelector('.icon-html').value), label: row.querySelector('.icon-label').value.trim() }))
    .filter((i) => i.classes);
  try {
    const { settings } = await api('PATCH', '/api/settings', { icons });
    renderIconRows(settings.ownIcons);
    await loadBranding();
    tplFull.clear();
    renderTplPart(); // the home icon's choices are this list
    say($('icons-status'), 'saved');
  } catch (err) {
    say($('icons-status'), plainError(err), true);
  }
});

// Site images (the light and dark icons, the sign-in background): click the picture to change it, Remove to clear it.
// Each slot shows its own picture only; an unset icon is filled in where it shows by the other one, else the product's mark.
const SITE_IMAGE_SET = { icon: 'hasIconLight', 'icon-dark': 'hasIconDark', background: 'hasBackground' };
const SITE_IMAGE_WORDS = { icon: 'Light mode icon', 'icon-dark': 'Dark mode icon', background: 'Sign-in background' };
function renderSiteImages(b) {
  for (const slot of document.querySelectorAll('#manage [data-site]')) {
    const name = slot.dataset.site;
    const has = Boolean(b[SITE_IMAGE_SET[name]]);
    const img = slot.querySelector('img');
    img.hidden = !has;
    if (has) img.src = `/img/site/${name}?v=${Date.now()}`;
    else img.removeAttribute('src');
    slot.querySelector('.unset').hidden = has;
    slot.classList.toggle('set', has);
    slot.querySelector('[data-action="site-clear"]').hidden = !has;
  }
}

// A site image (an icon, the sign-in background) from a file the person chose or a pre-made one from the library.
async function saveSiteImage(name, file) {
  try {
    await api('PUT', `/api/settings/${name}`, file, file.type);
    renderSiteImages(await loadBranding());
    say(siteStatus(name), `${SITE_IMAGE_WORDS[name]} saved`);
  } catch (err) {
    say(siteStatus(name), err.message, true);
  }
}
// Each picture's status line is its section's: the icons' in Basics, the sign-in background's in Sign-in.
const siteStatus = (name) => $(name === 'background' ? 'login-status' : 'settings-status');
$('manage').addEventListener('change', async (event) => {
  const input = event.target;
  if (input.type !== 'file' || !input.closest('[data-site]')) return;
  const file = input.files[0];
  if (!file) return;
  await saveSiteImage(input.closest('[data-site]').dataset.site, file);
  input.value = '';
});
$('manage').addEventListener('click', async (event) => {
  const button = event.target.closest('[data-action="site-library"]');
  if (!button) return;
  const file = await pickBackground({ title: 'Choose the sign-in background' });
  if (file) await saveSiteImage(button.closest('[data-site]').dataset.site, file);
});

$('manage').addEventListener('click', async (event) => {
  const button = event.target.closest('[data-action="site-clear"]');
  if (!button) return;
  const name = button.closest('[data-site]').dataset.site;
  try {
    await api('DELETE', `/api/settings/${name}`);
    renderSiteImages(await loadBranding());
    say(siteStatus(name), `${SITE_IMAGE_WORDS[name]} removed`);
  } catch (err) {
    say(siteStatus(name), err.message, true);
  }
});

// The shared guest Participant picture set, same click-to-change/Clear
// shape as every other image slot in the app.
function renderGuestImages(b) {
  for (const slot of document.querySelectorAll('#guest-images [data-guest-slot]')) {
    const name = slot.dataset.guestSlot;
    const has = !!b.guestImages?.[name];
    const img = slot.querySelector('img');
    img.hidden = !has;
    if (has) img.src = `/img/guest/${name}?v=${Date.now()}`;
    else img.removeAttribute('src');
    slot.querySelector('.unset').hidden = has;
    slot.classList.toggle('set', has);
    slot.querySelector('[data-action="guest-image-clear"]').hidden = !has;
  }
}

$('guest-images').addEventListener('change', async (event) => {
  const input = event.target;
  if (input.type !== 'file' || !input.closest('[data-guest-slot]')) return;
  const slot = input.closest('[data-guest-slot]').dataset.guestSlot;
  const file = input.files[0];
  if (!file) return;
  try {
    await api('PUT', `/api/settings/guest-images/${slot}`, file, file.type);
    renderGuestImages(await loadBranding());
  } catch (err) {
    say($('theme-status'), err.message, true);
  }
  input.value = '';
});
$('guest-images').addEventListener('click', async (event) => {
  const button = event.target.closest('[data-action="guest-image-clear"]');
  if (!button) return;
  const slot = button.closest('[data-guest-slot]').dataset.guestSlot;
  try {
    await api('DELETE', `/api/settings/guest-images/${slot}`);
    renderGuestImages(await loadBranding());
  } catch (err) {
    say($('theme-status'), err.message, true);
  }
});

// The server-wide Default Images set -- what a member's own Participant
// box falls back to once neither they nor their space has set a picture.
// Same click-to-change/Clear shape as every other image slot in the app.
function renderDefaultImages(b) {
  for (const slot of document.querySelectorAll('#default-images [data-default-slot]')) {
    const name = slot.dataset.defaultSlot;
    const has = !!b.defaultImages?.[name];
    const img = slot.querySelector('img');
    img.hidden = !has;
    if (has) img.src = `/img/default/${name}?v=${Date.now()}`;
    else img.removeAttribute('src');
    slot.querySelector('.unset').hidden = has;
    slot.classList.toggle('set', has);
    slot.querySelector('[data-action="default-image-clear"]').hidden = !has;
  }
}

$('default-images').addEventListener('change', async (event) => {
  const input = event.target;
  if (input.type !== 'file' || !input.closest('[data-default-slot]')) return;
  const slot = input.closest('[data-default-slot]').dataset.defaultSlot;
  const file = input.files[0];
  if (!file) return;
  try {
    await api('PUT', `/api/settings/default-images/${slot}`, file, file.type);
    renderDefaultImages(await loadBranding());
  } catch (err) {
    say($('theme-status'), err.message, true);
  }
  input.value = '';
});
$('default-images').addEventListener('click', async (event) => {
  const button = event.target.closest('[data-action="default-image-clear"]');
  if (!button) return;
  const slot = button.closest('[data-default-slot]').dataset.defaultSlot;
  try {
    await api('DELETE', `/api/settings/default-images/${slot}`);
    renderDefaultImages(await loadBranding());
  } catch (err) {
    say($('theme-status'), err.message, true);
  }
});

function showStreamKey() {
  $('stream-key').textContent = streamShown ? streamKey : '••••••••';
  $('stream-show').textContent = streamShown ? 'Hide' : 'Show';
}
$('stream-show').addEventListener('click', () => {
  streamShown = !streamShown;
  showStreamKey();
});
$('stream-copy').addEventListener('click', () => copy(streamKey, $('stream-status')));
$('stream-regen').addEventListener('click', async () => {
  if (!await confirmDialog({ title: 'Regenerate the access key?', message: 'Every link made with it and the Studio app need the new one.', action: 'Regenerate', kind: 'destructive' })) return;
  try {
    ({ streamKey } = await api('POST', '/api/stream-key/regenerate'));
    showStreamKey();
    for (const user of users) fill(cardFor(user), user);
    say($('stream-status'), 'new access key');
  } catch (err) {
    say($('stream-status'), err.message, true);
  }
});

// The server's admin lockout bypass is on: say so on Manage until it is turned off (plans/plan-mfa.md, "The server's two switches").
function mfaBypassBanner() {
  if (document.querySelector('.sdk-banner-wide[data-mfa-bypass]')) return;
  const b = document.createElement('div');
  b.className = 'sdk-banner sdk-banner-wide';
  b.dataset.kind = 'warn';
  b.dataset.mfaBypass = '1';
  b.setAttribute('role', 'status');
  b.innerHTML = '<span class="sdk-banner-icon" aria-hidden="true"><i class="fa-solid fa-triangle-exclamation"></i></span><span class="sdk-banner-text"></span>';
  b.querySelector('.sdk-banner-text').textContent = `The lockout bypass is on: ${word('owner', { many: true })} and the admin are not asked for their two-step code. Reset your factor on your profile if you need to, then turn ADMIN_MFA_LOCKOUT_BYPASS off on the server.`;
  const topbar = document.querySelector('.topbar');
  if (topbar) topbar.after(b); else document.body.prepend(b);
}

// You: the person's own here (their role in this environment), and their profile for everywhere.
function paintYou() {
  if (!me) return;
  $('you-name').textContent = me.displayName || me.login || '';
  $('you-role').textContent = `${roleLabel(me)} of this ${word('environment')}`;
  $('you-pic').src = imgUrl(me.key, 'profile');
  $('you-pic').hidden = false;
}

// --- the environment on a hosted server -----------------------------------------------------------------------------
// What only the host does (uploading a module zip, running a module in the page) is not offered to an owner. The host's
// own sign-in (the stand-in) sees everything.
function applyHosted() {
  if (!environment.hosted) return;
  for (const el of document.querySelectorAll('[data-host-only]')) el.hidden = hostOnlyHidden();
}

// --- the Template tab (plan-templates-redesign.md, step 11a; plan-environment-templates.md for switching and the offer) ---------
// Short pages, one per setting, chosen in the heading's row (#tpl-subtabs): the short Template page (the environment's
// template and the switch), Environment Basics and Experience Labels (the fields of one template, chosen at the top
// of each; /template-fields.js), the list of templates, and, until their own pages come, the module names, reactions and icons.
// The templates this environment may use (GET /api/environment/templates: [{ id, name, description, source, version,
// editable, copiedFrom, spaces, environment }]), the open offer after a switch (GET /api/environment/template's
// `offer`, or the switch's), and whether "Not now" put it away for now.
let tplList = [];
let templateOffer = null;
let offerPutAway = false;
const tplFull = new Map(); // id -> the template in full (GET /api/environment/templates/:id), read when a page opens it
const tplCantOpen = new Map(); // id -> who can't open each of its modules here (the same answer's `cantOpen`, this environment's Roles)
const templateName = (t) => (t && (t.name || t.id)) || '';
const capitalOf = (text) => text.charAt(0).toLocaleUpperCase('en') + text.slice(1);
// The kind of a template as a person reads it.
const kindOf = (t) => (t.source === 'own' ? 'Yours' : 'Shipped');
// A newer version of the template than the one applied (addendum 2): its offer lists what is new since (templateUpdated, template-offer.js).
const offerNote = (t) => (templateUpdated(t) ? `The ${templateName(t)} template was updated: review what's new.` : `The ${templateName(t)} template can turn on more.`);
async function loadTemplate() {
  try {
    const [one, list] = await Promise.all([api('GET', '/api/environment/template'), api('GET', '/api/environment/templates')]);
    madeFrom = one.template || null;
    templateOffer = one.offer || null;
    tplList = list.templates || [];
    tplFull.clear();
  } catch (err) {
    // the tab still shows what the settings said
  }
  renderTemplateNote();
  renderTplPart();
}
// The banner's Review: Manage's Template tab at the offer's panel, brought back if "Not now" put it away.
function reviewTemplateOffer() {
  offerPutAway = false;
  if (current === 'template' && tplPart === 'main') renderTemplateOffer(); else openAddress('template');
  renderTemplateOffer();
  const box = $('template-offer');
  box.scrollIntoView({ block: 'start' });
  (box.querySelector('input:not(:disabled), button') || $('template-offer-open')).focus();
}
// The Template tab's own badge while the offer is open: it waits for the owner's Apply, even after "Not now".
function renderTemplateBadge() {
  const open = Boolean(madeFrom && madeFrom.offerOpen);
  rowBadge('template', open ? 1 : 0, open ? offerNote(madeFrom) : '');
}
// The chooser: every template this environment may use. Every environment has one, so there is no "none" choice. Switch only once
// another is chosen. When its template is gone (this server no longer has it, or none is recorded) nothing is selected: it starts on
// "Pick a template", never on the gone one.
function renderTemplateSwitch() {
  const select = $('template-select');
  const gone = !madeFrom || madeFrom.gone === true;
  const current = gone ? '' : madeFrom.id;
  const keep = select.dataset.filled ? select.value : current;
  const options = tplList.map((c) => new Option(c.name || c.id, c.id));
  if (gone) options.unshift(new Option('Pick a template', ''));
  select.replaceChildren(...options);
  select.value = options.some((o) => o.value === keep) ? keep : current;
  select.dataset.filled = '1';
  syncTemplateSwitch();
}
function syncTemplateSwitch() {
  const select = $('template-select');
  const current = madeFrom && !madeFrom.gone ? madeFrom.id : '';
  const other = select.value !== current && select.value !== '';
  $('template-switch').disabled = !other;
  $('template-switch').classList.toggle('btn-primary', other);
  const chosen = tplList.find((c) => c.id === select.value);
  const about = $('template-choice-about');
  about.textContent = !other ? '' : chosen ? chosen.description || '' : '';
  about.hidden = !about.textContent;
}
$('template-select').addEventListener('change', syncTemplateSwitch);
$('template-switch').addEventListener('click', async () => {
  const value = $('template-select').value;
  const chosen = tplList.find((c) => c.id === value);
  if (!await confirmDialog(switchConfirm(chosen ? chosen.name || chosen.id : value))) return;
  const button = $('template-switch');
  button.disabled = true;
  say($('template-status'), 'Switching...');
  try {
    const answer = await api('PATCH', '/api/settings', { template: value });
    templateOffer = answer.offer || null;
    offerPutAway = false;
    useOwnerSettings(answer.settings);
    madeFrom = answer.template || null;
    tplId = '';
    await wordsChanged(); // the words, the module names and icons, and every place that shows them
    await loadTemplate();
    say($('template-status'), `Switched to ${templateName(madeFrom)}`);
    const first = $('template-offer').querySelector('input:not(:disabled), button');
    (first && !$('template-offer').hidden ? first : $('template-select')).focus(); // Switch is off again: never lose focus
  } catch (err) {
    say($('template-status'), err.message, true); // the server's own sentence; nothing was changed
    syncTemplateSwitch();
  }
});
// The offer: drawn while it is open and not put away; put away, a line says it waits, with Review to bring it back.
let offerNotice = ''; // a refusal for the redrawn panel's status line
function renderTemplateOffer() {
  const box = $('template-offer');
  const open = Boolean(madeFrom && madeFrom.offerOpen && templateOffer);
  $('template-offer-note').hidden = !(open && offerPutAway);
  $('template-offer-note-text').textContent = open ? offerNote(madeFrom) : '';
  if (!open || offerPutAway) { box.hidden = true; box.replaceChildren(); return; }
  if (box.dataset.drawnFor === madeFrom.id && !box.hidden && box.childElementCount) return; // keep what is ticked
  box.dataset.drawnFor = madeFrom.id;
  renderOffer(box, {
    templateName: templateName(madeFrom),
    offer: templateOffer,
    updated: templateUpdated(madeFrom),
    notice: offerNotice,
    later: () => {
      offerPutAway = true;
      renderTemplateOffer();
      $('template-offer-open').focus();
    },
    apply: async (body) => {
      let answer;
      try {
        answer = await api('POST', '/api/environment/template/apply', body);
      } catch (err) {
        if (err.status !== 409) throw err;
        // The offer changed or is closed: read it again and say why, in the panel while it is still open, else on the tab.
        const applied = /already been applied/.test(err.message);
        box.dataset.drawnFor = '';
        offerNotice = applied ? '' : err.message;
        await loadTemplate();
        offerNotice = '';
        if (applied || !(madeFrom && madeFrom.offerOpen) || box.hidden) {
          say($('template-status'), err.message, true);
          $('template-select').focus(); // the panel is gone: as after a success
        } else {
          (box.querySelector('input:not(:disabled)') || box.querySelector('[data-offer-status]'))?.focus(); // the redrawn panel
        }
        return;
      }
      const offered = templateOffer;
      madeFrom = answer.template || null;
      templateOffer = answer.offer || null;
      box.dataset.drawnFor = '';
      await loadModules(); // what was turned on (and renders the note, with what was left out)
      await loadUsers();
      await loadRoles().catch(() => {});
      const skipped = (madeFrom && madeFrom.skipped) || [];
      const made = madeSentence(offered, body.starterSpaces, answer.made);
      const said = `${skipped.length ? `Applied. ${skipped.length} left out, listed below` : 'Applied'}${made ? `. ${made}` : ''}`;
      const done = adoptedSentence(answer); // the workspaces added or replaced and the spaces reset, in plain sentences
      say($('template-status'), done ? `${said}${/[.!?]$/.test(said) ? '' : '.'} ${done}` : said);
      if (done) { clearTimeout(sayTimers.get($('template-status'))); sayTimers.delete($('template-status')); } // a result to read (a refused space and why) stays
      $('template-select').focus();
    },
  });
}
$('template-offer-open').addEventListener('click', () => {
  offerPutAway = false;
  renderTemplateOffer();
  $('template-offer').querySelector('input:not(:disabled), button')?.focus();
});

// The template in use: "Uses the <name> template", its description, the switch and the offer, and what it left out
// that is still left out, each with why and where to put it right. A module turned on since is no longer listed.
const sentence = (text) => { const t = String(text || '').trim(); return t ? capitalOf(t) + (/[.!?]$/.test(t) ? '' : '.') : ''; };
function renderTemplateNote() {
  renderTemplateBadge();
  showTemplateBanner(madeFrom, { review: reviewTemplateOffer }); // the line under the top bar while an offer is open (every tab)
  renderTemplateSwitch();
  renderTemplateOffer();
  $('template-hint').hidden = !madeFrom || madeFrom.gone === true;
  const about = madeFrom && tplList.find((c) => c.id === madeFrom.id)?.description;
  $('template-about').textContent = about || '';
  $('template-about').hidden = !about;
  if (!madeFrom || madeFrom.gone) {
    $('template-made').innerHTML = `<strong>This ${escapeHtml(word('environment'))}'s template is gone.</strong> Pick one.`;
    $('template-skipped').hidden = true;
    return;
  }
  $('template-made').innerHTML = `<strong>Uses the ${escapeHtml(templateName(madeFrom))} template.</strong>${madeFrom.version ? ` <span class="sdk-card-sub">Version ${escapeHtml(String(madeFrom.version))}${templateUpdated(madeFrom) ? `, updated: review what's new` : ''}</span>` : ''}`;
  const modulesTab = '#modules'; // the Modules tab's address
  const modulesLink = `<a href="${modulesTab}">${escapeHtml(word('module', { many: true, cap: true }))}</a>`;
  const item = (icon, title, detail) => `<li><i class="fa-solid fa-${icon} fa-fw" aria-hidden="true"></i><div><strong>${title}</strong>${detail ? `<div class="sdk-card-sub">${detail}</div>` : ''}</div></li>`;
  const items = (madeFrom.skipped || []).map((x) => {
    const installed = installedModules.find((m) => m.id === x.id);
    if (installed && installed.enabled) return ''; // turned on since: nothing left to do
    const name = escapeHtml(x.name || shownNameOf(x.id));
    // Installed and in every space, but off until what it needs is set up.
    if (installed) {
      const missing = (installed.missing || []).map((r) => escapeHtml(shownNameOf(r)));
      const then = missing.length ? `Once ${missing.join(' and ')} ${missing.length === 1 ? 'is' : 'are'} ready, turn it on under ${modulesLink}.` : `Once that is done, turn it on under ${modulesLink}.`;
      return item('circle-pause', `${name}: not on yet`, `${escapeHtml(sentence(x.why))} ${then}`);
    }
    if (x.why === 'not in the plan') {
      const bundled = bundledModules.find((b) => b.id === x.id);
      // The plan may have been widened since: then it was left out when it was made, and can be installed now.
      if (bundled && !bundled.notInPlan) return item('circle-plus', `${name}: can be installed now`, `Your plan includes it now: install it under ${modulesLink}.`);
      return item('lock', `${name}: not in your plan`, `Ask the ${escapeHtml(word('host'))} for a plan that includes it.`);
    }
    return item('circle-minus', `${name}: left out`, escapeHtml(sentence(x.why)));
  }).filter(Boolean);
  const box = $('template-skipped');
  box.hidden = !items.length;
  box.innerHTML = items.length ? `<p class="sdk-card-sub">Left out:</p><ul>${items.join('')}</ul>` : '';
}

// --- the pages of one template: Environment Basics and Experience Labels ---------------------------------------------------
// The template shown is the address's (#template/<id>/basics), else the environment's own. A template that is not the owner's
// own is shown read-only, with Copy to change it.
const currentTplId = () => tplId || (madeFrom && madeFrom.id) || '';
async function templateRecord(id) {
  if (!tplFull.has(id)) {
    const answer = await api('GET', `/api/environment/templates/${encodeURIComponent(id)}`);
    tplFull.set(id, answer.template);
    tplCantOpen.set(id, answer.cantOpen && typeof answer.cantOpen === 'object' ? answer.cantOpen : {});
  }
  return tplFull.get(id);
}
const tplPages = {
  basics: { panel: () => $('tpl-basics-card'), box: () => $('tpl-basics-box') },
  labels: { panel: () => $('words-panel'), box: () => $('tpl-labels-box') },
  workspace: { panel: () => $('tpl-workspace-card'), box: () => $('tpl-workspace-box') },
  phases: { panel: () => $('tpl-phases-card'), box: () => $('tpl-phases-box') },
  reactions: { panel: () => $('tpl-reactions-card'), box: () => $('tpl-reactions-box') },
  modules: { panel: () => $('tpl-modules-card'), box: () => $('tpl-modules-box') },
};
function renderTplPart() {
  if (!tplReady) return;
  if (tplPages[tplPart]) drawTplPage(tplPart);
  else if (tplPart === 'list') renderTplList();
}
let tplDrawing = 0;
async function drawTplPage(kind) {
  const { panel, box } = { panel: tplPages[kind].panel(), box: tplPages[kind].box() };
  const id = currentTplId();
  const mine = ++tplDrawing;
  let t;
  try {
    t = await templateRecord(id);
  } catch (err) {
    box.textContent = err.message;
    return;
  }
  if (mine !== tplDrawing || tplPart !== kind) return; // another page or template was asked for meanwhile
  const editable = t.editable === true;
  const forEnvironment = Boolean(madeFrom && madeFrom.id === t.id);
  const head = panel.querySelector('[data-tpl-head]');
  head.innerHTML = `<label class="tpl-pick"><span class="field-label">Template</span><select data-tpl-pick>${tplList.map((c) => `<option value="${escapeHtml(c.id)}"${c.id === t.id ? ' selected' : ''}>${escapeHtml(c.name || c.id)}</option>`).join('')}</select></label>`
    + `<span class="sdk-status" data-tone="${editable ? 'ok' : 'neutral'}">${editable ? 'Yours: you can change it' : 'Shipped: read only'}</span>`
    + (editable ? '' : `<button class="btn btn-small" type="button" data-tpl-copy>Copy to change it</button>`);
  if (kind === 'basics') {
    box.innerHTML = basicsHtml(t, { editable, icons: getIcons() });
    mountHomeIcons(box, getIcons());
    drawOwnIcon(forEnvironment);
  } else if (kind === 'workspace') {
    await loadCatalog();
    if (mine !== tplDrawing || tplPart !== kind) return;
    box.innerHTML = workspaceHtml(t, { editable, catalog: templateCatalog(), word });
    drawTplLayout(box, t, editable);
  } else if (kind === 'phases') {
    box.innerHTML = phasesHtml(t, { editable, word });
    if (editable) mountPhases(box.querySelector('[data-tp-phases]'), t, { word, icons: getIcons, openMenu: openHostMenu });
  } else if (kind === 'reactions') {
    let settings = null;
    try { settings = (await api('GET', '/api/settings')).settings; } catch { /* the page reads without the environment's set */ }
    if (mine !== tplDrawing || tplPart !== kind) return;
    box.innerHTML = additionsHtml(t, { editable, set: settings ? { reactions: settings.ownReactions || [], icons: settings.ownIcons || [] } : null, whose: `the ${word('environment')}` });
    markAllDups(box);
  } else if (kind === 'modules') {
    await loadCatalog();
    if (mine !== tplDrawing || tplPart !== kind) return;
    box.innerHTML = modulesHtml(t, { editable, catalog: templateCatalog(true), word });
    upgradeLists(box);
    $('module-names-section').hidden = !forEnvironment;
  } else {
    await loadCatalog();
    if (mine !== tplDrawing || tplPart !== kind) return;
    box.innerHTML = labelsHtml(t, { editable, environmentParts: forEnvironment, extra: moduleLabelsHtml(t, { editable, catalog: templateCatalog(true), word }) })
      + (forEnvironment ? '' : `<p class="sdk-hint">Home's name comes from the ${escapeHtml(templateName(tplList.find((c) => c.id === madeFrom?.id) || madeFrom))} template.</p>`);
    drawOwnWords(forEnvironment);
  }
  panel.querySelector('[data-tpl-save]').hidden = !editable;
  say(panel.querySelector('[data-tpl-status]'), '');
}
// The Default Workspace's shared workspaces (plan-layout-picker.md, step 5; plan-shared-workspaces.md, step 6): the cards, each
// its name and the layout picker, in the place workspaceHtml drew, read only on a template that is not the owner's own (with
// its notices). The areas offer the template's modules with a place on the canvas: an installed module's manifest says so
// (surfaces.canvas); one not installed or not on here is in the route's `cantOpen` as off exactly when it has one. The notice
// is this environment's Roles grid (`cantOpen`). A card added, removed or renamed moves the tab list's rows with it
// (tab-list.js syncSharedRows). The page's Save sends what the cards hold (readWorkspace reads them from the place).
function drawTplLayout(box, t, editable) {
  const holder = box.querySelector('[data-tw-shared]');
  if (!holder) return;
  const cantOpen = tplCantOpen.get(t.id) || {};
  const own = (id) => (t.modules && typeof t.modules === 'object' && t.modules[id] && typeof t.modules[id] === 'object' ? t.modules[id] : {});
  const installed = (id) => installedModules.find((m) => m.id === id);
  const bundled = (id) => bundledModules.find((b) => b.id === id);
  const isCanvas = (id) => Boolean(installed(id)?.surfaces?.canvas) || Object.hasOwn(cantOpen, id);
  const nameOf = (id) => own(id).name || installed(id)?.name || bundled(id)?.name || id;
  const iconOf = (id) => own(id).icon || installed(id)?.icon || bundled(id)?.icon || 'puzzle-piece';
  const ids = Object.keys(t.modules || {});
  let shared = [];
  try { shared = JSON.parse(holder.dataset.twShared || '[]'); } catch { shared = []; }
  const tabs = box.querySelector('[data-tw-tabs]');
  mountTemplateWorkspaces(holder, {
    shared,
    layout: () => ({ modules: templateLayoutModules(ids, { isCanvas, nameOf, iconOf }), cantOpen, offIn: 'environment' }),
    readOnly: !editable,
    word,
    nameOf,
    onCards: (entries) => { if (tabs) syncSharedRows(tabs, entries); },
  });
}
// The modules a template can offer (the installed ones that are on, and the built-in ones), each { id, name, icon, settings, labels,
// starter } as the catalog gives it (GET /api/modules), for the Default Workspace and Modules pages. `full` keeps the settings and
// words; the workspace page needs only names.
async function loadCatalog() {
  if (!modulesLoaded) await loadModules().catch(() => {});
}
function templateCatalog(full = false) {
  const own = (m) => ({ id: m.id, name: m.name, icon: m.icon || 'puzzle-piece', ...(m.workspace || m.surfaces?.workspace ? { workspace: m.workspace || m.surfaces.workspace } : {}), ...(full ? { settings: m.settings || [], labels: m.labels || {}, starter: m.starter === true } : {}) });
  const ids = new Set();
  const out = [];
  for (const m of [...builtinModules.filter((b) => b.id === 'chat' || b.id === 'conference'), ...installedModules.filter((m) => m.enabled)]) {
    if (ids.has(m.id)) continue;
    ids.add(m.id);
    out.push(own(m));
  }
  return out;
}
// What an owner set over the template before templates had pages of their own: said, with a way back to the template's.
function drawOwnWords(forEnvironment) {
  const box = $('tpl-own-words');
  const keys = Object.keys(ownWords || {});
  box.hidden = !forEnvironment || !keys.length;
  if (box.hidden) return;
  box.innerHTML = `<p class="sdk-card-sub">You set your own ${keys.map((k) => escapeHtml(word(k))).join(' and ')} word before: ${keys.map((k) => `${escapeHtml(ownWords[k].one)} / ${escapeHtml(ownWords[k].many)}`).join(', ')}. It reads instead of the template's.</p><button class="btn btn-small" type="button" data-own-words-reset>Use the template's</button>`;
}
function drawOwnIcon(forEnvironment) {
  const box = $('tpl-own-icon');
  box.hidden = !forEnvironment || !ownHomeIcon;
  if (box.hidden) return;
  box.innerHTML = `<p class="sdk-card-sub"><i class="fa-solid fa-${escapeHtml(ownHomeIcon)} fa-fw" aria-hidden="true"></i> Your own home icon, set before, shows instead of the template's.</p><button class="btn btn-small" type="button" data-own-icon-reset>Use the template's</button>`;
}
for (const id of ['tpl-basics-card', 'words-panel', 'tpl-workspace-card', 'tpl-phases-card', 'tpl-reactions-card', 'tpl-modules-card']) {
  const panel = $(id);
  wireFields(panel);
  wirePages(panel);
  panel.addEventListener('change', (e) => {
    const pick = e.target.closest('[data-tpl-pick]');
    if (pick) location.hash = `template/${pick.value}/${tplPart}`;
  });
  panel.addEventListener('click', async (e) => {
    if (e.target.closest('[data-tpl-copy]')) { startCopy(currentTplId()); return; }
    const status = panel.querySelector('[data-tpl-status]');
    if (e.target.closest('[data-own-words-reset]')) {
      try { const a = await api('PATCH', '/api/settings', { words: Object.fromEntries(Object.keys(ownWords).map((k) => [k, null])) }); await wordsChanged(a.settings); drawOwnWords(true); say(status, 'Back to the template\'s words'); } catch (err) { say(status, err.message, true); }
      return;
    }
    if (e.target.closest('[data-own-icon-reset]')) {
      try { const a = await api('PATCH', '/api/settings', { homeIcon: null }); await wordsChanged(a.settings); drawOwnIcon(true); say(status, 'Back to the template\'s icon'); } catch (err) { say(status, err.message, true); }
      return;
    }
    const save = e.target.closest('[data-tpl-save-button]');
    if (!save) return;
    const box = panel.querySelector('[id$="-box"]');
    const id = currentTplId();
    const fields = panel === $('words-panel') ? { ...readLabels(box), ...readModuleLabels(box, tplFull.get(id) || {}) }
      : panel === $('tpl-workspace-card') ? readWorkspace(box)
      : panel === $('tpl-phases-card') ? readPhases(box.querySelector('[data-tp-phases]'))
      : panel === $('tpl-reactions-card') ? readAdditions(box)
      : panel === $('tpl-modules-card') ? readModules(box, tplFull.get(id) || {})
      : readBasics(box);
    save.disabled = true;
    say(status, 'Saving...');
    try {
      const { template } = await api('PATCH', `/api/environment/templates/${encodeURIComponent(id)}`, fields);
      tplFull.set(id, template);
      await wordsChanged(); // this environment's words and icon follow its template at once
      await loadTemplate();
      say(status, `Saved, version ${template.version}`);
    } catch (err) {
      say(status, err.message, true);
    } finally {
      save.disabled = false;
    }
  });
}

// --- the list of templates ----------------------------------------------------------------------------------------------------
function renderTplList() {
  const ul = $('tpl-list');
  ul.innerHTML = tplList.map((t) => {
    const id = escapeHtml(t.id);
    const used = [t.environment ? `Used by this ${escapeHtml(word('environment'))}` : '', t.spaces ? `${t.spaces} ${escapeHtml(word('space', { many: t.spaces !== 1 }))}` : ''].filter(Boolean).join(', ');
    const own = t.source === 'own';
    return `<li class="sdk-row list-row tpl-row" data-tpl="${id}"><div class="tpl-row-text"><strong>${escapeHtml(t.name || t.id)}</strong> <span class="sdk-status" data-tone="neutral">${escapeHtml(kindOf(t))}</span> <span class="sdk-card-sub">Version ${escapeHtml(String(t.version || 1))}${used ? `. ${used}` : ''}</span>`
      + `<div class="sdk-card-sub">${escapeHtml(t.description || '')}${t.copiedFrom ? ` Copied from ${escapeHtml(templateName(tplList.find((x) => x.id === t.copiedFrom.id) || t.copiedFrom))}.` : ''}</div></div>`
      + `<div class="tpl-row-actions"><a class="btn btn-small" href="#template/${id}/basics">${own ? 'Edit' : 'Open'}</a>`
      + `<button class="btn btn-small" type="button" data-tpl-action="copy">Copy</button>`
      + `<a class="btn btn-small" href="/api/templates/${encodeURIComponent(t.id)}/export" download>Export</a>`
      + (own ? `<button class="btn btn-small btn-danger" type="button" data-tpl-action="delete">Delete</button>` : '')
      + `</div></li>`;
  }).join('');
}
$('tpl-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tpl-action]');
  if (!b) return;
  const id = b.closest('[data-tpl]').dataset.tpl;
  if (b.dataset.tplAction === 'copy') startCopy(id);
  else deleteTpl(id);
});
// Copy: a name and an id for the new template (the id follows the name until it is typed over).
let copyFrom = '';
let idTyped = false;
const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^[^a-z]+/, '').replace(/-+$/, '').slice(0, 32);
function startCopy(fromId) {
  const from = tplList.find((c) => c.id === fromId);
  if (!from) return;
  copyFrom = fromId;
  idTyped = false;
  const wasList = tplPart === 'list';
  if (!wasList) location.hash = 'template/list';
  const form = $('tpl-copy-form');
  form.hidden = false;
  $('tpl-copy-title').textContent = `Copy ${from.name || from.id}`;
  $('tpl-copy-name').value = `${from.name || from.id} copy`.slice(0, 40);
  $('tpl-copy-id').value = slug($('tpl-copy-name').value);
  say($('tpl-copy-status'), '');
  requestAnimationFrame(() => { form.scrollIntoView({ block: 'nearest' }); $('tpl-copy-name').focus(); $('tpl-copy-name').select(); });
}
$('tpl-copy-name').addEventListener('input', () => { if (!idTyped) $('tpl-copy-id').value = slug($('tpl-copy-name').value); });
$('tpl-copy-id').addEventListener('input', () => { idTyped = true; });
$('tpl-copy-cancel').addEventListener('click', () => { $('tpl-copy-form').hidden = true; });
$('tpl-copy-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const go = $('tpl-copy-go');
  go.disabled = true;
  try {
    const { template } = await api('POST', '/api/environment/templates', { from: copyFrom, id: $('tpl-copy-id').value.trim(), name: $('tpl-copy-name').value.trim() });
    $('tpl-copy-form').hidden = true;
    await loadTemplate();
    tplFull.set(template.id, template);
    location.hash = `template/${template.id}/basics`;
  } catch (err) {
    say($('tpl-copy-status'), err.message, true);
  } finally {
    go.disabled = false;
  }
});
// Delete: asked first. A template that is in use is refused by the server (409), with a sentence naming where it is used.
async function deleteTpl(id) {
  const t = tplList.find((c) => c.id === id);
  if (!t) return;
  if (!await confirmDialog({ title: `Delete the ${templateName(t)} template?`, message: 'This can\'t be undone.', action: 'Delete', kind: 'destructive' })) return;
  try {
    await api('DELETE', `/api/environment/templates/${encodeURIComponent(id)}`);
    if (tplId === id) tplId = '';
    await wordsChanged();
    await loadTemplate();
    say($('template-files-status'), `Deleted ${templateName(t)}.`);
  } catch (err) {
    say($('template-files-status'), err.message, true);
  }
}
$('template-import').addEventListener('click', () => $('template-import-file').click());
$('template-import-file').addEventListener('change', async () => {
  const input = $('template-import-file');
  const file = input.files[0];
  input.value = ''; // the same file can be picked again
  if (!file) return;
  const status = $('template-files-status');
  if (file.size > 1024 * 1024) return say(status, `That isn't a ${[productName(), 'template'].filter(Boolean).join(' ')} file.`, true);
  const text = await fileText(file);
  let id = '';
  for (;;) {
    try {
      const { template } = await api('POST', `/api/templates/import${id ? `?id=${encodeURIComponent(id)}` : ''}`, new Blob([text], { type: 'text/plain' }));
      await loadTemplate();
      return say(status, `Imported ${template.name}. It is one of yours now.`);
    } catch (err) {
      // A clash: the same file under another id, if the owner gives one.
      if (/^There is already a template called /.test(err.message)) {
        const next = await promptDialog({ title: 'Give this one another id', label: 'Lowercase letters, digits and dashes', value: id || '', action: 'Import', error: err.message }).catch(() => null);
        if (next && next.trim()) { id = next.trim().toLowerCase(); continue; }
        return say(status, 'Not imported.');
      }
      return say(status, err.message, true);
    }
  }
});

// The plan and its use (GET /api/environment): each cap as a bar, the past-due banner with its date, the way to a bigger
// plan (the product page's plans), a copy of the environment, and a request to delete it.
let envInfo = null;
// Whether the product site has a page of plans for Upgrade to open. It has none today (the start page lists no plans), so
// Upgrade is not drawn. Set this to true when a Plans list is added and the link comes back, pointing at #plans.
const plansPage = false;
const gb = (bytes) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(bytes < 1e10 ? 1 : 0)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`);
async function loadEnvironment() {
  const card = $('env-panel');
  if (!environment.hosted) { card.hidden = true; return; }
  try {
    envInfo = await api('GET', '/api/environment');
    // The product page's address (Upgrade goes to its plans): the public product facts carry the base domain.
    if (plansPage && (!envInfo.baseDomain || !envInfo.productDomain)) {
      const facts = await api('GET', '/api/product').catch(() => ({}));
      if (!envInfo.baseDomain) envInfo.baseDomain = facts.baseDomain || '';
      envInfo.productDomain = facts.productDomain || envInfo.productDomain || '';
    }
  } catch (err) {
    card.hidden = true;
    return;
  }
  card.hidden = false;
  renderEnvironment();
}
function renderEnvironment() {
  const e = envInfo;
  const plan = e.plan || {};
  const use = e.usage || {};
  $('env-plan-pill').textContent = plan.name ? `${plan.name} plan` : 'no plan';
  $('env-hint').textContent = `${e.name || environment.name}, at ${environment.slug}: what the plan allows, and what is used.`;
  const rows = [
    [word('member', { many: true, cap: true }), use.members ?? 0, plan.members, (n) => `${n}`],
    ['Storage', use.storageBytes ?? 0, plan.storageBytes, gb],
    ['AI calls this month', use.aiCallsThisMonth ?? 0, plan.aiCallsPerMonth, (n) => `${n}`],
    ['Calls at once', use.callsNow ?? 0, plan.calls, (n) => `${n}`],
    [word('module', { many: true, cap: true }), Array.isArray(plan.modules) ? plan.modules.length : null, null, (n) => (n === null ? `every ${word('module')}` : `${n} allowed`), 'modules'],
  ];
  $('env-caps').innerHTML = rows.map(([label, used, cap, fmt, kind]) => {
    const pct = cap ? Math.min(100, Math.round((used / cap) * 100)) : 0;
    const text = kind === 'modules' ? fmt(used) : cap ? `${fmt(used)} of ${fmt(cap)}` : `${fmt(used)}, no cap`;
    return `<dt>${escapeHtml(label)}</dt><dd><span class="env-cap-text">${escapeHtml(text)}</span>${cap ? `<span class="sdk-progress env-cap-bar${pct >= 90 ? ' warn' : ''}" role="progressbar" aria-label="${escapeHtml(label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-valuetext="${pct} percent${pct >= 90 ? ', almost full' : ''}"><span class="sdk-progress-fill" style="--pct:${pct}%"></span></span>` : ''}</dd>`;
  }).join('');
  const banner = $('env-banner');
  if (e.status === 'pastDue') {
    const until = e.graceEndsAt ? new Date(e.graceEndsAt).toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' }) : 'soon';
    $('env-banner-text').textContent = `Payment for this ${word('environment')} is overdue. It goes to the free plan on ${until}; nothing is deleted.`;
    banner.hidden = false;
  } else banner.hidden = true;
  const up = $('env-upgrade');
  if (plansPage && e.baseDomain) { up.href = `${location.protocol}//${e.productDomain || e.baseDomain}${location.port ? ':' + location.port : ''}/#plans`; up.hidden = false; } else up.hidden = true;
  const requested = Boolean(e.deleteRequestedAt);
  $('env-delete').hidden = requested;
  $('env-delete-cancel').hidden = !requested;
  if (requested) say($('env-status'), `Deletion asked for on ${new Date(e.deleteRequestedAt).toLocaleDateString()}; the host carries it out.`);
}
$('env-export').addEventListener('click', async () => {
  const b = $('env-export');
  b.disabled = true;
  say($('env-status'), 'packing...');
  try {
    const res = await fetch('/api/environment/export');
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `could not export (${res.status})`);
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${environment.slug || 'environment'}-${new Date().toISOString().slice(0, 10)}.zip`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    say($('env-status'), 'downloaded');
  } catch (err) { say($('env-status'), err.message, true); }
  b.disabled = false;
});
$('env-delete').addEventListener('click', () => { $('env-delete-form').hidden = false; $('env-delete-reason').focus(); });
$('env-delete-back').addEventListener('click', () => { $('env-delete-form').hidden = true; });
$('env-delete-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  try {
    await api('POST', '/api/environment/delete-request', { reason: $('env-delete-reason').value.trim() });
    $('env-delete-form').hidden = true;
    await loadEnvironment();
  } catch (err) { say($('env-status'), err.message, true); }
});
$('env-delete-cancel').addEventListener('click', async () => {
  try {
    await api('DELETE', '/api/environment/delete-request');
    say($('env-status'), 'request withdrawn');
    await loadEnvironment();
  } catch (err) { say($('env-status'), err.message, true); }
});

// The flight schedule (plan-flight-lookup.md, step 5), on the Modules tab of a single install only.
const flightSchedule = wireFlightSchedule('/api/flight-schedule');
// What this server connects to (#2293), the host console's own list: shown here only where there is no console.
const connections = mountConnections($('connections-list'), '/api/connections');
let weatherTerms = null; // the Weather terms section, wired once the environment says whether it is hosted

async function init() {
  renderTopbar();
  renderPageBar({ name: 'Manage' }); // the page's heading under the top bar; its sections are the settings place's list
  // Beside it, the Template section's pages, while that section is shown.
  rowTabs({ strip: $('tpl-subtabs'), label: 'Template', visible: () => current === 'template' });
  requestAnimationFrame(() => scrollToChosen($('tpl-subtabs'))); // a link to a page: its tab in view in the row
  await loadBranding();
  wireOverlayBack();
  try {
    const info = await api('GET', '/api/me');
    me = info.user;
    if (!hasOwnerRights(me)) {
      location.href = '/';
      return;
    }
    streamKey = info.streamKey;
    environment = { ...environment, ...(info.environment || {}) };
    applyHosted();
    place.setShown('email', !me.demo); // a demo account sets up no mail
    if (info.mfaBypass) mfaBypassBanner();
    $('set-mfa-row').hidden = info.mfaOffered === false;
    const { settings } = await api('GET', '/api/settings');
    $('set-environment-name').value = settings.environmentName;
    $('set-language').value = settings.language || 'en';
    $('set-clock').value = settings.clock === '24' ? '24' : '12';
    fillCurrencies(settings.currency || 'USD');
    useOwnerSettings(settings);
    setWords(settings.words);
    paintPlaceWords(settings.environmentName);
    paintYou();
    renderTemplateNote();
    await loadThemes();
    await loadRoles();
    await loadModules();
    $('set-max-quality').value = String(settings.maxQuality || 720);
    $('set-picture-scale').value = String(settings.pictureScale || 100);
    $('set-allow-screen-share').checked = settings.allowScreenShare !== false;
    $('set-allow-asides').checked = settings.allowAsides !== false;
    $('set-allow-private').checked = settings.allowPrivate !== false;
    $('set-show-everyone').checked = settings.showEveryone !== false;
    $('set-allow-reactions').checked = settings.allowReactions !== false;
    $('set-login-text').value = settings.loginText;
    $('set-mfa-required').checked = Boolean(settings.mfaRequired);
    $('set-allow-registration').checked = Boolean(settings.allowRegistration);
    paintGuestDoor(settings);
    hour12 = settings.clock !== '24';
    paintAgents(settings);
    renderReactionRows(settings.ownReactions);
    renderIconRows(settings.ownIcons);
    renderSiteImages(settings);
    renderGuestImages(settings);
    renderDefaultImages(settings);
    showStreamKey();
    await loadUsers();
    showAgent(); // an address that names an agent, now the users are in
    logReady = true;
    if (current === 'log') showLog(); // an address that opened Log, now the words and the people are in
    await loadEnvironment();
    tplReady = true;
    await loadTemplate();
    place.setShown('connections', !environment.hosted);
    if (!environment.hosted) await flightSchedule.load(); // a hosted server's is the host console's: no section here
    weatherTerms = wireServiceTerms('/api/weather/terms', environment.hosted ? 'hosted' : 'single'); // an owner sees the status; only a single install's administrator accepts
    await weatherTerms.load();
    if (firstHash && location.hash === openedAs) openAddress(firstHash); // a section shown or drawn just now (AI, a module's place)
    setInterval(refreshLive, 5000);
  } catch (err) {
    location.href = '/login?next=/admin';
  }
}
init();

// The sample links in the theme preview do nothing (no inline handler: the page's CSP blocks them).
document.getElementById('theme-preview')?.addEventListener('click', (e) => { if (e.target.closest('a[href="#"]')) e.preventDefault(); });
