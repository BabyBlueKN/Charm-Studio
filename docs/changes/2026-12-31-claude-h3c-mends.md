## Changelog

### H3C loading, positioning and tower messages

- Reserve tool 8 for 2.85 mm TPU. Flag a second thick roll on a plate.
- Leave other parts where they are when positioning one. Undo, redo and reopen a tilt with its foot. Only designs with tilt feet need recipe version 5.
- Split sequential plates by filament capacity. Explain when one object needs too many colors.
- Name the purge block before saving and in the save summary when neither the cup nor the usual tower fits.

## Test results

### H3C-MENDS on 4f4e0d06e

- Reproduced all five faults with synthetic shapes on the branch baseline. No slicing or printing. Independent review pending.
- H3C preserves unaffected archives compares full 3MF bytes by SHA-256 with the ZIP clock fixed. HEAD and the working copy matched on the H3C cube (161df68f80f5), two-color H3C block (5a4a6e13d849), two-color N6 block (37d766669c18) and sequential H3C job (c34b410c513f). Full hashes are in finalJob.test.ts.
- All 14 finalJob tests passed, including the saved paint marks for ten colors and print head clearance with purge pieces. Loading ignored rolls in incompatible tools. The preview named the block, showed the cost and matched the saved tower switch.
- Position, tilt and save summary passed together. The tilt test exceeded 60 seconds under load and passed with the same 200-second limit as the nearby model test.
- Lint passed with 10 warnings in unchanged files. Typecheck passed.
