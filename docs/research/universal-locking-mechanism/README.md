# A simpler lock between stamp and cutter

Study of 16 December 2026, for the [owner's brief](BRIEF.md). **This is a proposal. The standard (R23.5), the program and its defaults are unchanged. Nothing about any lock, old or new, has been printed, so nothing here is proven.**

Every number is marked: **[C]** calculated from the drawings, **[E]** estimated by hand, **[A]** assumed, **[S]** published by someone else. There is no **[M]** (measured): there is nothing to measure yet.

## 1. Summary

**Recommendation: replace the lock's ten loose parts with three small springs that print as part of the cutter. Print one small test first.**

![The goat cutter with three springs, and with its stamp clicked in](figures/whole-goat75.png)

- **What the lock has to do.** It only keeps the stamp from falling out when you store or carry the set. The stamp and handle weigh about 25 g **[C]**. When you cut and stamp, the lock must let go. So it needs to be gentle, not strong.
- **What is wrong now.** The present lock has ten tiny parts per stamp. All eight of its gaps are smaller than the error a normal printer makes **[A]**. One part, the clip, has to open so far that it may break **[E]**. The two grooves in the back of the stamp leave only half of its thickness.
- **The new idea, "Click".** The cutter's rim gets three thin spring fingers. Each has a small bump. The stamp's edge gets three tiny notches. Pull the handle up and the stamp clicks in. Push the handle down and it lets go, and you stamp.
- **What you gain.** No loose parts, nothing to put together, no grooves in the back, no levers in the way of your hands. It prints with the 0.4 mm nozzle, without supports. It uses no extra plastic **[C]**. It found room on all 84 shapes and sizes tried; the present lock fitted 73 **[C]**.
- **What could go wrong.** The springs could get weak or break with use. If one breaks, you print a new cutter, or use that cutter without the lock. Your click *handle* did not win its test in December, so this must prove itself too. It is a different case: the spring holds 25 g, not your hand's push, and it rests without load.
- **If it fails.** Two other designs fit the **same notch** in the stamp: a spring you can replace, and a small bolt you push with your thumb. The stamps would not have to change.
- **You may not need a lock at all.** A set works without one. It stays switched off by default, as you decided. A rubber band around the set does the same job today.

### What to print first

One plate on the A1: **three small rings and one disc**, PLA Tough+, 0.4 mm nozzle. Bambu Studio predicts **52 minutes and 19.5 g**. The steps and the few things to measure are on the [test sheet](TEST_SHEET.md). Please do not print full sets before that.

### Two things found on the way

1. **The present lock cannot work for stamps that share a cutter.** Its place depends on where the handle sits, and that depends on the artwork. On one oval, three different designs moved the lock by up to 6.9 mm **[C]**. The program's newest version (commit 29b5a8f, not yet in this branch) refuses such sets, so nobody prints a bad one. Click does not have this problem: its place depends on the outline only.
2. **The standard disagrees with itself** about the groove the lever runs in. See the [audit](01-AUDIT.md#the-standard-disagrees-with-itself).

## The twelve deliverables

| | Deliverable | Where |
|---:|---|---|
| 1 | Executive summary | this page |
| 2 | Audit of the present design | [01-AUDIT.md](01-AUDIT.md) |
| 3 | Root causes | [01-AUDIT.md](01-AUDIT.md#root-causes) |
| 4 | Research on alternatives | [02-ALTERNATIVES.md](02-ALTERNATIVES.md) |
| 5 | Weighted decision matrix | [03-MATRIX.md](03-MATRIX.md) |
| 6 | Three finalists with diagrams | [04-FINALISTS.md](04-FINALISTS.md) |
| 7 | Recommended design and why | [05-RECOMMENDATION.md](05-RECOMMENDATION.md) |
| 8 | Dimensions and tolerances | [05-RECOMMENDATION.md](05-RECOMMENDATION.md#dimensions-and-tolerances), [data/params.json](data/params.json) |
| 9 | Prototype and validation plan | [06-VALIDATION.md](06-VALIDATION.md), [TEST_SHEET.md](TEST_SHEET.md) |
| 10 | Software roadmap | [07-INTEGRATION.md](07-INTEGRATION.md) |
| 11 | Repository and module architecture | [07-INTEGRATION.md](07-INTEGRATION.md#modules) |
| 12 | Implementation specification | [08-IMPLEMENTATION_SPEC.md](08-IMPLEMENTATION_SPEC.md) |

## Files and how to run them again

| Path | What it is |
|---|---|
| `data/params.json` | Every dimension, in one place. The other `data/` files are results |
| `cad/parts.py`, `cad/check_parts.py` | The three finalists; pieces of cutter and stamp to test them on |
| `cad/check.py`, `cad/whole.py`, `cad/coupon.py` | Checks: valid solids, and no collision through the whole movement |
| `cad/figures.py`, `cad/current.py`, `cad/volumes.py` | Pictures and weights |
| `scripts/place.ts`, `scripts/shared.ts` | Where each lock fits on 84 outlines; the shared-cutter check |
| `scripts/estimate.py`, `scripts/score.py` | Forces, strains and print variation; the matrix |
| `scripts/slice-coupon.ts`, `scripts/toolpath.py` | Makes and slices the test plate; draws what the slicer lays down |
| `coupons/`, `exports/` | STL and STEP of the test pieces; STEP of the finalists |

The Python files need CadQuery, matplotlib, trimesh and VTK. The TypeScript files run from the repository root; the command is at the top of each.
