## Changelog

### Print: several files on shared plates

- New on the Print page: "Print several files". Add 3MF, STL, OBJ and GLB files, several at once by button or drop, and the parts of an open split. The list shows from which file each part comes, with copies and one click to leave out what is printed already.
- A part can be dragged on its plate or to another plate; the others stay where they are. "Hold" keeps a part or a whole plate in place while the rest is arranged again. Parts that are in each other's way are named, and nothing is saved until that is put right.
- Print settings and plate layouts inside a slicer project are not taken over.

## Test results

### Several files on shared plates, 2026-12-28

- `packages/bambu3mf/test/stay.test.ts` (8), `apps/web/src/export/sheetParts.test.ts` (4), `apps/web/src/print/sheet.test.ts` (5). Browser: `apps/web/e2e/print-files.spec.ts`.
- Not tested in print.
