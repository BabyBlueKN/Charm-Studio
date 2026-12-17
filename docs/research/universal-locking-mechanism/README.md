# A simpler lock between stamp and cutter

Study of 16 December 2026, for the [owner's brief](BRIEF.md). **This is a proposal. The standard (R23.5), the program and its defaults are unchanged. Three test plates have been printed and none passed fully. Each led to changes, and the design proposed now has not been printed, so it is not proven.**

Every number is marked: **[C]** calculated from the drawings, **[E]** estimated by hand, **[A]** assumed, **[S]** published by someone else. There is no **[M]** (measured). **[T]** is what the owner found by hand.

## 1. Summary

**Recommendation: the snap-in thumb bolt. You slide it with your thumb, on the side away from the blade. It goes together without glue and is built so that it cannot come out of the cutter. The redesigned lever is ready as the alternative. Print a small test before any set.**

![Shut, open, and how it goes together](figures/snap-3d.png)

### What the prints taught

- **The thumb bolt** locked and unlocked well, but was easily pulled out by accident **[T]**. Only its click held it in.
- **The hidden bolt** was nearly impossible to unlock and could come off **[T]**. It is dropped.
- **The captive bolt, first version:** the button could be thinner, the click should hold more strongly, and its small grooves needed too much precision **[T]**.
- **The captive bolt, second version:** the thin button is good, but the bolt was loose, gluing was tedious, and it barely caught when shut **[T]**. Its click worked up and down and bit only 0.2 mm deep.

### The snap-in thumb bolt

- **It stays in.** Its slot is closed at both ends, so it stops against solid plastic **[C]**. The thin spring only makes the click.
- **Same thumb action** as the bolt that worked, and the same 3 mm nose.
- **Never in the stamp's way.** With the bolts open the cutter's opening is free **[C]**.
- **The button hides the slot,** open and shut **[C]**.
- **No glue.** The button is pressed in once and snaps.
- **A deeper click that pulls itself home:** it works sideways now and bites 0.5 mm deep. Rails keep the bolt straight **[C]**.
- **Made for repeated use, not yet proven:** firmer legs hold better but may tire sooner **[E]**, so the test tries two. At rest they are hardly bent.
- **Fits 82 of the 84 shapes and sizes tried** (the lever 73), and several stamps can share one cutter **[C]**.
- **The price:** a 7 mm rim with a bump of up to 4.3 mm more at each bolt **[C]**, two small parts per bolt, no taking it out for washing, and three buttons on the side you press on. A bolt left shut stops the stamp. Details: [13-SNAP_BOLT.md](13-SNAP_BOLT.md).

Earlier bolts, kept as a record: [flat](09-FLAT_BOLT.md), [thumb](10-THUMB_BOLT.md), [hidden](11-HIDDEN_BOLT.md), [captive, glued](12-CAPTIVE_BOLT.md).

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
- **The snap-in bolt has not been printed.** Nobody knows yet how well it snaps or how long its click lasts.

### What to print first

PLA Tough+, 0.4 mm nozzle:

1. **Snap-in thumb bolt, plate 8,** on the X2D: one ring, a disc and bolts with two strengths of click. Bambu Studio predicts **46 minutes and 16.5 g**. [Test sheet 8](TEST_SHEET_8.md).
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
| 6 | Three finalists with diagrams | [04-FINALISTS.md](04-FINALISTS.md), [09-FLAT_BOLT.md](09-FLAT_BOLT.md), [10-THUMB_BOLT.md](10-THUMB_BOLT.md), [11-HIDDEN_BOLT.md](11-HIDDEN_BOLT.md), [12-CAPTIVE_BOLT.md](12-CAPTIVE_BOLT.md), [13-SNAP_BOLT.md](13-SNAP_BOLT.md) |
| 7 | Recommended design and why | [05-RECOMMENDATION.md](05-RECOMMENDATION.md) |
| 8 | Dimensions and tolerances | [05-RECOMMENDATION.md](05-RECOMMENDATION.md#dimensions-and-tolerances), [data/params.json](data/params.json) |
| 9 | Prototype and validation plan | [06-VALIDATION.md](06-VALIDATION.md), [TEST_SHEET.md](TEST_SHEET.md), [TEST_SHEET_5.md](TEST_SHEET_5.md), [TEST_SHEET_6.md](TEST_SHEET_6.md), [TEST_SHEET_7.md](TEST_SHEET_7.md), [TEST_SHEET_8.md](TEST_SHEET_8.md) |
| 10 | Software roadmap | [07-INTEGRATION.md](07-INTEGRATION.md) |
| 11 | Repository and module architecture | [07-INTEGRATION.md](07-INTEGRATION.md#modules) |
| 12 | Implementation specification | [08-IMPLEMENTATION_SPEC.md](08-IMPLEMENTATION_SPEC.md) |

## Files and how to run them again

| Path | What it is |
|---|---|
| `data/params.json` | Every dimension, in one place. The other `data/` files are results |
| `cad/jaw.py` | The lever lock: lever with its pivot, jaw, seat, checks, pictures and the test plate |
| `cad/lever_sets.py` | The lever lock on three whole cutters |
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
