// Hands on CoverDeck: drag and flick, arrow keys, buttons, and the album behind the front cover.
import { travelTo } from './travel.js';

const FLICK_WINDOW = 90; // ms of a gesture that decide its speed

export function initDeck(scene, albums, { onAlbum }) {
  const view = document.querySelector('[data-deck]');
  const caption = document.querySelector('[data-deck-caption]');
  const status = document.querySelector('[data-deck-status]');
  const [previous, next, open] = ['previous', 'next', 'open'].map((name) => document.querySelector(`[data-deck-${name}]`));
  const sheet = document.querySelector('[data-deck-album]');
  const section = view.closest('section');
  // While the page shows its plain form, the shelf of pictures scrolls by itself.
  const playing = () => document.documentElement.classList.contains('webgl');
  let current = -1;
  let spoken = 0;

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const respect = () => { scene.motion.reduced = calm.matches; };
  calm.addEventListener('change', respect);
  respect();

  /** Called whenever another album passes the middle. */
  function show(index) {
    if (index === current) return;
    const first = current < 0;
    current = index;
    const { artist, album, tracks } = albums[index];
    caption.querySelector('strong').textContent = album;
    caption.querySelector('span').textContent = artist;
    previous.setAttribute('aria-disabled', String(index === 0));
    next.setAttribute('aria-disabled', String(index === albums.length - 1));
    sheet.querySelector('.deck-album-title').textContent = album;
    sheet.querySelector('.deck-album-artist').textContent = artist;
    sheet.querySelector('.deck-tracks').replaceChildren(...tracks.map(([title, length]) => {
      const item = document.createElement('li');
      const time = document.createElement('time');
      time.textContent = length;
      item.append(title, time);
      return item;
    }));
    onAlbum(albums[index]);
    // Screen readers hear of an album once the covers rest, not of every one that flies past.
    clearTimeout(spoken);
    if (first) return;
    spoken = setTimeout(() => {
      status.textContent = status.dataset.position.replace('{n}', index + 1).replace('{total}', albums.length).replace('{album}', album).replace('{artist}', artist);
    }, 350);
  }

  function setOpen(isOpen) {
    // Only the deck itself has room for an album. Whoever opens one early is taken there.
    if (isOpen && section.getBoundingClientRect().top > 1) travelTo(section);
    scene.open(isOpen);
    sheet.hidden = !isOpen;
    open.setAttribute('aria-expanded', String(isOpen));
    open.textContent = isOpen ? open.dataset.labelClose : open.dataset.labelOpen;
    document.documentElement.classList.toggle('album-open', isOpen);
  }
  const isOpen = () => !sheet.hidden;
  const step = (direction) => {
    if (isOpen()) setOpen(false);
    scene.goTo((scene.motion.moving ? scene.motion.target : scene.index) + direction, scene.motion.velocity);
  };

  previous.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  open.addEventListener('click', () => setOpen(!isOpen()));
  sheet.querySelector('[data-deck-cover]').addEventListener('click', () => setOpen(false));
  section.addEventListener('keydown', ({ key }) => {
    if (key !== 'Escape' || !isOpen()) return;
    // The list that has the focus is about to go. Not in setOpen(): whoever scrolls on closes the album, too.
    if (sheet.contains(document.activeElement)) open.focus({ preventScroll: true });
    setOpen(false);
  });

  view.addEventListener('keydown', (event) => {
    const moves = { ArrowLeft: () => step(-1), ArrowRight: () => step(1), Home: () => scene.goTo(0), End: () => scene.goTo(albums.length - 1), Enter: () => setOpen(!isOpen()) };
    if (!moves[event.key] || !playing()) return;
    event.preventDefault();
    moves[event.key]();
  });

  // One finger or the mouse. Vertical swipes stay with the page (touch-action: pan-y).
  let gesture = null;
  view.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !event.isPrimary || !playing()) return;
    gesture = { id: event.pointerId, start: event.clientX, x: event.clientX, y: event.clientY, trail: [[event.timeStamp, event.clientX]], moved: false };
    // Whatever happens to the pointer, its end is heard here.
    view.setPointerCapture(event.pointerId);
    scene.hold();
  });
  view.addEventListener('pointermove', (event) => {
    if (gesture?.id !== event.pointerId) return;
    if (!gesture.moved && Math.abs(event.clientX - gesture.start) < 5) return;
    if (!gesture.moved) {
      gesture.moved = true;
      if (isOpen()) setOpen(false);
    }
    scene.drag(event.clientX - gesture.x);
    gesture.x = event.clientX;
    gesture.trail.push([event.timeStamp, event.clientX]);
    while (event.timeStamp - gesture.trail[0][0] > FLICK_WINDOW) gesture.trail.shift();
  });
  const finish = (event) => {
    if (gesture?.id !== event.pointerId) return;
    const { trail, moved, start, y } = gesture;
    gesture = null;
    if (!moved) {
      // A tap: a side cover comes to the front, the front cover opens its album.
      scene.release();
      if (event.type !== 'pointerup' || Math.abs(event.clientY - y) > 10) return;
      const box = view.getBoundingClientRect();
      const offset = (start - box.left - box.width / 2) / scene.pixelsPerAlbum;
      if (Math.abs(offset) < 0.55) setOpen(!isOpen());
      else step(Math.sign(offset) * Math.max(1, Math.round((Math.abs(offset) - 1) / 0.4) + 1));
      return;
    }
    const [time, x] = trail[0];
    const elapsed = event.timeStamp - time;
    scene.release(elapsed > 0 ? ((event.clientX - x) / elapsed) * 1000 : 0);
  };
  view.addEventListener('pointerup', finish);
  view.addEventListener('pointercancel', finish);
  view.addEventListener('lostpointercapture', finish);

  // A sideways wheel or trackpad swipe turns the covers, too.
  let wheel = 0;
  view.addEventListener('wheel', (event) => {
    if (Math.abs(event.deltaX) <= Math.abs(event.deltaY) || !playing()) return;
    event.preventDefault();
    wheel += event.deltaX;
    if (Math.abs(wheel) > 60) {
      step(Math.sign(wheel));
      wheel = 0;
    }
  }, { passive: false });

  show(scene.index);
  return { show, close: () => { if (isOpen()) setOpen(false); } };
}
