# Plan

Three stages. `main` always plays, and each stage ends with a release.

1. **A small, fun match:** three ages, one computer opponent, and roads, bread and burying that feel good. Release 0.2.
2. **The whole game on one machine:** seven ages, four peoples, armies, sieges, tunnels, study, landmarks and all three ways to win. Release 0.5.
3. **Together and over time:** multiplayer for eight, the seven-match Chronicle, music, polish and balance. Release 1.0.

## Areas

Each area owns its files. Edit another area's file only for a line or two, and say so in the pull request. The shared contract is listed in [ARCHITECTURE.md](ARCHITECTURE.md).

| # | Area | Owns | Starts |
| --- | --- | --- | --- |
| A | Movement and pathfinding | `sim/path.ts`, `sim/systems/movement.ts` | now |
| B | Combat and sieges | `sim/systems/combat.ts`, `siege.ts`, `sim/data/units.ts` | now |
| C | Economy, roads, bread and balance | `sim/systems/economy.ts`, `roads.ts`, `supply.ts`, `towns.ts`, `sim/town.ts`, `sim/spawn.ts`, other `sim/data`, `tools/match.ts`, `tools/balance.ts` | now |
| D | Land, sight and the cutaway | `sim/mapgen`, `sim/systems/sight.ts`, `render/ground.ts`, `render/ribbon.ts`, `render/layers/{terrain,nature,borders,roads,marks,cutaway}.ts` | now |
| E | Models and animation | `render/kit.ts`, `materials.ts`, `palette.ts`, `pool.ts`, `render/models`, `render/layers/{towns,work,armies,effects}.ts` | now |
| F | Interface and first steps | `ui`, `app/input.ts`, `app/main.ts`, `index.html` | now |
| G | Computer opponents | `ai` | now |
| H | Sound and music | `audio` | now |
| I | Speed, saving, tests and releases | `app/match.ts`, `tests`, `tools`, `electron`, `render/index.ts`, `.github` | now |
| J | Multiplayer | `net`, `app/together.ts`, `ui/together.css`, `electron/wires.ts` | now: it needs only the contract. Ships in stage 3 |
| K | Tunnels, study and landmarks | `sim/systems/{tunnels,study,landmarks}.ts` and their data and layers | stage 2, after B and D |
| L | Peoples, pacts, lookouts, depots and victories | `sim/data/peoples.ts`, `sim/systems/{pacts,victory}.ts` | stage 2, after C |
| M | Ages four to seven | `render/models/ages`, later units, ships and aircraft | stage 2, after B and E |
| N | The Chronicle | `campaign` | stage 3. `MatchConfig.players[].setup` and `ruins` are ready for it |

Paths are under `src` unless they start with `tools`, `tests`, `electron` or `.github`.

## Stage 1 is done when

- A new player learns the match from the game alone, and a first match lasts 15 to 25 minutes.
- Roads fill up and widening one is a real choice. Cutting a road stings but decides nothing.
- An army that outruns its bread loses. An army with a guarded road wins.
- No set of three burials is best: in 200 computer matches, no gift is in more than 60% of winning capitals' first Turnings.
- The computer opponent raids roads, attacks during a Turning and defends itself.
- 40 companies on screen run at 60 frames a second on an ordinary laptop.
- The pictures from `npm run shots` stand next to the concept pictures without looking like a different game.
