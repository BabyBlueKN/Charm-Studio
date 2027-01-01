## Changelog

### 2026-12-31: Make room for one part in another

- In Edit, choose two parts that stand in each other, for example after one was made larger or bent: "Make room" gives the second a hollow for the first, and both stay. "Other way round" changes which goes into which. The part that gets the hollow has to be an opened 3D model; what goes in can be a shape or text too.
- The gap is that of every joint: 0.15 mm at the edge, more where it is hidden, up to 0.25 mm in a large curved joint (`splitterDefaults.jointRoom`). Small parts get it too.
- It says which way the part comes out, and warns when the part cannot be put in any more because the opening is narrower than what has to go through. It also warns when the two still touch over a good part of the hollow, because the wall there is too thin for a gap. It is refused when the other part would fall in two.
- One step to undo. The name, the place and the colors stay, and the walls of the hollow take the nearest color of their own part. The skin that is seen changes only at the edge of the hollow.
- Not print-tested.

## Test results

### 2026-12-31: Make room for one part in another

- New tests for a ball, a round plug and a leaning one in a block: 0.15 mm at the edge within 0.03 mm, 0.2 to 0.28 mm where it is hidden, one closed body, the skin beside it where it was; a small pin; a caught ball; a wall too thin for a gap; a part that would fall in two; colors, words, one undo; in the browser in both themes, and the other way round.
- Nothing was printed for this.
