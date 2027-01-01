## Changelog

### 2026-12-31 | Split connectors (CX-PEG-17)

New cuts use peg layout 17. It checks the wall around flared openings, searches nearby, and can narrow a shared manual peg at its saved center. It squares a turned hole even if the old pin fit, checks the full wall around tapers and can move shared magnet pairs inward after resizing. Earlier cuts keep their layout, even when a saved split already used two layouts. A cut with no connector choice also starts layout 17.

Every layout repairs a hole too tight for its pin and a taper that breaks into a blind hole. A second cut checks a locked magnet from its opening. A missing partner or a split pocket leaves no stray hole.

The turn check samples 0.1 degree each way against the whole neighboring part. The sheet counts the same spares as the print file. A second cut names the piece left without a connector and counts magnet pairs. A loop can follow an edge past a single hidden dot. A failed preview keeps the manual count.

## Test results

### 2026-12-31 | Replay and new cuts

For square blocks 8.6, 8, 7.4, 6.6, 6, 5.4 and 4.6 mm wide, layout 16 gave 5, 5, 3, 3, 3, 1.75 and 1.75 mm. Joint records, vertices, triangle indices and face sources matched f62448bfa byte for byte. Layout 17 gave 5, 3, 3, 3, 1.75, 1.75 and 1.75 mm.

Both layouts kept the taper out of a blind hole and restored 2.00 mm round holes and a 4.30 mm square hole. Only layout 16 kept a 10 mm taper beside a thin closed wall. After a second cut and a reduction from 40 to 36 mm, layout 16 kept three 5 mm pegs. Layout 17 used 4 mm at the same centers and moved two pairs of magnets inward.

Nine stacked 6 by 6 by 40 mm blocks gave eight loose joints. Each group had one warmup and seven timed calls. Median times in milliseconds, in order from f62448bfa to layout 17 and back to f62448bfa, were 200.8, 179.2, 208.2 for placement and 228.7, 202.1, 209.5 including finished meshes. Both beat the 3% limit. Before the optimization the branch took 1154.5 and 1148.0 ms with finished meshes. An initial 231.6 ms run missed the limit against 202.5 and 189.8 ms. The final search skips impossible openings and checks flat faces against a box around the hole. Other faces still get the solid check.

Layout 17 adds no wording. The joint fixes added or changed these lines. Brackets stand for values shown in the design.

- Try to let the part turn on one pin
- [Part] blocks the turn.
- The part cannot turn at this joint.
- The taper was made smaller to keep the wall intact.
- What the connector is and its size, then "made smaller to fit".
- What the connector is and its size, then "moved to fit".
- The connector was left out of both parts because it did not fit.
- The magnets moved inward to keep the wall intact.
- One round pin, [width] mm wide and [length] mm long.
- Glue it into the part named in the step only.

The existing warning now covers magnets too. It reads "[Part] has no connector on the face next to [other part]."

The save test checked the three old centers, widths and lengths after another cut and after reopening. A mixed split kept layouts 11 and 16 beside a new layout 17 cut.

Typecheck passed. Lint passed with 10 warnings in unchanged files. All 103 focused tests passed. Across 148 mesh and split test files, 2,163 tests passed, two timed out and three optional memory tests were skipped. All three passed when enabled. Both pin support tests exceeded 400 seconds. A temporary diagnostic run with a longer limit passed both sets of assertions in 427.5 and 306.5 seconds. With the original limit, the tilted case passed on retry in 314.8 seconds. The standing brace still timed out alone at 557.5 seconds. The test limits are unchanged.

Self-review only. Independent review is pending. No slicing or physical print was tested.
