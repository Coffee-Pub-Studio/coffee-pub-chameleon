// Loaded into a throwaway server (node --require) by tools/check-booking.mjs, never by the app. It moves the server's
// Date.now() by CHECK_CLOCK_SHIFT_MS milliseconds, so a check can stand a few days before a change to or from daylight
// saving time whatever today is (no zone changes between December and February). Nothing else is touched.
'use strict';

const shift = Number(process.env.CHECK_CLOCK_SHIFT_MS) || 0;
if (shift) {
  const real = Date.now;
  Date.now = () => real() + shift;
}
