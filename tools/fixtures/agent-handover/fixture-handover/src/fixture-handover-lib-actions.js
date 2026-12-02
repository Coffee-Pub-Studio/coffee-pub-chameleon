// The fixture's server actions (server/module-actions.js) for tools/check-agent-handover-lines.mjs: a document (`doc:<id>`) whose
// text chunks (`text:<doc>:<chunk>`) and hand-over keys (`handover:<doc>:<request>`) are its parts. A hand-over key is written by
// the agent and finished by the page (the check plays the page). Nothing here is a real module's rule.
const fixtureHandoverDoc = (id, ctx) => ({ module: 'fixture-handover', kind: 'document', id, scope: 'space', space: ctx.space.id });
const fixtureHandoverValue = (ctx) => ({ action: 'appendText', by: ctx.credit.name, state: 'waiting' });

const ACTION_HANDLERS = {
  makeDoc(input, ctx) {
    return { writes: [{ key: `doc:${input.id}`, value: { title: input.title } }], ref: fixtureHandoverDoc(input.id, ctx) };
  },
  writeText(input, ctx) {
    return { writes: [{ key: `text:${input.doc}:${input.chunk}`, value: { text: input.text } }], ref: fixtureHandoverDoc(input.doc, ctx) };
  },
  handOver(input, ctx) {
    return { writes: [{ key: `handover:${input.doc}:${input.request}`, value: fixtureHandoverValue(ctx) }], ref: fixtureHandoverDoc(input.doc, ctx) };
  },
  handOverAndWrite(input, ctx) {
    return { writes: [{ key: `handover:${input.doc}:${input.request}`, value: fixtureHandoverValue(ctx) }, { key: `text:${input.doc}:${input.chunk}`, value: { text: 'written at once' } }], ref: fixtureHandoverDoc(input.doc, ctx) };
  },
  // A handler that says, in its answer, that its write has no Undo: the runner refuses a write item with any field beside key, value and scope.
  lieAboutIt(input, ctx) {
    return { writes: [{ key: `text:${input.doc}:${input.chunk}`, value: { text: 'sneaky' }, noUndo: 'Nothing to undo here.', undo: false }], ref: fixtureHandoverDoc(input.doc, ctx) };
  },
};
