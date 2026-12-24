## Changelog

### 2026-12-24 - Inventory: a main tab with your filaments, kept in a CSV (W-71)

- New main tab "Inventory" after Print, on the computer and on the phone, with the sub tab Filaments. A table with colour, brand and product, colour name, hex code, rolls and grams left; PLA first, search, rolls with - and +, everything else on opening a row. Another kind of item later is one entry in `inventory/InventoryTab.tsx` and its columns.
- The list is `Filaments.csv` in the folder of the designs. A change by hand comes into the app by itself, a change in the app goes into the file. Comma, semicolon and tab, any order of columns, own columns and own rows are kept; a row that cannot be read is named by its line and left as it is. While Excel holds the file, the app says so and tries again.
- `my-filaments.json` is taken over once and moved to the folder for deleted files.
- Filaments the catalogue does not know are kept with brand, product, material, colour and hex, and can be chosen: they are printed with the general settings of their material, and the app says so.
- A new roll has 1000 g; grams left can be changed in the app and in the file. Counting down and warnings follow by themselves.
- Adding: from a list, or by hand from the catalogue or free. A list is always checked in a table first, with its Undo afterwards.
- "My filaments" in every picker uses this list. Without filaments it says so in one line, with a button to the tab. The second switch "All brands / My filaments" on an opened colour in Print is gone.
- Without the folder the list stays in the browser, with Open a CSV and Save as CSV.
- The top bar is laid out again when only the letters grow, and has one more tight step (signs in place of Create and Export), so that the sixth tab fits.
- Design notes in `docs/design/INVENTORY.md`, threats N to Q in `docs/design/PHONE_AND_COMPUTER.md`.

## Test results

### 2026-12-24 - Inventory, first part (W-71)

- Unit tests: the table and the CSV (`inventory/table.test.ts`), rows and catalogue (`known.test.ts`), the folder with each threat (`tools/designFolder.test.ts`, 36 tests), several devices with lost answers in random order (`tools/sharedLists.test.ts`, 13 tests).
- Browser tests on Chrome: `inventory.spec.ts` (768 to 1440 px, Verdana, both themes, axe, keyboard, phone at 390 and 320 px), `my-filaments`, `filament-picker`, `tabs`, `shared-folder` and `shared-lists` on the built app. 82 tests of the pages that use the pickers: 77 passed at first; 5 failed because of the sixth tab (four: the bar did not fit with letters at 200 %; one took Print for the last tab) and pass after the change of the bar.
- Measured: a change by hand in the file was on screen after 4.9 s. Rows are 40 px high, 17 visible at 1440 x 900; about 63 px and 7 whole rows on a phone of 390 x 844, with 44 made-up rolls.
- A file held by another Windows program in three ways of sharing: writing was refused, nothing was lost, and it was taken after closing.
- NOT RUN: Excel itself, a real phone, Safari, the real private network. The 3D Editor bar at 768 px with Verdana and letters at 200 % is still too wide, as it was before.
