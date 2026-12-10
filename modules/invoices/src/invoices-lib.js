  // The Invoices module's model: no page in it, so the page and the module's tests use one copy (plan-timesheets-invoicing.md,
  // Invoices). Every money field is whole cents (invoices-lib-money.js); nothing here multiplies a float.
  //
  // Environment scope (one list for the business, decision 6):
  //   client:<id>   { name, contact?, email?, address?, taxId?, currency?, rate? }   text only; the email is shown, never sent to.
  //                 `rate` is cents per hour in the client's currency (its `currency`, else the environment's).
  //   rate:<key>    { amount, currency?, name? }   a person's rate: `amount` cents per hour, `currency` (else the environment's),
  //                 `name` their name when it was set, so a rate still reads where the person is not listed.
  // Space scope (one invoice bills one space):
  //   invoice:<id>  { state, title, client, clientName, currency, from?, to?, lines, taxes, totals, payments, notes,
  //                   number?, issued?, due?, paid? }
  //     state     "draft" | "sent" | "paid" | "void"; only "draft" is made in this version (sending, paying and voiding come later)
  //     title     what other modules show: the number once it has one, else "Draft for <client>"
  //     client    the client's id; clientName its name when last saved (a client removed later still reads)
  //     currency  one three-letter code for the whole invoice
  //     from, to  the dates whose billable work the draft offers (YYYY-MM-DD)
  //     lines     [{ id, text, minutes?, rate?, amount, ref? }]: `amount` and `rate` cents; `ref` the time entry or cost billed
  //     taxes     [{ label, percent }]: `percent` a number 0 to 100, up to three decimals
  //     totals    { subtotal, tax, total } in cents, worked out by totalsOf
  //     payments  [] in this version
  //   The summary maps title, when (issued) and done (paid), and never an amount: an invoice is money coming in, not a cost, so
  //   Budget's has=amount never pulls it in.
  const CLIENT_PREFIX = 'client:';
  const RATE_PREFIX = 'rate:';
  const INVOICE_PREFIX = 'invoice:';
  const INVOICE_STATES = ['draft', 'sent', 'paid', 'void'];
  const MAX_LINES = 200;
  const MAX_TAXES = 10;

  const invLine = (x, n) => String(x == null ? '' : x).replace(/[\x00-\x1f\x7f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
  const invText = (x, n) => String(x == null ? '' : x).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '').trim().slice(0, n);
  const isCurrency = (c) => typeof c === 'string' && /^[A-Z]{3}$/.test(c);
  const isInvDay = (s) => {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  };
  const cleanInvRef = (r) => (r && typeof r === 'object' && !Array.isArray(r) && typeof r.module === 'string' && typeof r.kind === 'string' && typeof r.id === 'string' && r.id
    ? { module: r.module, kind: r.kind, id: r.id, ...(typeof r.scope === 'string' ? { scope: r.scope } : {}), ...(typeof r.space === 'string' ? { space: r.space } : {}) }
    : null);
  const pointerKey = (r) => (r ? `${r.module}:${r.kind}:${r.scope || ''}:${r.space || ''}:${r.id}` : '');

  // --- clients ---------------------------------------------------------------------------------------------------------
  function cleanClient(id, v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    const name = invLine(v.name, 120);
    if (!name) return null;
    return {
      id: String(id),
      name,
      contact: invLine(v.contact, 120),
      email: invLine(v.email, 200),
      address: invText(v.address, 500),
      taxId: invLine(v.taxId, 60),
      currency: isCurrency(v.currency) ? v.currency : '',
      rate: isCents(v.rate) ? v.rate : null,
    };
  }
  const clientValue = (c) => ({
    name: invLine(c.name, 120),
    ...(c.contact ? { contact: c.contact } : {}),
    ...(c.email ? { email: c.email } : {}),
    ...(c.address ? { address: c.address } : {}),
    ...(c.taxId ? { taxId: c.taxId } : {}),
    ...(isCurrency(c.currency) ? { currency: c.currency } : {}),
    ...(isCents(c.rate) ? { rate: c.rate } : {}),
  });
  // An email address as a person types it: '' (none), the address, or undefined when it can't be one.
  const cleanEmail = (x) => { const t = invLine(x, 200); if (!t) return ''; return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t) ? t : undefined; };

  // --- a person's rate -------------------------------------------------------------------------------------------------
  function cleanRate(key, v) {
    if (!v || typeof v !== 'object' || Array.isArray(v) || !isCents(v.amount)) return null;
    return { key: String(key), amount: v.amount, currency: isCurrency(v.currency) ? v.currency : '', name: invLine(v.name, 80) };
  }
  const rateValue = (r) => ({ amount: r.amount, ...(isCurrency(r.currency) ? { currency: r.currency } : {}), ...(r.name ? { name: invLine(r.name, 80) } : {}) });

  // The currency an invoice is in: the client's if set, else the space's (its budget's), else the environment's.
  const invoiceCurrency = (client, spaceCurrency, envCurrency) => (client && isCurrency(client.currency) ? client.currency : isCurrency(spaceCurrency) ? spaceCurrency : envCurrency);

  // The rate in force for a person's hours on an invoice: the client's rate if it has one, else the person's. Answers
  // { cents, from: 'client' | 'person' }, or { error: 'none' } (no rate), or { error: 'currency', currency } (a rate in another
  // currency than the invoice's: never converted).
  function rateFor({ client, personKey, rates, currency, envCurrency }) {
    let cents = null;
    let in_ = '';
    let from = '';
    if (client && isCents(client.rate)) { cents = client.rate; in_ = client.currency || envCurrency; from = 'client'; }
    else {
      const r = rates && personKey ? (rates instanceof Map ? rates.get(personKey) : rates[personKey]) : null;
      if (r && isCents(r.amount)) { cents = r.amount; in_ = r.currency || envCurrency; from = 'person'; }
    }
    if (cents === null) return { error: 'none' };
    if (in_ !== currency) return { error: 'currency', currency: in_ };
    return { cents, from };
  }
  // The sentence for a currency refused: the invoice's code, and who does not convert (`who`: the module's name as shown).
  const currencyRefusal = (currency, who) => `This invoice is in ${currency}. ${who} does not convert currencies.`;

  // --- the invoice -----------------------------------------------------------------------------------------------------
  function cleanLine(v) {
    if (!v || typeof v !== 'object' || Array.isArray(v) || typeof v.id !== 'string' || !v.id) return null;
    if (!isCents(v.amount)) return null;
    const minutes = Number.isSafeInteger(v.minutes) && v.minutes > 0 && v.minutes <= 100000 ? v.minutes : null;
    return {
      id: v.id.slice(0, 64),
      text: invLine(v.text, 200),
      ...(minutes ? { minutes } : {}),
      ...(isCents(v.rate) ? { rate: v.rate } : {}),
      amount: v.amount,
      ...(cleanInvRef(v.ref) ? { ref: cleanInvRef(v.ref) } : {}),
    };
  }
  function cleanTax(v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    const label = invLine(v.label, 40);
    const milli = milliOfPercent(v.percent);
    if (!label || milli === null) return null;
    return { label, percent: percentOfMilli(milli) };
  }
  function cleanInvoice(id, v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    if (!INVOICE_STATES.includes(v.state) || !isCurrency(v.currency)) return null;
    const lines = (Array.isArray(v.lines) ? v.lines : []).map(cleanLine).filter(Boolean).slice(0, MAX_LINES);
    const taxes = (Array.isArray(v.taxes) ? v.taxes : []).map(cleanTax).filter(Boolean).slice(0, MAX_TAXES);
    const t = totalsOf(lines, taxes);
    return {
      id: String(id),
      state: v.state,
      client: typeof v.client === 'string' ? v.client.slice(0, 128) : '',
      clientName: invLine(v.clientName, 120),
      currency: v.currency,
      from: isInvDay(v.from) ? v.from : '',
      to: isInvDay(v.to) ? v.to : '',
      lines,
      taxes,
      totals: { subtotal: t.subtotal, tax: t.tax, total: t.total },
      payments: Array.isArray(v.payments) ? v.payments : [],
      notes: invText(v.notes, 2000),
      ...(typeof v.number === 'string' && v.number ? { number: invLine(v.number, 40) } : {}),
      ...(isInvDay(v.issued) ? { issued: v.issued } : {}),
      ...(isInvDay(v.due) ? { due: v.due } : {}),
      ...(v.paid === true ? { paid: true } : {}),
    };
  }
  // What other modules show for an invoice: its number, else "Draft for <client>".
  const invoiceTitle = (inv) => (inv.number ? inv.number : `Draft for ${inv.clientName || 'a client'}`);
  // What is stored for an invoice: the totals worked out again from its lines and taxes, so they always agree.
  function invoiceValue(inv) {
    const lines = (inv.lines || []).map(cleanLine).filter(Boolean).slice(0, MAX_LINES);
    const taxes = (inv.taxes || []).map(cleanTax).filter(Boolean).slice(0, MAX_TAXES);
    const t = totalsOf(lines, taxes);
    return {
      state: INVOICE_STATES.includes(inv.state) ? inv.state : 'draft',
      title: invLine(invoiceTitle(inv), 120),
      client: inv.client || '',
      clientName: invLine(inv.clientName, 120),
      currency: inv.currency,
      ...(isInvDay(inv.from) ? { from: inv.from } : {}),
      ...(isInvDay(inv.to) ? { to: inv.to } : {}),
      lines,
      taxes,
      totals: { subtotal: t.subtotal, tax: t.tax, total: t.total },
      payments: Array.isArray(inv.payments) ? inv.payments : [],
      notes: invText(inv.notes, 2000),
      ...(inv.number ? { number: inv.number } : {}),
      ...(inv.issued ? { issued: inv.issued } : {}),
      ...(inv.due ? { due: inv.due } : {}),
      ...(inv.paid === true ? { paid: true } : {}),
    };
  }

  // --- what a draft may bill -------------------------------------------------------------------------------------------
  // The pointers billed by invoices that are not void (drafts count: one thing is never on two invoices), leaving out `exceptId`.
  function billedRefs(invoices, exceptId) {
    const out = new Set();
    for (const inv of invoices) {
      if (!inv || inv.state === 'void' || inv.id === exceptId) continue;
      for (const l of inv.lines || []) if (l.ref) out.add(pointerKey(l.ref));
    }
    return out;
  }
  // A billable summary as a source: a time entry (it has `minutes` and `person`) or a cost (it has an `amount`). Found by the
  // fields a summary carries, never by module name. null for anything else.
  function sourceOf(s) {
    if (!s || !s.ref || s.billable !== true) return null;
    const ref = cleanInvRef(s.ref);
    if (!ref) return null;
    const when = isInvDay(String(s.when || '').slice(0, 10)) ? String(s.when).slice(0, 10) : '';
    if (Number.isSafeInteger(s.minutes) && s.minutes > 0 && typeof s.person === 'string') return { kind: 'time', ref, title: invLine(s.title, 200), when, minutes: s.minutes, person: s.person };
    const cents = centsOfNumber(s.amount);
    if (cents !== null) return { kind: 'cost', ref, title: invLine(s.title, 200), when, cents, paid: s.done !== false };
    return null;
  }
  // A source priced for this invoice: { ...source, amount, rate?, error? } where `error` is 'none' (no rate), 'currency' (a rate
  // or cost in another currency, with `currency`) or 'unpaid' (a cost with only a planned amount).
  function priceSource(src, o) {
    if (src.kind === 'time') {
      const r = rateFor({ client: o.client, personKey: src.person, rates: o.rates, currency: o.currency, envCurrency: o.envCurrency });
      if (r.error) return { ...src, error: r.error, ...(r.currency ? { currency: r.currency } : {}) };
      return { ...src, rate: r.cents, rateFrom: r.from, amount: timeCents(src.minutes, r.cents) };
    }
    if (!src.paid) return { ...src, error: 'unpaid' };
    if (o.spaceCurrency !== o.currency) return { ...src, error: 'currency', currency: o.spaceCurrency };
    return { ...src, amount: src.cents };
  }
  // What a draft offers: the billable sources in its dates (a cost with no date always) that no other invoice bills and that are
  // not on the draft already, priced. Oldest first.
  function offersFor(summaries, o) {
    const taken = o.billed || new Set();
    const onDraft = new Set((o.lines || []).filter((l) => l.ref).map((l) => pointerKey(l.ref)));
    const out = [];
    for (const s of summaries || []) {
      const src = sourceOf(s);
      if (!src) continue;
      const k = pointerKey(src.ref);
      if (taken.has(k) || onDraft.has(k)) continue;
      if (src.when && ((o.from && src.when < o.from) || (o.to && src.when > o.to))) continue;
      if (!src.when && src.kind === 'time') continue;
      out.push(priceSource(src, o));
    }
    return out.sort((a, b) => (a.when || '').localeCompare(b.when || '') || a.title.localeCompare(b.title));
  }
  // A priced source as a line. Refuses one with an error.
  function lineOf(priced, id, text) {
    if (priced.error || !isCents(priced.amount)) throw new Error('That can\'t be billed yet.');
    return { id, text: invLine(text || priced.title, 200) || (priced.kind === 'time' ? 'Time' : 'Cost'), ...(priced.kind === 'time' ? { minutes: priced.minutes, rate: priced.rate } : {}), amount: priced.amount, ref: priced.ref };
  }
  // A draft's lines worked out again from their sources as they are now (a draft follows its sources until it is sent): a line whose
  // source is still billable and priced takes its minutes, rate and amount from it; one whose source is gone, no longer billable
  // or can't be priced keeps what it had and is named in `stale` (by line id, with the reason). Hand lines are kept as they are.
  function refreshLines(lines, summaries, o) {
    const byKey = new Map();
    for (const s of summaries || []) { const src = sourceOf(s); if (src) byKey.set(pointerKey(src.ref), src); }
    const stale = new Map();
    const next = (lines || []).map((l) => {
      if (!l.ref) return l;
      const src = byKey.get(pointerKey(l.ref));
      if (!src) { stale.set(l.id, 'gone'); return l; }
      const p = priceSource(src, o);
      if (p.error) { stale.set(l.id, p.error); return l; }
      return { ...l, ...(p.kind === 'time' ? { minutes: p.minutes, rate: p.rate } : {}), amount: p.amount };
    });
    return { lines: next, stale };
  }

  // --- a hand line ---------------------------------------------------------------------------------------------------------
  // Hours a person types for a hand line: "1:30" or "1.5" (hours), as whole minutes; '' is none. { minutes } | { minutes: null } | { error }.
  function minutesOfText(text) {
    const t = String(text == null ? '' : text).trim().replace(',', '.');
    if (!t) return { minutes: null };
    let m;
    let minutes;
    if ((m = /^(\d{1,4}):(\d{2})$/.exec(t))) { if (Number(m[2]) > 59) return { error: 'The minutes after the colon go up to 59.' }; minutes = Number(m[1]) * 60 + Number(m[2]); }
    else if ((m = /^(\d{1,4})(?:\.(\d{1,2}))?$/.exec(t))) minutes = Number(m[1]) * 60 + roundDiv(Number((m[2] || '').padEnd(2, '0')) * 60, 100);
    else return { error: 'Write the hours as 1:30 or 1.5.' };
    if (minutes < 1) return { error: 'The hours are above zero.' };
    if (minutes > 100000) return { error: 'That is too many hours for one line.' };
    return { minutes };
  }
  // Hours in words: "1 h 30 m", "3 h", "45 m".
  function hoursWords(minutes) {
    const n = Math.max(0, Math.round(Number(minutes) || 0));
    const h = Math.floor(n / 60);
    const m = n % 60;
    if (!h) return `${m} m`;
    return m ? `${h} h ${m} m` : `${h} h`;
  }
  const hoursField = (minutes) => (minutes ? `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}` : '');
  // A hand line from the editor's fields: hours and a rate make the amount; else the amount typed. { line } or { error, field }.
  function handLine({ id, text, hours, rate, amount }) {
    const t = invLine(text, 200);
    if (!t) return { error: 'Say what the line is for.', field: 'text' };
    const h = minutesOfText(hours);
    if (h.error) return { error: h.error, field: 'hours' };
    const r = String(rate || '').trim() ? centsOfText(rate) : { cents: null };
    if (r.error) return { error: r.error, field: 'rate' };
    if (h.minutes && r.cents) {
      const cents = timeCents(h.minutes, r.cents);
      if (!isCents(cents)) return { error: 'That line comes to too much.', field: 'rate' };
      return { line: { id, text: t, minutes: h.minutes, rate: r.cents, amount: cents } };
    }
    if (h.minutes && !r.cents) return { error: 'Give a rate for the hours, or leave the hours empty and give the amount.', field: 'rate' };
    if (!h.minutes && r.cents) return { error: 'Give the hours for the rate, or leave the rate empty and give the amount.', field: 'hours' };
    const a = centsOfText(amount);
    if (a.error) return { error: a.error, field: 'amount' };
    return { line: { id, text: t, amount: a.cents } };
  }
