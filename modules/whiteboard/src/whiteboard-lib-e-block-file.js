  // ---- whiteboard-lib-e-block-file.js: a file card -----------------------------------------------------------------------
  // { ...block, file: { module, id }, w, h }: a Vault file that is not a picture (a PDF, a sheet), dropped on the board or chosen with "Add
  // from the Vault" (plan-vault-drop.md, step 4b). The block is only the pointer to the file of this space (as a Vault picture's is, lib-e-block-image):
  // nothing is copied, and the file's name, type and size are never kept in it, so they follow a rename and the Vault's privacy rule. The
  // board links the file (lib-i, wbFileKeys) like a Vault picture's, so the link goes when the last block holding the file goes and an
  // undo brings it back.
  //
  // What it shows is the shared file chip (host.ui.fileChips, the page's: chips(container, file) -> { update, destroy }): a type icon, the
  // name and the size, and "File removed", "File missing" or "Not available to you" when the file is gone or hidden. A press on the chip
  // is a control of its own (.wb-ctl: the board leaves it alone) and opens the file with host.files.open (the page's onOpen); a press on
  // the rest of the card picks and moves it as any block. Saved as a picture (lib-l) it is a plain card with the name and the size (the
  // chip's own styles are the host's, which a saved picture does not carry), and no icon.
  {
    const W = 280;
    const H = 64;
    const MIN = { w: 160, h: 48 };
    const chips = new WeakMap(); // a block's element -> { key, handle }: the chip it holds and the file it was made for
    const keyOf = (b) => `${b.file.module}|${b.file.id}`;
    blockTypes.register({
      type: 'file',
      label: 'File',
      noun: () => 'file',
      // A new card is made from a file (the page), never empty: create() holds only its size.
      create: () => ({ w: W, h: H }),
      clean(raw) {
        const file = wbFileOf(raw.file);
        if (!file) return null; // a card with no Vault file is not a block
        return { file, w: wb.size(raw.w, MIN.w, W), h: wb.size(raw.h, MIN.h, H) };
      },
      box: (b) => ({ x: 0, y: 0, w: b.w, h: b.h }),
      resize: { handles: 'corners', min: MIN },
      linked: [['x', 'y', 'w', 'h']], // its box
      // The page sets it: draw the chip of `file` ({ module, id }) in `container`, answering the chips' handle.
      chips: null,
      render(b, el) {
        let card = el.querySelector(':scope > .wb-file-card');
        if (!card) {
          const was = chips.get(el);
          if (was && was.handle) was.handle.destroy();
          chips.delete(el);
          card = document.createElement('div');
          card.className = 'wb-file-card';
          const box = document.createElement('div');
          box.className = 'wb-ctl wb-file-chips';
          card.append(box);
          el.replaceChildren(card);
        }
        const key = keyOf(b);
        const have = chips.get(el);
        if (have && have.key === key) return;
        if (have && have.handle) have.handle.destroy();
        chips.set(el, { key, handle: this.chips ? this.chips(card.firstChild, b.file) : null });
      },
      // Saved as a picture or printed: the chip's look is the host's, so a saved picture holds the name and the size as plain words.
      async exported(b, el, ctx) {
        if (ctx.live) return;
        const box = el.querySelector('.wb-file-chips');
        if (!box) return;
        const words = [...box.querySelectorAll('.sdk-file-chip-name, .sdk-file-chip-size, .sdk-file-chip-state')].map((n) => n.textContent.trim()).filter(Boolean);
        const line = document.createElement('div');
        line.className = 'wb-file-line';
        line.textContent = words.join('  ') || 'File';
        box.replaceChildren(line);
        box.classList.remove('sdk-file-chips');
      },
      describe: () => 'File',
    });
  }
