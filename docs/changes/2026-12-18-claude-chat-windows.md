## Changelog

### 2026-12-18 Claude Code chat on Windows

The AI chat helper now finds Claude Code on Windows. It looks in the native installer folder (`%USERPROFILE%\.local\bin\claude.exe`), then npm's global `@anthropic-ai/claude-code/cli.js` (started with Node, because a `.cmd` shim cannot start without a shell), then `claude` on PATH. `CHARM_CLAUDE` overrides this, like `CHARM_CODEX`. No credentials are passed through.

## Test results

### 2026-12-18 Claude Code chat on Windows, Node 26.15, Chrome

- Live dev chat on http://localhost:5173: status 200, pairing and session 200, detection returned Codex, and a real message to Codex got a real reply in the AI window.
- Before the fix, the Claude sign-in check could not start `claude` (not on PATH). The desktop app's bundled copy reports not signed in when run outside the app, so it cannot be used.
- After installing Claude Code with the native installer and signing in, the helper found `%USERPROFILE%\.local\bin\claude.exe` (not on PATH). Detection returned Codex and Claude. With Claude chosen in Settings, a real message got a real Claude reply in the AI window in about 3 seconds.
- Typecheck passed. ESLint on the changed files passed. Vitest apps/web: 345 tests in 45 files passed, including a new test for the Windows lookup. Full-repo lint fails only on an untracked `.claude/worktrees` copy.
