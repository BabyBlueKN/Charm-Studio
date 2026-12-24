## Changelog

### 2026-12-23 - Print: how should the parts lie? (W-65, slice 6)

- **One choice for all parts of a split figure,** three names in one row: Best looking, Simple or Strong. Below it one short line says what the chosen one costs: support, rough skin (marks and wide layer lines where people look), and the height of the tallest part. What the three do, with the costs of each, is behind the "?". All of it is an estimate.
- **Best looking** leans a rounded part so that wide layer lines leave the skin that people look at, and holds it with a support of our own that stands on the plate and touches hidden faces only. Where there are not enough of these it also holds the underside of the figure, and says so. Two eyes, arms or legs get the same, mirrored. A part leans only when that is clearly better: at least 1.5 cm² (about a thumbnail) and two fifths less of what spoils the look, after the price of the support and the height. A shell gets its brace or 45° support as before.
- **Simple** lays parts flat and firm. **Strong** lays a part so that its layers run along its thin places. When two come to the same, the page says so.
- **No choice lays a part so that it is likely to fall over.** Where nothing of ours holds it for a choice, it lies as for Simple.
- **One part by hand:** choose otherwise for one part under "Choose for one part". It is marked as chosen by hand, the choice for all leaves it alone, and one button gives it back.
- Each choice is one step to undo and is kept with the split. A split from before opens as it was and gives the same files until you choose.
- **One Undo for a change of support:** choosing "From Bambu Studio" or "None" took several steps back, and after one the small supports were missing in the file while the page said "Ours where needed".
- When a part would fall over however it is laid, the page says so.
- Cookie parts are not asked: the standard says how they lie.
- **All pages:** where only one card is open at a time, the other closes in the same moment. Before, both were open for an instant.

## Test results

### 2026-12-23 - How the parts lie (W-65, slice 6)

- Simple shapes made in the tests: a rod with a thin neck is laid down for Strong, a box stays, a figure on a foot stands on it, a dome is not stood on its edge without its brace, a peg on a part is found as a narrow place, and skin that was painted anew or repaired counts as skin (`goalWay.test.ts`).
- The app's own code with both workers: nothing changes before a choice, one step to undo, a part by hand, kept and opened again to the same files (`goals.test.ts`). In Chrome the saved file is compared byte for byte before a choice, after undo, and after opening again (`e2e/print-ways.spec.ts`), and both themes, the keyboard, 1024 x 640 and Verdana are checked.
- Parts made in the tests that lean: the support is one closed body with the part, stands on the plate, touches hidden faces only (looked at just outside every triangle that shows), has something under every tip that would start in the air, leaves no thin post standing by itself, prints without support itself but for its necks, and the part with it stands in every layer (`holdLeaning.test.ts`, `holding.test.ts`). A lean is taken only from the limits on, a flat plate and a part without hidden faces get none, and two eyes lie mirrored. From the choice to the files: `goals.test.ts`.
- Two real figures of 9 and 11 parts, worked out by the app, Simple (as before) and Best looking:

| | Wide lines where people look | Marks there | Support, about | Height | Held by |
|---|---|---|---|---|---|
| Figure 1, two eyes | 4.5 → 0 cm² | 0 | 0 → 0.1 g | 7 → 15 mm | hidden faces |
| Figure 1, belly | 2.5 → 0.3 cm² | 0 | 0 → 4.8 g | 44 → 109 mm | a brace on hidden faces |
| Figure 1, all | 25 → 18 cm² | 0.1 → 0.1 cm² | 14 → 19 g | 150 mm | |
| Figure 2, two eyes | 5.5 → 0 cm² | 0 | 0 → 1.5 g | 8 → 16 mm | a brace on hidden faces |
| Figure 2, mouth | 3.4 → 0 cm² | 0 | 0 → 0.4 g | 22 → 20 mm | hidden faces |
| Figure 2, body | 17.1 → 2.1 cm², and 8.6 cm² seen only from below | 0.7 → 0.2 cm² | 0.6 → 14 g | 52 → 93 mm | hidden faces |
| Figure 2, all | 45 → 21 cm² | 0.7 → 0.3 cm² | 8 → 23 g | 116 mm | |

- The other parts lie as for Simple: the body of figure 1 (17 cm², no way was found that holds it leaning and is clearly better), and heads, arms, legs, tails, claws and the shell with its brace, where leaning gains too little or marks more.
- Sliced alone in Bambu Studio (A1, 0.2 mm Standard, PLA Basic), Simple and Best looking: body 67 g, 2 h 07 min and 79 g, 3 h 09 min; eye 1.2 g, 12 min and 1.8 g, 17 min; mouth 4.6 g, 22 min and 5.0 g, 24 min; belly 24.6 g, 50 min and 28.8 g, 1 h 20 min. None of the leaning parts needs support of the slicer. Nothing larger than 0.2 mm² starts in the air in the G-code above the second layer; one eye has a corner that starts one layer above the plate.
- The slicer's support in grams was measured again with its round lines counted, which were left out before, so the estimate of the first version was four times too low. Eight parts: 14.7, 8.6, 1.0, 0.9, 0.7, 0.7, 0.2 and 0.1 g, and our estimate 14.1, 8.3, 1.1, 1.0, 0.6, 1.2, 0.2 and 0.2 g. The estimate was fitted to these, so they do not prove it for other parts.
- Time in Chrome, in the background, on a PC that other work kept 65 to 100 % busy: all three choices known 39 s (figure 1; 68 s when fully busy) and 29 to 44 s (figure 2) after the parts' usual ways up were known, which takes 28 to 47 s as before; 8 of the 9 parts of figure 1 after 8 s, the large body the rest. The exact support of the chosen way takes 4 to 10 s more. Aimed for were 30 s; the first version took 54 to 127 s.
- Before a choice is made the project file is the same as from the version before, on both real figures: every entry inside it byte for byte, only the times that the ZIP notes for them differ.
- Support on the Print page (`supportUndo.test.ts`, fails without the change): "Ours where needed", "From Bambu Studio" and "None" are one step each, and one Undo brings back all supports of our own, also in the saved file (`e2e/print-ways.spec.ts`).
- **Not printed.** Whether a part stands, looks better or is stronger is not tested.
