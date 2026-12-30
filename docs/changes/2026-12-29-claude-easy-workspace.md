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

## Test results

### 2026-12-29 A walk from a file to a print by the words on the screen

- New test `by-words.spec.ts`: a made-up bear is opened, made 90 mm tall, repaired, split with one arm left on, painted, joined and saved for the printer, and in a second walk a wrong color is mended and an arm is cut off along a drawn line. Everything is found by its words only, at computer and phone size (the drawn line at computer size), with the check for screen readers. It counts the presses and fails when a job needs more than before the change.
