## Changelog

### 2026-12-20 - Split by colour: review the parts before anything is cut

- **Each colour part can stay on the body.** In the list of parts a split by colour would make, "Leave on the body" keeps a colour with the body: it is printed with it, in the body's colour. Thin shading and dark patches no longer come off as strips that cannot be printed. Part 1, the largest colour, is always the body.
- **Colour parts can be joined as one part**, such as the eyes and the mouth: tick two or more and choose "Join as one part". "Split apart" makes them parts of their own again. Nothing is cut before "Make parts".
- **Small things of several colours, such as the eyes, come off together as one part, each whole**, instead of staying on the body. They are listed as a part of their own, shown in the colour that covers the most of them.
- When every colour is left on the body, "Make parts" is off: there is nothing to cut.

## Test results

### 2026-12-20 - colour review, Windows, Chrome

- PASS - `npx vitest run packages/mesh apps/web/src/split packages/render`: 29 files, 265 tests (on top of CX-35c, claude/splitter-fixes-4f7572).
- PASS - Chrome `model-split clean-split`: 36 passed, including "a split by colour is reviewed before it is made: a colour left on the body, two colours joined as one part".
- PASS - `npx tsc -p tsconfig.json --noEmit`.
- NOT RUN - the owner's turtle with the review step: waits for smooth seams and flat seats (separate branches).
