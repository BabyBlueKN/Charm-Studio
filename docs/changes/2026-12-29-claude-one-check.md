## Changelog

### Print: one check before saving

- By the button that saves, one line says how eight checks stand: whether each part stands, holds on the plate, begins in the air, is thin somewhere, touches the plate on enough, has a brim that touches, has room, and has time to cool. "Show all" lists them, the ones that need a look first, each with a few words.
- What needs a look is one short line with one button that puts it right: find a better side, add a brim, add a joined foot. "Show it" shows the part.
- Red, and a question before saving, only where a print has failed that way: a part on a tip that touches the plate on less than 1.6 mm², or parts in each other's way. A thin neck and a wider tip are yellow now and no longer hold up saving.
- New: a leg or a piece that begins in the air is named before the file is saved, not only by the layers.
- For parts of several files too. There "Find a better side" lays the part the best way up.
- The button that saves stays in sight when much is said above it.
- What only the sliced layers can show (time to cool) says so until they are there.

## Test results

### One check before saving, 2026-12-29

- `packages/bambu3mf/test/safe.test.ts`: a tip as small as those that failed in print is told from a wider one, and from a thin neck.
- `apps/web/src/print/checkRules.test.ts`: each question, its words, its button and its color; the order; what is named elsewhere is not named twice.
- `apps/web/e2e/one-check.spec.ts`: a leg in the air and one press that helps; three files with one fault each and the button for each; nothing covered or cut off, in words for screen readers too.
- Held against 30 parts of one day's prints (private): red are exactly the three that failed. The smallest first layer that held had 1.80 mm², the largest that failed 1.44 mm²: a thin margin from one day.
- Not tested in print.
