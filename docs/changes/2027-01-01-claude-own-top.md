## Changelog

### Our support says itself how thick its closed top is

- The closed top of our smooth support was meant to be three layers. The slicer made it as thick as the print profile asks for, mostly 1 mm (9 layers of 0.12 mm), since a least thickness counts before a number of layers. The file now writes that thickness at the support itself, so that the app decides it: `belowDefaults.lid.topMm`.
- **Nothing looks different yet.** As long as `topMm` is null it is the thickness of the print. Sliced with Bambu Studio 2.9.2 for the A1 at 0.2 and 0.12 mm layers, with and without the new line: every one of the 10,153 and 15,257 lines is the same. "Support test 5" prints thinner tops beside it; its ratings decide the number.
