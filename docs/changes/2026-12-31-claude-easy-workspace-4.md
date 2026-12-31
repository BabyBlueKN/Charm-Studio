## Changelog

### 2026-12-31 3D Imagine: one thing open at a time

- In Edit the right side has one section open at a time: Dimensions, Position, Rotation, Measured, the colors or the filament. A folded one shows its values on its line. Move, Rotate and Resize open their own numbers.
- In Print each check that needs a look is one line, such as "6 parts may fall over", with Show for what there is to do about it. One is open at a time, "All 8" lists the good ones too, and the button that saves stays in sight, also when Print asks before it saves.
- A very long name of a part is read whole at the head of its settings in Edit, on up to several lines. The word "Part" no longer follows it.
- Edit draws a 3D model in its own colors, as the other steps do, until a filament is chosen for it by hand or with "Paint with these filaments". Before, it drew the nearest filament at once. The filament it prints with is the same as before.
- After a cut the message says how many parts there are once, and no longer the same number twice. What is left of an unfinished cut says "9 of 10 cuts are made". A message about one step goes when another step is chosen; a warning, an error and what has a button stay.
- In the list of parts the dot in the color of "Color by part" is there only while the model is shown that way. Beside it stood the real color of the part, and the two did not match.
- In Print the name of the printer at the top leads to where it is chosen.
- Numbers in Edit have two decimals. The position keeps all of its own. "Min Z" is "Lowest point", and a volume that is not known is left out.
- "Save" is still gray for a 3D model, and says why when it is pressed: the model is kept on this computer by itself.
- The "?" of "Position for me" stands on its line.

## Test results

### 2026-12-31 3D Imagine: one thing open at a time

- New browser test `easy-edit.spec.ts`: one section is open at a time and a tool opens its own; a name of 72 letters is whole, in light and dark at 1440 and 1280 px, with the checks for screen readers and reach; a model of two colors that no filament has is drawn in them until a filament is chosen; the name of the printer leads to its choice. `one-check.spec.ts` and the other Print tests open a check by its line.
- New unit tests: a filament that is only the nearest one is marked so, stays that through saving, opening and a new split, and is a choice once it is chosen by hand.

