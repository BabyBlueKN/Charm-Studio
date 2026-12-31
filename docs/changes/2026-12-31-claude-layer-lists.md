## Changelog

### 2026-12-31 Fine layers that Bambu Studio left out

- An opened Bambu Studio file with its own variable layer heights keeps them when the first layer is changed here. Before, Bambu Studio dropped all of them without a word and printed even layers.
- When the layers of a sliced part differ from the ones it was given, Print says so in one line, "Printed in other layers than asked", with the place. It holds nothing up.

## Test results

### 2026-12-31 Fine layers that Bambu Studio left out

- Rule found by slicing made-up shapes with Bambu Studio 02.09.02: a list of heights is dropped when its end is more than 0.001 mm off the top of the object, or when its first layer is not the first layer of the file.
- New `tools/bambu/layer-lists.ts` saves 22 made-up cases with the app's own code for two printers (tilted, scaled, joined foot, lid, towers, thicker and thinner first layer, 0.2 mm nozzle and others) and slices them: 44 slices, none lost its layers. Not part of the tests on GitHub, as it needs Bambu Studio.
- An opened file with another first layer lost its layers before (new test, failed first). Sliced after the mend with 0.26 and with 0.12 mm: the layers are there.
- The new line in Print was tried on those 44 slices, where it is quiet, and on five files spoiled on purpose, where it speaks each time. Not tested in print.
