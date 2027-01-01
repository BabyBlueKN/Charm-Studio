# Chat with Claude or Codex

Open **AI** in your usual local Charm Studio window. Charm checks for Codex signed in with ChatGPT or Claude Code signed in with Claude.ai when the page opens. No terminal, pairing code or API key is needed for chat. If neither is ready, sign in to one and choose **Check again** in Settings.

On Windows, the copy of Claude Code inside the Claude desktop app cannot be used here. Install the Claude Code command-line tool, run `claude` once in a terminal and sign in with your Claude.ai account. Charm finds it in `%USERPROFILE%\.local\bin`, in npm's global folder, or on PATH. To use another copy, set `CHARM_CLAUDE` to its full path before `npm run dev`.

Choose **AI** near the upper right of Cookie Cutter, 3D Editor or 3D Splitter. Drag the title to move the window. Close it with **×** or Escape. Reopening it brings back the conversation for this design until you reload. Closing the window lets an answer finish. Use **Cancel** to stop waiting. Anything already sent may have reached the provider.

**Settings → Claude and Codex** shows the connection and lets you pick a signed-in app. If both are available, Codex is selected first unless you chose Claude. Use **Check again** after signing in. The pairing code is a private introduction between this browser and the helper on the same computer. Normally they exchange it automatically. Only use **Connect by hand** if you were given a private helper code. Never put it in a message.

Each send shares your message, up to ten recent conversation entries, the workspace, view, selected part names and sizes, and relevant piece, cookie step or Splitter details with the chosen provider. The **Sees** line summarizes the current selection. Chat sends no pictures. The separate Splitter link below has its own picture permission. Avoid typing private information or putting it in part names.

### What you can ask for

- **Cookie Cutter, with a cookie set open.** Change the stamp's pieces: add shapes, words or saved shapes, move, resize, delete, mirror, merge, cut one piece out of another, change heights or fix thin parts. This works for a stamp made from a picture too: the first applied change splits the picture into pieces in the same undo step. With the cutter, a handle or nothing selected, the change goes to the set's stamp. Size and height changes work as before.
- **Cookie Cutter, empty project.** Start a cookie: “Make a 70 mm heart cookie with Emma on it.” Charm picks one of the ready-made shapes, sizes it, fits the words inside the border and thickens thin letters. The whole set is one undo step. A name-only cookie (“a cookie that says Mia”) uses the same builder as the phone screen.
- **3D Editor.** Add boxes, cylinders, spheres, cones and the other basic shapes, or 3D letters (they can be shrunk to a maximum width). Resize, move, rotate, copy, recolour or delete parts, make a part a hole and combine parts (join, keep the overlap or cut one out of the others). Charm checks the whole request on a copy first and applies it as one undo step. Parts the chat places on purpose stay where it put them.
- **3D Splitter.** The cutting steps described below.

Ask for one change at a time. For example, select a stamp and ask “Make the raised detail 2 mm high.” Charm checks the draft, then offers **Apply** and **Reject**. Automatic application is off by default, lasts only for this session and requires a warning-free draft. Region moves always need review. Splitter steps run immediately as in the existing link. Use Undo to take a step back.

For external MCP clients, run `npm run mcp` with Node 26 and use the companion preview it opens. Each address has its own local designs. **Stay connected** separately shares the current editable stamp or cutter with paired external clients after each change. It is optional for chat. The helper prints setup instructions for these clients. You can also share once for 45 seconds. Stop the helper with Ctrl+C.

### How the helper works

The normal Vite development server (`npm run dev`, normally http://localhost:5173) enables chat on loopback and generates a fresh in-memory secret each time it starts. Set `CHARM_CHAT=0` to disable it. A network listener requires explicit `CHARM_CHAT=1` and still accepts only local connections using localhost, 127.0.0.1 or [::1] on the listening port. Static builds have no helper. An exact-origin JSON POST obtains a random code valid once for 30 seconds. A second POST exchanges it for a browser session held in memory. Reloading pairs again. The existing external MCP adapter uses its own separate credential. Only use a trusted computer and trusted browser extensions.

The helper checks subscription sign-in locally and starts a fresh CLI process for each message in an empty temporary folder. Prompts travel over standard input. Codex runs ephemeral and read-only with search disabled and user configuration ignored. Claude Code runs without built-in tools, extra MCP servers or session persistence. The helper accepts a text answer with at most one structured Charm proposal. The browser checks the target and uses the existing dimension, artwork, cookie-set, 3D Editor or Splitter commands. Large messages or unsupported CLI versions can fail. There is no automatic retry with another provider.

Pictures for the photo redraw and for Generate go to Codex under the same rules (`apps/web/pictureHelper.ts`): no shell, web search, connected services or settings of your own, and none of the helper's secrets, because a picture can hold words that somebody else wrote. Codex cannot save a file then. The helper takes the drawn picture from Codex's own folder (`generated_images`, by the number of the run) and deletes it there. Temporary photos go when a job ends; what a crash left goes at the next start.

## Older provider setup

Build with `npm run build`. Use a private terminal on the same machine. Provide the following process environment variables from a local secret manager. Do not use VITE_ variables, store keys in this repository or paste provider keys in the browser.

- Set CHARM_ASSISTANT to 1 and CHARM_PAIRING_CODE to a fresh random 32–128 character base64url secret. Use only for this server session.
- For OpenAI, supply OPENAI_API_KEY and CHARM_OPENAI_MODELS. For Claude, supply ANTHROPIC_API_KEY and CHARM_CLAUDE_MODELS. Model allowlists are comma-separated IDs without spaces. Choose a model available to your account supporting function tools.
- CHARM_REQUEST_LIMIT sets the server lifetime attempt limit (1–100, default 10). Each attempt can produce up to 900 output tokens and consumes a slot even if interrupted. Set provider spending limits separately. The companion does not calculate currency costs.
- From the root run `npm run preview -w @charm-studio/web -- --host 127.0.0.1`. Open http://127.0.0.1:4173/?assistant. This origin has separate browser storage from the development server. Use Save and Open to transfer projects.
- Select a stamp or cutter. Expand Charm design assistant, enter your local pairing code and an allowed model ID. Review the fields, then send a request such as “Set the cutting edge to 0.5 mm”. Each send authorizes one external request including the typed prompt and displayed fields. Anything typed in the prompt goes to the provider. No automatic fallback between providers.
- Review the proposed values and worker findings. Apply or reject. Live edit is opt-in for subsequent requests and commits only without warnings. Undo and redo are the standard document controls. Manual edits invalidate proposals. Cancel cannot retract data already sent.
- Stop preview and clear process credentials when finished. Run without the companion for offline use.

The only write tool is set_dimensions. It accepts a changes array of field and numeric value pairs. Stamp fields are backingMm, detailMm, draftDeg and backingClearanceMm. Cutter fields are heightMm, cuttingEdgeMm and clearanceMm. No arbitrary objects, code, paths or printer actions. Calls affect the selected part only. A separate worker evaluates the proposed document before the same validated command is committed. This does not qualify the assembly for manufacture.

The preview plugin uses fixed HTTPS endpoints for [OpenAI Responses](https://developers.openai.com/api/docs/guides/function-calling) and [Anthropic Messages](https://platform.claude.com/docs/en/agents-and-tools/tool-use/implement-tool-use). It requires local origin and bearer authentication. Provider keys stay in the server process. The pairing code is a session secret. Avoid untrusted local applications or browser extensions. The assistant is single-turn, with no persistent provider history, image transfer or currency accounting.

## Optional local MCP

Use Node 26. Set CHARM_MCP_TOKEN to an independent random secret in the server environment in addition to CHARM_ASSISTANT and CHARM_PAIRING_CODE. Provider keys are unnecessary for MCP alone. Configure a trusted local [stdio](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/stdio) client to run `node` with the absolute path to `tools/charm-mcp.mjs` as its sole argument. Supply only CHARM_MCP_TOKEN from the client's secret manager. Never give that client the browser pairing secret or your provider keys.

Open http://127.0.0.1:4173/?assistant&mcp and select the part. Enter the local pairing code and choose Share dimensions. Any client holding that token may now read the displayed dimensions for up to 45 seconds. Treat client data sharing as external disclosure. Cancel to end sharing. The adapter supports discovery and the 2025-11-25 initialize handshake. Use inspect_selection for a snapshot and ticket. Call set_dimensions with that ticket and changes to propose one edit. The client receives a delivery acknowledgment. The browser still rebuilds the draft and requires manual Apply even with live edit on. Changing the document expires the draft. Restart with a new token to revoke a client. No public endpoint, remote OAuth, file access or automatic approval. This subset was tested with a local JSON-RPC harness, not third-party clients.

## The 3D Splitter

Open a model in the 3D Splitter of the window that `npm run mcp` opened and turn on **Let Claude or Codex work on this model**. The same client and secrets are used; there is nothing more to set up. **Copy what to ask** gives a request for the whole way from a file to parts that can be printed.

Five tools: `splitter_state`, `splitter_colours`, `splitter_views`, `splitter_step` and `splitter_advice` (`apps/web/src/ai/splitContract.ts`). Unlike the tools above, steps are carried out at once, since each is an ordinary step that undo takes back. There is no tool to open, save, delete or buy.

- Sizes, colours, part names and the list of owned filaments can be read while the link is on. Pictures only after **It may see pictures of this model**, for that model only. Both go to the provider of the assistant.
- The assistant points at things in numbered pictures (x and y from 0 to 1). A picture is refused once the parts have changed.
- What holds the parts together can be read (`pegs` in the state, with `pegs.magnets`) and set with the step `join`: magnets, a glued peg or nothing, for one joint or for all. Where no magnet fits, the answer says why, and what holds the joint instead: a glued peg, its own seat, or only glue. The safety warning comes with every list of magnets.
- Every request is checked against its schema in the browser. Part names are data. Shop pages must be https, and everything the assistant writes is shown as plain words.
- Prices and stock come from the assistant's own look at the web. Charm Studio does not check them, and says so.
- An answer comes within 40 s. A longer step goes on, and `splitter_state` waits for it. One window and one request at a time (`apps/web/splitterBridge.ts`).

## AI assist on the automatic split

Tick **AI assist** under the tools of the 3D Splitter, then choose **Split it for me**. The app plans and checks the parts by itself. Then Claude or Codex, the one chosen in **Settings**, looks at pictures of the plan and mends it: join two parts, leave one out, add one, move an edge, give a patch to another part, a name or a connector. Nothing is cut before you press **Cut it**.

- Each answer goes through a fixed list of steps (`apps/web/src/ai/assistContract.ts`). The assistant has no tools and cannot open, save, print or buy anything.
- The app measures the plan after each step and takes back what made it worse. At most three rounds and ten minutes; **Stop** keeps what there is.
- **What AI assist changed** lists each change with its own Undo and one for all of them.
- After the cut it looks once more, at the cut parts and at what the check before printing found. Only the parts it changes are cut again, and the check has to come out no worse.
- The box counts as your permission to send pictures of the model to the company of that assistant. It is off until you tick it, and stays as you left it.
- It uses your own Claude or Codex allowance. How much is behind the "?" in the list.
- It works in the window on the computer itself, not on the address of the hosted app.

The design and the limits are in [docs/design/AI_ASSIST.md](design/AI_ASSIST.md).

## The Inventory

In the window that `npm run mcp` opened, choose **Inventory**, **Add filaments**, **With Claude or Codex** and turn it on. Two tools (`apps/web/src/ai/stockContract.ts`):

- `filament_list` reads brand, product, material, colour, rolls and grams left. Prices, shops, days and notes are not in it.
- `filament_propose` proposes filaments to add, or the grams that are left. The rows open in the table "Check before adding". What the assistant marks as unsure, and what is not in the catalogue, is marked and not chosen. Only the button there changes the list. A second proposal is refused until the first is checked.

An order in a picture goes into the chat of the assistant, so to its provider. Charm Studio does not send it. The app on the owner's own address (`npm run host`) has no assistant on purpose, so this window keeps a list of its own; save it as a CSV and open it there.

## Second opinion

Before applying a provider proposal, specify a model for the other provider and choose Review. This sends the original dimensions, proposed changes, measured draft bounds, volume, kernel measurements and up to five warning codes. The reviewer has no tools and cannot apply a change. Review is limited to dimensional evidence. It does not inspect rendered artwork.

## Imported detail movement

Select an unlocked imported stamp, open Artwork regions and pick a filled shape or its number. Move its bounding-box centre in millimetres, right and up in the readable impression. The dashed source silhouette stays fixed. A region includes its holes. Separate islands stay separate in the document even if the manufactured relief merges. The editor uses the part ID and original region order. Generated text and regions above 10,000 points are excluded.

Wait for geometry to settle. The selected region scopes set_dimensions to centerXMm and centerYMm and adds a one-based ordinal to the summary. The application owns the selection. Both local MCP and provider changes require review for region moves. Changing selection or revising the document invalidates the draft. Choose Whole stamp to return to stamp dimensions.
