# Lever locks: the owner's two levers, and the swing latch (LK-05)

> **Turned down by the owner on 22 December 2026, before printing.** The owner chose to keep the slide lock and improve it: see [plate 29](34-SLIDE_OPTIMISED.md). Kept as a record.

22 December 2026. **A proposal. The standard (R23.5), the program and its defaults are unchanged. Nothing here has been printed.**
Marks: **[C]** calculated from the drawings, **[E]** estimated, **[A]** assumed, **[S]** published, **[T]** found by the owner.

The owner's idea: swing a lever one way, and it swings a second lever out into the cutter, or pushes a bolt out 2.5 to 3 mm.

## Answer

**The idea works, and it gets better with one part fewer.** The second lever only turns the thumb's movement round. If the thumb pushes the far end of the bolt lever itself, the same thing happens with one moving part and one pivot. That is the **swing latch**, C below. Recommended for a print test.

![Four lever locks, open and shut](figures/lever-concepts.png)

| | A Two levers | B Lever pushes a bolt | **C Swing latch** | D Swing hook ([note 19](19-BACKUPS.md)) |
|---|---|---|---|---|
| Sits on | stamp | stamp | **stamp** | cutter |
| Parts for each lock | 3 and a cover | 3 and a cover | **1 lever, 1 glued cover** | 1 |
| Bolt goes out | 2.65 [C] | 2.64 [C] | **2.65 [C]** | 3.0 [C] |
| A push on the bolt opens it? | no, dead point [C] | no, dead point [C] | **no, it goes into the cover or the stamp [C]** | no [C] |
| Smallest round cutter | 39 without its cover [C] | 47 [C] | **40 [C]** | 40 or less [C] |
| Of the study's 84 outlines | not checked | not checked | **75 [C]** | 84 [C] |
| Weak point | play in two pivots and a pin; two layers high | a slide: plates 13, 17 and 24 bound, were stiff or slid too freely [T] | glue holds the cover; not for the smallest odd shapes | 5 mm rim; comes out if turned too far without a stamp |

### Is A honest work?

Yes. It is drawn as a real linkage: 64 degrees at the thumb turn the bolt lever 80 degrees. Shut, the thumb lever's pin stands square to the bolt lever, so a push on the bolt goes through the thumb lever's pivot and cannot turn it. This is how toggle clamps hold; makers let them go [2 to 5 degrees past the dead point to a hard stop](https://www.firgelliauto.com/blogs/mechanisms/knee-action-toggle-clamp), and warn that worn pivots lose the lock [S]. In print, two pivots and a pin in a slot are three places with play. The stamp weighs about 25 g, so the lock does not need that strength.

### What others do

- Cupboard and machine doors use **cam latches**: a quarter turn swings a tongue [behind the frame](https://shop.southco.com/en_us/e5-4124) [S]. The load runs along the pivot, not round it. C is this latch, laid flat.
- The one lock found in a cutter patent is [US 2,214,475](https://patents.google.com/patent/US2214475), a mould that locks into a dough cutter; [US 5,303,473](https://patents.google.com/patent/US5303473) keeps its plunger in with brackets. No lever lock like this one was found. That was a short web search, read from summaries, not a patent search.

## The swing latch

![The swing latch on the 45 mm test piece](figures/latch.png)

- **Lever:** one solid piece. The thumb tab is at one end, the nose at the other, the pivot between them. It turns 80 degrees.
- **Cover:** one piece, glued into 0.4 deep seats on the stamp's back. Its post is the pivot, its two feet are the solid stops, and it carries the click spring inside, where no finger reaches it.
- **Cutter:** a slot in the wall and nothing else. The 4 mm rim of the standard stays, and nothing stands out past it.
- **Two on each stamp,** facing each other, one left and one right. The levers are all alike; only the covers are mirrored.

**In use:** push the stamp in until the tabs are level with the rim, then swing both tabs towards the handle. Swing them back before stamping.

| | |
|---|---|
| Along the edge / into the stamp | 17.7 / 12.0 mm [C] |
| Above the stamp's back: cover / tab | 4.25 / 7.0 mm [C] |
| Nose past the stamp's edge | 2.65 mm, of which 2.30 is past the gap; the wall is 2.0 thick or less [C] |
| Stamp left under the seats | 3.6 mm, and 3.3 under the click spring [C] |
| Glue area for each cover | 72 mm² [C] |
| Click | 2.3 N at the thumb, 1.3 % stretch in the spring [E] |

The 1.3 % is well under the 3 % asked for, but above the study's 0.8 % for a spring used very often. If the click goes soft, the lock still holds: the spring only keeps the lever in its place, the solid cover and stamp hold the load.

### Checked in the CAD [C]

`cad/latch_plate.py` and `cad/latch_sets.py`; results in `data/latch.json` and `data/latch-sets.json`. On the 45 mm test piece, and on a 40 mm round, a 50 mm heart and the 75 mm goat:

- The lever touches nothing from open to shut, except the click spring. Past both ends it meets a solid stop.
- Open, nothing stands past the stamp's opening; the lever keeps 1.0 mm from the cutter on the test piece.
- Shut, the stamp has 0.4 mm of play each way and then cannot leave in either direction.
- **Turning a round stamp by hand:** it stops after 6.5 degrees. One lever is pushed to 30 degrees on the way, and both noses still hold. This is why there must be a left and a right one: two of the same hand could both be pushed open.
- Lever and cover keep clear of a 15 mm handle.

![On three whole cutters](figures/latch-sets.png)

### Where it fits

Two latches fit on **75 of the 84 outlines** [C]: 8 of 14 at 40 mm, 12 at 50, 13 at 65, and all at 75 and above. Plain rounds: from 40 mm. It does not fit the fluted round, heart, star, gingerbread, goat and jumpsuit at 40 mm, the star at 50, and the gingerbread at 50 and 65. At 40 mm the tab stands only 0.5 mm from the handle's base, so there is little room for a thumb.

### Not known yet

- Everything about print and feel. No fit or strength is proven.
- **The stamp hangs 7 mm deep in the cutter when locked,** not level with the rim as in earlier plates. That gives the lock its room, but a stamp blank without a stop has to be lined up by eye with the tabs.
- The slot goes through the cutter's wall, about 8 mm long. Its effect on a cutter's strength is not calculated.
- Whether two layers of parts on the back wash clean: dough can get under the cover.
- A shared cutter needs the latches in the same places on every stamp. They depend on the outline and stay clear of the handle, so another handle place can move them.
- On a real stamp the seats are on the side that lies on the print bed. On the test stamp they face up.

## Next

Nothing. [Plate 28](TEST_SHEET_28.md) is not to be printed.
