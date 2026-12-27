## Changelog

### 2026-12-27: Small parts whose layers begin in the air

- **"Look at these"** on the Print page now also finds small pieces of a layer that begin with nothing below them, or as a speck on support alone, and stay alone for several layers. The line names the part and says what to do: "Eye starts in the air: lay it on its flat side, or hold it". On a small part, up to 20 mm, it is among the worst faults, since the nozzle can pull all of it along.
- For a split model there is one button, **Lay it flat**, where the part does not lie like that already.
- The limits (`lookDefaults` in `packages/defaults`) are from one real plate on which such a part failed, and careful guesses. The slicer's own mark for walls that float is not used: good plates have hundreds of them.

## Test results

### 2026-12-27: Small parts whose layers begin in the air

- **Five sliced plates**, looked at by hand: named on the two whose small parts began in the air or on specks of support, one of which failed in print; silent on three on which the same parts lie flat. Those three have not been printed yet. The largest, 800,000 lines in 690 layers, takes about 4 s longer to look at, beside the page and not in its way.
- `tools/bambu/look-check.ts`, 14 made-up shapes sliced with Bambu Studio 02.09.02.65 with and without support: 10 faults found, none false, none missed, as before.
- `apps/web/src/printing/lookFor.test.ts`: a rim that begins as specks over nothing, over a pillar and over support; one that begins wide; specks that end, a slope and a hole that closes, which are not said.
- **Not tested:** a print that shows the limits are right.
