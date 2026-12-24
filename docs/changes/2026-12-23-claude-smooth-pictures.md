## Changelog

### 2026-12-23 - Sets from pictures as smooth as ready-made shapes (W-64)

- **Fair curves in place of pixel steps.** Between the real corners of a picture the edge is now one even curve, close to the traced edge, written in pieces that each turn by 7° at most and lie within 0.008 mm of the curve. Corners stay sharp, straight lines stay straight, and thin lines keep their width. An SVG made of many short straight pieces is treated the same way. True curves and drawn shapes such as a star or a house stay exact.
- **Lines that had to be widened are smooth too**, end plainly round, and have one clean corner where there had been two a hair apart. The footprint, the edge of the stamp and the cutter follow them.
- **The foot of every raised line runs evenly.** The rounding at the foot was torn beside corners and at the ends of lines. It is now made level by level around the whole line, and its curve has finer steps. Ready-made shapes and text have it too. Designs saved before keep the foot they had, and so do engraved stamps.
- **The ready-made heart has no tangle at its notch.** Points crowded there, and moving the edge inwards turned them into tiny steps.
- **The 3D view no longer draws loose dashes** on the cutter: they came from needle triangles a few thousandths of a millimetre wide.
- **Solving the size of a detailed picture takes fewer rounds:** a last correction of up to 0.2 % scales the trace in place of making it anew.
- **A line beside a small part grows on its other side.** Close to a button, a line used to stay thin on both sides; now it gets its width on the free side, and a small counter narrowed by it gets its space back.
- **The size asked for is the size made:** a set asked to be 65 mm measured up to 0.0018 mm more and read "65.0018". The search now goes on until the size is right, and shows it to a thousandth of a millimetre.
- No size of the standard changed: clearance, walls, edge, rounding radius and slope are as before.
- **Points: a click just beside a point without a handle picks that point.** Before it had to be hit exactly; otherwise a second one was put on the same spot, which was refused with "The outline would cross or fold over itself".

## Test results

### 2026-12-23 - Sets from pictures as smooth as ready-made shapes (W-64)

- Wobble (how much the direction turns to and fro, in degrees per cm) and kinks (turns of 8° to 35° per cm) at 65 mm, real corners aside, before and after. Goat picture: footprint 20 and 5.0, now 4 and 0; widened lines 74 and 10.7, now 13 and 0.1; cutter opening 75 and 1.0, now 8 and 0. Goat as a traced SVG: footprint 235 and 9.8, now 2 and 0; widened lines 74 and 10.5, now 14 and 0.3. Jumpsuit picture: footprint 198 and 11.4, now 7 and 0; widened lines 179 and 19.4, now 57 and 1.9; cutter opening 123 and 2.3, now 15 and 0.1. A drawn cow face with true curves is the same as before.
- Pairs of upright edges closer than 0.3 mm: goat picture 131, now 0; traced SVG 108, now 4; jumpsuit 1280, now 9. Tiny pieces at the foot of the lines: 121, 117 and 1127, now 8, 14 and 9.
- The edge moves by 0.01 mm on average and by 0.1 mm (goat) or 0.2 mm (jumpsuit) at most, where the ragged end of a line became round. The mean line width changes by less than 0.005 mm.
- Still rough: at 40 mm, and where the small buttons of the jumpsuit leave a line no room, widened lines keep some lumps.
- Widening lines takes longer than before: goat picture 2.1 s, now 4.0 s; jumpsuit 9.6 s, now 14.6 s; goat SVG with a minimum width of 1 mm 3.4 s, now 9.1 s. On a busy PC the jumpsuit preview came after 19 s (13 s before), over the 15 s target.
- Asked for 40, 57.3, 65 and 80 mm, the finished stamp measures within 0.0001 mm of it: goat picture, goat SVG and jumpsuit on the computer page, and a ready-made bunny and the goat picture on the phone page, where the size box shows the number asked for.
- Leaving out what is too thin no longer cuts the jumpsuit apart: at 59 mm 25 pieces become 20 (20 before this work); while lines beside its buttons stayed thin, they became 27.
- New tests hold made-up pictures (circle, star, slanted bar, lines 0.6 mm apart, small text, a corner cut off), the goat, the foot of single lines, and a saved design without the new foot. No print has been made.
