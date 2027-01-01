## Changelog

### Fixed
- After "Position for me", Undo no longer forgets a part whose place you hold, or that is locked in a design. It stays as it lies, and Undo can still lay it back once it is free. In a design, one locked part no longer keeps Undo from laying the others back.

## Test results

### Undo with a part that is held
- Two new tests, one for the list of several files and one for a design. Both failed first.
