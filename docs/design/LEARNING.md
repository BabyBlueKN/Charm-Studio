# Learning from use (W-72)

Status: **proposal of the lead, asked for by the owner on 2026-12-24**: "I would like to incorporate machine learning throughout the software so it gets better and smarter as I use it instead of relying on a set of static rules". Step a is built (2026-12-24). Of b, c, e, f and g the learners, the record they share and the question after a print are built (2026-12-26); of the other tabs only Print and the Splitter call them. The fuller answer after a print, the gap from prints, real minutes and grams, and the hints on Print are built (2026-12-29, last section but one). h is not started.

## What it means

Today the app decides by fixed rules and start values. When the person moves a slider, drags a seam or picks another filament, that says the rule was not right for them, and the app forgets it. It should keep that and propose better the next time.

## Rules for everything that learns

1. **It proposes, the person decides.** A learned value never changes a shape by itself: it is offered ("Suggested: 1.2 mm, smooth 25 %") and used after one press. Only after "Always" it is used without asking, shown as learned, with one tap back to the usual value.
2. **On the person's own devices.** Nothing is sent anywhere, no account, no key. Kept like My filaments: in the browser, and in the folder on the person's computer where that is on.
3. **It can be seen and forgotten.** One page, "What I learned", lists it in plain words; each line and all of it can be removed.
4. **It never changes the standard** for cookie cutters, stamps, handles and locks (`reference/charm-cookie-cutter/CURRENT_STANDARD.md`), a design that is already made, or a default for others. Limits for a safe print stay fixed rules.
5. **It has to be better than the rule.** Each part is tried on kept decisions that it has not seen: fewer corrections, or closer to what was measured. If it is not better, the rule stays.
6. **The same input gives the same result** until the person has decided something new, so that a design can be made again.

## Little data

One person makes tens of decisions of a kind, not millions. So most parts start with methods that learn from few examples: a running estimate that begins at today's value and moves with each decision, the most similar earlier case, a ranking of proposals by what was accepted. Large trained models are only for reading pictures and shapes, ready-made, with a licence that fits, and run on the person's computer.

## Order

| Step | What learns | From what | Better means |
|---|---|---|---|
| a | **Keeping the decisions**: one small local record that all others use, with the page "What I learned" | Proposal, what the person made of it, and the situation (size, material, printer) | Nothing is lost; can be read and removed |
| b | **Connector fit** for each printer, nozzle and filament (with W-70b) | The fit test, and "too tight / fits / too loose" after a print | Fewer parts that do not fit |
| c | **Minutes and grams** (with the Inventory, W-71) | What was estimated against what a print really took | Smaller error |
| d | **Lines from pictures**: thickness, smoothing, border, small details | The sliders and repairs after an import, for pictures of the same kind | Fewer changes after an import |
| e | **Where to cut a figure**: which seams are proposed first, where dots go, which connector and size | Accepted, moved, removed and redrawn seams | Fewer corrections in each figure |
| f | **Colours**: which filament stands for which colour | The filaments chosen for the colours of a model | The first proposal is taken more often |
| g | **How it printed**: one question after a print, with a photo if wanted | The answer, the settings and the findings before the print | Warnings that are right more often, and fewer that are not needed |
| h | **Trial: parts of a figure by a trained model** on the person's computer (head, arm, eye, belly) | Ready-made models, tested on real figures | Better first cuts than by colour and shape alone |

a comes first, as every week without it is a week of decisions lost. b and c follow, as their sources are being built. h is a trial with a yes or no at the end.

## Step a as built

**The record** (`packages/learning/src/record.ts`). One entry: `about` (the kind of decision), `of` (a code for the design and part; the same one again replaces its entry), `when`, `app` (version), `situation` (a few numbers and code words), `usual` (what the fixed rule gives), `proposed`, `kept`. Words are lower-case codes without spaces or dots, so names, file names and typed texts are refused. At most 200 of a kind, 1000 in all and 400,000 characters, the oldest out first; an entry that cannot be read is used for nothing but stays stored, here and in the shared file, and the page says how many there are; a record written by a newer app is not touched. It is stored in this browser under `charm-studio:learning` (`state/learning.ts`).

**What is a decision**: the value when the design is saved as a file, exported (STL, STEP), or taken to "Save for printing" or the Print tab. Not a move of a slider, not closing a design or going to another tab. A change that is still being worked out is waited for.

**The learner** (`estimate.ts`). The mean of what was set, with odd values brought in, drawn to the rule, which counts as 4 decisions. A proposal that was left alone counts a quarter and never pushes a set value out of the newest 20, so the app does not confirm itself. Only the same situation counts once there are 4 decisions in it. Each decision is guessed from those before it; the learned value is used from 3 decisions on and only while these guesses are nearer than the rule.

**The first use** (`state/pictureLines.ts`): Line thickness and Smooth lines after a picture import in Cookie Cutter. The set stays as it was imported; one line under the sliders offers the learned values, with Use and Always. Use changes the lines in one undo step. Always also does that for the next pictures, for each of the two settings on its own, until "Ask first" or Forget under What I learned. That choice is kept in this browser only (`charm-studio:learning-always`) and not in the shared record, so nothing that comes from outside can switch it on. An older app kept values its slider cannot have (lines of 0.4 mm): they stay and are never offered, and none is kept anew. The lines go only onto the same picture in the design as it was when they were measured, and "Always" is asked again right before the change: after "Ask first" they are offered instead. The fixed rule for the thickness is what the import gave for that picture. Safeguards: at least 0.5 mm; every line gets the same change, and a thickness that fewer than 95 % of the lines can follow comes back towards the usual one; nothing when more pieces would be too thin to print; back again when the finished stamp has a new warning (also after Use, which then says so); nothing when the person is at the sliders already.

**To do when the even lines (`claude/even-lines`) are on main.** There the import draws the lines of a picture anew with one pen (`packages/contours/src/pen.ts`), whose thickness is the least that prints. Then:
- The learned thickness goes in as the thickness of that pen: a value of its own beside `minFeatureWidthMm` (which stays the least) in `ArtworkSettings` (`ui/artworkImport.ts`), handed on in `trace` of `processArtwork`, to `ThickenOptions` in `contours/worker.ts` and to `penned` in `widen` (`thicken.ts`). `penned` makes room between lines, so all lines get it alike. Smooth lines likewise goes to `fair`.
- The set is then built once, with the learned lines: `startLines` no longer changes the stamp, it only starts to watch it. The import page can show "From your last 6 pictures" beside the picture before the set is made.
- What the import gives without learning is another value then, so the kind of decision gets a new name (`picture-line-width-2`): thicknesses kept on uneven lines are not mixed with it.
- Pictures that the pen does not draw (thick lines, photos, SVG files) keep the way of today.

## The folder, evidence and the next uses (2026-12-26)

**The folder on the computer.** The same record as one file, `what-i-learned.json`, beside `Filaments.csv`, through the host like My filaments (switch `CHARM_DESIGNS_LISTS`). Devices are joined by the newest entry for each `about` and `of`; what was said of one print counts as one, so one answer takes the place of another as a whole. Each shared entry has the device it was made on (a random name, `by`) and a number that only goes up there (`n`), and each device and the file know up to which number of every device they have seen everything (`seen`). An entry that one side has seen and does not have was removed there, so it goes on all; one it has not seen is new and stays, also after Forget all. Nothing has to be remembered of what was removed, and no clock decides it. At most 200 devices are known (a browser whose data was cleared is a new one). The ones that have entries always stay known, and each device itself; of the others the oldest go. With entries of more than 200 devices nothing is joined and nothing changed, and the page says that there are too many. Something removed could come back only from a device that was away while 200 others came. The switch stays with each device; one that is off sends only what was removed. Nothing is sent when the browser could not store that it shares. The record is version 2 once it has a source or is shared, and stays version 1 otherwise.

**Evidence** (`evidence.ts`). A text file, one fact as JSON on each line: `about`, `situation`, `usual` (the fixed rule), `turnedOut`, `from` (`print`, `slice`, `hand-made`), `source`. Only these kinds are taken, each field checked (`KINDS`): `print-minutes`, `print-grams`, `held-on-plate`, `print-surface`, `support-removal`, `connector-fit`, `parts-together`. Never the lines of a picture or filaments for colours, which only the app notes, so a file cannot change how a stamp starts. A real print counts 4, a sliced file and a cut by hand 2, a decision in the app 1. Refused, and said: a guess, a line without a source, a result that is not known, words that are no codes. `source` is needed but not kept, because it can hold names. `situation.case` is the model or print and has to be there, for facts without it could all be of one model: a guess is never tested on the case it learned from. Evidence files are private and never go into the repository.

**The page What I learned** says one sentence for each kind, and under "What it goes by" each entry with its source and Remove. "Bring in results" reads an evidence file.

**The question** (`inventory/HowItCameOut.tsx`) comes after Printed or Did not finish: came out well, moved or came loose (off the plate, from its support, or shifted near the top), support hard to remove, rough (and where), parts too tight, parts too loose. A photo is made small, kept in this browser only and removed with its entry, whichever device removed that. The code of a print comes from the design and when it was saved, so the phone and the computer answer about the same one. Undo takes the answer away too.

| Use | Learner | Used when |
|---|---|---|
| Hold on the plate (g) | `hold.ts`: from which height against the width it stands on (`lever`, as the plate warning of figures) the app warns, for each printer, filament, with and without a brim | Two prints that came loose where the usual rule (2.5 without a brim, 2.9 with one) said nothing make it stricter, to where that many had come loose. Prints that held never loosen it: after three, "Back to the usual warning" is offered. Never looser than the usual rule; cookie designs keep that |
| Minutes, grams (c) | `ratio.ts`: a factor for each printer, one, two or more colours, and version of the estimate | At least 3 models, 10 % less error on models it has not seen, better for most of them |
| Where to cut (e) | `parts.ts`: a vote over figures for each pair of parts | At least 3 figures agree, three quarters of all, and it guesses more unseen figures right than the plan |
| Colours (f) | `colour.ts`: the nearest colour of an earlier model | At least 3 models with such a colour, and for that colour more guessed right than by the rule |
| Fit (b) | `gap.ts`, see below | Two prints that say the same, two thirds of all that speak about it |

**Measured on 2026-12-26**, each model guessed from the others only. 99 plates of six figures that were already sliced; error is the typical distance from the slicer.

| | Fixed rule | Learned | Used |
|---|---|---|---|
| Grams, X2D, one colour | 19 % | 17 % | yes, x 1.11 |
| Grams, X2D, two colours | 23 % | 14 % | yes, x 1.18 |
| Grams, X2D, three or more | 38 % | 19 % | yes, x 1.26 |
| Minutes, X2D, one / two / more | 19 / 12 / 12 % | 20 / 13 / 13 % | no, the rule is as good |
| Grams with the new estimate of `claude/filaments-next` at 2f4c0149, one / two / more | 18 / 18 / 18 % | 17 / 12 / 12 % | no / x 1.13 / x 1.09 |
| Arms and head apart (3 figures with both) | 1 of 3 right | 3 of 3 | yes |
| Eyes and head, hair and head apart (6 figures each) | 6 of 6 | 6 of 6 | no, the plan does it already |
| Body and sleeves in one piece (3 figures) | 1 of 3 | 0 of 3 | no |

A factor belongs to one version of the estimate, so `estimate` is part of the situation: when the estimate gets better, the old factor is not used with it.

**What this does not show.** A sliced file is not a print: no real minutes or grams were measured. Three figures cut by one hand are few, and the names of the parts were matched by hand. The A1 has plates of one figure only. One part came loose, with 1 to 5 mm2 for each mm of height (which of two files was printed is not known); the limits of the Print tab (10 and 6) were chosen after that print and warn of it already, so it changes nothing and proves nothing. That measure, the first layer against the height (`grip`), was given up on 2026-12-27, as the warning goes by height against width since: what was kept in it stays and is used for nothing. Filaments on today's plates were mostly picked by the assistant, so they do not count as choices.

**What the other tabs call** (`apps/web/src/state/learnedUse.ts`): `holdLimitFor`, `notePrintFacts`, `estimateFactor`, `noteCut`, `cutHabits`, `noteColour`, `filamentFor`. Each gives the fixed rule while learning is off or not better.

## The answer after a print, and what it is used for (2026-12-29)

**What is known of a file** (`split/printFacts.ts`, `split/fileFacts.ts`) is noted when it is saved, under `charm-studio:print-facts` on this device only: printer, nozzle, layer height, what it was worked out to take, and of each part its name, height against width, brim, foot, filament, support, what it was laid for and its connectors. The list has a version (2) since then; the bare list from before is read as it is, and one of a newer app is left alone. A cookie design has only the printer, nozzle, layers and estimate.

**The answer.** One press is kept at once. After it "Which part was it?" can be pressed for one or more parts: then the entries are of those parts, each with a number behind the code of the print (`p-code-1`), and all of one print still count as one say and are replaced and undone together. Without a part only what all parts have in common is kept. Then "And the rest?": "Came out well" keeps for up to four other parts with support that they stood still, those that are the tallest for what they stand on, and "Something else happened" asks again for another part of the same print. "Came out well" is also kept as support that came off and connectors that fit, so that good prints speak too. No name goes into the record. All entries stay within its 8 facts, so its version stays and older apps read it. New kinds: `support-removal` (`easy`, `hard`) and `stood-still` (`firm`, `off-support`, `shifted`). The last one is not `held-on-plate`: a part can keep hold of the plate and still move higher up, so it says nothing about the limit of the plate warning.

| Use | Learner | Used when |
|---|---|---|
| Gap of a connector (b) | `gap.ts`: for one printer, nozzle, filament, kind of connector, standing or lying, from the gap of the fit test or the usual one, 0.05 mm at a time, at most 0.15 mm from there and within the range of the slider | Two prints say the same of this gap or one further off, and they are two thirds of all that speak about it. Offered beside the connector, never put in |
| Real minutes and grams (c) | `ratio.ts` as before, now with what the person typed. More than 5 times off is taken for a slip and not kept | As before. Offered on Print, counted in after one press for that printer (`print/byPrints.ts`), then it follows each print. Only figures worked out here, never those of the slicer |
| A part like one that came off (g) | `before.ts`: 0.9 of its height against width or more, held no better | One print is enough for a hint, unless as many like it held. Says what such a part held with |
| A part like one that moved higher up (g) | `before.ts`, `movedBefore`: 0.9 of its height against width or more, 0.7 of its height or more, the same maker of support (the slicer or ours) | One print is enough, unless as many stood still that are at least as much like it as the nearest one that moved (nearest by both sizes, each as a share). Each part of a print counts by itself here, and the print still as one. Says "Lay it lower", with a button where lying as with Simple is at least a fifth lower. The plate warning still speaks of these parts too, with its brim or foot: moving at the top says nothing of how well a part holds at the plate. Only the hint about parts that came off before leaves them out. A part that cannot stand (`riskOf`) is named by that warning alone, which then says what became of a part like it |
| Support that was hard to take off (g) | `before.ts` | More prints with this kind of support say hard than easy. Names the kind that came off well |

`printEstimateDefaults.version` says which way of working out the estimate is meant (4 since the estimate follows the real outline, 2026-12-29). It has to go up with every change of the estimate, or a factor learned from the old one is put on the new one.

A part with a joined foot, or a low one with a brim, no longer counts for the limit of the plate warning: it holds by that, not by its shape.

**The samples of the check before saving** (`rules.ts`, 2026-12-29): one answer of three (good, rough, failed) for each of ten samples, by printer and filament. The limit for a part on a tip only gets stricter by them. What each sample tests: PRINT_WORKSPACE.md, "The test of the limits".

The first real answers are two parts of one plate of the owner's on an X2D with tree support of the slicer (2026-12-28): one 99 mm tall on a thin tip shifted near the top, and one 23 mm tall on two tips came loose at the smaller one. Four others that stood on as little (20, 31, 40 and 65 mm tall) came out. Measured in the printed file, the plate warning names all six of them, before any answer. With the answers the hint names the two that moved and not the four. Height and foot alone do not tell why the one of 23 mm failed and the one of 31 mm did not. That plate was not saved by the app, so it is not asked about; the facts can be brought in as a file in Settings, What I learned.

**Which part is the most in danger** (`packages/bambu3mf/src/danger.ts`, shown by `print/InOrder.tsx`). Who is in danger is decided in one place: `riskOf` (safe.ts) and `holdOf` (hold.ts). The names are only put in order: parts like one that moved or came loose in a print of this person, then the tallest for its foot, then the one with the slimmest leg, then the rest. Two are named, the others are folded under "Also slim". A leg is a piece that starts in the air and grows by itself until it joins the rest, measured by its height against its width.

The measures do not tell the two that failed on the plate above from the four that came out. Measured in layers of 0.12 mm and squares of 0.3 mm: 10 and 9 places that start in the air against 5 to 17; the braided one is the tallest for its foot, the other one is fifth of six; 91 to 100 % of all six is not over the foot. The two slimmest legs are that of the one of 23 mm, which failed, and that of the one of 31 mm, which did not, and they change places with how finely one measures. So there is no limit from any of this, and the setting (`dangerDefaults`) was chosen for speed, not to fit. How three other plates came out is not known.

Therefore the measures are kept: with each saved figure, for each part (places in the air and their size, the slimmest leg, the share beside the foot, and `passes`: its layers, once for each other part that goes up together with it, as a slim part on a shared plate is touched more often), and with an answer as a kind of their own, `part-measures`, for the parts that were named and up to four that came out well. Nothing is worked out from them yet. "Print several files" has the same order, but asks no earlier answers and keeps no measures.

In a code word a plus is spelled out (`bambu-pla-tough-plus`). Until 2026-12-29 it was left out, so PLA Tough and PLA Tough+, and PLA Silk and PLA Silk+, were one filament. An answer kept before that about one with a plus now counts for the one without; nothing can tell them apart afterwards.

All numbers here (two prints, two thirds, 0.05 mm, 0.9, 0.7, a fifth, 5 times) are careful guesses. They were tried on made-up histories only. That lying lower helps is a guess too: neither part was printed again yet.

## Open

- Several parts at once: "Gap of the connectors" for a whole plan does not offer the gap from prints, only each connector does. With two filaments in a figure nothing is offered, as the app does not know which one a connector will be.
- Several files on one plate, and a figure shared by two printers, are not corrected by real minutes and grams on Print; what they took can be typed.
- The hint about support looks at the kind of support, not at the shape of the part.
- Pictures brought in on the phone page or in the 3D Editor are not learned from yet, and do not start at learned values.
- Phone and computer learn together only when the shared folder is on. Photos of prints stay on the device they were added on, each with the one answer it was added to: when another answer takes its place the photo goes, and Undo of that other answer does not bring it back. A photo from before answers had their own key goes to the answer that is there; one that belongs to none is kept unseen until its entry, its kind or everything is forgotten.
- An entry of the shared file that cannot be read cannot be removed by the app: after Forget all it is still in the file, and counted.
- Needs use: real minutes and grams of prints, answers about fit, more figures cut or corrected in the app, prints on the A1.
- An entry that was removed comes back when the same evidence file is brought in again.
