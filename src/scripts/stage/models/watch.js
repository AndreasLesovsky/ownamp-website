// The watch: a case of satin steel with polished chamfers, a bezel that turns, two flat keys and a band of
// fluoroelastomer. There is no model file: every part is a cross section, led along a line with exact normals.
//
// Unit: the case is 1.08 wide, so 0.0245 is one millimetre of a 44 mm watch. +z points out of the display.
import { BufferGeometry, CircleGeometry, DoubleSide, Float32BufferAttribute, Group, MathUtils, Mesh, ShaderMaterial } from 'three';
import { groundGlsl, placeGlsl, shared, showGlsl, studioGlsl } from '../shaders.js';

const { euclideanModulo, lerp, smoothstep } = MathUtils;
const { PI, abs, atan2, ceil, cos, hypot, max, min, sign, sin, sqrt, tan } = Math;

const CASE = 0.54; // radius of the case
const SLOT = 0.515; // the same between the lugs, where the band comes out
const [TOP, BOTTOM] = [0.05, -0.082]; // of the case; on its upper side lies the bezel
const BEZEL = 0.5215;
const HOLLOWS = 120; // of its grip, two for every minute, like the clicks of a diver's watch
const GLASS = 0.466; // from here on the glass curves down
const KEY = { angle: 0.47, half: 0.062, radius: 0.029, z: -0.016, gap: 0.006 }; // at 2 and at 4 o'clock
const SATIN = 0.3; // roughness of brushed steel, 0 is polished

/**
 * Rounds the corners of a line. A corner is [x, y, radius, shade, rough]: how much light arrives there, and how
 * rough the facet is that begins there. The points come back with their normals, which look to the left of the way.
 */
const rounded = (corners, fine = 3) => corners.flatMap(([x, y, radius = 0, shade = 1, rough = 0], i) => {
  const [before, after] = [corners[i - 1], corners[i + 1]];
  const out = after && atan2(after[1] - y, after[0] - x);
  const into = before ? atan2(y - before[1], x - before[0]) : out;
  const turn = before && after ? euclideanModulo(out - into + PI, 2 * PI) - PI : 0;
  const [bow, cut, steps] = [turn < 0 ? radius : -radius, abs(radius * tan(turn / 2)), radius ? fine : 1];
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

/**
 * One geometry from several sweeps: [places, points, vertex] leads the points of a cross section from place to place.
 * `vertex(place, point, j)` gives position, normal, grain (the way of the brush) and finish: how rough, how much light
 * arrives, and a coordinate across the traces of the brush.
 */
function woven(...sweeps) {
  const data = { position: [], normal: [], grain: [], finish: [] };
  const index = [];
  for (const [places, points, vertex] of sweeps) {
    places.forEach((place, i) => points.forEach((point, j) => {
      const [d, row] = [data.position.length / 3, points.length];
      if (i && j) index.push(d - row - 1, d - row, d, d - row - 1, d, d - 1);
      for (const [name, values] of Object.entries(vertex(place, point, j))) data[name].push(...values);
    }));
  }
  const geometry = new BufferGeometry().setIndex(index);
  for (const [name, values] of Object.entries(data)) geometry.setAttribute(name, new Float32BufferAttribute(values, 3));
  return geometry;
}

/** A line turned around the axis of the watch. */
const ring = (line, segments) => [arc(0, 0, 1, 0, 2 * PI, segments), line, ({ x: c, y: s }, { x, y, nx, ny, rough, shade }) =>
  ({ position: [x * c, x * s, y], normal: [nx * c, nx * s, ny], grain: [-s, c, 0], finish: [rough, shade, x] })];

/**
 * The bezel. From the front: a polished chamfer, the satin face, a polished slope, and a lip that keeps the outline
 * clean. From the side: a grip between two lips, as on the volume knob of an amplifier.
 */
function bezelGeometry() {
  const land = (radius) => 0.1245 - (radius - 0.4838) * 0.16; // the satin face falls a little to the outside
  const [rim, lip, grip, inside] = [0.5095, 0.109, BEZEL - 0.0018, BEZEL - 0.009];
  const face = rounded([
    [0.4748, 0.088, 0, 0], [0.4748, 0.1055, 0, 0], [0.4838, land(0.4838), 0.003, 1, SATIN], [rim, land(rim), 0.0016, 1],
    [BEZEL, lip, 0.005, 1], [BEZEL, lip - 0.0065, 0.0015, 0.35], [inside, lip - 0.0075, 0, 0],
  ]);
  const foot = rounded([[inside, 0.0665, 0, 0], [BEZEL, 0.0655, 0.0012, 0.35], [BEZEL, 0.0585, 0.0012, 0.35], [inside, 0.0575, 0, 0], [inside, 0.044, 0, 0]], 1);

  // Round hollows with narrow lands between them, whose edges are broken so that they catch the light.
  const half = (PI * BEZEL) / HOLLOWS;
  const [wide, steep, edge] = [half * 0.86, 0.75, 0.0012];
  const hollow = rounded([[-half, 0], [-wide, 0, edge], [0, -wide * tan(steep), wide / sin(steep) - edge], [wide, 0, edge], [half, 0]], 5).slice(1, -1);
  const around = Array.from({ length: HOLLOWS + 1 }, (_, i) => hollow.map(({ x, ...rest }) => ({ ...rest, angle: (i / HOLLOWS) * 2 * PI + x / BEZEL }))).flat();
  const heights = [[lip - 0.007, 0.3], [lip - 0.011, 1], [0.0645, 0.4]]; // and how much light arrives there
  return woven(ring(face, 240), ring(foot, 240), [around, heights, ({ angle, y, nx, ny }, [z, shade]) => {
    const [r, c, s] = [grip + y, cos(angle), sin(angle)];
    return { position: [r * c, r * s, z], normal: [ny * c - nx * s, ny * s + nx * c, 0], grain: [-s, c, 0], finish: [0, shade, z] };
  }]);
}

/** The case from the front, clockwise from 12 o'clock: between the lugs, around a lug, along the flank. */
function caseOutline() {
  const [inner, line, tip] = [0.249, 0.336, 0.61]; // sides and end of a lug
  const [lean, fillet] = [0.05, 0.1]; // it tapers a little, and flows into the round case
  const along = sqrt((CASE + fillet) ** 2 - (line + fillet) ** 2);
  const [x, y] = [cos(lean) * (line + fillet) - sin(lean) * along, sin(lean) * (line + fillet) + cos(lean) * along];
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
  const [reach, lift] = [max(0, abs(y) - 0.42), max(0, abs(y) - 0.51)];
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

function caseGeometry() {
  const outline = caseOutline();
  const profile = rounded([
    [-0.02, TOP, 0, 1, SATIN], [-0.013, TOP, 0.003, 1], [0, TOP - 0.013, 0.016, 1, SATIN],
    [0, BOTTOM + 0.016, 0.003, 1], [-0.016, BOTTOM, 0.003, 0.7, SATIN], [-0.02, BOTTOM, 0, 0.5, SATIN],
  ], 2);
  const back = rounded([[SLOT, BOTTOM, 0, 0.5, SATIN], [0.38, BOTTOM - 0.01, 0, 0.5], [0, -0.125, 0, 0.3]]);
  return woven(ring(back, 64), [outline, profile, (place, { x: offset, y: z, nx: side, ny: up, rough, shade }, j) => {
    const { x, y, nx, ny } = place;
    const flat = abs(up) > 0.9;
    const position = j % (profile.length - 1) ? [x + nx * offset, y + ny * offset, z] : [...core(place), z];
    return bent({ position, normal: [nx * side, ny * side, up], grain: flat ? [0, 1, 0] : [-ny, nx, 0], finish: [rough, shade, flat ? position[0] : z] });
  }]);
}

/** The keys: pills that follow the flank, and around each one the edge of the pocket it sits in. */
function keyGeometry() {
  const { angle, half, radius, z, gap } = KEY;
  // The ends are superellipses: where a plain half circle begins, the highlights of the straight side would break off.
  const end = (side) => arc(0, 0, 1, PI / 2, -PI / 2, 24).map(({ x, y }) => {
    const [nx, ny] = [abs(x) ** 1.2 / 1.2, sign(y) * abs(y) ** 1.2];
    const size = side * hypot(nx, ny);
    return { x: side * (half + 1.2 * radius * abs(x) ** 0.8), y: side * radius * sign(y) * abs(y) ** 0.8, nx: nx / size, ny: ny / size };
  });
  const pill = divided([...end(1), ...end(-1), end(1)[0]], 0.016);
  const key = rounded([[-radius, 0.0155, 0, 1, SATIN], [0, 0.0135, 0.0105, 1, 0.12], [0, 0.002, 0, 0.6, 0.12], [0, -0.003, 0, 0], [0, -0.012, 0, 0]], 6);
  Object.assign(key[0], { nx: 0, ny: 1 }); // the top is a dome, not a roof with a ridge
  const pocket = rounded([[-0.002, -0.012, 0, 0], [gap, -0.012, 0, 0], [gap, -0.0028, 0, 0], [gap, 0, 0.0024, 0.6, SATIN], [gap + 0.009, 0.0002, 0, 1, SATIN]]);
  const laid = (at) => ({ x, y, nx, ny }, { x: offset, y: height, nx: side, ny: up, rough, shade }) => {
    const [turn, r, level] = [at + (x + nx * offset) / CASE, CASE + height, z + y + ny * offset];
    const [c, s] = [cos(turn), sin(turn)];
    return { position: [r * c, r * s, level], normal: [up * c - side * nx * s, up * s + side * nx * c, side * ny], grain: [-s, c, 0], finish: [rough, shade, level] };
  };
  return woven(...[angle, -angle].flatMap((at) => [[pill, key, laid(at)], [pill, pocket, laid(at)]]));
}

/** One closed band around an imaginary wrist: an ellipse that begins and ends under the bezel. */
function bandGeometry() {
  const [height, depth, center] = [1, 0.6, -0.54];
  const [half, thick, pitch, relief] = [0.243, 0.036, 0.0262, 0.0026]; // eight grooves with soft ribs between them
  const ribs = Array.from({ length: 41 }, (_, k) => {
    const wave = (k / 5) * 2 * PI;
    const slope = ((relief * 2 * PI) / pitch) * sin(wave);
    const [nx, ny] = [slope / hypot(slope, 1), 1 / hypot(slope, 1)];
    return { x: (k / 5 - 4) * pitch, y: thick - relief * (1 - cos(wave)), nx, ny, shade: 1 - 0.6 * smoothstep(-cos(wave), -0.35, 1) };
  });
  // Like everything from a mould it is wider below: that closes the gap to the lugs, through which one would see the wall.
  const base = half + 0.0105;
  const section = rounded([[0, -thick, 0, 0.5], [-base, -thick, 0.022, 0.5], [-half, thick, 0.03, 1], [half, thick, 0.03, 1], [base, -thick, 0.022, 0.5], [0, -thick, 0, 0.5]], 5);
  section.splice(section.length / 2, 0, ...ribs);

  const phases = Array.from({ length: 131 }, (_, i) => lerp(0.42 - PI, PI - 0.42, i / 130)); // 0 is the middle of the back
  return woven([phases, section, (phase, { x, y, nx, ny, shade }) => {
    const away = PI - abs(phase); // from the case, on both sides
    const slim = smoothstep(away, 0.62, 1.7);
    const [wide, deep] = [lerp(1, 0.9, slim), lerp(1, 0.72, slim)];
    const turn = atan2(-height * cos(phase), -depth * sin(phase)); // where its outer side looks
    const [out, back, size] = [cos(turn), sin(turn), hypot(nx / wide, ny / deep)];
    const way = 0.815 * phase + 0.1 * sin(2 * phase); // nearly the length from the middle
    return {
      position: [x * wide, -height * sin(phase) + out * y * deep, center - depth * cos(phase) + back * y * deep],
      normal: [nx / wide / size, (out * ny) / deep / size, (back * ny) / deep / size],
      grain: [1, 0, 0],
      finish: [sign(y), shade * lerp(0.1, 1, smoothstep(away, 0.5, 0.58)), way],
    };
  }]);
}

const number = (value) => value.toFixed(4); // GLSL wants a decimal point

const vertexShader = /* glsl */ `
${placeGlsl}
attribute vec3 grain, finish;
varying vec3 vLocal, vBend, vGrain, vFinish, vAxis;
centroid varying vec3 vNormalWorld;
void main() {
  vLocal = position; vFinish = finish; vAxis = modelMatrix[2].xyz;
  vNormalWorld = vBend = mat3(modelMatrix) * normal; vGrain = mat3(modelMatrix) * grain;
  gl_Position = place(modelMatrix * vec4(position, 1.0));
}`;

const partGlsl = /* glsl */ `
${groundGlsl} ${studioGlsl} ${showGlsl}
uniform float uPresence;
varying vec3 vLocal, vBend, vGrain, vFinish, vAxis; // vAxis points out of the display
centroid varying vec3 vNormalWorld; // vBend is the same for derivatives, which need the middle of the pixel

// What a part has to know of the place it draws. The brush runs along it, dx and dy are the turn of the normal from
// pixel to pixel, \`pixel\` is the size of one on the watch.
vec3 view, n, along, across, dx, dy;
float facing, bend, pixel;
void look() {
  view = viewDir(); n = normalize(vNormalWorld); along = normalize(vGrain); across = normalize(cross(n, along));
  dx = dFdx(vBend); dy = dFdy(vBend); bend = length(dx) + length(dy);
  facing = -dot(view, n); pixel = max(length(dFdx(vLocal)), length(dFdy(vLocal)));
}

float cover(float d) { return 1.0 - smoothstep(-0.7, 0.7, d / pixel); } // share of the pixel inside an outline
float noise(vec2 p) {
  vec2 i = floor(p), f = smoothstep(0.0, 1.0, fract(p));
  return mix(mix(grain(i), grain(i + vec2(1.0, 0.0)), f.x), mix(grain(i + vec2(0.0, 1.0)), grain(i + 1.0), f.x), f.y) - 0.5;
}
`;

/** Steel: polished where vFinish.x is 0, brushed along the grain where it is more. */
const steelGlsl = /* glsl */ `
${partGlsl}
// The studio is lit for plates as big as a hand. On a narrow ring its bright sky would look like porcelain, so black
// flags take most of it away, one of them behind the camera, and leave the lamps. One more stands behind the watch on
// the right, for flank and keys. Coloured light stays in the lamps, the steel itself is grey.
vec3 lamps(vec3 dir, float soft, float satin, float edge, vec2 tone) {
  float matt = max(satin, edge);
  vec3 light = studio(dir, soft) + mix(0.2, 0.4, uFinish) * (1.0 - smoothstep(-0.3, 0.0, dir.y)) // the floor gives some back
    + mix(1.1, 0.7, uFinish) * mix(0.35, 1.0, satin) * smoothstep(0.7, 0.99, dot(dir, vec3(0.722, 0.0, -0.692)));
  float level = dot(light, vec3(0.3, 0.5, 0.2));
  // Polished steel has hard contrasts, though no lamp burns out; satin mixes light and dark.
  float gain = mix(mix(level / (1.0 + 0.09 * level * level), 0.34 + 0.12 * level, edge), tone.x + tone.y * level, satin);
  gain *= 1.0 - (0.8 - 0.48 * matt) * smoothstep(0.55, 0.92, dot(dir, -view));
  return mix(vec3(level), light, smoothstep(0.3, 1.6, level) * (1.0 - 0.75 * matt)) * gain;
}

// Roughness spreads the light across the traces of the brush. A rounded edge may lie in one pixel as a whole: then
// the light comes from all of it, or the edge would look like a dashed line.
vec3 reflected(vec3 normal, vec2 tone) {
  float rough = vFinish.x, edge = min(bend, 1.0);
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 9; i++) {
    float k = float(i) / 4.0 - 1.0;
    vec3 m = normalize(normal + across * k * rough + dx * k * 0.8 + dy * (mod(float(i), 2.0) - 0.5));
    vec3 light = lamps(reflect(view, m), 0.004 + 0.2 * rough + 0.1 * edge, rough / ${number(SATIN)}, edge, tone);
    sum += vec4(light, 1.0) * (1.0 - 0.8 * k * k);
  }
  return sum.rgb / sum.a;
}

// On turned metal a lamp is drawn out to a ray: bright where the traces lie across its light.
float ray(vec3 lamp) { float t = dot(along, normalize(lamp - view)); return pow(max(1.0 - t * t, 0.0), 20.0); }

// The colour of the place. \`shade\` is the light its neighbours leave, \`turned\` is 1 for the bezel, which came off a lathe.
vec3 steel(float shade, float turned) {
  // Traces of the brush in three widths, each as long as it is wider than two pixels.
  float brushed = smoothstep(0.1, 0.3, vFinish.x), trace = 0.0;
  for (float i = 0.0; i < 3.0; i++) {
    float fine = 240.0 * pow(2.4, i);
    trace += (0.8 + 0.35 * i) * noise(vec2(vFinish.z * fine, (vLocal.x + vLocal.y) * 3.0 + i * 7.0)) * (1.0 - smoothstep(0.25, 0.6, pixel * fine));
  }
  vec3 light = reflected(normalize(n + across * trace * 0.12 * brushed), mix(vec2(0.34, 0.12), vec2(0.05, 0.11), turned));
  light += turned * brushed * facing * (ray(vec3(-0.61, 0.61, 0.51)) + 0.45 * ray(vec3(0.79, 0.35, 0.5)));
  // What is thinner than a pixel, a side seen edge-on or a fine edge near the outline, would leave a row of sparks.
  shade *= vFinish.y * smoothstep(0.0, 0.15, facing) * mix(1.0, 0.25 + 0.75 * smoothstep(0.25, 0.75, facing), min(2.0 * bend, 1.0));
  return developed(light * mix(vec3(0.27, 0.273, 0.28), vec3(0.24, 0.247, 0.257), uFinish) * shade);
}
`;

const keyGlsl = `${steelGlsl} void main() { look(); show(steel(1.0, 0.0), uPresence); }`;

const caseGlsl = /* glsl */ `
${steelGlsl}
void main() {
  look();
  // The flank is open where the keys sit, and the bezel throws a shadow on the case, a longer one on the lugs.
  vec2 key = vec2((abs(atan(vLocal.y, vLocal.x)) - ${number(KEY.angle)}) * ${number(CASE)}, vLocal.z - ${number(KEY.z)});
  if (length(vec2(max(abs(key.x) - ${number(KEY.half)}, 0.0), key.y)) < ${number(KEY.radius + KEY.gap + 0.0078)}) discard;
  float away = length(vLocal.xy) - ${number(BEZEL)};
  float shade = mix(0.35 + 0.65 * smoothstep(0.004, 0.017, away), 0.3 + 0.7 * smoothstep(0.01, 0.1, away), smoothstep(0.42, 0.46, abs(vLocal.y)));
  show(steel(shade * smoothstep(0.004, 0.013, away), 0.0), uPresence);
}`;

/** The bezel: its minutes are filled with black lacquer, and at 12 o'clock glows a pip in the colour of the look. */
const bezelGlsl = /* glsl */ `
${steelGlsl}
const float MINUTES = 9.5492966; // in a radian
const vec3 LAMP = vec3(-0.4, 0.68, 0.61);
void main() {
  look();
  // From the front one looks along lips and grip: they lie in the shade, or they would be a row of sparks.
  float below = 1.0 - smoothstep(0.1085, 0.1135, vLocal.z);
  vec3 color = steel(1.0 - 0.93 * below * smoothstep(0.87, 0.985, abs(dot(view, normalize(vAxis)))), 1.0);

  float radius = length(vLocal.xy), minute = atan(vLocal.x, vLocal.y) * MINUTES, nearest = floor(minute + 0.5);
  float five = 1.0 - step(0.5, mod(abs(nearest) + 0.01, 5.0)), satin = smoothstep(0.1, 0.3, vFinish.x);
  bool pip = nearest == 0.0;
  vec2 ends = pip ? vec2(0.4915, 0.4985) : vec2(mix(0.4935, 0.4885, five), 0.4995);
  vec2 spot = vec2((minute - nearest) / MINUTES * radius, radius - clamp(radius, ends.x, ends.y)); // from its middle line
  color = mix(color, vec3(0.03), satin * cover(length(spot) - (pip ? 0.0052 : mix(0.0022, 0.0032, five))));
  if (pip) {
    vec3 lume = mix(vec3(0.93, 0.96, 1.0), mix(vec3(1.0, 0.71, 0.16), uAccent, step(0.5, uAccentGain)), min(uAccentGain * 4.0, 1.0));
    vec3 dome = normalize(n - (along * spot.x + across * spot.y) / 0.0055);
    lume = lume * (0.72 + 0.34 * dot(dome, LAMP)) + 0.55 * pow(max(dot(reflect(view, dome), LAMP), 0.0), 20.0);
    color = mix(color, lume, satin * cover(length(spot) - 0.0043));
  }
  show(color, uPresence);
}`;

/** The polished edge of the glass: black, with a fine highlight where vFinish.x says that it curves. */
const crystalGlsl = /* glsl */ `
${partGlsl}
void main() {
  look();
  float gain = (0.02 + 0.45 * pow(max(1.0 - abs(facing), 0.0), 4.0) + 0.6 * vFinish.x) * smoothstep(0.0, 0.35, facing);
  show(vec3(0.004) + developed(studio(reflect(view, n), 0.004 + 0.1 * min(bend, 1.0))) * gain * vFinish.y, uPresence);
}`;

/**
 * Fluoroelastomer: matt and nearly black, with a soft shine where one looks along it. vFinish: 1 on the outer side and
 * -1 on the inner one, the light that arrives, and the way along the band from the middle of its back.
 */
const rubberGlsl = /* glsl */ `
${partGlsl}
vec2 axis(vec2 p) { return vec2(p.x, p.y - clamp(p.y, -0.017, 0.017)); } // from the middle line of a hole
void main() {
  look();
  float inside = step(vFinish.x, 0.0);

  // Six holes in the lower half. Through one sees the room behind it, except where its wall is in the way.
  vec3 down = cross(n, along) * (1.0 - 2.0 * inside);
  vec2 p = vec2(vLocal.x, vFinish.z - (clamp(floor(vFinish.z / 0.165), 0.0, 5.0) + 0.5) * 0.165);
  float d = length(axis(p)) - 0.025;
  float through = length(axis(p + 0.052 * vec2(dot(view, along), dot(view, down)) / max(facing, 0.2))) - 0.025;
  vec2 rim = normalize(axis(p) + 1e-5) * 0.8 * (1.0 - smoothstep(0.0, 0.007, d));
  n = normalize(n - along * rim.x - down * rim.y);

  float open = abs(dot(view, n));
  float sheen = 0.018 + mix(0.1, 0.16, uFinish) * pow(max(1.0 - open, 0.0), 4.0) * min(0.4 + 6.0 * open, 1.0);
  float wide = min(dot(studio(n, 0.3), vec3(0.3333)), 1.6);
  wide *= mix(1.0, 2.55 - 2.3 * smoothstep(-0.85, 0.45, vLocal.y), inside); // light from below, dark behind the case
  float light = wide * mix(0.013, 0.04, uFinish) + min(dot(studio(reflect(view, n), 0.3), vec3(0.3333)), 2.2) * sheen;
  light *= 1.0 + 0.3 * noise(vec2(vLocal.x, vFinish.z) * 520.0) * (1.0 - smoothstep(0.12, 0.35, pixel * 520.0)); // a matt skin
  // A little noise hides the steps a dark gradient has on 8-bit displays.
  vec3 color = developed(vec3(0.97, 0.985, 1.03) * light * vFinish.y) + (grain(gl_FragCoord.xy) - 0.5) / 110.0;
  show(mix(color, mix(color * 0.25, ground(gl_FragCoord.xy) * 0.9, cover(through)), cover(d)), uPresence);
}`;

/** The whole watch. `face` is the material of the display; the page animates it and turns the bezel. */
export function buildWatch({ face }) {
  const presence = { value: 1 };
  // Both sides are drawn, because the reflection in the floor turns the winding of all triangles around.
  const part = (geometry, fragmentShader) =>
    new Mesh(geometry, new ShaderMaterial({ uniforms: { ...shared, uPresence: presence }, vertexShader, fragmentShader, side: DoubleSide }));

  const glass = new Mesh(new CircleGeometry(GLASS, 128), face);
  glass.position.z = 0.1;
  const crystal = rounded([[0.462, 0.0998], [0.4738, 0.0998, 0.008, 1, 1], [0.4738, 0.084, 0, 0], [0.476, 0.084, 0, 0]], 6);
  const bezel = part(bezelGeometry(), bezelGlsl);
  const group = new Group().add(
    glass, part(woven(ring(crystal, 240)), crystalGlsl), bezel, part(caseGeometry(), caseGlsl), part(keyGeometry(), keyGlsl), part(bandGeometry(), rubberGlsl),
  );
  return { group, glass, bezel, setPresence: (value) => { presence.value = value; } };
}
