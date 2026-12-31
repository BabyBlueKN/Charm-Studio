## Changelog

### 2026-12-31 - Prepare is quicker on large models, with exactly the same result

- Looking over a painted figure takes far less time. One with 740,000 triangles took about two minutes and now takes about 20 seconds. Large shadows and places where a model passes through itself no longer make the app go over the whole model again for each of them.
- Simplify measures and checks its result in less time. More than half of what is left is spent inside the cutting library, which works as before.
- Nothing else changes: the same points, the same colors, the same words.

## Test results

### 2026-12-31 - Prepare is quicker on large models, with exactly the same result

- Old and new code side by side on 20 made-up models, 30,000 to 500,000 triangles (rings, figures, rough skin, holes, bodies through each other, points in any order): check, look over, repair, clean colors and simplify gave the same bytes in all of them.
- The same on seven real painted models, 394,000 to 1,109,000 triangles: the same bytes in every step. All seven together, one run each on a busy computer, seconds: look over 357 to 158, clean colors 716 to 493, simplify 322 to 250. Looking over is twice as quick over all seven, but between 1.5 and 3.5 times on a single one; simplify is 1.2 to 1.4 times as quick.
- Old against new, seconds, on a busy computer: look over 118 to 21 on a painted figure of 740,000 triangles, 40 to 10 on one of 394,000, 5.7 to 4.4 on a plain ring of 600,000. Simplify 46 to 25 on the figure of 394,000, and only 11.3 to 10.3 on the ring, where nearly all of it is the cutting library.
- Six new tests hold the quicker steps against the plain way: specks, grooves, shadows, the nearest triangle, the check, and shells picked out one by one.
