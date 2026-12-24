// Four themes on one device. The phone turns once around itself for every theme; the picture on its screen
// changes while its back is to the visitor. The theme's name stands behind it, as large as the window.
import { Group, MathUtils, Mesh, PlaneGeometry } from 'three';
import { plateGeometry } from '../geometry.js';
import { nameMaterial, phoneMaterial } from '../materials.js';
import { drawName, loadTexture, upload } from '../textures.js';
import { shared } from '../shaders.js';

const { damp, lerp, smoothstep } = MathUtils;
const RADIANS = Math.PI / 180;
const TURN = Math.PI * 2;

/** When each theme takes over, in progress of the section; choreography.js shows the texts at the same places. */
export const THEME_STARTS = [0, 0.32, 0.48, 0.64];
const LAST = 0.82;
const HALF_TURN = 0.045;

export const themeAt = (progress) => THEME_STARTS.reduce((found, start, i) => (progress >= start ? i : found), 0);

export class ThemesScene {
  root = new Group();
  sections = ['themes'];
  #names = [];
  #screens = { black: [], silver: [] };
  #mix = null; // from the black interface to the silver one
  #loading = {};

  /** `themes`: [{ id, name, screens: { black, silver } }], addresses of the pictures. `onTheme` hears which one is shown. */
  constructor(themes, { onTheme } = {}) {
    this.themes = themes;
    this.onTheme = onTheme ?? (() => {});
  }

  async build() {
    this.phone = new Mesh(plateGeometry(10, 3), phoneMaterial());
    this.phone.frustumCulled = false;
    this.root.add(this.phone);
    for (const { name } of this.themes) {
      const { texture, aspect } = drawName(name);
      const mesh = new Mesh(new PlaneGeometry(aspect, 1), nameMaterial(texture));
      mesh.userData.aspect = aspect;
      this.#names.push(mesh);
      this.root.add(mesh);
    }
  }

  /** Pictures of the other finish follow when it is chosen. */
  load(renderer, silver) {
    const finish = silver ? 'silver' : 'black';
    return (this.#loading[finish] ??= this.#fetch(renderer, finish));
  }

  async #fetch(renderer, finish) {
    // The theme that is being shown comes first.
    const first = this.active ?? 0;
    const order = [...this.themes.keys()].sort((a, b) => Math.abs(a - first) - Math.abs(b - first));
    for (const i of order) {
      const texture = await loadTexture(this.themes[i].screens[finish]).catch(() => null);
      if (!texture) continue;
      await upload(renderer, texture);
      this.#screens[finish][i] = texture;
      this.stage?.wake();
    }
  }

  update(progress, state, stage) {
    this.stage = stage;
    const { camera } = stage;
    const { portrait, pointer } = state;
    const enter = smoothstep(progress, 0, 0.075); // a link to the section ends here
    const leave = smoothstep(progress, LAST, 1);
    const active = themeAt(progress);

    // Phone: rises out of the floor's reflection, stands a little turned, spins once per theme.
    const spin = THEME_STARTS.slice(1).reduce((sum, start) => sum + smoothstep(progress, start - HALF_TURN, start + HALF_TURN), 0);
    const idle = Math.sin(progress * 26) * 0.12;
    const { phone } = this;
    phone.rotation.set(-pointer.y * 0.05, lerp(-2.4, -0.3, enter) + idle * enter + pointer.x * 0.16 + spin * TURN, 0);
    const tall = lerp(0.72, 0.52, portrait);
    const fov = 24;
    const tangent = Math.tan((fov / 2) * RADIANS);
    const distance = 1 / (2 * tangent * tall);
    camera.fov = fov;
    camera.position.set(0, lerp(0.12, 0.02, enter), distance);
    camera.rotation.set(0, 0, 0);
    // The phone's foot stands at this height of the window. On a tall one it waits below the headline first.
    const below = (stage.frames.themes?.headline ?? 0) / state.height + 0.035 + tall;
    const foot = lerp(0.9, lerp(Math.max(below, 0.665), 0.665, smoothstep(progress, 0.105, 0.175)), portrait);
    const natural = 0.5 + (camera.position.y + 0.5) / (2 * tangent * distance);
    camera.setViewOffset(state.width, state.height, 0, -(foot - natural + lerp(0.62, 0, enter) - leave * 0.55) * state.height, state.width, state.height);
    phone.material.uniforms.uPresence.value = smoothstep(progress, 0.005, 0.07);
    // On a wide window it makes room for the headline first.
    const aside = (1 - smoothstep(progress, 0.1, 0.195)) * Number(state.aspect >= 1);
    phone.position.set(aside * tangent * distance * state.aspect * 0.5, 0, 0);

    // Until its picture has arrived, a theme shows the one of the other finish, and then changes as softly as the room.
    const { uniforms } = phone.material;
    const black = this.#screens.black[active];
    const silver = this.#screens.silver[active];
    const wanted = black && silver ? state.finish : Number(Boolean(silver));
    const jump = this.#mix === null || active !== this.active || Math.abs(wanted - this.#mix) < 1e-3;
    this.#mix = jump ? wanted : damp(this.#mix, wanted, 9, state.dt);
    if (black || silver) {
      uniforms.uFirst.value = black ?? silver;
      uniforms.uSecond.value = silver ?? black;
    }
    uniforms.uMix.value = this.#mix;
    uniforms.uPower.value = black || silver ? smoothstep(progress, 0.03, 0.075) : 0;

    shared.uFloorY.value = -0.503;
    shared.uMirrorReach.value = 0.5;
    shared.uMirrorGain.value = lerp(0.3, 0.4, state.finish);
    shared.uSweep.value = progress * 0.5 + pointer.x * 0.03;
    stage.setHorizon(9);
    shared.uSpot.value.set(0.5 + aside * 0.25, 0.62, lerp(0.5, 0.95, portrait), 0.62);
    shared.uPool.value.set(shared.uSpot.value.x, shared.uHorizon.value, lerp(0.4, 0.8, portrait), 0.36);

    // Names: on the wall behind the phone, wider than it, each for its own theme.
    const wall = -1.1;
    const wide = 2 * tangent * (distance - wall) * state.aspect;
    this.#names.forEach((mesh, i) => {
      const start = i ? THEME_STARTS[i] : 0.13;
      const end = THEME_STARTS[i + 1] ?? LAST;
      const presence = smoothstep(progress, start, start + 0.03) * (1 - smoothstep(progress, end - 0.03, end));
      mesh.visible = presence > 0.004;
      if (!mesh.visible) return;
      const scale = Math.min((wide * lerp(0.94, 0.96, portrait)) / mesh.userData.aspect, lerp(1.02, 0.6, portrait));
      // It passes behind the phone, so that every letter comes into view.
      const drift = (progress - (start + end) / 2) * lerp(-6.5, -3.2, portrait);
      mesh.scale.setScalar(scale);
      // The letters stand on the floor: their baseline is 24 % above the lower edge of the picture.
      mesh.position.set(drift, -0.5 + scale * 0.262, wall);
      mesh.material.uniforms.uPresence.value = presence * lerp(1, 0.94, state.finish);
    });

    this.active = active;
    this.onTheme(progress > 0.13 && progress < LAST ? this.themes[active].id : null);
    return this.#mix !== wanted;
  }
}
