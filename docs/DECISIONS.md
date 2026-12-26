# Decisions

What the design leaves open, what we chose and why. Add to the end. To change one, strike it out and add a new one.

## Building it

1. **TypeScript, three.js and Electron.** The look is made of simple painted shapes, which three.js draws in few calls. HTML and CSS match the paper-card interface closely. The same code runs in the game, in tests and in fast matches without a screen, and the picture tests run the same browser engine that players get. The cost is a download of about 100 MB. We looked at Godot (weaker for running thousands of fast test matches) and Rust with Bevy (slow builds, and an interface written from nothing).
2. **Ordinary numbers, with forbidden functions, instead of fixed point.** IEEE 754 fixes the results of `+ - * /` and square root on every machine. Only the likes of `sin` and `pow` differ, so we ban those in the simulation and bring our own.
3. **A company is one body.** The simulation moves 1 company, not 20 men, and the renderer places the men. Forty companies each for eight players stays cheap, orders stay readable, and formation, facing and nerve are company matters in the design anyway.
4. **Every machine runs the whole match and shares only commands.** Eight players and thousands of soldiers then need almost no bandwidth. Peers compare hashes to spot a mismatch. Bots run on the host and send commands like people do.
5. **All models are made in code.** Nothing to license, and team colours, ages and damage are just parameters.

## Rules

6. **Gifts belong to the town that holds them,** and a town's gifts work for that town: its walls mend, its people eat free, its companies start trained. That makes the oldest town the best prize, as the design says, and keeps "eighteen gifts" a matter of one capital.
7. **Each town turns by itself,** and never gets ahead of the capital. The capital's age is the nation's age.
8. **Only the six gift buildings can be buried,** and a Turning needs three of them standing. Two or three of the same kind is allowed. This makes the twelve plots a real choice before each age.
9. **The capital's own fields need no carts.** Goods from every other town count only when a cart arrives.
10. **Bread carts send themselves** from the nearest own town, for 20 grain each, when a company abroad is below three quarters. The player's job is to keep the way open, not to click carts.
11. **Raiders keep half of what a cart carries,** and the road shuts for 15 seconds. A raid should sting and never decide a match.
12. **A town falls** when attackers hold its square, two to one, for 12 seconds. Walls keep them out until a section falls, or until a Turning opens the gates.
13. **Land goes to the strongest claim:** the town with the larger share of its range left at that spot. Land that no town sees belongs to nobody.
14. **A town always knows its own mound.** The rim never hides the foot of the slope.
15. **Maps are made from a seed,** with the same distances to clay, metal and timber for every start, and fords so that no river seals a player in.
16. **Capture cuts the roads.** A captured town keeps its layers but loses its road, and so does every town of a nation whose capital moves. Joining them up again costs timber and is the player's choice.
17. **A captured town resists for three minutes:** no work, no growth, no building and no soldiers.
18. **Someone who leaves a network match** is played by a computer until they return (`set-controller`, sent by the host).

## How it looks

19. **People are drawn a third to a half larger than life.** At true size a man is a speck beside his house. The concept pictures enlarge them too. Only the drawing changes: distances in the rules stay in metres.
20. **Gates stand where roads arrive.** The rules only care whether the wall holds. The picture puts one gate due south and one wherever a road meets the wall, so carts do not drive through stone.
21. **Boats, landings and the crowd in the square are scenery.** They follow the number of people and the water nearby, but carry nothing and cannot be hurt. Docks and trade ships will be real ones in stage 2.
22. **Straw, brick, stone and tile are drawn by one shader,** chosen by the paint a shape is given. A new model gets its grain for free by using a colour from `STUFF`.
23. **A rival's town out of sight stays as you last saw it.** Drawing its walls and houses as they are now would tell you what your scouts have not.
24. **The fallen lie for 14 seconds, 320 at most.** Long enough to show where the line stood, short enough that a long war stays fast.
