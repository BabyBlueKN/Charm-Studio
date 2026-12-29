## Changelog

### Print: the plate warning learns from prints that came loose

- When a figure is saved, the app keeps on this device how well its weakest part stands on the plate, whether that has a brim, and whether the app had warned. What you answer about the print afterwards then says something about the plate.
- After two prints that came loose although the app had said nothing, "may come off the plate" is said earlier on that printer, with that filament and with or without a brim. One print changes nothing. It gets no looser by itself: once three prints held that only the earlier warning named, "Back to the usual warning" is offered beside it. Cookie designs keep the usual warning.
- It is measured as the warning is, by height against the width a part stands on. Results kept before in another measure stay and are used for nothing.
- The filament that is only used for the contact layers of the support no longer hides which material the parts were printed in.

## Test results

### Learning how prints hold, 2026-12-27

- Unit tests with made-up prints: tall thin arms that came off without a brim and held with one, one print alone, a print that is counted once, prints that held, the way back, the old measure, another printer, filament and brim. A browser test goes through the same on the Print page. No real print has moved the limit yet.
