## Changelog

### 2026-12-29 - Print chooses layer heights by itself, and sets back edges that must fit

- **How each part prints, Layer height: Automatic.** Thin layers only where a slope is gentle and shows, up to 0.2 mm on steep walls and in faces that are hidden in a joint, for each part by its shape. Even stays the usual choice until this was printed.
- **Edges that fit: Set back.** The first layer comes out a little wide, so a part whose hidden edge lies on the plate can jam in its joint. The file then takes 0.3 mm away from that edge in the first layer, less and less up to 0.6 mm. Edges that show stay as drawn, and so do edges that the Splitter has set back already. Where too little of the part would stand on the plate, nothing is taken away and the page names the part.

## Test results

### 2026-12-29 - Print chooses layer heights by itself, and sets back edges that must fit

- `firstLayer.test.ts`: which edges count, how much is taken away at each height, sides that show, a foot that is too small, one part or all, and the order of the shapes in the object of a color. `shapeLayers.test.ts`: thin on the gentle top, thick on the wall and where nothing shows. Not seen on a print.
