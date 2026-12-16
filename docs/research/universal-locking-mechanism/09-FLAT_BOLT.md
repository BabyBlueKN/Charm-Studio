# The flat bolt

> **Replaced by the [thumb bolt](10-THUMB_BOLT.md).** The owner found this one very hard to open with a fingernail and dangerous so near the blade. Kept as a record.

16 December 2026, after the owner's remarks on the push-in bolt: it looks clean, but it must not be pushed in by accident while cutting, must not stick out more than needed, should be short enough to fit more cutters, and must print well. The owner offered a rim of 5 mm instead of 4 for it.

Marks: **[C]** calculated, **[E]** estimated, **[A]** assumed, **[S]** published. Nothing is printed. Lengths are in mm. The standard's 4.00 rim is unchanged; 5.00 is a proposal for cutters with this lock only.

![Going in, open, and shut seen from the hand's side](figures/bar-3d.png)
![Sections: in use, and stored](figures/bar-section.png)

## What was wrong with the first bolt

Its two springs pointed outward, so it was long. Open, its end stood 2.8 outside its housing and 7.5 past the rim **[C]**. Open is the position for cutting, and a hand squeezes the rim inward: the same direction that shuts the bolt.

## What changed

| Remark | Answer |
|---|---|
| Pushed in by accident | The bolt no longer reaches the outside. Open, it lies 0.70 behind the rim's edge **[C]**, so a flat squeeze meets the rim first |
| Sticks out | The springs now lie along the rim. The bolt is 2.4 deep instead of about 8, and slides 1.3 instead of 1.8. On a straight edge the housing ends level with a 5 mm rim **[C]** |
| Too wide for small shapes | 13.5 wide instead of 17, with a nose of 2.4 instead of 3.4. It now fits every outline tried |
| Shut by mistake all the same | Both sides of the nose slope 45 degrees. The stamp pushes a shut bolt back at about 4 N for each **[E]**. Nothing should break, but the nose then rubs, so it is better to open it |

## How it works

![The bolt from all sides](figures/bolt-all-sides.png)

A bar 13.5 long, with a block in the middle that carries the nose. The two thin wings are the spring. Under the block a small ridge clicks into one of two grooves in the floor: shut and open. The wings' ends lean inward and are held under the housing's leaning sides, so the bolt cannot drop out downward. It goes in from outside once, with a firm push, and comes out the same way for washing.

You move it with a fingertip on a small tab, 8 wide, on the blade side of the rim. The tab stands on the block only and floats 0.5 above the wings, so that it does not stiffen them.

| Property | Value |
|---|---|
| Push to move one bolt | 2.0 N; 1.0 to 3.1 with 0.1 of print error in the click **[E]** |
| Bending in the wings | 0.68 %, up to 1.04 % **[E]**. Estimated limit for frequent use 0.79 % |
| What holds the stamp | One bolt gives way at about 4 N, three at about 13 N, some 50 times the weight **[E]** |
| Plastic | 0.08 g a bolt **[C]** |
| Hand's side | Smooth: the bolts cannot be seen from above |

## How wide it must be

The search was run at several widths **[C]**:

| Bolt, nose | Outlines with three places, of 84 | Worst corner past a 5 mm rim, middle of all shapes |
|---|---:|---:|
| 17, nose 3.4 (before) | 77 | 0.8 |
| 14, nose 3.4 | 79 | 0.6 |
| 16, nose 2.4 | 84 | 0.9 |
| **14, nose 2.4 (chosen)** | **84** | **0.7** |

Two things follow. **The nose decides whether it fits;** it needs a nearly straight piece of edge. **The length decides how much shows on curves.** All rows but the first use a squarer housing, which shows a little more.

Shorter still would fit no more shapes, and it costs spring: a wing half as long is eight times as stiff. At 14 the wings are 0.70 thick instead of 0.80, and push and hold stay about the same. At 12 the same click would strain them to about 1.0 %, past the limit **[E]**.

**A correction.** In the 17 mm version the fingertip rib was joined to the wings and stiffened them. It would have needed about 4.6 N to slide, not the 1.8 N written here before, and strained the wings to 0.9 % **[E]**. The first file for test plate 2 has this fault: do not print it.

## The solid version, without the gap

The owner asked for a bolt without the slot under the fingertip tab. Filling the slot of the bolt above does not work: the wings could not bend, and it would take about 18 N to slide **[E]**. So this one is a drawing of its own, kept beside the first.

![With the gap, and solid](figures/bolt-compare.png)
![The solid bolt from all sides](figures/bolt-all-sides-solid.png)

| | With the gap | Solid |
|---|---:|---:|
| Width of the bolt, of the housing **[C]** | 13.5, 17.0 | 16.0, 19.5 |
| Grip for the fingertip | 8 | 5 |
| Grip above the housing **[C]** | 0.9 | 0.6 |
| Push to slide one **[E]** | 2.0 N (1.0 to 3.1) | 2.1 N (1.0 to 3.2) |
| Bending in the wings **[E]** | 0.68 % (to 1.04) | 0.69 % (to 1.06) |
| Outlines with three places, of 84 **[C]** | 84 | 83, not the star of 40 |
| Past a 5 mm rim, middle and worst **[C]** | 0.7, 2.2 | 0.9, 2.9 |
| A slot that can hold dough | yes | no |

The solid grip stands lower, so it is a little harder to catch by accident, and there is nothing to clean out. The price is a smaller grip and a wider housing. Wings of 0.65 were tried first: the slicer drew them as one line and rounded the leaning tips off, so they are 0.70, and the bolt is half a millimetre wider for it.

It passed the same checks on circle 75, goat 75 and circle 40 ([data/bolts-solid.json](data/bolts-solid.json)). Its test plate 3 is like plate 2: 38 minutes, 13.6 g, no warnings ([data/coupon3-slice.json](data/coupon3-slice.json)). Not printed. Dimensions are under `barSolid` in `data/params.json`; every script takes the word `solid`.

## Where it fits, and how far it sticks out

This is the version with the gap.


Three places on **all 84** outlines; the lever has 73 **[C]**. The short bolt alone is enough for all 84. The longer one is used only where it sticks out less: one of three on hearts of 40 and 50 and goats of 65 to 90.

The housing is straight and the rim is curved, so its corners show on round shapes. Past a 5 mm rim, worst corner **[C]**: 0 to 2.2, half of the outlines 0.7 or less. At 75 mm:

| Shape | mm | Shape | mm |
|---|---:|---|---:|
| Square, hexagon, star | 0 | Cloud | 0.9 |
| Plaque, rounded square | 0.1 | Heart | 1.0 |
| Gingerbread man | 0.2 | Jumpsuit | 1.5 |
| Circle, oval | 0.6 | Goat, fluted circle | 1.6 |
| Egg | 0.7 | | |

![Goat 75, open and shut](figures/bolts-goat75.png)

Its place depends on the outline only, not on the handle. **So stamps of one outline can share a cutter,** which neither the present lock nor the new lever allows.

## How it prints

The bolt stands on its long outer face, 5.9 high. Checked in the sliced toolpaths, not on a printer:

| Question | Answer |
|---|---|
| Supports, overhangs | None. Wings, tab and ridge are outlines drawn by the nozzle |
| Thin parts | Wings and tab are two full lines each |
| Strength | The wings bend along the layers. The nose is loaded across them, where plastic is weaker: about 9 N/mm² at the 4 N where the bolt gives way **[E]**; the data sheet gives 21 **[S]** |
| Sharp tips | The wings' tips were points that a 0.4 nozzle cannot make. Now cut off by 0.25 |
| Squashed first layer | It could rub on the rim. The lower edge of the block is now cut back by 0.25, and the wings have 0.20 of room instead of 0.10 |
| Wings welded to the tab | The gap is 0.50 |
| Staying on the plate | It stands on 19 mm² **[C]**. Little, but the part is low. If one comes loose, add a 3 mm outer brim and trim it |
| Small layers getting too hot | Print several together, as on the test plate |

The housing prints with the cutter, pressing face down, without supports.

## What was checked

On whole cutters, circle 75, goat 75 and circle 40, with a 5 mm rim ([data/bolts.json](data/bolts.json)) **[C]**:

- With the bolts open nothing stands in the opening: 0 mm³.
- The stamp passes in 45 places without touching.
- Shut and open, no part overlaps another. On the way between, only the click ridge touches.
- Every cutter and stamp is one valid solid.

The check is rigid. It does not bend the wings, and no hand was in it.

## Against it

- **An accidental push is less likely, not impossible.** The housing is open toward the blade, and the tab stands 0.9 above it **[C]**. A soft fingertip curled round the edge could still reach the bolt. Test 3 on the plate decides; if it fails, lower the tab or set the bolt deeper.
- **Small to handle.** The tab is 8 wide and 2.4 deep. Sliding it may need a fingernail.
- **Three bolts to open** before stamping. Two opposite each other would hold the weight, but the stamp could tilt. Try it on the test plate.
- **The wings work harder than in the 17 mm bolt.** If the print is a tenth too tight they pass the limit for frequent use. The wear test is there for that.
- **The bolts are tiny loose parts** once taken out. Not for small children.
- **The floor under the click grooves is 0.50 thick,** three layers.
- **The click depends on a tenth.** The test plate tries three fits.
- **A push well off the middle may jam the bolt,** as with a wide drawer **[E]**.

## Dimensions

All in [data/params.json](data/params.json) under `bar`; the shape of the notch in the stamp is `notch`.

| Size | mm | Critical |
|---|---:|---|
| Rim | 5.00 | no |
| Bar: depth, length, wing thickness | 2.40, 13.5, 0.70 | thickness **yes** |
| Block and nose width, room each side | 2.40, 0.25 | no |
| Room at the leaning ends | 0.15 | **yes** |
| Travel | 1.30 | no |
| Room under the wings | 0.20 | yes |
| Tab: width, thickness, gap to the wings | 8.0, 0.80, 0.50 | gap |
| Notch in the stamp, width | 3.40 | no |
| Click ridge and grooves | 0.50 | **yes** |
| Nose past the bore when shut, behind it when open | 0.90, 0.40 | yes |
| Bolt behind the rim's edge when open | 0.70 | yes |
| Housing: width, thickness | 17.0, 3.40 | no |
| Second bolt length for inward curves | +1.60 | no |

## Test plate 2

![Ring, disc and bolts](figures/coupon2.png)
![Toolpaths](figures/coupon2-toolpath.png)

A ring 45 wide inside with the real rim, four housings (one tight, two normal, one loose), a disc and five equal bolts. Sliced for the A1 in PLA Tough+: **38 minutes, 13.6 g, no warnings** ([data/coupon2-slice.json](data/coupon2-slice.json)). Not printed. Steps: [test sheet 2](TEST_SHEET_2.md).

## What it would mean for Charm Studio

More work than the lever: new places in `packages/contours`, a housing in place of ears, notches in place of grooves, one loose part in two lengths, and a 5 mm rim when this lock is on. The rim's thickness is a number of the standard, so this needs the owner's approval and a standard revision. The specification in [08](08-IMPLEMENTATION_SPEC.md) is for the lever; write one for the bolt only after test plate 2 has passed.
