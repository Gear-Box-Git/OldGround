/** Playing together: the screens before a network match, and what goes with one while it runs. */
import '../ui/together.css';
import { version } from '../../package.json';
import { desktop, type Desktop, type Found } from '../net/desktop.ts';
import { carryOn, Guest } from '../net/guest.ts';
import { Host } from '../net/host.ts';
import type { TurnSource } from '../net/turns.ts';
import { cleanLine, MAPS, PORT, type Room, type Seat } from '../net/wire.ts';
import { TEAMS } from '../render/palette.ts';
import { PEOPLES } from '../sim/data/peoples.ts';
import { WORLD_VERSION, type MatchConfig, type World } from '../sim/index.ts';
import type { Age, MapKind, PeopleKind } from '../sim/types.ts';
import { button, el, setText } from '../ui/dom.ts';

/** What this needs from the rest of the program. */
export interface Stage {
  readonly ui: HTMLElement;
  /** Starts a match on screen in place of any other, and returns its world. */
  play(config: MatchConfig, options: { me: number; turns: TurnSource; world?: World; bots: boolean; company: Company | null }): World;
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
  /** Goes, and tells the others. */
  leave(): void;
}

/** Two copies can play together only when they run the same rules. */
const BUILD = `${version}/${WORLD_VERSION}`;
const MAP_NAMES: Record<MapKind, string> = { 'two-rivers': 'Two Rivers', 'broken-ridge': 'The Broken Ridge', 'seven-ruins': 'Seven Ruins' };
/** The full match joins the list when all seven ages can be played. */
const LENGTHS: { age: Age; name: string }[] = [{ age: 2, name: 'Short, three ages' }];
const LEVELS = { easy: 'Easy', fair: 'Fair', hard: 'Hard' } as const;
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
function choice<T extends string | number>(label: string, options: readonly (readonly [T, string])[], value: T, change: ((v: T) => void) | null): HTMLSelectElement {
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
      return el('div', 'found', el('div', '', el('b', '', `${cleanLine(f.name, 20)}’s match `), el('span', '', right ? `${f.players} of ${f.seats} seats taken` : 'another version of the game')), b);
    }) : [el('p', 'quiet', 'No matches yet. This list fills itself when someone nearby hosts one.')]));
  };
  void (async () => { while (looking && box.isConnected) { const found = await wires.find(); if (looking) show(found); await new Promise(r => setTimeout(r, 1500)); } })();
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

  static host(stage: Stage, wires: Desktop, name: string): Party {
    const p = new Party(stage, wires, true);
    const host = p.host = new Host(name, BUILD, {
      changed: () => p.changed(), said: (from, text) => p.said(from, text),
      start: (config, me) => { wires.describe(p.beacon()); p.begin(me, host, () => { const w = stage.play(config, { me, turns: host, bots: true, company: p }); host.run(w); return w; }); },
    });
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
    const card = el('div', 'card together lobby'), say = field('Say something to the others', '', 200);
    say.addEventListener('keydown', e => { if (entered(e) && say.value) { this.say(say.value); say.value = ''; } });
    card.append(el('h2', '', this.host ? 'Your match' : `${this.room().seats[0].name}’s match`));
    if (this.host) card.append(el('p', '', 'Friends on your network see this match in their list. ', ...(this.addresses.length ? ['Or give them this address: ', el('span', 'address', this.addresses[0]), this.addresses.length > 1 ? ` (or ${this.addresses.slice(1).join(', ')})` : ''] : [])));
    card.append(this.seats = el('div', 'seats'), this.log, el('div', 'line', say), this.foot);
    this.drawn = ''; this.box = dialog(this.stage, 'Lobby', card); this.changed();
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
    this.seats.replaceChildren(this.setup(room), this.table(room));
    this.foot.replaceChildren(this.buttons(room));
    this.showPings(room);
    if (focused) parts.flatMap(p => [...p.querySelectorAll<HTMLElement>('select, button')]).find(e => name(e) === focused)?.focus({ preventScroll: true });
  }

  private showPings(room: Room): void {
    for (const e of this.seats!.querySelectorAll<HTMLElement>('[data-ping]')) { const { ping } = room.seats[Number(e.dataset.ping)]; setText(e, ping ? `${ping} ms` : ''); }
  }

  private setup(room: Room): HTMLElement {
    const { host } = this;
    return el('div', 'line', el('b', '', 'Map'), choice('Map', MAPS.map(m => [m, MAP_NAMES[m]] as const), room.map, host && (map => host.setMatch({ map }))),
      el('b', '', 'Length'), LENGTHS.length > 1 ? choice('Length', LENGTHS.map(l => [l.age, l.name] as const), room.maxAge, host && (maxAge => host.setMatch({ maxAge }))) : el('span', '', LENGTHS[0].name));
  }

  private table(room: Room): HTMLElement {
    const { host, guest } = this, mine = this.mine();
    const table = el('table', '', el('tr', '', ...['', 'Seat', 'People', 'Team', ''].map(h => el('th', '', h))));
    let player = 0;
    room.seats.forEach((s, i) => {
      const taken = s.kind === 'human' || s.kind === 'computer', dot = el('span', 'dot');
      if (taken) dot.style.background = `#${TEAMS[player++].cloth.toString(16).padStart(6, '0')}`;
      const own = i === mine, edit = own || (!!host && s.kind === 'computer');
      const change = (patch: { people?: PeopleKind; team?: number }): void => { if (host) host.setSeat(i, patch); else guest!.choose(patch); };
      const kinds = [['open', 'Open'], ['computer', 'Computer'], ['closed', 'Closed']] as const;
      const who = s.kind === 'human' ? el('b', '', s.name, own ? ' (you)' : '') : host ? choice(`Seat ${i + 1}`, kinds, s.kind, kind => host.setSeat(i, { kind })) : el('span', 'quiet', kinds.find(k => k[0] === s.kind)![1]);
      table.append(el('tr', '', el('td', '', dot), el('td', '', who),
        el('td', '', taken && choice(`People of seat ${i + 1}`, Object.entries(PEOPLES).map(([k, p]) => [k as PeopleKind, `${p.name}, of ${p.of}`] as const), s.people, edit ? people => change({ people }) : null)),
        el('td', '', taken && choice(`Team of seat ${i + 1}`, room.seats.map((_, t) => [t, `Team ${t + 1}`] as const), s.team, edit || host ? team => change({ team }) : null)),
        el('td', 'state', ...this.state(s, i))));
    });
    return table;
  }

  private state(s: Seat, i: number): (Node | string)[] {
    const { host } = this;
    if (s.kind === 'computer') return [choice(`Skill of seat ${i + 1}`, Object.entries(LEVELS) as [keyof typeof LEVELS, string][], s.difficulty, host && (difficulty => host.setSeat(i, { difficulty })))];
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
      const problem = host.problem(), go = button('Start', () => { host.start(crypto.getRandomValues(new Uint32Array(1))[0] % 1e9); });
      go.disabled = problem !== null;
      return el('div', 'foot-row', el('p', '', problem ?? 'Everyone is ready.'), leave, go);
    }
    const ready = room.seats[guest!.seat].ready, toggle = button(ready ? 'Not ready' : 'Ready', () => guest!.choose({ ready: !ready }));
    toggle.dataset.key = 'ready';
    return el('div', 'foot-row', el('p', '', ready ? 'The match begins when the host starts it.' : 'Choose your people and team, then say you are ready.'), leave, toggle);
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
    return [button(paused ? 'Resume for everyone' : 'Pause for everyone', () => { this.turns?.pause?.(!paused); close(); })];
  }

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
    clearInterval(this.timer); this.off.abort();
    this.host?.close(); this.guest?.close();
    if (this.host) this.wires.stop();
    this.box?.remove(); this.talk.remove(); this.holdup.remove();
    if (current === this) current = null;
  }
}
