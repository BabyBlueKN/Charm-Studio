## Changelog

### 2026-12-29 The Bambu Lab H3C with its own slots

- The H3C has a card of its own in the choice of printers. Before, it was under "Another printer".
- The program knows that it has nine tools, each with a slot of its own, and that the tool of slot 8 takes only thick TPU as the printer comes. "Load these filaments", "What is loaded" and the list of slots name slots 1 to 7 and 9. Before, it was treated like a printer with one AMS of four slots, so eight colors were called too many.
- With two printers, each takes as many filaments as it has room for.
- What is known of the printer, each with its source: `docs/H3C_FACTS.md`. No size of the cookie standard changes. Files for other printers stay the same.

## Test results

### 2026-12-29 Bambu Lab H3C

- Tests of the catalog, the slots, what is loaded and the sharing over two printers passed, with cases for the H3C. TypeScript, and ESLint on the changed files, passed.
- Slicing with the installed Bambu Studio: NOT RUN yet.
- NOT TESTED: no print, and no H3C was connected.
