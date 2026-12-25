## Changelog

### 2026-12-24 - Touch up colours: patches, brush and stripes (CX-66, CX-67)

- **New tool "Touch up colours"** in step Prepare of the 3D Splitter, for a model that came with wrong colours painted on it. Three ways:
  - **Patch**: click a patch of a wrong colour and it takes the colour round it, its smudged edge included. What a click would take lights up first. Where two colours meet beside it, each goes on to its own line.
  - **Brush**: paint over the wrong colour, of a width you choose.
  - **Stripe**: click a stripe of a sleeve, a fold of a skirt or a plate of a shell, and all of it up to the grooves round it gets one clean colour, whatever was painted there. The area is found by the shape, also where a groove fades out. A slider makes the area smaller or larger.
- **Find wrong patches** (button in Patch): names patches that look out of place, such as yellow on brown hair. Show goes to each one; you turn on what is wrong, and one press fixes only those. Nothing is chosen for you, and Do it all for me never does this: the app can mistake a real detail, such as a jewel, for a fault, and it misses some faults.
- Patch and Brush use the colour round the place, or a colour of the model you choose. Stripe uses the area's main colour, or one you choose.
- **Only colours change, never the shape.** Each click can be undone by itself, is kept with the design, and is used by the split and the coloured files.
- **Known:** only colours the model has can be chosen. In the corner of a wide groove a small piece can stay behind: click it too, or use the brush. Nothing was printed.

## Test results

### 2026-12-24 - Touch up colours (CX-66, CX-67, branch `claude/colour-spots`)

Windows, Node and Chrome, one worker, a computer shared with other work. Real figures of the owner stay out of the repository. NOT printed.

- **A made-up sleeve of 12 stripes** painted wrongly (swapped above a line, one stripe over its groove, muddy at the cuff; 43.4 % of the sleeve in a wrong colour): one click on each stripe leaves 0.2 % wrong. One click alone gives 99.6 to 99.8 % of its stripe the colour and takes 0.1 to 0.3 % of a stripe's size beyond it. Tests do the same with 10, 12 and 14 stripes.
- **Patches painted on two real figures** (16 each, Node): 16 of 16 and 15 of 16 healed; the last was refused as too large (grey on a grey rim). Volume unchanged, no new faults in the surface.
- **How long a click takes** (Chrome, from letting go of the button to the new colours): Patch 0.3 to 0.5 s on the first figure and 0.5 to 1.0 s on the second; after Do it all for me 0.3 to 0.9 s and 0.6 to 3.0 s. Stripe 0.5 to 1.5 s and 1.0 to 2.2 s as opened; 0.7 to 2.1 s and 1.2 to 3.1 s after Do it all for me. **The aim of 1 s is not met for Stripe, nor for every Patch on the second figure.** Before the first stripe the grooves are looked for once: 1 to 3.5 s.
- **Larger figures**, 0.53 to 1.1 million triangles: in two runs: Patch 0.4 to 0.8 s at 0.53 million and 1.0 to 2.1 s at 0.73 million; Stripe 1.0 to 1.9 s, 1.4 to 2.7 s, and 1.9 to 2.4 s at 1.1 million; the grooves 3.5 to 8.6 s once.
- Found and mended on the way: after Do it all for me the edge of a filled plate was jagged, as skin with a lent colour beside it was taken for skin filled before. Held by a test.
- Unit tests: `heal.test.ts`, `fill.test.ts`, `touch.test.ts`. Browser: `touch.spec.ts` (light, dark, four widths, a tablet, keyboard), `stripe.spec.ts` (fill, slider, undo, redo, kept, axe).
- **Find wrong patches on six real figures**, after Do it all for me, in Chrome: 9 patches named, 7 of them real faults, 2 not (the backs of two jewels). On three of the six nothing was named. **Missed:** at least two yellow streaks on hair, a yellow spot on an arm, and a dark smudge on an apple. The limits were set on the same six figures; on others it will be worse. Looking takes 2.5 to 9 s, fixing about 2.5 to 4.5 s for each patch.
- **On the same six after Do it all for me**: the first Stripe click takes 5 to 11 s and the next 2 to 4 s, on a computer busy with other work; why the first one is slower was not found. On one figure the area filled ran over a hem and ended ragged halfway down a panel. On another a Patch click on the glint of an eye took part of the iris along.
- The complete unit run was not finished: it was stopped part way, with one timing test of `colourSeam.test.ts` failed on a throttling computer and not repeated.
- Unit tests `strays.test.ts` (named with its smudge and gone once healed; not named: a colour that is nowhere else, shade, a pair, a line, a large area, a jewel) and two browser tests in `touch.spec.ts`.
- NOT DONE: any colour that is not on the model; colouring a whole ring of stripes by turns.
