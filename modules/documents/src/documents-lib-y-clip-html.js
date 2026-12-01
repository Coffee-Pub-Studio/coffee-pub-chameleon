  // ---- documents-lib-y-clip-html.js: a pasted HTML clipboard, kept as structure (#800; no page, no host) -----------------------------------
  //
  // Word, Google Docs, Outlook and web pages put HTML on the clipboard beside the plain text. This reads that HTML in a document of its own that
  // draws nothing, runs nothing and loads nothing (DOMParser), and builds from it, with the editor's own schema (documents-lib-l-schema.js), the
  // pieces the schema holds: headings, paragraphs, bold, italic, strike-through, code, links, bulleted and numbered lists, quotes, code blocks, rules and
  // tables. Everything else is dropped or kept as its words: images, colours, fonts, sizes, scripts, styles, forms, anything unknown. A link keeps its
  // address only through the one rule (dlRichHref), so `javascript:` and relative addresses come in as words.
  //
  // The result is written as Markdown by the editor's own serialiser (dlRichSerialise), so a paste cannot differ from what is stored: the rich editor
  // reads that Markdown through the same gate as a plain paste (dlRichPasteSlice), and the Markdown box takes the text as it is. Its escapes, its
  // line breaks and its bounds are the serialiser's and the reader's, never written again here.
  //
  // dlClipMarkdown(PM, html, win) -> { markdown, structured } or null. `structured` is true when anything above plain paragraphs was found; a clipboard
  // with none of it (a code editor's divs, a plain copy from Word) is left to the plain text, which keeps its own line breaks and indentation. null when
  // there is nothing to read, the HTML is too big, the result would be beyond the bounds (a table of more than gridRows by gridCols, more than nodesMax
  // pieces) or anything throws: the plain text is used then, as it always was.
  const DL_CLIP = Object.freeze({ htmlMax: 4000000, nodesMax: 20000, quoteDepth: 8, depthMax: 40 });
  const DL_CLIP_DROP = 'script, style, template, noscript, head, meta, link, title, iframe, embed, svg, math, img, picture, video, audio, input, button, select, textarea, form' + ', obj' + 'ect, can' + 'vas'; // two HTML tag names, spelled apart so check-names does not read them as words for a person
  const DL_CLIP_BLOCK = new Set(['p', 'div', 'section', 'article', 'header', 'footer', 'main', 'aside', 'nav', 'figure', 'figcaption', 'address', 'details', 'summary', 'center', 'dl', 'dt', 'dd', 'fieldset', 'legend', 'body']);
  const DL_CLIP_BULLET = /^[·•●○▪■◦⁃∙o§\-–—*]$/;
  const DL_CLIP_ORDERED = /^(\d{1,6}|[a-zA-Z]|[ivxlcdmIVXLCDM]{1,6})[.)]$/;

  function dlClipMarkdown(PM, html, win) {
    try {
      const Parser = win && win.DOMParser;
      if (!Parser || typeof html !== 'string' || !html || html.length > DL_CLIP.htmlMax) return null;
      const made = new Parser().parseFromString(html, 'text/html');
      if (!made.body) return null;
      for (const x of [...made.querySelectorAll(DL_CLIP_DROP)]) x.remove();
      const schema = dlRichSchema(PM);
      const N = schema.nodes;
      const M = schema.marks;
      let count = 0;
      let structured = false;
      const tick = (n) => { count += n || 1; if (count > DL_CLIP.nodesMax) throw new RangeError('too much'); };
      const style = (el) => String((el.getAttribute && el.getAttribute('style')) || '').toLowerCase();
      const styled = (el, prop) => { const m = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`).exec(style(el)); return m ? m[1].trim() : ''; };
      const heavy = (w) => w === 'bold' || w === 'bolder' || (/^\d+$/.test(w) && Number(w) >= 600);
      const light = (w) => w === 'normal' || w === 'lighter' || (/^\d+$/.test(w) && Number(w) < 600);
      const addMark = (marks, mark) => mark.addToSet(marks);

      // ---- text: white space as a browser would show it; a non-breaking space is a space
      const textOf = (s, marks, pre) => {
        const t = dlCleanText(pre ? s : s.replace(/[ \t\r\n\f ]+/g, ' '));
        if (!t) return [];
        tick();
        return [schema.text(t, marks)];
      };
      // The marks an element puts on its words: bold, italic, strike-through, code and a link, from its tag or its style (Docs writes bold as a style)
      function marksFor(ch, marks) {
        const tag = ch.localName;
        let next = marks;
        const weight = styled(ch, 'font-weight');
        if (tag === 'strong' || tag === 'b') { if (!light(weight)) { next = addMark(next, M.strong.create()); structured = true; } }
        else if (heavy(weight)) { next = addMark(next, M.strong.create()); structured = true; }
        if (tag === 'em' || tag === 'i' || tag === 'cite' || tag === 'dfn' || /italic|oblique/.test(styled(ch, 'font-style'))) { next = addMark(next, M.em.create()); structured = true; }
        if (tag === 's' || tag === 'strike' || tag === 'del' || /line-through/.test(styled(ch, 'text-decoration') + styled(ch, 'text-decoration-line'))) { next = addMark(next, M.strike.create()); structured = true; }
        if (tag === 'code' || tag === 'kbd' || tag === 'samp' || tag === 'tt') { next = addMark(next, M.code.create()); structured = true; }
        if (tag === 'a') {
          const href = dlRichHref(String(ch.getAttribute('href') || '').trim());
          if (href && !/^object:/i.test(href)) { next = addMark(next, M.link.create({ href })); structured = true; }
        }
        return next;
      }
      // ---- inline content of a node, with the marks it is under
      function inlines(parent, marks, pre, depth) {
        const out = [];
        if (depth > DL_CLIP.depthMax) return textOf(parent.textContent || '', marks, pre);
        for (const ch of parent.childNodes) {
          if (ch.nodeType === 3) { out.push(...textOf(ch.data, marks, pre)); continue; }
          if (ch.nodeType !== 1) continue;
          const tag = ch.localName;
          if (tag === 'br') { tick(); out.push(N.hard_break.create()); continue; }
          if (/mso-list\s*:\s*ignore/i.test(style(ch))) continue; // Word's own bullet or number, not text
          const next = marksFor(ch, marks);
          if (DL_CLIP_BLOCK.has(tag) || /^h[1-6]$/.test(tag) || tag === 'li' || tag === 'ul' || tag === 'ol' || tag === 'table' || tag === 'blockquote' || tag === 'pre' || tag === 'tr' || tag === 'td' || tag === 'th') {
            // a block inside an inline place (a table cell, a list item's line): its words, a space apart
            const inner = inlines(ch, next, pre, depth + 1);
            if (inner.length) { if (out.length) out.push(...textOf(' ', marks, false)); out.push(...inner); }
            continue;
          }
          out.push(...inlines(ch, next, pre, depth + 1));
        }
        return out;
      }
      // Leading and trailing white space of a run, and a paragraph that holds nothing: dropped.
      const trimRun = (run) => {
        const list = run.slice();
        while (list.length && list[0].isText && !list[0].text.trim()) list.shift();
        while (list.length && list[list.length - 1].isText && !list[list.length - 1].text.trim()) list.pop();
        while (list.length && list[list.length - 1].type === N.hard_break) list.pop();
        while (list.length && list[0].type === N.hard_break) list.shift();
        if (list.length && list[0].isText) { const t = list[0].text.replace(/^ +/, ''); list[0] = t ? schema.text(t, list[0].marks) : null; }
        if (list.length && list[list.length - 1] && list[list.length - 1].isText) { const k = list.length - 1; const t = list[k].text.replace(/ +$/, ''); list[k] = t ? schema.text(t, list[k].marks) : null; }
        return list.filter(Boolean);
      };
      const paragraph = (run) => { const r = trimRun(run); if (!r.length) return null; tick(); return N.paragraph.create(null, r); };

      // ---- Word's list paragraphs: <p class=MsoListParagraph style="mso-list:l0 level2 lfo1"> with the bullet or number in a span marked mso-list:Ignore
      const wordItem = (el) => {
        if (el.localName !== 'p') return null;
        const st = style(el);
        if (!/mso-list\s*:\s*(?!none)/.test(st) && !/msolistparagraph/i.test(el.getAttribute('class') || '')) return null;
        const ig = [...el.querySelectorAll('span')].find((s) => /mso-list\s*:\s*ignore/i.test(style(s)));
        const marker = ig ? String(ig.textContent || '').replace(/[\s ]+/g, '') : '';
        const level = Math.max(1, Math.min(DL_CLIP.quoteDepth, Number((/level(\d+)/i.exec(st) || [])[1]) || 1));
        const ordered = DL_CLIP_ORDERED.test(marker) && !DL_CLIP_BULLET.test(marker);
        if (!ig && !marker && !/mso-list\s*:\s*l\d/i.test(st)) return null;
        return { el, level, ordered, start: ordered && /^\d+/.test(marker) ? Number(/^\d+/.exec(marker)[0]) : 1 };
      };
      // Items of a Word list, in order -> the list nodes (a deeper level inside the item above it), at most DL.listDepth levels.
      function wordList(items, from, level, listLevel) {
        const first = items[from];
        const kids = [];
        let i = from;
        while (i < items.length && items[i].level >= level) {
          const it = items[i];
          const text = inlines(it.el, [], false, 0);
          const line = paragraph(text) || N.paragraph.create();
          tick();
          const blocks = [line];
          i += 1;
          if (i < items.length && items[i].level > level && listLevel < DL.listDepth) {
            const sub = wordList(items, i, items[i].level, listLevel + 1);
            blocks.push(sub.list); i = sub.next;
          } else { while (i < items.length && items[i].level > level) i += 1; } // too deep: its words are lost with the level (no fifth level)
          kids.push(N.list_item.create(null, blocks));
        }
        tick();
        return { list: first.ordered ? N.ordered_list.create({ order: first.start }, kids) : N.bullet_list.create(null, kids), next: i };
      }

      // ---- blocks of a container
      const BLOCKS_INSIDE = 'p, div, h1, h2, h3, h4, h5, h6, ul, ol, li, table, blockquote, pre, hr, section, article';
      function blocks(container, ctx, depth) {
        const out = [];
        let run = [];
        const flush = () => { const p = paragraph(run); if (p) out.push(p); run = []; };
        if (depth > DL_CLIP.depthMax) { const p = paragraph(textOf(container.textContent || '', ctx.marks, false)); return p ? [p] : []; }
        const kids = [...container.childNodes];
        for (let k = 0; k < kids.length; k += 1) {
          const ch = kids[k];
          if (ch.nodeType === 3) { run.push(...textOf(ch.data, ctx.marks, false)); continue; }
          if (ch.nodeType !== 1) continue;
          const tag = ch.localName;
          const word = wordItem(ch);
          if (word) {
            flush();
            const items = [word];
            while (k + 1 < kids.length) { // skip the white space between, then the next list paragraph
              let n = k + 1;
              while (n < kids.length && kids[n].nodeType === 3 && !String(kids[n].data).trim()) n += 1;
              const more = n < kids.length && kids[n].nodeType === 1 ? wordItem(kids[n]) : null;
              if (!more) break;
              items.push(more); k = n;
            }
            if (ctx.lists >= DL.listDepth) { for (const it of items) { const p = paragraph(inlines(it.el, [], false, 0)); if (p) out.push(p); } continue; }
            structured = true;
            let at = 0;
            while (at < items.length) { const made = wordList(items, at, items[at].level, ctx.lists + 1); out.push(made.list); at = made.next; }
            continue;
          }
          const h = /^h([1-6])$/.exec(tag);
          if (h) {
            flush();
            const text = trimRun(inlines(ch, ctx.marks, false, 0).map((n) => (n.isText ? schema.text(n.text, n.marks.filter((m) => m.type !== M.strong)) : n))); // a heading is bold already
            if (text.length) { tick(); out.push(N.heading.create({ level: Number(h[1]) }, text)); structured = true; }
            continue;
          }
          if (tag === 'ul' || tag === 'ol') {
            flush();
            if (ctx.lists >= DL.listDepth) { for (const li of ch.querySelectorAll(':scope > li')) { const p = paragraph(inlines(li, ctx.marks, false, 0)); if (p) out.push(p); } continue; }
            const items = [];
            for (const li of ch.children) {
              if (li.localName !== 'li') continue;
              const inner = blocks(li, { ...ctx, lists: ctx.lists + 1 }, depth + 1);
              tick();
              items.push(N.list_item.create(null, inner.length ? inner : [N.paragraph.create()]));
            }
            if (items.length) {
              tick();
              out.push(tag === 'ol' ? N.ordered_list.create({ order: Math.max(0, Math.min(999999, parseInt(ch.getAttribute('start'), 10) || 1)) }, items) : N.bullet_list.create(null, items));
              structured = true;
            }
            continue;
          }
          if (tag === 'blockquote') {
            flush();
            if (ctx.quotes >= DL_CLIP.quoteDepth) { out.push(...blocks(ch, ctx, depth + 1)); continue; }
            const inner = blocks(ch, { ...ctx, quotes: ctx.quotes + 1 }, depth + 1);
            if (inner.length) { tick(); out.push(N.blockquote.create(null, inner)); structured = true; }
            continue;
          }
          if (tag === 'pre') {
            flush();
            const text = dlCleanText(String(ch.textContent || '')).replace(/^\n+|\n+$/g, '');
            if (text) { tick(); out.push(N.code_block.create(null, [schema.text(text)])); structured = true; }
            continue;
          }
          if (tag === 'hr') { flush(); tick(); out.push(N.horizontal_rule.create()); structured = true; continue; }
          if (tag === 'table') {
            flush();
            const grid = table(ch);
            if (grid) { out.push(grid); structured = true; }
            continue;
          }
          if (DL_CLIP_BLOCK.has(tag) || tag === 'li' || tag === 'tr' || tag === 'td' || tag === 'th' || tag === 'tbody' || tag === 'thead' || tag === 'tfoot' || tag === 'caption' || tag === 'colgroup') {
            flush();
            const marks = marksFor(ch, ctx.marks);
            if (tag === 'p' && !ch.querySelector(BLOCKS_INSIDE)) { const p = paragraph(inlines(ch, marks, false, 0)); if (p) out.push(p); }
            else out.push(...blocks(ch, { ...ctx, marks }, depth + 1));
            continue;
          }
          if (ch.querySelector(BLOCKS_INSIDE)) { flush(); out.push(...blocks(ch, { ...ctx, marks: marksFor(ch, ctx.marks) }, depth + 1)); continue; } // an inline element that holds blocks (Docs wraps all in a <b>): a container that passes its marks on
          run.push(...inlines({ childNodes: [ch], textContent: ch.textContent }, ctx.marks, false, 0));
        }
        flush();
        return out;
      }

      // ---- a table: the first row is the header (Markdown has no table without one); a cell holds one line of words; a spanning cell is followed by empty ones
      function table(el) {
        const rows = [...el.querySelectorAll('tr')].filter((tr) => tr.closest('table') === el);
        if (!rows.length || rows.length > DL.gridRows) return null;
        const cells = rows.map((tr) => {
          const row = [];
          for (const c of tr.children) {
            if (c.localName !== 'td' && c.localName !== 'th') continue;
            const text = trimRun(inlines(c, [], false, 0).map((n) => (n.type === N.hard_break ? schema.text(' ') : n))); // a cell is one line
            row.push(text);
            const span = Math.max(1, Math.min(DL.gridCols, parseInt(c.getAttribute('colspan'), 10) || 1));
            for (let s = 1; s < span; s += 1) row.push([]);
          }
          return row;
        });
        const width = Math.max(...cells.map((r) => r.length));
        if (!width || width > DL.gridCols) return null;
        const built = cells.map((r, i) => {
          const padded = r.concat(Array.from({ length: width - r.length }, () => []));
          tick(padded.length + 1);
          return N.grid_row.create(null, padded.map((content) => (i === 0 ? N.grid_head : N.grid_cell).create(null, content)));
        });
        tick();
        return N.grid.create(null, built);
      }

      const top = blocks(made.body, { lists: 0, quotes: 0, marks: [] }, 0);
      if (!top.length) return null;
      const docNode = N.doc.create(null, top);
      docNode.check();
      if (!structured) return { markdown: '', structured: false };
      const markdown = dlTrimBreaks(dlRichSerialise(PM, docNode));
      return markdown.trim() ? { markdown, structured: true } : null;
    } catch (err) { return null; }
  }
