# Learning from use (W-72)

Status: **proposal of the lead, asked for by the owner on 2026-12-24**: "I would like to incorporate machine learning throughout the software so it gets better and smarter as I use it instead of relying on a set of static rules". Nothing is built yet.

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

## Open

- Which signs are real decisions: a slider moved back and forth is not one, a design saved or printed afterwards is.
- Phone and computer learn together only when the shared folder is on.
