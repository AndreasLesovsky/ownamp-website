// The music moves to the watch, the phone stays behind.
// Beat 1: the phone shows the album, the covers leave its screen. Beat 2: they fly to the watch, a ring
// around its glass counts them in. Beat 3: the phone sinks into the dark, the watch comes to the front and
// its covers turn with the bezel.
import { CatmullRomCurve3, CylinderGeometry, CircleGeometry, ExtrudeGeometry, Group, LatheGeometry, MathUtils, Mesh, Shape, Vector2, Vector3 } from 'three';
import { plateGeometry } from '../geometry.js';
import { phoneMaterial, platinumMaterial, recordMaterial, strapMaterial, watchFaceMaterial } from '../materials.js';
import { loadTexture, upload } from '../textures.js';
import { shared } from '../shaders.js';

const { lerp, smoothstep, clamp } = MathUtils;
const RADIANS = Math.PI / 180;

function caseGeometry() {
  // Half profile of the case, from the glass over a coin-edged bezel to the back.
  const profile = [[0.44, 0.1], [0.472, 0.108], [0.5, 0.1], [0.512, 0.078], [0.512, 0.052], [0.528, 0.044], [0.536, 0.02], [0.536, -0.05], [0.516, -0.088], [0.44, -0.108], [0.001, -0.112]];
  const geometry = new LatheGeometry(profile.map(([r, z]) => new Vector2(r, z)), 96);
  geometry.rotateX(Math.PI / 2);
  return geometry;
}

function strapGeometry(direction) {
  // A flat band that leaves the case and bends backwards around the wrist.
  const width = 0.4;
  const shape = new Shape();
  shape.moveTo(-width / 2, -0.028);
  shape.lineTo(width / 2, -0.028);
  shape.quadraticCurveTo(width / 2 + 0.012, 0, width / 2, 0.028);
  shape.lineTo(-width / 2, 0.028);
  shape.quadraticCurveTo(-width / 2 - 0.012, 0, -width / 2, -0.028);
  const path = new CatmullRomCurve3([[0, 0.44, -0.02], [0, 0.62, -0.05], [0, 0.86, -0.2], [0, 1.0, -0.5], [0, 0.98, -0.86], [0, 0.8, -1.16]].map(([x, y, z]) => new Vector3(x, y * direction, z)));
  return new ExtrudeGeometry(shape, { steps: 40, extrudePath: path, curveSegments: 4 });
}

export class WatchScene {
  root = new Group();
  sections = ['watch'];
  #flying = [];
  #steps = [];
  #screens = {};

  /**
   * `pictures`: phone { black, silver }, watch { receiving, player, steps[] }, those of the watch per `size`;
   * `covers`: textures shared with the shelf.
   */
  constructor(pictures, covers, size) {
    this.pictures = pictures;
    this.size = size;
    this.covers = covers;
  }

  async build() {
    this.phone = new Mesh(plateGeometry(10, 3), phoneMaterial());
    this.phone.frustumCulled = false;

    this.watch = new Group();
    const metal = platinumMaterial({ pillow: [0, 0] });
    this.face = new Mesh(new CircleGeometry(0.474, 72), watchFaceMaterial());
    this.face.position.z = 0.1;
    const crown = new Mesh(new CylinderGeometry(0.052, 0.052, 0.06, 28), metal);
    crown.rotation.z = Math.PI / 2;
    crown.position.set(0.562, 0.12, -0.01);
    const button = new Mesh(new CylinderGeometry(0.036, 0.036, 0.036, 20), metal);
    button.rotation.z = Math.PI / 2;
    button.position.set(0.545, -0.16, -0.01);
    this.crown = crown;
    const strap = strapMaterial();
    this.watch.add(new Mesh(caseGeometry(), metal), this.face, crown, button, new Mesh(strapGeometry(1), strap), new Mesh(strapGeometry(-1), strap));

    const shape = plateGeometry(4, 2);
    for (let i = 0; i < 5; i++) {
      const material = recordMaterial();
      material.uniforms.uSize.value.set(1, 1, 0.05);
      material.uniforms.uFrame.value.set(0.008, 0);
      const mesh = new Mesh(shape, material);
      mesh.frustumCulled = false;
      this.#flying.push(mesh);
    }
    this.root.add(this.phone, this.watch, ...this.#flying);
  }

  async load(renderer, silver) {
    const take = async (url) => {
      const texture = await loadTexture(url).catch(() => null);
      if (texture) await upload(renderer, texture);
      this.stage?.wake();
      return texture;
    };
    const key = silver ? 'silver' : 'black';
    this.#screens[key] ??= await take(this.pictures.phone[key]);
    if (this.#steps.length) return;
    const { receiving, steps, player } = this.pictures.watch;
    this.#steps = [await take(receiving[this.size])];
    for (const step of steps) this.#steps.push(await take(step[this.size]));
    this.player = await take(player[this.size]);
  }

  update(progress, state, stage) {
    this.stage = stage;
    const { camera } = stage;
    const { portrait, pointer } = state;
    const enter = smoothstep(progress, 0, lerp(0.16, 0.1, portrait));
    const send = smoothstep(progress, 0.22, 0.52);
    const go = smoothstep(progress, 0.52, 0.66);

    const fov = 26;
    const tangent = Math.tan((fov / 2) * RADIANS);
    const distance = lerp(4.6, 6.4, portrait);
    camera.fov = fov;
    camera.position.set(0, 0.08, distance);
    camera.rotation.set(0, 0, 0);
    // Height of the window at which the devices are centred. They rise into the picture from its lower edge;
    // on a tall window they first stand below the headline, then above the texts.
    const { top, bottom, headline } = stage.frames.watch ?? { top: 0, bottom: state.height, headline: 0 };
    const tall = lerp(headline + state.height, top + bottom, smoothstep(progress, 0.12, 0.2)) / 2 / state.height;
    const centre = lerp(0.545, tall, portrait) + lerp(0.8, 0, enter);
    camera.setViewOffset(state.width, state.height, 0, (0.5 - centre) * state.height, state.width, state.height);
    const half = tangent * distance * state.aspect;

    // Phone on the left, watch on the right; on a tall window the watch stands in front of the phone.
    const phoneX = lerp(half * 0.19, -0.34, portrait);
    this.phone.position.set(lerp(phoneX, phoneX - lerp(0.9, 0.5, portrait), go), -go * 0.25, go * -2.6);
    this.phone.rotation.set(0, 0.42 + pointer.x * 0.08 - go * 0.9, 0);
    this.phone.scale.setScalar(lerp(1.24, 1.12, portrait));
    const phone = this.phone.material.uniforms;
    phone.uPresence.value = 1 - smoothstep(progress, 0.55, 0.68);
    phone.uPower.value = smoothstep(progress, 0.06, 0.16) * (1 - go);
    phone.uFirst.value = phone.uSecond.value = this.#screens[state.finish > 0.5 ? 'silver' : 'black'] ?? Object.values(this.#screens)[0] ?? null;
    this.phone.visible = phone.uPresence.value > 0.004;

    const rest = lerp(half * 0.66, 0.345, portrait);
    const front = lerp(half * 0.3, 0, portrait);
    const arrive = smoothstep(progress, 0.02, 0.22);
    // The watch stands on its band, as in a shop window, until it comes to the front.
    this.watch.position.set(lerp(rest, front, go), lerp(0.14, 0, portrait) - go * lerp(0.1, 0, portrait), lerp(-0.6, 0.2, arrive) + go * 0.7);
    this.watch.rotation.set(-0.12 + pointer.y * -0.05, -0.5 + go * 0.3 + pointer.x * 0.14 + Math.sin(progress * 14) * 0.05, 0.02);
    this.watch.scale.setScalar(lerp(lerp(0.76, 0.6, portrait), lerp(1.16, 0.92, portrait), go));

    // Its display: receiving, then the covers that the bezel turns, step by step.
    const face = this.face.material.uniforms;
    const count = this.#steps.length;
    const turn = smoothstep(progress, 0.58, 0.8) * Math.max(0, count - 2);
    const index = send < 0.98 || count < 2 ? 0 : 1 + Math.min(Math.floor(turn), count - 2);
    face.uFirst.value = this.#steps[index] ?? null;
    face.uSecond.value = this.#steps[Math.min(index + 1, count - 1)] ?? null;
    face.uMix.value = index === 0 ? 0 : smoothstep(turn % 1, 0.25, 0.75) * (index < count - 1 ? 1 : 0);
    face.uPower.value = count ? smoothstep(progress, 0.14, 0.24) : 0;
    face.uRing.value = send * (1 - smoothstep(progress, 0.54, 0.6));
    this.crown.rotation.x = turn * 1.4;

    // Covers on their way: from the middle of the CoverDeck on the screen, over an arc, into the glass.
    this.#flying.forEach((mesh, i) => {
      const t = clamp((progress - 0.2 - i * 0.045) / 0.16, 0, 1);
      const texture = this.covers[i]?.value ?? null;
      mesh.visible = t > 0 && t < 1 && texture !== null;
      if (!mesh.visible) return;
      const s = t * t * (3 - 2 * t);
      const { uniforms } = mesh.material;
      uniforms.uCover.value = texture;
      uniforms.uReady.value = 1;
      const from = this.phone.position;
      const to = this.watch.position;
      mesh.position.set(lerp(from.x, to.x, s), lerp(from.y + 0.03, to.y, s) + Math.sin(s * Math.PI) * lerp(0.5, 0.42, portrait), lerp(from.z + 0.08, to.z + 0.16, s) + Math.sin(s * Math.PI) * 0.7);
      mesh.rotation.set(Math.sin(s * Math.PI) * -0.35, lerp(0.42, -0.5, s) + Math.sin(s * Math.PI * 2) * 0.55, Math.sin(s * Math.PI) * 0.16);
      mesh.scale.setScalar(lerp(0.36, 0.2, s) * smoothstep(t, 0, 0.14) * (1 - smoothstep(t, 0.9, 1) * 0.8));
    });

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
}
