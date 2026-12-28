# The Inventory: what someone has at home

Status 2026-12-26 (W-71): the tab, the list as a CSV, the pickers, the counter with its warnings, reading a picture and the assistant's tool are built.

The owner asked for it on 2026-12-24: a main tab "Inventory", with "Filaments" as its first sub tab; the list as a CSV that can be changed by hand and in the app; PLA on top wherever a filament is chosen; brand, hex code and grams left with every filament; and adding what was bought from a picture. Other things than filaments will follow.

## The page

- The tab comes after Print. On the phone it is in the menu and opens over the page.
- One row for each filament: a dot in its colour, product, brand and material, colour with hex, rolls with − and +, grams left. The arrow opens the rest. PLA is first, then PLA mixtures, PETG and the others. A row is 40 px high; 17 are visible at 1440 x 900.
- "Add filaments" is the one main button: "From a picture", "From a list", "By hand" (from the catalogue, or written freely), "With Claude or Codex", "Open a CSV", "Save as CSV".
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

## The list never becomes one that cannot be opened

- Before anything is written, the whole result is checked with the same reader that opens it (`stock.ts`, `keep`). A list with more than 2000 filaments, or a filament with more than 99 rolls, is refused in plain words and nothing changes.
- The last good list stays beside the new one in the browser. If the list cannot be read when the app opens, that one comes back and the page says so; the unreadable one is kept too, and never shown as an empty list.
- A list of an older version can hold more than that (120 rolls of one filament, 2100 filaments). It is opened as it stands, nothing is cut, and a line over the list says what to put right. It can only become less, and until it fits it is not joined with the computer. The original stays beside it.
- The filaments and the saved prints that wait are in one IndexedDB store (`packages/persistence/src/inventory.ts`; what it holds: `room.ts`). Every change is one transaction: it reads the newest, works on that, checks the result and writes. The browser runs such transactions one after another over all windows, also on an address without https. A page that is closed or stops in the middle has written nothing, and while a change is still being stored the browser asks before the page closes. "Printed" takes the grams off and the print away in the same transaction. If the store does not answer in 10 seconds, has no room or is off, nothing was changed and that is said.
- The screen shows what was stored. Other windows are told and read again, also when they come back into view.
- A row is changed on top of what it is by then: another column changed elsewhere stays, and the same one is not written over but said.
- "Undo" is a change of its own. It gives back exactly what that change did, on top of what was done since: one roll less if it was one roll more. A text that was changed again since stays, as does a row that is gone, and that is said. The button stays until it has worked.
- A saved print notes when it was saved. One saved earlier and noted later never replaces the newer one, or brings back one that was printed. If it cannot be noted, the message says that the file is there and the waiting entry is not, with "Try again".
- The lists that stood in localStorage until 2026-12-27 are taken over once, inside the first change. What stood there stays under the same name with `-moved` behind it and is not read again.
- Known limit: a tab that was open before this change and was not reloaded still writes to the old place, and nobody reads that. Reload old tabs once.
- Of the removed rows the newest 5000 are remembered, enough for a phone that was off for a long time.
- Two rolls with a different full weight (250 g and 1 kg) are two rows, since one row has one weight for a roll. So are two purchases with another price, day or shop, and what one picture shows as two orders. Pickers and the counter add them up. Two prices are the same when their texts are, or when both are one clear amount and nothing else ("$20" and "20.00 USD"); "1.234" or "$19.99 / 2" is not worked out, since a row too many does no harm and a lost price does. A price without a currency takes that of the same amount it is joined with, so another currency is another purchase. Fewer rolls set in a picker are taken from the first purchase, then from the next; each keeps its row and price, also at 0 rolls, and new rolls of a purchase go to its own row.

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

**How near the estimate is** (2026-12-26, Bambu Studio 02.09.02.65; sliced, not printed and not weighed). Three filaments, one part after another, on the X2D were known to be far too low. Bambu Studio flushes there at every change as if the filament from before the part were still in the nozzle; the estimate now does the same.

| Against the slicer | Before | Now |
| --- | --- | --- |
| Three plain shapes on the X2D, one after another (`estimate-check.ts`), with the orange filament on the second nozzle, 307 g | 107 g, 65 % too low | 279 g, 9 % too low |
| The same as it is saved since 2026-12-27, with the white one there, which the estimate chooses: 113 g | | 110 g, 3 % too low |
| The same shapes, all together, 138 g | not run again | 128 g, 7 % too low |
| 86 plates of figures on the X2D, all together, each colour counted: one filament | 11 % too low in all | 6 % too low |
| two filaments | 9 % too low | 7 % too low |
| three or more | 29 % too low | 11 % too low |
| Cookie sets (`check-cookie-set.ts`, four) | 7 % too low to 7 % too high | the same |

The figures are the ones of `estimate-sliced.ts`, which reads plates that were sliced before. The numbers for support were fitted on these plates, so they are not a test on something new. A single plate can still be 37 % too low (over 10 g). Which colour is flushed most is known less well than the whole plate: one colour was 6 g for 22 g. 13 more plates, one part after another, whose parts lie in each other came out 21 to 36 % too high; the tool counts the plastic there twice, so they say little.

So "Tight" has a margin (`printEstimateDefaults.off`): a fifth and at least 3 g on a plate without a change of filament, two fifths and at least 16 g with changes. With them all 230 amounts of these plates are on the safe side. A saved print that waits counts with its margin too.

**Saved, not printed yet.** The app cannot see what the printer does, so saving takes nothing off. The file waits with its grams, on Print and in the Inventory, each design once: saved again it takes the place of the first, and stamps and cutters in two files take the place of the whole set. "Printed" takes the grams off, "Did not finish" a share that can be set, both with "Undo"; the cross removes it and takes nothing off. A filament that is not on the list is named, and nothing is taken off for it. At most 300 wait; with the folder on, they are in `saved-prints.json`, joined like the filaments.

**Running low.** Below 100 g a filament is marked, and named over the list. 100 g is four cookie sets in one colour (the largest of the sliced ones took 24 g): time to order before it stops a print. It is a proposal of Claude's; the number stands beside the line and can be changed there, on each device by itself. Planned grams count as gone. What is used up is not running low.

## From a picture

A screenshot of an order, a receipt, a packing slip or a label: chosen, dropped, pasted or taken with the camera, up to ten at once. It is read on the owner's own device by tesseract.js, which is served with the app and loaded only when a picture is read. The picture is not sent anywhere and not kept. `ocr.ts` turns it into words with their places, `pictureRows.ts` turns those into rows (no browser needed, tested by itself), and the check table shows the cut-out beside each row. A row is marked and off when the filament, its colour, the number of rolls or the weight is in doubt. If only the price is ("for one roll, or for all 3?"), the row stays ticked without a price, and two buttons beside it answer that. The sum of the order, a heading such as "Line total" or "Unit price", and words such as "each" answer it by themselves. The sum of a line stays when the number of rolls is put right, and the price of one roll is worked out again from it. Two pictures without an order number are one purchase when one price of a roll fits both; if either price is not clear, the row is off and asks whether it was one purchase. Letters that the reader sees in the small picture of a thing are left out: far higher than print, they joined the lines of two filaments in some fonts. A row with two numbers of rolls, or with the numbers of two colours, is marked.

The size of a picture is read from its first bytes, before it is opened: over 50 million points or 32 000 on a side is refused. All of it runs in one worker (`picture.worker.ts`), so Stop, an error or a start that takes too long ends everything at once. The same picture twice counts once; the same filament twice in one order is added up, and in two orders stays two purchases.

Measured on 41 made-up pictures (shops, invoices, receipts, phone screenshots, dark mode, photos at an angle; `e2e/orderPictures.ts`), 2 to 7 seconds each:

| Pictures | Rows wholly right |
| --- | --- |
| All 41, after the reader was improved on most of them; filament, colour, rolls, weight, price, day and shop all compared exactly | 133 of 148, of these 26 once the question about the price is answered. 9 partly, 6 missed, 4 too many |
| Second set, at the first try | 21 of 40 |
| Third set, at the first try | 5 of 14, with 2 wrong and not marked (put right since) |
| Fourth set, at the first try | 6 of 7 |

Of the 9 partly right, 7 lack only the shop, which is left empty and not said; 1 has no price (said), 1 a wrong number of rolls (marked). No filament, number of rolls or weight was wrong without a mark. 115 rows came out ticked. GitHub's computer draws the letters otherwise: there it was 132 of 148, with one number of rolls wrong and not marked. That row had no price either, so a row without a price beside others that have one is now marked. The later sets were counted before weight, day and shop were compared.

The first line is therefore not what to expect of a new shop: a layout it has not met can fail, and a wrong row without a mark cannot be ruled out. Real orders have not been measured. Known to fail: handwriting, small letters photographed at a strong angle, some accents, and "3 items" as a number of rolls. For those there is the second way.

## With Claude or Codex

The assistant on the owner's computer has two tools (`filament_list`, `filament_propose`; [CHARM_ASSISTANT.md](../CHARM_ASSISTANT.md), "The Inventory"). It reads the names, colours, rolls and grams, not the prices, shops or notes, and only while "Let it read my list and propose filaments" is on. What it proposes, new filaments or other grams, opens in the same check table. Approved grams change the grams of exactly that row and nothing else; if the row changed after the assistant read it, the table says so and asks again. It cannot change the list. It works in the window of `npm run mcp`, not in the hosted app, which has no assistant; that window keeps its own list.

## After printing

"Printed" says what came off and which roll is running low now: "23 g taken off your filaments. Running low: PLA Tough+, White (87 g left)."

## Painting a model with it (2026-12-27)

"Paint with filaments" in the 3D Splitter reads this list and never changes it. "My filaments" matches each colour with the nearest one of it, says what is not near enough, and puts that on the buying list ([SPLIT_TOOLS.md](SPLIT_TOOLS.md)). The grams left are compared with what the painted model takes.
