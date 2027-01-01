## Changelog

### Fixed

- **Split it for me: both legs with the lower body are no longer taken for one leg.** On a made-up astronaut in one color the plan cut through the waist and called everything below it "Left leg", pack and boots with it. What stands in two at some level is both legs; one thick stem still comes off. Now the pack comes off where it lies on the back and the boots at their tops. `limbs.bothLegs` in `packages/defaults`. Not tested on a print.
- **Split it for me: the hair no longer takes the ears along.** An ear that shows through the hair is a part of its own, called an ear. Before, it was taken for paint on the hair, and the hair held 85 mm² of skin on most of the made-up children. When there are too many parts, an ear stays before a fold in something of one color, and so does a small mouth on a figure with such ears. On a figure without them nothing small on the face pushes an arm out of the plan. Not tested on a print.
- **Split it for me: single stripes of a pattern are no parts of their own.** A long stripe, and one that is wide where the cloth lies flat over the shoulders, belongs to the striped thing it lies in. A made-up striped shirt came off in stripes; now it is two sleeves and a bodice. `manyColours.stripeShare` in `packages/defaults`. Not tested on a print.
- **Split it for me: hands held up in front are no longer taken for eyes.** On a made-up child with two braids the shirt was then called the face, and eyes, ears and sleeves had wrong names or stayed on. Not tested on a print.
