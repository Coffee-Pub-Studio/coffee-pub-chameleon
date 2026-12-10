  // Invoices' money arithmetic, in whole cents (plan-timesheets-invoicing.md, Invoices: Money). Pure functions, no page in them, so
  // the page and the module's tests use one copy. Every amount Invoices stores is a whole number of cents (a line's `amount` and
  // `rate`, a client's `rate`, a person's rate `amount`, an invoice's `totals`), and every sum, product and share is worked out on
  // whole numbers. A product that could pass 2^53 (minutes x rate, subtotal x percent) is worked out with BigInt, so nothing is
  // ever rounded by floating point. One rounding rule everywhere: half away from zero.
  // A number from elsewhere (a Budget cost's `amount` in a summary, kept rounded to cents) comes in through its two-decimal text,
  // never by multiplying a float. This is the second copy of Budget's toCents idea (budget-lib.js); issue #1626 moves both onto a
  // shared helper. Nothing here imports Budget.
  const MONEY_MAX_CENTS = 99999999999999; // below 1e12 in the currency, as Budget allows: at most 12 digits before the point
  const PERCENT_SCALE = 1000; // a percentage is kept as thousandths of a percent: 20 -> 20000, 7.25 -> 7250

  const asBig = (n) => (typeof n === 'bigint' ? n : BigInt(n));
  // a / b, both whole numbers (b > 0), rounded half away from zero. Answers a Number.
  function roundDiv(a, b) {
    const x = asBig(a);
    const y = asBig(b);
    if (y <= 0n) throw new RangeError('roundDiv: the divisor must be above zero');
    const neg = x < 0n;
    const ax = neg ? -x : x;
    let q = ax / y;
    if ((ax % y) * 2n >= y) q += 1n;
    return Number(neg ? -q : q);
  }
  const isCents = (n) => Number.isSafeInteger(n) && n > 0 && n <= MONEY_MAX_CENTS;

  // What a person typed in a money field, as whole cents: { cents } or { error }. "85.50", "85.5", "85", "1,234.50", "1 234,50",
  // "85,50" (a decimal comma: a comma followed by one or two digits at the end). At most two decimals; positive; at most 12 digits.
  const MONEY_HELP = 'Write it as 85.50.';
  function centsOfText(text) {
    let t = String(text == null ? '' : text).trim().replace(/[\s  ']/g, '');
    if (!t) return { error: 'Say how much.' };
    if (/^-/.test(t)) return { error: 'An amount can\'t be below zero.' };
    t = t.replace(/^[^\d.,]+|[^\d.,]+$/g, ''); // a currency sign before or after
    const lastDot = t.lastIndexOf('.');
    const lastComma = t.lastIndexOf(',');
    let whole = t;
    let frac = '';
    const sep = Math.max(lastDot, lastComma);
    if (sep >= 0) {
      const tail = t.slice(sep + 1);
      const decimal = (lastDot >= 0 && lastComma >= 0) || t[sep] === '.' ? true : /^\d{1,2}$/.test(tail);
      if (decimal) {
        whole = t.slice(0, sep);
        frac = tail;
        if (whole.includes(t[sep])) return { error: `That isn't an amount. ${MONEY_HELP}` }; // two decimal points
      }
    }
    whole = whole.replace(/[.,]/g, '');
    if (!/^\d*$/.test(whole) || !/^\d*$/.test(frac) || (!whole && !frac)) return { error: `That isn't an amount. ${MONEY_HELP}` };
    if (frac.length > 2) return { error: 'An amount has at most two decimals.' };
    const digits = whole.replace(/^0+(?=\d)/, '');
    if (digits.length > 12) return { error: 'That amount is too large.' };
    const cents = Number(digits || '0') * 100 + Number((frac + '00').slice(0, 2));
    if (cents <= 0) return { error: 'An amount is above zero.' };
    return { cents };
  }
  // A stored or summary amount in the currency (a number already rounded to cents, such as Budget's 120.5) as whole cents, read
  // from its two-decimal text; null for anything that is not a positive amount in range.
  function centsOfNumber(n) {
    if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0 || n >= 1e12) return null;
    const [w, f] = n.toFixed(2).split('.');
    const cents = Number(w) * 100 + Number(f);
    return isCents(cents) ? cents : null;
  }
  // Whole cents as the text put back in a field: 8550 -> "85.50".
  const textOfCents = (cents) => {
    if (!Number.isSafeInteger(cents)) return '';
    const d = String(Math.abs(cents)).padStart(3, '0');
    return `${cents < 0 ? '-' : ''}${d.slice(0, -2)}.${d.slice(-2)}`;
  };
  // Whole cents as the amount host.util.money formats (the only division by 100, and only for showing it).
  const unitsOfCents = (cents) => Number(textOfCents(cents) || 0);

  // A time line: round(minutes x rate in cents / 60), half away from zero.
  const timeCents = (minutes, rateCents) => roundDiv(asBig(minutes) * asBig(rateCents), 60);

  // A percentage a person typed, as thousandths of a percent: { milli } or { error }. 0 to 100, at most three decimals.
  function percentOfText(text) {
    const t = String(text == null ? '' : text).trim().replace(/%$/, '').trim().replace(',', '.');
    if (!t) return { error: 'Say the percentage, such as 20.' };
    if (/^-/.test(t)) return { error: 'A tax can\'t be below zero.' };
    const m = /^(\d{1,3})(?:\.(\d{1,3}))?$|^\.(\d{1,3})$/.exec(t);
    if (!m) return { error: 'That isn\'t a percentage. Write it as 20 or 7.25.' };
    const whole = m[1] || '0';
    const frac = m[2] || m[3] || '';
    const milli = Number(whole) * PERCENT_SCALE + Number((frac + '000').slice(0, 3));
    if (milli > 100 * PERCENT_SCALE) return { error: 'A tax is at most 100%.' };
    return { milli };
  }
  // A stored percent (a number such as 20 or 7.25) as thousandths, from its text; null when it is not 0 to 100.
  function milliOfPercent(p) {
    if (typeof p !== 'number' || !Number.isFinite(p) || p < 0 || p > 100) return null;
    const got = percentOfText(String(Number(p.toFixed(3))));
    return got.error ? null : got.milli;
  }
  // Thousandths of a percent as the number stored: 7250 -> 7.25.
  const percentOfMilli = (milli) => Number(`${Math.trunc(milli / PERCENT_SCALE)}.${String(milli % PERCENT_SCALE).padStart(3, '0')}`);
  // One tax on a subtotal: round(subtotal x percent / 100), worked out once per tax rate.
  const taxCents = (subtotal, milli) => roundDiv(asBig(subtotal) * asBig(milli), 100 * PERCENT_SCALE);

  // The totals of lines and taxes, all in whole cents: { subtotal, taxes: [{ label, percent, amount }], tax, total }. Each tax is
  // worked out on the subtotal and rounded on its own; the total is the subtotal plus the taxes.
  function totalsOf(lines, taxes) {
    let subtotal = 0;
    for (const l of Array.isArray(lines) ? lines : []) if (l && Number.isSafeInteger(l.amount)) subtotal += l.amount;
    const each = (Array.isArray(taxes) ? taxes : []).map((t) => {
      const milli = milliOfPercent(t && t.percent);
      return { label: String((t && t.label) || ''), percent: t && t.percent, amount: milli === null ? 0 : taxCents(subtotal, milli) };
    });
    const tax = each.reduce((n, t) => n + t.amount, 0);
    return { subtotal, taxes: each, tax, total: subtotal + tax };
  }
