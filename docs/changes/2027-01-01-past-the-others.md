## Changelog

### The check before printing follows a part until it is really off

- Before, a part counted as free as soon as its own joint was clear. A part that then ran into another place of the figure on every side, such as one under a roof with posts all round, was called good, and the two printed parts would never have gone together. The check now follows it until it is past all others.
- It is tried straight on first. Where something hangs over it, it is tried off to every other side from a few places on as much of the way as it gets. So a part that is lifted a little and then led out to one side is no fault.
- Such a part is told in its own words: “Cap cannot get to its place: another piece of Body is in the way on every side.”
- After “Split it for me” the check did not know the ways the parts were cut to come off: the whole plan is one step to undo, and the ways were kept beside that step, where the check did not look. The same went for a kept split that was opened again. It looks there now.
- Of a part that does not come off, the place shown is the one that holds it along the way with the least in it. Where the planned way went into the other part, its whole seat was marked.
- Only the check before printing asks this (`leaves` of `partsCheck` in the defaults). The cuts choose their ways as before, so every split comes out as it was.

## Test results

### Parts that do not get past each other, 2027-01-01

- `packages/mesh/test/partsCheck.test.ts`: a plug under a roof with walls on all four sides is found, and was called good before. With one or more sides open nothing is said. Where the roof is a part of its own that comes off first, nothing is said; where it is locked, it is named as what is in the way.
- The same file: a cap with a rim 6 mm deep under a roof 40 mm thick, with 9 mm of room and one side open, goes together and is not told. With that side shut, or 4 mm of room, it is.
- `apps/web/src/split/worker.away.test.ts`: the app's check asks for this and its cuts do not.
- `apps/web/src/split/model.test.ts`: the planned ways are known when a whole plan is one step to undo; none were before.
- The seven real figures as main cuts them today: three parts that do not come off, each locked along 1,000 ways all round, and named before as well. The new steps add no other. On up to 1.8 million triangles this part of the check takes 0.5 to 2.4 s.
- NOT TESTED in print.
