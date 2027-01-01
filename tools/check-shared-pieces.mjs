#!/usr/bin/env node
// Drift guard: shared pieces are mandatory (CLAUDE.md, "Shared pieces are mandatory", Thomas, 2026-12-23).
// Where the product has a shared piece (colour picker, menu, dialog, search field, date picker, tooltip), a page or module does
// not draw its own. This check finds the common hand-made copies in .js and .html under public/ and modules/*/src/ (not
// public/design-system, which shows specimens). check-no-colour-input.mjs already covers the native colour input; not repeated.
//
// Rules (the key in tools/check-shared-pieces-allow.json is the rule name):
//   colour-swatch   a class token sdk-swatch or <name>-grid-swatch outside public/sdk/ (a hand-made colour grid).
//   menu-role       role="menu" / "menuitem" outside the shared menu files.
//   popup-role      role="dialog" / "listbox" / "alertdialog" on something that is not a <dialog>.
//   dialog-shell    a <dialog> whose class list has none of sdk-editor, sdk-dialog-confirm, sdk-dialog-pick.
//   native-dialog   window.alert( / confirm( / prompt( or a bare alert( / confirm( / prompt( call.
//   search-bare     type="search" not inside .sdk-search.
//   find-bar        role="search" outside module-frame.js and public/sdk/host.js.
//   native-date     type="date" / "time" in a file that never calls datePicker( or timeField(.
//   icon-grid       the class icon-grid (a hand-made icon picker; use iconPicker or openIconPicker, public/icon-picker.js).
//   radiogroup-bare role="radiogroup" on something that is not an mf-switch, sdk-choice-list, sdk-people or the icon picker's sdk-icon-grid.
//   tooltip-title   a title= attribute (or .title = / setAttribute('title')) on a drawn element; use data-tip.
// Today's offenders are recorded per file in tools/check-shared-pieces-allow.json (counts that may only fall; `reasons` holds the
// deliberate ones). The check passes while no count is higher, and fails on a higher count or a new file or key.
//   node tools/check-shared-pieces.mjs                      the check
//   node tools/check-shared-pieces.mjs --list               every hit with its line
//   node tools/check-shared-pieces.mjs --update             lower the allow-list to today's counts (never raises)
//   node tools/check-shared-pieces.mjs --update --force-raise   also allow raising (how it was first made)
import assert from 'node:assert/strict';
import { collectFiles, Tally, runRatchet, summary } from './lib/drift.mjs';

const USE = {
  'colour-swatch': 'use the shared colour picker: window.hostColour (pages) or host.ui.colorPicker (modules), not a swatch grid of your own',
  'menu-role': 'use the shared menu: host.menu.show or openHostMenu (public/host-menu.js), not your own role="menu"',
  'popup-role': 'use a shared dialog: dialog.sdk-editor, public/confirm.js, public/prompt.js or public/pick-window.js (or host.menu.show for a list), not a role="dialog" or "listbox" of your own',
  'dialog-shell': 'give the <dialog> a shared skin: sdk-editor, sdk-dialog-confirm or sdk-dialog-pick (public/confirm.js, prompt.js, pick-window.js)',
  'native-dialog': 'use public/confirm.js, public/prompt.js or public/pick-window.js (host.ui.confirm / host.ui.prompt in modules), not the browser alert, confirm or prompt',
  'search-bare': 'use the shared search field, .sdk-search, not a bare type="search" input',
  'find-bar': 'use the shared search field (.sdk-search) or the module frame\'s find bar (public/module-frame.js), not your own role="search"',
  'native-date': 'use host.ui.datePicker (and host.ui.timeField for a time), not a native date or time input',
  'icon-grid': 'use the one shared icon picker (iconPicker or openIconPicker, public/icon-picker.js); do not draw a new icon grid',
  'radiogroup-bare': 'use an mf-switch, sdk-choice-list, sdk-people or the icon picker (host.ui.viewSwitch, the shared choice list, public/icon-picker.js), not your own role="radiogroup"',
  'tooltip-title': 'use data-tip for a tooltip, not title= (the browser\'s own tooltip)',
};
const RULE = 'CLAUDE.md, "Shared pieces are mandatory" (Thomas, 2026-12-23)';

const MENU_FILES = new Set(['public/host-menu.js', 'public/menu-flyout.js', 'public/sdk/host.js']);
const DIALOG_FILES = new Set(['public/confirm.js', 'public/prompt.js', 'public/pick-window.js', 'public/sdk/host.js']);
const PICK_FILES = new Set(['public/mentions.js']); // the @ list of Chat and comments: a listbox beside a text box, never a dialog
const FIND_FILES = new Set(['public/module-frame.js', 'public/sdk/host.js']);

// Blank out comments, keeping every newline, so a rule is not tripped by prose and line numbers stay right.
function stripComments(text, kind) {
  if (kind === 'css') return text;
  let out = text.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '));
  out = out.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  if (kind === 'js') out = out.replace(/(^|[^:\\'"`\w])\/\/[^\n]*/g, (m, a) => a + ' '.repeat(m.length - a.length));
  return out;
}

const moduleOf = (rel) => (/^modules\/([^/]+)\//.exec(rel) || [])[1] || rel;
const lineAt = (text, i) => text.slice(0, i).split('\n').length;
// The tags of the text: { name, attrs, at }. An attribute may be split over lines; `>` inside ${...} is not told apart.
function* tags(text) {
  for (const m of text.matchAll(/<([a-zA-Z][\w-]*)((?:[^<>"'`]|"[^"]*"|'[^']*')*)>/g)) yield { name: m[1].toLowerCase(), attrs: m[2], at: m.index };
}
const classOf = (attrs) => (/\bclass(?:Name)?\s*=\s*\\?["']?([^"'>]*)/.exec(attrs) || [])[1] || '';
const hasAttr = (attrs, name, valueRe) => new RegExp(`(?:^|[\\s"'])${name}\\s*=\\s*\\\\?["']?(?:${valueRe})`, 'i').test(attrs);
const near = (text, i, before, after) => text.slice(Math.max(0, i - before), i + after);

// All hits of one file: [{ key, line }].
export function scanFile({ rel, kind, text: raw }, ctx = {}) {
  const text = stripComments(raw, kind);
  const hits = [];
  const hit = (key, i) => hits.push({ key, line: lineAt(text, i) });
  const isJs = kind === 'js';

  // colour-swatch
  if (!rel.startsWith('public/sdk/')) {
    for (const m of text.matchAll(/(?<![\w-])(?:sdk-swatch|[a-z]+-grid-swatch)(?![\w-])/g)) hit('colour-swatch', m.index);
  }

  // menu-role
  if (!MENU_FILES.has(rel)) {
    for (const m of text.matchAll(/(?<!\[)\brole\s*[=:]\s*\\?["'`]menu(?:item\w*|bar)?\\?["'`]|setAttribute\(\s*["']role["']\s*,\s*["']menu\w*["']/g)) hit('menu-role', m.index);
  }

  // popup-role: on a tag that is not <dialog>, or set from script
  if (!DIALOG_FILES.has(rel)) {
    for (const t of tags(text)) {
      if (t.name !== 'dialog' && hasAttr(t.attrs, 'role', 'dialog|listbox|alertdialog')) hit('popup-role', t.at);
    }
    if (isJs) {
      for (const m of text.matchAll(/(?:\.role\s*=\s*|setAttribute\(\s*["']role["']\s*,\s*)["'](?:dialog|listbox|alertdialog)["']/g)) {
        if (PICK_FILES.has(rel) && m[0].includes('listbox')) continue;
        // setting it on a <dialog> element made in the same few lines is a dialog; anything else is a popup of its own
        if (!/["']dialog["']/.test(near(text, m.index, 300, 0))) hit('popup-role', m.index);
      }
    }
  }

  // dialog-shell
  const SKIN = /\bsdk-(?:editor|dialog-confirm|dialog-pick)\b/;
  if (!DIALOG_FILES.has(rel)) {
    for (const t of tags(text)) if (t.name === 'dialog' && !SKIN.test(classOf(t.attrs))) hit('dialog-shell', t.at);
    if (isJs) {
      for (const m of text.matchAll(/createElement\(\s*["']dialog["']\s*\)/g)) {
        if (!SKIN.test(near(text, m.index, 0, 400))) hit('dialog-shell', m.index);
      }
    }
  }

  // native-dialog
  if (!DIALOG_FILES.has(rel) && isJs) {
    for (const m of text.matchAll(/\bwindow\.(?:alert|confirm|prompt)\s*\(|(?<![\w$.])(?:alert|confirm|prompt)\s*\(/g)) {
      if (/\b(?:function|async|get|set)\s+$/.test(text.slice(Math.max(0, m.index - 12), m.index))) continue; // a definition
      hit('native-dialog', m.index);
    }
  }

  // search-bare
  for (const m of text.matchAll(/\btype\s*=\s*\\?["']?search\b|\.type\s*=\s*["']search["']|setAttribute\(\s*["']type["']\s*,\s*["']search["']/g)) {
    if (!/\bsdk-search\b/.test(near(text, m.index, 300, 200))) hit('search-bare', m.index);
  }

  // find-bar
  if (!FIND_FILES.has(rel)) {
    for (const m of text.matchAll(/\brole\s*[=:]\s*\\?["'`]search\\?["'`]|setAttribute\(\s*["']role["']\s*,\s*["']search["']/g)) hit('find-bar', m.index);
  }

  // native-date
  // a module's page (html) is wired by its own script, so the module's other files count as the same file
  if (!/\b(?:datePicker|timeField)\s*\(/.test(text) && !ctx.pickerModules?.has(moduleOf(rel))) {
    for (const m of text.matchAll(/\btype\s*=\s*\\?["']?(?:date|time)\b|\.type\s*=\s*["'](?:date|time)["']|setAttribute\(\s*["']type["']\s*,\s*["'](?:date|time)["']/g)) hit('native-date', m.index);
  }

  // icon-grid
  for (const m of text.matchAll(/(?<![\w-])icon-grid(?![\w-])/g)) hit('icon-grid', m.index);

  // radiogroup-bare
  // public/sdk/ builds the shared pieces themselves (the colour picker's swatches are a radiogroup), so it is not held to this
  const GROUP = /\b(?:mf-switch|sdk-choice-list|sdk-people|sdk-icon-grid)\b/;
  for (const t of rel.startsWith('public/sdk/') ? [] : tags(text)) {
    // the group class may sit on the element or on the child that holds the buttons
    if (hasAttr(t.attrs, 'role', 'radiogroup') && !GROUP.test(classOf(t.attrs)) && !GROUP.test(text.slice(t.at, t.at + t.attrs.length + 300).split('</div>')[0])) hit('radiogroup-bare', t.at);
  }
  if (isJs && !rel.startsWith('public/sdk/')) {
    for (const m of text.matchAll(/(?:\.role\s*=\s*|setAttribute\(\s*["']role["']\s*,\s*)["']radiogroup["']/g)) {
      if (!GROUP.test(near(text, m.index, 300, 300))) hit('radiogroup-bare', m.index);
    }
  }

  // tooltip-title
  for (const t of tags(text)) {
    if (!['iframe', 'svg', 'abbr', 'title'].includes(t.name) && hasAttr(t.attrs, 'title', '')) hit('tooltip-title', t.at);
  }
  if (isJs) {
    for (const m of text.matchAll(/([\w$.\]\)]*?)\.title\s*=(?!=)|(\w[\w$.]*)\.setAttribute\(\s*["']title["']/g)) {
      const receiver = m[1] ?? m[2] ?? '';
      if (/^(?:document|doc|D|iframe|frame|[\w$.]*(?:Frame|frame|iframe|\.document))$/.test(receiver)) continue;
      if (m[1] !== undefined && !isElement(text, m.index, receiver)) continue;
      hit('tooltip-title', m.index);
    }
  }
  return hits;
}

// `.title =` on plain data (a task, a patch, a draft) is not a tooltip. A receiver counts as an element when it is not a plain name
// (a call or index result), is named like one, or was last assigned from a call that makes or finds an element.
const ELEMENT_NAME = /(?:el|elem|btn|button|node|row|chip|tab|link|a|b|input|label|span|div|img|icon|cell|tile|head|header|li|opt|option|swatch|handle|pill|mark|trigger|toggle|close|remove|menu|bar|badge|logo|star|dot|thumb|avatar|face|vol|whoami|holder|side|call|share|mini|wrap|enter|go|keep|count|dv|pen|fix|open|grip|tag|statusClose|[A-Za-z]+(?:Button|Chip|Btn|Input|Link|Row|Tab|El))$/;
const MAKES_ELEMENT = /createElement|querySelector|getElementById|\$\(|\bmake\(|\bel\(|\bh\(|\.closest\(|cloneNode|\bclone\(|\.firstElementChild|\.lastElementChild|\.children|\.parentElement|ElementSibling|\bslot\(|\bdoc\.\w+\(/;
function isElement(text, at, receiver) {
  if (!/^[A-Za-z_$][\w$.]*$/.test(receiver)) return true;
  if (ELEMENT_NAME.test(receiver.split('.').pop())) return true;
  const esc = receiver.replace(/[$.]/g, '\\$&');
  const before = text.slice(Math.max(0, at - 6000), at);
  const last = [...before.matchAll(new RegExp(`(?:^|[^\\w$.])${esc}\\s*=(?!=)([^;\\n]*)`, 'g'))].pop();
  return !!last && MAKES_ELEMENT.test(last[1]);
}

// Self-tests: a fixture each rule must flag and one it must pass.
function selfTest() {
  const js = (text, rel = 'public/x.js') => scanFile({ rel, kind: 'js', text }).map((h) => h.key);
  const html = (text, rel = 'public/x.html') => scanFile({ rel, kind: 'html', text }).map((h) => h.key);
  const cases = [
    ['colour-swatch', js(`d.className = 'wb-grid-swatch';`), js(`d.className = 'swatch';`)],
    ['colour-swatch', js(`b.classList.add('sdk-swatch')`), js(`b.classList.add('sdk-swatch')`, 'public/sdk/colour.js')],
    ['menu-role', html(`<div role="menu"></div>`), js(`el.closest('[role="menu"], [role="menuitem"]')`)],
    ['menu-role', js(`m.setAttribute('role', 'menuitem')`), js(`m.setAttribute('role', 'menuitem')`, 'public/host-menu.js')],
    ['popup-role', html(`<div role="dialog"></div>`), html(`<dialog role="dialog"></dialog>`)],
    ['popup-role', js(`const p = document.createElement('div'); p.setAttribute('role', 'listbox');`), js(`const d = make(doc, 'dialog', 'x'); d.setAttribute('role', 'alertdialog');`)],
    ['popup-role', js(`m.setAttribute('role', 'dialog')`, 'public/mentions.js'), js(`m.setAttribute('role', 'listbox')`, 'public/mentions.js')],
    ['dialog-shell', html(`<dialog class="mine"></dialog>`), html(`<dialog class="sdk-editor mine"></dialog>`)],
    ['dialog-shell', js(`const d = document.createElement('dialog'); d.className = 'x';`), js(`const d = document.createElement('dialog'); d.className = 'sdk-dialog-pick';`)],
    ['native-dialog', js(`if (!window.confirm('Sure?')) return;`), js(`const ok = await hostConfirm('Sure?'); function confirm(x) {}`)],
    ['native-dialog', js(`alert('hi')`), js(`obj.alert('hi'); // alert('x')`)],
    ['search-bare', html(`<input type="search">`), html(`<div class="sdk-search"><input type="search"></div>`)],
    ['find-bar', html(`<div role="search"></div>`), html(`<div role="search"></div>`, 'public/module-frame.js')],
    ['native-date', html(`<input type="date">`), html(`<input type="date"> <script>host.ui.datePicker(x)</script>`)],
    ['native-date', scanFile({ rel: 'modules/a/src/a.html', kind: 'html', text: '<input type="time">' }).map((h) => h.key), scanFile({ rel: 'modules/a/src/a.html', kind: 'html', text: '<input type="time">' }, { pickerModules: new Set(['a']) }).map((h) => h.key)],
    ['icon-grid', js(`el.className = 'icon-grid'`), js(`el.className = 'icon-grid-shared-picker-x'`)],
    ['radiogroup-bare', html(`<div role="radiogroup"></div>`), html(`<div class="mf-switch" role="radiogroup"></div>`)],
    ['radiogroup-bare', js(`g.className = 'tiles'; g.setAttribute('role', 'radiogroup');`), js(`g.className = 'sdk-icon-grid'; g.setAttribute('role', 'radiogroup');`)],
    ['radiogroup-bare', html(`<div role="radiogroup"><div class="sdk-people"></div></div>`).concat(html(`<div role="radiogroup"></div>`)), html(`<div role="radiogroup"><div class="sdk-people"></div></div>`)],
    ['tooltip-title', html(`<button title="Close">x</button>`), html(`<iframe title="Map"></iframe><svg><title>x</title></svg><button data-tip="Close">x</button>`)],
    ['tooltip-title', js(`btn.title = 'Close';`), js(`document.title = 'x'; task.title = 'x'; const next = {}; next.title = 'x'; win.document.title = 'x'; const t = '<title>x</title>';`)],
    ['tooltip-title', js(`b.setAttribute('title', 'Close')`), js(`iframe.setAttribute('title', 'Map')`)],
  ];
  cases.forEach(([key, bad, good], i) => {
    assert.ok(bad.includes(key), `self-test ${i}: a ${key} fixture was not flagged (${bad.join(',') || 'nothing'})`);
    assert.ok(!good.includes(key), `self-test ${i}: a clean ${key} fixture was flagged`);
  });
}

selfTest();

const argv = process.argv.slice(2);
const tally = new Tally();
const all = [];
const files = collectFiles(/\.(js|html)$/);
const pickerModules = new Set(files.filter((f) => /\b(?:datePicker|timeField)\s*\(/.test(f.text)).map((f) => moduleOf(f.rel)));
for (const file of files) {
  for (const h of scanFile(file, { pickerModules })) { tally.add(file.rel, h.key, h.line); all.push(`${file.rel}:${h.line}  ${h.key}`); }
}
if (argv.includes('--list')) { console.log(all.join('\n')); }

const keyHelp = (r) => Object.entries(USE).map(([k, v]) => `    ${k}: ${v}`).join('\n');
const before = console.error;
console.error = (...a) => {
  before(...a);
  if (String(a[0]).includes('FAIL')) before(`  What to use instead:\n${keyHelp()}\n  The rule: ${RULE}.`);
};

runRatchet({
  name: 'check-shared-pieces',
  allowFile: 'check-shared-pieces-allow.json',
  about: 'check-shared-pieces: hand-made copies of shared pieces (colour grids, menus, dialogs, native alert/confirm, search fields, date inputs, icon grids, radiogroups, title= tooltips), per file and rule. Counts may only fall; lower them with: node tools/check-shared-pieces.mjs --update. Deliberate exceptions carry a reason.',
  tally,
  unit: 'hand-made copies of shared pieces',
  extraReport: [...summary(tally, 'rule')],
});
