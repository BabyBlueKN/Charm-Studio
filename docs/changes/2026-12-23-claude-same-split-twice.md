## Changelog

### 2026-12-23 - The same split gives the same parts every time (CX-63)

- **"Plan the parts" waits until the rough places of the model are found.** They are made smooth before the plan is made, but they are looked for after the model has opened. Pressed soon after opening, or on a busy computer, the plan was made without them, and the same model came apart a little differently. The app now says "Looking for rough places first…" and goes on by itself.
- **Splits kept before are not changed.** Whether the model was made smooth first is one of the steps that are kept, so they are cut again as they were.

## Test results

### 2026-12-23 - The same split twice (CX-63)

- The cause, found on a real figure in Chrome: with the plan asked for as soon as the model had opened, its mouth came to 6545 mm³, because the first step, making the rough skin smooth, was missing. With the wait, asked for just as soon, it is 6188 mm³, as it is outside the browser.
- New tests: a ball with a red spot and rough skin is planned and cut twice, the second time with every answer late and the clock running a hundred times as fast. The steps are the same, and the parts are the same to the last corner. This test and those of the plan fail on the code from before.
- Two real figures in Chrome, each split twice, once planned as soon as it had opened and once 20 seconds later, and the first split kept and opened again after a reload: every step and every part is the same to the last bit.
- The same two figures split outside the browser: every part has the same volume, to 0.001 mm³. The number of triangles is the same for all parts of the first figure. The body of the second has 129,644 in Chrome and 129,642 outside it. Chrome and Node do not give the same last digits for sines and angles, and a few faces are then divided otherwise.
- Not tested: Firefox, Safari, a phone, and two different versions of Chrome.
