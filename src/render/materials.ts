/**
 * One look for everything in the world. Each material made here knows about the
 * owner's colour, about land out of sight (drained of colour) and about the cut
 * (everything south of it is sliced away).
 */
import * as THREE from 'three';
import { mulberry } from './random.ts';

/**
 * A tile of rough stuff that repeats without a seam: red is short fibres, green is lumps, both lit from the side
 * of the sun as if they stood up, and blue is slow patches. One look-up instead of noise worked out for every pixel,
 * and the graphics card blurs it for a distance by itself.
 */
function feltTexture(): THREE.DataTexture {
  const n = 256, random = mulberry(4711), data = new Uint8Array(n * n * 4), high = [new Float32Array(n * n), new Float32Array(n * n), new Float32Array(n * n)];
  const lattice = (to: Float32Array, cells: number, much: number): void => {
    const at = Float32Array.from({ length: cells * cells }, () => random()), ease = (t: number): number => t * t * (3 - 2 * t);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = (x / n) * cells, v = (y / n) * cells, i = Math.floor(u), j = Math.floor(v), a = ease(u - i), b = ease(v - j), k = (i + 1) % cells, l = (j + 1) % cells;
      to[y * n + x] += much * ((at[j * cells + i] * (1 - a) + at[j * cells + k] * a) * (1 - b) + (at[l * cells + i] * (1 - a) + at[l * cells + k] * a) * b - 0.5);
    }
  };
  lattice(high[1], 22, 1); lattice(high[1], 47, 0.55); lattice(high[2], 4, 1); lattice(high[2], 9, 0.6); lattice(high[2], 19, 0.3);
  // Fibres lie every way, but most of them up and down the picture, like brushed felt.
  for (let i = 0; i < 5200; i++) {
    const long = 5 + random() * 9, turn = (random() - 0.5) * 1.7, x = random() * n, y = random() * n, up = random() - 0.42;
    for (let t = 0; t < long; t++) { const px = Math.floor(x + Math.sin(turn) * t + n) % n, py = Math.floor(y + Math.cos(turn) * t + n) % n; high[0][py * n + px] += up * Math.sin((t / long) * Math.PI); }
  }
  const lit = (from: Float32Array, x: number, y: number, step: number): number => from[y * n + x] - from[((y - step + n) % n) * n + ((x + step) % n)];
  // Evened out, so that every channel lies round the middle and no more than a few points are cut off.
  const put = (channel: number, value: (x: number, y: number) => number): void => {
    let sum = 0, square = 0; const all = new Float32Array(n * n);
    for (let i = 0; i < all.length; i++) { const v = all[i] = value(i % n, Math.floor(i / n)); sum += v; square += v * v; }
    const mean = sum / all.length, wide = Math.sqrt(square / all.length - mean * mean);
    for (let i = 0; i < all.length; i++) data[i * 4 + channel] = Math.max(0, Math.min(255, 127.5 + ((all[i] - mean) / wide) * 42));
  };
  put(0, (x, y) => lit(high[0], x, y, 1) + high[0][y * n + x] * 0.5); put(1, (x, y) => lit(high[1], x, y, 3)); put(2, (x, y) => high[2][y * n + x]); put(3, () => 0);
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapNearestFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

export const landUniforms = {
  /** Red channel: 0 never seen, 0.5 seen before, 1 in sight. */
  uSight: { value: null as THREE.Texture | null },
  uMapWidth: { value: 512 },
  /** World z of the cut. Far south when nothing is cut. */
  uCut: { value: 1e6 },
  uTime: { value: 0 },
  uFelt: { value: feltTexture() },
};

export interface LandOptions {
  /** Colour for TEAM paint on meshes that are not instanced. */
  team?: number;
  /** Draw at full colour even out of sight. */
  alwaysClear?: boolean;
  /** Leave standing when the ground is cut. */
  uncut?: boolean;
  /** How much colour stays out of sight, 0 to 1. */
  keep?: number;
  grain?: number;
  /** Grass and earth: how much their fibres and lumps show. */
  ground?: number;
  transparent?: boolean;
  /** For figures made with Kit.limb and drawn by a Pool that gives them poses. */
  posed?: boolean;
  /** Cloth that waves in the wind: how far its loose end swings, in metres for each metre of cloth. */
  flutter?: number;
  /** Things on the cut go whole instead of being sliced. Their geometry has `whole`: how far south each one reaches, from the middle of the mesh. */
  whole?: boolean;
  /** Extra code after the colour is known. `vLand` is the world position. */
  colour?: string;
}

/** Swings limbs, and lets cloth wave. `at` is the point to move, `dir` the direction to turn with it. */
const move = (o: LandOptions, at: string | null, dir: string | null): string => `
  ${o.posed ? `{ float bend = limb.z * pose.x + limb.w * pose.y, bs = sin(bend), bc = cos(bend);
    ${at ? `vec2 p = ${at}.yz - limb.xy; ${at}.yz = limb.xy + vec2(p.x * bc - p.y * bs, p.x * bs + p.y * bc);` : ''}
    ${dir ? `${dir}.yz = vec2(${dir}.y * bc - ${dir}.z * bs, ${dir}.y * bs + ${dir}.z * bc);` : ''} }` : ''}
  ${o.flutter && at ? `{ float where = 0.0;
    #ifdef USE_INSTANCING
      where = instanceMatrix[3].x + instanceMatrix[3].z;
    #endif
    ${at}.z += sin(uTime * 5.0 - ${at}.x * 3.2 + where) * max(0.0, ${at}.x - 0.05) * ${o.flutter.toFixed(3)}; }` : ''}`;
const posing = (o: LandOptions): string => (o.posed ? '\nattribute vec4 limb;\nattribute vec2 pose;' : '') + (o.flutter ? '\nuniform float uTime;' : '');

/** Draws the shadows of things that move in the vertex shader, so a shadow walks with its man. */
export function shadowMaterial(o: LandOptions): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = s => {
    s.uniforms.uTime = landUniforms.uTime;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>${posing(o)}`).replace('#include <begin_vertex>', `#include <begin_vertex>${move(o, 'transformed', null)}`);
  };
  m.customProgramCacheKey = () => `shadow${o.posed}${o.flutter}`;
  return m;
}

/**
 * Straw, brick, stone, tile and boards, drawn on the faces that Kit marked with a surface number. Each is
 * lines across and along the slope of the face, which fade out before they get too thin to draw.
 */
const SURFACE_CODE = `
  if (vTeam < -0.5) {
    vec3 n = normalize(cross(dFdx(vLand), dFdy(vLand)));
    float flatness = abs(n.y);
    vec3 side = flatness > 0.97 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(-n.z, 0.0, n.x));
    vec2 at = vec2(dot(vLand, side), dot(vLand, cross(n, side)));
    float size = max(length(dFdx(vLand)), length(dFdy(vLand)));
    int kind = int(0.5 - vTeam);
    float tone = 0.0;
    if (kind == 1) { // Straw, combed down the slope.
      float strand = felt(at * vec2(9.0, 1.1)) - 0.5, tuft = felt(at * vec2(2.6, 1.9) + 7.0) - 0.5;
      tone = strand * 0.5 * (1.0 - smoothstep(0.10, 0.30, size)) + tuft * 0.34 * (1.0 - smoothstep(0.35, 0.9, size));
    } else if (kind == 2 || kind == 3) { // Courses of mud brick, or of cut stone.
      float high = kind == 2 ? 0.42 : 0.62, row = vLand.y / high, joint = abs(fract(row) - 0.5) * 2.0;
      float show = (1.0 - smoothstep(0.10, 0.34, size)) * (1.0 - smoothstep(0.6, 0.9, flatness));
      tone = -smoothstep(0.76, 1.0, joint) * (kind == 2 ? 0.15 : 0.17) * show + (speck(vec2(floor(row), 3.0)) - 0.5) * 0.06 * show;
      if (kind == 3) { float along = at.x / 1.3 + floor(row) * 0.5; tone -= smoothstep(0.90, 1.0, abs(fract(along) - 0.5) * 2.0) * 0.13 * show; tone += (speck(vec2(floor(along), floor(row))) - 0.5) * 0.09 * show; }
      tone += (felt(vLand.xz * 0.9 + vLand.y * 1.3) - 0.5) * 0.13;
    } else if (kind == 4) { // Rows of tile.
      float show = 1.0 - smoothstep(0.08, 0.26, size);
      tone = -smoothstep(0.70, 1.0, abs(fract(at.y / 0.55) - 0.5) * 2.0) * 0.14 * show + (speck(floor(vec2(at.x / 0.8, at.y / 0.55))) - 0.5) * 0.12 * show;
    } else if (kind == 5) { // Boards.
      float show = 1.0 - smoothstep(0.07, 0.24, size);
      tone = -smoothstep(0.80, 1.0, abs(fract(vLand.y / 0.36) - 0.5) * 2.0) * 0.22 * show + (felt(at * vec2(1.0, 7.0)) - 0.5) * 0.14 * show;
    } else if (kind == 6) { // Leaves and standing crops.
      vec3 rough = texture2D(uFelt, at * 0.115 + vStand * 0.37).rgb - 0.5;
      tone = rough.g * 0.95 + rough.r * 0.35 + rough.b * 0.25;
    } else if (kind == 7) glow = 1.0; // Firelight and lamps.
    else if (kind == 8) { // Brick, in thin courses.
      float row = vLand.y / 0.3, show = (1.0 - smoothstep(0.07, 0.24, size)) * (1.0 - smoothstep(0.6, 0.9, flatness)), along = at.x / 0.75 + floor(row) * 0.5;
      tone = -(smoothstep(0.72, 1.0, abs(fract(row) - 0.5) * 2.0) * 0.13 + smoothstep(0.86, 1.0, abs(fract(along) - 0.5) * 2.0) * 0.08) * show + (speck(vec2(floor(along), floor(row))) - 0.5) * 0.14 * show;
      tone += (felt(vLand.xz * 0.7 + vLand.y * 0.9) - 0.5) * 0.16;
    } else if (kind == 9 && flatness < 0.6) { // A wall of glass with a pale floor between every two rows of windows.
      float row = vLand.y / 1.5, edge = abs(fract(row) - 0.5) * 2.0, soft = clamp(size * 1.6, 0.03, 0.8), floors = smoothstep(0.56 - soft, 0.56 + soft, edge);
      float room = speck(vec2(floor(at.x / 1.1) + 7.0, floor(row))), show = 1.0 - smoothstep(0.12, 0.5, size);
      diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 + (room - 0.5) * 0.34 * show), vec3(0.80, 0.77, 0.69), floors);
    } else if (kind == 10) tone = (felt(vLand.xz * 0.8 + vLand.y * 0.7) - 0.5) * 0.13 + (felt(vLand.xz * 3.7 + vLand.y * 2.9) - 0.5) * 0.06; // Concrete and plaster, a little stained.
    diffuseColor.rgb *= 1.0 + tone;
  }`;

export function landMaterial(o: LandOptions = {}): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: o.transparent ?? false });
  const team = { value: new THREE.Color(o.team ?? 0xffffff) };
  m.userData.team = team;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, landUniforms, { uTeam: team });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float team;\nvarying float vTeam;\nvarying vec3 vLand;\nvarying vec3 vOwner;\nuniform vec3 uTeam;' + '\nvarying float vStand;' + (o.whole ? '\nattribute float whole;' : '') + posing(o))
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>${move(o, null, 'objectNormal')}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>${move(o, 'transformed', null)}`)
      // The owner's colour comes from the instance, but paints only TEAM parts.
      .replace('#include <color_vertex>', `
        vColor = vec4(color, 1.0);
        #ifdef USE_INSTANCING_COLOR
          vOwner = instanceColor.rgb;
        #else
          vOwner = uTeam;
        #endif
        vTeam = team;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 landAt = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          landAt = instanceMatrix * landAt;
        #endif
        vLand = (modelMatrix * landAt).xyz;
        // Where this counts as standing when the ground is cut: men and trees go whole, by their feet.
        #ifdef USE_INSTANCING
          vStand = (modelMatrix * instanceMatrix[3]).z;
        #else
          vStand = ${o.whole ? 'max(vLand.z, whole + modelMatrix[3].z)' : 'vLand.z'};
        #endif`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vTeam; varying vec3 vLand; varying vec3 vOwner; varying float vStand;
        uniform sampler2D uSight, uFelt; uniform float uMapWidth, uCut, uTime;
        float speck(vec2 p) { return fract(sin(dot(floor(p), vec2(127.1, 311.7))) * 43758.5453); }
        float felt(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(speck(i), speck(i + vec2(1, 0)), f.x), mix(speck(i + vec2(0, 1)), speck(i + 1.0), f.x), f.y); }`)
      .replace('#include <color_fragment>', `
        ${o.uncut ? '' : 'if (vStand > uCut) discard;'}
        diffuseColor.rgb *= mix(vColor.rgb, vOwner, clamp(vTeam, 0.0, 1.0));
        float glow = 0.0;
        ${SURFACE_CODE}
        ${o.ground ? `{
          vec3 near = texture2D(uFelt, vLand.xz * 0.068).rgb - 0.5, wide = texture2D(uFelt, vec2(vLand.x * 0.8 + vLand.z * 0.6, vLand.z * 0.8 - vLand.x * 0.6) * 0.0135).rgb - 0.5;
          diffuseColor.rgb *= 1.0 + (near.r * 0.62 + near.g * 0.42 + wide.g * 0.30 + wide.b * 0.24) * ${o.ground.toFixed(3)};
        }` : ''}
        ${o.grain ? `diffuseColor.rgb *= 1.0 + (felt(vLand.xz * 2.3 + vLand.y) * 0.55 + felt(vLand.xz * 0.5) * 0.45 - 0.5) * ${o.grain.toFixed(3)};` : ''}
        ${o.colour ?? ''}
        ${o.alwaysClear ? '' : `{
          float seen = texture2D(uSight, vLand.xz / uMapWidth).r;
          float grey = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
          float clear = smoothstep(0.55, 0.95, seen);
          // Out of sight the model stands in cool shade: grey, but light enough to read, with a hint of its own colour.
          vec3 faded = mix(vec3(grey), diffuseColor.rgb, 0.22) * vec3(0.80, 0.85, 1.02);
          vec3 dull = mix(faded * 0.74, faded * 0.94, smoothstep(0.05, 0.45, seen));
          glow *= clear;
          diffuseColor.rgb = mix(dull, diffuseColor.rgb, max(clear, ${(o.keep ?? 0).toFixed(2)}));
        }`}`)
      // The last step for every pixel: a little less colour and softer darks, like a photograph of a painted model.
      .replace('#include <opaque_fragment>', `
        outgoingLight = mix(outgoingLight, diffuseColor.rgb * 1.15, glow);
        { float light = dot(outgoingLight, vec3(0.3, 0.55, 0.15));
          outgoingLight = mix(vec3(light), outgoingLight, 0.95);
          outgoingLight = outgoingLight * 0.965 + vec3(0.0090, 0.0068, 0.0050); }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => JSON.stringify([o.alwaysClear, o.keep, o.uncut, o.grain, o.ground, o.colour, o.posed, o.flutter, o.whole]);
  return m;
}
