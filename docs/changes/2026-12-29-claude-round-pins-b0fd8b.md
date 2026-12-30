## Changelog

### 2026-12-29 - 3D Splitter - Round pins in holes of drill sizes

Asked for by the owner: a round hole can be cleaned, or made wider, with an ordinary drill bit.

- **A new connector, "Round pin"** (`packages/mesh/src/roundPin.ts`, kind `dowel`), beside None, Peg and Taper. Both parts get a straight round hole of one width, in line with each other. The holes are drill sizes: 1.5, 2, 2.5, 3, 4, 5 and 6 mm.
- **The pin is printed as two halves** that lie on their flat side, without support, with the layers along the pin. Two halves fill the hole; one alone goes in too, but is looser. The halves are saved with the parts, all lying flat, with their number.
- **What a half allows for:** the room in the hole, a line of glue between the halves, the wider first layer at the flat side, and what the printer makes smaller. All of it stands in one place (`splitterDefaults.pegs.loose.round`).
- **Which drill bit:** the joint, the list of what to print and the assembly sheet say it, with the nearest inch bit and how much that one differs.
- **Room for the bit:** 1.2 mm of wall stays round the hole also after drilling to the next size up, and nothing of the part stands in the way of the bit.
- **Two pins where there is room.** With one the part can turn; the joint says so and offers the square peg.
- **Sliders at once:** how many (1 to 3), drill size, depth and room.
- **What goes in the holes** is chosen under Round pin: two halves, 1.75 mm filament (2 mm holes), or the built-in pins there were. The connectors of splits kept before stay as they were.
- **Pegs, pins and filament are fitted in half the time:** the many sizes and places tried in a joint are held against the part round that joint, not against all of it. On a joint between parts of 170,000 and 400,000 triangles 79 s became 39 s for a round pin.
- **A test piece for the pins:** a small block with holes and pins of three snugness steps. Every hole and every half carries its number, large enough to read: the same numbers go together, and a higher one is tighter. The tag with the number is also the grip to turn a pin by.
- **Magnets are the fifth connector in the row**, for all joints and for one, no longer in a fold-out. Beside each size stands the bit that cleans its pocket (5.2 mm for a 5 mm magnet), with the word to do it by hand and not to drill deeper. The warning about swallowed magnets stays with them. A single magnet can also have a round pin beside it against turning.
- **One pin that the part can turn on**, for an arm that is too thin for a ball: glued into that part only, which the list of what to print and the assembly sheet say. Its hole is not made wider later, so 0.84 mm of wall is enough, and a 2 mm hole fits in 3.7 mm.
- **Walls are kept everywhere:** a cut beside a locked round pin, a second pin and a new magnet pocket all leave 1.2 mm also after the next bit. Pins of one width but with different room are counted, printed and listed apart.
- The room of a round pin can be less than 0, as the tight pins of the test piece are.
- Choosing another connector for all joints takes the magnets out too, also when only some joints have them, and also for Taper: one step, which Undo takes back.
- **Peg layout 14** goes with it. Splits kept with an older one stay as they were until a round pin is chosen in them, and then only that joint changes.
- **Another connector chosen after a round pin:** the settings that only a round pin has (a part that turns on it, room of less than 0, three of them) are let go, in the cut tools, in the plan and for a joint. They stayed behind, and the whole design could then not be opened again. A design kept that way opens now, without those settings, and says so. A plan with Filament or Round pin chosen for a part is there again when the design is opened; it was dropped without a word.
- Small parts still get no pin by themselves.
- The sliders of connectors were only 20 px long; they have room again.
- NOT TESTED in print.

## Test results

### 2026-12-29 - round pins - local verification

- `roundPin.test.ts` (width and place of both holes, halves lying flat, wall after the next drill size, way for the bit, one pin and several, a locked part with a pin, a pocket beside a pin, one that turns, the test piece), and additions to `filamentPins.test.ts`, `sheet.test.ts`, `recipe.test.ts`.
- In the browser by keyboard, with undo and axe, in both looks (`round-pins.spec.ts`); magnets in one joint and in all of them (`magnets.spec.ts`).
- NOT TESTED in print.
- A part that comes off beside the way of its cut: with a square or half round loose peg, a round pin or filament, at 0, 6, 9 and 12 degrees, the finished part goes on along the free way and nothing is in its way; straight down the pegs would be. New test in `loosePeg.test.ts`: 4.
- The file name of a test piece rounds the width to two decimals (it could read "2.1213203435596424 mm").
