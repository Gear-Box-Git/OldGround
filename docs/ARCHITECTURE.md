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
- `src/render/view.ts`, `src/ui/panel.ts`, `src/net/turns.ts`

Adding a field, a command or an event is cheap. Changing what one means is not.

## Rules for the simulation

1. **Same bits everywhere.** Use `+ - * /`, `Math.sqrt`, `floor`, `min`, `max` and `abs`. Never `Math.sin`, `cos`, `atan2`, `pow`, `hypot`, `random` or dates: `core/dmath.ts` and `core/rng.ts` have replacements. A test enforces this.
2. **The world is plain data.** Numbers, strings, booleans, arrays, plain objects, `Uint8Array`, `Float32Array`. Refer to other things by id. That is what makes saves, replays, hashes and joining a match again work for nothing.
3. **The cache is only a cache.** Anything in `ctx.cache` must be rebuildable from the world alone.
4. **Order must not matter by accident.** When two things act on each other, work out both results first and then apply them.
5. **`check` never changes the world.** The interface calls it many times a second to grey out buttons. It returns the reason in words a player can read.
6. Numbers live in `src/sim/data`, not in systems.

Units are metres, seconds and people. +x is east, +z is south, and models face +z.

## Adding things

- **Work that a store pays for** (`Work` in `types.ts`): add its command there instead of in `CommandBody`, then its price and what can never come of it in `systems/plans.ts`, and players can plan it.
- **A command:** add it to `CommandBody`, then give one system a handler. Two handlers for one command is an error at start-up.
- **A system:** one file in `src/sim/systems`, exported as a `System`, listed in `systems/index.ts`.
- **An age's look:** one file in `src/render/models/ages` that fills in `AgeStyle`, listed in `STYLES`.
- **Part of the picture:** one file in `src/render/layers` that implements `Layer`.
- **A panel:** one file in `src/ui` that implements `Panel`.
- **A sound:** a recipe in `src/audio/sounds.ts`, its loudness in `MANNERS`, and the event that causes it in `ears.ts`. Then `npm run listen` writes the set scenes to `shots/sound` as sound files and pictures.

What a player may know comes from `src/sim/view.ts`. Bots, renderer and interface all go through it, so nobody sees through hills.

## Working together

- Branch from `main`, keep pull requests small, and squash when merging. `main` must always play.
- `npm run check` before every push. `npm run build && npm run shots`, then look at the pictures, before any change people can see.
- `npm run match -- <seed>` shows how a whole match goes in about ten seconds.
- `npm run balance -- [matches]` plays many matches at once and reports length, winners, ages, roads and gifts. Run it before and after a change to numbers.
- Decisions the design leaves open are recorded in [DECISIONS.md](DECISIONS.md).
- The design and its pictures live outside this repository. Threads of this project find copies of the pictures in the project's files under `concept/`.
