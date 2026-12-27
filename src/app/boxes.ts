/** The cards for opening saves, for settings, and for when a match breaks. */
import { AGES } from '../sim/data/ages.ts';
import { TICKS_PER_SECOND } from '../sim/geometry.ts';
import { QUALITIES, type Quality } from '../render/quality.ts';
import { button, el } from '../ui/dom.ts';
import { ACTIONS, bind, keyOf, keys, loadKeys, type Action } from '../ui/keys.ts';
import { TEXT_SIZES } from '../ui/scale.ts';
import { DESKTOP, openReports } from './crash.ts';
import { problem, type About, type Saves } from './saves.ts';
import { writeSettings, type Settings } from './settings.ts';

const minutes = (ticks: number): string => { const m = Math.floor(ticks / TICKS_PER_SECOND / 60), s = Math.floor(ticks / TICKS_PER_SECOND) % 60; return `${m}:${String(s).padStart(2, '0')}`; };
const when = (at: number): string => new Date(at).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function row(a: About, open: () => void, remove: (() => void) | null): HTMLElement {
  const bad = problem(a), b = button('', open, 'choice');
  b.append(el('b', '', `${a.town}, ${AGES[a.age]?.name ?? 'unknown age'}`), `${minutes(a.tick)} into the match against ${a.rivals.join(', ')}. ${a.kind === 'auto' ? 'Kept by itself' : 'Saved by you'}, ${when(a.at)}`);
  if (bad) { b.disabled = true; b.append(el('br'), bad); }
  return el('div', 'save', b, remove && button('Remove', remove));
}

export async function savesBox(saves: Saves, lasting: boolean, open: (a: About) => void, changed: () => void): Promise<HTMLElement> {
  let removed = false;
  const list = el('div', 'saves'), box = el('div', 'full how', el('div', 'card', el('h2', '', 'Your saved matches'), !lasting && el('p', '', 'This browser does not let the game keep anything, so these are lost when the window closes.'), list,
    el('div', 'row', button('Close', () => { box.remove(); if (removed) changed(); }))));
  const fill = async (): Promise<void> => {
    const all = await saves.list();
    list.replaceChildren(...all.map(a => row(a, () => { box.remove(); open(a); }, () => { removed = true; void saves.remove(a.id).then(fill); })));
    if (!all.length) list.append(el('p', '', 'Nothing here yet. The game saves by itself every 15 seconds while you play.'));
  };
  await fill();
  return box;
}

const WORDS: Record<Quality, [string, string]> = {
  auto: ['Let the game choose', 'Starts fine, and draws less when the machine cannot keep up'],
  high: ['Fine', 'Every detail, for a good graphics card'],
  medium: ['Balanced', 'A little less sharp, for most laptops'],
  low: ['Fast', 'No shadows and a softer picture, for a small laptop'],
};

/** One row of cards where exactly one is on. */
function picks<T>(options: readonly [T, string, string][], now: () => T, choose: (v: T) => void, cls = 'picks'): HTMLElement {
  const all = options.map(([v, name, about]) => { const b = button('', () => { choose(v); mark(); }, 'choice'); b.append(el('b', '', name), about); return b; });
  const mark = (): void => all.forEach((b, i) => { const on = options[i][0] === now(); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  mark();
  return el('div', cls, ...all);
}

export function settingsBox(settings: Settings, changed: () => void): HTMLElement {
  const set = <K extends keyof Settings>(key: K) => (v: Settings[K]): void => { settings[key] = v; writeSettings(settings); changed(); };
  const box = el('div', 'full how', el('div', 'card', el('h2', '', 'Settings'),
    el('h3', '', 'Picture'), picks(QUALITIES.map(q => [q, ...WORDS[q]] as [Quality, string, string]), () => settings.quality, set('quality')),
    el('h3', '', 'Size of words and buttons'), picks(TEXT_SIZES.map((t, i) => [t, ['Small', 'Usual', 'Large', 'Largest'][i], ''] as [number, string, string]), () => settings.text, set('text'), 'picks four'),
    el('h3', '', 'Moving the view'), picks([[true, 'Edges and keys', 'The view also moves when the mouse touches the edge'], [false, 'Keys only', 'The edge of the screen does nothing']], () => settings.edge, set('edge')),
    el('div', 'row', button('Change keys', () => box.after(keysBox(settings))), DESKTOP && button('Show error reports', openReports), button('Close', () => box.remove()))));
  return box;
}

/** Click an action, then press its new key. */
function keysBox(settings: Settings): HTMLElement {
  const list = el('div', 'keys'), note = el('p', '', 'Click an action, then press its new key.'), off = new AbortController();
  let waiting: Action | null = null;
  const fill = (): void => list.replaceChildren(...(Object.keys(ACTIONS) as Action[]).map(a => {
    const b = el('button', `choice small${a === waiting ? ' on' : ''}`, el('span', '', ACTIONS[a][0]), el('kbd', '', a === waiting ? '...' : keyOf(a)));
    b.addEventListener('click', () => { waiting = a; fill(); });
    return b;
  }));
  const keep = (): void => { settings.keys = { ...keys() }; writeSettings(settings); fill(); };
  const close = (): void => { off.abort(); box.remove(); };
  // First in line, so that the key being chosen does nothing else.
  addEventListener('keydown', e => {
    if (!waiting) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.code === 'Escape') { waiting = null; fill(); return; }
    if (!bind(waiting, e.code)) { note.textContent = 'The game needs that key for itself. Press another.'; return; }
    note.textContent = `${ACTIONS[waiting][0]} is on ${keyOf(waiting)} now.`; waiting = null; keep();
  }, { capture: true, signal: off.signal });
  const box = el('div', 'full how', el('div', 'card', el('h2', '', 'Keys'), note, list, el('div', 'row', button('Usual keys', () => { waiting = null; loadKeys(null); keep(); }), button('Close', close))));
  // However the card is closed, stop listening.
  new MutationObserver((_, o) => { if (!box.isConnected) { off.abort(); o.disconnect(); } }).observe(document.getElementById('ui')!, { childList: true });
  fill();
  return box;
}

export function howBox(): HTMLElement {
  const pair = (a: Action, b: Action): string => `${keyOf(a)}, ${keyOf(b)}`;
  const rows: [string, string][] = [
    ['Left click or drag', 'Pick a town, a road or companies. Double-click picks every company of that kind'],
    ['Right click', 'March, attack an enemy, or guard a friend. Drag to choose which way to face'],
    ['Shift', 'Add to what is picked. With an order: do it after the others. With a building or company: put it at the end of the planned work'],
    [keyOf('drop'), 'Drop the last order that waits'],
    [`${keyOf('up')}${keyOf('left')}${keyOf('down')}${keyOf('right')}, arrows, edges`, `Move. The wheel goes closer. ${pair('spinLeft', 'spinRight')} turn`],
    [`Hold ${keyOf('cut')}`, 'Cut the ground open'],
    [keyOf('alarm'), 'Go to the last alarm'],
    [pair('home', 'next'), 'Your capital, your next town'],
    [pair('army', 'idle'), 'Every company, companies with nothing to do'],
    ['Ctrl + 1 to 9', 'Name a group. 1 to 9 picks it, and again goes there'],
    [`${keyOf('pause')}, Esc`, 'Pause'],
  ];
  const table = el('table'); for (const [k, v] of rows) table.append(el('tr', '', el('td', '', k), el('td', '', v)));
  const box = el('div', 'full how', el('div', 'card', el('h2', '', 'How to play'), el('p', '', 'Build a town, bury it, and build a better one on top. Goods from other towns count only when carts bring them to your capital. Armies need bread from a road behind them. Send scholars down to what you buried, and keep one of the two ideas they find. Race for the landmarks, for only one nation can finish each. Send someone to an old mound and settle it, and everything buried there is yours. A lookout makes what it sees your land. Found a town near salt, amber, horses, dye or oil, and your people work it. Win by holding every rival capital, or by owning most of the land. Click Rivals at the top right to see how near everyone is, and to make pacts.'), table, el('div', 'row', button('Close', () => box.remove()))));
  return box;
}

/** The match itself failed. Offers its saves, newest first. */
export function brokenBox(saves: About[], open: (a: About) => void, leave: () => void): HTMLElement {
  const good = saves.filter(a => !problem(a)).slice(0, 3);
  const box = el('div', 'full', el('div', 'card', el('h2', '', 'The match has stopped'),
    el('p', '', good.length ? 'Something went wrong inside the game, and a report was written on this machine. Go on from one of these. If the newest stops again, try an older one.' : 'Something went wrong inside the game before the first save. A report was written on this machine.'),
    el('div', 'saves', ...good.map(a => row(a, () => { box.remove(); open(a); }, null))), el('div', 'row', button('Title', () => { box.remove(); leave(); }))));
  return box;
}
