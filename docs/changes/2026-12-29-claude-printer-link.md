## Changelog

### Print: how the printers at home are, and what is in their slots

- New on the Print page, when it is switched on (off by default, docs/DEPLOYMENT.md): a line for each Bambu Lab printer at home with its state, progress and time left; opened, the name of the print, the layers and what is in every slot of the AMS and outside.
- "What goes where" takes over what is in the printer: a filament that is there already is named with the slot where it is, the others with an empty slot, or with what has to come out.
- With two printers of one model the list asks which of them is meant.
- It only listens, with the access code that `npm run printers:add` keeps in a file on the computer. It cannot start, stop or change a print, needs neither LAN mode nor Developer Mode, and nothing goes to Bambu's cloud.
- Only for the owner's sign-in. Another account or program on the same computer could pretend to have it and see what the printers are doing, but gets no access code. The access code goes to the printer of the first time only.

## Test results

### The printers at home, 2026-12-29

- `tools/printers.test.ts` (29): against a pretended printer with a certificate of its own: what it says, changes, a wrong access code, another printer, a changed certificate, one that cannot be saved, who may ask, two servers on one file, a certificate that stays forgotten, numbers that stay, links into the folder of the app, messages that are no report, `npm run printers:add`, and that nothing but the question for its state is ever sent. `apps/web/src/printers/printers.test.ts` (17). Browser: `apps/web/e2e/printer-link.spec.ts` (2), both themes, axe.
- Not tried with a real printer. The names of the messages come from open projects, not from Bambu.
