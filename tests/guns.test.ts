import { describe, expect, it } from 'vitest';
import { gunsAt } from '../src/render/guns.ts';
import { TOWN_RADIUS } from '../src/sim/geometry.ts';
import type { Company, World } from '../src/sim/index.ts';

const TOWN = 5;
const gun = (id: number, far: number, more: Partial<Company> = {}): Company => ({ id, owner: 0, kind: 'siege', gear: 4, state: 'ready', x: far, z: 0, order: { type: 'attack', targetId: TOWN }, ...more }) as Company;
const at = (...companies: Company[]): number[] => gunsAt({ towns: [{ id: TOWN, x: 0, z: 0 }], companies } as unknown as World, TOWN).map(c => c.id);

describe('guns that shell a town', () => {
  it('counts those in reach of the wall and leaves out those still on their way', () => {
    expect(at(gun(1, TOWN_RADIUS + 6), gun(2, TOWN_RADIUS + 200), gun(3, TOWN_RADIUS + 60), gun(4, TOWN_RADIUS + 110, { state: 'marching' }))).toEqual([1, 3]);
  });
  it('leaves out rams, guns in a fight, broken guns and guns sent elsewhere', () => {
    const near = TOWN_RADIUS + 6;
    expect(at(gun(1, near, { gear: 1 }), gun(2, near, { state: 'fighting' }), gun(3, near, { state: 'broken' }), gun(4, near, { order: { type: 'hold' } }), gun(5, near, { kind: 'archers' }), gun(6, near, { order: { type: 'attack', targetId: TOWN, mound: true } }))).toEqual([]);
  });
});
