## Changelog

### 2026-12-27: Hidden faces cost no colour changes of their own

- **Parts of several colours:** a face that nobody sees once the figure is together now takes a colour that shows at its own height, in place of the main colour of the part. So a layer needs no colour only for what is hidden.
- What shows stays as it is, in colour and shape. Parts of one colour stay as they were. No darker colour is brought closer under a lighter skin than leaves it 1.2 mm of its own.
- The Print tab shows it, counts it and saves it the same way. Not yet proven by a print.

## Test results

### 2026-12-27: Hidden faces cost no colour changes of their own

- **Sliced before and after** with Bambu Studio 02.09.02.65, cut parts of two real figures. Arms alone on an A1: 38 to 21 changes, 10.4 to 7.1 g, 79 to 55 min. Arms and eyes on one plate: A1 83 to 74 changes, 32.9 to 30.4 g; X2D 84 to 74, 16.8 to 14.3 g; one after another on an A1 75 to 58, 22.7 to 20.1 g.
- **Little or nothing** on the others: a small panel in three colours 14.9 to 14.4 g with the same 48 changes, a dress with that panel 63.3 to 63.2 g. None got worse.
- **The skin keeps its own colour:** the slicer shares the plastic between two painted faces halfway. In the G-code of plates 2.4, 3 and 4 mm thick, white in front and black behind, 1.20, 1.50 and 2.00 mm stayed white. So a hidden darker colour stays 2.4 mm away.
- `packages/bambu3mf/test/hiddenColour.test.ts`: nine cases, one of them on the saved file.
- **Not tested:** a print, and which colours shine through how far.
