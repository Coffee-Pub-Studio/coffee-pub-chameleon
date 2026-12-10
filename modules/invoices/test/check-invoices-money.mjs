#!/usr/bin/env node
/*
 * check-invoices-money.mjs -- Invoices' money arithmetic (src/invoices-lib-money.js): whole cents everywhere, one rounding rule
 * (half away from zero), a time line as round(minutes x rate / 60) (a rate of 85.50 for 50 minutes), each tax worked out once on the
 * subtotal and rounded (three taxes), the total the subtotal plus the taxes, amounts typed by people read without floats, and every
 * amount an integer. Exits 1 on failure.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const lib = new Function(`${read('../src/invoices-lib.js')}\n${read('../src/invoices-lib-money.js')}\nreturn { roundDiv, centsOfText, centsOfNumber, textOfCents, unitsOfCents, timeCents, percentOfText, milliOfPercent, percentOfMilli, taxCents, totalsOf, MONEY_MAX_CENTS };`)();

let n = 0;
const test = (name, fn) => { try { fn(); n += 1; } catch (e) { process.exitCode = 1; console.error(`FAIL ${name}\n${e.stack || e}`); } };
const int = (x, what) => assert.ok(Number.isSafeInteger(x), `${what} is a whole number of cents (${x})`);

test('rounding: half away from zero, on whole numbers only', () => {
  assert.equal(lib.roundDiv(5, 2), 3);
  assert.equal(lib.roundDiv(-5, 2), -3);
  assert.equal(lib.roundDiv(4, 3), 1);
  assert.equal(lib.roundDiv(7, 2), 4);
  assert.equal(lib.roundDiv(1, 3), 0);
  assert.equal(lib.roundDiv(2, 3), 1);
  // past 2^53: worked out exactly (a float would lose the last digits)
  assert.equal(lib.roundDiv(10n ** 18n + 1n, 10n), 10 ** 17);
  assert.throws(() => lib.roundDiv(1, 0), RangeError);
});
test('a time line: a rate of 85.50 for 50 minutes is 71.25', () => {
  const rate = lib.centsOfText('85.50').cents;
  assert.equal(rate, 8550);
  const line = lib.timeCents(50, rate);
  assert.equal(line, 7125); // 50 x 8550 / 60 = 7125 exactly
  int(line, 'the line');
  assert.equal(lib.timeCents(7, 8550), 998, '7 x 8550 / 60 = 997.5 rounds up, away from zero');
  assert.equal(lib.timeCents(1, 100), 2, '1.666... rounds to 2');
  assert.equal(lib.timeCents(1, 10), 0, '0.1666... rounds to 0');
  assert.equal(lib.timeCents(90, 12345), 18518, '1.5 h at 123.45 = 185.175 -> 185.18');
  int(lib.timeCents(1440, lib.MONEY_MAX_CENTS), 'a day at the largest rate (beyond 2^53 inside, exact)');
});
test('three taxes: each worked out once on the subtotal and rounded; the total is the subtotal plus the taxes', () => {
  const lines = [{ amount: 7125 }, { amount: 998 }, { amount: 12001 }];
  const taxes = [{ label: 'VAT', percent: 20 }, { label: 'City', percent: 7.25 }, { label: 'Levy', percent: 0.125 }];
  const t = lib.totalsOf(lines, taxes);
  assert.equal(t.subtotal, 20124);
  // 20124 x 20% = 4024.8 -> 4025; x 7.25% = 1458.99 -> 1459; x 0.125% = 25.155 -> 25
  assert.deepEqual(t.taxes.map((x) => x.amount), [4025, 1459, 25]);
  assert.equal(t.tax, 4025 + 1459 + 25);
  assert.equal(t.total, 20124 + 5509);
  for (const k of ['subtotal', 'tax', 'total']) int(t[k], k);
  for (const x of t.taxes) int(x.amount, x.label);
  assert.equal(lib.taxCents(5, 10000), 1, '0.5 of a cent rounds away from zero');
  assert.equal(lib.taxCents(4, 10000), 0);
  assert.deepEqual(lib.totalsOf([], []), { subtotal: 0, taxes: [], tax: 0, total: 0 });
});
test('amounts as people type them, in whole cents, never through a float', () => {
  const c = (t) => { const r = lib.centsOfText(t); assert.ok(!r.error, `${t}: ${r.error}`); int(r.cents, t); return r.cents; };
  assert.equal(c('85.50'), 8550);
  assert.equal(c('85.5'), 8550);
  assert.equal(c('85'), 8500);
  assert.equal(c('85,50'), 8550, 'a decimal comma');
  assert.equal(c('1,234.50'), 123450);
  assert.equal(c('1.234,50'), 123450);
  assert.equal(c('1 234,5'), 123450);
  assert.equal(c('$85.50'), 8550);
  assert.equal(c('0.1'), 10);
  assert.equal(c('0.29'), 29, '0.29 is 29 cents (0.29 x 100 is 28.999... as a float)');
  assert.equal(c('999999999999.99'), 99999999999999, 'twelve digits is the most');
  const refused = (t) => { const r = lib.centsOfText(t); assert.ok(r.error, `${t} refused`); return r.error; };
  assert.equal(refused(''), 'Say how much.');
  assert.equal(refused('-5'), 'An amount can\'t be below zero.');
  assert.equal(refused('0'), 'An amount is above zero.');
  assert.equal(refused('1.234'), 'An amount has at most two decimals.');
  assert.equal(refused('1000000000000'), 'That amount is too large.');
  assert.match(refused('abc'), /^That isn't an amount/);
  assert.match(refused('1..5'), /^That isn't an amount|at most two decimals/);
});
test('an amount from another module (a Budget cost, kept rounded to cents) comes in through its text', () => {
  assert.equal(lib.centsOfNumber(120.5), 12050);
  assert.equal(lib.centsOfNumber(0.29), 29);
  assert.equal(lib.centsOfNumber(19.99), 1999);
  assert.equal(lib.centsOfNumber(0), null);
  assert.equal(lib.centsOfNumber(-3), null);
  assert.equal(lib.centsOfNumber(1e12), null);
  assert.equal(lib.centsOfNumber('12'), null);
  assert.equal(lib.textOfCents(8550), '85.50');
  assert.equal(lib.textOfCents(5), '0.05');
  assert.equal(lib.unitsOfCents(8550), 85.5);
});
test('percentages: up to three decimals, 0 to 100, kept as thousandths', () => {
  assert.equal(lib.percentOfText('20').milli, 20000);
  assert.equal(lib.percentOfText('7.25').milli, 7250);
  assert.equal(lib.percentOfText('7,25 %').milli, 7250);
  assert.equal(lib.percentOfText('0.125').milli, 125);
  assert.equal(lib.percentOfText('0').milli, 0);
  assert.equal(lib.percentOfText('100').milli, 100000);
  assert.ok(lib.percentOfText('100.001').error);
  assert.ok(lib.percentOfText('-1').error);
  assert.ok(lib.percentOfText('1.2345').error);
  assert.ok(lib.percentOfText('x').error);
  assert.equal(lib.milliOfPercent(7.25), 7250);
  assert.equal(lib.percentOfMilli(7250), 7.25);
  assert.equal(lib.milliOfPercent(101), null);
});
test('no float arithmetic on amounts: the money library multiplies and divides money only as BigInt or whole numbers', () => {
  const src = read('../src/invoices-lib-money.js').replace(/\/\/.*$/gm, ''); // the code, not its comments
  assert.ok(!/\/\s*100\b/.test(src), 'no division by 100: unitsOfCents goes through the text');
  assert.ok(!/Math\.round\([^)]*\*\s*100/.test(src), 'no Math.round(x * 100), the float way of making cents');
});

if (!process.exitCode) console.log(`check-invoices-money: OK (${n} tests)`);
