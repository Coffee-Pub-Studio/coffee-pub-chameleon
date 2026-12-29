  // Study Guide's rules (documentation/plans/plan-study-guide.md): the limits, reading a list of flash cards (`pairs`) or
  // questions from JSON, and the order a deck is studied in. No page in it: the page, the server's runner and the module's
  // test all use it. A throw is the refusal; its message is the sentence the asker reads.

  const SG_LIMITS = { title: 120, pairs: 250, front: 200, back: 400, questions: 250, ask: 300, choice: 150, why: 300, minChoices: 2, maxChoices: 5 };

  const sgClean = (v) => (typeof v === 'string' ? v : '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').replace(/[ \t]+/g, ' ').trim();

  function sgText(v, max, missing, long) {
    const text = sgClean(v);
    if (!text) throw new Error(missing);
    if (text.length > max) throw new Error(`${long} can be ${max} letters at most.`);
    return text;
  }
  const sgTitle = (v) => sgText(v, SG_LIMITS.title, 'It needs a title.', 'A title');

  // The list inside a call's `content`: JSON, a list or { pairs: [...] } / { questions: [...] }. JSON cut short does not
  // parse, so nothing is saved from half a list.
  function sgList(content, key) {
    let data = content;
    if (typeof content === 'string') {
      const body = content.trim().replace(/^```[a-z]*\s*|\s*```$/g, '');
      try {
        data = JSON.parse(body);
      } catch (err) {
        throw new Error('That is not whole JSON, so nothing was saved. It may have been cut at 8,000 letters: send fewer at a time.');
      }
    }
    if (data && !Array.isArray(data) && Array.isArray(data[key])) data = data[key];
    if (!Array.isArray(data) || !data.length) throw new Error('Send a JSON list with at least one entry.');
    return data;
  }

  function sgPair(entry, n) {
    const e = entry && typeof entry === 'object' ? entry : {};
    return {
      front: sgText(e.front, SG_LIMITS.front, `Number ${n} has no front.`, `The front of number ${n}`),
      back: sgText(e.back, SG_LIMITS.back, `Number ${n} has no back.`, `The back of number ${n}`),
    };
  }

  // `right` is the exact words of one choice, or its place counted from 0 (what is stored).
  function sgQuestion(entry, n) {
    const e = entry && typeof entry === 'object' ? entry : {};
    const ask = sgText(e.ask, SG_LIMITS.ask, `Question ${n} has no words.`, `Question ${n}`);
    const choices = (Array.isArray(e.choices) ? e.choices : []).map((c) => sgText(typeof c === 'number' ? String(c) : c, SG_LIMITS.choice, `Question ${n} has an empty choice.`, `A choice in question ${n}`));
    if (choices.length < SG_LIMITS.minChoices || choices.length > SG_LIMITS.maxChoices) throw new Error(`Question ${n} needs ${SG_LIMITS.minChoices} to ${SG_LIMITS.maxChoices} choices.`);
    if (new Set(choices.map((c) => c.toLowerCase())).size !== choices.length) throw new Error(`Question ${n} has the same choice twice.`);
    const right = Number.isInteger(e.right) ? e.right : choices.findIndex((c) => c.toLowerCase() === sgClean(String(e.right === undefined ? '' : e.right)).toLowerCase());
    if (right < 0 || right >= choices.length) throw new Error(typeof e.right === 'number' ? `Mark the right choice for question ${n}.` : `Question ${n} needs "right": the exact words of one of its choices.`);
    const why = sgClean(e.why);
    if (why.length > SG_LIMITS.why) throw new Error(`The reason in question ${n} can be ${SG_LIMITS.why} letters at most.`);
    return { ask, choices, right, why };
  }

  // The two kinds: what a stored deck or test holds its list under, its limit and how one entry reads.
  const SG_KINDS = {
    deck: { list: 'pairs', max: SG_LIMITS.pairs, read: sgPair, full: `A deck holds ${SG_LIMITS.pairs} at most.` },
    test: { list: 'questions', max: SG_LIMITS.questions, read: sgQuestion, full: `A practice test holds ${SG_LIMITS.questions} questions at most.` },
  };

  // The entries to store from `raw`, each with an id (`newId()`), after those already there (`had`).
  function sgEntries(kind, raw, had, newId) {
    const k = SG_KINDS[kind];
    if ((had ? had.length : 0) + raw.length > k.max) throw new Error(k.full);
    const offset = had ? had.length : 0;
    return raw.map((entry, i) => ({ id: newId(), ...k.read(entry, offset + i + 1) }));
  }

  // The order a deck is studied in: what is still being learned first (longest ago first), then what was never seen, in the
  // deck's order. What is known is left out, unless everything is wanted.
  function sgQueue(pairs, progress, all) {
    const seen = (progress && progress.pairs) || {};
    const learning = [];
    const fresh = [];
    const known = [];
    for (const p of pairs || []) {
      const s = seen[p.id];
      if (!s) fresh.push(p.id);
      else if (s.known) known.push(p.id);
      else learning.push(p.id);
    }
    learning.sort((a, b) => (seen[a].at || 0) - (seen[b].at || 0));
    return all ? [...learning, ...fresh, ...known] : [...learning, ...fresh];
  }
  // How many of a deck's pairs this progress says are known.
  const sgKnown = (pairs, progress) => (pairs || []).filter((p) => progress && progress.pairs && progress.pairs[p.id] && progress.pairs[p.id].known).length;

  const sgScore = (questions, answers) => (questions || []).reduce((n, q, i) => n + (answers[i] === q.right ? 1 : 0), 0);
