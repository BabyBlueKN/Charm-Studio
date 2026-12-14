# Local dimension assistant

## Start Claude or Codex MCP

Run `npm run mcp` from the repository root with Node 26 in a private terminal. This builds the app, starts the loopback preview and opens the browser. Merge the printed client settings into your private Codex TOML or Claude MCP JSON configuration and restart the client. Keep the terminal output private. The generated client token changes on restart unless you supply CHARM_MCP_TOKEN from your secret manager. The browser pairing code always changes.

Select an unlocked stamp or cutter, expand **Charm design assistant**, enter the browser pairing code and choose **Share dimensions with local MCP**. Ask the paired client to inspect the selection and propose one change. Review the result in Charm Studio. The bridge status reports server availability only. No provider key or URL flag is required. Stop the preview with Ctrl+C.

Build with `npm run build`. Use a private terminal on the same machine. Provide the following process environment variables from a local secret manager. Do not use VITE_ variables, store keys in this repository or paste provider keys in the browser.

- Set CHARM_ASSISTANT to 1 and CHARM_PAIRING_CODE to a fresh random 32–128 character base64url secret. Use only for this server session.
- For OpenAI, supply OPENAI_API_KEY and CHARM_OPENAI_MODELS. For Claude, supply ANTHROPIC_API_KEY and CHARM_CLAUDE_MODELS. Model allowlists are comma-separated IDs without spaces. Choose a model available to your account supporting function tools.
- CHARM_REQUEST_LIMIT sets the server lifetime attempt limit (1–100, default 10). Each dimension attempt can produce up to 900 output tokens and consumes a slot even if interrupted. Set provider spending limits separately. The companion does not calculate currency costs.
- From the root run `npm run preview -w @charm-studio/web -- --host 127.0.0.1`. Open http://127.0.0.1:4173/?assistant. This origin has separate browser storage from the development server. Use Save and Open to transfer projects.
- Select a stamp or cutter. Expand Charm design assistant, enter your local pairing code and an allowed model ID. Review the fields, then send a request such as “Set the cutting edge to 0.5 mm”. Each send authorizes one external request including the typed prompt and displayed fields. Anything typed in the prompt goes to the provider. No automatic fallback between providers.
- Review the proposed values and worker findings. Apply or reject. Live edit is opt-in for subsequent requests and commits only without warnings. Undo and redo are the standard document controls. Manual edits invalidate proposals. Cancel cannot retract data already sent.
- Stop preview and clear process credentials when finished. Run without the companion for offline use.

The only write tool is set_dimensions. It accepts a changes array of field and numeric value pairs. Stamp fields are backingMm, detailMm, draftDeg and backingClearanceMm. Cutter fields are heightMm, cuttingEdgeMm and clearanceMm. No arbitrary objects, code, paths or printer actions. Calls affect the selected part only. A separate worker evaluates the proposed document before the same validated command is committed. This does not qualify the assembly for manufacture.

The preview plugin uses fixed HTTPS endpoints for [OpenAI Responses](https://developers.openai.com/api/docs/guides/function-calling) and [Anthropic Messages](https://platform.claude.com/docs/en/agents-and-tools/tool-use/implement-tool-use). It requires local origin and bearer authentication. Provider keys stay in the server process. The pairing code is a session secret. Avoid untrusted local applications or browser extensions. The assistant is single-turn, with no persistent provider history, image transfer or currency accounting.

## Optional local MCP

Use Node 26. Set CHARM_MCP_TOKEN to an independent random secret in the server environment in addition to CHARM_ASSISTANT and CHARM_PAIRING_CODE. Provider keys are unnecessary for MCP alone. Configure a trusted local [stdio](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/stdio) client to run `node` with the absolute path to `tools/charm-mcp.mjs` as its sole argument. Supply only CHARM_MCP_TOKEN from the client's secret manager. Never give that client the browser pairing secret or your provider keys.

Open http://127.0.0.1:4173/?assistant&mcp and select the part. Enter the local pairing code and choose Share dimensions. Any client holding that token may now read the displayed dimensions for up to 45 seconds. Treat client data sharing as external disclosure. Cancel to end sharing. The adapter supports discovery and the 2025-11-25 initialize handshake. Use inspect_selection for a snapshot and ticket. Call set_dimensions with that ticket and changes to propose one edit. The client receives a delivery acknowledgment. The browser still rebuilds the draft and requires manual Apply even with live edit on. Changing the document expires the draft. Restart with a new token to revoke a client. No public endpoint, remote OAuth, file access or automatic approval. This subset was tested with a local JSON-RPC harness, not third-party clients.

## Second opinion

Before applying a provider proposal, specify a model for the other provider and choose Review. This sends the original dimensions, proposed changes, measured draft bounds, volume, kernel measurements and up to five warning codes. The reviewer has no tools and cannot apply a change. Review is limited to dimensional evidence. It does not inspect rendered artwork.

## Imported detail movement

Select an unlocked imported stamp, open Artwork regions and pick a filled shape or its number. Move its bounding-box centre in millimetres, right and up in the readable impression. The dashed source silhouette stays fixed. A region includes its holes. Separate islands stay separate in the document even if the manufactured relief merges. The editor uses the part ID and original region order. Generated text and regions above 10,000 points are excluded.

Wait for geometry to settle. The selected region scopes set_dimensions to centerXMm and centerYMm and adds a one-based ordinal to the summary. The application owns the selection. Both local MCP and provider changes require review for region moves. Changing selection or revising the document invalidates the draft. Choose Whole stamp to return to stamp dimensions.

## Relief feature labelling (experimental)

Open the project at http://127.0.0.1:4173/?relief, convert a picture into a relief draft and expand **AI labels · experimental**. Enter the browser pairing code. Optionally include the numbered map picture: the traced features drawn in their colours with their numbers. The original photo is never sent.

- **Local MCP (your Claude or Codex plan, no API key):** start with `npm run mcp` and choose **Share draft with local MCP · 3 min**. Ask the paired client to inspect the relief draft and label its features. The adapter offers `inspect_relief`, which returns the numbered features, a one-use ticket and the picture if included, and `label_features`, which takes one proposal for that ticket. The paired client can inspect repeatedly while sharing is active. A second proposal for the same ticket is refused. MCP input is bounded to 128 KiB per line before decoding.
- **Provider key:** with OPENAI_API_KEY or ANTHROPIC_API_KEY and a model allowlist, choose a model and **Ask … for labels**. A labelling request may produce up to 12,000 output tokens, because it lists every feature. It uses one slot of CHARM_REQUEST_LIMIT, shared with the dimension assistant.

The model only names features and proposes one role per feature: primary relief, fondant transfer, exclude or keep. Replies are validated: unknown, duplicate or out-of-range features are refused. Review each row in Charm Studio. Low-confidence rows and locked features start unchecked. You can change any row's role before applying. Apply commits the checked rows as one undoable relief edit, using the same operations as the manual controls: fill holes and make a transfer cavity in the traced colour, raise at the primary target height, or exclude. Any document change discards the proposal. Labels are suggestions; the geometric pressing check still has to pass. Tested with the local stdio adapter and simulated provider replies only.
