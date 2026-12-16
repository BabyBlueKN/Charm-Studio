# The flat bolt

Third round, 16 December 2026, after the owner's remarks on the push-in bolt: it looks clean, but it must not be pushed in by accident while cutting, and it must not stick out more than needed. The owner offered a rim of 5 mm instead of 4 for it.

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
| Shut by mistake all the same | Both sides of the nose slope 45 degrees. The stamp pushes a shut bolt back at about 4 N for each **[E]**. Nothing should break, but the nose then rubs, so it is better to open it |

## How it works

A bar 17 long, with a block in the middle that carries the nose. The two thin wings are the spring. Under the block a small ridge clicks into one of two grooves in the floor: shut and open. The wings' ends lean inward and are held under the housing's leaning sides, so the bolt cannot drop out downward. It goes in from outside once, with a firm push, and comes out the same way for washing.

You move it with a fingertip on a small rib, 0.8 high, on the blade side of the rim.

| Property | Value |
|---|---|
| Push to move one bolt | 1.8 N; 0.9 to 2.8 with 0.1 of print error in the click **[E]** |
| Bending in the wings | 0.55 %, up to 0.84 % **[E]**. Estimated limit for frequent use 0.79 % |
| What holds the stamp | One bolt gives way at about 3.8 N, three at about 11 N, some 45 times the weight **[E]** |
| Plastic | 0.09 g a bolt **[C]** |
| Print position | Housing with the cutter. Bolt standing on its outer face, so the nozzle draws the wings and the ridge as outlines. No supports |
| Hand's side | Smooth: the bolts cannot be seen from above |

## Where it fits, and how far it sticks out

Three places on **77 of 84** outlines; the lever has 73. Not on: fluted circle 40 and 50, star 40, gingerbread man 40 and 50, goat 40 and 50 **[C]**.

The housing is straight and the rim is curved, so its corners show on round shapes. Past a 5 mm rim, worst corner **[C]**: 0 to 2.5, half of the outlines 0.8 or less. At 75 mm:

| Shape | mm | Shape | mm |
|---|---:|---|---:|
| Square, hexagon | 0 | Gingerbread man | 0.9 |
| Star, plaque, rounded square | 0.1 | Cloud | 1.1 |
| Egg | 0.7 | Jumpsuit | 1.2 |
| Circle, oval | 0.9 | Goat, heart | 1.6 |
| | | Fluted circle | 2.3 |

![Goat 75, open and shut](figures/bolts-goat75.png)

Its place depends on the outline only, not on the handle. **So stamps of one outline can share a cutter,** which neither the present lock nor the new lever allows.

## What was checked

On whole cutters, circle 75, goat 75 and circle 40, with a 5 mm rim ([data/bolts.json](data/bolts.json)) **[C]**:

- With the bolts open nothing stands in the opening: 0 mm³.
- The stamp passes in 45 places without touching.
- Shut and open, no part overlaps another. On the way between, only the click ridge touches.
- Every cutter and stamp is one valid solid.

The check is rigid. It does not bend the wings, and no hand was in it.

## Against it

- **An accidental push is less likely, not impossible.** The housing is open toward the blade, and the rib stands 0.5 above it **[C]**. A soft fingertip curled round the edge could still reach the bolt. Test 3 on the plate decides; if it fails, sink the rib or the bolt deeper.
- **Small to handle.** The rib is 8 wide and 0.8 high. Sliding it may need a fingernail.
- **Three bolts to open** before stamping. Two opposite each other would hold the weight, but the stamp could tilt. Try it on the test plate.
- **The bolts are tiny loose parts** once taken out. Not for small children.
- **The floor under the click grooves is 0.50 thick,** three layers.
- **The click depends on a tenth.** The test plate tries three fits.
- **A push well off the middle may jam the bolt,** as with a wide drawer **[E]**.

## Dimensions

All in [data/params.json](data/params.json) under `bar`; the notch in the stamp is `notch`, unchanged.

| Size | mm | Critical |
|---|---:|---|
| Rim | 5.00 | no |
| Bar: depth, length, wing thickness | 2.40, 17.0, 0.80 | thickness **yes** |
| Block width, room each side | 3.40, 0.25 | no |
| Room at the leaning ends | 0.15 | **yes** |
| Travel | 1.30 | no |
| Click ridge and grooves | 0.50 | **yes** |
| Nose past the bore when shut, behind it when open | 0.90, 0.40 | yes |
| Bolt behind the rim's edge when open | 0.70 | yes |
| Housing: width, thickness | 21.0, 3.40 | no |
| Second bolt length for inward curves | +1.60 | no |

## Test plate 2

![Ring, disc and bolts](figures/coupon2.png)
![Toolpaths](figures/coupon2-toolpath.png)

A ring 45 wide inside with the real rim, four housings (one tight, two normal, one loose), a disc and five equal bolts. Sliced for the A1 in PLA Tough+: **38 minutes, 13.6 g, no warnings** ([data/coupon2-slice.json](data/coupon2-slice.json)). Not printed. Steps: [test sheet 2](TEST_SHEET_2.md).

## What it would mean for Charm Studio

More work than the lever: new places in `packages/contours`, a housing in place of ears, notches in place of grooves, one loose part in two lengths, and a 5 mm rim when this lock is on. The rim's thickness is a number of the standard, so this needs the owner's approval and a standard revision. The specification in [08](08-IMPLEMENTATION_SPEC.md) is for the lever; write one for the bolt only after test plate 2 has passed.
