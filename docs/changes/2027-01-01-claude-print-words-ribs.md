## Changelog

### The second nozzle also counts the filament that only the support takes (2027-01-01)

- On a printer with two nozzles, the roll outside is the one with which least is thrown away. For parts of two or more colors, a filament that only the support uses, such as the layers a part lies on, was left out of that count, so it was changed in and out of the shared nozzle at every place the support touches. It counts now, and hangs outside where that saves most.
- Parts of one color, and prints that are all for the main nozzle, stay as they were.
- "Position for me" no longer says that thin fins hold a part before they are made: it says that they would hold it.

## Test results

### The second nozzle and the support (2027-01-01)

- `packages/bambu3mf/test/touchFilament.test.ts`: a new test with a post, six boards over nothing and a top in a second color fails on the code before (the color of the part was chosen).
- The same made-up part sliced in Bambu Studio for a printer with two nozzles, by which filament hangs outside: the one under the boards 1 h 38 min and 33.9 g, the color of the part (chosen before) 2 h 34 min and 35.4 g, the second color 2 h 19 min and 54.2 g. Not printed.
- Our thin ribs in all four figure profiles, one made-up board sliced: 249 mm³ of ribs in Speed, 253 to 256 in the others; on thin walls 3217 against 3402 to 3472. Walls of one width were already given to them in Speed; without that it is 162 and 2288. `packages/bambu3mf/test/slimWalls.test.ts` covers all four profiles now.
