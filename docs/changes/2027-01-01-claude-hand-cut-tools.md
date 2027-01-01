## Changelog

### 2027-01-01: Joints of cuts by hand hold, and taper where they can

- **A taper no longer breaks through the figure.** At least 1.2 mm of the other part stays behind the flat face of a joint that tapers in, measured before the cut is accepted. Where there is less, the joint is less deep or on the other side. Before, a cut could leave 0.06 mm, or come out through the skin, and was called fine.
- **Check before printing uses the same 1.2 mm** behind such joints, and says "Thin wall at a joint".
- **A square line gets its taper.** It was refused with "Draw a closed loop with more dots first".
- **Parts clicked at once, such as both arms, each get the taper they get alone**, in one step to undo. Together they came off nearly flat.
- **A thin top cut along the model's own edges is no longer refused** for a skin without thickness that the rounding of its points left there.

Kept designs are made again as they were. Not tested in print.

## Test results

### 2027-01-01: Cuts by hand, made-up figures

Each of these failed before the change: a wall of 1.2 mm behind a taper at six heights over the bottom of a rod, lines of 3, 4 and 5 corners on a box, two arms clicked at once against one arm alone, a top of 2 mm along the edges of the model, and the check before printing on a plate with 0.8 mm behind its joint. Computer sizes only.
