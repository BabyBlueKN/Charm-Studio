## Changelog

### 2026-12-24 - The band round a shell as a part of its own (CX-64, a trial)

- **Split it for me offers the rim of a shell as an item of its own**, "Shell rim", under its shell, where the rim has another colour than the shell. It is **not ticked**: the owner decides. Ticked, the shell and its rim come apart along the line of their two colours, so each can print in one filament.
- **How it is cut.** Along the line where the two colours meet. The shell keeps a plug that goes through the ring into the body; the ring lies on a lip of 45 degrees just under the line and is held between shell and body. It gets no pegs. The shell keeps its two small pins and still prints standing with its brace. To put it together: lay the ring on the body, then push the shell through it.
- **The line is made even**: where the colour turns off into the end of a groove of the shell it goes straight on in one smooth curve, so no step goes down the hidden wall, and the colours beside the seam are settled as for every other seam.
- Ticking the rim ticks its shell; leaving the shell on the body unticks the rim. The ring shows "None" as its connector.
- **Without the tick nothing changes**: both real figures come out as before, to the last bit. A split kept with a ring holds a new kind of step, which builds from before refuse to open rather than open wrongly.
- **Known:** the ring is a saddle, not flat, so it prints with support wherever it lies (see the test results). Nothing was printed.

## Test results

### 2026-12-24 - The band round a shell as a part of its own (CX-64, branch `claude/white-rim`)

Windows, Node and Chrome, one worker. Two real figures of the owner, which stay out of the repository. NOT printed: no fit, no seam and no hold is proven.

- **The cuts there were, on the line between the two colours:** both refused ("The face across this loop would come out of the part"; "The part is too thin behind this loop for a flat face"). Hence `cutBand`.
- **Second figure, 150 mm, the whole plan with the rim ticked** (Node; in Chrome the same 12 parts by name and size): 12 parts, all closed, one piece each. Shell 180.5 cm3, ring 23.6 cm3 (together 204.1 of the 204.6 cm3 the shell had with its rim; the rest is the room between them).
- **Room**, measured from the ring's cut faces to the nearest face of the other part: to the shell 0.148 mm at the median, 78 % of the face between 0.14 and 0.16 mm, 2 % touching; to the body 0.150 mm at the median, 55 % between 0.14 and 0.16, 11 % touching and 9 % at 0.3 to 0.5 mm. The face to the body is the groove cut there was, which this change leaves alone.
- **The two pins** are in the finished parts: round, 6 mm wide and 6 mm long, on the shell, one low and one high, each in a hole of the body; checked at three depths of each pin that the shell fills it and the body does not. The ring has no connector. The square peg of the tail changes with the ring: 4.5 mm on the shell, where without the ring it is 6.5 mm on the tail.
- **Thickness of the ring:** least section all round 20 mm2 (6.2 x 6.7 mm) where the tail comes in, 30 mm2 and more elsewhere. The check before printing names no thin wall on the shell or the ring. Measured straight in from each face, 3 % of the ring's faces have less than 1.2 mm behind them: the sharp edge of the lip and the notch for the tail.
- **Colours:** 16 mm2 of the rim's colour stay on the shell; the ring keeps 707 mm2 of darker skin on its underside, inside the groove.
- **Changes of filament**, counted as the plan counts them at 0.2 mm layers: the shell with its rim in one piece has 176 (lying on its opening) to 521 (standing). Printed each in one filament, the two parts have none. If the colours of the picture are painted on instead, the same count still finds some: 39 to 106 on the shell (16 mm2 of the rim's colour) and 140 to 416 on the ring (the darker skin of its hidden underside). How many the app's own painted print makes of them was not measured.
- **On the plate** (Chrome, the app's own words): the shell stands with its brace as before, about 3 g to break off. The shell with its rim in one piece has a brace of about 5 g. The ring: 8.0 cm3 of support, 1.3 cm2 of it on skin that shows, and "Could fall over from 2 mm up": the supports of the printing program stay on for it. Minutes are not estimated by the app and were not measured.
- **Without the tick:** the second figure's 11 parts and the first figure's 9 parts are equal to those kept before this change in every corner, triangle and colour mark (Node). The first figure is offered no such item.
- Unit tests: `packages/mesh/test/bandCut.test.ts` (4: volumes, hole and room on a dome on a disc, a tilted line, a line with a hook, refusals); a recipe with a `band` step read back and a damaged one refused; a band cut kept and made again the same to the last bit; the plan's ticking rule and the step it makes.
- **A spike on the body** beside the seat of the left arm, about 5 mm long and joined by 1.6 mm2, is there with and without this cut (the body is equal to the last bit). It is what is left between the seat of the arm and the groove cut of the shell. Open.
- NOT DONE: a print. The flakes on the body beside the shell's groove (see SPLIT_SIZES.md) are as they were.
