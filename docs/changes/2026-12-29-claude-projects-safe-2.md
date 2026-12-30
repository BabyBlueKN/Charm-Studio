## Changelog

### 2026-12-29 An earlier copy is said to be one, larger designs between devices, and saving without a pause

- A design that is newer on the computer and cannot be fetched opens as the earlier copy that is here, and that is said now, with its date and "Try again". The newer one then takes its place, and what was changed meanwhile stays as a design of its own. When the earlier copy was changed and kept here already, Try again leaves it on screen with its steps for Undo, and says that the newer one comes beside it. The same when one is copied or printed together with others. Until now the earlier one opened without a word.
- A design of up to 128 MB goes to the other device (until now 32 MB). One that is larger, or a folder that is full, is said with the sizes. A full folder was tried again every minute without a word. It is told once now, for all designs that wait, and they are tried again later. Several large designs that arrive at once take turns, so the program on the computer does not run out of memory. Who may ask, the names and the limit of the folder are as they were.
- Saving and keeping a large design no longer holds the page up: the points and triangles of its models are written once, in a worker, and are used again until they change. The file is the same to the last byte.
- A model file of more than 127 MB can be opened in the 3D Splitter and is still there the next day. Until now the page crashed while such a file was being kept (files of up to 300 MB can be opened). Large files go into the browser's database as a Blob; those that are kept already are read as before.
- What a step of a split made is only kept up to 120 MB in one piece (until now 256 MB). A larger one crashed the page in the same way. It is worked out again instead.

## Test results

### 2026-12-29 Earlier copies, the size between devices, and the pause while saving

- Between devices, measured with the program that serves the app: 32, 128 and 192 MB there and back take it 0.5, 0.9 and 1.3 GB and hold it up for 0.6, 1.9 and 3.3 s. At 256 MB it ends ("Zone Allocation failed"), because a design travels as a text inside JSON. So the limit is 128 MB. What an actual phone bears was not measured.
- In Chrome a design of 288 MB took 0.7 s to write as one text and 1 s more to become a Blob. Now the page stands still for 0.13 s while it is kept and saved, against 0.73 s for the text alone (`projects-safe.spec.ts`).
- Tests: the earlier copy is told, tried again and replaced; a design of more than 32 MB there and back (refused before with 413); the pieces of a design are the same as `serializeProject` to the last byte, also with colors, broken lines and letters outside Latin; an earlier state that takes long is never written over a later one.
- A model file of 160 MB in the browser (`projects-safe.spec.ts`): on the code before, the page crashed before the model was kept; now it opens again after a reload, the same size to the last byte. A split result of 140 MB crashed the page before, 120 MB did not; now 140 MB are refused and the page goes on.
