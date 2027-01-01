# Part two hands (3D Imagine, step Edit, in Pose)

Many generated figures hold their hands clasped, and the two hands are one lump. Such arms cannot be posed, and no gap can be cut between the hands, because their palms were never made. This tool parts them.

## For the person

**Pose**, then **Part two hands**. Pose offers it also by itself, when a limb that was clicked is joined to another arm.

1. **Click** the hand that lies on top.
2. **Look:** the hand that stays turns blue, the other one orange, and skin that belongs to neither purple. When a finger has the wrong color, *Correct the colors* has a brush for each of the three. *Keep the other hand* swaps the two.
3. **Part them.** The blue hand is made whole. The other arm gets its mirror image. Both arms are turned a little apart, so that the hands are free of each other.

After that Pose goes on, and both arms can be moved like any other. All of it is one step of Undo. It can be stopped while it works.

## Which skin is whose (packages/mesh/src/handSkin.ts)

- From the click the skin widens in rings. A ring round an arm is nearly a circle, and further up the next ones are alike. Two such arms with nothing but hands between them are the pair. When it is not found from the click it is tried again from six places around it. One arm alone, or an arm and its own fingers, is not a pair.
- The wrist is the narrowest straight cut across the arm. The lower wrist is moved up to where both arms are equally thick, so that both come out equally long.
- Then every triangle between the wrists goes to one of the hands. The arms are held at +1 and -1, and all skin between is as even as it can be, where a crease inwards lets little through (like the random walker of Grady, 2006, on the triangles of the skin). So the line between the hands falls into the creases, also between fingers of both hands.
- Where the line has to cross flat skin without any crease, there never was a hand: the model has only a smooth lump. That skin is nobody's and is made new.

## How a hand is made whole (partHands.ts, roundSkin.ts)

- What the good hand shows stays exactly as it is.
- What lay on the other hand is closed. Under the back of the hand a palm is wished for, about half a wrist thick and round towards the rim. The skin that fits the known skin and this wish best, and bends the least, is taken (smooth signed distance: Calakli and Taubin, 2011).
- The other hand is taken away down to its wrist, and its arm ends flat there.
- The good hand is mirrored so that one arm becomes the other, and put on. It has the same size: a person's hands are alike. Over 0.6 of the wrist's width around the join the skin is made new in the same way, close to the skin at both ends, so there is no step.
- Both arms are turned aside until there is about a third of a wrist of air between the hands: an arm of a body at its shoulder, as Pose does it; a glove that is a piece of its own about its far end. When the shoulder would touch the body, the arm bends further down instead. Turns of 5 to 70 degrees, straight to the side or also forward or back, are weighed against each other: how far the arms go, how much one hand hides the other as seen from the front, and how much of them lies in a skirt or another part. The one that costs least is taken. Strict rules in a fixed order were tried first: they stretched the arms of a figure far forward only to keep every rule. Within two widths of the wrist of the place where it turns, an arm may reach into what it hangs on; all the rest of it and both hands are looked at, however small the turn (a turn of 5 degrees once passed as free with a quarter of a hand in a wall). When something still reaches into another part, the tool says that an arm touches something. Parts in groups are looked for where they are seen, and hidden groups are left out.
- A glove, or another arm that is a piece of its own, turns where it lies against the arm, so its seam does not fit any more. The tool says so, Pose keeps saying so, and the check before printing says so too, until Undo. This is kept in memory only: after the design is opened again it is not said any more.
- Small pieces that were cut loose at the hands are dropped. What was a piece of its own before, such as a button or the light in an eye, stays.
- The figure is set back on the plate afterwards, as after Pose.
- The mirror image has the colors of the good hand, and new skin the color of the skin beside it.

All sizes are shares of the wrist's width (`partHandsDefaults`), so a small figure is treated like a large one.

## Limits

- The hands must have grown to each other only. Hands that have grown to a dress as well must come free of it first, or the figure is split first and the arms are parted after that.
- It is for two arms of about the same thickness. Hands holding a flower or a cup are not meant.
- The palm is a guess: a plain, slightly hollow palm without lines or a separate thumb underneath.
- An arm that is a part of its own, such as a glove, turns about its far end. Its seam to the next part, and any peg there, does not fit any more after that and must be made again.
- A model with holes in its skin must be repaired first.
- Nothing is known yet about how such hands print. No print was made.
- Computer sizes only.

The methods named here are published; no program code was copied.
