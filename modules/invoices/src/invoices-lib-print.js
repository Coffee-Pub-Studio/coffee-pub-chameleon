  // Invoices' printed page and shared page (plan-timesheets-invoicing.md, Invoices: Print and Share; step 6). Pure: no page, no host,
  // no network, so the page and the module's tests use one copy. Both read only what an invoice holds (risk 2): its number, days,
  // billedTo, business, currency, lines, taxes (with the amount each was sent with), totals, payments and notes. Never the clients,
  // the rates or the settings: a sent invoice prints and shares as it was sent, whatever changed since. Nothing here works money out
  // again: every amount is one the invoice stores, and what is paid and left come from paidCents and leftCents (invoices-lib.js).
  //
  // `fmt` is the page's formatting, the only other thing either takes: { money(cents, currency), day(ymd), hours(minutes) }.
  //
  // A draft is printed from the page's draftForPrint (below), which puts its lines and totals as they stand now, and the client's and
  // the business's details as they would be sent, into the same shape; it prints with "Draft" across it.

  const PRINT_STAMPS = { draft: 'Draft', void: 'Void' };
  const escHtml = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  // The lines of a party (the business or the client) as entered: the name first, then the rest that is there.
  function partyLines(p, withName) {
    const x = p && typeof p === 'object' ? p : {};
    return [
      withName && x.name ? { cls: 'ip-name', text: x.name } : null,
      x.contact ? { cls: '', text: x.contact } : null,
      x.address ? { cls: 'ip-addr', text: x.address } : null,
      x.email ? { cls: '', text: x.email } : null,
      x.taxId ? { cls: '', text: `Tax number ${x.taxId}` } : null,
    ].filter(Boolean);
  }
  // A tax's words: "VAT (20%)".
  const taxWords = (t) => `${t.label} (${t.percent}%)`;
  // The tax amounts as the invoice keeps them (a sent one's `amount`; 0 where there is none).
  const taxAmount = (t) => (Number.isSafeInteger(t.amount) && t.amount >= 0 ? t.amount : 0);

  // The printed page, as HTML: every word the person entered escaped. The logo is not in it (it is the settings', not the
  // invoice's): the page fills the empty <img class="ip-logo"> when there is one.
  function printHtml(inv, fmt) {
    const cur = inv.currency;
    const m = (c) => escHtml(fmt.money(c, cur));
    const p = (cls, text) => `<p${cls ? ` class="${cls}"` : ''}>${escHtml(text)}</p>`;
    const business = inv.business || {};
    const billedTo = { ...(inv.billedTo || {}), name: (inv.billedTo && inv.billedTo.name) || inv.clientName || '' };
    const stamp = PRINT_STAMPS[inv.state] || '';
    const fact = (label, value) => (value ? `<div class="ip-fact"><dt>${escHtml(label)}</dt><dd>${escHtml(value)}</dd></div>` : '');
    const anyTime = (inv.lines || []).some((l) => l.minutes && l.rate);
    const lineRows = (inv.lines || []).map((l) => {
      const timed = Boolean(l.minutes && l.rate);
      return `<tr><td class="ip-text">${escHtml(l.text)}</td>${anyTime ? `<td class="ip-num">${timed ? escHtml(fmt.hours(l.minutes)) : ''}</td><td class="ip-num">${timed ? m(l.rate) : ''}</td>` : ''}<td class="ip-num">${m(l.amount)}</td></tr>`;
    }).join('');
    const sum = (label, cents, cls = '') => `<div class="ip-sum${cls ? ` ${cls}` : ''}"><dt>${escHtml(label)}</dt><dd>${m(cents)}</dd></div>`;
    const t = inv.totals || { subtotal: 0, tax: 0, total: 0 };
    const paid = paidCents(inv);
    const sums = [
      sum('Subtotal', t.subtotal),
      ...(inv.taxes || []).map((x) => sum(taxWords(x), taxAmount(x))),
      sum('Total', t.total, 'ip-total'),
      inv.state !== 'draft' && (paid > 0 || inv.state !== 'void') ? sum('Paid', paid) : '',
      inv.state === 'sent' || inv.state === 'paid' ? sum('Left to pay', leftCents(inv), 'ip-total') : '',
    ].join('');
    const from = partyLines(business, true);
    const to = partyLines(billedTo, true);
    return [
      `<article class="ip-sheet${stamp ? ` is-${inv.state}` : ''}">`,
      stamp ? `<p class="ip-stamp" aria-hidden="true">${escHtml(stamp)}</p>` : '',
      '<div class="ip-head">',
      `<div class="ip-from"><img class="ip-logo" alt="" hidden>${from.map((x) => p(x.cls, x.text)).join('')}</div>`,
      `<div class="ip-what"><h1 class="ip-title">${escHtml(stamp ? `Invoice (${stamp.toLowerCase()})` : 'Invoice')}</h1><dl class="ip-facts">`,
      fact('Number', inv.number || ''),
      fact('Issued', inv.issued ? fmt.day(inv.issued) : ''),
      fact('Due', inv.due ? fmt.day(inv.due) : ''),
      fact('Made void', inv.state === 'void' && inv.voided ? fmt.day(inv.voided) : ''),
      fact('Currency', cur),
      '</dl></div>',
      '</div>',
      to.length ? `<section class="ip-to"><h2 class="ip-label">Billed to</h2>${to.map((x) => p(x.cls, x.text)).join('')}</section>` : '',
      '<table class="ip-lines"><thead><tr><th class="ip-text" scope="col">Description</th>',
      anyTime ? '<th class="ip-num" scope="col">Hours</th><th class="ip-num" scope="col">Rate</th>' : '',
      `<th class="ip-num" scope="col">Amount</th></tr></thead><tbody>${lineRows}</tbody></table>`,
      `<dl class="ip-sums">${sums}</dl>`,
      inv.notes ? `<section class="ip-notes"><h2 class="ip-label">Notes</h2>${p('ip-addr', inv.notes)}</section>` : '',
      '</article>',
    ].join('');
  }

  // A draft as it would print: its lines and totals as they stand now (invoiceNow's), the tax amounts from those totals, and the
  // client's and the business's details as Send would freeze them. Only the page calls this, for a draft; a sent invoice prints as
  // it is.
  function draftForPrint(inv, now, client, settings) {
    const s = settings || {};
    const c = client || {};
    const billedTo = cleanParty({ name: c.name || inv.clientName, contact: c.contact, email: c.email, address: c.address, taxId: c.taxId }, BILLED_TO_FIELDS);
    const business = cleanParty({ name: s.businessName, address: s.businessAddress, taxId: s.businessTaxId }, BUSINESS_FIELDS);
    return {
      ...inv,
      lines: now.lines,
      taxes: inv.taxes.map((x, i) => ({ ...x, amount: now.totals.taxes[i] ? now.totals.taxes[i].amount : 0 })),
      totals: { subtotal: now.totals.subtotal, tax: now.totals.tax, total: now.totals.total },
      payments: [],
      ...(billedTo ? { billedTo } : {}),
      ...(business ? { business } : {}),
    };
  }

  // --- Share ---------------------------------------------------------------------------------------------------------------------
  // Offered for a sent or a paid invoice only: a draft can still change, and a void one is not a bill to send (the planner's lean).
  const mayShare = (inv) => Boolean(inv) && (inv.state === 'sent' || inv.state === 'paid');
  // The kinds of detail the share sheet switches: one, the invoice itself, on. Every line of the page is of that kind; the notes are a
  // row of their own, which the sheet's Leave out takes off like any other row.
  const SHARE_KINDS = [{ id: 'invoice', label: 'The invoice', note: 'Who it is from and to, the lines, the totals and the notes', icon: 'file-invoice-dollar', on: true }];
  // Text the shared page can carry: the server refuses anything that reads as an HTML tag (server/page-share.js), so a "<" before a
  // letter, "/", "!" or "?" becomes "‹"; one line where the field is one line; within the field's limit.
  const shareLine = (s, n) => String(s == null ? '' : s).replace(/[\x00-\x1f\x7f-\x9f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/<(?=\s*[A-Za-z/!?])/g, '‹').slice(0, n);
  const shareMany = (s, n) => String(s == null ? '' : s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/g, '').replace(/\r\n?/g, '\n').trim().replace(/<(?=\s*[A-Za-z/!?])/g, '‹').slice(0, n);

  // The shared page's document (host.share.page's shape): one section for the details (from, billed to, the number, the days and the
  // currency), one row per line, and a last section for the totals (subtotal, each tax, total, paid, left). Plain text only, no
  // pictures. `leftOut` the rows the person left out in the sheet (the totals stay the whole invoice's, and the page says so).
  function shareDocument(inv, fmt, leftOut) {
    const cur = inv.currency;
    const m = (c) => shareLine(fmt.money(c, cur), 2000);
    const line = (label, text) => ({ kind: 'invoice', ...(label ? { label: shareLine(label, 80) } : {}), text: shareMany(text, 2000) });
    const partyText = (p) => partyLines(p, false).map((x) => x.text);
    const business = inv.business || {};
    const billedTo = { ...(inv.billedTo || {}), name: (inv.billedTo && inv.billedTo.name) || inv.clientName || '' };
    const details = [
      { id: 'invoice', icon: 'file-invoice-dollar', title: shareLine(inv.number || 'Invoice', 300), lines: [
        inv.issued ? line('Issued', fmt.day(inv.issued)) : null,
        inv.due ? line('Due', fmt.day(inv.due)) : null,
        line('Currency', cur),
      ].filter(Boolean) },
      business.name || partyText(business).length ? { id: 'from', icon: 'briefcase', title: shareLine(business.name ? `From ${business.name}` : 'From', 300), lines: partyText(business).map((t) => line('', t)) } : null,
      billedTo.name ? { id: 'billed-to', icon: 'user', title: shareLine(`Billed to ${billedTo.name}`, 300), lines: partyText(billedTo).map((t) => line('', t)) } : null,
    ].filter(Boolean);
    const rows = (inv.lines || []).map((l, i) => ({
      id: `line-${i + 1}`,
      title: shareLine(l.text || `Line ${i + 1}`, 300),
      lines: [
        l.minutes && l.rate ? line('Hours', fmt.hours(l.minutes)) : null,
        l.minutes && l.rate ? line('Rate', `${fmt.money(l.rate, cur)} an hour`) : null,
        line('Amount', fmt.money(l.amount, cur)),
      ].filter(Boolean),
    }));
    const t = inv.totals;
    const paid = paidCents(inv);
    const total = (id, title, cents) => ({ id, title: shareLine(title, 300), lines: [line('', m(cents))] });
    const totals = [
      total('subtotal', 'Subtotal', t.subtotal),
      ...(inv.taxes || []).map((x, i) => total(`tax-${i + 1}`, taxWords(x), taxAmount(x))),
      total('total', 'Total', t.total),
      total('paid', 'Paid', paid),
      total('left', 'Left to pay', leftCents(inv)),
      ...(inv.notes ? [{ id: 'notes', title: 'Notes', lines: [line('', inv.notes)] }] : []),
    ];
    const someOut = (leftOut || []).some((id) => /^line-/.test(id));
    return {
      title: shareLine(inv.number ? `Invoice ${inv.number}` : 'Invoice', 200),
      ...(inv.issued ? { when: shareLine(`Issued ${fmt.day(inv.issued)}`, 200) } : {}),
      sections: [
        { heading: 'Details', rows: details },
        { heading: 'Lines', rows },
        { heading: 'Totals', ...(someOut ? { note: 'Some lines are left out of this copy. The totals are the whole invoice\'s.' } : {}), rows: totals },
      ],
    };
  }
