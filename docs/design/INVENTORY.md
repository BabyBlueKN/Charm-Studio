# The Inventory: what someone has at home

Status 2026-12-24 (W-71, branch `claude/inventory`): the tab, the list as a CSV, the pickers and the counter with its warnings are built. Reading a picture and the assistant's tool come in later slices, described at the end.

The owner asked for it on 2026-12-24: a main tab "Inventory", with "Filaments" as its first sub tab; the list as a CSV that can be changed by hand and in the app; PLA on top wherever a filament is chosen; brand, hex code and grams left with every filament; and adding what was bought from a picture. Other things than filaments will follow.

## The page

- The tab comes after Print. On the phone it is in the menu and opens over the page.
- One row for each filament: a dot in its colour, product, brand and material, colour with hex, rolls with − and +, grams left. The arrow opens the rest. PLA is first, then PLA mixtures, PETG and the others. A row is 40 px high; 17 are visible at 1440 x 900.
- "Add filaments" is the one main button: "From a list", "By hand" (from the catalogue, or written freely), "Open a CSV", "Save as CSV".
- Everything that is read goes through one table, "Check before adding". What was not sure is marked and off, every value can be put right, and nothing is added before the button is pressed. A filament that is on the list already gets more rolls, and the row says so.
- What was just done stands above the list with "Undo", for 20 seconds. It covers nothing.

A new kind of thing is one entry in `KINDS` (`apps/web/src/inventory/InventoryTab.tsx`) with its page, and one `Kind` with its columns (`filaments.ts` is the example). Reading, writing and joining come with it (`table.ts`). There is no tab for something that does not exist yet.

## The CSV

The file is `Filaments.csv` in the Charm Studio folder on the owner's computer. Without that folder the list is in the browser, and the same file can be opened and saved by hand.

| Column | What it says |
| --- | --- |
| Brand, Product, Material, Colour | As on the box. Product is without the brand |
| Hex | `#1F79E5`; several with a space between for a roll of several colours. Empty: the maker's value from the catalogue, or a guess from the name, which is marked |
| Code | The maker's number of the colour |
| Rolls | 0 to 99. 0 is used up: it stays on the list, but is not offered for printing |
| Grams per roll | What a full roll holds. Empty: 1000 |
| Grams left | On all rolls together. Empty: all are full |
| Price, Bought on, Shop, Notes | Any text |

**Reading.** Comma, semicolon or tab; UTF-8, UTF-16 or the old Windows letters; the columns in any order and under their usual other names ("Color", "Qty"). Columns the app does not know stay in the file, with what is in them. A row that cannot be read is named by its line with the reason, and stays as it is. If the first line does not name the columns, a quotation mark is never closed, or the file is much too long, nothing is taken from it and nothing is written to it.

**Writing.** UTF-8 with the mark that lets Excel show accents. The separator, the order of the columns and the order of the rows stay as they were in the file. A text that Excel would run as a formula gets an apostrophe in front.

**Which row is which.** Brand, product (or material) and colour together. Two rows with the same three are two filaments. Another name in the file is therefore a removal and a new row.

**Changes by hand** are in the app within about five seconds while the filaments are on screen, else within a minute or when the app is shown again. How the phone, the computer and the file are joined, and what cannot go wrong, is in [PHONE_AND_COMPUTER.md](PHONE_AND_COMPUTER.md), "The two lists".

**The list of before** (`my-filaments.json`, and what each browser kept) is taken over once: names, material, hex and code come from the catalogue, the rolls count as full.

## Rolls and grams

One number of grams for each filament: whole rolls are full, the rest is the open one. "2 rolls, 1310 g" is a full roll and one with 310 g.

- One roll more adds a full one. One roll fewer takes away the open one, which is used up.
- More grams than the rolls hold makes it more rolls.
- A new roll has 1000 g (the owner, 2026-12-24) unless the row says otherwise.

## Filaments the catalogue does not know

They are kept and can be chosen in every picker. They print with Bambu Studio's general settings for their material, and the page says so. If only the colour is unknown, they print with the settings of that product. A material without general settings in Bambu Studio (or none) stays on the list but cannot be chosen for a print, which the row says.

In the code they are products whose id starts with `own:`, placed beside the catalogue while the app is open (`known.ts`); a design keeps a filament with the settings it was chosen with, so it does not depend on the list. `state/shape.worker.ts` reads the catalogue by itself and does not see them.

## In the pickers

"My filaments" in every picker is this list. Brand and full name stand above the colours and the hex beside each. When the list is empty there is one line and "Add filaments", which opens the tab. The page the 3D Splitter had for it is gone; its button opens the tab.

## The counter

Before saving, on Print, in the last step of Cookie Cutter and on the phone, each filament that is on the list has a line: "Needs ≈ 23 g, 310 g left."

| It says | When |
| --- | --- |
| nothing more | the opened roll lasts |
| "Take a full roll" | the opened roll does not last, but a full one alone does |
| "Needs a second roll" | no roll alone lasts, all together do |
| "Tight: ≈ 23 g of 28 g left, check it in Bambu Studio" | it lasts only if the estimate is right |
| "Take a full roll to be sure" | the same for the opened roll alone, when there is a full one |
| "Not enough: ≈ 8 g short" | all rolls together do not last. The nearest colour of the same material that has enough is offered |

What is short is also said once over the save button. Saving is never stopped. Other materials are not offered, since they need other settings.

**What it counts.** The grams of each filament with what is flushed, the tower, the purge piece and support. When the layers have been worked out these are the slicer's own figures; before that they are our estimate, marked ≈. What saved prints that wait still take comes off first ("23 g planned"), but not the file of the same design, which the new one replaces. The most used roll of a colour counts as the opened one.

**How near the estimate is** (2026-12-24, Bambu Studio 02.09.02.65, `tools/bambu/check-cookie-set.ts` and `estimate-check.ts`; sliced, not printed):

- Cookie sets on the A1: 1 to 7 % too high in ten files. In two colours on the X2D 8 % too low.
- In one colour, without a change of filament: at most 6 % too low.
- Painted figures, for one filament: large amounts up to 24 % too low; small ones 17.9 g for 29.4 and 5.6 g for 13.3.
- Known to be far too low: figures in three colours or more, one after another, on the X2D (one filament 27 g instead of 224 g, all together 107 g instead of 307 g). The slicer flushes at every change there. The estimate of branch `claude/less-waste` does not cover it either. Until it is solved the app says "over 110 g", with a warning over the save button that "All together" takes far less (138 g).

So "Tight" has a margin for each of the three (`printEstimateDefaults.off`): a tenth and at least 2 g; two fifths and at least 10 g; nine tenths. With them every one of these files is on the safe side. They come from a few files, were not weighed, and support in one colour was not among them. A saved print that waits counts with its margin too.

**Saved, not printed yet.** The app cannot see what the printer does, so saving takes nothing off. The file waits with its grams, on Print and in the Inventory, each design once: saved again it takes the place of the first, and stamps and cutters in two files take the place of the whole set. "Printed" takes the grams off, "Did not finish" a share that can be set, both with "Undo"; the cross removes it and takes nothing off. A filament that is not on the list is named, and nothing is taken off for it. At most 300 wait; with the folder on, they are in `saved-prints.json`, joined like the filaments.

**Running low.** Below 100 g a filament is marked, and named over the list. 100 g is four cookie sets in one colour (the largest of the sliced ones took 24 g): time to order before it stops a print. It is a proposal of Claude's; the number stands beside the line and can be changed there, on each device by itself. Planned grams count as gone. What is used up is not running low.

## Next slices

1. **From a picture**, read on the owner's own device, into the same table, with the cut-out beside each row.
2. **The assistant** proposes rows into the same table.
