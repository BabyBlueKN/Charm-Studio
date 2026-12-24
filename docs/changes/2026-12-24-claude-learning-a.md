## Changelog

### Learning from use: the lines of a picture start the way you like them (W-72a)
- The app keeps what you decide about Line thickness and Smooth lines of a picture, in this browser only. After a few pictures a new one starts between the usual lines and yours; under the sliders stands "From your last 6 pictures", with "Back to usual". One Undo gives the picture as it was imported.
- A decision is what is there when you save the design, export it or go on to printing. Trying things out, or closing the design, is none. What the app proposed and you left alone counts a quarter, so it does not confirm itself.
- Settings has a new page, "What I learned": what you usually choose and where the next picture starts, a button to forget one or all of it, and the switch "Learn from what I do". Off keeps nothing new and uses nothing.
- A learned thickness is never under 0.5 mm, changes all lines by the same amount, stays nearer to the usual one where lines have no room, and is not used when it would leave more parts too thin to print or bring a new warning. Designs you already have and the cookie standard do not change.
- New package `packages/learning`: the record of decisions and the learner, for the later steps too.

## Test results

### Learning from use, step a (W-72a), 2026-12-24
- Unit: `packages/learning` (record: limits, versions, broken entries, no names; learner: odd values, situation, a proposal left alone 10 and 40 times does not drift), `pictureLines.test.ts` (each safeguard on its own: 0.5 mm, no room, thinner pieces, a new warning; one Undo gives the lines as imported; off writes and reads nothing; a change still being worked out is waited for; another design opened meanwhile is no decision; filled eyes after Undo and Redo).
- Browser (Chrome): `learning.spec.ts`, 6 tests with the goat picture and made-up decisions, with axe, light and dark, 1440, 1024 and 768 px, Verdana and 125 % letters.
- On the goat, usual lines of 0.8 mm and 0 % start at 1.2 mm and 25 % after six pictures left at about 1.4 mm and 42 %. On the jumpsuit fewer than 95 % of the lines can follow, so its thickness stays the usual one.
- Not tested: real decisions over weeks, Safari and Firefox, a print.
