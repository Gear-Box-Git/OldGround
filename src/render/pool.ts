/**
 * Many copies of one model in a single draw call. Refill it every frame: begin, add, add, ..., end.
 *
 * A model may carry a cheaper copy of itself for a distance in `geometry.userData.far`. A pool that is
 * filled every frame picks one for all with `lod`. A pool that is filled once, like a forest, calls
 * `show` every frame instead: it draws only what is on screen, and picks for each copy by its distance.
 */
import * as THREE from 'three';
import type { LandOptions } from './materials.ts';
import { shadowMaterial } from './materials.ts';

const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), e = new THREE.Euler(), c = new THREE.Color();
const frustum = new THREE.Frustum(), ball = new THREE.Sphere();
/** Metres around the middle of a copy that may be on screen, its shadow included. */
const REACH = 11;

/** What the camera sees, for layers that place many small things. Look once a frame, then ask. */
export class Eye {
  private readonly frustum = new THREE.Frustum();
  look(camera: THREE.PerspectiveCamera): void { this.frustum.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem); }
  /** Whether anything within `reach` metres is on screen. Leave room for shadows. */
  sees(x: number, y: number, z: number, reach: number): boolean { ball.center.set(x, y, z); ball.radius = reach; return this.frustum.intersectsSphere(ball); }
}

export class Pool {
  mesh: THREE.InstancedMesh;
  private readonly root: THREE.Object3D;
  private readonly near: THREE.BufferGeometry;
  private readonly distant: THREE.BufferGeometry | null;
  private readonly moves: LandOptions | null;
  private count = 0;
  /** Everything ever added, for pools that use `show`, and the mesh for its far copies. */
  private all: { matrix: Float32Array; colour: Float32Array; count: number } | null = null;
  private farMesh: THREE.InstancedMesh | null = null;
  private readonly seenFrom = new THREE.Matrix4();
  private stale = true;

  /** `moves` is for figures with poses and for cloth: the same options their material was made with. */
  constructor(root: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, size = 64, shadows = true, moves: LandOptions | null = null) {
    this.root = root; this.near = geometry; this.moves = moves;
    this.distant = (geometry.userData.far as THREE.BufferGeometry | undefined) ?? null;
    this.mesh = this.make(geometry, material, size, shadows);
  }

  private make(geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], size: number, shadows: boolean): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geometry, material, size);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(size * 3).fill(1), 3);
    mesh.frustumCulled = false; mesh.count = 0; mesh.receiveShadow = true; mesh.castShadow = shadows;
    if (this.moves) mesh.customDepthMaterial = shadowMaterial(this.moves);
    if (this.moves?.posed) { const pose = new THREE.InstancedBufferAttribute(new Float32Array(size * 2), 2); this.near.setAttribute('pose', pose); this.distant?.setAttribute('pose', pose); }
    this.root.add(mesh);
    return mesh;
  }

  /** The same mesh with room for `size`, keeping what is in it. */
  private grow(old: THREE.InstancedMesh, size: number): THREE.InstancedMesh {
    const pose = this.moves?.posed ? (this.near.attributes.pose.array as Float32Array) : null;
    if (pose) { this.near.dispose(); this.distant?.dispose(); }
    const big = this.make(old.geometry, old.material, size, old.castShadow);
    (big.instanceMatrix.array as Float32Array).set(old.instanceMatrix.array); (big.instanceColor!.array as Float32Array).set(old.instanceColor!.array);
    if (pose) (this.near.attributes.pose.array as Float32Array).set(pose);
    big.renderOrder = old.renderOrder; this.root.remove(old); old.dispose();
    return big;
  }

  begin(): void { this.count = 0; }

  add(x: number, y: number, z: number, ry = 0, scale = 1, colour = 0xffffff, rx = 0, rz = 0): this {
    if (this.count >= this.mesh.instanceMatrix.count) this.mesh = this.grow(this.mesh, this.mesh.instanceMatrix.count * 2);
    m.compose(p.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, 'YXZ')), s.set(scale, scale, scale));
    m.toArray(this.mesh.instanceMatrix.array as unknown as number[], this.count * 16);
    c.setHex(colour).toArray(this.mesh.instanceColor!.array as unknown as number[], this.count * 3);
    if (this.moves?.posed) (this.near.attributes.pose.array as Float32Array).fill(0, this.count * 2, this.count * 2 + 2);
    this.count++;
    return this;
  }

  /** Bends the copy just added: `walk` swings its legs, `act` its arms and what they hold. */
  pose(walk: number, act: number): void {
    const a = this.near.attributes.pose.array as Float32Array, i = (this.count - 1) * 2;
    a[i] = walk; a[i + 1] = act;
  }

  end(): void {
    this.all = null; this.stale = true;
    if (this.farMesh) this.farMesh.count = 0;
    this.send(this.mesh, this.count);
    if (this.moves?.posed) this.near.attributes.pose.needsUpdate = true;
  }

  private send(mesh: THREE.InstancedMesh, count: number): void { mesh.count = count; mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor!.needsUpdate = true; }

  /** Uses the cheaper model for every copy. */
  lod(far: boolean): void { if (this.distant) this.mesh.geometry = far ? this.distant : this.near; }

  /** Draws only the copies on screen, and cheaper ones beyond `far` metres from the camera. */
  show(camera: THREE.PerspectiveCamera, far = 210): void {
    m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (!this.stale && m.equals(this.seenFrom)) return;
    this.stale = false; this.seenFrom.copy(m); frustum.setFromProjectionMatrix(m, camera.coordinateSystem);
    this.all ??= { matrix: (this.mesh.instanceMatrix.array as Float32Array).slice(0, this.count * 16), colour: (this.mesh.instanceColor!.array as Float32Array).slice(0, this.count * 3), count: this.count };
    const { matrix, colour, count } = this.all, room = this.mesh.instanceMatrix.count;
    if (this.distant && (!this.farMesh || this.farMesh.instanceMatrix.count < room)) {
      if (this.farMesh) { this.root.remove(this.farMesh); this.farMesh.dispose(); }
      this.farMesh = this.make(this.distant, this.mesh.material, room, this.mesh.castShadow);
    }
    const eye = camera.position, sets = [this.mesh, this.farMesh ?? this.mesh], used = [0, 0];
    for (let i = 0; i < count; i++) {
      const o = i * 16, x = matrix[o + 12], y = matrix[o + 13], z = matrix[o + 14];
      ball.center.set(x, y, z); ball.radius = REACH;
      if (!frustum.intersectsSphere(ball)) continue;
      const k = this.farMesh && (x - eye.x) ** 2 + (y - eye.y) ** 2 + (z - eye.z) ** 2 > far * far ? 1 : 0, n = used[k]++;
      const to = sets[k].instanceMatrix.array as Float32Array, tint = sets[k].instanceColor!.array as Float32Array;
      for (let j = 0; j < 16; j++) to[n * 16 + j] = matrix[o + j];
      for (let j = 0; j < 3; j++) tint[n * 3 + j] = colour[i * 3 + j];
    }
    this.send(this.mesh, used[0]);
    if (this.farMesh) this.send(this.farMesh, used[1]);
  }
}
