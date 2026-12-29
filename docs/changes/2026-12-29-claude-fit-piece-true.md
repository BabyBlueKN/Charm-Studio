## Changelog

### Splitter fit tests on their side

The square test peg and its hole now use the same cut corners, bevelled tip and wider entrance as a split model. The standing piece and round pins are unchanged. The plan warns when a square peg on its side uses a standing test.

When several filaments match, the gap suggestion uses the date of the row it takes the gap from. Early combined results remember when a row was cleared so an older copy cannot bring it back.

## Test results

### Splitter fit tests on their side

Vitest passed 81 tests in fitPiece, fitResults, sharedLists, model and pegs.worker with one worker. Sections at the entrance, shaft and tip matched the real peg and hole for every marked gap. Editing the lying result for filament A left B's newer standing result selected. Older copies did not restore cleared rows in either sync order.

ESLint passed on all seven changed TypeScript and TSX files. Read by the lead. Nothing printed, and the changed lying piece was not sliced again.
