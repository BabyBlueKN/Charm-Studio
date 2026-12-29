# Jobs for cloud agents
Rules for each job in this folder:
- Work on a new branch from the newest `main`. Read `AGENTS.md`, `CLAUDE.md` and the documents named in the job first.
- This repository is public: no private names, paths, pictures or data. Test figures are made by code, of our own design, never a character that belongs to somebody else.
- Many agents work at the same time. Never merge, never force-push. Keep changes to shared files (`apps/web/src/split/ModelSplit.tsx`, `split/worker.ts`, the Print page) to a line or two. Leave `object.ts`, `pull.ts`, `unseen.ts`, `cutCrumbs.ts`, `bandsRound.ts`, `smoothSeam.ts` and `cleanSplit.ts` in `packages/mesh/src` alone, except for a hook.
- Run the tests on your own cloud machine and push rarely, because GitHub's queue is the bottleneck.
- Done means: a pull request (draft while in work, still a draft when finished, with "Finished" as the first word of its text) with labelled pictures, tests with results, what was not run and what only a print can prove, and a change note in `docs/changes` in the form of the others. Do not wait for answers: decide, and say in the pull request what you decided.
- The owner is not technical: few choices seen, plain words, little scrolling, explanations behind "?" (`docs/design/FRIENDLY_UI.md`).
- A finished pull request stays a draft until its short run is green; do not start full runs, the lead joins several changes and tests them together.

Free: 6, 7, 8, 9. Jobs 1 to 5 are done by agents on the owner's computer: do not start them.
