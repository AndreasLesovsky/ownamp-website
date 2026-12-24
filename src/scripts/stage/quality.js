// Keeps the stage smooth: sharpness follows the measured time per frame, not a list of devices.

/** The display's own interval between frames, measured before the first 3D frame. */
export const displayInterval = (samples = 20) => new Promise((resolve) => {
  const times = [];
  let last = 0;
  const frame = (time) => {
    if (last) times.push(time - last);
    last = time;
    if (times.length < samples) requestAnimationFrame(frame);
    else resolve(times.sort((a, b) => a - b)[samples >> 1]);
  };
  requestAnimationFrame(frame);
});

const WINDOW = 45;

/**
 * Lowers the pixel ratio until 60 frames a second hold, tries one step up when there is room, then rests.
 * If fewer pixels do not help, the processor is the limit: the sharpness comes back and onCalm() asks the
 * scenes for less work.
 */
export class Governor {
  #start;
  #times = [];
  #skip = 20;
  #first = 0;
  #calm = 0;
  #previous = 0;
  #done = false;

  constructor({ ratio, min = 0.75, max, interval, onCalm }) {
    Object.assign(this, { ratio, min, max, onCalm });
    this.#start = ratio;
    this.target = Math.max(interval, 1000 / 60) * 1.2;
  }

  /** Takes the time of a frame; returns true when the pixel ratio has changed. */
  tick(milliseconds) {
    if (this.#done || milliseconds > 250) return false;
    if (this.#skip > 0) {
      this.#skip--;
      return false;
    }
    this.#times.push(milliseconds);
    if (this.#times.length < WINDOW) return false;
    const times = this.#times.sort((a, b) => a - b);
    this.#times = [];
    const middle = times[WINDOW >> 1];
    const slow = times[Math.floor(WINDOW * 0.9)];

    if (middle > this.target) {
      if (this.#previous) {
        this.#done = true;
        return this.#set(this.#previous); // the step up was one too many
      }
      this.#first ||= middle;
      this.#calm = -1;
      if (this.ratio > this.min) return this.#set(this.ratio * 0.82);
      this.#done = true;
      this.onCalm();
      return middle > this.#first * 0.85 ? this.#set(this.#start) : false;
    }
    this.#previous = 0;
    if (this.#calm >= 0 && slow < this.target && this.ratio < this.max && ++this.#calm === 3) {
      this.#calm = 0;
      this.#previous = this.ratio;
      return this.#set(this.ratio * 1.18);
    }
    return false;
  }

  /** After a pause the first frames say nothing about the device. */
  pause() {
    this.#times = [];
    this.#skip = 20;
  }

  #set(ratio) {
    this.ratio = Math.min(this.max, Math.max(this.min, Math.round(ratio * 20) / 20));
    this.#skip = 8;
    return true;
  }
}
