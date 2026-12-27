/** Sending scholars down, and the choice between the two ideas they bring up. */
import { GIFTS } from '../sim/data/buildings.ts';
import { IDEAS, STUDY } from '../sim/data/ideas.ts';
import { TICKS_PER_SECOND } from '../sim/geometry.ts';
import { nextFork, studyAt, studyTicks } from '../sim/systems/study.ts';
import type { BuriedBuilding, GiftKind, Town, World } from '../sim/types.ts';
import { count } from './dom.ts';
import type { Offer, Offers } from './offers.ts';
import type { Game, Tell } from './panel.ts';

interface Room { b: BuriedBuilding; layer: number; slot: number }
/** Rooms of a town that can still teach its owner something, one of each kind, the oldest first. */
function toRead(world: World, t: Town): Room[] {
  const seen = new Set<GiftKind>();
  return t.layers.flatMap((l, layer) => l.buried.map((b, slot) => ({ b, layer, slot }))).filter(({ b, layer, slot }) => {
    if (b.broken || b.studied || studyAt(t, layer, slot) || seen.has(b.kind) || !nextFork(world, t.owner, b.kind)) return false;
    seen.add(b.kind); return true;
  });
}
const old = (b: BuriedBuilding): string => `the old ${GIFTS[b.kind].name.toLowerCase()}`;
const time = (ticks: number): string => `${Math.ceil(ticks / TICKS_PER_SECOND)} s`;

export const study: Offers = (game, on) => {
  const { world, me } = game, out: Offer[] = [], choice = world.players[me].pendingIdeas[0];
  if (on.type !== 'nation' && on.type !== 'town') return out;
  if (choice && game.menu === 'none') {
    const more = world.players[me].pendingIdeas.length - 1;
    out.push({ id: 'study-complete', card: true, label: 'Study complete', about: `Choose one idea. The other is lost for this match${more ? `. ${more === 1 ? 'One more choice waits' : `${count(more)} more choices wait`}` : ''}`, does: () => open(game, choice.townId) });
    for (const idea of choice.options) out.push({ id: `idea-${idea}`, card: true, label: IDEAS[idea].name, about: IDEAS[idea].does, does: { type: 'choose-idea', townId: choice.townId, idea } });
    return out;
  }
  if (on.type !== 'town' || game.menu !== 'none') return out;
  const t = on.town, rooms = toRead(world, t), cut = game.cutTown === t.id;
  if (cut) for (const { b, layer, slot } of rooms) {
    const [one, two] = nextFork(world, me, b.kind)!;
    out.push({ id: `study-${layer}-${slot}`, card: true, label: `Read ${old(b)}`, about: `${IDEAS[one].name} or ${IDEAS[two].name}, in ${time(studyTicks(world, me))}`, does: { type: 'study', townId: t.id, layer, slot } });
  }
  if (rooms.length || t.studies.length) out.push({ id: 'study', label: cut ? 'Close the ground' : 'Study', about: cut ? 'Covers the mound again' : `Sends ${count(STUDY.scholars)} people down to a buried building. They come back with two ideas, and you keep one`, does: () => { if (cut) game.cutTown = null; else open(game, t.id); } });
  return out;
};

/** Selects a town and cuts the ground open under it. */
function open(game: Game, townId: number): void {
  const t = game.world.towns.find(t => t.id === townId && t.owner === game.me);
  if (!t) return;
  game.menu = 'none'; game.placing = null; game.renderer.look(t.x, t.z); game.select([t.id]); game.cutTown = t.id;
}

/** What stands over a buried room in the cut. */
export function roomLabel(t: Town, layer: number, slot: number, b: BuriedBuilding): { text: string; cls: string } {
  const now = studyAt(t, layer, slot), name = GIFTS[b.kind].name;
  return b.broken ? { text: `${name}, lost`, cls: 'red' } : now ? { text: `Scholars in ${old(b)}, ${time(now.ticksLeft)}`, cls: 'dark' } : { text: b.studied ? `${name}, read` : name, cls: 'dark' };
}

/** Seconds between two reminders that a choice waits. */
const AGAIN = 45;
/** Tells the player of a finished study, and again for as long as nobody chooses. */
export class StudyNews {
  private said = -1e9;
  private many = 0;
  update(game: Game, say: (text: string, more?: Tell) => void): void {
    const { pendingIdeas: wait } = game.world.players[game.me], { tick } = game.world, first = wait[0];
    if (first && (wait.length > this.many || tick - this.said > AGAIN * TICKS_PER_SECOND)) {
      const t = game.world.towns.find(t => t.id === first.townId);
      this.said = tick;
      say(`${wait.length > this.many ? 'Your scholars are back' : 'An idea still waits'}: ${IDEAS[first.options[0]].name} or ${IDEAS[first.options[1]].name}?`, { at: t && { x: t.x, z: t.z }, then: () => { game.menu = 'none'; game.placing = null; if (t && t.owner === game.me) open(game, t.id); else game.select([]); } });
    }
    this.many = wait.length;
  }
}
