// The reference the server gives with a last-resort 500 ({ error: 'server error', ref: 'XXXXXX' }), so a person can quote it and the
// owner or host can find the line in the Log (plan-server-log.md, section 7). One place turns it into words: pages ask here.
// A ref is 6 characters of 23456789ABCDEFGHJKLMNPQRSTUVWXYZ; anything else is ignored, and an answer without one shows nothing.
export const REF_PATTERN = /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/;

export function validRef(ref) {
  return typeof ref === 'string' && REF_PATTERN.test(ref) ? ref : '';
}

// The text with " Reference: XXXXXX" at its end, once. The text unchanged when there is no valid ref or it is already there.
export function withRef(text, ref) {
  const r = validRef(ref);
  const t = String(text ?? '');
  if (!r || t.endsWith(` Reference: ${r}`)) return t;
  return `${t} Reference: ${r}`;
}
