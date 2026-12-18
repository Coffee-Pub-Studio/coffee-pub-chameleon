/* A title as Home says it (Thomas, 2026-12-18). One file for two readers: the server (server/today-rules.js, the next step's sentence;
   `require`d) and the page (public/today.js: every row, the week strip and the lists; a plain script, `window.LeadTitle`). Display
   only: an object's own title, its link and its ref are never changed. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LeadTitle = factory();
}(typeof self !== 'undefined' ? self : this, () => {
  'use strict';

  // A title as Home says it. A title that names its area and then starts with that same word again
  // ("Research: Research from any AI", an issue's area then its words) drops the first, so the sentence never says it twice
  // (Thomas, 2026-12-18). The match ignores case and stops at a whole word ("Research: Researchers met" is kept). Any other
  // title is said whole: a label that adds something ("Core: Profile photo won't save") stays.
  function leadTitle(title) {
    const t = String(title ?? '');
    const m = /^([^:\n]{1,60}):\s+([\s\S]+)$/.exec(t);
    if (!m) return t;
    const label = m[1].trim();
    const rest = m[2];
    if (!label || !rest.toLowerCase().startsWith(label.toLowerCase())) return t;
    return /^[\p{L}\p{N}]/u.test(rest.slice(label.length)) ? t : rest;
  }

  return { leadTitle };
}));
