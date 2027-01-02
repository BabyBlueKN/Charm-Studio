## Changelog

### Removed print settings and room for rails (Jan 1, 2027)

- A setting removed from the print list stays off when the design comes back. If Edit changed that setting, Print uses the new value and names the choice it could not keep.
- New grid cuts save the maximum rail depth with the step. Before joining a small piece near the plate limit, Split checks the width and depth with the rails in place. A groove takes no extra room. Older steps without this size keep their original joins.

## Test results

### Print list and grid cuts (Jan 1, 2027)

- Before the fixes, walls and filling came back after removal. A joined piece reached 206.5 mm on a plate with 206 mm available. New steps lacked the saved rail depth.
- After the fixes, 133 tests passed in seven files with two workers. They covered changed settings in Edit, old and new steps, a rotated plate, a rail starting inside the joined width and a rail carried only by the neighbor.
- A temporary comparison against batch 64 (4734622e1) replayed older steps on 120 generated branched bars from 300 to 700 mm near the plate limit. All 120 results matched, including mesh arrays byte for byte, piece order, rail roots and joints. The comparison files were removed.
- Typecheck and ESLint on the changed files passed. No test limits changed. No full suite, browser run, physical print or independent review.
