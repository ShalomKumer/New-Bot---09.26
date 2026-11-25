// Applies the saved theme before the first paint, so a dark page never flashes white. It is a file of its own, loaded as a plain script
// in the head (no `defer`, no `type="module"`), because the page runs under a content security policy that allows no inline script;
// anything that makes it wait for the page puts the flash back. The key is `THEME_STORAGE_KEY` of `src/contexts/ThemeContext.tsx`,
// and a test ties the two together (`src/theme-script.test.ts`).
try {
  if (localStorage.getItem('theme') === 'dark') document.documentElement.classList.add('dark');
} catch {
  // Storage can be blocked (private mode, blocked site data): the page is simply light.
}
