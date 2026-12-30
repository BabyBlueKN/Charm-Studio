## Changelog

### 2026-12-29 Large designs are kept, and no design takes the file of another

- A design of more than 127 MB can stay open. Until now the page crashed about a second after such a design was opened, because Chrome takes at most 133,169,152 bytes in one value of its database, and a value that is refused beside another write takes the whole tab with it. Long texts go in as a Blob now, which does not count towards that. Short ones are stored as they always were, so nothing that is kept has to change.
- A design can be up to 500 MB, and what was saved always opens again. Until now a design of more than 256 MB was saved without a word and refused when it was opened. Saving looks at the same limit as opening, before a file is chosen or anything that was kept is replaced, and says what to do.
- A design that is not a model may be of any size up to that limit too: until now one of more than 64 MB was saved and then refused.
- A copy that the browser kept and that cannot be opened (for example written by a newer version of the app) is told at the start, with the reason, and can be saved as a file as it is. Until now it was passed over in silence. A design that is opened later does not take its place, also when the copy was in the small store that a closing page writes.
- Two designs in two tabs and one file: Save asks before the second design takes the file of the first. After a yes the first has no file any more and asks where to save. Until now it wrote over the second one at its next save, without asking.
- After a no, or when the write fails, the first design is written back into its file, because Chrome empties a file as soon as it is chosen. When that does not work either, it counts as not saved, and that is said. The same for a design whose own file was chosen again.
- Copying a design of My designs, or moving it apart, that cannot be read leaves no entry without a design behind.

## Test results

### 2026-12-29 Designs that were lost or not opened again

- On the code before, 8 of the 9 first tests failed: 268 million characters saved and refused, more than a browser can hold failing with "Invalid string length", a copy that does not open passed over, an entry without its design, and three writes to one file with two choices and no question.
- Measured in Chrome with a text of 120, 135, 144, 240, 288, 384 and 480 MB: one value in the database is refused from 135 MB on, and the page crashes when another write is pending beside it. As a Blob, 144 to 480 MB were kept and read back. Writing and reading as JSON, as a file and between a page and a worker work up to 480 MB.
- In the browser, with real files (`projects-safe.spec.ts`): a design of 288 MB is saved, opened from its file, changed, and is there after a reload, the same to the last character; two designs and one file; a copy that does not open is told and saved as a file. The first crashed the page before.
- With a Save window that empties the chosen file as Chrome does, 6 tests of `sameFile.test.ts` failed before the first design was written back; 2 of `tooLarge.test.ts` failed before the copy in the small store got a place of its own. The Save window in the tests is a stand-in: the real one was not tried.
