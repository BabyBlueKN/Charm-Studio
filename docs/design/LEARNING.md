# Learning from use (W-72)

Status: **proposal of the lead, asked for by the owner on 2026-12-24**: "I would like to incorporate machine learning throughout the software so it gets better and smarter as I use it instead of relying on a set of static rules". Step a is built (2026-12-24), the rest is not.

## What it means

Today the app decides by fixed rules and start values. When the person moves a slider, drags a seam or picks another filament, that says the rule was not right for them, and the app forgets it. It should keep that and propose better the next time.

## Rules for everything that learns

1. **It proposes, the person decides.** A learned value is shown as one ("From your last 6 pictures"), with one tap back to the usual value.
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

**The record** (`packages/learning/src/record.ts`). One entry: `about` (the kind of decision), `of` (a code for the design and part; the same one again replaces its entry), `when`, `app` (version), `situation` (a few numbers and code words), `usual` (what the fixed rule gives), `proposed`, `kept`. Words are lower-case codes without spaces or dots, so names, file names and typed texts are refused. At most 200 of a kind, 1000 in all and 400,000 characters, the oldest out first; broken entries are left out; a record written by a newer app is not touched. It is stored in this browser under `charm-studio:learning` (`state/learning.ts`).

**What is a decision**: the value when the design is saved as a file, exported (STL, STEP), or taken to "Save for printing" or the Print tab. Not a move of a slider, not closing a design or going to another tab. A change that is still being worked out is waited for.

**The learner** (`estimate.ts`). The mean of what was set, with odd values brought in, drawn to the rule, which counts as 4 decisions. A proposal that was left alone counts a quarter and never pushes a set value out of the newest 20, so the app does not confirm itself. Only the same situation counts once there are 4 decisions in it. Each decision is guessed from those before it; the learned value is used from 3 decisions on and only while these guesses are nearer than the rule.

**The first use** (`state/pictureLines.ts`): Line thickness and Smooth lines after a picture import in Cookie Cutter, in an undo step of its own after the set stands there. The fixed rule for the thickness is what the import gave for that picture. Safeguards: at least 0.5 mm; every line gets the same change, and a thickness that fewer than 95 % of the lines can follow comes back towards the usual one; nothing when more pieces would be too thin to print; back again when the finished stamp has a new warning; nothing when the person is at the sliders already.

**To do when the even lines (`claude/even-lines`) are on main.** There the import draws the lines of a picture anew with one pen (`packages/contours/src/pen.ts`), whose thickness is the least that prints. Then:
- The learned thickness goes in as the thickness of that pen: a value of its own beside `minFeatureWidthMm` (which stays the least) in `ArtworkSettings` (`ui/artworkImport.ts`), handed on in `trace` of `processArtwork`, to `ThickenOptions` in `contours/worker.ts` and to `penned` in `widen` (`thicken.ts`). `penned` makes room between lines, so all lines get it alike. Smooth lines likewise goes to `fair`.
- The set is then built once, with the learned lines: `startLines` no longer changes the stamp, it only starts to watch it. The import page can show "From your last 6 pictures" beside the picture before the set is made.
- What the import gives without learning is another value then, so the kind of decision gets a new name (`picture-line-width-2`): thicknesses kept on uneven lines are not mixed with it.
- Pictures that the pen does not draw (thick lines, photos, SVG files) keep the way of today.

**The folder on the computer (later, nothing built).** The record asks only for a `Store` that reads and writes a text, and every entry has `about`, `of` and `when`. The folder would hold the same text as one file, beside My filaments. Two devices are joined by taking the entries of both, the newest for each `about` and `of`, and then the limits. Forgetting has to reach the other device: the file then also needs when each kind was forgotten last, and older entries of it are dropped (a new version of the record). The switch stays with each device.

## Open

- Pictures brought in on the phone page or in the 3D Editor are not learned from yet, and do not start at learned values.
- Phone and computer learn together only when the shared folder is on.
