## Changelog

### 2026-12-26 - Small gaps in Prepare, engine only

Opens a printable gap of 0.4 mm where a separate thing, such as an arm or something held, touches the body. The thing moves off the body as a whole, by at most 1.2 mm, and the shift runs out to nothing where it stays attached. The outline is first laid into the crease between the two, because a colour often runs up the wall. The body then gets one smooth skin over the contact and the thing gets the same skin on its underside, with its new edge rounded. No point of the model moves more than 2 mm, rounded edge included, and the result says how far. Under a narrow thing such as a finger the rounding is narrower, so that it is not hollowed out.

It refuses in plain words, and leaves the model as it was, when the wall behind any contact is thinner than 0.8 mm, when a contact lies so close to the joint that it would not come free, when the air is too narrow anywhere further than 3 mm from the joint, when triangles would fold onto each other, or when there would be more than 4 million triangles. Colours stay on their own side and come from the contact they lie at. The work can be stopped. Not connected to the app yet. All sizes are NOT TESTED in print.

## Test results

### 2026-12-26 - Small gaps after an independent review

The review named 14 points; each was checked with a made-up shape first. 34 tests pass; 17 of them are new since the review, and 15 of those fail with the version before. They cover a thin plate behind a narrow contact, a coarse bar held at its short end at 0.4 and 0.6 mm, a contact right beside the joint, a beam near the far part of a large triangle, colours at stripes and at two contacts close together, folded triangles and hollows, the distance moved, a model 2.2 m from the origin, the order of the triangles, wrong sizes, broken models, the size limit and stopping.

Private figures at 0.4 mm on a busy computer: two pairs of arms and one held thing came out as one closed shell with no new crossing deeper than rounding and at least 0.44 mm between the skins further than 3 mm from the joint, in 12 to 37 s depending on what else ran. The furthest any point moved was 1.12 mm. Close-ups from eight sides show no crack, spike or saw tooth; fingertips that were sunk into the body end a little shorter and flatter. A model of 2 million triangles took 36 to 43 s and at most 1.4 GB in all. A fourth figure is refused, with the arms alone as well, because the body behind the contact is thinner than 0.8 mm in places.

No interface, browser, slicer or print check.
