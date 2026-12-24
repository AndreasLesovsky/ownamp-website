// Runs in <head> before the first paint, so neither the finish nor the length of a scene ever jumps.
// Finish: light is the silver version, dark the black one; without a choice the system decides.
(() => {
  const root = document.documentElement;
  let stored = null;
  try { stored = localStorage.getItem('ownamp-finish'); } catch { /* storage blocked: follow the system */ }
  const chosen = stored === 'light' || stored === 'dark';
  const theme = chosen ? stored : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  root.dataset.finish = chosen ? stored : 'auto';
  root.setAttribute('data-bs-theme', theme);
  root.setAttribute('data-bs-color-scheme', theme);
  root.classList.add('js');
  // Scenes that follow the scroll and the 3D stage: not with reduced motion, saved data or very little memory.
  // They also need some height; home.js starts and stops them when the window changes.
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const small = navigator.connection?.saveData || navigator.deviceMemory <= 2;
  if (calm || small) return;
  root.dataset.scenes = '';
  if (matchMedia('(height >= 23.75em)').matches) root.classList.add('motion');
  // Without the script that moves them, the texts of the scenes would stay invisible.
  addEventListener('error', ({ target }) => { if (target instanceof HTMLScriptElement) root.classList.remove('motion'); }, true);
})();
