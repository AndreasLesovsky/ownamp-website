// What the HTML of the landing page does while it is scrolled. Every timeline depends on the scroll position
// alone, so it plays backwards as well as forwards and never gets out of step with the stage.
//
// Texts only become transparent. They are never hidden, so screen readers find all of them at any time.
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';

gsap.registerPlugin(ScrollTrigger, SplitText);

const $ = (selector, scope = document) => scope.querySelector(selector);
const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];

// The texts follow the page as softly as the stage does, a moment behind.
const scrub = 0.4;

/** A timeline of length 1 that runs from a section's arrival at the top until it has left the window. */
const track = (section) => gsap.timeline({ scrollTrigger: { trigger: section, start: 'top top', end: 'bottom top', scrub } }).set({}, {}, 1);

/** Moves the texts of the scenes; returns the context, so that they can be put back. */
export function initScenes() {
  return gsap.context(() => {
    hero();
    story();
    deck();
    themes();
    visualizer();
    watch();
  });
}

function hero() {
  const lines = $$('.hero-title span');
  track($('.hero'))
    .to(lines, { yPercent: -60, opacity: 0, duration: 0.2, stagger: 0.025 }, 0.02)
    .to('.hero-text', { y: -60, opacity: 0, duration: 0.14 }, 0.03)
    .to('.hero-panel', { y: 120, opacity: 0, duration: 0.2 }, 0.03)
    .set(['.hero-text', '.hero-panel'], { pointerEvents: 'none' }, 0.14);
}

/** Sentences come and go in one place: [appears, stays until, gone]. */
function sequence(timeline, elements, times, { rise = 60 } = {}) {
  elements.forEach((element, i) => {
    const [start, end] = times[i];
    const length = Math.min(0.05, (end - start) / 3);
    timeline.fromTo(element, { opacity: 0 }, { opacity: 1, duration: length, ease: 'sine.inOut' }, start)
      .fromTo(element, { y: rise }, { y: 0, duration: length, ease: 'power2.out' }, start);
    if (end < 1) {
      timeline.to(element, { opacity: 0, duration: length, ease: 'sine.inOut' }, end - length)
        .to(element, { y: -rise, duration: length, ease: 'power2.in' }, end - length);
    }
  });
}

function story() {
  const timeline = track($('.story'));
  sequence(timeline, $$('.story-line'), [[0.02, 0.2], [0.21, 0.4], [0.41, 0.6], [0.62, 0.79]]);
  timeline.fromTo('.story-signature', { opacity: 0 }, { opacity: 1, duration: 0.03 }, 0.67).to('.story-signature', { opacity: 0, duration: 0.02 }, 0.77);
}

function deck() {
  // On its way up the headline crosses the covers, on their way out the controls do: both are transparent then.
  const head = $('.deck-head');
  const view = $('.deck-view');
  // So far below its place the headline is clear of the covers, which begin a little inside their area.
  const clear = () => Math.max(view.offsetTop + view.offsetHeight * 0.08 - head.offsetTop - head.offsetHeight, 40);
  gsap.fromTo(head, { opacity: 0 }, { opacity: 1, scrollTrigger: { trigger: '.deck', start: () => `top ${clear()}px`, end: 'top top', scrub: 0.2 } });
  track($('.deck'))
    .to(['.deck-controls', '.deck-hint'], { opacity: 0, duration: 0.06 }, 0.565)
    .set('.deck-controls', { pointerEvents: 'none' }, 0.625);
}

function themes() {
  const timeline = track($('.themes'));
  timeline.to('.themes-head', { opacity: 0, y: -80, duration: 0.04 }, 0.085);
  sequence(timeline, $$('.theme-text'), [[0.16, 0.32], [0.33, 0.48], [0.49, 0.64], [0.65, 0.81]]);
  // The pictures are only there while the stage is not.
  for (const kind of ['.theme-name', '.theme-screens']) sequence(timeline, $$(kind), [[0.15, 0.32], [0.32, 0.48], [0.48, 0.64], [0.64, 0.82]], { rise: 90 });
}

function visualizer() {
  const timeline = track($('.visualizer'));
  timeline.to('.visualizer-head', { opacity: 0, y: -80, duration: 0.06 }, 0.12);
  sequence(timeline, $$('.visualizer-preset'), [[0.24, 0.34], [0.34, 0.445], [0.445, 0.55], [0.55, 0.655], [0.655, 0.75]]);
  timeline.fromTo('.visualizer-own', { opacity: 0 }, { opacity: 1, duration: 0.03 }, 0.28).to('.visualizer-own', { opacity: 0, duration: 0.03 }, 0.69);
  // The key that stops the pictures is there as long as they run.
  timeline.fromTo('.visualizer-pause', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.03 }, 0.03).to('.visualizer-pause', { autoAlpha: 0, duration: 0.03 }, 0.84);
}

function watch() {
  const timeline = track($('.watch'));
  // On a tall window the devices rise into the place of the headline, so it goes first.
  timeline.to('.watch-head', { opacity: 0, y: -80, duration: 0.05 }, 0.095);
  timeline.fromTo('.watch .stage', { '--texts': 0 }, { '--texts': 1, duration: 0.05 }, 0.16);
  sequence(timeline, $$('.watch-beat'), [[0.2, 0.38], [0.39, 0.57], [0.58, 0.82]]);
}

/** Headlines of the quiet sections rise word by word, once. */
export function initTitles() {
  document.fonts.ready.then(() => {
    for (const title of $$('.sound .section-title, .everyday .section-title, .specs .section-title, .guides .section-title, .faq .section-title')) {
      SplitText.create(title, {
        type: 'words', mask: 'words', wordsClass: 'word',
        onSplit: ({ words }) => gsap.from(words, { yPercent: 110, duration: 0.9, ease: 'expo.out', stagger: 0.05, scrollTrigger: { trigger: title, start: 'top 82%' } }),
      });
    }
    const principles = $$('.principles-list li');
    principles.forEach((item) => gsap.from(item, { xPercent: -6, autoAlpha: 0.15, ease: 'power2.out', scrollTrigger: { trigger: item, start: 'top 92%', end: 'top 55%', scrub: true } }));
    ScrollTrigger.refresh();
  });
}
