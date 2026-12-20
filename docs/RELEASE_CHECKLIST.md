# Release checklist (1.0)

State on 2026-12-10, after Phase 10. "Done" items were checked in that run (docs/TEST_RESULTS.md, Phase 10).

| Item | State |
|---|---|
| All phases 0–10 implemented and gated (ROADMAP) | done |
| `npm run lint`, `npm run typecheck`, `npm test` | pass |
| `npm run test:e2e` in Edge | pass |
| Browser matrix: Chrome, WebKit | pass (see TEST_RESULTS) |
| Browser matrix: Firefox | **not tested**: Windows refuses to start Playwright's Firefox build on the dev machine. Test on another machine or in CI before claiming Firefox support. |
| `npm run test:e2e:prod` (production build, strict CSP) | pass |
| `npm run validate` (FreeCAD, trimesh, Bambu Studio slicing) | pass (see TEST_RESULTS) |
| Accessibility (axe, WCAG 2.1 A/AA) in the scanned states | no violations |
| `npm audit` | 0 known vulnerabilities |
| Security review | done, self-review (SECURITY_REVIEW.md) |
| CI workflow | green on GitHub (run 48593316762: lint, types, unit, build, Chromium e2e, production smoke) after moving CI to the current Node LTS |
| Physical print of the sample designs | **not done** (no print evidence recorded) |
| Licence question: bundled Bambu Studio preset files (AGPL-3.0 data) | **closed** 2026-12-20: owner chose to bundle them; keep Bambu's notice and record origin in `THIRD_PARTY_LICENSES` |
| Version tag `v1.0.0` and GitHub release | done (approved by the owner 2026-12-10) |
| Public deployment | **not done**; needs the owner's approval and the licence decision |

## Charm P1 workflow

[ ] P1 release remains blocked. Geometry-only fallback tested. Require full native profiles, native reimport and diff, verified toolpaths, integrated fit and physical testing. Legacy benchmark results do not qualify new exports.
