## Changelog

### 3D Splitter: limbs and a shell are cut flat, turned so that they print standing on the cut (Fable, on `claude/auto-split-parts`)

- **Every limb is cut flat** (owner, 2026-12-21: "the cut should ideally orient the part so it is either straight up or at 45° so everything is self supported"). The plan no longer cuts a limb along the edge of the colour it comes out of (`limbAtColour` with the object cutter): that face came out curved and in steps, and the part sat at an angle. Instead the plane of the joint is turned (15°, 30°, 45°, 60° to eight sides) and moved along the limb (from one radius of the joint toward the body to half a radius toward the tip), and the plane is taken with which the limb, standing on its cut face, needs least support (`printablePlane`, `packages/mesh/src/flatCut.ts`). Leaving the joint counts against a plane (a turn, a move out, skin of the limb left behind), moving in toward the body counts for it, so no stub stays standing on the body where the limb prints as well without. Planes are judged on the triangles of the model, without cutting: what lies beyond the plane and is joined to the tip, through one place only; the best sixteen by a quick estimate are measured as a finished part is (`supportOf`, the same count as `wayOf`).
- No flat cut goes through a small area that is a part of its own (an eye or a mouth on a head).
- **A shell is cut by one flat plane** (`shellPlane`): fitted to the edge of the shell with its rim, turned up to 20° and moved in until 2% of the shell at most stays on the body. What comes off is all that lies beyond the plane, through one place, so skin of the body between the edge and the plane comes off with the shell. An area with which more than a quarter of its own size in body skin would come off (a belly painted on a round body) is not a shell for this: it stays an area cut along its own edge, and the plan says why. Large areas lying on a shell cut flat (its rim by itself) are no longer offered.
- **Order**: small areas (eyes, mouth), then limbs, then the shell, then a straight cut. A tail that comes out from under a shell is a part of its own; the shell's plane then cuts only what is left.
- The plan says for each flat cut how it prints: "cut flat, turned at the joint so that it prints standing on that face without support", or with how much; for a shell also how far its edge is from flat and how much of the body comes off with it. A shell cut flat is joined by pegs like a limb and cannot be changed by clicks.
- Numbers in `splitterDefaults.flatCut`; chosen on two figures, NOT TESTED in print. `limbAtColour` stays in the library, unused by the plan.

## Test results

### Flat cuts that print (2026-12-21, Windows, Node)

- `packages/mesh/test/flatCut.test.ts` (6 tests): an arm that goes straight out and then straight down needs over 1000 mm³ of support standing on a cut square through its joint and under 50 mm³ on the turned cut, the real cut agreeing with the estimate to within 30 mm³ and coming off in two parts; a straight arm keeps its square cut, moved in but never into the body; a cut never goes through an area that is to stay whole; a shell with a flat edge is cut along it (no support, real cut); with an uneven edge the plane moves in until the whole edge is on the shell, and reports the skin of the body that comes off; what was cut off before is left out, and a shell cut flat is a natural part however much of the body it takes.
- `npx vitest run packages/mesh apps/web/src`: 84 files, 677 tests pass. `npm run typecheck` and eslint on `apps/web/src/split`, `packages/mesh` and `packages/defaults/src` clean.
- The owner's Squirtle (394k triangles, 150 mm, not committed), in Node with the planner's own steps and then real cuts in the planned order, each through the one place nearest the plane's point, measured with `wayOf` standing on the cut face (`overhangDeg` 50):

  | part | joint plane before | planned flat cut | plane |
  |---|---|---|---|
  | right leg | 1146 mm³, 117 mm² touched | 11 mm³, 14 mm² | turned 30°, 3.5 mm in |
  | left leg | 1130 mm³, 121 mm² | 5 mm³, 8 mm² | turned 30°, 3.6 mm in |
  | tail | 490 mm³, 184 mm² | 56 mm³, 23 mm² | turned 45°, 6.8 mm in |
  | left arm | 0 | 0 | turned 15°, 3.5 mm in |
  | right arm | 0 | 0 | turned 15°, 3.5 mm in |
  | head | 160 mm³, 66 mm² | 160 mm³, 66 mm² | the joint, unchanged |
  | shell | (object cut before) | 3757 mm³, 654 mm² | one plane, normal (-0.01, 0.86, 0.52) |

  All seven cuts came off in two parts each; the tail is a part of its own, cut before the shell. The plan has 10 parts and the body: shell, mouth, two eyes, two legs, tail, two arms, head. Planning the flat cuts takes about 6 s of the plan (limbs 0.3 to 1.6 s each, the shell 2.8 s).
- **The shell does not print without support, and one plane cannot do better here.** The edge of Squirtle's shell is up to 30 mm off flat (the rim runs forward over the shoulders and back under the tail), so the plane that keeps the whole rim on the shell lies in front of it: 38 cm² of body skin comes off with the shell, including the root of the tail behind the tail's own cut, and the shell part is most of the trunk (369 cm³). Standing on the cut face with the dome up it needs 3757 mm³ under the rim and that root. Planes that take less of the body cut slantwise through the tan dome (tried: with 30% of the shell left on the body it needs 495 mm³, but the seam runs across the dome); they are not taken. The body that is left lies on the same face (1777 mm³).
- Charmander (184k triangles): arms 0 → 0; legs 1382 and 1255 mm³ → 2 and 0 mm³ (turned 30°); head 4060 → 453 mm³ (turned 30°); the tail cannot stand on a cut square through its joint (it reaches below it) and needs 3085 mm³ on the planned cut (1141 mm³ laid its best way). The belly would take 24 cm² of the body with it (31%), so it is not cut flat and stays an area cut along its edge, as before. 18 parts and the body planned, as before this change.
- Not done: nothing printed or sliced; the app itself was not run on the models for this change (the worker's steps were run in Node); the eyes and mouth (object cutter with the tapered seat) were not cut in this run, so the right eye's "held from all around" was not looked into; no test of the store's `cutPlan` with a shell cut flat.
