  // ---- the editor adapter: the one small object the editing text sits behind --------------------------------------------------
  // The contract (every editor implements exactly this):
  //   getText()        the whole text. Costly for a rich editor, so it is called ONLY at save, Done, Copy, Source and when the
  //                    lock is lost, never per key.
  //   setText(text)    replaces the text (when editing starts). Counts as a change of revision.
  //   setReadOnly(on)  stops or allows typing.
  //   focus()          puts the caret in the editor.
  //   onChange(fn)     calls fn after every change a person makes or an action makes.
  //   run(action)      applies a formatting action by name to the editor's own selection: bold, italic, code, h1..h4, list,
  //                    numbered, checklist, quote, link, grid, formula.
  //   destroy()        lets go of the editor and its listeners.
  // An editor may also have onSelect(fn) and active() (the rich one does): fn is called when the selection or the text changes,
  // and active() says which formats the selection is in, for the bar's buttons.
  // Two editors implement it: dlTextareaEditor below (the Markdown text box) and dlRichEditor (documents-lib-p-rich-editor.js).
  // Plus revision(): a cheap counter the adapter bumps on every change. "Is it changed" is asked with the counter, never with the
  // text. The counter cannot tell "typed, then deleted back to the same text" from a change, so dirty means "the counter moved";
  // the save then reads the text once and, if it equals the saved text (and the title and paper are unchanged), writes nothing.
  const DL_ACTIONS = ['bold', 'italic', 'code', 'h1', 'h2', 'h3', 'h4', 'list', 'numbered', 'checklist', 'quote', 'link', 'grid', 'formula', 'pagebreak'];
  const dlActionFn = (action) => {
    const m = /^h([1-4])$/.exec(action);
    if (m) return (s) => dlHeading(s, Number(m[1]));
    return { bold: dlBold, italic: dlItalic, code: dlCode, list: dlList, numbered: dlNumbered, checklist: dlChecklist, quote: dlQuote,
      link: (s) => dlLink(s), grid: (s) => dlGrid(s), formula: (s) => dlFormula(s), pagebreak: (s) => dlPageBreak(s) }[action] || null;
  };

  // The plain text box. `ta` is the textarea, `doc` the page's document (for execCommand, which keeps the browser's undo).
  // `opts` ({ sizeMax, onTooBig }): a paste that would take the text over sizeMax is refused before it goes in, and onTooBig says so.
  function dlTextareaEditor(ta, doc, opts) {
    let rev = 0;
    const fns = [];
    const bump = () => { rev += 1; for (const fn of fns) fn(); };
    ta.addEventListener('input', bump);
    const guard = (e) => {
      const max = opts && opts.sizeMax;
      const said = e && e.clipboardData && typeof e.clipboardData.getData === 'function' ? e.clipboardData.getData('text') : '';
      if (!max || ta.readOnly || ta.value.length - (ta.selectionEnd - ta.selectionStart) + said.length <= max) return;
      e.preventDefault();
      if (opts.onTooBig) opts.onTooBig();
    };
    ta.addEventListener('paste', (e) => {
      // A picture on the clipboard: the page sends it, then its line goes in at the caret (opts.onFiles); other files are not taken.
      const files = opts && opts.onFiles ? dlPictureFiles(e && e.clipboardData && e.clipboardData.files) : [];
      if (files.length) { e.preventDefault(); if (!ta.readOnly) opts.onFiles(files); return; }
      // A clipboard that carries structure (Word, Docs, a web page) is pasted as Markdown (#800); one that does not, and the plain text, as it always was.
      const data = e && e.clipboardData;
      let html = '';
      try { html = data && typeof data.getData === 'function' ? String(data.getData('text/html') || '') : ''; } catch (err) { html = ''; }
      const made = !ta.readOnly && html && opts && opts.PM ? dlClipMarkdown(opts.PM, html, doc && doc.defaultView) : null;
      if (!made || !made.structured || !made.markdown) { guard(e); return; }
      e.preventDefault();
      const max = opts && opts.sizeMax;
      if (max && ta.value.length - (ta.selectionEnd - ta.selectionStart) + made.markdown.length > max) { if (opts.onTooBig) opts.onTooBig(); return; }
      if (!doc.execCommand || !doc.execCommand('insertText', false, made.markdown)) { ta.setRangeText(made.markdown, ta.selectionStart, ta.selectionEnd, 'end'); bump(); } // execCommand keeps the box's undo
    });
    // Pictures dropped on the box: the same way. Other files are not taken (the browser would leave the page for them).
    const over = (e) => { if (opts && opts.onFiles && e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) e.preventDefault(); };
    ta.addEventListener('dragover', over);
    const dropped = (e) => {
      if (!opts || !opts.onFiles || !e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
      e.preventDefault();
      const files = dlPictureFiles(e.dataTransfer.files);
      if (files.length && !ta.readOnly) opts.onFiles(files);
    };
    ta.addEventListener('drop', dropped);
    // Pictures and link lines to Vault files ({ id, alt, link? }) at the caret: the box has no place under a point, so `at` is not used.
    const putFiles = (list) => {
      if (ta.readOnly || !Array.isArray(list) || !list.length) return false;
      const text = dlPictureText(list, ta.value.slice(0, ta.selectionStart), ta.value.slice(ta.selectionEnd));
      const max = opts && opts.sizeMax;
      if (max && ta.value.length - (ta.selectionEnd - ta.selectionStart) + text.length > max) { if (opts.onTooBig) opts.onTooBig(); return false; }
      ta.focus();
      if (!doc.execCommand || !doc.execCommand('insertText', false, text)) { ta.setRangeText(text, ta.selectionStart, ta.selectionEnd, 'end'); bump(); }
      return true;
    };
    return {
      insertPictures: putFiles,
      insertFiles: putFiles,
      getText: () => ta.value,
      setText: (text) => { ta.value = text; rev += 1; },
      setReadOnly: (on) => { ta.readOnly = Boolean(on); },
      focus: () => ta.focus(),
      onChange: (fn) => { fns.push(fn); },
      revision: () => rev,
      run(action) {
        const fn = dlActionFn(action);
        if (!fn) return;
        const out = fn({ value: ta.value, start: ta.selectionStart, end: ta.selectionEnd });
        ta.focus();
        if (out.value !== ta.value) {
          ta.setSelectionRange(0, ta.value.length);
          if (!doc.execCommand || !doc.execCommand('insertText', false, out.value)) { ta.value = out.value; bump(); }
          if (ta.value !== out.value) { ta.value = out.value; bump(); }
        }
        ta.setSelectionRange(out.start, out.end);
      },
      // Copy's fallback for a browser without the clipboard: select what is there.
      selectAll: () => { ta.focus(); ta.select(); },
      destroy: () => { ta.removeEventListener('input', bump); ta.removeEventListener('paste', guard); ta.removeEventListener('dragover', over); ta.removeEventListener('drop', dropped); fns.length = 0; },
    };
  }

  // A counting stand-in with the same contract, for tests: it holds a string and counts every getText.
  function dlStubEditor(text) {
    let value = text || '';
    let rev = 0;
    const fns = [];
    const calls = { getText: 0 };
    const change = (v) => { value = v; rev += 1; for (const fn of fns) fn(); };
    return {
      calls,
      getText: () => { calls.getText += 1; return value; },
      setText: (t) => { value = t; rev += 1; },
      setReadOnly: () => {},
      focus: () => {},
      onChange: (fn) => { fns.push(fn); },
      revision: () => rev,
      run: (action) => { if (dlActionFn(action)) change(`${value}[${action}]`); },
      insertPictures: (list) => { change(`${value}${list.map((p) => `![${p.alt || ''}](${dlPictureAddress(p.id)})`).join('')}`); return true; },
      insertFiles: (list) => { change(`${value}${list.map((p) => `${p.link ? '' : '!'}[${p.alt || ''}](${dlPictureAddress(p.id)})`).join('')}`); return true; },
      destroy: () => { fns.length = 0; },
      type: (v) => change(v),
    };
  }

  // Dirty without reading the text: the title or paper differs, or the editor's counter moved since the last save.
  const dlEditorDirty = (editor, savedRev, saved, title, paper, page) => editor.revision() !== savedRev || saved.title !== title || saved.paper !== paper || !dlSamePage(saved.page, page);
  // The one read at save time: the text (read once), whether anything really differs from what is saved, and the counter to
  // remember. If nothing differs, the save writes nothing and the counter is simply taken as saved.
  function dlEditorSnapshot(editor, saved, title, paper, page) {
    const rev = editor.revision();
    const text = editor.getText();
    return { text, title, paper, page, rev, changed: dlIsDirty(saved, { text, title, paper, page }) };
  }
