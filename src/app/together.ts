/** Playing together: the screens before a network match, and what goes with one while it runs. */
import '../ui/together.css';
import { VERSION } from './version.ts';
import { MAPS } from '../sim/mapgen/index.ts';
import { OPEN_MAPS } from '../ui/setup.ts';
import { desktop, type Desktop, type Found, type Way } from '../net/desktop.ts';
import { carryOn, Guest } from '../net/guest.ts';
import { Host, otherVersion, type Kept } from '../net/host.ts';
import { configFor, sides, taken } from '../net/room.ts';
import type { TurnSource } from '../net/turns.ts';
import { cleanLine, PORT, type Room, type Seat } from '../net/wire.ts';
import { TEAMS } from '../render/palette.ts';
import { PEOPLES } from '../sim/data/peoples.ts';
import { mapWidth, TICKS_PER_SECOND } from '../sim/geometry.ts';
import { landFor, WORLD_VERSION, type MatchConfig, type World } from '../sim/index.ts';
import type { Age, PeopleKind } from '../sim/types.ts';
import { button, el, setText } from '../ui/dom.ts';
import { paintLand } from '../ui/minimap.ts';
import type { Run, Screen, View } from './saves.ts';

/** Where a saved match left off, on the host's screen. */
export interface Sitting { run: Run; view: View; screen?: Screen }

/** What this needs from the rest of the program. */
export interface Stage {
  readonly ui: HTMLElement;
  /** Starts a match on screen in place of any other, and returns its world. */
  play(config: MatchConfig, options: { me: number; turns: TurnSource; world?: World; bots: boolean; company: Company | null; kept?: Sitting }): World;
  /** The world on screen, while a match is on. */
  world(): World | null;
  title(): void;
}

/** The others in a match: who they are to the pause menu and the end of a match. */
export interface Company {
  readonly hosting: boolean;
  /** Puts talk and waiting on the screen. Called after each start, which clears it. */
  dress(): void;
  /** What the pause menu offers besides the usual. `close` shuts the menu. */
  menu(close: () => void): HTMLElement[];
  /** Who plays each nation, '' for computers. The host's saves keep it, so that everyone finds their seat again. */
  names(): string[];
  /** Goes, and tells the others. */
  leave(): void;
}

/** Two copies can play together only when they run the same rules. */
const BUILD = `${VERSION}/${WORLD_VERSION}`;
const LENGTHS: { age: Age; name: string }[] = [{ age: 2, name: 'Short, three ages' }, { age: 6, name: 'Whole, all seven ages' }];
const LEVELS = { easy: 'Easy', calm: 'Calm', steady: 'Steady', fair: 'Fair', hard: 'Hard', fierce: 'Fierce' } as const;
const SEAT_KEY = 'oldground.seat', NAME_KEY = 'oldground.name', RETURN_MS = 3 * 3600_000;

const recall = (key: string): string => { try { return localStorage.getItem(key) ?? ''; } catch { return ''; } };
const keep = (key: string, value: string | null): void => { try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* It only saves some typing. */ } };
/** `playing` once the match had begun. Before that there is nothing to go back to. */
interface Ticket { address: string; token: string; at: number; playing: boolean }
function ticket(): Ticket | null {
  try { const t = JSON.parse(recall(SEAT_KEY)) as Ticket; return typeof t.address === 'string' && typeof t.token === 'string' && Date.now() - t.at < RETURN_MS ? t : null; } catch { return null; }
}

const forget = (address: string): void => { if (ticket()?.address === address) keep(SEAT_KEY, null); };

/** The game listens for keys on the whole window, so what is typed here must stay here. */
function field(label: string, value = '', most = 40): HTMLInputElement {
  const i = el('input'); i.value = value; i.maxLength = most; i.placeholder = label; i.setAttribute('aria-label', label); i.autocomplete = 'off'; i.spellcheck = false;
  i.addEventListener('keydown', e => e.stopPropagation());
  return i;
}
function choice<T extends string | number | boolean>(label: string, options: readonly (readonly [T, string])[], value: T, change: ((v: T) => void) | null): HTMLSelectElement {
  const s = el('select'); s.setAttribute('aria-label', label); s.disabled = !change;
  options.forEach(([v, name], i) => { const o = el('option', '', name); o.value = String(i); o.selected = v === value; s.append(o); });
  if (change) s.addEventListener('change', () => change(options[s.selectedIndex][0]));
  s.addEventListener('keydown', e => e.stopPropagation());
  return s;
}
/** Enter, but not the one that picks a word in Japanese or Chinese, and not a key held down. */
const entered = (e: KeyboardEvent): boolean => e.key === 'Enter' && !e.isComposing && !e.repeat;
/** Shows a card over everything, and keeps the keyboard out of the title menu behind it. */
function dialog(stage: Stage, label: string, card: HTMLElement): HTMLElement {
  const box = el('div', 'full', card);
  card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', label); card.tabIndex = -1;
  for (const m of document.querySelectorAll<HTMLElement>('.menu')) m.inert = true;
  stage.ui.append(box);
  if (!box.contains(document.activeElement)) card.focus({ preventScroll: true });
  return box;
}
const cloth = (player: number): string => `#${TEAMS[player].cloth.toString(16).padStart(6, '0')}`;
const chatLine = (from: string | null, text: string): HTMLElement => (from === null ? el('p', 'news-line', text) : el('p', '', el('b', '', `${from}: `), text));

let current: Party | null = null;

/** The first screen: host a match or join one. */
export function playTogether(stage: Stage, problem = '', typed = ''): void {
  current?.drop(); current = null;
  document.querySelector('.together')?.parentElement?.remove();
  const card = el('div', 'card together'), box = dialog(stage, 'Play together', card), wires = desktop();
  let looking = true, trying: Party | null = null;
  const back = button('Back', () => { looking = false; trying?.drop(); box.remove(); for (const m of document.querySelectorAll<HTMLElement>('.menu')) m.inert = false; }, 'plain');
  card.append(el('h2', '', 'Play together'));
  if (!wires) { card.append(el('p', '', 'Playing with others needs the desktop game, because a web page cannot host a match.'), el('div', 'foot-row', back)); return; }

  const name = field('Your name', recall(NAME_KEY), 20), address = field('Address, like 192.168.1.20', typed, 80), trouble = el('p', 'bad', problem), list = el('div', '', el('p', 'quiet', 'Looking…'));
  trouble.setAttribute('role', 'alert');
  const enter = (doing: string, go: (name: string) => Party): void => {
    if (trying) return;
    const n = cleanLine(name.value, 20);
    if (!n) { setText(trouble, 'First type a name the others will know you by.'); name.focus(); return; }
    keep(NAME_KEY, n); setText(trouble, doing); trouble.className = 'quiet';
    for (const b of card.querySelectorAll('button')) b.disabled = b !== back;
    looking = false;
    const party = trying = go(n);
    party.ready.then(() => { box.remove(); current = party; party.lobby(); }, (e: Error) => playTogether(stage, e.message, address.value));
  };
  const join = (to: string, token = ''): void => enter(`Connecting to ${to}…`, n => Party.join(stage, wires, n, to, token));
  const byAddress = (): void => { const to = address.value.trim(); if (to) join(to, ticket()?.address === to ? ticket()!.token : ''); else { setText(trouble, 'Type the address your host gave you.'); address.focus(); } };
  address.addEventListener('keydown', e => { if (entered(e)) byAddress(); });

  const old = ticket()?.playing ? ticket() : null;
  card.append(el('div', 'line', el('b', '', 'Your name'), name));
  if (old) card.append(el('div', 'line', button('Go back to your match', () => join(old.address, old.token)), el('span', 'quiet', `at ${old.address}. A computer is playing for you.`)));
  card.append(el('div', 'cols',
    el('div', '', el('h3', '', 'Host a match'), el('p', '', 'Your computer runs the match for up to eight. If Windows asks, let the game use your network.'), el('div', 'line', button('Host', () => enter('Opening your match…', n => Party.host(stage, wires, n)))), el('h3', '', 'Join by address'), el('div', 'line', address, button('Join', byAddress))),
    el('div', '', el('h3', '', 'On your network'), list)), trouble, el('div', 'foot-row', back));
  if (!name.value) name.focus();

  let drawn = '';
  const show = (found: Found[]): void => {
    found.sort((a, b) => (a.address < b.address ? -1 : 1));
    // Drawing again would pull a button away from under a click.
    const text = JSON.stringify(found);
    if (text === drawn) return;
    drawn = text;
    list.replaceChildren(...(found.length ? found.map(f => {
      const right = f.build === BUILD, full = f.players >= f.seats;
      const b = button('Join', () => join(f.address)); b.disabled = !right || full;
      return el('div', 'found', el('div', '', el('b', '', `${cleanLine(f.name, 20)}’s match `), el('span', '', right ? `${f.players} of ${f.seats} seats taken` : otherVersion(BUILD, f.build))), b);
    }) : [el('p', 'quiet', 'No matches yet. This list fills itself when someone nearby hosts one.')]));
  };
  void (async () => { while (looking && box.isConnected) { const found = await wires.find(); if (looking) show(found); await new Promise(r => setTimeout(r, 1500)); } })();
}

/** Opens the lobby of a saved network match. Everyone's seat waits for them. */
export function goOnTogether(stage: Stage, saved: Kept & Sitting): void {
  const wires = desktop();
  if (!wires) { playTogether(stage); return; }
  current?.drop();
  const party = Party.host(stage, wires, recall(NAME_KEY) || saved.names[0] || 'Host', saved);
  party.ready.then(() => { current = party; party.lobby(); }, (e: Error) => playTogether(stage, e.message));
}

const PICTURE = 256;
/** What to do about the internet, for someone who has never heard of a port. */
function wayIn(way: Way): (Node | string)[] {
  const strong = (t: string): HTMLElement => el('span', 'address', t);
  switch (way.state) {
    case 'open': return [el('p', '', 'Friends anywhere can join. Give them this address: ', strong(way.address)),
      el('p', 'quiet', way.proven ? 'We tried it, and it works. Give it only to people you want to play with.' : 'Your router has opened the way, but we cannot try it from inside your home. If a friend gets no answer, let Windows allow Old Ground on your network, on private and public ones.')];
    case 'shared': return [el('p', '', el('b', '', 'Nobody can reach this home from the internet. '), 'Your provider shares one address between several homes, and no setting of yours changes that.'),
      el('p', '', 'Let another friend host instead. If none of you can, a free program such as Tailscale or ZeroTier puts your computers on one private network, and the address it gives you works here.')];
    case 'offline': return [el('p', '', 'This computer does not seem to be on the internet. Check the connection, then try again.')];
    case 'shut': return [el('p', '', 'Your router did not open the way by itself. You can do it by hand, once, in about five minutes:'),
      el('ol', '', el('li', '', 'Open your router’s page: type ', strong(way.router ?? '192.168.1.1'), ' into a web browser. The password is often on a sticker under the router.'),
        el('li', '', 'Look for ', el('b', '', 'UPnP'), ' and turn it on, then press “Try again” here. That is all, if it works.'),
        el('li', '', 'If not, look for ', el('b', '', 'Port forwarding'), ', also called “Virtual server” or “NAT”. Add an entry: protocol ', strong('TCP'), ', port ', strong(String(way.port)), ' outside and inside, to the computer ', strong(way.own ?? 'you play on'), '. Save it.'),
        el('li', '', ...(way.address ? ['Give your friends this address: ', strong(way.address), '. It can change from day to day.'] : ['Search the web for “what is my IP”, and give your friends the number it shows.']))),
      el('p', 'quiet', 'Or let another friend host. Only the host needs any of this.')];
  }
}

/** This player's part in one network match, from the lobby to the end. */
class Party implements Company {
  readonly hosting: boolean;
  /** Settles when the lobby, or a match we came back to, is there. */
  ready: Promise<void> = Promise.resolve();
  private readonly stage: Stage;
  private readonly wires: Desktop;
  private host: Host | null = null;
  private guest: Guest | null = null;
  private addresses: string[] = [];
  private address = '';
  /** The world of our match. When another is on screen, the player has gone on to something else. */
  private world: World | null = null;
  private lastTick = -1;
  private movedAt = 0;
  private box: HTMLElement | null = null;
  private seats: HTMLElement | null = null;
  private readonly picture = el('canvas');
  private pictured = '';
  private painting = 0;
  private readonly foot = el('div');
  private readonly log = el('div', 'log');
  private readonly talk = el('div', 'talk');
  private readonly holdup = el('div', 'card holdup hidden');
  private heldSince = 0;
  private turns: TurnSource | null = null;
  private me = 0;
  private drawn = '';
  private closed = false;
  private readonly timer: ReturnType<typeof setInterval>;
  private readonly off = new AbortController();

  private constructor(stage: Stage, wires: Desktop, hosting: boolean) {
    this.stage = stage; this.wires = wires; this.hosting = hosting;
    this.log.setAttribute('aria-live', 'polite'); this.talk.setAttribute('aria-live', 'polite'); this.foot.setAttribute('aria-live', 'polite'); this.holdup.setAttribute('role', 'status');
    this.timer = setInterval(() => this.pulse(), 250);
    // Closing the window tells the others at once, so nobody waits for a line that is gone.
    addEventListener('pagehide', () => { this.host?.close('The host has closed the game'); this.guest?.close(); }, { signal: this.off.signal });
    addEventListener('keydown', e => { if (entered(e) && !e.altKey && this.turns && this.talk.isConnected && !document.querySelector('.full') && !(e.target instanceof HTMLElement && e.target.matches('button:focus-visible, input, select'))) { e.preventDefault(); this.type(); } }, { signal: this.off.signal });
  }

  static host(stage: Stage, wires: Desktop, name: string, saved?: Kept & Sitting): Party {
    const p = new Party(stage, wires, true);
    const host = p.host = new Host(name, BUILD, {
      changed: () => p.changed(), said: (from, text) => p.said(from, text),
      start: (config, me, world) => { wires.describe(p.beacon()); p.begin(me, host, () => { const w = stage.play(config, { me, turns: host, world, bots: true, company: p, kept: saved }); host.run(w); return w; }); },
    }, undefined, saved);
    p.ready = wires.host(p.beacon(), link => host.connect(link)).then(({ port, addresses }) => { p.addresses = addresses.map(a => (port === PORT ? a : `${a}:${port}`)); }, (e: Error) => { p.drop(); throw e; });
    return p;
  }

  static join(stage: Stage, wires: Desktop, name: string, address: string, token: string): Party {
    const p = new Party(stage, wires, false);
    p.address = address;
    const save = (t: string, playing: boolean): void => { token = t; keep(SEAT_KEY, JSON.stringify({ address, token: t, at: Date.now(), playing } satisfies Ticket)); };
    p.ready = new Promise((done, fail) => {
      p.guest = new Guest(name, BUILD, () => wires.join(address), {
        changed: () => { done(); p.changed(); }, said: (from, text) => p.said(from, text),
        token: t => save(t, ticket()?.token === t && !!ticket()?.playing),
        start: ({ config, me, turns, world }) => {
          if (p.elsewhere()) { p.drop(); return; }
          save(token, true);
          p.begin(me, turns, () => { const w = stage.play(config, { me, turns, world, bots: false, company: p }); turns.run(w); return w; });
        },
        lost: (reason, final) => { if (final) forget(address); if (p.turns) { p.lost(reason, final); return; } const shown = current === p; p.drop(); fail(new Error(reason)); if (shown) playTogether(stage, reason); },
      }, token);
    });
    return p;
  }

  // ------------------------------------------------------------------ before the match

  /** Shows the lobby, unless the match is on already because we came back to it. */
  lobby(): void {
    if (this.turns || this.closed) return;
    this.picture.width = this.picture.height = PICTURE;
    const card = el('div', 'card together lobby'), say = field('Say something to the others', '', 200);
    say.addEventListener('keydown', e => { if (entered(e) && say.value) { this.say(say.value); say.value = ''; } });
    card.append(el('h2', '', this.host ? this.room().saved === null ? 'Your match' : 'Your saved match' : `${this.room().seats[0].name}’s match`));
    if (this.host) card.append(el('p', '', 'Friends on your network see this match in their list. ', ...(this.addresses.length ? ['Or give them this address: ', el('span', 'address', this.addresses[0]), this.addresses.length > 1 ? ` (or ${this.addresses.slice(1).join(', ')})` : ''] : []), ' ', this.internet()));
    card.append(this.seats = el('div', 'seats'), this.log, el('div', 'line', say), this.foot);
    this.drawn = ''; this.box = dialog(this.stage, 'Lobby', card); this.changed();
  }

  /** The button that asks the router, and what came of it. */
  private internet(): HTMLElement {
    const says = el('div', 'wayin'), go = button('Friends over the internet', () => {
      go.disabled = true; says.replaceChildren(el('p', 'quiet', 'Asking your router to let friends in. This takes a few seconds…'));
      if (!says.isConnected) this.seats?.before(says);
      void this.wires.open().then(way => { says.replaceChildren(...wayIn(way), button('Hide', () => says.remove(), 'plain small')); setText(go, way.state === 'open' ? 'Check again' : 'Try again'); go.disabled = false; },
        () => { says.replaceChildren(el('p', '', 'That did not work. Try again in a moment.')); go.disabled = false; });
    }, 'plain small');
    says.setAttribute('role', 'status');
    go.title = 'For friends who are not on your home network';
    return go;
  }

  private room(): Room { return this.host?.room ?? this.guest!.room!; }
  private mine(): number { return this.host ? 0 : this.guest!.seat; }

  private changed(): void {
    if (this.host && !this.closed) this.wires.describe(this.beacon());
    if (!this.seats || this.turns || this.closed) return;
    // Pings change all the time. Drawing everything again would shut an open list, or pull a button away from under a click.
    const room = this.room(), text = JSON.stringify([{ ...room, seats: room.seats.map(s => ({ ...s, ping: 0 })) }, this.mine()]);
    if (text === this.drawn) { this.showPings(room); return; }
    this.drawn = text;
    // By name and not by place, because seats that fill up add controls above this one.
    const parts = [this.seats, this.foot], name = (e: Element | null): string => e?.getAttribute('aria-label') ?? (e instanceof HTMLButtonElement ? e.dataset.key ?? e.textContent ?? '' : '');
    const focused = parts.some(p => p.contains(document.activeElement)) ? name(document.activeElement) : '';
    this.seats.replaceChildren(this.setup(room), el('div', '', this.table(room), ...this.sets(room)));
    this.paint(room);
    this.foot.replaceChildren(this.buttons(room));
    this.showPings(room);
    if (focused) parts.flatMap(p => [...p.querySelectorAll<HTMLElement>('select, button')]).find(e => name(e) === focused)?.focus({ preventScroll: true });
  }

  private showPings(room: Room): void {
    for (const e of this.seats!.querySelectorAll<HTMLElement>('[data-ping]')) { const { ping } = room.seats[Number(e.dataset.ping)]; setText(e, ping ? `${ping} ms` : ''); }
  }

  private setup(room: Room): HTMLElement {
    const { host } = this, free = host && room.saved === null ? host : null;
    const land = el(free ? 'button' : 'div', 'landview', this.picture, free && el('span', '', 'Another land'));
    if (free) { land.title = 'Shows another land of this kind. Everyone sees it'; land.setAttribute('aria-label', 'Another land'); land.addEventListener('click', () => free.setMatch({ seed: crypto.getRandomValues(new Uint32Array(1))[0] % 1e9 })); }
    const minutes = Math.floor((room.saved ?? 0) / TICKS_PER_SECOND / 60);
    return el('div', 'match', land, el('p', 'quiet', 'You start at the square.'), room.saved !== null && el('p', '', minutes ? `The match goes on ${minutes} minute${minutes > 1 ? 's' : ''} in.` : 'The match goes on from its first minute.'),
      choice('Map', OPEN_MAPS.map(m => [m, MAPS[m].name] as const), room.map, free && (map => free.setMatch({ map }))),
      choice('Length', LENGTHS.map(l => [l.age, l.name] as const), room.maxAge, free && (maxAge => free.setMatch({ maxAge }))),
      choice('Peoples', [[false, 'Each in its own way'], [true, 'All play alike']] as const, room.alike, free && (alike => free.setMatch({ alike }))));
  }

  /** The land everyone will play on. A large one takes a moment to make, so the rest of the lobby comes first. */
  private paint(room: Room): void {
    const config = configFor(room), inside = room.seats.map(s => (room.saved === null ? taken(s) : s.kind !== 'closed')), me = inside.slice(0, this.mine()).filter(Boolean).length;
    const key = JSON.stringify([config.map, config.seed, config.maxAge, config.peoples, config.players.map(p => [p.people, p.team]), me]);
    if (key === this.pictured) return;
    this.pictured = key; clearTimeout(this.painting);
    this.painting = window.setTimeout(() => {
      let id = 1;
      const { map } = landFor(config, () => id++), g = this.picture.getContext('2d')!, k = PICTURE / mapWidth(map), at = map.starts[me];
      g.drawImage(paintLand(map), 0, 0, PICTURE, PICTURE);
      for (const [r, paint] of [[9, '#f7edd6'], [6, cloth(me)]] as const) { g.fillStyle = paint; g.fillRect(at.x * k - r, at.z * k - r, r * 2, r * 2); }
    }, 60);
  }

  private table(room: Room): HTMLElement {
    const { host, guest } = this, mine = this.mine(), saved = room.saved !== null;
    const table = el('table', '', el('tr', '', ...['', 'Seat', 'People', 'Team', ''].map(h => el('th', '', h))));
    let player = 0;
    room.seats.forEach((s, i) => {
      if (saved && s.kind === 'closed') return;
      const inside = taken(s) || saved, dot = el('span', 'dot');
      if (inside) dot.style.background = cloth(player++);
      const own = i === mine, edit = !saved && (own || (!!host && s.kind === 'computer'));
      const change = (patch: { people?: PeopleKind | 'any'; team?: number }): void => { if (host) host.setSeat(i, patch); else guest!.choose({ team: patch.team, people: patch.people === 'any' ? undefined : patch.people }); };
      const kinds: (readonly [Seat['kind'], string])[] = saved ? [['open', s.kept ? `Waiting for ${s.kept}` : 'Open to a friend'], ['computer', s.kept ? `Computer, until ${s.kept} comes` : 'Computer']] : [['open', 'Open'], ['computer', 'Computer'], ['closed', 'Closed']];
      const who = s.kind === 'human' ? el('b', '', s.name, own ? ' (you)' : '') : host ? choice(`Seat ${i + 1}`, kinds, s.kind, kind => host.setSeat(i, { kind })) : el('span', 'quiet', kinds.find(k => k[0] === s.kind)![1]);
      const peoples: (readonly [PeopleKind | 'any', string])[] = Object.entries(PEOPLES).map(([k, p]) => [k as PeopleKind, `${p.name}, of ${p.of}`] as const);
      if (s.kind === 'computer') peoples.unshift(['any', 'Any people']);
      table.append(el('tr', '', el('td', '', dot), el('td', '', who),
        el('td', '', inside && !room.alike && choice(`People of seat ${i + 1}`, peoples, s.people, edit ? people => change({ people }) : null)),
        el('td', '', inside && choice(`Team of seat ${i + 1}`, room.seats.map((_, t) => [t, `Team ${t + 1}`] as const), s.team, edit || (host && !saved) ? team => change({ team }) : null)),
        el('td', 'state', ...(guest && saved && s.kind === 'open' ? [button('Sit here', () => guest.choose({ move: i }), 'plain')] : this.state(s, i)))));
    });
    return table;
  }

  /** For the host: settles many seats at once. */
  private sets(room: Room): HTMLElement[] {
    const { host } = this;
    if (!host || room.saved !== null) return [];
    const each = (seats: (s: Seat, i: number) => Parameters<Host['setSeat']>[1] | null): void => room.seats.map(seats).forEach((patch, i) => { if (patch) host.setSeat(i, patch); });
    const teams = (two: boolean) => (): void => { const t = sides(room, two); each((_, i) => ({ team: t[i] })); }, computers = room.seats.some(s => s.kind === 'computer');
    return [el('div', 'sets', button('Each alone', teams(false), 'plain small'), button('Two sides', teams(true), 'plain small'),
      ...(computers ? (Object.keys(LEVELS) as (keyof typeof LEVELS)[]).map(d => button(`All ${LEVELS[d].toLowerCase()}`, () => each(s => (s.kind === 'computer' ? { difficulty: d } : null)), 'plain small')) : []))];
  }

  private state(s: Seat, i: number): (Node | string)[] {
    const { host } = this;
    if (s.kind === 'computer') return [choice(`Skill of seat ${i + 1}`, Object.entries(LEVELS) as [keyof typeof LEVELS, string][], s.difficulty, host && this.room().saved === null ? (difficulty => host.setSeat(i, { difficulty })) : null)];
    if (s.kind !== 'human') return [];
    if (i === 0) return [el('span', 'quiet', 'Host')];
    const ping = el('span', 'quiet ping'); ping.dataset.ping = String(i);
    const out: (Node | string)[] = [s.ready ? el('span', 'yes', 'Ready') : el('span', 'quiet', 'Not ready'), ping];
    if (host) { const b = button('×', () => host.setSeat(i, { kind: 'open' }), 'plain'); b.style.cssText = 'padding:2px 9px;margin-left:8px'; b.title = `Send ${s.name} out`; b.setAttribute('aria-label', b.title); out.push(b); }
    return out;
  }

  private buttons(room: Room): HTMLElement {
    const { host, guest } = this, leave = button('Leave', () => { this.leave(); playTogether(this.stage); }, 'plain');
    if (host) {
      const problem = host.problem(), go = button('Start', () => { host.start(); });
      go.disabled = problem !== null;
      return el('div', 'foot-row', el('p', '', problem ?? 'Everyone is ready.'), leave, go);
    }
    const ready = room.seats[guest!.seat].ready, toggle = button(ready ? 'Not ready' : 'Ready', () => guest!.choose({ ready: !ready }));
    toggle.dataset.key = 'ready';
    return el('div', 'foot-row', el('p', '', ready ? 'The match begins when the host starts it.' : room.saved === null ? 'Choose your people and team, then say you are ready.' : 'If this is not your seat, take the right one. Then say you are ready.'), leave, toggle);
  }

  private beacon() {
    const seats = this.host!.room.seats, joinable = this.host!.phase === 'lobby';
    const players = seats.filter(s => s.kind === 'human' || s.kind === 'computer').length;
    return { name: seats[0].name, build: BUILD, players, seats: joinable ? seats.filter(s => s.kind !== 'closed').length : players };
  }

  // ------------------------------------------------------------------ during the match

  private begin(me: number, turns: TurnSource, play: () => World): void {
    // Someone in the middle of a line goes on typing, and must not find their letters turned into orders.
    const typing = document.activeElement instanceof HTMLInputElement && (this.box?.contains(document.activeElement) || this.talk.contains(document.activeElement)) ? document.activeElement.value : null;
    this.box?.remove(); this.box = this.seats = null;
    this.me = me; this.turns = turns; this.heldSince = 0; this.lastTick = -1;
    this.world = play();
    if (typing !== null) this.type(typing);
  }
  private elsewhere(): boolean { return !!this.world && this.stage.world() !== this.world; }

  dress(): void { this.stage.ui.append(this.talk, this.holdup); }

  menu(close: () => void): HTMLElement[] {
    const paused = this.turns?.waiting?.()?.startsWith('Paused') ?? false;
    return [button(paused ? 'Resume for everyone' : 'Pause for everyone', () => { this.turns?.pause?.(!paused); close(); }), ...this.without(close)];
  }
  /** The match slows down or stops for whoever is slowest. The host may put an end to that. */
  private without(close: () => void): HTMLElement[] {
    const { host } = this, seat = host?.slowest() ?? -1;
    return host && seat > 0 ? [button(`Go on without ${host.room.seats[seat].name}`, () => { host.kick(seat); close(); }, 'quiet')] : [];
  }
  names(): string[] { return this.host?.names() ?? []; }

  private pulse(): void {
    this.host?.pulse(); this.guest?.pulse();
    const now = performance.now(), { world } = this;
    if (world && world.tick !== this.lastTick) { this.lastTick = world.tick; this.movedAt = now; }
    const why = !this.turns || world?.outcome || this.elsewhere() ? null : this.turns.waiting?.() ?? (this.guest && now - this.movedAt > 1500 ? 'Waiting for the host' : null);
    if (!why) this.heldSince = 0; else this.heldSince ||= now;
    // A short stop is only a hiccup, and a card that flashes is worse.
    const show = !!why && now - this.heldSince > 700;
    this.holdup.classList.toggle('hidden', !show);
    if (show) setText(this.holdup, why);
  }

  private say(text: string): void { if (this.host) this.host.say(text); else this.guest?.say(text); }
  private said(from: string | null, text: string): void {
    this.log.append(chatLine(from, text));
    while (this.log.childElementCount > 100) this.log.firstChild!.remove();
    this.log.scrollTop = this.log.scrollHeight;
    if (!this.turns) return;
    const line = chatLine(from, text);
    this.talk.append(line); setTimeout(() => line.remove(), 12_000);
    while (this.talk.querySelectorAll('p').length > 6) this.talk.querySelector('p')!.remove();
  }
  private type(text = ''): void {
    const i = field('Say to everyone', text, 200);
    i.addEventListener('keydown', e => { if (entered(e) && i.value) this.say(i.value); if (entered(e) || e.key === 'Escape') i.blur(); });
    i.addEventListener('blur', () => i.remove());
    this.talk.append(i); i.focus();
  }

  /** The host is gone in the middle of a match, or we are. */
  private lost(reason: string, final: boolean): void {
    const { me, world } = this, elsewhere = this.elsewhere(), saved = ticket();
    this.drop();
    if (!world || world.outcome || elsewhere) return;
    const again = !final && saved && button('Try again', () => { box.remove(); this.stage.title(); playTogether(this.stage); });
    const title = final ? 'You are on your own now' : 'The connection is gone';
    const box = dialog(this.stage, title, el('div', 'card', el('h2', '', title), el('p', '', `${reason}. You can play on from here with computers in the others’ places.`),
      el('div', 'row', again, button('Play on alone', () => { box.remove(); this.stage.play(world.config, { me, turns: carryOn(world, me), world, bots: true, company: null }); }), button('Title', () => { box.remove(); this.stage.title(); }))));
  }

  leave(): void {
    // Nothing to come back to: the match has not begun, is over, or has no place for us.
    if (!this.world || this.world.outcome || !this.world.players[this.me].alive) forget(this.address);
    this.drop();
  }

  /** Lets go of everything. Safe to call twice. */
  drop(): void {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.timer); clearTimeout(this.painting); this.off.abort();
    this.host?.close(); this.guest?.close();
    if (this.host) this.wires.stop();
    this.box?.remove(); this.talk.remove(); this.holdup.remove();
    if (current === this) current = null;
  }
}
