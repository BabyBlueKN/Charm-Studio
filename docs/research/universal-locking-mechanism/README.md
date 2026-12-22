# A simpler lock between stamp and cutter

Study of 16 and 17 December 2026, for the [owner's brief](BRIEF.md). **This is a proposal. The standard (R23.5), the program and its defaults are unchanged. Six test plates have been printed and tried, and none passed.**

Every number is marked: **[C]** calculated from the drawings, **[E]** estimated by hand, **[A]** assumed, **[S]** published by someone else. There is no **[M]** (measured). **[T]** is what the owner found by hand.

## 1. Summary

**There is no recommended lock at present. Six test plates have been printed and tried, and none passed.** The last one, the [redrawn slide](20-STRONGER_SLIDE.md) of plate 15, no longer binds with its slanted rib. But its button barely caught under shallow ledges and fell through with the cutter turned over. Its spring barely worked, the bolt moved by itself, and the wall behind the drawn-back bolt was far too thin **[T]**.

**The idea stays: the [sideways slide](18-SIDEWAYS_SLIDE.md),** the owner's idea. A small button under the rim, on the cutting side, slides along the rim. One way pushes a bolt into the stamp, the other way draws it back, with a click at both ends. From the hand's side nothing shows. The bolt cannot be pushed back, and the button has a solid stop at both ends. The rim can go back to 5 mm. Three fit on 83 of 84 outlines tried. The stamp keeps its notch. The [turn button](17-TURN_BUTTON.md) before it was turned down for its looks.

**Plate 23 tried on 18 December ([results](TEST_SHEET_23.md)):** the knob failed (hard to print, turns past its stop and draws the bolt back; weak cover) and is dropped. The slide's cover barely stays in: its short end walls need to be thicker and its catch bigger. The lower bolt window works great. Codex is reviewing and optimizing the slide (LK-03).

**Print next: [plate 29](34-SLIDE_OPTIMISED.md)**: the slide of plate 27, optimised. Its spring presses only at the two clicks and the button runs free between them; it is 0.7 lower and 0.8 shorter, and glue has wells to run into. Straight test rim, two housings, one spare of each part: 25 minutes, 4.25 g of PLA Tough+. [Test sheet 29](TEST_SHEET_29.md). It takes the place of [plate 27](32-GLUED_COVER.md), which has no print result. Printed: [plate 26](31-CAP_BUTTON.md), with the owner's result.

**Turned down: [plate 28, the swing latch](33-SWING_LATCH.md)** (LK-05). The owner chose on 22 December to keep the slide. Not to be printed.

**Dropped: [plate 25](30-ROBUST_LOCK.md)**, Codex's push bolt (LK-04), set aside by the owner before printing in favour of a wide cap on plate 24's button.

**If sliding itself fails, [two backups](19-BACKUPS.md) are ready:** a hook in one solid piece with no spring, and the same slide closed with a solid plug. Both are drawn and sliced on one test plate, not printed.

![The sideways slide](figures/side.png)

### What the prints taught

- **The thumb bolt** locked and unlocked well, but was easily pulled out by accident **[T]**. Only its click held it in.
- **The hidden bolt** was nearly impossible to unlock and could come off **[T]**. It is dropped.
- **The captive bolt, first version:** the button could be thinner, the click should hold more strongly, and its small grooves needed too much precision **[T]**.
- **The captive bolt, second version:** the thin button is good, but the bolt was loose, gluing was tedious, and it barely caught when shut **[T]**. Its click worked up and down and bit only 0.2 mm deep.
- **The snap-in bolt:** it worked once, only towards shut; opening it makes it bind and the button comes off **[T]**.
- **The sideways slide, plate 13:** binds both ways and needs two hands; the bolt is flimsy **[T]**.
- **The redrawn slide, plate 15:** the slanted rib glides better than the pin and moves the bolt more exactly. The feet barely catch, the buttons fall through with the cutter turned over, the spring barely works, the bolt moves by itself, and the wall behind the recess is far too thin **[T]**.
- **The lock printed in place:** turned down by the owner before printing, because its springs lie open on both faces.
- **Switch, dial and lever on the hand's side:** [drawn](15-FOUR_LOCKS.md), not printed. The owner found that they stick out too far and look as if parts could fall out.
- **The [rocker hidden under the rim](16-ROCKER.md):** drawn, not printed. At 41 mm it is too long for small, curved cutters.

Earlier bolts, kept as a record: [flat](09-FLAT_BOLT.md), [thumb](10-THUMB_BOLT.md), [hidden](11-HIDDEN_BOLT.md), [captive, glued](12-CAPTIVE_BOLT.md), [snap-in](13-SNAP_BOLT.md), [printed in place](14-LOCK_MODULE.md).

### The lever, redesigned

![The goat cutter with the levers open, and with the stamp held](figures/lever-goat75.png)

- **What the lock has to do.** It only keeps the stamp from falling out when you store or carry the set. The stamp and handle weigh about 25 g **[C]**. So it can be gentle.
- **Your rule: the lock may never be in the way of the stamp going through the cutter.** With the levers open, nothing at all stands in the cutter's opening. Checked in the drawings of three whole cutters **[C]**. The earlier idea with small springs broke this rule and is out.
- **The lever holds itself.** A short post with two small wings is part of the lever. Point the lever away from the cutter and backwards, and it drops through a hole of the same shape. Turn it in, and the wings trap it. To wash it, turn it back and lift it out. No pin, no clip, no tool.
- **The new jaw is one simple C.** It is glued into a very shallow place on the stamp's back. Its roof is a little springy, so you feel a click as the lever goes in, and the lever rests with nothing bent.
- **What you gain.** Four parts for a set instead of ten. Two are glued on, so only the two levers are loose. The back of the stamp keeps 3.6 of its 4 mm where the old groove left 1.95. All of it can be printed with the 0.4 mm nozzle without supports.
- **What stays.** The lever's shape, its places on the cutter and the parking hole are the same as now. So the program needs fewer changes than any other idea here.

### What is not certain

- **The lever has not been printed.** The click could be too weak or too stiff: with normal print errors the push at the lever's end is between 0.6 and 5 N, aim 3 N **[E]**. The test plate tries three strengths.
- **The post is printed standing up,** where plastic is weakest. It is thick (5 mm), and a 10 N push loads it to about 14 N/mm² **[E]**; the material's data sheet gives 21 in that direction **[S]**. The old pin's 3 mm neck would have seen 65.
- **Small shapes.** The lever fits where the present lock fits: 73 of 84 shapes and sizes **[C]**. Most misses are 40 mm cutters, where the levers would touch the handle.
- **With the lever, stamps that share one cutter still do not work,** because its places still depend on where the handle sits.
- **The sideways slide is printed but has not been tried.** How its click feels, whether its catch holds a hard push and how long its spring lasts are not known.

### What to print first

PLA Tough+, 0.4 mm nozzle:

1. **Slide and knob, plate 23,** on the A1: one 45 mm ring with three slide and three knob housings and their parts. **53 minutes and 11.3 g** (PLA Tough+). [Test sheet 23](TEST_SHEET_23.md). Plate 22 was stopped before printing; plates 19, 20 and 21 are superseded; plate 18 failed in PETG on 18 December.
2. **Lever, plate 1,** on the A1, only if you want to compare: **46 minutes and 11 g**. [Test sheet 1](TEST_SHEET.md).

Please do not print full sets before that.

### Two things found on the way

1. **The present lock cannot work for stamps that share a cutter.** On one oval, three different designs moved the lock by up to 6.9 mm **[C]**. The program's newest version (commit 29b5a8f, not yet in this branch) refuses such sets.
2. **The standard disagrees with itself** about the groove the lever runs in. See the [audit](01-AUDIT.md#the-standard-disagrees-with-itself).

## The twelve deliverables

| | Deliverable | Where |
|---:|---|---|
| 1 | Executive summary | this page |
| 2 | Audit of the present design | [01-AUDIT.md](01-AUDIT.md) |
| 3 | Root causes | [01-AUDIT.md](01-AUDIT.md#root-causes) |
| 4 | Research on alternatives | [02-ALTERNATIVES.md](02-ALTERNATIVES.md) |
| 5 | Weighted decision matrix | [03-MATRIX.md](03-MATRIX.md) |
| 6 | Three finalists with diagrams | [04-FINALISTS.md](04-FINALISTS.md), [09-FLAT_BOLT.md](09-FLAT_BOLT.md), [10-THUMB_BOLT.md](10-THUMB_BOLT.md), [11-HIDDEN_BOLT.md](11-HIDDEN_BOLT.md), [12-CAPTIVE_BOLT.md](12-CAPTIVE_BOLT.md), [13-SNAP_BOLT.md](13-SNAP_BOLT.md), [14-LOCK_MODULE.md](14-LOCK_MODULE.md), [15-FOUR_LOCKS.md](15-FOUR_LOCKS.md), [16-ROCKER.md](16-ROCKER.md), [17-TURN_BUTTON.md](17-TURN_BUTTON.md), [18-SIDEWAYS_SLIDE.md](18-SIDEWAYS_SLIDE.md), [19-BACKUPS.md](19-BACKUPS.md), [20-STRONGER_SLIDE.md](20-STRONGER_SLIDE.md) |
| 7 | Recommended design and why | [05-RECOMMENDATION.md](05-RECOMMENDATION.md) |
| 8 | Dimensions and tolerances | [05-RECOMMENDATION.md](05-RECOMMENDATION.md#dimensions-and-tolerances), [data/params.json](data/params.json) |
| 9 | Prototype and validation plan | [06-VALIDATION.md](06-VALIDATION.md), [TEST_SHEET.md](TEST_SHEET.md), [TEST_SHEET_5.md](TEST_SHEET_5.md), [TEST_SHEET_6.md](TEST_SHEET_6.md), [TEST_SHEET_7.md](TEST_SHEET_7.md), [TEST_SHEET_8.md](TEST_SHEET_8.md), [TEST_SHEET_9.md](TEST_SHEET_9.md), [TEST_SHEET_10.md](TEST_SHEET_10.md), [TEST_SHEET_11.md](TEST_SHEET_11.md), [TEST_SHEET_12.md](TEST_SHEET_12.md) |
| 10 | Software roadmap | [07-INTEGRATION.md](07-INTEGRATION.md) |
| 11 | Repository and module architecture | [07-INTEGRATION.md](07-INTEGRATION.md#modules) |
| 12 | Implementation specification | [08-IMPLEMENTATION_SPEC.md](08-IMPLEMENTATION_SPEC.md) |

## Files and how to run them again

| Path | What it is |
|---|---|
| `data/params.json` | Every dimension, in one place. The other `data/` files are results |
| `cad/jaw.py` | The lever lock: lever with its pivot, jaw, seat, checks, pictures and the test plate |
| `cad/lever_sets.py` | The lever lock on three whole cutters |
| `cad/turnbutton.py`, `turn_check.py`, `turn_sets.py`, `turn_plate.py` | The turn button: shape, checks, three whole cutters, test plate 12 and pictures |
| `cad/slide8.py`, `slide8_check.py`, `slide8_figure.py` | Plate 29, the slide optimised: shape (built on `cart7.py` and `cap7.py`), checks, before and after |
| `cad/latch.py`, `latch_plate.py`, `latch_sets.py`, `latch_place.py`, `latch_figure.py`, `lever_concepts.py`, `scripts/outlines.ts` | The swing latch: shape, checks and test plate 28, three whole cutters, where it fits, pictures; the four lever ideas |
| `cad/wedgeslide.py`, `wedge_check.py`, `wedge_sets.py`, `wedge_plate.py`, `wedge_hold.py` | The wedge slide: shape, checks, three whole cutters, test plate 16 and pictures |
| `cad/cartslide.py`, `cart_check.py`, `cart_sets.py`, `cart_plate.py` | The slide with a snap-in cover: shape, checks, three whole cutters, test plate 17 and pictures |
| `cad/cart2.py`, `cart2_check.py`, `cart2_sets.py`, `cart2_plate.py` | The slide tightened and the press-to-unlock button: shape, checks, three whole cutters, test plate 18 and pictures |
| `cad/cart3.py`, `cart3_check.py`, `cart3_sets.py`, `cart3_plate.py` | Plate 19, the slide with a rigid cover: shape, checks, three whole cutters, test plate and pictures |
| `cad/rotary.py`, `rotary_check.py`, `rotary_sets.py`, `rotary_plate.py` | Plate 20, the half-turn knob: shape, checks, three whole cutters, test plate and pictures |
| `cad/knob2.py`, `knob2_check.py`, `knob2_sets.py`, `knob2_plate.py` | Plate 21, the knob under a cover: shape, checks, three whole cutters, test plate and pictures |
| `cad/cart4.py`, `knob3.py` and their `_check.py`, `_sets.py` | Plate 23's compact slide and knob (with the cross-slot head) |
| `cad/combo_plate.py` | Plate 23: one ring with three of each, test plate and pictures |
| `cad/reverse.py`, `reverse_check.py`, `reverse_plate.py` | Codex's reversed slide (LK-01): shape, checks and print files |
| `cad/strongslide.py`, `strong_check.py`, `strong_sets.py`, `strong_plate.py`, `strong_snap.py`, `strong_room.py`, `strong_wall.py`, `strong_track.py`, `bind.py` | The stronger slide: shape, checks, three whole cutters, test plate 15 and pictures |
| `cad/swinghook.py`, `plugslide.py`, `backup_check.py`, `backup_sets.py`, `backup_plate.py` | The two backups: shapes, checks, three whole cutters, test plate 14 and pictures |
| `cad/sideslide.py`, `side_check.py`, `side_sets.py`, `side_plate.py` | The sideways slide: shape, checks, three whole cutters, test plate 13 and pictures |
| `cad/rocker.py`, `rocker_check.py`, `rocker_plate.py` | The hidden rocker: shape and click, checks, test plate 11 and pictures |
| `cad/options.py`, `options_check.py`, `options_plate.py`, `options_figure.py` | The four locks: shapes and spring, checks, test plate 10, pictures |
| `cad/module.py`, `module_check.py`, `module_coupon.py`, `module_figure.py`, `module_ways.py` | The lock module: shape and spring, checks, test plate 9, pictures |
| `cad/snap.py`, `cad/snap_figure.py` | The snap-in thumb bolt and its pictures; checks, cutters and plate 8 come from `cad/slider_check.py` and `cad/bolts.py` with the word `snap` |
| `cad/slider.py`, `cad/slider_check.py`, `cad/slider_figure.py` | The captive thumb bolt, its checks and pictures; its cutters and plate 7 come from `cad/bolts.py slider` |
| `cad/thumb.py`, `cad/thumb_figure.py` | The thumb bolt and its pictures; its cutters and plate come from `cad/bolts.py thumb` |
| `cad/under.py`, `cad/under_figure.py` | The hidden bolt and its pictures; plate 5 comes from `cad/bolts.py both` |
| `cad/bar.py`, `cad/bolts.py`, `cad/bar_figure.py`, `cad/bar_compare.py` | The flat bolt, both versions; its whole cutters and test plates; its pictures |
| `cad/parts.py`, `cad/check.py` | The first bolt and the two rejected spring designs; their checks |
| `cad/figures.py`, `cad/current.py`, `cad/volumes.py` | Pictures and weights |
| `scripts/place.ts`, `scripts/shared.ts` | Where each lock fits on 84 outlines; the shared-cutter check |
| `scripts/estimate.py`, `scripts/score.py` | Forces, strains and print variation; the matrix |
| `scripts/slice-coupon.ts`, `scripts/toolpath.py` | Makes and slices the test plate; draws what the slicer lays down |
| `coupons/`, `exports/` | STL and STEP of the test pieces, with lever and jaw; STEP of the other designs |

The Python files need CadQuery, matplotlib, trimesh and VTK. The TypeScript files run from the repository root; the command is at the top of each.
