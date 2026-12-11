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
  // The kinds of detail the share sheet switches: one, the invoice itself, on. Every block of the page is of that kind; the details
  // and the notes are rows of their own, which the sheet's Leave out takes off like any other row. The lines (with the totals) and
  // the payments are required: a line the client was billed for, and what the invoice comes to, can't be left out of a copy (#1652).
  const SHARE_KINDS = [{ id: 'invoice', label: 'The invoice', note: 'Who it is from and to, the lines, the totals and the notes', icon: 'file-invoice-dollar', on: true }];
  // Text the shared page can carry (server/page-share.js): no control characters, one line where the field is one line, within the
  // field's limit. A "<" is a character like any other: the page draws every word as text.
  const shareLine = (s, n) => Array.from(String(s == null ? '' : s).replace(/[\x00-\x1f\x7f-\x9f]+/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, n).join('');
  const shareMany = (s, n) => Array.from(String(s == null ? '' : s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/g, '').replace(/\r\n?/g, '\n').trim()).slice(0, n).join('');
  // The stamp on a shared invoice: only a sent or a paid one is shared (mayShare).
  const SHARE_STAMPS = { paid: { text: 'Paid', tone: 'ok' }, sent: { text: 'Sent', tone: 'neutral' } };

  // The shared page's document, in the block model (host.share.page; plan-shared-pages-rich.md, "What invoices and itineraries need"):
  //   Details   one row: two columns, who it is from with the number and the days on the left, who it is billed to and a stamp
  //             for its state on the right;
  //   Lines     one row, required: the lines as a table (Description, Hours and Rate when any line is time, Amount; the money columns
  //             right aligned) with the subtotal, each tax and the total in its footer, the total last and so the heaviest;
  //   Payments  one row, required: each payment (its day, note and amount), then Paid and Left to pay;
  //   Notes     one row, when there are notes: a paragraph, its line breaks kept.
  // Every amount is one the invoice stores, formatted by `fmt.money`; nothing is worked out again.
  function shareDocument(inv, fmt) {
    const cur = inv.currency;
    const m = (c) => shareLine(fmt.money(c, cur), 2000);
    const K = 'invoice';
    const business = inv.business || {};
    const billedTo = { ...(inv.billedTo || {}), name: (inv.billedTo && inv.billedTo.name) || inv.clientName || '' };
    // A party as one field: its name in bold, then the rest of what is there, one to a line.
    const party = (label, p) => {
      const name = shareLine(p.name, 300);
      const rest = shareMany(partyLines(p, false).map((x) => x.text).join('\n'), 4000);
      if (!name && !rest) return null;
      const text = name ? [{ text: name, marks: ['bold'] }, ...(rest ? [{ text: `\n${rest}` }] : [])] : rest;
      return { type: 'field', kind: K, label, text };
    };
    const field = (label, raw) => { const text = shareLine(raw, 2000); return text ? { type: 'field', kind: K, label, text } : null; };
    const stamp = SHARE_STAMPS[inv.state];
    const details = {
      id: 'details', icon: 'file-invoice-dollar',
      blocks: [{ type: 'columns', kind: K, columns: [
        [party('From', business), field('Number', inv.number), field('Issued', inv.issued ? fmt.day(inv.issued) : ''), field('Due', inv.due ? fmt.day(inv.due) : ''), field('Currency', cur)].filter(Boolean),
        [stamp ? { type: 'stamp', kind: K, text: stamp.text, tone: stamp.tone } : null, party('Billed to', billedTo)].filter(Boolean),
      ] }],
    };
    // The lines and the totals: the labels of the footer sit beside the amounts, in the right-aligned column before them.
    const anyTime = (inv.lines || []).some((l) => l.minutes && l.rate);
    const head = anyTime ? ['Description', 'Hours', 'Rate', 'Amount'] : ['Description', 'Amount'];
    const sum = (label, cents) => (anyTime ? ['', '', shareLine(label, 200), m(cents)] : [shareLine(label, 200), m(cents)]);
    const t = inv.totals;
    const lines = {
      id: 'lines', icon: 'list',
      blocks: [{
        type: 'table', kind: K, head,
        rows: (inv.lines || []).map((l, i) => {
          const timed = Boolean(l.minutes && l.rate);
          const words = shareMany(l.text, 2000) || `Line ${i + 1}`;
          return anyTime ? [words, timed ? shareLine(fmt.hours(l.minutes), 200) : '', timed ? m(l.rate) : '', m(l.amount)] : [words, m(l.amount)];
        }),
        footer: [sum('Subtotal', t.subtotal), ...(inv.taxes || []).map((x) => sum(taxWords(x), taxAmount(x))), sum('Total', t.total)],
        align: anyTime ? ['left', 'right', 'right', 'right'] : ['left', 'right'],
        compact: true,
      }],
    };
    const pays = inv.payments || [];
    const payments = {
      id: 'payments', icon: 'money-bill',
      blocks: [{
        type: 'table', kind: K,
        ...(pays.length ? { head: ['Day', 'Note', 'Amount'] } : {}),
        rows: pays.map((p) => [shareLine(p.day ? fmt.day(p.day) : '', 200), shareMany(p.note, 2000), m(p.amount)]),
        footer: [['', 'Paid', m(paidCents(inv))], ['', 'Left to pay', m(leftCents(inv))]],
        align: ['left', 'right', 'right'],
        compact: true,
      }],
    };
    const notes = shareMany(inv.notes, 2000);
    return {
      title: shareLine(inv.number ? `Invoice ${inv.number}` : 'Invoice', 200),
      ...(inv.issued ? { when: shareLine(`Issued ${fmt.day(inv.issued)}`, 200) } : {}),
      sections: [
        { heading: 'Details', rows: [details] },
        { heading: 'Lines', required: true, rows: [lines] },
        { heading: 'Payments', required: true, rows: [payments] },
        ...(notes ? [{ heading: 'Notes', rows: [{ id: 'notes', icon: 'note-sticky', blocks: [{ type: 'paragraph', kind: K, text: notes }] }] }] : []),
      ],
    };
  }
