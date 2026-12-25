## Changelog

### 2026-12-24 - 3D Splitter: test how tight it fits (W-70b)

- **One small piece shows which gap fits.** "Test how tight it fits" (beside the gap of a connector, under "Room, test piece and magnets" and on the Print page) saves a project for Bambu Studio with a block of 18 holes and a peg, a round pin and a taper on a grip. They are the connectors of the Splitter itself, with 0.05 to 0.30 mm of room, written beside the holes. It replaces the peg piece with six dots.
- **The answer is remembered** for the printer, nozzle and filament (in any colour): tap the hole that fits, or type a number between two. It is offered as "Your test: 0.18 mm" beside the usual gap, at each connector and once for a whole plan, and one press goes back. Another printer or filament keeps the usual gap and says that there is a test for something else.
- It is offered only for the same printer, nozzle and filament; while the filament of a design is not known, one press says it. It is never put in by itself. Defaults, designs that are cut, cookie cutters, stamps, handles and locks do not change.
- The same on phone and computer where that is on: a third list, `my-fit-tests.json`, in the folder on the computer. A server from before it is no fault.
- A filament that is weak across its layers now says so with its pegs, when a peg or a pin stands up in it.

## Test results

### 2026-12-24 - Test how tight it fits

- Asked with 0.18 mm, the parts have 0.18 mm: measured on the saved parts of a block, 1.5 mm behind the cut (`fit-test.spec.ts`): round pin 0.15 as usual and 0.18 to 0.01 mm, taper 0.25. A plan cut with the gaps of a test has them in every peg, pin and seat (a made-up figure; two real figures by hand).
- The holes and pegs of the piece have the drawn room and the volume of those of a real split (`fitPiece.test.ts`). Sliced with Bambu Studio for A1 and X2D (`tools/bambu/fit-check.ts`): every room is still there to 0.02 mm, the numbers stay open in the first layer; 49 and 45 minutes, 14.3 and 14.6 g.
- The list on two devices and the computer in every order, with lost answers and an older server (`sharedLists.test.ts`), and its file in the folder: fixed name, links, damaged and too large files, who may ask (`designFolder.test.ts`).
- With the keyboard, axe, Verdana, 125 %, both themes, 375 to 1440 px.
- **Not tested: nothing of it is printed.** Whether a gap fits is only known from the owner's print.
