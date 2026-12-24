// CoverDeck on the display of a device, drawn live: the interface of the app is a screenshot, its stage is cleared,
// and on it stand the covers with their reflections and the title of the front one. Sizes, angles and distances are
// those of the app (CoverFlowGeometry.kt, NanoTheme.kt), checked against its own pictures. The result is a texture
// for the glass of the device.
//
// Unit: the width of the display. y runs downwards from its upper edge.
import { DoubleSide, LinearFilter, LinearMipmapLinearFilter, Mesh, NoColorSpace, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Vector3, Vector4, WebGLRenderTarget } from 'three';
import { DeckGeometry, looks } from '../deck/geometry.js';
import { Lettering, drawArc, drawLines } from './lettering.js';

/**
 * Where the app puts things. `stage`: the rows that are cleared, and the column whose colours continue there.
 * `veil`: the light that Wear OS lays over a focused surface; it is taken off again, so both devices show the same
 * colours.
 */
export const layouts = {
  phone: {
    height: 2340 / 1080,
    cover: { edge: 0.5796, centre: 1.0306, gap: 4 / 238, corner: 0.0168 },
    neighbours: 3,
    stage: { top: 0.373, first: 0.373, from: 0.67, to: 1.603, bottom: 1.935, column: 0.012, veil: 0 },
    lines: [{ size: 0.0408, weight: 500, baseline: 1.4797 }, { size: 0.0361, weight: 400, baseline: 1.5252 }],
  },
  watch: {
    height: 1,
    cover: { edge: 0.4106, centre: 0.3253, gap: 4 / 95, corner: 0.022 },
    neighbours: 1,
    stage: { top: 0, first: 0.108, from: 0.108, to: 0.765, bottom: 0.772, column: 0.5, veil: 0.102 },
    lines: [{ size: 0.0642, weight: 500, baseline: 0.6756 }, { size: 0.0561, weight: 400, baseline: 0.7439 }],
    // The line along the edge of the round display: middle of the band and its width.
    message: { radius: 0.4553, band: 0.0713, size: 0.0612, height: 0.4 },
  },
};

const LOOK = looks.nano;
const DIM = { black: 0.35, silver: 0.25 }; // shade of the side covers
const SHADOW = 0.12; // how far the shadow of a cover reaches, in its edge

const vertex = /* glsl */ `
  uniform float uHeight;
  vec4 onDisplay(vec2 p, float w) { return vec4((p.x * 2.0 - 1.0) * w, (1.0 - 2.0 * p.y / uHeight) * w, 0.0, w); }`;

const material = ({ uniforms, vertexShader, fragmentShader }) =>
  new ShaderMaterial({ uniforms, vertexShader, fragmentShader, transparent: true, depthTest: false, depthWrite: false, side: DoubleSide });

const interfaceMaterial = ({ height, stage, cover }) => material({
  uniforms: {
    uHeight: { value: height },
    uBlack: { value: null },
    uSilver: { value: null },
    uFinish: { value: 0 },
    uStage: { value: new Vector4(stage.top, stage.from, stage.to, stage.bottom) },
    uFirst: { value: stage.first },
    uColumn: { value: stage.column },
    uVeil: { value: stage.veil },
    uFloor: { value: new Vector3(cover.centre + cover.edge / 2, cover.edge * 1.1, 0) }, // its line, radius and glow
  },
  vertexShader: `${vertex} varying vec2 vPoint; void main() { vPoint = vec2(uv.x, (1.0 - uv.y) * uHeight); gl_Position = onDisplay(vPoint, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D uBlack, uSilver;
    uniform float uHeight, uFinish, uColumn, uFirst, uVeil;
    uniform vec4 uStage;
    uniform vec3 uFloor;
    varying vec2 vPoint;
    vec3 screenshot(vec2 p) {
      vec2 at = vec2(p.x, 1.0 - p.y / uHeight);
      return mix(texture2D(uBlack, at).rgb, texture2D(uSilver, at).rgb, uFinish);
    }
    void main() {
      vec3 color = screenshot(vPoint);
      if (vPoint.y > uStage.x && vPoint.y < uStage.w) {
        vec3 above = screenshot(vec2(uColumn, clamp(vPoint.y, uFirst, uStage.y)));
        vec3 below = screenshot(vec2(uColumn, max(vPoint.y, uStage.z)));
        color = mix(above, below, clamp((vPoint.y - uStage.y) / (uStage.z - uStage.y), 0.0, 1.0));
        // A flat ellipse of light on the floor, a shadow in the silver finish.
        float glow = max(0.0, 1.0 - length(vec2(vPoint.x - 0.5, (vPoint.y - uFloor.x) / 0.22)) / uFloor.y);
        color = mix(color, vec3(1.0 - uFinish), glow * uFloor.z);
      }
      gl_FragColor = vec4(max(color - uVeil, 0.0) / (1.0 - uVeil), 1.0);
    }`,
});

// A cover, its reflection or its shadow. Every cover has a camera of its own, straight in front of its centre, as in
// the app.
const coverMaterial = ({ height, cover }, picture, part) => material({
  uniforms: {
    uHeight: { value: height },
    uCover: picture,
    uCentre: { value: new Vector3() }, // x, y, edge
    uAngle: { value: 0 },
    uAlpha: { value: 1 },
    uDim: { value: 0 },
    uGround: { value: 0 }, // what a shaded cover fades to: 0 black, 1 white
  },
  vertexShader: /* glsl */ `
    ${vertex}
    uniform vec3 uCentre;
    uniform float uAngle;
    varying vec2 vCover; // from the upper left corner of the cover, in its edge
    void main() {
      vCover = ${{ picture: 'vec2(uv.x, 1.0 - uv.y)', reflection: `vec2(uv.x, 1.0 + (1.0 - uv.y) * ${LOOK.reflection.toFixed(2)})`, shadow: `(vec2(uv.x, 1.0 - uv.y) - 0.5) * ${(1 + 2 * SHADOW).toFixed(2)} + 0.5` }[part]};
      vec2 p = (vCover - 0.5) * uCentre.z;
      float w = 1.0 + p.x * sin(uAngle) / ${(LOOK.camera * cover.edge).toFixed(5)};
      gl_Position = onDisplay(uCentre.xy + vec2(p.x * cos(uAngle), p.y) / w, w);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D uCover;
    uniform float uAlpha, uDim, uGround;
    varying vec2 vCover;
    // Distance to the outline of the cover, negative inside.
    float outline(vec2 p) { vec2 d = abs(p - 0.5) - 0.5 + ${cover.corner.toFixed(4)}; return length(max(d, 0.0)) - ${cover.corner.toFixed(4)}; }
    void main() {
      ${{
    picture: `
      vec3 color = texture2D(uCover, vec2(vCover.x, 1.0 - vCover.y)).rgb;
      color = mix(color, vec3(1.0), 0.056 * max(0.0, 1.0 - 1.3 * (vCover.x + vCover.y)));
      float edge = outline(vCover);
      float alpha = 1.0 - smoothstep(-max(fwidth(edge), 1e-5), 0.0, edge);`,
    reflection: `
      vec3 color = texture2D(uCover, vec2(vCover.x, vCover.y - 1.0)).rgb;
      float edge = abs(vCover.x - 0.5) - 0.5;
      float alpha = ${LOOK.reflectionAlpha.toFixed(2)} * (1.0 - (vCover.y - 1.0) / ${LOOK.reflection.toFixed(2)}) * (1.0 - smoothstep(-max(fwidth(edge), 1e-5), 0.0, edge));`,
    shadow: `
      vec3 color = vec3(0.0);
      float edge = outline(vCover - vec2(0.0, 0.007));
      float alpha = 0.21 * exp(-max(edge, 0.0) / 0.026) * (1.0 - smoothstep(${(SHADOW * 0.6).toFixed(3)}, ${SHADOW.toFixed(2)}, edge));`,
  }[part]}
      gl_FragColor = vec4(mix(color, vec3(uGround), uDim), alpha * uAlpha);
    }`,
});

// Two shades of text in one picture: red holds the first, green the second.
const letteringMaterial = (height, { top, bottom, first, second }) => material({
  uniforms: { uHeight: { value: height }, uText: { value: null }, uAlpha: { value: 0 }, uFirst: { value: new Vector4(...first) }, uSecond: { value: new Vector4(...second) } },
  vertexShader: `${vertex} varying vec2 vUv; void main() { vUv = uv; gl_Position = onDisplay(vec2(uv.x, mix(${bottom.toFixed(4)}, ${top.toFixed(4)}, uv.y)), 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D uText;
    uniform float uAlpha;
    uniform vec4 uFirst, uSecond;
    varying vec2 vUv;
    void main() {
      vec2 ink = texture2D(uText, vUv).rg * vec2(uFirst.a, uSecond.a);
      float alpha = 1.0 - (1.0 - ink.r) * (1.0 - ink.g);
      gl_FragColor = vec4(mix(uFirst.rgb, uSecond.rgb, ink.g / max(ink.g + ink.r * (1.0 - ink.g), 0.001)), alpha * uAlpha);
    }`,
});

export class DeckDisplay {
  #scene = new Scene();
  #camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  #geometry;
  #interface;
  #covers;
  #title;
  #titles = new Map();
  #message = null;
  #messageText = null;
  #said = null;
  #drawn = null; // everything the last drawing depended on

  /**
   * `albums`: [{ cover, album, artist }] in the order of the deck, `cover` a uniform that holds the picture.
   * `width` is the width of the drawing in pixels.
   */
  constructor(layout, albums, width) {
    this.layout = layout;
    this.albums = albums;
    this.width = width;
    this.#geometry = new DeckGeometry(LOOK, { gap: layout.cover.gap });
    this.target = new WebGLRenderTarget(width, Math.round(width * layout.height), {
      depthBuffer: false, samples: 4, colorSpace: NoColorSpace, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, anisotropy: 8,
    });

    const plane = new PlaneGeometry(1, 1);
    const add = (mesh, order) => {
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      this.#scene.add(mesh);
      return mesh;
    };
    this.#interface = add(new Mesh(plane, interfaceMaterial(layout)), -1000);
    this.#covers = albums.map(({ cover }) => ({
      shadow: add(new Mesh(plane, coverMaterial(layout, cover, 'shadow')), 0),
      reflection: add(new Mesh(plane, coverMaterial(layout, cover, 'reflection')), 0),
      picture: add(new Mesh(plane, coverMaterial(layout, cover, 'picture')), 0),
    }));
    const [title, subtitle] = layout.lines;
    this.#title = add(new Mesh(plane, letteringMaterial(layout.height, { top: title.baseline - title.size * 1.1, bottom: subtitle.baseline + subtitle.size * 0.45, first: [1, 1, 1, 1], second: [0.68, 0.68, 0.69, 1] })), 1000);
    if (layout.message) {
      this.#message = add(new Mesh(plane, letteringMaterial(layout.height, { top: 0, bottom: layout.message.height, first: [0, 0, 0, 1], second: [0.81, 0.81, 0.81, 1] })), 1001);
      this.#message.material.uniforms.uAlpha.value = 1;
    }
  }

  get texture() { return this.target.texture; }

  /** Compiles the shaders ahead: the first drawing must not hold up the scrolling. */
  async prepare(renderer) {
    renderer.setRenderTarget(this.target); // a program depends on where it draws
    const compiled = renderer.compileAsync(this.#scene, this.#camera);
    renderer.setRenderTarget(null);
    await compiled;
  }

  /** The screenshots of the interface; the watch has only a black one. */
  setInterface(black, silver = black) {
    this.#interface.material.uniforms.uBlack.value = black;
    this.#interface.material.uniforms.uSilver.value = silver;
    this.#drawn = null;
  }

  /** Writes all texts again, because their font has arrived. */
  rewrite() {
    this.#titles.forEach((texture) => texture.dispose());
    this.#titles.clear();
    this.#said = null;
    this.#drawn = null;
  }

  /** What stands along the edge of a round display. */
  say(text) {
    if (!this.#message || text === this.#said) return;
    this.#said = text;
    const { radius, band, size, height } = this.layout.message;
    this.#messageText ??= new Lettering(this.width, Math.round(this.width * height));
    this.#messageText.draw((context, width) => drawArc(context, text, { x: width / 2, y: width / 2, radius: radius * width, band: band * width, size: size * width }));
    this.#message.material.uniforms.uText.value = this.#messageText.texture;
  }

  /**
   * Draws the deck at a position. `there(index)` says whether an album is on this device (0 to 1), `mirrored(index)`
   * how far its reflection and `titled(index)` how far its title has come up; `finish` is 0 for the black and 1 for
   * the silver interface.
   */
  draw(renderer, { position, finish = 0, there = () => 1, mirrored = there, titled = there }) {
    const { layout } = this;
    const front = Math.min(Math.max(Math.round(position), 0), this.albums.length - 1);
    const presence = this.albums.map(({ cover }, index) => {
      const near = cover.value ? Math.min(Math.max(layout.neighbours + 1 - Math.abs(index - position), 0), 1) : 0;
      return { picture: near * there(index), shadow: near * mirrored(index), reflection: near * mirrored(index) };
    });
    const title = Math.max(0, 1 - 2 * Math.abs(position - front)) * titled(front);
    const all = JSON.stringify([position, finish, title, this.#said, presence]);
    if (all === this.#drawn && renderer.properties.has(this.target)) return;
    this.#drawn = all;

    const geometry = this.#geometry;
    const { uniforms } = this.#interface.material;
    uniforms.uFinish.value = finish;
    uniforms.uFloor.value.z = finish > 0.5 ? 0.06 : 0.1;

    this.#covers.forEach((parts, index) => {
      const distance = index - position;
      const steps = Math.abs(distance);
      Object.entries(parts).forEach(([part, mesh], layer) => {
        const alpha = presence[index][part];
        mesh.visible = alpha > 0.002;
        if (!mesh.visible) return;
        const values = mesh.material.uniforms;
        values.uCentre.value.set(0.5 + geometry.x(distance) * layout.cover.edge, layout.cover.centre, layout.cover.edge * geometry.scale(distance));
        values.uAngle.value = geometry.turn(distance);
        values.uAlpha.value = alpha;
        values.uDim.value = Math.min(steps, 1) * (finish > 0.5 ? DIM.silver : DIM.black);
        values.uGround.value = finish;
        mesh.renderOrder = layer - 10 * steps;
      });
    });

    // The title is opaque on an album and gone halfway between two.
    const text = this.#title.material.uniforms;
    text.uText.value = this.#titleOf(front);
    text.uAlpha.value = title;
    text.uFirst.value.setScalar(1 - 0.9 * finish).setW(1);
    text.uSecond.value.setScalar(0.68 - 0.32 * finish).setW(1);

    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(this.#scene, this.#camera);
    renderer.setRenderTarget(null);
  }

  #titleOf(index) {
    if (!this.#titles.has(index)) {
      const { album, artist } = this.albums[index];
      const [title, subtitle] = this.layout.lines;
      const top = title.baseline - title.size * 1.1;
      const text = new Lettering(this.width, Math.round(this.width * (subtitle.baseline + subtitle.size * 0.45 - top)));
      text.draw((context, width) => drawLines(context, width, [{ ...title, text: album, top }, { ...subtitle, text: artist, top }]));
      this.#titles.set(index, text.texture);
    }
    return this.#titles.get(index);
  }
}
