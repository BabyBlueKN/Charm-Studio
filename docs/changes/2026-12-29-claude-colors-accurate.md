## Changelog

### 2026-12-29 — Color cleanup measured against models cut by hand (CX-85)

- **Shadow painted into folds.** A picture paints the folds of yellow hair brown, and the cleanup gave that brown a filament of its own: streaks. A thin darker patch of the same hue in one strong color, lying in a fold, now takes the color round it (`packages/mesh/src/foldShadow.ts`). Eyes, brows and mouths, and what the person protected, are left alone.
- **What is right stays right.** Lines are no longer moved across a bit with a shade of its own (a brown brow beside yellow hair was lost), and a small patch goes into a groove only when most of its whole edge does (drops lost their tips).
- **The finder names no pattern.** Several alike, such as drops on a sleeve, are meant and are neither named nor offered (`faults.ts`, `strays.ts`).
- **A bulging button is no smear.** The round centre of a flower was offered in the color of its petals; only flat patches are named now.
- Splits kept before are read and made again as they were: the new sizes are optional in a kept step.
- Tried and left out: painting over faint stains. No limit told them from small real details.

## Test results

### 2026-12-29 · Color cleanup (CX-85, branch `claude/colors-accurate`)

- New tests on made-up bodies: shadow in folds (8), what is right stays right (2), no pattern named (3), a dome is left (1), a kept step without the new sizes is read as it was (1).
- Vitest, the files concerned: `colourLines`, `alongPicture`, `foldedLines`, `faults`, `strays`, `ready`, `recipe`, `touch`, `touchLeave` passed; typecheck and lint clean. The long suites run on GitHub.
- Measured on six private models of 150 mm against the same ones cut by hand. Not printed.
