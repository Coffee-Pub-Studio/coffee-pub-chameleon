// Adding an agent, and connecting one again (Thomas, 2026-12-31, issue #2112): the pieces Manage > Agents, Profile > Connections and an
// agent's page (agent-page.js) share, so an owner and a member get the same flow.
//   connectFirst      Profile > Connections with no agents yet: a written example and a row for each app (agent-apps.js).
//   mountAgentAdd     Add agent: "What are you connecting?", then only what that choice needs. An app that signs in needs "Which app?" and
//                     that app's steps, nothing else: its name, spaces and lifetime are set on the approval page (connect-app.js), and it is there once
//                     the person presses Allow. Anything else makes the agent and its token in one step, with Make token.
//   showToken         the window with the token, shown once, and the steps of the chosen way only.
//   reconnectDialog   Reconnect: a new token after a warning, or how to sign in again from inside the app.
//   createWorks       the spaces an agent works in, ticked by its person (the token window and the agent's page).
//
// Text only, everywhere: every value from the API goes in through textContent, never as markup.
import { confirmDialog } from '/confirm.js';
import { environmentName } from '/brand.js';
import { agentName, showsAsText } from '/agent-name.js';
import { heldSentence, fullSentence } from '/agents-on.js';
import { APPS, appOf, reachable, NEEDS_INTERNET } from '/agent-apps.js';

const MAX_NAME = 40;
const POLL_MS = 10000; // how often the window's status line asks

export const make = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
};
export const dayText = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
};

// How long a token or a sign-in lasts, and its end, in plain words. `expiresAt` is null for one that never ends.
const LIFETIME_WORDS = { '30d': '30 days', '60d': '60 days', '90d': '90 days', '1y': '1 year' };
export const lifetimeText = (lifetime, expiresAt) => {
  if (lifetime === 'never' || expiresAt === null || expiresAt === undefined) return 'Never expires.';
  const day = dayText(expiresAt);
  const span = LIFETIME_WORDS[lifetime];
  return span && day ? `Works for ${span}, until ${day}.` : day ? `Works until ${day}.` : span ? `Works for ${span}.` : '';
};
// The token window's line: "Ends Jan 19, 2027." or "Never expires." (only for a token made to never end).
export const tokenEndsText = (lifetime, expiresAt) => {
  if (lifetime === 'never' && expiresAt === null) return 'Never expires.';
  const day = dayText(expiresAt);
  return day ? `Ends ${day}.` : '';
};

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

// What an agent's token goes into, with this server's address (the page's own origin, right in every environment).
export const connectCommand = (origin, token) => `claude mcp add --transport http chameleon ${origin}/mcp --header "Authorization: Bearer ${token}"`;
// An app with a form for a Streamable HTTP MCP server and a "Bearer token env var" field: the field takes the NAME of a variable
// that holds the token. The three commands set it on the person's computer.
export const ENV_VAR_NAME = 'CHAMELEON_TOKEN';
export const envCommands = (token, name = ENV_VAR_NAME) => ({
  windows: `setx ${name} "${token}"`,
  macos: `echo 'export ${name}="${token}"' >> ~/.zshrc`,
  linux: `echo 'export ${name}="${token}"' >> ~/.bashrc`,
});
export const connectJson = (origin, token) => JSON.stringify({ mcpServers: { chameleon: { type: 'http', url: `${origin}/mcp`, headers: { Authorization: `Bearer ${token}` } } } }, null, 2);

export const firstQuestion = (spacesWord) => `Use the chameleon tools. Which ${spacesWord} can you see, and what is in the to-do list?`;
export const setupFirstQuestion = (spaceWord) => `Use the chameleon tools. Which templates can you use to make ${/^[aeiou]/i.test(spaceWord) ? 'an' : 'a'} ${spaceWord}?`;

// What a person connects. Signing in needs no token; each of the others is a token with its own steps, and a name to start from.
export const ROUTES = [
  { id: 'signin', label: 'An app that signs in (Claude, Codex, etc.)' },
  { id: 'code', label: 'Claude Code', name: 'Claude', where: 'This runs in a terminal on your own computer. Put the token only there, never in a chat.' },
  { id: 'form', label: 'Codex or another app with a form', name: 'Codex', where: "Put the token only in the app's own form, never in a chat." },
  { id: 'script', label: 'A script or other tool', name: 'Script', where: "Put the token only in your tool's own settings, never in a chat." },
];
const routeOf = (id) => ROUTES.find((r) => r.id === id) || ROUTES[0];

const field = (label, control, ...under) => { const l = make('label', 'sdk-field'); l.append(make('span', 'sdk-label', label), control, ...under); return l; };
function selectOf(options, value) {
  const s = make('select');
  s.autocomplete = 'off'; // a reload starts again, whatever the browser remembers
  for (const [v, text] of options) { const o = make('option', '', text); o.value = v; s.append(o); }
  if (value !== undefined) s.value = value;
  return s;
}
const routeSelect = (ids, value) => { const s = selectOf(ids.map((id) => [id, id ? routeOf(id).label : 'Choose one']), value); s.dataset.agentRoute = ''; return s; };
// "How long should it work?": 30 days each time, never what was chosen before. A year and never are for owners and the admin (the
// server refuses them to anyone else).
function lifetimeField(owner) {
  const life = selectOf([['30d', '30 days (recommended)'], ['60d', '60 days'], ['90d', '90 days'], ...(owner ? [['1y', '1 year'], ['never', 'Never expires']] : [])], '30d');
  life.dataset.agentLifetime = '';
  const never = make('span', 'sdk-hint', 'Keep a lasting token secret, and reconnect if it leaks.');
  never.dataset.agentNever = '';
  never.hidden = true;
  life.addEventListener('change', () => { never.hidden = life.value !== 'never'; });
  return { el: field('How long should it work?', life, never), value: () => life.value };
}

// Writes `text` to the clipboard and says so; with no clipboard, `box` is selected to be copied by hand.
async function copyFrom(box, text, status) {
  try {
    await navigator.clipboard.writeText(text);
    status.textContent = 'Copied';
    return true;
  } catch {
    const range = document.createRange();
    range.selectNodeContents(box);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    status.textContent = 'Select and copy it by hand';
    return false;
  }
}
// A value to copy: the label above, the value in a box and a Copy button beside it (below it on a narrow screen). `onCopy(text)` is
// told when it was copied.
export function copyBlock(label, text, onCopy = () => {}) {
  const wrap = make('div', 'agent-copy');
  const box = make('code', 'key agent-copy-text', text);
  box.tabIndex = 0;
  const row = make('div', 'agent-copy-line');
  const btn = make('button', 'btn btn-small', 'Copy');
  btn.type = 'button';
  btn.setAttribute('aria-label', `Copy ${label}`);
  const status = make('span', 'status');
  status.setAttribute('role', 'status');
  btn.addEventListener('click', async () => { if (await copyFrom(box, text, status)) onCopy(text); });
  row.append(box, btn);
  wrap.append(make('p', 'hint', label), row, status);
  return wrap;
}
function steps(...items) {
  const ol = make('ol', 'agent-steps');
  for (const item of items.filter(Boolean)) { const [text, ...more] = [].concat(item); const li = make('li'); li.append(make('span', '', text), ...more); ol.append(li); }
  return ol;
}
// The connector address: an agent's own, /mcp/<id>, when `id` is given (an app can add each address once, so each agent has
// its own), else the plain one a token works on.
export const mcpAddress = (id) => `${location.origin}/mcp${id ? `/${id}` : ''}`;
// A fresh id for a new address. Nothing is stored until Allow is pressed on the page it opens.
const ADDRESS_LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
const newAddress = () => [...crypto.getRandomValues(new Uint8Array(6))].map((n) => ADDRESS_LETTERS[n % ADDRESS_LETTERS.length]).join('');

// The steps that put a token into the chosen way in, and what the agent is asked first. `works` is the spaces to tick, step 1 (none
// for a set-up agent, which works only in the spaces it makes).
function tokenSteps(route, { token, word, setup, works, onCopy }) {
  const copy = (label, text) => copyBlock(label, text, onCopy);
  const el = make('div', 'agent-route');
  el.dataset.agentRouteView = route;
  const first = works && [`Choose the ${word('space', { many: true })} it works in. It sees nothing until you tick one.`, works];
  const header = `Bearer ${token}`;
  if (route === 'form') {
    const cmds = envCommands(token);
    const safer = make('details', 'agent-file');
    safer.append(make('summary', '', 'Keep the token out of the settings file'), make('p', 'hint', 'Use these steps instead of the header steps above. Same form, same Name and URL.'), steps(
      ['Leave Headers empty. In Bearer token env var, type this name, not the token.', copy('Variable name', ENV_VAR_NAME)],
      ['On your computer, set that variable to the token. Pick your system, paste it in a terminal and press Enter.', copy('Windows (PowerShell)', cmds.windows), copy('macOS (Terminal)', cmds.macos), copy('Linux (shell)', cmds.linux)],
      'Quit the app and open it again, because it reads variables only when it starts. Then save the server.',
    ));
    el.append(steps(
      first,
      'In Codex, open Settings, then MCP servers, then Add server, and choose Streamable HTTP. Other apps have the same form.',
      ['Type this in Name.', copy('Name', 'chameleon')],
      ['Paste this in URL.', copy('URL', mcpAddress())],
      ['Under Headers, choose Add header. Type this in the header name.', copy('Header name', 'Authorization')],
      ['Paste this in the header value.', copy('Header value', header)],
      'Save, then select Restart.',
    ), safer);
  } else if (route === 'script') {
    el.append(steps(
      first,
      ['Send your requests to this address.', copy('Address', mcpAddress())],
      ['Add this header to every request.', copy('Header name', 'Authorization'), copy('Header value', header)],
    ));
    return el; // a script is not asked anything
  } else {
    const file = make('details', 'agent-file');
    file.append(make('summary', '', 'Use a project file instead'), make('p', 'hint', 'Save this as .mcp.json in the folder you work in, then start the app there. Or add --scope user to the command to use it in every folder.'), copy('.mcp.json', connectJson(location.origin, token)));
    el.append(steps(
      first,
      ['Copy the command.', copy('Command', connectCommand(location.origin, token))],
      'Open a terminal on your computer, paste it and press Enter.',
      ['Start the app.', copy('Start command', 'claude')],
    ), file);
  }
  el.append(make('h3', 'agent-connect-sub', 'Then ask it'), copy('First question', setup ? setupFirstQuestion(word('space')) : firstQuestion(word('space', { many: true }))));
  return el;
}
// The steps for one app that signs in (`app`, of agent-apps.js). Nothing of an agent is made here.
function appSteps(app, { word, address, environment }) {
  const el = make('div', 'agent-route');
  el.dataset.agentRouteView = 'signin';
  el.dataset.agentAppView = app.id;
  if (!reachable(app, location)) {
    el.append(make('p', '', `${NEEDS_INTERNET}. ${app.name} connects from its own servers, and can't reach ${location.host}.`));
    return el;
  }
  const at = { address: mcpAddress(address), environment };
  const openLink = ([label, href]) => {
    const row = make('div', 'row');
    const a = make('a', 'btn btn-primary btn-small', label);
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    row.append(a);
    return row;
  };
  const spaces = word('space', { many: true });
  el.append(steps(
    ...app.steps(at).map(({ text, open, copy }) => [text, ...(open ? [openLink(open)] : []), ...(copy ? [copyBlock(...copy)] : [])]),
    `Press Allow on the page that opens. You name the agent and choose its ${spaces} there.`,
    ['Then ask it:', copyBlock('First question', firstQuestion(spaces))],
  ));
  if (app.more) {
    const { summary, copies } = app.more(at);
    const more = make('details', 'agent-file');
    more.append(make('summary', '', summary), ...copies.map((c) => copyBlock(...c)));
    el.append(more);
  }
  if (app.hint) el.append(make('p', 'hint', app.hint));
  el.append(make('p', 'hint', 'Nothing is added until you press Allow.'));
  return el;
}

// Profile > Connections while the person has no agents: fills `example` (an .sdk-card) with a written question and answer, the same for
// everyone and nothing read, and `list` (an .sdk-list) with a row for each app. `hrefOf(app id)` is Add agent with that app chosen; an app
// that can't reach this server says so and opens nothing.
export function connectFirst(example, list, { word, hrefOf }) {
  example.replaceChildren(
    make('p', 'sdk-card-sub', 'Example'),
    make('p', 'sdk-card-title', `What is still to do in our ${word('space')}?`),
    make('p', 'sdk-card-body', 'Two tasks are open: book the venue and send the invitations. In Chat, Mia asked if Friday still works.'),
  );
  list.replaceChildren(...APPS.map((app) => {
    const can = reachable(app, location);
    const row = make('div', 'sdk-row');
    row.dataset.agentApp = app.id;
    const title = make('span', 'sdk-row-title', can ? undefined : app.name);
    const main = make('span', 'sdk-row-main');
    main.append(title, make('span', 'sdk-row-sub', can ? app.sub : NEEDS_INTERNET));
    row.append(main);
    if (can) {
      const a = make('a', 'sdk-open', app.name);
      a.href = hrefOf(app.id);
      title.append(a);
      const meta = make('span', 'sdk-row-meta');
      const mark = make('i', 'fa-solid fa-chevron-right');
      mark.setAttribute('aria-hidden', 'true');
      meta.append(mark);
      row.append(meta);
    }
    const li = make('li');
    li.append(row);
    return li;
  }));
}

// The spaces an agent works in, in `box`: its person ticks the ones they are in, each saved at once; anyone else (`mine()` false) reads
// the names. A space that refuses agents can't be ticked; one already ticked keeps its tick (its place is kept) and says it is off for
// now. `ctx` is the page's { api, say, word, me }. `onUser(user)` is told of a saved change. Returns { load(), reset() }; load() answers
// the names of the spaces it is in.
export function createWorks({ ctx, box, status, agent, mine = () => true, onUser = () => {} }) {
  let drawn = '';
  function paint(list) {
    const { key } = agent();
    const own = mine();
    const rows = list.filter((r) => r.members.includes(own ? ctx.me().key : key));
    const one = JSON.stringify([key, own, rows.map((r) => [r.id, r.name, r.agentsOff === true, r.members.includes(key)])]);
    if (one === drawn) return; // the page asks every few seconds: a redraw would take the keyboard off a row
    drawn = one;
    if (!rows.length) {
      box.replaceChildren(make('p', 'sdk-empty-line', own ? `You are not in ${ctx.word('space', { a: true })} yet.` : `Not in any ${ctx.word('space')} yet.`));
      return;
    }
    box.replaceChildren(...rows.map((r) => {
      const on = r.members.includes(key);
      const off = r.agentsOff === true;
      const text = make('span', 'sdk-choice-text');
      text.append(make('span', 'sdk-choice-label', r.name));
      if (off) text.append(make('span', 'sdk-choice-desc', on ? `Off here for now: ${r.name} doesn't let agents work in it.` : `Agents are off in ${r.name}.`));
      if (!own) { const p = make('p', 'agent-works-in'); p.append(text); return p; }
      const row = make('label', 'sdk-choice-row');
      const input = make('input');
      input.type = 'checkbox';
      input.checked = on;
      input.disabled = off && !on;
      input.dataset.agentSpace = r.id;
      row.append(input, text);
      return row;
    }));
  }
  async function load() {
    const now = agent();
    if (!now || now.kind === 'setup') return [];
    const list = ((await ctx.api('GET', '/api/spaces')).spaces || []).filter((r) => Array.isArray(r.members));
    if (!agent() || agent().key !== now.key) return [];
    paint(list);
    return list.filter((r) => r.members.includes(now.key)).map((r) => r.name);
  }
  box.addEventListener('change', async (event) => {
    const input = event.target.closest('[data-agent-space]');
    if (!input || !agent()) return;
    const { key } = agent();
    const id = input.dataset.agentSpace;
    input.disabled = true;
    try {
      const { user } = input.checked
        ? await ctx.api('PATCH', `/api/users/${encodeURIComponent(key)}/spaces/${encodeURIComponent(id)}`, { member: true })
        : await ctx.api('DELETE', `/api/spaces/${encodeURIComponent(id)}/members/${encodeURIComponent(key)}`);
      if (!agent() || agent().key !== key) return;
      onUser(user);
      ctx.say(status, 'Saved');
    } catch (err) {
      ctx.say(status, err.message, true);
    }
    // Read again either way: a refusal puts the tick back, and a space may have turned agents off since.
    drawn = '';
    try { await load(); } catch { input.disabled = false; }
    box.querySelector(`[data-agent-space="${CSS.escape(id)}"]`)?.focus();
  });
  return { load, reset() { drawn = ''; box.replaceChildren(); ctx.say(status, ''); } };
}

// Asks before the page goes while `on()`: a token shown once would be lost with it. Returns what takes it off again.
function warnOnLeaving(on) {
  const ask = (e) => { if (on()) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', ask);
  return () => window.removeEventListener('beforeunload', ask);
}

// The token, once: a window with the token in a box and Copy, whether it has been used yet, and the steps of the chosen way only. The
// only place the token is ever on a page. Closing it uncopied asks first, and leaving the page warns. `made` is the server's answer
// ({ token, lifetime, expiresAt }), `title` what the window is called. Resolves when it is closed.
export async function showToken(ctx, { made, agent, route, title }) {
  let copied = false;
  let mine = null; // this token's id: once another has taken its place, the window says so
  const word = ctx.word;
  const setup = agent.kind === 'setup';
  const body = make('div', 'agent-token');
  const box = make('code', 'key agent-token-value', made.token);
  box.tabIndex = 0;
  const row = make('div', 'row');
  const copy = make('button', 'btn btn-small', 'Copy');
  copy.type = 'button';
  copy.dataset.agent = 'copy';
  copy.dataset.focus = '';
  const status = make('span', 'status');
  status.setAttribute('role', 'status');
  row.append(copy, status);
  // When this token ends, from the server's answer, never the choice on screen.
  const ends = make('p', 'hint', tokenEndsText(made.lifetime, made.expiresAt));
  ends.dataset.agentTokenEnds = '';
  const live = make('p', 'agent-connected');
  live.setAttribute('role', 'status');
  live.dataset.agentConnected = '';
  const chip = make('span', 'sdk-status', 'Not used yet');
  live.append(chip);
  const worksBox = make('div', 'agent-works');
  worksBox.setAttribute('role', 'group');
  worksBox.setAttribute('aria-label', 'Works in');
  const worksStatus = make('p', 'status');
  worksStatus.setAttribute('role', 'status');
  const works = setup ? null : createWorks({ ctx, box: worksBox, status: worksStatus, agent: () => agent, onUser: (user) => ctx.onChanged && ctx.onChanged(user) });
  const ticks = make('div');
  ticks.append(worksBox, worksStatus);
  const onCopy = (text) => { if (text.includes(made.token)) copied = true; };
  body.append(box, row, ends, live, make('p', 'hint', routeOf(route).where), tokenSteps(route, { token: made.token, word, setup, works: setup ? null : ticks, onCopy }));
  copy.addEventListener('click', async () => { if (await copyFrom(box, made.token, status)) copied = true; });
  body.addEventListener('copy', () => { if (String(window.getSelection()).includes(made.token)) copied = true; }); // selected and copied by hand

  const refresh = async () => {
    try {
      const { token: now } = await ctx.api('GET', `/api/users/${encodeURIComponent(agent.key)}/token`);
      mine ??= now && now.id;
      const gone = !now || now.id !== mine;
      const ago = !gone && now.lastUsedAt ? agoText(now.lastUsedAt) : '';
      chip.textContent = gone ? 'This token has ended' : ago ? `Connected, ${ago}` : 'Not used yet';
      chip.dataset.tone = gone ? 'danger' : ago ? 'ok' : '';
    } catch { /* the line keeps what it said */ }
  };
  if (works) works.load().catch((err) => ctx.say(worksStatus, err.message, true));
  refresh();
  const timer = setInterval(() => { if (!document.hidden) refresh(); }, POLL_MS);
  const letGo = warnOnLeaving(() => !copied);
  try {
    const closed = confirmDialog({
      title, message: 'Copy the token now. It is shown once.', body, action: 'Done', single: true,
      guard: () => copied || confirmDialog({ title: 'Close without copying?', message: "The token can't be shown again. To get a new one you would have to reconnect.", action: 'Close', cancel: 'Go back', kind: 'destructive' }),
    });
    const dlg = body.closest('dialog');
    dlg.classList.add('agent-token-dialog');
    dlg.querySelector('[data-ok]').dataset.agent = 'token-done';
    await closed;
  } finally {
    clearInterval(timer);
    letGo();
  }
}

// Reconnect, for an agent's own person. `wayIn` is 'token', 'connection' or '' (it has neither now: the person says which it will be).
// `app` is the name of the app that signed in. A token's dialog makes the new one, whose window follows; an app is connected again only
// from inside itself, so its dialog says how. Resolves true when a new token was made.
export async function reconnectDialog(ctx, { agent, wayIn, app = '', address = null }) {
  const name = agentName(agent);
  // Its own address; an app that signed in on the plain one keeps that; with no way in by sign-in yet, a fresh one.
  const at = mcpAddress(address || (wayIn === 'connection' ? null : newAddress()));
  const how = [`Do this from inside the app. ${app ? `In ${app}, connect` : 'Connect'} again. On the page that opens, choose ${name} under Connect as.`, ...(wayIn ? ['The old connection stops when you press Allow there.'] : [])];
  if (wayIn === 'connection') {
    await confirmDialog({ title: `Reconnect ${name}?`, message: how.join('\n\n'), body: copyBlock('Address', at), action: 'Close', single: true });
    return false;
  }
  const body = make('div', 'agent-reconnect');
  const pick = routeSelect(ROUTES.map((r) => r.id).filter((id) => !wayIn || id !== 'signin'), wayIn ? 'code' : 'signin');
  pick.dataset.focus = ''; // not the button that ends the old connection
  const life = lifetimeField(ctx.owner());
  const inside = make('div');
  inside.append(...how.map((t) => make('p', '', t)), copyBlock('Address', at));
  body.append(field('What are you connecting?', pick), life.el, inside);
  let made = null;
  const asked = confirmDialog({
    title: `Reconnect ${name}?`, message: wayIn ? 'The old connection stops at once. You get a new token to paste.' : '', body, action: 'Make new token',
    run: async () => {
      const letGo = warnOnLeaving(() => true); // the old token may be gone already, and the new one is not shown yet
      try { made = await ctx.api('POST', `/api/users/${encodeURIComponent(agent.key)}/token`, { expires: life.value() }); } finally { letGo(); }
    },
  });
  const ok = body.closest('dialog').querySelector('[data-ok]');
  const paint = () => { const signin = pick.value === 'signin'; life.el.hidden = signin; inside.hidden = !signin; ok.hidden = signin; };
  pick.addEventListener('change', paint);
  paint();
  await asked;
  if (!made) return false;
  await showToken(ctx, { made, agent, route: pick.value, title: `New token for ${name}` });
  return true;
}

// Add agent, drawn into the box in `root` in place of the page's list. `ctx`: { api, say, word, me() ({ key, displayName }), owner(), setup()
// (whether a set-up agent may be made here), back ({ href, label }), onMade(user) (it is there: the list shows it), onDone(user) (the
// token window was closed: its page), onChanged(user) }. Returns { open(app), close() }; `app` is the id of an app
// of agent-apps.js to start with.
export function mountAgentAdd(root, ctx) {
  let asked = 0; // a later open or close ends one still reading
  let mine = null; // GET /api/me's user: their own agents, for the "Shows as" line
  let busy = false;
  const back = make('p', 'manage-back');
  const link = make('a', '', `\u2190 ${ctx.back.label}`);
  link.href = ctx.back.href;
  link.dataset.agentAddBack = '';
  back.append(link);
  const form = make('form', 'agent-add');
  form.autocomplete = 'off';
  root.firstElementChild.replaceChildren(back, make('h2', '', 'Add agent'), form);

  function paint(full, app) {
    const setup = ctx.setup();
    const chosen = routeSelect(['', ...ROUTES.map((r) => r.id).filter((id) => !full || id !== 'signin')], '');
    const rest = make('div', 'agent-add-rest');
    form.replaceChildren(...(full ? [make('p', 'hint', full)] : []), field('What are you connecting?', chosen), rest);
    const address = newAddress(); // one for as long as the form is up
    let typed = null; // the name as the person typed it, kept over a change of the choice above
    chosen.addEventListener('change', () => {
      if (!chosen.value) { rest.replaceChildren(); return; }
      if (chosen.value === 'signin') {
        const which = selectOf(APPS.map((a) => [a.id, a.name]), (app || APPS[0]).id);
        which.dataset.agentApp = '';
        const stepsNow = () => appSteps(appOf(which.value), { word: ctx.word, address, environment: environmentName() });
        which.addEventListener('change', () => { app = appOf(which.value); rest.lastElementChild.replaceWith(stepsNow()); });
        rest.replaceChildren(field('Which app?', which), stepsNow());
        return;
      }
      const route = routeOf(chosen.value);
      const name = make('input');
      name.type = 'text';
      name.maxLength = MAX_NAME;
      name.autocomplete = 'off';
      name.value = typed ?? route.name;
      name.dataset.agentNewName = '';
      const shows = make('span', 'sdk-hint');
      shows.dataset.agentNewShows = '';
      const spaces = ctx.word('space', { many: true });
      const kind = selectOf([...(full ? [] : [['agent', `Works in ${spaces}`]]), ['setup', `Sets up ${spaces}`]]);
      kind.dataset.agentKind = '';
      const kindNow = () => (setup && kind.value === 'setup' ? 'setup' : '');
      const nameNow = () => name.value.trim() || route.name;
      const paintShows = () => { shows.textContent = showsAsText(nameNow(), { person: { key: mine.key, name: mine.displayName }, taken: (mine.agents || []).map((a) => a.name), kind: kindNow() }); };
      name.addEventListener('input', () => { typed = name.value; paintShows(); });
      kind.addEventListener('change', paintShows);
      paintShows();
      const life = lifetimeField(ctx.owner());
      const buttons = make('div', 'row');
      const go = make('button', 'btn btn-primary btn-small', 'Make token');
      go.type = 'submit';
      go.dataset.agent = 'make';
      const cancel = make('a', 'btn btn-quiet btn-small', 'Cancel');
      cancel.href = ctx.back.href;
      buttons.append(go, cancel);
      const error = make('p', 'status error');
      error.setAttribute('role', 'alert');
      error.dataset.agentAddError = '';
      error.hidden = true;
      rest.replaceChildren(field('Name', name, shows), ...(setup ? [field('What it does', kind)] : []), life.el, buttons, error, make('p', 'hint', 'Nothing is added until you press Make token.'));
      form.onsubmit = async (event) => {
        event.preventDefault();
        if (busy) return; // a second press while the first is on its way makes nothing
        busy = true;
        go.disabled = true;
        error.hidden = true;
        const letGo = warnOnLeaving(() => busy);
        try {
          const made = await ctx.api('POST', '/api/users', { agent: true, displayName: nameNow(), expires: life.value(), ...(kindNow() ? { kind: 'setup' } : {}) });
          busy = false;
          ctx.onMade(made.user);
          await showToken(ctx, { made, agent: made.user, route: route.id, title: `${agentName(made.user)} is added` });
          ctx.onDone(made.user);
        } catch (err) { // as many as one person may have, too many this hour, a refused name, agents off since: the server's sentence
          error.textContent = err.message;
          error.hidden = false;
        } finally {
          busy = false;
          go.disabled = false;
          letGo();
        }
      };
    });
    form.onsubmit = (event) => event.preventDefault();
    if (app && !full) {
      chosen.value = 'signin';
      chosen.dispatchEvent(new Event('change'));
      rest.querySelector('[data-agent-app]').focus();
    } else chosen.focus();
  }
  return {
    async open(app = '') {
      const now = ++asked;
      form.replaceChildren();
      let got;
      try { got = await ctx.api('GET', '/api/me'); } catch (err) {
        if (now === asked) form.replaceChildren(make('p', 'status error', err.message));
        return;
      }
      if (now !== asked) return;
      mine = got.user;
      const full = (mine.agents || []).length >= got.agentsPerPerson ? fullSentence : '';
      const no = !got.agentsOn ? `Agents are off in this ${ctx.word('environment')}.` : mine.agentsOff === true ? heldSentence(ctx.word) : full && !ctx.setup() ? full : '';
      if (no) { const p = make('p', '', no); p.dataset.agentAddNo = ''; form.replaceChildren(p); return; }
      paint(full, appOf(app));
    },
    close() { asked += 1; form.replaceChildren(); },
  };
}
