## Changelog

### 2026-12-30 - The red marking of a crack goes all the way round

- When Repair asks whether two open surfaces that nearly touch are one, Show marks the place in red. Only the first 200 open edges were marked, so on a ball in two halves the red line ended three quarters of the way round, as if the rest were whole. Now at most 200 points spread over the whole length are taken, closer together than the marking is wide where that is enough.

## Test results

### 2026-12-30 - The red marking of a crack

- A ball of 40 mm in two halves, 0.015 mm apart, in 36 directions around: marked in 30 before, in all 36 now, as one place (`apps/web/src/split/ready.test.ts`).
