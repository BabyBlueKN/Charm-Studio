## Changelog

### 2026-12-29 Cuts go a little quicker, with exactly the same result

- Making the surface whole after a cut (`repair.ts`) no longer looks again at edges where nothing changed since the last look, and makes fewer small lists on the way.
- A look whether something stands between two points (`TriTree.blocks`) ends at the first thing in the way. Until now it went on through everything along the line. The boxes of the tree are passed over sooner as well, for every ray.
- Every point and triangle is the same as before, to the last bit.

## Test results

### 2026-12-29 The same cut, quicker

- New: `tree.test.ts` holds rays and lines of sight against a look at every triangle; `repair.test.ts` holds one repair against the number of its points and triangles from before the change.
- Two searches that a review had named were measured and left as they are. The distances from the outline of a cut take 0.03 to 0.1 s of a cut of 3 to 6 s; an outline has 400 points at most, and with a tree over its edges they took twice as long. The search for the places of the pegs takes 0.2 to 0.5 s of 14 to 49 s, and running extremes of its rows saved about a quarter of that.
