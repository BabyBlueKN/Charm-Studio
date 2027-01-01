## Changelog

### Changed
- Print, figures and models: there are four choices now, Speed, Balanced, Quality and Ultra, instead of Fast, Balanced and Fine. All four are as strong. They differ in how fine the outside gets.
- In Speed, Balanced and Quality the layers follow the shape by themselves: thin on gentle slopes that show, where thick ones are seen as steps, and thicker on steep walls. Ultra has the finest layer everywhere. A layer height of your own still goes first, and "Variable layer height" can be switched off. Parts of several colors that are printed together keep even layers.
- Each choice prints the outside wall slower than the printer's own profile: with a real filling a layer takes so long that the cooling no longer slows it down.
- A choice that was kept before opens as the nearest one: Fast as Speed, Balanced as Balanced, Fine as Ultra.
- Cookie cutters, stamps and designs of the 3D Editor are as they were.

## Test results

### Four profiles for a figure
- 2027-01-01, claude/four-profiles: `figureProfiles.test.ts` (made-up dome: layers, speeds, heights chosen by hand), `quick.test.ts` (Speed is quicker than Balanced, that than Quality, that than Ultra, on every printer), `strength.test.ts`, `named.test.ts`, `quickWay.test.ts`.
- First values, estimated in the app. Not sliced yet and not printed.
