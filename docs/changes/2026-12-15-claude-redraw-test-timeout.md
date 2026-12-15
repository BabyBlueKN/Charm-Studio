## Test results

### 2026-12-15 · Redraw server tests under load (lead, branch `claude/redraw-test-timeout`)

- `apps/web/src/ai/redraw.test.ts` waited at most about 10 s per job. Under a loaded full run, a two-cookie job took longer (each round's measurement starts a tsx process), and the job still running then broke the next two tests. Now it waits up to 50 s, and on timeout it cancels the job so the next test starts clean. 14/14.
