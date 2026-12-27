# Old Ground

A real-time strategy game on a land that remembers every town you ever built on it.

Build a nation from reed huts, push your border, and lead companies that march on bread. Each new age is built on top of the last one: choose three buildings to bury, and they keep working for you from under the ground.

**[Download 0.4.1 for Windows](https://github.com/Gear-Box-Git/OldGround/releases/tag/v0.4.1)**, the latest finished version: the `.exe` runs on its own, and the `.zip` holds the same game in a folder.

Windows may warn you that the publisher is unknown, because the game is not signed. Choose *More info*, then *Run anyway*.

## What is in this version

Two of three stages are done. You can play a match of three ages (Reed, Bronze and Road), or one of all seven, against one to seven computer opponents, alone or in teams. Friends can play both over a network. [Test versions](https://github.com/Gear-Box-Git/OldGround/releases) hold newer, unfinished work when there is any.

Working: gathering and growth, twelve building plots, burying and gifts, sight and borders, second towns, roads that fill up, companies with bread and nerve, flanking, walls and capture, the cutaway view, tunnels and counter-tunnels, scholars who learn from what you buried, a race for the landmarks, docks, trade ships, war boats and blockades, two peoples who live by the sea (Oru and Veyle), one that builds up a mountainside (Keth), one whose town rides in wagons (Tamsi), old mounds to settle, lookouts and rare goods, pacts, three ways to win, the armies, rails and aircraft of the later ages, sound, and music with a tune for each age.

There is also the Chronicle, a campaign of seven matches on one land where what you build and lose stays. New in this version: music for every age and mood, homes in the fields, and an easier first hour. [docs/PLAN.md](docs/PLAN.md) has the whole plan.

## How to play

| Do this | To |
| --- | --- |
| Left click, or drag a box | Select a town or companies |
| Right click | March there, or attack. Drag to choose the facing. Works on the small map too |
| Shift | Add to the selection, queue an order behind the others, or put work at the end of the list |
| Click what you cannot pay for yet | Plan it. It starts by itself, and is paid for then. Reorder or drop plans under the goods |
| Backspace | Drop the last queued order |
| WASD, arrows or screen edge | Move the view. Wheel zooms, Q and E turn |
| Hold Space | Cut the ground open |
| F, H | Pick every company, go home |
| Tab, comma | Your next town, the list of them all |
| Apostrophe, then arrows and Enter | Reach every button without a mouse. Full stop and slash stand in for left and right click at the middle of the view |
| Semicolon | Look at the next smoke or enemy |
| Page up, page down | Go closer, go further away |
| U, M, K, Y, O | Study, landmark, ring the bell, refit, rivals |
| Ctrl + 1 to 9, then 1 to 9 | Name a group, pick it |
| P or Esc | Pause, save, open a save, settings |

The game saves by itself every 15 seconds. *Go on* on the title screen picks up your last match, even after a crash.

*Your first match* teaches the three-age game. After that, short lessons come up when something new first matters, and *How to play* holds everything to look up.

Start with a kiln, a granary and a barracks. At 200 clay and 20 people, turn to the Bronze Age.

## Playing with others

Choose *Play together* on the title screen. One player hosts, and up to seven join. On the same network the match shows up in everyone's list. Over the internet the host presses *Friends over the internet* in the lobby. The game asks the router to let friends in and shows the address to give them, or says step by step what to do if the router refuses. Everyone needs the same version of the game.

The host's computer keeps the match. *Open a save* brings everyone back to the lobby another evening, each to their own nation.

Leave and a computer plays on for you until you come back. If the host leaves, each player can go on alone from where the match stood. Enter talks to everyone.

## Building it yourself

You need Node 22.12 or later.

```sh
npm install
npm run dev        # play in a browser at http://127.0.0.1:5173
npm run desktop    # play in the desktop window
npm run check      # types and tests
npm run match -- 3 # computer against computer, no screen
npm run matches    # twelve whole computer matches, looking for trouble
npm run try        # save, crash and recovery in a browser, after npm run build
npm run ui         # every panel at eight window sizes, after npm run build. Add names of sizes or scenes for a part
npm run learn      # clicks through the lessons of the first match, after npm run build
npm run frames     # what each part of a big battle's picture costs, after npm run build
npm run shots      # pictures of set scenes, after npm run build
npm run together   # two desktop copies play each other, after npm run build
npm run apart      # one match between machines without a screen. tools/apart.sh puts each player on a network of its own
npm run soak       # one long match on eight processes with bad connections
npm run listen     # set scenes and music as sound files
npm run listen:check   # measure every sound
npm run dist:win   # Windows .exe and .zip in release/
```

Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) before changing anything.

## Rights

The code, models and design are original work for this project, and all rights are reserved. The game includes other people's work under their own licences: see [THIRD_PARTY.md](THIRD_PARTY.md).
