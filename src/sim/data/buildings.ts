import type { Age, BuildingKind, GiftKind, Goods } from '../types.ts';

export interface BuildingData {
  name: string;
  does: string;
  cost: Partial<Goods>;
  /** Seconds to build. */
  time: number;
  age: Age;
  health: number;
  /** No rules yet: nobody can build it. The area that gives it some takes this away. */
  soon?: boolean;
}

export const BUILDINGS: Record<BuildingKind, BuildingData> = {
  house: { name: 'House', does: 'Homes for 10 more people', cost: { timber: 40 }, time: 15, age: 0, health: 200 },
  granary: { name: 'Granary', does: 'Fields give a fifth more grain', cost: { timber: 50, clay: 10 }, time: 20, age: 0, health: 300 },
  barracks: { name: 'Barracks', does: 'Calls up spears and archers', cost: { timber: 70 }, time: 25, age: 0, health: 400 },
  kiln: { name: 'Kiln', does: 'Clay pits give a fifth more clay', cost: { timber: 40, clay: 20 }, time: 20, age: 0, health: 300 },
  market: { name: 'Market', does: 'Carts leaving here carry a quarter more', cost: { timber: 60, clay: 20 }, time: 20, age: 0, health: 250 },
  well: { name: 'Well', does: 'People arrive a quarter sooner', cost: { clay: 30 }, time: 15, age: 0, health: 250 },
  shrine: { name: 'Shrine', does: 'Companies raised here start with more nerve', cost: { timber: 30, clay: 30 }, time: 20, age: 0, health: 250 },
  stable: { name: 'Stable', does: 'Calls up riders', cost: { timber: 80, grain: 40 }, time: 25, age: 1, health: 350 },
  workshop: { name: 'Workshop', does: 'Calls up siege crews and miners', cost: { timber: 100, clay: 40 }, time: 30, age: 1, health: 350 },
  dock: { name: 'Dock', does: 'Builds war boats, and opens sea roads for trade ships', cost: { timber: 120 }, time: 30, age: 1, health: 350 },
  factory: { name: 'Factory', does: 'Everyone at work in this town makes a quarter more. One is enough', cost: { clay: 150, metal: 150 }, time: 40, age: 4, health: 500 },
  airfield: { name: 'Airfield', does: 'Home to two companies of aircraft', cost: { clay: 200, metal: 300 }, time: 40, age: 5, health: 500 },
};

export interface GiftData { name: string; gives: string; again: string }

/** `gives` is the first burial; `again` is what each further burial of the same kind adds. */
export const GIFTS: Record<GiftKind, GiftData> = {
  granary: { name: 'Granary', gives: 'First 20 people eat free', again: 'Another 15 people eat free' },
  barracks: { name: 'Barracks', gives: 'New soldiers start trained', again: 'New soldiers start one rank higher still' },
  kiln: { name: 'Kiln', gives: 'Walls mend themselves', again: 'Walls mend faster still' },
  market: { name: 'Market', gives: 'Passing traders pay a toll', again: 'Each one adds as much toll as the first' },
  well: { name: 'Well', gives: 'The town never starves, even in a siege', again: 'People arrive a quarter sooner' },
  shrine: { name: 'Shrine', gives: 'Nobody flees near this town', again: 'If one is broken, the other still works' },
};
