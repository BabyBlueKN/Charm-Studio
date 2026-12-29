## Changelog

### 2026-12-29 — Color cleanup measured against models cut by hand (CX-85)

- **Shadow painted into folds.** A picture paints the folds of yellow hair brown, and the cleanup gave that brown a filament of its own: streaks. Such a patch now takes the color round it, but by itself only when it is long and thin, runs through a fold for most of its length, and fades out softly at its edges (`packages/mesh/src/foldShadow.ts`). Eyes, brows and mouths, and what the person protected, are left alone.
- **Nothing goes in silence.** The result says how many shadows were cleaned away, and "Look at the shadows" lists them with a picture before and after: put one back, or all.
- **Doubtful ones are offered, not changed.** A dark line in a fold with an edge of its own (a belt, a stripe across a dent) stays; the list shows it with a picture of both, "It is shadow" or "Leave".
- **What is right stays right.** Lines are no longer moved across a bit with a shade of its own (a brown brow beside yellow hair was lost), a small patch goes into a groove only when most of its whole edge does (drops lost their tips), and a round button gives no more than 4 % of itself when its edge is made even.
- **The finder names no pattern.** Several alike, such as drops on a sleeve, are meant and are neither named nor offered (`faults.ts`, `strays.ts`).
- **A bulging button is no smear.** The round centre of a flower was offered in the color of its petals; only flat patches are named now.
- Splits kept before are read and made again as they were: the new sizes are optional in a kept step.
- Tried and left out: painting over faint stains. No limit told them from small real details.

## Test results

### 2026-12-29 · Color cleanup (CX-85, branch `claude/colors-accurate`)

- New tests on made-up bodies: shadow in folds (14, among them a button of 2.4 mm, a belt of 0.9 mm in a groove and a stripe across a dent, which keep at least 95 % of their area), the list of what was taken and what is offered through the worker (1) and in the panel (4), what is right stays right (2), no pattern named (3), a dome is left (1), a kept step without the new sizes is read as it was (1).
- New browser test `fold-shadows.spec.ts`: light at 1024 px and dark at 768 px, axe, keyboard, words on one line. Passed on GitHub.
- Measured on six private models of 150 mm against the same ones cut by hand. Not printed.
