// The chat layout options (options-chat-layout.html). One sample conversation, drawn four ways: Today with the markup public/space.js
// writes (frameMessage), and A, B and C on the same classes with .clo-m. You are Mia. Design-process only: nothing here ships and nothing
// is sent; More opens the page's own menu (host-menu.js) to show what lives there, and picking an entry does nothing.
import { openHostMenu } from '/host-menu.js';
import '/tooltip.js';

const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const fa = (n) => `<i class="fa-solid fa-${n} fa-fw" aria-hidden="true"></i>`;
const query = new URLSearchParams(location.search);

// ---- the sample: what the chat holds today (text, a link's preview, a picture, a quote), plus one reaction, which it does not ----
const LINK = `<div class="chat-link" data-tint="blue"><div class="chat-link-text"><a class="chat-link-title" href="https://example.com/">Hotel Avenida Palace</a><p class="chat-link-desc">A grand old hotel by Restauradores Square, with a tiled lobby and a breakfast hall.</p><div class="chat-link-site">${fa('book-open').replace('fa-fw', 'fa-fw chat-link-icon')}<span class="chat-link-site-name">example.com</span><button type="button" class="btn btn-quiet btn-small chat-link-keep">Keep</button></div></div></div>`;
const OBJECT = `<article class="chat-object" data-kind="museum"><h3>Tile Museum</h3><p class="chat-object-meta">Museu Nacional do Azulejo · 2026-10-26 · museum</p><div class="chat-object-keeprow"><button type="button" class="btn btn-quiet btn-small chat-object-keep">Keep</button><span class="chat-object-place"><button type="button" class="btn btn-quiet btn-small chat-object-place-btn"><span>in Itinerary</span>${fa('caret-down')}</button></span></div></article>`;
const SAM = 'Sam Okafor'; const LEE = 'Lee Chen'; const MIA = 'Mia Alvarez';
const TALK = [
  { line: 'Yesterday' },
  { who: SAM, day: 'Oct 14', at: '6:02 PM', html: '<p>Did anyone sort out the hotel?</p>' },
  { who: MIA, day: 'Oct 14', at: '6:05 PM', html: '<p>I think so. Give me a minute.</p>' },
  { who: MIA, day: 'Oct 14', at: '6:08 PM', html: '<p>This one: <a href="https://example.com/">https://example.com/avenida-palace</a></p>', embed: LINK, reacts: [['❤️', 2, 'Heart']] },
  { line: 'Today' },
  { who: SAM, day: 'Oct 15', at: '7:40 AM', html: '<p>Oh, that is lovely.</p>' },
  { who: SAM, day: 'Oct 15', at: '7:41 AM', html: '<p>Is breakfast included?</p>' },
  { who: SAM, day: 'Oct 15', at: '7:43 AM', html: '<p>If it is, I would rather stay there than at the place by the river. It is two minutes from the station, so nobody has to drag a case uphill, and we could walk to dinner on the first night.</p>' },
  { who: LEE, day: 'Oct 15', at: '7:52 AM', quote: [SAM, 'Is breakfast included?'], html: '<p>Yes, until 10:30. I rang them.</p>', reacts: [['👍', 2, 'Thumbs up', true]], open: true },
  { who: MIA, day: 'Oct 15', at: '8:04 AM', html: '<p>Then let us book it. I still need:</p><ul><li>your passport name</li><li><strong>one</strong> or two beds</li><li>who is coming on the Sintra day</li></ul>' },
  { who: LEE, day: 'Oct 15', at: '8:06 AM', html: '<p>One bed for me. Count me in for Sintra.</p>' },
  { who: 'Claude', agent: true, day: 'Oct 15', at: '8:20 AM', html: '<p>I put the hotel on the Itinerary for Sunday.</p>' },
  { opened: 'Thu 9:00 AM', line: 'You opened Chat' },
  { who: LEE, day: 'Oct 15', at: '9:00 AM', pic: true, html: '<img src="options-chat-layout-photo.webp" alt="A street of tiled houses at dusk">' },
  { who: MIA, day: 'Oct 15', at: '9:01 AM', html: '<p>Perfect. Booking it now.</p>' },
];
// The rest a chat must show: the Assistant's question and answer, an answer shared with everyone, not sent, a picture that has gone.
const OTHER = [
  { line: 'Assistant' },
  { who: MIA, day: 'Oct 15', at: '8:30 AM', command: '/ai', only: true, html: '<p>What should we see on the second day?</p>' },
  { who: 'AI', ai: true, only: true, day: 'Oct 15', at: '8:31 AM', html: '<p>Start in the old town:</p>', embed: OBJECT, after: '<p>Book ahead if you can.</p>' },
  { line: 'Discussion' },
  { who: `AI, for ${SAM}`, ai: true, day: 'Oct 15', at: '8:40 AM', shared: true, quote: ['', 'How long is the train to Sintra?'], html: '<p>About 40 minutes from Rossio.</p>' },
  { who: LEE, day: 'Oct 15', at: '8:44 AM', html: '<p class="message-picture-gone">Picture no longer available.</p>' },
  { who: MIA, day: 'Oct 15', at: '8:50 AM', unsent: true, html: '<p>I have the tickets.</p>' },
];

// ---- the parts ----
const initials = (n) => n.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
function portrait(m) {
  if (m.agent) { const i = el('img', 'message-portrait'); i.src = '../assets/images/brand/agent.svg'; i.alt = ''; return i; }
  const p = el('span', 'message-portrait', m.ai || m.command ? fa('robot') : initials(m.who));
  p.setAttribute('aria-hidden', 'true');
  return p;
}
const span = (cls, text) => { const s = el('span', cls); s.textContent = text; return s; };
const agentMark = () => span('sdk-status activity-agent message-agent', 'agent');
function unsentLine() {
  return el('div', 'message-unsent', `<span class="message-unsent-word">${fa('circle-exclamation')}<span>Not sent</span></span><button type="button" class="btn btn-small">${fa('rotate-right')}<span>Send again</span></button>`);
}
// The menu as it is today (Copy, Reply, Share or the badge's own entry, Send to..., Delete), its full date and time on top in the options.
function moreButton(m, cls, dated) {
  const b = el('button', cls, fa('ellipsis-vertical'));
  b.type = 'button'; b.dataset.tip = 'More'; b.setAttribute('aria-label', 'More'); b.setAttribute('aria-haspopup', 'menu');
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    const own = m.who === MIA || m.only; const none = () => {};
    openHostMenu(b, [
      ...(dated ? [{ heading: `${m.day}, ${m.at}` }] : []),
      { icon: 'copy', label: 'Copy', onPick: none }, { icon: 'reply', label: 'Reply', onPick: none },
      ...(own && m.only ? [{ icon: 'users', label: 'Share', onPick: none }] : []),
      ...(dated && own && !m.only ? [{ icon: 'user', label: 'Make private', onPick: none }] : []),
      ...(m.embed || m.html ? [{ icon: 'share', label: 'Send to...', onPick: none }] : []),
      ...(own ? [{ icon: 'trash', label: 'Delete', danger: true, onPick: none }] : []),
    ]);
  });
  return b;
}
function fillBody(body, m, named) {
  const stack = Boolean(m.embed);
  if (stack) body.classList.add('message-stack');
  const quote = m.quote ? (named && m.quote[0] ? `<blockquote><b>${m.quote[0]}</b>${m.quote[1]}</blockquote>` : m.quote[0] ? `<blockquote>${m.quote[0]}: ${m.quote[1]}</blockquote>` : `<p class="message-quote">${m.quote[1]}</p>`) : '';
  body.innerHTML = stack ? `<div>${m.html}</div>${m.embed}${m.after ? `<div>${m.after}</div>` : ''}` : quote + m.html;
  return body;
}

// Today: the markup frameMessage writes.
function today(m) {
  if (m.opened) return el('div', 'chat-session-divider', `<span>${m.opened}</span>`);
  if (m.line) return null; // no day lines today
  const own = m.who === MIA;
  const box = el('div', `message${own ? ' own' : ''}`);
  if (m.ai || m.command) box.dataset.tint = 'gold';
  if (m.unsent) box.dataset.unsent = '';
  const head = el('div', 'message-head');
  const left = el('span', 'message-head-side'); const right = el('span', 'message-head-side');
  left.append(portrait(m), span('message-name', m.who));
  if (m.agent) left.append(agentMark());
  if (m.command) left.append(span('message-command', m.command));
  left.append(span('message-dash', '–'), span('message-when', `${m.day}, ${m.at}`));
  const words = m.only ? 'Only you' : m.shared ? 'Shared with everyone' : 'Everyone';
  const vis = el(own ? 'button' : 'span', 'message-vis', fa(m.only ? 'user' : 'users'));
  if (own) vis.type = 'button'; else vis.setAttribute('role', 'img');
  vis.dataset.tip = words; vis.setAttribute('aria-label', words);
  right.append(vis, moreButton(m, 'sdk-icon-btn btn-quiet btn-small', false));
  head.append(left, right);
  const body = fillBody(el('div', 'message-body text'), m, false);
  if (m.unsent) body.append(unsentLine());
  box.append(head, body);
  return box;
}

// A, B, C: one structure (face, who, words, reactions, foot, buttons), placed by the option's CSS.
function option(opt, m, first, last, still) {
  if (m.line) return el('div', 'clo-line', m.line);
  const own = m.who === MIA;
  const box = el('div', `message clo-m${own ? ' own' : ''}`);
  if (first) box.dataset.first = '';
  if (last) box.dataset.last = '';
  if (m.pic) box.dataset.pic = '';
  if (m.ai || m.command) box.dataset.tint = 'gold';
  if (m.ai) box.dataset.kind = 'ai';
  if (m.unsent) box.dataset.unsent = '';
  if (still && m.open) box.classList.add('is-open'); // one message drawn as if pointed at, so the buttons can be judged in a picture
  if (!own && (opt === 'c' ? last : first)) box.append(portrait(m));
  const main = el('div', 'clo-main');
  const who = el('div', 'clo-who');
  if (first && !own) {
    if (opt === 'c') who.append(portrait(m));
    who.append(span('message-name', m.who));
    if (m.agent) who.append(agentMark());
    if (opt === 'b') who.append(span('clo-time', m.at));
  }
  if (m.command) who.append(span('message-command', m.command));
  if (m.shared) { const s = el('span', 'clo-shared', fa('users')); s.dataset.tip = 'Shared with everyone'; s.setAttribute('role', 'img'); s.setAttribute('aria-label', 'Shared with everyone'); who.append(s); }
  const bubble = fillBody(el('div', 'clo-bubble message-body text'), m, true);
  if (opt === 'c') {
    if (who.childNodes.length) bubble.prepend(who);
    const meta = el('span', 'clo-in');
    meta.append(span('clo-time', m.at), moreButton(m, 'clo-dots', true));
    const end = bubble.lastElementChild;
    if (!m.embed && !m.pic && end?.tagName === 'P') end.append(meta); else bubble.append(meta);
  } else if (who.childNodes.length) main.append(who);
  main.append(bubble);
  if (opt !== 'c') {
    const acts = el('div', 'clo-acts');
    if (opt === 'b') acts.append(span('clo-time', m.at));
    { const r = el('button', 'sdk-icon-btn btn-quiet btn-small', fa('reply')); r.type = 'button'; r.dataset.tip = 'Reply'; r.setAttribute('aria-label', 'Reply'); acts.append(r); }
    acts.append(moreButton(m, 'sdk-icon-btn btn-quiet btn-small', true));
    bubble.after(acts);
    box.addEventListener('click', (e) => { // a tap shows them where there is no hover
      if (e.target.closest('a, button')) return;
      const on = box.classList.contains('is-open');
      box.closest('.messages').querySelectorAll('.is-open').forEach((x) => x.classList.remove('is-open'));
      box.classList.toggle('is-open', !on);
    });
  }
  if (m.reacts) {
    const row = el('div', 'clo-reacts');
    for (const [glyph, n, name, mine] of m.reacts) { const b = el('button', 'clo-react', `${glyph}<span>${n}</span>`); b.type = 'button'; b.setAttribute('aria-pressed', String(Boolean(mine))); b.setAttribute('aria-label', `${name}, ${n}`); b.dataset.tip = name; row.append(b); }
    main.append(row);
  }
  if (m.unsent) main.append(unsentLine());
  else if (opt === 'a' && last) { const f = el('div', 'clo-foot'); f.append(span('clo-time', m.at)); main.append(f); }
  box.append(main);
  return box;
}

// A run: the same person, one message after the other, at most five minutes apart, with no line between them.
const minutes = (t) => { const [, h, m, p] = t.match(/(\d+):(\d+) (AM|PM)/); return (Number(h) % 12 + (p === 'PM' ? 12 : 0)) * 60 + Number(m); };
const joined = (a, b) => Boolean(a && b && a.who && a.who === b.who && a.day === b.day && !a.command && !b.command && minutes(b.at) - minutes(a.at) <= 5);

function frame(opt, width, list, still) {
  const f = el('div', 'clo-frame chat-frame'); f.style.setProperty('--w', `${width}px`); f.dataset.opt = opt;
  const head = el('div', 'mf-titlebar', `<span class="mf-titlebar-icon" aria-hidden="true">${fa('message')}</span><span class="mf-titlebar-title">Chat</span>`);
  const chat = el('div', 'chat'); const msgs = el('div', 'messages');
  list.forEach((m, i) => { const n = opt === 'today' ? today(m) : option(opt, m, !joined(list[i - 1], m), !joined(m, list[i + 1]), still); if (n) msgs.append(n); });
  chat.append(msgs);
  f.append(head, chat, el('div', 'clo-compose', '<span>Send a message or type / for commands</span>'));
  return f;
}
function figure(name, note, node, shot) {
  const g = el('figure', 'clo-fig'); const c = el('figcaption'); c.append(Object.assign(document.createElement('b'), { textContent: name }), ` ${note}`);
  g.append(c, node); g.dataset.shot = shot;
  return g;
}

// ---- the words ----
const OPTS = {
  a: { name: 'A. Bubbles', pitch: 'The one everybody knows from a phone: yours in the accent colour on the right, theirs in light bubbles on the left.',
    drops: ['Your own name and face (the right side says it is you)', 'The name, face and time on every message of a run: once per run', 'The people icon on every message', 'The head band and the box round it'],
    changes: ['Reply and More show on hover, on keyboard focus or after a tap', 'Time sits under the last message of a run; a single message\'s own time is in More', 'Make private moves from the icon into More', 'Pictures have no box round them'],
    watch: ['The accent fill is strong: your long messages and your links are the loudest thing in the column', 'A bubble with a face beside it is about 220 wide in a 320 column, so long messages run tall: this talk is 2% shorter than today', 'The bubble takes each theme\'s accent, so it needs a look in every theme'] },
  b: { name: 'B. Page', pitch: 'Closest to Claude: others are plain words on the page with a face and a name, and only yours sit in a quiet bubble on the right.',
    drops: ['Every box on other people\'s messages', 'Your own name and face', 'The name, face and time on every message of a run: once per run', 'The people icon on every message'],
    changes: ['Reply, More and the message\'s time show on hover, on keyboard focus or after a tap', 'In a narrow column the face joins the name\'s line and the words take the whole width', 'In a wide column the talk keeps to 680 and stays centred', 'Make private moves from the icon into More', 'Lines are 22 apart, from 20'],
    watch: ['With no boxes, one person ends and the next begins only by the gap, the face and the name', 'The time of your own message is hidden until you point at it or tap it', 'Beside the Dashboard this talk is 14% shorter than today'] },
  c: { name: 'C. Compact', pitch: 'The most talk on screen: small joined bubbles on both sides, with the time and More always inside each one.',
    drops: ['Your own name and face', 'The name on every message of a run: once per run, inside the first bubble', 'The people icon on every message', 'The head band'],
    changes: ['Time and More sit in the bubble\'s last line: always there, nothing to hover for', 'A picture keeps its time under it', 'The face stands beside the last bubble, or by the name in a narrow column', 'The last bubble of a run has a square corner, its tail', 'Make private moves from the icon into More', 'Reply is in More only, as today'],
    watch: ['Busier than A and B: a time and three dots in every bubble', 'Beside the Dashboard this talk is 16% shorter than today, only a little ahead of B', 'More is a 24 target here, under the 44 a phone wants, so the phone would also need press and hold'] },
};
const T = (t, words) => [t, words];
const ROWS = [
  ['Side', 'Everyone on the left, full width', T('Changed', 'Yours right, others left'), T('Changed', 'Yours right, others left'), T('Changed', 'Yours right, others left')],
  ['Box', 'A bordered box with a head band; yours tinted', T('Changed', 'Bubble both sides; yours in the accent'), T('Changed', 'None on others; a quiet bubble on yours'), T('Changed', 'Small bubble both sides; yours in a light accent')],
  ['Face', '24, on every message', T('Changed', '28, first of a run; none on yours'), T('Changed', '28 beside the first (24 by the name when narrow); none on yours'), T('Changed', '28 beside the last (18 by the name when narrow); none on yours')],
  ['Name', 'On every message', T('Changed', 'First of a run, above the bubble; none on yours'), T('Changed', 'First of a run, with the time; none on yours'), T('Changed', 'First of a run, inside the bubble; none on yours')],
  ['Time', 'Date and time on every message', T('Changed', 'Under the last of a run; the rest in More'), T('Changed', 'By the name; every message\'s own on hover or tap'), T('Changed', 'Time in every bubble')],
  ['Day', 'In each message\'s time', T('Added', 'A line in the middle: Yesterday, Today'), T('Added', 'The same line'), T('Added', 'The same line')],
  ['Run of messages', 'None: each stands alone', T('Added', 'Joined, up to 5 minutes apart'), T('Added', 'Joined'), T('Added', 'Joined, closest together')],
  ['Who sees it', 'A people or person icon on every message; yours opens Make private', T('Dropped', 'Kept only on a shared answer. Make private and Share are in More'), T('Dropped', 'As A'), T('Dropped', 'As A')],
  ['More', 'Three dots, always there', T('Changed', 'On hover, focus or tap, beside the bubble'), T('Changed', 'On hover, focus or tap, at the top edge'), T('Same', 'Always there, inside the bubble')],
  ['Reply', 'In More', T('Added', 'A button beside More in a wide column; else in More'), T('Added', 'A button beside More, at every width'), T('Same', 'In More')],
  ['The quoted message', 'One line: name and words', T('Changed', 'Name on its own line, inside the bubble'), T('Changed', 'Name on its own line, above the words'), T('Changed', 'Name on its own line, inside the bubble')],
  ['Link and Keep', 'A box under the words', T('Same', 'The same box'), T('Same', 'The same box'), T('Same', 'The same box')],
  ['Picture', 'Inside the box', T('Changed', 'On its own, no box'), T('Changed', 'On its own, no box'), T('Changed', 'On its own, time under it')],
  ['Reaction on a message', 'None: reactions exist only in a call', T('Added', 'Under the bubble. Needs the server to store it'), T('Added', 'Under the words. Needs the server'), T('Added', 'Under the bubble. Needs the server')],
  ['Where you opened Chat', 'A line with the day and time', T('Changed', 'The words "You opened Chat", no rule'), T('Changed', 'As A'), T('Changed', 'As A')],
  ['Agent mark', 'After the name', T('Same', 'After the name'), T('Same', 'After the name'), T('Same', 'After the name')],
  ['AI answer', 'A box with its boxes', T('Changed', 'A bubble as wide as the column'), T('Changed', 'Plain words on the page, its boxes between them'), T('Changed', 'A bubble on the left')],
  ['Command', '/ai after your name; the robot for your face', T('Changed', '/ai above your bubble; no robot'), T('Changed', 'As A'), T('Changed', '/ai inside your bubble; no robot')],
  ['Not sent', 'Inside the box', T('Changed', 'Under the bubble'), T('Changed', 'Under the bubble'), T('Changed', 'Under the bubble')],
];

// ---- the page ----
const root = document.getElementById('clo');
const bar = el('div', 'clo-bar', '<nav aria-label="On this page"><a href="#compare">Side by side</a><a href="#a">A</a><a href="#b">B</a><a href="#c">C</a><a href="#changes">What changes</a></nav>');
const tools = el('div', 'clo-tools');
const reacts = el('label', '', '<input type="checkbox" checked> Show reactions (new)');
reacts.firstChild.addEventListener('change', (e) => document.body.classList.toggle('clo-no-reacts', !e.target.checked));
const theme = el('select'); theme.setAttribute('aria-label', 'Theme');
for (const [id, name] of [['chameleon', 'Chameleon'], ['burnt-orange', 'Burnt Orange'], ['calming-teal', 'Calming Teal'], ['strong-coffee', 'Strong Coffee']]) theme.append(new Option(name, id));
const setTheme = (id) => { document.getElementById('clo-theme').href = `themes/${id}.css`; };
theme.addEventListener('change', () => setTheme(theme.value));
if ([...theme.options].some((o) => o.value === query.get('theme'))) { theme.value = query.get('theme'); setTheme(theme.value); }
const mode = el('button', 'btn btn-small'); mode.type = 'button';
const setMode = (m) => { document.documentElement.dataset.themeMode = m; document.documentElement.dataset.modeShown = m; mode.textContent = m === 'dark' ? 'Show light' : 'Show dark'; };
mode.addEventListener('click', () => setMode(document.documentElement.dataset.themeMode === 'dark' ? 'light' : 'dark'));
setMode(query.get('mode') === 'dark' ? 'dark' : 'light');
tools.append(reacts, theme, mode); bar.append(tools); root.append(bar);

const section = (id, title, level = 'h2') => { const s = el('section', 'clo-sec'); s.id = id; const h = el(level); h.textContent = title; s.append(h); root.append(s); return s; };
const para = (cls, text) => { const p = el('p', cls); p.textContent = text; return p; };
const row = (...f) => { const r = el('div', 'clo-row'); r.tabIndex = 0; r.setAttribute('role', 'group'); r.setAttribute('aria-label', 'Examples, scroll sideways for more'); r.append(...f); return r; };

const top = section('compare', 'Chat layout: three options', 'h1');
top.append(para('', 'The same talk four ways, at the width Chat has beside the Dashboard. You are Mia: your messages go to the right. Lee\'s first message is drawn as if you were pointing at it. Click or tap a message to see its buttons.'),
  para('clo-dim', 'Reactions on a message do not exist today and need work on the server; the switch above hides them. The rest can be built with what Chat already stores. The heights given below leave out reactions and day lines.'));
top.append(row(figure('Today', '320', frame('today', 320, TALK), 'today-side'), ...['a', 'b', 'c'].map((o) => figure(OPTS[o].name, '320', frame(o, 320, TALK, 'side'), `cmp-${o}`))));

for (const [id, o] of Object.entries(OPTS)) {
  const s = section(id, o.name);
  s.append(para('clo-pitch', o.pitch));
  const notes = el('div', 'clo-notes');
  for (const [title, list] of [['Drops from today', o.drops], ['Changes', o.changes], ['Watch for', o.watch]]) { const d = el('div'); const h = el('h3'); h.textContent = title; const u = el('ul'); for (const t of list) { const li = el('li'); li.textContent = t; u.append(li); } d.append(h, u); notes.append(d); }
  s.append(notes,
    row(figure('Wide', 'Chat dragged to 760', frame(id, 760, TALK, 'wide'), `${id}-wide`), figure('Beside the Dashboard', '320', frame(id, 320, TALK, 'side'), `${id}-side`)),
    row(figure('Phone', '390', frame(id, 390, TALK, 'phone'), `${id}-390`), figure('The rest', 'Assistant, a shared answer, a picture that has gone, not sent', frame(id, 390, OTHER, 'side'), `${id}-rest`)));
}

const last = section('changes', 'What changes from today');
const wrap = row(); const compare = el('table', 'clo-compare');
compare.append(el('thead', '', '<tr><th scope="col">Element</th><th scope="col">Today</th><th scope="col">A. Bubbles</th><th scope="col">B. Page</th><th scope="col">C. Compact</th></tr>'));
const tb = el('tbody');
for (const [name, live, ...cells] of ROWS) { const tr = el('tr'); const th = el('th'); th.scope = 'row'; th.textContent = name; const td = el('td'); td.textContent = live; tr.append(th, td); for (const [t, words] of cells) { const c = el('td'); const g = span('clo-tag', t); g.dataset.t = t; c.append(g, words); tr.append(c); } tb.append(tr); }
compare.append(tb); wrap.append(compare); last.append(wrap);
