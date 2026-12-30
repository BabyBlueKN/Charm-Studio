## Changelog

### 2026-12-29 - Print: the offers to save changes of color are safe, and two at most are open (W-70d)

- Another way up is offered only when the part passes the check for standing without support that way. A part that does not stand well as it lies gets no such offer: "Turn the part" speaks for it.
- A part that leans on support of ours is never offered another way up: turned, it would have got the slicer's support again.
- At most two offers are open, those that save most time; the others are behind "1 more way to save". The other order comes last, as it stands in the list right above too, and is left out while the layers are open, where "One on each plate" says the same.

## Test results

### 2026-12-29 - Offers to save changes of color with the check for standing

- Unit: a bar 2.5 times as tall as its foot is wide is offered to stand on its end; one 3.3 times as tall is not, though that saves as many changes.
- Browser: `print-waste.spec.ts` checks that two offers are open and the order is folded. Its bars are 64 mm long now, as bars of 90 mm on end are top-heavy.
- Not proven: no print was made with any of the offers.
