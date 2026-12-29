## Changelog

### 2026-12-27: Save looks at the layers first, and finds small parts that begin in the air

- **Save on the Print page checks the layers first**, on the computer with Bambu Studio: every plate, and with two printers the plates of both. Nothing found: the very file that was looked at is saved, without another press. Something that may spoil the print or a place: that is said first, with the button that puts it right and "Save anyway". Support marks, tips that may stay soft and waste are in the list but hold up nothing. A result counts only for exactly the same choices.
- Where the check cannot run (no Bambu Studio here, too large, too long), the file is saved and it says **"This file was not checked"** and why. Stopped by hand, it waits for "Save anyway".
- The save step on the phone and the older window "Colours and filaments" save without this check. Both now say so in one line, **"Not checked for parts that begin in the air."**, with a way to the Print page.
- **Two printers** can now show their layers too, each with its own time.
- **"Look at these"** on the Print page now also finds small pieces of a layer that begin with nothing below them, or as a speck on support alone, and stay alone for several layers. The line names the part and says what to do: "Eye starts in the air: lay it flat or hold it". On a small part, up to 20 mm, it is among the worst faults, since the nozzle can pull all of it along.
- For a split model there is one button, **Lay it flat**, where the part does not lie like that already. It turns the very part that is meant, also where two have the same name.
- Not said: a bridge that is held at both ends, what begins over the brim, and on a larger part a speck that is part of it again within 0.4 mm.
- **A warning names the part by its lines, never by where it stands.** Our files now give every object a number of its own (`identify_id`, `packages/bambu3mf/src/labels.ts`), which Bambu Studio writes beside its lines. Where the page has no part of that name, the name in the file is said and no button is offered; without a number it says "A part".
- The limits (`lookDefaults` in `packages/defaults`) are from one real plate on which such a part failed, and careful guesses. The slicer's own mark for walls that float is not used: good plates have hundreds of them.
- The check in front of the slicer (`tools/slicerProject.ts`) knows the number that names an object in the sliced lines (`identify_id`, digits only). Without it every plate of the app was refused; found by the tests before it was merged.

## Test results

### 2026-12-27: Small parts whose layers begin in the air

- **Five sliced plates**, looked at by hand: named on the two whose small parts began in the air or on specks of support, one of which failed in print; silent on three on which the same parts lie flat. Those three have not been printed yet. The largest, 800,000 lines in 690 layers, takes about 4 s longer to look at, beside the page and not in its way.
- `tools/bambu/look-check.ts`, 14 made-up shapes sliced with Bambu Studio 02.09.02.65 with and without support: 10 faults found, none false, none missed, as before.
- `apps/web/src/printing/lookFor.test.ts`: a rim that begins as specks over nothing, over a pillar and over support; one that begins wide; specks that end, a slope and a hole that closes, which are not said.
- **Sliced files of six figures, older versions among them**, every place looked at by eye: no false warning is left. Two found on the way (a piece that begins over the brim) and six specks of no harm on large parts are no longer said. On one older plate a line beside its support stays doubtful. The names come from the labels.
- **A label of ours comes back:** a plate with the numbers 1001 and 1002 written into it was sliced with Bambu Studio 02.09.02.65, and its lines carry exactly these.
- `packages/bambu3mf/test/labels.test.ts`, `writer.test.ts`, `sliceClient.test.ts`, `lookFor.test.ts`, `looks.test.ts`: the name by label also where another part is in that place, two of one name, none on the page, no label.
- `e2e/print-look.spec.ts`: Save looks first, one and two printers, "Save anyway", stopped, and what cannot be looked at.
- `e2e/phone-print.spec.ts`, `e2e/print-tab.spec.ts`: the line in both places, the way to the Print page, and that it goes once the layers are shown.
- **Not tested:** a print that shows the limits are right.
