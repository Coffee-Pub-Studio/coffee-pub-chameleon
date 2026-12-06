// A template's offer after a switch (plan-environment-templates.md, "Addendum: switching a template", GitHub #59), shared
// by Manage's Template tab and the host console's environment card. The offer is what the server answers with a switch:
// { modules: [{ id, name, allowed, why? }], lobby: { name, description } | null, spaceDefaults: { profile? } | null,
// reactions: [{ id, glyph, label }] | null, iconSet: [Font Awesome names] | null } (addendum 2, "templates grow"; no theme: the
// theme left templates, plan-templates-redesign.md decision 13).
// Modules are ticked by default; one the plan leaves out is shown unticked and disabled, with the server's why. The
// Lobby, the new-space profile, the reactions and the icons are unticked (the Lobby's words are the owner's by now). Apply sends what is ticked
// ({ offerId, version, modules, lobby, spaceDefaults, reactions, iconSet, starterSpaces }); even with nothing ticked it closes the offer.
// Not now only hides it here. The starter spaces (offer.starterSpaces: [{ index, name, description }], only for a switch not yet
// confirmed) are offered unticked; the ticked ones are sent by their index and made once. offerId and version go back exactly as the offer gave them.
//
// What the server adds to the offer (plan-template-tab-list.md, "Tell owners when a template changed: the contract"): `changes` [{ part, text }]
// (the plain list of what changed; its last line, part 'live', is always there), `workspace` { spaces, rows: [{ index, name, icon?, add, here,
// differs: [{ id, name }], differsMore }], full: [{ id, name, free }] } (the template's shared workspaces), `tabs` ({ rows } or null) and
// `resettable` { count, spaces: [{ id, name }], more } or null (the spaces whose tabs are behind the template). The panel draws them as the
// list, the heads-up, the Workspaces group (Add, Replace mine, Show which) and one tick that resets those spaces' tabs; Adopt sends
// `workspaces` and `replace` (the rows' indexes), and `resetSpaces` (true or false, always sent). The answer's `workspaces` and `reset` are
// said in one plain sentence (adoptedSentence).
import { escapeHtml, word } from '/brand.js';

const sentence = (text) => {
  const t = String(text || '').trim();
  return t ? t[0].toUpperCase() + t.slice(1) + (/[.!?]$/.test(t) ? '' : '.') : '';
};
const PROFILE_LABELS = { roleplaying: 'Roleplaying', participants: 'Participants', characters: 'Characters' };

// The sentence after a confirm that made starter spaces: 'Made 2 spaces: Kickoff, Planning.' ('' when none). `ticked` are the
// indexes sent, `made` the ids the server answered with.
export function madeSentence(offer, ticked, made) {
  const got = (made || []).length;
  if (!got) return '';
  const names = (ticked || []).map((i) => ((offer && offer.starterSpaces) || []).find((sp) => sp.index === i)?.name).filter(Boolean);
  const noun = (n) => word('space', { many: n !== 1 });
  const lead = got < (ticked || []).length ? `Made ${got} of ${ticked.length} ${noun(ticked.length)}` : `Made ${got} ${noun(got)}`;
  return `${lead}${names.length && got === names.length ? `: ${names.join(', ')}` : ''}.`;
}

// The question before a switch (the options for confirmDialog): what changes at once (the words, icons and module names, here and
// in new spaces), that the spaces already made keep their own template, that no module turns on or off (the modules on are the
// environment's, plan-template-modules.md decisions 3 and 4), and that nothing is deleted. `name` is the template's.
export function switchConfirm(name) {
  return { title: `Switch to the ${name} template?`, message: `Words, icons and ${word('module')} names change now in this ${word('environment')} and in new ${word('space', { many: true })}. The ${word('space', { many: true })} you have keep their own template. The same ${word('module', { many: true })} stay on. Nothing is deleted. Then you choose what else it turns on.`, action: 'Switch' };
}

// A newer version of the template than the one applied: its offer lists what is new since (a switch's offer is not one).
// `t` is the template record the server answers: { offerOpen, appliedAt, version, appliedVersion }.
export const templateUpdated = (t) => Boolean(t && t.offerOpen && t.appliedAt && t.version && t.appliedVersion && t.version > t.appliedVersion);

// The heads-up, true to how a reset behaves (resetTabs, server/templates.js): the tab order, which tabs show and which opens first are the
// template's; a workspace the template names takes its shape, areas and icon and keeps the space's own title; a person's own workspaces
// are not touched; a shared workspace the template does not name is kept and hidden. Nothing is deleted.
export const headsUp = (w) => `Heads-up: in the ${w('space', { many: true })} you reset, the tab order, which tabs show and which opens first are replaced by the template's. A workspace the template names takes its shape, areas and icon, and keeps its own title. A person's own workspaces are not touched. Shared workspaces the template doesn't name are kept and hidden. Nothing is deleted.`;

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
// Names for a line: 'A, B and C', or 'A, B, and 2 more'. `more` are the ones the server did not name.
const namesLine = (names, more = 0) => (more ? `${names.join(', ')}, and ${more} more` : names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names.join(''));

// What a workspace row says it does: 'Adds to all 6 spaces.', 'Adds to 2 spaces. Already in 4.', or 'Already here.'
export function rowHint(row, w = word) {
  const spaces = (n) => count(n, w('space'), w('space', { many: true }));
  const total = row.add + row.here;
  if (!total) return `No ${w('space', { many: true })} read it yet.`;
  if (!row.add) return 'Already here.';
  if (!row.here) return total > 1 ? `Adds to all ${spaces(total)}.` : `Adds to 1 ${w('space')}.`;
  return `Adds to ${spaces(row.add)}. Already in ${row.here}.`;
}
// The line under a ticked Replace mine: how many spaces have one of the name, and how many of those differ.
export function replaceLine(row, w = word) {
  const differs = (row.differs || []).length + (row.differsMore || 0);
  const spaces = count(row.here, w('space'), w('space', { many: true }));
  return `Replaces the ${w('space')}'s own ${row.name} in ${spaces}. ${differs ? `${differs === row.here ? (differs === 1 ? 'It differs' : 'All differ') : `${differs} of them differ`} from the template's.` : "None differ from the template's, so nothing changes."}`;
}
// The lines for spaces that can't take the template's workspaces (the offer's `full`): at most five, then 'and N more'.
export function fullLines(full, w = word) {
  const list = Array.isArray(full) ? full : [];
  const lines = list.slice(0, 5).map((x) => `${x.name} can take ${count(x.free, 'more workspace', 'more workspaces')}. If the template adds more than that, none are added there.`);
  if (list.length > 5) lines.push(`And ${list.length - 5} more ${w('space', { many: list.length - 5 !== 1 })} are in the same case.`);
  return lines;
}
// The words of the reset tick and the names under it: 'Also reset the tabs of these 3 spaces (recommended)'.
export function resetLabel(resettable, w = word) {
  const n = resettable.count;
  return n === 1 ? `Also reset the tabs of this ${w('space')} (recommended)` : `Also reset the tabs of these ${n} ${w('space', { many: true })} (recommended)`;
}
export const resetNames = (resettable) => namesLine((resettable.spaces || []).map((x) => x.name), resettable.more || 0);

// What happened, in plain sentences, from a confirm's answer ({ workspaces: { added, replaced, spaces, full: [{ id, name }] }, reset: { done,
// refused: [{ id, name, why }] } }): '' when nothing was done or refused. The workspaces first, then the reset; each refused space is named with
// the server's own reason.
export function adoptedSentence(answer, w = word) {
  const out = [];
  const ws = (answer && answer.workspaces) || null;
  if (ws) {
    if (ws.added) out.push(`Added ${count(ws.added, 'workspace', 'workspaces')}.`); // the answer's `spaces` counts those added to or replaced in, so it is not said here
    if (ws.replaced) out.push(`Replaced ${count(ws.replaced, 'workspace', 'workspaces')}.`);
    if (ws.full && ws.full.length) out.push(`Nothing was added to ${namesLine(ws.full.map((x) => x.name))}: it can't take them all.`);
  }
  const reset = (answer && answer.reset) || null;
  if (reset && (reset.done || (reset.refused || []).length)) {
    const refused = reset.refused || [];
    if (reset.done) out.push(`Reset the tabs of ${count(reset.done, w('space'), w('space', { many: true }))}.`);
    else out.push(`No ${w('space')} was reset.`);
    if (refused.length) {
      out.push(`${refused.length} could not be reset.`);
      for (const r of refused) out.push(`${r.name}: ${/[.!?]$/.test(String(r.why || '').trim()) ? String(r.why).trim() : `${String(r.why || '').trim()}.`}`);
    }
  }
  return out.join(' ');
}
// True when the offer has anything to tick.
const hasExtras = (offer) => Boolean(offer && (offer.lobby || offer.spaceDefaults || offer.reactions || (offer.iconSet && offer.iconSet.length)));
export const offerHasChoices = (offer) => Boolean(offer && ((offer.modules || []).length || hasExtras(offer)));

// Draws the offer into `box`. `templateName` names the template; `lobbyName` is the Lobby's name as the environment has
// it (the console doesn't know it: "the Lobby"). `apply(body)` sends the confirmed part and resolves once the caller has
// redrawn; `later()` hides the offer. Errors from apply are shown in the box as the server sent them.
// `notice`: a refusal to show in the status line at first (the offer was read again after the server turned a confirm down).
// `updated`: the offer is a newer version of the template than the one applied (templateUpdated), so the title asks to adopt it.
export function renderOffer(box, { templateName, offer, lobbyName = '', apply, later, notice = '', updated = false }) {
  const lobby = !lobbyName || lobbyName === 'Lobby' ? 'the Lobby' : lobbyName; // as a sentence reads it
  const mods = (offer && offer.modules) || [];
  const uid = `offer-${Math.random().toString(36).slice(2, 8)}`;
  const moduleRow = (m) => {
    const why = m.allowed ? '' : sentence(m.why);
    return `<label class="sdk-choice-row${m.allowed ? '' : ' offer-refused'}"><input type="checkbox" data-offer-module="${escapeHtml(m.id)}"${m.allowed ? ' checked' : ' disabled'}> <span><strong>${escapeHtml(m.name || m.id)}</strong>${why ? ` <span class="hint">${escapeHtml(why)}</span>` : ''}</span></label>`;
  };
  const lobbyRow = () => {
    const l = offer.lobby;
    const renames = l.name && l.name !== lobbyName;
    const text = renames ? `Name ${escapeHtml(lobby)} "${escapeHtml(l.name)}"` : `Give ${escapeHtml(lobby)} the template's description`;
    return `<label class="sdk-choice-row"><input type="checkbox" data-offer-lobby> <span>${text}${l.description ? ` <span class="hint">${escapeHtml(l.description)}</span>` : ''}</span></label>`;
  };
  const profileRow = () => {
    const defaults = offer.spaceDefaults;
    const p = defaults.profile;
    const profile = p ? `New ${escapeHtml(word('space', { many: true }))} use the ${escapeHtml(PROFILE_LABELS[p] || p)} profile` : '';
    const text = profile;
    return `<label class="sdk-choice-row"><input type="checkbox" data-offer-space-defaults> <span>${text}</span></label>`;
  };
  const reactionsRow = () => {
    const list = offer.reactions;
    const glyphs = list.map((r) => r.glyph).join(' ');
    return `<label class="sdk-choice-row"><input type="checkbox" data-offer-reactions> <span>${list.length ? 'Use its reactions' : 'Turn reactions off'}${glyphs ? ` <span class="offer-glyphs">${escapeHtml(glyphs)}</span>` : ''} <span class="hint">Replaces the reactions you have.</span></span></label>`;
  };
  const iconSetRow = () => {
    const names = offer.iconSet;
    const shown = names.slice(0, 12).map((n) => `<i class="fa-solid fa-${escapeHtml(n)} fa-fw" aria-hidden="true"></i>`).join('');
    return `<label class="sdk-choice-row"><input type="checkbox" data-offer-icon-set> <span>Add its ${names.length === 1 ? 'icon' : `${names.length} icons`} to the icon list <span class="offer-icons">${shown}</span></span></label>`;
  };
  // What changed: the server's own plain lines (the last, 'live', is always there).
  const changes = Array.isArray(offer && offer.changes) ? offer.changes : [];
  const changeLines = changes.filter((c) => c.part !== 'live');
  const changesGroup = () => changes.length ? `<div class="offer-group" data-offer-changes><span class="field-label">What changed</span><ul class="offer-changes">${changes.map((c) => `<li data-offer-change="${escapeHtml(c.part)}">${escapeHtml(c.text)}</li>`).join('')}</ul></div>` : '';
  const warn = Boolean(offer && (offer.resettable || offer.workspace || offer.tabs));
  const headsUpRow = () => `<div class="sdk-banner" data-kind="warn" data-offer-headsup><span class="sdk-banner-icon" aria-hidden="true"><i class="fa-solid fa-triangle-exclamation"></i></span><span class="sdk-banner-text">${escapeHtml(headsUp(word))}</span></div>`;
  // The template's workspaces: Add (ticked when it adds somewhere), Replace mine (never ticked until chosen), Show which.
  const wsRows = (offer && offer.workspace && offer.workspace.rows) || [];
  const wsRow = (r) => {
    const icon = r.icon ? `<i class="fa-solid fa-${escapeHtml(r.icon)} fa-fw" aria-hidden="true"></i> ` : '';
    const name = `${icon}<strong>${escapeHtml(r.name)}</strong>`;
    const head = r.add
      ? `<label class="sdk-choice-row"><input type="checkbox" data-offer-ws="${r.index}" checked> <span>${name} <span class="hint">${escapeHtml(rowHint(r))}</span></span></label>`
      : `<div class="sdk-choice-row offer-here" data-offer-ws-here="${r.index}"><span>${name} <span class="hint">${escapeHtml(rowHint(r))}</span></span></div>`;
    if (!r.here) return `<div class="offer-ws" data-offer-ws-row="${r.index}">${head}</div>`;
    const names = (r.differs || []).map((x) => x.name);
    const which = names.length ? `<button type="button" class="btn btn-small btn-quiet offer-which" data-offer-which="${r.index}" aria-expanded="false" aria-controls="${uid}-which-${r.index}">Show which</button><span class="hint offer-which-list" id="${uid}-which-${r.index}" data-offer-which-list="${r.index}" hidden>${escapeHtml(namesLine(names, r.differsMore || 0))}</span>` : '';
    return `<div class="offer-ws" data-offer-ws-row="${r.index}">${head}<label class="sdk-choice-row offer-replace"><input type="checkbox" data-offer-ws-replace="${r.index}" aria-label="Replace mine: ${escapeHtml(r.name)}"> <span>Replace mine</span></label><p class="hint offer-replace-note" data-offer-replace-note="${r.index}" hidden>${escapeHtml(replaceLine(r))} ${which}</p></div>`;
  };
  const wsGroup = () => `<div class="offer-group" data-offer-workspaces><span class="field-label">Workspaces</span>${wsRows.map(wsRow).join('')}<p class="hint">A workspace is added at the end of each ${escapeHtml(word('space'))}'s workspaces. Nothing else in a ${escapeHtml(word('space'))} changes.</p><p class="hint" data-offer-ws-full hidden></p></div>`;
  const resettable = (offer && offer.resettable) || null;
  const resetGroup = () => `<div class="offer-group" data-offer-reset><label class="sdk-choice-row"><input type="checkbox" data-offer-reset-spaces checked> <span><strong>${escapeHtml(resetLabel(resettable))}</strong> <span class="hint" data-offer-reset-names>${escapeHtml(resetNames(resettable))}</span></span></label><p class="hint">A ${escapeHtml(word('space'))} reset here gets every workspace the template names, added or set to the template's, whatever is ticked above. You can reset one ${escapeHtml(word('space'))} later in its Set up, and a ${escapeHtml(word('space'))} you leave shows a notice with Reset tabs and Keep mine.</p></div>`;
  const starters = (offer && offer.starterSpaces) || [];
  const starterRow = (sp) => `<label class="sdk-choice-row"><input type="checkbox" data-offer-starter="${escapeHtml(String(sp.index))}"> <span><strong>${escapeHtml(sp.name)}</strong>${sp.description ? ` <span class="hint">${escapeHtml(sp.description)}</span>` : ''}</span></label>`;
  const any = offerHasChoices(offer) || starters.length > 0 || wsRows.length > 0 || Boolean(resettable);
  const adopt = any || changeLines.length > 0;
  box.innerHTML = `
    <div class="template-offer" role="group" aria-labelledby="${uid}">
      <h3 id="${uid}">${updated ? `The ${escapeHtml(templateName)} template was updated. Adopt the new version? (Recommended)` : `What the ${escapeHtml(templateName)} template can add`}</h3>
      ${changesGroup()}
      ${warn ? headsUpRow() : ''}
      ${offerHasChoices(offer) ? `<p class="hint">Untick anything you don't want.</p>` : starters.length ? `<p class="hint">Tick what you want.</p>` : adopt ? '' : `<p class="hint">Nothing more to add: what it lists is already on.</p>`}
      ${mods.length ? `<div class="offer-group"><span class="field-label">Turn on</span>${mods.map(moduleRow).join('')}<p class="hint">Each goes on in every ${escapeHtml(word('space'))}. ${escapeHtml(lobby[0].toUpperCase() + lobby.slice(1))} keeps only chat, the call and ${escapeHtml(word('module', { many: true }))} made for it.</p></div>` : ''}
      ${wsRows.length ? wsGroup() : ''}
      ${hasExtras(offer) ? `<div class="offer-group"><span class="field-label">Also</span>${offer.lobby ? lobbyRow() : ''}${offer.spaceDefaults ? profileRow() : ''}${offer.reactions ? reactionsRow() : ''}${offer.iconSet && offer.iconSet.length ? iconSetRow() : ''}</div>` : ''}
      ${starters.length ? `<div class="offer-group" data-offer-starters><span class="field-label">${escapeHtml(word('space', { many: true, cap: true }))} to start with</span>${starters.map(starterRow).join('')}<p class="hint">Tick the ones to make now. They are made once; each starts with what the template gives it.</p></div>` : ''}
      ${resettable ? resetGroup() : ''}
      <div class="row">
        <button class="btn btn-primary" type="button" data-offer-apply>${adopt ? 'Adopt' : 'Done'}</button>
        <button class="btn" type="button" data-offer-later>Not now</button>
        <span class="status" data-offer-status role="status" tabindex="-1"></span>
      </div>
    </div>`;
  box.hidden = false;
  const status = box.querySelector('[data-offer-status]');
  if (notice) { status.textContent = notice; status.classList.add('error'); }
  box.querySelector('[data-offer-later]').addEventListener('click', () => later && later());
  // The Workspaces group: Replace mine ticks its row's Add (and unticking Add unticks it), shows its line while ticked, and Show which
  // folds open the names. The full line is shown while any row that adds is ticked.
  const wsFull = box.querySelector('[data-offer-ws-full]');
  const syncWorkspaces = () => {
    for (const r of wsRows) {
      const rep = box.querySelector(`[data-offer-ws-replace="${r.index}"]`);
      const note = box.querySelector(`[data-offer-replace-note="${r.index}"]`);
      if (note) note.hidden = !(rep && rep.checked);
    }
    const adding = wsRows.some((r) => r.add && box.querySelector(`[data-offer-ws="${r.index}"]`)?.checked);
    const lines = adding ? fullLines(offer.workspace.full) : [];
    if (wsFull) { wsFull.hidden = !lines.length; wsFull.textContent = lines.join(' '); }
  };
  box.addEventListener('change', (event) => {
    const t = event.target;
    if (!t.matches || !t.matches('[data-offer-ws], [data-offer-ws-replace]')) return;
    if (t.matches('[data-offer-ws-replace]') && t.checked) { const add = box.querySelector(`[data-offer-ws="${t.dataset.offerWsReplace}"]`); if (add) add.checked = true; }
    if (t.matches('[data-offer-ws]') && !t.checked) { const rep = box.querySelector(`[data-offer-ws-replace="${t.dataset.offerWs}"]`); if (rep) rep.checked = false; }
    syncWorkspaces();
  });
  box.addEventListener('click', (event) => {
    const b = event.target.closest && event.target.closest('[data-offer-which]');
    if (!b) return;
    const list = box.querySelector(`[data-offer-which-list="${b.dataset.offerWhich}"]`);
    const open = b.getAttribute('aria-expanded') !== 'true';
    b.setAttribute('aria-expanded', String(open));
    b.textContent = open ? 'Hide which' : 'Show which';
    if (list) list.hidden = !open;
  });
  syncWorkspaces();
  let busy = false; // a second activation while a request is in flight does nothing
  box.querySelector('[data-offer-apply]').addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    const body = {
      offerId: offer && offer.offerId,
      version: offer && offer.version,
      starterSpaces: [...box.querySelectorAll('[data-offer-starter]:checked')].map((i) => Number(i.dataset.offerStarter)),
      modules: [...box.querySelectorAll('[data-offer-module]:checked:not(:disabled)')].map((i) => i.dataset.offerModule),
      lobby: Boolean(box.querySelector('[data-offer-lobby]')?.checked),
      spaceDefaults: Boolean(box.querySelector('[data-offer-space-defaults]')?.checked),
      reactions: Boolean(box.querySelector('[data-offer-reactions]')?.checked),
    };
    // The workspaces ticked (Add, or Replace mine, which needs its row in the list too) and those to replace, by the offer's row index.
    if (offer && offer.workspace) {
      const replace = [...box.querySelectorAll('[data-offer-ws-replace]:checked')].map((i) => Number(i.dataset.offerWsReplace));
      const added = [...box.querySelectorAll('[data-offer-ws]:checked')].map((i) => Number(i.dataset.offerWs));
      body.workspaces = [...new Set([...added, ...replace])].sort((a, b) => a - b);
      body.replace = replace.sort((a, b) => a - b);
    }
    // The tick that resets the tabs of the spaces behind the template: always sent, true or false (the server leaves it off when it is left out).
    body.resetSpaces = Boolean(box.querySelector('[data-offer-reset-spaces]')?.checked);
    // Sent only when offered, so a server without icon sets never sees the field.
    if (offer && offer.iconSet) body.iconSet = Boolean(box.querySelector('[data-offer-icon-set]')?.checked);
    const buttons = box.querySelectorAll('button, input');
    for (const b of buttons) b.disabled = true;
    status.classList.remove('error');
    status.textContent = body.starterSpaces.length ? `Making ${body.starterSpaces.length === 1 ? `1 ${word('space')}` : `${body.starterSpaces.length} ${word('space', { many: true })}`}...` : body.modules.length ? `Turning on ${body.modules.length === 1 ? `1 ${word('module')}` : `${body.modules.length} ${word('module', { many: true })}`}...` : body.resetSpaces ? 'Resetting tabs...' : 'Applying...';
    try {
      await apply(body);
    } catch (err) {
      for (const b of buttons) b.disabled = b.matches('[data-offer-module]') && b.closest('.offer-refused') ? true : false;
      status.textContent = err.message; // the server's own sentence
      status.classList.add('error');
    } finally {
      busy = false;
    }
  });
}
