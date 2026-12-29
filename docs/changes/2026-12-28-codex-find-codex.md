## Changelog

### 2026-12-28 Photo redraw with ChatGPT or Claude

- The helper checks for installed programs, including the newest available Windows Store Codex executable. The photo page names the recipient before sending, remembers the choice and skips the picker when only one is available.
- Drawings by Claude have not been tried live yet: no real photo was sent to it, only stand-ins. The page says so beside the choice.
- A helper that is a script (`codex.js`, `cli.js`) is found on Mac and Linux too. It only has to be readable, because Node runs it; before, the search asked for the permission to run it by itself and said that nothing was installed. Where no helper is installed, the page says what to install and how to start.
- Claude receives one photo inline with tools disabled. The page rebuilds allowed SVG shapes, groups, transforms and local clip paths within size limits and makes a PNG for the usual preview. ChatGPT keeps its existing check and repair rounds.
- Harmless extras in Claude's drawing are left out instead of refusing the whole drawing: unknown attributes, a title or description, the size beside a viewBox, `px`, percentages, and black or white written another way (`#111`, `rgb(0,0,0)`). Scripts, styles, links, pictures, grey, color and see-through parts are still refused. The point that a part is turned or mirrored about is kept, and a part in the current color gets the black or white that is set on it or round it. What the page cannot redraw as it was meant is refused instead of left out: another paint order, another box to turn in, and parts shown in some languages only.
- Claude's drawing is kept in the redraws folder and measured for lines that are too close together, with the same words as one by ChatGPT. When the gaps are wide enough, the page says that only those were judged and points to the notes, where thin lines are named. The page still says to compare it with the photo.
- The page says for both helpers that each drawing uses some of the person's allowance.
- A photo is drawn anew before it is sent: at most 2576 points along its longest side and 3.75 MB, the right way up, and without the place and camera a phone writes into it.

## Test results

### 2026-12-28 Photo redraw (find-codex)

- All 17 focused Vitest tests passed with one worker, including simulated installations, a failed Store query, paired requests and stand-in command line programs.
- Three focused Chrome tests passed with one worker and fake helpers. They covered recipient selection and recall, rendered line art, hostile SVG and the ChatGPT picture import. Loopback access was blocked, so the tests used in-process middleware and intercepted browser requests.
- No photos went to a service. Live sign-in, Store discovery on a real installation and live drawing quality remain unverified. Independent review is pending.
- Vite configuration loading, TypeScript and ESLint on the changed source and tests passed.
- Lead, 2026-12-29: Claude is the first choice where both are installed (owner), and notes inside a drawing are taken out instead of refusing it. 17 unit tests and the 3 Chrome tests pass with both changes. On a Windows PC with the Store app, ChatGPT was found in under a second. A live drawing has not been made.
- Points of the second reader, 2026-12-29: 18 unit tests pass, among them one over a real local connection (another origin, host and code refused; a 3 MB photo taken) and one that keeps and measures a stand-in drawing by Claude with two bars too close. Types and ESLint pass. In Chrome: 16 usual ways to write a drawing are taken and drawn right, 27 harmful or unclear ones are refused, and a 3200 by 1600 photo is sent within the limit; the two tests of the photo page pass with stand-in helpers. The limits were read in the Claude documentation (10 MB of base64 text for each picture, 5 MB with some providers, 2576 points looked at); no photo was sent and no live drawing was made.
- Second look of the reader, 2026-12-29: nine drawings with turned and mirrored parts and with the current color are compared in Chrome, point by point, with what the drawing itself shows. All nine come out the same; the version before drew seven of them wrongly. 33 harmful or unclear drawings are refused. A live drawing has still not been made.
- GitHub's full run, 2026-12-29: 13 tests failed, because Linux refused the stand-in scripts for the missing permission. 12 of them fail the same way on Windows when Node is made to judge files like Linux, and pass with the fix, also with neither program to be found. New tests: a script that may only be read, a program that may not be run, and the server and the page with no helper installed.
- Third look of the reader, 2026-12-29: a part with a color of its own inside a group in the current color came out black instead of white. It is the tenth drawing compared in Chrome now; all ten come out the same, and 34 harmful or unclear drawings are refused.
