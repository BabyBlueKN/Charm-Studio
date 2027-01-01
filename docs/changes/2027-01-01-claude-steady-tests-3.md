## Changelog

### Undo stays in Split

If placement finishes while you switch from Edit to Split and you keep the split, Undo takes back the cut and leaves Split selected. Edit keeps the placed shapes.

## Test results

### Split and shared model checks

With the old code, late placement made Undo reopen the model and select Prepare. The new test checks the selected tile, cut, placement and Redo. All 26 tests in three related suites passed. The browser check passed three times in a row.
