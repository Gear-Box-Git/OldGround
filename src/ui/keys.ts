/** What each key does. Players can change every one of them in the settings. */
export const ACTIONS = {
  up: ['Look up', 'KeyW'], down: ['Look down', 'KeyS'], left: ['Look left', 'KeyA'], right: ['Look right', 'KeyD'],
  spinLeft: ['Turn the view left', 'KeyQ'], spinRight: ['Turn the view right', 'KeyE'],
  cut: ['Cut the ground open (hold)', 'Space'], alarm: ['Go to the last alarm', 'KeyZ'],
  home: ['Your capital', 'KeyH'], next: ['Next town', 'Tab'], towns: ['All your towns', 'Comma'], army: ['Pick every company', 'KeyF'], idle: ['Next company with nothing to do', 'KeyI'],
  build: ['Build', 'KeyB'], muster: ['Call up', 'KeyR'], turn: ['Turn to the next age', 'KeyT'], found: ['Found a town', 'KeyN'], lane: ['Add a lane', 'KeyL'],
  charge: ['Charge', 'KeyC'], halt: ['Halt', 'KeyX'], shape: ['Change formation', 'KeyV'], guard: ['Guard the carts', 'KeyG'], dismiss: ['Send home', 'KeyJ'], drop: ['Drop the last order', 'Backspace'],
  study: ['Study', 'KeyU'], landmark: ['Landmark', 'KeyM'], bell: ['Ring the bell', 'KeyK'], refit: ['Refit', 'KeyY'], rivals: ['Rivals', 'KeyO'],
  sight: ['Look at the next smoke or enemy', 'Semicolon'], closer: ['Go closer', 'PageUp'], further: ['Go further away', 'PageDown'],
  point: ['Click the middle of the view', 'Period'], send: ['Right-click the middle of the view', 'Slash'], buttons: ['Walk the buttons with the arrows', 'Quote'],
  pause: ['Pause', 'KeyP'], faster: ['Faster', 'Equal'], slower: ['Slower', 'Minus'],
} as const satisfies Record<string, readonly [string, string]>;
export type Action = keyof typeof ACTIONS;
export type KeyMap = Record<Action, string>;
const ALL = Object.keys(ACTIONS) as Action[];

/** Keys the game keeps for itself, so nobody can lock themselves out. */
const FIXED = /^(Escape|Enter|F\d+|Digit\d|Shift.*|Control.*|Alt.*|Meta.*|Arrow.*)$/;

export const defaults = (): KeyMap => Object.fromEntries(ALL.map(a => [a, ACTIONS[a][1]])) as KeyMap;
const map = defaults();

/** Takes over saved keys. Anything odd in them falls back to the usual key. */
export function loadKeys(saved: unknown): void {
  Object.assign(map, defaults());
  if (typeof saved !== 'object' || saved === null) return;
  for (const a of ALL) { const code = (saved as Record<string, unknown>)[a]; if (typeof code === 'string' && !FIXED.test(code)) map[a] = code; }
  // Whoever chose keys before an action came along keeps them, and the new action takes one that is free.
  const chosen = new Set(ALL.filter(a => typeof (saved as Record<string, unknown>)[a] === 'string').map(a => map[a]));
  for (const a of ALL) if (typeof (saved as Record<string, unknown>)[a] !== 'string' && chosen.has(map[a])) { const free = Object.values(defaults()).find(k => !Object.values(map).includes(k)); if (free) map[a] = free; }
  // Two actions on one key would leave one of them dead.
  if (new Set(Object.values(map)).size !== ALL.length) Object.assign(map, defaults());
}
export const keys = (): Readonly<KeyMap> => map;
export const actionFor = (code: string): Action | undefined => ALL.find(a => map[a] === code);

/** Gives an action a new key. An action that had it takes the old one, so none is ever left without. */
export function bind(action: Action, code: string): boolean {
  if (FIXED.test(code)) return false;
  const other = actionFor(code);
  if (other) map[other] = map[action];
  map[action] = code;
  return true;
}

const NAMES: Record<string, string> = { Space: 'Space', PageUp: 'Page up', PageDown: 'Page down', Equal: '+', Minus: '-', Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backquote: '`' };
/** What this keyboard prints on each key. Codes name places on an American keyboard, and others differ. */
const printed = new Map<string, string>();
export async function readLayout(): Promise<void> {
  const board = (navigator as { keyboard?: { getLayoutMap?(): Promise<Iterable<[string, string]>> } }).keyboard;
  try { for (const [code, key] of await board?.getLayoutMap?.() ?? []) if (/^(Key|Bracket|Semicolon|Quote|Backslash|Comma|Period|Slash|Backquote)/.test(code) && key.trim()) printed.set(code, key.toUpperCase()); } catch { /* Then the usual names have to do. */ }
}
/** Signs too small to read by themselves. */
const SMALL: Record<string, string> = { ',': 'Comma', '.': 'Full stop', "'": 'Apostrophe', '/': 'Slash', ';': 'Semicolon', '-': 'Minus', '`': 'Backquote' };
export const keyName = (code: string): string => { const name = printed.get(code) ?? NAMES[code] ?? plain(code); return SMALL[name] ?? name; };
const plain = (code: string): string => code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Pad ');
export const keyOf = (action: Action): string => keyName(map[action]);
