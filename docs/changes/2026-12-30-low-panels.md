## Changelog

### Fixed
- 3D Editor: on a low window all tools, with Mechanical, fit in the column again without scrolling.
- 3D Splitter: the steps Cut and Connectors are a little lower, so cutting needs no scrolling on a 900 px high window.

## Test results

### Height of the tool column and the Splitter's panel
- `editor-tab.spec.ts` "slim column" 2 of 2 and `panel-heights.spec.ts` "the four steps" pass in Chrome on Windows, the second also in a wide font (Verdana): cut 740 px, a joint 769 px.
