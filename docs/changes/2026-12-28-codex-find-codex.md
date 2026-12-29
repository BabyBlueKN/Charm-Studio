## Changelog

### 2026-12-28 Photo redraw with ChatGPT or Claude

- The helper checks for installed programs, including the newest available Windows Store Codex executable. The photo page names the recipient before sending, remembers the choice and skips the picker when only one is available.
- Claude receives one photo inline with tools disabled. The page rebuilds allowed SVG shapes, groups, transforms and local clip paths within size limits and makes a PNG for the usual preview. ChatGPT keeps its existing check and repair rounds.

## Test results

### 2026-12-28 Photo redraw (find-codex)

- All 17 focused Vitest tests passed with one worker, including simulated installations, a failed Store query, paired requests and stand-in command line programs.
- Three focused Chrome tests passed with one worker and fake helpers. They covered recipient selection and recall, rendered line art, hostile SVG and the ChatGPT picture import. Loopback access was blocked, so the tests used in-process middleware and intercepted browser requests.
- No photos went to a service. Live sign-in, Store discovery on a real installation and live drawing quality remain unverified. Independent review is pending.
- Vite configuration loading, TypeScript and ESLint on the changed source and tests passed.
- Lead, 2026-12-29: Claude is the first choice where both are installed (owner), and notes inside a drawing are taken out instead of refusing it. 17 unit tests and the 3 Chrome tests pass with both changes. On a Windows PC with the Store app, ChatGPT was found in under a second. A live drawing has not been made.
