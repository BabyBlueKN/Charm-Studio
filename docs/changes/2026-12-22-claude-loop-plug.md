## Changelog

### 2026-12-23 A plug for any loop: the engine (CX-56b)

- New in `packages/mesh`: `loopPlan`, `plugPreview` and `cutLoopPlug` (`loopPlug.ts`). A part is cut off along any closed loop on its skin. The two parts share one face: the plane of the loop where it lies near one, otherwise the most even face through it that stays inside the part.
- The plug has the outline of the cut, moved in, rounded and tapered, with a flat end. A nearly round one gets a flat side so it cannot turn. The hole is wider and deeper by the gaps of the pegs. The seam on the skin stays closed.
- Which part gets the plug is chosen by the support both parts need, an estimate. The caller can turn it round, or ask for no plug.
- `plugPreview` gives the face, the plug and the hole as triangles without cutting. The cut has the same ones.
- When it cannot be done, a reason code comes back with the stretch of the loop in the way, and for a wall that is too thin the largest plug that fits.
- No button uses it yet. The other cuts are unchanged.

The sizes in `splitterDefaults.loopPlug` were chosen on screen. Nothing is sliced or printed, and no fit is proven.

## Test results

### 2026-12-23 CX-56b a plug for any loop (branch `claude/loop-plug`)

Windows, Node, on a PC that was busy with other work. Self-review only. Nothing sliced or printed.

- `packages/mesh/test/loopPlug.test.ts`: 16 tests on made-up shapes: a neck, a loop that leans 25°, one that goes up and down by 3 mm, a long thin one, a bump in a groove, two walls 1 mm apart, a ring, a post under a ceiling, a sharp corner, a loop that crosses itself, a tiny one. For every cut: both parts closed, volumes add up but for the room round the plug, no overlap as the part is pulled off, and the plug at least 0.125 mm from its hole for a gap of 0.15 mm.
- Two real figures of 150 mm, a painted figure (184,000 triangles) and a figure in one colour (394,000): head, one arm, one leg and tail, plus a waved loop round the neck; each without a plug and with it on either side.
  Every cut without a plug and every plug on the part that comes off worked, with both parts ready to print by `checkMesh`. With the plug on the body all worked but the tail of the second figure: the wall round the hole would be too thin, and it said that a plug over 38% of the face fits. The seam lies within 0.41 mm of the loop.
- Support, an estimate in mm³ for both together with the penalties of `supportOf`, the plug on the part or on the body. Painted figure: head 21,000 or 24,100; arm 3,000 or 5,400; leg 21,700 or 22,300; tail 8,900 or 12,000. Figure in one colour: head 30,700 or 35,300; arm 6,400 or 10,200; leg 27,400 or 28,000; tail 3,200 or too thin. So the plug went on the part each time. On a ball on a neck, in the tests, it goes on the body.
- Time on the figure with 394,000 triangles: preview 0.01 to 0.17 s in the last run, up to 0.56 s once in a run beside other checks; working out a loop 0.3 to 1.5 s, the most for the first loop on a part; the cut 3 to 7 s without a plug and 6 to 13 s with one.
- A loop on level skin takes off a lid about 0.6 mm thick, because the face is held that far under the skin.
