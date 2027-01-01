## Changelog

### Fixed
- Print: a model made in Edit is no longer printed weaker than a figure. It gets at least three walls with a 0.4 mm nozzle, closed tops and bottoms and a filling of 15 %, and a thin part such as a leg or a peg one wall more. Before, it got the two walls of the printer's own profile. What you choose yourself goes first. Cookie cutters, stamps and handles keep their standard, and a file opened from a designer keeps its own settings. A model in the same design as cookie parts gets the least strength too.

## Test results

### The least strength of models made in Edit
- 2027-01-01, claude/strong-models: `strongModels.test.ts`, with made-up blocks and a made-up cookie set. It also has blocks beside the cookie set, in three qualities. Without the change the block has two walls, four top layers and no least thickness of the bottom. 258 tests of printing pass. Nothing was printed.
