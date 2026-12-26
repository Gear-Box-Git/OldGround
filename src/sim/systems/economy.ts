/** Who works where, what they make and what everyone eats. */
import { AGES } from '../data/ages.ts';
import { BALANCE } from '../data/balance.ts';
import { TICKS_PER_SECOND } from '../geometry.ts';
import { countBuildings, giftLevel } from '../town.ts';
import { GOODS, type Good, type Priority, type Town } from '../types.ts';
import { every, type System } from './system.ts';

const SHARES: Record<Priority, Record<Good, number>> = {
  food: { grain: 0.62, timber: 0.16, clay: 0.12, metal: 0.1 },
  building: { grain: 0.34, timber: 0.28, clay: 0.28, metal: 0.1 },
  war: { grain: 0.42, timber: 0.22, clay: 0.08, metal: 0.28 },
};

/** People find their own work: fill each good's share, then any place left. */
export function assignWorkers(town: Town): void {
  let left = Math.floor(town.people);
  for (const s of town.worksites) s.workers = 0;
  for (const good of GOODS) {
    let want = Math.min(left, Math.round(town.people * SHARES[town.priority][good]));
    for (const s of town.worksites) if (s.good === good && want > 0) {
      const n = Math.min(want, s.maxWorkers);
      s.workers = n; want -= n; left -= n;
    }
  }
  for (const s of town.worksites) if (left > 0) { const n = Math.min(left, s.maxWorkers - s.workers); s.workers += n; left -= n; }
}

export const economy: System = {
  name: 'economy',
  run(world) {
    const perTick = 1 / (60 * TICKS_PER_SECOND);
    for (const t of world.towns) {
      if (every(world, TICKS_PER_SECOND, t.id)) assignWorkers(t);
      const store = world.players[t.owner].goods;
      const eaters = Math.max(0, t.people - (giftLevel(t, 'granary') > 0 ? BALANCE.gifts.freeEaters + BALANCE.gifts.freeEatersAgain * (giftLevel(t, 'granary') - 1) : 0));
      const meal = eaters * BALANCE.eats * perTick;
      if (t.free) { t.hungry = false; continue; }
      t.hungry = store.grain < meal;
      store.grain = Math.max(0, store.grain - meal);
      if (t.captor !== null || world.tick < t.resistsUntil) continue;
      const into = t.capital ? store : t.waiting;
      for (const s of t.worksites) {
        if (!(s.good in BALANCE.workRate)) continue; // rare goods arrive in stage 2
        const good = s.good as Good;
        const bonus = (good === 'grain' && countBuildings(t, 'granary') > 0) || (good === 'clay' && countBuildings(t, 'kiln') > 0) ? 1.2 : 1;
        into[good] += s.workers * BALANCE.workRate[good] * AGES[t.age].work * bonus * perTick;
      }
    }
  },
};
