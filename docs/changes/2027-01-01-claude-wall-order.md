## Changelog

### Parts without overhangs print inner/outer/inner in the finer profiles (2027-01-01)

- In Quality and Ultra, a part without overhangs prints its outer wall between two inner ones, for a smoother and more exact outside. All other parts print inner/outer as before, as overhangs hold better that way. Speed and Balanced do not change.
- In a design without cookie parts the same goes for "Fine" and "Fine only where it matters".
- The Print page says it under "How should it print?": "Order of walls", with how many parts have the finer order.
- Overhang: skin that leans out more than 25 degrees from upright, as the part lies, above the plate; up to 1 mm² of crumbs does not count. At 25 degrees and layers of 0.2 mm a fifth of a line lies over nothing.
- Needs three walls. With fewer, with fins, ribs, a thin post or other support of ours as part of it, and for test samples the order stays inner/outer.
- Cookie cutters, stamps and handles keep the settings of their standard, also those of older saved sets. A file that is opened with print settings of its own keeps those.
- A color stays one object: the order is said at the part.
- Checked in Bambu Studio 02.09 on four made-up blocks of two colors for the A1 with 0.4 mm: in Quality the three without overhangs ran inner, outer, inner in every layer between the closed bottom and top, and the one that leans out by 37 degrees inner, inner, outer. In Balanced all four ran inner, inner, outer. NOT PROVEN by a print. Most parts of a figure have an overhang somewhere, so this mostly changes blocks, letters, buttons, rods and bases.
- Code: `wallOrder.ts` and `wallOrderDefaults`; tests in `wallOrder.test.ts`.
