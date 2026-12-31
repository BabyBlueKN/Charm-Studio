## Changelog

### 2026-12-29 3D Imagine: one layout for all six steps

- The six steps look like one program now. Far left are the steps, beside them the tools of the step with a word on each, in the middle the model, at the right the parts. The model keeps its place and its size when the step changes, and in Edit it is drawn as smooth as in the other steps.
- Every step has one button at its foot for what comes next, such as "Next: Split", up to the plates. It leaves out a step that has nothing to do.
- Edit has its tools in a panel as wide as the others, with their names. "Hide names" gives the slim column back. What was folded in the slim column is not taken over into the panel.
- The tools for cutting are in Split only, and no longer over the model in Prepare, Paint, Join and Print. The window of a cutting tool has its panel at the left.
- Size is the first thing in Prepare.
- Gone, because they did the same as a button beside them: "Plan the parts" (it is "Split it for me"), "Print it" in Paint (it is the button at the foot), and the arrow back at the head of the panel (New shows the start page).
- Words: "Export" is "Download", "AI" is "Ask AI", "Objects" are "Parts" in Edit. The line at the bottom of Edit says what is selected and when it was saved; the grid and where new shapes land are behind "Building aids".
- A step with nothing open says what it is for. "Draw around it" says that the dots go all the way round the part.
- On a narrow window the parts stand with the tools; on a phone, in the layout for computers, the model is above and the step below it, and no words lie over each other.
- The plan of "Split it for me" asks "How many parts?" over the slider for fewer or more, and says after each change which parts are new and which were joined to another or divided.
- The name of the chosen part is read whole in the list of parts, also in Edit.
- An empty "New design" that was left behind is no longer in the row of open designs in 3D Imagine. A design that was emptied stays there, as Undo can bring it back.
- "Open a 3D file" takes 3D files on the empty Print step too, and the model opens at Prepare.
- While the place for a word on the model is chosen, the arrows of Move are away.
- From Print, Edit shows the model from the side one looked from last, as from the other steps.
- In Print the "?" of a setting stands beside its choice and no longer on it in a small window.
- A gray step says why when it is pressed, and offers to open a 3D file.
- Messages lie over the model and no longer over the buttons of a step; the quick preview's note and the hints in Edit keep clear of "Ask AI".
- Settings that came with a file from Bambu Studio have a line of their own, "Settings from boat.3mf", in Edit and in Print, also once they are not used. It opens the window where they are seen, used or left out.
- Looking at those settings changes nothing in Print. For a 3D model that was cut or changed since, they cannot be chosen, and the window says why. Where a design is printed without the loose pegs of its model, Print says so.
- For a 3D model, Edit shows the printer and its plates again when there is a second plate, when a part does not fit, or when the file brought settings. Otherwise they are in Print, and under Download in "Printer, filaments and plates…".
- A saved design and a 3D file chosen together on Print both open.
- With large letters the two choices "Natural parts" and "Every color its own part" stand below one another, and the names of the four ways to cut no longer lie on their text.

## Test results

### 2026-12-29 A walk from a file to a print by the words on the screen

- New test `by-words.spec.ts`: a made-up bear is opened, made 90 mm tall, repaired, split with one arm left on, painted, joined and saved for the printer, and in a second walk a wrong color is mended and an arm is cut off along a drawn line. Everything is found by its words only, at computer and phone size (the drawn line at computer size), with the check for screen readers. It counts the presses and fails when a job needs more than before the change.
