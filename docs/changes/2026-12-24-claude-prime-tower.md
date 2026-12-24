## Changelog

### Room for a large prime tower

- Plates with many colours and thin layers keep more room for the prime tower. Bambu Studio refused such a plate before, because the tower reached beyond the edge. Where that much room is not there, 60 mm are kept as before.

### Filament of a plate with one colour

- "Show the layers" counted a plate with only one filament for the first filament in the list, whichever it was. It counts for the right one now. What an X2D flushes by itself is counted too.

## Test results

### Prime tower, 2026-12-24 (branch `claude/prime-tower`)

- Not printed. Bambu Studio 02.09.02.65 sliced 24 small blocks (`tools/bambu/tower-size.ts`, A1 and X2D, 2 to 8 colours, 0.08 to 0.2 mm): the tower is 21 to 73 mm wide, 78 with its brim. The plate with 8 colours at 0.08 mm was refused before.
- `packages/bambu3mf/test/towerSize.test.ts` (3 tests).
- `packages/bambu3mf/test/layers.test.ts`: a plate with one filament (new).
- Browser tests of the print pages (layers, order, look, check, settings, tab, purge piece, printing): 39 passed.
