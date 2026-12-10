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
  //                   number?, issued?, due?, billedTo?, business?, voided?, paid? }
  //     state     "draft" | "sent" | "paid" | "void". Only a draft is made; Send makes it "sent"; payments that reach the total make
  //               it "paid" (and removing one makes it "sent" again); Void makes a sent or paid one "void"
  //     title     what other modules show: the number once it has one, else "Draft for <client>"
  //     client    the client's id; clientName its name when last saved (a client removed later still reads)
  //     currency  one three-letter code for the whole invoice
  //     from, to  the dates whose billable work the draft offers (YYYY-MM-DD)
  //     lines     [{ id, text, minutes?, rate?, amount, ref? }]: `amount` and `rate` cents; `ref` the time entry or cost billed
  //     taxes     [{ label, percent, amount? }]: `percent` a number 0 to 100, up to three decimals; `amount` the tax in cents, kept
  //               from the day it was sent
  //     totals    { subtotal, tax, total } in cents: a draft's worked out by totalsOf on every save; a sent one's kept as sent
  //     payments  [{ id, day, amount, note }]: `amount` cents; only on a sent, paid or void invoice
  //     number    "INV-2026-0014", taken at Send from the environment's counter:invoice and never reused
  //     issued    the day it was sent; due: issued plus the days to pay (YYYY-MM-DD)
  //     billedTo  the client's details as of Send: { name, contact?, email?, address?, taxId? }
  //     business  the business's details as of Send: { name?, address?, taxId? }
  //     voided    the day it was made void
  //     paid      true while state is "paid" (what the summary's `done` reads)
  //   A sent invoice is frozen: after Send only its payments, its notes and its state (sent, paid, void) change (frozenProblem).
  //   The summary maps title, when (issued) and done (paid), and never an amount: an invoice is money coming in, not a cost, so
  //   Budget's has=amount never pulls it in.
  //
  // Environment scope also holds counter:invoice { next }: the running number the next Send takes (takeNumber).
  const CLIENT_PREFIX = 'client:';
  const RATE_PREFIX = 'rate:';
  const INVOICE_PREFIX = 'invoice:';
  const COUNTER_KEY = 'counter:invoice';
  const INVOICE_STATES = ['draft', 'sent', 'paid', 'void'];
  const MAX_PAYMENTS = 100;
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
  // A tax; `kept` (a sent invoice) keeps the amount it was sent with.
  function cleanTax(v, kept) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    const label = invLine(v.label, 40);
    const milli = milliOfPercent(v.percent);
    if (!label || milli === null) return null;
    return { label, percent: percentOfMilli(milli), ...(kept && Number.isSafeInteger(v.amount) && v.amount >= 0 ? { amount: v.amount } : {}) };
  }
  // A payment: { id, day, amount (cents), note }; null when it is not one.
  function cleanPayment(v) {
    if (!v || typeof v !== 'object' || Array.isArray(v) || typeof v.id !== 'string' || !v.id || !isInvDay(v.day) || !isCents(v.amount)) return null;
    return { id: v.id.slice(0, 64), day: v.day, amount: v.amount, note: invLine(v.note, 200) };
  }
  // The client's or the business's details as frozen at Send: text only, empty fields left out.
  function cleanParty(v, fields) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    const out = {};
    for (const [f, n] of Object.entries(fields)) { const t = f === 'address' ? invText(v[f], 500) : invLine(v[f], n); if (t) out[f] = t; }
    return Object.keys(out).length ? out : null;
  }
  const BILLED_TO_FIELDS = { name: 120, contact: 120, email: 200, address: 500, taxId: 60 };
  const BUSINESS_FIELDS = { name: 120, address: 500, taxId: 60 };
  // A sent invoice's stored totals, kept as they are when they are whole cents that add up; null otherwise.
  function keptTotals(t) {
    if (!t || typeof t !== 'object') return null;
    const ok = (n) => Number.isSafeInteger(n) && n >= 0;
    return ok(t.subtotal) && ok(t.tax) && ok(t.total) && t.subtotal + t.tax === t.total ? { subtotal: t.subtotal, tax: t.tax, total: t.total } : null;
  }
  // What an invoice holds, cleaned, whichever way it came (read from storage or about to be stored). A draft's totals are always
  // worked out again from its lines and taxes; a sent, paid or void invoice keeps the totals and tax amounts it was sent with, so
  // nothing about the arithmetic can change a bill a client already has.
  function invoiceParts(v) {
    const sent = v.state !== 'draft';
    const lines = (Array.isArray(v.lines) ? v.lines : []).map(cleanLine).filter(Boolean).slice(0, MAX_LINES);
    const taxes = (Array.isArray(v.taxes) ? v.taxes : []).map((t) => cleanTax(t, sent)).filter(Boolean).slice(0, MAX_TAXES);
    const t = totalsOf(lines, taxes);
    const totals = (sent && keptTotals(v.totals)) || { subtotal: t.subtotal, tax: t.tax, total: t.total };
    const payments = sent ? (Array.isArray(v.payments) ? v.payments : []).map(cleanPayment).filter(Boolean).slice(0, MAX_PAYMENTS) : [];
    const billedTo = sent ? cleanParty(v.billedTo, BILLED_TO_FIELDS) : null;
    const business = sent ? cleanParty(v.business, BUSINESS_FIELDS) : null;
    return {
      state: v.state,
      client: typeof v.client === 'string' ? v.client.slice(0, 128) : '',
      clientName: invLine(v.clientName, 120),
      currency: v.currency,
      lines,
      taxes,
      totals,
      payments,
      notes: invText(v.notes, 2000),
      ...(typeof v.number === 'string' && v.number ? { number: invLine(v.number, 40) } : {}),
      ...(isInvDay(v.issued) ? { issued: v.issued } : {}),
      ...(isInvDay(v.due) ? { due: v.due } : {}),
      ...(billedTo ? { billedTo } : {}),
      ...(business ? { business } : {}),
      ...(v.state === 'void' && isInvDay(v.voided) ? { voided: v.voided } : {}),
      ...(v.state === 'paid' ? { paid: true } : {}),
    };
  }
  function cleanInvoice(id, v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    if (!INVOICE_STATES.includes(v.state) || !isCurrency(v.currency)) return null;
    const p = invoiceParts(v);
    return { id: String(id), ...p, from: isInvDay(v.from) ? v.from : '', to: isInvDay(v.to) ? v.to : '' };
  }
  // What other modules show for an invoice: its number, else "Draft for <client>".
  const invoiceTitle = (inv) => (inv.number ? inv.number : `Draft for ${inv.clientName || 'a client'}`);
  // What is stored for an invoice: a draft's totals worked out again from its lines and taxes, so they always agree.
  function invoiceValue(inv) {
    const p = invoiceParts({ ...inv, state: INVOICE_STATES.includes(inv.state) ? inv.state : 'draft' });
    const { state, client, clientName, currency, ...rest } = p;
    return {
      state,
      title: invLine(invoiceTitle(inv), 120),
      client,
      clientName,
      currency,
      ...(isInvDay(inv.from) ? { from: inv.from } : {}),
      ...(isInvDay(inv.to) ? { to: inv.to } : {}),
      ...rest,
    };
  }

  // --- sending: numbers, freezing, payments, void --------------------------------------------------------------------------
  // The running number the counter holds next (1 when there is none yet).
  const counterNext = (v) => (v && Number.isSafeInteger(v.next) && v.next >= 1 ? v.next : 1);
  // An invoice number: the prefix (the settings', else INV-), the year of the issue day, the running number padded to 4 digits.
  // The running number never restarts with the year: INV-2026-0014 is followed by INV-2027-0015.
  function invoiceNumber(prefix, issued, n) {
    const p = invLine(prefix, 12) || 'INV-';
    return `${p}${String(issued).slice(0, 4)}-${String(n).padStart(4, '0')}`;
  }
  // Take the next running number from the counter, so two sends at once never get the same one. `read()` answers { value,
  // version } or null (none yet); `write(value, version)` stores it only if the counter is still at that version (0: still
  // absent) and otherwise rejects with { status: 409, current? }. A refused write reads the counter again and tries again, at
  // most `tries` times. Answers the number taken; rejects when every try was refused, or on any other refusal.
  async function takeNumber({ read, write, tries = 5 }) {
    let seen = await read();
    for (let i = 0; i < tries; i += 1) {
      const n = counterNext(seen && seen.value);
      try {
        await write({ next: n + 1 }, (seen && seen.version) || 0);
        return n;
      } catch (err) {
        if (!err || err.status !== 409) throw err;
        seen = err.current !== undefined ? err.current : await read();
      }
    }
    throw new Error('Other invoices were being sent at the same moment, so this one did not get a number. Send it again.');
  }
  // A day plus some days, as YYYY-MM-DD.
  function addDays(day, days) {
    const d = new Date(`${day}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + (Number.isSafeInteger(days) ? days : 0));
    return d.toISOString().slice(0, 10);
  }
  // Whole days from `a` to `b` (both YYYY-MM-DD): positive when b is later.
  const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
  // The days to pay from the settings: a whole number 0 to 365, else 30.
  const daysToPayOf = (v) => (Number.isSafeInteger(v) && v >= 0 && v <= 365 ? v : 30);
  // Why a draft can't be sent, as a sentence; null when it can. `totals` as it stands now.
  function sendProblem(inv, lines, totals) {
    if (!inv || inv.state !== 'draft') return 'Only a draft can be sent.';
    if (!lines || !lines.length) return 'Add at least one line before sending.';
    if (!totals || !Number.isSafeInteger(totals.total) || totals.total <= 0) return 'An invoice is sent only with a total above zero.';
    return null;
  }
  // A draft made into a sent invoice: everything it bills frozen into it. `lines` are the draft's lines as they stand now (worked
  // out from their sources a last time), `client` the client as stored now (null when removed: its name as last saved is kept),
  // `settings` the module's settings (the business's details, the prefix, the days to pay), `number` the running number taken,
  // `issued` the sender's own today. Refuses (throws) what sendProblem refuses.
  function issueInvoice(inv, { lines, client, settings, number, issued }) {
    const s = settings || {};
    const cleanLines = (lines || []).map(cleanLine).filter(Boolean).slice(0, MAX_LINES);
    const taxes = (inv.taxes || []).map((t) => cleanTax(t, false)).filter(Boolean);
    const t = totalsOf(cleanLines, taxes);
    const problem = sendProblem(inv, cleanLines, t);
    if (problem) throw new Error(problem);
    if (!isInvDay(issued) || !Number.isSafeInteger(number) || number < 1) throw new Error('That invoice can\'t be numbered.');
    const c = client || {};
    const billedTo = cleanParty({ name: c.name || inv.clientName, contact: c.contact, email: c.email, address: c.address, taxId: c.taxId }, BILLED_TO_FIELDS);
    const business = cleanParty({ name: s.businessName, address: s.businessAddress, taxId: s.businessTaxId }, BUSINESS_FIELDS);
    const no = invoiceNumber(s.numberPrefix, issued, number);
    return {
      ...inv,
      state: 'sent',
      number: no,
      title: no,
      clientName: (billedTo && billedTo.name) || inv.clientName,
      issued,
      due: addDays(issued, daysToPayOf(s.daysToPay)),
      lines: cleanLines,
      taxes: taxes.map((x, i) => ({ ...x, amount: t.taxes[i].amount })),
      totals: { subtotal: t.subtotal, tax: t.tax, total: t.total },
      payments: [],
      ...(billedTo ? { billedTo } : {}),
      ...(business ? { business } : {}),
    };
  }
  // What has been paid on an invoice, in cents; and what is left.
  const paidCents = (inv) => (inv.payments || []).reduce((n, p) => n + (isCents(p.amount) ? p.amount : 0), 0);
  const leftCents = (inv) => Math.max(0, inv.totals.total - paidCents(inv));
  // "sent" or "paid" for a sent invoice with these payments.
  const paidState = (total, payments) => (payments.reduce((n, p) => n + p.amount, 0) >= total ? 'paid' : 'sent');
  // A payment recorded on a sent invoice: { invoice } or { error, field? }. The amount is whole cents above zero and no more than
  // is left to pay; the invoice reads Paid when the payments reach the total.
  function addPayment(inv, { id, day, amount, note }) {
    if (!inv || (inv.state !== 'sent' && inv.state !== 'paid')) return { error: 'Payments are recorded on a sent invoice.' };
    if (!isInvDay(day)) return { error: 'Give the day it was paid, such as 2026-10-14.', field: 'day' };
    if (!isCents(amount)) return { error: 'An amount is above zero.', field: 'amount' };
    if ((inv.payments || []).length >= MAX_PAYMENTS) return { error: `An invoice holds at most ${MAX_PAYMENTS} payments.` };
    if (amount > leftCents(inv)) return { error: 'That is more than is left to pay.', field: 'amount' };
    const payments = [...(inv.payments || []), { id: String(id).slice(0, 64), day, amount, note: invLine(note, 200) }];
    return { invoice: { ...inv, payments, state: paidState(inv.totals.total, payments) } };
  }
  // A payment taken off: the invoice reads Sent again when the rest no longer reach the total.
  function removePayment(inv, id) {
    if (!inv || (inv.state !== 'sent' && inv.state !== 'paid')) return { error: 'Payments are changed on a sent invoice only.' };
    const payments = (inv.payments || []).filter((p) => p.id !== id);
    return { invoice: { ...inv, payments, state: paidState(inv.totals.total, payments) } };
  }
  // A sent or paid invoice made void: it keeps its number, its lines and its payments as a record; what it billed is free again.
  function voidInvoice(inv, day) {
    if (!inv || (inv.state !== 'sent' && inv.state !== 'paid')) return { error: 'Only a sent invoice can be made void.' };
    return { invoice: { ...inv, state: 'void', voided: isInvDay(day) ? day : '' } };
  }
  // The write path's rule for an invoice that is no longer a draft: only its payments, its notes and its state may change, the
  // state only from sent or paid (to sent, paid or void), and never back to a draft. A sentence when `after` breaks it; null when
  // it keeps it (or `before` is a draft). Both cleaned as stored (cleanInvoice).
  const FROZEN_FIELDS = ['client', 'clientName', 'currency', 'from', 'to', 'lines', 'taxes', 'totals', 'number', 'issued', 'due', 'billedTo', 'business'];
  function frozenProblem(before, after) {
    if (!before || before.state === 'draft') return null;
    if (!after) return 'A sent invoice is never deleted. Void it instead.';
    if (before.state === 'void') {
      if (after.state !== 'void') return 'A void invoice stays void.';
    } else if (!['sent', 'paid', 'void'].includes(after.state)) return 'A sent invoice can\'t go back to a draft.';
    for (const f of FROZEN_FIELDS) if (JSON.stringify(before[f] === undefined ? null : before[f]) !== JSON.stringify(after[f] === undefined ? null : after[f])) return 'A sent invoice can\'t be changed, only paid, noted or made void.';
    if (before.state === 'void' && JSON.stringify(before.payments) !== JSON.stringify(after.payments)) return 'A void invoice can\'t be changed.';
    if (paidCents(after) > after.totals.total) return 'That is more than is left to pay.';
    if (after.state !== 'void' && after.state !== paidState(after.totals.total, after.payments)) return 'An invoice reads Paid only when its payments reach the total.';
    return null;
  }
  // How an invoice stands, for its chip and its due words: { state, tone, due: '' | 'Due Dec 7' | '3 days late', late }.
  // `dayWords` formats a day for a person. Late: the due day has passed and it is not paid (nor void).
  const STATE_TONES = { draft: 'neutral', sent: 'info', paid: 'ok', void: 'danger' };
  function standing(inv, today, dayWords) {
    const out = { tone: STATE_TONES[inv.state] || 'neutral', due: '', late: 0 };
    if (inv.state !== 'sent' || !isInvDay(inv.due)) return out;
    const late = isInvDay(today) ? daysBetween(inv.due, today) : 0;
    if (late > 0) return { ...out, late, due: `${late} ${late === 1 ? 'day' : 'days'} late` };
    return { ...out, due: `Due ${dayWords ? dayWords(inv.due) : inv.due}` };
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

  // An invoice as it stands now: { lines, stale, totals } with totals.taxes per tax. A draft is worked out again from its sources
  // (`summaries`, priced by `o`; `canPrice` false, for someone who can't read the rates, shows its stored lines). A sent, paid or
  // void invoice never is: its lines, tax amounts and totals are the ones it was sent with, whatever rates, clients or sources say
  // now (risk 2).
  function invoiceNow(inv, summaries, o, canPrice = true) {
    if (inv.state !== 'draft') return { lines: inv.lines, stale: new Map(), totals: { ...inv.totals, taxes: inv.taxes.map((t) => ({ label: t.label, percent: t.percent, amount: Number.isSafeInteger(t.amount) ? t.amount : 0 })) } };
    if (!canPrice) return { lines: inv.lines, stale: new Map(), totals: totalsOf(inv.lines, inv.taxes) };
    const r = refreshLines(inv.lines, summaries, o);
    return { lines: r.lines, stale: r.stale, totals: totalsOf(r.lines, inv.taxes) };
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
