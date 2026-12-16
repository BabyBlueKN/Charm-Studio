# Implementation specification: Click lock C1

Deliverable 12, for Claude Code or Codex. **Do not start before the owner has reported coupon 1 and approved the change.** Read AGENTS.md, the current standard, and [05](05-RECOMMENDATION.md) first. Where the coupon changed a number, the coupon wins.

## Goal

A stamp with the setting `click` gets three notches in its side edge, and its cutter gets three spring fingers in the lip. Everything else about both stays the same to the last digit. With the setting off, stamp and cutter are byte-for-byte what they are today.

**Start from a main that contains commit 29b5a8f or later.** It makes a cutter refuse a second stamp with DuoLock (`borrowedLocks`). Click must not be refused there: sharing is one of its purposes.

**Not in scope:** insert, slide, changes to DuoLock's shape, any change of cutter or stamp sizes, removing DuoLock.

## Frame of one place

As in `cad/parts.py`. Origin on the stamp's edge at the nub. X points out of the cookie, Y along the edge (times `hand`), z = 0 is the cutter's pressing face on the bed, z up to the blade. The stamp prints the same way up, rear face at z = 0; in the cutter it sits 0.20 higher.

```ts
export type LockKind = 'duolock' | 'click';
export interface ClickSite {
  x: number; y: number;      // on the stamp's outline
  angleDeg: number;          // outward normal
  hand: 1 | -1;              // which way the arm runs
  standMm: number;           // near side of the module, from the edge along the normal
  tiltDeg: number;           // lean of the module, -18..18
}
export type ClickFailure = 'no-backing' | 'several-pieces' | 'cutter-size' | 'thin-backing' | 'no-edge' | 'too-close';
export type ClickPlacement =
  | { sites: readonly ClickSite[] }                       // 2 or 3
  | { sites: null; code: ClickFailure; reason: string };  // plain words for the user
export function placeClick(outline: Region[], cutter: CutterSizes, spec?: ClickSpec): ClickPlacement;
```

`placeClick` takes **no handle and no artwork**. That is a requirement, not an omission: stamps with the same outline must get the same places.

## Work packages

### 1. Numbers

- Add `packages/defaults/research/click-c1.json` from `data/params.json` (`notch`, `home`, `click`, `placement`) plus `revision: "C1"` and `reachByMaterial`.
- Test: the file equals the CAD's numbers; cutter sizes equal `cutterDefaults`.

### 2. Placement (`packages/contours/src/locks/click.ts`)

Port the search in `scripts/place.ts`:

1. Take the outer ring, simplified to 0.02. More than one region: `several-pieces`.
2. Walk the edge in 1.5 mm steps. Keep a point if the edge leaves the nub's straight line by no more than 0.25 over ±1.9 mm and the stamp is solid 3 mm behind it.
3. For each point, both hands and each lean, find the least stand-off at which every sample of the moving parts is at least 2.35 from the outline (gap 0.35 + wall 2.00). Refuse more than 6 mm, or more than 5 mm past the lip. Keep the one that sticks out least.
4. Choose three: not overlapping (1 mm apart), normals with no gap over 181 degrees, the stamp's middle inside the triangle, spread at least 0.3 of the smaller side. Best score: spread − 4 × sag − half of what sticks out.
5. Else two: normals at least 150 degrees apart, at least half the smaller side apart, the line no further than 0.15 of the size from the middle. Else fail with `no-edge` or `too-close`.
6. `cutter-size`: wall 2.00 and gap 0.35 as in the standard, and height at least 13.20. At home the stamp's face is 7.20 from the pressing face (0.20 + 4.00 + 3.00), and 6 mm of dough **[A]** must fit under it. Use the stamp's real backing and relief, and the one dough number that `duoLockCutter` already holds. A lip flange of 3 mm or more is no reason to refuse: inside the module the lip ends at 3.00 anyway.
7. Ties go to the first point along the ring, so that the same outline always gives the same answer.

Speed it up with a distance grid; target 0.3 s for the goat at 110 mm.

Tests:
- The 84 outlines of `data/placement.json` (12 library shapes, goat, jumpsuit; 40 to 110 mm): three places each.
- Two stamps, same backing shape, other artwork: equal sites. Use the cases of `scripts/shared.ts`.
- Turning the outline by 37 degrees turns the sites with it, to 1.5 mm.
- A mirrored set builds, and stamp and cutter still match. Do not copy DuoLock's refusal of mirrored sets.
- A 20 mm circle and a 6 mm wide bar fail with a plain reason and no exception.

### 3. Notches (`packages/kernel/src/occt/locks/click.ts`, `notchStamp`)

- Edit the closed shell as `cutLockGrooves` does: split the side faces that a notch crosses and add its five faces. The rear face is not touched (the notch starts 0.60 above it).
- Refuse a backing under 2.90 with the size in the message. `withClick` in `commands.ts` raises a thinner backing to 2.90, as `withDuoLock` does for its own size.
- Check that artwork cut into the face stays 3 mm away from a notch.
- Tests: closed shell; one body; volume falls by 3.08 ± 0.1 mm³ per straight-edge notch; rear face unchanged.

### 4. Fingers (`addFingers`)

**Trial first, at most one day.** Build the cutter's lowest 4 mm as layers, since every finger surface is upright except the nub:

| Layer, z | Plan = region operations on the cutter's own rings |
|---|---|
| 0 to 0.20 | lip + module − slots widened by 0.15 − window |
| 0.20 to 3.00 | lip + module − slots − window |
| 3.00 to 3.40 | wall − window; lip slope outside the modules |
| 3.40 to 4.00 | wall; lip slope outside the modules |

Inside a module the lip ends flat at 3.00. The nub's two slopes are added as faces on the finger's end. Faces between layers come from the difference of neighbouring plans. If the lip's slope makes this awkward, cut it at the module's borders, as `addLockEars` does.

Pass: goat and jumpsuit at 75 mm, under 1 s each, closed, one body. Fail: stop and report, with the time and error. Do not fall back to general solid operations on the whole cutter without asking.

Tests:
- Compare with the reference CAD (`exports/click_cutter_piece.step`): volume to 0.5 %, section at z = 1.65 to 0.02.
- Bore, wall and blade above z = 4.00 equal those of the plain cutter.
- The stamp at home overlaps the cutter by 0 and clears the nub.
- The finger touches the cutter at its root only.

### 5. Document

- `StampSettings.lock?: 'click'`. Keep `duoLock?: boolean` as it is; both at once is invalid.
- `CutterSettings.keepLockHoles` stays for DuoLock. Add `keepClick?: boolean`: fingers stay when the stamp has no notch.
- Next schema version. Migration changes nothing in old files. Test: an old file with DuoLock opens, saves and builds the same.
- Evaluator key: the cutter depends on the stamp when either lock is on (`evaluator.ts`, beside the `duoLock` term).
- One undo step for the switch, as now.

### 6. Screen

- `LockChoices.tsx`: one switch, "Click the stamp into the cutter", off by default. Text when on: "Three small springs in the cutter hold the stamp. Pull the handle up to lock, push down to stamp. Not yet tested in print." Drop the last sentence only after the owner's report.
- DuoLock's switch shows only for a set that already has it. Same for the Locks page in Handles.
- When no place fits: the reason, and "The set works without it."
- Follow `docs/design/FRIENDLY_UI.md`.
- Browser test: switch on, both parts change, undo, reload.

### 7. Export and print check

- STL and 3MF need no new part. Check that the 3MF still has one object per cutter.
- If the filament is PLA Basic and the click is on, warn.
- Slice goat 75 for A1 and X2D with the real profiles. In the first layer and at 1.6 mm, `scripts/toolpath.py` must show both slots open and the arm in lines along its length. Record time and grams against the plain cutter.

### 8. Standard and papers

With the owner's approval only: a new revision that replaces section 3 for new sets, `CURRENT_STANDARD.md`, `docs/CHARM_TRACE.md`, the change record and the tests in the same change, as AGENTS.md asks. Earlier revisions stay.

## Done when

- [ ] Coupon 1 passed and its numbers are in `click-c1.json`
- [ ] With the lock off, meshes of the fixture sets are identical to before
- [ ] All tests above pass, with typecheck, lint, unit tests and build
- [ ] Goat and jumpsuit 75 mm sliced on both printers, toolpaths looked at
- [ ] Saved DuoLock sets still open and build
- [ ] Nothing says "tested" or "proven" beyond what the owner reported
