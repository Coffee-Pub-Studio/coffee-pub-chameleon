// An agent's page (plan-agent-access.md, step 2; plan-agent-owners.md): its name, the spaces it works in, its token (made here,
// shown once), Turn off and Delete, and What it did, the log the server keeps. Two pages host it, Manage > Users (an owner, for any
// agent) and Profile (a person, for their own); each has an empty #agent-page and hands mountAgentPage the agent and what it
// needs to talk to the server and to say things. The page's markup is here, once.
//
// Text only, everywhere: every value from the API or the log (a name, an address, a route, an action, a message) goes in through
// textContent, never as markup (tools/check-agent-pages.mjs drives a script-looking name and address through it).
import { confirmDialog } from '/confirm.js';
import { createReview } from '/agent-review.js';
import { agentName } from '/agent-name.js';
import { applyWords } from '/brand.js';

const MAX_NAME = 40;
const POLL_MS = 10000; // how often the live "Connected" line asks while it is on screen
// How long a token may work: the lifetimes an owner has, and the three a person's own tool has (the server's rule; the page
// offers what its caller says, `ctx.lifetimes(agent)`).
const LIFETIME_OPTIONS = [['30d', '30 days (recommended)'], ['60d', '60 days'], ['90d', '90 days'], ['1y', '1 year'], ['never', 'Never expires']];

// A time as the page shows it: "Nov 16, 3:40 PM", the year only when it is not this one.
export function whenText(iso, hour12 = true) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const year = d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' };
  return d.toLocaleString([], { month: 'short', day: 'numeric', ...year, hour: 'numeric', minute: '2-digit', hour12 });
}
const dayText = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
};

// How long a token works, and its end, in plain words. `expiresAt` is null for a token that never expires.
const LIFETIME_WORDS = { '30d': '30 days', '60d': '60 days', '90d': '90 days', '1y': '1 year' };
export const lifetimeText = (lifetime, expiresAt) => {
  if (lifetime === 'never' || expiresAt === null || expiresAt === undefined) return 'Never expires.';
  const day = dayText(expiresAt);
  const span = LIFETIME_WORDS[lifetime];
  return span && day ? `Works for ${span}, until ${day}.` : day ? `Works until ${day}.` : span ? `Works for ${span}.` : '';
};
// A sign-in connection (GET /api/users/:key/token's `connection`) in plain words: who it is, who allowed it, when, and where it goes back to.
export const connectionText = (c) => {
  const by = c.allowedBy && c.allowedBy.name ? c.allowedBy.name : 'someone';
  const day = dayText(c.allowedAt);
  return `Connected by sign-in: ${c.app}, allowed by ${by}${day ? ` on ${day}` : ''}. Goes back to ${c.returnsTo}.`;
};
// The warning before a connection runs out or after it has: '' when there is none.
export const connectionEndingText = (expiresAt, now = Date.now()) => {
  if (expiresAt === null || expiresAt === undefined) return '';
  const end = Date.parse(expiresAt);
  if (Number.isNaN(end)) return '';
  if (end <= now) return 'This connection has ended. Connect again from the app.';
  const days = Math.ceil((end - now) / 86400000);
  return days > 7 ? '' : `This connection ends in ${days === 1 ? '1 day' : `${days} days`}. Connect again from the app before then.`;
};
// The warning before a token runs out (7 days) and after it has: '' when there is none (no token, or one that never expires).
export const endingText = (expiresAt, now = Date.now()) => {
  if (expiresAt === null || expiresAt === undefined) return '';
  const end = Date.parse(expiresAt);
  if (Number.isNaN(end)) return '';
  if (end <= now) return 'This token has ended. Make a new token.';
  const days = Math.ceil((end - now) / 86400000);
  if (days > 7) return '';
  return `This token ends in ${days === 1 ? '1 day' : `${days} days`}. Make a new token before then, and update your app with it.`;
};

// What each of the gate's routes reads like in the log (the route is the gate's pattern, as the server writes it). `w` is the
// page's word(): a module, an object and a space read as this environment's own words.
const READS = {
  '/api/agent/me': () => 'Looked at its own limits',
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
  // Comments (plan-agent-documents-whiteboard.md, contract 7): a reply and a resolve share a route, told apart by method in logLine.
  '/api/spaces/:id/comments': () => 'Read comments',
  '/api/spaces/:id/comments/:thread': () => 'Wrote in a comment thread',
  '/api/spaces/:id/comments/:thread/:comment': () => 'Edited its comment',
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
// A comment thread's route: POST replies, PATCH resolves or reopens.
const THREAD_ROUTE = '/api/spaces/:id/comments/:thread';
// The methods the gate lets through on each route; any other method on it was refused. A read route is GET (HEAD too); the
// action and objects/resolve routes are POST; Chat is GET or POST.
const ROUTE_METHODS = { '/api/objects/resolve': ['POST'], '/api/spaces/:id/action': ['POST'], '/api/spaces/:id/delete-asks': ['POST'], [CHAT_ROUTE]: ['GET', 'POST'], '/mcp': ['GET', 'POST'], '/api/agent/spaces': ['POST'], '/api/agent/spaces/:id': ['PATCH'], '/api/agent/spaces/:id/asks': ['POST'], '/api/spaces/:id/comments/:thread': ['POST', 'PATCH'], '/api/spaces/:id/comments/:thread/:comment': ['PATCH'] };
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
  else if (typeof e.text === 'string' && e.text) text = `${e.text}${where}${typeof e.outcome === 'string' && e.outcome ? `, ${e.outcome}` : ''}`; // a delete ask: the server's words, then how it went
  else if (e.route === THREAD_ROUTE && e.method === 'POST' && status === 201) text = `Replied to a comment${where}`;
  else if (e.route === THREAD_ROUTE && e.method === 'PATCH' && status === 200) text = `Resolved or reopened a comment thread${where}`;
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

const make = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
};

// A hint with "Roles" as a link to Manage > Roles (/admin#roles). It opens in a new tab: the guide is also in the token
// window, and leaving that page would lose the token, which is shown once.
const rolesHint = (before, after) => {
  const p = make('p', 'hint', before);
  const a = make('a', '', 'Roles');
  a.href = '/admin#roles';
  a.target = '_blank';
  a.rel = 'noopener';
  p.append(a, after);
  return p;
};

// Claude Code: the command and the .mcp.json form, with this server's address (the page's own origin, right in every
// environment). `token` is the real one in the token window and a placeholder on the agent's page. Text only.
const PLACEHOLDER_TOKEN = 'agt_YOUR_TOKEN';
export const connectCommand = (origin, token) => `claude mcp add --transport http chameleon ${origin}/mcp --header "Authorization: Bearer ${token}"`;
// Another app with a form for a Streamable HTTP MCP server and a "Bearer token env var" field: the field takes the NAME of a variable
// that holds the token. The three commands set it on the person's computer; `token` is real only in the token window.
export const ENV_VAR_NAME = 'CHAMELEON_TOKEN';
export const envCommands = (token, name = ENV_VAR_NAME) => ({
  windows: `setx ${name} "${token}"`,
  macos: `echo 'export ${name}="${token}"' >> ~/.zshrc`,
  linux: `echo 'export ${name}="${token}"' >> ~/.bashrc`,
});
export const connectJson = (origin, token) => JSON.stringify({ mcpServers: { chameleon: { type: 'http', url: `${origin}/mcp`, headers: { Authorization: `Bearer ${token}` } } } }, null, 2);

// A value to copy: the label above, the value in a box and a Copy button beside it (below it on a narrow screen). The one
// piece every route of the connect guide uses for anything the person must type or paste.
function copyBlock(label, text, copyLabel = 'Copy') {
  const wrap = make('div', 'agent-copy');
  const name = make('p', 'hint', label);
  const box = make('code', 'key agent-copy-text', text);
  box.tabIndex = 0;
  const row = make('div', 'agent-copy-line');
  const btn = make('button', 'btn btn-small', copyLabel);
  btn.type = 'button';
  btn.setAttribute('aria-label', `Copy ${label}`);
  const status = make('span', 'status');
  status.setAttribute('role', 'status');
  btn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = 'Copied';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(box);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      status.textContent = 'Select and copy it by hand';
    }
  });
  row.append(box, btn);
  wrap.append(name, row, status);
  return wrap;
}

// How long ago, in plain words: "just now", "2 minutes ago", "3 hours ago", "4 days ago".
export function agoText(iso, now = Date.now()) {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const s = Math.max(0, Math.round((now - t) / 1000));
  const n = (v, unit) => `${v} ${unit}${v === 1 ? '' : 's'} ago`;
  if (s < 60) return 'just now';
  if (s < 3600) return n(Math.floor(s / 60), 'minute');
  if (s < 86400) return n(Math.floor(s / 3600), 'hour');
  return n(Math.floor(s / 86400), 'day');
}
// What the live line says, from the token's last use (null when there is no token or it was never used). Says only what is known.
export const connectedText = (lastUsedAt, now = Date.now()) => {
  const ago = lastUsedAt ? agoText(lastUsedAt, now) : '';
  return ago ? `Connected, ${ago}` : 'Not connected yet';
};

export const firstQuestion = (spacesWord) => `Use the chameleon tools. Which ${spacesWord} can you see, and what is in the to-do list?`;
export const setupFirstQuestion = (spaceWord) => `Use the chameleon tools. Which templates can you use to make ${/^[aeiou]/i.test(spaceWord) ? 'an' : 'a'} ${spaceWord}?`;
export const CLAUDE_DOCS = 'https://code.claude.com/docs';

// The guided flow: one chooser ("Which app are you connecting?") and only the chosen route's numbered steps. Every value a
// person types or pastes is a labelled copy box. `token` is the real one in the token window and a placeholder on the agent's
// page (`note` then says why). `route` is the route shown first. Returns { el, setUsed(lastUsedAt), setSpaces(names), select(route) }.
// Text only; the token is only ever put in as textContent.
export const ROUTES = [
  { id: 'signin', label: 'An app that signs in (easiest)' },
  { id: 'code', label: 'Claude Code' },
  { id: 'form', label: 'Codex or another app with a form' },
  { id: 'script', label: 'A script or other tool' },
];
function connectGuide({ word = (w) => w, token, note, spaceWord = 'space', spaceName = '', spaceWords = (n) => (n === 1 ? 'space' : 'spaces'), setup = false, route = 'signin', mayRoles = true }) {
  const el = make('div', 'agent-connect');
  const a = /^[aeiou]/i.test(spaceWord) ? 'an' : 'a';
  const address = `${location.origin}/mcp`;
  const live = make('p', 'agent-connected');
  live.setAttribute('role', 'status');
  live.dataset.agentConnected = '';
  const chip = make('span', 'sdk-status');
  live.append(chip);
  const setUsed = (lastUsedAt) => {
    chip.textContent = connectedText(lastUsedAt);
    chip.dataset.tone = lastUsedAt && agoText(lastUsedAt) ? 'ok' : '';
  };
  setUsed(null);
  // Where the agent is a member: only what the spaces list says.
  const wheres = [];
  const setSpaces = (names) => {
    const text = !Array.isArray(names) ? '' // not known yet: says nothing
      : setup && !names.length ? `It has not made ${a} ${spaceWord} yet.`
      : !names.length ? `Not in any ${spaceWord} yet. Tick one under ${spaceWords(2).replace(/^./, (c) => c.toUpperCase())} it works in.`
      : names.length === 1 ? `In 1 ${spaceWords(1)}: ${names[0]}` : `In ${names.length} ${spaceWords(names.length)}`;
    for (const w of wheres) w.textContent = text;
  };
  setSpaces(null);

  const list = () => make('ol', 'agent-steps');
  const add = (ol, text, ...more) => { const li = make('li'); li.append(make('span', '', text), ...more); ol.append(li); return li; };
  // The first step of the routes that use a token: the person ticks the spaces it works in (plan-agent-owners.md, decision 3).
  const addSpace = (ol) => {
    if (setup) return;
    const where = make('p', 'agent-connected');
    where.setAttribute('role', 'status');
    where.dataset.agentSpaces = '';
    wheres.push(where);
    add(ol, `Choose where it works.`, make('p', 'hint', `An agent only works in the ${spaceWords(2)} you tick under "${spaceWords(2).replace(/^./, (c) => c.toUpperCase())} it works in" on its page, and only where its person is ${word('member', { a: true })}.`), where);
  };
  const withNote = () => (note ? [make('p', 'hint', note)] : []);
  const headerValue = `Bearer ${token}`;
  const routeView = (id) => { const s = make('section', 'agent-route'); s.dataset.agentRouteView = id; s.hidden = true; return s; };

  // (a) An app that signs in: the address only; the app opens a page here and the person allows it.
  const signin = routeView('signin');
  signin.dataset.agentSignin = '';
  const s1 = list();
  add(s1, 'Copy the address.', copyBlock('Address', address));
  add(s1, 'In your app, add a server or connector and paste the address. Leave any token or header empty.');
  add(s1, 'Allow it on the page that opens.');
  add(s1, 'Ask the agent the first question below.');
  signin.append(make('p', 'hint', 'No token needed.'), s1);

  // (b) Claude Code: one command, run in the person's own terminal.
  const code = routeView('code');
  const c1 = list();
  const need = make('p', 'hint', 'This runs in a terminal on your own computer. ');
  const link = make('a', '', 'Read its setup guide');
  link.href = CLAUDE_DOCS;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  need.append(link);
  addSpace(c1);
  add(c1, 'Copy the command.', copyBlock('Command', connectCommand(location.origin, token)), ...withNote());
  add(c1, 'Open a terminal on your computer, paste it and press Enter.');
  add(c1, 'Start the app.', copyBlock('Start command', 'claude'));
  add(c1, 'Ask the agent the first question below.');
  const file = make('details', 'agent-file');
  file.append(make('summary', '', 'Use a project file instead'), make('p', 'hint', 'Save this as .mcp.json in the folder you work in, then start the app there. Or add --scope user to the command to use it in every folder.'), copyBlock('.mcp.json', connectJson(location.origin, token)));
  code.append(need, c1, file);

  // (c) An app with a form: Name, URL, Header name, Header value.
  const form = routeView('form');
  const f1 = list();
  addSpace(f1);
  add(f1, 'In Codex, open Settings, then MCP servers, then Add server, and choose Streamable HTTP. Other apps have the same form.');
  add(f1, 'Type this in Name.', copyBlock('Name', 'chameleon'));
  add(f1, 'Paste this in URL.', copyBlock('URL', address));
  add(f1, 'Under Headers, choose Add header. Type this in the header name.', copyBlock('Header name', 'Authorization'));
  add(f1, 'Paste this in the header value.', copyBlock('Header value', headerValue), ...withNote());
  add(f1, 'Save, then select Restart.');
  add(f1, 'Ask the agent the first question below.');
  const safer = make('details', 'agent-file');
  safer.dataset.agentEnvSafer = '';
  const sl = list();
  const cmds = envCommands(token);
  add(sl, 'Leave Headers empty. In Bearer token env var, type this name, not the token.', copyBlock('Variable name', ENV_VAR_NAME));
  add(sl, 'On your computer, set that variable to the token. Pick your system, paste it in a terminal and press Enter.', copyBlock('Windows (PowerShell)', cmds.windows), copyBlock('macOS (Terminal)', cmds.macos), copyBlock('Linux (shell)', cmds.linux));
  add(sl, 'Quit the app and open it again, because it reads variables only when it starts. Then save the server.');
  safer.append(make('summary', '', 'Keep the token out of the settings file'), make('p', 'hint', 'Use these steps instead of the header steps above. Same form, same Name and URL.'), sl);
  form.append(f1, safer);

  // (d) A script or other tool: the address and the header.
  const script = routeView('script');
  const d1 = list();
  addSpace(d1);
  add(d1, 'Send your requests to this address.', copyBlock('Address', address));
  add(d1, 'Add this header to every request.', copyBlock('Header name', 'Authorization'), copyBlock('Header value', headerValue), ...withNote());
  add(d1, 'If your tool asks for the token alone, use this.', copyBlock('Token', token));
  script.append(d1);

  const views = { signin, code, form, script };
  const pick = make('label', 'agent-route-pick', 'Which app are you connecting?');
  const select = make('select');
  select.dataset.agentRoute = '';
  for (const r of ROUTES) { const o = make('option', '', r.label); o.value = r.id; select.append(o); }
  pick.append(select);
  const first = make('div', 'agent-first');
  first.append(make('h4', 'agent-connect-sub', 'What to say to the agent first'), copyBlock('First question', setup ? setupFirstQuestion(spaceWord) : firstQuestion(spaceWords(2))));
  const show = (id) => {
    const r = views[id] ? id : 'signin';
    select.value = r;
    for (const [k, p] of Object.entries(views)) p.hidden = k !== r;
    first.hidden = r === 'script';
  };
  select.addEventListener('change', () => show(select.value));
  show(route);

  const moderatorWord = word('moderator', { a: true });
  const setupIntro = `Let the agent set up ${spaceWords(2)}: make one, and change its name, description and icon. It needs only this connection, and it can't read what is inside ${a} ${spaceWord}. Adding or taking off a person, or making someone ${moderatorWord}, waits for your yes.`;
  const next = make('ul', 'agent-try');
  const tries = setup ? [`Make ${a} ${spaceWord} for a trip to Lisbon.`, `Rename the ${spaceWord} you made.`, `Ask to add Ana to the ${spaceWord} you made.`] : [`Summarise the chat in ${spaceName || `the ${spaceWord}`}.`, 'What is due this week?', 'Ask the Planner to add a milestone.'];
  for (const line of tries) next.append(make('li', '', line));
  el.append(
    make('h3', 'agent-connect-title', 'Connect an app'),
    make('p', 'hint', setup ? setupIntro : `Let an app read and help in the ${spaceWords(2)} this agent is in: the plan, the to-dos and the chat.`),
    make('p', 'hint', 'Put a token only in your own terminal or the app\'s form, never in a chat.'),
    pick, live,
    signin, code, form, script,
    first,
    make('h4', 'agent-connect-sub', 'What to try next'),
    next,
    ...(setup ? [rolesHint('What it may do is set on ', ', in the Set-up agent column.')] : [
      make('p', 'hint', `A change waits until a person who can change that ${word('module')} has it open.`),
      mayRoles ? rolesHint('To let the agent write in Chat, tick Send chat messages for agents on ', '.') : make('p', 'hint', `${word('owner', { a: true, cap: true })} sets whether an agent may write in Chat.`),
    ]),
  );
  return { el, setUsed, setSpaces, select: show };
}

// The token, once: a dialog with the token in a box, Copy and the plain warning. The only place the token is ever on a page.
// `poll()` (optional) answers the token's record again ({ lastUsedAt }); it is asked every few seconds while the window is open.
export function showToken({ token, lifetime, expiresAt, agent, person = '', hour12 = true, poll = null, spaceWord, spaceName, spaceWords, word, route = 'code', mayRoles = true }) {
  return new Promise((resolve) => {
    const opener = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
    const dlg = make('dialog', 'sdk-dialog sdk-dialog-confirm agent-token-dialog');
    dlg.setAttribute('aria-modal', 'true');
    dlg.setAttribute('aria-labelledby', 'agent-token-title');
    const head = make('div', 'sdk-dialog-head');
    const title = make('h2', 'sdk-dialog-title', `Token for ${agentName(agent, person)}`);
    title.id = 'agent-token-title';
    head.append(title);
    const body = make('div', 'sdk-dialog-body');
    const warning = make('p', 'agent-token-warning', 'This is shown once. If you lose it, make a new one; the old one then stops working.');
    const box = make('code', 'key agent-token-value', token);
    box.tabIndex = 0;
    const row = make('div', 'row');
    const copy = make('button', 'btn btn-small', 'Copy');
    copy.type = 'button';
    copy.dataset.agent = 'copy';
    const status = make('span', 'status');
    status.setAttribute('role', 'status');
    row.append(copy, status);
    const ends = make('p', 'hint', `${lifetimeText(lifetime, expiresAt)} Keep it as a secret, never in a chat.`.trim());
    const guide = connectGuide({ token, spaceWord, spaceName, spaceWords, setup: agent && agent.kind === 'setup', word, route, mayRoles }); // a token was just made: open on a route that uses it
    const connect = guide.el;
    body.append(warning, box, row, ends, connect);
    const foot = make('div', 'sdk-dialog-foot');
    const done = make('button', 'btn btn-primary', 'Done');
    done.type = 'button';
    done.dataset.agent = 'token-done';
    foot.append(done);
    dlg.append(head, body, foot);
    const root = document.documentElement;
    const was = root.style.overflow;
    let timer = null;
    const refresh = async () => { try { const t = poll && await poll(); if (dlg.isConnected && t) { guide.setUsed(t.lastUsedAt || null); guide.setSpaces(t.spaceNames); } } catch { /* the line keeps what it said */ } };
    if (poll) refresh();
    if (poll) timer = setInterval(() => { if (!document.hidden) refresh(); }, POLL_MS);
    const close = () => {
      clearInterval(timer);
      if (dlg.open) dlg.close();
      root.style.overflow = was;
      dlg.remove();
      if (opener && opener.isConnected) opener.focus();
      resolve();
    };
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(token);
        status.textContent = 'Copied';
      } catch {
        // No clipboard here: the box is selected so it can be copied by hand.
        const range = document.createRange();
        range.selectNodeContents(box);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        status.textContent = 'Select and copy it by hand';
      }
    });
    done.addEventListener('click', close);
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    document.body.appendChild(dlg);
    root.style.overflow = 'hidden';
    dlg.showModal();
    copy.focus();
  });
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

// The page's markup, drawn into the host page's empty #agent-page by mountAgentPage (Manage and Profile both have one). Static: no
// value from the server is in it; the words in {braces} are the environment's own (data-fill, applyWords).
const PAGE_HTML = `
  <div class="panel">
    <p class="hint"><a data-agent="back"></a></p>
    <div class="section-head">
      <h1 data-agent-title></h1>
      <span class="sdk-status" data-agent-state></span>
    </div>
    <div class="row">
      <label class="agent-name-field">Name<input type="text" data-agent-name maxlength="40" autocomplete="off"></label>
      <button class="btn btn-small" type="button" data-agent="rename">Save name</button>
    </div>
    <p class="status" data-agent-status role="status"></p>
  </div>
  <div class="panel" data-agent-asks-section>
    <h2>Waiting for you</h2>
    <p class="hint" data-agent-asks-empty hidden>Nothing is waiting for you.</p>
    <ul class="agent-asks" data-agent-asks aria-label="Waiting for you"></ul>
    <p class="status" data-agent-asks-status role="status"></p>
  </div>
  <div class="panel" data-agent-ordinary data-agent-spaces-section>
    <h2 data-fill>{Spaces} it works in</h2>
    <p class="hint" data-agent-spaces-hint></p>
    <div class="agent-spaces" data-agent-space-list></div>
    <p class="hint" data-agent-spaces-empty hidden></p>
    <p class="status" data-agent-spaces-status role="status"></p>
  </div>
  <div class="panel">
    <h2>Token</h2>
    <p data-agent-token-state></p>
    <p class="hint" data-agent-connection-life hidden></p>
    <p class="hint" data-agent-used></p>
    <p class="status error" data-agent-ending hidden></p>
    <div class="fields">
      <label>How long should it work?<select data-agent-lifetime></select></label>
    </div>
    <p class="hint" data-agent-never hidden>A token that never expires works until you revoke it. Keep it private, and revoke it if it leaks.</p>
    <div class="row">
      <button class="btn btn-primary btn-small" type="button" data-agent="make">Make token</button>
      <button class="btn btn-danger btn-small" type="button" data-agent="revoke" hidden>Revoke</button>
    </div>
    <p class="hint" data-agent-make-hint></p>
  </div>
  <div class="panel">
    <div data-agent-connect></div>
  </div>
  <div class="panel" data-agent-own-limits hidden>
    <h2>Limits</h2>
    <ul class="agent-limits" data-agent-left aria-label="What it has left today"></ul>
    <div class="fields">
      <label>Reads a minute <span class="sdk-optional">(optional)</span><input type="number" min="1" step="1" inputmode="numeric" data-agent-limit="reads.perMinute"><span class="hint" data-agent-held hidden></span></label>
      <label>Reads a day <span class="sdk-optional">(optional)</span><input type="number" min="1" step="1" inputmode="numeric" data-agent-limit="reads.perDay"><span class="hint" data-agent-held hidden></span></label>
      <label>Writes a minute <span class="sdk-optional">(optional)</span><input type="number" min="1" step="1" inputmode="numeric" data-agent-limit="writes.perMinute"><span class="hint" data-agent-held hidden></span></label>
      <label>Writes a day <span class="sdk-optional">(optional)</span><input type="number" min="1" step="1" inputmode="numeric" data-agent-limit="writes.perDay"><span class="hint" data-agent-held hidden></span></label>
    </div>
    <p class="hint" data-agent-limits-hint></p>
    <div class="row">
      <button class="btn btn-small" type="button" data-agent="limits-save">Save limits</button>
      <button class="btn btn-small" type="button" data-agent="limits-clear" hidden>Use the server's numbers</button>
    </div>
    <p class="status" data-agent-limits-status role="status"></p>
  </div>
  <div class="panel" data-agent-ordinary>
    <h2>Chat</h2>
    <p class="hint"><span data-agent-roles-on>What agents may do is set on <a href="#roles" data-agent-roles-link>Roles</a>.</span><span data-agent-roles-off hidden></span></p>
  </div>
  <div class="panel" data-agent-setup hidden>
    <h2>What it can do</h2>
    <p class="hint" data-fill>It makes {spaces}, and renames them, changes their description and their icon. It reads nothing inside {a space}. Adding or taking off a person, or making someone {a moderator}, waits for your yes. What it may do is set on <a href="#roles" data-agent-roles-link>Roles</a>.</p>
    <ul class="agent-limits" data-agent-limits aria-label="What it has left today"></ul>
  </div>
  <div class="panel" data-agent-changes-section>
    <h2>What it changed</h2>
    <p class="hint" data-agent-changes-hint></p>
    <p class="hint" data-agent-changes-empty hidden>It has changed nothing yet.</p>
    <ul class="agent-changes" data-agent-changes aria-label="What it changed, newest first"></ul>
    <p class="status" data-agent-changes-status role="status"></p>
  </div>
  <div class="panel">
    <h2>Turn off or delete</h2>
    <div class="row">
      <button class="btn btn-small" type="button" data-agent="off">Turn off</button>
      <button class="btn btn-danger btn-small" type="button" data-agent="delete">Delete</button>
    </div>
    <p class="hint" data-agent-off-hint></p>
  </div>
  <div class="panel">
    <h2>What it did</h2>
    <p class="hint" data-agent-log-empty hidden>Nothing yet.</p>
    <ul class="agent-log" data-agent-log aria-label="What it did, newest first"></ul>
    <p class="status error" data-agent-log-status role="status"></p>
    <div class="row"><button class="btn btn-small" type="button" data-agent="older" hidden>Show older</button></div>
  </div>`;

// Wires #agent-page, filling it first if it is empty. `ctx`: { api, say(el, text, error), spaces() (the spaces as the page knows them),
// hour12(), word, onChanged(user) (a name or the switch changed), onDeleted(key), back { href, label } (the link above the name),
// personName(agent) (the name of the person it acts for, for its label), meKey (the signed-in person's key), rolesHref (where the Roles
// link goes, '#roles' in Manage), mayRoles (an owner's page: true; false on a
// page whose person has no Roles to open: the Chat panel and the guide say an owner sets it), lifetimes(agent) (the lifetimes this
// person may choose for its token, a list of ids; all of them when left out), moduleName(id) }. Returns { open(user), close() }.
export function mountAgentPage(ctx) {
  const root = document.querySelector('#agent-page');
  if (!root.firstElementChild) { root.innerHTML = PAGE_HTML; applyWords(root); } // static markup; the template's words go in
  const $ = (sel) => document.querySelector(`#agent-page ${sel}`);
  const mayRoles = ctx.mayRoles !== false;
  const back = ctx.back || { href: '#users', label: 'Users' };
  $('[data-agent="back"]').href = back.href;
  $('[data-agent="back"]').textContent = `\u2190 ${back.label}`;
  for (const link of document.querySelectorAll('#agent-page [data-agent-roles-link]')) link.setAttribute('href', ctx.rolesHref || '#roles'); // Manage's own tab, or the way to it from Profile
  $('[data-agent-roles-on]').hidden = !mayRoles;
  $('[data-agent-roles-off]').hidden = mayRoles;
  $('[data-agent-roles-off]').textContent = `${ctx.word('owner', { a: true, cap: true })} sets what agents may do.`;
  let agent = null;
  const who = () => (agent && ctx.personName ? ctx.personName(agent) || '' : '');
  const label = () => agentName(agent, who());
  let oldest = null; // the `at` of the oldest line shown, for the next page
  let token = null; // GET /api/users/:key/token's answer: the pasted token
  let connection = null; // and its sign-in connection (one way in per agent: at most one of the two)
  let lastRun = null; // the last run of lines shown (see foldLines)
  let guide = null; // the Connect an app block drawn by paint(), for its live line
  let timer = null;
  let changeLimits = null; // the daily limits the changes route carries
  let serverLimits = null; // GET /api/settings' agentLimits: the server's default and the most any agent may be given (null: not known, no panel)
  let usedToday = null; // the log's first page's usedToday: { reads, writes }
  const tokenUrl = () => `/api/users/${encodeURIComponent(agent.key)}/token`;
  const spaceHint = () => { const first = ctx.spaces().find((r) => !r.isLobby); // never the Lobby: an agent has no part in it
     return { spaceWord: ctx.word('space'), spaceName: first ? first.name : '', spaceWords: (n) => ctx.word('space', { many: n !== 1 }), setup: agent.kind === 'setup', word: ctx.word, mayRoles }; };
  // The names of the spaces the agent is a member of (the Lobby is never one), from the spaces list.
  const memberOf = async () => ((await ctx.api('GET', '/api/spaces')).spaces || []).filter((r) => !r.isLobby && Array.isArray(r.members) && r.members.includes(agent.key)).map((r) => r.name);
  const useNow = async () => ({ ...(await ctx.api('GET', tokenUrl())).token, spaceNames: await memberOf() });

  const spaceName = (id) => { const s = ctx.spaces().find((r) => r.id === id); return s ? s.name : ''; };
  const speak = (text, error = false) => ctx.say($('[data-agent-status]'), text, error);

  function paint() {
    $('[data-agent-title]').textContent = label();
    const setup = agent.kind === 'setup';
    for (const part of document.querySelectorAll('#agent-page [data-agent-setup]')) part.hidden = !setup;
    for (const part of document.querySelectorAll('#agent-page [data-agent-ordinary]')) part.hidden = setup;
    const name = $('[data-agent-name]');
    if (document.activeElement !== name) name.value = agent.displayName || '';
    const off = agent.off === true;
    const chip = $('[data-agent-state]');
    chip.textContent = off ? 'Off' : 'On';
    chip.dataset.tone = off ? 'warn' : 'ok';
    $('[data-agent="off"]').textContent = off ? 'Turn on' : 'Turn off';
    $('[data-agent="off"]').classList.toggle('btn-primary', off);
    $('[data-agent-off-hint]').textContent = off
      ? 'It is off. Its token does nothing until you turn it on.'
      : 'Turning it off stops its token working at once. You can turn it on again.';
    const wayIn = connection || token;
    const ending = connection ? connectionEndingText(connection.expiresAt) : token ? endingText(token.expiresAt) : '';
    const ended = ending === 'This token has ended. Make a new token.' || (connection && ending === 'This connection has ended. Connect again from the app.');
    $('[data-agent-token-state]').textContent = connection ? connectionText(connection) : !token ? 'No token yet.' : ended ? `The token ended ${dayText(token.expiresAt)}.` : lifetimeText(token.lifetime, token.expiresAt);
    const life = $('[data-agent-connection-life]');
    life.textContent = connection ? (ended ? `The connection ended ${dayText(connection.expiresAt)}.` : lifetimeText(connection.lifetime, connection.expiresAt)) : '';
    life.hidden = !connection;
    const warn = $('[data-agent-ending]');
    warn.textContent = ending;
    warn.hidden = !ending;
    $('[data-agent-used]').textContent = !wayIn ? '' : wayIn.lastUsedAt
      ? `Last used ${whenText(wayIn.lastUsedAt, ctx.hour12())}${wayIn.lastAddress ? ` from ${wayIn.lastAddress}` : ''}`
      : 'Not used yet.';
    $('[data-agent="make"]').textContent = token ? 'Make a new token' : 'Make token';
    $('[data-agent="make"]').classList.toggle('btn-primary', !wayIn);
    const connect = $('[data-agent-connect]');
    guide = connectGuide({ token: PLACEHOLDER_TOKEN, note: `Your token goes where it says ${PLACEHOLDER_TOKEN}. It is shown once, when you make it. To get one, use "${token ? 'Make a new token' : 'Make token'}" above.`, ...spaceHint() });
    connect.replaceChildren(guide.el);
    guide.setUsed(wayIn ? wayIn.lastUsedAt || null : null);
    memberOf().then((names) => { if (guide && agent) guide.setSpaces(names); }).catch(() => {});
    $('[data-agent="revoke"]').hidden = !wayIn;
    $('[data-agent="revoke"]').textContent = connection ? 'End connection' : 'Revoke';
    $('[data-agent-make-hint]').textContent = connection ? 'A token ends the connection.' : token ? 'A new token ends the old one.' : `The app uses the token to work in the ${ctx.word('space', { many: true })} you add it to.`;
  }

  async function loadToken() {
    try {
      const got = await ctx.api('GET', `/api/users/${encodeURIComponent(agent.key)}/token`);
      token = got.token;
      connection = got.connection || null;
    } catch (err) { token = null; connection = null; speak(err.message, true); }
  }

  // The live line and the "Last used" line, from the token's record. Light: no redraw of the page.
  async function refreshUse() {
    if (!agent) return;
    const key = agent.key;
    try {
      const got = await ctx.api('GET', tokenUrl());
      const t = got.connection || got.token;
      const names = await memberOf();
      if (!agent || agent.key !== key) return;
      if (guide) guide.setSpaces(names);
      if (!t) return;
      token = got.token;
      connection = got.connection || null;
      if (guide) guide.setUsed(t.lastUsedAt || null);
      if (!document.querySelector('dialog[open]')) { loadAsks(); loadChanges(); } // a new ask shows without a reload
      $('[data-agent-used]').textContent = t.lastUsedAt ? `Last used ${whenText(t.lastUsedAt, ctx.hour12())}${t.lastAddress ? ` from ${t.lastAddress}` : ''}` : 'Not used yet.';
    } catch { /* the line keeps what it said */ }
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
    person: who,
    answerUrl: (a) => setupUrl(`asks/${encodeURIComponent(a.id)}`),
    undoUrl: (c) => setupUrl(`changes/${encodeURIComponent(c.id)}/undo`),
    textOf: (c) => (c.object ? String(c.text || '') : changeText(c, ctx.word)), // a set-up change reads as its log does
    beforeUndo: (c) => (c.change === 'made' ? confirmDialog({ title: `Remove this ${ctx.word('space')}?`, message: 'Everything in it goes.', action: 'Remove', kind: 'final' }) : true),
    onChanged: () => { loadAsks(); loadChanges(); loadLog(false); },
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
    $('[data-agent-changes-hint]').textContent = `A change can be undone for ${days} days. Undoing a change puts back what was there.`;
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
    limitsBox.hidden = !serverLimits || !agent;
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
    const lines = usedToday ? [leftText('Reads left today', { perDay: now.reads.perDay, usedToday: usedToday.reads }), leftText('Writes left today', { perDay: now.writes.perDay, usedToday: usedToday.writes })].filter(Boolean) : [];
    $('[data-agent-left]').replaceChildren(...lines.map((t) => make('li', '', t)));
  }
  async function loadServerLimits() {
    const key = agent.key;
    let got = null;
    // Only an owner reads the server's numbers (mayRoles is true for owners and false on a person's own page): a member's page does not ask.
    if (mayRoles) { try { got = (await ctx.api('GET', '/api/settings')).settings; } catch { /* not an owner's to read: no panel */ } }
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

  // Spaces it works in (plan-agent-owners.md, decision 3): a switch for each space its person is in, which puts the agent in it or
  // takes it off. The server decides (only a space the person is a member of); its refusal is shown as it says it.
  const spaceStatus = () => $('[data-agent-spaces-status]');
  let spaceList = [];
  const isMine = () => Boolean(agent && ctx.meKey && agent.onBehalfOf === ctx.meKey);
  function paintSpaces() {
    const box = $('[data-agent-space-list]');
    const person = agent ? agent.onBehalfOf : '';
    // The person's spaces, and any the agent is still in after its person left (so it can be taken off).
    const rows = spaceList.filter((r) => !r.isLobby && !r.closed && Array.isArray(r.members) && (r.members.includes(person) || r.members.includes(agent.key)));
    const spaces = ctx.word('space', { many: true });
    $('[data-agent-spaces-hint]').textContent = isMine() ? `It works only in the ${spaces} you tick, and only where you are ${ctx.word('member', { a: true })}.` : `It works only in the ${spaces} you tick, and only where ${who() || 'its person'} is ${ctx.word('member', { a: true })}.`;
    const empty = $('[data-agent-spaces-empty]');
    empty.textContent = isMine() ? `You are not in any ${ctx.word('space')} yet.` : `${who() || 'Its person'} is not in any ${ctx.word('space')} yet.`;
    empty.hidden = rows.length > 0;
    box.replaceChildren(...rows.map((r) => {
      const inIt = r.members.includes(agent.key);
      const here = (r.agentsHere || []).find((a) => a.key === agent.key);
      const row = make('label', 'sdk-choice-row agent-space');
      const text = make('span', 'sdk-choice-text');
      text.append(make('span', 'sdk-choice-label', r.name));
      const why = inIt && here && here.working === false && agent.off !== true
        ? (r.agentsOff === true ? `This ${ctx.word('space')} does not let agents work in it.` : r.members.includes(person) ? '' : `${who() || 'Its person'} is not in it, so it does not work here.`)
        : '';
      if (why) text.append(make('span', 'hint', why));
      const input = make('input', 'sdk-switch');
      input.type = 'checkbox';
      input.setAttribute('role', 'switch');
      input.checked = inIt;
      input.dataset.agentSpace = r.id;
      row.append(text, input);
      return row;
    }));
  }
  async function loadSpaces() {
    if (!agent || agent.kind === 'setup') return;
    const key = agent.key;
    let list;
    try { list = (await ctx.api('GET', '/api/spaces')).spaces || []; } catch (err) { ctx.say(spaceStatus(), err.message, true); return; }
    if (!agent || agent.key !== key) return;
    spaceList = list;
    paintSpaces();
  }
  $('[data-agent-space-list]').addEventListener('change', async (event) => {
    const input = event.target.closest('input[data-agent-space]');
    if (!input || !agent) return;
    const on = input.checked;
    input.disabled = true;
    ctx.say(spaceStatus(), '');
    try {
      await ctx.api('PATCH', `/api/users/${encodeURIComponent(agent.key)}/spaces/${encodeURIComponent(input.dataset.agentSpace)}`, { member: on });
      ctx.say(spaceStatus(), on ? 'Added' : 'Taken off');
    } catch (err) {
      input.checked = !on; // refused: as it was, with the server's sentence
      ctx.say(spaceStatus(), err.message, true);
    }
    input.disabled = false;
    await loadSpaces();
    if (guide && agent) memberOf().then((names) => { if (guide && agent) guide.setSpaces(names); }).catch(() => {});
    input.focus?.();
  });

  // The lifetimes this person may choose (the server's rule: an owner's own agent has all of them, a person's tool 30, 60 or 90 days).
  function paintLifetimes() {
    const allowed = ctx.lifetimes ? ctx.lifetimes(agent) : null;
    const options = LIFETIME_OPTIONS.filter(([id]) => !allowed || allowed.includes(id));
    $('[data-agent-lifetime]').replaceChildren(...options.map(([id, text]) => { const o = make('option', '', text); o.value = id; return o; }));
    resetLifetime();
  }

  // The choice remembers nothing: 30 days each time.
  const resetLifetime = () => { const pick = $('[data-agent-lifetime]'); pick.value = [...pick.options].some((o) => o.value === '30d') ? '30d' : (pick.options[0] || {}).value || ''; $('[data-agent-never]').hidden = true; };
  $('[data-agent-lifetime]').addEventListener('change', (event) => { $('[data-agent-never]').hidden = event.target.value !== 'never'; });

  async function make_() {
    $('[data-agent="make"]').disabled = true;
    try {
      const made = await ctx.api('POST', `/api/users/${encodeURIComponent(agent.key)}/token`, { expires: $('[data-agent-lifetime]').value });
      resetLifetime();
      await loadToken();
      paint();
      await showToken({ token: made.token, lifetime: made.lifetime, expiresAt: made.expiresAt, agent, person: who(), hour12: ctx.hour12(), poll: useNow, ...spaceHint() });
      await loadToken();
      paint();
      loadLog(false);
    } catch (err) {
      speak(err.message, true);
    } finally {
      $('[data-agent="make"]').disabled = false;
    }
  }

  document.querySelector('#agent-page').addEventListener('click', async (event) => {
    const button = event.target.closest('[data-agent]');
    if (!button || !agent) return;
    const what = button.dataset.agent;
    try {
      if (what === 'make') await make_();
      else if (what === 'revoke') {
        const ending = Boolean(connection);
        if (!await confirmDialog(ending
          ? { title: `End the connection of ${label()}?`, message: `It stops working at once. ${connection.app} can connect again from its own sign-in.`, action: 'End connection', kind: 'destructive' }
          : { title: `Revoke the token of ${label()}?`, message: 'It stops working at once. You can make a new one.', action: 'Revoke', kind: 'destructive' })) return;
        await ctx.api('DELETE', `/api/users/${encodeURIComponent(agent.key)}/token`);
        token = null;
        connection = null;
        paint();
        speak(ending ? 'Connection ended' : 'Token revoked');
        loadLog(false);
      } else if (what === 'off') {
        const { user } = await ctx.api('PATCH', `/api/users/${encodeURIComponent(agent.key)}`, { off: agent.off !== true });
        agent = { ...agent, ...user };
        ctx.onChanged(agent);
        paint();
        speak(agent.off ? 'Turned off' : 'Turned on');
        loadLog(false);
      } else if (what === 'limits-save') await saveLimits();
      else if (what === 'limits-clear') await sendLimits(null);
      else if (what === 'delete') {
        if (!await confirmDialog({ title: `Delete ${label()}?`, message: 'Its token stops working. What it added keeps its name.', action: 'Delete', kind: 'final', typed: String(agent.displayName || agent.key) })) return;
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
        paint();
        speak('Saved');
      }
    } catch (err) {
      if (what !== 'make') speak(err.message, true);
    }
  });
  $('[data-agent-name]').addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); $('[data-agent="rename"]').click(); } });
  $('[data-agent-name]').maxLength = MAX_NAME;

  return {
    async open(user) {
      agent = { ...user };
      paintLifetimes();
      spaceList = [];
      $('[data-agent-space-list]').replaceChildren();
      $('[data-agent-spaces-empty]').hidden = true;
      ctx.say(spaceStatus(), '');
      token = null;
      connection = null;
      oldest = null;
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
      await Promise.all([loadLog(false), loadAsks(), loadChanges(), loadServerLimits(), loadSpaces()]);
    },
    close() { stopPolling(); agent = null; token = null; connection = null; guide = null; changeLimits = null; serverLimits = null; usedToday = null; },
  };
}
