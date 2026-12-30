## Changelog

### 2026-12-29 A new name starts without a warning, and a large cookie says so

- The page for a name or text makes the thin parts of a new cookie's letters thicker by itself, as the phone does. The usual font stays Bút Lụa. "Use the letters as they were" puts them back. Letters of a saved design stay as they are.
- "Thin parts of the letters are now thicker" is only said when something was made thicker.
- A cookie with words that is wider than 110 mm says how wide it will be, with a button that puts the words on more lines. Nothing changes before it is pressed. The box for the words shows up to four lines.
- "See all" beside the ready-made cookies opens the page for shapes.
- The Save step on the phone: "One thing to look at" stands above the tiles, and the lines about the print time and about support are in plain words.
- On the phone, a name of which a few places stay thin gets the thicker letters when that leaves fewer thin places. Before, all its letters went back to thin. Capitals under 6 mm stay as they are drawn, since thicker ones run together.
- With the least gap set to 0 by hand, thicker letters no longer keep pin holes under 0.25 mm.
- A design of several names that was kept earlier under its first name is found again, so opening it does not add it a second time.
- The two rules for places of a cutter that are too tight (thin walls joined, narrow slots filled) are now approved by the owner and part of the standard. The program already worked this way.
- No size of the cookie standard was changed.

## Test results

### 2026-12-29 A new name starts without a warning, and a large cookie says so

- Unit tests: words broken into more lines (breaks that are there stay, one long word stays whole); the phone takes the letters with the fewest thin places left, and the plain ones where capitals are under 6 mm.
- Unit tests that failed before: a small loop with the least gap at 0 is closed (openings from about 0.3 mm stay); a kept design of two names is found under its first name.
- More room between the letters was tried on 24 names at capitals of 7.5 and 10 mm, with 0.3 and 0.54 mm more: in most of them it left more thin places and more filled corners, because the font joins its letters. So no room was added.
- 25 names at 50, 65 and 80 mm: the phone went back to plain thin letters in 20 of 75 cases before.
- In the built app: the first words have no warning; "Happy Birthday Emma" goes from 150 to 107 mm wide, "Chúc mừng năm mới" from 127 to 95 mm, "Merry Christmas Grandma" from 161 to 109 mm.
- Browser tests (`cookie-walk.spec.ts`), for GitHub: no warning on a new name, the large cookie and its button, "See all". Four older tests follow the new words and the thicker start.
- The limits of 110 mm and 6 mm were chosen by eye. Nothing was printed.
