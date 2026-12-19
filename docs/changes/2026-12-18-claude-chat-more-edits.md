## Changelog

### 2026-12-18 AI chat: more edits

The chat could only change sizes and heights unless the selected stamp had already been split into pieces. It can now:

- Edit the pieces of a picture stamp that was never split. The first applied change splits it in the same undo step (`designOf`, shared with **Split picture**).
- Send piece edits to the set's stamp when the cutter, a handle or nothing is selected.
- Start a new cookie in an empty Cookie Cutter project (`make_cookie`): a ready-made shape, words fitted inside the border with thin letters thickened, or a name cookie. The set and its pieces are one undo step (`setStampDesign` gained `amendLast`).
- Edit the 3D Editor (`edit_model`): add basic shapes and 3D letters, resize, scale, move, place, rotate, copy, colour, delete, make holes or solids, and combine. Every operation of a request is drafted on a copy and applied as one undo step. Letters are centred on the point given and can be fitted to a maximum width. Combined parts list their contents, holes included. Parts placed on purpose are kept out of the plate tidy-up.

The API-key and paired-app paths keep their earlier rule: piece edits only for a selected stamp that already has pieces.

## Test results

### 2026-12-18 AI chat: more edits, Node 26.15, Chrome

- Typecheck and production build passed. ESLint on the changed files passed. Vitest, all workspaces: 1347 passed, 5 skipped (158 files), including new tests for picture-stamp pieces, cookie requests, word fitting, the 3D Editor operations, one-step undo, text centring and width fitting.
- Playwright `assistant.spec.ts`: 5 passed on the dev server with the fake CLI and 5 passed against the production preview (each run skips the tests meant for the other server).
- Live with Claude on http://localhost:5173:
  - Bunny picture stamp, nothing selected: “Add a small raised star next to the bunny's ear” added a 6 mm star; 5 pieces became 6.
  - Empty project: “Make a new 70 mm heart cookie with Emma on it” made the set with the name inside the heart, 2 pieces, no thin warning, and one Ctrl+Z removed it. A plain heart had no warning.
  - 3D Editor: a 40 mm cube with a 10 mm hole cut through measured 60,858 mm³ (expected). Recolouring worked. CHARM letters asked to fit the top with a 2 mm margin came out 35.93 × 6.57 mm centred between the hole and the front edge.
- Independent Claude review of the diff: fixed the confirmation being lost when the new part is selected, new parts without a position stacking on the same spot, repeated part names being applied twice, and a false missing-bounds error when copying a hidden part (71 AI tests pass, both browser runs again 5 passed).
- Open: a combined group's origin uses bounds from before the same request's earlier resizes or moves (the geometry is right; a later move of that group in the same request may be off). If writing a new cookie's words failed after the set was made, the set would stay without them (the same steps already succeeded on the draft).
- Open: a name-only cookie (“Mia”) shows the existing thin-letter warning from the phone builder, which this change does not alter. Not tested with Codex live; the fake-CLI tests cover the Codex path.
