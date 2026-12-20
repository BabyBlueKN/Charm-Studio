## Changelog

### 2026-12-20 Picture to 3D model on RunPod (research and worker)

- Research: `docs/research/IMAGE_TO_3D.md` compares Hunyuan3D-2, Hunyuan3D-2.1, TRELLIS.2, TRELLIS and Stable Fast 3D / SPAR3D by licence (personal, commercial, region), colours, VRAM, time and install, and chooses Hunyuan3D-2 turbo shape and paint (Tencent Hunyuan 3D 2.0 Community Licence: commercial use allowed, not licensed in the EU, UK or South Korea; GPU placed in the US).
- Route: a RunPod GPU Pod with a private gateway (`workers/image-to-3d/server.py`) behind RunPod's HTTPS proxy and a token made for that Pod, because the RunPod MCP tools cannot carry pictures or models and a Serverless endpoint's HTTPS API needs a RunPod API key the owner does not have. Claude starts and deletes the Pod through the MCP tools; the Pod also removes itself after 20 idle minutes and stops at a fixed time.
- Worker: `pipeline.py` (picture to GLB in metres, Y up, on the ground, at the asked height, so the 3D Editor opens it at real size with its colours), `server.py`, `handler.py` (same pipeline as a Serverless queue worker), `install.sh`, `start.sh` (stock `runpod/pytorch` image, no image build), `Dockerfile`.
- Client: `tools/image-to-3d.mjs` with `token`, `connect <pod> <token>` (kept in `~/.charm-studio/`, never in the repo) and `make <picture> <model.glb> [--height] [--faces] [--detail] [--seed] [--no-colour]`.
- Measured once on the owner's test picture: 114 s on a 48 GB A40 (USD 0.59/h), opened in the 3D Editor at 60 mm with 10 colour matches; the whole test cost USD 0.21.
- Not in the app: an in-app button would need a RunPod key in the app or the hosted proxy; left out on purpose.

## Test results

### 2026-12-20 Picture to 3D model on RunPod

- `tools/image-to-3d.test.ts` (vitest, 6 tests): the client against a fake gateway: picture sent as base64 with options, polling, one download, wrong token, failed job, non-GLB answer, time-out, HTTPS-only and token rules, Pod address and options; and a box made by `workers/image-to-3d/make_fixture.py` with the worker's own `place()` and trimesh GLB export opens through `readModel` at 60.000 mm tall, standing on y = 0, with its picture and UVs. Pass.
- `workers/image-to-3d/test_server.py` (Python unittest, 5 tests, stand-in generator, no GPU): one model per job and downloaded once, every route needs the token, bad requests and pictures answered without internals, bounded options, idle state. Pass on Python 3.12.10.
- GPU run, end to end, owner's test picture (not in the repo), 2026-12-20: RunPod refused the first create with 402 at balance USD 0; after the owner added USD 20, a Secure RTX 4090 Pod (US-IL-1, USD 0.89/h) was replaced after 40 s by a 48 GB A40 Pod (CA-MTL-1, USD 0.59/h) at the owner's request. Install found two bugs, fixed in this branch: the install check imported a CUDA part before PyTorch (restart loop), and pymeshlab 2025.7 cannot read PLY (pinned 2023.12.post3). Then: models loaded; the picture became a 3.95 MB GLB in 114 s on the Pod (cut 2 s, shape 7 s, paint 69 s), 117 s from this computer: 60 000 triangles, a 2.5 MB texture, 44.02 × 60 × 62.40 mm standing on the ground. Gateway answered 401 without the token.
- 3D Editor (temporary Playwright spec in Chrome, deleted, owner's file read from outside the repo): opened in 4.0 s as one imported mesh, 44.02 × 62.4 × 60 mm, "Colours in this file" with 10 filament matches, saved a Bambu 3MF of 0.99 MB. Volume shows "—" (mesh probably not closed everywhere). Not sliced, not printed.
- Cost: whole test USD 0.21 (balance 20.00 to 19.79). Both Pods deleted; `list-pods` empty afterwards.
- Full `npm test`: 1449 passed, 2 failed: the heavy kernel tests (cutter gaps, goat DuoLock ears) timed out at 71 s and 137 s against 60 s on a busy machine, the same two the CX-38 lead review saw; both pass when run on their own (3 tests, 70.8 s). Not touched by this change.
