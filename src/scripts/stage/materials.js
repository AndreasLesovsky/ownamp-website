// Materials of the stage. Each is one small shader; none of three's lit materials is used.
import { DoubleSide, ShaderMaterial, Vector2, Vector3, Vector4 } from 'three';
import { groundGlsl, placeGlsl, shared, showGlsl, studioGlsl } from './shaders.js';
import { CASE, CASE_RADIUS, DISC, MARK_RADIUS, MM, PLAY_CENTRE, plateGlsl } from './geometry.js';

const material = ({ uniforms = {}, vertex, fragment, ...options }) =>
  new ShaderMaterial({ uniforms: { ...shared, ...uniforms }, vertexShader: vertex, fragmentShader: fragment, side: DoubleSide, ...options });

/** Wall and floor behind everything. */
export const groundMaterial = () => material({
  vertex: 'void main() { gl_Position = vec4(position.xy, 1.0, 1.0); }',
  fragment: `${groundGlsl} void main() { gl_FragColor = vec4(ground(gl_FragCoord.xy), 1.0); }`,
  depthTest: false,
  depthWrite: false,
});

// Platinum, linear: bright in the black finish, darker in the silver one so that it stands out.
const platinumGlsl = 'mix(vec3(0.905, 0.913, 0.93), vec3(0.62, 0.648, 0.68), uFinish)';

// Polished metal. A perfectly flat mirror looks dead, so faces reflect as if they were gently pillowed;
// that also puts sky, horizon and floor on every cover, as in the app's icon.
const metalGlsl = /* glsl */ `
uniform vec2 uPillow;
varying vec3 vLocal, vNormalLocal;
varying mat3 vTurn;
vec3 metal(float soft) {
  vec3 n = normalize(vNormalLocal);
  // A narrow edge mirrors the whole room at once, which looks like a bundle of lines, or like a dashed one when it
  // is thinner than a pixel. So it is ground: the more it bends within a pixel, the softer it reflects.
  float edge = 4.0 * n.z * n.z * (1.0 - n.z * n.z);
  soft = max(mix(soft, 0.2, edge), min(2.5 * length(fwidth(n)), 0.3));
  n = normalize(n + vec3(vLocal.x * uPillow.x * abs(n.z), vLocal.y * uPillow.y, 0.0));
  vec3 light = studio(reflect(viewDir(), normalize(vTurn * n)), soft);
  return mix(light, min(light, vec3(1.5)), edge);
}
`;

/** Solid platinum for shapes with ordinary vertices: the front cover of the mark, whose cut opens with uPlay. */
export const platinumMaterial = ({ tone = 1, pillow = [0.1, 0.46] } = {}) => material({
  uniforms: { uPillow: { value: new Vector2(...pillow) }, uTone: { value: tone }, uPresence: { value: 1 }, uPlay: { value: 1 } },
  vertex: /* glsl */ `
    ${placeGlsl}
    attribute float cut;
    uniform float uPlay;
    varying vec3 vLocal, vNormalLocal; varying mat3 vTurn;
    void main() {
      vec2 centre = vec2(${PLAY_CENTRE[0].toFixed(4)}, ${PLAY_CENTRE[1].toFixed(4)});
      vec3 p = vec3(mix(position.xy, centre + (position.xy - centre) * uPlay, cut), position.z);
      vLocal = p; vNormalLocal = normal; vTurn = mat3(modelMatrix);
      gl_Position = place(modelMatrix * vec4(p, 1.0));
    }`,
  fragment: /* glsl */ `
    ${groundGlsl} ${studioGlsl} ${showGlsl} ${metalGlsl}
    uniform float uTone, uPresence;
    void main() { show(developed(metal(0.004) * uTone * ${platinumGlsl}), uPresence); }`,
});

/**
 * A plate that is a record: cover in front, spine at the sides. uMetal turns it into platinum and uRadius into a
 * cover of the mark, so a deck of covers can fold into the mark.
 */
export const recordMaterial = ({ spine = 0 } = {}) => material({
  uniforms: {
    uSize: { value: new Vector3(1, 1, CASE.depth) },
    uRadius: { value: CASE_RADIUS },
    uBevel: { value: 0.008 },
    uPillow: { value: new Vector2(0.1, 0.46) },
    uCover: { value: null },
    uSpines: { value: null },
    uSpine: { value: spine },
    uReady: { value: 0 }, // fades the picture in when it has arrived
    uMetal: { value: 0 },
    uDim: { value: 0 },
    uPresence: { value: 1 },
    uGloss: { value: 1 },
    uFrame: { value: new Vector2(0, 0) }, // width of the chrome rim and of a dark mat inside it
  },
  vertex: /* glsl */ `
    ${placeGlsl} ${plateGlsl}
    varying vec3 vLocal, vNormalLocal; varying mat3 vTurn; varying vec2 vFace;
    void main() {
      vec3 p = plate();
      vLocal = vec3(p.xy / uSize.xy, p.z); vNormalLocal = normal; vTurn = mat3(modelMatrix); vFace = p.xy / uSize.xy + 0.5;
      gl_Position = place(modelMatrix * vec4(p, 1.0));
    }`,
  fragment: /* glsl */ `
    ${groundGlsl} ${studioGlsl} ${showGlsl} ${metalGlsl}
    uniform sampler2D uCover, uSpines;
    uniform float uSpine, uReady, uMetal, uDim, uPresence, uGloss, uRadius, uBevel;
    uniform vec3 uSize;
    uniform vec2 uFrame;
    varying vec2 vFace;

    void main() {
      vec3 n = normalize(vNormalLocal);
      vec2 p = vFace - 0.5;
      float front = smoothstep(0.6, 0.95, n.z);
      // Where the round edge or a side is thinner than a pixel or two it belongs to the picture, or it would look
      // like a dashed line around it.
      float edgePixels = uBevel / max(length(vec2(dFdx(vFace.x), dFdy(vFace.x))), 1e-5);
      float sidePixels = uSize.z / max(length(vec2(dFdx(vLocal.z), dFdy(vLocal.z))), 1e-5);
      float thin = max((1.0 - smoothstep(1.0, 2.5, edgePixels)) * smoothstep(0.02, 0.1, n.z), (1.0 - smoothstep(1.0, 2.5, sidePixels)) * step(-0.5, n.z));
      front = max(front, thin);
      float side = smoothstep(0.6, 0.95, abs(n.x)) * (1.0 - thin);

      vec3 light = metal(0.004);
      vec3 platinum = developed(light * ${platinumGlsl});

      // The case around the picture: black acrylic in the black finish, clear and bright in the silver one.
      vec3 acrylic = mix(vec3(0.035), vec3(0.62), uFinish);
      vec3 color = acrylic + developed(light * 0.16);

      if (uMetal < 1.0) {
        vec2 rim = abs(p);
        float border = 0.5 - max(rim.x, rim.y);
        vec3 picture = mix(vec3(0.075, 0.077, 0.083), texture2D(uCover, vFace).rgb, uReady);
        vec3 r = reflect(viewDir(), normalize(vTurn * n));
        float facing = pow(1.0 - abs(dot(viewDir(), normalize(vTurn * n))), 3.0) * (1.0 - thin * (1.0 - smoothstep(0.6, 0.95, n.z)));
        picture = picture * (1.0 - uDim) + developed(studio(r, 0.05)) * (0.02 + 0.22 * facing) * uGloss;
        // Broad highlight of the glass, as the app draws it over the artwork.
        picture += 0.055 * uGloss * (1.0 - smoothstep(0.0, 0.62, vFace.x + (1.0 - vFace.y))) * (1.0 - uDim);
        picture = mix(picture, vec3(0.045), step(border, uFrame.x + uFrame.y) * step(0.0001, uFrame.y));
        // Only where there is a frame: at its very edge a pixel may lie just outside of the cover.
        picture = mix(picture, platinum, step(border, uFrame.x) * step(0.0001, uFrame.x));
        color = mix(color, picture, front);
        vec4 label = texture2D(uSpines, vec2((uSpine + 0.5 - vLocal.z / uSize.z * 0.9 * sign(n.x)) / 16.0, vFace.y));
        color = mix(color, label.rgb * (1.0 - 0.6 * uDim) + developed(light) * 0.07, side);
      }
      show(mix(color, platinum, uMetal), uPresence);
    }`,
});

/** Slabs of the closed mark share the record's shape but are always metal. */
export function markRecord(record) {
  record.uniforms.uMetal.value = 1;
  record.uniforms.uRadius.value = MARK_RADIUS;
  record.uniforms.uBevel.value = 0.016;
  return record;
}

// What both parts of a compact disc know about a point: how far it is from the middle, and which way is up and outwards.
const discVertex = /* glsl */ `
${placeGlsl}
varying vec3 vRadial, vUp, vCentre; varying float vRadius;
void main() {
  vRadius = length(position.xy) * ${(1 / MM).toFixed(1)};
  vRadial = mat3(modelMatrix) * vec3(normalize(position.xy + 1e-5), 0.0);
  vUp = mat3(modelMatrix) * vec3(0.0, 0.0, 1.0);
  vCentre = modelMatrix[3].xyz;
  gl_Position = place(modelMatrix * vec4(position, 1.0));
}`;
const discGlsl = /* glsl */ `
varying vec3 vRadial, vUp, vCentre; varying float vRadius; // millimetres
uniform float uPresence;
const float RIDGE = ${DISC.ridge.toFixed(1)}, SILVER = ${DISC.silver.toFixed(1)}, TRACKS = ${DISC.tracks.toFixed(1)}, TRACKS_END = ${DISC.tracksEnd.toFixed(1)}, SILVER_END = ${DISC.silverEnd.toFixed(1)}, HOLE = ${DISC.hole.toFixed(1)}, EDGE = ${DISC.edge.toFixed(1)};
// 1 between two radii, with edges of one pixel.
float ring(float from, float to) { float pixel = fwidth(vRadius) * 0.7; return smoothstep(from - pixel, from + pixel, vRadius) * (1.0 - smoothstep(to - pixel, to + pixel, vRadius)); }
// A flat mirror in a distant room shows one spot of it everywhere. This room is near, so every point sees another one.
vec3 nearby(vec3 dir) { return normalize(dir + (vWorld - vCentre) * 0.8); }
`;

/** The silver of a compact disc: a mirror, and in it the tracks, 1.6 micrometres apart, that split the light (after J. Stam, GPU Gems, ch. 8). */
export const discMaterial = () => material({
  uniforms: { uPresence: { value: 1 } },
  vertex: discVertex,
  fragment: /* glsl */ `
    ${groundGlsl} ${studioGlsl} ${showGlsl} ${discGlsl}
    // What the eye makes of one wavelength (micrometres): violet begins with a little red again.
    vec3 spectrum(float um, float blur) {
      vec3 width = sqrt(vec3(0.043, 0.036, 0.026) * vec3(0.043, 0.036, 0.026) + blur * blur);
      vec3 x = (um - vec3(0.602, 0.545, 0.456)) / width;
      float violet = (um - 0.418) / 0.02;
      return exp(-0.5 * x * x) * vec3(0.043, 0.036, 0.026) / width + vec3(0.22, 0.0, 0.12) * exp(-0.5 * violet * violet);
    }
    // A lamp at a place in the room. Across the tracks its light leaves the disc in one direction per colour and order.
    vec3 split(vec3 v, vec3 radial, vec3 lamp, float size) {
      float s = dot(radial, normalize(lamp - vWorld) - v);
      float path = abs(s) * 1.6;
      vec3 c = vec3(exp(-s * s / (0.0016 + size * size * 0.35)) * 0.8);
      c += spectrum(path, size) + spectrum(path / 2.0, size * 0.5) * 0.62 + spectrum(path / 3.0, size * 0.34) * 0.36 + spectrum(path / 4.0, size * 0.25) * 0.22;
      return c;
    }
    void main() {
      vec3 v = viewDir();
      vec3 up = normalize(vUp);
      vec3 radial = normalize(vRadial);
      float tracks = ring(TRACKS, TRACKS_END);
      vec3 light = studio(nearby(reflect(v, up)), mix(0.012, 0.05, tracks));
      // The silver stays dark, so that the split light carries the disc.
      vec3 c = light * mix(0.2, 0.05, tracks) * mix(1.0, 2.6, uFinish);
      vec3 colours = split(v, radial, vCentre + vec3(-3.4, 3.6, 5.2), 0.02) * 0.72 + split(v, radial, vCentre + vec3(5.0, 1.4, 3.0), 0.07) * 0.26;
      colours *= 0.45 + 0.75 * colours;
      // Recorded and empty rings differ a little, and the last ring carries nothing.
      float band = 0.94 + 0.06 * sin(vRadius * 2.1) * sin(vRadius * 0.73 + 1.0);
      c += tracks * colours * band * mix(1.0, 0.8, uFinish);
      show(developed(c), uPresence);
    }`,
});

/** The clear plastic of a compact disc: its hub with the ridge, and the last millimetre of the rim. What is behind it shows through. */
export const discClearMaterial = () => material({
  uniforms: { uPresence: { value: 1 } },
  transparent: true,
  premultipliedAlpha: true,
  depthWrite: false,
  vertex: discVertex,
  fragment: /* glsl */ `
    ${groundGlsl} ${studioGlsl} ${showGlsl} ${discGlsl}
    void main() {
      float clear = 1.0 - ring(SILVER, SILVER_END);
      if (clear < 0.01) discard;
      vec3 v = viewDir();
      vec3 up = normalize(vUp);
      up *= -sign(dot(v, up));
      // The ridge and the edges are round: they bend the light, and shine where they face a lamp.
      float ridge = (vRadius - RIDGE) / 0.55;
      float bend = -2.2 * ridge * exp(-ridge * ridge * 1.4) + 1.6 * smoothstep(HOLE + 0.9, HOLE, vRadius) * -1.0 + 1.4 * smoothstep(EDGE - 0.8, EDGE, vRadius);
      vec3 n = normalize(up + normalize(vRadial) * bend * 0.55);
      float rim = pow(1.0 - abs(dot(v, n)), 4.0);
      vec3 light = studio(nearby(reflect(v, n)), 0.02);
      float presence = seen(uPresence) * clear;
      float shine = 0.045 + 0.5 * rim + 0.16 * min(abs(bend), 1.0);
      // Plastic swallows a little of the light, more of it where it is bent.
      float cover = 0.07 + 0.3 * min(abs(bend), 1.0) + 0.3 * rim;
      gl_FragColor = vec4(developed(light * shine) * presence, cover * presence);
    }`,
});

// The soft shadow of a cover that hovers in front of a display. uCast: its centre, its edge and its softness.
const castUniforms = () => ({ uCast: { value: new Vector4(0, 0, 0, 0.01) }, uCastDepth: { value: 0 } });
const castGlsl = /* glsl */ `
uniform vec4 uCast;
uniform float uCastDepth;
float lightAt(vec2 p) {
  vec2 inside = 1.0 - smoothstep(vec2(0.5 * uCast.z - uCast.w), vec2(0.5 * uCast.z + uCast.w), abs(p - uCast.xy));
  return 1.0 - uCastDepth * inside.x * inside.y;
}`;

/** The phone of the stage; `screen` is the visible part of its glass. */
export const PHONE = { width: 0.476, height: 1, depth: 0.046, border: 0.0125, screen: { width: 0.451, z: 0.023 } };

/**
 * A phone: metal around, black glass in front, a dark back with the mark. The screen shows a mixture of two
 * pictures.
 */
export const phoneMaterial = () => material({
  uniforms: {
    uSize: { value: new Vector3(PHONE.width, PHONE.height, PHONE.depth) },
    uRadius: { value: 0.066 },
    uBevel: { value: 0.009 },
    uPillow: { value: new Vector2(0.05, 0.3) },
    uFirst: { value: null },
    uSecond: { value: null },
    uMix: { value: 0 },
    uPower: { value: 0 }, // brightness of the screen
    uPresence: { value: 1 },
    ...castUniforms(),
  },
  vertex: /* glsl */ `
    ${placeGlsl} ${plateGlsl}
    varying vec3 vLocal, vNormalLocal; varying mat3 vTurn; varying vec2 vPoint;
    void main() {
      vec3 p = plate();
      vLocal = vec3(p.xy / uSize.y, p.z); vNormalLocal = normal; vTurn = mat3(modelMatrix); vPoint = p.xy;
      gl_Position = place(modelMatrix * vec4(p, 1.0));
    }`,
  fragment: /* glsl */ `
    ${groundGlsl} ${studioGlsl} ${showGlsl} ${metalGlsl} ${castGlsl}
    uniform sampler2D uFirst, uSecond;
    uniform float uMix, uPower, uPresence, uRadius;
    uniform vec3 uSize;
    varying vec2 vPoint;
    const float BEZEL = ${PHONE.border.toFixed(4)};

    // Distance to a rounded box, negative inside.
    float round_(vec2 p, vec2 half_, float r) { vec2 d = abs(p) - half_ + r; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r; }

    void main() {
      vec3 n = normalize(vNormalLocal);
      vec3 view = viewDir();
      vec3 world = normalize(vTurn * n);
      vec3 mirror = reflect(view, world);
      float rim = pow(1.0 - abs(dot(view, world)), 4.0);
      vec3 frame = developed(metal(0.012) * ${platinumGlsl} * 0.9);
      vec3 color = frame;
      float flat_ = smoothstep(0.92, 0.99, abs(n.z));

      if (n.z > 0.0) {
        vec2 half_ = uSize.xy * 0.5 - BEZEL;
        float d = round_(vPoint, half_, uRadius - BEZEL);
        vec2 uv = vPoint / (half_ * 2.0) + 0.5;
        // The status bar keeps clear of the round corners, as on a real phone.
        if (uv.y > 0.972) uv.x = (uv.x - 0.5) * 1.13 + 0.5;
        vec3 screen = mix(texture2D(uFirst, uv).rgb, texture2D(uSecond, uv).rgb, uMix) * uPower * lightAt(vPoint);
        float eye = length(vPoint - vec2(0.0, half_.y - 0.024));
        screen = mix(vec3(0.004), screen, smoothstep(0.0085, 0.0095, eye));
        vec3 glass = mix(screen, vec3(0.008), smoothstep(-0.0008, 0.0008, d));
        glass += developed(studio(mirror, 0.004)) * (0.018 + 0.5 * rim);
        color = mix(frame, glass, flat_);
      } else {
        // The back: matt, with the mark as a row of polished inlays.
        vec3 back = mix(vec3(0.035, 0.036, 0.04), vec3(0.74, 0.75, 0.77), uFinish) + developed(studio(mirror, 0.16)) * (0.05 + 0.3 * rim);
        vec2 p = vec2(-vPoint.x, vPoint.y - 0.16) / 0.13;
        float mark = max(round_(p, vec2(0.5), 0.082), 0.0);
        float row = mark;
        row = min(row, round_(vec2(abs(p.x) - 0.6194, p.y), vec2(0.064, 0.43), 0.04));
        row = min(row, round_(vec2(abs(p.x) - 0.7694, p.y), vec2(0.039, 0.333), 0.03));
        row = min(row, round_(vec2(abs(p.x) - 0.8694, p.y), vec2(0.022, 0.229), 0.02));
        float play_ = max(max(-0.1472 - p.x, dot(p - vec2(0.266, 0.0), normalize(vec2(0.2394, 0.4132)))), dot(p - vec2(0.266, 0.0), normalize(vec2(0.2394, -0.4132))));
        float inlay = (1.0 - smoothstep(-0.004, 0.004, row)) * smoothstep(-0.004, 0.004, play_);
        color = mix(frame, mix(back, frame, inlay), flat_);
      }
      show(color, uPresence);
    }`,
});

/** A word as tall as the scene, cut from platinum (black finish) or lacquer (silver finish). */
export const nameMaterial = (texture) => material({
  uniforms: { uText: { value: texture }, uPresence: { value: 0 } },
  vertex: /* glsl */ `
    ${placeGlsl}
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = place(modelMatrix * vec4(position, 1.0)); }`,
  fragment: /* glsl */ `
    ${groundGlsl} ${showGlsl}
    uniform sampler2D uText; uniform float uPresence;
    varying vec2 vUv;
    void main() {
      float letter = texture2D(uText, vUv).a;
      float h = (vUv.y - 0.24) / 0.7;
      vec3 metal_ = mix(vec3(0.36, 0.38, 0.41), vec3(0.8, 0.82, 0.85), 1.0 - smoothstep(0.0, 0.42, h));
      metal_ = mix(metal_, mix(vec3(0.6, 0.62, 0.65), vec3(1.0), smoothstep(0.44, 0.95, h)), smoothstep(0.425, 0.445, h));
      vec3 lacquer = mix(vec3(0.05, 0.052, 0.06), vec3(0.16, 0.165, 0.18), smoothstep(0.445, 1.0, h)) * smoothstep(0.0, 0.03, abs(h - 0.435) + 0.02);
      show(mix(metal_, lacquer, uFinish), letter * uPresence);
    }`,
});

/**
 * The visualizer, seen through the seven openings of the mark. uOpen widens them until they are the whole
 * window; between two pictures the seven columns change one after the other.
 */
export const visualMaterial = () => material({
  uniforms: {
    uFirst: { value: null },
    uSecond: { value: null },
    uFirstFit: { value: new Vector2(1, 1) }, // part of the picture that fills the window
    uSecondFit: { value: new Vector2(1, 1) },
    uMix: { value: 0 },
    uOpen: { value: 0 },
    uPower: { value: 0 },
    uPresence: { value: 1 },
    uUnit: { value: 0.4 }, // edge of the front cover as a share of the window's height
    uCenter: { value: new Vector2(0.5, 0.42) },
  },
  depthTest: false,
  depthWrite: false,
  vertex: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragment: /* glsl */ `
    ${groundGlsl}
    uniform sampler2D uFirst, uSecond;
    uniform vec2 uFirstFit, uSecondFit, uCenter;
    uniform float uMix, uOpen, uPower, uUnit, uPresence, uThere;

    float box_(vec2 p, vec2 half_, float r) { vec2 d = abs(p) - half_ + r; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r; }

    void main() {
      vec2 uv = gl_FragCoord.xy / uView;
      float aspect = uView.x / uView.y;
      vec2 p = vec2(uv.x * aspect, uv.y);
      float open = uOpen;
      float nearest = 1e3;
      float column = 0.0;
      for (int i = 0; i < 7; i++) {
        float k = float(i) - 3.0;
        float side = abs(k);
        // The mark: centre, width and height of its covers.
        float x = sign(k) * (side < 0.5 ? 0.0 : side < 1.5 ? 0.6194 : side < 2.5 ? 0.7694 : 0.8694);
        vec2 size = side < 0.5 ? vec2(1.0, 1.0) : side < 1.5 ? vec2(0.1278, 0.861) : side < 2.5 ? vec2(0.0778, 0.667) : vec2(0.0444, 0.458);
        float radius = side < 0.5 ? 0.082 : side < 1.5 ? 0.042 : side < 2.5 ? 0.033 : 0.022;
        vec2 center = mix(vec2(uCenter.x * aspect + x * uUnit, uCenter.y), vec2((float(i) + 0.5) / 7.0 * aspect, 0.5), open);
        // The outer columns arrive a little later than the middle one.
        float grow = clamp(open * 1.35 - side * 0.09, 0.0, 1.0);
        vec2 half_ = mix(size * uUnit * 0.5, vec2(aspect / 14.0 + 0.002, 0.502), vec2(open, grow));
        float d = box_(p - center, half_, mix(radius * uUnit, 0.0, open));
        if (d < nearest) { nearest = d; column = float(i); }
      }
      float pixel = 1.0 / uView.y;
      float inside = 1.0 - smoothstep(-pixel, pixel, nearest);
      vec3 back = ground(gl_FragCoord.xy);
      vec3 color = back;
      if (inside > 0.0) {
        float change = clamp(uMix * 1.7 - column * 0.1, 0.0, 1.0);
        change = change * change * (3.0 - 2.0 * change);
        vec3 first = texture2D(uFirst, (uv + vec2(0.0, -change * 0.25) - 0.5) * uFirstFit + 0.5).rgb;
        vec3 second = texture2D(uSecond, (uv + vec2(0.0, (1.0 - change) * 0.25) - 0.5) * uSecondFit + 0.5).rgb;
        vec3 picture = (uv.y < change ? second : first) * uPower;
        // A soft shade behind the name in the lower part of the full picture.
        picture *= 1.0 - 0.5 * open * (1.0 - smoothstep(0.0, 0.5, uv.y));
        color = mix(color, picture, inside);
      }
      // Polished edge around the openings: one clean line, lit from above.
      float line = max(uUnit * 0.0028, pixel);
      float edge_ = (1.0 - smoothstep(line - pixel * 0.5, line + pixel, abs(nearest))) * (1.0 - smoothstep(0.7, 1.0, open));
      float sky = smoothstep(uCenter.y - uUnit * 0.5, uCenter.y + uUnit * 0.5, uv.y);
      color = mix(color, mix(vec3(0.5, 0.52, 0.55), vec3(0.95, 0.96, 0.98), sky) * mix(1.0, 0.62, uFinish), edge_);
      gl_FragColor = vec4(mix(back, color, uPresence * uThere), 1.0);
    }`,
});

/** The display of the watch: its width in the model, and how far it stands out. The glass is flat there. */
export const WATCH_GLASS = { width: 0.86, z: 0.1 };

/** The round glass of the watch with the picture of the watch app and a black border. */
export const watchFaceMaterial = () => material({
  uniforms: { uPicture: { value: null }, uPower: { value: 0 }, uPresence: { value: 1 }, ...castUniforms() },
  vertex: /* glsl */ `
    ${placeGlsl}
    varying vec2 vPoint; varying vec3 vUp;
    void main() { vPoint = position.xy; vUp = mat3(modelMatrix) * normal; gl_Position = place(modelMatrix * vec4(position, 1.0)); }`,
  fragment: /* glsl */ `
    ${groundGlsl} ${studioGlsl} ${showGlsl} ${castGlsl}
    uniform sampler2D uPicture;
    uniform float uPower, uPresence;
    varying vec2 vPoint; varying vec3 vUp;
    void main() {
      float r = length(vPoint);
      vec3 screen = texture2D(uPicture, vPoint / ${WATCH_GLASS.width.toFixed(2)} + 0.5).rgb * uPower * lightAt(vPoint) * (1.0 - smoothstep(0.424, 0.43, r));
      vec3 view = viewDir();
      vec3 up = normalize(vUp);
      up *= -sign(dot(view, up));
      float rim = pow(1.0 - abs(dot(view, up)), 4.0);
      show(vec3(0.004) + screen + developed(studio(reflect(view, up), 0.004)) * (0.02 + 0.45 * rim), uPresence);
    }`,
});
