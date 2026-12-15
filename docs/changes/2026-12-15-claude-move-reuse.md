## Changelog

### 2026-12-15 — Faster piece moves on large designs

- Moving one piece no longer redrafts the walls of every neighbour from scratch. A neighbour's wall taper at each point depends only on artwork within reach of that point. The redraft keeps every point the moved piece can't reach, and when nothing reachable changed, the neighbour's walls are kept as they were. The stamp is the same, bit for bit.

## Test results

### 2026-12-15 · Draft reuse on moves (lead, branch `claude/move-reuse`)

- `packages/kernel/test/draft-cache.test.ts` (MEMORY=1, jumpsuit: height, move, delete, outline height): cached builds equal fresh builds bit for bit (faces digest, volume, issues). Move 0.5 mm, cached stamp build: 713 ms before, 423-507 ms after.
- Chrome, `PERF=1 e2e/cookie-edit.perf.spec.ts` (jumpsuit): move piece 0.5 mm 1433 ms (worker 1063) before, 1058 ms (worker 793) after. Height edits are unchanged at 0.5-0.65 s.
- Chrome, `PERF=1 e2e/create.perf.spec.ts`: library shapes 0.8-1.3 s, text stamps 1.2-2.4 s, both beside the jumpsuit 1.2-2.6 s (owner target < 10 s). `e2e/jumpsuit.spec.ts`: the 18-step acceptance test passes. Vitest 629, lint and typecheck pass.
