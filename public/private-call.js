// The words of a private call and of an aside (GitHub #2244, #2249), pure, for the page (space.js) and the check
// (tools/check-private-call.mjs): what its temporary card is called, who can read its chat, and what is said of the others in it.
// `others` are the names of everyone in it but you, in its own order; `word` is the environment's word for an aside.

// The first names, or the whole name of anyone who shares a first name with another.
export function shortNames(names) {
  const first = (n) => String(n || '').trim().split(/\s+/)[0] || '';
  const firsts = names.map(first);
  return names.map((n, i) => (firsts.filter((f) => f.toLowerCase() === firsts[i].toLowerCase()).length > 1 ? String(n).trim() : firsts[i]) || 'someone');
}
// "Mia", "Mia and Sam", "Mia and 2 others".
function people(names) {
  const s = shortNames(names);
  if (s.length <= 2) return s.join(' and ');
  return `${s[0]} and ${s.length - 1} others`;
}
export function privateName({ private: priv = true, others = [], word = '' } = {}) {
  if (!others.length) return priv ? 'Private conversation' : word;
  return `${priv ? 'Private' : word} with ${people(others)}`;
}
export function privateWords({ private: priv = true, others = [] } = {}) {
  const who = people(others) || 'nobody else';
  const s = shortNames(others);
  const both = others.length > 1 ? 'you all leave' : 'you both leave';
  const said = others.length > 1 ? `Only you, ${s.slice(0, -1).join(', ')} and ${s.at(-1)}` : `Only you and ${who}`;
  // `keys` are the others' keys, in the order of their names.
  const named = (keys, which) => s.filter((_, i) => which.includes(keys[i]));
  const list = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] || '');
  return {
    title: priv ? 'Private chat' : 'Chat',
    read: `${said} can read this. It is deleted when ${both}.${priv ? ' A copy you save stays yours.' : ''}`,
    gone: `Temporary. Gone when ${both}.`,
    hint: others.length ? `Message ${who}` : 'Send a message',
    ended: `Your ${priv ? 'private ' : ''}chat${others.length ? ` with ${who}` : ''} ended`,
    endedText: 'Its messages are deleted.',
    // Before anyone is on the call: who was asked and has not come.
    onCall({ came = [], left = [], keys = [] } = {}) {
      const asked = named(keys, keys.filter((k) => !came.includes(k) && !left.includes(k)));
      return asked.length ? `${list(asked)} ${asked.length > 1 ? 'have' : 'has'} been asked. No one is on the call yet.` : 'No one is on the call yet. Be the first to join.';
    },
    // Who is out of it for good, or '' while nobody is.
    gonePeople({ came = [], left = [], keys = [] } = {}) {
      const gone = keys.filter((k) => left.includes(k));
      if (!gone.length) return '';
      const was = named(keys, gone.filter((k) => came.includes(k)));
      const no = named(keys, gone.filter((k) => !came.includes(k)));
      const parts = [];
      if (was.length) parts.push(`${list(was)} left.`);
      if (no.length) parts.push(`${list(no)} can't talk right now.`);
      if (gone.length === keys.length) parts.push(was.length ? 'This closes when you leave too.' : 'This closes when you leave.');
      return parts.join(' ');
    },
  };
}

// The others in an aside (presence's record): [{ key, name }], in its own order. `nameOf(key)` gives a person's name.
export function othersIn(aside, me, nameOf) {
  return (aside?.members || []).filter((k) => k !== me).map((key) => ({ key, name: String(nameOf(key) || '') })).filter((p) => p.name);
}
// The asides this person is in and has not left, as the left column's temporary cards (space-card.js's plain data). An owner's presence
// lists every aside; only their own are theirs. `awayOn`: the id of the call they are Away on.
export function temporaryCards({ asides = [], users = [], me = '', awayOn = '', word = '' } = {}) {
  const names = new Map((Array.isArray(users) ? users : []).map((u) => [u.key, u.displayName]));
  return (Array.isArray(asides) ? asides : []).filter((a) => isMine(a, me)).map((a) => {
    const said = { private: a.private, others: othersIn(a, me, (k) => names.get(k)).map((p) => p.name), word };
    const away = awayOn === a.id;
    return {
      id: a.id,
      name: privateName(said),
      icon: 'lock',
      ...(away ? { lead: 'Away', leadIcon: 'moon', line: ', still on the call' } : { line: privateWords(said).gone }),
      temporary: true,
      href: `/#join=${encodeURIComponent(a.id)}`,
    };
  });
}
export const isMine = (aside, me) => Boolean(me && aside?.members?.includes(me) && !(aside.left || []).includes(me));
