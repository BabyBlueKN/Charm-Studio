## Changelog

### Draw around it: look behind what is in the way

An arm before a skirt or a braid before a dress can be faded while the dots are put: hold B with the pointer over it, or press Look behind and click it, also with a finger. All that is nearer than the skin behind it is faded, and the dots go on that skin. Where nothing is found behind, it says so. The key is in the list of shortcuts.

## Test results

### LOOK-BEHIND-1, 2026-12-29

- Browser test on a made-up post with an arm 6 mm before it, in both themes: a click on the arm, a click behind it with B held, by the button with the mouse, and by the button with a finger. The dots behind lie on the post, 20 mm from its middle. Axe without findings.
- Unit tests for where the view is cut: between the first thing and the next, things that lie in one another count as one, two parts that touch are two, and nothing where the two are one piece.
