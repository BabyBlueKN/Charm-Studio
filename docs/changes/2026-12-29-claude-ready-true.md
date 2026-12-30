## Changelog

### 2026-12-29 — Prepare: flat facets are made round only within a limit

"Smooth and repair" made every model round whose facets show, however far that moved the surface: a coarse ring got 9 % larger, a stepped plate bulged by 2.5 mm. Now the surface may move by 0.6 % of the size of the model, and never by more than 0.6 mm. A coarser model stays as it is, and the list says how far it would have moved; Enhance can still do it. Faces with five corners or more are flat on purpose and stay flat. When facets are made round, the list tells how far the surface moved and the volume before and after. Splits kept before are made again exactly as they were.

The check of a model finds where its surface passes through itself by looking at triangles that lie side by side together, with the same result in the same order. A model that only got other colors is not checked a second time.

## Test results

### 2026-12-29 — Facets within a limit (self-check)

- A ring of 100 mm with 12 by 12 flat faces holds 8.8 % less than the round ring its points lie on, and 0.4 % less once it is made round: the growth is that of the facets. It moves by 2.1 mm for that, so it stays as it is now. With 32 by 32 faces it moves by 0.31 mm and is made round.
- A stepped plate and a cut gem, flat on purpose, stayed as they are; made round before, they moved by 2.5 and 2.0 mm.
- New unit tests fail with the code before and pass with this one. The distance that is told equals the largest distance found with a search over both surfaces.
- Crossings: the same pairs, depths and order as before on clean, rough and crossing surfaces and loose triangles, with and without a limit. NOT TESTED in print.
