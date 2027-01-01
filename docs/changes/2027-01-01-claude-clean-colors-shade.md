## Changelog

### Parts of one color no longer print their painted shadows in other filaments (2027-01-01)

- After a cut, a part that has a second color as well, such as hair with a gem on it, kept every painted shadow of its main color: brown lines in yellow folds, dark smears on a red flower. Each was printed in another filament. Such shade now takes the main color: lines too thin to be printed, and light and shade that runs softly into it.
- Only where the main color is strong and there are at least 100 mm² of it. On skin, white and other pale colors, and on something as small as a mouth, nothing changes. Gems, belts, and dots that are a pattern stay.
- Nothing to choose: it is part of "Clean colors", and one click there still shows the colors as painted.

## Test results

### Painted shade on parts with a second color (2027-01-01)

- `packages/mesh/test/cleanColours.test.ts`: 31 of 31. Two of the three new tests fail on the code before: shadow lines beside a gem, a belt and dots; and soft light and shade beside a gem. The third keeps the dark line between two lips.
- Measured on the cut parts of seven private figures, the skin that would print in another filament than the main one of its part: 728 to 341 mm², 4169 to 3498, 322 to 208, 246 to 235, 84 to 72, 399 to 395 and 3207 to 3009. Much of what is left is meant, such as a pink skirt with a pale underside. Looked at before and after from four sides. Not printed.
