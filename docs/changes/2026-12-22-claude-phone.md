## Changelog

### 2026-12-22 Phone: pictures, My designs, files and sending to the computer (W-27)

- **Four ways to a cookie:** pick a shape, use a picture, write a name, or go on with something from My designs and My shapes. A design or shapes file opens from the phone's Files.
- **A picture from the phone:** from the photo library or the camera. Large photos are made smaller first. A picture the phone cannot read (HEIC from Files, a PDF) is refused in plain words. Turning a photo into a drawing with ChatGPT stays on the computer, and the page says so.
- **One step at a time**, with its main button in view on every iPhone size, upright and on its side. A tap made while the cookie is still being drawn counts. While the keyboard is up, the page stays in one column.
- **Trying sizes changes the same design.** Before, each try made another one. After a reload the page goes on where it was.
- **Saving:** the finished file goes to the computer through the phone's own share menu, or stays in Downloads. The page says what to do next on the computer. The menu needs the https address.
- **3D view:** fills a narrow screen with the parts and the cookie, draws one sharp frame at rest and stops, and comes back after the phone took its graphics memory away. The last two also help on the computer.
- In dark colours the ready-made shapes are drawn light; they were black on black.
- The computer layout on a small screen has a "Phone layout" button to come back. A phone on its side gets the phone page.
- Reopening the last design is said in plain words, on the computer too.
- Designs still live in each browser. Three ways to have the same ones on both are written up for the owner in [PHONE_AND_COMPUTER.md](docs/design/PHONE_AND_COMPUTER.md); nothing of it is built.

## Test results

### 2026-12-22 W-27 phone version, second slice (branch `claude/phone`)

Windows, port 5198, one browser worker. Emulated phones only. Self-review only.

- Chrome: `phone`, `simple-start`, `designs`, `my-shapes` and `a11y` specs: 41 passed, 0 failed. After that run a keyboard test and a check of the shape pictures in dark colours were added, with a style fix; those tests and both walks through the page (light and dark) pass.
- WebKit (Playwright's build of the iPhone's browser engine): 14 passed, 1 skipped (the 3D view test: it takes the graphics memory away in a way only Chrome allows). After the last style changes the light, dark, on-its-side and keyboard tests were run again there and pass.
- Unit tests of `apps/web/src`, `packages/io` and `packages/render`: 763 passed, 4 skipped.
- Tried without the fix, and failing then: sharp and quiet 3D at rest, redraw after lost graphics memory, the fit for narrow views, one column with the keyboard up, shapes in dark colours.
- Time from opening the page to the Bunny set in 3D, production build, fresh browser, 390x844, two runs each. Full speed: 5.7 and 5.3 s (before: 7.7 and 5.2 s). Page slowed four times and the whole browser on one processor core: 19.1 and 13.8 s (before: 27.1 and 19.9 s). The target of 10 s is met at full speed and missed in the slowed case; which one is closer to a real phone is not known. A first load is 0.9 MB in 14 files (before: 1.3 MB in 97). Memory of the page about 360 MB (before: 377 to 388 MB).
- NOT RUN: a real iPhone (touch, camera, share menu, Files, speed, memory), Taildrop, slicing and printing.
