// The Invoices module: a business billing its clients for the hours and costs in a space (plan-timesheets-invoicing.md, Invoices).
// In a space: Invoices (this space's invoices), a draft's own view (the client, the dates, what there is to bill, the lines, the
// taxes, the notes and the totals), Clients and Rates. On the module's own page (the environment): Clients and Rates. Clients and
// rates are the environment's, one list for the business (decision 6); invoices are the space's. What there is to bill is read from
// other modules' summaries marked billable (host.objects.billable), never copied: a draft follows its sources until it is sent.
// Send freezes a draft into a numbered invoice (the number from the environment's counter:invoice, taken with a version-checked
// write); after that only its payments, its notes and its state change, and Void keeps its number and frees what it billed. An
// open invoice offers Print (its own printed page, invoices-lib-print.js, with the business's logo) and, for a sent or paid one,
// Share (host.share.page). The logo is set on the module's own page (Logo). Every amount is whole cents (invoices-lib-money.js). This page draws into the markup in invoices.html by
// cloning its templates and filling their [data-slot] and [data-icon] hooks.
(async () => {
  'use strict';

  const host = (document.currentScript && document.currentScript.host) || window.host;
  const root = host.root;
  const word = host.util.word;
  const $ = (id) => root.getElementById(id);
  function showMsg(title, text, retry) {
    $('loading').hidden = true;
    const m = $('msg');
    const icon = document.createElement('span');
    icon.className = 'ic';
    host.ui.icon(retry ? 'triangle-exclamation' : 'circle-info').then((svg) => { icon.innerHTML = svg; }).catch(() => {});
    const head = document.createElement('h2');
    head.className = 'sdk-empty-title';
    head.textContent = title;
    const parts = [icon, head];
    if (text) {
      const line = document.createElement('p');
      line.className = 'sdk-empty-text';
      line.textContent = text;
      parts.push(line);
    }
    if (retry) {
      const actions = document.createElement('div');
      actions.className = 'sdk-empty-actions';
      const again = document.createElement('button');
      again.type = 'button';
      again.className = 'btn';
      again.textContent = 'Retry';
      again.addEventListener('click', () => { m.hidden = true; $('loading').hidden = false; retry(); });
      actions.append(again);
      parts.push(actions);
    }
    m.replaceChildren(...parts);
    if (retry) m.dataset.kind = 'error'; else delete m.dataset.kind;
    m.hidden = false;
  }

  let info;
  try {
    info = await host.ready();
  } catch (err) {
    showMsg('Invoices could not start', err.message, () => location.reload());
    return;
  }
  const inSpace = info.context.scope === 'space';
  if (!inSpace && info.context.scope !== 'environment') {
    showMsg(`${info.module.name} opens in ${word('space', { a: true })}.`);
    return;
  }
  /*__LIB__*/

  const ENV = { scope: 'environment' };
  const me = info.user || {};
  const isOwner = me.role === 'owner' || me.role === 'admin';
  const canEdit = inSpace && host.can('edit'); // make and change drafts in this space, and record payments
  // Send and void. Storing the invoice needs "Make draft invoices" too (the server's write rule); the server does not know "issue",
  // so it is this page that holds it (see the report on plan-timesheets-invoicing step 5).
  const canIssue = canEdit && host.can('issue');
  // Clients and rates are the environment's: an owner changes them (or, on the module's own page, whoever has "Make draft invoices"
  // there). The server holds the rule; this only decides what is offered.
  const envWrite = isOwner || (!inSpace && host.can('edit'));
  const moduleName = info.module.name || 'Invoices';

  // --- state ---------------------------------------------------------------------------------------------------------
  const today = () => host.util.ymd(new Date());
  const state = {
    clients: new Map(), // id -> { client, version }
    rates: new Map(), // person key -> { rate, version }
    invoices: new Map(), // id -> { invoice, version }
    envRead: true, // false when this person may not read the environment's clients and rates (a moderator, with the defaults)
    billable: { summaries: [], withheld: 0 },
    people: [], // [{ key, name }] of this space
    view: inSpace ? 'invoices' : 'clients',
    logo: null, // the business's logo on the module's own page: { file, url } or null
    draft: null, // the id of the draft shown, or null
    loaded: false,
  };
  const locale = () => (host.locale && host.locale()) || {};
  const envCurrency = () => locale().currency || 'USD';
  const spaceCurrency = () => { const s = host.space && host.space(); return (s && s.budget && s.budget.currency) || envCurrency(); };
  const rateMap = () => new Map([...state.rates.entries()].map(([k, x]) => [k, x.rate]));
  const allInvoices = () => [...state.invoices.values()].map((x) => x.invoice);
  const clientOf = (id) => (state.clients.get(id) || {}).client || null;
  const nameOf = (key) => (state.people.find((p) => p.key === key) || {}).name || ((state.rates.get(key) || {}).rate || {}).name || 'Someone who left';
  const money = (cents, currency) => host.util.money(unitsOfCents(cents), currency);

  // --- small helpers ---------------------------------------------------------------------------------------------------
  const clone = (id) => $(id).content.firstElementChild.cloneNode(true);
  const hide = (node, yes) => { if (node) node.hidden = Boolean(yes); };
  const slot = (el, name) => (el.dataset.slot === name ? el : el.querySelector(`[data-slot="${name}"]`));
  function fill(el, values) {
    for (const [name, value] of Object.entries(values)) {
      const s = slot(el, name);
      if (!s) continue;
      s.textContent = value == null ? '' : String(value);
      s.hidden = value === '' || value == null;
    }
  }
  const iconSvg = new Map();
  const iconWait = new Map();
  function wantIcon(name) {
    if (iconSvg.has(name)) return Promise.resolve(iconSvg.get(name));
    if (!iconWait.has(name)) iconWait.set(name, host.ui.icon(name).then((svg) => { iconSvg.set(name, svg); return svg; }).catch(() => { iconSvg.set(name, ''); return ''; }));
    return iconWait.get(name);
  }
  function hydrate(scope) {
    const pending = new Set();
    for (const el of scope.querySelectorAll('[data-icon]')) {
      const name = el.dataset.icon;
      if (!name || el.dataset.shown === name) continue;
      if (iconSvg.has(name)) { el.innerHTML = iconSvg.get(name); el.dataset.shown = name; } else pending.add(name);
    }
    if (pending.size) Promise.all([...pending].map(wantIcon)).then(() => hydrate(scope));
  }
  const say = (text, kind) => { if (text && host.ui && host.ui.toast) host.ui.toast(String(text), kind ? { kind } : undefined).catch(() => {}); };
  const errText = (err, fallback) => (err && err.message ? err.message : fallback);

  // Days in words: "Dec 7"; the year only when it is not this one.
  const thisYear = new Date().getFullYear();
  const dayShort = (d) => { const x = host.util.parseYmd(d); return x.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(x.getFullYear() !== thisYear ? { year: 'numeric' } : {}) }); };
  const rangeWords = (from, to) => (from && to ? `${dayShort(from)} to ${dayShort(to)}` : from ? `From ${dayShort(from)}` : to ? `Up to ${dayShort(to)}` : '');
  const monthStart = () => `${today().slice(0, 8)}01`;

  // --- storage -----------------------------------------------------------------------------------------------------------
  function remember(key, value, version) {
    if (key.startsWith(CLIENT_PREFIX)) {
      const id = key.slice(CLIENT_PREFIX.length);
      const c = value ? cleanClient(id, value) : null;
      if (c) state.clients.set(id, { client: c, version }); else state.clients.delete(id);
    } else if (key.startsWith(RATE_PREFIX)) {
      const id = key.slice(RATE_PREFIX.length);
      const r = value ? cleanRate(id, value) : null;
      if (r) state.rates.set(id, { rate: r, version }); else state.rates.delete(id);
    } else if (key.startsWith(INVOICE_PREFIX) && inSpace) {
      const id = key.slice(INVOICE_PREFIX.length);
      const inv = value ? cleanInvoice(id, value) : null;
      if (inv) state.invoices.set(id, { invoice: inv, version }); else state.invoices.delete(id);
    } else return false;
    return true;
  }
  async function loadEnv() {
    state.clients.clear();
    state.rates.clear();
    try {
      const [clients, rates] = await Promise.all([host.storage.list(CLIENT_PREFIX, ENV), host.storage.list(RATE_PREFIX, ENV)]);
      for (const it of clients) remember(it.key, it.value, it.version);
      for (const it of rates) remember(it.key, it.value, it.version);
      state.envRead = true;
    } catch (err) {
      if (err && err.status === 403) { state.envRead = false; return; }
      throw err;
    }
  }
  async function loadInvoices() {
    state.invoices.clear();
    if (!inSpace) return;
    for (const it of await host.storage.list(INVOICE_PREFIX)) remember(it.key, it.value, it.version);
  }
  // The billable work of the other modules here, as this person may read it. Asked on load, when a draft opens, on focus and every
  // 30 seconds while a draft is shown, since nothing tells this module when a time entry changes.
  let billableAsked = 0;
  async function loadBillable() {
    if (!inSpace || !host.objects || typeof host.objects.billable !== 'function') return;
    const ask = ++billableAsked;
    let got;
    try { got = await host.objects.billable(); } catch (err) { return; }
    if (ask !== billableAsked) return;
    const next = { summaries: Array.isArray(got && got.summaries) ? got.summaries : [], withheld: Number(got && got.withheld) > 0 ? Math.floor(got.withheld) : 0 };
    if (JSON.stringify(next) === JSON.stringify(state.billable)) return;
    state.billable = next;
    if (state.loaded) render();
  }
  const changed = (e) => {
    if (e.scope === 'spaces' || e.scope === 'person') return false;
    return remember(String(e.key), e.deleted ? null : e.value, e.version);
  };
  host.on('change', (e) => { if (changed(e) && state.loaded) render(); });
  host.on('changes', (e) => {
    if (e.scope === 'spaces' || e.scope === 'person') return;
    const list = Array.isArray(e.changes) ? e.changes : [];
    if (list.some((c) => !c.deleted && c.value === undefined)) { if (state.loaded) Promise.all([loadEnv(), loadInvoices()]).then(render).catch(() => {}); return; }
    let any = false;
    for (const c of list) any = changed({ ...c, scope: e.scope }) || any;
    if (any && state.loaded) render();
  });

  // Save an invoice; on a conflict, show what is stored now and say so. A sent invoice is held to frozenProblem here: only its
  // payments, notes and state change.
  async function saveInvoice(inv, o = {}) {
    const had = state.invoices.get(inv.id);
    const value = invoiceValue(inv);
    const frozen = had ? frozenProblem(had.invoice, cleanInvoice(inv.id, value)) : null;
    if (frozen) { say(frozen, 'warning'); render(); return false; }
    try {
      const saved = await host.storage.set(INVOICE_PREFIX + inv.id, value, { version: had ? had.version : 0 });
      remember(INVOICE_PREFIX + inv.id, (saved && saved.value) || value, saved && saved.version);
      render();
      return true;
    } catch (err) {
      if (err && err.status === 409) {
        if (err.current) remember(INVOICE_PREFIX + inv.id, err.current.value, err.current.version);
        render();
        if (!o.quiet) say(had && had.invoice.state !== 'draft' ? 'Someone else changed this invoice just now. It shows their changes; make yours again.' : 'Someone else changed this draft just now. It shows their changes; make yours again.', 'warning');
      } else if (!o.quiet) say(errText(err, 'The invoice could not be saved.'), 'danger');
      if (o.quiet) throw err;
      return false;
    }
  }
  async function saveEnv(key, value, version) {
    const saved = await host.storage.set(key, value, { ...ENV, version: version === undefined ? 0 : version });
    remember(key, (saved && saved.value) || value, saved && saved.version);
    render();
  }
  async function deleteEnv(key, version) {
    await host.storage.delete(key, { ...ENV, ...(version !== undefined ? { version } : {}) });
    remember(key, null);
    render();
  }

  // --- a draft worked out from its sources -----------------------------------------------------------------------------------
  function pricing(inv) {
    return { client: clientOf(inv.client), rates: rateMap(), currency: inv.currency, envCurrency: envCurrency(), spaceCurrency: spaceCurrency(), from: inv.from, to: inv.to, billed: billedRefs(allInvoices(), inv.id) };
  }
  // A draft as it stands now: its lines worked out again (state.envRead: a person who can't read the rates sees the stored lines),
  // their totals, and the lines kept as they were (`stale`). A sent invoice is never worked out again.
  function current(inv) {
    return invoiceNow(inv, state.billable.summaries, inv.state === 'draft' ? pricing(inv) : null, state.envRead);
  }

  // --- the views ---------------------------------------------------------------------------------------------------------------
  const fit = () => {
    const w = host.rootElement.clientWidth;
    if (!w) return;
    const narrow = w < 520;
    if ($('app').classList.contains('narrow') !== narrow) $('app').classList.toggle('narrow', narrow);
  };
  const VIEWS = inSpace
    ? [{ id: 'invoices', label: 'Invoices', icon: 'file-invoice-dollar' }, { id: 'clients', label: 'Clients', icon: 'address-book' }, { id: 'rates', label: 'Rates', icon: 'user-tie' }]
    : [{ id: 'clients', label: 'Clients', icon: 'address-book' }, { id: 'rates', label: 'Rates', icon: 'user-tie' }, { id: 'logo', label: 'Logo', icon: 'image' }];
  let viewSwitch = null;
  function showView(next) {
    state.view = next;
    state.draft = null;
    try { localStorage.setItem(`invoices-view-${inSpace ? 'space' : 'env'}`, next); } catch (err) { /* not remembered */ }
    host.menu.close();
    render();
  }

  function render() {
    if (!state.loaded) return;
    if (state.draft && !state.invoices.has(state.draft)) state.draft = null;
    viewSwitch.set(state.view, VIEWS);
    const shown = state.draft ? 'draft' : state.view;
    for (const id of ['invoices', 'draft', 'clients', 'rates', 'logo']) hide($(`view-${id}`), id !== shown);
    const note = $('env-note');
    note.textContent = state.envRead ? '' : `Only ${word('owner', { a: true })} can see the clients and rates. A new invoice needs them, so ask ${word('owner', { a: true })} to make it.`;
    hide(note, state.envRead || shown === 'clients' || shown === 'rates' || shown === 'logo');
    if (shown === 'invoices') renderInvoices();
    else if (shown === 'draft') renderDraft();
    else if (shown === 'clients') renderClients();
    else if (shown === 'logo') renderLogo();
    else renderRates();
    chrome();
    hydrate(root);
  }
  function emptyState(icon, title, text, add) {
    const el = clone('tpl-state');
    el.querySelector('[data-icon]').dataset.icon = icon;
    fill(el, { title, text });
    const btn = el.querySelector('[data-action="add"]');
    hide(btn, !add);
    if (add) { fill(btn, { label: add.label }); btn.addEventListener('click', add.run); }
    return el;
  }
  function row(id, values, open) {
    const el = clone('tpl-row');
    el.dataset.id = id;
    fill(el, values);
    const main = el.querySelector('.row-main');
    main.setAttribute('aria-label', [values.title, values.sub, values.state, values.warn, values.amount].filter(Boolean).join(', '));
    if (open) main.addEventListener('click', open);
    else { main.disabled = true; main.removeAttribute('data-action'); }
    return el;
  }
  const none = (text) => { const n = clone('tpl-none'); fill(n, { text }); return n; };
  const STATE_WORDS = { draft: 'Draft', sent: 'Sent', paid: 'Paid', void: 'Void' };

  // --- Invoices --------------------------------------------------------------------------------------------------------------
  // Drafts first, then the sent ones by number, newest first.
  const invoiceOrder = (a, b) => (a.state === 'draft') !== (b.state === 'draft') ? (a.state === 'draft' ? -1 : 1)
    : (b.issued || '').localeCompare(a.issued || '') || (b.number || '').localeCompare(a.number || '') || (b.from || '').localeCompare(a.from || '') || a.clientName.localeCompare(b.clientName) || a.id.localeCompare(b.id);
  // "Paid $50.00 of $120.00", for a sent invoice with some paid.
  const paidWords = (inv) => `Paid ${money(paidCents(inv), inv.currency)} of ${money(inv.totals.total, inv.currency)}`;
  function renderInvoices() {
    const list = allInvoices().sort(invoiceOrder);
    const box = $('invoice-rows');
    if (!list.length) {
      box.replaceChildren(emptyState('file-invoice-dollar', 'No invoices yet.', canEdit ? `Bill a client for the hours and costs in this ${word('space')}.` : 'Invoices made here show in this list.', canEdit && state.envRead ? { label: 'New invoice', run: () => openNew() } : null));
      return;
    }
    const wrap = document.createElement('div');
    wrap.className = 'sdk-list';
    const day = today();
    wrap.append(...list.map((inv) => {
      const now = current(inv);
      const st = standing(inv, day, dayShort);
      const partly = inv.state === 'sent' && paidCents(inv) > 0;
      const el = row(inv.id, {
        title: invoiceTitle(inv),
        sub: [inv.clientName, inv.state === 'draft' ? rangeWords(inv.from, inv.to) : inv.issued ? `Sent ${dayShort(inv.issued)}` : '', st.late ? '' : st.due, partly ? paidWords(inv) : ''].filter(Boolean).join(' · '),
        state: STATE_WORDS[inv.state],
        warn: st.late ? st.due : '',
        amount: money(now.totals.total, inv.currency),
      }, () => openDraft(inv.id));
      slot(el, 'state').dataset.tone = st.tone;
      if (inv.state === 'void') el.classList.add('is-void');
      return el;
    }));
    box.replaceChildren(wrap);
  }

  // --- a draft -----------------------------------------------------------------------------------------------------------------
  const datePickers = { from: null, to: null };
  let autoSaving = '';
  function renderDraft() {
    const found = state.invoices.get(state.draft);
    const inv = found.invoice;
    const draft = inv.state === 'draft';
    const editable = draft && canEdit;
    const now = current(inv);
    const client = clientOf(inv.client);
    const view = $('view-draft');
    const st = standing(inv, today(), dayShort);
    // Who it is for: a draft reads the client as it is now; a sent one only what was frozen into it when it was sent.
    const billedTo = inv.billedTo || {};
    fill(view, {
      'draft-title': invoiceTitle(inv),
      'draft-state': STATE_WORDS[inv.state],
      'draft-client': draft
        ? (client ? [`For ${client.name}`, client.contact].filter(Boolean).join(' · ') : `For ${inv.clientName || 'a client that was removed'}`)
        : '',
      'draft-currency': `In ${inv.currency}`,
    });
    slot(view, 'draft-state').dataset.tone = st.tone;
    hide($('void-mark'), inv.state !== 'void');
    // A sent invoice's facts, as it was sent.
    const facts = $('facts');
    hide(facts, draft);
    if (!draft) {
      const fact = (label, value) => { const el = clone('tpl-sum'); fill(el, { label, value }); return el; };
      const party = (p) => [p.name, p.contact, p.address, p.email, p.taxId ? `Tax number ${p.taxId}` : ''].filter(Boolean).join('\n');
      const business = inv.business || {};
      facts.replaceChildren(...[
        fact('Sent', inv.issued ? dayShort(inv.issued) : ''),
        inv.state === 'void' ? fact('Made void', inv.voided ? dayShort(inv.voided) : 'Yes') : fact('Due', inv.due ? `${dayShort(inv.due)}${st.late ? ` · ${st.due}` : ''}` : ''),
        fact('Billed to', party({ ...billedTo, name: billedTo.name || inv.clientName })),
        party(business) ? fact('From', party(business)) : null,
      ].filter(Boolean));
    }
    // The dates: what the draft offers to bill.
    hide($('dates-form'), !draft);
    for (const k of ['from', 'to']) {
      const input = $(`d-${k}`);
      if (root.activeElement !== input && input.value !== inv[k]) input.value = inv[k] || '';
      input.disabled = !editable;
      if (!datePickers[k]) datePickers[k] = host.ui.datePicker(input, { clearable: true });
      datePickers[k].refresh();
    }
    // What there is to bill (only for someone who may change the draft).
    const offers = editable && state.envRead ? offersFor(state.billable.summaries, { ...pricing(inv), lines: now.lines }) : [];
    const offerGroup = $('offer-rows').closest('.sdk-list-group');
    hide(offerGroup, !editable || !state.envRead);
    const addable = offers.filter((o) => !o.error);
    fill(view, { 'offer-count': offers.length ? String(offers.length) : '' });
    const withheld = state.billable.withheld;
    fill(view, { 'withheld-note': withheld ? `${withheld} billable ${withheld === 1 ? 'thing' : 'things'} you can't see ${withheld === 1 ? 'is' : 'are'} left out.` : '' });
    $('offer-rows').replaceChildren(...(offers.length ? offers.map((o) => offerRow(o, inv)) : [none('Nothing to bill in these dates.')]));
    hide($('offer-all'), addable.length < 2);
    fill($('offer-all'), { label: `Add all ${addable.length}` });
    // The lines.
    fill(view, { 'line-count': now.lines.length ? String(now.lines.length) : '' });
    $('line-rows').replaceChildren(...(now.lines.length ? now.lines.map((l) => lineRow(l, inv, now.stale.get(l.id), editable)) : [none(editable ? 'No lines yet. Add what there is to bill, or add a line by hand.' : 'No lines.')]));
    hide($('line-add'), !editable);
    // The taxes and the totals.
    $('tax-rows').replaceChildren(...(inv.taxes.length ? inv.taxes.map((t, i) => row(String(i), { title: t.label, sub: `${t.percent}%`, amount: money(now.totals.taxes[i].amount, inv.currency) }, editable ? () => openTax(i) : null)) : [none('No tax.')]));
    hide($('tax-add'), !editable || inv.taxes.length >= MAX_TAXES);
    const sum = (label, value, total) => { const el = clone('tpl-sum'); fill(el, { label, value }); if (total) el.classList.add('total'); return el; };
    const sums = [sum('Subtotal', money(now.totals.subtotal, inv.currency)), ...now.totals.taxes.map((t) => sum(`${t.label} (${t.percent}%)`, money(t.amount, inv.currency))), sum('Total', money(now.totals.total, inv.currency), true)];
    if (!draft && paidCents(inv) > 0) sums.push(sum('Paid', money(paidCents(inv), inv.currency)));
    if (inv.state === 'sent') sums.push(sum('Left to pay', money(leftCents(inv), inv.currency), true));
    $('sums').replaceChildren(...sums);
    // The payments (a sent, paid or void invoice).
    hide($('pay-group'), draft);
    if (!draft) {
      const payable = canEdit && (inv.state === 'sent' || inv.state === 'paid');
      fill(view, { 'pay-count': inv.payments.length ? String(inv.payments.length) : '', 'paid-words': inv.state === 'void' ? '' : paidWords(inv) });
      const pays = inv.payments.slice().sort((a, b) => a.day.localeCompare(b.day));
      $('pay-rows').replaceChildren(...(pays.length ? pays.map((p) => {
        const el = row(p.id, { title: dayShort(p.day), sub: p.note, amount: money(p.amount, inv.currency) }, payable ? () => removePaymentAsk(p) : null);
        if (payable) el.querySelector('.row-main').setAttribute('aria-label', `${dayShort(p.day)}, ${money(p.amount, inv.currency)}${p.note ? `, ${p.note}` : ''}. Remove this payment`);
        return el;
      }) : [none('No payments yet.')]));
      hide($('pay-add'), !payable || inv.state !== 'sent');
    }
    const notes = $('d-notes');
    if (root.activeElement !== notes && notes.value !== inv.notes) notes.value = inv.notes;
    notes.disabled = !canEdit || inv.state === 'void';
    hide($('draft-delete'), !editable);
    // Send: only a draft, only with "Send and void invoices", and only once it has lines and a total above zero.
    const why = draft ? sendProblem(inv, now.lines, now.totals) : null;
    const sendable = editable && canIssue && state.envRead;
    hide($('draft-send'), !sendable);
    $('draft-send').disabled = Boolean(why) || now.stale.size > 0;
    const sendWhy = $('send-why');
    sendWhy.textContent = !sendable ? (editable && canIssue && !state.envRead ? `Only ${word('owner', { a: true })} can send it: invoice numbers and clients belong to the whole ${word('environment')}.` : '')
      : why || (now.stale.size ? 'Some lines are kept as they were. Change or remove them before sending.' : '');
    hide(sendWhy, !sendWhy.textContent);
    hide($('invoice-void'), !(canIssue && (inv.state === 'sent' || inv.state === 'paid')));
    // A draft follows its sources: when they moved, the stored lines and totals catch up (once per change).
    if (editable && state.envRead) {
      const next = JSON.stringify(now.lines);
      if (next !== JSON.stringify(inv.lines) && autoSaving !== `${inv.id}:${next}`) {
        autoSaving = `${inv.id}:${next}`;
        Promise.resolve().then(() => saveInvoice({ ...inv, lines: now.lines }));
      }
    }
  }
  const timeWords = (minutes, rate, currency) => `${hoursWords(minutes)} at ${money(rate, currency)} an hour`;
  const WARN = { none: 'No rate', currency: 'Other currency', unpaid: 'Not paid yet' };
  function offerRow(o, inv) {
    const el = clone('tpl-offer');
    el.dataset.key = pointerKey(o.ref);
    const what = o.kind === 'time'
      ? [o.when ? dayShort(o.when) : '', nameOf(o.person), o.error ? hoursWords(o.minutes) : timeWords(o.minutes, o.rate, inv.currency)]
      : [o.when ? dayShort(o.when) : 'No date', 'Cost'];
    const why = o.error === 'currency' ? currencyRefusal(inv.currency, moduleName)
      : o.error === 'none' ? (envWrite ? 'Set a rate under Rates, or give the client a rate.' : 'Nobody has set a rate for this person or this client.')
        : o.error === 'unpaid' ? 'Only costs that are paid can be billed.' : '';
    fill(el, { title: o.title || (o.kind === 'time' ? 'Time' : 'Cost'), sub: [...what, why].filter(Boolean).join(' · '), warn: o.error ? WARN[o.error] : '', amount: o.error ? '' : money(o.amount, inv.currency) });
    const btn = el.querySelector('[data-action="add"]');
    btn.disabled = Boolean(o.error);
    btn.setAttribute('aria-label', `Add ${o.title || 'this'} to the invoice`);
    btn.addEventListener('click', () => addOffers([o]));
    return el;
  }
  function lineRow(l, inv, stale, editable) {
    const STALE = { gone: 'Gone from where it came from, or no longer billable: kept as it was.', none: 'No rate now: kept as it was.', currency: `${currencyRefusal(inv.currency, moduleName)} Kept as it was.`, unpaid: 'Not paid now: kept as it was.' };
    return row(l.id, {
      title: l.text,
      sub: [l.minutes && l.rate ? timeWords(l.minutes, l.rate, inv.currency) : '', l.ref ? '' : 'Added by hand', stale ? STALE[stale] : ''].filter(Boolean).join(' · '),
      warn: stale ? 'Kept as it was' : '',
      amount: money(l.amount, inv.currency),
    }, editable ? () => openLine(l.id) : null);
  }
  async function addOffers(list) {
    const found = state.invoices.get(state.draft);
    if (!found || !canEdit) return;
    const inv = found.invoice;
    const now = current(inv);
    const left = MAX_LINES - now.lines.length;
    const take = list.filter((o) => !o.error).slice(0, Math.max(0, left));
    if (!take.length) { if (left <= 0) say(`An invoice holds at most ${MAX_LINES} lines.`, 'warning'); return; }
    const lines = [...now.lines, ...take.map((o) => lineOf(o, host.util.id(), o.kind === 'time' ? `${o.title || 'Time'} (${nameOf(o.person)})` : o.title))];
    await saveInvoice({ ...inv, lines });
  }
  $('offer-all').addEventListener('click', () => {
    const found = state.invoices.get(state.draft);
    if (!found) return;
    addOffers(offersFor(state.billable.summaries, { ...pricing(found.invoice), lines: current(found.invoice).lines }));
  });
  for (const k of ['from', 'to']) {
    $(`d-${k}`).addEventListener('change', () => {
      const found = state.invoices.get(state.draft);
      if (!found || !canEdit) return;
      const v = $(`d-${k}`).value;
      if (v && !isInvDay(v)) return;
      const next = { ...found.invoice, [k]: v };
      if (next.from && next.to && next.from > next.to) { say('The first day is on or before the last.', 'warning'); render(); return; }
      if (v !== found.invoice[k]) saveInvoice(next);
    });
  }
  $('d-notes').addEventListener('change', () => {
    const found = state.invoices.get(state.draft);
    if (!found || !canEdit) return;
    if ($('d-notes').value !== found.invoice.notes) saveInvoice({ ...found.invoice, notes: $('d-notes').value });
  });
  $('draft-delete').addEventListener('click', async () => {
    const found = state.invoices.get(state.draft);
    // A sent invoice is never deleted (it is voided instead) and its number is never reused. The server can't tell a draft from a
    // sent one (the guards have no rule by state), so this page is what holds it.
    if (!found || !canEdit || found.invoice.state !== 'draft') return;
    let yes = false;
    try { yes = await host.ui.confirm({ title: 'Delete this draft?', message: 'What it billed goes back to the list of things to bill.', action: 'Delete', kind: 'destructive' }); } catch (err) { return; }
    if (!yes) return;
    try {
      await host.storage.delete(INVOICE_PREFIX + found.invoice.id, { version: found.version });
      remember(INVOICE_PREFIX + found.invoice.id, null);
      // A draft links to nothing (an invoice links to what it billed when it is sent); a deleted one is told to link to nothing
      // all the same, so it never leaves a link behind.
      host.objects.setLinks(host.objects.make('invoice', found.invoice.id), []).catch(() => {});
      state.draft = null;
      render();
    } catch (err) { say(errText(err, 'The draft could not be deleted.'), 'danger'); }
  });
  // --- Send, payments and Void ------------------------------------------------------------------------------------------------------
  const invoicePointer = (id) => host.objects.make('invoice', id);
  // The links from an invoice to what it billed, so Timesheets and Budget show "Invoiced" (their backlinks). The host keeps at most
  // 250 links on one object (LIMITS.perItem, server/module-links.js; a module cannot read it) and an invoice holds at most 200 lines,
  // so every sourced line is linked; Invoices itself never relies on the links (what an invoice bills is read from its own lines,
  // billedRefs).
  const LINKS_MAX = 250;
  function linkSources(inv) {
    const seen = new Set();
    const refs = [];
    for (const l of inv.lines) if (l.ref && !seen.has(pointerKey(l.ref))) { seen.add(pointerKey(l.ref)); refs.push(l.ref); }
    return host.objects.setLinks(invoicePointer(inv.id), refs.slice(0, LINKS_MAX));
  }
  let sending = false;
  $('draft-send').addEventListener('click', async () => {
    const found = state.invoices.get(state.draft);
    if (!found || !canIssue || !state.envRead || sending || found.invoice.state !== 'draft') return;
    const before = current(found.invoice);
    const problem = sendProblem(found.invoice, before.lines, before.totals) || (before.stale.size ? 'Some lines are kept as they were. Change or remove them before sending.' : null);
    if (problem) { say(problem, 'warning'); return; }
    let yes = false;
    try { yes = await host.ui.confirm({ title: 'Send this invoice?', message: 'Its number and amounts can\'t change after this.', action: 'Send' }); } catch (err) { return; }
    if (!yes) return;
    sending = true;
    $('draft-send').disabled = true;
    try {
      // Read everything a last time: the draft as stored (someone may have changed it while the question was open), the settings
      // (the business's details, the prefix, the days to pay), the clients and rates and what there is to bill.
      const [stored, settings] = await Promise.all([host.storage.get(INVOICE_PREFIX + found.invoice.id), host.settings.get().catch(() => ({})), loadEnv(), loadBillable()]);
      if (!stored || stored.version !== found.version) {
        if (stored) remember(INVOICE_PREFIX + found.invoice.id, stored.value, stored.version);
        render();
        say('Someone else changed this draft just now, so it was not sent. Look at it again and send it.', 'warning');
        return;
      }
      const inv = (state.invoices.get(found.invoice.id) || found).invoice;
      const now = current(inv);
      const again = sendProblem(inv, now.lines, now.totals) || (now.stale.size ? 'Some lines are kept as they were. Change or remove them before sending.' : null);
      if (again) { render(); say(again, 'warning'); return; }
      const issued = today();
      // The next number, with a version-checked write: two sends at once never get the same number.
      const number = await takeNumber({
        read: () => host.storage.get(COUNTER_KEY, ENV),
        write: (value, version) => host.storage.set(COUNTER_KEY, value, { ...ENV, version }),
      });
      const sent = issueInvoice(inv, { lines: now.lines, client: clientOf(inv.client), settings: settings || {}, number, issued });
      try {
        await saveInvoice(sent, { quiet: true });
      } catch (err) {
        // The number was taken but the invoice did not take it: the number is not used again, so the sequence has a gap.
        say(err && err.status === 409 ? `Someone else changed this draft as it was sent, so it was not sent. Number ${sent.number} was not used.` : `${errText(err, 'The invoice could not be sent.')} Number ${sent.number} was not used.`, 'danger');
        return;
      }
      try { await linkSources(sent); } catch (err) { say('It was sent, but what it billed could not be marked as invoiced elsewhere.', 'warning'); }
      say(`Sent as ${sent.number}.`);
    } catch (err) {
      say(err && err.status === 403 ? `Only ${word('owner', { a: true })} can send invoices: their numbers belong to the whole ${word('environment')}.` : errText(err, 'The invoice could not be sent.'), 'danger');
    } finally {
      sending = false;
      render();
    }
  });
  $('invoice-void').addEventListener('click', async () => {
    const found = state.invoices.get(state.draft);
    if (!found || !canIssue) return;
    const got = voidInvoice(found.invoice, today());
    if (got.error) { say(got.error, 'warning'); return; }
    let yes = false;
    try { yes = await host.ui.confirm({ title: 'Void this invoice?', message: `${found.invoice.number} keeps its number and stays here marked Void. What it billed can go on another invoice. To correct an invoice, void it and make a new one.`, action: 'Void', kind: 'destructive' }); } catch (err) { return; }
    if (!yes) return;
    if (!(await saveInvoice(got.invoice))) return;
    try { await host.objects.setLinks(invoicePointer(found.invoice.id), []); } catch (err) { say('It is void, but what it billed may still read as invoiced elsewhere.', 'warning'); }
  });
  async function removePaymentAsk(p) {
    const found = state.invoices.get(state.draft);
    if (!found || !canEdit) return;
    const inv = found.invoice;
    let yes = false;
    try { yes = await host.ui.confirm({ title: 'Remove this payment?', message: `${money(p.amount, inv.currency)} on ${dayShort(p.day)}${p.note ? ` (${p.note})` : ''}.`, action: 'Remove', kind: 'destructive' }); } catch (err) { return; }
    if (!yes) return;
    const got = removePayment(inv, p.id);
    if (got.error) { say(got.error, 'warning'); return; }
    await saveInvoice(got.invoice);
  }
  const payEditor = host.ui.editor($('pay-editor'), { size: 'small', onClose: () => { if (payDay) { payDay.destroy(); payDay = null; } } });
  let payDay = null;
  function openPayment() {
    const found = state.invoices.get(state.draft);
    if (!found || !canEdit || found.invoice.state !== 'sent') return;
    const inv = found.invoice;
    $('p-day').value = today();
    $('p-amount').value = textOfCents(leftCents(inv));
    $('p-note').value = '';
    $('p-left').textContent = `${money(leftCents(inv), inv.currency)} left to pay.`;
    $('pay-form').querySelector('[data-slot="unit"]').textContent = inv.currency;
    formError('p-error', '');
    payDay = host.ui.datePicker($('p-day'), { clearable: false });
    payEditor.open({ focus: $('p-amount') });
    payDay.refresh();
  }
  $('pay-add').addEventListener('click', openPayment);
  $('p-cancel').addEventListener('click', () => payEditor.cancel());
  $('pay-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const found = state.invoices.get(state.draft);
    if (!found) return;
    const a = centsOfText($('p-amount').value);
    if (a.error) { formError('p-error', a.error); $('p-amount').focus(); return; }
    const got = addPayment(found.invoice, { id: host.util.id(), day: $('p-day').value, amount: a.cents, note: $('p-note').value });
    if (got.error) { formError('p-error', got.error); if (got.field) $(`p-${got.field}`).focus(); return; }
    $('p-save').disabled = true;
    const ok = await saveInvoice(got.invoice);
    $('p-save').disabled = false;
    if (ok) payEditor.close();
  });

  function openDraft(id) {
    if (!state.invoices.has(id)) return;
    state.draft = id;
    state.view = 'invoices';
    render();
    loadBillable();
    const head = $('view-draft').querySelector('.sdk-card-title');
    if (head) { head.tabIndex = -1; head.focus({ preventScroll: true }); }
  }
  function closeDraft() {
    const id = state.draft;
    state.draft = null;
    render();
    const back = id && root.querySelector(`#invoice-rows .inv-row[data-id="${id}"] .row-main`);
    if (back) back.focus();
  }
  host.on('header', (e) => { if (e.id === 'back') closeDraft(); });

  // --- Clients -----------------------------------------------------------------------------------------------------------------
  function renderClients() {
    const box = $('client-rows');
    if (!state.envRead) { box.replaceChildren(emptyState('address-book', `Only ${word('owner', { a: true })} can see the clients.`, '', null)); return; }
    const list = [...state.clients.values()].map((x) => x.client).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    if (!list.length) {
      box.replaceChildren(emptyState('address-book', 'No clients yet.', envWrite ? 'Add the people and businesses you bill. One list for every invoice.' : `${word('owner', { a: true, cap: true })} adds the clients.`, envWrite ? { label: 'New client', run: () => openClient(null) } : null));
      return;
    }
    box.replaceChildren(...list.map((c) => row(c.id, {
      title: c.name,
      sub: [c.contact, c.email, c.currency || '', c.rate ? `${money(c.rate, c.currency || envCurrency())} an hour` : ''].filter(Boolean).join(' · '),
    }, () => openClient(c.id))));
  }

  // --- Rates -------------------------------------------------------------------------------------------------------------------
  function renderRates() {
    const box = $('rate-rows');
    if (!state.envRead) { box.replaceChildren(emptyState('user-tie', `Only ${word('owner', { a: true })} can see the rates.`, '', null)); return; }
    const keys = [...new Set([...state.people.map((p) => p.key), ...state.rates.keys()])];
    keys.sort((a, b) => nameOf(a).localeCompare(nameOf(b)) || a.localeCompare(b));
    if (!keys.length) {
      box.replaceChildren(emptyState('user-tie', 'No rates yet.', inSpace ? '' : `Set each person's rate in a ${word('space')}'s Invoices, where its people are listed.`, null));
      return;
    }
    box.replaceChildren(...keys.map((k) => {
      const r = (state.rates.get(k) || {}).rate;
      const here = state.people.some((p) => p.key === k);
      return row(k, {
        title: nameOf(k),
        sub: [r ? '' : 'No rate', inSpace && !here ? `Not in this ${word('space')}` : ''].filter(Boolean).join(' · '),
        amount: r ? `${money(r.amount, r.currency || envCurrency())} an hour` : '',
      }, envWrite ? () => openRate(k) : null);
    }));
  }

  // --- the window around it: add, status line, Back ------------------------------------------------------------------------------
  let headerKey = '';
  function chrome() {
    const add = [];
    if (state.draft) { if (canEdit && (state.invoices.get(state.draft) || {}).invoice.state === 'draft') add.push({ id: 'line', label: 'Add a line', icon: 'plus' }); }
    else if (state.view === 'invoices' && canEdit && state.envRead) add.push({ id: 'invoice', label: 'New invoice', icon: 'plus' });
    else if (state.view === 'clients' && envWrite && state.envRead) add.push({ id: 'client', label: 'New client', icon: 'plus' });
    host.add.set(add).catch(() => {});
    const all = allInvoices();
    const drafts = all.filter((i) => i.state === 'draft').length;
    const unpaid = all.filter((i) => i.state === 'sent');
    const late = unpaid.filter((i) => standing(i, today()).late).length;
    const words = [drafts ? `${drafts} ${drafts === 1 ? 'draft' : 'drafts'}` : '', unpaid.length ? `${unpaid.length} to be paid` : '', late ? `${late} late` : ''].filter(Boolean).join(' · ');
    const text = inSpace ? (words || (all.length ? 'Nothing to be paid.' : 'No invoices yet.')) : `${state.clients.size} ${state.clients.size === 1 ? 'client' : 'clients'}`;
    host.status.set([{ text, icon: 'file-invoice-dollar' }]).catch(() => {});
    const items = state.draft ? [{ id: 'back', title: 'Back to invoices', icon: 'arrow-left', zone: 'start' }] : [];
    const key = JSON.stringify(items);
    if (key !== headerKey && host.header) { headerKey = key; host.header.set(items).catch(() => {}); }
    standardActions();
  }
  host.on('add', (e) => {
    if (e.id === 'invoice') openNew();
    else if (e.id === 'client') openClient(null);
    else if (e.id === 'line') openLine(null);
  });

  // --- New invoice ---------------------------------------------------------------------------------------------------------------
  const newDates = { from: null, to: null };
  const newEditor = host.ui.editor($('new-editor'), { size: 'small', onClose: () => { for (const k of ['from', 'to']) if (newDates[k]) { newDates[k].destroy(); newDates[k] = null; } } });
  const formError = (id, text) => { $(id).textContent = text; $(id).hidden = !text; };
  function openNew() {
    if (!canEdit || !state.envRead) return;
    const clients = [...state.clients.values()].map((x) => x.client).sort((a, b) => a.name.localeCompare(b.name));
    const sel = $('n-client');
    sel.replaceChildren(...clients.map((c) => Object.assign(document.createElement('option'), { value: c.id, textContent: c.name })));
    sel.disabled = !clients.length;
    $('n-client-hint').textContent = clients.length ? '' : (envWrite ? 'Add a client first, under Clients.' : `There are no clients yet. ${word('owner', { a: true, cap: true })} adds them.`);
    $('n-save').disabled = !clients.length;
    $('n-from').value = monthStart();
    $('n-to').value = today();
    formError('n-error', '');
    for (const k of ['from', 'to']) newDates[k] = host.ui.datePicker($(`n-${k}`), { clearable: false });
    newEditor.open({ focus: clients.length ? sel : $('n-cancel') });
    for (const k of ['from', 'to']) newDates[k].refresh();
  }
  $('n-cancel').addEventListener('click', () => newEditor.cancel());
  $('new-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const client = clientOf($('n-client').value);
    if (!client) { formError('n-error', 'Pick a client.'); return; }
    const from = $('n-from').value;
    const to = $('n-to').value;
    if (!isInvDay(from) || !isInvDay(to)) { formError('n-error', 'Give both days, such as 2026-10-14.'); return; }
    if (from > to) { formError('n-error', 'The first day is on or before the last.'); return; }
    const id = host.util.id();
    const inv = { id, state: 'draft', client: client.id, clientName: client.name, currency: invoiceCurrency(client, spaceCurrency(), envCurrency()), from, to, lines: [], taxes: [], payments: [], notes: '' };
    $('n-save').disabled = true;
    const ok = await saveInvoice(inv);
    $('n-save').disabled = false;
    if (!ok) return;
    newEditor.close();
    openDraft(id);
  });

  // --- a line ----------------------------------------------------------------------------------------------------------------------
  const lineEditor = host.ui.editor($('line-editor'), { size: 'medium' });
  let lineEditing = null;
  function openLine(id) {
    const found = state.invoices.get(state.draft);
    if (!found || !canEdit) return;
    const inv = found.invoice;
    const l = id ? current(inv).lines.find((x) => x.id === id) : null;
    if (id && !l) return;
    lineEditing = { id: id || null, sourced: Boolean(l && l.ref) };
    $('line-title').textContent = id ? 'Change this line' : 'Add a line';
    $('l-text').value = l ? l.text : '';
    $('l-hours').value = l && !l.ref ? hoursField(l.minutes) : '';
    $('l-rate').value = l && !l.ref && l.rate ? textOfCents(l.rate) : '';
    $('l-amount').value = l && !l.ref && !(l.minutes && l.rate) ? textOfCents(l.amount) : '';
    for (const u of $('line-form').querySelectorAll('[data-slot="unit"]')) u.textContent = inv.currency;
    hide($('l-hand'), lineEditing.sourced);
    hide($('l-hint'), lineEditing.sourced);
    $('l-source').textContent = lineEditing.sourced ? `Worked out from where it came from: ${l.minutes && l.rate ? `${timeWords(l.minutes, l.rate, inv.currency)}, ` : ''}${money(l.amount, inv.currency)}. Change the hours or the cost there.` : '';
    hide($('l-source'), !lineEditing.sourced);
    hide($('l-delete'), !id);
    formError('l-error', '');
    lineEditor.open({ focus: $('l-text') });
  }
  $('line-add').addEventListener('click', () => openLine(null));
  $('l-cancel').addEventListener('click', () => lineEditor.cancel());
  $('line-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const found = state.invoices.get(state.draft);
    if (!found || !lineEditing) return;
    const inv = found.invoice;
    const lines = current(inv).lines.slice();
    let line;
    if (lineEditing.sourced) {
      const text = invLine($('l-text').value, 200);
      if (!text) { formError('l-error', 'Say what the line is for.'); $('l-text').focus(); return; }
      const i = lines.findIndex((x) => x.id === lineEditing.id);
      if (i < 0) return;
      lines[i] = { ...lines[i], text };
    } else {
      const got = handLine({ id: lineEditing.id || host.util.id(), text: $('l-text').value, hours: $('l-hours').value, rate: $('l-rate').value, amount: $('l-amount').value });
      if (got.error) { formError('l-error', got.error); $(`l-${got.field}`).focus(); return; }
      line = got.line;
      const i = lines.findIndex((x) => x.id === line.id);
      if (i >= 0) lines[i] = line;
      else if (lines.length >= MAX_LINES) { formError('l-error', `An invoice holds at most ${MAX_LINES} lines.`); return; } else lines.push(line);
    }
    if (await saveInvoice({ ...inv, lines })) lineEditor.close();
  });
  $('l-delete').addEventListener('click', async () => {
    const found = state.invoices.get(state.draft);
    if (!found || !lineEditing || !lineEditing.id) return;
    const lines = current(found.invoice).lines.filter((x) => x.id !== lineEditing.id);
    if (await saveInvoice({ ...found.invoice, lines })) lineEditor.close();
  });

  // --- a tax ---------------------------------------------------------------------------------------------------------------------------
  const taxEditor = host.ui.editor($('tax-editor'), { size: 'small' });
  let taxEditing = null;
  function openTax(index) {
    const found = state.invoices.get(state.draft);
    if (!found || !canEdit) return;
    const t = index === null ? null : found.invoice.taxes[index];
    taxEditing = { index: t ? index : null };
    $('tax-title').textContent = t ? 'Change this tax' : 'Add a tax';
    $('x-label').value = t ? t.label : '';
    $('x-percent').value = t ? String(t.percent) : '';
    hide($('x-delete'), !t);
    formError('x-error', '');
    taxEditor.open({ focus: $('x-label') });
  }
  $('tax-add').addEventListener('click', () => openTax(null));
  $('x-cancel').addEventListener('click', () => taxEditor.cancel());
  $('tax-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const found = state.invoices.get(state.draft);
    if (!found || !taxEditing) return;
    const label = invLine($('x-label').value, 40);
    if (!label) { formError('x-error', 'Name the tax, such as VAT.'); $('x-label').focus(); return; }
    const p = percentOfText($('x-percent').value);
    if (p.error) { formError('x-error', p.error); $('x-percent').focus(); return; }
    const taxes = found.invoice.taxes.slice();
    const tax = { label, percent: percentOfMilli(p.milli) };
    if (taxEditing.index === null) taxes.push(tax); else taxes[taxEditing.index] = tax;
    if (await saveInvoice({ ...found.invoice, lines: current(found.invoice).lines, taxes })) taxEditor.close();
  });
  $('x-delete').addEventListener('click', async () => {
    const found = state.invoices.get(state.draft);
    if (!found || !taxEditing || taxEditing.index === null) return;
    const taxes = found.invoice.taxes.filter((_, i) => i !== taxEditing.index);
    if (await saveInvoice({ ...found.invoice, lines: current(found.invoice).lines, taxes })) taxEditor.close();
  });

  // --- a client ------------------------------------------------------------------------------------------------------------------------
  let clientCurrency = null;
  const clientEditor = host.ui.editor($('client-editor'), { size: 'medium', onClose: () => { if (clientCurrency) { clientCurrency.destroy(); clientCurrency = null; } } });
  let clientEditing = null;
  function openClient(id) {
    const found = id ? state.clients.get(id) : null;
    if (id && !found) return;
    if (!id && !envWrite) return;
    const c = found ? found.client : { name: '', contact: '', email: '', address: '', taxId: '', currency: '', rate: null };
    const readOnly = !envWrite;
    clientEditing = { id: id || null, version: found ? found.version : undefined, readOnly };
    $('client-title').textContent = id ? (readOnly ? c.name : 'Change this client') : 'New client';
    $('c-readonly').textContent = readOnly ? `Only ${word('owner', { a: true })} can change a client.` : '';
    hide($('c-readonly'), !readOnly);
    $('c-name').value = c.name;
    $('c-contact').value = c.contact;
    $('c-email').value = c.email;
    $('c-address').value = c.address;
    $('c-taxid').value = c.taxId;
    $('c-rate').value = c.rate ? textOfCents(c.rate) : '';
    clientCurrency = host.ui.currencySelect($('c-currency'), { value: c.currency || '', empty: true, onChange: (code) => { $('client-form').querySelector('[data-slot="unit"]').textContent = code || envCurrency(); } });
    $('client-form').querySelector('[data-slot="unit"]').textContent = c.currency || envCurrency();
    for (const el of $('client-form').querySelectorAll('input, select, textarea')) el.disabled = readOnly;
    hide($('c-actions'), readOnly);
    hide($('c-delete'), readOnly || !id);
    formError('c-error', '');
    clientEditor.open({ focus: readOnly ? clientEditor.element : $('c-name') });
  }
  $('c-cancel').addEventListener('click', () => clientEditor.cancel());
  $('client-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const ed = clientEditing;
    if (!ed || ed.readOnly) return;
    const name = invLine($('c-name').value, 120);
    if (!name) { formError('c-error', 'Give the client a name.'); $('c-name').focus(); return; }
    const email = cleanEmail($('c-email').value);
    if (email === undefined) { formError('c-error', 'That isn\'t an email address.'); $('c-email').focus(); return; }
    const rateText = $('c-rate').value.trim();
    const rate = rateText ? centsOfText(rateText) : { cents: null };
    if (rate.error) { formError('c-error', rate.error); $('c-rate').focus(); return; }
    const value = clientValue({ name, contact: invLine($('c-contact').value, 120), email, address: invText($('c-address').value, 500), taxId: invLine($('c-taxid').value, 60), currency: $('c-currency').value, rate: rate.cents });
    $('c-save').disabled = true;
    try {
      await saveEnv(CLIENT_PREFIX + (ed.id || host.util.id()), value, ed.version);
      clientEditor.close();
    } catch (err) {
      formError('c-error', err && err.status === 409 ? 'Someone else changed this client while you had it open. Close it and open it again.' : errText(err, 'The client could not be saved.'));
    } finally { $('c-save').disabled = false; }
  });
  $('c-delete').addEventListener('click', async () => {
    const ed = clientEditing;
    if (!ed || !ed.id || ed.readOnly) return;
    let yes = false;
    try { yes = await host.ui.confirm({ title: 'Delete this client?', message: 'Invoices already made for it keep its name.', action: 'Delete', kind: 'destructive' }); } catch (err) { return; }
    if (!yes) return;
    try { await deleteEnv(CLIENT_PREFIX + ed.id, ed.version); clientEditor.close(); } catch (err) { formError('c-error', errText(err, 'The client could not be deleted.')); }
  });

  // --- a person's rate -----------------------------------------------------------------------------------------------------------------
  let rateCurrency = null;
  const rateEditor = host.ui.editor($('rate-editor'), { size: 'small', onClose: () => { if (rateCurrency) { rateCurrency.destroy(); rateCurrency = null; } } });
  let rateEditing = null;
  function openRate(key) {
    if (!envWrite) return;
    const found = state.rates.get(key);
    const r = found ? found.rate : null;
    rateEditing = { key, version: found ? found.version : undefined };
    $('rate-title').textContent = `${nameOf(key)}'s rate`;
    $('r-amount').value = r ? textOfCents(r.amount) : '';
    rateCurrency = host.ui.currencySelect($('r-currency'), { value: (r && r.currency) || '', empty: true, onChange: (code) => { $('rate-form').querySelector('[data-slot="unit"]').textContent = code || envCurrency(); } });
    $('rate-form').querySelector('[data-slot="unit"]').textContent = (r && r.currency) || envCurrency();
    formError('r-error', '');
    rateEditor.open({ focus: $('r-amount') });
  }
  $('r-cancel').addEventListener('click', () => rateEditor.cancel());
  $('rate-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const ed = rateEditing;
    if (!ed) return;
    const text = $('r-amount').value.trim();
    $('r-save').disabled = true;
    try {
      if (!text) { if (ed.version !== undefined) await deleteEnv(RATE_PREFIX + ed.key, ed.version); rateEditor.close(); return; }
      const got = centsOfText(text);
      if (got.error) { formError('r-error', got.error); $('r-amount').focus(); return; }
      await saveEnv(RATE_PREFIX + ed.key, rateValue({ amount: got.cents, currency: $('r-currency').value, name: nameOf(ed.key) === 'Someone who left' ? '' : nameOf(ed.key) }), ed.version);
      rateEditor.close();
    } catch (err) {
      formError('r-error', err && err.status === 409 ? 'Someone else changed this rate while you had it open. Close it and open it again.' : errText(err, 'The rate could not be saved.'));
    } finally { $('r-save').disabled = false; }
  });

  // --- Print and Share (plan-timesheets-invoicing.md step 6) -----------------------------------------------------------------------
  // Both are the host's standard entries, offered while an invoice is open: Print for any invoice, Share for a sent or paid one and
  // only for people with the `share` permission (the server holds that rule too, server/page-share.js). Both read only the invoice
  // (invoices-lib-print.js); a draft prints as it stands now, with "Draft" across it.
  const longDay = (d) => host.util.parseYmd(d).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  const fmt = { money, day: longDay, hours: hoursWords };
  const openInvoice = () => { const found = state.draft ? state.invoices.get(state.draft) : null; return found ? found.invoice : null; };
  let standardKey = null;
  function standardActions() {
    if (!host.standard) return;
    const inv = openInvoice();
    const key = inv ? `${inv.id}:${inv.state}` : '';
    if (key === standardKey) return;
    standardKey = key;
    const share = inv && mayShare(inv) && host.share ? { share: { run: openShare, permission: 'share' } } : {};
    host.standard.set(inv ? { print: { run: preparePrint }, ...share } : {}).catch(() => {});
  }
  const endPrint = () => {
    $('app').classList.remove('inv-printing');
    const sheet = $('inv-print');
    if (sheet) sheet.remove();
  };
  // The business's logo, read from the module's environment uploads when the page is printed (never kept in the invoice): the newest
  // picture there, or null (none, or this person may not read the environment's files).
  async function logoFile() {
    try { const files = await host.uploads.list(ENV); return files.length ? files[files.length - 1] : null; } catch (err) { return null; }
  }
  async function preparePrint() {
    let inv = openInvoice();
    if (!inv) return false;
    if (inv.state === 'draft') {
      const settings = await host.settings.get().catch(() => ({}));
      inv = draftForPrint(inv, current(inv), clientOf(inv.client), settings || {});
    }
    endPrint();
    const sheet = document.createElement('div');
    sheet.id = 'inv-print';
    sheet.className = 'inv-print';
    sheet.innerHTML = printHtml(inv, fmt); // every word escaped by printHtml
    $('app').append(sheet);
    const logo = await logoFile();
    if (logo) {
      const img = sheet.querySelector('.ip-logo');
      const src = await host.uploads.url(logo.id, ENV).catch(() => '');
      if (src) {
        await new Promise((done) => { img.onload = done; img.onerror = done; setTimeout(done, 4000); img.src = src; });
        img.hidden = !img.naturalWidth;
      }
    }
    $('app').classList.add('inv-printing');
    return true;
  }
  if (host.standard) host.on('printed', endPrint);
  async function openShare() {
    const inv = openInvoice();
    if (!inv || !mayShare(inv)) return;
    // The copy is the invoice as it is when the link is made; a payment recorded later shows only once the maker updates it. The
    // links are made about this invoice, so "Links already made" lists its links only.
    await host.share.page({ title: 'Share this invoice', list: SHARE_KINDS, words: { section: 'part', row: 'row' }, about: inv.id, build: () => shareDocument(inv, fmt) });
  }

  // --- Logo (the module's own page) ----------------------------------------------------------------------------------------------
  // One picture, the environment's, which an owner adds, changes or removes here. It prints at the top of every invoice, sent ones
  // too, because it is read when the page is printed. A shared link carries no pictures.
  const LOGO_BYTES = 2 * 1024 * 1024; // the manifest's uploads.maxBytes
  const canLogo = !inSpace && isOwner;
  async function loadLogo() {
    if (inSpace) return;
    const file = await logoFile();
    const url = file ? await host.uploads.url(file.id, ENV).catch(() => '') : '';
    state.logo = file && url ? { file, url } : null;
  }
  function renderLogo() {
    const box = $('logo-box');
    const parts = [];
    if (state.logo) {
      const pic = document.createElement('img');
      pic.className = 'logo-pic';
      pic.alt = 'Your logo';
      pic.src = state.logo.url;
      parts.push(pic);
    } else {
      parts.push(emptyState('image', 'No logo yet.', canLogo ? 'Add one and it prints at the top of your invoices.' : `${word('owner', { a: true, cap: true })} adds the logo.`, canLogo ? { label: 'Add a logo', run: () => $('logo-file').click() } : null));
    }
    box.replaceChildren(...parts);
    hide($('logo-actions'), !canLogo || !state.logo);
  }
  $('logo-file').accept = host.uploads.accept;
  $('logo-change').addEventListener('click', () => $('logo-file').click());
  $('logo-file').addEventListener('change', async () => {
    const f = $('logo-file').files && $('logo-file').files[0];
    $('logo-file').value = '';
    if (!f || !canLogo) return;
    try {
      const ready = await host.uploads.prepare(f, { long: 1200, maxBytes: LOGO_BYTES });
      const old = await host.uploads.list(ENV).catch(() => []);
      const file = await host.uploads.retry(() => host.uploads.put(ready.main, { name: 'logo', scope: 'environment' }));
      for (const o of old) if (o.id !== file.id) await host.uploads.remove(o.id, ENV).catch(() => {});
      await loadLogo();
      render();
      say('Logo saved.');
    } catch (err) { say(errText(err, 'The logo could not be saved.'), 'danger'); }
  });
  $('logo-remove').addEventListener('click', async () => {
    if (!canLogo || !state.logo) return;
    let yes = false;
    try { yes = await host.ui.confirm({ title: 'Remove the logo?', message: 'Invoices print without a logo until you add one again.', action: 'Remove', kind: 'destructive' }); } catch (err) { return; }
    if (!yes) return;
    try {
      for (const o of await host.uploads.list(ENV)) await host.uploads.remove(o.id, ENV);
      await loadLogo();
      render();
    } catch (err) { say(errText(err, 'The logo could not be removed.'), 'danger'); }
  });

  // --- an invoice opened from elsewhere ------------------------------------------------------------------------------------------------
  if (host.objects && host.objects.onOpen) {
    host.objects.onOpen((ref) => {
      if (ref.module !== info.module.id || ref.kind !== 'invoice') return;
      const show = () => openDraft(ref.id);
      if (state.loaded) show(); else state.openWanted = show;
    });
  }

  // --- start -----------------------------------------------------------------------------------------------------------------------------
  fit();
  new ResizeObserver(fit).observe(host.rootElement);
  try {
    const last = localStorage.getItem(`invoices-view-${inSpace ? 'space' : 'env'}`);
    if (VIEWS.some((v) => v.id === last)) state.view = last;
  } catch (err) { /* the default */ }
  viewSwitch = host.ui.viewSwitch({ id: 'view', label: 'View', options: VIEWS, value: state.view, onChange: showView });
  let wired = false;
  async function load() {
    $('msg').hidden = true;
    $('loading').hidden = true;
    $('app').hidden = false;
    try {
      const [people] = await Promise.all([host.people().catch(() => []), loadEnv(), loadInvoices(), loadBillable(), loadLogo()]);
      state.people = Array.isArray(people) ? people : [];
      await Promise.all(['plus', 'file-invoice-dollar', 'address-book', 'user-tie', 'clock', 'list', 'percent', 'arrow-left', 'money-bill', 'paper-plane', 'image'].map(wantIcon));
      state.loaded = true;
      render();
      if (!wired) {
        wired = true;
        const timer = setInterval(() => { if (!host.rootElement.isConnected) clearInterval(timer); else if (state.draft && !document.hidden) loadBillable(); }, 30000);
        window.addEventListener('focus', () => { if (state.draft) loadBillable(); });
        document.addEventListener('visibilitychange', () => { if (!document.hidden && state.draft) loadBillable(); });
        host.on('space', () => { if (state.loaded) render(); });
      }
      if (state.openWanted) { const f = state.openWanted; state.openWanted = null; f(); }
    } catch (err) {
      $('app').hidden = true;
      showMsg('Invoices could not load', err.message, load);
    }
  }
  await load();
})();
