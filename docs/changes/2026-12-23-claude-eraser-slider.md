## Changelog

### 2026-12-23 - Picture tools: a slider for the size of the Eraser and of Push

- **Eraser size and Push size are sliders** (owner, 2026-12-23), with the size itself beside them: the eraser 0.5 to 12 mm, Push 2 to 40 mm wide. Small, Medium and Large are gone.
- The slider stands **at the top**, right under the bar of the picture, on one line. It says "Only the chosen piece" when the tool touches nothing else; the longer hint is left to screen readers.
- While the slider is moved the circle stands in the middle of the picture, as large as it will work. The size stays for the next time, until the app is loaded again.

## Test results

### 2026-12-23 - Size of the Eraser and of Push (Windows, Chrome)

- `e2e/picture-tools.spec.ts`: the place of the slider, the circle while it is dragged, the arrow keys, the size after another tool, erasing and pushing with other sizes, axe in both themes at 1024 x 768.
- Not tested: a real finger, Firefox, Safari.
