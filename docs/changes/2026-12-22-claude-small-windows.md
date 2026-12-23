## Changelog

### 2026-12-22 Small windows, keyboard and screen reader (W-12)

- **Everything can be reached in a small window.** On an upright tablet no shape could be picked, because the list had no height. With a piece of the picture chosen, the size box lay over Select, Cut and Eraser, and Copy, Hide and Delete lay under the properties. Edit, Replace and Sizes lay under the view cube. With large text, Help and Settings were outside the window. All of these can be pressed now.
- **How they make room:** the bars show pictures in place of words one step earlier. In the Cookie Cutter the list of parts folds behind its button up to 900 px. The sliders and buttons that float over the picture stay in the free part of the view; where there is none they go, as the properties have the same settings.
- **Words are not cut off:** shape names, the tool names of the 3D Editor and the handle size fit with large text. A name that is still shortened shows in full when the mouse rests on it.
- **Also with another font.** The letters of a tablet or of another computer can be wider than those of Windows. A size such as 6.17 then showed as 6.1, and some words stood out of their buttons. The tool bar, the size boxes, the cookie shapes and the letter sizes now make room for them.
- **The keyboard keeps its place.** A button often goes away when it is pressed (Make, Edit, Done, Save), and the focus was then on nothing. It now goes to the same button where it is shown again, or to where the work goes on. A page gives the focus back to the button that opened it. The 3D view shows when it has the focus.
- **Screen readers:** number boxes no longer say their value twice, and a mistake in one is said at once. The 3D view, the list of names and the designs have names that fit what is shown.
- **Code:** `ui/keepFocus.ts` (the focus), `ui/viewRoom.ts` (the free part of the view), `ui/useNarrow.ts`.
- **Limits:**
  - An upright tablet shows the picture and the 3D view side by side, each very narrow once properties are open. One above the other would be better; that is a new layout and is not done.
  - Changing the printer from Save for printing leads back to the design, not to Save for printing.
  - Tested in Chrome on Windows. Not tried with a real screen reader or a real tablet.

## Test results

### 2026-12-22 Small windows, keyboard and screen reader (branch `claude/small-windows`)

Windows, Chrome, port 5197.

- New `e2e/small-windows.spec.ts` with `e2e/reach.ts`. At every screen it checks that each control is what lies at its own middle, that every button shows something, that no words are cut off or under a button, and that nothing scrolls sideways; then axe with the WCAG 2.1 A and AA tags. The normal run has three sizes (1024, 900 with large text, 768) and took 2 min 48 s here.
- `SMALL_WINDOWS=all` looks at seven sizes (1440, 1280, 1180 × 820, 1024 × 768, 1024 × 576, 900, 768 × 1024), each with normal text and text at 125 %; axe runs in light and dark at normal text size. All six groups are clean: Cookie Cutter, 3D Editor and 3D Splitter. Layout is looked at in light only. Before the changes the start, picture, words, settings and 3D Editor groups had faults.
- The first run on GitHub found 19 more faults, all with its wider font. FONT=Verdana shows the same ones on Windows; after the corrections the normal run is clean in both fonts. The full run of seven sizes was not repeated in the wide font.
- Large text is made by enlarging the sizes in the style sheets, not by the browser's own setting.
- New `e2e/keyboard.spec.ts`: from the empty start to a saved cookie, and one straight cut to saved parts, with Tab alone. The focus shows at each step and is never on nothing.
- Unit tests under `apps/web/src`: 602 passed, 4 skipped, before the last changes to the piece sliders; `src/ui` again after them, with the new `viewRoom.test.ts`: 52 passed.
- Related browser tests: 262 passed, 7 skipped, none failed (a11y, sizes, visual, simple-*, inspector, flow, menu, designs, names, lessons, keyboard, shortcuts, tabs, settings, viewport-edit, picture-tools, text, phone, workspaces, screen-leftovers, model-split, clean-split, artwork, handles, carry, filament-picker, view-cube, advanced, app, smoke, assistant). After the last changes a11y-flow, artwork, picture-tools, viewport-edit, visual, printing, text, print-check, sizes, keyboard and small-windows ran again and passed.
- Typecheck, lint of the changed files and build pass. The full browser suite was not run here.
