## Changelog

### Fixed
- Position for me no longer calls a side fine where a piece of the part, such as the peg of a column, sticks out more than 6 mm over nothing. It looks for a better side, and where there is none it says "A piece of it sticks out 10 mm over nothing."

## Test results

### Position for me: what sticks out on one side
- New tests on made-up shapes: a shelf, a level peg, the same with a slight rise, drawn coarse and fine, the lowest edge of a wheel (rises bit by bit, so it does not count), the corner of two walls, a bridge (held on both sides, so it does not count), a bead under a shelf (holds nothing), columns of four lengths, a part of more than 60,000 triangles. Without the rule the peg of a lying column and the longer columns fail: the page called them fine.
- One older test asked for too much: a hook of 8 mm was said to print on its other side, where it sticks out level. It now asks for that with a short hook, and expects the long one to be named.
- 166 parts of seven figures, before and after: 9 get another side and 5 another word; the rest stay. Processor time of three large parts: the same to a third more.
- The 6 mm are a careful guess, chosen on these parts: with 3 mm some that lie well on a broad face were stood on a slim foot. Not proven by a print.
