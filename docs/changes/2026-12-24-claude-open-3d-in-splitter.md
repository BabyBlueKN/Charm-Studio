## Changelog

### 2026-12-24 - 3D Splitter: every way to open a file takes 3D models

- **My designs > Open a file did not take a GLB, OBJ or STL file in the 3D Splitter.** It asked for a `.wcad` project and called the model damaged; only the button in the middle of the start page worked. That button, My designs and "Open a saved project" now all open 3D models there.

## Test results

### 2026-12-24 - 3D Splitter: opening 3D models

- `open-model-file.spec.ts` (new): a GLB opens by My designs and by "Open a saved project", and My designs closes behind it. Before the change the hosted app refused two real GLB files by My designs, and opened one of them by the button in the middle.
