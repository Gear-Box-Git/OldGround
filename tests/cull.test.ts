import * as THREE from 'three';
import { expect, test } from 'vitest';
import { StillCuller } from '../src/render/cull.ts';
import { Pool } from '../src/render/pool.ts';

test('only what is off screen is left out, and it comes back', () => {
  const root = new THREE.Group(), pool = new Pool(root, new THREE.SphereGeometry(2, 6, 4), new THREE.MeshBasicMaterial(), 8), cull = new StillCuller(root), camera = new THREE.PerspectiveCamera(40, 1.6, 1, 2000);
  const plant = (n: number): void => { pool.begin(); for (let i = 0; i < n; i++) pool.add((i % 20) * 20, 0, Math.floor(i / 20) * 20, i, 1, i); pool.end(); };
  const look = (x: number, z: number, up: number): number => { camera.position.set(x, up, z + 1); camera.lookAt(x, 0, z); camera.updateMatrixWorld(); cull.update(camera); return pool.mesh.count; };
  const places = (): string[] => Array.from({ length: pool.mesh.count }, (_, i) => `${pool.mesh.instanceMatrix.array[i * 16 + 12]},${pool.mesh.instanceMatrix.array[i * 16 + 14]}`);
  plant(400);
  const near = look(200, 200, 90);
  expect(near).toBeGreaterThan(5); expect(near).toBeLessThan(100);
  expect(places()).toContain('200,200');
  // Everything really on screen is there.
  const seen = new THREE.Vector3();
  for (let i = 0; i < 400; i++) { seen.set((i % 20) * 20, 0, Math.floor(i / 20) * 20).project(camera); if (Math.abs(seen.x) < 1 && Math.abs(seen.y) < 1) expect(places()).toContain(`${(i % 20) * 20},${Math.floor(i / 20) * 20}`); }
  look(0, 0, 90); expect(places()).toContain('0,0'); expect(places()).not.toContain('200,200');
  expect(look(190, 190, 1500)).toBe(400);
  // Planted anew while only part of it was showing.
  look(0, 0, 90); plant(300);
  expect(look(190, 190, 1500)).toBe(300);
});
