// Spatial arrangement of CoverDeck, ported from the app (CoverFlowGeometry.kt). Lengths are multiples of the
// centred cover's edge. A distance is the signed album distance from the centre: index - position.

const RADIANS = Math.PI / 180;
const PAIR_SAMPLES = 200;
const MIN_SCALE = 0.1;
// 4 dp of a cover that is about 230 dp wide on a phone.
const MIN_COVER_GAP = 4 / 230;

/** The values of the app's four themes (NanoTheme.kt, Retro2000Theme.kt, HiFiTheme.kt, AmbientTheme.kt). */
export const looks = {
  nano: { angle: 62, centerGap: 0.62, spacing: 0.24, scale: 0.82, falloff: 0.02, camera: 2.2, dim: 0.35, reflection: 0.42, reflectionAlpha: 0.32, friction: 1.6, damping: 0.86, stiffness: 220 },
  retro: { angle: 55, centerGap: 0.58, spacing: 0.2, scale: 0.78, falloff: 0.03, camera: 2, dim: 0.45, reflection: 0.22, reflectionAlpha: 0.16, friction: 2, damping: 1, stiffness: 260 },
  hifi: { angle: 48, centerGap: 0.66, spacing: 0.16, scale: 0.86, falloff: 0.015, camera: 2.6, dim: 0.25, reflection: 0.18, reflectionAlpha: 0.22, friction: 1.4, damping: 0.8, stiffness: 200 },
  ambient: { angle: 38, centerGap: 0.7, spacing: 0.3, scale: 0.8, falloff: 0.04, camera: 3.2, dim: 0.5, reflection: 0.36, reflectionAlpha: 0.28, friction: 1.2, damping: 1, stiffness: 140 },
};

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

export class DeckGeometry {
  /**
   * `gap`: smallest distance between the two covers nearest the centre, at every moment of a movement.
   * `depth`: thickness of the covers where they stand as solid cases in one room. The covers of the app are flat, and
   * each has a camera of its own.
   */
  constructor(look, { gap = MIN_COVER_GAP, depth = 0 } = {}) {
    this.look = look;
    this.depth = depth;
    this.centerGap = Math.max(look.centerGap, this.#widestCenterPair() + gap);
  }

  /** Horizontal offset of a cover from the centre. */
  x(distance) {
    const steps = Math.abs(distance);
    return Math.sign(distance) * (this.centerGap * Math.min(steps, 1) + this.look.spacing * Math.max(steps - 1, 0));
  }

  /** Turn around the vertical axis in radians, as three.js counts it: side covers face the centre. */
  turn(distance) {
    return -clamp(distance, -1, 1) * this.look.angle * RADIANS;
  }

  scale(distance) {
    const steps = Math.abs(distance);
    const depth = (1 - this.look.scale) * Math.min(steps, 1) + this.look.falloff * Math.max(steps - 1, 0);
    return Math.max(1 - depth, MIN_SCALE);
  }

  /** Shade of a side cover, 0 for the centred one. */
  dim(distance) {
    return this.look.dim * Math.min(Math.abs(distance), 1);
  }

  /** From a cover's centre to its projected edge on the side that faces the middle. */
  #innerHalfWidth(distance) {
    const half = this.scale(distance) / 2;
    const angle = Math.abs(this.turn(distance));
    if (this.depth) return half * (Math.cos(angle) + this.depth * Math.sin(angle));
    const depth = half * Math.sin(angle);
    return (half * Math.cos(angle) * this.look.camera) / (this.look.camera + depth);
  }

  /** The two covers nearest the centre swap places halfway between two albums, so they must never overlap. */
  #widestCenterPair() {
    let widest = 0;
    for (let sample = 0; sample <= PAIR_SAMPLES / 2; sample++) {
      const t = sample / PAIR_SAMPLES;
      widest = Math.max(widest, this.#innerHalfWidth(t) + this.#innerHalfWidth(1 - t));
    }
    return widest;
  }
}
