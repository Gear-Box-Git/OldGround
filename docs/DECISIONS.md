# Decisions

What the design leaves open, what we chose and why. Add to the end. To change one, strike it out and add a new one.

## Building it

1. **TypeScript, three.js and Electron.** The look is made of simple painted shapes, which three.js draws in few calls. HTML and CSS match the paper-card interface closely. The same code runs in the game, in tests and in fast matches without a screen, and the picture tests run the same browser engine that players get. The cost is a download of about 100 MB. We looked at Godot (weaker for running thousands of fast test matches) and Rust with Bevy (slow builds, and an interface written from nothing).
2. **Ordinary numbers, with forbidden functions, instead of fixed point.** IEEE 754 fixes the results of `+ - * /` and square root on every machine. Only the likes of `sin` and `pow` differ, so we ban those in the simulation and bring our own.
3. **A company is one body.** The simulation moves 1 company, not 20 men, and the renderer places the men. Forty companies each for eight players stays cheap, orders stay readable, and formation, facing and nerve are company matters in the design anyway.
4. **Every machine runs the whole match and shares only commands.** Eight players and thousands of soldiers then need almost no bandwidth. Peers compare hashes to spot a mismatch. Bots run on the host and send commands like people do.
5. **All models are made in code.** Nothing to license, and team colours, ages and damage are just parameters.

## Saving and speed

- **I1.** **Saves live in the browser engine's own database,** in the desktop game too. A write there happens whole or not at all, which files do not promise. The game saves every 15 seconds, and keeps a few older automatic saves in case the newest already holds the fault. It also saves when the window loses focus or closes. Going back to an older save starts a new branch, so nothing played since is lost.
- **I2.** **When the simulation throws, that world is over.** It may be half changed, so it is not saved again, and the player picks a save to go on from. An error while drawing is only reported.
- **I3.** **Error reports stay on the player's machine.** The desktop game writes them to a folder that the settings can open. Nothing is sent.
- **I4.** **A release raises `WORLD_VERSION` when the world's shape has changed since the last one.** Older saves are then listed but cannot be opened. Before 1.0 we do not convert them.
- **I5.** **The picture gets lighter by itself on a slow machine:** fewer pixels, then shadows drawn every other frame, then none. If that does not help, the picture was not what was slow, and it goes back to fine.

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

## Playing together

- **One player's machine hosts, and everyone else talks only to it.** The host puts all commands in one order, so there is nothing to agree on between eight machines, and only the host needs a door open to the outside. The cost is that the match depends on the host: when they go, each guest can play on alone from the same world.
- **Nobody runs ahead of the host, and the host waits for the slowest** once they are four seconds behind. A machine that makes no progress for 30 seconds, or says nothing for 15, is handed to a computer, so one bad line cannot hold up seven people for long.
- **Coming back sends the whole world,** about a quarter of a megabyte, and then every turn since. The same road mends a world that has drifted. Seats are held by a secret number that only that guest's machine has.
- **Anyone may pause and anyone may go on.** These are matches between friends. Each guest has five pauses.
- **Both sides need the same version of the game.** Even a small change to the rules would pull two worlds apart.
- **No accounts, no server, no password.** Friends find each other on the local network or type an address. Over the internet the host has to open port 47624 themselves. Web pages cannot connect, because the host refuses anything that sends an origin.
- **The desktop program says goodbye for a page that cannot.** If the host's window is stuck when it closes, the program itself tells the guests that the match is over. Otherwise they would try to come back for a minute before they could play on alone.

## Economy and pace

19. **People go where goods are short.** The priority sets each good's share, and a good the store is full of loses its pull. An empty store sends farmers out first. The design wants plans, not chores, so nobody has to move workers by hand.
20. **An enemy company within 22 metres of a field or pit stops the work there.** Workers go elsewhere and return by themselves. This is what "riders raid farms" means here.
21. **A second route swings wide of the first.** `build-road` between two joined towns lays one more road that swings at least 55 metres out and keeps 20 metres away outside the towns, so one company cannot shut both. Where the land leaves no such way, as at a single ford, there is no second road. Lanes cost more on long roads and more each time, so at some point another road or town is the better buy.
22. **A camp (`build-depot`) needs a company on the spot.** It holds 200 grain, feeds friends within 30 metres, allies too, and sends carts to its own nation's companies. Its own bread comes from the nearest town, so the way there still has to be held. Raiders who burn it keep half.
23. **A buried market takes a toll** from each cart that reaches or left its town, and from a stranger every 20 seconds, paid in whatever the nation is shortest of. A half-empty cart pays half, so extra lanes earn nothing by themselves. Without the strangers it would be worth nothing before a second town.
24. **A buried well** keeps a town growing and unshaken when the store is empty, even in a siege. Further wells also bring people sooner. The first did too until sieges could starve a town; then it won 69% of its matches.
25. **Conquest is holding every rival's first capital for two minutes.** (Three at first. Equal matches ran long, and the nation that lost a town first almost never came back to win.) The clock starts when the last of them is taken and stops if one is won back. A nation with no town left is out at once, as before. Without this rule a beaten nation moved its capital and the match went on for another ten minutes.
26. **Gifts are balanced by lot.** `npm run balance -- 200 --gifts` puts random gifts into each first Turning. Each kind should win between 40% and 60% of the matches it is in, whatever the computer would have chosen.
- **C1. Everyone starts with eight scouts, and there is smoke on the land.** Before this, the first soldiers came after about five minutes and up to 75 seconds passed with nothing to do. Under each smoke is a family who will join or goods someone left. The first to stand there alone for five seconds has it, and a town founded beside one takes it in. Everyone sees every smoke from the start, but only learns what it is by having it in sight, so where to go first is a choice and a race. Three pairs lie near the starts, and three richer pairs lie further in. The lists are in `BALANCE.finds`.
- **C2. Scouts live off the land and fight only soldiers.** They take no town, ring none, stop no work or mending, and leave carts and camps alone. Otherwise a rush at an open Reed Age town would win the match in the second minute, and eight people who never eat could raid a road for ever. Sent home, they become eight workers, so every minute of looking round has a price. They need no homes until then.
- **C3. `MatchConfig.scouts` turns both on.** Every match a player can start has it. Tests and old saves without it play as before, and the land is the same with or without.

**Economy, later.** *A ringed town starves.* When enemies within 145 metres of a town have 1.2 times the soldiers of its friends there for 20 seconds, nothing gets in: no newcomers, no free bread for its soldiers, no bread carts out, and someone slips away every two seconds until four are left. The ring must be open for seven seconds before the town counts as relieved, and soldiers within 60 metres of a town of their own ring nobody. A buried well prevents all of it, which is what the design promises of the well. Before this, beaten defenders ran home and were called up again within seconds, so a side with twice the army could camp outside a capital for fifteen minutes. Slower call-ups, lower walls, fewer stones and faster growth were tried one at a time, and none of them shortened matches as much.

## How it looks

27. **People are drawn a third to a half larger than life.** At true size a man is a speck beside his house. The concept pictures enlarge them too. Only the drawing changes: distances in the rules stay in metres.
28. **Gates stand where roads arrive.** The picture and the rules put one gate due south and one wherever a road meets the wall, so carts do not drive through stone.
29. **Boats, landings and the crowd in the square are scenery.** They follow the number of people and the water nearby, but carry nothing and cannot be hurt. Docks and trade ships will be real ones in stage 2.
30. **Straw, brick, stone and tile are drawn by one shader,** chosen by the paint a shape is given. A new model gets its grain for free by using a colour from `STUFF`.
31. **A rival's town out of sight stays as you last saw it.** Drawing its walls and houses as they are now would tell you what your scouts have not.
32. **The fallen lie for 14 seconds, 320 at most.** Long enough to show where the line stood, short enough that a long war stays fast.

- **V1. Grass, earth and leaves get their grain from one small repeating picture,** worked out when the game starts (`feltTexture` in `render/materials.ts`). It looks like the brushed felt of the concept pictures, and one look-up costs less than noise worked out for every pixel.
- **V2. The land is drawn in squares of 128 metres,** and only those on screen or throwing a shadow there. A land for eight then costs little more than a land for two.
- **V3. Each banner carries a sign for the trade of its company:** spear, bow, horseshoe, wheel, pick. Banners grow as the camera rises. A banner sinks and shakes as nerve goes, on both sides, so a line about to break can be seen. Rules and computers already knew this. Now players do too.
- **V4. Five moments are made large** (`render/layers/moments.ts`): a finished Turning, a finished landmark, the last age, a fallen town and a broken gift. They follow events, change nothing, and show only what the player can see.
- **V5. Birds are scenery.** Gulls circle over water and dark birds over woods, and only in sight, so they say nothing about land out of sight.
- **V6. The title shows a town of the Bell Age cut open,** on the three towns it buried (`app/showcase.ts`). It is a real world without orders, so what the title promises is what the game draws.

## Battles and sieges

These carry a letter, so that areas writing at the same time do not fight over numbers. The amounts are in `sim/data/battle.ts` and `units.ts`.

- **B1. Two ranks fight, and losing half the men breaks a company.** A front therefore lasts about half a minute, long enough to send riders round. An enemy at the side or behind takes nerve every second on top of the damage.
- **B2. Nobody is stuck in a fight.** A company ordered away leaves and shows its back as it goes. A company ordered forward cannot march through an enemy.
- **B3. A holding company looks after itself.** It steps out up to 16 m to meet an enemy, archers walk backwards from foot soldiers unless they stand higher, and riders go for archers who shoot at them. It never chases, so a line stays where it was put.
- **B4. A charge costs nerve while it runs** and ends by itself at half nerve. Riders who charge set spears from the front take the shock themselves.
- **B5. People at home defend their town.** Up to 40 throw stones from a shut wall, and every four count as one defender in the square. A lone company can take a hamlet but not a capital.
- **B6. Only rams open walls in useful time.** Spears can do it if nobody is at home. Archers wait out of reach of stones.
- **B7. Attackers go in where the wall is down,** and walk round to it if they must.
- **B8. Mending walls costs clay and takes time,** and stops while an enemy is within 60 m. The kiln's gift mends all the time, but never closes a breach.
- **B9. Keep, strip or free.** The captor has 20 seconds, and silence keeps the town. Stripping moves its three newest gifts into the capital's own layers and leaves a ruin with the rest. A capital with no layer gets goods instead. A free town stays on its liberator's side: it shares sight at once, never resists, makes no goods and takes no orders, and does not count as a town when deciding who is out.
- **B10. Half of the damage to fleeing soldiers is spared,** so most of them get home to their fields.
- **B11. Companies earn rank by men felled:** 15, 40 and 90.

## Interface and first steps

- **F1. The interface is drawn at 1600 by 900 and scaled as a whole,** down to 76% and up to four times, then by the player's text size. Below about 1300 units of width it switches to a tighter layout. `npm run ui` opens every panel at eight window sizes and fails when something sticks out, overlaps or cuts off its words.
- **F2. Plots and burials are chosen on the land.** The free plots glow, Enter takes the nearest, and Shift keeps building. In a Turning the ground opens at once, and each pick lights up the place where it will lie.
- **F3. A greyed button still answers.** Clicking it says what is missing. Buttons and keys share one list of actions (`ui/actions.ts`), so they can never disagree.
- **F4. A company belongs to one numbered group.** Forty companies then read as a few groups, each with one sign on the land and one chip on the screen that turns red when something in it is in trouble. Neighbours with the same trouble share one word.
- **F5. Alarms go to the place.** A click or one key does it, the small map flashes, and things that repeat are counted on one card. Bad news pushes out good news.
- **F6. What cannot wait stands above the news, whatever is selected:** the choice for a captured town, and the conquest countdown for both sides.
- **F7. The lessons are done by doing.** Each step ends when the world shows that it happened, in whatever order the player got there. They point at one button or one place at a time, and can be skipped. When a road, a town or the army is lost, the lesson for it comes back. `tests/guide.test.ts` plays them to the letter and must win, and `npm run learn` clicks through them in the real game.
- **F8. The first match starts with a fuller store** (160 timber, 120 clay) on fixed land, which cuts the first wait for clay from four minutes to two. Someone who does what the lessons say, and little else, wins in 20 to 22 minutes. An easy rival keeps two towns and two companies (see G2).
- **F9. The match ends with its story:** the turning points in order, and what each side left underground. The player may close it and look at the land.
- **F10. (Changed: see N1.)** Seven Ruins was not offered while its ruins did nothing.
- **F11. Everyone in a network match shares one clock,** so its speed cannot be changed there.
- **F12. The interface never shows what fog hides.** News, order marks and lessons place a rival's town only once it is known. The one exception is the first match, which says in which direction the rival lives, because a newcomer would not know where to look.

## Marching

- **M1. Companies ordered together march together,** at the pace of the slowest. The middle of the group sets the pace: whoever is ahead slows down, whoever is behind hurries. Riders sent alone ride at full speed.
- **M2. A group draws up by itself:** spears in front, archers behind them, siege crews and miners at the back, riders on the wings, six to a row. Each company takes the place nearest to it.
- **M3. Lines become columns in narrow places** and on fast roads, and form again after them. Attackers draw up 50 metres from the target and then close in, each at its own speed. Archers stop where they can shoot.
- **M4. The ground has a pace.** Forest takes 30% longer to cross, rock 25%, fords and sand 10%. Riders climb the side of a mound at about a quarter of their speed. Paths are chosen by time, with the same numbers.
- **M5. From the Road Age, roads are 1.4 times faster** for carts and for the companies of their owner and allies. The owner's capital must have reached that age. Enemies get nothing from your roads.
- **M6. Walls are solid.** Friends go in and out by the gates, which stand wherever a road comes in and due south, exactly where the picture shows them. Enemies get in where a section has fallen, or by the gates during a Turning. Where rock bars all of these, one more gate opens at the nearest place with a way out.
- **M7. Searches for a way have a share of each tick,** counted in cells and not in time, so every machine does the same work. In a mass order the last companies set off a moment after the first.
- **M8. A march into an enemy town with shut gates ends at the foot of the wall.** To break in, order an attack. A company remembers 16 orders after the one it is carrying out.

## Planned work and waiting orders

- **Q1. One list of planned work for the whole nation,** because one store pays for it all. Buildings, companies, lanes, roads and new towns can be on it, up to 20. The simulation keeps the list, so saves and network matches carry it.
- **Q2. A plan costs nothing until it starts,** so it can be dropped at any time. The list is gone through from the top, twice a second. What an earlier plan still needs is set aside, and a later one starts only with what is left over. Work that needs other goods can therefore overtake, but nothing eats what stands above it. A plan that waiting cannot help, such as a company whose barracks was buried, stays on the list and says why, but holds nothing up. An order for right now does jump the list, because the player asked for it.
- **Q3. A click does it now, or plans it when it cannot start yet.** Shift always puts it at the end of the list. A button is grey only when waiting would not help, such as for a building of a later age. A company can be planned as soon as its barracks is planned.
- **Q4. A Turning cannot be planned.** It opens the gates for 40 seconds, and that moment should be chosen, not come as a surprise.
- **Q5. Computers do not use the list.** They think often enough without it. When one fills in for a player who left, the player's plans wait untouched.
- **Q6. Guarding and going home can wait behind other orders too.** An order that would never end by itself, such as guarding a town, is replaced by the next one instead of blocking it. The stops are numbered on the land, and Backspace takes back the last.

## Computer opponents

- **G1. No level cheats.** They see only through `sim/view.ts`, and know of a town out of sight only what the news tells everyone: its owner, its Turnings and so its age. They pay the same prices and give the same commands. They remember nothing: every thought starts from the world and from the orders companies already have, so a loaded match goes on exactly as it would have.
- **G2. The levels differ in what they know how to do,** not in what they get. Easy stays small, keeps one house a town and three companies, sends nobody out before minute 18, never raids and does not come back for a lost capital. Fair saves for a plan, raids roads and besieges in a body. Hard also gathers at a camp, waits for rams or a Turning, calls up counters, goes round the flank and founds a third town early. All numbers are in `src/ai/levels.ts`.
- **G3. Four characters** (the Hammer, the Wolf, the Mason, the Merchant) lean towards other gifts, armies and numbers of towns. The match seed chooses one. Burials are drawn by lot from what the character likes and what the nation needs, never from a fixed list.
- **G4. An army goes in a body.** It gathers 135 metres from the target, storms when it has the strength for whoever it saw inside, and goes home when it is hungry or outnumbered.
- **G5. One company looks for hidden capitals.** A town counts as found as soon as any side of its mound is in sight, for players too. Before, a mound could hide its own town from an army at its foot.
- **G6. Measured over 100 matches of 40 minutes each:** hard beats fair in 89% of the matches that end and fair beats easy in 100%. 93% of hard against fair matches end, in 26 minutes in the middle, and 80% of fair against fair, in 29. Open: matches between equals can still take longer than the 25 minutes we aim for. Area C tunes that next. With three or four rivals most matches are still open after 45 minutes. A company can also be cut off where the only way past a walled town leads through its wall ring and no gate faces it (seen in one of 48 matches). It then waits instead of asking again and again.

## Sound

33. **Every sound is made in code when the game starts,** by a worker, from struck modes, filtered noise and synthetic voices (`src/audio/sounds.ts`). Nothing to license, 17 kB to download, and each recipe is tested like any other function. It takes a few seconds, so the sounds a player needs first are made first.
34. **Crowds are loops and only single events are single sounds.** A battle of 300 soldiers plays one battle loop, turned up, and at most five new sounds a tick. That is what keeps a big war clear, and cheap.
35. **You hear what you may see.** Sound goes through `sim/view.ts` like the screen does, so an army in a blind spot stays silent. News about your own nation is heard wherever you look, and leans towards the side it comes from.
36. **An alarm rings once for each attack on a town.** It can ring again when no enemy has been near for 25 seconds, or when walls are still being hit a minute later.
37. **Sound stops when another window is in front.** Players can turn that off beside the volumes.
38. **An instrument is lost with its layer.** Each age brings one: reed flute, drum, strings, bells, brass, piano, radio. The capital's own age always plays. An older one plays while its layer lies under the capital with at least one of its three gifts unbroken. A new instrument is introduced by playing the main tune.
39. **The music is written as it plays, from tunes composed for this game** (`src/audio/score.ts`). It has four moods: peace, someone near, war and the Turning. In peace it falls silent for a while after every few tunes, so that an hour of it does not wear thin.

## The land

- **Every map is the same turned half way round.** The first half of the players and the second half have identical land, so no seed favours a side. Half of all maps are also laid on their side, so they do not all look alike.
- **Two Rivers is three strips.** Each side starts behind its own river, and the land between the rivers belongs to whoever crosses first. Fords are ankle deep and drawn paler than deep water. Two lone hills by each start hide what stands behind them until the town has risen a layer or two.
- **Small gaps in your land are closed.** Lines of sight leave ragged edges. A cell goes the way of most of its neighbours, and patches under 45 cells (about 27 m across) join the land around them. Real blind spots are larger and stay.
- **A new road moves the fields in its way** to the nearest free ground. If there is none, the field stays.
- **A town is drawn taller than it counts.** The rules raise a town a little for each buried age. The picture raises it 6.4 m, in one step for each age, so the layers and rooms can be read (`src/render/ground.ts`). Sight, slopes and paths still use the rules' heights. Everything drawn stands on `groundAt`, or on `restAt` if it is built once.
- **The ground under the living town is a layer too,** thin and in the colour of the town's own age. The three places for the next burying are drawn there, and glow while you choose and while the Turning runs.
- **The burying takes five seconds after the Turning ends.** The earth rises, the old town sinks into it, and the new town comes up through it. This is only a picture: the new town works from the first moment.
- **Homes, walls, people and trees are never sliced by the cut.** They stand or go as a whole. Only the ground is cut.
- **A layer with more than three rooms draws them smaller.** That happens when a captured town's gifts are carried home.
- **Settling on or beside a ruin levels it in the picture.** From then on its mound is drawn as low as the rules say, so the new town stands on even ground. A town that fell out of your sight stays in the picture until you see the place again.

## Foundations of stage 2

- **S1. Everything that changes a nation's numbers multiplies a named stat,** and nothing else. Thirty-six ideas, twenty-one landmarks, five rare goods and four peoples can then be written, read and balanced as one table, and two of them on the same number never depend on which came first.
- **S2. A company keeps its trade and changes its gear.** Spears become pikes, rifles and motor infantry, and archers become handguns, machine guns and rocket teams. The design wants a company from the Bronze Age to end the match in trucks with its name and record, so it must be one thing the whole way. It keeps old gear until it is refitted, so old companies stay visibly old.
- **S3. Each gift building teaches three forks of two ideas.** A nation's first study of a barracks opens the first fork (Drill or Muster, as in the design), the second study the second. Three is enough for a long match, and a fork is never offered twice, so the other idea is truly lost.
- **S4. Several studies run at once, one for each buried building,** as the pictures show two pairs of scholars at work.
- **S5. Landmarks are few and change rules, not armies.** Three for each age, one builder each. Only three of them touch other players, and they say so.
- **S6. Forty companies at most for each nation,** scouts not counted, because the design asks for up to forty and the picture is measured with forty.
- **S7. A town belongs to the people who built it, whoever holds it.** A captured Tamsi town still rides in wagons and a captured Oru town still has its rafts. That makes each people's towns a different prize.
- **S8. Pacts stay between two players, teams are fixed for the match.** A victory is a team's.
- **S9. (Now four minutes, over land you own, and less of it with more sides: see W3, W4 and E3.) The Long view must be held for two minutes** once 60% of the map is in sight, because the design announces every ending and gives rivals time to act. That is as long as conquest. Deep roots keeps its eight minutes.
- **S10. The three-age match stays as it is.** The foundations were checked to play four whole matches between computers bit for bit as before. It remains the quick match when all seven ages are in.

## The later ages, as drawn

- **V1. A few houses of the age before still stand in each later town,** as in the pictures of the captured Engine Age town and the Signal Age coast. A town that has lived through an age should show it above ground too.
- **V2. Walls get lower from the Flight Age.** The pictures of the last two ages show none, but the rules keep walls to the end. They are drawn as a low bulwark, then as a barrier with a fence, so that breaches can still be read and the city shows over them.
- **V3. Halls are drawn far taller than they count,** up to 48 metres for the Broadcast Tower. What a town sees still comes from the rules. The name of a town hangs higher to keep the hall in view.
- **V4. Rows of windows and floors of glass are drawn by the shader or as single sheets,** so a city of towers costs no more triangles than a Road Age town.
- **V5. A company is drawn by the gear it carries, never by the age of its capital.** One table (`render/looks.ts`) says which model, how many men to each, how they stand and what they fire. The same rule picks its sound in `audio/ears.ts`. An old company in a new age therefore looks and sounds its own age until it is refitted.
- **V6. One machine stands for three or four men, a ship for eight.** Twelve tank men are four tanks, twelve gunners are three cannons with their crews. At one tank a man a company would be wider than a town. When the last man of a machine falls, that machine burns.
- **V7. The coats stay in the owner's colour and the helmets stay gold in every age.** The concept pictures do this, and it is what lets a player tell friend from foe at a glance when everything else has changed.
- **V8. Riflemen of the Signal Age ride only on the march.** They climb down to stand and fight, with the trucks parked behind them. It is a picture only: the simulation knows one company with one speed.
- **V9. White smoke belongs to black powder.** Handguns and cannons make round clouds as in the battle picture, rifles make wisps, and from the Flight Age on tracers and rockets show who shoots at whom.
- **V10. Aircraft keep a runway outside the town.** Six aircraft do not fit on a building plot. The runway is laid on the best ground near the airfield (`render/airstrip.ts`). It is scenery: nothing in the simulation stands on it or is stopped by it.
- **V11. Rails, paved roads, quays and trade boats follow the age of the town,** and a town with a real dock loses its scenery boats, so nobody takes a picture for a ship.
- **V12. What the review of the later ages changed.** Guns fire at a wall only from within range, once a second for each company, for before that every gun sent to a town fired from wherever it was. Aircraft roll out along the runway, land on it and taxi to their place: six on each side, and more than twelve wait in the sheds, unseen. A rival's road keeps the look it had when you last saw it, so asphalt or new rails do not betray their age.

## Below ground

- **T1. What a town on wagons carries cannot be dug for.** A Tamsi town has no mound, so miners find nothing under it and guns have nothing to crack. Its gifts are lost or taken on the road instead. This goes by the town and not by its owner: a mounded town the Tamsi capture can be dug under, and so can anything else that stands on its layers, the steps of the Keth included. Tamsi miners dig under other towns like anyone's.
- **T2. A broken room does the same harm whoever breaks it.** Miners and heavy guns both call `breakGift`: the gift is lost, scholars reading there come up, and the two buildings above it crack. A cracked building stands empty until it has put itself up again, more than half from the start. That is felt at once, heals by itself and needs no button.
- **T3. A tunnel is slow, and heard for the second half.** Miners start within 14 metres of the foot of the mound. Digging takes about a hundred seconds to a room under two layers, and longer under a taller mound. The town hears them 20 metres from the room, about 45 seconds before they are in. Calling up miners takes 12 seconds, and they dig half as fast again under their own town, so whoever has a workshop and answers within ten seconds or so is in time. With no workshop near, there are still the men at the mouth to drive away. Powder makes digging faster and louder.
- **T4. The mouth is on the surface, and so is its weakness.** The company stays there in plain sight, and its tunnel is gone when it breaks, dies or is ordered away. The people of the town see soldiers outside but do not know what they are at. Soldiers of the town's side within 35 metres of the mouth do, so a patrol gives the alarm early. If plain sight from the walls were enough, nobody would ever need to listen.
- **T5. One tunnel for each nation under each town, and one company in it.** Three at once could not be followed, let alone answered. When a group is told to dig, the nearest miners go and the rest carry on.
- **T6. A counter-tunnel is met, not aimed.** The player says "Dig to meet them" and nothing else. Both dig along the same line, so they always meet. Three men abreast fight there, the home side a quarter harder, and nerve decides as it does above. Fresh miners stop fresh miners, and veterans can fight their way through. Attackers learn of a counter-tunnel only when it breaks into theirs.
- **T7. A break-in also brings down part of the wall above,** two fifths of a full section, on the side the tunnel came from. Digging is then a way to open a town, as well as a way to rob it.
- **T8. Nobody digs under water.** Attackers have to cross a river before they break ground. Defenders are inside the ring already.
- **T9. The alarm stays until it is answered or over.** A card on the bar counts the seconds down whatever is picked or being placed. The alarm key goes to a tunnel nobody has answered before any other alarm, and from there to the next one. "Dig to meet them" sends free miners, or else calls some up, who keep the order until they are ready. Miners at work in a tunnel of their own are asked last. When it is too late for that, the card says so and names the other way: drive off the men at the mouth.
- **T10. Fair and hard computers dig and answer, easy ones do neither.** They follow the same rules as a player: miners go below only where the army has drawn up, and a computer without a workshop near the town cannot answer.
- **T11. Everyone knows what a known town has buried,** as before: a Turning is told to all, and so are its burials. The cut draws a rival's mound as it was last seen, so layers added since cannot be picked until somebody goes near. One side of a mound in sight is enough to see all of it.

## Old mounds, lookouts and rare goods

- **L1. A map for more than four has more than seven mounds:** eleven for five or six, thirteen for seven or eight. Seven would leave some of them with none in reach. The odd one lies in the very middle and is the deepest. Every start has one of its own at about the same distance, the rest lie where both sides want them, and two that face each other hide the same gifts.
- **L2. Someone has to be there to settle a mound:** scouts, a company, or your own land over it, and no rival beside it. So a match on Seven Ruins is a race on foot, and scouts matter past the first minutes. Settling can be planned before anyone arrives, and it costs less than founding a town.
- **L3. The new town starts in the first age on a tall mound.** It has the height, the layers and the gifts at once, but not the later age. A ruin somebody studied before can be studied again by a new owner.
- **L4. Two buryings of one age share a layer.** A ruin can hold an age that its new town has yet to pass, and two layers with one name could not be read.
- **L5. What a ruin holds is known to whoever has seen it once,** and stays known. Before that, its tag says only how deep it is. At first it showed only while somebody stood there, and players in the playtest had to write it down.
- **L6. Two lookouts for each town,** 45 metres apart. With more, the cheapest way to own the map would be to fill it with towers. Scouts cannot burn one, or the first scouts would end them all.
- **L7. Everyone has the same first rare good, out of reach of the capital but in reach of a second town.** The others lie further in. Oil is left out where a match ends before the Engine Age, and amber where there are no pacts to buy.
- **L8. In a match of two, the middle mound lies between two rivers** and has room for only two fields. It has the most gifts and the least bread.
- **L9. A crew of four works a rare good, and more would add nothing.** They are taken first once a town has twelve people. The nation has the good while they work it and a road leads home, and for twenty seconds after, so a rider who gallops past takes nothing. A raid has to stay.
- **L10. Everyone hears who settled a ruin,** as they do of a smoke. The others have to know that they must look elsewhere.
- **L11. Lookouts keep clear of fields, pits and old mounds,** so a tower never stands in the way of what a town could work.
- **L12. A refusal says nothing about what you have not seen.** To settle a mound or to build beyond your border, you need people there, and that answer comes before every other. Otherwise the button would work as a radar for hidden goods, towns and borders.
- **L13. A stripped town cannot be settled again at once.** Its people hide in the walls for as long as they would have resisted a captor. Without this, stripping a town and settling its ruin gave more than capturing it, and sooner.
- **L14. A town is not founded on top of a rare good that its owner knows of,** because nobody could work it then.
- **L15. A lookout left alone mends itself,** 5 points a second, so that a raid has to be finished to count.
- **L16. Computers leave a contested mound for another,** unless they have soldiers to win it with. Two sets of scouts used to stare at each other on the middle mound for minutes.
- **L17. Measured over 40 matches between fair computers on each map:** the first seat wins 53% on Two Rivers, 53% on the Broken Ridge and 46% on Seven Ruins. The middle match takes 20 to 21 minutes. On Seven Ruins 3 of 40 are still open after 40 minutes. The first mound there is settled after two to five minutes.

## The sea, Oru and Veyle

- **O1. Where boats go follows from the land alone.** Water deeper than a hand floats a boat, fords can be sailed slowly and waded, and two places are joined when their water is. Nothing about it is saved, so a save from before needs no change.
- **O2. A dock stands on an ordinary plot, and its pier on the nearest shore.** A town has room for three piers and needs open water within 84 metres. A lone pond does not count.
- **O3. A sea road costs 80 timber and no lanes.** It carries less than a widened road, but nobody on foot can stop it. It adds to the road between two towns instead of replacing it.
- **O4. More warships than friends within 60 metres of a pier shut the port after four seconds, and it opens as fast.** Counting strength, not single boats, means that a blockade is broken by winning at sea and never by sneaking past. Trade ships wait outside instead of sailing to their end, and sink when a warship comes within 24 metres.
- **O5. Boats and soldiers only shoot at each other,** except at a ford, where both can reach. Archers on the shore are the answer of someone without a dock.
- **O6. Crews need no bread.** They live off the water, so a blockade ends when somebody fights it, not when a timer runs out.
- **O7. Oru live on an island in a moat with two causeways,** made at the start of the match on any map. They have four plots on rafts beside the twelve on the mound. Rafts can be burned by warships and by nobody else. Their Turnings take a tenth longer, and what runs on fuel costs a quarter more (see E9). A third longer was long enough to be caught, and short enough to still be worth it. Half as long again lost them too many matches. In 80 matches between computers each, they won 49% against a people without rules and 46% against Veyle.
- **O8. Every dock of a Veyle town brings a merchant every 25 seconds,** with whatever the nation has least of. In return their own people cut, dig and mine a fifth less, and farm a little less. They start with a dock. The less they can do without the port, the more a blockade hurts, so these numbers set how helpless they are: a Bronze Age town with three docks loses 43% of its goods while its port is shut, and one with a single dock 21%. In 88 matches between computers each, Veyle won 57% against a people without rules and 59% against Oru. That is a little too often, and is left so because people will shut their port sooner than computers do.
- **O9. Gifts are bought out of ruins, and no player has to agree.** A ruin is what a stripped or old town leaves behind. Each one bought makes the next half as dear again, a layer holds six at most, and nobody sells with soldiers at the ruin. The gift travels as a cart and then a ship, and can be lost on the way. A match with Veyle in it always has two old mounds, or they would have nothing to buy.
- **O10. A ruin out of sight sells an unknown gift.** Seeing it first lets you choose, which gives scouts and lookouts a use for Veyle.
- **O11. In the setup, "all alike" stays the first choice for a people** until all four have rules of their own.
- **O12. Computers buy boats only with people to spare.** The next Turning needs hands, and boats called up too early made them lose. A port in danger comes before that.
- **O13. In an online match every people plays by its own rules,** because each player picks one in the room. Since 2.8 that is true of all four.
- **O14. What the separate review changed.** Docks take the widest water in reach, where some had been given a closed-off part of the Oru moat. Only boats in the same water can shut a port. A gift cannot be bought without room for it. Sea roads follow their piers when a Turning moves the shore. A town whose clay or metal was pushed out of reach by the new shores gets a pit of its own.
- **O15. What the separate playtest changed.** Rivals hardly ever shut a port by themselves, so a rival that knows a Veyle port now gets a boat before most other things: on Fair and Hard they shut it in 12 of 12 test matches, between minute 10 and 18, and on Easy now and then. Boats sent onto land keep to their own shore instead of sailing round to another river. "Shut a port" takes a click on the town as well. The game says how many companies shut a port, what opens it, what a dock brings, and what a second gift of a kind adds.
- **O16. A pact opens a port.** Boats of someone you have a pact with count neither for nor against it, sink nothing of yours and burn no rafts. Allies' boats help to break a blockade.
- **O17. Boats and the later armies.** Boats are refitted in their harbour, which can lie too far out to count as near the town. Gun ships sent against a town sail up to its pier, so that they shut the port and shell the wall at once. Aircraft strike boats, but rob neither carts nor trade ships.

## Keth and Tamsi

- **R1. A Keth town stands on two steps, which are layers with nothing in them.** So height, sight, stones and tunnels need no second set of rules: miners can dig into the steps and find nothing there. Their home is raised on a shoulder of land with a mountain behind it, on any map.
- **R2. The climb costs grain, and only grain.** A field gives 1.4% less for each metre it lies below the town, so about an eighth less at the start and more with every Turning. In return Keth hold about half as much land again as anyone else from the first second.
- **R3. An old mound is an old mound, whoever settles it.** Keth get no steps there and Tamsi no wagons.
- **R4. Fresh grass is the reason to move.** Fields of a new Tamsi camp give an eighth more, and after ten minutes on one spot a seventh less than those of others. Without it the best town would be one that never moves.
- **R5. Moving is packing, a road and a camp.** Packing takes 12 seconds with the ring open, and cannot begin with an enemy within 75 metres. On the road nobody works, trains or builds. At the end the ring stands at half strength, new fields and pits are laid out, and the roads open after 15 seconds. The wagons can be sent elsewhere on the way. They go to any ground somebody has seen that no known rival holds, at least 60 metres from the last camp and clear of water, or every camp would dam a river. A town on the road counts as moving even to those who build: no road leads to it until it camps.
- **R6. One company is enough to rob a town on the road.** Wagons stand while an enemy in good order is within 16 metres of any of them, first or last, and every eight seconds he takes the newest gift, unless someone keeps him fighting. So a few guards help even when they lose.
- **R7. A robbed gift travels to the robber's capital in a cart.** Whoever stops the cart has it, so a robbery can be put right. With no way home by land it arrives at once.
- **R8. A town can be taken on the road.** The captor's wagons then roll to the nearest free place. Stripped wagons leave no ruin, for there was no mound.
- **R9. Rivals lose track of a town that leaves.** Those who knew it hear that it left, and must find it again. The map no longer shows them the land around it either, and an order to move never tells of towns or enemies nobody has seen. While a countdown to victory runs, a town that decides it is known to all. A capital stays the capital wherever it camps, so the way to win by conquest does not change.
- **R10. A landmark stays where it was built,** and waits while its town is away. Rails are taken up as well, and come back as a road.
- **R11. Tamsi ride without a stable, and their towns cost less:** a quarter at first, a twentieth since E9. Without this they won 25% of 40 matches between computers against a people with no rules of its own. With it they win 53% of 32.
- **R12. Computers move for grass, when nobody is near, and flee only when a fight is hopeless.** Fleeing earlier lost them more than staying. They hunt the wagons of others on the road.
- **R13. Measured over 24 matches for each pair, between fair computers on Two Rivers:** against a people with no rules of its own Keth win 54% and Tamsi 50%, and Keth beat Tamsi in 42%. Before the changes of R17, over 20 matches, Tamsi beat Oru in 60% and Keth beat Veyle in 65%. Tamsi move four to six times a match. The fine balance belongs to 2.10.
- **R14. Cutting open a Tamsi town shows bare earth, and their gifts on open wagons before the ring.** The three empty ones wait for the next Turning. What is not in the ground is not drawn there.
- **R15. The saved world has version 5,** because towns now remember steps, wagons, camp and journey. Older saves are refused, as before.
- **R16. Keth can cut two more steps,** for clay and timber, whenever no enemy is near. The town stands higher at once and for good, and so does everything carried up to it. Without this the climb was only something that happened to them.
- **R17. What the separate review and playtest changed.** A town could pack, turn back at once and have fresh grass and half a ring for nothing. Roads were built to wagons on the move and ended in a meadow. Only the middle of the column could be robbed. The place for a camp was chosen blind, and now good ground is marked and the bar tells the time on the road and the pits in reach. The ring packs and forms in stages. Keth walls are low terraces without towers, so that the houses show, as in the concept picture.

- **R18. From the Bell Age on Tamsi riders look further out.** Every other town rises with each layer, sees further and so owns more land. A town on wagons never did, and over seven ages Tamsi won 40% of their matches although they won 61% of the short ones. Now each layer after the second widens what their towns see. Fresh grass gives a little less than before, which only the short match feels.

## Pacts

- **P1. One pact at a time between two players, on a ladder:** trade, then shared sight, then alliance, each with everything before it. Three separate pacts between the same two could end at three different times, and nobody would know where they stand. The next step replaces the one before and renews the promise.
- **P2. Any pact is peace.** Two who trade and kill each other at the same time make no sense to watch. Whoever wants to attack has to end the pact first. Only an alliance also opens gates, shares land and shares bread.
- **P3. A pact is promised for five minutes and always ends with 30 seconds of notice.** So nobody is stabbed in the same second. Ending it before the five minutes are up is breaking it early, and costs all trade with that player for the rest of the match. Later it costs nothing. They can still share sight or ally, without carts, so a war against a leader stays possible.
- **P4. An offer stands for a minute, and silence is a no.** After a no, the same step or a bigger one cannot be asked for three minutes. That keeps computers and people from pestering each other. Two who offer the same thing have agreed. You have to have found a town of theirs first.
- **P5. Trade is a real cart** from capital to capital every half minute, with 15 of what the other has least of. It can be robbed by a third player and pays toll to a buried market on its way. Where no road on land leads there, the goods arrive by boats nobody sees, because a map must not take trade away.
- **P6. Pact friends do not win together.** A victory is a team's (S8). So every pact has an end in sight, and that is what makes it interesting.
- **P7. Computers give a reason for every yes, no and end,** from a list of sentences (`data/pacts.ts`), and decide only by what every player can see. They refuse when only two sides are left, when you broke your word to them, when you are too strong or when they have peace with half of the others already (with more, a match of four stood still for an hour). They keep their word for the five minutes, except against somebody who is about to win. Hammer trades only when it is afraid, and Wolf turns on a weaker neighbour once it may.

## The ways to win

- **W1. Every countdown is told to everyone, with where it stands and what would stop it.** The towns it depends on become known to all, and for the Long view the lookouts too. With one side left there is no countdown.
- **W2. Deep roots has one clock for each capital** and starts again from nothing after one broken gift. Only the capital counts, so an army knows where to go. It is not offered in the three-age match.
- **W3. (In long matches it opens later: see A12. With three sides or more it asks for less land: see E3.) The Long view counts land you own,** not everything in sight. The design says "in sight of your towns". But tall towns see over each other's land, so two equal nations could both reach 60%, and a match that began with old towns was over in six minutes. Owned land is what a town or lookout sees better than any rival, it can only belong to one, and it is the coloured border on the screen.
- **W4. It is held for four minutes** instead of two. In two minutes an army cannot cross the map and break a wall, so nobody could have stopped it.
- **W5. Computers go for the Long view too.** From half the land on, a computer that leads puts up lookouts at its border. Its rivals burn them, march on its towns and ally. Before, matches between computers were won by conquest only, and one-sided ones dragged on. Over 60 matches of three ages, 85% now end within 15 to 25 minutes (65% before), 21 minutes in the middle, and none is still open after 40. In several a burnt lookout stopped the countdown, once with 76 seconds to go. Open: with three or four rivals many still are after 50.

## Study and landmarks

- **K1. A study costs hands and time, not goods.** Two people leave their work for 90 seconds, and at least eight must stay above. The price a player feels is the idea that is lost.
- **K2. The fork is settled when the scholars come back,** as the first of its kind that the nation has not opened. Nothing about it is stored, so two studies of the same kind can never lead to the same fork.
- **K3. A choice waits as long as it takes.** The game reminds the player every 45 seconds, but never chooses for them.
- **K4. A captured town can be read again by its captor,** in every room that is still whole. Old layers are the best prize, so they keep something to give.
- **K5. What does nothing yet is not offered.** Ideas and landmarks about ships, aircraft, miners and the Deep roots clock name what they need (`needs` and `soon` in the data). They appear by themselves when it is there, and a test fails if one is offered too early.
- **K6. A landmark stands on open ground near a town,** beyond the foot of any mound the town can still grow, and nobody walks through it. Up on the mound it would be buried by the next Turning. It belongs to its town: it is taken with it, and gone when the town is stripped or left empty.
- **K7. Several nations can race for one landmark,** each with one rising at a time. The full price is paid at the start. Whoever finishes first keeps it, and the others get half their price back. After a tie it goes to whoever began first.
- **K8. Enemies burn a landmark by standing near it,** as they do with camps. Work stops while they are there, and what is left mends slowly afterwards. One that burns gives nothing back and is open to everyone again. Nations at peace do it no harm.
- **K9. Everyone sees every landmark and how far it is, through any fog.** The design wants the race watched, and a race nobody can see is only bad news.
- **K10. Computers choose ideas by lot, leaning towards their character** in about seven of ten cases. The lot is fixed for the match, so a loaded save goes on alike. They leave a landmark that a rival has a third of, and fair and hard ones send two or three idle companies to burn one that is weakly held.
- **K11. Measured over 60 matches between fair computers, 40 minutes each:** both ideas of every fork on offer were taken, 11 ideas for each side in a match. Six landmarks are finished in a match, one in ten starts is burnt, and few races are lost, because computers seldom begin what a rival is ahead with. The middle match takes 23 minutes as before, but one in ten is still open after 40 minutes, where it was one in a hundred. Weaker ideas for the defender did not change that. Learned nations simply refill their armies faster. Deep roots and the Long view will end such matches (area 2.4).
- **K12. What the separate playtest changed.** Good ground for a landmark is marked while you look for a place, for most of what looks open is too close to the town. A landmark can be picked to read what it does, and the Ideas button lists all that a nation has learned. News of a rival's landmark says that it serves them alone. A waiting idea does not stop more people going down. A company of fewer than five men neither stops the work nor burns anything, and a study ends when hunger or war leaves nobody to read. The builders flee from a burning landmark, and one that is lost comes down in its own dust.

## Balance of the whole game

- **E1. The later ages cost more of everything, and people come back faster in them.** By minute 30 nations sat on thousands of grain and timber that nothing asked for, while every lost battle emptied the towns for ten minutes, so the first defeat decided the match. The Bell, Engine, Flight and Signal Ages now ask for grain too, and people arrive 1.3, 1.6, 2 and 2.5 times as fast. The first three ages keep their numbers.
- **E2. The weaker side waits behind its walls.** Computers used to send each new company out alone against the whole army before the gate. They now gather in a town with a whole wall and come out together. They begin a Turning although a raider or two hang about, take the nearest town first when there are several rivals, and never fill an army with riders alone.
- **E3. The Long view asks for less land the more sides began:** 60% for two, 50% for three, 40% for four, down to 28% for eight. The design says 60% and calls its numbers starting points. With four sides nobody ever came near it, and only 27% of the three-age matches had a winner within the hour. With three sides or more a running countdown stops only some points lower (33% for four). Everyone beats down whoever leads, and with one line for both, every lost field started the four minutes over. It goes by the sides that began, so nobody's fall moves the goal. In a match of seven ages word of it comes one age ahead, because the Signal Age can start the countdown at once.
- **E4. A short match between two sides is played as before.** What helps in long matches made it slower: 57% of 120 matches ended in 15 to 25 minutes, not 76%. So E2 holds only for more than three ages or more than two sides, and only above easy (`isLong` in `ai/rivals.ts`).
- **E5. Nobody waits for the clock in front of an empty capital.** Computers leave capitals alone for the first half hour of a long match (A11). A playtest found 40 companies standing six minutes before open gates and four people. From about minute 30 such a capital is taken at once.
- **E6. Everyone who would lose by a countdown marches at once,** and none of them waits until it is strong enough alone. That does not always stop a strong leader, and should not.
- **E7. Landmarks are judged by giving them away.** Whoever leads builds the most landmarks, so the winners have nearly all of them, and that says nothing about what they are worth. `npm run balance -- --set landmarks` gives one side a landmark for nothing and counts how often that side wins.
- **E8. GitHub plays the matches.** `[balance long,four*6]` in a commit message on a branch plays those sets there, with `@main` behind a set to compare with. The numbers stand in the summary of the run.
- **E9. The four peoples are balanced over both lengths of match.** Tamsi won the short ones and lost the long ones, because their computers took the capital on the road, where whoever met it had the town and all its gifts. In 120 matches of seven ages each, against a people without rules, they won 38% that way and 65% when nothing ever moved. So in long matches their capital stays, and the smaller towns still go for grass. Their new towns are now nearly as dear as others and fresh grass gives less, while their rings hold better and tanks and trucks cost them a third less. Oru turn almost as fast as anyone, and pay a quarter more for what runs on fuel. Over 216 matches of seven ages between fair computers Oru win 53%, Keth 44%, Tamsi 52% and Veyle 51%, and over 144 of three ages 47%, 51%, 51% and 50%. Single pairs still differ more, such as Oru against Tamsi in the short match (29%).
- **E10. Easy goes to war.** It was told to wait 18 minutes, but then never had the ram and the two companies that a town with walls takes, so a match against it had no danger at all. Shortly before minute 18 it now calls up its three companies, whatever they cost its fields. A scripted beginner still beat it in all of six matches, and a player who does nothing loses in most.
- **E11. Nobody may lock up under arms.** A computer whose people were all soldiers waiting far out never had the hands for its next Turning, and stood for an hour before a town of four. In long matches such soldiers now go home for the Turning, wherever they stand.
- **E12. With more than two sides the Long view opens with the last age, in short matches too.** The smaller share of E3 let matches of four on Seven Ruins end after 12 minutes, before an army had reached anyone.

## Later armies and ages four to seven

- **A1. The bell has a price that is felt at once.** Everyone goes behind the walls, twice as many throw stones and the square is twice as hard to take, but nobody works. It falls silent by itself 20 seconds after the last enemy has left, so forgetting it does not ruin a town.
- **A2. Standing troops are bought with metal, farmers with bread.** They cost half as much again, start a rank higher and need no home, but draw grain and metal every minute. A minute without pay and they leave, whatever they are told. Others move into their homes meanwhile, so when they are sent home only as many stay as the town has room for. So a rich nation can keep its fields full in a war, and a raid on its roads hits its army too.
- **A3. A refit costs half of a new company and takes 15 seconds** at a town of the later age, with no enemy near. Name, banner, rank and record stay. The same order fills the ranks. It starts with the Bell Age, so the short match has no new button. It is cheaper than a new company, or nobody would bring an old one home.
- **A4. Cannons outreach the stones, so a wall alone stops being enough.** From the Bell Age a town must send someone out against the guns. Walls are much higher from then on, or the first gun would end every match.
- **A5. Guns crack a mound from the top.** The newest gift goes first, because it lies nearest to the shells, and miners remain the way to reach the oldest ones. The damage on the way to the next gift heals when they stop. A gift once broken stays broken. It is an order of its own, because whoever means to keep the town would rather have its gifts whole.
- **A6. Rails replace a road and need no new site.** Trains carry far more, and armies march faster along them, but one lost train is several lost carts. So the later nations are richer and easier to hurt.
- **A7. Aircraft repeat their order until they are told to stop.** They fly out, circle, come back for fuel and set out again by themselves. Two wings for each airfield. They land on a damaged one too, or one broken gift under it could end a whole air force. With no airfield left they are lost. They see over every hill, and that is their main use. They take no ground, and machine guns, rocket teams, warships and other aircraft bring them down.
- **A8. Aircraft reach 280 metres.** The map of two players is 512 metres wide. With more, one airfield would cover all of it, and where it stands would not matter.
- **A9. Radar belongs to the Signal Age** and shows aircraft and companies around a town whatever stands between.
- **A10. The later Turnings cost much more than first planned.** At the old prices the Engine, Flight and Signal Ages followed each other so quickly that their armies never met.
- **A11. Computers do not storm a capital early in a long match.** With seven ages the first good attack used to end it in the Road Age. They still raid, and fight over the smaller towns. This applies only to matches of more than three ages, so the short match plays bit for bit as before.
- **A12. In a match of more than three ages the Long view opens with the Signal Age,** when radar comes, or with the last age if that is earlier. With it open from the start, all 12 test matches ended by it after 19 to 35 minutes, and none saw the Signal Age. Opened with the Flight Age, they ended four minutes into it, so aircraft hardly flew. The short match keeps the rule as it was.
- **A13. Measured over 12 matches of seven ages between fair computers:** all end, in 34 to 47 minutes, seven by conquest and five by the Long view. A side reaches the Flight Age in ten of them and the Signal Age in six. Open for the balance work of 2.10: standing troops are the better buy wherever there is plenty of metal, rails gain little on a road that has four lanes already, and a computer army that finds no way to a town asks again and again.

## Setting up a match, lessons, and one interface

- **N1. One table sets up every match.** Each player is a row with a people, a side and a strength, and rivals are added one at a time up to seven. Presets (two sides, all easy, fair or hard) fill the table and nothing more, so there is no hidden mode. The last choice is kept. A match with everyone on one side cannot start, and the card says so.
- **N2. The card shows the very land you will play on,** drawn with the painter of the small map. It shows hills, water, woods and your own start, but not where rivals begin or what is hidden, because finding that out is part of the match. "Another land" draws a new one.
- **N3. "All alike" stays a choice beside the peoples.** It is how the first match and the short match have been balanced. A people is offered once its ways are built (`OPEN_PEOPLES` in `ui/setup.ts`).
- **N4. A network match can have all seven ages too.** The host chooses.
- **N5. The buttons of the areas stand in one low row above the bar.** Big buttons in the bar are for what every town or army does all the time. As big buttons, the eleven that a late town can have covered half the land.
- **N6. Study, landmark, bell, refit and rivals have keys,** which can be changed like the others. They work from anywhere: with no town picked they mean the capital. Keys a player chose before are kept.
- **N7. Lessons outside the first match come one at a time, when something first matters,** and are done by doing. Between two there are 20 seconds of quiet, and none comes while enemies are near, except the five about a danger that is happening. One that nobody follows leaves after two minutes and comes again in another match. One that was done or closed never comes again, unless the player asks for all of them in the settings.
- **N8. The first match still teaches only its own steps,** but a danger may interrupt it, and study may come up while it waits for an army. "Stop the lessons" stops all of them for that match.
- **N9. The book under "How to play" is written from the game's own numbers,** the hints under the mouse and the texts of the lessons, so it cannot fall behind them.
- **N10. What beats what is worked out from the numbers** (`strongAgainst` and `weakTo` in `ui/hints.ts`), so a change of balance changes the hint.
- **N11. A tip covers as little as it can.** It tries the places round what it explains, and takes the one that hides the least of the other cards.
- **N12. A list, a lesson and the card of the rivals share the right side of the screen, so they take turns.** Opening a list closes the rivals, and opening the rivals hides the lesson. While a list is open a lesson shows its name only. A lesson about a danger closes the card of the rivals. On a small screen a long list shows names and prices, and the tips have the rest.
- **N13. When the place to click is out of view the lesson has a button "Show me",** and while something it asked for is being built it says to wait. Before, a newcomer who pressed whatever glowed called up four companies of miners.
- **N14. Keth and Tamsi have lessons of their own,** for cutting a step, moving to fresh grass, wagons under attack, and a rival's town seen on the road. While a town of yours is on the road no other lesson comes, unless it is about a danger. Lessons that speak of guns and mounds leave towns on wagons out, because nothing lies under them.

## Speed

- **A tick is worked out before it is due.** Alone, the match loop begins the next tick when 40% of the wait for it has gone by, and does a share of it in each picture (`Match.ahead`). A long tick then costs a little of several pictures and not all of one. The price is that an order given in the last 60 ms before a tick waits for the one after. Systems and bots are generators that yield where the screen may draw. The result does not depend on where a tick was broken off, and a save, a hash or the next tick finishes it first.
- **Not in network matches.** There another machine may ask for the whole world at any time, so ticks run in one go.
- **Layers draw the last whole tick.** Between two ticks `world.tick` is one ahead and companies may have moved already. A layer that remembers where something was reads it once for each `tickOf(view)`, or uses `Glide`.
- **Asking whether there is a way is not finding one.** `hasPath` and `Finder.joined` compare which part of the land two places are in, which costs next to nothing. A search that fails goes through half the map.
- **A failed search costs the size of the land it could reach.** Before, it was the number of steps it happened to take, up to 5% more. It must not depend on what is remembered, or an opened save would share out its searches differently.

## The Chronicle

- **H1. One land, drawn once.** A Chronicle has a square kilometre with eight starting places, and all seven matches are played on it. So the river by your first town is the same river in the seventh match, and the map between matches shows the ground that you will fight on. Nations start at any of the places, or wherever their town stands by then.
- **H2. Between matches what stands counts:** towns, layers, buildings, roads, ruins and companies. Sieges, half-dug tunnels, carts on the road and half a Turning end with the match. Wagons on the move are back at their old camp. An old company that is running or taking up new weapons when it ends still counts, and one that was only being called up does not.
- **H3. A Chronicle is not a saved match.** It is a small file of its own that says what stands where. Saved matches break when the rules change, and nobody should lose a story of seven evenings to an update.
- **H4. A name that still stands on the map is not given twice** on such a land. A new town called like the ruin across the river would spoil the story.
- **H5. The Chronicle is for one player.** The design speaks of "your story" and of a map that you made yourself. Playing one together can come after 1.0. Nothing in its data stands in the way.
- **H6. One Turning for each match.** The first match goes from the Reed to the Bronze Age, and each one after it opens in the age where the last could end, up to the Signal Age in the seventh. So your town goes through its seven ages once in the whole story, and its mound is as tall as the story is long. There are six Turnings and seven matches, so the fourth has none for a capital: it is the war of the Bell Age. Whoever did not come so far in a match gets there in the quiet years after it, and buries what stood there. Nobody looks after that burial, so one of its three gifts is broken.
- **H7. All nations keep their seat in every match.** Those you march against stand on one side, and you on the other with one ally at most, because with two the war would be fought without you. Everyone else stands aside: their towns are on the land, at peace, and cannot be harmed. So the land in a match is the one on the map.
- **H8. A big nation comes with a few of its towns.** The capital and those next to it take orders, one in the first match and up to four in the last. The rest look after themselves, as free towns do. They are still yours, still in sight, and can still be lost.
- **H9. The weaker side gets companies and goods, not towns.** What stands on the map is never changed to make a match even, because it is your history. The side with less in towns, ages and gifts has up to 1.8 times the companies and goods. A nation that has fewer towns than you founds one in the quiet years, and strangers who land later in the story have two or three towns from the start.
- **H10. Deep roots has to be earned in the seventh match.** It opens in the Flight Age, so eighteen gifts need one more Turning in the open, and then the eight minutes. A gift that was lost in an earlier war, or in quiet years, is missing here, which is what makes a Turning in the match worth its risk. Gifts that were carried off from others can stand in, but a layer keeps four at most between two matches, so nobody hoards the win.
- **H11. A lost war never ends the story.** The winner empties your capital and goes home, and your people come back to the mound. It costs the newest whole gift, half the buildings, the towns that were taken, and often the ally. Companies are lost as they were lost in the match, and if nothing was left, half of the old ones find their way back. Then the way back to a lost town is among the next marches. A match given up counts as lost.
- **H12. A march is a reason.** There are eight kinds: strangers who have landed, the walls of a rival, the way back to a town you lost, a ruin that a rival wants too, a neighbour who asks for help, two rivals at once, turning on an ally, and the last war. Two or three are offered, first of all against different enemies, and what they say is read off the map.
- **H13. Friends are made in war.** Whoever you help becomes an ally. So does a nation whose capital you take and set free. An ally may leave after a lost war, and a rival whom you beat without taking its capital may ask for peace.
- **H14. Your best companies come along, up to two in the second match and eight in the last,** chosen by rank and by men felled. They bring name, rank and record, and carry what the new age makes. Boats and aircraft stay, because the next war may have no water or no airfield.
- **H15. The seventh match is always the last,** won or lost. It is against your strongest rival, or against all of them.
- **H16. Everyone knows the land from the first second** in a match of a Chronicle, and where every town stands. You have been looking at the map. What moves on it has to be found, as always.
