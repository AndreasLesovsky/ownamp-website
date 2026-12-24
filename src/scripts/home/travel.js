// Links within the landing page travel: the scenes in between pass by instead of being skipped. The CSS property
// scroll-behavior cannot do this here, it would also bend the positions that ScrollTrigger sets.
import { gsap } from 'gsap';
import { ScrollToPlugin } from 'gsap/ScrollToPlugin';

gsap.registerPlugin(ScrollToPlugin);

const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** The scroll position at which the styles want the element, as with an ordinary jump. */
export function placeOf(element) {
  const root = document.documentElement;
  const space = (parseFloat(getComputedStyle(root).scrollPaddingTop) || 0) + (parseFloat(getComputedStyle(element).scrollMarginTop) || 0);
  return Math.min(Math.max(element.getBoundingClientRect().top + scrollY - space, 0), root.scrollHeight - innerHeight);
}

/** Scrolls there. Any scrolling by the visitor ends the ride. */
export function travelTo(element) {
  const y = placeOf(element);
  const windows = Math.abs(y - scrollY) / innerHeight;
  gsap.killTweensOf(window);
  if (calm.matches) scrollTo({ top: y, behavior: 'instant' });
  // Far places take longer, but not in proportion: 0.8 seconds to the next section, 2.6 to the other end.
  else gsap.to(window, { scrollTo: { y, autoKill: true }, duration: Math.min(0.7 + 0.32 * Math.sqrt(windows), 2.6), ease: 'power2.inOut' });
}

// The plugin itself notices only steps of more than 7 pixels; a finger, a trackpad or an arrow key moves less.
for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(type, () => gsap.killTweensOf(window), { passive: true });

/** Writes a place into the address. Back then leads to where the visitor was; the same link twice counts once. */
export const note = (hash) => history[location.hash === hash ? 'replaceState' : 'pushState'](null, '', hash);

/** Lets every link to a place on this page travel there. */
export function initTravel() {
  const follow = (event) => {
    const link = event.target.closest?.('a[href]');
    if (!link?.hash || link.pathname !== location.pathname || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey) return;
    // A link in the menu is followed when the menu has closed (site.js); the skip link has to be quick.
    if (link.matches('.skip-link') || (event.type === 'click' && link.closest('dialog'))) return;
    const target = document.getElementById(link.hash.slice(1));
    if (!target) return;
    event.preventDefault();
    note(link.hash);
    travelTo(target);
    // As with an ordinary jump, the keyboard goes on from there.
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
  };
  document.addEventListener('click', follow);
  document.addEventListener('followed', follow);
}
