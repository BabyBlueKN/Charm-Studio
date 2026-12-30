## Changelog

### 2026-12-29 Small losses on the way to a cookie

- Words typed in the Add window for a stamp are still there when the window was closed in between. They go once they are on the stamp, or with another design.
- Saving the design as a file waits for words that are still being typed or drawn. Before, the file had the old words.
- A reload while words are being typed or drawn does not lose them: the letters are made when the design is open again.
- A change made while a file for printing is being written is not called saved. The page for saving, the Print page and the phone compare with the design that is really in the file.
- Phone: the Save step names lines that are too thin, also after a reload.
- No size of the cookie standard changes, and saved designs open as before.

## Test results

### 2026-12-29 Small losses on the way to a cookie

- Four new browser tests in `cookie-way.spec.ts`, one for each point above (the design file and the reload share one). They fail on the code from before.
- NOT TESTED: no print and no slicing. A window closed on an iPhone was not tried.
