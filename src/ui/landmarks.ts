/** Choosing a landmark and its place, and following the race for each. */
import { LANDMARKS, openLandmarks, SITE, type LandmarkKind } from '../sim/data/landmarks.ts';
import { capitalOf } from '../sim/geometry.ts';
import { dist } from '../sim/core/dmath.ts';
import { burners } from '../sim/systems/landmarks.ts';
import type { SimEvent } from '../sim/index.ts';
import type { Landmark, World } from '../sim/types.ts';
import { price } from './actions.ts';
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

const place = (kind: LandmarkKind): Placement => ({
  name: kind, size: SITE.radius + 1, ask: `Choose where ${landmarkName(kind)} will stand`, ready: 'This is a good place. Click to begin',
  // It belongs to the nearest town that takes orders.
  body(at, { world, me }) {
    const t = world.towns.filter(t => t.owner === me && !t.free && t.captor === null).sort((a, b) => dist(a.x, a.z, at.x, at.z) - dist(b.x, b.z, at.x, at.z))[0];
    return t ? { type: 'build-landmark', townId: t.id, kind, x: Math.round(at.x), z: Math.round(at.z) } : null;
  },
});

export const landmarks: Offers = (game, on) => {
  const { world, me } = game, rising = mineNow(world, me), out: Offer[] = [];
  if (on.type === 'nation' && rising) out.push({ id: 'landmark-rising', card: true, label: `Landmark: ${landmarkName(rising.kind)}`, about: `${share(rising)}% built. ${LANDMARKS[rising.kind].does}. Only one nation can build it${rival(world, rising.kind, me)}`, part: rising.progress, does: () => game.renderer.look(rising.x, rising.z) });
  if (on.type !== 'town') return out;
  const kinds = open(world, me);
  if (game.menu === 'landmark') for (const kind of kinds) {
    const l = LANDMARKS[kind], own = rising?.kind === kind;
    out.push({ id: `landmark-${kind}`, card: true, label: `${l.name}, ${price(l.cost)}`, about: `${own ? `${share(rising)}% built. ` : ''}${l.does}${rival(world, kind, me)}`, does: () => {
      if (rising) { game.tell(own ? `${l.name} is rising already` : `One at a time. You are raising ${landmarkName(rising.kind)}`, { bad: true }); return; }
      game.placing = place(kind); game.renderer.zoomTo(240);
    } });
  }
  if (kinds.length && (game.menu === 'none' || game.menu === 'landmark')) out.push({ id: 'landmark', label: 'Landmark', about: 'A great work that changes a rule. Only one nation can finish each, and everyone sees it rise', does: () => { game.cutTown = null; game.menu = game.menu === 'landmark' ? 'none' : 'landmark'; } });
  return out;
};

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
      case 'landmark-started': say(e.owner === me ? `Work on ${landmarkName(e.kind)} has begun` : `${who(e.owner)} has begun ${landmarkName(e.kind)}. Finish it first, or burn it down`, { at: { x: e.x, z: e.z } }); break;
      case 'landmark-finished': { const l = world.landmarks.find(l => l.id === e.landmarkId); if (l) say(`${l.owner === me ? 'You have' : `${who(l.owner)} has`} finished ${landmarkName(l.kind)}. ${LANDMARKS[l.kind].does}`, { at: { x: l.x, z: l.z } }); break; }
      case 'landmark-lost': {
        const at: Spot = { x: e.x, z: e.z }, mine = e.owner === me;
        // Whoever holds the finished one gave the rest up by finishing it.
        if (e.by === null) say(mine ? `You have lost ${landmarkName(e.kind)}` : `${LANDMARKS[e.kind].name} of ${who(e.owner)} is gone`, { bad: mine, at });
        else if (mine && e.by !== me) say(`${who(e.by)} was first. You get half the price of ${landmarkName(e.kind)} back`, { bad: true, at });
        break;
      }
    }
  }
}
