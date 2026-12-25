## Changelog

### 2026-12-24 - Split it for me on figures of several large colours (CX-67)

- **A figure with hair, skin and a dress is planned by its things**, not by what sticks out of one body colour: hair, face, arms, gloves, sleeves, bodice, layers of a skirt. Skin and hair no longer join because they touch; a striped sleeve is one part; painted shade and wrong spots make no parts. A figure of one body colour is planned as before.
- **Names a person would use**, none twice: Hair, Face, Left sleeve, Upper skirt; where that is not known, colour and place ("Yellow, back").
- **The list is short.** What is hardly worth a part stands folded under one line ("8 small ones"). Pointing at a row, or going to it by key, lights that part up on the model.
- **No crumbs as parts.** A corner of the inside that comes loose between two seats, and any piece of at most 4 mm, is left out and does not use up the most parts allowed. The room it had stays hollow. Large parts come first where there is such a limit.
- **Click a part** takes the colour area clicked on such a figure, also the dress itself.
- **The plan comes sooner**: straight cuts are only looked for where the figure does not fit the plate, and answers already worked out are kept.
- Kept splits made before open as they were; new ones carry cleanup number 15.

## Test results

### 2026-12-24 - Split it for me on figures of several large colours (CX-67, branch `claude/many-colours`)

Windows, Node and Chrome, one worker. Two made-up dolls (`packages/mesh/test/doll.ts`) and private figures that stay out of the repository. NOT printed: no fit and no hold is proven.

- **The fault, repeated in a test:** taken for a figure of one body colour, each doll gets one part with over 40 % of the hair and over 40 % of the face.
- **Now:** each true part of both dolls lies to over 90 % in one planned part, less than 8 % of which is something else, with an edge at most 1.05 times as long as the true one.
- **Three real figures of one body colour:** the plans are equal, part by part, to those from before.
- **Time of the plan** (Node, busy computer): 525,850 triangles 34 s, 1,109,400 triangles 61 s.
- **The cut is still slow:** 639 s for eleven parts of the figure of 525,850 triangles (Node). Of that, cleaning up after each cut 364 s, the cuts themselves 104 s, one large seat 86 s, colours 35 s.
- **Known:** a small thing that lies on two parts and is not ticked itself can come loose as a part of its own, three pieces of 100 to 130 mm3 on that figure.
