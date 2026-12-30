# The same designs on the phone and the computer

Status: **B decided by the owner on 2026-12-23** ("yes, save phone designs in that folder"): the server on the computer may save designs into one folder, "Charm Studio" in Documents, and nowhere else. A stays as it is. **Built for designs** (branch `claude/shared-folder`), off until the lead has reviewed its security and switched it on ([DEPLOYMENT.md](../DEPLOYMENT.md)). **My filaments and My shapes** (branch `claude/shared-filaments`, 2026-12-24) are built behind a switch of their own, which is off until the lead has reviewed it: see "The two lists" below.

## The question

Charm Studio keeps designs in the browser that made them. A cookie made on the phone is not on the computer, and the other way round, even when the phone opens the app from that computer over the private link (Tailscale). Cookies are printed from the computer, so this matters for every cookie that starts on the phone.

There is a second reason to act: **Safari may delete what a website stored after seven days of using Safari without opening that site** ([WebKit](https://webkit.org/tracking-prevention/)). The phone page says so next to My designs. An app put on the Home Screen is exempt, but keeps its own designs, apart from those in Safari.

## Three ways

| | A. Send files by hand (works today) | B. A shared folder on your own computer | C. An online account |
| --- | --- | --- | --- |
| How it feels | Tap "Send to my computer", pick the computer, open the file there | My designs shows the same list on both | The same list everywhere, also when the computer is off |
| Privacy | Files go straight between your own devices | Designs stay on your computer and travel only over the private link | Designs are kept by another company or a server we run |
| Backup | Each file you send is a copy; the rest is only on the phone | One folder to back up. Without a backup of it, a broken disk loses everything | The service keeps copies, as long as it exists and the account works |
| Both change one design | You have two files and choose | The second one to save is kept beside the first as its own design. Nothing is overwritten | The same rule, with more cases to handle |
| Computer off or no connection | Making and saving works; sending waits | Making works once the page is open; the design stays on the phone and is sent later | Works with any internet connection |
| Cost and work | None. Sending with Tailscale ("Taildrop") must be [switched on once](https://tailscale.com/docs/features/taildrop.md) | Medium: the small server on the computer must learn to save, safely | Large: accounts, passwords, monthly cost, deletion on request, security upkeep |

## Recommendation: B, with A staying as it is

B fits how the app is already used: the computer serves the app to the phone, and nobody else is involved. It also ends the seven-day risk for every design that has reached the computer. C goes against "local-first, no server needed" for a benefit that one person with one computer hardly needs.

How B would work, in small steps:

1. **Copy first.** Designs made on the phone are also copied to a folder on the computer. The phone keeps its own copy. The list marks what has not been copied yet.
2. **Same list.** My designs on both shows the folder. Each save names the version it started from. When the folder has a newer one, the save becomes a second design, "Bunny (from the phone)". My designs already does this for two windows of one browser.
3. **My shapes**, in the same way.

Rules that must hold:

- The app keeps working without the folder. It is an addition, not a requirement.
- Deleting on one device moves the design to a "deleted" folder for 30 days, so a slip on the phone does not lose it on the computer. (A shape stays in its file for as long.)
- Today the server only hands out the app and refuses all writing. Saving needs a limited place (one folder, only design files, a size limit), the Tailscale sign-in check it already has, and protection against other websites writing through the browser. This changes the security model, so it needs its own review.
- Everyone who is let into the private network could see and change the designs. If that is ever more than one person, each needs their own folder.
- The folder should be inside whatever the computer already backs up. The app cannot do that by itself.

## What the owner decides

1. A only, B, or C. Recommended: **B**.
2. If B: may the server on the computer save files into one folder? Recommended: **yes, that folder only**.
3. If B: where the folder is. Recommended: a "Charm Studio" folder in Documents, so an existing backup finds it.

## How B is built

- `tools/designFolder.ts` is the only code that writes. `tools/host.mjs` uses it only when all three settings are there. The dev server and the preview never do.
- One design is one file, `<id>.wcad`. The app opens it like any other design file. Its first line holds the card for the list: name, picture, version.
- The browser keeps its own copy first, as before, and then copies it (`apps/web/src/state/sharedDesigns.ts`): three seconds after a change, when the page is left, when My designs is opened, and every minute while the last try failed. A design that is only in the folder is fetched when it is opened.
- A save names the version it started from. When the folder has another one, the save is refused and the device keeps its own as a second design, "Bunny (from the phone)" or "Bunny (from the computer)", which is then copied as a new one. The same save sent twice, because the answer got lost, counts once.
- A deleted design moves to `deleted` for 30 days. The other device drops its copy too, unless it has changes that were not copied, or the design is open there. To bring one back: open the file from `deleted` in the app.

Limits: 128 MB for one design (32 MB until 2026-12-29; measured, with the reason, at `LIMITS` in `tools/designFolder.ts`), 2 GB and 2000 files for the folder with what was deleted, 300 requests a minute, 3 uploads at once. What the folder does not take stays on the device, which says so.

### Threats

The tests are in `tools/designFolder.test.ts`, each named with its letter.

| | What could go wrong | What stops it | Test |
| --- | --- | --- | --- |
| A | A made-up name writes or reads outside the folder | The server makes the file name from an id of a fixed form (`n_` and 14 letters or digits); nothing else from the request is part of a path | A (module), A (server) |
| B | A link or junction leads out of the folder | The folder, `deleted` and each file must be themselves, checked before every action; reading checks that the opened file is the one that was checked | B |
| C | Something that is not a design is stored | The app's own reader must accept it, and it is written again from what was read; the card has fixed fields, the picture only drawing numbers or PNG data | C |
| D | The disk is filled, or the server is kept busy | Limits for a file, the folder, the number of files, requests and uploads; only the owner's requests count | D (module), D (server) |
| E | A broken connection or a crash leaves half a file | Nothing is written before all of it has arrived; then a temporary file, flushed, renamed in one step; leftovers go at the next start | E (module), E (server) |
| F | Two writers overwrite each other | One action at a time, and the version is checked in the same step as the write | F |
| G | Somebody else in the private network, or from the internet | Every request needs the sign-in from Tailscale with the one login that was set; Funnel is refused; the server listens on 127.0.0.1 only | G (the address it listens on is set in `tools/host.mjs` and has no test) |
| H | Another website uses the owner's browser | `Host` and `Origin` must be the app's address, `Sec-Fetch-Site` must be `same-origin`, a custom header and JSON are required, no CORS header is ever sent | H |
| I | A stored file runs as a page | Answers are JSON only, with `nosniff`, as an attachment, with a policy that allows nothing | I and J |
| J | Paths, names or the login leak | Errors are a number and one fixed word; requests are not logged | I and J |
| K | It is on by accident | Off unless all three settings are there and valid; otherwise the app runs as before | K |

What it does not stop:

- **A program that already runs on this PC.** It can write the Tailscale headers itself, and it can also change the folder directly.
- Between checking a folder and writing there is a moment in which a program on this PC could swap it for a link. The same program could write there anyway.
- Someone who uses the owner's unlocked phone or their Tailscale login.
- A second server started on the same folder. Run one.

Until it is switched on: send each cookie you want to keep to the computer on the day you make it.

## The two lists: the filaments and My shapes

Off unless `CHARM_DESIGNS_LISTS` is `on` beside the three settings of the designs. Then the same folder also has `Filaments.csv`, `filaments-times.json`, `saved-prints.json`, `my-shapes.json`, `my-fit-tests.json` and `what-i-learned.json` (LEARNING.md). No other name is ever used, and nothing that a device sends is part of a path. The CSV is a normal table that Excel opens; how it is read and written is in [INVENTORY.md](INVENTORY.md). (Until 2026-12-24 the filaments were `my-filaments.json`. That file is taken over once and then stays in `deleted` for good.)

A design is one thing that is replaced as a whole. A list is many small things, so it is joined instead: a device sends only what it changed, and the server joins that with the file, one request after another. No device ever sends "the list", so none can overwrite it.

### The joining rule

One piece of code for the app and the server: `apps/web/src/inventory/table.ts` for the filaments, `apps/web/src/state/joinLists.ts` for the shapes. It counts for each filament (one row of the CSV: brand, product and colour) and for each shape on its own.

1. **The later change counts.** Every change has its time. The time is always later than that of the change it follows, so a phone whose clock is wrong cannot undo by accident what was done after its list was seen. Clocks decide only between changes made while the devices had not seen each other.
2. **A removal is a change** and is remembered with its time, so the other device cannot bring it back. The latest 5000 are remembered. Added again later, it is there again.
3. **At the same time:** there wins over removed, more rolls over fewer.
4. **First joining:** what was on a list before has no time and counts as the earliest. Everything stays; a roll on both lists is there once, with the larger number. A removal made before the first joining is not told to the other device.
5. **A change by hand in the CSV** has the time at which the file was saved. The server compares the file with what it last saw: a row that differs was changed, a row that is not there any more was removed, a new one was added. The times are not in the CSV but beside it, in `filaments-times.json`; without that file no row is lost.
6. **Saved prints that wait** (`saved-prints.json`, W-71) count one by one like the filaments, by the id of their design. "Printed" removes one and changes the rows of its filaments. Tapped on both devices before they saw each other, the grams come off once, since each row counts as a whole.
7. **Shapes** have an id of their own, and a drawing never changes under its id; only its name does. The same drawing with the same name under two ids is a double, and one goes. Another drawing whose name is taken gets a number on both, "Bunny 2".

So the order in which changes arrive, how often, and lost answers make no difference.

What the rule does not do:

- One filament changed on both devices, or on one and in the file, before they saw each other: the later row counts as a whole; numbers are not added up.
- A filament that is removed on one device after the switch is on also goes from a device that joins for the first time later and still had it from before.
- A shape removed on one device while the other gives it a new name later: it stays, with that name.

In the app: `apps/web/src/state/sharedLists.ts`. It joins two seconds after a change, when the app is opened, shown or left, and every minute. While the filaments are on screen it asks every five seconds, so that a change in Excel shows soon after saving; when nothing changed the answer says only that. A file that Excel holds open is tried again every 15 seconds. The lists stay in the browser first, as before. A removed shape stays in `my-shapes.json` under `removed` for 30 days with its drawing; there is no button to bring it back, only "Undo" right after deleting.

Limits: 2000 filaments and 2 MB, 500 shapes and 32 MB, beside the limits for the folder, the requests and the uploads above.

### What is new in the threats

The letters are those of the table above, with two more. The tests are in `tools/designFolder.test.ts` under "my filaments and my shapes in the folder" and "who may ask for my filaments and my shapes", unless another file is named.

| | What could go wrong | What stops it | Test |
| --- | --- | --- | --- |
| A | An id, a name or a brand is used as a path | The file names are fixed in the code; ids have a fixed form and stay inside the file | A |
| B | A link stands in the place of one of the files, or of the folder | The same reading and writing as for designs; a link counts as a damaged file | B |
| C | A device sends something that is no list or no drawing | Every field is checked; a drawing goes through the reader for files of unknown origin and is written again from what was read; its picture is drawn on the server; one bad drawing is left out, the others are taken | C |
| D | A list without end, or an answer that is too big for a phone | Limits for each list, request and answer; what does not fit changes nothing | D (both) |
| E | The file is damaged, half or from a newer version | `my-shapes.json` is read whole or not at all, never in part, and never replaced. `Filaments.csv` without its first line, with an open quote or too long is treated the same way; a single row that cannot be read is named by its line, stays in the file as it is, and the others work. The app says that it is damaged, the lists on the devices go on, and so do the designs. What a crash left half written goes at the next start | E; browser test in `shared-lists.spec.ts` |
| F | Two devices at once, or the same request twice | One request at a time, joined and not replaced | F; random orders with lost answers in `tools/sharedLists.test.ts` |
| G, H | Somebody else, Funnel, or another website | The same check of sign-in, `Host`, `Origin` and header, before anything is read | G and H |
| I, J | An answer runs as a page, or tells a path, a name or the login | The same answers and fixed words as for designs, no log | I and J |
| K | It is on by accident | Its own switch, exactly `on`; the designs alone do not switch it on, nor does it switch on the designs; anything else leaves it off and says so when the server starts | K |
| L | **An empty, old or broken list on one device empties the other** (new) | What is missing from a list is no removal: only a removal that is named counts, with its time. A drawing is never replaced | L; `tools/sharedLists.test.ts` |
| M | **A slip on the phone deletes a drawing on the computer** (new) | "Undo" at once, and the drawing stays in the file for 30 days | M |
| N | **The CSV runs something when Excel opens it** (new, W-71) | A text that starts with =, +, -, @, a tab or a line break is written with an apostrophe before it, and read back without it. This also goes for columns the app does not know | "nothing that a device sends runs in Excel"; `apps/web/src/inventory/table.test.ts` |
| O | **The app writes over what was just changed by hand** (new) | Right before the file is replaced, its time, size and number are compared with those that were read; if they differ, it is read again and joined | "what was changed, added or taken out by hand"; the moment between comparing and replacing has no test |
| P | **Excel has the file open** (new) | Windows refuses the replacing; the app says "Open in another program", nothing is lost, and it is tried again | "open in Excel"; tried by hand with a file that another program held |
| Q | **Lines taken out by hand by mistake take filaments off the phone** (new) | Before the first change after that, the list with those lines is kept in `deleted` as `Filaments.<time>.csv` for 30 days | "a copy of what was taken out is kept" |
| R | **Saved prints that are made up or far too many** (new, W-71) | Only the fields the app knows, each with its largest size; at most 300, 2 MB. The names of designs in it are shown as text only. Nothing in it can change a filament: that happens when someone taps "Printed" | "saved prints that wait" |

What it does not stop, beside the points above: whoever has the owner's unlocked phone can remove filaments and shapes on both. A filament removed in the app is only remembered as removed, with "Undo" right after; "Save as CSV" makes a copy. Excel changes some values by itself when it saves, such as leading zeros of a code.

What the lead has to check before switching it on (the filaments were rewritten on 2026-12-24 for the CSV, so that part needs a new review): this table and its tests, `tools/designFolder.ts` from `stocked` to `joinShapes` with `joinPrints`, the routes in `designRequests`, `joinLists.ts`, `inventory/table.ts`, `inventory/csv.ts` and `inventory/jobs.ts`, and that a copy of both lists was saved to files first.
