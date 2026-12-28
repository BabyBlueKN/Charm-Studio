## Changelog

### 2026-12-27 - 3D Splitter - Every colour its own part

- **Every colour its own part**: a choice in Split it for me, beside Natural parts. Each area of one colour becomes a part with a name that says where it lies ("Left sleeve, red"), so that a part prints in one filament. It is the same plan, list, preview and number of parts as before; shades of one colour count as one, and specks take the colour around them.
- **What keeps a second colour is listed with the reason**: too thin (under two lines of the nozzle), too small to hold, hidden behind another part, painted on bare skin, light or shade of the same colour, an eye with its lashes, or left on because it is not ticked. The scissors beside it take it off all the same. The list follows every change of the plan.
- **No poor parts**: before an area of colour comes off for good, the cut is looked at. An area that could not be put back on, as a cuff round an arm, or that would leave a wall beside it too thin to print, stays on, and the app says which and why.
- **A connector for parts that lie against one with its own**: a peg or taper made with the cut holds a part only on what it was cut out of. An arm in a sleeve, or a flower on the hair, was counted as held by the sleeve's or the hair's own peg and got nothing; now it gets one where there is room, and where there is none the list says so instead of "Its own taper". A sleeve keeps its peg in the list after a stripe was cut out of it. Models kept before keep their pegs as they were (peg layout 11; 9 and 10 belong to work that is not in yet).
- **A small gem in its setting** is a part of the plan again, though it is flat: it is round and has a groove all round it.
- "Parts, at most" does not limit this choice, and a number of parts set on the plan now counts in the cutting too: before, the cut stopped at the most parts the plan was made with.
- Sleeves off the shoulder that meet in front are called sleeves again and not gloves, when the bare arms come out below them.
- A model that cannot be taken apart this way gets its usual plan, and the app says so.

## Test results

### 2026-12-27 - every colour its own part

- **Six private figures, 150 mm tall, in Node**: 20, 18, 20, 32, 21 and 30 parts with the body (the usual plan has 12 to 16). Planning took 77, 111, 66, 90, 59 and 47 s with three plans at a time on a shared PC. Every colour left on a part is listed with its reason, and all twelve eyes stay whole.
- **One of the six really cut**, twice, on a shared PC. First 29 parts in 51 minutes: the check found one that cannot be put on (a cuff round an arm) and a wall of 0.21 mm. After the repairs 28 parts in 40 minutes: the cuff stays on and is said so, and the check finds nothing stuck and no thin wall, only two flakes. The parts without a connector (both arms, four small flowers and seven stripes the first time) are small or have no flat face with room: the list of connectors says so, and they are glued. NOT TESTED in print; the other five were planned, not cut.
- **The walk test that ran out of time**: it gave 400 s to the list of the plan, which goes away the moment cutting begins, and so only 200 s to the cutting itself. That took 98.8 s here with one other job running, and more than 200 s on a busy PC. It now waits for the end of the cut itself (`planCut` in e2e/side.ts), as does the test of the gaps.
- **A fault found on the way**: the check of a small piece of surface failed ("offset is out of bounds") when it had an odd number of triangles; three stripes of that figure lost their connector by it. It has a test now.
- **Height of the cutting step**: 409 px, 357 before. The new choice is the first one of Split it for me, so it is in sight; all of the step still shows without scrolling, which is tested.
- **The gem**: on the six figures the plan gains that one part and nothing else changes; a test on the doll.
- **Unit tests**: 7 on a made-up doll with patches painted on (what comes off as painted, what stays and why, that no second colour goes unsaid, taking it off anyway), one for the names of sleeves, one for the number of parts in the cutting.
- **Browser**: `every-colour.spec.ts`, by keyboard, in both themes, 768 to 1440 px with wide letters, with axe.
- The sizes under which a part stays on (0.84 mm wide, 5 mm long, 10 mm2) are NOT TESTED in print.
