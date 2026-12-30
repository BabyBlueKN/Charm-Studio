## Changelog

### The project is the same from Plates and from Parts

Plates turns the parts so that they print well, unless someone chose otherwise. "Save the project" beside the parts wrote them as they stand in the model. Now both give the very same file, with every part as Plates shows it, whichever half was opened first. The STL files of Export stay as the split is. The card "On the plate" says "Turned on Plates" then, and no longer "As they are".

A part that was laid on another side because it could fall over says so again, and from what height, instead of only "Stands by itself while it prints".

## Test results

### Both project files, part by part

`split/printHalves.test.ts` makes both projects of a block with a leaning arm and compares every part and setting in them: with Parts first, with Plates first, with Plates opened while the file is made, and with parts that a person left as they stand. Two of its three tests failed before the repair, and the third fails when the last page to leave does not wait for the other. `holding.test.ts` checks that the words are the same whichever way the arm came to lie there. In the browser `print-tab.spec.ts` saves both files of the same arm, and the STL files before and after.
