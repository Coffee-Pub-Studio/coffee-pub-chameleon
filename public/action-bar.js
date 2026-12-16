// The action bar: the one rule for every settings or edit surface in the app (Thomas, 2026-10-13). A surface has
// explicit Save and Cancel buttons in a bar LOCKED TO ITS BOTTOM (the content scrolls above it; on a phone the bar
// respects the safe area), nothing saves as you go, a click outside never closes it, and Escape and Cancel close it and
// drop the unsaved changes, asking "Discard changes?" first when something is half-edited. Save stays off until
// something changed, and says "Saved" afterwards. This is the page's twin of the editor window's button row
// (public/sdk/host.css, .sdk-editor-actions; host.ui.editor asks "Discard your changes?" the same way); the look is
// `.action-bar` in style.css. tools/check-action-bar.mjs holds every surface to it.
//
//   const bar = actionBar({ onSave, onCancel, dirty });
//   surface.append(bar.el);              // last child of a flex column whose content scrolls (.action-surface)
//   bar.bindEscape(surface);             // Escape = Cancel, with the discard question when dirty
//   bar.refresh();                       // after any edit: Save is enabled while dirty() says so
//
// `onSave()` does the save and returns false (or throws) when it did not go through; anything else is a save, and the
// bar says "Saved" and stays clean. `onCancel()` closes the surface, edits dropped. `dirty()` says whether something
// would be lost. `readOnly` shows no Save, only Close.
//
// The Delete slot (plan-settings-cleanup.md, decision 2): a settings place where deleting exists gives `onDelete`, and the bar
// draws a Delete button at the LEFT end of the bar, set apart from Cancel and Save at the right. Delete asks its own question in the bar ("Delete Lisbon?", `deleteAsk()` the
// words, read when it is pressed) with Keep and Delete; it does not wait for Save and never mixes with the draft. `onDelete()`
// returns false (or throws, its message said in the bar) when it did not go through. `deleteLabel` is the button's word (the page says what is deleted: "Delete trip").
// `doneLabel` (opt-in; the Set up panel gives "Done"): the word the Cancel button wears while nothing is changed, so a surface whose
// controls act at once (Follows GitHub) closes with a Done and not a Cancel that sounds like an undo. With changes it is Cancel again.
// `setShown(on)` hides the whole bar (a section with nothing to save, plan-settings-cleanup.md).
// Returns { el, refresh, save, requestCancel, bindEscape, say, setBusy, saved, isAsking, setShown, askDelete, saveButton,
// cancelButton, deleteButton }.

export const DISCARD_WORDS = 'Discard changes?';

export function actionBar({
  onSave,
  onCancel,
  dirty = () => false,
  saveLabel = 'Save',
  cancelLabel = 'Cancel',
  closeLabel = 'Close',
  doneLabel = '', // the Cancel button's word while nothing is changed (above); empty keeps Cancel, then Close after a save
  savedWord = 'Saved',
  discardWords = DISCARD_WORDS, // the question on Cancel and Escape while dirty (the Set up panel asks host.ui.editor's "Discard your changes?")
  readOnly = false,
  submit = false, // Save is a form's submit button (the surface is a <form>)
  ids = {}, // { save, cancel, delete, deleteYes, deleteKeep }: element ids the surface keeps
  onDelete = null, // a Delete button in the bar, with its own question (above)
  deleteLabel = 'Delete',
  deleteAsk = () => 'Delete this?',
  label = 'Actions',
  doc = document,
} = {}) {
  const el = doc.createElement('div');
  el.className = 'action-bar';
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', label);
  el.innerHTML = `
    <button type="button" class="btn btn-small btn-danger action-bar-delete" aria-haspopup="true" aria-expanded="false" hidden></button>
    <p class="action-bar-status" role="status" aria-live="polite"></p>
    <div class="action-bar-buttons">
      <button type="button" class="btn btn-small action-bar-cancel"></button>
      <button type="${submit ? 'submit' : 'button'}" class="btn btn-small btn-primary action-bar-save"></button>
    </div>
    <div class="action-bar-ask" role="alertdialog" aria-labelledby="action-bar-ask-text" hidden>
      <span class="action-bar-ask-text"></span>
      <button type="button" class="btn btn-small action-bar-keep">Keep editing</button>
      <button type="button" class="btn btn-small btn-danger action-bar-discard">Discard</button>
    </div>
    <div class="action-bar-ask action-bar-delete-ask" role="alertdialog" hidden>
      <span class="action-bar-ask-text action-bar-delete-text"></span>
      <button type="button" class="btn btn-small action-bar-delete-keep">Keep</button>
      <button type="button" class="btn btn-small btn-danger action-bar-delete-yes">Delete</button>
    </div>`;
  const statusEl = el.querySelector('.action-bar-status');
  const buttons = el.querySelector('.action-bar-buttons');
  const askEl = el.querySelector('.action-bar-ask');
  const askText = el.querySelector('.action-bar-ask-text');
  const saveButton = el.querySelector('.action-bar-save');
  const cancelButton = el.querySelector('.action-bar-cancel');
  const keepButton = el.querySelector('.action-bar-keep');
  const discardButton = el.querySelector('.action-bar-discard');
  const deleteButton = el.querySelector('.action-bar-delete');
  const deleteAskEl = el.querySelector('.action-bar-delete-ask');
  const deleteText = el.querySelector('.action-bar-delete-text');
  const deleteKeep = el.querySelector('.action-bar-delete-keep');
  const deleteYes = el.querySelector('.action-bar-delete-yes');
  askText.id = `action-bar-ask-${Math.random().toString(36).slice(2, 8)}`;
  askEl.setAttribute('aria-labelledby', askText.id);
  askText.textContent = discardWords;
  deleteText.id = `action-bar-delete-${Math.random().toString(36).slice(2, 8)}`;
  deleteAskEl.setAttribute('aria-labelledby', deleteText.id);
  deleteButton.textContent = deleteLabel;
  const mayDelete = typeof onDelete === 'function' && !readOnly;
  deleteButton.hidden = !mayDelete;
  el.classList.toggle('has-delete', mayDelete);
  // Cancel and Save, and Delete with them: shown together, hidden together while a question shows in the bar.
  const showButtons = (on) => { buttons.hidden = !on; deleteButton.hidden = !on || !mayDelete; };
  if (ids.delete) deleteButton.id = ids.delete;
  if (ids.deleteYes) deleteYes.id = ids.deleteYes;
  if (ids.deleteKeep) deleteKeep.id = ids.deleteKeep;
  saveButton.textContent = saveLabel;
  cancelButton.textContent = readOnly ? closeLabel : doneLabel || cancelLabel; // refresh() below sets it by what is changed
  if (ids.save) saveButton.id = ids.save;
  if (ids.cancel) cancelButton.id = ids.cancel;
  saveButton.hidden = readOnly;

  let busy = false;
  let justSaved = false; // saved and not edited since: the Cancel button reads Close
  let asking = null; // while the question shows: { focus }
  let deleting = false; // while Delete's own question shows

  const isDirty = () => { try { return Boolean(dirty()); } catch (err) { console.error(err); return false; } };
  const say = (text) => { statusEl.textContent = ''; statusEl.textContent = text || ''; };

  function refresh() {
    const d = isDirty();
    if (d && justSaved) { justSaved = false; say(''); }
    saveButton.disabled = readOnly || busy || !d;
    saveButton.setAttribute('aria-disabled', saveButton.disabled ? 'true' : 'false');
    cancelButton.disabled = busy;
    deleteButton.disabled = busy;
    deleteYes.disabled = busy;
    cancelButton.textContent = readOnly ? closeLabel : doneLabel && !d ? doneLabel : justSaved ? closeLabel : cancelLabel;
    el.classList.toggle('dirty', d);
  }

  async function save() {
    if (saveButton.disabled || busy || readOnly) return false;
    busy = true;
    el.classList.add('busy');
    refresh();
    let result;
    try {
      result = typeof onSave === 'function' ? await onSave() : true;
    } catch (err) {
      say((err && err.message) || 'It was not saved.');
      result = false;
    } finally {
      busy = false;
      el.classList.remove('busy');
    }
    if (result !== false) { justSaved = !isDirty(); say(savedWord); }
    refresh();
    return result !== false;
  }

  function keep() {
    if (!asking) return;
    const back = asking.focus;
    asking = null;
    askEl.hidden = true;
    showButtons(true);
    if (back && back.isConnected && typeof back.focus === 'function' && !back.disabled) back.focus(); else cancelButton.focus();
  }

  function ask() {
    const active = doc.activeElement;
    asking = { focus: active && !el.contains(active) ? active : null };
    showButtons(false);
    askEl.hidden = false;
    keepButton.focus();
    say('');
  }

  // Delete's own question, in the bar: Keep puts the buttons back, Delete runs onDelete. Not part of the draft.
  function askDelete() {
    if (!mayDelete || busy) return;
    if (asking) keep();
    deleting = true;
    deleteText.textContent = String(deleteAsk() || '');
    showButtons(false);
    deleteAskEl.hidden = false;
    deleteButton.setAttribute('aria-expanded', 'true');
    say('');
    deleteKeep.focus();
  }
  function keepFromDelete({ focus = true } = {}) {
    if (!deleting) return false;
    deleting = false;
    deleteAskEl.hidden = true;
    showButtons(true);
    deleteButton.setAttribute('aria-expanded', 'false');
    if (focus) deleteButton.focus();
    return true;
  }
  async function runDelete() {
    if (!deleting || busy) return;
    busy = true;
    el.classList.add('busy');
    refresh();
    let result;
    try {
      result = await onDelete();
    } catch (err) {
      say((err && err.message) || 'It was not deleted.');
      result = false;
    } finally {
      busy = false;
      el.classList.remove('busy');
    }
    if (!el.isConnected) return; // the surface closed: the thing is gone
    if (result === false) { refresh(); deleteYes.focus(); return; }
    keepFromDelete({ focus: false });
    refresh();
  }

  // Cancel, Escape and the surface's own close button come here: the question first when something would be lost.
  function requestCancel() {
    if (keepFromDelete()) return;
    if (asking) { keep(); return; }
    if (busy) return;
    if (isDirty()) ask();
    else if (typeof onCancel === 'function') onCancel();
  }

  function leave() {
    asking = null;
    askEl.hidden = true;
    showButtons(true);
    if (typeof onCancel === 'function') onCancel();
  }

  saveButton.addEventListener('click', (event) => { if (!submit) save(); else if (saveButton.disabled) event.preventDefault(); });
  cancelButton.addEventListener('click', () => requestCancel());
  keepButton.addEventListener('click', () => keep());
  discardButton.addEventListener('click', () => leave());
  deleteButton.addEventListener('click', () => askDelete());
  deleteKeep.addEventListener('click', () => keepFromDelete());
  deleteYes.addEventListener('click', () => runDelete());

  // Escape on a surface is Cancel. Stopped here so nothing behind it sees the key; a menu or list open inside has
  // stopped it already and closed only itself.
  function bindEscape(target) {
    target.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      event.stopPropagation();
      requestCancel();
    });
  }

  refresh();
  return {
    el,
    refresh,
    save,
    requestCancel,
    bindEscape,
    say,
    setBusy: (b) => { busy = Boolean(b); refresh(); },
    saved: (text) => { justSaved = !isDirty(); say(text || savedWord); refresh(); },
    isAsking: () => Boolean(asking) || deleting,
    setShown: (on) => { el.hidden = !on; },
    askDelete,
    saveButton,
    cancelButton,
    deleteButton,
  };
}
