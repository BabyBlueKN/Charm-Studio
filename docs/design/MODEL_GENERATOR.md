# 3D generator (W-74)

Status 2026-12-27: planned, nothing built. Owner's request of 2026-12-27. Starts after the 3D Splitter's accuracy work, because the generator hands its result to the same repair, colour and splitting tools.

## Goal

Give sample pictures, dimensions and a few wishes; get back an accurate, coloured 3D model, once whole and once split and ready to print, with as little work by hand as possible.

## Place in the app

A category of its own in the one 3D workspace, **Generate** (owner, 2026-12-28; before: a main tab; see ONE_3D_EDITOR.md). It is a different job from editing: pictures go in, a model comes out. The result opens in the 3D Editor or the 3D Splitter with one click, on the shared 3D object (one file, no copies).

## What the person does

1. Drops in one or more pictures and says which side each shows, if known.
2. Gives the size: the height (and to where it is measured, such as the top of the hair without a crown) and any other size that matters.
3. Writes wishes in plain words: leave a part out, make parts one colour, add a text, flat bottom, small gaps between parts that touch.
4. Picks a mode, a printer and the most it may cost.
5. Presses Generate. After that no question is asked unless the limit would be passed or a picture cannot be understood.

## Modes

| Mode | What does the work | Good at | Limits known today |
|---|---|---|---|
| Free models | TRELLIS, TRELLIS.2, TripoSG and others, on RunPod or on this computer | whole figures, low cost | TRELLIS.2 states 24 GB of graphics memory, so an 8 GB card cannot run it: RunPod is the default, "this computer" is offered only for models that fit |
| AI builds it | Claude, GPT or Gemini writes the construction and Blender carries it out | exact, simple and even shapes: skirts, bands, crowns, bases, buttons, text, true dimensions | faces, hair and hands come out poorly; not a substitute for the other modes on whole figures |
| Paid service | Meshy, Tripo | clean colours and faces | costs credits; pictures leave the computer; terms per plan |
| Combined | all chosen ones at the same time, then the best parts of each | best quality | the longest and dearest; the hardest to build |

What exists already: `workers/image-to-3d` makes a coloured model from a picture on RunPod and lays the picture's own colours onto it, with extra views; measurements are in `docs/research/IMAGE_TO_3D.md`. Meshy can be driven by its own command line tool with the owner's sign-in.

## Steps of a run

1. **Look.** AI describes the figure: parts, colours, pose, what each picture shows, what is hidden, what contradicts itself. The wishes are turned into a short list that the result is checked against.
2. **Prepare the pictures.** Only if needed: clean, sharp pictures of front, back, left and right in the same pose and colours, wishes carried out. They are compared with each other and with the original; a view that does not fit is made again or left out (views that do not agree made models worse in earlier tests).
3. **Generate.** Every chosen service starts at the same time. One that fails or takes too long does not stop the others.
4. **Bring to one form.** Same size, same direction, standing on the ground, at the wanted height; triangles reduced without losing detail; closed; colours cleaned to few and even ones.
5. **Judge.** Every model is drawn from the same sides as the pictures and compared: outline, colours, face, hands, holes, thin places. Scores for the whole and for each natural part.
6. **Combine** (combined mode). The best version of each part is taken, for example the head from one and the dress from another. They are cut at the same natural seam, fitted in size and direction, and joined smoothly in Blender. A figure that is split anyway does not need them fused: the parts only need joints that fit.
7. **Two results.** Whole: closed, repaired, painted. Split: cut, connectors by printed size, colours by part, plates for the printer, following the Splitter's accuracy rules.
8. **Check and report.** Pictures beside the original from four sides, the list of wishes with done or not done, anything the app is not sure about, and the receipt.

## Receipt

Shown before (estimate and limit) and after (measured), and kept with the design:

- AI: time used, and which one
- RunPod: minutes, graphics card, price per hour, dollars
- Paid services: credits, and dollars where the plan gives a price
- This computer: minutes
- Total money, and time from start to finish

Only measured or billed figures. Where a service does not tell the price, the receipt says so. AI used through a subscription is given as time, not as money.

## Money, privacy, rights

- One approval before the run: services, highest price and what is sent where. The run stops before the limit, never after it. Rented computers are removed at the end, with a second stop that does not depend on our code.
- Pictures go only to the services that were chosen. "This computer only" is a true setting.
- No keys in the app or the repository; sign-ins stay with each service's own tool.
- Licences are checked for each model and shown: some are for personal use only, some not for every country.
- The person needs the right to use the pictures.

## Order of building

| Step | What | Done when |
|---|---|---|
| a | Pictures, sizes and wishes in; look and prepare; one service; whole model; receipt | a new picture becomes a painted model at the right height with one click and one approval |
| b | Repair, colours and split at the end by themselves | the split result passes the Splitter's accuracy rules without work by hand |
| c | Several services at once, side by side, judged automatically | the automatic choice agrees with the owner's in at least 8 of 10 cases |
| d | AI builds simple parts and exact shapes with Blender | bands, skirts, bases and text come out even and in size |
| e | Combine the best parts | a combined figure is judged better than the best single one, and its seams do not show |
| f | Fully hands-off, models on this computer, learning from what the owner keeps | a figure runs from picture to print files without a question |

## Risks

- A single picture does not show the back: what is invented has to be said.
- Models of different services differ in pose and proportion; step e may work only for some parts. It comes late for this reason, and steps a to d are useful without it.
- Accurate dimensions hold for the sizes that are given; all others follow from the picture.
- Services change prices and terms; they are read when a run starts.
