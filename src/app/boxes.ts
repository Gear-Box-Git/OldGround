/** The cards for opening saves, for settings, and for when a match breaks. */
import { AGES } from '../sim/data/ages.ts';
import { TICKS_PER_SECOND } from '../sim/geometry.ts';
import { QUALITIES, type Quality } from '../render/quality.ts';
import { button, el } from '../ui/dom.ts';
import { ACTIONS, bind, keyOf, keys, loadKeys, type Action } from '../ui/keys.ts';
import { clothsOf, type Colours } from '../render/palette.ts';
import { TEXT_SIZES } from '../ui/scale.ts';
import { DESKTOP, openReports, reports, sendUrl } from './crash.ts';
import { problem, type About, type Saves } from './saves.ts';
import { writeSettings, type Settings } from './settings.ts';

const minutes = (ticks: number): string => { const m = Math.floor(ticks / TICKS_PER_SECOND / 60), s = Math.floor(ticks / TICKS_PER_SECOND) % 60; return `${m}:${String(s).padStart(2, '0')}`; };
const when = (at: number): string => new Date(at).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function row(a: About, open: () => void, remove: (() => void) | null): HTMLElement {
  const friends = a.screen?.together?.slice(1).filter(n => n) ?? [], bad = problem(a), b = button('', open, 'choice');
  b.append(el('b', '', `${a.town}, ${AGES[a.age]?.name ?? 'unknown age'}`), `${a.chronicle ? `Match ${a.chronicle.match} of a Chronicle. ` : ''}${minutes(a.tick)} into the match against ${a.rivals.join(', ')}. ${friends.length ? `Played together with ${friends.join(', ')}. ` : ''}${a.kind === 'auto' ? 'Kept by itself' : 'Saved by you'}, ${when(a.at)}`);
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
  const again = (): HTMLElement => { const b = button('Teach me again', () => { settings.learned = []; settings.lessons = true; writeSettings(settings); b.textContent = 'From the next match on'; b.disabled = true; }, 'quiet'); return b; };
  const swatches = (which: Settings['colours']): HTMLElement[] => clothsOf(which).map(c => { const e = el('i'); e.style.background = `#${c.toString(16).padStart(6, '0')}`; return e; }), hues = el('div', 'hues', ...swatches(settings.colours));
  const box = el('div', 'full how', el('div', 'card', el('h2', '', 'Settings'),
    el('h3', '', 'Picture'), picks(QUALITIES.map(q => [q, ...WORDS[q]] as [Quality, string, string]), () => settings.quality, set('quality')),
    el('h3', '', 'Size of words and buttons'), picks(TEXT_SIZES.map((t, i) => [t, ['Small', 'Usual', 'Large', 'Largest'][i], ''] as [number, string, string]), () => settings.text, set('text'), 'picks four'),
    el('div', 'halves', el('div', '', el('h3', '', 'Colours of the nations'), picks([['painted', 'As painted', 'Eight colours that suit the land'], ['clear', 'Easy to tell apart', 'For eyes that mix up red and green, or blue and violet. From the next match on']], () => settings.colours, v => { set('colours')(v as Colours); hues.replaceChildren(...swatches(v as Colours)); }), hues),
      el('div', '', el('h3', '', 'Movement'), picks([[false, 'Usual', 'The view glides from place to place'], [true, 'Less', 'The view jumps, and signs on the screen keep still']], () => settings.still, set('still')))),
    el('div', 'halves', el('div', '', el('h3', '', 'Moving the view'), picks([[true, 'Edges and keys', 'The view also moves when the mouse touches the edge'], [false, 'Keys only', 'The edge of the screen does nothing']], () => settings.edge, set('edge'))),
    el('div', '', el('h3', '', 'Lessons in a match'), picks([[true, 'When something is new', 'Each comes once, when it first matters'], [false, 'None', 'The book under How to play has them all']], () => settings.lessons, set('lessons')))),
    el('div', 'row', button('Change keys', () => box.after(keysBox(settings))), DESKTOP && button('Show error reports', openReports), sendButton(), settings.learned.length > 0 && again(), button('Licences', () => box.after(licencesBox()), 'quiet'), button('Close', () => box.remove()))));
  return box;
}

/** What the game includes of other people's work, as their licences ask. The build writes the text. */
function licencesBox(): HTMLElement {
  const text = el('pre', 'licences', ''), box = el('div', 'full how', el('div', 'card', el('h2', '', 'Licences'), text, el('div', 'row', button('Close', () => box.remove()))));
  void fetch('licences.txt').then(r => (r.ok ? r.text() : Promise.reject(new Error()))).then(t => { text.textContent = t; }, () => { text.textContent = 'The text is only in the finished game.'; });
  return box;
}

/** Click an action, then press its new key. */
function keysBox(settings: Settings): HTMLElement {
  const list = el('div', 'keys'), note = el('p', '', 'Pick an action, then press its new key.'), off = new AbortController();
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

/** Opens the last report on the game's page, or nothing when there is none. */
const sendButton = (): HTMLButtonElement | null => {
  const last = reports()[0], b = last ? button('Send the report', () => { window.open(sendUrl(last), '_blank', 'noopener'); }) : null;
  if (b) b.title = 'Opens the page of the game in your browser with the report filled in. You see it before you send it, and everyone can read it there.';
  return b;
};

/** The match itself failed. Offers its saves, newest first. */
export function brokenBox(saves: About[], open: (a: About) => void, leave: () => void): HTMLElement {
  const good = saves.filter(a => !problem(a)).slice(0, 3);
  const box = el('div', 'full', el('div', 'card', el('h2', '', 'The match has stopped'),
    el('p', '', good.length ? 'Something went wrong inside the game, and a report was written on this machine. Go on from one of these. If the newest stops again, try an older one.' : 'Something went wrong inside the game before the first save. A report was written on this machine.'),
    el('div', 'saves', ...good.map(a => row(a, () => { box.remove(); open(a); }, null))), el('div', 'row', sendButton(), button('Title', () => { box.remove(); leave(); }))));
  return box;
}
