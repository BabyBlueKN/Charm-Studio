## Changelog

### 2026-12-29 Nothing typed or chosen is lost on the way to a cookie

- Starting a cookie: a name, a list of names or a picture with everything set for it is still there after a look at another way to start (Shape, Picture, Name), and after Escape or the cross. It goes when the cookie is made, with Cancel, and with a reload. Before, a look at Shape threw the picture or the name away.
- "One name" and back to "Several names" keeps the whole list. Before, only the first name was left.
- Saving waits for words that are still being drawn. Before, words changed just before saving were on the screen, and the file had the old ones. The same for STL, STEP, the Print page and the phone.
- Phone: words typed under Words are put on the cookie when somebody goes on without a tap on Add. Before, they were gone. A name typed under "Write a name" stays while looking at the shapes.
- The page "Save for printing" names lines that are too thin, as the check does. Before, the check said "1 thing to look at" and that page said nothing.
- No size of the cookie standard changes, and saved designs open as before.

## Test results

### 2026-12-29 The way of a cookie

- New browser test `cookie-way.spec.ts`: from a library shape, a picture and words to the file and back, with Undo and Redo at every step, a reload and My designs, at 1366 px and with touch at 390 px; the sizes of the parts in the saved file are those on the screen.
- NOT TESTED: no print and no slicing. An iPhone or Safari was not tried.
