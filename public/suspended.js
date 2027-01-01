// The notice of a suspended environment (server/index.js, suspendedAnswer) loads itself again each minute, so a page left open or
// a browser source comes back where it was once the environment is resumed. Not a meta refresh: with a # in the address that
// only moves within the page, and asks nothing.
setTimeout(() => location.reload(), 60000);
