## Changelog

### Added
- "Split it for me" on a figure of up to nine parts takes it apart along its joints, the flattest first: the head comes off at the collar before the face comes off its hair, then the lower half, the shoes and the hands. Each joint is a taper that starts at the seam and ends in one flat face, so there is no flat cut with a visible seam (owner, 2026-12-31). Small things, such as a mouth, keep their own seat (`naturalJoints` in the defaults, `packages/mesh/src/naturalJoints.ts`).
- The raised side of a joint goes on the upper part, which then stands on its flat face to print. Where the seam would leave its line there, it goes on the other part.
- Where something hangs over a joint, such as a cuff over a wrist, the seam follows the place where the lip is seen to end. The cuff keeps its rim, and the strip of wrist under it stays behind, out of sight.
- A thing that lies in several places, two ears that touch only the hair, has a joint at each. Its pieces are named after it ("Face, piece 2"). They count as one part of the plan. A place whose joint is refused is cut the usual way, and the app says so.
- A gap from a fit test that was chosen for the whole plan is used for these tapers too, and the line above the list speaks of the taper.
- After the cut the app names the parts for which no even taper could be made. Those are cut as before.

### Changed
- The list of parts says "Slides in" for each part of such a plan, in place of "Best for this part". As soon as a connector, a gap or a line is chosen for one part, or one connector for all, the plan is cut as before.

## Test results

### A plain figure by one click
- On a plain figure made in code the head parts at the neck before the face parts from the hair, a small mouth stays on its face, and a joint goes straight across the face of an earlier cut. A post in an undercut pocket gets its second line at the mouth of the pocket.
- The plain figure is also taken apart by the worker's own code, one joint after the other: shirt, hands, face, two ears and hair each come off with a taper and a flat face, no seam more than 1 mm off its line. Two shoes that touch under two separate legs meet the trousers in two lines at once; that is no joint yet, and they go the usual way.
- In the app with a stand-in for the worker: the order, the better side of each joint, the line out from under a lip, the usual way where no taper can be made, and a plan with something chosen by hand left alone.
- Plans of ten parts and more are cut as before. Saved splits keep their steps.
- Not tested on prints.
