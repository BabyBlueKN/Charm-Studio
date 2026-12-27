## Changelog

### 2026-12-26 - Small gaps in Prepare, engine only

Opens a printable gap of 0.4 mm where a separate thing, such as an arm or something held, touches the body. The thing moves off the body as a whole, by at most 1.2 mm, and the shift runs out to nothing where it stays attached. The outline is first laid into the crease between the two, because a colour often runs up the wall. The body then gets one smooth skin over the contact and the thing gets the same skin on its underside, with its new edge rounded. No point of the model moves more than 2 mm, rounded edge included, and the result says how far. Under a narrow thing such as a finger the rounding is narrower, so that it is not hollowed out.

It refuses in plain words, and leaves the model as it was, when the wall behind any contact is thinner than 0.8 mm, even in one spot, when something that already runs through itself would do so further, when a contact lies so close to the joint that it would not come free, when the air is too narrow anywhere further than 3 mm from the joint, when triangles would fold onto each other, or when there would be more than 4 million triangles. Colours stay on their own side and come from the contact they lie at. The work can be stopped. Not connected to the app yet. All sizes are NOT TESTED in print.

## Test results

### 2026-12-26 - Small gaps after an independent review

The review named 14 points; each was checked with a made-up shape first. 34 tests pass; 17 of them are new since the review, and 15 of those fail with the version before. They cover a thin plate behind a narrow contact, a coarse bar held at its short end at 0.4 and 0.6 mm, a contact right beside the joint, a beam near the far part of a large triangle, colours at stripes and at two contacts close together, folded triangles and hollows, the distance moved, a model 2.2 m from the origin, the order of the triangles, wrong sizes, broken models, the size limit and stopping.

A second review found 8 more. All held up, 7 shown with a made-up shape: a pit of 0.1 mm behind a contact, a needle just beyond the joint, new points left out of the distance moved, another result for another order of the triangles, a crossing pushed from 0.02 to 0.06 mm, two tips that share a point, and the size limit met too late. The eighth, a list too long for one call, was fixed from reading. The last checks now cover all that changed instead of the pairs the work keeps track of. 9 tests are new; 43 pass.

A third review found 7 holes in the same last checks; all held up and each has a test that fails with the version before. A pit of 0.1 mm close to the edge of the contact passed, as did a crossing far along a long triangle of which one corner moved, a crossing that ends exactly on the sides of both triangles, a sound wall that went from 0.81 to 0.77 mm, and two fans at one point on the underside. A large triangle that passes the joint with its middle was refused for nothing, and the edge of a contact was prepared without a stop. The finished model is now judged by one separate function in `gapCheck.ts`, against the model as it was, over every triangle near a change.

That function is compared with a slow, plain check on made-up bars and plates of random size and place, with pits from below and above and posts beside them. 24 of them are tests. 450 more were run by hand: no result had a crossing, too little air or two fans at a point; one with 0.63 mm under a slanted pit was accepted, where the pit breaks out beside the bar and leaves the point of a wedge rather than a wall; 2 of about 110 sound ones were refused for nothing. The comparison found faults the review had not: a web of 0.2 mm under a slanted pit, lips thinner than 0.1 mm on the thing beside the joint, and crumpled skin at a rounded edge. The rounding now fades out towards the joint, and what is left of such places is drawn smooth or refused. 81 tests pass.

With this version two pairs of arms came out as before, in 43 and 62 s with the checks' listing on: one closed shell, no new crossing deeper than rounding, 0.44 and 0.46 mm between the skins. The held thing of one figure, accepted before, is now refused, because a lip of the body 0.2 mm thick stays beside its edge; that is still open. Close-ups, 2 million triangles and the other figures were not run again.

The version before, on private figures at 0.4 mm on a busy computer: two pairs of arms and one held thing came out as one closed shell with no new crossing deeper than rounding and at least 0.44 mm between the skins further than 3 mm from the joint, in 19 to 35 s. The furthest any point moved was 1.11 mm. Close-ups from eight sides show no crack, spike or saw tooth; fingertips that were sunk into the body end a little shorter and flatter, and a small lip stays at one joint. A model of 2 million triangles took 40 s and 1.3 GB in all. A fourth figure was refused after the first review, with the arms alone as well, because the body behind the contact is thinner than 0.8 mm in places; it was not run again.

The version before, all tests of the mesh package: 1091 of 1092 pass. The other one, in `unseen.test.ts`, which does not use this tool, ran past its limit of 60 s on the busy computer by itself as well, and passes with a longer limit.

No interface, browser, slicer or print check.
