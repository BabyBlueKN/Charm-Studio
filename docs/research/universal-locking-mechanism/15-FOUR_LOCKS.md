# Four different locks on one test plate

> **Replaced the same day, before printing.** The owner liked A; the others stick out too far and look as if parts could fall out. A moves to plate 11, beside a [rocker hidden under the rim](16-ROCKER.md).

17 December 2026. The owner turned down the [lock printed in place](14-LOCK_MODULE.md) before printing it: its springs and slits lie open on both faces. The request was to start again and to test several designs at once. No glue is preferred; glue is allowed if the design is better for it.

Marks: **[C]** calculated, **[E]** estimated, **[S]** published, **[T]** found by the owner by hand. Lengths in mm. Nothing here has been printed.

![The four locks](figures/options-parts.png)

## What went wrong before, as rules

1. **What holds the part in must not be what springs.** The plate 5 bolt was held only by its click and pulled out; the plate 8 button was held by its tines and came off **[T]**.
2. **Compute the click in both directions, with friction.** Plate 8 jammed only when opened.
3. **The click must not depend on glue or on height.** Plate 7 clicked up and down by 0.2 and barely caught **[T]**. Here the clicks work sideways, or there is none.
4. **No open springs on the hand's side.**

## What others do

- **Slide switches.** A one-piece plastic slide gets its click from small bosses that snap into V-shaped notches at the side ([US4016378A](https://patents.google.com/patent/US4016378A/en), listed by Google as expired) **[S]**. Lock B also clicks sideways, but with a spring of its own.
- **Jamming.** Whether a slide locks up depends on friction and on its proportions, not on its clearance ([Machine Design](https://www.machinedesign.com/archive/article/21813107/predicting-lock-upin-slide-bearings)) **[S]**. A dial pushes the bolt along its middle, so it twists less than a thumb at the edge of a button.
- **Cranks.** At either end of its stroke a crank stands at its dead point: pushing the bolt does not turn it. This is ordinary geometry; no source for a printed one was found.
- **Cookie stamp sets.** No product with a lock between stamp and cutter was found.

## The four

All fit the discs of plates 5 to 8, reach 3.0 into the stamp and move 3.3. Open, nothing stands in the cutter's opening **[C]**. Buttons are 2 high.

| | A Stopper | B Switch | C Dial | D Lever |
|---|---|---|---|---|
| How it works | The plate 5 bolt, the one that locked and unlocked well **[T]**, with a stopper behind it | One-piece slider; a separate horseshoe spring hugs it inside | Half a turn moves the bolt | The same with a long handle |
| Parts | 2 | 3 | 3 | 3 |
| What holds it in | The stopper, shaped like a wedge, wider inside | A cover that slides under the button on two rails and clicks | The same cover | The same cover |
| What holds it shut | Two ridges | The spring, 4 N to open and to shut **[E]** | The dead point: 20 degrees of turn moves the bolt 0.1 **[C]** | The same |
| Glue | None; one drop on the stopper if it is loose | None | None | None |
| Closed towards the blade | No | Yes | Yes | Yes |
| Beyond the 7 mm rim | 2.1 | 4.0 | 4.0 | 4.0 |
| Weak point | Still open underneath | The spring is bent to about 1.1 % **[E]**: more than the 0.8 % this study likes for frequent use, less than its 1.3 % limit for one use. It can be swapped | No click: friction alone stops the dial from turning | The same, and the handle can be bumped |

B, C and D share one pocket. Whichever wins, the cutter stays the same, and a worn part can be swapped: pull the cover out with a nail.

## Checks

From the drawings, rigid **[C]**, in [data/options.json](data/options.json) and [data/coupon10.json](data/coupon10.json):

- Every part is one solid. No overlap open or shut, along the slide, or through the turn (dial: full; lever: the half turn it uses), except where a click is meant to press.
- Pulled towards the hand, every slider, dial and lever meets its cover; lock A was not computed for this. Past either end, the sliders of A and B meet a stop.
- Slider and bolt can be tilted into the pocket, with the spring in place.
- The spring of B would jam only at a push ratio above 12; its ramp gives 1.6 **[E]**. Plate 8 had 1.9 against about 4.4.

The toolpaths of the pocket, a cover, the dial, the bolt, the slider and a spring were looked at. That changed three things: the slider of B got a wider foot and a brim, because it stood on one line; the roof moved up, because it would have printed too close to the slider; and the outer wall got room to sag.

**Not checked:** which cutter shapes have room for the pocket, 16.6 wide and 4.0 beyond the rim. That is worth doing only for the winner. The present lock and the earlier levers are not on this plate.

## Expectation

C is the most robust on paper: nothing bends in use. A has the best evidence, because its bolt has worked. B feels most like an ordinary switch, and its spring is the most delicate part. [Test sheet 10](TEST_SHEET_10.md) decides.
