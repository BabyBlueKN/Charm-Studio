## Changelog

### 2026-12-18 Claude Code chat on Windows

The AI chat helper now finds Claude Code on Windows. It looks in the native installer folder (`%USERPROFILE%\.local\bin\claude.exe`), then npm's global `@anthropic-ai/claude-code/cli.js` (started with Node, because a `.cmd` shim cannot start without a shell), then `claude` on PATH. `CHARM_CLAUDE` overrides this, like `CHARM_CODEX`. No credentials are passed through.

## Test results

### 2026-12-18 Claude Code chat on Windows, Node 26.15, Chrome

- Live dev chat on http://localhost:5173: status 200, pairing and session 200, detection returned Codex, and a real message to Codex got a real reply in the AI window.
- Before the fix, the Claude sign-in check could not start `claude` (not on PATH). With `CHARM_CLAUDE` set to the desktop app's bundled copy, the helper starts Claude Code and reads its status. That copy reports not signed in when run outside the app, so a live Claude reply still needs a signed-in command-line install. Not yet verified.
- Typecheck passed. ESLint on the changed files passed. Vitest apps/web: 345 tests in 45 files passed, including a new test for the Windows lookup. Full-repo lint fails only on an untracked `.claude/worktrees` copy.
