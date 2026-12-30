## Changelog

### Every tab fits a phone (2026-12-29)

- On a phone the tabs are at the bottom with a sign each, and the way back to the phone page is beside them. It lay over the button that saves. It is named by what it opens, "Cookie in 3 steps", and no longer "Phone layout". The Printers have their tab there too, so More in the top bar no longer has the tabs and the way back on a phone; it keeps Help, the theme and the settings.
- 3D Imagine: the model has the whole width, the tiles are in one row above it and the tools below it. The settings of a part are under the view and no longer over the part. An open tool leaves half of the window to the model.
- The list of parts shows what can be done with a part under the one that is chosen.
- Print is one page from top to bottom with the plate over the whole width. The button that saves is always in sight. It opens from its tile or from the steps of a cookie, which stay above it.
- With one tab for everything, the steps of a cookie are one row above the model, and the start page is under them. On the narrowest phones the row of tiles slides, so that Measure is in it too.
- The tools for a model are in the tile Split alone, not also over the figure. An open tool covers what is at the bottom.
- A message has the whole width and is no longer nine lines high. A newer one takes the place of one that was only told.
- The start pages, Settings and Help fit. Help says what fingers do, not the mouse and the keys.
- Buttons, fields and switches take a finger: 44 px. Only the sides of the turning cube are smaller; the button below it looks from the front.
- On its side a phone shows the model and its tools beside each other. The views, Create, and Plates and Parts are at the end of the top bar there.
- After a cut the model keeps at least 204 px of height (40 % of a low window), however long the list of parts is; the list and the tools below it scroll.
- A cookie that comes from the phone page is in the middle of the view at once. "Show everything" and the views from a side step back in a view that is narrower than it is high, so that a wide set is not cut off at the sides. Where everything was in view before, nothing changes.
- The start pages say "It stays on this phone", and with the shared folder on, that designs are also kept on the computer.
- The AI button is at the top left of the view, away from "Objects" and "Parts". In a low window, as the bars of a browser leave it, Home is beside the cube and the view gets more of the height.
- The Cookie Cutter with a chosen part: its settings are under the view, on its side beside it; before, they pushed the whole page to the left. What can be done with the picture of a stamp stands between the AI button and Home.
- Left out on a phone: the six small views, two pictures side by side, "Flat" and "Fit" at the cube, and the line at the bottom unless something is wrong.
- The layout on a computer is as before: every rule in `apps/web/src/phone/small.css` is for a phone only.

## Test results

### Every tab fits a phone (2026-12-29)

- `apps/web/e2e/phone-tabs.spec.ts`, Chrome playing a phone with touch: every tab, Settings, Help, the page that makes a model from pictures and a shape with its settings at 375 x 812 (light) and 430 x 932 (dark); a 3D file, all tiles, an arm cut off by tapping it and the file for Bambu Studio at 375 x 812; 3D Imagine at 812 x 375; the same pages also at 375 x 667, 360 x 640 and 320 x 568; a cookie of the phone page in the middle of the view in the tabs, twice, and with its stamp chosen at all five sizes and on its side; and a computer window that has none of it. Nothing covered, cut off or scrolling sideways, nothing under 44 px. 6 of 6 passed on this branch, also with letters set wider, as they are on other devices.
- Joined with run 21 (2026-12-30): the same pages with a pretend printer, so that all four tabs are at the bottom, now also at 390 x 844 with one tab for everything, and Print on its side: 10 of 10. `narrow-bar.spec.ts` 3 of 3 with the tabs at the bottom. The tests with a finger (`fingers-3d`, `phone-3d`, `clips`) open the tile Split first and scroll Print as one page. `phone-3d` also looks at the model after a cut into five parts at 390 x 664, 360 x 640 and 320 x 568 (before: 128, 116 and 80 px high).
- With wide letters, as on GitHub, two places were too narrow: Measure in the column of tiles on its side, and the bar of an open cutting tool at 320 px, where Redo was outside. Both are mended, and both tests now look with usual and with wide letters on every computer.
- Pictures before and after: `docs/design/phone/before-after.jpg`.
- No real phone was used. How Safari's own bars and a real finger behave is not tested.
