## Changelog

### 2026-12-24 - Text: what is typed quickly is what is made

- **Typing on while the words before were still being drawn could give the wrong letters.** The late drawing of the words before was taken for the new one: Apply did nothing, or made the stamp with the old letters under the new name. A drawing that is no longer wanted is left out now (`apps/web/src/ui/TextEditor.tsx`).

## Test results

### 2026-12-24 - Text: typing on

- Changing the words 100 to 420 ms after typing others and pressing Apply at once, 17 times: before, 2 clicks were lost and 4 stamps got the old letters; now none. Kept as a test with six waits in `text.spec.ts`. The same fault stopped the text test on GitHub twice.
- `own-support.spec.ts`: the check before printing now names a thin edge on the body of the made-up figure beside its neck, which is there. The test asks for what it is about: nothing is found on the shell that stands on our support.
