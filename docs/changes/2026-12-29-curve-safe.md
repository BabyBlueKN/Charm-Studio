## Changelog

### Snap to edges is safer on thin and narrow parts

A line drawn in front of something thin, such as an ear, no longer goes round its rim to an edge on the back. The two sides of a narrow loop no longer go to the same edge, so that the loop would lie on itself: the side drawn along that edge, and nearer to it, takes it; the other stays as drawn. The line to the pointer is worked out about twice as fast, and is not drawn any more once the pointer has left the model.

## Test results

### CURVE-SAFE-1, 2026-12-29

- Plates 1, 1.5 and 2 mm thick with an edge only on the back, the line 1 to 2.5 mm from the rim in front: the line stays in front in all 27 cases, along straight and led ways. Before, it could go to the back.
- 288 made-up narrow loops, 2 to 7 mm wide, round one groove or border: 172 lay on or crossed themselves before, none now. In 48 of them a dot lost its place on the line before, in none now.
- The line to the pointer on a made-up sheet of 700,928 triangles of 0.25 mm, middle one of 24 moves, before and after: 39 and 20 ms at 5 mm from the last dot, 104 and 62 ms at 15 mm, 386 and 148 ms at 40 mm, 884 and 308 ms at 80 mm. 150 lines came out the same to the last digit as with the slower way.
- Only on made-up shapes; not looked at again on a real figure.
