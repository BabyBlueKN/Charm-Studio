# Weighted decision matrix

Deliverable 5. Made by `scripts/score.py`; numbers in [data/matrix.json](data/matrix.json). Scores run from 1 (poor) to 5 (very good). **They are one engineer's judgement from the tables in [02](02-ALTERNATIVES.md), not measurements.** Weights are the brief's. Totals are out of 100.

**First a gate, then the scores.** An idea that does not leave the cutter's opening free when the lock is open is out, whatever it scores.

| Idea | Opening free | Reliab. 20 | Print. 15 | Toler. 15 | Not in way 15 | Easy 10 | Compact 8 | Univ. 7 | Service 5 | Clean 3 | Cost 2 | **Total** | Came first % | In top 3 % |
|---|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| 16 No lock | yes | 2 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | **88.0** | — | — |
| 13 Magnets | yes | 4 | 3 | 4 | 4 | 5 | 3 | 4 | 2 | 4 | 2 | **74.6** | 39 | 78 |
| 7 Captive slide | yes | 3 | 4 | 4 | 4 | 4 | 3 | 4 | 4 | 3 | 4 | **73.8** | 36 | 77 |
| 2 One-piece click, spring in the lip | **no** | 3 | 5 | 4 | 1 | 4 | 5 | 5 | 2 | 4 | 5 | **71.4** | — | — |
| 14 Rubber band or silicone ring | yes | 2 | 5 | 5 | 3 | 2 | 3 | 4 | 5 | 3 | 5 | **70.2** | 7 | 38 |
| 1 Rotating lever, new jaw and pivot | yes | 4 | 4 | 3 | 3 | 4 | 2 | 2 | 5 | 3 | 3 | **68.0** | 7 | 33 |
| 6 External spring clip | yes | 3 | 4 | 4 | 3 | 3 | 2 | 3 | 5 | 4 | 4 | **67.4** | 5 | 29 |
| 3 Sliding retention clip, loose | yes | 3 | 4 | 3 | 3 | 3 | 3 | 3 | 5 | 4 | 4 | **66.0** | 3 | 21 |
| 4 Quarter-turn cam | yes | 3 | 3 | 3 | 4 | 3 | 3 | 3 | 4 | 2 | 3 | **63.4** | 1 | 11 |
| 9 Click as a replaceable insert | **no** | 3 | 4 | 3 | 1 | 4 | 4 | 4 | 4 | 3 | 4 | **63.4** | — | — |
| 12 Bridge clip over the back | yes | 3 | 4 | 4 | 3 | 2 | 1 | 2 | 5 | 4 | 3 | **62.0** | 1 | 7 |
| 10 Bayonet | **no** | 3 | 4 | 3 | 3 | 2 | 4 | 1 | 3 | 4 | 5 | **61.2** | — | — |
| 15 Pin through the handle's hole | yes | 3 | 4 | 4 | 3 | 2 | 1 | 1 | 5 | 4 | 4 | **61.0** | 1 | 5 |
| 8 Hook and detent on the stamp | **no** | 2 | 3 | 3 | 3 | 4 | 3 | 3 | 2 | 4 | 4 | **58.0** | — | — |
| 11 Friction fit | **no** | 1 | 5 | 1 | 2 | 4 | 5 | 4 | 1 | 5 | 5 | **55.6** | — | — |
| 5 Over-centre latch | yes | 2 | 2 | 2 | 2 | 3 | 1 | 2 | 3 | 2 | 2 | **41.4** | 0 | 0 |
| 0 DuoLock as it is now (R23.5) | yes | 2 | 1 | 1 | 3 | 3 | 2 | 2 | 3 | 2 | 1 | **39.6** | 0 | 0 |

The last two columns come from 20,000 draws among the ideas that pass the gate: every weight multiplied by 0.5 to 1.5, and half of the scores moved one point up or down.

## Reading it

- **The table does not put the lever first, and that should be said openly.** It gets 68.0, behind magnets (74.6), the bolt (73.8) and a rubber band (70.2). It loses points for size and for small shapes, not for holding or printing. The present lock has 39.6.
- **The lever is recommended all the same, because the owner chose it,** and for reasons the weights do not count:
  - It holds by shape in both directions. The bolt's sloping nose lets a firm push open it (about 4 N for one bolt, 12 N for three **[E]**).
  - Places, ears, parking hole and the program's code for them exist. Two shapes change; nothing is invented anew.
  - You can see from across the table whether it is open or shut.
- **Magnets** need buying and gluing, and one that comes loose near small children can do real harm. Not recommended.
- **The bolt is the second choice,** if levers turn out to be unpleasant in the hand or small shapes matter more.
- **"No lock" scores highest** because seven of the ten criteria measure what a lock costs. It stays the default.

## Why the main scores are what they are

| Idea | Reason |
|---|---|
| Lever: reliability 4 | Held by shape, thick post, jaw rests relaxed. Not 5: glue and an untested click |
| Lever: tolerance 3 | 0.20 of room at the pivot, but the click's strength still depends on a 0.25 overlap |
| Lever: universality 2 | 73 of 84 outlines, as now **[C]** |
| Lever: service 5 | Lifts out without a tool; a spare weighs 0.6 g |
| Bolt: reliability 3 | Was 4. The 45° flanks wedge it open under a firm push; an earlier claim of 70 N was about breaking, not about holding |
| Bolt: universality 4 | 82 of 84 outlines with two bolt lengths **[C]** |
| Click and insert: not in the way 1 | Their bumps always stand in the stamp's path. Was 4, wrongly |
| Friction fit: reliability 1 | Three squeeze joints for the handle have already worn loose ([owner's test](../v7/DURABILITY.md)) |

Changing the weights (all equal; reliability double; service triple; printing and tolerance half) moves the lever between third and sixth. It never overtakes the bolt or the magnets.
