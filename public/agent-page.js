// An agent's page (plan-agent-access.md, step 2; plan-agent-owners.md, step 5): its name and owner, its connection
// with Reconnect (agent-add.js), the spaces it works in, Turn off and Delete, and What it did, the log the server keeps. One piece with
// its own markup (PAGE_HTML), drawn into the empty #agent-page of the page that mounts it: Manage > Agents for owners and the admin, Profile > Connections for a person's
// own. That page hands it the agent and what it needs to talk to the server and to say things.
//
// Text only, everywhere: every value from the API or the log (a name, an address, a route, an action, a message) goes in through
// textContent, never as markup (tools/check-agent-pages.mjs drives a script-looking name and address through it).
import { confirmDialog } from '/confirm.js';
import { createReview, UNDO_HINT } from '/agent-review.js';
import { agentName, showsAsText } from '/agent-name.js';
import { applyWords } from '/brand.js';
import { heldSentence } from '/agents-on.js';
import { make, dayText, lifetimeText, createWorks, reconnectDialog, copyBlock, mcpAddress } from '/agent-add.js';
import { size as sizeText } from '/file-viewer-views.js';

const MAX_NAME = 40;
const POLL_MS = 10000; // how often the Connection panel asks while it is on screen

// A time as the page shows it: "Nov 16, 3:40 PM", the year only when it is not this one.
export function whenText(iso, hour12 = true) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const year = d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' };
  return d.toLocaleString([], { month: 'short', day: 'numeric', ...year, hour: 'numeric', minute: '2-digit', hour12 });
}
// Where a token or a sign-in connection stands: 'ended', 'soon' (it ends within WARN_DAYS) or '' (fine, never ends, or none).
// The server tells the owners on the same rule (server/module-notices.js, planTokenEnds).
export const WARN_DAYS = 7;
export const endPoint = (expiresAt, now = Date.now()) => {
  if (expiresAt === null || expiresAt === undefined) return '';
  const end = Date.parse(expiresAt);
  if (Number.isNaN(end)) return '';
  if (end <= now) return 'ended';
  return end - now <= WARN_DAYS * 86400000 ? 'soon' : '';
};
const daysLeft = (expiresAt, now) => { const n = Math.max(1, Math.ceil((Date.parse(expiresAt) - now) / 86400000)); return n === 1 ? '1 day' : `${n} days`; };
// The warning before the way in runs out (7 days): '' when there is none, or once it has ended (the panel then says it can't get in).
export const endingText = (expiresAt, now = Date.now()) => (endPoint(expiresAt, now) === 'soon' ? `Ends in ${daysLeft(expiresAt, now)} (${dayText(expiresAt)}). Reconnect before then.` : '');
// How an agent stands, in a word, wherever it is listed and on its page: 'Active' (it has been used at least once and can get in),
// 'Not used yet', 'Off' or 'Disconnected' (its token or sign-in ended, or it has none). `a` is its account as GET /api/users gives it.
export function agentState(a, now = Date.now()) {
  if (a.off === true) return { text: 'Off', tone: 'warn' };
  if (!a.wayIn || endPoint(a.wayIn.expiresAt, now) === 'ended') return { text: 'Disconnected', tone: 'danger' };
  return a.used === true ? { text: 'Active', tone: 'ok' } : { text: 'Not used yet', tone: '' };
}
// An agent in a list (Manage > Agents, Profile > Connections): its name, a line about it and how it stands, opening its page. The line
// ends with when its token or sign-in runs out, while that is near.
export function agentRow(a, { href, about, now = Date.now() }) {
  const row = make('a', 'sdk-row');
  row.href = href;
  row.dataset.agentRow = a.key;
  const main = make('span', 'sdk-row-main');
  const soon = a.off !== true && a.wayIn && endPoint(a.wayIn.expiresAt, now) === 'soon' ? `${a.wayIn.kind === 'connection' ? 'Sign-in' : 'Token'} ends in ${daysLeft(a.wayIn.expiresAt, now)}` : '';
  main.append(make('span', 'sdk-row-title', agentName(a)), make('span', 'sdk-row-sub', [...about, soon].filter(Boolean).join(' \u00b7 ')));
  const state = agentState(a, now);
  const chip = make('span', 'sdk-status', state.text);
  if (state.tone) chip.dataset.tone = state.tone;
  row.append(main, chip);
  return row;
}
// Where an agent works, in a line, from the spaces the page has: their names, or that it is in none.
export function worksText(a, spaces, word) {
  if (a.kind === 'setup') return `Sets up ${word('space', { many: true })}`;
  const at = spaces.filter((r) => Array.isArray(r.members) && r.members.includes(a.key));
  if (!at.length) return `Not in any ${word('space')} yet`;
  return at.every((r) => r.agentsOff === true) ? "Can't work anywhere now" : `Works in ${at.map((r) => r.name).join(', ')}`;
}

// What each of the gate's routes reads like in the log (the route is the gate's pattern, as the server writes it). `w` is the
// page's word(): a module, an object and a space read as this environment's own words.
const READS = {
  '/api/agent/me': () => 'Looked at its own limits',
  // Its own Today (plan-today.md, phase 5; MCP read_today): read only, it marks nothing seen.
  '/api/agent/today': () => 'Read its Today',
  '/api/modules/:id/context': (w) => `Read what ${w('module', { a: true })} is for`,
  '/api/modules/:id/data': (_w, name) => (name ? `Read ${name} data` : 'Read data'),
  '/api/modules/:id/data/:key': (_w, name) => (name ? `Read ${name} data` : 'Read data'),
  '/api/modules/:id/weather': (_w, name) => (name ? `Read ${name} weather` : 'Read the weather'),
  '/api/spaces/:id/weather': (w) => `Read the ${w('space')}'s weather`,
  '/api/objects/search': (w) => `Searched ${w('object', { many: true })}`,
  '/api/objects/links': (w) => `Read what ${w('object', { a: true })} links to`,
  '/api/objects/kinds': (w) => `Read the kinds of ${w('object')}`,
  '/api/objects/format/schema': (w) => `Read the format of ${w('object', { many: true })}`,
  '/api/objects/resolve': (w) => `Looked up ${w('object', { many: true })}`,
  '/api/spaces/:id/members': (w) => `Read who is in ${w('space', { a: true })}`,
  '/api/spaces/:id/actions': () => 'Listed what it can ask for',
  '/api/spaces/:id/action/:requestId': () => 'Checked on a request',
  '/api/spaces/:id/delete-asks': (w) => `Asked a person to delete ${w('object', { a: true })}`,
  // A file added to the Vault (plan-agent-vault.md, step 1): the log keeps its id and size, never its name.
  '/api/modules/:id/library': (_w, name) => `Added a file to ${name || 'the Vault'}`,
  // Comments (plan-agent-documents-whiteboard.md, contract 7): a reply and a resolve share a route, told apart by method in logLine.
  '/api/spaces/:id/comments': () => 'Read comments',
  '/api/spaces/:id/comments/:thread': () => 'Wrote in a comment thread',
  '/api/spaces/:id/comments/:thread/:comment': () => 'Edited its comment',
  // The space's tags (Thomas, 2026-12-20): GET reads the list, POST makes one (worded in logLine); PATCH renames or recolours, DELETE
  // deletes (worded in logLine).
  '/api/spaces/:id/tags': () => 'Read the tags',
  '/api/spaces/:id/tags/:tag': () => 'Renamed or recoloured a tag',
  '/mcp': () => 'Connected through MCP', // initialize, tools/list, ping and a client's GET that answers 405
  // The set-up agent's (plan-admin-agent.md). Making and changing a space are worded by their `change` in logLine.
  '/api/agent/templates': () => 'Read the templates it may use',
  '/api/agent/icons': () => 'Read the icons it may use',
  '/api/agent/spaces': (w) => `Made ${w('space', { a: true })}`,
  '/api/agent/spaces/:id': (w) => `Changed ${w('space', { a: true })}`,
  '/api/agent/people': (w) => `Read the ${w('member', { many: true })} it may ask about`,
  '/api/agent/spaces/:id/asks': () => 'Asked about a person',
  '/api/agent/asks/:id': () => 'Checked on an ask',
};
// What a set-up agent's change to a space it made reads like (the log's `change`, never a name or a description).
const CHANGE_WORDS = { renamed: 'Renamed', described: 'Changed the description of', icon: 'Changed the icon of' };
// What a set-up agent's ask about a person reads like (the log's `change`, never the person's name).
const ASK_WORDS = { 'ask:add': () => 'Asked to add a person to', 'ask:remove': () => 'Asked to take a person off', 'ask:moderator': (w) => `Asked to change ${w('moderator', { a: true })} of` };
// Chat lines depend on the method (GET reads, POST posts), so they are told apart in logLine, not in READS.
const CHAT_ROUTE = '/api/spaces/:id/chat';
// A file added to the Vault: a 201 reads from READS ("Added a file to Vault"), any refusal is "Refused file".
const LIBRARY_ROUTE = '/api/modules/:id/library';
// A comment thread's route: POST replies, PATCH resolves or reopens.
const THREAD_ROUTE = '/api/spaces/:id/comments/:thread';
// The tags' routes: the list (GET reads, POST makes) and one tag (PATCH renames or recolours, DELETE deletes).
const TAGS_ROUTE = '/api/spaces/:id/tags';
const TAG_ROUTE = '/api/spaces/:id/tags/:tag';
// The methods the gate lets through on each route; any other method on it was refused. A read route is GET (HEAD too); the
// action and objects/resolve routes are POST; Chat is GET or POST.
const ROUTE_METHODS = { '/api/objects/resolve': ['POST'], '/api/spaces/:id/action': ['POST'], '/api/spaces/:id/delete-asks': ['POST'], '/api/modules/:id/library': ['POST'], [CHAT_ROUTE]: ['GET', 'POST'], '/mcp': ['GET', 'POST'], '/api/agent/spaces': ['POST'], '/api/agent/spaces/:id': ['PATCH'], '/api/agent/spaces/:id/asks': ['POST'], '/api/spaces/:id/comments/:thread': ['POST', 'PATCH'], '/api/spaces/:id/comments/:thread/:comment': ['PATCH'], '/api/spaces/:id/tags': ['GET', 'POST'], '/api/spaces/:id/tags/:tag': ['PATCH', 'DELETE'] };
const methodFits = (route, method) => (ROUTE_METHODS[route] || ['GET', 'HEAD']).includes(String(method || '').toUpperCase());
const known = (route) => typeof route === 'string' && Object.hasOwn(READS, route);
// "addMilestone" -> "add milestone"; the module's id before the colon is left out.
const actionWords = (action) => {
  const name = String(action || '').split(':').pop();
  return name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().trim() || 'something';
};

// A module's name for a log line: the environment's own name for it (`lookup(id)`, from the Modules list the page already
// has: its display name, else its own), and only when that is unknown the id title-cased ("my-notes" -> "My Notes"). Only a
// safe id (as the server writes it) counts; anything else is no module (''), whatever was sent.
const moduleName = (id, lookup) => {
  if (typeof id !== 'string' || !/^[a-z0-9-]{1,40}$/.test(id)) return '';
  const named = lookup(id);
  return typeof named === 'string' && named ? named : id.split('-').filter(Boolean).map((p) => p[0].toUpperCase() + p.slice(1)).join(' ');
};

// One log line (an entry of GET /api/users/:key/agent-log) as { text, note, detail }: what it did in plain words, whether it is
// a note (a line that counted against nothing), and the rest of it (when, address, how it went). `spaceName(id)` gives a space's name and `moduleName(id)` a module's name here ('' when unknown).
export function logLine(entry, { spaceName = () => '', moduleName: lookup = () => '', hour12 = true, word = (w) => w } = {}) {
  const e = entry && typeof entry === 'object' ? entry : {};
  const status = Number.isInteger(e.status) ? e.status : null;
  const parts = [whenText(e.at, hour12)];
  if (e.address) parts.push(String(e.address));
  if (e.event === 'connected' || e.event === 'ended' || e.event === 'reused') {
    // A sign-in connection's start or end (plan-mcp-oauth.md): the app's name and who did it, never a token.
    const app = typeof e.app === 'string' && e.app ? e.app : 'an app';
    const by = e.by && typeof e.by === 'object' && e.by.name ? String(e.by.name) : '';
    const said = e.event === 'connected' ? `Connected by sign-in: ${app}${by ? `, allowed by ${by}` : ''}`
      : e.event === 'ended' ? `Connection ended${by ? ` by ${by}` : ''}`
        : 'Connection ended: an old key was used again';
    return { text: said, note: false, detail: parts.filter(Boolean).join(' · '), message: '' };
  }
  if (e.kind === null || e.kind === undefined) {
    // A note: the agent went over its limit, or its token was refused.
    const text = status === 429 ? 'Over its limit' : status === 401 ? 'Token refused' : 'Note';
    return { text, note: true, detail: parts.filter(Boolean).join(' · ') };
  }
  const where = e.space ? ` in ${spaceName(e.space) || `${word('space', { a: true })} that is gone`}` : '';
  let text;
  let refused = false;
  if (!methodFits(e.route, e.method)) { refused = true; text = `Refused: ${`${String(e.method || '')} ${String(e.route || '')}`.trim()}`; } // not the method the gate lets through here
  else if (e.route === CHAT_ROUTE && e.method === 'GET') text = `Read Chat${where}`;
  else if (e.route === CHAT_ROUTE && e.method === 'POST' && status === 200) text = `Posted in Chat${where}`;
  else if (e.route === CHAT_ROUTE && e.method === 'POST' && status === 403) text = `Refused post${where}`;
  else if (e.route === LIBRARY_ROUTE && status !== null && status >= 400) text = `Refused file${where}`; // a file the Vault would not take: its kind, its size, the day's count (the status says which)
  else if (typeof e.text === 'string' && e.text) text = `${e.text}${where}${typeof e.outcome === 'string' && e.outcome ? `, ${e.outcome}` : ''}`; // a delete ask: the server's words, then how it went
  else if (e.route === THREAD_ROUTE && e.method === 'POST' && status === 201) text = `Replied to a comment${where}`;
  else if (e.route === THREAD_ROUTE && e.method === 'PATCH' && status === 200) text = `Resolved or reopened a comment thread${where}`;
  else if (e.route === TAGS_ROUTE && e.method === 'POST') text = `Made a tag${where}`;
  else if (e.route === TAG_ROUTE && e.method === 'DELETE') text = `Deleted a tag${where}`;
  else if (e.route === '/api/spaces/:id/action') text = `Ask for ${actionWords(e.action)}${where}`;
  else if (e.route === '/api/agent/spaces' && e.change === 'made' && status === 200) text = e.space ? `Made the ${word('space')} ${spaceName(e.space) || 'that is gone'}` : `Made ${word('space', { a: true })}`;
  else if (e.route === '/api/agent/spaces/:id/asks' && ASK_WORDS[e.change] && status === 202) text = `${ASK_WORDS[e.change](word)} ${e.space && spaceName(e.space) ? `the ${word('space')} ${spaceName(e.space)}` : word('space', { a: true })}`;
  else if (e.route === '/api/agent/spaces/:id' && typeof e.change === 'string' && status === 200) {
    const done = e.change.split(',').map((c) => CHANGE_WORDS[c]).filter(Boolean);
    const named = e.space && spaceName(e.space) ? `the ${word('space')} ${spaceName(e.space)}` : word('space', { a: true });
    text = done.length === 1 ? `${done[0]} ${named}` : `Changed ${named}`;
  }
  else if (known(e.route)) text = `${READS[e.route](word, moduleName(e.module, lookup))}${where}`;
  else { refused = true; text = `Refused: ${`${String(e.method || '')} ${String(e.route || '')}`.trim()}`; } // a route off the gate's list: the server writes its fixed shape
  const mcpGet405 = e.route === '/mcp' && e.method === 'GET' && status === 405; // a client's GET the endpoint answers 405: normal, not a failure
  if (status !== null && status >= 400 && !mcpGet405) parts.push(refused ? String(status) : `didn't work (${status})`);
  const detail = parts.filter(Boolean).join(' · ');
  // The server writes a read's count as a number and a post's id as a string; only the count is shown.
  let message = typeof e.message === 'string' && e.message ? e.message : '';
  if (e.route === CHAT_ROUTE && e.method === 'GET') { const n = e.message; message = Number.isInteger(n) && n >= 0 ? `${n} ${n === 1 ? 'message' : 'messages'}` : ''; }
  else if (e.route === CHAT_ROUTE && e.method === 'POST' && status === 200) message = ''; // the message id means nothing to a person
  return { text, note: false, detail, message };
}

// The log's lines as the page shows them (newest first): a run of /mcp handshake lines (initialize, tools/list, a ping, the client's
// GET) from one address, each within a minute of the one before, is one line with a count, carrying the time of the newest. Tool
// calls have their own routes and are never folded in. Only the display is grouped; the log keeps every entry.
const FOLD_MS = 60000;
// `carry` is the last run of the page before (Show older): a run that goes on over the page's edge is the same run.
export function foldLines(entries, carry = null) {
  const out = carry ? [carry] : [];
  for (const entry of entries) {
    const last = out[out.length - 1];
    const mcp = (e) => e && e.route === '/mcp' && e.kind !== null && e.kind !== undefined;
    if (last && mcp(entry) && mcp(last.last) && (last.last.address || '') === (entry.address || '') && Math.abs(Date.parse(last.last.at) - Date.parse(entry.at)) <= FOLD_MS) { last.count += 1; last.last = entry; continue; }
    out.push({ entry, last: entry, count: 1 });
  }
  return out;
}

// What one change of a set-up agent's reads like on its page (GET /api/users/:key/changes), matching the log: no person's name,
// only the space's. `word` is the page's word(). A space that has since gone has no name.
export function changeText(c, word = (w) => w) {
  const x = c && typeof c === 'object' ? c : {};
  const name = x.space && typeof x.space.name === 'string' && x.space.name ? x.space.name : '';
  if (x.change === 'made') return name ? `Made the ${word('space')} ${name}` : `Made ${word('space', { a: true })}`;
  const fields = Object.keys(x.after || {});
  const named = name ? `the ${word('space')} ${name}` : word('space', { a: true });
  if (fields.length === 1) return `${{ name: 'Renamed', description: 'Changed the description of', icon: 'Changed the icon of' }[fields[0]] || 'Changed'} ${named}`;
  return `Changed ${named}`;
}
// What it has left of a daily limit, in plain words: "Spaces it can still make today: 3 of 5".
const numberText = (n) => n.toLocaleString('en-US');
export const leftText = (label, limit) => (limit && Number.isInteger(limit.perDay) ? `${label}: ${numberText(Math.max(0, limit.perDay - (limit.usedToday || 0)))} of ${numberText(limit.perDay)}` : '');
// The files an ordinary agent may add to the Vault, as the log's first page tells them (the same numbers as `limits.files` in the
// agent's own /api/agent/me: fileBytes a file, perDay files and bytesPerDay bytes a day, what it has used today): what it has left
// today, and the most one file may be. A set-up agent has none, so nothing is drawn.
export function fileLines(files) {
  if (!files || !Number.isInteger(files.perDay) || !Number.isInteger(files.bytesPerDay)) return [];
  const bytesLeft = Math.max(0, files.bytesPerDay - (files.bytesToday || 0));
  return [
    `${leftText('Files left today', files)}${Number.isInteger(files.fileBytes) ? `, up to ${sizeText(files.fileBytes)} each` : ''}`,
    `File size left today: ${sizeText(bytesLeft)} of ${sizeText(files.bytesPerDay)}`,
  ];
}

// The numbers an agent is counted against, as the server works them out (plan-agent-limits.md, "The effective number"): its own
// number if set, else the server's default; then at most the server's ceiling; then a minute at most a day. `own` is the agent's
// stored `limits`, `server` the settings' `agentLimits`. { reads: { perMinute, perDay }, writes: { ... } }.
export function effectiveLimits(own, server) {
  const out = {};
  for (const kind of ['reads', 'writes']) {
    const n = {};
    for (const period of ['perMinute', 'perDay']) n[period] = Math.min(own?.[kind]?.[period] ?? server.default[kind][period], server.most[kind][period]);
    if (n.perMinute > n.perDay) n.perMinute = n.perDay;
    out[kind] = n;
  }
  return out;
}
// The line under the fields. When the server allows no more than its own numbers, an owner can only lower them.
export function limitsHint(server) {
  const kinds = ['reads', 'writes'];
  const periods = ['perMinute', 'perDay'];
  if (kinds.every((k) => periods.every((p) => server.most[k][p] === server.default[k][p]))) return "You can lower these. The person who runs the server can allow more.";
  const pair = (k) => `${numberText(server.most[k].perMinute)} and ${numberText(server.most[k].perDay)}`;
  return `Leave a field empty to use the server's number. The most this server allows: ${pair('reads')} reads, ${pair('writes')} writes.`;
}

// The page's markup, the one copy there is. Static, with no value from anywhere in it; applyWords puts this environment's words in.
//   data-agent-ordinary, data-agent-setup   only for that kind
const PAGE_HTML = `
<div class="panel">
  <p class="manage-back"><a data-agent="back"></a></p>
  <div class="section-head agent-head">
    <h1 data-agent-title></h1>
    <span class="sdk-status" data-agent-state></span>
  </div>
  <p class="sdk-hint" data-agent-owner></p>
  <div class="row">
    <label class="agent-name-field">Name<input type="text" data-agent-name maxlength="40" autocomplete="off" aria-describedby="agent-shows"></label>
    <button class="btn btn-small" type="button" data-agent="rename">Save name</button>
  </div>
  <p class="sdk-hint" id="agent-shows" data-agent-shows></p>
  <p class="status" data-agent-status role="status"></p>
</div>
<div class="panel" data-agent-asks-section>
  <h2>Waiting for you</h2>
  <p class="sdk-hint" data-agent-asks-empty hidden>Nothing is waiting for you.</p>
  <ul class="agent-asks" data-agent-asks aria-label="Waiting for you"></ul>
  <p class="status" data-agent-asks-status role="status"></p>
</div>
<div class="panel" data-agent-connection>
  <h2>Connection</h2>
  <p data-agent-way></p>
  <div data-agent-address></div>
  <p class="status error" data-agent-ended role="status" hidden></p>
  <p class="sdk-hint" data-agent-used></p>
  <p class="sdk-hint" data-agent-life></p>
  <p class="status error" data-agent-ending hidden></p>
  <p class="sdk-hint" data-agent-reconnect-hint></p>
  <div class="row" data-agent-connection-buttons>
    <button class="btn btn-small" type="button" data-agent="reconnect">Reconnect</button>
    <button class="btn btn-danger btn-small" type="button" data-agent="delete-ended" hidden>Delete</button>
  </div>
  <p class="sdk-hint" data-agent-setup data-agent-made-by hidden></p>
</div>
<div class="panel" data-agent-works>
  <h2>Works in</h2>
  <p class="sdk-hint" data-agent-works-hint></p>
  <div data-agent-works-list role="group" aria-label="Works in"></div>
  <p class="status" data-agent-works-status role="status"></p>
</div>
<div class="panel" data-agent-own-limits hidden>
  <h2>Limits</h2>
  <ul class="agent-limits" data-agent-left aria-label="What it has left today"></ul>
  <div class="fields">
    <label>Reads a minute <span class="sdk-optional">(optional)</span><input type="number" min="1" step="1" inputmode="numeric" data-agent-limit="reads.perMinute"><span class="sdk-hint" data-agent-held hidden></span></label>
    <label>Reads a day <span class="sdk-optional">(optional)</span><input type="number" min="1" step="1" inputmode="numeric" data-agent-limit="reads.perDay"><span class="sdk-hint" data-agent-held hidden></span></label>
    <label>Writes a minute <span class="sdk-optional">(optional)</span><input type="number" min="1" step="1" inputmode="numeric" data-agent-limit="writes.perMinute"><span class="sdk-hint" data-agent-held hidden></span></label>
    <label>Writes a day <span class="sdk-optional">(optional)</span><input type="number" min="1" step="1" inputmode="numeric" data-agent-limit="writes.perDay"><span class="sdk-hint" data-agent-held hidden></span></label>
  </div>
  <p class="sdk-hint" data-agent-limits-hint></p>
  <div class="row">
    <button class="btn btn-small" type="button" data-agent="limits-save">Save limits</button>
    <button class="btn btn-small" type="button" data-agent="limits-clear" hidden>Use the server's numbers</button>
  </div>
  <p class="status" data-agent-limits-status role="status"></p>
</div>
<div class="panel" data-agent-ordinary>
  <h2>What it can do</h2>
  <p class="sdk-hint" data-agent-roles-on>What agents may do is set in <a href="#roles" data-agent-roles-link>Roles</a>.</p>
  <p class="sdk-hint" data-agent-roles-off data-fill hidden>{An owner} sets what agents may do.</p>
  <p class="sdk-hint" data-agent-capped></p>
</div>
<div class="panel" data-agent-setup hidden>
  <h2>What it can do</h2>
  <p class="sdk-hint" data-fill>It makes {spaces} and sets their name, text and icon.</p>
  <details class="sdk-more"><summary>More</summary><div class="sdk-more-body"><p data-fill>It reads nothing inside {a space}. Adding or taking off a person, or making someone {a moderator}, waits for your yes. What it may do is set in <a href="#roles" data-agent-roles-link>Roles</a>.</p></div></details>
  <ul class="agent-limits" data-agent-limits aria-label="What it has left today"></ul>
</div>
<div class="panel" data-agent-changes-section>
  <h2>What it changed</h2>
  <p class="sdk-hint" data-agent-changes-hint></p>
  <p class="sdk-hint" data-agent-changes-empty hidden>It has changed nothing yet.</p>
  <ul class="agent-changes" data-agent-changes aria-label="What it changed, newest first"></ul>
  <p class="status" data-agent-changes-status role="status"></p>
</div>
<div class="panel">
  <h2>Turn off or delete</h2>
  <div class="row">
    <button class="btn btn-small" type="button" data-agent="off">Turn off</button>
    <button class="btn btn-danger btn-small" type="button" data-agent="delete">Delete</button>
  </div>
  <p class="sdk-hint" data-agent-off-hint></p>
</div>
<div class="panel">
  <h2>What it did</h2>
  <p class="sdk-hint" data-agent-log-empty hidden>Nothing yet.</p>
  <ul class="agent-log" data-agent-log aria-label="What it did, newest first"></ul>
  <p class="status error" data-agent-log-status role="status"></p>
  <div class="row"><button class="btn btn-small" type="button" data-agent="older" hidden>Show older</button></div>
</div>`;

// Draws and wires #agent-page. `ctx`: { api, say(el, text, error), spaces() (the spaces as the page knows them), hour12(), word,
// me() (the signed-in person's { key, displayName }), owner() (whether they are an owner or the admin), agentsOf(personKey) (that
// person's agents as [{ key, name }], for the "Shows as" line), viewer ('own' on Profile, 'manager' in Manage > Agents), back
// ({ href, label }), rolesHref, onChanged(user) (a name, the switch, a space or the way in changed), onDeleted(key) }.
// Returns { open(user), close() }.
//
// What the page leaves out follows the server's rules (mayManageAgent), which refuse the same things: only an agent's own person
// connects it and ticks its spaces; its limits are an owner's, in Manage; what an owner turned off stays off for its person.
export function mountAgentPage(ctx) {
  const root = document.querySelector('#agent-page');
  root.innerHTML = PAGE_HTML;
  applyWords(root);
  const $ = (sel) => document.querySelector(`#agent-page ${sel}`);
  $('[data-agent="back"]').href = ctx.back.href;
  $('[data-agent="back"]').textContent = `\u2190 ${ctx.back.label}`;
  for (const link of document.querySelectorAll('#agent-page [data-agent-roles-link]')) link.setAttribute('href', ctx.rolesHref);
  let agent = null;
  let oldest = null; // the `at` of the oldest line shown, for the next page
  let token = null; // GET /api/users/:key/token's answer: the pasted token
  let connection = null; // and its sign-in connection (one way in per agent: at most one of the two)
  let address = null; // and the id of its own connector address, /mcp/<id>
  let lastRun = null; // the last run of lines shown (see foldLines)
  let timer = null;
  let changeLimits = null; // the daily limits the changes route carries
  let serverLimits = null; // GET /api/settings' agentLimits: the server's default and the most any agent may be given (null: not known, no panel)
  let usedToday = null; // the log's first page's usedToday: { reads, writes, files? } (files: as /api/agent/me's limits.files)
  const tokenUrl = () => `/api/users/${encodeURIComponent(agent.key)}/token`;
  // Whether the person looking is the agent's own person (a set-up agent is every owner's): only they connect it and tick its spaces.
  const mine = () => (agent.kind === 'setup' ? ctx.owner() : Boolean(agent.onBehalfOf) && agent.onBehalfOf.key === ctx.me().key);
  const personName = () => (agent.onBehalfOf && agent.onBehalfOf.name) || 'its person';
  // Turned off by an owner: its person can't turn it on or delete it (the server's rule).
  const held = () => agent.offByOwner === true && !ctx.owner();
  // The person's own hold (plan-agent-owners.md, decision 22): an owner turned off one of their agents, so they can't
  // connect one until an owner or the admin lets them. ctx.held() is the viewer's own record; only their own page is drawn this way.
  const personHeld = () => mine() && agent.kind !== 'setup' && typeof ctx.held === 'function' && ctx.held() === true;
  const spaceName = (id) => { const s = ctx.spaces().find((r) => r.id === id); return s ? s.name : ''; };
  // Said under the name, at the top; a refusal comes into sight there, since the button it answers may be far down the page.
  const speak = (text, error = false) => {
    ctx.say($('[data-agent-status]'), text, error);
    if (error) $('[data-agent-status]').scrollIntoView({ block: 'nearest' });
  };

  // "Shows as Claude (Thomas's agent)." under the name box, as it is typed.
  const others = () => ctx.agentsOf(agent.onBehalfOf ? agent.onBehalfOf.key : '').filter((a) => a.key !== agent.key).map((a) => a.name);
  function paintShows() {
    const typed = $('[data-agent-name]').value.trim();
    $('[data-agent-shows]').textContent = typed ? showsAsText(typed, { person: agent.kind === 'setup' ? agent.madeBy : agent.onBehalfOf, taken: others(), kind: agent.kind }) : '';
  }

  // Works in (an ordinary agent's): the shared ticks (agent-add.js), as the token window has them.
  const works = createWorks({
    ctx, box: $('[data-agent-works-list]'), status: $('[data-agent-works-status]'), agent: () => agent, mine,
    onUser: (user) => { agent = { ...agent, ...user }; ctx.onChanged(agent); },
  });
  const loadWorks = () => works.load().catch(() => { /* the ticks keep what they said */ });

  function paint() {
    $('[data-agent-title]').textContent = agentName(agent);
    const setup = agent.kind === 'setup';
    for (const part of document.querySelectorAll('#agent-page [data-agent-setup]')) part.hidden = !setup;
    for (const part of document.querySelectorAll('#agent-page [data-agent-ordinary]')) part.hidden = setup;
    const own = mine();
    const whose = setup ? agent.madeBy : agent.onBehalfOf;
    $('[data-agent-owner]').textContent = whose && whose.name ? `${ctx.word('owner', { cap: true })}: ${whose.name}` : '';
    $('[data-agent-owner]').hidden = !(whose && whose.name);
    $('[data-agent-works]').hidden = setup;
    $('[data-agent-works-hint]').textContent = own ? `It sees only the ${ctx.word('space', { many: true })} you tick.` : `Only ${personName()} can add it to ${ctx.word('space', { a: true })}.`;
    $('[data-agent-roles-on]').hidden = !ctx.owner();
    $('[data-agent-roles-off]').hidden = ctx.owner();
    $('[data-agent-capped]').textContent = setup ? '' : own ? "It can't do what you can't." : `It can't do what ${personName()} can't.`;
    const name = $('[data-agent-name]');
    if (document.activeElement !== name) name.value = agent.displayName || '';
    paintShows();
    const off = agent.off === true;
    $('[data-agent="off"]').textContent = off ? 'Turn on' : 'Turn off';
    $('[data-agent="off"]').classList.toggle('btn-primary', off);
    $('[data-agent="off"]').hidden = held();
    $('[data-agent="delete"]').hidden = held();
    $('[data-agent-off-hint]').textContent = held()
      ? `${ctx.word('owner', { a: true, cap: true })} turned this agent off. Only ${ctx.word('owner', { many: true })} and the admin can turn it on again or delete it. You can't connect another until then.`
      : off
      ? 'It is off. It can do nothing until you turn it on.'
      : ctx.viewer === 'manager' && agent.kind !== 'setup' && !mine()
      ? `Turning it off stops it at once, and stops ${personName()} connecting new agents until you let them. You can turn it on again.`
      : 'Turning it off stops it at once. You can turn it on again.';
    paintConnection();
    loadWorks();
  }
  // The state at the top and the Connection panel: how it gets in, when it last did, how long that lasts, and Reconnect. A lost token
  // and an ended way in both lead to Reconnect; there is nothing here to end one with (Turn off and Delete do that).
  function paintConnection() {
    const state = agentState(agent);
    const chip = $('[data-agent-state]');
    chip.textContent = state.text;
    chip.dataset.tone = state.tone;
    const own = mine();
    const wayIn = connection || token;
    const ended = Boolean(wayIn) && endPoint(wayIn.expiresAt) === 'ended';
    const out = !wayIn || ended;
    const put = (sel, text) => { $(sel).textContent = text; $(sel).hidden = !text; };
    put('[data-agent-way]', !wayIn ? 'Not connected.'
      : ended ? `The ${connection ? 'sign-in' : 'token'} ended ${dayText(wayIn.expiresAt)}.`
        : connection ? `Signed in from ${connection.app} on ${dayText(connection.allowedAt)}.` : `Has a token, made ${dayText(token.createdAt)}.`);
    // Its own connector address, redrawn only when it changes (the poll would take the keyboard off Copy).
    const at = $('[data-agent-address]');
    const url = address ? mcpAddress(address) : '';
    if (at.dataset.url !== url) { at.dataset.url = url; at.replaceChildren(...(url ? [copyBlock('Its connector address', url)] : [])); }
    put('[data-agent-ended]', out ? `${agent.displayName || agent.key} can't get in.` : '');
    put('[data-agent-used]', !wayIn || !wayIn.lastUsedAt ? '' : `Last used ${whenText(wayIn.lastUsedAt, ctx.hour12())}${wayIn.lastAddress ? ` from ${wayIn.lastAddress}` : ''}.`);
    put('[data-agent-life]', out ? '' : `${lifetimeText(wayIn.lifetime, wayIn.expiresAt)}${connection ? ` Goes back to ${connection.returnsTo}.` : ''}`);
    put('[data-agent-ending]', wayIn && own ? endingText(wayIn.expiresAt) : '');
    const off = agent.off === true;
    const can = own && !personHeld() && !off;
    put('[data-agent-reconnect-hint]', !own ? `Only ${personName()} can reconnect it.`
      : personHeld() ? heldSentence(ctx.word)
        : off ? 'It is off. Turn it on to reconnect it.'
          : out ? 'Reconnect it, or delete it here and remove it from the app too.'
            : token && !token.lastUsedAt ? 'Lost the token? Reconnect makes a new one.' : '');
    $('[data-agent="reconnect"]').hidden = !can;
    $('[data-agent="reconnect"]').classList.toggle('btn-primary', out);
    $('[data-agent="delete-ended"]').hidden = !can || !out;
    $('[data-agent-connection-buttons]').hidden = !can;
    $('[data-agent-made-by]').textContent = agent.kind === 'setup' ? `Its connection ends when the person who made it changes their password or link, is removed or stops being ${ctx.word('owner', { a: true })}.` : '';
  }

  async function loadToken() {
    try {
      const got = await ctx.api('GET', `/api/users/${encodeURIComponent(agent.key)}/token`);
      token = got.token;
      connection = got.connection || null;
      address = got.address;
      tellWayIn();
    } catch (err) { token = null; connection = null; address = null; speak(err.message, true); }
  }
  // The list's row says how the agent stands (its `wayIn` and `used`): kept in step with what this page just read or did.
  function tellWayIn() {
    if (!agent) return;
    const w = connection || token;
    const wayIn = w ? { kind: connection ? 'connection' : 'token', expiresAt: w.expiresAt } : null;
    const used = agent.used === true || Boolean(w && w.lastUsedAt);
    if (used === (agent.used === true) && JSON.stringify(wayIn) === JSON.stringify(agent.wayIn || null)) return;
    agent = { ...agent, wayIn, used };
    ctx.onChanged(agent);
  }

  // The Connection panel as it stands now: an app that has just signed in, or used its token, shows without a reload. Light: no redraw
  // of the rest of the page.
  async function refreshUse() {
    if (!agent) return;
    const { key } = agent;
    try {
      const got = await ctx.api('GET', tokenUrl());
      if (!agent || agent.key !== key) return;
      token = got.token;
      connection = got.connection || null;
      address = got.address;
      tellWayIn();
      paintConnection();
      loadWorks();
      if (!document.querySelector('dialog[open]')) { loadAsks(); loadChanges(); } // a new ask shows without a reload
    } catch { /* the panel keeps what it said */ }
  }
  const stopPolling = () => { clearInterval(timer); timer = null; document.removeEventListener('visibilitychange', onVisible); };
  const startPolling = () => {
    stopPolling();
    timer = setInterval(() => { if (!document.hidden) refreshUse(); }, POLL_MS);
    document.addEventListener('visibilitychange', onVisible);
  };
  function onVisible() { if (!document.hidden && agent) refreshUse(); }

  const setupUrl = (what) => `/api/users/${encodeURIComponent(agent.key)}/${what}`;

  // Waiting for you and What it changed, drawn by the shared piece (agent-review.js) for both kinds of agent: the asks still
  // waiting, each with Approve and Decline (a delete asks first, in the approval dialog), and the changes of the last days, each
  // with Undo or the server's reason it can't be undone now. A 409 comes back as a plain sentence, shown under its list; the
  // lists are then drawn again from the server, so what ran out is gone.
  const review = createReview({
    api: (...args) => ctx.api(...args),
    say: (el, text, error) => ctx.say(el, text, error),
    hour12: () => ctx.hour12(),
    word: ctx.word,
    answerUrl: (a) => setupUrl(`asks/${encodeURIComponent(a.id)}`),
    undoUrl: (c) => setupUrl(`changes/${encodeURIComponent(c.id)}/undo`),
    textOf: (c) => (c.object ? String(c.text || '') : changeText(c, ctx.word)), // a set-up change reads as its log does
    beforeUndo: (c) => (c.change === 'made' ? confirmDialog({ title: `Remove this ${ctx.word('space')}?`, message: 'Everything in it goes.', action: 'Remove', kind: 'final' }) : true),
    onChanged: () => Promise.all([loadAsks(), loadChanges(), loadLog(false)]),
  });
  async function loadAsks() {
    if (!agent) return;
    const key = agent.key;
    let answer;
    try { answer = await ctx.api('GET', setupUrl('asks')); } catch (err) { $('[data-agent-asks-status]').textContent = err.message; return; }
    if (!agent || agent.key !== key) return;
    const waiting = review.drawWaiting($('[data-agent-asks]'), answer.asks || [], $('[data-agent-asks-status]'));
    $('[data-agent-asks-empty]').hidden = waiting > 0;
    if (changeLimits) paintLimits(waiting);
    else limitsWaiting = waiting;
  }
  let limitsWaiting = 0;

  async function loadChanges() {
    if (!agent) return;
    const key = agent.key;
    let answer;
    try { answer = await ctx.api('GET', setupUrl('changes')); } catch (err) { $('[data-agent-changes-status]').textContent = err.message; return; }
    if (!agent || agent.key !== key) return;
    changeLimits = answer.limits || null;
    const days = Number.isInteger(answer.days) ? answer.days : 7;
    $('[data-agent-changes-hint]').textContent = `A change can be undone for ${days} days. ${UNDO_HINT}`;
    const n = review.drawDone($('[data-agent-changes]'), answer.changes || [], $('[data-agent-changes-status]'));
    $('[data-agent-changes-empty]').hidden = n > 0;
    paintLimits(limitsWaiting);
  }

  // What it has left today: its spaces, its changes and the asks it can have waiting at once.
  function paintLimits(waiting) {
    limitsWaiting = waiting;
    const list = $('[data-agent-limits]');
    if (!list) return;
    const lines = [
      leftText(`${ctx.word('space', { many: true, cap: true })} it can still make today`, changeLimits && changeLimits.made),
      leftText('Changes it can still make today', changeLimits && changeLimits.changes),
      `Waiting for you: ${waiting}`,
    ].filter(Boolean);
    list.replaceChildren(...lines.map((t) => make('li', '', t)));
  }

  // The Limits panel: what it has left today, the four fields (its own number, else the server's as the placeholder) and the
  // buttons. Shown only once the server's numbers are known (they come with the owner's settings, which a moderator can't read).
  const limitInputs = () => [...document.querySelectorAll('#agent-page [data-agent-limit]')];
  const limitsStatus = () => $('[data-agent-limits-status]');
  function paintOwnLimits(keepTyped = false) {
    const limitsBox = $('[data-agent-own-limits]');
    limitsBox.hidden = !serverLimits || !agent || ctx.viewer === 'own';
    if (limitsBox.hidden) return;
    const own = agent.limits || {};
    for (const input of limitInputs()) {
      const [kind, period] = input.dataset.agentLimit.split('.');
      const most = serverLimits.most[kind][period];
      const stored = own[kind] && own[kind][period];
      const held = Number.isInteger(stored) && stored > most; // the ceiling was lowered under it: kept as stored, used as the ceiling
      const shown = Number.isInteger(stored) ? Math.min(stored, most) : '';
      input.dataset.was = String(shown);
      if (!keepTyped) input.value = String(shown);
      input.placeholder = String(serverLimits.default[kind][period]);
      input.max = String(most);
      const note = input.closest('label').querySelector('[data-agent-held]');
      note.textContent = held ? `Held to ${numberText(most)} by the server.` : '';
      note.hidden = !held;
      if (held) input.setAttribute('aria-describedby', (note.id = note.id || `agent-held-${kind}-${period}`)); else input.removeAttribute('aria-describedby');
    }
    $('[data-agent-limits-hint]').textContent = limitsHint(serverLimits);
    $('[data-agent="limits-clear"]').hidden = !(own.reads && Object.keys(own.reads).length) && !(own.writes && Object.keys(own.writes).length);
    const now = effectiveLimits(own, serverLimits);
    const lines = usedToday ? [leftText('Reads left today', { perDay: now.reads.perDay, usedToday: usedToday.reads }), leftText('Writes left today', { perDay: now.writes.perDay, usedToday: usedToday.writes }), ...fileLines(usedToday.files)].filter(Boolean) : [];
    $('[data-agent-left]').replaceChildren(...lines.map((t) => make('li', '', t)));
  }
  async function loadServerLimits() {
    if (ctx.viewer === 'own') return; // an owner sets limits in Manage; the server refuses anyone else
    const key = agent.key;
    let got = null;
    try { got = (await ctx.api('GET', '/api/settings')).settings; } catch { /* not an owner's to read: no panel */ }
    if (!agent || agent.key !== key) return;
    serverLimits = got && got.agentLimits ? got.agentLimits : null;
    paintOwnLimits();
  }
  // Save limits sends only the fields that changed (an emptied field as null); Use the server's numbers sends null. A refusal
  // shows the server's sentence and leaves the fields as they are, so a typing slip can be put right.
  async function sendLimits(body) {
    const status = limitsStatus();
    const key = agent.key;
    for (const b of document.querySelectorAll('#agent-page [data-agent^="limits-"]')) b.disabled = true;
    try {
      const { user } = await ctx.api('PATCH', `/api/users/${encodeURIComponent(key)}`, { limits: body });
      if (!agent || agent.key !== key) return;
      agent = { ...agent, ...user, limits: user.limits }; // no `limits` in the answer: it has none now
      ctx.onChanged(agent);
      paintOwnLimits();
      ctx.say(status, body === null ? "Using the server's numbers" : 'Saved');
    } catch (err) {
      ctx.say(status, err.message, true);
    } finally {
      for (const b of document.querySelectorAll('#agent-page [data-agent^="limits-"]')) b.disabled = false;
    }
  }
  function saveLimits() {
    const body = {};
    for (const input of limitInputs()) {
      const typed = input.value.trim();
      if (typed === input.dataset.was) continue;
      const [kind, period] = input.dataset.agentLimit.split('.');
      body[kind] = { ...body[kind], [period]: typed === '' ? null : Number(typed) };
    }
    if (!Object.keys(body).length) { ctx.say(limitsStatus(), 'Nothing changed'); return Promise.resolve(); }
    return sendLimits(body);
  }

  async function loadLog(more) {
    const list = $('[data-agent-log]');
    const key = agent.key;
    let answer;
    try {
      answer = await ctx.api('GET', `/api/users/${encodeURIComponent(key)}/agent-log${more && oldest ? `?before=${encodeURIComponent(oldest)}` : ''}`);
    } catch (err) {
      $('[data-agent-log-status]').textContent = err.message;
      return;
    }
    if (!agent || agent.key !== key) return;
    $('[data-agent-log-status]').textContent = '';
    if (!more) { list.replaceChildren(); oldest = null; }
    if (!more) lastRun = null;
    if (!more && answer.usedToday) { usedToday = answer.usedToday; paintOwnLimits(true); }
    for (const run of foldLines(answer.entries, more ? lastRun : null)) {
      const { entry, last, count } = run;
      const line = logLine(entry, { spaceName, moduleName: ctx.moduleName, hour12: ctx.hour12(), word: ctx.word });
      if (count > 1) line.text = `${line.text} (${count} messages)`;
      if (run.li) run.li.querySelector('.agent-log-what').textContent = line.text; // a run that went on over the page's edge
      else {
        run.li = make('li', `agent-log-line${line.note ? ' is-note' : ''}`);
        run.li.append(make('span', 'agent-log-what', line.text), make('span', 'agent-log-detail', line.detail));
        if (line.message) run.li.append(make('span', 'agent-log-detail', line.message));
        list.append(run.li);
      }
      oldest = last.at;
      lastRun = run;
    }
    $('[data-agent-log-empty]').hidden = list.children.length > 0;
    $('[data-agent="older"]').hidden = answer.more !== true;
  }

  async function reconnect() {
    const made = await reconnectDialog(ctx, { agent, wayIn: connection ? 'connection' : token ? 'token' : '', app: connection ? connection.app : '', address });
    if (!agent) return;
    await loadToken();
    paint();
    if (made) { speak('Reconnected'); loadLog(false); }
  }

  document.querySelector('#agent-page').addEventListener('click', async (event) => {
    const button = event.target.closest('[data-agent]');
    if (!button || !agent) return;
    const what = button.dataset.agent;
    try {
      if (what === 'reconnect') await reconnect();
      else if (what === 'off') {
        const { user } = await ctx.api('PATCH', `/api/users/${encodeURIComponent(agent.key)}`, { off: agent.off !== true });
        agent = { ...agent, ...user };
        ctx.onChanged(agent);
        paint();
        speak(agent.off ? 'Turned off' : 'Turned on');
        loadLog(false);
      } else if (what === 'limits-save') await saveLimits();
      else if (what === 'limits-clear') await sendLimits(null);
      else if (what === 'delete' || what === 'delete-ended') {
        if (!await confirmDialog({ title: `Delete ${agentName(agent)}?`, message: 'Its connection stops. What it added keeps its name.\n\nRemove it from the app too. In Claude: Settings, then Connectors.', action: 'Delete', kind: 'final', typed: String(agent.displayName || agent.key) })) return;
        const key = agent.key;
        await ctx.api('DELETE', `/api/users/${encodeURIComponent(key)}`);
        agent = null;
        ctx.onDeleted(key);
      } else if (what === 'older') await loadLog(true);
      else if (what === 'rename') {
        const value = $('[data-agent-name]').value.trim();
        if (!value) { speak('Give it a name.', true); return; }
        const { user } = await ctx.api('PATCH', `/api/users/${encodeURIComponent(agent.key)}`, { displayName: value });
        agent = { ...agent, ...user };
        ctx.onChanged(agent);
        $('[data-agent-name]').value = agent.displayName; // as stored: a number is added when the person has one of that name
        paint();
        speak('Saved');
      }
    } catch (err) {
      speak(err.message, true);
    }
  });
  $('[data-agent-name]').addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); $('[data-agent="rename"]').click(); } });
  $('[data-agent-name]').maxLength = MAX_NAME;
  $('[data-agent-name]').addEventListener('input', () => { if (agent) paintShows(); });

  return {
    async open(user) {
      agent = { ...user };
      token = null;
      connection = null;
      address = null;
      oldest = null;
      works.reset();
      $('[data-agent-name]').value = '';
      $('[data-agent-log]').replaceChildren();
      $('[data-agent="older"]').hidden = true;
      $('[data-agent-log-empty]').hidden = true;
      speak('');
      paint();
      changeLimits = null;
      limitsWaiting = 0;
      serverLimits = null;
      usedToday = null;
      paintOwnLimits();
      ctx.say(limitsStatus(), '');
      for (const sel of ['[data-agent-asks]', '[data-agent-changes]', '[data-agent-limits]']) $(sel).replaceChildren();
      $('[data-agent-asks-status]').textContent = '';
      $('[data-agent-changes-status]').textContent = '';
      await loadToken();
      paint();
      startPolling();
      await Promise.all([loadLog(false), loadAsks(), loadChanges(), loadServerLimits()]);
    },
    close() { stopPolling(); agent = null; token = null; connection = null; address = null; changeLimits = null; serverLimits = null; usedToday = null; },
  };
}
