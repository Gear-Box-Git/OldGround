/** Choosing a landmark and its place, and following the race for each. */
import { LANDMARKS, openLandmarks, SITE, type LandmarkKind } from '../sim/data/landmarks.ts';
import { atPeace, capitalOf, cellOf, mapWidth } from '../sim/geometry.ts';
import { dist } from '../sim/core/dmath.ts';
import { burners, landmarkSite, refund } from '../sim/systems/landmarks.ts';
import type { SimEvent } from '../sim/index.ts';
import { lacks } from '../sim/systems/system.ts';
import type { Landmark, Town, World } from '../sim/types.ts';
import { price } from './actions.ts';
import { capital, count } from './dom.ts';
import type { Offer, Offers } from './offers.ts';
import type { Game, Placement, Spot, Tell } from './panel.ts';

/** "the First Fire", for the middle of a sentence. */
export const landmarkName = (kind: LandmarkKind): string => LANDMARKS[kind].name.replace(/^The /, 'the ');
const share = (l: Landmark): number => Math.floor(l.progress * 100);
/** Landmarks that a nation has the age for and nobody has finished. */
const open = (world: World, player: number): LandmarkKind[] => { const age = capitalOf(world, player)?.age ?? 0; return openLandmarks().filter(k => LANDMARKS[k].age <= age && !world.landmarks.some(l => l.kind === k && l.progress >= 1)); };
const mineNow = (world: World, player: number): Landmark | undefined => world.landmarks.find(l => l.owner === player && l.progress < 1);
/** What rivals have of it so far, the nearest to the end. */
function rival(world: World, kind: LandmarkKind, me: number): string {
  const l = world.landmarks.filter(l => l.kind === kind && l.owner !== me).sort((a, b) => b.progress - a.progress)[0];
  return l ? `. ${world.players[l.owner].name} has ${share(l)}% of it` : '';
}

/** The town that a landmark at this point would belong to: the nearest one that takes orders. */
const townAt = ({ world, me }: Game, at: Spot): Town | undefined => world.towns.filter(t => t.owner === me && !t.free && t.captor === null).sort((a, b) => dist(a.x, a.z, at.x, at.z) - dist(b.x, b.z, at.x, at.z))[0];
/** Metres between two of the places shown. */
const STEP = 16;
/** Good ground round all your towns, so that nobody has to search for it. */
function spots(game: Game): Spot[] {
  const { map } = game.world, wide = mapWidth(map), out: Spot[] = [];
  for (let x = STEP; x < wide; x += STEP) for (let z = STEP; z < wide; z += STEP) {
    if (game.world.land[cellOf(map, x, z)] !== game.me + 1) continue;
    const t = townAt(game, { x, z });
    if (t && landmarkSite(game.world, game.ctx, t, x, z) === null) out.push({ x, z });
  }
  return out;
}
const place = (kind: LandmarkKind, game: Game): Placement => ({
  name: kind, size: SITE.radius + 1, ask: `Choose where ${landmarkName(kind)} will stand`, ready: 'This is a good place. Click to begin', spots: spots(game),
  body(at, game) { const t = townAt(game, at); return t ? { type: 'build-landmark', townId: t.id, kind, x: Math.round(at.x), z: Math.round(at.z) } : null; },
});

/** The list shows this many, the newest first. The rest stand behind one more click. */
const SHOWN = 5;
export const landmarks: Offers = (game, on) => {
  const { world, me } = game, rising = mineNow(world, me), out: Offer[] = [];
  if (on.type === 'nation' && rising) {
    const stopped = burners(world, rising).length > 0;
    out.push({ id: 'landmark-rising', card: true, label: `Landmark: ${landmarkName(rising.kind)}`, about: `${share(rising)}% built. ${stopped ? 'Work has stopped. Drive the enemy away' : `${LANDMARKS[rising.kind].does}. Only one nation can build it${rival(world, rising.kind, me)}`}`, part: rising.progress, does: () => game.renderer.look(rising.x, rising.z) });
  }
  if (on.type !== 'town') return out;
  const kinds = open(world, me).reverse(), listing = game.menu === 'landmark' || game.menu === 'old-landmarks', many = kinds.length > SHOWN + 1, { goods } = world.players[me];
  if (listing) {
    for (const kind of !many ? kinds : game.menu === 'landmark' ? kinds.slice(0, SHOWN) : kinds.slice(SHOWN)) {
      const l = LANDMARKS[kind], never = !rising ? undefined : rising.kind === kind ? `${share(rising)}% built` : `One at a time. You are raising ${landmarkName(rising.kind)}`;
      out.push({ id: `landmark-${kind}`, card: true, label: l.name, cost: capital(price(l.cost)), about: `${l.does}${rival(world, kind, me)}`, never, wait: lacks(goods, l.cost) ?? undefined, does: () => {
        if (never) { game.tell(rising?.kind === kind ? `${l.name} is rising already` : never, { bad: true }); return; }
        const p = place(kind, game);
        if (!p.spots?.length) { game.tell('None of your towns has open ground for a landmark. Hold more land first', { bad: true }); return; }
        game.placing = p; game.renderer.zoomTo(400);
      } });
    }
    if (many) { const old = game.menu === 'landmark'; out.push({ id: 'landmark-more', card: true, label: old ? 'Older landmarks' : 'Newer landmarks', about: old ? `${capital(count(kinds.length - SHOWN))} more that nobody has finished` : 'Back to those of the latest ages', does: () => { game.menu = old ? 'old-landmarks' : 'landmark'; } }); }
  }
  if (kinds.length && (game.menu === 'none' || listing)) out.push({ id: 'landmark', label: 'Landmark', about: 'A great work that changes a rule. Only one nation can finish each, and everyone sees it rise', does: () => { game.cutTown = null; game.menu = listing ? 'none' : 'landmark'; } });
  return out;
};

/** What it does, told of somebody else: "their companies lose a fifth less nerve". */
const theirs = (kind: LandmarkKind): string => { const s = LANDMARKS[kind].does.replace(/\byour\b/gi, 'their').replace(/\byou\b/g, 'they'); return s.charAt(0).toLowerCase() + s.slice(1); };
/** All there is to say about one that is picked. */
export function landmarkAbout({ world, me }: Game, l: Landmark): string {
  const mine = l.owner === me, left = Math.ceil((l.health / LANDMARKS[l.kind].health) * 100), who = world.players[l.owner].name;
  return [mine ? 'Yours' : `Of ${who}`, l.progress < 1 && `${share(l)}% built`, burners(world, l).length ? `Burning, ${left}% left` : left < 100 && `${left}% whole`, mine ? LANDMARKS[l.kind].does : `It serves them alone: ${theirs(l.kind)}`].filter(Boolean).join('. ');
}

/** What stands over a landmark, for every nation. */
export function landmarkLabel(world: World, l: Landmark): { text: string; trouble: boolean } {
  const { name, health } = LANDMARKS[l.kind], trouble = burners(world, l).length > 0;
  return { text: trouble ? `${name} burns, ${Math.ceil((l.health / health) * 100)}% left` : l.progress < 1 ? `${name}, ${share(l)}%` : name, trouble };
}

type Say = (text: string, more?: Tell) => void;
/** Seconds between two alarms about the same fire. */
const AGAIN = 30;
export class LandmarkNews {
  private readonly warned = new Map<number, number>();
  update(game: Game, say: Say): void {
    const { world, me } = game;
    for (const l of world.landmarks) if (l.owner === me && burners(world, l).length && world.tick - (this.warned.get(l.id) ?? -1e9) > AGAIN * 10) { this.warned.set(l.id, world.tick); say(`Enemies are burning ${landmarkName(l.kind)}`, { bad: true, at: { x: l.x, z: l.z } }); }
  }

  events(events: readonly SimEvent[], { world, me }: Game, say: Say): void {
    const who = (p: number): string => world.players[p].name;
    for (const e of events) switch (e.type) {
      case 'landmark-started': say(e.owner === me ? `Work on ${landmarkName(e.kind)} has begun` : `${who(e.owner)} has begun ${landmarkName(e.kind)}. Finish it first${atPeace(world, e.owner, me) ? ' if you want it yourself' : ', or burn it down'}`, { at: { x: e.x, z: e.z } }); break;
      case 'landmark-finished': { const l = world.landmarks.find(l => l.id === e.landmarkId); if (l) say(l.owner === me ? `You have finished ${landmarkName(l.kind)}. ${LANDMARKS[l.kind].does}` : `${who(l.owner)} has finished ${landmarkName(l.kind)}. It serves them alone: ${theirs(l.kind)}`, { at: { x: l.x, z: l.z } }); break; }
      case 'landmark-lost': {
        const at: Spot = { x: e.x, z: e.z }, mine = e.owner === me;
        // Whoever holds the finished one gave the rest up by finishing it.
        if (e.by === null) say(mine ? `You have lost ${landmarkName(e.kind)}` : `${LANDMARKS[e.kind].name} of ${who(e.owner)} is gone`, { bad: mine, at });
        else if (mine && e.by !== me) say(`Your work on ${landmarkName(e.kind)} is pulled down. You get ${price(refund(e.kind))} back`, { at });
        break;
      }
    }
  }
}
