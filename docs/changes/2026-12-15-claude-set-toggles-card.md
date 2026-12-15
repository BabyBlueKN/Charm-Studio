## Changelog

### 2026-12-15 — Cutter, Handle and Twist lock switches on an existing set (owner request)

- The card at the top of the properties panel for a stamp, cutter or handle now has the same **Cutter**, **Handle** and **Twist lock** switches as the Cookie Cutter Studio pages. Each change is one undo step:
  - **Handle off** removes the handle and rebuilds the stamp without its recess.
  - **Twist lock off** turns the handle into the R23.3-P1 push-fit pin handle and changes the stamp's recess to the pin seat; on again restores the V7 WedgeLock.
  - **Cutter off/on** removes the cutter, or adds one that follows the stamp, beside it.
  - The user's other stamp settings (backing, depth, draft and so on) are kept. An engraved stamp keeps the backing the twist lock needs. A locked part is not removed; a message says so.
- New document command `setSetParts`, and `setPartsOf` to find a set's parts.
- A new handle records its stamp (optional `stampId` on handle nodes; no schema change). An older handle without it still belongs to the only stamp at its level, as before.
- The card shows sizes to 0.01 mm (it showed up to 0.0001 mm).
- No manufacturing default changed. The switches use the existing `stampSettingsForMount` and `defaultHandleSettings`.

## Test results

### 2026-12-15 · Set switches on an existing set (lead, branch `claude/set-toggles-card`)

- `stamp.test.ts`: "an existing set: the cutter, handle and twist lock switch on and off in one undo step each" covers:
  - handle off with no recess and the user's backing kept;
  - the pin handle and pin seat;
  - lock back on, with the same handle switching to V7;
  - cutter off and on, placed beside the stamp;
  - a no-op request leaves the revision unchanged;
  - one undo per switch;
  - a locked handle is refused;
  - the link survives save and load.

  Also "an older handle without a stamp link belongs to the only stamp at its level".
- `flow.test.ts`: a linked handle belongs to its set beside other stamps; the older unlinked case keeps its old expectations.
- `e2e/cookie.spec.ts` "set switches on an existing set…" (goat.png): after each switch the parts are rebuilt by the kernel without errors, and one undo restores a removed cutter.
- Typecheck and lint clean. Vitest 632 passed, 5 skipped. Chrome full suite: 76 passed, 1 failed (`text.spec.ts:123`, "The edit never reached the document"). The same test failed on CI for PR 63 and is not touched here. It passed 3/3 alone and 8/8 with 4 workers. It now reports the page state (dialog, Add button, error, summary, toasts) when it fails.
- `tools/test-charm-mcp.mjs`: the first three stages passed; the redraw stage missed a "Round" status because the fixture redraw finished first (reported to the redraw owner).
- Not checked: browsers other than Chrome.
