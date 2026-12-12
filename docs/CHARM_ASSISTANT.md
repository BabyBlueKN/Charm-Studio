# Local dimension assistant

Build with `npm run build`. Use a private terminal on the same machine. Provide the following process environment variables from a local secret manager. Do not use VITE_ variables, store keys in this repository or paste provider keys in the browser.

- Set CHARM_ASSISTANT to 1 and CHARM_PAIRING_CODE to a fresh random 32–128 character base64url secret. Use only for this server session.
- For OpenAI, supply OPENAI_API_KEY and CHARM_OPENAI_MODELS. For Claude, supply ANTHROPIC_API_KEY and CHARM_CLAUDE_MODELS. Model allowlists are comma-separated IDs without spaces. Choose a model available to your account supporting function tools.
- CHARM_REQUEST_LIMIT sets the server lifetime attempt limit (1–100, default 10). Each attempt can produce up to 900 output tokens and consumes a slot even if interrupted. Set provider spending limits separately. The companion does not calculate currency costs.
- From the root run `npm run preview -w @webcad/web -- --host 127.0.0.1`. Open http://127.0.0.1:4173/?assistant. This origin has separate browser storage from the development server. Use Save and Open to transfer projects.
- Select a stamp or cutter. Expand Charm design assistant, enter your local pairing code and an allowed model ID. Review the fields, then send a request such as “Set the cutting edge to 0.5 mm”. Each send authorizes one external request including the typed prompt and displayed fields. Anything typed in the prompt goes to the provider. No automatic fallback between providers.
- Review the proposed values and worker findings. Apply or reject. Live edit is opt-in for subsequent requests and commits only without warnings. Undo and redo are the standard document controls. Manual edits invalidate proposals. Cancel cannot retract data already sent.
- Stop preview and clear process credentials when finished. Run without the companion for offline use.

The only write tool is set_dimensions. It accepts a changes array of field and numeric value pairs. Stamp fields are backingMm, detailMm, draftDeg and backingClearanceMm. Cutter fields are heightMm, cuttingEdgeMm and clearanceMm. No arbitrary objects, code, paths or printer actions. Calls affect the selected part only. A separate worker evaluates the proposed document before the same validated command is committed. This does not qualify the assembly for manufacture.

The preview plugin uses fixed HTTPS endpoints for [OpenAI Responses](https://developers.openai.com/api/docs/guides/function-calling) and [Anthropic Messages](https://platform.claude.com/docs/en/agents-and-tools/tool-use/implement-tool-use). It requires local origin and bearer authentication. Provider keys stay in the server process. The pairing code is a session secret. Avoid untrusted local applications or browser extensions. The assistant is single-turn, with no persistent provider history, image transfer or currency accounting.
