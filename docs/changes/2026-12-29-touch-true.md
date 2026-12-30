## Changelog

### Phone and touch: nothing lost in the background, and fingers that do what they look like (2026-12-29)

- **A change is kept when you go to another app right after it.** A phone can throw a page in the background away without a word, and the last second of work went with it. What still waited to be stored is now stored the moment the page is hidden, on the phone and on the computer. A split that is kept by a store of its own can join in (`flushes` in `state/outstanding.ts`).
- **Two fingers move and zoom the picture** in the picture view, whatever tool is on. What the first finger began is given up: no line is cut, no point is added, no piece is moved, and what was chosen stays chosen.
- **One finger turns the 3D view and no longer clears what is chosen.** It used to draw a selection rectangle at the same time. The rectangle also goes away when the phone or the computer breaks a drag off; before it stayed and swallowed the next tap.
- **A second finger does not move the words** on the phone while the first one holds them.
- **Back gives up a new cookie that is still being made.** It used to come up later on its own, and after a picture that could not be used "Go on with" was missing.
- **Show all stays in the narrow picture view**, as a sign.
- **The tab in front has a button for its menu** on a touch screen, so "Close the others" and the rest can be reached without a right click. It takes the place of the pencil; changing the name is the first entry. Menus also stay inside the page there, where they were cut off at the right.

## Test results

### Phone and touch (2026-12-29)

`e2e/fingers.spec.ts` sends real touches through the browser: several fingers, a finger lifted while the other stays, a touch the system takes away, and a page that is hidden and then gone without having been told. Seven of the eight faults were seen in it before the repair. Pages are 390 px wide, and 1180 px (a tablet) for the picture and the 3D view. The thrown away page is acted out (the page is told that it is hidden, what a closing page is told is kept from it, then it is loaded again); no real phone was used. The test of whole windows (`neverLost.test.ts`) hides pages and throws them away in any order with its other steps: nothing was lost in its 60 orders, with a full database too. `ui/twoFingers.test.ts` checks that the picture stays under the fingers, also at the largest and the smallest zoom.

Closing a window tells the page twice, first that it closes and then that it is hidden. After a change in the last second the next window then took it for a crash. Now it opens the design as before; both orders, also with a database that is cut off, are tests in `packages/persistence/test/storage.test.ts` (three of them fail without the repair).

Words that are still being typed, or drawn, when a phone puts the page away are taken first: they are there when it is opened again (`e2e/fingers.spec.ts`, red without it).
