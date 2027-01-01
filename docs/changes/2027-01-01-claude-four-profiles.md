## Changelog

### Changed
- Print, figures and models: there are four choices now, Speed, Balanced, Quality and Ultra, instead of Fast, Balanced and Fine. All four are as strong. They differ in how fine the outside gets.
- In Speed, Balanced and Quality the layers follow the shape by themselves: thin on gentle slopes that show, where thick ones are seen as steps, and thicker on steep walls. Ultra has the finest layer everywhere. A layer height of your own still goes first, and "Variable layer height" can be switched off. Parts of several colors that are printed together keep even layers.
- Ultra starts from the printer's finest profile, so it is in nothing coarser or quicker than Fine was. Quality starts from the fine one nearest to its layers, Speed and Balanced from the standard one.
- All four close the bottom with at least 0.6 mm, also where the layers are thin.
- With contact layers, or with a prime tower, the page says why the layers stay even.
- Each choice prints the outside wall slower than the printer's own profile: with a real filling a layer takes so long that the cooling no longer slows it down.
- A choice that was kept before opens as the nearest one: Fast as Speed, Balanced as Balanced, Fine as Ultra.
- Cookie cutters, stamps and designs of the 3D Editor are as they were.

## Test results

### Four profiles for a figure
- 2027-01-01, claude/four-profiles: `figureProfiles.test.ts` (made-up dome: layers, speeds, heights chosen by hand), `quick.test.ts` (Speed is quicker than Balanced, that than Quality, that than Ultra, on every printer), `strength.test.ts`, `named.test.ts`, `quickWay.test.ts`. On every printer and nozzle Ultra is compared with the finest profile of designs in twelve settings.
- First values, estimated in the app. Not sliced yet and not printed.

### Hanging skin with the four profiles
- 2027-01-01, claude/four-profiles: the three parts of a real print that came out in loops at 0.2 mm layers, with 75, 77 and 66 mm2 of hanging skin, have 21.7, 5.9 and 15.3 mm2 by the layers of Balanced (Speed 32.0, 11.4, 27.6; Quality 4.0, 3.4, 11.1; Ultra 4.0, 3.4, 11.0). One would fall below the 8 mm2 from which it is said. So the check before saving judges every part as if its layers were at least half a nozzle thick, 0.2 mm, until a print shows that fine layers hold such places: all four profiles name the same three parts, and none of the four that came out well.
- `figureProfiles.test.ts` has a hem that all four name; without the change none does. `one-check.spec.ts` stays as it was.
