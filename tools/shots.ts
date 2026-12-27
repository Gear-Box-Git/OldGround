/** Takes pictures of the game for comparing with the concept art. npm run shots -- [name ...]. Needs npm run build first. */
import { mkdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { chromium } from 'playwright';
import { preview } from 'vite';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Scene = (g: any) => void;
/** Each scene sets up a match inside the page. `g` is the running session. */
const SCENES: Record<string, Scene> = {
  title: () => {},
  start: g => { g.skip(50); g.renderer.setZoom(120); },
  bronze: g => { const w = g.world, t = w.towns[0]; Object.assign(w.players[0].goods, { grain: 900, timber: 900, clay: 900, metal: 300 }); t.people = 60;
    ['granary', 'barracks', 'kiln', 'market', 'well', 'shrine', 'house', 'house'].forEach((kind, plot) => g.send({ type: 'build', townId: t.id, plot, kind })); g.skip(350);
    g.send({ type: 'turn', townId: t.id, bury: [0, 1, 2] }); g.skip(480); g.select([t.id]); g.renderer.setZoom(150); },
  cut: g => { SCENES.bronze(g); const w = g.world, t = w.towns[0]; t.people = 80; ['granary', 'barracks', 'kiln'].forEach((kind, plot) => g.send({ type: 'build', townId: t.id, plot, kind })); Object.assign(w.players[0].goods, { grain: 900, timber: 900, clay: 900, metal: 300 }); g.skip(350);
    g.send({ type: 'turn', townId: t.id, bury: [3, 4, 5] }); g.skip(470); g.cutTown = t.id; },
  // The burying, seen from outside, and the choice of what to bury, seen in the cut.
  bury: g => { SCENES.bronze(g); const w = g.world, t = w.towns[0]; t.people = 80; ['granary', 'barracks', 'kiln'].forEach((kind, plot) => g.send({ type: 'build', townId: t.id, plot, kind })); Object.assign(w.players[0].goods, { grain: 900, timber: 900, clay: 900, metal: 300 }); g.skip(350);
    g.send({ type: 'turn', townId: t.id, bury: [3, 4, 5] }); g.skip(395); g.renderer.setZoom(130); for (let i = 0; i < 8; i++) g.draw(0.08); for (let i = 0; i < 20 && t.age < 2; i++) g.skip(1); g.draw(0.08); g.skip(16); },
  turning: g => { SCENES.bronze(g); const w = g.world, t = w.towns[0]; Object.assign(w.players[0].goods, { grain: 900, timber: 900, clay: 900, metal: 300 }); t.people = 80; g.skip(60); g.send({ type: 'turn', townId: t.id, bury: [3, 4, 5] }); g.skip(120); g.cutTown = t.id; },
  battle: g => { const w = g.world, [a, b] = w.towns; w.players[1].goods.grain = w.players[0].goods.grain = 5000;
    const add = (t: any, kind: string, x: number, z: number, fx: number) => { const n = kind === 'riders' ? 12 : 20; w.companies.push({ id: w.nextId++, owner: t.owner, kind, gear: t.age, name: 'x', homeId: t.id, standing: false, men: n, maxMen: n, wound: 0, nerve: 100, bread: 180, x, z, fx, fz: 0, frontage: kind === 'riders' ? 4 : 7, order: { type: 'move', x: x + fx * 40, z, fx, fz: 0 }, queue: [], path: [], state: 'ready', timer: 0, charging: false, rank: 0, record: { fights: 0, felled: 0, since: 0 } }); };
    const cx = a.x + (w.map.size * 2 > a.x ? 75 : -75), cz = a.z + 5;
    for (let r = 0; r < 5; r++) for (const [i, k] of ['spears', 'spears', 'archers'].entries()) { add(a, k, cx - 22 - i * 13, cz - 30 + r * 14, 1); add(b, k, cx + 22 + i * 13, cz - 30 + r * 14, -1); }
    for (let r = 0; r < 3; r++) { add(a, 'riders', cx - 40 + r * 16, cz + 48, 1); add(b, 'riders', cx + 40 - r * 16 + 20, cz + 50, -1); }
    g.skip(45); g.renderer.jump(cx, cz); g.renderer.setZoom(140); g.select(w.companies.filter((c: any) => c.owner === 0).map((c: any) => c.id)); },
  // Miners under your town: the alarm in the cut, the mouth outside, and the choice of what to dig for under theirs.
  mine: g => { SCENES.cut(g); g.skip(120); g.world.players[1].controller = 'human'; const w = g.world, t = w.towns[0]; t.walls.fill(400); w.players[1].goods.grain = 5000; w.players[1].known = w.towns.map((o: any) => o.id); w.map.finds = [];
    const add = (o: any, kind: string, x: number, z: number, order: any) => { const c = { id: w.nextId++, owner: o.owner, kind, gear: 2, name: 'x', homeId: o.id, standing: false, men: kind === 'miners' ? 10 : 20, maxMen: kind === 'miners' ? 10 : 20, wound: 0, nerve: 100, bread: 9000, x, z, fx: -1, fz: 0, frontage: 7, order, queue: [], path: [], state: 'ready', timer: 0, charging: false, rank: 0, record: { fights: 0, felled: 0, since: 0 } }; w.companies.push(c); return c; };
    add(w.towns[1], 'miners', t.x + 54, t.z + 14, { type: 'dig', townId: t.id, layer: 1, slot: 1 }); add(w.towns[1], 'spears', t.x + 84, t.z + 6, { type: 'hold' }); add(w.towns[1], 'spears', t.x + 86, t.z + 26, { type: 'hold' });
    for (let i = 0; i < 1500 && !(w.tunnels[0]?.progress > 0.62); i++) g.skip(1); },
  meet: g => { SCENES.mine(g); const w = g.world, t = w.towns[0], m = w.companies.find((c: any) => c.kind === 'miners'); w.companies.push({ ...structuredClone(m), id: w.nextId++, owner: 0, homeId: t.id, x: t.x + 20, z: t.z + 36, order: { type: 'counter-dig', tunnelId: w.tunnels[0].id }, state: 'ready' }); for (let i = 0; i < 400 && !(w.tunnels[1] && w.tunnels[0].progress + w.tunnels[1].progress > 0.93); i++) g.skip(1); },
  mouth: g => { SCENES.mine(g); const t = g.world.towns[0]; g.cutTown = null; g.select([]); g.renderer.jump(t.x + 36, t.z + 12); g.renderer.setZoom(110); },
  dig: g => { SCENES.mine(g); const w = g.world, [t, o] = w.towns; w.tunnels = []; t.owner = 1; o.owner = 0; w.companies = w.companies.filter((c: any) => c.kind === 'miners'); const m = w.companies[0]; Object.assign(m, { owner: 0, homeId: o.id, state: 'ready', order: { type: 'hold' } }); w.players[0].known = [t.id, o.id]; g.skip(2); g.select([m.id]); g.cutTown = t.id; },
  // The moments a match is remembered for, a few seconds after each: `g.moment` is what happened, `g.after` how many seconds ago.
  moment: g => { const r = g.renderer, draw = r.gl.render; g.draw(0.08); r.gl.render = () => {}; /* Only the last frame is worth drawing. */ for (let i = 0; i < 14; i++) g.draw(0.08);
    r.events([g.moment], { world: g.world, me: 0, dt: 0, time: r.clock, blend: 1, selected: new Set(), hovered: null, marks: [], cutTown: g.cutTown, burying: null, camera: r.camera, focus: r.focus, zoom: r.zoom }); for (let i = 0; i < g.after * 25; i++) g.draw(0.04); r.gl.render = draw; g.still = true; },
  'moment-turned': g => { SCENES.bronze(g); g.select([]); const t = g.world.towns[0]; g.moment = { type: 'turning-finished', townId: t.id, to: 1 }; g.after = 8.2; SCENES.moment(g); },
  'moment-last': g => { SCENES.signal(g); const t = g.world.towns[0]; g.renderer.setZoom(190); g.moment = { type: 'turning-finished', townId: t.id, to: 6 }; g.after = 9.6; SCENES.moment(g); },
  'moment-fallen': g => { SCENES.bronze(g); g.select([]); const t = g.world.towns[0]; t.owner = 1; g.world.players[0].sight.fill(2); g.moment = { type: 'town-captured', townId: t.id, from: 0, by: 1 }; g.after = 5; SCENES.moment(g); },
  'moment-broken': g => { SCENES.cut(g); const t = g.world.towns[0]; for (let i = 0; i < 16; i++) g.draw(0.08); t.layers[1].buried[1].broken = true; g.moment = { type: 'gift-lost', townId: t.id, layer: 1, slot: 1, by: 1 }; g.after = 0.8; SCENES.moment(g); },
  'moment-landmark': g => { SCENES.landmarks(g); const l = g.world.landmarks.at(-1); l.progress = 1; g.renderer.setZoom(120); g.renderer.jump(l.x, l.z); g.moment = { type: 'landmark-finished', landmarkId: l.id }; g.after = 2.6; SCENES.moment(g); },
  // A land for eight, a kilometre wide: from as high as the camera goes, and close by.
  wide: g => { g.skip(5); const w = g.world; w.players[0].sight.fill(2); g.select([]); g.renderer.jump(w.map.size * 2, w.map.size * 2); g.renderer.setZoom(520); },
  near: g => { SCENES.bronze(g); g.select([]); g.renderer.setZoom(62); },
  // One capital through the later ages, on layers it really buried.
  age: g => { const w = g.world, t = w.towns[0], to = g.wanted ?? 3; w.config.maxAge = 6; w.players[1].controller = 'human';
    const rich = () => Object.assign(w.players[0].goods, { grain: 9000, timber: 9000, clay: 9000, metal: 9000 }), set = (kinds: string[]) => kinds.forEach((kind, i) => { t.plots[i] = { kind, progress: 1, health: 300 }; });
    while (t.age < to) { rich(); t.people = 90; set(['granary', 'barracks', 'kiln']); g.skip(1); g.send({ type: 'turn', townId: t.id, bury: [0, 1, 2] }); g.skip(410); }
    rich(); t.people = 110; set(['granary', 'market', 'barracks', 'kiln', 'well', 'shrine', 'stable', 'workshop', 'house', ...(to > 3 ? ['factory'] : []), ...(to > 4 ? ['airfield'] : [])]); g.skip(90); g.renderer.setZoom(165); },
  bell: g => { g.wanted = 3; SCENES.age(g); }, engine: g => { g.wanted = 4; SCENES.age(g); }, flight: g => { g.wanted = 5; SCENES.age(g); }, signal: g => { g.wanted = 6; SCENES.age(g); },
  // Two armies of one age beside that capital, all of them shooting. `g.army` lists kind, gear, metres from the middle, and metres up or down the line.
  war: g => { const age = g.wanted, w = g.world; SCENES.age(g); const [t, u] = w.towns, m = w.map, dir = 1; let cx = 0, cz = 0, most = -1;
    // The widest meadow there is.
    for (let z = 20; z < m.size - 20; z += 3) for (let x = 20; x < m.size - 20; x += 3) { let n = 0; for (let a = -14; a <= 14; a += 2) for (let b = -16; b <= 16; b += 2) if (m.ground[(z + a) * m.size + x + b] === 0) n++; if (n > most && w.towns.every((o: any) => Math.hypot(o.x - x * 4, o.z - z * 4) > 105)) { most = n; cx = x * 4; cz = z * 4; } }
    const men: Record<string, number> = { riders: 12, siege: 12, planes: 6, ships: 16 }, wide: Record<string, number> = { spears: 7, archers: 10, riders: 4, siege: 3, planes: 3, ships: 2 }, line: [string, number, number, number][] = [];
    for (const [i, z] of [-44, -26, -8, 10, 28].entries()) line.push([i % 2 ? 'spears' : 'archers', age, 21, z], ['spears', age, 34, z + 4]);
    for (const z of [-34, -4, 26]) line.push(['siege', age, 54, z]);
    for (const x of [22, 40]) line.push(['riders', age, x, 46]);
    if (age > 4) line.push(['planes', age, 14, -12]);
    w.players.forEach((p: any) => { p.goods.grain = 9000; });
    for (const [o, side] of [[t, -1], [u, 1]] as [any, number][]) for (const [kind, gear, x, z] of line) { const n = men[kind] ?? 20; w.companies.push({ id: w.nextId++, owner: o.owner, kind, gear, name: 'x', homeId: o.id, standing: false, men: n, maxMen: n, wound: 0, nerve: 100, bread: 180, x: cx + side * dir * x, z: cz + z, fx: -side * dir, fz: 0, frontage: wide[kind], order: { type: 'hold' }, queue: [], path: [], state: kind === 'planes' ? 'fighting' : 'ready', timer: 0, charging: false, rank: 0, record: { fights: 0, felled: 0, since: 0 } }); }
    // Everybody can see everything, and the shots are on their way when the picture is taken.
    w.players[0].sight.fill(2); g.renderer.jump(cx, cz + 4); g.renderer.setZoom(150); for (let i = 0; i < 8; i++) g.draw(0.08);
    const r = g.renderer, view = { world: w, me: 0, dt: 0, time: r.clock, blend: 1, selected: new Set(), hovered: null, marks: [], cutTown: null, burying: null, camera: r.camera, focus: r.focus, zoom: r.zoom };
    const fire = (kinds: string[]) => r.events(w.companies.filter((c: any) => kinds.includes(c.kind)).map((c: any) => ({ type: 'volley', companyId: c.id, targetId: w.companies.filter((o: any) => o.owner !== c.owner && o.kind !== 'planes').sort((p: any, q: any) => Math.hypot(p.x - c.x, p.z - c.z) - Math.hypot(q.x - c.x, q.z - c.z))[0].id })), view);
    fire(['siege', 'planes']); for (let i = 0; i < 9; i++) g.draw(0.08); view.time = r.clock; fire(['spears', 'archers', 'riders', 'siege'].filter(k => age > 3 || k !== 'spears')); for (let i = 0; i < 7; i++) g.draw(0.05); g.still = true; },
  'war-bell': g => { g.wanted = 3; SCENES.war(g); }, 'war-engine': g => { g.wanted = 4; SCENES.war(g); }, 'war-flight': g => { g.wanted = 5; SCENES.war(g); }, 'war-signal': g => { g.wanted = 6; SCENES.war(g); },
  // The busy coast of the Signal Age, on a map with a river by the capital.
  coast: g => { g.wanted = 6; SCENES.age(g); const w = g.world, t = w.towns[0]; w.players[0].sight.fill(2);
    const add = (kind: string, gear: number, n: number, x: number, z: number, fx: number, fz: number, state: string, wide: number) => w.companies.push({ id: w.nextId++, owner: 0, kind, gear, name: 'x', homeId: t.id, standing: false, men: n, maxMen: n, wound: 0, nerve: 100, bread: 180, x: t.x + x, z: t.z + z, fx, fz, frontage: wide, order: { type: 'hold' }, queue: [], path: [], state, timer: 0, charging: false, rank: 0, record: { fights: 0, felled: 0, since: 0 } });
    add('riders', 6, 12, 20, 82, 1, 0, 'ready', 4); add('riders', 6, 12, 38, 82, 1, 0, 'ready', 4); add('spears', 6, 20, 66, 66, 1, 0, 'ready', 7); add('planes', 5, 6, 88, 12, 1, 0.3, 'marching', 3); add('planes', 5, 6, 0, 0, 1, 0, 'ready', 3); add('ships', 6, 16, 105, -44, 0.2, 1, 'ready', 2);
    g.select([t.id]); g.renderer.jump(t.x + 32, t.z + 6); g.renderer.setZoom(215); },
  nation: g => { SCENES.bronze(g); const w = g.world, t = w.towns[0]; Object.assign(w.players[0].goods, { grain: 900, timber: 900, clay: 900, metal: 300 });
    g.skip(30); let made = 0; for (let i = 0; i < 60 && made < 2; i++) { const a = i * 0.7, body = { type: 'found-town', fromId: t.id, x: Math.round(t.x + Math.sin(a) * 125), z: Math.round(t.z + Math.cos(a) * 125) }; if (!g.why(body)) { g.send(body); g.skip(1); made++; } }
    for (const o of w.towns) if (o.owner === 0) o.people = Math.max(o.people, 30); g.skip(900); g.select([]); g.renderer.setZoom(330); },
  // The peoples of the water, at the start and later on.
  oru: g => { g.skip(50); g.renderer.setZoom(190); },
  'oru-bronze': g => { const w = g.world, t = w.towns[0]; Object.assign(w.players[0].goods, { grain: 900, timber: 900, clay: 900, metal: 300 }); t.people = 60;
    ['granary', 'barracks', 'kiln'].forEach((kind, plot) => g.send({ type: 'build', townId: t.id, plot, kind })); ['house', 'market', 'house'].forEach((kind, i) => g.send({ type: 'build', townId: t.id, plot: 12 + i, kind })); g.skip(350);
    g.send({ type: 'turn', townId: t.id, bury: [0, 1, 2] }); g.skip(700); Object.assign(w.players[0].goods, { grain: 900, timber: 900, clay: 900, metal: 300 }); g.send({ type: 'build', townId: t.id, plot: 0, kind: 'dock' }); g.send({ type: 'build', townId: t.id, plot: 1, kind: 'dock' }); g.skip(320); g.renderer.setZoom(170); },
  veyle: g => { g.skip(420); g.renderer.setZoom(190); },
  'veyle-turn': g => { const w = g.world, t = w.towns[0]; Object.assign(w.players[0].goods, { grain: 900, timber: 900, clay: 900, metal: 300 }); t.people = 70;
    const free = t.plots.map((p: any, i: number) => (p ? -1 : i)).filter((i: number) => i >= 0); ['granary', 'barracks', 'market', 'house'].forEach((kind, i) => g.send({ type: 'build', townId: t.id, plot: free[i], kind })); g.skip(350);
    g.send({ type: 'turn', townId: t.id, bury: free.slice(0, 3) }); g.skip(500); Object.assign(w.players[0].goods, { grain: 900, timber: 900, clay: 900, metal: 300 }); g.send({ type: 'build', townId: t.id, plot: free[0], kind: 'dock' }); g.skip(560); g.renderer.setZoom(170); },
  // What others buried is for sale, and then an enemy lies before the port.
  'veyle-gifts': g => { SCENES['veyle-turn'](g); g.select([g.world.towns[0].id]); g.menu = 'gifts'; },
  'veyle-shut': g => { SCENES['veyle-turn'](g); const w = g.world, t = w.towns[0], foe = w.towns[1]; foe.age = 1;
    for (let i = 0; i < 600 && !w.carts.some((c: any) => c.roadId === null && c.owner === 0 && c.at < 60); i++) g.skip(1);
    const line = w.carts.find((c: any) => c.roadId === null && c.owner === 0 && c.at < 60).line, x = line[line.length - 2], z = line[line.length - 1], dx = (x - t.x) / Math.hypot(x - t.x, z - t.z), dz = (z - t.z) / Math.hypot(x - t.x, z - t.z);
    for (const side of [-1, 1]) w.companies.push({ id: w.nextId++, owner: 1, kind: 'ships', gear: 1, name: 'x', homeId: foe.id, standing: false, men: 16, maxMen: 16, wound: 0, nerve: 100, bread: 200, breath: 100, rank: 0, record: { fights: 0, felled: 0, since: 0 }, timer: 0, charging: false, x: x + dx * 32 - dz * side * 8, z: z + dz * 32 + dx * side * 8, fx: -dx, fz: -dz, frontage: 2, order: { type: 'hold' }, queue: [], path: [], state: 'ready' });
    g.skip(120); g.select([]); g.renderer.jump(x, z); g.renderer.setZoom(190); },
  // The peoples of dry land: up the mountain, and in a ring of wagons that moves and is robbed.
  keth: g => { g.skip(50); g.renderer.setZoom(190); },
  'keth-later': g => { g.wanted = 2; SCENES.age(g); g.renderer.setZoom(200); },
  'keth-cut': g => { SCENES['keth-later'](g); g.cutTown = g.world.towns[0].id; g.select([g.world.towns[0].id]); },
  tamsi: g => { g.skip(50); g.renderer.setZoom(170); },
  'tamsi-later': g => { SCENES['keth-later'](g); g.renderer.setZoom(170); },
  'tamsi-cut': g => { SCENES['tamsi-later'](g); g.cutTown = g.world.towns[0].id; g.select([g.world.towns[0].id]); },
  'tamsi-road': g => { SCENES['tamsi-later'](g); const w = g.world, t = w.towns[0]; w.players[0].sight.fill(2);
    for (let i = 0; i < 200 && !t.trek; i++) { const a = i * 0.7, r = 150 + (i % 5) * 12, body = { type: 'move-town', townId: t.id, x: Math.round(t.x + Math.sin(a) * r), z: Math.round(t.z + Math.cos(a) * r) }; if (!g.why(body)) { g.send(body); g.skip(1); } }
    g.skip(420); g.select([t.id]); g.renderer.jump(t.x, t.z); g.renderer.setZoom(170); },
  'tamsi-robbed': g => { SCENES['tamsi-road'](g); const w = g.world, t = w.towns[0]; w.players[1].controller = 'human';
    for (const dx of [-9, 9]) w.companies.push({ id: w.nextId++, owner: 1, kind: 'riders', gear: 1, name: 'Raiders', homeId: w.towns[1].id, standing: false, men: 14, maxMen: 14, wound: 0, nerve: 100, bread: 170, breath: 100, x: t.x + dx, z: t.z + 11, fx: 0, fz: -1, frontage: 7, order: { type: 'hold' }, queue: [], path: [], state: 'ready', timer: 0, charging: false, rank: 0, record: { fights: 0, felled: 0, since: 0 } });
    g.skip(130); g.renderer.jump(t.x, t.z); g.renderer.setZoom(150); },
  // Where the wagons could go, the ring half packed, and a Keth town with every step it can have.
  'tamsi-place': g => { SCENES['tamsi-later'](g); const t = g.world.towns[0]; g.select([t.id]); g.renderer.setZoom(330); g.draw(0); document.querySelector<HTMLElement>('[data-act=move-town]')!.click(); for (let i = 0; i < 14; i++) g.draw(0.08);
    // Marks on the ground go when time stands still.
    g.draw = () => {}; },
  'tamsi-pack': g => { SCENES['tamsi-road'](g); const t = g.world.towns[0]; for (let i = 0; i < 1500 && t.trek; i++) g.skip(1); g.skip(25); g.renderer.jump(t.x, t.z); },
  'keth-high': g => { SCENES['keth-later'](g); const t = g.world.towns[0]; for (let i = 0; i < 2; i++) { g.send({ type: 'raise-town', townId: t.id }); g.skip(30); g.draw(0.08); g.skip(120); } },
  // An old mound with a company on it, a second one settled, lookouts and every rare good beside each other.
  ruins: g => { const w = g.world, t = w.towns[0], r = [...w.ruins].sort((a: any, b: any) => Math.hypot(a.x - t.x, a.z - t.z) - Math.hypot(b.x - t.x, b.z - t.z))[g.wanted ?? 0]; w.players[1].controller = 'human'; t.people = 40; Object.assign(w.players[0].goods, { grain: 900, timber: 900, clay: 900, metal: 300 });
    ['barracks', 'house', 'house'].forEach((kind, i) => { t.plots[i] = { kind, progress: 1, health: 300 }; }); g.send({ type: 'muster', townId: t.id, kind: 'spears', standing: false }); g.skip(3); const s = w.companies[0]; Object.assign(s, { x: r.x + 4, z: r.z + 6, state: 'ready', timer: 0, path: [] }); s.order = { type: 'hold' }; g.skip(12); g.select([s.id]); g.renderer.jump(r.x, r.z); g.renderer.setZoom(150); },
  settled: g => { g.wanted = 1; SCENES.ruins(g); const w = g.world, r = [...w.ruins].sort((a: any, b: any) => Math.hypot(a.x - w.towns[0].x, a.z - w.towns[0].z) - Math.hypot(b.x - w.towns[0].x, b.z - w.towns[0].z))[1]; g.send({ type: 'settle-ruin', fromId: w.towns[0].id, ruinId: r.id }); g.skip(3); w.towns.at(-1).people = 26; g.skip(60); g.select([]); g.renderer.jump(r.x, r.z); g.renderer.setZoom(190); },
  rares: g => { const w = g.world, t = w.towns[0], d = w.map.deposits, side = w.map.size * 2 > t.x ? 1 : -1; w.players[1].controller = 'human';
    ['salt', 'amber', 'horses', 'dye', 'oil'].forEach((good, i) => d.push({ id: 9000 + i, good, x: t.x + side * (44 + (i % 3) * 24), z: t.z - 14 + Math.floor(i / 3) * 26 }));
    t.worksites.push({ id: 9100, good: 'salt', x: t.x + side * 44, z: t.z - 14, workers: 0, maxWorkers: 4 }); t.people = 30; g.skip(30); g.renderer.jump(t.x + side * 66, t.z); g.renderer.setZoom(115); },
  lookouts: g => { const w = g.world, t = w.towns[0]; w.players[1].controller = 'human'; Object.assign(w.players[0].goods, { timber: 900 }); g.skip(2);
    const spots: any[] = []; for (let i = 0; i < 90 && spots.length < 2; i++) { const a = i * 0.7, body = { type: 'build-lookout', x: Math.round(t.x + Math.sin(a) * 62), z: Math.round(t.z + Math.cos(a) * 62) }; if (!g.why(body)) { g.send(body); g.skip(spots.length ? 80 : 160); spots.push(body); } }
    w.lookouts[0].health = 80; g.renderer.jump((spots[0].x + spots[1].x + t.x) / 3, (spots[0].z + spots[1].z + t.z) / 3); g.renderer.setZoom(150); },
  // Scholars in three rooms at once, and the choice their work leads to.
  study: g => { SCENES.cut(g); const w = g.world, t = w.towns[0]; t.people = 90; for (const [layer, slot] of [[0, 1], [1, 0], [1, 2]]) g.send({ type: 'study', townId: t.id, layer, slot }); g.skip(880); w.players[0].pendingIdeas = [{ townId: t.id, options: ['drill', 'muster'] }]; g.select([t.id]); g.cutTown = t.id; g.skip(1); },
  // A landmark most of the way up, a finished one, and a rival's.
  landmarks: g => { SCENES.cut(g); g.cutTown = null; const w = g.world, t = w.towns[0]; t.people = 90; g.skip(1);
    const spots: { x: number; z: number }[] = []; for (let i = 0; i < 400 && spots.length < 3; i++) { const a = 0.2 + i * 2.4, r = 58 + (i % 14) * 5, at = { x: Math.round(t.x + Math.sin(a) * r), z: Math.round(t.z + Math.cos(a) * r) }; Object.assign(w.players[0].goods, { grain: 5000, timber: 5000, clay: 5000, metal: 5000 });
      if (!g.why({ type: 'build-landmark', townId: t.id, kind: ['stair-of-days', 'open-stage', 'mile-stones'][spots.length], ...at })) { g.send({ type: 'build-landmark', townId: t.id, kind: ['stair-of-days', 'open-stage', 'mile-stones'][spots.length], ...at }); g.skip(1); if (spots.length < 2) w.landmarks.at(-1).progress = 1; spots.push(at); } }
    const last = w.landmarks.at(-1); last.kind = 'hall-of-tides'; last.progress = 0.84; g.select([]); g.renderer.jump((last.x * 2 + t.x) / 3, (last.z * 2 + t.z) / 3 + 6); g.renderer.setZoom(170); },
  // Where a landmark can go, and one that enemies burn.
  placing: g => { SCENES.cut(g); g.cutTown = null; const w = g.world, t = w.towns[0]; Object.assign(w.players[0].goods, { grain: 5000, timber: 5000, clay: 5000, metal: 5000 }); g.skip(1); g.select([t.id]); g.menu = 'landmark'; g.draw(0); document.querySelector<HTMLElement>('[data-act=landmark-open-stage]')!.click(); g.renderer.setZoom(400); },
  burning: g => { SCENES.landmarks(g); const w = g.world, l = w.landmarks.at(-1); l.progress = 0.6; l.health *= 0.55;
    for (const dx of [-7, 7]) w.companies.push({ id: w.nextId++, owner: 1, kind: 'spears', gear: 1, name: 'Raiders', homeId: w.towns[1].id, standing: false, men: 20, maxMen: 20, wound: 0, nerve: 100, bread: 170, x: l.x + dx, z: l.z + 18, fx: 0, fz: -1, frontage: 7, order: { type: 'hold' }, queue: [], path: [], state: 'ready', timer: 0, charging: false, rank: 0, record: { fights: 0, felled: 0, since: 0 } });
    g.skip(3); g.renderer.setZoom(130); },
};
/** Scenes that are played on another map than Two Rivers. */
const ON: Record<string, string> = { ruins: 'seven-ruins', settled: 'seven-ruins' };

/** Scenes on other land than the usual. */
const SEEDS: Record<string, number> = { coast: 9 };
const asked = process.argv.slice(2);
/** `--part=2/3` takes every third picture, so that several machines can share the work. */
const [part, parts] = asked.find(a => a.startsWith('--part='))?.slice(7).split('/').map(Number) ?? [1, 1];
const some = asked.filter(a => !a.startsWith('--')), names = (some.length ? some : Object.keys(SCENES).filter(n => n !== 'moment')).filter((_, i) => i % parts === part - 1);
mkdirSync('shots', { recursive: true });
const server = await preview({ preview: { port: Number(process.env.PORT ?? 4179), host: '127.0.0.1' }, logLevel: 'error' });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let bad = 0;
const take = async (name: string): Promise<void> => {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  // Without a graphics card one picture can take the slower test machines over half a minute.
  page.setDefaultTimeout(120_000);
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning' && !/GPU stall|swiftshader/i.test(m.text())) { console.log(name, m.text().slice(0, 600)); if (m.type() === 'error') bad++; } });
  page.on('pageerror', e => { bad++; console.log(name, 'threw', e.message); });
  // tsx wraps named functions with this helper, which the page does not have.
  // The finest picture, whatever this machine can keep up with.
  await page.addInitScript(`globalThis.__name = f => f; localStorage.setItem('oldground.settings', '{"quality":"high"}')`);
  await page.goto(`http://127.0.0.1:${process.env.PORT ?? 4179}/`, { timeout: 90_000 });
  await page.waitForFunction(() => (window as any).oldground?.session);
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(({ code, table, title, map, seed }) => {
    const o = (window as any).oldground;
    if (!title) { if (/^(oru|veyle|keth|tamsi)/.test(code)) o.play({ map: 'two-rivers', length: 'short', team: 0, rivals: [{ people: /^oru/.test(code) ? 'veyle' : 'oru', difficulty: 'easy', team: 1 }], people: /^[a-z]+/.exec(code)![0] }, 3); else if (code === 'wide') o.play({ map: 'two-rivers', length: 'whole', team: 0, people: 'oru', rivals: Array.from({ length: 7 }, (_, i) => ({ people: ['veyle', 'keth', 'tamsi', 'oru'][i % 4], difficulty: 'easy', team: i + 1 })) }, 5); else o.play(seed, undefined, map); document.querySelector('.help')?.remove(); }
    const g = o.session; g.paused = true;
    const SCENES: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(table)) SCENES[k] = new Function('SCENES', `return (${v})`)(SCENES);
    (SCENES[code] as (g: unknown) => void)(g);
    // A few frames so models are built and the camera arrives.
    if (!g.still) for (let i = 0; i < 14; i++) g.draw(0.08);
    g.draw(0);
    // Drawing on and on would keep the camera waiting on a slow machine.
    g.stop();
    // Without a graphics card, drawing on would leave no time to take the picture.
    g.stop();
  }, { code: name, title: name === 'title', map: ON[name], seed: SEEDS[name] ?? 7, table: Object.fromEntries(Object.entries(SCENES).map(([k, v]) => [k, v.toString()])) });
  await page.screenshot({ path: `shots/${name}.png`, timeout: 90_000 });
  const s = await page.evaluate(() => (window as any).oldground.session.renderer.stats());
  console.log(`shots/${name}.png`, s);
  await page.close();
};
// Without a graphics card each page keeps a processor or two busy, so not all at once.
const todo = [...names];
await Promise.all(Array.from({ length: Math.max(1, Math.floor(availableParallelism() / 2)) }, async () => { for (let n = todo.shift(); n; n = todo.shift()) await take(n); }));
await browser.close(); await server.close();
process.exit(bad ? 1 : 0);
