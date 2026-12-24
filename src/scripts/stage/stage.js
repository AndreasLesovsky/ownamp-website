// The stage: one renderer, one camera, one scene at a time.
//
// The page tells the stage how far each section has been scrolled (0 to 1). The stage follows with a short
// delay, asks the scene of the section for its picture and draws it: ground, reflections, objects. It only
// draws while something moves, so a page at rest costs nothing.
import { ACESFilmicToneMapping, MathUtils, Mesh, PerspectiveCamera, PlaneGeometry, Scene, Vector2, Vector3, Vector4, WebGLRenderer } from 'three';
import { looks } from '../deck/geometry.js';
import { groundMaterial } from './materials.js';
import { shared } from './shaders.js';
import { displayInterval, Governor } from './quality.js';

const { damp } = MathUtils;

// Light each look throws on the metal: colour and strength. Ambient takes the colour of the front cover.
const lights = {
  nano: { color: [1, 1, 1], gain: 0 },
  retro: { color: [0.24, 1, 0.49], gain: 0.85 },
  hifi: { color: [1, 0.74, 0.3], gain: 0.36 },
  ambient: { color: [1, 0.6, 0.42], gain: 0.8 },
};

const MAX_PIXELS = { phone: 1.7e6, desk: 3.4e6 };
const FADE_SECONDS = 1;

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));

export class Stage {
  scenes = new Map();
  camera = new PerspectiveCamera(20, 1, 0.05, 120);
  // Everything a scene may read. Values that change by a switch glide to their goal.
  state = {
    time: 0, dt: 0, width: 1, height: 1, aspect: 1, portrait: 0, small: false,
    pointer: new Vector2(), look: { ...looks.hifi }, lookName: 'hifi', finish: 0,
  };
  // Places the layout keeps free for an object, in CSS pixels of the window: { x, y, width, height }.
  frames = {};
  #world = new Scene();
  #groundScene = new Scene();
  #goal = { pointer: new Vector2(), look: { ...looks.hifi }, finish: 0, light: { ...lights.hifi }, mirror: 1 };
  #mirror = 1; // the reflections, 0 on a processor that cannot draw everything twice
  #progress = new Map();
  #active = null;
  #frameId = 0;
  #last = 0;
  #lost = false;
  #visible = new Set(); // sections in the window that show the stage; all others cover it
  #resting = false;
  #resized = true;
  // The room behind the objects: whose it is, how it looked last, and the one before that is still fading.
  #room = { section: null, seen: null, past: null, left: 0 };

  constructor(canvas) {
    this.canvas = canvas;
    shared.uEye.value = this.camera.position;
    shared.uAccent.value = new Vector3(...lights.hifi.color);
    shared.uAccentGain.value = lights.hifi.gain;
    shared.uView.value = new Vector2(1, 1);
    shared.uSpot.value = new Vector4(0.72, 0.74, 0.52, 0.6);
    shared.uPool.value = new Vector4(0.68, 0.4, 0.34, 0.3);
    shared.uPastSpot.value = new Vector4();
    shared.uPastPool.value = new Vector4();
    shared.uPastFloor.value = new Vector2();
  }

  /** Creates the renderer. Throws when the browser has no usable WebGL 2; the page then keeps its pictures. */
  async open() {
    const interval = await displayInterval();
    const renderer = new WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
    renderer.debug.checkShaderErrors = false;
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.autoClear = false;
    this.renderer = renderer;

    const ground = new Mesh(new PlaneGeometry(2, 2), groundMaterial());
    ground.frustumCulled = false;
    this.#groundScene.add(ground);

    this.#measure();
    const ratio = Math.min(devicePixelRatio, 1.5, this.#maxRatio());
    this.governor = new Governor({ ratio, max: this.#maxRatio(), interval, onCalm: () => { this.#goal.mirror = 0; } });

    new ResizeObserver(() => { this.#resized = true; this.wake(); }).observe(this.canvas);
    const windows = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target } of entries) this.#visible[isIntersecting ? 'add' : 'delete'](target);
      this.wake();
    });
    document.querySelectorAll('[data-scene]').forEach((section) => windows.observe(section));
    document.addEventListener('visibilitychange', () => this.wake());
    this.canvas.addEventListener('webglcontextlost', () => { this.#lost = true; this.canvas.dispatchEvent(new CustomEvent('stagelost')); });
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.#lost = false;
      this.canvas.dispatchEvent(new CustomEvent('stagerestored'));
      this.wake();
    });
  }

  /** Adds a scene, compiles its materials without blocking, and makes it available to setProgress(). */
  async add(name, scene) {
    await scene.build(this);
    scene.root.visible = true;
    await this.renderer.compileAsync(scene.root, this.camera, this.#world);
    scene.root.visible = false;
    this.#world.add(scene.root);
    this.scenes.set(name, scene);
    await nextFrame();
    this.wake();
  }

  /** `name` is the section in the window, `value` how much of it has been scrolled. */
  setProgress(name, value) {
    const entry = this.#progress.get(name) ?? { value: null, goal: value };
    entry.goal = value;
    entry.value ??= value;
    this.#progress.set(name, entry);
    if (this.#active !== name) {
      // Sections meet without a gap: the old one ends where the new one begins.
      if (this.#active !== null) entry.value = value;
      this.#active = name;
    }
    this.wake();
  }

  setFrame(name, box) {
    this.frames[name] = box;
    this.wake();
  }

  setPointer(x, y) {
    this.#goal.pointer.set(x, y);
    this.wake();
  }

  setFinish(silver, immediately = false) {
    this.#goal.finish = silver ? 1 : 0;
    if (immediately) this.state.finish = this.#goal.finish;
    this.wake();
  }

  setLook(name) {
    this.state.lookName = name;
    this.#goal.look = looks[name];
    this.#goal.light = lights[name];
    this.wake();
  }

  /** Colour of the front cover, 0 to 1 per channel; Ambient lights the stage with it. */
  setCoverColor(color) {
    lights.ambient.color = color;
    this.wake();
  }

  /** At rest nothing is drawn, whatever the page tells the stage. */
  setResting(resting) {
    this.#resting = resting;
    this.#resized = true;
    this.wake();
  }

  wake() {
    if (!this.#frameId && this.#visible.size && !this.#resting && !this.#lost && !document.hidden && this.renderer) {
      this.#frameId = requestAnimationFrame((time) => this.#frame(time));
    }
  }

  #maxRatio() {
    const pixels = this.state.small ? MAX_PIXELS.phone : MAX_PIXELS.desk;
    return Math.min(devicePixelRatio, 2, Math.sqrt(pixels / (this.state.width * this.state.height)));
  }

  #measure() {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    const aspect = width / height;
    Object.assign(this.state, { width, height, aspect, small: Math.min(width, height) < 600, portrait: MathUtils.smoothstep(1.35 - aspect, 0, 0.75) });
    this.camera.aspect = aspect;
  }

  #resize() {
    this.#resized = false;
    this.#measure();
    this.governor.max = this.#maxRatio();
    this.renderer.setPixelRatio(Math.min(this.governor.ratio, this.governor.max));
    this.renderer.setSize(this.state.width, this.state.height, false);
    this.renderer.getDrawingBufferSize(shared.uView.value);
  }

  #frame(time) {
    this.#frameId = 0;
    const elapsed = this.#last ? time - this.#last : 0;
    if (elapsed && this.governor.tick(elapsed)) this.#resized = true;
    this.#last = time;
    if (this.#resized) this.#resize();
    const dt = Math.min(elapsed / 1000 || 1 / 60, 0.05);

    const moving = this.#follow(dt);
    const alive = this.draw(dt);
    if (moving || alive) this.wake();
    else {
      this.#last = 0;
      this.governor.pause();
    }
  }

  /** Lets every gliding value take a step; returns whether one is still on its way. */
  #follow(dt) {
    const { state } = this;
    const goal = this.#goal;
    let moving = false;
    const step = (value, target, speed, precision = 1e-4) => {
      if (Math.abs(target - value) < precision) return target;
      moving = true;
      return damp(value, target, speed, dt);
    };
    for (const entry of this.#progress.values()) entry.value = step(entry.value, entry.goal, 9);
    state.pointer.set(step(state.pointer.x, goal.pointer.x, 5, 1e-3), step(state.pointer.y, goal.pointer.y, 5, 1e-3));
    state.finish = step(state.finish, goal.finish, 6, 1e-3);
    for (const key of Object.keys(state.look)) state.look[key] = step(state.look[key], goal.look[key], 6, 1e-3);
    const accent = shared.uAccent.value;
    accent.set(...accent.toArray().map((channel, i) => step(channel, goal.light.color[i], 5, 1e-3)));
    shared.uAccentGain.value = step(shared.uAccentGain.value, goal.light.gain, 5, 1e-3);
    shared.uFinish.value = state.finish;
    this.#mirror = step(this.#mirror, goal.mirror, 3, 1e-2);
    return moving;
  }

  /** Draws the active scene; returns whether it wants to go on moving. */
  draw(dt) {
    const { renderer, camera, state } = this;
    const scene = this.scenes.get(this.#sceneName());
    state.dt = dt;
    state.time += dt;
    shared.uShade.value = 0;
    camera.clearViewOffset();

    let alive = false;
    if (scene) {
      for (const other of this.scenes.values()) other.root.visible = other === scene;
      alive = scene.update(this.#progress.get(this.#active)?.value ?? 0, state, this, this.#active) === true;
      alive = this.#blendRooms(dt) || alive;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
    }
    renderer.clear();
    renderer.render(this.#groundScene, camera);
    if (scene) {
      if (scene.reflects !== false && this.#mirror > 0) {
        shared.uMirrorGain.value *= this.#mirror;
        shared.uMirror.value = 1;
        renderer.render(this.#world, camera);
        renderer.clearDepth();
        shared.uMirror.value = 0;
      }
      renderer.render(this.#world, camera);
    }
    return alive;
  }

  /**
   * Every scene has a room of its own: where the floor begins, and how wall and floor are lit. When the next one takes
   * over, its room appears through the old one, so nothing behind the objects switches or slides. Returns whether that
   * is still going on.
   */
  #blendRooms(dt) {
    const room = this.#room;
    const { uSpot, uPool, uHorizon, uShade, uPast, uPastSpot, uPastPool, uPastFloor } = shared;
    if (room.section !== this.#active) {
      room.section = this.#active;
      if (room.seen) {
        // Whoever scrolls on during a change leaves a mixture of two rooms behind.
        room.past = room.left > 0 ? room.seen.map((value, i) => MathUtils.lerp(value, room.past[i], uPast.value)) : room.seen;
        room.left = 1;
      }
    }
    room.seen = [...uSpot.value.toArray(), ...uPool.value.toArray(), uHorizon.value, uShade.value];
    room.left = Math.max(0, room.left - dt / FADE_SECONDS);
    uPast.value = MathUtils.smootherstep(room.left, 0, 1);
    if (room.left > 0) {
      uPastSpot.value.fromArray(room.past, 0);
      uPastPool.value.fromArray(room.past, 4);
      uPastFloor.value.fromArray(room.past, 8);
    }
    return room.left > 0;
  }

  /** One scene may serve several sections: it lists them in `sections`. */
  #sceneName() {
    if (this.scenes.has(this.#active)) return this.#active;
    for (const [name, scene] of this.scenes) if (scene.sections?.includes(this.#active)) return name;
    return null;
  }

  /** Screen height (0 bottom, 1 top) of the line where the floor meets a wall `distance` behind the origin. */
  setHorizon(distance, floor = -0.5) {
    const { camera } = this;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const point = new Vector3(0, floor, camera.position.z - distance).project(camera);
    shared.uHorizon.value = MathUtils.clamp(point.y * 0.5 + 0.5, -1, 2);
  }
}
