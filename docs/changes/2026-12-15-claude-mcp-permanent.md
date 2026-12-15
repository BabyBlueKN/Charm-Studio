## Changelog

### 2026-12-15 — Pair with Claude or Codex once

- `npm run mcp` keeps its client token and pairing code in a private file in the user profile (`.charm-studio/mcp.json`, never in the repository), made once. The adapter reads the token from it, so Claude Code and Codex are configured once with no token.
- The launcher opens the app already paired (the code travels after `#`, never sent to the server); the browser keeps it and removes it from the address. "Stay connected" is remembered, so the app reconnects by itself.

## Test results

### 2026-12-15 · MCP pairing kept (lead, branch `claude/mcp-permanent`)

- `node tools/test-charm-mcp.mjs --browser` (Chrome): secrets made once and kept (temporary profile), transport and one-shot checks, pairing from the address (removed from the address, kept across a reload, field filled), review/Apply/Undo, Stay connected (remembered when ticked, cleared when unticked), two edits in a row, disconnect. All passed. Vitest 601; lint clean.
