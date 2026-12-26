/** Leaves out trees and rocks that are not on screen. A forest is most of the triangles in the picture, and most of it is somewhere else. */
import * as THREE from 'three';

interface Kept { /** All copies, as the layer placed them. */ all: Float32Array; tint: Float32Array; count: number; /** The version we wrote, to notice when the layer places them anew. */ version: number }
/** Shadows reach this many metres past the thing that throws them. */
const SHADOW = 10;

export class StillCuller {
  private readonly root: THREE.Object3D;
  private readonly kept = new WeakMap<THREE.InstancedMesh, Kept>();
  private readonly frustum = new THREE.Frustum();
  private readonly now = new THREE.Matrix4();
  private readonly last = new THREE.Matrix4();

  /** `root` holds instanced meshes whose copies do not move, at one size in all directions. */
  constructor(root: THREE.Object3D) { this.root = root; }

  update(camera: THREE.Camera): void {
    this.now.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const moved = !this.now.equals(this.last);
    if (moved) { this.last.copy(this.now); this.frustum.setFromProjectionMatrix(this.now, camera.coordinateSystem); }
    for (const mesh of this.root.children) if (mesh instanceof THREE.InstancedMesh) {
      let k = this.kept.get(mesh);
      const fresh = !k || k.version !== mesh.instanceMatrix.version;
      if (fresh) { k = { all: (mesh.instanceMatrix.array as Float32Array).slice(0, mesh.count * 16), tint: (mesh.instanceColor!.array as Float32Array).slice(0, mesh.count * 3), count: mesh.count, version: 0 }; this.kept.set(mesh, k); }
      if (fresh || moved) this.fill(mesh, k!);
    }
  }

  private fill(mesh: THREE.InstancedMesh, k: Kept): void {
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
    const { center, radius } = mesh.geometry.boundingSphere!, reach = radius + center.length(), planes = this.frustum.planes, all = k.all;
    const out = mesh.instanceMatrix.array as Float32Array, tint = mesh.instanceColor!.array as Float32Array;
    let n = 0;
    next: for (let i = 0; i < k.count; i++) {
      const o = i * 16, x = all[o + 12], y = all[o + 13], z = all[o + 14], size = Math.hypot(all[o], all[o + 1], all[o + 2]), r = -(reach * size + SHADOW);
      for (const { normal: p, constant } of planes) if (p.x * x + p.y * y + p.z * z + constant < r) continue next;
      for (let j = 0; j < 16; j++) out[n * 16 + j] = all[o + j];
      for (let j = 0; j < 3; j++) tint[n * 3 + j] = k.tint[i * 3 + j];
      n++;
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = true;
    k.version = mesh.instanceMatrix.version;
  }
}
