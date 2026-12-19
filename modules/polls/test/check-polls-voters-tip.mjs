// check-polls-voters-tip.mjs: who voted for a choice is said once, by the shared tooltip (data-tip), and a choice nobody can vote
// in is reachable by Tab. The stylesheet no longer writes the voters out a second time under a focused choice.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const css = read('modules/polls/src/polls.css');
const js = read('modules/polls/src/polls.js');
let n = 0;
const test = (name, fn) => { try { fn(); n += 1; } catch (e) { console.error('FAIL', name, '\n ', e.message); process.exitCode = 1; } };

test('the stylesheet writes no voters of its own (generated content from data-voters)', () => {
  assert.ok(!/attr\(\s*data-voters\s*\)/.test(css), 'polls.css writes the voters out under a focused choice, which the tooltip already says');
  assert.ok(!/content:\s*["']Voted by/.test(css), 'polls.css writes "Voted by" itself');
});

test('the tooltip carries who voted, and a choice nobody can vote in has a tab stop and the same words as its name', () => {
  assert.ok(/dataset\.tip\s*=\s*parts\.join/.test(js), 'a choice no longer gets its data-tip');
  assert.ok(/parts\.push\(el\.dataset\.full, `Voted by \$\{el\.dataset\.voters\}`\)/.test(js), 'the tip no longer says the name and who voted');
  // The tip sits on the choice, not above it, where it hid the choice before (#1777); the shared tooltip knows the place.
  assert.ok(/dataset\.tipPlace\s*=\s*'over'/.test(js), 'a choice no longer asks for its tooltip on itself');
  assert.ok(/data-tip-place[\s\S]{0,40}over/.test(fs.readFileSync(new URL('../../../public/tooltip.js', import.meta.url), 'utf8')), 'the shared tooltip lost the over place');
  assert.ok(/el\.tabIndex\s*=\s*0/.test(js), 'a choice nobody can vote in has no tab stop');
  assert.ok(/aria-label[\s\S]{0,300}Voted by/.test(js), 'a choice nobody can vote in no longer names its voters to a screen reader');
});

if (!process.exitCode) console.log(`check-polls-voters-tip: OK (${n} cases)`);
