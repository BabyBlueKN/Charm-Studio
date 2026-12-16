# Software roadmap and architecture

Deliverables 10 and 11. **A plan for after the test plate.** No program code was changed. The step-by-step specification is [08](08-IMPLEMENTATION_SPEC.md).

## Principle

The lever lock is a new version of the lock that exists, not a second system. Places, ears and parking holes stay. A version number decides which hole, which cut in the stamp and which loose parts a set gets.

```mermaid
flowchart LR
  old["duolock.json<br/>(R23.5, unchanged)"] --> place["contours: locks.ts<br/>places, unchanged"]
  new["lever-lock-l1.json<br/>(shaped hole, seat, parts)"] --> geo
  place --> geo["kernel: duolock.ts"]
  version["document:<br/>lock version"] --> geo
  geo --> stamp["stamp: groove or seat"]
  geo --> cutter["cutter: round or shaped hole"]
  version --> parts["loose parts page"]
```

## Modules

| Place | New or changed | Job |
|---|---|---|
| `packages/defaults/research/lever-lock-l1.json` | new | `key` and `jaw` from [data/params.json](data/params.json), frozen once released |
| `packages/contours/src/locks.ts` | **unchanged** in phase 1 | The jaw lies inside the old receiver's place, the wings inside the old clip's room **[C]** |
| `packages/kernel/src/occt/duolock.ts` | changed | Shaped hole instead of round; shallow seat instead of rail groove |
| `packages/kernel/research/duolock/lock.py` | unchanged | Old version stays the reference for old sets |
| `packages/kernel/research/lever-lock/` | new | From `cad/jaw.py`; makes lever and jaw meshes and the tests' reference |
| `packages/document` | changed | Lock version, schema step, undo |
| `apps/web/src/ui/LockChoices.tsx`, the Locks page | changed | One switch as now; parts list by version |
| `reference/charm-cookie-cutter/` | new revision, **owner's approval needed** | The standard's text |

## Roadmap

| Phase | Content | Starts when | Size, estimated |
|---|---|---|---|
| 0 | Test plate; set overlap and hole | owner prints | the owner's time |
| 1 | Numbers, shaped hole, seat, two new loose parts, tests | plate passes | small to medium |
| 2 | Version in the document, migration, screen | phase 1 | small |
| 3 | Slice a set on A1 and X2D, read the toolpaths | phase 2 | small |
| 4 | Standard revision, real set, old version hidden for new sets | owner's approval | small |
| 5 | Perhaps: places closer to the handle, as the new jaw is smaller | after real use | small |

**Technical risk: low.** The hole is a polygon where a circle was. The seat is simpler than the groove, as it has no undercut.

## How the brief's points are met

| Point | Answer |
|---|---|
| Independent generator | Own numbers and own loose parts; shares places with the old lock |
| Standard interface | Shaped hole and seat, with a version |
| Automatic places | As now |
| Collision detection | Once per release in CAD; per set the existing distance rules |
| Material presets | Two numbers: overlap and hole |
| Options | Off, or lever lock |
| Backward compatibility | Saved sets keep the old lock and build the same |
| Geometry validation | Closed shell, one body, expected change in volume |
| Regression tests | See the specification |
| Printer check | A slice on A1 and X2D |
| STL and 3MF | Two lever and two jaw objects instead of ten parts |
| Versioned specification | `lever-lock-l1`, never edited after release |
