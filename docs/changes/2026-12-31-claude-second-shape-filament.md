## Changelog

### A support shape in another color keeps its color

A part can come with a second shape, such as a holder below it. When only that shape used a filament, the filament was left out of the file: saving stopped with "Object 2 has no filament", and with plates made by color the shape was printed in the color of the part. The filament is now in the file, the shape prints in it, and the plate keeps room for the prime tower that two filaments need. Files whose parts use one filament each stay as they were.

## Test results

### A second shape with a filament of its own

`packages/bambu3mf/test/secondShape.test.ts`: five cases, all red before the change. The filament and the number of each volume are read back from the file, layer by layer, by color, by object and with a plate for each part. A color that is only painted on the second shape stays too.
