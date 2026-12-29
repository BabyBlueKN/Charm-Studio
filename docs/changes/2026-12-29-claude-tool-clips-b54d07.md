## Changelog

### Short clips show what each tool of the 3D Splitter does (W-77)

- Pointing at a tool, or choosing it for the first time, shows a clip of a few seconds beside it. It covers neither the tools nor the model, goes away by itself and never takes the keyboard. On a phone, and for the keyboard, the "?" at the end of the tools opens a window with every clip.
- The clips are part of the app: nothing is fetched from outside, there is no sound, light and dark have their own, and with reduced motion a still picture is shown instead. A switch in the "?" window turns the ones beside the tools off.
- `npm run clips` records all of them again in the real app, on a small bear made by our own code. It is to be run when the look of the app or of a tool changes. How it works and how a tool gets a clip: docs/design/TOOL_CLIPS.md.
- The program that serves the app to other devices answers requests for a part of a file, which Safari needs to play a film.

## Test results

