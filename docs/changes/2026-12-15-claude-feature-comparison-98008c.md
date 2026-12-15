## Changelog

### 2026-12-15 — Research: Charm Studio compared with other programs

- New document [FEATURE_COMPARISON](docs/research/FEATURE_COMPARISON.md) for the owner: cookie cutter makers, simple 3D programs, CAD, AI picture-to-3D tools and slicers, each with sources and the date checked.
- Ranked recommendations for the cookie cutter generator (15) and for general 3D (10), a list of what not to build, open source that fits our licence, and proposed roadmap rows W-28 to W-39.
- Found along the way, not fixed: duplicating a whole cookie set leaves the copied cutter and handle tied to the original stamp (`commands.duplicate`).
- No app code, manufacturing setting or standard changed.

### Roadmap after the comparison

- W-28 to W-39 added to the roadmap. Skull, spider web and witch hat removed from the library drawing list.

## Test results

### 2026-12-15 · Feature comparison (research session, branch `claude/feature-comparison-98008c`)

- Our features were confirmed in the code of the combined redesign (`d4cfbac`); pull requests 85 and 86 were read, not run. Other products were read about, not used: no account, purchase or upload.
- All links in the document were requested on 2026-12-15. Nine did not answer the automatic check (eight refused it, one timed out); the document says which facts come only from search summaries.
- Duplicate fault reproduced with a short script on the document package: the copied cutter and handle still name the original stamp.
- NOT RUN: unit, browser and build checks (documents only).
