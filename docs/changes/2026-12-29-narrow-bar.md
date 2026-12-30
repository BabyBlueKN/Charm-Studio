## Changelog
### Changed: the computer layout fits a phone and a small tablet
- The top bar fits from 320 px on, upright and turned on its side. What has no room is under **More**: the project, Help, the theme, the settings, then the Inventory and the Printers, last the views. Export is always in the bar; in the Splitter it was hidden below 640 px.
- On a phone the way back to the phone layout is under More, no longer a button over the page.
- In the Splitter at 390 px the texts of the panel Split lay over each other, and the rows of "Get your model ready" ran out of it. The six small views, which lay over other buttons on a phone, stay away there: the cube turns to the same sides.

## Test results
### Narrow top bar, 2026-12-29
- Before: 34 faults in 9 screens at ten sizes from 320 to 820 px (Export hidden or outside, a page up to 517 px wide). Now none, also with one tab for everything (`e2e/narrow-bar.spec.ts`).
- At 390 and 844 px wide no control lies under another one or outside the window. At 320 x 568 "See through" still lies under the view cube. No real phone was used.
