# Plan

Three stages. `main` always plays, and each stage ends with a release. All three are built, and [1.0](releases/v1.0.0.md) is the end of the third. How each line of "done when" was checked, and what is still open, stands in [#78](https://github.com/Gear-Box-Git/OldGround/issues/78).

1. **A small, fun match:** three ages, one computer opponent, and roads, bread and burying that feel good. Release 0.2.
2. **The whole game on one machine:** seven ages, four peoples, armies, sieges, tunnels, study, landmarks and all three ways to win. Release 0.3.
3. **Together and over time:** multiplayer for eight, the seven-match Chronicle, music, polish and balance. Release 1.0.

## Areas of stage 1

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

## Stage 2

K, L and M of the first plan are now the ten areas below. The [foundations](ARCHITECTURE.md#how-stage-2-plugs-in) are on `main`: the types, commands, events and data that they share. All ten are done and on `main`. The table stays for who knows which files.

| # | Area | Owns | Starts | Issue |
| --- | --- | --- | --- | --- |
| 2.1 | Tunnels | `sim/systems/tunnels.ts`, `data/tunnels.ts`, `render/layers/tunnels.ts`, `ui/tunnels.ts`, `ai/tunnels.ts`. Miners lose their `soon`. The stats `dig` and `listen` are yours | done | [#12](https://github.com/Gear-Box-Git/OldGround/issues/12) |
| 2.2 | Study and landmarks | `sim/systems/{study,landmarks}.ts`, `data/{ideas,landmarks}.ts`, `render/layers/{scholars,landmarks}.ts` and the landmark models, `ui/{study,landmarks}.ts`, `ai/learning.ts`. The stat `study-time` is yours | done | [#45](https://github.com/Gear-Box-Git/OldGround/issues/45) |
| 2.3 | Ruins, lookouts, rare goods and maps | `sim/mapgen`, `sim/systems/{ruins,lookouts}.ts` and rare goods in `economy.ts`, `data/rares.ts`, `render/layers/{ruins,lookouts,terrain,nature,borders}.ts`, `ui/land.ts`, `ai/land.ts`, the map list in `ui/setup.ts` | done | [#13](https://github.com/Gear-Box-Git/OldGround/issues/13) |
| 2.4 | Pacts and the ways to win | `sim/systems/{pacts,victory}.ts`, `ui/{pacts,decide,story,top}.ts`, `ai/rivals.ts`. The stat `roots-time` is yours | done | [#46](https://github.com/Gear-Box-Git/OldGround/issues/46) |
| 2.5 | The sea, Oru and Veyle | `data/{ways,peoples}.ts`, the sea in `roads.ts`, `sim/systems/sea.ts`, paths over water in `path.ts` and `movement.ts`, `mapgen/homes.ts` for Oru and Veyle, `render/layers/sea.ts`, boat and dock models, town styles for both peoples, `ui/sea.ts`, `ai/sea.ts`. The stat `ship-load` is read already | done | [#47](https://github.com/Gear-Box-Git/OldGround/issues/47) |
| 2.6 | Later armies and the rules of ages four to seven | `sim/systems/{combat,siege,refit,air}.ts`, `data/{units,ages,buildings}.ts`, rails in `roads.ts`, `ui/{refit,air}.ts`, `ai/later.ts`. The stats `air-range` and `fuel` are yours. Aircraft, factories and airfields lose their `soon` | done | [#48](https://github.com/Gear-Box-Git/OldGround/issues/48) |
| 2.7 | How the later ages look and sound | `render/models` except landmarks and the towns of one people, `render/layers/{armies,towns,effects,work}.ts`, `audio` | done | [#14](https://github.com/Gear-Box-Git/OldGround/issues/14) |
| 2.8 | Keth and Tamsi | `sim/systems/trek.ts`, the steps and wagons in `geometry.ts` and `towns.ts`, `mapgen/homes.ts` for Keth and Tamsi, town styles and the cutaway for both, `ui/trek.ts`, `ai/trek.ts` | done | [#49](https://github.com/Gear-Box-Git/OldGround/issues/49) |
| 2.9 | Setting up a match, interface and lessons | `ui` except files other areas own, `app/{input,main}.ts`, `index.html`, `tools/{ui,learn}.ts` | done | [#50](https://github.com/Gear-Box-Git/OldGround/issues/50) |
| 2.10 | Computer opponents, balance and playtests | `ai` (the files of the other areas become yours when they are done), all numbers in `data`, `tools/{balance,match,matches}.ts` | done | [#51](https://github.com/Gear-Box-Git/OldGround/issues/51) |

Speed, saves, tests and releases (I) go on through the whole stage.

**How the areas stay out of each other's way**

- Each brings a thin slice of everything it needs: rules, picture, buttons and what computers do with it, in files of its own. New buttons go through `ui/offers.ts`, so `ui/dock.ts` belongs to 2.9 alone.
- A few files have work from two areas. In `roads.ts` 2.5 writes the sea and 2.6 the rails. In `siege.ts` 2.6 cracks mounds with guns, and calls one function from 2.1 that breaks a gift and cracks the houses above it. In `geometry.ts` 2.5 has the rafts and 2.8 the steps and wagons. `types.ts` and the rest of the contract change only by a `contract:` pull request.
- 2.7 draws anything another area has not drawn yet. Until it does, a new thing borrows the nearest model there is.
- The three-age match stays as good as it is. Run `npm run balance` before and after any change it can feel, and put both in the pull request.
- What is on `main` can be played. A half-built thing keeps `soon: true` or has no handler, so players never see it.

**Stage 2 is done when**

- A siege can be won or saved below ground, the alarm leads to the right room in one key, and computers both dig and answer. (2.1)
- Both ideas of every fork get chosen, a lost race for a landmark hurts but gives something back, and scholars show in the cut and landmarks on the land. (2.2)
- All three maps are offered and fair for two to eight players, and a match on Seven Ruins is a race for the ruins. (2.3)
- Each way to win ends a real match, rivals can see it coming and stop it, and computers offer, keep and break pacts for reasons a player can follow. (2.4)
- Oru and Veyle each play in a way the others cannot, and a blockade is felt within a minute and can be broken. (2.5)
- Each age changes what a good player does, an old company can end the match in trucks, and a seven-age match between computers reaches the Signal Age. (2.6)
- The pictures of every age stand next to the concept pictures without looking like a different game, and 40 companies a side of any age still draw fast enough. (2.7)
- Both play in a way the others cannot, moving a Tamsi town is a real choice with a real risk, and nobody can dig for what is not in the ground. (2.8)
- A player who knows the three-age match can play the whole game without reading anything outside it, in every window size we support. (2.9)
- Over 200 matches no people wins more than 57% or fewer than 43%, all three ways to win happen, and testers finish matches wanting another. (2.10)
- A seven-age match lasts 45 to 60 minutes, saves and loads at any point, and runs as fast as the short one.

## Stage 3

The game is all there on one machine. Now it gets its campaign, is played together, and becomes good enough to give to anyone. The [groundwork](ARCHITECTURE.md#how-stage-3-plugs-in) for the Chronicle is on `main`. The issues say what is in each area.

| # | Area | Owns | Starts | Issue |
| --- | --- | --- | --- | --- |
| 3.1 | The Chronicle: rules and what carries over | `src/campaign`, `app/saves.ts`, `tools/chronicle.ts`, `tests/campaign.test.ts` | now | [#15](https://github.com/Gear-Box-Git/OldGround/issues/15) |
| 3.2 | The Chronicle: map, story and flow | `app/chronicle.ts`, `ui/chronicle.ts`, `ui/chronicle-words.ts`, `ui/chronicle.css`, `render/slab.ts`, `campaign/picture.ts`, `tools/story.ts`, `tests/chronicle-map.test.ts`. In `app/main.ts` and `ui/story.ts` only the lines that lead in and out | now | [#76](https://github.com/Gear-Box-Git/OldGround/issues/76) |
| 3.3 | Multiplayer between separate PCs | `src/net`, `app/together.ts`, `ui/together.css`, `electron/wires.ts`, `tools/together.ts`, the network tests | now | [#11](https://github.com/Gear-Box-Git/OldGround/issues/11) |
| 3.4 | Music and sound | `src/audio`, `ui/sound.ts`, `tools/listen*`, `tests/{audio,music}.test.ts` | now | [#77](https://github.com/Gear-Box-Git/OldGround/issues/77) |
| 3.5 | Opponents and balance | `src/ai`, all numbers in `sim/data`, `tools/{balance,match,matches}.ts` | now | [#4](https://github.com/Gear-Box-Git/OldGround/issues/4) |
| 3.6 | How it looks | `src/render` except `slab.ts`, `tools/shots.ts` | now | [#6](https://github.com/Gear-Box-Git/OldGround/issues/6) |
| 3.7 | The first hour, and one interface | `ui` except files other areas own, `app/{main,input,boxes,settings}.ts`, `index.html`, `tools/{ui,learn,try}.ts` | now | [#7](https://github.com/Gear-Box-Git/OldGround/issues/7) |
| 3.8 | Speed, trust and release 1.0 | `app/{match,crash,version}.ts`, `electron` except `wires.ts`, `.github`, `tools/{bench,frames,soak}.ts`, `docs/releases` | now | [#10](https://github.com/Gear-Box-Git/OldGround/issues/10) |
| 3.9 | Playing the whole game | nothing of its own. Faults are fixed where they are | after 3.1 to 3.7 | [#78](https://github.com/Gear-Box-Git/OldGround/issues/78) |

**What waits for what**

- 3.1 to 3.8 can go on side by side. 3.2 builds on a sample story until the rules of 3.1 are there, and the two meet at `ChronicleRules`.
- The last part of 3.5, the balance of a Chronicle, waits for 3.1. The last part of 3.7, its lessons and its place in the title, waits for 3.2.
- 3.9 starts when 3.1 to 3.7 are on `main`. The release of 1.0 in 3.8 waits for 3.9.
- With fewer hands, start with 3.1, 3.2, 3.3 and 3.5. They hold the most that is unknown.

**How the areas stay out of each other's way**

- Everything said for stage 2 still holds. `types.ts` and the rest of the contract change only by a `contract:` pull request.
- `app/main.ts` belongs to 3.7. 3.2 and 3.3 bring their screens in files of their own and add a line or two there.
- The rules in `sim/systems` are nobody's own now. Whoever finds a fault there fixes it in a small pull request with a test.
- Numbers in `sim/data` belong to 3.5. Who needs another number for a fix asks there, or says so in the pull request.
- Raising `WORLD_VERSION` makes every saved match unreadable, and people have saves now. Do it only when there is no other way, together with 3.8, and add to `UPDATES` in `app/match.ts` what brings an older world up to date, or `tests/old-saves.test.ts` fails. It must never cost anyone a Chronicle.
- A change that three-age or seven-age matches can feel comes with `npm run balance` before and after.

**Stage 3 is done when**

A new player can download the game, learn it, and play full matches and the campaign from start to finish without serious faults. In detail:

- Computers play 20 Chronicles to the end without a fault, no match of the seven is decided before it begins, and by the seventh the map shows towns, ruins and veterans from most of the matches before it. (3.1)
- A player who has finished the first match can start a Chronicle, understand the map without help, play all seven, close the game at any point and find everything as it was, in every window size we support. (3.2)
- Eight players finish a match of seven ages in step on separate machines or the nearest thing we have, a match can be saved and gone on with, and somebody who has never opened a port knows what to do. (3.3)
- Every sound has been checked and none clips or grates, each age and each mood of a match can be told apart by ear, and an hour of music does not repeat itself audibly. (3.4)
- Each level beats the one below it in 65 to 85 of 100 matches, no pair of peoples is worse than 60 to 40, and testers who won on one level lose a close match on the next. (3.5)
- The pictures of every age and people stand beside the concept pictures without looking like a different game, and a battle of 40 companies a side is no slower than before. (3.6)
- A tester who has never seen the game wins the first match, then an easy one, and starts a third without asking anything, in every window size we support. (3.7)
- A match of eight at seven ages holds 60 frames a second on an ordinary laptop, a night of matches ends without a fault, and 1.0 is out and was played on Windows before it was published. (3.8)
- A whole Chronicle and ten full matches of different kinds are played from start to finish with no serious fault left open. (3.9)
