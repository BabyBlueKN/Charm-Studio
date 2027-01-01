## Changelog

### Cutting a part twice

- Shared peg holes and magnet pockets move with the model when you resize a split. Their dimensions stay the same. A warning tells you if connectors no longer fit.
- A loop can snap to an edge around the back of a part. If the move would hide a visible dot or stretch of line, the loop follows your dots.
- A failed peg preview no longer stops a cut. The app tells you when it cannot keep the old positions.
- On an automatic joint, the app keeps the holes that fit and looks for room on an empty face. It names a piece left without a connector. A connector you removed stays off.

## Test results

### Shared holes and a loop around a neck

- A 90 × 60 × 40 mm block was cut at midheight and again at x = 5 mm. At heights of 60, 36 and 28 mm, all three saved peg positions moved to 30, 18 and 14 mm in layouts 16 and 11. All three holes fit at 60 and 36 mm. At 28 mm the wall check left zero in layout 16 and one in layout 11. Both cases gave a warning.
- Eight dots at 21.2 mm closed on the 20 mm edge without a warning when the back was hidden. A hidden part also allowed closure.
- A failed peg preview left three parts. An automatic joint kept the original peg and added a connector on the other piece. A locked joint produced a warning and a removed connector stayed off.
- A deliberate jump behind a part still lets the app catch a newly hidden segment elsewhere on the loop.
- Self-check on December 31. Vitest reported 66 passes in 3 files (193.23 s) and 194 passes in 23 related files (1,273 s). The extra full split run was stopped before completion. Typecheck passed. Lint passed with 10 existing warnings in unrelated files. Independent review is pending.
