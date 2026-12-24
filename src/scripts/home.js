// Landing page. The text is complete without this script; it adds the look switch, the choreography of the
// sections and, after the page has loaded, the 3D stage.
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { initLooks } from './home/looks.js';
import { initChoreography } from './home/choreography.js';
import { initContactForm } from './forms/contact.js';

gsap.registerPlugin(ScrollTrigger);
gsap.defaults({ ease: 'none' });

const root = document.documentElement;
const looks = initLooks();
initContactForm(document.querySelector('[data-contact-form]'));

const choreography = root.classList.contains('motion') ? initChoreography() : null;

// Nothing below may delay the first paint or the first tap.
const afterLoad = new Promise((resolve) => {
  if (document.readyState === 'complete') resolve();
  else addEventListener('load', resolve, { once: true });
});

afterLoad.then(async () => {
  if (!choreography) return;
  // If the stage takes long, the still picture of the mark stands in for it.
  const patience = setTimeout(() => root.classList.add('slow'), 2500);
  try {
    const { openJourney } = await import('./home/journey.js');
    await openJourney(looks);
    root.classList.add('webgl');
  } catch (error) {
    // Without 3D the page is the same as with reduced motion: ordinary sections with their own pictures.
    console.info('3D stage not available, showing pictures instead:', error.message);
    choreography.revert();
    root.classList.remove('motion');
  } finally {
    clearTimeout(patience);
    ScrollTrigger.refresh();
  }
});

// The equalizer is calculated only when somebody comes near it.
const equalizer = document.querySelector('[data-equalizer]');
new IntersectionObserver(async ([entry], observer) => {
  if (!entry.isIntersecting) return;
  observer.disconnect();
  const { initEqualizer } = await import('./sound/panel.js');
  initEqualizer(equalizer);
}, { rootMargin: '600px' }).observe(equalizer);
