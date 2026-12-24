// Landing page. The text is complete without this script; it adds the look switch, the choreography of the
// sections and, after the page has loaded, the 3D stage.
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { initLooks } from './home/looks.js';
import { initScenes, initTitles } from './home/choreography.js';
import { initContactForm } from './forms/contact.js';

gsap.registerPlugin(ScrollTrigger);
gsap.defaults({ ease: 'none' });

const root = document.documentElement;
const looks = initLooks();
initContactForm(document.querySelector('[data-contact-form]'));
if ('scenes' in root.dataset) initTitles();

// Nothing heavy may delay the first paint or the first tap.
const loaded = new Promise((resolve) => {
  if (document.readyState === 'complete') resolve();
  else addEventListener('load', resolve, { once: true });
});

let scenes = null; // the movement of the texts, while it runs
let journey = null; // promise of the 3D stage, opened once

async function openStage() {
  // If the stage takes long, the still picture of the mark stands in for it.
  const patience = setTimeout(() => root.classList.add('slow'), 2500);
  try {
    const { openJourney } = await import('./home/journey.js');
    return await openJourney(looks);
  } catch (error) {
    console.info('3D stage not available, showing pictures instead:', error.message);
    return null;
  } finally {
    clearTimeout(patience);
  }
}

async function start() {
  root.classList.add('motion');
  scenes = initScenes();
  ScrollTrigger.refresh();
  await loaded;
  journey ??= openStage();
  const stage = await journey;
  // Without 3D the page is the same as with reduced motion: ordinary sections with their own pictures.
  if (!stage) {
    delete root.dataset.scenes;
    return stop();
  }
  stage.rest(!scenes);
  root.classList.toggle('webgl', scenes !== null);
  ScrollTrigger.refresh();
}

function stop() {
  scenes?.revert();
  scenes = null;
  root.classList.remove('motion', 'webgl');
  journey?.then((stage) => { if (!scenes) stage?.rest(true); });
  ScrollTrigger.refresh();
}

if (root.classList.contains('motion')) start();

// A phone held sideways or a page zoomed far in leaves too little height for scenes; the page then changes to
// its plain form and back. The section in the middle of the window stays there.
const low = matchMedia('(height < 380px)');
let current = null;
const middle = new IntersectionObserver((entries) => { for (const { isIntersecting, target } of entries) if (isIntersecting) current = target; }, { rootMargin: '-50% 0px' });
document.querySelectorAll('main > section').forEach((section) => middle.observe(section));
low.addEventListener('change', () => {
  // The keyboard of a phone makes the window low, too: nothing may jump while somebody is typing.
  if (!('scenes' in root.dataset) || low.matches === (scenes === null) || document.activeElement.matches('input, select, textarea')) return;
  const place = current;
  if (low.matches) stop();
  else start();
  place?.scrollIntoView({ behavior: 'instant' });
});

// The equalizer is calculated only when somebody comes near it.
const equalizer = document.querySelector('[data-equalizer]');
new IntersectionObserver(async ([entry], observer) => {
  if (!entry.isIntersecting) return;
  observer.disconnect();
  const { initEqualizer } = await import('./sound/panel.js');
  initEqualizer(equalizer);
}, { rootMargin: '600px' }).observe(equalizer);
