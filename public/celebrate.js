// A small celebration (GitHub #2298): bits of the studio's mark, its dots and quarter leaves, thrown out of one point in the theme's own
// colours (.sdk-celebrate, public/sdk/system.css). For a real finish only: a group of steps, a whole list. Nothing waits for it: it takes
// no press and no focus, a screen reader hears nothing of it, the first press, key or scroll ends it, and with reduced motion there is none.
//
//   celebrate(x, y, { pieces, ms, spread, fall, rise })   from a point of the window, in pixels; answers the function that ends it
//     pieces  how many (10, a small burst; the whole list's is 34)      ms    how long at most
//     spread  how far they fly          fall  how far they then drop    rise  true throws them up and out, else all round
//   stillMotion()            whether the person asked for less motion
//   motion(name)             a motion token's value: motion('--ease-pop'); a time is its number of milliseconds

export const stillMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export function motion(name) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const time = /^([\d.]+)(m?s)$/.exec(value);
  return time ? Number(time[1]) * (time[2] === 's' ? 1000 : 1) : value || 'linear';
}

const SHAPES = ['<circle cx="6" cy="6" r="5"/>', '<path d="M1 11A10 10 0 0 1 11 1V11z"/>', '<path d="M1 1A10 10 0 0 0 11 11V1z"/>'];
const ENDS = ['pointerdown', 'keydown', 'wheel', 'touchmove'];
let end = () => {}; // one at a time: a new one ends the last

export function celebrate(x, y, { pieces = 10, ms = 560, spread = 38, fall = 10, rise = false } = {}) {
  end();
  if (stillMotion()) return end;
  const box = document.createElement('div');
  box.className = 'sdk-celebrate';
  box.setAttribute('aria-hidden', 'true');
  box.innerHTML = Array.from({ length: pieces }, (_, i) => `<svg viewBox="0 0 12 12">${SHAPES[i % SHAPES.length]}</svg>`).join('');
  document.body.append(box);
  [...box.children].forEach((bit, i) => {
    const angle = rise ? -Math.PI / 2 + (Math.random() - 0.5) * 2 : (i / pieces) * 2 * Math.PI;
    const far = spread * (0.6 + Math.random() * 0.6);
    const size = 0.7 + Math.random() * 0.7;
    const dx = Math.cos(angle) * far * (rise ? 1.7 : 1);
    const dy = Math.sin(angle) * far;
    const turn = (Math.random() - 0.5) * 540;
    const at = (left, top, scale, deg) => `translate(${x - 6 + left}px, ${y - 6 + top}px) scale(${scale}) rotate(${deg}deg)`;
    bit.animate([
      { transform: at(0, 0, 0.2, 0), opacity: 1 },
      { transform: at(dx, dy, size, turn / 2), opacity: 1, offset: 0.45, easing: 'cubic-bezier(0.4, 0, 0.9, 0.6)' },
      { transform: at(dx * 1.15, dy + fall, size * 0.8, turn), opacity: 0 },
    ], { duration: ms * (0.8 + Math.random() * 0.2), easing: 'cubic-bezier(0.1, 0.7, 0.3, 1)', fill: 'both' });
  });
  const timer = setTimeout(() => stop(), ms);
  const stop = () => {
    clearTimeout(timer);
    box.remove();
    for (const name of ENDS) window.removeEventListener(name, stop, true);
    if (end === stop) end = () => {};
  };
  for (const name of ENDS) window.addEventListener(name, stop, { capture: true, passive: true });
  end = stop;
  return stop;
}
