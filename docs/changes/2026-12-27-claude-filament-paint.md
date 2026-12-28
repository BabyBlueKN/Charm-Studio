## Changelog

### 2026-12-27 - Paint with filaments in the 3D Splitter

- "Paint with filaments" in the tool bar, before and after a split: every colour gets a real filament, out of all there are or out of one's own, and "Paint with these filaments" shows the model as it will be printed, solid areas without shades in between. "Original" and "As printed" switch between the two, together and apart, also in the six small pictures. Silk, matte and see-through look different.
- All filaments: the best match and three more, with brand, name and how near in words ("very close", "a bit darker"). "Prefer Bambu" puts a Bambu filament first while it is reasonably near, and shows a much nearer one of another brand beside it. PLA comes first.
- My filaments: "Match automatically" takes the nearest one of the inventory. What has nothing near enough is marked "Not in your filaments", with the nearest one at home, and is on the buying list, with grams once they are known. A roll that will not last says so. Colours that end up on one filament are said in one line.
- By hand: a part, an area of one colour, a brush that stays inside the lines, or a stripe, with any filament. Each step can be undone. Automatic matching never changes what was painted by hand; "Start again" lets go of it.
- "Use one fewer" joins the two filaments that are hardest to tell apart, and shows which.
- One choice for the whole app: the Print tab, the assembly sheet, the assistant and the saved project use what is chosen here, and the other way round. Paint goes along through later cuts, with the support that is joined to a part, and is kept with the design. Older splits open as before.
- On a phone in the computer layout the 3D Splitter has the model above and the panel below, instead of one over the other.

## Test results

### 2026-12-27 - Paint with filaments

- Unit tests of the Splitter, the filaments and the Print tab after merging `claude/filaments-next` (dfe1c1b6): 661 passed. Four tests and one file failed: `worker.body`, `worker.claws`, `worker.shell`, `worker.sizes` and `worker` (`api.ways` and `api.links` answer later than the tests expect). `worker.claws` and `worker` were run on dfe1c1b6 without this change too and fail there in the same way; the other three stop at the same call and were not run there.
