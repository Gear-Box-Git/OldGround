/** The cards for opening saves, for settings, and for when a match breaks. */
import { AGES } from '../sim/data/ages.ts';
import { TICKS_PER_SECOND } from '../sim/geometry.ts';
import { QUALITIES, type Quality } from '../render/quality.ts';
import { button, el } from '../ui/dom.ts';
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

export function settingsBox(settings: Settings, changed: () => void): HTMLElement {
  const picks = QUALITIES.map(q => {
    const b = button('', () => { settings.quality = q; writeSettings(settings); mark(); changed(); }, 'choice');
    b.append(el('b', '', WORDS[q][0]), WORDS[q][1]);
    return b;
  });
  const mark = (): void => picks.forEach((b, i) => b.classList.toggle('on', QUALITIES[i] === settings.quality));
  mark();
  const box = el('div', 'full how', el('div', 'card', el('h2', '', 'Settings'), el('h3', '', 'Picture'), el('div', 'picks', ...picks),
    el('div', 'row', DESKTOP && button('Show error reports', openReports), button('Close', () => box.remove()))));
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
