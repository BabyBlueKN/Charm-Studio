# 3D generator (W-74)

Status 2026-12-29: step a, and of step b what needs no real run, are built and tested against a stand-in for the rented computer; no real run has been made with it. Owner's request of 2026-12-27.

## What there is (2026-12-29)

`apps/web/src/generate/`. `Generate` (in `GeneratePage.tsx`) is the whole page without a frame, for the category "Generate" of the one 3D workspace; until then it opens from "Make a 3D model from pictures" on the start pages.

- **A service is one file** (`Service` in `types.ts`): what it needs, which sides it takes, who gets the pictures, what it usually costs, its licence, its steps, and how to wait for its computer, make the model and end what costs money. It is added to the list in `services.ts`. There are two: `ownComputer.ts` (our worker on RunPod) and `ownFile` (a model that is there already).
- **A run** (`run.ts`) is a list of steps: check the pictures, carry out the wishes in them, get the graphics computer, make the model, remove the computer, bring to one form. It is stored in the browser with its pictures after each step (the newest 20, and beside them every run with a computer that may be on, or with a model that is paid for and in no list yet: `mustStay`), so it can be stopped, closed and taken up again. A stop, a fault or the limit removes the computer first. Only when the computer does not answer, or the model cannot be stored here, it is kept, so that the same model can be fetched later. Single lost requests are asked again; a picture sent twice makes one model (`key`). A finished model that nobody has fetched yet is held 45 seconds longer at the limit, by the page and by the gateway (`finishedReserveSeconds`, `HOLD`): the page tells the limit 90 seconds early, so this is still below it. The file of the model goes only after it is noted that the model is in Your 3D models.
- **"Removed" is said only after RunPod said yes** (`/remove` answers with it). Else the run warns that a computer may still be running, until RunPod says yes or the person has looked and presses "It is gone". A computer that should be gone and is not known to be is asked to go again and again, also after the app was opened anew (`mustEnd`), and the page says so in red until it is confirmed. An earlier computer that does not answer is named in the same way before another one is asked for.
- **A computer that is on is always shown as on**, whichever run it belongs to and whatever way that ended. A run looks for one from its first step (`look` of a `Service`), and `store.ts` does so while none goes on: as long as the page is open, or a run of the last day may have asked for one. It is also named while a model from a file is made, and on the other faces of the page while a run works with it. No question of the page counts as use, so an idle computer still removes itself. A cost that is not known is written "not known", and the sum of the receipt is never $0.00 while a computer may be on (`totalOf`). A stored text never says that there is none.
- **One window works on a run** (Web Locks); another window of the app only shows it.
- **Nobody but the owner's assistant can start a computer.** The page gives a text to copy; Claude Code or Codex names the price, waits for the yes and connects the computer (`docs/research/IMAGE_TO_3D.md`). The page says what the app cannot check: which price was named, and that the owner said yes. The app's server on the PC (`generateServer.ts`) uses it, and the page never sees its address or token. So it works on the owner's PC only; opening a finished model works everywhere.
- **The limit is kept three times**: by the page, by the gateway on the computer (`/until`, told as soon as it answers), and by `stopAt` at RunPod. A run that goes on gets only what is left of its amount; a computer that is gone since nobody knows when counts with the most it can have cost: until now, or until `stopAt`, also when it never answered ("at most" on the receipt). What somebody has seen to be gone leaves its run a word on the PC until that run has counted it, so also a computer that ran while the page was closed is paid from the amount; one that was never connected counts as nothing only when somebody says that it never started. If nobody knows its price, or a run of before says only "at least", a new amount is asked for first. The gateway's limit only moves earlier, unless the person has named a new amount.
- **Each rental has a record of its own on the PC**, written before the computer is created, under a name that it also has at RunPod. So a lost answer is found again, and removing one computer never touches the record of another.
- **Only the run that a computer was rented for uses it, tells it a limit and removes it.** The request carries the number of the run (`--for`) and the record keeps it, so a phone and a PC never take each other's computer. Another run waits until that one is gone. A computer of a run before on the same device goes over to the next run (`give`), whose number the record then has. One without a number is only shown; the person can remove any.
- **The pictures are checked before anything is rented** (can be switched off). ChatGPT, over the owner's own Codex, says which side each picture really shows, whether the whole figure is in it and whether it is one figure, and names its parts with their colors. If something is wrong the run stops there, having cost nothing, and the person gives other pictures or goes on with these. A left side that may be the right one is only mentioned, as that is easily mixed up. If nobody can look, the run goes on and says so. The parts are looked for again on the finished model. No real picture has been checked this way yet; the tests play the answers.
- **Wishes**: Codex draws the pictures again and compares them with the originals; pictures that show another figure are not used. Without Codex, or if the person prefers, the wishes stay a list to check by hand.
- **One form**: the tools of "Get your model ready", as one step that can be undone, and then "Split it for me".
- **After the model is open** (step b): the parts for printing are proposed, as "Split it for me" does, and nothing is cut before a look at them. ChatGPT looks at four pictures of the finished model beside those it was made from, and says which wishes can be seen on it and what differs. If either fails, the model stays open and the run can go on without it.
- **One size is given**: height, width or depth. The others follow from the shape; nothing is stretched. A model that would be too tall for the app is made smaller, and that is said.
- **Not yet**: the parts are not cut by themselves. Whether a real generated model passes the Splitter's accuracy rules without work by hand, which is when step b is done, needs real runs.
- To look at it without cost: `node tools/fixtures/image-to-3d-stand-in.mjs <model.glb> <settings.json>`, then start the app with `CHARM_I23D_SETTINGS` set to that file.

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
