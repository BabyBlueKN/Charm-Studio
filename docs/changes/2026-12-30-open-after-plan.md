## Changelog

### Fixed
- 3D Splitter: opening another model while a list of parts is open no longer asks whether to close the first one, once its last change is kept.

## Test results

### Opening another model after a list of parts
- `kept.test.ts` 10 of 10 and `keepSafe.test.ts` 11 of 11 pass; before the repair the first one stopped at the question.
