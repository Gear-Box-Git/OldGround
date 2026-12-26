import { expect, test } from 'vitest';
import { hashWorld, type CommandBody } from '../src/sim/index.ts';
import { Table } from './net-table.ts';

test('eight players stay in step through delay, loss, broken connections and a return', async () => {
  const t = new Table({ delay: 60, jitter: 80, loss: 0.08 });
  const guests = await t.sit('Bo', 'Cy', 'Di', 'Ed', 'Flo', 'Gus', 'Hal');
  expect(t.host.room.seats.map(s => s.name)).toEqual(expect.arrayContaining(['Ada', 'Bo', 'Cy', 'Di', 'Ed', 'Flo', 'Gus', 'Hal']));
  await t.begin();
  let picked = 0;
  const orders = (i: number): void => {
    for (const p of guests) if (p.match && p.guest.phase === 'match' && (i + p.me) % 9 === 0) {
      const w = p.match.world, town = w.towns.find(o => o.owner === p.me)!, plot = town.plots.indexOf(null);
      const body: CommandBody = i % 2 ? { type: 'set-priority', townId: town.id, priority: (['food', 'building', 'war'] as const)[picked++ % 3] } : { type: 'build', townId: town.id, plot: Math.max(0, plot), kind: 'house' };
      p.match.turns.submit(p.me, body);
    }
  };
  await t.run(250, orders);
  guests[1].link!.close();        // the line breaks, and comes back by itself
  guests[4].guest.close();        // closes the game
  await t.run(250, orders);
  const flo = guests[4].me;
  expect(t.match!.world.players[flo].controller).toBe('computer');
  expect(t.host.room.seats[flo].away).toBe(true);
  guests[4].join(guests[4].token); // opens it again
  await t.run(450, orders);
  t.net.weather.loss = 0; t.host.pause(true);
  await t.run(80);
  expect(guests[1].starts).toBe(2);
  expect(guests[4].starts).toBe(2);
  expect(t.match!.world.players.map(p => p.controller)).toEqual(Array(8).fill('human'));
  expect(t.match!.world.tick).toBeGreaterThan(700);
  expect(t.host.drifts).toEqual([]);
  expect(picked).toBeGreaterThan(50);
  for (const p of guests) {
    expect(t.agree(p)).toBeGreaterThan(20);
    expect(p.match!.world.tick).toBe(t.match!.world.tick);
    expect(hashWorld(p.match!.world)).toBe(hashWorld(t.match!.world));
  }
}, 60_000);
