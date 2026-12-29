## Changelog

### 2026-12-29 - Cookie cutters in the joined workspace: one top bar, files by their kind (W-82)

- All of this is only with "Cookies and 3D in one tab" switched on in Settings, Look. It is still off at first.
- One top bar: New, My designs, Save, Undo, Redo, the main button, Help and Settings stand at the same places for a cookie and for a 3D model. The main button is called "Save for printing" for both.
- For a cookie, Create and the choice of 3D, 2D or both are now at the end of the row of open designs, where a 3D model has its view.
- A file let go on the first page of a cookie opens as what it is: a 3D file as a 3D model or a 3D design, a picture as the picture of a cookie, a saved project as itself. A picture is known by the ending of its name too: Windows gives no kind for some, such as the HEIC photos of an iPhone.
- A page that opens over a cookie, such as Save for printing, stands beside the tiles. They covered its left edge before.
- What Check found stands in a strip of its own beside the tiles, over the tools. It covered some of them before.
- In Print, View of a cookie stands at the end of the row of open designs, as in Edit. In the bar it made the other buttons smaller in a small window.
- The switch "Cookies and 3D in one tab" stands in the free half row under the other switches, so the page Look of the settings is as low as before.
- No text names the tab Cookie Cutter any more while it is not there. "Change it in Cookie Cutter" is "Change the cookie", and "Open 3D Imagine" on a cookie is "Show all tools".

## Test results

### 2026-12-29 - Cookie cutters in the joined workspace: one top bar, files by their kind (W-82)

- Type check, lint and change notes: clean. `joined.test.ts` has one more test: the texts name no tab that is not there, and are the same as before with the switch off.
- Browser test `cookie-tiles.spec.ts`, three more: the bar measured over a cookie and a 3D design at 1366 and 1024 wide, with every page searched for the name of the hidden tab; and a STEP file, a picture and an STL file let go on the first page of a cookie, and a HEIC photo without a kind let go beside a 3D design. `fileKinds.test.ts` is new: what counts as a picture.
- One more: every page opened over a cookie begins where the tiles end, at 1440, 1024 and 768 wide, and its title can be read from the first letter on. The fault was seen in the pictures for the owner, not by a test.
- Two more: what Check found covers no button at 1440 and 1024 wide, its tile stays where it was, and the first press on a tool counts; and the layout of a phone has no tiles and the same buttons and texts at the same places with the switch on and off.
