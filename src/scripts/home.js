// Landing page. The text is complete without this script; it adds the look switch, the choreography of the
// sections and, after the page has loaded, the 3D stage.
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { initLooks } from './home/looks.js';
import { initScenes, initTitles } from './home/choreography.js';
import { initTravel } from './home/travel.js';
import { initContactForm } from './forms/contact.js';

gsap.registerPlugin(ScrollTrigger);
gsap.defaults({ ease: 'none' });

const root = document.documentElement;
const looks = initLooks();
initContactForm(document.querySelector('[data-contact-form]'));
initTravel(); // after the form, which handles its own links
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
    return await openJourney(looks, { onFailure: giveUp });
  } catch (error) {
    giveUp(error);
    return null;
  } finally {
    clearTimeout(patience);
  }
}

/** Without 3D the page is the same as with reduced motion: ordinary sections with their own pictures. */
function giveUp(error) {
  console.info('3D stage not available, showing pictures instead:', error.message);
  delete root.dataset.scenes;
  inPlace(stop);
}

async function start() {
  root.classList.add('motion');
  scenes = initScenes();
  ScrollTrigger.refresh();
  await loaded;
  journey ??= openStage();
  const stage = await journey;
  if (!stage || !('scenes' in root.dataset)) return;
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

// The page has two forms, scenes and plain, of very different length. When it changes, the section in the middle
// of the window stays there.
const sections = [...document.querySelectorAll('main > section')];
let middle = null;
const centre = new IntersectionObserver((entries) => { for (const { isIntersecting, target } of entries) if (isIntersecting) middle = target; }, { rootMargin: '-50% 0px' });
sections.forEach((section) => centre.observe(section));

function inPlace(change) {
  const place = scrollY > 0 ? middle : null;
  change();
  place?.scrollIntoView({ behavior: 'instant' });
}

// A phone held sideways or a page zoomed far in leaves too little height for scenes, and whoever turns motion off in
// the system wants none. The keyboard of a phone makes the window low, too: nothing may jump while somebody is typing,
// so the page looks again afterwards.
const low = matchMedia('(height < 23.75em)');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const plain = () => low.matches || calm.matches;
const typing = () => document.activeElement?.matches('textarea, input:not([type="radio"], [type="checkbox"], [type="range"])');
function adapt() {
  if ('scenes' in root.dataset && plain() === (scenes !== null) && !typing()) inPlace(plain() ? stop : start);
}
for (const query of [low, calm]) query.addEventListener('change', adapt);
document.addEventListener('focusout', () => setTimeout(adapt, 600));

// The scenes are as long as the window is high. After a turn or a resize the same address would be another place,
// so the page returns to the same share of the same section.
let boxes = [];
let place = null;
const measure = () => { boxes = sections.map(({ offsetTop, offsetHeight }) => ({ top: offsetTop, height: offsetHeight })); };
const remember = () => {
  const index = boxes.findLastIndex(({ top }) => top <= scrollY + 1);
  place = index < 0 ? null : { index, share: (scrollY - boxes[index].top) / boxes[index].height };
};
addEventListener('scroll', remember, { passive: true });
addEventListener('resize', () => {
  const before = boxes[place?.index];
  measure();
  const after = boxes[place?.index];
  if (scenes && before && (before.top !== after.top || before.height !== after.height)) scrollTo({ top: after.top + place.share * after.height, behavior: 'instant' });
});
ScrollTrigger.addEventListener('refresh', () => {
  measure();
  remember();
});
measure();
remember();

// Some controls are transparent while their section comes or goes. Whoever reaches one with the keyboard is taken
// to where it can be seen.
const faint = (element) => element && !element.matches('[data-scene]') && (getComputedStyle(element).opacity < 0.9 || faint(element.parentElement));
document.querySelector('main').addEventListener('focusin', ({ target }) => {
  const section = scenes && target.matches(':focus-visible') && target.closest('[data-scene]');
  if (!section || !faint(target)) return;
  if (section.matches('.hero')) scrollTo({ top: 0 });
  else section.scrollIntoView();
});

// The equalizer is calculated only when somebody comes near it.
const equalizer = document.querySelector('[data-equalizer]');
new IntersectionObserver(async ([entry], observer) => {
  if (!entry.isIntersecting) return;
  observer.disconnect();
  const { initEqualizer } = await import('./sound/panel.js');
  initEqualizer(equalizer);
}, { rootMargin: '600px' }).observe(equalizer);
