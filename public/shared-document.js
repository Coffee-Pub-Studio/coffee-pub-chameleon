// A shared page's document drawn as a read-only page (documentation/plans/plan-share-link.md, "Pages half"). One drawing piece for the three places
// that show it: the public page of a link (public/shared.js), the preview in the share sheet (public/share-sheet.js) and print. It takes the document
// the server keeps ({ title, when?, sections: [{ heading, note?, rows: [{ id, time?, icon?, title, lines: [{ kind, label?, text }] }] }] }) and draws
// every word with textContent, never as HTML; an icon is only ever the name of a Font Awesome icon in a class. Styles: /shared-document.css.
//
//   drawDocument(document, { level, row })   -> the <article class="sd-doc">; `level` the title's heading level (1 by default, sections one below, rows two below);
//                                              `row(li, row)` is called for each row as it is drawn (the preview adds its Leave out button there)
//   keep(document, included, leftOut)        -> the document as the server keeps it: lines whose kind is off and rows left out dropped
import { h, fa } from '/file-viewer-views.js';

const ICON_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;

// The server's rule (server/page-share.js, cleanDocument), so the preview shows exactly what leaves.
export function keep(document, included, leftOut) {
  const on = new Set(included);
  const out = new Set(leftOut);
  return {
    ...document,
    sections: (document.sections || []).map((s) => ({
      ...s,
      rows: (s.rows || []).filter((r) => !out.has(r.id)).map((r) => ({ ...r, lines: (r.lines || []).filter((l) => on.has(l.kind)) })),
    })),
  };
}

function drawRow(r, hook, level) {
  const li = h('li', 'sd-row');
  const mark = h('span', 'sd-mark');
  const dot = h('span', 'sd-dot');
  if (typeof r.icon === 'string' && ICON_RE.test(r.icon)) dot.append(fa(r.icon));
  else dot.classList.add('is-plain');
  mark.append(dot);
  li.append(h('span', 'sd-time', r.time || ''), mark);
  const body = h('div', 'sd-body');
  body.append(h(`h${level}`, 'sd-title', r.title));
  for (const l of r.lines || []) {
    const line = h('p', 'sd-line');
    line.dataset.kind = l.kind;
    if (l.label) line.append(h('span', 'sd-label', l.label));
    line.append(h('span', 'sd-text', l.text));
    body.append(line);
  }
  li.append(body);
  if (!r.time) li.classList.add('no-time');
  if (hook) hook(li, r, body);
  return li;
}

export function drawDocument(document, { level = 1, row = null } = {}) {
  const art = h('article', 'sd-doc');
  const head = h('header', 'sd-head');
  head.append(h(`h${level}`, 'sd-doc-title', document.title));
  if (document.when) {
    const when = h('p', 'sd-when');
    when.append(fa('calendar-days'), h('span', '', document.when));
    head.append(when);
  }
  art.append(head);
  for (const s of document.sections || []) {
    const sec = h('section', 'sd-section');
    sec.append(h(`h${level + 1}`, 'sd-heading', s.heading));
    if (s.note) sec.append(h('p', 'sd-note', s.note));
    if ((s.rows || []).length) {
      const ol = h('ol', 'sd-rows');
      for (const r of s.rows) ol.append(drawRow(r, row, level + 2));
      sec.append(ol);
    } else {
      sec.append(h('p', 'sd-none', 'Nothing here.'));
    }
    art.append(sec);
  }
  if (!(document.sections || []).length) art.append(h('p', 'sd-none', 'Nothing here.'));
  return art;
}
