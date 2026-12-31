## Changelog

### 2026-12-31 The first page of 3D Imagine is free, and words instead of signs

- 3D Imagine: nothing lies over the start card any more. "Ask AI" stands above it, and the cube with the view buttons comes with the first thing on the plate. Six designs stand in one row, and a long name takes two lines at most, so the card fits without scrolling.
- My designs: Copy, Rename and Delete are words under each design and no longer small signs on its picture. A design gets another name right there, also when it is open in a tab. "Print several together" and "Open together" are now "Put several together" and "Put together".
- Inventory: with no filaments yet, the five ways to add them are five cards instead of a menu behind one button.
- Inventory: Undo is always for the last thing, now also for rolls, grams and every other field of a filament. The list stays where it is when that line appears.
- Inventory, By hand: the catalog fits the window, and the page itself no longer scrolls. The colors have more room, so on a screen of 1440 x 900 no color lies below the edge.
- The clip beside a tool counts as seen only after it was really visible for 0.4 seconds, and there is still room for it at that moment. When it has to make room while it still plays, because the panel beside it grows (in Paint the filaments come once the colors of the model are known), it was not seen after all and comes once more.

## Test results

### 2026-12-31 The first page of 3D Imagine is free, and words instead of signs

- New tests: `editor-tab.spec.ts` (nothing over the start card with six designs in three windows), `designs.spec.ts` (a new name for a design in no tab, on screen and in another tab, and after a reload), `inventory.spec.ts` (five cards, Undo of the last thing, the list does not move, the catalog fits).
- Where the way in changed, tests use `toAdd` of `inventoryUse.ts`: a card while there are no filaments, else the menu.
