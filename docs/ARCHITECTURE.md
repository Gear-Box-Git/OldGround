# How Old Ground is put together

```
 people, bots, network, replay            src/ui  src/ai  src/net
          │ commands                         ▲
          ▼                                  │ reads
   TurnSource ──► step(world, commands) ──► world ──► src/render
                        │                    ▲
                        └── events ──────────┴──► screen and speakers
```

One rule holds it together: **commands go in, events come out, and nothing else touches the world.** The simulation has no idea that a screen, a mouse or a network exists.

| Folder | What | May import |
| --- | --- | --- |
| `src/sim` | The whole game as plain data and functions. Ten ticks a second | only itself |
| `src/ai` | Computer opponents | `sim` |
| `src/net` | Where commands come from: this machine, a recording, other machines | `sim` |
| `src/render` | three.js. One layer for each part of the picture | `sim` |
| `src/ui` | Panels in HTML and CSS | `sim`, `render` |
| `src/audio` | Sound and music, driven by events | `sim` |
| `src/campaign` | The Chronicle: what carries over from match to match | `sim` |
| `src/app` | The match loop, input and screens. Joins the rest | everything |
| `electron` | The desktop window | nothing in `src` |
| `tools` | Matches without a screen, pictures, benchmarks | everything |

## The contract

These files are shared by every area. Change them only in a small pull request of their own titled `contract: ...`, and say who is affected:

- `src/sim/types.ts`: the world
- `src/sim/commands.ts`: commands, handlers and events
- `src/sim/systems/index.ts`: the systems and their order
- `src/sim/systems/system.ts`, `src/sim/geometry.ts`, `src/sim/index.ts`
- `src/sim/effects.ts` and `src/sim/data/effects.ts`: how anything changes a number for one nation
- `src/render/view.ts`, `src/ui/panel.ts`, `src/ui/offers.ts`, `src/net/turns.ts`
- `src/campaign/types.ts`: the Chronicle between two matches, and `ChronicleRules`

Adding a field, a command or an event is cheap. Changing what one means is not.

## Rules for the simulation

1. **Same bits everywhere.** Use `+ - * /`, `Math.sqrt`, `floor`, `min`, `max` and `abs`. Never `Math.sin`, `cos`, `atan2`, `pow`, `hypot`, `random` or dates: `core/dmath.ts` and `core/rng.ts` have replacements. A test enforces this.
2. **The world is plain data.** Numbers, strings, booleans, arrays, plain objects, `Uint8Array`, `Float32Array`. Refer to other things by id. That is what makes saves, replays, hashes and joining a match again work for nothing.
3. **The cache is only a cache.** Anything in `ctx.cache` must be rebuildable from the world alone.
4. **Order must not matter by accident.** When two things act on each other, work out both results first and then apply them.
5. **`check` never changes the world.** The interface calls it many times a second to grey out buttons. It returns the reason in words a player can read.
6. Numbers live in `src/sim/data`, not in systems.

Units are metres, seconds and people. +x is east, +z is south, and models face +z.

## How stage 2 plugs in

- **Changing a number for a nation.** Peoples, ideas, landmarks and rare goods list `effects`: a stat and what it is multiplied by. The system that owns the number asks `boost(world, player, stat)`, or `boosts(world, stat)` once per tick inside a loop over companies. Nobody writes `if (people === 'keth')` in a system. `tests/foundations.test.ts` fails when a stat is promised and nobody reads it. Stats that still wait for their area are on its `WAITING` list: take yours off when you read it.
- **When a people is itself.** Only in matches with `MatchConfig.peoples`. Without it all four play alike, so the first match, the lessons and the tests stay as they are. `boost` knows about it. A rule that follows from `Town.folk` has to ask.
- **What a company is.** `kind` is its trade for the whole match and `gear` is the age of its weapons. Ask `unitOf(company)` for its numbers and `unitAt(kind, age)` for what a town would call up. `UNITS[kind]` is only the first form.
- **What does not work yet.** Units and buildings with `soon: true` are left out of the interface and refused by the rules. A command without a handler answers `NOT_YET`, and the interface hides its button. Finish the rules, take the flag away, and it appears.
- **How a town stands.** `folk` is the people who built it and never changes. Ask `stepsOf(town)` how high it stands, not `layers.length`: a town on wagons has layers and no height. Ask `plotPosition` where a plot is, because rafts lie on the water.
- **How goods travel.** A `Road` has a `way`: road, sea or rail. Its load, speed and gaps are in `data/ways.ts`, and `cartLoad`, `roadCapacity` and `laneCost` in `roads.ts` answer for all three.
- **Whatever flies is not on the ground.** Aircraft are companies, but they stand in no line, hold no land and storm no town. Ask `walks(company)` before anything that a body on the ground does: blocking, supply, capture, fires, finds. Ask `aloft(company)` in `systems/air.ts` whether one can be hit or can see. Their bread is their fuel.
- **Numbers of the later ages** stand in `data/later.ts`: the bell, pay, refits, factories, rails, guns against a mound, and aircraft.
- **Victory countdowns.** Each way to win has one function in `victory.ts` that says which teams are close to it now. Starting, stopping, telling everyone and winning are the same for all.
- **Friend, stranger or enemy.** Any pact is peace, but only an alliance shares gates, land and bread. Ask `atPeace` before anything that does harm: orders to attack, tunnels, fires, bombs. Ask `allied` before anything that friends share.
- **Ages in a match.** `MatchConfig.maxAge` is 2 in the matches we ship and 6 in the whole game. `npm run match -- 1 60 6` and `npm run balance -- --ages 6` play all seven.

## How stage 3 plugs in

```
 Chronicle ──matchFor──► MatchConfig ──createWorld──► world ──play──► world
     ▲                   (land, ruins, players[].setup)                │
     └──────────────────────── after ◄── Remains ◄──── remains ────────┘
```

- **A Chronicle is plain data and holds no world** (`src/campaign/types.ts`). It keeps towns, roads, ruins, veterans and chapters, so a story of seven evenings can outlive a version of the game that no longer opens old matches. It has a version of its own.
- **One land for all seven matches.** `MatchConfig.land` is a seed and the people that each starting place is shaped for. Nothing else decides its hills, rivers and pits: not who plays, how many, for how many ages, nor what stands on it. Ask `landFor` for it to draw the map between matches. The land is made with old mounds in place. The first match can leave `ruins` out and use them. From then on the Chronicle keeps the list and hands it in.
- **What stands before the match** comes through `Setup`: a capital anywhere on the land, more `towns` with their layers and buildings, `roads` and companies with their gear, and through `MatchConfig.ruins` and `pacts`. Give a town or a ruin its `baseHeight`, because it may stand where the land has a mound. A town settled on an old mound says so with `mound`.
- **Nations without a part in a match** keep their seat, so a nation has one number and one colour through all seven. `role: 'aside'` leaves its towns standing, at peace with all and out of every count. `role: 'away'` leaves nothing of it. Both have `alive: false`, so whoever asks for `alive` need not know about them. `MatchConfig.mapped` says that everyone knows the land from before.
- **What a match leaves** is read by `remains(world)`. It only reports. What of it counts, and what becomes of towns whose nation was not there, is for `ChronicleRules.after`.
- **`ChronicleRules`** is where rules and screens meet. The screens can be built on `sampleChronicle()` before the rules are there.
- **The map between matches** is drawn by `Slab` (`render/slab.ts`) from the world that `pictureOf` makes of a Chronicle. A town, ruin or road needs nothing more to be on it. Places on the map are shorter than on the land: ask `place`.
- **`MatchConfig.chronicle`** says which match of which story a world is, so a save finds its way back. The rules of the match never read it.
- **Chronicles are saved apart from matches**, in `DatabaseChronicles` (`app/saves.ts`). Clearing up automatic saves cannot reach them.
- **A new strength for computers** is a word in `DIFFICULTIES` (`sim/types.ts`) and a row in `LEVELS`. The compiler shows what else has to know it.

## Adding things

- **A button for a town, an army, a road or the nation:** a function in a file of your own that returns `Offer`s, listed in `OFFERS` in `src/ui/offers.ts`. An offer gives an order, or starts a `Placement` that waits for a click on the land. The dock draws it, greys it out and gives the reason.
- **A lesson:** an entry in `LESSONS` in `src/ui/lessons.ts`: when it first matters, when it is done, and what to point at. It appears in the book by itself.
- **A people to choose:** its name in `OPEN_PEOPLES` in `src/ui/setup.ts`, once its ways are built. The setup and the book follow. The network lobby lists all four already.
- **A key for an offer:** an action in `ui/keys.ts` and the offer's id in `OFFER_KEYS` in `ui/press.ts`.
- **Something computer opponents do:** one file in `src/ai` with a function that takes a `Mind`, listed in `PARTS` in `ai/index.ts`.
- **The land round the start of a people:** a function in `HOMES` in `src/sim/mapgen/homes.ts`.
- **The look of a people's towns:** an `AgeStyle` in `FOLK_STYLES` in `src/render/models/town.ts`. Ages left out look like everyone else's.
- **Work that a store pays for** (`Work` in `types.ts`): add its command there instead of in `CommandBody`, then its price and what can never come of it in `systems/plans.ts`, and players can plan it.
- **A command:** add it to `CommandBody`, then give one system a handler. Two handlers for one command is an error at start-up.
- **A system:** one file in `src/sim/systems`, exported as a `System`, listed in `systems/index.ts`.
- **An age's look:** one file in `src/render/models/ages` that fills in `AgeStyle`, listed in `STYLES`.
- **Part of the picture:** one file in `src/render/layers` that implements `Layer`.
- **A panel:** one file in `src/ui` that implements `Panel`.
- **A form of a company:** its numbers in `FORMS` (`sim/data/units.ts`), its look in `render/looks.ts`, its model in `render/models/{troops,vehicles,ships,aircraft}.ts` and its voice in `gunfire` (`audio/ears.ts`). `npm run shots -- war-bell war-engine war-flight war-signal coast` shows them all.
- **A sound:** a recipe in `src/audio/sounds.ts`, its loudness in `MANNERS`, and the event that causes it in `ears.ts`. Then `npm run listen` writes the set scenes to `shots/sound` as sound files and pictures. `npm run listen:check` measures every sound and names the signals most alike, and `npm run listen:page` makes a page to play them all.
- **Music for a screen of its own:** a mood in `score.ts`, and `playScreen` from `audio/index.ts` while the screen is open. Call it again with `'title'` when the screen closes.

What a player may know comes from `src/sim/view.ts`. Bots, renderer and interface all go through it, so nobody sees through hills.

## Working together

- Branch from `main`, keep pull requests small, and squash when merging. `main` must always play.
- `npm run check` before every push. `npm run build && npm run shots`, then look at the pictures, before any change people can see.
- `npm run match -- <seed> [minutes] [last age]` shows how a whole match goes in about ten seconds.
- `npm run maps -- [map] [players] [seeds]` draws maps from above into `shots/maps` and measures how far each start is from pits, rare goods, old mounds and rivals.
- `npm run newcomer -- [seeds] [levels]` lets a scripted newcomer play the first match by its lessons against each level. Run it after any change to `src/ai/levels.ts`: easy should be won nearly always, and the next level sometimes.
- `npm run balance -- [matches]` plays many matches at once and reports length, winners, ages, roads and gifts. Run it before and after a change to numbers. `--set long` and the other sets in the file are what we judge the game by, and `[balance long,four]` in a commit message lets GitHub play them.
- `npm run bench -- 40 --late` times a war of the last age with computers giving the orders.
- `npm run story -- [size]` plays the Chronicle's screens from the first page to the last, closes the game on the way, and opens each at every window size.
- `npm run night -- 40` plays whole matches of every kind, saves and opens each several times, and fails when a copy goes its own way or a world holds nonsense. `[night]` in a commit message on a branch plays 500 on GitHub, 100 of them on Windows.
- Decisions the design leaves open are recorded in [DECISIONS.md](DECISIONS.md).
- The design and its pictures live outside this repository. Threads of this project find copies of the pictures in the project's files under `concept/`.
