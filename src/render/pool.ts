/** Many copies of one model in a single draw call. Refill it every frame: begin, add, add, ..., end. */
import * as THREE from 'three';

const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), e = new THREE.Euler(), c = new THREE.Color();

export class Pool {
  mesh: THREE.InstancedMesh;
  private readonly root: THREE.Object3D;
  private count = 0;

  constructor(root: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, size = 64, shadows = true) {
    this.root = root;
    this.mesh = this.make(geometry, material, size);
    this.mesh.castShadow = shadows;
  }

  private make(geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], size: number): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geometry, material, size);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(size * 3).fill(1), 3);
    mesh.frustumCulled = false; mesh.count = 0; mesh.receiveShadow = true;
    this.root.add(mesh);
    return mesh;
  }

  begin(): void { this.count = 0; }

  add(x: number, y: number, z: number, ry = 0, scale = 1, colour = 0xffffff, rx = 0, rz = 0): void {
    if (this.count >= this.mesh.instanceMatrix.count) {
      const old = this.mesh, big = this.make(old.geometry, old.material, old.instanceMatrix.count * 2);
      (big.instanceMatrix.array as Float32Array).set(old.instanceMatrix.array); (big.instanceColor!.array as Float32Array).set(old.instanceColor!.array);
      big.castShadow = old.castShadow; this.root.remove(old); old.dispose(); this.mesh = big;
    }
    m.compose(p.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, 'YXZ')), s.set(scale, scale, scale));
    m.toArray(this.mesh.instanceMatrix.array as unknown as number[], this.count * 16);
    c.setHex(colour).toArray(this.mesh.instanceColor!.array as unknown as number[], this.count * 3);
    this.count++;
  }

  end(): void { this.mesh.count = this.count; this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor!.needsUpdate = true; }
}
