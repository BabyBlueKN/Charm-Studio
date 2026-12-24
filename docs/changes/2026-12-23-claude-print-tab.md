## Changelog

### 2026-12-23 - Print: one place to make ready what you print (W-65, slice 1)

- **A fourth tab, Print.** It shows what is in the tab you come from, as it is now: a cookie set, a design of the 3D Editor or a split model. The plates are on the left, the chosen plate with its parts in 3D in the middle, the choices on the right, and one button saves the file for Bambu Studio. When there is nothing to print yet, it says so and takes you back.
- **How should it print:** the qualities that exist today, as cards. Split models have only one so far, so it is named and not asked.
- **Colours:** one row for each colour, with its filament. Choose another from your own filaments or from all brands. When one is not at home, the nearest you have is named, and one click takes it. This is new for split models, where the nearest was always taken.
- **Order and support:** all together, one after another with the purge piece, or one on each plate; support of our own where we have it, from Bambu Studio, or none. Printer, nozzle and plate are under More.
- **A choice is kept in one place.** What you choose here is chosen in the older windows too, and the other way round. Those windows have a link to the page, and saving from them works as before.
- The parts lie on the plate as the file has them. The purge pieces are named and not drawn yet. A split model without colours can only be saved as shapes in 3D Splitter, as before. The page is not on the phone yet.
- **Four tabs fit in a narrow window:** in the narrowest ones their names stand on two lines, so Settings stays in reach.
- **Draw a shape: a size you type always takes the place of the old one.** On a busy computer it could land behind it, so that 45 typed over 20 made 2045.
- **3D Splitter: your last change is kept at once,** also when many came just before it. The line at the bottom says "Saving…" until it is there.

## Test results

### 2026-12-23 - Print tab (W-65, slice 1)

- The file saved from the tab is the same, byte for byte, as the one the older window gives with the same choices: a cookie set, a design of the 3D Editor, and a split figure together, one after another and without support. Only the hour that the archive notes for its entries is left out of the comparison (`e2e/print-tab.spec.ts`, Chrome).
- The place of each part on its plate comes from the code that writes the file; a test compares the two.
- Looked at with 1440 x 900 and 1024 x 768, both themes, Verdana, and letters of 200 %: nothing cut off, covered or out of reach. The choices work with the keyboard. The phone page has no Print tab.
- Not sliced and not printed: nothing here is a tested print.
- Found by the checks on GitHub. The size: 32 of 320 quick key presses put the typing place behind the number before, none of 315 after; `draw-keys.spec.ts` holds it. The bar: at 768, 900 and 1024 wide, in two fonts and with letters of 100, 125 and 200 %, nothing falls off.
- Keeping a split: names given while an earlier change was still being written, with its picture, waited behind it, and a page closed then lost them (a part came back as "Part 4"). The newest change is now written next. Held by `kept.test.ts` with a slowed store; the browser tests wait for "Kept on this computer" in place of half a second.
