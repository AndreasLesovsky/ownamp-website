// The shelf that opens into CoverDeck. Serves two sections with the same records.
//
// Story: a disc turns from a line of light into a rainbow, flies into its case on a long shelf, the camera
// passes the spines, and the shelf opens from its middle: the cases turn to the visitor.
// CoverDeck: the open shelf, moved by drag, keys and buttons with the app's geometry and physics.
import { CylinderGeometry, Group, MathUtils, Mesh, RingGeometry } from 'three';
import { DeckGeometry } from '../../deck/geometry.js';
import { DeckMotion } from '../../deck/physics.js';
import { CASE, plateGeometry } from '../geometry.js';
import { discMaterial, platinumMaterial, recordMaterial } from '../materials.js';
import { drawSpines, loadTexture, upload } from '../textures.js';
import { shared } from '../shaders.js';

const { lerp, smoothstep, clamp, damp } = MathUtils;
const RADIANS = Math.PI / 180;

const DEPTH = -8; // where the shelf stands, behind the mark of the hero
const FILLERS = 24; // cases on each side that only belong to the shelf, enough for a very wide window
const PITCH = 0.094; // distance between two cases on the shelf
const DISC = 0.845 / 2; // a disc in a case, 120 of 142 mm

export class ShelfScene {
  root = new Group();
  sections = ['story', 'deck'];
  pixelsPerAlbum = 300; // measured with every picture
  #records = [];
  #disc = new Group();
  #deck;
  #album = 0; // how far the front album is open
  #albumGoal = 0;
  #listeners = { index: () => {} };
  #lastIndex = -1;

  constructor(albums, { start, onIndex } = {}) {
    this.albums = albums;
    this.start = start;
    if (onIndex) this.#listeners.index = onIndex;
  }

  async build(stage) {
    this.stage = stage;
    this.motion = new DeckMotion(this.albums.length, stage.state.look, { index: this.start });

    const spines = drawSpines(this.albums);
    const shape = plateGeometry(5, 2);
    const count = this.albums.length + 2 * FILLERS;
    for (let slot = 0; slot < count; slot++) {
      const album = slot - FILLERS;
      const own = album >= 0 && album < this.albums.length;
      const material = recordMaterial({ spine: ((album % 16) + 16) % 16 });
      material.uniforms.uSpines.value = spines;
      const mesh = new Mesh(shape, material);
      mesh.frustumCulled = false;
      this.root.add(mesh);
      this.#records.push({ mesh, material, album, own });
    }

    const face = new Mesh(new RingGeometry(DISC * 0.125, DISC, 96, 1), discMaterial());
    // Turned to its edge the disc is a line of light, so the rim has a body.
    const rim = new Mesh(new CylinderGeometry(DISC, DISC, 0.006, 96, 1, true), platinumMaterial({ tone: 2.2, pillow: [0, 0] }));
    rim.rotation.x = Math.PI / 2;
    this.#disc.add(face, rim);
    this.root.add(this.#disc);
    this.root.position.z = 0;
  }

  /** Loads the covers four at a time, the visible ones first. One that fails stays a dark record. */
  async load(renderer, size) {
    const order = [...this.albums.keys()].sort((a, b) => Math.abs(a - this.start) - Math.abs(b - this.start));
    let uploads = Promise.resolve(); // the graphics card takes one after the other
    const take = async () => {
      while (order.length) {
        const index = order.shift();
        const texture = await loadTexture(this.albums[index].texture[size]).catch(() => null);
        if (!texture) continue;
        uploads = uploads.then(() => upload(renderer, texture));
        await uploads;
        const { material } = this.#records[index + FILLERS];
        material.uniforms.uCover.value = texture;
        this.#records[index + FILLERS].fade = true;
        this.stage.wake();
      }
    };
    await Promise.all([take(), take(), take(), take()]);
  }

  /** Uniforms that hold the covers of some albums, for scenes that show the same records. */
  covers(indices) { return indices.map((index) => this.#records[index + FILLERS].material.uniforms.uCover); }

  // Interaction, called by the page.
  get index() { return this.motion.index; }
  hold() { this.motion.hold(); this.stage.wake(); }
  /** `pixels` of pointer travel; one album is as wide as the way of a cover from the middle to the side. */
  drag(pixels) { this.motion.drag(-pixels / this.pixelsPerAlbum); this.stage.wake(); }
  release(pixelsPerSecond = 0) { this.motion.release(-pixelsPerSecond / this.pixelsPerAlbum); this.stage.wake(); }
  goTo(index, velocity) { this.motion.goTo(index, velocity); this.stage.wake(); }
  open(open) { this.#albumGoal = open ? 1 : 0; this.stage.wake(); }

  update(progress, state, stage, section) {
    const story = section === 'story' ? progress : 1;
    const deck = section === 'deck' ? progress : 0;
    const { camera } = stage;
    const { portrait } = state;
    const box = stage.frames.deck ?? { x: 0, y: state.height * 0.3, width: state.width, height: state.height * 0.4 };

    this.motion.look = state.look;
    const moving = this.motion.step(state.dt);
    this.#album = Math.abs(this.#albumGoal - this.#album) < 1e-3 ? this.#albumGoal : damp(this.#album, this.#albumGoal, 7, state.dt);

    // Camera: stands before the disc, steps back to the shelf, passes the spines, ends in front of the deck.
    const back = smoothstep(story, 0.17, 0.34);
    const pass = smoothstep(story, 0.34, 0.48) * (1 - smoothstep(story, 0.56, 0.68));
    const open = smoothstep(story, 0.6, 0.84);
    const settle = smoothstep(story, 0.74, 0.96);

    const fov = 30;
    const tangent = Math.tan((fov / 2) * RADIANS);
    // The centred cover takes the share of the free area that the app gives it.
    const edge = Math.min(box.height / (1 + 0.34), box.width * lerp(0.42, 0.62, portrait));
    const deckDistance = state.height / (2 * tangent * edge);

    let distance = lerp(7.1, lerp(3.7, 5.2, portrait), back);
    distance = lerp(distance, lerp(2.7, 3.6, portrait), pass);
    distance = lerp(distance, deckDistance, settle);
    const side = -1.35 * (smoothstep(story, 0.28, 0.42) - smoothstep(story, 0.42, 0.66));
    camera.fov = fov;
    camera.position.set(side, lerp(0, 0.1, back) + 0.12 * settle, DEPTH + distance);
    camera.rotation.set(0, -0.36 * pass, 0);
    // The lens is shifted, not tilted, so verticals stay vertical. In the story the shelf stands on a line
    // above the sentence; the deck stands where the layout has kept its place.
    const span = 2 * tangent * distance;
    const shelfLine = lerp(lerp(0.62, 0.6, portrait), 0.42, pass) - (0.5 + (camera.position.y + 0.5) / span);
    const deckLine = (box.y + box.height * 0.46) / state.height - (0.5 + camera.position.y / span);
    camera.setViewOffset(state.width, state.height, 0, -lerp(shelfLine * back, deckLine, settle) * state.height, state.width, state.height);

    shared.uFloorY.value = -0.5;
    shared.uMirrorReach.value = lerp(0.5, state.look.reflection * 1.7, settle);
    shared.uMirrorGain.value = lerp(0.3, state.look.reflectionAlpha * 1.35, settle) * lerp(1, 1.25, state.finish);
    shared.uSweep.value = story * 0.42 + deck * 0.12 + this.motion.position * 0.012 + state.pointer.x * 0.02;
    stage.setHorizon(lerp(30, 14, settle));
    shared.uSpot.value.set(0.5, 0.72, lerp(0.6, 0.55, settle), 0.62);
    shared.uPool.value.set(0.5, shared.uHorizon.value, lerp(0.5, 0.42, settle), 0.34);
    // The black room of the beginning gives way to the lit stage when the shelf opens.
    shared.uShade.value = lerp(lerp(1, 0.6, back), 0, smoothstep(story, 0.55, 0.8)) * (1 - state.finish);

    // Where the cover of an opened album stands: in the box that the layout keeps for it.
    const pixels = state.height / span;
    const room = stage.frames.album ?? box;
    const size = Math.min(room.width, room.height * 0.94) / pixels;
    const opened = {
      size,
      x: (room.x + room.width / 2 - state.width / 2) / pixels,
      y: (box.y + box.height * 0.46 - room.y - room.height / 2) / pixels + 0.5 - size / 2,
    };

    const alive = this.#arrange({ open, presence: smoothstep(story, 0.17, 0.32), deck, state, distance, opened });
    this.#turnDisc(story, state, camera);

    this.pixelsPerAlbum = this.#geometry.centerGap * pixels;
    if (this.motion.index !== this.#lastIndex) {
      this.#lastIndex = this.motion.index;
      this.#listeners.index(this.#lastIndex);
    }
    return moving || alive || this.#album !== this.#albumGoal;
  }

  #geometry = null;

  #arrange({ open, presence, deck, state, distance, opened }) {
    if (this.#geometry?.key !== state.look.angle + state.look.spacing) {
      this.#geometry = new DeckGeometry({ ...state.look }, CASE);
      this.#geometry.key = state.look.angle + state.look.spacing;
    }
    const geometry = this.#geometry;
    const position = this.motion.position;
    const leave = smoothstep(deck, 0.5, 0.8);
    let alive = false;

    for (const record of this.#records) {
      const { mesh, material, album, own } = record;
      const { uniforms } = material;
      const d = album - position;
      const steps = Math.abs(d);
      const sign = Math.sign(d) || 1;
      // The shelf opens from the middle outwards.
      const o = smoothstep(open * 1.9 - steps * 0.07, 0, 1);

      const shelfX = d * PITCH;
      const shelfTurn = -sign * 90 * RADIANS;
      const deckX = geometry.x(d);
      // The app gives every cover a camera of its own; turning by the line of sight has the same effect.
      const deckTurn = geometry.turn(d) - Math.atan2(deckX, distance) * Math.min(steps, 1);
      const scale = lerp(1, geometry.scale(d), o);

      let x = lerp(shelfX, deckX, o);
      let turn = lerp(shelfTurn, deckTurn, o);
      let z = 0;
      let y = 0;
      let size = scale;
      if (!own) x += sign * o * o * 7;

      // An opened album: the front cover moves to its place, the others step back into the dark.
      const aside = this.#album * Math.min(steps, 1);
      if (this.#album > 0) {
        const front = this.#album - aside;
        x = lerp(x + sign * aside * 0.9, opened.x, front);
        z -= aside * 1.4;
        y = lerp(y, opened.y, front);
        size = lerp(size, opened.size, front);
      }
      // At the end of the section the row runs out of the window and leaves the stage to the device.
      if (leave > 0) {
        x += sign * Math.min(steps, 1) * leave * leave * 3.5;
        z -= leave * leave * (1 - Math.min(steps, 1)) * 5;
      }

      // The light reaches the shelf from its middle.
      // The records that only fill the shelf leave when it has opened.
      // The ends of the open row dissolve into the room. At the end of the section all of them fade while they leave.
      const far = clamp((steps - 6) / 2, 0, 1) * o;
      const lit = clamp(presence * 2.2 - steps * 0.055, 0, 1) * (1 - aside) * (1 - far) * (own ? 1 : 1 - smoothstep(open, 0.62, 0.95)) * (1 - smoothstep(leave, 0.4, 1));
      mesh.visible = lit > 0.004 && Math.abs(x) < 6.5 && (own || o < 0.98);
      if (!mesh.visible) continue;
      mesh.position.set(x, -0.5 + size / 2 + y, DEPTH + z);
      mesh.rotation.y = turn;
      mesh.scale.setScalar(size);

      uniforms.uPresence.value = lit;
      uniforms.uDim.value = clamp(geometry.dim(d) * o + leave * 0.5, 0, 1);
      uniforms.uGloss.value = 1 - 0.5 * uniforms.uDim.value;
      // The chrome rim of Hi-Fi and the dark mat of Retro 2000.
      uniforms.uFrame.value.set(state.lookName === 'hifi' ? 0.011 * o : state.lookName === 'retro' ? 0.004 * o : 0, state.lookName === 'retro' ? 0.014 * o : 0);
      if (record.fade && uniforms.uReady.value < 1) {
        uniforms.uReady.value = Math.min(1, uniforms.uReady.value + state.dt * 2.5);
        alive = true;
      }
    }
    return alive;
  }

  #turnDisc(story, state, camera) {
    const disc = this.#disc;
    disc.visible = story < 0.37;
    if (!disc.visible) return;
    const reveal = smoothstep(story, 0.0, 0.17);
    const fly = smoothstep(story, 0.19, 0.35);
    const { portrait } = state;
    const reach = lerp(2.6, 3.3, portrait);
    const near = camera.position.z - reach;
    const aside = lerp(0.4, 0, portrait);
    for (const { material } of disc.children) material.uniforms.uPresence.value = smoothstep(story, 0, 0.035);
    disc.position.set(lerp(aside, 0, fly), lerp(lerp(0.12, 0.3, portrait), -0.02, fly), lerp(near, DEPTH, fly * fly));
    // A line of light at first: the edge lies exactly in the line of sight. Then the face opens, turns slowly, and
    // goes edge first into the case.
    const line = Math.PI / 2 - Math.atan(aside / reach);
    disc.rotation.set(lerp(0.0, -0.3, reveal) * (1 - fly), lerp(line, 24 * RADIANS, reveal) + fly * 66 * RADIANS, story * 9);
  }
}
