## Changelog

### 2026-12-29 - Print chooses layer heights by itself, and sets back edges that must fit

- **How each part prints, Layer height: Automatic.** Thin layers only where a slope is gentle and shows, up to 0.2 mm on steep walls and in faces that are hidden in a joint, for each part by its shape. Even stays the usual choice until this was printed.
- **Edges that fit: Set back.** The first layer comes out a little wide, so a part whose hidden edge lies on the plate can jam in its joint. The file then takes 0.3 mm away from that edge in the first layer, less and less up to 0.6 mm. Edges that show stay as drawn, and so do edges that the Splitter has set back already. Where a tip narrower than a printed line would lose its foot, such as the end of a lash, the edge stays as drawn at that place, and the page names the part. The line of the edge is smooth, without steps.

## Test results

### 2026-12-29 - Print chooses layer heights by itself, and sets back edges that must fit

- `firstLayer.test.ts`: which edges count, how much is taken away at each height, sides that show, tips of 0.2 to 0.8 mm that keep their foot (nothing in the layer above begins further than half a line beside it), a closed shape, one part or all, and the order of the shapes in the object of a color. `shapeLayers.test.ts`: thin on the gentle top, thick on the wall and where nothing shows. Not seen on a print.
- Six real parts of figures sliced with the command line of Bambu Studio (A1, 0.4 mm nozzle, PLA Basic), layer heights and first layer read from the G-code. "Steps": share of the skin that shows with steps over 0.08 mm.

| Part | 0.12 mm: time, weight, steps | Automatic | 0.08 mm |
|---|---|---|---|
| Hair | 81 min, 12.6 g, 36 % | 114 min, 12.8 g, 0.4 % | 114 min, 12.6 g, 0.2 % |
| Face | 27 min, 2.5 g, 35 % | 35 min, 2.5 g, 0.8 % | 36 min, 2.5 g, 0 % |
| Dress | 94 min, 22.5 g, 3.3 % | 95 min, 22.9 g, 0.4 % | 135 min, 22.4 g, 0.3 % |
| Eye | 9 min, 0.2 g, 74 % | 10 min, 0.2 g, 0.4 % | 11 min, 0.2 g, 0 % |
| Sleeve | 17 min, 0.8 g, 32 % | 21 min, 0.8 g, 0.2 % | 22 min, 0.8 g, 0 % |
| Flower | 13 min, 0.3 g, 28 % | 16 min, 0.3 g, 3 % | 16 min, 0.3 g, 2.2 % |

- What it gains: on the dress the look of 0.08 mm in the time of 0.12 mm. On round parts all over it is as slow as 0.08 mm, since a gentle slope shows at almost every height.
- Edges that fit, face and eye: the outside line of the first layer ends 0.32 to 0.42 mm inside the edge, against 0 to 0.04 mm as drawn. These slices are from before the edge became smooth: its steps made it up to 0.1 mm more than the 0.3 mm asked for. The first layer of the face covers 213 instead of 223 mm², of the eye 29 instead of 39 mm²; both kept their brim. How far plastic is really pressed out was not measured.
- Tips of lashes, one real eye sliced three ways at 0.12 mm. How far the plastic of the second layer reaches past the first: 0.29 mm as drawn, 0.27 mm set back, 0.35 mm by the rule before, which had left out most of three lashes. Now all three stand whole on the plate. The third layer reaches 0.29 mm past the second (0.10 as drawn, 0.50 before); from the sixth layer on it is as drawn. The first layer covers 42.8 mm², 49.4 as drawn. All twelve real eyes were sliced: the second layer reaches 0.24 to 0.31 mm past the first, 0.26 to 0.34 as drawn, 0.31 to 0.39 by the rule before.
