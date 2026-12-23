## Changelog

### 2026-12-23 Ball joints between the parts of a figure: the engine (CX-46)

- `connectWithBall` puts a ball on one part and a socket with six slots in the other, so that a limb can be turned and posed. The ball snaps in; how far the lips reach over it follows from how much the filament stretches (`ballDefaults`, PLA, PLA Tough+, PETG).
- The room to turn is worked out from the real shapes and measured on the finished parts: how far the limb tips each way, how far it turns on the spot, and how wide the seam is open at its widest place. `openMm` lets the seam open wider so that the limb tips further.
- Where it does not fit it says why in plain words, and which common size would fit. `ballChoices` lists the sizes.
- It says how each part is printed, and when the ball needs support.
- `ballTestPiece`: three sockets with 0, 0.05 and 0.10 mm of room written before them, and one ball. `tools/bambu/ball-check.ts` slices it and measures the lines.
- Taken out of the draft: the loose ball on a square peg and the estimates of forces, which nothing had proven.
- Not in the app yet. It will be under "More options"; the four simple choices of connector stay as they are.

## Test results

### 2026-12-23 Ball joints: the engine (CX-46)

- NOT PRINTED. Every size and every room is a starting value until the test piece has been printed in each filament.
- Unit tests (`ballJoint.test.ts`, `ballTestPiece.test.ts`): room between ball and socket, hold of the lips, closed parts, no broken skin, turning step by step to the stated limits, stated opening of the seam, refusals.
- Two real figures, tried by hand and not in the repository: with arms cut flat, a 10 mm ball fits, turns all the way round and does not tip with a seam open by 0.5 to 0.6 mm; with a seam open by 3.5 to 3.9 mm it tips 15 degrees. Arms with an oval seam (12 by 17 mm from the middle) are refused, unless the seam may open by about 5 mm. 4 to 18 seconds for each joint on a busy PC.
- Bambu Studio, 0.4 mm nozzle, PLA: the test piece takes 5.9 g and 30 minutes and no support; ball 9.96 mm (drawn 10), sockets 10.00, 10.10 and 10.20 mm at the middle (as drawn) and 9.62 to 9.66 mm at the lips (drawn 9.60 to 9.64); all slots open. With the usual two walls the neck is hollow.
