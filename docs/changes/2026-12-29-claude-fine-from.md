## Changelog

### 2026-12-29 - Fine layers from a height up

- **Print, How each part prints, "Fine layers from a height up":** one part gets layers of 0.08 mm above a height (with a nozzle of 0.4 mm), such as a figure from its neck up. With thin layers a chin may lean out further before it needs support. It begins by itself a little below the lowest place in the upper part of the figure that this helps, and a slider moves it. The plate shows the layers in colors, and the page says what it takes before and after.
- It goes together with variable layers: at each height the thinner one counts. A figure that is alone on its plate may have it together with contact layers too.

## Test results

### 2026-12-29 - Fine layers from a height up

- `shapeLayers.test.ts`, `fineStart.test.ts`, `print-how.spec.ts`, `print-contact.spec.ts`: below the height nothing changes, above it nothing is thicker than 0.08 mm, where it begins, one object of several parts, and the saved file. NOT SLICED with Bambu Studio yet, NOT PRINTED. That a face may be 21° from flat with 0.08 mm and 44° with 0.2 mm is worked out from half the width of a line.
