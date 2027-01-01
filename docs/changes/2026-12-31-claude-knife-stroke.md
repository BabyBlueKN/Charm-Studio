## Changelog

### 2026-12-31: One stroke across an arm gives the whole line round it

- "Draw around it" can begin with **One stroke across it**: press beside the arm, the leg or the neck, draw across and let go. The closed line goes all the way round, also at the back, and the check of the cut opens at once. Dots and clicks stay as they are, and dots are still what the tool starts with.
- With Snap to edges on, the cut moves, turns and tilts to the groove or color edge beside the stroke (`splitterDefaults.knife`), and the line is then led along it as any other. With none there, it stays as straight as it was drawn.
- It says what to do when the stroke was too short, missed the model, or did not go all the way across; nothing is changed then. Where it crossed more than one place, such as both legs, the one crossed most is taken, and that is said.
- While a dot is pulled, the cut face goes along with the line. The connector and the exact cut come back when the dot rests.
- One step to undo, and then the next stroke can be drawn.
- Not print-tested.

## Test results

### 2026-12-31: One stroke across an arm gives the whole line round it

- New tests on made-up limbs: the line goes all round; five grooves, straight and leaning up to 15 degrees, are found within 6 degrees; without Snap to edges it stays as drawn; two legs; strokes that are too short, beside the model, or end on the part; the tool from the stroke to the cut and back by Undo; in the browser in both themes, with the face going along while a dot is pulled.
- Nothing was printed for this.
