  // ---- documents-lib-actions.js: what an agent (or another module) may ask of Documents (plan-agent-documents-whiteboard.md) ------------------
  //
  // One copy of each rule, run in two places: on the page (host.actions.fromLibrary, documents.js) and, for an agent's request, by the server's
  // runner (server/module-actions.js; manifest actions.server). No page and no host in it: each handler reads the documents through `ctx` (the record
  // `doc:<id>` and its text chunks `text:<id>:<c>`) and answers what to write, as a save does: the changed chunks first, the record last (it is the
  // commit; the runner writes it over the version it read, so a document that changed meanwhile is refused whole). A throw is the refusal; its
  // message is the sentence the asker reads. It expects the library's other files in scope (a-records, b-chunks, c-lock, d-reader, e-export,
  // f-format, g-save, i-tags, x-coedit-meta): the manifest's actions.pageOnly names the files only the page needs (the editor, the Markdown reader,
  // co-editing, the ProseMirror bundle), which the runner leaves out.
  //
  // The text is Markdown. A change to it is a pure function of the old text: dlaEditText gives the new text, or the sentence that says why not. A document
  // nobody has open is written at once. A document someone has open is not: its live state is the page's, so the handler writes one key,
  // `handover:<doc>:<request>`, and the page that is the writer applies the same function to the text it holds (documents.js, plan decision 1).

  const DLA = Object.freeze({ commentMax: 2000, quoteMin: 3, textMax: 8000, findMax: 200, openMs: 15000, lockMs: 35000, waitMs: 30000, waiting: 5, sweep: 3 });
  // The excerpt a list shows: the first words as plain text, with the marks of Markdown taken off. The page's own saves read the text with its Markdown reader
  // (marked, which the runner does not load); this is the plain cut of the same words, and the next save by a person makes the reader's.
  function dlaExcerpt(md) {
    const t = md.replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(\n {0,3}\1[^\n]*(\n|$)|$)/gm, ' ').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^ {0,3}(#{1,6}|[-*+>]|\d+[.)])[ \t]+/gm, '').replace(/[*_`~|]/g, '').replace(/\s+/g, ' ');
    return dlCut(dlCleanText(t).trim(), DL.excerptMax).trim();
  }
  const dlaNoReader = () => [];
  const dlaPointer = (r) => Boolean(r) && typeof r === 'object' && !Array.isArray(r) && r.module === 'documents' && r.kind === 'document' && typeof r.id === 'string' && r.id !== '';
  const dlaRef = (ctx, id) => ({ module: 'documents', kind: 'document', id, scope: 'space', space: ctx.space.id });
  const dlaGiven = (v) => v !== undefined && v !== null && v !== '';
  const dlaNote = (words) => ({ note: words });

  // The asker's key and name as a record keeps them, or the sentence.
  function dlaWho(ctx) {
    const me = dlUserKey(ctx.byKey);
    if (!me) throw new Error('This request has no one to credit it to.');
    return { me, name: dlCleanLine((ctx.credit && ctx.credit.name) || '', DL.nameMax) || 'Someone' };
  }
  // The time as an ISO string, from the request's own (ctx.now is a number or a string).
  const dlaNow = (ctx) => { const t = typeof ctx.now === 'number' ? ctx.now : Date.parse(ctx.now); return new Date(Number.isFinite(t) ? t : Date.now()).toISOString(); };
  const dlaNowMs = (ctx) => { const t = typeof ctx.now === 'number' ? ctx.now : Date.parse(ctx.now); return Number.isFinite(t) ? t : Date.now(); };

  // The document a request names, in this space: { id, rec } or the sentence.
  function dlaDoc(ref, ctx) {
    const rec = dlaPointer(ref) && dlDocId(ref.id) && (!ref.space || ref.space === (ctx.space && ctx.space.id)) ? dlCleanDoc(ctx.read(dlDocKey(ref.id))) : null;
    if (!rec || rec.id !== ref.id) throw new Error('That document is not here.');
    return { id: rec.id, rec };
  }
  // The text a record's chunks hold, with what each is: [{ id, text }] in order, or the sentence.
  function dlaChunks(ctx, rec) {
    const old = [];
    for (const cid of rec.chunks) {
      const c = dlCleanChunk(ctx.read(dlTextKey(rec.id, cid)));
      if (!c || c.doc !== rec.id || c.id !== cid) throw new Error('That document could not be read. Try again in a moment.');
      old.push({ id: c.id, text: c.text });
    }
    return old;
  }
  // Whether someone has the document open for editing now: a window's lease written in the last 15 seconds (documents-lib-x-coedit-meta.js
  // dlCleanLease), or the one-at-a-time editor's lock still beating. -> the sentence, or ''.
  function dlaBusy(ctx, id) {
    const now = dlaNowMs(ctx);
    for (const row of ctx.list(`ydoc:${id}:w:`)) {
      const at = row && row.value && typeof row.value.at === 'string' ? Date.parse(row.value.at) : NaN;
      if (Number.isFinite(at) && now - at < DLA.openMs && now - at > -DLA.openMs) return 'open';
    }
    const raw = ctx.read(dlLockKey(id));
    const at = dlCleanLock(raw) && typeof raw.at === 'string' ? Date.parse(raw.at) : NaN;
    if (Number.isFinite(at) && now - at < DLA.lockMs) return { name: dlCleanLine(raw.name, DL.nameMax) || 'Someone' };
    return '';
  }
  // The refusals every change to an existing document has. -> 'open' when someone has it open and the change is to the words (to be handed over), else ''.
  function dlaWritable(ctx, id, rec, text) {
    if (rec.lock) throw new Error('That document is locked.');
    const busy = dlaBusy(ctx, id);
    if (busy && busy.name) throw new Error(`${busy.name} is editing this document now. Try again when they are done.`);
    return busy === 'open' && text ? 'open' : '';
  }

  // ---- the Markdown ---------------------------------------------------------------------------------------------------------------------
  // The headings of a text, in order: [{ level, words, line, end }] with `line` the offset where its line starts and `end` the offset after its
  // line (and its line break). A line inside a fenced block is no heading.
  function dlaHeadings(text) {
    const out = [];
    let fence = '';
    let at = 0;
    while (at <= text.length) {
      let nl = text.indexOf('\n', at);
      if (nl < 0) nl = text.length;
      const line = text.slice(at, nl);
      const f = /^ {0,3}(`{3,}|~{3,})/.exec(line);
      if (f) {
        if (!fence) fence = f[1][0].repeat(f[1].length);
        else if (f[1][0] === fence[0] && f[1].length >= fence.length && !/\S/.test(line.slice(f[0].length))) fence = '';
      } else if (!fence) {
        const h = /^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/.exec(line) || /^ {0,3}(#{1,6})[ \t]*$/.exec(line);
        if (h) out.push({ level: h[1].length, words: h[2] || '', line: at, end: Math.min(text.length, nl + 1) });
      }
      if (nl >= text.length) break;
      at = nl + 1;
    }
    return out;
  }
  // A heading's words as they are compared: no marks of emphasis or code, one space between words, no case.
  const dlaWords = (s) => String(s == null ? '' : s).replace(/^[#\s]+/, '').replace(/[*_`~]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  // The one section a heading's words name: { head, from, to } with `from` where its body starts (after the heading's line) and `to` where it ends (the next
  // heading of its level or a higher one, or the end).
  function dlaSection(text, words) {
    const want = dlaWords(words);
    if (!want) throw new Error('Say which heading, in its words.');
    const heads = dlaHeadings(text);
    const hits = heads.filter((h) => dlaWords(h.words) === want);
    if (!hits.length) throw new Error(`There is no heading "${dlCut(dlCleanLine(words, DLA.findMax), 60)}" in this document.`);
    if (hits.length > 1) throw new Error(`${hits.length} headings say "${dlCut(dlCleanLine(words, DLA.findMax), 60)}". Use words only one of them has.`);
    const head = hits[0];
    const next = heads.find((h) => h.line > head.line && h.level <= head.level);
    return { head, from: head.end, to: next ? next.line : text.length };
  }
  const dlaTrimEnd = (s) => s.replace(/\n+$/, '');
  // The words an edit brings in, cleaned as a save cleans them, or the sentence.
  function dlaGivenText(v, what) {
    if (typeof v !== 'string') throw new Error(`Give ${what}.`);
    const t = dlCleanText(v);
    if (t.length > DLA.textMax) throw new Error(`${what[0].toUpperCase()}${what.slice(1)} is at most 8,000 characters. Send it in parts.`);
    return t;
  }

  // Adds `add` at the end of the text, or at the end of the section `after` names. -> the new text.
  function dlaAppend(text, add, after) {
    const body = dlaTrimEnd(add.replace(/^\n+/, ''));
    if (!body.trim()) throw new Error('Give the text to add.');
    if (!dlaGiven(after)) {
      const base = dlaTrimEnd(text);
      return `${base ? `${base}\n\n` : ''}${body}${text.endsWith('\n') || !text ? '\n' : ''}`;
    }
    const s = dlaSection(text, after);
    const head = dlaTrimEnd(text.slice(0, s.to));
    const rest = text.slice(s.to).replace(/^\n+/, '');
    return `${head}\n\n${body}\n${rest ? `\n${rest}` : ''}`;
  }
  // Puts `into` in place of the words found exactly once (with `before` and `after`, the words just before and after them, to tell them apart). -> the new text.
  function dlaReplace(text, find, into, before, after) {
    if (typeof find !== 'string' || !find) throw new Error('Say which words to replace.');
    if (find.length > DLA.findMax) throw new Error(`The words to find are at most ${DLA.findMax} characters.`);
    const pre = dlaGiven(before) ? String(before) : '';
    const post = dlaGiven(after) ? String(after) : '';
    if (pre.length > DLA.findMax || post.length > DLA.findMax) throw new Error(`The words before and after are at most ${DLA.findMax} characters each.`);
    const needle = pre + find + post;
    const hits = [];
    for (let at = text.indexOf(needle); at >= 0 && hits.length < 3; at = text.indexOf(needle, at + 1)) hits.push(at);
    if (!hits.length) throw new Error("Those words aren't in the document.");
    if (hits.length > 1) {
      let n = hits.length;
      for (let at = text.indexOf(needle, hits[hits.length - 1] + 1); at >= 0; at = text.indexOf(needle, at + 1)) n += 1;
      throw new Error(`Those words are in the document ${n} times. Add the words just before or after them to say which.`);
    }
    const from = hits[0] + pre.length;
    return text.slice(0, from) + into + text.slice(from + find.length);
  }
  // Puts `body` under the heading `words`, up to the next heading of its level (the heading stays). -> the new text.
  function dlaSectionText(text, words, body) {
    const s = dlaSection(text, words);
    const fresh = dlaTrimEnd(body.replace(/^\n+/, ''));
    const head = text.slice(0, s.from).replace(/\n*$/, '\n');
    const rest = text.slice(s.to);
    if (!fresh.trim()) return `${head}${rest ? `\n${rest.replace(/^\n+/, '')}` : ''}`;
    return `${head}\n${fresh}\n${rest ? `\n${rest.replace(/^\n+/, '')}` : ''}`;
  }

  // What a text action asks, checked and kept as the hand-over key carries it: only the fields that action takes. -> { text?, after?, find?, with?, before?, heading? }.
  function dlaEditOf(action, input) {
    const got = (v) => (dlaGiven(v) ? String(v) : undefined);
    const out = {};
    if (action === 'appendText') {
      out.text = dlaGivenText(input.text, 'the text to add');
      if (!out.text.trim()) throw new Error('Give the text to add.');
      if (got(input.after) !== undefined) out.after = got(input.after).slice(0, DLA.findMax);
    } else if (action === 'replaceText') {
      if (typeof input.find !== 'string' || !input.find) throw new Error('Say which words to replace.');
      if (input.find.length > DLA.findMax) throw new Error(`The words to find are at most ${DLA.findMax} characters.`);
      out.find = input.find;
      out.with = dlaGiven(input.with) ? dlaGivenText(input.with, 'the new words') : '';
      for (const k of ['before', 'after']) if (got(input[k]) !== undefined) { if (String(input[k]).length > DLA.findMax) throw new Error(`The words before and after are at most ${DLA.findMax} characters each.`); out[k] = String(input[k]); }
    } else {
      out.heading = typeof input.heading === 'string' ? input.heading.slice(0, DLA.findMax) : '';
      out.text = dlaGiven(input.text) ? dlaGivenText(input.text, 'the text') : '';
    }
    return out;
  }
  // The new text for a text action on `was`, or the sentence that says why not (the same on the server and on the page that holds a live document).
  function dlaEditText(action, e, was) {
    const next = action === 'appendText' ? dlaAppend(was, e.text, e.after) : action === 'replaceText' ? dlaReplace(was, e.find, e.with || '', e.before, e.after) : dlaSectionText(was, e.heading, e.text || '');
    if (next.length > DL.sizeMax) throw new Error('This document would be too long. The most is 150,000 characters.');
    return next;
  }
  const dlaEditNote = (action, e) => (action === 'appendText' ? (e.after !== undefined ? `Added text to the end of "${dlCut(dlCleanLine(e.after, DLA.findMax), 60)}".` : 'Added text at the end of the document.')
    : action === 'replaceText' ? 'Replaced the words.' : `Replaced what is under "${dlCut(dlCleanLine(e.heading, DLA.findMax), 60)}".`);
  // The hand-over keys (documents.js applies them in the open page): `handover:<doc>:<request>` = { action, input, by, byName, at, expires, state }, `at` and `expires` in
  // milliseconds, `state` 'waiting' | 'working' | 'applied' | 'refused' | 'expired' (the page adds `textRev` or `why`).
  const DL_HANDOVER = /^handover:([a-z0-9]{8,16}):([a-z0-9]{4,40})$/;
  const dlHandoverKey = (doc, req) => `handover:${doc}:${req}`;
  const dlHandoverLive = (v, now) => Boolean(v) && (v.state === 'waiting' || v.state === 'working') && Number(v.expires) > now;
  // The edit handed to the page that has the document open: one key, no text. At most five wait on a document, and any that ran out are written as expired.
  function dlaHandOver(ctx, id, action, e) {
    const who = dlaWho(ctx);
    const now = dlaNowMs(ctx);
    const rows = ctx.list(`handover:${id}:`).filter((r) => r && r.value && typeof r.value === 'object');
    if (rows.filter((r) => dlHandoverLive(r.value, now)).length >= DLA.waiting) throw new Error(`This document has ${DLA.waiting} changes waiting. Try again in a moment.`);
    const req = String(ctx.util.id()).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24).padEnd(4, '0');
    const key = dlHandoverKey(id, req);
    const stale = rows.filter((r) => (r.value.state === 'waiting' || r.value.state === 'working') && !(Number(r.value.expires) > now) && DL_HANDOVER.test(r.key)).slice(0, DLA.sweep);
    const writes = [...stale.map((r) => ({ key: r.key, value: { ...r.value, state: 'expired' } })), { key, value: { action, input: e, by: who.me, byName: who.name, at: now, expires: now + DLA.waitMs, state: 'waiting' } }];
    return { writes, ref: dlaRef(ctx, id), data: { ...dlaNote('Handed to the open document. It is applied in a few seconds.'), handover: key, state: 'waiting' } };
  }
  // A text action: written at once on a document nobody has open, handed over to the page when someone has it open.
  function dlaTextAction(action, input, ctx) {
    const { id, rec } = dlaDoc(input.document, ctx);
    const e = dlaEditOf(action, input);
    if (dlaWritable(ctx, id, rec, true) === 'open') return dlaHandOver(ctx, id, action, e);
    const was = dlJoin(dlaChunks(ctx, rec).map((c) => c.text));
    const { writes, record } = dlaSave(ctx, id, rec, dlaEditText(action, e, was), {});
    return { writes, ...dlaAnswer(ctx, id, record, dlaEditNote(action, e)) };
  }

  // ---- the write ------------------------------------------------------------------------------------------------------------------------
  // What a change to a record (and, when `text` is given, to its words) writes, as a save plans it: the chunks that changed, then the record under the version read.
  // `fields` are the record's own: { title?, paper?, page? }. -> { writes, record }.
  function dlaSave(ctx, id, rec, text, fields) {
    const who = dlaWho(ctx);
    const old = dlaChunks(ctx, rec);
    const was = dlJoin(old.map((c) => c.text));
    const next = text === undefined ? was : text;
    const f = fields || {};
    const plan = dlPlanSave({
      old, text: next, title: f.title === undefined ? rec.title : f.title, paper: f.paper, page: f.page, rec, me: who.me, name: who.name, now: dlaNow(ctx), fresh: () => dlNewId(Math.random), lex: dlaNoReader,
    });
    if (!plan.ok) throw new Error(plan.reason === 'title' ? 'Give the document a title.' : 'This document would be too long. The most is 150,000 characters.');
    const record = text === undefined ? { ...plan.record, excerpt: rec.excerpt } : { ...plan.record, excerpt: dlaExcerpt(plan.chunks.map((c) => c.text).join('')), textRev: Math.min(1e9, (Number(rec.textRev) || 0) + 1) };
    const writes = [...plan.writes.map((c) => ({ key: dlTextKey(id, c.id), value: { id: c.id, doc: id, text: c.text } })), { key: dlDocKey(id), value: record }];
    return { writes, record };
  }
  // The words of a Markdown text as a person reads them, one string for each line, for finding where a comment points (dlCmtIndex reads letters and digits
  // only, so the marks that are not letters drop out by themselves; a link keeps its label, not its address). The reading view's own blocks differ in
  // how they cut the text, never in its letters.
  const dlaPlainLines = (md) => String(md).replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').split('\n');
  const dlaAnswer = (ctx, id, record, note) => ({ ref: dlaRef(ctx, id), data: { ...dlaNote(note), document: record.title, size: record.size } });

  // ---- a Vault file in a document (plan-agent-vault.md, step 2) -----------------------------------------------------------------------
  // The file an agent points at: a file of THIS space's Vault, as the agent may see it (the server checked that before the run: the pointer is a
  // Vault file, in one of the agent's spaces, seen by it; ctx.refs holds what the Vault says of it). -> { pointer, name, picture } or the sentence.
  // The Vault's fact for a file carries its name and its `group` ('image', 'audio', 'video' or 'document'): a picture is a file of group 'image', so
  // a picture saved with no ending in its name is still one. Only when the fact has no group, the name's ending tells (the Vault takes a picture only as
  // JPEG, PNG, WebP or GIF); a file with neither is a link line, never a picture.
  const dlaPictureName = (name) => /\.(jpe?g|png|webp|gif)$/i.test(String(name || ''));
  function dlaFile(v, ctx) {
    const space = ctx.util && typeof ctx.util.word === 'function' ? ctx.util.word('space') : 'space';
    if (!v || typeof v !== 'object' || Array.isArray(v) || v.module !== 'vault' || v.kind !== 'file' || typeof v.id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(v.id)) throw new Error('Point at a file in the Vault.');
    if (v.scope !== 'space' || v.space !== ctx.space.id) throw new Error(`That file is not in this ${space}'s Vault.`);
    const pointer = { module: 'vault', kind: 'file', id: v.id, scope: 'space', space: ctx.space.id };
    const fact = ctx.refs && ctx.util && typeof ctx.util.objectKey === 'function' ? ctx.refs[ctx.util.objectKey(pointer)] : null;
    if (!fact || fact.error === 'unavailable') throw new Error(`That file is not in this ${space}'s Vault.`);
    if (fact.error === 'gone' || /no longer there/.test(String(fact.error))) throw new Error('That file is no longer in the Vault.');
    if (fact.error) throw new Error('That file is not available to you.');
    const name = dlCleanLine(fact.title, DL.altMax);
    return { pointer, name, picture: typeof fact.group === 'string' && fact.group ? fact.group === 'image' : dlaPictureName(name) };
  }
  // Puts one Vault file in a document, as a person's drop does (plan-vault-drop.md): a picture as ![words](object:vault:file:<id>), any other file as
  // the link line [name](object:vault:file:<id>), at the end or at the end of a section (appendText's `after`); the document links the file. An open
  // document takes it by the hand-over, as appendText does, since the line is one appendText.
  function dlaAddFile(input, ctx) {
    const { id, rec } = dlaDoc(input.document, ctx);
    const file = dlaFile(input.file, ctx);
    const was = dlJoin(dlaChunks(ctx, rec).map((c) => c.text));
    const plan = dlFilesPlan([{ pointer: file.pointer, name: file.name, group: file.picture ? 'image' : 'document' }], dlFileIds(was));
    if (!plan.take.length) throw new Error(`A document can hold ${DL_FILES_MOST} files from the Vault.`);
    const asked = dlaGiven(input.alt) ? dlCleanLine(String(input.alt), DL.altMax) : '';
    const one = { ...plan.take[0], alt: asked || plan.take[0].alt || (plan.take[0].link ? 'File' : '') };
    const e = dlaEditOf('appendText', { text: dlFileMarkdown(one), ...(dlaGiven(input.after) ? { after: input.after } : {}) });
    const mode = dlaWritable(ctx, id, rec, true);
    dlaEditText('appendText', e, was); // the refusals now, whoever has it open: a heading that is not there, a document too long
    const words = file.picture ? 'picture' : 'file';
    const where = e.after !== undefined ? `the end of "${dlCut(dlCleanLine(e.after, DLA.findMax), 60)}"` : 'the end of the document';
    const links = [{ add: { from: dlaRef(ctx, id), to: file.pointer } }];
    if (mode === 'open') { const r = dlaHandOver(ctx, id, 'appendText', e); return { ...r, links }; }
    const { writes, record } = dlaSave(ctx, id, rec, dlaEditText('appendText', e, was), {});
    return { writes, ...dlaAnswer(ctx, id, record, `Added the ${words} "${dlCut(one.alt, 60)}" at ${where}.`), links };
  }

  const ACTION_HANDLERS = {
    // A new document, by the asker. `text` is Markdown; `layout` is 'fluid' or 'paper', `pageSize` 'letter' or 'a4'.
    createDocument(input, ctx) {
      const who = dlaWho(ctx);
      const title = dlCleanLine(input.title, DL.titleMax);
      if (!title) throw new Error('Give the document a title.');
      const text = dlaGiven(input.text) ? dlaGivenText(input.text, 'the text') : '';
      const split = dlSplit(text);
      if (!split.ok) throw new Error('This document would be too long. The most is 150,000 characters.');
      const id = dlNewId(Math.random, 12);
      const now = dlaNow(ctx);
      const chunks = dlPlanChunks([], split.chunks, () => dlNewId(Math.random));
      const page = dlCleanPage({ ...(dlaGiven(input.layout) ? { layout: input.layout } : {}), ...(dlaGiven(input.pageSize) ? { pageSize: input.pageSize } : {}) });
      if (dlaGiven(input.layout) && input.layout !== 'fluid' && input.layout !== 'paper') throw new Error('The layout is "fluid" or "paper".');
      if (dlaGiven(input.pageSize) && input.pageSize !== 'letter' && input.pageSize !== 'a4') throw new Error('The page size is "letter" or "a4".');
      const record = {
        id, type: 'doc', title, rev: 1, chunks: chunks.map((c) => c.id), size: text.length, excerpt: dlaExcerpt(text), preview: dlPreview(text), paper: DL_PAPER_DEFAULT, ...page,
        by: who.me, at: now, editedBy: who.me, editedByName: who.name, editedAt: now,
      };
      const writes = [...chunks.map((c) => ({ key: dlTextKey(id, c.id), value: { id: c.id, doc: id, text: c.text } })), { key: dlDocKey(id), value: record }];
      return { writes, ...dlaAnswer(ctx, id, record, `Made the document "${title}".`) };
    },
    // A new title.
    renameDocument(input, ctx) {
      const { id, rec } = dlaDoc(input.document, ctx);
      const title = dlCleanLine(input.title, DL.titleMax);
      if (!title) throw new Error('Give the document a title.');
      dlaWritable(ctx, id, rec, false);
      if (title === rec.title) return { ref: dlaRef(ctx, id), data: dlaNote('That is already its title; nothing changed.') };
      const { writes, record } = dlaSave(ctx, id, rec, undefined, { title });
      return { writes, ...dlaAnswer(ctx, id, record, `Renamed the document to "${title}".`) };
    },
    // Words added at the end, or at the end of the section a heading names.
    appendText(input, ctx) { return dlaTextAction('appendText', input, ctx); },
    // A Vault file in the document: a picture as a picture, any other file as a link line. The file is the Vault's; nothing is copied.
    addFile(input, ctx) { return dlaAddFile(input, ctx); },
    // Words that stand once, changed. `with` left out or "" takes them out.
    replaceText(input, ctx) { return dlaTextAction('replaceText', input, ctx); },
    // What is under a heading, replaced.
    replaceSection(input, ctx) { return dlaTextAction('replaceSection', input, ctx); },
    // The page: layout, size, numbers and paper. A field left out stays as it is.
    setPage(input, ctx) {
      const { id, rec } = dlaDoc(input.document, ctx);
      if (!['layout', 'pageSize', 'pageNumbers', 'paper'].some((k) => dlaGiven(input[k]))) throw new Error('Say at least one of layout, pageSize, pageNumbers or paper.');
      if (dlaGiven(input.layout) && input.layout !== 'fluid' && input.layout !== 'paper') throw new Error('The layout is "fluid" or "paper".');
      if (dlaGiven(input.pageSize) && input.pageSize !== 'letter' && input.pageSize !== 'a4') throw new Error('The page size is "letter" or "a4".');
      if (dlaGiven(input.pageNumbers) && typeof input.pageNumbers !== 'boolean') throw new Error('Say whether to number the pages with true or false.');
      if (dlaGiven(input.paper) && !(typeof input.paper === 'string' && (DL_PAPER_BY_ID.has(input.paper) || dlPaperHex(input.paper)))) throw new Error(`The paper is one of ${DL_PAPERS.map((p) => p.id).join(', ')}, or a colour like #fdf6e3.`);
      dlaWritable(ctx, id, rec, false);
      const page = { ...dlCleanPage(rec), ...(dlaGiven(input.layout) ? { layout: input.layout } : {}), ...(dlaGiven(input.pageSize) ? { pageSize: input.pageSize } : {}), ...(typeof input.pageNumbers === 'boolean' ? { pageNumbers: input.pageNumbers } : {}) };
      const { writes, record } = dlaSave(ctx, id, rec, undefined, { page: dlCleanPage(page), ...(dlaGiven(input.paper) ? { paper: input.paper } : {}) });
      return { writes, ...dlaAnswer(ctx, id, record, 'Changed the page settings.') };
    },
    // A comment thread started by the agent on words of a document, for the host to keep (core's `comment` effect; plan contract 7). The module checks the
    // place: the words stand once in the text. The thread is not a write of the document, so it never waits for someone typing and a locked document takes it too.
    comment(input, ctx) {
      const { id, rec } = dlaDoc(input.document, ctx);
      const text = typeof input.text === 'string' ? dlCleanText(input.text).trim() : '';
      if (!text) throw new Error('Say what the comment says.');
      if (text.length > DLA.commentMax) throw new Error(`A comment is at most ${DLA.commentMax.toLocaleString('en-US')} characters.`);
      const words = typeof input.quote === 'string' ? dlCmtLine(input.quote) : '';
      const wanted = dlCmtIndex([words]).norm;
      if (wanted.length < DLA.quoteMin) throw new Error('Quote the words the comment is about, at least three letters.');
      const index = dlCmtIndex(dlaPlainLines(dlJoin(dlaChunks(ctx, rec).map((c) => c.text))));
      const first = index.norm.indexOf(wanted);
      if (first < 0) throw new Error('Those words are not in the document. Quote them exactly as they stand.');
      if (index.norm.indexOf(wanted, first + 1) >= 0) throw new Error('Those words stand more than once. Quote more of them, so they stand once.');
      const anchor = dlCmtMake(index, { k0: first, k1: first + wanted.length }, words, null);
      if (!anchor) throw new Error('Those words are too long to point at. Quote fewer of them.');
      return { comment: { object: dlDocKey(id), text, anchor, quote: anchor.q, where: dlCut(rec.title, 80) }, ref: dlaRef(ctx, id), data: { ...dlaNote(`Started a comment on "${dlCut(anchor.q, 60)}".`), document: rec.title } };
    },
    // Tags of the space's shared list put on or taken off a document. They are kept in their own record (`tags:<id>`), so this never touches the text and
    // never waits for someone who is typing. An agent never makes a tag: a name that is not in the list is refused.
    setTags(input, ctx) {
      const { id, rec } = dlaDoc(input.document, ctx);
      if (!Array.isArray(ctx.tags)) throw new Error('Tags are not available here.');
      if (!dlaGiven(input.add) && !dlaGiven(input.remove)) throw new Error('Say at least one tag to add or to remove.');
      if (rec.lock) throw new Error('That document is locked.');
      const space = ctx.util && typeof ctx.util.word === 'function' ? ctx.util.word('space') : 'space';
      const byName = new Map(ctx.tags.map((t) => [t.name, t.id]));
      const have = byName.size ? `Tags here: ${[...byName.keys()].join(', ')}.` : 'There are no tags here.';
      const named = (v, what) => {
        if (!dlaGiven(v)) return [];
        if (typeof v !== 'string') throw new Error(`Name the tags to ${what} in one line, with commas between them.`);
        const ids = [];
        for (const raw of v.split(',')) {
          const name = raw.normalize('NFKC').replace(/[\s\p{Z}]+/gu, '-').toLowerCase().replace(/-{2,}/g, '-').replace(/^-+|-+$/g, '');
          if (!name) continue;
          const tag = byName.get(name);
          if (!tag) throw new Error(`That tag isn't in this ${space}. ${have}`);
          if (!ids.includes(tag)) ids.push(tag);
        }
        return ids;
      };
      const delta = { add: named(input.add, 'add'), remove: named(input.remove, 'remove') };
      const known = new Set(ctx.tags.map((t) => t.id));
      const before = dlCleanTags(ctx.read(dlTagsKey(id)), id);
      const out = dlTagsApply(before ? before.tags : [], delta, known);
      if (out.full || delta.add.length > DL_TAGS_MAX) throw new Error(`A document holds at most ${DL_TAGS_MAX} tags.`);
      const same = before && before.tags.length === out.ids.length && before.tags.every((t, i) => t === out.ids[i]);
      if (same || (!before && !out.ids.length)) return { ref: dlaRef(ctx, id), data: dlaNote('Its tags are already as asked; nothing changed.') };
      const who = dlaWho(ctx);
      const names = out.ids.map((t) => (ctx.tags.find((x) => x.id === t) || {}).name).filter(Boolean);
      return { writes: [{ key: dlTagsKey(id), value: { id, type: 'tags', tags: out.ids, by: who.me, at: dlaNow(ctx) } }], ref: dlaRef(ctx, id), data: { ...dlaNote(names.length ? `Its tags are now: ${names.join(', ')}.` : 'Took all its tags off.'), document: rec.title } };
    },
  };
