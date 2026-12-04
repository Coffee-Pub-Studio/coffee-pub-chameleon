// The fixture's server actions (server/module-actions.js) for tools/check-agent-comments.mjs: notes (`note:<id>`), boards
// (`board:<id>`) whose blocks (`block:<board>:<id>`) are their parts, and a `comment` effect the module places itself, as a
// module's own comment action does (plan-agent-documents-whiteboard.md, contract 7). Nothing here is a real module's rule.
const fixtureCommentsNote = (id, ctx) => ({ module: 'fixture-comments', kind: 'note', id, scope: 'space', space: ctx.space.id });

const ACTION_HANDLERS = {
  addNote(input, ctx) {
    return { writes: [{ key: `note:${input.id}`, value: { title: input.title } }], ref: fixtureCommentsNote(input.id, ctx) };
  },
  addBlock(input) {
    return { writes: [{ key: `block:${input.board}:${input.id}`, value: { text: input.id } }] };
  },
  // A thread on a note's words, or on a block (`key`): the module checks the anchor is its own and there, then answers the
  // comment effect. `mentions` is a comma-separated list of keys.
  comment(input, ctx) {
    const key = input.key || `note:${input.note}`;
    if (!input.loose && !ctx.read(key)) throw new Error('That note is not there.');
    const mentions = String(input.mentions || '').split(',').map((s) => s.trim()).filter(Boolean);
    return {
      comment: { object: key, text: input.text, anchor: { start: 0, end: 4 }, quote: 'Note', where: 'Fixture notes', ...(mentions.length ? { mentions } : {}) },
      data: { note: 'Commented.' },
    };
  },
  // A note written and a thread started in one request, then a notice to someone who is not in the space (refused after the
  // thread was stored, so the whole request goes back), or a good one.
  noteAndComment(input, ctx) {
    return {
      writes: [{ key: `note:${input.id}`, value: { title: input.id } }],
      comment: { object: `note:${input.id}`, text: input.text },
      ...(input.to ? { notify: [{ title: 'Note', to: input.to }] } : {}),
    };
  },
  // Shapes the runner refuses: two threads, a writer named by the module, a field it does not know, no words.
  oddComment(input) {
    const object = `note:${input.note}`;
    const odd = {
      two: [{ object, text: 'one' }, { object, text: 'two' }],
      by: { object, text: 'forged', by: 'someone', agent: false },
      who: { object, text: 'forged', who: 'Pat' },
      words: { object },
      number: { object, text: 42 },
    }[input.what];
    return { comment: odd };
  },
};
