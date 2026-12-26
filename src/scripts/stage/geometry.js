// Shapes on the stage. Unit: the edge of a cover.
import { BufferAttribute, BufferGeometry, ShapeUtils, Vector2 } from 'three';

/** Corner radius of a cover in the mark (1.8 of 22, see app_icon.py of the app) and of a record case. */
export const MARK_RADIUS = 1.8 / 22;
export const CASE_RADIUS = 0.018;
/** A millimetre: a CD case is 125 mm high. */
export const MM = 1 / 125;
/** Room between two cases of the deck that pass the middle, and their thickness of 10.4 mm. */
export const CASE = { gap: 0.075, depth: 10.4 * MM };
/**
 * Radii of a compact disc in millimetres, as the standard has them (ECMA-130, section 8): the hole, the clear hub with
 * the ridge that keeps stacked discs apart, the silver, the tracks in it, the clear rim.
 */
export const DISC = { hole: 7.5, ridge: 17.2, silver: 19, tracks: 23, tracksEnd: 58.4, silverEnd: 59, edge: 60, thickness: 1.2 };

/** The play symbol of the mark, in cover edges from the cover's centre. */
export const PLAY = [[-0.1472, 0.2394], [0.266, 0], [-0.1472, -0.2394]];
export const PLAY_CENTRE = [-0.0095, 0];

/**
 * Outline of a convex polygon with round corners, counter-clockwise. Every point knows the centre of its arc and
 * the direction outwards, so the same outline can be drawn wider or narrower and its normals are exact.
 */
function roundOutline(corners, segments) {
  const unit = ([ax, ay], [bx, by]) => [(bx - ax) / Math.hypot(bx - ax, by - ay), (by - ay) / Math.hypot(bx - ax, by - ay)];
  return corners.flatMap((corner, i) => {
    const [ix, iy] = unit(corners.at(i - 1), corner);
    const [ox, oy] = unit(corner, corners[(i + 1) % corners.length]);
    const from = Math.atan2(-ix, iy);
    const turn = Math.atan2(ix * oy - iy * ox, ix * ox + iy * oy);
    // From the corner to the centre of an arc of radius 1.
    const inset = [ox - ix, oy - iy].map((value) => value / Math.sin(turn));
    return Array.from({ length: segments + 1 }, (_, k) => {
      const angle = from + (turn * k) / segments;
      return { corner, inset, direction: [Math.cos(angle), Math.sin(angle)] };
    });
  });
}

/**
 * The front cover of the mark: a thick plate with the play symbol cut through it. The outer edge is one round
 * radius, the cut has one flat chamfer, both with exact normals: an extruded shape would show every facet.
 * `cut` is 1 at every point of the cut; the material can close it towards PLAY_CENTRE.
 */
export function markFrontGeometry({ depth = 0.1, radius = 0.016, chamfer = 0.013, playRadius = 0.02 } = {}) {
  const position = [];
  const normal = [];
  const cut = [];
  const index = [];
  // `reach` is the radius of the round corners: the outline grows and shrinks with it.
  const at = (point, home, reach) => [0, 1].map((axis) => point.corner[axis] + point.inset[axis] * home + point.direction[axis] * reach);
  const strip = (outline, home, rows, inside = 0) => {
    const start = position.length / 3;
    for (const [reach, z, across, along] of rows) {
      for (const point of outline) {
        position.push(...at(point, home, reach), z);
        normal.push(point.direction[0] * across, point.direction[1] * across, along);
        cut.push(inside);
      }
    }
    const n = outline.length;
    for (let row = 0; row < rows.length - 1; row++) {
      for (let i = 0; i < n; i++) {
        const [p, q] = [start + row * n + i, start + row * n + ((i + 1) % n)];
        index.push(p, p + n, q, q, p + n, q + n);
      }
    }
  };

  const half = depth / 2;
  const plate = roundOutline([[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]], 12);
  const play = roundOutline([PLAY[2], PLAY[1], PLAY[0]], 10);

  const quarter = Array.from({ length: 9 }, (_, i) => (i / 8) * (Math.PI / 2));
  const round = quarter.map((angle) => [MARK_RADIUS - radius * (1 - Math.sin(angle)), half - radius * (1 - Math.cos(angle)), Math.sin(angle), Math.cos(angle)]);
  strip(plate, MARK_RADIUS, [...round, ...round.toReversed().map(([reach, z, across, along]) => [reach, -z, across, -along])]);

  // Into the cut: the chamfer, then the wall. The material lies outside, so the normals point inwards.
  const slope = Math.SQRT1_2;
  strip(play, playRadius, [[playRadius + chamfer, half, -slope, slope], [playRadius, half - chamfer, -slope, slope]], 1);
  strip(play, playRadius, [[playRadius, half - chamfer, -1, 0], [playRadius, chamfer - half, -1, 0]], 1);
  strip(play, playRadius, [[playRadius, chamfer - half, -slope, -slope], [playRadius + chamfer, -half, -slope, -slope]], 1);

  for (const side of [1, -1]) {
    const start = position.length / 3;
    const rim = plate.map((point) => new Vector2(...at(point, MARK_RADIUS, MARK_RADIUS - radius)));
    const hole = play.map((point) => new Vector2(...at(point, playRadius, playRadius + chamfer))).reverse();
    [...rim, ...hole].forEach(({ x, y }, i) => {
      position.push(x, y, side * half);
      normal.push(0, 0, side);
      cut.push(i < rim.length ? 0 : 1);
    });
    for (const face of ShapeUtils.triangulateShape(rim, [hole])) index.push(...face.map((i) => start + i));
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  geometry.setAttribute('cut', new BufferAttribute(new Float32Array(cut), 1));
  geometry.setIndex(index);
  return geometry;
}

/**
 * A rounded plate whose corner radius, depth, width and height are uniforms, so one shape serves covers,
 * the side covers of the mark and devices, and can change from one into the other. The vertex shader
 * builds the position from: corner (which corner of the core), direction (around it), inset and z.
 */
export function plateGeometry(cornerSegments = 6, bevelSegments = 3) {
  const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  const rim = corners.flatMap(([x, y], quarter) =>
    Array.from({ length: cornerSegments + 1 }, (_, i) => {
      const angle = ((quarter + i / cornerSegments) * Math.PI) / 2;
      return { x, y, dx: Math.cos(angle), dy: Math.sin(angle) };
    }));
  const position = [];
  const direction = [];
  const normal = [];
  const add = ({ x, y, dx, dy }, z, inset, sink, nz, nr) => {
    position.push(x, y, z);
    direction.push(dx, dy, inset, sink);
    normal.push(dx * nr, dy * nr, nz);
  };
  const center = { x: 0, y: 0, dx: 0, dy: 0 };
  add(center, 1, 0, 0, 1, 0);
  // Rings from the front edge over the bevel and the side to the back edge.
  const rings = [];
  for (const side of [1, -1]) {
    for (let k = 0; k <= bevelSegments; k++) {
      const step = side > 0 ? k : bevelSegments - k;
      const angle = (step / bevelSegments) * (Math.PI / 2);
      rings.push(position.length / 3);
      for (const point of rim) add(point, side, 1 - Math.sin(angle), 1 - Math.cos(angle), side * Math.cos(angle), Math.sin(angle));
    }
  }
  const back = position.length / 3;
  add(center, -1, 0, 0, -1, 0);

  const n = rim.length;
  const index = [];
  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n;
    index.push(0, rings[0] + i, rings[0] + next);
    index.push(back, rings.at(-1) + next, rings.at(-1) + i);
    for (let r = 0; r < rings.length - 1; r++) {
      const [a, b, c, d] = [rings[r] + i, rings[r] + next, rings[r + 1] + i, rings[r + 1] + next];
      index.push(a, c, b, b, c, d);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('direction', new BufferAttribute(new Float32Array(direction), 4));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  geometry.setIndex(index);
  return geometry;
}

/** Vertex shader part that belongs to plateGeometry. */
export const plateGlsl = /* glsl */ `
attribute vec4 direction;
uniform vec3 uSize;   // width, height, depth
uniform float uRadius, uBevel;
vec3 plate() {
  vec2 core = uSize.xy * 0.5 - uRadius;
  vec2 xy = position.xy * core + direction.xy * (uRadius - direction.z * uBevel);
  return vec3(xy, position.z * (uSize.z * 0.5 - direction.w * uBevel));
}
`;
