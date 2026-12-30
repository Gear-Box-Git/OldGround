/**
 * The rules of the Chronicle: how it begins, what each match is, and what is left of it.
 *
 * Between two matches everything follows from the Chronicle and the march that was
 * chosen, by lot where it has to be. The seed of a match names the march, so `after`
 * can tell what a finished world was about.
 */
import { dist } from '../sim/core/dmath.ts';
import { hash2, makeRng, rand, randInt, type RngState } from '../sim/core/rng.ts';
import { AGES } from '../sim/data/ages.ts';
import { PEOPLES } from '../sim/data/peoples.ts';
import { unitAt } from '../sim/data/units.ts';
import type { Age, MatchConfig, PeopleKind, Setup, TownSetup, UnitKind, World } from '../sim/types.ts';
import { heightAt, TOWN_SPACING } from '../sim/geometry.ts';
import { homesOf, learn, raise, settle, sort, wholeGifts } from './growth.ts';
import { homeOf, landOf, placeOf, siteFor } from './land.ts';
import { deal, kindOf, partsOf, seatOf, stands, townsOf, weight } from './marches.ts';
import { remains } from './remains.ts';
import { RULES, STAGES, type Stage } from './stages.ts';
import { CHRONICLE_VERSION, MATCHES, type Chronicle, type ChronicleRules, type ChronicleTown, type March, type NationId, type Veteran } from './types.ts';
import { inside, listed, number } from './words.ts';
import { GIFTS } from '../sim/data/buildings.ts';

const SEATS = 8;
const PEOPLE: readonly PeopleKind[] = ['oru', 'keth', 'tamsi', 'veyle'];
/** Lots of one moment of the story: the same whenever they are drawn. */
const lots = (c: Chronicle, what: number): RngState => makeRng(Math.floor(hash2(c.land.seed, c.chapters.length, what) * 4294967296));
const stageOf = (c: Chronicle): Stage => STAGES[Math.min(c.chapters.length, MATCHES - 1)];

// ---------------------------------------------------------------- the beginning

function begin({ people, difficulty, seed }: { people: PeopleKind; difficulty: Chronicle['difficulty']; seed: number }, id: string, now: number): Chronicle {
  const rng = makeRng(seed ^ 0x3c4ba7), peoples: PeopleKind[] = [people];
  // The four peoples come in turn, in an order drawn by lot, so that neighbours are never alike.
  const rest = PEOPLE.filter(p => p !== people), order: PeopleKind[] = [];
  while (rest.length) order.push(rest.splice(randInt(rng, rest.length), 1)[0]);
  while (peoples.length < SEATS) peoples.push([...order, people][(peoples.length - 1) % 4]);
  const places = Array<PeopleKind>(SEATS);
  peoples.forEach((p, n) => { places[placeOf(n)] = p; });
  const c: Chronicle = {
    version: CHRONICLE_VERSION, id, begun: now, played: now, difficulty,
    land: { seed, map: (['two-rivers', 'broken-ridge', 'seven-ruins'] as const)[randInt(rng, 3)], places },
    // A nation is called after its first town. The second of a people takes the last name on the list, which its towns come to last.
    nations: peoples.map((p, n) => ({ name: n === 0 ? 'You' : PEOPLES[p].towns.at(peoples.indexOf(p) === n ? 0 : -1)!, people: p, stance: n === 0 ? 'you' : 'neutral', ideas: [] })),
    towns: [], roads: [], ruins: [], veterans: [], chapters: [], marches: [], nextId: 1,
  };
  for (const r of landOf(c.land).ruins) c.ruins.push({ id: c.nextId++, name: r.name, x: r.x, z: r.z, baseHeight: r.baseHeight, layers: structuredClone(r.layers), was: null, fell: null });
  found(c, 0, homeOf(c.land, 0));
  // One neighbour is there from the start and wants no war. It may become a friend.
  found(c, 3, homeOf(c.land, 3));
  c.marches = deal(c, lots(c, 1));
  return c;
}

/** Gives a nation its first town, of the age in which the next match opens. */
function found(c: Chronicle, n: NationId, at: { x: number; z: number }): ChronicleTown {
  const nation = c.nations[n], first = n === 0 ? PEOPLES[nation.people].towns[0] : nation.name, stage = stageOf(c);
  const town: ChronicleTown = { id: c.nextId++, nation: n, capital: true, since: c.chapters.length + 1, name: freshName(c, [first]), x: at.x, z: at.z, age: 0, layers: [], people: 15 };
  delete nation.gone;
  c.towns.push(town);
  if (stage.opens > 0) { raise(town, stage.opens, lots(c, 20 + n), RULES.care); settle(town, nation.people); }
  return town;
}
/** One if an ally would march with the player, whose capital counts like a town of their own. */
const withAlly = (c: Chronicle): number => Number(c.nations.some((n, i) => n.stance === 'ally' && stands(c, i)));
/** Strangers: a first town where the march points, and from the middle of the story on some more round it. */
function land(c: Chronicle, n: NationId, at: { x: number; z: number }): void {
  const seat = found(c, n, at), stage = stageOf(c), mine = townsOf(c, 0).filter(t => !t.free).length + withAlly(c);
  for (let i = 1; i < Math.max(stage.landed, Math.min(stage.towns + withAlly(c), mine)); i++) another(c, seat, stage, lots(c, 40 + n * 8 + i));
}
/** One more town for a nation, as near to its capital as there is room, or none. */
function another(c: Chronicle, seat: ChronicleTown, stage: Stage, rng: RngState, since = c.chapters.length + 1): ChronicleTown | null {
  const { map } = landOf(c.land), s = siteFor(map, seat, 150, [...c.towns, ...c.ruins], null), people = c.nations[seat.nation].people;
  if (!s) return null;
  const t: ChronicleTown = { id: c.nextId++, nation: seat.nation, capital: false, since, name: freshName(c, PEOPLES[people].towns), x: s.x, z: s.z, age: 0, layers: [], people: 20 };
  c.towns.push(t);
  if (stage.opens > 1) raise(t, (stage.opens - 1) as Age, rng);
  settle(t, people);
  return t;
}
function freshName(c: Chronicle, names: readonly string[]): string {
  const taken = new Set([...c.towns, ...c.ruins].map(o => o.name));
  for (const of of ['', 'New ', 'Upper ', 'Lower ', 'Far ', 'Little ']) for (const n of names) if (!taken.has(of + n)) return of + n;
  return `${names[0]} ${c.nextId}`;
}

// ---------------------------------------------------------------- one match

/** The story at the moment when a match begins: strangers have landed, and everyone has chosen a side. The strongest rival comes first. */
function marched(c: Chronicle, march: March): { c: Chronicle; allies: NationId[]; rivals: NationId[] } {
  const now = structuredClone(c), kind = kindOf(march);
  for (const n of march.against) {
    if (!stands(now, n)) land(now, n, march);
    now.nations[n].stance = 'rival';
  }
  const front = { x: march.x, z: march.z }, far = (n: NationId): number => { const s = seatOf(now, n)!; return dist(s.x, s.z, front.x, front.z); };
  const friends = now.nations.map((_, n) => n).filter(n => now.nations[n].stance === 'ally' && stands(now, n)).sort((a, b) => far(a) - far(b));
  // One friend at most. With two the war would be fought without you.
  const allies = kind === 'aid' ? [partsOf(march)[1]] : friends.slice(0, 1);
  return { c: now, allies, rivals: [...march.against].sort((a, b) => weight(now, b) - weight(now, a) || a - b) };
}

/** The towns of a nation that take orders in this match, the capital first. The others stand there and look after themselves. */
function active(c: Chronicle, n: NationId, march: March, most: number): ChronicleTown[] {
  const own = townsOf(c, n).filter(t => !t.free), seat = own.find(t => t.capital)!, aim = kindOf(march) === 'retake' ? partsOf(march)[1] : -1;
  // The player leads the towns that most work went into, so that it can be foreseen which. Rivals lead those near the front.
  const far = (t: ChronicleTown): number => (t.id === aim ? -1e9 : n === 0 ? -(wholeGifts(t.layers) * 1000 + t.age * 100) + dist(t.x, t.z, seat.x, seat.z) * 0.01 : dist(t.x, t.z, seat.x, seat.z) + dist(t.x, t.z, march.x, march.z) * 0.5);
  return [seat, ...own.filter(t => t !== seat).sort((a, b) => far(a) - far(b)).slice(0, most - 1)];
}

/** How many towns take orders. On the side with more nations only one leads all it can, and the others come with their capital alone. */
function limit(stage: Stage, n: NationId, allies: readonly NationId[], rivals: readonly NationId[]): number {
  const more = allies.includes(n) ? rivals.length <= allies.length : rivals.indexOf(n) > allies.length;
  // Alone against you and an ally, a rival leads one town more.
  return more ? 1 : stage.towns + Number(rivals.includes(n) && rivals.length <= allies.length);
}

const asSetup = ({ id: _i, nation: _n, capital: _c, since: _s, taken: _t, ...t }: ChronicleTown, free: boolean): TownSetup => { const { free: _f, ...rest } = structuredClone(t); return free ? { ...rest, free: true } : rest; };

/** What new companies are made of, in this order. */
const RANKS: readonly UnitKind[] = ['spears', 'archers', 'spears', 'riders', 'archers', 'siege', 'spears', 'riders'];
const ORDINALS = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth', 'Eleventh', 'Twelfth'];
/** Companies that were called up before the match. The names go on where those of the veterans end. */
function fresh(town: ChronicleTown, count: number, rank: number, had: readonly { kind: UnitKind; name: string }[]): NonNullable<Setup['companies']> {
  const out: NonNullable<Setup['companies']> = [], names = new Set(had.map(h => h.name));
  for (let i = 0; out.length < count; i++) {
    const kind = RANKS[(had.length + i) % RANKS.length], form = unitAt(kind, town.age);
    if (town.age < form.age) continue;
    const name = ORDINALS.map(o => `${o} ${town.name} ${form.name}`).find(n => !names.has(n)) ?? `${town.name} ${form.name}`;
    names.add(name);
    out.push({ kind, name, rank, record: { fights: 0, felled: 0, since: town.age }, gear: town.age, home: 0 });
  }
  return out;
}

const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));

/** How many people a company takes from its town. */
const menOf = (k: { kind: UnitKind; gear?: Age }): number => unitAt(k.kind, k.gear ?? 0).men;

/** Wars lost since the last one that was won. */
const lostInARow = (c: Chronicle): number => c.chapters.length - 1 - c.chapters.findLastIndex(ch => ch.won);

function matchFor(chronicle: Chronicle, marchId: string): MatchConfig {
  const choice = chronicle.marches.findIndex(m => m.id === marchId), march = chronicle.marches[choice];
  if (!march) throw new Error('That march is not on offer');
  const { c, allies, rivals } = marched(chronicle, march), stage = stageOf(chronicle), ours = [0, ...allies];
  const worth = (side: readonly NationId[]): number => side.reduce((s, n) => s + weight(c, n, limit(stage, n, allies, rivals)), 0);
  // Above 1 when we are the stronger side. Whoever is weaker has more companies and fuller stores.
  // Towns count for more than their number, because each of them feeds and builds for the whole war.
  const odds = worth(ours) / worth(rivals), lead = clamp(odds * odds, 1 / RULES.help, RULES.help);
  const gentle = RULES.gentle[c.difficulty], ease = gentle === undefined ? 1 : gentle * RULES.mercy ** Math.min(RULES.pities, lostInARow(c));
  const mine = c.veterans.slice(0, stage.companies), most = stage.companies, rank = mine.length ? mine.reduce((s, v) => s + v.rank, 0) / mine.length : 0;
  const armies = new Map<NationId, number>([[0, Math.max(mine.length, Math.round(most * clamp(1 / lead, 0.5, 1)))]]);
  for (const n of allies) armies.set(n, Math.round(most * 0.75));
  const total = [...armies.values()].reduce((a, b) => a + b, 0);
  for (const n of rivals) armies.set(n, Math.max(stage.companies ? 1 : 0, Math.round((total * lead * ease) / rivals.length)));
  const purse = (n: NationId): number => (ours.includes(n) ? Math.max(1, 1 / lead) : Math.max(1, lead)) * (ours.includes(n) ? 1 : clamp(ours.length / rivals.length, 1, 2) * ease);

  const setup = (n: NationId): Setup => {
    const inWar = armies.has(n), all = townsOf(c, n), led = active(c, n, march, inWar ? limit(stage, n, allies, rivals) : 99), rest = all.filter(t => !led.includes(t)), order = [...led, ...rest], at = (id: number): number => order.findIndex(t => t.id === id);
    const s: Setup = {
      ideas: [...c.nations[n].ideas],
      capital: asSetup(led[0], false), towns: [...led.slice(1).map(t => asSetup(t, false)), ...rest.map(t => asSetup(t, true))],
      roads: roadsOf(c, led).map(r => ({ ...r, a: at(r.a), b: at(r.b) })),
    };
    if (!inWar) return s;
    s.goods = { ...stage.goods };
    for (const g of ['grain', 'timber', 'clay', 'metal'] as const) s.goods[g] = Math.round(stage.goods[g] * purse(n));
    // At the ruin that everyone wants, whoever marches there has what it takes to settle.
    if (n === 0 && kindOf(march) === 'ruin') { s.goods.grain! += 80; s.goods.timber! += 90; }
    const old = n === 0 ? mine.map(({ since: _, ...v }) => ({ ...v, home: Math.max(0, Math.min(led.length - 1, at(v.home ?? -1))) })) : [];
    s.companies = [...old, ...fresh(led[0], armies.get(n)! - old.length, n === 0 ? 0 : clamp(Math.round(rank), 0, 2), old)];
    // Soldiers have a home too. If all of them lived in the capital it would begin overfull, and could not grow or call anybody up. So whoever is new lives where there is most room.
    const room = led.map((t, i) => homesOf(t) - t.people! - old.reduce((n, k) => n + (k.home === i ? menOf(k) : 0), 0));
    for (const k of s.companies.slice(old.length)) { k.home = room.indexOf(Math.max(...room)); room[k.home] -= menOf(k); }
    [s.capital!, ...s.towns!.slice(0, led.length - 1)].forEach((t, i) => { if (room[i] < 0) t.people = Math.max(Math.round(homesOf(led[i]) * RULES.stay), t.people! + room[i]); });
    return s;
  };

  return {
    seed: Math.floor(hash2(c.land.seed, c.chapters.length, 7) * 2 ** 27) * 8 + choice,
    map: c.land.map, maxAge: stage.ends, scouts: true, peoples: true, mapped: true,
    land: { seed: c.land.seed, places: [...c.land.places] },
    players: c.nations.map(({ name, people }, n) => {
      const team = ours.includes(n) ? 0 : rivals.includes(n) ? 1 : n + 2, who = { name, people, team, controller: n === 0 ? 'human' as const : 'computer' as const, difficulty: c.difficulty };
      return !stands(c, n) ? { ...who, role: 'away' } : armies.has(n) ? { ...who, setup: setup(n) } : { ...who, role: 'aside', setup: setup(n) };
    }),
    ruins: c.ruins.map(({ name, x, z, baseHeight, layers, was }) => ({ name, x, z, baseHeight, layers: structuredClone(layers), was })),
    chronicle: { id: c.id, match: c.chapters.length + 1 },
  };
}

/** The roads between these towns, and one to the capital from each that has none. */
function roadsOf(c: Chronicle, towns: readonly ChronicleTown[]): Chronicle['roads'] {
  const has = (id: number): boolean => towns.some(t => t.id === id), out = c.roads.filter(r => has(r.a) && has(r.b) && r.b === towns[0].id).map(r => ({ ...r }));
  for (const t of towns.slice(1)) if (!out.some(r => r.a === t.id)) out.push({ a: t.id, b: towns[0].id, way: 'road', lanes: 1 });
  return out;
}

// ---------------------------------------------------------------- what is left

function after(chronicle: Chronicle, world: World, now: number): Chronicle {
  const no = chronicle.chapters.length + 1, of = world.config.chronicle, march = chronicle.marches[world.config.seed % 8];
  // Told already, or somebody else's story.
  if (!of || of.id !== chronicle.id || of.match !== no || !march) return chronicle;
  const { c, allies, rivals } = marched(chronicle, march), won = world.outcome?.team === world.players[0].team, how = world.outcome?.how ?? 'conquest';
  const seatId = seatOf(c, 0)!.id, lines: { text: string; weight: number }[] = [], tell = (weight: number, text: string): void => { lines.push({ text, weight }); };
  const name = (n: NationId): string => (n === 0 ? 'you' : c.nations[n].name), left = remains(world);
  const founded: string[] = [], fallen = new Map<NationId, string[]>(), taken = new Map<string, string[]>();
  const oldTown = new Map(c.towns.map(t => [t.name, t])), oldRuin = new Map(c.ruins.map(r => [r.name, r])), stage = stageOf(chronicle), next = STAGES[no];

  // Towns.
  const led = new Set([0, ...allies, ...rivals].flatMap(n => active(c, n, march, limit(stage, n, allies, rivals)).map(t => t.id)));
  const towns = left.towns.map(({ owner, capital, free, was: from, ...t }): ChronicleTown => {
    const was = oldTown.get(t.name), ruin = was ? undefined : oldRuin.get(t.name), id = was?.id ?? ruin?.id ?? c.nextId++;
    const moved = was && was.nation !== owner, out: ChronicleTown = { ...t, id, nation: owner, capital, since: was?.since ?? no };
    // One that was founded and taken in the same match was somebody else's work.
    const won = !was && !ruin && from !== undefined && from !== owner;
    if (moved) out.taken = { from: was.nation, match: no }; else if (won) out.taken = { from, match: no }; else if (was?.taken) out.taken = was.taken;
    // A town that only stood by because its nation had too many is no less theirs.
    if (free && (!was || moved || was.free || led.has(was.id))) out.free = true;
    if (won && !free) taken.set(`${owner} ${from}`, [...taken.get(`${owner} ${from}`) ?? [], t.name]);
    if (owner === 0 && !was && !ruin && !won) founded.push(t.name);
    if (owner === 0 && ruin) tell(6, `You settled the ruin of ${t.name}${wholeGifts(ruin.layers) ? `, and ${inside(ruin.layers)} ${wholeGifts(ruin.layers) === 1 ? 'is' : 'are'} yours` : ''}.`);
    // The seat of the player comes back, and has a line of its own.
    if (moved && !free && was.id !== seatId) {
      const key = `${owner} ${was.nation}`, list = taken.get(key) ?? [];
      taken.set(key, was.capital ? [t.name, ...list] : [...list, t.name]);
    }
    return out;
  });
  const ruins = left.ruins.map(r => {
    const was = oldRuin.get(r.name), town = was ? undefined : oldTown.get(r.name);
    if (town && town.id !== seatId) fallen.set(town.nation, [...fallen.get(town.nation) ?? [], r.name]);
    return { ...r, id: was?.id ?? town?.id ?? c.nextId++, was: was ? was.was : r.was, fell: was ? was.fell : no };
  });
  if (founded.length) tell(3, `You founded ${listed(founded)}.`);
  // Wagons leave no ruin, so a town of them that was burned is simply gone.
  for (const t of c.towns) if (t.id !== seatId && ![...towns, ...ruins].some(o => o.id === t.id)) fallen.set(t.nation, [...fallen.get(t.nation) ?? [], t.name]);
  for (const [n, list] of fallen) {
    const end = list.every(l => ruins.some(r => r.name === l)) ? `left ${list.length > 1 ? 'ruins' : 'a ruin'}` : 'left nothing standing';
    tell(n === 0 ? 9 : 8, n === 0 ? `You lost ${listed(list)}. ${list.length > 1 ? 'They were' : 'It was'} emptied, and ${end}.`
      : rivals.includes(n) && !allies.length ? `You emptied ${listed(list)}${list.length === 1 && list[0] === name(n) ? '' : `, ${list.length > 1 ? 'towns' : 'a town'} of ${name(n)}`}, and ${end}.` : `${listed(list)} fell and ${list.length > 1 ? 'were' : 'was'} left empty.`);
  }
  for (const [key, list] of taken) {
    const [by, from] = key.split(' ').map(Number);
    tell(by === 0 || from === 0 ? 9 : 5, `${by === 0 ? 'You' : name(by)} took ${listed(list)}${list.length === 1 && list[0] === name(from) ? '' : ` from ${name(from)}`}.`);
  }
  const roads = left.roads.map(r => ({ a: towns[r.a].id, b: towns[r.b].id, way: r.way, lanes: r.lanes }));
  // Roads between towns that had no part in the match are still there, unless one of the two has fallen or changed hands.
  const kept = (id: number): number | undefined => { const now = towns.find(t => t.id === id); return now && now.nation === c.towns.find(t => t.id === id)?.nation ? now.nation : undefined; };
  for (const r of c.roads) if (!(led.has(r.a) && led.has(r.b)) && kept(r.a) !== undefined && kept(r.a) === kept(r.b) && !roads.some(o => o.a === r.a && o.b === r.b)) roads.push(r);

  // The player's seat always comes back to them. Losing it costs gifts, buildings and roads, but never the story.
  let seat = towns.find(t => t.id === seatId);
  if (!seat || seat.nation !== 0) {
    const holder = seat?.nation, ruin = ruins.find(r => r.id === seatId), before = c.towns.find(t => t.id === seatId)!;
    // A town that turned in this match has turned, though it stands no more.
    const under = ruin?.layers ?? left.burned ?? before.layers;
    if (!seat) towns.push(seat = { ...before, ...(ruin && { x: ruin.x, z: ruin.z }), layers: under, age: Math.max(before.age, ...under.map(l => l.age + 1)) as Age });
    if (ruin) ruins.splice(ruins.indexOf(ruin), 1);
    seat.nation = 0; delete seat.free; delete seat.taken;
    seat.plots = (seat.plots ?? []).map((p, i) => (i % 2 ? null : p));
    const top = [...seat.layers].reverse().flatMap(l => l.buried).find(b => !b.broken);
    if (top) top.broken = true;
    tell(10, `${name(holder ?? rivals[0])} emptied ${seat.name} and went home. Your people came back ${ruin || holder !== undefined || !left.burned ? 'to the mound' : 'with new wagons'}${top ? `, but the newest ${top.kind} below it is broken` : ''}.`);
  }
  for (const t of towns) if (t.nation === 0) t.capital = t === seat;

  apart(chronicle, towns, ruins);

  // Nations.
  const nations = c.nations.map((n, i) => ({ ...n, ideas: [...(world.players[i]?.ideas ?? n.ideas)] }));
  nations.forEach((n, i) => {
    if (i === 0 || world.players[i].role === 'away') return;
    const own = towns.filter(t => t.nation === i && !t.free);
    if (own.length) {
      // Whoever lost the capital rules from the oldest town left.
      if (!own.some(t => t.capital)) { const heir = [...own].sort((a, b) => b.layers.length - a.layers.length || a.id - b.id)[0]; heir.capital = true; tell(5, `${n.name} rules from ${heir.name} now.`); }
      return;
    }
    // Set free, a town makes a nation of its own again, and remembers who did it.
    const freed = towns.find(t => t.free && t.taken?.from === i && t.taken.match === no);
    if (freed) {
      const by = freed.nation;
      freed.nation = i; freed.capital = true; delete freed.free; delete freed.taken;
      n.stance = by === 0 ? 'ally' : 'neutral';
      tell(8, by === 0 ? `You gave ${freed.name} back to its people, and ${n.name} is your ally.` : `${freed.name} was set free.`);
    } else { n.gone = true; n.stance = 'neutral'; tell(8, `${n.name} has no town left.`); }
  });
  const c2: Chronicle = { ...c, nations, towns, ruins, roads, played: now };

  // Friends come and go.
  const rng = lots(chronicle, 31);
  if (won) {
    if (kindOf(march) === 'aid') { const n = nations[allies[0]]; if (stands(c2, allies[0]) && n.stance !== 'ally') { n.stance = 'ally'; tell(7, `${n.name} became your ally.`); } }
    if (how !== 'conquest') for (const r of rivals) if (stands(c2, r) && rand(rng) < RULES.peace) { nations[r].stance = 'neutral'; tell(6, `When it was over, ${nations[r].name} asked for peace.`); }
  } else for (const a of allies) if (nations[a].stance === 'ally' && stands(c2, a) && rand(rng) < RULES.leaves) { nations[a].stance = 'neutral'; tell(6, `${nations[a].name} no longer marches with you.`); }

  // Veterans: the best of those who are left. When everything was lost, some find their way back all the same.
  const known = new Map(c.veterans.map(v => [v.name, v]));
  let army: Veteran[] = left.companies.filter(k => k.owner === 0 && k.kind !== 'ships' && k.kind !== 'planes').map(({ owner: _, ...k }) => ({ ...k, gear: k.gear ?? 0, since: known.get(k.name)?.since ?? no, home: k.home === undefined ? seatId : towns[k.home].id }));
  if (!world.players[0].alive) army = c.veterans.slice(0, Math.ceil(c.veterans.length * RULES.survivors));
  // Whoever was only drilled well goes behind those who have fought.
  const merit = (v: Veteran): number => (v.record.fights ? 10_000 : 0) + v.rank * 1000 + v.record.felled * 5 + v.record.fights;
  army.sort((a, b) => merit(b) - merit(a) || (a.name < b.name ? -1 : 1));
  const names = new Set<string>();
  c2.veterans = army.filter(v => !names.has(v.name) && names.add(v.name)).slice(0, next?.companies ?? STAGES[MATCHES - 1].companies);
  const hero = c2.veterans[0], before = hero ? known.get(hero.name)?.record.felled ?? 0 : 0;
  if (hero && hero.record.felled >= 40 && hero.record.felled > before) tell(2, `The ${hero.name.replace(/^The /, '')} have felled ${hero.record.felled} by now, and lived to march again.`);
  // Those who marched and are not there any more, if anybody would know their name.
  const missed = c.veterans.slice(0, stage.companies).filter(v => v.record.fights > 0 && !army.some(a => a.name === v.name)).map(v => v.name.replace(/^The /, ''));
  if (missed.length) tell(4, missed.length > 3 ? `${number(missed.length)[0].toUpperCase()}${number(missed.length).slice(1)} of your old companies did not come through it.` : `The ${listed(missed)} did not come through it.`);

  if (next) quietYears(c2, next, lots(chronicle, 32), tell);
  lines.sort((a, b) => b.weight - a.weight);
  if (!lines.length) tell(1, won ? 'Nothing changed hands, and everyone knows who won.' : 'Nothing changed hands, but you went home beaten.');
  c2.chapters = [...c.chapters, { match: no, title: march.title, against: [...march.against], won, how, ticks: world.tick, age: Math.max(0, ...world.towns.filter(t => t.owner === 0).map(t => t.age)) as Age, lines: lines.slice(0, 6).map(l => l.text) }];
  c2.marches = [];
  c2.marches = deal(c2, lots(c2, 1));
  return c2;
}

/** Wagons that were on the move when the match ended may have come to rest beside another town. They go on to the next good place. */
function apart(c: Chronicle, towns: ChronicleTown[], ruins: readonly { x: number; z: number }[]): void {
  const close = (a: ChronicleTown): boolean => [...towns.filter(t => t !== a), ...ruins].some(o => dist(a.x, a.z, o.x, o.z) < TOWN_SPACING - 1);
  for (const t of [...towns].sort((a, b) => Number(a.capital) - Number(b.capital) || b.id - a.id)) {
    if (!close(t)) continue;
    // Late in a story the land near by may be full, and then they go further.
    const { map } = landOf(c.land), taken = [...towns.filter(o => o !== t), ...ruins];
    const s = [150, 330, 510].reduce<{ x: number; z: number } | null>((found, aim) => found ?? siteFor(map, t, aim, taken, null, false), null);
    if (s) { t.x = s.x; t.z = s.z; delete t.baseHeight; }
  }
}

/** The years until the next match: every town comes into the new age, rivals grow, and houses fill again. */
function quietYears(c: Chronicle, next: Stage, rng: RngState, tell: (weight: number, text: string) => void): void {
  const { map } = landOf(c.land), mine = townsOf(c, 0).filter(t => !t.free).length, wanted = Math.min(next.towns, Math.max(1, mine)) + withAlly(c);
  const theirs = Math.max(0, ...c.nations.map((n, i) => (n.stance === 'rival' ? townsOf(c, i).filter(t => !t.free).length : 0)));
  c.nations.forEach((n, i) => {
    const seat = seatOf(c, i);
    if (!seat) return;
    // Nobody falls behind by much, neither a rival nor the player. Whoever was beaten has a town or two more by the next match, never a whole land.
    const own = townsOf(c, i).filter(t => !t.free);
    const news: string[] = [];
    for (let k = Math.min(RULES.settles, (i > 0 ? wanted : Math.min(next.towns, theirs)) - own.length); k > 0; k--) { const t = another(c, seat, next, rng, c.chapters.length + 2); if (t) news.push(t.name); }
    if (news.length) tell(i > 0 ? 3 : 7, i > 0 ? `${n.name} founded ${listed(news)}.` : `In the quiet years your people founded ${listed(news)}.`);
    for (const t of townsOf(c, i)) {
      const to = (t === seat ? next.opens : Math.max(0, next.opens - 1)) as Age, was = t.age;
      const lost = sort(t);
      // Only of the capital, where the gifts of stripped towns go. Elsewhere it is no news.
      if (i === 0 && t === seat && lost.length) tell(4, `Under ${t.name} ${lost.length > 1 ? `${number(lost.length)} gifts` : `a ${GIFTS[lost[0]].name.toLowerCase()}`} lay too close to others and did not last. A layer keeps ${number(RULES.room)}.`);
      if (t.age < to) raise(t, to, rng, i > 0 && t === seat ? RULES.care : 0);
      if (t.baseHeight === undefined) t.baseHeight = Math.max(map.waterLevel + 2, heightAt(map, t.x, t.z));
      settle(t, t.folk ?? n.people, i === 0 && !!t.plots?.some(p => p));
      if (i === 0 && t === seat && t.age > was) { const broken = t.layers.filter(l => l.age >= was).flatMap(l => l.buried.filter(b => b.broken)); tell(4, `In the quiet years ${t.name} came into the ${AGES[t.age].name}.${broken.length === 1 ? ` Of the three gifts it buried, the ${GIFTS[broken[0].kind].name.toLowerCase()} broke.` : ''}`); }
    }
  });
  const knows = c.nations[0].ideas.length;
  for (const [i, n] of c.nations.entries()) if (i > 0 && !n.gone) n.ideas = learn(n.ideas, knows, rng);
  // Everybody carries what the new age makes.
  for (const v of c.veterans) if (v.gear < next.opens) v.gear = next.opens;
}

/** The player's towns by name in the match that a march leads to: those that take orders, and those that look after themselves. */
function leads(c: Chronicle, marchId: string): { led: string[]; alone: string[] } {
  const march = c.marches.find(m => m.id === marchId), { towns } = c, own = towns.filter(t => t.nation === 0);
  if (!march) return { led: [], alone: [] };
  const now = marched(c, march), led = active(now.c, 0, march, limit(stageOf(c), 0, now.allies, now.rivals)).map(t => t.name);
  return { led, alone: own.map(t => t.name).filter(n => !led.includes(n)) };
}

export const chronicleRules: ChronicleRules = { begin, matchFor, after, leads };
/** For the tool that plays Chronicles, and for tests. */
export const sidesOf = (c: Chronicle, marchId: string): { allies: NationId[]; rivals: NationId[] } => { const { allies, rivals } = marched(c, c.marches.find(m => m.id === marchId)!); return { allies, rivals }; };
