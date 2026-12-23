## Changelog

### 2026-12-23 - The phone page in three steps, with the choices of the computer (W-27)

- **Three steps:** Cookie, Make it yours, Save. A bar on top has back, the name of the design (tap to change it), undo, redo and a menu: new cookie, my designs, dark theme, Home Screen, computer layout. The main button stays at the bottom, above the bar of the phone itself.
- **Make it yours:** the 3D parts stay large at the top while the choices change below, in tabs: Size; Style (looks, raised or engraved, height, flip, and the thickness of the stamp and height of the cutter under More); Parts (cutter, stamp or both, hole for the handle, which handle and its size, a handle too, lock to the cutter); Words; Picture (before and after, thicker lines, smoothing, take an area out or fill it in with a finger). All of it has its standard value, so it can be skipped.
- **3D view:** it fits the parts to the space, without the plate, and shows all, or only the cookie, the stamp, the cutter or the handle.
- Notes and warnings are one line that opens. "Not checked in Bambu Studio yet" stays above the button that saves.
- Settings, ranges, standard values and document commands are those of the computer. A design opens there as it is.
- A cookie that was only looked at is replaced by the next one. One that was changed or saved stays in My designs. With the shared folder on, nothing is replaced, because the computer has it too.
- **Home Screen:** Charm Studio can be put on the Home Screen of a phone and opens without the bars of the browser. The menu says how. There is no offline mode. On an iPhone it keeps designs of its own, apart from those in Safari.
- The 3D Editor and the Splitter stay on larger screens.

## Test results

### 2026-12-23 - Phone page in three steps, emulated phones, Windows, Chrome and WebKit

- **No real phone was used.** Touch, speed, memory, the share menu and the Home Screen on an iPhone or an Android phone are NOT TESTED.
- `phone.spec.ts` (22): every step at 320 x 568, 390 x 844, 430 x 932 and on its side, light and dark; finger targets of at least 44 px; no scrolling sideways; letters at 200 % and in Verdana; the keyboard; axe.
- The goat picture, changed on the phone and made on the computer with the same choices, gives the same settings and the same sizes.
- `tools/host.test.ts`: the host server sends the manifest with the right type, it is valid, and its icons load in the sizes it states.
- WebKit: the whole spec once, 19 passed, 1 skipped by the spec itself, 2 failed. Both were faults of the page (a quick drag lost its last part; the menu button did not get the focus back). Both tests passed after they were corrected; the whole spec was not run in WebKit again.
- Chrome: `phone.spec.ts` and the specs of the Cookie Cutter, 124 tests: 123 passed. `first-set.spec.ts` still looked for a button of the old phone page; brought up to date, it passed.
- `shared-folder.spec.ts` (2, one new), brought up to date for the new page, on the built app and the host server: a cookie that was only looked at on the phone stays in the folder when another shape is picked.
- Typecheck, lint (no errors), and the unit tests of `apps/web` and `packages/render` with the host test: 854 passed, 4 skipped.
