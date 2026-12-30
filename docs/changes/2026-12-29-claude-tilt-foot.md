## Changelog

### 2026-12-29 - A tilt for whole figures

- **Print, Position for me:** a whole figure that is printed alone and stands upright may get an offer such as "Tilt back 25°", when much less of it then hangs, above all at its face. It is never done by itself, and "Stand it up again" takes it back.
- Tilted, a figure stands only on the edge of its dress. So a wide foot of our own always comes with it: in the figure's filament, under the face it stood on, with the usual gap, and reaching out behind as far as the weight above needs. A tilt that does not stand safely on that foot alone is not offered.
- No brim by itself on a tilted figure: it would stick to the edge of the dress, which is seen. A brim chosen by hand stays.

## Test results

### 2026-12-29 - A tilt for whole figures

- `tiltFoot.test.ts`: the foot is one closed body, touches nothing, stays within its reach, holds the figure by itself, and is left out where it cannot. `tilted.test.ts`: back for a chin, forward for hair that hangs behind, nothing where little is won or it would not stand. `layAll.test.ts`, `layWords.test.ts`, `ownSettings.test.ts`, `print-position.spec.ts`: the button, the words, the saved file and the way back.
- Tried on six whole figures of 90 to 116 mm (0.5 to 1.1 million triangles, in the search alone, 1 to 9 s each): nothing offered at 0.2 mm layers. At 0.12 mm five of six get an offer of 25 to 30°, with 33 to 55 % as much hanging at the face as upright; the sixth gets one together with fine layers from a height up. The foot then comes out 8 to 15 mm.
- NOT SLICED with Bambu Studio, NOT PRINTED. How well the foot comes off, and whether the edge of the dress stays clean, is not known.
