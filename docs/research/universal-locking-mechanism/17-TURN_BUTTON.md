# The turn button: one small solid piece

> Turned down by the owner for its looks, before printing. See the [sideways slide](18-SIDEWAYS_SLIDE.md).

17 December 2026. The owner found the [rocker](16-ROCKER.md) too long for small cutters with strong curves and asked for something better: simple, compact and reliable, and then that it cannot be forced out by accident.

Marks: **[C]** calculated, **[E]** estimated, **[A]** assumed. Lengths in mm. Nothing here has been printed.

![The turn button](figures/turn.png)

## How it works

- **One piece, 11.7 × 5.1 × 3.2.** A bar to hold, a neck, and a tab under the rim. No spring, pin, cover or glue.
- **Along the rim: open. Pointing at the stamp: shut.** A quarter turn. You see from above which it is.
- **It cannot be pushed open.** The stamp's push on the tab goes straight through the pivot, as with the dial. Only turning opens it.
- **A small dot on the tab** drops into a hollow under the rim, when open and when shut. If the dot wears off, the button turns more easily but still locks.

## Why it cannot come out by accident

The neck has two flat sides and fits through the slot in the rim at one angle only: 45 degrees **past shut**, with the tab pointing into the cutter's opening. At every other angle solid plastic holds it: the bar above the rim, the tab below, the slot's lips at the sides.

| When | What stops it |
|---|---|
| Open, while you cut cookies | It is 135 degrees away from the way out. Turned too far, the tab meets a solid stop after a few degrees |
| Shut, with a stamp inside | The stamp itself blocks the way out: the tab cannot turn past shut in its notch |
| Empty cutter, button turned past shut | Only the dot, over solid rim. Then it must also be pulled out along the slot, at that one angle |

So it comes out on purpose only: empty cutter, 45 degrees past shut, pull. That is also how you take it out to wash it. The first drawing had the way out just past open, where only the dot guarded it; that was changed. A hard enough pull can still break it; its strength was not calculated.

## Size

| | Turn button | Rocker | Lock A |
|---|---|---|---|
| Along the rim | 10.4, about 19 with its bulge | 41 | 17 |
| Edge of the rim there, from the stamp | 8.1 to 8.4, which is about 1 beyond a 5 mm rim | 8.35 | 11.45 |
| Loose parts per lock | 1 | 3 | 2 |
| Outlines with room for three, of 84 | **84** | not counted | 82, for an earlier bolt of nearly the same size |

On the 84 outlines the bulge is at most 2.5 beyond the 5 mm rim, where the edge bends strongly. All **[C]**. The present lock finds its two places on 73 of the 84. The outlines are 14 shapes from 40 to 110 mm, with the goat and the jumpsuit. The count uses plan views with simplified checks, so three whole cutters were drawn as well:

![Three whole cutters](figures/turn-sets.png)

When shut, the bar stands about 1 beyond the rim's edge. It is 2 high on the hand's side.

## Checks

From the drawings, rigid **[C]**: [data/turn.json](data/turn.json), [data/turn-sets.json](data/turn-sets.json), [data/coupon12.json](data/coupon12.json). On a straight edge, the test ring, circle 40, heart 50 and goat 75:

- No overlap through the whole turn, nor on the way in, except for the dot.
- Open, nothing stands in the cutter's opening. Shut, the tab reaches 3.0 into the stamp.
- The stamp cannot leave towards the hand or the cookie.
- Pulled outwards, up or down at 20 degrees past shut, shut, 30, 60 and open, the button meets solid plastic.
- Turned 5 degrees past open it meets the stop; turned 10 past shut it meets the stamp.

The toolpaths were looked at. They led to a sloping top for the window in the wall, so that only about 7 mm of it is a bridge.

## What is not certain

- **The feel of the click.** Its force was not calculated: it comes from small play and small bending that a drawing does not show. The plate has dots of 0.15, 0.25 and 0.35.
- **The gaps.** About 0.16 up and down, 0.1 round the neck and 0.12 at each side of the slot **[C]**. Too tight or too loose shows only in print.
- **The stop behind open** is a rib about 1 high and 1.3 thick. A finger should not move it **[E]**; the plate will tell.
- **The stamp needs a new notch,** wider than the one on plates 5 to 8, because the tab swings in. It is cut into the stamp's edge, invisible from the front, and leaves about 1 of the stamp's 4 mm in front of it. The stamps already printed do not fit.
- **The window in the wall** is 14 wide and up to 5 high, because the tab comes in through it. It ends about 10.6 above the cutting edge. Flour and dough can get into it. The button comes out for washing.

Print it: [test sheet 12](TEST_SHEET_12.md).
