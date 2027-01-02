// The guest door (documentation/plans/plan-access-bundle.md, step 4): a person who presses "Continue as guest" types a
// name and is a guest for GUEST_SESSION_HOURS, with no account. Nothing here reads a request or the store; the routes
// and the one resolver (guestOf in server/index.js) hand in what they need.
//
//   The session    a `guest_session` cookie: { i: guest id, n: name, s: environment slug, v: the texts' versions agreed
//                  to, e: the environment's guestEpoch, t: issued at }, HMAC-signed with a key made from the
//                  environment's own session secret (a different key from the account session's), so it never reads as
//                  one and never works at another environment. Ended by: the hours running out, raising guestEpoch, a
//                  new text version (the agreement gate), the host turning the door off, DELETE.
//   The register   who is here now (seen in the last 15 minutes), for the environment's cap (GUESTS_PER_ENVIRONMENT); the
//                  space's cap (GUESTS_PER_SPACE) is read from the live register, which marks guests. In memory:
//                  a restart forgets it, and a session still in date is counted again when it next asks.
//   The limits     GUEST_SESSION_HOURS, GUEST_DOOR_PER_ADDRESS, GUESTS_PER_SPACE, GUESTS_PER_ENVIRONMENT (readLimits).
'use strict';

const crypto = require('crypto');
const { sameBytes } = require('./same-bytes');

const COOKIE = 'guest_session';
const ACTIVE_MS = 15 * 60000;
const WINDOW_MS = 15 * 60000;
const GUEST_ID_RE = /^guest-[A-Za-z0-9_-]{4,40}$/;

const whole = (value, fallback) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : fallback;
};

// The limits, from the environment variables, at the decided defaults.
function readLimits(env = process.env) {
  return {
    hours: whole(env.GUEST_SESSION_HOURS, 24),
    perAddress: whole(env.GUEST_DOOR_PER_ADDRESS, 5),
    perSpace: whole(env.GUESTS_PER_SPACE, 10),
    perEnvironment: whole(env.GUESTS_PER_ENVIRONMENT, 50),
  };
}

const sign = (secret, payload) => crypto.createHmac('sha256', crypto.createHmac('sha256', String(secret)).update('guest-session').digest()).update(payload).digest('base64url');

// `adult`: they said they are 18 or over (asked only with PARENT_CONSENT; plan-minors.md): that answer and never a date.
function issue(secret, { slug = '', id, name, versions = {}, epoch = 0, adult = false, at = Date.now() }) {
  const payload = Buffer.from(JSON.stringify({ i: id, n: name, s: slug || '', v: versions, e: epoch, t: at, ...(adult ? { a: 1 } : {}) })).toString('base64url');
  return `${payload}.${sign(secret, payload)}`;
}

// { id, name, versions, adult, at } from a token for this environment, in date and of this epoch, or null.
function read(secret, token, { slug = '', epoch = 0, hours = 24, now = Date.now() } = {}) {
  if (typeof token !== 'string' || token.length > 1500) return null;
  const dot = token.indexOf('.');
  if (dot < 0 || token.indexOf('.', dot + 1) >= 0) return null;
  const payload = token.slice(0, dot);
  if (!sameBytes(token.slice(dot + 1), sign(secret, payload))) return null;
  let d;
  try { d = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); } catch { return null; }
  if (!d || typeof d.i !== 'string' || !GUEST_ID_RE.test(d.i) || typeof d.n !== 'string' || !d.n) return null;
  if (d.s !== (slug || '') || d.e !== epoch || typeof d.t !== 'number' || d.t > now + 60000 || now - d.t >= hours * 3600000) return null;
  return { id: d.i, name: d.n, versions: d.v && typeof d.v === 'object' && !Array.isArray(d.v) ? d.v : {}, adult: d.a === 1, at: d.t };
}

// Who is here: id -> { name, seen }. (How many are in one space is the live register's: server/live.js marks guests.)
class GuestRegister {
  constructor({ activeMs = ACTIVE_MS } = {}) {
    this.activeMs = activeMs;
    this.guests = new Map();
  }

  prune(now = Date.now()) {
    for (const [id, g] of this.guests) if (now - g.seen > this.activeMs) this.guests.delete(id);
  }

  touch(id, name, now = Date.now()) {
    this.prune(now);
    const g = this.guests.get(id);
    if (g) g.seen = now;
    else this.guests.set(id, { name, seen: now });
  }

  end(id) { this.guests.delete(id); }

  inEnvironment(now = Date.now()) { this.prune(now); return this.guests.size; }
}

// Per-address count of new sessions in a window (the door's and the guest link's alike). Bounded in memory.
class NewSessionLimiter {
  constructor(max, windowMs = WINDOW_MS) { this.max = max; this.windowMs = windowMs; this.hits = new Map(); }

  recent(ip, now) { return (this.hits.get(ip) || []).filter((t) => now - t < this.windowMs); }

  blocked(ip, now = Date.now()) { return this.recent(ip, now).length >= this.max; }

  count(ip, now = Date.now()) {
    if (this.hits.size > 5000) for (const [k, v] of this.hits) if (!v.some((t) => now - t < this.windowMs)) this.hits.delete(k);
    if (this.hits.size > 10000) this.hits.delete(this.hits.keys().next().value);
    this.hits.set(ip, [...this.recent(ip, now), now]);
  }
}

// A typed name as compared with the members': case, accents and spacing do not make it another name.
const nameKey = (value) => String(value || '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();

// Letters that pass for a Latin one, folded to it: "letter: its lookalikes" (Cyrillic, Greek, Armenian, Cherokee, Coptic, Lisu,
// small capitals, phonetic letters and Latin ones with a stroke, which taking accents off leaves as they are). NFKC has made
// full-width, circled and mathematical letters plain already; the white-on-black squared and circled ones and the flag letters
// are added by their ranges.
const LOOKALIKES = Object.fromEntries([
  'a:аαɑᴀⱥɐⲁꭺꓮ', 'b:вƀɓʙꓐ', 'c:сϲȼᴄⲥꓚ', 'd:ԁđɖɗᴅꭰꓓ', 'e:еєεɛǝəɇᴇҽⲉꭼꓰ', 'f:ƒꞙꓝ', 'g:ɡցǥɠɢԍᶃꮐꓖ', 'h:һнħɦʜꓧ', 'i:іιıɨɩɪꭵꓲ', 'j:јɉʝᴊꓙ',
  'k:кκƙⱪᴋⲕꓗ', 'l:łɫɭʟӏꓡ', 'm:мɱᴍⲙꓟ', 'n:пηոŋɲɳƞɴռⲛꓠ', 'o:оοօøɵөᴏⲟꓳ', 'p:рρᵽƥᴘⲣꓑ', 'q:ԛɋʠ', 'r:гɍɾʀꭱꓣ', 's:ѕʂꜱꓢ', 't:тτŧƭʈⱦᴛեⲧꭲꓔ',
  'u:υսʉʋᴜꓴ', 'v:νѵᴠꓦ', 'w:ԝѡⱳᴡɯꓪ', 'x:хχⲭꓫ', 'y:уүγɏƴʏꓬ', 'z:ƶʐᴢꓜ',
].flatMap((row) => [...row.slice(2)].map((c) => [c, row[0]]))
  .concat([0x1F130, 0x1F150, 0x1F170, 0x1F1E6].flatMap((at) => Array.from({ length: 26 }, (_, n) => [String.fromCodePoint(at + n), String.fromCharCode(97 + n)]))));
// A name compared with another for lookalikes: NFKC (full-width becomes plain), lowercase, lookalikes folded.
const nameSkeleton = (value) => [...nameKey(value)].map((c) => LOOKALIKES[c] || c).join('');
// True when a name has Latin letters and also letters of a script that has Latin lookalikes (a single script is fine).
const mixesScripts = (value) => {
  const s = String(value || '').normalize('NFKC');
  return /\p{Script=Latin}/u.test(s) && /[\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}\p{Script=Cherokee}\p{Script=Coptic}\p{Script=Georgian}\p{Script=Lisu}]/u.test(s);
};

// The mark a guest's name carries ("Thomas (Guest)"): the word for guest in this environment's template, capitalised, in
// round brackets. A typed name that already ends in the mark (the word or "guest", any case) is taken without it, so the
// mark is never doubled.
const escapeRe = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Text as a name may hold it: a line break or a tab is a space; control, format, private and lone half characters, and every one
// that draws nothing (zero-width marks, the blank Braille cell, the Hangul fillers) are taken out. An emoji keeps the mark that
// makes it one (U+FE0F after it).
const HIDDEN = /(?!\uFE0F)[\p{Cc}\p{Cf}\p{Co}\p{Cs}\p{Default_Ignorable_Code_Point}\u2800\uFFFC]|(?<![\p{Extended_Pictographic}#*0-9])\uFE0F/gu;
const stripHidden = (value) => String(value ?? '').replace(/[\t\r\n\u2028\u2029]+/gu, ' ').replace(HIDDEN, '');
const markPattern = (word) => new RegExp(`\\(\\s*(?:guest|${escapeRe(word || 'guest')})\\s*\\)\\s*$`, 'iu');
const guestMark = (word) => { const w = String(word || 'guest'); return `(${w.charAt(0).toUpperCase()}${w.slice(1)})`; };
// A name read the way a person sees it: invisible and direction characters gone, full-width forms made plain
// (NFKC: "（Ｇｕｅｓｔ）" reads as "(Guest)").
const seen = (name) => stripHidden(name || '').normalize('NFKC');
// True when `name` ends in the guest mark, as a person may not be called (a member's display name).
const endsWithGuestMark = (name, word) => markPattern(word).test(seen(name).trim());
// The words a person's name may not carry, so nobody's name reads as an agent's or as the activity list's own sentence
// (plan-agent-access.md): the agent mark "(agent)" on its end, and ", carried out by". Read as a person sees it, with
// lookalike letters folded (Cyrillic 'а' for 'a') and any whitespace as one space.
// "(set-up agent)" too, the set-up agent's mark (plan-admin-agent.md, decision 2).
// "(Thomas's agent)" and "(Thomas's set-up agent)" too, whoever they name (plan-agent-owners.md, choice 20).
// A mark reads as one in any brackets, closed or not, with any accents, and with anything written after it.
const agentMarkIn = /\(\s*(?:set[^\p{L}\p{N}]*up[^\p{L}\p{N}]+)?agent[^\p{L}\p{N}]*(?:\)|$)/u;
const setupMarkIn = /\(\s*set[^\p{L}\p{N}]*up[^\p{L}\p{N}]+agent[^\p{L}\p{N}]*(?:\)|$)/u;
// A person's agent mark is the possessive before "agent", with or without brackets, anywhere in the name: "Bob's agent",
// "James' agent", "Bob's set-up agent"; a double quote in its place too (a curly one is a bracket by then). "It's Agent Ana" and
// the like are not one: there the "'s" is "is".
const personsAgentIn = /(?:(?<!(?<![\p{L}\p{N}])(?:it|he|she|that|there|here|what|who|where|how|let))'[^\p{L}\p{N}]*s|\p{L}["()]+s|s')[^\p{L}\p{N}]*(?:set[^\p{L}\p{N}]*up[^\p{L}\p{N}]*)?agent(?!\p{L})/u;
const carriedWords = /carried\s+out\s+by/u;
// Every mark that reads as an apostrophe, as a plain one: before NFKC, which would take some of them apart.
const APOSTROPHES = /[\u0060\u00B4\u02B9\u02BB-\u02BF\u02C8\u02CA-\u02CC\u02EE\u0384\u055A\u05F3\u07F4\u07F5\u1FBD\u1FBF\u1FEF\u1FFD\u1FFE\u2018-\u201B\u2032\u2035\u275B\u275C\uA78B\uA78C\uFF07\uFF40]/gu;
const plainMarks = (text) => text.normalize('NFD').replace(/\p{M}+/gu, '').replace(/[<\p{Ps}\p{Pi}]/gu, '(').replace(/[>\p{Pe}\p{Pf}]/gu, ')');
// An accent left on its own where the apostrophe of "s agent" would be, and dashes inside the word "agent".
const ACCENT_APOSTROPHE = /[\u0300\u0301\u0313\u0315\u0341](?=s[^\p{L}\p{N}]*(?:set[^\p{L}\p{N}]*up[^\p{L}\p{N}]*)?agent)/giu;
const sees = (name) => nameSkeleton(plainMarks(seen(stripHidden(name || '').replace(APOSTROPHES, "'")).replace(ACCENT_APOSTROPHE, "'")).replace(/\s+/gu, ' '))
  .replace(/a\p{Pd}?g\p{Pd}?e\p{Pd}?n\p{Pd}?t/gu, 'agent');
// Written without its apostrophe, in brackets, it is one only when the words before "agent" are the name of someone here with an s
// ("(Bobs agent)" where there is a Bob, "(James agent)" where there is a James), so "(sales agent)" and "(press agent)" are names.
// `people()`: the names of the people here, asked for only then.
function bareAgentMark(text, people) {
  const found = /\((?<whose>.*\p{L})[^\p{L}\p{N}]+agent(?!\p{L})/u.exec(text);
  if (!found) return false;
  const before = ` ${found.groups.whose.replace(/[^\p{L}\p{N}]+/gu, ' ').trim()}`.replace(/ set ?up$/u, ''); // "(Bobs set-up agent)" too
  return people().some((name) => {
    const plain = sees(name).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    return [plain, plain.split(' ')[0]].some((n) => n && (before.endsWith(` ${n}s`) || (n.endsWith('s') && before.endsWith(` ${n}`))));
  });
}
const hasPersonsAgentMark = (name, people = () => []) => { const text = sees(name).trim(); return personsAgentIn.test(text) || bareAgentMark(text, people); };
const endsWithAgentMark = (name) => agentMarkIn.test(sees(name).trim()) || hasPersonsAgentMark(name);
const endsWithSetupMark = (name) => setupMarkIn.test(sees(name).trim());
const hasCarriedWords = (name) => carriedWords.test(sees(name));
// The typed name without any guest mark on its end (in any bracket form: the mark holds no other bracket, so the last
// opening one starts it).
function stripGuestMark(typed, word) {
  let out = stripHidden(typed || '').trim();
  for (let i = 0; i < 5 && endsWithGuestMark(out, word); i += 1) {
    const open = Math.max(out.lastIndexOf('('), out.lastIndexOf('\uFF08'), out.lastIndexOf('\uFE59'));
    if (open < 0) break;
    out = out.slice(0, open).trim();
  }
  return out;
}
// The name as kept and shown everywhere: the typed name and the mark once.
const markedGuestName = (typed, word) => `${stripGuestMark(typed, word)} ${guestMark(word)}`;

module.exports = { endsWithAgentMark, hasPersonsAgentMark, endsWithSetupMark, hasCarriedWords, endsWithGuestMark, stripGuestMark, markedGuestName, guestMark, nameSkeleton, stripHidden, mixesScripts, COOKIE, ACTIVE_MS, WINDOW_MS, GUEST_ID_RE, whole, readLimits, issue, read, GuestRegister, NewSessionLimiter, nameKey };
