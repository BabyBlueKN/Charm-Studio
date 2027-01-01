## Changelog

### Added
- Print, "Parts to print": a 3MF file from a slicer has one size for all of its parts, in percent, so that they still fit together. "Set by height" works it out from how tall the finished figure is as designed and how tall it is wanted.

## Test results

### One size for a slicer's file
- 2027-01-01, claude/one-size-a-file: one test in `sheet.test.ts`.
- Looked at in the app with a made-up file of three parts: 144 mm as designed and 120 mm wanted gives 83.3 %.
- Not printed.
