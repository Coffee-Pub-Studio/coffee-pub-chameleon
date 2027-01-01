// How to install the site where the browser gives no prompt of its own (beforeinstallprompt, brand.js), in one line for this browser.
// The call's "Not in a call" note (space.js) and Get started's app row (get-started.js) say it.
export const isInstalled = () => Boolean(window.matchMedia('(display-mode: standalone)').matches || navigator.standalone);
export function installHint() {
  const ua = navigator.userAgent;
  if (/iPhone|iPad/.test(ua)) return 'Add to your home screen for a full-screen call: Share, then Add to Home Screen.';
  if (/Safari/.test(ua) && !/Chrome|Chromium|Edg/.test(ua)) return 'For a window without browser bars: File, then Add to Dock.';
  if (/Firefox/.test(ua)) return 'Firefox has no install; Chrome, Edge or Safari can open the call in its own window.';
  return 'For a window without browser bars, use Install as an app in your profile menu once your browser offers it.';
}
