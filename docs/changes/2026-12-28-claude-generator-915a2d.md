## Changelog

### Make a 3D model from pictures (W-74, step a and the first part of b)

- New page behind "Make a 3D model from pictures" on the start pages of the 3D Editor and the 3D Splitter: pictures of up to four sides, one size (height, width or depth; a height also up to a line in the picture, for one without a crown or a bow), wishes in plain words and the most it may cost.
- The run is shown step by step. It can be stopped and taken up again, also after the page was closed. A rented computer is removed after the model is fetched, and after a stop, a fault or the limit. It counts as gone only after RunPod said so; until then the page warns that it may still cost money. A lost request ends no run, and a model that was paid for is kept until it is fetched.
- The model opens in the 3D workspace upright, on the ground, at its height, closed and with clean colors. The parts for printing are then proposed, and nothing is cut before a look at them. With wishes, ChatGPT looks at the finished model and says which of them can be seen on it. The receipt has measured times and what the rented computer cost.
- A model made elsewhere can be brought to the same form for free.
- The app cannot start a rented computer: Claude Code or Codex does that after a yes to the price.
- The worker for RunPod can be told when to end (`/until`) and to remove itself (`/remove`); `image-to-3d.mjs connect` also takes the price, the card and the start.

## Test results

### 2026-12-28, make a 3D model from pictures

- New unit tests: the run (stopped, failed, limit reached, no answer, page closed, taken up again, a computer that does not go, lost requests, an earlier computer that does not answer), money, pictures, wishes, storage, and the app's server against a stand-in. The gateway's own tests cover the limit and the removal.
- New browser test from pictures to the open model and its receipt, with a stop and a reload between, in light and dark at 1366 x 768 and 1920 x 1080. It runs on GitHub.
- Everything ran against stand-ins for the rented computer and for Codex. No real run was made, no computer was rented and no picture was sent anywhere, so the quality of a model made this way is not judged here.
