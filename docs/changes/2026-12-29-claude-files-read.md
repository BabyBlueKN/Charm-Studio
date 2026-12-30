## Changelog

### 2026-12-29 Files from other programs are read whole, or the app says what is missing

- A 3MF with a part that has no shape in it opened without that part and without a word. It is now named: "1 part of this file has no shape in it and is left out: Arm." A 3MF part file that stops too early, and thin bars (a beam lattice), are told too.
- An STL in words that was cut off, an OBJ face with fewer than three corners, curved surfaces in an OBJ and a GLB whose list of triangles ends in the middle of one opened as if they were whole. They still open, with a sentence that says what is missing. In an STL a triangle that lost a point no longer takes points of the next one.
- The 3D Editor says it in the window before opening, the 3D Splitter in a message, and the Print page among the notes on the files it was given.
- A GLB, or an STL that holds numbers instead of words, that was cut off is still refused with a reason: what is left of it cannot be told from a file that is no model.
- Colors of a GLB: at and past the edge of its picture the app now does what the file says (the last dot goes on, or the picture goes back as in a mirror) and no longer always begins again at the other side. A picture that is written into the file as text is read; before, the model had no colors.
- Names from a 3MF with accents, emoji and signs written as codes (`&#233;`) arrive as they were typed, also when a part lies in a file with such a name. A file name is no longer cut through the middle of an emoji, and half a sign or a control character in a name can no longer make a saved 3MF unreadable.
- Files that opened well before open the same.
