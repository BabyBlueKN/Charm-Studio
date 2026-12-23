# Print: from parts to a file that prints well

Owner, 2026-12-23: "the prepare print feature [...] should be where I configure the print settings, custom support, select custom print settings, pick a profile (speed, accuracy, or balanced). I should be able to see how each layer is printed, inspect for any issues that might arise. And I should be able to select colors either based on my inventory or known brand colors. Basically almost like an orca slicer but custom tailored to my specs." Roadmap: W-65. Design; only the reader of the layers is built (last section).

**Decided by the lead:** a fourth tab, **Print**, that every other tab sends its parts to. "Save now" stays for who wants no more. The layers come from the Bambu Studio that is installed on the owner's computer, run in the background as a separate program; our code reads and draws what it wrote. We write no slicer and copy none of its AGPL code. The owner starts every print: nothing is sent to a printer.

## What there is today

| Wish | Today | Where | What it lacks |
|---|---|---|---|
| Speed, accuracy, balanced | Fast, Fine detail, Ultra fine detail, Shapes only for a design; one fixed profile (0.4 mm, balanced) for a split figure; five strategies under All tools | `printing/exportQuality.ts`, `splitterDefaults.project`, `printopt/strategy.ts`, `ui/OptimiseTab.tsx` | One set of names; a choice for split figures |
| Own settings; those of an opened file | Brim, seam and smooth top by part; settings of a file, by name | `ui/PrintExtras.tsx`, `printing/fromFile.ts`, `ui/FileSettings.tsx` | A place for walls, filling and speeds |
| Printer, nozzle, plate | Chosen in three places | `ui/SimplePrinting.tsx`, `ui/PrintingDialog.tsx`, `split/PrintSection.tsx` | One place |
| My filaments or all brands | Both, with search and a switch | `printing/ownedFilaments.ts`, `ui/FilamentPicker.tsx`, `split/Filaments.tsx` | One list of colours for all parts of the print |
| One after another, with a purge piece by itself | Built, checked by slicing | `printing/printOrder.ts`, `bambu3mf/src/order.ts`, `purge.ts` | Says only after saving what it costs; the piece is not seen before |
| Tower | Placed by us, clear of the parts | `bambu3mf/src/tower.ts` | Not seen |
| Lay for looks | Best way up counts marks on the finished skin more; a dome at 45° with its own support | `mesh/src/wayUp.ts`, `shellWay.ts` (in the app: being wired on `claude/shell-45-app`) | One button for all parts |
| Lay for strength | "Strongest", for one part and a pull that is chosen | `ui/WayUpPanel.tsx` | Stronger filling and walls with it |
| Custom support | None, normal or tree by part; props for a part that would fall; the support of the dome | `printing/exportQuality.ts`, `mesh/src/props.ts`, `stand.ts` | Areas that support must not touch |
| Problems | Overhangs, bridges, starts in the air; falls over; does not fit | `printing/printCheck.ts`, `mesh/src/printability.ts`, `standing.ts`, `split/CheckPartsSection.tsx` | One list, for the whole plate, with what the slicer says |
| Plates | Arranged by us, by colour | `catalog/src/plates.ts`, `split/plates.ts` | Moving a part from one plate to another in the splitter |
| See each layer | **Nothing** | | All of it |

So most of it exists, in five windows. The tab brings it into one place and adds the layers. Each row keeps its one piece of code: the tab shows it, the old windows become its short way, and nothing gets a second set of settings.

## The page

![Set up](w65/1-set-up.png)

Plates on the left, the plate in the middle, choices on the right, one main button. The drawings are ours and not the app; the figures in them are made up, and were sliced and drawn from the G-code by the reader below. The support note in the second is an example.

**How should it print?** Fast, Balanced, Fine. The same three for every kind of part; what they mean comes from the list above. For cookie parts Balanced is today's Fine detail, and every choice keeps the settings of [the standard](../../reference/charm-cookie-cutter/CURRENT_STANDARD.md): 100 % filling, three walls, no support.

**How should the parts lie?** Each choice says for these parts what it costs: support in grams, hours, and marks on what shows.

| | What it does | What it costs |
|---|---|---|
| **Best looking** | Marks and wide layer steps go where nobody looks; a dome is tilted and gets its own support | Often more support and time. On one shell, 45° with its own support left a third of the marks of today's way (our estimate), for 13 g and 54 min more |
| **Simple** | Least support, flat and firm on the plate | Layer steps where they fall |
| **Strong** | Layers run along the pull; more walls and thinner layers where it is narrow | Asks where it is held and pulled. More filament. Never a number of kilograms |

Cookie parts are left out: the standard says how they lie.

**Colours.** My filaments or All brands, one row for each colour of the print. A colour that is not at home shows the nearest one that is.

**Print the parts.** All together, One after another, One on each plate, each with its grams and hours before it is chosen. One after another adds the purge piece by itself, as now.

![One after another](w65/3-one-after-another.png)

*A bolt in place of the block?* Not at first. The piece must take a fixed amount of plastic in every layer with a change, in one closed area behind the part, or the wrong thing is printed first. A bolt is thin where the thread is, and a mix of colours, perhaps of materials, holds badly. What can work is a plain useful shape with a wide, even outline, such as a pen pot or a door wedge. That is slice 9, after a block has been printed.

**Support.** Ours where we have one, Bambu Studio's, or none.

**More** (closed): printer, nozzle, plate; walls, filling, brim, seam, smooth top; by part; settings of an opened file.

**Show the layers** is the main button.

![The layers](w65/2-layers.png)

A slider goes through the print in the order it is printed. Colours show the kind of line or the filament. Above: time, filament, how much of it is thrown away, changes. Below: **Look at these**, each with what it means, "Show me", which goes to the layer and turns the view, and a button that puts it right when the app can. When a choice changes, the layers turn grey and the button says "Show the layers again". Then **Save for Bambu Studio**, the same file that was sliced.

## What is known, and how well

| | |
|---|---|
| **From the slicer** | Time and filament of a plate, number of changes, every line that is drawn, support and where it touches |
| **Calculated by us** | Time of one layer (between the slicer's whole minutes), marks on the finished skin, falling over, overhangs before slicing, "stronger this way" |
| **Needs a print** | Clean colours after a purge piece, and its small size; support of our own; strength; every fit. The page says "not tested" there |

Sliced is not printed: nothing on this page is called ready or verified.

## Security

The page asks the program on the owner's computer (`tools/host.mjs`) to start another program. So:

- **Who:** off unless it is switched on, like the folder for designs. Only the owner's sign-in, at the app's own address, from the app itself: the checks of `tools/designFolder.ts`, shared, not copied. Never through Funnel.
- **What:** one POST with a project as its body, one GET for how far it is, one GET for each plate, one to stop. Nothing in a request names a file, a program, a printer or an option. The number of a job is random and made by the host.
- **The project is opened first.** Size of the file (64 MB) and of what is in it (400 MB, counted while unpacking), names from a fixed list, no paths. **A file with `post_process` that is not empty is refused**, also inside a preset; whether Bambu Studio's command line would run it was not tried. The page never sends one: our export does not write it.
- **The program:** found by the host itself, at a fixed place or by its own setting. Started without a shell, with fixed arguments (`--outputdir <own folder> --slice 0 in.3mf`), in a new folder below the temporary one that is deleted afterwards, also after a crash.
- **Limits:** one job at a time and one waiting; 10 minutes; then the program and what it started are stopped. G-code at most 600 MB for a plate. The answer has fixed words, never a path or the program's own text.
- **What comes back** is read as numbers, never run; texts from it (colours, names) are checked and shown as text.
- An independent security review before it is switched on, as for the folder.

**On a phone:** the same page through the host, with the layers drawn from outside lines only. Not tried on a phone. **No Bambu Studio, or no host:** the button is not there; the page says "To see the layers, open Charm Studio on the computer that has Bambu Studio", and all else works, with our estimates marked as such.

## Slices

About a day each, each useful alone.

| | What | Depends on |
|---|---|---|
| **1** | The tab: "Print" in the other three sends parts there; printer, quality, colours, order, support and Save in one place, with today's code. The old windows get a link to it | `claude/shell-45-app` merged |
| **2** | The host runs the slicer: requests, limits, clean-up, tests of every line under Security; review | nothing |
| **3** | Show the layers: slider, kinds and filaments, time, grams, thrown away, changes | 1, 2 |
| **4** | Look at these: one list from our checks, the slicer's words and the layers (starts in the air, support on finished skin, much flushed), with Show me | 3 |
| **5** | Fast, Balanced, Fine for split figures too, and More with walls and filling | 1 |
| **6** | Best looking, Simple, Strong for all parts at once, with what each costs | 1 |
| **7** | The cost of each order before choosing, purge piece on the plate | 1, 3 |
| **8** | Strong: walls and thinner layers at narrow places by height; areas that support must not touch | 5, 6 |
| **9** | A purge piece of use | a printed block |

**Done means:** a new user gets from parts to layers without help; at most about seven choices in view; the old ways give the same file as before, byte for byte; by keyboard, both themes, 1024 × 768; layers there within 15 s for a cookie set.

## Proof of the layers (2026-12-23)

`packages/bambu3mf/src/layers.ts` turns G-code into flat arrays; `tools/bambu/layers-check.ts` slices and measures, `tools/bambu/layers-draw.mjs` draws. A shared computer (i7-8700, Quadro P1000) that was about half busy, so times vary; few runs.

| Project | Slicing, all plates | Largest plate: G-code | Lines | Layers | Reading (Node) | Our grams / slicer's |
|---|---|---|---|---|---|---|
| Cookie set, A1, one plate | 10.5 s | 5 MB | 147,000 | 229 | 0.2 to 0.4 s | 22.9 / 22.9 |
| Three made-up figures, 3 colours, together | 18.5 s | 8 MB | 213,000 | 340 | 0.5 s | 123.1 / 125.6 |
| The same, one after another | 27 s | 12 MB | 305,000 | 663 | 1.0 s | 241.2 / 245.7 |
| A real split figure, one after another, 7 plates | 123 s | 22 MB | 636,000 | 829 | 0.9 s | 252.9 / 257.1 |
| The same, together, 3 plates | 103 s | 49 MB | 1,431,000 | 579 | 2.2 s | 542.1 / 549.0 |

- **Memory:** 24 bytes for each line, so 34 MB for the largest plate, and 32 more on the graphics card. The slicer took up to 1 GB.
- **Drawing** in Chrome at 1400 × 900, solid lines with light and shade, turning: 636,000 in 5 ms a frame, 2,544,000 (the same plate four times) in 12 ms, the slowest tenth 18 ms. Outside lines alone are 40 % of them. So all lines of the largest plate can be drawn on this computer without a trick.
- **Limits:** at most 12 million lines, 20,000 layers. Not measured: a computer without its own graphics card, a phone, reading in a browser worker, Bambu Studio's window open at the same time.
- **Numbers:** the number of layers was the slicer's on all plates. Our grams are 0 to 2 % below its own, so the page shows its total and uses ours to divide it.
- **Slicing is what takes time**: a figure on many plates needs about two minutes, and the 15 s hold for a cookie set only. So the page shows how far it is, and can be used meanwhile.
- **Flushing is the surprise:** on the largest real plate 230 of 549 g go out of the nozzle at colour changes and into the bin.
- Only version 02.09.02.65 was read. A kind of line that a newer version adds is kept and named as unknown, not dropped.
