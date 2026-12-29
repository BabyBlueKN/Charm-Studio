## Changelog

### Every tab fits a phone (2026-12-29)

- On a phone the tabs are at the bottom with a sign each, and "Phone layout" is beside them. It lay over the button that saves.
- 3D Imagine: the model has the whole width, the tiles are in one row above it and the tools below it. The settings of a part are under the view and no longer over the part. An open tool leaves half of the window to the model.
- The list of parts shows what can be done with a part under the one that is chosen.
- Print is one page from top to bottom with the plate over the whole width. The button that saves is always in sight.
- The start pages, Settings and Help fit. Help says what fingers do, not the mouse and the keys.
- Buttons, fields and switches take a finger: 44 px. Only the sides of the turning cube are smaller; the button below it looks from the front.
- On its side a phone shows the model and its tools beside each other.
- The menu of the phone page opens 3D Imagine.
- Left out on a phone: the six small views, two pictures side by side, "Flat" and "Fit" at the cube, and the line at the bottom unless something is wrong.
- The layout on a computer is as before: every rule in `apps/web/src/phone/small.css` is for a phone only.

## Test results

### Every tab fits a phone (2026-12-29)

- `apps/web/e2e/phone-tabs.spec.ts`, Chrome playing a phone with touch: every tab, Settings, Help, the page that makes a model from pictures and a shape with its settings at 375 x 812 (light) and 430 x 932 (dark); a 3D file, all tiles, an arm cut off by tapping it and the file for Bambu Studio at 375 x 812; 3D Imagine at 812 x 375; and a computer window that has none of it. Nothing covered, cut off or scrolling sideways, nothing under 44 px. 5 of 5 passed on this branch.
- Pictures before and after: `docs/design/phone/before-after.jpg`.
- No real phone was used. How Safari's own bars and a real finger behave is not tested.
