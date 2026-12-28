/** The book: everything a player may want to look up, made from the same numbers and words as the game itself. */
import { AGES } from '../sim/data/ages.ts';
import { BALANCE } from '../sim/data/balance.ts';
import { BUILDINGS } from '../sim/data/buildings.ts';
import { FORKS, IDEAS, type IdeaKind } from '../sim/data/ideas.ts';
import { LANDMARKS, openLandmarks } from '../sim/data/landmarks.ts';
import { PEOPLES } from '../sim/data/peoples.ts';
import { RARES_DATA } from '../sim/data/rares.ts';
import { FORMS, unitAt, UNITS } from '../sim/data/units.ts';
import { GIFT_KINDS, RARES, UNIT_KINDS, type Age, type BuildingKind, type UnitKind } from '../sim/types.ts';
import { price } from './actions.ts';
import { button, capital, el } from './dom.ts';
import { buildingHint, unitHint } from './hints.ts';
import { ACTIONS, keyOf, type Action } from './keys.ts';
import { LESSONS, lessonText, viewShares } from './lessons.ts';
import { OPEN_PEOPLES } from './setup.ts';

const entry = (name: string, more: string, ...lines: (string | null)[]): HTMLElement => el('div', 'entry', el('h3', '', name, more ? el('small', '', more) : null), ...lines.filter(l => l).map(l => el('p', '', l)));
const shut = (text: string): string => `${text}.`;

const basics = (): HTMLElement[] => [
  entry('Build upward', '', 'Build a town, bury three of its buildings in a Turning, and the next age stands on top. Each one you bury leaves a gift for the rest of the match. The deeper your roots, the stronger you are, and the more a rival can take from you.'),
  entry('Goods', '', 'Your people work by themselves. You choose what to build. Only what is in your capital can be spent, so goods from other towns count once a cart, a train or a ship has brought them. A full road holds them back: add a lane.'),
  entry('People', '', `Soldiers are your own farmers. A town grows while there is grain and room, ${BALANCE.houseHomes} for each house. Send companies home when the fighting is over, and they farm again.`),
  entry('Armies', '', 'Outside your land they eat what they carry, about three minutes of it, and bread carts bring more. A line is strong in front and weak from the side and behind. High ground helps. A company that loses its nerve runs, long before it is dead.'),
  entry('Towns under attack', '', 'Townspeople throw stones from the wall. Siege crews and guns break it. The people of a town hold its square too, one for every four of them, or for every two while the bell rings. With twice as many soldiers in it as the town has to hold it, you take the town in 12 seconds, and then keeps it, strips it for its gifts or sets it free.'),
  entry('Below ground', '', 'Scholars read what you buried and bring back ideas. Miners dig under an enemy town and break its gifts. When you hear them under your own, dig to meet them.'),
  entry('Planned work', '', 'What you cannot pay for yet goes on the list at the left and starts by itself. Hold Shift to put work at the end of the list, or an order after the others.'),
  entry('Ways to win', '', `Hold every rival’s first capital for ${BALANCE.victory.conquestSeconds / 60} minutes, or own ${viewShares()} for ${BALANCE.victory.longViewSeconds / 60}. In a match of seven ages that second way opens in the ${AGES[6].name}, and there is a third: keep all eighteen gifts whole under your capital for ${BALANCE.victory.deepRootsSeconds / 60} minutes. Late in a match the land it takes goes down with every minute, and in the Chronicle it starts higher and goes down from the beginning. Rivals shows what it takes now.`),
];

function controls(): HTMLElement[] {
  const pair = (a: Action, b: Action): string => `${keyOf(a)}, ${keyOf(b)}`, shown = new Set<Action>(['up', 'down', 'left', 'right', 'spinLeft', 'spinRight', 'cut', 'pause', 'faster', 'slower', 'home', 'next', 'army', 'idle', 'alarm', 'point', 'send', 'buttons', 'sight', 'closer', 'further']);
  const table = (rows: [string, string][]): HTMLElement => { const t = el('table'); for (const [k, v] of rows) t.append(el('tr', '', el('td', '', k), el('td', '', v))); return t; };
  return [
    table([
      ['Left click or drag', 'Pick a town, a road or companies. Double-click picks every company of that kind'],
      ['Right click', 'March, attack an enemy, or guard a friend. Drag to choose which way to face'],
      ['Shift', 'Add to what is picked. With an order: do it after the others. With a building or company: put it at the end of the planned work'],
      ['Ctrl + 1 to 9', 'Name a group. 1 to 9 picks it, and again goes there'],
      [`${keyOf('up')}${keyOf('left')}${keyOf('down')}${keyOf('right')}, arrows, edges`, `Move the view. The wheel, or ${pair('closer', 'further')}, goes closer and further. ${pair('spinLeft', 'spinRight')} turn it`],
      [`Hold ${keyOf('cut')}`, 'Cut the ground open'],
      [keyOf('alarm'), 'Go to the last alarm. Again goes to the one before it'],
      [pair('home', 'next'), 'Your capital, your next town'],
      [pair('army', 'idle'), 'Every company, the next company with nothing to do'],
      ['Small map', 'Click to look there. Right-click sends the picked companies'],
      [`${keyOf('buttons')}, arrows, Enter`, 'Reach every button without a mouse. Esc goes back to the land'],
      [keyOf('sight'), 'Look at the next smoke or enemy, the nearest first'],
      [pair('point', 'send'), 'Without a mouse: click, or right-click, the middle of the view'],
      [`${keyOf('pause')}, Esc`, 'Pause. Esc first closes what is open'], [pair('slower', 'faster'), 'Slower, faster'],
    ]),
    table((Object.keys(ACTIONS) as Action[]).filter(a => !shown.has(a)).map(a => [keyOf(a), ACTIONS[a][0]])),
  ];
}

const ages = (): HTMLElement[] => AGES.map((a, i) => {
  const now = UNIT_KINDS.filter(k => UNITS[k].age === i && i > 0 || FORMS[k].some(f => f.since === i && f.name)).map(k => unitAt(k, i as Age).name), built = (Object.keys(BUILDINGS) as BuildingKind[]).filter(k => i > 0 && BUILDINGS[k].age === i).map(k => BUILDINGS[k].name), marks = openLandmarks().filter(k => LANDMARKS[k].age === i);
  return entry(a.name, i ? `${capital(price(a.cost))}, and ${a.people} people at home` : 'Where every match begins', a.change, built.length ? `Buildings: ${built.join(', ')}.` : null, now.length ? `Soldiers: ${now.join(', ')}.` : null, `Landmarks: ${marks.map(k => `${LANDMARKS[k].name} (${LANDMARKS[k].does.charAt(0).toLowerCase()}${LANDMARKS[k].does.slice(1)})`).join('. ')}.`);
});
const buildings = (): HTMLElement[] => (Object.keys(BUILDINGS) as BuildingKind[]).map(k => { const b = BUILDINGS[k]; return entry(b.name, `${capital(price(b.cost))}${b.age ? `. From the ${AGES[b.age].name}` : ''}`, shut(b.does), ...buildingHint(k).split('\n')); });
const companies = (): HTMLElement[] => UNIT_KINDS.map((k: UnitKind) => {
  const u = UNITS[k], names = FORMS[k].filter(f => f.name).map(f => `${f.name} in the ${AGES[f.since].name}`);
  return entry(u.name, `From the ${BUILDINGS[u.from].name.toLowerCase()}${u.age ? `, in the ${AGES[u.age].name}` : ''}. ${capital(price(u.cost))}`, u.does, ...unitHint(k, u.age, u.age).split('\n'), names.length ? `They become ${names.join(', ')}. Most later forms cost more.` : null);
});
const forks = (): HTMLElement[] => GIFT_KINDS.map(k => entry(BUILDINGS[k].name, 'One of each pair', ...FORKS[k].map(([a, b]) => { const say = (i: IdeaKind): string => `${IDEAS[i].name}: ${IDEAS[i].does.charAt(0).toLowerCase()}${IDEAS[i].does.slice(1)}`; return `${say(a)}. Or ${say(b).replace(/^./, c => c.toLowerCase())}.`; })));
const nations = (): HTMLElement[] => [...OPEN_PEOPLES.map(p => entry(PEOPLES[p].name, `Of ${PEOPLES[p].of}`, PEOPLES[p].way)), ...RARES.map(r => entry(RARES_DATA[r].name, 'Rare', shut(RARES_DATA[r].does)))];
const lessons = (): HTMLElement[] => LESSONS.map(l => entry(l.title, '', lessonText(l)));

const PAGES: readonly [string, () => HTMLElement[]][] = [['Basics', basics], ['Keys', controls], ['Ages', ages], ['Buildings', buildings], ['Companies', companies], ['Ideas', forks], ['Peoples and rare goods', nations], ['Lessons', lessons]];
let last = 0;

export function bookBox(): HTMLElement {
  const page = el('div', 'page'), tabs = PAGES.map(([name], i) => button(name, () => open(i))), row = el('div', 'tabs', ...tabs);
  const open = (i: number): void => { last = i; page.replaceChildren(...PAGES[i][1]()); page.classList.toggle('one', PAGES[i][0] === 'Keys'); page.scrollTop = 0; tabs.forEach((b, j) => { b.classList.toggle('quiet', i !== j); b.setAttribute('aria-pressed', String(i === j)); }); };
  // A page longer than the card is read with the keyboard too.
  page.tabIndex = 0;
  const box = el('div', 'full how book', el('div', 'card', el('h2', '', 'How to play'), row, page, el('div', 'row', button('Close', () => box.remove()))));
  open(last);
  return box;
}
