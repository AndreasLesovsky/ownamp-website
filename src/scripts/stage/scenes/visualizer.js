// The visualizer fills the window through the seven openings of the mark, changes its picture column by
// column, closes into the mark again and leaves the stage to the next section.
import { Group, LinearFilter, MathUtils, Mesh, NoColorSpace, PlaneGeometry, VideoTexture } from 'three';
import { visualMaterial } from '../materials.js';
import { shared } from '../shaders.js';
import { loadTexture, upload } from '../textures.js';

const { lerp, smoothstep, clamp } = MathUtils;

/** When each picture takes over; choreography.js shows the names at the same places. */
const PICTURE_STARTS = [0, 0.34, 0.445, 0.55, 0.655];
const CHANGE = 0.035;

export class VisualizerScene {
  root = new Group();
  sections = ['visualizer'];
  reflects = false;
  paused = false;
  #clips = [];
  #stills = {}; // the first pictures of all clips, per shape of the window
  #last = 0;
  #there = 0; // 0 while somebody rushes past and no clip has been requested

  /**
   * `clips`: [{ wide, tall }], per picture the addresses of the videos and of their first pictures: { video, first }.
   * `onPlay` hears whether the browser plays them: one that saves energy may refuse.
   */
  constructor(clips, { onPlay = () => {} } = {}) { Object.assign(this, { clips, onPlay }); }

  async build() {
    this.quad = new Mesh(new PlaneGeometry(2, 2), visualMaterial());
    this.quad.frustumCulled = false;
    this.root.add(this.quad);
  }

  /** A clip is requested when its picture is next, and not by somebody who only rushes past. */
  #clip(index, stage, rushing) {
    if (index < 0 || index >= this.clips.length) return null;
    const tall = stage.state.aspect < 0.9;
    const shape = tall ? 'tall' : 'wide';
    const known = this.#clips[index];
    if (known?.tall === tall) return known;
    if (rushing) return null;
    known?.video.pause();
    const video = Object.assign(document.createElement('video'), { muted: true, loop: true, playsInline: true, preload: 'auto', src: this.clips[index][shape].video });
    const texture = Object.assign(new VideoTexture(video), { colorSpace: NoColorSpace, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false });
    // On a slow line a clip comes later than it is needed. Its first picture stands in, so nobody sees the change. All
    // of them together weigh a tenth of one clip and come with the first.
    this.#stills[shape] ??= this.clips.map(({ [shape]: { first } }) => this.#still(first, stage));
    const clip = { video, texture, tall, ready: 0, still: this.#stills[shape][index] };
    // New pictures wake the stage, so it draws as often as the clip has pictures and no more. A clip starts
    // again with every loop; one request at a time is enough.
    let waiting = false;
    const next = () => {
      if (waiting || !video.requestVideoFrameCallback) return;
      waiting = true;
      video.requestVideoFrameCallback(() => {
        waiting = false;
        stage.wake();
        if (!video.paused) next();
      });
    };
    video.addEventListener('playing', () => { stage.wake(); next(); });
    this.#clips[index] = clip;
    return clip;
  }

  #still(address, stage) {
    const still = { texture: null };
    loadTexture(address).then(async (texture) => {
      await upload(stage.renderer, texture);
      still.texture = texture;
      stage.wake();
    }, () => {});
    return still;
  }

  setPaused(paused, stage) {
    this.paused = paused;
    stage.wake();
  }

  rest() { for (const clip of this.#clips) clip?.video.pause(); }

  update(progress, state, stage) {
    const { uniforms } = this.quad.material;
    const { portrait, aspect } = state;
    const active = PICTURE_STARTS.reduce((found, start, i) => (progress >= start - CHANGE ? i : found), 0);
    const start = PICTURE_STARTS[active];
    const change = active ? smoothstep(progress, start - CHANGE, start + CHANGE) : 1;

    const rushing = Math.abs(progress - this.#last) > 0.7 * state.dt;
    this.#last = progress;
    const first = this.#clip(change < 1 ? active - 1 : active, stage, rushing);
    const second = change < 1 ? this.#clip(active, stage, rushing) : null;
    if (progress > start + 0.03) this.#clip(active + 1, stage, rushing);

    this.#there = first ? Math.min(1, this.#there + state.dt * 4) : 0;
    let loading = this.#there < 1;
    this.#clips.forEach((clip) => {
      if (!clip) return;
      const wanted = (clip === first || clip === second) && !this.paused && progress < 0.87;
      if (wanted && clip.video.paused) clip.video.play().then(() => this.onPlay(true), ({ name }) => { if (name !== 'AbortError') this.onPlay(false); });
      if (!wanted && !clip.video.paused) clip.video.pause();
      if ((clip.video.readyState >= 2 || clip.still.texture) && clip.ready < 1) {
        clip.ready = Math.min(1, clip.ready + state.dt * 2.5);
        loading = true;
      }
    });
    const show = (clip, picture, fit) => {
      const { videoWidth: w = 0, videoHeight: h = 0 } = clip?.video ?? {};
      const running = clip?.video.readyState >= 2;
      const { width = w, height = h } = running ? {} : clip?.still.texture?.image ?? {};
      const ratio = width && height ? width / height : aspect;
      picture.value = running ? clip.texture : clip?.still.texture ?? null;
      fit.value.set(Math.min(1, aspect / ratio), Math.min(1, ratio / aspect));
    };
    show(first, uniforms.uFirst, uniforms.uFirstFit);
    show(second ?? first, uniforms.uSecond, uniforms.uSecondFit);
    uniforms.uMix.value = second ? change : 0;
    uniforms.uPower.value = first?.ready ?? 0;

    // It lights up when the headline has reached its place, and it is closed and gone before the headline of the next
    // section rises: no text ever crosses the pictures.
    const open = smoothstep(progress, 0.11, 0.25) * (1 - smoothstep(progress, 0.725, 0.815));
    uniforms.uOpen.value = open;
    uniforms.uPresence.value = smoothstep(progress, 0, 0.055) * (1 - smoothstep(progress, 0.808, 0.866)) * this.#there;
    // The mark at the beginning stands in the room below the headline.
    const room = 1 - (stage.frames.visualizer?.headline ?? 0) / state.height;
    const unit = lerp(0.46, 0.27, portrait) * lerp(clamp(aspect / 1.6, 0.7, 1), 1, portrait);
    uniforms.uUnit.value = Math.min(unit, room * 0.72) * lerp(1, 0.8, smoothstep(progress, 0.75, 0.866));
    uniforms.uCenter.value.set(0.5, Math.min(lerp(0.34, 0.33, portrait), room * 0.47));

    stage.camera.position.set(0, 0, 5);
    stage.camera.rotation.set(0, 0, 0);
    shared.uHorizon.value = 0.2;
    shared.uSpot.value.set(0.5, 0.5, 0.6, 0.6);
    shared.uPool.value.set(0.5, 0.2, 0.4, 0.3);
    shared.uShade.value = 0.4 * (1 - state.finish);
    // Whoever only seemed to rush, after a reload for example, gets the clip with the next picture.
    return loading || rushing;
  }
}
