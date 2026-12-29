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
