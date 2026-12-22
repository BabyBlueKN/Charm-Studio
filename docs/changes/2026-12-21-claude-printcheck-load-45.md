## Test results

### Print check: the 50,000-triangle case at 45° runs as a test (lead follow-up to W-62a/W-62b)

- `packages/mesh/test/printabilityLoad.test.ts`: the case skipped in W-62b (two bodies of 49,952 long thin triangles turned 45°) is switched on, now that `resting` puts a triangle only into the cells it covers (#180). It must pass the check with no issues in under 10 s.
- Measured on Windows, Node, alone: 593 ms (W-62b report: 27 s and 2.9 GB before #180). The same file's other cases: 49,952 triangles along x 304 ms, 7,952 at 45° 72 ms.
