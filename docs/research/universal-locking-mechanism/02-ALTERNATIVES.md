# Alternative ways to hold a stamp in a cutter

Deliverable 4. Sixteen ideas: the brief's twelve and four more. All shapes in this study were drawn from scratch. No third-party model was downloaded or copied. Marks: **[C]** calculated, **[E]** estimated, **[A]** assumed, **[S]** published.

## The gate: an open lock leaves the opening free

The owner's rule of 16 December 2026: the lock may not be in the way when the stamp goes through the cutter. An idea fails if something always stands in the stamp's path, or if the stamp has to carry hooks through the opening. **Out: one-piece click (2), hooks on the stamp (8), click insert (9), bayonet (10), friction fit (11).** The click's bumps stood 0.55 mm into the stamp's path on every stroke. An earlier version of this study recommended it; that was a mistake in judging, not in the drawing. Ideas that come off before use (3, 6, 12, 14, 15) pass, but must be taken off each time.

## How each works

"Parts" are loose parts per set.

| # | Idea | Principle and mounting | Parts | Change to cutter | Change to stamp | Print position |
|---:|---|---|---:|---|---|---|
| 1 | **Rotating lever, new jaw and pivot** | As now, but the lever carries its own winged post, and a one-piece springy jaw is glued on | 4 (2 glued) | ears as now, with a shaped hole | two seats 0.40 deep | lever upside down, jaw on its end |
| 2 | One-piece click (out) | Spring finger in the lip, nub clicks into the stamp's edge | 0 | three fingers in the lip | three edge notches | with the cutter |
| 3 | Sliding clip, loose | C-shaped clip slides over lip and stamp back | 2–3 | none | none | flat |
| 4 | Quarter-turn cam | Knob on the lip turns a cam over the stamp's back | 2–3 | boss and hole | none | knob upright |
| 5 | Over-centre latch | Lever and link pass a dead point and pull tight | 6+ | hinge | hook | flat |
| 6 | External spring clip | U clip grips lip and stamp from outside | 2–3 | none or a dimple | none or a dimple | on its side |
| 7 | **Flat bolt in the rim** | Thin bar along the rim, slid into the notch with a fingertip | 3 | 5 mm rim with three housings | three edge notches | bolt flat |
| 8 | Hook and detent on the stamp | Springy hooks on the stamp catch the rim | 0 | small ledge | hooks at the back | hooks stand up: layers split |
| 9 | Replaceable click insert (out) | Idea 2 on V rails, held by a bit of filament | 6 | three pockets | three edge notches | flat |
| 10 | Bayonet | Push and turn | 0 | L-slots | lugs | with the parts |
| 11 | Friction fit | Ribs squeeze the stamp | 0 | ribs in the bore | none | with the parts |
| 12 | Bridge clip | Bar across the back, hooked to the rim on both sides | 1 | none | none | flat |
| 13 | Magnets | Magnets in cutter and stamp | 4–6 bought | pockets in the lip | pockets | pause or glue |
| 14 | Rubber band or silicone ring | Band around the set or over the handle | 1 bought | none or two hooks | none | — |
| 15 | Pin through the handle | Rod through the handle's Ø4 hole rests on the rim | 1 | none | none | flat |
| 16 | No lock | Keep stamp and cutter side by side | 0 | none | none | — |

## How each behaves

| # | Print-error sensitivity | Likely failure | Fit and replace | Cleaning | In the way? | Complexity |
|---:|---|---|---|---|---|---|
| 1 | Medium | Jaw's ridge wears; jaw comes unglued | Lever drops in and turns, no tool | Lever lifts out; jaw open on three sides | Levers on the rim, ears outside; opening free | Medium |
| 2 | Low: error changes the push | Finger tires or breaks at its root | Nothing to fit; a broken one means a new cutter | Open slots, rinse through | **Yes: bumps in the stamp's path** | Low |
| 3 | Medium: friction | Wears loose, gets lost | Easy | Good | Must come off before use | Low |
| 4 | Medium | Cam wears, knob loosens | Knob can be swapped | Crevice under the knob | Knob stands up | Medium |
| 5 | High: several pins | Pins and link break at this size | Fiddly | Poor | Large, outside | High |
| 6 | Low | Clip creeps open if it stays stretched | Easy | Good | Must come off before use | Low |
| 7 | Medium: the click depends on a tenth | Wings tire; bolt sticks with flour | Bolt slides out, swap it | Housing open on the blade side | No: hidden in the rim | Medium |
| 8 | Medium | Hooks snap along the layers | New stamp | Good | Hooks touch the dough side or the hand | Medium |
| 9 | Low for the spring, medium for the rail | As 2, plus the rail wears | New insert, 0.2 g | One more seam | **Yes, as 2** | Medium |
| 10 | Medium | Lugs wear | Nothing to fit | Good | **Works only on round shapes** | Low |
| 11 | Very high | Wears loose | New part | Best | Rubs during every stamp | Lowest |
| 12 | Low | Bar bends | Easy | Good | Must come off; fights the handle | Low |
| 13 | Low | Glue lets go; magnet comes out | Glue | Good, but may rust | None | Medium |
| 14 | None | Band perishes | Trivial | Wash it or replace it | Must come off | None |
| 15 | Low | — | Trivial | Good | Must come off; needs a wide handle hole above the rim | Low |
| 16 | None | Stamp and cutter get separated | — | Best | None | None |

## What the literature and products say

**Snap springs.** The [Bayer snap-fit guide](https://fab.cba.mit.edu/classes/S62.12/people/vernelle.noel/Plastic_Snap_fit_design.pdf) gives the bending and push formulas used here. It allows about 70 % of the yield strain for one use, and about 60 % of that for frequent use **[S]**. It is written for moulded plastic; printed plastic is weaker, so a test is needed. [Hubs](https://www.hubs.com/knowledge-base/how-design-snap-fit-joints-3d-printing/) advises for printed clips: a generous radius at the root (half the thickness), no load once closed, never build the arm upwards, and at least 5 mm width **[S]**. The new jaw follows the second and the third: it rests relaxed, and it is printed on its end so that its roof bends along the layers. Its roof is 6.5 mm wide.

**Tiredness and creep.** Plastic under constant load slowly gives way; a printed PLA part lost 11 to 14 % of its force in 500 seconds in [one study](https://www.mdpi.com/1996-1944/15/10/3509) **[S]**. So a spring must rest unloaded. General fatigue tests on printed PLA exist ([1](https://pmc.ncbi.nlm.nih.gov/articles/PMC10598210), [2](https://pmc.ncbi.nlm.nih.gov/articles/PMC8309628)), but **no published test of a small printed click over many uses was found**. The coupon has to answer that.

**Material.** [Bambu's data sheet for PLA Tough+](https://cdn.kspelectronics.in/wp-content/uploads/2026/07/19233822/Bambu-PLA-Tough-Technical-Data-Sheet.pdf) (V3.0): stiffness 1860 ± 70 MPa flat and 1920 ± 20 upright; strength 34.9 ± 1 and 20.9 ± 1 MPa; stretch at break 9.4 ± 2.3 % and 9.3 ± 3 % **[S]**. Upright strength is 60 % of flat strength, which is why hooks that stand up (idea 8) score low. It softens near 60 °C: no dishwasher, no hot car. No yield strain is published.

**Print accuracy.** Bambu Studio squeezes the first layer inward by 0.15 mm on the X and P machines and 0.075 mm on the A1 by its [release notes and wiki](https://wiki.bambulab.com/en/software/bambu-studio/parameter/elephant-foot) **[S]**. A [user test](https://forum.bambulab.com/t/improving-dimensional-accuracy-on-bambu-lab-h2d-with-petg-hf/159931) reports errors of about a tenth **[S, one user]**. This study assumes up to ±0.10 mm on each surface **[A]**.

**Products.** Plunger cutters (for example [Ateco 1956](https://www.webstaurantstore.com/ateco-1956-3-piece-rose-plastic-plunger-cutter-set-august-thomsen/1441956.html)) keep the stamp captive and spring it back. The user cuts, pushes down to emboss, and lets go. Printed [cutter and stamp sets](https://www.printables.com/model/1460392-christmas-cookie-cutter-and-stamp) seen online have **no lock at all**.

**Open designs looked at.** [Customizable latch by DrLex0](https://www.github.com/DrLex0/print3d-customizable-latch) (CC Attribution, as its page says); [parametric latching box](https://printables.com/model/782128-latching-box-parametric-print-in-place) and [sliding-latch box](https://printables.com/model/504484-lock-box-with-sliding-latch-single-bed-print-no-ad) (licences not checked). They show that latches and flat slides print well. Nothing was taken from them.

**Magnets.** The US safety agency [warns](https://www.cpsc.gov/Newsroom/News-Releases/2007/Small-Magnets-Are-Injuring-Children-CPSC-Releases-Stronger-Warning-to-Parents) about small magnets that come loose: swallowed together, they can injure badly **[S]**. That is about toys, not kitchen tools, but a glued-in magnet in a set for a baby party is a risk this job does not justify.

## Patents

Read to see what is known, **not a legal opinion**. No search for freedom to sell was made.

| Patent | What it shows | Status shown on the page |
|---|---|---|
| [US 5303473](https://patents.google.com/patent/US5303473A/en) (1994) | Cutter with a plunger held by brackets over ridges | Expired, fee related |
| [US 9220280 B2](https://patents.google.com/patent/US9220280B2/en) (2015) | Magnets hold stamp and ejector | Fee lapse shown, with a 2033 date as well: unclear |
| [US 2379140](https://patents.google.com/patent/US2379140A/en) (1945) | Spring plunger with pin, ring or bayonet | Expired |

Only seen as search results, not read: US 8230604 (pastry press with a spring detent), US 2214475, US 5864909, US 5579582, US 10888106. Spring detents are old and general. **If sets are to be sold in quantity, have a professional read US 8230604 and US 9220280 first.**

## Food and cleaning

The lever lifts out for washing, which leaves an open hole. The jaw is open on three sides. The glue line is on the stamp's back, away from the dough, like the handle's. That cleaning works is an expectation, not a test. No printed part or glue here is claimed to be food-safe.
