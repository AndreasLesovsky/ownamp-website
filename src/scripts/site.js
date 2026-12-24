// Behaviour of every page: finish switch, menu, header.
import Drawer from 'bootstrap/js/dist/drawer.js';
import { initFinishSwitch } from './lib/finish.js';

const root = document.documentElement;

initFinishSwitch();

// Header: a plate as soon as the page has moved, and the seek bar of the page.
const header = document.querySelector('.site-header');
let scheduled = false;
function onScroll() {
  scheduled = false;
  const length = root.scrollHeight - innerHeight;
  header.classList.toggle('is-raised', scrollY > 24);
  header.style.setProperty('--amp-progress', length > 0 ? Math.min(1, scrollY / length).toFixed(4) : '0');
}
addEventListener('scroll', () => {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(onScroll);
}, { passive: true });
onScroll();

// Menu for small windows.
const menu = document.querySelector('#site-menu');
const toggler = document.querySelector('[data-bs-target="#site-menu"]');
const drawer = Drawer.getOrCreateInstance(menu);
menu.addEventListener('show.bs.drawer', () => toggler.setAttribute('aria-expanded', 'true'));
menu.addEventListener('hidden.bs.drawer', () => toggler.setAttribute('aria-expanded', 'false'));
menu.addEventListener('click', async (event) => {
  const link = event.target.closest('a[href]');
  if (!link) return;
  if (!link.hash || link.pathname !== location.pathname) {
    drawer.hide(); // Back would show the page with its menu open
    return;
  }
  event.preventDefault();
  await drawer.hide();
  // Goes through the link itself: the contact form hears of it, and the landing page travels there.
  if (link.dispatchEvent(new CustomEvent('followed', { bubbles: true, cancelable: true }))) location.hash = link.hash;
});

// A table that is wider than the window scrolls sideways; the keyboard has to reach it for that.
const tables = document.querySelectorAll('main table');
if (tables.length) {
  const watch = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      if (target.scrollWidth > target.clientWidth + 1) target.tabIndex = 0;
      else target.removeAttribute('tabindex');
    }
  });
  for (const table of tables) watch.observe(table);
}
