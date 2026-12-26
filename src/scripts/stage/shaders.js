// GLSL shared by everything on the stage.
//
// All objects stand in one studio: a bright sky, a hard dark horizon, a floor that brightens towards the
// viewer, and tall soft boxes. It is a formula, not a picture, so it is sharp at every size, costs no
// download, and its lights can move with the scroll and take the colour of a look.
//
// Reflections in the floor are the same objects drawn a second time upside down (uMirror = 1). They mix
// with the ground in the shader, so they can stay opaque and hide each other properly.

/** Uniforms every material shares. The stage writes them once per frame. */
export const shared = {
  uMirror: { value: 0 },
  uMirrorGain: { value: 0.34 }, // strength of a reflection at the floor
  uMirrorReach: { value: 0.55 }, // height above the floor at which it has faded
  uFloorY: { value: -0.5 },
  uEye: { value: null },
  uFinish: { value: 0 }, // 0 black, 1 silver
  uThere: { value: 1 }, // how much of the scene is there, while one takes over from another
  uSweep: { value: 0 }, // turns the soft boxes around the stage
  uAccent: { value: null }, // colour of the look
  uAccentGain: { value: 0 },
  uView: { value: null }, // size of the drawing buffer
  // The room of the scene: where the floor begins, and its light.
  uHorizon: { value: 0.4 },
  uSpot: { value: null }, // centre and radius of the light on the wall
  uPool: { value: null }, // centre and radius of the light on the floor
  uShade: { value: 0 }, // darkens the whole ground, for scenes that need black
  // The room of the scene before, and how much of it is still to be seen.
  uPast: { value: 0 },
  uPastSpot: { value: null },
  uPastPool: { value: null },
  uPastFloor: { value: null }, // its horizon and its shade
};

export const groundGlsl = /* glsl */ `
uniform vec2 uView, uPastFloor;
uniform float uHorizon, uFinish, uShade, uAccentGain, uPast;
uniform vec4 uSpot, uPool, uPastSpot, uPastPool;
uniform vec3 uAccent;

float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

vec3 room(vec2 uv, float horizon, vec4 spotAt, vec4 poolAt, float shade) {
  float wallHeight = clamp((uv.y - horizon) / max(1.0 - horizon, 0.001), 0.0, 1.0);
  float floorDepth = clamp((horizon - uv.y) / max(horizon, 0.001), 0.0, 1.0);
  wallHeight *= wallHeight * (3.0 - 2.0 * wallHeight); floorDepth *= floorDepth * (3.0 - 2.0 * floorDepth);
  float spot = 1.0 - smoothstep(0.0, 1.0, length((uv - spotAt.xy) / spotAt.zw));
  float pool = 1.0 - smoothstep(0.0, 1.0, length((uv - poolAt.xy) / poolAt.zw));
  spot *= spot; pool *= pool;

  // A faint accent (Hi-Fi) stays in the lamps; a strong one colours the room.
  vec3 tint = mix(vec3(1.0), uAccent, max(0.0, uAccentGain - 0.4) * 1.5);
  vec3 darkWall = mix(vec3(0.022, 0.024, 0.028), vec3(0.043, 0.047, 0.059), wallHeight) + vec3(0.155, 0.168, 0.2) * tint * spot;
  vec3 darkFloor = mix(vec3(0.0), vec3(0.02, 0.02, 0.024), floorDepth) + vec3(0.13, 0.135, 0.145) * tint * pool;
  vec3 lightWall = mix(vec3(0.875, 0.882, 0.894), vec3(0.937, 0.941, 0.949), wallHeight);
  lightWall = mix(lightWall, mix(vec3(1.0), uAccent, max(0.0, uAccentGain - 0.4) * 0.3), spot);
  vec3 lightFloor = mix(vec3(0.765, 0.776, 0.796), vec3(0.886, 0.894, 0.906), floorDepth);
  lightFloor = mix(lightFloor, vec3(0.93, 0.935, 0.945), pool * 0.5);

  float edge = smoothstep(horizon - 0.0016, horizon + 0.0016, uv.y);
  return mix(mix(darkFloor, darkWall, edge), mix(lightFloor, lightWall, edge), uFinish) * (1.0 - shade);
}

// Wall and floor of the finish, as the visitor sees them (sRGB, not tone mapped).
vec3 ground(vec2 pixel) {
  vec2 uv = pixel / uView;
  vec3 color = room(uv, uHorizon, uSpot, uPool, uShade);
  if (uPast > 0.0) color = mix(color, room(uv, uPastFloor.x, uPastSpot, uPastPool, uPastFloor.y), uPast);
  // One step of noise hides the bands a dark gradient has on 8-bit displays.
  return color + (grain(pixel) - 0.5) / 255.0;
}
`;

export const studioGlsl = /* glsl */ `
uniform float uSweep;

float box(float azimuth, float center, float width) {
  float d = abs(fract(azimuth - center + 0.5) - 0.5);
  return 1.0 - smoothstep(width * 0.7, width, d);
}

// Light that arrives from a direction. \`soft\` blurs it for rougher surfaces.
vec3 studio(vec3 dir, float soft) {
  float e = asin(clamp(dir.y, -1.0, 1.0)) * 0.31830989;
  float a = atan(dir.z, dir.x) * 0.15915494 + 0.5 + uSweep;
  float sky = 0.3 + 0.62 * smoothstep(-soft, 0.17 + soft, e) + 1.9 * smoothstep(0.2 - soft, 0.255 + soft, e) * (1.0 - smoothstep(0.31 - soft, 0.42 + soft, e));
  float low = 0.035 + 0.2 * smoothstep(0.0, 0.1, -e) + 0.5 * smoothstep(0.12, 0.25, -e) * (1.0 - smoothstep(0.28, 0.45, -e));
  float level = mix(low, sky, smoothstep(-0.005 - soft, 0.004 + soft, e));

  float height = smoothstep(-0.05 - soft, 0.02 + soft, e) * (1.0 - smoothstep(0.3 - soft, 0.36 + soft, e));
  float white = box(a, 0.2, 0.035 + soft) * 2.4 + box(a, 0.66, 0.02 + soft) * 2.0 + box(a, 0.03, 0.06 + soft) * 1.1;
  float wide = box(a, 0.82, 0.05 + soft) * 1.7;
  float narrow = box(a, 0.335, 0.014 + soft) * 2.4 + box(a, 0.95, 0.007 + soft) * 1.8;
  float gain = mix(1.0, 0.78, uFinish) * height;

  vec3 color = vec3(level) * vec3(1.0 - 0.02 * (1.0 - min(level, 1.0)), 1.0, 1.0 + 0.06 * (1.0 - min(level, 1.0)));
  float strong = max(0.0, uAccentGain - 0.4) * 1.6;
  color *= mix(vec3(1.0), 0.45 + 0.75 * uAccent, strong * 0.38);
  vec3 wideLight = mix(vec3(1.0), uAccent * 1.3, min(strong, 1.0));
  vec3 narrowLight = mix(vec3(1.0), uAccent * 1.3, min(uAccentGain * 2.5, 1.0));
  return color + (white + wideLight * wide + narrowLight * narrow) * gain;
}
`;

/** Vertex helpers: world position, and the reflected copy when uMirror is 1. */
export const placeGlsl = /* glsl */ `
uniform float uMirror, uFloorY;
varying vec3 vWorld;
vec4 place(vec4 world) {
  vWorld = world.xyz;
  if (uMirror > 0.5) world.y = 2.0 * uFloorY - world.y;
  return projectionMatrix * viewMatrix * world;
}
`;

/** Fragment helpers: view direction (from the mirrored eye for reflections) and the final colour. */
export const showGlsl = /* glsl */ `
uniform float uMirror, uFloorY, uMirrorGain, uMirrorReach, uThere;
uniform vec3 uEye;
varying vec3 vWorld;

vec3 viewDir() {
  vec3 eye = uEye;
  if (uMirror > 0.5) eye.y = 2.0 * uFloorY - eye.y;
  return normalize(vWorld - eye);
}

vec3 developed(vec3 light) { return linearToOutputTexel(vec4(toneMapping(light), 1.0)).rgb; }

// How much of an object is to be seen here: a reflection sinks into the floor with its height above it.
// \`presence\` 0 is an object that has not come out of the dark (or the bright) of the room yet.
float seen(float presence) {
  presence *= uThere;
  if (uMirror > 0.5) {
    float height = (vWorld.y - uFloorY) / uMirrorReach;
    if (height < 0.0) discard;
    presence *= uMirrorGain * pow(clamp(1.0 - height, 0.0, 1.0), 1.35);
  }
  if (presence < 0.004) discard;
  return presence;
}
// Prints a colour as the visitor sees it.
void show(vec3 color, float presence) {
  presence = seen(presence);
  gl_FragColor = vec4(presence < 0.999 ? mix(ground(gl_FragCoord.xy), color, presence) : color, 1.0);
}
void show(vec3 color) { show(color, 1.0); }
`;
