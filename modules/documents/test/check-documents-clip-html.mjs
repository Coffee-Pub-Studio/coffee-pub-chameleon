#!/usr/bin/env node
/*
 * check-documents-clip-html.mjs -- a pasted HTML clipboard kept as structure (#800), documents-lib-y-clip-html.js.
 * The converter needs a DOM parser, so it runs in headless Chromium (Playwright); without a browser this says SKIPPED, which is not a pass.
 * What it wrote is then read back here in Node by the real reader (dlRichRead), and must read as the structure that was meant and write back as the
 * same Markdown (a paste cannot differ from what is stored). Cases: Word (list paragraphs, headings, o:p, conditional comments), Google Docs
 * (bold by style, a bold wrapper that is not bold), a web page, a code editor (no structure: left to the plain text), and hostile HTML.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { loadRich } from './support/rich-corpus.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const src = path.join(root, 'modules/documents/src');
let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch (err) { /* no Playwright here */ }
if (!chromium) { console.log('check-documents-clip-html: SKIPPED. No Playwright/Chromium here (it runs the converter in a real DOM parser). This is not a pass; nothing was measured.'); process.exit(0); }

const { PM, L, lex } = loadRich(src, ['DL', 'DL_ACTIONS', 'DL_MARKED_MATH', 'DL_MARKED_HOOKS', 'dlRichHref', 'dlRichSchema', 'dlRichRead', 'dlRichText', 'dlRichEditor', 'dlRichTidy',
  'dlRichCommand', 'dlRichCan', 'dlRichKeys', 'dlRichLinkAsk', 'dlRichLinkOf', 'dlRichLinkAt', 'dlRichLinkFits', 'dlRichLinkAdd', 'dlRichLinkEdit', 'dlRichLinkRemove', 'dlRichLinkProblem', 'dlLinkProblem', 'dlLinkAddress', 'dlLinkShown', 'DL_LINK', 'DL_LINK_SAY', 'DL_SCHEMES', 'dlRichRules', 'dlRichInputRules', 'dlRichFence', 'dlRichActive', 'dlRichIsOn', 'dlRichInGrid', 'dlRichGridMenu', 'dlRichInsertItems', 'dlRichGridAt', 'DL_RICH_RULES', 'dlSafeAddress', 'dlRichPasteSlice', 'dlRichCopy', 'dlRichInertText', 'dlRichClipText', 'DL_RICH_ACTIONS', 'DL_RICH_KEYS', 'dlTextareaEditor', 'dlStubEditor', 'dlEditorDirty', 'dlEditorSnapshot', 'dlEditorPages', 'dlEditorPagesPlugin', 'dlPageGeometry', 'dlPageBreaks', 'DL_EDITOR_GAP'].concat(['dlClipMarkdown', 'dlRichSerialise', 'dlRichRead']));
const files = fs.readdirSync(src).filter((f) => /^documents-lib-[a-z]-.*\.js$/.test(f)).sort();
const pmCode = fs.readFileSync(path.join(src, 'documents-lib-0-prosemirror.js'), 'utf8');
const libs = files.map((f) => fs.readFileSync(path.join(src, f), 'utf8')).join('\n');

const word = (inner) => `<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><meta name=Generator content="Microsoft Word 15"><style>p.MsoNormal{margin:0}</style></head><body lang=EN-US><!--StartFragment-->${inner}<!--EndFragment--></body></html>`;
const CASES = [
  // [name, html, check(markdown, doc) or null when the clipboard is left to the plain text]
  ['headings, bold and italic', '<h1>Title</h1><h2>Sub</h2><p>A <b>bold</b> and <i>it</i> and <s>gone</s> word</p>', (md) => assert.equal(md, '# Title\n\n## Sub\n\nA **bold** and *it* and ~~gone~~ word')],
  ['a bulleted list with a nested one', '<ul><li>one<ul><li>inner</li></ul></li><li>two</li></ul>', (md) => assert.match(md, /^- one\n {2,4}- inner\n- two$/)],
  ['a numbered list from 3', '<ol start="3"><li>c</li><li>d</li></ol>', (md) => assert.match(md, /^3\. c\n4\. d$/)],
  ['links: a safe address kept; script, relative and file ones are words', '<p><a href="https://example.com/a?b=1">site</a> <a href="javascript:alert(1)">js</a> <a href="/rel">rel</a> <a href="#top">top</a> <a href="file:///etc/passwd">file</a></p>', (md) => { assert.match(md, /\[site\]\(https:\/\/example\.com\/a\?b=1\)/); assert.ok(!/javascript|\/rel|file:|#top/.test(md), md); assert.ok(/js/.test(md) && /rel/.test(md) && /top/.test(md) && /file/.test(md), 'their words stay'); }],
  ['a table: the first row is the header; a spanning cell and a short row are padded', '<table><tr><th>A</th><th colspan="2">B</th></tr><tr><td>1</td><td>2</td></tr><tr><td>3</td><td>4</td><td>5</td></tr></table>', (md, doc) => { assert.match(md, /^\| A \| B \| *\|/); assert.equal(doc.firstChild.type.name, 'grid'); assert.equal(doc.firstChild.childCount, 3); assert.equal(doc.firstChild.firstChild.childCount, 3); }],
  ['a quote, a code block and a rule', '<blockquote><p>said</p></blockquote><pre>a  b\n  c</pre><hr>', (md) => { assert.match(md, /^> said/); assert.match(md, /```\na {2}b\n {2}c\n```/); assert.match(md, /\n---\n?$|\n\* \* \*\n?$|_ _ _|---/); }],
  ['Word: headings, o:p, the fragment markers and non-breaking spaces', word('<h1><span style="font-size:20pt">Plan<o:p></o:p></span></h1><p class=MsoNormal>Some&nbsp;<b>bold</b>&nbsp;text<o:p></o:p></p><p class=MsoNormal><o:p>&nbsp;</o:p></p>'), (md) => assert.equal(md, '# Plan\n\nSome **bold** text')],
  ['Word: list paragraphs with a bullet span, two levels, then a numbered list', word('<p class=MsoListParagraphCxSpFirst style="mso-list:l0 level1 lfo1"><![if !supportLists]><span style="mso-list:Ignore">·<span>&nbsp;&nbsp;</span></span><![endif]>First<o:p></o:p></p><p class=MsoListParagraphCxSpMiddle style="mso-list:l0 level2 lfo1"><![if !supportLists]><span style="mso-list:Ignore">o<span>&nbsp;</span></span><![endif]>Inner<o:p></o:p></p><p class=MsoListParagraphCxSpLast style="mso-list:l0 level1 lfo1"><![if !supportLists]><span style="mso-list:Ignore">·<span>&nbsp;</span></span><![endif]>Second<o:p></o:p></p><p class=MsoNormal>after</p><p class=MsoListParagraph style="mso-list:l1 level1 lfo2"><![if !supportLists]><span style="mso-list:Ignore">1.<span>&nbsp;</span></span><![endif]>One</p><p class=MsoListParagraph style="mso-list:l1 level1 lfo2"><![if !supportLists]><span style="mso-list:Ignore">2.<span>&nbsp;</span></span><![endif]>Two</p>'), (md, doc) => { const kinds = []; doc.forEach((n) => kinds.push(n.type.name)); assert.deepEqual(kinds, ['bullet_list', 'paragraph', 'ordered_list'], md); assert.ok(!/Ignore|·|&nbsp;/.test(md), md); assert.match(md, /- First\n {2,4}- Inner\n- Second/); }],
  ['Google Docs: bold by style, a wrapper that is not bold, a heading that is not all bold', '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><h1 dir="ltr"><span style="font-size:20pt;font-weight:700">Heading</span></h1><p dir="ltr"><span style="font-weight:700">Bold</span><span style="font-weight:400"> plain </span><span style="font-style:italic">it</span></p></b>', (md) => assert.equal(md, '# Heading\n\n**Bold** plain *it*')],
  ['a code editor\'s divs: no structure, left to the plain text', '<div style="font-family:Consolas;white-space:pre"><div>function a() {</div><div>  return 1;</div><div>}</div></div>', null],
  ['plain paragraphs from Word: no structure, left to the plain text', word('<p class=MsoNormal>One<o:p></o:p></p><p class=MsoNormal>Two<o:p></o:p></p>'), null],
  ['only a picture: nothing to keep', '<p><img src="https://example.com/x.png" onerror="alert(1)"></p>', null],
  ['hostile: script, style, event handlers, forms and frames bring nothing', '<script>alert(1)</script><style>b{x:y}</style><iframe src="https://evil"></iframe><form action="/x"><input value="secret"><button>go</button></form><p onclick="alert(2)" style="background:url(https://evil/x)">Safe <b onmouseover="alert(3)">text</b></p><svg><script>alert(4)</script></svg>', (md) => { assert.equal(md, 'Safe **text**'); assert.ok(!/alert|evil|secret|go\b/.test(md), md); }],
  ['special characters are the serialiser\'s: the words read back as they were', '<p>5 * 6 = 30, $5 and $6, [x] (y), a_b_c, # not a heading, 1. not a list, &lt;b&gt; and \\ <b>bold</b></p>', (md, doc) => { assert.equal(doc.textContent, '5 * 6 = 30, $5 and $6, [x] (y), a_b_c, # not a heading, 1. not a list, <b> and \\ bold'); assert.equal(doc.childCount, 1); assert.equal(doc.firstChild.type.name, 'paragraph'); }],
  ['too many columns: left to the plain text', `<table><tr>${'<td>x</td>'.repeat(30)}</tr></table>`, null],
  ['too many rows: left to the plain text', `<table>${'<tr><td>x</td></tr>'.repeat(300)}</table>`, null],
  ['more than four list levels: the deeper ones lose their level, not their words', '<ul><li>1<ul><li>2<ul><li>3<ul><li>4<ul><li>5<ul><li>6</li></ul></li></ul></li></ul></li></ul></li></ul></li></ul>', (md, doc) => { for (const d of '123456') assert.ok(doc.textContent.includes(d), `the words of level ${d} stay`); let depth = 0; const walk = (n, d) => { if (n.type.name === 'bullet_list') depth = Math.max(depth, d + 1); n.forEach((c) => walk(c, n.type.name === 'bullet_list' ? d + 1 : d)); }; walk(doc, 0); assert.ok(depth <= 4, `depth ${depth}`); }],
];

const browser = await chromium.launch();
let passed = 0;
const fails = [];
try {
  const page = await browser.newPage();
  await page.setContent('<!doctype html><html><body></body></html>');
  await page.addScriptTag({ content: `${pmCode}\n${libs}\nwindow.__clip = (html) => dlClipMarkdown(DlPM, html, window);` });
  for (const [name, html, check] of CASES) {
    try {
      const out = await page.evaluate((h) => window.__clip(h), html);
      if (check === null) { assert.ok(out === null || out.structured === false, `expected no structure, got ${JSON.stringify(out)}`); passed += 1; continue; }
      assert.ok(out && out.structured && out.markdown, `expected structure, got ${JSON.stringify(out)}`);
      const doc = L.dlRichRead(PM, out.markdown, lex).doc;
      check(out.markdown, doc);
      assert.equal(L.dlRichSerialise(PM, doc).replace(/\n+$/, ''), out.markdown, 'what is written reads back as the same Markdown');
      passed += 1;
    } catch (err) { fails.push(`${name}: ${err.message.split('\n').slice(0, 3).join(' | ')}`); }
  }
  // the limits: HTML too big, no HTML, no DOM parser
  try {
    assert.equal(await page.evaluate(() => dlClipMarkdown(DlPM, '<b>x</b>'.repeat(600000), window)), null, 'over the size limit');
    assert.equal(await page.evaluate(() => dlClipMarkdown(DlPM, '', window)), null);
    assert.equal(await page.evaluate(() => dlClipMarkdown(DlPM, '<b>x</b>', {})), null, 'no DOMParser');
    passed += 1;
  } catch (err) { fails.push(`limits: ${err.message}`); }
} finally { await browser.close(); }

// the wiring, read as source
const rich = fs.readFileSync(path.join(src, 'documents-lib-p-rich-editor.js'), 'utf8');
const box = fs.readFileSync(path.join(src, 'documents-lib-k-editor.js'), 'utf8');
try {
  assert.ok(rich.includes('dlRichClipMarkdown(PM, e.clipboardData, doc)') && rich.includes('v.state.selection.$from.parent.type.spec.code'), 'the rich editor pastes structure, but never into a code block');
  assert.ok(rich.includes('insert((!inCode && dlRichClipMarkdown'), 'through the same insert (the one gate, the size limit)');
  assert.ok(box.includes('dlClipMarkdown(opts.PM') && box.includes("'insertText'"), 'the Markdown box takes the same Markdown, keeping its undo');
  passed += 1;
} catch (err) { fails.push(`wiring: ${err.message}`); }

if (fails.length) { console.log(fails.map((f) => `FAIL ${f}`).join('\n')); process.exit(1); }
console.log(`documents clip html: ${passed} tests passed (in Chromium)`);
