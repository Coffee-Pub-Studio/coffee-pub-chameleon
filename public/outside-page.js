// Going to another site's sign-in or install page (GitHub, Google). Those pages refuse to be framed, so when Chameleon itself
// is in a frame (Manage over the page, an embedded view or preview) going there in place leaves a "This content is blocked" box.
// Top window: go there in place. Framed: open a new tab; if the browser blocks that, show the address as a link.
// `onReturn` is called when the person comes back to this page, so it can read again what they did there; answering false
// (or a promise of false) keeps it listening, for a person who came back before they had finished.
// `win` and `doc` are only passed by the check.
const RETURN_MS = 15 * 60 * 1000; // as long as a Google sign-in may take (server/gmail.js)

export function goToOutsidePage(url, { status, onReturn, win = window, doc = win.document } = {}) {
  if (win.top === win) { win.location.assign(url); return 'here'; }
  // Listens from now until onReturn says it has what it wanted, or the wait ends.
  const listen = () => {
    let over = false;
    const stop = () => {
      win.removeEventListener('focus', back);
      doc.removeEventListener('visibilitychange', back);
    };
    const start = () => {
      win.addEventListener('focus', back);
      doc.addEventListener('visibilitychange', back);
    };
    const back = () => {
      if (doc.visibilityState === 'hidden') return;
      stop();
      const answer = onReturn();
      const again = (a) => { if (a === false && !over) start(); };
      if (answer && typeof answer.then === 'function') answer.then(again, () => again(false)); else again(answer);
    };
    start();
    win.setTimeout(() => { over = true; stop(); }, RETURN_MS);
  };
  // Not the 'noopener' feature: with it open() answers null even when the tab opened, so a blocked tab could not be told apart.
  // The tab is cut off from this page at once instead (opener = null), which is what noopener does.
  const tab = win.open(url, '_blank');
  if (tab) { try { tab.opener = null; } catch { /* a tab that refuses is still a separate page */ } }
  if (!tab) {
    if (status) {
      status.textContent = 'Your browser blocked the new tab. ';
      status.classList?.remove('error');
      const a = doc.createElement('a');
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener';
      a.textContent = 'Open it in a new tab';
      if (onReturn) a.addEventListener('click', listen, { once: true });
      status.appendChild(a);
    }
    return 'link';
  }
  if (status) { status.textContent = onReturn ? 'Finish in the new tab, then come back here.' : 'Finish in the new tab, then come back and reload this page.'; status.classList?.remove('error'); }
  if (onReturn) listen();
  return 'tab';
}
