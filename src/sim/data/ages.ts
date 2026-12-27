import type { Goods } from '../types.ts';

export interface AgeData {
  name: string;
  hall: string;
  change: string;
  /** What the capital pays to turn into this age. */
  cost: Partial<Goods>;
  /** People at home the town needs to turn into this age. */
  people: number;
  /** Homes a town has before any house. */
  homes: number;
  /** Health of each wall section. 0 means no walls. */
  wall: number;
  /** Multiplies what each worker produces. */
  work: number;
  /** Multiplies how fast new people arrive. A later town has far more homes to fill, and loses far more people in a war. */
  growth: number;
}

export const AGES: readonly AgeData[] = [
  { name: 'Reed Age', hall: 'Longhouse', change: 'Explore, gather and pick your site. Towns have no walls yet.', cost: {}, people: 0, homes: 20, wall: 0, work: 1, growth: 1 },
  { name: 'Bronze Age', hall: 'Temple', change: 'Walls, trained soldiers and your first buried layer.', cost: { clay: 200 }, people: 20, homes: 30, wall: 300, work: 1.15, growth: 1 },
  { name: 'Road Age', hall: 'Road Hall', change: 'Roads speed up armies and carts. Miners can dig.', cost: { clay: 350, timber: 250, metal: 120 }, people: 30, homes: 40, wall: 550, work: 1.3, growth: 1 },
  { name: 'Bell Age', hall: 'Bell Tower', change: 'Tall walls, the first guns, and a bell that calls every worker to safety.', cost: { grain: 400, clay: 600, timber: 600, metal: 450 }, people: 44, homes: 50, wall: 1500, work: 1.5, growth: 1.3 },
  { name: 'Engine Age', hall: 'Works Hall', change: 'Factories, railways and guns that can crack a mound.', cost: { grain: 1400, clay: 1200, timber: 1600, metal: 1100 }, people: 54, homes: 60, wall: 2400, work: 1.9, growth: 1.6 },
  { name: 'Flight Age', hall: 'Stepped Tower', change: 'Aircraft see over every hill, so hiding gets harder.', cost: { grain: 3000, clay: 2200, timber: 3400, metal: 2200 }, people: 64, homes: 70, wall: 2800, work: 2.3, growth: 2 },
  { name: 'Signal Age', hall: 'Broadcast Tower', change: 'Tanks, fast ships and radar. Every border is live.', cost: { grain: 5000, clay: 3200, timber: 5200, metal: 3600 }, people: 74, homes: 80, wall: 3200, work: 2.8, growth: 2.5 },
];
