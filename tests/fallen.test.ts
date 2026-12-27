import * as THREE from 'three';
import { expect, it } from 'vitest';
import { ArmyLayer } from '../src/render/layers/armies.ts';
import type { View } from '../src/render/view.ts';
import { addCompany } from '../src/sim/spawn.ts';
import { botMatch } from './helpers.ts';

it('a company lost in a tick that is still under way leaves its fallen when the tick is over', () => {
  const m = botMatch(1), { world } = m, armies = new ArmyLayer(), t = world.towns[0], c = addCompany(world, m.ctx, t, 'spears', false, 0);
  c.state = 'ready';
  for (const p of world.players) p.sight.fill(2);
  const camera = new THREE.PerspectiveCamera(), inside = armies as unknown as { shown: Map<number, unknown>; fallen: unknown[] };
  let shown = world.tick;
  const view = (): View => ({ world, tick: shown, me: 0, dt: 0.016, time: 1, blend: 1, selected: new Set(), hovered: null, marks: [], cutTown: null, burying: null, camera, focus: { x: t.x, z: t.z }, zoom: 100 });
  armies.update(view());
  expect(inside.shown.has(c.id)).toBe(true);
  // The next tick has begun, and the company is gone from the world before the picture is told.
  world.tick++; c.men = 0; world.companies = world.companies.filter(o => o !== c);
  armies.update(view());
  expect(inside.shown.has(c.id)).toBe(true);
  expect(inside.fallen.length).toBe(0);
  shown = world.tick;
  armies.events([{ type: 'destroyed', companyId: c.id, owner: 0, by: 1, x: c.x, z: c.z } as never], view());
  armies.update(view());
  expect(inside.fallen.length).toBeGreaterThan(5);
  expect(inside.shown.has(c.id)).toBe(false);
});
