## Changelog

### The support test has new samples

- "Test which support comes off" prints nine small numbered samples now, all on one plate: three strands of hair, held in five ways, and a flat ceiling of 20 mm, held in four.
- **Strands:** 1 Bambu Studio's support, 2 our thin ribs with points, 3 a wavy wall with four small teeth, 4 the wavy wall with one empty layer and nothing that holds, 5 the wavy wall right up to the part.
- **Flat ceiling:** 6 three ribs 5 mm apart with thick slow lines across them, 7 nothing below but thick slow lines, 8 nothing below and the usual lines, 9 a closed, ironed lid.
- Where nothing stands below a sample, only "Smooth" is asked. Under the table the best sample of each shape is named, never one that moved.
- What the wavy walls and the lid did says nothing about our thin ribs: beside those the app still goes by samples 1 and 2 only.
- Nothing becomes the usual way before the piece was printed and rated.

## Test results

### 2026-12-29, support test with nine samples

- `letGoPiece.test.ts`: each sample is one body; what stands below is one body too, never goes into the sample, touches it at exactly four teeth, on all three strands, and ends one whole layer of 0.12 mm below it elsewhere. `letGo.test.ts`: other ways do not count for the ribs, the best of each shape.
- `samplePart.test.ts`, A1 and X2D: in the written file flow 1.5 and 10 mm/s stand at samples 6 and 7 alone, ironing at 9, support of the slicer at 1 alone.
- Sliced in Bambu Studio 2.9 as the app writes it, A1 with a 0.4 mm nozzle, Matte PLA: 44 min 41 s and 7.7 g, which is inside the limit of 45 minutes and 10 g. The layers at 0.2, 2, 3.68, 3.92, 4.04, 4.16, 4.28 and 5 mm were looked at: each sample is made as meant. One warning stays on purpose, "Sample 4 has floating cantilever", as its strands rest on one empty layer only.
- Measured there: Bambu Studio does not see a wall of exactly one line (0.42 mm) when it looks for parts that float, and then warns about what stands on it. At 0.48 mm the warning is gone.
- Not printed when this was written. Which sample comes off and leaves a smooth face only the print can tell.

### 2026-12-29, first print of the support test

- One print, one owner's rating, Matte PLA on the A1, the four flat samples only; the strands are not rated yet.
- Cleanest underside: 9, the closed ironed lid with one empty layer. Even lines with small dots. It was a little harder to take off, but not bad.
- Second: 6, three ribs with thick slow lines. Even lines, with a pale mark over each rib.
- 7 and 8, nothing below: both sagged and left open gaps between the lines. The thick slow lines of 7 did not help over 20 mm.
- Written beside the starting values in `letGoDefaults`. No value was changed: one print is too little for that.
