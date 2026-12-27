/** Dust and thin smoke: soft round patches that always face the camera. Refill every frame, like a Pool. */
import * as THREE from 'three';
import { landUniforms } from './materials.ts';

const c = new THREE.Color();

export class Haze {
  readonly mesh: THREE.Mesh;
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly spot: THREE.InstancedBufferAttribute;
  private readonly tint: THREE.InstancedBufferAttribute;
  private readonly seed: THREE.InstancedBufferAttribute;
  private count = 0;
  readonly most: number;

  constructor(most = 512, /** Drawn in front of the cut too. */ uncut = false) {
    this.most = most;
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.geo.setAttribute('spot', this.spot = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4));
    this.geo.setAttribute('tint', this.tint = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4));
    this.geo.setAttribute('seed', this.seed = new THREE.InstancedBufferAttribute(new Float32Array(most), 1));
    this.mesh = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uCut: landUniforms.uCut },
      vertexShader: `
        attribute vec4 spot; attribute vec4 tint; attribute float seed;
        varying vec2 vAt; varying vec4 vTint; varying float vSouth, vSeed;
        void main() {
          vAt = position.xy; vTint = tint; vSouth = spot.z; vSeed = seed;
          vec4 view = viewMatrix * vec4(spot.xyz, 1.0);
          view.xy += position.xy * spot.w;
          // Towards the eye a little, so a patch does not cut into the ground it rises from.
          view.xyz *= 1.0 - spot.w * 0.7 / max(1.0, length(view.xyz));
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: `
        uniform float uCut; varying vec2 vAt; varying vec4 vTint; varying float vSouth, vSeed;
        void main() {
          ${uncut ? '' : 'if (vSouth > uCut) discard;'}
          float r = length(vAt), a = atan(vAt.y, vAt.x);
          r *= 1.0 + 0.10 * sin(a * 3.0 + vSeed) + 0.06 * sin(a * 5.0 - vSeed * 2.0);
          float body = 1.0 - smoothstep(0.15, 0.95, r);
          gl_FragColor = vec4(vTint.rgb * (0.94 + 0.10 * vAt.y), vTint.a * body);
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 6;
  }

  begin(): void { this.count = 0; }
  add(x: number, y: number, z: number, size: number, colour: number, alpha: number, seed: number): void {
    if (this.count >= this.most) return;
    this.spot.setXYZW(this.count, x, y, z, size); c.setHex(colour);
    this.seed.setX(this.count, seed);
    this.tint.setXYZW(this.count++, c.r, c.g, c.b, alpha);
  }
  end(): void { this.geo.instanceCount = this.count; this.mesh.visible = this.count > 0; this.spot.needsUpdate = this.tint.needsUpdate = this.seed.needsUpdate = true; }
  dispose(): void { this.geo.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
