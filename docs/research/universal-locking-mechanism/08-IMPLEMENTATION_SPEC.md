# Implementation specification: lever lock L1

Deliverable 12, for Claude Code or Codex. **Do not start before the owner has reported the test plate and approved the change.** Read AGENTS.md, the current standard, and [05](05-RECOMMENDATION.md) first. Where the plate changed a number, the plate wins.

> Only if the owner chooses the lever after the test plates. For the thumb bolt see [10](10-THUMB_BOLT.md).

## Goal

New sets with the lock on get a shaped pivot hole, a shallow seat, and four loose parts (two levers, two jaws). Saved sets with the old lock build exactly as before. With the lock off, stamp and cutter are byte-for-byte what they are today.

**Start from a main that contains commit 29b5a8f or later.** Its rules stay in force: shared cutters, mirrored sets and wide lip flanges are refused for L1 too.

**Not in scope:** new lock places, the bolt, changes to ears, lip, stamp or cutter sizes.

## Frames

`cad/jaw.py` works in the frame of `lock.py`: X into the stamp, Z to the hand, pressing face z = 0, pivot at x = −1.7. The program works as printed: turn 180 degrees about X, then place by `lockPoint`. `put()` in `cad/lever_sets.py` shows the whole step. **Mind the mirror:** the lever parks along +Y in the CAD and along −y in the program.

## Work packages

### 1. Numbers

- Add `packages/defaults/research/lever-lock-l1.json` with `key`, `jaw` and `revision: "L1"`. Do not touch `duolock.json`.
- Test: the file equals the CAD's numbers.

### 2. Places

No change. Add tests that L1 stays inside what `placeLocks` already keeps free:
- The jaw's plan (5.2 to 11.7 by −6.5 to 3.6) lies inside the receiver's (5.2 to 12.6 by −6.5 to 4.6).
- The wings' radius 3.50 is below `clipRoom` / 2 = 3.70.
- Reach toward the dough is 5.00; the cutter's least height may go from 11.25 to 11.00. Keep 11.25 unless asked.

### 3. Shaped hole (`addLockEars`)

- The pivot's `hole()` becomes a closed outline: circle Ø5.40, with two openings to radius 3.65, 76 degrees wide toward the cutter's wall and 46 degrees wide opposite.
- It runs straight through, as the round one does. At least 1.5 of ear must stay outside it.
- Tests: closed shell; one body; section equals `keyhole()` to 0.02; everything outside the hole equals the old cutter.

### 4. Seat (`cutLockSeats`, beside `cutLockGrooves`)

- A pocket 0.40 deep in the rear face, jaw's plan plus 0.15 all round, open at the stamp's edge.
- The 0.15 lies just outside the place the old receiver kept free, so on a curve the pocket may open at its side. That is allowed; the jaw itself stays inside.
- Least backing: 1.50 + 0.40, plus the depth of artwork cut into the face. The old 3.55 stays for old sets.
- The existing care for an outline point on the pocket's side line applies here too.
- Tests: closed shell; volume falls by area × 0.40 to 1 %; curved and corner edges; 7.1 handle recess stays at least 1 mm away.

### 5. Loose parts

- Make lever and jaw meshes with `cad/jaw.py` and store them as the present parts are. Levers lie upside down, jaws stand on the end away from the cutter. No supports.
- Profile: 0.4 mm nozzle, PLA Tough+. The 0.2 mm plate is no longer needed for L1.
- Tests: closed, one body, flat on the bed, two of each in a set.

### 6. Document

- `duoLock: true` gets a companion `lockVersion?: 'r23.5' | 'l1'`. Absent means `r23.5`, so old files keep their lock. New sets write `l1`.
- Next schema version; test that an old file opens, saves and builds the same.
- The cutter and stamp must never mix versions: a set has one version, changed in one undo step.

### 7. Screen

- The switch stays, off by default: "Hold the stamp in the cutter with two levers".
- Parts page: two levers, two jaws. Steps with pictures: glue the jaws, drop the levers in pointing out and back, turn them in.
- Say "Not yet tested in print" until the owner has reported.
- Old sets: offer "Use the new lever lock", with the note that cutter and stamp must both be printed again.
- Follow `docs/design/FRIENDLY_UI.md`. Browser test: switch on, build, undo, reload.

### 8. Check, standard and papers

- Run `cad/lever_sets.py` on goat and jumpsuit 75: the opening must be empty with the levers parked. **This is the owner's rule; keep it as a regression test.**
- Slice a set for A1 and X2D, look at hole, post and roof.
- With the owner's approval only: new standard revision for section 3, `CURRENT_STANDARD.md`, `docs/CHARM_TRACE.md`, the change record and the tests in one change.

## Done when

- [ ] Test plate passed and its numbers are in `lever-lock-l1.json`
- [ ] Lock off and old lock: meshes of the fixture sets are identical to before
- [ ] Opening empty with levers parked, in a test
- [ ] All tests above pass, with typecheck, lint, unit tests and build
- [ ] Goat and jumpsuit 75 mm sliced on both printers, toolpaths looked at
- [ ] Nothing says "tested" or "proven" beyond what the owner reported
