# 7. The browser tests in half the time, checking just as much
A full run takes about 25 minutes on 18 to 20 machines; `model-split.spec.ts` alone needs about 26 machine minutes.
1. Measure: the time of every browser test, and inside the ten slowest where it goes (opening the page, making the figure, cutting, waiting, pictures).
2. Win time without checking less: smaller made-up figures where the size does not matter, a figure cut once and used by several tests, waits for a state in place of fixed waits, what needs no browser moved to a unit test that checks the same.
3. For every test you change: a list of what it checked before and after. Break the code on purpose once to show that the test still fails.
4. No limit loosened, no test skipped, no retries added. Two tests side by side on one machine were tried and are slower.
5. A table before and after from real runs. Aim: half the machine minutes of the splitter tests.
Pull request 393 changes how tests are shared between machines (`tools/ci-share.mjs`): do not touch that.
