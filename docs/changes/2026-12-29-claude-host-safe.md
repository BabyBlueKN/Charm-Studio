## Changelog

### 2026-12-29 - Pictures go to a locked Codex, and nothing private stays or leaks

- Photo redraw and Generate now start Codex exactly as the chat does: read-only, no shell, no web search, no connected services, no settings of the user, and with a short list of surroundings without the server's secrets. Words inside a picture can use nothing. Before, the drawing step could run commands, and every step had the user's own services and the secrets of the server.
- Codex can save no file that way. The helper takes the drawn picture from Codex's own folder, by the number of the run, and deletes it there. The angle comes with the answer.
- Temporary photos also go when a job could not begin. What a crash left is deleted at the next start; the folders of another server that still runs stay.
- The answer of the redraw no longer says where the picture is kept, and errors no longer pass on the computer's own words: both could hold the name of the user. The line "Saved as" under a drawing is gone with it.
- A broken request no longer ends a redraw that is being planned, and a full disk no longer ends the local server when Generate looks at pictures.
- docs/DEPLOYMENT.md says plainly that every program that runs on the PC as the owner is trusted, for designs and slicing too.
- Left as it is: the page still pairs with the local helper without a code. Asking for one would make signing in harder.

## Test results

### 2026-12-29 - Locked Codex for pictures

- With a pretended Codex that records its arguments and surroundings: every step of the redraw and of Generate begins with the flags of the chat, none may write, and no made-up secret and no `CHARM_` setting reaches it. The picture is taken from the pretended `generated_images` and nothing stays there.
- Against the server code of before, the new tests fail, among them the ended redraw, the server error without a temporary folder (an unhandled error, then no answer) and the path in the answer.
- Unit tests of the touched files: 71 passed, 1 skipped (the check of the installed Codex, not found in time on a busy PC; it passed when run again).
- Once with the real Codex 0.180 and words only, no picture sent: locked like this it drew a circle of 1254 x 1254 points, which was taken, and answered with the angle.
- One whole redraw with the real Codex and a picture made in code for this (a snail with a square hat on its shell, three stripes, one antenna shorter; the request named none of it): the first drawing already shows all of that in the same places and proportions, so the locked Codex uses the attached picture. Two rounds, 2 min 23 s, passed the check; nothing stayed in the temporary folder or in Codex's.
- `node tools/test-charm-mcp.mjs --browser` passes again as a whole, with a pretended Codex that keeps its picture where the real one does; no Claude is offered to it, so the photo of the test goes to nobody. It had fallen behind the app in other places too (names in the status, 10 tools, the way to the picture page, the list of pieces), and follows them now.
- Not tried with the real Codex: Generate with wishes, and a second attached picture. Self-review only.
