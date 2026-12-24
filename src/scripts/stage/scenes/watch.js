// The music moves to the watch, the phone stays behind.
//
// Both displays are live. The phone turns to an album, a copy of its cover lifts off the glass, flies over and comes
// to rest exactly where the deck of the watch has made room for it. When all albums have arrived, the phone sinks
// into the dark, the watch comes to the front, and its bezel turns the covers.
import { Group, MathUtils, Mesh, Quaternion, Vector3 } from 'three';
import { DeckDisplay, layouts } from '../deckDisplay.js';
import { CASE_RADIUS, plateGeometry } from '../geometry.js';
import { loadLettering } from '../lettering.js';
import { PHONE, phoneMaterial, recordMaterial, WATCH_GLASS, watchFaceMaterial } from '../materials.js';
import { buildWatch } from '../models/watch.js';
import { shared } from '../shaders.js';
import { loadTexture, upload } from '../textures.js';

const { lerp, smoothstep, clamp } = MathUtils;
const RADIANS = Math.PI / 180;

// The albums that travel: how many, when each one leaves, how long it flies (in progress of the section).
const COUNT = 5;
const START = 0.19;
const INTERVAL = 0.062;
const FLIGHT = 0.105;
const leaves = (i) => START + i * INTERVAL;
const lands = (i) => leaves(i) + FLIGHT;
const LAST = lands(COUNT - 1);
// The phone goes, the watch comes to the front, the bezel turns back through the albums.
const GO = [LAST + 0.008, LAST + 0.125];
const TURN = [LAST + 0.11, LAST + 0.31];
const CLICK = 30 * RADIANS; // the bezel turns by an hour per album, so its lamp comes to rest on a full one

const ease = (value, from, to) => smoothstep(value, from, to);

export class WatchScene {
  root = new Group();
  sections = ['watch'];
  #flying = [];
  #interfaces = {};
  #lettering = null;

  /**
   * `pictures`: addresses of the interfaces: phone { black, silver }, watch; `fonts` per weight; `texts` of the app.
   * `albums`: [{ cover, album, artist, tracks }], `first` is the one the phone shows at the beginning.
   */
  constructor({ pictures, fonts, texts }, albums, { first, small }) {
    Object.assign(this, { pictures, fonts, texts, albums, first, small });
    this.travellers = albums.slice(first, first + COUNT);
    this.files = this.travellers.reduce((sum, { tracks }) => sum + tracks, 0);
  }

  async build(stage) {
    this.phone = new Mesh(plateGeometry(10, 3), phoneMaterial());
    this.phone.frustumCulled = false;
    this.face = watchFaceMaterial();
    this.model = buildWatch({ face: this.face });
    this.watch = this.model.group;

    this.phoneDeck = new DeckDisplay(layouts.phone, this.albums, this.small ? 540 : 810);
    this.watchDeck = new DeckDisplay(layouts.watch, this.travellers, this.small ? 540 : 900);
    this.phone.material.uniforms.uFirst.value = this.phone.material.uniforms.uSecond.value = this.phoneDeck.texture;
    this.face.uniforms.uPicture.value = this.watchDeck.texture;

    const shape = plateGeometry(4, 3);
    for (const { cover } of this.travellers) {
      const material = recordMaterial();
      material.uniforms.uCover = cover;
      material.uniforms.uReady.value = 1;
      const mesh = new Mesh(shape, material);
      mesh.frustumCulled = false;
      this.#flying.push(mesh);
    }
    this.root.add(this.phone, this.watch, ...this.#flying);
    for (const deck of [this.phoneDeck, this.watchDeck]) await deck.prepare(stage.renderer);
  }

  async load(renderer, silver) {
    const take = async (url) => {
      const texture = await loadTexture(url).catch(() => null);
      if (texture) await upload(renderer, texture);
      this.stage?.wake();
      return texture;
    };
    this.#lettering ??= loadLettering(this.fonts).then(() => {
      this.phoneDeck.rewrite();
      this.watchDeck.rewrite();
      this.stage?.wake();
    }, () => {});
    const finish = silver ? 'silver' : 'black';
    await Promise.all([[finish, this.pictures.phone[finish]], ['watch', this.pictures.watch]].map(async ([name, url]) => {
      this.#interfaces[name] ??= await take(url);
      const { black, silver: bright, watch } = this.#interfaces;
      if (name === 'watch') this.watchDeck.setInterface(watch);
      else if (black ?? bright) this.phoneDeck.setInterface(black ?? bright, bright ?? black);
      this.stage?.wake();
    }));
  }

  update(progress, state, stage) {
    this.stage = stage;
    const { camera } = stage;
    const { portrait, pointer } = state;
    const enter = ease(progress, 0, 0.08); // a link to the section ends here
    const go = ease(progress, ...GO);

    const fov = 26;
    const tangent = Math.tan((fov / 2) * RADIANS);
    const distance = lerp(4.6, 6.4, portrait);
    camera.fov = fov;
    camera.position.set(0, 0.08, distance);
    camera.rotation.set(0, 0, 0);
    // Height of the window at which the devices are centred. They rise into the picture from its lower edge;
    // on a tall window they first stand below the headline, then above the texts.
    const { top, bottom, headline } = stage.frames.watch ?? { top: 0, bottom: state.height, headline: 0 };
    const rise = ease(progress, 0.13, 0.2);
    const tall = lerp(headline + state.height, top + bottom, rise) / 2 / state.height;
    // Where the texts leave them little height, as on a very small phone, they are smaller.
    const fit = lerp(1, Math.min(1, (bottom - top) / state.height / 0.42), portrait * rise);
    const centre = lerp(0.545, tall, portrait) + lerp(0.8, 0, enter);
    camera.setViewOffset(state.width, state.height, 0, (0.5 - centre) * state.height, state.width, state.height);
    const half = tangent * distance * state.aspect;

    // Phone on the left, watch on the right; on a tall window the watch stands in front of the phone.
    const phoneX = lerp(half * 0.19, -0.34, portrait);
    this.phone.position.set(lerp(phoneX, phoneX - lerp(0.9, 0.5, portrait), go), -go * 0.25, go * -2.6);
    this.phone.rotation.set(0, 0.42 + pointer.x * 0.08 - go * 0.9, 0);
    this.phone.scale.setScalar(lerp(1.24, 1.12, portrait) * fit);
    const rest = lerp(half * 0.66, Math.min(0.345, half * 0.47), portrait); // its band stays inside a narrow window
    const front = lerp(half * 0.3, 0, portrait);
    const arrive = ease(progress, 0.02, 0.18);
    // The watch stands on its band, as in a shop window, until it comes to the front.
    this.watch.position.set(lerp(rest, front, go), lerp(0.14, 0, portrait) - go * lerp(0.1, 0, portrait), lerp(-0.6, 0.2, arrive) + go * 0.7);
    this.watch.rotation.set(-0.12 + pointer.y * -0.05, -0.5 + go * 0.3 + pointer.x * 0.14 + Math.sin(progress * 14) * 0.05, 0.02);
    this.watch.scale.setScalar(lerp(lerp(0.76, 0.6, portrait), lerp(1.16, 0.92, portrait), go) * fit);

    this.#showPhone(progress, state, stage, enter, go);
    this.#showWatch(progress, stage, enter);
    this.#fly(progress, portrait);

    shared.uFloorY.value = lerp(lerp(-0.624, -0.6, portrait), -1.4, go);
    shared.uMirrorReach.value = 0.7;
    shared.uMirrorGain.value = lerp(0.26, 0.36, state.finish);
    shared.uSweep.value = progress * 0.4 + pointer.x * 0.03;
    stage.setHorizon(12, shared.uFloorY.value);
    shared.uSpot.value.set(lerp(lerp(0.62, 0.72, go), 0.5, portrait), 0.6, lerp(0.55, 0.95, portrait), 0.62);
    shared.uPool.value.set(shared.uSpot.value.x, shared.uHorizon.value, lerp(0.42, 0.8, portrait), 0.3);
    shared.uShade.value = lerp(0, 0.35, go) * (1 - state.finish);
    return false;
  }

  #showPhone(progress, state, stage, enter, go) {
    const { uniforms } = this.phone.material;
    uniforms.uPresence.value = ease(enter, 0.1, 0.7) * (1 - ease(go, 0.25, 0.95));
    uniforms.uPower.value = ease(progress, 0.03, 0.08) * (1 - go);
    this.phone.visible = uniforms.uPresence.value > 0.004;
    if (!this.phone.visible) return;
    // As soon as a cover has lifted off, the deck turns to the next album.
    let position = this.first;
    for (let i = 0; i < COUNT - 1; i++) position += ease(progress, leaves(i) + 0.02, leaves(i + 1) - 0.004);
    const finish = this.#interfaces.silver && this.#interfaces.black ? state.finish : Number(Boolean(this.#interfaces.silver));
    this.phoneDeck.draw(stage.renderer, { position, finish });
  }

  #showWatch(progress, stage, enter) {
    const presence = ease(enter, 0.1, 0.7);
    this.model.setPresence(presence);
    this.face.uniforms.uPresence.value = presence;
    this.face.uniforms.uPower.value = this.#interfaces.watch ? ease(progress, 0.04, 0.09) : 0;

    // Before a cover lands, the deck moves on and leaves the place in the middle free for it.
    let position = 0;
    for (let i = 1; i < COUNT; i++) position += ease(progress, lands(i) - 0.05, lands(i) - 0.012);
    const turned = ease(progress, ...TURN) * (COUNT - 1);
    position -= turned;
    if (this.model.bezel) this.model.bezel.rotation.z = turned * CLICK;

    const waiting = this.travellers.reduce((sum, { tracks }, i) => sum + tracks * (1 - clamp((progress - leaves(i)) / FLIGHT, 0, 1)), 0);
    const files = Math.ceil(waiting - 1e-6);
    const receiving = files > 0 && files < this.files;
    const { time, one, other } = this.texts;
    this.watchDeck.say(receiving ? `${(files === 1 ? one : other).replace('{n}', files)} · ${time}` : time);
    this.watchDeck.draw(stage.renderer, {
      position,
      there: (i) => Number(progress >= lands(i)),
      mirrored: (i) => ease(progress, lands(i) - 0.022, lands(i)), // it already lies below a cover that comes down
      titled: (i) => ease(progress, lands(i) - 0.002, lands(i) + 0.012),
    });
  }

  /** Where the front cover of a display lies in the room: its centre, its turn, and its edge. */
  #berth(device, { height, cover }, { width, z }) {
    device.updateWorldMatrix(true, false);
    const quaternion = device.getWorldQuaternion(new Quaternion());
    return {
      quaternion,
      position: new Vector3(0, (height / 2 - cover.centre) * width, z).applyMatrix4(device.matrixWorld),
      normal: new Vector3(0, 0, 1).applyQuaternion(quaternion),
      edge: cover.edge * width * device.scale.x,
    };
  }

  #fly(progress, portrait) {
    const from = this.#berth(this.phone, layouts.phone, PHONE.screen);
    const to = this.#berth(this.watch, layouts.watch, WATCH_GLASS);
    const up = new Vector3(0, 1, 0);
    // Straight off one glass, over an arc, straight onto the other.
    const lift = from.position.clone().addScaledVector(from.normal, 0.75).addScaledVector(up, lerp(0.42, 0.34, portrait));
    const drop = to.position.clone().addScaledVector(to.normal, 0.85).addScaledVector(up, lerp(0.3, 0.24, portrait));

    this.#flying.forEach((mesh, i) => {
      const t = (progress - leaves(i)) / FLIGHT;
      mesh.visible = t > 0 && t < 1 && mesh.material.uniforms.uCover.value !== null;
      if (!mesh.visible) return;
      const s = t * t * (3 - 2 * t);
      const r = 1 - s;
      // On the glass it is a flat picture, in the air a record case.
      const solid = smoothstep(s, 0, 0.1) * (1 - smoothstep(s, 0.9, 1));
      const depth = lerp(0.002, 0.05, solid);
      const edge = lerp(from.edge, to.edge, s);
      const normal = from.normal.clone().lerp(to.normal, s).normalize();
      mesh.position.copy(from.position).multiplyScalar(r * r * r)
        .addScaledVector(lift, 3 * r * r * s).addScaledVector(drop, 3 * r * s * s).addScaledVector(to.position, s * s * s)
        .addScaledVector(normal, (depth / 2) * edge + 0.001);
      mesh.quaternion.slerpQuaternions(from.quaternion, to.quaternion, s);
      mesh.rotateX(Math.sin(s * Math.PI) * -0.3);
      mesh.rotateZ(Math.sin(s * Math.PI * 2) * 0.09);
      mesh.scale.setScalar(edge);
      const { uniforms } = mesh.material;
      uniforms.uSize.value.z = depth;
      uniforms.uBevel.value = Math.min(0.008, depth * 0.4);
      uniforms.uRadius.value = lerp(lerp(layouts.phone.cover.corner, layouts.watch.cover.corner, s), CASE_RADIUS, solid);
      uniforms.uGloss.value = solid;
    });
    this.#cast(this.phone, PHONE.screen.z, this.phone.material.uniforms);
    this.#cast(this.watch, WATCH_GLASS.z, this.face.uniforms);
  }

  /** The cover nearest to a display throws a shadow on it: the higher it hovers, the softer and lower. */
  #cast(device, glass, { uCast, uCastDepth }) {
    uCastDepth.value = 0;
    for (const { visible, position, scale } of this.#flying) {
      if (!visible) continue;
      const place = device.worldToLocal(position.clone());
      const height = place.z - glass;
      const depth = 0.55 * smoothstep(height, 0, 0.04) * (1 - smoothstep(height, 0.04, 0.5));
      if (depth <= uCastDepth.value) continue;
      uCastDepth.value = depth;
      uCast.value.set(place.x, place.y - height * 0.45, scale.x / device.scale.x, 0.012 + height * 0.3);
    }
  }
}
