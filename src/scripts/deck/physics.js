// How CoverDeck moves, ported from the app (CoverFlowPhysics.kt and CoverFlowState.kt).
// Positions are fractional album indices, velocities albums per second.

const DECAY_SECONDS = 0.8; // inertia at friction 1; the look's friction divides it
const MIN_FLICK = 1; // from here a release counts as a deliberate flick
const HANDOVER = 0.25; // inertia this slow hands over to the snap spring
const EPSILON = 1e-3;

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

const neighbour = (position, velocity) => (velocity > 0 ? Math.floor(position + EPSILON) + 1 : Math.ceil(position - EPSILON) - 1);

/** The album a deck released at `position` with `velocity` settles on. */
export function targetIndex(position, velocity, count, friction, reduced = false) {
  if (count <= 0) return 0;
  let target = Math.round(position);
  if (Math.abs(velocity) >= MIN_FLICK) {
    const next = neighbour(position, velocity);
    if (reduced) target = next;
    else {
      const rest = Math.round(position + velocity * (DECAY_SECONDS / friction));
      target = velocity > 0 ? Math.max(rest, next) : Math.min(rest, next);
    }
  }
  return clamp(target, 0, count - 1);
}

/** Time constant that carries the inertia exactly to `target`; null when the spring settles alone. */
export function inertiaTimeConstant(position, velocity, target) {
  if (Math.abs(velocity) < MIN_FLICK) return null;
  const distance = target - position;
  if (Math.abs(distance) <= 1 || distance * velocity <= 0) return null;
  return distance / velocity;
}

/** The moving deck. `step` advances it by a frame and returns whether it still moves. */
export class DeckMotion {
  position = 0;
  velocity = 0;
  target = 0;
  #phase = 'rest';
  #timeConstant = 0;

  constructor(count, look, { index = 0, reduced = false } = {}) {
    this.count = count;
    this.look = look;
    this.reduced = reduced;
    this.position = this.target = index;
  }

  get moving() { return this.#phase !== 'rest'; }
  get index() { return clamp(Math.round(this.position), 0, this.count - 1); }

  hold() {
    this.#phase = 'held';
    this.velocity = 0;
  }

  drag(albums) {
    this.position = clamp(this.position + albums, 0, this.count - 1);
  }

  release(velocity = 0) {
    this.#settle(targetIndex(this.position, velocity, this.count, this.look.friction, this.reduced), velocity);
  }

  goTo(index, velocity = 0) {
    this.#settle(clamp(index, 0, this.count - 1), velocity);
  }

  #settle(target, velocity) {
    this.target = target;
    if (this.reduced) {
      this.position = target;
      this.velocity = 0;
      this.#phase = 'rest';
      return;
    }
    this.velocity = velocity;
    const constant = inertiaTimeConstant(this.position, velocity, target);
    this.#phase = constant === null ? 'spring' : 'inertia';
    this.#timeConstant = constant ?? 0;
  }

  step(seconds) {
    if (this.#phase === 'inertia') {
      const decay = Math.exp(-seconds / this.#timeConstant);
      this.position = this.target - (this.target - this.position) * decay;
      this.velocity *= decay;
      if (Math.abs(this.velocity) <= HANDOVER) this.#phase = 'spring';
    } else if (this.#phase === 'spring') {
      this.#spring(seconds);
    }
    return this.moving;
  }

  // Damped spring in small fixed steps, so the result does not depend on the frame rate.
  #spring(seconds) {
    const { stiffness, damping } = this.look;
    const friction = 2 * damping * Math.sqrt(stiffness);
    const steps = Math.max(1, Math.ceil(seconds / 0.002));
    const dt = seconds / steps;
    for (let i = 0; i < steps; i++) {
      this.velocity += (stiffness * (this.target - this.position) - friction * this.velocity) * dt;
      this.position += this.velocity * dt;
    }
    if (Math.abs(this.target - this.position) < 5e-4 && Math.abs(this.velocity) < 5e-3) {
      this.position = this.target;
      this.velocity = 0;
      this.#phase = 'rest';
    }
  }
}
