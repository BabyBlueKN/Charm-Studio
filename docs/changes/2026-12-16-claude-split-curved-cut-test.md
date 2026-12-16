## Changelog

### Research: curved cuts for splitting figures (no app code)

A new test method, the nearest-surface cut, separates the hair of six figures into closed parts. Plan and risks in `docs/research/charm-split-studio/` updated.

## Test results

### Curved cut test (Node, not in the app, nothing printed)

Six private figures, 526k to 1.1M triangles. Crossing inner triangles: 4, at most 0.0014 mm deep, on two figures (old method: 7,568, up to 0.39 mm). No open edges; volume error below 2e-11. The strict gate of 0 crossings is not passed on those two. The hair slides off in a computer test only after trimming at most 0.6 % of the body's visible surface. Scripts and raw results: `docs/research/charm-split-studio/experiments/` (e11 to e14).
