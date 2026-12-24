## Changelog

### 2026-12-23 - A surface that goes through itself is repaired (CX-62)

- **Smooth and repair, and Do it all for me, now repair places where the surface goes through itself:** a finger through a leg, a sheet bent through itself, skin that curls over. The triangles are cut along the line where they meet, what lies inside goes, and the outside is closed there. The result says how many: "3 places where the surface went through itself: repaired".
- **Pieces in one file that run into each other become one the same way,** also when their faces lie in one plane. Colours stay.
- **Nothing is broken for it.** Hollows that are meant, thin sheets and parts that only touch stay. A place that cannot be repaired without a hole or a lost part stays exactly as it is, the others are repaired, and it says so.
- **Away from such a place nothing changes, to the digit.** A model without one is not touched and costs no time.
- **Splits kept before open exactly as they were.** A new step names this job only when it did something; a version from before refuses such a step instead of opening it wrongly.

## Test results

### 2026-12-23 - A surface that goes through itself is repaired (CX-62)

- What the geometry library gives was tried first. It joins separate bodies rightly, but does nothing for one body that goes through itself (its shells joined: 5,968 mm³ and 204 crossings, as before). The model joined with itself takes out what is there twice: 5,674 mm³ and a hollow where the finger is, where 5,821 mm³ is right. So the cut along the line is our own (`packages/mesh/src/through.ts`, `exact.ts`, `flatDivide.ts`), decided with whole numbers where rounding could be wrong.
- Made-up models, each closed, sound and without a crossing afterwards: two balls 6,317.2 to 5,518.2 mm³, a finger through its leg 5,968.1 to 5,820.9, a ring through a ring 14,240.2 to 13,172.0, a bent sheet 2,402.1 to 2,365.9, a hollow ball with a ball in its wall 18,473.5 to 17,912.5 with its hollow kept, curls outward and inward, boxes with faces in one plane. Two cubes that touch, a ball with a hollow, a thin sheet and a model with a hole: nothing to do.
- A thin ear with a dent that comes out at its back would get a hole: left as it was, to the digit, also beside two balls that are repaired.
- 700 random models: 657 repaired, 43 had nothing to do, none came out wrong. Checked by slanted lines through each model, before and after: the material is the same within 0.09 mm, which is where pieces thinner than 0.03 mm beside the line went to their neighbours. In 14 of them a place was left alone. The first 100 are in the tests.
- Real figures (not in the repository): two have no such place and come out unchanged. Two have tiny folds of less than 0.01 mm, 3 places and 1: repaired by changing 12 of 393,778 and 6 of 164,212 triangles, with the same volume to 0.001 mm³.
- Time for about 400,000 triangles: a finger through a leg 2.6 s, a curl 3.0 s, two balls 3.5 s, a bent sheet 4.5 s, ten balls in a row 5.2 s. While other programs used the whole computer it was 5.5 to 12 s, and up to 22 s for the ten balls. A model without such a place: nothing, as the check that was made anyway says so.
- Slower: two skins that lie almost in each other over their whole surface (two balls of 200,000 triangles each, 0.01 mm apart) took 15 to 25 s on the busy computer. More than 60,000 pairs of triangles through each other are not tried; it says that it was left.
- PASS - type check and lint of the changed files; splitter 244 tests with 3 skipped as before; the 6 browser tests of the step in Chrome, one of them new (found, stopped, repaired, before and after, kept and opened again, undone). Mesh and defaults 784 of 785: the one that failed compares two times (`colourSeam.test.ts`, 400,000 triangles) while two suites ran side by side; run alone it passes.
- Not tested: a real print. A curl of more than 8 mm that is also thicker than 1 mm stays, as it may be a part that is meant. Where two ends of one body lie in one plane over each other, small patches of both colours can show there.
