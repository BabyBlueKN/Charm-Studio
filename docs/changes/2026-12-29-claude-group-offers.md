## Changelog

### 2026-12-29 - 3D Splitter - Grouping asks, lines are shown smooth, scraps stay on

- **What lies between is offered.** When the selected parts do not touch, the plan names what is between them and asks whether to take it along, instead of only refusing. Up to two parts are offered. A locked one is named, not offered. Where only the body lies between, it is refused as before. One part that joins all of them is found also when smaller ones would join them one by one.
- **A line drawn by hand is shown smooth** in the plan, no longer in teeth along the triangles: it is the same even line that the cut lays there. Also after more or fewer parts, and when the model is opened again. Only the picture changes, not what is in which part. A plan without such a line is shown as fast as before.
- **A scrap stays on.** Split by colour leaves a colour with less than 20 mm² of skin on the part it touches most, and says so. Eyes, eyebrows and a mouth stay parts of their own however small they are. Scraps that lie side by side stay together. Several of one colour are told in one line, as spots.

## Test results

### 2026-12-29 - grouping asks, smooth lines, scraps

- **Unit tests**: the part between two sleeves is found and makes them one, two that are needed are each named once, and more than the limit are not offered; a slanted drawn line across the triangles is shown within 0.1 mm of straight, with no skin lost, also with one or several parts lit up and with another part lying on it; a scrap goes to the part beside it with no skin of any other part changed. On a made-up sheet one part that joins four is offered though three smaller ones are nearer, and scraps side by side go to the same part; both failed before.
- The 20 mm² is chosen by eye, NOT TESTED in print.
- **Spots of one colour**: told as two rows with the same key before (found by the browser test shape-parts in the full run), one row now, with a unit test.
