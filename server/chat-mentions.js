'use strict';

// Who a Chat message names (GitHub #2304). Pure: it reads nothing and tells nobody. server/index.js says who may be named and
// who is told (tellChatPeople); server/chat-history.js keeps what these answer on the message, as `mentions`: [{ key, who }].
//
// A mention is an account's key and the name as it stands in the words: "@Mia Alvarez". A key whose name is not in the words is
// no mention, so nobody is told of a message that does not show it. EVERYONE, "@everyone", is every member of the space, and can
// never be an account's key (those hold letters and digits only). Nobody else is named by that word (saysEveryone).
const { cleanMentions } = require('./comments');
const { nameSkeleton, stripHidden } = require('./guest-door');

const EVERYONE = '@everyone';
const MAX_MENTIONS = 20;
const MAX_NAME = 40; // as the page writes a name into the words (mentionInsert, public/module-chrome.js)
const KEY_RE = /^[a-z0-9]{4,40}$/;

const mentionName = (name) => String(name || '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME).trim();

// A person whose name reads as "everyone" ("Everyone", lookalike letters, "everyone!"). "@everyone" in the words would look like the
// whole space was called, so that person cannot be named.
const saysEveryone = (name) => nameSkeleton(stripHidden(name)).replace(/[^\p{L}\p{N}]+/gu, '') === 'everyone';

// What a request asks to name: { keys, everyone }, or { error }. Anything that is not a key is left out.
function askedMentions(raw) {
  if (raw === undefined || raw === null) return { keys: [], everyone: false };
  if (!Array.isArray(raw) || raw.length > MAX_MENTIONS + 1) return { error: `A message can mention at most ${MAX_MENTIONS} people.` };
  const { mentions, error } = cleanMentions(raw.filter((k) => k !== EVERYONE));
  return error ? { error: `A message can mention at most ${MAX_MENTIONS} people.` } : { keys: mentions, everyone: raw.includes(EVERYONE) };
}

// Those of `people` ([{ key, who }]) whose "@name" stands in `text`, each once, in the order given. The longest name wins where
// one starts another ("@Mia Alvarez" does not name Mia), and a longer word is not the name.
function mentionsIn(text, people) {
  const list = (Array.isArray(people) ? people : []).filter((p) => p && p.who && (p.key === EVERYONE || !saysEveryone(p.who)));
  if (!list.length) return [];
  const names = [...new Set(list.map((p) => p.who))].sort((a, b) => b.length - a.length);
  const re = new RegExp(`@(${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\p{L}\\p{N}_])`, 'gu');
  const found = new Set([...String(text || '').matchAll(re)].map((m) => m[1]));
  const out = [];
  for (const p of list) if (found.has(p.who) && !out.some((o) => o.key === p.key)) out.push({ key: p.key, who: p.who });
  return out.slice(0, MAX_MENTIONS + 1);
}

// A message's mentions read from disk (a restored copy may be hand-made): the right shape, and in the words.
const storedMentions = (text, value) => mentionsIn(text, (Array.isArray(value) ? value : [])
  .filter((m) => m && typeof m.who === 'string' && (m.key === EVERYONE ? m.who === 'everyone' : typeof m.key === 'string' && KEY_RE.test(m.key)))
  .map((m) => ({ key: m.key, who: mentionName(m.who) })));

const sameMentions = (a, b) => JSON.stringify(a || []) === JSON.stringify(b || []);

module.exports = { EVERYONE, MAX_MENTIONS, mentionName, saysEveryone, askedMentions, mentionsIn, storedMentions, sameMentions };
