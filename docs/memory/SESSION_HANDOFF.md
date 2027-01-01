# Session handoff

**Sessions 2026-12-25 to 2026-12-28 (Claude, lead), new computer, one 3D workspace, cuts by hand**

- Merged on 2026-12-28, tests green on the exact commit: 337 and 338 (Click a part and Draw around it take off any shape, only the part being cut shows, steady zoom), 324 (cutting a plan is ONE operation: `cutPlan` in `model.ts`, never a break in the middle), 339, 335 (clean colours after a cut), 341, 330, 321 at `54d8a502` (Editor and Splitter share one 3D workspace and one object). [V]
- Owner, vision for the splitter: better than any product out there; accurate and precise first, then easy, speed last. [O]
- Owner, about pegs: only square or half round, or a piece of 1.75 mm filament in a 2.0 mm hole (that hole fits in print); loose printed pegs came out too loose, their own shrinkage has to be counted in; none built in on arms or small parts. [O]
- Owner, about the plan: several parts can be grouped and ungrouped before the cut, and one part split further. Built in 336. [O][V]
- A whole head of hair by hand (`claude/hair-in-one`): see its change note. Judged by pictures from every side and against figures cut by hand, not by numbers alone. [V]
- Browser tests of the splitter (PR 423, not merged): 46% less machine time on GitHub, same number of checks. A test in both looks does its work once and calls `looks()`; `ballsObj(out, { size })` gives a smaller figure when size is not what is tested. A Vite test server that ran through many file changes gives false failures (two copies of a module): start it afresh. [V]
- Every print file with several filaments must carry its own purge amounts (`flush_volumes_matrix`, `flush_multiplier`), else Bambu Studio warns and may purge nothing (342). [V]
- Merged later that day: 343 (a plan is one step back), 344 (delete a part), 342 (purge amounts), 340 (paint with filaments). Waiting: 345 (3D Editor without cookie tools, new dark colours); 346 (a red stays a red); 326 (hidden gap); 336 with 331, 333, 334 in it; 329, then nozzle and learning branches; 323, then 332 (flat backs, loose pegs). Then W-82, one workspace. Cleanup numbers clash between them and are joined at the merge. [V]
- Printed parts of the owner's own figures were cut by hand, not by the app: they prove filament, holes and gaps, not the app's cuts. [V]

**Cut into a grid (2026-12-31, branch `claude/grid-cut-7957e5`)**

- For a figure larger than the plate: `gridCut.ts` in packages/mesh, step `grid` in `recipe.ts`, `GridPanel.tsx` under Cut straight. Rails between pieces of one layer, upright; loose pegs between layers; no peg out of a side whose piece slides onto a rail. [V]
- Where the cuts lie is saved as shares of the part's box (`GridCuts`), so that a step stays right when the model is made larger; each layer has upright cuts of its own. The sizes of the rails are saved in mm. [V]
- `gridPlaces.ts` chooses the places: each mm of a cut on the skin has a price (`splitterDefaults.gridCut.places`: eye and mouth, face, skin, front, back, along a line), and the level cuts are chosen together with what each layer between them costs. The eyes are two alike dark patches, level, looking the same way; the skin is the color round each eye with its small patches, NOT the color right beside the iris, which is the white of the eye. [V]
- Dragging: `PlaceItem.slides` and `onPlaceDrag` in partsView.ts, writing beside it by `setNotes`; the plan while it is set up is `GridPlan` (`gridPlan.ts`). [V]
- The Manifold library drops an outline that runs clockwise without a word: count what a joint really adds. [V]
- Slivers and cut-off bits ask for an order of assembly (`settle` in gridCut.ts): one is given to a neighbor only when all still come down from above, and `caught` names what lies in a hollow of another. Judge it on figures, not on blocks: every rule there came from one. [V]
- Open: no rail is proven in print (a test plate with four widths of side room is made and sliced); hollowing together with a grid is not done. [V]

**Test set for the automatic split (2026-12-31, branch `claude/split-test-set-7957e5`)**

- 38 made-up figures in `packages/mesh/test/figures.ts`, each with the parts a person wants, written down before the split was run; eight are kept aside and never used for tuning. `node tools/split-set.mjs run` splits them as the app does and prints the table; on GitHub the run "Split test set" does it on eight machines. It measures, it fails nothing. Rules and columns: [SPLIT_TEST_SET.md](../development/SPLIT_TEST_SET.md). [V]

**Faster cuts, first step (2026-12-31, branch `claude/fast-cuts-7957e5`)**

- What a rest gains under a part is worked out from a patch of skin round that place (`patch.ts`, `gained.ts`), else from the whole; cleanup 33, 32 belongs to other work. That was the slowest single step of a cut on a large figure. [V]
- Only what is worked out on the way may come from a patch. A part or a rest that is itself put together from a patch has its triangles in another order, and later steps choose by that order: tried, one small part lost its connector, taken out again. [V]
- Next by share of time: what a part catches on when it is pulled off (`caughtWith` in `object.ts`), about a tenth of a figure, nearly all of it in the library; a patch can only help where the whole rest is asked, about 3 % of a figure. [P]

**Pose, W-88 (2026-12-31, branch `claude/pose-tool-088f5a`, PR 561)**

- Owner: bend legs, lift arms and turn the head of a model in real time, easier than other tools. First version in Edit: two clicks and a drag, one joint at a time, no word like skeleton. How it works and its limits: `docs/design/POSE_TOOL.md`. [O][L]
- A shape is always made from the figure as it was when the joint was chosen; the graphics card and the worker use the same table of 33 steps, so what one sees while dragging is what one gets. Change both together (`bendPose.ts`, `posedPart.ts`). [V]
- Tried on three detailed figures: heads, a bun and a braid that hang free move; arms with joined hands and a head whose hair has grown to the shoulders do not, and Pose says so. [V]
- The true shoulder (branch `claude/pose-shoulder`, PR 585, on top of 561): a click by the root of an arm turns the whole arm about one place inside the body, a click further down bends like a tube. Turning each point by its share left a notch and pulled the chest, whatever the numbers; now each edge is turned by its share and the skin is what fits best (`softSkin.ts`, worked out once for each joint and softness, on the card as a table). It stops where skin is squeezed to half. A leg beside another one bends as a tube below the hip: turning it whole was worse. The app tries the joint by 8 degrees and takes the tube when hair on the back would touch at once. Do not try with a sample of the triangles: a braid that only just touches is missed. A refusal names what holds the limb by its color and rings the place (`whatHolds`); it never says hand or dress, which the shape cannot tell for sure. Open: arms that have grown to a dress. [V]
- Part two hands (branch `claude/part-hands`, on top of 585 and 593): three clicks inside Pose. The good hand keeps its skin and gets a palm, the other arm its mirror image, the arms open by themselves. `handSkin.ts` finds and sorts, `partHands.ts` makes, `docs/design/PART_HANDS.md` explains. Judged by pictures on two private figures; not printed. Next: turning a part at its seam in Join. [L][V]

**One layout for 3D Imagine (2026-12-29, branch `claude/easy-workspace-40dc35`)**

- Owner: the joined workspace felt weird and not intuitive. Now all six steps have the same four places and one button for what comes next; see "One layout for all six steps" in `docs/design/ONE_3D_EDITOR.md`. [O][L]
- Open: Edit shows a model in the colors of its nearest filaments, the other steps in its own; Edit, Split and Print each have a printer of their own; Print opened from Edit shows the model in one piece. The "Phone layout" bar and the top bar at 390 px belong to the drawing work. [V]

**Less thrown away, W-70d (2026-12-29, branch `claude/loving-einstein-7k1c42`)**

- Built on the branch of #398, which goes in first. The Print page says what the changes of color cost and for which part or height, and offers another order, another way up, another plate for a color, and fine layers only where they show; each with figures before and after, and Undo. Open: a real print or a sliced file to confirm the numbers; fine layers for painted parts that share a tower (Bambu Studio keeps those even). When #409 joins, its corrected time and weight work with the shares in `PrintCost.waste` unchanged.

**Session 2026-12-24, day and evening (Claude, lead), many-coloured figures, and the move to another computer**

- The owner moves to another computer: the old one overheats and its disk is wiped. Everything that was not in this repository is in the owner's own private backup, with a guide for the next lead session (`FOR CLAUDE - set up the new computer.md`). No agents are running. Branches that only the backup holds: `claude/inventory-pictures`, `claude/less-waste`, `claude/no-marks` (held), `claude/clean-object-outline`, `claude/custom-supports`, `claude/w14-props`. [O]
- Merged, all nine checks green on the exact commit: 300 (Inventory with a counter), 302 (3D Editor), 303 at `4e99a025` (cleaner cuts, white rim of a shell, stronger pegs, fit test piece; holds 301). The hosted app served it. [V]
- Owner: until Saturday 2026-12-26, 19:00 Pacific, only faults and the 3D Splitter; every splitter change is tested on the owner's six figures of many colours, the two older figures are left out for now; no new agents on the old computer. [O]
- **Next, in this order.** 1: `claude/many-colours` (CX-68, draft PR 304, tip `4c71a4de`): natural parts with names on all six figures. Its "build" check failed because a click on the pencil of a planned part was lost when its row lit up just then; corrected in `4c71a4de`, look at the new checks. Open: one figure ends with 12 loose pieces beside its planned parts (26 in all, limit 16); a ragged hem; names after colours for shoes; cutting takes 8 to 20 minutes, most of it in `cleanSplit`. [V]
- 2: `claude/ready-on-figures` (CX-62, tip `8556b349`): colour lines that follow the picture, now 0.9 to 1.8 times as long as the step before and about as light. PR 304 holds an earlier state of it (`b9e334af`): join the tip. Plan and cut have not been run in the browser on this tip. The way back to lines along the triangles, taken when the lines along the picture are not sound, has no test. [V]
- 3: `claude/colour-spots` (CX-66, CX-67, tip `b9a7fe9c`): Touch up colours with Patch, Brush, Stripe and Find wrong patches. Conflicts with the tip of `claude/ready-on-figures`; the full unit run was not finished, one test of time in `colourSeam.test.ts` failed on the hot computer and was not repeated. It misses some real faults. [V]
- CLEANUP is 15 on `claude/many-colours`: look for a clash when joining. After the three are joined, compare the two older figures again when the owner wants them back, then slice the parts. [V]
- Browser tests: `side()` in `e2e/side.ts` used to give up without a word when the page was busy for 2 seconds. A shell cut clean is offered its two best ways, which need not include the usual one. [V]
- Nothing was printed in this session. [P]

**Session 2026-12-24, night and morning (Claude, lead), printing, clean seams and lists on both devices**

- Merged, all nine checks green on the exact commit: 266 to 282, last 282 at `c7621e3a`. Among them: 276 (W-27, printing from the phone), 277 (W-65 slice 6, Best looking, Simple, Strong), 278 (W-27, My filaments and My shapes on phone and computer), 279 (W-64, clean feet of stamp lines), 280 (W-65 slice 5, all settings on the Print page), 281 (CX-60, clean seams, cleanup 13 and peg layout 7), 282 (W-65 slice 7, what each order costs and the purge piece). [V]
- The shared lists are switched on for the owner's sign-in only. Checked: `/__charm_status` says `"lists":true` at the address of the app and nothing at 127.0.0.1. How: `docs/DEPLOYMENT.md`. Not yet tried on the owner's own phone. [V]
- Purge piece: in the sliced files of two real figures 1394 of 1397 changes go into the piece, 3 into support, none into a part. How clean the colours come out needs a print. Cookie sets show no estimate of time yet. [V]
- Research on failed prints is done (W-70, `docs/research/PRINT_FAILURES.md` and `PRINT_PROPOSALS.md`). W-70a is built in 282; W-70c is at work on `claude/even-prints`. Where it disagrees with the cookie standard nothing was changed; that goes by the standard's own rule. [V]
- Owner, about the Cookie Cutter: Group and Ungroup on the left toolbar, settings reached by scrolling and never behind a "More" button, the taper beside the stamp's lines. Built in 275. [O]
- Owner, about the 3D Splitter: parts of the interface like the tool named in `docs/design/SPLIT_TOOLS.md`, with six views at the bottom right (CX-56, `claude/click-a-part`, at work); every size exact (`claude/exact-sizes`, at work). [O]
- Also at work: `claude/quick-reopen` (W-12, a split opens again in seconds, same parts), `claude/picture-speed` (a step of the height slider became a quarter slower with 279 and is to be won back), `claude/cut-twice` (a stamp with curved lines cut straight a second time gave an empty part; an older fault). [V]
- Known and queued: thin flakes along the groove of a shell and feather edges round an eye. The check before printing names them from `claude/exact-sizes` on; not making them is a job of its own. "Touching only" for supports waits for the owner's test print. [L][V]
- Tests of time in packages/mesh and packages/contours fail on a full computer and pass alone: run those again alone before believing them. [V]
- Nothing was printed in this session. [P]

**Session 2026-12-23, afternoon and evening (Claude, lead), printing, preparing a model and lines of a picture**

- Merged, all nine checks green on the exact commit: 252 to 265, last 265 at `c049852d`. Among them: 257 (W-64, smooth pictures), 259 (CX-58, a shell printed standing with a brace), 260 and 262 (W-65, Print tab and Show the layers), 261 (CX-57, connector sliders, seen through the model, tilt), 263 (W-66, line thickness, smooth lines, filled or hollow), 264 (CX-62 and CX-61, Get your model ready, colour lines inside a part), 265 (W-64, faster pictures). [V]
- Show the layers is switched on for the owner's sign-in only. Tried live: the layers of a cookie set came after 13 s; without a sign-in, or with another one, the server refuses. How: `docs/DEPLOYMENT.md`. [V]
- A browser test against the hosted address counts as the owner and saves its designs into the owner's folder. Answer `/__charm_status` without `designs` in such a test. [V]
- Owner, about the interface: as little scrolling as possible, explanations behind "?", only what is truly important in view, text on one line; in the Cookie Cutter one panel with a small part list on top and the properties below, denser (W-69, `claude/less-scrolling`). [O]
- Owner, about the picture of a cookie: Ungroup on the raised artwork breaks lines apart where they meet, Group puts them back (W-68, `claude/ungroup-lines`). [O]
- Best looking, Simple, Strong (W-65 slice 6, `claude/print-ways`): built, held back by the lead. On both real figures Best looking equals Simple, because our own support holds only a dome. First a support for any leaning part, on hidden faces. [L][V]
- Also at work: `claude/look-at-these` (W-65 slice 4, faults in the layers), `claude/clean-seams` (last small seam faults, cleanup 13 if needed). Then: W-65 slices 5 and 7, CX-56c to e, the phone's Print page. [V]
- In a part's `source` only -1 is a hidden cut face; values below -1 are skin that was repainted, simplified or repaired. `pegs.ts` and `jointFace.ts` still read them as cut faces (in `claude/clean-seams`). [V]
- Accessibility checks failed three times on GitHub on a button halfway through a change of colour. Tests take axe from `apps/web/e2e/axe.ts`, which waits until nothing fades. [V]
- Nothing was printed in this session. [P]

**Session 2026-12-23, daytime (Claude, lead), smooth seams, the drawing place and the Print tab**

- Merged, all nine checks green on the exact commit: 243 (CX-57, simple connectors, cleanup 10), 244, 245, 246, 247, 249 (W-63, the drawing place, all seven slices), 248 (CX-60, smooth seams and fixed colours, belly and tail, cleanup 12), 250 (CX-63, a figure is planned the same way every time). [V]
- Owner, about seams: the app smooths every seam and fixes the colour beside it by itself, for every kind of cut, no button. Built in CX-60. Colour lines inside a part (the eyes) follow in CX-61. [O]
- Owner, about preparing a model: one place before cutting with simplify, smooth and repair, fix colours, and one automatic button (CX-62, `claude/get-ready`). [O]
- Owner, about connectors: sliders at once for every type, seen through the model by itself when selected, and a tilt (`claude/connector-sliders`). The ball joint is wanted at low priority, under "More options" (`claude/ball-joint`, engine). [O]
- Owner, about pictures: outlines made from pictures are rough beside the ready-made shapes. Measured: goat outline 5 kinks a centimetre, ready-made heart 0 (W-64, `claude/smooth-pictures`). The owner sees the goat before and after before it is merged. [O][V]
- Owner, about the phone page: unpolished, with controls missing; compared with the computer on the goat, only the size could be changed (W-27, `claude/phone-polish`). An iPhone app was asked about: first the page on the Home Screen, which is free. [O]
- Owner, about printing: a place almost like OrcaSlicer. Lead decision: a fourth tab, Print, with the layers from the installed Bambu Studio ([PRINT_WORKSPACE](../design/PRINT_WORKSPACE.md), W-65, PR 251); the part that runs the slicer (`claude/slicer-host`) stays off until the lead has reviewed its security. [O][L]
- CX-63: a plan asked for right after opening left the smoothing out, because rough places are looked for later. Anything found late must be waited for, never read from the state as it happens to be. Sine and angle functions differ in the last digit between browsers; low priority. [V]
- `duolock.test.ts` "goat: one closed body, open holes" takes 20 to 29 s on GitHub and once passed its 60 s limit on a slow machine; it passed when run again. [V]
- More than about seven agents at once fill this computer; times measured then prove nothing. [V]
- Nothing was printed in this session. [P]

**Session 2026-12-23 (Claude, lead), simple connectors, the shell at 45° and one folder for designs**

- Merged, all nine checks green on the exact commit: 230 (small windows, keyboard), 231, 232 (phone version, second slice), 233 (W-27, designs in one folder), 234 (CX-42, seam of the shell in its groove), 235 (flat claw cuts, cleanup 9; Click a part, engine), 236 (CX-56b, a plug for any loop, engine), 237 (a colour of its own for each part, long parts further apart). [V]
- Owner, about connectors: "You're making the connector type too complex. It should be a simple peg, or round pin, or taper"; with the taper chosen its cut is set by sliders and shown at once. So CX-57: Peg, Round pin, Taper, None; everything else, magnets too, under a closed "More options". CX-46 (ball joint) rests for this reason, its draft is on a local branch. [O]
- Owner, about the turtle: the cut of the shell is fine; it gets two small pins that go into holes in the body, and is to be printed at 45° (CX-58). Measured on slices: 45° has far finer steps than lying on the opening, but standing, as the app lays it today, has finer ones still; 45° with a support of our own leaves about a third of the marks on what shows, for 13 g and 54 minutes more. Engine only so far, nothing printed. [V]
- Owner, about claws: those of one foot come off as one piece (CX-59, cleanup 11). Two shapes were tried; taken is a strip 0.8 mm high under the foot in the colour of the claws: no peg, no support, no filament change. [V]
- "The tail is not cut again" (owner): it was cut, but had the colour of the shell beside it, since there were eight part colours for 11 parts. Look at the picture the owner sees before saying that a part is fine. [V]
- W-27: the folder is switched on for the owner. Tried live at the private address with a phone-size and a computer browser; requests without the owner's sign-in are refused. Not tried on a real phone. How to switch it on: `docs/DEPLOYMENT.md`. [V]
- Owner, 2026-12-23: every worker is Opus 5.6 at medium effort, to save usage; for split tools the lead may raise it and says so. This replaces all earlier rules on effort. [O]
- At work: `claude/simple-connectors` (CX-57, cleanup 10), `claude/shell-45` (CX-58, engine), `claude/claws-together` (CX-59), `claude/purge-editor` (CX-52b), `claude/remember-printer` (from the rehearsal of the cookie set). Then: props in the splitter (CX-51), the interface of Click a part and Draw around it (CX-56c to e), magnets under More options (CX-47). [V]
- Nothing was printed in this session. [P]

**Session 2026-12-22 (Claude, new lead), the project's new computer and the splitter queue**

- The lead session moved to the owner's other computer. The app is hosted there for the owner's own devices only (PR 198); machine facts are not kept in this public repository. Codex is not installed there yet, so a separate Claude agent reviews instead. [V]
- Merged after lead review, all five CI checks green on the exact commit: 200 (CX-45a, edit dots), 202 (sharp corners), 201 (CX-41, tail as its own part). [V]
- Each kind of saved step is judged by its own cleanup number: 5 for split-offs and a cut with a foot (`CLEANUP`), 7 for cuts along drawn dots (`DRAWN_CLEANUP`), 6 for eyes with a plug (CX-43). One number for all made a model with both kinds unreadable while 201 and 202 were being combined. [V]
- PR 196 (CX-45d, Make lighter) read by the lead, its late Cancel fix included, and combined with the three above. [V]
- Handles are saved at 100 % infill; a report that they get 15 % is wrong. A project file shows 15 % as its general setting, and every cookie part has 100 % of its own, which goes before it. A file of handles only has 100 % as its general setting. Shapes only carries no settings, and the save page says to set 100 %. Read from saved files, not from a new slice. [V]
- Also merged: 203 (CX-48, limbs first), 196 (CX-45d, Make lighter), 204 (CX-45b, dots placed for you) and 205 (CX-43, eye plug, cleanup 6). Every splitter change is tried on the owner's two figures before it is merged (owner, 2026-12-22). [V]
- CX-52, purge pieces for parts printed one after another (owner, 2026-12-22), is merged (207). The rule for where the piece stands is in BAMBU_COMPATIBILITY; check a saved project with `tools/bambu/purge-check.ts <file>`. Sliced, not printed. [V]
- Worker agents on roadmap items (owner, 2026-12-22: Opus 5.6, effort from low to extra high by task), each in a folder and on a branch of its own, reviewed and merged by the lead. Merged: 206 (W-12, own shortcut keys in labels), 207 (CX-52), 208 (W-23c, true filament colours), 209 (W-26b, STEP files as exact shapes, schema 26), 210 (W-38, short lessons). 211 (CX-49, check before printing), 212 (CX-50, assembly sheet). 213 (CX-54), 214 (W-26d, print settings of a Bambu Studio file, schema 27; programs named in a file are shown and never saved, lead decision), 215 (CX-55), 216 (W-11, My shapes: whole cookies in a library of your own, kept in the browser, one file for another computer). [V]
- CX-54b and c, cleanup 8: the open mouth of the one-colour figure comes off with its teeth and has a seat, the strip under its tail has two pegs. 7 is the number of a cut along drawn dots, so 9 is the next free one. Known: a rim about 1 mm high along the lower lip prints in the colour of the body. [V]
- Owner, 2026-12-22, evening: "make sure to keep assigning the remaining tasks in the road maps to speed up development". The lead keeps about five workers busy without being asked. Splitter items whose files another worker is changing start as an engine in files of their own. At work: `claude/shell-support` (CX-42), `claude/props` (CX-51, engine), `claude/inspector` (W-14), `claude/snapping` (W-08), `claude/cookie-set-check` (W-22: whole cookie sets sliced and compared with the standard). In review: `claude/magnets` (CX-47, engine, PR 221). [O]
- Merged on the evening of 2026-12-22, all checks green on the exact commit: 217 (CX-54b and c), 218 (name of the smooth PEI plate), 219 (W-26e, schema 28), 220 (six machines share the browser tests). [V]
- PR 218: Bambu Studio turned our name for the smooth PEI plate into a Cool Plate without a word, so PLA was sliced for 35 °C instead of 55 to 65 °C. A name in a file must be one the slicer knows (`plateInFile`); `tools/bambu/check-plates.ts` slices a block on each plate. [V]
- For the wiring of magnets: the warning gets "and can kill" (the CPSC page says the injuries are sometimes fatal); say in the joint when a magnet that does not fit is replaced by a glued peg; warn when two parts with magnets are also held by glued pegs elsewhere. [L]
- Next to hand out, in this order: wiring of CX-51 when CX-42 is merged; the cut face of the claws, on which they print: it is 0.2 to 0.3 mm uneven, so only 10 to 12 mm² of it touches the plate and three of the six could fall over by the estimate of CX-51 (at work in `claude/claw-seat`); CX-52b (purge piece in the 3D Editor's printing window); faster rebuild of single pieces (rest of W-12; measure it when few workers run); CX-45c; CX-54d; the full Sketch workspace. CX-53 waits for a print of CX-52. Waiting for a result from the owner's baking or printing: W-31, W-36, W-37, and the limits of the dough helper (W-34, `doughHelp`), which are first guesses. [L]
- Also merged on 2026-12-22, all checks green on the exact commit: 221 (CX-47, magnet pockets, engine), 222 (W-14, properties of words, lines and sides, and the AI button that covered "Sizes" at 1024 px), 223 (W-22, cookie sets checked in sliced files), 224 (CX-51, props, engine), 225 (W-08, snapping in 3D and in sketches), 226 (checks on GitHub shared out better: the splitter's tests on two machines, the finished build beside the unit tests, 19 minutes for the longest instead of 37). In review at 22:45: 227 (cutter recipe of section 4.1, handles on a plate of their own, height table for two nozzles). [V]
- Lead decisions on the cookie set, 2026-12-22: Fine detail on the A1 with a 0.4 mm nozzle gets the cutter recipe of R23.5 section 4.1 for 17 mm cutters, as CURRENT_STANDARD already asks, also in PLA Tough+; handles go on a plate of their own when a set has two filaments and the app lays it out; new designs keep starting with the A1 and 0.2 mm nozzle, which is in the owner's original specification, and a set with handles says that it needs 0.4 mm. The height table for two nozzles gets a revision for V7.1's 2.50 mm hole. At work in `claude/cutter-recipe`. [O]
- Lead decision on CX-42, 2026-12-22: the seam of the shell stays in the groove, since the owner wants seams on lines that are already there. The seam on the widest line of the rim (90 instead of 226 mm2 of support marks on what shows, but over a plain rim and with a fourth colour on the body; the first report said 13, because the script missed that Bambu Studio turns parts on the plate) becomes a choice in the plan. [O]
- At work: `claude/shell-support` (CX-42, the choice of seam), `claude/magnets-choice` (CX-47, wiring), `claude/ball-joint` (CX-46, engine), `claude/small-windows` (W-12, small windows, keyboard, screen reader), `claude/first-set` (rehearsal of the first cookie set and a print guide), `claude/phone` (W-27, second slice). [V]
- Owner, 2026-12-22, late evening: "i need to accelerate development, make sure each agent is using Opus 5.6 max, and should a task requires fable, please do so"; for the ball joint "fable high at most". This replaces "from low to extra high by task" above. An agent keeps the effort it was started with. [O]
- Owner, the same evening: physical prints of cookie cutters come "at a later time". Software work no longer waits for C4 unless it needs the result of a print or a bake. [O]
- W-27 has had a first phone version since 2026-12-18 (CX-23, `apps/web/src/phone`), which its row in the roadmap did not say. [V]
- CX-55: the check before printing found that the belly of the one-colour figure could not go in, since a loose peg to a third part locked it. Peg layout 4 leaves such a peg out (PR 215). [V]
- CX-54 (owner, 2026-12-22): a figure whose limbs have the colour of its body stays in one piece, and only what has a colour of its own comes off, claws at the front only. The rule asks that the colour covers at least half of the trunk: 0.68 on the owner's one-colour figure, 0.16 on the owner's turtle, 0.38 on the made-up turtle of the tests (PR 213). [V]
- CX-56 (owner, 2026-12-22, night): match the geometric split and the curve split of Aimia on MakerWorld, and its way of using them. The lead tried both in the editor on its own example model; what was seen, what we build and in which order: [SPLIT_TOOLS](../design/SPLIT_TOOLS.md). Ideas only, nothing of theirs is copied. Our engine already does most of it; missing are points to leave out, a plug for any loop, and above all the frame: one tool at a time with the whole window, three steps, and the cut face shown before the cut. [V for what was seen, P for what we build]
- Waiting on the owner, whenever it suits: print lock plate 29 and say how the click feels; the first real cookie set (C4); test pieces for magnets and props. Nothing was printed in this session. [O]

**Session 2026-12-21/22 (Claude, lead), all sessions under one lead**

- Owner, 2026-12-21: "consolidate all the active sessions under your lead" and "archive any sessions that are not active". The lead session reviews and merges; worker sessions (the splitter worker, the RunPod part-segmentation session, image to 3D) open PRs and report SHAs. Idle finished sessions were archived; the lock-study branch `claude/universal-lock-research-d9243c` was pushed to GitHub first, unmerged. [O]
- Merged after lead or independent review, CI green on the merged commit: 176 (CX-35c), 182 (CX-36), 183 (CX-35e), 184 (CX-35d), 178, 180, 181, 179 (W-62, schema 25), 185, 186 (CX-35f flat seats, cleanup 3), 177 (CX-37, cleanup 4), 187 (CX-35g), 188 (CX-35h). [V]
- Split cleanup numbers: 3 flat seats (186), 4 inlays and peg layout 2 (177), 5 reserved for CX-41, 6 for CX-43. A change to how a saved split comes out takes the next number, and older recipes replay exactly. [O]
- Lead decisions: the recessed part is always deeper than the male part at every joint where one part goes into another, inlays and rim cuts included; KitCut is proprietary, so idea only. [O]
- CX-35h: memory stays flat at about 400,000 triangles in Chrome (colour split, joints, undo, three times); the owner's tab crash was not reproduced on current code and the turtle was not rerun. [V]
- PR 174 (image to 3D on RunPod) went back with money fixes: retried self-removal, job time limits, a trap in start.sh, price and data centre confirmed before any pod (no EU, UK or KR, licence), stopped-pod cost stated. No RunPod runs until it is merged. [P]
- Queue: see CX-41 to CX-46 in `docs/management/WORKSPACE_REDESIGN.md`. Nothing sliced or printed in this session. [P]

**Session 2026-12-21 (Claude, CX-37 worker), Split it for me as the owner specified (PR #177)**

- Owner spec (2026-12-21): eyes and mouth taper inward to a flat back, no peg, print face up without support; the four limbs cut where they enter the shell, tapered inward to a flat floor with a peg (support only on hidden tapered faces); the head a peg; the back shell tapered inward along its rim to a flat face with pegs; pegs sized and shaped by hand as in KitCut. [O]
- Built on `claude/auto-split-parts`: inlays seated with no peg; limbs and the shell cut along a worked-out line (`edgeLoop`, `cutAlongLoop` with `groove` for the rim, recipe step `loop`); pegs by hand (shape square, round, hexagon, D; width, depth, off, add, back to automatic, kept in the recipe). Squirtle, 150 mm: 11 parts, one peg per joint. [V]
- Not met: the shell still needs support on visible skin (782 mm2 at best, flat cut 758 mm2); the tail root stays on the shell; the body now needs 79 mm2; the plan tints the flat-plane area, not the rim. Nothing sliced or printed. [V]
- Main merged in (W-62, CX-35e, CX-36). The older smooth-edge fix for plain split-offs was dropped: main's smooth seam replaces it, and main requires saved splits to replay exactly. [V]
- `jointPicks` (the head cap on the turtle) stays out of #177: CX-35g. [O]
- Next: #177 CI green, then the head SHA to the lead; the lead merges. [P]

**Session 2026-12-21 (Claude, lead, cloud session), support-free printing (W-62)**

- Research on support-free design, breakaway supports and export presets condensed into `docs/research/SUPPORT_FREE_PRINTING.md`, with a gap list against what Charm already has (height ranges, Fast / Fine / Ultra fine, Way up, cut and pegs, brim, seam, ironing exist). [V]
- Owner, 2026-12-21: printability check + fixes first; Strength preset later and only for non-cookie parts; Claude agents here do the work. [O]
- Assigned: W-62a (`claude/printability-check`, analysis in `packages/mesh`) and W-62c (`claude/no-support-fixes`, overhang chamfer and teardrop holes, schema 25), in parallel, in worktrees beside the main checkout. W-62b (UI) waits for W-62a. [P]
- This session has no node_modules and no installs: CI on draft PRs is the only test run. Nothing here was sliced or printed. [V]
- W-62a accepted by lead review: PR #180 (`printCheck`, `printCheckDefaults`, 14 tests), CI green on 0a5b31c. Follow-up passed to W-62b: memory use of `resting()` on multi-shell meshes with long sliver triangles. [V]
- Merging #178 and #180 was blocked by this session's auto-mode guard; both are green and waiting for the owner to merge or allow merging. [V]
- W-62b dispatched: Claude agent, branch `claude/print-check-ui` on top of 0a5b31c, draft PR against `claude/printability-check`. W-62c still running. [P]
- W-62c accepted by lead review: PR #179 (overhang chamfer `'overhang'` edges, teardrop primitive and `commands.teardropHole`, schema 25), CI green on b2028fc. Merges cleanly with #180 and #178. [V]
- Next: review W-62b; after the owner merges #180, retarget W-62b's PR to main. [P]

**Session 2026-12-19 afternoon (Claude, lead), roadmap quick items and print settings**

- Owner decision 2026-12-19: saved cookie files may carry print settings. The save page offers Fast, Fine detail (default), Ultra fine detail and Shapes only (`printing/exportQuality.ts`, `ui/save/QualityPicker.tsx`). Fine detail follows the Optimise page. R23.5 section 4 settings go on every cookie part. Files are named `-<Quality>-NotSliced`. PR 150. [V]
- All three qualities slice in Bambu Studio 02.09 (Cross set, A1 0.2): 218, 234 and 294 min (`tools/bambu/slice-quality.ts`, after `export-quality.spec.ts` saves the files). Other printers, the P1 audit and printing: NOT RUN. [V]
- Merged today: 145 (CX-26 name cookies), 147 (CX-27 quick stamp preview), 148 (W-39 Move by / Copy again, W-16d wording), 149 (afternoon queue `docs/management/AFTERNOON_2026-12-19.md`), 150, 151 (CX-28 save page extras). PR 93 (X2D two-nozzle stamp file) is now allowed and was brought up to date with main. [V]
- Codex account 2: CX-29, picture import under 15 s, running in `../Charm-Studio-cx29`. [P]
- Known flake: `text.spec.ts` Bút Lụa "edit never reached the document" (KNOWN_ISSUES). Vitest kernel and contour tests time out when Codex runs alongside; they pass alone. [V]
- Next: review CX-29; the heavy list in AFTERNOON_2026-12-19.md (W-28 library first). [P]

**Session 2026-12-18 (Claude, lead), AI chat fixes and more edits** — PR 141 merged (Claude Code found on Windows); branch `claude/chat-more-edits`.

- Chat failures were Claude Code not being installed as a command-line tool; the desktop app's bundled copy is not signed in outside the app. The owner installed it natively (`%USERPROFILE%\.local\bin\claude.exe`); Claude and Codex both answer live. [V]
- Chat now edits picture stamps (split on apply), sends piece edits to the set's stamp from the cutter or with nothing selected, starts cookies in an empty project (`make_cookie`) and edits the 3D Editor (`edit_model`, one undo step). Tried live with Claude. [V]
- The API-key and paired-app paths keep the old rule (pieces only for already-split stamps). [V]
- Known: the 3D Editor tool cannot edit sketches/profiles or round edges yet. [P]
- 2026-12-19: PR 143 merged (memory test takes round two as the texture reference; it failed main locally and both sticker PRs in CI without a leak). Codex account 2 (account 1 paused): CX-25 → PR 144 (draft-aware combine boxes, all-or-nothing cookies), CX-26 → PR 145 (name cookies thickened, phone and chat). Both reviewed by Claude. PR 132/134 updated with main and waiting on CI, then merge in order. PR 93 updated with main, still waits for the owner (print settings in an unverified export). PR 9 memo: [PR9_OPTIONS.md](../management/PR9_OPTIONS.md). [V]
- Dispatch lesson: run `npm ci` in a new worktree before dispatching (the Codex sandbox cannot reach the npm cache). [V]

**Session 2026-12-17 (Claude, lead), Claude link for the Splitter** — branch `claude/splitter-link`, on top of `claude/splitter-auto`.

- Done: five MCP tools for the 3D Splitter (`splitContract.ts`, `splitterBridge.ts`, `split/link.ts`, `AssistantSection.tsx`). The assistant sees pictures, points at things, splits off, repairs, turns, compares colours and shows a buying list. Steps are done at once, each can be undone; saving and buying stay with the user. [V]
- Tried for real with Claude as the assistant on a private figure: apple and hair (with bow and band) split off and named by pointing, the apple mended, the rest split by itself. Machine time about a minute and a half. [V]
- The first guess for an object depends on what is left of the part: the apple was right on the whole figure and the whole upper body once the hair was off. So the widths of all sizes are given, and `resize` jumps to one. [V]
- Colours project (branch `claude/splitter-colours`, on top of the link): `buildFigureProject` writes Bambu's `paint_color` marks (1→4, 2→8, n≥3→hex(n-3)+C). Bambu Studio's command line drops standard 3MF colour groups but keeps `paint_color`. [V]
- MCP version 2026-07-28 requires `ttlMs` and `cacheScope` in the replies to `server/discover` and `tools/list`; without them Codex silently has no tools. Codex 0.177.4 did a whole job through the link. [V]
- Only works in the window of `npm run mcp` (port 4173), whose models and filaments are separate from other addresses. [V]
- Next: 3MF with colours; suggest objects by colour without an assistant. [P]

**Session 2026-12-17 (Claude, lead), automatic split** — branch `claude/splitter-auto`, on top of `claude/splitter-wayup` (PR 125). PR 124 (smooth a spot) merged at `94b01e9`.

- Done: `suggestCut` in `packages/mesh/src/autoSplit.ts`: judges 39 straight cuts on a simplified copy, the best 4 closely; `splitByItself` in the app makes them as ordinary steps. Limits in `splitterDefaults.autoSplit`, chosen on six figures by eye. [V]
- Without weighing the front, the best cut for support goes right through the middle of the face; hence `frontTimes`. The front is -y. [V]
- Manifold's `simplify` keeps triangles that have a `faceID` of their own: call `asOriginal()` first, or nothing gets simpler. [V]
- Next: Claude link for the Splitter (stock and prices, checks); suggest objects (hair, arms) by colour in the automatic split. [P]

**Session 2026-12-17 (Claude, lead), best way up and the plate** — branch `claude/splitter-wayup`, on top of `claude/splitter-spot` (PR 124). PR 122 (filaments) merged at `2b935ef`.

- Done: `packages/mesh/src/wayUp.ts` (`bestWayUp`, `wayOf`, `layDown`, `laid`), `apps/web/src/split/plates.ts` (layout, printer kept in the browser), `PrintSection.tsx`, `PartsView.setLaid`. Recipe: `lay: { on, stay }`; which way follows from the shape and is not stored. [V]
- Support is an estimate on a grid of about 110 cells: space under surfaces leaning over more than 50° (`splitterDefaults.wayUp`). Not compared with a slicer. [P]

**Session 2026-12-17 (Claude, lead), smooth a spot of a whole model** — branch `claude/splitter-spot`, on top of `claude/splitter-filaments` (PR 122). PR 121 (deeper cut, lines) merged at `d59a3c6`.

- Done: `smoothSpots` and `spotAround` in `packages/mesh/src/repair.ts`; recipe step `smooth: { spots, keepColours }`. [V]
- `finer` works on the piece around the place and puts it back in the original order of triangles, corners and points: saved recipes keep triangle numbers, so this order must not change. [V]
- `checkMesh(…, only)` looks for crossings only at new skin; the whole is compared only when the new skin crosses something. [V]
- Next: best way up, automatic split (also for models larger than the printer), Claude link. [P]

**Session 2026-12-17 (Claude, lead), filaments for the colours of a model** — branch `claude/splitter-filaments`, on top of `claude/splitter-deeper` (PR 121).

- Done: `paletteOf` in `packages/mesh` (few colours of a model), `match.ts` in `packages/catalog` (CIEDE2000, nearest spool), `apps/web/src/printing/spools.ts` (owned spools in the browser, plan and buying list), page `spools`. [V]
- Suggested to buy are only `splitterDefaults.filaments.products`; limits 4 (very close) and 10 (close) are judged on a screen, not on prints. [P]
- Not there yet: stock and prices (needs the web, so Claude over the paired link), spools outside the catalogue, colours in the saved file. [P]

**Session 2026-12-17 (Claude, lead), cut deeper and lines between parts** — branch `claude/splitter-deeper`, PR 120 (make whole again) merged at `328238c`.

- Done: `cutObject(…, { depthMm, gapMm })` cuts twice with one worked-out shape, once with room (the rest) and once without (the object), each through all checks; `joinsOf` gives which parts were joined, for the dashed lines. Step `deeper` in the recipe. [V]
- Straight back along the way out (`wayOut`), flat end, 0.2 mm inside the edge so that the edge rests on a ledge. Objects joined in several directions (arm, bow, held apple) are refused. [V]
- Manifold is very slow with long thin boxes against a large model (50 s for one of 200 mm): keep helper solids short. [V]
- Owner, 2026-12-17: likes lines between parts that are moved apart. [O]
- Next: match colours to owned filaments (local part), repair at a chosen spot of a whole model, best way up, automatic split, Claude link. [P]

**Session 2026-12-17 (Claude, lead), make a part whole again** — branch `claude/splitter-repair`, PR 119 (hollow parts) merged at `029ba00`.

- Done: `packages/mesh/src/repair.ts`: `repairPart` makes the cut faces and a strip beside them new (even triangles, then the surface that bends least, solved exactly); `makeRoom` takes the gain out of the other parts. A step in the recipe (`repair`). [V]
- `source` of a face is now -1 only for cut faces; made faces hold -2 - t, the original triangle that lends the colour (`madeLike`, `likeOf`). Test for `=== -1` when a cut face is meant. [V]
- Lessons: the weights of the triangles may be below zero; kept above it, a flat side of long triangles counts as bent and the new skin becomes a balloon. Divide long triangles near the cut first, or the strip reaches across the model; halve only across the longest side, or it never ends. [V]
- A sound mesh can still have a spike of a metre: also check how far the new skin went and what the part lost. [V]
- Places to fill are numbered by `findScars` (largest first); what the part stands on is left out unless chosen. [V]
- Owner, 2026-12-17: wants (1) repair on a whole model as it comes from an image-to-3D tool, not only where something was cut; (2) an automatic split for printability and for models larger than the printer, locally or with AI help; (3) an object cut that goes deeper below the surface, with a slider (example: an eye with 5 mm behind it), so that it plugs in without pegs. [V]
- Owner, 2026-12-17: also wants (4) the colours of a model found by the app, matched to the filaments they own (basic, matte, silk), with a list of what is missing to buy; Claude over the MCP link may analyse, fix and look up filaments on the web; as hands-off as possible. [V]
- For (4) there is: the filament catalogue (Bambu and ten brands, with colours) and the paired MCP link, which knows only cutter designs so far. Missing: a list of owned spools, colours of a model as a short list, Splitter tools on the link. A first count by area in Lab on one private figure gave the colours the owner named. [V]
- Next: (3), then (4) its local part, then (1) by choosing a spot, best way up, (2), and the link for the Splitter. [P]

**Session 2026-12-17 (Claude, lead), hollow parts in the Splitter** — branch `claude/splitter-hollow`; PR 118 (pegs) merged at `1e5fc13`.

- Done: `packages/mesh/src/hollow.ts` (`hollowPart`): distances on a grid, exact where the wall ends; the room is made from the top down so that its roof rests on the walls; the skin is never touched. [V]
- Like pegs, hollow is no step in the recipe: cuts go through solid parts, and `pegs.worker.ts` finishes them (pegs, then rooms). [V]
- Lessons: a roof of many tents has points that begin in the air, although every ceiling is narrow: measure what each layer rests on. Simplifying a level-set surface can make it pass through itself. [V]
- A grid misses what is thinner than its cells: hollows and holes are checked against the real triangles afterwards, from both sides. Sample triangles by area, not by edge length. [V]
- Not print-tested. The inside is not shown in the view. [P]
- Owner, 2026-12-17: wants repair next: a split-off object made whole where something covered it (fill by carrying on its curve), in the colour around it, without visible lines. [V]
- Tried outside the app on one private object: a fair surface (least bending, weights from the real triangle shapes, solved again as the shape settles) over the cut faces and 1.2 mm around them, with the colour spread in from outside, leaves no visible line; weights that ignore the triangle shapes leave an edge. About 30 s unoptimised. [V]
- The inside needs no supports only when the part stands as in the view; nothing warns yet when it is turned. Belongs to "best way up". [P]
- Next: repair, then best way up. [P]

**Session 2026-12-17 (Claude, lead), pegs in the Splitter** — branch `claude/splitter-pegs`, PR 117 (solid base) merged at `6c17f13`.

- Done: `packages/mesh/src/pegs.ts` finds where finished parts touch and gives each place one or two loose square pegs (`pegParts`), and makes the test piece; a switch in the Splitter. [V]
- Pegs are no step in the recipe: they follow from the parts, in a worker of their own (`pegs.worker.ts`), so cuts never see a hole. [V]
- Decision: loose pegs, not printed-on ones, because cut faces must stay flat to print without supports (the owner's reason to split). [V]
- Lessons: place and check pegs one by one, so that each knows the holes before it; a sound mesh does not show that two holes have met; pegs fix a direction, so check that the parts still come apart (`comesApart`). [V]
- Not print-tested: the owner prints `Peg test piece.stl` and tells which gap fits; then `splitterDefaults.pegs.gapMm` gets that value. [P]
- Next: hollow with a solid bottom, repair with consent, best way up. [P]

**Session 2026-12-17 (Claude, lead), flat, solid base in the Splitter** — branch `claude/splitter-fill`; PR 115 (objects by a click) merged at `2829f3b`.

- Done: `packages/mesh/src/base.ts` finds the hem above the feet (`guessBase`), cuts flat there and fills straight down from what can be seen from below (`flatBase`); the Splitter has "Flat, solid base". [V]
- The owner's dresses are already solid inside; the feet and the slanted or ruffled underside were what stood in the way. [V]
- Lessons: an underside that lies over itself has to be taken in pieces, or its column passes through itself; whether room is closed in is decided height by height, from the air that reaches in from the side, not from the rim or from what stands on the floor. Checking that a result is sound is not enough: check that it did what was asked. [V]
- The same cuts in SnapSplit3D: [notes](../research/charm-split-studio/notes/snapsplit3d-pro-observed.md). It puts a peg in every joint and has smoother edges on simple rings; it could not cut objects held in the hands. [V]
- Known: the ruffled figure takes about 58 s; the new surface has the part's colour, not the dress's. No part was sliced or printed. [V]
- Next: pegs with a switch and a test piece (owner prints), hollow with a solid bottom, repair with consent, best way up. [P]

**Session 2026-12-16 (Claude, lead), objects by a click in the Splitter** — branch `claude/splitter-objects`, on top of the merged PR 113.

- Done: `packages/mesh` finds objects by colour and crease (`regions.ts`), pulls their edge into the crease and cuts them off with a curved cut (`object.ts`); the Splitter has "Split off an object". [V]
- A kept object cut is the list of original triangles as text (`choice.ts`); always cut with what `unpackChoice` gives, so that it repeats exactly. [V]
- Lessons: right behind a crease every point is as near to one side as to the other, so a soap film decides there, not the distance; tidy each chosen thing on its own, or a small one counts as a speck. [V]
- Review found wrong parts that passed every gate, so each part is now compared with the choice (gate `choice`). Skin that crosses a grid link holds the film; without that a gap narrower than the grid lets the cut run through the object, and hairlines fray. [V]
- Known: opening a model repeats its cuts (58 s for five objects on a 0.7 million triangle figure); keeping the finished parts would avoid it. [V]
- Next: fill under the dress, pegs with a switch and a test piece (owner prints), hollow with a solid bottom, repair with consent, best way up. [P]

**Session 2026-12-16 (Claude, lead), picture tools** — main at `c1ede73` (PRs 111, 112, 114 merged on green CI).

- Line thickness (`contours/lineWidth.ts`, `changeLineWidth`), rulers (`ui/Rulers.tsx`) and the Push tool (`contours/push.ts`, `pushPieces`). With Cut, Eraser, Group and Merge this completes W-09 as far as planned before C4. Limits found by the reviews are in the change notes. [V]
- Lessons: a raster centre line leaves spurs at corners (`TIP_CELLS`, `cornerTips`); a warp keeps shared edges only when both pieces get the same points first (`shareContacts`); a picture that passes the outline makes the cookie and cutter grow (`designArtwork`). [V]
- Browser tests must not depend on speed: wait for theme colours to finish changing before a contrast check, and start waiting for a short message before the action that may hide it. [V]
- Not done: no stamp with changed lines or pushes was sliced or printed. [V]
- Next: C4, the owner's first full cookie set, which W-23 to W-27 and W-31 to W-39 wait for; W-28 drawings after Fri 18 Dec, 8:37 PM. Free before that: artwork presets, accessibility pass, faster rebuild of single pieces (rest of W-12). [P]

**Session 2026-12-16 (Claude, lead), 3D models in the Splitter** — branch `claude/splitter-open-models`, `apps/web/src/split`.

- Done: open GLB, OBJ and STL in colour, check, cut straight (three ways or a drawn line, all places or chosen ones), Together–Apart slider, undo, names, kept in the browser, parts saved as STL in a ZIP. [V]
- A model is its file plus a recipe, in its own browser database (`charm-studio-models`), not in the project format. [V]
- Lessons: one colour per corner point smears; draw the file's own picture instead. Cutting exactly to show the places took 2 to 6 s; `outlines` takes under 0.2 s and the exact cut checks it. [V]
- Tried on a private figure holding an object (one fused body): the head comes off at the neck alone, hair whole, at the right height. Upright cuts at the sides only shave slices off the sleeves; arms, held object, eyes and hair cannot be split off as objects yet. [V]
- Next, in order (owner's use, see DECISIONS): click an object and split it off along its edge (colour and crease, curved cut e11); switch for automatic pegs with a small test piece (owner prints); repair with consent; which way up needs least support; fit to printer; 3MF with colours. [P]

**Session 2026-12-16 (Claude, lead), splitting engine, first slice** — branch `claude/mesh-engine`, package `packages/mesh`, not used by the app.

- Done: `checkMesh`, `findPlaces`, `cutAtPlane` (all places or chosen ones), `checkCut` (eight gates, without Manifold). Cut result is never returned when a gate fails. [V]
- Six private figures at full size pass, 2.5 to 7.8 s a cut in Node. `checkMesh` takes 4 to 6 s at 1.1M triangles; the plan wanted 3 s at 1M. [V]
- Lessons from the review: cut one body at a time (Manifold fuses bodies that touch exactly); find shared space by intersecting bodies and looking for the deepest point, not by crossing triangles, total volume or average thickness; where something begins or ends at the plane's height, compare what hangs together just above and just below instead of judging the shape there. Compare which pieces, not how many, and look at everything the moved plane passes over. [V]
- Known limit: nearly level faces under 1 mm2 at the plane's height are not noticed (lip of about 0.02 mm). [V]
- Simplified copies of those figures have doubled triangles and are refused: repair is needed before splitting is useful for such files.
- Next, in order: importer (GLB, OBJ, 3MF), repair with consent, pegs, then the curved cut (e11) as a module. Not yet: worker, browser run, second opinion by other code (task E), colours. [P]

**Session 2026-12-16 (Claude, lead), other splitting tools** — branch `claude/splitter-ideas`, documents only.

- Rivlo3D and Multipart3D tried with their own demo models, seven more read from public pages: [document 20](../research/charm-split-studio/20-OTHER-SPLITTERS-AND-IDEAS.md), with twelve ideas in order. First three: show the cut surface before cutting, always show what splitting gains, click a feature and it grows to its crease. [V for what was seen, P for the ideas]
- Rivlo3D's terms forbid automated access beyond normal use and copying its features for a similar service: no more hands-on work there without the operator's permission. [V]

**Session 2026-12-16 (Claude, lead), research on splitting imported models** — branch `claude/split-studio-research`, documents only.

- Package: [docs/research/charm-split-studio](../research/charm-split-studio/00-EXECUTIVE-SUMMARY.md). Based on `4c9e7f8`; no app code changed. [V]
- Owner wants the abilities of SnapSplit3D with our own code and design. [O] Parity table in document 05.
- Curved cuts (spike S1, branch `claude/split-curved-cut-test`): the nearest-surface cut (e11) separates hair on all six test figures; 4 crossings of at most 0.0014 mm remain on two, against 7,568 before (e12; the first version of that check was broken, so always plant a fault). Open: those 4, crumbs, frayed edge, small catches when pulling off, browser speed, print. [V]
- Waiting on the owner: decisions D1 to D6 in document 00, including whether this waits for C4. Proposed task ids `W-41` and up are not assigned yet. [P]
- The owner's figures and pictures of them are private: never commit them. [L]

**Session 2026-12-15 (Claude, lead), after the redesign** — main at `2ac14d0` (PRs 90, 91, 92 merged on green CI).

- C2 done: `tools/bambu/start-routes.ts` makes a set from every starting point and slices it. Run it before a release (needs a development server and Bambu Studio). Not covered: a live ChatGPT redraw.
- A main button that is off while the page works loses a real click (leaving a size box starts the work between mouse down and up). Use `ui/MainButton.tsx` for such buttons.
- Handle: V7.1 is current (owner, 2026-12-16: glued by default). Number 3 fit, same handle solid as V7, one handle for each stamp (`isGluedMount` in defaults). New sets have the hole and no handle; the Handles page (`ui/HandlesStart.tsx`, `ui/handlePlate.ts`) makes a plate of any mix; sizes 12 to 30 mm (`handleSizes`, `occt/sizes/`), only 15 is printed; handles save with PLA Tough+ settings, 0.08 mm layers to 2.12 mm (`bambu3mf/src/handles.ts`); a stamp with no hole takes the flat V7.1F (`flatHandle`), not printed yet. All friction holds wore loose; details in docs/research/v7/DURABILITY.md. Next is C4, the owner's first full set. The kind of glue is not recorded.
- Lock (DuoLock): optional on each stamp, off in a new set (`StampSettings.duoLock`; the cutter's holes follow it, or stay with `keepLockHoles`). Geometry in `contours/src/locks.ts` and `kernel/src/occt/duolock.ts`, loose parts on the Locks page of Handles, schema 16. CAD only: the clip cannot pass rigidly over its shoulder, so no parts are to be printed for now. A study (branch `claude/universal-lock-research-d9243c`, not merged) recommends replacing it with three springs in the cutter's rim and a notch in the stamp's edge; the owner has its test plate (A1, 0.4 nozzle, PLA Tough+). Build it only after that print works.
- One menu style (W-40): `ui/ContextMenu.tsx` (`MenuButton`, `showMenu`, submenus, rows) and `ui/partMenus.tsx` (shared entries). `Unfold` in `BarControls.tsx` is only for folded ribbon groups; the Layouts panel keeps its own dialog. The rail has no Combine or Arrange any more; hidden ribbon groups show there.
- My designs (W-38, first half): `persistence/src/designs.ts` keeps every design by itself; `state/designs.ts` ties it to New, Open and recovery. The question "your changes will be lost" comes only when keeping fails. A closing page also leaves its last unsaved second in localStorage (`web-cad:last:`).
- Several designs together (W-60): `joinDesigns` makes one new design with `printing.apart`. Stamps and cutters then share the same plate positions in space, so anything that places, checks, shows or saves parts must work on `onSide(project, side)`, never on all parts at once. `useApp.side` is the side in view. `A.openTogether` builds the designs one after another, because one build of everything could meet the kernel's 60 s limit.
- Names and text: a list of names makes a set with one cutter and one handle (W-32), ten open fonts are bundled (docs/FONT_LICENSES.md), and the text page was redrawn. The thin-letter check ignores sharp corners (`cornerTips`); the picture check still counts them.
- More sizes (W-33): `state/setSizes.ts` makes the artwork again for each size, `commands.addSetSizes` adds the sets. Pieces, like letters, no longer count sharp corners as thin (`thinLines`, `crowdedGaps` in contours); the check while importing a picture still does. Inches, lining up and the flat view are on main (PR 97).
- Workspaces (W-61): the document store holds one design; `state/tabs.ts` parks the others in memory (`docStore.park`/`resume`) and reads them from My designs after a reload. Anything that replaces the open design must call `roomForDesign()` right before the load, in the same step. `setAppTab` alone does not change the row: use `goToTab` (ui/AppTabs) or `enterWorkspace`. An action that waits (for the kernel, a trace) before it changes the design asks `staysHere(label)` first, so it never lands in another tab. A cut piece is an `intersect` group of the part and a box, marked with `cut` (schema 18, `isPiece`): it is deleted, copied and put back together (`commands.ungroup`) as a whole, simple lists show it as one part, and a cookie set with a cut part refuses changes until it is back together.
- Cutting the picture by hand (W-09): `contours/slice.ts`, `slicePieces`/`erasePieces` in `state/designOps.ts`, tools in `ui/ArtworkView.tsx`. Parts of a cut touch exactly: `mergeOverlaps` (`contours/seams.ts`) joins touching pieces of one depth before drafting, and `stepBack` keeps touching pieces of different depths `depthStepGapMm` apart. A test of an edit that leaves pieces touching must compare volume and the STL's edges, not only errors.
- PR 93 (draft): save button for the two-nozzle X2D stamp. Do not merge without the owner's OK: it relaxes the 2026-12-12 decision that unverified exports are geometry-only.

**Session 2026-12-15 (Claude, lead), redesign merged** — main at `74b86de`, CI green (run 49676295734).

- PR 86 brought in the whole redesign (W-15 to W-18, W-20a, W-20b, W-21), pick up and snap (W-17), the filament library (W-22), the feature comparison and the copied set fix (W-30). "Will it cut?" (W-29) is PR 90.
- CI now runs the browser tests on three machines (about 15 minutes) and keeps the page record of a failed test for 7 days. Its Linux font is wider than Segoe UI: put `Verdana` first in `apps/web/src/styles.css` for a moment to see the same layout here, and never commit that.
- The production build check (`playwright.preview.config.ts`) needs `charm-studio:mode` = full in its storage state, like the development config. Run it before a push that changes what a first visit shows.
- Next: C2 (every way to start, through to saved files sliced in Bambu Studio), the two-nozzle stamp button on the simple Export page, W-28 drawings once Codex has quota (Fri 18 Dec, 8:37 PM).
- C3 printed (owner, 2026-12-15): receiver 3 (tight) fits best; without glue it becomes much easier to undo after a couple of turns, with no wobble; with glue it holds well. The owner wants a joint that lasts without glue (studied in PR 92). The standard still has its hold and its present default fit.

**Session 2026-12-15 (Claude, side session), W-22 filament library** — branch `claude/w22-filaments-bf98ae`.

- Every Bambu Lab filament (51) and the owner's ten other brands (318 products, 2,979 colours) with the source of their print settings. Refresh: `tools/catalog/extract-bambu.ts`, then `extract-vendors.ts` with a folder of source checkouts; add a brand with its id in `OFFERED` (`vendor-sources.ts`); `report.ts` prints the table by brand; `tools/bambu/check-filaments.ts` opens and slices samples.
- Open for the owner or lead: the standard cookie set (R23.5, P1) saves shapes only, so a filament chosen for it does not reach the file. The picker is on the Filaments tab, which the simple printing page (W-16d) does not show yet. eSUN publishes its own Bambu Lab presets (esun3d.com/parameters-download), but its site refuses automated downloads and its terms do not allow copying; with eSUN's permission they would replace the general settings of its 35 products.

**Session 2026-12-15 (Claude, lead), consolidation** — the owner decided that one lead session runs everything (DECISIONS 2026-12-15). The "Cookie Cutter feature development" session handed over and was archived; this lead session now also owns the photo redraw (`ai/redrawServer`, `ai/redrawPrompt`, `ui/RedrawPhoto.tsx`), the cookie speed work and the line tools.

- Merged today: redesign S1–S6 (#52, #58, #60, #62, #63, #65); set switches on an existing set (#69, `commands.setSetParts`, handle `stampId`); redraw near-joins (#61); sketch-drag race (#64); redraw test deadline (#66); move speed, draft-clamp reuse (#67); duplicate-name limit (#68); Join/Close lines (#70). In flight: #71 line point editing and split, #72 outlines of selected 2D pieces in 3D (first part of W-06), W-09 Cut tool (`claude/w09-cut`, `state/lineCut.ts`, 2D view and 3D stamp). Closed as superseded: #2, #4, #13, #15, #42. PR #9 (Codex multilevel engine) stays open as the source for the relief port.
- Measured (Chrome, jumpsuit): shapes added in 0.8–1.3 s, text 1.2–2.4 s (up to 2.6 s beside the jumpsuit), height edits 0.5–0.65 s, move 1.43 → 1.06 s; jumpsuit acceptance 18/18; picture import 11.9 s (target < 15 s).
- Export validation (`tools/validate/run.mjs`): geometry 89/89; Bambu Studio sliced every export with layers at 2.5, 4 and 7 mm, 78 passed and 6 failed, all six because Bambu resets `filament_prime_volume` from 30 to 45. Catalog check: 28 items fail because the installed Bambu profiles (02.09.00.74) are older than the catalog's (02.09.00.89); the owner should update Bambu Studio, then rerun. Recorded in `docs/changes/2026-12-15-claude-line-repair.md`.
- Merge script: its resolver ignored conflict markers in every `.md` file, so a marker reached main in WORKSPACE_REDESIGN (removed on `claude/w09-cut`); it now refuses any leftover marker.
- Worker sessions next (independent files): W-10 artwork pieces in the object list, W-11 custom shape library; W-06 continues from #72.

## Next actions (2026-12-15, consolidated)

1. Land W-09 slice 1 after #71 and #72 (overlap in ArtworkView, DesignPieces, workspace.css, artwork.spec, ViewportPanel, render viewport).
2. `tools/test-charm-mcp.mjs` redraw race: wait for either a "Round" status or the finished "Checked against the photo" line.
3. Import speed (thickening algorithm is the bottleneck); move still ~1.06 s (the moved piece's own escalation rounds, ~80 ms × 4).
4. Trim and extend line tools; assistant import-settings ops.
5. Sub-0.5 mm detail rule needs an owner decision on a standard rule; physical test print by the owner.
6. Housekeeping: about 25 stale worktrees; an old stash on `codex/charm-r23-p1` ("Paused Charm region editor drafts") belongs to that branch's owner, not to be dropped without review.

**Session 2026-12-15 (Claude, lead), redesign W-13/W-14 and owner requests** — main at `30eda8a`, CI green (run 49510067896).

- Merged: #38 (W-14 right-click menu), #40 (W-13 slice 3, replace a picture in place, `commands.replaceStampArtwork`), #48 (`openImport(preset)` in `state/pages.ts`), #50 (smooth 2D outline), #52 (W-14 slice 1: part card `ui/SetCard.tsx`, folded technical sections via `Section` `defaultOpen`/`hint`, one Cookie Cutter Studio entry with shared `ui/StudioTabs.tsx`), #53 (cutter, handle and twist-lock toggles `ui/SetParts.tsx`; `HandleMount` 'lock' | 'pin' | 'none' in `document/src/stamp.ts`; no handle = no recess; lock off = R23.3-P1 pin handle). The peer session merged #51: record changes in `docs/changes/<date>-<branch>.md`, not CHANGELOG/TEST_RESULTS.
- Owner 2026-12-15: "the UI still looks rough"; one studio entry, not three create cards; toggles for handle (off = no recess), cutter, and a lock sub-toggle; photo conversion always through the image model, never a hand redraw; goal: no back-and-forth with AI over the image.
- Redraw check loop (redraw, read-only codex vision check returning `{elements, extra, pass, fixes}`, redraw with fixes, up to 3 rounds) trialled on the owner's pram: mismatches 6 → 6 → 3. Owned by the peer session "Cookie Cutter feature development" (redrawServer, redrawPrompt), to follow its redraw PR. Hard fails vs soft style notes; import gaps under the minimum count as hard fails.
- Landing: land from a separate landing worktree (detached checkout, push `HEAD:refs/heads/<branch>`, waits for the CI run of the exact commit). A branch open in another worktree cannot be checked out there; GitHub cancels main runs superseded by a newer merge (not a failure).
- Next (redesign slices, before W-06..W-12): S2 left panel by task and one "+ New" menu; S3 grouped tool rail; S4 print controls out of the design view; S5 visual system across pages; S6 object-list menu and keys. Also: the same toggles on an existing set's card (add or remove a handle or cutter after creation); Codex re-review of the WS-04 fixes (not done).

**Session 2026-12-14 (Claude, lead), workspace redesign directive** — branch `claude/workspace-redesign` (own worktree, own dev port). Record: [WORKSPACE_REDESIGN](../management/WORKSPACE_REDESIGN.md).

- Done: W-01 to W-04 (shell, themes, 2D artwork view, split view, shared piece selection, shape drops onto the artwork base), Codex reviews WS-01 (REVISE, 12 findings) and WS-02 (REVISE, 8 findings) addressed, results in TEST_RESULTS. The WS-02 fixes (third commit) are not yet reviewed; PR #28 waits on the owner.
- PR #28 (W-01 to W-04) merged to main 2026-12-15 UTC on green CI. W-05 (one piece editor on the shared selection, text and picture drops, jumpsuit in the 2D view) is on `claude/w05-piece-editor`, which also carries the pieces-editor branch through `c467dba`; results in TEST_RESULTS.
- Owner 2026-12-14: the redesign must be a complete overhaul with a seamless flow. Roadmap gained W-13 (flow), W-14 (inspector, rail, right-click menu), W-15 (visual system); W-13 design in WORKSPACE_REDESIGN §5b; **slice 1 built** on `claude/w13-flow` (flow bar `state/flow.ts` + `ui/FlowBar.tsx`; Cookie Studio, picture import and text editor are pages via `.modal-backdrop.page`). Codex WS-03 returned REVISE (11 findings); fixed except compact narrow layout, fixes not re-reviewed. Page rule: open pages only through `openPage` in `state/pages.ts`; the workspace behind a page is inert and takes no keys. Slice 2 built on `claude/w13-slice2` (export and printer pages, flow bar toggle `flowOpen`, Check issues lead to the part). Slice 3 (replace a set's picture in place) waits for PR #33, which changes `ImportArtwork.tsx`; it needs a new document command to replace a stamp's artwork (none exists; text sets already edit in place). W-14 started on `claude/w14-context-menu`: right-click menu (`ui/ContextMenu.tsx`, `showMenu`) in the 3D and 2D views. Next in W-14: menus in the object list, selection-driven inspector, grouped tool rail. Then W-06 onward. Stamp rebuild after an edit is still 5 to 10 s on the jumpsuit.
- Rule added: the surface used last owns the object keys (`keysTo` in `state/workspace.ts`; `objectsChosen` in `actions.setSelection`, `showStamp` in `state/artwork.ts`). Details in WORKSPACE_REDESIGN §7.

**Session 2026-12-14 (Claude, lead), cookie directive** — branch `claude/compassionate-fermat-ugoogk` (PR #23). Owner made cookie cutter production readiness the top priority, approved PR #9's relief model as the editor foundation, and asked for Chrome-first browser testing.

## Done

- Audit and backlog: [COOKIE_PRODUCTION_PLAN](../management/COOKIE_PRODUCTION_PLAN.md).
- Merged to main: PR #21 (CX-06, 65 mm footprint + lead accuracy follow-up), PR #22 (CX-07 accuracy baseline), PR #24 (lead fix: Open race in `advanced.spec.ts`, main green again).
- PR #23 (lead branch, includes main): path ops (`contours/src/paths.ts`); schema 14 design per stamp (`document/src/design.ts`); stamps built per piece height (`contours/src/design.ts`, `debossStamp` `detailHeights`); "Artwork pieces" section (`ui/DesignPieces.tsx`, `state/design.ts`): make editable, per-piece and multi-select height, leave out, delete, fill holes; Chrome is the default Playwright/CI browser. Chrome e2e cookie/import/app 29/29, unit 529/529.

## State 2026-12-15 (late, Claude lead, cookie directive)

- Merged to main today: #33 (leave out sub-0.5 mm parts at import), #35 (move speed: clamp near-ray bounds, face triangle cache), #36 (assistant `edit_design` ops, mirror, outline, booleans; designContract.ts/designCommands.ts), #37 (CX-13 thicken speed, jumpsuit 5.93 to 4.70 s), #39 (seat cache: seat built once at the origin and translated; typed-text external store), #41 (custom shape library `state/shapeLibrary.ts`; printability notice in the pieces panel: thicken / leave out thin parts, in the contour worker; assistant `thicken_thin`, `remove_thin`). #43 (CX-14 numeric cut points and length readout) merging on green.
- Chrome jumpsuit: height edit 0.43-0.47 s, move 0.94-1.19 s, 2D drag of a piece 0.9 s, add picture 0.65 s; import still 11.9 s total (target 3 s).
- The 2D view (redesign) already has drag, box select, handles, zoom and pan, tested in `artwork.spec.ts`; the small panel map (3D view, cutting) has none.
- CI flake `assistant.spec.ts:48`: CI printed model "" with the request kept; only the provider select clears the model, and nothing found remounts PartTools/Assistant during evaluation (the assistant `<details>` stayed open), so the cause is unproven. The test retypes until Send enables (on #43). Not reproducible locally (24/24).
- The assistant has never made a live model call; all tests use canned answers.

## In flight (updated 2026-12-15)

- Redraw with ChatGPT on main: PR 54 panel, PR 56 check loop, PR 57 gap measurement, PR 59 several cookies per request, PR 61 near-joins as notes (re-measured: pram 0, sleigh 0, plaque 3 real ring gaps). Pairing kept (PR 49). The redesign session owns RedrawPhoto.tsx for its S5 restyle.
- Flaky `e2e/advanced.spec.ts` rectangle-corner test (two symptoms: 4 DOF left; dialog open after Save). Fixed in PR 64: drag read from a ref, Save disabled and status "Moving a point…" until the last solve commits. 15/15 locally; watch CI for recurrence.

- PR #29 (workspace W-05, includes the whole pieces-editor branch) merged; PR #30 closed as included.
- Branch `claude/edit-speed`: per-piece draft cache, incremental draft repair, cutter keyed on the backing outline, faster mesh edges. Same geometry bit for bit; Chrome height edit 0.7 s, move 1.3-1.6 s.
- CX-13 (import speed) brief at `~/.charm-agents/tasks/cx-13.txt`, worktree `../Charm-Studio-cx13`: dispatch refused (account 1 held by the redesign session's WS-03; account 2 at its weekly gate), so the lead does it.

- Merged to main: PR #25, #26 (CX-10), #27 (CX-09).
- Lead branch `claude/compassionate-fermat-ugoogk` (PR to main opened at session end) carries: the pieces editor, Make lines and Cut part, WASM-fault kernel restart, located overlap errors, CX-12 (seat.ts, draft reuse, memory), CX-09 r2 (thickened line art), the faceted STL/3MF export with polyMesh fixes, and the passing jumpsuit acceptance test.
- CX-11 (assistant.spec CI flake) still queued, unassigned.
- Codex account 2 at its 95 % weekly gate until 18 Dec.

## Next actions

0. (2026-12-15 late) In order: live model run of the jumpsuit steps through the assistant; assistant can add text and adjust import settings; import speed (thickening algorithm); line-art redraft rounds on moves (~570 ms of a move); text features (curved text, per-letter positions); cause of the CI-only empty Model field.
1. Import speed: the outline shows at 0.9 s, the finished result at 11.9 s (two thickenings of 4.4-5 s for the size solve). Needs a faster thickening algorithm (growth steps redo booleans on the whole drawing); exactness-preserving crops gave nothing and rounded crops changed results (TEST_RESULTS 2026-12-15).
2. Moves near large regions (1.3-1.6 s): the redo margin rounds redraft the whole region.
3. Sub-0.5 mm details: an opt-in "Leave them out" was added (PR, branch `claude/remove-thin`). Kept off by default because it removes artwork; on the jumpsuit it also opens 13 rings. A finer option would be to widen a thin ring section by narrowing its gap locally, but the standard has no rule for that.
4. Editor: zoom on the design map and numeric cut points; box selection; trim, extend and join in the UI; viewport highlight of selected pieces.

## Open questions for the owner

None.
