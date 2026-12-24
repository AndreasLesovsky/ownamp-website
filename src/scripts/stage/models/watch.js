// The watch: a case of satin steel with polished chamfers, a fluted bezel that turns, two flat keys and a band of
// fluoroelastomer. There is no model file: every part is a cross section, led along a line with exact normals.
//
// Unit: the case is 1.08 wide, so 0.0245 is one millimetre of a 44 mm watch. +z points out of the display.
import { BufferAttribute, BufferGeometry, CircleGeometry, DoubleSide, Group, MathUtils, Mesh, ShaderMaterial } from 'three';
import { groundGlsl, placeGlsl, shared, showGlsl, studioGlsl } from '../shaders.js';

const { euclideanModulo, lerp, smoothstep } = MathUtils;
const { PI, abs, atan2, ceil, cos, floor, hypot, max, min, sign, sin, sqrt, tan } = Math;

const CASE = 0.54; // radius of the case
const SLOT = 0.515; // the same between the lugs, where the band comes out
const TOP = 0.05; // upper side of the case, on which the bezel lies
const BOTTOM = -0.082;
const BEZEL = 0.5215;
const HOLLOWS = 120; // of the grip, two for every minute, like the clicks of a diver's watch
const GLASS = 0.466; // from here on the glass curves down
const KEY = { angle: 0.47, half: 0.062, radius: 0.029, z: -0.016, gap: 0.006 }; // at 2 and at 4 o'clock
const SATIN = 0.3; // roughness of brushed steel, 0 is polished

// Lines ----------------------------------------------------------------------------------------------------------

/**
 * Rounds the corners of a line. A corner is [x, y, radius, shade, rough]: how much light arrives there, and how
 * rough the facet is that begins there. The points come back with their normals, which look to the left of the way.
 */
const rounded = (corners, fine = 3) => corners.flatMap(([x, y, radius = 0, shade = 1, rough = 0], i) => {
  const [before, after] = [corners[i - 1], corners[i + 1]];
  const out = after && atan2(after[1] - y, after[0] - x);
  const into = before ? atan2(y - before[1], x - before[0]) : out;
  const turn = before && after ? euclideanModulo(out - into + PI, 2 * PI) - PI : 0;
  const bow = turn < 0 ? radius : -radius;
  const cut = abs(radius * tan(turn / 2));
  const steps = radius ? fine : 1;
  return Array.from({ length: turn ? steps + 1 : 1 }, (_, k) => {
    const angle = into + (turn * k) / steps;
    const [nx, ny] = [-sin(angle), cos(angle)];
    return {
      x: x - cos(into) * cut + (sin(into) + nx) * bow,
      y: y - sin(into) * cut + (ny - cos(into)) * bow,
      nx, ny, shade, rough: before ? lerp(before[4] ?? 0, rough, k / steps) : rough,
    };
  });
});

/** An arc; `side` -1 is a hollow one, whose normals look at its centre. */
const arc = (x, y, radius, from, to, steps, side = 1) => Array.from({ length: steps + 1 }, (_, k) => {
  const angle = lerp(from, to, k / steps);
  return { x: x + radius * cos(angle), y: y + radius * sin(angle), nx: side * cos(angle), ny: side * sin(angle) };
});

/** Divides long straight pieces, so that they can be bent. */
const divided = (points, step) => points.flatMap((point, i) => {
  const next = points[i + 1] ?? point;
  const pieces = max(1, ceil(hypot(next.x - point.x, next.y - point.y) / step));
  return Array.from({ length: pieces }, (_, k) => ({ ...point, x: lerp(point.x, next.x, k / pieces), y: lerp(point.y, next.y, k / pieces) }));
});

// Surfaces -------------------------------------------------------------------------------------------------------

/**
 * Collects grids of vertices. `vertex(i, j)` gives position, normal, grain (the way of the brush) and finish: how
 * rough, how much light arrives, and a coordinate across the traces of the brush.
 */
class Surface {
  #data = { position: [], normal: [], grain: [], finish: [] };
  #index = [];

  grid(columns, rows, vertex) {
    const first = this.#data.position.length / 3;
    for (let i = 0; i < columns; i++) {
      for (let j = 0; j < rows; j++) {
        for (const [name, values] of Object.entries(vertex(i, j))) this.#data[name].push(...values);
        if (!i || !j) continue;
        const d = first + i * rows + j;
        this.#index.push(d - rows - 1, d - rows, d, d - rows - 1, d, d - 1);
      }
    }
    return this;
  }

  /** Surface of revolution around the axis of the watch. */
  ring(profile, segments) {
    return this.grid(segments + 1, profile.length, (i, j) => {
      const { x, y, nx, ny, rough, shade } = profile[j];
      const [c, s] = [cos((i / segments) * 2 * PI), sin((i / segments) * 2 * PI)];
      return { position: [x * c, x * s, y], normal: [nx * c, nx * s, ny], grain: [-s, c, 0], finish: [rough, shade, x] };
    });
  }

  mesh(material) {
    const geometry = new BufferGeometry();
    for (const [name, values] of Object.entries(this.#data)) geometry.setAttribute(name, new BufferAttribute(new Float32Array(values), 3));
    geometry.setIndex(this.#index);
    return new Mesh(geometry, material);
  }
}

// Parts ----------------------------------------------------------------------------------------------------------

/**
 * The bezel, from the glass outwards: a polished chamfer, the satin face, a polished slope and a lip that keeps the
 * outline clean. Below the lip runs the grip, a band of round hollows like the one on the volume knob of an amplifier.
 */
function bezelSurface() {
  const land = (radius) => 0.1245 - (radius - 0.4838) * 0.16; // the satin face falls a little to the outside
  const [rim, lip, grip] = [0.5095, 0.109, BEZEL - 0.0018];
  const face = rounded([
    [0.4748, 0.088, 0, 0], [0.4748, 0.1055, 0, 0], [0.4838, land(0.4838), 0.003, 1, SATIN], [rim, land(rim), 0.0016, 1],
    [BEZEL, lip, 0.005, 1], [BEZEL, lip - 0.0065, 0.0015, 0.35], [grip - 0.007, lip - 0.0075, 0, 0],
  ]);
  const foot = rounded([[grip - 0.007, 0.0665, 0, 0], [BEZEL, 0.0655, 0.0012, 0.35], [BEZEL, 0.0585, 0.0012, 0.35], [grip - 0.007, 0.0575, 0, 0], [grip - 0.007, 0.044, 0, 0]], 1); // and the gap to the case

  // Two hollows for every minute, with a narrow land between them, whose edges are broken so that they catch the light.
  const half = (PI * BEZEL) / HOLLOWS;
  const [wide, steep, edge] = [half * 0.86, 0.75, 0.0012];
  const hollow = rounded([[-half, 0], [-wide, 0, edge], [0, -wide * tan(steep), wide / sin(steep) - edge], [wide, 0, edge], [half, 0]], 5).slice(1, -1);
  const heights = [[lip - 0.007, 0.3], [lip - 0.011, 1], [0.0645, 0.4]]; // and how much light arrives there
  return new Surface().ring(face, 240).ring(foot, 240).grid(HOLLOWS * hollow.length + 1, heights.length, (i, j) => {
    const { x, y, nx, ny } = hollow[i % hollow.length];
    const angle = (floor(i / hollow.length) / HOLLOWS) * 2 * PI + x / BEZEL;
    const [c, s] = [cos(angle), sin(angle)];
    const [z, shade] = heights[j];
    return { position: [(grip + y) * c, (grip + y) * s, z], normal: [ny * c - nx * s, ny * s + nx * c, 0], grain: [-s, c, 0], finish: [0, shade, z] };
  });
}

/** The case from the front, clockwise from 12 o'clock: between the lugs, around a lug, along the flank. */
function caseOutline() {
  const [inner, tip] = [0.249, 0.61];
  const lean = 0.05; // the lugs taper towards their tips
  const line = 0.336; // distance of a lug's outer side from the centre
  const fillet = 0.1; // it flows into the round case
  const along = sqrt((CASE + fillet) ** 2 - (line + fillet) ** 2);
  const x = cos(lean) * (line + fillet) - sin(lean) * along;
  const y = sin(lean) * (line + fillet) + cos(lean) * along;
  const foot = sqrt(SLOT * SLOT - inner * inner);
  const lug = [[inner, foot], [inner, tip, 0.016], [(line - tip * sin(lean)) / cos(lean), tip, 0.024], [x - fillet * cos(lean), y - fillet * sin(lean)]];
  const quarter = [
    ...arc(0, 0, SLOT, PI / 2, atan2(foot, inner), 10),
    ...divided(rounded(lug, 6), 0.02),
    ...arc(x, y, fillet, lean + PI, atan2(y, x) + PI, 10, -1),
    ...arc(0, 0, CASE, atan2(y, x), 0, 30),
  ];
  const mirrored = (sx, sy) => quarter.map((p) => ({ x: p.x * sx, y: p.y * sy, nx: p.nx * sx, ny: p.ny * sy }));
  return [...quarter, ...mirrored(1, -1).reverse(), ...mirrored(-1, -1), ...mirrored(-1, 1).reverse()];
}

/** How far the upper side reaches inwards: to the middle of a lug, where both halves overlap, or under the bezel. */
function core({ x, y, nx }) {
  const share = (SLOT - 0.02) / hypot(x, y);
  const lug = abs(x) > 0.24 ? smoothstep(abs(y), 0.41, 0.46) : 0;
  return [lerp(x * share, sign(x) * 0.28 - nx * 0.01, lug), lerp(y * share, sign(y) * min(abs(y), 0.58), lug)];
}

/** Bends the lugs to the wrist: their upper side falls like the quarter of an ellipse, the lower one rises to the tip. */
function bent({ position: [x, y, z], normal: [nx, ny, nz], ...rest }) {
  const reach = max(0, abs(y) - 0.42);
  const lift = max(0, reach - 0.09);
  const [length, height] = [0.205, 0.13];
  const root = sqrt(1 - (reach / length) ** 2);
  const [top, topSlope] = [height * (1 - root), (height * reach) / (length * length * root)];
  const [bottom, bottomSlope] = [0.7 * reach * reach - 4 * lift * lift, 1.4 * reach - 8 * lift];
  const share = (z - BOTTOM) / (TOP - BOTTOM);
  const stretch = 1 - (top - bottom) / (TOP - BOTTOM);
  const normal = [nx, ny + (nz * sign(y) * lerp(bottomSlope, topSlope, share)) / stretch, nz / stretch];
  const size = hypot(...normal);
  return { position: [x, y, z - lerp(bottom, top, share)], normal: normal.map((value) => value / size), ...rest };
}

function caseSurface() {
  const outline = caseOutline();
  const profile = rounded([
    [-0.02, TOP, 0, 1, SATIN], [-0.013, TOP, 0.003, 1], [0, TOP - 0.013, 0.007, 1, SATIN],
    [0, BOTTOM + 0.016, 0.003, 1], [-0.016, BOTTOM, 0.003, 0.7, SATIN], [-0.02, BOTTOM, 0, 0.5, SATIN],
  ], 2);
  return new Surface().grid(outline.length, profile.length, (i, j) => {
    const { x, y, nx, ny } = outline[i];
    const { x: offset, y: z, nx: side, ny: up, rough, shade } = profile[j];
    const flat = abs(up) > 0.9;
    const position = j % (profile.length - 1) ? [x + nx * offset, y + ny * offset, z] : [...core(outline[i]), z];
    return bent({ position, normal: [nx * side, ny * side, up], grain: flat ? [0, 1, 0] : [-ny, nx, 0], finish: [rough, shade, flat ? position[0] : z] });
  }).ring(rounded([[SLOT, BOTTOM, 0, 0.5, SATIN], [0.38, BOTTOM - 0.01, 0, 0.5, 0], [0, -0.125, 0, 0.3, 0]]), 64);
}

/** The keys: pills that follow the flank, and around each one the edge of the pocket it sits in. */
function keySurface() {
  const { angle, half, radius, z, gap } = KEY;
  // The ends are superellipses: where a plain half circle begins, the highlights on the straight side would break off.
  const end = (side) => Array.from({ length: 25 }, (_, k) => {
    const [c, s] = [abs(cos(lerp(PI / 2, -PI / 2, k / 24))), sin(lerp(PI / 2, -PI / 2, k / 24))];
    const [nx, ny] = [c ** 1.2 / 1.2, sign(s) * abs(s) ** 1.2];
    return { x: side * (half + 1.2 * radius * c ** 0.8), y: side * sign(s) * radius * abs(s) ** 0.8, nx: (side * nx) / hypot(nx, ny), ny: (side * ny) / hypot(nx, ny) };
  });
  const pill = divided([...end(1), ...end(-1), end(1)[0]], 0.016);
  const surface = new Surface();
  const lay = (at, profile) => surface.grid(pill.length, profile.length, (i, j) => {
    const { x, y, nx, ny } = pill[i];
    const { x: offset, y: height, nx: side, ny: up, rough, shade } = profile[j];
    const turn = at + (x + nx * offset) / CASE;
    const [c, s] = [cos(turn), sin(turn)];
    const level = z + y + ny * offset;
    return { position: [(CASE + height) * c, (CASE + height) * s, level], normal: [up * c - side * nx * s, up * s + side * nx * c, side * ny], grain: [-s, c, 0], finish: [rough, shade, level] };
  });
  const key = rounded([[-radius, 0.0155, 0, 1, SATIN], [0, 0.0135, 0.0105, 1, 0.12], [0, 0.002, 0, 0.6, 0.12], [0, -0.003, 0, 0], [0, -0.012, 0, 0]], 6);
  Object.assign(key[0], { nx: 0, ny: 1 }); // the top is gently domed, not a roof with a ridge
  const pocket = rounded([[-0.002, -0.012, 0, 0], [gap, -0.012, 0, 0], [gap, -0.0028, 0, 0], [gap, 0, 0.0024, 0.6, SATIN], [gap + 0.009, 0.0002, 0, 1, SATIN]]);
  for (const at of [angle, -angle]) {
    lay(at, key);
    lay(at, pocket);
  }
  return surface;
}

/** One closed band around an imaginary wrist: an ellipse that begins and ends under the bezel. */
function bandSurface() {
  const [height, depth, center] = [1, 0.6, -0.54];
  const [half, thick, pitch, relief] = [0.243, 0.036, 0.0262, 0.0026]; // eight grooves with soft ribs between them
  const ribs = Array.from({ length: 41 }, (_, k) => {
    const wave = (k / 5) * 2 * PI;
    const slope = ((relief * 2 * PI) / pitch) * sin(wave);
    return { x: (k / 5 - 4) * pitch, y: thick - relief * (1 - cos(wave)), nx: slope / hypot(slope, 1), ny: 1 / hypot(slope, 1), shade: 1 - 0.6 * smoothstep(-cos(wave), -0.35, 1) };
  });
  const section = rounded([[0, -thick, 0, 0.5], [-half, -thick, 0.022, 0.5], [-half, thick, 0.03, 1], [half, thick, 0.03, 1], [half, -thick, 0.022, 0.5], [0, -thick, 0, 0.5]], 5);
  section.splice(section.length / 2, 0, ...ribs);

  // Stations on the way around the wrist. `length` is measured from the middle of the back, for the holes.
  const steps = 130;
  const begin = 0.42;
  const stations = Array.from({ length: steps + 1 }, (_, i) => {
    const phase = lerp(begin, 2 * PI - begin, i / steps);
    const turn = atan2(height * cos(phase), depth * sin(phase)); // where the outer side looks
    return { y: height * sin(phase), z: center + depth * cos(phase), out: cos(turn), back: sin(turn), away: PI - abs(PI - phase), length: 0 };
  });
  for (let i = 1; i <= steps; i++) stations[i].length = stations[i - 1].length + hypot(stations[i].y - stations[i - 1].y, stations[i].z - stations[i - 1].z);
  const middle = stations[steps / 2].length;

  return new Surface().grid(steps + 1, section.length, (i, j) => {
    const { x, y, nx, ny, shade } = section[j];
    const { away, out, back, length, ...at } = stations[i];
    const slim = smoothstep(away, 0.62, 1.7);
    const [wide, deep] = [lerp(1, 0.9, slim), lerp(1, 0.72, slim)];
    const size = hypot(nx / wide, ny / deep);
    return {
      position: [x * wide, at.y + out * y * deep, at.z + back * y * deep],
      normal: [nx / wide / size, (out * ny) / deep / size, (back * ny) / deep / size],
      grain: [1, 0, 0],
      finish: [sign(y), shade * lerp(0.1, 1, smoothstep(away, 0.5, 0.58)), length - middle],
    };
  });
}

// Materials ------------------------------------------------------------------------------------------------------

const number = (value) => value.toFixed(4); // GLSL wants a decimal point

const vertexShader = /* glsl */ `
${placeGlsl}
attribute vec3 grain, finish;
varying vec3 vLocal, vBend, vGrain, vFinish;
centroid varying vec3 vNormalWorld;
void main() {
  vLocal = position; vFinish = finish;
  vNormalWorld = vBend = mat3(modelMatrix) * normal; vGrain = mat3(modelMatrix) * grain;
  gl_Position = place(modelMatrix * vec4(position, 1.0));
}`;

const partGlsl = /* glsl */ `
${groundGlsl} ${studioGlsl} ${showGlsl}
uniform float uPresence;
varying vec3 vLocal, vBend, vGrain, vFinish;
centroid varying vec3 vNormalWorld; // vBend is the same for derivatives, which need the middle of the pixel
`;

/** Steel: polished where vFinish.x is 0, brushed along the grain where it is more. BODY is the case, MARKS the bezel. */
const steelGlsl = /* glsl */ `
${partGlsl}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y) - 0.5;
}

// The studio is lit for plates as big as a hand. On a narrow ring its bright sky would look like porcelain, so black
// flags take most of it away, one of them behind the camera, and leave the lamps. Coloured light stays in the lamps,
// the steel itself is grey. Satin mixes light and dark, so its contrast is lower.
vec3 lamps(vec3 dir, vec3 view, float soft, float satin, float edge) {
  vec3 light = studio(dir, soft) + mix(0.2, 0.4, uFinish) * (1.0 - smoothstep(-0.3, 0.0, dir.y)); // and the floor gives some back
  light += mix(1.1, 0.7, uFinish) * mix(0.35, 1.0, satin) * smoothstep(0.7, 0.99, dot(dir, normalize(vec3(0.72, 0.0, -0.69))));
  float level = dot(light, vec3(0.3, 0.5, 0.2));
  float matt = max(satin, edge);
  float flag = 1.0 - (0.8 - 0.48 * matt) * smoothstep(0.55, 0.92, dot(dir, -view));
  float gain = mix(level / (1.0 + 0.09 * level * level), 0.34 + 0.12 * level, edge); // no lamp burns out
  gain = mix(gain, TONE.x + TONE.y * level, satin);
  return mix(vec3(level), light, smoothstep(0.3, 1.6, level) * (1.0 - 0.75 * matt)) * gain * flag;
}

// Roughness spreads the light across the traces of the brush. A rounded edge may lie in one pixel as a whole: then
// the light comes from all of it, as from satin, or the edge would look like a dashed line.
vec3 reflected(vec3 n, vec3 across, float rough, vec3 view) {
  vec3 dx = dFdx(vBend), dy = dFdy(vBend);
  float turn = length(dx) + length(dy);
  float soft = 0.004 + rough * 0.2 + 0.1 * min(turn, 1.0);
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 9; i++) {
    float k = float(i) / 4.0 - 1.0;
    vec3 m = normalize(n + across * k * rough + dx * k * 0.5 + dy * (mod(float(i), 2.0) * 0.6 - 0.3));
    sum += vec4(lamps(reflect(view, m), view, soft, rough / ${number(SATIN)}, min(turn, 1.0)), 1.0) * (1.0 - 0.8 * k * k);
  }
  return sum.rgb / sum.a;
}

// A lamp on brushed metal is drawn out to a ray, as on the volume knob of an amplifier: bright where the traces of
// the brush lie across its light.
float ray(vec3 n, vec3 along, vec3 view, vec3 lamp) {
  vec3 h = normalize(normalize(lamp) - view);
  float t = dot(along, h);
  return pow(max(1.0 - t * t, 0.0), 20.0) * smoothstep(0.1, 0.9, dot(n, h));
}

void main() {
  vec3 view = viewDir();
  vec3 n = normalize(vNormalWorld);
  vec3 along = normalize(vGrain);
  vec3 across = normalize(cross(n, along));
  float pixel = max(length(dFdx(vLocal)), length(dFdy(vLocal)));
  float brushed = smoothstep(0.1, 0.3, vFinish.x);
  // What is thinner than a pixel, a side seen edge-on or a fine edge near the outline, would leave a row of sparks.
  float facing = -dot(view, n);
  float edge = min(2.0 * (length(dFdx(vBend)) + length(dFdy(vBend))), 1.0);
  float shade = vFinish.y * smoothstep(0.0, 0.15, facing) * mix(1.0, 0.25 + 0.75 * smoothstep(0.25, 0.75, facing), edge);

  #ifdef MARKS
  // From the front one looks along lip and grip: they lie in the shade, or they would be a row of sparks.
  float below = 1.0 - smoothstep(0.1085, 0.1135, vLocal.z);
  shade *= mix(1.0, mix(0.15, 1.0, 1.0 - smoothstep(0.87, 0.985, abs(dot(view, across)))), below);
  #endif
  #ifdef BODY
  // The flank is open where the keys sit, and the bezel throws a shadow on the case, a longer one on the lugs.
  vec2 key = vec2((abs(atan(vLocal.y, vLocal.x)) - ${number(KEY.angle)}) * ${number(CASE)}, vLocal.z - ${number(KEY.z)});
  if (length(vec2(max(abs(key.x) - ${number(KEY.half)}, 0.0), key.y)) < ${number(KEY.radius + KEY.gap + 0.0078)}) discard;
  float away = length(vLocal.xy) - ${number(BEZEL)};
  shade *= smoothstep(0.004, 0.013, away) * mix(0.35 + 0.65 * smoothstep(0.004, 0.017, away), 0.3 + 0.7 * smoothstep(0.01, 0.1, away), smoothstep(0.42, 0.46, abs(vLocal.y)));
  #endif

  // Traces of the brush in three widths, each as long as it is wider than two pixels.
  float trace = 0.0;
  for (int i = 0; i < 3; i++) {
    float fine = 240.0 * pow(2.4, float(i));
    trace += noise(vec2(vFinish.z * fine, (vLocal.x + vLocal.y) * 3.0 + float(i) * 7.0)) * (0.8 + 0.35 * float(i)) * (1.0 - smoothstep(0.25, 0.6, pixel * fine));
  }
  vec3 lit = normalize(n + across * trace * 0.12 * brushed);
  vec3 light = reflected(lit, across, vFinish.x, view);
  #ifdef MARKS
  light += brushed * (0.9 * ray(lit, along, view, vec3(-0.6, 0.6, 0.5)) + 0.4 * ray(lit, along, view, vec3(0.8, 0.35, 0.5)));
  #endif
  vec3 color = developed(light * mix(vec3(0.27, 0.273, 0.28), vec3(0.24, 0.247, 0.257), uFinish) * shade);

  #ifdef MARKS
  // The minutes are engraved and filled with black lacquer. At 12 o'clock sits a luminous pip in the colour of the look.
  const float MINUTES = 9.5492966; // in a radian
  float minute = atan(vLocal.x, vLocal.y) * MINUTES;
  float nearest = floor(minute + 0.5);
  float pip = 1.0 - step(0.5, abs(nearest));
  float five = 1.0 - step(0.5, mod(abs(nearest) + 0.01, 5.0));
  float radius = length(vLocal.xy);
  vec2 place = vec2((minute - nearest) / MINUTES * radius, radius - clamp(radius, mix(0.4935, 0.4885, five) + 0.003 * pip, 0.4995 - 0.001 * pip));
  float wide = mix(mix(0.0022, 0.0032, five), 0.0052, pip);
  float d = length(place);
  float cover = brushed * (1.0 - smoothstep(-0.7, 0.7, (d - wide) / pixel));
  // The mark is a groove, whose lower wall catches a little light, and the pip a dome.
  const vec3 KEY_LIGHT = vec3(-0.4, 0.68, 0.61);
  vec3 lean = -(along * place.x + across * place.y) / wide;
  float wall = max(dot(normalize(n * 0.4 - lean), KEY_LIGHT), 0.0) * smoothstep(0.55, 0.95, d / wide) * (1.0 - smoothstep(0.3, 0.6, pixel / wide));
  color = mix(color, vec3(0.03 + 0.4 * wall * (1.0 - pip)), cover);
  vec3 lume = mix(vec3(0.93, 0.96, 1.0), mix(vec3(1.0, 0.71, 0.16), uAccent, step(0.5, uAccentGain)), min(uAccentGain * 4.0, 1.0));
  vec3 dome = normalize(n * sqrt(max(1.6 - dot(lean, lean), 0.1)) + lean);
  lume = lume * (0.72 + 0.34 * dot(dome, KEY_LIGHT)) + 0.55 * pow(max(dot(reflect(view, dome), KEY_LIGHT), 0.0), 20.0);
  color = mix(color, lume, pip * brushed * (1.0 - smoothstep(-0.7, 0.7, (d - 0.0043) / pixel)));
  #endif

  show(color, uPresence);
}`;

/** The polished edge of the glass: black, with a fine highlight where vFinish.x says that it curves. */
const crystalGlsl = /* glsl */ `
${partGlsl}
void main() {
  vec3 view = viewDir();
  vec3 n = normalize(vNormalWorld);
  float soft = 0.004 + min(0.1, 0.1 * (length(dFdx(vBend)) + length(dFdy(vBend))));
  float gain = (0.02 + 0.45 * pow(1.0 - abs(dot(view, n)), 4.0) + 0.6 * vFinish.x) * smoothstep(0.0, 0.35, -dot(view, n));
  show(vec3(0.004) + developed(studio(reflect(view, n), soft)) * gain * vFinish.y, uPresence);
}`;

/**
 * Fluoroelastomer: matt and nearly black, with a soft shine where one looks along it. vFinish is 1 on the outer side
 * and -1 on the inner one, the light that arrives, and the way along the band from the middle of its back.
 */
const rubberGlsl = /* glsl */ `
${partGlsl}
float hole(vec2 p) {
  p.y -= clamp(p.y, -0.017, 0.017);
  return length(p) - 0.025;
}
void main() {
  vec3 view = viewDir();
  vec3 n = normalize(vNormalWorld);
  float inside = step(vFinish.x, 0.0);

  // The holes of the lower half. Through one sees the room behind it, except where the wall of the hole is in the way.
  float pixel = max(length(dFdx(vLocal)), length(dFdy(vLocal)));
  vec3 aside = normalize(vGrain), along = cross(n, aside) * (1.0 - 2.0 * inside);
  float number = clamp(floor(vFinish.z / 0.165), 0.0, 6.0);
  vec2 p = vec2(vLocal.x, vFinish.z - (number + 0.5) * 0.165);
  float d = hole(p);
  float through = hole(p + 0.052 * vec2(dot(view, aside), dot(view, along)) / max(-dot(view, n), 0.2));
  vec2 rim = normalize(vec2(p.x, p.y - clamp(p.y, -0.017, 0.017)) + 1e-5);
  n = normalize(n - (aside * rim.x + along * rim.y) * 0.8 * (1.0 - smoothstep(0.0, 0.007, d)));

  float facing = abs(dot(view, n));
  float sheen = 0.018 + 0.16 * pow(1.0 - facing, 4.0) * min(0.4 + 6.0 * facing, 1.0);
  float wide = min(dot(studio(n, 0.3), vec3(0.3333)), 1.6);
  // Inside, light falls in from below: it is dark behind the case and gets brighter to the floor.
  wide *= mix(1.0, 0.4 + 1.9 * (1.0 - smoothstep(-0.95, 0.5, vLocal.y)), inside);
  float light = wide * mix(0.013, 0.04, uFinish) + min(dot(studio(reflect(view, n), 0.3), vec3(0.3333)), 2.2) * sheen;
  // A little noise makes it matt and hides the steps a dark gradient has on 8-bit displays.
  vec3 color = developed(vec3(0.97, 0.985, 1.03) * light * vFinish.y) + (grain(gl_FragCoord.xy) - 0.5) / 110.0;
  vec3 depth = mix(color * 0.25, ground(gl_FragCoord.xy) * 0.9, 1.0 - smoothstep(-0.7, 0.7, through / pixel));
  show(mix(color, depth, 1.0 - smoothstep(-0.7, 0.7, d / pixel)), uPresence);
}`;

/** The whole watch. `face` is the material of the display; the page animates it and turns the bezel. */
export function buildWatch({ face }) {
  const presence = { value: 1 };
  const material = (fragmentShader, defines = {}) =>
    new ShaderMaterial({ uniforms: { ...shared, uPresence: presence }, vertexShader, fragmentShader, defines, side: DoubleSide });

  const glass = new Mesh(new CircleGeometry(GLASS, 128), face);
  glass.position.z = 0.1;
  const edge = new Surface().ring(rounded([[0.462, 0.0998], [0.4738, 0.0998, 0.008, 1, 1], [0.4738, 0.084, 0, 0], [0.476, 0.084, 0, 0]], 6), 240);
  const bezel = bezelSurface().mesh(material(steelGlsl, { MARKS: '', TONE: 'vec2(0.05, 0.11)' }));
  const group = new Group().add(
    glass,
    edge.mesh(material(crystalGlsl)),
    bezel,
    caseSurface().mesh(material(steelGlsl, { BODY: '', TONE: 'vec2(0.34, 0.12)' })),
    keySurface().mesh(material(steelGlsl, { TONE: 'vec2(0.34, 0.12)' })),
    bandSurface().mesh(material(rubberGlsl)),
  );
  return { group, glass, bezel, setPresence: (value) => { presence.value = value; } };
}
