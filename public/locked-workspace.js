// What a locked workspace may hold (documentation/plans/plan-shared-workspaces.md, decisions 3 and 4, "The locked canvas" and
// "A person's resize and reorder in a locked workspace"). A shared workspace and a module's workspace are locked for everyone:
// a person may resize and reorder its modules (the splitter, a move within a column, a move between stacks, a stack), pop one out
// to its own window and Clean up, and nothing else. They never open a module in it that it does not hold.
//
// The one copy the server runs (server/workspaces.js, PUT .../workspaces/:id/arrangement refuses an arrangement that opens a module
// the workspace does not hold) and the page runs in the browser as `LockedWorkspace` (public/canvas.js: which module may be closed,
// and what is written), so the page never sends what the server refuses. Pure: nothing here touches a document or storage.
//
// `holds` is the module ids a workspace holds, from its start as the page and the server both read it: a shape's areas
// ({ shape, areas }: a shared workspace, or a module's declared shape), else what a module's workspace names ({ modules: [{ id }] }).
// `composites` is { <composite id>: <its main module id> } (public/composites.js COMPOSITES; server/layout-shapes.js COMPOSITES):
// where a composite is on, the area naming its main opens the composite (`dest:calendar` for `calendar`).
// The conference and the chat are the column's (on a phone, a tab of every workspace): they are never the workspace's to hold.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LockedWorkspace = factory();
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const COLUMN_IDS = Object.freeze(['conference', 'chat']);
  // The refusal, with `{modules}` for the environment's word (the server fills it: server/workspaces.js).
  const LOCKED_REFUSAL = 'This workspace is locked: you can resize and reorder its {modules} only.';

  // The module ids a workspace holds, from its start: { areas } or { modules: [{ id } | id] }. Each once, in order.
  function holdsOf(start) {
    if (!start || typeof start !== 'object') return [];
    const list = Array.isArray(start.areas) ? start.areas : Array.isArray(start.modules) ? start.modules.map((m) => (m && typeof m === 'object' ? m.id : m)) : [];
    const out = [];
    for (const id of list) if (typeof id === 'string' && id && !out.includes(id)) out.push(id);
    return out;
  }

  // Whether `id`, open on the canvas, is the workspace's own: one it holds, the composite standing for one it holds, or the column's.
  function isHeld(id, holds, composites) {
    if (typeof id !== 'string' || !id) return false;
    if (COLUMN_IDS.includes(id)) return true;
    const held = Array.isArray(holds) ? holds : [];
    if (held.includes(id)) return true;
    const main = composites && typeof composites === 'object' && Object.prototype.hasOwnProperty.call(composites, id) ? composites[id] : null;
    return typeof main === 'string' && held.includes(main);
  }

  // The open list kept to the workspace's own, in order (a module a link opened here is not part of the workspace).
  function keepHeld(open, holds, composites) {
    return (Array.isArray(open) ? open : []).filter((id) => isHeld(id, holds, composites));
  }

  // The refusal (LOCKED_REFUSAL, its word still to fill) for an arrangement of a locked workspace (the server's wire form:
  // { open?, ... }, or null to forget it), or null when it may be kept: it opens nothing the workspace does not hold. An
  // arrangement with no `open` opens nothing.
  function lockedProblem(arrangement, holds, composites) {
    if (!arrangement || typeof arrangement !== 'object' || !Array.isArray(arrangement.open)) return null;
    return arrangement.open.every((id) => isHeld(id, holds, composites)) ? null : LOCKED_REFUSAL;
  }

  return { COLUMN_IDS, LOCKED_REFUSAL, holdsOf, isHeld, keepHeld, lockedProblem };
}));
