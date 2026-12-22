## Changelog

### 2026-12-22 - Make lighter: fewer triangles before a cut (CX-45d)

- **New "Make lighter" in the 3D Splitter, beside Enhance.** It joins triangles that lie flat together, for the whole model before any cut. It says how many triangles there were and are, and the farthest the surface moved, as measured. One step to undo. Once the model is cut or has a flat base it is greyed out with the reason; it is made once per model, as the surface would move further each time.
- **The shape stays.** The surface and the edges of colours may move 0.02 mm at most (`splitterDefaults.lighten.moveMm`). This is measured at points on both surfaces, not taken from the library. When the first try moves too far or is not sound, half and then a quarter of the tolerance is tried. That 0.02 mm does not show in a print is an estimate: NOT TESTED in print.
- **The colours stay.** Only triangles of one colour are joined. A triangle with several colours painted on it stays as it is, and a speck stays a speck. Light and shade within one colour can become a little flatter.
- **It refuses, and changes nothing,** unless the result is a closed, sound model with no new fault, as many shells, and every colour at its area; and when the colours cannot be read, or under 5 % of the triangles would go.
- **Saved splits.** A new step, `lighten`, which older builds refuse as a whole. It keeps a print of the result: made again it must give exactly that, or it is refused and the steps after it wait. The `lighter` field of the trial taken out in CX-35b stays refused.
- `asOriginal()` is not used here, on purpose: it wipes the numbers that keep colours apart. With one number for each colour `simplify` takes away as much (249,000 to 18,736 triangles, against 18,604).
- Limits: colours in a picture are looked for at up to 45 places on a triangle, so a finer detail on a large triangle can be missed. Movement is measured at points and middles, not everywhere. A new version of the cutting library may give another result; a saved step then says so.

## Test results

### 2026-12-22 - CX-45d, Windows, Chrome

RESULTS
