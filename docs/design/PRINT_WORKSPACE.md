# Print: from parts to a file that prints well

Owner, 2026-12-23: "the prepare print feature [...] should be where I configure the print settings, custom support, select custom print settings, pick a profile (speed, accuracy, or balanced). I should be able to see how each layer is printed, inspect for any issues that might arise. And I should be able to select colors either based on my inventory or known brand colors. Basically almost like an orca slicer but custom tailored to my specs." Roadmap: W-65. Design; built are the tab with today's functions (slice 1, 2026-12-23), the reader of the layers (last section) and, switched off, slicing on the owner's computer (Security). No page uses the last two yet.

**Decided by the lead:** a fourth tab, **Print**, that every other tab sends its parts to. (Since 2026-12-29 no tab of its own: the last tile of 3D Imagine and the last step of the Cookie Cutter, `ONE_3D_EDITOR.md`, step 4. "The tab" below is this page.) "Save now" stays for who wants no more. The layers come from the Bambu Studio that is installed on the owner's computer, run in the background as a separate program; our code reads and draws what it wrote. We write no slicer and copy none of its AGPL code. The owner starts every print: nothing is sent to a printer.

## What the tab is to do by itself (list of 2026-12-26)

The person brings a figure in parts or a cookie design, and the tab prepares the print. **No line below has been proven by a print** unless it says so.

| Goal | Built | Open |
|---|---|---|
| **Two printers.** Which part goes on which, both ready at about the same time | "Two printers" (`TwoPrinters.tsx`, `packages/bambu3mf/src/share.ts`): each part is worked out on both, by time, room for colours and size; one click moves a part; one button saves both files, the plates of both are shown; one project for each printer | Times are ours until the layers are worked out, which "Show the layers" and Save do for both. Only for figures, not for cookie designs |
| **What goes where.** Which slot of the AMS holds which colour, from the own inventory | `GoesWhere.tsx`, `load.ts`: the numbers of the saved file; on an X2D the roll outside feeds the auxiliary nozzle, which prints nothing, contact layers neither (owner, 2026-12-28), unless that is chosen (`SecondNozzle.tsx`, remembered for each printer; then it takes the colour that saves the most flushing, but no part of 15 mm or less and no thin stripe). Painted parts whose colours do not fit at once go on more plates, and the page says so | More than one AMS; cookie designs leave the nozzle to Bambu Studio |
| **Tiny parts for a fine nozzle.** Eyes and the like on one plate for the 0.2 mm nozzle | "Tiny parts in their own file" (`TinyFile.tsx`): parts of 15 mm or less, by layer, one prime tower, never from the auxiliary nozzle; two files for the same printer | No print yet. Tiny parts of several figures in one file; together with two printers |
| **Alike shades as one filament** | Offered under "Colours" before slicing, with what it saves and its own Undo (`alike.ts`, `AlikeShades.tsx`), never for two that meet on the figure (`nearColours.ts`) | Judged on a screen, not on printed pieces |
| **One object after another** where it saves flushing | Was there; our own support can now be printed that way too | Which order is best is shown, not chosen by itself |
| **It stays on the plate.** Height against the width under the weight for every part, support included | "Will it hold on the plate?" (`hold.ts`, `HoldCheck.tsx`): said once beside Save, with one button for a brim or a joined foot; after slicing, whether the ring round a part is really there (`lookFor.ts`, "ring") | The limits come from **one** print that failed, and careful guesses |
| **It can stand while it prints.** Named before saving: a part on a tip, a thin neck under a heavy top. A part that is only tall for its foot gets a quiet mark | `safe.ts`, `StandCheck.tsx`, `saferWay.ts`, `turnSafely.ts` (2026-12-29): "Turn the part" looks at all ways up, on a split too (kept in `lay.down`), then "Our support", then "Cut it"; on a tip as small as those that failed the first press on Save only says so. The slicer's support is never counted | The limits come from two prints that failed; no print has proven that a turned part succeeds |
| **Every piece stands on the plate** | Checked for each file we make; it is not saved otherwise | |
| **Own support under hidden faces**, never against one that shows | `cradle.ts`, `OwnSupport.tsx`, see below | Only when a person chooses it, for each part or all at once, and the page says that it was hard to take off so far (2026-12-28). Never chosen by the app, never offered as a fix for a part of 15 mm or less |
| **Layers that follow the shape** | "How each part prints", for all parts or one, from finer to faster (`shapeLayers.ts`), with the time it takes | Parts of several colours that share a prime tower keep even layers. How it looks has not been seen |
| **Smoother faces over the slicer's support** | "Lines under the part": apart, close, closed | Which is best with which filament |
| **Support that touches in another material** | "Contact layers" (`touchFilament.ts`, `SupportContact.tsx`), offered with such a roll at home: PETG under PLA or the other way round, no gap. With the same material a gap is always kept. On a printer with a nozzle for each filament (H3C) instead what is made to come off, support for PLA before PVA, and no PETG; on all others neither of the two (`letsGo`, brief of 2026-12-29). "Position for me" offers it beside a whole figure that no side helps. After slicing: grams, changes of nozzle, minutes | No print yet. On one nozzle: is enough flushed to keep the two apart? Not for designs, nor for parts printed one after another |
| **Parts turned for the best surface** | The 3D Splitter's ways to lie | Together with the choice of printer: no |
| **Hidden faces cost no colour changes** | `hiddenColour.ts`: they take a colour that shows at their height, and no darker one near a lighter skin. Sliced: up to 17 of 38 changes less on one part, nothing on others | A large hidden face in few triangles spans many heights and stays as it is. No print yet |
| **A purge piece of use** | Was there (slice 9) | |

### Support of our own from the Print tab (`cradle.ts`)

- **Where:** solid from the plate up to 0.2 mm below hidden faces that hang. In space it stays 0.35 mm from everything that shows. Thin necks of 1 mm hold the part and snap off.
- **A part that would hold badly by itself** stands on its support alone, 2 mm above the plate, if the necks can carry its weight; else on both.
- **Where skin that shows is in the way below** a buttress leans in from the plate beside the part.
- **Always** a joined foot 1.2 mm thick (0.4 mm where it also joins the part) and a brim of 6 mm without a gap. The rule of first layer against height is asked of part, support and foot together.
- **A face that shows is touched only when the part would tip over without it:** at most four posts, as few as carry the weight, 2 mm from where two colours meet. They end 0.25 mm below the face, and a tip crosses that. The tips only touch (next section). They never count as holding: the page says that the part may let go early.
- **What is left** hanging has no support, and the page says so. Only where somebody picked Bambu Studio's support does that hold it, kept off what the cradle holds.

**Open:** cradles shaped by hand (tried outside the app, not printed either) hold more than these in places; a face or an eye is only kept clear by its colour border and by using few posts, the tab does not know what a face is; the first way up is not changed to avoid a post.

### What a real print of a figure showed (2026-12-26, 10 cm, 0.12 mm layers, A1 and X2D)

| Seen | In the tab now | Open |
|---|---|---|
| Two colours in stripes 2 mm wide on a wall, a change of filament in every layer: holes and blobs, although each change went through a purge piece | `tinyColour.ts`: says so for a colour whose stretches in a layer are mostly under 3 mm, over 2 mm of height or more, and advises parts of their own, pressed in | A button that cuts them out. Whether 3 mm is the right limit |
| Support under flowers 9 mm wide (gap 0.12 mm, layers 0.15 mm) was very hard to take off | Our own support is not offered for a piece of 15 mm or less (`cradleDefaults.smallMm`), and "all" leaves it out | Giving such pieces a flat back is a matter for the 3D Splitter |
| A small open part, printed tilted on a pillar: its shell began as pieces of 0.2 to 1.4 mm², some over a gap of support, some over nothing. One of two came out | "Look at these" names such a part once the plate is sliced, with "Lay it flat" where another way to lie is known (`islands.ts`). The limits are from this one plate and careful guesses |
| Much flushed between dark and light colours of small parts | "Thrown away" names the change that flushes most, with times and grams | Lowering it: of 160 to 500 mm³ asked, 0 to 6 go into hidden lines before a visible one, so nothing can be left out for certain. 200 mm³ into dark colours is set by hand on two plates and waits for their print |
| Lines from support on the back of hair and head | "Lines under the part"; support kept to hidden faces | Which spacing is best: needs a print |
| Edges of hair that began in the air became loops | After slicing, "Starts in the air" finds them | Counting such starts on faces that show **before** slicing, and choosing the way up by it |
| Small parts pressed in (eyebrows, mouth) held without glue | | The gap that did it could be kept as the usual one for small parts |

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

Since 2026-12-24 the plates stand above the picture and the settings beside it are always in sight (see "The settings" below); the drawings show the plan from before. Then: plates on the left, the plate in the middle, choices on the right, one main button. The drawings are ours and not the app; the figures in them are made up, and were sliced and drawn from the G-code by the reader below. The support note in the second is an example.

**How should it print?** Fast, Balanced, Fine. The same three for every kind of part; what they mean comes from the list above. For cookie parts Balanced is today's Fine detail, and every choice keeps the settings of [the standard](../../reference/charm-cookie-cutter/CURRENT_STANDARD.md): 100 % filling, three walls, no support.

**How should the parts lie?** Each choice says for these parts what it costs: support in grams, hours, and marks on what shows.

| | What it does | What it costs |
|---|---|---|
| **Best looking** | Marks and wide layer steps go where nobody looks: a rounded part leans on a support of its own, a dome is tilted or gets its brace | Often more support and time. On one shell, 45° with its own support left a third of the marks of today's way (our estimate), for 13 g and 54 min more |
| **Simple** | Least support, flat and firm on the plate | Layer steps where they fall |
| **Strong** | Layers run along the pull; more walls and thinner layers where it is narrow | Asks where it is held and pulled. More filament. Never a number of kilograms |

Cookie parts are left out: the standard says how they lie.

**Colours.** My filaments or All brands, one row for each filament, with the colours it stands for as dots; opened, each can get a filament of its own. **Built 2026-12-23.** In the file such colours always were one filament, without a change between them; only the page listed them one by one. A colour that is not at home shows the nearest one that is.

**Print the parts.** All together, One after another, One on each plate, each with its grams and hours before it is chosen. One after another adds the purge piece by itself, as now.

![One after another](w65/3-one-after-another.png)

*A bolt in place of the block?* Not at first. The piece must take a fixed amount of plastic in every layer with a change, in one closed area behind the part, or the wrong thing is printed first. A bolt is thin where the thread is, and a mix of colours, perhaps of materials, holds badly. What can work is a plain useful shape with a wide, even outline, such as a pen pot or a door wedge. That is slice 9, after a block has been printed.

**Support.** None, ours, or Bambu Studio's. Since 2026-12-29 the app never chooses Bambu Studio's by itself, for a split figure or for a list of files: two tall parts failed on it. Only a person picks it, and with ours it does not fill in what is left. Saved cookie sets and designs keep what they have.

**The other settings** are below these, reached by scrolling and not behind a fold (owner, 2026-12-24), except two: "More about support", closed, which says how many were changed, and "Before you print", closed once it was read: see "The settings".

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

The page asks the program on the owner's computer (`tools/host.mjs`) to start another program. Built as slice 2 (2026-12-23) in `tools/slicer.ts`, `tools/slicerProject.ts` and `tools/ownerOnly.ts`; each line has its test in `tools/slicer.test.ts`. **Reviewed by an agent that did not write it and by the lead, 2026-12-23; what was found is fixed or named below. It is switched on with the page that uses it (slice 3).**

- **Who:** off unless `CHARM_SLICER` and its two companions are set ([DEPLOYMENT](../DEPLOYMENT.md)); the settings of the folder for designs do not switch it on. Only the owner's sign-in, at the app's own address, from the app itself: one code for both, `ownerOnly.ts`. Never through Funnel.
- **What:** `POST /__charm_slicer` with a project as its body, `GET …/<job>` for how far it is, `GET …/<job>/<plate>`, `POST …/<job>/stop`. Nothing in a request names a file, a program, a printer or an option. The number of a job is 128 random bits made by the host.
- **The project is opened first,** in a thread of its own, for 60 s at most. At most 64 MB, and 400 MB of what is in it, counted while unpacking whatever size the file claims; of that, 4 MB of settings and 32 MB for each other file that is no mesh. Only the eleven names of files that our writer uses and `3D/Objects/object_<number>.model`; no paths, links, folders, doubled names or passwords. XML only with the elements and attributes that our writer writes: no declarations, comments or entities but the usual five and line breaks, at most 8 deep. Places, numbers of parts, plates and filaments must look like such, and no setting may be "nan", infinite or larger than the slicer can hold. **The slicer gets a new file made from what was read,** never the one that was sent.
- **Settings:** only those that our own export can write (the profiles in the catalogue, `printSettings.ts`, and the names the writer adds). See the next table for those that lead out of the project.
- **The program:** at its usual place, or a full path to `bambu-studio.exe` in the host's settings. No shell. Fixed words: `--datadir <own> --outputdir <own> --slice 0 <own>\in.3mf`. A new folder below the temporary one for each job, one for each port of the host. It gets none of the host's settings, and its search path holds Windows only.
- **Limits:** one job and one waiting; 10 minutes; 600 MB for a plate, 3 GB in all; 4 GB of memory, looked at four times a second; then the program and all it started are stopped. The folder goes after a stop or a failure, when the page has fetched the result, when the next one starts, or after 10 minutes. What a crash left, the program too, goes at the next start; only a program that was started on that very folder is stopped, never the owner's window.
- **Answers** are fixed words and numbers. What Bambu Studio warned of (`result.json` in the job's own folder, at most 8 MB) is told as one of five words of ours, `floating`, `leans-out`, `empty-layer`, `unsupported` or `other`; its own text, which names parts, stays on the computer. G-code comes as `application/octet-stream` to be saved, with `nosniff`, rules that allow nothing, and `no-store`. The page reads it as numbers; texts from it (colours, names) are checked and shown as text.

**Settings that make Bambu Studio start, load or send something.** Looked up among the names in version 02.09.02.65. One that is empty is left out; with anything in it, the project is refused.

| | Settings |
|---|---|
| Starts programs | `post_process`, in any spelling, in the project, a part or a range of heights. The answer says so: `starts-programs`. Bambu Studio's command line refuses it too ("not supported under CLI", tried with a harmless script: it did not run); its window warns that such scripts run by themselves |
| Loads files from a path | `bed_custom_texture`, `bed_custom_model`, `printhost_cafile`, `inherits`, `include` |
| Network | `print_host`, `print_host_webui`, `host_type`, `printhost_apikey`, `_user`, `_password`, `_port`, `_path`, `_group`, `_authorization_type`, `_ssl_ignore_revoke` |
| Pictures | `thumbnails`, `thumbnail_size`; pictures and G-code in the file, and `thumbnail_file`, `gcode_file` and the like at a plate |
| Names used to find a file | `printer_model`, `printer_settings_id`, `default_print_profile`, `filename_format` and all others: no `\`, `..`, `:/` or `/` at the start |
| In the parts | `source_file`, drawings (`BambuStudioShape`, `filepath`), text with fonts: elements we do not write. `p:path` only to a mesh in the file, which cannot hold further parts |
| Profiles in the file | `process_settings_1.config` and the like: not on the list of names |

Start-up code and other code for the printer goes on as it is: the slicer copies it and does not run it. It is run by the printer, if the owner prints the file.

**With Bambu Studio open** (tried, with a window that had its own settings folder): slicing beside it worked, the window stayed as it was, and no file in its settings or in the owner's own was written. `--datadir` is followed; the command line wrote nothing there. That it never *reads* the owner's settings is not proven.

**Not covered:** the limit on memory counts the slicer itself, not a program that it would start. The slicer is a large program that reads a file from elsewhere: wrong numbers are kept from it as far as we know them, but a mistake of its own cannot be ruled out. A program on the owner's computer can write the sign-in itself, as with the folder for designs; it could also start Bambu Studio itself.

**On a phone:** the last step of a cookie (`apps/web/src/phone/SaveStep.tsx`) asks the host for the same things with the same code: `useDesignPrint` says what is printed, `useLayersView` draws it. One finger on the slider or on the picture goes through the layers, two turn and zoom, and a list opens from below without covering the picture. All lines are drawn, up to 3 million; above that the page says that it is too much. The layers are dropped as soon as anything changes and when the step is left. Tried in emulated phones, not on a real one. **No Bambu Studio, or no host:** the button is not there; the page says "To see the layers, open Charm Studio on the computer that has Bambu Studio", and all else works, with our estimates marked as such.

## Slices

About a day each, each useful alone.

| | What | Depends on |
|---|---|---|
| **1** | The tab: "Print" in the other three sends parts there; printer, quality, colours, order, support and Save in one place, with today's code. The old windows get a link to it. **Built 2026-12-23** (`apps/web/src/print`, test `e2e/print-tab.spec.ts`): the tab shows the work of the tab one comes from. Not in it: purge pieces on the plate (slice 7), models without colours, the phone | `claude/shell-45-app` merged |
| **2** | The host runs the slicer: requests, limits, clean-up, tests of every line under Security. **Built 2026-12-23, reviewed, off by default** | nothing |
| **3** | Show the layers: slider, kinds and filaments, time, grams, thrown away, changes. **Built 2026-12-23** (`apps/web/src/print/layers.ts` and `LayersPanel.tsx`, drawn by `packages/render/src/layersView.ts`; tests `e2e/print-layers.spec.ts`). The host still has to switch slicing on | 1, 2 |
| **4** | Look at these: one list from our checks, the slicer's words and the layers (starts in the air, support on finished skin, much flushed), with Show me. **Built 2026-12-23**: see "Look at these" below; tests `printing/lookFor.test.ts`, `print/looks.test.ts`, `e2e/print-look.spec.ts` | 3 |
| **5** | Fast, Balanced, Fine for split figures too, and walls, filling and the rest. **Built 2026-12-24**: see "The settings" below; tests `bambu3mf/test/ownSettings.test.ts`, `printing/ownPrint.test.ts`, `e2e/print-settings.spec.ts`, and sliced with `tools/bambu/print-settings-check.ts` | 1 |
| **6** | Best looking, Simple, Strong for all parts at once, with what each costs. **Built 2026-12-23** (`packages/mesh/src/goalWay.ts`, `apps/web/src/split/goals.ts`, `apps/web/src/print/PartWays.tsx`; test `e2e/print-ways.spec.ts`), see [How the parts lie](#how-the-parts-lie-slice-6) | 1 |
| **7** | The cost of each order before choosing, purge piece on the plate. **Built 2026-12-24** (`print/PrintOrders.tsx`, `PurgeCard.tsx`, `costs.ts`, `bambu3mf/src/estimate.ts`; test `e2e/print-orders.spec.ts`), see [What each order takes](#what-each-order-takes-slice-7) | 1, 3 |
| **8** | Strong: walls and thinner layers at narrow places by height; areas that support must not touch | 5, 6 |
| **9** | A purge piece of use. **Built 2026-12-24** (`packages/bambu3mf/src/pieceShape.ts`, `apps/web/src/print/pieceShapes.tsx`; tests `bambu3mf/test/pieceShape.test.ts`, `e2e/purge-shape.spec.ts`), not printed, see [A purge piece of use](#a-purge-piece-of-use-slice-9-2026-12-24) | 7 |

**Done means:** a new user gets from parts to layers without help; at most about seven choices in view; the old ways give the same file as before, byte for byte; by keyboard, both themes, 1024 × 768; layers there within 15 s for a cookie set.

## The settings (slice 5, 2026-12-24)

Owner, 2026-12-24: "needs to be more polished with more settings", and "I don't like that I have to click on more settings to see more setting, I should still be able to scroll". One column, in the order one decides: how it should print, how the parts lie, colours, order and support, layers, walls and filling, surface and hold, one part only, printer. Under it stay what the print takes and the two buttons.

**What looked unfinished before** (pictures of a cookie set, a figure and an opened file, both themes, 1440 and 1024 px):

1. A small plate in a large empty field, the parts tiny. 2. A column of its own for one plate, empty below it. 3. Four profiles below each other in place of three beside each other; a figure and an opened file had only a sentence. 4. Every colour that is not at home took three lines. 5. Facts that looked like controls, and almost nothing to set. 6. Printer and nozzle behind "More". 7. Nothing in the middle while the slicer works, and the progress pushed the button up. 8. A paragraph and two buttons below each other in place of time, grams and changes. 9. "Choices" and "Layers" hid each other, and what the colours of the lines mean was far from the lines.

**Each row** starts at the value of the profile, shows that it was changed by heavier letters and an arrow in the margin that takes it back, and has the word of Bambu Studio behind "?". "Back to the profile" takes all back, and has an Undo.

| Setting | Key in the 3MF | Ends | In the G-code of Bambu Studio 02.09.02.65 |
|---|---|---|---|
| Layer height (walls and base) | `layer_height` | what the machine profile allows: 0.08 to 0.28 mm for 0.4, 0.04 to 0.14 for 0.2 | 0.2 to 0.12 and 0.28 |
| Fine layers | `layer_height` of the height ranges | the same | not sliced here; the ranges themselves were before (P1) |
| First layer | `initial_layer_print_height` | the same | 0.2 to 0.28 |
| First layer speed | `initial_layer_speed`, `initial_layer_infill_speed` (1.75 times) | 5 mm/s to the profile's | 50 to 20 and 105 to 35 mm/s |
| Speed | the speeds of walls, filling, solid layers, tops and gaps, times 0.7 or 1.24; never over the machine's | slower, normal, faster | outside wall 200 to 140 and 248 mm/s. Inside wall and filling get no faster: the filament's flow is the limit |
| Walls | `wall_loops` | 1 to 10 | inside walls 310 to 1155 mm of filament with 5 |
| Filling, pattern | `sparse_infill_density`, `sparse_infill_pattern` | 0 to 100 %, nine patterns; at 100 % only straight lines or rings, others stop the slicer | 495 to 1185 mm with 40 %, 0 with 0 %; each pattern has other lines |
| Solid on top, below | `top_shell_layers`, `bottom_shell_layers`, with `…_thickness` 0 so that the number counts | 1 to 20 | 881 to 359 mm with 1, 1725 with 10; below 2082 |
| Seam, smooth the top | `seam_position`, `ironing_type` | lists | starts at the back 52 to 65 %; 0 to 14 and 19 mm |
| Brim, its width | `brim_type`, `brim_width` | where needed, none, a ring of 1 to 15 mm | a ring: 0 to 32 mm, with 10 mm 101; "none" only read from the file, the profile made no brim here either |
| Prime tower | `enable_prime_tower` | on, off | 1062 to 0 mm |
| Rinse inside the parts | `flush_into_infill` | on, off | flushed 2858 to 2620 mm |
| Support: stands on, slopes, gap, dense layers | `support_on_build_plate_only`, `support_threshold_angle`, `support_top_z_distance`, `support_interface_top_layers` | list; 10 to 80°; 0.2 to 1 nozzle; 0 to 5 | lines over the foot 193 to 36; 682 to 1609 mm with 80°; gap wider and narrower; 75 to 147 and 0 mm |
| Profile, nozzle and plate of a figure | the profile's own values, `curr_bed_type` | what the printer has | 0.28 and 0.08 mm; 0.1 mm with 0.2; the plate only read from the file |

Walls, filling, pattern, solid layers and brim also for one part (`model_settings.config`; sliced: one of two parts with 6 walls). The other keys are of the whole print, or of no use for one part.

- **Handles and locks keep the settings of their standard**, whatever is changed for the others. Cookie parts can be changed; the page then says "Not the tested settings", and the name of the file says `OwnSettings`. The profile itself is as before, byte for byte.
- **Another nozzle:** what it cannot print waits, is not used, and is said.
- **An opened file** starts from its own settings. Where it has heights by range, layer heights are not offered. Its code stays unsaved and is said, as before.
- **Left out:** *small ears*, since Bambu Studio makes only ears that somebody placed by hand: `brim_ears` gave no brim at all. Since 2026-12-24 it is offered nowhere; a design that has it opens as before and is saved with no brim, which is what it always printed. The purge piece's size stays a list of three. Acceleration, flow, temperatures and cooling belong to the filament's tested profile. What "Strong" does is said under the next heading.

**Where it is kept.** Brim, seam, smoothing and support of a design have a place in its parts and stay there, with Undo. The others have none: they are kept in this browser for each design and each split model (the last 200), and so are "My settings" (50, by name, with the profile they were made on). So they do not go along with a design that is opened on another computer. That needs one optional field, such as `printing.changes` (`{ all: Record<key, string>, parts: Record<id, Record<key, string>> }`, the shape of `OwnChanges`), and with it the next schema.

Code: `printopt/src/ownChanges.ts` puts the changes on any plan, so the page, the layers and the saved file cannot differ; limits in `ownPrintDefaults`; the rows in `print/SettingRows.tsx` and `SettingGroups.tsx`, the same for designs and figures.

## What each order takes (slice 7)

Owner, 2026-12-23: printed one after another the prime tower goes, and the colours mix; so a sacrificial piece beside each part. The piece and the orders existed; now one sees what each costs before choosing, and the piece itself.

- **Four orders side by side** for a painted figure: all together, one after another, one on each plate, one colour each, with changes, time and filament. One colour each is what "Colour the parts" was. The cards Fast, Balanced and Fine say time and filament too. Cookie parts have no choice of order, and their cards are as before.
- **≈ is our estimate** (`bambu3mf/src/estimate.ts`): every layer of every part is cut once, and walls, solid layers and filling are laid at the speeds, flows and accelerations of the profile, with every change, flush and tower. The nozzle is followed along the real outline as the slicer's own clock does it (`pace.ts`): the outline of a figure bends every half millimetre, and the lines of a gyroid all the way, so the head is hardly ever at its speed; before 2026-12-29 the outline was taken as nearly smooth, and figures came out up to a quarter too short. What no profile says is in `printEstimateDefaults`, each number with where it comes from. `tools/bambu/where-time.ts` reads from sliced G-code where the time goes: walls, filling, getting up to speed, moves, support, start and changes. Against Bambu Studio's command line: six figures of 20 to 38 parts by color, A1 and X2D, even and variable layers, 24 files, are 8 % off at most; 20 files of made-up shapes (`tools/bambu/numbers-check.ts`; both printers, 0.2 and 0.4 nozzle, one to four colors, together, by color, by object, support) 8 % in time, 5 % in weight, 2 in changes, and `tools/bambu/numbers.test.ts` keeps them within 10 %; eleven of twelve other files that had been sliced before are within 14 %. The one furthest off (19 % too long) is a part on many thin ribs of our own. Not counted: support drawn by hand, and the changes for support with a filament of its own. The second nozzle of the X2D has slower speeds of its own, and shells that reach into each other count once. On a printer with two nozzles (X2D) only a nozzle that gets another filament is flushed, and the grouping with the least flushed is taken. "Show the layers" puts the slicer's own figures in place for the order that is on.
- **What variable layers take, before they are on** (2026-12-29): under "Layer height" one line says "Variable: ≈ 1 h 50 min more, or ≈ 10 min more at “Faster”.", for all parts or for the chosen one, with one press for the place of the slider that takes least. Once they are on it says what that place saves. Both sides are worked out here, after everything else. Below 10 minutes of difference no place is offered. How the fast end looks was not seen on a print.
- **Fewer changes of color** (W-70d, 2026-12-29): `fewestChanges` (`apps/web/src/export/colorWay.ts`) looks at every way up of a painted part and counts the layers that need a second filament (`changesOf`). Ways with little contact, too tall for it, with more support, with more marks on the skin that shows, or that do not pass the check for standing (`riskAs`) are left out; hidden faces do not count, as the file gives them a color that shows at their height. Then the usual estimate is made for all such parts turned at once, and for the two that save most alone: printed together, one part that stays as it is keeps changing on every layer. A row appears only from `lessChangingDefaults` on (10 changes, 10 minutes, a tenth of the time). Its button lays the parts by hand (`LayChoice.down`: the side that lies down), with one step to undo; the choice is saved with the design, and older designs open as before. A better order gets a row of its own. NOT TESTED in print.
- **What the changes cost** (W-70d, 2026-12-29): the estimate also keeps what a plate takes only because it has several filaments (`PlateEstimate.waste`: the changes, what is flushed, tower and purge pieces) and which object and which mm of height it is for (`causes`). There is no second count. On a layer that several parts share, each counts by how much it adds to the filaments the layer needs (`shares`). `wasteOf` keeps it as shares of all time and weight, so figures of the slicer, or corrected ones, can take the place of the estimate. A part is named from 60 % of the time on, a height when 70 % lies in at most 40 % of the part (`lessChangingDefaults`; choices of words, not measured). It says "about" until a real print confirms it.
- **A color on another plate** (`FigureInput.away`, `apps/web/src/printing/colorAway.ts`): with "All together", the painted parts that have this filament get plates of their own. Only offered when the two groups share no filament: one that both need is changed on both, and nothing is saved. Kept while the app is open, not in the design.
- **Fine layers only where they show**: with Fine chosen, the page offers Balanced with "Layers follow the shape" and the time that wins. Known gap: painted parts that share a tower keep even layers in Bambu Studio, so it is not offered there.
- Each hint shows time and grams before and after, and what was taken stays as a row with Undo (`lessDone.ts`). None makes support by the slicer, uses the second nozzle or changes a filament.
- **Fast, Balanced, Fine** are the same three profiles of Bambu Studio for figures and for designs: 0.28, 0.2 and 0.08 mm with a 0.4 nozzle. Cookie parts have their own three by the standard: Fast is 0.28 too but keeps finer layers in the picture, and the finest is 0.08 only there and 0.16 elsewhere. The words mean the same; the cookie's are left as they are.
- **The purge piece on the plate** is drawn in the filaments it takes, in its true size, and is dragged or moved 5 mm at a time with arrows. It only goes where it is still printed first after every change (`PieceZones` in `purge.ts`: further from the part than the part's own areas are from each other, and not in front). Where pieces and parts were put by hand, and plates that are held, is kept in this browser (`printing/placesKept.ts`), for each kept split too. The parts stay where they are as long as the print head keeps its room; else they are laid out anew, and where that does not work either the piece goes back. "Take away" and "None" print one after another without it, and the page says that the colours mix. A place is kept while the app is open, not in the design.
- **Room for the print head** between parts comes from the printer's profile, and nothing on the page can make it less. The page says it in one line: "The print head has its room: 74 mm between parts."
- **A part too large together with its piece** gets a plate of its own with Bambu Studio's tower. Before, the whole order was refused.

**Before you print** has four lines: plate, that it is clean, nozzle, drying. Drying is what the list of filaments gives for the AMS. Below the colours, one line for each filament with something to say: weak across the layers (`impact_strength_z` of its profile below 8 kJ/m²; PLA Basic has 13.8), plates without a bed temperature, no profile for the nozzle. Other makers' filaments are never called weak: their profiles copy that value. When a peg or a pin of the design stands up in such a filament, the line says that it can snap; it is advice and changes nothing. "Test how tight it fits" under "Order and support" opens the test piece ([SPLIT_SIZES](SPLIT_SIZES.md)).

## Plates by colour (owner, 2026-12-28)

What one wants of a plate, and what the page does by itself with "One colour each":

- **Each colour is one object** (`bambu3mf/src/byColour.ts`, `FigureInput.byColour`): the parts of a filament are volumes of one object, so the slicer prints them together and changes filament once for each colour. Settings that Bambu Studio keeps for a volume stay with the part. A part changed in a way that only an object can have is an object by itself. What comes to the same is no change: a choice that is the profile's own, and "None" for a brim beside flat, low parts that surely get no automatic one (`ownPrintDefaults.noAutoBrim`). Between two parts of a colour is always the room of their brim, also when they were put there by hand.
- **As few plates as possible:** each colour's parts are turned in steps of 5 degrees and packed; the outlines of the colours are then set beside or behind each other with the room of `clearArea`. Up to 12 colours every division over plates is tried, above that the largest go first. Of what lies side by side one colour at most may be higher than the rod, and on a plate one at most higher than the lid.
- **Lowest first, tallest last**, by the tallest part of each colour.
- **How they lie** (`flatWayUp`, `flatWay` in the defaults): a flat side first; a large hollow part with the hollow side down, and under the rod where that costs at most 1.6 times as much. Kept as `lay.flat` in the recipe of new splits with the number of the rule: `true` is the first one, by which a split saved on 2026-12-28 still lies, 2 this one. The Print page turns it on where nobody chose how the parts lie, and does not save that. A hollow part lies on a flat side that turns it over, such as a top that was cut off, only when that face is truly flat (`levelMm`, `levelShare`), it needs no support at all that way and stands firmly there (`standing`). None means none: a little on the coarse grid is looked at three times as finely, and a tip that begins in the air beside the flat top counts, however steep it is (`startsInAir`). Else it keeps its hollow side down (owner, 2026-12-28, 10:16 PM), and is tilted where its flat rim would need support on what shows and a tilt needs none there. A part that lies much as it stands in the figure, such as a dress on its hem, is not turned over and keeps its flat side. A solid part that was cut flat is not hollow (`cutFlat`: half of what is hidden is one flat face, and nothing that shows stands out past it by 0.1 mm; with a rim it is a hollow), so a block with a pin goes onto a side and the pin lies.
- **Support** is that of Bambu Studio in the part's own filament. A contact roll, the second nozzle and holders of our own are used only when chosen.
- **Tiny parts** have their own file for the 0.2 mm nozzle unless that is unticked. A part with a small foot gets a brim that touches it (gap 0) and no elephant foot correction by itself, however the figure is printed (`smallBrim.ts`, `smallBrimDefaults`): how small comes from the foot's area against sliding, and its width against the height through the middle of the weight. The brim is as narrow as will do, 2 to 6 mm, and lies only in the holes when the outside shows, the holes do not, that is enough, and the part is not tall on little (a brim in a hole does not stop it tipping). "Leave it out" under the plates, or Brim set to None for one part, switches it off. Parts of one colour that are one object share the brim, as Bambu Studio has one for each object; a part set to None is an object by itself. A small part of which nothing hangs also goes without the slicer's support: Bambu Studio sets some round a tiny foot and then leaves the brim out.
- **Parts to print** (`print/PartsToPrint.tsx`): what is printed already is unticked and kept for each model in this browser (`printing/printedAlready.ts`). Pegs are off until ticked. "Print together with another figure" keeps the parts in the export worker (`export/figureSet.ts`) until the page is closed.

A painted figure keeps its other three orders as they were. Not tested in print.

## Many files, many plates (W-83 a, owner, 2026-12-28)

"Print several files" on the Print page (`print/SheetPrint.tsx`, `print/sheet.ts`): 3MF, STL, OBJ and GLB files, several at once by button or drop, and the parts of an open split by "Print together with other files". The list says from which file each part comes.

- **To start:** one press on the empty Print page opens the window for files, and files can be dropped anywhere on it (2026-12-31).
- **Size.** STL and OBJ files do not say their unit. Those added together are judged together (`unitsTogether`): a mouth of 3 mm beside a head of 40 mm is 3 mm high. Only files too small to be judged alone change, and the list says where the size came from. One added later by itself is a guess, as before.
- **Names.** Parts of several files with the same name are told apart by their file on the page.
- **Saved designs** (`print/SheetDesigns.tsx`, `print/designShapes.ts`, 2026-12-31): "My designs" beside "Add files", several at once by their pictures, or a `.wcad` file. None is opened or changed. Every shape that prints is a part with its name and its colors, as large and the way up it has in the design, so there is no field for its height. Cookie cutters, stamps, handles and locks are left out, since their tested settings belong to their own page, and hidden parts too; the list says how many. The layers and the filling that were chosen for its parts on its own page come along.
- **What is a part.** Volumes of a 3MF object that touch are one part, those that stand by themselves are parts of their own. Helpers of the slicer (blockers, enforcers) and what the file marks as not printed are left out. Up to eight colours are kept as they are; a part with more prints in its main one, and says so.
- **What is not taken over from a slicer project:** its print settings and where its parts were on a plate. The number of its plate is shown, and parts keep the way up they had. Cookie cutters and stamps are printed from their own page, as their tested settings would be lost here.
- **Order.** The rules of "Plates by colour" for all files together. Copies, and one click to leave out what is printed already.
- **By hand.** A part is dragged on its plate, its name is dragged to another plate, or the plate is chosen in the list. From then on all others stay where they are. "Hold" keeps a part or a whole plate in its place while "Arrange again" lays out the rest; nothing else comes onto a held plate by itself. A part put over the edge is set back onto the plate; one that has no room on the plate asked for gets another, and the page says so. Two parts too close to each other, or both too tall for the head to pass, are named, and nothing is saved until one is moved or all is arranged again. A part in several colours gets its place by itself and cannot be held.
- **Limits** (`sheetDefaults`): 300 parts, 6 million triangles, 50 copies of a part. A file that cannot be read is named and the others are used.
- Proposal, not tested in print: that a plate arranged by hand prints without a collision rests on the room that `packages/bambu3mf/src/stay.ts` keeps for the head, as for plates laid out by itself.

## How each part prints (W-83 c, 2026-12-28)

One group on the page (`print/HowParts.tsx`), for all parts or for the one that is clicked on the plate, with what it takes before and after, both worked out here. It writes own changes (`ownChanges.ts`), so nothing chosen means a file as before.

**Several files (2026-12-31).** The same group is on the page with several files (`print/useSheetHow.ts`): for all parts under "How should it print?", for one part in the list right at its name or by a click on the plate. The kind of layers, the filling, a height range of either and the print order of a plate are each at most three clicks away, and the parts show the layers or the filling in colors. What was chosen on the page of a split model comes along to the list, but for the print order, which was of other plates. A print order in which the head would hit a part is said, and nothing is saved until it is changed.

Each of the three has one row that is always there, in the words of a slicer: Layer height (Even or Variable), Filling (Even or Variable, then how much) and Print order. Where nothing is printed one after another, the row of the order says why, and where that can be chosen, one click does it.

**Layer height that changes** (`follow_layers`, `follow_fine`): the layers follow the shape, as before, and a slider moves the rules between a fine end, the usual ones in the middle and a fast end (`shapeLayerEnds`). The plate shows the thickness in colors. The graphics card puts them on by height (`placeColours.ts`), and how a shape slopes is found once, in the worker (`slopesOf`), so dragging the slider goes through no triangles. All parts of one color are one object, and an object has one list of heights: a part that keeps even layers comes in with those, the thinnest counts at every height, right above the end of a part only the others count, and the page names the parts it counts for. Parts of several colors that share a prime tower keep even layers.

**Automatic layer height** (`follow_layers` 2, `shapeLayerAuto`): the same way of finding slopes with one set of rules and no slider. A step on skin that shows stands at most about 0.06 mm high, for all but 3 % of the skin at each height; steep walls and hidden faces get up to 0.2 mm. **Edges that fit** (`free_edge`, `firstLayer.ts`): a hidden edge on the plate counts where the part above it does not stand out further, so not where `firstLayerBack` was there before. A thin negative part takes away `jointRoom.firstLayer`, in squares of 0.1 mm. It is not the slicer's elephant foot correction, as that goes round seen edges too, counts for the whole object of a color and leaves a gap to the brim. Both are off until something was printed with them.

Sliced with Bambu Studio for the A1, 0.4 mm nozzle, by `tools/bambu/how-parts-check.ts`: a turned shape 63 mm high with a flat foot, a neck, a ball and a peg.

| Layers | Bambu Studio | Estimate here | Layers in all | On the neck | On top of the ball |
|---|---|---|---|---|---|
| Even, 0.2 mm | 46 min, 12.5 g | 49 min, 11.8 g | 315 | 0.20 mm | 0.20 mm |
| Variable, finest | 72 min, 12.9 g | 76 min, 11.8 g | 535 | 0.13 to 0.14 mm | 0.08 mm |
| Variable, middle | 55 min, 12.6 g | 57 min, 11.8 g | 396 | 0.14 to 0.20 mm | 0.08 to 0.11 mm |
| Variable, fastest | 39 min, 12.9 g | 41 min, 12.5 g | 250 | 0.22 to 0.28 mm | 0.16 to 0.22 mm |

Of one color and unequal height, sliced in both orders: beside a part of 10 mm with even layers a pillar of 30 mm at the fastest end has 0.20 mm, above it 0.28 mm; beside one at the finest end an even pillar has 0.08 to 0.09 mm, above it 0.20 mm.

No print has shown how the ends of the slider look.

**Fine layers from a height up** (`fine_from`, `fineFromDefaults`; brief of 2026-12-29): one part has 0.2 of the nozzle above a height, 0.08 mm with one of 0.4, in the same list of heights as variable layers; with those the thinner one counts. The angle that a face may have before it hangs comes from the layer over half a line: 44° from flat at 0.2 mm, 30° at 0.12 mm, 21° at 0.08 mm. It begins 2 mm below the lowest place in the upper 55 % of the part of which 3 mm² no longer hang then (`fineStart.ts`), else at half its height. Beside a contact filament only a part that is alone may have it, as all others on a plate with a tower need the same layers. Worked out, not sliced, not printed.

**Weak places with care** (`care_places`, `carePlaces.ts`, `careDefaults`, 2026-12-29, owner: best quality and success rate): settings by part, only where a part needs them. Two rules, each a helper shape (`modifier_part`) cut to the outline of its part, so the rest prints as before and the part beside it in the object of a color too:
- *Thin places get two more walls* (at most 6). They are the thin places of the filling below, up to 80 mm² for 3 mm or more in any of the three ways. Two more walls make 5 mm nearly solid.
- *Slower where it is slim* (0.6 of the speeds of walls, filling and tops, none below 30 mm/s): from the lowest height on that is more than 4.5 times as high over a cross-section below it as that is wide on its narrow side, up to the top. The nozzle pushes sideways, and a slim part sways with it. "Wide" is the width of a square bar that bends as easily, as in `safe.ts`.

The page says what it does with the reason in one line, and the time and grams before and after count it. It is off until something was printed with it. The 4.5 comes from one day's prints: all that came out without help were lower than that for their foot, those that failed 6.7 to 36 times. All other numbers are careful guesses. Bambu Studio takes over both, for the A1 and the X2D, also with a part of the same color in the same object, which keeps its own walls and speeds (sliced 2026-12-29). NOT PROVEN BY A PRINT.

What is not built again here: finer layers on shallow slopes are Layer height, Automatic; small layers that need time to cool are slowed by the slicer itself, and a soft tip gets the thin post; acceleration can only be set for the whole print, not for a place.

**Filling that changes** (`fill_places`, `fill_range`, `densePlaces.ts`): light, normal or strong, each with a base and a denser filling where a part is weak (`fillPlaceDefaults`). The part is looked at in cells of about 1 mm. Thin is a cross-section of up to 80 mm² that goes on for 3 mm or more, along any of the three ways; under a flat top of 60 mm² or more the 3 mm below the solid layers count. Each place is a helper shape (`modifier_part`) with a filling of its own, cut to the outline of its part, so that it does not reach into the part beside it. It stays with its part, also in the object of a color. A place by hand is a range of heights in one part, and goes before the others. A number set by hand under "Filling" takes the place of a level, and the other way round.

The same shape, sliced; the filling as mm of line for each mm of height:

| Filling | Bambu Studio | Estimate here | Foot, low | Under its flat top | Neck | Ball |
|---|---|---|---|---|---|---|
| Even, 15 % | 46 min, 12.5 g | 49 min, 11.8 g | 2353 | 2257 | 101 | 1099 |
| Light | 46 min, 11.8 g | 48 min, 11.0 g | 1667 | 3540 | 101 | 781 |
| Normal | 49 min, 13.9 g | 50 min, 13.2 g | 2353 | 5649 | 195 | 1099 |
| Strong | 52 min, 17.9 g | 53 min, 17.5 g | 3690 | 9669 | 305 | 1690 |
| 80 % from 40 to 46 mm | 48 min, 15.0 g | 51 min, 14.4 g | 2353 | 2257 | 101 | 3610 |

In the object of a color each part keeps its own: a strong shape beside an even pillar, and the other way round, came out of the slicer as chosen. No print has shown how much stronger a part gets.

**Order by object** (`print_turn`, `turns.ts`): where the objects of a plate are printed one after another, the list "Print order" gives each a turn, dragged or moved with the arrow keys, with the numbers over the parts. Without turns it is as before, the lowest first and the tallest last. `turnClashes` tells at once what the rod of the head (in the same row) or the top of the printer would run into, with the clearances of the printer's profile; such a file is not made. An object counts as high as the top of its last layer, for this check and for planning the plates, so the plates never hold an order that the check refuses. Shared over two printers the usual order counts.

Three pillars of 6, 12 and 20 mm, each in its color, were sliced in three orders. Read from the G-code they are printed as chosen: 6, 12, 20 mm as usual; 20, 12, 6 with the highest first; 12, 6, 20 with the middle one first. No print has been made in an order chosen by hand.

**All of it on one plate** (2026-12-29, `how-parts-check.ts --only together`, A1, 0.4 mm): three parts, one after another in an order of one's own. The G-code has them in that order. Layers that change are within 0.002 mm of the list in the file, 0.08 to 0.20 mm. A Strong part with such layers is 29 % full in its foot and about 80 % under the flat top and in the neck; a part with 60 % between 6 and 12 mm is 69 % full there and 21 % elsewhere, and has the 4 walls that were chosen, the others 2. (Lines overlap the walls, so the shares come out a little above the setting.) Bambu Studio says 49 min, the estimate here 57 min.

**Two parts that print together with different layers** take longer than with the same ones, also when only one of them is made faster, as every layer has a least time to cool and they share few (`--only pairs`, two shapes of 24 mm):

| Layers of the two | Bambu Studio | Estimate here | Layers in all |
|---|---|---|---|
| Both even | 22 min | 22 min | 100 |
| Both in the middle | 26 min | 26 min | 132 |
| Both fastest | 19 min | 19 min | 81 |
| One fastest, one in the middle | 32 min | 34 min | 212 |
| One in the middle, one even | 29 min | 31 min | 174 |

**A real figure** of 9 parts in 6 colors, 10 cm, by color on 2 plates, with the slicer's support:

| | Bambu Studio | Estimate here |
|---|---|---|
| Even | 2.98 h, 47 g | 2.47 h, 46 g |
| Variable layers | 5.10 h, 49 g | 3.97 h, 45 g |
| Variable layers and filling (Normal) | 5.27 h, 50 g | 3.99 h, 47 g |

No layer of a part is thinner than 0.08 mm, and from the third layer on they are within 0.005 mm of the list; the second one is up to 0.04 mm off. The slicer gives its support heights of its own (`independent_support_layer_height`). With even layers they fall together; with variable ones 364 more layers hold support alone, about 45 minutes, which the estimate does not know.

### Arrange by (W-83 b, 2026-12-28)

`print/ArrangeWays.tsx`, `export/sheetRuns.ts`, `packages/bambu3mf/src/arrange.ts`. Every way keeps the rules of "Plates by colour"; it only says which parts may share a plate, and within that there are as few plates as can be.

| Way | Which parts share a plate |
| --- | --- |
| Fewest plates (usual) | any |
| By colour | one filament |
| Small parts together | those up to 15 mm by themselves; where the printer has a 0.2 mm nozzle, in a file of their own for it, also when all parts are small |
| By height | up to 12 mm, up to 30 mm, taller (`arrangeDefaults`, lead choice) |
| By file | those of one file |
| Fastest | takes the one of these with the least hours; the usual one unless a minute is saved |

- Each way shows plates, changes, waste, time and grams before it is taken; what was placed by hand has a line of its own beside them. One Undo goes back, until something else is changed. What is held stays, whatever way is taken. A way that would give nothing of its own is not offered.
- **A second printer.** Each part gets its share of the time of its plate, by volume, on both printers; `shareParts` divides them. Each printer has a file, and the longer of the two times counts. Held parts stay on the printer they are on (`SheetStay.file`); any other can be sent to the other one in the list. With "Small parts together" the small ones go to the second printer. A part that fits only one of the two goes there; it does not keep the others from being shared (`timesOn`). Parts are moved, dragged and held in any of the files. A place says which file it is in (chosen printer, second printer, finer nozzle), not which printer, so another choice above keeps it; without the second printer its parts are free again.
- **Names** (`runNames`): file, plates and page head say the printer as soon as there is a second one, and the nozzle as soon as one differs from the chosen one, for every file.
- **PETG** is never picked by itself for a colour (`filaments.paint.byHand`), only when it is chosen.
- **The estimate counted wrong before.** Parts of a colour are volumes of one object, and all but the first counted as waste and only up to the height of the first. They now count as parts (`PartInput.own`).
- Not compared with prints. The times are estimates for choosing between ways: 1 to 16 % below the slicer on three real plates.

### Fewest plates and filament changes in one press (W-83, 2026-12-31)

The button above the ways (`print/FewestButton.tsx`, rules in `print/fewest.ts`) does several things at once, and one Undo takes them all back:

- The way "Fewest plates": each filament is one object on a plate. Where no filament has to be cut over two plates, the changes are the number of filaments less the number of plates, so no way with as many plates has fewer.
- The print order goes back to lowest first and tallest last. Parts that are held stay where they are; the others that were put by hand are arranged.
- Shades of **different files** that look alike print in one filament (`splitterDefaults.filaments.alike.pressed`, 6 by CIEDE2000, judged on a screen): the one at home stays, else the one there is more of. Two shades of one file stay apart, because their difference may be all that tells two parts from each other. Silk and plain filaments are never put together.
- Plates, changes, time and grams are shown now and then, and before and now once it was pressed. It is only offered for fewer plates, or as many with fewer changes; else the page says that they are the fewest already.
- Small parts are not taken apart by it, as that needs one more plate. The page offers it, where the printer has a 0.2 mm nozzle.

**Settings of a saved design** (`howFrom` in `print/partHow.ts`): walls, smooth tops and the joined foot go to their rows in the list; solid layers, the filling pattern and another brim are named under "From its design", with one press to print as the others. The filaments of the design are taken over for colors that have none chosen here. Not taken over: its layer heights and its quality, which are of the whole plate, where the seam lies, and support, which comes only where it is asked for here.

**Checked in the slicer:** `tools/bambu/files-check.ts` opens three made-up files in the page, chooses, saves, slices and reads the G-code. Sliced, not printed.

### What else helps (W-83 d, 2026-12-29)

- **Support right at the part** (`print/SupportStage.tsx`, `export/painting.ts`, `export/supportPaint.ts`, `packages/io/src/brushPaint.ts`). It is the one brush for every page: a page begins a `Painting` in the export worker with the part, the way it lies, its hidden faces and earlier marks, gives `SupportStage` its name and costs, and keeps the marks; `withPainted` puts them on the part for the file. "Paint support" opens the part as it lies on the plate, seen from below. Brown hangs over and gets support by itself; red keeps it away, green adds some. "Whole area" takes the face under a click: over neighbouring triangles that bend up to 20 degrees from one to the next and lie within 45 degrees of the first, and only as far as the hidden faces go where these are known (`supportPaintDefaults`, lead choice). Where the hidden faces are known, one click leaves support only there. The time of that part alone is shown at once, against the same part unpainted; the grams are not, as the estimate counts support about twice. While one paints, nothing in the list can turn, resize or remove the part, Ctrl+Z takes back a stroke and not a step of the design, Escape asks before strokes are lost, and leaving the page keeps them. The model is not changed: the paint is the slicer's own support painting, in the saved file only. It stays with the part when plates are arranged again; a part that was turned says "look at it once more".
- **The same brush on a split figure** (`print/SplitPaint.tsx`, `export/partMarks.ts`, `printing/splitMarks.ts`). A part is made anew for every look at the plates, so its marks are kept by its key with the triangles they belong to: the same triangles, turned and moved as one, are the same part, and the page asks to look again; anything else is another part, also one that only had a cut moved or got another size, and the marks are left out with a word about it. In doubt it is another part. What hangs and shows has a color of its own, and green there is said at once. Our own ribs and cradle see the part as it is painted (`bambu3mf/src/paintCut.ts`): nothing of ours stands below red, nor within 1 mm beside it (`redArea.ts`, worked out from the painted triangles themselves), and the rib against tipping touches hidden faces only, or there is none and the page warns. Support that was made in the 3D Splitter before loses its places below red too (`mesh/src/clearBelow.ts`), with what stood only on those, and green they do not reach goes to the slicer. This browser keeps the marks for each split model, in runs of triangles, apart from the other choices of the page so that full storage never takes those along; the oldest go first. `tools/bambu/paint-check.ts` slices small painted shapes and adds up what is printed under each place. While a part is painted the rest of the panel waits.
- **One part another way** (`print/SheetList.tsx`, `print/partHow.ts`): no support, walls, smooth flat tops, and the seam on hidden faces where they are known. With "no support", a place that was painted green still gets it. After saving, the choices are kept in this browser by name and size of the part, and offered the next time as "Last time: ... Use it again". Of two parts with the same name and size the last one counts.
- **Compare two side by side** (`print/CompareWays.tsx`): two ways with their plates, time, filament, waste and changes; the lower figure has a tick.
- **At the printer**: which filament goes in which slot of each printer, and one picture of all plates with names and parts.
- **Seen in sliced files** (Bambu Studio's command line, plain test shapes, 2026-12-29): support comes only where it was painted green and leaves out what was painted red; own walls and smooth tops are on that part alone, also when it is joined with others of its colour; the outer wall starts on the hidden side, tried on all four sides of a block.
- **Left out:** a pause for magnets. Bambu Studio keeps it on a plate with one object and drops it without a word on a plate with two that print one after the other, which is how plates are made here. A brim for one part is in the check that a part holds (W-83 c).
- Not tested in print. Places without support can sag.

### All plates beside each other (W-83 e, 2026-12-29)

"All plates" over the stage of "Print several files" (`print/AllPlates.tsx`) shows every plate from above with its colours, time and grams, and a place for a new plate.

- **A part is dragged from one picture to another**, one print of it at a time; a name dragged from the list, which moves all its copies, can be dropped there too. With the keyboard Tab goes to a part and the arrow keys move it to the plate before or after; the part keeps the keys on its new plate. A click chooses it in the list. The rules are those of W-83 a: the others stay where they are, a part without room there gets another plate and the page says so, a part in several colours gets its place by itself.
- **One scale** for all pictures (`acrossAll`, `allPlatesDefaults`): as much round the middle of the plates as the outermost part needs, at least 40 %. So parts look equally large on every plate, and small ones are still big enough to take hold of.
- **Time and grams** are the estimate of each plate (`SheetRun.each`), told with ≈, until the layers are known; then they are those of Bambu Studio. They are on the small plates over the 3D view as well.

## A purge piece of use (slice 9, 2026-12-24)

Owner: "can we design something useful for the sacrificial prime tower when selecting print by object sequence?" Under "Purge piece" one now chooses what it is: **Plain block**, **Small pot** or **Card stand**, each with a small picture and what it takes more than the block. The block is the first choice until the owner has chosen (`splitterDefaults.purge.firstShape`, one word). A plain block gives the same file as before, byte for byte. **Nothing was printed**, so nothing is proven to be usable.

**What any shape has to do** (from the code and the sliced files):

- 45, 25 or 12 mm³ of each filament after every change (Normal, Medium, Small). With layers of 0.2 mm that is 225, 125 or 60 mm² for each filament of a layer, the same on every layer; with 0.08 mm 2.5 times as much.
- It ends one layer above the last change of its part, not at the top of the part: 1 to 52 mm on the two figures, 116 mm for one body with a plate to itself.
- One area on every layer, behind the part or beside it, so that Bambu Studio prints it first after a change. Between parts the print head needs 61 to 97 mm (A1 74, X2D 61, P1S 69, P2S 73, H2D 97), and only one part of a row may be higher than 25 to 47 mm. So every millimetre of depth counts twice.
- Straight up from the plate, so no support. The first plastic after a change is mixed, and may hold worse: no load, no food, not for small children.

| Idea | Any height | Enough plastic | Judgement |
|---|---|---|---|
| **Pot, six-sided** | from 12 mm | yes, as a wall around the opening | **Built.** Low for nozzles, magnets, pegs; tall for pens and tools; several stand side by side |
| **Card and photo stand**, printed upright, used on its long side | from 15 mm | yes, nested around the slot | **Built.** The least room and the least more plastic with a tall part |
| Cable winder | 20 to 30 mm only | far more than needed when solid | Not built: 33 g at 20 mm, a lump at 120 mm |
| Bolt with nut | from 25 mm | only from 25 mm thickness on | Not built: the nut needs a second piece, a thread needs test prints, and it may carry nothing |
| Tool holder that grows in modules | yes | yes | The pots standing side by side are that |
| Bag clip | no | no | Must bend and hold: mixed layers may break |
| Plant marker | from 80 mm | thin blade: no | Pushed into soil, it is loaded across the layers |
| Stand or name plate for the figure | no | yes | A plinth of 50 mm is of no use, a flat one is lower than the piece |
| Spare pegs | no | several small areas | Several areas are not printed first; and pegs carry a load |
| Colour sample with its name | yes | yes | Would show a wrong colour: the first plastic is mixed |

**How they are made** (`packages/bambu3mf/src/pieceShape.ts`, sizes in `splitterDefaults.purge.shapes`):

- The outline is the same on every layer. Each filament has a strip of its own around the opening or the slot, as large as its place in the block. The strip that goes up furthest is outside, so what is left above the others is still one area.
- The pot is 36, 44, 52 or 60 mm across, the first that leaves an opening of 26 mm, with a floor of 1.2 mm. The stand is 30 × 20 mm, up to twice that; its slot is 1.4 to 2.6 mm wide, 12 mm deep and leans back 15°. A piece more than four times as high as it is wide keeps the thin rim of the block, which one cuts off.
- **It never takes a further plate, or a part its piece** (`layOut` in `order.ts`): there the block stays, as where it would be too low, and one line on the page says how many and why. Before that rule, pots put two parts on two plates of the A1, each alone, with a tower and without a pot.

**Sliced, nothing printed** (Bambu Studio 02.09.02.65, A1, 0.2 mm, PLA; `tools/bambu/purge-check.ts`). Both figures, the plates with purge pieces added up:

| Size, shape | Changes | First into the piece | Into support | Into the part | Grams | Hours |
|---|---|---|---|---|---|---|
| Normal, block | 1397 | 1394 | 3 | 0 | 646 | 43.5 |
| Normal, pot | 1397 | 1393 | 3 | 1 | 664 | 44.2 |
| Normal, stand | 1397 | 1394 | 3 | 0 | 662 | 45.3 |
| Small, block | 1401 | 1393 | 3 | 5 | 526 | 41.2 |
| Small, pot | 1401 | 1393 | 3 | 5 | 602 | 43.8 |
| Small, stand | 1401 | 1394 | 3 | 4 | 589 | 43.3 |

- **Not quite none into the part.** The same few layers of figure 2 miss with the block too: Bambu Studio starts them at the part, at z 34.8 on a spot of about 0.1 mm³. With the pot at four other places that layer went right; giving touching strips the same triangles changed nothing. Open.
- **Plastic before the part** (median): Normal 44 mm³ with block and pot, 45 to 56 with the stand. A shape has a least size, so Small saves less with it: 12 to 34 mm³ with the pot in place of 12.
- Two cones of 45 and 25 mm, 349 changes, all into the piece with every shape and size, A1 and X2D. Normal on the A1: block 92.8 g, 8.9 h; pot 93.6 g, 8.8 h; stand 102.7 g, 9.6 h.
- No support at any piece. Pieces are closed bodies. Of the 12 pieces of the two figures at Normal, 3 become pots or 6 become card stands; the others are too low or have no room, and stay blocks.
- **What a card says it takes more** is our estimate. It first said up to 100 minutes too much, as a long even strip has hardly any moves and strips that only carry melt into one; both are in `printEstimateDefaults.strip` now. On the figures it is at most 13 minutes and 3 g off, on the cones, which were not fitted, 6 to 40 minutes and 1.4 g.
- **Not checked:** a print, how it holds, whether a card stands well; layers other than 0.2 mm; figure 2 on the X2D, whose small plate Bambu Studio refuses with the block as well ("unprintable area of multi-extruder printers").

## How the parts lie (slice 6)

One choice for all parts of a split figure. None is chosen at first, and then the parts lie, and the files are, as before. Cookie parts are not asked: the standard says how they lie.

- **Nothing of ours by itself (2026-12-28).** Our own supports were hard to take off and left rough skin. All three choices now take only ways in which a part stands by itself, with a brim, or with the slicer's support (`Goals.bare`, `props: 'steady'`). Leaning on a support of ours, the brace of a shell and small props come only with "Also with small props of our own", or from the list of one part. For all parts at once it leaves out those of 15 mm or less (`oursFor` in `split/model.ts` is the only place that asks; `props: 'large'`). A design saved with them keeps them, on small parts too, and says so with a button to use the slicer's (`StillOurs.tsx`). What follows about braces and leaning holds for that choice.
- **What shows** comes from the cuts, never from colour: a face with `source` -1 was made by a cut and is hidden, and so is what the figure stands on. Skin that faces steeply down is seen only from below and counts a third.
- **Best looking:** fewest marks and wide layer lines (skin flatter than 25°) on what shows, then least support. A dome takes the better of its brace and 45°, when that gains 3 cm² or more. Any other part leans when a support of our own holds it and it is clearly better: 1.5 cm² (a thumbnail) and two fifths less of what spoils the look, with 5 mm² for each gram of support and half a square millimetre for each millimetre of height against it, and no more marks where people look. Less than that is hard to see beside the rest, and a support has to be broken off for it.
- **The support for leaning** (`holdLeaning` in `packages/mesh/src/shellWay.ts`) is the one of the tilted shell, made finer for small parts: thin walls on feet with one empty layer below the part, and small necks into hidden faces. Every tip that would start in the air gets something under it. Hidden faces that are too steep for that get the brace of the shell beside them. Hidden faces are tried first; then also the underside that the figure stands on, and the page says so.
- **Parts that belong together** are found by their shape, as mirror images side by side, and lie mirrored; if the support of one cannot be made, both lie as for Simple.
- **Nothing that is likely to fall over is chosen:** each way is judged layer by layer with its support, and else the part lies as for Simple.
- **First about, then exactly:** all three choices are worked out with a rough support, a few parts at once and the largest first; the exact support is made for the chosen one only.
- **Simple:** flat and firm on the plate, with little support. The usual way where that is firm already.
- **Strong:** layers along the pull at the narrowest places, found by cutting the part in slices in many directions. A part that sits in a seat has none. The page never gives a load.
- **For Simple and Strong** a dome gets its brace only when it would fall over without.
- **By hand:** one part can be laid otherwise, under "For one part only"; the choice for all then leaves it alone until it is given back. What is chosen for a part in 3D Splitter counts as by hand too.

**Computed:** the space below overhangs, marks, wide lines, height, narrow sections and the angle of the layers there. **Rules of thumb:** grams of support (fitted to five slices with tree support), what a mark counts against a wide line, when a place counts as narrow. Nothing has been printed.

**Open:** a large body whose hidden faces are few or look sideways stays as for Simple, because nothing we build holds it leaning. Hours are not given, only the height. How well the support breaks off is not known.

### Position for me (2026-12-29)

One button lays every part (`PositionForMe.tsx`, `layAll.ts`; the judging in `export/position.ts`, numbers with their reasons in `positionDefaults`). A way is judged in this order:

1. **It prints.** `stands` by itself or with a `foot`; `held`: a piece begins in the air and grows alone for more than 1 mm (`airStarts`), or a joined, nearly flat ceiling is larger than 60 mm², or smaller but held on one side only and sticks out nearly level by more than 6 mm, such as a shelf or the peg of a lying column (`ceilings`; held along its edge too where the slope below is made of little steps); `falls`: a tip, a thin neck, top-heavy (`safetyOf`), or too tall for its foot (`tooTall`). On a tip no foot is enough for a slim part, and for a low one it is worse than any proper foot.
   **A wide foot** (`wideFootHolds`, `footOut`, 2027-01-01): a part that `falls` only because it is too tall for the usual foot of 5 mm is offered one of up to 7 mm, thicker by as much. It changes no judgment, as nobody has printed one; the page stays yellow with it.
   **Small spots** do not count against a broad side (`spotsOf`, 2027-01-01): where the part stands by itself and every piece that begins in the air joins the rest within 1.5 mm, all of them together being at most 60 mm² and 15 % of what lies on the plate, it `stands`. They cost 10 mm³ for each mm², so a side without them wins if it is about as good, and the page says them in words, in yellow, and still offers our own support. A careful guess, not proven by a print.
2. **Cost:** mostly seen skin, by how far it leans out and whether it hangs over nothing; then what hangs where nobody looks, height, and something for a joined foot.

A part is turned only when it prints better or costs clearly less. Where no side does without support of ours, the cheapest low one is taken, and it stays as it lies when that costs more than 1.5 times as much, nearly all of it seen skin. Where only such a rough side prints by itself it is taken, as printing comes first, and the line offers to lay it back (`Position.cleaner`, `layBack`). Large parts are looked for on a coarser copy (`coarser.ts`), and the best ways are looked at again on the part itself. `lay.posed` names the parts that the app laid, so that a second press may lay them anew and what a person laid stays.

**Known:** three parts of one plate that failed and those that came out. Every part that came out without help was at most 4.5 times as high as its foot is wide, the three that failed 6.7 to 36 times. **Guesses:** all other limits. **Open:** a print of parts laid by it; mirrored parts are not laid alike; lists of several files have no such button yet.

**A tilt for a whole figure** (`export/tilted.ts`, `tiltFoot.ts`, `tiltDefaults`, setting `tilt_foot`). Offered, never done by itself, and only for an uncut model printed alone that stands upright on a flat face. Its front is taken to look to -Y.

- **Which tilt:** every 5° up to 30°, back and forward. What hangs is counted by the layers in use, thinner ones above `fine_from` included, and what hangs at the face counts three times. At least 8 mm² and 35 % less must hang, at the face or in all, and all that hangs may grow by no more than half of what the face gains. It is the best tilt that stands, not the largest.
- **How it stands:** on the edge of the dress, a few mm², so the support of Bambu Studio is not relied on. A body of our own goes under the face it stood on, in the filament of the figure and with the usual gap, with a sheet round it that reaches out up to 15 mm. Height against the narrow width of that foot through the middle of the weight, at the worst moment, must be at most 2.4 (the bar is 2.5, `holdOf`), with nothing but the figure weighing. The face above it is kept off from the slicer's support, so a contact filament never comes between the two.
- **Known:** nothing, no such print was made. **Open:** how the foot comes off, whether the edge of the dress stays clean, figures that do not look to -Y, cut figures.

### One check before saving (2026-12-29)

Eight questions by the button that saves (`OneCheck.tsx`, rules in `checkRules.ts`, numbers in `checkDefaults` and `safeDefaults`). It measures nothing itself:

| Question | From | Red | Yellow |
|---|---|---|---|
| Stands by itself | `safe.ts` | a tip on less than `failedMm2` of first layer, without a joined foot | another tip, a thin neck, too tall for its foot |
| Holds on the plate | `hold.ts` | | may come off, or moved in an earlier print |
| Starts in the air | `danger.ts` (`leg`), layers | | a piece begins in the air without support; a slim one on support alone |
| Thin places | `tinyPaint`, layers | | stripes too thin for their color, an empty layer |
| First layer | `hold.ts`, layers | | 12 mm² or less without a brim |
| Brim | layers | | the slicer left a gap |
| Room for the print head | the plan of the plate | parts in each other's way | |
| Time to cool | layers only | | a small layer printed too hot |

**Red only where a print has failed that way**, else yellow with one button that helps. A side on which nothing hangs is offered before any support. Where no side is better, a split model is offered our own support, where that reaches, and a cut. **The slicer's support is never offered here** (figures failed on it). Where a person chose it, the check says "Only Bambu Studio's support holds it" in yellow, never good; whether it reaches there is seen in the layers. For parts of several files there is neither our support nor a cut, so the line has no button then.

**Known:** on 30 parts of one day's prints, red are exactly the three that failed (0.18, 0.36 and 1.44 mm² of first layer; the smallest that held had 1.80). **Guesses:** all else. **Open:** the print of the test piece below; the Cookie Cutter's page still has its own lines.

**The test of the limits** (`rulePiece.ts` in packages/mesh, `ruleTest.ts`, `RuleTestDialog.tsx`, link below the eight answers): ten samples of up to 27 mm, each with a raised number and a short label in front of it, on one plate, without brim or support, about 58 min and 18 g by the estimate here. The tips, 1 to 4, may fall over, which is an answer. So they print after all others, 76 mm in front of them, each in a cell with a wall of 9 mm: nothing is printed near a loose one but its rack (`ruleParts.ts`, `FigurePart.object`). Each stands just on one side of a limit:

| Sample | What it is | The limit it tests |
|---|---|---|
| 1, 2, 3 | a cone on 0.8, 1.5 and 3 mm² of first layer | red under 1.6 mm² |
| 4 | the one of 0.8 mm² with a joined foot | whether that button helps |
| 5, 6 | a leg that hangs from an arm, 0.6 and 3 mm long | a leg is named from 1 mm on |
| 7, 8 | a neck of 4 mm under a head, as usual and with care | more walls |
| 9, 10 | a post of 4 mm, 29 mm high, as usual and with care | slower where it is slim |

The person says of each how it came out, in words (`rule-sample` in the record, for this printer and filament). What that changes (`packages/learning/src/rules.ts`): a tip that fell raises the red limit to just over its size. It is never lowered, as a small sample is kinder than a tall part. "With care" is called better beside its row when it was so next to the same shape without. Nothing is switched on by itself. **Not tested by it:** the brim that the slicer leaves off, room for the print head, time to cool, layer heights.

## Even prints for figures (W-70c, 2026-12-24)

Read from the G-code of Bambu Studio 02.09.02.65 with `tools/bambu/even-check.ts`: two real split figures, A1, 0.4 mm, Balanced. **Nothing was printed.**

**Even gloss** (`even_gloss`, off at first): `outer_wall_speed` 60 mm/s, as in all "High Quality" profiles, or the profile's where that is slower. For all parts or one. "Steps": layers whose outside wall is over 20 mm/s faster or slower than the one before.

| Figure | Minutes | Outside wall at one speed | Steps |
|---|---|---|---|
| 1, one colour each | 363 to 396 (+9 %) | 70 to 83 % | 21 to 3 |
| 1, all together | 1982 to 2029 (+2 %) | 85 to 89 % | 10 to 2 |
| 1, one after another | 2172 to 2229 (+3 %) | 85 to 91 % | 24 to 4 |
| 2, one colour each | 496 to 558 (+13 %) | 79 to 86 % | 23 to 3 |
| 2, all together | 2829 to 2902 (+3 %) | 83 to 88 % | 18 to 3 |
| 2, one after another | 3334 to 3420 (+3 %) | 73 to 90 % | 49 to 5 |

The weight stays. What is still slower are slopes that lean out, and layers too short to cool. The extra time beside the switch is our estimate times 1.35 in one colour each and 1.6 painted: 20 % too low to 27 % too high on these. Tried and left out: `no_slow_down_for_cooling_on_outwalls` (1 % more at one speed, but more layers without time to cool), and `z_direction_outwall_speed_continuous` (77 % in place of 85 % at one speed).

**Around walls** (`reduce_crossing_wall`, on from the start for figures, a switch turns it off; designs and cookie parts as before). "Avoidable": moves over an outside wall that start and end in the same island.

| Figure | Avoidable moves over walls | All moves over walls | Minutes |
|---|---|---|---|
| 1, one colour each | 4028 to 2240 | 5869 to 4083 | 363 to 365 |
| 1, all together | 4930 to 2807 | 12075 to 9882 | 1982 to 1987 |
| 1, one after another | 5684 to 3159 | 13742 to 11127 | 2166 to 2172 |
| 2, one colour each | 6564 to 3255 | 10120 to 6806 | 496 to 501 |
| 2, all together | 7713 to 4107 | 16904 to 13244 | 2829 to 2838 |
| 2, one after another | 9253 to 4740 | 19662 to 15082 | 3326 to 3334 |

**A filling that does not cross itself** is not the start: gyroid took 16 and 23 % more time in one colour each for 4 and 5 % fewer moves over walls, cross hatch 12 %. Both are in the list of patterns.

**"Print two" and a slower end were not built: they do not cure a soft tip.** The profile wants 6 s for a layer. Neither figure has a tip that the page warns of, in any order, so a needle of 30 mm with a low cone beside it was sliced, and the plates of the figures where over 5 % of the layers are too short.

| Tried | Needle: shortest layer | Too short | More | Small parts of figure 1 (two plates) | Small parts of figure 2 |
|---|---|---|---|---|---|
| As it is | 1.7 s | 87 of 145 | | 1.5 s, 29 of 138 | 5.4 s, 7 of 106 |
| Two of it | 1.6 s | 68 | 5 min, 1.9 g | 1.7 s, 16 of 138 | 7.4 s, 0 of 106 |
| Three | 1.7 s | 46 | 9 min, 3.8 g | 2.1 s, 14 of 138 | 9.6 s, 0 of 106 |
| Down to 5 mm/s in place of 20 | 2.1 s | 51 | 2 min | 2.0 s, 26 of 138 | 5.5 s, 7 of 106 |
| A square post beside it, 8 mm wide, as tall | 5.8 s | 0 | 6 min, 1.3 g | not comparable: one post for two plates | 6.3 s, 0 of 106 |

A tip has so little line in a layer that a second one, or a slower nozzle, adds only tenths of a second. Two help where the layers are nearly long enough already, and there is no warning there. **A thin post as tall as the tip does what was wanted**, for less plastic than a second part; it is built, see below.

## A thin post beside a soft tip (W-70e, 2026-12-24)

For split figures, "Tip may stay soft" has one button, "Add a thin post", with its minutes and grams beside it. The post is a hollow square as tall as its part, 4 mm clear of it, with the foot of the purge piece. **Nothing was printed**; read from G-code with `tools/bambu/even-check.ts --tips [--colours] --post`, plain shapes, A1, 0.4 mm, PLA Basic (6 s a layer):

| Plate | Shortest layer | Layers too short | Minutes | Grams |
|---|---|---|---|---|
| Needle of 30 mm and a low cone, one colour | 1.7 to 5.5 s | 87 to 10 of 145 | 21 to 27 | 2.7 to 4.3 |
| Needle, cone and drum, painted, all together | 1.6 to 5.5 s | 52 to 10 of 145 | 152 to 158 | 38.4 to 40.0 |
| The same, one after another, post beside the needle | needle no longer named, the cone still is (0.1 s) | 91 to 34 of 285 | 61 to 68 | 19.2 to 20.8 |

- **Size** (`packages/bambu3mf/src/post.ts`, `splitterDefaults.post`): as much wall in a layer as the slowest speed of the filament's profile draws in the time the profile wants, less 1.2 s for the tip itself; 2 to 4 walls, no filling, no roof; at least an eighth of its height wide, at most 25 mm. For the needle 8 mm with 4 walls. Wider did not make the shortest layer longer.
- **Filament**: the tip's from the top down, below it one that the part prints in that layer anyway, so there is no change of filament more.
- **Place**: it is a volume of its part's object, so it is printed with it in every order, and part, post and purge piece are laid out as one. Where the two take the least room; of equal places the nearest to the tip.
- **It follows**: only "this part has a post" is kept (`thin_post`, a value of the Print page for one part, in this browser). Size and place are worked out each time from the part as it lies. It is never in the design file. "Remove" stands where it was added, and under "Order and support".
- **No button, one line instead**, where the part is too tall for a post of 25 mm, the filament is not slowed down to cool, or the plate has no room. A post that loses its place later is left out, and its row says so.
- One after another each tip needs a post of its own; all together one beside the tallest does for the plate.
- The minutes and grams beside the button are our estimate times 0.55 and 0.7 (`printEstimateDefaults.post`), fitted on these three plates only. On the small parts of figure 2, where many layers are nearly long enough, it says about 5 min and the slicer 2 (shortest layer 5.4 to 6.1 s, 7 to 0 too short).
- Not there: designs of the 3D Editor (the row has no button), cookie parts, handles and locks.

## Look at these (slice 4, 2026-12-23)

One list under the figures of a plate, one line for each fault, the worst first; six in sight, the rest behind "Show 3 more". What it means and that it is an estimate is behind "?". `printing/lookFor.ts` finds, in the worker that reads the plate; `print/looks.ts` has the words; `print/lookFixes.ts` the buttons. Every size and its reason: `lookDefaults`.

| Line | When | Button, when the app can |
|---|---|---|
| Starts in the air | A stretch of line with nothing below it within 1.2 line widths, that no bridge between two held ends and no line beside it holds (up to five lines out). At least 18 line widths of it in one place | Add support, where it is off |
| Long bridge may sag | Held at both ends, over 25 mm | Add support, where it is off |
| May be knocked over, may wobble | The check of the 3D Splitter (`mesh/src/stand.ts`), with the brim that is in the file. Not where support begins to carry the part below 3 mm, or below the place where it would tip | Add a brim (a design), where that is enough by the same check; what the 3D Splitter worked out (a figure) |
| Hardly touches the plate | Under 25 mm² and a tenth of the widest layer, over 6 mm high | Add a brim (a design) |
| Tip may stay soft | Layers that take under 0.4 of the time the filament's profile wants, over 3 mm of height | Add a thin post (a figure) |
| Support marks what shows | Support ends under skin that shows, at least 30 mm² on a part. Split figures only: `source` -1 is a hidden cut face, all else shows | Another way to lie. Our own support only for parts over 15 mm, with the word that it was hard to take off |
| 310 of 428 g is thrown away | More than half, or 50 g and a third | Fewer filaments (as before); one on each plate, where that saves 10 g |
| Brim does not touch | A foot of up to 12 mm² with a brim beside it that has a gap (2026-12-29, `printing/lookDrawn.ts`, sizes `lookDrawnDefaults`; also the next three) | none: leave the brim to the app |
| Our support ends too low, or is stuck to its part | Three layers or more lower than drawn, below what it carries; no empty layer where one was drawn. Told, does not hold up a file | none yet |
| Joined in the first layer | Parts that a brim or their own lines make one piece. Not the support of the slicer. Told, does not hold up a file | none yet |
| Support sticks to the first layer | A part and our support, drawn apart. Not told: a joined foot, which is meant, and a brim that holds a part on 12 mm² or less. Told, does not hold up a file | none yet |
| Too thin to print somewhere, and what else Bambu Studio warns of | In its own words only when the layers do not show the same | none: it does not say where |

- **Show me** goes to the layer, brings the view to the place and puts a ring round it; pressed again, to the next place. A hand on the view or the slider takes over.
- **Save looks first** (`checkedSave.tsx`, 2026-12-27): all plates of all files are sliced and looked at, and the same bytes are saved. Grade 2 and 3 hold the file until "Save anyway"; grade 1 does not. A speck on support holds up small parts only: nearly every large part that is held begins with some. Not on the phone and not in the older window "Colours and filaments": both save without a check, say in one line "Not checked for parts that begin in the air." and lead to the Print page (`NOT_LOOKED` in `ui/ToPrint.tsx`). On the phone the line goes once the layers are shown.
- **Once each:** "floating" of Bambu Studio is not said when the layers show what starts in the air, (a speck on support is another thing: then both are said), nor on a plate where a part lies on support of our own, which Bambu Studio takes for a part that ends too low. Something else that floats there and that we miss is then not said either. The status bar does not say "No problems found" on this page: that check knows the shapes only.
- **Changed since:** the buttons go away until it is sliced again.

**Measured** on G-code that Bambu Studio 02.09.02.65 really wrote (`tools/bambu/look-check.ts`, `layers-page-check.ts --look`). The shapes were also used to choose the sizes, so they show that the checks do what is meant, not how often they are right on something new. What a print would really do is not known: "true" means that the lines are as the text says.

| What was sliced | True | False | Missed |
|---|---|---|---|
| Cookie sets: goat, bunny, a name ("Mia") | nothing to find, nothing said | 0 | 0 |
| A ball on a stick, with and without support | may be knocked over (2) | 0 | 0 |
| A table with one thin leg, no support | the top starts in the air, may wobble (2) | 0 | 0 |
| The same with support; a table with four legs; a bridge of 12 mm; a cone at 40°; a round hole; a dome; a cube; a small wedge | nothing said | 0 | 0 |
| A bridge of 45 mm, a drop in an arch, a shelf of 12 mm, no support | sags (1), in the air (2) | 0 | 0 |
| The same three with support | nothing said | 0 | 0 |
| A needle | its tip stays soft (2) | 0 | 0 |
| A ball on the plate, no support | may wobble (1) | 0 | 0 |
| Two real split figures, all together, 6 plates | much thrown away (2), support where it shows (2 parts, looked at in the picture) | 0 | not known |
| 30 plates of real figures, support on | nothing said | 0 | 7 where Bambu Studio says "unsupported overhangs" without a place: its word is shown |
| 26 of the same without support, 23 with "floating regions" by Bambu Studio | 15 in the air, with the place | not looked at one by one | 8, where its word is shown without a place |

Found on the way and put right: our own support, which is a part to the slicer, ends one layer below what it carries, and that looked like air; Bambu Studio's "floating regions" were the same place; and a part on a point that support carries from 1 mm up was called shaky.

**Time:** on top of reading 0.1 to 0.4 s for a cookie set (up to 144,000 lines) and 1.8 to 2.8 s for the largest plate of a figure (1,000,000 to 1,430,000 lines; up to 4.2 s while other work ran), all in the worker.

**Not covered:** support that stands on the skin of a part (only what lies on support is looked at); how hard the slicer's support holds; parts of a design whose skin is not known; a part that the page calls otherwise than the file: it goes by the name in the file (its label, `labels.ts`), without a button; curling, warping and stringing.

## Supports that leave no marks (2026-12-24)

Owner's wish of 2026-12-24, after a video. **Nothing here is called mark-free: no print of ours has shown it.** The aim is fewer marks and a clean mating face.

**What our supports do today.** Two kinds of contact, both on hidden cut faces where there are enough of them (else on the underside, and the page says so): thin walls that end one empty layer below the part (0.2 mm; 0.4 mm for PETG), and small necks that are one with the part, 0.8 mm at the face (0.7 for PETG), 0.4 mm into it, some 8 mm from each other, with 0.5 mm of air beside them. The necks break off and leave stumps. That is out of sight, but a stump on a cut face can keep two parts from closing.

| Idea | One nozzle, one material on an A1? | Costs | How sure, and from where |
|---|---|---|---|
| **The support is an object by itself that only touches.** The necks end at the face. The slicer then closes the outline of each, instead of drawing one line through both, so no thread of plastic runs from part to support | Yes, 0.4 mm. With 0.2 mm not looked at | No grams, no change of filament. It may let go too early | Shown in print in the video [1]: two parts side by side, PLA with carbon fibre on an H2S; with necks a row of marks, without them hardly to be seen and not to be felt. In an earlier test the support stayed on the plate, so it hardly held. We measured in the G-code that the lines do what is said (below) |
| **A shorter way across to the part:** 0.25 mm instead of 0.5 mm, so that the short piece in the air does not sag | Yes | Nothing | The same video, by feel; no comparison there. Ours is 0.5 mm and stays until a print shows sagging |
| **One empty layer below a flat underside** | Yes: we do it. Bambu Studio has 0.2 mm at 0.2 mm layers and 0.1 mm with the 0.2 mm nozzle | A rougher underside than a closed one | The settings that come with Bambu Studio; they round to whole layers in Orca [2] |
| **A layer between in another material, without any gap:** PETG under PLA or the other way round, or a support filament | Needs a second filament and an AMS | Few changes under a flat face: about 8 min and 2 to 3 g on one nozzle; under a round one a third more time up to three times as much [3] | Well known, and Orca means a gap of 0 for such materials [2]. PETG has to be dry, and the two can lock into each other at upright faces; the author of [3] got nothing better from blocks they drew themselves |
| **Smoothing the top of the support** (a setting of the slicer) | Yes, for the slicer's own support | Time | Only that the setting is there; no comparison found |

[1] Clough42, "Without a Trace", youtube.com/watch?v=1Zocl7n98xY: chapters, description and the whole transcript read, the picture not seen; the method is also described at hackaday.com/2026/01/22/touchless-support-leaves-no-mark. [2] OrcaSlicer wiki, support_settings_advanced. [3] core-electronics.com.au, "How to get cleaner 3D print supports with PLA and PETG". Bambu's own wiki could not be read by us.

**Built (2026-12-24), off unless chosen:** "Our support holds by": Small necks, or Touching only. The support is the same shape as before, ending exactly at the face; it goes into the project as an object of its own beside the part (`OrderPart.beside` in `packages/bambu3mf`, `apps/web/src/print/HoldTouch.tsx`). The foot within 3 mm of the spot where the part stands on the plate stays one with it (`packages/mesh/src/looseHold.ts`): that spot is often thinner than a line, and as two objects their lines ran across each other there, for which Bambu Studio refused 2 of 6 real parts. With the foot all six are sliced, with the same grams and minutes as with necks (within 0.4 g and 2 minutes). Where the two cannot be told apart cleanly, a part keeps its necks. With parts printed one after another it was not possible at first, as two objects cannot touch there; see 2026-12-26 below. Whether a part stands is worked out with necks that hold; for Touching only that is not known, and the page says so. The choice is not kept with the split.

**Test piece** (`tools/bambu/contact-test.ts`, `packages/mesh/src/contactPiece.ts`; about 23 g and 71 minutes on an A1): plain blocks with a letter, four with a slope of 45° and three with a flat underside.

| | Contact | In the G-code of Bambu Studio 02.09.02.65, 0.2 mm, PLA |
|---|---|---|
| A slope | necks, as today | a line runs through from part to support in all 32 layers of its 8 necks |
| B slope | touching only | in none; the edges of the lines meet, 0.00 mm apart |
| G slope (new) | touching only, 0.25 mm across | in none; the edges of the lines meet |
| C slope | touching, pressed 0.1 mm into the part | in none; the lines overlap by 0.10 mm |
| D flat | necks and an empty layer, as today | 0.20 mm empty above the walls, none above the necks |
| E flat | the same, but the necks are not one with the part | the same heights as D |
| F flat | an empty layer only | 0.20 mm empty everywhere |

*What to look for:* does each support stay on until the end; how it comes off (by itself, by hand, with a tool); then marks on the slope and the underside, by eye and with a fingernail, A against B and C, D against E and F. B holds and is cleaner than A: it can become the usual way for braces. B lets go and C does not: C. Both let go: necks stay. The video prints the part before the support in each layer; here Bambu Studio printed the support first, and which comes first cannot be chosen, so that is part of the test. The blocks stand by themselves, so whether a contact keeps a leaning part from falling is not tested by them.

**2026-12-28, owner's word: no joined neck anywhere by itself,** on hidden faces too. "Touching only" is what is there until necks are chosen. This takes the place of what the next lines say about hidden faces.

**2026-12-26, owner's word: where a support has to touch a face that shows, it only touches, by itself.** "Only touch faces that show" is on; the choice for hidden faces stays small necks.
- **In both print orders.** For parts printed one after another the support is a volume of the same object with another number of walls (3 in place of 2). Bambu Studio then draws the outline of each by itself. Looked at in the G-code (`contact-test.ts --check`, and `--turn` for one after another), at 8 necks on a slope: a line runs through from part to support in 32 of 32 layers with necks as before, in **0 of 32** where it only touches, in both orders. Likewise 0 on the round underside of a ball and on a real leaning part, in both orders. In one object the part was also printed before its support in each of these layers, as in the video.
- **A shorter way across, 0.25 mm:** for the posts of `cradle.ts`, and block G of the test piece. The braces and props of the 3D Splitter keep 0.5 mm.
- **The test piece** now has seven blocks: G is B with the shorter way. 23 g and 71 minutes. It is saved from the Print tab ("Save a test piece").

### Thin ribs that let go (`packages/bambu3mf/src/fan.ts`, 2026-12-28, not printed)

Why ours stuck: necks of 1 mm, rooted 0.25 mm deep, up to 16 for a part, each as strong as the part itself. What holds on is area, so nothing here touches with an area.
- **Weak on purpose (owner, 2026-12-28: "harder than the parts themselves").** Every wall is ONE line of 0.42 mm, with one wall loop, `detect_thin_wall` (without it the slicer goes along each wall twice; with it, it leaves out what is shorter than about 1 mm in a layer, so nothing is drawn shorter), no filling and no closed layers but the one of the foot (`WEAK`): never as much as the part. What keeps it up is that two walls cross, not thickness.
- **A body of its own.** Its settings differ from the part's, so the slicer closes the outline of each and no line runs from part to support. Points and nubs end AT the face: nothing is fused.
- **Ribs** one line wide, 3 mm apart, all below the lowest face seen from the plate: they cannot close round anything. They end one empty layer below the part; the number of layers follows the layer height, and is one more for PETG (`fanGap`).
- **One stem** with ribs that rise from it at 45 degrees, walls with windows, one stem for places near each other where that is lighter. A wall across the lowest one goes up three quarters of it. Only the foot gets wider with the height, by a line or two on each side, and all of it stays below the part.
- **How high:** ribs up to 45 mm, the rib against tipping up to 60 mm (`tallMm`). No source and no print: starting values. Higher up the slicer supports the part.
- **Points** 1.1 mm long only for a part that holds badly by itself: at most three on a stem, 8 mm or more apart, in one row along the pull.
- **A tab** beside the part only where the stem is more than 12 mm from where a hand gets to it.
- **Against tipping it is another support (`leanRib.ts`):** a part whose weight lies 1.2 mm or more beside the middle of its foot gets ONE thin rib on the side it leans to. It follows the slope, has a short wall across, and up to three nubs, 20 mm apart, end at the face. It carries nothing that hangs. A part that leans and hangs gets both. It can only push back: whether a small light part stays put with nothing fused is what sample 7 has to show, so the warning that a part may fall stays.
- **Only where lighter** than the slicer's support, as estimated from sliced shapes (`fanDefaults.cost`). Tried and left out: solid ribs (as heavy as the tree support), a stem for every few ribs (feet and tabs weigh more than the ribs).
- **Bambu Studio does the rest** (`Fan.held`, `Fan.leftMm2`): it is blocked only on hidden triangles that lie over the ribs, and on the ribs. A hidden face over the part itself is not seen from the plate, so the ribs never count it as held.
- **The answer of the test** (`letGoTest.ts`, `packages/learning/src/letGo.ts`): the ribs are called better when they were rated at least 4, easier and not rougher than the slicer's support on the same shape. Nothing is chosen by itself. How easily the support is crushed (1 to 5) is asked too, and whether the sample moved: a sample that moved means the ribs are not better.

**The solid support of `cradle.ts`** was a full body with the walls and filling of the part and necks rooted 0.25 mm in it. Now: hollow, one line round, 10 percent of lines inside, two thin layers on top (`WEAK_BODY`); at most 6 necks of 0.8 mm, 5 mm apart, that end at the face. A part is no longer lifted 2 mm off the plate, as nothing is joined to it (`cradleFor`, `lift`). **Braces, props and tilted parts** only touch by themselves; "Small necks, joined" has to be chosen, and is kept with the model (`LayChoice.necks`). Their walls keep two lines: with one line the check of the tilted way finds no support that holds.

Ideas read, no code taken: the touching support of Clough42 [1]; a wedge-shaped groove that decides where a support breaks (US patent 11648612, only read: our points have no such groove); Sovol's guide, a gap of one layer for PLA (sovol3d.com, "3D Printing Support Settings Explained").

**Not built:** another material between (two filaments for our supports, and the slicer's own setting does it for its supports).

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
- **Limits:** at most 12 million lines, 20,000 layers. Not measured: a computer without its own graphics card, a phone.
- **Numbers:** the number of layers was the slicer's on all plates. Our grams are 0 to 2 % below its own, so the page shows its total and uses ours to divide it.
- **Slicing is what takes time**: a figure on many plates needs about two minutes, and the 15 s hold for a cookie set only. So the page shows how far it is, and can be used meanwhile.
- **Flushing is the surprise:** on the largest real plate 230 of 549 g go out of the nozzle at colour changes and into the bin.
- **Through the host, in Chrome** (`tools/bambu/slicer-host-check.ts`): from sending to lines in the page 15.5 to 17.8 s for the cookie set, 19.7 s for the figures one after another, 15.9 s together, on a busy computer. The page was never held up for more than 0.12 s.
- **On the Print page, with Bambu Studio 02.09.02.65, a server of its own and Chrome** (`tools/bambu/layers-page-check.ts`, 2026-12-23, other work kept the processor 77 to 96 % busy), from the button to the layers: the goat set with a 0.4 mm nozzle 12.8 and 14.7 s, Fast 11.8 s; with 0.2 mm, which has four times the lines, 28.7 to 29.9 s and Fast 24.6 s, so **the 15 s do not hold for 0.2 mm**. Two real split figures all together 61 and 67 s, one of them one after another 80 and 82 s. Nearly all of it is the slicer.
- **Dragging the slider** with 1,170,000 lines on the plate, the most there was: 16.7 ms between two pictures, slowest tenth 16.9 ms, slowest 24.5 ms. From 2,500,000 lines on, only outside lines and the layer itself are drawn while it moves; that is tested with small plates, not measured with a real one.
- **Thrown away** is ours, divided by kind and scaled to the slicer's total. Support that Charm Studio makes itself is a part to the slicer, so it is counted and coloured as one; the page says so. A purge piece is known by where our file puts it.
- **What fewer filaments save** (`apps/web/src/print/fewer.ts`, 2026-12-23). Where a plate throws away more than it prints, the page names the two to four alike filaments that would save most as one, with one button and one Undo; nothing is done by itself. It goes through the filaments of every layer again with fewer of them, and adds up what the changes that fall away flushed (measured for each pair), took and put on the tower or the purge piece. Checked by slicing again: see the table. Alike means at most 25 apart (CIEDE2000), and grey only with grey: judged on a screen.

| Figure | Said before | Changes | Thrown away | Hours | So it saved |
|---|---|---|---|---|---|
| 1, all together | Gold in Bronze: about 85 g, 6 h | 1471 to 1205 | 402 to 317 g | 47.2 to 39.5 | 89 g, 7.6 h |
| 1, one after another | Gold in Bronze: about 80 g, 5 h | 1733 to 1491 | 554 to 477 g | 55.4 to 48.8 | 79 g, 6.7 h |
| 2, all together | Terracotta and Scarlet Red in Orange: about 120 g, 12 h | 986 to 461 | 310 to 187 g | 33.0 to 19.2 | 132 g, 13.8 h |

The grams were right within a tenth; the hours are said 13 to 25 % too low, since waiting and wiping at a change are not counted.

- Only version 02.09.02.65 was read. A kind of line that a newer version adds is kept and named as unknown, not dropped.
