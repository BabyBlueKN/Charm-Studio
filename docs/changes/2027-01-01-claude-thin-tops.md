## Changelog

### Added
- Print, "Parts to print": "Smoother rounded tops" for a file. Parts with a rounded top that shows, such as a head, get thin layers from where the steps of usual layers would show, and only there. Small parts, flat tops and steep ones are left as they are. When the size changes, the height moves along.

## Test results

### Smoother rounded tops
- 2027-01-01, claude/thin-tops: `roundTop.test.ts` (2 tests), one test in `sheet.test.ts`.
- A downloaded figure of 26 parts: three parts get thin layers, the head from 55 of its 65 mm up. By the app's own estimate all of it takes 223 min, and 210 min without.
- Not printed.
