## Changelog

### The check before printing follows a part until it is really off

- Before, a part counted as free as soon as its own joint was clear. A part that then ran into another place of the figure on every side, such as one under a roof with posts all round, was called good, and the two printed parts would never have gone together. The check now follows it until it is past all others.
- It is tried straight on first. Where something hangs over it, it is tried off to every other side from a few places on the way. So a part that is lifted a little and then led out to one side is no fault.
- Such a part is told in its own words: “Cap cannot get to its place: another piece of Body is in the way on every side.”
- Only the check before printing asks this (`leaves` of `partsCheck` in the defaults). The cuts choose their ways as before, so every split comes out as it was.

## Test results

### Parts that do not get past each other, 2027-01-01

- `packages/mesh/test/partsCheck.test.ts`: a plug under a roof with walls on all four sides is found, and was called good before. With one or more sides open nothing is said. Where the roof is a part of its own that comes off first, nothing is said; where it is locked, it is named as what is in the way.
- `apps/web/src/split/worker.away.test.ts`: the app's check asks for this and its cuts do not.
- NOT TESTED in print.
