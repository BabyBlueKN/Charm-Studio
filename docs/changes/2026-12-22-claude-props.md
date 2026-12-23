## Changelog

### 2026-12-22 Does a part stand while it prints, and props that break off (CX-51, engine only)

Nothing in the app shows this yet. NOT TESTED: no size here has been printed.

- `standing` says of a part as it lies on the plate whether it should stand by itself: stands, wobbly or falls, why, from what height, and to which side. The part is built up layer by layer in thought, so one that would only stand once it is finished is found too.
- `standingWay` looks for another side to lie on, when that costs little more support and marks no more of the finished surface.
- `propsFor` makes props: a cross of thin fins on a pad, beside or below the part, with one small neck that breaks off by hand. Cut faces come first, then a brim alone, and the finished surface last. A neck keeps away from holes, recesses, edges and any triangle the caller names. The part and its props come back as one closed solid, with the grams of each prop.
- `steady` does all of it for one part, and `steadyWords` says it in plain words. When nothing that was tried helps it says so.
- `propTestPiece`: three bars with five necks (0.5 to 1.2 mm) and three gaps, marked with dots, to find by printing which breaks off clean.
- `tools/bambu/prop-check.ts` slices props with the installed Bambu Studio and checks in the G-code that each hangs on the part by its neck only.

## Test results

### 2026-12-22 CX-51 standing and props (branch `claude/props`)

Windows, Node 26. Self-review only. An estimate with stated assumptions, not compared with a print.

- Unit tests with answers known by hand: upright posts (safety within 5 % of the formula, with and without a moving plate), a thin blade that bends (0.2 mm at 26 mm and 0.4 mm at 33 mm), leaning posts, a T, a ball on a small and a wide foot, an arch whose legs fall before they meet, two posts of which one falls.
- Props as exact solids, PLA and PETG: closed, in one piece with the part, nothing of the part lost, only the neck in the part, the gap open elsewhere, no overhang that `printCheck` lists, no prop in a peg hole or in the way of its peg, none on triangles that are kept free.
- Bambu Studio on the command line, A1, 0.4 mm nozzle, 0.2 mm layers: all 30 props of the test piece and the prop of a leaning arm hang on by their neck only, in PLA and in PETG, with support on and off. Two shapes made wrong on purpose (no neck, no gap) were both found. The necks come out wider than drawn: 0.5 mm as about 0.7, 0.8 mm as about 0.9. Test piece: 14.4 g and 50 min in PLA.
- Two private figures, 26 parts as the app lays them: with PLA 14 stand, 5 are wobbly and 7 fall. Of those 12, one stands on another side, one on another side with a brim, seven with a brim as they lie, one with a prop of 0.06 g, and two only on the support of the slicer. With PETG 19 stand, 3 are wobbly and 4 fall; one of them gets a prop of 0.04 g on another side. The part with the prop of 0.06 g was sliced too, and hangs on by its neck only.
- Time, with the PC fully busy: a made-up part of about 200 000 triangles is judged in under 1 s and gets its prop in 3 to 8 s. A real part that stands takes up to about 2 s; one that needs a search takes up to 25 s, and has to run in the background.

Open: a print of the test piece in PLA and PETG; whether parts said to fall do fall; a brim is counted on although one published test found that it made the hold worse.
