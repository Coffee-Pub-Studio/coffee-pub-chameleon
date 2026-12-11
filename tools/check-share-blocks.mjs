// check-share-blocks.mjs: host.share.blocks (public/sdk/host.js, shareBlocks; documentation/plans/plan-shared-pages-rich.md, "The SDK and the
// sheet"), the core helper that turns the small Markdown modules write into a shared page's blocks. Node only, no browser: the SDK file is run in a
// bare context and its pure function is called. Every answer is also put through the server's own check (server/page-share.js, cleanDocument), so
// what the helper makes is what the server accepts, at its limits too.
//   1. Each piece of the subset: headings, paragraphs with line breaks, marks, links, lists 3 deep, task lists, tables with their alignment,
//      quotes, fenced code, the divider.
//   2. Nothing passes as HTML (a "<" stays a character), a link that is not https, http or mailto stays as the words written, hidden characters go.
//   3. The limits: long text, many runs, many blocks, wide and long tables, long and deep lists are cut short, never refused by the server.
//   4. The helper holds no innerHTML, outerHTML, insertAdjacentHTML or document.write.
// Usage: node tools/check-share-blocks.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { cleanDocument, LIMIT } = require(path.join(ROOT, 'server/page-share.js'));
const say = (...a) => console.log('check-share-blocks:', ...a);
const failures = [];
const expect = (ok, m) => { if (!ok) failures.push(m); };
const eq = (a, b, m) => expect(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);

const src = fs.readFileSync(path.join(ROOT, 'public/sdk/host.js'), 'utf8');
const w = { URL };
w.window = w; w.parent = w; w.document = { currentScript: null };
vm.createContext(w);
vm.runInContext(src, w, { filename: 'host.js' });
const blocks = (md, kind = 'notes') => JSON.parse(JSON.stringify(w.hostText.shareBlocks(md, { kind })));
// The server's check of one row of these blocks, with the kind on: answers the kept blocks, or the sentence it refused with.
const server = (bs) => {
  try {
    const doc = cleanDocument({ title: 'T', sections: [{ heading: 'S', rows: [{ id: 'r', blocks: bs }] }] }, ['notes'], []);
    return doc.sections[0].rows[0] ? doc.sections[0].rows[0].blocks : [];
  } catch (err) { return `refused: ${err.message}`; }
};
const accepted = (md, name) => {
  const bs = blocks(md);
  const kept = server(bs);
  expect(typeof kept !== 'string', `${name}: the server refuses what the helper made (${kept})`);
  return bs;
};

// ---- 1. the subset ----
expect(typeof w.hostText.shareBlocks === 'function', 'hostText.shareBlocks is missing');
expect(/blocks: \(markdown, o\) => shareBlocks\(markdown, o\)/.test(src), 'host.share.blocks does not call shareBlocks');
eq(accepted('# One\n## Two\n### Three\n#### Four #', 'headings').map((b) => [b.type, b.level, b.text]), [['heading', 1, 'One'], ['heading', 2, 'Two'], ['heading', 3, 'Three'], ['heading', 3, 'Four']], 'headings 1 to 3, deeper ones 3');
eq(blocks('# C#')[0].text, 'C#', 'a heading ending in # keeps it');
eq(accepted('first line\nsecond line\n\nnext', 'paragraphs'), [{ type: 'paragraph', kind: 'notes', text: 'first line\nsecond line' }, { type: 'paragraph', kind: 'notes', text: 'next' }], 'paragraphs keep their line break');
eq(accepted('a **b** *c* _d_ ~~e~~ `f` __g__ h', 'marks')[0].text, [{ text: 'a ' }, { text: 'b', marks: ['bold'] }, { text: ' ' }, { text: 'c', marks: ['italic'] }, { text: ' ' }, { text: 'd', marks: ['italic'] }, { text: ' ' }, { text: 'e', marks: ['strike'] }, { text: ' ' }, { text: 'f', marks: ['code'] }, { text: ' ' }, { text: 'g', marks: ['bold'] }, { text: ' h' }], 'bold, italic, strike, code (a space alone between two is its own run, as written)');
eq(blocks('**bold *both***')[0].text, [{ text: 'bold ', marks: ['bold'] }, { text: 'both', marks: ['bold', 'italic'] }], 'marks nest');
eq(blocks('snake_case_name stays')[0].text, 'snake_case_name stays', 'an underscore inside a word is not italic');
eq(accepted('[the **site**](https://example.org/a_b) and https://x.example/p.', 'links')[0].text, [{ text: 'the ', link: 'https://example.org/a_b' }, { text: 'site', marks: ['bold'], link: 'https://example.org/a_b' }, { text: ' and ' }, { text: 'https://x.example/p', link: 'https://x.example/p' }, { text: '.' }], 'a link with marks, and a bare address');
eq(blocks('[mail](mailto:a@b.example)')[0].text, [{ text: 'mail', link: 'mailto:a@b.example' }], 'a mailto link');
const deep = accepted('- a\n  - b\n    - c\n      - d\n        - e\n- f', 'a deep list')[0];
eq(deep, { type: 'list', kind: 'notes', items: [{ text: 'a', items: [{ text: 'b', items: [{ text: 'c' }, { text: 'd' }, { text: 'e' }] }] }, { text: 'f' }] }, 'a list nests 3 deep, deeper entries beside the third');
eq(accepted('1. one\n2. two\n\n- x', 'ordered')[0], { type: 'list', kind: 'notes', ordered: true, items: [{ text: 'one' }, { text: 'two' }] }, 'an ordered list');
eq(blocks('- one\n  goes on')[0].items[0].text, 'one\ngoes on', 'an indented line goes on with its entry');
eq(accepted('- [ ] buy tea\n- [x] pack\n- [X] book', 'tasks')[0], { type: 'tasks', kind: 'notes', items: [{ done: false, text: 'buy tea' }, { done: true, text: 'pack' }, { done: true, text: 'book' }] }, 'a task list');
eq(blocks('- [ ] one\n- two')[0].type, 'list', 'a list with one entry that is not a task is a list');
const table = accepted('| Item | Qty | Cost |\n|:--|:-:|--:|\n| Tea | 2 | 3.00 |\n| a \\| b | | |\n| short |', 'a table')[0];
eq(table, { type: 'table', kind: 'notes', head: ['Item', 'Qty', 'Cost'], rows: [['Tea', '2', '3.00'], ['a | b', '', ''], ['short', '', '']], align: ['left', 'center', 'right'] }, 'a table: its head, its rows as wide as the head, its alignment, an empty cell');
eq(accepted('> said **so**\n> - one\n> # head\n>\n> ```\n> code\n> ```', 'a quote')[0], { type: 'quote', kind: 'notes', blocks: [{ type: 'paragraph', kind: 'notes', text: [{ text: 'said ' }, { text: 'so', marks: ['bold'] }] }, { type: 'list', kind: 'notes', items: [{ text: 'one' }] }, { type: 'paragraph', kind: 'notes', text: 'head' }, { type: 'paragraph', kind: 'notes', text: 'code' }] }, 'a quote holds only paragraphs and lists');
eq(accepted('```js\nconst a = 1 < 2;\n\n  indented\n```', 'code')[0], { type: 'code', kind: 'notes', text: 'const a = 1 < 2;\n\n  indented' }, 'fenced code as written');
eq(blocks('```\nnever closed')[0], { type: 'code', kind: 'notes', text: 'never closed' }, 'an unclosed fence shows what there was');
eq(accepted('a\n\n---\n\nb\n***', 'dividers').map((b) => b.type), ['paragraph', 'divider', 'paragraph', 'divider'], 'a divider');
eq(blocks('text\n---')[1], { type: 'divider', kind: 'notes' }, '--- under a line is a divider, not a heading');
eq(blocks(''), [], 'no Markdown, no blocks');
eq(blocks('x', 'costs')[0].kind, 'costs', 'every block takes the kind asked for');
let threw = false; try { w.hostText.shareBlocks('x', {}); } catch { threw = true; }
expect(threw, 'no kind does not throw');
threw = false; try { w.hostText.shareBlocks('x', { kind: 'Bad Kind' }); } catch { threw = true; }
expect(threw, 'a kind that is not an id does not throw');
say('the subset: headings, paragraphs, marks, links, lists, tasks, tables, quotes, code, dividers');

// ---- 2. nothing as HTML; links only of three kinds ----
const hostile = '<img src=x onerror=alert(1)> <b>x</b> <script>alert(1)</script>';
eq(accepted(hostile, 'hostile text')[0].text, hostile, 'HTML stays as the characters written');
eq(blocks('| <b>x</b> |\n|--|\n| <i>y</i> |')[0].rows[0][0], '<i>y</i>', 'HTML in a cell stays text');
for (const bad of ['javascript:alert(1)', 'data:text/html,x', '/relative', 'https://user:pw@x.example/', 'vbscript:x', 'ftp://x.example/']) {
  const t = blocks(`[go](${bad})`)[0].text;
  expect(typeof t === 'string' && t === `[go](${bad})`, `a link to ${bad} is not left as the words written (${JSON.stringify(t)})`);
}
eq(blocks('a‮b​c\u0007d')[0].text, 'abcd', 'hidden and control characters go');
eq(accepted('tab\there', 'a tab')[0].text, 'tab\there', 'a tab stays');
say('no HTML passes; javascript:, data:, relative and password links stay as words; hidden characters go');

// ---- 3. the limits ----
const long = 'x'.repeat(LIMIT.text + 500);
const lp = accepted(long, 'long text')[0].text;
const lpText = Array.isArray(lp) ? lp.map((r) => r.text).join('') : lp;
expect(Array.from(lpText).length === LIMIT.text && lpText.endsWith('…'), `long text is ${Array.from(lpText).length} characters, not cut at ${LIMIT.text} with …`);
expect(Array.isArray(lp) && lp.every((r) => Array.from(r.text).length <= LIMIT.run), 'long text is not split into runs the server takes');
accepted(Array.from({ length: 400 }, (_, i) => `**b${i}** `).join(''), 'many runs');
expect(blocks(Array.from({ length: 400 }, (_, i) => `**b${i}** `).join(''))[0].text.length <= LIMIT.runs, 'over 200 runs are not cut');
const many = accepted(Array.from({ length: 150 }, (_, i) => `p${i}`).join('\n\n'), 'many blocks');
eq(many.length, LIMIT.blocks, 'over 100 blocks are cut at 100');
const quotes = accepted(Array.from({ length: 60 }, (_, i) => `> q${i}\n\nafter${i}`).join('\n\n'), 'many quotes');
const counted = quotes.reduce((n, b) => n + 1 + (b.blocks ? b.blocks.length : 0), 0);
expect(counted <= LIMIT.blocks, `quotes and their blocks count ${counted}, over ${LIMIT.blocks}`);
const wide = accepted(`|${Array.from({ length: 30 }, (_, i) => ` c${i} |`).join('')}\n|${'--|'.repeat(30)}\n|${' v |'.repeat(30)}`, 'a wide table')[0];
eq(wide.head.length, LIMIT.gridColumns, 'a table over 20 columns is cut at 20');
const tall = accepted(`| a |\n|--|\n${Array.from({ length: 1200 }, (_, i) => `| ${i} |`).join('\n')}`, 'a long table')[0];
eq(tall.rows.length, LIMIT.gridRows, 'a table over 1000 rows is cut at 1000');
const longList = accepted(Array.from({ length: 700 }, (_, i) => `- ${i}`).join('\n'), 'a long list')[0];
eq(longList.items.length, LIMIT.listItems, 'a list over 500 entries is cut at 500');
const longCode = accepted(`\`\`\`\n${'y'.repeat(LIMIT.text + 10)}\n\`\`\``, 'long code')[0];
expect(Array.from(longCode.text).length === LIMIT.text, 'long code is not cut at the limit');
const longLink = `[x](https://e.example/${'a'.repeat(LIMIT.link)})`;
{
  const t = accepted(longLink, 'a long link')[0].text;
  expect(Array.isArray(t) && t.every((r) => !r.link) && t.map((r) => r.text).join('') === longLink, 'a link over 2000 characters does not stay as words');
}
say('the limits: text, runs, blocks, table columns and rows, list entries, code and links are cut where the server stops');

// ---- 4. no HTML in the helper ----
{
  const start = src.indexOf('// host.share.blocks (');
  const end = src.indexOf('return out;\n  }', src.indexOf('function sbParse('));
  expect(start > 0 && end > start, 'the helper is not where this check looks (public/sdk/host.js, "host.share.blocks (" to the end of sbParse)');
  const helper = src.slice(start, end).replace(/\/\/.*$/gm, '');
  for (const bad of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'new Function']) expect(!helper.includes(bad), `the Markdown helper uses ${bad}`);
}

if (failures.length) {
  for (const f of failures) console.error(`check-share-blocks: FAIL ${f}`);
  process.exit(1);
}
say('ok');
