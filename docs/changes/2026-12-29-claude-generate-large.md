## Changelog

### 2026-12-29 The Generate tab takes model files of more than 127 MB

- A model file of more than 127 MB can be brought to its size in the Generate tab. Until now the page crashed when Start was pressed (files of up to 300 MB can be chosen). A large model goes into the browser's database as a Blob, as in the 3D Splitter; a run that is kept already is read as before.

## Test results

### 2026-12-29 A large model in the Generate tab

- In Chrome with a file of 160 MB (`projects-safe.spec.ts`): on the code before, the page crashed; now the model opens and is kept with every byte, and the page goes on.
- `runs.test.ts`: a large model is kept as a Blob and reads back the same, a small picture stays as it was, and a large model kept the old way still opens. The first of these fails on the code before.
