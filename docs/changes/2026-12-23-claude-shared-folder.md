## Changelog

### 2026-12-23 The same designs on the phone and the computer, in one folder (W-27, third slice)

- **Off by default.** Nothing changes until the owner's server is started with three settings ([DEPLOYMENT.md](docs/DEPLOYMENT.md)), which waits for the lead's security review.
- **My designs shows one list on both.** A design made on the phone or the computer is kept there as before, and is then copied to one folder on the owner's computer. Opening one from the other device fetches it.
- **What is not copied yet is marked** "Only on this phone" or "Only in this browser", and is tried again by itself. The warning that a phone may delete designs after a week is only shown for those, and for My shapes, which are not in the folder yet.
- **Changed on both: both stay.** The second one to be saved becomes "Bunny (from the phone)" or "Bunny (from the computer)", and the app says so.
- **Deleted designs** are kept in a "deleted" folder for 30 days.
- **Writing is limited** to design files in that one folder, for the owner's own Tailscale login, from the app itself. The threats, and the test for each, are in [PHONE_AND_COMPUTER.md](docs/design/PHONE_AND_COMPUTER.md).

## Test results

### 2026-12-23 W-27 designs in one folder (branch `claude/shared-folder`)

Windows, one browser worker, temporary folders only. Self-review only; the security review is open.

- `tools/designFolder.test.ts`: 16 passed. Path tricks, junctions, foreign websites, no or another sign-in, Funnel, too large, too many, broken files, a connection cut halfway, two writers at once, and the folder switched off.
- Browser, production build on `tools/host.mjs` (`shared-folder.spec.ts`, also in `npm run test:e2e:prod`): one emulated phone and one computer, 1 passed. Made on the phone, opened and changed on the computer, changed on the phone too, both kept; made while the folder cannot be reached, copied later; deleted, also while it cannot be reached.
- Browser, development server: `designs`, `phone`, `tabs`, `flow` and `my-shapes` specs, 44 passed. The folder is not offered there.
- Unit tests of `apps/web/src`, `packages/persistence` and `tools`: 830 passed, 4 skipped. Type check and lint of the changed files pass.
- NOT RUN: a real phone, Safari, real Tailscale (the test writes its headers itself), very large designs, a full disk, file links on Windows (junctions only), the other `test:e2e:prod` specs.
