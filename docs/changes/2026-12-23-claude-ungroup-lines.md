## Changelog

### 2026-12-23 - Ungroup and Group for the lines of a picture (W-68)

- **Ungroup takes a picture apart where its lines cross or meet.** Every line, ring, dot and filled area becomes a piece of its own, to choose, hide, delete, move, or give its own height, thickness and smoothness. It is in the properties, in the right-click menus of the 2D and 3D view, and on Ctrl+Shift+G. With only the stamp chosen it works on the whole picture.
- **A line that runs on through a crossing stays one line**: two crossing lines give two pieces, not four. A ring stays one ring, and a stub shorter than about its own width stays with its neighbour. A piece with nothing to break says "Nothing to ungroup" and has no button.
- **The cookie does not change.** The pieces lie over each other a little where they meet, and their free ends are round, so a piece that is moved or deleted leaves clean ends.
- **Group (Ctrl+G) puts chosen pieces back into one.** Right after Ungroup, with nothing changed, it gives back the very shape there was. Later, or after opening the file again, the pieces become a group that is chosen and moved together.
- The new pieces are one row in the list, with their number, which opens.
- Lines that meet are judged together when the app looks for lines too thin to print, so Ungroup does not bring warnings that were not there.
- The assistant has the same two operations, `ungroup` and `group`, in `edit_design`.
- Pieces that touch are now joined without leaving extra points on their shared edge (`joinTouching`), which could make the walls of a stamp slightly steeper.
- No change to the file format.

## Test results

### 2026-12-23 - Ungroup and Group for the lines of a picture (W-68)

- Two sample drawings at 65 mm, in the app: 48 and 42 pieces. The volume of the raised stamp changes by less than 0.00001 % on both, and so does that of the engraved stamp.
- At six other sizes, measured on the walls only: the first drawing within 0.006 %. The second within 0.08 %; a few corners of 0.01 mm are lost there. That is more than the 0.01 % aimed at.
- Finding the lines takes about 0.5 to 0.6 seconds for the first drawing (up to 1 second the first time) and 0.3 to 0.5 seconds for the second, in a worker, on a computer that also did other work. The aim of 0.5 seconds for the first is not met every time. It is done when the piece is chosen, before the button is pressed.
- From the press to the new pieces: 0.25 to 0.5 seconds, and 0.7 to 0.9 with long tests running beside it. Most of that time the page stands still (0.4 to 0.6 seconds). The 3D stamp follows 2 to 5 seconds later.
- Lighting a clicked piece in 3D: 63 to 110 ms before and 53 to 85 ms with 48 pieces; with long tests running beside it 87 to 229 and 98 to 163 ms. Turning the view: 16.7 ms a frame both times, with one single slow frame of 0.7 seconds in one of several runs.
- New tests: `breakLines.test.ts`, `lineGroups.test.ts`, `designCommands.test.ts`, and in the browser `ungroup.spec.ts` (buttons, keys, both menus, touch size, volume raised and engraved, saving and opening).
- Not tested: a print, a real finger on a touch screen, Firefox and Safari.
