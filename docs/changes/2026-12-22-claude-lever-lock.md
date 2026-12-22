## Changelog

### 22 December 2026 — Lock study: the owner's lever idea and the swing latch (LK-05, proposal)

- Four lever locks compared, among them the owner's two levers, which work on paper. Recommended for a print test: the swing latch, one lever on the stamp whose far end is the bolt, under one glued cover; the cutter needs only a slot in its wall.
- CAD, checks, three whole cutters and test plate 28 with its test sheet ([note 33](../research/universal-locking-mechanism/33-SWING_LATCH.md)). The standard, the program and its defaults are unchanged.

## Test results

### 22 December 2026 — Swing latch, calculated and sliced, not printed

- CAD, on the 45 mm test piece, circle 40, heart 50 and goat 75: solids valid; no overlap through the whole swing except the click; solid stops past both ends; nothing in the opening when open; the stamp is held both ways, and still held after it is turned by hand until it stops (`data/latch.json`, `data/latch-sets.json`).
- Two latches fit on 75 of 84 outlines, on all of them at 75 mm and above, and on plain rounds from 40 mm (`data/latch-placement.json`).
- Test plate 28, A1, PLA Tough+: sliced in Bambu Studio without warnings, 52 minutes and 18.6 g predicted. **Not printed: no fit, strength or feel is proven.**
- The program's tests were not run for this change: no program file changed.
