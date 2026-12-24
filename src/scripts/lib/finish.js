// Silver, black or like the system. theme.js has already applied the stored choice before the first paint.
const root = document.documentElement;
const system = matchMedia('(prefers-color-scheme: dark)');

export const isSilver = () => root.getAttribute('data-bs-theme') === 'light';

function apply(choice) {
  const theme = choice === 'auto' ? (system.matches ? 'dark' : 'light') : choice;
  root.dataset.finish = choice;
  root.setAttribute('data-bs-theme', theme);
  root.setAttribute('data-bs-color-scheme', theme);
  // The browser's own bars follow the page, also when the choice differs from the system.
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => { meta.content = theme === 'dark' ? '#08090b' : '#eff0f2'; });
  document.dispatchEvent(new CustomEvent('finishchange', { detail: { silver: theme === 'light' } }));
}

export function initFinishSwitch() {
  const inputs = [...document.querySelectorAll('[data-finish-switch] input')];
  const mark = () => inputs.forEach((input) => { input.checked = input.value === root.dataset.finish; });
  mark();
  inputs.forEach((input) => input.addEventListener('change', () => {
    try {
      // Only a real choice is remembered; "like the system" leaves nothing behind.
      if (input.value === 'auto') localStorage.removeItem('ownamp-finish');
      else localStorage.setItem('ownamp-finish', input.value);
    } catch { /* storage blocked: the choice holds for this page */ }
    apply(input.value);
    mark();
  }));
  system.addEventListener('change', () => { if (root.dataset.finish === 'auto') apply('auto'); });
  if (root.dataset.finish !== 'auto') apply(root.dataset.finish);
}
