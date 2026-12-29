# Short clips of the tools (W-77)

Owner, 2026-12-28: "it auto pop up a short video clip describing what each tool does."

**What one sees.** Point at a tool: beside its button a clip of a few seconds shows the tool at work, with its name and one line. The first time a tool is chosen its clip comes by itself; a tool with a window of its own shows it in the card "What to do". It stays close to the tools, inside the view of the model, and gets smaller before it goes anywhere else; the clip never lies on the tools or the model, cannot be pressed, and goes with the next press or key. The "?" at the end of the tools opens all of them, one at a time; that is the way on a phone. A switch there turns them off, and the small drawings are back. It is not in Settings as well: that window has no room to grow (W-69). With reduced motion a still picture takes its place.

**How it is made.** `npm run clips` opens the real app, loads a little bear that is made of balls in `apps/web/clips/figure.ts`, uses each tool on it, and writes a clip and a still picture, light and dark, to `apps/web/src/clips/files`. The clock of the page is moved on by one picture at a time, so a clip is smooth on a slow computer too, and waiting is not in it. The browser codes the pictures itself; no other program is needed.

| To do | How |
|---|---|
| Record all again after the screen has changed | `npm run clips` |
| Only some | `CLIPS=click,draw npm run clips` |
| Only light or only dark | `THEMES=dark npm run clips` |
| Look them over as a row of pictures | `SHEETS=<folder> npm run clips` |
| A clip for another tool | A line in `src/clips/catalogue.ts` with the names of its buttons, and a scene in `clips/scenes.ts` |

**Rules.** Only the figure made here, never a model of the owner. All clips together stay under 5 MB; a unit test holds that, and that every tool in the list has its four files. A button is found by its test name, so the screens need nothing for it.
