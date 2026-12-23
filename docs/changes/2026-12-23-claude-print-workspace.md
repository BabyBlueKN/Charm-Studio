## Changelog

### 2026-12-23 Print workspace: design, and a reader for sliced layers (W-65)

- **Design** of a fourth tab, Print, where all choices for printing come together and each layer can be looked at: [PRINT_WORKSPACE](docs/design/PRINT_WORKSPACE.md), with three drawings. Nothing in the app shows it yet.
- **`packages/bambu3mf/src/layers.ts`** reads the G-code that Bambu Studio writes: every line with its kind, width, height, filament and part, and the time, filament and flushed plastic of each layer. It takes the file in pieces and refuses what is too large.
- `tools/bambu/layers-check.ts` slices projects and measures the reader, `tools/bambu/layers-draw.mjs` draws the lines in Chrome.

## Test results

### 2026-12-23 W-65 reader for sliced layers (branch `claude/print-workspace`)

Windows, Bambu Studio 02.09.02.65 on its command line, a computer shared with other work. Self-review only. Nothing was printed or sent to a printer.

- `packages/bambu3mf/test/layers.test.ts`: 8 passed. Kinds, sizes and filaments, curves, flushing, time, pieces of any size, parts one after another, files that are refused.
- Sliced and read: a cookie set, three made-up figures in two print orders, and a private split figure in two print orders. The number of layers was the slicer's on all plates that were read; filament 0 to 2 % below its own total on the seven plates compared with the final reader.
- Slicing 10.5 s (cookie set) to 123 s (figure on 7 plates); reading 0.2 to 2.2 s for up to 49 MB and 1,431,000 lines; drawing 2,544,000 solid lines in 12 ms a frame on a Quadro P1000. The table is in the design.
- Not measured: another graphics card, a phone, a browser worker, Bambu Studio's window open meanwhile. Whether its command line runs `post_process` was not tried; the design refuses such files.
