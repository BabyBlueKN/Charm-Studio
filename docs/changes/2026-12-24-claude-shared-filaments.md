## Changelog

### 2026-12-24 - The same My filaments and My shapes on the phone and the computer (W-27)

- **Off by default**, with a switch of its own in the settings of the owner's server ([DEPLOYMENT.md](docs/DEPLOYMENT.md)). It waits for the lead's review.
- **A filament or a shape that is added, changed or removed on one device is so on the other too.** Both lists are joined, never replaced: for each filament and each shape the later change counts, and what was removed does not come back. The rule is written down in [PHONE_AND_COMPUTER.md](docs/design/PHONE_AND_COMPUTER.md), "The two lists".
- **The first time two filled lists meet, everything stays**, and what is on both is there once.
- **Without a connection both lists work as before** and are joined later by themselves.
- One short line beside each list says "On phone and computer", or that the computer cannot be reached, or that the list there is damaged, with the explanation behind "?". It is there only when this is on. "Save my list", "Open a list", "Save all to a file" and "Add from a file" stay.
- **Phone:** My filaments is first each time the filaments of a part are opened, when there are any.
- The name of a filament for screen readers also tells the number of rolls that is shown.
