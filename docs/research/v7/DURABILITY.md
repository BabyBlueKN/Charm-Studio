# Why the V7 handle loosens, and a version that clicks · 15 December 2026

Research and test pieces only. **The [V7 standard](../../../reference/charm-cookie-cutter/V7/STANDARD.md), the app's defaults and the app's parts are unchanged**, and full sets stay on hold. Nothing here is proven until the owner has printed and used the [test pieces](durability/TEST_SHEET.md).

Labels: **[measured]** from the CAD solids or the sliced toolpaths, **[estimate]** hand calculation, **[source]** published, **[owner]** the owner's print, **[guess]** not checked.

## Result of the owner's test (16 December 2026)

> "the original style and number 5 stamp offers the best result, it still comes off easily after repeated use but better than the other 2 designs" **[owner]**

Read as: the plain handle (no slits) in disc 5. The sheet did not plan that pair. Counts, wobble, cracks and the overnight check were not reported.

- **Why it grips more.** Disc 5's ridges stand at radius 6.20 mm and the plain stub is 6.50 mm, so they squeeze it 0.30 mm on each side, at every angle of the turn [measured, CAD]. Overlap 0.67 mm³ on top of the 0.11 mm³ of the ribs. This was not a designed fit, and the grip then locks pointing a quarter turn away from the notches.
- **What it means.** It is a stronger friction hold, and it still wore loose. The click on the slit handle did not win, so it is **not** proposed as a standard, and the owner need not decide about the slits. Three ways of squeezing harder have now loosened with use.
- **What works [owner]:** number 3 with glue. A removable handle needs a joint that does not depend on squeeze.
- **Filling:** "With 100% infill the handle is a lot strongger" **[owner]**. This is what the standard asks for on every part, and what the test files used. The app's shapes-only files carry no settings, so Bambu Studio starts lower; the app now tells the user to set it. Solid parts make the handle stronger; that the joint then stays tight longer was not reported.
- **Decided (owner, 16 December 2026):** the handle is glued in by default. [V7.1](../../../reference/charm-cookie-cutter/V7.1/STANDARD.md) takes the number 3 fit. The text below is the study as it was before that decision.

## Short version

- **Why it loosens.** The handle is held by friction alone. The friction comes from four tiny ribs on the handle that are crushed the first time it is turned. Locked parts can spring back only about 0.02 mm, so a little wear or flattening takes the squeeze away. The wide 45° seat and the lugs do not wear, which is why it still does not wobble.
- **There is no click or catch in V7.** The notches on the discs are labels. Nothing but friction stops the handle from turning back.
- **Recommended:** keep the number 3 fit and add a spring click. Two small nubs on the handle bend inward, pass a ridge in the stamp and come to rest behind it. The hold then depends on 0.25 mm of overlap that returns every time, not on a 0.02 mm squeeze that wears away.
- **Second choice:** number 3 plus glue, for handles that never need to come off. It already works **[owner]** and changes nothing.

## 1. The joint as it is

### What holds what

| Movement | What resists it in V7 |
|---|---|
| Turning back (untwisting) | Friction only: ribs on the tabs, and the 45° seat. No catch, no detent |
| Turning too far | Two solid stop blocks at 45° either way |
| Pulling out | Two 40° lugs under two tabs, 3.9 mm² of overlap in total [measured] |
| Wobble | The 45° seat, Ø13.40 to Ø15.00, all the way round, while the ribs hold it down |

### The three fits

The discs differ only in how deep the tabs reach: 0.92, 1.02 and 1.12 mm below the stamp's back for loose, normal and tight. Ribs are 0.32 mm tall on a 0.80 mm base, two per lug. The stub clears the tab edge by 0.20 mm and the lugs clear the wall by 0.20 mm, the same for all three.

The ramp is designed as a smooth 0.36 mm fall at 4.0°. **The printer cannot make that.** Disc layers there are 0.24 to 0.27 mm thick, so the slicer turns each ramp into flat steps. Rebuilt from the toolpaths of the files the owner printed:

![Ramps as designed and as sliced](durability/ramp-steps.png)

| At the lock, from the toolpaths [measured] | 1 Loose | 2 Normal | 3 Tight |
|---|---:|---:|---:|
| Tab depth over the two ribs of a lug, mm | 0.96 and 1.20 | 1.20 and 1.20 (edge of 1.46) | 1.20 and 1.46 |
| Deepest squeeze, mm | 0.08 | 0.34, only at the very end of the turn | 0.34, from about 10° before the stop |
| Area pressed together, mm² | 0.23 | 0.99 | 1.93 |
| Material in the way, mm³ | 0.018 | 0.063 | 0.146 |

So the discs were not three even steps. Tight has over twice the squeeze of normal and eight times that of loose, which fits the owner's result that number 3 was clearly best. On number 3 the leading rib of each lug meets a step as deep as the rib is tall (0.34 against 0.32 mm), so **the first full turn flattens it completely**.

### Where load and wear concentrate

- The rib tips are two layers tall. All four tips together are 0.71 mm² [measured], about 0.18 mm² each, and one bead wide.
- The steps run across the sliding direction, so each turn drags a 0.26 mm PLA edge over each leading rib.
- The sideways force on a rib (about 4 to 6 N) is close to what its layer bond can take (about 4 N, from Bambu Lab's 39 MPa Z strength for PETG Basic) [estimate]. Ribs may be shaved off, not only squashed.

### Layer direction as printed

| Feature | Printed | Loaded |
|---|---|---|
| Handle lugs and ribs | Flat layers, first 1.0 mm of the handle | Pull-out bends the lugs across the layers; turning shears the ribs along the layer bond, the weak way |
| Stamp tabs and ramps | Disc mouth down, so the bearing face is a top surface in steps | Pressed flat, the strong way |
| Stop blocks | Upright walls | Pressed sideways, strong |
| Seat | 45° steps on both parts | Pressed, large area |

## 2. Why it loosens

| Cause | Fits "easier after a couple of turns, no wobble"? | Basis |
|---|---|---|
| **Ribs flattened or shaved on the first turns** | Yes, the main cause | The 0.34 mm step against a 0.32 mm rib is measured. That this is what happened on the owner's handle is not yet confirmed: the test sheet asks to look at the used handle |
| **Almost no spring in the joint** | Yes, it turns a little wear into a full loss | About 2,900 N/mm [estimate], so a 58 N squeeze is only 0.02 mm of spring |
| Ramp does not behave as a ramp | Yes, it adds to it | Flat steps [measured], so the last part of the turn cannot take up wear the way the design intended |
| Polishing of the rubbing faces | Partly | Plausible, not measured |
| Creep while locked | Not on its own | Printed PLA lost 11 to 14 % of its stress in 500 s in one study [source 1]. That works over minutes and hours, not per turn. No usable figure was found for printed PETG |
| General wear making everything loose | No | It would wobble |
| Too little lug overlap | No | It would pull out or rock, and neither was reported |

The starting guess was a worn detent. V7 has none, but the idea behind it, early loss of a small holding feature, fits the numbers.

Untwisting torque falls in step with the squeeze: about 250 N·mm at 58 N, 130 at 31 N, 35 at 8 N and 17 at 4 N [estimate, friction 0.25].

## 3. Options compared

A1 means A1 with a 0.4 mm nozzle. Stamps are planned on the X2D, where the recess is in the 0.4 mm backing, so it prints the same way there.

| Option | Hold | Wear | Ease | Printing | Cleaning | Change to the standard |
|---|---|---|---|---|---|---|
| Number 3 as it is | Good once, then friction only | Poor | Easy | Proven to print | Good | Tab depth only |
| **Number 3 plus glue (baseline)** | Best | None | One-time, waiting time, cannot be undone | No change | Best, no gap | Tab depth and an instruction |
| **Spring click + number 3 fit (recommended)** | Catch that must be pushed past, about 170 N·mm on top of friction [estimate] | Good: the arms rest unloaded, a worn 0.03 mm costs about an eighth of the hold, not all of it | Easy, you feel and hear it | Upright walls and an open slit, fine on both printers | Slits need a rinse and a brush | New handle and recess. **Breaks "no spring relief channels"** |
| One-way click (no release) | Very good | None | Easy on, never off | As above | As above | As above, plus a second handle |
| Solid bump, no spring | Unreliable | Poor | Either loose or jammed | 0.1 mm of print error is about 290 N | Good | Small |
| Wider or more ribs | Higher at first | Better, but the same 0.02 mm of spring | Hard to turn | Steps of 0.24 to 0.27 mm: loose or jammed | Good | Small |
| Steeper ramp, longer lugs | Little gain: the lugs are not what fails | Same | Same | Becomes coarser steps | Good | Medium |
| TPU or rubber washer | Good | Good, replaceable | Extra loose part | Needs a third filament | Traps dough | Medium |
| Locking pin or key | Very good | Good | Small loose part near baby items | Easy | Extra hole | Medium. Rejected for the loose part |
| Both parts in one filament, or a tougher handle filament | Little gain, the joint is still stiff | Slightly better | Same | Easy | Same | Small |
| Handle printed on its side | Ribs stronger | Better | Same | Seat and lugs need support | Same | Large |
| Reprint the handle when loose | Back to new | Resets | 20 min, 2 g | Easy | Same | None |

**Recommendation: the spring click on the number 3 fit.** It is the only removable option where the hold does not depend on the squeeze that is lost. **Second choice: number 3 plus glue.** One-way click is worth revisiting only if the owner wants permanent handles without glue.

**The price.** On 14 December the owner asked for no spring relief channels, to keep the handle small and simple. This design has two open slits of 0.70 mm in the base. They do not change the handle's size, the recess or the print time, but they are a real exception and the owner decides whether they are acceptable.

## 4. The click test pieces

![Click pieces](durability/click-pieces.png)

Built on the V7 number 3 geometry, so the click is the only new thing being tested. Numbers are in [click.json](../../../packages/kernel/research/durability/click.json).

- **Same envelope:** recess Ø15.00 × 2.50, 1.50 web, flush base, same grip, lugs, ribs, seat angle and height. No supports.
- **Arms.** Two curved arms, one each side of the grip, 1.00 mm thick at the bottom, cut free by a 0.70 mm slit. They bend along the layers, the strong way. Each carries a 0.50 mm nub.
- **Ridges.** Two upright ridges on the stop blocks. Disc 4 has 0.25 mm of overlap with the nub, disc 5 has 0.35 mm.
- **Lugs moved** under the ends of the grip, to leave room for the arms. The recess is turned 90° to match, so clockwise still locks with the grip horizontal. Turning the other way still reaches the vertical stop, but **without a click**.

| Check | Disc 4 | Disc 5 |
|---|---|---|
| Drops in freely on the diagonal: overlap 0 mm³ [measured, CAD] | yes | yes |
| Nubs pass the ridge, degrees before the stop | about 12 to 1 | about 12 to 1 |
| Nub and ridge overlap in the toolpaths, average [measured] | 0.25 mm | 0.35 mm |
| Slits open along their whole length in the toolpaths | yes | yes |
| Wedge squeeze at the lock, against the number 3 control | same (0.147 and 0.146 mm³) | same |
| Strain in the arm while passing [estimate] | 1.3 % | 1.8 % |
| Extra torque to lock / to release [estimate] | 74 / 167 N·mm | 103 / 232 N·mm |

Design rules used: a snap joint should return to a stress-free state after joining, and a part that is opened often should use about 60 % of the one-time strain limit [source 2]. No published snap-fit limit for PETG was found. From Bambu Lab's PETG Basic figures (48 MPa, 1,460 MPa) [source 3], and that guide's 70 % of yield strain for amorphous plastics, the one-time limit is about 2.3 % and the frequent-use limit about 1.4 % [estimate]. Disc 4 is inside it. Disc 5 is above it on purpose, to show whether a firmer click is worth the risk.

### What could go wrong

- **Side-to-side rocking.** The arms stand 0.15 mm back from the seat, so the seat no longer runs all the way round, and the lugs sit under the grip. Resistance to tipping across the thin side is about 60 % of V7's [estimate]. The test sheet asks about this.
- **Print error.** The overlap is 0.25 mm. A hole that prints 0.1 mm small turns disc 4 into disc 5; one that prints 0.1 mm large leaves a weak click.
- **Arm fatigue.** Cracking at the closed end of the slit is possible and not calculated.
- **The flank pressure** of about 40 MPa is near the strength of both plastics, so the corners will round slightly at first. The hold should settle, not disappear [guess].

## 5. Print files

Made by [durability-test-a1.ts](../../../tools/bambu/durability-test-a1.ts), with the same recipes as the V7 fit test: A1, 0.4 mm nozzle, Textured PEI, 100 % infill, no supports. Both were sliced by the installed Bambu Studio (its G-code reports 02.09.01.70) with no errors and no warnings. They are written to the git-ignored `tools/validate/out/durability-test/`.

| File | Parts | Time with startup | Filament |
|---|---|---:|---:|
| `1 Discs - A1 - PLA.3mf` | Disc 3 (the control), disc 4, disc 5 | 20 min | 4.8 g |
| `2 Handles - A1 - PETG.3mf` | One plain handle, two click handles | 35 min | 4.7 g |

The PETG file uses Bambu Studio's Generic PETG at 255 °C and an 80 °C bed, as before. P1 release gates do not apply to research pieces and were **not run**; neither was an X2D slice.

## 6. If the test succeeds: proposed standard change

Not made here. Under the rule in AGENTS.md it would ship in one pull request, as a new handle revision after V7:

1. A new revision document and an update to CURRENT_STANDARD.md, with the owner's exception for the slits written down.
2. New parameters in `packages/defaults` and new compiled parts next to `v7Parts.json`. V7 parts stay unchanged, so saved projects rebuild the same handle.
3. A revision in `twistLockRevisions`, a schema migration, and tests for the drop-in, click and lock overlaps.
4. One check on the X2D, because its layer steps come from the same schedule but another machine.
5. A V7 handle will **not** fit the new recess: its wider stub hits the ridges.

Whatever the result, two V7 findings deserve a decision: the ramps slice into coarse steps, and the number 3 tab depth fitted best. If disc 3 stays the fallback, the standard's tab underside moves from 1.02 to 1.12 mm.

## Reproduce

```text
<CadQuery python>  packages/kernel/research/durability/click.py       parts, STL and STEP
<CadQuery python>  packages/kernel/research/durability/estimate.py    estimates.json, with checks
<CadQuery python>  packages/kernel/research/durability/figures.py     the two pictures
node --import tsx tools/bambu/durability-test-a1.ts                   3MF files, sliced
<shapely python>   packages/kernel/research/durability/check_print.py tools/validate/out/durability-test [V7 discs.gcode]
```

Results: [printed-audit.json](durability/printed-audit.json), [estimates.json](durability/estimates.json). The toolpath rebuild uses line positions and widths only, without sag, shrinkage or ooze.

## Sources

1. Bertocco et al. 2022, stress relaxation of printed PLA, [Materials 15(10) 3509](https://www.mdpi.com/1996-1944/15/10/3509): 11 to 14 % decay over 500 s.
2. Bayer, [Snap-Fit Joints for Plastics](https://fab.cba.mit.edu/classes/S62.12/people/vernelle.noel/Plastic_Snap_fit_design.pdf): stress-free after joining, 70 % of yield strain for amorphous plastics, 60 % of that for frequent use.
3. Bambu Lab technical data sheets V2.0, [PETG Basic](https://www.additive-x.com/shop/mpattachments/file/viewonline/id/580/product_id/2330) and [PLA Basic](https://www.additive-x.com/shop/mpattachments/file/viewonline/id/494/product_id/2236). The owner's filament was not stated, so these are stand-ins.
4. Wear of printed gears, [Polymers 14(10) 2064](https://pmc.ncbi.nlm.nih.gov/articles/PMC9147857/): PETG wore about 40 % less than PLA. General wear of PETG is therefore an unlikely cause. The four rib tips are.
