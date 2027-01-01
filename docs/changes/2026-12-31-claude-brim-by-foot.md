## Changelog

### A brim only where a foot is small

- **All parts of one color stay one object, and only those that need a brim get one.** An object of Bambu Studio has one brim, so a wide dress got a ring of 6 mm because small hands of its color needed one, and it had to be cut off again. Now the brim of such an object is laid by points (`brim_type` "brim_ears" with a list of points, `packages/bambu3mf/src/brimByFoot.ts`) round the small feet only. Each part keeps the width of its own, and a brim that belongs in a hole stays in the hole.
- **A PLA part that stands wide and holds by itself is written with "no brim".** Before, Bambu Studio decided. It still does where its own support comes under the part, where a part is tall on little, for other materials (they curl up more, `brimByFootDefaults.flatOf`), whose parts keep one ring round the whole object as before unless "none" is chosen for one, and where "Where needed" was chosen by hand.
- **What was chosen by hand wins**, for one part or for all: a ring, none, or "Where needed". A part without a brim no longer makes a second object of its color. Two objects of a color are left only beside "Where needed", "outside and in holes" or ears placed by hand, as those are decided for a whole object.
- A brim keeps 1 mm away from a part of its color that gets none (`byColourDefaults.clearMm`).
- The estimate counts a brim by points, and the prime tower keeps away from it.
- Measured in sliced files for the A1 (made-up dress 60 mm wide and 100 mm tall, two hands, an arm, a collar, all one color): the dress had 2,375 mm of brim line before and has none now; the innermost lines round the small feet lie at the same distances, 0.22 mm from the edge to the middle of the line, and are as long as those of a ring. NOT PRINTED.
- Tests that stated the former rule now state this one (`byColour`, `figure`, `ownSettings`, `printTrue`, `smallBrim`); new: `brimByFoot.test.ts`.
