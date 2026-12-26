// Opens the 3D stage and connects it with the page: scroll, pointer, finish and look.
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { isSilver } from '../lib/finish.js';
import { Stage } from '../stage/stage.js';
import { MarkScene } from '../stage/scenes/mark.js';
import { ShelfScene } from '../stage/scenes/shelf.js';
import { ThemesScene } from '../stage/scenes/themes.js';
import { VisualizerScene } from '../stage/scenes/visualizer.js';
import { WatchScene } from '../stage/scenes/watch.js';
import { initDeck } from './deck.js';
import { placeOf } from './travel.js';

const root = document.documentElement;

const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** The most colourful of a cover's colours, brightened so that it can glow. */
function glowOf(colors) {
  const strength = ([r, g, b]) => Math.max(r, g, b) - Math.min(r, g, b);
  const best = colors.map(channels).sort((a, b) => strength(b) - strength(a))[0];
  const peak = Math.max(...best, 0.01);
  return best.map((channel) => 0.12 + (0.88 * channel) / peak);
}

// Places the layout keeps free: from the left edge of the window and from the top of the sticky stage.
function measureFrames(stage) {
  const places = { hero: '.hero-mark', deck: '.deck-view', album: '.deck-album-cover' };
  const measure = () => {
    for (const [name, selector] of Object.entries(places)) {
      const element = document.querySelector(selector);
      const origin = element.closest('.stage').getBoundingClientRect();
      const { left, top, width, height } = element.getBoundingClientRect();
      if (width) stage.setFrame(name, { x: left, y: top - origin.top, width, height });
    }
    // On a tall window the devices first stand below the headline, then above the texts.
    const header = document.querySelector('.site-header').offsetHeight;
    const below = (selector) => { const { offsetTop, offsetHeight } = document.querySelector(selector); return offsetTop + offsetHeight; };
    stage.setFrame('watch', { top: header, bottom: document.querySelector('.watch-beats').offsetTop, headline: below('.watch-head') });
    stage.setFrame('visualizer', { headline: below('.visualizer-head') });
    stage.setFrame('themes', { headline: below('.themes-head') });
  };
  measure();
  const observer = new ResizeObserver(measure);
  [...Object.values(places), '.watch-beats', '.watch-head', '.visualizer-head', '.themes-head'].forEach((selector) => observer.observe(document.querySelector(selector)));
  document.fonts.ready.then(measure);
}

function followScroll(stage) {
  // The scenes play while the stage of their section stands still; the finale has its own rule.
  for (const section of document.querySelectorAll('[data-scene]:not([data-scene=finale])')) {
    const { scene } = section.dataset;
    // At the very top no section is active, but the hero is what the visitor sees.
    const tell = ({ progress, isActive }) => { if (isActive || (scene === 'hero' && progress === 0)) stage.setProgress(scene, progress); };
    ScrollTrigger.create({ trigger: section, start: 'top top', end: 'bottom top', onUpdate: tell, onToggle: tell });
    // Behind a section without a scene the next one is already set when it comes into view.
    if (scene !== 'hero' && !section.previousElementSibling?.dataset?.scene) {
      ScrollTrigger.create({ trigger: section, start: 'top bottom', end: 'top top', onToggle: ({ isActive }) => { if (isActive) stage.setProgress(scene, 0); } });
    }
  }
}

/** The covers of the finale move with their place in the page. They close when the visitor has seen them. */
function followFinale(stage) {
  const place = document.querySelector('.contact-mark');
  const measure = () => {
    const { left, top, width, height } = place.getBoundingClientRect();
    stage.setFrame('finale', { x: left, y: top, width, height });
  };
  let section = null;
  let closing = null;
  // The scene takes over with the first line of its section, or the one before would show up again behind it. Both
  // triggers report, because ScrollTrigger updates them one after the other.
  const follow = () => { measure(); if (section?.isActive && closing) stage.setProgress('finale', closing.progress); };
  section = ScrollTrigger.create({ trigger: '.contact', start: 'top bottom', end: 'bottom top', onUpdate: follow, onToggle: follow, onRefresh: follow });
  // The mark is complete where the call to action ends, at the latest.
  const end = () => Math.min(place.getBoundingClientRect().bottom + scrollY - innerHeight * 0.6, placeOf(place.closest('.contact')));
  // Until then the covers keep their pictures as long as they can: until they are in the window, almost with their
  // lower edge. In a low window, where the end is near, they have to begin halfway.
  const start = () => {
    const { top, height } = place.getBoundingClientRect();
    const first = top + scrollY - innerHeight;
    return Math.min(first + height * 0.66, (first + end()) / 2);
  };
  closing = ScrollTrigger.create({ trigger: place, start, end, onUpdate: follow, onToggle: follow });
  follow(); // whoever comes from another page arrives here without scrolling
}

/**
 * Opens the stage. Returns what the page needs of it: rest(true) while the window is too low for scenes.
 * `onFailure` is called when a later scene cannot be built, for example because its data did not arrive.
 */
export async function openJourney(looks, { onFailure }) {
  const stage = new Stage(document.querySelector('[data-journey]'));
  await stage.open();
  stage.setFinish(isSilver(), true);
  looks.follow((name) => stage.setLook(name));
  document.addEventListener('finishchange', ({ detail }) => stage.setFinish(detail.silver));
  measureFrames(stage);

  const mark = new MarkScene();
  await stage.add('hero', mark);
  followScroll(stage);
  followFinale(stage);
  if (scrollY < innerHeight * 0.5) {
    stage.setProgress('hero', 0);
    // Whoever has waited already sees the still picture of the mark; it does not leave and come back.
    if (!root.classList.contains('slow')) mark.enter();
  }

  // The mark leans towards the pointer; touch has no pointer to follow.
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    addEventListener('pointermove', ({ clientX, clientY }) => stage.setPointer((clientX / innerWidth) * 2 - 1, 1 - (clientY / innerHeight) * 2), { passive: true });
  }
  stage.canvas.addEventListener('stagelost', () => {
    root.classList.remove('webgl');
    root.classList.add('slow'); // the still picture of the mark takes over
  });
  stage.canvas.addEventListener('stagerestored', () => root.classList.toggle('webgl', root.classList.contains('motion')));

  addScenes(stage, looks).catch(onFailure);
  return {
    rest(resting) {
      if (resting) stage.canvas.dispatchEvent(new CustomEvent('stagerest'));
      stage.setResting(resting);
    },
  };
}

/** The scenes after the hero arrive one by one, in the order of the page. */
async function addScenes(stage, looks) {
  const shelf = await addShelf(stage);
  stage.scenes.get('hero').setCovers(shelf.covers([3, 4, 5, 6, 7, 8, 9]));
  await Promise.all([addThemes(stage, looks), addVisualizer(stage), addWatch(stage, shelf)]);
}

async function addShelf(stage) {
  const { dataset } = document.querySelector('[data-albums]');
  const [albums] = await Promise.all([fetch(dataset.albums).then((response) => response.json()), document.fonts.ready]);
  let deck = null;
  const shelf = new ShelfScene(albums, { start: Number(dataset.start), onIndex: (index) => deck?.show(index) });
  await stage.add('shelf', shelf);
  deck = initDeck(shelf, albums, {
    onAlbum({ colors }) {
      const glow = glowOf(colors);
      stage.setCoverColor(glow);
      root.style.setProperty('--amp-cover', `rgb(${glow.map((channel) => Math.round(channel * 255)).join(' ')})`);
    },
  });
  // Nobody finds an open album in another section.
  for (const start of ['top top', 'top bottom']) ScrollTrigger.create({ trigger: '.deck', start, end: 'bottom 60%', onLeave: deck.close, onLeaveBack: deck.close });
  stage.canvas.addEventListener('stagerest', deck.close);
  shelf.load(stage.renderer, stage.state.small ? 512 : 768);
  return shelf;
}

const near = (selector) => new Promise((resolve) => {
  ScrollTrigger.create({ trigger: selector, start: 'top 250%', once: true, onEnter: resolve });
});

async function addThemes(stage, looks) {
  const themes = [...document.querySelectorAll('[data-theme-card]')].map((card) => ({
    id: card.dataset.themeCard,
    name: card.querySelector('.theme-name').textContent,
    screens: { black: card.querySelector('.only-dark').dataset.texture, silver: card.querySelector('.only-light').dataset.texture },
  }));
  // Whoever jumps out of the section leaves its look behind, although the stage still follows for a moment.
  const reset = () => looks.present(null);
  const passage = ScrollTrigger.create({ trigger: '.themes', start: 'top bottom', end: 'bottom top', onLeave: reset, onLeaveBack: reset });
  stage.canvas.addEventListener('stagerest', reset);
  await near('.themes');
  const scene = new ThemesScene(themes, { onTheme: (id) => { if (passage.isActive) looks.present(id); } });
  await stage.add('themes', scene);
  document.addEventListener('finishchange', ({ detail }) => scene.load(stage.renderer, detail.silver));
  await scene.load(stage.renderer, isSilver());
}

async function addVisualizer(stage) {
  await near('.visualizer');
  const clips = [...document.querySelectorAll('[data-clip]')].map(({ dataset }) => JSON.parse(dataset.clip));
  const scene = new VisualizerScene(clips, { onPlay: (playing) => root.classList.toggle('stills', !playing) });
  await stage.add('visualizer', scene);
  ScrollTrigger.create({ trigger: '.visualizer', start: 'top bottom', end: 'bottom top', onLeave: () => scene.rest(), onLeaveBack: () => scene.rest() });

  const button = document.querySelector('[data-visualizer-pause]');
  button.addEventListener('click', () => {
    scene.setPaused(!scene.paused, stage);
    button.setAttribute('aria-label', scene.paused ? button.dataset.labelResume : button.dataset.labelPause);
    const icon = button.querySelector('use');
    icon.setAttribute('href', icon.getAttribute('href').replace(/#.*/, scene.paused ? '#play' : '#pause'));
  });
}

async function addWatch(stage, shelf) {
  await near('.watch');
  const albums = shelf.albums.map(({ album, artist, tracks }, i) => ({ album, artist, tracks: tracks.length, cover: shelf.covers([i])[0] }));
  const scene = new WatchScene(JSON.parse(document.querySelector('[data-watch]').dataset.watch), albums, { first: shelf.start, small: stage.state.small });
  await stage.add('watch', scene);
  document.addEventListener('finishchange', ({ detail }) => scene.load(stage.renderer, detail.silver));
  await scene.load(stage.renderer, isSilver());
}
