## Changelog

### Splitter: a click beside a tick no longer cuts

- "Cut it" stays in view over the list of parts. With wide or large letters a tick could lie half under it, and a click on the middle of the tick started the cut. A strip above the button now takes such a click and does nothing. "Make parts" has it too.

## Test results

### 2026-12-30, the strip above Cut it

- Found on GitHub's machines, whose letters are wider: the walk test cut the figure 15 of 15 times instead of taking a tick away. On this computer 0 of about 1,000 clicks.
- split-walk.spec.ts clicks 3, 5 and 8 px above the button at five window heights: no tick changes and nothing is cut.
