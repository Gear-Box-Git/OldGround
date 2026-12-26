/**
 * One look for everything in the world. Each material made here knows about the
 * owner's colour, about land out of sight (drained of colour) and about the cut
 * (everything south of it is sliced away).
 */
import * as THREE from 'three';

export const landUniforms = {
  /** Red channel: 0 never seen, 0.5 seen before, 1 in sight. */
  uSight: { value: null as THREE.Texture | null },
  uMapWidth: { value: 512 },
  /** World z of the cut. Far south when nothing is cut. */
  uCut: { value: 1e6 },
  uTime: { value: 0 },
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
  transparent?: boolean;
  /** Extra code after the colour is known. `vLand` is the world position. */
  colour?: string;
}

export function landMaterial(o: LandOptions = {}): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: o.transparent ?? false });
  const team = { value: new THREE.Color(o.team ?? 0xffffff) };
  m.userData.team = team;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, landUniforms, { uTeam: team });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float team;\nvarying float vTeam;\nvarying vec3 vLand;\nvarying vec3 vOwner;\nuniform vec3 uTeam;')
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
        vLand = (modelMatrix * landAt).xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vTeam; varying vec3 vLand; varying vec3 vOwner;
        uniform sampler2D uSight; uniform float uMapWidth, uCut, uTime;
        float speck(vec2 p) { return fract(sin(dot(floor(p), vec2(127.1, 311.7))) * 43758.5453); }
        float felt(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(speck(i), speck(i + vec2(1, 0)), f.x), mix(speck(i + vec2(0, 1)), speck(i + 1.0), f.x), f.y); }`)
      .replace('#include <color_fragment>', `
        ${o.uncut ? '' : 'if (vLand.z > uCut) discard;'}
        diffuseColor.rgb *= mix(vColor.rgb, vOwner, vTeam);
        ${o.grain ? `diffuseColor.rgb *= 1.0 + (felt(vLand.xz * 2.3 + vLand.y) * 0.55 + felt(vLand.xz * 0.5) * 0.45 - 0.5) * ${o.grain.toFixed(3)};` : ''}
        ${o.colour ?? ''}
        ${o.alwaysClear ? '' : `{
          float seen = texture2D(uSight, vLand.xz / uMapWidth).r;
          float grey = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
          float clear = smoothstep(0.55, 0.95, seen);
          vec3 dull = mix(vec3(grey) * vec3(0.42, 0.44, 0.52), vec3(pow(grey, 0.9)) * vec3(0.80, 0.84, 0.95), smoothstep(0.05, 0.45, seen));
          diffuseColor.rgb = mix(dull, diffuseColor.rgb, max(clear, ${(o.keep ?? 0).toFixed(2)}));
        }`}`);
  };
  m.customProgramCacheKey = () => JSON.stringify([o.alwaysClear, o.keep, o.uncut, o.grain, o.colour]);
  return m;
}
