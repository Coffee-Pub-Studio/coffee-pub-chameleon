// The server log's list (documentation/plans/plan-server-log.md, section 9): the host console's Log section draws it now, and an
// owner's Log tab in Manage draws the same list with the same code (step 4), so a fix lands once.
//
// mountServerLog(root, options) draws, inside `root`: which log (a native <select>, only when `logs` is given), the level as one
// segmented switch (All | Problems | Errors | Warnings; Problems is warn and error), the area (a native <select>), a search (a
// line's reference, reason, route or account key; "Reference: K7Q2MX" as a page shows it works too), the count (read out),
// Refresh and Copy for support, then the lines as an .sdk-table, newest first, 100 at a time with More. Each row's "..." menu has
// Copy this line. The filters run on the server (GET <url>?log=&area=&level=&q=&before=), so More keeps them.
//
// Options: { api(method, url), url, logs: [{ value, label, group? }] | null, word(key, form), envName(slug), whoName(key), product,
// version, idPrefix, menu(trigger, items), note(text, kind) }. whoName answers a person's name for an account key, or '': given
// (an owner's Log tab in Manage), a line shows the name with the role and key under it; without it (the host console), the key
// and role. Answers { show(), refresh(), setLogs(logs), setProduct(name, version) }: show() reads the log the first time it is
// shown, refresh() reads it again from the newest line.
//
// Copy for support copies the lines shown (at most 500) as plain text, one a line, each its time then the line as the server
// says it on its own output (consoleLine, the same words as ServerLog.say in server/server-log.js; tools/check-server-log-page.mjs
// holds the two equal), after a first line naming the product, the version and the filter. The server took every secret out of a
// line before it was written; nothing is added here. Every value from the server goes into the page as text, never as markup.

// Each area's code name and the word beside it; the modules area reads the environment's word for modules (word()).
export const AREAS = Object.freeze([
  ['github', 'GitHub'], ['signin', 'Sign-in'], ['refused', 'Refused'], ['server', 'Server'],
  ['modules', null], ['storage', 'Storage'], ['startup', 'Start'], ['page', 'Page'],
]);
export const LEVELS = Object.freeze([
  ['', 'All'], ['problems', 'Problems'], ['error', 'Errors'], ['warn', 'Warnings'],
]);
const LEVEL_CHIP = { error: ['danger', 'Error'], warn: ['warn', 'Warning'], info: ['', 'Info'] };
const COPY_MAX = 500;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const plainWord = (key, { many = false, cap = false } = {}) => { const w = many ? `${key}s` : key; return cap ? w[0].toUpperCase() + w.slice(1) : w; };
const areaWord = (id, word = plainWord) => { const found = AREAS.find(([a]) => a === id); return !found ? String(id || '') : found[1] || word('module', { many: true, cap: true }); };

// One line as the server says it on its own output (ServerLog.say): "[env] area level REF: reason detail (status) METHOD route
// in space by who (role) from addr (N more like it before)".
export function consoleLine(line) {
  const l = line && typeof line === 'object' ? line : {};
  const parts = [`${l.env ? `[${l.env}] ` : ''}${l.area} ${l.level} ${l.ref}: ${l.reason || ''}`];
  if (l.detail) parts.push(l.detail);
  if (l.status !== null && l.status !== undefined) parts.push(`(${l.status})`);
  if (l.route) parts.push(`${l.method || ''} ${l.route}`.trim());
  if (l.space) parts.push(`in ${l.space}`);
  if (l.who) parts.push(`by ${l.who}${l.role ? ` (${l.role})` : ''}`);
  if (l.addr) parts.push(`from ${l.addr}`);
  if (l.count) parts.push(`(${l.count} more like it before)`);
  return parts.join(' ');
}
// A line as Copy puts it: its time, then the console's line.
export const copyLine = (line) => `${line && line.at ? line.at : ''} ${consoleLine(line)}`.trim();

// The filter in words, for the first line of a copy and for the empty state.
export function filterWords({ log = '', logLabel = '', level = '', area = '', q = '' } = {}, word = plainWord) {
  const out = [];
  if (logLabel) out.push(`Log: ${logLabel}`);
  else if (log) out.push(`Log: ${log}`);
  out.push(`Level: ${(LEVELS.find(([v]) => v === level) || LEVELS[0])[1]}`);
  out.push(`Area: ${area ? areaWord(area, word) : 'All'}`);
  if (q) out.push(`Search: "${q}"`);
  return out.join('. ');
}
// What Copy for support copies: a first line (the product, its version, the filter, how many lines), then a line each.
export function supportText(lines, { product = '', version = '', filter = {}, now = new Date(), word = plainWord } = {}) {
  const list = (Array.isArray(lines) ? lines : []).slice(0, COPY_MAX);
  const who = [product, version].filter(Boolean).join(' ');
  const head = `${who ? `${who} server log` : 'Server log'}. ${filterWords(filter, word)}. ${list.length} ${list.length === 1 ? 'line' : 'lines'}, newest first. Copied ${now.toISOString()}.`;
  return [head, ...list.map(copyLine)].join('\n');
}
// What a person types in the search: "Reference: K7Q2MX" (as an error page shows it) is the reference alone.
export const searchOf = (text) => String(text ?? '').replace(/^\s*ref(?:erence)?\s*:\s*/i, '').trim().slice(0, 100);

// A time as the list shows it: "Nov 29, 10:04:31", the year only when it is not this one.
function whenText(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const year = d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' };
  return d.toLocaleString([], { month: 'short', day: 'numeric', ...year, hour: 'numeric', minute: '2-digit', second: '2-digit' });
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // No clipboard here (an address that is not secure): the old way, through a field that is gone at once.
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.className = 'visually-hidden';
    document.body.append(area);
    area.select();
    let done = false;
    try { done = document.execCommand('copy'); } catch { done = false; }
    area.remove();
    return done;
  }
}

export function mountServerLog(root, o = {}) {
  const api = o.api;
  const url = o.url;
  const word = typeof o.word === 'function' ? o.word : plainWord;
  const envName = typeof o.envName === 'function' ? o.envName : (slug) => slug;
  const whoName = typeof o.whoName === 'function' ? o.whoName : () => '';
  const note = typeof o.note === 'function' ? o.note : () => {};
  const id = (name) => `${o.idPrefix || 'log'}-${name}`;
  const withPicker = Array.isArray(o.logs);
  const product = { name: o.product || '', version: o.version || '' };
  const state = { log: 'all', level: '', area: '', q: '', entries: [], more: false, loaded: false, busy: false, seq: 0, error: '' };

  const roleWord = (role) => (role === 'agent' ? 'Agent' : role === 'setup' ? 'Set-up agent' : role ? word(role, { cap: true }) : '');
  root.classList.add('slog');
  root.innerHTML = `
    <div class="slog-tools${withPicker ? '' : ' slog-tools-one'}">
      ${withPicker ? `<label class="slog-field"><span class="slog-label">Log</span><select id="${id('which')}"></select></label>` : ''}
      <label class="slog-field slog-area"><span class="slog-label">Area</span><select id="${id('area')}"><option value="">All areas</option>${AREAS.map(([v]) => `<option value="${v}">${esc(areaWord(v, word))}</option>`).join('')}</select></label>
      <div class="slog-field slog-levels"><span class="slog-label" id="${id('level-label')}">Level</span>
        <div class="mf-switch slog-level" id="${id('level')}" role="radiogroup" aria-labelledby="${id('level-label')}">
          ${LEVELS.map(([v, label]) => `<button class="mf-switch-btn" type="button" role="radio" data-key="${v || 'all'}" data-level="${v}" aria-checked="${v === state.level}" tabindex="${v === state.level ? 0 : -1}">${esc(label)}</button>`).join('')}
        </div>
      </div>
      <div class="slog-field slog-find"><span class="slog-label" id="${id('search-label')}">Search</span>
        <div class="sdk-search"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input id="${id('search')}" type="search" maxlength="120" placeholder="Reference, reason, route or account" aria-labelledby="${id('search-label')}" autocomplete="off" spellcheck="false"></div>
      </div>
    </div>
    <div class="slog-bar">
      <p class="slog-count" id="${id('count')}" role="status" aria-live="polite"></p>
      <div class="slog-actions">
        <button class="btn" type="button" id="${id('refresh')}"><i class="fa-solid fa-rotate fa-fw" aria-hidden="true"></i><span>Refresh</span></button>
        <button class="btn" type="button" id="${id('copy')}"><i class="fa-solid fa-copy fa-fw" aria-hidden="true"></i><span>Copy for support</span></button>
      </div>
    </div>
    <p class="status error slog-error" id="${id('error')}" role="alert" hidden></p>
    <div class="slog-listbox">
      <div class="sdk-table-wrap slog-wrap">
        <table class="sdk-table slog-lines" id="${id('list')}" aria-label="Server log lines">
          <thead><tr></tr></thead>
          <tbody id="${id('rows')}"></tbody>
        </table>
      </div>
    </div>
    <div class="slog-foot"><button class="btn" type="button" id="${id('more')}" hidden>More</button></div>`;
  const $ = (name) => root.querySelector(`#${id(name)}`);
  const which = $('which');
  const levelBox = $('level');
  const areaPick = $('area');
  const search = $('search');

  const showAll = () => withPicker && state.log === 'all';
  const logLabel = () => (which && which.selectedOptions[0] ? which.selectedOptions[0].textContent : '');
  const filtered = () => Boolean(state.level || state.area || state.q);

  function setLogs(logs) {
    if (!which) return;
    const list = Array.isArray(logs) ? logs : [];
    const plain = list.filter((l) => !l.group);
    const groups = [...new Set(list.filter((l) => l.group).map((l) => l.group))];
    which.replaceChildren(...plain.map((l) => new Option(l.label, l.value)), ...groups.map((g) => {
      const og = document.createElement('optgroup');
      og.label = g;
      og.append(...list.filter((l) => l.group === g).map((l) => new Option(l.label, l.value)));
      return og;
    }));
    if (list.some((l) => l.value === state.log)) which.value = state.log;
    else { state.log = list[0] ? list[0].value : 'all'; which.value = state.log; if (state.loaded) refresh(); }
  }

  function head() {
    const cols = ['Reference', ...(showAll() ? [word('environment', { cap: true })] : []), 'Level', 'Area', 'What happened', 'Who', 'Route'];
    root.querySelector('thead tr').innerHTML = cols.map((c) => `<th scope="col">${esc(c)}</th>`).join('') + '<th scope="col" class="slog-more-col"><span class="visually-hidden">Actions</span></th>';
    return cols.length + 1;
  }

  function row(l, i) {
    const [tone, levelWord] = LEVEL_CHIP[l.level] || ['', l.level || ''];
    const chip = `<span class="sdk-status"${tone ? ` data-tone="${tone}"` : ''}>${esc(levelWord)}</span>`;
    const env = l.env === 'host' ? 'Host' : l.env ? envName(l.env) : '';
    const name = l.who ? String(whoName(l.who) || '') : '';
    const who = l.who && name
      ? `<span class="slog-name">${esc(name)}</span><span class="sdk-table-sub slog-who-sub">${l.role ? `${esc(roleWord(l.role))}, ` : ''}<code class="slog-key">${esc(l.who)}</code></span>`
      : l.who
      ? `<code class="slog-key">${esc(l.who)}</code>${l.role ? `<span class="sdk-table-sub">${esc(roleWord(l.role))}</span>` : ''}`
      : l.addr ? `<span class="sdk-table-dim">Address</span><span class="sdk-table-sub"><code>${esc(l.addr)}</code></span>` : '<span class="sdk-table-dim">No one</span>';
    const where = l.route
      ? `<code class="slog-route">${esc(`${l.method || ''} ${l.route}`.trim())}</code>${l.status !== null && l.status !== undefined ? `<span class="sdk-table-sub">Answered ${esc(l.status)}</span>` : ''}`
      : l.status !== null && l.status !== undefined ? `<span class="sdk-table-dim">Status ${esc(l.status)}</span>` : '<span class="sdk-table-dim">None</span>';
    const extra = [
      l.detail ? `<span class="sdk-table-sub slog-detail">${esc(l.detail)}</span>` : '',
      l.space || l.module ? `<span class="sdk-table-sub">${l.space ? `${esc(word('space', { cap: true }))} <code>${esc(l.space)}</code>` : ''}${l.space && l.module ? ', ' : ''}${l.module ? `${esc(word('module', { cap: true }))} <code>${esc(l.module)}</code>` : ''}</span>` : '',
      l.count ? `<span class="sdk-table-sub slog-repeat">And ${esc(l.count)} more like it in the minute before</span>` : '',
    ].join('');
    return `<tr data-i="${i}" data-ref="${esc(l.ref)}" data-level="${esc(l.level)}">`
      + `<th scope="row" class="slog-ref-cell"><code class="slog-ref">${esc(l.ref)}</code><time class="sdk-table-sub" datetime="${esc(l.at)}" data-tip="${esc(l.at)}">${esc(whenText(l.at))}</time></th>`
      + (showAll() ? `<td class="slog-env-cell">${esc(env)}${l.env && l.env !== 'host' && env !== l.env ? `<span class="sdk-table-sub">${esc(l.env)}</span>` : ''}</td>` : '')
      + `<td class="slog-level-cell">${chip}</td>`
      + `<td class="slog-area-cell">${esc(areaWord(l.area, word))}</td>`
      + `<td class="slog-what-cell"><span class="slog-reason">${esc(l.reason || 'No reason given.')}</span>${extra}</td>`
      + `<td class="slog-who-cell">${who}</td>`
      + `<td class="slog-route-cell">${where}</td>`
      + `<td class="slog-more-cell"><button class="sdk-icon-btn btn-quiet btn-small" type="button" data-action="line-menu" aria-haspopup="menu" aria-label="More for line ${esc(l.ref)}"><i class="fa-solid fa-ellipsis-vertical fa-fw" aria-hidden="true"></i></button></td></tr>`;
  }

  function draw() {
    const span = head();
    const n = state.entries.length;
    const rows = $('rows');
    if (state.error && !n) rows.innerHTML = `<tr class="sdk-table-empty"><td colspan="${span}">The log could not be read. Try Refresh.</td></tr>`;
    else if (!n && !state.loaded) rows.innerHTML = `<tr class="sdk-table-empty"><td colspan="${span}">Reading the log…</td></tr>`;
    else if (!n) rows.innerHTML = `<tr class="sdk-table-empty"><td colspan="${span}">${filtered() ? 'No line matches. Clear the search, or pick All for the level and the area.' : 'No lines yet. Refusals, failures and the steps of a GitHub link show here.'}</td></tr>`;
    else rows.innerHTML = state.entries.map(row).join('');
    $('more').hidden = !state.more || !n;
    $('copy').disabled = !n;
    const err = $('error');
    err.textContent = state.error;
    err.hidden = !state.error;
    $('count').textContent = !state.loaded ? '' : `${n} ${n === 1 ? 'line' : 'lines'}${state.more ? ', more to load' : ''}`;
    for (const b of levelBox.querySelectorAll('[data-level]')) {
      const on = b.dataset.level === state.level;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    }
  }

  async function read(more) {
    const seq = ++state.seq;
    state.busy = true;
    if (!more) { state.loaded = false; state.entries = []; state.more = false; }
    state.error = '';
    draw();
    const p = new URLSearchParams();
    if (withPicker) p.set('log', state.log);
    if (state.area) p.set('area', state.area);
    if (state.level) p.set('level', state.level);
    if (state.q) p.set('q', state.q);
    const oldest = more && state.entries.length ? state.entries[state.entries.length - 1].at : '';
    if (oldest) p.set('before', oldest);
    let answer;
    try {
      answer = await api('GET', `${url}${p.toString() ? `?${p}` : ''}`);
    } catch (err) {
      if (seq !== state.seq) return;
      state.busy = false;
      state.loaded = true;
      state.error = `The log could not be read: ${err && err.message ? err.message : 'no answer'}.`.replace(/\.\.$/, '.');
      draw();
      return;
    }
    if (seq !== state.seq) return; // a newer read is on its way
    const got = Array.isArray(answer && answer.entries) ? answer.entries : [];
    state.entries = more ? state.entries.concat(got) : got;
    state.more = Boolean(answer && answer.more);
    state.busy = false;
    state.loaded = true;
    draw();
  }
  const refresh = () => read(false);

  // The filters.
  if (which) which.addEventListener('change', () => { state.log = which.value; refresh(); });
  areaPick.addEventListener('change', () => { state.area = areaPick.value; refresh(); });
  levelBox.addEventListener('click', (e) => {
    const b = e.target.closest('[data-level]');
    if (!b || b.dataset.level === state.level) return;
    state.level = b.dataset.level;
    refresh();
  });
  let typing = 0;
  const searchNow = () => {
    clearTimeout(typing);
    const q = searchOf(search.value);
    if (q === state.q) return;
    state.q = q;
    refresh();
  };
  search.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(searchNow, 300); });
  search.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); searchNow(); } });
  search.addEventListener('search', searchNow); // the field's own clear button

  $('refresh').addEventListener('click', refresh);
  $('more').addEventListener('click', async () => {
    const before = state.entries.length;
    await read(true);
    // The focus stays on More while there is more; else on the first line it brought.
    if ($('more').hidden) ($('rows').querySelector(`tr[data-i="${before}"] [data-action="line-menu"]`) || $('copy')).focus();
  });

  const copied = async (lines, what) => {
    if (await copyText(lines)) return true;
    note(`${what} could not be copied here. Select the lines and copy them by hand.`, 'danger');
    return false;
  };
  $('copy').addEventListener('click', async () => {
    const list = state.entries.slice(0, COPY_MAX);
    if (!list.length) return;
    const text = supportText(list, { product: product.name, version: product.version, filter: { log: withPicker ? state.log : '', logLabel: logLabel(), level: state.level, area: state.area, q: state.q }, word });
    if (await copied(text, 'The lines')) note(`Copied ${list.length} ${list.length === 1 ? 'line' : 'lines'} for support.${state.entries.length > COPY_MAX ? ` The newest ${COPY_MAX} only.` : ''}`);
  });
  $('rows').addEventListener('click', (e) => {
    const b = e.target.closest('[data-action="line-menu"]');
    if (!b || typeof o.menu !== 'function') return;
    const l = state.entries[Number(b.closest('tr').dataset.i)];
    if (!l) return;
    o.menu(b, [
      { label: 'Copy this line', icon: 'copy', onPick: async () => { if (await copied(copyLine(l), 'The line')) note(`Copied line ${l.ref}.`); } },
      { label: 'Search for this reference', icon: 'magnifying-glass', onPick: () => { search.value = l.ref; searchNow(); search.focus(); } },
    ]);
  });

  setLogs(o.logs);
  draw();
  return {
    show() { if (!state.loaded && !state.busy) refresh(); },
    refresh,
    setLogs,
    // The product's name and version for the first line of a copy, once the page knows them.
    setProduct(name, version) { product.name = String(name || ''); product.version = String(version || ''); },
  };
}
