## Changelog

### 2026-12-31 Solid plastic around nearby holes and narrow nuts

- Nearby threads and inserts can share a single solid region in a Bambu project. Each hole keeps its full reinforcement width and depth, 100% zig-zag fill and at least six walls. The shared region also fills the small spaces between the rings. Separate depths and distant holes keep separate regions. The print summary counts holes.
- Reinforcement now starts looking for plastic close to the thread so a nut with thin sides keeps its solid region.

## Test results

### 2026-12-31 SOLID-RING export checks

- The 15% M12 regression with a 14 mm hex exterior and major-diameter bore failed before the fix. The saved project contained only a normal part.
- The synthetic 6 by 3 grid uses 9.2 mm reinforcement diameters on 9.2 mm centers. File checks cover the modifier count, full radial coverage, perimeter, fill, walls, filament inheritance and unchanged base density.
- Vitest passed 61 tests across solidRound, project, writer, figure and densePlaces. The M12 fixture retained its modifier. The grid saved one modifier for 18 holes with less than one third of the separate circular perimeter. This measures the file boundary only.
- Native round trip, slice and physical tests were not run. Compare the same 18-hole plate with separate and shared regions. Check time, filament, starts and stops, and layer coverage at every hole and below blind floors. Repeat the M3/M4 pocket check and inspect the narrow M12 nut. Estimates still approximate the fill from individual rings.
