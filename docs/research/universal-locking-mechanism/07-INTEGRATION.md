# Software roadmap and architecture

Deliverables 10 and 11. **A plan for after the coupon.** No program code was changed. The step-by-step specification is [08](08-IMPLEMENTATION_SPEC.md).

## Principle

The lock is a guest in the stamp and the cutter. It asks for an outline and the cutter's sizes, and gives back places and small edits. Stamp and cutter code know one function each, not which lock it is. A new lock version then touches its own folder only.

```mermaid
flowchart LR
  spec["defaults: click-c1.json<br/>(versioned numbers)"] --> place["contours: locks/<br/>where they go"]
  spec --> geo["kernel: locks/<br/>notches and fingers"]
  outline["stamp outline<br/>+ cutter sizes"] --> place
  place --> geo
  geo --> stamp["stamp node"]
  geo --> cutter["cutter node"]
  set["document:<br/>lock setting"] --> stamp
  set --> cutter
  stamp --> out["STL, STEP, 3MF"]
  cutter --> out
```

## Modules

| Place | New or changed | Job |
|---|---|---|
| `packages/defaults/research/click-c1.json` | new | The numbers of [data/params.json](data/params.json) with a revision name, frozen once released |
| `packages/defaults/src/index.ts` | changed | Exports the spec and the reach per material |
| `packages/contours/src/locks/types.ts` | new | `LockKind`, `LockSite`, `LockPlacement`, failure codes |
| `packages/contours/src/locks/duolock.ts` | moved from `locks.ts`, unchanged | Placement of the old lock |
| `packages/contours/src/locks/click.ts` | new | Placement by outline only |
| `packages/contours/src/locks/index.ts` | new | `placeLock(kind, outline, cutter)` |
| `packages/kernel/src/occt/locks/` | `duolock.ts` moved, `click.ts` new | `notchStamp(faces, sites)` and `addFingers(faces, sites)` |
| `packages/kernel/src/occt/stampNodes.ts` | a few lines | Calls the lock by kind |
| `packages/document` | changed | Setting, schema step, undo |
| `apps/web/src/ui/LockChoices.tsx` | changed | Off, Click, and DuoLock only where a saved set has it |
| `packages/kernel/research/click/` | new | CAD from this study's `cad/`, as reference for the tests |
| `reference/charm-cookie-cutter/` | new revision, **owner's approval needed** | The standard's text |

One thing could be shared later: the insert and the slide use the same places and the same notch.

## Roadmap

| Phase | Content | Starts when | Size, estimated |
|---|---|---|---|
| 0 | Coupon 1; freeze the reach | owner prints | the owner's time |
| 1 | Spec file, placement, tests. Nothing visible | coupon passes | small |
| 2 | Notches in the stamp, fingers in the cutter, checks | phase 1 | **largest; has the one open technical risk** |
| 3 | Setting, migration, inspector, warnings | phase 2 | small to medium |
| 4 | Print check: slice on A1 and X2D, read the toolpaths | phase 3 | small |
| 5 | Standard revision, real sets, DuoLock hidden for new sets | owner's approval | small |

**The open technical risk:** the cutter is a closed shell of flat faces. The fingers cut its bottom, the lip's slope, the wall and the bore. General solid operations on such shells took 14 to 86 seconds and one result was invalid (measured in this repository on 16 December 2026, see `duolock.ts`). So phase 2 begins with a short trial of the layered method in the specification.

## How the brief's points are met

| Point | Answer |
|---|---|
| Independent generator | Own folder, own numbers, own tests |
| Standard interface | The notch, with its own version |
| Automatic places | By outline; at most 3.1 s in research code on the 84 outlines (measured on this computer); the target is 0.3 s |
| Collision detection | Once per release in CAD for the module; per set only distances are checked: module to wall, module to module, notch to artwork |
| Material presets | One number, the reach |
| Options | Off, Click; later a strength choice only if the coupon shows a need |
| Backward compatibility | Saved DuoLock sets open and build the same; schema step with a test |
| Geometry validation | Closed shell, one body, volume within 1 % of the expected change |
| Regression tests | See the specification |
| Printer check | A slice on A1 and X2D, and slots open in the first layer's toolpath |
| STL and 3MF | No change: fingers are part of the cutter's mesh |
| Versioned specification | `click-c1`, never edited after release; `c2` beside it |
