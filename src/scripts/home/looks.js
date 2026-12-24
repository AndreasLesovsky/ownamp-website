// The knob in the hero: chooses one of the app's four looks for the whole page.
const ORDER = ['nano', 'retro', 'hifi', 'ambient'];
const ANGLES = { nano: -78, retro: -26, hifi: 26, ambient: 78 };

/** Returns what other parts of the page do with the look: follow it, or show one for a while. */
export function initLooks() {
  const root = document.documentElement;
  const field = document.querySelector('[data-look-switch]');
  const inputs = [...field.querySelectorAll('input')];
  const listeners = new Set();
  let current = 'hifi';

  // What the page shows: the chosen look, or for a while the one a section presents.
  let shown = null;
  const present = (name) => {
    if (name === shown) return;
    shown = name;
    root.dataset.look = name;
    listeners.forEach((listener) => listener(name));
  };

  const show = (name) => {
    current = name;
    field.style.setProperty('--amp-knob-angle', `${ANGLES[name]}deg`);
    inputs.forEach((input) => { input.checked = input.value === name; });
    present(name);
  };
  inputs.forEach((input) => input.addEventListener('change', () => show(input.value)));
  turnWithPointer(field.querySelector('[data-knob]'), field, (index) => { if (ORDER[index] !== current) show(ORDER[index]); }, () => ORDER.indexOf(current));
  field.style.setProperty('--amp-knob-angle', `${ANGLES[current]}deg`);
  drawBars(document.querySelector('[data-bars]'));
  // On the way back browsers put the old choice into the field without telling anybody.
  addEventListener('pageshow', () => {
    const chosen = inputs.find((input) => input.checked).value;
    if (chosen !== current) show(chosen);
  });

  return {
    /** Shows a look without choosing it; null returns to the chosen one. */
    present: (name) => present(name ?? current),
    follow(listener) { listeners.add(listener); listener(shown ?? current); },
  };
}

// The radio buttons are the control; turning the knob is a second way to reach them. A click goes one on.
function turnWithPointer(knob, field, choose, currentIndex) {
  let start = null;
  const angleAt = (event) => {
    const box = knob.getBoundingClientRect();
    return (Math.atan2(event.clientX - box.left - box.width / 2, box.top + box.height / 2 - event.clientY) * 180) / Math.PI;
  };
  knob.addEventListener('pointerdown', (event) => {
    knob.setPointerCapture(event.pointerId);
    start = { angle: angleAt(event), index: currentIndex(), moved: false };
  });
  knob.addEventListener('pointermove', (event) => {
    if (!start) return;
    const turn = ((angleAt(event) - start.angle + 540) % 360) - 180;
    if (Math.abs(turn) > 6) start.moved = true;
    const target = ANGLES[ORDER[start.index]] + turn;
    const nearest = ORDER.reduce((best, name, i) => (Math.abs(ANGLES[name] - target) < Math.abs(ANGLES[ORDER[best]] - target) ? i : best), 0);
    if (start.moved) choose(nearest);
  });
  const end = () => {
    if (start && !start.moved) choose((start.index + 1) % ORDER.length);
    start = null;
  };
  knob.addEventListener('pointerup', end);
  knob.addEventListener('pointercancel', () => { start = null; });
}

const LEVELS = [0.38, 0.58, 0.9, 0.78, 1, 0.68, 0.48, 0.68, 0.58, 0.38, 0.28, 0.18];

function drawBars(holder) {
  holder.append(...LEVELS.map((level) => {
    const bar = document.createElement('i');
    bar.style.setProperty('--level', level);
    return bar;
  }));
}
