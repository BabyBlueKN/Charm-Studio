# Test results

## 2026-12-15 · Cutter, handle and twist-lock toggles (lead, branch `claude/set-toggles`)

- Typecheck and lint clean. Vitest 605 passed, 5 skipped (new: the three handle mounts and the cutter toggle in `stamp.test.ts`). Full Chrome suite 76 passed, 0 failed, 14 skipped (8.3 min).
- New browser test (`cookie.spec.ts`, owner's goat): handle off shows "no recess", hides the lock toggle, and builds a stamp with the recess off and no handle; lock off builds the R23.3-P1 stamp seat and pin handle; both build without errors.
- Not checked: browsers other than Chrome; printing (on hold).

## 2026-12-15 · W-14 redesign slice 1: part card, folded sections, one studio entry (lead, branch `claude/w14-inspector`)

- Typecheck and lint clean. Vitest 604 passed, 5 skipped. Full Chrome suite 74 passed, 0 failed, 14 skipped (7.7 min).
- New checks: the part card's Edit artwork switches the 3D view to split and shows the artwork canvas (`cookie.spec.ts`); folded sections show their value and open on click (recess, cutter wall, backing shape in `cookie.spec.ts` and `text.spec.ts`). The picture page is reached through the studio's Picture tab in every test that imports a picture.
- Manual (Chrome preview): goat set and owner's pram at 60 mm (stamp 60.00 mm, cutter clearance 0.354 mm, no errors). Not checked: browsers other than Chrome.

## 2026-12-15 · 2D view outline (lead)

Reported by the cookie-cutter session (owner noticed it). Reproduced in Chrome with `goat.png` at 75 mm: zoomed in, the outer edge of the outer line showed dashes, the inner edge was smooth. After the change the computed stroke-dasharray is `none` and the zoomed outer edge is smooth. CSS only; no automated test (visual).

## 2026-12-14 · Picture page entry point `openImport` (lead)

Branch `claude/import-entry` on main, Windows, Google Chrome. Typecheck and lint passed. `flow.spec.ts` 7 of 7, new test: `cow-face.svg` handed over with 64 mm and name "Daisy" shows the file and 64 mm and adds nothing until Add (then one stamp "Daisy stamp" from `cow-face.svg`); with `autoAdd` a second set is added and the page closes without a click. **Not verified:** a PNG or JPEG handed over, a preset whose preview has blocking errors with `autoAdd` (code keeps the page open), the stamp's built size (the field value only); no independent review.

## 2026-12-15 · MCP Stay connected (lead, branch `claude/mcp-connected`)

- `node tools/test-charm-mcp.mjs --browser` (Chrome): transport and one-shot checks, review/Apply/Undo, and Stay connected: one pairing, add a heart then delete it with no clicks between (the second inspect sees the heart), auto-applied, undo, disconnect ends sharing. All passed.
- Found and fixed while testing: a share that began before "apply automatically" was ticked kept the old setting; the settings are now read when the proposal arrives.
- Vitest 601 passed; lint clean; Chrome preview `assistant.spec.ts` 4/4.

## 2026-12-15 · Time to 3D for text stamps and library shapes (lead)

Owner targets (2026-12-15): custom image import under 15 s; a text stamp or library shape visible in the 3D view under 10 s. Chrome, dev server, `PERF=1 e2e/create.perf.spec.ts`, timed from the creating click until every part is evaluated for the new document and a frame is drawn.

| Created | Time to 3D |
|---|---|
| Studio heart set (stamp, cutter, handle) | 1.12 s |
| Studio star set | 0.92 s |
| Studio circle set | 0.77 s |
| Text "Mia", Bút Lụa (preview 0.31 s + build 0.84 s) | 1.15 s |
| Text "Happy Birthday Emma", Bút Lụa (preview 0.95 s + build 1.29 s) | 2.24 s |
| Heart added beside a jumpsuit set | 0.75 s |
| "Happy Birthday Emma" added beside jumpsuit and heart (from typing) | 1.68 s |

All under the 10 s limit, which the test asserts. Jumpsuit image import: about 12 s to the finished result (under the 15 s limit); the trace alone is 0.45 s.

## 2026-12-15 · Assistant lettering (lead, branch `claude/assistant-text`)

- Unit: `add_text` parse limits, text maker called once at the asked cap height, letters added unscaled and centred, one group, raised height; refused without a text maker. Vitest passes; lint clean; MCP adapter test passes.
- Chrome preview `assistant.spec.ts` 4/4: canned answer adds "MIA" at 6 mm capitals through the real text worker; measured 7.6 mm overall (script swashes and 0.5 mm stroke thickening beyond the cap height), centred to 1e-6 mm; undo removes it. A first placement overlapping the cow face at another height was refused with "overlap near (8.0, -19.6) mm".

## 2026-12-15 · First live model run through the MCP path (lead)

- Real flow, no canned answer: preview server with the MCP bridge, Chrome, jumpsuit imported and made editable, design shared for 45 s, `charm-mcp.mjs` `inspect_selection`, then a model (Claude, lead session) chose operations from that context alone for: "remove the bear face, make all the buttons solid, outline 4 mm and everything else 2 mm, exactly 65 mm longest side". It identified the face (ring p8, eyes p5/p6, nose p7; kept the pocket p9), the six button rings by size and hole, and the outline p25.
- `edit_design` accepted; preview listed 5 operations in 2.5 s; Apply to rebuilt stamp 4.2 s total. Measured from the saved design: 21 pieces, heights 4 mm ×1 (outline) and 2 mm ×20, 6 buttons with 0 holes, design outline 42.434720 × 65.000000 mm. Check: no problems; geometry valid.
- Note: the outermost raised line piece extends up to 0.03 mm beyond the design outline (import thickening), so piece bounds read 65.056 mm while the outline that defines size and the cutter is exactly 65.
- Not covered: a model behind the panel's own OpenAI/Claude provider path (no API key on this machine).

## 2026-12-14 · Workspace W-13, slice 3: replace a set's picture in place (lead)

Branch `claude/w13-slice3` on main `e37327c`, Windows, Google Chrome. 

- Typecheck, lint (0 errors) and build passed. Vitest 583 passed, 3 skipped. Production-preview suite 3 of 3. Full Chrome suite: 68 passed, 6 skipped, 1 failed (9.6 min); the failure was `jumpsuit.spec.ts`, repeatable: the new Replace picture… button made the inspector taller, the piece map was below the visible part of the panel, and the test's map clicks missed it. The test now scrolls the map into view before clicking; rerun alone it passed (1.4 min). The full suite was not run again after that one-line test change.

- `stamp.test.ts` (2 new): replacement keeps the node count, name, transform, stamp settings, cutter link and a changed cutter height, stores a copy, and one undo restores the previous node exactly; a cutter id, empty outlines and a locked stamp are refused with the project unchanged.
- `flow.spec.ts` (1 new, 6 in all): teddy-bear set with cutter height 22 mm and backing 5 mm set by hand; Replace picture… with `cow-face.svg`; afterwards the same three node ids, same stamp id, transform and settings, cutter height 22 mm, source file `cow-face.svg`, no build errors, stamp longest side within 0.1 mm and height within 0.01 mm of before; undo restores `teddy-bear.svg`.
- **Revision after Codex review WS-04 (REVISE, findings 1 to 4 and 9).** The size is now measured with the stamp's own cutter settings and per-piece heights (`measureSet` takes both); a page opened to replace never adds a new set when its stamp is gone or locked (button disabled, notice shown, checked again on apply); the starting size no longer overwrites a size typed meanwhile, the page waits for it, and a failed measurement is shown; without exactly one cutter of its own the stamp is sized by footprint only. New kernel test (`sizing.test.ts`, 11 passed): with cutter clearance 1.2 mm and a 6 mm piece, measured stamp, cutter opening and cutter outside equal the built solids to 0.01 mm, and differ from the new-set measurement by more than 0.5 mm (opening) and 0.05 mm (stamp). `flow.spec.ts` 6 of 6: the replace test now throws on missing or stale geometry, uses clearance 1.2 mm, and checks that deleting the stamp with the page open leaves the node count unchanged and the button disabled. Full run after the revision: typecheck, lint, build pass; Vitest 584 passed, 3 skipped; full Chrome suite 69 passed, 0 failed (8.1 min), jumpsuit included. The fixes were not re-reviewed.
- **Not verified:** replacing with a PNG/JPG (same code path after tracing), a stamp that had an edited design or locked pieces in the browser (unit-level refusal only), exported file dimensions after replacement, other browsers; no independent review.

## 2026-12-15 · Numeric cut points (CX-14, self-review)

- Typecheck and lint clean. Vitest 593 passed, 3 skipped. Chrome on port 6014 passed 1/1 in `jumpsuit.spec.ts`. Steps 11–12 covered map picks, cancel, numeric entry, snapped endpoints within 0.01 mm, both preview lengths, deletion (1.51 s), undo and redo.

## 2026-12-14 · Workspace W-14, first part: right-click menu (lead)

Branch `claude/w14-context-menu` on main `fe02057`, Windows, Google Chrome. One pass on the final code.

- Typecheck, lint (0 errors) and build passed. Vitest 580 passed, 3 skipped. Full Chrome suite 69 passed, 6 skipped, 0 failed (7.6 min). Production-preview suite 3 of 3.
- `menu.spec.ts` (new, 2 tests). 3D: a right drag over the cutter opens no menu; a right click selects the cutter and opens its menu with focus on the first action; Delete and H pressed with the menu open leave the document unchanged; Escape closes it; Lock locks, after which the menu offers Unlock and Delete is disabled; Hide hides and Undo restores; Edit artwork opens the split view on the cutter's stamp; right click on empty space offers Fit all and a press elsewhere closes it. 2D: right click on a piece selects it; Duplicate adds one piece; Delete on the copy removes it and leaves the stamp, cutter and handle; empty space offers Fit artwork; Escape closes.
- Found by these tests and fixed: the menu asked for focus while still hidden, so its keys did not work.
- **Revision after Codex review WS-04 (REVISE, findings 5 to 8 and 10).** Edit artwork is offered only for a stamp, its cutter or a group with exactly one stamp (`stampOf`, no fallback to the project's only stamp); every action re-selects the objects the menu was opened for and does nothing if one is gone; the menu closes when the document, selection, pieces, view or open page changes; a menu with nothing enabled takes the focus itself; Escape and a choice give the focus back to where it was; focus taken from the open menu comes back to it (found intermittently on first open in the test, source not identified). Full run after the revision: typecheck, lint, build pass; Vitest 581 passed, 3 skipped; full Chrome suite 71 passed, 0 failed (9.0 min). CI on Linux then failed `menu.spec.ts`: Linux and macOS send the contextmenu event on press, so a right drag opened a menu. The menu now waits for the release there and opens only if the pointer stayed within 4 px; the test sends that event order by hand (a 40 px drag opens nothing, a still release opens the menu). The test also waits for the camera to settle after adding a box before clicking it. `menu.spec.ts` 18 of 18 runs passed. `menu.spec.ts` now 3 tests, passed 3 times each (9 of 9): adds an undo/redo closing an open menu, a box in a project with one stamp offering no Edit artwork and Delete removing only the box, Escape returning focus, Leave out and Build again changing exactly one piece's flag, and an empty project where the disabled menu keeps the focus and key 2 does not switch the view. Not re-reviewed.
- **Not verified:** Group and Ungroup from the menu, Make solid and Leave out from the menu (the same functions as the floating bar, which is tested), the menu key on the keyboard, touch long-press, other browsers; no independent review.

## 2026-12-15 · Printability check (lead, branch `claude/shape-library`)

- Unit: thin detection (a shape with a 0.3 mm tail and a 0.3 mm line), thickening keeps neighbours untouched and reports the tail tip still thin where the 0.6 mm gap wins, leaving out removes 0.9 mm², lines only thickened; assistant `thicken_thin` / `remove_thin`. Vitest 597 passed; lint clean; MCP test passes.
- Chrome `e2e/printability.spec.ts` (jumpsuit): notice shown after making pieces editable, Leave out clears it, Undo restores it (22.6 s). Chrome jumpsuit acceptance passes (1.6 min); cookie, shapes, artwork, printability and import 22 of 22. The acceptance test now scrolls the design map into view before clicking cut points (the longer panel had scrolled it away).
- Jumpsuit timings (Node): detection 95 ms; leave out 215 ms; thicken all in one pass 3.5 s (was 32 s piece by piece).

## 2026-12-15 · Custom shape library (lead, branch `claude/shape-library`)

- New `apps/web/src/state/shapeLibrary.test.ts` (3 tests): real size centred on the origin, replace by name, delete, persisted JSON, overlapping parts merged, malformed storage ignored, lines saved at their width and hidden pieces left out. Assistant `add_saved_shape` placed and sized exactly, unknown names refused.
- Chrome `e2e/shapes.spec.ts`: save a cow-face piece, add it back at the same width, still stored after a reload. Vitest 596 passed; lint clean; MCP adapter test passes.

## 2026-12-15 · Assistant typed-text race (lead, branch `claude/move-speed-2`)

- CI failed `assistant.spec.ts:48` twice (Send to OpenAI disabled) after the module-level typed-text fix; not reproducible locally (12/12 alone, 12/12 whole file). Likely cause: a panel instance that began rendering before the model was typed committed an empty field. Typed text is now an external store read with `useSyncExternalStore`, so a stale render re-reads it at commit. Local preview build: assistant spec 9/9 (repeat 3). The test prints the field values if it fails again.

## 2026-12-15 · Handle seat cache (lead, branch `claude/move-speed-2`)

- New `packages/kernel/test/seat-cache.test.ts`: at three positions, the cached seat's removed volume matches a seat cut in place (6 decimals), and its display walls match vertex by vertex within 1e-4 mm.
- Kernel with `ACCURACY=1 MEMORY=1`: 175 of 175. Vitest 582 passed. Typecheck and lint clean. Chrome jumpsuit, cookie and export 9 of 9.
- Chrome `cookie-edit.perf.spec.ts` (total / worker, ms): height 470 / 195, 428 / 195, 454 / 174; move 1189 / 937; build 2001 / 1774.
- Remaining move cost: the line-art piece (2,669 points) is redrafted at margins 0.05, 0.1, 0.2 and 0.4 mm when a neighbour moves (about 570 ms). The rounds are kept so that cached and fresh builds stay identical.

## 2026-12-15 · Faster moves (lead, branch `claude/move-speed`)

- Typecheck and lint clean. Vitest 580 passed. `ACCURACY=1 MEMORY=1` 11 of 11. The jumpsuit stamp after the five draft-cache edits has the same digest and volume as the original code.
- Chrome `cookie-edit.perf.spec.ts` (total / worker, ms): piece height 702 / 337, 618 / 332, 638 / 304; move 0.5 mm 1352 / 1091. Node, move evaluate: 1.0 s (was 1.2 s); display mesh 133 ms (was 251 ms).
## 2026-12-15 · Assistant design edits (lead, branch `claude/ai-design-edits`)

- Typecheck and lint clean. Vitest 588 passed (7 new in `src/ai/designCommands.test.ts`: piece context, every operation, malformed proposals, draft/commit/undo/stale, schema, shape-list sync, both providers through the server).
- `node tools/test-charm-mcp.mjs`: passes, now including a design ticket, a refused dimension edit and an `edit_design` delivery.
- Mirror and cut_line: 2 more unit tests (mirror in place keeps area and other pieces, twice restores; cut by points near a listed path leaves the two outer parts).
- Booleans: exact areas on a 10 mm square and a half-overlapping 2 mm square (union 102, subtract 98, intersect 2 mm²; union bounds 11 × 10 mm); errors for one piece and for no overlap; assistant merge. Chrome: duplicate an outline, merge the two, undo. Vitest 593 passed; Chrome cookie, artwork and jumpsuit 14 of 14.
- Outline: unit tests for exact 1.2 mm inset with the outer size kept, too-narrow pieces skipped, a below-minimum wall refused, and the assistant op (a ring with a hole gives two bands). Vitest 593 passed.
- Chrome preview `e2e/assistant.spec.ts` 3 of 3 (repeat-each 3: 9 of 9), including the new design test (plus a manual mirror step); Chrome `cookie.spec.ts` and `artwork.spec.ts` 13 of 13 (cow face, a canned model answer: raise the selected piece and add a heart; the draft lists both, Apply adds one piece and sets 1.5 mm, Undo and Redo restore). The model itself is mocked; no live provider call was made.

## 2026-12-15 · Leave out parts that cannot be printed (lead, branch `claude/remove-thin`)

- `contours/test/jumpsuit.test.ts`: on the thickened jumpsuit `removeThinParts` removes 11.23 mm² (31 parts; the remaining thin parts were 11.21 mm²). Every full-width part is kept to within the 0.001 mm cut margin. Nothing thinner than 0.5 mm remains, and the regions are valid. Detail count goes from 25 to 20 and holes from 24 to 11, because thin rings open. A synthetic thin tail is removed while the body is kept.
- Chrome `import.spec.ts` "parts that cannot be printed can be left out" (53.5 s): "Leave them out" clears the thickening warning, keeps the 65.00 mm footprint, untick restores the parts, and the set builds with no errors.

## 2026-12-14 · Workspace W-13, slice 2: export and printer pages, flow bar toggle (lead)

Branch `claude/w13-slice2` on main `54e965b`, Windows, Google Chrome, dev server on its own port. One pass on the final code.

- Typecheck, lint (0 errors) and build passed. Vitest 580 passed, 3 skipped.
- Full Chrome suite: 67 passed, 6 skipped (assistant ×2 and `PERF=1` benchmarks), 0 failed, 6.6 min. Production-preview suite: 3 of 3.
- `flow.spec.ts` now 5 tests. New: printer settings and the export open as pages (full width, under the flow bar, no blur, `aria-modal="false"`); going from printer settings to Export to the start page leaves exactly one page each time; hiding the flow bar gives its row back to the workspace (top edge moves up by more than 20 px), a page then starts within 1 px of the top bar, and the bar stays hidden after a reload until shown again.
- **Not verified:** a Check issue leading to the 2D editor or framing a part (no failing set in the browser tests); other browsers; no independent review of this slice.

## 2026-12-15 · Faster piece edits (lead, branch `claude/edit-speed`)

Windows, Google Chrome, dev server. Same code as main `07da9e5` plus the draft cache, incremental repair, cutter key and mesh edge changes.

- Typecheck and lint clean. Vitest 568 passed, 3 skipped. `ACCURACY=1 MEMORY=1` accuracy, memory, jumpsuit solid and draft-cache suites 11 of 11.
- **Same geometry:** the jumpsuit stamp after five edits (first build, one piece's height, a 0.5 mm move, a delete, the outline's height) has the same faces (digest of every coordinate) and the same volume to the last digit as the code before this change (11183.515767323754 mm³ first build); cached and fresh builds also match (`draft-cache.test.ts`).
- Node, jumpsuit V7 stamp: fresh build 0.8 s (was 2.1 s); cached rebuild after a height edit 0.15 s, move 0.64 s, delete 0.14 s; full evaluate after a height edit 0.5-0.65 s (was 3.47 s).
- Chrome `cookie-edit.perf.spec.ts` (`PERF=1`), edit to every part rebuilt (total / worker, ms): build set 2159 / 1941; make pieces editable 1814 / 1422; piece height 697 / 379, 730 / 410, 662 / 409; move 0.5 mm 1601 / 1301. Height edits meet the directive's 1 s preview target; a move near the large line-art region does not yet (its draft runs four margin rounds).
- Chrome `jumpsuit.spec.ts`, `cookie.spec.ts`, `import.spec.ts`, `artwork.spec.ts`: 20 of 20 (3.5 min). Jumpsuit edit steps (UI actions included) 0.6-2.9 s, were 4.9-6.7 s; import and trace still 11.7 s.
- Import (Chrome, jumpsuit): plain trace on screen at 0.9 s; finished result 11.9 s. The size solve thickens twice (at 65 mm, then at 59.25 mm), about 4.4-5.0 s each; the trace itself is 0.4-0.45 s. Solving the size on the plain trace first was tried and dropped: thickening shifts the footprint about 0.13 mm and does not change smoothly with size, so the solve oscillated (nine thickenings). Cropping intersections to the window changed the result by up to 0.79 mm² (rounded crop ends cascade into different growth) and was dropped. `import.spec.ts` 6 of 6 after its area-edit test waits for the finished result.
- About 0.2 s of each edit is React's development build on the main thread; not measured on a production build.
## 2026-12-14 · Workspace W-13, slice 1: cookie flow bar and pages (lead)

Branch `claude/w13-flow` (on top of W-05), Windows, Google Chrome, dev server on its own port.

- Typecheck, lint (0 errors) and production build passed. Vitest 576 passed, 2 skipped, in 63 files (8 new tests in `state/flow.test.ts`: step states for an empty project, a built set, a set still building, errors, warnings, a stamp without cutter or handle, two sets with none chosen).
- `flow.spec.ts` (new, 2 tests, 13 s): from an empty project a shape set, a picture set and a text set are made with the start, picture and text pages open as pages (no backdrop blur, full width, below the flow bar, `aria-modal="false"`); step states go from all "to do" to done with Export "Ready"; Artwork lands on the split view with the stamp selected, Cutter and handle on the cutter, Check opens and closes its list, Export opens the export; undo returns the bar to "to do"; a step leaves an open page.
- Full Chrome suite, first run: 59 passed, 5 failed, 5 skipped (15.7 min). The five were caused by this change: the flow bar covered the top bar's menus (export ×2, render, and the a11y test's menu scan) and showed the stamp's name a second time (one cookie test's text lookup). After the fixes those suites were rerun: a11y, cookie, export, render and flow 14 of 14; `jumpsuit.spec.ts` passed (2.5 min) after the cut-state change in `DesignPieces`. The whole suite was not run again in one pass after the fixes.
- Production-preview suite (assistant ×2, smoke): 3 of 3, before the fixes.
- The a11y test found the first version of the step buttons had an `aria-label` that did not contain their visible text; the state is now hidden text inside the button.
- Independent review: Codex WS-03 (static, read-only) returned REVISE with 11 findings: keys reaching objects behind an open page, pages stacking from the top bar, the Artwork step dropping the piece selection, Check and Export trusting stale or missing results, handles of another set counted, groups and stampless cutters resolving to the wrong set, Escape on the check list also clearing the selection, a dismissed line cut resuming, views differing from the design, tab semantics, narrow widths. All but the last two are fixed in code; the views and the remaining limits are recorded in WORKSPACE_REDESIGN §5b. The fixes have not been re-reviewed.
- After the revision, one pass: typecheck, lint, build pass; Vitest 580 passed, 2 skipped (12 flow and stamp-resolution tests); full Chrome suite 66 passed, 5 skipped (the two assistant tests and three `PERF=1` benchmarks), 0 failed, 9.0 min; production-preview suite 3 of 3.
- New browser checks (`flow.spec.ts`, 4 tests): with the cutter selected and a page open, Delete, Backspace, arrow, Ctrl+D, H and 2 leave the document and view unchanged with the focus on the page, on a page button and on the top bar (this test fails with the key guard removed); the workspace behind a page is `inert`; each top-bar launcher leaves exactly one page; Escape from the top bar closes the page and keeps the selection; Undo closes the page then undoes; the Artwork step keeps the selected pieces, which still take the arrow key while the stamp stays put; Escape on the check list closes only the list and returns focus to Check.
- Claims without a browser test: Check's list selecting an offending part (no failing set in the test), redo and reopening a file, a cut not resuming after reselection (code only).
- **Not verified:** the pages in Edge, Firefox and WebKit; narrow windows below 1100 px beyond the hint being hidden; the pages are not scanned by the a11y test (it scans the main screen, menus and modal dialogs); no independent review yet.

## 2026-12-14 · Workspace W-05: one piece editor, text and picture drops (lead)

Branch `claude/w05-piece-editor` (workspace redesign plus the pieces-editor branch through `c467dba`), Windows, Google Chrome, dev server on its own port.

- Lint (0 errors) and production build (1.85 s) passed. Vitest 568 passed, 2 skipped, in 62 files (88 s).
- Browser tests in Chrome: `artwork.spec.ts` 7 of 7 (1.3 min), including text and picture drops landing on the artwork base and the jumpsuit scenario in the 2D view (box-select and delete the bear face, drop the cow face there, size it, 2 mm height, make a hollow button solid, undo). The rest of the suite (a11y, advanced, app, cookie, detail, export, hardening, import, printing, render, smoke, text): 54 of 54 (4.6 min).
- `jumpsuit.spec.ts` (the panel-based acceptance from the pieces-editor branch, now on the shared selection): passed, 3.3 min, every step from deleting the bear face to the STL export; each edit took 5.6 to 10.0 s to reach the exact stamp.
- The lint, unit, build and the two suites above ran one merge before the final commit of the pieces-editor branch, which changed only `jumpsuit.spec.ts` and documents; typecheck and `jumpsuit.spec.ts` were run after it.
- **Not verified:** Edge, Firefox and WebKit; a real mouse drag of a file from the desktop (drops are dispatched events); the production-preview suite on this branch after the last merge (3 of 3 earlier); no independent review of W-05 yet.

## 2026-12-14 · Workspace redesign, first increment (W-01 to W-04) after the WS-01 review

Branch `claude/workspace-redesign`, Windows, Node as installed, Google Chrome, dev server on its own port (`CHARM_DEV_PORT`). Measured by the lead on the revised code.

- Typecheck, lint (0 errors) and production build (1.90 s) passed. Vitest 548 of 548 in 57 files (103 s).
- Full Playwright suite in Chrome: 59 passed, 5 skipped (assistant ×2 and the three `PERF=1` benchmarks), 6.8 min. Accessibility test: no WCAG A/AA violations.
- `artwork.spec.ts` (5 tests): typed X 3.25, Y 7.01, W 6.5 land within 1e-9 mm; an Alt-drag moves by pointer distance ÷ zoom within 1e-6 mm; one piece at 5 mm makes the exact solid backing + 5 mm (0.01 mm); a corner resize of 1.5× leaves the opposite corner within 1e-9 mm and is one undo step; a Shift-rotate of two pieces lands on the expected quarter turn within 1e-6 mm; "Rotate by" stepped twice gives 30°; a shape dropped on raised artwork in 3D lands on the base within 1e-4 mm of the picked point and the stamp stays backing + 3 mm; Escape then Delete and arrows leave the stamp in place; Ctrl+A during a drag moves only the dragged piece; wheel zoom keeps the point under the cursor (1e-6 mm).
- Benchmark `PERF=1 npx playwright test artwork.perf` on the owner's goat (5 pieces): animation-frame intervals during a 2D drag median 16.7 ms, worst 23.5 ms over 61 frames; a successful exact stamp result 13.69 s after the release. One run, one machine; the benchmark fails if the stamp does not build.
- Independent review: Codex WS-01 (static, read-only) returned REVISE with 12 findings on the first commit. Its re-review WS-02 of the fixes returned REVISE again: 5 fixed, 7 partly, 8 new or remaining findings (keyboard-only route to deleting the stamp, piece keys after reselecting the stamp in the tree, multi-object selection after adding artwork, Rotate by after undo, second-pointer cancellation, V peek swallowed, benchmark not verifying the build, document change during a drag). All 8 are fixed in the third commit with tests for the first four; the third commit has not been reviewed.
- Added checks: Rotate by after undo turns 15° (not −15°); choosing the stamp in the tree lets the pieces go; with stamp and handle selected, picking a piece shows its properties; focus into the editor by keyboard, Ctrl+A, focus to a toolbar button, Escape, Delete and arrow leave the stamp in place.
- **Not verified:** the jumpsuit acceptance scenario in the new views; Edge, Firefox and WebKit; divider dragging, cursor readout, leave-out from the floating bar and a real mouse drag from the palette (no automated test); export and slicer behaviour are unchanged and were not re-measured beyond the existing suite.

## 2026-12-14 · Jumpsuit acceptance scenario passes in Chrome (lead)

Branch `claude/compassionate-fermat-ugoogk` with CX-09 r2, CX-10 and CX-12 merged. Windows 11, Chrome (Playwright channel `chrome`), dev server.

`e2e/jumpsuit.spec.ts`: **passed, 3.0 min.** Steps 1-18 of the owner's scenario on `fixtures/artwork/jumpsuit.jpg`; every step checks that pieces it should not touch keep identical geometry; undo/redo restores the design exactly.

| Step | Chrome wall time (ms) |
|---|---:|
| Import and trace | 13,360 |
| Build cookie set | 3,553 |
| Make pieces editable | 1,184 |
| Typical piece edit (delete, add, move, resize, height; 26 edits) | 4,867-6,667 |
| 11 Make lines (pocket) | 6,402 |
| 12 Delete part of the pocket line | 6,298 |
| 18 Export STL (stamp, cutter, handle) | 826 |

Result: stamp 45.12 × 65.93 × 8 mm after resizing the design to 60 mm and raising the outline to 4 mm; cutter 17 mm, clearance 0.354 mm; STL 128,042 triangles, every edge shared by exactly two triangles (exact float32 coordinates). The earlier "10 open edges" came from the check rounding coordinates to 0.0001 mm.

Against the directive's targets: export (< 5 s) and final model (< 5 s) met; piece edits (< 250 ms modification, < 1 s preview) and vectorization (< 3 s) **not met**.

Node (lead): `npm test` 550 passed, 2 skipped; `ACCURACY=1` 7/7 (every STL watertight, 0 degenerate); `MEMORY=1` jumpsuit set 4.6 s first evaluation, 3.1-3.4 s per edit, 105 MB WASM; jumpsuit stamp STL 2.5-3.2 s (was ~40 s), passes BRepCheck (the old boolean result did not), volume 10,775.025 mm³ unchanged. Chrome e2e: cookie, import, app, hardening 36 passed; export, printing, render, smoke 8 passed. Typecheck, lint, build clean.

Not covered: physical printing (none), slicer import of the exported files.

## 2026-12-14 — LEAD-01 handover baseline

Codex self-check in a clean Windows worktree of main 7cb53b3, Node 26.15.0. Documentation changes only. No independent acceptance yet.

- npm ci --prefer-offline --no-audit, npm run typecheck, npm run lint, npm test and npm run build passed. Vitest 474/474 across 46 files in 102.50 s. Vite build 1.78 s. npm warned about esbuild install script coverage.
- From apps/web, npm exec -- playwright test -c playwright.preview.config.ts --trace off passed 3/3 in Edge (mock assistant and smoke). npm exec -- playwright test e2e/import.spec.ts --trace off passed 4/4 in Edge. [Main CI](https://github.com/BabyBlueKN/Charm-Studio/actions/runs/49214816706) failed waiting for import-summary in the PNG area edit test. Root cause unresolved.
- Codex CLI 0.175.0 ephemeral read-only probe failed with the configured model, then returned CHARM-PROBE-OK and exit 0 using gpt-6.2-sol per invocation. No persistent settings changed. See [protocol](development/AGENT_COLLABORATION.md).
- Full local browser matrix, npm run validate, live provider CAD requests, Claude-originated dispatch, native P1 checks, physical trials and new performance benchmarks were not run for this documentation change.

## 2026-12-14 · V7 coupon files and recess solid fix

- The V7 recess cut a compound of unfused ramp and stop blocks. That left an internal face where each ramp met its stop, which became non-manifold edges in CadQuery STL exports. The blocks are now fused before the cut. Recompiled `v7Parts.json`: volumes unchanged and the CAD audit passes. Twist-lock and text tests: 22 of 22. Export validation: 47 passed, 0 failed, and the v7 stamp and handle are watertight.
- Coupon set (`docs/research/v7/coupons/`): all four STLs are watertight single bodies. The handle is 15.00 × 15.00 × 17.22, identical to the app part. Receivers are Ø23 × 4.00.
- Interference with the handle at the locks: 0.010 / 0.040 / 0.109 mm³ for the loose / nominal / tight receivers, all on the ribs. Zero interference at entry and at 30° except 0.002 mm³ on the tight receiver.
- PrusaSlicer stand-in (not a release slice): receiver about 11 min, handle about 18 min, no supports.
- **Not verified:** no Bambu Studio slice, nothing printed.

## 2026-12-14 · V7 WedgeLock handle

**Application.**
- Typecheck, lint and production build passed.
- Vitest passed 473 of 474 tests. The one failure is the Node 22 persistence test `duplicated tab … seeded from the original`, which fails only in this container and passes in CI.
- The cookie, text and printing browser tests passed: 10 of 10.

**New and updated tests.**
- V7, V6.1 and V6.0 sets each build after a save and reload: V7 handle 1346.03 mm³, base 2.22; V7 coupon 4491.509 mm³. V6.1 and V6.0 values are unchanged.
- The V7 handle is 15.00 wide and 17.22 tall and has fixed dimensions.
- A thin strip grows its backing to the Ø19 V7 clear area (Ø34 for V6.1). Lopsided artwork places V7 on the balance point. A fixed 66 × 14 rectangle is refused for V7 with the balance-point message.
- "Bánh quy" text builds with V7 on the automatic and pill backings, and with V6.1.
- Print planning reports a 2.22 V7 base.

**Export validation.** 47 passed, 0 failed, 42 STEP checks not run (no FreeCAD). The V7 STL handle and stamp are watertight single bodies. CadQuery reopened the STEP exports as valid single solids: handle 15.00 × 15.00 × 17.22, 1346.029 mm³, identical to the generator.

**CAD.** The [V7 audit](research/v7/wedge-audit.json) passed: recess Ø15.00 × 2.50, web 1.50, zero interference at entry and 30°, lock interference only on the ribs, lug and rib faces on layer boundaries, clamp rising with angle.

**Not verified.** No Bambu Studio slice, no print, no physical fit, torque, pull-off, wear or creep. The PrusaSlicer stand-in timing (handle 18 min vs 48 min for V6.1) is indicative only.

## 2026-12-14 · V6.1 handle placement (balance point, horizontal lock)

**Application.**
- Typecheck, lint and production build passed.
- Vitest passed 467 of 468 tests. The one failure is the same Node 22 persistence test as on 2026-12-13, which is unrelated.
- The cookie, text and printing browser tests passed: 10 of 10.

**New and updated tests** in `packages/kernel/test/twistLock.test.ts`:
- Lopsided deboss artwork (a 20 mm and a 4 mm square, 22 mm apart). The mount is cut at the hand-computed balance point x = 7808 / 416 = 18.769 mm, y = 0. The automatic backing grows there, and the Ø34 clear area fits.
- Embossed lopsided artwork. The mount settles on the centroid of the grown stamp face (backing minus engravings) and fits.
- A fitted circle backing grows around the balance point. A fixed 52 × 30 mm rectangle is refused with the balance-point message instead of moving the handle.
- A saved manual pose (x 18, 45°) is ignored for V6.1. The mount stays at 0, 0 and 0°, and the coupon volume is unchanged. V6.0 still uses and refuses that pose as before.
- The thin strip grows symmetrically about its balance point.

**Not verified:** the even-force claim rests on the rigid-stamp, uniform-pressure model. Pressing has not been measured on printed parts.

## 2026-12-13 · V6.1 TwistLock redesign

**Application.**
- Typecheck, lint and production build passed.
- Vitest passed 463 of 464 tests in 46 files in 111 s.
- The one failure is persistence `duplicated tab … seeded from the original`. It fails identically on the unchanged base commit in this container, so it is unrelated to V6.1.

**New and updated tests.**
- V6.1 and V6.0 sets each build their reviewed upright handle and circular mount after a save and reload. Handle 4256.93 mm³ for V6.1 and 4417.832 mm³ for V6.0; 35 mm coupon 3332.358 and 3332.831 mm³.
- Each revision keeps its own fixed dimensions.
- A thin strip builds under V6.1 by growing the backing to the Ø34 clear area, and the cutter follows it. V6.0 still refuses it unchanged.
- The default "Bánh quy" text set builds with V6.1 on the automatic and pill backings.
- Print planning reports a 5.66 V6.1 base and keeps 5.98 for V6.0.

**Export validation.** The fixture generator and Python validator ran: 45 passed, 0 failed, 40 STEP checks not run because FreeCAD is unavailable. The V6.1 and V6.0 STL handles and stamps are watertight single bodies. CadQuery reopened all four STEP exports as valid single solids:
- V6.1 handle 30.00 × 30.00 × 20.66 mm, 4256.929 mm³. This is identical to the CadQuery generator, so the app exports the audited solid.
- V6.0 handle unchanged at 29.92 × 29.92 × 20.98 mm.

**CAD.** The [V6.1 audit](research/v6/click61-audit.json) passed. The exact filleted boss deviates 0.0008 mm (mean) from the design sections. The [exact interference sweep](research/v6/click61-sweep.json) agrees with the contact model within 0.021 mm.

**Stand-in slicing.** PrusaSlicer with the review's PETG 0.20/0.16 and PLA 0.24 settings, supports off:
- the seat prints at 1.96 as designed;
- leaf-to-wall gap 0.656, pad tip r 3.94, dimples about 0.17–0.19 deep;
- every overhang is anchored.

A first pass found the 1.90 seat printing at 1.96. The insert was moved onto the layer boundary before release.

**Not run.** Bambu Studio slicing, browser suite, 3MF printer validation, physical coupons, torque, pull, cycle and creep tests. Keep printing on hold.

## 2026-12-13 · V6.0 matched sets

Typecheck, lint and production build passed. Vitest passed 460 tests in 46 files in 91.42 s. Coverage includes the new-set evaluator, serialization, fixed seat, misplaced receiver, deboss and engraved web, upright planning, and preservation of earlier settings. Narrow text fixtures still exercise the earlier socket explicitly. A V6 set with insufficient footprint requires a backing change or omission of the mount.

The first validation fixture assumed a 44 mm square and omitted draft and fillet travel. Set the fixture fillet to zero and calculated the drafted dimension analytically. Reran the generator and Python geometry validator. 43 passed, 0 failed and 38 STEP checks skipped because FreeCAD was unavailable. Both V6 STL files are watertight single bodies. CadQuery separately reopened both STEP exports as valid single solids. Handle 29.92 × 29.92 × 20.98 mm, stamp 44.525 × 44.525 × 7 mm. This is a same-kernel cross-check. No browser suite, full printer validation, V6 slicing, independent engineering approval or physical tests in this milestone. Keep printing on hold.

## 2026-12-13 · Pending V6 research branch

[Dimple audit](research/v6/click-audit.json) ran in 26.92 s. Free handle, loaded proxy and stamp passed solid checks. Nine centered fit cases seated in CAD. Corrected pocket transform and reran contact bracket checks and motion estimates. The assumed material and friction range includes insufficient retention, excessive release torque and high bending stress. See [limitations](research/v6/CLICK.md). Self-review only. No slicing, physical validation or application suite run for this offline revision.

[Concealed seat](research/v6/flush-audit.json) passed nominal OCCT checks in 7.98 s and passed a separate 0.80 mm seat-depth trial. Common surface 97.74 mm², nine angular positions, seven additional insertion heights and four captured lift checks. Both solids passed topology and tessellation checks. A 0.05 or 0.10 mm radial undersize blocked rotation and oversize left clearance at the seam. The previous upright study reran with unchanged geometry results. CAD self-review only. No slicer, physical or application tests for this change.

[Upright audit](research/v6/upright-audit.json) ran in 9.29 s. Solid, mesh, sampled insertion, rotation, lift interference, bore and section checks passed. A 3.60 bridge and 0.15 lead variant passed basic validity. A 10 mm bridge was rejected. The previous conical model passed its checks again. Self-review only. Actual perimeter overlap at the 0.35 step, printing, retention and strength remain unverified. No application changes or application suite run for this iteration.

[Print orientation comparison](research/v6/cone-print.png) from cone_print.py measured 214.84 mm² nominal socket-down contact and no planar contact sideways. Section checks confirm 18.95 mm upright height, 9 mm maximum roof width and 1.55 mm flange step. No slicing or physical validation.

[Cone audit](research/v6/cone-audit.json) from conical.py passed both solid checks, wide-axis sections at root, middle and top (5.6, 7.0, 8.4 mm), seven insertion heights and nine angular positions. A 0.05 mm axial lift caused interference at all four intended indices. No angular lock, physical or slicing verification. Self-review only.

At 2.50 mm depth, OCCT planar sections confirmed 4.00 backing, 2.50 flush boss and 1.50 web. A 2.51 depth trial was rejected. Both solids and sampled path checks passed. Nominal predicted bridge stress 25.46 MPa exceeds the 25 MPa screening target. See the updated [audit](research/v6/soft-audit.json). Slicing and physical testing remain open.

[Rounded spring study](research/v6/SOFT.md) passed free solid and sampled contact checks. Nine analytical load cases include excessive lift with low stiffness and insufficient reverse torque in all cases. Self-review only. Application unchanged. No slicing or physical qualification.

Follow-up [round study](research/v6/ROUND.md) passed two solid checks, 1,448 analytic path samples, selected OCCT intersections, axial capture and forward stop checks. Reverse locking and preload are absent. Self-review only. No slicing, production changes or physical tests.

[Design review and limitations](research/v6/README.md) · [audit](research/v6/audit.json). Self-review only. Python 3.12 offline OCCT checks ran in 23.62 s on the recorded run. Five valid single solids, positive volume, one shell, self-intersection and tessellation checks passed. Grip self-intersection analysis required NURBS conversion after the mixed-surface check aborted. The analytic path study covered 1,464 samples with selected OCCT common-volume checks. A 0.24 mm prescribed deflection leaves 0.28 mm toe clearance at crest. Only 20 of 6,480 combinations cleared the simplified parameter filters. Low stiffness with wear can violate the gap target. Support-free full handles and the slide latch remain unresolved.

Typecheck and lint passed. Vitest passed 457 tests in 45 files in 140.37 s. No application changes. Build, browser tests, independent verification, manufacturing exports, P1 static audit, native round trip, slicing and physical tests were not run for this study.

Only results that were actually produced are recorded here. "Not run" means not run.
Machine: Windows 11 Pro, Intel UHD Graphics (ANGLE / Direct3D 11), Node 26.15.0, Microsoft Edge 158.0.4370.61.

## R23.5 reference checks (2026-12-12)

Self-review of the [V5 reference meshes](../reference/charm-cookie-cutter/R23.5/mesh_audit.json) found one closed body per file, consistent winding and zero self-intersecting faces. The local A1 Generic PETG coupon slice used a 0.4 mm nozzle with supports off. Estimated time was 30 min 58 s. Bridge paths remain at the socket peak and recess ceiling. Independent review, hardware fit, bond strength and physical printing remain open. This reference update does not change the application generator.

## 1.1.8: area edits after outline detection (2026-12-11)

Owner request: exclude or include areas of a PNG after outline detection. Self-review only; no independent review yet.

| Check | Evidence | Result |
|---|---|---|
| Coverage of drawn areas | `contours/test/edits.test.ts`: pixel-aligned square covers exactly 16 px; a half-pixel edge goes through the pixel centre; a concave lasso fills by even-odd and is clipped to the image | pass |
| Remove / add in tracing | Same file: removing a stray mark leaves one region and resizes the rest to 65 mm; edits stay put at a 30 mm size; an added bar ends within 0.05 px of where it was drawn; a later edit wins; removing an eye keeps the silhouette area; removing at the edge trims it; a frame removed with its hole keeps the logo inside | pass (10 tests) |
| Click picking and pixel mapping | `apps/web/src/ui/importEdits.test.ts`: mm ↔ px round trip; click removes only the speck; click on a frame keeps the dot inside it; click in a counter fills it; nothing to pick gives a hint | pass (5 tests) |
| In the dialog (Edge) | `e2e/import.spec.ts` "PNG area edits": drag-remove reduces regions, Ctrl+Z restores them, a click on empty space gives a hint, Escape puts the tool down, the added stamp has the edited region count; run 3 times | pass |
| Manual check in the app | Teddy PNG: the faint picture shows behind the outline; clicking the bow tie removed the connected body outline (eyes, nose and other pieces stayed); Undo restored it; clicking inside the left ear filled it | as described |
| `npm test` | 44 files, 435 tests | pass |
| typecheck, lint, build | clean | pass |
| Playwright: import, cookie, smoke specs | 9 passed | pass |
| Full Playwright suite, `npm run validate` | not run for this change (no export or solid code changed) | not run |

## Project recovery #5 (2026-12-12)

On dbf7077, Edge silently replaced a box and unsaved sphere with a saved box and disabled Undo. After adding another sphere and reloading, both objects returned with no unsaved indicator. New then cleared them without confirmation and retained the previous autosave time.

After the patch, all 28 Edge tests across app, advanced and hardening passed in 2.6 minutes. The new Open test verified cancellation, Undo, Redo and confirmed replacement (2.0 s). The new reload test verified the unsaved indicator, cancellation of New and timestamp reset after confirmation (4.9 s). Opening an empty file also cleared the old timestamp.

Typecheck, lint and production build passed (Vite build 3.27 s). All 435 Vitest tests passed in 110.36 s. Self-review only. No independent slicer validation or full browser matrix run for this change. Restored snapshots are conservatively treated as unsaved because the file state is unknown.

## 1.1.7: second review fixes (2026-12-11)

Findings from a second read-only Codex review, mostly of the 1.1.6 fixes; fixes and tests by Claude. Codex also checked, and found correct, the sparse solver's indexing and pivoting, the cutter cache inputs (`backingInputs`), the cached text and feature keys, the OCCT cleanup, and the batched export.

| Finding | Test | On old code | On new code |
|---|---|---|---|
| Cutter pocket closed by the clearance or lip: invalid flange face | `kernel/test/cutter.test.ts`: C shape with a 4 mm mouth at 1 and 3 mm clearance (BRepCheck valid, clearance kept, reported); island inside the filled pocket | invalid solid at both clearances | pass |
| Blade gap hard-coded and approximate | moved to `cutterDefaults.minBladeGapMm`; check widened by the arc tolerance; existing gap scan still passes | – | pass |
| Click after a drag commits the old drag's target | e2e `advanced.spec.ts`: drag, then click another point at once (3 repeats) | – | pass |
| Final drag solve on the UI thread | worker solves the release position in full; canvas reuses the analysis | – | pass |
| Touch check on sampled outlines | `sketch.test.ts`: circles touching between samples refused, 0.010 mm gaps kept, arc vs circle | both wrong | pass |
| Partial profile after a touching pair | `sketch.test.ts`: three shapes in a row | third shape kept | pass |
| Touch check speed | `sketch.test.ts`: 40 circles under 200 ms | 1068 ms | pass |
| Two plate removals overwrite each other | e2e `printing.spec.ts` | one removal lost | pass |
| Edit right after Open places the loaded parts | same test, two overlapping loaded parts | moved | pass |
| Empty project open keeps the old autosave | e2e `app.spec.ts` | old design back after reload | pass |
| Crash during a timeout restart stalls the kernel | e2e `hardening.spec.ts` (new test hook `crashNextInitForTest`) | never idle | pass |
| Cached group error names another child | `review-2026-12-11.test.ts`: two groups, a rename, a nested group | wrong name | pass |
| Owner: "Kayden" / "Jayden" text stamps never finish | `kernel/test/text.test.ts`: both names on pill and auto backings, exact solids, recess placed, under 15 s; `contours/test/draft.test.ts`: infinite margin gives straight walls in under 200 ms | not finished after 150 s | 4.7 s for all four sets |
| Owner: cutter error after deleting its stamp | `document/src/stamp.test.ts`: the cutter goes with its stamp in one undo step; a locked cutter blocks it; checked in the app (message shown) | cutter left with an error | pass |
| Owner: cookie preview hides most of a name | `render/test/cookieMesh.test.ts`: raised dough area equals the top regions with a 0.03 mm hairline hole; checked in the app ("Jayden" reads in full) | 1059 mm² drawn for 1129 (Jayden: 1648 for 1432) | pass |
| Owner: grow the backing only as the recess needs | `contours/test/backing.test.ts`: pill, rectangle, ellipse, rounded rectangle grow in height only; heart evenly; manual size kept, message gives the size | grew evenly | pass |

Measured in Node (full stamp, cutter and handle with OCCT, Bút Lụa, default settings): Kayden 1.5–1.6 s, Jayden 1.2–1.3 s, Bánh quy 1.5–2.0 s, Happy Birthday 2.4–2.6 s, on pill and automatic backings. In the app (Edge, this machine): Kayden on the default pill evaluated in 0.7 s.

| Check | Result |
|---|---|
| typecheck, lint | clean |
| `npm test` | 42 files, 420 tests pass |
| `npm run build` | builds |
| Playwright, all specs (Edge) | 43 passed, 2 skipped (as configured), before the cookie preview change; after it, cookie, render and smoke specs: 6 passed |
| `npm run validate` | Not run. Only outlines whose pocket closes get different cutters; checked with OCCT's BRepCheck in the unit tests, not in FreeCAD or Bambu Studio |

Self-review only; no print.

## 1.1.6: review fixes (2026-12-11)

Findings from a read-only Codex review of the whole repository; fixes and tests by Claude. Each regression test was run against the previous code and failed there, except where noted.

| Finding | Test | On old code | On new code |
|---|---|---|---|
| Cutter flanges overlap for multi-piece outlines | `kernel/test/cutter.test.ts`: 12 mm gap (1 solid), 6 mm gap (fused blade), 60 mm gap (2 solids), gap scan 2–16 mm in 0.25 mm steps (every solid valid by BRepCheck, at most 3 gaps refused) | 12 mm case: 2 overlapping shells | pass |
| Distance measurement leaks clones | `review-2026-12-11.test.ts`: 2 clones per measurement | 4 | pass |
| Cancelled build leaks its solid | same file: 1 solid freed at the checkpoint before features | 0 | pass |
| Cached text and feature errors shared | same file (2 tests) | wrong messages | pass |
| Bounds memo unbounded | same file: ≤ 2000 after 2100 rotations | 2100 | pass |
| Undo lost while a timeout is retried | e2e `hardening.spec.ts` (Edge) | "keeps timing out" error | pass |
| Placement folded into a later rename | `document/src/printing.test.ts` (store and command) | n/a (new API) | pass |
| New Project autosave | `persistence/test/storage.test.ts` (2 × 2 modes) | old design recovered | pass |
| Touching sketch loops | `sketch/test/sketch.test.ts` (shared edge, corner, tangent circle; 0.5 mm gap still a hole) | accepted | pass |
| Sketch solve on the UI thread | `sketch.test.ts` speed test; e2e drag test in `advanced.spec.ts` | 4.3 s per drag step | pass |
| Cutter rebuilt on backing-neutral edits | `review-2026-12-11.test.ts`: cutter key unchanged, 1 build | rebuilt | pass |
| Export race (plan vs solids) | none: a timing race, fixed by reading project and results together | – | – |

### Sketch solver: old dense vs new sparse (Node, this machine, same sketches)
| Sketch | Status, dof, redundant, failing | Largest point difference | Solve ms old → new | Drag ms old → new |
|---|---|---|---|---|
| 12 rectangles (48 constraints) | identical | 0 | 3.2 → 2.0 | 3.9 → 1.2 |
| 60 rectangles (240) | identical | 0 | 4.5 → 4.7 | 37.4 → 3.0 |
| chain 20 (39) | identical | 9.5e-8 mm | 9.8 → 3.0 | 9.3 → 2.6 |
| chain 40 (79) | identical | 2.7e-7 mm | 81 → 17 | 44 → 13 |
| chain 120 (239) | identical | 2.2e-6 mm | 956 → 56 | 1181 → 68 |
| chain 150 / 300 / 370, conflicting (299 / 599 / 739) | – | – | – | 4319 / 26675 / 46601 → 138 / 324 / 318 |

The chains are under-constrained (3 degrees of freedom), so points may settle at slightly different places along their free motion; the differences are far below the 0.01 mm tolerance.

| Check | Result |
|---|---|
| typecheck, lint | clean |
| `npm test` | 41 files, 406 tests pass |
| `npm run build` | builds (sketch solver worker 10.4 kB) |
| Playwright, all specs (Edge) | 39 passed, 2 skipped (as configured), 1 failed: in the full run the teddy cookie test timed out waiting for the import dialog's summary to appear (the import dialog is not touched by these changes). Re-run alone with `--repeat-each=2`: all 8 cookie tests passed. Recorded as a one-off failure, not explained |
| `npm run validate` | Not run. Cutters for one-piece outlines have the same faces as before (the inner walls are now listed before the lip faces); the shared-flange solids were checked with OCCT's BRepCheck in the unit tests, not in FreeCAD or Bambu Studio |

Self-review only; no print.

## 1.1.5: faster stamp building, same geometry (2026-12-11)

| Check | Result |
|---|---|
| typecheck, lint | clean |
| `npm test` | 40 files, 387 tests pass; new `contours/test/recess.test.ts` (6 tests): recess placement equals the pre-1.1.5 full-outline search on the heart, gingerbread, star and three outlines with a 0.15 mm wobble (thousands of points), with the V3 socket and a 22 × 12 mm recess with 1.5 mm margin; poses found at 0°, 45° and 75°, and no pose on a star too small for the recess |
| Identical output | Stamp (`debossStamp`) and cutter (`silhouetteCutter`) results hashed (SHA-256 of every face, issue, size, recess pose and measurement) before and after, 24 cases: teddy SVG thickened (defaults, emboss, 3° draft, no fillet, no recess, mirror off), teddy SVG raw and teddy PNG (defaults, emboss), "Happy Birthday Emma" in Bút Lụa (all six variants), "Bánh quy", heart, gingerbread, star (defaults, emboss). 24 of 24 identical |
| `npm run build` | builds |
| Playwright import, cookie, text (Edge) | 9 passed. `cookie.spec` logged "cookie set build 1610 ms" for the teddy set until all results are shown (dev build; the old code was not measured in the browser this session) |
| `npm run validate` | Not run: the exported geometry is bit-identical to 1.1.4 in the 24 cases above |

### Performance (Node 26, this machine, nothing cached, best of 5; old and new run alternately three times)
| Measure | 1.1.4 | 1.1.5 |
|---|---|---|
| Evaluate a teddy cookie set (stamp, cutter, handle) | 1234–1370 ms | 823–900 ms |
| Evaluate a "Happy Birthday Emma" set (Bút Lụa) | 1920–2077 ms | 1356–1606 ms |
| `debossStamp` alone, backing cached: teddy / name (best of 7) | 471–688 / 505–723 ms | 312–395 / 334–340 ms |

The machine was noisy (the same code varied by up to 50 % between runs), so only ranges over alternating runs are given. Profile before the change (teddy stamp): the crossing check in drafting took about half the time; for the name, shrinking the backing for the recess search took about two thirds.

Self-review only; no print.

### Known limitations
- The earlier note "rebuilding a teddy set takes about 6 s" (Cookie Cutter Studio phase) predates 1.1.1, which builds exact solids only when needed; the numbers above are the current ones.
- Still no incremental rebuild: any stamp edit rebuilds its cutter.

## 1.1.4b: 5° debossing draft (2026-12-10)

| Check | Result |
|---|---|
| typecheck, lint | clean |
| `npm test` | 39 files, 381 tests pass (new: 0.5 mm top + 5° over 3 mm = 1.02493 mm ≥ 1.0 at the wall foot; embossing stays 3°; mode switch swaps 5° ↔ 3° when untouched) |
| Playwright, full suite (Edge) | 38 passed |
| `npm run validate` | FreeCAD 77/77, catalog 45/45, Bambu export 84/84 (real slicing). The first run failed 4 cases because the validator's strip fixture still expected 3°; it now expects 5° from the spec numbers, and FreeCAD measured the strip's foot 1.52406 mm at 0.005 mm above the backing (expected 1 + 2·2.995·tan 5° = 1.52406) |
| Goat (0.5 mm minimum, 5°), Node | debossing keeps 68 % of the full taper + fillet (area-weighted; 3° with the 1.0 mm minimum: 54 %); embossing 53 % |
| Foot with 0.6 mm fillet, 0.5 mm top, 3 mm | 2.125 mm at 5° (1.953 at 3°) |

Self-review only; no print.

## 1.1.4: 0.5 mm minimum raised top width (2026-12-10)

| Check | Result |
|---|---|
| typecheck, lint | clean |
| `npm test` | 39 files, 379 tests pass (new: defaults 0.5 mm in stampDefaults, contourDefaults and new text; another value accepted) |
| Playwright import, cookie, text (Edge) | 9 passed. Updated: teddy SVG is no longer thickened at 0.5 mm (asserted), the test sets 1 mm to exercise thickening; teddy PNG at 48.5 mm measures 48.483 (ink traced up to half a pixel, 0.028 mm, inside the footprint; before, thickening grew it past 48.5); Bút Lụa warning reads "thinner than 0.5 mm" |
| `npm run validate` | FreeCAD, catalog and Bambu Studio export (84/84, real slicing) pass |
| Taper arithmetic | 0.5 + 6·tan 3° = 0.81445 mm; 1.0 mm foot needs 4.76° |

Self-review only; no print.

## 1.1.3: smooth thickening and wall feet (2026-12-10)

| Check | Result |
|---|---|
| `npm run typecheck`, `npm run lint` | clean |
| `npm test` | 39 files, 378 tests pass. New: a tapered stroke thickens to within 0.04 mm of the ideal even, round-ended 1.05 mm stroke (0.004 mm² outside that band; step growth alone 0.41 mm²); a tapering line joining a frame keeps every counter and makes no new narrow gap; the wall foot's flare changes by at most the 0.5 slope between neighbours (0.36 mm jump with the smoothing turned off, so the test catches notches). The draft test's kept-draft threshold went from 0.6 to 0.45 (measured 0.475: draft returns gradually around pinched points) |
| Failures found and fixed on the way | the teddy fixture: a new narrow gap at a stroke end, then single-point touches that made the teddy stamp solid invalid (deboss and emboss), then 0.0001 mm² of the drawing lost to grid rounding when separating them; "Happy Birthday Emma" (Bút Lụa): disks closed a letter counter, so thickening was reverted |
| `npm run test:e2e` (import.spec, cookie.spec), Edge 158 | 7 passed after updating one expectation: the thickened teddy now reads 65.07 mm (was 65.2) |
| `npm run validate` | FreeCAD 77/77, catalog 45/45, Bambu Studio export 84/84 (real slicing) |
| Owner's goat PNG, thickening (Node, same session) | 1.1.2: 3.3 s, 4 thin parts left, ledges and lumps; 1.1.3: 2.4–3.7 s, 0 thin parts left, no new narrow gaps, smooth even strokes (2D renders compared by eye) |
| Goat PNG, drafted wall feet (Node, 2D render of base rings) | 1.1.2: V-shaped notches along most outlines; 1.1.3: no notches, smooth dips where details are crowded |
| "Happy Birthday Emma" (Bút Lụa), thickening (Node) | step growth 20.1 s → 6.3 s; same 2 thin parts left, 12 counters kept |
| Goat PNG in the browser (dev server) | import preview shows even widened lines, "narrowest —" (no thin parts); set added, geometry valid. Screenshot detail limited by the narrow pane; the 3D look was judged from the 2D renders |

Self-review only (same agent). The owner's reference 3MF (`Goat_Boy_Plate.3mf`) was rendered for comparison: its smoothness comes from even-width strokes with round ends, which this change now produces; its simplified line work is a different drawing, not reproduced.

## 1.1.2: picture stamp speed (2026-12-10)

| Check | Result |
|---|---|
| `npm run typecheck`, `npm run lint` | clean |
| `npm test` | 39 files, 375 tests pass. New: crossing check matches a brute-force check on random segments; drafting an outline that touches itself stops after ≤ 20 repair rounds (was 40). A first run failed the teddy fixture's "no new narrow gap" check when the search tolerance was raised to 0.02 mm; that change was reverted |
| `npm run test:e2e` (import.spec, cookie.spec), Edge 158 | 7 passed after updating one expectation: the thickened teddy now reads 65.2 mm, not 65.1 mm (bigger growth step) |
| `npm run validate` | FreeCAD 77/77, catalog 45/45, Bambu Studio export 84/84 (real slicing) |
| Goat PNG stamp, 2D stamp build (Node, plugged in) | over 70 s → 5.0 s (repair stop) → 1.95 s (faster crossing check) |
| Goat PNG set, full geometry evaluation (Node) | 3.7 s |
| Goat PNG, browser, before the thickening change | dialog 10 s, "Computing geometry" 3.4 s (was 12 s) |
| Goat PNG thickening (Node, same session, on battery) | 0.05 mm step: 14.7 s; 0.1 mm step: 6.9 s (14 → 9 steps) |
| Goat PNG, browser, on battery (laptop throttled 2–3×) | dialog 16.3 s, "Computing geometry" 7.6 s. The 5 s target was not verified: the final timing has to be repeated on mains power |

Self-review only (same agent).

## 1.1.1: text-stamp speed, layered picture tracing, plate placement, cookie preview, UI (2026-12-10)

| Check | Result |
|---|---|
| `npm run typecheck`, `npm run lint` | clean |
| `npm test` | 38 files, 372 tests pass. New tests: lazy exact solid (same volume, rotated bounds), 3 layered-tracing tests, 3 placement tests. A first run failed 1 test (a thickened teddy region drafted into an invalid solid) after I simplified the whole outline each step; that change was reverted |
| `npm run test:e2e`, Edge 158 | full run: 36 passed, 2 failed, 2 skipped. Both failures came from intended changes: the preview is on by default, and "Use" moved under "More options". Both tests updated; rerun of cookie.spec and import.spec: all passed |
| `npm run validate` | FreeCAD 77/77, catalog 45/45, Bambu Studio export 84/84 (real slicing) |
| Text stamp "Happy Birthday Emma", Bút Lụa, browser | geometry evaluation 1.9 s (before: about 13 s; the exact solid is now built on demand) |
| Thicken "Happy Birthday Emma" (Node) | 32.6 s → 20.1 s |
| Export of that stamp (Node) | 6.1 s plain, 10.7 s thickened; within the 120 s export limit (unchanged path) |
| Owner's goat PNG (browser) | horns trace as outlines with ridges, hooves as outlines with toe lines; set built and placed on the plate |
| Plate placement (browser) | heart, star and goat sets all placed on one A1 plate, at least 5 mm apart; previews in free space or in front of the plate |
| Chrome, WebKit, production build, physical print | not run |

Self-review only (same agent); the visual changes were checked in screenshots, with no independent design review.

## 1.1: interface redesign, Cookie Cutter Studio, cookie preview (2026-12-10)

| Check | Result |
|---|---|
| `npm run typecheck`, `npm run lint` | clean |
| `npm test` | 38 files, 365 tests pass (new: 14 shape-library tests, a cookie-set options test) |
| `npm run test:e2e`, Edge 158 | first full run: 34 passed, 4 failed, 2 skipped. Causes: I had replaced the `__webcad.viewport` test hook (3 tests); buttons with visible labels had a different `aria-label` (axe `label-content-name-mismatch`; fixed, and labels hidden at narrow widths stay accessible); the box-selection test started its drag where the new tool rail sits (test start point moved). Second full run: **38 passed**, 2 skipped (headed-only benchmarks) |
| Studio heart, 90 mm, cutter 15 mm / edge 0.8 (e2e) | no errors; stamp 90 mm wide (±0.05); cutter 106 mm wide (90 + 2 × (1 + 3 + 4)), 15 mm high |
| Cookie preview (e2e) | shown on demand; 3 document nodes and 3 exported meshes with it on (not exported); removed when off |
| Studio gingerbread person, 70 mm (manual, browser) | set built in 3.7 s; cutter 76.2 × 86.0 × 20 mm, as the studio summary estimated |
| `npm run validate` | not rerun for this step (no change to exported geometry or export code) |
| Chrome, WebKit, production build | not run for 1.1 |

Self-review only (same agent); the visual design was checked in screenshots at 1440 × 900 and 800 × 600, not reviewed independently.

## 1.1: reliability fixes and V3 socket and handle (2026-12-10)

### Automated tests
| Check | Result |
|---|---|
| `npm run typecheck`, `npm run lint` | clean |
| `npm test` | 37 files, 350 tests pass |
| `npm run test:e2e`, Edge 158 | first run 35 passed, 1 failed, 2 skipped. The failure was the teddy test, which still expected 1.9 mm under embossed engravings; with the 2.0 mm V3 socket the measured value is 1.5 mm (as designed). Assertion updated; `cookie.spec.ts` rerun: 2 / 2 passed |
| `npm run validate` | exit 0: FreeCAD 77 / 77 (new: the V3 socket's straight part, 40° wall and pin at three heights in debossing, embossing and text stamps; fin handle profile and chamfered mounting face; the 1.0 knob), catalog 45 / 45, Bambu export 84 / 84 with real Bambu Studio 02.09.02.65 slicing. First run: 1 failure, the checker's hard-coded 1.6 mm recess boundary; it now reads the default |
| Chrome, WebKit, production build | not rerun for 1.1 |

### Measured
- Bút Lụa "Hello / World" (40 mm), follow-the-design backing: stamp 2D step 84 s → 2.4 s; whole set 223 s (timed out) → about 9 s. Teddy set: about 7 s in the e2e run.
- V3 design: dimensions measured from the owner's `Hello_World_V3_40deg_Corrected.3mf` by sectioning its meshes. **Not** checked by a physical print.

### Self-review only
These changes were reviewed by the same agent that wrote them, not independently.

## Phase 10 (2026-12-10)

### Automated tests
| Check | Result |
|---|---|
| `npm run lint` (ESLint with module-boundary rules) | clean; a probe file with forbidden cross-package imports was rejected |
| `npm run typecheck` | clean |
| `npm test` | 37 files, 330 tests pass |
| `npm run test:e2e`, Edge 158 | 34 passed, 2 skipped (the headed-only benchmarks) |
| Chrome (Playwright `chrome` channel) | 34 passed, 2 skipped (benchmarks) |
| WebKit (Playwright's Windows build) | first matrix run: 2 failures, both fixed and rerun (below); the rest passed |
| Firefox | **not run**: every launch fails with `spawn UNKNOWN`, and starting Playwright's `firefox.exe` directly gives "Permission denied". Windows policy on this machine blocks it; not worked around. |
| `npm run test:e2e:prod` (production build under the production CSP) | passed, no console errors or CSP violations |
| `npm run validate` | exit 0: FreeCAD 75 / 75, catalog 45 / 45, Bambu export 84 / 84 with real Bambu Studio 02.09.02.65 slicing (STL, STEP and 3MF export compatibility) |
| `npm audit` (production and all) | 0 vulnerabilities |

### Bugs found and fixed in this phase
- WebKit: reloading a tab while another tab's crashed autosave was offered did not reopen the tab's own design (declining could lose it). Fixed in `App.tsx`; regression test in `app.spec.ts` (passes in Edge, Chrome and WebKit).
- WebKit: PNG import failed (no OffscreenCanvas in workers). The page now decodes the image. The render test helper had the same problem.
- WebKit, accessibility: while fonts were loading the font list was an empty listbox holding a plain list item (axe: `aria-required-children`, `listitem`). The message is now outside the list. Edge did not show it because the fonts were already loaded when it scanned.
- WebKit, memory test: the texture count went down in later rounds (the browser released render targets). The test now checks that it never grows, which is what a leak would show.
- Accessibility (all browsers): low contrast of units, status text and library hover text; empty `tree` and `menu` without required children; dialogs did not take focus (Escape only worked after clicking into them).

### Memory (Edge, 6 rounds of 20 new parts, all three render modes, delete all)
| Measure | Round 1 | Round 6 |
|---|---|---|
| GPU geometries (baseline 7) | 9 | 9 (plate, grid, photorealistic ground and screen quad) |
| GPU textures | 10 | 10 |
| Shader programs | 11 | 11 |
| JS heap after forced GC | 15.5 MB | 16.3 MB |
| OCCT WebAssembly heap | 100 MB | 100 MB |
| Kernel cache entries (shapes / meshes) | 20 / 40 | 120 / 240 (bounded at 400 each by eviction) |

### Recovery
A simulated kernel crash restarts the worker, shows a warning and rebuilds the design (volumes exact after the restart); broken JSON, a schema-999 file and foreign JSON are refused with a message and the open design is untouched; a corrupt autosave record does not block startup.

### Startup (production build via `vite preview`, Edge, 3 loads)
| Load | First contentful paint | Kernel ready (navigation start → "Kernel ready") | Transferred |
|---|---|---|---|
| Cold cache | 288 ms | 2.0 s | 553 kB |
| Warm | 88 ms | 1.5 s | 1 kB |
| Warm | 272 ms | 1.6 s | 1 kB |

### Review
Implementation and review were by the same agent (self-review). No independent review of Phase 10 was run.

## Phase 9 (2026-12-10)

### Automated tests
- `npm test`: 37 files, 330 tests passed. New: adaptive tessellation (2: tolerance scales with size within its limits and is stable for tiny size changes; spheres of 4 and 200 mm meshed and their chordal error measured against the exact radius: 4 mm sphere 0.006 mm at tolerance 0.005, 200 mm sphere 0.038 mm at 0.05, both within 2× the tolerance, since OCCT bounds the sag along edges and triangle centres sag up to ~1.7× that), render (4: Bambu product names to finishes, finish values in range, Halton points stratified, sky directions unit length and cosine-weighted with mean z = 0.667).
- `npx playwright test` (Edge): 27 passed, 2 skipped (benchmarks, PERF=1 only). New: render modes: Performance and back to High quality, then Photorealistic with 64 samples: completes, stays at 64 (stops drawing), saves a PNG at the canvas size whose corner is the light studio colour (#e8ebf0 ±2) with more than 60 grey levels; a camera change restarts it; the dark studio background gives #2b2f37 ±2 in the corner; no console errors.
- Typecheck clean. Production build OK (main bundle 1.24 MB, 344 kB gzip; +7 kB gzip for the photorealistic renderer and room environment).
- Checked by hand: a photorealistic render of five primitives (`docs/images/phase9-photoreal.png`).

### Independent validation
- `npm run validate` in full (exports unchanged by this phase, re-run as a regression check): FreeCAD/trimesh fixtures 75/75, catalog 45/45, Bambu Studio round trip 6/6 files load and slice, independent comparison 84/84.
- The rendering checks are automated pixel checks on the saved image (above); the code was written and reviewed by the same agent (self-review).

### Benchmarks (headed Edge, Intel UHD Graphics, 1600 × 900 at pixel ratio 1, `e2e/perf.spec.ts`)
| Objects | Orbit FPS, Performance (triangles) | Orbit FPS, High quality (triangles) | p95 frame, High quality | 256-sample photorealistic image |
|---|---|---|---|---|
| 50 | 60.1 (49 k) | 60.1 (298 k) | 16.9 ms | 4.6 s |
| 200 | 60.0 (196 k) | 60.1 (1.19 M) | 16.9 ms | 4.7 s |
| 500 | 60.1 (490 k) | 55.8 (2.98 M) | 33.3 ms | 5.1 s |

The display refreshes at 60 Hz, so 60 FPS is the ceiling. Spec targets (60 FPS navigation, at least 30 FPS for moderately complex projects) are met on this machine up to 500 objects. Small primitives now get finer meshes than in Phase 8 (20 mm parts: tolerance 0.006 instead of 0.02 mm), which is why High quality has about 6× the triangles of Performance. The adaptive resolution did not trigger (pixel ratio 1 on this machine).

## Phase 8 (2026-12-10)

### Automated tests
- `npm test`: 35 files, 324 tests passed. New: sketch solver and profiles (15: dimensioned rectangle solved exactly and fully constrained; free degrees of freedom counted and free geometry kept in place; dimension change followed; conflicts named and refused; redundant constraints found; circle tangent to both sides of a 60° wedge at distance 10 from the apex; drag holding constraints; invalid sketches and the size limit refused; 100 rectangles in < 2 s; exact areas of a rectangle with a hole, a slot and nested islands; open lines, branches, overlaps and construction geometry; coincident joins), document schema 7 (5: migration, sketch/loft/sweep round trip and undo, invalid values refused, feature history edit/suppress/reorder/delete with undo, malformed feature lists in files refused), kernel geometry (15, all against closed-form values: plate with a round hole, symmetric extrusion, drafted square and cylinder frustums and a drafted plate with a hole, revolved tube full and quarter turn, open and axis-crossing sketches refused, ruled lofts circle→circle and square→square, sweeps along a line and a quarter arc, fillet of vertical edges, chamfer of top edges only, shells open and closed, linear and circular patterns, features in order with suppression, a fillet too large reported by feature number, evaluator geometry keys with features and suppression, exact properties and minimum distance).
- `npx playwright test` (Edge): 26 passed, 1 skipped (perf, PERF=1 only). New (3): draw a rectangle in the sketch editor, fix a corner, dimension an edge to 42.5 mm, a conflicting constraint refused with a message, extrude 7.5 mm (exact 42.5 × 20 × 7.5 mm, volume exact), 3° draft from the properties panel (frustum volume); box with fillet, pattern, suppress, reorder, a too-large fillet reported and undone, save and reopen keeps the history, delete; default ruled loft and a revolved tube from the dialog (exact volumes), minimum distance 25 mm between them, and the ruler tool between two opposite faces (180°, 30 mm along the normal).
- Typecheck clean. Production build OK (main bundle 1.21 MB, 338 kB gzip; the sketch editor is part of it). No lint script, so lint was not run.
- Checked by hand in the browser: a default loft added from the dialog (30 × 30 × 20 mm, 10.5 cm³ shown), then Modify → Shell; the history panel shows the step and the part updates.

### Independent validation
- FreeCAD (STEP) and trimesh (STL) on 11 Phase 8 parts exported through the app's export path, against closed-form volumes and bounds computed in the generator (not the kernel): plate with a hole (1000 − 25π)·7.5 mm³; 5° drafted square and cylinder frustums; revolved tube π(10² − 8²)·30; lofted cone; quarter torus sweep π·3²·(π·20/2); fillet r2 on vertical edges 8000 − 4(4 − π)·20; chamfer 1 mm on top edges 8000 − 40 + 4/3; shell 2 mm open top 3392; overlapping linear pattern 20000; circular pattern cross 432: 22/22 passed (volume to 1e-5 relative for STEP and planar STL, 1e-3 for curved STL; bounds to 0.01 mm; one valid closed solid each).
- `npm run validate` in full: fixtures 75/75, catalog 45/45, Bambu Studio export round trip (6 files load and slice) and the independent comparison 84/84.
- Not independent: the code was written and reviewed by the same agent (self-review). The FreeCAD checks and closed-form expectations are the independent part.

### Performance (Node, same machine)
| Operation | Time |
|---|---|
| Solve 1 / 10 / 25 / 50 rectangles (5 to 250 constraints) | 0.2 / 2.4 / 4.9 / 13.4 ms |
| Drag a point in 50 rectangles | 20.9 ms per step |
| Solve at the limit (600 points, 750 constraints) | 258 ms |
| Extrude plate with hole / revolve tube / loft / sweep | 1.1 / 0.9 / 1.5 / 1.1 ms |
| Plate with hole with 3° draft (ruled-loft path) | 23.4 ms |
| Fillet all 12 box edges / shell | 23.7 / 9.2 ms |
| Linear pattern of 20 cylinders / circular pattern of 12 overlapping bars | 90.5 / 175.5 ms |

## Phase 7 (2026-12-10)

### Automated tests
- `npm test`: 32 files, 289 tests passed. New: catalog presets (4: parent → include → own order, unknown and self-inheriting presets refused, bundled A1/X2D/PLA presets resolve, generic preset choice for custom filaments), bambu3mf project (6: Bambu plate grid for 1–5 plates; parts at their plate positions with printer, process and filament presets; no-filament fallback with warning; custom filament on Generic PETG with its own temperatures, density and bed temperature on filament 2; a part on no plate refused; prime tower clear of the parts and an unshared plan refused), prime tower placement (4), printopt shared layering (2: one range list cut at each part with every boundary kept, the other plate unchanged; prime tower plates found only with two filaments and two parts).
- `npx playwright test` (Edge): 23 passed, 1 skipped (perf, PERF=1 only). New: Bambu export dialog: blocked with nothing to export and with a part off the plates (message names it), then a cross cookie set with Bambu PLA Basic and a custom PETG downloads a .3mf whose configuration, colours, temperatures, ranges and extruder assignment are checked; the file is saved for the Bambu Studio check below.
- Typecheck clean. Production build OK: Bambu presets chunk 2.43 MB (171 kB gzip, loaded only by the export worker), export worker 32 kB. The repo has no lint script, so lint was not run.
- Checked by hand in the browser: the dialog with the Bánh quy project on the X2D 0.2 (blocked by the heart stamp whose backing is too small, with the message; after hiding that part, a 767 kB file with 6 objects and 14 height ranges downloaded).

### Independent validation (real Bambu Studio 02.09.02.65 command line)
- Configuration against Bambu Studio's own merge of the same preset files: X2D 0.2 453/453 shared keys equal; A1 0.2 449 equal and 3 different, all acceleration limits that Bambu's CLI lowers only when building from loose files (I-24); in the re-saved export Bambu Studio keeps ours (G-code `M201 X12000 Y12000`).
- Round trip (`tools/bambu/check-export.ts`): teddy cookie sets built as the app builds them (3 filaments: Bambu PLA Basic, Bambu PETG HF, a custom PLA), exported, then loaded, sliced and saved by Bambu Studio. All 6 files load and slice every plate:

| Case | Plates | File | Build (Node) | Bambu Studio |
|---|---|---|---|---|
| A1 0.2, Intelligent, cutter alone on plate 2 | 2 | 1133 kB, 100 340 triangles, 9 ranges | 413 ms | Success, 2 plates sliced (175 + 217 min) |
| X2D 0.2, Intelligent | 2 | 1134 kB | 349 ms | Success, 2 plates (162 + 142 min) |
| X2D 0.4, Maximum Detail | 2 | 1134 kB | 310 ms | Success, 2 plates (101 + 105 min) |
| A1 0.2, Intelligent, PLA stamp + PETG handle on plate 1 | 2 | 1133 kB, 12 shared ranges | 297 ms | Success, 2 plates (plate 1: 224 min, prime tower) |
| X2D 0.2, same two-filament plate | 2 | 1134 kB | 362 ms | Success, 2 plates (plate 1: 225 min, prime tower) |
| File downloaded in the browser test (cross set, PLA + custom PETG on one plate, A1 0.2) | 1 | 767 kB | in the browser | Success, 1 plate (269 min) |

- `tools/validate/bambu_export.py` on Bambu's re-saved files vs ours: 84/84 checks passed (per case: objects, names, footprints and heights to 0.01 mm, triangle counts, extruders, per-object settings, plates and their objects, height ranges with their settings, project settings except the keys Bambu owns or drops, filament ids and colours, G-code for every plate, layers at exactly 1.6, 4.0 and 7.0 mm on the stamp).
- Found and fixed with this check: Bambu refuses a two-filament plate whose parts have different layer heights (prime tower rule), and its fallback tower position runs off the plate; both are now handled (BAMBU_COMPATIBILITY.md).
- Phase 6 timings re-run with the corrected preset order (`tools/printopt/compare.ts`): A1 0.2 Max Speed 248.8, Balanced 274.6, Intelligent 322.7, Max Detail 441.8 min (were 241.2 / 263.9 / 306.2 / 423.7); X2D 0.2 261.9 / 284.8 / 298.2 / 353.0; X2D 0.4 54.4 / 62.8 / 77.9 / 199.0 (within 0.6 min of Phase 6). Layer heights, wall speeds and Z checks unchanged. Intelligent still takes 27% (A1 0.2), 16% (X2D 0.2) and 61% (X2D 0.4) less time than Maximum Detail.
- `npm run validate`: FreeCAD and trimesh fixtures 53/53, catalog 45/45, Bambu export round trip 8/8 passes and independent check 84/84.

### Performance
| Measurement | Result |
|---|---|
| Build the project file (teddy set, 3 parts, 100 340 triangles, 1.1 MB) in Node | 297–428 ms over two runs |
| Load the Bambu presets (first export only) | 171 kB gzip download |

### Limitations
- Validation used Bambu Studio's command line only; the GUI was not opened on an export. No thumbnails are written.
- Two filaments on one plate cost purge and time: the A1 two-filament plate used 41 g of PLA for 10 g of parts (flushing), and shared layer heights can make a part print finer than it needs. Separate plates avoid both; the app does not suggest this automatically yet.
- The bundled Bambu preset files are AGPL-3.0 data (THIRD_PARTY_LICENSES); whether distributing them needs AGPL treatment is open for the owner.
- The prime tower reserve (60 × 60 mm) is larger than the towers measured (44–51 mm); a crowded plate may be refused where Bambu Studio would have fitted the tower.
- No physical print was made.

## Phase 6 (2026-12-10)

### Automated tests
- `npm test`: 29 files, 273 tests passed. New: printopt (8: deboss, emboss, cutter and handle regions with defaults and non-default sizes; rotated stamp; Intelligent on A1 0.2 picks "0.12mm Draft" with "0.06mm High Quality" detail and boundaries exact to 1e-7; X2D 0.4 with its nozzle plan; X2D 0.2 + 0.4 refused; the uniform strategies; Custom and its machine-range error), bambu3mf (5: weld closes a cube and drops collapsed triangles; file layout, per-object settings, plates, height ranges, project config, escaping; no range file without ranges; six invalid-input errors), document schema 6 (2: default and migration 5 → 6; custom strategy, undo, round-trip, invalid values and files refused), stamp regression (overlapping artwork builds, deboss and emboss).
- `npx playwright test` (Edge): 22 passed, 1 skipped (perf test runs only with PERF=1). New: Optimise tab with a cross stamp (two overlapping bars): Intelligent default, stamp ranges 0–1.6 / 4–7 mm with 60 mm/s detail walls, cutter blade range, Maximum Detail with resolution 0.004, Custom with 0.05 mm precision layers and a refused 0.3 mm structural layer, strategy saved in the document.
- Typecheck clean. Production build OK (catalog chunk 563 kB, 28 kB gzip, now with process presets). The repo has no lint script, so lint was not run.
- Checked by hand in the browser: the Optimise tab with the Bánh quy and cross sets on the X2D 0.2 (plan per part, nozzle table and message), strategy chip on the plate bar.

### Independent validation
- Real Bambu Studio 02.09.02.62 command line (`tools/printopt/compare.ts`): the teddy cookie set (thickened, defaults) exported per strategy with `bambu3mf` and sliced; every file loaded and sliced without error. Times and filament are Bambu Studio's own estimates; layer heights, Z values and outer-wall feed rates read from the G-code.

| Printer | Strategy | Base preset | Time (min) | Filament (g) | Stamp detail layer | Detail outer wall (mm/s) | Stamp backing layer / wall (mm/s) | Layers on 1.6 / 4.0 / 7.0 mm |
|---|---|---|---|---|---|---|---|---|
| A1 0.2 | Max Speed | 0.14mm Extra Draft | 241.2 | 26.39 | 0.14 | 75 | 0.14 / 75 | no |
| A1 0.2 | Balanced | 0.10mm Standard | 263.9 | 25.56 | 0.10 | 101 | 0.10 / 101 | yes |
| A1 0.2 | **Intelligent** | 0.12mm Draft | 306.2 | 25.87 | 0.06 | 60 | 0.116 / 89 | yes |
| A1 0.2 | Max Detail | 0.06mm High Quality | 423.7 | 25.51 | 0.06 | 60 | 0.06 / 60 | yes |
| X2D 0.2 | Max Speed | 0.12mm Balanced Quality | 262.5 | 25.81 | 0.12 | 86 | 0.12 / 86 | no |
| X2D 0.2 | Balanced | 0.10mm Standard | 285.3 | 25.76 | 0.10 | 100 | 0.10 / 100 | yes |
| X2D 0.2 | **Intelligent** | 0.12mm Balanced Quality | 298.8 | 25.84 | 0.079 | 60 | 0.116 / 77 | yes |
| X2D 0.2 | Max Detail | 0.08mm High Quality | 353.6 | 25.59 | 0.08 | 60 | 0.08 / 60 | no |
| X2D 0.4 | Max Speed | 0.24mm Standard | 55.0 | 27.83 | 0.24 | 200 | 0.24 / 200 | no |
| X2D 0.4 | Balanced | 0.20mm Standard | 63.4 | 27.64 | 0.20 | 200 | 0.20 / 200 | yes |
| X2D 0.4 | **Intelligent** | 0.24mm Standard | 78.5 | 27.67 | 0.12 | 60 | 0.22 / 69 | yes |
| X2D 0.4 | Max Detail | 0.08mm High Quality | 199.6 | 28.32 | 0.08 | 60 | 0.08 / 60 | no |

  Intelligent prints the detail with the same layers and wall speed as Maximum Detail (A1: 0.06 mm, 60 mm/s) in 28% less time on the A1 0.2, 15% less on the X2D 0.2 and 61% less on the X2D 0.4. It is slower than Balanced, which prints the detail with coarser layers and faster walls. G-code size: A1 Max Detail 51.9 MB vs Intelligent 18.8 MB. Print quality was not compared: no physical prints were made.
- `tools/validate/catalog.py` with the 265 process presets: 45/45 passed (new: preset list, 10 600 preset values).
- `npm run validate`: FreeCAD and trimesh fixtures 53/53 passed (no geometry regressions), catalog 45/45 passed.

### Performance (Node 26, this machine)
| Measurement | Result |
|---|---|
| Plan for 1 / 10 / 50 cookie sets (3 / 30 / 150 parts), Intelligent | 0.07 / 0.25 / 0.70 ms (median of 7) |
| Cross stamp with overlapping artwork (was: never finished, stopped at 300 s) | 0.55 s for stamp, cutter and handle |

### Limitations
- The plan is shown in the app but is written into a Bambu project only by the comparison tool; the in-app export is Phase 7.
- Mixed 0.2 + 0.4 mm nozzles on the X2D: not possible in Bambu Studio 02.09; the plan uses the fitted size and offers alternatives.
- One strategy per project. Parts that are not upright get one fast region. Regions come from parameters, not from analysing arbitrary meshes, so imported solids are treated as all-structural and profiles as all-detail.
- Times are slicer estimates; no physical print has been made, so quality claims rest on the slicer settings only.
- Self-review only for this phase; no independent code review.

## Phase 5 (2026-12-10)

### Automated tests
- `npm test`: 27 files, 257 tests passed (181 s). New: catalog (12: versioned printer list, A1 and X2D facts, PLA/PETG products with colours and no support materials, A1 0.2 accepted with its preset, X2D 0.2 + 0.4 refused with both alternatives, X2D 0.2 + 0.2 accepted, warning where Bambu Studio lists mixed-nozzle rules, unknown sizes/flows/materials/plates, filament preset lookup, carbon-fibre PLA refused on the A1 0.2 stainless nozzle, plate warnings, custom filaments against printer limits), plates (8: plate layout and printer coordinates, X2D shared area, placement codes, nine 60 mm parts on one A1 plate and the tenth on a new one, single set centred, locked parts and excluded zones kept clear with too-large and no-room parts reported separately, two-filament prints inside the shared X2D area, 200 seeded random parts with no overlap in under 2 s), document schema 5 (6: defaults, migration 4 → 5, filament commands and undo, invalid data refused, plate commands, hostile files), persistence (2: saved printers and custom filaments, invalid records refused).
- `npm run test:e2e` (Edge): 21 passed, 1 skipped (perf test runs only with PERF=1). New `printing.spec.ts` (2): A1 0.2 default; X2D 0.2 + 0.4 refused, "use 0.2 mm on every nozzle" applied; saved printer survives reload; PLA Basic Jade White, PETG HF and a custom filament added; filament assigned in the inspector; six 100 mm boxes arranged onto two A1 plates (4 + 2); removing a plate with parts refused; switching to the A1 mini keeps parts on their plates and reports the misfits, arranging again uses six plates, one undo restores two.
- Typecheck clean. Production build: the catalog is a separate chunk loaded when needed (202 kB, 17 kB gzip).
- Also checked by hand in the browser: the Printer, Filaments and Plates tabs, the X2D refusal and its alternatives, filament colours on parts in the viewport, Arrange and the placement messages.

### Independent validation
- `tools/validate/catalog.py` (own profile resolver, written separately from the extractor) against the installed Bambu Studio 02.09 (profiles 02.09.00.89): 43/43 passed: profile version; the list of 16 printers; for each printer its presets, layer heights, max speed, nozzle diameters per extruder (no preset mixes sizes), build area and height, extruder count and each extruder's area, and the mixed-nozzle flag against `multi_nozzle_rules.json`; the list of 24 PLA/PETG products; for each its presets, compatible printers, max flow, nozzle temperature, density and every colour's name and hex.
- `npm run validate` (FreeCAD fixtures plus the catalog check): FreeCAD and trimesh fixtures 53/53 passed (no geometry regressions), catalog 43/43 passed.

### Performance (Node 26, this machine)
| Measurement | Result |
|---|---|
| Catalog file | 312 kB, 19 kB gzip; JSON parse 1.0 ms |
| Setup + compatible filament check | 0.02 ms |
| Arrange 10 / 50 / 200 / 500 parts (A1 plate) | 0.1 / 0.6 / 2.1 / 4.1 ms (median of 5) |

### Limitations
- Arrangement uses each part's exact bounding box and does not rotate parts, so irregular shapes are packed less tightly than they could be.
- Mixed nozzle sizes: refused on every printer whose presets do not mix sizes (all of them in Bambu Studio 02.09). Printers listed in `multi_nozzle_rules.json` (H2D, H2D Pro, H3C, P3C) are allowed with a warning that this was not verified by slicing; Phase 7 slices for real.
- Nozzle materials are recorded only for the A1 (stainless steel, hardened steel optional) and the X2D (hardened steel); for other printers all materials are allowed. The A1's maximum bed temperature is not in Bambu Studio's files, so bed temperature is not checked on the A1.
- Four build plate types (Cool, Engineering, Smooth PEI / High Temp, Textured PEI).
- Catalog licensing: the facts come from Bambu Studio's AGPL-3.0 profile files. Before distributing the app, the owner should decide whether that needs AGPL treatment or a different source.
- Self-review only for this phase; no independent code review.

## Phase 4 (2026-12-10)

### Automated tests
- `npm test`: 23 files, 229 tests passed (198 s). New: typography layout (11: cap height from OS/2 and from "H", NFC = NFD shaping, missing glyphs, spacing, alignment, multi-line, bold, slant, arc/circle/ellipse with area kept within 1 %, curve overlap), backing shapes (7: exact bounding boxes, minimal fit, too-small error with the minimum, recess growth, connected automatic backing, cloud asymmetry), document schema 4 (6: defaults, add/edit/undo/round trip, invalid text refused, text stamp edit and backing validation, migration 3 → 4, hostile file), kernel text (4: Bút Lụa stamp on the automatic backing with cutter and handle; every one of 9 shapes around "Việt" with recess and cutter; too-small manual size refused with the minimum, then built at the minimum; extruded text volume = outline area × height).
- `npm run test:e2e` (Edge): 19 passed, 1 skipped (the perf test runs only with PERF=1). New `text.spec.ts` (2): Bút Lụa preview and thin-stroke options, text stamp 7 mm with cutter, heart backing, manual 30 mm refused with "Smallest heart…", "Use it" builds, text edited in place; font imported straight after opening the dialog (regression for the dropped-message bug), arc 3D text at 8 mm capitals, project file holds the font id but no font data, extrusion edit.
- `npm run typecheck`: clean. Production build (`vite build`): HarfBuzz wasm bundled (444 kB, 183 kB gzip); the text dialog works from the built files (checked in the browser).

### Independent validation (`npm run validate`: FreeCAD 26.3, trimesh)
53/53 passed (8 new). Expected values are the user's dimensions, not kernel output.

| Case | Measured |
|---|---|
| DejaVu "H", capitals 10 mm, extruded 2 mm | STEP bounds Y −5.0 … 5.0 = 10.0 mm, Z 2.0; valid, 1 solid; STL watertight |
| Bút Lụa "Bánh quy" stamp on a manual 70 × 30 mm pill | STEP X −35.2788 … 34.7212 = 70.0, Y −18.0767 … 11.9233 = 30.0, Z 7.0; sections: backing 70 × 30 at 3.995, recess 15.5 × 15.5 at 1.595, nothing above 7.0; valid, 1 solid |
| Its cutter | 86 × 46 × 20 (70 + 2·1 clearance + 2·7 lip); valid, 1 solid |
| "Chúc mừng" on an arc, circle backing fitted automatically | valid single solid, 53.81 mm circle, 7.0 tall; STL watertight |

### Performance (Node 26, this machine)
| Measure | Result (median of 5) |
|---|---|
| Load a font (HarfBuzz) | Bút Lụa 6.5 ms, DejaVu 3.5 ms |
| Shape and outline "Bánh quy" / "Chúc mừng sinh nhật" / three lines | Bút Lụa 6 / 5 / 7 ms; DejaVu 1 / 1 / 2 ms; on an arc ≤ 18 ms |
| Outline + stroke check (what Apply waits for) | Bút Lụa 142 / 376 / 500 ms; DejaVu 83 / 338 / 310 ms (measured while the unit suite was running) |
| Opt-in thickening of "Bánh quy" (Bút Lụa) | about 5 s idle (15 s before the 0.1 mm text step); 8–11 s while browser tests ran |
| Browser, open the text dialog → checked preview | 274–299 ms shown in the dialog (dev and production builds) |
| Kernel, Bút Lụa stamp on a pill / circle | stamp 1.3–1.5 s, cutter 0.6 s, handle 0.3 s; STEP export 3 s (31–33 MB, many planar facets) |
| UI thread | shaping, checks and thickening run in the text worker; a superseded check is stopped by restarting the worker |

### Manual checks
- Browser (self-review, not independent): text stamp, heart backing, manual size too small → options → fixed, edit text, 3D text on an arc, font import, font list previews, production build.
- Vietnamese test sheet `docs/test-sheets/but-lua-vietnamese.png`: looked right to Claude; the owner looked at it and found it fine (2026-12-10).

### Known limitations
- Bút Lụa's hairlines are about 0.3 mm at 10 mm capitals, well under the 1 mm minimum stroke. The app warns and suggests about 32 mm capitals; thickening is opt-in because it fills script letters in. No physical print has tested how thin strokes press.
- Pointed accent tips (for example DejaVu's acute accents) are reported as very thin strokes (down to about 0.05 mm), which overstates the problem; the suggested capital height is hidden when it would exceed 500 mm.
- Thickening text takes seconds (background, cancellable); no progress percentage.
- One text block per text stamp; several lines are supported, mixed fonts or sizes in one block are not.
- Text cannot be resized with the gizmo (the capital height is the size); shaped stamps resize their backing with it.
- STEP exports of text stamps are large (about 30 MB) because every flattened curve segment is a planar face.
- WOFF/WOFF2 imports are refused (HarfBuzz reads TTF/OTF only); variable-font axes are not exposed.
- A project whose user font is not installed keeps building from the stored outlines; editing its text needs the font.

### Code review (self-review by Claude, not independent)
Checked: migration 3 → 4 and validation of every new field; commands keep state unchanged on errors; resize rules; the automatic backing is now connected (behaviour change, recorded in the changelog); the backing-fit error path returns no solids; worker cancellation and the ready handshake; font data never reaches project files. Found and fixed: inaccurate option text ("the warning stays on the part" was not true for stamps), a misleading size readout on failed stamps, the offset change that hung OCCT.

## Phase 3 (2026-12-10)

### Automated tests
- `npm test`: 19 files, 201 tests passed. New: draft (4: includes the 1 mm → 1.31445 mm regression), stamp (12: deboss and emboss defaults, non-default sizes, recess placement and "no room", 1.9 mm remaining, too-thin refusal, teddy deboss and emboss valid, display mesh area and volume equal to the B-rep), cutter (6: every default measured on sections), handle (3), cookie set through the evaluator rebuilt three times with meshing (1), document schema 3 and cookie commands (6).
- `npm run test:e2e` (Edge): 17 passed. New `cookie.spec.ts`: teddy SVG → stamp 7 mm, cutter 20 mm (clearance 1.0–1.01), handle, no overlaps; emboss 6.5 mm with ≥ 1.9 mm remaining; 5.5 mm backing refused with "1.2 mm" shown; undo; cutter section view and height edit to 15 mm. 10 consecutive passes after the race fix (one failure in 12 runs before it, message not captured).
- `npm run typecheck`: clean. (There is no lint script.)

### Independent validation (`npm run validate`: FreeCAD 26.3 sections and solids, trimesh STL)
45/45 passed (12 new). Expected values are closed-form formulas in the generator, not kernel output. Sizes are bounding boxes of the contours in a horizontal section of the exported STEP solid.

| Case | Measured in FreeCAD |
|---|---|
| Debossing stamp, 1 × 30 mm strip | total height 7.0; top 1.00052 at z = 6.995 (formula 1.00052); base 1.31392 at z = 4.005 (formula 1.31392, i.e. 1.31445 at z = 4); backing top at 4.0; recess 15.5 × 15.5 from 0 to 1.6; volume within 3.3e-5 of the formula; valid, 1 solid |
| Cutter around that stamp | inner wall the same size at z = 0.5, 3, 10, 19.995 (vertical); clearance 1.005 per side; edge 1.0 at the top; wall 3.0 at 3 mm; taper 2.176 at 10 mm (formula 2.176); lip 7.0; height 20.0 |
| Handle | base 15 × 15, 1.5 thick; stem 10; grip 24; height 26.5 |
| Embossing stamp, 20 mm square | height 6.5; engraving opening 20.3139 (3° draft), floor 20.0005 = artwork at 3.5; depth 3.0; recess 1.6 deep; 1.9 mm between them; volume within 2.8e-5 |
| Teddy stamp / cutter (defaults) | valid closed single solids, 7.0 and 20.0 mm tall; STL watertight, consistent winding, no degenerate triangles |

Validator self-test extended: a wrong size, a wrong section size and a wrong contour count are each rejected (FreeCAD-made box).

### Performance
| Measure | Result |
|---|---|
| Edge, add the teddy cookie set (stamp 25.7k faces, cutter 13.6k, handle) until all results are shown | 6061, 9269, 6800, 6519, 6060, 6238, 6096, 5856, 5723, 8160 ms (median 6.2 s); 12.9 s before the face-mesh change |
| Node, evaluator: whole set 5.6 s; cutter-only edit 1.4 s | |
| Node, stamp: compose 1.2 s, OCCT build 2.7 s; cutter: compose 0.25 s, build 1.6 s | |
| UI thread | geometry runs in the kernel worker; no new UI-thread work |

### Manual checks (self-review, not independent)
- Screenshots `apps/web/test-results/cookie-stamp.png` and `cookie-cutter.png`: the three parts side by side, the stamp's reduced-draft note, the cutter's tight-corner note and cross-section.

### Known limitations
- Rebuilding a teddy set takes about 6 s and any stamp edit rebuilds its cutter; no incremental rebuild.
- The cutter follows the outer outline only; inner cutters for holes in the design are not made yet (reported on the cutter).
- In tight inside corners the cutting edge is thicker than 1.0 mm (reported); the inner wall is never changed.
- The root fillet uses one radius; where room is short the whole flare is scaled (walls steeper, reported), not just the fillet.
- The backing is not enlarged to make room for the recess; when the recess cannot fit it is left out with a warning.
- Embossing stamps print engraved face up with the recess bridged on the plate side; slicer evidence for this choice comes with the Bambu Studio work in Phase 7.
- Contour simplification (1 µm) moves the blade's outer faces by up to 0.001 mm (measured edge 0.9992 mm in a kernel test), inside the ±0.01 mm tolerance.
- Exports of faceted parts still go through OCCT tessellation; the earlier OCCT crash was traced to leaked wrappers and sub-micron edges, both fixed, but very large designs have not been tested.

### Code review (self-review by Claude, not independent)
Checked: face-id use of the new display mesh (nothing depends on OCCT face order; comment corrected), volume of multi-solid parts (sum over all faces), memory release in the faceted builder, leftover debug code. Found and fixed: the end-to-end test could read results from before an edit reached the document (intermittent failure), and its clearance bound did not match the new 0.005 mm offset.

## Phase 2 (2026-12-10)

### Automated tests
- `npm test`: 13 files, 167 tests passed (contours 49, document 54, kernel incl. 3 outline tests, persistence, io, core).
- `npm run test:e2e` (Edge): 16 passed, including 3 new import tests: SVG at 65 mm to an exact solid; PNG at a non-default 48.5 mm and 2.25 mm extrusion, then height edit and undo; a broken file refused with a readable message.
- `npm run typecheck`: clean.

### Independent validation (`npm run validate`: shapely 2.2.0, trimesh, FreeCAD 26.3)
33/33 passed. New cases:

| Case | Result |
|---|---|
| teddy SVG detail | valid, disjoint, oriented; 45.4051 × 65.0000 mm; 11 regions, 14 holes |
| teddy SVG silhouette | 1 region, 0 holes, 65.0000 mm |
| teddy PNG silhouette | 65.0000 mm; IoU with the SVG silhouette ≥ 0.995 |
| teddy PNG detail | 64.9775 mm (ink traced at a luminance threshold; within half a source pixel of the footprint); IoU with the SVG ink ≥ 0.97 |
| teddy thickened (1 mm min, 0.6 mm gap) | contains the original (1 µm tolerance), 11 regions (no merges), one owner per detail, 14 holes (unchanged), every counter open, spacing between details never reduced; thin area 385.6 → 2.8 mm² |
| teddy outline h3 STL / STEP | 11 bodies, watertight/valid; volume equals shapely area × 3 mm within 1e-5; bounds ±0.01 mm |

The first run of these checks failed and found two real thickening defects: growth sealed six narrow open spaces and three counter corners into new holes. Both are fixed (see CHANGELOG) and have regression tests in `packages/contours/test/teddy.test.ts`. The checker's original-containment test was also changed to a 1 µm tolerance: GEOS and Clipper2 round coincident edges differently (91 slivers about 0.00002 mm wide).

### Performance (Edge, dev build, teddy fixture, 3 runs each)
| Measure | Result |
|---|---|
| SVG: import + thicken + analysis in the worker | 1652 / 2141 / 2787 ms (thicken 1.4–2.3 s) |
| PNG 800 × 880: trace + thicken + analysis | 1848 / 1895 / 2035 ms |
| Longest UI-thread stall while the worker runs | 11–12 ms (one 51 ms outlier) |
| Kernel: add the 11-solid outline, evaluate | 1245 ms |
| Kernel: change outline height | 833 ms |
| Node (vitest): SVG import 120 ms, PNG trace 206 ms, width analysis 201 ms, thicken 1433 ms | |

### Manual checks (self-review, not independent)
- Import screen opened in the browser pane; side-by-side preview, legend, issues and alternatives render (screenshot `apps/web/test-results/import-svg.png`).

### Known limitations
- The teddy keeps 6 thin parts after thickening (pointed tips and short strokes boxed in by neighbours); they are shown in red with alternatives, not forced.
- Outline height edits rebuild the whole extrusion (0.8 s for the teddy); no incremental rebuild.
- Background, threshold, smoothing, invert, noise, minimum gap and extra-outline controls are covered by unit tests of the underlying functions, not by end-to-end tests.
- SVG text, embedded images, clip paths and gradients are reported as unsupported (gradients are treated as solid), not converted.
- Thickening can enlarge the outer size (teddy 65.00 → 65.10 mm); this is reported, not prevented. Shrinking to compensate would change the user's requested size another way, so it is left to the user.
- Self-intersecting outlines in a hand-edited project file pass document validation; the kernel then reports that object as an error instead of building it.

### Code review (self-review by Claude, not independent; Codex was at its usage limit and the owner asked Claude to review instead, 2026-12-09)
Read thicken.ts, the SVG parser's limits, the worker and client, the import screen, the profile node, migration and kernel build. Findings, all fixed with regression tests:
1. Major: `extraHoles` assigned a hole to the first original counter holding most of it, so an island's counter inside another counter could be filled; the safety check then reverted all thickening. Regression: `thicken.test.ts` "keeps the counter of an island…" (fails before the fix in one of its two region orders).
2. Major: thickening enlarged the outer size silently. Now reported (`thicken-size`) and shown in the import summary. Regression: unit test plus e2e (summary shows 65.1 mm and the message).
3. Minor: silhouette mode showed width warnings and alternatives for the ink. Regression: e2e selects the silhouette (exactly 65 mm, no width warnings).
Checked with no change needed: SVG nesting depth (256), `<use>` depth (16) and expansion limits, entity refusal; stale-result handling in the client; profile hostile-file limits and migration.
After the fixes: `npm test` 169 passed; `npm run test:e2e` 16 passed; `npm run validate` 33/33.

## Phase 1 (2026-12-09)

### Automated tests

Run after the first review's fixes (see the second review below for the final numbers):

| Suite | Command | Result |
|---|---|---|
| Unit + geometry (Vitest) | `npm test` | **88 / 88 passed** (document 15 + 27 review regressions, kernel primitives 28, kernel evaluator 8 + 7 review regressions, expression parser 3) |
| Typecheck | `npm run typecheck` | clean |
| Lint | `npm run lint` | **not available**: no lint script or linter is configured yet (gap against AGENTS.md) |
| End-to-end (Playwright, Edge) | `npm run test:e2e` | **10 / 10 passed**; 1 skipped (the perf benchmark, opt-in) |

(Before the review fixes: 54 / 54 unit and 8 / 8 end-to-end.)

End-to-end coverage: app loads with a ready kernel and zero console errors; add primitives and edit
dimensions with expressions (invalid input rejected); viewport click, shift-click, Escape, box select;
undo/redo; box with a cylinder hole grouped then exported to STL with the volume within 0.05 % of
20³ − π·5²·20; STEP export header and millimetre units; save then open round-trip; reload reopens the
autosave; a simulated crashed tab (no clean shutdown, stale heartbeat) offers recovery and restores the
last edit; a second tab neither offers recovery for a live tab nor overwrites its autosave; numeric
fields keep full precision, Escape discards a draft, and locking disables dimension fields. Every test
fails on any console error.

### Independent validation (`npm run validate`)

Fixtures are exported through the real export path and checked by a separate Python program
(trimesh 4.7.4) against values computed from formulas, not from the app.

| Check | Result |
|---|---|
| STL: watertight, consistent winding, single body, no degenerate triangles, volume, bounds ±0.01 mm | **13 / 13 passed** (20 mm box, offset 37.5 × 12.25 × 3.1 box with non-default dimensions, cylinder, sphere, torus, cone frustum, rounded box, tube Ø30 wall 2.4, pyramid 24 × 16 × 9, hexagonal prism Ø20, box rotated 90° about Z, mirrored wedge, box − cylinder hole) |
| STEP: re-import in FreeCAD 26.3 (`freecadcmd`), one valid closed solid, volume rel. 1e-5, bounds ±0.01 mm | **13 / 13 passed** (same 13 cases; FreeCAD installed with Khoi's approval on 2026-12-09) |

`npm run validate` total: **26 passed, 0 failed, 0 not run**.

The first STEP run failed the torus on bounds (14.07 mm instead of 13 mm) with an exact volume. The
cause was the checker: FreeCAD's `BoundBox` bounds a torus's control polygon (13 / cos 22.5° = 14.07).
The checker now uses `optimalBoundingBox`, which measures the surfaces; the tolerance was not loosened.

Findings the validator caught during development, all fixed with regression coverage:
- the sphere STL had two degenerate pole triangles and was not watertight; export meshes are now welded
- the torus export produced 191k triangles; export tessellation is now 0.005 mm / 0.1 rad (52,654 triangles)

### Performance (`$env:PERF='1'; npx playwright test perf --headed` in apps/web)

50 mixed primitives (5 of each kind), 1600 × 900 viewport, quality render mode.

| Metric | Before fix | After fix |
|---|---|---|
| Cold evaluation of 50 objects | 908 ms | 536–572 ms |
| Orbit frame time (avg / p95) | 24.9 / 25.5 ms | 24.9 / 25.5 ms (**40 FPS = display refresh**; an idle rAF loop also runs at 40 Hz on this machine, so rendering keeps up with every frame) |
| Triangles drawn | 152,947 | 152,947 |
| Move one object → next rendered frame (median / max of 15) | 455 / 477 ms | **50 / 103 ms** (includes waiting two frames) |
| Edit a torus parameter → rebuilt and drawn (median / max of 10) | 642 / 667 ms | 237–247 / 269 ms |

The fix: the evaluator yielded with `setTimeout(0)` after every node, which browsers clamp to about
4 ms, so a 50-node scene spent about 200 ms just yielding. It now yields on a time slice through an
unclamped task. Rotated objects' world bounds are memoised. `preserveDrawingBuffer` was removed.

Re-run after the review fixes (same scene and machine; the display was now running at 60 Hz):

| Metric | Result |
|---|---|
| Cold evaluation of 50 objects | 561 ms |
| Orbit frame time (avg / p95) | 16.7 / 16.9 ms (**60 FPS = display refresh**) |
| Move one object → next rendered frame (median / max of 15) | 33 / 125 ms |
| Edit a torus parameter → rebuilt and drawn (median / max of 10) | 256 / 284 ms |

Not measured yet: trackpad navigation; a discrete GPU; scenes with more than 50 objects.

### Manual browser checks (self-review, not independent)

Done in the in-app browser against the dev server: gizmo move snaps and is one undo step (0 ms kernel
time thanks to the cache); resize maps onto primitive parameters (torus R 16.5 / r 3); rotate, drop to
plate, undo/redo; workplane on a side face places new objects on it; box minus cylinder volume
6994.6903508 mm³ against an analytic 6994.6903509 mm³.

### Independent review (Codex CLI, read-only, 2026-12-09)

Codex reviewed the Phase 1 source and recommended keeping the phase open. Findings: **1 critical,
14 major, 2 minor**. All were fixed, and each has a regression test where practical
(`packages/document/src/review-fixes.test.ts`, `packages/kernel/test/review-fixes.test.ts`, e2e).

- Critical: saving could mark edits made during the write as saved, and a file handle could outlive
  its project (a later save overwrote the wrong file). Fixed with a document revision counter and a
  handle bound to the project id.
- Major: Euler decomposition switched branch too early near ±90°; resize changed untouched dimensions
  and clamped torus/rounded-box parameters silently; nested ungroup and group+child mirror/align
  applied twice; duplicate offset was applied in the parent frame; locks were only enforced in the UI;
  empty and far-from-origin exports were allowed; schema-0 migration dropped scale magnitudes; stale
  kernel results could be measured; workplane changes and drop-on-face were not single undo steps;
  workplanes and placement used display triangles instead of the exact surface; OCCT temporaries leaked
  on group errors; STL encoding ran on the UI thread; numeric fields rounded the committed text and
  could commit twice on blur; autosave and crash recovery were shared between tabs.
- Minor: Resize looked active for groups while the viewport used Move; lock state did not disable
  every control.

Found by the new regression tests (not by the review): exact face snapping never matched a face,
because replicad's `pointOnSurface` expects normalised UV parameters while `uvCoordinates` returns raw
ones, so every pick silently fell back to the display triangles. Fixed; the tests cover a cylinder and
a mirrored, rotated box.

### Second independent review (Codex CLI, read-only, 2026-12-09)

Codex reviewed the fixes above and again recommended keeping the phase open. Findings: **2 critical,
10 major, 3 minor**, plus test-coverage gaps (save races untested, cancellation only tested at the first
yield, precision tests used values that survive rounding). All were fixed (see CHANGELOG) and covered:

- Critical: a pending save rebound the old file to a newly opened design; duplicated tabs shared one
  autosave session.
- Major: overlapping saves; recovery deleted the source before the copy was durable; a backgrounded
  live tab could be "recovered"; startup could overwrite edits made during loading; lock gaps in
  duplicate and delete; align reference inside a moved group; stale measurements shown; display-face
  fallback, stale replies and trimmed faces in face picking; worker failures left calls hanging;
  cancellation not checked inside group builds.
- Minor: resize and numeric-field rounding; toolbar enabled for locked selections; OCCT cleanup on errors.

New regression tests: document 5 (locks, align reference, bit-exact resize, load epoch), kernel 3 (tube
bore rejected as outside the trimmed face, deterministic cancellation at the third checkpoint inside an
8-cylinder group with nothing cached, export/face calls now async), persistence 13 (new suite on
fake-indexeddb, run both with Web Locks and with the heartbeat fallback: per-tab records, recovery only
after the tab is gone, live sessions cannot be adopted or discarded, atomic version-checked adoption,
clean shutdown, duplicated tab), e2e 3 new and 2 strengthened (a held-open fake file picker proves a
save finishing after "open" does not rebind the file, and overlapping saves land in order; a duplicated
tab gets a new session and leaves the original's autosave intact; numeric field with 12.3456789 stays
exact, blur and Escape do not change the revision, arrow steps from the exact value).

The worker-failure handling in `KernelClient` (timeouts, rejection on fatal error or restart, ignoring
replies from a replaced worker) is covered by typecheck and code reading only: there is no automated
test that kills the worker mid-call. Recorded as a gap.

Final run after the second-review fixes:

| Suite | Result |
|---|---|
| `npm run typecheck` | clean |
| `npm test` | **108 / 108 passed** |
| Playwright e2e (Edge) | **13 / 13 passed**, twice in a row; round-2 tests also passed 5 / 5 repeats |
| `npm run validate` | **26 passed, 0 failed, 0 not run** (13 STL + 13 STEP in FreeCAD) |
| Perf (headed, 50 objects) | cold eval 451 ms; orbit 16.7 / 16.9 ms (60 FPS); move → frame 33 / 81 ms; param edit → frame 192 / 223 ms |

One e2e test (viewport selection) failed once in the full run: it fitted the view before the second
box had been added (adding waits for exact bounds). The test now waits for both objects; it then passed
5 / 5 repeats and both full runs. The fix in the app was not needed.

The second-round fixes are self-reviewed only; no third independent review has been run.

## Charm foundation (2026-12-12)
Baseline npm test 435/435 in 102.37 s. Schema 9 document stamp suite 14/14 in 563 ms. Self-review only. See CHARM_TRACE.md.

## Charm P1 geometry update (2026-12-12)

Self-review on Windows, Node 26.15. npm test 441/441 in 102.40 s after updating legacy expectations. OCCT cutter and handle suites 26/26 including two edges and three socket volumes. Typecheck and lint clean, build 2.44 s. npm run validate first reported five obsolete dimension expectations. Updated independent formulas and reran with 41 passed, zero failed, 36 STEP checks not run (FreeCAD absent). The subsequent catalog stage failed because installed Bambu Studio 02.09.01.70 lacks resources/info/multi_nozzle_rules.json. No native release evidence.

## R23.3 coupons

The default and --jaw standard --fit 0.10 --ear 5.10 --ring 330_7.7 --lever 5_B5.15 trial archives each passed ZIP integrity and had seven original STL files plus one manifest. Checked the source SHA-256, Trimesh volume and face connectivity. No assembly sweep or physical test.

## Charm P1 workflow

Edge passed both the legacy 3MF export test and a real P1 ZIP download with one X2D and two A1 objects, no project settings and NOT RUN slice status. Build 3.32 s. The stamp, cutter and handle build took 1294 ms in the rerun. Memory fixture across six rounds reported a constant 100 MiB worker WASM heap.

## Local Wattson regression (2026-12-12)

Run `python tools/charm_audit.py A1 file.3mf` or use X2D. This partial check cannot verify complete native inheritance, toolpaths or physical fit. The local R3 A1 project failed with 40 fields, GFG00, rectilinear, missing temperatures and machine settings. Do not print.

Installed Bambu Studio 02.09.01.70, x2d_mixed_slice.py SHA256 76bcc46122fd1418b1890d108f2e2ed98b6fd6ac861668ce5b9d6df8cb32fc19. Input Wattson_R4_X2D_MixedNozzle_Fixed.3mf SHA256 554232ed74354fc4ba1144f65989ef00c4345fb399bc99f29c0740dc208619bb. Used fresh directories with `python -I x2d_mixed_slice.py INPUT --filaments 0.4,0.2 --main 0.2 --aux 0.4 --layer-height 0.16 --first-layer 0.16 --prime-tower off --plate 1 --cli "C:/Program Files/Bambu Studio/bambu-studio.exe" --out audit.gcode.3mf --work work`. The helper flattens system filament presets, calculates first-layer correction from a trial slice and checks mapped widths. No manual scaling.

Both local runs exited 0 with validator pass. First layer 0.16, AUX 0.41 average width and 0.24 typical layer, MAIN 0.22 and 0.12 mm. Original estimated 3h23m55s (MD5 74509ff6cd1a7c8accb6d276cf120748). A separate input copy replaced only filament_multi_colour with filament_colour (white/yellow), all non-config entries byte-identical. Second estimate 3h23m54s (9429c5ed26f857f53a2f389866ec8e6a). Both checksums matched. Colour mismatch resolved in second slice. Historical R3 sliced archive header 6h55m30s. No comparison of equivalent speed strategies implied.

These are benchmark slices, not exports of the new geometry. Full profile provenance, native round trip, active temperatures, bridge/crown coverage, physical fit and print quality remain unverified. No printer dispatch.

## Assistant tests

Seven Vitest checks passed for mock provider envelopes, interrupted replies, unauthorized fields, stale revisions, invalid dimensions and undo. No live provider credentials were available. Production Edge with intercepted companion responses tested a real teddy import and exact rebuild from 7 to 6 to 6.5 mm, followed by undo and redo. Both preview tests passed in 17.9 s. This verifies the UI and worker separately from provider transport.

Node 26 `node tools/test-charm-mcp.mjs` passed with a real preview listener and stdio child. Checked modern discovery, legacy initialization, invalid origin, wrong credential, absent selection, stale ticket, unauthorized field, proposal delivery and replay refusal.

Assistant suite 8/8 including rejection of reviewer tool calls. Production Edge verified a read-only second opinion received nonzero draft volume and the original height remained unchanged until Apply. Mocked responses only.

## Pause checkpoint 2026-12-12

Typecheck and lint exited 0. npm test 450/450 in 105.13 s including the new engraving suggestion. Production Edge smoke and assistant tests passed in 18.3 s before the engraving change. The isolated Edge rerun passed 17/17 after correcting the old minimum thickness assertion and rerunning two cases interrupted by hot reload. Final complete Edge rerun still in progress at checkpoint. Headless 50-object benchmark measured 709 ms cold evaluation, 60.05 FPS orbit, median 33 ms move and 490 ms parameter edit to frame. Initial sandbox browser launches failed.

`node --import tsx tools/validate/charm-benchmark.ts` parsed the native mirrored R21 BOY crown in 149 ms, 18 regions, 71.1354 × 75 mm. OCCT validity passed on the cutter, 15 mm height, measured minimum clearance 0.352967 mm, 9017.06 mm³ volume, 4.34 s total. Concave lip limitation and blade thickening reported. Full profile and integrated assembly NOT VERIFIED.

## 2026-12-12 · Imported region editing

25 focused document and assistant tests passed. Typecheck, lint and node tools/test-charm-mcp.mjs passed, including rejection of a stamp field for a region ticket. Production preview passed 3/3 in 25.3 s with mocked provider replies and real kernel regeneration. The region case took 5.4 s including import, manual move, reviewed move and undo/redo. An earlier attempt requested a proposal during import settlement and was cancelled by the revision guard. The regression now waits for computed dimensions. Separate pre-region Edge run in .charm-finaledge.log completed 47 passed and one skipped in 5.7 min. No live provider or physical test.

## 2026-12-12 · P1 blade and pressing lip

The original clamped draft reduced overall width on the native R21 BOY crown to 81.73 mm. P1 now generates the edge, wall and pressing rim independently from the straight bore. The kernel joins adjacent elevations with planar faces, refining shared edges against perpendicular bore distance. Tight recesses may close as offsets grow. Topology or refinement failures stop construction. Legacy blade drafting stays unchanged.

- node --import tsx tools/validate/charm-benchmark.ts read the 75 × 71.1354 mm reference with 18 details. Measured cutter 83.8433 × 87.7068 × 15 mm. OCCT analyzer accepted the solid, volume 10585.295 mm³. Total through analysis 5.16 s with concurrent preview tests. Ten sampled levels passed 0.01 mm radial tolerance. The first unrefined slope had up to 0.76 mm error at mid-lip.
- tools/validate/.venv/Scripts/python.exe tools/validate/charm_sections.py checked one connected watertight manufacturing STL against GEOS offsets at 12 elevations. Minimum gap 0.352967 mm. Maximum sampled bore deviation 0.005094 mm and section deviation 0.009030 mm. This validates the reference perimeter only. Full assembly motion, physical clearance and other artwork remain unqualified.
- 455 tests passed across 45 files, including 4 and 16 mm notches with modified clearance and lip. Lint and typecheck clean. Production preview 3/3 in 27.5 s. npm run validate passed 41 geometry checks, 0 failures and 36 STEP checks unavailable without FreeCAD. Subsequent catalog verification failed on missing multi_nozzle_rules.json. No new slicing or printing.

## 2026-12-12 · Installed Bambu catalog diagnostics

python -I tools/validate/test_catalog.py passed with synthetic absent, malformed, valid and missing-preset cases. Running python -I tools/validate/catalog.py packages/catalog/data/bambu.json returned 1 as expected for this mismatch. 18 checks passed and 28 failed. Bundled profiles 02.09.00.89 differ from installed 02.09.00.74. A1 and X2D machine fields checked here match. Missing mixed-nozzle rules, missing P3C presets and differing filament and process data prevent catalog verification. No compatibility was inferred from missing files. Keep geometry-only output.

## 2026-12-12 · Straight DuoLock reference joint

- Inverse print transforms from the supplied R23_3/DuoLock.scad, with two unscaled pin halves and ring. Checked 41 fixed Z levels and 361 positions from 0° to 90°. Intersected closed planar sections of verified coupon STLs. Shared mesh edges are intersected once. Dimple contact below the bearing face with the jaw or rim is reported separately as candidate cam interference. Peak values are areas in mm². They do not measure force.
- Default firm 0.05 jaw, 7 mm extension, B5.10 lever, 5.05 ear and 315° 7.1 ring. Also tested standard 0.10 jaw, 9 mm extension, B5.10 lever, 5.10 ear and 330° 7.7 ring. Both had no sampled unexpected area over 0.000001 mm². Default peak dimple areas 5.357 mm² at 20.5° on the jaw and 5.830 mm² at 63.5° on the rim. Default locked and parked sections had zero sampled overlap.
- tools/test_charm_sweep.py passed 2/2, including an obstruction missed by both endpoints and detected during rotation. tools/test-charm-joint.mjs passed with local Edge, seven visibility controls, full playback, park, explode and reset, without HTTP requests. ESLint --no-ignore passed on the browser harness.
- Scope limited to straight coupons. No curved assembly, access or insertion validation, no continuous solid intersection proof, no print or physical fit qualification.
## 2026-12-13 · Local assistant

Production build, typecheck, lint and 456 Vitest checks passed. Edge and the local stdio harness passed selection sharing, draft review, Apply and Undo in 10.35 s with `node tools/test-charm-mcp.mjs --browser`. Live Claude and Codex sessions were not exercised.

## 2026-12-12 • R23.5 Handle V5.1 and flat lip reference review

Local mesh review using the V5 blank and the reference DuoLock lever. The revised handle was one closed volume with a 4.00 × 4.00 mm projected opening. Five cutter variants showed two isolated seats per cutter. The difference in material area between sections at Z0.001 and Z0.501 was 27.034 mm² per cutter, consistent with two Ø4.15 mm polygonal recesses. Both seats had a floor. Dimple center paths sampled every 0.25° crossed the full-height face on all ten sites. Nominal tip lift was 0.35 mm. This review used project-specific geometry outside the application. The application generator, physical force, wear, printer validation and slicing were not qualified by this review.

## 2026-12-12 • 17 mm cutter profile

Five local review meshes outside the application had Z bounds 0 to 17 mm, one closed volume per cutter, unchanged top bore and no stamp passage overlap. A two-section taper initially produced extra coplanar triangles at concave transitions. Intermediate normal offsets and trimming the extended taper at Z17 removed these patches. Sampling the outer cutting perimeter at intervals up to 0.025 mm gave distances of 0.4993–0.5000 mm to the bore. Mid-height wall checks at Z10.50 measured 1.2498–1.2500 mm at the Y extents. Slicing, print tests and application generator migration were outside this review.

## 2026-12-12 • A1 PETG cutter height ranges

Bambu Studio 02.09.01.70, A1 0.4 mm, 0.16mm Optimal, Generic PETG at 255°C and Textured PEI at 80°C, 8 mm³/s, Arachne, three walls, solid fill. Separate single-coupon slices with the same placement, 60 mm circular bore, 17 mm tall and 0.50 mm edge. Times below are slicer estimates including startup.

| Coupon | Former | Section 4.1 |
|---|---:|---:|
| Plain ring | 47m 19s | 39m 14s |
| Ring with two representative ears and seats | 50m 09s | 41m 16s |

The second coupon changed from 106 to 91 layers and 9.56 to 9.43 g. Estimated model-only time changed from 43m 18s to 34m 25s. Both embedded G-code MD5 values matched. Candidate G-code had the specified layer sequence, bridge at Z0.75 and a final wall at Z17 with 0.50572 mm reported width. Sampled exterior feeds were 65 mm/s at Z6, 30 at Z12.12 and 20 at Z17. Peak calculated extrusion demand on the candidate coupon was 7.986 mm³/s. These coupons did not include handles or production artwork. Full plate timing, native round trip, physical finish, wear and fit remain unverified.

## 2026-12-12 • Regional infill trials and through-hole coupons (sparse settings superseded)

Bambu Studio 02.09.01.70 slicer estimates include startup. These are comparison fixtures. No physical print, full order, native GUI round trip or application migration was tested.

- Five local review meshes had ten clear parking holes. Minimum face ligament 1.423 mm. No parked or locked body overlap above 0.000001 mm³. Each cutter measured 17 mm with edge 0.4993–0.5000 mm.
- A1 PETG 60 mm circular cutter coupon with two through-hole pads. Existing solid process 9.33 g and 41m12s. Three bottom and top shells plus 40% cubic below Z10 with two solid ear modifiers 8.52 g and 39m39s. At 30% the result was 8.38 g and 39m12s. The trial model retained 91 layers and its full edge loop. Clip and ear strength are unqualified.
- Sideways V5.1 fixture at 100% took 26m54s and 1.52 g. At 40% it took 26m49s and 1.44 g. Retain solid.
- Two synthetic 60 mm X2D stamps with tapered recess, Ø6 boss, simplified rail pockets, thin rings and dots. Solid control and candidate both had three bottom layers. Solid 26.45 g Basic plus 1.48 g Tough+ in 81m01s. Trial 40% rectilinear core with six local modifiers, solid cap and 55 mm/s first infill and cap bridge targets used 20.73 g plus 1.48 g in 84m55s. Bridging adds time. The mixed-nozzle validator and G-code MD5 passed. Ironing was confined to Z4. Each used 28 physical relief layers, 71498 extrusion moves and the same relief mass. Eight XY endpoints differed at Z5, so this is not an exact toolpath match. Test full artwork, printed texture and fit before release.

## 2026-12-12 • Time-priority decision at 100% infill

Bambu Studio 02.09.01.70 coupon estimates including startup. No physical print. Use the current ranges in sections 4.1 and 5. Historical sparse trials are comparisons only.

- A1, one circular through-hole coupon and one solid V5.1 handle inside the ring. Former solid recipe 59m45s. Aligned handle layers with original solid cutter 48m17s. With aligned layers, 20% cutter core and reinforced ears 45m40s. Selected solid 0.56 mm interior fill 47m08s. A 0.60 mm trial saved only four additional seconds. The 0.56 mm choice preserves a narrower width and matches the AUX fill target. The nominal last edge loop was about 190 mm long. Actual designs require sufficient separation for travel.
- X2D, two synthetic ring and dot stamps. Original solid 81m01s. Solid with faster initial fill 79m08s. Sparse 20% variant 81m57s. Solid 0.56 mm internal paths with Z2.00 boundary took 75m06s but exceeded 2 mm³/s calculated MAIN demand. Selected 58 mm/s middle relief limit took 77m08s. Peak commanded volume averaged over continuous paths of at least 1 mm measured 1.893 mm³/s or less on MAIN, 20.605 on AUX and 7.616 on A1. A 74m33s trial missed the exact Z2 boundary. The chosen mixed job passed the utility validator and checksum. One change, 18 AUX and 28 MAIN physical layers, Z4 ironing only. The same 71498 XY extrusion moves by count as the original, with eight different endpoints at Z5. Check full design transfer independently.
- No full order estimate or strength claim. Confirm effective flow, seams, all interface dimensions and top coverage in each approved job. Instantaneous flow inferred from rounded sub-0.1 mm moves can exceed nominal values. Verify using path lengths, speeds, extrusion precision and machine limits before release.

## 2026-12-13 · R23.5 cutter wall and MCP review

Typecheck, lint, build and 457 Vitest checks passed in the shared checkout (Vitest 106.40 s). Edge passed four cookie workflows in 41.5 s, including the 17 mm height and 0.50 mm slider, a custom cutter, import and height editing. Two production assistant tests passed with intercepted provider replies in 23.8 s. The stdio harness and Edge passed review, Apply and Undo in 10.84 s. Verified the preview launcher status and client configuration output. Live third-party clients were not tested.

The crown benchmark built a valid OCCT solid in 4.80 s with volume 10906.955 mm³. An independent GEOS check initially found 0.016728 mm section error at Z13.75. Refining the new profile reduced that error to 0.002161 mm. All 12 STL sections passed at 0.01 mm tolerance, with 0.352967 mm minimum clearance and maximum section error 0.006716 mm. Self-review only. Native profile audit, round trip, slicing and physical qualification for this cutter were not run.

## 2026-12-14 · Detail level (view overlays)

Claude, self-review only, on branch `claude/detail-level` (base main `7cb53b3`). Typecheck, lint and build passed, and 483 Vitest checks passed (87 s). The 483 include the new `packages/render/src/detail.test.ts`, which covers level nesting, the default (Standard), custom mixes, bad stored data, dimension sizes, offsets, a zero-extent axis and gap limits. The full Edge e2e suite ran on its own port (5373, because another checkout's dev server held 5173): 48 passed and 4 skipped (perf specs and other opt-in tests), in 5.2 min. The new `e2e/detail.spec.ts` covers three things:
- Levels and switches, exact `20 mm` labels on a default box, the gizmo detached at Model only, and the choice kept across a reload.
- Labels following a width edit to 32.5 mm and following the selection, and hidden in photorealistic mode.
- Hold V, which is ignored while typing in a text field.

Screenshots were checked by eye at close and default zoom. Overlay rendering cost was not measured separately: the overlays add a few line segments and at most 7 HTML labels, and the perf specs were skipped. No independent review yet.

## 2026-12-14 · CX-01 artwork import worker lifecycle

Windows build 26300, Intel Family 6 Model 141 with 16 logical processors, Node 26.15.0, npm 11.21.3, Playwright 1.65.2 and headless Edge 159.0.4402.55. Bundled Chromium failed before test execution with `browserType.launch: spawn UNKNOWN`. Verified the remote timeout at `import.spec.ts:38` on Ubuntu 26.04.1 in [run 49214816706](https://github.com/BabyBlueKN/Charm-Studio/actions/runs/49214816706/job/151402675592). The previous [run 49203509889](https://github.com/BabyBlueKN/Charm-Studio/actions/runs/49203509889/job/151366290551) passed the same case in 21.8 s.

- Before the fix, `npx playwright test e2e/import.spec.ts --repeat-each=10` passed 40/40 with the default single worker (area edits 10/10, 5.4 min). The four-worker, four-repeat run passed 16/16 (area edits 4/4, 49.0 s). These commands reused a server whose served importer matched base `7cb53b3` byte-for-byte after newline normalization. An isolated server in this worktree also reported 16/16 cases passing against the base importer with four workers (area edits 4/4). The Playwright-owned server hung at teardown after all cases reported, and the invocation was interrupted.
- The uninstrumented timeout did not recur locally. Delaying client publication in the served base module caused the first PNG selection to hit the no-client return. Three seconds after publishing the client, the summary was still absent. Choosing the same PNG again produced a summary in 1,860 ms. The base code also failed the held-PNG replacement test because the superseded worker remained active.
- The first post-fix browser attempt reused the old server, and the new regression failed against the old importer as expected. For post-fix evidence, Playwright was pointed temporarily at an explicitly started worktree server on port 15174. Verified that it served the patched importer before running browser checks.
- Post-fix typecheck and lint passed. All 474 unit tests passed in 46 files.
- The full dev e2e suite had 46 passed, 4 configured skips, and 0 failed. The focused `import.spec.ts --repeat-each=10 --workers=4` run had 50 passed, including 10/10 area-edit runs and 10/10 replacement runs.
- The build passed and all 3 production smoke tests passed. CI on the branch is pending.

Independent review and rerun by Claude (lead), headless Edge on a dedicated dev server (port 5373, temporary untracked config): typecheck and lint passed; 474 Vitest tests in 46 files passed; `e2e/import.spec.ts --repeat-each=10` had 50 passed (area edits 10/10, replacement 10/10). The first full dev e2e run, made while two Codex tasks were running on the same machine, had 45 passed, 1 failed and 4 skipped; the failing test's name was not captured. A second full run had 46 passed, 0 failed and 4 skipped. The single failure is unexplained and is recorded as such. Branch CI is pending.

## 2026-12-14 — Path editing operations (Claude, self-tested)

Branch `claude/compassionate-fermat-ugoogk`. `packages/contours/test/paths.test.ts` 11/11: mid-segment picks, open-path span removal with exact remainders (40 − 28.75 mm to 1e-12), pick-order independence, no duplicate points at vertex picks, input immutability, closed-path side choice (50/30 mm) with preview matching deletion, split/join/close round trips. Full suite: typecheck, lint, 485/485 unit, build pass. Self-review only; independent review pending. No UI yet.

## 2026-12-14 — Cookie design model, schema 14 (Claude, self-tested)

`packages/document/src/design.test.ts` 11/11: regions and strokes with per-entity heights validate; six malformed inputs rejected; one undo step with redo; invalid and stale edits change nothing; locked entities and their treatments protected while others stay editable; save/reopen round trip exact; schema 13 → 14 migration and load; malformed design in a file rejected. Full suite: typecheck, lint, 497/497 unit pass. Self-review only.
## 2026-12-14 | CX-06 | Finished dimensions at creation

Windows, Node 26.15.0, OCCT WASM. Self-review against 635a41d. Reproduced the old dialogs' inputs with default contour processing and automatic thickening, studio border and flare, or Bút Lụa text with 10 mm capitals and pill backing. Used addCookieSet with V7 and R23.5, buildStampNode and buildCutterNode. Measured the longest XY extent with OCCT AddOptimal on unmeshed solids and the inner wire of the cutting face at full height. Relief is contained within the backing on these fixtures. No display mesh measurements. The baseline 65 mm assertions failed for both images and all three shapes.

Each triple is **stamp backing / inside bore / cutter outer**, in mm. UI figures are from source and generated values, without a browser run.

| Input | Before | After | Creation UI before → after |
| --- | --- | --- | --- |
| teddy-bear.svg | 70.6246 / 71.3345 / 83.3333 | 65.0000 / 65.7100 / 77.7097 | 65 longest, 45.405 × 65 artwork → stamp 65.00, inside 65.71 |
| teddy-bear.png | 70.6239 / 71.3336 / 83.3320 | 65.0000 / 65.7097 / 77.7080 | 65 longest, 45.3754 × 64.9775 artwork → stamp 65.00, inside 65.71 |
| Circle | 69.9990 / 70.7088 / 82.7052 | 64.9990 / 65.7088 / 77.7054 | 70 longest, cookie 70.7, outer about 82.7 → stamp 65.00, inside 65.71, outer 77.71 |
| Heart | 69.9986 / 70.7086 / 82.7086 | 64.9984 / 65.7084 / 77.7084 | 70 longest, cookie 70.7, outer about 82.7 → stamp 65.00, inside 65.71, outer 77.71 |
| Star | 67.6040 / 68.3123 / 80.3088 | 65.0000 / 65.7083 / 77.7048 | 70 longest, cookie 70.7, outer about 82.7 → stamp 65.00, inside 65.71, outer 77.70 |
| “Banh quy” | 79.0198 / 79.7294 / 91.7242 | 79.0198 / 79.7294 / 91.7242 | Unchanged, 52.2144 × 15.5648 ink, capitals 10 |
| SVG, 80 inside, default clearance | No bore input | 79.2900 / 80.0000 / 92.0000 | Stamp 79.29, inside 80.00 |
| SVG, 80 inside, 3.25 backing clearance | No bore input | 79.2900 / 80.0000 / 91.9990 | Kernel test with non-default clearance |
| Star, 80 inside | No bore input | 79.2918 / 80.0001 / 91.9966 | Stamp 79.29, inside 80.00, outer 92.00 |

The worker uses the backing and cutter generators for each trial. The measured clearance includes the cutter generator's chord compensation. The new controls apply to proportional imports and studio shapes. Explicit artwork width/height and flat extrusion retain their artwork basis. No saved geometry, schema, text or standard changes.

- PASS npm run typecheck, npm run lint and npm run build (2.35 s build).
- PASS npm test -- --maxWorkers=3, 484 tests across 47 files in 195.70 s. Node warned about unavailable localStorage. PASS final focused npm test -- packages/kernel/test/sizing.test.ts, 10 tests in 96.11 s including the V7 undersize refusal and outer dimension checks. The full run overlapped the last preview and test refinements.
- A Node probe during concurrent tests took two trials for each SVG request, 6.87 s for the default and 6.29 s for 80 mm inside, including retracing and thickening. No browser timing inferred.
- e2e NOT RUN, lead to run. Independent review, native slicing and physical qualification NOT RUN. Geometry only.

### CX-06 lead review (Claude, 2026-12-14)

Edge on this worktree's own dev server (port 5573): `import.spec.ts` + `cookie.spec.ts` 10/10 pass. Browser timing of the sizing solve (debounce included): teddy SVG first solve 2954 ms, re-solve to 70 mm 2917 ms; teddy PNG 3468 ms and 2381 ms. Readout: stamp footprint 65.00 mm, cutter inside 65.71 mm (70.00 / 70.71 at 70 mm). Accepted; follow-up: seed re-solves from the last scale ratio to cut the repeated traces.
## CX-07 · 2026-12-14 · R23.5 and V7 digital baseline at 635a41d

Node v26.15.0, Vitest 5.1.2, Intel Core i7-11850H @ 2.50 GHz, 15.73 GiB visible RAM. Installed Edge 159.0.4402.55 (file version only). Run the full matrix in a fresh PowerShell with `$env:ACCURACY='1'` followed by `npm test -- packages/kernel/test/accuracy.test.ts --silent=false --disableConsoleIntercept`. Normal npm test includes the star and numeric resolution check.

New projects use addCookieSet, the import worker's trace and automatic thickening, Studio border and flare construction or Bút Lụa “Charm” on the text editor's pill. Custom is the heart with four inspector command edits. Timings use the evaluator's private cache/build methods to force exact solids without requesting display meshes. The test streams OCCT edge curves, identifies the bore by its full-height vertical edges and measures XY distances from vertices and midpoints to the nearest reference segment (bore to backing, outer edge and Z4 wall to bore). Ranges are sampled, not continuous proofs. Heights use B-rep extents and the backing's vertical edges. V7 measurements use circular arcs, straight edges and opening bounds.

All lengths in mm. PASS uses ≤0.05 absolute error, also meeting the proposed ≤0.10 critical limit. Values rounded after checking. All six rows PASS for cutter height, edge, lower wall, clearance, backing, relief and total. Default targets in that order are 17 / 0.50 / 2 / 0.35 / 4 / 3 / 7. Custom targets are 18.01 / 0.61 / 2 / 0.35 / 4.51 / 2.81 / 7.32.

| Set | Height | Edge | Wall at Z4 | Per-side gap | Backing / relief / total | Stamp longest vs input | Bore longest (record only) |
|---|---:|---:|---:|---:|---|---|---:|
| Teddy SVG | 17 | 0.4993–0.5001 | 1.9987–2.0001 | 0.3542–0.3551 | 4 / 3 / 7 | 70.6246 vs 65 FAIL | 71.3345 |
| Teddy PNG | 17 | 0.4990–0.5006 | 1.9982–2.0005 | 0.3538–0.3551 | 4 / 3 / 7 | 70.6239 vs 65 FAIL | 71.3336 |
| Heart | 17 | 0.4991–0.5001 | 1.9980–2.0001 | 0.3530–0.3551 | 4 / 3 / 7 | 69.9986 vs 70 PASS | 70.7086 |
| Star | 17 | 0.4991–0.5001 | 1.9979–2.0001 | 0.3530–0.3551 | 4 / 3 / 7 | 67.6040 vs 70 FAIL | 68.3123 |
| Charm | 17 | 0.4991–0.5000 | 1.9990–2.0000 | 0.3544–0.3550 | 4 / 3 / 7 | 54.4496 automatic | 55.1592 |
| Custom | 18.01 | 0.6089–0.6101 | 1.9980–2.0001 | 0.3530–0.3551 | 4.51 / 2.81 / 7.32 | 69.9654 vs 70 PASS | 70.6754 |

**Known discrepancies** (named skips). SVG and PNG exceed the 65 mm footprint by 5.6246 and 5.6239 mm (CX-06). The star finishes 2.3960 mm below its 70 mm shape input. No size corrections applied. Bore sizes have no independent requested length here. The clearance check uses the actual backing. Shared numeric formatter and expression parser round-trip 17.01, 0.51, 4.01 and 3.01 at 0.01 resolution PASS. Browser fields were not exercised.

| All six sets, V7 | Target | Measured | Result |
|---|---|---|---|
| Mouth diameter / depth | 15 / 2.50 | 15 / 2.50 | PASS |
| Overall / exposed / grip height | 17.22 / 15.10 / 15 | 17.22 / 15.10 / 15 | PASS |
| Base / stub diameter | 15 / 13 | 15 / 13 | PASS |
| Insertion / rim height | 2.12 / 0.10 | 2.12 / 0.10 | PASS |
| Through-hole at both faces | 4 / 4 | 4 / 4 | PASS |
| Lug diameter / thickness | 14.60 / 0.68 | 14.60 / 0.68 | PASS |
| Rib height / base | 0.32 / 0.80 | 0.32 / 0.80 | PASS |
| Floor / lug radial / stub radial gap | 0.38 / 0.20 / 0.20 | 0.38 / 0.20 / 0.20 | PASS |

**Geometry-only binary STL** via Evaluator.exportStl, separately for each part. All 18 PASS. Independent byte reader found zero unmatched or multiply used directed edges, disconnected vertex links, zero-area triangles or opposing stored normals. Every part had positive signed volume. Scale 1:1 PASS against the 0.05 mm limit on each XYZ span after allowing layout translation. The table gives maximum absolute span error per part. Configured chordal deflection 0.005 mm, angular tolerance 0.1 rad. Surface deviation between vertices was not independently measured.

Single Node run, milliseconds rounded, no timing thresholds. Trace includes automatic thickening or shape/text construction, excluding file decode, font loading and width analysis. Export includes cached solid placement, tessellation, welding and serialization of all three parts. Shared machine, overlapping typecheck, lint and test activity. The full matrix took 88.73 s (7 passed, 2 known skips).

| Set | Trace | Stamp | Cutter | Handle | Export | Max span error stamp / cutter / handle (mm) |
|---|---:|---:|---:|---:|---:|---|
| Teddy SVG | 1131 | 13280 | 3562 | 26 | 6118 | 0.0000033 / 0.0000027 / 0.0046627 |
| Teddy PNG | 1800 | 7899 | 8117 | 57 | 9033 | 0.0000014 / 0.0000022 / 0.0046627 |
| Heart | 12 | 3893 | 1875 | 48 | 2138 | 0.0000038 / 0.0000029 / 0.0046627 |
| Star | 1 | 956 | 222 | 37 | 657 | 0.0000004 / 0.0000079 / 0.0046627 |
| Charm | 162 | 4734 | 134 | 23 | 1283 | 0.0000005 / 0.0000012 / 0.0046627 |
| Custom | 27 | 3715 | 1259 | 37 | 2058 | 0.0000020 / 0.0000026 / 0.0046627 |

Typecheck and lint PASS. npm test PASS in 122.35 s (47 files, 476 passed, 2 known skips). Added test file alone in default mode took 3.42 s. Self-review only, Claude review pending. e2e NOT RUN, lead to run. Browser perf, 3MF, P1 profile audit, native round trip, slicing and physical qualification NOT RUN. No print-readiness conclusion.

### CX-07 lead review (Claude, 2026-12-14)

Read the measurement method and results. Accepted: every cutter, stamp and V7 dimension measured within 0.05 mm; exported STL spans within 0.0047 mm of the B-rep. The three footprint discrepancies are the R23.5 §1 sizing defect fixed by CX-06 (PR for `codex/cx-06-stamp-footprint`); turn those named skips into assertions once both land. Performance gap against the owner's targets (final model < 5 s, export < 5 s): teddy stamp build 7.9–13.3 s and export 6.1–9.0 s on a loaded machine; the browser `cookie.spec.ts` logged a 10.1 s set build. Needs a clean-machine rerun and optimisation (cookie plan P0).
## 2026-12-14 · CX-03 unsaved-work protection (PR #6)

Windows PowerShell, Node 26.15.0, workspace baseline `5642853`. Implemented by Codex; independently reviewed and re-run by Claude (lead).

- `npm run typecheck` passed.
- `npm run lint` passed.
- `npm test` passed, 478 tests across 47 files in 122.64 s. The targeted state and persistence run passed all 21 tests.
- `npm run build` passed. Vite reported browser externalization warnings for the HarfBuzz and OCCT dependencies.
- Claude's rerun in this worktree, on a dedicated dev server (port 5273, temporary untracked config, because the Playwright configuration does not yet read `CHARM_DEV_PORT`), headless Edge: typecheck and lint passed; 478 Vitest tests in 47 files passed; the full dev e2e suite had 47 passed, 4 configured skips, 0 failed; `e2e/app.spec.ts --repeat-each=3` had 51 passed, including the Open cancellation and crash recovery checks.

With the original state logic, the new Save regression failed because the timestamp stayed visible after the file write. With the fix, the test verifies that Save clears the timestamp, a late autosave callback leaves it clear, and a subsequent edit can publish a fresh timestamp. The invalid Open test confirms that parsing failure leaves the dirty 37 mm box and its IndexedDB snapshot intact. The persistence suite saves, recovers, and adopts a schema-13 V7 matched set with custom stamp backing, cutter height, and cutter clearance using both Web Locks and the heartbeat fallback.

## 2026-12-14 — Per-piece heights on exact stamps (Claude, self-tested)

`packages/kernel/test/design.test.ts` 4/4 on the OCCT B-rep (0.4 mm column probes, 1e-6 mm): frame wall B+4, solid button B+2.5, hollow button rim B+2.5 and centre B (open to the backing), 1.2 mm stroke B+1.5, open backing B; solid valid; cutter fits with no errors; overlapping pieces of different heights refused. Document design tests 13/13. Persistence recovery test now asserts the current schema (14). Full suite: typecheck, lint, 507/507 unit pass.

## 2026-12-14 — Artwork pieces editor (Claude, self-tested)

New e2e `cookie.spec.ts` "artwork pieces": teddy SVG stamp made editable keeps 7 mm stamp height and the cutter width (±0.001 mm); two pieces set to 4 mm give an 8 mm stamp (exact solid bounds), others stay 3 mm; delete and Ctrl+Z restore the piece count. `cookie.spec.ts` + `import.spec.ts` + `app.spec.ts`: Chrome 27/27 and Edge 27/27. Unit 517/517 (teddy conversion keeps detail and silhouette area within 1e-6), build pass. Self-review only.
## 2026-12-14 · CX-02 · V7 coupon slicing

At `7cb53b3`, local Bambu Studio CLI 02.09.01.70 (observed on disk and in output) sliced the four committed STLs as two jobs and reopened both, all four final exits 0. See [coupon evidence, settings, warnings, SHA-256 and P1 gates](research/v7/coupons/README.md#slicing-results-cx-02). X2D AUX 0.4 PLA Basic took an estimated 22m 58s / 4.69 g with three support-free bridges at Z2.76. A1 0.4 Generic PETG took 25m 36s / 1.67 g. Lug top Z0.68 and rib layers Z0.84 and Z1.00 confirmed. Neither used supports.

P1 for both jobs — static audit FAIL, native CLI round trip PASS, full slice verification FAIL, physical NOT RUN. Review X2D mapping, A1 bridge Z11.88, final Z17.16 vs 17.22 mesh and A1 reslice differences. Local mesh and checksum self-checks passed. The venv launcher could not start its access-denied base interpreter, so repository Python checks were NOT RUN. Manifests in `tools/validate/out/cx02/` are `manifest.json` for `validate.py` and `export.json` for `bambu_export.py` (run there with venv Python and `-I`). Self-review only, Claude review pending. No printing. Geometry-only release hold remains.

Independent check by Claude (lead), same day, outside the Codex sandbox with the repository venv (Python 3.12.10): `tools/validate/bambu_export.py` comparing each sliced job with its CLI reopen passed 26 of 26 checks (objects, positions and sizes within ±0.01 mm, triangles, filament per object, plates, 18/0 height ranges, 633/632 project settings, printer, process and filament presets, one G-code per plate). A separate G-code read confirmed no support features in either job; the handle's layers end at 0.68 and 1.00; the receivers' top is 4.00. The receivers' nominal 2.50 mm recess floor is not on a layer boundary (layers 2.48 → 2.76), so the printed floor lands at about 2.48: an open item for the owner's fit review, not a standard change. The installed Bambu Studio is 02.09.01.70, not the 02.09.02.65 recorded in AGENTS.md. Geometry only; nothing printed.

## CX-09 - traced artwork to editable strokes, 2026-12-14

Windows, Node 26.15.0, Vitest 5.1.2, base 4f6fb23. Self-review only. Run `node_modules/.bin/vitest.cmd run packages/contours/test/centreline.test.ts --silent=false` to repeat. All 8 focused tests passed. Single elapsed conversion measurements with other tests running, excluding fixture setup and assertions. Raster pitch and simplification tolerance 0.02 mm, maximum width 2.5 mm.

| Input | Paths | Maximum sampled boundary deviation (mm) | Time (ms) |
| --- | ---: | ---: | ---: |
| L, 0.6 mm | 1 | 0.00120 | 146.2 |
| L, 1.2 mm | 1 | 0.00150 | 132.6 |
| L, 2.0 mm | 1 | 0.00210 | 242.1 |
| Ring, 1.2 mm | 1 closed | 0.01394 | 471.6 |
| T, 1.2 mm | 3 | 0.00680 | 108.1 |
| teddy-bear.svg, all five .line elements at 65 mm canvas width | 9 across 7 regions | 0.01261 | 139.6 |

The teddy test isolates the original SVG line elements and style before painting other shapes. It covers both brows, the branched mouth and four paw marks. Each input region reconstructed as one component with the original hole count and no residual. Tests checked polygon containment within 0.05 mm in both directions. The converter measures distances to boundary segments at all vertices and at intervals up to 0.01 mm in both directions, reserving half the sample spacing for acceptance. The L tests also deleted the span between two interior picks. Additional tests covered a 0.8 mm line attached to a 4 mm pad at 0.025 mm pitch and fallback for square caps.

Conversion is conservative. Failed fits preserve the original region. A raster above 16 million pixels requires a coarser pitch. The editor and the jumpsuit workflow remain untested here.

Final checks passed on the working tree. `npm run typecheck` and `npm run lint` exited 0. `npm test` passed 537 tests in 54 files in 123.58 s, with Node experimental localStorage warnings. e2e NOT RUN, lead to run.

### CX-09 revision 1, jumpsuit regression

Windows, Node 26.15.0. Repeat with `node_modules/.bin/vitest.cmd run packages/contours/test/centreline-jumpsuit.test.ts --silent=false`. Single runs of the reviewed working tree before and after revision, zero-based region IDs. Timings cover conversion only, excluding PNG decoding, tracing at 59.1107 mm and assertions. Maximum width 1.5 mm, pitch 0.02 mm. Zero paths means unchanged fallback and the deviation shown is for the rejected fit. Timing is reported because concurrent test load varies.

| Region | Before mm | Paths | ms | After mm | Paths | ms |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 0 | 0.01884 | 5 | 49.8 | 0.01883 | 5 | 25.4 |
| 1 | 0.02511 | 1 | 74.9 | 0.02464 | 1 | 14.6 |
| 2 | 0.01619 | 5 | 13.3 | 0.01847 | 5 | 5.6 |
| 3 | 0.02499 | 1 | 57.2 | 0.02569 | 1 | 12.1 |
| 4 | 0.02269 | 1 | 3.7 | 0.01721 | 1 | 1.2 |
| 5 | 0.02774 | 1 | 2.7 | 0.02139 | 1 | 1.4 |
| 6 | 0.06753 | 0 | 20.9 | 0.01865 | 3 | 11.4 |
| 7 | 0.02203 | 6 | 416.2 | 0.02211 | 6 | 33.6 |
| 8 | 0.02455 | 1 | 306.1 | 0.02455 | 1 | 33.3 |
| 9 | 0.03193 | 5 | 6.0 | 0.02787 | 5 | 2.0 |
| 10 | 0.02037 | 1 | 24.8 | 0.02044 | 1 | 4.9 |
| 11 | 0.02657 | 5 | 2.1 | 0.02610 | 5 | 1.3 |
| 12 | 0.02173 | 1 | 24.9 | 0.02185 | 1 | 4.7 |
| 13 | 0.01598 | 5 | 5.0 | 0.01486 | 5 | 1.3 |
| 14 | 0.02270 | 1 | 21.2 | 0.02288 | 1 | 4.3 |
| 15 | 0.03139 | 5 | 4.2 | 0.01851 | 5 | 1.3 |
| 16 | 0.02019 | 1 | 26.5 | 0.02020 | 1 | 4.7 |
| 17 | 0.10443 | 0 | 7.2 | 0.10443 | 0 | 2.1 |
| 18 | 0.02271 | 1 | 7.5 | 0.02246 | 1 | 2.1 |
| 19 | 0.02328 | 1 | 7.2 | 0.02264 | 1 | 2.8 |
| 20 | 0.04087 | 1 | 7.0 | 0.03821 | 1 | 2.9 |
| 21 | 0.02222 | 1 | 7.2 | 0.02328 | 1 | 2.1 |
| 22 | 0.02248 | 1 | 8.5 | 0.02208 | 1 | 2.5 |
| 23 | 0.11280 | 0 | 18856.6 | 0.03918 | 43 | 286.1 |
| 24 | 0.03133 | 1 | 6427.6 | 0.03176 | 1 | 167.0 |
| Total | | | 26388.5 | | | 630.6 |

The initial fit had large local errors near the strap and pocket joins. The retry cuts strokes back around boundary errors, restores clipped source patches and repeats the component, hole and distance checks. Region 23 retained 10 holes and 24 patches covering 4.38% of the source area. A cut between two interior picks on the cross seam produced two paths. The outline retained its hole count without residual. Region 17 still falls back unchanged. The test checks every reconstruction or unchanged fallback. Self-review only, Claude review pending.

Revision checks passed. `npm run typecheck` and `npm run lint` exited 0. `npm test` passed 538 tests in 55 files in 86.59 s. e2e NOT RUN, lead to run.
## 2026-12-14 — Fill holes on pieces; main merged with CX-06 (Claude, self-tested, Chrome)

New e2e "a hollow button is filled solid in one undoable step" (hole count 1 → 0, exact stamp rebuilt without errors, Ctrl+Z restores). First run found a real defect: the row height field overflowed onto the buttons (`field-unit intercepts pointer events`); fixed in CSS and checked on a Chrome screenshot. After merging main (CX-06, CX-07, PR #24): Chrome `cookie` + `import` + `app` specs 29/29; unit 529/529; typecheck, lint, build pass. PR #21 follow-up: `ACCURACY=1` accuracy matrix 7/7 at the 65 mm default.

## 2026-12-14 — Jumpsuit and goat in Chrome; CX-09 on the jumpsuit (Claude)

- Jumpsuit import (Chrome, 65 mm footprint): trace 9.2 s, 25 regions, narrowest 0.09 mm; `thicken-holes` error, Add disabled. Node repro from `jumpsuit-decoded.png`: same 25 regions / 24 holes / same issues; thicken 3.4 s; holes 24 → 12 after centre-line growth.
- Goat import (Chrome): trace 8.2 s, 5 regions, Add enabled. Pieces e2e on the goat: pass in 1.5 min (each edit rebuilds the set); fill-holes e2e pass.
- CX-09 centrelines on the 25 jumpsuit regions (Node, maxWidth 1.5 mm): 22 converted within 0.05 mm; region 23 (inner line art, 10 holes) falls back at 0.1128 mm after 16.65 s; outline converts in 4.69 s; total 22.5 s. Returned as CX-09 revision 1.

## 2026-12-14 — CX-10 nested counters (Codex self-test, Claude review pending)

Windows, Node v26.15.0, Vitest 5.1.2, base 125012a. Ran the jumpsuit test alone with the decoded PNG at 59.1107 mm, minimum width 0.5 mm, minimum gap 0.6 mm, default step and zero extra outline. Single-run timings cover thicken only.

- Before (4,366 ms), 25 regions and 24 holes entered pocket cleanup. The 1,125.06 mm² body counter covered most of its 1,673.80 mm² parent. Both matched the smaller original counter by majority overlap. Filling the smaller remainder left 6 regions and 12 holes. The final thicken-holes check rejected the result and restored the drawing. Two nested square rings reproduced the same error.
- After (9,153 ms), all 25 regions reached the result with valid geometry, 24 individually matched holes, 280.86 mm² added, 0.00001307 mm² original minus result and no error issues. All 31 remaining thin parts matched an independent call to thinParts and triggered thicken-conflict. The slower path processes all enclosed details. Both regressions passed.
- npm run typecheck and npm run lint passed. npm test passed 531/531 in 54 files (107.90 s), including unchanged teddy tests. e2e NOT RUN, lead to run. Chrome Add button verification pending.
## 2026-12-14 — Jumpsuit and goat in Chrome; CX-09 on the jumpsuit (Claude)

- Jumpsuit import (Chrome, 65 mm footprint): trace 9.2 s, 25 regions, narrowest 0.09 mm; `thicken-holes` error, Add disabled. Node repro from `jumpsuit-decoded.png`: same 25 regions / 24 holes / same issues; thicken 3.4 s; holes 24 → 12 after centre-line growth.
- Goat import (Chrome): trace 8.2 s, 5 regions, Add enabled. Pieces e2e on the goat: pass in 1.5 min (each edit rebuilds the set); fill-holes e2e pass.
- CX-09 centrelines on the 25 jumpsuit regions (Node, maxWidth 1.5 mm): 22 converted within 0.05 mm; region 23 (inner line art, 10 holes) falls back at 0.1128 mm after 16.65 s; outline converts in 4.69 s; total 22.5 s. Returned as CX-09 revision 1.

## CX-12 — jumpsuit stamp edit performance, 2026-12-14

Windows, Node 26.15.0, base 23abd9a. Temporary performance.now probes around the same performance-quality evaluator request in memory.test.ts. Each column is one run in ms, rounded. Edits change the largest piece from 3.1 to 3.2 mm. Tracing, thickening, design generation and document commands precede the measured request. Small unlisted costs include traversal, hashing and yields.

| Stage | Base cold | Base edit | Local seat cold | Local seat edit |
| --- | ---: | ---: | ---: | ---: |
| Contours including backing, drafts and crossings | 3086 | 2602 | 2767 | 1886 |
| Fit and tool preparation outside cut | 42 | 12 | 8 | 6 |
| Full blank B-rep | 4127 | 3409 | deferred | deferred |
| Cut including tool preparation for local seat | 18770 | 15942 | 255 | 47 |
| Volume and bounds after cut | 438 | 447 | 20 | 20 |
| Recreate seat for display | — | — | 66 | 49 |
| OCCT display tessellation (local includes edges) | 3295 | 2534 | 29 | 8 |
| Remaining stamp display | 119 | 133 | 231 | 211 |
| Cutter build / display | 430 / 64 | 422 / 60 | 389 / 72 | 386 / 58 |
| Handle build / display | 22 / 27 | cached | 27 / 49 | cached |
| Whole request | 30450 | 25592 | 3926 | 2678 |

Cold blank had 44,834 polygon faces, 46,806 shared vertices, 91,589 shared edges and 820,713 builder/geometry wrappers registered for deletion. WASM capacity in decimal MB went from 105 to 181 building the blank, 376 after cut, 2934 after display triangulation, 3202 on edit. Lead's eight-build baseline reached 3471 MB. The old cut left both operands to GC and the 400-entry caches retained historical results. The local cut keeps 23 recess faces and one mouth wire during assembly. Preview triangulates only those curved and planar recess surfaces through OCCT. Exact construction shares the mouth wire with the rear plane. No display data enters measurements or exports. The regression checks both interactive values and separately forced stamp B-reps against the first two full-cut baselines (0.01 mm bounds, 0.1% volume).

Final standalone test after releasing temporary builders per face. Run with MEMORY=1 and vitest run packages/kernel/test/memory.test.ts --silent=false --reporter=verbose (2 passed, 44.35 s). The fixed input uses 59.1107 mm, with the largest piece edited each time.

| Piece height (mm) | 3.1 | 3.2 | 3.3 | 3.4 | 3.5 | 3.6 | 3.7 | 3.8 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Set evaluation (ms) | 4292 | 2606 | 2674 | 2702 | 2512 | 2547 | 2546 | 2469 |
| WASM capacity (MB rounded) | 105 | 105 | 105 | 105 | 105 | 105 | 105 | 105 |

Three current shape entries and three meshes throughout. WASM linear memory stayed at 104,857,600 bytes (0% growth), including the two subsequent exact builds. These are capacity measurements, not total process memory or live allocation counts. Separately rebuilding from scratch and measuring the exact stamps took 6728 / 6496 ms. Bounds matched within 0.000001 mm. Volumes in mm³ were 10810.592093 vs 10810.598191 and 10846.303021 vs 10846.294416. The sub-five-second result applies to evaluation. Full jumpsuit export tessellation still uses OCCT and its peak was not measured.

Self-review. npm run typecheck and npm run lint passed. npm test passed 539 with one opt-in skip across 57 files including design.test.ts. ACCURACY=1 vitest run packages/kernel/test/accuracy.test.ts passed all 7 tests unchanged. Chrome e2e NOT RUN, lead to run. No slicer, print or standard changes.
## 2026-12-14 — CX-09 revision 2, thickened jumpsuit

Windows, Node 26.15.0, Vitest 5.1.2. Self-check on c6d7bce plus working changes. `vitest run centreline-jumpsuit --reporter verbose` passed both cases. Timings cover centreline conversion only, excluding trace, thickening and document setup.

- Traced the decoded PNG at 59.1107 mm, thickened at 0.5 mm minimum feature and 0.6 mm gap, then used addCookieSet and designFromOutlines. With a 1.5 mm width cap, region 23 (664 outer points) originally produced one stroke union plus retained fill that left two detached fragments. The component check returned Infinity before recording any trim locations.
- After retry, region 23 gave 46 paths in 528 ms, sampled maximum deviation 0.02972 mm, one rebuilt component and all 10 holes. About 59% of the source area remains as patches. 21/25 regions converted in 1,057 ms total. Indices 2, 3, 12 and 14 remained unchanged. A concurrent run during the full suite took 1,034 ms for region 23.
- Region 8 is a single closed pocket path through (0, 1.592) mm. Removing the forward span between projections of (-5, 2.6) and (5, 2.6) mm cleared the bottom centre. Raw region 23 retained 43 paths and 0.03918 mm deviation in 360 ms, all raw regions in 809 ms.
- Typecheck and lint passed. Default `npm test` timed out in the kernel cutter gap sweep (540/541 passed). `npm test -- --maxWorkers=3` passed 541/541 in 56 files, 137.11 s. e2e NOT RUN, lead to run.

## 2026-12-15 - CX-13 raster import (partial, self-check)

Windows, Node 26.15.0, Vitest 5.1.2. Base 54e965b vs working tree. Single unprofiled runs, jumpsuit first. In PowerShell run `$env:PERF='1'` then `node_modules/.bin/vitest.cmd run packages/contours/test/import-speed.test.ts --silent=false --reporter=verbose`. Both use decodePng before timing, fit 59.1107 mm, minimum feature 0.5 mm, gap 0.6 mm, default step and no extra outline. Includes one trace, one thicken with width and spacing checks, then validateRegions. Excludes browser size solving, decoding and test assertions.

| Fixture (ms) | Trace before / after | Thicken before / after | Validate before / after | Total before / after | <3000 ms |
|---|---:|---:|---:|---:|---|
| jumpsuit-decoded.png | 618.9 / 544.1 | 5932.1 / 4703.1 | 8.7 / 9.6 | 6559.6 / 5256.8 | FAIL |
| goat.png | 542.5 / 479.4 | 1497.2 / 964.9 | 3.5 / 2.7 | 2043.2 / 1447.0 | PASS |

Baseline Node CPU samples placed 2452 of 4713 inclusive jumpsuit thicken samples in growLoop, versus 49 of 1079 for goat. Goat spent 493 in medialEnvelope. Avoided a second offset union, rejected separated neighbours and certified overlap with interior squares, tested smaller counter owners first and reduced distance transform and marching squares work. Both serialized ThickenResult hashes match baseline, including coordinates, analyses and issues. Valid, zero error issues. Jumpsuit 25 regions / 24 holes / 31 thin, as in CX-10 at this fixed size. Chrome's reported 32 remains for lead verification. Goat 5 / 17 / 0.

Rejected experiment, removed: deriving open empty space by subtracting the closed artwork from the frame saved 55.4 to 39.4 ms on the raw jumpsuit gap check (0.6 mm gap, 0.01 mm search tolerance) but changed 47 gaps to 49 (+0.10677 mm^2). Goat changed 45 to 43 (-0.07645 mm^2). On thickened inputs the counts changed 35 to 36 and 33 to 31 respectively. Stopped optimization at this discrepancy.

npm run typecheck and npm run lint passed. npm test passed 582, skipped 5 in 88.15 s. PERF=1 passed goat and failed jumpsuit on time only. No browser run or independent review.
