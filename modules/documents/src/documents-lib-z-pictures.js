  // ---- documents-lib-z-pictures.js: adding a picture to a document (plan-documents-pictures.md; no page; the uploads of the host are handed in) ---------------
  //
  // A picture is a file in this module's own uploads (the manifest's `uploads`, per space) and, in the text, the one line
  // ![words](upload:<id>). The file is made and sent FIRST; the text gets the picture only once the server has it, so a refused or
  // lost send leaves the document as it was and no line in it points at nothing.
  //   dlPictureAdd(up, file, o)      one file -> { id, alt: '' }, or throws an Error whose message is a sentence to show as it is
  //   dlPicturesAdd(up, files, o)    the files in order -> { added: [{ id, alt }], error }; a file that fails is left out and the
  //                                  first sentence is kept in `error`; the rest still go. o.live() false stops at the next file.
  //   dlPictureFiles(list)           the picture files in a clipboard or a drop's files (what the browser says they are) -> [File]
  //   dlPictureText(list, before, after)  the Markdown the Markdown box takes for pictures and Vault link lines at the caret: each on its own line
  //   dlFileIds(text)                the Vault files a text holds, as pictures or as link lines, once each, in order (what the document links)
  // What is sent is prepared by core (prepare: the right way up, JPEG, PNG or WebP, at most the manifest's maxBytes) and sent
  // by retry (the same uploads), which waits out a "too many in a minute" (429) the server names the seconds for.
  const DL_PICTURE = Object.freeze({ scope: 'space', maxBytes: 10 * 1024 * 1024 });

  async function dlPictureAdd(up, file, o = {}) {
    const made = await up.prepare(file, { maxBytes: DL_PICTURE.maxBytes });
    const wait = o.onBusy ? { onBusy: o.onBusy } : {};
    const name = String((file && file.name) || 'picture').slice(0, 100);
    const sent = await up.retry(() => up.put(made.main, { name, scope: DL_PICTURE.scope }), wait);
    const id = sent && typeof sent.id === 'string' ? sent.id : '';
    if (!/^[0-9a-f]{24}$/.test(id)) throw new Error('That picture could not be added.');
    if (made.thumb) await up.retry(() => up.thumb(id, made.thumb, { scope: DL_PICTURE.scope }), wait);
    return { id, alt: '' };
  }

  async function dlPicturesAdd(up, files, o = {}) {
    const added = [];
    let error = '';
    for (const file of files || []) {
      if (o.live && !o.live()) break;
      try { added.push(await dlPictureAdd(up, file, o)); } catch (err) { if (!error) error = String((err && err.message) || 'That picture could not be added.'); }
    }
    return { added, error };
  }

  // The picture files among a clipboard's or a drop's files: the browser's own word for them is enough here (prepare reads the real
  // kind from the first bytes and refuses the rest with its sentence), so a dropped file of another kind is left to the caller.
  function dlPictureFiles(list) {
    return Array.from(list || []).filter((f) => f && typeof f.type === 'string' && /^image\//i.test(f.type));
  }

  // Pictures and link lines for the Markdown box: one line each, set apart from the words around them by a blank line. An entry is
  // { id, alt } (a picture) or { id, alt, link: true } (a link line to a Vault file: [name](object:<module>:file:<id>), alt the name).
  function dlPictureText(list, before, after) {
    const lines = list.map((p) => `${p.link ? '' : '!'}[${dlEscapeLabel(p.alt || '').replace(/\\\|/g, '|')}](${dlPictureAddress(p.id)})`).join('\n\n');
    const b = String(before || '');
    const a = String(after || '');
    const lead = !b || /\n\n$/.test(b) ? '' : /\n$/.test(b) ? '\n' : '\n\n';
    const trail = !a || /^\n\n/.test(a) ? '' : /^\n/.test(a) ? '\n' : '\n\n';
    return `${lead}${lines}${trail}`;
  }

  // The tidy-up (plan-documents-pictures.md, "Removing and keeping"): which uploads are in no text.
  //   dlPictureUnused(files, texts, o)  files: the space's uploads ({ id, by, at, size }); texts: every stored text (the ones in the trash
  //   too, and old copies: keeping a picture too long costs space, removing one too soon costs a picture); o: { now (ms), me, all
  //   (owner or admin: may remove any), minAgeMs }. -> { unused, mine, bytes } where `unused` is every upload in no text and added
  //   more than minAgeMs ago (a week unless given), `mine` the ones o.me may remove (the adder; every one for o.all) and `bytes` their size.
  const DL_PICTURE_TIDY = Object.freeze({ minAgeMs: 7 * 24 * 3600 * 1000 });
  // The Vault files a text holds as pictures or as link lines ([name](object:<module>:file:<id>)), once each, in order. The document links
  // all of them (host.files.link), so the cap below counts both.
  function dlFileIds(text) {
    const seen = [];
    for (const m of String(text == null ? '' : text).matchAll(/!?\[(?:[^\[\]\\\n]|\\.)*\]\(object:([a-z][a-z0-9-]{1,31}:file:[A-Za-z0-9_-]{1,64})(?: "[^"\n]*")?\)/g)) if (!seen.includes(m[1])) seen.push(m[1]);
    return seen;
  }
  const DL_FILES_MOST = 20; // host.objects.setLinks takes at most 20 targets: pictures and link lines together
  // What host.files.take answered ([{ pointer, name, group }]) as what goes in: a picture (group 'image') as a picture named by its file name
  // without the ending, any other file as a link line named by its file name; once each. `have` is the ids the text holds now. Files that are
  // already in the text count once; what would go over the cap is left in `over`. -> { take: [{ id, pointer, link, alt }], over: n }
  function dlFilesPlan(got, have, most = DL_FILES_MOST) {
    const list = [];
    for (const f of got || []) {
      if (!f || !f.pointer) continue;
      const id = `${f.pointer.module}:file:${f.pointer.id}`;
      if (list.some((x) => x.id === id)) continue;
      const picture = f.group === 'image';
      list.push({ id, pointer: f.pointer, link: !picture, alt: dlCleanLine(picture ? String(f.name || '').replace(/\.[A-Za-z0-9]{1,5}$/, '') : String(f.name || ''), DL.altMax) });
    }
    const held = (have || []).filter((id) => !list.some((x) => x.id === id)).length;
    const take = list.slice(0, Math.max(0, most - held));
    return { take, over: list.length - take.length };
  }
  // The words of a link line for what the Vault says about its file (host.files.resolve): { text, state }. A file that was removed, is missing or
  // is not for this person reads as the shared file chip reads it, and is not a link.
  const DL_FILE_WORDS = Object.freeze({ removed: 'File removed', missing: 'File missing', hidden: 'Not available to you' });
  function dlFileLineWords(fact, label) {
    const f = fact && typeof fact === 'object' ? fact : { state: 'hidden' };
    if (f.state) return { state: DL_FILE_WORDS[f.state] ? f.state : 'hidden', text: DL_FILE_WORDS[f.state] || DL_FILE_WORDS.hidden };
    return { state: 'ok', text: String(f.name || label || 'File') };
  }
  function dlPictureUnused(files, texts, o = {}) {
    const used = new Set();
    for (const t of texts || []) for (const m of String(t || '').matchAll(/upload:([0-9a-f]{24})/g)) used.add(m[1]);
    const age = Number.isFinite(o.minAgeMs) ? o.minAgeMs : DL_PICTURE_TIDY.minAgeMs;
    const unused = (files || []).filter((f) => f && typeof f.id === 'string' && !used.has(f.id) && o.now - Date.parse(f.at) > age);
    const mine = unused.filter((f) => o.all || f.by === o.me);
    return { unused, mine, bytes: mine.reduce((n, f) => n + (Number.isFinite(f.size) ? f.size : 0), 0) };
  }
