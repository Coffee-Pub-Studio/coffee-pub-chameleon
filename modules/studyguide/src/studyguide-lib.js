  // Study Guide's rules (documentation/plans/plan-study-guide.md): the limits, reading a list of flash cards (`pairs`) or
  // questions from JSON, and the order a deck is studied in. No page in it: the page, the server's runner and the module's
  // test all use it. A throw is the refusal; its message is the sentence the asker reads.

  const SG_LIMITS = { title: 120, pairs: 250, front: 200, back: 400, questions: 250, ask: 300, choice: 150, why: 300, minChoices: 2, maxChoices: 5, links: 250 }; // links: what one deck may point at (server/module-links.js)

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

  // A flash card with no `style` has two sides of words. `picture` shows a picture of the Vault, held as { module, id } (the file
  // stays in the Vault), and its words on the front are optional. `choice` is a question on the front with its `choices` and the
  // place of the `right` one, as a test's question has them; its back is why, and optional, and it may have a picture too.
  const sgPictureOf = (v) => (v && /^[a-z][a-z0-9-]{1,31}$/.test(v.module) && /^[A-Za-z0-9_-]{1,64}$/.test(v.id) ? { module: v.module, id: v.id } : null);
  const sgPointer = (picture, space) => ({ module: picture.module, kind: 'file', id: picture.id, scope: 'space', space });
  // What a thumbnail shows: the front of a deck's first flash card, or a test's first question, in the written order. Never an answer or a choice.
  function sgFirst(kind, v) {
    const first = (v[SG_KINDS[kind].list] || [])[0] || {};
    return kind === 'deck' ? { picture: sgPictureOf(first.picture), words: first.front || '' } : { picture: null, words: first.ask || '' };
  }

  // The different pictures of a deck, each once.
  const sgPictures = (pairs) => [...new Map((pairs || []).map((p) => sgPictureOf(p.picture)).filter(Boolean).map((p) => [`${p.module}|${p.id}`, p])).values()];
  // A deck is linked to its pictures and to what it was made from, and one object holds so many links.
  function sgPicturesFit(pairs, source) {
    const most = SG_LIMITS.links - (source ? 1 : 0);
    if (sgPictures(pairs).length > most) throw new Error(`A deck can hold ${most} different pictures at most. Put the rest in another deck.`);
  }

  function sgPair(entry, n) {
    const e = entry && typeof entry === 'object' ? entry : {};
    const style = e.style || '';
    if (style && style !== 'picture' && style !== 'choice') throw new Error(`Number ${n} has a style that isn't one of these: picture, choice.`);
    if (!style && e.choices) throw new Error(`Number ${n} has choices, so it needs "style": "choice".`);
    const picture = style ? sgPictureOf(e.picture) : null;
    if (style === 'choice') {
      const why = sgClean(e.back);
      if (why.length > SG_LIMITS.back) throw new Error(`The back of number ${n} can be ${SG_LIMITS.back} letters at most.`);
      return { style, ...(picture ? { picture } : {}), front: sgText(e.front, SG_LIMITS.front, `Number ${n} has no front.`, `The front of number ${n}`), ...sgChoices(e, `number ${n}`), back: why };
    }
    if (style && !picture) throw new Error(`Number ${n} has no picture.`);
    return {
      ...(picture ? { style, picture } : {}),
      front: picture && !sgClean(e.front) ? '' : sgText(e.front, SG_LIMITS.front, `Number ${n} has no front.`, `The front of number ${n}`),
      back: sgText(e.back, SG_LIMITS.back, `Number ${n} has no back.`, `The back of number ${n}`),
    };
  }

  // The choices of a question or of a flash card, `what` ("question 3", "number 3"). `right` is the exact words of one choice, or
  // its place counted from 0 (what is stored).
  function sgChoices(e, what) {
    const What = what[0].toUpperCase() + what.slice(1);
    const choices = (Array.isArray(e.choices) ? e.choices : []).map((c) => sgText(typeof c === 'number' ? String(c) : c, SG_LIMITS.choice, `${What} has an empty choice.`, `A choice in ${what}`));
    if (choices.length < SG_LIMITS.minChoices || choices.length > SG_LIMITS.maxChoices) throw new Error(`${What} needs ${SG_LIMITS.minChoices} to ${SG_LIMITS.maxChoices} choices.`);
    if (new Set(choices.map((c) => c.toLowerCase())).size !== choices.length) throw new Error(`${What} has the same choice twice.`);
    const right = Number.isInteger(e.right) ? e.right : choices.findIndex((c) => c.toLowerCase() === sgClean(String(e.right === undefined ? '' : e.right)).toLowerCase());
    if (right < 0 || right >= choices.length) throw new Error(typeof e.right === 'number' ? `Mark the right choice for ${what}.` : `${What} needs "right": the exact words of one of its choices.`);
    return { choices, right };
  }

  function sgQuestion(entry, n) {
    const e = entry && typeof entry === 'object' ? entry : {};
    const ask = sgText(e.ask, SG_LIMITS.ask, `Question ${n} has no words.`, `Question ${n}`);
    const { choices, right } = sgChoices(e, `question ${n}`);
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

  // --- a person's own place (plan-study-guide.md, decisions 8 to 13) ---
  // A deck's is in `progress:{deck}:{person}`: `pairs` (what they know), `order` (ids; absent when not shuffled) and `position`
  // (where in that order they are). A test's is `run:{test}:{person}`: `order` (question ids), `choices` (for each question, the
  // written places in the order shown), `answers` (written places, in the run's order) and `position`.

  // The entries of `list` in a random order, as a new list.
  function sgShuffle(list, random = Math.random) {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  // The ids of a deck in the order this person goes through them: their shuffled one (what is gone left out, what is new at the
  // end), else as written.
  function sgOrder(pairs, progress) {
    const ids = (pairs || []).map((p) => p.id);
    if (!progress || !Array.isArray(progress.order)) return ids;
    const kept = [...new Set(progress.order)].filter((id) => ids.includes(id));
    return [...kept, ...ids.filter((id) => !kept.includes(id))];
  }
  // The place of the next one this person does not know yet, from `from` on and round again; -1 when all are known.
  function sgNextAt(order, progress, from) {
    const seen = (progress && progress.pairs) || {};
    const start = Number.isInteger(from) && from >= 0 && from < order.length ? from : 0;
    for (let i = 0; i < order.length; i += 1) {
      const at = (start + i) % order.length;
      if (!(seen[order[at]] && seen[order[at]].known)) return at;
    }
    return -1;
  }
  // What is stored after an answer at place `at`: the mark, and the place of the next one.
  function sgAnswered(pairs, progress, at, known, now) {
    const order = sgOrder(pairs, progress);
    const next = { ...(progress || {}), pairs: { ...((progress && progress.pairs) || {}), [order[at]]: { known, at: now } } };
    return { ...next, position: Math.max(0, sgNextAt(order, next, at + 1)) };
  }
  // Shuffle and Shuffle again: a new order (never the one it was) from its start; what is known stays known.
  function sgShuffled(pairs, progress, random) {
    const was = sgOrder(pairs, progress);
    const order = sgShuffle(was, random);
    if (order.length > 1 && order.every((id, i) => id === was[i])) order.push(order.shift());
    return { ...(progress || {}), pairs: (progress && progress.pairs) || {}, order, position: 0 };
  }

  // How many of a deck's pairs this progress says are known.
  const sgKnown = (pairs, progress) => (pairs || []).filter((p) => progress && progress.pairs && progress.pairs[p.id] && progress.pairs[p.id].known).length;

  const sgScore = (questions, answers) => (questions || []).reduce((n, q, i) => n + (answers[i] === q.right ? 1 : 0), 0);

  // One go at a test: its questions in a new order, and each one's choices too.
  function sgRun(questions, random) {
    const order = sgShuffle(questions.map((q) => q.id), random);
    return { order, choices: Object.fromEntries(questions.map((q) => [q.id, sgShuffle(q.choices.map((c, i) => i), random)])), answers: [], position: 0 };
  }
  // A stored run that fits the test, or null: every question once, every choice once, and a place that is in it.
  function sgRunOf(questions, run) {
    if (!run || !Array.isArray(run.order) || !Array.isArray(run.answers) || run.order.length !== questions.length || new Set(run.order).size !== questions.length) return null;
    const fits = questions.every((q) => {
      const shown = run.choices && run.choices[q.id];
      return run.order.includes(q.id) && Array.isArray(shown) && shown.length === q.choices.length && q.choices.every((c, i) => shown.includes(i));
    });
    return fits && Number.isInteger(run.position) && run.position >= 0 && run.position < questions.length && run.position <= run.answers.length ? run : null;
  }
  // What a person still has to look at again: the questions wrong in their last finished go (`last`, with its `n`), less the ones
  // they got right since. `retest` counts only for the go it names, so finishing the test again starts a fresh list.
  function sgMissed(questions, last, retest) {
    if (!last || !Array.isArray(last.answers)) return [];
    const since = retest && retest.attempt === last.n && Array.isArray(retest.right) ? retest.right : [];
    return (questions || []).filter((q, i) => last.answers[i] !== q.right && !since.includes(q.id));
  }
  // What is stored once question `id` is got right in a retest.
  const sgRetested = (last, retest, id) => ({ attempt: last.n, right: [...new Set([...(retest && retest.attempt === last.n && Array.isArray(retest.right) ? retest.right : []), id])] });

  // A run's answers in the test's own order (what an attempt holds); -1 where there is none.
  const sgWritten = (questions, run) => questions.map((q) => { const a = run.answers[run.order.indexOf(q.id)]; return a === undefined ? -1 : a; });
