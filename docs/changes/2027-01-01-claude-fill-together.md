## Changelog

### Changed
- Print, the four profiles: the filling inside a figure is printed every few layers, as thick as the nozzle allows, and the time on the cards counts it. What shows stays the same.

## Test results

### Filling printed every few layers
- 2027-01-01, claude/fill-together: seven parts of one figure sliced for the A1 with a 0.4 mm nozzle, with and without it. Speed 2 h 02 instead of 2 h 12, Balanced 2 h 56 instead of 3 h 10, Quality 3 h 55 instead of 4 h 35, Ultra 4 h 15 instead of 4 h 58. The steps of the skin are the same to a hundredth of a percent. The plates weigh 1.2 to 1.6 g less. How firm the parts are has not been tested, nothing was printed.
- `figureProfiles.test.ts`: all four have it, so that none is weaker than another. `estimate.test.ts`: the estimate gets shorter, the more the finer the layers, and not for a solid part.
