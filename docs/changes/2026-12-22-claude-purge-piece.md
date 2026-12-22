## Changelog

### 2026-12-22 - A purge piece for each part when parts are printed one after another (CX-52)

- **Save for Bambu Studio in the 3D Splitter asks for the print order of painted parts** (owner, 2026-12-22): all parts together, as before; one part on each plate, each with its own prime tower; or one part after another. The choice is kept in this browser.
- **One part after another**: Bambu Studio makes no prime tower then, so each part with several filaments gets a purge piece in the same object: a column with a place for every filament, as high as the last change, only in filaments the part uses on that layer. Three sizes: 12, 25 or 45 mm³ of each filament after a change. The app says how many grams go to waste.
- The piece stands where Bambu Studio prints it first after every change: further from the part than the part's own areas are from each other, on every layer with a change. The rule and how it was checked: [BAMBU_COMPATIBILITY](../BAMBU_COMPATIBILITY.md).
- Parts are laid out with the room the print head needs, from the printer's own settings: at least 73 mm between parts on the A1, and only one part higher than 25 mm in a row, printed last. So fewer parts fit on a plate.
- Parts in one colour are on plates of their own colour, as before, and need no piece.
- Known: this uses more filament and time than one part on each plate. In Bambu Studio the part and its piece must be moved together, and Arrange moves them as one. Sliced only: that the colours come out clean, and that a tall piece stands, is NOT TESTED in print.
- An exported object can hold several parts with settings of their own (`ObjectInput.extra`), and a plate its own print order.
