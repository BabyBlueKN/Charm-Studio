## Changelog

### 2026-12-26 - Small gaps in Prepare, engine only

Opens a printable gap of 0.4 mm where a separate thing, such as an arm or something held, touches the body. The thing moves off the body as a whole, by at most 1.2 mm, and the shift runs out to nothing where it stays attached. The outline is first laid into the crease between the two, because a colour often runs up the wall. The body then gets one smooth skin over the contact and the thing gets the same skin on its underside, with its new edge rounded. No point of the model moves more than 2 mm, rounded edge included, and the result says how far. Under a narrow thing such as a finger the rounding is narrower, so that it is not hollowed out.

It refuses in plain words, and leaves the model as it was, when the wall behind any contact is thinner than 0.8 mm, even in one spot, when something that already runs through itself would do so further, when a contact lies so close to the joint that it would not come free, when the air is too narrow anywhere further than 3 mm from the joint, when triangles would fold onto each other, or when there would be more than 4 million triangles. Colours stay on their own side and come from the contact they lie at. The work can be stopped. Not connected to the app yet. All sizes are NOT TESTED in print.

## Test results

### 2026-12-26 - Small gaps after an independent review

The review named 14 points; each was checked with a made-up shape first. 34 tests pass; 17 of them are new since the review, and 15 of those fail with the version before. They cover a thin plate behind a narrow contact, a coarse bar held at its short end at 0.4 and 0.6 mm, a contact right beside the joint, a beam near the far part of a large triangle, colours at stripes and at two contacts close together, folded triangles and hollows, the distance moved, a model 2.2 m from the origin, the order of the triangles, wrong sizes, broken models, the size limit and stopping.

A second review found 8 more. All held up, 7 shown with a made-up shape: a pit of 0.1 mm behind a contact, a needle just beyond the joint, new points left out of the distance moved, another result for another order of the triangles, a crossing pushed from 0.02 to 0.06 mm, two tips that share a point, and the size limit met too late. The eighth, a list too long for one call, was fixed from reading. The last checks now cover all that changed instead of the pairs the work keeps track of. 9 tests are new; 43 pass.

Private figures at 0.4 mm on a busy computer: two pairs of arms and one held thing came out as one closed shell with no new crossing deeper than rounding and at least 0.44 mm between the skins further than 3 mm from the joint, in 19 to 35 s. The furthest any point moved was 1.11 mm. Close-ups from eight sides show no crack, spike or saw tooth; fingertips that were sunk into the body end a little shorter and flatter, and a small lip stays at one joint. A model of 2 million triangles took 40 s and 1.3 GB in all. A fourth figure was refused after the first review, with the arms alone as well, because the body behind the contact is thinner than 0.8 mm in places; it was not run again.

All tests of the mesh package: 1091 of 1092 pass. The other one, in `unseen.test.ts`, which does not use this tool, ran past its limit of 60 s on the busy computer by itself as well, and passes with a longer limit.

No interface, browser, slicer or print check.
