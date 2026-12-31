## Changelog

### Generate: a model that was paid for is not lost

- When the line breaks while a finished model is being fetched, the app goes on trying for as long as the amount allows, and the rented computer holds the model a little longer by itself. Your limit stays as it is.
- The list keeps the newest 20 runs, and now also every older one that still has something of value: a model that is in no list yet, or a computer that may still be on.
- A page that is closed while the model is being stored finds it again when it is opened.
- The receipt no longer says $0.00 when a computer was on and nobody answered its removal. It says "at least" with what is known, or "not known", and the true sum as soon as the removal is confirmed.
- What was spent is now the first line beside a run, also when it is over: "Spent $0.11 of at most $0.50", or $0.00. Before, the receipt was below the edge of a small screen. Under the button it says that nothing is rented before you have seen the price of now and said yes. A run that never had a computer no longer says that one was removed.

### Opening 3D files from elsewhere

- 3MF: the model that the file itself names as its main one is opened, also when it has an unusual name. A file with points that are no numbers is refused in plain words; before, it opened as a broken shape.
- STL: colors are read, in both ways that programs write them. Where it is not certain that they are colors, the file opens without them and the app says so.
- GLB: a small damaged file can no longer ask for gigabytes of memory.

## Test results

### Eight faults in the generator and the file readers

Each fault had a test that failed on the code of before: `packages/io/test/model.test.ts` (places and counts in a GLB, colors of an STL), `packages/persistence/test/runs.test.ts` (the clean-up), `apps/web/src/state/read3mf.test.ts` (the main model, points that are no numbers) and `apps/web/src/generate/run.test.ts` (a line that breaks 100 seconds before the money is used up, a removal without an answer, a page closed while storing). `workers/image-to-3d/test_server.py` covers the 45 seconds that a finished model is held at the limit. `e2e/generate.spec.ts` walks the page at 1366 and 1920 wide with a stand-in for the rented computer: the usual price and the most it can cost before the button, what is spent meanwhile, and the sum after a stop and after a model that came only at the third try. Nothing was rented, and no real computer has been tried with this.
