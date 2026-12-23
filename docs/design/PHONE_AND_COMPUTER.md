# The same designs on the phone and the computer

Status: **B decided by the owner on 2026-12-23** ("yes, save phone designs in that folder"): the server on the computer may save designs into one folder, "Charm Studio" in Documents, and nowhere else. A stays as it is. **Built for designs** (branch `claude/shared-folder`), off until the lead has reviewed its security and switched it on ([DEPLOYMENT.md](../DEPLOYMENT.md)). My shapes are not in it yet.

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
- Deleting on one device moves the design to a "deleted" folder for 30 days, so a slip on the phone does not lose it on the computer.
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

Limits: 32 MB for one design, 2 GB and 2000 files for the folder with what was deleted, 300 requests a minute, 3 uploads at once. What the folder does not take stays on the device, which says so.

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
