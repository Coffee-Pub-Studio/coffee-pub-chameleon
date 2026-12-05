// A page on paper: the light colours, on white (GitHub #1546). The one piece every print goes through, so the paper looks the same whatever
// the theme or the person's light or dark mode: public/module-actions.js (printFrame, the standard Print of every module) and
// public/shared.js (the public page of a link, Print and the browser's own print) both call it. It sets <html data-mf-printing>, which
// public/sdk/system.css reads under @media print to make the page and panel colours white, and <html data-theme-mode="light"> (and
// data-mode-shown), which gives the theme's light ink. Nothing on screen changes: the colours are in @media print only, and `off`
// puts every attribute back.
//
//   const paper = putOnPaper([document, frameDocument])
//   paper.light   true when a page was not in its light mode before (the app tells the pages beside it, see printFrame)
//   paper.modes   what each page had, [{ d, mode, shown }], for a caller that tells others what the page goes back to
//   paper.off()   puts every page back as it was; more than once is the same as once
export function putOnPaper(docs) {
  const modes = docs.map((d) => ({ d, mode: d.documentElement.dataset.themeMode, shown: d.documentElement.dataset.modeShown }));
  for (const d of docs) { d.documentElement.dataset.mfPrinting = ''; d.documentElement.dataset.themeMode = 'light'; d.documentElement.dataset.modeShown = 'light'; }
  const light = modes.some((m) => m.mode !== 'light' || m.shown !== 'light');
  let back = false;
  const off = () => {
    if (back) return;
    back = true;
    for (const { d, mode, shown } of modes) {
      delete d.documentElement.dataset.mfPrinting;
      if (mode) d.documentElement.dataset.themeMode = mode; else delete d.documentElement.dataset.themeMode;
      if (shown) d.documentElement.dataset.modeShown = shown; else delete d.documentElement.dataset.modeShown;
    }
  };
  return { light, modes, off };
}
