## Changelog

### 2026-12-27 - 3D Splitter - Every colour its own part

- **Every colour its own part**: a choice in Split it for me, beside Natural parts. Each area of one colour becomes a part with a name that says where it lies ("Left sleeve, red"), so that a part prints in one filament. It is the same plan, list, preview and number of parts as before; shades of one colour count as one, and specks take the colour around them.
- **What keeps a second colour is listed with the reason**: too thin (under two lines of the nozzle), too small to hold, hidden behind another part, painted on bare skin, light or shade of the same colour, an eye with its lashes, or left on because it is not ticked. The scissors beside it take it off all the same. The list follows every change of the plan.
- "Parts, at most" does not limit this choice, and a number of parts set on the plan now counts in the cutting too: before, the cut stopped at the most parts the plan was made with.
- Sleeves off the shoulder that meet in front are called sleeves again and not gloves, when the bare arms come out below them.
- A model that cannot be taken apart this way gets its usual plan, and the app says so.

## Test results

### 2026-12-27 - every colour its own part

- **Six private figures, 150 mm tall, in Node**: 20, 18, 20, 32, 21 and 30 parts with the body (the usual plan has 12 to 16). Planning took 77, 111, 66, 90, 59 and 47 s with three plans at a time on a shared PC. Every colour left on a part is listed with its reason, and all twelve eyes stay whole.
- **One of the six really cut**, all 29 parts off the body in 51 minutes with the planning, on a shared PC. 16 parts got a joint (5 pegs, 7 tapered seats, 3 bars, 1 plug). 13 small or thin ones got none and need glue or a joint placed by hand. The check found one part that cannot be put on (a strip on a sleeve, held by the arm), one thin wall (0.21 mm) and two flakes. NOT TESTED in print; the other five were planned, not cut.
- **Unit tests**: 7 on a made-up doll with patches painted on (what comes off as painted, what stays and why, that no second colour goes unsaid, taking it off anyway), one for the names of sleeves, one for the number of parts in the cutting.
- **Browser**: `every-colour.spec.ts`, by keyboard, in both themes, 768 to 1440 px with wide letters, with axe.
- The sizes under which a part stays on (0.84 mm wide, 5 mm long, 10 mm2) are NOT TESTED in print.
