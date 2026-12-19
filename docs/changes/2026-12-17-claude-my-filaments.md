## Changelog

### My filaments, and a filament as a part's colour (W-23a)

- Colour in Cookie Cutter now offers "Any colour" or "Filament", and the 3D Editor's Filament section has the same choice. Pick a colour from every brand, to look at it before buying, or switch to "My filaments". The choice shows the colour and finish in 3D and puts the filament in the project, as one undo step; trying colours does not fill the project with them, and one with its own settings or nozzle stays (`printWith`). Locked parts keep theirs.
- My filaments is a list kept in this browser, never in a design or a settings file. "I have this one" adds a colour, with the number of rolls. "Add from a list or an order" reads pasted text: Bambu Lab's colour codes with their quantities, or filaments by brand, name and colour. A post code, price or date is never taken for one, and what it does not know it names instead of guessing. An order adds rolls; opening a saved list sets them. The list can be saved to a file and opened again (`printing/ownedFilaments.ts`).
- The filament page of the printer settings has the same switch, and the 3D Splitter's "My filaments" is this same list, now with rolls and with adding from an order. What was on the Splitter's first list is taken over.
- Until a part has a filament of its own it shows the first one chosen, as it is printed; the app says so. "Take all filaments off" brings the free colours back, as one undo step. Cookie Cutter no longer lists a filament under "Also changed", since it is shown there now. Saving a cookie set is not affected: those files are still shapes only.

## Test results

### My filaments (2026-12-17, Windows, Chrome)

- Unit tests: an order with codes and quantities, a typed list with similar names (Tough and Tough+, Silk and Silk+), every Bambu Lab and Polymaker colour found by its own name, saving and opening a list, broken data; filaments on parts with undo.
- `my-filaments.spec.ts`: from a pasted order to a coloured set, a second part, undo, marking a colour as owned, after a reload, saving the set; taking filaments off; both themes at 1024 px with an accessibility check; the 3D Editor and the filament page.
- An independent review found wrong readings of orders, a custom filament that was lost and locked parts that could be changed; all are fixed and in the tests.
- Not done: no real Bambu Lab order e-mail was tried, only its layout; two-colour and gradient spools show their first colour in 3D (W-23b); screen colours are the makers' published values and were not compared with prints (W-23c); the 3D Splitter matches filaments to a model but does not colour its parts with them.
