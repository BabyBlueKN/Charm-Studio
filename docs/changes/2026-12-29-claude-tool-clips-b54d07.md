## Changelog

### Short clips show what each tool of the 3D Splitter does (W-77)

- Pointing at a tool, or choosing it for the first time, shows a clip of a few seconds beside it. It covers neither the tools nor the model, goes away by itself and never takes the keyboard. On a phone, and for the keyboard, the "?" at the end of the tools opens a window with every clip.
- The clips are part of the app: nothing is fetched from outside, there is no sound, light and dark have their own, and with reduced motion a still picture is shown instead. A switch in the "?" window turns the ones beside the tools off.
- `npm run clips` records all of them again in the real app, on a small bear made by our own code. It is to be run when the look of the app or of a tool changes. How it works and how a tool gets a clip: docs/design/TOOL_CLIPS.md.
- The program that serves the app to other devices answers requests for a part of a file, which Safari needs to play a film.

## Test results

### Short clips of the tools (branch `claude/tool-clips-b54d07`), 2026-12-29

- Unit tests: `clips.test.ts` 12 (every tool has its clip and its still, light and dark; all of it under 5 MB; each file 2 to 12 s, without sound, whole; the place of the pop-up), `host.test.ts` (parts of a file), `workspace.test.ts` (the switch), `ci-plan.test.ts` 18.
- All 18 clips (nine tools, light and dark) were recorded in the joined 3D tab and looked at as rows of twelve pictures. Together with the stills 0.93 MB. A look at every single picture found no jump that does not belong there.
- Browser test `clips.spec.ts`: beside the tool and on nothing else, once by itself, switched off, reduced motion, a phone, axe.
- NOT RUN: Safari and a real phone. The clips show a figure made by our own code; how a tool does on another model is not shown by them.
