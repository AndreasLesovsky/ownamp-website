// Shapes on the stage. Unit: the edge of a cover.
import { BufferAttribute, BufferGeometry, ExtrudeGeometry, Path, Shape } from 'three';

/** Corner radius of a cover in the mark (1.8 of 22, see app_icon.py of the app) and of a record case. */
export const MARK_RADIUS = 1.8 / 22;
export const CASE_RADIUS = 0.018;

/** The play symbol of the mark, in cover edges from the cover's centre. */
export const PLAY = [[-0.1472, 0.2394], [0.266, 0], [-0.1472, -0.2394]];

function roundedPath(path, points, radius) {
  const n = points.length;
  points.forEach(([x, y], i) => {
    const [px, py] = points[(i + n - 1) % n];
    const [nx, ny] = points[(i + 1) % n];
    const a = radius / Math.hypot(px - x, py - y);
    const b = radius / Math.hypot(nx - x, ny - y);
    path[i ? 'lineTo' : 'moveTo'](x + (px - x) * a, y + (py - y) * a);
    path.quadraticCurveTo(x, y, x + (nx - x) * b, y + (ny - y) * b);
  });
  path.closePath();
  return path;
}

/** The front cover of the mark: a thick plate with the play symbol cut through it. */
export function markFrontGeometry(depth = 0.1, bevel = 0.016) {
  const h = 0.5 - bevel;
  const shape = roundedPath(new Shape(), [[-h, h], [-h, -h], [h, -h], [h, h]], MARK_RADIUS);
  shape.holes.push(roundedPath(new Path(), PLAY, 0.018));
  const geometry = new ExtrudeGeometry(shape, { depth: depth - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 10 });
  geometry.translate(0, 0, bevel - depth / 2);
  geometry.deleteAttribute('uv');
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
