// Going to an issue service (GitHub) to sign in or install. The service's page refuses to be framed, so when Chameleon
// itself is in a frame (an embedded view or preview) going there in place leaves a grey "This content is blocked" box.
// Top window: go there in place, as before. Framed: open a new tab; if the browser blocks that, show the address as a link.
// `win` and `doc` are only passed by the check.
const RETURN_MS = 5 * 60 * 1000;

export function goToIssueService(url, { status, onReturn, win = window, doc = win.document } = {}) {
  if (win.top === win) { win.location.assign(url); return 'here'; }
  // Not the 'noopener' feature: with it open() answers null even when the tab opened, so a blocked tab could not be told apart.
  // The tab is cut off from this page at once instead (opener = null), which is what noopener does.
  const tab = win.open(url, '_blank');
  if (tab) { try { tab.opener = null; } catch { /* a tab that refuses is still a separate page */ } }
  if (!tab) {
    if (status) {
      status.textContent = 'Your browser blocked the new tab. ';
      const a = doc.createElement('a');
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener';
      a.textContent = 'Open GitHub in a new tab';
      status.appendChild(a);
    }
    return 'link';
  }
  if (status) { status.textContent = 'Finish in the new tab, then come back and reload this page.'; status.classList?.remove('error'); }
  if (onReturn) {
    let timer = null;
    const done = () => {
      win.removeEventListener('focus', back);
      doc.removeEventListener('visibilitychange', back);
      win.clearTimeout(timer);
    };
    const back = () => {
      if (doc.visibilityState === 'hidden') return;
      done();
      onReturn();
    };
    win.addEventListener('focus', back);
    doc.addEventListener('visibilitychange', back);
    timer = win.setTimeout(done, RETURN_MS);
  }
  return 'tab';
}
