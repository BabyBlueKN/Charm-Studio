## Changelog

### Print: "Load these filaments"

- The Print page compares what a print needs with what is in the printer: what is loaded, what goes in and where, what comes out, what is not at home and has to be bought. A roll of the same material that looks nearly the same is shown side by side and can be taken with one press; another material never is.
- With more filaments than slots the plates come in the order that needs the fewest changes. A roll that may run out is said when the printer tells what is left.
- Without a connection to the printer one can say what is in each slot, or press "I have loaded these" for the whole list, with Undo; it is remembered in this browser, for each printer where there are several of one model. Which of them prints is remembered too, by a number without its name, and is known while the computer at home does not answer. With several lists the button goes on to the next one that is not done, and Undo goes when another design is opened.
- The printers are on the first page of the phone too, and a problem is named with its number.

## Test results

### Load these filaments, 2026-12-29

- `apps/web/src/printers/load.test.ts` (19): materials, near colours, plates in several orders, rolls that run out, faults, what a person says. Browser: `apps/web/e2e/printer-link.spec.ts` (3), with the phone at 375 px, both themes, axe.
- Not tried with a real printer.
