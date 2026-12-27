/** Keeps the view on a cart or a ship until the player looks elsewhere. */
import type { Game, Panel } from './panel.ts';
import { el } from './dom.ts';

let following: { id: number; x: number; z: number } | null = null;
export const follows = (id: number): boolean => following?.id === id;
/** Goes after it, or lets go of it when the view is on it already. */
export function follow(game: Game, id: number): void {
  const c = follows(id) ? undefined : game.world.carts.find(c => c.id === id);
  following = null;
  if (!c) return;
  game.cutTown = null; game.renderer.look(c.x, c.z);
  following = { id, ...game.renderer.going() };
}

export class FollowPanel implements Panel {
  readonly root = el('div', 'hidden');
  constructor() { following = null; }
  frame(game: Game): void {
    if (!following) return;
    const { id, x, z } = following, c = game.world.carts.find(c => c.id === id), now = game.renderer.going();
    // Anything else that moved the view was the player's wish.
    if (!c || now.x !== x || now.z !== z) { following = null; return; }
    game.renderer.look(c.x, c.z); following = { id, ...game.renderer.going() };
  }
}
