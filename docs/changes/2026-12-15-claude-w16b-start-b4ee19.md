## Changelog

### 2026-12-15 — Start pages for everyone (W-16b)

- In simple mode the shape, picture and name pages are a large picture of the cookie, one thing to choose, the size, and one button: "Make my cookie cutter". Defaults and results are the same as in all-tools mode. Pictures before and after: `docs/design/w16/start/`.
- **Size:** small, medium and large with the millimetres, plus an exact value. Medium is the 65 mm default; small (50) and large (80) are shortcuts in the page, not manufacturing defaults.
- **Shapes:** the ready-made designs of the cookie library are on the shape page in both modes, beside the basic shapes, with search in simple mode. They are built by the same steps as a picture import (`ui/artworkImport.ts`, now shared).
- **Picture:** a drop area, your picture beside your cookie, and what was found in plain words with a fix where there is one (`ui/plainIssues.ts`). The engine's own messages are under "Details". The area tools are "Rub out" and "Fill in".
- **Photo:** says before it starts that the photo goes to ChatGPT with your own sign-in and allowance, that it takes minutes, and that it stops after 3 rounds.
- **Name:** a large text box, fonts shown in your own words, and the cookie the letters make.
- The cutter, handle and twist lock are described in plain words everywhere. "Not yet tested in print" is beside the twist lock and next to the main button.
- A technical setting changed in all-tools mode stays in use in simple mode, and the page says so.
- Fixed: the rounded corners of the larger controls cut off the corners of the picture preview, where an area could then not be started.

## Test results

### 2026-12-15 · W-16b start pages (branch `claude/w16b-start-b4ee19`)

- New `e2e/simple-start.spec.ts` (9 tests), as a first-time user: sets from a shape, a ready-made design, the jumpsuit picture and a name, without opening "More options", have the same settings, artwork and bounds as those made in all-tools mode; no word from the "do not say" list; one main button; at 1024 × 768 in both themes the pages fit, use text of at least 12 px and pass the axe WCAG A and AA checks. The photo redraw runs against a stand-in; no image model was called.
- New `ui/plainIssues.test.ts`.
- Two checks of the "no handle" text in `cookie.spec.ts` follow its new wording.
- Full Chrome run: 97 passed, 14 skipped, 4 failed. Two were the "no handle" wording and pass after the update. Two come from the W-16 base and are left to their owners: `visual.spec.ts:83` (W-16a) and `menu.spec.ts:184` (W-16c).
- Typecheck, lint and build clean; Vitest 683 passed, 5 skipped. An earlier run on the busy machine timed out in `cutter.test.ts` (kernel, not changed); it passed alone and in the final run.
- Speed, Chrome, on a machine shared with three other test runs: shape in 3D 1.2–2.0 s, text 2.2–3.3 s, ready-made design 4.4–4.9 s. Jumpsuit picture ready in 15.8–26.1 s; the page before this change took 17.3–23.5 s in runs alternated with it, so no slowdown was seen, but the 15 s target was **not** confirmed and needs a run on a quiet machine.
- Checked by eye at 1366 × 768 and 1024 × 768 in both themes. Browsers other than Chrome were not checked. A real photo redraw was not run.
