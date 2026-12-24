## Changelog

### 2026-12-24 - A stamp with curved lines can be cut straight again and again

- **A piece of a heart, a star or a stamp made from a picture can be cut again.** The second cut gave two empty parts. After every cut the geometry library made one flat face of neighbours that leaned apart by less than 0.06 degrees. On a curved wall of many small flat faces the corners then lay beside their face, the body was no longer closed, and nothing could be cut from it. Now only faces that are truly in one plane become one, and a piece of a cut keeps its faces as they are.
- **Rings and balls** are cut cleanly too. The same merging had spoiled some of those cuts: a ring cut near its end, or into top and bottom, could give an empty piece or one of the wrong size.
- The same holds for parts that are joined, taken out of each other or grouped, and for the old round handle hole: if merging faces would spoil a body, it keeps the faces it had.
- **A cut is tried before it is made.** Both pieces must be closed and be the whole part together. If not, the part stays as it was and a sentence says so. The button shows "Cutting…" meanwhile, and after a second and a half there is a Cancel button. A saved piece in which nothing is left says so in plain words.
- **Stamps and cutters are cut in about a second.** They are made of flat faces, so the cut is worked out on the faces themselves: only those it goes through are divided, and the cut is closed. The round seat of the handle is cut beside them as a small solid. The exact solid of a piece is made when something needs it, such as a STEP file. Before, a stamp made from a detailed picture took minutes, or was stopped.
- Other parts of very many faces (a stamp with the old round handle hole, several stamps joined into one) still take long. The time limit now grows with the number of faces.
- **Memory.** A stamp with very many lines could fill all the memory the geometry library can have (4 GB) after some cuts, and then nothing was shown. The triangles of a body with more than 4000 faces are now made some faces at a time.
- **Fewer lines on the walls of small round details.** Where the room for the foot of a raised line grows and then shrinks again, the wall had a fold from top to bottom. It is now a gentle curve. This is for new stamps (the round foot).
- No change to the file format or the manufacturing standard. Pieces cut before are built again, whole, when their design is opened.

## Test results

### 2026-12-24 - A stamp with curved lines can be cut straight again and again

- Cause, measured on a heart: after the first cut with the old merging both pieces failed the geometry library's own check of a closed body, and every second cut gave 0 mm³. Without it both are closed.
- Heart of 60 mm with the round foot: 12731.6819 mm³ whole; 4067.6007 + 8664.0812 after the first cut; the second piece again into 2611.2995 + 6052.7818. Old foot: 12719.9846 = 4067.0726 + 8652.9120, then 2611.5274 + 6041.3846. Star, round foot: 9223.3008 = 2542.0642 + 6681.2366, then 2983.5243 + 3697.7122.
- 114 cuts of heart, star, goat and jumpsuit stamps with the old and the round foot (jumpsuit: old foot), across the first cut, 0.1 and 0.5 mm beside it, level with the floor and a third time: every piece closed, the pieces together the whole within 0.00006 mm³.
- 264 cuts of the eleven plain bodies, straight and turned, in twelve places each: all closed and whole. Before, 11 cuts of a ring and one of a ball gave empty or wrong pieces.
- New tests: heart and star with three kinds of foot cut four times, rings and balls, flat neighbours still made one face, pieces that are not the part, an empty piece. Six of them fail with the old merging. The star with the old foot also passed before. The same cuts of the goat and the jumpsuit at 65 mm, old and round foot, are a test that is run by hand (MEMORY=1, about 7 minutes): passed, the exact solid of every piece checked. The jumpsuit with the round foot (100,926 faces) failed twice in it with the memory full (4285 MB) before the triangles were made in parts.
- Memory while the triangles of one goat piece (19,607 faces) are made: 1081 MB more before, 238 MB now, the same 24,956 triangles, 3.6 and 4.5 seconds. New test: a heart piece with its round handle hole, 7 and 300 faces at a time, closed and of the same volume.
- In the app (Chrome): a heart is cut twice, and a refused cut leaves the design exactly as it was.
- In the app (Chrome), from the click until the trial was done and until the pieces were shown, on a busy PC. Goat: 115 and 162 seconds before, 1.2 and 2.3 now; its piece again 90 and 100 before, 0.9 and 1.9 now. Jumpsuit: stopped at the limit of 120 seconds before, 1.3 and 3.0 now; its piece again 1.1 and 2.8. The volumes of the goat pieces are those of before.
- Where the time went, jumpsuit stamp with 100,000 faces, both pieces: the cut itself 98 seconds, checking them 21, triangles 22, sizes 10, volumes 3.
- Cut on the faces: 88 cuts of the goat and the jumpsuit and 55 of the heart and the star (those with their exact solid checked too), old and round foot, across, beside, level and again: each accepted, the drawn skin closed.
- New tests: a stamp flat on the plate and one turned and mirrored, cut three times: closed skin, sound exact solid, and the size OCCT gives; a square tube cut through its corners, along the walls of its hole and through it.
- Folds and lines on the walls that do not start at a corner, 65 mm: jumpsuit 34.9 to 12.8 mm, goat 4.1 to 2.1 mm; jumpsuit at about 50 and 100 mm 50.6 to 12.0 and 32.8 to 24.4 mm. Volume of the raised lines 0.02 to 0.16 % less. The 92 drawings of the library at 60 mm: 5.06 to 5.04 m in all, as quick as before; the pencil and the stork have 6 mm more of upright lines.
- Left as they are: thin lines in the narrowest wedges of the jumpsuit (about 5 mm in all). There two walls meet less than 0.01 mm above the floor. To round that off, every foot would need finer steps, and all stamps would be slower; making the lowest steps flat only moves the line.
- Not tested: a print, the phone, Firefox and Safari.
