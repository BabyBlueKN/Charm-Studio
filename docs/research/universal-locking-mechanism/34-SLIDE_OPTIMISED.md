# Plate 29: the slide lock, optimised

22 December 2026. The owner turned down the [swing latch](33-SWING_LATCH.md): keep the previous design and find ways to optimise it. "Previous design" is read here as the slide of [plate 27](32-GLUED_COVER.md). **A proposal: the standard (R23.5), the program and its defaults are unchanged. Neither plate 27 nor plate 29 has been printed.**

Marks: **[C]** calculated from the CAD, **[E]** estimated, **[M]** the owner's observation. Lengths in mm.

![Before and after](figures/slide8.png)

**Print plate 29 instead of plate 27.** It has the same parts and is put together the same way, so printing 27 first would teach nothing that 29 does not.

## What changed

| | Plate 27 | Plate 29 | Why |
|---|---|---|---|
| Where the spring presses | the whole way | **only at the two clicks** [C] | Plate 17 clicked but was "somewhat hard to slide" [M]; plate 26 slid freely [M]. This gives a click without the drag. |
| Drag from the spring half way | about 0.4 N [E] | **none** [C] | The button's side is hollowed between the clicks. |
| Push to pass a click | 3.0 N [E] | 3.0 N [E] | Plate 26 had 1.6 N and was too weak [M]. |
| Click left if the gap prints 0.1 too wide | 0.15 | **0.20** [C] | Plate 26 had 0.13 as drawn and could not be felt [M]. |
| Open and shut | spring just free | **spring still pressed 0.05** [C] | Takes up the play, so the button should not rattle or creep. |
| Cap top above the rim's face | 8.65 | **7.95** [C] | Lower cover, and thumb grooves instead of ribs. The cap is still 2.2 thick, as the owner asked. |
| Housing along the rim | 19.76 | **18.96** [C] | The end walls no longer hold a snap. |
| Glue | on the pocket's floor | **two wells** under the cover's short walls | Extra glue runs into them, not towards the button. |

Unchanged: the bolt and its 2.65 reach into the stamp, the slanted rib, the one-piece glued cover, the solid glued cap, and 5.2 beyond the 5 mm rim.

The spring bends a little more, 1.5 % against 1.4 % [E], but only while it passes a click.

## Checked in the CAD **[C]** ([data](data/slide8.json))

- Every part is one closed solid. In 17 places from open to shut, nothing overlaps except the spring at the clicks.
- Spring pressed: 0.05 at both ends, 0.30 on the way over each click, 0 in between.
- Solid stops at both ends. The button cannot be lifted out through the cover.
- Open, the bolt's nose is 1.08 behind the cutter's inner face.
- Cover and button go in together from above, and the cap goes straight down onto the post.
- The bolt drive does not bind at any friction tried, up to 0.45. Taking the best of the possible contacts, it needs 2.7 N for each newton that holds the nose back, at friction 0.35. The highest figures the calculation gives jump about too much to be used.

**Sliced** for the A1 in PLA Tough+: success, **25 minutes, 4.25 g, no warnings**. In the sliced file the spring is two solid lines, apart from the wall behind it and the ledge above it.

## Looked at and left out

- **Cap and button in one piece** (one part and one glue joint fewer): the cover would have to be open at one end, and the owner asked for one closed piece after plate 26.
- **A cover that snaps in, without glue:** its thin walls printed poorly on plate 26 [M].
- **Shorter bolt travel** (0.5 shorter, less housing): takes away the room that lets the nose clear the stamp when everything has play.
- **Other slopes for the rib:** steeper is shorter but needs more push; flatter makes the housing longer.
- **A stiffer spring:** a firmer click, but back towards plate 17's hard slide.

So there are still four parts and two glue joints for each lock. No safe way to fewer was found that keeps what the owner chose.

## Not known yet

- How it feels. All forces are estimates, and the last estimate of a click came out weaker in the hand than hoped.
- If the click is too soft or too stiff, the bump can be changed in steps of 0.05.
- Checked on a straight rim only, like plates 24, 26 and 27. A curved cutter comes after the click is right.
