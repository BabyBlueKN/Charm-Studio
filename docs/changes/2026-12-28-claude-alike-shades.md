## Changelog

### Print: alike shades as one filament, before anything is sliced

- Where two filaments of a figure look alike and do not touch each other on it, the Print tab offers under "Colours" to print them as one, with about how many changes and grams that saves. Each has its own "Undo". Two shades that meet are never offered, as only their colour tells them apart.
- What meets is looked at with the colours as they are printed: cleaned, and with what was painted on by hand.

## Test results

### Alike shades as one filament, 2026-12-28

- `apps/web/src/print/alike.test.ts` (which are offered, into which, what is said), `apps/web/src/split/inkChoice.test.ts` (choosing and undoing), `packages/mesh/test/nearColours.test.ts` (what meets). The row on the page has no browser test yet.
