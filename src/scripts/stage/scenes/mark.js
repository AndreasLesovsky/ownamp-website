// The mark: a row of platinum covers, the front one with the play symbol cut through it.
//
// Hero: the plates run past like a flicked CoverDeck and come to rest on the play cover (same inertia and
// spring as in the app). While the page scrolls, the mark turns to the visitor and the camera flies through
// the play symbol into the story.
// Finale: seven covers of the deck fold together and become the mark again.
import { Group, MathUtils, Mesh } from 'three';
import { DeckGeometry } from '../../deck/geometry.js';
import { DeckMotion } from '../../deck/physics.js';
import { CASE, CASE_RADIUS, MARK_RADIUS, markFrontGeometry, plateGeometry } from '../geometry.js';
import { markRecord, platinumMaterial, recordMaterial } from '../materials.js';
import { shared } from '../shaders.js';

const { lerp, smoothstep, clamp } = MathUtils;
const RADIANS = Math.PI / 180;
const COUNT = 15;
const CENTER = 7;

// Place and size of a cover by its distance from the front one, from the geometry of the app icon.
// The mark has three covers on each side; more appear only while the row runs past.
const PLACES = [0, 0.6194, 0.7694, 0.8694, 0.935, 0.97];
const SIZES = [1, 31 / 36, 24 / 36, 16.5 / 36, 0.28, 0];

const between = (table, position) => {
  const i = Math.min(Math.floor(position), table.length - 2);
  return lerp(table[i], table[i + 1], Math.min(position - i, 1));
};

export class MarkScene {
  root = new Group();
  sections = ['hero', 'finale'];
  #mark = new Group();
  #plates = [];
  #covers = []; // the seven plates of the finale
  #heart = null; // the front one again, once it is platinum: the play symbol is cut through it
  #motion = null;

  async build() {
    const front = new Mesh(markFrontGeometry(), platinumMaterial());
    const shape = plateGeometry();
    for (let i = 0; i < COUNT; i++) {
      const mesh = i === CENTER ? front : new Mesh(shape, markRecord(recordMaterial()));
      mesh.frustumCulled = false;
      this.#plates.push(mesh);
      this.#mark.add(mesh);
    }
    for (let i = -3; i <= 3; i++) {
      const mesh = new Mesh(shape, recordMaterial());
      mesh.frustumCulled = false;
      this.#covers.push(mesh);
    }
    this.#heart = new Mesh(front.geometry, platinumMaterial());
    this.#heart.frustumCulled = false;
    this.root.add(this.#mark, ...this.#covers, this.#heart);
    this.#motion = new DeckMotion(COUNT, { friction: 1.4, damping: 0.8, stiffness: 200 }, { index: CENTER });
  }

  /** The entrance: a flick that ends on the play cover. */
  enter() {
    if (this.#motion.reduced) return;
    this.#motion.position = -4;
    this.#motion.goTo(CENTER, 27);
  }

  arrange(position, open, distance, crowd = 0) {
    this.#plates.forEach((mesh, i) => {
      const d = i - position;
      const steps = Math.abs(d);
      const near = Math.min(steps, 1);
      const size = between(SIZES, Math.min(steps, SIZES.length - 1)) * (steps > 3 ? lerp(1 - Math.min(steps - 3, 1), 1, crowd) : 1);
      mesh.visible = size > 0.02;
      if (!mesh.visible) return;
      const x = between(PLACES, Math.min(steps, PLACES.length - 1)) + open * near * (0.18 + 0.1 * Math.max(steps - 1, 0));
      // Closed, a side cover shows exactly its edge: it lies in the line of sight.
      const closed = 90 + Math.atan(x / distance) / RADIANS - 1.2;
      mesh.scale.setScalar(size);
      mesh.position.set(Math.sign(d) * x, 0, -0.02 * steps);
      mesh.rotation.y = -Math.sign(d) * near * lerp(closed, 62, open) * RADIANS;
    });
  }

  /** Gives the finale its records: uniforms that hold the covers, from left to right. */
  setCovers(covers) { this.records = covers; }

  update(progress, state, stage, section) {
    const finale = section === 'finale';
    this.#mark.visible = !finale;
    for (const mesh of this.#covers) mesh.visible = finale;
    this.#heart.visible = false;
    return finale ? this.#fold(progress, state, stage) : this.#hero(progress, state, stage);
  }

  /** progress 0: an open deck, 0.7: seven platinum covers, 0.95: the mark. */
  #fold(progress, state, stage) {
    const { camera } = stage;
    const { portrait, pointer } = state;
    const box = stage.frames.finale;
    const fold = smoothstep(progress, 0.3, 0.72);
    const metal = smoothstep(progress, 0.42, 0.7);
    const geometry = new DeckGeometry(state.look, CASE);

    const tangent = Math.tan(10 * RADIANS);
    // The open row is wider than the mark, so its covers are smaller. On a tall window it runs out of the picture.
    const wide = lerp(lerp(2 * geometry.x(3) + 0.8, 2.7, portrait), lerp(2.4, 2.1, portrait), fold);
    const unit = Math.min(box.width / wide, box.height / 1.5);
    const distance = state.height / (2 * tangent * unit);
    camera.fov = 20;
    camera.position.set(0, 0.16, distance);
    camera.rotation.set(0, 0, 0);
    const x0 = (box.x + box.width / 2 - state.width / 2) / unit;
    const y0 = (state.height / 2 - box.y - box.height * 0.46) / unit + 0.16;
    this.#covers.forEach((mesh, i) => {
      const d = i - 3;
      const steps = Math.abs(d);
      const sign = Math.sign(d);
      const closed = -sign * (90 + Math.atan((x0 + PLACES[steps] * sign) * sign / distance) / RADIANS - 1.2) * RADIANS;
      mesh.position.set(x0 + lerp(geometry.x(d), sign * PLACES[steps], fold), y0, -0.02 * steps);
      mesh.rotation.set(0, steps ? lerp(geometry.turn(d), closed, fold) : pointer.x * 0.12, 0);
      mesh.scale.setScalar(lerp(geometry.scale(d), SIZES[steps], fold));
      const { uniforms } = mesh.material;
      const cover = this.records?.[i]?.value ?? null;
      uniforms.uCover.value = cover;
      uniforms.uReady.value = cover ? 1 : 0;
      uniforms.uMetal.value = metal;
      uniforms.uDim.value = geometry.dim(d) * (1 - metal);
      uniforms.uRadius.value = lerp(CASE_RADIUS, MARK_RADIUS, fold);
      uniforms.uBevel.value = lerp(0.008, 0.016, fold);
      uniforms.uSize.value.z = lerp(0.05, steps ? 0.085 : 0.1, fold);
      if (steps || metal < 1) return;
      mesh.visible = false;
      this.#heart.visible = true;
      this.#heart.position.copy(mesh.position);
      this.#heart.rotation.copy(mesh.rotation);
      this.#heart.material.uniforms.uPlay.value = smoothstep(progress, 0.7, 0.95);
    });
    shared.uFloorY.value = y0 - 0.512;
    shared.uMirrorReach.value = 0.5;
    shared.uMirrorGain.value = lerp(0.3, 0.42, state.finish);
    shared.uSweep.value = progress * 0.3 - 0.24 + pointer.x * 0.03;
    stage.setHorizon(distance * 1.5, shared.uFloorY.value);
    const middle = (box.x + box.width / 2) / state.width;
    shared.uSpot.value.set(middle, 1 - box.y / state.height, lerp(0.45, 0.95, portrait), 0.6);
    shared.uPool.value.set(middle, shared.uHorizon.value, lerp(0.34, 0.8, portrait), 0.3);
    return false;
  }

  #hero(progress, state, stage) {
    const { camera } = stage;
    const { portrait, pointer } = state;
    // Whoever scrolls on during the entrance finds the play cover in front all the same.
    const turning = this.#motion.moving ? this.#motion.step(state.dt * (1 + 30 * progress)) : false;
    const speed = Math.abs(this.#motion.velocity);

    const face = smoothstep(progress, 0.02, 0.44);
    const fly = clamp((progress - 0.28) / 0.7, 0, 1) ** 1.4;
    const free = 1 - face;

    // The layout keeps a box of 1200 x 820 free for the mark; its front cover is .428 of the box wide and its
    // centre lies at 46 / 43 %. On a wide window this is the pose of the hero: right of the headline, seen from
    // the left, a little above the floor.
    const box = stage.frames.hero ?? { x: state.width * 0.375, y: state.height * 0.18, width: state.width * 0.6, height: state.width * 0.41 };
    const unit = box.width * 0.428;
    const distance = state.height / (2 * Math.tan(10 * RADIANS) * unit);
    const x = (box.x + box.width * 0.4635 - state.width / 2) / unit;
    const y = (state.height / 2 - box.y - box.height * 0.43) / unit;
    this.#mark.position.set(x * free, y * free, 0);
    this.#mark.rotation.set(-pointer.y * 0.06 * free, (-0.52 + pointer.x * 0.2) * free, 0);
    this.arrange(this.#motion.position, lerp(0.42, 0.62, face), distance, Math.min(speed / 4, 1));

    // The flight ends where the edges of the symbol have left the window. The distance shrinks by the same factor on
    // every stretch of the way: the symbol grows evenly, instead of bursting at the end.
    camera.fov = lerp(20, 30, fly);
    const end = 0.15 / (Math.tan(15 * RADIANS) * Math.hypot(1, state.aspect)) - 0.05;
    const z = distance * (end / distance) ** fly;
    camera.position.set(0, lerp(0.5, 0, face), z);
    camera.lookAt(0, 0, z - 10);
    // The look-at point of the pose lies on the mark, so the lens tilts down a little.
    camera.rotation.x = -Math.atan2(camera.position.y, distance) * free;

    shared.uFloorY.value = -0.512 + this.#mark.position.y;
    shared.uMirrorGain.value = lerp(0.34, 0.5, state.finish) * lerp(1, 0.4, fly);
    shared.uMirrorReach.value = lerp(0.56, 0.26, portrait); // on a tall window the text begins right below
    // One band of light crosses the front cover while it turns; seen from the front it is free of it again.
    shared.uSweep.value = pointer.x * 0.035 + Math.sin(face * Math.PI) * 0.05 - 0.02 * face + speed * 0.004;
    stage.setHorizon(lerp(distance * 1.24, 60, fly), shared.uFloorY.value);
    const middle = lerp((box.x + box.width * 0.5) / state.width, 0.5, face);
    shared.uSpot.value.set(middle + 0.05 * free, lerp(0.76, 0.62, face), lerp(0.52, 0.95, portrait), lerp(0.62, 0.42, portrait));
    shared.uPool.value.set(middle, shared.uHorizon.value, lerp(0.34, 0.8, portrait), 0.3);
    shared.uShade.value = smoothstep(progress, 0.62, 0.95) * lerp(1, 0, state.finish);

    return turning;
  }
}
