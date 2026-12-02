// The fixture's server actions (server/module-actions.js) for tools/check-agent-own-delete.mjs: a board (`board:<id>`) whose
// blocks (`block:<board>:<id>`) are its parts, blocks added and changed, and removals the server holds to the agent's own
// parts (an action's `ownParts`). Nothing here is a real module's rule.
const fixturePartsList = (text) => String(text || '').split(',').map((s) => s.trim()).filter(Boolean);
const fixturePartsBoard = (id, ctx) => ({ module: 'fixture-parts', kind: 'board', id, scope: 'space', space: ctx.space.id });

const ACTION_HANDLERS = {
  makeBoard(input, ctx) {
    return { writes: [{ key: `board:${input.id}`, value: { name: input.name } }], ref: fixturePartsBoard(input.id, ctx) };
  },
  addBlocks(input, ctx) {
    const writes = fixturePartsList(input.ids).map((id) => ({ key: `block:${input.board}:${id}`, value: { text: id, by: ctx.credit.name } }));
    return { writes, data: { note: `Added ${writes.length}.` } };
  },
  editBlock(input, ctx) {
    const had = ctx.read(input.key);
    if (!had) throw new Error('That block is not there.');
    return { writes: [{ key: input.key, value: { ...had, text: input.text } }] };
  },
  removeBlocks(input) {
    return { writes: fixturePartsList(input.keys).map((key) => ({ key, delete: true })), data: { note: 'Removed.' } };
  },
  addAndRemove(input, ctx) {
    const adds = fixturePartsList(input.ids).map((id) => ({ key: `block:${input.board}:${id}`, value: { text: id, by: ctx.credit.name } }));
    return { writes: [...adds, ...fixturePartsList(input.keys).map((key) => ({ key, delete: true }))] };
  },
  removeAny(input) {
    return { writes: fixturePartsList(input.keys).map((key) => ({ key, delete: true })) };
  },
  oddRemove(input) {
    const odd = {
      environment: { key: input.key, delete: true, scope: 'environment' },
      person: { key: input.key, delete: true, scope: 'person' },
      word: { key: input.key, delete: 'yes' },
      value: { key: input.key, delete: true, value: 1 },
      twice: null,
    }[input.what];
    if (input.what === 'twice') return { writes: [{ key: input.key, delete: true }, { key: input.key, delete: true }] };
    return { writes: [odd] };
  },
};
